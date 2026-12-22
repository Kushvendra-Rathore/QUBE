import * as k8s from '@kubernetes/client-node';
import {
  CORE_NETWORK_FUNCTIONS,
  NF_BY_ID,
  SUPPORTING_WORKLOADS,
} from '../config/env.js';

function formatAge(isoTimestamp) {
  if (!isoTimestamp) return 'N/A';
  const diffMs = Math.max(0, Date.now() - new Date(isoTimestamp).getTime());
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours < 24) return `${hours}h ${remMins}m`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h`;
}

function derivePodStatus(pod) {
  if (!pod) return 'Unavailable';
  const containerStatuses = pod.status?.containerStatuses || [];
  for (const cs of containerStatuses) {
    if (cs.state?.waiting?.reason) return cs.state.waiting.reason;
    if (cs.state?.terminated?.reason === 'OOMKilled') return 'OOMKilled';
    if (cs.lastState?.terminated?.reason === 'OOMKilled' && !cs.ready) return 'OOMKilled';
  }
  const phase = pod.status?.phase || 'Unknown';
  if (phase === 'Running') {
    const allReady = containerStatuses.length > 0 && containerStatuses.every((cs) => cs.ready);
    return allReady ? 'Running' : 'NotReady';
  }
  return phase;
}

function sumRestarts(pod) {
  const containerStatuses = pod?.status?.containerStatuses || [];
  return containerStatuses.reduce((sum, cs) => sum + Number(cs.restartCount || 0), 0);
}

/**
 * Reports whether a rollout has finished, using the same rules as
 * `kubectl rollout status`: the controller has seen the new generation, no old
 * pods remain, and every updated pod is available.
 */
export function getRolloutState(deployment, generation = 0) {
  const status = deployment?.status || {};
  const desired = deployment?.spec?.replicas ?? 1;
  const updated = status.updatedReplicas ?? 0;

  if (Number(status.observedGeneration ?? 0) < Number(generation ?? 0)) return 'pending';
  if (desired === 0) return 'failed';
  const progressing = (status.conditions || []).find((c) => c.type === 'Progressing');
  if (progressing?.reason === 'ProgressDeadlineExceeded') return 'failed';

  const complete =
    updated >= desired &&
    (status.replicas ?? 0) <= updated &&
    (status.availableReplicas ?? 0) >= updated;
  return complete ? 'complete' : 'pending';
}

const ROLLOUT_POLL_MS = 1000;
const ROLLOUT_READ_TIMEOUT_MS = 5000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** When a container in the pod was last restarted, or null if none has been. */
function lastRestartAt(pod) {
  const times = (pod?.status?.containerStatuses || [])
    .map((cs) => new Date(cs.lastState?.terminated?.finishedAt || 0).getTime())
    .filter((time) => time > 0);
  return times.length ? new Date(Math.max(...times)).toISOString() : null;
}

export function createK8sService(config) {
  let coreApi = null;
  let appsApi = null;
  let kubeConfig = null;
  let initError = null;

  function ensureClient() {
    if (coreApi && appsApi) return true;
    try {
      const kc = new k8s.KubeConfig();
      if (config.k8sInCluster) {
        kc.loadFromCluster();
      } else {
        kc.loadFromDefault();
      }
      kubeConfig = kc;
      coreApi = kc.makeApiClient(k8s.CoreV1Api);
      appsApi = kc.makeApiClient(k8s.AppsV1Api);
      initError = null;
      return true;
    } catch (error) {
      initError = error.message;
      return false;
    }
  }

  async function checkClusterHealth() {
    if (!ensureClient()) {
      return { connected: false, reason: initError || 'Kubeconfig not configured' };
    }
    try {
      await coreApi.listNamespacedPod(
        config.k8sNamespace5g,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        1,
        undefined,
        undefined,
        undefined,
        3,
      );
      return { connected: true, reason: null };
    } catch (error) {
      return { connected: false, reason: error.message || 'Kubernetes API unreachable' };
    }
  }

  async function getClusterWorkloadSnapshot(perNfMetrics = {}) {
    const health = await checkClusterHealth();
    if (!health.connected) {
      return {
        connected: false,
        reason: health.reason,
        networkFunctions: CORE_NETWORK_FUNCTIONS.map((nf) => ({
          id: nf.id,
          name: nf.name,
          fullName: nf.fullName,
          namespace: config.k8sNamespace5g,
          deployment: nf.deployment,
          podName: 'Not deployed / cluster offline',
          desiredReplicas: 0,
          readyReplicas: 0,
          status: 'Unavailable',
          restarts: 0,
          cpuPercent: 0,
          memoryMiB: 0,
          memoryLimitMiB: nf.memoryLimitMiB,
          restartable: false,
          cooldownRemainingSec: 0,
          age: 'N/A',
        })),
        supportingWorkloads: SUPPORTING_WORKLOADS.map((w) => ({
          id: w.id,
          name: w.name,
          namespace: config.k8sNamespace5g,
          podName: 'Not deployed / cluster offline',
          readyReplicas: 0,
          desiredReplicas: 0,
          status: 'Unavailable',
          restarts: 0,
        })),
      };
    }

    const [deploymentsRes, podsRes] = await Promise.all([
      appsApi.listNamespacedDeployment(config.k8sNamespace5g),
      coreApi.listNamespacedPod(config.k8sNamespace5g),
    ]);

    const deployments = deploymentsRes.body?.items || [];
    const pods = podsRes.body?.items || [];

    const networkFunctions = CORE_NETWORK_FUNCTIONS.map((nf) => {
      const deployment = deployments.find((d) => d.metadata?.name === nf.deployment);
      const matchingPods = pods.filter(
        (p) =>
          p.metadata?.labels?.app === nf.deployment ||
          p.metadata?.name?.startsWith(`${nf.deployment}-`),
      );
      const pod = matchingPods.find((p) => !p.metadata?.deletionTimestamp) || matchingPods[0];
      const metrics = perNfMetrics[nf.id] || {};

      return {
        id: nf.id,
        name: nf.name,
        fullName: nf.fullName,
        namespace: config.k8sNamespace5g,
        deployment: nf.deployment,
        podName: pod?.metadata?.name || 'No pod scheduled',
        desiredReplicas: deployment?.spec?.replicas ?? (pod ? 1 : 0),
        readyReplicas: deployment?.status?.readyReplicas ?? (derivePodStatus(pod) === 'Running' ? 1 : 0),
        status: pod ? derivePodStatus(pod) : deployment ? 'Pending' : 'Unavailable',
        restarts: sumRestarts(pod),
        lastRestartAt: lastRestartAt(pod),
        cpuPercent: Number(metrics.cpuPercent ?? 0),
        memoryMiB: Number(metrics.memoryMiB ?? 0),
        memoryLimitMiB: nf.memoryLimitMiB,
        restartable: Boolean(deployment),
        cooldownRemainingSec: 0,
        age: formatAge(pod?.metadata?.creationTimestamp),
      };
    });

    const supportingWorkloads = SUPPORTING_WORKLOADS.map((w) => {
      const matchingSupporting = pods.filter(
        (p) =>
          p.metadata?.labels?.app === w.deployment ||
          p.metadata?.name?.startsWith(`${w.deployment}`),
      );
      const pod =
        matchingSupporting.find((p) => !p.metadata?.deletionTimestamp) || matchingSupporting[0];
      const status = pod ? derivePodStatus(pod) : 'Unavailable';
      return {
        id: w.id,
        name: w.name,
        namespace: config.k8sNamespace5g,
        podName: pod?.metadata?.name || 'No pod scheduled',
        readyReplicas: status === 'Running' ? 1 : 0,
        desiredReplicas: pod ? 1 : 0,
        status,
        restarts: sumRestarts(pod),
      };
    });

    return {
      connected: true,
      reason: null,
      networkFunctions,
      supportingWorkloads,
      rawPods: pods,
      rawDeployments: deployments,
    };
  }

  async function restartNetworkFunctionDeployment(nfId) {
    const nf = NF_BY_ID[nfId];
    if (!nf) {
      throw new Error(`Unsupported network function: ${nfId}`);
    }
    const health = await checkClusterHealth();
    if (!health.connected) {
      throw new Error(`Kubernetes cluster unavailable: ${health.reason}`);
    }

    const restartedAt = new Date().toISOString();
    const patchBody = {
      spec: {
        template: {
          metadata: {
            annotations: {
              'kubectl.kubernetes.io/restartedAt': restartedAt,
            },
          },
        },
      },
    };

    const patchRes = await appsApi.patchNamespacedDeployment(
      nf.deployment,
      config.k8sNamespace5g,
      patchBody,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { headers: { 'Content-Type': 'application/strategic-merge-patch+json' } },
    );

    return {
      deployment: nf.deployment,
      namespace: config.k8sNamespace5g,
      restartedAt,
      generation: patchRes.body?.metadata?.generation,
      commandEquivalent: `kubectl rollout restart deployment/${nf.deployment} -n ${config.k8sNamespace5g}`,
    };
  }

  /** Resolves once the restarted pods are ready; rejects on failure or timeout. */
  async function waitForDeploymentRollout(nfId, generation) {
    const nf = NF_BY_ID[nfId];
    if (!nf) {
      throw new Error(`Unsupported network function: ${nfId}`);
    }

    const deadline = Date.now() + config.recoveryRolloutTimeoutSeconds * 1000;
    let lastError = null;
    while (Date.now() < deadline) {
      let state = 'pending';
      try {
        // The client has no request timeout, so a paused VM would otherwise hang this loop.
        const res = await Promise.race([
          appsApi.readNamespacedDeployment(nf.deployment, config.k8sNamespace5g),
          sleep(ROLLOUT_READ_TIMEOUT_MS).then(() => {
            throw new Error('Kubernetes API read timed out');
          }),
        ]);
        state = getRolloutState(res.body, generation);
        lastError = null;
      } catch (error) {
        lastError = error;
      }
      if (state === 'complete') return;
      if (state === 'failed') {
        throw new Error(`Rollout of ${nf.deployment} failed`);
      }
      await sleep(ROLLOUT_POLL_MS);
    }
    throw new Error(
      `${nf.deployment} was not ready within ${config.recoveryRolloutTimeoutSeconds}s` +
        (lastError ? ` (last error: ${lastError.message})` : ''),
    );
  }

  async function getNetworkFunctionLogs(nfId, tailLines = 100) {
    const nf = NF_BY_ID[nfId];
    if (!nf) {
      throw new Error(`Unsupported network function: ${nfId}`);
    }
    const health = await checkClusterHealth();
    if (!health.connected) {
      return { connected: false, podName: null, logs: [] };
    }

    const podsRes = await coreApi.listNamespacedPod(
      config.k8sNamespace5g,
      undefined,
      undefined,
      undefined,
      undefined,
      nf.labelSelector,
    );
    const pods = podsRes.body?.items || [];
    const pod = pods.find((p) => !p.metadata?.deletionTimestamp) || pods[0];
    if (!pod) {
      return { connected: true, podName: null, logs: [] };
    }

    const logRes = await coreApi.readNamespacedPodLog(
      pod.metadata.name,
      config.k8sNamespace5g,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      tailLines,
    );

    const lines = String(logRes.body || '')
      // Open5GS colours its output with terminal escape codes, which a browser cannot show.
      .replace(/\u001b\[[0-9;]*m/g, '')
      .split(/\r?\n/)
      .filter(Boolean);

    return { connected: true, podName: pod.metadata.name, logs: lines };
  }

  function getKubeConfig() {
    ensureClient();
    return kubeConfig;
  }

  return {
    checkClusterHealth,
    getClusterWorkloadSnapshot,
    restartNetworkFunctionDeployment,
    waitForDeploymentRollout,
    getNetworkFunctionLogs,
    getKubeConfig,
  };
}

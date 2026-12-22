import { NF_BY_ID } from '../config/env.js';

export class CooldownError extends Error {
  constructor(nfId, remainingSeconds) {
    super(
      `Recovery cooldown active for ${nfId.toUpperCase()}. Wait ${remainingSeconds}s before another restart.`,
    );
    this.statusCode = 429;
    this.cooldownRemainingSec = remainingSeconds;
  }
}

export class ServiceUnavailableError extends Error {
  constructor(message) {
    super(message);
    this.statusCode = 503;
  }
}

const RECENT_RESTART_MS = 10 * 60 * 1000;

export function createRecoveryService(config, repositories, k8sService, simulatedLabService = null) {
  // The poll timer and API requests both reconcile, so two restarts could overlap.
  const starting = new Set();

  function hasAutoRetriesLeft(nf) {
    const since = new Date(Date.now() - config.recoveryRetryWindowSeconds * 1000).toISOString();
    return repositories.countAutoRecoveriesSince(nf.name, since) < config.recoveryMaxRetriesWindow;
  }

  function getCooldownRemainingSec(nfId) {
    const nf = NF_BY_ID[nfId];
    if (!nf) return 0;
    const latest = repositories.getLatestRecoveryForNf(nf.name);
    if (!latest?.cooldownUntil) return 0;
    const remainingMs = new Date(latest.cooldownUntil).getTime() - Date.now();
    return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0;
  }

  function applyCooldownToNetworkFunctions(networkFunctions) {
    return networkFunctions.map((nf) => ({
      ...nf,
      cooldownRemainingSec: getCooldownRemainingSec(nf.id),
      restartable:
        nf.restartable || config.allowSimulatedRecovery
          ? getCooldownRemainingSec(nf.id) === 0
          : false,
    }));
  }

  function reconcileClusterFailures(workloadSnapshot, prometheusAlerts = []) {
    const createdAlerts = [];

    if (workloadSnapshot.connected) {
      for (const nf of workloadSnapshot.networkFunctions) {
        if (nf.status !== 'Running') {
          const severity = ['CrashLoopBackOff', 'OOMKilled', 'Failed'].includes(nf.status)
            ? 'critical'
            : 'warning';
          const alert = repositories.createAlert({
            severity,
            status: 'active',
            source: 'kubernetes-pod-watcher',
            target: `${nf.name} (${nf.deployment})`,
            rule: `NF_${nf.status}`,
            message: `Pod ${nf.podName} in namespace ${nf.namespace} is in state ${nf.status} (${nf.readyReplicas}/${nf.desiredReplicas} ready, ${nf.restarts} restarts).`,
            fingerprint: `k8s-nf-${nf.id}-${nf.status}`,
          });
          createdAlerts.push(alert);

          if (
            config.autoRecoveryEnabled &&
            nf.restartable &&
            getCooldownRemainingSec(nf.id) === 0 &&
            hasAutoRetriesLeft(nf)
          ) {
            triggerControlledRestart(nf.id, `Auto-recovery triggered by ${nf.status}`).catch(() => {});
          }
        } else {
          repositories.resolveAlertsForNf(nf.name);
          // The restart count never goes down, so only a recent restart is worth a warning.
          const restartedRecently =
            Date.now() - new Date(nf.lastRestartAt || 0).getTime() < RECENT_RESTART_MS;
          if (nf.restarts >= 2 && restartedRecently) {
            const restartAlert = repositories.createAlert({
              severity: 'warning',
              status: 'active',
              source: 'kubernetes-pod-watcher',
              target: `${nf.name} (${nf.deployment})`,
              rule: 'PodRestartCountElevated',
              message: `Pod ${nf.podName} has restarted ${nf.restarts} times.`,
              fingerprint: `k8s-restarts-${nf.id}-${nf.restarts}`,
            });
            createdAlerts.push(restartAlert);
          }
        }
      }
    }

    // null means Prometheus could not be read, so leave its alerts as they are.
    if (prometheusAlerts) {
      repositories.resolveClearedPrometheusAlerts(prometheusAlerts.map((a) => a.fingerprint));
    }

    for (const promAlert of prometheusAlerts || []) {
      const alert = repositories.createAlert({
        severity: promAlert.severity,
        status: 'active',
        source: 'prometheus-alertmanager',
        target: promAlert.target,
        rule: promAlert.rule,
        message: promAlert.message,
        fingerprint: promAlert.fingerprint,
      });
      createdAlerts.push(alert);
    }

    return createdAlerts;
  }

  /** Records the real recovery time: from the restart request until the new pod is ready. */
  async function trackRollout(event, nf, generation, startedAtMs) {
    let outcome = 'Succeeded';
    try {
      await k8sService.waitForDeploymentRollout(nf.id, generation);
    } catch (error) {
      outcome = 'Failed';
      console.warn(`[qube-backend] Recovery ${event.id} (${nf.name}) failed: ${error.message}`);
    }

    const completedAtMs = Date.now();
    repositories.completeRecovery(event.id, {
      completedAt: new Date(completedAtMs).toISOString(),
      durationSeconds: Math.max(1, Math.round((completedAtMs - startedAtMs) / 1000)),
      outcome,
    });
    if (outcome === 'Succeeded') {
      repositories.resolveAlertsForNf(nf.name);
    }
  }

  async function triggerControlledRestart(nfId, reason) {
    const key = String(nfId || '').trim().toLowerCase();
    if (starting.has(key)) {
      throw new CooldownError(key, config.recoveryCooldownSeconds);
    }
    starting.add(key);
    try {
      return await performRestart(nfId, reason);
    } finally {
      starting.delete(key);
    }
  }

  async function performRestart(nfId, reason = 'Manual operator recovery') {
    const normalizedId = String(nfId || '').trim().toLowerCase();
    const nf = NF_BY_ID[normalizedId];
    if (!nf) {
      const err = new Error(
        `Invalid network function '${nfId}'. Allowed NFs: ${Object.keys(NF_BY_ID).join(', ')}`,
      );
      err.statusCode = 400;
      throw err;
    }

    const remaining = getCooldownRemainingSec(normalizedId);
    if (remaining > 0) {
      throw new CooldownError(normalizedId, remaining);
    }

    const startedAtMs = Date.now();
    const startedAt = new Date(startedAtMs).toISOString();
    const cooldownUntil = new Date(
      startedAtMs + config.recoveryCooldownSeconds * 1000,
    ).toISOString();

    const clusterHealth = await k8sService.checkClusterHealth();

    if (clusterHealth.connected) {
      try {
        const result = await k8sService.restartNetworkFunctionDeployment(normalizedId);
        const event = repositories.recordRecovery({
          targetNf: nf.name,
          deployment: nf.deployment,
          trigger: reason,
          action: result.commandEquivalent,
          startedAt,
          completedAt: null,
          durationSeconds: 0,
          outcome: 'InProgress',
          mode: 'kubernetes-live',
          cooldownUntil,
        });
        // Not awaited: a rollout takes longer than the dashboard's request timeout.
        trackRollout(event, nf, result.generation, startedAtMs).catch((error) => {
          console.warn(`[qube-backend] Could not record recovery ${event.id}: ${error.message}`);
        });
        return {
          ok: true,
          message: `Controlled rollout restart triggered for ${nf.name} in Kubernetes (${result.namespace}). Recovery time is recorded once the pod is ready.`,
          event,
        };
      } catch (error) {
        const completedAtMs = Date.now();
        const durationSeconds = Math.max(1, Math.round((completedAtMs - startedAtMs) / 1000));
        repositories.recordRecovery({
          targetNf: nf.name,
          deployment: nf.deployment,
          trigger: reason,
          action: `kubectl rollout restart deployment/${nf.deployment} -n ${config.k8sNamespace5g}`,
          startedAt,
          completedAt: new Date(completedAtMs).toISOString(),
          durationSeconds,
          outcome: 'Failed',
          mode: 'kubernetes-live',
          cooldownUntil,
        });
        throw error;
      }
    }

    if (!config.allowSimulatedRecovery) {
      throw new ServiceUnavailableError(
        `Kubernetes cluster is unavailable (${clusterHealth.reason}). Live restart aborted.`,
      );
    }

    if (config.simulationMode && simulatedLabService) {
      simulatedLabService.recoverNf(normalizedId);
    }

    const completedAt = new Date().toISOString();
    const mode = config.simulationMode ? 'simulated-lab' : 'simulated-dry-run';
    const event = repositories.recordRecovery({
      targetNf: nf.name,
      deployment: nf.deployment,
      trigger: reason,
      action: config.simulationMode
        ? `Simulated lab restart (deployment/${nf.deployment}, Minikube offline)`
        : `Simulated dry-run restart (deployment/${nf.deployment}, cluster offline)`,
      startedAt,
      completedAt,
      durationSeconds: 1,
      outcome: 'Succeeded',
      mode,
      cooldownUntil,
    });
    repositories.resolveAlertsForNf(nf.name);

    return {
      ok: true,
      message: config.simulationMode
        ? `Simulated lab: recovered ${nf.name} in backend state and recorded in SQLite (Minikube offline).`
        : `Cluster offline: recorded simulated dry-run recovery for ${nf.name} in SQLite (no live pod restarted).`,
      event,
    };
  }

  return {
    getCooldownRemainingSec,
    applyCooldownToNetworkFunctions,
    reconcileClusterFailures,
    triggerControlledRestart,
  };
}

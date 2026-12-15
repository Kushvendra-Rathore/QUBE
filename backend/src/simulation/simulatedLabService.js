import { CORE_NETWORK_FUNCTIONS, SUPPORTING_WORKLOADS } from '../config/env.js';

/**
 * Stateful in-memory 5G Core + UERANSIM simulation for environments where
 * WSL2/Docker/Minikube cannot run yet. Always marks telemetry as simulated
 * (`isSimulated: true`, `clusterConnected: false`) and never claims live K8s.
 */
export function createSimulatedLabService() {
  const nfState = new Map(
    CORE_NETWORK_FUNCTIONS.map((nf) => [
      nf.id,
      {
        id: nf.id,
        name: nf.name,
        fullName: nf.fullName,
        namespace: '5g-core',
        deployment: nf.deployment,
        podName: `${nf.deployment}-sim-7f8b9c6d4e-lab01`,
        desiredReplicas: 1,
        readyReplicas: 1,
        status: 'Running',
        restarts: 0,
        cpuPercent:
          nf.id === 'amf'
            ? 16.4
            : nf.id === 'smf'
              ? 13.8
              : nf.id === 'upf'
                ? 21.5
                : 8.6,
        memoryMiB:
          nf.id === 'amf'
            ? 144
            : nf.id === 'smf'
              ? 132
              : nf.id === 'upf'
                ? 188
                : 94,
        memoryLimitMiB: nf.memoryLimitMiB,
        restartable: true,
        cooldownRemainingSec: 0,
        age: '1h 12m',
      },
    ]),
  );

  function getClusterSnapshot() {
    const upf = nfState.get('upf');
    const amf = nfState.get('amf');
    const upfHealthy = upf?.status === 'Running';
    const amfHealthy = amf?.status === 'Running';

    const networkFunctions = CORE_NETWORK_FUNCTIONS.map((nf) => ({ ...nfState.get(nf.id) }));
    const supportingWorkloads = SUPPORTING_WORKLOADS.map((w) => ({
      id: w.id,
      name: w.name,
      namespace: '5g-core',
      podName: `${w.deployment}-sim-lab01`,
      readyReplicas: 1,
      desiredReplicas: 1,
      status: 'Running',
      restarts: 0,
    }));

    const ranStatus = {
      gnb: {
        name: 'ueransim-gnb-sim-lab01',
        ngapStatus: amfHealthy ? 'Connected' : 'Disconnected',
        amfPeer: 'open5gs-amf.5g-core:38412 (SCTP - Simulated)',
        plmn: '999-70',
        tac: 1,
      },
      ues: [
        {
          imsi: 'imsi-999700000000001',
          state: amfHealthy ? 'MM-REGISTERED' : 'DEREGISTERED',
          pduSessionState: amfHealthy && upfHealthy ? 'ACTIVE' : 'DEGRADED',
          dnn: 'internet',
          tunInterface: 'uesimtun0',
          ueIp: amfHealthy && upfHealthy ? '10.45.0.2' : 'Pending',
        },
      ],
      registeredUes: amfHealthy ? 1 : 0,
      activePduSessions: amfHealthy && upfHealthy ? 1 : 0,
      gnbConnected: amfHealthy,
    };

    return {
      connected: false,
      simulated: true,
      reason: 'Minikube/Kubernetes offline — explicit SIMULATION_MODE=true active',
      networkFunctions,
      supportingWorkloads,
      ranStatus,
    };
  }

  function getMonitoringSnapshot() {
    const upf = nfState.get('upf');
    const upfHealthy = upf?.status === 'Running';
    const now = Date.now();
    const labels = [20, 15, 10, 5, 0].map((minsAgo) =>
      new Date(now - minsAgo * 60_000).toISOString().slice(11, 16),
    );

    const timeSeries = labels.map((label, idx) => ({
      label,
      cpuAvg: Number((12.4 + idx * 0.6).toFixed(1)),
      memoryMiB: 720 + idx * 8,
      rxMbps: idx === labels.length - 1 && !upfHealthy ? 0.2 : Number((4.5 + idx * 0.4).toFixed(2)),
      txMbps: idx === labels.length - 1 && !upfHealthy ? 0.4 : Number((12.1 + idx * 0.9).toFixed(2)),
    }));

    return {
      connected: false,
      isSimulated: true,
      trafficSupported: true,
      trafficInterface: 'ogstun (Simulated Lab)',
      perNfMetrics: {},
      timeSeries,
    };
  }

  function injectFault(nfId, status = 'CrashLoopBackOff') {
    const existing = nfState.get(nfId);
    if (!existing) return null;
    const updated = {
      ...existing,
      status,
      readyReplicas: 0,
      restarts: existing.restarts + 1,
      cpuPercent: 2.1,
    };
    nfState.set(nfId, updated);
    return updated;
  }

  function recoverNf(nfId) {
    const existing = nfState.get(nfId);
    if (!existing) return null;
    const updated = {
      ...existing,
      status: 'Running',
      readyReplicas: 1,
      restarts: existing.restarts + 1,
      cpuPercent: nfId === 'upf' ? 20.8 : 14.2,
    };
    nfState.set(nfId, updated);
    return updated;
  }

  function getSimulatedLogs(nfId) {
    const entry = nfState.get(nfId);
    if (!entry) return null;
    const ts = new Date().toISOString();
    return {
      connected: true,
      podName: entry.podName,
      logs: [
        `${ts} [SIMULATED-LAB] ${entry.name} daemon running (status=${entry.status})`,
        `${ts} [SIMULATED-LAB] NRF registration target: http://open5gs-nrf:7777`,
        entry.status === 'Running'
          ? `${ts} [SIMULATED-LAB] Readiness probe passing (${entry.readyReplicas}/${entry.desiredReplicas})`
          : `${ts} [SIMULATED-LAB] ERROR: container unhealthy (${entry.status}), recovery required`,
      ],
    };
  }

  return {
    getClusterSnapshot,
    getMonitoringSnapshot,
    injectFault,
    recoverNf,
    getSimulatedLogs,
  };
}

import { useCallback, useEffect, useState } from 'react';
import { createSimulatedSnapshot } from '../data/mockTelemetry';
import {
  createBackendAlert,
  fetchNetworkFunctionLogs,
  fetchPlatformSnapshot,
  triggerControlledRestart,
  updateAlertStatus,
} from '../services/api';

const ROLLOUT_REFRESH_MS = 3000;
// Stop polling for a rollout that was never finalized, e.g. the backend was restarted.
const ROLLOUT_REFRESH_WINDOW_MS = 180_000;

function recalculateOverview(snapshot) {
  const nfs = snapshot.networkFunctions;
  const activeNfs = nfs.filter((nf) => nf.status === 'Running').length;
  const readyPods =
    nfs.reduce((sum, nf) => sum + nf.readyReplicas, 0) +
    snapshot.supportingWorkloads.reduce((sum, w) => sum + w.readyReplicas, 0);
  const totalPods =
    nfs.reduce((sum, nf) => sum + nf.desiredReplicas, 0) +
    snapshot.supportingWorkloads.reduce((sum, w) => sum + w.desiredReplicas, 0);
  const activeAlertsCount = snapshot.alerts.filter((a) => a.status === 'active').length;
  const succeededRecoveries = snapshot.recoveryHistory.filter((r) => r.outcome === 'Succeeded');
  const mttrSeconds = succeededRecoveries.length
    ? Math.round(
        succeededRecoveries.reduce((sum, r) => sum + (r.durationSeconds || 0), 0) /
          succeededRecoveries.length,
      )
    : 0;
  const healthScore = Math.round((activeNfs / Math.max(nfs.length, 1)) * 100);

  return {
    ...snapshot.overview,
    networkStatus: activeNfs === nfs.length ? 'Healthy' : activeNfs >= 4 ? 'Degraded' : 'Critical',
    coreHealthScore: healthScore,
    activeNetworkFunctions: activeNfs,
    totalNetworkFunctions: nfs.length,
    readyPods,
    totalPods,
    activeAlertsCount,
    mttrSeconds,
    recoverySuccessRate: snapshot.recoveryHistory.length
      ? Math.round((succeededRecoveries.length / snapshot.recoveryHistory.length) * 100)
      : 100,
  };
}

export function usePlatformData() {
  const [data, setData] = useState(() => createSimulatedSnapshot());
  const [loading, setLoading] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    const result = await fetchPlatformSnapshot();
    if (result.ok) {
      setData(result.data);
    } else {
      setData((prev) =>
        prev.backendConnected || prev.stale
          ? {
              ...prev,
              stale: true,
              backendConnected: false,
              clusterConnected: false,
              prometheusConnected: false,
            }
          : { ...prev, lastUpdated: new Date().toISOString() },
      );
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (!autoRefresh) return undefined;
    const id = setInterval(refresh, 10_000);
    return () => clearInterval(id);
  }, [autoRefresh, refresh]);

  const rolloutInProgress =
    data.backendConnected &&
    data.recoveryHistory.some(
      (r) =>
        r.outcome === 'InProgress' &&
        Date.now() - new Date(r.startedAt).getTime() < ROLLOUT_REFRESH_WINDOW_MS,
    );

  useEffect(() => {
    if (!rolloutInProgress) return undefined;
    const id = setInterval(refresh, ROLLOUT_REFRESH_MS);
    return () => clearInterval(id);
  }, [rolloutInProgress, refresh]);

  // Real data with no backend behind it: never apply preview actions to it.
  const blockedWhileStale = useCallback(() => {
    if (!data.stale) return false;
    setFeedback('The backend is unreachable, so nothing was changed. Press Refresh once it is back.');
    return true;
  }, [data.stale]);

  const restartNetworkFunction = useCallback(
    async (nfId, reason = 'Controlled NF restart') => {
      if (blockedWhileStale()) return;
      if (data.backendConnected) {
        try {
          const response = await triggerControlledRestart(nfId, reason);
          setFeedback(response.message || `Triggered restart for ${nfId.toUpperCase()}.`);
          await refresh();
          return;
        } catch (error) {
          setFeedback(`Restart failed: ${error.message}`);
          return;
        }
      }

      setData((prev) => {
        const target = prev.networkFunctions.find((nf) => nf.id === nfId);
        if (!target) return prev;

        const updatedNfs = prev.networkFunctions.map((nf) =>
          nf.id === nfId
            ? {
                ...nf,
                status: 'Running',
                readyReplicas: nf.desiredReplicas,
                restarts: nf.restarts + 1,
                cpuPercent: Math.max(nf.cpuPercent, 12.4),
                cooldownRemainingSec: 120,
              }
            : nf,
        );

        const updatedAlerts = prev.alerts.map((alert) =>
          alert.target.toLowerCase().includes(nfId.toLowerCase()) && alert.status === 'active'
            ? { ...alert, status: 'resolved' }
            : alert,
        );

        const newRecovery = {
          id: `REC-${203 + prev.recoveryHistory.length}`,
          targetNf: target.name,
          deployment: target.deployment,
          trigger: reason,
          action: `Simulated rollout restart (${target.deployment})`,
          startedAt: new Date().toISOString(),
          durationSeconds: 18,
          outcome: 'Succeeded',
          mode: 'simulated-preview',
        };

        const next = {
          ...prev,
          lastUpdated: new Date().toISOString(),
          networkFunctions: updatedNfs,
          alerts: updatedAlerts,
          recoveryHistory: [newRecovery, ...prev.recoveryHistory],
        };
        return { ...next, overview: recalculateOverview(next) };
      });

      setFeedback(
        `Preview mode: simulated controlled restart for ${nfId.toUpperCase()} (not persisted to SQLite/Kubernetes yet).`,
      );
    },
    [data.backendConnected, refresh, blockedWhileStale],
  );

  const simulatePreviewFailure = useCallback(
    async (nfId = 'upf') => {
      if (data.backendConnected) {
        if (data.dataSource === 'backend-simulated-lab') {
          try {
            const targetName = `${nfId.toUpperCase()} (open5gs-${nfId})`;
            const res = await createBackendAlert({
              severity: 'critical',
              source: 'simulated-lab-fault-test',
              target: targetName,
              rule: 'PodCrashLoopBackOff',
              message: `Simulated pod failure injected on ${targetName} (recorded in SQLite).`,
            });
            setFeedback(`Simulated fault injected on ${nfId.toUpperCase()} (Alert ${res.alert?.id || ''} saved in SQLite).`);
            await refresh();
          } catch (error) {
            setFeedback(`Fault injection failed: ${error.message}`);
          }
          return;
        }
        setFeedback('Preview fault injection is disabled while connected to the live backend.');
        return;
      }

      setData((prev) => {
        const target = prev.networkFunctions.find((nf) => nf.id === nfId);
        if (!target) return prev;

        const updatedNfs = prev.networkFunctions.map((nf) =>
          nf.id === nfId
            ? {
                ...nf,
                status: 'CrashLoopBackOff',
                readyReplicas: 0,
                restarts: nf.restarts + 1,
              }
            : nf,
        );

        const newAlert = {
          id: `ALT-${Math.floor(1010 + prev.alerts.length)}`,
          severity: 'critical',
          status: 'active',
          source: 'preview-fault-simulator',
          target: `${target.name} (${target.deployment})`,
          rule: 'PodCrashLoopBackOff',
          message: `Simulated pod failure injected on ${target.podName} for UI recovery testing.`,
          createdAt: new Date().toISOString(),
        };

        const next = {
          ...prev,
          lastUpdated: new Date().toISOString(),
          networkFunctions: updatedNfs,
          alerts: [newAlert, ...prev.alerts],
        };
        return { ...next, overview: recalculateOverview(next) };
      });
      setFeedback(`Preview mode: injected simulated failure on ${nfId.toUpperCase()}.`);
    },
    [data.backendConnected],
  );

  const createTestAlert = useCallback(
    async (nfId = 'upf') => {
      if (blockedWhileStale()) return;
      const targetName = `${nfId.toUpperCase()} (open5gs-${nfId})`;
      const payload = {
        severity: 'critical',
        source: 'operator-fault-test',
        target: targetName,
        rule: 'PodCrashLoopBackOff',
        message: `Test fault alert generated for ${targetName} to verify SQLite alert and recovery workflow.`,
      };

      if (data.backendConnected) {
        try {
          const res = await createBackendAlert(payload);
          setFeedback(`Recorded alert ${res.alert?.id || ''} in SQLite backend.`);
          await refresh();
          return;
        } catch (error) {
          setFeedback(`Failed to create alert: ${error.message}`);
          return;
        }
      }

      simulatePreviewFailure(nfId);
    },
    [data.backendConnected, refresh, simulatePreviewFailure, blockedWhileStale],
  );

  const loadNfLogs = useCallback(
    async (nfId) => {
      if (!data.backendConnected) {
        return {
          ok: false,
          podName: null,
          logs: [],
          message: 'Backend API is offline; Kubernetes pod logs are unavailable in preview mode.',
        };
      }
      try {
        const res = await fetchNetworkFunctionLogs(nfId);
        return {
          ok: true,
          podName: res.podName,
          logs: res.logs || [],
          message: res.logs?.length ? null : 'Pod returned no recent log lines.',
        };
      } catch (error) {
        return {
          ok: false,
          podName: null,
          logs: [],
          message: error.message,
        };
      }
    },
    [data.backendConnected],
  );

  const handleAlertAction = useCallback(
    async (alertId, action) => {
      if (blockedWhileStale()) return;
      if (data.backendConnected) {
        try {
          await updateAlertStatus(alertId, action);
          await refresh();
          return;
        } catch (error) {
          setFeedback(`Alert update failed: ${error.message}`);
          return;
        }
      }

      const nextStatus = action === 'acknowledge' ? 'acknowledged' : 'resolved';
      setData((prev) => {
        const next = {
          ...prev,
          alerts: prev.alerts.map((a) => (a.id === alertId ? { ...a, status: nextStatus } : a)),
        };
        return { ...next, overview: recalculateOverview(next) };
      });
      setFeedback(`Preview mode: alert ${alertId} marked ${nextStatus}.`);
    },
    [data.backendConnected, refresh, blockedWhileStale],
  );

  return {
    data,
    loading,
    autoRefresh,
    setAutoRefresh,
    feedback,
    clearFeedback: () => setFeedback(null),
    refresh,
    restartNetworkFunction,
    simulatePreviewFailure,
    createTestAlert,
    loadNfLogs,
    handleAlertAction,
  };
}

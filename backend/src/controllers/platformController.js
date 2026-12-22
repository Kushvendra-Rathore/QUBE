import { z } from 'zod';
import { NF_BY_ID } from '../config/env.js';

const restartBodySchema = z.object({
  reason: z.string().trim().min(3).max(200).optional(),
});

const createAlertSchema = z.object({
  severity: z.enum(['critical', 'warning', 'info']),
  source: z.string().trim().min(2).max(100),
  target: z.string().trim().min(2).max(120),
  rule: z.string().trim().min(2).max(100),
  message: z.string().trim().min(4).max(500),
});

const createDeploymentSchema = z.object({
  component: z.string().trim().min(2).max(80),
  namespace: z.string().trim().min(2).max(64).optional(),
  action: z.enum(['deploy', 'scale', 'restart', 'verify']),
  status: z.string().trim().min(2).max(40),
  details: z.string().trim().max(300).optional(),
});

export function createPlatformController({
  config,
  repositories,
  k8sService,
  prometheusService,
  ranService,
  recoveryService,
  simulatedLabService = null,
}) {
  async function gatherLiveState() {
    const [monitoring, clusterSnapshot, promAlerts] = await Promise.all([
      prometheusService.getMonitoringSnapshot(),
      k8sService.getClusterWorkloadSnapshot(),
      typeof prometheusService.getActivePrometheusAlerts === 'function'
        ? prometheusService.getActivePrometheusAlerts()
        : Promise.resolve(null),
    ]);

    const useSimulatedLab =
      !clusterSnapshot.connected && Boolean(config.simulationMode) && Boolean(simulatedLabService);

    const effectiveCluster = useSimulatedLab
      ? simulatedLabService.getClusterSnapshot()
      : clusterSnapshot;

    const effectiveMonitoring =
      !monitoring.connected && useSimulatedLab
        ? simulatedLabService.getMonitoringSnapshot()
        : monitoring;

    const workloadWithMetrics = effectiveCluster.connected
      ? await k8sService.getClusterWorkloadSnapshot(effectiveMonitoring.perNfMetrics)
      : effectiveCluster;

    recoveryService.reconcileClusterFailures(workloadWithMetrics, promAlerts);

    const networkFunctions = recoveryService.applyCooldownToNetworkFunctions(
      workloadWithMetrics.networkFunctions,
    );
    const supportingWorkloads = workloadWithMetrics.supportingWorkloads;
    const ranStatus = useSimulatedLab
      ? effectiveCluster.ranStatus
      : await ranService.getRanStatus(workloadWithMetrics);

    const clusterConnected = workloadWithMetrics.connected;
    const prometheusConnected = effectiveMonitoring.connected;
    const activeNfs = networkFunctions.filter((nf) => nf.status === 'Running').length;
    const totalNfs = networkFunctions.length;

    const readyPods =
      networkFunctions.reduce((sum, nf) => sum + nf.readyReplicas, 0) +
      supportingWorkloads.reduce((sum, w) => sum + w.readyReplicas, 0);
    const totalPods =
      networkFunctions.reduce((sum, nf) => sum + nf.desiredReplicas, 0) +
      supportingWorkloads.reduce((sum, w) => sum + w.desiredReplicas, 0);

    const alerts = repositories.listAlerts();
    const activeAlertsCount = alerts.filter((a) => a.status === 'active').length;
    const evaluation = repositories.getEvaluationMetrics({
      activeNfs,
      totalNfs,
      clusterConnected,
    });

    if (useSimulatedLab && evaluation.availabilityPercent === 0 && totalNfs > 0) {
      evaluation.availabilityPercent = Number(((activeNfs / totalNfs) * 100).toFixed(1));
    }

    if (clusterConnected) {
      repositories.recordEvaluationSnapshot({
        clusterConnected,
        activeNfs,
        totalNfs,
        mttrSeconds: evaluation.mttrSeconds,
        availabilityPercent: evaluation.availabilityPercent,
        recoverySuccessRate: evaluation.recoverySuccessRate,
      });
    }

    // A core with every function running is still not healthy if the phone cannot use it.
    const ranChecks = ranStatus.gnb
      ? [ranStatus.gnbConnected, ranStatus.registeredUes > 0 && ranStatus.activePduSessions > 0]
      : [];
    const passedRanChecks = ranChecks.filter(Boolean).length;

    const networkStatus =
      !clusterConnected && !useSimulatedLab
        ? 'Unavailable'
        : activeNfs === totalNfs && passedRanChecks === ranChecks.length
          ? 'Healthy'
          : activeNfs >= 4
            ? 'Degraded'
            : 'Critical';

    const coreHealthScore =
      clusterConnected || useSimulatedLab
        ? Math.round(((activeNfs + passedRanChecks) / Math.max(totalNfs + ranChecks.length, 1)) * 100)
        : 0;

    return {
      clusterConnected,
      clusterReason: workloadWithMetrics.reason,
      prometheusConnected,
      isSimulated: !clusterConnected,
      dataSource: clusterConnected
        ? 'kubernetes-live'
        : useSimulatedLab
          ? 'backend-simulated-lab'
          : 'backend-sqlite-cluster-offline',
      overview: {
        networkStatus,
        coreHealthScore,
        activeNetworkFunctions: activeNfs,
        totalNetworkFunctions: totalNfs,
        readyPods,
        totalPods,
        registeredUes: ranStatus.registeredUes,
        activePduSessions: ranStatus.activePduSessions,
        gnbConnected: ranStatus.gnbConnected,
        activeAlertsCount,
        mttrSeconds: evaluation.mttrSeconds,
        availabilityPercent: evaluation.availabilityPercent,
        recoverySuccessRate: evaluation.recoverySuccessRate,
      },
      networkFunctions,
      supportingWorkloads,
      ranStatus: {
        gnb: ranStatus.gnb,
        ues: ranStatus.ues,
      },
      monitoring: {
        trafficSupported: effectiveMonitoring.trafficSupported,
        trafficInterface: effectiveMonitoring.trafficInterface,
        timeSeries: effectiveMonitoring.timeSeries,
      },
      alerts,
      evaluation,
    };
  }

  return {
    async getHealth(_req, res, next) {
      try {
        const [cluster, prom] = await Promise.all([
          k8sService.checkClusterHealth(),
          prometheusService.checkHealth(),
        ]);
        const useSim = !cluster.connected && Boolean(config.simulationMode) && Boolean(simulatedLabService);

        res.json({
          status: 'ok',
          backendConnected: true,
          clusterConnected: cluster.connected,
          clusterReason: useSim
            ? 'Minikube/Kubernetes offline — explicit SIMULATION_MODE=true active'
            : cluster.reason,
          prometheusConnected: prom.connected,
          isSimulated: !cluster.connected,
          dataSource: cluster.connected
            ? 'kubernetes-live'
            : useSim
              ? 'backend-simulated-lab'
              : 'backend-sqlite-cluster-offline',
          database: {
            engine: 'sqlite',
            connected: true,
            isolatedFromOpen5gsMongo: true,
          },
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        next(err);
      }
    },

    async getDashboard(_req, res, next) {
      try {
        const state = await gatherLiveState();
        res.json({
          dataSource: state.dataSource,
          isSimulated: state.isSimulated,
          clusterConnected: state.clusterConnected,
          prometheusConnected: state.prometheusConnected,
          overview: state.overview,
        });
      } catch (err) {
        next(err);
      }
    },

    async getNetworkFunctions(_req, res, next) {
      try {
        const state = await gatherLiveState();
        res.json({
          clusterConnected: state.clusterConnected,
          networkFunctions: state.networkFunctions,
          supportingWorkloads: state.supportingWorkloads,
          ranStatus: state.ranStatus,
        });
      } catch (err) {
        next(err);
      }
    },

    async getNetworkFunctionLogs(req, res, next) {
      try {
        const nfId = String(req.params.nfId || '').toLowerCase();
        if (!NF_BY_ID[nfId]) {
          return res.status(400).json({ error: `Unknown network function '${nfId}'.` });
        }
        const tailLines = Math.min(Number(req.query.tail || 100), 500);
        const result = await k8sService.getNetworkFunctionLogs(nfId, tailLines);
        if (!result.connected) {
          if (config.simulationMode && simulatedLabService) {
            return res.json(simulatedLabService.getSimulatedLogs(nfId));
          }
          return res.status(503).json({
            error: 'Kubernetes cluster is not connected; pod logs are unavailable.',
            logs: [],
          });
        }
        return res.json(result);
      } catch (err) {
        next(err);
      }
    },

    async getMonitoring(_req, res, next) {
      try {
        const monitoring = await prometheusService.getMonitoringSnapshot();
        if (!monitoring.connected && config.simulationMode && simulatedLabService) {
          const simMonitoring = simulatedLabService.getMonitoringSnapshot();
          return res.json({
            prometheusConnected: false,
            isSimulated: true,
            trafficSupported: simMonitoring.trafficSupported,
            trafficInterface: simMonitoring.trafficInterface,
            timeSeries: simMonitoring.timeSeries,
          });
        }
        return res.json({
          prometheusConnected: monitoring.connected,
          trafficSupported: monitoring.trafficSupported,
          trafficInterface: monitoring.trafficInterface,
          timeSeries: monitoring.timeSeries,
        });
      } catch (err) {
        next(err);
      }
    },

    async getAlerts(req, res, next) {
      try {
        const state = await gatherLiveState();
        const { severity, status } = req.query;
        const alerts = repositories.listAlerts({ severity, status });
        res.json({
          clusterConnected: state.clusterConnected,
          alerts,
        });
      } catch (err) {
        next(err);
      }
    },

    async createAlert(req, res, next) {
      try {
        const parsed = createAlertSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({
            error: 'Invalid alert payload',
            details: parsed.error.flatten(),
          });
        }
        const alert = repositories.createAlert(parsed.data);
        if (config.simulationMode && simulatedLabService) {
          const matchedNf = Object.keys(NF_BY_ID).find((id) =>
            parsed.data.target.toLowerCase().includes(id),
          );
          if (matchedNf && parsed.data.severity === 'critical') {
            simulatedLabService.injectFault(matchedNf);
          }
        }
        return res.status(201).json({ alert });
      } catch (err) {
        next(err);
      }
    },

    async updateAlertStatus(req, res, next) {
      try {
        const { alertId, action } = req.params;
        if (!['acknowledge', 'resolve'].includes(action)) {
          return res.status(400).json({ error: "Invalid alert action. Use 'acknowledge' or 'resolve'." });
        }
        const updated = repositories.updateAlertStatus(alertId, action);
        if (!updated) {
          return res.status(404).json({ error: `Alert '${alertId}' not found.` });
        }
        return res.json({ alert: updated });
      } catch (err) {
        next(err);
      }
    },

    async getRecoveryHistory(_req, res, next) {
      try {
        const history = repositories.listRecoveries(100);
        const cluster = await k8sService.checkClusterHealth();
        const evaluation = repositories.getEvaluationMetrics({
          clusterConnected: cluster.connected,
        });
        res.json({ history, evaluation });
      } catch (err) {
        next(err);
      }
    },

    async getRecoveryEvaluation(_req, res, next) {
      try {
        const state = await gatherLiveState();
        res.json({
          clusterConnected: state.clusterConnected,
          evaluation: state.evaluation,
        });
      } catch (err) {
        next(err);
      }
    },

    async restartNetworkFunction(req, res, next) {
      try {
        const parsed = restartBodySchema.safeParse(req.body || {});
        if (!parsed.success) {
          return res.status(400).json({
            error: 'Invalid restart request',
            details: parsed.error.flatten(),
          });
        }
        const result = await recoveryService.triggerControlledRestart(
          req.params.nfId,
          parsed.data.reason || 'Manual operator recovery',
        );
        return res.json(result);
      } catch (err) {
        if (err.statusCode) {
          return res.status(err.statusCode).json({
            error: err.message,
            cooldownRemainingSec: err.cooldownRemainingSec,
          });
        }
        next(err);
      }
    },

    async getDeployments(_req, res, next) {
      try {
        const cluster = await k8sService.checkClusterHealth();
        const history = repositories.listDeployments(50);
        res.json({
          clusterConnected: cluster.connected,
          namespace: config.k8sNamespace5g,
          history,
        });
      } catch (err) {
        next(err);
      }
    },

    async recordDeployment(req, res, next) {
      try {
        const parsed = createDeploymentSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({
            error: 'Invalid deployment log payload',
            details: parsed.error.flatten(),
          });
        }
        const cluster = await k8sService.checkClusterHealth();
        const record = repositories.recordDeployment({
          component: parsed.data.component,
          namespace: parsed.data.namespace || config.k8sNamespace5g,
          action: parsed.data.action,
          status: parsed.data.status,
          details: parsed.data.details || '',
          mode: cluster.connected ? 'kubernetes-live' : 'manual-log',
        });
        return res.status(201).json({ deployment: record });
      } catch (err) {
        next(err);
      }
    },
  };
}

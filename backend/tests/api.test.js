import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { getRolloutState } from '../src/k8s/k8sService.js';
import { parseUeCliOutput } from '../src/ran/ranService.js';

function createOfflineStubs() {
  return {
    k8sService: {
      async checkClusterHealth() {
        return { connected: false, reason: 'Kubeconfig not configured (test)' };
      },
      async getClusterWorkloadSnapshot() {
        return {
          connected: false,
          reason: 'Kubeconfig not configured (test)',
          networkFunctions: [
            'amf',
            'smf',
            'upf',
            'nrf',
            'ausf',
            'udm',
          ].map((id) => ({
            id,
            name: id.toUpperCase(),
            fullName: id.toUpperCase(),
            namespace: '5g-core',
            deployment: `open5gs-${id}`,
            podName: 'Not deployed / cluster offline',
            desiredReplicas: 0,
            readyReplicas: 0,
            status: 'Unavailable',
            restarts: 0,
            cpuPercent: 0,
            memoryMiB: 0,
            memoryLimitMiB: 256,
            restartable: false,
            cooldownRemainingSec: 0,
            age: 'N/A',
          })),
          supportingWorkloads: [],
        };
      },
      async restartNetworkFunctionDeployment() {
        throw new Error('Should not call live restart when offline');
      },
      async getNetworkFunctionLogs() {
        return { connected: false, podName: null, logs: [] };
      },
      getKubeConfig() {
        return null;
      },
    },
    prometheusService: {
      async checkHealth() {
        return { connected: false };
      },
      async getMonitoringSnapshot() {
        return {
          connected: false,
          trafficSupported: false,
          trafficInterface: 'Unavailable (Prometheus offline)',
          perNfMetrics: {},
          timeSeries: [],
        };
      },
    },
  };
}

describe('QUBE Phase 3 Express + SQLite Backend', () => {
  it('reports honest offline Kubernetes/Prometheus status on /api/health and /api/dashboard', async () => {
    const stubs = createOfflineStubs();
    const { app, db } = createApp({
      config: { sqliteDbPath: ':memory:', nodeEnv: 'test' },
      ...stubs,
    });

    try {
      const healthRes = await request(app).get('/api/health').expect(200);
      assert.equal(healthRes.body.backendConnected, true);
      assert.equal(healthRes.body.clusterConnected, false);
      assert.equal(healthRes.body.prometheusConnected, false);
      assert.equal(healthRes.body.isSimulated, true);
      assert.equal(healthRes.body.database.engine, 'sqlite');
      assert.equal(healthRes.body.database.isolatedFromOpen5gsMongo, true);

      const dashRes = await request(app).get('/api/dashboard').expect(200);
      assert.equal(dashRes.body.isSimulated, true);
      assert.equal(dashRes.body.overview.networkStatus, 'Unavailable');
      assert.equal(dashRes.body.overview.coreHealthScore, 0);
      assert.equal(dashRes.body.overview.registeredUes, 0);

      const monRes = await request(app).get('/api/monitoring').expect(200);
      assert.equal(monRes.body.prometheusConnected, false);
      assert.equal(monRes.body.trafficSupported, false);
      assert.deepEqual(monRes.body.timeSeries, []);
    } finally {
      db.close();
    }
  });

  it('persists alerts in SQLite and supports acknowledge and resolve workflows', async () => {
    const stubs = createOfflineStubs();
    const { app, db } = createApp({
      config: { sqliteDbPath: ':memory:', nodeEnv: 'test' },
      ...stubs,
    });

    try {
      const createRes = await request(app)
        .post('/api/alerts')
        .send({
          severity: 'critical',
          source: 'test-suite',
          target: 'UPF (open5gs-upf)',
          rule: 'PodCrashLoopBackOff',
          message: 'Test alert for UPF failure',
        })
        .expect(201);

      const alertId = createRes.body.alert.id;
      assert.equal(createRes.body.alert.status, 'active');

      const listRes = await request(app).get('/api/alerts').expect(200);
      assert.equal(listRes.body.alerts.length, 1);
      assert.equal(listRes.body.alerts[0].id, alertId);

      const ackRes = await request(app).post(`/api/alerts/${alertId}/acknowledge`).expect(200);
      assert.equal(ackRes.body.alert.status, 'acknowledged');

      const resRes = await request(app).post(`/api/alerts/${alertId}/resolve`).expect(200);
      assert.equal(resRes.body.alert.status, 'resolved');

      await request(app).post(`/api/alerts/${alertId}/invalid`).expect(400);
      await request(app).post('/api/alerts/ALT-MISSING/resolve').expect(404);
    } finally {
      db.close();
    }
  });

  it('enforces NF whitelist, cooldown protection, and SQLite recovery history', async () => {
    const stubs = createOfflineStubs();
    const { app, db } = createApp({
      config: {
        sqliteDbPath: ':memory:',
        nodeEnv: 'test',
        recoveryCooldownSeconds: 120,
        allowSimulatedRecovery: true,
      },
      ...stubs,
    });

    try {
      await request(app)
        .post('/api/recovery/restart/arbitrary-pod')
        .send({ reason: 'Invalid target test' })
        .expect(400);

      await request(app)
        .post('/api/alerts')
        .send({
          severity: 'critical',
          source: 'test-suite',
          target: 'UPF (open5gs-upf)',
          rule: 'NF_CrashLoopBackOff',
          message: 'UPF down before recovery',
        })
        .expect(201);

      const restartRes = await request(app)
        .post('/api/recovery/restart/upf')
        .send({ reason: 'Unit test controlled recovery' })
        .expect(200);

      assert.equal(restartRes.body.ok, true);
      assert.equal(restartRes.body.event.targetNf, 'UPF');
      assert.equal(restartRes.body.event.mode, 'simulated-dry-run');

      // Second immediate restart must be blocked by cooldown
      const cooldownRes = await request(app)
        .post('/api/recovery/restart/upf')
        .send({ reason: 'Should hit cooldown' })
        .expect(429);
      assert.ok(cooldownRes.body.cooldownRemainingSec > 0);

      // Recovery history and evaluation metrics reflect SQLite state
      const histRes = await request(app).get('/api/recovery/history').expect(200);
      assert.equal(histRes.body.history.length, 1);
      assert.equal(histRes.body.evaluation.totalRecoveries, 1);
      assert.equal(histRes.body.evaluation.recoverySuccessRate, 100);

      // Matching UPF alert was resolved upon recovery
      const alertsRes = await request(app).get('/api/alerts').expect(200);
      assert.equal(alertsRes.body.alerts[0].status, 'resolved');
    } finally {
      db.close();
    }
  });

  it('does not report a healthy network while the phone is disconnected', async () => {
    const nf = { id: 'amf', name: 'AMF', status: 'Running', readyReplicas: 1, desiredReplicas: 1 };
    let registeredUes = 0;
    const { app, db } = createApp({
      config: { sqliteDbPath: ':memory:', nodeEnv: 'test' },
      k8sService: {
        async checkClusterHealth() {
          return { connected: true, reason: null };
        },
        async getClusterWorkloadSnapshot() {
          return { connected: true, reason: null, networkFunctions: [nf], supportingWorkloads: [] };
        },
      },
      prometheusService: createOfflineStubs().prometheusService,
      ranService: {
        async getRanStatus() {
          return {
            gnb: { name: 'gnb' },
            ues: [],
            registeredUes,
            activePduSessions: registeredUes,
            gnbConnected: true,
          };
        },
      },
    });

    try {
      const down = await request(app).get('/api/dashboard').expect(200);
      assert.notEqual(down.body.overview.networkStatus, 'Healthy');
      assert.equal(down.body.overview.coreHealthScore, 67);

      registeredUes = 1;
      const up = await request(app).get('/api/dashboard').expect(200);
      assert.equal(up.body.overview.networkStatus, 'Healthy');
      assert.equal(up.body.overview.coreHealthScore, 100);
    } finally {
      db.close();
    }
  });

  it('warns about restart counts only while the latest restart is recent', async () => {
    const nf = {
      id: 'amf',
      name: 'AMF',
      deployment: 'open5gs-amf',
      podName: 'open5gs-amf-1',
      status: 'Running',
      readyReplicas: 1,
      desiredReplicas: 1,
      restarts: 3,
      lastRestartAt: new Date().toISOString(),
    };
    const { app, db, runBackgroundReconcile } = createApp({
      config: { sqliteDbPath: ':memory:', nodeEnv: 'test' },
      k8sService: {
        async checkClusterHealth() {
          return { connected: true, reason: null };
        },
        async getClusterWorkloadSnapshot() {
          return { connected: true, reason: null, networkFunctions: [nf], supportingWorkloads: [] };
        },
      },
      prometheusService: createOfflineStubs().prometheusService,
    });
    const statuses = async () => {
      await runBackgroundReconcile();
      return db.prepare('SELECT status FROM alerts').all().map((row) => row.status);
    };

    try {
      assert.deepEqual(await statuses(), ['active']);

      nf.lastRestartAt = new Date(Date.now() - 11 * 60 * 1000).toISOString();
      assert.deepEqual(await statuses(), ['resolved']);
      assert.deepEqual(await statuses(), ['resolved']);
    } finally {
      db.close();
    }
  });

  it('detects live K8s pod failures, triggers live restart, and logs deployments', async () => {
    let restartCalled = false;
    const mockK8s = {
      async checkClusterHealth() {
        return { connected: true, reason: null };
      },
      async getClusterWorkloadSnapshot() {
        return {
          connected: true,
          reason: null,
          networkFunctions: [
            {
              id: 'amf',
              name: 'AMF',
              fullName: 'Access and Mobility Management Function',
              namespace: '5g-core',
              deployment: 'open5gs-amf',
              podName: 'open5gs-amf-1',
              desiredReplicas: 1,
              readyReplicas: 1,
              status: 'Running',
              restarts: 0,
              cpuPercent: 10,
              memoryMiB: 120,
              memoryLimitMiB: 512,
              restartable: true,
              cooldownRemainingSec: 0,
              age: '10m',
            },
            {
              id: 'upf',
              name: 'UPF',
              fullName: 'User Plane Function',
              namespace: '5g-core',
              deployment: 'open5gs-upf',
              podName: 'open5gs-upf-1',
              desiredReplicas: 1,
              readyReplicas: 0,
              status: 'CrashLoopBackOff',
              restarts: 2,
              cpuPercent: 2,
              memoryMiB: 150,
              memoryLimitMiB: 512,
              restartable: true,
              cooldownRemainingSec: 0,
              age: '5m',
            },
          ],
          supportingWorkloads: [],
        };
      },
      async restartNetworkFunctionDeployment(nfId) {
        restartCalled = true;
        return {
          deployment: `open5gs-${nfId}`,
          namespace: '5g-core',
          restartedAt: new Date().toISOString(),
          commandEquivalent: `kubectl rollout restart deployment/open5gs-${nfId} -n 5g-core`,
        };
      },
      async waitForDeploymentRollout() {},
      async getNetworkFunctionLogs() {
        return { connected: true, podName: 'open5gs-upf-1', logs: ['PFCP setup ok'] };
      },
      getKubeConfig() {
        return null;
      },
    };

    const { app, db } = createApp({
      config: { sqliteDbPath: ':memory:', nodeEnv: 'test' },
      k8sService: mockK8s,
      prometheusService: createOfflineStubs().prometheusService,
    });

    try {
      const dashRes = await request(app).get('/api/dashboard').expect(200);
      assert.equal(dashRes.body.isSimulated, false);
      assert.equal(dashRes.body.dataSource, 'kubernetes-live');
      assert.equal(dashRes.body.overview.networkStatus, 'Critical');
      assert.equal(dashRes.body.overview.activeAlertsCount, 1);

      const restartRes = await request(app)
        .post('/api/recovery/restart/upf')
        .send({ reason: 'Recover crashed UPF' })
        .expect(200);

      assert.equal(restartCalled, true);
      assert.equal(restartRes.body.event.mode, 'kubernetes-live');

      const depRes = await request(app)
        .post('/api/deployments')
        .send({
          component: 'open5gs-upf',
          action: 'deploy',
          status: 'Applied',
          details: 'Phase 4 test deployment entry',
        })
        .expect(201);
      assert.equal(depRes.body.deployment.component, 'open5gs-upf');

      const listDepRes = await request(app).get('/api/deployments').expect(200);
      assert.equal(listDepRes.body.history.length, 1);
    } finally {
      db.close();
    }
  });

  it('syncs Prometheus firing alerts and live resource/traffic telemetry into SQLite and APIs', async () => {
    const mockK8s = {
      async checkClusterHealth() {
        return { connected: true, reason: null };
      },
      async getClusterWorkloadSnapshot(perNfMetrics = {}) {
        return {
          connected: true,
          reason: null,
          networkFunctions: [
            {
              id: 'upf',
              name: 'UPF',
              fullName: 'User Plane Function',
              namespace: '5g-core',
              deployment: 'open5gs-upf',
              podName: 'open5gs-upf-1',
              desiredReplicas: 1,
              readyReplicas: 1,
              status: 'Running',
              restarts: 0,
              cpuPercent: perNfMetrics.upf?.cpuPercent ?? 0,
              memoryMiB: perNfMetrics.upf?.memoryMiB ?? 0,
              memoryLimitMiB: 512,
              restartable: true,
              cooldownRemainingSec: 0,
              age: '15m',
            },
          ],
          supportingWorkloads: [],
        };
      },
      async restartNetworkFunctionDeployment() {
        return {};
      },
      async getNetworkFunctionLogs() {
        return { connected: true, podName: 'open5gs-upf-1', logs: [] };
      },
      getKubeConfig() {
        return null;
      },
    };

    const mockProm = {
      async checkHealth() {
        return { connected: true };
      },
      async getMonitoringSnapshot() {
        return {
          connected: true,
          trafficSupported: true,
          trafficInterface: 'open5gs-upf pod network',
          perNfMetrics: { upf: { cpuPercent: 19.5, memoryMiB: 210 } },
          timeSeries: [{ label: '23:30', cpuAvg: 19.5, memoryMiB: 210, rxMbps: 3.2, txMbps: 8.7 }],
        };
      },
      async getActivePrometheusAlerts() {
        return [
          {
            rule: 'HighUEAuthFailureSpike',
            severity: 'warning',
            target: 'open5gs-amf',
            message: 'More than 5 UE authentication failures detected on AMF within 5 minutes.',
            fingerprint: 'prom-HighUEAuthFailureSpike-open5gs-amf',
          },
        ];
      },
    };

    const { app, db, runBackgroundReconcile } = createApp({
      config: { sqliteDbPath: ':memory:', nodeEnv: 'test' },
      k8sService: mockK8s,
      prometheusService: mockProm,
    });

    try {
      await runBackgroundReconcile();
      await runBackgroundReconcile();

      const alertsRes = await request(app).get('/api/alerts').expect(200);
      assert.equal(alertsRes.body.alerts.length, 1);
      assert.equal(alertsRes.body.alerts[0].rule, 'HighUEAuthFailureSpike');

      const monRes = await request(app).get('/api/monitoring').expect(200);
      assert.equal(monRes.body.prometheusConnected, true);
      assert.equal(monRes.body.trafficSupported, true);
      assert.equal(monRes.body.timeSeries.length, 1);

      const nfRes = await request(app).get('/api/network-functions').expect(200);
      assert.equal(nfRes.body.networkFunctions[0].cpuPercent, 19.5);
      assert.equal(nfRes.body.networkFunctions[0].memoryMiB, 210);
    } finally {
      db.close();
    }
  });

  it('reopens a resolved alert when the same fingerprint fires again', async () => {
    const stubs = createOfflineStubs();
    const offline = await stubs.k8sService.getClusterWorkloadSnapshot();
    const mockK8s = {
      ...stubs.k8sService,
      async checkClusterHealth() {
        return { connected: true, reason: null };
      },
      async getClusterWorkloadSnapshot() {
        return {
          ...offline,
          connected: true,
          reason: null,
          networkFunctions: offline.networkFunctions.map((nf) => ({
            ...nf,
            status: 'Running',
            restarts: nf.id === 'upf' ? 2 : 0,
            lastRestartAt: new Date().toISOString(),
          })),
        };
      },
    };

    const { app, db, runBackgroundReconcile } = createApp({
      config: { sqliteDbPath: ':memory:', nodeEnv: 'test' },
      ...stubs,
      k8sService: mockK8s,
    });

    try {
      await runBackgroundReconcile();
      const first = await request(app).get('/api/alerts').expect(200);
      await runBackgroundReconcile();
      const second = await request(app).get('/api/alerts').expect(200);

      assert.equal(second.body.alerts.length, 1);
      assert.equal(second.body.alerts[0].rule, 'PodRestartCountElevated');
      assert.equal(second.body.alerts[0].status, 'active');
      assert.equal(second.body.alerts[0].id, first.body.alerts[0].id);
    } finally {
      db.close();
    }
  });

  it('measures live recovery time until the rollout is ready, not until the request is sent', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
    const stubs = createOfflineStubs();
    const rollouts = {};
    const { app, db } = createApp({
      config: { sqliteDbPath: ':memory:', nodeEnv: 'test' },
      ...stubs,
      k8sService: {
        ...stubs.k8sService,
        async checkClusterHealth() {
          return { connected: true, reason: null };
        },
        async restartNetworkFunctionDeployment(nfId) {
          return { namespace: '5g-core', generation: 7, commandEquivalent: `restart ${nfId}` };
        },
        waitForDeploymentRollout(nfId, generation) {
          assert.equal(generation, 7);
          return new Promise((resolve, reject) => {
            rollouts[nfId] = { resolve, reject };
          });
        },
      },
    });
    const history = async () => (await request(app).get('/api/recovery/history').expect(200)).body;

    try {
      const res = await request(app).post('/api/recovery/restart/upf').send({}).expect(200);
      assert.equal(res.body.event.outcome, 'InProgress');

      const during = await history();
      assert.equal(during.history[0].outcome, 'InProgress');
      assert.equal(during.evaluation.mttrSeconds, 0);
      assert.equal(during.evaluation.recoverySuccessRate, 100);

      t.mock.timers.tick(14_000);
      rollouts.upf.resolve();
      const succeeded = await history();
      assert.equal(succeeded.history[0].outcome, 'Succeeded');
      assert.equal(succeeded.history[0].durationSeconds, 14);
      assert.equal(succeeded.evaluation.mttrSeconds, 14);

      await request(app).post('/api/recovery/restart/amf').send({}).expect(200);
      t.mock.timers.tick(120_000);
      rollouts.amf.reject(new Error('not ready within 120s'));
      const failed = await history();
      assert.equal(failed.history.find((r) => r.targetNf === 'AMF').outcome, 'Failed');
      assert.equal(failed.evaluation.mttrSeconds, 14);
      assert.equal(failed.evaluation.recoverySuccessRate, 50);
    } finally {
      db.close();
    }
  });

  it('treats a rollout as complete only when the new pods have replaced the old ones', () => {
    const deployment = (status, replicas = 1) => ({ spec: { replicas }, status });
    const ready = { observedGeneration: 2, replicas: 1, updatedReplicas: 1, availableReplicas: 1 };

    assert.equal(getRolloutState(deployment(ready), 2), 'complete');
    // Old pod still counted as ready because the controller has not seen the restart yet.
    assert.equal(getRolloutState(deployment(ready), 3), 'pending');
    // Rolling update: old pod still running next to the new one.
    assert.equal(getRolloutState(deployment({ ...ready, replicas: 2 }), 2), 'pending');
    // Recreate: old pod removed, new pod not ready.
    assert.equal(getRolloutState(deployment({ ...ready, availableReplicas: 0 }), 2), 'pending');
    assert.equal(getRolloutState(deployment({ observedGeneration: 2 }, 0), 2), 'failed');
    assert.equal(
      getRolloutState(
        deployment({
          ...ready,
          availableReplicas: 0,
          conditions: [{ type: 'Progressing', reason: 'ProgressDeadlineExceeded' }],
        }),
        2,
      ),
      'failed',
    );
  });

  it('resolves Prometheus alerts once they stop firing, but not while Prometheus is unreadable', async () => {
    const stubs = createOfflineStubs();
    let firing = [
      {
        rule: 'PodNotReady',
        severity: 'critical',
        target: 'seed-job-pod',
        message: 'not ready',
        fingerprint: 'prom-PodNotReady-seed-job-pod',
      },
    ];
    const { app, db, runBackgroundReconcile } = createApp({
      config: { sqliteDbPath: ':memory:', nodeEnv: 'test' },
      k8sService: {
        ...stubs.k8sService,
        async checkClusterHealth() {
          return { connected: true, reason: null };
        },
        async getClusterWorkloadSnapshot() {
          return { connected: true, reason: null, networkFunctions: [], supportingWorkloads: [] };
        },
      },
      prometheusService: {
        ...stubs.prometheusService,
        async getActivePrometheusAlerts() {
          return firing;
        },
      },
    });
    const statusAfterReconcile = async () => {
      await runBackgroundReconcile();
      return db.prepare('SELECT status FROM alerts').get().status;
    };

    try {
      assert.equal(await statusAfterReconcile(), 'active');
      firing = null;
      assert.equal(await statusAfterReconcile(), 'active');
      firing = [];
      assert.equal(await statusAfterReconcile(), 'resolved');
    } finally {
      db.close();
    }
  });

  it('keeps dry-run and abandoned events out of live recovery figures', async () => {
    const { app, db, repositories } = createApp({
      config: { sqliteDbPath: ':memory:', nodeEnv: 'test' },
      ...createOfflineStubs(),
    });
    const record = (mode, outcome, durationSeconds, ageMs = 0) =>
      repositories.recordRecovery({
        targetNf: 'UPF',
        deployment: 'open5gs-upf',
        trigger: 'test',
        action: 'restart',
        startedAt: new Date(Date.now() - ageMs).toISOString(),
        completedAt: null,
        durationSeconds,
        outcome,
        mode,
        cooldownUntil: null,
      });

    try {
      record('simulated-dry-run', 'Succeeded', 1);
      record('kubernetes-live', 'Succeeded', 17);
      record('kubernetes-live', 'InProgress', 0, 3_600_000);

      const res = await request(app).get('/api/recovery/history').expect(200);
      assert.equal(res.body.evaluation.mttrSeconds, 17);
      assert.equal(res.body.evaluation.recoverySuccessRate, 100);
      assert.equal(res.body.history.filter((r) => r.outcome === 'Unknown').length, 1);
    } finally {
      db.close();
    }
  });

  it('stops auto-recovery at the retry limit and never restarts the same NF twice at once', async () => {
    const stubs = createOfflineStubs();
    let restarts = 0;
    const { app, db, runBackgroundReconcile } = createApp({
      config: {
        sqliteDbPath: ':memory:',
        nodeEnv: 'test',
        autoRecoveryEnabled: true,
        recoveryCooldownSeconds: 0,
        recoveryMaxRetriesWindow: 2,
      },
      prometheusService: stubs.prometheusService,
      k8sService: {
        ...stubs.k8sService,
        async checkClusterHealth() {
          return { connected: true, reason: null };
        },
        async getClusterWorkloadSnapshot() {
          return {
            connected: true,
            reason: null,
            supportingWorkloads: [],
            networkFunctions: [
              { id: 'upf', name: 'UPF', status: 'CrashLoopBackOff', restarts: 0, restartable: true },
            ],
          };
        },
        async restartNetworkFunctionDeployment() {
          restarts += 1;
          return { namespace: '5g-core', generation: 1, commandEquivalent: 'restart' };
        },
        async waitForDeploymentRollout() {},
      },
    });
    const settle = () => new Promise((resolve) => setImmediate(resolve));

    try {
      await Promise.all([runBackgroundReconcile(), runBackgroundReconcile()]);
      await settle();
      assert.equal(restarts, 1);

      for (let i = 0; i < 4; i += 1) {
        await runBackgroundReconcile();
        await settle();
      }
      assert.equal(restarts, 2);
      // A person can still restart it manually after automation gives up.
      await request(app).post('/api/recovery/restart/upf').send({}).expect(200);
      assert.equal(restarts, 3);
    } finally {
      db.close();
    }
  });

  it('supports explicit SIMULATION_MODE while keeping clusterConnected=false and isSimulated=true', async () => {
    const stubs = createOfflineStubs();
    const { app, db } = createApp({
      config: {
        sqliteDbPath: ':memory:',
        nodeEnv: 'test',
        simulationMode: true,
      },
      ...stubs,
    });

    try {
      const healthRes = await request(app).get('/api/health').expect(200);
      assert.equal(healthRes.body.clusterConnected, false);
      assert.equal(healthRes.body.isSimulated, true);
      assert.equal(healthRes.body.dataSource, 'backend-simulated-lab');

      const dashRes = await request(app).get('/api/dashboard').expect(200);
      assert.equal(dashRes.body.overview.networkStatus, 'Healthy');
      assert.equal(dashRes.body.overview.activeNetworkFunctions, 6);

      await request(app)
        .post('/api/alerts')
        .send({
          severity: 'critical',
          source: 'test-suite',
          target: 'UPF (open5gs-upf)',
          rule: 'PodCrashLoopBackOff',
          message: 'Injected fault in simulation mode',
        })
        .expect(201);

      const degradedRes = await request(app).get('/api/dashboard').expect(200);
      assert.equal(degradedRes.body.overview.networkStatus, 'Degraded');
      assert.equal(degradedRes.body.overview.activeNetworkFunctions, 5);

      const recoverRes = await request(app)
        .post('/api/recovery/restart/upf')
        .send({ reason: 'Recover simulated UPF' })
        .expect(200);
      assert.equal(recoverRes.body.event.mode, 'simulated-lab');

      const healthyAgainRes = await request(app).get('/api/dashboard').expect(200);
      assert.equal(healthyAgainRes.body.overview.networkStatus, 'Healthy');
    } finally {
      db.close();
    }
  });

  it('accurately parses PS-ACTIVE vs PS-ACTIVE-PENDING in UERANSIM CLI output', () => {
    const active = parseUeCliOutput(`
      imsi-999700000000001
      mm-state: MM-REGISTERED/NORMAL-SERVICE
      PDU Session1:
        state: PS-ACTIVE
        address: 10.45.0.3
    `);
    assert.equal(active.imsi, 'imsi-999700000000001');
    assert.equal(active.state, 'MM-REGISTERED');
    assert.equal(active.pduSessionState, 'ACTIVE');
    assert.equal(active.ueIp, '10.45.0.3');

    const pending = parseUeCliOutput(`
      imsi-999700000000001
      mm-state: MM-REGISTERED/NORMAL-SERVICE
      PDU Session1:
        state: PS-ACTIVE-PENDING
        address: null
    `);
    assert.equal(pending.state, 'MM-REGISTERED');
    assert.equal(pending.pduSessionState, 'PENDING');
    assert.equal(pending.ueIp, 'Pending');
  });
});

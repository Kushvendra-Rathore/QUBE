import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { loadConfig } from './config/env.js';
import { initDatabase } from './db/sqlite.js';
import { createRepositories } from './db/repositories.js';
import { createK8sService } from './k8s/k8sService.js';
import { createPrometheusService } from './monitoring/prometheusService.js';
import { createRanService } from './ran/ranService.js';
import { createRecoveryService } from './recovery/recoveryService.js';
import { createSimulatedLabService } from './simulation/simulatedLabService.js';
import { createPlatformController } from './controllers/platformController.js';
import { createApiRoutes } from './routes/apiRoutes.js';

export function createApp(overrides = {}) {
  const config = loadConfig(overrides.config || {});
  const db = overrides.db || initDatabase(config.sqliteDbPath);
  const repositories = overrides.repositories || createRepositories(db);

  const k8sService = overrides.k8sService || createK8sService(config);
  const prometheusService = overrides.prometheusService || createPrometheusService(config);
  const ranService = overrides.ranService || createRanService(config, k8sService);
  const simulatedLabService = overrides.simulatedLabService || createSimulatedLabService();
  const recoveryService =
    overrides.recoveryService ||
    createRecoveryService(config, repositories, k8sService, simulatedLabService);

  const controller = createPlatformController({
    config,
    repositories,
    k8sService,
    prometheusService,
    ranService,
    recoveryService,
    simulatedLabService,
  });

  async function runBackgroundReconcile() {
    const cluster = await k8sService.checkClusterHealth();
    if (!cluster.connected) return;
    const [snapshot, promAlerts] = await Promise.all([
      k8sService.getClusterWorkloadSnapshot(),
      typeof prometheusService.getActivePrometheusAlerts === 'function'
        ? prometheusService.getActivePrometheusAlerts()
        : Promise.resolve(null),
    ]);
    recoveryService.reconcileClusterFailures(snapshot, promAlerts);
  }

  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: config.corsOrigin,
      credentials: false,
    }),
  );
  app.use(express.json({ limit: '256kb' }));
  if (config.nodeEnv !== 'test') {
    app.use(morgan('dev'));
  }

  app.get('/', (_req, res) => {
    res.json({
      service: 'qube-5g-backend',
      status: 'running',
      dashboardUrl: config.corsOrigin,
      endpoints: [
        '/api/health',
        '/api/dashboard',
        '/api/network-functions',
        '/api/monitoring',
        '/api/alerts',
        '/api/recovery/history',
        '/api/recovery/evaluation',
        '/api/deployments',
      ],
    });
  });

  app.get('/api', (_req, res) => {
    res.redirect('/');
  });

  app.get('/', (_req, res) => {
    res.json({
      service: 'QUBE 5G Control Plane API',
      health: '/api/health',
      dashboard: config.corsOrigin,
    });
  });

  app.use('/api', createApiRoutes(controller));

  app.use((_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  app.use((err, _req, res, _next) => {
    const status = err.statusCode || 500;
    res.status(status).json({
      error: err.message || 'Internal server error',
    });
  });

  return {
    app,
    db,
    config,
    repositories,
    k8sService,
    prometheusService,
    recoveryService,
    runBackgroundReconcile,
  };
}

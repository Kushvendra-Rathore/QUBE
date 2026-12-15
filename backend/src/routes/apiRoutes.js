import { Router } from 'express';

export function createApiRoutes(controller) {
  const router = Router();

  router.get('/health', controller.getHealth);
  router.get('/dashboard', controller.getDashboard);

  router.get('/network-functions', controller.getNetworkFunctions);
  router.get('/network-functions/:nfId/logs', controller.getNetworkFunctionLogs);

  router.get('/monitoring', controller.getMonitoring);

  router.get('/alerts', controller.getAlerts);
  router.post('/alerts', controller.createAlert);
  router.post('/alerts/:alertId/:action', controller.updateAlertStatus);

  router.get('/recovery/history', controller.getRecoveryHistory);
  router.get('/recovery/evaluation', controller.getRecoveryEvaluation);
  router.post('/recovery/restart/:nfId', controller.restartNetworkFunction);

  router.get('/deployments', controller.getDeployments);
  router.post('/deployments', controller.recordDeployment);

  return router;
}

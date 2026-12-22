import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendRoot = path.resolve(__dirname, '..', '..');

dotenv.config({ path: path.join(backendRoot, '.env') });

/**
 * Authoritative whitelist of 5G Core Network Functions managed by the platform.
 * Any restart or log action is strictly validated against this map to prevent
 * arbitrary Kubernetes resource manipulation.
 */
export const CORE_NETWORK_FUNCTIONS = [
  {
    id: 'amf',
    name: 'AMF',
    fullName: 'Access and Mobility Management Function',
    deployment: 'open5gs-amf',
    labelSelector: 'app=open5gs-amf',
    memoryLimitMiB: 512,
  },
  {
    id: 'smf',
    name: 'SMF',
    fullName: 'Session Management Function',
    deployment: 'open5gs-smf',
    labelSelector: 'app=open5gs-smf',
    memoryLimitMiB: 512,
  },
  {
    id: 'upf',
    name: 'UPF',
    fullName: 'User Plane Function',
    deployment: 'open5gs-upf',
    labelSelector: 'app=open5gs-upf',
    memoryLimitMiB: 512,
  },
  {
    id: 'nrf',
    name: 'NRF',
    fullName: 'Network Repository Function',
    deployment: 'open5gs-nrf',
    labelSelector: 'app=open5gs-nrf',
    memoryLimitMiB: 256,
  },
  {
    id: 'ausf',
    name: 'AUSF',
    fullName: 'Authentication Server Function',
    deployment: 'open5gs-ausf',
    labelSelector: 'app=open5gs-ausf',
    memoryLimitMiB: 256,
  },
  {
    id: 'udm',
    name: 'UDM',
    fullName: 'Unified Data Management',
    deployment: 'open5gs-udm',
    labelSelector: 'app=open5gs-udm',
    memoryLimitMiB: 256,
  },
];

export const NF_BY_ID = Object.fromEntries(CORE_NETWORK_FUNCTIONS.map((nf) => [nf.id, nf]));

export const SUPPORTING_WORKLOADS = [
  {
    id: 'mongodb',
    name: 'MongoDB (Subscriber DB)',
    deployment: 'open5gs-mongodb',
    labelSelector: 'app=open5gs-mongodb',
  },
  {
    id: 'ueransim-gnb',
    name: 'UERANSIM gNB (nr-gnb)',
    deployment: 'ueransim-gnb',
    labelSelector: 'app=ueransim-gnb',
  },
  {
    id: 'ueransim-ue',
    name: 'UERANSIM UE (nr-ue)',
    deployment: 'ueransim-ue',
    labelSelector: 'app=ueransim-ue',
  },
];

export function loadConfig(overrides = {}) {
  const dbPathRaw = overrides.sqliteDbPath || process.env.SQLITE_DB_PATH || './data/platform.db';
  const sqliteDbPath =
    dbPathRaw === ':memory:'
      ? ':memory:'
      : path.isAbsolute(dbPathRaw)
        ? dbPathRaw
        : path.resolve(backendRoot, dbPathRaw);

  const nodeEnv = overrides.nodeEnv ?? process.env.NODE_ENV ?? 'development';
  return {
    port: Number(overrides.port ?? process.env.PORT ?? 5000),
    // The API has no login, so only this machine can reach it unless HOST says otherwise.
    host: overrides.host ?? process.env.HOST ?? '127.0.0.1',
    nodeEnv,
    corsOrigin: overrides.corsOrigin ?? process.env.CORS_ORIGIN ?? 'http://localhost:3000',
    sqliteDbPath,
    k8sNamespace5g: overrides.k8sNamespace5g ?? process.env.K8S_NAMESPACE_5G ?? '5g-core',
    k8sNamespaceMonitoring:
      overrides.k8sNamespaceMonitoring ?? process.env.K8S_NAMESPACE_MONITORING ?? 'monitoring',
    k8sInCluster:
      overrides.k8sInCluster ?? String(process.env.K8S_IN_CLUSTER || 'false').toLowerCase() === 'true',
    prometheusUrl: overrides.prometheusUrl ?? process.env.PROMETHEUS_URL ?? 'http://localhost:9090',
    grafanaUrl: overrides.grafanaUrl ?? process.env.GRAFANA_URL ?? 'http://localhost:3001',
    autoRecoveryEnabled:
      overrides.autoRecoveryEnabled ??
      String(process.env.AUTO_RECOVERY_ENABLED || 'false').toLowerCase() === 'true',
    recoveryCooldownSeconds: Number(
      overrides.recoveryCooldownSeconds ?? process.env.RECOVERY_COOLDOWN_SECONDS ?? 120,
    ),
    recoveryRolloutTimeoutSeconds: Number(
      overrides.recoveryRolloutTimeoutSeconds ??
        process.env.RECOVERY_ROLLOUT_TIMEOUT_SECONDS ??
        120,
    ),
    recoveryMaxRetriesWindow: Number(
      overrides.recoveryMaxRetriesWindow ?? process.env.RECOVERY_MAX_RETRIES_WINDOW ?? 2,
    ),
    recoveryRetryWindowSeconds: Number(
      overrides.recoveryRetryWindowSeconds ?? process.env.RECOVERY_RETRY_WINDOW_SECONDS ?? 600,
    ),
    allowSimulatedRecovery:
      overrides.allowSimulatedRecovery ??
      String(process.env.ALLOW_SIMULATED_RECOVERY || 'true').toLowerCase() === 'true',
    simulationMode:
      overrides.simulationMode ??
      (nodeEnv === 'test'
        ? false
        : String(process.env.SIMULATION_MODE || 'false').toLowerCase() === 'true'),
    healthPollIntervalMs: Number(
      overrides.healthPollIntervalMs ?? process.env.HEALTH_POLL_INTERVAL_MS ?? 10000,
    ),
  };
}

import { CORE_NETWORK_FUNCTIONS } from '../config/env.js';

export function createPrometheusService(config) {
  const baseUrl = config.prometheusUrl.replace(/\/+$/, '');

  async function queryInstant(promql) {
    const url = `${baseUrl}/api/v1/query?query=${encodeURIComponent(promql)}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
    if (!response.ok) {
      throw new Error(`Prometheus HTTP ${response.status}`);
    }
    const payload = await response.json();
    if (payload.status !== 'success') {
      throw new Error(payload.error || 'Prometheus query failed');
    }
    return payload.data?.result || [];
  }

  async function queryRange(promql, minutes = 30, stepSeconds = 300) {
    const end = Math.floor(Date.now() / 1000);
    const start = end - minutes * 60;
    const url = `${baseUrl}/api/v1/query_range?query=${encodeURIComponent(promql)}&start=${start}&end=${end}&step=${stepSeconds}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(2500) });
    if (!response.ok) {
      throw new Error(`Prometheus range HTTP ${response.status}`);
    }
    const payload = await response.json();
    if (payload.status !== 'success') {
      throw new Error(payload.error || 'Prometheus range query failed');
    }
    return payload.data?.result || [];
  }

  async function checkHealth() {
    try {
      const response = await fetch(`${baseUrl}/-/ready`, {
        signal: AbortSignal.timeout(1500),
      });
      return { connected: response.ok };
    } catch {
      return { connected: false };
    }
  }

  async function getMonitoringSnapshot() {
    const health = await checkHealth();
    if (!health.connected) {
      return {
        connected: false,
        trafficSupported: false,
        trafficInterface: 'Unavailable (Prometheus offline)',
        perNfMetrics: {},
        timeSeries: [],
      };
    }

    try {
      const ns = config.k8sNamespace5g;
      const corePods = `(${CORE_NETWORK_FUNCTIONS.map((nf) => nf.deployment).join('|')})-.*`;
      const [cpuResults, memResults, cpuTrend, memTrend, rxTrend, txTrend] = await Promise.all([
        queryInstant(
          `sum by (pod) (rate(container_cpu_usage_seconds_total{namespace="${ns}",container!=""}[2m])) * 100`,
        ).catch(() => []),
        queryInstant(
          `sum by (pod) (container_memory_working_set_bytes{namespace="${ns}",container!=""}) / 1048576`,
        ).catch(() => []),
        queryRange(
          `avg(rate(container_cpu_usage_seconds_total{namespace="${ns}",pod=~"${corePods}",container!=""}[2m])) * 100`,
        ).catch(() => []),
        queryRange(
          `sum(container_memory_working_set_bytes{namespace="${ns}",pod=~"${corePods}",container!=""}) / 1048576`,
        ).catch(() => []),
        queryRange(
          `sum(rate(container_network_receive_bytes_total{namespace="${ns}",pod=~"open5gs-upf-.*"}[2m])) * 8 / 1000000`,
        ).catch(() => []),
        queryRange(
          `sum(rate(container_network_transmit_bytes_total{namespace="${ns}",pod=~"open5gs-upf-.*"}[2m])) * 8 / 1000000`,
        ).catch(() => []),
      ]);

      const perNfMetrics = {};
      for (const nf of CORE_NETWORK_FUNCTIONS) {
        const cpuMatch = cpuResults.find((item) => item.metric?.pod?.startsWith(`${nf.deployment}-`));
        const memMatch = memResults.find((item) => item.metric?.pod?.startsWith(`${nf.deployment}-`));
        perNfMetrics[nf.id] = {
          cpuPercent: cpuMatch ? Number(Number(cpuMatch.value?.[1] || 0).toFixed(1)) : 0,
          memoryMiB: memMatch ? Math.round(Number(memMatch.value?.[1] || 0)) : 0,
        };
      }

      const cpuValues = cpuTrend[0]?.values || [];
      const memValues = memTrend[0]?.values || [];
      const rxValues = rxTrend[0]?.values || [];
      const txValues = txTrend[0]?.values || [];

      const timeSeries = cpuValues.map(([ts, cpuVal], idx) => {
        const d = new Date(Number(ts) * 1000);
        const label = d.toISOString().slice(11, 16);
        return {
          label,
          cpuAvg: Number(Number(cpuVal || 0).toFixed(1)),
          memoryMiB: Math.round(Number(memValues[idx]?.[1] || 0)),
          rxMbps: Number(Number(rxValues[idx]?.[1] || 0).toFixed(2)),
          txMbps: Number(Number(txValues[idx]?.[1] || 0).toFixed(2)),
        };
      });

      const trafficSupported = rxValues.length > 0 || txValues.length > 0;

      return {
        connected: true,
        trafficSupported,
        trafficInterface: trafficSupported ? 'open5gs-upf pod network' : 'No UPF traffic samples yet',
        perNfMetrics,
        timeSeries,
      };
    } catch {
      return {
        connected: false,
        trafficSupported: false,
        trafficInterface: 'Prometheus query error',
        perNfMetrics: {},
        timeSeries: [],
      };
    }
  }

  /** Returns null when Prometheus cannot be read, which is not the same as "nothing firing". */
  async function getActivePrometheusAlerts() {
    try {
      const response = await fetch(`${baseUrl}/api/v1/alerts`, {
        signal: AbortSignal.timeout(2000),
      });
      if (!response.ok) return null;
      const payload = await response.json();
      const rawAlerts = payload.data?.alerts;
      if (!Array.isArray(rawAlerts)) return null;
      return rawAlerts
        .filter((a) => a.state === 'firing')
        .map((a) => ({
          rule: a.labels?.alertname || 'PrometheusAlert',
          severity: ['critical', 'warning', 'info'].includes(a.labels?.severity)
            ? a.labels.severity
            : 'warning',
          target: a.labels?.pod || a.labels?.instance || '5g-core',
          message:
            a.annotations?.description ||
            a.annotations?.summary ||
            `Prometheus alert ${a.labels?.alertname || 'firing'}`,
          fingerprint: `prom-${a.labels?.alertname || 'alert'}-${a.labels?.pod || a.labels?.instance || 'global'}`,
        }));
    } catch {
      return null;
    }
  }

  return {
    checkHealth,
    getMonitoringSnapshot,
    getActivePrometheusAlerts,
  };
}

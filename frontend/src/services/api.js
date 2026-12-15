const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';

async function requestJson(path, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);

  try {
    const response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      signal: controller.signal,
    });

    const text = await response.text().catch(() => '');
    let payload = null;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = null;
    }

    if (!response.ok) {
      throw new Error(payload?.error || text || `HTTP ${response.status}`);
    }

    return payload;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Fetches full dashboard state from the Express backend when available.
 * Returns { ok: false } cleanly when backend is offline.
 */
export async function fetchPlatformSnapshot() {
  try {
    const [health, dashboard, networkFunctions, monitoring, alerts, recovery, deployments] =
      await Promise.all([
        requestJson('/health'),
        requestJson('/dashboard'),
        requestJson('/network-functions'),
        requestJson('/monitoring'),
        requestJson('/alerts'),
        requestJson('/recovery/history'),
        requestJson('/deployments').catch(() => ({ history: [] })),
      ]);

    return {
      ok: true,
      data: {
        dataSource: health.dataSource || dashboard.dataSource || 'backend-live',
        isSimulated: Boolean(health.isSimulated ?? dashboard.isSimulated ?? false),
        backendConnected: true,
        clusterConnected: Boolean(health.clusterConnected),
        clusterReason: health.clusterReason || null,
        prometheusConnected: Boolean(health.prometheusConnected),
        lastUpdated: new Date().toISOString(),
        overview: dashboard.overview,
        networkFunctions: networkFunctions.networkFunctions || [],
        supportingWorkloads: networkFunctions.supportingWorkloads || [],
        ranStatus: networkFunctions.ranStatus || { gnb: null, ues: [] },
        monitoring,
        alerts: alerts.alerts || [],
        recoveryHistory: recovery.history || [],
        evaluation: recovery.evaluation || null,
        deployments: deployments.history || [],
      },
    };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

export async function triggerControlledRestart(nfId, reason = 'Manual operator recovery') {
  return requestJson(`/recovery/restart/${encodeURIComponent(nfId)}`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export async function updateAlertStatus(alertId, action) {
  return requestJson(`/alerts/${encodeURIComponent(alertId)}/${encodeURIComponent(action)}`, {
    method: 'POST',
  });
}

export async function createBackendAlert(alertPayload) {
  return requestJson('/alerts', {
    method: 'POST',
    body: JSON.stringify(alertPayload),
  });
}

export async function fetchNetworkFunctionLogs(nfId, tail = 80) {
  return requestJson(`/network-functions/${encodeURIComponent(nfId)}/logs?tail=${tail}`);
}

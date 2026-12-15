const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';

async function requestJson(path, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2500);

  try {
    const response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new Error(errorText || `HTTP ${response.status}`);
    }

    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Fetches full dashboard state from the Express backend when available.
 * Returns { ok: false } cleanly when backend is not running yet (Phase 2).
 */
export async function fetchPlatformSnapshot() {
  try {
    const [health, dashboard, networkFunctions, monitoring, alerts, recovery] =
      await Promise.all([
        requestJson('/health'),
        requestJson('/dashboard'),
        requestJson('/network-functions'),
        requestJson('/monitoring'),
        requestJson('/alerts'),
        requestJson('/recovery/history'),
      ]);

    return {
      ok: true,
      data: {
        dataSource: health.dataSource || dashboard.dataSource || 'backend-live',
        isSimulated: Boolean(health.isSimulated ?? dashboard.isSimulated ?? false),
        backendConnected: true,
        clusterConnected: Boolean(health.clusterConnected),
        prometheusConnected: Boolean(health.prometheusConnected),
        lastUpdated: new Date().toISOString(),
        overview: dashboard.overview,
        networkFunctions: networkFunctions.networkFunctions || [],
        supportingWorkloads: networkFunctions.supportingWorkloads || [],
        ranStatus: networkFunctions.ranStatus || { gnb: null, ues: [] },
        monitoring,
        alerts: alerts.alerts || [],
        recoveryHistory: recovery.history || [],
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

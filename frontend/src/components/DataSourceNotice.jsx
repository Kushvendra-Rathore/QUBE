import React from 'react';
import { AlertTriangle, CheckCircle2, Database } from 'lucide-react';

export function DataSourceNotice({ data }) {
  const isLive = data.backendConnected && data.clusterConnected;
  const isBackendOnly = data.backendConnected && !data.clusterConnected;

  const badgeText = isLive ? 'LIVE' : isBackendOnly ? 'CLUSTER OFFLINE' : 'SIMULATED';
  const titleText = isLive
    ? 'Live Infrastructure Telemetry Connected'
    : isBackendOnly
      ? 'Backend & SQLite Connected (Kubernetes Cluster Offline)'
      : 'Simulated Preview Mode (Not Live Infrastructure Data)';

  const detailText = isLive
    ? `Connected to backend API (${data.dataSource}). Kubernetes: Connected | Prometheus: ${
        data.prometheusConnected ? 'Connected' : 'Unavailable'
      }.`
    : isBackendOnly
      ? `Express API & SQLite connected (${data.dataSource}). Pod/monitoring telemetry shows Unavailable until Minikube is running${
          data.clusterReason ? ` (${data.clusterReason})` : ''
        }.`
      : 'Backend API (/api/health) is offline. Displaying simulated 5G Core sample telemetry for UI preview.';

  return (
    <div
      className={`notice-banner ${isLive ? 'live' : ''}`}
      role="status"
      aria-label="Data source status"
    >
      <div className="notice-banner-left">
        {isLive ? (
          <CheckCircle2 size={18} />
        ) : isBackendOnly ? (
          <Database size={18} />
        ) : (
          <AlertTriangle size={18} />
        )}
        <div>
          <strong>{titleText}</strong>
          <div>{detailText}</div>
        </div>
      </div>
      <span className="badge badge-neutral">{badgeText}</span>
    </div>
  );
}

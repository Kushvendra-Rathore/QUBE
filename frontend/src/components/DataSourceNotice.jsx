import React from 'react';
import { AlertTriangle, CheckCircle2, Database } from 'lucide-react';

export function DataSourceNotice({ data }) {
  if (data.stale) {
    return (
      <div className="notice-banner" role="status" aria-label="Data source status">
        <div className="notice-banner-left">
          <AlertTriangle size={18} />
          <div>
            <strong>Backend Unreachable — Showing Old Data</strong>
            <div>
              These are the last readings received, at{' '}
              {new Date(data.lastUpdated).toLocaleTimeString()}. They do not show the current state.
            </div>
          </div>
        </div>
        <span className="badge badge-neutral">STALE</span>
      </div>
    );
  }

  const isLive = data.backendConnected && data.clusterConnected;
  const isBackendSimulated = data.backendConnected && data.dataSource === 'backend-simulated-lab';
  const isBackendOfflineCluster = data.backendConnected && !data.clusterConnected && !isBackendSimulated;

  const badgeText = isLive
    ? 'LIVE'
    : isBackendSimulated
      ? 'SIMULATED LAB'
      : isBackendOfflineCluster
        ? 'CLUSTER OFFLINE'
        : 'SIMULATED';

  const titleText = isLive
    ? 'Live Infrastructure Telemetry Connected'
    : isBackendSimulated
      ? 'Simulated 5G Lab Mode (Not Live Kubernetes — Backend + SQLite Active)'
      : isBackendOfflineCluster
        ? 'Backend & SQLite Connected (Kubernetes Cluster Offline)'
        : 'Simulated Preview Mode (Not Live Infrastructure Data)';

  const detailText = isLive
    ? `Connected to backend API (${data.dataSource}). Kubernetes: Connected | Prometheus: ${
        data.prometheusConnected ? 'Connected' : 'Unavailable'
      }.`
    : isBackendSimulated
      ? 'No Kubernetes cluster is connected, so Express is serving clearly labeled simulated 5G Core/RAN telemetry while persisting alerts, recoveries, and MTTR in real SQLite.'
      : isBackendOfflineCluster
        ? `Express API & SQLite connected (${data.dataSource}). Pod/monitoring telemetry shows Unavailable until the Kubernetes cluster is reachable${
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
        ) : isBackendOfflineCluster ? (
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

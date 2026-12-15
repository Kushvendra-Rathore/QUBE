import React from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';

export function DataSourceNotice({ data }) {
  const isLive = data.backendConnected && !data.isSimulated;

  return (
    <div
      className={`notice-banner ${isLive ? 'live' : ''}`}
      role="status"
      aria-label="Data source status"
    >
      <div className="notice-banner-left">
        {isLive ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
        <div>
          <strong>
            {isLive
              ? 'Live Infrastructure Telemetry Connected'
              : 'Simulated Preview Mode (Not Live Infrastructure Data)'}
          </strong>
          <div>
            {isLive
              ? `Connected to backend API (${data.dataSource}). Kubernetes: ${
                  data.clusterConnected ? 'Connected' : 'Unavailable'
                } | Prometheus: ${data.prometheusConnected ? 'Connected' : 'Unavailable'}.`
              : data.backendConnected
                ? `Backend API reachable (${data.dataSource}), using clearly labeled simulated telemetry until Minikube/Prometheus is connected.`
                : 'Phase 3 backend API (/api/health) is not running yet. Displaying simulated 5G Core sample telemetry for Phase 2 UI verification.'}
          </div>
        </div>
      </div>
      <span className="badge badge-neutral">
        {isLive ? 'LIVE' : 'SIMULATED'}
      </span>
    </div>
  );
}

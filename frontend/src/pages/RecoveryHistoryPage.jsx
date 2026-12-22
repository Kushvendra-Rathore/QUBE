import React, { useState } from 'react';
import { Download, RotateCcw } from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';

export function RecoveryHistoryPage({ data, onRestartNf }) {
  const [selectedNf, setSelectedNf] = useState('upf');
  const [reason, setReason] = useState('Controlled fault recovery check');
  const { overview, networkFunctions, recoveryHistory, evaluation, deployments = [] } = data;
  const hasRecoveries = recoveryHistory.some((r) => ['Succeeded', 'Failed'].includes(r.outcome));
  const nfBreakdown = Object.entries(evaluation?.byNetworkFunction || {});

  const handleManualRecovery = (e) => {
    e.preventDefault();
    onRestartNf(selectedNf, reason);
  };

  const handleExportReport = () => {
    const report = {
      exportedAt: new Date().toISOString(),
      dataSource: data.dataSource,
      isSimulated: data.isSimulated,
      clusterConnected: data.clusterConnected,
      prometheusConnected: data.prometheusConnected,
      overview,
      evaluation,
      recoveryHistory,
      deployments,
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `qube-5g-evaluation-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <section className="kpi-grid">
        <div className="card kpi-card">
          <div className="kpi-header">
            <span>Mean Time to Recovery (MTTR)</span>
          </div>
          <div className="kpi-value">{hasRecoveries ? `${overview.mttrSeconds}s` : '—'}</div>
          <div className="kpi-meta">Average time from restart request to pod ready</div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-header">
            <span>Recovery Success Rate</span>
          </div>
          <div className="kpi-value">
            {hasRecoveries ? `${overview.recoverySuccessRate}%` : '—'}
          </div>
          <div className="kpi-meta">Across {recoveryHistory.length} recorded actions</div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-header">
            <span>Service Availability</span>
          </div>
          <div className="kpi-value">{overview.availabilityPercent}%</div>
          <div className="kpi-meta">Calculated over evaluation window</div>
        </div>
      </section>

      <section className="card">
        <div className="section-header">
          <div>
            <h2 className="section-title">Controlled Fault Recovery Console</h2>
            <p className="section-subtitle">
              Whitelisted rollout restarts with cooldown protection (no raw shell access in browser)
            </p>
          </div>
          <button type="button" className="btn" onClick={handleExportReport}>
            <Download size={13} />
            Export Evaluation JSON
          </button>
        </div>

        <form className="filter-row" onSubmit={handleManualRecovery}>
          <select
            aria-label="Target Network Function"
            className="select-input"
            value={selectedNf}
            onChange={(e) => setSelectedNf(e.target.value)}
          >
            {networkFunctions.map((nf) => (
              <option key={nf.id} value={nf.id}>
                {nf.name} ({nf.status})
              </option>
            ))}
          </select>

          <input
            type="text"
            aria-label="Recovery reason"
            className="select-input"
            style={{ minWidth: 260 }}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason for restart"
          />

          <button type="submit" className="btn btn-primary">
            <RotateCcw size={13} />
            Execute Controlled Restart
          </button>
        </form>
      </section>

      {nfBreakdown.length > 0 && (
        <section className="card">
          <div className="section-header">
            <div>
              <h2 className="section-title">Per-NF Recovery Performance Evaluation</h2>
              <p className="section-subtitle">
                Aggregated from SQLite <span className="mono">recovery_events</span>
              </p>
            </div>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Network Function</th>
                  <th>Total</th>
                  <th>Succeeded</th>
                  <th>Failed</th>
                  <th>Avg MTTR</th>
                </tr>
              </thead>
              <tbody>
                {nfBreakdown.map(([nfName, stats]) => (
                  <tr key={nfName}>
                    <td>
                      <strong>{nfName}</strong>
                    </td>
                    <td className="mono">{stats.total}</td>
                    <td className="mono">{stats.succeeded}</td>
                    <td className="mono">{stats.failed}</td>
                    <td className="mono">{stats.avgDurationSec}s</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="card">
        <div className="section-header">
          <div>
            <h2 className="section-title">Recovery History Log</h2>
            <p className="section-subtitle">
              Stored in SQLite (<span className="mono">recovery_events</span>)
            </p>
          </div>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Event ID</th>
                <th>Target NF</th>
                <th>Trigger</th>
                <th>Action</th>
                <th>Duration</th>
                <th>Outcome</th>
                <th>Mode</th>
                <th>Started At</th>
              </tr>
            </thead>
            <tbody>
              {recoveryHistory.length === 0 ? (
                <tr>
                  <td colSpan="8" style={{ textAlign: 'center', color: '#9fb0c9' }}>
                    No recovery events recorded yet.
                  </td>
                </tr>
              ) : (
                recoveryHistory.map((item) => (
                  <tr key={item.id}>
                    <td className="mono">{item.id}</td>
                    <td>
                      <strong>{item.targetNf}</strong>
                      <div className="mono" style={{ color: '#70829d' }}>
                        {item.deployment}
                      </div>
                    </td>
                    <td>{item.trigger}</td>
                    <td className="mono">{item.action}</td>
                    <td className="mono">
                      {['InProgress', 'Unknown'].includes(item.outcome) ? '—' : `${item.durationSeconds}s`}
                    </td>
                    <td>
                      <StatusBadge status={item.outcome} />
                    </td>
                    <td>
                      <span className="badge badge-neutral">{item.mode}</span>
                    </td>
                    <td className="mono">{new Date(item.startedAt).toLocaleTimeString()}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {deployments.length > 0 && (
        <section className="card">
          <div className="section-header">
            <div>
              <h2 className="section-title">Deployment Audit Log</h2>
              <p className="section-subtitle">
                Tracked in SQLite (<span className="mono">deployment_history</span>)
              </p>
            </div>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Component</th>
                  <th>Namespace</th>
                  <th>Action</th>
                  <th>Status</th>
                  <th>Mode</th>
                </tr>
              </thead>
              <tbody>
                {deployments.map((dep) => (
                  <tr key={dep.id}>
                    <td className="mono">{dep.id}</td>
                    <td className="mono">{dep.component}</td>
                    <td className="mono">{dep.namespace}</td>
                    <td>{dep.action}</td>
                    <td>
                      <StatusBadge status={dep.status} />
                    </td>
                    <td>
                      <span className="badge badge-neutral">{dep.mode}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}

import React from 'react';
import { Link } from 'react-router-dom';
import { Activity, AlertCircle, Cpu, Radio, RotateCcw, ShieldCheck } from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';

export function OverviewPage({ data, onRestartNf, onSimulateFailure }) {
  const { overview, networkFunctions, ranStatus, alerts, recoveryHistory } = data;
  const activeAlerts = alerts.filter((a) => a.status === 'active');

  return (
    <>
      <section className="kpi-grid" aria-label="Network summary metrics">
        <div className="card kpi-card">
          <div className="kpi-header">
            <span>5G Network Status</span>
            <ShieldCheck size={16} />
          </div>
          <div>
            <StatusBadge status={overview.networkStatus} />
          </div>
          <div className="kpi-meta">Health Score: {overview.coreHealthScore}%</div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-header">
            <span>Core NFs Ready</span>
            <Activity size={16} />
          </div>
          <div className="kpi-value">
            {overview.activeNetworkFunctions} / {overview.totalNetworkFunctions}
          </div>
          <div className="kpi-meta">
            Pods Ready: {overview.readyPods} / {overview.totalPods}
          </div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-header">
            <span>UE &amp; gNB Status</span>
            <Radio size={16} />
          </div>
          <div className="kpi-value">{overview.registeredUes} UE</div>
          <div className="kpi-meta">
            gNB: {overview.gnbConnected ? 'Connected' : 'Disconnected'} | PDU:{' '}
            {overview.activePduSessions}
          </div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-header">
            <span>Active Alerts</span>
            <AlertCircle size={16} />
          </div>
          <div className="kpi-value">{overview.activeAlertsCount}</div>
          <div className="kpi-meta">
            <Link to="/alerts" style={{ color: '#93c5fd' }}>
              View alert queue &rarr;
            </Link>
          </div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-header">
            <span>MTTR / Availability</span>
            <Cpu size={16} />
          </div>
          <div className="kpi-value">{overview.mttrSeconds}s</div>
          <div className="kpi-meta">
            Availability: {overview.availabilityPercent}% | Success: {overview.recoverySuccessRate}%
          </div>
        </div>
      </section>

      <section className="card">
        <div className="section-header">
          <div>
            <h2 className="section-title">5G Core Network Functions (AMF, SMF, UPF &amp; Control Plane)</h2>
            <p className="section-subtitle">
              Real-time readiness and controlled restart access for Open5GS workloads
            </p>
          </div>
          <div className="filter-row">
            {(!data.backendConnected || data.dataSource === 'backend-simulated-lab') && (
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => onSimulateFailure('upf')}
              >
                Simulate UPF Failure
              </button>
            )}
            <Link to="/network-functions" className="btn">
              Full NF &amp; Pod View
            </Link>
          </div>
        </div>

        <div className="nf-grid">
          {networkFunctions.map((nf) => (
            <div className="nf-card" key={nf.id}>
              <div className="nf-card-top">
                <div>
                  <div className="nf-name">{nf.name}</div>
                  <div className="nf-role">{nf.fullName}</div>
                </div>
                <StatusBadge status={nf.status} />
              </div>

              <div className="nf-stats">
                <div>
                  <span className="nf-stat-label">Pods</span>
                  <span className="mono">
                    {nf.readyReplicas}/{nf.desiredReplicas}
                  </span>
                </div>
                <div>
                  <span className="nf-stat-label">CPU</span>
                  <span className="mono">{nf.cpuPercent}%</span>
                </div>
                <div>
                  <span className="nf-stat-label">Memory</span>
                  <span className="mono">{nf.memoryMiB} MiB</span>
                </div>
              </div>

              {nf.status !== 'Running' && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => onRestartNf(nf.id, `Recover ${nf.name} from ${nf.status}`)}
                >
                  <RotateCcw size={13} />
                  Recover {nf.name}
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="grid-2">
        <div className="card">
          <div className="section-header">
            <div>
              <h2 className="section-title">RAN &amp; UE Connectivity Snapshot</h2>
              <p className="section-subtitle">UERANSIM gNB NGAP and UE PDU session status</p>
            </div>
          </div>

          {ranStatus?.gnb ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="nf-card">
                <div className="nf-card-top">
                  <strong>{ranStatus.gnb.name}</strong>
                  <StatusBadge status={ranStatus.gnb.ngapStatus} />
                </div>
                <div className="mono" style={{ color: '#9fb0c9' }}>
                  AMF Peer: {ranStatus.gnb.amfPeer} | PLMN: {ranStatus.gnb.plmn} | TAC:{' '}
                  {ranStatus.gnb.tac}
                </div>
              </div>

              {(ranStatus.ues || []).map((ue) => (
                <div className="nf-card" key={ue.imsi}>
                  <div className="nf-card-top">
                    <span className="mono">{ue.imsi}</span>
                    <StatusBadge status={ue.state} />
                  </div>
                  <div className="mono" style={{ color: '#9fb0c9' }}>
                    PDU: {ue.pduSessionState} ({ue.dnn}) | {ue.tunInterface}: {ue.ueIp}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p style={{ color: '#9fb0c9' }}>No RAN telemetry available.</p>
          )}
        </div>

        <div className="card">
          <div className="section-header">
            <div>
              <h2 className="section-title">Active Alerts &amp; Recent Recoveries</h2>
              <p className="section-subtitle">Latest failure detections and recovery executions</p>
            </div>
            <Link to="/recovery" className="btn">
              Recovery Log
            </Link>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {activeAlerts.length === 0 ? (
              <div className="nf-card">No active alerts. All monitored NFs are stable.</div>
            ) : (
              activeAlerts.slice(0, 3).map((alert) => (
                <div className="nf-card" key={alert.id}>
                  <div className="nf-card-top">
                    <strong>{alert.target}</strong>
                    <StatusBadge status={alert.severity} />
                  </div>
                  <div style={{ fontSize: 12, color: '#cbd5e1' }}>{alert.message}</div>
                </div>
              ))
            )}

            {recoveryHistory.slice(0, 2).map((item) => (
              <div className="nf-card" key={item.id}>
                <div className="nf-card-top">
                  <span>
                    Last Recovery: <strong>{item.targetNf}</strong> ({item.durationSeconds}s)
                  </span>
                  <StatusBadge status={item.outcome} />
                </div>
                <div className="mono" style={{ color: '#9fb0c9' }}>
                  {item.action}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

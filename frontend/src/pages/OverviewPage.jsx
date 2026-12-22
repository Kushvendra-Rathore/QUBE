import React from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Cpu,
  Radio,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';

export function OverviewPage({ data, onRestartNf, onSimulateFailure }) {
  const { overview, networkFunctions, ranStatus, alerts, recoveryHistory } = data;
  const activeAlerts = alerts.filter((a) => a.status === 'active');
  const hasRecoveries = recoveryHistory.some((r) => ['Succeeded', 'Failed'].includes(r.outcome));

  const nfById = Object.fromEntries(networkFunctions.map((nf) => [nf.id, nf]));
  const firstUe = ranStatus?.ues?.[0];

  const topologyNodes = [
    {
      key: 'ue',
      label: 'UE (nr-ue)',
      meta: firstUe ? `${firstUe.imsi} • ${firstUe.ueIp}` : 'No UE session',
      status: firstUe?.state === 'MM-REGISTERED' ? 'Running' : 'Unavailable',
    },
    {
      key: 'gnb',
      label: 'gNB (nr-gnb)',
      meta: ranStatus?.gnb ? `PLMN ${ranStatus.gnb.plmn} • TAC ${ranStatus.gnb.tac}` : 'Offline',
      status: ranStatus?.gnb?.ngapStatus === 'Connected' ? 'Running' : 'Unavailable',
      linkLabel: 'Uu',
    },
    {
      key: 'amf',
      label: 'AMF',
      meta: 'NGAP :38412 / SBI',
      status: nfById.amf?.status || 'Unavailable',
      linkLabel: 'N2 NGAP',
    },
    {
      key: 'smf',
      label: 'SMF',
      meta: 'Session Mgmt / PFCP',
      status: nfById.smf?.status || 'Unavailable',
      linkLabel: 'N11 SBI',
    },
    {
      key: 'upf',
      label: 'UPF',
      meta: 'ogstun 10.45.0.1/16',
      status: nfById.upf?.status || 'Unavailable',
      linkLabel: 'N4 PFCP',
    },
  ];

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
          <div className="kpi-value">{hasRecoveries ? `${overview.mttrSeconds}s` : '—'}</div>
          <div className="kpi-meta">
            Availability: {overview.availabilityPercent}% | Success:{' '}
            {hasRecoveries ? `${overview.recoverySuccessRate}%` : 'no recoveries yet'}
          </div>
        </div>
      </section>

      <section className="card" aria-label="5G Standalone path topology">
        <div className="section-header">
          <div>
            <h2 className="section-title">5G Standalone (SA) Control &amp; User Plane Path</h2>
            <p className="section-subtitle">
              End-to-end signal and data path health across UE, gNB, AMF, SMF, and UPF
            </p>
          </div>
          <div className="filter-row">
            {['nrf', 'ausf', 'udm'].map((id) => (
              <span key={id} className="badge badge-neutral">
                {id.toUpperCase()}: {nfById[id]?.status || 'Unavailable'}
              </span>
            ))}
          </div>
        </div>

        <div className="topology-strip">
          {topologyNodes.map((node, idx) => (
            <React.Fragment key={node.key}>
              {idx > 0 && (
                <div className="topology-arrow" aria-hidden="true">
                  <span className="mono">{node.linkLabel}</span>
                  <ArrowRight size={14} />
                </div>
              )}
              <div
                className={`topology-node ${
                  node.status === 'Running'
                    ? 'healthy'
                    : node.status === 'Unavailable'
                      ? ''
                      : 'faulted'
                }`}
              >
                <div className="nf-card-top">
                  <strong>{node.label}</strong>
                  <StatusBadge status={node.status} />
                </div>
                <div className="mono" style={{ color: '#9fb0c9' }}>
                  {node.meta}
                </div>
              </div>
            </React.Fragment>
          ))}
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
          {networkFunctions.map((nf) => {
            const memLimit = nf.memoryLimitMiB || 512;
            const memPct = Math.min(100, Math.round((nf.memoryMiB / memLimit) * 100));
            const cpuPct = Math.min(100, Math.round(nf.cpuPercent));

            return (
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

                <div className="meter-stack" aria-hidden="true">
                  <div className="meter-track">
                    <div
                      className="meter-fill"
                      style={{
                        width: `${cpuPct}%`,
                        background: nf.status === 'Running' ? '#3b82f6' : '#ef4444',
                      }}
                    />
                  </div>
                  <div className="meter-track">
                    <div
                      className="meter-fill"
                      style={{
                        width: `${memPct}%`,
                        background: '#06b6d4',
                      }}
                    />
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
            );
          })}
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
              <div className="nf-card">
                {overview.networkStatus === 'Healthy'
                  ? 'No active alerts. All monitored NFs are stable.'
                  : 'No active alerts, but the network is not healthy. Check the path above.'}
              </div>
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
                    Last Recovery: <strong>{item.targetNf}</strong>
                    {['InProgress', 'Unknown'].includes(item.outcome) ? '' : ` (${item.durationSeconds}s)`}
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

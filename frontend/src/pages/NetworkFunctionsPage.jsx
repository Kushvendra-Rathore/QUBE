import React, { useState } from 'react';
import { FileText, RotateCcw } from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';

export function NetworkFunctionsPage({ data, onRestartNf, onLoadLogs }) {
  const [filter, setFilter] = useState('all');
  const [logPanel, setLogPanel] = useState(null);
  const { networkFunctions, supportingWorkloads, ranStatus } = data;

  const filteredNfs = networkFunctions.filter((nf) => {
    if (filter === 'unhealthy') return nf.status !== 'Running';
    if (filter === 'key') return ['amf', 'smf', 'upf'].includes(nf.id);
    return true;
  });

  const handleViewLogs = async (nf) => {
    setLogPanel({ nfName: nf.name, loading: true, podName: nf.podName, logs: [], message: null });
    const result = await onLoadLogs(nf.id);
    setLogPanel({
      nfName: nf.name,
      loading: false,
      podName: result.podName || nf.podName,
      logs: result.logs || [],
      message: result.message || null,
    });
  };

  return (
    <>
      <section className="card">
        <div className="section-header">
          <div>
            <h2 className="section-title">5G Core Network Functions &amp; Kubernetes Pods</h2>
            <p className="section-subtitle">
              AMF, SMF, UPF, NRF, AUSF, and UDM deployment status in namespace{' '}
              <span className="mono">5g-core</span>
            </p>
          </div>
          <div className="filter-row">
            <label htmlFor="nf-filter" className="section-subtitle">
              Filter:
            </label>
            <select
              id="nf-filter"
              className="select-input"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="all">All Core NFs ({networkFunctions.length})</option>
              <option value="key">Primary NFs (AMF, SMF, UPF)</option>
              <option value="unhealthy">Unhealthy Only</option>
            </select>
          </div>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>NF</th>
                <th>Deployment / Pod</th>
                <th>Ready</th>
                <th>Status</th>
                <th>Restarts</th>
                <th>CPU / Memory</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredNfs.map((nf) => (
                <tr key={nf.id}>
                  <td>
                    <strong>{nf.name}</strong>
                    <div className="section-subtitle">{nf.fullName}</div>
                  </td>
                  <td>
                    <div className="mono">{nf.deployment}</div>
                    <div className="mono" style={{ color: '#70829d' }}>
                      {nf.podName}
                    </div>
                  </td>
                  <td className="mono">
                    {nf.readyReplicas}/{nf.desiredReplicas}
                  </td>
                  <td>
                    <StatusBadge status={nf.status} />
                  </td>
                  <td className="mono">{nf.restarts}</td>
                  <td className="mono">
                    {nf.cpuPercent}% / {nf.memoryMiB} MiB
                  </td>
                  <td>
                    <div className="filter-row">
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() =>
                          onRestartNf(nf.id, `Operator restart from Network Functions page`)
                        }
                        disabled={!nf.restartable}
                      >
                        <RotateCcw size={13} />
                        {nf.cooldownRemainingSec > 0 ? `Cooldown (${nf.cooldownRemainingSec}s)` : 'Restart'}
                      </button>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => handleViewLogs(nf)}
                      >
                        <FileText size={13} />
                        Logs
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {logPanel && (
        <section className="card" aria-label="Pod logs viewer">
          <div className="section-header">
            <div>
              <h2 className="section-title">
                Pod Logs: {logPanel.nfName} (<span className="mono">{logPanel.podName}</span>)
              </h2>
            </div>
            <button type="button" className="btn" onClick={() => setLogPanel(null)}>
              Close Logs
            </button>
          </div>
          {logPanel.loading ? (
            <p className="section-subtitle">Fetching pod logs from backend...</p>
          ) : logPanel.message ? (
            <p className="section-subtitle">{logPanel.message}</p>
          ) : (
            <pre
              className="mono"
              style={{
                background: '#0b111b',
                padding: 12,
                borderRadius: 8,
                overflowX: 'auto',
                maxHeight: 240,
                margin: 0,
              }}
            >
              {logPanel.logs.join('\n')}
            </pre>
          )}
        </section>
      )}

      <section className="grid-2">
        <div className="card">
          <div className="section-header">
            <div>
              <h2 className="section-title">Supporting Cluster Workloads</h2>
              <p className="section-subtitle">Subscriber database and RAN simulator pods</p>
            </div>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Workload</th>
                  <th>Pod</th>
                  <th>Ready</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {supportingWorkloads.map((w) => (
                  <tr key={w.id || w.podName}>
                    <td>{w.name}</td>
                    <td className="mono">{w.podName}</td>
                    <td className="mono">
                      {w.readyReplicas}/{w.desiredReplicas}
                    </td>
                    <td>
                      <StatusBadge status={w.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <div className="section-header">
            <div>
              <h2 className="section-title">UE Registration &amp; PDU Sessions</h2>
              <p className="section-subtitle">UERANSIM gNB &amp; UE connectivity state</p>
            </div>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>IMSI</th>
                  <th>MM State</th>
                  <th>PDU Session</th>
                  <th>TUN Interface</th>
                </tr>
              </thead>
              <tbody>
                {!(ranStatus?.ues || []).length ? (
                  <tr>
                    <td colSpan="4" style={{ textAlign: 'center', color: '#9fb0c9' }}>
                      No active UE registration detected.
                    </td>
                  </tr>
                ) : (
                  ranStatus.ues.map((ue) => (
                    <tr key={ue.imsi}>
                      <td className="mono">{ue.imsi}</td>
                      <td>
                        <StatusBadge status={ue.state} />
                      </td>
                      <td>
                        <StatusBadge status={ue.pduSessionState} /> ({ue.dnn})
                      </td>
                      <td className="mono">
                        {ue.tunInterface} ({ue.ueIp})
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </>
  );
}

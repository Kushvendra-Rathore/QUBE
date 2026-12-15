import React, { useState } from 'react';
import { StatusBadge } from '../components/StatusBadge';

export function AlertsPage({ data, onAlertAction, onCreateTestAlert }) {
  const [severityFilter, setSeverityFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const filteredAlerts = data.alerts.filter((alert) => {
    const matchSeverity = severityFilter === 'all' || alert.severity === severityFilter;
    const matchStatus = statusFilter === 'all' || alert.status === statusFilter;
    return matchSeverity && matchStatus;
  });

  return (
    <section className="card">
      <div className="section-header">
        <div>
          <h2 className="section-title">Failure Detection &amp; Anomaly Alerts</h2>
          <p className="section-subtitle">
            Pod CrashLoopBackOff, OOMKilled, unready NFs, and authentication anomaly alerts
          </p>
        </div>

        <div className="filter-row">
          {!data.clusterConnected && (
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => onCreateTestAlert('upf')}
            >
              Create Test Fault Alert (UPF)
            </button>
          )}

          <select
            aria-label="Filter by severity"
            className="select-input"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
          >
            <option value="all">All Severities</option>
            <option value="critical">Critical</option>
            <option value="warning">Warning</option>
            <option value="info">Info</option>
          </select>

          <select
            aria-label="Filter by status"
            className="select-input"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="acknowledged">Acknowledged</option>
            <option value="resolved">Resolved</option>
          </select>
        </div>
      </div>

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Severity</th>
              <th>Rule / Target</th>
              <th>Message</th>
              <th>Status</th>
              <th>Detected</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredAlerts.length === 0 ? (
              <tr>
                <td colSpan="7" style={{ textAlign: 'center', color: '#9fb0c9' }}>
                  No alerts match the selected filters.
                </td>
              </tr>
            ) : (
              filteredAlerts.map((alert) => (
                <tr key={alert.id}>
                  <td className="mono">{alert.id}</td>
                  <td>
                    <StatusBadge status={alert.severity} />
                  </td>
                  <td>
                    <strong>{alert.rule}</strong>
                    <div className="section-subtitle">{alert.target}</div>
                  </td>
                  <td>{alert.message}</td>
                  <td>
                    <StatusBadge status={alert.status} />
                  </td>
                  <td className="mono">{new Date(alert.createdAt).toLocaleTimeString()}</td>
                  <td>
                    <div className="filter-row">
                      {alert.status === 'active' && (
                        <button
                          type="button"
                          className="btn"
                          onClick={() => onAlertAction(alert.id, 'acknowledge')}
                        >
                          Acknowledge
                        </button>
                      )}
                      {alert.status !== 'resolved' && (
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => onAlertAction(alert.id, 'resolve')}
                        >
                          Resolve
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Activity,
  Bell,
  History,
  LayoutDashboard,
  Network,
  RadioTower,
  RefreshCw,
} from 'lucide-react';
import { DataSourceNotice } from './DataSourceNotice';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard },
  { to: '/network-functions', label: 'Network Functions', icon: Network },
  { to: '/monitoring', label: 'Monitoring', icon: Activity },
  { to: '/alerts', label: 'Alerts', icon: Bell, showAlertCount: true },
  { to: '/recovery', label: 'Recovery History', icon: History },
];

const ROUTE_TITLES = {
  '/': { title: 'Cloud-Native 5G Core Operations', badge: '5G SA NOC' },
  '/network-functions': { title: 'Network Functions & Pods', badge: 'Open5GS + UERANSIM' },
  '/monitoring': { title: 'Resource & Traffic Telemetry', badge: 'Prometheus' },
  '/alerts': { title: 'Failure & Anomaly Queue', badge: 'Detection' },
  '/recovery': { title: 'Fault Recovery & Evaluation', badge: 'SQLite Audit' },
};

export function Layout({
  data,
  loading,
  autoRefresh,
  onToggleAutoRefresh,
  onRefresh,
  feedback,
  onDismissFeedback,
  children,
}) {
  const { pathname } = useLocation();
  const activeAlerts = data.overview?.activeAlertsCount || 0;
  const pageMeta = ROUTE_TITLES[pathname] || ROUTE_TITLES['/'];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <RadioTower size={19} />
          </div>
          <div>
            <div className="brand-title">QUBE 5G Control</div>
            <div className="brand-subtitle">Open5GS + UERANSIM Lab</div>
          </div>
        </div>

        <div>
          <div className="nav-section-label">Operations</div>
          <nav className="nav-list" aria-label="Primary navigation">
            {NAV_ITEMS.map(({ to, label, icon: Icon, showAlertCount }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              >
                <span className="nav-link-inner">
                  <Icon size={16} />
                  <span>{label}</span>
                </span>
                {showAlertCount && activeAlerts > 0 && (
                  <span className="nav-count">{activeAlerts}</span>
                )}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="sidebar-footer">
          <strong>Control Plane Link</strong>
          <div className="diag-list">
            <div className="diag-row">
              <span className="diag-label">
                <span className={`diag-dot ${data.backendConnected ? 'ok' : 'off'}`} />
                Express + SQLite
              </span>
              <span className="mono">{data.backendConnected ? 'UP' : 'OFF'}</span>
            </div>
            <div className="diag-row">
              <span className="diag-label">
                <span className={`diag-dot ${data.clusterConnected ? 'ok' : 'off'}`} />
                Minikube K8s
              </span>
              <span className="mono">{data.clusterConnected ? 'UP' : 'OFF'}</span>
            </div>
            <div className="diag-row">
              <span className="diag-label">
                <span className={`diag-dot ${data.prometheusConnected ? 'ok' : 'off'}`} />
                Prometheus
              </span>
              <span className="mono">{data.prometheusConnected ? 'UP' : 'OFF'}</span>
            </div>
          </div>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div>
            <div className="topbar-title-row">
              <h1 className="topbar-title">{pageMeta.title}</h1>
              <span className="topbar-pill">{pageMeta.badge}</span>
            </div>
            <div className="topbar-subtitle">
              Last updated: {new Date(data.lastUpdated).toLocaleTimeString()} | Namespace:{' '}
              <span className="mono">5g-core</span>
            </div>
          </div>

          <div className="topbar-actions">
            <label className="poll-toggle">
              <input
                type="checkbox"
                checked={autoRefresh}
                onChange={(e) => onToggleAutoRefresh(e.target.checked)}
              />
              Auto-poll (10s)
            </label>
            <button type="button" className="btn" onClick={onRefresh} disabled={loading}>
              <RefreshCw size={14} className={loading ? 'spin' : ''} />
              {loading ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
        </header>

        <main className="content">
          <DataSourceNotice data={data} />

          {feedback && (
            <div className="feedback-toast" role="alert">
              <span>{feedback}</span>
              <button type="button" className="btn" onClick={onDismissFeedback}>
                Dismiss
              </button>
            </div>
          )}

          {children}
        </main>
      </div>
    </div>
  );
}

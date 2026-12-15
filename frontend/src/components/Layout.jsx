import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  Activity,
  Bell,
  History,
  LayoutDashboard,
  Network,
  RefreshCw,
  Server,
} from 'lucide-react';
import { DataSourceNotice } from './DataSourceNotice';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard },
  { to: '/network-functions', label: 'Network Functions', icon: Network },
  { to: '/monitoring', label: 'Monitoring', icon: Activity },
  { to: '/alerts', label: 'Alerts', icon: Bell, showAlertCount: true },
  { to: '/recovery', label: 'Recovery History', icon: History },
];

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
  const activeAlerts = data.overview?.activeAlertsCount || 0;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <Server size={18} />
          </div>
          <div>
            <div className="brand-title">QUBE 5G Control</div>
            <div className="brand-subtitle">Open5GS + UERANSIM Lab</div>
          </div>
        </div>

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

        <div className="sidebar-footer">
          <strong>Connection Scope</strong>
          <div>Frontend talks strictly to Express REST API (`/api/*`).</div>
          <div style={{ marginTop: 6, color: '#9fb0c9' }}>
            Backend: {data.backendConnected ? 'Connected' : 'Offline (Preview)'}
          </div>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div>
            <h1 className="topbar-title">Cloud-Native 5G Core Operations</h1>
            <div className="topbar-subtitle">
              Last updated: {new Date(data.lastUpdated).toLocaleTimeString()} | Namespace: 5g-core
            </div>
          </div>

          <div className="topbar-actions">
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
              <input
                type="checkbox"
                checked={autoRefresh}
                onChange={(e) => onToggleAutoRefresh(e.target.checked)}
              />
              Auto-poll (10s)
            </label>
            <button type="button" className="btn" onClick={onRefresh} disabled={loading}>
              <RefreshCw size={14} />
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

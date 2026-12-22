import React from 'react';

const TONE_BY_STATUS = {
  Running: 'success',
  Healthy: 'success',
  Connected: 'success',
  ACTIVE: 'success',
  'MM-REGISTERED': 'success',
  Succeeded: 'success',
  resolved: 'success',
  Degraded: 'warning',
  warning: 'warning',
  acknowledged: 'info',
  info: 'info',
  InProgress: 'info',
  CrashLoopBackOff: 'danger',
  OOMKilled: 'danger',
  Critical: 'danger',
  critical: 'danger',
  active: 'danger',
  Failed: 'danger',
};

export function StatusBadge({ status }) {
  const tone = TONE_BY_STATUS[status] || 'neutral';
  return (
    <span className={`badge badge-${tone}`}>
      <span className="badge-dot" aria-hidden="true" />
      {status}
    </span>
  );
}

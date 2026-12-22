import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import App from './App';

function renderAt(route = '/') {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <App />
    </MemoryRouter>,
  );
}

describe('QUBE 5G Dashboard', () => {
  it('renders the Overview page with explicit simulated preview banner when backend is offline', async () => {
    renderAt('/');

    await waitFor(() => {
      expect(
        screen.getByText(/Simulated Preview Mode \(Not Live Infrastructure Data\)/i),
      ).toBeInTheDocument();
    });

    expect(screen.getByText(/5G Network Status/i)).toBeInTheDocument();
    expect(screen.getByText(/5G Standalone \(SA\) Control & User Plane Path/i)).toBeInTheDocument();
    expect(screen.getAllByText(/^AMF$/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/^SMF$/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/^UPF$/i).length).toBeGreaterThan(0);
  });

  it('navigates across all 5 dashboard pages', async () => {
    renderAt('/');

    fireEvent.click(screen.getByRole('link', { name: /Network Functions/i }));
    expect(
      await screen.findByText(/5G Core Network Functions & Kubernetes Pods/i),
    ).toBeInTheDocument();

    const searchInput = screen.getByLabelText(/Search network functions/i);
    fireEvent.change(searchInput, { target: { value: 'upf' } });
    expect(screen.getByText('open5gs-upf')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: /Monitoring/i }));
    expect(await screen.findByText(/CPU Utilization Trend/i)).toBeInTheDocument();
    expect(screen.getByText(/Memory Working Set Trend/i)).toBeInTheDocument();
    expect(screen.getByText(/User Plane Network Traffic/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: /Alerts/i }));
    expect(await screen.findByText(/Failure Detection & Anomaly Alerts/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: /Recovery History/i }));
    expect(await screen.findByText(/Controlled Fault Recovery Console/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Export Evaluation JSON/i })).toBeInTheDocument();
  });

  it('executes a preview controlled recovery and appends to Recovery History', async () => {
    renderAt('/recovery');

    const submitButton = await screen.findByRole('button', {
      name: /Execute Controlled Restart/i,
    });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(
        screen.getByText(/Preview mode: simulated controlled restart for UPF/i),
      ).toBeInTheDocument();
    });

    expect(screen.getByText(/REC-205/i)).toBeInTheDocument();
  });

  it('acknowledges an active alert in Alerts page', async () => {
    renderAt('/alerts');

    const ackButtons = await screen.findAllByRole('button', { name: /Acknowledge/i });
    fireEvent.click(ackButtons[0]);

    await waitFor(() => {
      expect(screen.getByText(/marked acknowledged/i)).toBeInTheDocument();
    });
  });

  it('keeps the last real data, marked as old, when the backend stops', async () => {
    const overview = {
      networkStatus: 'Healthy',
      coreHealthScore: 100,
      activeNetworkFunctions: 0,
      totalNetworkFunctions: 0,
      readyPods: 0,
      totalPods: 0,
      registeredUes: 7,
      activePduSessions: 1,
      gnbConnected: true,
      activeAlertsCount: 0,
      mttrSeconds: 0,
      availabilityPercent: 100,
      recoverySuccessRate: 100,
    };
    let backendUp = true;
    globalThis.fetch = vi.fn().mockImplementation((url) => {
      if (!backendUp) return Promise.reject(new Error('connection refused'));
      const payload =
        url === '/api/health'
          ? { clusterConnected: true, prometheusConnected: true, dataSource: 'kubernetes-live' }
          : url === '/api/dashboard'
            ? { overview }
            : {};
      return Promise.resolve({ ok: true, status: 200, text: async () => JSON.stringify(payload) });
    });

    renderAt('/');
    expect(await screen.findByText('7 UE')).toBeInTheDocument();

    backendUp = false;
    fireEvent.click(screen.getByRole('button', { name: /Refresh/i }));

    expect(await screen.findByText(/Backend Unreachable/i)).toBeInTheDocument();
    expect(screen.getByText('7 UE')).toBeInTheDocument();
    expect(screen.queryByText(/Simulated Preview Mode/i)).not.toBeInTheDocument();
  });

  it('displays backend-connected cluster-offline banner and per-NF evaluation from /api/*', async () => {
    const apiMap = {
      '/api/health': {
        backendConnected: true,
        clusterConnected: false,
        clusterReason: 'Kubeconfig not configured',
        prometheusConnected: false,
        isSimulated: true,
        dataSource: 'backend-sqlite-cluster-offline',
      },
      '/api/dashboard': {
        dataSource: 'backend-sqlite-cluster-offline',
        isSimulated: true,
        overview: {
          networkStatus: 'Unavailable',
          coreHealthScore: 0,
          activeNetworkFunctions: 0,
          totalNetworkFunctions: 6,
          readyPods: 0,
          totalPods: 0,
          registeredUes: 0,
          activePduSessions: 0,
          gnbConnected: false,
          activeAlertsCount: 0,
          mttrSeconds: 2,
          availabilityPercent: 0,
          recoverySuccessRate: 100,
        },
      },
      '/api/network-functions': {
        networkFunctions: [
          {
            id: 'upf',
            name: 'UPF',
            fullName: 'User Plane Function',
            namespace: '5g-core',
            deployment: 'open5gs-upf',
            podName: 'Not deployed / cluster offline',
            desiredReplicas: 0,
            readyReplicas: 0,
            status: 'Unavailable',
            restarts: 0,
            cpuPercent: 0,
            memoryMiB: 0,
            restartable: true,
            cooldownRemainingSec: 0,
          },
        ],
        supportingWorkloads: [],
        ranStatus: { gnb: null, ues: [] },
      },
      '/api/monitoring': {
        prometheusConnected: false,
        trafficSupported: false,
        trafficInterface: 'Unavailable (Prometheus offline)',
        timeSeries: [],
      },
      '/api/alerts': { alerts: [] },
      '/api/recovery/history': {
        history: [
          {
            id: 'REC-LIVE01',
            targetNf: 'AMF',
            deployment: 'open5gs-amf',
            trigger: 'Rollout still running',
            action: 'kubectl rollout restart',
            startedAt: new Date().toISOString(),
            durationSeconds: 0,
            outcome: 'InProgress',
            mode: 'kubernetes-live',
          },
        ],
        evaluation: {
          totalRecoveries: 1,
          succeededRecoveries: 1,
          mttrSeconds: 2,
          recoverySuccessRate: 100,
          availabilityPercent: 0,
          byNetworkFunction: {
            UPF: { total: 1, succeeded: 1, failed: 0, avgDurationSec: 2 },
          },
        },
      },
    };

    globalThis.fetch = vi.fn().mockImplementation((url) => {
      const payload = apiMap[url];
      if (!payload) {
        return Promise.resolve({
          ok: false,
          status: 404,
          text: async () => JSON.stringify({ error: 'Not found' }),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        text: async () => JSON.stringify(payload),
      });
    });

    renderAt('/recovery');

    await waitFor(() => {
      expect(
        screen.getByText(/Backend & SQLite Connected \(Kubernetes Cluster Offline\)/i),
      ).toBeInTheDocument();
    });

    expect(screen.getByText(/Per-NF Recovery Performance Evaluation/i)).toBeInTheDocument();
    expect(screen.getByText(/^UPF$/i)).toBeInTheDocument();

    const inProgressRow = screen.getByText('REC-LIVE01').closest('tr');
    expect(inProgressRow).toHaveTextContent('InProgress');
    expect(inProgressRow).not.toHaveTextContent('0s');
  });
});

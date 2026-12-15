import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from './App';

function renderAt(route = '/') {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <App />
    </MemoryRouter>,
  );
}

describe('QUBE 5G Dashboard (Phase 2)', () => {
  it('renders the Overview page with explicit simulated preview banner', async () => {
    renderAt('/');

    await waitFor(() => {
      expect(
        screen.getByText(/Simulated Preview Mode \(Not Live Infrastructure Data\)/i),
      ).toBeInTheDocument();
    });

    expect(screen.getByText(/5G Network Status/i)).toBeInTheDocument();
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

    fireEvent.click(screen.getByRole('link', { name: /Monitoring/i }));
    expect(await screen.findByText(/CPU & Memory Trend/i)).toBeInTheDocument();
    expect(screen.getByText(/User Plane Network Traffic/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: /Alerts/i }));
    expect(await screen.findByText(/Failure Detection & Anomaly Alerts/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: /Recovery History/i }));
    expect(await screen.findByText(/Controlled Fault Recovery Console/i)).toBeInTheDocument();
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
});

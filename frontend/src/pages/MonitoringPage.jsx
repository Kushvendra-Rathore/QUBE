import React from 'react';
import { BarComparisonChart, TimeSeriesChart } from '../components/MetricChart';
import { StatusBadge } from '../components/StatusBadge';

export function MonitoringPage({ data }) {
  const { monitoring, networkFunctions } = data;
  const seriesData = monitoring?.timeSeries || [];

  const telemetryStatus = data.prometheusConnected
    ? 'Connected'
    : data.dataSource === 'backend-simulated-lab'
      ? 'Simulated'
      : data.backendConnected
        ? 'Unavailable'
        : 'Simulated';

  return (
    <>
      <section className="kpi-grid">
        <div className="card kpi-card">
          <div className="kpi-header">
            <span>Telemetry Backend</span>
          </div>
          <div>
            <StatusBadge status={telemetryStatus} />
          </div>
          <div className="kpi-meta">
            {data.prometheusConnected
              ? 'Live Prometheus PromQL active'
              : data.backendConnected
                ? 'Prometheus offline — waiting for Minikube monitoring stack'
                : 'Preview mode — Phase 5 Prometheus not connected'}
          </div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-header">
            <span>Avg Core CPU</span>
          </div>
          <div className="kpi-value">
            {(
              networkFunctions.reduce((sum, nf) => sum + nf.cpuPercent, 0) /
              Math.max(networkFunctions.length, 1)
            ).toFixed(1)}
            %
          </div>
          <div className="kpi-meta">Across {networkFunctions.length} 5G Core NFs</div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-header">
            <span>Total Core Memory</span>
          </div>
          <div className="kpi-value">
            {networkFunctions.reduce((sum, nf) => sum + nf.memoryMiB, 0)} MiB
          </div>
          <div className="kpi-meta">Container working set footprint</div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-header">
            <span>Network Traffic</span>
          </div>
          <div className="kpi-value">
            {monitoring?.trafficSupported ? 'Supported' : 'Unavailable'}
          </div>
          <div className="kpi-meta">Interface: {monitoring?.trafficInterface || 'ogstun'}</div>
        </div>
      </section>

      <section className="grid-2">
        <TimeSeriesChart
          title="CPU Utilization Trend"
          subtitle="Cluster-level 5G Core average CPU (%)"
          data={seriesData}
          unit="%"
          series={[{ key: 'cpuAvg', label: 'Average CPU (%)', color: '#3b82f6' }]}
        />

        <TimeSeriesChart
          title="Memory Working Set Trend"
          subtitle="Total 5G Core container memory footprint (MiB)"
          data={seriesData}
          unit="MiB"
          series={[{ key: 'memoryMiB', label: 'Total Memory (MiB)', color: '#a855f7' }]}
        />
      </section>

      <section className="card">
        <TimeSeriesChart
          title="User Plane Network Traffic"
          subtitle={`Rx / Tx throughput on ${monitoring?.trafficInterface || 'ogstun'}`}
          data={seriesData}
          unit="Mbps"
          series={[
            { key: 'rxMbps', label: 'Uplink Rx (Mbps)', color: '#22c55e' },
            { key: 'txMbps', label: 'Downlink Tx (Mbps)', color: '#06b6d4' },
          ]}
        />
      </section>

      <section className="grid-2">
        <BarComparisonChart
          title="Per-NF CPU Utilization (%)"
          items={networkFunctions}
          valueKey="cpuPercent"
          maxValue={100}
          unit="%"
          color="#3b82f6"
        />

        <BarComparisonChart
          title="Per-NF Memory Usage (MiB)"
          items={networkFunctions}
          valueKey="memoryMiB"
          maxValue={512}
          unit="MiB"
          color="#06b6d4"
        />
      </section>
    </>
  );
}

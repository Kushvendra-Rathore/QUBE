import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { usePlatformData } from './hooks/usePlatformData';
import { OverviewPage } from './pages/OverviewPage';
import { NetworkFunctionsPage } from './pages/NetworkFunctionsPage';
import { MonitoringPage } from './pages/MonitoringPage';
import { AlertsPage } from './pages/AlertsPage';
import { RecoveryHistoryPage } from './pages/RecoveryHistoryPage';

export function App() {
  const {
    data,
    loading,
    autoRefresh,
    setAutoRefresh,
    feedback,
    clearFeedback,
    refresh,
    restartNetworkFunction,
    simulatePreviewFailure,
    createTestAlert,
    loadNfLogs,
    handleAlertAction,
  } = usePlatformData();

  return (
    <Layout
      data={data}
      loading={loading}
      autoRefresh={autoRefresh}
      onToggleAutoRefresh={setAutoRefresh}
      onRefresh={refresh}
      feedback={feedback}
      onDismissFeedback={clearFeedback}
    >
      <Routes>
        <Route
          path="/"
          element={
            <OverviewPage
              data={data}
              onRestartNf={restartNetworkFunction}
              onSimulateFailure={simulatePreviewFailure}
            />
          }
        />
        <Route
          path="/network-functions"
          element={
            <NetworkFunctionsPage
              data={data}
              onRestartNf={restartNetworkFunction}
              onLoadLogs={loadNfLogs}
            />
          }
        />
        <Route path="/monitoring" element={<MonitoringPage data={data} />} />
        <Route
          path="/alerts"
          element={
            <AlertsPage
              data={data}
              onAlertAction={handleAlertAction}
              onCreateTestAlert={createTestAlert}
            />
          }
        />
        <Route
          path="/recovery"
          element={<RecoveryHistoryPage data={data} onRestartNf={restartNetworkFunction} />}
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}

export default App;

#!/usr/bin/env node
/**
 * Phase 6 End-to-End Integration & Fault-Recovery Evaluation Runner.
 *
 * Works both against an already-running backend (BACKEND_URL=http://localhost:5000)
 * and standalone (spins up an isolated Express + SQLite instance on an ephemeral port).
 * Never presents simulated/offline dry-run results as live Kubernetes metrics.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../backend/src/app.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

async function jsonFetch(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, body };
}

/** Live rollouts finish in the background; wait for the final outcome and duration. */
async function waitForRecovery(baseUrl, event, timeoutMs = 150_000) {
  const deadline = Date.now() + timeoutMs;
  let current = event;
  while (current.outcome === 'InProgress' && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const res = await jsonFetch(`${baseUrl}/api/recovery/history`);
    current = res.body?.history?.find((r) => r.id === event.id) || current;
  }
  return current;
}

async function main() {
  const externalUrl = process.env.BACKEND_URL;
  let baseUrl = externalUrl ? externalUrl.replace(/\/+$/, '') : '';
  let server = null;
  let db = null;
  let tempDbPath = null;

  if (!externalUrl) {
    tempDbPath = path.join(os.tmpdir(), `qube-eval-${Date.now()}.db`);
    const created = createApp({
      config: {
        sqliteDbPath: tempDbPath,
        nodeEnv: 'test',
        recoveryCooldownSeconds: 120,
        allowSimulatedRecovery: true,
      },
    });
    db = created.db;
    await new Promise((resolve) => {
      server = created.app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  }

  try {
    const health = await jsonFetch(`${baseUrl}/api/health`);
    assert.equal(health.status, 200, 'Expected /api/health 200');
    assert.equal(health.body.backendConnected, true);

    const dashboard = await jsonFetch(`${baseUrl}/api/dashboard`);
    assert.equal(dashboard.status, 200, 'Expected /api/dashboard 200');

    const nfs = await jsonFetch(`${baseUrl}/api/network-functions`);
    assert.equal(nfs.status, 200, 'Expected /api/network-functions 200');
    assert.equal(nfs.body.networkFunctions.length, 6, 'Expected 6 core NFs');

    const monitoring = await jsonFetch(`${baseUrl}/api/monitoring`);
    assert.equal(monitoring.status, 200, 'Expected /api/monitoring 200');

    const alertRes = await jsonFetch(`${baseUrl}/api/alerts`, {
      method: 'POST',
      body: JSON.stringify({
        severity: 'critical',
        source: 'phase-6-evaluation',
        target: 'UPF (open5gs-upf)',
        rule: 'PodCrashLoopBackOff',
        message: 'Evaluation fault injection check for UPF recovery workflow',
      }),
    });
    assert.equal(alertRes.status, 201, 'Expected /api/alerts POST 201');

    const restartRes = await jsonFetch(`${baseUrl}/api/recovery/restart/upf`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Phase 6 evaluation controlled recovery' }),
    });
    assert.equal(restartRes.status, 200, 'Expected first UPF restart 200');

    const cooldownRes = await jsonFetch(`${baseUrl}/api/recovery/restart/upf`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Cooldown guardrail verification' }),
    });
    assert.equal(cooldownRes.status, 429, 'Expected immediate repeat restart to be blocked (429)');

    const recovery = await waitForRecovery(baseUrl, restartRes.body.event);
    assert.equal(recovery.outcome, 'Succeeded', 'Expected UPF recovery to succeed');

    const evalRes = await jsonFetch(`${baseUrl}/api/recovery/evaluation`);
    assert.equal(evalRes.status, 200, 'Expected /api/recovery/evaluation 200');

    const historyRes = await jsonFetch(`${baseUrl}/api/recovery/history`);
    assert.equal(historyRes.status, 200, 'Expected /api/recovery/history 200');

    const modeLabel = health.body.clusterConnected
      ? 'LIVE KUBERNETES CLUSTER'
      : 'BACKEND + SQLITE INTEGRATION (CLUSTER OFFLINE / DRY-RUN)';

    const reportLines = [
      '# QUBE 5G Platform — Evaluation Report',
      '',
      `- **Generated At:** ${new Date().toISOString()}`,
      `- **Execution Mode:** \`${modeLabel}\``,
      `- **Backend Data Source:** \`${health.body.dataSource}\``,
      `- **Kubernetes Connected:** \`${health.body.clusterConnected}\``,
      `- **Prometheus Connected:** \`${health.body.prometheusConnected}\``,
      `- **Database Engine:** \`${health.body.database.engine}\` (Isolated from Open5GS MongoDB: \`${health.body.database.isolatedFromOpen5gsMongo}\`)`,
      '',
      '## Verified Integration Checks',
      '',
      '| Check | Endpoint | Result |',
      '|---|---|---|',
      `| Backend & DB Health | \`GET /api/health\` | HTTP ${health.status} (OK) |`,
      `| Dashboard Overview | \`GET /api/dashboard\` | HTTP ${dashboard.status} (Network: \`${dashboard.body.overview.networkStatus}\`) |`,
      `| Core NF Inventory | \`GET /api/network-functions\` | HTTP ${nfs.status} (\`${nfs.body.networkFunctions.length}\` NFs listed) |`,
      `| Monitoring Telemetry | \`GET /api/monitoring\` | HTTP ${monitoring.status} (Prometheus: \`${monitoring.body.prometheusConnected}\`) |`,
      `| Failure Alert Persistence | \`POST /api/alerts\` | HTTP ${alertRes.status} (Alert \`${alertRes.body.alert.id}\`) |`,
      `| Controlled UPF Recovery | \`POST /api/recovery/restart/upf\` | HTTP ${restartRes.status} (Mode: \`${recovery.mode}\`, ${recovery.durationSeconds}s) |`,
      `| Cooldown Guardrail | \`POST /api/recovery/restart/upf\` | HTTP ${cooldownRes.status} (Blocked, ${cooldownRes.body.cooldownRemainingSec}s remaining) |`,
      `| Evaluation Metrics | \`GET /api/recovery/evaluation\` | HTTP ${evalRes.status} (MTTR: \`${evalRes.body.evaluation.mttrSeconds}s\`, Success: \`${evalRes.body.evaluation.recoverySuccessRate}%\`) |`,
      '',
      '## Evaluation Summary',
      '',
      `- **Total Recoveries:** ${evalRes.body.evaluation.totalRecoveries}`,
      `- **Succeeded Recoveries:** ${evalRes.body.evaluation.succeededRecoveries}`,
      `- **Mean Time to Recovery (MTTR):** ${evalRes.body.evaluation.mttrSeconds}s`,
      `- **Recovery Success Rate:** ${evalRes.body.evaluation.recoverySuccessRate}%`,
      `- **Measured Cluster Availability:** ${evalRes.body.evaluation.availabilityPercent}%${
        health.body.clusterConnected ? '' : ' (0% because Kubernetes cluster was offline during this run)'
      }`,
      '',
      health.body.clusterConnected
        ? '> Live Kubernetes cluster was connected during this evaluation run. MTTR is the time until the restarted pod is ready, not until UE traffic returns. Availability is sampled only during this short run.'
        : '> **Honesty Note:** Kubernetes/Minikube and Prometheus were offline during this run on Windows, so recovery executed in `simulated-dry-run` mode against real SQLite persistence. Run `BACKEND_URL=http://localhost:5000 node scripts/run-evaluation.mjs` inside WSL2 once Minikube is active to record live pod rollout MTTR.',
      '',
    ];

    const reportPath = path.join(repoRoot, 'docs', 'evaluation-report.md');
    fs.writeFileSync(reportPath, reportLines.join('\n'), 'utf8');

    console.log(
      `PASS: Phase 6 evaluation complete (${modeLabel}). Report written to docs/evaluation-report.md`,
    );
  } finally {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (db) {
      db.close();
    }
    if (tempDbPath && fs.existsSync(tempDbPath)) {
      fs.rmSync(tempDbPath, { force: true });
    }
  }
}

main().catch((err) => {
  console.error('Evaluation failed:', err);
  process.exit(1);
});

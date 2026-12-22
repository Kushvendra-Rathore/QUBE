import crypto from 'node:crypto';

function shortId(prefix) {
  return `${prefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

// An InProgress event this old lost its watcher (the backend stopped mid-rollout).
const ABANDONED_AFTER_MS = 10 * 60_000;

function withKnownOutcome(event) {
  const abandoned =
    event.outcome === 'InProgress' &&
    Date.now() - new Date(event.startedAt).getTime() > ABANDONED_AFTER_MS;
  return abandoned ? { ...event, outcome: 'Unknown' } : event;
}

export function createRepositories(db) {
  const stmtListAlerts = db.prepare(`
    SELECT id, severity, status, source, target, rule, message, fingerprint, created_at AS createdAt, updated_at AS updatedAt
    FROM alerts
    ORDER BY created_at DESC
    LIMIT ?
  `);

  const stmtFindAlertById = db.prepare(`
    SELECT id, severity, status, source, target, rule, message, created_at AS createdAt, updated_at AS updatedAt
    FROM alerts
    WHERE id = ?
  `);

  const stmtFindAlertByFingerprint = db.prepare(`
    SELECT id, status FROM alerts WHERE fingerprint = ?
  `);

  const stmtInsertAlert = db.prepare(`
    INSERT INTO alerts (id, severity, status, source, target, rule, message, fingerprint, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const stmtUpdateAlertStatus = db.prepare(`
    UPDATE alerts SET status = ?, updated_at = ? WHERE id = ?
  `);

  const stmtReopenAlert = db.prepare(`
    UPDATE alerts SET status = ?, severity = ?, message = ?, updated_at = ? WHERE id = ?
  `);

  const stmtResolveAlertsForTarget = db.prepare(`
    UPDATE alerts
    SET status = 'resolved', updated_at = ?
    WHERE status IN ('active', 'acknowledged')
      AND LOWER(target) LIKE ?
  `);

  const stmtOpenPrometheusAlerts = db.prepare(`
    SELECT id, fingerprint FROM alerts
    WHERE source = 'prometheus-alertmanager' AND status IN ('active', 'acknowledged')
  `);

  const stmtListRecoveries = db.prepare(`
    SELECT
      id,
      target_nf AS targetNf,
      deployment,
      trigger_reason AS trigger,
      action,
      started_at AS startedAt,
      completed_at AS completedAt,
      duration_seconds AS durationSeconds,
      outcome,
      mode,
      cooldown_until AS cooldownUntil
    FROM recovery_events
    ORDER BY started_at DESC
    LIMIT ?
  `);

  const stmtLatestRecoveryForNf = db.prepare(`
    SELECT
      id,
      target_nf AS targetNf,
      started_at AS startedAt,
      cooldown_until AS cooldownUntil
    FROM recovery_events
    WHERE LOWER(target_nf) = LOWER(?)
    ORDER BY started_at DESC
    LIMIT 1
  `);

  const stmtCountAutoRecoveries = db.prepare(`
    SELECT COUNT(*) AS total FROM recovery_events
    WHERE LOWER(target_nf) = LOWER(?) AND trigger_reason LIKE 'Auto-recovery%' AND started_at >= ?
  `);

  const stmtInsertRecovery = db.prepare(`
    INSERT INTO recovery_events (
      id, target_nf, deployment, trigger_reason, action,
      started_at, completed_at, duration_seconds, outcome, mode, cooldown_until
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const stmtCompleteRecovery = db.prepare(`
    UPDATE recovery_events
    SET completed_at = ?, duration_seconds = ?, outcome = ?
    WHERE id = ?
  `);

  const stmtListDeployments = db.prepare(`
    SELECT id, component, namespace, action, status, details, mode, created_at AS createdAt
    FROM deployment_history
    ORDER BY created_at DESC
    LIMIT ?
  `);

  const stmtInsertDeployment = db.prepare(`
    INSERT INTO deployment_history (id, component, namespace, action, status, details, mode, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const stmtInsertSnapshot = db.prepare(`
    INSERT INTO evaluation_snapshots (
      recorded_at, cluster_connected, active_nfs, total_nfs,
      mttr_seconds, availability_percent, recovery_success_rate
    )
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const stmtCountSnapshots = db.prepare(`
    SELECT
      COUNT(*) AS totalSamples,
      SUM(CASE WHEN total_nfs > 0 THEN (CAST(active_nfs AS REAL) / total_nfs) ELSE 0 END) AS sumAvailabilityRatio
    FROM evaluation_snapshots
    WHERE cluster_connected = 1
  `);

  return {
    listAlerts({ severity, status, limit = 100 } = {}) {
      const rows = stmtListAlerts.all(limit);
      return rows.filter((row) => {
        if (severity && severity !== 'all' && row.severity !== severity) return false;
        if (status && status !== 'all' && row.status !== status) return false;
        return true;
      });
    },

    getAlertById(id) {
      return stmtFindAlertById.get(id) || null;
    },

    createAlert({ severity, status = 'active', source, target, rule, message, fingerprint = null }) {
      const now = new Date().toISOString();

      if (fingerprint) {
        const existing = stmtFindAlertByFingerprint.get(fingerprint);
        if (existing) {
          // fingerprint is UNIQUE, so a recurring alert reopens its resolved row.
          if (existing.status === 'resolved') {
            stmtReopenAlert.run(status, severity, message, now, existing.id);
          }
          return this.getAlertById(existing.id);
        }
      }

      const id = shortId('ALT');
      stmtInsertAlert.run(id, severity, status, source, target, rule, message, fingerprint, now, now);
      return this.getAlertById(id);
    },

    updateAlertStatus(id, action) {
      const existing = this.getAlertById(id);
      if (!existing) return null;
      const nextStatus = action === 'acknowledge' ? 'acknowledged' : 'resolved';
      const now = new Date().toISOString();
      stmtUpdateAlertStatus.run(nextStatus, now, id);
      return this.getAlertById(id);
    },

    resolveAlertsForNf(nfName) {
      const now = new Date().toISOString();
      const pattern = `%${nfName.toLowerCase()}%`;
      const result = stmtResolveAlertsForTarget.run(now, pattern);
      return result.changes;
    },

    resolveClearedPrometheusAlerts(firingFingerprints) {
      const firing = new Set(firingFingerprints);
      const now = new Date().toISOString();
      for (const alert of stmtOpenPrometheusAlerts.all()) {
        if (!firing.has(alert.fingerprint)) {
          stmtUpdateAlertStatus.run('resolved', now, alert.id);
        }
      }
    },

    listRecoveries(limit = 100) {
      return stmtListRecoveries.all(limit).map(withKnownOutcome);
    },

    countAutoRecoveriesSince(nfName, sinceIso) {
      return stmtCountAutoRecoveries.get(nfName, sinceIso).total;
    },

    getLatestRecoveryForNf(nfName) {
      return stmtLatestRecoveryForNf.get(nfName) || null;
    },

    recordRecovery({
      targetNf,
      deployment,
      trigger,
      action,
      startedAt,
      completedAt,
      durationSeconds,
      outcome,
      mode,
      cooldownUntil,
    }) {
      const id = shortId('REC');
      stmtInsertRecovery.run(
        id,
        targetNf,
        deployment,
        trigger,
        action,
        startedAt,
        completedAt,
        durationSeconds,
        outcome,
        mode,
        cooldownUntil,
      );
      return {
        id,
        targetNf,
        deployment,
        trigger,
        action,
        startedAt,
        completedAt,
        durationSeconds,
        outcome,
        mode,
        cooldownUntil,
      };
    },

    completeRecovery(id, { completedAt, durationSeconds, outcome }) {
      stmtCompleteRecovery.run(completedAt, durationSeconds, outcome, id);
    },

    listDeployments(limit = 50) {
      return stmtListDeployments.all(limit);
    },

    recordDeployment({ component, namespace, action, status, details = '', mode }) {
      const id = shortId('DEP');
      const createdAt = new Date().toISOString();
      stmtInsertDeployment.run(id, component, namespace, action, status, details, mode, createdAt);
      return { id, component, namespace, action, status, details, mode, createdAt };
    },

    recordEvaluationSnapshot({ clusterConnected, activeNfs, totalNfs, mttrSeconds, availabilityPercent, recoverySuccessRate }) {
      stmtInsertSnapshot.run(
        new Date().toISOString(),
        clusterConnected ? 1 : 0,
        activeNfs,
        totalNfs,
        mttrSeconds,
        availabilityPercent,
        recoverySuccessRate,
      );
    },

    getEvaluationMetrics({ activeNfs = 0, totalNfs = 6, clusterConnected = false } = {}) {
      const all = stmtListRecoveries.all(500).map(withKnownOutcome);
      // Once live restarts exist, dry-run and simulated entries must not dilute the figures.
      const live = all.filter((r) => r.mode === 'kubernetes-live');
      const recoveries = live.length ? live : all;
      const totalRecoveries = recoveries.length;
      const succeeded = recoveries.filter((r) => r.outcome === 'Succeeded');
      const mttrSeconds = succeeded.length
        ? Math.round(
            succeeded.reduce((sum, r) => sum + Number(r.durationSeconds || 0), 0) / succeeded.length,
          )
        : 0;

      // Unfinished or unobserved rollouts have no outcome, so they must not lower the rate.
      const finishedCount = recoveries.filter(
        (r) => r.outcome === 'Succeeded' || r.outcome === 'Failed',
      ).length;
      const recoverySuccessRate = finishedCount
        ? Math.round((succeeded.length / finishedCount) * 100)
        : 100;

      const snapshotStats = stmtCountSnapshots.get();
      let availabilityPercent = 0;
      if (snapshotStats && snapshotStats.totalSamples > 0) {
        availabilityPercent = Number(
          ((snapshotStats.sumAvailabilityRatio / snapshotStats.totalSamples) * 100).toFixed(1),
        );
      } else if (clusterConnected && totalNfs > 0) {
        availabilityPercent = Number(((activeNfs / totalNfs) * 100).toFixed(1));
      }

      const byNf = {};
      for (const rec of recoveries) {
        if (!byNf[rec.targetNf]) {
          byNf[rec.targetNf] = { total: 0, succeeded: 0, failed: 0, avgDurationSec: 0, _sum: 0 };
        }
        byNf[rec.targetNf].total += 1;
        if (rec.outcome === 'Succeeded') {
          byNf[rec.targetNf].succeeded += 1;
          byNf[rec.targetNf]._sum += Number(rec.durationSeconds || 0);
        } else if (rec.outcome === 'Failed') {
          byNf[rec.targetNf].failed += 1;
        }
      }

      for (const key of Object.keys(byNf)) {
        const entry = byNf[key];
        entry.avgDurationSec = entry.succeeded ? Math.round(entry._sum / entry.succeeded) : 0;
        delete entry._sum;
      }

      return {
        totalRecoveries,
        succeededRecoveries: succeeded.length,
        mttrSeconds,
        recoverySuccessRate,
        availabilityPercent,
        byNetworkFunction: byNf,
      };
    },
  };
}

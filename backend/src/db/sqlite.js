import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * Initializes the backend SQLite database using Node's built-in node:sqlite module.
 * This database stores ONLY management platform history, alerts, and evaluation metrics
 * and remains strictly separate from Open5GS MongoDB subscriber data.
 */
export function initDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(dbPath);

  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS deployment_history (
      id TEXT PRIMARY KEY,
      component TEXT NOT NULL,
      namespace TEXT NOT NULL,
      action TEXT NOT NULL,
      status TEXT NOT NULL,
      details TEXT,
      mode TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS alerts (
      id TEXT PRIMARY KEY,
      severity TEXT NOT NULL CHECK (severity IN ('critical', 'warning', 'info')),
      status TEXT NOT NULL CHECK (status IN ('active', 'acknowledged', 'resolved')),
      source TEXT NOT NULL,
      target TEXT NOT NULL,
      rule TEXT NOT NULL,
      message TEXT NOT NULL,
      fingerprint TEXT UNIQUE,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS recovery_events (
      id TEXT PRIMARY KEY,
      target_nf TEXT NOT NULL,
      deployment TEXT NOT NULL,
      trigger_reason TEXT NOT NULL,
      action TEXT NOT NULL,
      started_at TEXT NOT NULL,
      completed_at TEXT,
      duration_seconds INTEGER NOT NULL DEFAULT 0,
      outcome TEXT NOT NULL CHECK (outcome IN ('Succeeded', 'Failed', 'InProgress')),
      mode TEXT NOT NULL,
      cooldown_until TEXT
    );

    CREATE TABLE IF NOT EXISTS evaluation_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      recorded_at TEXT NOT NULL,
      cluster_connected INTEGER NOT NULL,
      active_nfs INTEGER NOT NULL,
      total_nfs INTEGER NOT NULL,
      mttr_seconds REAL NOT NULL,
      availability_percent REAL NOT NULL,
      recovery_success_rate REAL NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_alerts_status ON alerts(status);
    CREATE INDEX IF NOT EXISTS idx_alerts_created_at ON alerts(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_recovery_target ON recovery_events(target_nf, started_at DESC);
  `);

  return db;
}

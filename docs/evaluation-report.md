# QUBE 5G Platform — Evaluation Report

- **Generated At:** 2026-12-15T18:19:09.678Z
- **Execution Mode:** `BACKEND + SQLITE INTEGRATION (CLUSTER OFFLINE / DRY-RUN)`
- **Backend Data Source:** `backend-sqlite-cluster-offline`
- **Kubernetes Connected:** `false`
- **Prometheus Connected:** `false`
- **Database Engine:** `sqlite` (Isolated from Open5GS MongoDB: `true`)

## Verified Integration Checks

| Check | Endpoint | Result |
|---|---|---|
| Backend & DB Health | `GET /api/health` | HTTP 200 (OK) |
| Dashboard Overview | `GET /api/dashboard` | HTTP 200 (Network: `Unavailable`) |
| Core NF Inventory | `GET /api/network-functions` | HTTP 200 (`6` NFs listed) |
| Monitoring Telemetry | `GET /api/monitoring` | HTTP 200 (Prometheus: `false`) |
| Failure Alert Persistence | `POST /api/alerts` | HTTP 201 (Alert `ALT-E9BE07`) |
| Controlled UPF Recovery | `POST /api/recovery/restart/upf` | HTTP 200 (Mode: `simulated-dry-run`, 1s) |
| Cooldown Guardrail | `POST /api/recovery/restart/upf` | HTTP 429 (Blocked, 120s remaining) |
| Evaluation Metrics | `GET /api/recovery/evaluation` | HTTP 200 (MTTR: `1s`, Success: `100%`) |

## Evaluation Summary

- **Total Recoveries:** 1
- **Succeeded Recoveries:** 1
- **Mean Time to Recovery (MTTR):** 1s
- **Recovery Success Rate:** 100%
- **Measured Cluster Availability:** 0% (0% because Kubernetes cluster was offline during this run)

> **Honesty Note:** Kubernetes/Minikube and Prometheus were offline during this run on Windows, so recovery executed in `simulated-dry-run` mode against real SQLite persistence. Run `BACKEND_URL=http://localhost:5000 node scripts/run-evaluation.mjs` inside WSL2 once Minikube is active to record live pod rollout MTTR.

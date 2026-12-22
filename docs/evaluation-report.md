# QUBE 5G Platform — Evaluation Report

- **Generated At:** 2026-12-22T14:36:50.601Z
- **Execution Mode:** `LIVE KUBERNETES CLUSTER`
- **Backend Data Source:** `kubernetes-live`
- **Kubernetes Connected:** `true`
- **Prometheus Connected:** `true`
- **Database Engine:** `sqlite` (Isolated from Open5GS MongoDB: `true`)

## Verified Integration Checks

| Check | Endpoint | Result |
|---|---|---|
| Backend & DB Health | `GET /api/health` | HTTP 200 (OK) |
| Dashboard Overview | `GET /api/dashboard` | HTTP 200 (Network: `Healthy`) |
| Core NF Inventory | `GET /api/network-functions` | HTTP 200 (`6` NFs listed) |
| Monitoring Telemetry | `GET /api/monitoring` | HTTP 200 (Prometheus: `true`) |
| Failure Alert Persistence | `POST /api/alerts` | HTTP 201 (Alert `ALT-9AFC05`) |
| Controlled UPF Recovery | `POST /api/recovery/restart/upf` | HTTP 200 (Mode: `kubernetes-live`, 6s) |
| Cooldown Guardrail | `POST /api/recovery/restart/upf` | HTTP 429 (Blocked, 120s remaining) |
| Evaluation Metrics | `GET /api/recovery/evaluation` | HTTP 200 (MTTR: `6s`, Success: `100%`) |

## Evaluation Summary

- **Total Recoveries:** 1
- **Succeeded Recoveries:** 1
- **Mean Time to Recovery (MTTR):** 6s
- **Recovery Success Rate:** 100%
- **Measured Cluster Availability:** 100%

> Live Kubernetes cluster was connected during this evaluation run. MTTR is the time until the restarted pod is ready, not until UE traffic returns. Availability is sampled only during this short run.

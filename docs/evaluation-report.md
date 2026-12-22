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

## Repeated Restart Evaluation (2026-12-22)

Six network functions were each restarted three times (18 restarts) through `POST /api/recovery/restart/{nf}` on the live cluster. All 18 succeeded and the test phone (UERANSIM UE) came back online after every one.

| Function | Pod ready, rounds 1 / 2 / 3 | Mean | Phone offline, rounds 1 / 2 / 3 | Mean |
|---|---|---|---|---|
| AMF | 12s / 6s / 12s | 10.0s | 35s / 35s / 36s | 35.3s |
| SMF | 11s / 11s / 11s | 11.0s | 0s / 0s / 0s | 0s |
| UPF | 6s / 7s / 6s | 6.3s | 33s / 34s / 57s | 41.3s |
| NRF | 4s / 6s / 6s | 5.3s | 0s / 0s / 0s | 0s |
| AUSF | 6s / 6s / 6s | 6.0s | 0s / 0s / 0s | 0s |
| UDM | 6s / 6s / 6s | 6.0s | 0s / 0s / 0s | 0s |

Mean time until the restarted pod was ready, over all 18 restarts: **7.4s**.

**How it was measured**

- *Pod ready* is the recovery time the platform records. *Phone offline* is the time from the first to the last failed ping through the 5G tunnel (`uesimtun0`).
- The phone was sampled with one ping at a time, a little more than a second apart, so `0s` means no sampled ping failed. Very short gaps can be missed.
- The run used a temporary in-memory database and a recovery cooldown of 0s (the default cooldown blocks back-to-back restarts).
- Restarting the AMF or UPF interrupts the phone for much longer than the pod takes to become ready. The cause of the longer UPF outage in round 3 (57s) was not investigated.

**Defect found and fixed during this evaluation**

In a first run, the base station (`nr-gnb`) did not reconnect after the AMF restarted, although it still reported its AMF link as up. The phone then stayed offline after the following UPF restart (more than 7 minutes, until the run was stopped). A liveness probe in `infrastructure/kubernetes/04-ueransim.yaml` now restarts the base station when the AMF is reachable but no SCTP association to it exists. The table above is from the run made after this fix.

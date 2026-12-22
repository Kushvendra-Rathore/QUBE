# Project Status

**Project:** Cloud-Native 5G Core Deployment, Monitoring and Fault Recovery Platform  
**Last Updated:** 2026-12-22  
**Current Phase:** Live 5G lab verified on an Ubuntu VM

---

## Phase Progress

| Phase | Description | Status | Notes |
|---|---|---|---|
| **Phase 1** | Initialize project structure and Git | Completed | Modular folder structure created (`frontend/`, `backend/`, `infrastructure/`, `monitoring/`, `scripts/`, `docs/`), Git connected to `origin/main`. |
| **Phase 2** | React + Vite dashboard | Completed | Built 5 pages (Overview, Network Functions, Monitoring, Alerts, Recovery History), explicit simulated-mode banner, REST client (`/api/*`), Vitest (`4/4` passing), and `vite build` verified. |
| **Phase 3** | Node.js + Express backend & SQLite | Completed | Built monolithic Express REST API (`backend/`), SQLite schema (`deployment_history`, `alerts`, `recovery_events`, `evaluation_snapshots`), K8s/Prometheus/RAN adapters, cooldown-protected recovery, and `node --test` suite (`4/4` passing). |
| **Phase 4** | Docker, Kubernetes, Open5GS & UERANSIM | Verified Live | Deployed on a single-node kubeadm cluster (Ubuntu 22.04 VM): UE registration, PDU session `uesimtun0` and traffic through the UPF confirmed. |
| **Phase 5** | Prometheus, Grafana, failure detection & recovery | Verified Live | Scrape targets up, alert rules healthy, Grafana panel queries return data, live restarts measured. |
| **Phase 6** | Final integration, evaluation & docs | Completed | `docs/evaluation-report.md` generated against the live cluster. |

---

## Environment & System Resource Audit (2026-12-15)

- **Host OS:** Windows 11 Home Single Language (`10.0.26300`)
- **CPU / RAM / Disk:** 16 logical threads | 15.7 GB RAM | 52.03 GB free on `C:`
- **Installed Locally (Windows):** `git`, `node` (`v24.14.1`), `npm` (`11.11.0`)
- **Environment Prerequisites Pending Before Phase 4:**
  - `VirtualizationFirmwareEnabled` is currently `False` (needs enabling in BIOS/UEFI).
  - No WSL2 Linux distribution is installed yet (`wsl -l -v` reports none).
  - `docker`, `minikube`, and `kubectl` are not yet installed.
  - Setup guide documented in `docs/phase-0-environment-setup.md`.

---

## Live Verification on Ubuntu VM (2026-12-22)

- **Recovery time (restart request to pod ready):** AUSF 6s; UPF 17s before the startup fixes, 6s in the final evaluation.
- **Phone reconnect after a UPF restart or pod deletion:** traffic back in 37s, with no manual action.
- **SMF restart:** user traffic continued, with a single missed ping.
- **Repeated restarts:** 18 of 18 succeeded (AMF, SMF, UPF, NRF, AUSF, UDM, three each); mean pod-ready time 7.4s. Details in `docs/evaluation-report.md`.
- **AMF restart:** the base station now reconnects (liveness probe); phone offline about 35s.
- **Full VM reboot:** phone online 154s after boot with no manual action; subscriber record kept.
- **Automated tests:** backend 14/14, frontend 6/6.
- **Dashboard:** all five pages checked in a browser against the live cluster; network health now includes the base station and phone.

### Not verified live

- The Alerts page Acknowledge and Resolve buttons have not been clicked against the live cluster.
- Automatic resolving of cleared Prometheus alerts and the auto-recovery retry limit are covered by unit tests only. Auto-recovery is off by default.

---

## Architectural Guardrails Confirmed

- Single monolithic Express backend (no microservices).
- SQLite used exclusively for platform history/alerts/evaluation; MongoDB used separately for Open5GS subscribers.
- No hardcoded fake monitoring values presented as live measurements; simulated vs live infrastructure data explicitly distinguished.
- No Kubernetes credentials exposed in frontend code.
- Controlled, whitelisted recovery operations only.

---

## Simulated 5G Lab Mode Verification (2026-12-16)

- **Backend Startup & Health:** Express server listening on `http://localhost:5000` (`dataSource: "backend-simulated-lab"`, `isSimulated: true`, `clusterConnected: false`, `prometheusConnected: false`).
- **SQLite Persistence Across Restart:** Verified directly in `backend/data/platform.db` (`database.engine: "sqlite"`, `isolatedFromOpen5gsMongo: true`) and re-verified over HTTP after stopping and restarting the Express process (`9` alerts, `9` recovery events).
- **APIs Verified (HTTP `200`/`201`):**
  - 5G Core & RAN status: `/api/health`, `/api/dashboard`, `/api/network-functions`, `/api/monitoring`
  - Alerts: `/api/alerts` (`GET`, `POST`)
  - Recovery & MTTR evaluation: `/api/recovery/history`, `/api/recovery/evaluation`, `POST /api/recovery/restart/upf`
- **Fault & Recovery Run:**
  - Created simulated fault alert `ALT-499E4D` (`critical`, `UPF (open5gs-upf)`, `PodCrashLoopBackOff`) → dashboard transitioned to `Degraded` (`5/6` NFs, `1` active alert).
  - Executed simulated recovery `REC-7CADA6` (`mode: "simulated-lab"`, `outcome: "Succeeded"`, `1s`) → `UPF` returned to `Running` (`6/6` NFs, `Healthy`), `ALT-499E4D` marked `resolved`, evaluation reported `totalRecoveries: 9`, `mttrSeconds: 1`, `recoverySuccessRate: 100%`.
- **Automated Test Suites:**
  - `npm --prefix backend test`: `6` passed, `0` failed.
  - `npm --prefix frontend test`: `5` passed, `0` failed.
  - `npm --prefix frontend run build`: passed (`15.18s`).
- **Remaining Limitations (Not Deployed / Not Verified Live):**
  - No live Minikube/Kubernetes cluster (`VirtualizationFirmwareEnabled = False`, WSL2, Docker, `kubectl`, and Minikube not installed on host).
  - No live Open5GS pods, no real `nr-gnb`/`nr-ue` registration or `uesimtun0` PDU session, no live Prometheus/Grafana scraping, and no real Kubernetes rollout recovery has occurred.

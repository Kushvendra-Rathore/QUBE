# Phase 6: Integration, Live Lab Connection & Evaluation Guide

## 1. End-to-End Integration Architecture

- **Frontend (`frontend/`, port `3000`):** React + Vite dashboard communicating solely with `/api/*` (proxied to `http://localhost:5000` in dev and Nginx `/api/` in Docker). Zero Kubernetes credentials or kubeconfigs are present in browser code.
- **Backend (`backend/`, port `5000`):** Monolithic Node.js + Express server hosting:
  - SQLite (`backend/data/platform.db`) for alerts, recovery events, deployment history, and evaluation snapshots.
  - Kubernetes client (`@kubernetes/client-node`) targeting namespace `5g-core` (`qube-backend-sa` RBAC).
  - Prometheus PromQL client (`PROMETHEUS_URL`) for live CPU, memory, UPF network traffic, and alert sync.
  - Read-only UERANSIM inspector (`nr-cli --dump`) for gNB NGAP and UE PDU session status.
- **Honest Data Provenance:**
  - `LIVE`: Both backend and Minikube Kubernetes are connected.
  - `CLUSTER OFFLINE`: Backend and SQLite are connected, while Kubernetes/Prometheus report `Unavailable` (`0` metrics, `simulated-dry-run` recovery).
  - `SIMULATED`: Frontend standalone preview mode when backend `/api/health` is unreachable.

---

## 2. Running Local Integration on Windows (Today)

Start the backend and frontend in two terminals:

```powershell
# Terminal 1: Backend API + SQLite
npm --prefix backend start

# Terminal 2: React + Vite Dashboard (http://localhost:3000)
npm --prefix frontend run dev
```

Run the automated integration & evaluation script (writes `docs/evaluation-report.md`):

```powershell
node scripts/run-evaluation.mjs
```

---

## 3. Running Full 5G Core Lab Integration (Ubuntu WSL2 + Minikube)

Once BIOS virtualization (`VT-x`/`AMD-V`), Ubuntu WSL2, Docker, `kubectl`, and Minikube are configured per `docs/phase-0-environment-setup.md`:

```bash
# 1. Start Minikube, verify /dev/net/tun + SCTP, and build images
./scripts/minikube-setup.sh

# 2. Deploy MongoDB, Open5GS Core, and UERANSIM
./scripts/deploy-5g-core.sh
./scripts/verify-ue-pdu.sh

# 3. Deploy Prometheus, kube-state-metrics, and Grafana
./scripts/deploy-monitoring.sh
kubectl port-forward svc/prometheus 9090:9090 -n monitoring &
kubectl port-forward svc/grafana 3001:3000 -n monitoring &

# 4. Run Backend + Frontend connected to live Minikube kubeconfig
npm --prefix backend start &
npm --prefix frontend run dev &

# 5. Execute live fault-injection & evaluation
./scripts/test-fault-recovery.sh upf
BACKEND_URL=http://localhost:5000 node scripts/run-evaluation.mjs
```

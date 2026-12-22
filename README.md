# Cloud-Native 5G Core Deployment, Monitoring and Fault Recovery Platform

A modular, practical web platform to monitor and manage a simulated 5G Standalone (SA) Core (**Open5GS**) and RAN/UE (**UERANSIM**) on **Minikube Kubernetes**, detect pod/service failures, execute controlled recovery operations, and record evaluation metrics in **SQLite**.

---

## Architecture Overview

```text
[ React + Vite Dashboard (:3000) ]
               |  HTTP /api/* (Zero K8s credentials in browser)
               v
[ Node.js + Express Control Plane (:5000) ] ---> [ SQLite (platform.db) ]
        |                        |
        | K8s API (5g-core)      | PromQL (:9090)
        v                        v
[ Minikube: Open5GS + UERANSIM ] [ Prometheus + kube-state-metrics + Grafana ]
        |
        v
[ MongoDB (Open5GS Subscribers Only) ]
```

- **Frontend (`frontend/`):** React 19 + Vite 5-page dashboard (`Overview`, `Network Functions`, `Monitoring`, `Alerts`, `Recovery History`) with explicit telemetry provenance (`LIVE`, `CLUSTER OFFLINE`, `SIMULATED`).
- **Backend (`backend/`):** Monolithic Node.js + Express REST API using built-in `node:sqlite`, `@kubernetes/client-node`, Prometheus PromQL queries, whitelisted `nr-cli` RAN inspection, and cooldown-protected controlled restarts.
- **Infrastructure (`infrastructure/`):** Dockerfiles, Open5GS NF configs (`nrf`, `udr`, `udm`, `ausf`, `pcf`, `amf`, `smf`, `upf` + subscriber seed), UERANSIM configs (`gnb.yaml`, `ue.yaml`), and Kubernetes manifests (`00-namespaces.yaml` through `05-monitoring.yaml`) with UPF/UE `/dev/net/tun` and `NET_ADMIN`.
- **Monitoring (`monitoring/`):** Prometheus scrape configs (`kube-state-metrics`, `cAdvisor`, Open5GS `:9091`), alert rules, and provisioned Grafana dashboard (`qube-5g-core-overview.json`).

---

## Quick Start (Windows Local App — Works Immediately)

Prerequisites: `Node.js >= 22.5` (tested on `v24.14.1`) and `npm`.

```powershell
# 1. Install dependencies
npm --prefix frontend ci
npm --prefix backend ci

# 2. Run automated tests
npm --prefix backend test
npm --prefix frontend test
npm --prefix frontend run build

# 3. Start Backend API (http://localhost:5000) & Frontend UI (http://localhost:3000)
npm --prefix backend start
npm --prefix frontend run dev
```

Generate an integration & recovery evaluation report (`docs/evaluation-report.md`):

```powershell
node scripts/run-evaluation.mjs
```

> **Note:** When Minikube is offline, the dashboard displays `Backend & SQLite Connected (Kubernetes Cluster Offline)` and marks pod/Prometheus metrics as `Unavailable` rather than inventing live numbers.

---

## Full 5G Core Lab Setup (Ubuntu WSL2 + Minikube)

1. Complete host prerequisites (`VT-x`/`AMD-V` in BIOS, Ubuntu WSL2, `docker`, `kubectl`, `minikube`): see [Phase 0 Environment Setup](docs/phase-0-environment-setup.md).
2. Follow [Phase 4 Infrastructure Guide](docs/phase-4-infrastructure-guide.md), [Phase 5 Monitoring & Recovery](docs/phase-5-monitoring-and-recovery.md), and [Phase 6 Integration & Evaluation](docs/phase-6-integration-and-evaluation.md):

```bash
./scripts/minikube-setup.sh
./scripts/deploy-5g-core.sh
./scripts/verify-ue-pdu.sh
./scripts/deploy-monitoring.sh
```

---

## Running on an Existing Kubernetes Cluster (Ubuntu VM)

Use this instead of Minikube when the VM already runs a cluster (tested with a single-node kubeadm cluster, containerd and Docker). On the VM:

```bash
docker build -t qube-open5gs:latest -f infrastructure/docker/open5gs.Dockerfile infrastructure
docker build -t qube-ueransim:latest -f infrastructure/docker/ueransim.Dockerfile infrastructure
for img in qube-open5gs qube-ueransim; do sudo docker save $img:latest | sudo ctr -n k8s.io images import -; done
./scripts/deploy-monitoring.sh   # Prometheus on NodePort 30090, Grafana on 30301
./scripts/deploy-5g-core.sh
./scripts/verify-ue-pdu.sh
```

Create a limited login for a backend that runs on another machine. The file contains a token, so keep it out of Git:

```bash
CA=$(kubectl config view --raw --minify -o jsonpath='{.clusters[0].cluster.certificate-authority-data}')
SERVER=$(kubectl config view --raw --minify -o jsonpath='{.clusters[0].cluster.server}')
TOKEN=$(kubectl create token qube-backend-sa -n 5g-core --duration=168h)
cat > qube-backend.yaml <<EOF
apiVersion: v1
kind: Config
clusters: [{name: qube, cluster: {server: $SERVER, certificate-authority-data: $CA}}]
users: [{name: qube-backend, user: {token: $TOKEN}}]
contexts: [{name: qube, context: {cluster: qube, user: qube-backend, namespace: 5g-core}}]
current-context: qube
EOF
```

Copy it to the machine running the backend, then start the backend with these variables (PowerShell):

```powershell
$env:KUBECONFIG="$HOME\.kube\qube-backend.yaml"
$env:SIMULATION_MODE="false"
$env:PROMETHEUS_URL="http://<vm-ip>:30090"
$env:GRAFANA_URL="http://<vm-ip>:30301"
npm --prefix backend start
```

---

## Backend REST API Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/health` | Backend, SQLite, Kubernetes, and Prometheus connectivity status |
| `GET` | `/api/dashboard` | Summary KPIs, core health score, UE/gNB counts, and MTTR |
| `GET` | `/api/network-functions` | Core NF statuses, supporting pods, and UERANSIM RAN/UE state |
| `GET` | `/api/network-functions/:nfId/logs` | Tail Kubernetes logs for a whitelisted NF pod |
| `GET` | `/api/monitoring` | Prometheus CPU, memory, and UPF network traffic series |
| `GET` | `/api/alerts` | List persisted alerts (`?severity=&status=`) |
| `POST` | `/api/alerts` | Create an alert event in SQLite |
| `POST` | `/api/alerts/:alertId/:action` | `acknowledge` or `resolve` an alert |
| `GET` | `/api/recovery/history` | SQLite recovery log & evaluation summary |
| `GET` | `/api/recovery/evaluation` | MTTR, availability %, recovery success rate, and per-NF breakdown |
| `POST` | `/api/recovery/restart/:nfId` | Cooldown-protected controlled rollout restart for whitelisted NFs |
| `GET`/`POST` | `/api/deployments` | Deployment audit log in SQLite |

---

## Repository Structure

```text
├── frontend/                  # React + Vite dashboard (5 operational pages)
├── backend/                   # Node.js + Express monolithic API & SQLite DB
├── infrastructure/
│   ├── docker/                # Dockerfiles & docker-compose.yml
│   ├── kubernetes/            # K8s manifests (namespaces, RBAC, MongoDB, Open5GS, UERANSIM, monitoring)
│   ├── open5gs/               # Open5GS NF configs & init-subscriber.js
│   └── ueransim/              # gNB & UE simulator configs
├── monitoring/
│   ├── prometheus/            # Scrape configs & alert rules
│   └── grafana/               # Provisioned datasource & dashboard JSON
├── scripts/                   # Minikube, deployment, UE/PDU verify, fault-test & evaluation scripts
├── docs/                      # Phase guides & generated evaluation report
├── .env.example
├── .gitignore
├── PROJECT_STATUS.md
└── README.md
```

---

## Contributors

- **Kushvendra Rathore** ([@Kushvendra-Rathore](https://github.com/Kushvendra-Rathore))
- **Sohan Patil** (`sohanpatil3805@gmail.com`)

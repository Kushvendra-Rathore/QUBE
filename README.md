# Cloud-Native 5G Core Deployment, Monitoring and Fault Recovery Platform

A practical, modular web platform to manage and monitor a simulated 5G Core network (**Open5GS** + **UERANSIM**) on **Minikube Kubernetes**, detect service failures, execute controlled recovery, and track recovery history and performance evaluation.

## Technology Stack

- **Frontend:** React + Vite (`frontend/`)
- **Backend:** Node.js + Express monolithic REST API (`backend/`)
- **Application Database:** SQLite (`backend/data/platform.db`, separate from Open5GS)
- **5G Core & RAN:** Open5GS (with isolated MongoDB subscriber DB) + UERANSIM (`infrastructure/`)
- **Containers & Orchestration:** Docker + Minikube Kubernetes
- **Monitoring:** Prometheus + Grafana (`monitoring/`)

## Core Features

1. Overall 5G network status dashboard
2. AMF, SMF, and UPF status monitoring (plus core NF visibility)
3. Kubernetes Pod and Deployment status
4. UE registration and connectivity status
5. CPU and memory monitoring
6. Network traffic monitoring where supported
7. Service failure detection
8. Alert generation
9. Controlled restart and recovery functionality
10. Persistent recovery history stored in SQLite
11. Basic performance evaluation (MTTR, availability, recovery success rate)

## Repository Structure

```text
├── frontend/                  # React + Vite dashboard
├── backend/                   # Node.js + Express API + SQLite
├── infrastructure/
│   ├── docker/                # Dockerfiles & build configs
│   ├── kubernetes/            # K8s manifests (namespaces, RBAC, deployments, services)
│   ├── open5gs/               # Open5GS NF configs & MongoDB subscriber setup
│   └── ueransim/              # gNB and UE simulation configs
├── monitoring/
│   ├── prometheus/            # Scrape configs & alert rules
│   └── grafana/               # Dashboards & datasource provisioning
├── scripts/                   # Helper setup, test, and fault-injection scripts
├── docs/                      # Setup guides and architecture documentation
├── README.md
├── PROJECT_STATUS.md
└── .gitignore
```

## Implementation Phases

- **Phase 1:** Initialize project structure and Git
- **Phase 2:** Build React + Vite dashboard (Overview, Network Functions, Monitoring, Alerts, Recovery History)
- **Phase 3:** Build Node.js + Express backend & SQLite persistence
- **Phase 4:** Infrastructure setup (Docker, Minikube, Open5GS, UERANSIM, UE/PDU verification)
- **Phase 5:** Monitoring & recovery (Prometheus, Grafana, failure detection, controlled restart)
- **Phase 6:** Final end-to-end integration, evaluation results & documentation

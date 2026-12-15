# Cloud-Native 5G Core Deployment, Monitoring and Fault Recovery Platform

A modular web-based control, observability, and fault-recovery platform for managing a simulated cloud-native 5G Standalone (SA) Core (**Open5GS**) and simulated RAN/UE (**UERANSIM**) running on **Kubernetes (Minikube)**.

## Architecture Overview

- **Frontend (`frontend/`)**: React.js responsive dashboard communicating exclusively with the backend REST API (zero infrastructure credentials in browser).
- **Backend (`backend/`)**: Node.js + Express.js control plane with namespace-scoped Kubernetes RBAC, Prometheus PromQL & anomaly evaluator, whitelisted UERANSIM/Open5GS status adapter, and controlled fault-recovery engine with MTTR tracking.
- **Backend Database (`SQLite`)**: Dedicated operational persistence (`deployment_history`, `alert_events`, `recovery_events`, `evaluation_metrics`), completely isolated from Open5GS subscriber data.
- **5G Core & RAN (`infra/k8s/`)**: Modular Kustomize manifests for Open5GS (`NRF`, `AMF`, `SMF`, `UPF`, `AUSF`, `UDM` + supporting `UDR`, `PCF`, `NSSF`, `BSF`, `MongoDB` subscriber DB) and UERANSIM (`nr-gnb`, `nr-ue`).
- **Monitoring (`monitoring/`)**: Prometheus scrape configs, alert rules, `kube-state-metrics`, and provisioned Grafana dashboards.

## Core Features

1. Overall 5G network health dashboard
2. Network Function management (`AMF`, `SMF`, `UPF`, `NRF`, `AUSF`, `UDM`)
3. Controlled deployment lifecycle management
4. UE registration and gNB connectivity monitoring
5. Real-time CPU, memory, and network traffic monitoring
6. Service failure detection (`CrashLoopBackOff`, `OOMKilled`, unready NFs)
7. Security & abnormal activity alerts (auth failure spikes, abnormal traffic/restarts)
8. Controlled service restart and fault recovery (whitelisted + cooldown-protected)
9. Recovery history and MTTR / availability performance evaluation

## Repository Layout

```text
├── frontend/          # React.js UI
├── backend/           # Node.js + Express API, SQLite persistence, K8s & recovery services
├── infra/
│   ├── docker/        # Custom container definitions
│   └── k8s/           # Modular Kustomize manifests (base + minikube-wsl2 overlay)
├── monitoring/        # Prometheus rules, scrape targets, Grafana dashboards
└── docs/              # Setup guides, architecture notes, and verification runbooks
```

## Development Roadmap

- **Phase 0**: Environment audit (WSL2, Minikube, SCTP, `/dev/net/tun`) & modular scaffold
- **Phase 1**: Open5GS + MongoDB + UERANSIM deployment on Kubernetes & 5G connectivity verification
- **Phase 2**: Prometheus + `kube-state-metrics` + Grafana observability & alert rules
- **Phase 3**: Node.js/Express control plane, namespace RBAC, SQLite schema, & recovery engine
- **Phase 4**: React.js operational web platform
- **Phase 5**: Containerization, controlled fault injection, MTTR evaluation & hardening

See [Phase 0 Environment Setup](docs/phase-0-environment-setup.md) to prepare your local WSL2 + Minikube environment.

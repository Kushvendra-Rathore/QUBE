# Phase 4: Infrastructure Guide (Docker, Minikube, Open5GS & UERANSIM)

## 1. Architecture Summary

- **Namespace Isolation:** All 5G Core and RAN workloads run in `5g-core`; monitoring runs in `monitoring` (Phase 5).
- **Database Isolation:** Open5GS (`UDR`, `PCF`) uses dedicated MongoDB (`open5gs-mongodb:27017`), completely isolated from the platform's SQLite database (`backend/data/platform.db`).
- **UPF TUN & NAT Networking:** `open5gs-upf` mounts `/dev/net/tun` with `NET_ADMIN`, configures `ogstun` (`10.45.0.1/16`), enables `net.ipv4.ip_forward=1`, and applies `MASQUERADE` NAT so UE traffic from `uesimtun0` traverses the User Plane.
- **Least-Privilege RBAC:** `qube-backend-sa` in `5g-core` is bound via a namespace-scoped `Role` (`pods`, `pods/log`, `pods/exec`, `deployments` patch) — zero `cluster-admin` privileges and zero credentials in the frontend.

---

## 2. File Inventory

- **Docker (`infrastructure/docker/`):**
  - `open5gs.Dockerfile` — Ubuntu 22.04 + Open5GS PPA (`open5gs-*d` daemons + `iproute2`/`iptables`)
  - `ueransim.Dockerfile` — Multi-stage build of `aligungr/UERANSIM v3.2.6` (`nr-gnb`, `nr-ue`, `nr-cli`)
  - `backend.Dockerfile` & `frontend.Dockerfile` — Production app containers
  - `docker-compose.yml` — Local Compose setup for running backend + frontend containers
- **Open5GS (`infrastructure/open5gs/`):**
  - `nrf.yaml`, `udr.yaml`, `udm.yaml`, `ausf.yaml`, `pcf.yaml`, `amf.yaml`, `smf.yaml`, `upf.yaml`
  - `init-subscriber.js` — Seeds `imsi-999700000000001` (`PLMN 999-70`, `DNN internet`, `SST 1`)
- **UERANSIM (`infrastructure/ueransim/`):**
  - `gnb.yaml` (`open5gs-amf.5g-core.svc.cluster.local:38412`, `TAC 1`)
  - `ue.yaml` (`imsi-999700000000001`, matching `K`/`OPc`, `internet` PDU session)
- **Kubernetes (`infrastructure/kubernetes/`):**
  - `00-namespaces.yaml`, `01-rbac.yaml`, `02-mongodb.yaml`, `03-open5gs-core.yaml`, `04-ueransim.yaml`

---

## 3. Execution Steps (Inside Ubuntu WSL2 Once Prerequisites Are Ready)

> **Current Host Blocker:** On this Windows host, BIOS virtualization (`VT-x`/`AMD-V`), WSL2, Docker, `kubectl`, and Minikube are not installed yet (see `docs/phase-0-environment-setup.md`). Run the commands below inside Ubuntu WSL2 after completing Phase 0 prerequisites:

```bash
chmod +x scripts/minikube-setup.sh scripts/deploy-5g-core.sh scripts/verify-ue-pdu.sh

# 1. Start Minikube, verify /dev/net/tun + SCTP, and build Open5GS/UERANSIM images
./scripts/minikube-setup.sh

# 2. Deploy MongoDB, subscriber seed, Open5GS Core, and UERANSIM gNB/UE
./scripts/deploy-5g-core.sh

# 3. Verify UE MM-REGISTERED, PS-ACTIVE PDU session, uesimtun0, and UPF ping
./scripts/verify-ue-pdu.sh
```

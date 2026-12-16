#!/usr/bin/env bash
set -euo pipefail

# Phase 4: Start Minikube inside Ubuntu WSL2, verify TUN/SCTP kernel support,
# and build local Open5GS + UERANSIM container images into Minikube's Docker daemon.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

echo "[1/5] Checking prerequisite CLIs (docker, kubectl, minikube)..."
for cmd in docker kubectl minikube; do
  if ! command -v "${cmd}" >/dev/null 2>&1; then
    echo "ERROR: '${cmd}' is not installed. Follow docs/phase-0-environment-setup.md first."
    exit 1
  fi
done

echo "[2/5] Starting Minikube (docker driver)..."
TOTAL_RAM_MB=$(free -m | awk '/^Mem:/ {print $2}')
DEFAULT_CPUS=6
DEFAULT_MEMORY=8192
if [ "${TOTAL_RAM_MB}" -lt 10000 ]; then
  DEFAULT_CPUS=4
  DEFAULT_MEMORY=5500
fi
MINIKUBE_CPUS="${MINIKUBE_CPUS:-$DEFAULT_CPUS}"
MINIKUBE_MEMORY="${MINIKUBE_MEMORY:-$DEFAULT_MEMORY}"
echo "Using --cpus=${MINIKUBE_CPUS} --memory=${MINIKUBE_MEMORY} (detected host RAM: ${TOTAL_RAM_MB} MiB)"
minikube status >/dev/null 2>&1 || \
  minikube start --driver=docker --cpus="${MINIKUBE_CPUS}" --memory="${MINIKUBE_MEMORY}" --disk-size=30g

echo "[3/5] Verifying Kubernetes node readiness..."
kubectl wait --for=condition=Ready node/minikube --timeout=120s
kubectl get nodes

echo "[4/5] Verifying /dev/net/tun and Linux SCTP inside Minikube node..."
minikube ssh -- "ls -l /dev/net/tun"
if ! minikube ssh -- "sudo modprobe sctp 2>/dev/null || true; test -e /proc/net/sctp/eps"; then
  echo "WARNING: SCTP (/proc/net/sctp/eps) is not active in the current Minikube kernel."
  echo "See docs/phase-4-infrastructure-guide.md for WSL2 custom kernel or VM driver options."
  exit 1
fi

echo "[5/5] Building qube-open5gs:latest and qube-ueransim:latest and loading into Minikube..."
docker build -t qube-open5gs:latest -f "${REPO_ROOT}/infrastructure/docker/open5gs.Dockerfile" "${REPO_ROOT}"
docker build -t qube-ueransim:latest -f "${REPO_ROOT}/infrastructure/docker/ueransim.Dockerfile" "${REPO_ROOT}"
minikube image load qube-open5gs:latest
minikube image load qube-ueransim:latest

echo "Minikube + Open5GS/UERANSIM image setup complete."

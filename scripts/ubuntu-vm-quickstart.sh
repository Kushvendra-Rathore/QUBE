#!/usr/bin/env bash
set -euo pipefail

# All-in-one Ubuntu VM quickstart for QUBE (Live Open5GS + UERANSIM + Prometheus + Grafana).
# Designed for Ubuntu 22.04/24.04 inside VMware Workstation Pro (no nested VT-x required).

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${REPO_ROOT}"

echo "============================================================"
echo " QUBE 5G Live Lab - Ubuntu VM Quickstart"
echo "============================================================"

echo "[1/7] Checking CPU, RAM, disk, /dev/net/tun, and SCTP..."
nproc && free -h && df -h /
ls -l /dev/net/tun
if ! sudo modprobe sctp 2>/dev/null || [ ! -e /proc/net/sctp/eps ]; then
  echo "Installing linux-modules-extra-$(uname -r) for SCTP support..."
  sudo apt-get update
  sudo apt-get install -y "linux-modules-extra-$(uname -r)"
  sudo modprobe sctp
fi
lsmod | grep sctp

echo "[2/7] Installing base tools, Docker, kubectl, minikube, and Node.js 22 if missing..."
if ! command -v curl >/dev/null 2>&1 || ! command -v git >/dev/null 2>&1 || ! command -v gpg >/dev/null 2>&1 || ! command -v gcc >/dev/null 2>&1; then
  sudo apt-get update
  sudo apt-get install -y ca-certificates curl git gnupg build-essential
fi

if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sudo sh
fi
sudo usermod -aG docker "${USER}" || true

if ! command -v kubectl >/dev/null 2>&1; then
  curl -LO "https://dl.k8s.io/release/$(curl -L -s https://dl.k8s.io/release/stable.txt)/bin/linux/amd64/kubectl"
  sudo install -o root -g root -m 0755 kubectl /usr/local/bin/kubectl
  rm -f kubectl
fi

if ! command -v minikube >/dev/null 2>&1; then
  curl -LO https://storage.googleapis.com/minikube/releases/latest/minikube-linux-amd64
  sudo install minikube-linux-amd64 /usr/local/bin/minikube
  rm -f minikube-linux-amd64
fi

if ! command -v node >/dev/null 2>&1 || [ "$(node -v | sed 's/v//' | cut -d. -f1)" -lt 22 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi

chmod +x "${REPO_ROOT}"/scripts/*.sh

echo "[3/7] Starting Minikube and building Open5GS + UERANSIM images..."
if docker info >/dev/null 2>&1; then
  "${REPO_ROOT}/scripts/minikube-setup.sh"
else
  sg docker -c "${REPO_ROOT}/scripts/minikube-setup.sh"
fi

echo "[4/7] Deploying Open5GS 5G Core, MongoDB subscriber seed, and UERANSIM..."
"${REPO_ROOT}/scripts/deploy-5g-core.sh"
"${REPO_ROOT}/scripts/verify-ue-pdu.sh"

echo "[5/7] Deploying Prometheus, kube-state-metrics, and Grafana..."
"${REPO_ROOT}/scripts/deploy-monitoring.sh"

echo "[6/7] Installing backend and frontend dependencies..."
npm --prefix "${REPO_ROOT}/backend" ci
npm --prefix "${REPO_ROOT}/frontend" ci

echo "[7/7] Starting port-forwards, Express backend (LIVE mode), and Vite frontend..."
PIDS=()
cleanup() {
  echo ""
  echo "Stopping background port-forwards and backend..."
  for pid in "${PIDS[@]:-}"; do
    kill "${pid}" 2>/dev/null || true
  done
}
trap cleanup EXIT INT TERM

kubectl port-forward --address 0.0.0.0 svc/prometheus 9090:9090 -n monitoring >/tmp/qube-prom-pf.log 2>&1 &
PIDS+=($!)
kubectl port-forward --address 0.0.0.0 svc/grafana 3001:3000 -n monitoring >/tmp/qube-grafana-pf.log 2>&1 &
PIDS+=($!)

SIMULATION_MODE=false npm --prefix "${REPO_ROOT}/backend" start >/tmp/qube-backend.log 2>&1 &
PIDS+=($!)

sleep 3
VM_IP="$(hostname -I | awk '{print $1}')"
echo "============================================================"
echo " LIVE 5G Core Dashboard URL: http://${VM_IP}:3000"
echo " Prometheus: http://${VM_IP}:9090 | Grafana: http://${VM_IP}:3001"
echo " Press Ctrl+C to stop the web dashboard and port-forwards."
echo "============================================================"

npm --prefix "${REPO_ROOT}/frontend" run dev -- --host 0.0.0.0

#!/usr/bin/env bash
set -euo pipefail

# Phase 4: Deploy namespaces, RBAC, MongoDB + subscriber seed, Open5GS 5G Core,
# and UERANSIM gNB/UE into the '5g-core' Kubernetes namespace.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
K8S_DIR="${REPO_ROOT}/infrastructure/kubernetes"
NAMESPACE="5g-core"

echo "[1/6] Applying namespaces and RBAC..."
kubectl apply -f "${K8S_DIR}/00-namespaces.yaml"
kubectl apply -f "${K8S_DIR}/01-rbac.yaml"

echo "[2/6] Syncing Open5GS, subscriber seed, and UERANSIM ConfigMaps..."
kubectl create configmap open5gs-configs \
  --from-file="${REPO_ROOT}/infrastructure/open5gs/" \
  -n "${NAMESPACE}" --dry-run=client -o yaml | kubectl apply -f -

kubectl create configmap open5gs-subscriber-seed \
  --from-file=init-subscriber.js="${REPO_ROOT}/infrastructure/open5gs/init-subscriber.js" \
  -n "${NAMESPACE}" --dry-run=client -o yaml | kubectl apply -f -

kubectl create configmap ueransim-configs \
  --from-file="${REPO_ROOT}/infrastructure/ueransim/" \
  -n "${NAMESPACE}" --dry-run=client -o yaml | kubectl apply -f -

echo "[3/6] Deploying MongoDB and seeding subscriber IMSI 999700000000001..."
# A finished Job does not run again on apply; the seed is an upsert, so re-running is safe.
kubectl delete job open5gs-subscriber-seed -n "${NAMESPACE}" --ignore-not-found
kubectl apply -f "${K8S_DIR}/02-mongodb.yaml"
kubectl rollout status deployment/open5gs-mongodb -n "${NAMESPACE}" --timeout=120s
kubectl wait --for=condition=complete job/open5gs-subscriber-seed -n "${NAMESPACE}" --timeout=120s

echo "[4/6] Deploying Open5GS 5G Core NFs..."
for svc in open5gs-smf open5gs-upf; do
  CUR_CIP=$(kubectl get svc "${svc}" -n "${NAMESPACE}" -o jsonpath='{.spec.clusterIP}' 2>/dev/null || true)
  if [ -n "${CUR_CIP}" ] && [ "${CUR_CIP}" != "None" ]; then
    kubectl delete svc "${svc}" -n "${NAMESPACE}" --ignore-not-found
  fi
done
kubectl apply -f "${K8S_DIR}/03-open5gs-core.yaml"
for deploy in open5gs-nrf open5gs-udr open5gs-udm open5gs-ausf open5gs-pcf open5gs-bsf open5gs-amf open5gs-smf open5gs-upf; do
  kubectl rollout status "deployment/${deploy}" -n "${NAMESPACE}" --timeout=180s
done

echo "[5/6] Deploying UERANSIM gNB and UE..."
kubectl apply -f "${K8S_DIR}/04-ueransim.yaml"
kubectl rollout status deployment/ueransim-gnb -n "${NAMESPACE}" --timeout=120s
kubectl rollout status deployment/ueransim-ue -n "${NAMESPACE}" --timeout=120s

echo "[6/6] Current pods in namespace '${NAMESPACE}':"
kubectl get pods -n "${NAMESPACE}" -o wide

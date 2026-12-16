#!/usr/bin/env bash
set -euo pipefail

# Phase 4: Verify gNB NGAP connection, UE registration, PDU session (uesimtun0),
# and data-plane ping across UPF ogstun.

NAMESPACE="5g-core"

GNB_POD="$(kubectl get pods -n "${NAMESPACE}" -l app=ueransim-gnb --field-selector=status.phase=Running -o jsonpath='{.items[0].metadata.name}')"
UE_POD="$(kubectl get pods -n "${NAMESPACE}" -l app=ueransim-ue --field-selector=status.phase=Running -o jsonpath='{.items[0].metadata.name}')"

if [[ -z "${GNB_POD}" || -z "${UE_POD}" ]]; then
  echo "ERROR: UERANSIM gNB or UE pod not found in namespace ${NAMESPACE}."
  exit 1
fi

echo "[1/4] Verifying gNB NGAP status on ${GNB_POD}..."
kubectl exec -n "${NAMESPACE}" "${GNB_POD}" -- sh -c '
  GNB_ID=""
  for i in $(seq 1 15); do
    GNB_ID=$(nr-cli --dump 2>/dev/null | head -n 1 || true)
    if [ -n "${GNB_ID}" ]; then
      STATUS=$(nr-cli "${GNB_ID}" --exec status 2>/dev/null || true)
      if echo "${STATUS}" | grep -q "is-ngap-up: true"; then
        break
      fi
    fi
    sleep 2
  done
  if [ -z "${GNB_ID}" ]; then
    echo "ERROR: Timed out waiting for gNB ID in nr-cli --dump"
    exit 1
  fi
  echo "gNB ID: ${GNB_ID}"
  nr-cli "${GNB_ID}" --exec status
'

echo "[2/4] Waiting for UE registration and verifying PDU session on ${UE_POD}..."
kubectl exec -n "${NAMESPACE}" "${UE_POD}" -- sh -c '
  UE_ID=""
  for i in $(seq 1 15); do
    UE_ID=$(nr-cli --dump 2>/dev/null | grep -m1 imsi- || true)
    if [ -n "${UE_ID}" ] && ip addr show uesimtun0 >/dev/null 2>&1; then
      break
    fi
    sleep 2
  done
  if [ -z "${UE_ID}" ]; then
    echo "ERROR: Timed out waiting for UE ID in nr-cli --dump"
    exit 1
  fi
  echo "UE ID: ${UE_ID}"
  nr-cli "${UE_ID}" --exec status
  nr-cli "${UE_ID}" --exec ps-list
'

echo "[3/4] Verifying uesimtun0 interface on ${UE_POD}..."
kubectl exec -n "${NAMESPACE}" "${UE_POD}" -- ip addr show uesimtun0

echo "[4/4] Testing user-plane data connectivity via uesimtun0 -> UPF (10.45.0.1)..."
kubectl exec -n "${NAMESPACE}" "${UE_POD}" -- ping -I uesimtun0 -c 3 10.45.0.1

echo "UE registration and PDU session verification completed."

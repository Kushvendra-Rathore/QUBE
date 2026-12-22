#!/usr/bin/env bash
set -euo pipefail

# Phase 5/6: Controlled fault-injection and recovery verification script.
# Scales down a target NF (default: upf), verifies alert generation in the backend API,
# triggers controlled recovery via POST /api/recovery/restart/<nf>, and inspects SQLite history.

TARGET_NF="${1:-upf}"
BACKEND_URL="${BACKEND_URL:-http://localhost:5000}"
NAMESPACE="5g-core"
DEPLOYMENT="open5gs-${TARGET_NF}"

echo "[1/5] Checking backend and cluster health..."
curl -fsS "${BACKEND_URL}/api/health"
echo ""

echo "[2/5] Injecting controlled fault: scaling ${DEPLOYMENT} to 0 replicas..."
kubectl scale deployment/"${DEPLOYMENT}" --replicas=0 -n "${NAMESPACE}"
sleep 5

echo "[3/5] Triggering backend failure detection and checking active alerts..."
curl -fsS "${BACKEND_URL}/api/alerts?status=active"
echo ""

echo "[4/5] Restoring deployment replica target and running controlled recovery via backend API..."
kubectl scale deployment/"${DEPLOYMENT}" --replicas=1 -n "${NAMESPACE}"
curl -fsS -X POST "${BACKEND_URL}/api/recovery/restart/${TARGET_NF}" \
  -H "Content-Type: application/json" \
  -d '{"reason":"Phase 5 controlled fault-recovery verification"}'
echo ""

kubectl rollout status deployment/"${DEPLOYMENT}" -n "${NAMESPACE}" --timeout=120s

echo "Waiting for the backend to record the final recovery time..."
for _ in $(seq 1 30); do
  if ! curl -fsS "${BACKEND_URL}/api/recovery/history" | grep -q '"outcome":"InProgress"'; then
    break
  fi
  sleep 1
done

echo "[5/5] Fetching recovery history & evaluation metrics from SQLite..."
curl -fsS "${BACKEND_URL}/api/recovery/evaluation"
echo ""

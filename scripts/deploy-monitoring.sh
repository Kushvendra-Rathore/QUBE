#!/usr/bin/env bash
set -euo pipefail

# Phase 5: Deploy Prometheus, kube-state-metrics, and Grafana into 'monitoring' namespace.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
NAMESPACE="monitoring"

echo "[1/5] Ensuring monitoring namespace exists..."
kubectl apply -f "${REPO_ROOT}/infrastructure/kubernetes/00-namespaces.yaml"

echo "[2/5] Creating Grafana admin secret if absent..."
if ! kubectl get secret grafana-admin-secret -n "${NAMESPACE}" >/dev/null 2>&1; then
  GRAFANA_USER="${GRAFANA_ADMIN_USER:-admin}"
  GRAFANA_PASS="${GRAFANA_ADMIN_PASSWORD:-qube-5g-local-admin}"
  kubectl create secret generic grafana-admin-secret \
    --from-literal=admin-user="${GRAFANA_USER}" \
    --from-literal=admin-password="${GRAFANA_PASS}" \
    -n "${NAMESPACE}"
fi

echo "[3/5] Syncing Prometheus and Grafana ConfigMaps..."
kubectl create configmap prometheus-config \
  --from-file=prometheus.yml="${REPO_ROOT}/monitoring/prometheus/prometheus.yml" \
  --from-file=alert-rules.yml="${REPO_ROOT}/monitoring/prometheus/alert-rules.yml" \
  -n "${NAMESPACE}" --dry-run=client -o yaml | kubectl apply -f -

kubectl create configmap grafana-datasource-config \
  --from-file=prometheus.yaml="${REPO_ROOT}/monitoring/grafana/provisioning/datasources/prometheus.yaml" \
  -n "${NAMESPACE}" --dry-run=client -o yaml | kubectl apply -f -

kubectl create configmap grafana-dashboard-provider \
  --from-file=dashboards.yaml="${REPO_ROOT}/monitoring/grafana/provisioning/dashboards/dashboards.yaml" \
  -n "${NAMESPACE}" --dry-run=client -o yaml | kubectl apply -f -

kubectl create configmap grafana-dashboards \
  --from-file=qube-5g-core-overview.json="${REPO_ROOT}/monitoring/grafana/dashboards/qube-5g-core-overview.json" \
  -n "${NAMESPACE}" --dry-run=client -o yaml | kubectl apply -f -

echo "[4/5] Deploying kube-state-metrics, Prometheus, and Grafana..."
kubectl apply -f "${REPO_ROOT}/infrastructure/kubernetes/05-monitoring.yaml"

kubectl rollout status deployment/kube-state-metrics -n "${NAMESPACE}" --timeout=120s
kubectl rollout status deployment/prometheus -n "${NAMESPACE}" --timeout=120s
kubectl rollout status deployment/grafana -n "${NAMESPACE}" --timeout=180s

echo "[5/5] Monitoring pods ready. Forward ports for local backend/browser access:"
echo "  kubectl port-forward svc/prometheus 9090:9090 -n monitoring"
echo "  kubectl port-forward svc/grafana 3001:3000 -n monitoring"
kubectl get pods -n "${NAMESPACE}" -o wide

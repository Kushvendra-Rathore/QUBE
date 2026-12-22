# Phase 5: Monitoring, Failure Detection & Fault Recovery

## 1. Monitoring Components

- **Prometheus (`monitoring/prometheus/prometheus.yml`):**
  - Scrapes `kube-state-metrics` (`kube-state-metrics.monitoring:8080`) for Pod readiness, phases, and container restart counters.
  - Scrapes Kubernetes node `cAdvisor` metrics for per-pod CPU, memory working set, and UPF network RX/TX byte rates.
  - Scrapes Open5GS NF `/metrics` endpoints on port `9091` (`open5gs-amf`, `open5gs-smf`, `open5gs-upf`).
- **Alert Rules (`monitoring/prometheus/alert-rules.yml`):**
  - Availability: `Open5GSNFDown`, `PodNotReady`, `PodCrashLooping`
  - Resource Saturation: `HighContainerCPU`, `HighContainerMemory`
  - Security / 5G Anomalies: `ZeroActiveGNB`, `HighUEAuthFailureSpike`
- **Grafana (`monitoring/grafana/`):**
  - Auto-provisions the Prometheus datasource and `QUBE 5G Core & Kubernetes Overview` dashboard (`qube-5g-core-overview.json`).

## 2. Backend Failure Detection & Controlled Recovery

- **Prometheus Alert Sync (`backend/src/monitoring/prometheusService.js`):** Queries `/api/v1/alerts` and maps firing alerts into SQLite `alerts` with fingerprint deduplication.
- **Pod Failure Watcher (`backend/src/recovery/recoveryService.js`):** Flags any core NF pod in `CrashLoopBackOff`, `OOMKilled`, `Failed`, `NotReady`, or `Pending` state into SQLite `alerts`.
- **Background Reconciler (`backend/src/server.js`):** Polls cluster & Prometheus state at `HEALTH_POLL_INTERVAL_MS` when Kubernetes is reachable; supports optional policy-gated `AUTO_RECOVERY_ENABLED=true` with per-NF cooldowns.
- **Controlled Restart & Evaluation:** Enforces NF whitelist (`amf`, `smf`, `upf`, `nrf`, `ausf`, `udm`), enforces `RECOVERY_COOLDOWN_SECONDS` (`429` if repeated too quickly), records `recovery_events` in SQLite, and computes MTTR + availability percentages. Live recovery time runs from the restart request until the new pod is ready; the event stays `InProgress` until then and becomes `Failed` after `RECOVERY_ROLLOUT_TIMEOUT_SECONDS`.
- **Automatic data-plane reconnect:** `open5gs-smfd` looks up the UPF address only once, so a liveness probe restarts the SMF when a reachable UPF appears at a new address. The UE pod pings the UPF gateway through `uesimtun0`: it is `NotReady` while traffic fails and is restarted to re-register after about 30s. These restarts appear in pod restart counts and can raise restart alerts.

## 3. Deploying & Testing (Once Minikube Is Running)

```bash
chmod +x scripts/deploy-monitoring.sh scripts/test-fault-recovery.sh
./scripts/deploy-monitoring.sh

# Port-forward Prometheus & Grafana for local backend/browser access
kubectl port-forward svc/prometheus 9090:9090 -n monitoring &
kubectl port-forward svc/grafana 3001:3000 -n monitoring &

# Test controlled fault detection and recovery
./scripts/test-fault-recovery.sh upf
```

# Phase 0: Environment Setup & Verification (Windows 11 + Ubuntu WSL2 + Minikube)

Before deploying Open5GS, UERANSIM, or Kubernetes manifests, your local machine must support **WSL2 virtualization**, **Docker**, **Minikube**, **`/dev/net/tun`**, and **Linux SCTP** (required by 5G NGAP between `nr-gnb` and `AMF`).

---

## 1. Current Audit Findings on This Machine

- **OS:** Microsoft Windows 11 Home Single Language (`10.0.26300`)
- **CPU / RAM / Disk:** 16 logical processors | 15.7 GB RAM | ~51.9 GB free on `C:`
- **Node.js / npm (Windows):** `v24.14.1` / `11.11.0`
- **Blockers Found:**
  1. **Firmware Virtualization (`VirtualizationFirmwareEnabled`) is `False`** in BIOS/UEFI.
  2. **No WSL2 distribution installed yet** (`wsl -l -v` reports no installed distros; `Virtual Machine Platform` must be enabled).
  3. **`docker`, `minikube`, and `kubectl` are not yet installed.**

---

## 2. Step-by-Step Setup Instructions

### Step 1: Enable Virtualization in BIOS / UEFI
1. Reboot your laptop/PC and enter BIOS/UEFI setup (typically `F2`, `F10`, `F12`, or `Del` during boot depending on vendor).
2. Enable **Intel VT-x** (or **AMD-V / SVM Mode**).
3. Save and exit BIOS, then boot back into Windows.

### Step 2: Enable WSL2 and Install Ubuntu (Run PowerShell as Administrator)
```powershell
wsl --install -d Ubuntu-24.04
```
*What this does:* Enables the `Virtual Machine Platform` and `Windows Subsystem for Linux` optional Windows features, installs the WSL2 kernel, and downloads Ubuntu 24.04 LTS. Reboot if prompted, then launch Ubuntu once to create your Linux username and password.

### Step 3: Allocate Resources for WSL2 (`%UserProfile%\.wslconfig`)
Create `C:\Users\<YourUsername>\.wslconfig` so WSL2 has enough RAM and CPU for 15+ Kubernetes pods without starving Windows:

```ini
[wsl2]
memory=10GB
processors=6
swap=2GB
```
Apply changes from PowerShell:
```powershell
wsl --shutdown
```

### Step 4: Install Docker, `kubectl`, `minikube`, and Node.js Inside Ubuntu WSL2
Inside your **Ubuntu WSL2** terminal:

1. **Install Docker Engine** (or install Docker Desktop on Windows with *Use the WSL 2 based engine* enabled and Ubuntu integration turned on):
   Follow Docker's official Ubuntu apt repository setup, then verify:
   ```bash
   docker --version
   docker ps
   ```
2. **Install `kubectl`:**
   ```bash
   curl -LO "https://dl.k8s.io/release/$(curl -L -s https://dl.k8s.io/release/stable.txt)/bin/linux/amd64/kubectl"
   sudo install -o root -g root -m 0755 kubectl /usr/local/bin/kubectl
   rm kubectl
   kubectl version --client
   ```
3. **Install `minikube`:**
   ```bash
   curl -LO https://storage.googleapis.com/minikube/releases/latest/minikube-linux-amd64
   sudo install minikube-linux-amd64 /usr/local/bin/minikube
   rm minikube-linux-amd64
   minikube version
   ```
4. **Install Node.js 20/22 LTS & build tools inside Ubuntu WSL2** (needed for native SQLite `better-sqlite3` bindings when building/running inside Linux):
   ```bash
   sudo apt-get update
   sudo apt-get install -y build-essential python3 curl git
   ```

### Step 5: Start Minikube with Docker Driver & Verify 5G Kernel Requirements
Start Minikube with sufficient resources:
```bash
minikube start --driver=docker --cpus=6 --memory=8192 --disk-size=30g
```

Now run the **critical 5G networking checks** inside the Minikube node:
```bash
# 1. Verify Kubernetes node is Ready
kubectl get nodes

# 2. Verify /dev/net/tun exists (required by Open5GS UPF ogstun & UERANSIM uesimtun0)
minikube ssh -- "ls -l /dev/net/tun"

# 3. Verify SCTP kernel support (required by AMF <-> nr-gnb NGAP on port 38412/sctp)
minikube ssh -- "sudo modprobe sctp || true; cat /proc/net/sctp/eps 2>/dev/null || echo 'SCTP_NOT_SUPPORTED'"
```

> **If `SCTP_NOT_SUPPORTED` appears:** Default Microsoft WSL2 kernels sometimes omit `CONFIG_IP_SCTP`. If `modprobe sctp` fails inside the Minikube Docker node, we will either:
> - Configure a custom WSL2 kernel with `CONFIG_IP_SCTP=y`, **or**
> - Run Minikube with a VM driver (e.g., `hyperv` or `qemu`) that ships a kernel with SCTP enabled.

---

## 3. Phase 0 Completion Checklist

- [ ] BIOS Virtualization enabled (`VirtualizationFirmwareEnabled = True`)
- [ ] Ubuntu WSL2 installed and running (`wsl -l -v` shows `VERSION 2`)
- [ ] `.wslconfig` configured (8–10 GB RAM, 4–6 CPUs)
- [ ] `docker`, `kubectl`, and `minikube` installed and working
- [ ] Minikube started and `kubectl get nodes` reports `Ready`
- [ ] `/dev/net/tun` and `sctp` verified inside the Minikube node

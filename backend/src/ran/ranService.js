import { PassThrough } from 'node:stream';
import * as k8s from '@kubernetes/client-node';

/**
 * Whitelisted RAN & UE status inspector.
 * Never allows user-supplied shell commands; executes only fixed read-only
 * nr-cli queries when UERANSIM pods are running inside Kubernetes.
 */
export function createRanService(config, k8sService) {
  async function execReadOnly(podName, commandArgs) {
    const kc = k8sService.getKubeConfig();
    if (!kc) return null;

    const exec = new k8s.Exec(kc);
    const stdout = new PassThrough();
    const stderr = new PassThrough();
    let output = '';
    stdout.on('data', (chunk) => {
      output += chunk.toString();
    });

    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => resolve(), 2500);
      exec
        .exec(
          config.k8sNamespace5g,
          podName,
          undefined,
          commandArgs,
          stdout,
          stderr,
          null,
          false,
          () => {
            clearTimeout(timer);
            resolve();
          },
        )
        .catch((err) => {
          clearTimeout(timer);
          reject(err);
        });
    });

    return output.trim();
  }

  async function getRanStatus(workloadSnapshot) {
    if (!workloadSnapshot.connected) {
      return {
        gnb: null,
        ues: [],
        registeredUes: 0,
        activePduSessions: 0,
        gnbConnected: false,
      };
    }

    const gnbWorkload = workloadSnapshot.supportingWorkloads.find((w) => w.id === 'ueransim-gnb');
    const ueWorkload = workloadSnapshot.supportingWorkloads.find((w) => w.id === 'ueransim-ue');

    if (!gnbWorkload || gnbWorkload.status !== 'Running') {
      return {
        gnb: gnbWorkload
          ? {
              name: gnbWorkload.podName,
              ngapStatus: gnbWorkload.status,
              amfPeer: `open5gs-amf.${config.k8sNamespace5g}:38412 (SCTP)`,
              plmn: '999-70',
              tac: 1,
            }
          : null,
        ues: [],
        registeredUes: 0,
        activePduSessions: 0,
        gnbConnected: false,
      };
    }

    let gnbConnected = true;
    try {
      const gnbOut = await execReadOnly(gnbWorkload.podName, [
        'sh',
        '-c',
        'nr-cli --dump | head -n 1 | xargs -r -I{} nr-cli {} --exec status 2>/dev/null || true',
      ]);
      if (gnbOut && /ngap.*false|disconnected/i.test(gnbOut)) {
        gnbConnected = false;
      }
    } catch {
      // Keep pod-level readiness if nr-cli is unavailable inside container
    }

    const ues = [];
    if (ueWorkload && ueWorkload.status === 'Running') {
      try {
        const ueOut = await execReadOnly(ueWorkload.podName, [
          'sh',
          '-c',
          'nr-cli --dump | grep -m1 imsi- | xargs -r -I{} nr-cli {} --exec "ps-list" 2>/dev/null || true',
        ]);
        const imsiMatch = ueOut?.match(/imsi-\d+/i)?.[0] || 'imsi-999700000000001';
        const ipMatch = ueOut?.match(/address:\s*([0-9.]+)/i)?.[1] || 'Pending';
        const activeSession = /PS-ACTIVE|ACTIVE/i.test(ueOut || '');
        ues.push({
          imsi: imsiMatch,
          state: activeSession ? 'MM-REGISTERED' : 'CHECKING',
          pduSessionState: activeSession ? 'ACTIVE' : 'PENDING',
          dnn: 'internet',
          tunInterface: 'uesimtun0',
          ueIp: ipMatch,
        });
      } catch {
        ues.push({
          imsi: 'imsi-999700000000001',
          state: 'POD-RUNNING',
          pduSessionState: 'UNVERIFIED',
          dnn: 'internet',
          tunInterface: 'uesimtun0',
          ueIp: 'N/A',
        });
      }
    }

    return {
      gnb: {
        name: gnbWorkload.podName,
        ngapStatus: gnbConnected ? 'Connected' : 'Disconnected',
        amfPeer: `open5gs-amf.${config.k8sNamespace5g}:38412 (SCTP)`,
        plmn: '999-70',
        tac: 1,
      },
      ues,
      registeredUes: ues.filter((u) => u.state === 'MM-REGISTERED').length,
      activePduSessions: ues.filter((u) => u.pduSessionState === 'ACTIVE').length,
      gnbConnected,
    };
  }

  return {
    getRanStatus,
  };
}

export type TlsTarget = { host: string; port: number; serverName: string };
export type CertificateResult = {
  certificates: {
    subject: string;
    issuer: string;
    serial: string;
    validFrom: string;
    validUntil: string;
    secondsRemaining: number;
    sha256: string;
    names: string[];
    pem: string;
  }[];
  validated: boolean;
  validation: string;
  protocol?: string;
  chainSource: "presented" | "verification";
};

export type WatchedCertificate = TlsTarget & {
  checkedAt: number;
  fingerprint: string;
  baseline: string;
  expiresAt: number;
  verified: boolean;
  unavailable: boolean;
};

export const watchLimit = 50;
export const dayMs = 86_400_000;
export function tlsTarget({ host, port, serverName }: TlsTarget): TlsTarget {
  return { host: host.trim(), port, serverName: serverName.trim() };
}
export function endpointName(target: TlsTarget) {
  const { host, port, serverName } = tlsTarget(target);
  return (host.includes(":") && !host.startsWith("[") ? "[" + host + "]" : host) +
    ":" + port + (serverName ? " · SNI " + serverName : "");
}
export function endpointKey(target: TlsTarget) {
  return endpointName(target).toLowerCase();
}
export function expiryBand(ms: number) {
  return ms <= 0 ? 0 : ms <= 7 * dayMs ? 7 : ms <= 14 * dayMs ? 14 : ms <= 30 * dayMs ? 30 : null;
}
export function expiryLabel(ms: number) {
  const days = Math.ceil(ms / dayMs);
  return days <= 0 ? "Expired" : days + (days === 1 ? " day left" : " days left");
}
export function recordCertificate(target: TlsTarget, result: CertificateResult, now: number, previous?: WatchedCertificate): WatchedCertificate {
  const leaf = result.certificates[0];
  return {
    ...tlsTarget(target),
    checkedAt: now,
    fingerprint: leaf.sha256,
    baseline: previous?.baseline ?? leaf.sha256,
    expiresAt: now + leaf.secondsRemaining * 1000,
    verified: result.validated,
    unavailable: false,
  };
}
export function certificateChanges(previous: WatchedCertificate | undefined, next: WatchedCertificate) {
  if (next.unavailable) return previous?.unavailable ? [] : ["Check failed"];
  const changes: string[] = [];
  if (!next.verified && (!previous || previous.verified || previous.unavailable))
    changes.push("Verification failed");
  if (previous && previous.fingerprint !== next.fingerprint) changes.push("Fingerprint changed");
  const ms = next.expiresAt - next.checkedAt;
  const band = expiryBand(ms);
  if (band !== null && (!previous || previous.unavailable || previous.fingerprint !== next.fingerprint ||
      band !== expiryBand(previous.expiresAt - previous.checkedAt))) changes.push(expiryLabel(ms));
  return changes;
}
export function readWatchlist(value: string | null): WatchedCertificate[] {
  if (!value) return [];
  try {
    const list = JSON.parse(value);
    if (!Array.isArray(list)) return [];
    return list.slice(0, watchLimit).filter(item => item && typeof item.host === "string" &&
      item.host.length > 0 && item.host.length <= 255 && Number.isInteger(item.port) && item.port > 0 && item.port <= 65535 &&
      typeof item.serverName === "string" && item.serverName.length <= 255 &&
      Number.isFinite(item.checkedAt) && Number.isFinite(item.expiresAt) &&
      typeof item.fingerprint === "string" && typeof item.baseline === "string" &&
      typeof item.verified === "boolean" && typeof item.unavailable === "boolean");
  } catch { return []; }
}

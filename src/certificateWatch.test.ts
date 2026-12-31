import { describe, expect, it } from "vitest";
import { certificateChanges, dayMs, endpointKey, expiryBand, expiryLabel, readWatchlist, recordCertificate, type CertificateResult } from "./certificateWatch";

const target = {host:"::1", port:443, serverName:"service.invalid"};
function result(days:number, fingerprint = "AB:CD"): CertificateResult {
  return {chainSource:"presented", validated:true, validation:"", certificates:[{
    subject:"test", issuer:"example", serial:"1", validFrom:"", validUntil:"",
    secondsRemaining:days * 86400, sha256:fingerprint, names:[], pem:"EXCLUDED",
  }]};
}
describe("certificate reminders", () => {
  it("keys by destination, port and SNI while normalizing IPv6 brackets and case", () => {
    expect(endpointKey(target)).toBe(endpointKey({...target, host:"[::1]", serverName:"SERVICE.INVALID"}));
    expect(endpointKey(target)).not.toBe(endpointKey({...target, port:8443}));
    expect(endpointKey(target)).not.toBe(endpointKey({...target, serverName:""}));
  });
  it("alerts only once per threshold and on expiry, including missed thresholds", () => {
    let previous = recordCertificate(target, result(31), 0);
    for (const [days, expected] of [[30,30],[29,null],[14,14],[13,null],[5,7],[2,null],[0,0],[-1,null]] as const) {
      const item = recordCertificate(target, result(days), (31 - days) * dayMs, previous);
      const notices = certificateChanges(previous, item);
      if (expected === null) expect(notices).toHaveLength(0);
      else {
        expect(expiryBand(days * dayMs)).toBe(expected);
        expect(notices).toEqual([expiryLabel(days * dayMs)]);
      }
      previous = item;
    }
  });
  it("keeps the previous fingerprint for review and distinguishes failures", () => {
    const previous = recordCertificate(target, result(120), 0);
    const changed = recordCertificate(target, result(365, "01:02"), 1, previous);
    expect(changed.baseline).toBe("AB:CD");
    expect(certificateChanges(previous, changed)).toEqual(["Fingerprint changed"]);
    expect(certificateChanges(changed, {...changed, unavailable:true})).toEqual(["Check failed"]);
    expect(certificateChanges(changed, {...changed, verified:false})).toEqual(["Verification failed"]);
    expect(JSON.stringify(changed)).not.toContain("EXCLUDED");
    expect(readWatchlist(JSON.stringify([changed, null, {}, {...changed,port:-1}]))).toEqual([changed]);
    expect(readWatchlist("bad data")).toEqual([]);
  });
});

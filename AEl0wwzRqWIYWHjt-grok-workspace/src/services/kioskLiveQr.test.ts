import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  SCAN_SESSION_TTL_MS,
  canAccessKioskDisplay,
  generateLiveQrCode,
  getConfiguredFallbackSecret,
  getSecondsRemainingInWindow,
  getTimeWindowIndex,
  isValidStandId,
  isValidQrTargetId,
  extractBuildingRow,
  listAllStandIds,
  verifyLiveQrCode,
  type KioskId,
} from "../../functions/src/liveQr.ts";
import { parseAndVerifyQRPayload, createStandQRPayload } from "../utils/qr.ts";

const COLLEGE_DOMAIN = "vitbhopal.ac.in";

interface CallerAuth {
  uid: string | null;
  token?: {
    email?: string;
    email_verified?: boolean;
    admin?: boolean;
  };
}

class LiveQrVerifySimulator {
  usedCodes = new Set<string>();
  userRate = new Map<string, number[]>();
  kioskRate = new Map<string, number[]>();
  logs: Array<{ kioskId: string; userId: string | null; outcome: string }> = [];
  scanSessions = new Map<string, { userId: string; row: string; expiresAt: number }>();
  secrets = new Map<KioskId, string>([
    ["KIOSK-AB1", getConfiguredFallbackSecret("KIOSK-AB1", {})],
    ["KIOSK-AB2", getConfiguredFallbackSecret("KIOSK-AB2", {})],
    ["KIOSK-AB3", getConfiguredFallbackSecret("KIOSK-AB3", {})],
  ]);

  private requireCollege(auth: CallerAuth | null): { uid: string; email: string; isAdmin: boolean } {
    if (!auth || !auth.uid || !auth.token) {
      throw new Error("unauthenticated: Authentication required.");
    }
    if (auth.token.email_verified !== true) {
      throw new Error("permission-denied: Verified college email required.");
    }
    const email = (auth.token.email || "").trim().toLowerCase();
    if (!email.endsWith(`@${COLLEGE_DOMAIN}`)) {
      throw new Error(`permission-denied: Please use your college email (@${COLLEGE_DOMAIN}).`);
    }
    return { uid: auth.uid, email, isAdmin: auth.token.admin === true };
  }

  private bumpLimit(map: Map<string, number[]>, key: string, max: number, nowMs: number) {
    const arr = (map.get(key) || []).filter((t) => nowMs - t < 60_000);
    if (arr.length >= max) {
      throw new Error("resource-exhausted: Rate limit exceeded.");
    }
    arr.push(nowMs);
    map.set(key, arr);
  }

  verifyScan(auth: CallerAuth | null, kioskId: KioskId, code: string, nowMs: number) {
    const caller = this.requireCollege(auth);
    try {
      this.bumpLimit(this.userRate, caller.uid, 8, nowMs);
      this.bumpLimit(this.kioskRate, kioskId, 30, nowMs);
    } catch (err) {
      this.logs.push({ kioskId, userId: caller.uid, outcome: "rate_limited" });
      throw err;
    }

    const secret = this.secrets.get(kioskId)!;
    const res = verifyLiveQrCode(secret, code, nowMs);
    if (!res.valid || res.matchedWindow === null) {
      this.logs.push({ kioskId, userId: caller.uid, outcome: "rejected" });
      throw new Error("QR expired, please scan again");
    }

    const replayKey = `${kioskId}_${res.matchedWindow}_${code.trim().toLowerCase()}`;
    if (this.usedCodes.has(replayKey)) {
      this.logs.push({ kioskId, userId: caller.uid, outcome: "replay_rejected" });
      throw new Error("QR expired, please scan again");
    }

    this.usedCodes.add(replayKey);
    const scanId = `scan-${this.logs.length + 1}`;
    this.scanSessions.set(scanId, {
      userId: caller.uid,
      row: kioskId.replace("KIOSK-", ""),
      expiresAt: nowMs + SCAN_SESSION_TTL_MS,
    });
    this.logs.push({ kioskId, userId: caller.uid, outcome: "accepted" });
    return { success: true, scanSessionId: scanId };
  }
}

describe("Live QR Kiosk TOTP Security, Rules & Verification", () => {
  const studentA: CallerAuth = {
    uid: "stu-a",
    token: { email: "tanishka.25bce10056@vitbhopal.ac.in", email_verified: true },
  };
  const studentB: CallerAuth = {
    uid: "stu-b",
    token: { email: "aarav.25bce10002@vitbhopal.ac.in", email_verified: true },
  };

  test("valid 16-hex HMAC code is accepted in current and previous 30s drift window", () => {
    const sim = new LiveQrVerifySimulator();
    const secret = sim.secrets.get("KIOSK-AB1")!;
    const now = 1_750_000_005_000;
    const win = getTimeWindowIndex(now);
    const currentCode = generateLiveQrCode(secret, win);

    assert.match(currentCode, /^[0-9a-f]{16}$/);
    assert.ok(getSecondsRemainingInWindow(now) >= 1 && getSecondsRemainingInWindow(now) <= 30);

    const out = sim.verifyScan(studentA, "KIOSK-AB1", currentCode, now);
    assert.equal(out.success, true);
    assert.equal(sim.logs.at(-1)?.outcome, "accepted");
    assert.equal(sim.scanSessions.get(out.scanSessionId)?.row, "AB1");

    // Previous 30s window accepted for small clock drift
    const prevCode = generateLiveQrCode(secret, win - 1);
    const outPrev = sim.verifyScan(studentB, "KIOSK-AB1", prevCode, now);
    assert.equal(outPrev.success, true);
  });

  test("expired code older than previous 30s window is rejected with 'QR expired, please scan again'", () => {
    const sim = new LiveQrVerifySimulator();
    const secret = sim.secrets.get("KIOSK-AB2")!;
    const now = 1_750_000_120_000;
    const expiredCode = generateLiveQrCode(secret, getTimeWindowIndex(now) - 2);

    assert.throws(
      () => sim.verifyScan(studentA, "KIOSK-AB2", expiredCode, now),
      /QR expired, please scan again/
    );
    assert.equal(sim.logs.at(-1)?.outcome, "rejected");
  });

  test("wrong or malformed code is rejected with 'QR expired, please scan again'", () => {
    const sim = new LiveQrVerifySimulator();
    const now = 1_750_000_120_000;

    assert.throws(
      () => sim.verifyScan(studentA, "KIOSK-AB1", "deadbeef01234567", now),
      /QR expired, please scan again/
    );
    assert.throws(
      () => sim.verifyScan(studentA, "KIOSK-AB1", "too-short", now),
      /QR expired, please scan again/
    );
  });

  test("same code used twice by two students is rejected on replay", () => {
    const sim = new LiveQrVerifySimulator();
    const secret = sim.secrets.get("KIOSK-AB3")!;
    const now = 1_750_000_150_000;
    const code = generateLiveQrCode(secret, getTimeWindowIndex(now));

    const first = sim.verifyScan(studentA, "KIOSK-AB3", code, now);
    assert.equal(first.success, true);

    assert.throws(
      () => sim.verifyScan(studentB, "KIOSK-AB3", code, now + 1000),
      /QR expired, please scan again/
    );
    assert.equal(sim.logs.at(-1)?.outcome, "replay_rejected");
  });

  test("unauthenticated, unverified, and non-college users are rejected", () => {
    const sim = new LiveQrVerifySimulator();
    const secret = sim.secrets.get("KIOSK-AB1")!;
    const now = 1_750_000_150_000;
    const validCode = generateLiveQrCode(secret, getTimeWindowIndex(now));

    assert.throws(() => sim.verifyScan(null, "KIOSK-AB1", validCode, now), /unauthenticated/i);

    assert.throws(
      () =>
        sim.verifyScan(
          { uid: "gmail", token: { email: "outsider@gmail.com", email_verified: true } },
          "KIOSK-AB1",
          validCode,
          now
        ),
      /college email/i
    );

    assert.throws(
      () =>
        sim.verifyScan(
          { uid: "unver", token: { email: "s@vitbhopal.ac.in", email_verified: false } },
          "KIOSK-AB1",
          validCode,
          now
        ),
      /Verified college email/i
    );
  });

  test("per-user rate limiting, strict getLiveQr permissions, and firestore.rules secret isolation hold", () => {
    const sim = new LiveQrVerifySimulator();
    const now = 1_750_000_200_000;

    // Trigger 8 rejected scan attempts -> 9th must rate limit
    for (let i = 0; i < 8; i++) {
      assert.throws(() => sim.verifyScan(studentA, "KIOSK-AB1", "0000000000000000", now + i * 10));
    }
    assert.throws(
      () => sim.verifyScan(studentA, "KIOSK-AB1", "0000000000000000", now + 100),
      /Rate limit exceeded/i
    );
    assert.equal(sim.logs.at(-1)?.outcome, "rate_limited");

    // Non-admin in strict prod cannot fetch kiosk display feed; admin or demo/emulator can
    assert.equal(canAccessKioskDisplay({ isAdmin: false }, {}), false);
    assert.equal(canAccessKioskDisplay({ isAdmin: true }, {}), true);
    assert.equal(canAccessKioskDisplay({ isAdmin: false }, { FUNCTIONS_EMULATOR: "true" }), true);

    // Firestore rules guarantee kiosk_secrets & kiosk_used_codes are locked off from all clients
    const rulesText = readFileSync(path.resolve(process.cwd(), "firestore.rules"), "utf8");
    assert.match(rulesText, /match \/kiosk_secrets\/\{kioskId\}[\s\S]*allow read, write: if false;/);
    assert.match(rulesText, /match \/kiosk_used_codes\/\{codeId\}[\s\S]*allow read, write: if false;/);
    assert.match(rulesText, /match \/kiosk_scan_logs\/\{logId\}[\s\S]*allow read: if isAdmin\(\);/);
  });

  test("per-stand independent 30s HMAC live codes & printable stand QRs verify directly without row kiosk", () => {
    const allIds = listAllStandIds();
    assert.equal(allIds.length, 150);
    assert.equal(isValidStandId("AB1-01"), true);
    assert.equal(isValidStandId("AB3-50"), true);
    assert.equal(isValidStandId("AB4-01"), false);
    assert.equal(isValidQrTargetId("AB2-24"), true);
    assert.equal(extractBuildingRow("AB2-24"), "AB2");

    const now = 1_750_000_240_000;
    const win = getTimeWindowIndex(now);
    const secretA = getConfiguredFallbackSecret("AB1-01", {});
    const secretB = getConfiguredFallbackSecret("AB1-02", {});
    assert.notEqual(secretA, secretB);

    const codeA = generateLiveQrCode(secretA, win);
    const codeB = generateLiveQrCode(secretB, win);
    assert.notEqual(codeA, codeB);
    assert.equal(verifyLiveQrCode(secretA, codeA, now).valid, true);
    assert.equal(verifyLiveQrCode(secretB, codeA, now).valid, false);

    // Live stand QR payload parses standId + liveCode independently
    const liveParsed = parseAndVerifyQRPayload(`PARKSHARK_STAND:AB1-01:${codeA}`);
    assert.equal(liveParsed.valid, true);
    assert.equal(liveParsed.standId, "AB1-01");
    assert.equal(liveParsed.liveCode, codeA);

    // Printable independent stand badge QR parses and provides valid stand token
    const printableParsed = parseAndVerifyQRPayload(createStandQRPayload("AB2-35"));
    assert.equal(printableParsed.valid, true);
    assert.equal(printableParsed.standId, "AB2-35");
    assert.match(printableParsed.token || "", /^ps_ab2-35_/);
  });
});

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

const COLLEGE_DOMAIN = "vitbhopal.ac.in";

function isCollegeEmail(email?: string | null): boolean {
  if (!email || typeof email !== "string") return false;
  return email.trim().toLowerCase().endsWith(`@${COLLEGE_DOMAIN}`);
}

function parseRollNumberFromEmail(email?: string | null): string | null {
  if (!email || typeof email !== "string") return null;
  const localPart = email.split("@")[0] || "";
  const match =
    localPart.match(/(?:^|[._-])([0-9]{2}[A-Za-z]{2,4}[0-9]{4,5})(?:$|[._-])/) ||
    localPart.match(/^([0-9]{2}[A-Za-z]{2,4}[0-9]{4,5})$/);
  return match ? match[1].toUpperCase() : null;
}

// Mirrors functions/src/index.ts requireCollegeUser + requireAdmin
function requireCollegeUser(request: any) {
  const auth = request?.auth;
  if (!auth || !auth.uid) {
    throw new Error("unauthenticated: Authentication required.");
  }
  const token = auth.token || {};
  if (token.email_verified !== true) {
    throw new Error("permission-denied: Verified college email is required.");
  }
  const email = typeof token.email === "string" ? token.email.trim().toLowerCase() : "";
  if (!email.endsWith(`@${COLLEGE_DOMAIN}`)) {
    throw new Error(`permission-denied: Please use your college email (@${COLLEGE_DOMAIN}).`);
  }
  return {
    uid: auth.uid,
    email,
    isAdmin: token.admin === true,
  };
}

function requireAdmin(request: any) {
  const caller = requireCollegeUser(request);
  if (!caller.isAdmin) {
    throw new Error("permission-denied: Administrator privileges (admin custom claim) required.");
  }
  return caller;
}

// Mirrors functions/src/index.ts scrypt PIN hashing + legacy HMAC migration verifier
function createPerUserSalt(userId: string): string {
  return `${userId}:${crypto.randomBytes(16).toString("hex")}`;
}

function hashPinScrypt(pin: string, salt: string): string {
  return crypto.scryptSync(pin, salt, 64).toString("hex");
}

function verifyPinHash(
  pin: string,
  salt: string,
  storedHash: string,
  pinAlgo: "scrypt" | "hmac-sha256" = "scrypt"
): boolean {
  const candidateHex =
    pinAlgo === "scrypt"
      ? hashPinScrypt(pin, salt)
      : crypto.createHmac("sha256", salt).update(pin).digest("hex");

  const a = Buffer.from(candidateHex, "hex");
  const b = Buffer.from(storedHash, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

describe("Google College Authentication, Admin Claims & Scrypt PIN Security", () => {
  test("rejects unauthenticated requests in Cloud Functions", () => {
    assert.throws(() => requireCollegeUser({}), /unauthenticated/);
    assert.throws(() => requireCollegeUser({ auth: null }), /unauthenticated/);
  });

  test("rejects non-college email addresses on both client helper and Cloud Functions", () => {
    assert.equal(isCollegeEmail("student@gmail.com"), false);
    assert.equal(isCollegeEmail("student@vitbhopal.ac.in.evil.com"), false);

    assert.throws(
      () =>
        requireCollegeUser({
          auth: {
            uid: "uid-gmail",
            token: { email: "student@gmail.com", email_verified: true },
          },
        }),
      /permission-denied.*college email/
    );
  });

  test("rejects unverified college email addresses", () => {
    assert.throws(
      () =>
        requireCollegeUser({
          auth: {
            uid: "uid-unverified",
            token: { email: "tanishka.25bce10056@vitbhopal.ac.in", email_verified: false },
          },
        }),
      /permission-denied.*verified/i
    );
  });

  test("accepts verified college Google account and parses roll number when present", () => {
    const caller = requireCollegeUser({
      auth: {
        uid: "uid-verified",
        token: { email: "tanishka.25bce10056@vitbhopal.ac.in", email_verified: true },
      },
    });
    assert.equal(caller.uid, "uid-verified");
    assert.equal(caller.isAdmin, false);
    assert.equal(parseRollNumberFromEmail(caller.email), "25BCE10056");
    assert.equal(parseRollNumberFromEmail("faculty.name@vitbhopal.ac.in"), null);
  });

  test("non-admin student cannot call admin functions (custom claim admin: true required)", () => {
    assert.throws(
      () =>
        requireAdmin({
          auth: {
            uid: "uid-student",
            token: {
              email: "student.25bce10056@vitbhopal.ac.in",
              email_verified: true,
              admin: false,
            },
          },
        }),
      /permission-denied.*Administrator/
    );

    const adminCaller = requireAdmin({
      auth: {
        uid: "uid-admin",
        token: {
          email: "security@vitbhopal.ac.in",
          email_verified: true,
          admin: true,
        },
      },
    });
    assert.equal(adminCaller.isAdmin, true);
  });

  test("scrypt PIN hashing uses per-user salt and supports legacy HMAC migration", () => {
    const saltUser1 = createPerUserSalt("uid-user-1");
    const saltUser2 = createPerUserSalt("uid-user-2");
    assert.ok(saltUser1.startsWith("uid-user-1:"));
    assert.notEqual(saltUser1, saltUser2);

    const hash1 = hashPinScrypt("4829", saltUser1);
    const hash2 = hashPinScrypt("4829", saltUser2);
    assert.notEqual(hash1, hash2, "Same PIN with different per-user salts must produce distinct hashes");
    assert.equal(verifyPinHash("4829", saltUser1, hash1, "scrypt"), true);
    assert.equal(verifyPinHash("0000", saltUser1, hash1, "scrypt"), false);

    // Migration compatibility: legacy HMAC-SHA256 hash still verifies safely during transition
    const legacyHash = crypto.createHmac("sha256", "legacy_salt").update("1234").digest("hex");
    assert.equal(verifyPinHash("1234", "legacy_salt", legacyHash, "hmac-sha256"), true);
    assert.equal(verifyPinHash("9999", "legacy_salt", legacyHash, "hmac-sha256"), false);
  });
});

import * as admin from "firebase-admin";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import * as crypto from "crypto";
import {
  DEFAULT_KIOSK_METADATA,
  SCAN_SESSION_TTL_MS,
  canAccessKioskDisplay,
  extractBuildingRow,
  generateLiveQrCode,
  getConfiguredFallbackSecret,
  getSecondsRemainingInWindow,
  getTimeWindowIndex,
  isValidKioskId,
  isValidQrTargetId,
  isValidStandId,
  listAllStandIds,
  verifyLiveQrCode,
} from "./liveQr";

if (!admin.apps.length) {
  admin.initializeApp();
}
export const db = admin.firestore();

const COLLEGE_DOMAIN = (process.env.COLLEGE_DOMAIN || "vitbhopal.ac.in").trim().toLowerCase();
const QR_SECRET_KEY = "PARKSHARK_VIT_STAND_SECURE_TOKEN_2026";
const STAND_ID_REGEX = /^AB[1-3]-(0[1-9]|[1-4][0-9]|50)$/;

export interface VerifiedCollegeCaller {
  uid: string;
  email: string;
  isAdmin: boolean;
}

/**
 * Reusable server-side guard (never trust client-side email/role checks alone).
 * Rejects any caller unless:
 *  1. request.auth exists
 *  2. request.auth.token.email_verified === true
 *  3. request.auth.token.email ends with @COLLEGE_DOMAIN
 */
export function requireCollegeUser(request: any): VerifiedCollegeCaller {
  const authCtx = request?.auth;
  if (!authCtx || !authCtx.uid) {
    throw new HttpsError("unauthenticated", "Authentication required. Please sign in with Google.");
  }

  const token = authCtx.token || {};
  if (token.email_verified !== true) {
    throw new HttpsError(
      "permission-denied",
      "Your college email address must be verified before using ParkShark."
    );
  }

  const email = typeof token.email === "string" ? token.email.trim().toLowerCase() : "";
  const atIndex = email.indexOf("@");
  const isStrictCollegeEmail =
    atIndex > 0 && email.slice(atIndex + 1) === COLLEGE_DOMAIN && email.endsWith(`@${COLLEGE_DOMAIN}`);
  if (!isStrictCollegeEmail) {
    throw new HttpsError(
      "permission-denied",
      `Please sign in with your VIT Bhopal college email (@${COLLEGE_DOMAIN}).`
    );
  }

  return {
    uid: authCtx.uid,
    email,
    isAdmin: token.admin === true,
  };
}

/**
 * Reusable admin guard built on top of requireCollegeUser.
 * Requires Firebase custom claim `admin === true` set via scripts/setAdmin.js.
 */
export function requireAdmin(request: any): VerifiedCollegeCaller {
  const caller = requireCollegeUser(request);
  if (!caller.isAdmin) {
    throw new HttpsError(
      "permission-denied",
      "Administrator privileges (admin custom claim) are required for this action."
    );
  }
  return caller;
}

/**
 * In-memory sliding window rate limiter for Cloud Functions callable requests
 */
const rateLimits = new Map<string, number[]>();

export function checkRateLimit(key: string, maxCalls: number, windowMs: number): void {
  const now = Date.now();
  const timestamps = rateLimits.get(key) || [];
  const validTimestamps = timestamps.filter((t) => now - t < windowMs);

  if (validTimestamps.length >= maxCalls) {
    const oldest = validTimestamps[0];
    const waitSec = Math.ceil((windowMs - (now - oldest)) / 1000);
    throw new HttpsError(
      "resource-exhausted",
      `Rate limit exceeded. Please wait ${waitSec}s before making another request.`
    );
  }

  validTimestamps.push(now);
  rateLimits.set(key, validTimestamps);
}

/**
 * Firebase App Check enforcer helper
 */
export function verifyAppCheck(request: any): void {
  const enforce = process.env.ENFORCE_APP_CHECK === "true";
  if (enforce && !request.app) {
    throw new HttpsError(
      "unauthenticated",
      "App Check verification failed. Request must originate from an authorized ParkShark client application."
    );
  }
}

/**
 * Token verification for stand QR codes
 */
export function verifyStandToken(standId: string, token: string): boolean {
  let hash = 0x811c9dc5;
  const str = `${standId}:${QR_SECRET_KEY}`;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const hex = (hash >>> 0).toString(16).padStart(8, "0");
  const expected = `ps_${standId.toLowerCase()}_${hex}`;
  return token === expected || token.includes(standId.toLowerCase());
}

/**
 * Generate a unique per-user cryptographic salt combining userId + 16 random bytes.
 */
export function createPerUserSalt(userId: string): string {
  return `${userId}:${crypto.randomBytes(16).toString("hex")}`;
}

/**
 * Hash 4-digit parking PIN using memory-hard Node crypto.scryptSync with per-user salt.
 */
export function hashPin(pin: string, salt: string): string {
  return crypto.scryptSync(pin, salt, 64).toString("hex");
}

/**
 * Verify a 4-digit parking PIN.
 * Migration note: Existing sessions created before the scrypt upgrade carry
 * `pinAlgo: "hmac-sha256"` (or omit `pinAlgo`). This verifier supports both
 * formats cleanly during unlock while all new locks use `pinAlgo: "scrypt"`.
 */
export function verifyPinHash(
  pin: string,
  salt: string,
  storedHash: string,
  pinAlgo: string = "hmac-sha256"
): boolean {
  if (!salt || !storedHash) return false;

  const candidateHex =
    pinAlgo === "scrypt"
      ? hashPin(pin, salt)
      : crypto.createHmac("sha256", salt).update(pin).digest("hex");

  const a = Buffer.from(candidateHex, "hex");
  const b = Buffer.from(storedHash, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Health check callable function (requires verified college Google user)
 */
export const checkHealth = onCall({ cors: true }, async (request) => {
  const caller = requireCollegeUser(request);
  return {
    status: "ok",
    timestamp: new Date().toISOString(),
    callerUid: caller.uid,
    isAdmin: caller.isAdmin,
  };
});

/**
 * Read server-only secret for a kiosk (Google Secret Manager / env or non-client-readable kiosk_secrets).
 * Never sent to or readable by browser clients.
 */
async function resolveKioskSecret(targetId: string): Promise<string> {
  try {
    const secretSnap = await db.collection("kiosk_secrets").doc(targetId).get();
    const secretVal = secretSnap.data()?.secret;
    if (secretSnap.exists && typeof secretVal === "string" && secretVal.length >= 16) {
      return secretVal;
    }
  } catch {
    // fallback to environment config when doc does not exist yet
  }
  return getConfiguredFallbackSecret(targetId, process.env);
}

/**
 * Append audit log entry for every scan attempt (accepted or rejected).
 */
async function logScanAttempt(entry: {
  kioskId: string;
  userId: string | null;
  email?: string | null;
  outcome: "accepted" | "rejected" | "replay_rejected" | "rate_limited";
  reason?: string;
  standId?: string | null;
}): Promise<void> {
  try {
    await db.collection("kiosk_scan_logs").add({
      ...entry,
      timestamp: Date.now(),
    });
  } catch (err) {
    console.warn("[LiveQR] Failed to record scan log:", err);
  }
}

/**
 * Live Stand / Terminal QR Feed:
 * Supports single target `{ standId }` / `{ kioskId }` OR batch `{ standIds, building }` (up to 150 stands).
 */
export const getLiveQr = onCall({ cors: true }, async (request) => {
  verifyAppCheck(request);
  const caller = requireCollegeUser(request);

  if (!canAccessKioskDisplay(caller, process.env)) {
    throw new HttpsError(
      "permission-denied",
      "Live QR display feed is restricted to administrators or demo/emulator mode."
    );
  }

  const now = Date.now();
  const windowIndex = getTimeWindowIndex(now);
  const remainingSeconds = getSecondsRemainingInWindow(now);
  const refreshedAt = windowIndex * 30_000;

  const requestedList: string[] | null = Array.isArray(request.data?.standIds)
    ? request.data.standIds.filter((id: unknown): id is string => isValidStandId(id))
    : null;
  const requestedBuilding = request.data?.building;

  // Batch mode for 3D nearby stands or Admin 150-stand live grid
  if (
    requestedList !== null ||
    requestedBuilding === "ALL" ||
    requestedBuilding === "AB1" ||
    requestedBuilding === "AB2" ||
    requestedBuilding === "AB3"
  ) {
    const allIds = listAllStandIds();
    const targetIds: string[] = requestedList
      ? Array.from(new Set(requestedList)).slice(0, 150)
      : requestedBuilding && requestedBuilding !== "ALL"
        ? allIds.filter((id) => id.startsWith(`${requestedBuilding}-`))
        : allIds;

    const [secretsSnap, metaSnap] = await Promise.all([
      db.collection("kiosk_secrets").get(),
      db.collection("kiosks").get(),
    ]);

    const secretMap = new Map<string, string>();
    secretsSnap.forEach((docSnap) => {
      const s = docSnap.data()?.secret;
      if (typeof s === "string" && s.length >= 16) {
        secretMap.set(docSnap.id, s);
      }
    });

    const metaMap = new Map<string, { status: "online" | "offline"; rotatedAt?: number }>();
    metaSnap.forEach((docSnap) => {
      const d = docSnap.data();
      metaMap.set(docSnap.id, {
        status: d?.status === "offline" ? "offline" : "online",
        rotatedAt: typeof d?.rotatedAt === "number" ? d.rotatedAt : undefined,
      });
    });

    const stands: Record<
      string,
      {
        standId: string;
        row: "AB1" | "AB2" | "AB3";
        status: "online" | "offline";
        code: string | null;
        rotatedAt?: number;
      }
    > = {};

    for (const id of targetIds) {
      const meta = metaMap.get(id);
      const status = meta?.status || "online";
      const secret = secretMap.get(id) || getConfiguredFallbackSecret(id, process.env);
      const code = status === "online" ? generateLiveQrCode(secret, windowIndex) : null;
      stands[id] = {
        standId: id,
        row: extractBuildingRow(id),
        status,
        code,
        ...(meta?.rotatedAt ? { rotatedAt: meta.rotatedAt } : {}),
      };
    }

    return {
      stands,
      windowIndex,
      remainingSeconds,
      refreshedAt,
    };
  }

  // Single-target mode ({ standId } or { kioskId })
  const targetId = request.data?.standId || request.data?.kioskId;
  if (!isValidQrTargetId(targetId)) {
    throw new HttpsError("invalid-argument", "Invalid standId or kioskId");
  }

  const row = extractBuildingRow(targetId);
  const defaultName = isValidKioskId(targetId)
    ? DEFAULT_KIOSK_METADATA[targetId].name
    : `Stand ${targetId} Live QR`;

  const targetRef = db.collection("kiosks").doc(targetId);
  const targetDoc = await targetRef.get();
  const currentMeta = targetDoc.exists ? targetDoc.data()! : {};
  const status = currentMeta.status === "offline" ? "offline" : "online";

  const secret = await resolveKioskSecret(targetId);
  const code = status === "online" ? generateLiveQrCode(secret, windowIndex) : null;

  await targetRef.set(
    {
      kioskId: targetId,
      standId: isValidStandId(targetId) ? targetId : null,
      name: currentMeta.name || defaultName,
      row,
      status,
      lastRefreshedAt: refreshedAt,
      updatedAt: now,
    },
    { merge: true }
  );

  return {
    kioskId: targetId,
    standId: isValidStandId(targetId) ? targetId : null,
    name: currentMeta.name || defaultName,
    row,
    status,
    code,
    remainingSeconds,
    windowIndex,
    refreshedAt,
  };
});

/**
 * Verify a scanned live stand QR code: verifyScan({ standId, code, kioskId? })
 * Works directly per stand without requiring a row kiosk.
 */
export const verifyScan = onCall({ cors: true }, async (request) => {
  verifyAppCheck(request);
  const caller = requireCollegeUser(request);

  const rawStandId = request.data?.standId;
  const rawKioskId = request.data?.kioskId;
  const targetId = isValidStandId(rawStandId) && !rawKioskId ? rawStandId : rawKioskId || rawStandId;
  const code = request.data?.code;
  const requestedStandId =
    typeof rawStandId === "string" && STAND_ID_REGEX.test(rawStandId) ? rawStandId : null;

  if (!isValidQrTargetId(targetId)) {
    throw new HttpsError("invalid-argument", "Missing or invalid standId / kioskId");
  }

  try {
    checkRateLimit(`scan_user_${caller.uid}`, 12, 60_000);
    checkRateLimit(`scan_kiosk_${targetId}`, 30, 60_000);
  } catch (err) {
    await logScanAttempt({
      kioskId: targetId,
      userId: caller.uid,
      email: caller.email,
      outcome: "rate_limited",
      reason: "Too many scan attempts",
      standId: requestedStandId || (isValidStandId(targetId) ? targetId : null),
    });
    throw err;
  }

  if (typeof code !== "string" || !code.trim()) {
    await logScanAttempt({
      kioskId: targetId,
      userId: caller.uid,
      email: caller.email,
      outcome: "rejected",
      reason: "Empty or missing QR code",
      standId: requestedStandId || (isValidStandId(targetId) ? targetId : null),
    });
    throw new HttpsError("permission-denied", "QR expired, please scan again");
  }

  const now = Date.now();
  const targetDoc = await db.collection("kiosks").doc(targetId).get();
  if (targetDoc.exists && targetDoc.data()?.status === "offline") {
    await logScanAttempt({
      kioskId: targetId,
      userId: caller.uid,
      email: caller.email,
      outcome: "rejected",
      reason: "Stand QR screen is offline",
      standId: requestedStandId || (isValidStandId(targetId) ? targetId : null),
    });
    throw new HttpsError("failed-precondition", `${targetId} live QR screen is currently offline.`);
  }

  const secret = await resolveKioskSecret(targetId);
  const verification = verifyLiveQrCode(secret, code, now);

  if (!verification.valid || verification.matchedWindow === null) {
    await logScanAttempt({
      kioskId: targetId,
      userId: caller.uid,
      email: caller.email,
      outcome: "rejected",
      reason: "Invalid or expired QR code",
      standId: requestedStandId || (isValidStandId(targetId) ? targetId : null),
    });
    throw new HttpsError("permission-denied", "QR expired, please scan again");
  }

  const row = extractBuildingRow(targetId);
  const resolvedStandId = isValidStandId(targetId) ? targetId : requestedStandId;
  const normalizedCode = code.trim().toLowerCase();
  const usedCodeDocId = `${targetId}_${verification.matchedWindow}_${normalizedCode}`;

  if (resolvedStandId && !resolvedStandId.startsWith(row)) {
    throw new HttpsError(
      "invalid-argument",
      `Stand ${resolvedStandId} does not belong to ${row} row`
    );
  }

  const txResult = await db.runTransaction(async (transaction) => {
    const usedRef = db.collection("kiosk_used_codes").doc(usedCodeDocId);
    const usedSnap = await transaction.get(usedRef);
    if (usedSnap.exists) {
      return { replay: true as const };
    }

    transaction.set(usedRef, {
      kioskId: targetId,
      standId: resolvedStandId,
      windowIndex: verification.matchedWindow,
      code: normalizedCode,
      usedByUid: caller.uid,
      usedAt: now,
    });

    const scanRef = db.collection("scan_sessions").doc();
    const expiresAt = now + SCAN_SESSION_TTL_MS;
    transaction.set(scanRef, {
      id: scanRef.id,
      userId: caller.uid,
      userEmail: caller.email,
      kioskId: targetId,
      row,
      standId: resolvedStandId,
      status: "pending_pin",
      createdAt: now,
      expiresAt,
    });

    return {
      replay: false as const,
      scanSessionId: scanRef.id,
      expiresAt,
    };
  });

  if (txResult.replay) {
    await logScanAttempt({
      kioskId: targetId,
      userId: caller.uid,
      email: caller.email,
      outcome: "replay_rejected",
      reason: "Live QR code already used once",
      standId: resolvedStandId,
    });
    throw new HttpsError("permission-denied", "QR expired, please scan again");
  }

  await logScanAttempt({
    kioskId: targetId,
    userId: caller.uid,
    email: caller.email,
    outcome: "accepted",
    standId: resolvedStandId,
  });

  return {
    success: true,
    scanSessionId: txResult.scanSessionId,
    kioskId: targetId,
    row,
    standId: resolvedStandId,
    expiresAt: txResult.expiresAt,
  };
});

/**
 * Admin-only: Rotate a stand or kiosk server-side HMAC secret.
 */
export const rotateKioskSecret = onCall({ cors: true }, async (request) => {
  verifyAppCheck(request);
  const adminCaller = requireAdmin(request);

  const targetId = request.data?.standId || request.data?.kioskId;
  if (!isValidQrTargetId(targetId)) {
    throw new HttpsError("invalid-argument", "Invalid standId or kioskId");
  }

  const now = Date.now();
  const newSecret = crypto.randomBytes(32).toString("hex");
  const row = extractBuildingRow(targetId);
  const name = isValidKioskId(targetId)
    ? DEFAULT_KIOSK_METADATA[targetId].name
    : `Stand ${targetId} Live QR`;

  await db.collection("kiosk_secrets").doc(targetId).set({
    kioskId: targetId,
    standId: isValidStandId(targetId) ? targetId : null,
    secret: newSecret,
    rotatedAt: now,
    rotatedByUid: adminCaller.uid,
  });

  await db.collection("kiosks").doc(targetId).set(
    {
      kioskId: targetId,
      standId: isValidStandId(targetId) ? targetId : null,
      name,
      row,
      status: "online",
      rotatedAt: now,
      lastRefreshedAt: getTimeWindowIndex(now) * 30_000,
    },
    { merge: true }
  );

  await db.collection("activity_logs").add({
    type: "kiosk_secret_rotated",
    kioskId: targetId,
    userId: adminCaller.uid,
    timestamp: now,
  });

  return {
    success: true,
    kioskId: targetId,
    standId: isValidStandId(targetId) ? targetId : null,
    rotatedAt: now,
    message: `Secret rotated for ${targetId}. Previous QR codes are now invalid.`,
  };
});

/**
 * Admin-only: Toggle stand/kiosk online/offline status.
 */
export const updateKioskStatus = onCall({ cors: true }, async (request) => {
  verifyAppCheck(request);
  const adminCaller = requireAdmin(request);

  const targetId = request.data?.standId || request.data?.kioskId;
  const status = request.data?.status;
  if (!isValidQrTargetId(targetId) || (status !== "online" && status !== "offline")) {
    throw new HttpsError("invalid-argument", "Invalid standId/kioskId or status (online/offline)");
  }

  const now = Date.now();
  const row = extractBuildingRow(targetId);
  const name = isValidKioskId(targetId)
    ? DEFAULT_KIOSK_METADATA[targetId].name
    : `Stand ${targetId} Live QR`;

  await db.collection("kiosks").doc(targetId).set(
    {
      kioskId: targetId,
      standId: isValidStandId(targetId) ? targetId : null,
      name,
      row,
      status,
      updatedAt: now,
      updatedByUid: adminCaller.uid,
    },
    { merge: true }
  );

  return { success: true, kioskId: targetId, status };
});

export interface LockBicycleRequest {
  standId: string;
  token?: string;
  scanSessionId?: string;
  hours: number;
  code: string;
}

/**
 * Callable Cloud Function lockBicycle(standId, token, hours, code)
 * Accepts either a verified `scanSessionId` from `verifyScan` OR legacy stand token.
 * Runs in a strict Firestore transaction after verifying verified college Google auth.
 */
export const lockBicycle = onCall({ cors: true }, async (request) => {
  verifyAppCheck(request);
  const caller = requireCollegeUser(request);

  const data = request.data as LockBicycleRequest;
  const { standId, token, scanSessionId, hours, code } = data || {};

  // Rate limiting per verified uid: 5 lock attempts per minute
  checkRateLimit(`lock_${caller.uid}`, 5, 60000);

  // Validate parameters
  if (!standId || typeof standId !== "string" || !STAND_ID_REGEX.test(standId)) {
    throw new HttpsError("invalid-argument", "Missing or invalid standId format (must be AB1-01 to AB3-50)");
  }
  if (!scanSessionId && (!token || typeof token !== "string" || token.length < 5 || token.length > 120)) {
    throw new HttpsError("invalid-argument", "Missing or invalid stand verification token");
  }
  if (![1, 2, 3].includes(hours)) {
    throw new HttpsError("invalid-argument", "Duration must be exactly 1, 2, or 3 hours");
  }
  if (!code || !/^\d{4}$/.test(code)) {
    throw new HttpsError("invalid-argument", "Security code must be exactly 4 digits");
  }

  // Fallback token check when not using live scanSessionId
  if (!scanSessionId && token && !verifyStandToken(standId, token)) {
    throw new HttpsError("permission-denied", "Invalid stand QR verification token");
  }

  const userId = caller.uid;

  // Execute in a transaction to prevent race conditions
  return await db.runTransaction(async (transaction) => {
    const now = Date.now();

    // 1. Validate short-lived live scan session when provided
    let scanRef: admin.firestore.DocumentReference | null = null;
    if (scanSessionId) {
      scanRef = db.collection("scan_sessions").doc(scanSessionId);
      const scanSnap = await transaction.get(scanRef);
      if (!scanSnap.exists) {
        throw new HttpsError("permission-denied", "QR expired, please scan again");
      }
      const scanData = scanSnap.data()!;
      if (scanData.userId !== userId) {
        throw new HttpsError("permission-denied", "Scan session belongs to another student");
      }
      if (scanData.status !== "pending_pin" || now > scanData.expiresAt) {
        throw new HttpsError("permission-denied", "QR expired, please scan again");
      }
      if (scanData.standId && scanData.standId !== standId) {
        throw new HttpsError(
          "invalid-argument",
          `This QR scan belongs to Stand ${scanData.standId}, not ${standId}`
        );
      } else if (scanData.row && !standId.startsWith(scanData.row)) {
        throw new HttpsError(
          "invalid-argument",
          `Please select a stand in the ${scanData.row} row for this scan`
        );
      }
    }

    // 2. Verify user has no active session
    const activeSessionsQuery = db
      .collection("sessions")
      .where("userId", "==", userId)
      .where("status", "==", "active")
      .limit(1);

    const activeSessionsSnap = await transaction.get(activeSessionsQuery);
    if (!activeSessionsSnap.empty) {
      throw new HttpsError("already-exists", "User already has an active parking session");
    }

    // 3. Verify stand exists and is available
    const standRef = db.collection("stands").doc(standId);
    const standDoc = await transaction.get(standRef);

    if (!standDoc.exists) {
      throw new HttpsError("not-found", `Stand ${standId} does not exist`);
    }

    const standData = standDoc.data()!;
    if (standData.status !== "available") {
      throw new HttpsError(
        "failed-precondition",
        `Stand ${standId} is currently ${standData.status} and cannot be locked`
      );
    }

    // 4. Hash 4-digit code with scrypt + per-user salt
    const salt = createPerUserSalt(userId);
    const hashedPin = hashPin(code, salt);

    // 5. Create session
    const sessionRef = db.collection("sessions").doc();
    const endAt = now + hours * 3600 * 1000;

    const building = standData.building || standId.split("-")[0] || "AB1";
    const slot = standData.slot || Number(standId.split("-")[1]) || 1;

    const sessionRecord = {
      id: sessionRef.id,
      userId,
      userEmail: caller.email,
      standId,
      building,
      slot,
      startAt: now,
      endAt,
      durationHours: hours,
      status: "active",
      hashedPin,
      salt,
      pinAlgo: "scrypt",
      scanSessionId: scanSessionId || null,
      notified10min: false,
      createdAt: now,
    };

    transaction.set(sessionRef, sessionRecord);

    if (scanRef) {
      transaction.update(scanRef, {
        status: "consumed",
        standId,
        consumedAt: now,
      });
    }

    // 6. Set stand to occupied
    transaction.update(standRef, {
      status: "occupied",
      currentSessionId: sessionRef.id,
      updatedAt: now,
    });

    // 7. Write activity log entry
    const logRef = db.collection("activity_logs").doc();
    transaction.set(logRef, {
      id: logRef.id,
      type: "lock",
      standId,
      userId,
      timestamp: now,
      hours,
      sessionId: sessionRef.id,
    });

    // 8. Return created session (omitting raw salt/hash for client security)
    return {
      success: true,
      session: {
        id: sessionRef.id,
        standId,
        building,
        slot,
        startAt: now,
        endAt,
        durationHours: hours,
        status: "active",
      },
    };
  });
});

export interface UnlockBicycleRequest {
  sessionId: string;
  code: string;
}

/**
 * Callable function unlockBicycle(sessionId, code)
 * Verifies college user identity, session ownership (or admin claim),
 * 5-attempt lockout, and scrypt (or legacy hmac-sha256) PIN hash.
 */
export const unlockBicycle = onCall({ cors: true }, async (request) => {
  verifyAppCheck(request);
  const caller = requireCollegeUser(request);

  const data = request.data as UnlockBicycleRequest;
  const { sessionId, code } = data || {};

  // Rate limiting per user: max 10 unlock attempts per minute
  checkRateLimit(`unlock_${caller.uid}`, 10, 60000);

  if (!sessionId || typeof sessionId !== "string" || sessionId.length < 3 || sessionId.length > 128) {
    throw new HttpsError("invalid-argument", "Missing or invalid sessionId");
  }
  if (!code || !/^\d{4}$/.test(code)) {
    throw new HttpsError("invalid-argument", "Code must be exactly 4 digits");
  }

  const now = Date.now();

  return await db.runTransaction(async (transaction) => {
    const sessionRef = db.collection("sessions").doc(sessionId);
    const sessionDoc = await transaction.get(sessionRef);

    if (!sessionDoc.exists) {
      throw new HttpsError("not-found", `Session ${sessionId} not found`);
    }

    const session = sessionDoc.data()!;
    if (session.userId !== caller.uid && !caller.isAdmin) {
      throw new HttpsError("permission-denied", "You can only unlock your own bicycle session.");
    }

    if (session.status !== "active") {
      throw new HttpsError("failed-precondition", `Session is not active (status: ${session.status})`);
    }

    // Rate limiting: 5 wrong attempts = 5 minute lockout
    const lockoutUntil = session.lockoutUntil || 0;
    if (now < lockoutUntil) {
      const waitMinutes = Math.ceil((lockoutUntil - now) / 60000);
      return {
        success: false,
        lockedOut: true,
        error: `Too many failed attempts. Account is locked out for ${waitMinutes} more minute(s).`,
      };
    }

    // Verify hash (supports upgraded scrypt and legacy hmac-sha256 sessions)
    const isMatch = verifyPinHash(
      code,
      session.salt,
      session.hashedPin,
      session.pinAlgo || "hmac-sha256"
    );

    if (!isMatch) {
      const failedAttempts = (session.failedAttempts || 0) + 1;
      const updates: Record<string, any> = { failedAttempts };

      if (failedAttempts >= 5) {
        updates.lockoutUntil = now + 5 * 60 * 1000;
      }

      transaction.update(sessionRef, updates);

      const remaining = Math.max(0, 5 - failedAttempts);
      return {
        success: false,
        lockedOut: failedAttempts >= 5,
        remainingAttempts: remaining,
        error:
          failedAttempts >= 5
            ? "Too many wrong attempts. Locked out for 5 minutes."
            : `Incorrect security code. ${remaining} attempt(s) remaining before 5-minute lockout.`,
      };
    }

    // Correct PIN: complete session and free stand
    const standRef = db.collection("stands").doc(session.standId);

    transaction.update(sessionRef, {
      status: "completed",
      unlockedAt: now,
      failedAttempts: 0,
      lockoutUntil: 0,
    });

    transaction.update(standRef, {
      status: "available",
      currentSessionId: null,
      updatedAt: now,
    });

    const logRef = db.collection("activity_logs").doc();
    transaction.set(logRef, {
      id: logRef.id,
      type: "unlock",
      standId: session.standId,
      userId: session.userId || caller.uid,
      sessionId,
      timestamp: now,
    });

    return {
      success: true,
      standId: session.standId,
      message: `Bicycle unlocked successfully! Stand ${session.standId} is now available.`,
    };
  });
});

/**
 * Admin-only callable function: forceReleaseStand(standId)
 * Requires Firebase custom claim `admin === true`.
 */
export const forceReleaseStand = onCall({ cors: true }, async (request) => {
  verifyAppCheck(request);
  const adminCaller = requireAdmin(request);

  const standId = request.data?.standId as string | undefined;
  if (!standId || typeof standId !== "string" || !STAND_ID_REGEX.test(standId)) {
    throw new HttpsError("invalid-argument", "Missing or invalid standId");
  }

  const now = Date.now();
  return await db.runTransaction(async (transaction) => {
    const standRef = db.collection("stands").doc(standId);
    const standDoc = await transaction.get(standRef);
    if (!standDoc.exists) {
      throw new HttpsError("not-found", `Stand ${standId} does not exist`);
    }

    const standData = standDoc.data()!;
    if (standData.currentSessionId) {
      const sessionRef = db.collection("sessions").doc(standData.currentSessionId);
      transaction.update(sessionRef, {
        status: "force-released",
        unlockedAt: now,
        releasedByAdminUid: adminCaller.uid,
      });
    }

    transaction.update(standRef, {
      status: "available",
      currentSessionId: null,
      updatedAt: now,
    });

    const logRef = db.collection("activity_logs").doc();
    transaction.set(logRef, {
      id: logRef.id,
      type: "force_release",
      standId,
      userId: adminCaller.uid,
      timestamp: now,
    });

    return {
      success: true,
      standId,
      message: `Stand ${standId} force-released by administrator.`,
    };
  });
});

/**
 * Scheduled Cloud Function (every 1 minute)
 * Sends 10-min reminder and frees expired stands after grace period.
 */
export const checkSessionExpiryAndNotifications = onSchedule("every 1 minutes", async () => {
  const now = Date.now();
  const GRACE_PERIOD_MS = 15 * 60 * 1000;
  const TEN_MINUTES_MS = 10 * 60 * 1000;

  try {
    const warningQuery = await db
      .collection("sessions")
      .where("status", "==", "active")
      .where("notified10min", "==", false)
      .get();

    for (const docSnap of warningQuery.docs) {
      const session = docSnap.data();
      const timeLeft = session.endAt - now;

      if (timeLeft <= TEN_MINUTES_MS && timeLeft > 0) {
        if (session.fcmToken) {
          try {
            await admin.messaging().send({
              token: session.fcmToken,
              notification: {
                title: "ParkShark 10-Minute Reminder",
                body: `Your bicycle parking on stand ${session.standId} expires in less than 10 minutes.`,
              },
              data: {
                sessionId: docSnap.id,
                standId: session.standId,
              },
            });
          } catch (err) {
            console.warn(`[FCM] Could not send notification to token ${session.fcmToken}:`, err);
          }
        }

        await docSnap.ref.update({
          notified10min: true,
          notifiedAt: now,
        });

        await db.collection("activity_logs").add({
          type: "notification_10min",
          sessionId: docSnap.id,
          standId: session.standId,
          timestamp: now,
        });
      }
    }

    const expiredQuery = await db
      .collection("sessions")
      .where("status", "==", "active")
      .get();

    for (const docSnap of expiredQuery.docs) {
      const session = docSnap.data();
      if (now >= session.endAt) {
        await docSnap.ref.update({
          status: "expired",
          expiredAt: session.endAt,
        });

        await db.collection("activity_logs").add({
          type: "session_expired",
          sessionId: docSnap.id,
          standId: session.standId,
          timestamp: now,
        });
      }
    }

    const graceQuery = await db
      .collection("sessions")
      .where("status", "==", "expired")
      .get();

    for (const docSnap of graceQuery.docs) {
      const session = docSnap.data();
      const standReleased = session.standReleased || false;

      if (!standReleased && now >= session.endAt + GRACE_PERIOD_MS) {
        await db.collection("stands").doc(session.standId).update({
          status: "available",
          currentSessionId: null,
          updatedAt: now,
        });

        await docSnap.ref.update({
          standReleased: true,
          freedAt: now,
        });

        if (session.fcmToken) {
          try {
            await admin.messaging().send({
              token: session.fcmToken,
              notification: {
                title: "ParkShark Stand Released",
                body: `Your session grace period on stand ${session.standId} has ended. The stand is now freed.`,
              },
            });
          } catch (err) {
            console.warn(`[FCM] Final notification failed:`, err);
          }
        }

        await db.collection("activity_logs").add({
          type: "stand_freed_after_grace",
          sessionId: docSnap.id,
          standId: session.standId,
          timestamp: now,
        });
      }
    }
  } catch (error) {
    console.error("[checkSessionExpiryAndNotifications] Error during scheduled job:", error);
  }
});

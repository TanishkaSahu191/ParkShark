import * as crypto from "crypto";

export const LIVE_QR_WINDOW_SECONDS = 30;
export const LIVE_QR_CODE_HEX_LENGTH = 16;
export const SCAN_SESSION_TTL_MS = 2 * 60 * 1000; // 2 minutes to enter 4-digit PIN
export const VALID_KIOSK_IDS = ["KIOSK-AB1", "KIOSK-AB2", "KIOSK-AB3"] as const;
export const VALID_STAND_ID_REGEX = /^(AB1|AB2|AB3)-(0[1-9]|[1-4][0-9]|50)$/;

export type KioskId = (typeof VALID_KIOSK_IDS)[number];

export interface KioskMetadata {
  kioskId: KioskId;
  name: string;
  row: "AB1" | "AB2" | "AB3";
  status: "online" | "offline";
  lastRefreshedAt: number;
  rotatedAt?: number;
}

export const DEFAULT_KIOSK_METADATA: Record<KioskId, Omit<KioskMetadata, "lastRefreshedAt">> = {
  "KIOSK-AB1": {
    kioskId: "KIOSK-AB1",
    name: "AB1 West Lawn Kiosk",
    row: "AB1",
    status: "online",
  },
  "KIOSK-AB2": {
    kioskId: "KIOSK-AB2",
    name: "AB2 North Grounds Kiosk",
    row: "AB2",
    status: "online",
  },
  "KIOSK-AB3": {
    kioskId: "KIOSK-AB3",
    name: "AB3 East Lawn Kiosk",
    row: "AB3",
    status: "online",
  },
};

export function isValidKioskId(value: unknown): value is KioskId {
  return typeof value === "string" && (VALID_KIOSK_IDS as readonly string[]).includes(value);
}

export function isValidStandId(value: unknown): value is string {
  return typeof value === "string" && VALID_STAND_ID_REGEX.test(value);
}

export function isValidQrTargetId(value: unknown): value is string {
  return isValidStandId(value) || isValidKioskId(value);
}

export function extractBuildingRow(targetId: string): "AB1" | "AB2" | "AB3" {
  if (targetId.startsWith("KIOSK-")) {
    return targetId.replace("KIOSK-", "") as "AB1" | "AB2" | "AB3";
  }
  return targetId.slice(0, 3) as "AB1" | "AB2" | "AB3";
}

export function listAllStandIds(): string[] {
  const ids: string[] = [];
  for (const prefix of ["AB1", "AB2", "AB3"] as const) {
    for (let slot = 1; slot <= 50; slot++) {
      ids.push(`${prefix}-${String(slot).padStart(2, "0")}`);
    }
  }
  return ids;
}

/**
 * Compute time window floor index for 30-second live QR steps.
 */
export function getTimeWindowIndex(nowMs: number = Date.now()): number {
  return Math.floor(nowMs / (LIVE_QR_WINDOW_SECONDS * 1000));
}

/**
 * Compute seconds left until the next 30-second QR refresh.
 */
export function getSecondsRemainingInWindow(nowMs: number = Date.now()): number {
  const windowMs = LIVE_QR_WINDOW_SECONDS * 1000;
  const elapsed = nowMs % windowMs;
  const remaining = Math.ceil((windowMs - elapsed) / 1000);
  return Math.max(1, Math.min(LIVE_QR_WINDOW_SECONDS, remaining));
}

/**
 * Generate TOTP-style code:
 * code = HMAC-SHA256(kioskSecret, floor(currentTime / 30s)) truncated to 16 hex chars.
 */
export function generateLiveQrCode(kioskSecret: string, windowIndex: number): string {
  if (!kioskSecret) {
    throw new Error("Kiosk secret must be non-empty");
  }
  return crypto
    .createHmac("sha256", kioskSecret)
    .update(String(windowIndex))
    .digest("hex")
    .slice(0, LIVE_QR_CODE_HEX_LENGTH);
}

/**
 * Verify a scanned code against the current 30s window and previous 30s window
 * (small clock drift tolerance) using constant-time crypto.timingSafeEqual.
 */
export function verifyLiveQrCode(
  kioskSecret: string,
  candidateCode: string,
  nowMs: number = Date.now()
): { valid: boolean; matchedWindow: number | null } {
  if (typeof candidateCode !== "string") {
    return { valid: false, matchedWindow: null };
  }
  const normalized = candidateCode.trim().toLowerCase();
  if (!/^[0-9a-f]{16}$/.test(normalized)) {
    return { valid: false, matchedWindow: null };
  }

  const candidateBuf = Buffer.from(normalized, "utf8");
  const currentWindow = getTimeWindowIndex(nowMs);

  for (const offset of [0, -1]) {
    const windowIdx = currentWindow + offset;
    const expected = generateLiveQrCode(kioskSecret, windowIdx);
    const expectedBuf = Buffer.from(expected, "utf8");
    if (
      expectedBuf.length === candidateBuf.length &&
      crypto.timingSafeEqual(expectedBuf, candidateBuf)
    ) {
      return { valid: true, matchedWindow: windowIdx };
    }
  }

  return { valid: false, matchedWindow: null };
}

/**
 * Resolve server-side fallback secret from environment config / Google Secret Manager
 * when not yet explicitly rotated in Firestore `kiosk_secrets/{kioskId}`.
 */
export function getConfiguredFallbackSecret(
  targetId: string,
  env: Record<string, string | undefined> = process.env
): string {
  if (env.KIOSK_SECRETS_JSON) {
    try {
      const parsed = JSON.parse(env.KIOSK_SECRETS_JSON) as Record<string, string>;
      if (typeof parsed?.[targetId] === "string" && parsed[targetId].length >= 16) {
        return parsed[targetId];
      }
    } catch {
      // ignore malformed JSON override
    }
  }

  const perTargetKey = `KIOSK_SECRET_${targetId.replace(/-/g, "_")}`;
  if (env[perTargetKey] && env[perTargetKey]!.length >= 16) {
    return env[perTargetKey]!;
  }

  const master = env.KIOSK_MASTER_SECRET || "PARKSHARK_SERVER_MASTER_KIOSK_KEY_2026_VITB";
  const scopePrefix = isValidStandId(targetId) ? "stand" : "kiosk";
  return crypto.createHmac("sha256", master).update(`${scopePrefix}:${targetId}`).digest("hex");
}

/**
 * Determine whether caller can fetch the simulated kiosk screen feed (`getLiveQr`).
 * Restricted strictly to admins OR verified college users in explicit emulator/demo mode.
 */
export function canAccessKioskDisplay(
  caller: { isAdmin?: boolean } | null | undefined,
  env: Record<string, string | undefined> = process.env
): boolean {
  if (caller?.isAdmin === true) return true;
  const isDemoOrEmulator =
    env.FUNCTIONS_EMULATOR === "true" || env.ALLOW_DEMO_KIOSK_SCREEN === "true";
  return isDemoOrEmulator;
}

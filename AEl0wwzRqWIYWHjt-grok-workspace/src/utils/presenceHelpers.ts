const REMOTE_SHIRT_PALETTE = [
  "#3b556e",
  "#475569",
  "#3f5e5a",
  "#524d73",
  "#4e5d6c",
  "#365363",
];

/**
 * Extract only the student's first name for public 3D display.
 * Never exposes full name, roll number, email address, or phone number.
 */
export function extractFirstName(fullName?: string | null): string {
  if (!fullName || typeof fullName !== "string") return "Student";
  const withoutEmail = fullName.split("@")[0]?.trim() || "";
  const cleaned = withoutEmail
    .replace(/\b\d{2}[A-Za-z]{3}\d{3,6}\b/g, "")
    .replace(/[^A-Za-z\s'-]/g, " ")
    .trim();
  const firstToken = cleaned.split(/\s+/)[0] || "";
  if (!firstToken) return "Student";
  const capped = firstToken.slice(0, 20);
  return capped.charAt(0).toUpperCase() + capped.slice(1);
}

/**
 * Wrap any yaw angle safely into [-PI, PI].
 */
export function normalizeRotation(radians: number): number {
  if (!Number.isFinite(radians)) return 0;
  return Math.atan2(Math.sin(radians), Math.cos(radians));
}

/**
 * Clamp coordinates inside campus world boundaries.
 */
export function clampCampusCoords(
  x: number,
  y: number,
  z: number
): { x: number; y: number; z: number } {
  const safeX = Number.isFinite(x) ? Math.max(-100, Math.min(100, Math.round(x * 100) / 100)) : 0;
  const safeY = Number.isFinite(y) ? Math.max(-1, Math.min(25, Math.round(y * 100) / 100)) : 0;
  const safeZ = Number.isFinite(z) ? Math.max(-100, Math.min(100, Math.round(z * 100) / 100)) : 82;
  return { x: safeX, y: safeY, z: safeZ };
}

/**
 * Deterministic muted coat/shirt hex color derived from uid.
 */
export function pickAvatarColor(uid: string): string {
  let hash = 0;
  for (let i = 0; i < uid.length; i++) {
    hash = (hash * 31 + uid.charCodeAt(i)) | 0;
  }
  return REMOTE_SHIRT_PALETTE[Math.abs(hash) % REMOTE_SHIRT_PALETTE.length];
}

export interface PresencePose {
  x: number;
  y: number;
  z: number;
  rotation: number;
  animState: "idle" | "walking";
}

/**
 * Determine if two poses differ enough to justify sending a presence write.
 */
export function hasPresenceChanged(
  prev: PresencePose | null,
  next: PresencePose
): boolean {
  if (!prev) return true;
  if (prev.animState !== next.animState) return true;
  if (Math.abs(prev.x - next.x) > 0.02) return true;
  if (Math.abs(prev.y - next.y) > 0.02) return true;
  if (Math.abs(prev.z - next.z) > 0.02) return true;
  const rotDiff = Math.abs(
    Math.atan2(Math.sin(prev.rotation - next.rotation), Math.cos(prev.rotation - next.rotation))
  );
  return rotDiff > 0.03;
}

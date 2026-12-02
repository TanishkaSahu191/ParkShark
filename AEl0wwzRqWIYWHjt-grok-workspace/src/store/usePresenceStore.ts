import { create } from "zustand";

export interface PresenceEntry {
  uid: string;
  x: number;
  y: number;
  z: number;
  rotation: number;
  animState: "idle" | "walking";
  displayName: string;
  avatarColor: string;
  lastSeen: number;
}

export const PRESENCE_STALE_MS = 20_000;
export const PRESENCE_MAX_DISTANCE = 60;
export const PRESENCE_MAX_RENDERED = 50;

const SHARE_PREF_KEY = "parkshark_share_presence";

function loadSharePreference(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = localStorage.getItem(SHARE_PREF_KEY);
    if (raw === "false") return false;
  } catch {
    // ignore storage failures
  }
  return true;
}

/**
 * Return only real, active presence entries whose lastSeen is within the 20s window.
 */
export function filterActivePresence(
  peers: Record<string, PresenceEntry>,
  nowMs: number = Date.now()
): PresenceEntry[] {
  const active: PresenceEntry[] = [];
  for (const [uid, entry] of Object.entries(peers)) {
    if (!entry || typeof entry.lastSeen !== "number") continue;
    if (nowMs - entry.lastSeen > PRESENCE_STALE_MS) continue;
    active.push({ ...entry, uid: entry.uid || uid });
  }
  return active;
}

/**
 * Exact count of online students based strictly on real, non-stale presence records.
 */
export function countOnlineUsers(
  peers: Record<string, PresenceEntry>,
  nowMs: number = Date.now()
): number {
  return filterActivePresence(peers, nowMs).length;
}

/**
 * Pick nearest active remote peers within 60m of the camera/player, capped at 50.
 * Never includes the local student (`myUid`).
 */
export function selectVisibleRemotePeers(
  peers: Record<string, PresenceEntry>,
  myUid: string | null | undefined,
  camX: number,
  camZ: number,
  nowMs: number = Date.now(),
  maxDistance: number = PRESENCE_MAX_DISTANCE,
  maxRendered: number = PRESENCE_MAX_RENDERED
): PresenceEntry[] {
  const candidates: Array<{ entry: PresenceEntry; distSq: number }> = [];
  const maxDistSq = maxDistance * maxDistance;

  for (const entry of filterActivePresence(peers, nowMs)) {
    if (myUid && entry.uid === myUid) continue;
    const dx = entry.x - camX;
    const dz = entry.z - camZ;
    const distSq = dx * dx + dz * dz;
    if (distSq <= maxDistSq) {
      candidates.push({ entry, distSq });
    }
  }

  candidates.sort((a, b) => a.distSq - b.distSq);
  return candidates.slice(0, maxRendered).map((c) => c.entry);
}

interface PresenceState {
  peers: Record<string, PresenceEntry>;
  sharePresence: boolean;
  setPeers: (peers: Record<string, PresenceEntry>) => void;
  setSharePresence: (share: boolean) => void;
  clearPeers: () => void;
}

export const usePresenceStore = create<PresenceState>((set) => ({
  peers: {},
  sharePresence: loadSharePreference(),

  setPeers: (peers) => set({ peers }),

  setSharePresence: (sharePresence) => {
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(SHARE_PREF_KEY, String(sharePresence));
      } catch {
        // ignore storage failures
      }
    }
    set({ sharePresence });
  },

  clearPeers: () => set({ peers: {} }),
}));

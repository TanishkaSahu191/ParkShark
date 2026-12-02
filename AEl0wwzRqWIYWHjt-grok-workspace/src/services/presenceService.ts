import {
  ref,
  set,
  remove,
  onValue,
  onDisconnect,
  serverTimestamp,
  type Database,
  type Unsubscribe,
} from "firebase/database";
import { rtdb } from "./firebase";
import type { PresenceEntry } from "@/store/usePresenceStore";
import {
  clampCampusCoords,
  extractFirstName,
  hasPresenceChanged,
  normalizeRotation,
  pickAvatarColor,
  type PresencePose,
} from "@/utils/presenceHelpers";

export {
  clampCampusCoords,
  extractFirstName,
  hasPresenceChanged,
  normalizeRotation,
  pickAvatarColor,
  type PresencePose,
};

export const PRESENCE_PATH = "presence";
export const PRESENCE_UPDATE_INTERVAL_MS = 250;

const disconnectRegisteredForUid = new Set<string>();

/**
 * Write / update the current student's live presence entry under /presence/{uid}
 * and ensure onDisconnect().remove() is armed on the connection.
 */
export async function writeLocalPresence(
  uid: string,
  firstName: string,
  pose: PresencePose,
  database: Database = rtdb
): Promise<void> {
  if (!uid) return;
  const userRef = ref(database, `${PRESENCE_PATH}/${uid}`);

  if (!disconnectRegisteredForUid.has(uid)) {
    disconnectRegisteredForUid.add(uid);
    try {
      await onDisconnect(userRef).remove();
    } catch (err) {
      disconnectRegisteredForUid.delete(uid);
      console.warn("[Presence] Failed to arm onDisconnect handler:", err);
    }
  }

  const coords = clampCampusCoords(pose.x, pose.y, pose.z);
  const rotation = Math.round(normalizeRotation(pose.rotation) * 1000) / 1000;

  await set(userRef, {
    x: coords.x,
    y: coords.y,
    z: coords.z,
    rotation,
    animState: pose.animState,
    displayName: extractFirstName(firstName),
    avatarColor: pickAvatarColor(uid),
    lastSeen: serverTimestamp(),
  });
}

/**
 * Remove the student's live presence entry (used on logout, privacy toggle OFF, or unmount).
 */
export async function removeLocalPresence(
  uid: string,
  database: Database = rtdb
): Promise<void> {
  if (!uid) return;
  disconnectRegisteredForUid.delete(uid);
  try {
    const userRef = ref(database, `${PRESENCE_PATH}/${uid}`);
    await remove(userRef);
  } catch (err) {
    console.warn("[Presence] Failed to remove presence entry:", err);
  }
}

/**
 * Subscribe to real online presence entries under /presence.
 */
export function subscribeToPresence(
  onEntries: (entries: Record<string, PresenceEntry>) => void,
  database: Database = rtdb
): Unsubscribe {
  const presenceRef = ref(database, PRESENCE_PATH);
  return onValue(
    presenceRef,
    (snapshot) => {
      const val = snapshot.val();
      if (!val || typeof val !== "object") {
        onEntries({});
        return;
      }
      const next: Record<string, PresenceEntry> = {};
      for (const [uid, raw] of Object.entries(val as Record<string, any>)) {
        if (!raw || typeof raw !== "object") continue;
        if (typeof raw.x !== "number" || typeof raw.z !== "number" || typeof raw.lastSeen !== "number") {
          continue;
        }
        next[uid] = {
          uid,
          x: raw.x,
          y: typeof raw.y === "number" ? raw.y : 0,
          z: raw.z,
          rotation: typeof raw.rotation === "number" ? raw.rotation : 0,
          animState: raw.animState === "walking" ? "walking" : "idle",
          displayName: extractFirstName(raw.displayName),
          avatarColor:
            typeof raw.avatarColor === "string" ? raw.avatarColor : pickAvatarColor(uid),
          lastSeen: raw.lastSeen,
        };
      }
      onEntries(next);
    },
    (err) => {
      console.warn("[Presence] RTDB subscription error:", err);
      onEntries({});
    }
  );
}

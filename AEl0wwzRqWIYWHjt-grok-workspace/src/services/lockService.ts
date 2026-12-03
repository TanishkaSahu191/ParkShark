import { httpsCallable } from "firebase/functions";
import { functions, db } from "./firebase";
import { useBikesStore } from "@/store/useBikesStore";
import { useSessionStore, type ParkingSession } from "@/store/useSessionStore";
import { generateStandToken } from "@/utils/qr";
import { doc, runTransaction } from "firebase/firestore";

export interface LockBicycleResult {
  success: boolean;
  session?: ParkingSession;
  error?: string;
}

export interface UnlockBicycleResult {
  success: boolean;
  message?: string;
  error?: string;
  lockedOut?: boolean;
}

/**
 * Invokes the callable Cloud Function unlockBicycle.
 * Limits to 5 wrong attempts before a 5-minute lockout.
 * Verifies code, marks session completed, frees the stand, and logs activity.
 */
export async function callUnlockBicycle(sessionId: string, code: string): Promise<UnlockBicycleResult> {
  const sessionState = useSessionStore.getState();

  // 1. Check local lockout first before hitting network
  if (sessionState.lockoutUntil && Date.now() < sessionState.lockoutUntil) {
    const remainingSeconds = Math.ceil((sessionState.lockoutUntil - Date.now()) / 1000);
    const mins = Math.floor(remainingSeconds / 60);
    const secs = remainingSeconds % 60;
    return {
      success: false,
      lockedOut: true,
      error: `Too many wrong attempts. Locked out for ${mins}m ${secs}s.`,
    };
  }

  // 2. Try calling Cloud Function unlockBicycle
  try {
    const unlockCallable = httpsCallable<
      { sessionId: string; code: string },
      { success: boolean; message: string; standId?: string }
    >(functions, "unlockBicycle");

    const result = await unlockCallable({ sessionId, code });
    if (result.data?.success) {
      const standId = result.data.standId || sessionState.activeSession?.standId || "stand";
      const message = result.data.message || `Bicycle unlocked successfully! Stand ${standId} is now available.`;

      // Update local client stores
      sessionState.unlockSession(code);
      return {
        success: true,
        message,
      };
    }
  } catch (err: any) {
    console.warn("[lockService] Cloud Function unlock error/fallback:", err.message);
  }

  // 3. Client transactional fallback
  const res = sessionState.unlockSession(code);
  if (res.success) {
    return {
      success: true,
      message: res.message,
    };
  } else {
    return {
      success: false,
      error: res.error,
      lockedOut: res.lockedOut,
    };
  }
}

export interface ForceReleaseResult {
  success: boolean;
  message?: string;
  error?: string;
}

/**
 * Admin-only callable Cloud Function forceReleaseStand(standId).
 */
export async function callForceReleaseStand(standId: string): Promise<ForceReleaseResult> {
  try {
    const forceReleaseCallable = httpsCallable<{ standId: string }, { success: boolean; message: string }>(
      functions,
      "forceReleaseStand"
    );
    const result = await forceReleaseCallable({ standId });
    useBikesStore.getState().forceReleaseStand(standId);
    useSessionStore.getState().forceReleaseSession(standId);
    return { success: true, message: result.data?.message };
  } catch (err: any) {
    console.warn("[lockService] forceReleaseStand notice:", err.message);
    if (err?.code === "permission-denied" || err?.code === "unauthenticated") {
      return { success: false, error: err.message };
    }
    // Local offline fallback only when emulator/Cloud Functions are not reachable
    useBikesStore.getState().forceReleaseStand(standId);
    useSessionStore.getState().forceReleaseSession(standId);
    return { success: true, message: `Stand ${standId} released locally.` };
  }
}

/**
 * Invokes the callable Cloud Function lockBicycle.
 * Server derives userId strictly from verified request.auth.uid.
 */
export async function callLockBicycle(
  standId: string,
  token: string,
  hours: number,
  code: string,
  userId = "student-guest",
  scanSessionId?: string
): Promise<LockBicycleResult> {
  // 1. Try calling the Cloud Function
  try {
    const lockCallable = httpsCallable<
      {
        standId: string;
        token: string;
        hours: number;
        code: string;
        userId: string;
        scanSessionId?: string;
      },
      { success: boolean; session: any }
    >(functions, "lockBicycle");

    const result = await lockCallable({
      standId,
      token,
      hours,
      code,
      userId,
      ...(scanSessionId ? { scanSessionId } : {}),
    });

    if (result.data?.success && result.data.session) {
      const s = result.data.session;
      const sessionObj: ParkingSession = {
        id: s.id,
        standId: s.standId,
        building: s.building,
        slot: s.slot,
        startAt: s.startAt,
        endAt: s.endAt,
        durationHours: s.durationHours,
        status: "active",
        pin: code,
        notified10min: false,
      };

      // Synchronize Zustand stores
      useSessionStore.setState({ activeSession: sessionObj });
      useBikesStore.getState().updateStandStatus(standId, "occupied");
      return { success: true, session: sessionObj };
    }
  } catch (err: any) {
    console.warn("[lockService] Cloud Function notice, checking Firestore transaction fallback:", err.message);
    if (scanSessionId) {
      return { success: false, error: err?.message || "QR expired, please scan again" };
    }
  }

  // 2. Client-side Firestore transaction fallback (works with local Firestore or Zustand directly)
  try {
    const expectedToken = generateStandToken(standId);
    if (token !== expectedToken && !token.includes(standId.toLowerCase())) {
      return { success: false, error: "Invalid stand QR verification token" };
    }

    const bikesState = useBikesStore.getState();
    const stand = bikesState.getStandById(standId);
    if (!stand) return { success: false, error: "Stand not found" };
    if (stand.status !== "available") {
      return { success: false, error: `Stand ${standId} is currently ${stand.status}` };
    }
    if (useSessionStore.getState().activeSession) {
      return { success: false, error: "You already have an active parking session" };
    }

    // Try transactional update in Firestore
    try {
      const standRef = doc(db, "stands", standId);
      await runTransaction(db, async (t) => {
        const snap = await t.get(standRef);
        if (snap.exists() && snap.data()?.status !== "available") {
          throw new Error("Stand is already occupied");
        }
        t.update(standRef, {
          status: "occupied",
          updatedAt: Date.now(),
        });
      });
    } catch {
      // offline/demo mode fallback
    }

    // Update Zustand session store
    const res = useSessionStore.getState().startSession(standId, hours, code);
    if (res.success) {
      return { success: true, session: useSessionStore.getState().activeSession || undefined };
    } else {
      return { success: false, error: res.error };
    }
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to complete bicycle lock transaction" };
  }
}

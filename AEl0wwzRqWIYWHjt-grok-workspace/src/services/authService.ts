import {
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import { auth, db, firebaseConfigError } from "./firebase";
import type { UserProfile } from "@/store/useAuthStore";

export const COLLEGE_DOMAIN =
  (typeof import.meta !== "undefined" && import.meta.env?.VITE_COLLEGE_DOMAIN) ||
  "vitbhopal.ac.in";

export const NON_COLLEGE_EMAIL_ERROR = "Please sign in with your VIT Bhopal college email.";

/**
 * Check if an email address belongs strictly to @vitbhopal.ac.in (blocks lookalikes like vitbhopal.ac.in.fake.com).
 */
export function isCollegeEmail(email?: string | null): boolean {
  if (!email || typeof email !== "string") return false;
  const trimmed = email.trim().toLowerCase();
  const domainSuffix = `@${COLLEGE_DOMAIN.toLowerCase()}`;
  return trimmed.endsWith(domainSuffix) && trimmed.indexOf("@") === trimmed.length - domainSuffix.length;
}

/**
 * Parse a VIT Bhopal style roll number (e.g. 25BCE10056) from an institutional email.
 * Example: "tanishka.25bce10056@vitbhopal.ac.in" -> "25BCE10056"
 */
export function parseRollNumberFromEmail(email?: string | null): string | null {
  if (!email || typeof email !== "string") return null;
  const localPart = email.split("@")[0] || "";
  const match =
    localPart.match(/(?:^|[._-])([0-9]{2}[A-Za-z]{2,4}[0-9]{4,5})(?:$|[._-])/) ||
    localPart.match(/^([0-9]{2}[A-Za-z]{2,4}[0-9]{4,5})$/);
  return match ? match[1].toUpperCase() : null;
}

/**
 * Map Firebase Google Auth errors into friendly, actionable messages.
 */
export function formatGoogleAuthError(err: any): string {
  if (err?.message === NON_COLLEGE_EMAIL_ERROR) {
    return NON_COLLEGE_EMAIL_ERROR;
  }
  const code = err?.code as string | undefined;
  switch (code) {
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return "Sign-in pop-up was closed before completing login. Click below to select your college Google account.";
    case "auth/popup-blocked":
      return "Pop-up blocked by your browser. Please allow pop-ups for ParkShark and try again.";
    case "auth/network-request-failed":
      return "Network error while contacting Google Sign-In. Check your internet connection and try again.";
    case "auth/admin-restricted-operation":
    case "auth/operation-not-allowed":
      return "Google sign-in is blocked by your college Google Workspace or Firebase settings. Ask your campus IT admin to allow the app, or verify Google provider is enabled in Firebase Console.";
    case "auth/unauthorized-domain":
      return "This site domain is not authorized in Firebase Console > Authentication > Settings > Authorized domains.";
    case "auth/invalid-api-key":
    case "auth/configuration-not-found":
      return "Firebase Web App configuration is invalid or Google Sign-In is not enabled in Firebase Console.";
    default:
      return err?.message || "Failed to sign in with Google. Please try again.";
  }
}

/**
 * Sign in with Google using Firebase Auth popup.
 * Passes `hd: "vitbhopal.ac.in"` + `prompt: "select_account"` so shared computers always show the account picker.
 * Immediately signs out non-college or unverified accounts.
 */
export async function signInWithCollegeGoogle(): Promise<UserProfile> {
  if (!auth) {
    throw new Error(firebaseConfigError || "Firebase Auth is not initialized.");
  }

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({
    hd: COLLEGE_DOMAIN,
    prompt: "select_account",
  });

  const credential = await signInWithPopup(auth, provider);
  const fbUser = credential.user;

  if (!fbUser.email || !isCollegeEmail(fbUser.email) || fbUser.emailVerified !== true) {
    await signOut(auth).catch(() => {});
    throw new Error(NON_COLLEGE_EMAIL_ERROR);
  }

  const tokenResult = await fbUser.getIdTokenResult();
  const isAdminClaim = tokenResult.claims?.admin === true;

  return await syncGoogleUserProfile(fbUser, isAdminClaim);
}

/**
 * Fetch or create `/users/{uid}` in Firestore on first login.
 * Never lets slow network block login indefinitely; reads custom claim for admin status.
 */
export async function syncGoogleUserProfile(
  fbUser: Pick<FirebaseUser, "uid" | "displayName" | "email" | "photoURL">,
  isAdminClaim = false
): Promise<UserProfile> {
  const email = (fbUser.email || "").trim().toLowerCase();
  const parsedRoll = parseRollNumberFromEmail(email);
  const displayName = fbUser.displayName?.trim() || email.split("@")[0] || "VIT Bhopal Student";

  const baseProfile: UserProfile = {
    uid: fbUser.uid,
    name: displayName,
    email,
    photoURL: fbUser.photoURL || null,
    rollNumber: parsedRoll,
    rollVerificationStatus: parsedRoll ? "verified" : undefined,
    collegeId: parsedRoll || "",
    isAdmin: isAdminClaim,
    role: isAdminClaim ? "admin" : "student",
    createdAt: Date.now(),
  };

  if (!db) return baseProfile;

  try {
    const userRef = doc(db, "users", fbUser.uid);
    const snap = await Promise.race([
      getDoc(userRef),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("Firestore profile sync timed out")), 3000)
      ),
    ]);

    if (snap.exists()) {
      const data = snap.data();
      const storedRoll = (data.rollNumber || parsedRoll || null) as string | null;
      const rollStatus =
        data.rollVerificationStatus || (parsedRoll ? "verified" : storedRoll ? "pending" : undefined);
      return {
        uid: fbUser.uid,
        name: data.name || baseProfile.name,
        email: data.email || baseProfile.email,
        photoURL: data.photoURL ?? baseProfile.photoURL,
        rollNumber: storedRoll,
        rollVerificationStatus: rollStatus,
        collegeId: storedRoll || "",
        isAdmin: isAdminClaim,
        role: isAdminClaim ? "admin" : "student",
        createdAt: data.createdAt || baseProfile.createdAt,
      };
    }

    // Create /users/{uid} on first login (never writes privileged admin/role claim from client)
    await setDoc(
      userRef,
      {
        uid: fbUser.uid,
        name: baseProfile.name,
        email: baseProfile.email,
        photoURL: baseProfile.photoURL,
        rollNumber: baseProfile.rollNumber,
        ...(baseProfile.rollVerificationStatus
          ? { rollVerificationStatus: baseProfile.rollVerificationStatus }
          : {}),
        createdAt: baseProfile.createdAt,
      },
      { merge: true }
    );
    return baseProfile;
  } catch (err) {
    console.warn("[Auth] Firestore offline or timed out; using local profile:", err);
    return baseProfile;
  }
}

/**
 * Persist user's manually entered roll number (shown once if email didn't include it).
 * Marks `rollVerificationStatus: "pending"` so a campus admin can verify it in the Admin panel.
 */
export async function saveUserRollNumber(uid: string, rollNumber: string): Promise<string> {
  const clean = rollNumber.trim().toUpperCase();
  if (db) {
    const userRef = doc(db, "users", uid);
    await setDoc(
      userRef,
      {
        rollNumber: clean,
        rollVerificationStatus: "pending",
      },
      { merge: true }
    );
  }
  return clean;
}

export interface PendingRollVerification {
  uid: string;
  name: string;
  email: string;
  rollNumber: string;
}

/**
 * Admin helper: list students whose manually entered roll number awaits verification.
 */
export async function fetchPendingRollVerifications(): Promise<PendingRollVerification[]> {
  if (!db) return [];
  try {
    const q = query(collection(db, "users"), where("rollVerificationStatus", "==", "pending"));
    const snap = await getDocs(q);
    const results: PendingRollVerification[] = [];
    snap.forEach((d) => {
      const data = d.data();
      if (data.rollNumber) {
        results.push({
          uid: d.id,
          name: data.name || "Student",
          email: data.email || "",
          rollNumber: data.rollNumber,
        });
      }
    });
    return results;
  } catch {
    return [];
  }
}

/**
 * Admin helper: verify a manually entered student roll number in Firestore.
 */
export async function approveUserRollNumber(uid: string): Promise<void> {
  if (!db) return;
  const userRef = doc(db, "users", uid);
  await setDoc(
    userRef,
    {
      rollVerificationStatus: "verified",
      rollVerifiedAt: Date.now(),
    },
    { merge: true }
  );
}

/**
 * Sign out user from Firebase Auth.
 */
export async function signOutUser(): Promise<void> {
  if (!auth) return;
  await signOut(auth);
}

// Re-export CSV directory utilities for Admin directory tab without circular deps
export {
  parseStudentCsv,
  bulkRegisterStudents,
  getRegisteredStudents,
  type PreRegisteredStudent,
} from "@/utils/studentCsv";

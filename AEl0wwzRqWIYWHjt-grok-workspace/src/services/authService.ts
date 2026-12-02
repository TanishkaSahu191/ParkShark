import {
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { auth, db } from "./firebase";
import type { UserProfile } from "@/store/useAuthStore";

export const COLLEGE_DOMAIN =
  (typeof import.meta !== "undefined" && import.meta.env?.VITE_COLLEGE_DOMAIN) ||
  "vitbhopal.ac.in";

export const NON_COLLEGE_EMAIL_ERROR = "Please use your college email.";

/**
 * Check if an email address belongs to the allowed college domain.
 */
export function isCollegeEmail(email?: string | null): boolean {
  if (!email || typeof email !== "string") return false;
  return email.trim().toLowerCase().endsWith(`@${COLLEGE_DOMAIN.toLowerCase()}`);
}

/**
 * Parse a VIT Bhopal style roll number (e.g. 25BCE10056) from an institutional email.
 * Example: "tanishka.25bce10056@vitbhopal.ac.in" -> "25BCE10056"
 */
export function parseRollNumberFromEmail(email?: string | null): string | null {
  if (!email || typeof email !== "string") return null;
  const localPart = email.split("@")[0] || "";
  const match = localPart.match(/(?:^|[._-])([0-9]{2}[A-Za-z]{2,4}[0-9]{4,5})(?:$|[._-])/)
    || localPart.match(/^([0-9]{2}[A-Za-z]{2,4}[0-9]{4,5})$/);
  return match ? match[1].toUpperCase() : null;
}

/**
 * Sign in with Google using Firebase Auth popup.
 * Passes `hd` + `prompt: "select_account"` so students can choose their college Google ID.
 * Immediately signs out non-college or unverified accounts.
 */
export async function signInWithCollegeGoogle(): Promise<UserProfile> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({
    hd: COLLEGE_DOMAIN,
    prompt: "select_account",
  });

  const credential = await signInWithPopup(auth, provider);
  const fbUser = credential.user;

  if (!fbUser.email || !isCollegeEmail(fbUser.email) || fbUser.emailVerified === false) {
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
  isAdminClaim = false,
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
    collegeId: parsedRoll || "",
    isAdmin: isAdminClaim,
    role: isAdminClaim ? "admin" : "student",
    createdAt: Date.now(),
  };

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
      return {
        uid: fbUser.uid,
        name: data.name || baseProfile.name,
        email: data.email || baseProfile.email,
        photoURL: data.photoURL ?? baseProfile.photoURL,
        rollNumber: storedRoll,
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
 */
export async function saveUserRollNumber(uid: string, rollNumber: string): Promise<string> {
  const clean = rollNumber.trim().toUpperCase();
  const userRef = doc(db, "users", uid);
  await setDoc(userRef, { rollNumber: clean }, { merge: true });
  return clean;
}

/**
 * Sign out user from Firebase Auth.
 */
export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

// Re-export CSV directory utilities for Admin directory tab without circular deps
export {
  parseStudentCsv,
  bulkRegisterStudents,
  getRegisteredStudents,
  type PreRegisteredStudent,
} from "@/utils/studentCsv";

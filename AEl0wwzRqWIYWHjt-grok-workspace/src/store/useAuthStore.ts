import { create } from "zustand";
import { signOutUser } from "@/services/authService";
import { removeLocalPresence } from "@/services/presenceService";
import { usePresenceStore } from "@/store/usePresenceStore";

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  photoURL: string | null;
  rollNumber: string | null;
  rollVerificationStatus?: "verified" | "pending";
  /** Compatibility alias mirroring rollNumber when available */
  collegeId: string;
  isAdmin: boolean;
  role: "student" | "admin";
  createdAt: number;
}

interface AuthState {
  user: UserProfile | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  setUser: (user: UserProfile | null) => void;
  setLoading: (loading: boolean) => void;
  updateRollNumber: (rollNumber: string) => void;
  logout: () => Promise<void>;
}

const COLLEGE_DOMAIN =
  (typeof import.meta !== "undefined" && import.meta.env?.VITE_COLLEGE_DOMAIN) ||
  "vitbhopal.ac.in";

const isValidCollegeEmail = (email?: string | null): boolean =>
  typeof email === "string" &&
  email.trim().toLowerCase().endsWith(`@${COLLEGE_DOMAIN.toLowerCase()}`);

// Only restore cached profile if it belongs to a valid college Google account
const getCachedUser = (): UserProfile | null => {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem("parkshark_auth_user");
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserProfile;
    if (!isValidCollegeEmail(parsed?.email)) {
      localStorage.removeItem("parkshark_auth_user");
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
};

const initialUser = getCachedUser();

export const useAuthStore = create<AuthState>((set) => ({
  user: initialUser,
  isAuthenticated: !!initialUser,
  isLoading: true,

  setUser: (user) => {
    if (typeof window !== "undefined") {
      try {
        if (user && isValidCollegeEmail(user.email)) {
          localStorage.setItem("parkshark_auth_user", JSON.stringify(user));
        } else {
          localStorage.removeItem("parkshark_auth_user");
        }
      } catch {
        // ignore storage errors
      }
    }
    const validUser = user && isValidCollegeEmail(user.email) ? user : null;
    set({ user: validUser, isAuthenticated: !!validUser, isLoading: false });
  },

  setLoading: (isLoading) => set({ isLoading }),

  updateRollNumber: (rollNumber) =>
    set((state) => {
      if (!state.user) return state;
      const clean = rollNumber.trim().toUpperCase();
      const updated: UserProfile = {
        ...state.user,
        rollNumber: clean,
        collegeId: clean,
      };
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem("parkshark_auth_user", JSON.stringify(updated));
        } catch {
          // ignore
        }
      }
      return { user: updated };
    }),

  logout: async () => {
    const uid = useAuthStore.getState().user?.uid;
    if (uid) {
      await removeLocalPresence(uid);
    }
    usePresenceStore.getState().clearPeers();

    if (typeof window !== "undefined") {
      try {
        localStorage.removeItem("parkshark_auth_user");
      } catch {
        // ignore
      }
    }
    try {
      await signOutUser();
    } catch (err) {
      console.warn("[Auth] Firebase signout error:", err);
    }
    set({ user: null, isAuthenticated: false, isLoading: false });
  },
}));

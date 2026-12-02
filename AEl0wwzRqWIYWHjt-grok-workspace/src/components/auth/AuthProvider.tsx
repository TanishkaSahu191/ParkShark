import React, { useEffect } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth } from "@/services/firebase";
import {
  isCollegeEmail,
  syncGoogleUserProfile,
  NON_COLLEGE_EMAIL_ERROR,
} from "@/services/authService";
import { useAuthStore } from "@/store/useAuthStore";
import { usePresenceStore } from "@/store/usePresenceStore";
import { useUIStore } from "@/store/useUIStore";
import { subscribeToPresence } from "@/services/presenceService";

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, setUser, setLoading } = useAuthStore();
  const { setPeers, clearPeers } = usePresenceStore();
  const { showToast } = useUIStore();

  useEffect(() => {
    if (!isAuthenticated) {
      clearPeers();
      return;
    }
    const unsubscribePresence = subscribeToPresence((entries) => {
      setPeers(entries);
    });
    return () => {
      unsubscribePresence();
    };
  }, [isAuthenticated, setPeers, clearPeers]);

  useEffect(() => {
    let settled = false;

    const safetyTimer = setTimeout(() => {
      if (!settled) {
        settled = true;
        setLoading(false);
      }
    }, 1500);

    let unsubscribe: () => void = () => {};

    try {
      unsubscribe = onAuthStateChanged(
        auth,
        async (fbUser) => {
          settled = true;
          clearTimeout(safetyTimer);

          if (fbUser) {
            // Strictly reject non-college or unverified accounts even across refreshes
            if (!fbUser.email || !isCollegeEmail(fbUser.email) || fbUser.emailVerified === false) {
              await signOut(auth).catch(() => {});
              setUser(null);
              showToast(NON_COLLEGE_EMAIL_ERROR, "error");
              return;
            }

            try {
              const tokenResult = await fbUser.getIdTokenResult();
              const isAdminClaim = tokenResult.claims?.admin === true;
              const profile = await syncGoogleUserProfile(fbUser, isAdminClaim);
              setUser(profile);
            } catch (err) {
              console.warn("[AuthProvider] Profile synchronization error:", err);
              setUser(null);
            }
          } else {
            setUser(null);
          }
        },
        (error) => {
          console.warn("[AuthProvider] Auth state error:", error);
          settled = true;
          clearTimeout(safetyTimer);
          setLoading(false);
        }
      );
    } catch (err) {
      console.warn("[AuthProvider] onAuthStateChanged initialization error:", err);
      settled = true;
      clearTimeout(safetyTimer);
      setLoading(false);
    }

    return () => {
      clearTimeout(safetyTimer);
      unsubscribe();
    };
  }, [setUser, setLoading, showToast]);

  return <>{children}</>;
};

import React, { useState, useEffect } from "react";
import { ShieldCheck, AlertCircle, Loader2, GraduationCap, Eye } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useAuthStore } from "@/store/useAuthStore";
import { useUIStore } from "@/store/useUIStore";
import { firebaseConfigError } from "@/services/firebase";
import {
  formatGoogleAuthError,
  signInWithCollegeGoogle,
} from "@/services/authService";

const LOGIN_BG_VIDEO_URL =
  "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261029_084141_6ac02cf2-9847-4e03-9a9c-81a4ec81dd93.mp4";

interface LoginScreenProps {
  onNavigate: (route: string) => void;
}

const GoogleLogoIcon: React.FC = () => (
  <svg className="size-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
    />
    <path
      fill="#34A853"
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
    />
    <path
      fill="#FBBC05"
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
    />
    <path
      fill="#EA4335"
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
    />
  </svg>
);

export const LoginScreen: React.FC<LoginScreenProps> = ({ onNavigate }) => {
  const { isAuthenticated, isLoading, setUser } = useAuthStore();
  const { showToast } = useUIStore();

  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Redirect once Firebase confirms a valid college Google session
  useEffect(() => {
    if (isAuthenticated) {
      onNavigate("/campus");
    }
  }, [isAuthenticated, onNavigate]);

  const handleGoogleSignIn = async () => {
    setError(null);
    setIsSubmitting(true);

    try {
      const profile = await signInWithCollegeGoogle();
      setUser(profile);
      showToast(`Welcome to VIT Bhopal Campus, ${profile.name}!`, "success");
      onNavigate("/campus");
    } catch (err: any) {
      console.error("[LoginScreen] Google Sign-In error:", err);
      setError(formatGoogleAuthError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-[calc(100vh-3.5rem)] flex items-center justify-center p-4 overflow-hidden">
      {/* Live Motion Campus Background Video */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden bg-slate-900 dark:bg-[#08162b]">
        <video
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          className="size-full object-cover scale-105"
          src={LOGIN_BG_VIDEO_URL}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-slate-900/40 via-slate-900/30 to-slate-950/50 dark:from-[#08162b]/85 dark:via-[#08162b]/65 dark:to-[#061224]/90 backdrop-blur-[1px]" />
      </div>

      <Card className="relative z-10 w-full max-w-md p-6 sm:p-8 shadow-2xl border-slate-200/90 dark:border-white/20 bg-white/95 dark:bg-slate-900/85 backdrop-blur-xl">
        {/* Brand Header */}
        <div className="text-center mb-6">
          <img
            src="/parkshark-icon.png"
            alt="ParkShark Logo"
            className="size-20 mx-auto object-contain mb-3 drop-shadow-2xl"
          />
          <h1 className="text-2xl font-bold font-display tracking-tight text-slate-900 dark:text-white flex items-center justify-center gap-1.5">
            <span>Welcome to</span>
            <span>
              Park<span className="text-[#00c2cb]">Shark</span>
            </span>
          </h1>
          <p className="text-sm text-slate-700 dark:text-slate-300 mt-1.5">
            Find a free cycle stand and park securely at VIT Bhopal
          </p>
        </div>

        {/* Missing Firebase Env Error Alert */}
        {firebaseConfigError && (
          <div
            id="firebase-config-error"
            role="alert"
            className="mb-5 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 text-sm text-amber-900 dark:text-amber-200 flex items-start gap-2.5"
          >
            <AlertCircle className="size-4 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
            <div className="flex-1 font-medium">{firebaseConfigError}</div>
          </div>
        )}

        {/* Error Alert */}
        {error && (
          <div
            id="auth-error-message"
            role="alert"
            className="mb-5 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800/80 text-sm text-red-700 dark:text-red-300 flex items-start gap-2.5"
          >
            <AlertCircle className="size-4 shrink-0 text-red-500 dark:text-red-400 mt-0.5" />
            <div className="flex-1 font-medium">{error}</div>
          </div>
        )}

        <div className="space-y-4">
          {isLoading ? (
            <div className="py-6 flex flex-col items-center justify-center gap-2 text-slate-700 dark:text-slate-300">
              <Loader2 className="size-6 animate-spin text-[#00c2cb]" />
              <span className="text-sm font-medium">Checking campus session...</span>
            </div>
          ) : (
            <Button
              id="google-signin-button"
              type="button"
              variant="outline"
              fullWidth
              disabled={Boolean(firebaseConfigError)}
              isLoading={isSubmitting}
              onClick={handleGoogleSignIn}
              className="!bg-white hover:!bg-slate-50 !text-slate-900 border border-slate-300 dark:border-slate-600 shadow-md py-3 text-sm font-semibold"
              leftIcon={!isSubmitting ? <GoogleLogoIcon /> : undefined}
            >
              {isSubmitting ? "Continuing with VIT Google account..." : "Continue with VIT Google account"}
            </Button>
          )}

          {/* Legal Consent Line (12px) */}
          <p className="text-xs text-slate-600 dark:text-slate-400 text-center leading-relaxed">
            By continuing you agree to the{" "}
            <a
              href="/privacy"
              onClick={(e) => {
                e.preventDefault();
                onNavigate("/privacy");
              }}
              className="font-semibold text-sky-700 dark:text-sky-400 underline underline-offset-2 hover:text-sky-800 dark:hover:text-sky-300"
            >
              Privacy Policy
            </a>{" "}
            and{" "}
            <a
              href="/terms"
              onClick={(e) => {
                e.preventDefault();
                onNavigate("/terms");
              }}
              className="font-semibold text-sky-700 dark:text-sky-400 underline underline-offset-2 hover:text-sky-800 dark:hover:text-sky-300"
            >
              Terms
            </a>
            .
          </p>

          <div className="p-3.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/60 text-sm text-slate-800 dark:text-slate-200 space-y-2.5 text-left">
            <p className="text-sm font-semibold text-slate-900 dark:text-sky-200 text-center">
              Use your @vitbhopal.ac.in account
            </p>
            <div className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300 leading-snug">
              <GraduationCap className="size-4 shrink-0 text-sky-600 dark:text-sky-400 mt-0.5" />
              <span>Only VIT Bhopal accounts can sign in.</span>
            </div>
            <div className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300 leading-snug">
              <Eye className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400 mt-0.5" />
              <span>
                Your character is visible to other online students. Your real location is never used.
              </span>
            </div>
          </div>

          <div className="pt-1 text-center text-sm text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="size-4 text-emerald-600 dark:text-emerald-400" />
              <span>Secured by Firebase Google Authentication</span>
            </span>
          </div>
        </div>
      </Card>
    </div>
  );
};

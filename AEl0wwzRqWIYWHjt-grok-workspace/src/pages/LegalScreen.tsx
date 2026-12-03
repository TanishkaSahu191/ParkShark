import React from "react";
import { ArrowLeft, ShieldCheck, FileText } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { useAuthStore } from "@/store/useAuthStore";

interface LegalScreenProps {
  mode: "privacy" | "terms";
  onNavigate: (route: string) => void;
}

const LOGIN_BG_VIDEO_URL =
  "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261029_084141_6ac02cf2-9847-4e03-9a9c-81a4ec81dd93.mp4";

export const LegalScreen: React.FC<LegalScreenProps> = ({ mode, onNavigate }) => {
  const { isAuthenticated } = useAuthStore();
  const isPrivacy = mode === "privacy";

  const handleBack = () => {
    onNavigate(isAuthenticated ? "/campus" : "/login");
  };

  return (
    <div className="relative min-h-full w-full flex flex-col items-center justify-center p-4 py-10 animate-fade-in">
      {!isAuthenticated && (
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
      )}

      <Card className="relative z-10 w-full max-w-2xl p-6 sm:p-8 shadow-2xl border-slate-200/90 dark:border-white/20 bg-white/95 dark:bg-slate-900/90 backdrop-blur-xl space-y-5">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-sky-700 dark:text-sky-400 hover:text-sky-900 dark:hover:text-sky-300 transition-colors"
          >
            <ArrowLeft className="size-4" />
            <span>{isAuthenticated ? "Back to Campus" : "Back to Login"}</span>
          </button>

          <div className="inline-flex items-center gap-2 text-sm font-semibold">
            <a
              href="/privacy"
              onClick={(e) => {
                e.preventDefault();
                onNavigate("/privacy");
              }}
              className={`px-2.5 py-1 rounded-lg transition-colors ${
                isPrivacy
                  ? "bg-sky-100 dark:bg-sky-950/70 text-sky-800 dark:text-sky-300"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              Privacy Policy
            </a>
            <a
              href="/terms"
              onClick={(e) => {
                e.preventDefault();
                onNavigate("/terms");
              }}
              className={`px-2.5 py-1 rounded-lg transition-colors ${
                !isPrivacy
                  ? "bg-sky-100 dark:bg-sky-950/70 text-sky-800 dark:text-sky-300"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              Terms
            </a>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="size-10 rounded-xl bg-sky-500/15 text-sky-700 dark:text-sky-400 border border-sky-500/30 flex items-center justify-center shrink-0">
            {isPrivacy ? <ShieldCheck className="size-5" /> : <FileText className="size-5" />}
          </div>
          <div>
            <h1 className="text-xl font-bold font-display text-slate-900 dark:text-white">
              {isPrivacy ? "ParkShark Privacy Policy" : "ParkShark Terms of Use"}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              VIT Bhopal Smart Campus Bicycle Rack Platform
            </p>
          </div>
        </div>

        {isPrivacy ? (
          <div className="space-y-4 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            <section className="space-y-1">
              <h2 className="font-semibold text-slate-900 dark:text-white">1. College Account Verification</h2>
              <p>
                ParkShark signs you in through Firebase Google Authentication strictly with your verified{" "}
                <span className="font-mono font-semibold text-sky-700 dark:text-sky-300">@vitbhopal.ac.in</span>{" "}
                college account. Personal email accounts are rejected automatically.
              </p>
            </section>
            <section className="space-y-1">
              <h2 className="font-semibold text-slate-900 dark:text-white">2. Virtual Campus Presence (No Real GPS Tracking)</h2>
              <p>
                When you explore the 3D campus map, your virtual character's in-scene coordinates, facing angle, and
                first name are shared live with other logged-in students and cleared automatically on sign-out or
                disconnect. Your physical device GPS location is never collected or stored.
              </p>
            </section>
            <section className="space-y-1">
              <h2 className="font-semibold text-slate-900 dark:text-white">3. Parking Sessions & Security PINs</h2>
              <p>
                Stand reservations, session timers, and complaints are stored securely in Cloud Firestore under your
                student account. Your 4-digit bicycle unlock PIN is stored only as a salted cryptographic hash.
              </p>
            </section>
          </div>
        ) : (
          <div className="space-y-4 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            <section className="space-y-1">
              <h2 className="font-semibold text-slate-900 dark:text-white">1. Eligible Users</h2>
              <p>
                Access to ParkShark and campus bicycle racks is restricted to students and authorized staff of VIT
                Bhopal University with a valid college Google account.
              </p>
            </section>
            <section className="space-y-1">
              <h2 className="font-semibold text-slate-900 dark:text-white">2. Stand Usage & Kiosk Check-In</h2>
              <p>
                Students may lock one bicycle at a time using a live row kiosk scan or stand code and a personal
                4-digit PIN. Stands must be vacated promptly before your allotted session timer ends.
              </p>
            </section>
            <section className="space-y-1">
              <h2 className="font-semibold text-slate-900 dark:text-white">3. Campus Security & Maintenance</h2>
              <p>
                Campus administrators may inspect occupancy analytics, place damaged racks into maintenance mode, and
                release expired holds to keep bicycle parking fair and available across AB1, AB2, and AB3.
              </p>
            </section>
          </div>
        )}
      </Card>
    </div>
  );
};

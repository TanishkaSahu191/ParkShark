import React, { useEffect, useRef, useState } from "react";
import {
  Moon,
  Sun,
  User,
  LogOut,
  QrCode,
  ShieldCheck,
  AlertTriangle,
  Zap,
  Users,
  ChevronDown,
  Eye,
  EyeOff,
} from "lucide-react";
import { useAuthStore } from "@/store/useAuthStore";
import { useUIStore } from "@/store/useUIStore";
import { useSessionStore } from "@/store/useSessionStore";
import { countOnlineUsers, usePresenceStore } from "@/store/usePresenceStore";
import { extractFirstName, removeLocalPresence } from "@/services/presenceService";
import { isEmulatorMode } from "@/services/firebase";

interface HeaderProps {
  onNavigateRoute?: (route: string) => void;
}

export const Header: React.FC<HeaderProps> = ({ onNavigateRoute }) => {
  const { user, isAuthenticated, logout } = useAuthStore();
  const { theme, toggleTheme, lowGraphics, toggleLowGraphics, showToast } = useUIStore();
  const { activeSession } = useSessionStore();
  const peers = usePresenceStore((s) => s.peers);
  const sharePresence = usePresenceStore((s) => s.sharePresence);
  const setSharePresence = usePresenceStore((s) => s.setSharePresence);

  const [nowTick, setNowTick] = useState(() => Date.now());
  const [profileOpen, setProfileOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isAuthenticated) return;
    const timer = setInterval(() => setNowTick(Date.now()), 5000);
    return () => clearInterval(timer);
  }, [isAuthenticated]);

  useEffect(() => {
    setNowTick(Date.now());
  }, [peers]);

  useEffect(() => {
    if (!profileOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [profileOpen]);

  const onlineCount = isAuthenticated ? countOnlineUsers(peers, nowTick) : 0;

  const handleToggleSharePresence = async () => {
    const next = !sharePresence;
    setSharePresence(next);
    if (!next && user?.uid) {
      await removeLocalPresence(user.uid);
    }
    showToast(
      next
        ? "You are visible to other online students on campus."
        : "Hidden mode enabled. Others can no longer see your avatar.",
      "info"
    );
  };

  return (
    <header className="sticky top-0 z-40 w-full bg-white dark:bg-[#0b2a4a] text-slate-800 dark:text-slate-100 shadow-sm dark:shadow-md border-b border-slate-200 dark:border-[#163c63] transition-colors duration-200">
      {isEmulatorMode && (
        <div
          id="header-emulator-banner"
          className="w-full bg-amber-500 text-slate-950 text-[11px] font-extrabold tracking-wide text-center py-0.5 px-2"
        >
          EMULATOR MODE: fake login
        </div>
      )}
      <div className="w-full px-3 sm:px-6 h-14 flex items-center justify-between gap-2 sm:gap-4">
        {/* Brand / Logo */}
        <button
          onClick={() => onNavigateRoute?.("/campus")}
          className="flex items-center gap-2 font-bold text-lg tracking-tight hover:opacity-90 transition-opacity shrink-0"
        >
          <img
            src="/parkshark-icon.png"
            alt="ParkShark Logo"
            className="size-8 sm:size-9 object-contain drop-shadow"
          />
          <span className="font-display tracking-tight text-lg sm:text-xl font-extrabold flex items-center">
            <span className="text-slate-900 dark:text-white">Park</span>
            <span className="text-[#00c2cb]">Shark</span>
          </span>
          <span className="hidden sm:inline-block text-[11px] font-semibold uppercase tracking-widest px-2 py-0.5 rounded bg-sky-100 dark:bg-sky-950/60 border border-sky-300 dark:border-sky-700/50 text-sky-800 dark:text-sky-300">
            VIT
          </span>
        </button>

        {/* User Greeting, Online Count & Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 shrink-0">
          {isAuthenticated && (
            <div
              id="online-now-counter"
              title="Real logged-in students active in the 3D campus"
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-50 dark:bg-sky-950/70 border border-sky-200 dark:border-sky-700/60 text-sky-700 dark:text-sky-300 text-xs font-semibold shrink-0"
            >
              <Users className="size-3.5 text-sky-500 dark:text-sky-400" />
              <span>Online now: {onlineCount}</span>
            </div>
          )}

          {isAuthenticated && user && (
            <div className="relative" ref={menuRef}>
              <button
                id="profile-menu-button"
                type="button"
                onClick={() => setProfileOpen((prev) => !prev)}
                aria-expanded={profileOpen}
                aria-haspopup="menu"
                className="flex items-center gap-1.5 sm:gap-2 px-2 py-1 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors"
                title="Profile & Privacy Settings"
              >
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={extractFirstName(user.name)}
                    referrerPolicy="no-referrer"
                    className="size-7 rounded-full object-cover border border-sky-400/50 shadow-sm"
                  />
                ) : (
                  <div className="size-7 rounded-full bg-sky-500/20 text-sky-600 dark:text-sky-300 flex items-center justify-center border border-sky-400/40">
                    <User className="size-4" />
                  </div>
                )}
                <span
                  id="user-greeting"
                  className="hidden sm:inline font-semibold text-sky-700 dark:text-sky-200 max-w-[140px] truncate"
                >
                  Hi, {user.name}
                </span>
                <ChevronDown className="size-3.5 text-slate-600 dark:text-slate-400" />
              </button>

              {profileOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-72 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-4 z-50 space-y-3 text-left"
                >
                  <div className="pb-2.5 border-b border-slate-200 dark:border-slate-800">
                    <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {user.name}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                      Shown to others as:{" "}
                      <span className="font-semibold text-sky-700 dark:text-sky-300">
                        {extractFirstName(user.name)}
                      </span>
                    </div>
                  </div>

                  {/* Privacy visibility setting */}
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-start gap-2">
                      {sharePresence ? (
                        <Eye className="size-4 text-emerald-600 dark:text-emerald-500 shrink-0 mt-0.5" />
                      ) : (
                        <EyeOff className="size-4 text-slate-600 dark:text-slate-400 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-white">
                          Show me to other students
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400">
                          {sharePresence ? "Visible on 3D campus" : "Hidden (view-only mode)"}
                        </div>
                      </div>
                    </div>

                    <button
                      id="presence-privacy-toggle"
                      type="button"
                      role="switch"
                      aria-checked={sharePresence}
                      aria-label="Show me to other students"
                      onClick={() => void handleToggleSharePresence()}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                        sharePresence
                          ? "bg-emerald-600 border-emerald-500"
                          : "bg-slate-300 dark:bg-slate-700 border-slate-300 dark:border-slate-600"
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block size-3.5 transform rounded-full bg-white shadow transition-transform ${
                          sharePresence ? "translate-x-4" : "translate-x-0.5"
                        }`}
                      />
                    </button>
                  </div>

                  <p className="text-[11px] leading-relaxed text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800/70 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700/60">
                    Location in the 3D campus is shared live with other online students and is not stored.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Active Session Pill indicator */}
          {activeSession && (
            <button
              onClick={() => onNavigateRoute?.("/session")}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 dark:bg-emerald-500/20 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-semibold animate-pulse hover:bg-emerald-500/25 transition-colors"
            >
              <span className="size-2 rounded-full bg-emerald-500 dark:bg-emerald-400" />
              <span>Stand {activeSession.standId}</span>
            </button>
          )}

          {/* Admin Portal & QR Codes Links (Restricted to Campus Administrators) */}
          {user?.role === "admin" && (
            <>
              <button
                onClick={() => onNavigateRoute?.("/admin")}
                title="Admin Control Center"
                aria-label="Admin Control Center"
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold bg-purple-100 dark:bg-purple-950/60 border border-purple-300 dark:border-purple-500/50 text-purple-700 dark:text-purple-300 hover:bg-purple-200 dark:hover:bg-purple-900/60 transition-colors"
              >
                <ShieldCheck className="size-4 text-purple-600 dark:text-purple-400" />
                <span className="hidden sm:inline">Admin</span>
              </button>

              <button
                onClick={() => onNavigateRoute?.("/admin/qrcodes")}
                title="Print Stand QR Codes"
                aria-label="Print Stand QR Codes"
                className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:text-sky-600 dark:hover:text-sky-300 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
              >
                <QrCode className="size-4.5" />
              </button>
            </>
          )}

          {/* Complaints / Report Issue Link */}
          {isAuthenticated && (
            <button
              onClick={() => onNavigateRoute?.("/complaints")}
              title="Register a Complaint"
              aria-label="Register a Complaint"
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-900/50 border border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 transition-colors"
            >
              <AlertTriangle className="size-3.5 text-rose-600 dark:text-rose-400" />
              <span className="hidden sm:inline">Complaints</span>
            </button>
          )}

          {/* Low Graphics / Performance Mode Toggle */}
          <button
            onClick={toggleLowGraphics}
            title={lowGraphics ? "Low Graphics Mode: ON (High FPS, shadows disabled)" : "High Fidelity Mode (Full shadows & trees)"}
            aria-label="Toggle Low Graphics mode for performance"
            className={`p-2 rounded-xl transition-colors flex items-center gap-1 ${
              lowGraphics
                ? "bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700/60"
                : "text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10"
            }`}
          >
            <Zap className={`size-4.5 ${lowGraphics ? "fill-amber-400 text-amber-500" : ""}`} />
            <span className="hidden md:inline text-[10px] font-bold uppercase tracking-wider">
              {lowGraphics ? "Low FX" : "High FX"}
            </span>
          </button>

          {/* Theme Toggle Button */}
          <button
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
          >
            {theme === "dark" ? (
              <Sun className="size-4.5 text-amber-400" />
            ) : (
              <Moon className="size-4.5 text-slate-700" />
            )}
          </button>

          {/* Auth Button */}
          {isAuthenticated ? (
            <button
              id="logout-button"
              onClick={async () => {
                await logout();
                onNavigateRoute?.("/login");
              }}
              title="Logout"
              aria-label="Logout"
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
            >
              <LogOut className="size-4" />
              <span className="hidden md:inline">Logout</span>
            </button>
          ) : (
            <button
              onClick={() => onNavigateRoute?.("/login")}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1d4ed8] hover:bg-[#1e40af] text-white text-xs font-semibold shadow transition-colors"
            >
              <User className="size-3.5" />
              <span>Login</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};

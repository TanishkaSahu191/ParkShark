import React, { useEffect, useMemo, useState } from "react";
import {
  Printer,
  QrCode,
  Search,
  ArrowLeft,
  AlertTriangle,
  RefreshCw,
  Radio,
  KeyRound,
  Power,
  Clock,
  Tag,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { QrCodeSvg } from "@/components/ui/QrCodeSvg";
import { useAuthStore } from "@/store/useAuthStore";
import { useBikesStore } from "@/store/useBikesStore";
import { useUIStore } from "@/store/useUIStore";
import {
  fetchLiveKioskQr,
  rotateKioskSecretAdmin,
  setKioskOnlineStatusAdmin,
  subscribeToKiosks,
  type KioskId,
  type KioskMetadataDoc,
  type LiveQrResponse,
} from "@/services/kioskService";

interface AdminQrCodesScreenProps {
  onNavigate: (route: string) => void;
}

const KIOSK_IDS: KioskId[] = ["KIOSK-AB1", "KIOSK-AB2", "KIOSK-AB3"];

const KIOSK_DEFAULTS: Record<KioskId, { name: string; row: "AB1" | "AB2" | "AB3" }> = {
  "KIOSK-AB1": { name: "AB1 West Lawn Kiosk", row: "AB1" },
  "KIOSK-AB2": { name: "AB2 North Grounds Kiosk", row: "AB2" },
  "KIOSK-AB3": { name: "AB3 East Lawn Kiosk", row: "AB3" },
};

export const AdminQrCodesScreen: React.FC<AdminQrCodesScreenProps> = ({ onNavigate }) => {
  const { user } = useAuthStore();
  const { stands } = useBikesStore();
  const { showToast } = useUIStore();

  const [activeTab, setActiveTab] = useState<"kiosks" | "stickers">("kiosks");
  const [selectedBuilding, setSelectedBuilding] = useState<"ALL" | "AB1" | "AB2" | "AB3">("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const [kioskMeta, setKioskMeta] = useState<Partial<Record<KioskId, KioskMetadataDoc>>>({});
  const [liveFeeds, setLiveFeeds] = useState<Partial<Record<KioskId, LiveQrResponse>>>({});
  const [rotatingId, setRotatingId] = useState<KioskId | null>(null);
  const [togglingId, setTogglingId] = useState<KioskId | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(() =>
    Math.max(1, Math.min(30, Math.ceil((30_000 - (Date.now() % 30_000)) / 1000)))
  );

  // Access Guard: only enabled for administrators with Firebase custom claim admin === true
  if (!user?.isAdmin && user?.role !== "admin") {
    return (
      <div className="relative min-h-[calc(100vh-3.5rem)] flex items-center justify-center p-4 pb-24 animate-fade-in text-slate-900 dark:text-slate-100">
        <Card className="max-w-md w-full p-8 text-center bg-white dark:bg-slate-900 border-rose-300 dark:border-rose-500/30 shadow-2xl space-y-4">
          <div className="size-16 rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
            <AlertTriangle className="size-8" />
          </div>
          <div>
            <h2 className="text-2xl font-bold font-display text-slate-900 dark:text-white">
              Admin Access Restricted
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-2">
              The Live QR Kiosk Console is restricted to campus administrators with verified Firebase <code className="text-sky-700 dark:text-sky-300 font-semibold">admin</code> privileges.
            </p>
          </div>
          <div className="pt-2 space-y-2">
            <Button fullWidth variant="primary" onClick={() => onNavigate("/dashboard")}>
              Return to Student Dashboard
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  // Subscribe to kiosk metadata + refresh 30s live QR feeds from server
  useEffect(() => {
    const unsub = subscribeToKiosks((docs) => {
      const map: Partial<Record<KioskId, KioskMetadataDoc>> = {};
      for (const item of docs) {
        map[item.kioskId] = item;
      }
      setKioskMeta(map);
    });

    let cancelled = false;
    let lastWindow = -1;

    const syncAll = async () => {
      const results = await Promise.allSettled(KIOSK_IDS.map((id) => fetchLiveKioskQr(id)));
      if (cancelled) return;
      const next: Partial<Record<KioskId, LiveQrResponse>> = {};
      results.forEach((res, idx) => {
        if (res.status === "fulfilled") {
          next[KIOSK_IDS[idx]] = res.value;
        }
      });
      setLiveFeeds((prev) => ({ ...prev, ...next }));
      lastWindow = Math.floor(Date.now() / 30_000);
    };

    void syncAll();

    const timer = setInterval(() => {
      const nowMs = Date.now();
      const win = Math.floor(nowMs / 30_000);
      const rem = Math.max(1, Math.min(30, Math.ceil((30_000 - (nowMs % 30_000)) / 1000)));
      setRemainingSeconds(rem);
      if (win !== lastWindow) {
        void syncAll();
      }
    }, 1000);

    return () => {
      cancelled = true;
      unsub();
      clearInterval(timer);
    };
  }, []);

  const handleRotateSecret = async (kioskId: KioskId) => {
    setRotatingId(kioskId);
    try {
      const res = await rotateKioskSecretAdmin(kioskId);
      if (!res.success) {
        showToast(res.error || "Failed to rotate kiosk secret.", "error");
        return;
      }
      const fresh = await fetchLiveKioskQr(kioskId);
      setLiveFeeds((prev) => ({ ...prev, [kioskId]: fresh }));
      showToast(res.message || `Secret rotated for ${kioskId}`, "success");
    } catch (err: any) {
      showToast(err?.message || "Failed to rotate secret.", "error");
    } finally {
      setRotatingId(null);
    }
  };

  const handleToggleStatus = async (kioskId: KioskId, currentStatus: "online" | "offline") => {
    const nextStatus = currentStatus === "online" ? "offline" : "online";
    setTogglingId(kioskId);
    try {
      const res = await setKioskOnlineStatusAdmin(kioskId, nextStatus);
      if (!res.success) {
        showToast(res.error || "Could not update kiosk status.", "error");
        return;
      }
      const fresh = await fetchLiveKioskQr(kioskId);
      setLiveFeeds((prev) => ({ ...prev, [kioskId]: fresh }));
      showToast(`${kioskId} is now ${nextStatus}.`, "info");
    } finally {
      setTogglingId(null);
    }
  };

  // Filtered rack name-only stickers
  const filteredStands = useMemo(() => {
    return stands.filter((s) => {
      const matchBuilding = selectedBuilding === "ALL" || s.building === selectedBuilding;
      const matchQuery =
        !searchQuery.trim() ||
        s.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.building.toLowerCase().includes(searchQuery.toLowerCase());
      return matchBuilding && matchQuery;
    });
  }, [stands, selectedBuilding, searchQuery]);

  const progressPct = Math.max(0, Math.min(100, (remainingSeconds / 30) * 100));
  const ringCircumference = 2 * Math.PI * 20;
  const ringOffset = ringCircumference * (1 - progressPct / 100);

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6 pb-28 animate-fade-in text-slate-900 dark:text-slate-100">
      {/* Top Header & View Switch */}
      <div className="print:hidden space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={() => onNavigate("/campus")}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors border border-slate-200 dark:border-slate-700"
              title="Return to campus"
            >
              <ArrowLeft className="size-4" />
            </button>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-black font-display text-slate-900 dark:text-white tracking-tight">
                  Live QR Kiosks &amp; Rack Stickers
                </h1>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-sky-100 dark:bg-sky-950/60 border border-sky-300 dark:border-sky-500/40 text-sky-700 dark:text-sky-300">
                  3 Row Kiosks
                </span>
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-400 mt-0.5">
                Server-managed TOTP kiosks (30s HMAC rotation). Individual racks carry name stickers only.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setActiveTab("kiosks")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                  activeTab === "kiosks"
                    ? "bg-[#1d4ed8] text-white shadow"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                <QrCode className="size-3.5" />
                <span>Row Kiosks (3)</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("stickers")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                  activeTab === "stickers"
                    ? "bg-[#1d4ed8] text-white shadow"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                <Tag className="size-3.5" />
                <span>Name Stickers (150)</span>
              </button>
            </div>

            {activeTab === "stickers" && (
              <Button
                variant="primary"
                onClick={() => window.print()}
                leftIcon={<Printer className="size-4" />}
              >
                Print Stickers
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Primary View: Live Kiosk Management List */}
      {activeTab === "kiosks" ? (
        <div id="admin-kiosk-list" className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {KIOSK_IDS.map((kioskId) => {
            const def = KIOSK_DEFAULTS[kioskId];
            const meta = kioskMeta[kioskId];
            const live = liveFeeds[kioskId];
            const status = live?.status || meta?.status || "online";
            const name = live?.name || meta?.name || def.name;
            const refreshedAt = live?.refreshedAt || meta?.lastRefreshedAt || Date.now();
            const isOnline = status === "online";

            return (
              <Card
                key={kioskId}
                data-kiosk-id={kioskId}
                className="p-5 bg-white dark:bg-slate-900/95 border-slate-200 dark:border-slate-700/80 shadow-xl space-y-4 flex flex-col justify-between"
              >
                {/* Kiosk Header */}
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-sky-100 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-700/50">
                        Row {def.row}
                      </span>
                      <span className="text-[11px] font-mono text-slate-600 dark:text-slate-400">{kioskId}</span>
                    </div>
                    <h2 className="text-lg font-bold font-display text-slate-900 dark:text-white mt-1.5">
                      {name}
                    </h2>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${
                      isOnline
                        ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-700/60"
                        : "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-700/60"
                    }`}
                  >
                    <Radio className="size-3" />
                    <span className="capitalize">{status}</span>
                  </span>
                </div>

                {/* Live QR Preview + Countdown Ring */}
                <div className="flex items-center justify-between gap-4 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/70">
                  <div className="p-2 rounded-xl bg-white border border-slate-200 shadow-sm shrink-0">
                    {isOnline && live?.code ? (
                      <QrCodeSvg value={`PARKSHARK_KIOSK:${kioskId}:${live.code}`} size={108} />
                    ) : (
                      <div className="size-[108px] flex flex-col items-center justify-center text-center text-xs font-semibold text-slate-400 bg-slate-100 rounded">
                        <Power className="size-5 mb-1 text-rose-400" />
                        <span>{isOnline ? "Syncing..." : "Offline"}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex-1 flex flex-col items-center text-center space-y-1.5">
                    <div className="relative size-14 flex items-center justify-center">
                      <svg className="size-14 -rotate-90" viewBox="0 0 48 48">
                        <circle
                          cx="24"
                          cy="24"
                          r="20"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="4"
                          className="text-slate-200 dark:text-slate-700"
                        />
                        <circle
                          cx="24"
                          cy="24"
                          r="20"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="4"
                          strokeDasharray={ringCircumference}
                          strokeDashoffset={ringOffset}
                          strokeLinecap="round"
                          className={
                            remainingSeconds <= 5
                              ? "text-rose-500 transition-all duration-300"
                              : remainingSeconds <= 10
                                ? "text-amber-500 transition-all duration-300"
                                : "text-emerald-500 transition-all duration-300"
                          }
                        />
                      </svg>
                      <span className="absolute text-xs font-black font-mono text-slate-900 dark:text-white">
                        {remainingSeconds}s
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Refreshes in {remainingSeconds}s
                    </div>
                    <div className="text-[11px] font-mono text-sky-600 dark:text-sky-400">
                      {live?.code ? `Code: ${live.code}` : "—"}
                    </div>
                  </div>
                </div>

                {/* Timestamps & Metadata */}
                <div className="text-xs text-slate-600 dark:text-slate-400 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="size-3.5" />
                      <span>Last QR refreshed</span>
                    </span>
                    <span className="font-mono text-slate-900 dark:text-slate-200 font-semibold">
                      {new Date(refreshedAt).toLocaleTimeString()}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">
                    Hardware note: Simulated screen; maps 1:1 to ESP32 + OLED/e-paper unit.
                  </div>
                </div>

                {/* Actions: Rotate Secret + Status Toggle */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <Button
                    variant="outline"
                    size="sm"
                    isLoading={togglingId === kioskId}
                    onClick={() => void handleToggleStatus(kioskId, status)}
                    leftIcon={<Power className="size-3.5" />}
                    className="text-xs"
                  >
                    {isOnline ? "Set Offline" : "Set Online"}
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    isLoading={rotatingId === kioskId}
                    onClick={() => void handleRotateSecret(kioskId)}
                    leftIcon={<KeyRound className="size-3.5" />}
                    className="bg-sky-600 hover:bg-sky-500 text-xs font-semibold"
                  >
                    Rotate secret
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        /* Secondary View: Name-Only Rack Identification Stickers (Never contain unlock QRs) */
        <div className="space-y-4">
          <Card className="print:hidden p-3 bg-white/90 dark:bg-slate-900/90 border-slate-200 dark:border-slate-700/80 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 flex-wrap">
              {(["ALL", "AB1", "AB2", "AB3"] as const).map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setSelectedBuilding(b)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                    selectedBuilding === b
                      ? "bg-[#1d4ed8] text-white shadow-md"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700"
                  }`}
                >
                  {b === "ALL" ? "All Racks (150)" : `${b} Row (50)`}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-56">
              <Search className="size-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Filter stand (e.g. AB1-12)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </Card>

          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3 print:grid-cols-4 print:gap-3">
            {filteredStands.map((stand) => (
              <div
                key={stand.id}
                className="bg-white text-slate-900 rounded-xl p-3.5 border-2 border-slate-300 shadow-sm text-center print:break-inside-avoid print:border-black print:shadow-none"
              >
                <div className="text-[10px] font-bold uppercase tracking-widest text-sky-700 font-mono">
                  VIT SMART RACK
                </div>
                <div className="text-xl font-black font-display text-slate-900 my-1">
                  {stand.id}
                </div>
                <div className="text-[10px] text-slate-500 font-medium">
                  {stand.building} Section &bull; Slot #{stand.slot}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

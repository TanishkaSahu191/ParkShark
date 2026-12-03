import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Printer,
  QrCode,
  Search,
  ArrowLeft,
  AlertTriangle,
  KeyRound,
  Power,
  Clock,
  Tag,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { QrCodeSvg } from "@/components/ui/QrCodeSvg";
import { StatusPill } from "@/components/ui/StatusPill";
import { useAuthStore } from "@/store/useAuthStore";
import { useBikesStore } from "@/store/useBikesStore";
import { useUIStore } from "@/store/useUIStore";
import { createStandQRPayload } from "@/utils/qr";
import {
  fetchBatchStandLiveQrs,
  rotateKioskSecretAdmin,
  setKioskOnlineStatusAdmin,
  subscribeToKiosks,
  type KioskMetadataDoc,
  type StandLiveQrItem,
} from "@/services/kioskService";

interface AdminQrCodesScreenProps {
  onNavigate: (route: string) => void;
}

export const AdminQrCodesScreen: React.FC<AdminQrCodesScreenProps> = ({ onNavigate }) => {
  const { user } = useAuthStore();
  const { stands } = useBikesStore();
  const { showToast } = useUIStore();

  const [activeTab, setActiveTab] = useState<"live" | "printable">("live");
  const [selectedBuilding, setSelectedBuilding] = useState<"ALL" | "AB1" | "AB2" | "AB3">("AB1");
  const [searchQuery, setSearchQuery] = useState("");

  const [metaByStand, setMetaByStand] = useState<Record<string, KioskMetadataDoc>>({});
  const [liveByStand, setLiveByStand] = useState<Record<string, StandLiveQrItem>>({});
  const [refreshedAt, setRefreshedAt] = useState<number>(() => Math.floor(Date.now() / 30_000) * 30_000);
  const [rotatingId, setRotatingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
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
              The Stand QR Console is restricted to campus administrators with verified Firebase{" "}
              <code className="text-sky-700 dark:text-sky-300 font-semibold">admin</code> privileges.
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

  const syncBatch = useCallback(async (building: "ALL" | "AB1" | "AB2" | "AB3") => {
    try {
      const res = await fetchBatchStandLiveQrs({ building });
      setLiveByStand((prev) => ({ ...prev, ...res.stands }));
      setRefreshedAt(res.refreshedAt);
      setRemainingSeconds(res.remainingSeconds);
    } catch (err) {
      console.warn("[AdminQrCodes] Batch live QR fetch issue:", err);
    }
  }, []);

  useEffect(() => {
    const unsub = subscribeToKiosks((docs) => {
      const map: Record<string, KioskMetadataDoc> = {};
      for (const item of docs) {
        map[item.kioskId] = item;
      }
      setMetaByStand(map);
    });

    let lastWindow = Math.floor(Date.now() / 30_000);
    void syncBatch(selectedBuilding);

    const timer = setInterval(() => {
      const nowMs = Date.now();
      const win = Math.floor(nowMs / 30_000);
      const rem = Math.max(1, Math.min(30, Math.ceil((30_000 - (nowMs % 30_000)) / 1000)));
      setRemainingSeconds(rem);
      if (win !== lastWindow) {
        lastWindow = win;
        void syncBatch(selectedBuilding);
      }
    }, 1000);

    return () => {
      unsub();
      clearInterval(timer);
    };
  }, [selectedBuilding, syncBatch]);

  const handleRotateSecret = async (standId: string) => {
    setRotatingId(standId);
    try {
      const res = await rotateKioskSecretAdmin(standId);
      if (!res.success) {
        showToast(res.error || "Failed to rotate stand secret.", "error");
        return;
      }
      await syncBatch(selectedBuilding);
      showToast(res.message || `Secret rotated for Stand ${standId}`, "success");
    } catch (err: any) {
      showToast(err?.message || "Failed to rotate secret.", "error");
    } finally {
      setRotatingId(null);
    }
  };

  const handleToggleStatus = async (standId: string, currentStatus: "online" | "offline") => {
    const nextStatus = currentStatus === "online" ? "offline" : "online";
    setTogglingId(standId);
    try {
      const res = await setKioskOnlineStatusAdmin(standId, nextStatus);
      if (!res.success) {
        showToast(res.error || "Could not update stand QR status.", "error");
        return;
      }
      await syncBatch(selectedBuilding);
      showToast(`Stand ${standId} QR screen is now ${nextStatus}.`, "info");
    } finally {
      setTogglingId(null);
    }
  };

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
  const ringCircumference = 2 * Math.PI * 16;
  const ringOffset = ringCircumference * (1 - progressPct / 100);

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-5 pb-28 animate-fade-in text-slate-900 dark:text-slate-100">
      {/* Top Header & Global Countdown */}
      <div className="print:hidden space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={() => onNavigate("/campus")}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors border border-slate-200 dark:border-slate-700"
              title="Return to campus"
            >
              <ArrowLeft className="size-4" />
            </button>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-2xl font-black font-display text-slate-900 dark:text-white tracking-tight">
                  Live &amp; Printable Stand QRs
                </h1>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-sky-100 dark:bg-sky-950/60 border border-sky-300 dark:border-sky-500/40 text-sky-700 dark:text-sky-300">
                  150 Individual Stands
                </span>
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-400 mt-0.5">
                Every bicycle stand runs an independent 30s live HMAC QR screen plus printable unlock QR badges.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            {/* Synced 30s Global Timer Chip */}
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/95 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 shadow-sm">
              <div className="relative size-8 flex items-center justify-center shrink-0">
                <svg className="size-8 -rotate-90" viewBox="0 0 40 40">
                  <circle
                    cx="20"
                    cy="20"
                    r="16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3.5"
                    className="text-slate-200 dark:text-slate-700"
                  />
                  <circle
                    cx="20"
                    cy="20"
                    r="16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3.5"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                    strokeLinecap="round"
                    className={
                      remainingSeconds <= 5
                        ? "text-rose-500"
                        : remainingSeconds <= 10
                          ? "text-amber-500"
                          : "text-emerald-500"
                    }
                  />
                </svg>
                <span className="absolute text-[10px] font-black font-mono text-slate-900 dark:text-white">
                  {remainingSeconds}
                </span>
              </div>
              <div className="text-xs">
                <div className="font-bold text-slate-900 dark:text-white">
                  Refreshes in {remainingSeconds}s
                </div>
                <div className="text-[10px] font-mono text-slate-600 dark:text-slate-400 flex items-center gap-1">
                  <Clock className="size-2.5" />
                  <span>{new Date(refreshedAt).toLocaleTimeString()}</span>
                </div>
              </div>
            </div>

            {/* Mode Switch */}
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setActiveTab("live")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                  activeTab === "live"
                    ? "bg-[#1d4ed8] text-white shadow"
                    : "text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white"
                }`}
              >
                <QrCode className="size-3.5" />
                <span>Live 30s QRs</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("printable")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                  activeTab === "printable"
                    ? "bg-[#1d4ed8] text-white shadow"
                    : "text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white"
                }`}
              >
                <Tag className="size-3.5" />
                <span>Printable Badges</span>
              </button>
            </div>

            <Button
              variant="primary"
              onClick={() => window.print()}
              leftIcon={<Printer className="size-4" />}
            >
              Print QR Badges
            </Button>
          </div>
        </div>

        {/* Building Filter & Search Toolbar */}
        <Card className="p-3 bg-white/95 dark:bg-slate-900/90 border-slate-200 dark:border-slate-700/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            {(["AB1", "AB2", "AB3", "ALL"] as const).map((b) => (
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
                {b === "ALL" ? "All Stands (150)" : `${b} Row (50)`}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="size-4 text-slate-500 dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Filter stand (e.g. AB1-12)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>
        </Card>
      </div>

      {/* Stand QR Grid (Each Stand Has Independent Live & Printable QR) */}
      <div
        id="admin-stand-qr-grid"
        className={
          activeTab === "printable"
            ? "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 print:grid-cols-4 print:gap-3"
            : "grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 print:grid-cols-4 print:gap-3"
        }
      >
        {filteredStands.map((stand) => {
          const live = liveByStand[stand.id];
          const meta = metaByStand[stand.id];
          const qrOnline = (live?.status || meta?.status || "online") === "online";
          const qrValue =
            activeTab === "live" && live?.code
              ? `PARKSHARK_STAND:${stand.id}:${live.code}`
              : createStandQRPayload(stand.id);

          if (activeTab === "printable") {
            return (
              <div
                key={stand.id}
                data-stand-qr={stand.id}
                className="bg-white text-slate-900 rounded-2xl p-4 border-2 border-slate-300 shadow-sm text-center flex flex-col items-center gap-2 print:break-inside-avoid print:border-black print:shadow-none"
              >
                <div className="text-[10px] font-bold uppercase tracking-widest text-sky-700 font-mono">
                  VIT SMART RACK QR
                </div>
                <div className="p-2 rounded-xl bg-white border border-slate-200">
                  <QrCodeSvg value={createStandQRPayload(stand.id)} size={120} />
                </div>
                <div className="text-lg font-black font-display text-slate-900 leading-tight">
                  {stand.id}
                </div>
                <div className="text-[11px] text-slate-600 font-medium">
                  {stand.building} Section &bull; Slot #{stand.slot}
                </div>
              </div>
            );
          }

          return (
            <Card
              key={stand.id}
              data-stand-qr={stand.id}
              className="p-4 bg-white dark:bg-slate-900/95 border-slate-200 dark:border-slate-700/80 shadow-md flex flex-col justify-between gap-3 print:break-inside-avoid print:bg-white print:text-slate-900"
            >
              {/* Card Header */}
              <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-black text-base text-slate-900 dark:text-white">
                      {stand.id}
                    </span>
                    <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-sky-100 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300">
                      {stand.building}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">
                    Slot #{stand.slot}
                  </div>
                </div>
                <StatusPill status={stand.status} size="sm" />
              </div>

              {/* Live QR Box */}
              <div className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/70">
                <div className="p-1.5 rounded-lg bg-white border border-slate-200 shadow-xs shrink-0">
                  {qrOnline && live?.code ? (
                    <QrCodeSvg value={qrValue} size={92} />
                  ) : (
                    <div className="size-[92px] flex flex-col items-center justify-center text-center text-[11px] font-semibold text-slate-500 bg-slate-100 rounded">
                      <Power className="size-4 mb-1 text-rose-500" />
                      <span>{qrOnline ? "Syncing..." : "Offline"}</span>
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-1 text-[11px] font-bold">
                    <span
                      className={`size-2 rounded-full ${
                        qrOnline ? "bg-emerald-500" : "bg-rose-500"
                      }`}
                    />
                    <span className={qrOnline ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"}>
                      {qrOnline ? "Live QR Active" : "Screen Offline"}
                    </span>
                  </div>
                  <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                    Refreshes in {remainingSeconds}s
                  </div>
                  <div className="text-[10px] font-mono text-sky-700 dark:text-sky-400 truncate">
                    {live?.code ? live.code : "—"}
                  </div>
                </div>
              </div>

              {/* Per-Stand Admin Controls */}
              <div className="grid grid-cols-2 gap-1.5 print:hidden">
                <Button
                  variant="outline"
                  size="sm"
                  isLoading={togglingId === stand.id}
                  onClick={() => void handleToggleStatus(stand.id, qrOnline ? "online" : "offline")}
                  leftIcon={<Power className="size-3" />}
                  className="text-[11px] px-2 h-8"
                >
                  {qrOnline ? "Offline" : "Online"}
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  isLoading={rotatingId === stand.id}
                  onClick={() => void handleRotateSecret(stand.id)}
                  leftIcon={<KeyRound className="size-3" />}
                  className="bg-sky-600 hover:bg-sky-500 text-[11px] px-2 h-8 font-semibold"
                >
                  Rotate
                </Button>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
};

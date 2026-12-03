import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { mat } from "./materials";
import type { Slot } from "./world";
import { generateQrMatrix } from "@/components/ui/QrCodeSvg";
import { fetchBatchStandLiveQrs, type StandLiveQrItem } from "@/services/kioskService";
import { useKioskStore, type StandLiveScreenState } from "@/store/useKioskStore";
import { useBikesStore } from "@/store/useBikesStore";
import type { StandStatus } from "@/data/stands";

const SCREEN_W = 512;
const SCREEN_H = 310;

function getStatusColors(standStatus: StandStatus, online: boolean): {
  bg: string;
  fg: string;
  label: string;
} {
  if (!online) return { bg: "#334155", fg: "#fca5a5", label: "QR OFFLINE" };
  if (standStatus === "occupied") return { bg: "#7f1d1d", fg: "#fecaca", label: "OCCUPIED" };
  if (standStatus === "reserved") return { bg: "#78350f", fg: "#fde68a", label: "RESERVED" };
  if (standStatus === "maintenance") return { bg: "#374151", fg: "#d1d5db", label: "MAINT" };
  return { bg: "#064e3b", fg: "#6ee7b7", label: "FREE" };
}

function paintStandQrScreen(
  ctx: CanvasRenderingContext2D,
  standId: string,
  building: "AB1" | "AB2" | "AB3",
  standStatus: StandStatus,
  online: boolean,
  code: string | null,
  remainingSeconds: number
) {
  ctx.fillStyle = "#081224";
  ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);

  // Header strip
  ctx.fillStyle = "#0f223d";
  ctx.fillRect(0, 0, SCREEN_W, 46);
  ctx.fillStyle = "#38bdf8";
  ctx.fillRect(0, 43, SCREEN_W, 3);

  ctx.fillStyle = "#f8fafc";
  ctx.font = "900 22px monospace, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(`${standId}`, 14, 22);

  ctx.fillStyle = "#7dd3fc";
  ctx.font = "bold 13px sans-serif";
  ctx.fillText(`${building} LIVE QR`, 116, 22);

  // Status badge top right
  const badge = getStatusColors(standStatus, online);
  ctx.fillStyle = badge.bg;
  ctx.fillRect(SCREEN_W - 142, 9, 128, 26);
  ctx.fillStyle = badge.fg;
  ctx.font = "bold 13px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(badge.label, SCREEN_W - 78, 22);

  if (!online) {
    ctx.fillStyle = "#fca5a5";
    ctx.font = "bold 24px sans-serif";
    ctx.fillText("QR SCREEN OFFLINE", SCREEN_W / 2, 152);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "15px sans-serif";
    ctx.fillText("Use manual stand code or select another stand", SCREEN_W / 2, 186);
    return;
  }

  // Left: Dynamic per-stand QR code
  const qrSize = 192;
  const qrX = 22;
  const qrY = 60;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(qrX - 6, qrY - 6, qrSize + 12, qrSize + 12);

  const payload = `PARKSHARK_STAND:${standId}:${code || "LOADING"}`;
  const matrix = generateQrMatrix(payload);
  const mod = qrSize / matrix.length;
  ctx.fillStyle = "#090d16";
  for (let r = 0; r < matrix.length; r++) {
    for (let c = 0; c < matrix[r].length; c++) {
      if (matrix[r][c]) {
        ctx.fillRect(qrX + c * mod, qrY + r * mod, mod + 0.35, mod + 0.35);
      }
    }
  }

  // Right: Circular countdown ring & Refreshes in Ns
  const ringCx = 368;
  const ringCy = 136;
  const ringR = 46;
  const progress = Math.max(0, Math.min(1, remainingSeconds / 30));
  const ringColor =
    remainingSeconds <= 5 ? "#ef4444" : remainingSeconds <= 10 ? "#f59e0b" : "#22c55e";

  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(ringCx, ringCy, ringR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = ringColor;
  ctx.lineWidth = 10;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(
    ringCx,
    ringCy,
    ringR,
    -Math.PI / 2,
    -Math.PI / 2 + Math.PI * 2 * progress
  );
  ctx.stroke();

  ctx.fillStyle = "#f8fafc";
  ctx.font = "900 28px monospace";
  ctx.textAlign = "center";
  ctx.fillText(`${remainingSeconds}s`, ringCx, ringCy + 2);

  ctx.fillStyle = "#e2e8f0";
  ctx.font = "bold 16px sans-serif";
  ctx.fillText(`Refreshes in ${remainingSeconds}s`, ringCx, 208);

  ctx.fillStyle = "#38bdf8";
  ctx.font = "bold 13px monospace";
  ctx.fillText(code ? `${code.slice(0, 10)}...` : "SYNCING...", ringCx, 234);

  // Footer CTA bar
  ctx.fillStyle = "#0f223d";
  ctx.fillRect(0, SCREEN_H - 38, SCREEN_W, 38);
  ctx.fillStyle = "#e0f2fe";
  ctx.font = "bold 15px sans-serif";
  ctx.fillText("Press E or Tap Stand QR to Lock", SCREEN_W / 2, SCREEN_H - 19);
}

interface SingleStandQrHeadProps {
  slot: Slot;
  standStatus: StandStatus;
  liveItem?: StandLiveQrItem;
  remainingSeconds: number;
  isSelected: boolean;
}

const SingleStandQrHead: React.FC<SingleStandQrHeadProps> = ({
  slot,
  standStatus,
  liveItem,
  remainingSeconds,
  isSelected,
}) => {
  const selectStand = useBikesStore((s) => s.selectStand);
  const screenAsset = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = SCREEN_W;
    canvas.height = SCREEN_H;
    const ctx = canvas.getContext("2d");
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    return { canvas, ctx, tex };
  }, []);

  useEffect(() => {
    return () => {
      screenAsset.tex.dispose();
    };
  }, [screenAsset]);

  const online = liveItem?.status !== "offline";
  const code = liveItem?.code ?? null;

  useEffect(() => {
    if (!screenAsset.ctx) return;
    paintStandQrScreen(
      screenAsset.ctx,
      slot.id,
      slot.building,
      standStatus,
      online,
      code,
      remainingSeconds
    );
    screenAsset.tex.needsUpdate = true;
  }, [screenAsset, slot.id, slot.building, standStatus, online, code, remainingSeconds]);

  const markerZ = slot.z + slot.face * 0.44;
  const rotY = slot.face === 1 ? 0 : Math.PI;

  const handleTap = (e: any) => {
    e.stopPropagation();
    selectStand(slot.id);
    window.dispatchEvent(
      new CustomEvent("parkshark-stand-tap", {
        detail: { standId: slot.id, building: slot.building, code },
      })
    );
  };

  return (
    <group position={[slot.x, 1.32, markerZ]} rotation={[0, rotY, 0]} onPointerDown={handleTap}>
      {/* Compact OLED screen housing perched on the stand's stanchion (clears instanced backing completely) */}
      <mesh material={isSelected ? mat.rackSteel : mat.metalDark} castShadow>
        <boxGeometry args={[0.86, 0.52, 0.13]} />
      </mesh>
      {/* Front live QR display */}
      <mesh position={[0, 0, 0.068]}>
        <planeGeometry args={[0.80, 0.46]} />
        <meshBasicMaterial map={screenAsset.tex} toneMapped={false} />
      </mesh>
      {/* Back display so crisp and readable from both sides of row */}
      <mesh position={[0, 0, -0.068]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[0.80, 0.46]} />
        <meshBasicMaterial map={screenAsset.tex} toneMapped={false} />
      </mesh>
    </group>
  );
};

interface StandLiveQrScreensProps {
  nearbySlots: Slot[];
  standStatuses: Record<string, StandStatus>;
  selectedStandId: string | null;
}

export const StandLiveQrScreens: React.FC<StandLiveQrScreensProps> = ({
  nearbySlots,
  standStatuses,
  selectedStandId,
}) => {
  const setBatchScreens = useKioskStore((s) => s.setBatchScreens);
  const [liveMap, setLiveMap] = useState<Record<string, StandLiveQrItem>>({});
  const [remainingSeconds, setRemainingSeconds] = useState<number>(30);
  const lastFetchedWindowRef = useRef<number>(-1);
  const lastFetchedKeyRef = useRef<string>("");

  const nearbyKey = nearbySlots.map((s) => s.id).sort().join(",");

  useEffect(() => {
    if (!nearbyKey) {
      lastFetchedKeyRef.current = "";
      return;
    }

    const standIds = nearbyKey.split(",").filter(Boolean);
    let cancelled = false;

    const syncBatch = async () => {
      try {
        const res = await fetchBatchStandLiveQrs({ standIds });
        if (cancelled) return;
        lastFetchedWindowRef.current = res.windowIndex;
        lastFetchedKeyRef.current = nearbyKey;
        setRemainingSeconds(res.remainingSeconds);
        setLiveMap((prev) => ({ ...prev, ...res.stands }));

        const storePatch: Record<string, StandLiveScreenState> = {};
        for (const [id, item] of Object.entries(res.stands)) {
          storePatch[id] = {
            standId: id,
            row: item.row,
            status: item.status,
            code: item.code,
            remainingSeconds: res.remainingSeconds,
            refreshedAt: res.refreshedAt,
          };
        }
        setBatchScreens(storePatch);
      } catch (err) {
        console.warn("[StandLiveQrScreens] Batch QR sync issue:", err);
      }
    };

    const currentWindow = Math.floor(Date.now() / 30_000);
    if (
      lastFetchedKeyRef.current !== nearbyKey ||
      lastFetchedWindowRef.current !== currentWindow
    ) {
      void syncBatch();
    }

    const timer = setInterval(() => {
      const nowMs = Date.now();
      const win = Math.floor(nowMs / 30_000);
      const rem = Math.max(1, Math.min(30, Math.ceil((30_000 - (nowMs % 30_000)) / 1000)));
      setRemainingSeconds(rem);

      if (win !== lastFetchedWindowRef.current) {
        void syncBatch();
      }
    }, 1000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [nearbyKey, setBatchScreens]);

  if (nearbySlots.length === 0) return null;

  return (
    <group name="stand-live-qr-screens">
      {nearbySlots.map((slot) => (
        <SingleStandQrHead
          key={slot.id}
          slot={slot}
          standStatus={standStatuses[slot.id] || "available"}
          liveItem={liveMap[slot.id]}
          remainingSeconds={remainingSeconds}
          isSelected={slot.id === selectedStandId}
        />
      ))}
    </group>
  );
};

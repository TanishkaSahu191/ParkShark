import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { mat } from "./materials";
import { KIOSKS, type KioskSpec } from "./world";
import { useBikesStore } from "@/store/useBikesStore";
import { useKioskStore } from "@/store/useKioskStore";
import { fetchLiveKioskQr, type KioskId } from "@/services/kioskService";
import { generateQrMatrix } from "@/components/ui/QrCodeSvg";

const KIOSK_ACTIVE_RANGE_M = 18;
const SCREEN_W = 512;
const SCREEN_H = 340;

function paintKioskScreen(
  ctx: CanvasRenderingContext2D,
  spec: KioskSpec,
  code: string | null,
  remainingSeconds: number,
  status: "online" | "offline",
  isNear: boolean
) {
  // Deep slate housing background
  ctx.fillStyle = "#081224";
  ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);

  // Header strip
  ctx.fillStyle = "#0f223d";
  ctx.fillRect(0, 0, SCREEN_W, 50);
  ctx.fillStyle = "#38bdf8";
  ctx.fillRect(0, 47, SCREEN_W, 3);

  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 20px sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(`${spec.kioskId} • ${spec.row} Row`, 16, 24);

  // Simulated hardware badge on header right
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(SCREEN_W - 196, 10, 182, 28);
  ctx.fillStyle = status === "online" ? "#4ade80" : "#f87171";
  ctx.beginPath();
  ctx.arc(SCREEN_W - 182, 24, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#cbd5e1";
  ctx.font = "bold 13px sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("Live QR (simulated)", SCREEN_W - 170, 24);

  if (!isNear) {
    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 22px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Standby Mode", SCREEN_W / 2, 165);
    ctx.font = "16px sans-serif";
    ctx.fillStyle = "#64748b";
    ctx.fillText("Walk closer to view live QR code", SCREEN_W / 2, 200);
    return;
  }

  if (status === "offline") {
    ctx.fillStyle = "#fca5a5";
    ctx.font = "bold 26px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("KIOSK OFFLINE", SCREEN_W / 2, 170);
    ctx.font = "16px sans-serif";
    ctx.fillStyle = "#94a3b8";
    ctx.fillText("Please use another row kiosk or contact Admin", SCREEN_W / 2, 206);
    return;
  }

  // Left: Dynamic QR box refreshed every 30s
  const qrSize = 216;
  const qrX = 24;
  const qrY = 66;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(qrX - 8, qrY - 8, qrSize + 16, qrSize + 16);

  const payload = `PARKSHARK_KIOSK:${spec.kioskId}:${code || "LOADING"}`;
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

  // Right side: Circular countdown ring & "Refreshes in Ns"
  const ringCx = 382;
  const ringCy = 152;
  const ringR = 54;
  const progress = Math.max(0, Math.min(1, remainingSeconds / 30));
  const ringColor =
    remainingSeconds <= 5 ? "#ef4444" : remainingSeconds <= 10 ? "#f59e0b" : "#22c55e";

  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.arc(ringCx, ringCy, ringR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = ringColor;
  ctx.lineWidth = 11;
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
  ctx.font = "900 32px monospace";
  ctx.textAlign = "center";
  ctx.fillText(`${remainingSeconds}s`, ringCx, ringCy + 2);

  ctx.fillStyle = "#cbd5e1";
  ctx.font = "bold 17px sans-serif";
  ctx.fillText(`Refreshes in ${remainingSeconds}s`, ringCx, 234);

  ctx.fillStyle = "#38bdf8";
  ctx.font = "bold 14px monospace";
  ctx.fillText(code ? `CODE ${code.slice(0, 8)}...` : "SYNCING...", ringCx, 260);

  // Footer CTA bar
  ctx.fillStyle = "#0f223d";
  ctx.fillRect(0, SCREEN_H - 42, SCREEN_W, 42);
  ctx.fillStyle = "#e0f2fe";
  ctx.font = "bold 16px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("Press E or Tap Kiosk to Scan Row Stands", SCREEN_W / 2, SCREEN_H - 20);
}

interface SingleKioskProps {
  spec: KioskSpec;
}

const SingleKioskPillar: React.FC<SingleKioskProps> = ({ spec }) => {
  const playerPosition = useBikesStore((s) => s.playerPosition);
  const selectStand = useBikesStore((s) => s.selectStand);
  const stands = useBikesStore((s) => s.stands);
  const setScreenState = useKioskStore((s) => s.setScreenState);

  const isNear =
    Math.hypot(spec.x - playerPosition.x, spec.z - playerPosition.z) <= KIOSK_ACTIVE_RANGE_M;

  const [code, setCode] = useState<string | null>(null);
  const [status, setStatus] = useState<"online" | "offline">("online");
  const [remainingSeconds, setRemainingSeconds] = useState<number>(30);
  const lastFetchedWindowRef = useRef<number>(-1);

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

  // Fetch & tick 30s live QR ONLY while player is near this kiosk
  useEffect(() => {
    if (!isNear) {
      lastFetchedWindowRef.current = -1;
      return;
    }

    let cancelled = false;

    const syncFromServer = async () => {
      try {
        const res = await fetchLiveKioskQr(spec.kioskId as KioskId);
        if (cancelled) return;
        setCode(res.code);
        setStatus(res.status);
        setRemainingSeconds(res.remainingSeconds);
        lastFetchedWindowRef.current = res.windowIndex;
        setScreenState({
          kioskId: res.kioskId,
          row: res.row,
          status: res.status,
          code: res.code,
          remainingSeconds: res.remainingSeconds,
          refreshedAt: res.refreshedAt,
        });
      } catch (err) {
        console.warn(`[Kiosk ${spec.kioskId}] Live QR sync error:`, err);
      }
    };

    void syncFromServer();

    const timer = setInterval(() => {
      const nowMs = Date.now();
      const windowIdx = Math.floor(nowMs / 30_000);
      const rem = Math.max(1, Math.min(30, Math.ceil((30_000 - (nowMs % 30_000)) / 1000)));
      setRemainingSeconds(rem);

      if (windowIdx !== lastFetchedWindowRef.current) {
        void syncFromServer();
      } else {
        setScreenState({
          kioskId: spec.kioskId as KioskId,
          row: spec.row,
          status,
          code,
          remainingSeconds: rem,
          refreshedAt: windowIdx * 30_000,
        });
      }
    }, 1000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [isNear, spec.kioskId, spec.row, setScreenState, status, code]);

  // Repaint kiosk canvas texture when displayed data changes
  useEffect(() => {
    if (!screenAsset.ctx) return;
    paintKioskScreen(screenAsset.ctx, spec, code, remainingSeconds, status, isNear);
    screenAsset.tex.needsUpdate = true;
  }, [screenAsset, spec, code, remainingSeconds, status, isNear]);

  const handleTapKiosk = (e: any) => {
    e.stopPropagation();
    const rowStand = stands.find((s) => s.building === spec.row && s.status === "available");
    if (rowStand) {
      selectStand(rowStand.id);
    }
    window.dispatchEvent(
      new CustomEvent("parkshark-kiosk-tap", {
        detail: { kioskId: spec.kioskId, row: spec.row, code },
      })
    );
  };

  return (
    <group position={[spec.x, 0, spec.z]} rotation={[0, spec.yaw, 0]}>
      {/* Concrete base plinth */}
      <mesh position={[0, 0.08, 0]} material={mat.concrete} receiveShadow castShadow>
        <boxGeometry args={[0.72, 0.16, 0.72]} />
      </mesh>

      {/* Main vertical kiosk pillar */}
      <mesh position={[0, 0.82, 0]} material={mat.metalDark} castShadow receiveShadow>
        <boxGeometry args={[0.3, 1.32, 0.24]} />
      </mesh>

      {/* Subtle cyan vertical accent stripe on front of pillar */}
      <mesh position={[0, 0.82, 0.125]}>
        <boxGeometry args={[0.04, 1.05, 0.02]} />
        <meshStandardMaterial
          color="#38bdf8"
          emissive="#0284c7"
          emissiveIntensity={0.9}
        />
      </mesh>

      {/* Small ESP32 IoT antenna fin on back of top housing */}
      <mesh position={[0.24, 1.88, -0.06]} material={mat.rackSteel}>
        <cylinderGeometry args={[0.015, 0.022, 0.26, 8]} />
      </mesh>

      {/* Dual-sided top display housing & live screen (visible from approach & aisle sides) */}
      <group position={[0, 1.62, 0]} onPointerDown={handleTapKiosk}>
        <mesh material={mat.metal} castShadow>
          <boxGeometry args={[0.94, 0.64, 0.12]} />
        </mesh>
        <mesh position={[0, 0, 0.065]}>
          <planeGeometry args={[0.84, 0.56]} />
          <meshBasicMaterial map={screenAsset.tex} toneMapped={false} />
        </mesh>
        <mesh position={[0, 0, -0.065]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[0.84, 0.56]} />
          <meshBasicMaterial map={screenAsset.tex} toneMapped={false} />
        </mesh>
        {isNear && <pointLight position={[0, 0.45, 0]} color="#38bdf8" intensity={1.4} distance={4.5} />}
      </group>
    </group>
  );
};

export function KioskMachines() {
  return (
    <group name="row-live-qr-kiosks">
      {KIOSKS.map((spec) => (
        <SingleKioskPillar key={spec.kioskId} spec={spec} />
      ))}
    </group>
  );
}

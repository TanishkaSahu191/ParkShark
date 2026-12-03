import { httpsCallable } from "firebase/functions";
import { collection, onSnapshot, type Unsubscribe } from "firebase/firestore";
import { db, functions } from "./firebase";

export type KioskId = "KIOSK-AB1" | "KIOSK-AB2" | "KIOSK-AB3";
export type QrTargetId = string;

export interface LiveQrResponse {
  kioskId: string;
  standId?: string | null;
  name: string;
  row: "AB1" | "AB2" | "AB3";
  status: "online" | "offline";
  code: string | null;
  remainingSeconds: number;
  windowIndex: number;
  refreshedAt: number;
}

export interface StandLiveQrItem {
  standId: string;
  row: "AB1" | "AB2" | "AB3";
  status: "online" | "offline";
  code: string | null;
  rotatedAt?: number;
}

export interface BatchLiveQrResponse {
  stands: Record<string, StandLiveQrItem>;
  windowIndex: number;
  remainingSeconds: number;
  refreshedAt: number;
}

export interface VerifyScanResult {
  success: boolean;
  scanSessionId?: string;
  kioskId: string;
  row: "AB1" | "AB2" | "AB3";
  standId?: string | null;
  expiresAt?: number;
  error?: string;
}

export interface KioskMetadataDoc {
  kioskId: string;
  standId?: string | null;
  name: string;
  row: "AB1" | "AB2" | "AB3";
  status: "online" | "offline";
  lastRefreshedAt: number;
  rotatedAt?: number;
}

export async function fetchStandLiveQr(standId: string): Promise<LiveQrResponse> {
  const fn = httpsCallable<{ standId: string }, LiveQrResponse>(functions, "getLiveQr");
  const result = await fn({ standId });
  return result.data;
}

export async function fetchBatchStandLiveQrs(
  params: { standIds?: string[]; building?: "ALL" | "AB1" | "AB2" | "AB3" }
): Promise<BatchLiveQrResponse> {
  const fn = httpsCallable<
    { standIds?: string[]; building?: "ALL" | "AB1" | "AB2" | "AB3" },
    BatchLiveQrResponse
  >(functions, "getLiveQr");
  const result = await fn(params);
  return result.data;
}

export async function fetchLiveKioskQr(kioskId: string): Promise<LiveQrResponse> {
  const fn = httpsCallable<{ kioskId?: string; standId?: string }, LiveQrResponse>(
    functions,
    "getLiveQr"
  );
  const result = await fn(kioskId.startsWith("KIOSK-") ? { kioskId } : { standId: kioskId });
  return result.data;
}

export async function verifyStandLiveScan(
  standId: string,
  code: string
): Promise<VerifyScanResult> {
  try {
    const fn = httpsCallable<{ standId: string; code: string }, VerifyScanResult>(
      functions,
      "verifyScan"
    );
    const result = await fn({ standId, code });
    return result.data;
  } catch (err: any) {
    return {
      success: false,
      kioskId: standId,
      standId,
      row: standId.slice(0, 3) as "AB1" | "AB2" | "AB3",
      error: err?.message || "QR expired, please scan again",
    };
  }
}

export async function verifyKioskScan(
  targetId: string,
  code: string,
  standId?: string
): Promise<VerifyScanResult> {
  try {
    const fn = httpsCallable<
      { kioskId?: string; code: string; standId?: string },
      VerifyScanResult
    >(functions, "verifyScan");
    const payload = targetId.startsWith("KIOSK-")
      ? { kioskId: targetId, code, ...(standId ? { standId } : {}) }
      : { standId: targetId, code };
    const result = await fn(payload);
    return result.data;
  } catch (err: any) {
    return {
      success: false,
      kioskId: targetId,
      row: (targetId.startsWith("KIOSK-") ? targetId.replace("KIOSK-", "") : targetId.slice(0, 3)) as
        | "AB1"
        | "AB2"
        | "AB3",
      error: err?.message || "QR expired, please scan again",
    };
  }
}

export async function rotateKioskSecretAdmin(
  targetId: string
): Promise<{ success: boolean; kioskId: string; rotatedAt?: number; message?: string; error?: string }> {
  try {
    const fn = httpsCallable<
      { kioskId?: string; standId?: string },
      { success: boolean; kioskId: string; rotatedAt: number; message: string }
    >(functions, "rotateKioskSecret");
    const payload = targetId.startsWith("KIOSK-") ? { kioskId: targetId } : { standId: targetId };
    const result = await fn(payload);
    return result.data;
  } catch (err: any) {
    return {
      success: false,
      kioskId: targetId,
      error: err?.message || "Failed to rotate stand QR secret.",
    };
  }
}

export async function setKioskOnlineStatusAdmin(
  targetId: string,
  status: "online" | "offline"
): Promise<{ success: boolean; error?: string }> {
  try {
    const fn = httpsCallable<
      { kioskId?: string; standId?: string; status: "online" | "offline" },
      { success: boolean }
    >(functions, "updateKioskStatus");
    const payload = targetId.startsWith("KIOSK-")
      ? { kioskId: targetId, status }
      : { standId: targetId, status };
    const result = await fn(payload);
    return result.data;
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to update stand QR status." };
  }
}

export function subscribeToKiosks(onUpdate: (kiosks: KioskMetadataDoc[]) => void): Unsubscribe {
  return onSnapshot(
    collection(db, "kiosks"),
    (snap) => {
      const items: KioskMetadataDoc[] = [];
      snap.forEach((d) => {
        const data = d.data() as Partial<KioskMetadataDoc>;
        items.push({
          kioskId: data.kioskId || d.id,
          standId: data.standId ?? null,
          name: data.name || `Stand ${d.id}`,
          row: (data.row || d.id.replace("KIOSK-", "").slice(0, 3)) as "AB1" | "AB2" | "AB3",
          status: data.status === "offline" ? "offline" : "online",
          lastRefreshedAt: typeof data.lastRefreshedAt === "number" ? data.lastRefreshedAt : Date.now(),
          rotatedAt: typeof data.rotatedAt === "number" ? data.rotatedAt : undefined,
        });
      });
      onUpdate(items);
    },
    () => {
      onUpdate([]);
    }
  );
}

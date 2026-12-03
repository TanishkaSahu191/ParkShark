import { httpsCallable } from "firebase/functions";
import { collection, onSnapshot, type Unsubscribe } from "firebase/firestore";
import { db, functions } from "./firebase";

export type KioskId = "KIOSK-AB1" | "KIOSK-AB2" | "KIOSK-AB3";

export interface LiveQrResponse {
  kioskId: KioskId;
  name: string;
  row: "AB1" | "AB2" | "AB3";
  status: "online" | "offline";
  code: string | null;
  remainingSeconds: number;
  windowIndex: number;
  refreshedAt: number;
}

export interface VerifyScanResult {
  success: boolean;
  scanSessionId?: string;
  kioskId: KioskId;
  row: "AB1" | "AB2" | "AB3";
  standId?: string | null;
  expiresAt?: number;
  error?: string;
}

export interface KioskMetadataDoc {
  kioskId: KioskId;
  name: string;
  row: "AB1" | "AB2" | "AB3";
  status: "online" | "offline";
  lastRefreshedAt: number;
  rotatedAt?: number;
}

export async function fetchLiveKioskQr(kioskId: KioskId): Promise<LiveQrResponse> {
  const fn = httpsCallable<{ kioskId: KioskId }, LiveQrResponse>(functions, "getLiveQr");
  const result = await fn({ kioskId });
  return result.data;
}

export async function verifyKioskScan(
  kioskId: KioskId,
  code: string,
  standId?: string
): Promise<VerifyScanResult> {
  try {
    const fn = httpsCallable<
      { kioskId: KioskId; code: string; standId?: string },
      VerifyScanResult
    >(functions, "verifyScan");
    const result = await fn({ kioskId, code, ...(standId ? { standId } : {}) });
    return result.data;
  } catch (err: any) {
    return {
      success: false,
      kioskId,
      row: kioskId.replace("KIOSK-", "") as "AB1" | "AB2" | "AB3",
      error: err?.message || "QR expired, please scan again",
    };
  }
}

export async function rotateKioskSecretAdmin(
  kioskId: KioskId
): Promise<{ success: boolean; kioskId: KioskId; rotatedAt?: number; message?: string; error?: string }> {
  try {
    const fn = httpsCallable<
      { kioskId: KioskId },
      { success: boolean; kioskId: KioskId; rotatedAt: number; message: string }
    >(functions, "rotateKioskSecret");
    const result = await fn({ kioskId });
    return result.data;
  } catch (err: any) {
    return {
      success: false,
      kioskId,
      error: err?.message || "Failed to rotate kiosk secret.",
    };
  }
}

export async function setKioskOnlineStatusAdmin(
  kioskId: KioskId,
  status: "online" | "offline"
): Promise<{ success: boolean; error?: string }> {
  try {
    const fn = httpsCallable<{ kioskId: KioskId; status: "online" | "offline" }, { success: boolean }>(
      functions,
      "updateKioskStatus"
    );
    const result = await fn({ kioskId, status });
    return result.data;
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to update kiosk status." };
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
          kioskId: (data.kioskId || d.id) as KioskId,
          name: data.name || `${d.id} Row Kiosk`,
          row: (data.row || d.id.replace("KIOSK-", "")) as "AB1" | "AB2" | "AB3",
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

import { create } from "zustand";
import type { KioskId } from "@/services/kioskService";

export interface KioskScreenState {
  kioskId: KioskId;
  row: "AB1" | "AB2" | "AB3";
  status: "online" | "offline";
  code: string | null;
  remainingSeconds: number;
  refreshedAt: number;
}

interface KioskStoreState {
  screens: Partial<Record<KioskId, KioskScreenState>>;
  pendingScanSession: {
    scanSessionId: string;
    kioskId: KioskId;
    row: "AB1" | "AB2" | "AB3";
    expiresAt: number;
  } | null;
  setScreenState: (screen: KioskScreenState) => void;
  setPendingScanSession: (
    session: {
      scanSessionId: string;
      kioskId: KioskId;
      row: "AB1" | "AB2" | "AB3";
      expiresAt: number;
    } | null
  ) => void;
}

export const useKioskStore = create<KioskStoreState>((set) => ({
  screens: {},
  pendingScanSession: null,

  setScreenState: (screen) =>
    set((state) => ({
      screens: {
        ...state.screens,
        [screen.kioskId]: screen,
      },
    })),

  setPendingScanSession: (pendingScanSession) => set({ pendingScanSession }),
}));

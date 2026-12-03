import { create } from "zustand";

export interface StandLiveScreenState {
  standId: string;
  row: "AB1" | "AB2" | "AB3";
  status: "online" | "offline";
  code: string | null;
  remainingSeconds: number;
  refreshedAt: number;
}

export interface PendingScanSession {
  scanSessionId: string;
  standId: string;
  row: "AB1" | "AB2" | "AB3";
  expiresAt: number;
}

interface KioskStoreState {
  screens: Record<string, StandLiveScreenState>;
  pendingScanSession: PendingScanSession | null;
  setScreenState: (screen: StandLiveScreenState) => void;
  setBatchScreens: (screens: Record<string, StandLiveScreenState>) => void;
  setPendingScanSession: (session: PendingScanSession | null) => void;
}

export const useKioskStore = create<KioskStoreState>((set) => ({
  screens: {},
  pendingScanSession: null,

  setScreenState: (screen) =>
    set((state) => ({
      screens: {
        ...state.screens,
        [screen.standId]: screen,
      },
    })),

  setBatchScreens: (batch) =>
    set((state) => ({
      screens: {
        ...state.screens,
        ...batch,
      },
    })),

  setPendingScanSession: (pendingScanSession) => set({ pendingScanSession }),
}));

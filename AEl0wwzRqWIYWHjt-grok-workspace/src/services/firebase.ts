import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import { getAuth, connectAuthEmulator, type Auth } from "firebase/auth";
import { getDatabase, connectDatabaseEmulator, type Database } from "firebase/database";
import { getFirestore, connectFirestoreEmulator, type Firestore } from "firebase/firestore";
import { getFunctions, connectFunctionsEmulator, type Functions } from "firebase/functions";
import { resolveFirebaseEnv } from "@/utils/firebaseEnv";

const envMeta = (import.meta.env || {}) as Record<string, string | boolean | undefined>;
const isProdBuild = Boolean(import.meta.env?.PROD);

export const firebaseEnv = resolveFirebaseEnv(envMeta, isProdBuild);
export const isEmulatorMode: boolean = firebaseEnv.useEmulator;
export const firebaseConfigError: string | null = firebaseEnv.configError;

if (firebaseConfigError) {
  console.error(`[Firebase Config Error] ${firebaseConfigError}`);
}

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let rtdbInstance: Database | null = null;
let dbInstance: Firestore | null = null;
let functionsInstance: Functions | null = null;

// Initialize Firebase only when required configuration keys are present (no silent fallback keys)
if (firebaseEnv.isConfigured) {
  appInstance = getApps().length ? getApp() : initializeApp(firebaseEnv.config);
  authInstance = getAuth(appInstance);
  rtdbInstance = getDatabase(appInstance);
  dbInstance = getFirestore(appInstance);
  functionsInstance = getFunctions(appInstance);

  // Guard strictly with !import.meta.env.PROD && VITE_USE_EMULATOR === "true"
  if (typeof window !== "undefined" && isEmulatorMode) {
    const authHost = import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_HOST || "http://127.0.0.1:9099";
    const rtdbHost = import.meta.env.VITE_FIREBASE_DATABASE_EMULATOR_HOST || "127.0.0.1";
    const rtdbPort = Number(import.meta.env.VITE_FIREBASE_DATABASE_EMULATOR_PORT) || 9000;
    const firestoreHost = import.meta.env.VITE_FIREBASE_FIRESTORE_EMULATOR_HOST || "127.0.0.1";
    const firestorePort = Number(import.meta.env.VITE_FIREBASE_FIRESTORE_EMULATOR_PORT) || 8085;
    const functionsHost = import.meta.env.VITE_FIREBASE_FUNCTIONS_EMULATOR_HOST || "127.0.0.1";
    const functionsPort = Number(import.meta.env.VITE_FIREBASE_FUNCTIONS_EMULATOR_PORT) || 5001;

    try {
      connectAuthEmulator(authInstance, authHost, { disableWarnings: true });
      connectDatabaseEmulator(rtdbInstance, rtdbHost, rtdbPort);
      connectFirestoreEmulator(dbInstance, firestoreHost, firestorePort);
      connectFunctionsEmulator(functionsInstance, functionsHost, functionsPort);
      console.info(
        "[Firebase] EMULATOR MODE active (Auth: 9099, RTDB: 9000, Firestore: 8085, Functions: 5001)"
      );
    } catch (err) {
      console.warn("[Firebase] Emulator connection skipped or already initialized:", err);
    }
  }
}

export const app = appInstance as FirebaseApp;
export const auth = authInstance as Auth;
export const rtdb = rtdbInstance as Database;
export const db = dbInstance as Firestore;
export const functions = functionsInstance as Functions;

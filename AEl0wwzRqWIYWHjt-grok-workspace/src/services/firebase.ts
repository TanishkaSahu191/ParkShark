import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import { getAuth, connectAuthEmulator, type Auth } from "firebase/auth";
import { getDatabase, connectDatabaseEmulator, type Database } from "firebase/database";
import { getFirestore, connectFirestoreEmulator, type Firestore } from "firebase/firestore";
import { getFunctions, connectFunctionsEmulator, type Functions } from "firebase/functions";

const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID || "parkshark-vit";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "demo-parkshark-key",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "parkshark-vit.firebaseapp.com",
  databaseURL:
    import.meta.env.VITE_FIREBASE_DATABASE_URL ||
    `https://${projectId}-default-rtdb.firebaseio.com`,
  projectId,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "parkshark-vit.appspot.com",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "123456789012",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:123456789012:web:abcdef1234567890",
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || "",
};

export const app: FirebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);

export const auth: Auth = getAuth(app);
export const rtdb: Database = getDatabase(app);
export const db: Firestore = getFirestore(app);
export const functions: Functions = getFunctions(app);

// Configure emulators if running locally in emulator mode
const useEmulator = import.meta.env.VITE_USE_FIREBASE_EMULATOR === "true";

if (typeof window !== "undefined" && useEmulator) {
  const authHost = import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_HOST || "http://127.0.0.1:9099";
  const rtdbHost = import.meta.env.VITE_FIREBASE_DATABASE_EMULATOR_HOST || "127.0.0.1";
  const rtdbPort = Number(import.meta.env.VITE_FIREBASE_DATABASE_EMULATOR_PORT) || 9000;
  const firestoreHost = import.meta.env.VITE_FIREBASE_FIRESTORE_EMULATOR_HOST || "127.0.0.1";
  const firestorePort = Number(import.meta.env.VITE_FIREBASE_FIRESTORE_EMULATOR_PORT) || 8085;
  const functionsHost = import.meta.env.VITE_FIREBASE_FUNCTIONS_EMULATOR_HOST || "127.0.0.1";
  const functionsPort = Number(import.meta.env.VITE_FIREBASE_FUNCTIONS_EMULATOR_PORT) || 5001;

  try {
    connectAuthEmulator(auth, authHost, { disableWarnings: true });
    connectDatabaseEmulator(rtdb, rtdbHost, rtdbPort);
    connectFirestoreEmulator(db, firestoreHost, firestorePort);
    connectFunctionsEmulator(functions, functionsHost, functionsPort);
    console.info(
      "[Firebase] Connected to local Firebase emulators (Auth: 9099, RTDB: 9000, Firestore: 8085, Functions: 5001)"
    );
  } catch (err) {
    console.warn("[Firebase] Emulator connection skipped or already initialized:", err);
  }
}

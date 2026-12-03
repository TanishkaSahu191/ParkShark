#!/usr/bin/env node
/**
 * Starts Vite in Firebase Emulator mode (`VITE_USE_EMULATOR=true`) for local testing.
 * Keeps `.env.local` untouched (empty or pointing at real Firebase for `npm run dev`).
 */
import { spawn } from "node:child_process";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { mergeAppEnv, readAppEnv } from "./with-app-env.mjs";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const binDir = join(root, "node_modules", ".bin");
const pathKey = Object.keys(process.env).find((k) => k.toUpperCase() === "PATH") || "PATH";

const emulatorDefaults = {
  VITE_USE_EMULATOR: "true",
  VITE_FIREBASE_API_KEY: "emulator-local-key",
  VITE_FIREBASE_AUTH_DOMAIN: "parkshark-vit.firebaseapp.com",
  VITE_FIREBASE_PROJECT_ID: "parkshark-vit",
  VITE_FIREBASE_STORAGE_BUCKET: "parkshark-vit.appspot.com",
  VITE_FIREBASE_MESSAGING_SENDER_ID: "000000000000",
  VITE_FIREBASE_APP_ID: "1:000000000000:web:emulator",
  VITE_FIREBASE_DATABASE_URL: "https://parkshark-vit-default-rtdb.firebaseio.com",
  VITE_COLLEGE_DOMAIN: "vitbhopal.ac.in",
  VITE_FIREBASE_AUTH_EMULATOR_HOST: "http://127.0.0.1:9099",
  VITE_FIREBASE_DATABASE_EMULATOR_HOST: "127.0.0.1",
  VITE_FIREBASE_DATABASE_EMULATOR_PORT: "9000",
  VITE_FIREBASE_FIRESTORE_EMULATOR_HOST: "127.0.0.1",
  VITE_FIREBASE_FIRESTORE_EMULATOR_PORT: "8085",
  VITE_FIREBASE_FUNCTIONS_EMULATOR_HOST: "127.0.0.1",
  VITE_FIREBASE_FUNCTIONS_EMULATOR_PORT: "5001",
};

const env = mergeAppEnv(readAppEnv(root), {
  ...emulatorDefaults,
  ...process.env,
  VITE_USE_EMULATOR: "true",
  [pathKey]: `${binDir}${delimiter}${process.env[pathKey] || ""}`,
});

const child = spawn("vite", ["dev", "--host", "0.0.0.0", "--port", "8080"], {
  stdio: "inherit",
  env,
  shell: process.platform === "win32",
});

for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(sig, () => child.kill(sig));
}

child.on("exit", (code) => {
  process.exit(code ?? 0);
});

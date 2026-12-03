export const REQUIRED_FIREBASE_ENV_KEYS = [
  "VITE_FIREBASE_API_KEY",
  "VITE_FIREBASE_AUTH_DOMAIN",
  "VITE_FIREBASE_PROJECT_ID",
  "VITE_FIREBASE_STORAGE_BUCKET",
  "VITE_FIREBASE_MESSAGING_SENDER_ID",
  "VITE_FIREBASE_APP_ID",
  "VITE_FIREBASE_DATABASE_URL",
] as const;

export interface ResolvedFirebaseEnv {
  config: {
    apiKey: string;
    authDomain: string;
    projectId: string;
    storageBucket: string;
    messagingSenderId: string;
    appId: string;
    databaseURL: string;
    measurementId?: string;
  };
  useEmulator: boolean;
  isConfigured: boolean;
  missingKeys: string[];
  configError: string | null;
}

/**
 * Resolve Firebase Web SDK settings strictly from Vite environment variables.
 * - Never falls back to hardcoded keys in source code.
 * - Production builds (`isProd === true`) strictly ignore `VITE_USE_EMULATOR=true`.
 */
export function resolveFirebaseEnv(
  env: Record<string, string | boolean | undefined>,
  isProd: boolean
): ResolvedFirebaseEnv {
  const rawUseEmulator = String(env.VITE_USE_EMULATOR ?? "false").trim().toLowerCase();
  const useEmulator = !isProd && rawUseEmulator === "true";

  const missingKeys: string[] = [];
  for (const key of REQUIRED_FIREBASE_ENV_KEYS) {
    const val = env[key];
    if (typeof val !== "string" || !val.trim()) {
      missingKeys.push(key);
    }
  }

  const isConfigured = missingKeys.length === 0;
  const configError = isConfigured
    ? null
    : `Firebase configuration is incomplete. Missing environment variable(s): ${missingKeys.join(
        ", "
      )}. Copy .env.example to .env.local and fill in your Firebase Web App config (or run "npm run dev:emulator" for local testing).`;

  return {
    config: {
      apiKey: typeof env.VITE_FIREBASE_API_KEY === "string" ? env.VITE_FIREBASE_API_KEY.trim() : "",
      authDomain:
        typeof env.VITE_FIREBASE_AUTH_DOMAIN === "string" ? env.VITE_FIREBASE_AUTH_DOMAIN.trim() : "",
      projectId:
        typeof env.VITE_FIREBASE_PROJECT_ID === "string" ? env.VITE_FIREBASE_PROJECT_ID.trim() : "",
      storageBucket:
        typeof env.VITE_FIREBASE_STORAGE_BUCKET === "string"
          ? env.VITE_FIREBASE_STORAGE_BUCKET.trim()
          : "",
      messagingSenderId:
        typeof env.VITE_FIREBASE_MESSAGING_SENDER_ID === "string"
          ? env.VITE_FIREBASE_MESSAGING_SENDER_ID.trim()
          : "",
      appId: typeof env.VITE_FIREBASE_APP_ID === "string" ? env.VITE_FIREBASE_APP_ID.trim() : "",
      databaseURL:
        typeof env.VITE_FIREBASE_DATABASE_URL === "string"
          ? env.VITE_FIREBASE_DATABASE_URL.trim()
          : "",
      measurementId:
        typeof env.VITE_FIREBASE_MEASUREMENT_ID === "string"
          ? env.VITE_FIREBASE_MEASUREMENT_ID.trim()
          : "",
    },
    useEmulator,
    isConfigured,
    missingKeys,
    configError,
  };
}

/**
 * CLI script to grant (or revoke) Firebase custom claim `admin: true` by user email.
 *
 * Usage (Production with GOOGLE_APPLICATION_CREDENTIALS set):
 *   node scripts/setAdmin.js admin.name@vitbhopal.ac.in
 *
 * Usage (Firebase Auth Emulator):
 *   FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 GCLOUD_PROJECT=parkshark-vit node scripts/setAdmin.js admin.name@vitbhopal.ac.in
 *
 * To revoke admin privileges:
 *   node scripts/setAdmin.js admin.name@vitbhopal.ac.in --revoke
 */

import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const functionsPkgPath = path.resolve(__dirname, "../functions/package.json");
const requireFromFunctions = createRequire(functionsPkgPath);

let admin;
try {
  admin = requireFromFunctions("firebase-admin");
} catch {
  const requireLocal = createRequire(import.meta.url);
  admin = requireLocal("firebase-admin");
}

const COLLEGE_DOMAIN = (process.env.COLLEGE_DOMAIN || "vitbhopal.ac.in").trim().toLowerCase();

async function main() {
  const args = process.argv.slice(2);
  const emailArg = args.find((a) => !a.startsWith("--"));
  const revoke = args.includes("--revoke");

  if (!emailArg) {
    console.error("Usage: node scripts/setAdmin.js <email@vitbhopal.ac.in> [--revoke]");
    process.exit(1);
  }

  const email = emailArg.trim().toLowerCase();
  if (!email.endsWith(`@${COLLEGE_DOMAIN}`)) {
    console.error(`Rejected: '${email}' is not a college email (@${COLLEGE_DOMAIN}).`);
    process.exit(1);
  }

  if (!admin.apps.length) {
    admin.initializeApp({
      projectId:
        process.env.GCLOUD_PROJECT ||
        process.env.GOOGLE_CLOUD_PROJECT ||
        process.env.VITE_FIREBASE_PROJECT_ID ||
        "parkshark-vit",
    });
  }

  const user = await admin.auth().getUserByEmail(email);
  const existingClaims = user.customClaims || {};
  const nextClaims = revoke
    ? { ...existingClaims, admin: false }
    : { ...existingClaims, admin: true };

  await admin.auth().setCustomUserClaims(user.uid, nextClaims);

  console.log(
    revoke
      ? `Revoked admin claim for ${email} (uid: ${user.uid}).`
      : `Granted admin: true custom claim to ${email} (uid: ${user.uid}).`
  );
  console.log("Note: The user must sign out and sign back in for the refreshed ID token to take effect.");
}

main().catch((err) => {
  console.error("Failed to update admin claim:", err.message || err);
  process.exit(1);
});

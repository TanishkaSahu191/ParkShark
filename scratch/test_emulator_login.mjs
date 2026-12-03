import { createRequire } from "node:module";
import path from "node:path";
import assert from "node:assert/strict";
import { execSync } from "node:child_process";

const require = createRequire(
  path.resolve("AEl0wwzRqWIYWHjt-grok-workspace/package.json")
);
const { chromium } = require("playwright");

async function signInViaEmulatorPopup(page, email, displayName) {
  const popupPromise = page.waitForEvent("popup", { timeout: 15000 });
  await page.click("#google-signin-button");
  const popup = await popupPromise;
  await popup.waitForLoadState("domcontentloaded");
  await popup.waitForTimeout(800);

  // Firebase Auth Emulator UI: check if email already exists or click "Add new account"
  const addAccountBtn = popup.getByRole("button", { name: /Add new account/i });
  if ((await addAccountBtn.count()) > 0) {
    await addAccountBtn.click();
    await popup.waitForTimeout(400);
  }

  // Fill Email & Display Name in Auth Emulator popup
  const emailInput = popup.locator('#email-input, input[type="email"], input[placeholder*="email" i]').first();
  if ((await emailInput.count()) > 0) {
    await emailInput.fill(email);
    const nameInput = popup.locator('#display-name-input, input[placeholder*="name" i]').first();
    if ((await nameInput.count()) > 0) {
      await nameInput.fill(displayName);
    }
    const submitBtn = popup.getByRole("button", { name: /Sign in with Google/i }).first();
    await submitBtn.click();
  } else {
    // Fallback: click existing account button matching email
    const existingAcct = popup.getByText(email).first();
    await existingAcct.click();
  }
}

async function main() {
  let browser;
  for (const ch of ["chrome", "msedge"]) {
    try {
      browser = await chromium.launch({
        channel: ch,
        headless: true,
        args: ["--enable-webgl", "--ignore-gpu-blocklist"],
      });
      console.log("Using browser:", ch);
      break;
    } catch {
      // try next
    }
  }
  if (!browser) throw new Error("No Chrome or Edge found");

  try {
    const context = await browser.newContext({ viewport: { width: 1536, height: 864 } });
    const page = await context.newPage();

    await page.goto("http://localhost:8080/login", { waitUntil: "load" });
    await page.waitForSelector("#google-signin-button", { timeout: 15000 });

    // Test 1: Non-college Gmail account must be rejected immediately
    console.log("Testing non-college email rejection (outsider@gmail.com)...");
    await signInViaEmulatorPopup(page, "outsider@gmail.com", "External User");
    const errBox = page.locator("#auth-error-message");
    await errBox.waitFor({ state: "visible", timeout: 15000 });
    const errText = await errBox.textContent();
    assert.match(errText || "", /Please sign in with your VIT Bhopal college email/i);
    console.log("PASS Test 1: Rejected outsider@gmail.com ->", errText?.trim());

    // Test 2: Verified college Google account logs in & parses roll number
    console.log("Testing college email login (tanishka.25bce10056@vitbhopal.ac.in)...");
    await signInViaEmulatorPopup(page, "tanishka.25bce10056@vitbhopal.ac.in", "Tanishka Sahu");
    await page.waitForSelector("#user-greeting", { timeout: 20000 });
    const greeting = await page.locator("#user-greeting").textContent();
    assert.match(greeting || "", /Tanishka Sahu/i);
    console.log("PASS Test 2: Logged in ->", greeting?.trim());

    // Test 3: Refresh persistence (onAuthStateChanged keeps user logged in)
    await page.reload({ waitUntil: "load" });
    await page.waitForSelector("#user-greeting", { timeout: 15000 });
    console.log("PASS Test 3: Session persisted across browser reload");

    // Test 4: Grant admin custom claim via scripts/setAdmin.js and verify Admin Portal unlocks after re-login
    console.log("Granting admin claim via scripts/setAdmin.js...");
    execSync("node scripts/setAdmin.js tanishka.25bce10056@vitbhopal.ac.in", {
      cwd: path.resolve("AEl0wwzRqWIYWHjt-grok-workspace"),
      env: {
        ...process.env,
        FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
        GCLOUD_PROJECT: "parkshark-vit",
      },
      stdio: "inherit",
    });

    await page.click("#logout-button");
    await page.waitForSelector("#google-signin-button", { timeout: 15000 });
    await signInViaEmulatorPopup(page, "tanishka.25bce10056@vitbhopal.ac.in", "Tanishka Sahu");
    await page.waitForSelector("#user-greeting", { timeout: 15000 });

    const adminHeaderBtn = page.getByRole("button", { name: "Admin Control Center" });
    await adminHeaderBtn.waitFor({ state: "visible", timeout: 10000 });
    console.log("PASS Test 4: Custom claim admin: true recognized in UI after re-login!");

    await page.waitForTimeout(3000);
    const dismissBtn = page.getByRole("button", { name: /dismiss/i });
    if ((await dismissBtn.count()) > 0) {
      await dismissBtn.first().click().catch(() => {});
      await page.waitForTimeout(400);
    }
    await page.screenshot({ path: "scratch/assets/screenshots/verify_layout_desktop.png" });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(800);
    await page.screenshot({ path: "scratch/assets/screenshots/verify_layout_mobile.png" });
    console.log("Captured verify_layout_desktop.png and verify_layout_mobile.png");
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error("Emulator test failed:", err);
  process.exit(1);
});

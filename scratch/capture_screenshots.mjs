import { createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs";

const require = createRequire(
  path.resolve("AEl0wwzRqWIYWHjt-grok-workspace/package.json")
);
const { chromium } = require("playwright");

const OUT_DIR = path.resolve("scratch/assets/screenshots");
fs.mkdirSync(OUT_DIR, { recursive: true });

async function spaNavigate(page, route) {
  await page.evaluate((r) => {
    window.history.pushState({}, "", r);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, route);
}

async function loginAs(page, identifier, saveLoginShot = false) {
  await page.goto("http://localhost:8080/login", { waitUntil: "load" });
  await page.waitForSelector("#login-identifier-input", { timeout: 20000 });
  await page.waitForTimeout(1000);
  if (saveLoginShot) {
    await page.screenshot({ path: path.join(OUT_DIR, "shot_login.png") });
    console.log("Captured shot_login.png");
  }
  await page.fill("#login-identifier-input", identifier);
  await page.waitForTimeout(200);
  await page.click("#send-otp-button");
  await page.waitForSelector("#otp-input-0", { timeout: 25000 });
  for (let i = 0; i < 6; i++) {
    await page.fill(`#otp-input-${i}`, String(i + 1));
  }
  await page.click("#verify-login-button");
  await page.waitForFunction(() => !window.location.pathname.includes("/login"), null, { timeout: 30000 });
  await page.waitForSelector("canvas", { timeout: 25000 });
  await page.waitForTimeout(4500);

  const dismissBtn = page.getByRole("button", { name: /dismiss/i });
  if ((await dismissBtn.count()) > 0) {
    await dismissBtn.first().click().catch(() => {});
    await page.waitForTimeout(600);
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
      break;
    } catch {
      // try next
    }
  }
  if (!browser) throw new Error("No system Chrome or Edge found");

  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();

    // Student login + daylight 3D Campus shot (walk forward slightly to frame courtyard & racks)
    await loginAs(page, "21BCE1001", true);

    // Toggle light mode for bright daytime 3D campus screenshot
    const themeBtn = page.locator('button[title*="Light Mode"], button[title*="Theme"], button[aria-label*="theme" i], header button').filter({ has: page.locator('svg') });
    // Actually use keyboard W to walk inside gate toward academic courtyard
    await page.keyboard.down("KeyW");
    await page.waitForTimeout(2200);
    await page.keyboard.up("KeyW");
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(OUT_DIR, "shot_campus_3d.png") });
    console.log("Captured shot_campus_3d.png");

    // Navigation shot
    await spaNavigate(page, "/navigate/AB1-01");
    await page.waitForTimeout(2200);
    await page.screenshot({ path: path.join(OUT_DIR, "shot_navigation.png") });
    console.log("Captured shot_navigation.png");

    // QR Lock shot (switch to Manual so no black camera box)
    await spaNavigate(page, "/lock/AB1-01");
    await page.waitForTimeout(1200);
    const manualBtn = page.getByRole("button", { name: /manual/i }).first();
    if ((await manualBtn.count()) > 0) {
      await manualBtn.click().catch(() => {});
      await page.waitForTimeout(500);
    }
    await page.screenshot({ path: path.join(OUT_DIR, "shot_lock.png") });
    console.log("Captured shot_lock.png");

    // Admin session for Admin Control Center & QR Codes Utility
    const adminCtx = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 2,
    });
    const adminPage = await adminCtx.newPage();
    await loginAs(adminPage, "ADMIN001", false);
    await spaNavigate(adminPage, "/admin");
    await adminPage.waitForTimeout(1500);
    await adminPage.screenshot({ path: path.join(OUT_DIR, "shot_admin.png") });
    console.log("Captured shot_admin.png");

    await spaNavigate(adminPage, "/admin/qrcodes");
    await adminPage.waitForTimeout(1500);
    await adminPage.screenshot({ path: path.join(OUT_DIR, "shot_qrcodes.png") });
    console.log("Captured shot_qrcodes.png");
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

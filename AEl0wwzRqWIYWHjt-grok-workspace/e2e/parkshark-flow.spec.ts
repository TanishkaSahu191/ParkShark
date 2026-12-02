import { test, expect } from "@playwright/test";

test.describe("ParkShark Full Lifecycle E2E Test", () => {
  test("Login page enforces college Google Sign-In and blocks non-college session access", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/ParkShark/i);

    const brandHeading = page.locator("h1", { hasText: /Park.*Shark.*Login/i });
    await expect(brandHeading).toBeVisible();

    // Verify Google Sign-In button & VIT Bhopal domain notice
    const googleBtn = page.locator("#google-signin-button");
    await expect(googleBtn).toBeVisible();
    await expect(googleBtn).toContainText(/Sign in with Google/i);

    await expect(page.locator("text=@vitbhopal.ac.in")).toBeVisible();

    // Verify any non-college cached profile is rejected cleanly
    await page.evaluate(() => {
      localStorage.setItem(
        "parkshark_auth_user",
        JSON.stringify({
          uid: "non-college",
          name: "External User",
          email: "external@gmail.com",
          photoURL: null,
          rollNumber: null,
          collegeId: "",
          isAdmin: false,
          role: "student",
          createdAt: Date.now(),
        })
      );
    });
    await page.reload();
    await expect(googleBtn).toBeVisible();
  });

  test("Authenticated college student lifecycle: campus -> lock -> timer -> unlock", async ({ page }) => {
    await page.goto("/");

    // Inject verified college profile (for automated UI test without interactive Google OAuth popup)
    await page.evaluate(() => {
      localStorage.setItem(
        "parkshark_auth_user",
        JSON.stringify({
          uid: "usr-e2e-college-1",
          name: "E2E College Student",
          email: "student.25bce10056@vitbhopal.ac.in",
          photoURL: null,
          rollNumber: "25BCE10056",
          collegeId: "25BCE10056",
          isAdmin: false,
          role: "student",
          createdAt: Date.now(),
        })
      );
    });
    await page.reload();

    const userGreeting = page.locator("#user-greeting");
    await expect(userGreeting).toBeVisible({ timeout: 12000 });
    await expect(userGreeting).toContainText(/E2E College Student/i);

    // Building occupancy chips appear (AB1, AB2, AB3)
    const ab1Chip = page.locator("button", { hasText: /AB1/i }).first();
    await expect(ab1Chip).toBeVisible();

    // Navigate to Stand AB1-01 Lock Screen
    await page.goto("/lock/AB1-01");
    const lockHeading = page.locator("h1", { hasText: /Lock Bicycle at Stand AB1-01/i });
    await expect(lockHeading).toBeVisible();

    const twoHourChip = page.locator("button", { hasText: /2 Hours/i });
    if (await twoHourChip.isVisible()) {
      await twoHourChip.click();
    }

    for (let i = 0; i < 4; i++) {
      await page.locator(`input[aria-label="PIN digit ${i + 1}"]`).fill(String(i + 1));
    }

    const lockSubmitButton = page.locator("button[type='submit']", { hasText: /Lock Bicycle Now/i });
    await lockSubmitButton.click();

    await expect(page).toHaveURL(/session/);
    const sessionHeading = page.locator("h4, h2", { hasText: /Stand AB1-01/i }).first();
    await expect(sessionHeading).toBeVisible();
    await expect(page.locator("text=/Time Remaining/i").first()).toBeVisible();

    // Unlock flow
    await page.goto("/unlock");
    await expect(page.locator("h1", { hasText: /Unlock Stand AB1-01/i })).toBeVisible();

    for (let i = 0; i < 4; i++) {
      await page.locator(`input[aria-label="Code digit ${i + 1}"]`).fill(String(i + 1));
    }

    await page.locator("button[type='submit']", { hasText: /Verify & Unlock Bicycle/i }).click();
    await expect(
      page.locator("text=/Bicycle unlocked successfully! Stand AB1-01 is now available/i")
    ).toBeVisible({ timeout: 10000 });
  });
});

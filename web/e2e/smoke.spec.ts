import { expect, test } from "@playwright/test";

/** The two-minute tour, as a visitor would do it. On a live site it starts as a guest. */
test("a visitor can go from the front page to a planned campaign", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));

  await page.goto("/");
  const started = Date.now();
  await page.getByRole("link", { name: "Open the dashboard" }).click();
  await page.waitForURL(/\/(dashboard|login)/);
  if (page.url().includes("/login")) {
    await page.getByRole("button", { name: "Open the demo" }).click();
    await page.waitForURL(/\/dashboard/, { timeout: 30_000 });
    expect(Date.now() - started, "the guest demo should open in under 10 seconds").toBeLessThan(10_000);
  }
  await expect(page.getByText("Demo data.")).toBeVisible();

  await test.step("the weekly summary", async () => {
    await page.getByRole("button", { name: /Write this week's summary|Write again/ }).click();
    await expect(page.getByText("Code checked every number against your records.")).toBeVisible({ timeout: 60_000 });
  });

  await test.step("a lead and why it ranks first", async () => {
    await page.goto("/leads");
    await page.locator('main a[href^="/leads/"]:visible').first().click();
    await expect(page.getByRole("heading", { name: /^Fit: \d+$/ })).toBeVisible();
    await page.getByRole("button", { name: /Explain/ }).click();
    await expect(page.getByText("Written by AI from the facts on this page.")).toBeVisible({ timeout: 60_000 });
  });

  await test.step("the Copilot answers a suggested question", async () => {
    await page.goto("/copilot");
    await page.getByRole("button", { name: "Which campaign made the most money?" }).click();
    await expect(page.getByRole("heading", { name: "Campaign results" })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText("There is no written answer")).toHaveCount(0);
  });

  await test.step("five agents build a campaign, and launching fills the calendar", async () => {
    await page.goto("/campaigns/new");
    await page.getByRole("button", { name: /Win bulk poster orders/ }).click();
    await page.getByRole("button", { name: "Build campaign" }).click();
    await page.getByRole("link", { name: "Open the campaign" }).click({ timeout: 150_000 });
    await page.getByRole("button", { name: "Approve all and launch" }).click();
    await page.getByRole("link", { name: "See on the calendar" }).click();
    await expect(page.getByRole("heading", { name: "When to post" })).toBeVisible();
    await expect(page.locator("main").getByText("Scheduled").or(page.locator('[aria-label*="scheduled"]')).first()).toBeAttached();
  });

  expect(problems).toEqual([]);
});

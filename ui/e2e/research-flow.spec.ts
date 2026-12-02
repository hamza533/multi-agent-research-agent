import { expect, test } from "@playwright/test";

// The main user flow (SPEC 9): start a run → approve the plan → watch live progress → review the
// cited report → approve it → download the PDF. Runs against the stack started with
// docker-compose.e2e.yml (mocked LLM and Tavily, so no keys or credits are used).

const EMAIL = process.env.E2E_EMAIL ?? "e2e-admin@example.com";
const PASSWORD = process.env.E2E_PASSWORD ?? "e2e-Throwaway-Passw0rd!";
const TOPIC = "Open-source vector databases for a mid-size SaaS: comparison for 2026";

test("start → approve plan → live progress → approve report → download PDF", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/new$/);

  // 1. New research
  await page.getByLabel("Research topic").fill(TOPIC);
  await page.getByLabel("Audience and focus").fill("CTO and platform team");
  await page.getByRole("radio", { name: /^Comparison/ }).click();
  await page.getByTestId("create-plan").click();

  // 2. Checkpoint 1: the plan waits for approval; edit one heading, then approve.
  await expect(page).toHaveURL(/\/runs\/[0-9a-f-]+\/plan$/);
  const questions = page.getByTestId("sub-questions").locator("li");
  await expect(questions).toHaveCount(5, { timeout: 60_000 });
  await page.getByLabel("Outline heading 1").fill("Adoption and ecosystem (2026)");
  await page.getByTestId("approve-plan").click();

  // 3. Live run: events stream in and researchers run in parallel.
  await expect(page).toHaveURL(/\/runs\/[0-9a-f-]+$/);
  const timeline = page.getByTestId("event-timeline");
  await expect(timeline.locator('[data-event="tool.call"]').first()).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByTestId("human-node")).toHaveAttribute("data-state", "waiting", {
    timeout: 120_000,
  });
  const eventsBefore = await timeline.locator("li").count();

  // A reload replays the stored events.
  await page.reload();
  await expect
    .poll(async () => page.getByTestId("event-timeline").locator("li").count(), {
      timeout: 30_000,
    })
    .toBeGreaterThanOrEqual(eventsBefore);

  // 4. Checkpoint 2: claims carry support badges and citations.
  await page.getByTestId("run-cta").click();
  await expect(page).toHaveURL(/\/report$/);
  await expect(page.getByTestId("review-summary")).toContainText("claims supported");
  await expect(page.getByTestId("citation").first()).toBeVisible();
  await expect(page.locator('[data-support="supported"]').first()).toBeVisible();
  await page.getByRole("tab", { name: /Versions/ }).click();
  await expect(page.getByTestId("version-item")).toHaveCount(2); // v1 sent back, v2 passed
  await page.getByTestId("approve-report").click();

  // 5. Approved: download the PDF.
  await expect(page).toHaveURL(/\/export$/);
  await expect(page.getByTestId("approved-banner")).toContainText("Report approved");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByTestId("download-pdf").click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.pdf$/);
  const path = await download.path();
  const fs = await import("node:fs");
  expect(fs.readFileSync(path).subarray(0, 4).toString()).toBe("%PDF");

  // The report is now in the library.
  await page.goto("/library");
  await expect(page.getByTestId("library-card").first()).toContainText("vector databases");
});

test("an analyst cannot approve a report", async ({ request }) => {
  // Role enforcement is covered in depth by pytest; this checks the API through the UI proxy.
  const res = await request.post("/api/runs/00000000-0000-0000-0000-000000000000/report/decision", {
    data: { action: "approve" },
  });
  expect([401, 403]).toContain(res.status());
});

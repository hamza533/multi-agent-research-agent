// Capture the README screenshots from a running stack (real runs in the database).
//   E2E_BASE_URL=http://localhost:3030 E2E_EMAIL=… E2E_PASSWORD=… \
//   RUN_ID=<approved run> node scripts/screenshots.mjs ../docs/images
// Creates one extra run to photograph the plan checkpoint, then cancels it.
import { chromium } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://localhost:3030";
const out = process.argv[2] ?? "../docs/images";
const runId = process.env.RUN_ID;
if (!runId) throw new Error("Set RUN_ID to an approved run");

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
});
const shot = async (name, opts = {}) => {
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/${name}.png`, ...opts });
  console.log("saved", name);
};

await page.goto(`${base}/login`);
await page.getByLabel("Email").fill(process.env.E2E_EMAIL);
await page.getByLabel("Password").fill(process.env.E2E_PASSWORD);
await page.getByRole("button", { name: "Sign in" }).click();
await page.waitForURL(/\/new$/);

// 1. New research, filled in
await page.getByLabel("Research topic").fill("Market scan of AI coding assistants for enterprises");
await page
  .getByLabel("Audience and focus")
  .fill("Engineering VP preparing a procurement shortlist");
await page.getByRole("radio", { name: /^Market scan/ }).click();
await shot("01-new-research");

// 2. Plan checkpoint: a fresh run, photographed, then cancelled
await page.getByTestId("create-plan").click();
await page.waitForURL(/\/plan$/);
await page.getByTestId("sub-questions").locator("li").first().waitFor({ timeout: 120_000 });
await shot("02-plan-review");
await page.getByRole("button", { name: "Cancel run" }).click();
await page.waitForURL(/\/runs$/);

// 3. Live run view of the finished run (agent graph + event stream)
await page.goto(`${base}/runs/${runId}`);
await page.getByTestId("event-timeline").locator("li").first().waitFor();
await shot("03-live-run");

// 4. Report review with a citation hover card open
await page.goto(`${base}/runs/${runId}/report`);
await page.getByTestId("report-body").waitFor();
const citation = page.getByTestId("citation").nth(3);
await citation.scrollIntoViewIfNeeded();
await page.mouse.wheel(0, -180);
await citation.hover();
await page.waitForTimeout(600);
await shot("04-report-review");

// 5. Approved & export
await page.goto(`${base}/runs/${runId}/export`);
await page.getByTestId("approved-banner").waitFor();
await shot("05-approved-export");

// 6. Library
await page.goto(`${base}/library`);
await page.getByTestId("library-card").first().waitFor();
await shot("06-library");

// 7. Run detail & cost
await page.goto(`${base}/runs/${runId}/detail`);
await page.getByTestId("agent-table").waitFor();
await shot("07-run-detail");

await browser.close();

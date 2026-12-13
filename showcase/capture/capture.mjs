// Captures the portfolio screenshots and the film's textures from the running app.
// Runs inside mcr.microsoft.com/playwright:v1.65.1-noble on the compose network:
//   BASE=http://ui:3000 SHOWCASE_EMAIL=… SHOWCASE_PASSWORD=… REPORT_RUN=<approved run id> node capture.mjs
// It starts ONE real run (same topic and options as the approved EU AI Act example), photographs
// its plan checkpoint and its live view while the agents work, and leaves it waiting for report
// approval. Everything else comes from the approved run REPORT_RUN.
// Outputs (relative to OUT):
//   screenshots/*.png   portfolio stills, 1920x1080 @2x
//   textures/*.png      full-page 2x textures, live-view frames, 4x element crops
//   layout.json         element boxes in page CSS px per texture
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.BASE ?? 'http://ui:3000';
const OUT = process.env.OUT ?? '/out';
const EMAIL = process.env.SHOWCASE_EMAIL;
const PW = process.env.SHOWCASE_PASSWORD;
const REPORT_RUN = process.env.REPORT_RUN;
const SKIP_LIVE = process.env.SKIP_LIVE === '1'; // re-shoot the stills without a new run
if (!EMAIL || !PW || !REPORT_RUN) throw new Error('SHOWCASE_EMAIL / SHOWCASE_PASSWORD / REPORT_RUN missing');

const TOPIC = 'EU AI Act obligations for small SaaS companies';
const FOCUS = 'Founders of a 20-person B2B SaaS selling into the EU that uses LLM features in its product';

const SHOTS = path.join(OUT, 'screenshots');
const TEX = path.join(OUT, 'textures');
const LIVE = path.join(TEX, 'live');
for (const d of [SHOTS, TEX, LIVE]) fs.mkdirSync(d, { recursive: true });
const layoutFile = path.join(OUT, 'layout.json');
const layout = fs.existsSync(layoutFile) ? JSON.parse(fs.readFileSync(layoutFile, 'utf8')) : {};
const save = () => fs.writeFileSync(layoutFile, JSON.stringify(layout, null, 2));

const settle = async (page, ms = 700) => {
  await page.mouse.move(4, 1076); // park the pointer where nothing shows a hover state
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.waitForTimeout(ms);
};

// Page-space boxes (CSS px from the top-left of the full page).
const boxesOf = async (locator) => {
  const out = [];
  for (const el of await locator.all()) {
    const b = await el.evaluate((n) => {
      const r = n.getBoundingClientRect();
      return { x: r.left + window.scrollX, y: r.top + window.scrollY, w: r.width, h: r.height };
    });
    out.push(Object.fromEntries(Object.entries(b).map(([k, v]) => [k, Math.round(v)])));
  }
  return out;
};
const boxOf = async (locator) => (await boxesOf(locator.first()))[0] ?? null;
const pageHeight = (page) => page.evaluate(() => document.documentElement.scrollHeight);
const full = (page, name) => page.screenshot({ path: path.join(TEX, `${name}.png`), fullPage: true });
const still = (page, name) => page.screenshot({ path: path.join(SHOTS, `${name}.png`) });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();

await page.goto(`${BASE}/login`);
await page.getByLabel('Email').fill(EMAIL);
await page.getByLabel('Password').fill(PW);
await page.getByRole('button', { name: 'Sign in' }).click();
await page.waitForURL(/\/new$/);
await page.getByLabel('Research topic').waitFor();
await settle(page, 1000);

// ---------- 1. New research: empty, then filled ----------
await full(page, 'new-empty');
await page.getByLabel('Research topic').fill(TOPIC);
await page.getByLabel('Audience and focus').fill(FOCUS);
await page.getByRole('radio', { name: /^Overview/ }).click();
await page.getByRole('radio', { name: /^Standard depth/ }).click();
await settle(page);
await full(page, 'new-filled');
await still(page, '01-new-research');
layout.newResearch = {
  pageH: await pageHeight(page),
  topic: await boxOf(page.getByLabel('Research topic')),
  focus: await boxOf(page.getByLabel('Audience and focus')),
  overview: await boxOf(page.getByRole('radio', { name: /^Overview/ })),
  create: await boxOf(page.getByTestId('create-plan')),
};
save();

if (!SKIP_LIVE) {
  // ---------- 2. Plan checkpoint (a real plan from the planner agent) ----------
  await page.getByTestId('create-plan').click();
  await page.waitForURL(/\/plan$/);
  const runId = page.url().split('/runs/')[1].split('/')[0];
  await page.getByTestId('sub-questions').locator('li').first().waitFor({ timeout: 180_000 });
  await settle(page, 1500);
  await full(page, 'plan');
  await still(page, '02-plan-review');
  layout.plan = {
    runId,
    pageH: await pageHeight(page),
    subQuestions: await boxesOf(page.getByTestId('sub-questions').locator(':scope > li')),
    approve: await boxOf(page.getByTestId('approve-plan')),
  };
  save();

  // ---------- 3. Live view while the agents work ----------
  await page.getByTestId('approve-plan').click();
  await page.waitForURL(new RegExp(`/runs/${runId}$`));
  await page.getByTestId('event-timeline').waitFor();
  const t0 = Date.now();
  const frames = [];
  let n = 0;
  while (Date.now() - t0 < 6 * 60_000) {
    const status = (await page.getByTestId('run-status').first().textContent().catch(() => '')) ?? '';
    const name = `live-${String(n).padStart(3, '0')}`;
    await page.screenshot({ path: path.join(LIVE, `${name}.png`), fullPage: true });
    frames.push({ name, t: Math.round((Date.now() - t0) / 100) / 10, status: status.trim(), pageH: await pageHeight(page) });
    n += 1;
    if (/await|approv|fail|partial/i.test(status) && n > 3) break;
    await page.waitForTimeout(1500);
  }
  await settle(page, 1500);
  await still(page, '03-live-run');
  layout.live = {
    runId,
    frames,
    graph: await boxOf(page.getByLabel('Agent graph')),
    researchers: await boxesOf(page.getByLabel('Agent graph').locator('.grid > *')),
    timeline: await boxOf(page.getByTestId('event-timeline')),
  };
  save();
}

// ---------- 4. Report review of the approved run ----------
await page.goto(`${BASE}/runs/${REPORT_RUN}/report`);
await page.getByTestId('report-body').waitFor();
await settle(page, 1200);
await full(page, 'report');
layout.report = {
  pageH: await pageHeight(page),
  body: await boxOf(page.getByTestId('report-body')),
  citations: await boxesOf(page.getByTestId('citation')),
  claims: await boxesOf(page.getByTestId('claim-card')),
  summary: await boxOf(page.getByTestId('review-summary')),
  stats: await boxesOf(page.locator('[data-testid^="stat-"]')),
  approve: await boxOf(page.getByTestId('approve-report')),
};
save();

// Citation hover card: the still, plus a 4x crop of the card for the film
const citation = page.getByTestId('citation').nth(2);
await citation.scrollIntoViewIfNeeded();
await page.mouse.wheel(0, -200);
await page.waitForTimeout(400);
await citation.hover();
const card = page.locator('[data-radix-popper-content-wrapper]').first();
await card.waitFor();
await page.waitForTimeout(700);
await still(page, '04-report-citation');
const scrollY = await page.evaluate(() => window.scrollY);
layout.report.hover = { scrollY, card: await boxOf(card), citation: await boxOf(citation) };
save();

// Claims filtered to "Partial": the reviewer's note on a claim it would not fully accept
await page.mouse.move(4, 1076);
await page.evaluate(() => window.scrollTo(0, 0));
await page.getByRole('button', { name: /^Partial/ }).click();
await settle(page, 800);
await still(page, '05-claims-review');
await full(page, 'claims-partial');
layout.claimsPartial = {
  pageH: await pageHeight(page),
  claims: await boxesOf(page.getByTestId('claim-card')),
  summary: await boxOf(page.getByTestId('review-summary')),
};
save();

// ---------- 5. Approved & export, library, run detail, finished live view ----------
await page.goto(`${BASE}/runs/${REPORT_RUN}/export`);
await page.getByTestId('approved-banner').waitFor();
await settle(page, 1000);
await still(page, '06-approved-export');
await full(page, 'export');
layout.export = {
  pageH: await pageHeight(page),
  banner: await boxOf(page.getByTestId('approved-banner')),
  pdf: await boxOf(page.getByTestId('download-pdf')),
  md: await boxOf(page.getByTestId('download-md')),
};
save();

await page.goto(`${BASE}/library`);
await page.getByTestId('library-card').first().waitFor();
await settle(page, 1000);
await still(page, '07-library');
await full(page, 'library');
layout.library = { pageH: await pageHeight(page), cards: await boxesOf(page.getByTestId('library-card')) };
save();

await page.goto(`${BASE}/runs/${REPORT_RUN}/detail`);
await page.getByTestId('agent-table').waitFor();
await settle(page, 1000);
await still(page, '08-run-detail');
await full(page, 'detail');
layout.detail = { pageH: await pageHeight(page), table: await boxOf(page.getByTestId('agent-table')) };
save();

await page.goto(`${BASE}/runs/${REPORT_RUN}`);
await page.getByTestId('event-timeline').locator('li').first().waitFor();
await settle(page, 1000);
await full(page, 'run-finished');
layout.runFinished = {
  pageH: await pageHeight(page),
  graph: await boxOf(page.getByLabel('Agent graph')),
  timeline: await boxOf(page.getByTestId('event-timeline')),
};
save();

// ---------- 6. 4x crops of the hero elements ----------
const hi = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 4 });
const hp = await hi.newPage();
await hp.goto(`${BASE}/login`);
await hp.getByLabel('Email').fill(EMAIL);
await hp.getByLabel('Password').fill(PW);
await hp.getByRole('button', { name: 'Sign in' }).click();
await hp.waitForURL(/\/new$/);
await hp.goto(`${BASE}/runs/${REPORT_RUN}/report`);
await hp.getByTestId('report-body').waitFor();
await settle(hp, 1000);
await hp.getByRole('button', { name: /^Partial/ }).click();
await settle(hp, 600);
await hp.getByTestId('claim-card').first().screenshot({ path: path.join(TEX, 'claim-partial-4x.png') });
await hp.getByTestId('review-summary').screenshot({ path: path.join(TEX, 'review-summary-4x.png') });
const c2 = hp.getByTestId('citation').nth(2);
await c2.scrollIntoViewIfNeeded();
await hp.mouse.wheel(0, -200);
await c2.hover();
const card2 = hp.locator('[data-radix-popper-content-wrapper] > *').first();
await card2.waitFor();
await hp.waitForTimeout(700);
await card2.screenshot({ path: path.join(TEX, 'hovercard-4x.png') });
await hp.goto(`${BASE}/runs/${REPORT_RUN}/export`);
await hp.getByTestId('approved-banner').waitFor();
await settle(hp, 800);
await hp.getByTestId('approved-banner').screenshot({ path: path.join(TEX, 'approved-banner-4x.png') });
await hi.close();

await browser.close();
console.log('done');

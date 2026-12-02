# UI designs (Google Stitch)

Source: the owner's Stitch project "Scout Research Assistant WebApp" (private,
`stitch.google.com/projects/1905848473232975574`), generated from `STITCH_PROMPT.md`. Seven
desktop screens (1280 px wide) were reviewed in the canvas on 2026-12-02; Stitch's code export
could not be copied from the in-app browser, so the UI was built from the screens and this
summary. To refresh: open the project, select a screen, Export → `.zip`, and save
`code.html` + `screen.png` here as `01-new-research.*` … `07-run-detail.*`.

## Design system (as implemented in `ui/tailwind.config.ts`)
- **Surfaces:** cool off-white canvas `#f6f6fb`, white cards with a hairline border
  (`#e4e4ef`) and very soft shadow; tinted panels in indigo-50 for "guarantees" and plan notes.
- **Accent:** deep indigo `#3730a3` (primary buttons, active nav, links), indigo-50/100 chips.
- **Support colours:** supported = emerald `#047857` on `#ecfdf5`; partial = amber `#b45309` on
  `#fffbeb`; unsupported = red `#b91c1c` on `#fef2f2`. Claim sentences get a coloured underline.
- **Type:** serif (Newsreader) for page titles, report titles and report body; Inter for UI;
  JetBrains Mono, small caps + tracking, for kicker labels (`CORE RESEARCH OBJECTIVE`), IDs and
  numbers.
- **Shell:** left sidebar (brand "Scout Research", nav: New Research, Live Runs (green dot when
  something runs), Report Review (pending count badge), Research Library, Cost & Telemetry; bottom:
  Settings and the user card with name and role). Top bar: breadcrumb, "Trace connected" pill
  when Langfuse is on, amber "DEMO MODE" pill, user menu.

## Screens
1. **New research** – kicker + serif headline, objective card (large topic textarea), audience
   input, report type segmented control (Overview / Comparison / Market scan), depth cards
   (Quick / Standard / Deep with source and time estimates), collapsible "Source rules"
   (recency, language, allowed/blocked domain chips), estimate panel (sub-questions, sources,
   latency, cost), primary "Create plan". Right column: "Editorial guarantee" quote card, limits
   card (budget, concurrency), recent reports.
2. **Plan review (checkpoint 1)** – 5-step indicator (Plan → Research → Write → Review →
   Approve), green "Nothing is searched until you approve" banner, serif "Review the research
   plan", sub-question cards (number, drag handle, question, search-intent chips, edit/delete),
   "Add sub-question"; right column: editable outline and execution envelope (estimate, budget);
   sticky footer: Cancel run, Save edits as draft, primary "Approve plan & start research".
3. **Live run** – header with status pill, elapsed, tokens, cost, sources/notes counters, "Open in
   Langfuse"; stage stepper; left: agent graph (Planner → parallel Researcher nodes, each with
   status → Writer → Reviewer with loop arrow → Human approval); right: live event timeline with
   type filters and colour-coded cards. States: researching (some queued, "Concurrency 2" chip),
   writing/reviewing (loop n of 2), awaiting approval ("Review report" CTA).
4. **Report review (checkpoint 2)** – step indicator, stat cards (verified claims, sub-question
   coverage, source depth, reviewer loop), report in serif with claims underlined by support and
   numbered citations whose hover card shows the source title, domain, date and exact quote;
   right panel tabs: Review & claims (summary, filter chips, claim cards with reviewer notes),
   Sources (table), Versions (v1, v2 with trigger); sticky footer: Reject, Request changes
   (comment box), primary Approve report (override reason when unsupported claims remain).
5. **Approved & export** – green "Report approved by …" banner, PDF cover preview, export hub
   (Download PDF, Download Markdown), email card (recipient chips, allow-list note, attach PDF
   toggle, send), delivery history.
6. **Library** – serif title, stat cards (reports, mean support, sources), search + type filter
   chips, report cards (type badge, support %, serif title, topic, tags, approved by, date),
   "Example reports" section.
7. **Run detail & cost** – status, duration, budget usage bars (cost, tokens, time, sources),
   per-agent table (calls, tokens, cost, time), tool calls, "Open full trace in Langfuse",
   provenance (trace ID, graph version) and a filterable event log.

Stitch decorations that describe features the product doesn't have (cryptographic signing,
Notion export, "SHA-256 provenance", invented accuracy figures) were left out; every number in
the UI comes from the API.

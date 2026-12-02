# Google Stitch prompt – Research agent

Paste everything inside the code block into Stitch and choose **Web**. Export each screen as a PNG at 1920×1080 (plus HTML/code if offered) and save it here as `01-new-research.png` … `07-run-detail.png`. The live-run states are `03a`–`03c`.

```
Design a responsive web app (browser-based, designed for laptop/desktop screens first at 1440px wide, works on tablet) called "Scout Research" — a multi-agent AI research assistant. A planner agent breaks a topic into sub-questions, a human approves the plan, researcher agents search and read sources in parallel, a writer drafts a cited report, a reviewer agent fact-checks every claim, and a human approves the final report before export. Create the screens below using ONE consistent design system and realistic sample data (no lorem ipsum). Show agents as simple labelled nodes and avatars, not as people.

SAMPLE STORY (use these exact details everywhere)
User: Hamza (Analyst) and Sana (Reviewer). Topic: "Open-source vector databases for a mid-size SaaS: comparison for 2026". Report type: Comparison. Depth: Standard. Recency: last 12 months.
Plan: 5 sub-questions — (1) Which open-source vector databases are most widely used? (2) How do they compare on performance and scaling? (3) What hosting and operations effort does each need? (4) Licensing and cost considerations, (5) Which fits a mid-size SaaS best and why?
Run: 23 sources from 11 distinct domains, 58 notes, 2 review loops, 41 claims (38 supported, 2 partially supported, 1 unsupported → fixed), runtime 6 min 40 s, 182k tokens, estimated cost $0.21.

GLOBAL STYLE
Calm, editorial, analytical style — like a modern research tool. Light theme with dark-mode support; warm off-white background, slate text, one deep indigo accent; support badges: green = supported, amber = partially supported, red = unsupported. Use shadcn/ui-style components (Tailwind CSS): cards, tabs, badges, tables, dialogs, textarea, progress, timeline, resizable split panes, toasts. Left sidebar: New research, Runs, Library, Settings; top bar with app name, "Demo mode" badge, user menu with role. Serif font for report body text, sans-serif for UI. Generous spacing, readable 15px text, accessible contrast, simple line icons.

SCREEN 1 — NEW RESEARCH
A focused form card: Topic (large input with the sample topic), Audience/focus (optional), Report type (segmented: Overview / Comparison / Market scan), Depth (Quick / Standard / Deep with source estimates), Source rules (collapsible: allowed domains, blocked domains, recency "last 12 months", language). An estimate box: "~5 sub-questions · ~25 sources · ~6–8 min · est. $0.20". Primary button "Create plan". Side panel: "Recent reports" list.

SCREEN 2 — PLAN REVIEW (Human checkpoint 1)
Header "Review the research plan" with a step indicator (Plan → Research → Write → Review → Approve; Plan active). Editable list of the 5 sub-questions as cards (drag handle, edit, delete, "Add sub-question"), each showing 2–3 search intents as chips. Right column: proposed report outline (editable headings) and the estimate box. Footer: "Cancel run", "Save edits", primary "Approve plan & start research". Note: "Nothing is searched until you approve."

SCREEN 3 — LIVE RUN, 3 STATES (create 3 frames of the same layout)
Layout: left = agent graph (nodes: Planner ✓ → 5 Researcher nodes in parallel → Writer → Reviewer → Human approval; active nodes glow, completed show checkmarks, a loop arrow from Reviewer back to Writer); right = live event timeline (e.g. "Researcher 2 · searched 'pgvector vs Qdrant benchmark 2026' · 6 results", "Source added · domain · quality 0.82", "Note added", "Reviewer · 1 unsupported claim → sent back to Writer"). Top: progress bar, elapsed time, tokens, est. cost, sources/notes counters, "Open trace" link.
3a Researching (3 researchers active, 2 queued — "Concurrency 2" chip).
3b Writing + reviewing (reviewer flagged 1 unsupported claim, loop 1 of 2).
3c Awaiting your approval (all nodes done, Human approval node highlighted, button "Review report").

SCREEN 4 — REPORT REVIEW (Human checkpoint 2, most important screen)
Split view. Left (wide): the report in serif typography — title, executive summary, comparison table of the databases (generic names are fine), sections with inline numbered citations [3][7]; each claim sentence has a subtle underline colored by support (green/amber/red); hovering a citation shows a popover with the source title, domain, date and the exact quoted note. Right panel tabs: "Review" (reviewer summary: 41 claims — 38 supported, 2 partial, 0 unsupported after fixes; coverage 5/5 sub-questions; 11 distinct domains; list of partially supported claims with notes), "Sources" (23 sources table: title, domain, date, quality score, notes count), "Versions" (v1, v2 with diff link). Footer: "Reject", "Request changes" (opens a comment box), primary "Approve report" — approval note "Approved reports can be exported and emailed."

SCREEN 5 — APPROVED & EXPORT
Success banner "Report approved by Sana". Export card: "Download PDF", "Download Markdown", "Email report" (recipient input with allow-list note, attach PDF toggle). A preview thumbnail of the PDF's first page with a clean title page and source count.

SCREEN 6 — LIBRARY
Searchable grid/list of approved reports: title, type badge, date, sources count, support score (e.g. "93% supported"), approved by, tags. Filters by type and date. Includes an "Example reports" section.

SCREEN 7 — RUN DETAIL & COST
Run summary: status, duration, per-agent breakdown table (agent, LLM calls, tokens, cost, time), tool calls count (search, extract), budget usage bars (sources 23/30, cost $0.21/$1.00, time 6m40s/20m), link "Open full trace in Langfuse" (plain text link, no logo), and the event log with filters.
```

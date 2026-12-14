# Scout Research: portfolio package

The final film and screenshots, ready to download or upload to a portfolio.

| File | What it is |
|---|---|
| [`Scout-Research-showcase.mp4`](Scout-Research-showcase.mp4) | 64-second product film, 1920×1080, narrated with subtitles. It is best with sound; the subtitles carry it when muted. |
| [`thumbnail.png`](thumbnail.png) | The film's closing frame, for use as the video cover |
| [`screenshots/01-new-research.png`](screenshots/01-new-research.png) | New research: topic, audience, report type and depth, with an estimate before anything runs |
| [`screenshots/02-plan-review.png`](screenshots/02-plan-review.png) | Plan checkpoint: the planner's sub-questions and outline. You can edit them; nothing is searched until you approve. |
| [`screenshots/03-live-run.png`](screenshots/03-live-run.png) | Live run: the agent graph (planner, five parallel researchers, writer, reviewer) and the event stream |
| [`screenshots/04-report-citation.png`](screenshots/04-report-citation.png) | Report: every citation opens the source and the exact quote behind it |
| [`screenshots/05-claims-review.png`](screenshots/05-claims-review.png) | Claims review: the reviewer agent's verdict on each claim, with its note on the one it only partly accepted |
| [`screenshots/06-approved-export.png`](screenshots/06-approved-export.png) | Approved: PDF and Markdown export |
| [`screenshots/07-library.png`](screenshots/07-library.png) | Research library of approved reports |
| [`screenshots/08-run-detail.png`](screenshots/08-run-detail.png) | Run detail: cost, tokens and time per agent, and provenance |

The screenshots are 3840×2160 (1920×1080 at 2×).

## Suggested project description
Scout Research turns a question into a cited research report in minutes. A planner agent drafts a research plan for you to approve. Researcher agents then search the web in parallel and save exact quotes from their sources. A writer drafts the report from those notes only, and a reviewer agent fact-checks every claim, sending weak spots back for another pass. Nothing is final until a person approves it, and the report can then be downloaded as a PDF.

**Built with:** LangGraph (durable, human-in-the-loop checkpoints in Postgres), FastAPI, Next.js, Gemini, Tavily and Langfuse tracing.

**Evaluated** on 15 topics:
- 100% valid citations;
- 81% of claims supported according to an independent judge;
- the reviewer caught 10 of 10 planted errors;
- about $0.10 per report at paid-tier prices.

## Notes
- **Everything shown is the real app with real AI** (Gemini Flash-Lite and Tavily web search), captured on 10 Dec 2026. The live-run shot in the film is a real time-lapse of one run, sped up about 12× and labelled as such.
- **People:** the signed-in user, "Alex Morgan", is a fictional local account. The example report was approved by the owner.
- **Credits:** voice-over by Google Gemini text-to-speech; sound effects from Mixkit (free licence).
- **Rendering:** the film was rendered with Remotion. It is free for individuals and small teams; companies may need a Remotion company licence.

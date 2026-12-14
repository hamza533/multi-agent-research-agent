# Scout Research showcase film: design spec

Mode: autonomous free creation (video-shotcraft `references/pipeline.md`). The owner chose it on 2026-12-10 and asked for "the final app screenshots and the finalized film/showcase video" in the repo. The approach and the shared parts (PageCam, captions, the voice-over splitter, the sound library) are reused from the owner's InvoiceAI film.

## 1. Product brief
- **Promise:** research reports in minutes, not days. Every claim is sourced and fact-checked by a reviewer agent, and a person approves the report.
- **Audience:** portfolio visitors, Upwork clients and hiring managers. Non-technical first, but the multi-agent workflow is the selling point, so the live agent view is shown as it really runs.
- **Story:**
  1. **Problem:** research takes days, tabs pile up, and you can't tell what is backed up.
  2. **Brand.**
  3. **Ask:** you describe the topic and the audience.
  4. **Plan:** a plan comes first; you adjust it, then approve.
  5. **Agents:** researchers work side by side.
  6. **Write:** a cited report.
  7. **Review:** the reviewer fact-checks and sends weak spots back.
  8. **Approve and export.**
  9. **Outcome and brand.**
- **Format:** 1920×1080, 30 fps, about 65 s. English voice-over with matching subtitles, so it works muted. No music.

## 2. Decisions
| Requirement | Decision |
|---|---|
| Real product, real AI | Every product screen is a capture of the running app with real keys (Gemini Flash-Lite and Tavily). The plan and the live view come from one fresh run on the EU AI Act topic, started by the capture script. The report, claims and export screens come from the approved EU AI Act example run (`e7ec434a…`). Both runs use the same topic and options. |
| Live agent view | It is a real time-lapse, not an animation: 48 full-page captures taken about every 2 s during the run, from planning approved to report ready (94 s). A chip in the empty margin left of the agent graph says "Real run · sped up 12×". It gives no seconds figure, so it cannot disagree with the app's own "Active time" counter, which measures a different span. Captures hard-cut, with no dissolve. |
| Data | Public web sources only. The signed-in user is a fictional local account, `Alex Morgan` (`alex.morgan@example.com`), created for the capture. The approved example run still shows "approved by Hamza", the owner's own first name, already visible in the README screenshots. No secrets appear on screen. |
| Honesty of claims | The voice-over says "sources cited line by line", not "every claim cited". The reviewer line matches what the app does: it checks every claim and can loop back. The opening's "?" pages are hand-built, but their titles and domains are real sources this app found for the run. |
| Voice | Gemini TTS (`gemini-3.1-flash-tts-preview`, voice "Sulafat", same as the InvoiceAI film), recorded as one take and split at the pauses. Only the script text was sent to Google. |
| Music | None, as in the InvoiceAI film: the warm narration carries it. Sound effects sit low. |

## 3. Visual direction: the product's own tokens
- **Typography:** Newsreader serif for titles and the wordmark (every page title in the app uses it), Inter for UI and subtitles, JetBrains Mono for small data.
- **Colours:** canvas `#f6f6fb`, white cards, ink `#0f172a`, a single indigo accent (`#312e81` / `#4338ca`). Status colours are supported emerald, partial amber and unsupported red, and they keep their app meaning in the film: amber is only used for "partial" and for the "?" of doubt.
- **Motion preset:** "professional trust". Camera moves use bezier(0.33,0,0.15,1) with no overshoot. Landings get a small real overshoot (y1 > 1). There are no glints or glow swarms.

## 4. Feature → shot mapping
| Feature | Shot card (grammar) | Why |
|---|---|---|
| Problem | deck-deal / card-stack (accelerating pile) | Physical metaphor for "dozens of tabs" |
| Brand | blur-slide | Same brand grammar as the sister film |
| Topic and audience | type-and-filter (typed reveal) | Shows the input without inventing UI |
| Plan checkpoint | row-embed + press | The sub-question cards are the plan |
| Parallel agents | real time-lapse with a PageCam drift | The real thing beats any animation |
| Cited writing | document-typewriter-reveal + hover-card pop | Shows the real source quote behind a citation |
| Reviewer | spotlight-hero-card + draw-svg-trace | One hero per film; amber partial claim + "Reviewer loop" |
| Approval and export | stamp + press | Human approval is the gate |
| Outro | outro-group-photo-launch | Real pieces from every shot assemble around the wordmark |

Each animation technique is the lead in only one shot.

## 5. Shots (voice line → picture)
| # | Voice | Picture |
|---|---|---|
| 1 | "Good research eats up days: dozens of tabs, scattered notes…" | Browser pages with real source titles drop onto a pile, faster and faster; three get an amber "?" on "which claims are really backed up" |
| 2 | "Meet Scout Research." | Logo and serif wordmark, blur-slide, hold ≥ 1 s |
| 3 | "Tell it what you need to know, and who the report is for." | Topic and audience typed into the real form; "Overview" picked |
| 4 | "It drafts a research plan first, so you can adjust it…" | The planner's real sub-questions seat one by one; the pointer presses "Approve plan & start research". The subtitle sits at the top here because the plan bar is docked at the bottom of the window. |
| 5 | "Then a team of AI agents gets to work…" | Real time-lapse of the live run view |
| 6 | "A writer turns their notes into a report, with sources cited line by line." | The report is uncovered top-down; a citation pings and its real exact-quote card pops |
| 7 | "A reviewer agent fact-checks every claim, and sends weak spots back…" | Spotlight lifts the real "Partially supported" claim with the reviewer's note; the pen then traces "Reviewer loop 1 / 2: Revised after reviewer" |
| 8 | "Nothing is final until you approve it. Then download a polished PDF…" | The approval banner stamps in; the pointer presses "Download PDF" |
| 9–10 | "Research reports in minutes, not days… Scout Research. Research you can check." | Group photo of real UI pieces; the wordmark letterpresses on; tagline |

The timeline is computed from the measured voice lengths (`src/timeline.ts`).

## 6. Independent review (2026-12-13)
A clean-context reviewer checked the first full render against this spec, the shot cards, and final-review.md and aesthetic-rules.md. Verdict: ship after fixes. Fixed before the final render:
- The time-lapse chip no longer gives a duration that disagrees with the app's counter, and it no longer covers the event stream. The captures hard-cut, so the text no longer doubles during dissolves.
- The plan shot is framed so its top subtitle clears the banner and the page title.
- The write shot's reveal mask covers the first glyph of hidden lines.
- The opening has three visible "?" marks (drawn above the pile) to match its three sounds.
- The outro has one piece per beat: the typed topic, a finished researcher, the quote, Verified 21/22, the partially supported claim with the reviewer's note, approval (cropped so it is legible) and PDF. The group drifts gently instead of holding still. The lower row clears the subtitle.
- Polish:
  - no subtitle under the brand reveal;
  - voice-over +3.5 dB;
  - louder pen trace;
  - BT.709 limited-range yuv420p output.

Accepted as is:
- The pen-trace timing (22 f).
- The write shot shows final-report details ("approved by Hamza", 21/22) before the review beat. It is the finished example run, as disclosed above.
- The agents shot ends on the capture run's own numbers.

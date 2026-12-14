# Showcase assets

Portfolio material for Scout Research: a narrated product film of about 64 seconds and eight screenshots of the real app.

| Path | What it is |
|---|---|
| [`portfolio/`](portfolio/README.md) | **The final portfolio package, unzipped:** the film, a thumbnail, the eight screenshots and a README with a suggested project description. Browse or download it straight from GitHub. |
| `video/` | The film's source (Remotion): `SPEC.md` (brief, decisions, shot list), `src/` (scenes, timeline, sound table), `vo/` (voice-over script and the script that records it) |
| `capture/capture.mjs` | Playwright script that took the screenshots and the film's textures from the running app |

## What the footage shows (honest notes for captions and posts)
- **Everything is the real app with real AI:** Gemini Flash-Lite for the agents and Tavily for web search. Nothing on a product screen is mocked or retouched.
- **The plan and the live agent view come from one fresh run**, captured on 10 Dec 2026, on the topic "EU AI Act obligations for small SaaS companies". The agent shot is a real time-lapse: 48 captures over 94 s, shown at about 12× speed, and labelled as such in the film.
- **The report, claims and export screens come from the approved example run** on the same topic and with the same options. That run has 21 of 22 claims supported: one is partially supported, with the reviewer's note, and the film shows it.
- **People:** the signed-in user is a fictional local account, "Alex Morgan". The example report still reads "approved by Hamza" (the owner).
- **The opening's browser pages are drawn for the film**, but their titles and domains are real sources the app found for this topic.
- **The export page notes that email isn't configured** on the capture server (screenshot 06). The PDF and Markdown downloads work.

## Rebuild
Needs Docker only. Capture and render run in `mcr.microsoft.com/playwright:v1.65.1-noble`.

1. Start the app with real keys in `.env` (see the root README) and sign in once as an admin.
2. Create a capture user. It prompts for the password; put the email and password in `capture/.showcase-user` (git-ignored) as `SHOWCASE_EMAIL=…` and `SHOWCASE_PASSWORD=…`:
   ```bash
   docker compose exec api python -m app.cli create-user --email alex.morgan@example.com --name "Alex Morgan" --roles analyst,reviewer
   ```
3. Capture, from the repo root. `REPORT_RUN` is an approved run. The script starts one new real run, estimated at about $0.22 at paid-tier prices, and leaves it waiting for report approval. Set `SKIP_LIVE=1` to re-shoot only the stills.
   ```bash
   set -a; . showcase/capture/.showcase-user; set +a
   docker run --rm --network multi-agent-research-agent_default \
     -e SHOWCASE_EMAIL -e SHOWCASE_PASSWORD -e REPORT_RUN=<run id> -e BASE=http://ui:3000 -e OUT=/out \
     -v "$PWD/showcase/capture:/cap" -v <ui node_modules volume>:/cap/node_modules \
     -v "$PWD/showcase/capture/out:/out" -w /cap \
     mcr.microsoft.com/playwright:v1.65.1-noble node capture.mjs
   ```
   Then copy `out/textures/*` and the first 48 `out/textures/live/*` frames to `video/public/textures/`, `out/layout.json` to `video/src/layout.json`, and `out/screenshots/02-plan-review.png` to `video/public/textures/plan-view.png`.
4. Voice-over (optional: the recorded lines are already in `video/public/vo/`). It uses `GEMINI_API_KEY` from the running API container and sends only the script text.
   ```bash
   docker compose cp showcase/video/vo/script.json api:/tmp/script.json
   docker compose exec -T api python - < showcase/video/vo/generate_vo.py
   docker compose cp api:/tmp/vo/. showcase/video/public/vo/
   ```
5. Render, from `showcase/video`: `./rr.sh 'npm ci && npx remotion render src/index.ts ScoutShowcase out/scout-research-showcase.mp4 --browser-executable=$BROWSER'`. Use `./qa.sh <tag> <frames…>` inside `rr.sh` for single stills. The copy in `portfolio/` is re-encoded with x264 at CRF 21 (`-preset slow -movflags +faststart`, audio copied), which makes it about 40 % smaller.

## Credits and licences
- **Voice-over:** Google Gemini text-to-speech (`gemini-3.1-flash-tts-preview`, voice "Sulafat").
- **Motion:** recipes adapted from the video-shotcraft skill.
- **Rendering:** [Remotion](https://www.remotion.dev). It is free for individuals and small teams; companies may need a licence, so check its terms before commercial use.
- **Sound effects:** Mixkit (free licence). Each file's source URL is listed in `video/public/audio/ATTRIBUTION.md`.

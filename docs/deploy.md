# Deploying the free live demo (Vercel + Render + Neon)

The demo runs entirely on free plans (CONVENTIONS section 9): **Neon** for Postgres, **Render**
for the API with the worker embedded, **Vercel** for the UI, **Langfuse Cloud Hobby** for traces.
It runs in demo mode: 3 new runs a day, quick and standard depth only, a $1/day estimated cost
cap, email only to an allow-listed address, and the example-report gallery always available.

The production profile for a client (Azure Container Apps, separate worker, Key Vault) is in
[`deploy/azure/`](../deploy/azure/README.md).

## 1. Neon (Postgres)
1. Create a project (`scout-research`, Postgres 16, the region closest to Render's Oregon).
2. Copy the **direct** connection string (not the pooled `-pooler` host: LangGraph's checkpointer
   and the job queue use session features), e.g.
   `postgresql://user:pass@ep-xxx.us-west-2.aws.neon.tech/neondb?sslmode=require`.

## 2. Render (API + embedded worker)
1. New → **Blueprint** → this repository. Render reads [`render.yaml`](../render.yaml).
2. Fill the `sync: false` values: `DATABASE_URL` (Neon), `GEMINI_API_KEY`, `TAVILY_API_KEY`,
   `LANGFUSE_PUBLIC_KEY` / `LANGFUSE_SECRET_KEY` / `LANGFUSE_HOST`, `DEMO_EMAIL_ALLOWLIST`, and
   later `ALLOWED_ORIGINS` and `PUBLIC_UI_URL` (the Vercel URL from step 3). SMTP is optional.
3. The first deploy runs the migrations (including the LangGraph checkpoint tables). Check
   `https://<service>.onrender.com/ready` → `{"status":"ok"}`.
4. Seed the demo user and the example gallery. Render's free plan has no shell, so run the seed
   from your machine against the Neon URL:
   ```bash
   DATABASE_URL='postgresql://…neon…' DEMO_MODE=true uv run python -m app.seed
   ```
   No uv on the machine? Put `DATABASE_URL=…` in a git-ignored `.env.neon` and use the API image
   (`docker compose build api` first); the image also runs the migrations, so this works before
   the first Render deploy too:
   ```bash
   docker run --rm --env-file .env.neon -e DEMO_MODE=true research-agent-api:dev \
     sh -c "alembic upgrade head && python -m app.seed"
   ```

## 3. Vercel (UI)
1. New project → this repository → **Root directory `ui`** (framework: Next.js).
2. Environment variable `API_URL` = the Render URL (`https://scout-research-api.onrender.com`).
   The UI proxies `/api/*` to it, so session cookies stay first-party.
3. Deploy, then put the Vercel URL into Render's `ALLOWED_ORIGINS` and `PUBLIC_UI_URL`.

## 4. Check
- Open the Vercel URL. While Render wakes up (~40 s) the UI shows "Waking up the demo server".
- Sign in with the demo account shown on the login page, open the Library (example reports), then
  start a Quick run and follow it through both checkpoints.
- The run detail page links to the Langfuse trace.

## Free-tier notes
- **Render sleeps when idle, possibly mid-run.** The embedded worker sleeps with it; the run's job
  lease expires and the next wake-up resumes the run from its last checkpoint. Researchers that
  had finished are not repeated.
- **Gemini free tier**: ~10 requests a minute; `LLM_MAX_RPM=8` keeps headroom. Some keys also have a
  daily cap of 20 requests per model, which a quick run (~9 calls) uses up quickly, so `render.yaml`
  sets `LLM_MODEL` to `gemini-3.5-flash-lite` (the model the evaluation used). With a paid key you
  can switch it back to `gemini-3.6-flash` in the Render dashboard. Free-tier data may be used by
  Google, so the demo is for public, non-sensitive topics only.
- **Tavily free tier**: 1,000 credits a month; a quick run uses ~8, a standard run ~15–30.
- **Langfuse Hobby**: 50k units a month; a quick run is ~20 units (measured), a standard run ~35–50.
- **Vercel Hobby** is for personal, non-commercial use: client deployments go on the client's plan.

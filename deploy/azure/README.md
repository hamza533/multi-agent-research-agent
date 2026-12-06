# Azure production profile

Infrastructure as code (Bicep) for running Scout Research in a client's Azure subscription. It is
**validated in CI** (`az bicep build` + `az bicep lint` + `build-params`) but **not deployed by the
project maintainers**. The deploy workflow (`.github/workflows/deploy-azure.yml`) is disabled
until the repository variable `ENABLE_AZURE_DEPLOY` is set to `true`.

The free public demo uses Render + Neon + Vercel instead ([`docs/deploy.md`](../../docs/deploy.md)).

## Architecture

```mermaid
flowchart LR
  user[Analyst / reviewer browser] -->|HTTPS| ui[Next.js UI<br/>client's Vercel plan or<br/>Azure Static Web Apps]
  ui -->|HTTPS /api proxy| api
  subgraph rg[Resource group]
    subgraph cae[Container Apps environment]
      api[api<br/>ingress :8000, SSE<br/>1-4 replicas]
      worker[worker<br/>python -m app.worker<br/>LangGraph runs, 1-4 replicas]
    end
    mi[User-assigned<br/>managed identity]
    kv[(Key Vault<br/>RBAC, purge protection)]
    pg[(PostgreSQL Flexible Server 16<br/>app data + job queue +<br/>LangGraph checkpoints)]
    acr[(Container Registry<br/>Basic)]
    law[(Log Analytics)]
    ai[Application Insights]
  end
  api & worker -. identity .-> mi
  mi -->|AcrPull| acr
  mi -->|Key Vault Secrets User| kv
  api & worker -->|TLS, sslmode=require| pg
  worker -->|search + extract| tavily[Tavily API]
  worker -->|structured output| llm[Gemini API paid tier / Vertex AI]
  worker -->|traces| lf[Langfuse Cloud or self-hosted]
  api & worker -->|logs| ai --> law
```

| File | Creates |
|---|---|
| `main.bicep` | Wires the modules; outputs `apiFqdn`, ACR, Key Vault and Postgres names |
| `modules/identity.bicep` | User-assigned managed identity |
| `modules/monitoring.bicep` | Log Analytics workspace + workspace-based Application Insights |
| `modules/keyvault.bicep` | Key Vault (RBAC mode, soft delete 90 days, purge protection) + Key Vault Secrets User for the identity |
| `modules/postgres.bicep` | PostgreSQL Flexible Server 16 (Burstable B1ms default), database `research`, `require_secure_transport=on`, 7-day backups, optional geo-redundant backups |
| `modules/registry.bicep` | ACR Basic, admin user disabled, AcrPull for the identity |
| `modules/containerapps.bicep` | Container Apps environment (Consumption profile) + `api` and `worker` apps |
| `main.bicepparam` | Example parameters (no secrets) |
| `bicepconfig.json` | Linter rules (security rules raised to errors) |

There is no Blob Storage: the app stores no files (PDFs are rendered on demand), so the API stays
stateless and scales out horizontally. Both apps run the same image
(`<acr>/research-api:<version>`); the worker overrides the command with `python -m app.worker`.
The image CMD runs `alembic upgrade head` (which also creates/upgrades the LangGraph checkpoint
tables) before uvicorn, so migrations apply on every deploy.

## Key Vault secrets (set out-of-band)

| Secret name | Value |
|---|---|
| `database-url` | `postgresql+psycopg://researchadmin:<password>@<postgresFqdn>:5432/research?sslmode=require` (URL-encode the password) |
| `gemini-api-key` | **Paid** Gemini API key (or switch `app/llm.py` to Vertex AI) |
| `tavily-api-key` | Tavily key (pay-as-you-go or a plan) |
| `session-secret` | `openssl rand -base64 48` |
| `langfuse-public-key`, `langfuse-secret-key` | Langfuse project keys (when `enableTracing=true`) |
| `smtp-password` | SMTP password (when `smtpHost` is set) |

> **Client data must not go through the Gemini free tier.** Free-tier prompts may be used by
> Google to improve its products. Production uses the paid Gemini API or Vertex AI.

## How to deploy

Prerequisites: Azure CLI 2.60+ with Bicep, Docker, and rights to create role assignments on the
resource group (Owner, or Contributor + User Access Administrator).

```bash
RG=rg-scout-prod
az group create --name "$RG" --location westeurope

# 1) Infrastructure only (no Container Apps yet: no image or secrets exist)
export POSTGRES_ADMIN_PASSWORD='<strong-password>'
export DEPLOY_APPS=false
# edit main.bicepparam first: allowedOrigins, publicUiUrl, keyVaultAdminPrincipalId
az deployment group create -g "$RG" --name main --parameters deploy/azure/main.bicepparam

# 2) Secrets
KV=$(az deployment group show -g "$RG" -n main --query properties.outputs.keyVaultName.value -o tsv)
PGHOST=$(az deployment group show -g "$RG" -n main --query properties.outputs.postgresFqdn.value -o tsv)
az keyvault secret set --vault-name "$KV" --name database-url \
  --value "postgresql+psycopg://researchadmin:<url-encoded-password>@$PGHOST:5432/research?sslmode=require"
az keyvault secret set --vault-name "$KV" --name gemini-api-key --value '<paid key>'
az keyvault secret set --vault-name "$KV" --name tavily-api-key --value '<key>'
az keyvault secret set --vault-name "$KV" --name session-secret --value "$(openssl rand -base64 48)"
az keyvault secret set --vault-name "$KV" --name langfuse-public-key --value 'pk-lf-…'
az keyvault secret set --vault-name "$KV" --name langfuse-secret-key --value 'sk-lf-…'

# 3) Image
ACR=$(az deployment group show -g "$RG" -n main --query properties.outputs.registryName.value -o tsv)
export IMAGE_TAG=0.1.0
az acr build --registry "$ACR" --image "research-api:$IMAGE_TAG" --target runtime .

# 4) Apps
export DEPLOY_APPS=true
az deployment group create -g "$RG" --name main --parameters deploy/azure/main.bicepparam

# 5) First admin
az containerapp exec -g "$RG" -n ca-scout-api --command "python -m app.cli create-admin"
```

Role assignments can take a few minutes to propagate; if the first revision fails to pull the
image or read a secret, re-run step 4. After the first manual deployment, the GitHub workflow
builds `research-api:<version>` on each published release and redeploys with OIDC workload
identity federation (no client secret in GitHub).

## Backups and restore
- **Automated backups:** daily full + continuous WAL, kept `postgresBackupRetentionDays` (default 7,
  up to 35). **Point-in-time restore** to any second in the window, into a new server:
  `az postgres flexible-server restore -g $RG --name <new> --source-server <server> --restore-time <UTC>`,
  then update the `database-url` secret and restart the apps.
- **Geo-redundant backup:** `postgresGeoRedundantBackup=Enabled` (chosen at server creation only).
- Checkpoints live in the same database, so a restore brings paused runs back exactly as they were.
- **Key Vault:** soft delete (90 days) + purge protection.

## Scaling notes
- **Worker** is where the work is: each replica runs one research run at a time with up to
  `researchConcurrency` researchers in parallel (default 4 on the paid tier). Replicas claim jobs
  with `SELECT … FOR UPDATE SKIP LOCKED`, so two workers never run the same job; a replica that dies
  mid-run loses its lease and another one resumes the run from its LangGraph checkpoint.
- **Throughput limit** is the LLM provider's rate limit, enforced globally by the Postgres-backed
  limiter (`llmMaxRpm`), not worker CPU. A standard report makes ~10–14 LLM calls.
- **API:** 1–4 replicas; Server-Sent Events streams count as concurrent requests (rule at 80 per
  replica). Events are read from Postgres, so any replica can serve any run's stream.
- **Postgres:** B1ms is enough for ~50 reports/month; B2s from a few hundred a month, or when CPU
  credits run low. Use General Purpose (`Standard_D2ds_v5`) for zone-redundant HA.
- **Retention:** `runRetentionDays` (default 365 in production) purges runs, notes, sources, events
  and checkpoints.

## Security summary
- **Managed identity everywhere:** image pulls (AcrPull) and secrets (Key Vault references). ACR
  admin user disabled; no keys or passwords in app settings.
- **Database:** TLS enforced; admin password supplied at deploy time, never committed.
- **HTTPS only:** Container Apps ingress with `allowInsecure=false`; session cookies `Secure`,
  `HttpOnly`, `SameSite=Lax`; CSRF on state-changing requests; Argon2 password hashes.
- **Untrusted web content** is sanitised and wrapped as data before any prompt; quotes must appear
  verbatim in the page; citations that don't map to a collected note are removed.
- **Containers:** non-root user, pinned base images, Trivy scan in CI, tagged by release version.
- **CI/CD:** OIDC federation, least-privilege workflow permissions, actions pinned by SHA,
  Dependabot + CodeQL.
- **Logs:** JSON with request/job IDs; no page text, report text, personal data or secrets.

`az bicep lint` passes with no errors or warnings; security-relevant rules are raised to `error`
in `bicepconfig.json`.

## Monthly cost estimate

> **Estimates from public list prices**, to be confirmed with the
> [Azure pricing calculator](https://azure.microsoft.com/pricing/calculator/), the Gemini API
> pricing page, Tavily's pricing and Langfuse's pricing before quoting a client. USD,
> pay-as-you-go, East US, compiled 2026-12-04; taxes excluded.

**Assumptions**
- A **standard** report: 5 sub-questions × 5 sources, 2 search queries each, up to 2 revision
  loops → ~10 LLM calls, ~81.5k input + ~15k output tokens, 15 Tavily credits (the planner's own
  estimate; `make eval` measured $0.096 for a quick report at the same prices).
- Gemini Flash paid tier at **$1.50 / 1M input and $7.50 / 1M output tokens** (the list price used
  in `.env.example`) → ≈ **$0.24 per report**; Tavily pay-as-you-go at **$0.008 per credit** →
  **$0.12 per report**. Variable cost ≈ **$0.36 per report**.
- Container Apps consumption: api 0.5 vCPU / 1 GiB and worker 1 vCPU / 2 GiB, one replica each
  24/7, billed at the **active** rate as an upper bound ($0.000024 per vCPU-s, $0.000003 per
  GiB-s) minus the monthly free grant. At 500/month a second worker runs 10% of the month.
- PostgreSQL Flexible Server: B1ms + 32 GB ≈ $16.09; B2s + 32 GB ≈ $53.32.
- Log Analytics ingestion $2.30/GB: ~1 GB (50) / ~3 GB (500).
- Langfuse Cloud **Core** plan, assumed **$29/month** (data retention and more than two users; the
  free Hobby plan's 50k units would cover ~1,000 standard runs a month at ~40–50 units each).
- ACR Basic ≈ $5.00; Key Vault ≈ $0.05. Egress inside the free 100 GB. UI hosting not included.

| Item | 50 reports / month | 500 reports / month |
|---|---:|---:|
| Gemini Flash (paid tier) | $11.78 | $117.75 |
| Tavily search + extract | $6.00 | $60.00 |
| Container Apps (api + worker) | $112.86 | $120.74 |
| PostgreSQL (B1ms / B2s) + 32 GB | $16.09 | $53.32 |
| Log Analytics / App Insights | $2.30 | $6.90 |
| Langfuse Cloud Core | $29.00 | $29.00 |
| Container Registry Basic | $5.00 | $5.00 |
| Key Vault | $0.05 | $0.05 |
| **Total** | **≈ $183** | **≈ $393** |
| **Per report** | **≈ $3.66** | **≈ $0.79** |

How to lower it: Container Apps is the largest fixed cost at low volume. Idle replicas bill at the
much lower idle rate, and a worker with `minReplicas: 0` (scaled by a KEDA Postgres rule on queued
jobs) removes most of it for teams that run a few reports a week; realistic bills at 50/month are
often $60–80 lower than this upper bound. At high volume the LLM dominates: Quick depth roughly
halves it, and Gemini batch/context caching lowers it further.

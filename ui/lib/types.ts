// Mirrors app/schemas.py (docs/api.md).
export type Role = "admin" | "analyst" | "reviewer";
export type ReportType = "overview" | "comparison" | "market_scan";
export type Depth = "quick" | "standard" | "deep";
export type Support = "supported" | "partial" | "unsupported";
export type RunStatus =
  | "planning"
  | "awaiting_plan_approval"
  | "researching"
  | "writing"
  | "reviewing"
  | "awaiting_report_approval"
  | "approved"
  | "rejected"
  | "cancelled"
  | "failed"
  | "partial";

export interface User {
  id: string;
  email: string;
  name: string;
  roles: Role[];
}

export interface SessionResponse {
  user: User;
  csrf_token: string;
}

export interface AuthConfig {
  demo_mode: boolean;
  demo_credentials: { email: string; password: string } | null;
}

export interface SourceRules {
  allowed_domains: string[];
  blocked_domains: string[];
  recency_months: number | null;
  language: string | null;
  region: string | null;
}

export interface RunCreate {
  topic: string;
  focus: string;
  report_type: ReportType;
  depth: Depth;
  rules: SourceRules;
}

export interface SubQuestion {
  id: string;
  question: string;
  intents: string[];
}

export interface Estimate {
  sub_questions: number;
  sources: number;
  llm_calls: number;
  tokens: number;
  tavily_credits: number;
  cost_usd: string;
  minutes_low: number;
  minutes_high: number;
}

export interface Plan {
  version: number;
  sub_questions: SubQuestion[];
  outline: string[];
  estimate: Estimate;
  created_by: string;
  approved_at: string | null;
  created_at: string;
}

export interface RunSummary {
  id: string;
  topic: string;
  status: RunStatus;
  report_type: ReportType;
  depth: Depth;
  created_at: string;
  finished_at: string | null;
  created_by: string | null;
  est_cost_usd: string;
  sources: number;
  notes: number;
  is_example: boolean;
}

export interface UsageByAgent {
  agent: string;
  calls: number;
  tokens: number;
  cost_usd: string;
  ms: number;
}

export interface Budgets {
  max_cost_usd: string;
  max_minutes: number;
  max_sources: number;
  max_llm_calls: number;
  max_tokens: number;
  max_sources_per_question: number;
  max_revision_loops: number;
  min_distinct_domains: number;
  research_concurrency: number;
}

export interface RunDetail extends RunSummary {
  options: {
    focus: string;
    report_type: ReportType;
    depth: Depth;
    rules: SourceRules;
  };
  budgets: Budgets;
  tokens_in: number;
  tokens_out: number;
  llm_calls: number;
  search_calls: number;
  extract_calls: number;
  active_seconds: number;
  partial_reason: string | null;
  error: string | null;
  trace_url: string | null;
  graph_version: string;
  plan: Plan | null;
  latest_report_version: number | null;
  usage_by_agent: UsageByAgent[];
  can_approve_plan: boolean;
  can_review_report: boolean;
}

export interface RunEvent {
  seq: number;
  type: string;
  payload: Record<string, unknown>;
  ts: string;
}

export interface Sentence {
  text: string;
  claim_id: string | null;
  cites: number[];
}

export interface ReportSection {
  heading: string;
  kind: "text" | "list";
  paragraphs: Sentence[][];
}

export interface Claim {
  id: string;
  section: string;
  text: string;
  notes: number[];
  sources: number[];
  support: Support | null;
  reason: string | null;
}

export interface ReportSource {
  number: number;
  source_id: number;
  title: string;
  url: string;
  domain: string;
  published_at: string | null;
  notes: number[];
}

export interface Review {
  version: number;
  claims: number;
  supported: number;
  partial: number;
  unsupported: number;
  coverage: { covered: number; total: number; uncovered: string[] };
  distinct_domains: number;
  domains: string[];
  min_domains: number;
  issues: { claim_id: string; support: Support; reason: string }[];
  route: "writer" | "research" | "human";
  loop: number;
  max_loops: number;
  summary: string;
}

export interface Report {
  id: number;
  run_id: string;
  version: number;
  title: string;
  markdown: string;
  body: ReportSection[];
  claims: Claim[];
  sources: ReportSource[];
  review: Review | null;
  is_partial: boolean;
  partial_reason: string | null;
  status: "draft" | "approved" | "rejected" | "superseded";
  trigger: string;
  human_comment: string | null;
  override_reason: string | null;
  approved_by_name: string | null;
  approved_at: string | null;
  created_at: string;
}

export interface ReportVersion {
  version: number;
  status: string;
  trigger: string;
  created_at: string;
  supported: number;
  partial: number;
  unsupported: number;
}

export interface Source {
  id: number;
  sub_question_id: string;
  url: string;
  title: string;
  domain: string;
  published_at: string | null;
  quality_score: number;
  notes: number;
}

export interface Note {
  num: number;
  sub_question_id: string;
  source_id: number;
  quote: string;
  summary: string;
  relevance: number;
}

export interface Delivery {
  id: number;
  recipients: string[];
  status: "queued" | "sent" | "failed";
  error: string | null;
  created_at: string;
  sent_at: string | null;
}

export interface LibraryItem {
  run_id: string;
  report_id: number;
  title: string;
  topic: string;
  report_type: ReportType;
  approved_at: string | null;
  approved_by: string | null;
  sources: number;
  domains: number;
  support_rate: number | null;
  tags: string[];
  is_example: boolean;
  is_partial: boolean;
}

export interface AppSettings {
  demo_mode: boolean;
  worker_mode: string;
  llm_model: string;
  llm_max_rpm: number;
  integrations: {
    llm: boolean;
    llm_provider: string;
    search: boolean;
    search_provider: string;
    tracing: boolean;
    email: boolean;
  };
  limits: Record<string, string | number>;
  demo: { daily_runs: number; daily_cost_usd: string; email_allowlist: string[] };
  retention_days: number;
}

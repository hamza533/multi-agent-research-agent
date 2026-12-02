// Typed client for the API (app/schemas.py). All calls go through the Next.js rewrite at /api so cookies are first-party.
import type {
  AppSettings,
  AuthConfig,
  Delivery,
  LibraryItem,
  Note,
  Plan,
  Report,
  ReportVersion,
  Role,
  RunCreate,
  RunDetail,
  RunEvent,
  RunSummary,
  SessionResponse,
  Source,
  User,
} from "./types";

export interface PlanEdit {
  sub_questions: { question: string; intents: string[] }[];
  outline: string[];
}

export const API_BASE = "/api";

export class ApiError extends Error {
  readonly status: number;
  readonly detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const prefix = `${name}=`;
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) return decodeURIComponent(trimmed.slice(prefix.length));
  }
  return null;
}

// The csrf token is also returned by /auth/login and /auth/me; keep the latest copy in case the
// cookie is not readable (e.g. set on a different path).
let csrfToken: string | null = null;
export function setCsrfToken(token: string | null) {
  csrfToken = token;
}

function redirectToLogin() {
  if (typeof window === "undefined") return;
  if (window.location.pathname.startsWith("/login")) return;
  const next = window.location.pathname + window.location.search;
  window.location.assign(`/login?next=${encodeURIComponent(next)}`);
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  query?: Record<string, string | number | undefined | null>;
  /** Skip the automatic redirect to /login on 401 (used by auth endpoints). */
  noAuthRedirect?: boolean;
  signal?: AbortSignal;
}

export function apiUrl(path: string, query?: RequestOptions["query"]): string {
  const params = new URLSearchParams();
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== "") params.set(k, String(v));
    }
  }
  const qs = params.toString();
  return `${API_BASE}${path}${qs ? `?${qs}` : ""}`;
}

async function parseError(res: Response): Promise<string> {
  try {
    const data: unknown = await res.json();
    if (data && typeof data === "object" && "detail" in data) {
      const detail = (data as { detail: unknown }).detail;
      if (typeof detail === "string") return detail;
      if (Array.isArray(detail)) {
        // FastAPI validation errors: [{loc, msg, type}]
        // Form validation errors: their wording is technical, so give one plain message.
        return "Some of the details aren’t valid. Please check them and try again.";
      }
    }
  } catch {
    /* not JSON */
  }
  return friendlyStatus(res.status);
}

/** Plain-language fallback when the server gives no readable reason. */
function friendlyStatus(status: number): string {
  if (status === 401) return "Your session has ended. Please sign in again.";
  if (status === 403) return "You don’t have permission to do that.";
  if (status === 404) return "We couldn’t find that. It may have been deleted.";
  if (status === 429)
    return "That’s a lot of requests at once. Please wait a moment and try again.";
  if (status >= 502 && status <= 504)
    return "The server is waking up or busy. Please try again in a moment.";
  if (status >= 500) return "Something went wrong on our side. Please try again in a moment.";
  return "Something went wrong. Please try again.";
}

export async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const method = (opts.method ?? "GET").toUpperCase();
  const headers: Record<string, string> = { Accept: "application/json" };
  let body: BodyInit | undefined;
  if (opts.body instanceof FormData) {
    body = opts.body;
  } else if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  if (UNSAFE_METHODS.has(method)) {
    const token = readCookie("csrf_token") ?? csrfToken;
    if (token) headers["X-CSRF-Token"] = token;
  }
  let res: Response;
  try {
    res = await fetch(apiUrl(path, opts.query), {
      method,
      headers,
      body,
      credentials: "include",
      cache: "no-store",
      signal: opts.signal,
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ApiError(0, "Could not reach the server. Check your connection and try again.");
  }
  if (res.status === 401 && !opts.noAuthRedirect) {
    redirectToLogin();
  }
  if (!res.ok) {
    throw new ApiError(res.status, await parseError(res));
  }
  if (res.status === 204) return undefined as T;
  const type = res.headers.get("content-type") ?? "";
  if (type.includes("application/json")) return (await res.json()) as T;
  return (await res.text()) as unknown as T;
}

// ---- Health ----
export const health = (signal?: AbortSignal) =>
  request<{ status: string }>("/health", { noAuthRedirect: true, signal });

// ---- Auth ----
export const auth = {
  config: () => request<AuthConfig>("/auth/config", { noAuthRedirect: true }),
  me: () => request<SessionResponse>("/auth/me", { noAuthRedirect: true }),
  login: (email: string, password: string) =>
    request<SessionResponse>("/auth/login", {
      method: "POST",
      body: { email, password },
      noAuthRedirect: true,
    }),
  logout: () => request<void>("/auth/logout", { method: "POST", noAuthRedirect: true }),
};

// ---- Runs ----
export const runs = {
  create: (body: RunCreate) => request<RunSummary>("/runs", { method: "POST", body }),
  list: (params: { q?: string; status?: string; limit?: number } = {}, signal?: AbortSignal) =>
    request<{ items: RunSummary[]; total: number }>("/runs", { query: { ...params }, signal }),
  get: (id: string, signal?: AbortSignal) =>
    request<RunDetail>(`/runs/${encodeURIComponent(id)}`, { signal }),
  decidePlan: (id: string, action: "approve" | "cancel", edits?: PlanEdit) =>
    request<RunSummary>(`/runs/${encodeURIComponent(id)}/plan/decision`, {
      method: "POST",
      body: edits ? { action, edits } : { action },
    }),
  savePlan: (id: string, edits: PlanEdit) =>
    request<Plan>(`/runs/${encodeURIComponent(id)}/plan`, { method: "PUT", body: edits }),
  decideReport: (
    id: string,
    action: "approve" | "request_changes" | "reject",
    comment = "",
    override_reason = "",
  ) =>
    request<RunSummary>(`/runs/${encodeURIComponent(id)}/report/decision`, {
      method: "POST",
      body: { action, comment, override_reason },
    }),
  events: (id: string, after = 0, types = "") =>
    request<RunEvent[]>(`/runs/${encodeURIComponent(id)}/events.json`, {
      query: { after, types },
    }),
  eventsUrl: (id: string) => apiUrl(`/runs/${encodeURIComponent(id)}/events`),
  audit: (id: string) =>
    request<{ action: string; actor: string; detail: Record<string, unknown>; at: string }[]>(
      `/runs/${encodeURIComponent(id)}/audit`,
    ),
};

// ---- Reports ----
export const reports = {
  get: (runId: string, version?: number) =>
    request<Report>(`/runs/${encodeURIComponent(runId)}/report`, { query: { version } }),
  versions: (runId: string) =>
    request<ReportVersion[]>(`/runs/${encodeURIComponent(runId)}/reports`),
  sources: (runId: string) => request<Source[]>(`/runs/${encodeURIComponent(runId)}/sources`),
  notes: (runId: string) => request<Note[]>(`/runs/${encodeURIComponent(runId)}/notes`),
  pdfUrl: (runId: string, inline = false) =>
    apiUrl(`/runs/${encodeURIComponent(runId)}/report/export.pdf`, { inline: inline ? 1 : null }),
  markdownUrl: (runId: string) => apiUrl(`/runs/${encodeURIComponent(runId)}/report/export.md`),
  email: (runId: string, recipients: string[], attach_pdf: boolean) =>
    request<Delivery>(`/runs/${encodeURIComponent(runId)}/report/email`, {
      method: "POST",
      body: { recipients, attach_pdf },
    }),
  deliveries: (runId: string) =>
    request<Delivery[]>(`/runs/${encodeURIComponent(runId)}/deliveries`),
};

export const library = {
  list: (params: { q?: string; report_type?: string; examples?: boolean } = {}) =>
    request<{ items: LibraryItem[]; total: number }>("/library", {
      query: {
        ...params,
        examples: params.examples === undefined ? null : String(params.examples),
      },
    }),
};

export const settingsApi = {
  get: () => request<AppSettings>("/settings"),
};

export const usersApi = {
  list: () => request<User[]>("/users"),
  create: (email: string, name: string, password: string, roles: Role[]) =>
    request<User>("/users", { method: "POST", body: { email, name, password, roles } }),
};

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.detail;
  return "Something went wrong. Please try again.";
}

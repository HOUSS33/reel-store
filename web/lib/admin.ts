"use client";

import { API_URL, apiError, type Product } from "./api";

const TOKEN_KEY = "reelstore_admin_token";

export function getToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

export function setToken(t: string) {
  try {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

export class AuthError extends Error {}

export async function adminFetch<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", "X-Admin-Token": getToken(), ...(init.headers || {}) },
  });
  if (res.status === 401) throw new AuthError("Invalid admin token");
  if (!res.ok) throw new Error(await apiError(res));
  return (await res.json()) as T;
}

/** Multipart upload (no JSON content-type, the browser sets the boundary). */
export async function adminUpload<T = unknown>(path: string, form: FormData): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, { method: "POST", headers: { "X-Admin-Token": getToken() }, body: form });
  if (res.status === 401) throw new AuthError("Invalid admin token");
  if (!res.ok) throw new Error(await apiError(res));
  return (await res.json()) as T;
}

export type JobStatus =
  | "QUEUED_INGEST"
  | "PENDING_APPROVAL"
  | "SCHEDULED"
  | "PUBLISHED"
  | "HOLD_RULE_BLOCKED"
  | "FAILED";

export type Job = {
  id: number;
  source_url: string;
  status: JobStatus;
  product_id: number | null;
  product: Product | null;
  thumb_url: string | null;
  has_final_video: boolean;
  final_video_url: string | null;
  yt_title: string | null;
  yt_description: string | null;
  yt_tags: string[];
  scheduled_at: string | null;
  published_at: string | null;
  youtube_video_id: string | null;
  error_message: string | null;
  log: string;
  approved: boolean;
  created_at: string;
};

export type Order = {
  id: number;
  customer_name: string;
  email: string | null;
  phone: string;
  address: string;
  city: string;
  items: { product_id: number; name: string; unit_price: number; quantity: number; line_total: number }[];
  total_amount: number;
  payment_method: string;
  status: string;
  created_at: string;
};

export type Rules = {
  timezone: string;
  allowed_weekdays: number[];
  posting_windows: [number, number][];
  max_uploads_per_day: number;
  min_gap_hours: number;
  category_cooldown_hours: number;
  require_approval: boolean;
  default_privacy: "private" | "unlisted" | "public";
};

export type Health = {
  ok: boolean;
  dry_run: boolean;
  ffmpeg: boolean;
  llm_providers: string[];
  youtube: { dry_run: boolean; client_secrets_present: boolean; token_present: boolean };
};

export function fmtInTz(iso: string | null, tz: string): string {
  if (!iso) return "-";
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      weekday: "short",
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

/** ISO (UTC) -> "YYYY-MM-DDTHH:mm" wall-clock in tz, for datetime-local inputs. */
export function toLocalInput(iso: string | null, tz: string): string {
  const d = iso ? new Date(iso) : new Date(Date.now() + 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}`;
}

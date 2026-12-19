export const API_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");
export const STORE_NAME = process.env.NEXT_PUBLIC_STORE_NAME || "The Reel Store";
export const CURRENCY = process.env.NEXT_PUBLIC_CURRENCY || "USD";

export type Product = {
  id: number;
  slug: string;
  name: string;
  short_description: string;
  price: number;
  category: string;
  image_url: string | null;
  video_url: string | null;
  youtube_video_id: string | null;
  is_active: boolean;
  created_at: string;
};

export function mediaUrl(path?: string | null): string {
  if (!path) return "";
  return path.startsWith("http") ? path : `${API_URL}${path}`;
}

export function formatPrice(n: number): string {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: CURRENCY }).format(n);
  } catch {
    return `${n.toFixed(2)} ${CURRENCY}`;
  }
}

export function isRealYoutubeId(id?: string | null): id is string {
  return !!id && !id.startsWith("dryrun-");
}

async function fetchJson<T>(base: string, path: string): Promise<{ ok: boolean; data: T | null; status: number }> {
  const res = await fetch(`${base.replace(/\/$/, "")}${path}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  return { ok: res.ok, data: res.ok ? ((await res.json()) as T) : null, status: res.status };
}

/** Server-side GET: tries the private network URL (Railway) first, then the public API URL. */
async function serverGet<T>(path: string): Promise<T | null> {
  const bases = [process.env.API_INTERNAL_URL, API_URL].filter((b): b is string => !!b);
  for (const base of bases) {
    try {
      const r = await fetchJson<T>(base, path);
      if (r.ok) return r.data;
      if (r.status === 404) return null;
    } catch {
      /* unreachable: try next base */
    }
  }
  return null;
}

export const getProducts = () => serverGet<Product[]>("/api/products");
export const getCategories = () => serverGet<string[]>("/api/categories");
export const getProduct = (slug: string) => serverGet<Product>(`/api/products/${encodeURIComponent(slug)}`);

export async function apiError(res: Response): Promise<string> {
  try {
    const data = await res.json();
    if (typeof data.detail === "string") return data.detail;
    if (Array.isArray(data.detail)) return data.detail.map((d: { msg: string }) => d.msg).join(", ");
  } catch {
    /* ignore */
  }
  return `Request failed (${res.status})`;
}

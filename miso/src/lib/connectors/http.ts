/** Network helpers for connectors: timeout, exponential backoff with jitter, Retry-After, bounded concurrency. */
export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const UA = "MisoPersonalCareerCompanion/1.0 (personal use; polite, rate-limited)";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface FetchOpts { retries?: number; baseMs?: number; timeoutMs?: number; headers?: Record<string, string>; method?: string; body?: string }
export interface FetchMeta { attempts: number; latencyMs: number }

export async function fetchRetry(url: string, o: FetchOpts = {}): Promise<{ res: Response; meta: FetchMeta }> {
  const retries = o.retries ?? 3, base = o.baseMs ?? 400, timeout = o.timeoutMs ?? 12_000;
  const t0 = Date.now();
  let last: unknown;
  for (let attempt = 1; attempt <= retries + 1; attempt++) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeout);
    try {
      const res = await fetch(url, { method: o.method ?? "GET", body: o.body, headers: { "user-agent": UA, accept: "application/json, application/xml, text/xml, */*", ...o.headers }, signal: ac.signal, redirect: "follow", cache: "no-store" });
      clearTimeout(timer);
      if (res.status === 429 || res.status >= 500) {
        last = new HttpError(res.status, `HTTP ${res.status}`);
        if (attempt > retries) { return { res, meta: { attempts: attempt, latencyMs: Date.now() - t0 } }; }
        const ra = Number(res.headers.get("retry-after"));
        await sleep(Number.isFinite(ra) && ra > 0 ? Math.min(ra * 1000, 8000) : base * 2 ** (attempt - 1) + Math.random() * 150);
        continue;
      }
      return { res, meta: { attempts: attempt, latencyMs: Date.now() - t0 } };
    } catch (e) {
      clearTimeout(timer);
      last = e;
      if (attempt > retries) break;
      await sleep(base * 2 ** (attempt - 1) + Math.random() * 150);
    }
  }
  throw last instanceof Error ? last : new Error("network error");
}

export async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
  }));
  return out;
}

const TOKEN_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,60}$/;
export const validToken = (t: string) => TOKEN_RE.test(t);

/** Block private / loopback / link-local targets for user-supplied URLs (SSRF guard). */
export function isPublicHttpsUrl(u: string): boolean {
  try {
    const url = new URL(u);
    if (url.protocol !== "https:") return false;
    const h = url.hostname.toLowerCase();
    if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || !h.includes(".")) return false;
    if (/^\d+\.\d+\.\d+\.\d+$/.test(h) || h.includes(":") || h.startsWith("[")) return false; // no raw IPs
    if (url.username || url.password) return false;
    return true;
  } catch { return false; }
}

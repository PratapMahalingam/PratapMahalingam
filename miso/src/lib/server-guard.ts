import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

const buckets = new Map<string, { n: number; reset: number }>();

export function clientIp(req: NextRequest): string {
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
}

/** Fixed-window in-memory rate limit. Good enough for a single-user deployment; resets on cold start. */
export function rateLimit(req: NextRequest, bucket: string, max: number, windowMs = 60_000): NextResponse | null {
  const key = `${bucket}:${clientIp(req)}`;
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.reset < now) { buckets.set(key, { n: 1, reset: now + windowMs }); if (buckets.size > 2000) for (const [k, v] of buckets) if (v.reset < now) buckets.delete(k); return null; }
  b.n++;
  if (b.n > max) return NextResponse.json({ error: "Too many requests. Slow down a little.", retryAfterSec: Math.ceil((b.reset - now) / 1000) }, { status: 429, headers: { "retry-after": String(Math.ceil((b.reset - now) / 1000)) } });
  return null;
}

function same(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Access gate. If MISO_ACCESS_TOKEN is set, it is required. If a paid key is configured
 * and no token exists, paid routes are refused outside `next dev` so a public deployment
 * can never be used to spend your money.
 */
export function gate(req: NextRequest, paid = false): NextResponse | null {
  const token = process.env.MISO_ACCESS_TOKEN;
  if (token) {
    const given = req.headers.get("x-miso-token") ?? "";
    if (!given || !same(given, token)) return NextResponse.json({ error: "Access token missing or wrong. Enter it in Profile → Settings." }, { status: 401 });
    return null;
  }
  if (paid && process.env.NODE_ENV === "production") return NextResponse.json({ error: "Paid services are locked until MISO_ACCESS_TOKEN is set on the server." }, { status: 403 });
  return null;
}

export async function readJson<T>(req: NextRequest, maxBytes = 200_000): Promise<T | NextResponse> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > maxBytes) return NextResponse.json({ error: "Request too large" }, { status: 413 });
  try {
    const text = await req.text();
    if (text.length > maxBytes) return NextResponse.json({ error: "Request too large" }, { status: 413 });
    return JSON.parse(text) as T;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
}

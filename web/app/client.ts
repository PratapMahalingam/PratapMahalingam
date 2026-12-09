"use client";
/** Browser-side call through the same-origin proxy. The CSRF header is required by the backend for cookie-authenticated writes. */
export async function call<T = any>(method: string, path: string, body?: unknown, raw?: BodyInit, ctype?: string): Promise<{ ok: boolean; status: number; data?: T; error?: string }> {
  try {
    const r = await fetch(path, { method, credentials: "same-origin", headers: { "X-Requested-With": "elsewhere", ...(body ? { "Content-Type": "application/json" } : ctype ? { "Content-Type": ctype } : {}) }, body: raw ?? (body ? JSON.stringify(body) : undefined) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, status: r.status, data: j } : { ok: false, status: r.status, error: j.detail ?? `Error ${r.status}` };
  } catch { return { ok: false, status: 0, error: "Backend unreachable" }; }
}

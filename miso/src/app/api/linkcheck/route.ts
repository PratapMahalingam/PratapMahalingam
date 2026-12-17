import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { fetchRetry, isPublicHttpsUrl, mapLimit } from "@/lib/connectors/http";
import { gate, rateLimit, readJson } from "@/lib/server-guard";

export const dynamic = "force-dynamic";
const Body = z.object({ urls: z.array(z.string().max(1000)).min(1).max(25) });

export async function POST(req: NextRequest) {
  const blocked = gate(req) ?? rateLimit(req, "linkcheck", 10);
  if (blocked) return blocked;
  const raw = await readJson<unknown>(req);
  if (raw instanceof NextResponse) return raw;
  const p = Body.safeParse(raw);
  if (!p.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const out = await mapLimit(p.data.urls, 5, async (url) => {
    if (!isPublicHttpsUrl(url)) return { url, state: "skipped" as const, detail: "Only public https links are checked" };
    try {
      let { res } = await fetchRetry(url, { method: "HEAD", retries: 1, timeoutMs: 8000 });
      if (res.status === 405 || res.status === 403 || res.status === 400) ({ res } = await fetchRetry(url, { method: "GET", retries: 0, timeoutMs: 8000 }));
      const state = res.ok ? "live" : res.status === 404 || res.status === 410 ? "gone" : res.status === 403 || res.status === 429 ? "blocked" : "error";
      return { url, state, status: res.status, detail: state === "blocked" ? "The site refused an automated check; open it manually" : undefined };
    } catch (e) {
      return { url, state: "error" as const, detail: e instanceof Error ? e.message : "unreachable" };
    }
  });
  return NextResponse.json({ checkedAt: new Date().toISOString(), results: out });
}

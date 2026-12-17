import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { runAdapter, SUPPORTED, UNSUPPORTED_NOTE } from "@/lib/connectors/adapters";
import { mapLimit } from "@/lib/connectors/http";
import { buildOpportunity } from "@/lib/enrich";
import { isRelevantTitle } from "@/lib/relevance";
import { isUnpaid } from "@/lib/parse";
import { gate, rateLimit, readJson } from "@/lib/server-guard";
import type { Opportunity, SourceHealth } from "@/lib/types";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

const Body = z.object({
  sources: z.array(z.object({ id: z.string().max(120), type: z.string().max(30), token: z.string().min(1).max(300), company: z.string().max(120) })).min(1).max(60),
  relevantOnly: z.boolean().default(true),
});

export async function POST(req: NextRequest) {
  const blocked = gate(req) ?? rateLimit(req, "discover", 30);
  if (blocked) return blocked;
  const raw = await readJson<unknown>(req);
  if (raw instanceof NextResponse) return raw;
  const parsed = Body.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "Bad request", issues: parsed.error.issues.slice(0, 3) }, { status: 400 });
  const { sources, relevantOnly } = parsed.data;
  const now = new Date().toISOString();

  const results = await mapLimit(sources, 5, async (src) => {
    const t0 = Date.now();
    if (!SUPPORTED.includes(src.type as never)) {
      const h: SourceHealth = { id: src.id, ok: false, status: "unsupported", message: UNSUPPORTED_NOTE[src.type] ?? "No connector for this source type", lastAttempt: now };
      return { id: src.id, health: h, jobs: [] as Opportunity[], boardSize: 0 };
    }
    try {
      const r = await runAdapter({ type: src.type as never, token: src.token }, isRelevantTitle);
      const boardSize = r.jobs.length;
      const jobs: Opportunity[] = [];
      for (const j of r.jobs) {
        if (!j.title || (relevantOnly && !isRelevantTitle(j.title))) continue;
        const opp = buildOpportunity({ ...j, company: j.company || r.company || src.company }, { type: src.type as never, id: src.id, companyName: src.company, boardSize }, now);
        if (isUnpaid(opp.title, opp.description)) continue; // unpaid roles are excluded by your rules
        if (opp.country === "India" && opp.remote !== "yes") continue; // India-only roles are excluded
        jobs.push(opp);
      }
      const health: SourceHealth = { id: src.id, ok: true, status: "ok", count: jobs.length, message: `${boardSize} openings on the board, ${jobs.length} relevant`, lastAttempt: now, lastSuccess: now, latencyMs: r.latencyMs, attempts: r.attempts };
      return { id: src.id, health, jobs, boardSize };
    } catch (e) {
      const status = (e as { status?: number }).status;
      const health: SourceHealth = { id: src.id, ok: false, status: status === 404 ? "not-found" : status === 429 ? "rate-limited" : "error", message: e instanceof Error ? e.message : "Unknown error", lastAttempt: now, latencyMs: Date.now() - t0 };
      return { id: src.id, health, jobs: [] as Opportunity[], boardSize: 0 };
    }
  });
  return NextResponse.json({ fetchedAt: now, results }, { headers: { "cache-control": "no-store" } });
}

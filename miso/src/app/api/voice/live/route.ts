import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { liveInstructions } from "@/lib/persona";
import { gate, rateLimit, readJson } from "@/lib/server-guard";

export const dynamic = "force-dynamic";
const Body = z.object({ sdp: z.string().min(10).max(60_000), tanglish: z.boolean().default(false) });

/**
 * Mode B — conversational voice via OpenAI GPT-Live over WebRTC.
 * Flow follows the official guide (developers.openai.com/api/docs/guides/voice-webrtc?api=live, checked 2026-12-17):
 * browser SDP offer -> this server -> POST https://api.openai.com/v1/live/sessions -> SDP answer back to the browser.
 * The API key never reaches the browser. UNTESTED against the live API (no key was available when built).
 * BILLING: voice duration is billed by OpenAI; creating a session bills 15 s up front. Nothing runs unless you press the button.
 */
export async function POST(req: NextRequest) {
  const blocked = gate(req, true) ?? rateLimit(req, "live", 6);
  if (blocked) return blocked;
  const key = process.env.OPENAI_API_KEY;
  if (!key) return NextResponse.json({ configured: false, error: "OpenAI voice is not configured (optional)." }, { status: 501 });
  const raw = await readJson<unknown>(req, 80_000);
  if (raw instanceof NextResponse) return raw;
  const p = Body.safeParse(raw);
  if (!p.success) return NextResponse.json({ error: "An SDP offer is required" }, { status: 400 });
  try {
    const r = await fetch("https://api.openai.com/v1/live/sessions", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ session: { model: process.env.OPENAI_LIVE_MODEL || "gpt-live-1.1", instructions: liveInstructions(p.data.tanglish) }, transport: { type: "webrtc", sdp: p.data.sdp } }),
      signal: AbortSignal.timeout(20_000),
    });
    const text = await r.text();
    if (!r.ok) return NextResponse.json({ error: `OpenAI session creation failed (${r.status})` }, { status: r.status === 401 || r.status === 403 ? 502 : r.status });
    return new NextResponse(text, { status: 201, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Live session request failed" }, { status: 502 });
  }
}

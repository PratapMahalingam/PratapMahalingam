import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { gate, rateLimit, readJson } from "@/lib/server-guard";

export const dynamic = "force-dynamic";
const Body = z.object({ text: z.string().min(1).max(1500), voice: z.string().max(40).optional(), instructions: z.string().max(400).optional(), speed: z.number().min(0.5).max(1.5).optional(), provider: z.enum(["openai", "alt"]).default("openai") });

/**
 * Text → speech passthrough (streams audio back).
 *  provider "alt"   : any OpenAI-compatible /v1/audio/speech server you host (Mode C), set ALT_TTS_URL.
 *  provider "openai": OpenAI Speech API (Mode B). OpenAI's docs list gpt-4o-mini-tts / tts-1 as deprecated with
 *                     shutdown on 2027-01-06, so you must opt in by setting OPENAI_TTS_MODEL yourself.
 */
export async function POST(req: NextRequest) {
  const blocked = gate(req, true) ?? rateLimit(req, "speech", 30);
  if (blocked) return blocked;
  const raw = await readJson<unknown>(req, 20_000);
  if (raw instanceof NextResponse) return raw;
  const p = Body.safeParse(raw);
  if (!p.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const alt = p.data.provider === "alt";
  const url = alt ? process.env.ALT_TTS_URL : "https://api.openai.com/v1/audio/speech";
  const key = alt ? process.env.ALT_TTS_API_KEY : process.env.OPENAI_API_KEY;
  const model = alt ? process.env.ALT_TTS_MODEL : process.env.OPENAI_TTS_MODEL;
  if (!url || (!alt && (!key || !model))) return NextResponse.json({ configured: false, error: alt ? "No alternative speech server configured (optional)." : "OpenAI speech is not configured (optional)." }, { status: 501 });
  if (alt && !/^https?:\/\//i.test(url)) return NextResponse.json({ error: "ALT_TTS_URL must be http(s)" }, { status: 500 });
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify({ model: model || undefined, input: p.data.text, voice: p.data.voice || process.env.ALT_TTS_VOICE || "marin", instructions: p.data.instructions, speed: p.data.speed, response_format: "mp3" }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!r.ok || !r.body) return NextResponse.json({ error: `Speech server returned ${r.status}` }, { status: 502 });
    return new NextResponse(r.body, { headers: { "content-type": r.headers.get("content-type") ?? "audio/mpeg", "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Speech request failed" }, { status: 502 });
  }
}

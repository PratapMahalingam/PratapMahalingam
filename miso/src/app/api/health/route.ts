import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
/** Reports which OPTIONAL services are configured. Never returns any secret value. */
export function GET() {
  return NextResponse.json({
    ok: true,
    time: new Date().toISOString(),
    accessTokenRequired: !!process.env.MISO_ACCESS_TOKEN,
    openaiChat: !!(process.env.OPENAI_API_KEY && process.env.OPENAI_CHAT_MODEL),
    openaiLive: !!process.env.OPENAI_API_KEY,
    openaiSpeech: !!(process.env.OPENAI_API_KEY && process.env.OPENAI_TTS_MODEL),
    altTts: !!process.env.ALT_TTS_URL,
  });
}

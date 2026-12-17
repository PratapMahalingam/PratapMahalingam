"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Miso } from "@/components/Miso";
import { useMiso, useSpeechState } from "@/components/MisoProvider";
import { useStore } from "@/lib/store";
import { Icon } from "@/components/icons";
import { PageTitle } from "@/components/ui";

const IDEAS = ["What should I apply to today?", "Show jobs with accommodation", "Which jobs sponsor visas?", "Deadlines this week", "Explain this job simply", "Which CV should I use?", "Speak slower", "Say it in Tanglish"];

export default function MisoPage() {
  const m = useMiso(); const s = useStore(); const sp = useSpeechState();
  const [text, setText] = useState(""); const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [m.history.length, m.interim]);
  const send = (t: string) => { const v = t.trim(); if (v) { m.ask(v); setText(""); } };
  const mode = s.settings.voiceMode;
  return (
    <div className="grid gap-4">
      <PageTitle eyebrow="Miso" title="Talk to Miso" sub="Answers about your roles come from your stored data. Voice mode is shown below." right={<Link className="btn btn-sm" href="/profile#voice"><Icon name="Settings" size={14} />Voice settings</Link>} />
      <section className="glass p-4 grid place-items-center gap-2" aria-label="Miso">
        <Miso mood={m.mood} size={200} onTap={m.tapMiso} />
        <div aria-live="polite" className="text-center min-h-[3.2em] max-w-[34rem] text-[15px]">{s.settings.captions ? (m.caption || <span className="muted">Tap me, ask something, or press the mic.</span>) : <span className="muted">Captions are off</span>}</div>
        <div className="flex flex-wrap gap-2 justify-center">
          <button className="btn" onClick={m.toggleListen} aria-pressed={m.listening} disabled={!m.srSupported} title={m.srSupported ? "" : "Speech recognition isn't available in this browser; type instead."}><Icon name="Mic" size={16} />{m.listening ? "Listening…" : "Speak"}</button>
          <button className="btn" onClick={m.brief}><Icon name="Sparkles" size={16} />Today's briefing</button>
          {sp === "paused" ? <button className="btn" onClick={m.resume}><Icon name="Play" size={16} />Resume</button> : <button className="btn" onClick={m.pause} disabled={sp !== "speaking"}><Icon name="Pause" size={16} />Pause</button>}
          <button className="btn" onClick={m.replay}><Icon name="RotateCcw" size={16} />Replay</button>
          <button className="btn" onClick={m.stop}><Icon name="Square" size={16} />Stop</button>
        </div>
        <p className="muted text-[12px]">Voice: {mode === "device" ? "your device's free voice" : mode === "openai" ? `OpenAI live voice (${m.server.openaiLive ? "server key present" : "not configured"})` : `alternative neural voice (${m.server.altTts ? "configured" : "not configured"})`}{!m.voiceSupported && " · speech output isn't supported here, so captions only"}</p>
        {mode === "openai" && <div className="flex gap-2">{m.live.active ? <button className="btn btn-primary" onClick={m.stopLiveVoice}><Icon name="X" size={16} />End live voice ({m.live.status})</button> : <button className="btn btn-primary" onClick={() => void m.startLiveVoice()} disabled={!m.server.openaiLive}><Icon name="Volume2" size={16} />Start live voice</button>}</div>}
        {mode === "openai" && !m.server.openaiLive && <p className="muted text-[12px] text-center max-w-md">No OpenAI key is set on the server, so this is off. Nothing is billed. Switch back to the free device voice in Profile.</p>}
      </section>
      <section className="glass p-4" aria-label="Conversation">
        <div className="grid gap-2.5 max-h-[38dvh] overflow-auto pr-1" role="log" aria-live="polite">
          {m.history.length === 0 && <p className="muted text-sm">No messages yet. Try one of the ideas below.</p>}
          {m.history.map((h, i) => <div key={i} className={`max-w-[88%] px-3.5 py-2.5 rounded-[18px] text-[14.5px] leading-snug ${h.from === "user" ? "ml-auto" : ""}`} style={{ background: h.from === "user" ? "color-mix(in oklab, var(--cyan) 22%, transparent)" : "var(--glass-strong)", border: "1px solid var(--glass-line)", whiteSpace: "pre-line" }}>{h.text}</div>)}
          {m.interim && <div className="ml-auto muted text-[14px] italic">{m.interim}…</div>}
          <div ref={end} />
        </div>
        <div className="flex gap-2 flex-wrap mt-3">{IDEAS.map((i) => <button key={i} className="chip" onClick={() => send(i)}>{i}</button>)}</div>
        <form className="flex gap-2 mt-3" onSubmit={(e) => { e.preventDefault(); send(text); }}>
          <input className="field" aria-label="Message Miso" placeholder="Ask Miso…" value={text} maxLength={500} onChange={(e) => setText(e.target.value)} />
          <button className="btn btn-primary" aria-label="Send"><Icon name="Send" size={16} /></button>
        </form>
      </section>
    </div>
  );
}

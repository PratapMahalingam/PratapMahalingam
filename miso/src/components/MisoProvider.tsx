"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { speech, listenOnce, recognitionSupported } from "@/lib/speech";
import { respond, briefing, type Effect } from "@/lib/brain";
import { useStore } from "@/lib/store";
import type { MisoMood } from "./Miso";
import { startLive, type LiveHandle } from "@/lib/voice-live";

export interface Msg { from: "user" | "miso"; text: string; at: number }
interface Ctx {
  mood: MisoMood; caption: string; speaking: boolean; paused: boolean; listening: boolean; interim: string; history: Msg[];
  say: (text: string, mood?: MisoMood, o?: { silent?: boolean }) => void; ask: (text: string) => void;
  toggleListen: () => void; stop: () => void; replay: () => void; pause: () => void; resume: () => void; tapMiso: () => void; brief: () => void;
  selectedOppId?: string; setSelectedOppId: (id?: string) => void;
  voiceSupported: boolean; srSupported: boolean; server: { openaiChat: boolean; openaiLive: boolean; openaiSpeech: boolean; altTts: boolean; accessTokenRequired: boolean; reachable: boolean };
  live: { active: boolean; status: string }; startLiveVoice: () => Promise<void>; stopLiveVoice: () => void;
  setMood: (m: MisoMood, ms?: number) => void;
}
const C = createContext<Ctx | null>(null);
export const useMiso = () => { const c = useContext(C); if (!c) throw new Error("MisoProvider missing"); return c; };
export function useSpeechState() {
  return useSyncExternalStore(speech.subscribe, () => speech.state, () => "idle" as const);
}

const TAPS = ["Mrrp!", "Hehe, that tickles.", "Hi Pratap!", "Purr… I'm listening.", "Need a hand?", "Ooh, hello there."];

export function MisoProvider({ children }: { children: ReactNode }) {
  const store = useStore();
  const router = useRouter();
  const [history, setHistory] = useState<Msg[]>([]);
  const [caption, setCaption] = useState("");
  const [override, setOverride] = useState<MisoMood | null>(null);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [selectedOppId, setSelectedOppId] = useState<string | undefined>();
  const [sleepy, setSleepy] = useState(false);
  const [server, setServer] = useState({ openaiChat: false, openaiLive: false, openaiSpeech: false, altTts: false, accessTokenRequired: false, reachable: false });
  const [live, setLive] = useState({ active: false, status: "" });
  const liveRef = useRef<LiveHandle | null>(null);
  const overrideT = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stopListen = useRef<(() => void) | null>(null);
  const sstate = useSpeechState();
  const sRef = useRef(store); sRef.current = store;
  const selRef = useRef(selectedOppId); selRef.current = selectedOppId;
  const tapN = useRef(0);

  // engine config follows settings
  useEffect(() => { void speech.init(); }, []);
  useEffect(() => { speech.configure({ rate: store.settings.rate, pitch: store.settings.pitch, volume: store.settings.volume, voiceName: store.settings.voiceName }); }, [store.settings.rate, store.settings.pitch, store.settings.volume, store.settings.voiceName]);
  useEffect(() => { fetch("/api/health").then((r) => r.json()).then((j) => setServer({ ...j, reachable: true })).catch(() => {}); }, []);

  // sleep after 4 minutes of no interaction
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const reset = () => { setSleepy(false); clearTimeout(t); t = setTimeout(() => setSleepy(true), 4 * 60_000); };
    reset(); const ev = ["pointerdown", "keydown", "touchstart"] as const; ev.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    return () => { clearTimeout(t); ev.forEach((e) => window.removeEventListener(e, reset)); };
  }, []);

  const setMood = useCallback((m: MisoMood, ms = 2600) => { clearTimeout(overrideT.current); setOverride(m); overrideT.current = setTimeout(() => setOverride(null), ms); }, []);

  const speakNow = useCallback(async (text: string) => {
    const s = sRef.current.settings;
    if (s.voiceMode !== "device") {
      try {
        const headers: Record<string, string> = { "content-type": "application/json" }; if (s.accessToken) headers["x-miso-token"] = s.accessToken;
        const r = await fetch("/api/voice/speech", { method: "POST", headers, body: JSON.stringify({ text: text.slice(0, 1400), provider: s.voiceMode === "alt" ? "alt" : "openai", speed: s.rate / 0.95 }) });
        if (r.ok) { await speech.playBlob(await r.blob(), text); return; }
        sRef.current.toast(r.status === 501 ? "That voice service isn't configured. Using your device voice." : "Neural voice failed. Using your device voice.", { tone: "warn" });
      } catch { sRef.current.toast("Neural voice unreachable. Using your device voice.", { tone: "warn" }); }
    }
    speech.speak(text);
  }, []);

  const say: Ctx["say"] = useCallback((text, mood, o) => {
    setCaption(text); setHistory((h) => [...h.slice(-30), { from: "miso", text, at: Date.now() }]);
    if (mood) setMood(mood, Math.max(2200, Math.min(7000, text.length * 55)));
    if (!o?.silent) void speakNow(text);
  }, [setMood, speakNow]);

  const runEffects = useCallback((effects: Effect[]) => {
    const s = sRef.current;
    for (const e of effects) {
      if (e.type === "navigate") router.push(e.href);
      else if (e.type === "stop") speech.stop();
      else if (e.type === "rate") void s.updateSettings({ rate: e.value });
      else if (e.type === "tanglish") void s.updateSettings({ tanglish: e.value });
      else if (e.type === "save") { const o = s.oppById(e.id); if (o && !o.saved) void s.toggleSaved(e.id); }
      else if (e.type === "applied") void (async () => { const ex = s.apps.find((a) => a.oppId === e.id); if (ex) await s.moveApp(ex.id, "Applied", "Marked applied via Miso"); else { const a = await s.trackOpp(e.id, "Applied"); if (a && a.stage !== "Applied") await s.moveApp(a.id, "Applied"); } })();
      else if (e.type === "look") { setSelectedOppId(e.id); }
    }
  }, [router]);

  const ask: Ctx["ask"] = useCallback(async (text) => {
    const t = text.trim(); if (!t) return;
    setHistory((h) => [...h.slice(-30), { from: "user", at: Date.now(), text: t }]);
    const s = sRef.current;
    setMood("thinking", 900);
    const r = respond(t, { opps: s.opps, apps: s.apps, reminders: s.reminders, matches: s.matches, settings: s.settings, selectedOppId: selRef.current });
    const unknown = r.mood === "curious" && r.effects.length === 0 && r.text.startsWith("I'm not sure");
    if (unknown && server.openaiChat) {
      try {
        const headers: Record<string, string> = { "content-type": "application/json" }; if (s.settings.accessToken) headers["x-miso-token"] = s.settings.accessToken;
        const ctxTxt = `Open roles: ${s.opps.filter((o) => o.status !== "closed").length}. Applications: ${s.apps.length}. Selected role: ${s.oppById(selRef.current)?.title ?? "none"}.`;
        const res = await fetch("/api/chat", { method: "POST", headers, body: JSON.stringify({ messages: [{ role: "user", content: t }], context: ctxTxt, tanglish: s.settings.tanglish }) });
        if (res.ok) { const j = await res.json(); if (j.reply) { say(j.reply, "happy"); return; } }
      } catch { /* fall through to local reply */ }
    }
    say(r.text, r.mood, { silent: !s.settings.autoSpeak });
    runEffects(r.effects);
  }, [runEffects, say, server.openaiChat, setMood]);

  const brief = useCallback(() => { const s = sRef.current; const b = briefing({ opps: s.opps, apps: s.apps, reminders: s.reminders, matches: s.matches, settings: s.settings, selectedOppId: selRef.current }); say(b.text, "waving"); }, [say]);
  const tapMiso = useCallback(() => { speech.unlock(); const t = TAPS[tapN.current++ % TAPS.length]; setMood("excited", 1400); say(t, undefined, { silent: !sRef.current.settings.autoSpeak }); }, [say, setMood]);

  const toggleListen = useCallback(() => {
    speech.unlock();
    if (listening) { stopListen.current?.(); setListening(false); return; }
    speech.stop(); setInterim(""); setListening(true);
    stopListen.current = listenOnce({
      lang: sRef.current.settings.tanglish ? "en-IN" : "en-GB",
      onInterim: setInterim,
      onFinal: (t) => { setInterim(""); void ask(t); },
      onError: (m) => { sRef.current.toast(m, { tone: "warn" }); },
      onEnd: () => { setListening(false); setInterim(""); },
    });
  }, [ask, listening]);

  const startLiveVoice = useCallback(async () => {
    speech.stop(); setLive({ active: true, status: "Starting…" });
    try {
      const amp = (a: number) => { speech.mouth = a; };
      liveRef.current = await startLive({ tanglish: sRef.current.settings.tanglish, token: sRef.current.settings.accessToken, onStatus: (s) => setLive((l) => ({ ...l, status: s })), onAmplitude: amp, onTranscript: (t) => setHistory((h) => [...h.slice(-30), { from: "miso", text: t, at: Date.now() }]) });
    } catch (e) { setLive({ active: false, status: "" }); sRef.current.toast(e instanceof Error ? e.message : "Couldn't start live voice", { tone: "err" }); }
  }, []);
  const stopLiveVoice = useCallback(() => { liveRef.current?.stop(); liveRef.current = null; setLive({ active: false, status: "" }); }, []);

  const speaking = sstate === "speaking" || live.active;
  const mood: MisoMood = override ?? (listening ? "listening" : speaking ? "speaking" : store.refreshing ? "searching" : sleepy ? "sleeping" : "idle");

  const value = useMemo<Ctx>(() => ({
    mood, caption, speaking, paused: sstate === "paused", listening, interim, history, say, ask, toggleListen, stop: () => speech.stop(), replay: () => speech.replay(), pause: () => speech.pause(), resume: () => speech.resume(), tapMiso, brief,
    selectedOppId, setSelectedOppId, voiceSupported: speech.supported, srSupported: typeof window !== "undefined" && recognitionSupported(), server, live, startLiveVoice, stopLiveVoice, setMood,
  }), [mood, caption, speaking, sstate, listening, interim, history, say, ask, toggleListen, tapMiso, brief, selectedOppId, server, live, startLiveVoice, stopLiveVoice, setMood]);
  return <C.Provider value={value}>{children}</C.Provider>;
}

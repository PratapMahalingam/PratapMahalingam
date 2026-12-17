"use client";
/**
 * Modular speech engine.
 *  Mode A  device : Web Speech API (free). Prefers Moira/Karen (Enhanced), then best premium English voice.
 *  Mode B  openai : GPT-Live over WebRTC (voice.live.ts) or /api/voice/speech passthrough.
 *  Mode C  alt    : any OpenAI-compatible speech server you host, via /api/voice/speech?provider=alt.
 * Only one utterance can play at a time; new speech cancels the old one.
 */
export type SpeechState = "idle" | "speaking" | "paused" | "unavailable";
export interface VoiceInfo { name: string; lang: string; local: boolean; score: number; tier: string }

const PREFS = [
  { re: /moira/i, enhanced: true, score: 100, tier: "Preferred #1 — Moira (Enhanced)" },
  { re: /karen/i, enhanced: true, score: 90, tier: "Preferred #2 — Karen (Enhanced)" },
  { re: /moira/i, enhanced: false, score: 80, tier: "Preferred #3 — Moira" },
  { re: /karen/i, enhanced: false, score: 70, tier: "Preferred #4 — Karen" },
];
export function scoreVoice(v: { name: string; lang: string; localService?: boolean }): VoiceInfo {
  const enh = /enhanced|premium|natural|neural/i.test(v.name);
  for (const p of PREFS) if (p.re.test(v.name) && (!p.enhanced || enh)) return { name: v.name, lang: v.lang, local: !!v.localService, score: p.score, tier: p.tier };
  const en = /^en[-_]/i.test(v.lang);
  let s = en ? 30 : 0; let tier = en ? "English voice" : "Other language";
  if (en && enh) { s = 60; tier = "Best available premium English voice"; }
  else if (en && /samantha|serena|daniel|ava|allison|google uk english female|aria|jenny|libby|sonia/i.test(v.name)) { s = 45; tier = "Good English voice"; }
  if (en && /en[-_](GB|IE|AU|IN|ZA)/i.test(v.lang)) s += 3;
  return { name: v.name, lang: v.lang, local: !!v.localService, score: s, tier };
}

type Listener = () => void;
class Engine {
  state: SpeechState = "idle";
  caption = "";
  voices: SpeechSynthesisVoice[] = [];
  ranked: VoiceInfo[] = [];
  rate = 0.95; pitch = 1.0; volume = 1.0; voiceName?: string;
  mouth = 0; // 0..1 smoothed target read by the Miso renderer
  private pulse = 0; private lastBoundary = 0;
  private token = 0; private last = ""; private listeners = new Set<Listener>();
  private audio?: HTMLAudioElement; private actx?: AudioContext; private analyser?: AnalyserNode; private raf = 0;
  private unlocked = false;

  get supported() { return typeof window !== "undefined" && "speechSynthesis" in window; }
  subscribe = (l: Listener) => { this.listeners.add(l); return () => { this.listeners.delete(l); }; };
  private emit() { this.listeners.forEach((l) => l()); }
  private set(s: SpeechState) { if (this.state !== s) { this.state = s; this.emit(); } }

  async init() {
    if (!this.supported) { this.set("unavailable"); return; }
    const load = () => { this.voices = speechSynthesis.getVoices(); this.ranked = this.voices.map(scoreVoice).sort((a, b) => b.score - a.score); this.emit(); };
    load();
    speechSynthesis.addEventListener?.("voiceschanged", load);
    // iOS Safari often populates voices late and never fires voiceschanged
    for (let i = 0; i < 12 && !this.voices.length; i++) { await new Promise((r) => setTimeout(r, 250)); load(); }
  }
  configure(o: { rate?: number; pitch?: number; volume?: number; voiceName?: string }) { Object.assign(this, o); this.emit(); }

  pickVoice(): SpeechSynthesisVoice | undefined {
    if (this.voiceName) { const m = this.voices.find((v) => v.name === this.voiceName); if (m) return m; }
    const top = this.ranked[0]; return top ? this.voices.find((v) => v.name === top.name) : undefined;
  }
  /** Must be called from a user gesture once (iOS requires it before any speech). */
  unlock() {
    if (this.unlocked || !this.supported) return; this.unlocked = true;
    try { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; speechSynthesis.speak(u); } catch {}
  }

  private chunks(text: string): string[] {
    const sentences = text.replace(/\s+/g, " ").trim().match(/[^.!?…]+[.!?…]*\s*/g) ?? [text];
    const out: string[] = []; let cur = "";
    for (const s of sentences) { if ((cur + s).length > 180 && cur) { out.push(cur.trim()); cur = s; } else cur += s; }
    if (cur.trim()) out.push(cur.trim()); return out;
  }

  speak(text: string, o: { caption?: string; voiceName?: string; onEnd?: () => void } = {}) {
    this.caption = o.caption ?? text; this.last = text;
    const my = ++this.token; this.cancelPlayback();
    if (!this.supported || !text.trim()) { this.set(this.supported ? "idle" : "unavailable"); this.emit(); o.onEnd?.(); return; }
    this.unlock();
    const parts = this.chunks(text); let i = 0;
    const v = (o.voiceName && this.voices.find((x) => x.name === o.voiceName)) || this.pickVoice();
    const next = () => {
      if (my !== this.token) return;
      if (i >= parts.length) { this.set("idle"); this.mouth = 0; o.onEnd?.(); return; }
      const u = new SpeechSynthesisUtterance(parts[i++]);
      if (v) { u.voice = v; u.lang = v.lang; } else u.lang = "en-GB";
      u.rate = this.rate; u.pitch = this.pitch; u.volume = this.volume;
      u.onstart = () => { if (my === this.token) this.set("speaking"); };
      u.onboundary = () => { this.pulse = 1; this.lastBoundary = performance.now(); };
      u.onend = next;
      u.onerror = (e) => { if (my !== this.token) return; if ((e as SpeechSynthesisErrorEvent).error === "interrupted" || (e as SpeechSynthesisErrorEvent).error === "canceled") return; this.set("idle"); o.onEnd?.(); };
      speechSynthesis.speak(u);
    };
    this.set("speaking"); this.startMouthLoop(); next();
  }

  /** Play neural audio (Mode B/C). Drives the mouth from real audio amplitude. */
  async playBlob(blob: Blob, caption: string, o: { onEnd?: () => void } = {}) {
    const my = ++this.token; this.cancelPlayback(); this.caption = caption;
    const url = URL.createObjectURL(blob);
    const a = new Audio(url); a.volume = this.volume; a.playbackRate = Math.min(1.5, Math.max(0.7, this.rate / 0.95)); this.audio = a;
    try {
      this.actx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      const src = this.actx.createMediaElementSource(a); this.analyser = this.actx.createAnalyser(); this.analyser.fftSize = 512; src.connect(this.analyser); this.analyser.connect(this.actx.destination);
    } catch { /* amplitude is optional */ }
    a.onplay = () => { if (my === this.token) { this.set("speaking"); this.startMouthLoop(); } };
    a.onended = () => { if (my === this.token) { this.set("idle"); this.mouth = 0; URL.revokeObjectURL(url); o.onEnd?.(); } };
    a.onerror = () => { this.set("idle"); URL.revokeObjectURL(url); };
    await a.play();
  }

  private cancelPlayback() {
    try { if (this.supported) speechSynthesis.cancel(); } catch {}
    if (this.audio) { this.audio.pause(); this.audio.src = ""; this.audio = undefined; }
  }
  stop() { this.token++; this.cancelPlayback(); this.set(this.supported ? "idle" : "unavailable"); this.mouth = 0; this.emit(); }
  pause() { if (this.audio) this.audio.pause(); else if (this.supported) speechSynthesis.pause(); this.set("paused"); }
  resume() { if (this.audio) void this.audio.play(); else if (this.supported) speechSynthesis.resume(); this.set("speaking"); }
  replay() { if (this.last) this.speak(this.last); }

  private startMouthLoop() {
    cancelAnimationFrame(this.raf);
    const buf = new Uint8Array(256);
    const tick = () => {
      let target = 0;
      if (this.state === "speaking") {
        if (this.analyser) { this.analyser.getByteTimeDomainData(buf); let sum = 0; for (let k = 0; k < buf.length; k++) { const d = (buf[k] - 128) / 128; sum += d * d; } target = Math.min(1, Math.sqrt(sum / buf.length) * 5); }
        else {
          const sinceB = performance.now() - this.lastBoundary;
          this.pulse *= 0.86;
          target = sinceB < 450 ? this.pulse * (0.55 + 0.45 * Math.abs(Math.sin(performance.now() / 70))) : 0.35 + 0.3 * Math.abs(Math.sin(performance.now() / 95)); // timing fallback when the browser sends no word events
        }
      }
      this.mouth += (target - this.mouth) * 0.35;
      if (this.state === "speaking" || this.mouth > 0.02) this.raf = requestAnimationFrame(tick); else this.mouth = 0;
    };
    this.raf = requestAnimationFrame(tick);
  }
}
export const speech = new Engine();

// ---------- speech recognition (dictation) ----------
type SR = { start(): void; stop(): void; abort(): void; lang: string; interimResults: boolean; continuous: boolean; onresult: ((e: any) => void) | null; onerror: ((e: any) => void) | null; onend: (() => void) | null };  
export function recognitionSupported() { return typeof window !== "undefined" && !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition); }  
export function listenOnce(o: { lang?: string; onInterim?: (t: string) => void; onFinal: (t: string) => void; onError: (m: string) => void; onEnd: () => void }): () => void {
  const Ctor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;  
  if (!Ctor) { o.onError("Speech recognition isn't available in this browser. Type instead."); o.onEnd(); return () => {}; }
  const r: SR = new Ctor(); r.lang = o.lang ?? "en-GB"; r.interimResults = true; r.continuous = false;
  r.onresult = (e) => { let fin = "", int = ""; for (let i = e.resultIndex; i < e.results.length; i++) { const t = e.results[i][0].transcript; if (e.results[i].isFinal) fin += t; else int += t; } if (int) o.onInterim?.(int); if (fin) o.onFinal(fin.trim()); };
  r.onerror = (e) => o.onError(e.error === "not-allowed" || e.error === "service-not-allowed" ? "Microphone or dictation permission was denied. Allow it in Settings, or type instead." : e.error === "no-speech" ? "I didn't catch anything. Try again?" : `Listening stopped (${e.error}).`);
  r.onend = o.onEnd;
  try { r.start(); } catch { o.onError("Couldn't start listening."); o.onEnd(); }
  return () => { try { r.abort(); } catch {} };
}

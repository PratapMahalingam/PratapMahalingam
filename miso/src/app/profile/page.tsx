"use client";
import { useEffect, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { useMiso, useSpeechState } from "@/components/MisoProvider";
import { speech } from "@/lib/speech";
import { Confirm, PageTitle, Segmented } from "@/components/ui";
import { Icon } from "@/components/icons";
import { PROFILE } from "@/lib/profile";
import { ago } from "@/lib/format";
import { SRC_LABEL } from "@/lib/format";

const Sec = ({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) => <section id={id} className="glass p-5 sm:p-6 grid gap-3 scroll-mt-4"><h2 className="text-[18px] font-bold">{title}</h2>{children}</section>;
const Tgl = ({ label, v, set }: { label: string; v: boolean; set: (b: boolean) => void }) => <label className="flex items-center justify-between gap-4 text-[14.5px]"><span>{label}</span><input type="checkbox" role="switch" checked={v} onChange={(e) => set(e.target.checked)} style={{ width: 22, height: 22, accentColor: "var(--accent)" }} /></label>;

export default function ProfilePage() {
  const s = useStore(); const m = useMiso(); useSpeechState(); const st = s.settings;
  const [wipe, setWipe] = useState(false); const [msg, setMsg] = useState(""); const file = useRef<HTMLInputElement>(null);
  const [, tick] = useState(0); useEffect(() => speech.subscribe(() => tick((n) => n + 1)), []);
  const [src, setSrc] = useState({ type: "greenhouse", token: "", company: "" }); const [srcMsg, setSrcMsg] = useState("");
  const voices = speech.ranked.filter((v) => v.lang.toLowerCase().startsWith("en"));
  const auto = speech.ranked[0];
  const ielts = new Date(st.ieltsDate); const ieltsExpired = Date.now() > ielts.getTime() + 2 * 365.25 * 864e5;
  return (
    <div className="grid gap-5">
      <PageTitle eyebrow="Profile" title="Pratap Mahalingam" sub="What MISO uses to judge fit. These are the facts you gave me; nothing here was verified by a third party." />
      <Sec title="About you">
        <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-2 text-[14px]">{([["Nationality", PROFILE.nationality], ["Based in", PROFILE.location], ["Availability", PROFILE.availability], ["Relocation", PROFILE.relocate ? "Willing" : "No"], ["Visa sponsorship", PROFILE.needsSponsorship ? "Needed" : "Not needed"], ["Languages", PROFILE.languages.join(", ")]] as const).map(([k, v]) => <div key={k}><dt className="muted text-[12.5px]">{k}</dt><dd>{v}</dd></div>)}</dl>
        <div><div className="lbl">Education</div><ul className="grid gap-1 text-[14px]">{PROFILE.education.map((e) => <li key={e.degree}>{e.degree} <span className="muted">· {e.school} · {e.result}</span></li>)}</ul></div>
        <div><div className="lbl">Experience (labelled by what it really is)</div><ul className="grid gap-1 text-[14px]">{PROFILE.experience.map((e) => <li key={e.title}>{e.title} <span className="muted">· {e.org !== "—" ? `${e.org} · ` : ""}{e.kind}</span></li>)}</ul><p className="muted text-[12px] mt-1.5">Paid full-time experience recorded: {PROFILE.paidFullTimeYears} years. This comes from your brief; your CVs weren't available to me. Upload them in the CV Vault to attach evidence.</p></div>
        <div><div className="lbl">Skills (from your brief)</div><div className="flex flex-wrap gap-1.5">{PROFILE.skills.map((x) => <span key={x} className="tag">{x}</span>)}</div></div>
        <div className="glass p-3 text-[13.5px]" style={{ background: "color-mix(in oklab, var(--gold) 10%, var(--glass))" }}><b>IELTS Academic 6.5 (July 2024).</b> Treated as historical. Most tests are accepted for about two years, so {ieltsExpired ? "this one is probably past that window" : "check this one is still within the window"}; each employer or programme sets its own rule.</div>
        <div><label className="lbl" htmlFor="ie">IELTS test date</label><input id="ie" type="date" className="field !w-auto" value={st.ieltsDate.slice(0, 10)} onChange={(e) => e.target.value && void s.updateSettings({ ieltsDate: e.target.value })} /></div>
      </Sec>

      <Sec title="Appearance">
        <Segmented label="Theme" value={st.theme} onChange={(v) => void s.updateSettings({ theme: v })} options={[{ v: "system", label: "System" }, { v: "dark", label: "Dark" }, { v: "light", label: "Light" }]} />
        <Tgl label="Keep the floating Miso as a small bubble" v={st.miniMiso} set={(b) => void s.updateSettings({ miniMiso: b })} />
        <Tgl label="Hide roles I'm currently ineligible for" v={st.hideIneligible} set={(b) => void s.updateSettings({ hideIneligible: b })} />
      </Sec>

      <Sec id="voice" title="Miso's voice">
        <Segmented label="Voice mode" value={st.voiceMode} onChange={(v) => void s.updateSettings({ voiceMode: v })} options={[{ v: "device", label: "A · Device (free)" }, { v: "openai", label: "B · OpenAI" }, { v: "alt", label: "C · Alternative" }]} />
        {st.voiceMode === "device" && <>
          <div><label className="lbl" htmlFor="vn">Voice</label>
            <select id="vn" className="field" value={st.voiceName ?? ""} onChange={(e) => void s.updateSettings({ voiceName: e.target.value || undefined })}>
              <option value="">Automatic{auto ? ` (${auto.name})` : ""}</option>{voices.map((v) => <option key={v.name} value={v.name}>{v.name} · {v.lang} · {v.tier}</option>)}</select>
            <p className="muted text-[12px] mt-1.5">Preference order: Moira Enhanced, Karen Enhanced, Moira, Karen, then the best English voice installed. {voices.length === 0 ? "No voices were reported by this browser yet." : `${voices.length} English voices found.`} Enhanced voices are downloaded in iPhone Settings → Accessibility → Spoken Content → Voices.</p></div>
          {(["rate", "pitch", "volume"] as const).map((k) => <div key={k}><label className="lbl" htmlFor={k}>{k[0].toUpperCase() + k.slice(1)} · {st[k].toFixed(2)}</label><input id={k} type="range" min={k === "rate" ? 0.6 : k === "pitch" ? 0.7 : 0} max={k === "rate" ? 1.3 : k === "pitch" ? 1.4 : 1} step={0.05} value={st[k]} onChange={(e) => void s.updateSettings({ [k]: +e.target.value })} className="w-full" style={{ accentColor: "var(--accent)" }} /></div>)}
          <div className="flex gap-2"><button className="btn" onClick={() => m.say("Hello Pratap, this is how I sound. Shall we find you a job?", "happy")}><Icon name="Volume2" size={16} />Preview</button><button className="btn" onClick={() => void s.updateSettings({ rate: 0.95, pitch: 1, volume: 1 })}>Reset</button></div>
        </>}
        {st.voiceMode === "openai" && <p className="muted text-[13.5px] leading-relaxed">Uses OpenAI's GPT-Live over WebRTC, through this app's server, so the key never reaches your browser. {m.server.openaiLive ? "A server key is present." : "No key is configured, so it's inactive and nothing is billed."} It uses OpenAI's own voices (for example marin or cedar), not the voices inside the ChatGPT app. OpenAI's older text-to-speech models are scheduled to shut down on 6 Jan 2027, so MISO doesn't use them by default.</p>}
        {st.voiceMode === "alt" && <p className="muted text-[13.5px] leading-relaxed">{m.server.altTts ? "An OpenAI-compatible speech server is configured." : "No alternative speech server is configured (set ALT_TTS_URL on the server)."} Nothing is enabled or paid for unless you set it up.</p>}
        <Tgl label="Show captions" v={st.captions} set={(b) => void s.updateSettings({ captions: b })} />
        <Tgl label="Speak answers aloud automatically" v={st.autoSpeak} set={(b) => void s.updateSettings({ autoSpeak: b })} />
        <Tgl label="Light Tanglish in Miso's replies" v={st.tanglish} set={(b) => void s.updateSettings({ tanglish: b })} />
      </Sec>

      <Sec title="Server access">
        <p className="muted text-[13px]">Needed only if the server sets <code>MISO_ACCESS_TOKEN</code>. It's stored on this device and never included in backups.</p>
        <input className="field" type="password" autoComplete="off" aria-label="Access token" placeholder="Access token" value={st.accessToken ?? ""} onChange={(e) => void s.updateSettings({ accessToken: e.target.value || undefined })} />
        <p className="muted text-[12px]">Server: {m.server.reachable ? `reachable · chat ${m.server.openaiChat ? "on" : "off"} · live voice ${m.server.openaiLive ? "on" : "off"}${m.server.accessTokenRequired ? " · token required" : ""}` : "not reachable (offline mode)"}</p>
      </Sec>

      <Sec id="sources" title="Job sources">
        <p className="muted text-[13px]">Last refresh {st.lastRefresh ? ago(st.lastRefresh) : "never"}. Status is the result of the last real request.</p>
        <ul className="grid gap-2">{st.sources.map((x) => { const h = s.health[x.id]; return (
          <li key={x.id} className="flex items-center gap-3 text-[14px]"><span className="size-2.5 rounded-full shrink-0" style={{ background: !x.enabled ? "var(--faint)" : !h ? "var(--warn)" : h.ok ? "var(--ok)" : "var(--danger)" }} /><span className="min-w-0 flex-1"><b>{x.company}</b> <span className="muted text-[12.5px]">{SRC_LABEL[x.type] ?? x.type}{h ? ` · ${h.ok ? `${h.count} jobs` : h.message ?? h.status} · ${ago(h.lastAttempt)}` : " · not checked yet"}</span></span><button className="btn btn-sm" onClick={() => void s.toggleSource(x.id)}>{x.enabled ? "Disable" : "Enable"}</button>{x.custom && <button className="btn btn-sm" aria-label={`Remove ${x.company}`} onClick={() => void s.removeSource(x.id)}><Icon name="Trash2" size={14} /></button>}</li>); })}</ul>
        <form className="grid sm:grid-cols-[130px_1fr_1fr_auto] gap-2" onSubmit={(e) => { e.preventDefault(); setSrcMsg(""); if (!/^[a-z0-9._-]{2,60}$/i.test(src.token)) { setSrcMsg("Token should be the board slug, e.g. “acme” from boards.greenhouse.io/acme."); return; } void s.addSource({ type: src.type as never, token: src.token.trim(), company: src.company.trim() || src.token.trim() }); setSrc({ ...src, token: "", company: "" }); }}>
          <select className="field" aria-label="Source type" value={src.type} onChange={(e) => setSrc({ ...src, type: e.target.value })}>{["greenhouse", "lever", "ashby", "smartrecruiters", "workable"].map((t) => <option key={t} value={t}>{SRC_LABEL[t]}</option>)}</select>
          <input className="field" aria-label="Board token" placeholder="board token" value={src.token} onChange={(e) => setSrc({ ...src, token: e.target.value })} />
          <input className="field" aria-label="Company name" placeholder="company name" value={src.company} onChange={(e) => setSrc({ ...src, company: e.target.value })} />
          <button className="btn">Add</button></form>
        {srcMsg && <p role="alert" className="text-[13px]" style={{ color: "var(--warn)" }}>{srcMsg}</p>}
        <button className="btn btn-primary w-fit" onClick={() => void s.refresh()} disabled={!!s.refreshing}><Icon name="RefreshCw" size={16} />{s.refreshing ? `Refreshing ${s.refreshing.done}/${s.refreshing.total}` : "Refresh all now"}</button>
        <p className="muted text-[12px]">Workday, Oracle and SuccessFactors boards, university portals and Erasmus pages aren't automated yet; add them as manual items.</p>
      </Sec>

      <Sec title="Your data">
        <p className="muted text-[13px]">Everything is stored on this device (IndexedDB). Nothing is uploaded unless you deploy and configure a server yourself. CV files stay local.</p>
        <div className="flex flex-wrap gap-2">
          <button className="btn" onClick={s.exportJson}><Icon name="Download" size={16} />Backup (JSON)</button>
          <button className="btn" onClick={() => s.exportCsv("applications")}><Icon name="Download" size={16} />Applications CSV</button>
          <button className="btn" onClick={() => s.exportCsv("opportunities")}><Icon name="Download" size={16} />Opportunities CSV</button>
          <button className="btn" onClick={() => file.current?.click()}><Icon name="Upload" size={16} />Restore backup</button>
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void s.importJson(f).then(setMsg).catch((x) => setMsg(String(x?.message ?? x))); }} />
        </div>
        {msg && <p role="status" className="text-[13px]">{msg}</p>}
        <button className="btn w-fit" style={{ color: "var(--danger)" }} onClick={() => setWipe(true)}><Icon name="Trash2" size={16} />Delete all local data</button>
      </Sec>
      <Confirm open={wipe} onClose={() => setWipe(false)} title="Delete everything on this device?" confirmLabel="Delete all" body="This removes applications, saved roles, CVs, notes, reminders and settings from this browser. Download a backup first if you might want them. This can't be undone." onConfirm={() => void s.wipe()} />
    </div>
  );
}

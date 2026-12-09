"use client";
import { useState } from "react";
import { call } from "../client";
export default function ProfileClient({ initial }: { initial: any }) {
  const [p, setP] = useState(initial), [msg, setMsg] = useState(""), [warn, setWarn] = useState<string[]>([]);
  const [wa, setWa] = useState({ country: "", authorised: false, requires_sponsorship: true, basis: "", visa_type: "" });
  const refresh = async () => { const r = await call("GET", "/api/profile"); if (r.ok) setP(r.data); };
  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return; setMsg("Parsing…");
    const r = await call("POST", `/api/cv?filename=${encodeURIComponent(f.name)}`, undefined, await f.arrayBuffer(), "application/octet-stream");
    if (!r.ok) { setMsg(r.error ?? "Upload failed"); return; }
    setWarn(r.data.warnings ?? []); setMsg(`Parsed ${JSON.stringify(r.data.counts)}. Review below, then confirm.`); refresh();
  }
  async function confirm() { const r = await call("POST", "/api/profile/confirm"); setMsg(r.ok ? "Profile confirmed. Tailoring is now enabled." : r.error ?? "Failed"); refresh(); }
  async function saveWa(e: React.FormEvent) { e.preventDefault(); const r = await call("PUT", "/api/profile/work-authorisation", { ...wa, country: wa.country.toUpperCase(), basis: wa.basis || null, visa_type: wa.visa_type || null }); setMsg(r.ok ? `Saved work authorisation for ${wa.country.toUpperCase()}.` : r.error ?? "Failed"); }
  const prof = p.profile;
  return (<>
    <section className="card"><h2>1. Import your CV</h2>
      <p className="mut">PDF, DOCX or text, up to 10 MB. It is parsed locally; nothing is sent to an AI provider.</p>
      <input type="file" accept=".pdf,.docx,.txt,.md" onChange={upload} aria-label="CV file" />
      <p role="status">{msg}</p>{warn.length > 0 && <ul className="warn">{warn.map(w => <li key={w}>{w}</li>)}</ul>}</section>
    {prof && <section className="card"><h2>2. Review what was extracted <span className={`tag ${p.confirmed ? "ok" : "warn"}`}>{p.confirmed ? "confirmed" : "unconfirmed"}</span></h2>
      <p className="mut">Nothing here is used until you confirm it. Wrong or missing items must be fixed in the CV and re-imported; the app never invents entries.</p>
      <h3>Education</h3><ul>{prof.education?.map((e: any, i: number) => <li key={i}>{[e.degree, e.institution, e.dates].filter(Boolean).join(" · ")}</li>)}</ul>
      <h3>Experience</h3><ul>{prof.experience?.map((e: any, i: number) => <li key={i}>{[e.title, e.company, e.dates].filter(Boolean).join(" · ")}</li>)}</ul>
      <h3>Skills</h3><p>{prof.skills?.map((s: string) => <span className="tag" key={s}>{s}</span>)}</p>
      {!p.confirmed && <button onClick={confirm}>These details are accurate — confirm</button>}</section>}
    <form className="card" onSubmit={saveWa}><h2>3. Work authorisation (per country)</h2>
      <p className="mut">Used by hard eligibility gates. Only state facts that are true; legal and visa answers are never guessed.</p>
      <label>Country (ISO code, e.g. DE)<input required maxLength={2} value={wa.country} onChange={e => setWa({ ...wa, country: e.target.value })} /></label>
      <label><input type="checkbox" checked={wa.authorised} onChange={e => setWa({ ...wa, authorised: e.target.checked })} /> I am currently authorised to work there</label>
      <label><input type="checkbox" checked={wa.requires_sponsorship} onChange={e => setWa({ ...wa, requires_sponsorship: e.target.checked })} /> I require sponsorship</label>
      <label>Basis (optional)<input value={wa.basis} onChange={e => setWa({ ...wa, basis: e.target.value })} /></label>
      <label>Visa type (optional)<input value={wa.visa_type} onChange={e => setWa({ ...wa, visa_type: e.target.value })} /></label>
      <button>Save</button></form></>);
}

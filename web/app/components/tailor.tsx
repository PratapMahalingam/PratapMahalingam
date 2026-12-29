"use client";
import { useState } from "react";
import { call } from "../client";
export default function Tailor({ jobId }: { jobId: number }) {
  const [mode, setMode] = useState("conservative"), [r, setR] = useState<any>(null), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  async function go() { setBusy(true); setErr(""); setR(null); const x = await call("POST", `/api/jobs/${jobId}/tailor`, { mode }); if (x.ok) setR(x.data); else setErr(x.status === 409 ? `${x.error} (import and confirm your CV on the CV & Profile page)` : x.error ?? "Failed"); setBusy(false); }
  return (<details><summary>Tailor documents</summary>
    <label>Mode <select value={mode} onChange={e => setMode(e.target.value)}><option value="original">original (no changes)</option><option value="conservative">conservative</option><option value="evidence_based">evidence-based</option></select></label>
    <button onClick={go} disabled={busy}>Generate</button>
    {err && <p className="bad" role="alert">{err}</p>}
    {r && <div><p className="mut">Every claim is checked against your confirmed CV; unsupported claims are rejected. Review the diff before use.</p>
      <h4>Changes vs your CV</h4>{r.diff?.summary?.length > 0 && <ul>{r.diff.summary.map((s: string) => <li key={s}>{s}</li>)}</ul>}
      <pre className="card" style={{ whiteSpace: "pre-wrap" }}>{r.diff?.unified || "(identical to original)"}</pre>
      <h4>Résumé</h4><pre className="card" style={{ whiteSpace: "pre-wrap" }}>{r.resume}</pre>
      <h4>Cover letter</h4><pre className="card" style={{ whiteSpace: "pre-wrap" }}>{r.cover_letter}</pre></div>}</details>);
}

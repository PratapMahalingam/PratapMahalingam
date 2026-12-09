"use client";
import { useState } from "react";
import { call } from "../client";
export default function Assistant() {
  const [q, setQ] = useState(""), [log, setLog] = useState<{ q: string; a: string }[]>([]), [busy, setBusy] = useState(false);
  async function ask(e: React.FormEvent) { e.preventDefault(); if (!q.trim()) return; setBusy(true); const r = await call("POST", "/api/assistant", { message: q });
    setLog(l => [...l, { q, a: r.ok ? (r.data.reply ?? r.data.answer ?? JSON.stringify(r.data)) : r.error ?? "Failed" }]); setQ(""); setBusy(false); }
  return (<><h1>Assistant</h1><p className="mut">Answers come from your stored data only. It can shortlist but never submits or re-enables automation.</p>
    <div aria-live="polite">{log.map((m, i) => <div key={i}><p><b>You:</b> {m.q}</p><pre className="card" style={{ whiteSpace: "pre-wrap" }}>{m.a}</pre></div>)}</div>
    <form onSubmit={ask}><label>Ask<input value={q} onChange={e => setQ(e.target.value)} placeholder="e.g. show visa-sponsored data roles in Germany" /></label><button disabled={busy}>Ask</button></form></>);
}

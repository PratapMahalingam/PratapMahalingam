"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { Empty, PageTitle } from "@/components/ui";
import { Icon } from "@/components/icons";

export default function EligibilityPage() {
  const s = useStore(); const [id, setId] = useState(""); const [t, setT] = useState("");
  const options = useMemo(() => s.opps.filter((o) => !o.archived && `${o.title} ${o.company}`.toLowerCase().includes(t.toLowerCase())).sort((a, b) => a.title.localeCompare(b.title)).slice(0, 60), [s.opps, t]);
  const o = s.oppById(id); const m = o ? s.matches.get(o.id) : undefined;
  return (
    <div className="grid gap-5">
      <PageTitle eyebrow="Section 25" title="Eligibility checker" sub="Mandatory checks run separately from the fit score. A high score never overrides a failed check." />
      <section className="glass p-5 grid gap-3">
        <label className="lbl" htmlFor="et">Find a stored role</label>
        <input id="et" className="field" type="search" placeholder="Title or company…" value={t} onChange={(e) => setT(e.target.value)} />
        <label className="lbl" htmlFor="es">Role</label>
        <select id="es" className="field" value={id} onChange={(e) => setId(e.target.value)}><option value="">Choose…</option>{options.map((x) => <option key={x.id} value={x.id}>{x.title} — {x.company}</option>)}</select>
        <p className="muted text-[12.5px]">Don't see it? Add it from the Applications page, or paste its text into a manual opportunity via Discover.</p>
      </section>
      {!o || !m ? <Empty icon="ShieldCheck" title="Pick a role to check" /> : (
        <section className="glass p-5 grid gap-3">
          <div className="flex items-center justify-between gap-3 flex-wrap"><h2 className="text-[18px] font-bold">{m.classification}</h2><Link className="btn btn-sm" href={`/job?id=${encodeURIComponent(o.id)}`}>Full detail</Link></div>
          <ul className="grid gap-2.5">{m.checks.map((c) => <li key={c.key} className="flex gap-3 items-start"><Icon name={c.result === "pass" ? "Check" : c.result === "fail" ? "X" : "AlertTriangle"} size={16} style={{ marginTop: 3, color: c.result === "pass" ? "var(--ok)" : c.result === "fail" ? "var(--danger)" : "var(--warn)" }} /><div><div className="font-semibold text-[14px]">{c.label}</div><div className="muted text-[13px]">{c.detail}</div></div></li>)}</ul>
        </section>)}
    </div>
  );
}

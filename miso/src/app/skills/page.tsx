"use client";
import Link from "next/link";
import { useMemo } from "react";
import { useStore } from "@/lib/store";
import { aggregateGaps } from "@/lib/stats";
import { Empty, PageTitle } from "@/components/ui";

export default function SkillsPage() {
  const s = useStore();
  const gaps = useMemo(() => aggregateGaps(s.opps.filter((o) => !o.archived && o.status !== "closed").map((o) => ({ id: o.id, missing: s.matches.get(o.id)?.missing ?? [] }))), [s.opps, s.matches]);
  const max = gaps[0]?.value ?? 1;
  return (
    <div className="grid gap-5">
      <PageTitle eyebrow="Section 24" title="Skills development" sub="Counted from the postings stored on this device that mention a skill your profile or CVs don't evidence. It's a signal about postings, not a verdict on you." />
      {gaps.length === 0 ? <Empty icon="TrendingUp" title="No gaps to show yet" body="Refresh discovery so there are postings to compare against." /> : (
        <ul className="grid gap-3">{gaps.map((g) => (
          <li key={g.name} className="glass p-4"><div className="flex justify-between text-[14.5px] mb-1.5"><b>{g.name}</b><span className="muted">{g.value} postings</span></div><div className="bar"><i style={{ width: `${(g.value / max) * 100}%` }} /></div>
            <details className="mt-2 text-[13px]"><summary className="cursor-pointer muted">Which roles</summary><ul className="mt-1.5 grid gap-1">{g.ids.slice(0, 8).map((id) => { const o = s.oppById(id); return o ? <li key={id}><Link className="underline" href={`/job?id=${encodeURIComponent(id)}`}>{o.title}</Link> <span className="muted">· {o.company}</span></li> : null; })}</ul></details>
            <a className="btn btn-sm mt-3 w-fit" href={`https://www.google.com/search?q=${encodeURIComponent(`${g.name} free beginner course`)}`} target="_blank" rel="noopener noreferrer">Find free courses</a></li>))}</ul>)}
      <p className="muted text-[12.5px]">Only learn what you'll genuinely use. A skill belongs on your CV only after you can show evidence for it.</p>
    </div>
  );
}

"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Line, ComposedChart, Legend } from "recharts";
import { useStore } from "@/lib/store";
import { aggregateGaps, byCountry, byIndustry, conversion, pipelineCounts, sponsorshipBreakdown, upcomingDeadlines, weeklyActivity, nextGenCounts } from "@/lib/stats";
import { Sheet, Empty } from "./ui";
import { Icon } from "./icons";
import type { Application, Opportunity } from "@/lib/types";
import { SUBMITTED_STAGES, reached } from "@/lib/apps";
import { placeText } from "@/lib/format";

type Drill = { title: string; opps?: Opportunity[]; apps?: Application[]; note?: string } | null;
const TABS = [
  { v: "pipeline", label: "Pipeline" }, { v: "conv", label: "Conversion" }, { v: "country", label: "Countries" }, { v: "industry", label: "Industries" },
  { v: "sponsor", label: "Sponsorship" }, { v: "gaps", label: "Skill gaps" }, { v: "weekly", label: "Weekly" }, { v: "calendar", label: "Deadlines" },
] as const;
const COLORS = ["var(--mint)", "var(--cyan)", "var(--lav)", "var(--gold)", "#7fd9c0", "#a3b8ff", "#f0a6ca", "#9ad0ff"];
const axis = { stroke: "var(--faint)", fontSize: 11, tickLine: false, axisLine: false } as const;
const tip = { contentStyle: { background: "var(--glass-strong)", border: "1px solid var(--glass-line)", borderRadius: 14, color: "var(--ink)", fontSize: 12.5 }, cursor: { fill: "color-mix(in oklab, var(--mint) 10%, transparent)" }, labelStyle: { color: "var(--muted)" }, itemStyle: { color: "var(--ink)" } };

export function Insights() {
  const { opps, apps, reminders, matches } = useStore();
  const [tab, setTab] = useState<(typeof TABS)[number]["v"]>("pipeline");
  const [drill, setDrill] = useState<Drill>(null);
  const live = useMemo(() => opps.filter((o) => !o.archived && o.status !== "closed"), [opps]);

  const pipe = useMemo(() => pipelineCounts(apps).filter((p) => !["Archived"].includes(p.stage)), [apps]);
  const conv = useMemo(() => conversion(apps), [apps]);
  const countries = useMemo(() => byCountry(live).slice(0, 9), [live]);
  const industries = useMemo(() => byIndustry(live).slice(0, 8), [live]);
  const nextgen = useMemo(() => nextGenCounts(live).slice(0, 6), [live]);
  const sponsor = useMemo(() => sponsorshipBreakdown(live), [live]);
  const gaps = useMemo(() => aggregateGaps(live.filter((o) => matches.get(o.id)?.eligibility !== "ineligible").map((o) => ({ id: o.id, missing: matches.get(o.id)?.missing ?? [] }))), [live, matches]);
  const weekly = useMemo(() => weeklyActivity(apps, 8), [apps]);
  const dls = useMemo(() => upcomingDeadlines(opps, apps, reminders, new Date(), 60), [opps, apps, reminders]);
  const total = apps.length;

  const openOpps = (title: string, list: Opportunity[], note?: string) => setDrill({ title, opps: list, note });

  return (
    <section className="glass p-4 sm:p-5" aria-label="Insights">
      <div className="flex items-center justify-between mb-3 gap-2">
        <div><div className="eyebrow">Insights</div><h2 className="serif text-[26px]">Your numbers</h2></div>
        <span className="muted text-[12px] text-right">Tap a bar or slice to drill in</span>
      </div>
      <div className="hscroll" role="tablist" aria-label="Charts">
        {TABS.map((t) => <button key={t.v} role="tab" aria-selected={tab === t.v} className={`chip ${tab === t.v ? "on" : ""}`} onClick={() => setTab(t.v)}>{t.label}</button>)}
      </div>
      <div className="mt-2" style={{ height: 270 }}>
        {tab === "pipeline" && (total ? (
          <ResponsiveContainer width="100%" height="100%"><BarChart data={pipe} margin={{ left: -18, right: 6, top: 8 }}><CartesianGrid vertical={false} stroke="var(--glass-line)" /><XAxis dataKey="stage" {...axis} interval={0} tickFormatter={(s: string) => s.split(" ")[0].slice(0, 6)} /><YAxis {...axis} allowDecimals={false} /><Tooltip {...tip} /><Bar dataKey="count" radius={[8, 8, 0, 0]} cursor="pointer" onClick={(d) => { const stage = (d as unknown as { stage: string }).stage; setDrill({ title: `Stage: ${stage}`, apps: apps.filter((a) => a.stage === stage) }); }}>{pipe.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Bar></BarChart></ResponsiveContainer>
        ) : <Empty icon="KanbanSquare" title="No applications yet" body="Track a role and its stage appears here." />)}
        {tab === "conv" && (conv.applied ? (
          <ResponsiveContainer width="100%" height="100%"><BarChart data={conv.steps} layout="vertical" margin={{ left: 18, right: 30 }}><CartesianGrid horizontal={false} stroke="var(--glass-line)" /><XAxis type="number" {...axis} allowDecimals={false} /><YAxis type="category" dataKey="stage" {...axis} width={90} /><Tooltip {...tip} formatter={(v, _n, p) => [`${v}${(p.payload as { pctOfPrev: number | null }).pctOfPrev != null ? ` (${(p.payload as { pctOfPrev: number }).pctOfPrev}% of previous step)` : ""}`, "Applications"]} /><Bar dataKey="count" radius={[0, 8, 8, 0]} fill="var(--cyan)" cursor="pointer" onClick={(d) => { const st = (d as unknown as { stage: never }).stage; setDrill({ title: `Reached ${st}`, apps: apps.filter((a) => reached(a, st)) }); }} /></BarChart></ResponsiveContainer>
        ) : <Empty icon="TrendingUp" title="Nothing submitted yet" body="Conversion is calculated from applications that reached Applied and beyond. It appears after your first one." />)}
        {tab === "country" && (countries.length ? (
          <ResponsiveContainer width="100%" height="100%"><BarChart data={countries} layout="vertical" margin={{ left: 16, right: 24 }}><XAxis type="number" {...axis} allowDecimals={false} /><YAxis type="category" dataKey="name" {...axis} width={104} /><Tooltip {...tip} /><Bar dataKey="value" radius={[0, 8, 8, 0]} fill="var(--mint)" cursor="pointer" onClick={(d) => { const n = (d as unknown as { name: string }).name; openOpps(`Opportunities: ${n}`, live.filter((o) => (o.country ?? (o.remote === "yes" ? "Remote (no country)" : "Unknown")) === n)); }} /></BarChart></ResponsiveContainer>
        ) : <Empty icon="Globe2" title="No opportunities stored" body="Refresh the feeds from Home." />)}
        {tab === "industry" && (industries.length ? (
          <div className="grid sm:grid-cols-2 gap-2 h-full">
            <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={industries} dataKey="value" nameKey="name" innerRadius="52%" outerRadius="86%" paddingAngle={2} stroke="none" cursor="pointer" onClick={(d) => { const n = (d as unknown as { name: string }).name; openOpps(`Industry: ${n}`, live.filter((o) => o.industry === n)); }}>{industries.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip {...tip} /></PieChart></ResponsiveContainer>
            <ul className="text-[13px] grid content-center gap-1.5 overflow-auto">{industries.map((x, i) => <li key={x.name}><button className="flex items-center gap-2 w-full text-left min-h-8" onClick={() => openOpps(`Industry: ${x.name}`, live.filter((o) => o.industry === x.name))}><i className="size-2.5 rounded-full shrink-0" style={{ background: COLORS[i % COLORS.length] }} /><span className="flex-1 truncate">{x.name}</span><b>{x.value}</b></button></li>)}{nextgen.length > 0 && <li className="eyebrow mt-2">Next-gen niches found</li>}{nextgen.map((n) => <li key={n.slug}><button className="flex w-full justify-between text-left min-h-8" onClick={() => openOpps(n.name, live.filter((o) => o.industries.includes(n.slug)))}><span className="truncate">{n.name}</span><b>{n.value}</b></button></li>)}</ul>
          </div>
        ) : <Empty icon="Layers" title="No opportunities stored" />)}
        {tab === "sponsor" && (
          <div className="grid sm:grid-cols-2 gap-2 h-full">
            <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={sponsor} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="88%" paddingAngle={3} stroke="none" cursor="pointer" onClick={(d) => { const k = (d as unknown as { key: string }).key; openOpps(`Sponsorship: ${k}`, live.filter((o) => o.sponsorship.status === k), "“Not stated” means the posting is silent. It is never counted as sponsorship."); }}>{sponsor.map((s, i) => <Cell key={i} fill={["var(--mint)", "var(--gold)", "var(--danger)", "var(--faint)"][i]} />)}</Pie><Tooltip {...tip} /></PieChart></ResponsiveContainer>
            <ul className="text-[13px] grid content-center gap-2">{sponsor.map((s, i) => <li key={s.key}><button className="flex items-center gap-2 w-full text-left min-h-9" onClick={() => openOpps(`Sponsorship: ${s.name}`, live.filter((o) => o.sponsorship.status === s.key))}><i className="size-2.5 rounded-full" style={{ background: ["var(--mint)", "var(--gold)", "var(--danger)", "var(--faint)"][i] }} /><span className="flex-1">{s.name}</span><b>{s.value}</b></button></li>)}</ul>
          </div>
        )}
        {tab === "gaps" && (gaps.length ? (
          <ResponsiveContainer width="100%" height="100%"><BarChart data={gaps} layout="vertical" margin={{ left: 22, right: 24 }}><XAxis type="number" {...axis} allowDecimals={false} /><YAxis type="category" dataKey="name" {...axis} width={120} /><Tooltip {...tip} formatter={(v) => [`${v} postings mention it`, "Missing from your profile"]} /><Bar dataKey="value" radius={[0, 8, 8, 0]} fill="var(--lav)" cursor="pointer" onClick={(d) => { const x = d as unknown as { name: string; ids: string[] }; openOpps(`Postings that mention ${x.name}`, live.filter((o) => x.ids.includes(o.id)), "These are skills the postings ask for that your profile does not evidence. Only claim what you can demonstrate."); }} /></BarChart></ResponsiveContainer>
        ) : <Empty icon="TrendingUp" title="No skill gaps measured" body="Gaps are counted from stored postings. Refresh the feeds first." />)}
        {tab === "weekly" && (
          <ResponsiveContainer width="100%" height="100%"><ComposedChart data={weekly} margin={{ left: -18, right: 6, top: 8 }}><CartesianGrid vertical={false} stroke="var(--glass-line)" /><XAxis dataKey="label" {...axis} /><YAxis {...axis} allowDecimals={false} /><Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 12 }} /><Bar dataKey="applied" name="Applied" fill="var(--mint)" radius={[8, 8, 0, 0]} cursor="pointer" onClick={(d) => { const w = (d as unknown as { start: string }).start; const end = new Date(+new Date(w) + 7 * 864e5).toISOString(); setDrill({ title: `Applied in week of ${w}`, apps: apps.filter((a) => a.history.some((h) => h.to === "Applied" && h.at >= w && h.at < end)) }); }} /><Line dataKey="moved" name="Stage moves" stroke="var(--cyan)" strokeWidth={2} dot={{ r: 3 }} /></ComposedChart></ResponsiveContainer>
        )}
        {tab === "calendar" && <DeadlineCalendar items={dls} onPick={(day, ids) => { const list = opps.filter((o) => ids.includes(o.id)); setDrill({ title: `Deadlines on ${day}`, opps: list, note: dls.filter((d) => d.at === day && d.kind !== "opportunity").map((d) => d.title).join(" · ") || undefined }); }} />}
      </div>
      <Sheet open={!!drill} onClose={() => setDrill(null)} title={drill?.title ?? ""} wide>
        {drill?.note && <p className="muted text-[13px] mb-3">{drill.note}</p>}
        {drill?.opps && (drill.opps.length ? <ul className="grid gap-2">{drill.opps.slice(0, 60).map((o) => <li key={o.id}><Link href={`/job?id=${encodeURIComponent(o.id)}`} className="glass tap p-3 flex items-center gap-3" onClick={() => setDrill(null)}><div className="min-w-0 flex-1"><div className="font-bold text-[14.5px] truncate">{o.title}</div><div className="muted text-[12.5px] truncate">{o.company} · {placeText(o)}</div></div><span className="serif text-[22px]">{matches.get(o.id)?.score}</span><Icon name="ChevronRight" size={16} /></Link></li>)}{drill.opps.length > 60 && <li className="muted text-[12.5px] text-center">Showing 60 of {drill.opps.length}</li>}</ul> : <p className="muted">Nothing here.</p>)}
        {drill?.apps && (drill.apps.length ? <ul className="grid gap-2">{drill.apps.map((a) => <li key={a.id}><Link href={`/applications?focus=${a.id}`} className="glass tap p-3 flex items-center gap-3" onClick={() => setDrill(null)}><div className="min-w-0 flex-1"><div className="font-bold text-[14.5px] truncate">{a.title}</div><div className="muted text-[12.5px]">{a.company} · {a.stage}</div></div><Icon name="ChevronRight" size={16} /></Link></li>)}</ul> : <p className="muted">Nothing here.</p>)}
      </Sheet>
    </section>
  );
}

function DeadlineCalendar({ items, onPick }: { items: ReturnType<typeof upcomingDeadlines>; onPick: (day: string, oppIds: string[]) => void }) {
  const now = new Date();
  const [offset, setOffset] = useState(0);
  const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7;
  const byDay = new Map<string, typeof items>();
  for (const it of items) byDay.set(it.at.slice(0, 10), [...(byDay.get(it.at.slice(0, 10)) ?? []), it]);
  const todayIso = now.toISOString().slice(0, 10);
  return (
    <div className="h-full overflow-auto">
      <div className="flex items-center justify-between mb-2"><button className="btn btn-sm btn-icon" aria-label="Previous month" onClick={() => setOffset((o) => o - 1)}><Icon name="ArrowLeft" size={15} /></button><b className="text-[14px]">{first.toLocaleString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}</b><button className="btn btn-sm btn-icon" aria-label="Next month" onClick={() => setOffset((o) => o + 1)}><Icon name="ChevronRight" size={15} /></button></div>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px]" role="grid" aria-label="Deadline calendar">
        {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <div key={i} className="muted font-bold py-1" role="columnheader">{d}</div>)}
        {Array.from({ length: lead }).map((_, i) => <div key={"b" + i} />)}
        {Array.from({ length: days }).map((_, i) => {
          const iso = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), i + 1)).toISOString().slice(0, 10);
          const its = byDay.get(iso) ?? []; const has = its.length > 0;
          return <button key={iso} role="gridcell" disabled={!has} aria-label={`${iso}${has ? `, ${its.length} item${its.length > 1 ? "s" : ""}` : ""}`} onClick={() => onPick(iso, its.filter((x) => x.kind === "opportunity").map((x) => x.id))} className="aspect-square rounded-xl grid place-items-center text-[12.5px] font-semibold relative" style={{ background: has ? "color-mix(in oklab, var(--gold) 22%, transparent)" : "transparent", border: iso === todayIso ? "1px solid var(--mint)" : "1px solid transparent", color: has ? "var(--ink)" : "var(--muted)" }}>{i + 1}{has && <i className="absolute bottom-1 size-1 rounded-full" style={{ background: "var(--gold)" }} />}</button>;
        })}
      </div>
      {!items.length && <p className="muted text-[12.5px] mt-3">No dated deadlines yet. Save or track roles with a stated closing date, or add a reminder.</p>}
    </div>
  );
}
export { SUBMITTED_STAGES };

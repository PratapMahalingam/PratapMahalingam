"use client";
import Link from "next/link";
import { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useStore } from "@/lib/store";
import { CATEGORIES, OTHER_SECTIONS, catBySlug } from "@/lib/categories";
import { OppCard } from "@/components/OppCard";
import { Empty, PageTitle, Skeleton } from "@/components/ui";
import { Icon } from "@/components/icons";
import { rankKey } from "@/lib/match";
import { EUROPE } from "@/lib/profile";
import type { Opportunity } from "@/lib/types";

const PAGE = 36;
type Sort = "fit" | "new" | "deadline" | "company";

function Inner() {
  const sp = useSearchParams(); const router = useRouter();
  const { opps, matches, settings, updateSettings, ready, refresh, refreshing } = useStore();
  const c = sp.get("c") ?? ""; const q = sp.get("q") ?? ""; const region = sp.get("region") ?? ""; const onlyNew = sp.get("new") === "1";
  const [sort, setSort] = useState<Sort>("fit");
  const [country, setCountry] = useState(""); const [visa, setVisa] = useState<"any" | "confirmed" | "not-excluded">("any");
  const [level, setLevel] = useState<"any" | "early">("any"); const [salaryOnly, setSalaryOnly] = useState(false);
  const [limit, setLimit] = useState(PAGE); const [text, setText] = useState(q);
  const cat = catBySlug(c);
  const showList = !!cat || !!q;

  const counts = useMemo(() => Object.fromEntries(CATEGORIES.map((k) => [k.slug, opps.filter((o) => !o.archived || k.slug === "all").filter((o) => { const m = matches.get(o.id); return m && k.test(o, m); }).length])), [opps, matches]);
  const since = settings.prevVisit ?? settings.lastVisit;

  const list = useMemo(() => {
    const k = cat ?? catBySlug("all")!;
    const tokens = (text || q).toLowerCase().split(/\s+/).filter(Boolean);
    let r = opps.filter((o) => { const m = matches.get(o.id); return !!m && (k.slug === "all" || !o.archived) && k.test(o, m); });
    if (region === "europe") r = r.filter((o) => !!o.country && EUROPE.includes(o.country));
    if (onlyNew && since) r = r.filter((o) => o.origin === "live" && o.firstSeen > since);
    if (tokens.length) r = r.filter((o) => { const h = `${o.title} ${o.company} ${o.locationText} ${o.country ?? ""} ${o.city ?? ""} ${o.industry} ${o.description.slice(0, 1500)}`.toLowerCase(); return tokens.every((t) => h.includes(t)); });
    if (country) r = r.filter((o) => (o.country ?? (o.remote === "yes" ? "Remote" : "")) === country);
    if (visa === "confirmed") r = r.filter((o) => o.sponsorship.status === "confirmed");
    if (visa === "not-excluded") r = r.filter((o) => o.sponsorship.status !== "unavailable");
    if (level === "early") r = r.filter((o) => ["graduate", "junior", "intern"].includes(o.requirements.seniority) || (o.requirements.minYears ?? 9) <= 2);
    if (salaryOnly) r = r.filter((o) => o.salary.status === "confirmed");
    if (settings.hideIneligible && k.slug !== "all" && k.slug !== "tracked" && k.slug !== "saved") r = r.filter((o) => matches.get(o.id)!.eligibility !== "ineligible" && o.status !== "closed");
    const by: Record<Sort, (a: Opportunity, b: Opportunity) => number> = {
      fit: (a, b) => rankKey(matches.get(b.id)!) - rankKey(matches.get(a.id)!),
      new: (a, b) => (b.postedAt ?? b.firstSeen).localeCompare(a.postedAt ?? a.firstSeen),
      deadline: (a, b) => (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999"),
      company: (a, b) => a.company.localeCompare(b.company),
    };
    return [...r].sort(by[sort]);
  }, [opps, matches, cat, q, text, region, onlyNew, since, country, visa, level, salaryOnly, settings.hideIneligible, sort]);
  const countries = useMemo(() => [...new Set(opps.map((o) => o.country).filter(Boolean) as string[])].sort(), [opps]);

  if (!ready) return <Skeleton h={300} />;

  if (!showList) return (
    <>
      <PageTitle eyebrow="Discover" title="Where would you like to look?" sub="Twenty-five sections, one honest rule: nothing is shown as fact unless a source says so." />
      <form className="flex gap-2 mb-5" role="search" onSubmit={(e) => { e.preventDefault(); if (text.trim()) router.push(`/discover?q=${encodeURIComponent(text.trim())}`); }}>
        <input className="field" type="search" placeholder="Search everything stored…" aria-label="Search" value={text} onChange={(e) => setText(e.target.value)} /><button className="btn btn-primary btn-icon" aria-label="Search"><Icon name="Search" /></button>
      </form>
      <div className="grid-cards">
        {CATEGORIES.filter((k) => k.slug !== "all").map((k) => (
          <Link key={k.slug} href={k.link ?? `/discover?c=${k.slug}`} className="glass tap p-4 flex gap-3 items-center">
            <div className="size-11 rounded-2xl grid place-items-center shrink-0" style={{ background: "color-mix(in oklab, var(--mint) 14%, transparent)", color: "var(--mint)" }}><Icon name={k.icon} size={20} /></div>
            <div className="min-w-0 flex-1"><div className="font-bold text-[15px] leading-tight">{k.n ? `${String(k.n).padStart(2, "0")} · ` : ""}{k.label}</div><div className="muted text-[12.5px] mt-0.5 leading-snug line-clamp-2">{k.blurb}</div></div>
            <div className="serif text-[26px]">{counts[k.slug]}</div>
          </Link>
        ))}
        {OTHER_SECTIONS.map((s) => (
          <Link key={s.href} href={s.href} className="glass tap p-4 flex gap-3 items-center"><div className="size-11 rounded-2xl grid place-items-center shrink-0" style={{ background: "color-mix(in oklab, var(--lav) 16%, transparent)", color: "var(--lav)" }}><Icon name={s.icon} size={20} /></div><div className="min-w-0 flex-1"><div className="font-bold text-[15px]">{String(s.n).padStart(2, "0")} · {s.label}</div><div className="muted text-[12.5px] mt-0.5">{s.blurb}</div></div><Icon name="ChevronRight" size={18} /></Link>
        ))}
      </div>
    </>
  );

  return (
    <>
      <PageTitle eyebrow={cat ? (cat.n ? `Section ${String(cat.n).padStart(2, "0")}` : "Discover") : "Search"} title={cat ? cat.label : `“${q}”`} sub={cat?.blurb} right={<Link href="/discover" className="btn btn-sm"><Icon name="ArrowLeft" size={14} />All sections</Link>} />
      <div className="grid gap-3 mb-5">
        <div className="flex gap-2"><div className="relative flex-1"><Icon name="Search" size={17} className="absolute left-4 top-1/2 -translate-y-1/2 muted" /><input className="field !pl-11" type="search" placeholder="Filter this list…" aria-label="Filter this list" value={text} onChange={(e) => { setText(e.target.value); setLimit(PAGE); }} /></div>
          {cat?.link && <Link href={cat.link} className="btn"><Icon name="Calculator" size={16} />Calculator</Link>}</div>
        <div className="hscroll" aria-label="Filters">
          <select className="field !w-auto !min-h-9 !text-[13px] !py-0" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort by"><option value="fit">Sort: best fit</option><option value="new">Sort: newest</option><option value="deadline">Sort: deadline</option><option value="company">Sort: company</option></select>
          <select className="field !w-auto !min-h-9 !text-[13px] !py-0" value={country} onChange={(e) => setCountry(e.target.value)} aria-label="Country"><option value="">All countries</option>{countries.map((x) => <option key={x}>{x}</option>)}<option>Remote</option></select>
          <select className="field !w-auto !min-h-9 !text-[13px] !py-0" value={visa} onChange={(e) => setVisa(e.target.value as typeof visa)} aria-label="Visa"><option value="any">Any visa status</option><option value="confirmed">Confirmed sponsorship only</option><option value="not-excluded">Hide “not offered”</option></select>
          <button className={`chip ${level === "early" ? "on" : ""}`} aria-pressed={level === "early"} onClick={() => setLevel(level === "early" ? "any" : "early")}>0–2 years</button>
          <button className={`chip ${salaryOnly ? "on" : ""}`} aria-pressed={salaryOnly} onClick={() => setSalaryOnly(!salaryOnly)}>Salary stated</button>
          <button className={`chip ${settings.hideIneligible ? "on" : ""}`} aria-pressed={settings.hideIneligible} onClick={() => void updateSettings({ hideIneligible: !settings.hideIneligible })}>Hide ineligible</button>
        </div>
      </div>
      <p className="muted text-[13px] mb-3" aria-live="polite">{list.length} result{list.length === 1 ? "" : "s"}</p>
      {list.length ? (
        <>
          <div className="grid-cards">{list.slice(0, limit).map((o) => <OppCard key={o.id} o={o} m={matches.get(o.id)!} />)}</div>
          {list.length > limit && <div className="text-center mt-5"><button className="btn" onClick={() => setLimit(limit + PAGE)}>Show more ({list.length - limit} left)</button></div>}
        </>
      ) : (
        <Empty icon="Compass" title="Nothing matches" body={opps.some((o) => o.origin === "live") ? "Try clearing a filter. If you're hiding ineligible roles, the matches may be hidden behind that switch." : "No live roles are stored yet. Refresh the feeds, or add a role yourself from Applications."} action={<div className="flex gap-2 flex-wrap justify-center"><button className="btn btn-primary" disabled={!!refreshing} onClick={() => void refresh()}><Icon name="RefreshCw" size={16} />Refresh feeds</button><button className="btn" onClick={() => { setCountry(""); setVisa("any"); setLevel("any"); setSalaryOnly(false); setText(""); }}>Clear filters</button></div>} />
      )}
    </>
  );
}
export default function Discover() { return <Suspense fallback={<Skeleton h={300} />}><Inner /></Suspense>; }

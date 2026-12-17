"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { useStore } from "@/lib/store";
import { useMiso } from "@/components/MisoProvider";
import { Miso } from "@/components/Miso";
import { OppCard } from "@/components/OppCard";
import { Insights } from "@/components/Insights";
import { Icon } from "@/components/icons";
import { Empty, Stat } from "@/components/ui";
import { briefing, greeting, ranked } from "@/lib/brain";
import { upcomingDeadlines } from "@/lib/stats";
import { ago } from "@/lib/format";
import { SUBMITTED_STAGES } from "@/lib/apps";

const QUICK = [
  { label: "Visa confirmed", href: "/discover?c=sponsored", icon: "BadgeCheck" }, { label: "UAE", href: "/discover?c=uae", icon: "Building2" }, { label: "Europe", href: "/discover?c=europe", icon: "Landmark" },
  { label: "Remote", href: "/discover?c=remote", icon: "Globe2" }, { label: "Graduate", href: "/discover?c=graduate", icon: "GraduationCap" }, { label: "FIFO", href: "/discover?c=fifo", icon: "CalendarRange" }, { label: "Next-gen", href: "/discover?c=nextgen", icon: "Rocket" }, { label: "Funded", href: "/discover?c=scholarship", icon: "Award" },
];

export default function Home() {
  const s = useStore(); const miso = useMiso(); const router = useRouter();
  const [q, setQ] = useState("");
  const ctx = useMemo(() => ({ opps: s.opps, apps: s.apps, reminders: s.reminders, matches: s.matches, settings: s.settings }), [s.opps, s.apps, s.reminders, s.matches, s.settings]);
  const brief = useMemo(() => briefing(ctx), [ctx]);
  const top = useMemo(() => ranked(ctx).slice(0, 3), [ctx]);
  const dls = useMemo(() => upcomingDeadlines(s.opps, s.apps, s.reminders, new Date(), 30), [s.opps, s.apps, s.reminders]);
  const since = s.settings.prevVisit; // undefined on the very first visit, when everything would otherwise count as "new"
  const fresh = useMemo(() => (since ? s.opps.filter((o) => o.origin === "live" && o.firstSeen > since && o.status !== "closed") : []), [s.opps, since]);
  const confirmedSponsor = s.opps.filter((o) => o.sponsorship.status === "confirmed" && o.status !== "closed" && !o.archived);
  const submitted = s.apps.filter((a) => SUBMITTED_STAGES.includes(a.stage));
  const interviews = s.apps.filter((a) => a.interviewAt && new Date(a.interviewAt) >= new Date() && !["Rejected", "Withdrawn", "Archived"].includes(a.stage) || a.stage === "Interview" || a.stage === "Final interview");
  const saved = s.opps.filter((o) => o.saved && !o.archived).sort((a, b) => (b.lastVerified ?? "").localeCompare(a.lastVerified ?? "")).slice(0, 4);
  const active = s.apps.filter((a) => !["Rejected", "Withdrawn", "Archived"].includes(a.stage));
  const liveCount = s.opps.filter((o) => o.origin === "live" && o.status !== "closed").length;

  return (
    <div className="grid gap-5">
      <section className="glass p-5 sm:p-7 overflow-hidden relative">
        <div className="grid sm:grid-cols-[1fr_auto] gap-4 items-center">
          <div className="order-2 sm:order-1">
            <div className="eyebrow">{new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}</div>
            <h1 className="serif text-[38px] sm:text-[52px] leading-[1.02] mt-2" style={{ textWrap: "balance" }}>{greeting(new Date(), s.settings.tanglish).replace(/\.$/, "")}</h1>
            <p className="muted text-[15.5px] leading-relaxed mt-3 max-w-[56ch]" aria-live="polite">{brief.text.replace(greeting(new Date(), s.settings.tanglish), "").trim() || brief.text}</p>
            <div className="flex flex-wrap gap-2 mt-5">
              <button className="btn btn-primary" onClick={() => miso.brief()}><Icon name="Volume2" size={17} />Hear my briefing</button>
              <button className="btn" onClick={() => void s.refresh()} disabled={!!s.refreshing}><Icon name="RefreshCw" size={16} className={s.refreshing ? "animate-spin" : ""} />{s.refreshing ? `Checking ${s.refreshing.done}/${s.refreshing.total}` : "Refresh feeds"}</button>
            </div>
            <p className="muted text-[12px] mt-3">Feeds last checked {s.settings.lastRefresh ? ago(s.settings.lastRefresh) : "never"} · {liveCount} live roles stored</p>
          </div>
          <div className="order-1 sm:order-2 justify-self-center -my-3 sm:my-0"><Miso mood={miso.mood} size={190} onTap={miso.tapMiso} /></div>
        </div>
      </section>

      <form className="flex gap-2" role="search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) router.push(`/discover?q=${encodeURIComponent(q.trim())}`); }}>
        <div className="relative flex-1"><Icon name="Search" size={18} className="absolute left-4 top-1/2 -translate-y-1/2 muted" /><input className="field !pl-11" type="search" inputMode="search" enterKeyHint="search" placeholder="Search roles, companies, countries…" aria-label="Search opportunities" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <button type="submit" className="btn btn-primary btn-icon" aria-label="Search"><Icon name="Search" /></button>
        <button type="button" className={`btn btn-icon ${miso.listening ? "btn-primary" : ""}`} aria-pressed={miso.listening} aria-label={miso.listening ? "Stop listening" : "Talk to Miso"} onClick={miso.toggleListen}><Icon name="Mic" /></button>
      </form>
      {miso.listening && <p className="muted text-sm -mt-2" aria-live="polite">Listening… {miso.interim}</p>}
      <div className="hscroll" aria-label="Quick filters">{QUICK.map((f) => <Link key={f.label} href={f.href} className="chip"><Icon name={f.icon} size={14} />{f.label}</Link>)}</div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <Stat label="New since last visit" value={fresh.length} sub={since ? `since ${ago(since)}` : "first visit: nothing to compare yet"} href="/discover?c=all&new=1" />
        <Stat label="Confirmed sponsorship" value={confirmedSponsor.length} sub="stated in the posting" href="/discover?c=sponsored" />
        <Stat label="Deadlines (30 days)" value={dls.filter((d) => d.kind === "opportunity").length} sub="saved or tracked roles" href="/applications?view=calendar" />
        <Stat label="Applications submitted" value={submitted.length} sub={`${active.length} active in total`} href="/applications" />
        <Stat label="Interviews" value={interviews.length} sub="scheduled or in progress" href="/applications?stage=Interview" />
        <Stat label="Saved roles" value={s.opps.filter((o) => o.saved && !o.archived).length} sub="your shortlist" href="/discover?c=saved" />
      </div>

      <section aria-labelledby="today">
        <div className="flex items-end justify-between mb-3"><div><div className="eyebrow">Today</div><h2 id="today" className="serif text-[28px]">Worth your attention</h2></div><Link href="/discover?c=recommended" className="btn btn-sm">See all<Icon name="ChevronRight" size={14} /></Link></div>
        {top.length ? <div className="grid-cards">{top.map(({ o, m }) => <OppCard key={o.id} o={o} m={m} />)}</div> : (
          <Empty icon="Compass" title={liveCount ? "Nothing eligible to recommend" : "No live roles stored yet"} body={liveCount ? "Everything stored currently fails a mandatory check. Open Discover to see why." : "Refresh the feeds and I'll rank what I find. Nothing here is ever made up."} action={<button className="btn btn-primary" onClick={() => void s.refresh()}><Icon name="RefreshCw" size={16} />Refresh feeds</button>} />
        )}
      </section>

      <div className="grid lg:grid-cols-2 gap-5">
        <section className="glass p-5" aria-labelledby="dl">
          <div className="flex items-center justify-between mb-3"><h2 id="dl" className="text-[17px] font-bold">Upcoming deadlines</h2><Link href="/applications?view=calendar" className="muted text-[13px]">Calendar</Link></div>
          {dls.length ? <ul className="grid gap-2">{dls.slice(0, 5).map((d) => <li key={d.kind + d.id}><Link href={d.kind === "opportunity" ? `/job?id=${encodeURIComponent(d.id)}` : "/applications"} className="flex items-center gap-3 min-h-11"><span className="serif text-[26px] w-10 text-center" style={{ color: d.days <= 3 ? "var(--warn)" : "var(--ink)" }}>{Math.max(0, d.days)}</span><span className="min-w-0 flex-1"><span className="block text-[14.5px] font-semibold truncate">{d.title}</span><span className="block muted text-[12.5px] truncate">{d.subtitle ? d.subtitle + " · " : ""}{d.days <= 0 ? "today" : `in ${d.days} day${d.days > 1 ? "s" : ""}`}</span></span></Link></li>)}</ul> : <p className="muted text-sm">Nothing dated yet. Save a role with a closing date, or add a reminder from any role.</p>}
        </section>
        <section className="glass p-5" aria-labelledby="prog">
          <div className="flex items-center justify-between mb-3"><h2 id="prog" className="text-[17px] font-bold">Application progress</h2><Link href="/applications" className="muted text-[13px]">Board</Link></div>
          {s.apps.length ? (
            <div className="grid gap-3">{(["Discovered", "Shortlisted", "Preparing", "Ready to apply", "Applied", "Assessment", "Interview", "Offer"] as const).map((st) => { const n = s.apps.filter((a) => a.stage === st).length; return <Link key={st} href={`/applications?stage=${encodeURIComponent(st)}`} className="grid grid-cols-[110px_1fr_24px] items-center gap-3 text-[13px]"><span className="muted">{st}</span><span className="bar"><i style={{ width: `${(n / Math.max(1, s.apps.length)) * 100}%` }} /></span><b className="text-right">{n}</b></Link>; })}</div>
          ) : <p className="muted text-sm">No applications yet. Track a role to see progress.</p>}
        </section>
      </div>

      {saved.length > 0 && <section><div className="flex items-end justify-between mb-3"><h2 className="serif text-[26px]">Recently saved</h2><Link href="/discover?c=saved" className="btn btn-sm">All saved</Link></div><div className="grid-cards">{saved.map((o) => <OppCard key={o.id} o={o} m={s.matches.get(o.id)!} compact />)}</div></section>}

      <Insights />
      <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="muted text-[12px] text-center">Fit scores weigh skills, experience, education, visa, role, benefits and language. They are not hiring probabilities.</motion.p>
    </div>
  );
}

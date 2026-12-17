"use client";
import Link from "next/link";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useStore } from "@/lib/store";
import { useMiso } from "@/components/MisoProvider";
import { Confirm, Empty, Ev, Meter, Sheet, Skeleton } from "@/components/ui";
import { Icon } from "@/components/icons";
import { Miso } from "@/components/Miso";
import { fitSpeech, explainSimply } from "@/lib/brain";
import { ago, freshness, googleSearchUrl, initials, placeText, salaryText, sourceQuality, SRC_LABEL } from "@/lib/format";
import { daysUntil, formatDeadline } from "@/lib/geo";
import { safeUrl } from "@/lib/text";
import { STAGES, type Evidence, type Fact, type Stage } from "@/lib/types";

function Row({ k, children, ev, quote }: { k: string; children: ReactNode; ev?: Evidence; quote?: string }) {
  return (
    <div className="py-2.5 grid sm:grid-cols-[170px_1fr] gap-x-4 gap-y-1 border-b last:border-0" style={{ borderColor: "var(--glass-line)" }}>
      <div className="muted text-[13px] font-semibold">{k}</div>
      <div className="text-[14.5px] min-w-0"><div className="flex flex-wrap items-center gap-2">{children}{ev && <Ev s={ev} />}</div>{quote && <q className="block muted text-[12.5px] mt-1 italic leading-snug">{quote}</q>}</div>
    </div>
  );
}
const fact = (f: Fact, yes: string, no: string, unk = "Not stated in the posting") => f.status === "confirmed" ? yes : f.status === "unavailable" ? no : f.status === "conditional" ? "Mentioned, conditional" : unk;

function Inner() {
  const id = useSearchParams().get("id") ?? ""; const router = useRouter();
  const s = useStore(); const miso = useMiso();
  const o = s.oppById(id); const m = o ? s.matches.get(o.id) : undefined;
  const app = s.apps.find((a) => a.oppId === id);
  const [prep, setPrep] = useState(false); const [rem, setRem] = useState(false); const [applied, setApplied] = useState(false); const [showDesc, setShowDesc] = useState(false);
  const [notes, setNotes] = useState(o?.notes ?? ""); const [remDate, setRemDate] = useState(""); const [remText, setRemText] = useState("");
  useEffect(() => { if (o) { miso.setSelectedOppId(o.id); setNotes(o.notes ?? ""); } }, [o?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (m && !miso.speaking) miso.setMood(m.eligibility === "ineligible" ? "concerned" : m.classification === "Excellent match" ? "excited" : "curious", 2500);   }, [o?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!s.ready) return <Skeleton h={400} />;
  if (!o || !m) return <Empty icon="Compass" title="I can't find that role" body="It may have been removed, or this link is from another device." action={<Link className="btn btn-primary" href="/discover">Back to Discover</Link>} />;

  const link = safeUrl(o.applyUrl ?? o.tracked?.sourceUrl);
  const fresh = freshness(o.lastVerified); const sq = sourceQuality(o);
  const dl = o.deadline ? daysUntil(o.deadline) : null;
  const closed = o.status === "closed" || o.deadlineStatus === "expired";
  const checklist = [
    ...m.prep, "Tailor the CV with only true, evidenced achievements (Google XYZ: accomplished X, measured by Y, by doing Z).",
    `Recommended CV: ${m.recommendedCv?.name ?? "—"}`, o.deadline ? `Submit before ${formatDeadline(o.deadline)}.` : "No deadline is stated; check the official page.",
    "Apply on the official website yourself. MISO never submits for you.",
  ];

  return (
    <article className="grid gap-5">
      <div className="flex items-center justify-between gap-2"><button className="btn btn-sm" onClick={() => router.back()}><Icon name="ArrowLeft" size={14} />Back</button><div className="flex gap-2 flex-wrap justify-end"><span className="tag" title={fresh.label}><Icon name="Clock" size={12} />{fresh.label}</span></div></div>

      <section className="glass p-5 sm:p-6">
        <div className="flex gap-4 items-start">
          <div className="size-14 rounded-[18px] grid place-items-center font-extrabold text-[17px] shrink-0" style={{ background: "linear-gradient(145deg, color-mix(in oklab, var(--cyan) 30%, transparent), color-mix(in oklab, var(--lav) 28%, transparent))", border: "1px solid var(--glass-line)" }} title="Company logos are not fetched (rights vary); a monogram is used.">{initials(o.company)}</div>
          <div className="min-w-0 flex-1"><h1 className="serif text-[30px] sm:text-[38px] leading-[1.05]" style={{ textWrap: "balance" }}>{o.title}</h1><div className="muted mt-1.5 text-[15px]">{o.company} · {placeText(o)}</div></div>
          <div className="text-center shrink-0"><Meter value={m.score} label="Fit score" /><div className="eyebrow !text-[9.5px] mt-1.5">fit score</div></div>
        </div>
        <div className="flex flex-wrap gap-2 mt-4 items-center">
          <span className="tag" style={{ color: m.eligibility === "ineligible" ? "var(--danger)" : m.eligibility === "uncertain" ? "var(--warn)" : "var(--mint)" }}>{m.classification}</span>
          <Ev s={o.sponsorship.status} label="Visa" /><Ev s={o.salary.status} label="Salary" />
          {closed && <Ev s="expired" label="Vacancy" />}
          {o.tracked && <span className="tag">{o.tracked.verification.replace(/-/g, " ")}</span>}
        </div>
        <div className="flex flex-wrap gap-2 mt-5">
          {link ? <a className="btn btn-primary" href={link} target="_blank" rel="noopener noreferrer"><Icon name="ExternalLink" size={16} />Apply on official website</a> : <a className="btn btn-primary" href={googleSearchUrl(`${o.company} careers ${o.title}`)} target="_blank" rel="noopener noreferrer"><Icon name="Search" size={16} />Find the official page</a>}
          <button className="btn" aria-pressed={!!o.saved} onClick={() => void s.toggleSaved(o.id)}><Icon name="Bookmark" size={16} fill={o.saved ? "currentColor" : "none"} />{o.saved ? "Saved" : "Save"}</button>
          <button className="btn" aria-pressed={!!o.compare} onClick={() => void s.toggleCompare(o.id)}><Icon name="Scale" size={16} />{o.compare ? "In compare" : "Compare"}</button>
          <button className="btn" onClick={() => { miso.say(fitSpeech(o, m), m.eligibility === "ineligible" ? "concerned" : "happy"); }}><Icon name="Volume2" size={16} />Hear fit</button>
          <button className="btn" onClick={() => { miso.setSelectedOppId(o.id); miso.say(explainSimply(o, m), "thinking"); }}><Icon name="Cat" size={16} />Ask Miso</button>
          <button className="btn" onClick={() => setPrep(true)}><Icon name="ListChecks" size={16} />Preparation checklist</button>
          <button className="btn" onClick={() => setRem(true)}><Icon name="Bell" size={16} />Add reminder</button>
          <button className="btn" disabled={app?.stage === "Applied"} onClick={() => setApplied(true)}><Icon name="Check" size={16} />Mark as applied</button>
          <button className="btn" onClick={() => void s.toggleArchived(o.id)}><Icon name="Trash2" size={16} />{o.archived ? "Restore" : "Archive"}</button>
        </div>
        <p className="muted text-[12px] mt-3">Opening the official site does not mark anything as applied, and MISO never submits or contacts anyone for you.</p>
      </section>

      {o.tracked && (
        <section className="glass p-5" style={{ borderColor: "color-mix(in oklab, var(--gold) 45%, transparent)" }}>
          <div className="eyebrow mb-1">Verification of your tracked item</div>
          <h2 className="text-[17px] font-bold mb-2">{o.tracked.verification === "verified-open" ? "Seen open on an official source" : o.tracked.verification === "verified-closed" ? "Closed on the official source" : o.tracked.verification === "not-found-on-feed" ? "Not found on the employer's feed" : o.tracked.verification === "no-public-feed" ? "Can't be checked automatically" : "Verification pending"}</h2>
          <p className="muted text-[14px] leading-relaxed">{o.tracked.detail}</p>
          <p className="muted text-[12px] mt-2">You tracked it as “{o.tracked.requested}”. Checked {o.tracked.checkedAt ? ago(o.tracked.checkedAt) : "never"}.{o.tracked.sourceUrl && <> <a className="underline" href={safeUrl(o.tracked.sourceUrl)} target="_blank" rel="noopener noreferrer">Source page</a></>}</p>
        </section>
      )}

      <section className="glass p-5 sm:p-6" aria-labelledby="facts">
        <h2 id="facts" className="text-[18px] font-bold mb-1">Facts and evidence</h2>
        <p className="muted text-[12.5px] mb-2">Every line shows what the source says, or that it doesn't say.</p>
        <Row k="Company">{o.company}</Row>
        <Row k="Location">{placeText(o)}</Row>
        <Row k="Industry">{o.industry}{o.industries.length > 0 && <span className="muted text-[12.5px]"> · next-gen niche detected</span>}</Row>
        <Row k="Employment type">{o.employmentType || "Not stated"}</Row>
        <Row k="Experience">{o.requirements.minYears !== undefined ? `${o.requirements.minYears}+ years asked` : `Not stated (${o.requirements.seniority} level)`}</Row>
        <Row k="Education">{o.requirements.degree === "none" ? "Not stated" : `${o.requirements.degree} degree`}</Row>
        <Row k="Salary" ev={o.salary.status} quote={o.salary.quote}>{salaryText(o.salary)}</Row>
        <Row k="Visa sponsorship" ev={o.sponsorship.status} quote={o.sponsorship.quote}>{fact(o.sponsorship, "Offered", "Not offered / work rights required")}</Row>
        <Row k="Relocation support" ev={o.relocation.status} quote={o.relocation.quote}>{fact(o.relocation, "Offered", "Not offered")}</Row>
        <Row k="Accommodation" ev={o.accommodation.status} quote={o.accommodation.quote}>{fact(o.accommodation, "Provided", "Not provided")}</Row>
        <Row k="Meals" ev={o.meals.status} quote={o.meals.quote}>{fact(o.meals, "Provided", "Not provided")}</Row>
        <Row k="Flights" ev={o.flights.status} quote={o.flights.quote}>{fact(o.flights, "Stated as paid/provided", "Not provided", "Not stated. Never assumed.")}</Row>
        <Row k="Transportation" ev={o.transport.status} quote={o.transport.quote}>{fact(o.transport, "Provided", "Not provided")}</Row>
        <Row k="Health insurance" ev={o.insurance.status} quote={o.insurance.quote}>{fact(o.insurance, "Mentioned", "Not provided")}</Row>
        <Row k="Work rotation" ev={o.rotation?.status ?? "unverified"} quote={o.rotation?.quote}>{o.rotation ? <>{o.rotation.label} <Link className="underline" href={`/fifo?on=${o.rotation.onDays}&off=${o.rotation.offDays}&opp=${encodeURIComponent(o.id)}`}>open calculator</Link></> : "Not stated"}</Row>
        <Row k="Remote eligibility">{o.remote === "yes" ? `Remote${o.remoteScope ? ` (${o.remoteScope})` : ""}. Whether it can be filled from India isn't confirmed.` : o.remote === "no" ? "On-site / hybrid" : "Not stated"}</Row>
        <Row k="Application deadline" ev={o.deadlineStatus} quote={undefined}>{o.deadline ? <>{formatDeadline(o.deadline)}{dl !== null && <span className="muted"> · {dl < 0 ? `closed ${-dl}d ago` : dl === 0 ? "today" : `${dl}d left`}</span>}</> : "Not stated"}</Row>
        <Row k="Published">{o.postedAt ? new Date(o.postedAt).toLocaleDateString("en-GB", { dateStyle: "medium" }) : "Not stated"}</Row>
        <Row k="Last verified">{o.lastVerified ? `${ago(o.lastVerified)} (${new Date(o.lastVerified).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })})` : "Never"} <button className="btn btn-sm" onClick={() => void s.checkLinks([o.id])} disabled={!o.applyUrl}><Icon name="Link2" size={13} />Check link</button></Row>
        <Row k="Official link">{link ? <a className="underline break-all" href={link} target="_blank" rel="noopener noreferrer">{new URL(link).hostname}</a> : "None stored"}</Row>
        <Row k="Source quality">{sq.label}<span className="muted text-[12.5px]"> — {SRC_LABEL[o.sourceType]}</span></Row>
        <Row k="Recommended CV">{m.recommendedCv ? <><b>{m.recommendedCv.name}</b><span className="muted text-[12.5px] block w-full">{m.recommendedCv.reason}</span></> : "—"}</Row>
        <Row k="Application stage">
          {app ? <select className="field !w-auto !min-h-9 !py-0 !text-[13px]" aria-label="Application stage" value={app.stage} onChange={(e) => void s.moveApp(app.id, e.target.value as Stage)}>{STAGES.map((x) => <option key={x}>{x}</option>)}</select> : <button className="btn btn-sm" onClick={() => void s.trackOpp(o.id, "Shortlisted")}><Icon name="Plus" size={14} />Start tracking</button>}
        </Row>
      </section>

      <section className="glass p-5 sm:p-6" aria-labelledby="fit">
        <div className="flex items-start gap-4 flex-wrap"><div className="min-w-0 flex-1"><h2 id="fit" className="text-[18px] font-bold">Why this score</h2><p className="muted text-[13px] mt-1 leading-relaxed">A weighted fit score, not a hiring probability. Mandatory eligibility is judged separately and always wins.</p></div><div className="text-right"><div className="eyebrow">Evidence confidence</div><div className="serif text-[28px]">{m.evidenceConfidence}%</div></div></div>
        <div className="grid gap-3 mt-4">{m.components.map((c) => (
          <div key={c.key}><div className="flex justify-between text-[13.5px] mb-1.5"><span className="font-semibold">{c.label} <span className="muted font-normal">· weight {c.weight}%</span></span><b>{c.score}</b></div><div className="bar"><i style={{ width: `${c.score}%` }} /></div>{c.evidence.map((e, i) => <p key={i} className="muted text-[12.5px] mt-1 leading-snug">{e}</p>)}</div>
        ))}</div>
      </section>

      <section className="glass p-5 sm:p-6" aria-labelledby="elig">
        <h2 id="elig" className="text-[18px] font-bold mb-3">Eligibility assessment</h2>
        <ul className="grid gap-2">{m.checks.map((c) => (
          <li key={c.key} className="flex gap-3 items-start"><span className="mt-0.5 size-6 rounded-full grid place-items-center shrink-0" style={{ background: c.result === "pass" ? "color-mix(in oklab, var(--ok) 20%, transparent)" : c.result === "fail" ? "color-mix(in oklab, var(--danger) 20%, transparent)" : "color-mix(in oklab, var(--warn) 20%, transparent)", color: c.result === "pass" ? "var(--ok)" : c.result === "fail" ? "var(--danger)" : "var(--warn)" }}><Icon name={c.result === "pass" ? "Check" : c.result === "fail" ? "X" : c.result === "info" ? "Info" : "AlertTriangle"} size={13} /></span><div><div className="text-[14px] font-semibold">{c.label}{c.mandatory ? "" : " (info)"}</div><div className="muted text-[13px] leading-snug">{c.detail}</div></div></li>
        ))}</ul>
      </section>

      <div className="grid md:grid-cols-2 gap-5">
        <section className="glass p-5"><h2 className="text-[17px] font-bold mb-2">Reasons to apply</h2>{m.reasonsFor.length ? <ul className="grid gap-1.5 text-[14px] list-disc pl-5">{m.reasonsFor.map((r, i) => <li key={i}>{r}</li>)}</ul> : <p className="muted text-sm">I couldn't find strong evidence in the posting.</p>}</section>
        <section className="glass p-5"><h2 className="text-[17px] font-bold mb-2">Reasons to reconsider</h2>{m.reasonsAgainst.length ? <ul className="grid gap-1.5 text-[14px] list-disc pl-5">{m.reasonsAgainst.map((r, i) => <li key={i}>{r}</li>)}</ul> : <p className="muted text-sm">Nothing flagged.</p>}</section>
        <section className="glass p-5"><h2 className="text-[17px] font-bold mb-2">Matching qualifications</h2>{m.matching.length ? <ul className="grid gap-2 text-[13.5px]">{m.matching.map((x) => <li key={x.skill}><b>{x.skill}</b><span className="muted block text-[12px]">{x.evidence}</span></li>)}</ul> : <p className="muted text-sm">None detected from the posting text.</p>}</section>
        <section className="glass p-5"><h2 className="text-[17px] font-bold mb-2">Skills gaps</h2>{m.missing.length ? <div className="flex flex-wrap gap-2">{m.missing.map((x) => <span key={x} className="tag">{x}</span>)}</div> : <p className="muted text-sm">No gaps detected against what the posting mentions.</p>}</section>
        {(m.mandatory.length > 0 || m.preferred.length > 0) && <section className="glass p-5 md:col-span-2"><div className="grid sm:grid-cols-2 gap-5"><div><h2 className="text-[17px] font-bold mb-2">Mandatory requirements</h2><ul className="grid gap-1.5 text-[13.5px] list-disc pl-5">{m.mandatory.length ? m.mandatory.map((x, i) => <li key={i}>{x}</li>) : <li className="muted list-none -ml-5">None phrased as required.</li>}</ul></div><div><h2 className="text-[17px] font-bold mb-2">Preferred</h2><ul className="grid gap-1.5 text-[13.5px] list-disc pl-5">{m.preferred.length ? m.preferred.map((x, i) => <li key={i}>{x}</li>) : <li className="muted list-none -ml-5">None phrased as preferred.</li>}</ul></div></div></section>}
      </div>

      {o.category.includes("scholarship") && (
        <section className="glass p-5 sm:p-6"><h2 className="text-[18px] font-bold mb-1">Programme facts</h2><p className="muted text-[12.5px] mb-3">Fill these from the official programme page. Blank means unverified. MISO never promises selection or residency.</p>
          <div className="grid sm:grid-cols-2 gap-3">{["Tuition coverage", "Monthly stipend", "Accommodation", "Travel allowance", "Insurance", "Visa assistance", "Nationality eligibility", "Subject requirements", "ECTS requirements", "English requirement", "Recommendation letters", "Application fee", "Cohort size", "Post-study career options"].map((k) => (
            <div key={k}><label className="lbl" htmlFor={`pf-${k}`}>{k}</label><input id={`pf-${k}`} className="field" defaultValue={o.programme?.[k] ?? ""} onBlur={(e) => { if ((o.programme?.[k] ?? "") !== e.target.value) void s.setProgramme(o.id, k, e.target.value); }} placeholder="Unverified" /></div>))}</div>
          <div className="glass p-4 mt-4" style={{ background: "color-mix(in oklab, var(--lav) 10%, var(--glass))" }}><b className="text-[14px]">Does your MBA affect eligibility?</b><p className="muted text-[13.5px] mt-1 leading-relaxed">I couldn't confirm this from an official source. Programmes set their own admission rules, and some scholarship panels weigh prior degrees. Your MBA (Merit, 2026) is a higher-level degree than the BBA that most Master's programmes ask for, so it doesn't normally block admission, but check each programme's “admission requirements” page or email its coordinator before relying on that. IELTS: your 6.5 result is from July 2024; many programmes accept results up to two years old, which would put it past its validity now. Confirm each programme's rule or consider a fresh test.</p></div>
        </section>
      )}

      <section className="glass p-5 sm:p-6">
        <h2 className="text-[18px] font-bold mb-2">Your notes</h2>
        <textarea className="field" aria-label="Personal notes" placeholder="Recruiter name, what to ask, how this fits…" value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => { if (notes !== (o.notes ?? "")) void s.setNotes(o.id, notes); }} />
        <p className="muted text-[12px] mt-1.5">Saved on this device when you tap away.</p>
      </section>

      {o.description && (
        <section className="glass p-5 sm:p-6">
          <button className="flex w-full items-center justify-between" onClick={() => setShowDesc(!showDesc)} aria-expanded={showDesc}><h2 className="text-[18px] font-bold">Posting text (plain)</h2><Icon name="ChevronDown" className={showDesc ? "rotate-180" : ""} /></button>
          {showDesc && <p className="desc mt-3">{o.description}</p>}
          <p className="muted text-[11.5px] mt-3">Shown as untrusted plain text. Scripts and markup from the source are stripped. Always confirm details on the official page.</p>
        </section>
      )}

      <Sheet open={prep} onClose={() => setPrep(false)} title="Preparation checklist"><ul className="grid gap-2.5">{checklist.map((c, i) => <li key={i} className="flex gap-3 items-start text-[14.5px] leading-snug"><span className="mt-1 size-4 rounded border shrink-0" style={{ borderColor: "var(--glass-line)" }} />{c}</li>)}</ul><div className="flex justify-end gap-2 mt-5"><button className="btn" onClick={() => { void navigator.clipboard?.writeText(checklist.map((c) => `☐ ${c}`).join("\n")); s.toast("Checklist copied"); }}>Copy</button><Link className="btn btn-primary" href={`/interview?opp=${encodeURIComponent(o.id)}`}>Practise interview</Link></div></Sheet>
      <Sheet open={rem} onClose={() => setRem(false)} title="Add a reminder">
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); if (!remDate) return; void s.addReminder({ oppId: o.id, at: remDate, text: remText.trim() || `Follow up: ${o.title}` }); setRem(false); setRemText(""); setRemDate(""); }}>
          <div><label className="lbl" htmlFor="rd">Date</label><input id="rd" className="field" type="date" required value={remDate} onChange={(e) => setRemDate(e.target.value)} /></div>
          <div><label className="lbl" htmlFor="rt">Note</label><input id="rt" className="field" placeholder={`Follow up: ${o.title}`} value={remText} onChange={(e) => setRemText(e.target.value)} maxLength={140} /></div>
          <button className="btn btn-primary">Save reminder</button>
        </form>
      </Sheet>
      <Confirm open={applied} onClose={() => setApplied(false)} title="Mark as applied?" confirmLabel="Yes, I applied" body={<>Only do this once you've submitted on the official site yourself. MISO records it in your tracker; it doesn't contact {o.company}.</>} onConfirm={() => { void (async () => { const a = app ?? (await s.trackOpp(o.id, "Applied")); if (a && a.stage !== "Applied") await s.moveApp(a.id, "Applied", "Marked applied"); miso.setMood("celebrating", 3000); })(); }} />
    </article>
  );
}
export default function JobPage() { return <Suspense fallback={<Skeleton h={400} />}><Inner /></Suspense>; }

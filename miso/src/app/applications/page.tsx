"use client";
import Link from "next/link";
import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useStore } from "@/lib/store";
import { Confirm, Empty, PageTitle, Segmented, Sheet, Skeleton } from "@/components/ui";
import { Icon } from "@/components/icons";
import { daysUntil, formatDeadline } from "@/lib/geo";
import { ago } from "@/lib/format";
import { upcomingDeadlines } from "@/lib/stats";
import { STAGES, type Application, type Stage } from "@/lib/types";

const input = (v?: string) => (v ? v.slice(0, 16) : "");
function Detail({ a, onClose }: { a: Application; onClose: () => void }) {
  const s = useStore();
  const [f, setF] = useState({ notes: a.notes, followUpAt: a.followUpAt?.slice(0, 10) ?? "", interviewAt: input(a.interviewAt), name: a.recruiter?.name ?? "", email: a.recruiter?.email ?? "", cvId: a.cvId ?? "", cover: a.coverLetter ?? "", evidence: a.evidence ?? "" });
  const [del, setDel] = useState(false); const [err, setErr] = useState("");
  const opp = s.oppById(a.oppId);
  const save = async () => {
    const ok = await s.patchApp(a.id, { notes: f.notes, followUpAt: f.followUpAt || undefined, interviewAt: f.interviewAt ? new Date(f.interviewAt).toISOString() : undefined, recruiter: { ...a.recruiter, name: f.name || undefined, email: f.email || undefined }, cvId: f.cvId || undefined, coverLetter: f.cover || undefined, evidence: f.evidence || undefined });
    if (!ok) { setErr("This application changed elsewhere (another tab). Close and reopen it to see the latest, then retry."); return; }
    s.toast("Saved"); onClose();
  };
  return (
    <>
      <div className="grid gap-4">
        <div className="flex items-center gap-2 flex-wrap"><span className="tag">{a.stage}</span>{a.appliedAt && <span className="muted text-[12.5px]">Applied {new Date(a.appliedAt).toLocaleDateString("en-GB", { dateStyle: "medium" })}</span>}{opp && <Link className="btn btn-sm" href={`/job?id=${encodeURIComponent(opp.id)}`} onClick={onClose}>Open role</Link>}</div>
        <div><label className="lbl" htmlFor="st">Stage</label><select id="st" className="field" value={a.stage} onChange={(e) => void s.moveApp(a.id, e.target.value as Stage)}>{STAGES.map((x) => <option key={x}>{x}</option>)}</select></div>
        <div className="grid grid-cols-2 gap-3"><div><label className="lbl" htmlFor="fu">Follow-up date</label><input id="fu" type="date" className="field" value={f.followUpAt} onChange={(e) => setF({ ...f, followUpAt: e.target.value })} /></div><div><label className="lbl" htmlFor="iv">Interview</label><input id="iv" type="datetime-local" className="field" value={f.interviewAt} onChange={(e) => setF({ ...f, interviewAt: e.target.value })} /></div></div>
        <div className="grid grid-cols-2 gap-3"><div><label className="lbl" htmlFor="rn">Recruiter</label><input id="rn" className="field" value={f.name} maxLength={120} onChange={(e) => setF({ ...f, name: e.target.value })} /></div><div><label className="lbl" htmlFor="re">Recruiter email</label><input id="re" type="email" className="field" value={f.email} maxLength={200} onChange={(e) => setF({ ...f, email: e.target.value })} /></div></div>
        <div><label className="lbl" htmlFor="cv">CV used</label><select id="cv" className="field" value={f.cvId} onChange={(e) => setF({ ...f, cvId: e.target.value })}><option value="">Not recorded</option>{s.docs.filter((d) => /CV|Cover/.test(d.kind)).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
        <div><label className="lbl" htmlFor="cl">Cover letter</label><textarea id="cl" className="field" value={f.cover} onChange={(e) => setF({ ...f, cover: e.target.value })} /></div>
        <div><label className="lbl" htmlFor="ev">Proof of application (confirmation email, reference no.)</label><input id="ev" className="field" value={f.evidence} onChange={(e) => setF({ ...f, evidence: e.target.value })} /></div>
        <div><label className="lbl" htmlFor="nt">Notes</label><textarea id="nt" className="field" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
        <div><div className="lbl">History</div><ul className="grid gap-1.5 text-[13px]">{[...a.history].reverse().map((h, i) => <li key={i} className="muted"><b style={{ color: "var(--ink)" }}>{h.from ? `${h.from} → ` : ""}{h.to}</b> · {new Date(h.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}{h.note ? ` · ${h.note}` : ""}</li>)}</ul></div>
        {err && <p role="alert" className="text-[13px]" style={{ color: "var(--danger)" }}>{err}</p>}
        <div className="flex gap-2 justify-between"><button className="btn" onClick={() => setDel(true)} style={{ color: "var(--danger)" }}><Icon name="Trash2" size={15} />Delete</button><button className="btn btn-primary" onClick={() => void save()}>Save changes</button></div>
      </div>
      <Confirm open={del} onClose={() => setDel(false)} title="Delete this application?" body={<>“{a.title}” at {a.company} and its history will be removed from this device. You can undo for a few seconds.</>} onConfirm={() => { void s.removeApp(a.id); onClose(); }} />
    </>
  );
}

function Inner() {
  const q = useSearchParams(); const s = useStore();
  const [view, setView] = useState<"board" | "calendar">(q.get("view") === "calendar" ? "calendar" : "board");
  const [search, setSearch] = useState(""); const [sort, setSort] = useState<"updated" | "company" | "deadline">("updated");
  const [open, setOpen] = useState<string | null>(q.get("focus")); const [add, setAdd] = useState(false);
  const [drag, setDrag] = useState<string | null>(null); const [over, setOver] = useState<Stage | null>(null);
  const [f, setF] = useState({ title: "", company: "", stage: "Discovered" as Stage }); const [msg, setMsg] = useState("");
  const only = q.get("stage") as Stage | null;
  const list = useMemo(() => {
    const t = search.trim().toLowerCase();
    const arr = s.apps.filter((a) => (!t || `${a.title} ${a.company}`.toLowerCase().includes(t)) && (!only || a.stage === only));
    const dl = (a: Application) => { const o = s.oppById(a.oppId); return o?.deadline ? +new Date(o.deadline) : Infinity; };
    return arr.sort((x, y) => sort === "company" ? x.company.localeCompare(y.company) : sort === "deadline" ? dl(x) - dl(y) : +new Date(y.updatedAt) - +new Date(x.updatedAt));
  }, [s, search, sort, only]);
  const events = useMemo(() => upcomingDeadlines(s.opps, s.apps, s.reminders, new Date(), 90), [s.opps, s.apps, s.reminders]);
  const cur = s.apps.find((a) => a.id === open);
  if (!s.ready) return <Skeleton h={300} />;
  const drop = (st: Stage) => { if (drag) { const a = s.apps.find((x) => x.id === drag); if (a && a.stage !== st) void s.moveApp(a.id, st); } setDrag(null); setOver(null); };
  const submit = async (e: React.FormEvent) => { e.preventDefault(); setMsg(""); const a = await s.addManualApp(f.title.trim(), f.company.trim(), f.stage); if (!a) { setMsg("That role at that company is already in your tracker."); return; } setAdd(false); setF({ title: "", company: "", stage: "Discovered" }); };

  return (
    <div className="grid gap-5">
      <PageTitle eyebrow="Section 21" title="My applications" sub="Moving a card only records your own progress. MISO never applies or contacts anyone for you." right={<button className="btn btn-primary" onClick={() => { setMsg(""); setAdd(true); }}><Icon name="Plus" size={16} />Add</button>} />
      <div className="flex flex-wrap gap-3 items-center">
        <Segmented label="View" value={view} onChange={setView} options={[{ v: "board", label: "Board" }, { v: "calendar", label: "Calendar" }]} />
        <input className="field !w-auto flex-1 min-w-[160px]" type="search" aria-label="Search applications" placeholder="Search…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="field !w-auto" aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}><option value="updated">Recently updated</option><option value="company">Company</option><option value="deadline">Deadline</option></select>
        {only && <Link className="btn btn-sm" href="/applications">Clear “{only}” filter <Icon name="X" size={13} /></Link>}
      </div>

      {s.apps.length === 0 && <Empty icon="KanbanSquare" title="Nothing tracked yet" body="Save a role from Discover and tap “Start tracking”, or add one yourself." action={<button className="btn btn-primary" onClick={() => setAdd(true)}>Add an application</button>} />}

      {s.apps.length > 0 && view === "board" && (
        <div className="kanban" role="list" aria-label="Application stages">
          {STAGES.map((st) => { const items = list.filter((a) => a.stage === st); return (
            <section key={st} role="listitem" className={`kcol glass ${over === st ? "over" : ""}`} aria-label={`${st}, ${items.length}`} onDragOver={(e) => { e.preventDefault(); setOver(st); }} onDragLeave={() => setOver((o) => (o === st ? null : o))} onDrop={(e) => { e.preventDefault(); drop(st); }}>
              <h2 className="flex justify-between items-center text-[13.5px] font-bold px-2 py-1.5">{st}<span className="tag">{items.length}</span></h2>
              <ul className="grid gap-2">{items.map((a) => (
                <li key={a.id} draggable onDragStart={() => setDrag(a.id)} onDragEnd={() => { setDrag(null); setOver(null); }} className="glass p-3 cursor-grab" style={{ opacity: drag === a.id ? 0.5 : 1 }}>
                  <button className="text-left w-full" onClick={() => setOpen(a.id)} aria-label={`Open ${a.title} at ${a.company}`}><div className="font-semibold text-[14px] leading-snug">{a.title}</div><div className="muted text-[12.5px]">{a.company}</div><div className="muted text-[11.5px] mt-1">Updated {ago(a.updatedAt)}{a.interviewAt ? ` · interview ${new Date(a.interviewAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""}</div></button>
                  <select className="field !min-h-8 !py-0 !text-[12px] mt-2" aria-label={`Move ${a.title} to stage`} value={a.stage} onChange={(e) => void s.moveApp(a.id, e.target.value as Stage)}>{STAGES.map((x) => <option key={x}>{x}</option>)}</select>
                </li>))}{items.length === 0 && <li className="muted text-[12px] px-2 py-4 text-center">Drop here</li>}</ul>
            </section>); })}
        </div>
      )}

      {s.apps.length > 0 && view === "calendar" && (
        <section className="glass p-5"><h2 className="text-[17px] font-bold mb-3">Next 90 days</h2>
          {events.length === 0 ? <p className="muted text-sm">No dated items. Add follow-up dates, interviews or reminders.</p> : <ul className="grid gap-2">{events.map((e) => (
            <li key={e.kind + e.id} className="flex items-center gap-3 text-[14px]"><span className="tag w-[78px] justify-center">{e.days === 0 ? "today" : e.days < 0 ? `${-e.days}d ago` : `${e.days}d`}</span><span className="min-w-0 flex-1"><b>{e.title}</b><span className="muted block text-[12.5px]">{e.kind} · {formatDeadline(e.at)}{e.subtitle ? ` · ${e.subtitle}` : ""}</span></span></li>))}</ul>}
        </section>
      )}

      <Sheet open={!!cur} onClose={() => setOpen(null)} title={cur ? `${cur.title} · ${cur.company}` : ""} wide>{cur && <Detail key={cur.id + cur.rev} a={cur} onClose={() => setOpen(null)} />}</Sheet>
      <Sheet open={add} onClose={() => setAdd(false)} title="Add an application">
        <form className="grid gap-3" onSubmit={(e) => void submit(e)}>
          <div><label className="lbl" htmlFor="at">Role title</label><input id="at" className="field" required maxLength={160} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
          <div><label className="lbl" htmlFor="ac">Company</label><input id="ac" className="field" required maxLength={120} value={f.company} onChange={(e) => setF({ ...f, company: e.target.value })} /></div>
          <div><label className="lbl" htmlFor="as">Stage</label><select id="as" className="field" value={f.stage} onChange={(e) => setF({ ...f, stage: e.target.value as Stage })}>{STAGES.map((x) => <option key={x}>{x}</option>)}</select></div>
          {msg && <p role="alert" className="text-[13px]" style={{ color: "var(--warn)" }}>{msg}</p>}
          <button className="btn btn-primary">Add</button>
        </form>
      </Sheet>
    </div>
  );
}
export default function Page() { return <Suspense fallback={<Skeleton h={300} />}><Inner /></Suspense>; }

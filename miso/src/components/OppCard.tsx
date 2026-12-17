"use client";
import Link from "next/link";
import { memo } from "react";
import type { MatchResult, Opportunity } from "@/lib/types";
import { Ev } from "./ui";
import { Icon } from "./icons";
import { lookAt } from "./Miso";
import { useStore } from "@/lib/store";
import { useMiso } from "./MisoProvider";
import { initials, placeText, salaryText } from "@/lib/format";
import { daysUntil, formatDeadline } from "@/lib/geo";

const CLS_COLOR: Record<string, string> = { "Excellent match": "var(--mint)", "Strong match": "var(--cyan)", "Potential match": "var(--lav)", "Stretch opportunity": "var(--gold)", "Eligibility uncertain": "var(--warn)", "Currently ineligible": "var(--danger)", Closed: "var(--faint)" };

export const OppCard = memo(function OppCard({ o, m, compact }: { o: Opportunity; m: MatchResult; compact?: boolean }) {
  const { toggleSaved, trackOpp, apps } = useStore();
  const miso = useMiso();
  const tracked = apps.find((a) => a.oppId === o.id);
  const d = o.deadline && o.deadlineStatus === "confirmed" ? daysUntil(o.deadline) : null;
  return (
    <article className="glass tap p-4 flex flex-col gap-3" onMouseEnter={(e) => { const r = e.currentTarget.getBoundingClientRect(); lookAt(r.left + r.width / 2, r.top + r.height / 2); }} onFocus={(e) => { const r = e.currentTarget.getBoundingClientRect(); lookAt(r.left + r.width / 2, r.top + r.height / 2); }}>
      <div className="flex gap-3 items-start">
        <div className="size-11 rounded-2xl grid place-items-center font-extrabold text-[14px] shrink-0" style={{ background: "linear-gradient(145deg, color-mix(in oklab, var(--cyan) 30%, transparent), color-mix(in oklab, var(--lav) 28%, transparent))", border: "1px solid var(--glass-line)" }} aria-hidden>{initials(o.company)}</div>
        <div className="min-w-0 flex-1">
          <Link href={`/job?id=${encodeURIComponent(o.id)}`} className="block font-bold text-[16px] leading-snug hover:underline underline-offset-2 after:absolute after:inset-0 after:content-[''] after:rounded-[24px]" style={{ textWrap: "balance" }} onClick={() => miso.setSelectedOppId(o.id)}>{o.title}</Link>
          <div className="muted text-[13.5px] mt-0.5 truncate">{o.company} · {placeText(o)}</div>
        </div>
        <div className="text-right shrink-0">
          <div className="serif text-[28px] leading-none" title="Fit score (weighted), not a hiring probability">{m.score}</div>
          <div className="eyebrow !text-[9.5px] mt-1">fit</div>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5 items-center">
        <span className="tag" style={{ color: CLS_COLOR[m.classification], borderColor: `color-mix(in oklab, ${CLS_COLOR[m.classification]} 50%, transparent)` }}>{m.classification}</span>
        <Ev s={o.sponsorship.status} label="Visa" />
        {o.relocation.status === "confirmed" && <Ev s="confirmed" label="Relocation" />}
        {o.rotation && <span className="tag"><Icon name="CalendarRange" size={12} />{o.rotation.label}</span>}
        {o.tracked && <span className="tag"><Icon name="ListChecks" size={12} />tracked</span>}
      </div>
      {!compact && (
        <div className="muted text-[12.5px] flex flex-wrap gap-x-4 gap-y-1">
          <span>Salary: {salaryText(o.salary)}</span>
          {d !== null && <span style={{ color: d <= 7 ? "var(--warn)" : undefined }}>{d < 0 ? "Closed " + formatDeadline(o.deadline!) : d === 0 ? "Closes today" : `Closes in ${d}d · ${formatDeadline(o.deadline!)}`}</span>}
        </div>
      )}
      <div className="flex gap-2 relative z-10 mt-auto">
        <button className="btn btn-sm" aria-pressed={!!o.saved} onClick={() => void toggleSaved(o.id)}><Icon name="Bookmark" size={15} fill={o.saved ? "currentColor" : "none"} />{o.saved ? "Saved" : "Save"}</button>
        <button className="btn btn-sm" disabled={!!tracked} onClick={() => void trackOpp(o.id, "Shortlisted")}><Icon name="KanbanSquare" size={15} />{tracked ? tracked.stage : "Track"}</button>
        <button className="btn btn-sm btn-icon ml-auto" aria-label={`Ask Miso about ${o.title}`} onClick={() => { miso.setSelectedOppId(o.id); miso.ask("explain this job simply"); }}><Icon name="Cat" size={16} /></button>
      </div>
    </article>
  );
});

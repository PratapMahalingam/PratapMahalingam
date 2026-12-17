import type { Application, Opportunity, Reminder, Stage } from "./types";
import { STAGES } from "./types";
import { reached, SUBMITTED_STAGES } from "./apps";
import { daysUntil } from "./geo";
import { INDUSTRIES } from "./industries";

/** Every number on the dashboard is derived here from stored records — nothing is hard-coded. */
export function pipelineCounts(apps: Application[]): { stage: Stage; count: number }[] {
  return STAGES.map((stage) => ({ stage, count: apps.filter((a) => a.stage === stage).length }));
}

export function conversion(apps: Application[]) {
  const applied = apps.filter((a) => reached(a, "Applied")).length;
  const steps = (["Assessment", "Interview", "Final interview", "Offer"] as Stage[]).map((s) => ({ stage: s, count: apps.filter((a) => reached(a, s)).length }));
  return { applied, steps: [{ stage: "Applied" as Stage, count: applied }, ...steps].map((x, i, arr) => ({ ...x, pctOfPrev: i === 0 || arr[i - 1].count === 0 ? null : Math.round((x.count / arr[i - 1].count) * 100) })) };
}

export function countBy<T>(items: T[], key: (t: T) => string | undefined, unknown = "Unknown") {
  const m = new Map<string, number>();
  for (const i of items) { const k = key(i) || unknown; m.set(k, (m.get(k) ?? 0) + 1); }
  return [...m.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
}

export function byCountry(opps: Opportunity[]) { return countBy(opps, (o) => o.country ?? (o.remote === "yes" ? "Remote (no country)" : undefined)); }
export function byIndustry(opps: Opportunity[]) { return countBy(opps, (o) => o.industry); }
export function nextGenCounts(opps: Opportunity[]) { return INDUSTRIES.map((i) => ({ slug: i.slug, name: i.label, value: opps.filter((o) => o.industries.includes(i.slug)).length })).filter((x) => x.value > 0).sort((a, b) => b.value - a.value); }

export function sponsorshipBreakdown(opps: Opportunity[]) {
  const m: Record<string, number> = { confirmed: 0, conditional: 0, unavailable: 0, unverified: 0 };
  for (const o of opps) m[o.sponsorship.status] = (m[o.sponsorship.status] ?? 0) + 1;
  return [
    { name: "Confirmed", key: "confirmed", value: m.confirmed },
    { name: "Conditional", key: "conditional", value: m.conditional },
    { name: "Not offered", key: "unavailable", value: m.unavailable },
    { name: "Not stated", key: "unverified", value: m.unverified },
  ];
}

export function weeklyActivity(apps: Application[], weeks = 8, now = new Date()) {
  const startOfWeek = (d: Date) => { const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); const dow = (x.getUTCDay() + 6) % 7; x.setUTCDate(x.getUTCDate() - dow); return x; };
  const cur = startOfWeek(now);
  const out = Array.from({ length: weeks }, (_, i) => { const d = new Date(cur); d.setUTCDate(d.getUTCDate() - 7 * (weeks - 1 - i)); return { start: d.toISOString().slice(0, 10), label: d.toISOString().slice(5, 10), applied: 0, moved: 0 }; });
  for (const a of apps) for (const h of a.history) {
    const w = startOfWeek(new Date(h.at)).toISOString().slice(0, 10);
    const slot = out.find((o) => o.start === w);
    if (!slot) continue;
    if (h.to === "Applied") slot.applied++;
    if (h.from) slot.moved++;
  }
  return out;
}

export interface DeadlineItem { kind: "opportunity" | "reminder" | "followup" | "interview"; id: string; title: string; subtitle?: string; at: string; days: number }
export function upcomingDeadlines(opps: Opportunity[], apps: Application[], reminders: Reminder[], now = new Date(), horizonDays = 60): DeadlineItem[] {
  const out: DeadlineItem[] = [];
  const watched = new Set(apps.filter((a) => a.oppId && !["Rejected", "Withdrawn", "Archived", "Offer"].includes(a.stage)).map((a) => a.oppId));
  const appliedOpp = new Set(apps.filter((a) => a.oppId && SUBMITTED_STAGES.includes(a.stage)).map((a) => a.oppId));
  for (const o of opps) if (o.deadline && o.deadlineStatus === "confirmed" && !appliedOpp.has(o.id) && (o.saved || watched.has(o.id) || o.tracked)) {
    const d = daysUntil(o.deadline, now); if (d >= 0 && d <= horizonDays) out.push({ kind: "opportunity", id: o.id, title: o.title, subtitle: o.company, at: o.deadline, days: d });
  }
  for (const r of reminders) if (!r.done) { const d = daysUntil(r.at, now); if (d >= -7 && d <= horizonDays) out.push({ kind: "reminder", id: r.id, title: r.text, at: r.at, days: d }); }
  for (const a of apps) {
    if (a.followUpAt && !["Rejected", "Withdrawn", "Archived"].includes(a.stage)) { const d = daysUntil(a.followUpAt, now); if (d >= -7 && d <= horizonDays) out.push({ kind: "followup", id: a.id, title: `Follow up: ${a.title}`, subtitle: a.company, at: a.followUpAt, days: d }); }
    if (a.interviewAt) { const d = daysUntil(a.interviewAt, now); if (d >= 0 && d <= horizonDays) out.push({ kind: "interview", id: a.id, title: `Interview: ${a.title}`, subtitle: a.company, at: a.interviewAt, days: d }); }
  }
  return out.sort((a, b) => a.days - b.days);
}


/** Aggregate missing-skill counts across considered opportunities. */
export function aggregateGaps(items: { id: string; missing: string[] }[]) {
  const m = new Map<string, string[]>();
  for (const it of items) for (const s of it.missing) m.set(s, [...(m.get(s) ?? []), it.id]);
  return [...m.entries()].map(([name, ids]) => ({ name, value: ids.length, ids })).sort((a, b) => b.value - a.value).slice(0, 10);
}

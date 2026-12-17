import type { Application, MatchResult, Opportunity, Reminder, Settings } from "./types";
import { rankKey } from "./match";
import { upcomingDeadlines } from "./stats";
import { formatDeadline } from "./geo";
import { INDUSTRIES } from "./industries";
import { SUBMITTED_STAGES } from "./apps";

export type Mood = "idle" | "happy" | "excited" | "curious" | "concerned" | "celebrating" | "thinking" | "searching" | "waving";
export type Effect =
  | { type: "navigate"; href: string }
  | { type: "stop" }
  | { type: "rate"; value: number }
  | { type: "tanglish"; value: boolean }
  | { type: "save"; id: string }
  | { type: "applied"; id: string }
  | { type: "look"; id: string };

export interface BrainCtx {
  opps: Opportunity[]; apps: Application[]; reminders: Reminder[]; matches: Map<string, MatchResult>; settings: Settings;
  selectedOppId?: string; now?: Date;
}
export interface Reply { text: string; mood: Mood; effects: Effect[]; oppIds?: string[]; suggestions?: string[] }

const pick = <T,>(arr: T[], seed: number) => arr[Math.abs(seed) % arr.length];
const daySeed = (d: Date) => d.getFullYear() * 400 + d.getMonth() * 31 + d.getDate();

export function greeting(now = new Date(), tanglish = false): string {
  const h = now.getHours();
  const part = h < 5 ? "night" : h < 12 ? "morning" : h < 17 ? "afternoon" : h < 21 ? "evening" : "night";
  if (tanglish) return pick({ morning: ["Vanakkam, Pratap! Good morning.", "Good morning Pratap, ready for today?"], afternoon: ["Good afternoon, Pratap!", "Hey Pratap, afternoon check-in."], evening: ["Good evening, Pratap.", "Evening Pratap, let's wrap up nicely."], night: ["Still up, Pratap? Let's keep it short.", "Late night, Pratap. Quick look, then rest."] }[part], daySeed(now));
  return pick({ morning: ["Good morning, Pratap.", "Morning, Pratap. Coffee ready?", "Hey Pratap, good morning."], afternoon: ["Good afternoon, Pratap.", "Hey Pratap, afternoon check-in.", "Afternoon, Pratap."], evening: ["Good evening, Pratap.", "Evening, Pratap. Let's see where we are.", "Hey Pratap, winding down?"], night: ["Still up, Pratap? Let's keep it quick.", "Late one, Pratap. A short look, then rest.", "Hi Pratap. Quiet hour, good time to plan."] }[part], daySeed(now));
}

export function ranked(ctx: BrainCtx, filter: (o: Opportunity) => boolean = () => true) {
  const applied = new Set(ctx.apps.filter((a) => SUBMITTED_STAGES.includes(a.stage)).map((a) => a.oppId));
  return ctx.opps
    .filter((o) => !o.archived && o.status !== "closed" && (o.origin !== "tracked" || o.tracked?.verification === "verified-open") && !applied.has(o.id) && filter(o))
    .map((o) => ({ o, m: ctx.matches.get(o.id)! }))
    .filter((x) => x.m && x.m.eligibility !== "ineligible" && x.m.classification !== "Closed")
    .sort((a, b) => rankKey(b.m) - rankKey(a.m));
}

const short = (o: Opportunity) => `${o.title} at ${o.company}${o.country ? " in " + (o.city ?? o.country) : o.remote === "yes" ? " (remote)" : ""}`;

export function briefing(ctx: BrainCtx): { text: string; mood: Mood } {
  const now = ctx.now ?? new Date();
  const g = greeting(now, ctx.settings.tanglish);
  const parts: string[] = [];
  const dl = upcomingDeadlines(ctx.opps, ctx.apps, ctx.reminders, now, 21).filter((d) => d.kind === "opportunity" || d.kind === "interview");
  const top = ranked(ctx)[0];
  const interviews = ctx.apps.filter((a) => a.interviewAt && new Date(a.interviewAt) >= now && !["Rejected", "Withdrawn", "Archived"].includes(a.stage));
  if (interviews.length) parts.push(`You've got an interview coming up for ${interviews[0].title}. Want to practise a few questions?`);
  if (dl[0]) parts.push(dl[0].days <= 0 ? `${dl[0].title} closes today.` : `${dl[0].title} closes in ${dl[0].days} day${dl[0].days > 1 ? "s" : ""}.`);
  if (top) parts.push(`Worth a look today: ${short(top.o)}. ${top.m.eligibility === "uncertain" ? "Sponsorship isn't confirmed yet, so I'd check that first." : "It looks like a decent fit."}`);
  const since = ctx.settings.prevVisit;
  const fresh = since ? ctx.opps.filter((o) => o.origin === "live" && o.firstSeen > since && o.status !== "closed").length : 0;
  if (fresh) parts.push(`${fresh} new role${fresh > 1 ? "s" : ""} since you were last here.`);
  if (!parts.length) parts.push(ctx.opps.some((o) => o.origin === "live") ? "Nothing urgent today. I'd use the quiet to polish a CV." : "I haven't pulled any live roles yet. Hit refresh and I'll look around.");
  return { text: `${g} ${parts.join(" ")}`, mood: interviews.length || dl[0] ? "curious" : top ? "happy" : "idle" };
}

function target(ctx: BrainCtx): Opportunity | undefined { return ctx.opps.find((o) => o.id === ctx.selectedOppId); }

export function explainSimply(o: Opportunity, m: MatchResult): string {
  const bits: string[] = [`${o.title} at ${o.company}${o.city || o.country ? `, ${o.city ?? o.country}` : ""}.`];
  const lvl = o.requirements.seniority;
  bits.push(lvl === "graduate" || lvl === "junior" || lvl === "intern" ? "It's an early-career role." : lvl === "senior" || lvl === "lead" ? "It's a senior role." : "It doesn't say the level clearly.");
  if (o.requirements.minYears !== undefined) bits.push(`It asks for ${o.requirements.minYears} or more years.`);
  bits.push(o.sponsorship.status === "confirmed" ? "They say they offer visa sponsorship." : o.sponsorship.status === "unavailable" ? "They say they won't sponsor a visa." : o.sponsorship.status === "conditional" ? "Sponsorship is mentioned, but only conditionally." : "They don't mention visa sponsorship, so I can't promise it.");
  if (o.salary.status === "confirmed") bits.push(`The posting states pay of ${o.salary.min?.toLocaleString()}${o.salary.max && o.salary.max !== o.salary.min ? " to " + o.salary.max.toLocaleString() : ""} ${o.salary.currency ?? ""} per ${o.salary.period ?? "period"}.`);
  bits.push(`Overall I'd call it: ${m.classification.toLowerCase()}.`);
  return bits.join(" ");
}

export function respond(input: string, ctx: BrainCtx): Reply {
  const t = input.toLowerCase().trim();
  const now = ctx.now ?? new Date();
  const seed = daySeed(now) + t.length;
  const sel = target(ctx);

  if (/\b(stop|be quiet|quiet|silence|shut up|enough|hush)\b/.test(t) && !/stop (?:words|jobs)/.test(t)) return { text: "Okay, I'll stop.", mood: "idle", effects: [{ type: "stop" }] };
  if (/\b(slow(?:er)?|more slowly|too fast|slow down)\b/.test(t)) { const v = Math.max(0.6, +(ctx.settings.rate - 0.1).toFixed(2)); return { text: "Sure, slowing down a little.", mood: "happy", effects: [{ type: "rate", value: v }] }; }
  if (/\b(faster|speed up|more quickly|too slow)\b/.test(t)) { const v = Math.min(1.3, +(ctx.settings.rate + 0.1).toFixed(2)); return { text: "Got it, picking up the pace.", mood: "happy", effects: [{ type: "rate", value: v }] }; }
  if (/\btanglish\b/.test(t)) { const off = /\b(off|stop|no|english)\b/.test(t); return { text: off ? "Back to plain English." : "Seri, Tanglish mode on. Naan ready!", mood: "excited", effects: [{ type: "tanglish", value: !off }] }; }
  if (/^(hi|hello|hey|yo|good (morning|afternoon|evening))\b/.test(t)) { const b = briefing(ctx); return { text: b.text, mood: "waving", effects: [] }; }
  if (/\b(thanks|thank you|cheers)\b/.test(t)) return { text: pick(["Anytime, Pratap.", "Happy to help.", "That's what I'm here for."], seed), mood: "happy", effects: [] };
  if (/how are you|how('?s| is) it going/.test(t)) return { text: pick(["Purring along nicely. Shall we find you something good?", "Pretty good! I've been watching the feeds. Want the rundown?"], seed), mood: "happy", effects: [], suggestions: ["Show me today's best opportunities"] };

  if (/\b(save)\b.*\b(this|it|job|role)\b|\bbookmark\b/.test(t)) {
    if (!sel) return { text: "Which one? Open a role first, then ask me to save it.", mood: "curious", effects: [] };
    return { text: `Saved ${sel.title}.`, mood: "happy", effects: [{ type: "save", id: sel.id }] };
  }
  if (/mark\b.*\bas applied|i (?:have )?applied|applied (?:to|for) (?:this|it)/.test(t)) {
    if (!sel) return { text: "Open the role you applied to, and then tell me. I only mark things applied when you say so.", mood: "curious", effects: [] };
    return { text: `Done. I've marked ${sel.title} as applied. I haven't contacted anyone, that's all you.`, mood: "celebrating", effects: [{ type: "applied", id: sel.id }] };
  }
  if (/explain.*(job|role|this)|simply/.test(t)) {
    if (!sel) return { text: "Open a role and I'll explain it in plain words.", mood: "curious", effects: [] };
    return { text: explainSimply(sel, ctx.matches.get(sel.id)!), mood: "thinking", effects: [{ type: "look", id: sel.id }] };
  }
  if (/which cv|what cv|best cv|cv should i use/.test(t)) {
    const o = sel ?? ranked(ctx)[0]?.o; if (!o) return { text: "I need a role to compare against. Open one and ask again.", mood: "curious", effects: [] };
    const rc = ctx.matches.get(o.id)?.recommendedCv;
    return { text: rc ? `For ${o.title}, I'd go with ${rc.name}. ${rc.reason}` : "I couldn't decide. Upload your CVs to the vault first.", mood: "thinking", effects: [{ type: "navigate", href: "/vault" }] };
  }
  if (/am i eligible|can i apply|do i qualify|eligib/.test(t)) {
    if (!sel) return { text: "Open a role and I'll run the checks. Or try the Eligibility checker.", mood: "curious", effects: [{ type: "navigate", href: "/eligibility" }] };
    const m = ctx.matches.get(sel.id)!;
    const f = m.checks.filter((c) => c.mandatory && c.result === "fail"), u = m.checks.filter((c) => c.mandatory && c.result === "uncertain");
    const txt = f.length ? `Honestly, not right now. ${f[0].detail}` : u.length ? `Maybe. ${u[0].detail}` : "On the checks I can run, nothing blocks you. Still read the official posting.";
    return { text: txt, mood: f.length ? "concerned" : u.length ? "curious" : "happy", effects: [] };
  }
  if (/deadline|closing soon|closes/.test(t)) {
    const dl = upcomingDeadlines(ctx.opps, ctx.apps, ctx.reminders, now, 45).slice(0, 4);
    if (!dl.length) return { text: "No deadlines on your radar. Save some roles and I'll watch them.", mood: "idle", effects: [] };
    return { text: "Here's what's coming. " + dl.map((d) => `${d.title}${d.subtitle ? " at " + d.subtitle : ""}, ${d.days <= 0 ? "today" : d.days === 1 ? "tomorrow" : "in " + d.days + " days"}.`).join(" "), mood: "curious", effects: [{ type: "navigate", href: "/applications?view=calendar" }] };
  }
  if (/lower competition|less competition|less competitive|low competition/.test(t))
    return { text: "I can't measure competition, so I won't pretend. What I can do is show smaller employers and niche roles, which tend to be less visible. Want that?", mood: "curious", effects: [{ type: "navigate", href: "/discover?c=hidden" }] };
  if (/accommodation|food|meals|board|housing/.test(t)) return { text: "Looking for roles where accommodation or meals are stated in the posting.", mood: "searching", effects: [{ type: "navigate", href: "/discover?c=accommodation" }] };
  if (/hidden/.test(t)) return { text: /europe/.test(t) ? "Showing smaller European employers." : "Showing smaller employers that don't get much attention.", mood: "searching", effects: [{ type: "navigate", href: `/discover?c=hidden${/europe/.test(t) ? "&region=europe" : ""}` }] };
  if (/sponsor|visa/.test(t) && /confirmed|only|show|find/.test(t)) return { text: "Filtering to roles where the posting itself confirms visa sponsorship.", mood: "searching", effects: [{ type: "navigate", href: "/discover?c=sponsored" }] };
  if (/next.?gen|new industr|emerging/.test(t)) return { text: `Opening next-generation industries — ${INDUSTRIES.length} niches from space economics to carbon markets.`, mood: "excited", effects: [{ type: "navigate", href: "/discover?c=nextgen" }] };
  if (/interview|practi[sc]e|prepare/.test(t)) return { text: "Let's practise. I'll pick questions based on your projects.", mood: "excited", effects: [{ type: "navigate", href: sel ? `/interview?opp=${encodeURIComponent(sel.id)}` : "/interview" }] };
  if (/fifo|offshore|rotation|roster/.test(t)) return { text: "Opening the rotational work explorer.", mood: "searching", effects: [{ type: "navigate", href: "/discover?c=fifo" }] };
  if (/scholarship|erasmus|funded/.test(t)) return { text: "Opening fully funded programmes. The EMLE deadline for non-European applicants is 31 December, so don't sleep on that one.", mood: "curious", effects: [{ type: "navigate", href: "/discover?c=scholarship" }] };
  if (/best|top|recommend|apply for today|what should i apply|today/.test(t)) {
    const top = ranked(ctx).slice(0, 3);
    if (!top.length) return { text: "I don't have live roles to rank yet. Tap refresh on Home and I'll fetch the feeds.", mood: "concerned", effects: [], suggestions: [] };
    const lead = top[0];
    const txt = `${pick(["Here's my shortlist.", "Okay, three worth your time.", "I looked carefully. Start here."], seed)} ${top.map((x, i) => `${i + 1}. ${short(x.o)}, ${x.m.classification.toLowerCase()}`).join(". ")}. ${lead.m.eligibility === "uncertain" ? "Fair warning: visa sponsorship isn't stated for these, so ask early." : ""}`;
    return { text: txt, mood: "excited", effects: [{ type: "navigate", href: "/discover?c=recommended" }, { type: "look", id: lead.o.id }], oppIds: top.map((x) => x.o.id) };
  }
  const q = /^(?:find|search|show|look for)\s+(?:me\s+)?(.+?)(?:\s+jobs?|\s+roles?)?$/.exec(t);
  if (q) return { text: `Searching for “${q[1]}”.`, mood: "searching", effects: [{ type: "navigate", href: `/discover?q=${encodeURIComponent(q[1])}` }] };
  return { text: "I'm not sure I got that. I can rank roles, read deadlines, explain a job, pick a CV, or open a section. Try one of those.", mood: "curious", effects: [], suggestions: ["Show me today's best opportunities", "Read my upcoming deadlines", "Find jobs with accommodation and food"] };
}

export function fitSpeech(o: Opportunity, m: MatchResult): string {
  const lead = m.classification === "Excellent match" ? "This one's a real fit." : m.classification === "Strong match" ? "Pretty good fit, actually." : m.classification === "Eligibility uncertain" ? "I like it, but I can't confirm you're eligible yet." : m.classification === "Currently ineligible" ? "Let's skip this one for now." : m.classification === "Closed" ? "This one has closed." : "It's a bit of a stretch.";
  const why = m.eligibility === "ineligible" ? m.checks.find((c) => c.result === "fail" && c.mandatory)?.detail ?? "" : m.reasonsFor[0] ?? "";
  return `${lead} ${why} ${m.reasonsAgainst[0] ? "Watch out: " + m.reasonsAgainst[0] : ""}`.trim();
}
export { formatDeadline };

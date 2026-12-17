"use client";
import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useStore } from "@/lib/store";
import { useMiso } from "@/components/MisoProvider";
import { PROFILE } from "@/lib/profile";
import { Icon } from "@/components/icons";
import { PageTitle, Skeleton } from "@/components/ui";

const GENERAL = ["Walk me through your background in two minutes.", "Why this role and this company?", "Why are you willing to relocate, and what do you need to make it work?", "Tell me about a time you found an error in data. What did you do?", "How do you explain a technical result to someone who isn't technical?", "Describe a deadline you nearly missed.", "What would you do in your first 30 days?"];
function Inner() {
  const q = useSearchParams(); const s = useStore(); const m = useMiso();
  const o = s.oppById(q.get("opp") ?? undefined); const mr = o ? s.matches.get(o.id) : undefined;
  const qs = useMemo(() => [
    ...(o ? [`What interests you about ${o.title} at ${o.company}?`] : []),
    ...(mr?.missing.slice(0, 2).map((k) => `The posting mentions ${k}. How would you get up to speed quickly?`) ?? []),
    ...PROFILE.projects.map((p) => `Tell me about ${p.name}: the problem, your approach, and what you'd improve.`),
    ...GENERAL,
    ...(o?.requirements.seniority === "senior" ? [] : ["This is an early-career role. How do you handle feedback?"]),
    ...(PROFILE.needsSponsorship ? ["Do you require visa sponsorship? (Answer honestly and plainly.)"] : []),
  ], [o, mr]);
  const [i, setI] = useState(0); const [ans, setAns] = useState("");
  return (
    <div className="grid gap-5">
      <PageTitle eyebrow="Section 22" title="Interview preparation" sub={o ? `Practising for ${o.title} at ${o.company}` : "Questions drawn from your listed projects and the role you pick."} />
      <section className="glass p-5 grid gap-3">
        <div className="muted text-[12.5px]">Question {i + 1} of {qs.length}</div>
        <p className="serif text-[24px] leading-snug">{qs[i]}</p>
        <div className="flex flex-wrap gap-2"><button className="btn" onClick={() => m.say(qs[i], "curious")}><Icon name="Volume2" size={16} />Hear it</button><button className="btn" disabled={i === 0} onClick={() => { setI(i - 1); setAns(""); }}>Previous</button><button className="btn btn-primary" disabled={i >= qs.length - 1} onClick={() => { setI(i + 1); setAns(""); }}>Next</button></div>
        <label className="lbl" htmlFor="ia">Draft your answer (stays on this device)</label>
        <textarea id="ia" className="field" value={ans} onChange={(e) => setAns(e.target.value)} placeholder="Situation → what you did → result you can evidence." />
        <p className="muted text-[12.5px]">Use only what you actually did. If you can't back a claim with a project, a file or a person who can confirm it, leave it out.</p>
      </section>
    </div>
  );
}
export default function Page() { return <Suspense fallback={<Skeleton h={300} />}><Inner /></Suspense>; }

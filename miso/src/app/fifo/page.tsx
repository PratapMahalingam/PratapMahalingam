"use client";
import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { fifoEarnings, rotationDays } from "@/lib/fifo";
import { PageTitle, Segmented, Skeleton } from "@/components/ui";
import { useStore } from "@/lib/store";
import Link from "next/link";
import { placeText } from "@/lib/format";

const n = (v: string) => (v === "" || isNaN(+v) ? 0 : +v);
function Inner() {
  const q = useSearchParams(); const s = useStore();
  const [on, setOn] = useState(q.get("on") ?? "28"); const [off, setOff] = useState(q.get("off") ?? "28");
  const [rate, setRate] = useState(""); const [offRate, setOffRate] = useState(""); const [cur, setCur] = useState("USD");
  const [flights, setFlights] = useState<"unknown" | "yes" | "no">("unknown"); const [fcost, setFcost] = useState(""); const [tax, setTax] = useState("");
  const [start, setStart] = useState(() => new Date().toISOString().slice(0, 10));
  const r = useMemo(() => fifoEarnings({ onDays: n(on), offDays: n(off), dayRate: n(rate), offDayRate: n(offRate), employerPaysFlights: flights === "unknown" ? "unknown" : flights === "yes", flightCostPerCycle: n(fcost), taxPct: n(tax) }), [on, off, rate, offRate, flights, fcost, tax]);
  const days = useMemo(() => rotationDays(new Date(start + "T00:00:00"), Math.floor(n(on)), Math.floor(n(off)), 84), [start, on, off]);
  const fifoOpps = s.opps.filter((o) => o.rotation && !o.archived).slice(0, 8);
  const fmt = (x: number) => new Intl.NumberFormat("en", { style: "currency", currency: cur, maximumFractionDigits: 0 }).format(x);
  return (
    <div className="grid gap-5">
      <PageTitle eyebrow="FIFO & offshore" title="Rotation and earnings" sub="Works from numbers you enter. It never assumes off-days are paid, flights are covered, or tax is zero in real life." />
      <section className="glass p-5 grid gap-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div><label className="lbl" htmlFor="on">Days on</label><input id="on" className="field" inputMode="numeric" value={on} onChange={(e) => setOn(e.target.value)} /></div>
          <div><label className="lbl" htmlFor="off">Days off</label><input id="off" className="field" inputMode="numeric" value={off} onChange={(e) => setOff(e.target.value)} /></div>
          <div><label className="lbl" htmlFor="rate">Pay per day worked</label><input id="rate" className="field" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="from the offer" /></div>
          <div><label className="lbl" htmlFor="cur">Currency</label><select id="cur" className="field" value={cur} onChange={(e) => setCur(e.target.value)}>{["USD", "AED", "EUR", "GBP", "SGD", "AUD", "CAD", "INR"].map((c) => <option key={c}>{c}</option>)}</select></div>
          <div><label className="lbl" htmlFor="or">Pay per off day (if any)</label><input id="or" className="field" inputMode="decimal" value={offRate} onChange={(e) => setOffRate(e.target.value)} placeholder="0 = unpaid" /></div>
          <div><label className="lbl" htmlFor="tx">Your tax estimate %</label><input id="tx" className="field" inputMode="decimal" value={tax} onChange={(e) => setTax(e.target.value)} placeholder="0" /></div>
          <div className="col-span-2"><div className="lbl">Who pays flights?</div><Segmented label="Flights" value={flights} onChange={setFlights} options={[{ v: "unknown", label: "Not stated" }, { v: "yes", label: "Employer" }, { v: "no", label: "Me" }]} /></div>
          {flights === "no" && <div><label className="lbl" htmlFor="fc">Flight cost per rotation</label><input id="fc" className="field" inputMode="decimal" value={fcost} onChange={(e) => setFcost(e.target.value)} /></div>}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3" aria-live="polite">
          {[["Rotations / year", r.cyclesPerYear.toString()], ["Worked days / year", r.workedDaysPerYear.toString()], ["Gross / year", fmt(r.grossPerYear)], ["Net / month", fmt(r.netPerMonth)]].map(([k, v]) => <div key={k} className="glass p-3"><div className="muted text-[12px]">{k}</div><div className="serif text-[24px]">{v}</div></div>)}
        </div>
        <ul className="muted text-[12.5px] grid gap-1 list-disc pl-5">{r.notes.map((x) => <li key={x}>{x}</li>)}<li>This is arithmetic on your inputs, not an offer or a tax calculation.</li></ul>
      </section>
      <section className="glass p-5">
        <div className="flex items-end justify-between gap-3 flex-wrap mb-3"><h2 className="text-[18px] font-bold">Rotation calendar (12 weeks)</h2><div><label className="lbl" htmlFor="sd">First day on site</label><input id="sd" type="date" className="field" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} /></div></div>
        <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] muted mb-1">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <span key={d}>{d}</span>)}</div>
        <div className="grid grid-cols-7 gap-1.5" role="grid" aria-label="Rotation calendar">
          {days.length > 0 && Array.from({ length: (days[0].date.getDay() + 6) % 7 }).map((_, i) => <span key={"p" + i} />)}
          {days.map((d, i) => <span key={i} role="gridcell" className="rounded-lg py-1.5 text-[12px] font-semibold" title={`${d.date.toDateString()} · ${d.on ? "on site" : "off"}`} style={{ background: d.on ? "color-mix(in oklab, var(--cyan) 30%, transparent)" : "color-mix(in oklab, var(--mint) 12%, transparent)", border: "1px solid var(--glass-line)" }}>{d.date.getDate()}</span>)}
        </div>
        <p className="muted text-[12px] mt-3"><span style={{ color: "var(--cyan)" }}>■</span> on site · <span style={{ color: "var(--mint)" }}>■</span> off</p>
      </section>
      {fifoOpps.length > 0 && <section className="glass p-5"><h2 className="text-[18px] font-bold mb-2">Stored roles with a stated rotation</h2><ul className="grid gap-2">{fifoOpps.map((o) => <li key={o.id} className="text-[14px]"><Link className="underline" href={`/job?id=${encodeURIComponent(o.id)}`}>{o.title}</Link> <span className="muted">· {o.company} · {placeText(o)} · {o.rotation?.label}</span></li>)}</ul></section>}
    </div>
  );
}
export default function Page() { return <Suspense fallback={<Skeleton h={300} />}><Inner /></Suspense>; }

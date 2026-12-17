/** FIFO / offshore rotation maths. Pure functions so they can be unit-tested.
 *  Off-days are NEVER assumed to be paid: `offDayPay` defaults to 0 and must be entered by the user. */
export interface FifoInput {
  onDays: number; offDays: number;
  dayRate: number;            // pay per worked day, in the user's currency
  offDayRate?: number;        // pay per off day; 0 / undefined = unpaid
  flightCostPerCycle?: number; // only deducted if the user says the employer does NOT pay
  employerPaysFlights?: boolean | "unknown";
  taxPct?: number;            // user-entered estimate; 0 if unknown
  travelDaysPerCycle?: number; // unpaid travel days at each end, counted inside off-days
}
export interface FifoResult {
  cycleDays: number; cyclesPerYear: number; workedDaysPerYear: number; offDaysPerYear: number;
  grossPerCycle: number; grossPerYear: number; flightsPerYear: number; taxPerYear: number; netPerYear: number; netPerMonth: number;
  effectiveDailyRate: number; notes: string[];
}
const r2 = (n: number) => Math.round(n * 100) / 100;
export function fifoEarnings(i: FifoInput): FifoResult {
  const on = Math.max(0, Math.floor(i.onDays)), off = Math.max(0, Math.floor(i.offDays));
  const cycleDays = on + off;
  const notes: string[] = [];
  if (cycleDays === 0) return { cycleDays: 0, cyclesPerYear: 0, workedDaysPerYear: 0, offDaysPerYear: 0, grossPerCycle: 0, grossPerYear: 0, flightsPerYear: 0, taxPerYear: 0, netPerYear: 0, netPerMonth: 0, effectiveDailyRate: 0, notes: ["Enter the days on and off."] };
  const cyclesPerYear = 365 / cycleDays;
  const offRate = Math.max(0, i.offDayRate ?? 0);
  if (!offRate) notes.push("Off-days are treated as unpaid, because nothing says they are paid.");
  const grossPerCycle = on * Math.max(0, i.dayRate) + off * offRate;
  const grossPerYear = grossPerCycle * cyclesPerYear;
  let flights = 0;
  if (i.employerPaysFlights === "unknown" || i.employerPaysFlights === undefined) notes.push("Flights are not assumed to be covered; no flight cost is deducted until you say who pays.");
  else if (!i.employerPaysFlights) flights = Math.max(0, i.flightCostPerCycle ?? 0) * cyclesPerYear;
  const tax = (Math.max(0, Math.min(60, i.taxPct ?? 0)) / 100) * grossPerYear;
  if (!i.taxPct) notes.push("No tax is deducted. Enter your own estimate; tax depends on the country and your residence status.");
  const net = grossPerYear - flights - tax;
  return { cycleDays, cyclesPerYear: r2(cyclesPerYear), workedDaysPerYear: r2(on * cyclesPerYear), offDaysPerYear: r2(off * cyclesPerYear), grossPerCycle: r2(grossPerCycle), grossPerYear: r2(grossPerYear), flightsPerYear: r2(flights), taxPerYear: r2(tax), netPerYear: r2(net), netPerMonth: r2(net / 12), effectiveDailyRate: r2(net / 365), notes };
}
/** Day-by-day rotation from a start date (the first day of an "on" block). */
export function rotationDays(start: Date, on: number, off: number, count: number): { date: Date; on: boolean }[] {
  const cyc = on + off; if (cyc <= 0) return [];
  return Array.from({ length: count }, (_, k) => { const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + k); return { date: d, on: k % cyc < on }; });
}

import { get } from "../api";
export const dynamic = "force-dynamic";
export default async function Costs() {
  const { data: c, error } = await get<any>("/api/costs");
  const usd = (v: number | null | undefined) => v == null ? "not configured" : `$${v.toFixed(4)}`;
  return (<><h1>Cost Dashboard</h1>{error && <div className="card bad" role="alert">{error}</div>}
    {c && <><div className="grid">
      <div className="card stat"><b>{c.ai.calls}</b><span className="mut">AI calls (provider: {c.ai.provider})</span></div>
      <div className="card stat"><b>{c.ai.tokens_total}</b><span className="mut">tokens, estimated</span></div>
      <div className="card stat"><b>{c.ai.prices_configured ? usd(c.ai.usd_today) : "n/a"}</b><span className="mut">USD today (needs prices set)</span></div>
      <div className="card stat"><b>{c.browser.application_runs_recorded}</b><span className="mut">application outcomes recorded</span></div>
      <div className="card stat"><b>{c.storage.database_bytes ?? "n/a"}</b><span className="mut">database bytes</span></div>
      <div className="card stat"><b>{usd(c.infrastructure.monthly_usd)}</b><span className="mut">infrastructure / month</span></div></div>
      <p className="mut">{c.ai.note}. {c.infrastructure.note}</p>{c.ai.calls_without_price > 0 && <p className="warn">{c.ai.calls_without_price} calls have no price and are excluded from USD totals.</p>}</>}</>);
}

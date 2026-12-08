import { get } from "./api";
export const dynamic = "force-dynamic";
export default async function Overview() {
  const { data: o, error } = await get<any>("/api/overview");
  if (error || !o) return <div className="card bad" role="alert">{error}</div>;
  const stats: [string, number][] = [["Verified employer boards", o.companies_verified], ["Open vacancies stored", o.jobs], ["Eligible matches", o.eligible_matches], ["Applications", o.applications]];
  return (<><h1>Overview</h1>
    {o.emergency_stop && <div className="card bad" role="alert">Emergency stop is ACTIVE. No submissions can proceed.</div>}
    {!o.cv_imported && <div className="card warn">No CV imported. Candidate evidence is user-stated and unverified; résumé tailoring is disabled.</div>}
    <div className="grid">{stats.map(([l, v]) => <div className="card stat" key={l}><b>{v}</b><span className="mut">{l}</span></div>)}</div>
    {o.eligible_matches === 0 && <p className="mut">No job currently passes every hard gate (visa evidence, early-career signal, freshness, country). See “All scanned jobs” to inspect why.</p>}
  </>);
}

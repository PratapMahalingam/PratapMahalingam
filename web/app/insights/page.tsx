import { get } from "../api";
export const dynamic = "force-dynamic";
export default async function Insights() {
  const { data: d, error } = await get<any>("/api/insights");
  const f = d?.funnel, k = d?.skills;
  return (<><h1>Insights</h1>{error && <div className="card bad" role="alert">{error}</div>}
    {f && <><h2>Application funnel</h2><div className="grid">
      <div className="card stat"><b>{f.submitted_total}</b><span className="mut">submitted</span></div>
      <div className="card stat"><b>{f.responses}</b><span className="mut">responses</span></div>
      <div className="card stat"><b>{f.response_rate == null ? "n/a" : `${(f.response_rate * 100).toFixed(0)}%`}</b><span className="mut">response rate</span></div>
      <div className="card stat"><b>{f.median_days_to_response ?? "n/a"}</b><span className="mut">median days to response</span></div></div>
      <p className="mut">{f.note}</p>
      {f.stale_open_applications.length > 0 && <div className="card warn"><b>Posting no longer live</b><ul>{f.stale_open_applications.map((a: any) => <li key={a.application_id}>{a.company}: {a.title}</li>)}</ul></div>}</>}
    {k && <><h2>Skill gaps across {k.eligible_jobs} eligible jobs</h2>
      {!k.profile_confirmed && <p className="warn">Confirm your CV profile for accurate coverage.</p>}
      <table><thead><tr><th>Skill</th><th>Jobs</th><th>Share</th><th>In your CV</th></tr></thead>
        <tbody>{[...k.gaps, ...k.covered].map((r: any) => <tr key={r.skill}><td>{r.skill}</td><td>{r.jobs}</td><td>{(r.share * 100).toFixed(0)}%</td><td>{r.in_profile ? "yes" : "no"}</td></tr>)}</tbody></table>
      <p className="mut">{k.note}</p></>}</>);
}

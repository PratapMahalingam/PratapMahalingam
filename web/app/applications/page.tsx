import { get } from "../api";
export const dynamic = "force-dynamic";
const COLS = ["shortlisted","awaiting_review","applying","submitted","submission_uncertain","interviewing","rejected"];
export default async function Apps() {
  const { data, error } = await get<any[]>("/api/applications");
  return (<><h1>Application Tracker</h1>{error && <div className="card bad" role="alert">{error}</div>}
    {data?.length === 0 && <div className="card mut">No applications yet. Nothing has been submitted.</div>}
    {data && data.length > 0 && <div className="grid">{COLS.map(c => <section key={c}><h3 className="mut">{c.replace("_"," ")}</h3>
      {data.filter(a => a.state === c).map(a => <div className="card" key={a.id}><b>{a.title}</b><div className="mut">{a.company}</div></div>)}</section>)}</div>}</>);
}

import { get } from "../api";
export const dynamic = "force-dynamic";
export default async function Companies() {
  const { data, error } = await get<any[]>("/api/companies");
  return (<><h1>Company Explorer</h1>{error && <div className="card bad" role="alert">{error}</div>}
    {data && <table><thead><tr><th>Company</th><th>ATS</th><th>Vacancies</th><th>Last successful scan</th><th>Status</th></tr></thead><tbody>
      {data.map(c => <tr key={c.id}><td>{c.name}</td><td>{c.ats}</td><td>{c.active_vacancies}</td><td>{c.last_successful_scan?.slice(0, 16) ?? "never"}</td><td className={c.healthy ? "ok" : "bad"}>{c.verified ? "verified" : "unverified"}</td></tr>)}
    </tbody></table>}</>);
}

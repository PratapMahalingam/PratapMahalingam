import { get } from "../api";
import Tailor from "../components/tailor";
export const dynamic = "force-dynamic";
export default async function Jobs({ searchParams }: { searchParams: Promise<{ all?: string; q?: string }> }) {
  const sp = await searchParams; const all = !!sp.all;
  const { data, error } = await get<any[]>(`/api/jobs?eligible=${all ? "false" : "true"}&limit=50${sp.q ? "&q=" + encodeURIComponent(sp.q) : ""}`);
  return (<><h1>{all ? "Scanned jobs that failed a gate" : "Match Feed"}</h1>
    {error && <div className="card bad" role="alert">{error}</div>}
    {data && data.length === 0 && <div className="card mut">No jobs to show.</div>}
    {data?.map(j => (<article className="card" key={j.id}>
      <h2 style={{ margin: 0, fontSize: 17 }}>{j.title}</h2>
      <div className="mut">{j.company} · {j.location ?? "n/a"} · {j.country ?? "country unknown"} · posted {j.posted_at ? j.posted_at.slice(0, 10) : "date unknown"}{j.salary ? ` · ${j.salary}` : ""}</div>
      <p><span className="tag">{j.visa?.class}</span><span className="tag">{j.visa?.relocation}</span>{j.match?.score != null && <span className="tag ok">match {j.match.score}</span>}</p>
      {j.visa?.evidence?.[0] && <blockquote>“{j.visa.evidence[0].quote}” <div className="mut" style={{fontSize:12}}>verified {String(j.visa.verified_at).slice(0,10)} · confidence {j.visa.confidence}</div></blockquote>}
      {j.match?.gate_failures?.length > 0 && <ul className="bad">{j.match.gate_failures.map((g: string) => <li key={g}>{g}</li>)}</ul>}
      <a href={j.url} target="_blank" rel="noopener noreferrer">Original employer posting ↗</a><Tailor jobId={j.id} /> <a href={`/interview?job=${j.id}`}>Interview prep</a>
    </article>))}</>);
}

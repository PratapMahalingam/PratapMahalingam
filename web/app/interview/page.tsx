import { get } from "../api";
export const dynamic = "force-dynamic";
export default async function Interview({ searchParams }: { searchParams: Promise<{ job?: string }> }) {
  const { job } = await searchParams;
  const { data: p, error } = job ? await get<any>(`/api/jobs/${encodeURIComponent(job)}/interview-prep`) : { data: null, error: "Open this page from a job: /interview?job=ID" };
  return (<><h1>Interview prep</h1>{error && <div className="card bad" role="alert">{error}</div>}
    {p && <><h2>{p.job.title} at {p.job.company}</h2><p className="mut">{p.job.location}</p>
      <h3>Where you are strong</h3>{p.strong_topics.length === 0 && <p className="mut">No overlap found in your CV evidence.</p>}
      {p.strong_topics.map((t: any) => <div className="card" key={t.topic}><b>{t.topic}</b><p className="mut">Posting: {t.posting_quote}</p><ul>{t.your_evidence.map((e: any, i: number) => <li key={i}>{e.text}</li>)}</ul></div>)}
      <h3>Be ready to be honest about</h3>{p.gap_topics.map((t: any) => <div className="card warn" key={t.topic}><b>{t.topic}</b><p className="mut">Posting: {t.posting_quote}</p><p>{t.advice}</p></div>)}
      <h3>Your stories</h3><ul>{p.story_candidates.map((e: any) => <li key={e.id}>{e.text}</li>)}</ul>
      <h3>Visa and relocation</h3><ul>{p.visa_and_relocation.notes.map((n: string, i: number) => <li key={i}>{n}</li>)}</ul>
      <h3>Questions to ask</h3><ul>{p.questions_to_ask.map((q: string, i: number) => <li key={i}>{q}</li>)}</ul><p className="mut">{p.note}</p></>}</>);
}

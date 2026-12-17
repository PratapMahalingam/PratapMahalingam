import { XMLParser } from "fast-xml-parser";
import type { RawJob } from "../enrich";
import type { Salary, SourceConfig } from "../types";
import { fetchRetry, HttpError, isPublicHttpsUrl, mapLimit, validToken } from "./http";
import { htmlToText } from "../text";

export interface AdapterResult { jobs: RawJob[]; company?: string; attempts: number; latencyMs: number }

async function getJson<T>(url: string, opts: { retries?: number } = {}): Promise<{ data: T; attempts: number; latencyMs: number }> {
  const { res, meta } = await fetchRetry(url, opts);
  if (res.status === 404) throw new HttpError(404, "Board not found (check the token)");
  if (res.status === 429) throw new HttpError(429, "Rate limited by the source");
  if (!res.ok) throw new HttpError(res.status, `Source returned HTTP ${res.status}`);
  return { data: (await res.json()) as T, ...meta };
}
const s = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

const INTERVAL: Record<string, Salary["period"]> = { "per-year-salary": "year", year: "year", yearly: "year", annual: "year", "1 year": "year", "per-month-salary": "month", month: "month", monthly: "month", "per-hour-wage": "hour", hour: "hour", hourly: "hour", "per-week-salary": "week", week: "week", day: "day" };

// ---------------- Greenhouse (documented Job Board API) ----------------
interface GhJob { id: number; title: string; updated_at?: string; first_published?: string; absolute_url: string; location?: { name?: string }; content?: string; company_name?: string; pay_input_ranges?: { min_cents: number; max_cents: number; currency_type: string; title?: string }[] }
async function greenhouse(token: string): Promise<AdapterResult> {
  const { data, attempts, latencyMs } = await getJson<{ jobs: GhJob[] }>(`https://boards-api.greenhouse.io/v1/boards/${token}/jobs?content=true&pay_transparency=true`);
  const jobs = (data.jobs ?? []).map<RawJob>((j) => {
    const pr = j.pay_input_ranges?.[0];
    return {
      externalId: String(j.id), title: s(j.title), company: s(j.company_name), locationText: s(j.location?.name), descriptionHtml: s(j.content), applyUrl: j.absolute_url,
      postedAt: j.first_published ?? j.updated_at,
      salaryHint: pr ? { min: pr.min_cents / 100, max: pr.max_cents / 100, currency: pr.currency_type, period: "year", status: "confirmed", quote: pr.title ?? "Pay range published in the Greenhouse feed" } : undefined,
    };
  });
  return { jobs, company: jobs.find((j) => j.company)?.company, attempts, latencyMs };
}

// ---------------- Lever (documented Postings API) ----------------
interface LvJob { id: string; text: string; categories?: { location?: string; commitment?: string; team?: string; allLocations?: string[] }; description?: string; descriptionPlain?: string; lists?: { text: string; content: string }[]; additional?: string; hostedUrl?: string; applyUrl?: string; createdAt?: number; workplaceType?: string; salaryRange?: { min: number; max: number; currency: string; interval: string } }
async function lever(token: string): Promise<AdapterResult> {
  const { data, attempts, latencyMs } = await getJson<LvJob[]>(`https://api.lever.co/v0/postings/${token}?mode=json`);
  const jobs = (Array.isArray(data) ? data : []).map<RawJob>((j) => ({
    externalId: j.id, title: s(j.text), company: "", locationText: [j.categories?.location, ...(j.categories?.allLocations ?? [])].filter(Boolean).join(" | "),
    descriptionHtml: [j.description, ...(j.lists ?? []).map((l) => `<h3>${l.text}</h3>${l.content}`), j.additional].filter(Boolean).join("\n"),
    applyUrl: j.hostedUrl ?? j.applyUrl, postedAt: j.createdAt ? new Date(j.createdAt).toISOString() : undefined, employmentType: j.categories?.commitment,
    remoteHint: j.workplaceType === "remote",
    salaryHint: j.salaryRange ? { min: j.salaryRange.min, max: j.salaryRange.max, currency: j.salaryRange.currency, period: INTERVAL[(j.salaryRange.interval ?? "").toLowerCase()] ?? "year", status: "confirmed", quote: "Salary range published in the Lever feed" } : undefined,
  }));
  return { jobs, attempts, latencyMs };
}

// ---------------- Ashby (documented public Job Postings API) ----------------
interface AbJob { id: string; title: string; location?: string; secondaryLocations?: { location: string }[]; descriptionHtml?: string; descriptionPlain?: string; publishedAt?: string; employmentType?: string; isRemote?: boolean; jobUrl?: string; applyUrl?: string; isListed?: boolean; compensation?: { compensationTierSummary?: string; summaryComponents?: { compensationType: string; interval: string; currencyCode: string; minValue: number; maxValue: number }[] } }
async function ashby(token: string): Promise<AdapterResult> {
  const { data, attempts, latencyMs } = await getJson<{ jobs: AbJob[] }>(`https://api.ashbyhq.com/posting-api/job-board/${token}?includeCompensation=true`);
  const jobs = (data.jobs ?? []).filter((j) => j.isListed !== false).map<RawJob>((j) => {
    const c = j.compensation?.summaryComponents?.find((x) => x.compensationType === "Salary");
    return {
      externalId: j.id, title: s(j.title), company: "", locationText: [j.location, ...(j.secondaryLocations ?? []).map((l) => l.location)].filter(Boolean).join(" | "),
      descriptionHtml: s(j.descriptionHtml || j.descriptionPlain), applyUrl: j.applyUrl ?? j.jobUrl, postedAt: j.publishedAt, employmentType: j.employmentType, remoteHint: j.isRemote,
      salaryHint: c ? { min: c.minValue, max: c.maxValue, currency: c.currencyCode, period: INTERVAL[c.interval.toLowerCase().replace(/^\d+\s/, "")] ?? "year", status: "confirmed", quote: j.compensation?.compensationTierSummary ?? "Compensation published in the Ashby feed" } : undefined,
    };
  });
  return { jobs, attempts, latencyMs };
}

// ---------------- SmartRecruiters (documented Posting API; detail call per posting) ----------------
interface SrItem { id: string; name: string; releasedDate?: string; ref?: string; location?: { city?: string; country?: string; remote?: boolean; fullLocation?: string }; typeOfEmployment?: { label?: string }; company?: { name?: string } }
async function smartrecruiters(token: string, wanted?: (title: string) => boolean): Promise<AdapterResult> {
  const first = await getJson<{ content: SrItem[]; totalFound?: number }>(`https://api.smartrecruiters.com/v1/companies/${token}/postings?limit=100`);
  let items = first.data.content ?? [];
  const total = first.data.totalFound ?? items.length;
  for (let off = 100; off < Math.min(total, 500); off += 100) {
    const pg = await getJson<{ content: SrItem[] }>(`https://api.smartrecruiters.com/v1/companies/${token}/postings?limit=100&offset=${off}`);
    items = items.concat(pg.data.content ?? []);
  }
  const pick = wanted ? items.filter((i) => wanted(i.name)).slice(0, 40) : items.slice(0, 40);
  const jobs = await mapLimit(pick, 4, async (i): Promise<RawJob> => {
    let desc = "", applyUrl = `https://jobs.smartrecruiters.com/${token}/${i.id}`;
    try {
      const d = await getJson<{ applyUrl?: string; postingUrl?: string; jobAd?: { sections?: Record<string, { text?: string }> } }>(`https://api.smartrecruiters.com/v1/companies/${token}/postings/${i.id}`, { retries: 1 });
      desc = Object.values(d.data.jobAd?.sections ?? {}).map((x) => x.text ?? "").join("\n");
      applyUrl = d.data.postingUrl ?? d.data.applyUrl ?? applyUrl;
    } catch { /* keep list-level data */ }
    return { externalId: i.id, title: s(i.name), company: s(i.company?.name), locationText: i.location?.fullLocation ?? [i.location?.city, i.location?.country].filter(Boolean).join(", "), descriptionHtml: desc, applyUrl, postedAt: i.releasedDate, employmentType: i.typeOfEmployment?.label, remoteHint: i.location?.remote };
  });
  return { jobs, company: jobs.find((j) => j.company)?.company, attempts: first.attempts, latencyMs: first.latencyMs };
}

// ---------------- Workable (public widget API) ----------------
interface WkJob { title: string; shortcode: string; employment_type?: string; telecommuting?: boolean; url?: string; shortlink?: string; application_url?: string; published_on?: string; created_at?: string; country?: string; city?: string; description?: string }
async function workable(token: string): Promise<AdapterResult> {
  const { data, attempts, latencyMs } = await getJson<{ name?: string; jobs: WkJob[] }>(`https://apply.workable.com/api/v1/widget/accounts/${token}?details=true`);
  const jobs = (data.jobs ?? []).map<RawJob>((j) => ({
    externalId: j.shortcode, title: s(j.title), company: s(data.name), locationText: [j.city, j.country].filter(Boolean).join(", "), descriptionHtml: s(j.description),
    applyUrl: j.url ?? j.shortlink ?? j.application_url, postedAt: j.published_on ?? j.created_at, employmentType: j.employment_type, remoteHint: j.telecommuting,
  }));
  return { jobs, company: data.name, attempts, latencyMs };
}

// ---------------- Personio (public XML feed) ----------------
const xml = new XMLParser({ ignoreAttributes: false, textNodeName: "#t", trimValues: true, processEntities: true });
async function personio(token: string): Promise<AdapterResult> {
  let lastErr: unknown;
  for (const tld of ["de", "com"]) {
    try {
      const { res, meta } = await fetchRetry(`https://${token}.jobs.personio.${tld}/xml`, { retries: 1 });
      if (!res.ok) { lastErr = new HttpError(res.status, `HTTP ${res.status}`); continue; }
      const doc = xml.parse(await res.text());
      const arr = ([] as any[]).concat(doc?.["workzag-jobs"]?.position ?? []);  
      const jobs = arr.map<RawJob>((p) => {
        const parts = ([] as any[]).concat(p.jobDescriptions?.jobDescription ?? []);  
        return { externalId: s(p.id), title: s(p.name), company: "", locationText: s(p.office), descriptionHtml: parts.map((d) => `<h3>${s(d.name)}</h3>${s(d.value)}`).join("\n"), applyUrl: `https://${token}.jobs.personio.${tld}/job/${s(p.id)}`, postedAt: s(p.createdAt) || undefined, employmentType: s(p.schedule) || s(p.employmentType) || undefined };
      });
      return { jobs, attempts: meta.attempts, latencyMs: meta.latencyMs };
    } catch (e) { lastErr = e; }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Personio feed unavailable");
}

// ---------------- Generic RSS / Atom (official feeds the user adds) ----------------
async function rss(url: string): Promise<AdapterResult> {
  if (!isPublicHttpsUrl(url)) throw new HttpError(400, "Only public https feed URLs are allowed");
  const { res, meta } = await fetchRetry(url, { retries: 1 });
  if (!res.ok) throw new HttpError(res.status, `Feed returned HTTP ${res.status}`);
  const text = await res.text();
  if (text.length > 3_000_000) throw new HttpError(413, "Feed too large");
  return { jobs: parseFeed(text), attempts: meta.attempts, latencyMs: meta.latencyMs };
}
export function parseFeed(text: string): RawJob[] {
  const doc = xml.parse(text);
  const items = ([] as any[]).concat(doc?.rss?.channel?.item ?? doc?.feed?.entry ?? doc?.["rdf:RDF"]?.item ?? []);  
  return items.map<RawJob>((it, i) => {
    const link = typeof it.link === "string" ? it.link : it.link?.["@_href"] ?? it.guid?.["#t"] ?? it.guid ?? "";
    const body = s(it["content:encoded"] ?? it.description ?? it.summary ?? it.content?.["#t"] ?? it.content);
    const title = htmlToText(s(it.title?.["#t"] ?? it.title));
    return { externalId: s(it.guid?.["#t"] ?? it.guid ?? it.id ?? link ?? i), title, company: s(it.author?.name ?? it["dc:creator"] ?? ""), locationText: "", descriptionHtml: body, applyUrl: s(link), postedAt: s(it.pubDate ?? it.published ?? it.updated) || undefined };
  });
}

export const SUPPORTED: SourceConfig["type"][] = ["greenhouse", "lever", "ashby", "smartrecruiters", "workable", "personio", "rss"];
export const UNSUPPORTED_NOTE: Record<string, string> = {
  workday: "Workday has no documented public job API. Add the employer's official RSS/career feed if it has one, or enter roles manually.",
  oracle: "Oracle Recruiting Cloud exposes no documented public API for candidates; not connected.",
  successfactors: "SAP SuccessFactors career sites have no documented public API; not connected.",
};

export async function runAdapter(src: Pick<SourceConfig, "type" | "token">, wanted?: (t: string) => boolean): Promise<AdapterResult> {
  if (src.type !== "rss" && !validToken(src.token)) throw new HttpError(400, "Invalid board token");
  switch (src.type) {
    case "greenhouse": return greenhouse(src.token);
    case "lever": return lever(src.token);
    case "ashby": return ashby(src.token);
    case "smartrecruiters": return smartrecruiters(src.token, wanted);
    case "workable": return workable(src.token);
    case "personio": return personio(src.token);
    case "rss": return rss(src.token);
    default: throw new HttpError(501, UNSUPPORTED_NOTE[src.type] ?? "No connector for this source type");
  }
}

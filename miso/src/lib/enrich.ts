import type { Opportunity, Salary, SourceType } from "./types";
import { guessGeo } from "./geo";
import { detectAccommodation, detectFlights, detectInsurance, detectMeals, detectRelocation, detectSponsorship, detectTransport, extractDeadline, extractRequirements, extractRotation, extractSalary } from "./parse";
import { detectIndustries, primaryIndustry } from "./industries";
import { hash, htmlToText, normaliseCompany, safeUrl } from "./text";
import { EUROPE, GULF } from "./profile";

export interface RawJob {
  externalId: string;
  title: string;
  company: string;
  locationText: string;
  descriptionHtml: string;
  applyUrl?: string;
  postedAt?: string;
  employmentType?: string;
  salaryHint?: Salary;
  deadlineIso?: string;
  remoteHint?: boolean;
  extraLocations?: string[];
}

export function opportunityId(sourceId: string, externalId: string) {
  return `${sourceId}#${hash(externalId)}`;
}

export function assignCategories(o: Pick<Opportunity, "title" | "description" | "country" | "remote" | "remoteScope" | "sponsorship" | "relocation" | "accommodation" | "meals" | "rotation" | "industries" | "requirements" | "company" | "boardSize">): string[] {
  const c: string[] = [];
  const t = `${o.title} ${o.description.slice(0, 4000)}`.toLowerCase();
  const title = o.title.toLowerCase();
  if (o.country === "United Arab Emirates") c.push("uae");
  if (o.country && EUROPE.includes(o.country)) c.push("europe");
  if (o.country && GULF.includes(o.country)) c.push("gulf");
  if (o.remote === "yes") c.push("remote");
  if (o.sponsorship.status === "confirmed") c.push("sponsored");
  if (o.relocation.status === "confirmed") c.push("relocation");
  if (o.rotation || /\bfifo\b|fly[- ]?in[,/ ]?\s*fly[- ]?out|drive[- ]?in[,/ ]?\s*drive[- ]?out/.test(t)) c.push("fifo");
  if (/\boffshore\b|\brig\b|\bdrilling\b|\bplatform\b.*\boil\b|\bvessel\b|\bFPSO\b/i.test(title) || /\boffshore (?:installation|platform|vessel|rig|location)\b/.test(t)) c.push("offshore");
  if (/\bcruise\b|\bshipboard\b|\bonboard\b|\bguest services\b|\bcrew\b|\bsea[- ]going\b|\bstcw\b/.test(title + " " + t.slice(0, 800))) c.push("cruise");
  if (o.requirements.seniority === "graduate" || /\bgraduate (?:programme|program|scheme|analyst|associate)\b|\bearly careers?\b/.test(title)) c.push("graduate");
  if (/\bmanagement trainee\b|\brotational\b|\bleadership (?:development )?programme\b|\bmanagement associate\b/.test(t.slice(0, 2500)) || /trainee/.test(title)) c.push("mgmt-trainee");
  if (/\bscholarship\b|\bfully funded\b|\bfellowship\b/.test(title) ) c.push("scholarship");
  if (/\bresearch (?:analyst|assistant|associate|fellow|scientist|officer|contributor)\b|\bresearcher\b/.test(title)) c.push("research");
  if (o.requirements.seniority === "intern" || /\b(?:internship|fellowship|stagiaire)\b/.test(title)) c.push("internship");
  if (o.industries.length) c.push("nextgen");
  if (o.accommodation.status === "confirmed" || o.meals.status === "confirmed") c.push("accommodation");
  if (o.boardSize !== undefined && o.boardSize <= 40) c.push("hidden");
  if (/\b(united nations|\bun\b|world bank|imf|oecd|\bwho\b|unicef|undp|unhcr|iaea|wto|african development bank|asian development bank|european (?:central bank|commission|parliament|investment bank)|international (?:monetary|labour|energy|atomic)|cern\b|iter\b)/i.test(`${o.company} ${title}`)) c.push("intl-org");
  return [...new Set(c)];
}

export function buildOpportunity(raw: RawJob, source: { type: SourceType; id: string; companyName?: string; boardSize?: number }, now = new Date().toISOString()): Opportunity {
  const description = htmlToText(raw.descriptionHtml).slice(0, 15_000);
  const full = `${raw.title}\n${description}`;
  const locationText = raw.locationText || "";
  const geo = guessGeo(locationText, raw.remoteHint ? "remote" : "");
  const salary = raw.salaryHint && raw.salaryHint.status !== "unverified" ? raw.salaryHint : extractSalary(description);
  const dl = raw.deadlineIso ? { date: raw.deadlineIso, quote: "Provided by the source feed" } : extractDeadline(description);
  const rotation = extractRotation(full);
  const requirements = extractRequirements(raw.title, description);
  const industries = detectIndustries(full);
  const company = (raw.company || source.companyName || "Unknown employer").replace(/[`´]+/g, "").trim();
  const deadlineStatus: Opportunity["deadlineStatus"] = dl.date ? (new Date(dl.date + "T23:59:59Z") < new Date(now) ? "expired" : "confirmed") : "unverified";
  const base = {
    title: raw.title.trim(), description, company, country: geo.country, remote: geo.remote, remoteScope: geo.remoteScope,
    sponsorship: detectSponsorship(description), relocation: detectRelocation(description), accommodation: detectAccommodation(description), meals: detectMeals(description), rotation, industries, requirements, boardSize: source.boardSize,
  };
  const o: Opportunity = {
    id: opportunityId(source.id, raw.externalId),
    origin: "live",
    sourceType: source.type,
    sourceId: source.id,
    externalId: raw.externalId,
    title: base.title,
    company,
    companyKey: normaliseCompany(company),
    country: geo.country,
    city: geo.city,
    locationText,
    remote: geo.remote,
    remoteScope: geo.remoteScope,
    industry: primaryIndustry(full),
    employmentType: raw.employmentType,
    description,
    requirements,
    salary,
    sponsorship: base.sponsorship,
    relocation: base.relocation,
    accommodation: base.accommodation,
    meals: base.meals,
    flights: detectFlights(description),
    transport: detectTransport(description),
    insurance: detectInsurance(description),
    rotation,
    deadline: dl.date,
    deadlineStatus,
    postedAt: raw.postedAt,
    lastVerified: now,
    applyUrl: safeUrl(raw.applyUrl),
    category: [],
    industries,
    status: deadlineStatus === "expired" ? "closed" : "open",
    boardSize: source.boardSize,
    firstSeen: now,
  };
  o.category = assignCategories({ ...base, accommodation: o.accommodation, meals: o.meals });
  return o;
}

/** Merge a freshly fetched record into an existing one without losing user state (idempotent). */
export function mergeOpportunity(prev: Opportunity | undefined, next: Opportunity): Opportunity {
  if (!prev) return next;
  return {
    ...next,
    saved: prev.saved, archived: prev.archived, notes: prev.notes, compare: prev.compare,
    firstSeen: prev.firstSeen,
    missingSince: undefined,
    status: next.status === "closed" ? "closed" : "open",
  };
}

/** Duplicate detection across sources: same company + near-identical title + same country. */
export function dedupeKey(o: Pick<Opportunity, "companyKey" | "title" | "country" | "city">): string {
  const t = o.title.toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  return `${o.companyKey}|${t}|${(o.city ?? o.country ?? "").toLowerCase()}`;
}

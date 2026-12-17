import trackedJson from "@/data/tracked.json";
import type { Application, Opportunity, SourceType } from "./types";
import { buildOpportunity } from "./enrich";
import { newApplication } from "./apps";
import { normaliseCompany } from "./text";

interface TrackedJob { key: string; requested: string; company: string; verification: Opportunity["tracked"] extends infer T ? (T extends { verification: infer V } ? V : never) : never; detail?: string; checkedAt?: string; sourceUrl?: string; feedId?: string; feedJob?: { externalId: string; title: string; locationText: string; descriptionHtml: string; applyUrl?: string; postedAt?: string } }
interface ManualItem { key: string; requested: string; company: string; title: string; kind: string; country?: string; city?: string; verification: string; sourceUrl?: string; applyUrl?: string; deadline?: string; detail: string; appliedByUser?: boolean; salary?: Opportunity["salary"]; sponsorship?: Opportunity["sponsorship"]; relocation?: Opportunity["relocation"]; insurance?: Opportunity["insurance"]; nationalityNote?: string }

const emptyFact = { status: "unverified" as const };
const baseReq = { languages: [], credentials: [], workRightsRequired: false, seniority: "unknown" as const, degree: "none" as const };

export function buildTracked(now = new Date().toISOString()): { opps: Opportunity[]; apps: Application[] } {
  const opps: Opportunity[] = [];
  const apps: Application[] = [];
  for (const t of (trackedJson as unknown as { jobs: TrackedJob[] }).jobs) {
    let o: Opportunity;
    if (t.feedJob && t.feedId) {
      const [type, token] = t.feedId.split(":");
      o = buildOpportunity({ ...t.feedJob, company: t.company }, { type: type as SourceType, id: t.feedId, companyName: t.company }, t.checkedAt ?? now);
      o.id = `tracked#${t.key}`;
    } else {
      o = {
        id: `tracked#${t.key}`, origin: "tracked", sourceType: "tracked", sourceId: "tracked", title: t.requested.replace(new RegExp(`^${t.company}\\s+`, "i"), ""), company: t.company, companyKey: normaliseCompany(t.company),
        locationText: "", remote: "unknown", industry: "Other", description: "", requirements: { ...baseReq }, salary: { status: "unverified" }, sponsorship: { ...emptyFact }, relocation: { ...emptyFact }, accommodation: { ...emptyFact }, meals: { ...emptyFact }, flights: { ...emptyFact }, transport: { ...emptyFact }, insurance: { ...emptyFact },
        deadlineStatus: "unverified", category: [], industries: [], status: "unknown", firstSeen: now,
      };
    }
    o.origin = "tracked";
    const hint = t.requested;
    if (!t.feedJob) {
      if (/dubai/i.test(hint)) o.country = "United Arab Emirates", o.city = "Dubai";
      else if (/perth|darwin|kalgoorlie/i.test(hint)) o.country = "Australia", o.city = /perth/i.test(hint) ? "Perth" : /darwin/i.test(hint) ? "Darwin" : "Kalgoorlie";
      o.locationText = [o.city, o.country].filter(Boolean).join(", ");
    }
    const cats = new Set(o.category);
    if (/\bFIFO\b/i.test(hint)) cats.add("fifo");
    if (/offshore/i.test(hint)) { cats.add("offshore"); cats.add("fifo"); }
    if (/royal caribbean|guest services/i.test(hint)) cats.add("cruise");
    if (/graduate/i.test(hint)) cats.add("graduate");
    if (/site administrator|camp/i.test(hint)) cats.add("accommodation-unverified");
    if (o.country === "United Arab Emirates") cats.add("uae");
    o.category = [...cats].filter((c) => c !== "accommodation-unverified");
    o.tracked = { requested: t.requested, verification: t.verification, checkedAt: t.checkedAt, detail: t.detail, sourceUrl: t.sourceUrl };
    if (t.verification === "no-public-feed") o.status = "unknown";
    if (t.verification === "not-found-on-feed") o.status = "unknown";
    o.saved = true;
    opps.push(o);
  }
  for (const m of (trackedJson as unknown as { manual: ManualItem[] }).manual) {
    const prog = m.kind === "programme";
    const o: Opportunity = {
      id: `tracked#${m.key}`, origin: "tracked", sourceType: "tracked", sourceId: "tracked", title: m.title, company: m.company, companyKey: normaliseCompany(m.company), country: m.country, city: m.city, locationText: [m.city, m.country].filter(Boolean).join(", "), remote: "no",
      industry: prog ? "Research & education" : "Research & education", employmentType: prog ? "Master's programme (Erasmus Mundus)" : "Fixed-term", description: m.detail + (m.nationalityNote ? `\n\n${m.nationalityNote}` : ""),
      requirements: { ...baseReq, degree: "bachelor", seniority: prog ? "unknown" : "graduate" }, salary: m.salary ?? { status: "unverified" }, sponsorship: m.sponsorship ?? { status: "unverified" }, relocation: m.relocation ?? { status: "unverified" },
      accommodation: { status: "unverified" }, meals: { status: "unverified" }, flights: { status: "unverified" }, transport: { status: "unverified" }, insurance: m.insurance ?? { status: "unverified" },
      deadline: m.deadline, deadlineStatus: m.deadline ? (new Date(m.deadline + "T23:59:59Z") < new Date() ? "expired" : "confirmed") : "unverified", lastVerified: "2026-12-17T00:00:00.000Z", applyUrl: m.applyUrl,
      category: prog ? ["scholarship", "erasmus"] : ["intl-org", "graduate", "research"], industries: [], status: m.verification === "verified-closed" ? "closed" : "open", firstSeen: now, saved: true,
      tracked: { requested: m.requested, verification: m.verification as never, checkedAt: "2026-12-17T00:00:00.000Z", detail: m.detail, sourceUrl: m.sourceUrl },
    };
    opps.push(o);
    if (m.appliedByUser) {
      const a = newApplication(o, "Applied", now);
      a.id = `app_seed_${m.key}`;
      a.notes = "Preserved as applied per your instruction. No application evidence file is attached. Add a confirmation e-mail or screenshot in Attachments when you have one.";
      apps.push(a);
    }
  }
  // WINTOUR: named in the brief as previously submitted "when supported by application evidence". No evidence was supplied, so it is NOT marked as applied.
  const w = newApplication({ id: "", title: "WINTOUR (needs evidence)", company: "WINTOUR", companyKey: "wintour" }, "Discovered", now);
  w.id = "app_seed_wintour";
  w.notes = "You said this was previously submitted. MISO only marks an application as applied when there is evidence. Attach your confirmation, then move it to Applied.";
  apps.push(w);
  return { opps, apps };
}

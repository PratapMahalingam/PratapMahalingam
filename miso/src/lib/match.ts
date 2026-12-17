import type { Classification, EligibilityCheck, MatchResult, Opportunity, ScoreComponent, VaultDoc } from "./types";
import { PROFILE, TARGET_TITLES, GULF, EUROPE } from "./profile";

export const WEIGHTS = { skills: 25, experience: 20, education: 15, visa: 20, role: 10, benefits: 5, language: 5 } as const;

interface SkillDef { name: string; re: RegExp; core?: boolean }
/** Skills the job might ask for. `have` marks which ones the profile can evidence. */
const LEXICON: (SkillDef & { have?: string })[] = [
  { name: "Python", re: /\bpython\b/i, have: "Python", core: true },
  { name: "SQL", re: /\bsql\b|\bpostgres|\bmysql\b/i, have: "SQL", core: true },
  { name: "Excel", re: /\bexcel\b|spreadsheets?\b/i, have: "Excel" },
  { name: "Power BI", re: /\bpower ?bi\b/i, have: "Power BI" },
  { name: "Tableau", re: /\btableau\b/i, have: "Tableau" },
  { name: "Dataiku", re: /\bdataiku\b/i, have: "Dataiku" },
  { name: "FastAPI", re: /\bfastapi\b/i, have: "FastAPI" },
  { name: "Financial modelling", re: /financial model|\bdcf\b|valuation|\bmodell?ing\b/i, have: "financial modelling", core: true },
  { name: "Forecasting", re: /forecast|projection/i, have: "forecasting" },
  { name: "Research", re: /\bresearch\b|market intelligence|desk research/i, have: "market research" },
  { name: "Data validation / quality", re: /data (?:quality|validation|cleansing|integrity)|\bqa\b|verification/i, have: "data validation" },
  { name: "Business analysis", re: /business analy|requirements gathering|process improvement/i, have: "business analysis" },
  { name: "AI evaluation", re: /\bevaluat\w+ (?:of )?(?:ai|llm|model)|\bllm\b|prompt|annotation|red[- ]team|ai (?:trainer|safety)/i, have: "AI evaluation" },
  { name: "Stakeholder coordination", re: /stakeholder|cross[- ]functional|client[- ]facing|coordinat/i, have: "stakeholder coordination" },
  { name: "Data analysis", re: /data analy|analytics|insights?\b|reporting|dashboards?/i, have: "Python" },
  { name: "Machine learning", re: /machine learning|\bml\b|scikit|tensorflow|pytorch/i },
  { name: "R", re: /\bR\b(?:\s*(?:,|and|or|\/)|\s+programming)/ },
  { name: "Java", re: /\bjava\b(?!script)/i }, { name: "JavaScript/TypeScript", re: /javascript|typescript/i },
  { name: "Spark / big data", re: /\bspark\b|hadoop|databricks|snowflake|bigquery/i },
  { name: "Cloud (AWS/Azure/GCP)", re: /\baws\b|\bazure\b|\bgcp\b|google cloud/i },
  { name: "dbt / data engineering", re: /\bdbt\b|airflow|etl|data pipeline/i },
  { name: "Statistics", re: /statistic|regression|hypothesis test/i },
  { name: "Bloomberg / market data", re: /bloomberg|refinitiv|reuters eikon|factset/i },
  { name: "Accounting", re: /\baccounting\b|reconciliation|general ledger|accounts (?:payable|receivable)/i },
];

const PROJECT_HOOKS: [RegExp, string, string][] = [
  [/fraud|aml|kyc|financial crime|transaction monitoring|anomaly/i, "Fintech Fraud Monitor", "fraud and anomaly detection"],
  [/cyber|security risk|cybercrime|threat/i, "Economics of Cybercrime", "cybercrime economics research"],
  [/equity research|valuation|dcf|investment|analyst report|stock/i, "Sony Equity Research", "equity research and valuation"],
  [/forecast|budget|financial model|projection|planning/i, "Financial forecasting models", "forecasting and financial modelling"],
  [/rag|retrieval|knowledge graph|llm|healthcare|clinical|biomed|life sciences/i, "BioMed GraphRAG", "retrieval-augmented AI over biomedical data"],
  [/aviation|airline|flight|safety|aerospace/i, "FlightGuard AI", "aviation safety analytics"],
];

export interface MatchContext {
  docs?: VaultDoc[];
  /** skills with verbatim evidence from uploaded CVs, if any */
  skillEvidence?: Map<string, string>;
  now?: Date;
}

function titleRelevance(title: string): { score: number; why: string } {
  const t = title.toLowerCase();
  const exact = TARGET_TITLES.find((x) => t.includes(x.toLowerCase()));
  if (exact) return { score: 100, why: `Title matches your target role “${exact}”.` };
  const kw = /(analyst|analytics|data|research|finance|financial|strategy|business intelligence|risk|operations|consultant|associate|coordinator|graduate|trainee|insight|pricing|market)/i.exec(t);
  if (kw) return { score: 65, why: `Title contains “${kw[1]}”, adjacent to your target roles.` };
  return { score: 20, why: "Title is outside your listed target roles; relevance rests on transferable skills only." };
}

function experienceScore(o: Opportunity): { score: number; ev: string[] } {
  const r = o.requirements;
  const ev: string[] = [];
  if (["senior", "lead"].includes(r.seniority)) return { score: 5, ev: [`Title indicates ${r.seniority} level.`] };
  if (r.minYears === undefined) {
    if (["graduate", "intern", "junior"].includes(r.seniority)) return { score: 92, ev: [`Posted as ${r.seniority}-level; no years stated.`] };
    return { score: 55, ev: ["No years of experience stated; cannot confirm level."] };
  }
  ev.push(`Posting asks for ${r.minYears}+ years. Your brief lists no full-time paid roles, so treated as 0 verified years.`);
  const s = r.minYears <= 0 ? 95 : r.minYears === 1 ? 82 : r.minYears === 2 ? 55 : r.minYears === 3 ? 25 : 8;
  return { score: s, ev };
}

function visaScore(o: Opportunity): { score: number; ev: string[] } {
  const s = o.sponsorship;
  const ev: string[] = [];
  if (s.quote) ev.push(`“${s.quote}”`);
  if (s.status === "confirmed") return { score: 100, ev: ev.length ? ev : ["Sponsorship confirmed in posting."] };
  if (s.status === "conditional") return { score: 55, ev: [...ev, "Sponsorship is conditional or mixed."] };
  if (s.status === "unavailable") return { score: 0, ev: [...ev, "Posting says sponsorship is not available / right to work required."] };
  if (o.remote === "yes" && (o.remoteScope === "worldwide" || o.remoteScope === "APAC")) return { score: 65, ev: ["Remote with a worldwide/APAC scope; employer’s ability to hire in India is not confirmed."] };
  if (o.country === "India") return { score: 100, ev: ["Role is in India; no sponsorship needed (but India-only roles are excluded by your rules)."] };
  return { score: 30, ev: ["Posting does not mention sponsorship. Not assumed."] };
}

function benefitsScore(o: Opportunity): { score: number; ev: string[] } {
  let s = 0; const ev: string[] = [];
  if (o.relocation.status === "confirmed") { s += 40; ev.push("Relocation support confirmed."); }
  if (o.accommodation.status === "confirmed") { s += 20; ev.push("Accommodation confirmed."); }
  if (o.meals.status === "confirmed") { s += 10; ev.push("Meals confirmed."); }
  if (o.flights.status === "confirmed") { s += 15; ev.push("Flights confirmed."); }
  if (o.insurance.status === "confirmed") { s += 15; ev.push("Health insurance mentioned."); }
  return { score: Math.min(100, s), ev: ev.length ? ev : ["No relocation or living benefits stated."] };
}

function ieltsInfo(now: Date) {
  const done = new Date(`${PROFILE.ielts.completed}-15T00:00:00Z`);
  const expires = new Date(done); expires.setUTCFullYear(expires.getUTCFullYear() + PROFILE.ielts.validityYears);
  return { expired: expires < now, expires };
}

export function evaluate(o: Opportunity, ctx: MatchContext = {}): MatchResult {
  const now = ctx.now ?? new Date();
  const text = `${o.title}\n${o.description}`;
  const matching: MatchResult["matching"] = [];
  const missing: string[] = [];
  const demanded = LEXICON.filter((l) => l.re.test(text));
  let got = 0, tot = 0;
  for (const d of demanded) {
    const w = d.core ? 2 : 1; tot += w;
    if (d.have) {
      got += w;
      const ev = ctx.skillEvidence?.get(d.have.toLowerCase()) ?? "Listed in your profile brief (upload a CV to attach evidence).";
      matching.push({ skill: d.name, evidence: ev });
    } else missing.push(d.name);
  }
  const skillScore = tot ? Math.round((got / tot) * 100) : 45;
  const skillEv = tot ? [`${matching.length} of ${demanded.length} skills the posting mentions are in your profile.`] : ["Posting names no recognisable tools; skill fit cannot be measured."];

  const exp = experienceScore(o);
  const r = o.requirements;
  const eduScore = r.degree === "phd" ? 10 : r.degree === "none" ? 85 : 100;
  const eduEv = r.degree === "phd" ? ["PhD asked for; you hold an MBA and BBA."] : r.degree === "master" ? ["Master’s requested: your MBA (Merit, 2026) satisfies this."] : r.degree === "bachelor" ? ["Bachelor’s requested: BBA (7.91/10) satisfies this."] : ["No degree level stated."];
  const visa = visaScore(o);
  const rel = titleRelevance(o.title);
  const ben = benefitsScore(o);
  const langScore = r.languages.length ? 0 : 100;
  const langEv = r.languages.length ? [`Mandatory language(s) beyond English/Tamil: ${r.languages.join(", ")}.`] : ["English-language role (no other mandatory language detected)."];

  const mk = (key: keyof typeof WEIGHTS, label: string, score: number, evidence: string[]): ScoreComponent => ({ key, label, weight: WEIGHTS[key], score, evidence });
  const components = [
    mk("skills", "Skills match", skillScore, skillEv),
    mk("experience", "Experience match", exp.score, exp.ev),
    mk("education", "Education match", eduScore, eduEv),
    mk("visa", "Visa & work eligibility", visa.score, visa.ev),
    mk("role", "Role relevance", rel.score, [rel.why]),
    mk("benefits", "Benefits & relocation", ben.score, ben.ev),
    mk("language", "Language compatibility", langScore, langEv),
  ];
  const score = Math.round(components.reduce((a, c) => a + (c.score * c.weight) / 100, 0));

  // ---- mandatory eligibility checks (kept separate from the score) ----
  const checks: EligibilityCheck[] = [];
  const closed = o.status === "closed" || o.deadlineStatus === "expired";
  checks.push({ key: "open", label: "Vacancy open", mandatory: true, result: closed ? "fail" : o.status === "open" ? "pass" : "uncertain", detail: closed ? "Closed or past its deadline." : "Open on the source at last refresh." });
  const indiaOnly = o.country === "India" && o.remote !== "yes";
  checks.push({ key: "india", label: "Open to overseas relocation", mandatory: true, result: indiaOnly ? "fail" : "pass", detail: indiaOnly ? "India-only role — excluded by your rules." : "Not an India-only role." });
  const needsSponsor = !(o.country === "India");
  let sp: EligibilityCheck["result"] = "pass"; let spd = "Role is in India.";
  if (needsSponsor) {
    if (o.remote === "yes" && o.sponsorship.status === "unverified") {
      if (o.remoteScope && ["Americas", "UK", "Europe", "EMEA"].includes(o.remoteScope)) { sp = "fail"; spd = `Remote scope appears limited to ${o.remoteScope}; India is not included.`; }
      else { sp = "uncertain"; spd = "Remote role; the posting does not say whether it can be filled from India."; }
    } else if (o.sponsorship.status === "confirmed") { sp = "pass"; spd = "Sponsorship confirmed in the posting."; }
    else if (o.sponsorship.status === "unavailable") { sp = "fail"; spd = "Posting says it will not sponsor / requires existing work rights."; }
    else { sp = "uncertain"; spd = o.sponsorship.status === "conditional" ? "Sponsorship is conditional or contradictory — confirm with the employer." : "Posting is silent on sponsorship. A company holding a licence is not treated as sponsorship."; }
  }
  checks.push({ key: "sponsorship", label: "Visa / work rights", mandatory: true, result: sp, detail: spd });
  if (r.workRightsRequired && o.sponsorship.status !== "confirmed" && o.country !== "India")
    checks.push({ key: "workrights", label: "Existing local work rights", mandatory: true, result: "fail", detail: "Posting requires existing right to work; you would need sponsorship." });
  if (r.nationalityRestriction) checks.push({ key: "nationality", label: "Nationality restriction", mandatory: true, result: "uncertain", detail: `Possible restriction: “${r.nationalityRestriction}”. Verify before applying.` });
  checks.push({ key: "language", label: "Mandatory local language", mandatory: true, result: r.languages.length ? "fail" : "pass", detail: r.languages.length ? `Requires ${r.languages.join(", ")}; you list English and Tamil.` : "No mandatory non-English language detected." });
  const lvl = ["senior", "lead"].includes(r.seniority) ? "fail" : (r.minYears ?? 0) >= 4 ? "fail" : (r.minYears ?? 0) === 3 ? "uncertain" : "pass";
  checks.push({ key: "experience", label: "Experience level", mandatory: true, result: lvl, detail: lvl === "fail" ? `Asks for ${r.minYears ? r.minYears + "+ years" : r.seniority + " level"}; your verified full-time experience is 0 years.` : lvl === "uncertain" ? "Asks for 3 years; borderline for a recent graduate." : "Level appears compatible with 0–2 years." });
  checks.push({ key: "degree", label: "Degree level", mandatory: true, result: r.degree === "phd" ? "fail" : "pass", detail: eduEv[0] });
  if (r.credentials.length) checks.push({ key: "credentials", label: "Credentials mentioned", mandatory: true, result: "uncertain", detail: `Mentions ${r.credentials.join(", ")}. The posting may list them as required or preferred; none appear in your profile. Check which.` });
  if (/ielts|english (?:language )?(?:proficiency|test)/i.test(text)) {
    const ie = ieltsInfo(now);
    checks.push({ key: "ielts", label: "English test validity", mandatory: false, result: ie.expired ? "uncertain" : "info", detail: `IELTS Academic ${PROFILE.ielts.overall} (July 2024). Many bodies accept ${PROFILE.ielts.validityYears} years, which would end ${ie.expires.toISOString().slice(0, 7)}; confirm this employer/programme’s rule.` });
  }

  const fails = checks.filter((c) => c.mandatory && c.result === "fail");
  const unsure = checks.filter((c) => c.mandatory && c.result === "uncertain");
  const eligibility: MatchResult["eligibility"] = fails.length ? "ineligible" : unsure.length ? "uncertain" : "eligible";

  let classification: Classification;
  if (closed) classification = "Closed";
  else if (eligibility === "ineligible") classification = "Currently ineligible";
  else if (eligibility === "uncertain") classification = "Eligibility uncertain";
  else if (score >= 80) classification = "Excellent match";
  else if (score >= 68) classification = "Strong match";
  else if (score >= 55) classification = "Potential match";
  else classification = "Stretch opportunity";

  // evidence confidence = share of decision-relevant facts the posting states
  const known = [
    o.sponsorship.status !== "unverified", o.salary.status !== "unverified", r.minYears !== undefined || r.seniority !== "unknown",
    o.deadlineStatus !== "unverified", !!o.country || o.remote !== "unknown", o.description.length > 400, r.degree !== "none",
  ].filter(Boolean).length;
  const evidenceConfidence = o.origin === "tracked" ? Math.min(25, Math.round((known / 7) * 100)) : Math.round((known / 7) * 100);

  const reasonsFor: string[] = [];
  const reasonsAgainst: string[] = [];
  if (rel.score >= 65) reasonsFor.push(rel.why);
  if (matching.length) reasonsFor.push(`Skill overlap: ${matching.map((m) => m.skill).slice(0, 5).join(", ")}.`);
  if (o.sponsorship.status === "confirmed") reasonsFor.push("Visa sponsorship is stated in the posting.");
  if (o.relocation.status === "confirmed") reasonsFor.push("Relocation support is stated.");
  if (["graduate", "intern", "junior"].includes(r.seniority)) reasonsFor.push("Posted for early-career candidates.");
  for (const f of fails) reasonsAgainst.push(f.detail);
  for (const u of unsure) reasonsAgainst.push(u.detail);
  if (missing.length) reasonsAgainst.push(`Skills asked for that are not in your profile: ${missing.slice(0, 5).join(", ")}.`);
  if (o.salary.status === "unverified") reasonsAgainst.push("No salary is stated, so pay can’t be judged.");

  const prep: string[] = [];
  for (const [re, proj, why] of PROJECT_HOOKS) if (re.test(text)) prep.push(`Prepare a 2-minute story on your project “${proj}” (${why}).`);
  if (missing.length) prep.push(`Review basics of: ${missing.slice(0, 4).join(", ")} — only claim what you can demonstrate.`);
  if (o.sponsorship.status !== "confirmed" && o.country !== "India") prep.push("Ask the recruiter early, in writing, whether visa sponsorship is available.");
  prep.push("Re-read the official posting for the exact requirements before applying.");

  const mandatory: string[] = [];
  const preferred: string[] = [];
  for (const line of o.description.split(/\n+/)) {
    const l = line.replace(/^•\s*/, "").trim();
    if (l.length < 12 || l.length > 220) continue;
    if (/\b(required|must|essential|minimum|need to have)\b/i.test(l)) mandatory.push(l);
    else if (/\b(preferred|nice to have|bonus|desirable|advantage|a plus|ideally)\b/i.test(l)) preferred.push(l);
  }

  return {
    score, components, evidenceConfidence, eligibility, checks, classification,
    recommendedCv: recommendCv(o, ctx.docs ?? [], demanded.map((d) => d.name)),
    matching, missing, mandatory: mandatory.slice(0, 6), preferred: preferred.slice(0, 6), reasonsFor, reasonsAgainst, prep,
  };
}

export function recommendCv(o: Opportunity, docs: VaultDoc[], demanded: string[]): MatchResult["recommendedCv"] {
  const cvs = docs.filter((d) => ["Europass CV", "Green CV", "UAE Master CV", "Role-specific CV"].includes(d.kind));
  const gulf = !!o.country && GULF.includes(o.country);
  const eu = !!o.country && EUROPE.includes(o.country);
  if (!cvs.length) {
    const name = gulf ? "UAE Master CV" : eu ? "Europass CV" : "Role-specific CV";
    return { name, reason: `No CV uploaded to the vault yet. Suggested type for ${o.country ?? "this region"}: ${name}. Upload yours so I can compare it with the posting text.` };
  }
  let best: { d: VaultDoc; s: number; why: string } | undefined;
  for (const d of cvs) {
    let s = 0; const why: string[] = [];
    if (gulf && d.kind === "UAE Master CV") { s += 40; why.push("built for Gulf applications"); }
    if (eu && d.kind === "Europass CV") { s += 40; why.push("Europass is the standard format in Europe"); }
    if (d.kind === "Role-specific CV") { s += 10; }
    const hay = d.text.toLowerCase();
    const hits = demanded.filter((k) => hay.includes(k.toLowerCase().split(" ")[0]));
    s += hits.length * 6;
    if (hits.length) why.push(`mentions ${hits.slice(0, 3).join(", ")}`);
    if (!best || s > best.s) best = { d, s, why: why.join("; ") || "closest general match" };
  }
  return { id: best!.d.id, name: best!.d.name, reason: `Best of ${cvs.length} uploaded CV(s): ${best!.why}.` };
}

export const CLASS_ORDER: Classification[] = ["Excellent match", "Strong match", "Potential match", "Stretch opportunity", "Eligibility uncertain", "Currently ineligible", "Closed"];

/** Sort key: eligible first, then uncertain; ineligible and closed last. Score is only a tie-breaker inside a tier. */
export function rankKey(m: MatchResult): number {
  const tier = m.classification === "Closed" ? 0 : m.classification === "Currently ineligible" ? 1 : m.classification === "Eligibility uncertain" ? 3 : 4;
  return tier * 1000 + m.score;
}

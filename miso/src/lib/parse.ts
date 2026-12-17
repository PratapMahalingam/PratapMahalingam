import type { Fact, Requirements, Rotation, Salary } from "./types";
import { snippetAround } from "./text";

function find(text: string, re: RegExp): { quote: string } | null {
  const m = re.exec(text);
  if (!m) return null;
  return { quote: snippetAround(text, m.index, m[0].length) };
}

const NO_SPONSOR = [
  /\b(?:we|company|employer)?\s*(?:will|do|does|can|are able to|is able to)?\s*not\s+(?:be able to\s+)?(?:offer\s+|provide\s+|consider\s+)?(?:visa\s+|work (?:permit|visa)\s+)?sponsor/i,
  /\bno\s+(?:visa\s+|work (?:permit|visa)\s+)?sponsorship\b/i,
  /\bunable to (?:offer |provide )?(?:visa )?sponsor/i,
  /\bnot (?:able|in a position) to (?:offer |provide )?(?:visa )?sponsor/i,
  /\b(?:visa\s+)?sponsorship (?:is )?(?:not|unavailable)\s*(?:available|offered|provided|possible)?/i,
  /\bwithout (?:the need for )?(?:visa )?sponsorship\b/i,
  /\b(?:must|need to|should)\s+(?:already\s+)?(?:have|hold|possess)\s+(?:the\s+)?(?:legal\s+|unrestricted\s+|existing\s+)?(?:right|authori[sz]ation|permission)\s+to work/i,
  /\bmust be (?:legally )?(?:eligible|authori[sz]ed|permitted) to work in\b/i,
  /\b(?:must|need to|should)\s+(?:already\s+)?have\s+(?:a\s+)?valid\s+[A-Za-z. ]{0,20}work (?:authori[sz]ation|permit|visa)/i,
  /\bcandidates\s+must\s+have\s+(?:a\s+)?valid\s+[A-Za-z. ]{0,20}work authori[sz]ation/i,
  /\b(?:only|exclusively) (?:candidates|applicants) (?:with|who (?:have|hold)) (?:the )?(?:right|permission|authori[sz]ation) to work/i,
];
const YES_SPONSOR = [
  /\b(?:visa|work (?:permit|visa)|immigration)\s+(?:sponsorship|support|assistance)\s+(?:is |are |will be )?(?:available|provided|offered|supported|included|given)/i,
  /\b(?:we|company|employer)\s+(?:will\s+|can\s+|do\s+|are happy to\s+)?(?:offer|provide|support|arrange|sponsor)s?\s+(?:you\s+with\s+|your\s+)?(?:a\s+)?(?:visa|work (?:permit|visa)|work visa)/i,
  /\b(?:we|company|employer)\s+(?:will\s+|can\s+|do\s+)?(?:offer|provide)\s+(?:visa\s+|work permit\s+)?sponsorship\b/i,
  /\bsponsorship (?:is )?(?:available|provided|offered|included)\b/i,
  /\bvisa sponsorship\s*(?::|-|–)\s*(?:yes|available|provided|offered)\b/i,
  /\brelocation (?:and|&|\+) visa (?:support|assistance|sponsorship)/i,
  /\bwe sponsor (?:work )?visas?\b/i,
  /\bwork permit (?:will be |is )?(?:provided|arranged|sponsored)/i,
  /\bvisa (?:will be |is )?(?:provided|arranged|sponsored|processed) by (?:the )?(?:company|employer)/i,
];
const MAYBE_SPONSOR = [
  /\b(?:does|do|can|will)\s*not\s+(?:always\s+)?guarantee[^.]{0,80}sponsor/i,
  /\b(?:cannot|can't|unable to)\s+guarantee[^.]{0,80}sponsor/i,
  /\b(?:may|might|could)\s+(?:be able to\s+)?(?:offer|provide|consider)?\s*(?:visa\s+)?sponsor/i,
  /\bsponsorship\s+(?:may|might|can|could)\s+be\b/i,
  /\b(?:in\s+(?:certain|some|exceptional)\s+(?:cases|circumstances)|for\s+(?:exceptional|strong|suitable)\s+candidates|where\s+possible|case[- ]by[- ]case)\b[^.]{0,80}sponsor/i,
  /\bsponsor[^.]{0,80}\b(?:case[- ]by[- ]case|depending on|subject to|where possible|for (?:certain|some) roles)\b/i,
];

/** A bare mention of "visa sponsorship" is only a hint to read the posting; never a confirmation. */
const BARE_SPONSOR = /\bvisa sponsorship\b(?!\s*(?:is\s+)?(?:not|unavailable))/i;
export function detectSponsorship(text: string): Fact {
  const no = NO_SPONSOR.map((r) => find(text, r)).find(Boolean);
  const yes = YES_SPONSOR.map((r) => find(text, r)).find(Boolean);
  const maybe = MAYBE_SPONSOR.map((r) => find(text, r)).find(Boolean);
  if (no && (yes || maybe)) return { status: "conditional", quote: (yes ?? maybe)!.quote, value: "mixed signals — read the posting" };
  if (no) return { status: "unavailable", quote: no.quote };
  if (maybe) return { status: "conditional", quote: maybe.quote };
  if (yes) return { status: "confirmed", quote: yes.quote };
  const bare = find(text, BARE_SPONSOR);
  if (bare) return { status: "conditional", quote: bare.quote };
  return { status: "unverified" };
}

export function detectWorkRightsRequired(text: string): boolean {
  return NO_SPONSOR.slice(5).some((r) => r.test(text)) || /\b(?:right to work|work authori[sz]ation)\b[^.]{0,60}\b(?:required|essential|mandatory)\b/i.test(text);
}

function simple(text: string, yes: RegExp[], no: RegExp[] = [], maybe: RegExp[] = []): Fact {
  const n = no.map((r) => find(text, r)).find(Boolean);
  if (n) return { status: "unavailable", quote: n.quote };
  const y = yes.map((r) => find(text, r)).find(Boolean);
  if (y) return { status: "confirmed", quote: y.quote };
  const m = maybe.map((r) => find(text, r)).find(Boolean);
  if (m) return { status: "conditional", quote: m.quote };
  return { status: "unverified" };
}

export const detectRelocation = (t: string) =>
  simple(t,
    [/\brelocation\s+(?:support|assistance|package|allowance|bonus|benefit|budget|help|services?|stipend)\b/i, /\b(?:we|company)\s+(?:will\s+)?(?:support|assist|help)\s+(?:you\s+)?(?:with\s+)?(?:your\s+)?relocat/i, /\bassistance with relocation\b/i, /\brelocation (?:is )?(?:provided|offered|available|supported)\b/i],
    [/\bno relocation\b/i, /\bnot (?:offer|provide) relocation\b/i, /\brelocation (?:is )?not (?:offered|provided|available)\b/i],
    [/\brelocation\b[^.]{0,60}\b(?:may|might|case[- ]by[- ]case|considered|discuss)\b/i]);

export const detectAccommodation = (t: string) =>
  simple(t,
    [/\b(?:free |company |camp |onboard |on-?site |staff )?(?:accommodation|housing|lodging)\s+(?:is |are |will be )?(?:provided|included|free|supplied|arranged)\b/i, /\b(?:accommodation|housing) (?:and|&|,) (?:meals|food|catering|transport)/i, /\b(?:provided|free|included)\s+(?:staff\s+)?(?:accommodation|housing)\b/i, /\broom and board\b/i, /\bshared accommodation\b/i, /\bcamp (?:accommodation|facilities)\b/i],
    [/\bno accommodation\b/i, /\baccommodation (?:is )?not (?:provided|included)\b/i],
    [/\b(?:accommodation|housing)\s+(?:allowance|assistance|support)\b/i]);

export const detectMeals = (t: string) =>
  simple(t,
    [/\b(?:free |all |daily )?meals\s+(?:are |is |will be )?(?:provided|included|free|supplied)\b/i, /\b(?:provided|free|included)\s+meals\b/i, /\bfull board\b/i, /\b(?:food|catering) (?:is )?(?:provided|included|free)\b/i, /\baccommodation,? (?:and|&|,) (?:meals|food)\b/i, /\bstaff (?:meals|canteen)\b/i, /\bmeals? (?:on duty|while on duty)\b/i, /\bfood and accommodation\b/i],
    [/\bmeals? (?:are |is )?not (?:provided|included)\b/i]);

export const detectFlights = (t: string) =>
  simple(t,
    [/\b(?:return |annual |home |international |round[- ]trip )?(?:airfare|air ?tickets?|flights?)\s+(?:are |is |will be )?(?:provided|paid|covered|included|arranged|reimbursed)\b/i, /\b(?:company|employer)[- ](?:paid|provided|funded) (?:return )?(?:flights?|airfares?|travel)\b/i, /\b(?:paid|free|provided) (?:return |annual |home |international )?(?:flights?|airfares?|air ?tickets?)\b/i, /\bflights? (?:to and from|from and to)\b[^.]{0,40}\b(?:paid|provided|covered|included)\b/i],
    [/\b(?:flights?|travel)\s+(?:is |are )?not (?:provided|included|paid|covered)\b/i, /\bown (?:travel|flights?) (?:costs?|expenses?)\b/i, /\bat your own (?:cost|expense)\b/i],
    [/\bfly[- ]?in[,/ ]?\s*fly[- ]?out\b/i, /\bFIFO\b/, /\bdrive[- ]?in[,/ ]?\s*drive[- ]?out\b/i]);

export const detectTransport = (t: string) =>
  simple(t, [/\b(?:company |staff |free )?(?:transport(?:ation)?|shuttle|transfers?|bus)\s+(?:is |are |will be )?(?:provided|included|free|arranged)\b/i, /\b(?:provided|free|included)\s+(?:staff\s+)?(?:transport(?:ation)?|shuttle)\b/i]);

export const detectInsurance = (t: string) =>
  simple(t,
    [/\b(?:private |comprehensive |international |group |company )?(?:health|medical)\s+(?:insurance|cover(?:age)?|plan|benefits?)\b/i, /\bhealth ?care (?:cover|benefits?|plan)\b/i],
    [/\bno (?:health|medical) (?:insurance|cover)/i]);

const CUR: Record<string, string> = { "$": "USD", "€": "EUR", "£": "GBP", "₹": "INR", "aed": "AED", "usd": "USD", "eur": "EUR", "gbp": "GBP", "sgd": "SGD", "aud": "AUD", "cad": "CAD", "chf": "CHF", "sek": "SEK", "nok": "NOK", "dkk": "DKK", "inr": "INR", "sar": "SAR", "qar": "QAR", "omr": "OMR", "bhd": "BHD", "kwd": "KWD", "nzd": "NZD", "myr": "MYR", "pln": "PLN" };

function num(s: string, k?: string): number | undefined {
  const cleaned = s.replace(/[,\s]/g, "");
  let v = parseFloat(cleaned);
  if (!isFinite(v)) return undefined;
  if (k && /k/i.test(k)) v *= 1000;
  return v;
}

function periodNear(text: string, idx: number, len: number): Salary["period"] | undefined {
  const w = text.slice(Math.max(0, idx - 30), idx + len + 50).toLowerCase();
  if (/\b(per|a|\/)\s*(hour|hr)\b|\bhourly\b|\/h\b/.test(w)) return "hour";
  if (/\b(per|a|\/)\s*day\b|\bdaily\b|\bday rate\b/.test(w)) return "day";
  if (/\b(per|a|\/)\s*week\b|\bweekly\b/.test(w)) return "week";
  if (/\b(per|a|\/)\s*month\b|\bmonthly\b|\bpcm\b|\bp\.m\./.test(w)) return "month";
  if (/\b(per|a|\/)\s*(year|annum)\b|\bannual(ly)?\b|\bp\.?a\.?\b|\byearly\b|\bper yr\b/.test(w)) return "year";
  return undefined;
}

/** Extract an explicitly stated salary. Never estimates. */
export function extractSalary(text: string): Salary {
  const sym = "AED|USD|EUR|GBP|SGD|AUD|CAD|CHF|SEK|NOK|DKK|INR|SAR|QAR|OMR|BHD|KWD|NZD|MYR|PLN|\\$|€|£|₹";
  const amt = "\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?";
  const pre = new RegExp(`(${sym})\\s?(${amt})\\s?(k)?\\s?(?:-|–|—|to)\\s?(?:(?:${sym})\\s?)?(${amt})\\s?(k)?`, "i");
  const post = new RegExp(`(${amt})\\s?(k)?\\s?(?:-|–|—|to)\\s?(${amt})\\s?(k)?\\s?(${sym})\\b`, "i");
  const single = new RegExp(`(${sym})\\s?(${amt})\\s?(k)?(?!\\s?(?:-|–|—|to)\\s?\\d)`, "i");
  const plausible = (v: number, period?: Salary["period"]) => (period === "hour" ? v >= 5 && v <= 2000 : period === "day" ? v >= 30 && v <= 20000 : period ? v >= 500 : v >= 8000);
  let m = pre.exec(text);
  if (m) {
    const a = num(m[2], m[3]), b = num(m[4], m[5]);
    const period = periodNear(text, m.index, m[0].length);
    if (a && b && plausible(a, period) && b >= a) return { min: a, max: b, currency: CUR[m[1].toLowerCase()], period, status: "confirmed", quote: snippetAround(text, m.index, m[0].length, 60) };
  }
  m = post.exec(text);
  if (m) {
    const a = num(m[1], m[2]), b = num(m[3], m[4]);
    const period = periodNear(text, m.index, m[0].length);
    if (a && b && plausible(a, period) && b >= a) return { min: a, max: b, currency: CUR[m[5].toLowerCase()], period, status: "confirmed", quote: snippetAround(text, m.index, m[0].length, 60) };
  }
  m = single.exec(text);
  if (m) {
    const a = num(m[2], m[3]);
    const period = periodNear(text, m.index, m[0].length);
    if (a && period && plausible(a, period) && !/\b(revenue|funding|raised|billion|million|valuation|bonus|equity)\b/i.test(text.slice(Math.max(0, m.index - 40), m.index + 30)))
      return { min: a, max: a, currency: CUR[m[1].toLowerCase()], period, status: "confirmed", quote: snippetAround(text, m.index, m[0].length, 60) };
  }
  return { status: "unverified" };
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
function monthIdx(s: string): number {
  const k = s.toLowerCase().slice(0, 3);
  return MONTHS.findIndex((m) => m.startsWith(k));
}
function toIso(y: number, m: number, d: number): string | undefined {
  if (y < 2000 || y > 2100 || m < 0 || m > 11 || d < 1 || d > 31) return undefined;
  const dt = new Date(Date.UTC(y, m, d));
  if (dt.getUTCMonth() !== m) return undefined;
  return dt.toISOString().slice(0, 10);
}

/** Only unambiguous date forms are parsed. 03/04/2027 style dates are ignored on purpose. */
export function extractDeadline(text: string): { date?: string; quote?: string } {
  const cue = /(?:closing date|close[sd]? (?:on|date)|closes?|deadline|apply (?:by|before)|applications? (?:close|due|must be (?:received|submitted) by)|application deadline|last date|due (?:by|date)|submit(?:ted)? by|until)\s*[:\-–]?\s*(?:on\s+)?(?:the\s+)?/gi;
  let m: RegExpExecArray | null;
  while ((m = cue.exec(text))) {
    const rest = text.slice(m.index + m[0].length, m.index + m[0].length + 40);
    let r = /^(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([A-Za-z]{3,9})\.?,?\s+(\d{4})/.exec(rest);
    if (r && monthIdx(r[2]) >= 0) { const d = toIso(+r[3], monthIdx(r[2]), +r[1]); if (d) return { date: d, quote: snippetAround(text, m.index, m[0].length + r[0].length, 40) }; }
    r = /^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/.exec(rest);
    if (r && monthIdx(r[1]) >= 0) { const d = toIso(+r[3], monthIdx(r[1]), +r[2]); if (d) return { date: d, quote: snippetAround(text, m.index, m[0].length + r[0].length, 40) }; }
    r = /^(\d{4})-(\d{2})-(\d{2})/.exec(rest);
    if (r) { const d = toIso(+r[1], +r[2] - 1, +r[3]); if (d) return { date: d, quote: snippetAround(text, m.index, m[0].length + r[0].length, 40) }; }
  }
  return {};
}

const UNIT = (u: string) => (/^w/i.test(u) ? 7 : 1);
export function extractRotation(text: string): Rotation | undefined {
  let m = /(\d{1,2})\s*(days?|weeks?|d|w)?\s*on\s*(?:[\/,&\-–]|and)?\s*(\d{1,2})\s*(days?|weeks?|d|w)?\s*off/i.exec(text);
  if (m) {
    const u1 = m[2] ?? m[4] ?? "days", u2 = m[4] ?? m[2] ?? "days";
    const on = +m[1] * UNIT(u1), off = +m[3] * UNIT(u2);
    if (on > 0 && on <= 120 && off > 0 && off <= 120) return { onDays: on, offDays: off, label: `${on} on / ${off} off`, status: "confirmed", quote: snippetAround(text, m.index, m[0].length, 50) };
  }
  m = /\b(\d{1,2})\s*\/\s*(\d{1,2})\s*(?:day\s*)?(?:rotation|roster|swing|schedule)\b/i.exec(text) || /\b(?:rotation|roster|swing)\s*(?:of|:)?\s*(\d{1,2})\s*\/\s*(\d{1,2})\b/i.exec(text);
  if (m) {
    const on = +m[1], off = +m[2];
    if (on > 0 && off > 0 && on <= 90 && off <= 90) return { onDays: on, offDays: off, label: `${on} on / ${off} off`, status: "confirmed", quote: snippetAround(text, m.index, m[0].length, 50) };
  }
  return undefined;
}

const LANGS = ["German", "French", "Dutch", "Arabic", "Spanish", "Italian", "Portuguese", "Swedish", "Norwegian", "Danish", "Finnish", "Polish", "Mandarin", "Chinese", "Japanese", "Korean", "Russian", "Turkish", "Czech"];
const CREDS: [RegExp, string][] = [
  [/\bBOSIET\b/i, "BOSIET"], [/\bSTCW\b/i, "STCW"], [/\bwhite card\b/i, "White Card"], [/\bOPITO\b/i, "OPITO"],
  [/\boffshore medical\b|\bOGUK\b/i, "Offshore medical"], [/\b(?:valid\s+)?driv(?:ing|er'?s?) licen[cs]e\b/i, "Driving licence"],
  [/\bCFA\b/, "CFA"], [/\bACCA\b/, "ACCA"], [/\bCPA\b/, "CPA"], [/\bFRM\b/, "FRM"], [/\bsecurity clearance\b/i, "Security clearance"],
  [/\bseafarer'?s? medical\b|\bENG1\b/i, "Seafarer medical"], [/\bPMP\b/, "PMP"],
];
const SENIOR_TITLE = /\b(senior|sr\.?|lead|principal|head of|director|vp|vice president|staff|chief|manager|executive|president)\b/i;

export function extractRequirements(title: string, text: string): Requirements {
  const t = `${title}\n${text}`;
  let minYears: number | undefined;
  let maxYears: number | undefined;
  const yr = /(\d{1,2})\s*\+?\s*(?:(?:-|–|to)\s*(\d{1,2})\s*)?years?(?:['’]s)?\s*(?:of\s+)?(?:[a-z\-]+\s+){0,3}?(?:experience|exp\b|background|in\s+(?:a\s+)?(?:similar|relevant|related))/gi;
  let m: RegExpExecArray | null;
  const found: number[] = [];
  while ((m = yr.exec(t))) {
    const a = +m[1]; const b = m[2] ? +m[2] : undefined;
    if (a <= 25) { found.push(a); if (b) maxYears = Math.max(maxYears ?? 0, b); }
  }
  const atLeast = /(?:at least|minimum(?: of)?|min\.?)\s*(?:of\s*)?(\d{1,2})\s*years?/gi;
  while ((m = atLeast.exec(t))) found.push(+m[1]);
  if (found.length) minYears = Math.min(...found);
  if (/\b(no (?:prior |previous )?experience (?:is )?(?:required|necessary|needed)|entry[- ]level|fresh graduates?|0-?[12] years)\b/i.test(t)) minYears = Math.min(minYears ?? 0, 0);
  let degree: Requirements["degree"] = "none";
  if (/\b(ph\.?d|doctorate)\b[^.]{0,40}\b(required|essential|must)\b/i.test(t)) degree = "phd";
  else if (/\b(master'?s?|msc|m\.sc|mba|postgraduate)\b[^.]{0,40}\b(required|essential|must|minimum)\b/i.test(t) || /\b(required|essential|must|minimum)\b[^.]{0,40}\b(master'?s|msc|mba)\b/i.test(t)) degree = "master";
  else if (/\b(bachelor'?s?|b\.?sc|b\.?a\b|undergraduate|university degree|degree)\b/i.test(t)) degree = "bachelor";
  const languages: string[] = [];
  for (const L of LANGS) {
    const re = new RegExp(`(?:fluent|native|fluency|proficien\\w*|business[- ]level|C1|C2|excellent|written and spoken)\\s+(?:in\\s+|level\\s+of\\s+)?${L}\\b|${L}\\s+(?:language\\s+)?(?:is\\s+)?(?:required|mandatory|essential|a must|fluency)|\\b${L}\\s*\\(?(?:fluent|native|C1|C2)`, "i");
    if (re.test(t) && !new RegExp(`${L}[^.]{0,40}(?:is\\s+)?(?:a\\s+)?(?:plus|advantage|nice|desirable|preferred|bonus)`, "i").test(t)) languages.push(L);
  }
  const credentials = CREDS.filter(([re]) => re.test(t)).map(([, n]) => n);
  const nat = /\b(US|U\.S\.|UK|EU|EEA|Emirati|Saudi|Qatari|Omani|Kuwaiti|Bahraini|Canadian|Australian|Singapore)\s+(?:citizens?|nationals?|passport holders?)\s*(?:only)?\b|\bmust be (?:a )?(?:citizen|national) of ([A-Z][A-Za-z ]{2,25})|\bciti?zenship (?:is )?required\b|\bnationals? of (?:an? )?(?:EU|EEA|member state)/i.exec(t);
  let seniority: Requirements["seniority"] = "unknown";
  if (/\bintern(ship)?\b|\bstagiaire\b|\bwerkstudent\b/i.test(title)) seniority = "intern";
  else if (/\b(graduate|trainee|early careers?|campus|new grad|apprentice|entry[- ]level|rotational)\b/i.test(title)) seniority = "graduate";
  else if (/\b(junior|jr\.?|associate analyst|analyst i\b|assistant)\b/i.test(title)) seniority = "junior";
  else if (SENIOR_TITLE.test(title)) seniority = /\b(lead|principal|head|director|vp|vice|chief|staff)\b/i.test(title) ? "lead" : "senior";
  else if (minYears !== undefined) seniority = minYears >= 3 ? "mid" : "junior";
  return { minYears, maxYears, degree, languages, credentials, workRightsRequired: detectWorkRightsRequired(t), nationalityRestriction: nat ? nat[0].slice(0, 80) : undefined, seniority };
}

export function isUnpaid(title: string, text: string): boolean {
  return /\b(unpaid|volunteer(?:ing)?\s+(?:role|position)|no remuneration|without (?:pay|remuneration))\b/i.test(`${title} ${text.slice(0, 1500)}`);
}

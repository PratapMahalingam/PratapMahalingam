import type { CvKind, SkillEvidence, VaultDoc } from "./types";
import { snippetAround } from "./text";
import { uid } from "./apps";

export const MAX_UPLOAD = 12 * 1024 * 1024;

const SKILL_TERMS: [string, RegExp][] = [
  ["Python", /\bpython\b/i], ["SQL", /\bsql\b/i], ["Excel", /\bexcel\b/i], ["Power BI", /\bpower ?bi\b/i], ["Tableau", /\btableau\b/i],
  ["Dataiku", /\bdataiku\b/i], ["FastAPI", /\bfastapi\b/i], ["financial modelling", /financial model|\bdcf\b|valuation/i], ["forecasting", /forecast/i],
  ["research verification", /research verification|fact[- ]check|verif(?:y|ied|ication)/i], ["AI evaluation", /ai evaluation|model evaluation|\bllm\b|rlhf|annotation|red[- ]team/i],
  ["market research", /market research|market intelligence|equity research/i], ["business analysis", /business analy/i], ["data validation", /data (?:validation|quality|cleansing)/i],
  ["stakeholder coordination", /stakeholder/i], ["RAG / knowledge graphs", /\brag\b|graphrag|knowledge graph/i], ["Machine learning", /machine learning|\bml\b/i],
];
const QUAL: [string, RegExp][] = [
  ["MBA", /\bMBA\b[^.\n]{0,80}/i], ["BBA", /\bBBA\b[^.\n]{0,80}/i], ["IELTS", /\bIELTS\b[^.\n]{0,60}/i],
  ["Health Informatics coursework", /health informatics[^.\n]{0,60}/i], ["GPA / grade", /\b(?:GPA|CGPA)\b[^.\n]{0,30}/i],
  ["Virtual simulation", /virtual (?:experience|simulation|internship)[^.\n]{0,60}/i], ["Certification", /\bcertificat(?:e|ion)\b[^.\n]{0,70}/i],
];

export function guessKind(name: string): CvKind {
  const n = name.toLowerCase();
  if (/europass/.test(n)) return "Europass CV";
  if (/green/.test(n)) return "Green CV";
  if (/uae|gulf|master/.test(n)) return "UAE Master CV";
  if (/cover|letter/.test(n)) return "Cover letter";
  if (/transcript|marksheet|grade/.test(n)) return "Academic transcript";
  if (/certif|diploma|ielts|degree/.test(n)) return "Certificate";
  if (/cv|resume|résumé/.test(n)) return "Role-specific CV";
  return "Other";
}

export function extractSkills(text: string): SkillEvidence[] {
  const out: SkillEvidence[] = [];
  for (const [skill, re] of SKILL_TERMS) { const m = re.exec(text); if (m) out.push({ skill, snippet: snippetAround(text, m.index, m[0].length, 70) }); }
  return out;
}
export function extractQualifications(text: string) {
  const out: { label: string; snippet: string }[] = [];
  for (const [label, re] of QUAL) { const m = re.exec(text); if (m) out.push({ label, snippet: snippetAround(text, m.index, m[0].length, 40) }); }
  return out;
}

async function sniff(file: File): Promise<"pdf" | "docx" | "text" | "unknown"> {
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const ascii = String.fromCharCode(...head);
  if (ascii.startsWith("%PDF-")) return "pdf";
  if (head[0] === 0x50 && head[1] === 0x4b && /\.docx$/i.test(file.name)) return "docx";
  if (/\.(txt|md)$/i.test(file.name) && !head.includes(0)) return "text";
  return "unknown";
}

export async function fileToText(file: File): Promise<string> {
  if (file.size > MAX_UPLOAD) throw new Error("File is larger than 12 MB.");
  const kind = await sniff(file);
  if (kind === "unknown") throw new Error("Only PDF, DOCX, TXT or MD files are accepted (and the file contents must match).");
  if (kind === "text") return (await file.text()).slice(0, 400_000);
  const buf = await file.arrayBuffer();
  if (kind === "docx") {
    const mammoth = (await import("mammoth/mammoth.browser")).default;
    const r = await mammoth.extractRawText({ arrayBuffer: buf });
    return r.value.slice(0, 400_000);
  }
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), disableFontFace: true }).promise;
  let text = "";
  for (let i = 1; i <= Math.min(doc.numPages, 40); i++) {
    const page = await doc.getPage(i);
    const c = await page.getTextContent();
    text += c.items.map((it) => ("str" in it ? it.str : "")).join(" ") + "\n";
  }
  return text.slice(0, 400_000);
}

export async function fileToDoc(file: File, kind?: CvKind): Promise<VaultDoc> {
  const text = await fileToText(file);
  return { id: uid("doc"), name: file.name.replace(/[^\w.\- ()]/g, "_").slice(0, 120), kind: kind ?? guessKind(file.name), mime: file.type || "application/octet-stream", size: file.size, addedAt: new Date().toISOString(), text, blob: file, skills: extractSkills(text), qualifications: extractQualifications(text), tags: [] };
}

export function skillEvidenceMap(docs: VaultDoc[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const d of docs) for (const s of d.skills) if (!m.has(s.skill.toLowerCase())) m.set(s.skill.toLowerCase(), `“${s.snippet}” — ${d.name}`);
  return m;
}

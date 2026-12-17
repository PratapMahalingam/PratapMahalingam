import { type Application, type Opportunity, type Stage, STAGES } from "./types";
import { normaliseCompany } from "./text";

export const uid = (p = "id") => `${p}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function newApplication(o: Pick<Opportunity, "id" | "title" | "company" | "companyKey">, stage: Stage = "Discovered", now = new Date().toISOString()): Application {
  return { id: uid("app"), oppId: o.id, title: o.title, company: o.company, companyKey: o.companyKey, stage, createdAt: now, updatedAt: now, appliedAt: stage === "Applied" ? now : undefined, history: [{ at: now, to: stage, note: "Created" }], notes: "", attachments: [], rev: 0 };
}

export function manualApplication(title: string, company: string, stage: Stage = "Discovered", now = new Date().toISOString()): Application {
  return newApplication({ id: "", title: title.trim(), company: company.trim(), companyKey: normaliseCompany(company) }, stage, now);
}

/** An active application for the same posting, or the same company+title, blocks a duplicate. */
export function findDuplicate(apps: Application[], cand: { oppId?: string; title: string; company: string }): Application | undefined {
  const ck = normaliseCompany(cand.company), tk = norm(cand.title);
  return apps.find((a) => a.stage !== "Archived" && ((cand.oppId && a.oppId === cand.oppId) || (a.companyKey === ck && norm(a.title) === tk)));
}

export function moveStage(a: Application, to: Stage, note?: string, now = new Date().toISOString()): Application {
  if (a.stage === to) return a;
  return { ...a, stage: to, updatedAt: now, appliedAt: to === "Applied" && !a.appliedAt ? now : a.appliedAt, history: [...a.history, { at: now, from: a.stage, to, note }] };
}

export const ACTIVE_STAGES: Stage[] = ["Discovered", "Shortlisted", "Preparing", "Ready to apply", "Applied", "Assessment", "Interview", "Final interview", "Offer"];
export const SUBMITTED_STAGES: Stage[] = ["Applied", "Assessment", "Interview", "Final interview", "Offer", "Rejected"];
export const stageIndex = (s: Stage) => STAGES.indexOf(s);

/** Has this application ever reached `stage` or beyond (on the main path)? Used for conversion. */
export function reached(a: Application, stage: Stage): boolean {
  const path: Stage[] = ["Applied", "Assessment", "Interview", "Final interview", "Offer"];
  const target = path.indexOf(stage);
  if (target < 0) return false;
  return a.history.some((h) => path.indexOf(h.to) >= target) || path.indexOf(a.stage) >= target;
}

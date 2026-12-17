import { TARGET_TITLES } from "./profile";

const OUT = /\b(senior|sr\.?|principal|director|vp\b|vice president|head of|chief|staff (?:engineer|scientist)|lead (?:engineer|developer|scientist)|engineering manager|software engineer|backend|frontend|front-end|back-end|full[- ]?stack|devops|sre\b|site reliability|security engineer|mechanical|electrical engineer|firmware|embedded|sales (?:director|manager)|account executive|recruiter|talent partner|counsel|attorney|nurse|physician|driver|technician)\b/i;
const IN = /(analyst|analytics|data|research|financ|strategy|strateg|consult|associate|graduate|trainee|intern|coordinator|operations|risk|compliance|kyc|aml|fraud|pricing|trading|trader|market|insight|administrator|assistant|junior|evaluation|evaluator|business|product (?:analyst|operations)|program(?:me)? (?:coordinator|analyst)|ai (?:trainer|research)|annotation|account(?:ing|ant)|audit|credit|revenue|commercial|logistics|supply chain|procurement|bi\b|intelligence|economist|guest services|crew|camp|site admin|offshore|marine|vessel|clerk|officer)/i;

export function isRelevantTitle(title: string): boolean {
  if (OUT.test(title) && !/\bgraduate|trainee|junior|intern/i.test(title)) return false;
  if (TARGET_TITLES.some((t) => title.toLowerCase().includes(t.toLowerCase()))) return true;
  return IN.test(title);
}

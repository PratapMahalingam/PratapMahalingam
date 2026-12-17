import type { Opportunity, Salary } from "./types";

export function salaryText(s: Salary): string {
  if (s.status === "unverified" || (s.min == null && s.max == null)) return "Not stated";
  const f = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 0 });
  const range = s.min != null && s.max != null && s.min !== s.max ? `${f(s.min)}–${f(s.max)}` : f((s.min ?? s.max)!);
  return `${s.currency ?? ""} ${range}${s.period ? ` per ${s.period}` : ""}`.trim();
}
export function placeText(o: Pick<Opportunity, "city" | "country" | "locationText" | "remote" | "remoteScope">): string {
  const p = [o.city, o.country].filter(Boolean).join(", ");
  const base = p || o.locationText || "Location not stated";
  return o.remote === "yes" ? `${base}${base.toLowerCase().includes("remote") ? "" : " · Remote"}${o.remoteScope ? ` (${o.remoteScope})` : ""}` : base;
}
export function ago(iso?: string, now = Date.now()): string {
  if (!iso) return "never";
  const s = Math.max(0, (now - +new Date(iso)) / 1000);
  if (s < 90) return "just now"; if (s < 3600) return `${Math.round(s / 60)} min ago`; if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  const d = Math.round(s / 86400); return d < 31 ? `${d} day${d > 1 ? "s" : ""} ago` : new Date(iso).toLocaleDateString("en-GB", { dateStyle: "medium" });
}
export function freshness(iso?: string, now = Date.now()): { label: string; tone: "ok" | "warn" | "old" } {
  if (!iso) return { label: "Never verified", tone: "old" };
  const h = (now - +new Date(iso)) / 3600_000;
  if (h < 24) return { label: "Fresh · verified " + ago(iso, now), tone: "ok" };
  if (h < 24 * 4) return { label: "Verified " + ago(iso, now), tone: "warn" };
  return { label: "Stale · verified " + ago(iso, now), tone: "old" };
}
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";
export const SRC_LABEL: Record<string, string> = { greenhouse: "Greenhouse", lever: "Lever", ashby: "Ashby", smartrecruiters: "SmartRecruiters", workable: "Workable", personio: "Personio", rss: "RSS feed", workday: "Workday", oracle: "Oracle Careers", successfactors: "SAP SuccessFactors", manual: "Entered by you", tracked: "Your tracked list" };
export function sourceQuality(o: Opportunity): { label: string; detail: string } {
  if (o.origin === "tracked") return { label: o.tracked?.verification === "verified-open" ? "Official feed (verified)" : o.sourceId === "tracked" ? "Official page (manual read)" : "Unverified", detail: o.tracked?.detail ?? "" };
  if (o.origin === "manual") return { label: "Entered by you", detail: "Not machine-verified." };
  return { label: `Official employer feed · ${SRC_LABEL[o.sourceType] ?? o.sourceType}`, detail: "Fetched from the employer's own applicant-tracking board." };
}
export const googleSearchUrl = (q: string) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;

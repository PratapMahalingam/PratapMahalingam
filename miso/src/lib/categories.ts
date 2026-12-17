import type { MatchResult, Opportunity } from "./types";
import { EUROPE } from "./profile";

export interface Category { slug: string; n: number; label: string; blurb: string; icon: string; test: (o: Opportunity, m: MatchResult) => boolean; link?: string }
const has = (c: string) => (o: Opportunity) => o.category.includes(c);

export const CATEGORIES: Category[] = [
  { slug: "recommended", n: 1, label: "Recommended for you", blurb: "Ranked by fit, with eligibility checked first.", icon: "Sparkles", test: (o, m) => m.eligibility !== "ineligible" && o.status !== "closed" && (o.origin !== "tracked" || o.tracked?.verification === "verified-open") },
  { slug: "uae", n: 2, label: "UAE jobs", blurb: "Dubai, Abu Dhabi and the rest of the Emirates.", icon: "Building2", test: has("uae") },
  { slug: "europe", n: 3, label: "European jobs", blurb: "From Dublin to Warsaw.", icon: "Landmark", test: (o) => !!o.country && EUROPE.includes(o.country) },
  { slug: "remote", n: 4, label: "Worldwide remote", blurb: "Remote roles that might be open from India. Check each posting.", icon: "Globe2", test: (o) => o.remote === "yes" && !["Americas", "UK", "Europe", "EMEA"].includes(o.remoteScope ?? "") },
  { slug: "sponsored", n: 5, label: "Visa-sponsored", blurb: "Only where the posting itself confirms sponsorship.", icon: "BadgeCheck", test: (o) => o.sponsorship.status === "confirmed" },
  { slug: "relocation", n: 6, label: "Relocation-supported", blurb: "Relocation help stated in the posting.", icon: "PlaneTakeoff", test: (o) => o.relocation.status === "confirmed" },
  { slug: "fifo", n: 7, label: "FIFO & rotational", blurb: "Fly-in fly-out and fixed rotations, with a pay calculator.", icon: "CalendarRange", test: has("fifo"), link: "/fifo" },
  { slug: "offshore", n: 8, label: "Offshore", blurb: "Platforms, vessels and offshore support. Flights are never assumed.", icon: "Anchor", test: has("offshore") },
  { slug: "cruise", n: 9, label: "Cruise & shipboard", blurb: "Guest services, crew coordination, shipboard finance.", icon: "Ship", test: has("cruise") },
  { slug: "graduate", n: 10, label: "Graduate programmes", blurb: "Early-career schemes and programmes.", icon: "GraduationCap", test: has("graduate") },
  { slug: "mgmt-trainee", n: 11, label: "Management trainee", blurb: "Rotational and leadership programmes.", icon: "Route", test: has("mgmt-trainee") },
  { slug: "scholarship", n: 12, label: "Fully funded scholarships", blurb: "Programmes and fellowships. Add your own to track.", icon: "Award", test: has("scholarship") },
  { slug: "erasmus", n: 13, label: "Erasmus Mundus", blurb: "Joint Master's programmes you track.", icon: "Languages", test: has("erasmus") },
  { slug: "intl-org", n: 14, label: "International organisations", blurb: "CERN, UN agencies, development banks.", icon: "Flag", test: has("intl-org") },
  { slug: "research", n: 15, label: "Research opportunities", blurb: "Research analyst and fellow roles.", icon: "Microscope", test: has("research") },
  { slug: "internship", n: 16, label: "Paid internships & fellowships", blurb: "Unpaid positions are excluded.", icon: "Briefcase", test: has("internship") },
  { slug: "nextgen", n: 17, label: "Next-generation industries", blurb: "Space, carbon, compute, maritime intelligence and more.", icon: "Rocket", test: has("nextgen") },
  { slug: "hidden", n: 18, label: "Hidden opportunities", blurb: "Smaller employers (40 or fewer openings). Competition is unknown, not low.", icon: "Telescope", test: has("hidden") },
  { slug: "accommodation", n: 19, label: "Accommodation & meals", blurb: "Where the posting states housing or food.", icon: "BedDouble", test: has("accommodation") },
  { slug: "saved", n: 20, label: "Saved", blurb: "Everything you've bookmarked.", icon: "Bookmark", test: (o) => !!o.saved && !o.archived },
  { slug: "tracked", n: 0, label: "Previously tracked", blurb: "Your earlier list, with the verification result for each.", icon: "ListChecks", test: (o) => o.origin === "tracked" },
  { slug: "all", n: 0, label: "Everything", blurb: "All stored opportunities.", icon: "Layers", test: () => true },
];
export const catBySlug = (s: string) => CATEGORIES.find((c) => c.slug === s);
export const OTHER_SECTIONS = [
  { n: 21, label: "My applications", href: "/applications", icon: "KanbanSquare", blurb: "Kanban, reminders and history." },
  { n: 22, label: "Interview preparation", href: "/interview", icon: "Mic", blurb: "Practise with questions drawn from your projects." },
  { n: 23, label: "CV vault", href: "/vault", icon: "FolderLock", blurb: "Private CVs, evidence and tailored drafts." },
  { n: 24, label: "Skills development", href: "/skills", icon: "TrendingUp", blurb: "Gaps ranked from real postings." },
  { n: 25, label: "Eligibility checker", href: "/eligibility", icon: "ShieldCheck", blurb: "Run the mandatory checks on any role." },
];

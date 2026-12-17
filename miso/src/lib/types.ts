export type Evidence = "confirmed" | "conditional" | "unverified" | "unavailable" | "expired";

export interface Fact<T = string> {
  status: Evidence;
  value?: T;
  /** Verbatim snippet from the source text that justifies the status. */
  quote?: string;
}

export type Origin = "live" | "tracked" | "manual";
export type SourceType =
  | "greenhouse" | "lever" | "ashby" | "smartrecruiters" | "workable" | "personio" | "rss"
  | "workday" | "oracle" | "successfactors" | "manual" | "tracked";

export interface Salary {
  min?: number;
  max?: number;
  currency?: string;
  period?: "hour" | "day" | "week" | "month" | "year";
  status: Evidence;
  quote?: string;
}

export interface Rotation {
  onDays: number;
  offDays: number;
  label: string;
  status: Evidence;
  quote?: string;
}

export interface Requirements {
  minYears?: number;
  maxYears?: number;
  degree?: "none" | "bachelor" | "master" | "phd";
  languages: string[]; // non-English mandatory languages
  credentials: string[]; // e.g. BOSIET, STCW
  workRightsRequired: boolean;
  nationalityRestriction?: string;
  seniority: "intern" | "graduate" | "junior" | "mid" | "senior" | "lead" | "unknown";
}

export interface Opportunity {
  id: string;
  origin: Origin;
  sourceType: SourceType;
  sourceId: string; // e.g. "greenhouse:canonical"
  externalId?: string;
  title: string;
  company: string;
  companyKey: string;
  country?: string;
  city?: string;
  locationText: string;
  remote: "yes" | "no" | "unknown";
  remoteScope?: string;
  industry: string;
  employmentType?: string;
  description: string; // sanitised plain text
  requirements: Requirements;
  salary: Salary;
  sponsorship: Fact;
  relocation: Fact;
  accommodation: Fact;
  meals: Fact;
  flights: Fact;
  transport: Fact;
  insurance: Fact;
  rotation?: Rotation;
  deadline?: string; // ISO date
  deadlineStatus: Evidence;
  postedAt?: string;
  lastVerified?: string;
  applyUrl?: string;
  category: string[]; // category slugs this fits
  industries: string[]; // next-gen industry slugs
  status: "open" | "closed" | "unknown";
  missingSince?: string;
  // user state
  saved?: boolean;
  archived?: boolean;
  notes?: string;
  compare?: boolean;
  boardSize?: number;
  programme?: Record<string, string>;
  firstSeen: string;
  seenAfterLastVisit?: boolean;
  tracked?: { requested: string; verification: "verified-open" | "verified-closed" | "not-found-on-feed" | "no-public-feed" | "pending" | "applied-by-user"; checkedAt?: string; detail?: string; sourceUrl?: string };
}

export type Stage =
  | "Discovered" | "Shortlisted" | "Preparing" | "Ready to apply" | "Applied" | "Assessment"
  | "Interview" | "Final interview" | "Offer" | "Rejected" | "Withdrawn" | "Archived";

export const STAGES: Stage[] = [
  "Discovered", "Shortlisted", "Preparing", "Ready to apply", "Applied", "Assessment",
  "Interview", "Final interview", "Offer", "Rejected", "Withdrawn", "Archived",
];

export interface StageEvent { at: string; from?: Stage; to: Stage; note?: string }

export interface Application {
  id: string;
  oppId?: string; // may be null for manual applications with no stored opportunity
  title: string;
  company: string;
  companyKey: string;
  stage: Stage;
  createdAt: string;
  updatedAt: string;
  appliedAt?: string;
  history: StageEvent[];
  notes: string;
  followUpAt?: string;
  interviewAt?: string;
  recruiter?: { name?: string; email?: string; phone?: string; linkedin?: string };
  cvId?: string;
  cvVersion?: string;
  coverLetter?: string;
  attachments: string[]; // names of vault documents
  evidence?: string; // user-supplied proof of application
  rev: number; // concurrent update guard
}

export interface Reminder { id: string; oppId?: string; appId?: string; at: string; text: string; done: boolean }

export type CvKind = "Europass CV" | "Green CV" | "UAE Master CV" | "Role-specific CV" | "Cover letter" | "Certificate" | "Academic transcript" | "Portfolio link" | "Other";

export interface SkillEvidence { skill: string; snippet: string }
export interface VaultDoc {
  id: string;
  name: string;
  kind: CvKind;
  mime: string;
  size: number;
  addedAt: string;
  text: string; // extracted text (local only)
  blob?: Blob; // original file (local only)
  skills: SkillEvidence[];
  qualifications: { label: string; snippet: string }[];
  link?: string;
  tags: string[];
}

export interface Settings {
  theme: "system" | "dark" | "light";
  tanglish: boolean;
  voiceMode: "device" | "openai" | "alt";
  voiceName?: string;
  rate: number;
  pitch: number;
  volume: number;
  captions: boolean;
  autoSpeak: boolean;
  miniMiso: boolean;
  accessToken?: string;
  lastVisit?: string;
  prevVisit?: string;
  lastRefresh?: string;
  sources: SourceConfig[];
  hideIneligible: boolean;
  ieltsDate: string;
}

export interface SourceConfig {
  id: string; // type:token
  type: SourceType;
  token: string;
  company: string;
  enabled: boolean;
  custom?: boolean;
}

export interface SourceHealth {
  id: string;
  ok: boolean;
  status: "ok" | "error" | "not-found" | "rate-limited" | "pending" | "unsupported";
  message?: string;
  count?: number;
  lastAttempt: string;
  lastSuccess?: string;
  latencyMs?: number;
  attempts?: number;
}

export interface ScoreComponent { key: string; label: string; weight: number; score: number; evidence: string[]; }
export type Classification =
  | "Excellent match" | "Strong match" | "Potential match" | "Stretch opportunity"
  | "Eligibility uncertain" | "Currently ineligible" | "Closed";

export interface EligibilityCheck { key: string; label: string; result: "pass" | "fail" | "uncertain" | "info"; detail: string; mandatory: boolean }
export interface MatchResult {
  score: number; // 0-100 weighted fit score — NOT a hiring probability
  components: ScoreComponent[];
  evidenceConfidence: number; // 0-100
  eligibility: "eligible" | "uncertain" | "ineligible";
  checks: EligibilityCheck[];
  classification: Classification;
  recommendedCv?: { id?: string; name: string; reason: string };
  matching: { skill: string; evidence: string }[];
  missing: string[];
  mandatory: string[];
  preferred: string[];
  reasonsFor: string[];
  reasonsAgainst: string[];
  prep: string[];
}

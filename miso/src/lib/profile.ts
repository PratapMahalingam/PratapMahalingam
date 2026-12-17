/**
 * Pratap Mahalingam's profile, transcribed from the brief supplied with the project.
 * IMPORTANT: the two CV files referred to in the brief were NOT available when MISO was built.
 * Everything below is therefore "from brief" until you upload your CVs to the CV Vault, which
 * then attaches verbatim evidence to each skill. Nothing here is invented beyond the brief.
 */
export type ExperienceKind = "employment" | "training" | "volunteering" | "simulation" | "membership" | "academic-project";

export interface ExperienceItem {
  title: string;
  org: string;
  kind: ExperienceKind;
  detail?: string;
}

export const PROFILE = {
  name: "Pratap Mahalingam",
  firstName: "Pratap",
  nationality: "Indian",
  location: "India",
  availability: "Immediate",
  relocate: true,
  needsSponsorship: true,
  languages: ["English", "Tamil"],
  education: [
    { degree: "MBA in Artificial Intelligence and Business Analytics", school: "Middlesex University Dubai", result: "Merit", year: 2026, level: "master" as const },
    { degree: "BBA in Finance and Business Analytics", school: "SRM Institute of Science and Technology", result: "7.91/10", year: undefined, level: "bachelor" as const },
    { degree: "Graduate coursework in Health Informatics (9 credits, degree incomplete)", school: "Michigan Technological University", result: "GPA 4.0/4.0", year: undefined, level: "coursework" as const },
  ],
  experience: [
    { title: "AI Research Contributor", org: "Mercor", kind: "employment" },
    { title: "Data Science and AI Trainee", org: "University of Tokyo, Matsuo-Iwasawa Lab", kind: "training" },
    { title: "Investment Banking Virtual Simulation", org: "J.P. Morgan", kind: "simulation" },
    { title: "Placement Cell Volunteer", org: "—", kind: "volunteering" },
    { title: "Entrepreneurship Club Member", org: "—", kind: "membership" },
  ] as ExperienceItem[],
  projects: [
    { name: "Fintech Fraud Monitor", tags: ["fraud", "python", "analytics"] },
    { name: "FlightGuard AI", tags: ["ai", "aviation", "safety"] },
    { name: "BioMed GraphRAG", tags: ["ai", "rag", "healthcare"] },
    { name: "Economics of Cybercrime", tags: ["research", "cyber", "economics"] },
    { name: "Sony Equity Research", tags: ["equity research", "valuation", "finance"] },
    { name: "Financial forecasting models", tags: ["forecasting", "finance", "excel"] },
  ],
  skills: [
    "Python", "SQL", "Excel", "Power BI", "Tableau", "Dataiku", "FastAPI",
    "financial modelling", "forecasting", "research verification", "AI evaluation",
    "market research", "business analysis", "data validation", "stakeholder coordination",
  ],
  ielts: { overall: 6.5, module: "Academic", completed: "2024-07", validityYears: 2 },
  /** Years of paid, full-time professional experience. Brief lists no full-time role, so 0 is the safe assumption. */
  paidFullTimeYears: 0,
};

export const TARGET_TITLES = [
  "Data Analyst", "Business Analyst", "Financial Analyst", "Research Analyst", "Risk Analyst",
  "Market Intelligence Analyst", "Investment Analyst", "Commercial Analyst", "Product Analyst",
  "Operations Analyst", "Junior AI Analyst", "AI Research Contributor", "Business Intelligence Analyst",
  "Fraud Analyst", "Compliance Analyst", "KYC Analyst", "Credit Analyst", "Pricing Analyst",
  "Revenue Analyst", "Trading Analyst", "Energy Market Analyst", "Logistics Analyst",
  "Supply Chain Analyst", "Junior Consultant", "Strategy Analyst", "Graduate Associate",
  "Customer Insights Analyst", "Project Coordinator", "Finance Assistant", "Site Administrator",
  "Offshore Administrator", "Camp Administrator", "Vessel Data Analyst", "Marine Operations Coordinator",
  "Crew Coordinator", "Shipboard Finance Assistant", "Guest Services Officer",
];

export const PRIORITY_COUNTRIES = [
  "United Arab Emirates", "Saudi Arabia", "Qatar", "Oman", "Bahrain", "Kuwait", "Singapore", "Malaysia",
  "Netherlands", "Germany", "Ireland", "Luxembourg", "Finland", "Sweden", "Denmark", "Norway",
  "Switzerland", "Austria", "Belgium", "France", "Portugal", "United Kingdom", "Australia", "New Zealand", "Canada",
];

export const EUROPE = [
  "Netherlands", "Germany", "Ireland", "Luxembourg", "Finland", "Sweden", "Denmark", "Norway", "Switzerland",
  "Austria", "Belgium", "France", "Portugal", "United Kingdom", "Spain", "Italy", "Poland", "Czechia",
  "Estonia", "Latvia", "Lithuania", "Greece", "Hungary", "Romania", "Bulgaria", "Croatia", "Iceland", "Malta", "Cyprus", "Slovakia", "Slovenia",
];
export const GULF = ["United Arab Emirates", "Saudi Arabia", "Qatar", "Oman", "Bahrain", "Kuwait"];

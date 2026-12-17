export interface Industry { slug: string; label: string; keywords: string[] }

/** Next-generation industry taxonomy. Keywords are matched against title + description of REAL postings only. */
export const INDUSTRIES: Industry[] = [
  { slug: "satellite-insurance", label: "Satellite insurance", keywords: ["satellite insurance", "space insurance", "space risk"] },
  { slug: "space-analytics", label: "Space risk analytics & economics", keywords: ["space economics", "space industry", "space risk", "orbital", "launch market", "new space"] },
  { slug: "earth-observation", label: "Earth observation & satellite intelligence", keywords: ["earth observation", "satellite imagery", "satellite data", "remote sensing", "satellite market"] },
  { slug: "subsea-cables", label: "Undersea cable intelligence", keywords: ["submarine cable", "subsea cable", "undersea cable", "subsea telecom"] },
  { slug: "battery-storage", label: "Battery storage trading", keywords: ["battery storage", "bess", "energy storage", "battery trading"] },
  { slug: "power-markets", label: "Electricity market analytics", keywords: ["electricity market", "power market", "power trading", "energy trading", "day-ahead", "intraday", "energy market", "gas market", "lng"] },
  { slug: "carbon", label: "Carbon markets", keywords: ["carbon market", "carbon credit", "emissions trading", "carbon offset", "eua", "voluntary carbon"] },
  { slug: "hydrogen", label: "Hydrogen economics", keywords: ["hydrogen", "electrolyser", "electrolyzer", "green hydrogen"] },
  { slug: "critical-minerals", label: "Critical minerals & rare earths", keywords: ["critical mineral", "rare earth", "lithium", "cobalt", "urban mining", "battery metals", "mining market"] },
  { slug: "semiconductors", label: "Semiconductor intelligence", keywords: ["semiconductor", "chip market", "lithography", "wafer", "foundry"] },
  { slug: "ai-compute", label: "AI compute & GPU economics", keywords: ["gpu", "ai compute", "compute capacity", "ai infrastructure", "compute pricing", "inference cost"] },
  { slug: "data-centres", label: "Data centre economics", keywords: ["data centre", "data center", "datacenter", "colocation", "hyperscale"] },
  { slug: "ai-eval-governance", label: "AI evaluation & governance", keywords: ["ai evaluation", "model evaluation", "ai governance", "ai safety", "red team", "ai policy", "responsible ai", "llm evaluation", "ai trainer", "data annotation"] },
  { slug: "maritime", label: "Maritime & shipping intelligence", keywords: ["maritime", "shipping", "vessel", "ais data", "ais tracking", "dry bulk", "tanker", "freight market", "ship tracking", "port operations", "container port", "chartering"] },
  { slug: "autonomous-maritime", label: "Autonomous maritime economics", keywords: ["autonomous vessel", "autonomous ship", "unmanned vessel", "autonomous maritime"] },
  { slug: "biotech-health", label: "Biotech & healthcare analytics", keywords: ["biotech", "pharma commercial", "healthcare analytics", "health informatics", "clinical data", "life sciences", "healthcare data"] },
  { slug: "climate-cat", label: "Climate risk & catastrophe modelling", keywords: ["climate risk", "catastrophe model", "cat model", "natural catastrophe", "climate analytics", "physical risk"] },
  { slug: "cyber", label: "Cyber insurance & cybercrime economics", keywords: ["cyber insurance", "cyber risk", "cybercrime", "cyber threat intelligence", "fraud analytics"] },
  { slug: "digital-assets", label: "Digital asset risk", keywords: ["digital asset", "crypto", "blockchain analytics", "defi", "stablecoin"] },
  { slug: "alt-data", label: "Alternative data research", keywords: ["alternative data", "alt data", "data sourcing", "data partnerships"] },
  { slug: "geospatial", label: "Geospatial intelligence", keywords: ["geospatial", "gis", "location intelligence", "mapping data"] },
  { slug: "commodities", label: "Commodity intelligence", keywords: ["commodit", "agri market", "metals market", "oil market", "price reporting"] },
  { slug: "water", label: "Water economics", keywords: ["water economics", "water utility", "water risk", "desalination"] },
  { slug: "arctic", label: "Arctic logistics", keywords: ["arctic", "polar", "northern sea route", "ice class"] },
  { slug: "aviation-safety", label: "Aviation safety analytics", keywords: ["aviation safety", "flight data", "aviation analytics", "airline operations", "safety data"] },
];

const esc = (k: string) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const RX = new Map<string, RegExp>();
/** Keyword must start at a word boundary ("support" must never match "port"); short keywords must also end at one. */
function kwRegex(k: string): RegExp {
  let r = RX.get(k);
  if (!r) { r = new RegExp(`(?<![a-z0-9])${esc(k)}${k.length <= 5 ? "(?![a-z0-9])" : ""}`); RX.set(k, r); }
  return r;
}
export function detectIndustries(text: string): string[] {
  const t = text.toLowerCase();
  return INDUSTRIES.filter((i) => i.keywords.some((k) => kwRegex(k).test(t))).map((i) => i.slug);
}

export function primaryIndustry(text: string): string {
  const hit = detectIndustries(text)[0];
  if (hit) return INDUSTRIES.find((i) => i.slug === hit)!.label;
  const t = text.toLowerCase();
  const generic: [RegExp, string][] = [
    [/\b(bank|banking|investment|asset management|insurance|fintech|payments|trading|brokerage|credit)\b/, "Financial services"],
    [/\b(software|saas|cloud|platform|engineering|developer|data science|machine learning|ai)\b/, "Technology"],
    [/\b(energy|oil|gas|power|renewable|utilities)\b/, "Energy"],
    [/\b(hotel|hospitality|resort|cruise|catering|restaurant)\b/, "Hospitality & travel"],
    [/\b(logistics|supply chain|freight|shipping|maritime)\b/, "Logistics & maritime"],
    [/\b(consult|advisory|strategy)\b/, "Consulting"],
    [/\b(health|clinical|pharma|medical)\b/, "Healthcare"],
    [/\b(research|university|institute|laboratory)\b/, "Research & education"],
  ];
  for (const [re, label] of generic) if (re.test(t)) return label;
  return "Other";
}

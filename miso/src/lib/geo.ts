import { EUROPE } from "./profile";

const COUNTRY_ALIASES: Record<string, string> = {
  uae: "United Arab Emirates", "united arab emirates": "United Arab Emirates", dubai: "United Arab Emirates",
  "abu dhabi": "United Arab Emirates", sharjah: "United Arab Emirates", "ras al khaimah": "United Arab Emirates",
  "saudi arabia": "Saudi Arabia", ksa: "Saudi Arabia", riyadh: "Saudi Arabia", jeddah: "Saudi Arabia", dammam: "Saudi Arabia", neom: "Saudi Arabia",
  qatar: "Qatar", doha: "Qatar", oman: "Oman", muscat: "Oman", bahrain: "Bahrain", manama: "Bahrain", kuwait: "Kuwait",
  singapore: "Singapore", malaysia: "Malaysia", "kuala lumpur": "Malaysia",
  netherlands: "Netherlands", "the netherlands": "Netherlands", amsterdam: "Netherlands", rotterdam: "Netherlands", eindhoven: "Netherlands", veldhoven: "Netherlands", "the hague": "Netherlands", utrecht: "Netherlands",
  germany: "Germany", berlin: "Germany", munich: "Germany", hamburg: "Germany", frankfurt: "Germany", cologne: "Germany",
  ireland: "Ireland", dublin: "Ireland", cork: "Ireland", galway: "Ireland", limerick: "Ireland",
  luxembourg: "Luxembourg", finland: "Finland", helsinki: "Finland", sweden: "Sweden", stockholm: "Sweden", gothenburg: "Sweden",
  denmark: "Denmark", copenhagen: "Denmark", norway: "Norway", oslo: "Norway", stavanger: "Norway",
  switzerland: "Switzerland", zurich: "Switzerland", zürich: "Switzerland", geneva: "Switzerland", basel: "Switzerland", zug: "Switzerland",
  austria: "Austria", vienna: "Austria", belgium: "Belgium", brussels: "Belgium", antwerp: "Belgium",
  france: "France", paris: "France", lyon: "France", portugal: "Portugal", lisbon: "Portugal", porto: "Portugal",
  "united kingdom": "United Kingdom", uk: "United Kingdom", "u.k.": "United Kingdom", england: "United Kingdom", scotland: "United Kingdom", wales: "United Kingdom",
  london: "United Kingdom", manchester: "United Kingdom", edinburgh: "United Kingdom", aberdeen: "United Kingdom", leeds: "United Kingdom", bristol: "United Kingdom", cambridge: "United Kingdom", glasgow: "United Kingdom",
  australia: "Australia", sydney: "Australia", melbourne: "Australia", perth: "Australia", darwin: "Australia", brisbane: "Australia", kalgoorlie: "Australia", adelaide: "Australia",
  "new zealand": "New Zealand", auckland: "New Zealand", wellington: "New Zealand",
  canada: "Canada", toronto: "Canada", vancouver: "Canada", montreal: "Canada", calgary: "Canada", ottawa: "Canada",
  spain: "Spain", madrid: "Spain", barcelona: "Spain", italy: "Italy", milan: "Italy", rome: "Italy", poland: "Poland", warsaw: "Poland", krakow: "Poland",
  czechia: "Czechia", "czech republic": "Czechia", prague: "Czechia", estonia: "Estonia", tallinn: "Estonia", latvia: "Latvia", riga: "Latvia", lithuania: "Lithuania", vilnius: "Lithuania",
  greece: "Greece", athens: "Greece", hungary: "Hungary", budapest: "Hungary", romania: "Romania", bucharest: "Romania", bulgaria: "Bulgaria", sofia: "Bulgaria", cyprus: "Cyprus", malta: "Malta", iceland: "Iceland", croatia: "Croatia",
  india: "India", bangalore: "India", bengaluru: "India", mumbai: "India", delhi: "India", "new delhi": "India", gurgaon: "India", gurugram: "India", hyderabad: "India", chennai: "India", pune: "India", noida: "India", kolkata: "India",
  "united states": "United States", usa: "United States", "u.s.": "United States", "new york": "United States", "san francisco": "United States", boston: "United States", chicago: "United States", austin: "United States", seattle: "United States", "los angeles": "United States",
  japan: "Japan", tokyo: "Japan", "hong kong": "Hong Kong", china: "China", shanghai: "China", beijing: "China", "south korea": "South Korea", seoul: "South Korea", brazil: "Brazil", "são paulo": "Brazil", mexico: "Mexico", "south africa": "South Africa", turkey: "Türkiye", türkiye: "Türkiye", istanbul: "Türkiye", egypt: "Egypt", cairo: "Egypt", nigeria: "Nigeria", kenya: "Kenya", nairobi: "Kenya", philippines: "Philippines", manila: "Philippines", indonesia: "Indonesia", jakarta: "Indonesia", thailand: "Thailand", bangkok: "Thailand", vietnam: "Vietnam", pakistan: "Pakistan", israel: "Israel", "tel aviv": "Israel",
};

const KEYS = Object.keys(COUNTRY_ALIASES).sort((a, b) => b.length - a.length);

export interface GeoGuess { country?: string; city?: string; remote: "yes" | "no" | "unknown"; remoteScope?: string }

function wordMatch(hay: string, needle: string): boolean {
  const i = hay.indexOf(needle);
  if (i < 0) return false;
  const before = i === 0 ? " " : hay[i - 1];
  const after = i + needle.length >= hay.length ? " " : hay[i + needle.length];
  return !/[a-zà-ÿ]/i.test(before) && !/[a-zà-ÿ]/i.test(after);
}

export function guessGeo(locationText: string, extra = ""): GeoGuess {
  const text = locationText.toLowerCase();
  const all = `${text} ${extra.toLowerCase()}`;
  let remote: GeoGuess["remote"] = "unknown";
  let remoteScope: string | undefined;
  if (/\b(remote|work from home|wfh|anywhere|distributed)\b/.test(all)) {
    remote = "yes";
    if (/\b(worldwide|anywhere|global|any country)\b/.test(all)) remoteScope = "worldwide";
    else if (/\b(emea)\b/.test(all)) remoteScope = "EMEA";
    else if (/\b(apac|asia)\b/.test(all)) remoteScope = "APAC";
    else if (/\b(europe|eu|eea)\b/.test(all)) remoteScope = "Europe";
    else if (/\b(us|usa|united states|north america|canada|americas)\b/.test(all)) remoteScope = "Americas";
    else if (/\b(uk|united kingdom)\b/.test(all)) remoteScope = "UK";
  } else if (/\b(on-?site|hybrid|in office)\b/.test(all)) remote = "no";
  let country: string | undefined;
  let city: string | undefined;
  for (const k of KEYS) {
    if (wordMatch(text, k)) {
      country = COUNTRY_ALIASES[k];
      if (k !== country.toLowerCase() && !["uae", "uk", "usa", "ksa", "u.k.", "u.s."].includes(k)) city = k.replace(/\b\w/g, (c) => c.toUpperCase());
      break;
    }
  }
  return { country, city, remote, remoteScope };
}

export const isEurope = (c?: string) => !!c && EUROPE.includes(c);

/** Convert a deadline given in some zone to the user's local time (IST by default) for display. */
export function formatDeadline(iso: string, tz = "Asia/Kolkata"): string {
  const d = new Date(iso);
  if (isNaN(+d)) return iso;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(iso);
  return new Intl.DateTimeFormat("en-GB", dateOnly ? { dateStyle: "medium", timeZone: "UTC" } : { dateStyle: "medium", timeStyle: "short", timeZone: tz }).format(d) + (dateOnly ? "" : " IST");
}

export function daysUntil(iso: string, now = new Date()): number {
  const target = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(iso + "T23:59:59Z") : new Date(iso);
  return Math.ceil((+target - +now) / 86_400_000);
}

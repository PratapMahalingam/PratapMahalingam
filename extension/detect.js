// URL -> ATS detection (mirrors backend adapters; detection alone is NOT adapter support).
const ATS_PATTERNS = [
  ["greenhouse", /(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io\/([\w-]+)/],
  ["lever", /jobs(?:\.eu)?\.lever\.co\/([\w-]+)/],
  ["ashby", /jobs\.ashbyhq\.com\/([\w.%-]+)/],
  ["smartrecruiters", /(?:jobs|careers)\.smartrecruiters\.com\/([\w%-]+)/],
  ["workable", /apply\.workable\.com\/(?!j\/|api\/)([\w-]+)/],
  ["workday", /([\w-]+)\.wd\d+\.myworkdayjobs\.com/],
  ["icims", /([\w-]+)\.icims\.com/],
  ["successfactors", /career\d*\.successfactors\.(?:com|eu)/],
  ["oracle", /([\w-]+)\.fa\.[\w-]+\.oraclecloud\.com/],
  ["bamboohr", /([\w-]+)\.bamboohr\.com\/(?:careers|jobs)/],
  ["personio", /([\w-]+)\.jobs\.personio\.(?:de|com)/],
  ["recruitee", /([\w-]+)\.recruitee\.com/],
];
const RESTRICTED = ["linkedin.com", "indeed.com", "glassdoor.com", "wellfound.com", "dice.com", "hiring.cafe"];
function detectAts(url) { for (const [n, rx] of ATS_PATTERNS) { const m = url.match(rx); if (m) return { ats: n, board: m[1] }; } return null; }
function isRestricted(url) { try { const h = new URL(url).hostname; return RESTRICTED.some(d => h === d || h.endsWith("." + d)); } catch { return false; } }
if (typeof module !== "undefined") module.exports = { detectAts, isRestricted };

// Generates the MISO app icons (an original kitten face) as SVG + PNG. Run: npm run icons
import sharp from "sharp";
import { mkdirSync, writeFileSync } from "node:fs";
const svg = (pad = 0) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><radialGradient id="bg" cx="30%" cy="20%" r="95%"><stop offset="0" stop-color="#10344B"/><stop offset=".6" stop-color="#0D393D"/><stop offset="1" stop-color="#071521"/></radialGradient><linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F4F8FB"/><stop offset="1" stop-color="#cfe9ee"/></linearGradient></defs>
<rect width="512" height="512" fill="url(#bg)"/><g transform="translate(256 262) scale(${1 - pad}) translate(-256 -262)">
<path d="M120 200 L138 92 L216 158 Z" fill="url(#f)"/><path d="M392 200 L374 92 L296 158 Z" fill="url(#f)"/>
<path d="M142 168 L150 118 L190 152 Z" fill="#BCA9FF" opacity=".7"/><path d="M370 168 L362 118 L322 152 Z" fill="#BCA9FF" opacity=".7"/>
<ellipse cx="256" cy="270" rx="150" ry="132" fill="url(#f)"/>
<ellipse cx="206" cy="262" rx="19" ry="25" fill="#071521"/><ellipse cx="306" cy="262" rx="19" ry="25" fill="#071521"/>
<circle cx="213" cy="252" r="7" fill="#9EF5D8"/><circle cx="313" cy="252" r="7" fill="#9EF5D8"/>
<path d="M244 300 Q256 312 268 300 Z" fill="#EACD94"/><path d="M256 311 Q256 330 236 332 M256 311 Q256 330 276 332" stroke="#071521" stroke-width="5" fill="none" stroke-linecap="round"/>
<ellipse cx="170" cy="304" rx="20" ry="11" fill="#83DFF7" opacity=".4"/><ellipse cx="342" cy="304" rx="20" ry="11" fill="#83DFF7" opacity=".4"/></g></svg>`;
mkdirSync("public/icons", { recursive: true });
writeFileSync("public/icons/icon.svg", svg());
const png = (name, size, pad = 0) => sharp(Buffer.from(svg(pad))).resize(size, size).png().toFile(`public/icons/${name}`);
await Promise.all([png("icon-192.png", 192), png("icon-512.png", 512), png("maskable-512.png", 512, 0.18), png("apple-touch-icon.png", 180)]);
console.log("icons written");

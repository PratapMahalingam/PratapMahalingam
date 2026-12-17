// Copies the pdf.js worker into /public so CV parsing works offline and without a CDN.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
const src = "node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs";
if (!existsSync(src)) { console.error("pdf worker not found; run npm install"); process.exit(1); }
mkdirSync("public", { recursive: true });
copyFileSync(src, "public/pdf.worker.min.mjs");
console.log("pdf.worker.min.mjs copied");

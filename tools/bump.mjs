/* Проставляет ?v=<версия> всем локальным скриптам, стилям и импортам модулей.
   Версия в формате 0.68. Запуск: node tools/bump.mjs 0.68 */

import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const version = process.argv[2];

if (!version || !/^\d+\.\d+$/.test(version)) {
  console.error("Укажи версию в формате 0.68: node tools/bump.mjs 0.68");
  process.exit(1);
}

const suffix = `?v=${version}`;
const jsDir = join(ROOT, "js");

for (const file of readdirSync(jsDir)) {
  if (!file.endsWith(".js") || file === "vendor") continue;
  const path = join(jsDir, file);
  const source = readFileSync(path, "utf8");
  const updated = source.replace(/from "(\.\/[^"?]+\.js)(\?v=[\d.]+)?"/g, (_match, target) => `from "${target}${suffix}"`);
  if (updated !== source) {
    writeFileSync(path, updated);
    console.log("js:", file);
  }
}

const htmlPath = join(ROOT, "index.html");
const html = readFileSync(htmlPath, "utf8");
const updatedHtml = html.replace(
  /(href|src)="((?:css|js)\/[^"?]+\.(?:css|js))(\?v=[\d.]+)?"/g,
  (_match, attr, target) => `${attr}="${target}${suffix}"`
);
if (updatedHtml !== html) {
  writeFileSync(htmlPath, updatedHtml);
  console.log("html: index.html");
}

/* версия кэша service worker */
const swPath = join(ROOT, "sw.js");
const sw = readFileSync(swPath, "utf8");
const updatedSw = sw.replace(/const CACHE = "java-quiz-v[\d.]+";/, `const CACHE = "java-quiz-v${version}";`);
if (updatedSw !== sw) {
  writeFileSync(swPath, updatedSw);
  console.log("sw: sw.js");
}

/* номер версии в подвале */
const footer = readFileSync(htmlPath, "utf8");
const updatedFooter = footer.replace(/(class="footer__version"[^>]*>)[^<]+(<)/, `$1${version}$2`);
if (updatedFooter !== footer) {
  writeFileSync(htmlPath, updatedFooter);
  console.log("html: версия в подвале");
}

console.log(`Готово: версия ${version}`);

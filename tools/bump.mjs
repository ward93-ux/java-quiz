/* Проставляет ?v=<версия> всем локальным скриптам, стилям и импортам модулей.
   Версия в формате 0.68. Запуск: node tools/bump.mjs 0.68 */

import { existsSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const version = process.argv[2];

if (!version || !/^\d+\.\d+$/.test(version)) {
  console.error("Укажи версию в формате 0.68: node tools/bump.mjs 0.68");
  process.exit(1);
}

const suffix = `?v=${version}`;
const jsDir = join(ROOT, "js");

const walkJs = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "vendor" ? [] : walkJs(path);
    return entry.name.endsWith(".js") ? [path] : [];
  });

for (const path of walkJs(jsDir)) {
  const source = readFileSync(path, "utf8");
  const updated = source.replace(
    /from "(\.{1,2}\/[^"?]+\.js)(\?v=[\d.]+)?"/g,
    (_match, target) => `from "${target}${suffix}"`
  );
  if (updated !== source) {
    writeFileSync(path, updated);
    console.log("js:", path.slice(ROOT.length + 1));
  }
}

/* Автообнаружение app-страниц. Админка и docs живут отдельными релизами,
   поэтому их HTML не трогаем. Новую страницу достаточно просто добавить
   в репозиторий — bump подхватит её сам. */
const SKIP_HTML_DIRS = new Set([
  "admin",
  "docs",
  "node_modules",
  ".git",
  ".github",
  ".agents",
  ".chrome-tmp",
  "content-source",
]);

const findHtmlFiles = (dir, result = []) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_HTML_DIRS.has(entry.name) || entry.name.startsWith(".")) continue;
      findHtmlFiles(join(dir, entry.name), result);
    } else if (entry.isFile() && entry.name.endsWith(".html")) {
      result.push(relative(ROOT, join(dir, entry.name)));
    }
  }
  return result;
};

const htmlFiles = findHtmlFiles(ROOT);

for (const file of htmlFiles) {
  const htmlPath = join(ROOT, file);
  let html = "";
  try {
    html = readFileSync(htmlPath, "utf8");
  } catch (error) {
    continue;
  }
  const updatedHtml = html.replace(
    /(href|src)="((?:\.\.\/)*(?:css|js)\/[^"?]+\.(?:css|js))(\?v=[\d.]+)?"/g,
    (_match, attr, target) => `${attr}="${target}${suffix}"`
  );
  if (updatedHtml !== html) {
    writeFileSync(htmlPath, updatedHtml);
    console.log("html:", file);
  }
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
const footerPath = join(ROOT, "index.html");
const footer = readFileSync(footerPath, "utf8");
const updatedFooter = footer.replace(/(class="footer__version"[^>]*>)[^<]+(<)/, `$1${version}$2`);
if (updatedFooter !== footer) {
  writeFileSync(footerPath, updatedFooter);
  console.log("html: версия в подвале");
}

/* машинная версия для проверки при запуске */
writeFileSync(join(ROOT, "version.json"), `${JSON.stringify({ version }, null, 0)}\n`);
console.log("json: version.json");

/* версия пакета: та же, что у приложения (semver: 0.311 → 0.311.0) */
const pkgPath = join(ROOT, "package.json");
const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
if (pkg.version !== `${version}.0`) {
  pkg.version = `${version}.0`;
  writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
  console.log("json: package.json (версия)");
}

/* заголовки локальных доков (если лежат рядом) — чтобы не отставали */
for (const doc of ["CONTEXT.md", "ROADMAP.md", "docs/HANDOFF.md", "docs/FEATURES.md"]) {
  const docPath = join(ROOT, doc);
  if (!existsSync(docPath)) continue;
  const source = readFileSync(docPath, "utf8");
  const updated = source.replace(/([Вв]ерсия приложения \*\*)[0-9]+\.[0-9]+(\*\*)/g, `$1${version}$2`);
  if (updated !== source) {
    writeFileSync(docPath, updated);
    console.log("doc:", doc);
  }
}

console.log(`Готово: версия ${version}`);

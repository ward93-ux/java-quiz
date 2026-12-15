/* #132: метаданные не должны расходиться с версией приложения.
   На CI локальных доков нет — проверяются package.json и version.json;
   заголовки локальных доков — только если файлы лежат рядом. */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const VERSION = JSON.parse(readFileSync(join(ROOT, "version.json"), "utf8")).version;
const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));

let passed = 0;
let failed = 0;

const test = (name, fn) => {
  try {
    fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL  ${name}`);
    console.log(`      ${error.message}`);
  }
};

const assert = (ok, message) => {
  if (!ok) throw new Error(message);
};

test("package.json: версия пакета = версия приложения (X.Y → X.Y.0)", () => {
  assert(pkg.version === `${VERSION}.0`, `package.json ${pkg.version} ≠ ${VERSION}.0`);
});

test("package.json: в описании нет захардкоженных чисел курса", () => {
  const description = String(pkg.description || "");
  assert(
    !/\d+\s*(лекц|вопрос|задач|тем|карточек|блоков)/i.test(description),
    `описание с числами: ${description}`
  );
});

test("локальные доки (если есть): версия в шапке = version.json", () => {
  const files = ["CONTEXT.md", "ROADMAP.md", "docs/FEATURES.md", "docs/HANDOFF.md"];
  const pattern = /[Вв]ерсия приложения \*\*([0-9]+\.[0-9]+)\*\*/;
  const bad = [];
  for (const file of files) {
    const path = join(ROOT, file);
    if (!existsSync(path)) continue;
    const match = readFileSync(path, "utf8").match(pattern);
    if (match && match[1] !== VERSION) bad.push(`${file}: ${match[1]}`);
  }
  assert(bad.length === 0, `устаревшая версия в доках: ${bad.join(", ")}`);
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

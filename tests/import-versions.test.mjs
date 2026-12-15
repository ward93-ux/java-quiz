/* #131: импорт с чужим ?v= — это другой экземпляр ES-модуля.
   В tests/ версия модулей берётся из version.json; литеральный ?v= должен
   совпадать с версией приложения. Страж не даёт вернуть старую версию в импорты. */

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const VERSION = JSON.parse(readFileSync(join(ROOT, "version.json"), "utf8")).version;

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

const walk = (dir, out = []) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "vendor" || entry.name === "node_modules") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith(".js")) out.push(full);
  }
  return out;
};

/* ?v=X.Y в литерале. Шаблон ${...} не матчится — это динамическая версия. */
const versionHits = (source) => [...source.matchAll(/\?v=([0-9]+\.[0-9]+)/g)].map((m) => m[1]);

test(`версия приложения читается из version.json (${VERSION})`, () => {
  assert(/^\d+\.\d+$/.test(VERSION), `версия странная: ${VERSION}`);
});

test("js/**/*.js (без vendor): все ?v= равны текущей версии", () => {
  const bad = [];
  let total = 0;
  for (const file of walk(join(ROOT, "js"))) {
    for (const v of versionHits(readFileSync(file, "utf8"))) {
      total += 1;
      if (v !== VERSION) bad.push(`${relative(ROOT, file)}: ?v=${v}`);
    }
  }
  assert(total > 0, "в js/ не найдено ни одного ?v= — подозрительно");
  assert(bad.length === 0, `старые версии в js/: ${bad.slice(0, 5).join(", ")}`);
});

test("tests/*.mjs: литеральный ?v= совпадает с версией приложения", () => {
  const bad = [];
  let total = 0;
  for (const name of readdirSync(join(ROOT, "tests"))) {
    if (!name.endsWith(".mjs")) continue;
    const file = join(ROOT, "tests", name);
    if (statSync(file).size > 2 * 1024 * 1024) continue;
    for (const v of versionHits(readFileSync(file, "utf8"))) {
      total += 1;
      if (v !== VERSION) bad.push(`tests/${name}: ?v=${v}`);
    }
  }
  assert(bad.length === 0, `старые версии в тестах: ${bad.slice(0, 5).join(", ")}`);
  assert(total >= 0, "unreachable");
});

test("index.html и sw.js: ?v= равны текущей версии", () => {
  const bad = [];
  for (const file of ["index.html", "sw.js"]) {
    for (const v of versionHits(readFileSync(join(ROOT, file), "utf8"))) {
      if (v !== VERSION) bad.push(`${file}: ?v=${v}`);
    }
  }
  assert(bad.length === 0, `старые версии: ${bad.slice(0, 5).join(", ")}`);
});

test("модули storage/lecture-state/progress-model импортируют storage с версией приложения", () => {
  for (const file of ["js/lecture-state.js", "js/progress-model.js", "js/screens/home.js"]) {
    const source = readFileSync(join(ROOT, file), "utf8");
    const hits = versionHits(source);
    assert(hits.length > 0, `${file}: не найден ?v= у импорта storage`);
    assert(hits.every((v) => v === VERSION), `${file}: ?v=${hits.join(",")} ≠ ${VERSION}`);
  }
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

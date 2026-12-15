/* #133: граф модулей — все достижимы, нет новых циклов и битых импортов. */

import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { analyzeModuleGraph, KNOWN } from "../tools/module-graph.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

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

const result = analyzeModuleGraph(ROOT);

test("все модули js/** достижимы от точек входа (или в списке toolOnly)", () => {
  assert(result.unreachable.length === 0, `недостижимые: ${result.unreachable.join(", ")}`);
});

test("нет новых циклов импортов (известные — с причиной)", () => {
  assert(result.newCycles.length === 0, `новые циклы: ${result.newCycles.join("; ")}`);
  for (const cycle of result.knownCycles) {
    assert(KNOWN.cycles[cycle], `известный цикл без причины: ${cycle}`);
  }
});

test("нет импортов несуществующих файлов", () => {
  assert(result.missing.length === 0, `битые импорты: ${result.missing.join("; ")}`);
});

test("точки входа найдены: app.js и gate.js", () => {
  assert(result.entries.includes("js/app.js"), `нет js/app.js в точках входа: ${result.entries.join(", ")}`);
  assert(result.entries.includes("js/gate.js"), "нет js/gate.js в точках входа");
});

test("страж ловит битый импорт и недостижимый файл на синтетике", () => {
  const dir = mkdtempSync(join(tmpdir(), "jt-graph-"));
  try {
    mkdirSync(join(dir, "js", "screens"), { recursive: true });
    writeFileSync(join(dir, "index.html"), '<script type="module" src="js/app.js"></script>');
    writeFileSync(join(dir, "js", "app.js"), 'import "./screens/a.js?v=test";\n');
    writeFileSync(join(dir, "js", "screens", "a.js"), 'import "../missing.js?v=test";\n');
    writeFileSync(join(dir, "js", "dead.js"), "export const dead = 1;\n");
    const synthetic = analyzeModuleGraph(dir);
    assert(synthetic.missing.some((item) => item.includes("missing.js")), "не поймал битый импорт");
    assert(synthetic.unreachable.includes("js/dead.js"), "не поймал недостижимый файл");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

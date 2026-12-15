/* #133: граф ES-модулей приложения.
   Строит рёбра по статическим и динамическим импортам (с ?v=), проверяет:
   - все модули js/** (кроме js/vendor/) достижимы от точек входа index.html;
   - нет циклов (кроме явно записанных известных с причиной);
   - нет импортов несуществующих файлов.
   Печатает сводку; exit 1 — новый цикл, недостижимый модуль или битый импорт. */

import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, dirname, relative, resolve, sep } from "node:path";

const IMPORT_RE = /from\s+["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|import\s+["']([^"']+)["']/g;

/* Известные исключения. Каждое — с причиной; новое исключение — это решение,
   а не привычка. */
export const KNOWN = {
  /* Модули, которым не место в рантайме приложения: их грузят только тулинг
     и тесты. Проверка достижимости их не считает. */
  toolOnly: {
    "js/course-validate.js": "валидатор контента для tools/content-check.mjs и тестов; в браузер не попадает",
  },
  /* Циклы, которые были до появления стража. Их не рвём вслепую: порядок
     инициализации проверен тестами и smoke; цикл — осознанная плата за то, что
     storage владеет всем прогрессом. Страж не даст появиться новым. */
  cycles: {
    "js/daily-plan.js→js/lecture-state.js→js/practice-state.js→js/storage.js":
      "storage владеет прогрессом, daily-plan/lecture-state/practice-state — его проекции; инициализация не зависит от живых значений при загрузке",
    "js/daily-plan.js→js/lecture-state.js→js/storage.js":
      "lecture-state читает прогресс из storage; обратная зависимость — только через типы/функции, проверено тестами и smoke",
  },
};

const toPosix = (value) => value.split(sep).join("/");

const walkJs = (dir, out = []) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "vendor") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkJs(full, out);
    else if (entry.name.endsWith(".js")) out.push(full);
  }
  return out;
};

const entriesFromIndex = (root) => {
  const html = readFileSync(join(root, "index.html"), "utf8");
  const entries = [];
  for (const match of html.matchAll(/<script[^>]*src="([^"]+\.js)(?:\?[^"]*)?"/g)) {
    const abs = resolve(root, match[1]);
    if (existsSync(abs)) entries.push(abs);
  }
  return entries;
};

const canonicalCycle = (nodes) => {
  /* канон: начинаем с лексикографически минимального имени, замыкаем. */
  const cycle = nodes.slice();
  let best = 0;
  for (let i = 1; i < cycle.length; i += 1) {
    if (cycle[i] < cycle[best]) best = i;
  }
  const rotated = cycle.slice(best).concat(cycle.slice(0, best));
  return rotated.join("→");
};

export const analyzeModuleGraph = (root) => {
  const files = walkJs(join(root, "js"));
  const entries = entriesFromIndex(root);
  const graph = new Map();
  const missing = [];

  for (const file of files) {
    const source = readFileSync(file, "utf8");
    const deps = [];
    for (const match of source.matchAll(IMPORT_RE)) {
      const spec = match[1] || match[2] || match[3];
      if (!spec || !spec.startsWith(".")) continue;
      const target = resolve(dirname(file), spec.split("?")[0]);
      if (!existsSync(target)) {
        missing.push(`${toPosix(relative(root, file))} → ${spec}`);
        continue;
      }
      deps.push(target);
    }
    graph.set(file, deps);
  }

  const reach = (start) => {
    const seen = new Set();
    const stack = [start];
    while (stack.length) {
      const file = stack.pop();
      if (seen.has(file) || !graph.has(file)) continue;
      seen.add(file);
      for (const dep of graph.get(file) || []) stack.push(dep);
    }
    return seen;
  };

  const reachable = new Set();
  for (const entry of entries) for (const file of reach(entry)) reachable.add(file);

  const unreachable = files
    .map((file) => toPosix(relative(root, file)))
    .filter((file) => !reachable.has(join(root, file)) && !(file in KNOWN.toolOnly));

  const color = new Map();
  const stack = [];
  const rawCycles = [];
  const dfs = (file) => {
    color.set(file, 1);
    stack.push(file);
    for (const dep of graph.get(file) || []) {
      if (!graph.has(dep)) continue;
      const state = color.get(dep) || 0;
      if (state === 0) dfs(dep);
      else if (state === 1) {
        const index = stack.indexOf(dep);
        rawCycles.push(canonicalCycle(stack.slice(index).map((f) => toPosix(relative(root, f)))));
      }
    }
    stack.pop();
    color.set(file, 2);
  };
  for (const file of files) if (!color.get(file)) dfs(file);

  const cycles = [...new Set(rawCycles)];
  const knownCycles = Object.keys(KNOWN.cycles);
  const newCycles = cycles.filter((cycle) => !knownCycles.includes(cycle));

  return {
    modules: files.map((file) => toPosix(relative(root, file))),
    entries: entries.map((file) => toPosix(relative(root, file))),
    unreachable,
    missing,
    cycles,
    newCycles,
    knownCycles,
    knownUnreachable: Object.keys(KNOWN.toolOnly),
  };
};

if (process.argv[1] && resolve(process.argv[1]).endsWith(join("tools", "module-graph.mjs"))) {
  const root = resolve(dirname(new URL(import.meta.url).pathname), "..");
  const result = analyzeModuleGraph(root);
  console.log(
    `module-graph: ${result.modules.length} модулей, ${result.unreachable.length} недостижимых, ` +
      `${result.newCycles.length} новых циклов, ${result.knownCycles.length} известных, ${result.missing.length} битых импортов`
  );
  for (const item of result.unreachable) console.log(`  недостижим: ${item}`);
  for (const item of result.newCycles) console.log(`  новый цикл: ${item}`);
  for (const item of result.missing) console.log(`  битый импорт: ${item}`);
  if (result.unreachable.length || result.newCycles.length || result.missing.length) process.exit(1);
}

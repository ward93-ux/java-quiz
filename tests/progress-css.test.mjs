/* CSS-блок WAVE 2c: маркеры, scoping, запреты, шкала, тач-цели, шкала 75%. */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

let passed = 0;
let failed = 0;

const test = (name, fn) => {
  try {
    fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL  ${name}\n      ${error.message}`);
  }
};

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const css = readFileSync(join(ROOT, "css/styles.css"), "utf8");
const START = "/* === WAVE 2c v1.0: прогресс — начало === */";
const END = "/* === WAVE 2c v1.0: прогресс — конец === */";

const start = css.indexOf(START);
const end = css.indexOf(END);
const block = start >= 0 && end > start ? css.slice(start + START.length, end) : "";

const parseRules = (source) => {
  const stripped = source.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [];
  const stack = [];
  let buffer = "";
  let index = 0;
  while (index < stripped.length) {
    const char = stripped[index];
    if (char === "{") {
      const prelude = buffer.trim();
      buffer = "";
      if (prelude.startsWith("@")) {
        stack.push(prelude);
        index += 1;
        continue;
      }
      let depth = 1;
      let cursor = index + 1;
      let body = "";
      while (cursor < stripped.length) {
        const inner = stripped[cursor];
        if (inner === "{") depth += 1;
        else if (inner === "}") {
          depth -= 1;
          if (depth === 0) break;
        }
        body += inner;
        cursor += 1;
      }
      rules.push({ selector: prelude, body, media: stack.slice() });
      index = cursor + 1;
      continue;
    }
    if (char === "}") {
      stack.pop();
      buffer = "";
      index += 1;
      continue;
    }
    if (char === ";") {
      buffer = "";
      index += 1;
      continue;
    }
    buffer += char;
    index += 1;
  }
  return rules;
};

const rules = parseRules(block);
const selectors = rules.flatMap((rule) =>
  rule.selector.split(",").map((part) => part.trim()).filter(Boolean)
);
const rulesFor = (selector) =>
  rules.filter((rule) => rule.selector.split(",").map((part) => part.trim()).includes(selector));
const ruleFor = (selector) => rulesFor(selector)[0];
const hasDeclaration = (rule, name, valuePattern) =>
  rule.body
    .split(";")
    .map((part) => part.trim())
    .some((part) => {
      const colon = part.indexOf(":");
      if (colon < 0) return false;
      return part.slice(0, colon).trim() === name && valuePattern.test(part.slice(colon + 1).trim());
    });

test("маркеры WAVE 2c существуют, END — последняя содержательная строка", () => {
  assert(start >= 0 && end > start, "нет маркеров WAVE 2c");
  /* Волна 2d добавляет один закрытый блок после END волны 2c. */
  let tail = css.slice(end + END.length).trim();
  const wave2dStart = "/* === WAVE 2d v1.0: задача практики — начало === */";
  const wave2dEnd = "/* === WAVE 2d v1.0: задача практики — конец === */";
  if (tail) {
    assert(tail.startsWith(wave2dStart), "после END есть контент вне блока WAVE 2d");
    const at = tail.indexOf(wave2dEnd, wave2dStart.length);
    assert(at > 0, "блок WAVE 2d не закрыт");
    tail = tail.slice(at + wave2dEnd.length).trim();
  }
  assert(tail === "", "после END есть контент");
});

test("все правила блока scoped: .progress-screen / .modal--sheet .prg-sheet__ / .modal--sheet .modal__", () => {
  const allowed = /^(\.progress-screen([\s.:>]|$)|\.modal--sheet \.(prg-sheet__|modal__))/;
  selectors.forEach((selector) => {
    assert(allowed.test(selector), `правило без префикса: ${selector}`);
  });
});

test("нет правил, стартующих с глобальных классов (AC-164)", () => {
  [
    ".progress-stats",
    ".stat",
    ".activity",
    ".step",
    ".progress-topic",
    ".more-actions",
    ".section-title",
    ".sec-head",
    ".rows",
    ".btn",
    ".offline-bar",
    ".modal",
  ].forEach((global) => {
    selectors.forEach((selector) => {
      if (global === ".modal" && /^\.modal--sheet([\s.:>]|$)/.test(selector)) return;
      assert(!selector.startsWith(global), `переопределён ${global}: ${selector}`);
    });
  });
});

test("нет hex, transition: all, position: fixed, box-shadow, !important, z-index (AC-165)", () => {
  assert(!/#[0-9a-fA-F]{3,8}/.test(block), "в блоке есть hex");
  assert(!/transition\s*:\s*all/.test(block), "transition: all");
  assert(!/position\s*:\s*fixed/.test(block), "position: fixed");
  assert(!/box-shadow/.test(block), "box-shadow");
  assert(!/!important/.test(block), "!important");
  assert(!/z-index/.test(block), "z-index");
});

test("баланс скобок файла сходится", () => {
  let depth = 0;
  for (const char of css) {
    if (char === "{") depth += 1;
    else if (char === "}") depth -= 1;
    assert(depth >= 0, "лишняя закрывающая скобка");
  }
  assert(depth === 0, `баланс: ${depth}`);
});

test("кегли только из шкалы; 19px — только .prg-title на 320 (AC-166)", () => {
  const allowed = new Set([12, 14, 16, 18, 20, 24, 32, 48]);
  rules.forEach((rule) => {
    rule.body
      .split(";")
      .map((part) => part.trim())
      .filter(Boolean)
      .forEach((part) => {
        const colon = part.indexOf(":");
        if (colon < 0) return;
        const name = part.slice(0, colon).trim().toLowerCase();
        if (name !== "font" && name !== "font-size") return;
        const value = part.slice(colon + 1);
        const matches = [...value.matchAll(/(\d+(?:\.\d+)?)px/g)].map((match) => Number(match[1]));
        matches.forEach((size) => {
          if (size === 19) {
            assert(
              rule.media.some((media) => media.includes("359.98")) && rule.selector.includes("prg-title"),
              `19px вне 320/.prg-title: ${rule.selector}`
            );
            return;
          }
          assert(allowed.has(size), `${size}px вне шкалы: ${rule.selector}`);
        });
      });
  });
});

test(".prg-title: 20/700, −0.022em, 1.12; на 320 — 19px", () => {
  const title = ruleFor(".progress-screen .prg-title");
  assert(title, "нет .prg-title");
  assert(hasDeclaration(title, "font-size", /^20px$/), "font-size не 20");
  assert(hasDeclaration(title, "font-weight", /^700$/), "font-weight не 700");
  assert(hasDeclaration(title, "letter-spacing", /^-0\.022em$/), "letter-spacing");
  assert(hasDeclaration(title, "line-height", /^1\.12$/), "line-height");
  const small = rulesFor(".progress-screen .prg-title").find((rule) =>
    rule.media.some((media) => media.includes("359.98"))
  );
  assert(small && hasDeclaration(small, "font-size", /^19px$/), "нет 19px на 320");
});

test("сводка: матрица 2×2, gap 0, швы --line-2/--line, карточки погашены", () => {
  const stats = ruleFor(".progress-screen .progress-stats");
  assert(hasDeclaration(stats, "display", /^grid$/), "не grid");
  assert(hasDeclaration(stats, "grid-template-columns", /^1fr 1fr$/), "не 1fr 1fr");
  assert(hasDeclaration(stats, "gap", /^0$/), "gap не 0");
  assert(hasDeclaration(stats, "border-top", /^1px solid var\(--line-2\)$/), "border-top");
  assert(hasDeclaration(stats, "border-left", /^1px solid var\(--line\)$/), "border-left");

  const stat = ruleFor(".progress-screen .progress-stats .stat");
  assert(hasDeclaration(stat, "border-radius", /^0$/), "radius не 0");
  assert(hasDeclaration(stat, "background", /^none$/), "background не none");
  assert(hasDeclaration(stat, "border-right", /^1px solid var\(--line\)$/), "border-right");
  assert(hasDeclaration(stat, "border-bottom", /^1px solid var\(--line\)$/), "border-bottom");

  const value = ruleFor(".progress-screen .stat__value");
  assert(/600 18px/.test(value.body), "значение не 600 18 mono");
  assert(/tabular-nums/.test(value.body), "нет tabular-nums");

  [".progress-screen .stat__label", ".progress-screen .stat__delta", ".progress-screen .prg-group__right", ".progress-screen .progress-topic__best"].forEach(
    (selector) => {
      const rule = ruleFor(selector);
      assert(rule && /tabular-nums/.test(rule.body), `${selector}: нет tabular-nums`);
    }
  );
});

test("спарклайн: 14 баров, чёрточка 2×8, активный 6px/--h, без осей", () => {
  const base = ruleFor(".progress-screen .prg-activity__bar::before");
  assert(base, "нет ::before бара");
  assert(hasDeclaration(base, "width", /^2px$/), "чёрточка не 2px");
  assert(hasDeclaration(base, "height", /^8px$/), "чёрточка не 8px");
  assert(hasDeclaration(base, "background", /^var\(--line-2\)$/), "цвет чёрточки");
  const on = ruleFor(".progress-screen .prg-activity__bar.is-on::before");
  assert(hasDeclaration(on, "width", /^6px$/), "активный не 6px");
  assert(hasDeclaration(on, "height", /^var\(--h, 8px\)$/), "активный не var(--h)");
  assert(hasDeclaration(on, "background", /^var\(--accent\)$/), "активный не accent");
  assert(!/border-(top|bottom)/.test(ruleFor(".progress-screen .prg-activity").body), "оси/сетка");
});

test("строки: min-height 62, radius 0, transition none у темы", () => {
  [".progress-screen .prg-step", ".progress-screen .prg-group", ".progress-screen .prg-row", ".progress-screen .progress-topic"].forEach(
    (selector) => {
      const rule = ruleFor(selector);
      assert(rule, `нет ${selector}`);
      assert(hasDeclaration(rule, "min-height", /^62px$/), `${selector}: min-height`);
      assert(hasDeclaration(rule, "border-radius", /^0$/), `${selector}: radius`);
    }
  );
  assert(hasDeclaration(ruleFor(".progress-screen .progress-topic"), "transition", /^none$/), "transition не none");
  assert(
    hasDeclaration(ruleFor(".progress-screen .prg-empty .btn"), "min-height", /^44px$/),
    "кнопка пустого < 44"
  );
});

test("шкала темы: 3px, насечка left 75%", () => {
  const bar = ruleFor(".progress-screen .progress-topic__bar");
  assert(hasDeclaration(bar, "height", /^3px$/), "трек не 3px");
  const goal = ruleFor(".progress-screen .progress-topic__goal");
  assert(hasDeclaration(goal, "left", /^75%$/), "насечка не 75%");
});

test("«Ещё»: сброс отделён 16px и красный", () => {
  const danger = ruleFor(".progress-screen .prg-row--danger");
  assert(hasDeclaration(danger, "margin-top", /^16px$/), "нет margin-top 16");
  const title = ruleFor(".progress-screen .prg-row--danger .prg-row__title");
  assert(hasDeclaration(title, "color", /^var\(--bad\)$/), "заголовок не --bad");
});

test("фокус: --focus 2px, строки offset −2, кнопки offset 2", () => {
  const rows = rulesFor(".progress-screen .prg-step:focus-visible")[0];
  assert(rows, "нет focus-visible строк");
  assert(/outline:\s*2px solid var\(--focus\)/.test(rows.body), "кольцо не --focus");
  assert(hasDeclaration(rows, "outline-offset", /^-2px$/), "offset не −2");
  const button = ruleFor(".progress-screen .prg-empty .btn:focus-visible");
  assert(hasDeclaration(button, "outline-offset", /^2px$/), "кнопка offset не 2");
  const sheetButton = ruleFor(".modal--sheet .modal__actions .btn:focus-visible");
  assert(sheetButton && hasDeclaration(sheetButton, "outline-offset", /^2px$/), "лист offset не 2");
});

test("hover строк scoped и нейтрализует старую карточку", () => {
  const hover = rulesFor(".progress-screen .progress-topic:hover").find((rule) =>
    /border-color/.test(rule.body)
  );
  assert(hover, "нет scoped hover темы с border-color");
  assert(hasDeclaration(hover, "border-color", /^var\(--line\)$/), "hover не --line");
});

test("медиа 359.98 и prefers-reduced-motion на месте", () => {
  assert(/@media \(max-width: 359\.98px\)/.test(block), "нет медиа 359.98");
  assert(/@media \(prefers-reduced-motion: reduce\)/.test(block), "нет медиа reduced-motion");
  const reduced = rules.find((rule) =>
    rule.media.some((media) => media.includes("prefers-reduced-motion"))
  );
  assert(reduced && /transition:\s*none/.test(reduced.body), "шеврон не отключён");
});

test("лист сброса: текстовые классы и — только в блоке, без правки .modal--sheet", () => {
  assert(ruleFor(".modal--sheet .prg-sheet__lead"), "нет .prg-sheet__lead");
  const warn = ruleFor(".modal--sheet .prg-sheet__warn");
  assert(warn, "нет .prg-sheet__warn");
  assert(/mono/.test(warn.body), "warn не mono");
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

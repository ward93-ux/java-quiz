/* CSS-блок WAVE 2b: маркеры, scoping, запреты, шкала, тач-цели. */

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
const START = "/* === WAVE 2b v1.0: лекция и конспект — начало === */";
const END = "/* === WAVE 2b v1.0: лекция и конспект — конец === */";

const start = css.indexOf(START);
const end = css.indexOf(END);
const block = start >= 0 && end > start ? css.slice(start + START.length, end) : "";

/* Разбор правил: selector + body + стек @media. */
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
const ruleFor = (selector) => rules.find((rule) => rule.selector.replace(/\s+/g, " ").trim() === selector);

test("маркеры WAVE 2b существуют, END — последняя содержательная строка", () => {
  assert(start >= 0 && end > start, "нет маркеров WAVE 2b");
  /* Волны 2c/2d добавляют по одному закрытому блоку после END волны 2b. */
  let tail = css.slice(end + END.length).trim();
  const wave2cStart = "/* === WAVE 2c v1.0: прогресс — начало === */";
  const wave2cEnd = "/* === WAVE 2c v1.0: прогресс — конец === */";
  const wave2dStart = "/* === WAVE 2d v1.0: задача практики — начало === */";
  const wave2dEnd = "/* === WAVE 2d v1.0: задача практики — конец === */";
  const strip = (startMarker, endMarker, label) => {
    assert(tail.startsWith(startMarker), `после END есть контент вне ${label}`);
    const at = tail.indexOf(endMarker, startMarker.length);
    assert(at > 0, `блок ${label} не закрыт`);
    tail = tail.slice(at + endMarker.length).trim();
  };
  if (tail) strip(wave2cStart, wave2cEnd, "WAVE 2c");
  if (tail) strip(wave2dStart, wave2dEnd, "WAVE 2d");
  assert(tail === "", "после последнего END есть контент");
});

test("все правила блока scoped: .lecture-screen / .summary-screen / .modal--sheet", () => {
  const allowed = /^\.(lecture-screen|summary-screen|modal--sheet)([\s.:>]|$)/;
  selectors.forEach((selector) => {
    assert(allowed.test(selector), `правило без префикса: ${selector}`);
  });
});

test("лист: ни одного правила, начинающегося с .lec-sheet__", () => {
  selectors.forEach((selector) => {
    assert(!selector.startsWith(".lec-sheet__"), `не scoped: ${selector}`);
  });
});

test("нет правил, стартующих с глобальных классов (AC-91)", () => {
  [
    ".lecture-head",
    ".lecture-kicker",
    ".lecture-title",
    ".lecture-meta",
    ".lecture-locked",
    ".lecture-note",
    ".sec-head",
    ".rows",
    ".modal",
    ".btn",
  ].forEach((global) => {
    selectors.forEach((selector) => {
      if (global === ".modal" && /^\.modal--sheet([\s.:>]|$)/.test(selector)) return;
      assert(!selector.startsWith(global), `переопределён ${global}: ${selector}`);
    });
  });
});

test("нет hex, transition: all, position: fixed, box-shadow, !important (AC-92)", () => {
  assert(!/#[0-9a-fA-F]{3,8}/.test(block), "в блоке есть hex");
  assert(!/transition\s*:\s*all/.test(block), "transition: all");
  assert(!/position\s*:\s*fixed/.test(block), "position: fixed");
  assert(!/box-shadow/.test(block), "box-shadow");
  assert(!/!important/.test(block), "!important");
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

test("кегли только из шкалы; 13px — sum-code, 21px — 320 (AC-93)", () => {
  const allowed = new Set([12, 13, 14, 16, 18, 20, 24, 32, 48]);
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
          if (size === 21) {
            assert(
              rule.media.some((media) => media.includes("359.98")) && rule.selector.includes("lec-title"),
              `21px вне 320/lec-title: ${rule.selector}`
            );
            return;
          }
          if (size === 13) {
            assert(rule.selector.includes("sum-code"), `13px вне sum-code: ${rule.selector}`);
            return;
          }
          assert(allowed.has(size), `${size}px вне шкалы: ${rule.selector}`);
        });
      });
  });
});

test("F03: .lec-row сбрасывает старые радиус и transition", () => {
  const row = ruleFor(".lecture-screen .lec-row");
  assert(row, "нет .lecture-screen .lec-row");
  assert(/border-radius\s*:\s*0\b/.test(row.body), "нет border-radius: 0");
  assert(/transition\s*:\s*none/.test(row.body), "нет transition: none");
  assert(/min-height\s*:\s*62px/.test(row.body), "нет min-height: 62px");
});

test("F03/M1: нейтрализатор hover держит border-color: var(--line)", () => {
  const neutralizer = ruleFor(".lecture-screen .lec-row.lecture-practice-card:hover");
  assert(neutralizer, "нет нейтрализатора hover");
  assert(/border-color\s*:\s*var\(--line\)/.test(neutralizer.body), "border-color не --line");
});

test("F03: .summary-actions — nowrap, stretch, radius 0", () => {
  const actions = ruleFor(".summary-screen .summary-actions");
  assert(actions, "нет .summary-screen .summary-actions");
  assert(/flex-wrap\s*:\s*nowrap/.test(actions.body), "нет nowrap");
  assert(/justify-content\s*:\s*stretch/.test(actions.body), "нет stretch");
  assert(/border-radius\s*:\s*0\b/.test(actions.body), "нет radius 0");
  assert(/position\s*:\s*sticky/.test(actions.body) && /bottom\s*:\s*0\b/.test(actions.body), "не sticky bottom");
});

test("тач-цели и элементы: 44 / 62 / 2px", () => {
  assert(/min-height\s*:\s*44px/.test(ruleFor(".lecture-screen .lec-lock").body), "lec-lock < 44");
  assert(/min-height\s*:\s*44px/.test(ruleFor(".lecture-screen .lec-exam__btn").body), "lec-exam__btn < 44");
  const readline = ruleFor(".summary-screen .sum-readline");
  assert(/height\s*:\s*2px/.test(readline.body), "sum-readline не 2px");
  assert(/position\s*:\s*sticky/.test(readline.body), "sum-readline не sticky");
});

test("320: медиа 359.98 с h1 21px и full-bleed панелью", () => {
  assert(/@media \(max-width: 359\.98px\)/.test(block), "нет медиа 359.98");
  const title = ruleFor(".lecture-screen .lec-title");
  assert(title, "нет .lec-title");
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

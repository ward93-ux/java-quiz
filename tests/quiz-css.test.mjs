/* CSS волны 2: маркеры и EOF, scoping, запреты и шкала
   (ТЗ волны 2, §8.3 п.3; AC-02, AC-03, AC-04, AC-05). Файл читается как
   текст, браузер не нужен. */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const css = readFileSync(join(ROOT, "css/styles.css"), "utf8");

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

const START = "/* === WAVE 2 v0.2: квиз и результат — начало === */";
const END = "/* === WAVE 2 v0.2: квиз и результат — конец === */";

const startIndex = css.indexOf(START);
const endIndex = css.indexOf(END);
const block = startIndex >= 0 && endIndex > startIndex ? css.slice(startIndex + START.length, endIndex) : "";
const outside = css.slice(0, startIndex) + css.slice(endIndex + END.length);

/* Разбор правил: селектор + тело + стек media-контекстов. */
const parseRules = (source) => {
  const clean = source.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [];
  const walk = (text, media) => {
    let position = 0;
    while (position < text.length) {
      const open = text.indexOf("{", position);
      if (open < 0) break;
      const selector = text.slice(position, open).trim();
      let depth = 1;
      let cursor = open + 1;
      for (; cursor < text.length && depth > 0; cursor += 1) {
        if (text[cursor] === "{") depth += 1;
        else if (text[cursor] === "}") depth -= 1;
      }
      const body = text.slice(open + 1, cursor - 1);
      if (/^@media/.test(selector)) walk(body, [...media, selector]);
      else if (!/^@/.test(selector) && selector) rules.push({ selector, body, media });
      position = cursor;
    }
  };
  walk(clean, []);
  return rules;
};

const rules = parseRules(block);
const OUTSIDE_RULES = parseRules(outside);
const declarations = (body, property) => {
  const found = [];
  body.split(";").forEach((part) => {
    const colon = part.indexOf(":");
    if (colon < 0) return;
    if (part.slice(0, colon).trim() === property) found.push(part.slice(colon + 1).trim());
  });
  return found;
};
const selectorsOf = (rule) => rule.selector.split(",").map((part) => part.trim()).filter(Boolean);

/* ---------- AC-03: маркеры, EOF, баланс ---------- */

test("AC-03: маркеры WAVE 2 и закрывающий маркер последний", () => {
  assert(startIndex >= 0, "нет начального маркера WAVE 2");
  assert(endIndex > startIndex, "нет конечного маркера WAVE 2");
  /* Волны 2b и 2c добавляют по одному закрытому блоку после END волны 2. */
  let tail = css.slice(endIndex + END.length).trim();
  const wave2bStart = "/* === WAVE 2b v1.0: лекция и конспект — начало === */";
  const wave2bEnd = "/* === WAVE 2b v1.0: лекция и конспект — конец === */";
  if (tail) {
    assert(tail.startsWith(wave2bStart), "после END волны 2 есть контент вне WAVE 2b");
    const wave2bAt = tail.indexOf(wave2bEnd);
    assert(wave2bAt > 0, "блок WAVE 2b не закрыт");
    tail = tail.slice(wave2bAt + wave2bEnd.length).trim();
  }
  const wave2cStart = "/* === WAVE 2c v1.0: прогресс — начало === */";
  const wave2cEnd = "/* === WAVE 2c v1.0: прогресс — конец === */";
  const wave2dStart = "/* === WAVE 2d v1.0: задача практики — начало === */";
  const wave2dEnd = "/* === WAVE 2d v1.0: задача практики — конец === */";
  const strip = (startMarker, endMarker, label) => {
    assert(tail.startsWith(startMarker), `после WAVE 2b есть контент вне блока ${label}`);
    const at = tail.indexOf(endMarker, startMarker.length);
    assert(at > 0, `блок ${label} не закрыт`);
    tail = tail.slice(at + endMarker.length).trim();
  };
  if (tail) strip(wave2cStart, wave2cEnd, "WAVE 2c");
  if (tail) strip(wave2dStart, wave2dEnd, "WAVE 2d");
  assert(tail === "", "после WAVE 2d есть контент");
  assert(css.indexOf(START) === startIndex, "начальный маркер WAVE 2 встречается дважды");
});

test("AC-03: баланс скобок в файле сходится", () => {
  let depth = 0;
  for (const char of css) {
    if (char === "{") depth += 1;
    else if (char === "}") depth -= 1;
    assert(depth >= 0, "лишняя закрывающая скобка");
  }
  assert(depth === 0, `баланс скобок: ${depth}`);
});

test("AC-03: блок волны 2 не пуст и содержит оба экрана", () => {
  assert(rules.length > 20, `правил в блоке: ${rules.length}`);
  assert(block.includes(".quiz-screen {"), "нет контейнера квиза");
  assert(block.includes(".result-screen .result-big"), "нет результата");
});

/* ---------- AC-02: scoping ---------- */

const SHARED = /\.(option|feedback|quiz-head|quiz-progress|question|mistake|result-actions)/;

test("AC-02: каждое правило общих классов начинается с .quiz-screen/.result-screen", () => {
  rules.forEach((rule) => {
    selectorsOf(rule).forEach((selector) => {
      if (!SHARED.test(selector)) return;
      const scoped =
        selector.startsWith(".quiz-screen") || selector.startsWith(".result-screen");
      assert(scoped, `не scoped селектор в блоке волны 2: «${selector}»`);
    });
  });
});

test("AC-02: все правила блока вообще scoped (нет глобальных новинок)", () => {
  rules.forEach((rule) => {
    selectorsOf(rule).forEach((selector) => {
      const scoped =
        selector.startsWith(".quiz-screen") || selector.startsWith(".result-screen");
      assert(scoped, `правило вне .quiz-screen/.result-screen: «${selector}»`);
    });
  });
});

test("AC-02: старые правила .option вне блока не переписаны (сессии «Разбора»)", () => {
  const base = OUTSIDE_RULES.find((rule) => rule.selector.trim() === ".option");
  assert(base, "не найдено старое базовое правило .option");
  assert(
    declarations(base.body, "font-size").includes("var(--fs-md)"),
    "старый .option потерял font-size: var(--fs-md) (15.5 px)"
  );
  assert(
    declarations(base.body, "border-radius").includes("12px"),
    "старый .option потерял border-radius: 12px"
  );
  assert(!outside.includes(".quiz-screen"), "вне блока есть .quiz-screen");
  assert(!outside.includes(".result-screen"), "вне блока есть .result-screen");
});

/* ---------- AC-04: запреты ---------- */

test("AC-04: нет transition: all, hex, position: fixed, внешних теней", () => {
  assert(!/transition\s*:\s*all/.test(block), "в блоке есть transition: all");
  assert(!/#[0-9a-fA-F]{3,8}\b/.test(block), `в блоке есть hex: ${(block.match(/#[0-9a-fA-F]{3,8}\b/g) || []).join(", ")}`);
  assert(!/position\s*:\s*fixed/.test(block), "в блоке есть position: fixed");
  rules.forEach((rule) => {
    declarations(rule.body, "box-shadow").forEach((value) => {
      assert(
        value === "none" || value.startsWith("inset"),
        `внешняя тень в «${rule.selector}»: ${value}`
      );
    });
  });
});

test("AC-04: animation только none, hover только scoped", () => {
  rules.forEach((rule) => {
    declarations(rule.body, "animation").forEach((value) => {
      assert(value === "none", `анимация в «${rule.selector}»: ${value}`);
    });
    selectorsOf(rule).forEach((selector) => {
      if (!selector.includes(":hover")) return;
      assert(
        selector.startsWith(".quiz-screen") || selector.startsWith(".result-screen"),
        `hover вне экрана: «${selector}»`
      );
    });
  });
});

test("AC-04: видимая hover-реакция только в @media (hover: hover) and (pointer: fine)", () => {
  const hoverRules = [];
  rules.forEach((rule) => {
    selectorsOf(rule).forEach((selector) => {
      if (selector.includes(":hover")) hoverRules.push({ selector, rule });
    });
  });
  assert(hoverRules.length >= 2, `hover-правил: ${hoverRules.length}`);
  hoverRules.forEach(({ selector, rule }) => {
    const inMedia = rule.media.some((query) =>
      query.replace(/\s+/g, " ").includes("@media (hover: hover) and (pointer: fine)")
    );
    if (inMedia) return;
    /* вне media допустим только нейтрализатор, возвращающий default (F11) */
    const border = declarations(rule.body, "border-color");
    const background = declarations(rule.body, "background");
    assert(
      border.includes("var(--control)") &&
        background.includes("var(--surface)") &&
        declarations(rule.body, "padding").length === 0,
      `вне media есть видимая hover-реакция: «${selector}»`
    );
  });
});

/* ---------- AC-05: шкала ---------- */

const ALLOWED = new Set([11, 12, 13, 14, 16, 18, 19, 20, 24, 32, 48]);

const fontSizes = (rule) => {
  const sizes = [];
  declarations(rule.body, "font-size").forEach((value) => {
    [...value.matchAll(/(\d+(?:\.\d+)?)px/g)].forEach((match) => sizes.push(Number(match[1])));
  });
  declarations(rule.body, "font").forEach((value) => {
    /* в шорткате первый px — размер, второй (после /) — line-height */
    const match = value.match(/(\d+(?:\.\d+)?)px/);
    if (match) sizes.push(Number(match[1]));
  });
  return sizes;
};

test("AC-05: все размеры шрифта из шкалы 11–48", () => {
  const seen = new Set();
  rules.forEach((rule) => {
    fontSizes(rule).forEach((size) => {
      seen.add(size);
      assert(ALLOWED.has(size), `размер ${size}px вне шкалы в «${rule.selector}»`);
    });
  });
  [10, 12.5, 13.5, 14.5, 15].forEach((size) =>
    assert(!seen.has(size), `в блоке есть запрещённый размер ${size}px`)
  );
});

test("AC-05: 13 px — только у .code-block (роль «чтение»)", () => {
  rules.forEach((rule) => {
    if (!fontSizes(rule).includes(13)) return;
    assert(rule.selector.includes("code-block"), `13 px вне code-block: «${rule.selector}»`);
  });
});

test("AC-05: 19 px — только внутри @media (max-width: 359.98px) для .question__text", () => {
  let found = 0;
  rules.forEach((rule) => {
    if (!fontSizes(rule).includes(19)) return;
    found += 1;
    const inMedia = rule.media.some((query) =>
      query.replace(/\s+/g, " ").includes("@media (max-width: 359.98px)")
    );
    assert(inMedia, `19 px вне media 359.98: «${rule.selector}»`);
    assert(rule.selector.includes(".question__text"), `19 px не у заголовка: «${rule.selector}»`);
  });
  assert(found === 1, `объявлений 19 px: ${found}`);
});

/* ---------- AC-32: reduced motion ---------- */

test("AC-32: reduced motion гасит переходы и анимации новых элементов", () => {
  const reduced = rules.filter((rule) =>
    rule.media.some((query) =>
      query.replace(/\s+/g, " ").includes("@media (prefers-reduced-motion: reduce)")
    )
  );
  assert(reduced.length >= 1, "нет @media (prefers-reduced-motion: reduce) в блоке");
  const joined = reduced.map((rule) => `${rule.selector} { ${rule.body} }`).join("\n");
  [".quiz-screen .option", ".quiz-screen .feedback", ".result-screen .mistake__row"].forEach((selector) =>
    assert(joined.includes(selector), `нет «${selector}» в reduced motion`)
  );
  assert(/transition:\s*none/.test(joined), "нет transition: none");
  assert(/animation:\s*none/.test(joined), "нет animation: none");
  assert(/transform:\s*none/.test(joined), "нет transform: none для :active");
});

/* ---------- Маркеры обязательных правил из ТЗ 3.1–3.6 ---------- */

test("ключевые правила волны 2 объявлены", () => {
  const needles = [
    ".quiz-screen { display: flex; flex-direction: column;",
    "min-height: calc(100dvh - var(--topbar-h, 53px))",
    ".quiz-screen .quiz-bar { position: sticky;",
    "inset 2px 0 0 var(--accent)",
    "inset 4px 0 0 var(--ok)",
    "inset 4px 0 0 var(--bad)",
    "--dim-opacity",
    ".result-screen .result-big",
    ".result-screen .mistake:not(.is-open) .mistake__body { display: none; }",
  ];
  needles.forEach((needle) => assert(block.includes(needle), `нет «${needle}»`));
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

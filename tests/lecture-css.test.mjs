/* CSS компонентов «Лекция» и «Конспект»: маркеров нет, файл читается целиком.
   Проверяем scoping, запреты, маршрут, строки, баннер причины, лист,
   полосу чтения, липкую панель, 320 и reduced-motion. */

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
      rules.push({
        selector: prelude,
        selectors: prelude.split(",").map((part) => part.trim()).filter(Boolean),
        body,
        media: stack.slice(),
      });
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

const rules = parseRules(css);

const rulesFor = (selector) => rules.filter((rule) => rule.selectors.includes(selector));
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

/* Селекторы компонентов лекции/конспекта и их листа. */
const isComponentSelector = (selector) =>
  /\.lec-|\.lec-sheet__|\[data-topics\]/.test(selector) ||
  /\.sum-/.test(selector) ||
  selector === ".modal--sheet" ||
  /^\.modal--sheet \.modal__(card|title|text)([\s.:>#\[]|$)/.test(selector);

const componentRules = rules.filter((rule) => rule.selectors.some(isComponentSelector));
const componentSelectors = [...new Set(componentRules.flatMap((rule) => rule.selectors))];

test("WAVE 2b схлопнут: маркера нет, компоненты в базовой секции", () => {
  assert(!css.includes("WAVE 2b"), "маркер WAVE 2b остался в файле");
  const head = css.indexOf(".lecture-screen .lec-head");
  const nextComponent = css.indexOf(".topbar__back {");
  assert(head >= 0, "нет .lecture-screen .lec-head");
  assert(nextComponent > head, "правила лекции не в секции компонента");

  /* Пока в файле есть волны-патчи, лекция не должна снова оказаться в хвосте. */
  const firstPatch = css.search(/\/\* === (?:PILOT|WAVE)\b/);
  if (firstPatch >= 0) {
    const tail = css.slice(firstPatch);
    [".lecture-screen", ".lec-", ".sum-", ".summary-screen"].forEach((needle) => {
      assert(!tail.includes(needle), `компонент остался в хвосте-патче: ${needle}`);
    });
  }
});

test("все селекторы компонентов scoped: .lecture-screen / .summary-screen / .modal--sheet", () => {
  const allowed = /^(\.lecture-screen|\.summary-screen|\.modal--sheet)([\s.:>#\[]|$)/;
  assert(componentSelectors.length >= 30, `селекторов компонента: ${componentSelectors.length}`);
  componentSelectors.forEach((selector) => {
    assert(allowed.test(selector), `правило без префикса: ${selector}`);
  });
});

/* Старые базовые правила лекции/конспекта: если вернуть любое из них,
   компонент снова начнёт зависеть от порядка и дублей. */
const LEGACY = [
  ".lecture-back",
  ".lecture-back:hover",
  ".lecture-done",
  ".lecture-section",
  ".lecture-section h2",
  ".lecture-count",
  ".lecture-muted",
  ".lecture-notes",
  ".lecture-note",
  ".lecture-note h3",
  ".lecture-note p",
  ".lecture-note pre",
  ".lecture-topics",
  ".lecture-topic",
  ".lecture-topic:hover",
  ".lecture-topic__body",
  ".lecture-topic__title",
  ".lecture-topic__meta",
  ".lecture-topic__state",
  ".lecture-next",
  ".lecture-block",
  "button.lecture-block",
  "button.lecture-block:hover",
  ".lecture-block__head",
  ".lecture-block__title",
  ".lecture-block__bar",
  ".lecture-practice-task",
  ".lecture-practice-task__title",
  ".lecture-practice-card",
  ".lecture-practice-card:hover",
  ".lecture-practice-card__icon",
  ".lecture-practice-card__body",
  ".lecture-practice-card__head",
  ".lecture-practice-card__bar",
  ".summary-bar",
  ".summary-bar .btn",
  ".summary-actions",
  ".summary-actions .btn",
  ".summary-read",
  ".summary-status.is-done",
];

test("старые базовые правила лекции и конспекта удалены (AC-91)", () => {
  LEGACY.forEach((selector) => {
    assert(rulesFor(selector).length === 0, `осталось глобальное правило ${selector}`);
  });
  assert(rulesFor(".lecture-screen").length === 1, ".lecture-screen объявлен не один раз");
  assert(rulesFor(".summary-screen").length === 1, ".summary-screen объявлен не один раз");
  assert(ruleFor(".summary-screen .summary-actions"), "нет .summary-screen .summary-actions");
});

test("старый .lecture-practice-card остался только классом-курсором", () => {
  const cursor = ruleFor(".lecture-screen .lec-row.lecture-practice-card");
  assert(cursor, "нет scoped курсора строки практики");
  assert(hasDeclaration(cursor, "cursor", /^pointer$/), "курсор не pointer");
  assert(!rules.some((rule) => rule.selectors.some((selector) => /^\.lecture-practice-card/.test(selector))), "вернулось глобальное правило карточки");
});

test("нет hex, transition: all, position: fixed, box-shadow, !important (AC-92)", () => {
  componentRules.forEach((rule) => {
    assert(!/#[0-9a-fA-F]{3,8}/.test(rule.body), `в правиле есть hex: ${rule.selector}`);
    assert(!/transition\s*:\s*all/.test(rule.body), `transition: all: ${rule.selector}`);
    assert(!/position\s*:\s*fixed/.test(rule.body), `position: fixed: ${rule.selector}`);
    assert(!/box-shadow/.test(rule.body), `box-shadow: ${rule.selector}`);
    assert(!/!\s*important/i.test(rule.body), `!important: ${rule.selector}`);
  });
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
  componentRules.forEach((rule) => {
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

test("шапка: .lec-head 14px сверху, kicker 12 mono uppercase", () => {
  const head = ruleFor(".lecture-screen .lec-head");
  assert(head, "нет .lec-head");
  assert(hasDeclaration(head, "margin", /^0$/), "margin не 0");
  assert(hasDeclaration(head, "padding", /^14px 0 0$/), "padding не 14px 0 0");
  const kicker = ruleFor(".lecture-screen .lec-kicker");
  assert(kicker, "нет .lec-kicker");
  assert(hasDeclaration(kicker, "font", /12px\/1\.4 var\(--font-mono\)/), "kicker не 12 mono");
  assert(hasDeclaration(kicker, "text-transform", /^uppercase$/), "kicker не uppercase");
  assert(hasDeclaration(kicker, "letter-spacing", /^\.08em$/), "kicker letter-spacing");
});

test(".lec-title: 24/700, −0.028em, 1.12; на 320 — 21px", () => {
  const title = ruleFor(".lecture-screen .lec-title");
  assert(title, "нет .lec-title");
  assert(hasDeclaration(title, "font-size", /^24px$/), "font-size не 24");
  assert(hasDeclaration(title, "font-weight", /^700$/), "font-weight не 700");
  assert(hasDeclaration(title, "line-height", /^1\.12$/), "line-height");
  assert(hasDeclaration(title, "letter-spacing", /^-\.028em$/), "letter-spacing");
  assert(hasDeclaration(title, "overflow-wrap", /^anywhere$/), "overflow-wrap");
  const small = rulesFor(".lecture-screen .lec-title").find((rule) =>
    rule.media.some((media) => media.includes("359.98"))
  );
  assert(small && hasDeclaration(small, "font-size", /^21px$/), "нет 21px на 320");
});

test("маршрут: 3 сегмента, шов 2px, is-done → accent, is-now → accent-line", () => {
  const route = ruleFor(".lecture-screen .lec-route");
  assert(route, "нет .lec-route");
  assert(hasDeclaration(route, "display", /^flex$/), "маршрут не flex");
  assert(hasDeclaration(route, "gap", /^2px$/), "gap не 2px");
  const item = ruleFor(".lecture-screen .lec-route__i");
  assert(item, "нет .lec-route__i");
  assert(hasDeclaration(item, "border-top", /^2px solid var\(--surface-2\)$/), "шов не 2px");
  assert(hasDeclaration(item, "flex", /^1$/), "сегмент не flex: 1");
  const done = ruleFor(".lecture-screen .lec-route__i.is-done");
  assert(done && hasDeclaration(done, "border-top-color", /^var\(--accent\)$/), "is-done не accent");
  const now = ruleFor(".lecture-screen .lec-route__i.is-now");
  assert(now && hasDeclaration(now, "border-top-color", /^var\(--accent-line\)$/), "is-now не accent-line");
});

test("F03: .lec-row — grid, min-height 62, radius 0, transition none", () => {
  const row = ruleFor(".lecture-screen .lec-row");
  assert(row, "нет .lecture-screen .lec-row");
  assert(hasDeclaration(row, "display", /^grid$/), "не grid");
  assert(hasDeclaration(row, "grid-template-columns", /^minmax\(0, 1fr\) auto$/), "не 2 колонки");
  assert(hasDeclaration(row, "min-height", /^62px$/), "нет min-height: 62px");
  assert(hasDeclaration(row, "border-radius", /^0$/), "нет border-radius: 0");
  assert(hasDeclaration(row, "transition", /^none$/), "нет transition: none");
  assert(hasDeclaration(row, "border-bottom", /^1px solid var\(--line\)$/), "нижний шов не --line");
});

test("строка: title 16/600, meta 12 mono, sub — 2 строки, right — accent", () => {
  const title = ruleFor(".lecture-screen .lec-row__title");
  assert(title, "нет .lec-row__title");
  assert(hasDeclaration(title, "font-size", /^16px$/), "title не 16");
  assert(hasDeclaration(title, "font-weight", /^600$/), "title не 600");
  const meta = ruleFor(".lecture-screen .lec-row__meta");
  assert(meta, "нет .lec-row__meta");
  assert(hasDeclaration(meta, "font", /12px\/1\.45 var\(--font-mono\)/), "meta не 12 mono");
  const sub = ruleFor(".lecture-screen .lec-row__sub");
  assert(sub, "нет .lec-row__sub");
  assert(hasDeclaration(sub, "font-size", /^14px$/), "sub не 14");
  assert(hasDeclaration(sub, "-webkit-line-clamp", /^2$/), "sub не в 2 строки");
  const right = ruleFor(".lecture-screen .lec-row__right");
  assert(right, "нет .lec-row__right");
  assert(hasDeclaration(right, "color", /^var\(--accent\)$/), "right не accent");
  assert(hasDeclaration(right, "justify-self", /^end$/), "right не справа");
  assert(hasDeclaration(ruleFor(".lecture-screen .lec-row.is-done .lec-row__right"), "color", /^var\(--ok\)$/), "done не --ok");
  assert(hasDeclaration(ruleFor(".lecture-screen .lec-row.is-locked .lec-row__title"), "color", /^var\(--text-2\)$/), "locked title");
  assert(hasDeclaration(ruleFor(".lecture-screen .lec-row.is-locked .lec-row__right"), "color", /^var\(--text-3\)$/), "locked right");
});

test("шкала практики: 3px, заливка accent, ширина из --w", () => {
  const bar = ruleFor(".lecture-screen .lec-bar");
  assert(bar, "нет .lec-bar");
  assert(hasDeclaration(bar, "height", /^3px$/), "трек не 3px");
  assert(hasDeclaration(bar, "background", /^var\(--surface-2\)$/), "трек не surface-2");
  const fill = ruleFor(".lecture-screen .lec-bar > span");
  assert(fill, "нет заливки .lec-bar > span");
  assert(hasDeclaration(fill, "width", /^var\(--w, 0%\)$/), "ширина не var(--w)");
  assert(hasDeclaration(fill, "background", /^var\(--accent\)$/), "заливка не accent");
});

test("закрытая лекция: 44px, пунктир, заголовок внутри", () => {
  const lock = ruleFor(".lecture-screen .lec-lock");
  assert(lock, "нет .lec-lock");
  assert(hasDeclaration(lock, "min-height", /^44px$/), "lec-lock < 44");
  assert(hasDeclaration(lock, "border", /^1px dashed var\(--line-2\)$/), "не пунктир");
  assert(hasDeclaration(lock, "border-radius", /^var\(--r-8\)$/), "radius не r-8");
  assert(hasDeclaration(lock, "font", /14px\/1\.5 var\(--font-ui\)/), "шрифт не 14 UI");
  assert(hasDeclaration(ruleFor(".lecture-screen .lec-lock__title"), "font-weight", /^600$/), "заголовок не 600");
});

test("баннер причины: .lec-exam, is-locked — пунктир, кнопка 44", () => {
  const exam = ruleFor(".lecture-screen .lec-exam");
  assert(exam, "нет .lec-exam");
  assert(hasDeclaration(exam, "margin-top", /^14px$/), "margin-top не 14");
  assert(hasDeclaration(exam, "padding", /^14px$/), "padding не 14");
  assert(hasDeclaration(exam, "border", /^1px solid var\(--line-2\)$/), "рамка не line-2");
  assert(hasDeclaration(exam, "border-radius", /^var\(--r-8\)$/), "radius не r-8");
  assert(hasDeclaration(exam, "background", /^var\(--surface\)$/), "фон не surface");
  const locked = ruleFor(".lecture-screen .lec-exam.is-locked");
  assert(locked && hasDeclaration(locked, "border-style", /^dashed$/), "is-locked не пунктир");
  assert(hasDeclaration(locked, "background", /^transparent$/), "is-locked не прозрачный");
  assert(hasDeclaration(ruleFor(".lecture-screen .lec-exam__text"), "font-size", /^16px$/), "текст не 16");
  assert(hasDeclaration(ruleFor(".lecture-screen .lec-exam__now"), "font", /12px\/1\.45 var\(--font-mono\)/), "now не 12 mono");
  assert(hasDeclaration(ruleFor(".lecture-screen .lec-exam .btn"), "width", /^100%$/), "кнопка экзамена не 100%");
  const button = ruleFor(".lecture-screen .lec-exam__btn");
  assert(button, "нет .lec-exam__btn");
  assert(hasDeclaration(button, "min-height", /^44px$/), "lec-exam__btn < 44");
  assert(hasDeclaration(button, "border", /^1px dashed var\(--line-2\)$/), "кнопка не пунктир");
  const next = ruleFor(".lecture-screen .lec-next");
  assert(next, "нет .lec-next");
  assert(hasDeclaration(next, "width", /^100%$/), "next не 100%");
  assert(hasDeclaration(next, "margin-top", /^24px$/), "next margin-top");
  assert(hasDeclaration(next, "align-self", /^stretch$/), "next не stretch");
});

test("полоса чтения: sticky 2px, заливка accent, ширина из --read", () => {
  const line = ruleFor(".summary-screen .sum-readline");
  assert(line, "нет .sum-readline");
  assert(hasDeclaration(line, "position", /^sticky$/), "не sticky");
  assert(hasDeclaration(line, "top", /^var\(--topbar-h, 52px\)$/), "top не topbar-h");
  assert(hasDeclaration(line, "z-index", /^3$/), "z-index не 3");
  assert(hasDeclaration(line, "height", /^2px$/), "полоса не 2px");
  assert(hasDeclaration(line, "margin", /^0 -16px$/), "полоса не край в край");
  assert(hasDeclaration(line, "background", /^var\(--surface-2\)$/), "трек не surface-2");
  const fill = ruleFor(".summary-screen .sum-readline i");
  assert(fill, "нет заливки полосы");
  assert(hasDeclaration(fill, "height", /^2px$/), "заливка не 2px");
  assert(hasDeclaration(fill, "width", /^var\(--read, 0%\)$/), "ширина не var(--read)");
  assert(hasDeclaration(fill, "background", /^var\(--accent\)$/), "заливка не accent");
});

test("конспект: блоки 18/16/13, шов --line, код на --code-bg", () => {
  assert(hasDeclaration(ruleFor(".summary-screen .sum-blocks"), "margin-top", /^6px$/), "sum-blocks margin");
  const block = ruleFor(".summary-screen .sum-block");
  assert(block, "нет .sum-block");
  assert(hasDeclaration(block, "padding", /^18px 0$/), "padding не 18px 0");
  assert(hasDeclaration(block, "border-top", /^1px solid var\(--line\)$/), "верхний шов не --line");
  assert(hasDeclaration(ruleFor(".summary-screen .sum-block h2"), "font-size", /^18px$/), "h2 не 18");
  assert(hasDeclaration(ruleFor(".summary-screen .sum-block h2"), "font-weight", /^600$/), "h2 не 600");
  assert(hasDeclaration(ruleFor(".summary-screen .sum-block p"), "font-size", /^16px$/), "p не 16");
  assert(hasDeclaration(ruleFor(".summary-screen .sum-block p"), "line-height", /^1\.55$/), "p line-height");
  const code = ruleFor(".summary-screen .sum-code");
  assert(code, "нет .sum-code");
  assert(hasDeclaration(code, "font", /13px\/1\.65 var\(--font-mono\)/), "код не 13 mono");
  assert(hasDeclaration(code, "background", /^var\(--code-bg\)$/), "фон кода");
  assert(hasDeclaration(code, "tab-size", /^2$/), "tab-size");
  assert(hasDeclaration(ruleFor(".summary-screen .sum-state"), "color", /^var\(--text-3\)$/), "state не text-3");
  assert(hasDeclaration(ruleFor(".summary-screen .sum-state.is-done"), "color", /^var\(--ok\)$/), "state done не --ok");
});

test("F03: липкая панель — nowrap, stretch, radius 0, safe-area", () => {
  const actions = ruleFor(".summary-screen .summary-actions");
  assert(actions, "нет .summary-screen .summary-actions");
  assert(hasDeclaration(actions, "position", /^sticky$/), "не sticky");
  assert(hasDeclaration(actions, "bottom", /^0$/), "не sticky bottom");
  assert(hasDeclaration(actions, "z-index", /^var\(--z-dock\)$/), "z-index не z-dock");
  assert(hasDeclaration(actions, "flex-wrap", /^nowrap$/), "нет nowrap");
  assert(hasDeclaration(actions, "align-items", /^stretch$/), "нет stretch");
  assert(hasDeclaration(actions, "justify-content", /^stretch$/), "justify не stretch");
  assert(hasDeclaration(actions, "gap", /^8px$/), "gap не 8");
  assert(hasDeclaration(actions, "border-radius", /^0$/), "нет radius 0");
  assert(hasDeclaration(actions, "border-top", /^1px solid var\(--line-2\)$/), "верхний шов");
  assert(hasDeclaration(actions, "padding", /10px 16px calc\(10px \+ env\(safe-area-inset-bottom\)\)/), "safe-area");
  const button = ruleFor(".summary-screen .summary-actions .btn");
  assert(button && hasDeclaration(button, "flex", /^1 1 auto$/), "кнопки не 1 1 auto");
});

test("фокус: --focus 2px, строки offset −2, кнопки offset 2", () => {
  const row = ruleFor(".lecture-screen .lec-row:focus-visible");
  assert(row, "нет focus-visible строки");
  assert(/outline:\s*2px solid var\(--focus\)/.test(row.body), "кольцо не --focus");
  assert(hasDeclaration(row, "outline-offset", /^-2px$/), "строка offset не −2");
  assert(hasDeclaration(ruleFor(".lecture-screen .lec-lock:focus-visible"), "outline-offset", /^-2px$/), "замок offset");
  const button = ruleFor(".lecture-screen .lec-exam__btn:focus-visible");
  assert(button && hasDeclaration(button, "outline-offset", /^2px$/), "кнопка offset не 2");
  const summaryButton = ruleFor(".summary-screen .summary-actions .btn:focus-visible");
  assert(summaryButton && hasDeclaration(summaryButton, "outline-offset", /^2px$/), "панель offset не 2");
  assert(hasDeclaration(ruleFor(".lecture-screen .lec-row:active"), "background-color", /^var\(--surface-2\)$/), "active фон");
});

test("hover строк — только внутри @media (hover: hover), глобального нет", () => {
  const hover = rulesFor(".lecture-screen .lec-row:hover");
  assert(hover.length === 1, `правил .lec-row:hover: ${hover.length}`);
  assert(hover[0].media.some((media) => media.includes("hover: hover")), "hover вне media");
  assert(hasDeclaration(hover[0], "background-color", /^var\(--surface-2\)$/), "hover-фон не surface-2");
  assert(!rules.some((rule) => rule.selectors.includes(".lecture-practice-card:hover")), "вернулся hover старой карточки");
});

test("лист: .modal--sheet снизу, строки 9px, значение tabular-nums", () => {
  const sheet = ruleFor(".modal--sheet");
  assert(sheet, "нет .modal--sheet");
  assert(hasDeclaration(sheet, "align-items", /^end$/), "лист не снизу");
  assert(hasDeclaration(sheet, "padding", /^0$/), "padding не 0");
  const card = ruleFor(".modal--sheet .modal__card");
  assert(card, "нет .modal__card");
  assert(hasDeclaration(card, "width", /^100%$/), "карточка не 100%");
  assert(hasDeclaration(card, "border-top", /^1px solid var\(--line-2\)$/), "верхний шов");
  assert(hasDeclaration(card, "border-radius", /^var\(--r-10\) var\(--r-10\) 0 0$/), "радиус листа");
  assert(hasDeclaration(ruleFor(".modal--sheet .modal__title"), "font-size", /^18px$/), "заголовок листа");
  assert(hasDeclaration(ruleFor(".modal--sheet .modal__text"), "font-size", /^14px$/), "текст листа");
  assert(ruleFor(".modal--sheet .lec-sheet__lead"), "нет .lec-sheet__lead");
  assert(ruleFor(".modal--sheet .lec-sheet__list"), "нет .lec-sheet__list");
  const row = ruleFor(".modal--sheet .lec-sheet__row");
  assert(row, "нет .lec-sheet__row");
  assert(hasDeclaration(row, "padding", /^9px 0$/), "строка листа не 9px 0");
  assert(hasDeclaration(row, "border-bottom", /^1px solid var\(--line\)$/), "шов строки листа");
  assert(hasDeclaration(ruleFor(".modal--sheet .lec-sheet__row:last-child"), "border-bottom", /^0$/), "последняя строка");
  const value = ruleFor(".modal--sheet .lec-sheet__value");
  assert(value, "нет .lec-sheet__value");
  assert(/tabular-nums/.test(value.body), "значение без tabular-nums");
  const done = ruleFor(".modal--sheet .lec-sheet__row.is-done .lec-sheet__mark");
  const doneValue = ruleFor(".modal--sheet .lec-sheet__row.is-done .lec-sheet__value");
  assert(done && doneValue && /var\(--ok\)/.test(done.body) && /var\(--ok\)/.test(doneValue.body), "done не --ok");
  assert(!rules.some((rule) => rule.selectors.some((selector) => /^\.lec-sheet__/.test(selector))), "есть нескоупленный .lec-sheet__*");
});

test("320: title 21px, bleed полосы, панели и листа", () => {
  const narrow = rules.filter((rule) => rule.media.some((media) => media.includes("359.98")));
  const title = narrow.find((rule) => rule.selectors.includes(".lecture-screen .lec-title"));
  assert(title && hasDeclaration(title, "font-size", /^21px$/), "title не 21px");
  const row = narrow.find((rule) => rule.selectors.includes(".lecture-screen .lec-row"));
  assert(row && hasDeclaration(row, "padding-left", /^12px$/), "строка без padding 12");
  const readline = narrow.find((rule) => rule.selectors.includes(".summary-screen .sum-readline"));
  assert(readline && hasDeclaration(readline, "margin-left", /^-12px$/), "полоса без bleed 12");
  const actions = narrow.find((rule) => rule.selectors.includes(".summary-screen .summary-actions"));
  assert(actions && hasDeclaration(actions, "margin-left", /^-12px$/), "панель без bleed 12");
  const card = narrow.find((rule) => rule.selectors.includes(".modal--sheet .modal__card"));
  assert(card && hasDeclaration(card, "padding-left", /^12px$/), "лист без padding 12");
});

test("reduced-motion гасит переходы строк, кнопок и листа", () => {
  const reduced = componentRules.filter((rule) =>
    rule.media.some((media) => media.includes("prefers-reduced-motion"))
  );
  assert(reduced.length === 1, `reduced-motion правил: ${reduced.length}`);
  [".lecture-screen .lec-row", ".lecture-screen .lec-lock", ".lecture-screen .lec-exam__btn", ".summary-screen .summary-actions .btn", ".modal--sheet .modal__card"].forEach(
    (selector) => assert(reduced[0].selectors.includes(selector), `нет ${selector} в reduced-motion`)
  );
  assert(/transition:\s*none/.test(reduced[0].body), "transition не none");
  assert(/animation:\s*none/.test(reduced[0].body), "animation не none");
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

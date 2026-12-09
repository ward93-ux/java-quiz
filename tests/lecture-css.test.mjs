/* CSS компонентов «Лекция» и «Конспект»: маршрут из 4 шагов, карточки
   final-cards, лист text/sheet, 320 и reduced-motion. Файл читается целиком. */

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
const screenSource = readFileSync(join(ROOT, "js/screens/lecture.js"), "utf8");
const uiSource = readFileSync(join(ROOT, "js/ui.js"), "utf8");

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

const narrowRules = () => rules.filter((rule) => rule.media.some((media) => media.includes("359.98")));

/* Селекторы компонентов лекции/конспекта и их листа. */
const isComponentSelector = (selector) =>
  /\.lec-|\.lec-sheet__|\[data-topics\]/.test(selector) ||
  /\.sum-/.test(selector) ||
  selector === ".modal--sheet" ||
  /^\.modal--sheet \.modal__(card|title|text|action|actions)([\s.:>#\[]|$)/.test(selector);

const componentRules = rules.filter((rule) => rule.selectors.some(isComponentSelector));
const componentSelectors = [...new Set(componentRules.flatMap((rule) => rule.selectors))];

test("маркеров волн нет, компоненты лекции — в базовой секции", () => {
  assert(!/\bPILOT\b|\bWAVE\b/i.test(css), "маркер волны остался в файле");
  const head = css.indexOf(".lecture-screen .lec-head");
  const nextComponent = css.indexOf(".task-view {");
  assert(head >= 0, "нет .lecture-screen .lec-head");
  assert(nextComponent > head, "правила лекции не в секции компонента");
});

test("все селекторы компонентов scoped: .lecture-screen / .summary-screen / .modal--sheet", () => {
  const allowed = /^(\.lecture-screen|\.summary-screen|\.modal--sheet|html\.is-h2 \.lecture-screen)([\s.:>#\[]|$)/;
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

test("кегли: базовая шкала + 10,5/11,5/13,5/15,5 для лекции и листа (H8/M3)", () => {
  const allowed = new Set([12, 13, 14, 16, 18, 20, 24, 32, 48]);
  const extended = new Set([10.5, 11.5, 13.5, 15.5]);
  const extendedSelector = (selector) =>
    selector.startsWith(".lecture-screen") ||
    selector.startsWith(".modal--sheet .lec-sheet") ||
    selector.startsWith(".modal--sheet .modal__");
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
          if (extended.has(size)) {
            assert(extendedSelector(rule.selector), `${size}px вне лекции/листа: ${rule.selector}`);
            return;
          }
          assert(allowed.has(size), `${size}px вне шкалы: ${rule.selector}`);
        });
      });
  });
});

test("шапка: .lec-head 14px сверху, kicker 10,5 mono uppercase", () => {
  const head = ruleFor(".lecture-screen .lec-head");
  assert(head, "нет .lec-head");
  assert(hasDeclaration(head, "margin", /^0$/), "margin не 0");
  assert(hasDeclaration(head, "padding", /^14px 0 0$/), "padding не 14px 0 0");
  const kicker = ruleFor(".lecture-screen .lec-kicker");
  assert(kicker, "нет .lec-kicker");
  assert(hasDeclaration(kicker, "font", /10\.5px\/1\.4 var\(--font-mono\)/), "kicker не 10,5 mono");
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
  const small = narrowRules().find((rule) => rule.selectors.includes(".lecture-screen .lec-title"));
  assert(small && hasDeclaration(small, "font-size", /^21px$/), "нет 21px на 320");
});

test("маршрут: 4 сегмента, шов 2px, done/now/locked без маркеров", () => {
  const route = ruleFor(".lecture-screen .lec-route");
  assert(route, "нет .lec-route");
  assert(hasDeclaration(route, "display", /^flex$/), "маршрут не flex");
  assert(hasDeclaration(route, "gap", /^2px$/), "gap не 2px");
  const item = ruleFor(".lecture-screen .lec-route__i");
  assert(item, "нет .lec-route__i");
  assert(hasDeclaration(item, "border-top", /^2px solid var\(--surface-2\)$/), "шов не 2px");
  assert(hasDeclaration(item, "flex", /^1 1 auto$/), "сегмент не flex: 1 1 auto");
  assert(hasDeclaration(item, "white-space", /^nowrap$/), "сегмент не nowrap");
  assert(hasDeclaration(item, "overflow", /^hidden$/), "сегмент без overflow hidden");
  const done = ruleFor(".lecture-screen .lec-route__i.is-done");
  assert(done && hasDeclaration(done, "border-top-color", /^var\(--accent\)$/), "is-done не accent");
  const now = ruleFor(".lecture-screen .lec-route__i.is-now");
  assert(now && hasDeclaration(now, "border-top-color", /^var\(--accent-line\)$/), "is-now не accent-line");
  assert(now && hasDeclaration(now, "font-weight", /^600$/), "is-now не 600");
  assert(ruleFor(".lecture-screen .lec-route__i.is-locked"), "нет is-locked");
  assert(ruleFor(".lecture-screen .lec-route__i.is-none"), "нет is-none");
});

test("карточки: поверхность, border, radius 10, padding 14, шаг 12", () => {
  const card = ruleFor(".lecture-screen .lec-card");
  assert(card, "нет .lec-card");
  assert(hasDeclaration(card, "padding", /^14px$/), "padding не 14");
  assert(hasDeclaration(card, "border", /^1px solid var\(--line\)$/), "рамка не line");
  assert(hasDeclaration(card, "border-radius", /^var\(--r-10\)$/), "radius не r-10");
  assert(hasDeclaration(card, "background", /^var\(--surface\)$/), "фон не surface");
  assert(hasDeclaration(card, "margin-top", /^12px$/), "шаг карточек не 12");
  const head = ruleFor(".lecture-screen .lec-card__head");
  assert(head && hasDeclaration(head, "flex-wrap", /^wrap$/), "шапка карточки не переносится");
});

test("статусы карточки: kicker 10,5, статус 11,5 mono, ✓ — --ok", () => {
  const kicker = ruleFor(".lecture-screen .lec-card__kicker");
  assert(kicker && hasDeclaration(kicker, "font", /10\.5px\/1\.4 var\(--font-mono\)/), "kicker не 10,5");
  const status = ruleFor(".lecture-screen .lec-card__status");
  assert(status && hasDeclaration(status, "font", /11\.5px\/1\.4 var\(--font-mono\)/), "статус не 11,5 mono");
  assert(hasDeclaration(status, "font-variant-numeric", /^tabular-nums$/), "статус без tabular-nums");
  assert(hasDeclaration(ruleFor(".lecture-screen .lec-card__status.is-ok"), "color", /^var\(--ok\)$/), "✓ не --ok");
});

test("текст карточки: title 15,5/600, text/note 13,5", () => {
  const title = ruleFor(".lecture-screen .lec-card__title");
  assert(title && hasDeclaration(title, "font-size", /^15\.5px$/), "title не 15,5");
  assert(hasDeclaration(title, "font-weight", /^600$/), "title не 600");
  assert(hasDeclaration(ruleFor(".lecture-screen .lec-card__text"), "font-size", /^13\.5px$/), "text не 13,5");
  assert(hasDeclaration(ruleFor(".lecture-screen .lec-card__note"), "font-size", /^13\.5px$/), "note не 13,5");
});

test("действия карточек: 44 px, без fill, primary accent, neutral text-2", () => {
  const action = ruleFor(".lecture-screen .lec-card__action");
  assert(action, "нет .lec-card__action");
  assert(hasDeclaration(action, "min-height", /^44px$/), "действие < 44");
  assert(hasDeclaration(action, "border", /^0$/), "у действия рамка");
  assert(hasDeclaration(action, "background", /^none$/), "у действия заливка");
  assert(hasDeclaration(action, "font", /^600 15\.5px\/1\.3 var\(--font-ui\)$/), "действие не 15,5/600");
  assert(hasDeclaration(ruleFor(".lecture-screen .lec-card__action.is-primary"), "color", /^var\(--accent\)$/), "primary не accent");
  assert(hasDeclaration(ruleFor(".lecture-screen .lec-card__action.is-neutral"), "color", /^var\(--text-2\)$/), "neutral не text-2");
  assert(hasDeclaration(ruleFor(".lecture-screen .lec-card__action.is-secondary"), "color", /^var\(--text-2\)$/), "secondary не text-2");
});

test("строки тем: grid, 58 px, mark 18, right 13,5", () => {
  const row = ruleFor(".lecture-screen .lec-topic");
  assert(row, "нет .lec-topic");
  assert(hasDeclaration(row, "display", /^grid$/), "не grid");
  assert(hasDeclaration(row, "grid-template-columns", /^18px minmax\(0, 1fr\) auto$/), "не 3 колонки");
  assert(hasDeclaration(row, "min-height", /^58px$/), "min-height не 58");
  assert(hasDeclaration(row, "border-top", /^1px solid var\(--line\)$/), "верхний шов не --line");
  const mark = ruleFor(".lecture-screen .lec-topic__mark");
  assert(mark && hasDeclaration(mark, "border-radius", /^50%$/), "mark не круг");
  assert(hasDeclaration(ruleFor(".lecture-screen .lec-topic__mark.is-done"), "border-color", /^var\(--ok\)$/), "done mark");
  assert(hasDeclaration(ruleFor(".lecture-screen .lec-topic__title"), "font-size", /^15\.5px$/), "title темы");
  assert(hasDeclaration(ruleFor(".lecture-screen .lec-topic__right"), "font-size", /^13\.5px$/), "right темы");
  assert(hasDeclaration(ruleFor(".lecture-screen .lec-topic__right.is-primary"), "color", /^var\(--accent\)$/), "primary темы");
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

test("экзамен: закрытая карточка — пунктир и прозрачный фон", () => {
  const locked = ruleFor(".lecture-screen .lec-card--exam.is-locked");
  assert(locked, "нет .lec-card--exam.is-locked");
  assert(hasDeclaration(locked, "border-style", /^dashed$/), "не пунктир");
  assert(hasDeclaration(locked, "background", /^transparent$/), "фон не прозрачный");
});

test("баннер закрытой: 44px, пунктир, действие 44", () => {
  const lock = ruleFor(".lecture-screen .lec-lock");
  assert(lock, "нет .lec-lock");
  assert(hasDeclaration(lock, "min-height", /^44px$/), "lec-lock < 44");
  assert(hasDeclaration(lock, "border", /^1px dashed var\(--line-2\)$/), "не пунктир");
  assert(hasDeclaration(lock, "border-radius", /^var\(--r-10\)$/), "radius не r-10");
  const action = ruleFor(".lecture-screen .lec-lock__action");
  assert(action && hasDeclaration(action, "min-height", /^44px$/), "действие баннера < 44");
});

test("«Дальше»: 44 px, без fill, accent, в потоке", () => {
  const next = ruleFor(".lecture-screen .lec-next");
  assert(next, "нет .lec-next");
  assert(hasDeclaration(next, "min-height", /^44px$/), "next < 44");
  assert(hasDeclaration(next, "width", /^100%$/), "next не 100%");
  assert(hasDeclaration(next, "border", /^0$/), "у next рамка");
  assert(hasDeclaration(next, "background", /^none$/), "у next заливка");
  assert(hasDeclaration(next, "color", /^var\(--accent\)$/), "next не accent");
  assert(hasDeclaration(next, "margin-top", /^24px$/), "next margin-top");
});

test("полоса чтения: sticky 2px, заливка accent, ширина из --read", () => {
  const line = ruleFor(".summary-screen .sum-readline");
  assert(line, "нет .sum-readline");
  assert(hasDeclaration(line, "position", /^sticky$/), "не sticky");
  /* 0.249: полоса встаёт ниже плавающих кнопок Telegram (ADR-114, этап 2) */
  assert(hasDeclaration(line, "top", /^calc\(var\(--topbar-h, 52px\) \+ 8px\)$/), "top не topbar-h+8");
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

test("фокус: --focus 2px, действия offset 2, active surface-2", () => {
  [
    ".lecture-screen .lec-card__action:focus-visible",
    ".lecture-screen .lec-topic:focus-visible",
    ".lecture-screen .lec-lock:focus-visible",
    ".lecture-screen .lec-next:focus-visible",
    ".summary-screen .summary-actions .btn:focus-visible",
    ".modal--sheet .modal__action:focus-visible",
  ].forEach((selector) => {
    const rule = ruleFor(selector);
    assert(rule, `нет ${selector}`);
    assert(/outline:\s*2px solid var\(--focus\)/.test(rule.body), `кольцо не --focus: ${selector}`);
    assert(hasDeclaration(rule, "outline-offset", /^2px$/), `offset не 2: ${selector}`);
  });
  assert(hasDeclaration(ruleFor(".lecture-screen .lec-topic:active"), "background-color", /^var\(--surface-2\)$/), "active темы");
});

test("hover — только внутри @media (hover: hover)", () => {
  const hover = rulesFor(".lecture-screen .lec-topic:hover");
  assert(hover.length === 1, `правил .lec-topic:hover: ${hover.length}`);
  assert(hover[0].media.some((media) => media.includes("hover: hover")), "hover вне media");
  assert(hasDeclaration(hover[0], "background-color", /^var\(--surface-2\)$/), "hover-фон не surface-2");
});

test("лист: .modal--sheet снизу, context 11,5, строки 9px, tabular-nums", () => {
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
  assert(hasDeclaration(ruleFor(".modal--sheet .modal__text"), "font-size", /^13\.5px$/), "текст листа");
  assert(ruleFor(".modal--sheet .lec-sheet__lead"), "нет .lec-sheet__lead");
  assert(hasDeclaration(ruleFor(".modal--sheet .lec-sheet__context"), "font", /11\.5px\/1\.4 var\(--font-mono\)/), "context не 11,5 mono");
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

test("text/sheet: primary accent, secondary text-2, 44 px, без fill", () => {
  const actions = ruleFor(".modal--sheet .modal__actions");
  assert(actions && hasDeclaration(actions, "justify-content", /^space-between$/), "actions не space-between");
  const action = ruleFor(".modal--sheet .modal__action");
  assert(action, "нет .modal__action");
  assert(hasDeclaration(action, "min-height", /^44px$/), "text-действие < 44");
  assert(hasDeclaration(action, "background", /^none$/), "у text-действия заливка");
  assert(hasDeclaration(action, "border", /^0$/), "у text-действия рамка");
  assert(hasDeclaration(action, "color", /^var\(--text-2\)$/), "secondary не text-2");
  assert(hasDeclaration(ruleFor(".modal--sheet .modal__action.is-primary"), "color", /^var\(--accent\)$/), "primary не accent");
  assert(!/class="btn[^"]*btn--primary"/.test(screenSource), "экран лекции вернул fill-кнопки");
  assert(uiSource.includes("modal__action"), "ui.js не рендерит modal__action");
  assert(uiSource.includes("textActions"), "ui.js не знает вариант text");
});

test("один data-primary в разметке: атрибут только у primary", () => {
  assert(screenSource.includes('const primaryAttr = (variant) => (variant === "primary" ? \' data-primary="true"\' : "")'), "нет primaryAttr");
  assert((screenSource.match(/data-primary="true"/g) || []).length === 1, "data-primary задаётся не только в primaryAttr");
});

test("320: title 21, маршрут 10,5 gap 6, карточки 12, bleed листа", () => {
  const narrow = narrowRules();
  const title = narrow.find((rule) => rule.selectors.includes(".lecture-screen .lec-title"));
  assert(title && hasDeclaration(title, "font-size", /^21px$/), "title не 21px");
  const route = narrow.find((rule) => rule.selectors.includes(".lecture-screen .lec-route"));
  assert(route && hasDeclaration(route, "gap", /^6px$/), "маршрут: gap не 6");
  const segment = narrow.find((rule) => rule.selectors.includes(".lecture-screen .lec-route__i"));
  assert(segment && hasDeclaration(segment, "font-size", /^10\.5px$/), "маршрут не 10,5");
  const card = narrow.find((rule) => rule.selectors.includes(".lecture-screen .lec-card"));
  assert(card && hasDeclaration(card, "padding", /^12px$/), "карточка без padding 12");
  const readline = narrow.find((rule) => rule.selectors.includes(".summary-screen .sum-readline"));
  assert(readline && hasDeclaration(readline, "margin-left", /^-12px$/), "полоса без bleed 12");
  const actions = narrow.find((rule) => rule.selectors.includes(".summary-screen .summary-actions"));
  assert(actions && hasDeclaration(actions, "margin-left", /^-12px$/), "панель без bleed 12");
  const sheet = narrow.find((rule) => rule.selectors.includes(".modal--sheet .modal__card"));
  assert(sheet && hasDeclaration(sheet, "padding-left", /^12px$/), "лист без padding 12");
});

test("топбар 320: короткая подпись вместо полной", () => {
  assert(/\.topbar__back-short\s*\{\s*display:\s*none;?\s*\}/.test(css), "нет скрытой короткой подписи");
  const narrow = narrowRules();
  const text = narrow.find((rule) => rule.selectors.includes(".topbar__back-label.has-short .topbar__back-text"));
  const short = narrow.find((rule) => rule.selectors.includes(".topbar__back-label.has-short .topbar__back-short"));
  assert(text && hasDeclaration(text, "display", /^none$/), "полная не скрыта");
  assert(short && hasDeclaration(short, "display", /^inline$/), "короткая не показана");
});

test("reduced-motion гасит переходы карточек, действий и листа", () => {
  const reduced = componentRules.filter((rule) =>
    rule.media.some((media) => media.includes("prefers-reduced-motion"))
  );
  assert(reduced.length === 1, `reduced-motion правил: ${reduced.length}`);
  [
    ".lecture-screen .lec-topic",
    ".lecture-screen .lec-lock",
    ".lecture-screen .lec-card__action",
    ".lecture-screen .lec-next",
    ".summary-screen .summary-actions .btn",
    ".modal--sheet .modal__card",
    ".modal--sheet .modal__action",
  ].forEach((selector) => assert(reduced[0].selectors.includes(selector), `нет ${selector} в reduced-motion`));
  assert(/transition:\s*none/.test(reduced[0].body), "transition не none");
  assert(/animation:\s*none/.test(reduced[0].body), "animation не none");
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

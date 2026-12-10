/* CSS квиза и результата: секции компонента, scoping, состояние A, шкала,
   «Разбор» не переопределён (ТЗ волны 2, §8.3 п.3; AC-02, AC-03, AC-04,
   AC-05, AC-32). Файл читается как текст, браузер не нужен.
   Маркеров волн больше нет: правила разобраны по всему styles.css. */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
/* #121: канон типографики живёт в токенах --fs-N. Разворачиваем их обратно
   в пиксели, чтобы ожидания ниже продолжали читаться как раньше. */
const css = readFileSync(join(ROOT, "css/styles.css"), "utf8").replace(
  /var\(--fs-(\d+)\)/g,
  (_match, size) => `${size}px`
);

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

/* Комментарии заменяем пробелами: смещения остаются как в исходном файле. */
const WITHOUT_COMMENTS = css.replace(/\/\*[\s\S]*?\*\//g, (comment) => " ".repeat(comment.length));

/* Разбор правил: селектор, тело, стек media и абсолютное смещение начала. */
const parseRules = (source) => {
  const rules = [];
  const trailing = { value: "" };
  const walk = (text, media, offset) => {
    let position = 0;
    while (position < text.length) {
      while (position < text.length && /\s/.test(text[position])) position += 1;
      if (position >= text.length) break;
      const open = text.indexOf("{", position);
      if (open < 0) {
        const rest = text.slice(position).trim();
        if (rest) trailing.value = rest;
        break;
      }
      const selector = text.slice(position, open).trim();
      if (!selector) break;
      let depth = 1;
      let cursor = open + 1;
      for (; cursor < text.length && depth > 0; cursor += 1) {
        if (text[cursor] === "{") depth += 1;
        else if (text[cursor] === "}") depth -= 1;
      }
      const body = text.slice(open + 1, cursor - 1);
      const start = offset + position;
      if (/^@media/.test(selector)) walk(body, [...media, selector], offset + open + 1);
      else if (!/^@/.test(selector)) rules.push({ selector, body, media, start });
      position = cursor;
    }
  };
  walk(source, [], 0);
  return { rules, trailing: trailing.value };
};

const { rules, trailing } = parseRules(WITHOUT_COMMENTS);

const selectorsOf = (rule) => rule.selector.split(",").map((part) => part.trim()).filter(Boolean);
const isScoped = (selector) =>
  selector.startsWith(".quiz-screen") || selector.startsWith(".result-screen");
const scopedRules = rules.filter((rule) => selectorsOf(rule).some(isScoped));

const declarations = (body, property) => {
  const found = [];
  body.split(";").forEach((part) => {
    const colon = part.indexOf(":");
    if (colon < 0) return;
    if (part.slice(0, colon).trim() === property) found.push(part.slice(colon + 1).trim());
  });
  return found;
};

const ruleFor = (selector, { media = false } = {}) =>
  rules.find((rule) => rule.selector.trim() === selector && (media ? rule.media.length > 0 : rule.media.length === 0));

const mustRule = (selector, options) => {
  const rule = ruleFor(selector, options);
  assert(rule, `нет правила «${selector}»`);
  return rule;
};

/* ---------- AC-03: маркеры волн, EOF, баланс ---------- */

test("AC-03: маркеров волн нет, после последней секции — ничего", () => {
  assert(!/\bPILOT\b|\bWAVE\b/i.test(css), "в файле остался маркер волны");
  assert(!/\/\*\s*===[^*]*\b(?:PILOT|WAVE)\b[^*]*===\s*\*\//i.test(css), "в файле остался блок-патч волны");
  assert(trailing === "", `после последнего правила остался текст: «${trailing.slice(0, 80)}»`);
  assert(rules.length > 500, `правил в файле: ${rules.length}`);
});

test("AC-03: баланс скобок в файле сходится", () => {
  let depth = 0;
  for (const char of WITHOUT_COMMENTS) {
    if (char === "{") depth += 1;
    else if (char === "}") depth -= 1;
    assert(depth >= 0, "лишняя закрывающая скобка");
  }
  assert(depth === 0, `баланс скобок: ${depth}`);
});

test("AC-03: правила обоих экранов на месте", () => {
  assert(scopedRules.length > 40, `scoped-правил квиза/результата: ${scopedRules.length}`);
  assert(scopedRules.some((rule) => rule.selector.trim() === ".quiz-screen"), "нет контейнера квиза");
  assert(
    scopedRules.some((rule) => rule.selector.includes(".result-screen .result-big")),
    "нет результата"
  );
});

test("AC-03: квиз и результат — в своих секциях компонента", () => {
  const sectionStart = css.indexOf("/* ---------- Экран вопроса ---------- */");
  const sectionEnd = css.indexOf("/* ---------- Поделиться прогрессом ---------- */");
  assert(sectionStart >= 0 && sectionEnd > sectionStart, "не найдены границы секции");
  scopedRules.forEach((rule) => {
    assert(
      rule.start > sectionStart && rule.start < sectionEnd,
      `правило вне секций квиза/результата: «${rule.selector}»`
    );
  });
});

/* ---------- AC-02: scoping и неприкосновенность «Разбора» ---------- */

const SHARED_PREFIXES = [".option", ".options", ".feedback", ".question", ".quiz-", ".mistake", ".result-"];

test("AC-02: каждое общее правило либо scoped, либо принадлежит «Разбору»", () => {
  rules.forEach((rule) => {
    selectorsOf(rule).forEach((selector) => {
      const shared = SHARED_PREFIXES.some((prefix) => selector.startsWith(prefix) || selector.includes(prefix));
      if (!shared || isScoped(selector)) return;
      const baseOwned =
        selector.startsWith(".option") ||
        selector.startsWith(".options") ||
        selector.startsWith(".feedback") ||
        selector.startsWith(".question") ||
        selector.startsWith(".quiz-") ||
        selector.startsWith(".mistake") ||
        selector.startsWith(".result-") ||
        selector.startsWith(".task-view") ||
        selector.startsWith(".explanation-");
      assert(baseOwned, `общий класс вне .quiz-screen/.result-screen и вне базы: «${selector}»`);
    });
  });
});

test("#70: база «Разбора» в шкале 16/14/11, код 12", () => {
  const status = mustRule(".feedback__status");
  assert(declarations(status.body, "font-size").includes("14px"), "статус разбора не 14 px");
  const label = mustRule(".feedback__label");
  assert(
    declarations(label.body, "font").some((value) => value.startsWith("11px/1.4 var(--font-mono)")),
    "метка разбора не 11 px mono"
  );
  const answer = mustRule(".feedback__answer p");
  assert(declarations(answer.body, "font-size").includes("16px"), "цитата ответа не 16 px");
  const pre = mustRule(".feedback__pre");
  assert(declarations(pre.body, "font-size").includes("12px"), "код разбора не 12 px");
  const code = mustRule(".feedback code");
  assert(declarations(code.body, "font-size").includes("12px"), "inline-код разбора не 12 px");
});

test("AC-02: базовый .option «Разбора» цел и объявлен до scoped-правил", () => {
  const base = mustRule(".option");
  assert(
    declarations(base.body, "font-size").includes("16px"),
    "старый .option потерял font-size: 16px"
  );
  assert(
    declarations(base.body, "border-radius").includes("12px"),
    "старый .option потерял border-radius: 12px"
  );
  assert(
    declarations(base.body, "background").includes("var(--tint-soft)"),
    "старый .option потерял фон var(--tint-soft)"
  );
  const firstScoped = scopedRules.find((rule) => rule.selector.includes(".option"));
  assert(firstScoped, "нет scoped-правил вариантов");
  assert(base.start < firstScoped.start, ".quiz-screen .option объявлен раньше базового .option");
  const baseRules = rules.filter((rule) => rule.selector.trim() === ".option");
  assert(baseRules.length === 1, `базовый .option объявлен ${baseRules.length} раз`);
});

test("AC-02: базовый .feedback «Разбора» цел и объявлен до scoped-правил", () => {
  const base = mustRule(".feedback");
  ["padding: 14px 16px", "border-radius: 12px", "border: 1px solid var(--border)"].forEach((needle) =>
    assert(base.body.includes(needle), `старый .feedback потерял «${needle}»`)
  );
  assert(
    declarations(base.body, "background").includes("var(--tint-soft)"),
    "старый .feedback потерял фон var(--tint-soft)"
  );
  const firstScoped = scopedRules.find((rule) => rule.selector.includes(".feedback"));
  assert(firstScoped, "нет scoped-правил разбора");
  assert(base.start < firstScoped.start, ".quiz-screen .feedback объявлен раньше базового .feedback");
  const baseRules = rules.filter((rule) => rule.selector.trim() === ".feedback");
  assert(baseRules.length === 1, `базовый .feedback объявлен ${baseRules.length} раз`);
});

test("AC-02: после scoped-правил нет новых unscoped .option/.feedback", () => {
  const lastScoped = scopedRules
    .filter((rule) => selectorsOf(rule).some((selector) => /\.(option|feedback)/.test(selector)))
    .reduce((last, rule) => Math.max(last, rule.start), 0);
  assert(lastScoped > 0, "не найдено scoped-правил вариантов/разбора");
  rules.forEach((rule) => {
    if (rule.start <= lastScoped) return;
    selectorsOf(rule).forEach((selector) => {
      assert(
        !/^\.(option|feedback)\b/.test(selector),
        `после scoped-правил объявлен базовый «${selector}» — он перекроет «Разбор»`
      );
    });
  });
});

/* ---------- AC-04: запреты ---------- */

test("AC-04: нет transition: all, hex, position: fixed, внешних теней", () => {
  const source = scopedRules.map((rule) => `${rule.selector} { ${rule.body} }`).join("\n");
  assert(!/transition\s*:\s*all/.test(source), "в правилах квиза/результата есть transition: all");
  assert(
    !/#[0-9a-fA-F]{3,8}\b/.test(source),
    `в правилах квиза/результата есть hex: ${(source.match(/#[0-9a-fA-F]{3,8}\b/g) || []).join(", ")}`
  );
  assert(!/position\s*:\s*fixed/.test(source), "в правилах квиза/результата есть position: fixed");
  scopedRules.forEach((rule) => {
    declarations(rule.body, "box-shadow").forEach((value) => {
      assert(
        value === "none" || value.startsWith("inset"),
        `внешняя тень в «${rule.selector}»: ${value}`
      );
    });
  });
});

test("AC-04: animation только none, hover только scoped", () => {
  scopedRules.forEach((rule) => {
    declarations(rule.body, "animation").forEach((value) => {
      assert(value === "none", `анимация в «${rule.selector}»: ${value}`);
    });
    selectorsOf(rule).forEach((selector) => {
      if (!selector.includes(":hover")) return;
      assert(isScoped(selector), `hover вне экрана: «${selector}»`);
    });
  });
});

test("AC-04: видимая hover-реакция только в @media (hover: hover) and (pointer: fine)", () => {
  const hoverRules = [];
  scopedRules.forEach((rule) => {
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
  scopedRules.forEach((rule) => {
    fontSizes(rule).forEach((size) => {
      seen.add(size);
      assert(ALLOWED.has(size), `размер ${size}px вне шкалы в «${rule.selector}»`);
    });
  });
  [10, 12.5, 13.5, 14.5, 15].forEach((size) =>
    assert(!seen.has(size), `в правилах квиза/результата есть запрещённый размер ${size}px`)
  );
});

test("AC-05: 13 px — только у .code-block (роль «чтение»)", () => {
  scopedRules.forEach((rule) => {
    if (!fontSizes(rule).includes(13)) return;
    assert(rule.selector.includes("code-block"), `13 px вне code-block: «${rule.selector}»`);
  });
});

test("AC-05: вопрос квиза — канон 20 px на всех ширинах, 19 px не осталось", () => {
  const base = mustRule(".quiz-screen .question__text");
  assert(fontSizes(base).includes(20), "вопрос квиза не 20 px");
  const legacy = rules.filter((rule) => fontSizes(rule).includes(19));
  assert(legacy.length === 0, `19 px остались: ${legacy.map((rule) => rule.selector).join(", ")}`);
});

/* ---------- AC-32: reduced motion ---------- */

test("AC-32: reduced motion гасит переходы и анимации новых элементов", () => {
  const reduced = scopedRules.filter((rule) =>
    rule.media.some((query) =>
      query.replace(/\s+/g, " ").includes("@media (prefers-reduced-motion: reduce)")
    )
  );
  assert(reduced.length >= 1, "нет @media (prefers-reduced-motion: reduce)");
  const joined = reduced.map((rule) => `${rule.selector} { ${rule.body} }`).join("\n");
  [".quiz-screen .option", ".quiz-screen .feedback", ".result-screen .mistake__row"].forEach((selector) =>
    assert(joined.includes(selector), `нет «${selector}» в reduced motion`)
  );
  assert(/transition:\s*none/.test(joined), "нет transition: none");
  assert(/animation:\s*none/.test(joined), "нет animation: none");
  assert(/transform:\s*none/.test(joined), "нет transform: none для :active");
});

/* ---------- Состояние A, панель, разбор, ошибки, экзамен, 320 ---------- */

test("состояние A: заливка, рамка 2, полоса 4, глиф и бейдж", () => {
  const correct = mustRule(".quiz-screen .option.is-correct");
  assert(declarations(correct.body, "border").includes("2px solid var(--ok)"), "нет рамки 2px у верного");
  assert(declarations(correct.body, "background").includes("var(--ok-fill)"), "нет заливки верного");
  assert(
    declarations(correct.body, "box-shadow").includes("inset 4px 0 0 var(--ok)"),
    "нет полосы 4px у верного"
  );
  const wrong = mustRule(".quiz-screen .option.is-wrong");
  assert(declarations(wrong.body, "border").includes("2px solid var(--bad)"), "нет рамки 2px у неверного");
  assert(declarations(wrong.body, "background").includes("var(--bad-fill)"), "нет заливки неверного");
  assert(
    declarations(wrong.body, "box-shadow").includes("inset 4px 0 0 var(--bad)"),
    "нет полосы 4px у неверного"
  );
  const selected = mustRule(".quiz-screen .option.is-selected");
  assert(
    declarations(selected.body, "box-shadow").includes("inset 2px 0 0 var(--accent)"),
    "нет полосы 2px у выбранного"
  );
  assert(
    declarations(mustRule(".quiz-screen .option.is-correct .option__key::after").body, "content").includes('"✓"'),
    "нет глифа ✓"
  );
  assert(
    declarations(mustRule(".quiz-screen .option.is-wrong .option__key::after").body, "content").includes('"✕"'),
    "нет глифа ✕"
  );
  const badge = mustRule(".quiz-screen .option__badge");
  assert(declarations(badge.body, "text-transform").includes("lowercase"), "бейдж не словом");
  assert(declarations(badge.body, "border").includes("1px solid currentColor"), "у бейджа нет рамки");
  assert(
    declarations(mustRule(".quiz-screen .option.is-correct .option__badge").body, "color").includes("var(--ok)"),
    "бейдж верного не зелёный"
  );
  assert(
    declarations(mustRule(".quiz-screen .option.is-wrong .option__badge").body, "color").includes("var(--bad)"),
    "бейдж неверного не красный"
  );
});

test("панель действий: 89 px с подсказкой и 65 px без (390/320)", () => {
  const bar = mustRule(".quiz-screen .quiz-bar");
  const padding = declarations(bar.body, "padding")[0];
  const parts = padding.split(/\s+/);
  const paddingTop = Number(parts[0].match(/(\d+)px/)[1]);
  const paddingBottom = Number(parts[2].match(/calc\((\d+)px/)[1]);
  const border = Number(declarations(bar.body, "border-top")[0].match(/(\d+)px/)[1]);
  const hint = mustRule(".quiz-screen .quiz-bar__hint");
  const lineHeight = Number(declarations(hint.body, "font")[0].match(/\/(\d+)px/)[1]);
  const hintGap = Number(declarations(hint.body, "margin")[0].split(/\s+/)[2].match(/(\d+)px/)[1]);
  const minHeight = Number(declarations(mustRule(".btn").body, "min-height")[0].match(/(\d+)px/)[1]);
  const withHint = paddingTop + lineHeight + hintGap + minHeight + paddingBottom + border;
  const withoutHint = paddingTop + minHeight + paddingBottom + border;
  assert(withHint === 89, `панель с подсказкой: ${withHint} px`);
  assert(withoutHint === 65, `панель без подсказки: ${withoutHint} px`);
  assert(mustRule(".quiz-screen .quiz-bar").body.includes("position: sticky"), "панель не sticky");
  assert(
    declarations(mustRule(".quiz-screen .quiz-bar .btn").body, "width").includes("100%"),
    "кнопка панели не во всю ширину"
  );
});

test("разбор ответа: рамка слева, подписи, цитата и пояснение", () => {
  const feedback = mustRule(".quiz-screen .feedback");
  assert(
    declarations(feedback.body, "border-left").includes("2px solid var(--bad)"),
    "у неверного разбора нет левой рамки"
  );
  assert(declarations(feedback.body, "animation").includes("none"), "разбор анимирован");
  assert(
    declarations(mustRule(".quiz-screen .feedback.is-ok").body, "border-left-color").includes("var(--ok)"),
    "у верного разбора нет зелёной рамки"
  );
  assert(
    declarations(mustRule(".quiz-screen .feedback__quote").body, "font-size").includes("16px"),
    "цитата ответа не 16 px"
  );
  assert(
    declarations(mustRule(".quiz-screen .feedback__text").body, "font-size").includes("14px"),
    "пояснение не 14 px"
  );
});

test("ошибки: свёрнутая строка, сумма в одну строку, 320 без переполнения", () => {
  assert(
    declarations(
      mustRule(".result-screen .mistake:not(.is-open) .mistake__body").body,
      "display"
    ).includes("none"),
    "тело закрытой ошибки не скрыто"
  );
  const row = mustRule(".result-screen .mistake__row");
  assert(
    declarations(row.body, "grid-template-columns").includes("22px minmax(0, 1fr) auto"),
    "у строки ошибки не та сетка"
  );
  const sum = mustRule(".result-screen .mistake__sum");
  assert(declarations(sum.body, "white-space").includes("nowrap"), "сумма «твой → верный» не в одну строку");
  assert(declarations(sum.body, "overflow").includes("hidden"), "сумма не обрезается");
  const narrow = rules.filter((rule) =>
    rule.media.some((query) => query.replace(/\s+/g, " ").includes("@media (max-width: 359.98px)"))
  );
  const narrowQuiz = narrow.find((rule) => rule.selector.includes(".quiz-screen .quiz-bar"));
  assert(narrowQuiz, "панель не перестроена на 320");
  assert(
    declarations(narrowQuiz.body, "margin-left").includes("-12px"),
    "панель на 320 не тянется край в край"
  );
  const narrowMline = narrow.find((rule) => rule.selector.includes(".result-screen .mline"));
  assert(narrowMline, "разбор ошибки не перестроен на 320");
  assert(
    declarations(narrowMline.body, "grid-template-columns").includes("1fr"),
    "mline на 320 не в одну колонку"
  );
});

test("экзамен: таймер и подсказка под вариантами", () => {
  const timer = mustRule(".quiz-screen .timer");
  assert(
    declarations(timer.body, "font-variant-numeric").includes("tabular-nums"),
    "таймер без tabular-nums"
  );
  assert(declarations(timer.body, "font").some((value) => value.includes("14px")), "таймер не 14 px");
  const note = mustRule(".quiz-screen .exam-note");
  assert(declarations(note.body, "font").some((value) => value.startsWith("12px/")), "подсказка экзамена не 12 px");
  assert(declarations(note.body, "color").includes("var(--text-3)"), "подсказка экзамена не приглушена");
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

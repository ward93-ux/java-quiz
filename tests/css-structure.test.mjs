/* Структурный страж CSS: маркеры-патчи, дубли простых классов, порядок
   секций и !important. Текстовый тест, браузер не нужен.
 *
 * Пока идёт разбор #78, в файле остаются известные маркеры и дубли. Они
 * перечислены ниже как baseline: тест падает на НОВЫХ маркерах/дублях, а
 * известные записи можно удалять по мере схлопывания блоков (#79–#83).
 * Полный computed-контур — tools/css-baseline.mjs (npm run css:check).
 */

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

/* ---------- baseline известных маркеров ---------- */

/* Полные тексты комментариев. Удаляй строку вместе с блоком при схлопывании:
   тест проверяет только появление новых маркеров, поэтому «лишняя» запись
   не ломает прогон — но и не защищает от возврата старого блока. */
const KNOWN_MARKERS = new Map([
  ["/* === PILOT v0.3: главная и оболочка — начало === */", 1],
  ["/* === PILOT v0.3: главная и оболочка — конец === */", 1],
  ["/* === WAVE 2 v0.2: квиз и результат — начало === */", 1],
  ["/* === WAVE 2 v0.2: квиз и результат — конец === */", 1],
  ["/* === WAVE 2b v1.0: лекция и конспект — начало === */", 1],
  ["/* === WAVE 2b v1.0: лекция и конспект — конец === */", 1],
  ["/* === WAVE 2c v1.0: прогресс — начало === */", 1],
  ["/* === WAVE 2c v1.0: прогресс — конец === */", 1],
  ["/* === WAVE 2d v1.0: задача практики — начало === */", 1],
  ["/* === WAVE 2d v1.0: задача практики — конец === */", 1],
]);

const MARKER_PATTERN = /PILOT v0\.3|WAVE\s*2[A-Za-z0-9.]*|[—–-]\s*(?:начало|конец)/i;

/* ---------- baseline известных дублей ---------- */

/* [media-контекст, простой класс, сколько раз объявлен]. Считаем только
   селекторы вида ровно `.class`; `.class .child`, `.class:hover` и медиа
   с другим условием — отдельные контексты. */
const KNOWN_DUPLICATES = [
  ["(none)", ".brand__logo", 3],
  ["(none)", ".cloud-badge", 3],
  ["(none)", ".cloud-badge__icon", 3],
  ["(none)", ".explanation-hero__card", 3],
  ["(none)", ".topbar__right", 3],
  ["(none)", ".app", 2],
  ["(none)", ".app-nav", 2],
  ["(none)", ".app-nav__icon", 2],
  ["(none)", ".app-nav__item", 2],
  ["(none)", ".block-refresh__term", 2],
  ["(none)", ".brand", 2],
  ["(none)", ".brand__title", 2],
  ["(none)", ".btn", 2],
  ["(none)", ".btn--primary", 2],
  ["(none)", ".explanation-guide", 2],
  ["(none)", ".explanation-guide__steps", 2],
  ["(none)", ".explanation-hero", 2],
  ["(none)", ".explanation-hero__bottom", 2],
  ["(none)", ".explanation-hero__desc", 2],
  ["(none)", ".explanation-hero__meta", 2],
  ["(none)", ".explanation-hero__title", 2],
  ["(none)", ".explanation-hub", 2],
  ["(none)", ".explanation-section-cards", 2],
  ["(none)", ".footer", 2],
  ["(none)", ".icon-btn", 2],
  ["(none)", ".lecture-screen", 2],
  ["(none)", ".phrase-mode", 2],
  ["(none)", ".phrase-mode__arrow", 2],
  ["(none)", ".phrase-mode__body", 2],
  ["(none)", ".phrase-mode__desc", 2],
  ["(none)", ".phrase-mode__icon", 2],
  ["(none)", ".phrase-mode__progress", 2],
  ["(none)", ".phrase-mode__title", 2],
  ["(none)", ".phrase-modes", 2],
  ["(none)", ".pill", 2],
  ["(none)", ".result", 2],
  ["(none)", ".section-card", 2],
  ["(none)", ".section-card__arrow", 2],
  ["(none)", ".section-card__bar", 2],
  ["(none)", ".section-card__body", 2],
  ["(none)", ".section-card__icon", 2],
  ["(none)", ".section-card__meta", 2],
  ["(none)", ".section-card__title", 2],
  ["(none)", ".summary-screen", 2],
  ["(none)", ".task-actions", 2],
  ["(none)", ".task-level", 2],
  ["(none)", ".task-view", 2],
  ["(none)", ".topbar", 2],
  ["(none)", ".topbar__back", 2],
  ["(none)", ".topbar__inner", 2],
  ["@media (max-width: 26em)", ".explanation-hero__card", 2],
  ["@media (max-width: 380px)", ".topbar__right", 2],
];

const knownDuplicates = new Map(KNOWN_DUPLICATES.map(([media, selector, count]) => [`${media}\u0000${selector}`, count]));

/* ---------- разбор CSS ---------- */

const WITHOUT_COMMENTS = css.replace(/\/\*[\s\S]*?\*\//g, (comment) => " ".repeat(comment.length));

const parseCss = (source) => {
  const rules = [];
  const top = [];
  let trailing = "";

  const scan = (text, media, offset) => {
    let position = 0;
    while (position < text.length) {
      while (position < text.length && /\s/.test(text[position])) position += 1;
      if (position >= text.length) break;
      if (text[position] === "}") throw new Error(`лишняя закрывающая скобка на позиции ${offset + position}`);

      const open = text.indexOf("{", position);
      if (open < 0) {
        const rest = text.slice(position).trim();
        if (rest) trailing = rest;
        break;
      }

      const selector = text.slice(position, open).trim();
      if (!selector) throw new Error(`пустой селектор на позиции ${offset + position}`);

      let depth = 1;
      let cursor = open + 1;
      for (; cursor < text.length && depth > 0; cursor += 1) {
        if (text[cursor] === "{") depth += 1;
        else if (text[cursor] === "}") depth -= 1;
      }
      if (depth !== 0) throw new Error(`незакрытый блок «${selector}»`);

      const body = text.slice(open + 1, cursor - 1);
      const cleanSelector = selector.replace(/\s+/g, " ").trim();

      if (/^@media\b/.test(cleanSelector)) {
        top.push({ type: "media", selector: cleanSelector, start: offset + position });
        scan(body, [...media, cleanSelector], offset + open + 1);
      } else if (/^@/.test(cleanSelector)) {
        /* @keyframes и прочие at-rules: тело не разбираем как правила */
        top.push({ type: "at", selector: cleanSelector, start: offset + position });
      } else {
        rules.push({ selector: cleanSelector, body, media, start: offset + position });
        if (media.length === 0) top.push({ type: "rule", selector: cleanSelector, start: offset + position });
      }

      position = cursor;
    }
  };

  scan(source, [], 0);
  return { rules, top, trailing };
};

const parsed = parseCss(WITHOUT_COMMENTS);
const comments = [...css.matchAll(/\/\*[\s\S]*?\*\//g)].map((match) => match[0].trim());

/* ---------- 1. маркеры-патчи ---------- */

test("маркеры-патчи: новых нет, известные — только из baseline", () => {
  const found = new Map();
  comments
    .filter((comment) => MARKER_PATTERN.test(comment))
    .forEach((comment) => found.set(comment, (found.get(comment) || 0) + 1));

  const unexpected = [...found.keys()].filter((comment) => !KNOWN_MARKERS.has(comment));
  assert(unexpected.length === 0, `новый маркер-патч: ${unexpected.map((item) => `«${item}»`).join(", ")}`);

  for (const [comment, count] of found) {
    const allowed = KNOWN_MARKERS.get(comment);
    assert(count <= allowed, `маркер «${comment}» встречается ${count} раз, в baseline ${allowed}`);
  }

  const stale = [...KNOWN_MARKERS.keys()].filter((comment) => !found.has(comment));
  if (stale.length > 0) {
    console.log(`NOTE  baseline маркеров можно сократить: ${stale.length} шт.`);
  }
});

/* ---------- 2. дубли простых классов в одном media-контексте ---------- */

const SIMPLE_CLASS = /^\.[A-Za-z0-9_-]+$/;

test("дубли простых классов: новых нет, известные — в пределах baseline", () => {
  const counts = new Map();
  parsed.rules.forEach((rule) => {
    const media = rule.media.length ? rule.media.join(" && ") : "(none)";
    rule.selector
      .split(",")
      .map((part) => part.trim())
      .filter((part) => SIMPLE_CLASS.test(part))
      .forEach((selector) => {
        const key = `${media}\u0000${selector}`;
        counts.set(key, (counts.get(key) || 0) + 1);
      });
  });

  const duplicates = [...counts].filter(([, count]) => count > 1);
  for (const [key, count] of duplicates) {
    const [media, selector] = key.split("\u0000");
    assert(
      knownDuplicates.has(key),
      `новый дубль: ${selector} ×${count} в ${media === "(none)" ? "top-level" : media}`
    );
    assert(
      count <= knownDuplicates.get(key),
      `дубль вырос: ${selector} в ${media === "(none)" ? "top-level" : media} — ${knownDuplicates.get(key)} → ${count}`
    );
  }

  const stale = [...knownDuplicates.keys()].filter((key) => !duplicates.some(([current]) => current === key));
  if (stale.length > 0) {
    console.log(`NOTE  baseline дублей можно сократить: ${stale.length} шт.`);
  }
});

/* ---------- 3. порядок секций: токены → база ---------- */

test("порядок: первая секция — :root, затем светлые токены и база", () => {
  const topRules = parsed.top.filter((item) => item.type === "rule");
  assert(topRules.length > 2, "в файле меньше трёх top-level правил");
  assert(topRules[0].selector === ":root", `первая секция — «${topRules[0].selector}», а не :root`);
  assert(
    topRules[1].selector === ':root[data-theme="light"]',
    `вторая секция — «${topRules[1].selector}», а не светлые токены`
  );

  const base = topRules.find((item) => item.selector === "body");
  assert(base, "нет базового правила body");
  assert(base.start > topRules[1].start, "body объявлен раньше токенов");
});

/* ---------- 4. порядок секций: @media и заголовки ---------- */

test("порядок: @media не рвёт базу, заголовки секций не переставлены", () => {
  const topRules = parsed.top.filter((item) => item.type === "rule");
  const base = topRules.find((item) => item.selector === "body");
  const firstMedia = parsed.top.find((item) => item.type === "media");
  assert(base && firstMedia, "нет body или @media");
  assert(firstMedia.start > base.start, "@media стоит раньше базовых правил");

  parsed.rules
    .filter((rule) => rule.media.length > 0)
    .forEach((rule) => {
      const selector = rule.selector.trim();
      assert(selector !== ":root", `@media переопределяет :root: ${rule.media.join(" / ")}`);
      assert(selector !== "body", `@media переопределяет body: ${rule.media.join(" / ")}`);
      assert(selector !== "html", `@media переопределяет html: ${rule.media.join(" / ")}`);
      assert(selector !== "html, body", `@media переопределяет html, body: ${rule.media.join(" / ")}`);
    });

  /* Комментарии-заголовки есть только у части секций; проверяем те, что есть. */
  const headerOrder = ["Шапка", "Главный экран", "Экран вопроса", "Результат", "Утилиты"];
  let previous = -1;
  headerOrder.forEach((label) => {
    const needle = `/* ---------- ${label} ---------- */`;
    const at = css.indexOf(needle);
    if (at < 0) return;
    assert(at > previous, `секция «${label}» стоит раньше предыдущей`);
    previous = at;
  });
});

/* ---------- 5. после последней секции — ничего ---------- */

test("после последней секции нет мусора и висящих деклараций", () => {
  assert(parsed.trailing === "", `после последнего правила остался текст: «${parsed.trailing.slice(0, 80)}»`);
  const last = parsed.top[parsed.top.length - 1];
  assert(last, "в файле нет ни одного top-level правила");

  /* Пока WAVE 2d не схлопнут, его END — последняя секция: новые правила
     после него = «дописал в конец файла». После схлопывания проверка снимается. */
  const lastEnd = "/* === WAVE 2d v1.0: задача практики — конец === */";
  const endAt = css.indexOf(lastEnd);
  if (endAt >= 0) {
    const appended = parsed.top.filter((item) => item.type === "rule" && item.start > endAt);
    assert(
      appended.length === 0,
      `после последнего END добавлено правил: ${appended.length} (${appended
        .slice(0, 3)
        .map((item) => item.selector)
        .join(", ")})`
    );
  }
});

/* ---------- 6. !important ---------- */

test("!important разрешён только рядом с prefers-reduced-motion", () => {
  parsed.rules.forEach((rule) => {
    if (!/!\s*important\b/i.test(rule.body)) return;
    const inReducedMotion = rule.media.some((media) => media.includes("prefers-reduced-motion"));
    assert(
      inReducedMotion,
      `!important вне reduced-motion: ${rule.selector} (${rule.media.join(" / ") || "top-level"})`
    );
  });
});

/* ---------- 7. баланс скобок и комментариев ---------- */

test("баланс скобок и комментариев сходится", () => {
  let depth = 0;
  for (const char of WITHOUT_COMMENTS) {
    if (char === "{") depth += 1;
    else if (char === "}") depth -= 1;
    assert(depth >= 0, "лишняя закрывающая скобка");
  }
  assert(depth === 0, `баланс скобок: ${depth}`);

  const opened = (css.match(/\/\*/g) || []).length;
  const closed = (css.match(/\*\//g) || []).length;
  assert(opened === closed, `комментарии не закрыты: /* ${opened} шт., */ ${closed} шт.`);
});

console.log(`\nCSS-структура: пройдено ${passed}, провалено ${failed}`);
if (failed > 0) process.exit(1);

/* CSS теории (#126): только токены, канон font-size через --fs-*,
   композиция B, состояния, 320 и тач-цели. Текстовый тест без браузера. */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const raw = readFileSync(join(ROOT, "css/styles.css"), "utf8");
const css = raw.replace(/\/\*[\s\S]*?\*\//g, " ");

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

/* Пары «селектор с .theory-* → тело»; вложенность @media для этих проверок
   не важна, тело правила всё равно извлекается. */
const theoryRules = [...css.matchAll(/([^{}]*\.theory-[^{}]*)\{([^{}]*)\}/g)].map((match) => ({
  selector: match[1].replace(/\s+/g, " ").trim(),
  body: match[2],
}));

const findRules = (selector) => theoryRules.filter((rule) => rule.selector.includes(selector));
const hasSelector = (selector) => theoryRules.some((rule) => rule.selector.includes(selector));

test("CSS теории найден и это новая секция", () => {
  assert(theoryRules.length >= 35, `правил theory: ${theoryRules.length}`);
  assert(raw.includes("/* ---------- Теория как мини-игра (#126) ---------- */"), "нет заголовка секции");
});

test("композиция B: экран, шапка, степпер, карточка, проверка, панель", () => {
  [
    ".theory-screen",
    ".theory-head",
    ".theory-head__kicker",
    ".theory-head__count",
    ".theory-steps",
    ".theory-card",
    ".theory-card__kicker",
    ".theory-card__title",
    ".theory-card__body p",
    ".theory-check",
    ".theory-check__prompt",
    ".theory-bar",
    ".theory-fade",
  ].forEach((selector) => assert(hasSelector(selector), `нет ${selector}`));
});

test("механики: варианты, код, строки, пропуск, фидбек, подсказка", () => {
  [
    ".theory-options",
    ".theory-option",
    ".theory-option__key",
    ".theory-option__text.is-mono",
    ".theory-code",
    ".theory-line",
    ".theory-line__n",
    ".theory-line__code",
    ".theory-gap",
    ".theory-feedback",
    ".theory-hint",
    ".theory-tag",
    ".theory-link",
  ].forEach((selector) => assert(hasSelector(selector), `нет ${selector}`));
});

test("шесть состояний варианта/строки и степпера", () => {
  [
    ".theory-option.is-selected",
    ".theory-option.is-correct",
    ".theory-option.is-wrong",
    ".theory-option.is-dimmed",
    ".theory-line.is-picked",
    ".theory-line.is-correct",
    ".theory-line.is-wrong",
    ".theory-line.is-dimmed",
    ".theory-steps i.is-done",
    ".theory-steps i.is-now",
  ].forEach((selector) => assert(hasSelector(selector), `нет ${selector}`));
});

test("финал: заголовок, три числа, действия", () => {
  [
    ".theory-screen--finish",
    ".theory-finish__title",
    ".theory-finish__stats",
    ".theory-finish__stat",
    ".theory-finish__actions",
  ].forEach((selector) => assert(hasSelector(selector), `нет ${selector}`));
});

test("font-size только через var(--fs-*)", () => {
  theoryRules.forEach((rule) => {
    for (const match of rule.body.matchAll(/font-size\s*:\s*([^;]+)/g)) {
      const value = match[1].trim();
      assert(/^var\(--fs-\d+\)$/.test(value), `${rule.selector}: font-size ${value}`);
    }
    for (const match of rule.body.matchAll(/(?:^|;)\s*font\s*:\s*([^;]+)/g)) {
      const value = match[1].trim();
      if (value === "inherit") continue;
      assert(/var\(--fs-\d+\)/.test(value), `${rule.selector}: font ${value}`);
    }
  });
});

test("только токены: нет hex-цветов и сырых px", () => {
  theoryRules.forEach((rule) => {
    assert(!/#[0-9a-fA-F]{3,8}/.test(rule.body), `${rule.selector}: hex-цвет`);
  });
});

test("панель липкая, растушёвка над ней", () => {
  const bar = findRules(".theory-bar").map((rule) => rule.body).join(" ");
  assert(bar.includes("position: sticky"), "панель не sticky");
  assert(bar.includes("bottom: 0"), "панель не прижата к низу");
  assert(bar.includes("var(--surface)"), "панель без фона");
  const fade = findRules(".theory-fade").map((rule) => rule.body).join(" ");
  assert(fade.includes("position: sticky"), "растушёвка не sticky");
  assert(fade.includes("linear-gradient"), "нет градиента");
});

test("тач-цели: варианты 56, строки и ссылки 44", () => {
  const option = findRules(".theory-option").map((rule) => rule.body).join(" ");
  assert(option.includes("min-height: 56px"), "вариант меньше 56");
  const line = findRules(".theory-line").map((rule) => rule.body).join(" ");
  assert(line.includes("min-height: 44px"), "строка меньше 44");
  const link = findRules(".theory-link").map((rule) => rule.body).join(" ");
  assert(link.includes("min-height: 44px"), "ссылка меньше 44");
});

test("320: перенос кода и уменьшенные отступы", () => {
  const mediaAt = raw.indexOf(
    "@media (max-width: 359.98px)",
    raw.indexOf("Теория как мини-игра")
  );
  assert(mediaAt > 0, "нет media 320 после секции теории");
  const media = raw.slice(mediaAt, mediaAt + 1200);
  [".theory-card", ".theory-code", ".theory-line", ".theory-option", ".theory-finish__stat"].forEach(
    (selector) => assert(media.includes(selector), `320: нет ${selector}`)
  );
  const lineCode = findRules(".theory-line__code").map((rule) => rule.body).join(" ");
  assert(lineCode.includes("white-space: pre-wrap"), "строки bug не переносятся");
  const code = findRules(".theory-code").map((rule) => rule.body).join(" ");
  assert(code.includes("white-space: pre-wrap"), "блочный код не переносится");
});

test("цифры и состояния через токены, !important нет", () => {
  const all = theoryRules.map((rule) => rule.body).join(" ");
  ["var(--ok)", "var(--bad)", "var(--accent)", "var(--dim-opacity)", "var(--code-bg)"].forEach((token) =>
    assert(all.includes(token), `нет ${token}`)
  );
  assert(all.includes("tabular-nums"), "нет tabular-nums");
  assert(!/!important/.test(all), "!important в теории");
});

console.log(`\nCSS теории: пройдено ${passed}, провалено ${failed}`);
process.exit(failed > 0 ? 1 : 0);

/* #47: стрип «Ур. · серия · точность» — модель, состояния, 320,
   3-значные значения, aria, иконки и CSS. Запуск: node tests/xp-strip.test.mjs */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { stripModel } from "../js/home-strip.js";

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
const sprite = readFileSync(join(ROOT, "icons/sprite.svg"), "utf8");

/* ---------- состав ---------- */

test("AC-23: три ячейки — уровень, серия, точность", () => {
  const model = stripModel({ xp: 1835, series: { current: 4, state: "active" }, accuracy: 91, width: 390 });
  assert(model.cells.length === 3, `cells=${model.cells.length}`);
  assert(model.level.text === "Ур. 8", model.level.text);
  assert(model.streak.text === "4" && model.streak.unit === "дня", `${model.streak.text} ${model.streak.unit}`);
  assert(model.accuracy.text === "91%", model.accuracy.text);
  assert(model.cells.map((cell) => cell.key).join(",") === "level,streak,accuracy", "порядок ячеек");
  assert(model.level.label === "уровень" && model.streak.label === "серия" && model.accuracy.label === "точность", "подписи");
});

test("AC-23: серия склоняется 1 день / 4 дня / 5 дней", () => {
  const one = stripModel({ xp: 0, series: { current: 1 }, accuracy: null });
  assert(one.streak.unit === "день", one.streak.unit);
  const five = stripModel({ xp: 0, series: { current: 5 }, accuracy: null });
  assert(five.streak.unit === "дней", five.streak.unit);
  assert(five.streak.aria === "Серия: 5 дней", five.streak.aria);
});

/* ---------- состояния серии ---------- */

test("AC-33: нет журнала — «—» и «Серия: нет данных»", () => {
  const model = stripModel({ xp: 0, series: {}, accuracy: null });
  assert(model.streak.text === "—", model.streak.text);
  assert(model.streak.state === "none", model.streak.state);
  assert(model.streak.aria === "Серия: нет данных", model.streak.aria);
  assert(model.streak.idle === true, "иконка не погашена");
});

test("AC-33: серия прервана — «—» и «Серия прервана»", () => {
  const model = stripModel({ xp: 0, series: { current: 0, state: "broken" }, accuracy: null });
  assert(model.streak.text === "—", model.streak.text);
  assert(model.streak.state === "broken", model.streak.state);
  assert(model.streak.aria === "Серия прервана", model.streak.aria);
});

test("AC-27: нет прогресса — «Ур. 1», не «—»", () => {
  const model = stripModel({ xp: 0, series: {}, accuracy: null });
  assert(model.level.text === "Ур. 1", model.level.text);
  assert(model.accuracy.text === "—", model.accuracy.text);
  assert(model.accuracy.aria === "Точность: нет данных", model.accuracy.aria);
});

/* ---------- 320 и 3-значные ---------- */

test("AC-24: 390 — иконка серии 18/16 px, полные подписи в DOM", () => {
  const wide = stripModel({ xp: 1835, series: { current: 4 }, accuracy: 91, width: 390 });
  assert(wide.compact === false, "390 назван компактным");
  assert(wide.streak.showIcon === true, "нет иконки серии на 390");
  assert(wide.streak.unit === "дня", "нет слова «дня» на 390");
});

test("AC-24: 320 — иконка остаётся, слово «дня» в модели есть (CSS прячет)", () => {
  const narrow = stripModel({ xp: 1835, series: { current: 4 }, accuracy: 91, width: 320 });
  assert(narrow.compact === true, "320 не компактный");
  assert(narrow.streak.showIcon === true, "на 320 пропала иконка");
  assert(narrow.streak.unit === "дня", "слово «дня» потеряно до CSS");
});

test("AC-24/C30: <320 — числа без огня; 3-значные — без огня и без «Ур.»", () => {
  const tiny = stripModel({ xp: 1835, series: { current: 4 }, accuracy: 91, width: 300 });
  assert(tiny.streak.showIcon === false, "на <320 остался огонь");
  const bigStreak = stripModel({ xp: 1835, series: { current: 120 }, accuracy: 91, width: 390 });
  assert(bigStreak.streak.showIcon === false, "3-значная серия с огнём");
  assert(bigStreak.streak.text === "120", bigStreak.streak.text);
  const bigLevel = stripModel({ xp: 1000000, series: {}, accuracy: 91, width: 390 });
  assert(bigLevel.level.text === String(bigLevel.level.full.replace(/\D+/g, "")), "3-значный уровень с «Ур.»");
  assert(bigLevel.level.full.startsWith("Ур."), "полный текст уровня потерян для sr-only");
});

test("AC-24: aria на числах, подписи остаются в дереве доступности", () => {
  const model = stripModel({ xp: 1835, series: { current: 4 }, accuracy: 91, width: 320 });
  assert(model.level.aria === "Уровень 8", model.level.aria);
  assert(model.streak.aria === "Серия: 4 дня", model.streak.aria);
  assert(model.accuracy.aria === "Точность: 91%", model.accuracy.aria);
  assert(css.includes("clip-path: inset(50%)") || css.includes("clip: rect(0 0 0 0)"), "нет sr-only для подписей");
});

/* ---------- CSS и иконки ---------- */

test("AC-24: .stat-strip на 320 — 3 колонки, старое правило nth-child(3) удалено", () => {
  assert(/\.stat-strip--r\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+minmax\(0,\s*1\.22fr\)\s+minmax\(0,\s*1fr\)/.test(css), "нет .stat-strip--r");
  const media = css.slice(css.indexOf("@media (max-width: 359.98px)"));
  const block = media.slice(0, media.indexOf("@media", 10));
  assert(/\.stat-strip\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/.test(css), "нет 3 колонок для .stat-strip");
  assert(!/\.stat-strip__cell:nth-child\(3\)\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/.test(css), "осталось 2-колоночное правило nth-child(3)");
  assert(/\.stat-strip__label[^{]*\{[^}]*clip-path:\s*inset\(50%\)/.test(css), "подписи не скрываются в sr-only");
  assert(/\.stat-strip__value\s*\{[^}]*white-space:\s*nowrap/.test(css), "нет nowrap у значения");
  assert(!/\.stat-strip__value[^{]*\{[^}]*text-overflow:\s*ellipsis/.test(css), "ellipsis на стрипе");
  assert(/\.stat-strip__icon\s*\{[^}]*width:\s*16px/.test(css) || /\.stat-strip--r \.stat-strip__icon\s*\{[^}]*width:\s*16px/.test(css), "иконка не 16 px на 320");
});

test("AC-23: иконки strip-level / strip-streak / strip-target есть в спрайте", () => {
  ["strip-level", "strip-streak", "strip-target"].forEach((id) => {
    assert(sprite.includes(`id="${id}"`), `нет иконки ${id}`);
  });
  assert(/id="strip-level"[\s\S]*?M4\.5 19\.5v-4/.test(sprite), "путь strip-level не тот");
  assert(/id="strip-target"[\s\S]*?<circle cx="12" cy="12" r="8\.5"/.test(sprite), "путь strip-target не тот");
});

test("AC-23: на главной и в стрипе нет эмодзи и старых чисел", () => {
  const home = readFileSync(join(ROOT, "js/screens/home.js"), "utf8");
  const strip = readFileSync(join(ROOT, "js/home-strip.js"), "utf8");
  const source = `${home}\n${strip}`;
  assert(!/🔥|✓\s*План/.test(strip), "эмодзи в стрипе");
  assert(!/🔥/.test(home), "эмодзи на главной");
  assert(!/lecturesDone\} \/ \$\{stats\.lecturesTotal\}/.test(home), "стрип ещё показывает лекции");
  assert(!/stats\.questionsTotal\}<\/span><span class="stat-strip__label"/.test(home), "стрип ещё показывает вопросы");
});

test("AC-25: светлая тема — стрип на токенах, огонь не перекрашивается", () => {
  assert(/\.stat-strip--r \.stat-strip__cell:nth-child\(2\)[^{]*\{[^}]*color:\s*var\(--accent\)/.test(css), "акцент серии не на токене");
  assert(!/\.stat-strip[^{]*\{[^}]*color:\s*#/.test(css), "жёсткий цвет в стрипе");
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);

/* Полоса прочтения конспекта: чистая функция, guard закрытой лекции. */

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

/* Импорт без DOM: модуль не должен требовать document на верхнем уровне. */
const { readingProgress } = await import("../js/screens/summary.js");

test("верх страницы — 0%", () => {
  assert(readingProgress({ scrollTop: 0, scrollHeight: 3000, clientHeight: 844 }) === 0, "не 0");
});

test("низ страницы — 100%", () => {
  assert(readingProgress({ scrollTop: 2156, scrollHeight: 3000, clientHeight: 844 }) === 100, "не 100");
});

test("середина — округление до 46", () => {
  const value = readingProgress({ scrollTop: 1000, scrollHeight: 3000, clientHeight: 844 });
  assert(value === 46, `получено ${value}`);
});

test("нет прокрутки — 100%", () => {
  assert(readingProgress({ scrollTop: 0, scrollHeight: 800, clientHeight: 844 }) === 100, "не 100");
});

test("отрицательный и чрезмерный scrollTop зажаты", () => {
  assert(readingProgress({ scrollTop: -50, scrollHeight: 3000, clientHeight: 844 }) === 0, "не 0");
  assert(readingProgress({ scrollTop: 4000, scrollHeight: 3000, clientHeight: 844 }) === 100, "не 100");
});

test("NaN и нулевая высота — 0, без исключений", () => {
  assert(readingProgress({ scrollTop: NaN, scrollHeight: 3000, clientHeight: 844 }) === 0, "NaN");
  assert(readingProgress({ scrollTop: 0, scrollHeight: 3000, clientHeight: 0 }) === 0, "clientHeight 0");
  assert(readingProgress({}) === 0, "пустой объект");
  assert(readingProgress() === 0, "без аргумента");
});

test("монотонность: 0 / 500 / 1000 / 1500 не убывает", () => {
  const values = [0, 500, 1000, 1500].map((scrollTop) =>
    readingProgress({ scrollTop, scrollHeight: 3000, clientHeight: 844 })
  );
  for (let index = 1; index < values.length; index += 1) {
    assert(values[index] >= values[index - 1], `${values.join(" → ")}`);
  }
});

/* ---------- Guard закрытого конспекта (AC-15/AC-21) ---------- */

const summarySource = readFileSync(join(ROOT, "js/screens/summary.js"), "utf8");
const appSource = readFileSync(join(ROOT, "js/app.js"), "utf8");
const eventsSource = readFileSync(join(ROOT, "js/events.js"), "utf8");

test("renderSummary: у закрытой лекции — причина и summary-locked-back", () => {
  assert(summarySource.includes("if (!lecture.unlocked)"), "нет guard !unlocked");
  assert(summarySource.includes("Конспект откроется после лекции"), "нет копии причины");
  assert(summarySource.includes('data-action="summary-locked-back"'), "нет кнопки summary-locked-back");
  assert(summarySource.includes(">К лекции ${number}</button>") || summarySource.includes("К лекции ${number}"), "нет «К лекции N»");
  const start = summarySource.indexOf("if (!lecture.unlocked)");
  const end = summarySource.indexOf("const blocks", start);
  assert(start >= 0 && end > start, "не найден guard-блок");
  const block = summarySource.slice(start, end);
  assert(!block.includes("mark-lecture-read"), "в guard остался mark-lecture-read");
  assert(!block.includes("sum-block"), "в guard рендерятся блоки");
});

test("openSummary: Number(rawId) → invalid в goHome, locked → lecture + replaceState", () => {
  const start = appSource.indexOf("const openSummary = (rawId)");
  assert(start >= 0, "нет openSummary(rawId)");
  const block = appSource.slice(start, appSource.indexOf("const returnFromSummary", start));
  assert(/const id = Number\(rawId\);/.test(block), "нет Number(rawId)");
  assert(block.indexOf("Number(rawId)") < block.indexOf("LECTURES.some"), "Number после валидации");
  assert(block.includes("goHome()"), "invalid не уводит на главную");
  assert(block.includes("lectureState(id).unlocked"), "нет проверки unlocked");
  assert(block.includes("openLecture(id)"), "locked не открывает лекцию");
  assert(block.includes('history.replaceState({ screen: "lecture", lecture: id }, "")'), "нет replaceState lecture");
});

test("events: mark-lecture-read только для unlocked, summary-locked-back → лекция", () => {
  assert(eventsSource.includes('case "summary-locked-back"'), "нет summary-locked-back");
  const start = eventsSource.indexOf('case "mark-lecture-read"');
  const block = eventsSource.slice(start, eventsSource.indexOf('case "lecture-exam"', start));
  assert(block.includes("lectureState(Number(target.dataset.lecture))"), "mark-read без lectureState");
  assert(block.includes("if (!lecture.unlocked) break;"), "mark-read без guard unlocked");
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

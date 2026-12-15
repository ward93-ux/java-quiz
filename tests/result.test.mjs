/* Модель экрана результата: процент, порог в «верных», недостача/запас,
   PASS/FAIL, список ошибок и матрица действий M1–M5
   (ТЗ волны 2, §8.3 п.2, 6.4; AC-41…AC-47, AC-88). */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/* Версия модулей берётся из version.json (см. #131). */
const APP_VERSION = JSON.parse(readFileSync(new URL("../version.json", import.meta.url), "utf8")).version;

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

const store = new Map();
let storageReads = 0;
globalThis.localStorage = {
  getItem: (key) => {
    storageReads += 1;
    return store.has(key) ? store.get(key) : null;
  },
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
  clear: () => store.clear(),
};

const { buildResultModel, requiredCorrect } = await import(`../js/screens/quiz.js?v=${APP_VERSION}`);

const OPTIONS = ["Оперативная память RAM", "Регистры процессора", "Жёсткий диск и SSD", "Кэш процессора"];
const CORRECT = 2;

const makeQueue = (total) =>
  Array.from({ length: total }, (_, index) => ({
    q: `Вопрос ${index + 1}`,
    code: "",
    explain: `Пояснение ${index + 1}`,
    src: { topicId: "computer", index },
    options: OPTIONS.map((text, position) => ({
      text,
      ok: position === CORRECT,
      srcIndex: position,
      wrong: null,
    })),
  }));

/* Ответы: первые `correct` — верные, остальные — неверный вариант 0. */
const makeAnswers = (total, correctCount, { unanswered = [] } = {}) =>
  Array.from({ length: total }, (_, index) => {
    if (unanswered.includes(index)) return null;
    return index < correctCount
      ? { ok: true, selected: CORRECT, correct: CORRECT }
      : { ok: false, selected: 0, correct: CORRECT };
  });

const model = (total, correctCount, options = {}) =>
  buildResultModel({
    queue: makeQueue(total),
    answers: makeAnswers(total, correctCount, options.answers),
    mode: options.mode || "practice",
    examElapsed: options.examElapsed ?? null,
    examLecture: options.examLecture ?? null,
    block: options.block ?? null,
  });

/* ---------- requiredCorrect (6.4) ---------- */

test("requiredCorrect: 9 → 7, 20 → 15", () => {
  assert(requiredCorrect(9) === 7, `9: ${requiredCorrect(9)}`);
  assert(requiredCorrect(20) === 15, `20: ${requiredCorrect(20)}`);
});

test("requiredCorrect: эквивалентен passed для всех total 1…156", () => {
  for (let total = 1; total <= 156; total += 1) {
    const required = requiredCorrect(total);
    const minimumPassed = Math.round((required / total) * 100) >= 75;
    const previousFails =
      required === 0 || Math.round(((required - 1) / total) * 100) < 75;
    assert(minimumPassed, `total ${total}: required ${required} не проходит порог`);
    assert(previousFails, `total ${total}: required ${required} не минимален`);
  }
});

/* ---------- Числа и тексты (AC-41, AC-42, AC-43) ---------- */

test("FAIL 1/9: 11 %, gap 6, «не хватило 6 верных»", () => {
  const result = model(9, 1);
  assert(result.percent === 11, `percent: ${result.percent}`);
  assert(result.passed === false, "passed");
  assert(result.status === "FAIL", result.status);
  assert(result.required === 7, `required: ${result.required}`);
  assert(result.gap === 6, `gap: ${result.gap}`);
  assert(result.gapText === "не хватило 6 верных", result.gapText);
  assert(result.score === "11% (1/9)", result.score);
  assert(result.questionsLabel === "1 из 9 вопросов", result.questionsLabel);
});

test("PASS 17/20: 85 %, «запас 2 верных», status PASS", () => {
  const result = model(20, 17, { mode: "exam", examElapsed: 12 * 60 * 1000 + 38000 });
  assert(result.percent === 85, `percent: ${result.percent}`);
  assert(result.passed === true, "passed");
  assert(result.status === "PASS", result.status);
  assert(result.gap === 2, `gap: ${result.gap}`);
  assert(result.gapText === "запас 2 верных", result.gapText);
  assert(result.questionsLabel === "17 из 20 вопросов", result.questionsLabel);
  assert(result.time === "12:38", result.time);
});

test("PASS 15/20 (ровно порог): gap 0, строки запаса нет", () => {
  const result = model(20, 15, { mode: "exam", examElapsed: 60000 });
  assert(result.percent === 75, `percent: ${result.percent}`);
  assert(result.passed === true, "passed");
  assert(result.gap === 0, `gap: ${result.gap}`);
  assert(result.gapText === null, `gapText: ${result.gapText}`);
});

test("100 %: mistakes пуст, empty true, 0 из N", () => {
  const result = model(9, 9);
  assert(result.percent === 100, `percent: ${result.percent}`);
  assert(result.mistakes.length === 0, `ошибок: ${result.mistakes.length}`);
  assert(result.mistakesCount === 0, `mistakesCount: ${result.mistakesCount}`);
  assert(result.empty === true, "empty");
  assert(result.status === "PASS", result.status);
});

test("«не хватило 1 верного» — форма для N = 1 (N-3)", () => {
  /* 8 вопросов: порог required = 6, 5 верных → не хватило 1 */
  const result = model(8, 5);
  assert(result.required === 6, `required: ${result.required}`);
  assert(result.gapText === "не хватило 1 верного", result.gapText);
});

/* ---------- Список ошибок (AC-49, AC-50, AC-38) ---------- */

test("ошибки: порядок как в очереди и все поля", () => {
  const queue = makeQueue(9);
  queue[0].q = "Первый";
  queue[0].explain = "Пояснение первого";
  const answers = makeAnswers(9, 9);
  answers[0] = { ok: false, selected: 1, correct: CORRECT };
  answers[3] = { ok: false, selected: 0, correct: CORRECT };
  answers[8] = { ok: false, selected: 3, correct: CORRECT };
  const result = buildResultModel({ queue, answers, mode: "practice", examElapsed: null, examLecture: null, block: null });

  assert(
    result.mistakes.map((mistake) => mistake.index).join(",") === "0,3,8",
    `индексы: ${result.mistakes.map((mistake) => mistake.index).join(",")}`
  );
  const first = result.mistakes[0];
  assert(first.question === "Первый", first.question);
  assert(first.your === OPTIONS[1], first.your);
  assert(first.correct === OPTIONS[CORRECT], first.correct);
  assert(first.explain === "Пояснение первого", first.explain);
  assert(first.answered === true, "answered");
  assert(result.mistakesCount === 3, `mistakesCount: ${result.mistakesCount}`);
});

test("неотвеченные: «Без ответа» и answered false (AC-38)", () => {
  /* 3 верных (0,1,2) и два неотвеченных (1,2) → 1 верный из 9, 8 ошибок */
  const result = model(9, 3, { answers: { unanswered: [1, 2] } });
  const indexes = result.mistakes.map((mistake) => mistake.index);
  assert(indexes.includes(1) && indexes.includes(2), "неотвеченные не попали в ошибки");
  assert(result.mistakes[0].index === 1, `первая ошибка: ${result.mistakes[0].index}`);
  assert(result.mistakes[0].your === "Без ответа", result.mistakes[0].your);
  assert(result.mistakes[0].answered === false, "answered у неотвеченного");
  assert(result.mistakesCount === 8, `ошибок: ${result.mistakesCount}`);
});

/* ---------- Матрица действий M1–M5 (F01, 3.6) ---------- */

const BLOCK = { id: "first-practice", title: "Первая практика", unlocked: true };

test("M1: ошибки есть, blockNext = false — retry-mistakes + row", () => {
  const { actions } = model(9, 1);
  assert(actions.primary.action === "retry-mistakes", actions.primary.action);
  assert(actions.primary.label === "Повторить ошибки (8)", actions.primary.label);
  assert(actions.secondary === null, "есть secondary в M1");
  assert(actions.row.map((item) => item.action).join(",") === "retry,exit", "row M1");
  assert(actions.row[0].label === "Пройти заново", actions.row[0].label);
  assert(actions.row[1].label === "К темам", actions.row[1].label);
});

test("M2: экзамен не сдан, blockNext — retry-mistakes + «Дальше: …»", () => {
  const { actions } = model(20, 12, { mode: "exam", examElapsed: 60000, examLecture: 0, block: BLOCK });
  assert(actions.primary.action === "retry-mistakes", actions.primary.action);
  assert(actions.primary.label === "Повторить ошибки (8)", actions.primary.label);
  assert(actions.secondary.action === "open-practice-block", actions.secondary.action);
  assert(actions.secondary.label === "Дальше: Первая практика →", actions.secondary.label);
  assert(actions.secondary.block === "first-practice", actions.secondary.block);
  assert(actions.row.map((item) => item.label).join(",") === "Новый экзамен,К темам", "row M2");
});

test("M3: экзамен сдан, blockNext — primary блок, secondary retry-mistakes", () => {
  const { actions } = model(20, 17, { mode: "exam", examElapsed: 60000, examLecture: 0, block: BLOCK });
  assert(actions.primary.action === "open-practice-block", actions.primary.action);
  assert(actions.secondary.action === "retry-mistakes", actions.secondary.action);
  assert(actions.secondary.label === "Повторить ошибки (3)", actions.secondary.label);
  assert(actions.row.map((item) => item.label).join(",") === "Новый экзамен,К темам", "row M3");
});

test("M4: 0 ошибок, blockNext — primary блок, secondary нет", () => {
  const { actions } = model(20, 20, { mode: "exam", examElapsed: 60000, examLecture: 0, block: BLOCK });
  assert(actions.primary.action === "open-practice-block", actions.primary.action);
  assert(actions.primary.label === "Дальше: Первая практика →", actions.primary.label);
  assert(actions.secondary === null, "есть secondary в M4");
  assert(actions.row.map((item) => item.label).join(",") === "Новый экзамен,К темам", "row M4");
});

test("M5: 0 ошибок, blockNext = false — primary «К темам»", () => {
  const { actions } = model(9, 9);
  assert(actions.primary.action === "exit", actions.primary.action);
  assert(actions.primary.label === "К темам", actions.primary.label);
  assert(actions.secondary === null, "есть secondary в M5");
  assert(actions.row.length === 1, `row M5: ${actions.row.length}`);
  assert(actions.row[0].action === "retry", actions.row[0].action);
  assert(actions.row[0].label === "Пройти заново", actions.row[0].label);
});

test("block.unlocked = false даёт blockNext false (M1/M5)", () => {
  const fail = model(20, 12, {
    mode: "exam",
    examElapsed: 60000,
    examLecture: 0,
    block: { ...BLOCK, unlocked: false },
  });
  assert(fail.actions.primary.action === "retry-mistakes", fail.actions.primary.action);
  assert(fail.actions.secondary === null, "закрытый блок попал в secondary");

  const perfect = model(20, 20, {
    mode: "exam",
    examElapsed: 60000,
    examLecture: 0,
    block: { ...BLOCK, unlocked: false },
  });
  assert(perfect.actions.primary.action === "exit", perfect.actions.primary.action);
  assert(perfect.actions.row.length === 1 && perfect.actions.row[0].label === "Новый экзамен", "row M5-exam");
});

test("«Новый экзамен» только в экзамене, «Пройти заново» — в практике", () => {
  const exam = model(20, 12, { mode: "exam", examElapsed: 1000, examLecture: 0 });
  assert(exam.actions.row[0].label === "Новый экзамен", exam.actions.row[0].label);
  assert(model(9, 1).actions.row[0].label === "Пройти заново", "практика");
});

/* ---------- Модель не читает хранилище ---------- */

test("buildResultModel не читает localStorage (F01)", () => {
  storageReads = 0;
  buildResultModel({
    queue: makeQueue(20),
    answers: makeAnswers(20, 17),
    mode: "exam",
    examElapsed: 60000,
    examLecture: 0,
    block: BLOCK,
  });
  assert(storageReads === 0, `обращений к localStorage: ${storageReads}`);
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

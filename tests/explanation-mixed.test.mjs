/* Смешанная мини-сессия «5 минут» и хаб «Разбора»: очередь 3+1+3,
   сводка по видам, статическая таблица разделов и полное отсутствие записи
   прогресса. Запуск: node tests/explanation-mixed.test.mjs */

import { readFileSync } from "node:fs";

import { EXPLANATION_TERMS } from "../js/explanation-content.js";
import { EXPLANATION_CODE_EXERCISES } from "../js/explanation-code-content.js";
import { EXPLANATION_PHRASES } from "../js/explanation-phrase-content.js";
import {
  EXPLANATION_MIXED_SIZE,
  explanationMixedQueue,
  explanationMixedSummary,
} from "../js/explanation-mixed-state.js";
import {
  EXPLANATION_SECTIONS,
  explanationHubModel,
  normalizeExplanationSection,
} from "../js/explanation-hub.js";
import { createExplanationMixedFlow } from "../js/explanation-mixed-flow.js";

/* Версия для одинакового инстанса explanation-state.js (preview-флаг). */
const APP_VERSION = (() => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const match = html.match(/class="footer__version"[^>]*>([\d.]+)</);
  if (!match) throw new Error("не нашёл версию в подвале index.html");
  return match[1];
})();
const { setExplanationPreview } = await import(`../js/explanation-state.js?v=${APP_VERSION}`);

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

/* ---------- localStorage-мок ---------- */

const local = new Map();
globalThis.localStorage = {
  getItem: (key) => (local.has(key) ? local.get(key) : null),
  setItem: (key, value) => local.set(key, String(value)),
  removeItem: (key) => local.delete(key),
  clear: () => local.clear(),
};

const reset = () => local.clear();
const EXAMS_KEY = "java-quiz.exams.v1";
const TERMS_KEY = "java-quiz.explanation.v1";
const CODE_KEY = "java-quiz.explanation-code.v1";
const PHRASE_KEY = "java-quiz.explanation-phrase.v2";
const UPDATED_KEY = "java-quiz.updated.v1";

const seeded = (seed = 1) => {
  let state = seed % 2147483647;
  if (state <= 0) state += 2147483646;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
};

/* ---------- Очередь ---------- */

test("очередь: ровно 7 шагов в порядке 3 термина → 1 код → 3 ситуации", () => {
  const queue = explanationMixedQueue(seeded(7));
  assert(queue.length === EXPLANATION_MIXED_SIZE, `шагов ${queue.length}`);
  assert(
    queue.map((question) => question.kind).join(",") ===
      "term,term,term,code,situation,situation,situation",
    queue.map((question) => question.kind).join(",")
  );
  assert(
    queue.map((question) => question.kindLabel).join(",") ===
      "Термин,Термин,Термин,Код,Ситуация,Ситуация,Ситуация",
    "подписи видов"
  );
});

test("очередь: у каждого шага 4 уникальных варианта и ровно один верный", () => {
  for (let seed = 1; seed <= 20; seed += 1) {
    const queue = explanationMixedQueue(seeded(seed));
    for (const question of queue) {
      assert(question.options.length === 4, `seed ${seed}: вариантов ${question.options.length}`);
      assert(
        question.options.filter((option) => option.ok).length === 1,
        `seed ${seed}: верных не один`
      );
      assert(
        new Set(question.options.map((option) => option.text)).size === 4,
        `seed ${seed}: дубли вариантов`
      );
      assert(
        question.options[question.correctIndex].ok,
        `seed ${seed}: correctIndex не указывает на верный`
      );
    }
  }
});

test("очередь: термины и код берутся из своих пулов, ситуации — с ситуацией", () => {
  const termIds = new Set(EXPLANATION_TERMS.map((term) => term.id));
  const exerciseIds = new Set(EXPLANATION_CODE_EXERCISES.map((exercise) => exercise.id));
  const phraseIds = new Set(EXPLANATION_PHRASES.map((phrase) => phrase.id));

  for (let seed = 1; seed <= 10; seed += 1) {
    const queue = explanationMixedQueue(seeded(seed));
    const terms = queue.filter((question) => question.kind === "term");
    const code = queue.filter((question) => question.kind === "code");
    const situations = queue.filter((question) => question.kind === "situation");

    assert(new Set(terms.map((question) => question.termId)).size === 3, "дубли терминов");
    for (const question of terms) assert(termIds.has(question.termId), "термин вне 95");
    for (const option of terms.flatMap((question) => question.options)) {
      assert(
        EXPLANATION_TERMS.some((term) => term.definition === option.text),
        "дистрактор термина вне 95"
      );
    }

    assert(code.length === 1 && exerciseIds.has(code[0].exerciseId), "код вне 15");
    assert(code[0].code && Array.isArray(code[0].lines), "у кода нет кода/разбора");
    for (const option of code[0].options) {
      assert(
        EXPLANATION_CODE_EXERCISES.some((exercise) => exercise.output === option.text),
        "дистрактор кода не реальный вывод"
      );
    }

    assert(new Set(situations.map((question) => question.phraseId)).size === 3, "дубли ситуаций");
    for (const question of situations) {
      assert(phraseIds.has(question.phraseId), "фраза вне 59");
      assert(Boolean(question.situation), "ситуация без текста");
      assert(question.prompt === "Какая фраза подходит к ситуации?", question.prompt);
      for (const option of question.options) {
        assert(
          EXPLANATION_PHRASES.some((phrase) => phrase.text === option.text),
          "дистрактор ситуации не реальная фраза"
        );
      }
    }
  }
});

test("очередь: seeded random воспроизводим", () => {
  const first = explanationMixedQueue(seeded(42));
  const second = explanationMixedQueue(seeded(42));
  assert(
    first.map((question) => question.termId || question.exerciseId || question.phraseId).join(",") ===
      second.map((question) => question.termId || question.exerciseId || question.phraseId).join(","),
    "очередь не воспроизводима"
  );
});

/* ---------- Сводка ---------- */

test("сводка: верно/ошибки/пропуски и разбивка по видам", () => {
  const summary = explanationMixedSummary([
    { kind: "term", ok: true },
    { kind: "term", ok: false },
    { kind: "term", skipped: true, ok: false },
    { kind: "code", ok: true },
    { kind: "situation", ok: true },
    { kind: "situation", ok: false },
    { kind: "situation", ok: true },
  ]);
  assert(summary.total === 7 && summary.correct === 4, JSON.stringify(summary));
  assert(summary.wrong === 2 && summary.skipped === 1, JSON.stringify(summary));
  assert(summary.byKind.term.total === 3 && summary.byKind.term.correct === 1, "термины");
  assert(summary.byKind.term.skipped === 1, "пропуск термина");
  assert(summary.byKind.code.total === 1 && summary.byKind.code.correct === 1, "код");
  assert(summary.byKind.situation.total === 3 && summary.byKind.situation.correct === 2, "ситуации");
  assert(explanationMixedSummary([]).total === 0, "пустая сводка");
});

/* ---------- Хаб ---------- */

test("хаб: статическая таблица разделов — единственный источник цифр", () => {
  assert(EXPLANATION_SECTIONS.length === 3, `разделов ${EXPLANATION_SECTIONS.length}`);
  const byId = Object.fromEntries(EXPLANATION_SECTIONS.map((section) => [section.id, section]));
  assert(byId.terms.total === 95 && byId.terms.count === 10, "термины 95/10");
  assert(byId.code.total === 15 && byId.code.count === 3, "код 15/3");
  assert(byId.phrases.total === 59 && byId.phrases.count === 7, "фразы 59/7");
  assert(byId.terms.unitForms[0] === "набор", "единица терминов");
  assert(byId.code.unitForms[0] === "сессия", "единица кода");
  assert(byId.phrases.unitForms[0] === "порция", "единица фраз");
  assert(normalizeExplanationSection("terms") === "terms", "terms");
  assert(normalizeExplanationSection("warmup") === null, "неизвестный раздел");
});

test("хаб: пустые ключи дают 0/95, 0/15, 0/59 и все наборы/сессии/порции", () => {
  const model = explanationHubModel({ terms: {}, code: {}, phrase: {} });
  assert(model.terms.mastered === 0 && model.terms.total === 95, "термины");
  assert(model.terms.unitsCount === 10, "наборов");
  assert(model.code.mastered === 0 && model.code.total === 15 && model.code.unitsCount === 3, "код");
  assert(model.phrases.mastered === 0 && model.phrases.total === 59 && model.phrases.unitsCount === 7, "фразы");
});

test("хаб: реальный прогресс трёх ключей попадает в карточки разделов", () => {
  const model = explanationHubModel({
    terms: { terms: { "term-001": { ok: 1, bad: 0 } } },
    code: { exercises: { "code-01": { ok: 1, bad: 0 } } },
    phrase: { situations: { "phrase-001": { ok: 1, bad: 0 } } },
  });
  assert(model.terms.mastered === 1, `термины ${model.terms.mastered}`);
  assert(model.code.mastered === 1, `код ${model.code.mastered}`);
  assert(model.phrases.mastered === 1, `фразы ${model.phrases.mastered}`);
});

/* ---------- Flow: ничего не пишет ---------- */

const flowHarness = () => {
  globalThis.window = {
    requestAnimationFrame: (callback) => {
      callback();
      return 1;
    },
    scrollTo: () => {},
  };
  globalThis.document = { querySelector: () => null };
  globalThis.history = {
    state: null,
    length: 1,
    calls: [],
    backCount: 0,
    pushState(state, title) {
      this.state = state;
      this.calls.push({ method: "pushState", state });
      this.length += 1;
    },
    replaceState(state, title) {
      this.state = state;
      this.calls.push({ method: "replaceState", state });
    },
    back() {
      this.backCount += 1;
      this.state = { screen: "explanation" };
    },
  };
  const state = {
    screen: "explanation",
    explanationSection: null,
    explanationMixedQueue: [],
    explanationMixedIndex: 0,
    explanationMixedAnswers: [],
    explanationMixedSelected: null,
    explanationMixedChecked: false,
    explanationMixedSkipped: false,
    explanationMixedFinished: false,
    explanationMixedDone: 0,
  };
  const flow = createExplanationMixedFlow({ state, render: () => {}, announce: () => {} });
  return { state, flow };
};

const teardownFlow = () => {
  delete globalThis.window;
  delete globalThis.document;
  delete globalThis.history;
};

test("flow: из хаба pushState, счётчик шагов только в памяти", () => {
  reset();
  local.set(EXAMS_KEY, JSON.stringify({ 3: 75 }));
  setExplanationPreview(false);
  const { state, flow } = flowHarness();
  try {
    globalThis.history.state = { screen: "explanation" };
    flow.startSession();
    assert(state.screen === "explanation-mixed-session", "экран сессии");
    assert(state.explanationMixedQueue.length === 7, "очередь");
    assert(state.explanationMixedDone === 0, "счётчик не с нуля");
    const last = globalThis.history.calls[globalThis.history.calls.length - 1];
    assert(last.method === "pushState", last.method);
    assert(last.state.screen === "explanation-mixed-session", "экран в history");
    assert(last.state.parent === "explanation", "parent в history");
  } finally {
    teardownFlow();
  }
});

test("flow: 7 шагов, сводка по видам, ничего не записано ни в один ключ", () => {
  reset();
  local.set(EXAMS_KEY, JSON.stringify({ 3: 75 }));
  local.set(TERMS_KEY, JSON.stringify({ v: 1, terms: { "term-001": { ok: 2, bad: 0 } }, lastSetId: "set-1", updatedAt: 111 }));
  local.set(CODE_KEY, JSON.stringify({ v: 1, exercises: { "code-01": { ok: 2, bad: 0 } }, lastSetId: "code-set-1", updatedAt: 222 }));
  local.set(
    PHRASE_KEY,
    JSON.stringify({
      v: 2,
      situations: { "phrase-001": { ok: 2, bad: 0 } },
      cards: {},
      warmup: { "phrase-002": { ok: 1, bad: 0 } },
      lastSetId: "phrase-set-1",
      updatedAt: 333,
    })
  );
  local.set(UPDATED_KEY, "12345");
  setExplanationPreview(false);

  const before = new Map(local.entries());
  const { state, flow } = flowHarness();
  try {
    flow.startSession();
    for (let step = 0; step < 7; step += 1) {
      const question = state.explanationMixedQueue[step];
      flow.selectOption(question.correctIndex);
      flow.checkAnswer();
      assert(state.explanationMixedDone === step + 1, "счётчик шага");
      flow.next();
    }
    assert(state.explanationMixedFinished === true, "сессия не завершилась");
    const summary = flow.summary();
    assert(summary.total === 7 && summary.correct === 7, JSON.stringify(summary));
    assert(summary.byKind.term.correct === 3, "термины");
    assert(summary.byKind.code.correct === 1, "код");
    assert(summary.byKind.situation.correct === 3, "ситуации");

    for (const [key, value] of before) {
      assert(local.get(key) === value, `ключ ${key} изменился`);
    }
    assert(!local.has("java-quiz.explanation-phrase.v1"), "появился legacy-ключ фраз");
    assert(
      local.size === before.size,
      `появились новые ключи: ${[...local.keys()].filter((key) => !before.has(key)).join(",")}`
    );
  } finally {
    teardownFlow();
  }
});

test("flow: пропуск фиксируется в памяти и не пишет прогресс", () => {
  reset();
  local.set(EXAMS_KEY, JSON.stringify({ 3: 75 }));
  setExplanationPreview(false);
  const before = new Map(local.entries());
  const { state, flow } = flowHarness();
  try {
    flow.startSession();
    flow.skip();
    assert(state.explanationMixedSkipped === true, "пропуск не отмечен");
    assert(state.explanationMixedAnswers[0].skipped === true, "ответ-пропуск");
    assert(state.explanationMixedDone === 1, "счётчик после пропуска");
    for (const [key, value] of before) {
      assert(local.get(key) === value, `ключ ${key} изменился`);
    }
  } finally {
    teardownFlow();
  }
});

test("flow: «Ещё 5 минут» — replaceState, новый прогон и счётчик с нуля", () => {
  reset();
  local.set(EXAMS_KEY, JSON.stringify({ 3: 75 }));
  setExplanationPreview(false);
  const { state, flow } = flowHarness();
  try {
    flow.startSession();
    globalThis.history.calls.length = 0;
    flow.retry();
    const last = globalThis.history.calls[globalThis.history.calls.length - 1];
    assert(last.method === "replaceState", last.method);
    assert(state.explanationMixedDone === 0, "счётчик не сброшен");
    assert(state.explanationMixedFinished === false, "новая сессия не начата");
    assert(state.explanationMixedQueue.length === 7, "очередь не пересобрана");
  } finally {
    teardownFlow();
  }
});

test("flow: back в хаб и «На главную» не оставляют пустой экран", () => {
  reset();
  local.set(EXAMS_KEY, JSON.stringify({ 3: 75 }));
  setExplanationPreview(false);
  const { state, flow } = flowHarness();
  try {
    flow.startSession();
    globalThis.history.state = { screen: "explanation-mixed-session", parent: "explanation" };
    globalThis.history.backCount = 0;
    flow.backToHub();
    assert(globalThis.history.backCount === 1, "back не использован");

    flow.startSession();
    globalThis.history.state = { screen: "explanation-mixed-session" };
    flow.backToHub();
    assert(state.screen === "explanation", `экран ${state.screen}`);

    flow.startSession();
    flow.goHome();
    assert(state.screen === "home", `экран ${state.screen}`);
  } finally {
    teardownFlow();
  }
});

test("flow: preview не создаёт ни одного ключа прогресса", () => {
  reset();
  setExplanationPreview(true);
  const { state, flow } = flowHarness();
  try {
    flow.startSession();
    for (let step = 0; step < 7; step += 1) {
      state.explanationMixedQueue[step] && flow.selectOption(state.explanationMixedQueue[step].correctIndex);
      flow.checkAnswer();
      flow.next();
    }
    assert(state.explanationMixedFinished === true, "сессия не завершилась");
    assert(local.size === 0, `preview создал ключи: ${[...local.keys()].join(",")}`);
  } finally {
    setExplanationPreview(false);
    teardownFlow();
  }
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

/* Гейт фида квиза (#120): фид обязан совпадать с банком вопросов.
   Ловит дрейф данных, потерю кода, сдвиг индексов и «A всегда верна».

   Запуск: node tests/quiz-feed.test.mjs
*/

import { ALL_QUESTIONS, TOPICS } from "../js/data.js";
import { QUIZ_FEED } from "../worker/src/quiz-feed.js";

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

/* Устаревший фид лечится одной командой — подсказка в каждом расхождении. */
const HINT = " — запусти npm run quiz:feed";

const lessonByTopic = new Map(TOPICS.map((topic) => [topic.id, topic.lesson]));

test("Q-01: размер и id фида совпадают с банком", () => {
  assert(
    QUIZ_FEED.length === ALL_QUESTIONS.length,
    `фид ${QUIZ_FEED.length} ≠ банк ${ALL_QUESTIONS.length}${HINT}`
  );
  const ids = new Set(QUIZ_FEED.map((q) => q.id));
  assert(ids.size === QUIZ_FEED.length, "id не уникальны");
});

test("Q-02: каждый вопрос совпадает с источником по тексту и вариантам", () => {
  QUIZ_FEED.forEach((entry, index) => {
    const source = ALL_QUESTIONS[index];
    assert(entry.q === source.q, `${entry.id}: текст вопроса разошёлся${HINT}`);
    assert(
      JSON.stringify(entry.options) === JSON.stringify(source.options),
      `${entry.id}: варианты разошлись${HINT}`
    );
    assert(entry.correct === source.correct, `${entry.id}: индекс верного варианта разошёлся${HINT}`);
    assert(entry.explain === source.explain, `${entry.id}: объяснение разошлось${HINT}`);
    assert(entry.lecture === lessonByTopic.get(source.topicId) + 1, `${entry.id}: лекция${HINT}`);
    assert(entry.topic === source.topicTitle, `${entry.id}: тема${HINT}`);
  });
});

test("Q-03: код сохранён у всех вопросов, где он есть", () => {
  const inSource = ALL_QUESTIONS.filter((q) => q.code).length;
  const inFeed = QUIZ_FEED.filter((q) => q.code).length;
  assert(inSource === inFeed, `код: банк ${inSource} ≠ фид ${inFeed}${HINT}`);
});

test("Q-04: у каждого вопроса 4 варианта и корректный индекс", () => {
  QUIZ_FEED.forEach((entry) => {
    assert(entry.options.length === 4, `${entry.id}: вариантов ${entry.options.length}`);
    assert(
      Number.isInteger(entry.correct) && entry.correct >= 0 && entry.correct <= 3,
      `${entry.id}: correct=${entry.correct}`
    );
    assert(entry.options[entry.correct], `${entry.id}: верного варианта нет`);
  });
});

test("Q-06: служебный код не утекает в фид", () => {
  const text = JSON.stringify(QUIZ_FEED);
  assert(!text.includes("topicId"), "в фиде остался topicId");
  assert(!text.includes("UNDEFINED"), "в фиде мусор");
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;

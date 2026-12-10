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

const lessonByTopic = new Map(TOPICS.map((topic) => [topic.id, topic.lesson]));

test("Q-01: размер и id фида совпадают с банком", () => {
  assert(QUIZ_FEED.length === ALL_QUESTIONS.length, `фид ${QUIZ_FEED.length} ≠ банк ${ALL_QUESTIONS.length}`);
  const ids = new Set(QUIZ_FEED.map((q) => q.id));
  assert(ids.size === QUIZ_FEED.length, "id не уникальны");
});

test("Q-02: каждый вопрос совпадает с источником по тексту и вариантам", () => {
  QUIZ_FEED.forEach((entry, index) => {
    const source = ALL_QUESTIONS[index];
    assert(entry.q === source.q, `${entry.id}: текст вопроса разошёлся`);
    assert(
      JSON.stringify(entry.options) === JSON.stringify(source.options),
      `${entry.id}: варианты разошлись`
    );
    assert(entry.correct === source.correct, `${entry.id}: индекс верного варианта разошёлся`);
    assert(entry.explain === source.explain, `${entry.id}: объяснение разошлось`);
    assert(entry.lecture === lessonByTopic.get(source.topicId) + 1, `${entry.id}: лекция`);
    assert(entry.topic === source.topicTitle, `${entry.id}: тема`);
  });
});

test("Q-03: код сохранён у всех вопросов, где он есть", () => {
  const inSource = ALL_QUESTIONS.filter((q) => q.code).length;
  const inFeed = QUIZ_FEED.filter((q) => q.code).length;
  assert(inSource === inFeed, `код: банк ${inSource} ≠ фид ${inFeed}`);
  assert(inSource === 14, `ожидалось 14 вопросов с кодом, в банке ${inSource}`);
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

test("Q-05: исходный порядок сохраняет баг «A верна почти всегда» (основание для шаффла)", () => {
  const first = QUIZ_FEED.filter((q) => q.correct === 0).length;
  assert(first > QUIZ_FEED.length * 0.8, `correct=0 всего ${first} — баг исчез, проверить данные`);
});

test("Q-06: служебный код не утекает в фид", () => {
  const text = JSON.stringify(QUIZ_FEED);
  assert(!text.includes("topicId"), "в фиде остался topicId");
  assert(!text.includes("UNDEFINED"), "в фиде мусор");
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;

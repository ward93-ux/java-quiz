/* Проверка целостности банка вопросов. Запуск: node tests/data.test.mjs.
   Форма/ссылки/уникальность проверяет validateCourse; здесь — контракт
   сборки ALL_QUESTIONS и текстовые инварианты банка. */

import { LESSONS, TOPICS, ALL_QUESTIONS } from "../js/data.js";
import { PRACTICE_LEVELS, PRACTICE_TASKS } from "../js/practice.js";
import { LECTURES } from "../js/lectures.js";
import { THEORY } from "../js/theory-cards.js";
import { PRACTICE_BLOCKS } from "../js/practice-blocks.js";
import { QUIZ_FEED } from "../worker/src/quiz-feed.js";
import { validateCourse } from "../js/course-validate.js";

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

test("реальный банк проходит validateCourse", () => {
  const errors = validateCourse({
    lectures: LECTURES,
    topics: TOPICS,
    theory: THEORY,
    practice: PRACTICE_TASKS,
    blocks: PRACTICE_BLOCKS,
    feed: QUIZ_FEED,
    lessons: LESSONS,
    levels: PRACTICE_LEVELS,
  });
  assert(errors.length === 0, errors.join("\n      "));
});

test("ALL_QUESTIONS собран из всех тем", () => {
  const expected = TOPICS.reduce((sum, topic) => sum + topic.questions.length, 0);
  assert(ALL_QUESTIONS.length === expected, `ожидалось ${expected}, получено ${ALL_QUESTIONS.length}`);
  ALL_QUESTIONS.forEach((question) => {
    assert(question.topicId, "у вопроса нет topicId");
    assert(question.topicTitle, "у вопроса нет topicTitle");
  });
});

test("тексты вопросов не содержат переносов строк", () => {
  ALL_QUESTIONS.forEach((question) => {
    const values = [
      question.q,
      question.explain,
      ...question.options,
      ...(question.wrong || []).filter((value) => value !== null),
    ];
    values.forEach((value) => {
      assert(!String(value).includes("\n"), `${question.q}: перенос строки в тексте`);
    });
  });
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed > 0) {
  console.error(`\n${failed} проверок упало`);
  process.exit(1);
}

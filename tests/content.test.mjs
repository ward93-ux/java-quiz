/* Контракт содержания: реальный курс проходит единый validateCourse.
   Форма, ссылки, уникальность и покрытие блок↔карточка уже проверяются
   валидатором и его негативными тестами (content-validate.test.mjs),
   поэтому здесь больше нет копий текстов и точных чисел курса. */

import { LESSONS, TOPICS } from "../js/data.js";
import { PRACTICE_TASKS, PRACTICE_LEVELS } from "../js/practice.js";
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

test("реальный контент проходит validateCourse без ошибок", () => {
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

test("конспекты и лекции data.js — один и тот же список", () => {
  assert(
    LECTURES.length === LESSONS.length,
    `конспектов ${LECTURES.length}, лекций ${LESSONS.length}`
  );
  LECTURES.forEach((lecture, index) => {
    assert(lecture.id === LESSONS[index].id, `порядок лекций: ${lecture.id}`);
    assert(lecture.title === LESSONS[index].title, `заголовок лекции ${lecture.id}`);
  });
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

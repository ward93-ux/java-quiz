/* Контракт курса: порядок лекций, канонический номер практики, дубли. */
const { LECTURES_TOTAL } = await import("./counts.mjs");
import { LECTURES } from "../js/lectures.js";
import { LESSONS, TOPICS } from "../js/data.js";
import { THEORY } from "../js/theory-cards.js";
import { PRACTICE_LEVELS, PRACTICE_TASKS } from "../js/practice.js";
import { PRACTICE_BLOCKS } from "../js/practice-blocks.js";
import { QUIZ_FEED } from "../worker/src/quiz-feed.js";
import { validateCourse } from "../js/course-validate.js";
import {
  COURSE_LECTURES,
  nextLectureId,
  practiceLectureForUi,
  previousLectureId,
} from "../js/course-manifest.js";

const realCourse = (overrides = {}) => ({
  lectures: LECTURES,
  topics: TOPICS,
  theory: THEORY,
  practice: PRACTICE_TASKS,
  blocks: PRACTICE_BLOCKS,
  feed: QUIZ_FEED,
  lessons: LESSONS,
  levels: PRACTICE_LEVELS,
  ...overrides,
});

let passed = 0;
let failed = 0;
const test = (name, fn) => {
  try { fn(); passed += 1; console.log(`PASS  ${name}`); }
  catch (error) { failed += 1; console.log(`FAIL  ${name}\n      ${error.message}`); }
};
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const equal = (actual, expected, message) =>
  assert(actual === expected, `${message}: ${actual} !== ${expected}`);

test("манифест лекций повторяет LECTURES", () => {
  equal(COURSE_LECTURES.length, LECTURES.length, "количество");
  assert(COURSE_LECTURES.every((lecture, index) => lecture.id === index), "порядок");
  assert(COURSE_LECTURES.every((lecture) => lecture.title), "названия");
});

test("следующая/предыдущая лекция по порядку LECTURES", () => {
  LECTURES.forEach((lecture, index) => {
    equal(nextLectureId(lecture.id), index < LECTURES.length - 1 ? LECTURES[index + 1].id : null, `next ${lecture.id}`);
    equal(previousLectureId(lecture.id), index > 0 ? LECTURES[index - 1].id : null, `prev ${lecture.id}`);
  });
  equal(nextLectureId(99), null, "неизвестная");
  equal(previousLectureId(99), null, "неизвестная назад");
});

test("канонический номер практики: UI = внутренний для всех лекций", () => {
  LECTURES.forEach((lecture) => {
    const ui = lecture.id + 1;
    equal(practiceLectureForUi(ui), ui, `UI ${ui}`);
  });
  equal(practiceLectureForUi(0), null, "0→null");
  equal(practiceLectureForUi("nope"), null, "мусор→null");
});

test("текущий контент без дублей и неизвестных блоков", () => {
  equal(validateCourse(realCourse()).length, 0, "ошибки валидации");
});

test("валидатор ловит дубль задачи", () => {
  const duplicate = { ...PRACTICE_TASKS[0] };
  const errors = validateCourse(realCourse({ practice: [...PRACTICE_TASKS, duplicate] }));
  assert(
    errors.some((error) => error.includes(`дубль задачи: ${duplicate.id}`)),
    "дубль задачи не найден"
  );
});

test("последняя лекция: uiId, next null, previous — предыдущая", () => {
  const last = COURSE_LECTURES[COURSE_LECTURES.length - 1];
  equal(last.uiId, LECTURES_TOTAL, "uiId последней");
  equal(nextLectureId(last.id), null, "последняя→null");
  if (COURSE_LECTURES.length > 1) {
    equal(previousLectureId(last.id), COURSE_LECTURES[COURSE_LECTURES.length - 2].id, "последняя←предыдущая");
  }
});

test("валидатор ловит неизвестную лекцию блока", () => {
  const blocks = [
    ...PRACTICE_BLOCKS,
    { id: "future-block", afterLectureId: 999, unlock: {}, tasks: [] },
  ];
  const errors = validateCourse(realCourse({ blocks }));
  assert(errors.some((error) => error.includes("неизвестной лекции")), "блок не проверен");
});

console.log(`\nМанифест курса: пройдено ${passed}, провалено ${failed}`);
process.exit(failed > 0 ? 1 : 0);

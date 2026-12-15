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

test("следующая/предыдущая лекция без id < 3", () => {
  equal(nextLectureId(0), 1, "0→1");
  equal(nextLectureId(2), 3, "2→3");
  equal(nextLectureId(3), 4, "3→4");
  equal(nextLectureId(4), 5, "4→5");
  equal(nextLectureId(LECTURES_TOTAL - 1), null, "последняя→null");
  equal(previousLectureId(0), null, "0←null");
  equal(previousLectureId(LECTURES_TOTAL - 1), LECTURES_TOTAL - 2, "последняя←предыдущая");
  equal(nextLectureId(99), null, "неизвестная");
});

test("канонический номер практики: UI 7 → внутренний 7", () => {
  equal(practiceLectureForUi(7), 7, "7→7");
  equal(practiceLectureForUi(4), 4, "4→4");
  equal(practiceLectureForUi(0), null, "0→null");
});

test("текущий контент без дублей и неизвестных блоков", () => {
  equal(validateCourse(realCourse()).length, 0, "ошибки валидации");
});

test("валидатор ловит дубль задачи", () => {
  const tasks = [
    ...PRACTICE_TASKS,
    { id: "l0-t1", lecture: 3, level: 0 },
  ];
  const errors = validateCourse(realCourse({ practice: tasks }));
  assert(errors.some((error) => error.includes("дубль задачи: l0-t1")), "дубль задачи не найден");
});

test("практика лекции 7: номера 6→7 (UI), nextLectureId(5)=6, nextLectureId(6)=null, previousLectureId(6)=5", () => {
  equal(practiceLectureForUi(7), 7, "UI 7");
  equal(COURSE_LECTURES[6].uiId, 7, "uiId лекции 7");
  equal(nextLectureId(5), 6, "5→6");
  equal(nextLectureId(6), null, "6→null");
  equal(previousLectureId(6), 5, "6←5");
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

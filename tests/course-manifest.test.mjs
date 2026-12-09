/* Контракт курса: порядок лекций, канонический номер практики, дубли. */
const { LECTURES_TOTAL } = await import("./counts.mjs");
import { LECTURES } from "../js/lectures.js";
import { PRACTICE_TASKS } from "../js/practice.js";
import { PRACTICE_BLOCKS } from "../js/practice-blocks.js";
import {
  COURSE_LECTURES,
  courseValidation,
  nextLectureId,
  practiceLectureForUi,
  previousLectureId,
} from "../js/course-manifest.js";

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

test("канонический номер практики: UI 8 → внутренний 9", () => {
  equal(practiceLectureForUi(8), 9, "8→9");
  equal(practiceLectureForUi(4), 4, "4→4");
  equal(practiceLectureForUi(0), null, "0→null");
});

test("текущий контент без дублей и неизвестных блоков", () => {
  equal(courseValidation().length, 0, "ошибки валидации");
});

test("валидатор ловит lecture: 8 и lecture: 9 на одной UI-лекции", () => {
  const tasks = [
    ...PRACTICE_TASKS,
    { id: "future-t8", lecture: 8, level: 2 },
    { id: "future-t9", lecture: 9, level: 2 },
  ];
  const errors = courseValidation({ tasks });
  assert(errors.some((error) => error.includes("UI-лекцию 8")), "дубль не найден");
});

test("валидатор ловит неизвестную лекцию блока", () => {
  const blocks = [
    ...PRACTICE_BLOCKS,
    { id: "future-block", afterLectureId: 999, unlock: {}, tasks: [] },
  ];
  const errors = courseValidation({ blocks });
  assert(errors.some((error) => error.includes("неизвестной лекции")), "блок не проверен");
});

console.log(`\nМанифест курса: пройдено ${passed}, провалено ${failed}`);
process.exit(failed > 0 ? 1 : 0);

/* Контексты навигации: подписи и типы возврата. */

import { navigationContext } from "../js/navigation.js";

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

test("главная без контекста", () => {
  assert(navigationContext({ screen: "home" }) === null, "на главной есть возврат");
});

test("лекция ведёт к лекциям", () => {
  const context = navigationContext({ screen: "lecture", lectureId: 0 });
  assert(context.kind === "lecture", context.kind);
  assert(context.text.includes("Лекция 1"), context.text);
});

test("конспект ведёт к лекции", () => {
  const context = navigationContext({ screen: "summary", lectureId: 1 });
  assert(context.kind === "summary", context.kind);
  assert(context.text.includes("Конспект"), context.text);
});

test("квиз из лекции ведёт к лекции", () => {
  const context = navigationContext({ screen: "quiz", quizLecture: 0, examLecture: null });
  assert(context.kind === "quiz", context.kind);
  assert(context.text.includes("Лекция 1"), context.text);
});

test("экзамен ведёт с пометкой экзамена", () => {
  const context = navigationContext({ screen: "quiz", examLecture: 2, quizLecture: null, mode: "exam" });
  assert(context.kind === "quiz", context.kind);
  assert(context.text.includes("Экзамен"), context.text);
});

test("результат экзамена ведёт из контекста лекции", () => {
  const context = navigationContext({ screen: "result", examLecture: 2, quizLecture: null, mode: "exam" });
  assert(context.kind === "result", context.kind);
  assert(context.text.includes("Экзамен"), context.text);
});

test("задача из лекции ведёт к лекции", () => {
  const context = navigationContext({ screen: "task", returnLecture: 2 });
  assert(context.kind === "task-lecture", context.kind);
  assert(context.text.includes("Лекция 3"), context.text);
});

test("задача из практики ведёт к практике", () => {
  const context = navigationContext({ screen: "task", returnLecture: null });
  assert(context.kind === "task-practice", context.kind);
  assert(context.text === "Практика", context.text);
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

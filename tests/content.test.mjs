/* Валидация контента: лекции, темы, вопросы, задачи и их связь. */

import { LESSONS, TOPICS } from "../js/data.js";
import { PRACTICE_TASKS } from "../js/practice.js";
import { LECTURES } from "../js/lectures.js";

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

const words = (text) => String(text || "").trim().split(/\s+/).filter(Boolean).length;

test("конспекты покрывают все лекции", () => {
  assert(LECTURES.length === LESSONS.length, `конспектов ${LECTURES.length}, лекций ${LESSONS.length}`);
  for (const lesson of LESSONS) {
    const lecture = LECTURES.find((item) => item.id === lesson.id);
    assert(lecture, `нет конспекта для лекции ${lesson.id + 1}`);
    assert(lecture.title === lesson.title, `лекция ${lesson.id + 1}: заголовок «${lecture.title}» ≠ «${lesson.title}»`);
  }
});

test("у конспекта есть описание, время и вывод", () => {
  for (const lecture of LECTURES) {
    assert(words(lecture.description) >= 5, `лекция ${lecture.id + 1}: короткое описание`);
    assert(Number.isFinite(lecture.readMinutes) && lecture.readMinutes >= 1 && lecture.readMinutes <= 15, `лекция ${lecture.id + 1}: readMinutes=${lecture.readMinutes}`);
    assert(words(lecture.takeaway) >= 5, `лекция ${lecture.id + 1}: короткий takeaway`);
  }
});

test("у конспекта 6–15 непустых блоков", () => {
  for (const lecture of LECTURES) {
    assert(Array.isArray(lecture.summary), `лекция ${lecture.id + 1}: summary не массив`);
    assert(lecture.summary.length >= 6 && lecture.summary.length <= 15, `лекция ${lecture.id + 1}: блоков ${lecture.summary.length}`);
    lecture.summary.forEach((block, index) => {
      assert(words(block.heading) >= 1, `лекция ${lecture.id + 1}, блок ${index + 1}: пустой заголовок`);
      assert(words(block.text) >= 8, `лекция ${lecture.id + 1}, блок ${index + 1}: короткий текст`);
    });
  }
});

test("темы ссылаются на свой конспект", () => {
  for (const topic of TOPICS) {
    assert(topic.source === `лекция ${topic.lesson + 1}`, `${topic.id}: source=${topic.source}, lesson=${topic.lesson}`);
    assert(words(topic.title) >= 1, `${topic.id}: пустой заголовок`);
    assert(words(topic.description) >= 5, `${topic.id}: короткое описание`);
    assert(typeof topic.icon === "string" && topic.icon.length > 0, `${topic.id}: нет иконки`);
  }
});

test("у темы достаточно вопросов", () => {
  for (const topic of TOPICS) {
    assert(topic.questions.length >= 5, `${topic.id}: вопросов ${topic.questions.length}`);
  }
});

test("задачи: подсказки, время и сложность", () => {
  for (const task of PRACTICE_TASKS) {
    assert(Array.isArray(task.hints) && task.hints.length >= 1 && task.hints.length <= 3, `${task.id}: подсказок ${task.hints?.length}`);
    assert(Number.isFinite(task.minutes) && task.minutes >= 3 && task.minutes <= 30, `${task.id}: minutes=${task.minutes}`);
    assert(Number.isInteger(task.difficulty) && task.difficulty >= 1 && task.difficulty <= 3, `${task.id}: difficulty=${task.difficulty}`);
    assert(Number.isInteger(task.lecture) && task.lecture > 0, `${task.id}: lecture=${task.lecture}`);
  }
});

test("задачи: названия и описания не повторяются", () => {
  const titles = new Map();
  for (const task of PRACTICE_TASKS) {
    const key = task.title.trim();
    assert(!titles.has(key), `${task.id}: дубль названия «${key}» (уже есть ${titles.get(key)})`);
    titles.set(key, task.id);
    assert(words(task.description) >= 8, `${task.id}: короткое описание`);
  }
});

test("у задач есть валидная проверка вывода", () => {
  const types = new Set(["exact", "containsAll"]);
  for (const task of PRACTICE_TASKS) {
    assert(task.check && types.has(task.check.type), `${task.id}: тип проверки ${task.check?.type}`);
    if (task.check.type === "exact") {
      assert(typeof task.check.value === "string" && task.check.value.length > 0, `${task.id}: пустой exact`);
    } else {
      assert(Array.isArray(task.check.value) && task.check.value.length > 0, `${task.id}: пустой containsAll`);
    }
  }
});

test("лекция 7: 15 блоков, id, описание, takeaway, readMinutes 6", () => {
  const lecture = LECTURES.find((item) => item.id === 6);
  assert(lecture, "нет конспекта лекции 7");
  assert(lecture.title === "Условия и циклы", `title=${lecture.title}`);
  assert(
    lecture.description ===
      "Как программа выбирает ветку через if, else и else if, switch и тернарный оператор, как сравнивать и объединять условия. Как повторять действия циклами for, while и do-while и управлять ими.",
    `description=${lecture.description}`
  );
  assert(
    lecture.takeaway ===
      "Условия управляют выбором ветки, циклы — повторением действий. break завершает текущий цикл, continue пропускает итерацию, а do-while выполняет тело хотя бы один раз. Переменная видна только внутри блока, где объявлена.",
    `takeaway=${lecture.takeaway}`
  );
  assert(lecture.readMinutes === 6, `readMinutes=${lecture.readMinutes}`);
  assert(lecture.summary.length === 15, `блоков ${lecture.summary.length}`);
  assert(
    lecture.summary.map((block) => block.id).join(",") ===
      "conditions-intro,if-else,else-if,nested-if,conditions-logic,ternary,switch,switch-break,for-loop,while-loop,do-while,break-continue,nested-loops,iteration,block-scope",
    "порядок id не совпал с §4"
  );
  const ID_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
  lecture.summary.forEach((block) => {
    assert(ID_RE.test(block.id), `битый id: ${block.id}`);
    assert(words(block.text) >= 8, `${block.id}: короткий текст`);
  });
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

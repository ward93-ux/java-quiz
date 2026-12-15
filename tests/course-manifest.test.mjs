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
  courseStats,
  practiceByLecture,
  practiceForLecture,
  practiceLectureIds,
  questionsByLecture,
  taskLectureId,
  theoryByLecture,
  topicsByLecture,
} from "../js/course-graph.js";
import {
  LECTURES as FX_LECTURES,
  PRACTICE_BLOCKS as FX_BLOCKS,
  PRACTICE_TASKS as FX_PRACTICE,
  THEORY as FX_THEORY,
  TOPICS as FX_TOPICS,
} from "./fixtures/course.mjs";
import {
  COURSE_LECTURES,
  lectureIdFromUi,
  nextLectureId,
  practiceLectureForUi,
  previousLectureId,
  uiLectureId,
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

test("конвертация нумерации: lectureId ↔ UI-номер в одном месте", () => {
  LECTURES.forEach((lecture) => {
    const ui = lecture.id + 1;
    equal(uiLectureId(lecture.id), ui, `id ${lecture.id} → UI`);
    equal(lectureIdFromUi(ui), lecture.id, `UI ${ui} → id`);
    equal(practiceLectureForUi(ui), lecture.id, `алиас UI ${ui} → id`);
  });
  equal(uiLectureId(-1), null, "-1→null");
  equal(uiLectureId("nope"), null, "мусор→null");
  equal(lectureIdFromUi(0), null, "UI 0→null");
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

test("граф курса: срезы по lectureId совпадают с данными", () => {
  LECTURES.forEach((lecture) => {
    const id = lecture.id;
    assert(
      JSON.stringify(topicsByLecture(id)) ===
        JSON.stringify(TOPICS.filter((topic) => topic.lesson === id)),
      `темы лекции ${id}`
    );
    const expectedQuestions = TOPICS.filter((topic) => topic.lesson === id).reduce(
      (sum, topic) => sum + topic.questions.length,
      0
    );
    assert(questionsByLecture(id).length === expectedQuestions, `вопросы лекции ${id}`);
    assert(
      questionsByLecture(id).every((question) => typeof question.topicId === "string"),
      `вопросы без topicId лекции ${id}`
    );
    assert(JSON.stringify(theoryByLecture(id)) === JSON.stringify(THEORY[id] || null), `теория ${id}`);
    const expectedPractice = PRACTICE_TASKS.filter((task) => task.lectureId === id).map((task) => task.id);
    assert(
      practiceByLecture(id).map((task) => task.id).join(",") === expectedPractice.join(","),
      `практика лекции ${id}`
    );
    assert(
      practiceForLecture(id).map((task) => task.id).join(",") === expectedPractice.join(","),
      `practiceForLecture лекции ${id}`
    );
  });
  PRACTICE_TASKS.forEach((task) => {
    assert(!("lecture" in task), `${task.id}: старое поле lecture`);
    assert(taskLectureId(task) === task.lectureId, `${task.id}: lectureId`);
  });
  const expectedIds = [...new Set(PRACTICE_TASKS.map((task) => task.lectureId))].sort((a, b) => a - b);
  assert(practiceLectureIds().join(",") === expectedIds.join(","), "лекции с практикой");
  assert(topicsByLecture("nope").length === 0, "мусорный id темы");
  assert(practiceForLecture(999).length === 0, "неизвестная лекция практики");
  assert(theoryByLecture("nope") === null, "мусорный id теории");
});

test("courseStats(): единые счётчики из данных", () => {
  const stats = courseStats();
  equal(stats.lectures, LECTURES.length, "лекции");
  equal(stats.topics, TOPICS.length, "темы");
  equal(
    stats.questions,
    TOPICS.reduce((sum, topic) => sum + topic.questions.length, 0),
    "вопросы"
  );
  equal(
    stats.codeQuestions,
    TOPICS.flatMap((topic) => topic.questions).filter(
      (question) => typeof question.code === "string" && question.code.trim()
    ).length,
    "кодовые вопросы"
  );
  equal(stats.practice, PRACTICE_TASKS.length, "задачи практики");
  equal(
    stats.blockTasks,
    PRACTICE_BLOCKS.flatMap((block) => block.tasks || []).length,
    "задачи блоков"
  );
  equal(stats.allPractice, stats.practice + stats.blockTasks, "вся практика");
  equal(
    stats.blocks,
    LECTURES.reduce((sum, lecture) => sum + (lecture.summary || []).length, 0),
    "блоки"
  );
  LECTURES.forEach((lecture) => {
    const id = lecture.id;
    equal(
      stats.questionsByLecture[id],
      TOPICS.filter((topic) => topic.lesson === id).reduce(
        (sum, topic) => sum + topic.questions.length,
        0
      ),
      `вопросы лекции ${id}`
    );
    equal(
      stats.tasksByLecture[id],
      PRACTICE_TASKS.filter((task) => task.lectureId === id).length,
      `задачи лекции ${id}`
    );
  });
  const cardTotal = Object.values(THEORY).reduce(
    (sum, deck) => sum + (Array.isArray(deck?.cards) ? deck.cards.length : 0),
    0
  );
  equal(stats.cards, cardTotal, "карточки");
  equal(
    Object.values(stats.cardsByType).reduce((sum, value) => sum + value, 0),
    cardTotal,
    "карточки по типам"
  );
  assert(Number.isInteger(stats.lines) && stats.lines > 0, `строки: ${stats.lines}`);
  assert(stats.practiceLectureIds.join(",") === practiceLectureIds().join(","), "лекции с практикой");
});

test("courseStats() работает на синтетической фикстуре", () => {
  const stats = courseStats({
    lectures: FX_LECTURES,
    topics: FX_TOPICS,
    theory: FX_THEORY,
    practice: FX_PRACTICE,
    blocks: FX_BLOCKS,
  });
  equal(stats.lectures, FX_LECTURES.length, "лекции");
  equal(stats.topics, FX_TOPICS.length, "темы");
  equal(
    stats.questions,
    FX_TOPICS.reduce((sum, topic) => sum + topic.questions.length, 0),
    "вопросы"
  );
  equal(stats.practice, FX_PRACTICE.length, "практика");
  equal(stats.tasksByLecture[1], FX_PRACTICE.length, "задачи второй лекции");
  equal(stats.tasksByLecture[0], 0, "у первой лекции практики нет");
  equal(stats.cardsByType.readOnly, 1, "read-only карточка");
  equal(stats.cards, Object.values(FX_THEORY).reduce((sum, deck) => sum + deck.cards.length, 0), "карточки");
});

console.log(`\nМанифест курса: пройдено ${passed}, провалено ${failed}`);
process.exit(failed > 0 ? 1 : 0);

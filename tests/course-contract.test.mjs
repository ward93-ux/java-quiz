/* Контракт реальной проводки (#135): реальный контент доходит до модели и
   экранов, число строк равно числу лекций из данных, фид собран из банка.
   Ожидания вычисляются из данных — новая лекция не требует правок. */

import { LECTURES } from "../js/lectures.js";
import { LESSONS, TOPICS } from "../js/data.js";
import { THEORY } from "../js/theory-cards.js";
import { PRACTICE_TASKS, PRACTICE_LEVELS } from "../js/practice.js";
import { PRACTICE_BLOCKS } from "../js/practice-blocks.js";
import { QUIZ_FEED } from "../worker/src/quiz-feed.js";
import { buildQuizFeed, validateCourse } from "../js/course-validate.js";
import { COURSE_LECTURES } from "../js/course-manifest.js";
import { buildHomeModel } from "../js/screens/home.js";
import { practiceSections } from "../js/practice-state.js";
import { buildTheorySession } from "../js/theory-state.js";
import { lectureStates } from "../js/lecture-state.js";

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

const local = new Map();
globalThis.localStorage = {
  getItem: (key) => (local.has(key) ? local.get(key) : null),
  setItem: (key, value) => local.set(key, String(value)),
  removeItem: (key) => local.delete(key),
  clear: () => local.clear(),
};

test("реальный курс проходит validateCourse", () => {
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
  assert(errors.length === 0, errors.join("; "));
});

test("фид квиза равен банку, собранному из реальных тем", () => {
  const expected = buildQuizFeed(TOPICS);
  assert(QUIZ_FEED.length === expected.length, `фид ${QUIZ_FEED.length} ≠ банк ${expected.length}`);
  assert(
    JSON.stringify(QUIZ_FEED) === JSON.stringify(expected),
    "фид разошёлся с buildQuizFeed(TOPICS)"
  );
});

test("манифест и модель главной видят все лекции из данных", () => {
  local.clear();
  const lectures = lectureStates();
  assert(lectures.length === LECTURES.length, `строк модели ${lectures.length} ≠ лекций ${LECTURES.length}`);
  const model = buildHomeModel({
    lectures,
    blocks: [],
    due: 0,
    draft: null,
    progress: null,
    questionsByLecture: Object.fromEntries(
      LECTURES.map((lecture) => [
        lecture.id,
        TOPICS.filter((topic) => topic.lesson === lecture.id).reduce(
          (sum, topic) => sum + topic.questions.length,
          0
        ),
      ])
    ),
    questionsTotal: TOPICS.reduce((sum, topic) => sum + topic.questions.length, 0),
  });
  assert(model.lectures.length === LECTURES.length, "модель потеряла лекцию");
  model.lectures.forEach((lecture, index) => {
    assert(lecture.title === LECTURES[index].title, `заголовок лекции ${index}`);
  });
  assert(COURSE_LECTURES.length === LECTURES.length, "манифест потерял лекцию");
  assert(
    COURSE_LECTURES.every((lecture, index) => lecture.title === LECTURES[index].title),
    "манифест и LECTURES разошлись"
  );
});

test("разделы практики и сессии теории берут число лекций из данных", () => {
  const sections = practiceSections({ practice: {} });
  const practiceUi = [...new Set(PRACTICE_TASKS.map((task) => Number(task.lecture)))].sort((a, b) => a - b);
  assert(sections.length === practiceUi.length, `секций ${sections.length} ≠ лекций с практикой ${practiceUi.length}`);
  Object.keys(THEORY).forEach((lectureId) => {
    const session = buildTheorySession({ lectureId: Number(lectureId), progress: {} });
    assert(
      session.total === THEORY[lectureId].cards.length,
      `лекция ${lectureId}: карточек ${session.total} ≠ ${THEORY[lectureId].cards.length}`
    );
  });
});

console.log(`\nКонтракт курса: пройдено ${passed}, провалено ${failed}`);
process.exit(failed > 0 ? 1 : 0);

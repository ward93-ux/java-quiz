/* Правила лекций: порог 75, завершение, разблокировка. */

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

const { TOPICS } = await import("../js/data.js");
const { LECTURES } = await import("../js/lectures.js");
const { THEORY } = await import("../js/theory-cards.js");
const { LECTURES_TOTAL } = await import("./counts.mjs");
const { PRACTICE_TASKS } = await import("../js/practice.js");
const {
  loadProgress,
  saveProgress,
  markLectureRead,
  saveExamBest,
  markTasksSolved,
  recordTheoryCard,
} = await import("../js/storage.js");
const {
  PASS_PERCENT,
  topicPassed,
  lectureState,
  practiceForLecture,
} = await import("../js/lecture-state.js");

/* Лекция с теорией закрывается только когда все карточки done. */
const seedTheory = (lectureId) => {
  THEORY[lectureId].cards.forEach((card) => {
    recordTheoryCard(
      card.id,
      {
        done: true,
        ok: card.check ? 1 : 0,
        bad: 0,
        hint: 0,
        revealed: false,
        readOnly: !card.check,
      },
      1000
    );
  });
};

const seedTopics = (lesson, best) => {
  const progress = loadProgress();
  progress.topics = progress.topics || {};
  TOPICS.filter((topic) => topic.lesson === lesson).forEach((topic) => {
    progress.topics[topic.id] = { best, attempts: 1 };
  });
  saveProgress(progress);
};

test("порог темы 75", () => {
  assert(PASS_PERCENT === 75, `PASS_PERCENT: ${PASS_PERCENT}`);
  assert(topicPassed({ topics: { computer: { best: 75 } } }, "computer") === true, "75 не прошло");
  assert(topicPassed({ topics: { computer: { best: 74 } } }, "computer") === false, "74 прошло");
});

test("конспекты: 7 лекций с блоками", () => {
  assert(LECTURES.length === LECTURES_TOTAL, `лекций: ${LECTURES.length} ≠ ${LECTURES_TOTAL}`);
  for (const lecture of LECTURES) {
    assert(lecture.id >= 0 && lecture.id < LECTURES_TOTAL, `id: ${lecture.id}`);
    assert(Array.isArray(lecture.summary) && lecture.summary.length >= 6, `блоков: ${lecture.summary.length}`);
    assert(lecture.description, "нет описания");
  }
});

test("лекция 0 завершается чтением, темами и экзаменом", () => {
  local.clear();
  seedTopics(0, 100);
  seedTheory(0);
  markLectureRead(0);
  assert(lectureState(0).complete === false, "завершилась без экзамена");
  saveExamBest(0, 75);
  const lecture = lectureState(0);
  assert(lecture.complete === true, "не завершилась при 75");
  assert(lectureState(1).unlocked === true, "следующая не открылась");
});

test("практика обязательна там, где есть задачи", () => {
  local.clear();
  const lectureId = 4;
  seedTopics(lectureId, 100);
  seedTheory(lectureId);
  markLectureRead(lectureId);
  saveExamBest(lectureId, 100);
  assert(lectureState(lectureId).complete === false, "завершилась без практики");
  const tasks = practiceForLecture(lectureId);
  markTasksSolved(tasks.map((task) => task.id));
  assert(lectureState(lectureId).complete === true, "не завершилась с практикой");
});

test("у лекции 1–2 нет практики", () => {
  assert(practiceForLecture(0).length === 0, "у лекции 1 есть задачи");
  assert(practiceForLecture(1).length === 0, "у лекции 2 есть задачи");
  assert(practiceForLecture(2).length > 0, "у лекции 3 нет задач");
});

test("лекция 7 закрыта до завершения лекции 6", () => {
  local.clear();
  assert(lectureState(6).unlocked === false, "лекция 7 открыта на чистом профиле");
  seedTopics(5, 100);
  seedTheory(5);
  markLectureRead(5);
  saveExamBest(5, 100);
  markTasksSolved(practiceForLecture(5).map((task) => task.id));
  assert(lectureState(5).complete === true, "лекция 6 не завершилась");
  assert(lectureState(6).unlocked === true, "лекция 7 не открылась после лекции 6");
});

test("лекция 7: 8 задач практики обязательны", () => {
  local.clear();
  assert(practiceForLecture(6).length === 8, `задач: ${practiceForLecture(6).length}`);
  seedTopics(6, 100);
  seedTheory(6);
  markLectureRead(6);
  saveExamBest(6, 100);
  assert(lectureState(6).complete === false, "завершилась без практики");
  markTasksSolved(practiceForLecture(6).map((task) => task.id));
  assert(lectureState(6).complete === true, "не завершилась с практикой");
});

test("лекция 7: раннее открытие по прогрессу практики (hasProgress)", () => {
  local.clear();
  assert(lectureState(6).unlocked === false, "открыта на пустом профиле");
  markTasksSolved(["l1-t1"]);
  assert(lectureState(6).unlocked === true, "не открылась после l1-t1");
  assert(lectureState(6).complete === false, "завершилась после одной задачи");
  assert(lectureState(5).complete === false, "лекция 6 завершилась без прохождения");
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

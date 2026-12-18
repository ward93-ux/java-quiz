/* Правила лекций: порог 75, завершение, разблокировка.
   Ожидания вычисляются из данных: новая лекция не требует правок теста. */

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

/* Правила блокировок проверяем с выключенным временным флагом «все лекции»;
   сам флаг — отдельным тестом ниже. */
const { readFileSync } = await import("node:fs");
const APP_VERSION = JSON.parse(readFileSync(new URL("../version.json", import.meta.url), "utf8")).version;
const { FEATURE_FLAGS } = await import(`../js/feature-flags.js?v=${APP_VERSION}`);
const { lectureStates } = await import("../js/lecture-state.js");
FEATURE_FLAGS.unlockAllLectures = false;

/* Лекция с теорией закрывается только когда все карточки done. */
const seedTheory = (lectureId) => {
  const deck = THEORY[lectureId];
  if (!deck) return;
  deck.cards.forEach((card) => {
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

const completeLecture = (lectureId) => {
  seedTopics(lectureId, 100);
  seedTheory(lectureId);
  markLectureRead(lectureId);
  saveExamBest(lectureId, 100);
  markTasksSolved(practiceForLecture(lectureId).map((task) => task.id));
};

const lastLectureId = LECTURES.length - 1;
const lectureWithPractice = LECTURES.filter(
  (lecture) => practiceForLecture(lecture.id).length > 0
).at(-1);
const lectureWithoutPractice = LECTURES.find(
  (lecture) => practiceForLecture(lecture.id).length === 0
);

test("порог темы 75", () => {
  assert(PASS_PERCENT === 75, `PASS_PERCENT: ${PASS_PERCENT}`);
  assert(topicPassed({ topics: { [TOPICS[0].id]: { best: 75 } } }, TOPICS[0].id) === true, "75 не прошло");
  assert(topicPassed({ topics: { [TOPICS[0].id]: { best: 74 } } }, TOPICS[0].id) === false, "74 прошло");
});

test("конспекты: все лекции с блоками", () => {
  LECTURES.forEach((lecture, index) => {
    assert(lecture.id === index, `id: ${lecture.id}`);
    assert(Array.isArray(lecture.summary) && lecture.summary.length >= 6, `блоков: ${lecture.summary.length}`);
    assert(lecture.description, "нет описания");
  });
});

test("первая лекция завершается чтением, темами и экзаменом", () => {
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
  const target = lectureWithPractice;
  assert(target, "нет лекции с практикой");
  seedTopics(target.id, 100);
  seedTheory(target.id);
  markLectureRead(target.id);
  saveExamBest(target.id, 100);
  assert(lectureState(target.id).complete === false, "завершилась без практики");
  const tasksOfLecture = practiceForLecture(target.id);
  markTasksSolved(tasksOfLecture.map((task) => task.id));
  assert(lectureState(target.id).complete === true, "не завершилась с практикой");
});

test("практика лекции совпадает с данными: 0 там, где задач нет", () => {
  LECTURES.forEach((lecture) => {
    const expected = PRACTICE_TASKS.filter((task) => task.lectureId === lecture.id).length;
    assert(
      practiceForLecture(lecture.id).length === expected,
      `лекция ${lecture.id}: ${practiceForLecture(lecture.id).length} ≠ ${expected}`
    );
  });
  assert(lectureWithoutPractice, "в курсе нет лекции без практики — инвариант не проверен");
  assert(practiceForLecture(lectureWithoutPractice.id).length === 0, "у лекции без практики есть задачи");
});

test("последняя лекция закрыта до завершения предыдущей", () => {
  local.clear();
  assert(lectureState(lastLectureId).unlocked === false, "последняя лекция открыта на чистом профиле");
  completeLecture(lastLectureId - 1);
  assert(lectureState(lastLectureId - 1).complete === true, "предыдущая лекция не завершилась");
  assert(lectureState(lastLectureId).unlocked === true, "последняя лекция не открылась после предыдущей");
});

test("практика лекции с задачами обязательна для завершения", () => {
  local.clear();
  const tasksOfLecture = practiceForLecture(lectureWithPractice.id);
  assert(tasksOfLecture.length > 0, "у выбранной лекции нет задач");
  seedTopics(lectureWithPractice.id, 100);
  seedTheory(lectureWithPractice.id);
  markLectureRead(lectureWithPractice.id);
  saveExamBest(lectureWithPractice.id, 100);
  assert(lectureState(lectureWithPractice.id).complete === false, "завершилась без практики");
  markTasksSolved(tasksOfLecture.slice(0, -1).map((task) => task.id));
  if (tasksOfLecture.length > 1) {
    assert(lectureState(lectureWithPractice.id).complete === false, "завершилась с неполной практикой");
  }
  markTasksSolved(tasksOfLecture.map((task) => task.id));
  assert(lectureState(lectureWithPractice.id).complete === true, "не завершилась с практикой");
});

test("раннее открытие по прогрессу практики (hasProgress)", () => {
  local.clear();
  const target = lectureWithPractice;
  assert(target.id > 0, "для проверки нужна не первая лекция");
  assert(lectureState(target.id).unlocked === false, "открыта на пустом профиле");
  const firstTask = practiceForLecture(target.id)[0];
  markTasksSolved([firstTask.id]);
  assert(lectureState(target.id).unlocked === true, "не открылась после решения задачи");
  assert(lectureState(target.id).complete === false, "завершилась после одной задачи");
  assert(lectureState(target.id - 1).complete === false, "предыдущая лекция завершилась без прохождения");
});

test("временный флаг unlockAllLectures открывает все лекции (и снимается обратно)", () => {
  local.clear();
  FEATURE_FLAGS.unlockAllLectures = true;
  let allUnlocked = false;
  let lastId = 0;
  try {
    const states = lectureStates();
    lastId = states.length ? states[states.length - 1].id : 0;
    allUnlocked = states.length > 0 && states.every((lecture) => lecture.unlocked);
  } finally {
    FEATURE_FLAGS.unlockAllLectures = false;
  }
  assert(allUnlocked, "при включённом флаге есть закрытая лекция");
  assert(lectureState(lastId).unlocked === false, "после выключения флага последняя лекция осталась открытой");
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

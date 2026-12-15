/* Контексты навигации: подписи и типы возврата. */

import { LECTURES } from "../js/lectures.js";
import { PRACTICE_TASKS } from "../js/practice.js";
import { PRACTICE_BLOCKS } from "../js/practice-blocks.js";
import { navigationContext, backDestination } from "../js/navigation.js";
import {
  canOpenPracticeTask,
  normalizePracticeFilter,
  normalizePracticeLecture,
  normalizePracticeParent,
  practiceEntryMethod,
  practiceHistoryContext,
  practiceHistoryEntry,
  practiceParentFor,
} from "../js/navigation.js";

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

const LECTURE = LECTURES[1];
const PRACTICE_UI = [...new Set(PRACTICE_TASKS.map((task) => Number(task.lecture)))];
const PRACTICE_IDS = PRACTICE_UI.map((ui) => ui - 1);
const PRACTICE_ID = PRACTICE_IDS[0];
const MISSING_UI = Math.max(...PRACTICE_UI) + 1;
const NO_PRACTICE_UI = LECTURES.map((lecture) => lecture.id + 1).find(
  (ui) => !PRACTICE_UI.includes(ui)
);
const BLOCK = PRACTICE_BLOCKS[0];

test("главная без контекста", () => {
  assert(navigationContext({ screen: "home" }) === null, "на главной есть возврат");
});

test("лекция ведёт к лекциям", () => {
  const context = navigationContext({ screen: "lecture", lectureId: 0 });
  assert(context.kind === "lecture", context.kind);
  assert(context.text.includes("Лекция 1"), context.text);
});

test("лекция: shortText для 320 — «Лекция N»", () => {
  const context = navigationContext({ screen: "lecture", lectureId: LECTURE.id });
  assert(context.shortText === `Лекция ${LECTURE.id + 1}`, context.shortText);
  assert(context.text === `Лекция ${LECTURE.id + 1} · ${LECTURE.title}`, context.text);
});

test("лекция: битый id не даёт «Лекция NaN» (AC-21)", () => {
  const context = navigationContext({ screen: "lecture", lectureId: "x" });
  assert(!context.text.includes("NaN"), context.text);
  assert(!context.shortText.includes("NaN"), context.shortText);
});

test("нелекционные контексты: shortText не задан (topbar берёт text)", () => {
  const context = navigationContext({ screen: "summary", lectureId: 1 });
  assert(context.shortText === undefined, context.shortText);
});

/* D14 / N-13: aria называет действие — возврат на главную. */
test("лекция: aria возврата — «Вернуться на главную»", () => {
  const context = navigationContext({ screen: "lecture", lectureId: LECTURE.id });
  assert(context.aria === "Вернуться на главную", context.aria);
});

/* AC-141: backDestination — только фолбэк, основной путь у конспекта. */
test("backDestination: лекция → home", () => {
  assert(backDestination({ screen: "lecture" }) === "home", "не home");
});

test("backDestination: конспект → lecture (фолбэк)", () => {
  assert(backDestination({ screen: "summary" }) === "lecture", "не lecture");
});

test("backDestination: главная и квиз → null", () => {
  assert(backDestination({ screen: "home" }) === null, "home");
  assert(backDestination({ screen: "quiz" }) === null, "quiz");
});

test("#126: теория — контекст, back и подпись на 320", () => {
  const context = navigationContext({ screen: "theory", theoryLectureId: 1 });
  assert(context.kind === "theory", context.kind);
  assert(context.text === "Теория · Лекция 2", context.text);
  assert(context.shortText === "Теория · Лекция 2", context.shortText);
  assert(context.aria === "Вернуться к лекции 2", context.aria);
  assert(backDestination({ screen: "theory" }) === "lecture", "back");
  const broken = navigationContext({ screen: "theory", theoryLectureId: "x" });
  assert(!broken.text.includes("NaN"), broken.text);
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

/* ---------- #71: контекст без лекции (волна 2, ТЗ 3.7) ---------- */

test("#71: квиз без лекции — title, kind quiz, свой aria", () => {
  const context = navigationContext({
    screen: "quiz",
    quizLecture: null,
    examLecture: null,
    title: "Все темы подряд",
    mode: "practice",
  });
  assert(context !== null, "у квиза без лекции нет контекста — шапка останется брендовой");
  assert(context.kind === "quiz", context.kind);
  assert(context.text === "Все темы подряд", context.text);
  assert(context.aria === "Выйти из квиза", context.aria);
});

test("#71: результат без лекции — «{title} · результат»", () => {
  const context = navigationContext({
    screen: "result",
    quizLecture: null,
    examLecture: null,
    title: "Все темы подряд",
    mode: "practice",
  });
  assert(context.kind === "result", context.kind);
  assert(context.text === "Все темы подряд · результат", context.text);
  assert(context.aria === "Вернуться из результата", context.aria);
});

test("#71: повторение — «Повторение» и «Повторение · результат»", () => {
  const quiz = navigationContext({
    screen: "quiz",
    quizLecture: null,
    examLecture: null,
    title: "Повторение",
    mode: "practice",
  });
  assert(quiz.text === "Повторение", quiz.text);

  const result = navigationContext({
    screen: "result",
    quizLecture: null,
    examLecture: null,
    title: "Повторение",
    mode: "practice",
  });
  assert(result.text === "Повторение · результат", result.text);
});

test("#71: fallback без title — «Все темы подряд»", () => {
  const context = navigationContext({ screen: "quiz", quizLecture: null, examLecture: null });
  assert(context.kind === "quiz", context.kind);
  assert(context.text === "Все темы подряд", context.text);
});

test("SRS повторения ведёт в разбор", () => {
  const context = navigationContext({ screen: "explanation-srs-session" });
  assert(context.kind === "explanation-srs-session", context.kind);
  assert(context.text === "Разбор · Повторение", context.text);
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

test("практический блок ведёт на главную", () => {
  const context = navigationContext({ screen: "block", practiceBlock: BLOCK.id });
  assert(context.kind === "block", context.kind);
  assert(context.text === `Практика · ${BLOCK.title}`, context.text);
  assert(context.aria === "Вернуться на главную", context.aria);
});

test("задача блока ведёт к практике, а не к лекции", () => {
  const context = navigationContext({ screen: "task", returnBlock: BLOCK.id, returnLecture: null });
  assert(context.kind === "task-block", context.kind);
  assert(context.text === `Задача · ${BLOCK.title}`, context.text);
  assert(context.aria === "Вернуться к «Первой практике»", context.aria);
});

test("хаб «Разбора» без контекста — как верхняя вкладка", () => {
  assert(navigationContext({ screen: "explanation" }) === null, "у хаба появился контекст");
});

test("раздел «Разбора» ведёт в хаб", () => {
  const terms = navigationContext({ screen: "explanation-section", explanationSection: "terms" });
  assert(terms.kind === "explanation-section", terms.kind);
  assert(terms.text === "Разбор · Термины", terms.text);
  assert(terms.aria === "Вернуться в разбор", terms.aria);

  const phrases = navigationContext({ screen: "explanation-section", explanationSection: "phrases" });
  assert(phrases.text === "Разбор · Фразы", phrases.text);

  const broken = navigationContext({ screen: "explanation-section", explanationSection: "nope" });
  assert(broken.text === "Разбор", broken.text);
});

test("сессия «Разбора» ведёт в свой раздел", () => {
  const context = navigationContext({ screen: "explanation-session", explanationSet: "set-3" });
  assert(context.kind === "explanation-session", context.kind);
  assert(context.text.includes("Термины"), context.text);
  assert(context.text.includes("Параметры и аргументы"), context.text);
  assert(context.aria === "Вернуться к терминам", context.aria);
});

test("сессия «Все термины» подписана «Все термины»", () => {
  const context = navigationContext({ screen: "explanation-session", explanationSet: "all" });
  assert(context.text === "Термины · Все термины", context.text);
});

test("сессия раздела «Код» ведёт в раздел", () => {
  const context = navigationContext({ screen: "explanation-code-session", explanationCodeSet: "code-set-2" });
  assert(context.kind === "explanation-code-session", context.kind);
  assert(context.text === "Код · Q6–Q10", context.text);
  assert(context.aria === "Вернуться к разбору кода", context.aria);
});

test("сессия «Кода» с потерянным набором не падает", () => {
  const context = navigationContext({ screen: "explanation-code-session", explanationCodeSet: null });
  assert(context.kind === "explanation-code-session", context.kind);
  assert(context.text === "Код · Сессия", context.text);
});

test("сессия «Фраз» ведёт в раздел с режимом", () => {
  const context = navigationContext({
    screen: "explanation-phrase-session",
    explanationPhraseSet: "phrase-set-2",
    explanationPhraseMode: "cards",
  });
  assert(context.kind === "explanation-phrase-session", context.kind);
  assert(context.text === "Фразы · Карточки", context.text);
  assert(context.aria.includes("Вернуться к фразам"), context.aria);
});

test("смешанная мини-сессия ведёт в хаб", () => {
  const context = navigationContext({ screen: "explanation-mixed-session" });
  assert(context.kind === "explanation-mixed-session", context.kind);
  assert(context.text === "Разбор · Смешанная тренировка", context.text);
  assert(context.aria === "Вернуться в разбор", context.aria);
});

/* ---------- #85: контекст хаба практики, история и возврат (§4) ---------- */

const deepEqual = (actual, expected, message) => {
  const left = JSON.stringify(actual);
  const right = JSON.stringify(expected);
  assert(left === right, `${message}: ${left} !== ${right}`);
};

test("AC-17/19: parent контекста лекции задаёт aria возврата", () => {
  const fromLecture = navigationContext({
    screen: "practice",
    practiceLecture: PRACTICE_ID,
    practiceParent: "lecture",
  });
  assert(fromLecture.kind === "practice-lecture", fromLecture.kind);
  assert(fromLecture.text === `Практика · Лекция ${PRACTICE_ID + 1}`, fromLecture.text);
  assert(fromLecture.aria === "Вернуться к лекции", fromLecture.aria);

  const fromHome = navigationContext({
    screen: "practice",
    practiceLecture: PRACTICE_ID,
    practiceParent: "home",
  });
  assert(fromHome.aria === "Вернуться на главную", fromHome.aria);

  /* неизвестный parent — прежнее поведение «к лекции» */
  const legacy = navigationContext({ screen: "practice", practiceLecture: PRACTICE_ID });
  assert(legacy.aria === "Вернуться к лекции", legacy.aria);
});

test("AC-17: родитель входа — лекция, CTA главной — главная", () => {
  assert(practiceParentFor({ source: "lecture" }) === "lecture", "лекция");
  assert(practiceParentFor({ source: "home" }) === "home", "главная");
  assert(practiceParentFor({ source: "practice" }) === "home", "фолбэк дока");
  assert(practiceParentFor({ source: "lecture", explicit: "home" }) === "home", "явный аргумент");
  assert(
    practiceParentFor({ source: "practice", previous: "lecture" }) === "lecture",
    "повторный вход сохраняет родителя"
  );
});

test("AC-31: запись history.state хаба хранит lecture/filter/parent", () => {
  deepEqual(
    practiceHistoryEntry({
      practiceLecture: PRACTICE_ID,
      practiceFilter: "review",
      practiceParent: "lecture",
    }),
    { screen: "practice", lecture: PRACTICE_ID, filter: "review", parent: "lecture" },
    "entry"
  );
  deepEqual(
    practiceHistoryEntry({ practiceLecture: null, practiceFilter: "all" }),
    { screen: "practice", lecture: null, filter: "all", parent: null },
    "общий хаб"
  );
});

test("фильтр в истории: неизвестное значение нормализуется в all", () => {
  assert(normalizePracticeFilter("unresolved") === "unresolved", "unresolved");
  assert(normalizePracticeFilter("review") === "review", "review");
  assert(normalizePracticeFilter("bogus") === "all", "bogus → all");
  assert(normalizePracticeFilter(undefined) === "all", "undefined → all");
  assert(normalizePracticeParent("home") === "home", "home");
  assert(normalizePracticeParent("elsewhere") === null, "чужой parent → null");
});

test("AC-21/B22: контекст валиден только для лекции с задачами", () => {
  PRACTICE_IDS.forEach((id) => {
    assert(normalizePracticeLecture(id) === id, `лекция ${id + 1} с задачами`);
  });
  assert(normalizePracticeLecture(MISSING_UI - 1) === null, "номер вне практики → общий хаб");
  if (NO_PRACTICE_UI !== undefined) {
    assert(normalizePracticeLecture(NO_PRACTICE_UI - 1) === null, "лекция без задач");
  }
  assert(normalizePracticeLecture("nope") === null, "мусор");
  assert(normalizePracticeLecture(null) === null, "null — общий хаб");
});

test("popstate/reload: контекст нормализуется, changed = нужен replaceState", () => {
  const valid = practiceHistoryContext({
    screen: "practice",
    lecture: PRACTICE_ID,
    filter: "review",
    parent: "lecture",
  });
  deepEqual(
    valid,
    { screen: "practice", lecture: PRACTICE_ID, filter: "review", parent: "lecture", changed: false },
    "валидная запись"
  );

  const broken = practiceHistoryContext({
    screen: "practice",
    lecture: NO_PRACTICE_UI !== undefined ? NO_PRACTICE_UI - 1 : MISSING_UI - 1,
    filter: "unknown",
    parent: "nope",
  });
  deepEqual(
    broken,
    { screen: "practice", lecture: null, filter: "all", parent: null, changed: true },
    "мусор → общий хаб"
  );
  assert(
    practiceHistoryContext({ screen: "lecture" }).changed === true,
    "чужая запись требует замены"
  );
});

test("AC-22/30: повторный вход — replaceState, двойной тап по задаче — один", () => {
  assert(practiceEntryMethod("home") === "pushState", "первый вход — pushState");
  assert(practiceEntryMethod("lecture") === "pushState", "вход с лекции — pushState");
  assert(practiceEntryMethod("practice") === "replaceState", "повторный вход — replaceState");

  assert(canOpenPracticeTask({ screen: "practice" }, "l0-t7") === true, "первый тап");
  assert(canOpenPracticeTask({ screen: "task" }, "l0-t7") === false, "второй тап");
  assert(canOpenPracticeTask({ screen: "practice" }, "") === false, "пустой id");
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

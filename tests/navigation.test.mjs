/* Контексты навигации: подписи и типы возврата. */

import { navigationContext, backDestination } from "../js/navigation.js";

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

/* D14 / N-13: aria называет действие — возврат на главную. */
test("лекция: aria возврата — «Вернуться на главную»", () => {
  const context = navigationContext({ screen: "lecture", lectureId: 2 });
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
  const context = navigationContext({ screen: "block", practiceBlock: "first-practice" });
  assert(context.kind === "block", context.kind);
  assert(context.text === "Практика · Первая практика", context.text);
  assert(context.aria === "Вернуться на главную", context.aria);
});

test("задача блока ведёт к практике, а не к лекции", () => {
  const context = navigationContext({ screen: "task", returnBlock: "first-practice", returnLecture: null });
  assert(context.kind === "task-block", context.kind);
  assert(context.text === "Задача · Первая практика", context.text);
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

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

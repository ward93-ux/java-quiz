/* Логика квиза с фиктивным окружением: guard'ы finishQuiz/nextQuestion,
   пауза таймера под модалкой, BackButton на результате, лекция черновика
   (ТЗ волны 2, §8.3 п.4; AC-83…AC-87). Стабы ставятся ДО динамического
   импорта quiz-flow.js: js/ui.js читает #modal-root/#toast-root при импорте. */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/* Версия модулей берётся из version.json (см. #131). */
const APP_VERSION = JSON.parse(readFileSync(new URL("../version.json", import.meta.url), "utf8")).version;

let passed = 0;
let failed = 0;

const test = async (name, fn) => {
  try {
    await fn();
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

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* ---------- Стабы окружения ---------- */

const node = () => ({
  children: [],
  innerHTML: "",
  dataset: {},
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener() {},
  removeEventListener() {},
  focus() {},
  classList: { add() {}, remove() {} },
});

const modalRoot = node();
const toastRoot = node();
const timerNode = { textContent: "" };

const store = new Map();
global.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
  clear: () => store.clear(),
};

global.document = {
  getElementById: (id) => (id === "modal-root" ? modalRoot : id === "toast-root" ? toastRoot : node()),
  querySelector: (selector) => (selector === "[data-timer]" ? timerNode : null),
  querySelectorAll: () => [],
  addEventListener() {},
  removeEventListener() {},
  /* storage.js дёргает document.dispatchEvent в notifyChange() */
  dispatchEvent() {},
  activeElement: null,
  body: { classList: { add() {}, remove() {} } },
  documentElement: { style: { setProperty() {} }, dataset: {} },
};

global.window = {
  setInterval: () => 1,
  clearInterval() {},
  clearTimeout() {},
  setTimeout: () => 1,
  scrollTo() {},
  matchMedia: () => ({ matches: false }),
};

global.history = {
  state: { screen: "quiz" },
  pushState() {},
  replaceState() {},
  back() {
    this.calls = (this.calls || 0) + 1;
  },
};

const { createQuizFlow } = await import(`../js/screens/quiz-flow.js?v=${APP_VERSION}`);

/* ---------- Фикстуры ---------- */

const LETTERS = ["A", "B", "C", "D"];

const runtimeQuestion = (index) => ({
  q: `Вопрос ${index + 1}`,
  code: "",
  explain: `Пояснение ${index + 1}`,
  src: { topicId: "computer", index },
  options: LETTERS.map((letter, position) => ({
    text: `${letter} вариант`,
    ok: position === 0,
    srcIndex: position,
    wrong: position === 0 ? null : `Вариант ${letter} не подошёл`,
  })),
});

const examState = (overrides = {}) => ({
  screen: "quiz",
  mode: "exam",
  topicId: "exam",
  title: "Экзамен · Лекция 1",
  queue: [runtimeQuestion(0), runtimeQuestion(1), runtimeQuestion(2)],
  index: 2,
  /* 1 верный из 3: второй и третий ответили неверным вариантом */
  answers: [{ selected: 0 }, { selected: 1 }, { selected: 1 }],
  selected: null,
  checked: false,
  examLecture: 0,
  examStartedAt: Date.now() - 60000,
  examDeadline: Date.now() + 60000,
  examElapsed: null,
  ...overrides,
});

const makeFlow = (stateOverrides = {}) => {
  const state = examState(stateOverrides);
  const calls = { render: 0, renderQuiz: 0, announce: 0, goHome: 0 };
  const flow = createQuizFlow({
    state,
    render: () => {
      calls.render += 1;
    },
    renderQuiz: () => {
      calls.renderQuiz += 1;
    },
    announce: () => {
      calls.announce += 1;
    },
    goHome: () => {
      calls.goHome += 1;
    },
    buildQueue: () => [],
    buildReviewQueue: () => [],
    EXAM_SIZE: 20,
    EXAM_MINUTES: 20,
  });
  return { state, flow, calls };
};

const reset = () => {
  store.clear();
  modalRoot.children = [];
  timerNode.textContent = "";
  history.calls = 0;
  history.state = { screen: "quiz" };
};

const progressKey = "java-quiz.v1";
const srsKey = "java-quiz.srs.v1";
const examsKey = "java-quiz.exams.v1";

/* ---------- AC-83: двойной finishQuiz — одна запись ---------- */

await test("AC-83: двойной finishQuiz даёт одну запись и один render", async () => {
  reset();
  const { state, flow, calls } = makeFlow();

  flow.finishQuiz();

  assert(state.screen === "result", `экран: ${state.screen}`);
  assert(calls.render === 1, `render: ${calls.render}`);
  const progress = JSON.parse(store.get(progressKey));
  assert(progress.attempts === 3, `attempts: ${progress.attempts}`);
  assert(progress.correct === 1, `correct: ${progress.correct}`);
  const srs = JSON.parse(store.get(srsKey));
  assert(Object.keys(srs).length === 3, `srs: ${Object.keys(srs).length}`);
  const exams = store.get(examsKey);
  assert(exams === '{"0":33}', `exams.v1: ${exams}`);

  flow.finishQuiz();

  assert(calls.render === 1, `повторный finishQuiz вызвал render: ${calls.render}`);
  const progressAfter = JSON.parse(store.get(progressKey));
  assert(progressAfter.attempts === 3, `attempts после повтора: ${progressAfter.attempts}`);
  assert(progressAfter.correct === 1, `correct после повтора: ${progressAfter.correct}`);
  assert(Object.keys(JSON.parse(store.get(srsKey))).length === 3, "srs вырос после повтора");
  assert(store.get(examsKey) === exams, "exams.v1 изменился после повтора");
  assert(state.screen === "result", "экран уехал с результата");
});

/* ---------- AC-84: запоздалые вызовы на результате ---------- */

await test("AC-84: nextQuestion/examTick/finishQuiz на результате — no-op", async () => {
  reset();
  const { state, flow, calls } = makeFlow();
  flow.finishQuiz();
  const renderAfterResult = calls.render;

  state.screen = "result";
  const indexBefore = state.index;

  flow.nextQuestion();
  assert(state.index === indexBefore, `индекс вырос: ${state.index}`);
  assert(calls.renderQuiz === 0, `renderQuiz вызван: ${calls.renderQuiz}`);

  flow.examTick();
  assert(state.screen === "result", "examTick вернул квиз");
  assert(state.index === indexBefore, "examTick сдвинул индекс");

  flow.finishQuiz();
  assert(state.screen === "result", "повторный finishQuiz сменил экран");
  assert(calls.render === renderAfterResult, `render после результата: ${calls.render}`);
});

/* ---------- AC-85: пауза таймера под модалкой ---------- */

await test("AC-85: под модалкой таймер стоит, после закрытия дедлайн сдвинут (остаток ±1 с)", async () => {
  reset();
  const deadlineStart = Date.now() + 19 * 60 * 1000 + 58000;
  const { state, flow, calls } = makeFlow({ examDeadline: deadlineStart });
  timerNode.textContent = "19:58";

  const remainingBefore = state.examDeadline - Date.now();
  modalRoot.children = [{}];

  const pauseStartedAt = Date.now();
  for (let tick = 0; tick < 5; tick += 1) {
    flow.examTick();
    await sleep(60);
  }
  const pauseDuration = Date.now() - pauseStartedAt;

  assert(state.examDeadline === deadlineStart, "дедлайн сдвинулся под модалкой");
  assert(timerNode.textContent === "19:58", `[data-timer] изменился: ${timerNode.textContent}`);
  assert(state.screen === "quiz", `экзамен завершился под модалкой: ${state.screen}`);
  assert(calls.render === 0, "под модалкой был render");
  assert(calls.renderQuiz === 0, "под модалкой был renderQuiz");
  const progressRaw = store.get(progressKey);
  const attemptsWhilePaused = progressRaw ? JSON.parse(progressRaw).attempts : 0;
  assert(attemptsWhilePaused === 0, `attempts выросли под модалкой: ${attemptsWhilePaused}`);

  modalRoot.children = [];
  flow.examTick();

  const shift = state.examDeadline - deadlineStart;
  assert(
    shift >= pauseDuration - 150 && shift <= pauseDuration + 150,
    `сдвиг дедлайна ${shift} мс при паузе ${pauseDuration} мс`
  );
  const remainingAfter = state.examDeadline - Date.now();
  assert(
    Math.abs(remainingAfter - remainingBefore) <= 1000,
    `остаток изменился: ${Math.round(remainingBefore / 1000)} → ${Math.round(remainingAfter / 1000)} c`
  );
  assert(["19:57", "19:58"].includes(timerNode.textContent), `таймер после паузы: ${timerNode.textContent}`);
  assert(state.screen === "quiz", "экзамен завершился сразу после паузы");
  assert(calls.render === 0, "после паузы был render без завершения");
});

await test("AC-85: истёкшее время при открытой модалке не завершает экзамен", async () => {
  reset();
  const { state, flow, calls } = makeFlow({ examDeadline: Date.now() - 1000 });
  modalRoot.children = [{}];

  flow.examTick();
  flow.examTick();

  assert(state.screen === "quiz", `экзамен завершился под модалкой: ${state.screen}`);
  assert(calls.render === 0, "под модалкой был render");
  assert(!store.has(examsKey), "saveExamBest вызван под модалкой");
});

await test("AC-85: «Выйти» — результата нет, saveExamBest не вызван", async () => {
  reset();
  const { state, flow } = makeFlow();
  modalRoot.children = [];

  flow.exitToHome();

  assert(state.screen !== "result", `экран: ${state.screen}`);
  assert(!store.has(examsKey), "saveExamBest вызван при выходе");
  assert(history.calls === 1, `history.back: ${history.calls}`);
});

/* ---------- AC-86: BackButton на результате = «←» ---------- */

await test("AC-86: handleTelegramBack на результате идёт через requestExit", async () => {
  reset();
  const { state, flow, calls } = makeFlow();
  flow.finishQuiz();
  assert(state.screen === "result", "подготовка: нет результата");

  history.calls = 0;
  flow.handleTelegramBack();

  assert(history.calls === 1, `history.back: ${history.calls}`);
  assert(calls.goHome === 0, "goHome вызван вместо возврата к родителю");
  assert(state.screen === "result", "экран результата перерисован/сброшен");
});

/* ---------- AC-87: лекция восстанавливается из черновика ---------- */

const draft = (topicId, title) => ({
  topicId,
  title,
  queue: [runtimeQuestion(0), runtimeQuestion(1), runtimeQuestion(2)],
  index: 0,
  answers: [null, null, null],
  selected: null,
});

await test("AC-87: resumeDraft выводит лекцию из draft.topicId", async () => {
  reset();
  const { state, flow } = makeFlow();

  flow.resumeDraft(draft("computer", "Как работает компьютер"));
  assert(state.quizLecture === 0, `quizLecture: ${state.quizLecture}`);
  assert(state.screen === "quiz", state.screen);

  flow.resumeDraft(draft("all", "Все темы подряд"));
  assert(state.quizLecture === null, `quizLecture для all: ${state.quizLecture}`);

  flow.resumeDraft(draft("review", "Повторение"));
  assert(state.quizLecture === null, `quizLecture для review: ${state.quizLecture}`);
});

await test("AC-87: черновик с ответом показывает разбор (A9, R13)", async () => {
  reset();
  const { state, flow } = makeFlow();
  const saved = draft("all", "Все темы подряд");
  saved.answers = [{ ok: false, selected: 1, correct: 0 }, null, null];

  flow.resumeDraft(saved);
  assert(state.checked === true, "разбор не показан");
  assert(state.selected === 1, `selected: ${state.selected}`);
});

/* ---------- AC-37 / B-1: выбор на истечении времени ---------- */

test("AC-37/B-1: выбранный, но не подтверждённый ответ учитывается при завершении", async () => {
  reset();
  /* правильный вариант — индекс 0; на последнем вопросе выбран он, «Далее» не нажат */
  const { state, flow } = makeFlow({
    index: 2,
    selected: 0,
    answers: [{ selected: 1 }, { selected: 1 }, null],
  });

  flow.finishQuiz(true);

  assert(state.screen === "result", `экран: ${state.screen}`);
  assert(state.answers[2].selected === 0, "выбор не зафиксирован в answers");
  assert(state.answers[2].ok === true, "выбор не учтён как верный");
  const progress = JSON.parse(store.get(progressKey));
  assert(progress.correct === 1, `correct: ${progress.correct}`);
  assert(store.has(progressKey), "прогресс не записан");
});

/* ---------- AC-59: повтор ошибок экзамена ---------- */

test("AC-59: повтор ошибок экзамена — новый практический квиз по всем темам", async () => {
  reset();
  const { state, flow } = makeFlow({
    quizLecture: 0,
    answers: [{ selected: 1 }, { selected: 1 }, { selected: 1 }],
  });

  flow.retryMistakes();

  assert(state.screen === "quiz", state.screen);
  assert(state.mode === "practice", state.mode);
  assert(state.topicId === "all", state.topicId);
  assert(state.quizLecture === null, `quizLecture: ${state.quizLecture}`);
  assert(state.title.endsWith("· работа над ошибками"), state.title);
});

/* ---------- Пауза не ломает обычное завершение ---------- */

await test("пауза → закрытие → finishQuiz снова пишет одну попытку", async () => {
  reset();
  const { state, flow } = makeFlow({ examDeadline: Date.now() + 600000 });
  modalRoot.children = [{}];
  flow.examTick();
  await sleep(80);
  modalRoot.children = [];
  flow.examTick();

  flow.finishQuiz();
  assert(state.screen === "result", state.screen);
  assert(JSON.parse(store.get(progressKey)).attempts === 3, "attempts");

  flow.finishQuiz();
  assert(JSON.parse(store.get(progressKey)).attempts === 3, "повторная запись попыток");
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

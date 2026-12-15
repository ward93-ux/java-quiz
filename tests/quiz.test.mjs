/* Модель экрана вопроса: сегменты, состояния вариантов, бейджи, разбор,
   hint и кнопки панели, exam-note (ТЗ волны 2, §8.3 п.1; AC-09…AC-12, AC-19,
   AC-20, AC-23, AC-35, AC-36). Модель чистая: DOM не нужен, localStorage
   стабим до импорта — модель не должна его читать. */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/* Версия модулей берётся из version.json (см. #131). */
const APP_VERSION = JSON.parse(readFileSync(new URL("../version.json", import.meta.url), "utf8")).version;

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

const store = new Map();
let storageReads = 0;
globalThis.localStorage = {
  getItem: (key) => {
    storageReads += 1;
    return store.has(key) ? store.get(key) : null;
  },
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
  clear: () => store.clear(),
};

const { buildQuizModel } = await import(`../js/screens/quiz.js?v=${APP_VERSION}`);

const question = (text, options, correct, wrong) => ({
  q: text,
  code: "",
  explain: `Пояснение: ${text}`,
  src: { topicId: "computer", index: 0 },
  options: options.map((option, index) => ({
    text: option,
    ok: index === correct,
    srcIndex: index,
    wrong: wrong ? wrong[index] : null,
  })),
});

const OPTIONS = ["Оперативная память RAM", "Регистры процессора", "Жёсткий диск и SSD", "Кэш процессора"];
const WRONG = [
  "RAM теряет данные при выключении, поэтому не постоянная.",
  "Регистры — сверхбыстрая память процессора, а не постоянная.",
  null,
  "Кэш — промежуточный буфер, он тоже не постоянный.",
];

const buildQueue = (total = 9) => {
  const queue = [];
  for (let index = 0; index < total; index += 1) {
    queue.push(question(`Вопрос ${index + 1}`, OPTIONS, 2, WRONG));
  }
  return queue;
};

const baseState = (overrides = {}) => ({
  screen: "quiz",
  mode: "practice",
  title: "Как работает компьютер",
  queue: buildQueue(),
  index: 0,
  answers: [],
  selected: null,
  checked: false,
  examDeadline: null,
  ...overrides,
});

/* ---------- Сегменты (AC-09, AC-10, 4.4) ---------- */

test("сегменты: 9 вопросов → 9 сегментов, первый is-now", () => {
  const model = buildQuizModel(baseState());
  assert(model.segments.length === 9, `сегментов: ${model.segments.length}`);
  assert(model.segments[0] === "now", `первый: ${model.segments[0]}`);
  assert(model.segments.slice(1).every((kind) => kind === "future"), "будущие сегменты не future");
  assert(model.progressLabel === "Вопрос 1 из 9", model.progressLabel);
});

test("сегменты: индекс 2 → 2 done + now", () => {
  const model = buildQuizModel(baseState({ index: 2 }));
  assert(model.segments[0] === "done" && model.segments[1] === "done", "первые два не done");
  assert(model.segments[2] === "now", `третий: ${model.segments[2]}`);
  assert(model.progressLabel === "Вопрос 3 из 9", model.progressLabel);
});

test("сегменты: экзамен 20 → 20 сегментов, индекс 0 без done", () => {
  const model = buildQuizModel(
    baseState({ mode: "exam", queue: buildQueue(20), examDeadline: Date.now() + 20 * 60 * 1000 })
  );
  assert(model.segments.length === 20, `сегментов: ${model.segments.length}`);
  assert(!model.segments.includes("done"), "на первом вопросе есть is-done");
  assert(model.progressLabel === "Вопрос 1 из 20", model.progressLabel);
});

/* ---------- Состояния вариантов (3.2, AC-14, AC-17…AC-19) ---------- */

test("default: 4 варианта, ни одного состояния", () => {
  const model = buildQuizModel(baseState());
  assert(model.options.length === 4, `вариантов: ${model.options.length}`);
  assert(model.options.every((option) => option.variant === "default"), "есть состояние без выбора");
  assert(model.options.every((option) => option.badge === null), "есть бейдж без проверки");
  assert(model.options.every((option) => option.disabled === false), "варианты disabled до проверки");
  assert(model.options.map((option) => option.letter).join("") === "ABCD", "ключи не A–D");
});

test("selected: ровно один выбранный, до проверки", () => {
  const model = buildQuizModel(baseState({ selected: 1 }));
  const selected = model.options.filter((option) => option.variant === "selected");
  assert(selected.length === 1, `выбранных: ${selected.length}`);
  assert(selected[0].index === 1, `выбран ${selected[0].index}`);
  assert(model.options.every((option) => !option.disabled), "выбор до проверки заперт");
});

test("correct: верный ответ → выбранный is-correct, остальные is-dimmed", () => {
  const model = buildQuizModel(
    baseState({ selected: 2, checked: true, answers: [{ ok: true, selected: 2, correct: 2 }] })
  );
  assert(model.options[2].variant === "correct", model.options[2].variant);
  assert(
    model.options.filter((option) => option.variant === "dimmed").length === 3,
    "не все невыбранные приглушены"
  );
  assert(model.options.every((option) => option.disabled), "после проверки варианты не disabled");
});

test("wrong: выбранный неверный is-wrong, верный is-correct, остальные is-dimmed", () => {
  const model = buildQuizModel(
    baseState({ selected: 1, checked: true, answers: [{ ok: false, selected: 1, correct: 2 }] })
  );
  assert(model.options[1].variant === "wrong", model.options[1].variant);
  assert(model.options[2].variant === "correct", model.options[2].variant);
  assert(
    model.options.filter((option) => option.variant === "dimmed").length === 2,
    "приглушённых не два"
  );
});

test("экзамен: состояния ответа не показываются до конца (3.5, AC-34)", () => {
  const model = buildQuizModel(
    baseState({
      mode: "exam",
      selected: 1,
      checked: false,
      answers: [],
      examDeadline: Date.now() + 20 * 60 * 1000,
    })
  );
  assert(model.options[1].variant === "selected", model.options[1].variant);
  assert(
    model.options.every((option) => option.variant === "selected" || option.variant === "default"),
    "в экзамене появились correct/wrong/dimmed"
  );
  assert(model.options.every((option) => !option.disabled), "в экзамене варианты заперты");
  assert(model.feedback === null, "в экзамене есть фидбэк");
});

/* ---------- Бейджи (3.2 правило 1, AC-20) ---------- */

test("бейджи: верный ответ → один «верный», «твоего выбора» нет", () => {
  const model = buildQuizModel(
    baseState({ selected: 2, checked: true, answers: [{ ok: true, selected: 2, correct: 2 }] })
  );
  const badges = model.options.filter((option) => option.badge);
  assert(badges.length === 1, `бейджей: ${badges.length}`);
  assert(badges[0].badge === "верный", badges[0].badge);
  assert(!model.options.some((option) => option.badge === "твой выбор"), "лишний «твой выбор»");
});

test("бейджи: неверный ответ → «твой выбор» на выбранном и «верный» на правильном", () => {
  const model = buildQuizModel(
    baseState({ selected: 0, checked: true, answers: [{ ok: false, selected: 0, correct: 2 }] })
  );
  assert(model.options[0].badge === "твой выбор", model.options[0].badge);
  assert(model.options[2].badge === "верный", model.options[2].badge);
  assert(
    model.options.filter((option) => option.badge).length === 2,
    "бейджей не два — у приглушённых быть не должно"
  );
});

/* ---------- Разбор (3.3, AC-23) ---------- */

test("разбор: верный ответ — цитата и пояснение, без «почему»", () => {
  const model = buildQuizModel(
    baseState({ selected: 2, checked: true, answers: [{ ok: true, selected: 2, correct: 2 }] })
  );
  assert(model.feedback !== null, "разбора нет");
  assert(model.feedback.ok === true, "статус не ok");
  assert(model.feedback.glyph === "✓" && model.feedback.status === "Верно", "статус не «✓ Верно»");
  assert(model.feedback.quote === OPTIONS[2], `цитата: ${model.feedback.quote}`);
  assert(model.feedback.explain.length > 0, "нет пояснения");
  assert(model.feedback.wrong === null, "есть блок «почему» при верном ответе");
});

test("разбор: неверный ответ — статус, цитата верного и текст wrong выбранного", () => {
  const model = buildQuizModel(
    baseState({ selected: 0, checked: true, answers: [{ ok: false, selected: 0, correct: 2 }] })
  );
  assert(model.feedback.glyph === "✕" && model.feedback.status === "Неверно", "статус не «✕ Неверно»");
  assert(model.feedback.quote === OPTIONS[2], `цитата: ${model.feedback.quote}`);
  assert(model.feedback.wrong === WRONG[0], `wrong: ${model.feedback.wrong}`);
});

test("разбор: без проверки — null", () => {
  assert(buildQuizModel(baseState({ selected: 2 })).feedback === null, "разбор до «Проверить»");
});

/* ---------- Панель: таблица 3.4 (AC-16, AC-27, AC-36) ---------- */

test("панель: практика без выбора — hint и disabled «Проверить»", () => {
  const bar = buildQuizModel(baseState()).bar;
  assert(bar.hint === "выбери вариант", bar.hint);
  assert(bar.action === "check", bar.action);
  assert(bar.label === "Проверить", bar.label);
  assert(bar.disabled === true, "кнопка активна без выбора");
});

test("панель: практика с выбором — без hint, активная «Проверить»", () => {
  const bar = buildQuizModel(baseState({ selected: 3 })).bar;
  assert(bar.hint === null, bar.hint);
  assert(bar.action === "check", bar.action);
  assert(bar.label === "Проверить", bar.label);
  assert(bar.disabled === false, "кнопка заперта при выборе");
});

test("панель: практика проверена — «Дальше →», на последнем — «Показать результат»", () => {
  const middle = buildQuizModel(
    baseState({ index: 1, selected: 2, checked: true, answers: [{ ok: true, selected: 2, correct: 2 }] })
  ).bar;
  assert(middle.action === "next", middle.action);
  assert(middle.label === "Дальше →", middle.label);
  assert(middle.hint === null, middle.hint);

  const last = buildQuizModel(
    baseState({ index: 8, selected: 2, checked: true, answers: [{ ok: true, selected: 2, correct: 2 }] })
  ).bar;
  assert(last.label === "Показать результат", last.label);
  assert(last.action === "next", last.action);
});

test("панель: экзамен без выбора — hint и disabled «Далее →»", () => {
  const bar = buildQuizModel(
    baseState({ mode: "exam", queue: buildQueue(20), examDeadline: Date.now() + 20 * 60 * 1000 })
  ).bar;
  assert(bar.hint === "выбери вариант", bar.hint);
  assert(bar.action === "next", bar.action);
  assert(bar.label === "Далее →", bar.label);
  assert(bar.disabled === true, "в экзамене кнопка активна без выбора");
});

test("панель: экзамен с выбором — «Далее →», на последнем — «Завершить экзамен →»", () => {
  const middle = buildQuizModel(
    baseState({
      mode: "exam",
      queue: buildQueue(20),
      index: 2,
      selected: 1,
      examDeadline: Date.now() + 20 * 60 * 1000,
    })
  ).bar;
  assert(middle.hint === null, middle.hint);
  assert(middle.label === "Далее →", middle.label);
  assert(middle.disabled === false, "кнопка заперта при выборе");

  const last = buildQuizModel(
    baseState({
      mode: "exam",
      queue: buildQueue(20),
      index: 19,
      selected: 1,
      examDeadline: Date.now() + 20 * 60 * 1000,
    })
  ).bar;
  assert(last.label === "Завершить экзамен →", last.label);
});

/* ---------- Голова, exam-note, заголовок ---------- */

test("голова: тема и «N / M» в практике, «Экзамен» и таймер в экзамене (AC-08, AC-33)", () => {
  const practice = buildQuizModel(baseState({ index: 4 }));
  assert(practice.head.topic === "Как работает компьютер", practice.head.topic);
  assert(practice.head.count === "5 / 9", practice.head.count);
  assert(practice.head.timer === null, "в практике есть таймер");

  const exam = buildQuizModel(
    baseState({ mode: "exam", queue: buildQueue(20), index: 2, examDeadline: Date.now() + 1182000 })
  );
  assert(exam.head.topic === "Экзамен", exam.head.topic);
  assert(exam.head.count === null, "в экзамене есть счётчик вместо таймера");
  assert(/^\d{2}:\d{2}$/.test(exam.head.timer), exam.head.timer);
  assert(exam.head.timer === "19:42", `остаток: ${exam.head.timer}`);
});

test("exam-note только в экзамене (AC-35); «Вопрос N из M» — в обоих режимах", () => {
  const practice = buildQuizModel(baseState({ index: 3 }));
  assert(practice.examNote === false, "в практике есть exam-note");
  assert(practice.progressLabel === "Вопрос 4 из 9", practice.progressLabel);

  const exam = buildQuizModel(
    baseState({ mode: "exam", queue: buildQueue(20), index: 2, examDeadline: Date.now() + 600000 })
  );
  assert(exam.examNote === true, "в экзамене нет exam-note");
  assert(exam.progressLabel === "Вопрос 3 из 20", exam.progressLabel);
});

test("заголовок вопроса: текст и код из очереди", () => {
  const queue = buildQueue();
  queue[0].code = "int a = 1;";
  const model = buildQuizModel(baseState({ queue }));
  assert(model.question.text === "Вопрос 1", model.question.text);
  assert(model.question.code === "int a = 1;", model.question.code);
});

/* ---------- Модель не читает хранилище ---------- */

test("buildQuizModel не обращается к localStorage", () => {
  storageReads = 0;
  buildQuizModel(baseState({ mode: "exam", queue: buildQueue(20), examDeadline: Date.now() + 600000 }));
  assert(storageReads === 0, `обращений к localStorage: ${storageReads}`);
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

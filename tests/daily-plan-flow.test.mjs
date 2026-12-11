/* #47: состояния карточки — 3 plan + 3 fallback + O1/O2 + T1–T4,
   точные тексты §3.5, need=total, отсутствие «Добрать»/threshold.
   Запуск: node tests/daily-plan-flow.test.mjs */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { buildPlan, markItemDone } from "../js/daily-plan.js";
import { planState } from "../js/daily-plan-state.js";
import { repeatSheetModel } from "../js/repeat-choice.js";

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

/* Интеграционная часть ниже рендерит главную: нужен localStorage и событие. */
const local = new Map();
globalThis.localStorage = {
  getItem: (key) => (local.has(key) ? local.get(key) : null),
  setItem: (key, value) => local.set(key, String(value)),
  removeItem: (key) => local.delete(key),
  clear: () => local.clear(),
  get length() {
    return local.size;
  },
  key: (index) => [...local.keys()][index] ?? null,
};
globalThis.document = { dispatchEvent: () => {}, getElementById: () => null };

const DAY = "2026-12-10";

const content = (size = 5) => ({
  terms: Array.from({ length: size }, (_, index) => ({ id: `term-${index}`, title: `Термин ${index}` })),
  topics: [],
  exercises: [],
});

const makePlan = (size = 5, day = DAY) =>
  buildPlan({
    day,
    now: 1765390000000,
    termsDue: Array.from({ length: size }, (_, index) => ({ bucket: "terms", id: `term-${index}`, due: index })),
    quizDue: [],
    topics: {},
    lectures: [],
    currentLectureId: null,
    codeOk: {},
    explanationUnlocked: false,
    content: content(size),
  });

const markMany = (plan, count) => {
  let next = plan;
  for (let index = 0; index < count; index += 1) {
    next = markItemDone(next, plan.items[index].type, plan.items[index].ref, 100 + index);
  }
  return next;
};

const seriesWith = (current, extra = {}) => ({
  v: 1,
  countedDays: current,
  days:
    current > 0
      ? Object.fromEntries(
          Array.from({ length: current }, (_, index) => [
            `2026-12-${String(9 - index).padStart(2, "0")}`,
            { status: "done", done: 5, total: 5, at: 1 },
          ])
        )
      : {},
  updatedAt: 1,
  ...extra,
});

/* ---------- P1–P3 ---------- */

test("P1 plan-idle: «0 из 5», «Начать 5 минут», состав, серия", () => {
  const card = planState({ plan: makePlan(), series: seriesWith(4), today: DAY, dueTerms: 0, dueQuestions: 0 });
  assert(card.mode === "plan", card.mode);
  assert(card.state === "plan-idle", card.state);
  assert(card.count === "0 из 5", card.count);
  assert(card.primary.label === "Начать 5 минут", card.primary.label);
  assert(card.primary.action === "plan-start", card.primary.action);
  assert(card.composition === "5 повторений", card.composition);
  assert(card.seriesText === "серия 4 дня", card.seriesText);
  assert(card.remaining === "осталось 5 пунктов", card.remaining);
  assert(card.meter.value === 0, "полоса не 0");
  assert(card.need === 5, "need != total");
  assert(card.note === null, "лишняя приписка при живой серии");
});

test("C10/C11: короткий план — «Начать 2 минуты» / «Начать 1 минуту»", () => {
  const two = planState({ plan: makePlan(2), series: seriesWith(0), today: DAY });
  assert(two.count === "0 из 2", two.count);
  assert(two.primary.label === "Начать 2 минуты", two.primary.label);
  const one = planState({ plan: makePlan(1), series: seriesWith(0), today: DAY });
  assert(one.primary.label === "Начать 1 минуту", one.primary.label);
});

test("P2 plan-active: «2 из 5», «Продолжить», «Осталось 3», не выполнен", () => {
  const plan = markMany(makePlan(), 2);
  const card = planState({ plan, series: seriesWith(1), today: DAY });
  assert(card.state === "plan-active", card.state);
  assert(card.count === "2 из 5", card.count);
  assert(card.primary.label === "Продолжить", card.primary.label);
  assert(card.remaining === "осталось 3 пункта", card.remaining);
  assert(card.banner === null, "баннер выполненного на 2/5");
  assert(card.percent === 40, `percent=${card.percent}`);
});

test("AC-02/AC-43: 3/5 и 4/5 не выполнены; серии нет; «Добрать» нет", () => {
  [3, 4].forEach((count) => {
    const plan = markMany(makePlan(), count);
    const card = planState({ plan, series: seriesWith(2), today: DAY });
    assert(card.state === "plan-active", `state на ${count}/5 = ${card.state}`);
    assert(card.banner === null, `${count}/5 назван выполненным`);
    assert(!card.primary.label.includes("Добрать"), "CTA «Добрать»");
    assert(!("threshold" in card), "состояние threshold осталось");
    assert(card.need === 5, "need != 5");
  });
  const card = planState({ plan: markMany(makePlan(), 4), series: seriesWith(2), today: DAY });
  assert(card.remaining === "осталось 1 пункт", card.remaining);
});

test("P3 plan-complete: «5 из 5», баннер «✓ План выполнен · серия 4», CTA в повторение", () => {
  const plan = markMany(makePlan(), 5);
  const card = planState({ plan, series: seriesWith(4), today: DAY });
  assert(card.state === "plan-complete", card.state);
  assert(card.count === "5 из 5", card.count);
  assert(card.banner === "✓ План выполнен · серия 4 дня", card.banner);
  if (card.extra) {
    assert(card.primary.label === "Повторить", card.primary.label);
    assert(card.primary.action === "plan-extra", card.primary.action);
  } else {
    assert(card.primary.label === "К прогрессу", card.primary.label);
    assert(card.primary.action === "nav-progress", card.primary.action);
  }
  assert(card.percent === 100, "полоса не 100");
  assert(card.remaining === undefined, "ряд остатка на 5/5");
});

test("C16: серия 0 — «серия —» и «Серия прервана — закрой весь план»", () => {
  const series = {
    v: 1,
    countedDays: 1,
    days: { "2026-12-09": { status: "partial", done: 2, total: 5, at: 1 } },
    updatedAt: 1,
  };
  const card = planState({ plan: makePlan(), series, today: DAY });
  assert(card.seriesText === "серия —", card.seriesText);
  assert(card.note === "Серия прервана — закрой весь план", card.note);
  assert(card.seriesState === "broken", card.seriesState);
});

/* ---------- O1/O2 ---------- */

test("O1 offline: флаг и рабочая CTA", () => {
  const card = planState({ plan: makePlan(), series: seriesWith(2), today: DAY, offline: true });
  assert(card.offline === true, "нет offline");
  assert(card.primary.action === "plan-start", "CTA сломана офлайном");
});

test("AC-46: O2 два типа остатков — строка «3 термина и 5 вопросов»", () => {
  const plan = markMany(makePlan(), 5);
  const card = planState({ plan, series: seriesWith(4), today: DAY, dueTerms: 3, dueQuestions: 5 });
  assert(card.overlay === "complete-extra", card.overlay);
  assert(card.extra.text === "Повторить ещё: 3 термина и 5 вопросов", card.extra.text);
  assert(card.extra.accessibleName === "Повторить ещё", card.extra.accessibleName);
  assert(card.extra.both === true, "лист не нужен");
});

test("C39/C40: O2 один тип — строка без листа", () => {
  const plan = markMany(makePlan(), 5);
  const terms = planState({ plan, series: seriesWith(4), today: DAY, dueTerms: 3, dueQuestions: 0 });
  assert(terms.extra.text === "Повторить ещё: 3 термина", terms.extra.text);
  assert(repeatSheetModel({ terms: 3, questions: 0 }) === null, "лист при одном типе");
  const questions = planState({ plan, series: seriesWith(4), today: DAY, dueTerms: 0, dueQuestions: 5 });
  assert(questions.extra.text === "Повторить ещё: 5 вопросов", questions.extra.text);
});

test("C41: O2 остатков нет — строки нет", () => {
  const plan = markMany(makePlan(), 5);
  const card = planState({ plan, series: seriesWith(4), today: DAY });
  assert(card.extra === null, "строка при нуле");
  assert(card.overlay === null, "overlay при нуле");
  assert(card.state === "plan-complete", "не P3");
});

/* ---------- F1–F3 ---------- */

test("F1 review-questions: «Повторить», «5 вопросов», secondary «Термины · 3»", () => {
  const card = planState({ plan: null, series: seriesWith(0), today: DAY, dueTerms: 3, dueQuestions: 5 });
  assert(card.mode === "review-questions", card.mode);
  assert(card.state === "review-questions", card.state);
  assert(card.title === "Повторить", card.title);
  assert(card.count === "5 вопросов", card.count);
  assert(card.primary.label === "Повторить", card.primary.label);
  assert(card.primary.action === "plan-review-questions", card.primary.action);
  assert(card.secondary.label === "Термины · 3", card.secondary.label);
  assert(card.secondary.action === "plan-review-terms", card.secondary.action);
  assert(!card.primary.label.includes("·"), "заголовок и кнопка дублируют счётчик");
});

test("F1 без терминов — вторичной строки нет", () => {
  const card = planState({ plan: null, series: seriesWith(0), today: DAY, dueTerms: 0, dueQuestions: 5 });
  assert(card.secondary === null, "лишняя secondary");
});

test("F2 review-terms: «Повторить», «3 термина»", () => {
  const card = planState({ plan: null, series: seriesWith(0), today: DAY, dueTerms: 3, dueQuestions: 0 });
  assert(card.mode === "review-terms", card.mode);
  assert(card.count === "3 термина", card.count);
  assert(card.primary.action === "plan-review-terms", card.primary.action);
  assert(card.offline === false, "offline по умолчанию");
});

test("F3 free: блока нет, primary нет, ссылка «Прогресс», hero показан", () => {
  const card = planState({ plan: null, series: seriesWith(0), today: DAY, dueTerms: 0, dueQuestions: 0, freeReason: "всё пройдено" });
  assert(card.mode === "free", card.mode);
  assert(card.visible === false, "free-блок виден (должен быть скрыт)");
  assert(card.primary === null, "primary в free");
  assert(card.link.label === "Прогресс", card.link.label);
  assert(card.link.action === "nav-progress", card.link.action);
  assert(card.reason === "всё пройдено", card.reason);
});

/* ---------- T1–T4 ---------- */

test("T1 loading: скелет, без CTA", () => {
  const card = planState({ loading: true, today: DAY });
  assert(card.mode === "loading", card.mode);
  assert(card.skeleton === true, "нет скелета");
  assert(card.primary === undefined, "CTA в скелете");
});

test("T2 syncing: флаг синхронизации", () => {
  const card = planState({ plan: makePlan(), series: seriesWith(2), today: DAY, syncing: true });
  assert(card.syncing === true, "нет syncing");
});

test("T3 error: флаг ошибки, fallback виден", () => {
  const card = planState({ plan: null, series: seriesWith(0), today: DAY, dueTerms: 0, dueQuestions: 0, error: true, freeReason: "ошибка" });
  assert(card.error === true, "нет error");
  assert(card.reason === "ошибка", "причина не ошибка");
});

test("T4 rollover: новый план на день, серия сохранена", () => {
  const plan = makePlan(5, "2026-12-11");
  const series = {
    v: 1,
    countedDays: 5,
    days: { "2026-12-10": { status: "done", done: 5, total: 5, at: 1 } },
    updatedAt: 1,
  };
  const card = planState({ plan, series, today: "2026-12-11", rollover: true });
  assert(card.rollover === true, "нет rollover");
  assert(card.count === "0 из 5", card.count);
  assert(card.primary.label === "Начать 5 минут", card.primary.label);
  assert(card.seriesText === "серия 1 день", card.seriesText);
});

/* ---------- приоритет и «Добрать» ---------- */

test("AC-42: приоритет plan > review-questions > review-terms > free", () => {
  const due = { dueTerms: 3, dueQuestions: 5 };
  assert(planState({ plan: makePlan(), series: seriesWith(1), today: DAY, ...due }).mode === "plan", "план не первый");
  assert(planState({ plan: null, series: seriesWith(0), today: DAY, ...due }).mode === "review-questions", "вопросы не второй");
  assert(
    planState({ plan: null, series: seriesWith(0), today: DAY, dueTerms: 3, dueQuestions: 0 }).mode === "review-terms",
    "термины не третий"
  );
  assert(
    planState({ plan: null, series: seriesWith(0), today: DAY, dueTerms: 0, dueQuestions: 0 }).mode === "free",
    "free не четвёртый"
  );
});

test("AC-43: «Добрать» и threshold отсутствуют во всех состояниях", () => {
  const states = [
    planState({ plan: makePlan(), series: seriesWith(1), today: DAY }),
    planState({ plan: markMany(makePlan(), 2), series: seriesWith(1), today: DAY }),
    planState({ plan: markMany(makePlan(), 5), series: seriesWith(1), today: DAY }),
    planState({ plan: null, series: seriesWith(0), today: DAY, dueQuestions: 2 }),
    planState({ plan: null, series: seriesWith(0), today: DAY, dueTerms: 2 }),
    planState({ plan: null, series: seriesWith(0), today: DAY }),
  ];
  states.forEach((card) => {
    const text = JSON.stringify(card);
    assert(!text.includes("Добрать"), "нашлось «Добрать»");
    assert(!text.includes("threshold"), "нашёлся threshold");
    assert(!text.includes("✓ План выполнен") || card.state === "plan-complete", "баннер не на P3");
  });
});

test("C18/C37: done>total не ломает проценты (clamp)", () => {
  const plan = markMany(makePlan(), 5);
  plan.items.push({ id: "term:extra", type: "term", ref: "extra", title: "X", status: "done", doneAt: 1 });
  const card = planState({ plan, series: seriesWith(1), today: DAY });
  assert(card.percent === 100, `percent=${card.percent}`);
  assert(card.count === "6 из 6", card.count);
  assert(card.state === "plan-complete", card.state);
});

/* ---------- интеграция: главная и экран плана ---------- */

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const storage = await import("../js/storage.js");
const { renderHome } = await import("../js/screens/home.js");
const { renderPlan } = await import("../js/screens/plan.js");
const { planCardModel, dailyView, planItemQuestion } = await import("../js/daily-plan-service.js");
const { explanationSrsQuestion } = await import("../js/explanation-srs-state.js");

const TODAY = storage.mskDayKey(Date.now());
const item = (type, ref, status = "pending", title = ref) => ({ type, ref, title, status, doneAt: status === "done" ? 1 : null });
const seededPlan = (statuses = []) => ({
  v: 1,
  day: TODAY,
  generatedAt: 1,
  total: 5,
  items: [
    item("term", "term-001", statuses[0], "Объявлять класс"),
    item("term", "term-002", statuses[1], "Переопределять метод"),
    item("question", "codesnips:0", statuses[2], "Что выведет код?"),
    item("question", "codesnips:1", statuses[3], "Что выведет код?"),
    item("code", "code-01", statuses[4], "Разбор кода · Q1"),
  ],
  seriesCounted: false,
  celebrated: false,
  updatedAt: 1,
});

const seed = ({ statuses = [], series = null, srs = null, terms = null }) => {
  localStorage.clear();
  localStorage.setItem("java-quiz.schema.v1", "4");
  localStorage.setItem(
    "java-quiz.v1",
    JSON.stringify({ topics: {}, attempts: 0, correct: 0 })
  );
  localStorage.setItem("java-quiz.plan.v1", JSON.stringify(seededPlan(statuses)));
  localStorage.setItem(
    "java-quiz.series.v1",
    JSON.stringify(series || { v: 1, countedDays: 0, days: {}, updatedAt: 1 })
  );
  if (srs) localStorage.setItem("java-quiz.srs.v1", JSON.stringify(srs));
  if (terms) localStorage.setItem("java-quiz.explanation-srs.v1", JSON.stringify(terms));
};

const renderHomeHtml = () => {
  const app = { innerHTML: "" };
  renderHome({ app });
  return app.innerHTML;
};

test("интеграция: plan-idle — карточка, CTA «Начать», hero скрыт", () => {
  seed({});
  const html = renderHomeHtml();
  assert(html.includes('class="home-plan"'), "нет карточки");
  assert(html.includes("План на сегодня"), "нет заголовка");
  assert(/data-action="plan-start"/.test(html), "нет CTA плана");
  assert(html.includes("Начать 5 минут"), "CTA не «Начать 5 минут»");
  assert(/<section class="home-hero" hidden>/.test(html), "hero не скрыт");
  assert(html.includes("data-screen-focus"), "нет цели фокуса");
  assert(!/data-action="review"/.test(html), "вернулся reviewRow");
});

test("интеграция: plan-active — «Продолжить» и «осталось 3 пункта»", () => {
  seed({ statuses: ["done", "done"] });
  const html = renderHomeHtml();
  assert(html.includes("Продолжить"), "нет CTA «Продолжить»");
  assert(html.includes("осталось 3 пункта"), "нет остатка");
  assert(html.includes("2 из 5"), "нет счётчика");
  assert(!html.includes("План выполнен"), "баннер на 2/5");
});

test("интеграция: plan-complete + O2 — строка «Повторить ещё» с двумя типами", () => {
  const soon = Date.now() - 1000;
  seed({
    statuses: ["done", "done", "done", "done", "done"],
    srs: { "codesnips:0": { streak: 1, due: soon, seen: 1 }, "codesnips:1": { streak: 1, due: soon, seen: 1 } },
    terms: {
      v: 1,
      terms: {
        "term-001": { streak: 1, due: soon, seen: 1 },
        "term-002": { streak: 1, due: soon, seen: 1 },
        "term-003": { streak: 1, due: soon, seen: 1 },
      },
      code: {},
      phrases: {},
      updatedAt: 1,
    },
  });
  const html = renderHomeHtml();
  assert(html.includes("План выполнен"), "нет баннера");
  assert(html.includes("Повторить"), "нет CTA «Повторить»");
  assert(/data-action="plan-extra"/.test(html), "нет строки добавки");
  assert(html.includes("Повторить ещё: 3 термина и 2 вопроса"), "строка добавки не та");
  assert(html.includes('aria-label="Повторить ещё"'), "нет доступного имени");
  assert(!html.includes("Добрать"), "вернулось «Добрать»");
});

test("интеграция: один тип остатков — строка без счёта второго типа", () => {
  const soon = Date.now() - 1000;
  seed({
    statuses: ["done", "done", "done", "done", "done"],
    terms: {
      v: 1,
      terms: { "term-001": { streak: 1, due: soon, seen: 1 } },
      code: {},
      phrases: {},
      updatedAt: 1,
    },
  });
  const html = renderHomeHtml();
  assert(html.includes("Повторить ещё: 1 термин"), "остатки терминов не те");
  assert(!html.includes("и 0 вопросов"), "в строке нулевой вопрос");
  assert(!html.includes("Повторить ещё: 1 термин и"), "строка склеила два типа");
});

test("интеграция: CTA плана ведёт в пункт, экран плана — те же данные", () => {
  seed({ statuses: ["done", "done"] });
  const view = dailyView();
  const card = planCardModel().card;
  assert(card.count === "2 из 5", `card.count=${card.count}`);
  assert(card.total === 5, `total=${card.total}`);
  const app = { innerHTML: "" };
  renderPlan({ app, card, view, onHome: () => {} });
  const html = app.innerHTML;
  assert((html.match(/data-action="plan-item"/g) || []).length === 5, "не 5 пунктов");
  assert(/data-type="term" data-ref="term-001"/.test(html), "нет пункта-термина");
  assert(/data-type="question" data-ref="codesnips:0"/.test(html), "нет пункта-вопроса");
  assert(/data-type="code" data-ref="code-01"/.test(html), "нет пункта-кода");
  assert(html.includes("готово"), "нет статуса done");
  assert(html.includes("ждёт"), "нет статуса pending");
  assert(/data-action="plan-start"/.test(html), "нет CTA «Продолжить»");
  assert(/data-action="nav-home"/.test(html), "нет «На главную»");
  assert(html.includes("2 из 5"), "нет счётчика");
});

test("AC-42/AC-48: у каждого действия карточки есть обработчик в events.js", () => {
  const source = readFileSync(join(ROOT, "js/events.js"), "utf8");
  [
    "open-plan",
    "plan-start",
    "plan-item",
    "plan-extra",
    "plan-review-questions",
    "plan-review-terms",
    "plan-repeat-questions",
    "plan-repeat-terms",
    "plan-return",
  ].forEach((action) => {
    assert(source.includes(`case "${action}":`), `нет обработчика ${action}`);
  });
});

test("интеграция: лист repeat-choice и переходы сессий — действия из модели", () => {
  const sheet = repeatSheetModel({ terms: 3, questions: 5 });
  assert(sheet, "нет листа при двух типах");
  assert(sheet.rows[0].action === "plan-repeat-terms", "нет действия терминов");
  assert(sheet.rows[1].action === "plan-repeat-questions", "нет действия вопросов");
  /* Переходы в существующие сессии: та же очередь строится из чистых данных. */
  const term = explanationSrsQuestion("terms", "term-001");
  assert(term && term.kind === "term" && term.termId === "term-001", "термин-сессия не собирается");
  const code = planItemQuestion({ type: "code", ref: "code-01" });
  assert(code && code.exerciseId === "code-01", "код-сессия не собирается");
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);

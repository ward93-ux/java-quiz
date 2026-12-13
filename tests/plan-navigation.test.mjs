/* #128: навигация плана — холодный старт D1, карточка выполненного плана
   без входа в итог, route plan только итог, отсутствие теории D8 и
   старого листа plan-complete.
   Запуск: node tests/plan-navigation.test.mjs */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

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

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const read = (path) => readFileSync(join(ROOT, path), "utf8");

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

const storage = await import("../js/storage.js");
const { renderHome } = await import("../js/screens/home.js");
const { renderPlan } = await import("../js/screens/plan.js");

const TODAY = storage.mskDayKey(Date.now());

const item = (type, ref, status = "pending", title = ref, outcome = null) => ({
  id: `${type}:${ref}`,
  type,
  ref,
  title,
  status,
  doneAt: status === "done" ? 1 : null,
  outcome,
});

const makePlan = (statuses = [], outcomes = []) => ({
  v: 1,
  day: TODAY,
  generatedAt: 1,
  total: statuses.length,
  items: [
    item("term", "term-001", statuses[0], "Объявлять класс", outcomes[0]),
    item("term", "term-002", statuses[1], "Переопределять метод", outcomes[1]),
    item("question", "codesnips:0", statuses[2], "Что выведет код?", outcomes[2]),
    item("question", "codesnips:1", statuses[3], "Что выведет код?", outcomes[3]),
    item("code", "code-01", statuses[4], "Разбор кода · Q1", outcomes[4]),
  ],
  seriesCounted: false,
  celebrated: false,
  updatedAt: 1,
});

const seed = ({ statuses = [], outcomes = [] }) => {
  localStorage.clear();
  localStorage.setItem("java-quiz.schema.v1", "4");
  localStorage.setItem("java-quiz.v1", JSON.stringify({ topics: {}, attempts: 0, correct: 0 }));
  localStorage.setItem("java-quiz.plan.v1", JSON.stringify(makePlan(statuses, outcomes)));
  localStorage.setItem(
    "java-quiz.series.v1",
    JSON.stringify({ v: 1, countedDays: 0, days: {}, updatedAt: 1 })
  );
};

/* ---------- D1: холодный старт ---------- */

test("AC-14/D1: обычный старт не запускает план сам — только ?start=plan", () => {
  const app = read("js/app.js");
  const start = app.slice(app.indexOf("const startView"), app.indexOf("initSplash();"));
  assert(start.includes('startView === "plan"') && start.includes("openPlan();"), "нет deep link");
  assert(!/startView[\s\S]*planStart\(\)/.test(start), "авто-старт плана на обычном запуске");
});

test("AC-14/D1: пункт плана не восстанавливается после reload", () => {
  const app = read("js/app.js");
  assert(app.includes("historyState.plan"), "нет plan-флага в записи истории");
  assert(app.includes('history.replaceState({ ...history.state, plan: true, planDay: plan.day }, "")'), "флаг не пишется");
  assert(app.includes('clearPlanState();\n      state.screen = "home";'), "запись пункта не ведёт home");
});

/* ---------- главная после финала ---------- */

test("H-1: план 5/5 без остатков — hero виден, primary есть, карточки нет", () => {
  seed({
    statuses: ["done", "done", "done", "done", "done"],
    outcomes: ["ok", "ok", "bad", "ok", "ok"],
  });
  const app = { innerHTML: "" };
  renderHome({ app });
  const html = app.innerHTML;
  assert(!/class="home-plan/.test(html), "карточка выполненного плана перекрыла hero");
  assert(!/home-hero" hidden/.test(html), "hero остался скрытым");
  assert(/class="home-hero"/.test(html), "hero не отрисован");
  assert(/home-hero__cta" type="button" data-action="/.test(html), "у hero нет primary");
  assert(!html.includes("Результат дня"), "CTA итога вернулась");
  assert(!/data-action="plan-result"/.test(html), "действие plan-result вернулось");
});

test("AC-23: при остатках карточка «План выполнен» без CTA итога", () => {
  const soon = Date.now() - 1000;
  seed({
    statuses: ["done", "done", "done", "done", "done"],
    outcomes: ["ok", "ok", "bad", "ok", "ok"],
  });
  localStorage.setItem(
    "java-quiz.explanation-srs.v1",
    JSON.stringify({
      v: 1,
      terms: { "term-001": { streak: 1, due: soon, seen: 1 } },
      code: {},
      phrases: {},
      updatedAt: 1,
    })
  );
  const app = { innerHTML: "" };
  renderHome({ app });
  const html = app.innerHTML;
  assert(html.includes("План выполнен"), "нет баннера");
  assert(html.includes("5 из 5 · верно 4 · ошибки 1"), "нет строки итога");
  assert(html.includes("Ещё 1 термин"), "нет строки остатков");
  assert(!html.includes("Результат дня"), "CTA итога вернулась");
  assert(!/data-action="plan-result"/.test(html), "действие plan-result вернулось");
  assert(!html.includes("Теория"), "D8: теория в карточке");
  assert(!html.includes("Читать всю теорию"), "D8: теория в карточке");
});

test("AC-23/D6: «Ещё N» и «Повторить» на главной не сломаны", () => {
  const soon = Date.now() - 1000;
  seed({
    statuses: ["done", "done", "done", "done", "done"],
    outcomes: ["ok", "ok", "ok", "ok", "ok"],
  });
  localStorage.setItem(
    "java-quiz.explanation-srs.v1",
    JSON.stringify({
      v: 1,
      terms: { "term-001": { streak: 1, due: soon, seen: 1 } },
      code: {},
      phrases: {},
      updatedAt: 1,
    })
  );
  const app = { innerHTML: "" };
  renderHome({ app });
  const html = app.innerHTML;
  assert(html.includes("Ещё 1 термин"), "нет строки остатков");
  assert(/data-action="plan-extra"/.test(html), "нет «Повторить»");
  assert(!/data-action="plan-result"/.test(html), "вход в итог вернулся");
});

test("D-1: Escape на итоге ведёт на главную без шита", () => {
  const events = read("js/events.js");
  assert(events.includes('state.screen === "plan"'), "нет ветки Escape для итога");
  assert(/state\.screen === "plan"[\s\S]{0,120}goHome\(\)/.test(events), "Escape на итоге не зовёт goHome");
});

/* ---------- route plan = итог ---------- */

test("AC-22: openPlan — алиас прогона, не экран списка", () => {
  const app = read("js/app.js");
  assert(app.includes("const openPlan = () => planStart();"), "openPlan не алиас");
  assert(!app.includes("renderPlanScreen({\n      app,\n      card"), "старый список остался");
});

test("AC-22: старый лист plan-complete не показывается", () => {
  const plan = read("js/screens/plan.js");
  assert(!plan.includes("showCompleteSheet"), "лист complete остался");
  assert(!plan.includes("markPlanCelebrated"), "complete всё ещё отмечается листом");
  assert(plan.includes("export const maybePlanSheets"), "maybePlanSheets удалён");
});

test("AC-22/D8: route plan рисует итог, а не список и не теорию", () => {
  seed({
    statuses: ["done", "done", "done", "done", "done"],
    outcomes: ["ok", "ok", "ok", "ok", "ok"],
  });
  const plan = storage.loadPlan();
  const app = { innerHTML: "" };
  renderPlan({ app, plan });
  const html = app.innerHTML;
  assert(html.includes("data-plan-final"), "нет финального экрана");
  assert(!html.includes("plan-item"), "есть список пунктов");
  assert(!html.includes("data-action=\"plan-item\""), "есть строки плана");
  assert(!html.includes("Теория"), "D8: теория на итоге");
  assert(!html.includes("Читать всю теорию"), "D8: теория на итоге");
  assert(!html.includes("plan-screen__rows"), "старый экран плана");
});

test("AC-19: старый план без outcome — итог без процента, не падает", () => {
  seed({
    statuses: ["done", "done", "done", "done", "done"],
    outcomes: [null, null, null, null, null],
  });
  const plan = storage.loadPlan();
  const app = { innerHTML: "" };
  renderPlan({ app, plan });
  const html = app.innerHTML;
  assert(html.includes("План закрыт"), "нет заголовка");
  assert(html.includes("5 / 5"), "нет done/total");
  assert(html.includes("—"), "нет нейтрального процента");
  assert(html.includes("5 из 5 закрыто · оценок нет"), "нет текста старого плана");
  assert(!html.includes("80%") && !html.includes("0%"), "процент выдуман");
});

test("AC-21: rollover-итог старого дня — «Новый план»", () => {
  const plan = makePlan(
    ["done", "done", "done", "done", "done"],
    ["ok", "bad", "ok", "ok", "ok"]
  );
  const app = { innerHTML: "" };
  renderPlan({ app, plan, rollover: true });
  const html = app.innerHTML;
  assert(html.includes("Новый план"), "нет кнопки нового плана");
  assert(/data-action="plan-start"/.test(html), "кнопка не в прогон");
});

/* ---------- 320 ---------- */

test("AC-24: итог не содержит фиксированной ширины/переполнения", () => {
  const css = read("css/styles.css");
  const final = css.slice(css.indexOf(".plan-end {"), css.indexOf(".plan-end__actions"));
  assert(final.length > 0, "нет CSS итога");
  assert(!/width:\s*\d{3,}px/.test(final), "фиксированная ширина");
  assert(!/white-space:\s*nowrap/.test(final), "nowrap в тексте итога");
  /* Светлая/тёмная темы наследуются токенами, без хардкода цвета. */
  assert(!/#[0-9a-f]{3,8}\b/i.test(final), "хардкод цвета в итоге");
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);

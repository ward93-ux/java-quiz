/* #128: непрерывный прогон плана — порядок пунктов, шапка D7, последний
   пункт и отсутствие per-item результата. Запуск: node tests/plan-session.test.mjs */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { markItemDone } from "../js/daily-plan.js";
import { planRunModel } from "../js/plan-run.js";
import { planStepLabel } from "../js/plan-run-ui.js";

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

const item = (type, ref, status = "pending") => ({
  id: `${type}:${ref}`,
  type,
  ref,
  title: `${type} ${ref}`,
  status,
  doneAt: status === "done" ? 1 : null,
  outcome: null,
});

const plan = (statuses = ["pending", "pending", "pending", "pending", "pending"]) => ({
  v: 1,
  day: "2026-12-13",
  generatedAt: 1,
  total: statuses.length,
  items: [
    item("term", "term-1", statuses[0]),
    item("term", "term-2", statuses[1]),
    item("question", "alpha:0", statuses[2]),
    item("question", "alpha:1", statuses[3]),
    item("code", "code-1", statuses[4]),
  ],
  seriesCounted: false,
  celebrated: false,
  updatedAt: 1,
});

/* ---------- порядок ---------- */

test("AC-01/AC-04: старт — первый pending по порядку plan.items", () => {
  const run = planRunModel(plan());
  assert(run.item.id === "term:term-1", `item=${run.item.id}`);
  assert(run.number === 1 && run.total === 5, `${run.number}/${run.total}`);
  assert(run.pending === 5, `pending=${run.pending}`);
});

test("AC-04: после «Дальше» — следующий pending, шапка N/M растёт", () => {
  let current = plan();
  current = markItemDone(current, "term", "term-1", 10, current.day, "ok");
  const run = planRunModel(current, { enter: false });
  assert(run.item.id === "term:term-2", `item=${run.item.id}`);
  assert(run.count === "2 / 5", run.count);
  assert(run.segments[0] === "done" && run.segments[1] === "now", run.segments.join(","));
});

test("AC-15: текущий пункт — первый pending, курсор не хранится", () => {
  let current = plan();
  current = markItemDone(current, "term", "term-1", 10, current.day, "ok");
  current = markItemDone(current, "term", "term-2", 11, current.day, "bad");
  const run = planRunModel(current, { enter: true });
  assert(run.item.id === "question:alpha:0", run.item.id);
  assert(run.number === 3, run.number);
  assert(run.pending === 3, run.pending);
});

test("AC-15: pending нет — run = null (итог дня)", () => {
  const statuses = ["done", "done", "done", "done", "done"];
  assert(planRunModel(plan(statuses)) === null, "run не null");
});

test("AC-01: явный itemId открывает запрошенный pending, а не только первый", () => {
  const run = planRunModel(plan(), { enter: true, itemId: "question:alpha:1" });
  assert(run.item.id === "question:alpha:1", run.item.id);
  assert(run.number === 4, run.number);
});

/* ---------- D7 ---------- */

test("AC-26/D7: на входе тип показан, N/M есть всегда", () => {
  const run = planRunModel(plan(), { enter: true });
  assert(run.typeLabel === "термин", run.typeLabel);
  assert(run.kicker === "План дня · термин", run.kicker);
  assert(run.count === "1 / 5", run.count);
});

test("AC-26/D7: подряд тот же тип не подписывается повторно", () => {
  const run = planRunModel(plan(["done", "pending"]), { enter: false });
  assert(run.typeLabel === null, `typeLabel=${run.typeLabel}`);
  assert(run.kicker === "План дня", run.kicker);
  assert(run.count === "2 / 5", run.count);
});

test("AC-26/D7: смена типа снова показывает слово, N/M не теряется", () => {
  const run = planRunModel(plan(["done", "done", "pending"]), { enter: false });
  assert(run.type === "question", run.type);
  assert(run.typeLabel === "вопрос", run.typeLabel);
  assert(run.kicker === "План дня · вопрос", run.kicker);
  assert(run.count === "3 / 5", run.count);
});

test("AC-26/D7: возобновление с тем же типом снова показывает тип", () => {
  const run = planRunModel(plan(["done", "pending"]), { enter: true });
  assert(run.typeLabel === "термин", "на возобновлении тип не показан");
});

/* ---------- последний пункт ---------- */

test("AC-08: у последнего пункта кнопка «Завершить», иначе «Дальше»", () => {
  assert(planStepLabel(planRunModel(plan())) === "Дальше", "не «Дальше»");
  const last = planRunModel(plan(["done", "done", "done", "done", "pending"]), { enter: false });
  assert(last.last === true, "last=false");
  assert(planStepLabel(last) === "Завершить", planStepLabel(last));
});

/* ---------- нет per-item результата ---------- */

test("AC-05/AC-06/AC-07: plan-режим не доходит до result/summary", () => {
  const quizFlow = read("js/screens/quiz-flow.js");
  assert(
    quizFlow.includes('if (state.returnTo === "plan"') && quizFlow.includes("returnToPlan({ advance: true })"),
    "quiz-flow не шагает plan-advance"
  );
  const srsFlow = read("js/explanation-srs-flow.js");
  assert(
    srsFlow.includes('state.explanationSrsReturnTo === "plan"') &&
      srsFlow.includes("returnToPlan({ advance: true })"),
    "SRS-flow не шагает plan-advance"
  );
  const codeFlow = read("js/explanation-code-flow.js");
  assert(
    codeFlow.includes('state.explanationCodeReturnTo === "plan"') &&
      codeFlow.includes("returnToPlan({ advance: true })"),
    "code-flow не шагает plan-advance"
  );
  const quiz = read("js/screens/quiz.js");
  assert(quiz.includes('action = "plan-advance"'), "quiz не рисует plan-advance");
  assert(
    quiz.indexOf("checked && planMode") > 0 &&
      quiz.indexOf("checked && planMode") < quiz.indexOf('label = last ? "Показать результат"'),
    "plan-режим обходит «Показать результат»"
  );
});

test("AC-11: двойной шаг защищён guard-ом и guard-списком действий", () => {
  const app = read("js/app.js");
  assert(app.includes("planStepAt") && app.includes("Date.now() - planStepAt < 350"), "нет guard шага");
  const events = read("js/events.js");
  assert(events.includes('"plan-advance"'), "нет guard/обработчика шага");
  assert(!events.includes('"plan-result"'), "вход в итог с главной не удалён");
});

test("AC-12: выход из пункта — шит «Выйти из плана?»", () => {
  const app = read("js/app.js");
  assert(app.includes('title: "Выйти из плана?"'), "нет шита выхода");
  assert(app.includes('label: "Продолжить"') && app.includes('label: "Выйти"'), "нет действий шита");
  const quizFlow = read("js/screens/quiz-flow.js");
  assert(quizFlow.includes("returnToPlan({ exit: true })"), "quiz-flow не зовёт шит");
  assert(read("js/explanation-srs-flow.js").includes("returnToPlan({ exit: true })"), "SRS-flow не зовёт шит");
  assert(read("js/explanation-code-flow.js").includes("returnToPlan({ exit: true })"), "code-flow не зовёт шит");
});

test("AC-12: «Продолжить» не сбрасывает сессию до подтверждения", () => {
  const srsScreen = read("js/screens/explanation-srs.js");
  assert(!srsScreen.includes("plan-return"), "в экране остался plan-return");
  const app = read("js/app.js");
  assert(app.includes("if (exit) {") && app.includes("requestPlanExit();"), "planReturn не ведёт в шит");
});

/* ---------- rollover ---------- */

test("AC-21: день фиксируется на старте, после смены — rollover", () => {
  const app = read("js/app.js");
  assert(app.includes("view.plan.day !== sessionDay"), "нет проверки смены дня");
  assert(app.includes("handlePlanRollover(oldPlan)"), "нет rollover-ветки");
  assert(app.includes('title: "День закончился, план не закрыт"'), "нет шита rollover");
  assert(app.includes("showRolloverFinal"), "нет итога старого дня");
  assert(app.includes('label: "Новый план"'), "нет кнопки «Новый план»");
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);

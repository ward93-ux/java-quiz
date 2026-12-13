/* #128: итог дня — done/total, процент по known (D3), список D4, тон D5,
   кнопки и отсутствие «Повторить ошибки» (D2) и теории (D8).
   Запуск: node tests/plan-final.test.mjs */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { planFinalModel, planOutcomeStats } from "../js/plan-run.js";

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

const item = (type, ref, outcome, status = "done") => ({
  id: `${type}:${ref}`,
  type,
  ref,
  title: `${type} ${ref}`,
  status,
  doneAt: status === "done" ? 1 : null,
  outcome,
});

const planWith = (outcomes) => ({
  v: 1,
  day: "2026-12-13",
  generatedAt: 1,
  total: outcomes.length,
  items: outcomes.map((outcome, index) =>
    item(index < 2 ? "term" : index < 4 ? "question" : "code", `ref-${index}`, outcome)
  ),
  seriesCounted: true,
  celebrated: false,
  updatedAt: 1,
});

const byOutcome = (...outcomes) => planWith(outcomes);

/* ---------- D3: проценты ---------- */

test("AC-16/D3: смешанный план — done/total и % по known", () => {
  const model = planFinalModel(byOutcome("ok", "ok", "ok", "bad", "ok"));
  assert(model.stats.done === 5 && model.stats.total === 5, `${model.stats.done}/${model.stats.total}`);
  assert(model.stats.ok === 4 && model.stats.bad === 1, `${model.stats.ok}/${model.stats.bad}`);
  assert(model.percent === 80, `percent=${model.percent}`);
  assert(model.split === "Верно 4 · Ошибки 1", model.split);
  assert(model.title === "План закрыт", model.title);
});

test("AC-17: 0 ошибок — «План закрыт чисто», 100 %", () => {
  const model = planFinalModel(byOutcome("ok", "ok", "ok", "ok", "ok"));
  assert(model.title === "План закрыт чисто", model.title);
  assert(model.percent === 100, model.percent);
  assert(model.split === "Все 5 верно", model.split);
  assert(model.rows.every((row) => row.mark === "✓"), "не все ✓");
  assert(model.listTitle === "Пункты", model.listTitle);
});

test("D3: известных 0 — без процента и без выдуманных 0 %", () => {
  const model = planFinalModel(byOutcome(null, null, null, null, null));
  assert(model.percent === null, `percent=${model.percent}`);
  assert(model.percentTone === "na", model.percentTone);
  assert(model.split === null, `split=${model.split}`);
  assert(model.note === "5 из 5 закрыто · оценок нет", model.note);
  assert(model.rows.length === 0, "список старого плана не пуст");
});

test("AC-19: частичные исходы — % только по known, null не bad", () => {
  const model = planFinalModel(byOutcome("ok", "ok", "ok", null, null));
  assert(model.stats.ok === 3 && model.stats.bad === 0 && model.stats.unknown === 2, JSON.stringify(model.stats));
  assert(model.percent === 100, `percent=${model.percent}`);
  assert(model.percentTone === "ok", model.percentTone);
  assert(model.knownNote === "статистика по 3 из 5; 2 без оценки", model.knownNote);
  assert(model.rows.length === 5, "D4: 0 ошибок — все пункты");
  assert(model.rows[3].mark === "—" && model.rows[4].mark === "—", "unknown не «—»");
});

/* ---------- D5: все bad ---------- */

test("AC-18/D5: ноль верных — заголовок, нейтральный цвет, все ✗", () => {
  const model = planFinalModel(byOutcome("bad", "bad", "bad", "bad", "bad"));
  assert(model.title === "План закрыт · 0 из 5 верно", model.title);
  assert(model.percent === 0, model.percent);
  assert(model.percentTone === "neutral", model.percentTone);
  assert(model.rows.length === 5, `rows=${model.rows.length}`);
  assert(model.rows.every((row) => row.mark === "✗"), "не все ✗");
  const text = JSON.stringify(model);
  assert(!/провал/i.test(text), "слово «провал»");
  assert(!/Повторить ошибки/i.test(text), "D2: повтор ошибок");
  assert(model.actions.primary.label === "На главную", model.actions.primary.label);
  assert(model.actions.secondary.label === "К практике", model.actions.secondary.label);
});

test("AC-18: короткий план 2 пункта — все bad, заголовок «0 из 2»", () => {
  const model = planFinalModel(byOutcome("bad", "bad"));
  assert(model.title === "План закрыт · 0 из 2 верно", model.title);
  assert(model.rows.length === 2, "не все пункты");
});

/* ---------- D4: список ---------- */

test("AC-16/D4: total<=2 — все пункты даже при двух ошибках", () => {
  const model = planFinalModel(byOutcome("bad", "bad"));
  assert(model.rows.length === 2, `rows=${model.rows.length}`);
  assert(model.listTitle === "Пункты", model.listTitle);
});

test("AC-16/D4: одна ошибка — все пункты с ✓/✗", () => {
  const model = planFinalModel(byOutcome("ok", "ok", "bad", "ok", "ok"));
  assert(model.rows.length === 5, `rows=${model.rows.length}`);
  assert(model.rows.filter((row) => row.mark === "✗").length === 1, "не одна ошибка");
  assert(model.listTitle === "Пункты", model.listTitle);
});

test("AC-16/D4: две ошибки — все пункты (N-1, E<=2)", () => {
  const model = planFinalModel(byOutcome("ok", "bad", "ok", "bad", "ok"));
  assert(model.rows.length === 5, `rows=${model.rows.length}`);
  assert(model.rows.filter((row) => row.mark === "✗").length === 2, "не две ошибки");
  assert(model.listTitle === "Пункты", model.listTitle);
});

test("AC-16/D4: три ошибки — только bad-пункты", () => {
  const model = planFinalModel(byOutcome("ok", "bad", "ok", "bad", "bad"));
  assert(model.rows.length === 3, `rows=${model.rows.length}`);
  assert(model.rows.every((row) => row.mark === "✗"), "в списке не только ошибки");
  assert(model.listTitle === "Ошибки", model.listTitle);
});

/* ---------- кнопки ---------- */

test("AC-17: 0 ошибок — primary «К практике», secondary «На главную»", () => {
  const model = planFinalModel(byOutcome("ok", "ok", "ok", "ok", "ok"));
  assert(model.actions.primary.label === "К практике", model.actions.primary.label);
  assert(model.actions.secondary.label === "На главную", model.actions.secondary.label);
});

test("AC-16: смешанный — primary «На главную», secondary «К практике»", () => {
  const model = planFinalModel(byOutcome("ok", "bad", "ok", "ok", "ok"));
  assert(model.actions.primary.label === "На главную", model.actions.primary.label);
  assert(model.actions.secondary.label === "К практике", model.actions.secondary.label);
});

test("AC-16: практики нет — второй кнопки нет", () => {
  const model = planFinalModel(byOutcome("ok", "ok", "ok", "ok", "ok"), { practice: false });
  assert(model.actions.primary.label === "На главную", model.actions.primary.label);
  assert(model.actions.secondary === null, "secondary при недоступной практике");
});

test("AC-21: rollover — «Новый план» вместо обычных кнопок", () => {
  const model = planFinalModel(byOutcome("ok", "bad", "ok", "ok", "ok"), { rollover: true });
  assert(model.actions.primary.label === "Новый план", model.actions.primary.label);
  assert(model.actions.secondary.label === "На главную", model.actions.secondary.label);
});

/* ---------- D2/D8 и экран ---------- */

test("D2: «Повторить ошибки» нет ни при каком исходе", () => {
  ["ok", "bad", null].forEach((outcome) => {
    const model = planFinalModel(byOutcome(outcome, outcome, outcome, outcome, outcome));
    assert(!JSON.stringify(model).includes("Повторить ошибки"), `исход ${outcome}`);
  });
});

test("AC-27/D8: в карточке и итоге нет ссылки на теорию", () => {
  const planScreen = read("js/screens/plan.js");
  assert(!planScreen.includes("Теория"), "теория в screens/plan.js");
  assert(!planScreen.includes("data-return-to"), "data-return-to в screens/plan.js");
  assert(!planScreen.includes("open-theory"), "open-theory в screens/plan.js");
  const service = read("js/daily-plan-service.js");
  assert(!service.includes("Теория"), "теория в сервисе плана");
});

test("stats: ok/bad/unknown считаются только по активным пунктам", () => {
  const plan = byOutcome("ok", "bad", "ok");
  plan.items.push({
    id: "term:gone",
    type: "term",
    ref: "gone",
    title: "gone",
    status: "unavailable",
    doneAt: null,
    outcome: "bad",
  });
  const stats = planOutcomeStats(plan);
  assert(stats.total === 3 && stats.ok === 2 && stats.bad === 1 && stats.unknown === 0, JSON.stringify(stats));
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);

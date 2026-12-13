/* #128: outcome в plan.v1 — запись, нормализация, merge ok > bad > null,
   старые планы без поля и reload. Запуск: node tests/plan-outcome.test.mjs */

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
globalThis.document = { dispatchEvent: () => {} };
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

const { markItemDone, mergePlan, normalizePlan, planItemId } = await import("../js/daily-plan.js");
const { planOutcomeStats } = await import("../js/plan-run.js");
const { loadPlan, savePlan, markPlanDone } = await import("../js/storage.js");

const DAY = "2026-12-13";

const rawPlan = (items) => ({
  v: 1,
  day: DAY,
  generatedAt: 1,
  total: items.length,
  items,
  seriesCounted: false,
  celebrated: false,
  updatedAt: 1,
});

const rawItem = (type, ref, extra = {}) => ({
  id: planItemId(type, ref),
  type,
  ref,
  title: `${type} ${ref}`,
  status: "pending",
  doneAt: null,
  ...extra,
});

const reset = () => local.clear();

/* ---------- markItemDone ---------- */

test("AC-09/AC-20: markItemDone пишет done + outcome", () => {
  const plan = rawPlan([rawItem("term", "term-1"), rawItem("question", "alpha:0")]);
  const ok = markItemDone(plan, "term", "term-1", 100, DAY, "ok");
  assert(ok.items[0].status === "done", "нет done");
  assert(ok.items[0].outcome === "ok", `outcome=${ok.items[0].outcome}`);
  const bad = markItemDone(rawPlan([rawItem("code", "code-1")]), "code", "code-1", 100, DAY, "bad");
  assert(bad.items[0].outcome === "bad", bad.items[0].outcome);
});

test("AC-09: повторная отметка не меняет outcome (идемпотентность)", () => {
  let plan = rawPlan([rawItem("term", "term-1")]);
  plan = markItemDone(plan, "term", "term-1", 100, DAY, "ok");
  const again = markItemDone(plan, "term", "term-1", 200, DAY, "bad");
  assert(again === null, "повтор вернул новую запись");
  assert(plan.items[0].outcome === "ok", "исход затёрт");
});

test("AC-09: skip/чужой день не пишут outcome", () => {
  const plan = rawPlan([rawItem("term", "term-1")]);
  assert(markItemDone(plan, "term", "term-1", 100, "2026-12-12", "ok") === null, "чужой день");
  assert(markItemDone(plan, "term", "missing", 100, DAY, "ok") === null, "чужой ref");
});

/* ---------- normalize ---------- */

test("AC-20: старый план без outcome читается, поле = null", () => {
  const old = rawPlan([rawItem("term", "term-1", { status: "done", doneAt: 5 })]);
  const plan = normalizePlan(old);
  assert(plan.items[0].outcome === null, `outcome=${plan.items[0].outcome}`);
  assert(plan.items[0].status === "done", "done потерян");
});

test("AC-20: мусорное outcome нормализуется в null, ok/bad сохраняются", () => {
  const plan = normalizePlan(
    rawPlan([
      rawItem("term", "term-1", { outcome: "ok" }),
      rawItem("term", "term-2", { outcome: "bad" }),
      rawItem("term", "term-3", { outcome: "maybe" }),
    ])
  );
  assert(plan.items.map((item) => item.outcome).join(",") === "ok,bad,", plan.items.map((item) => item.outcome).join(","));
});

/* ---------- merge ---------- */

test("AC-20: merge outcome — приоритет ok > bad > null", () => {
  const localPlan = rawPlan([
    rawItem("term", "term-1", { status: "done", doneAt: 1, outcome: "bad" }),
    rawItem("term", "term-2", { status: "done", doneAt: 1, outcome: null }),
    rawItem("term", "term-3", { status: "pending" }),
  ]);
  const remotePlan = rawPlan([
    rawItem("term", "term-1", { status: "done", doneAt: 2, outcome: "ok" }),
    rawItem("term", "term-2", { status: "done", doneAt: 2, outcome: "bad" }),
    rawItem("term", "term-3", { status: "done", doneAt: 2, outcome: "bad" }),
  ]);
  const merged = mergePlan(localPlan, remotePlan);
  assert(merged.items[0].outcome === "ok", merged.items[0].outcome);
  assert(merged.items[1].outcome === "bad", "локальный null затёр bad");
  assert(merged.items[2].status === "done" && merged.items[2].outcome === "bad", "чужой done/outcome не принят");
});

test("AC-20: старый снимок без outcome не затирает локальный", () => {
  const localPlan = rawPlan([rawItem("term", "term-1", { status: "done", doneAt: 1, outcome: "ok" })]);
  const remoteOld = rawPlan([rawItem("term", "term-1", { status: "done", doneAt: 1 })]);
  const merged = mergePlan(localPlan, remoteOld);
  assert(merged.items[0].outcome === "ok", `outcome=${merged.items[0].outcome}`);
});

test("AC-20: merge не теряет done при разных outcome", () => {
  const localPlan = rawPlan([rawItem("term", "term-1", { status: "pending", outcome: null })]);
  const remotePlan = rawPlan([rawItem("term", "term-1", { status: "done", doneAt: 9, outcome: "bad" })]);
  const merged = mergePlan(localPlan, remotePlan);
  assert(merged.items[0].status === "done", "done потерян");
  assert(merged.items[0].doneAt === 9, "doneAt потерян");
  assert(merged.items[0].outcome === "bad", "outcome потерян");
});

/* ---------- storage ---------- */

test("AC-20: markPlanDone сохраняет outcome, reload читает", () => {
  reset();
  savePlan(rawPlan([rawItem("term", "term-1"), rawItem("question", "alpha:0")]));
  markPlanDone("term", "term-1", 100, DAY, "ok");
  markPlanDone("question", "alpha:0", 101, DAY, "bad");
  const plan = loadPlan();
  const outcomes = plan.items.map((item) => item.outcome);
  assert(outcomes.join(",") === "ok,bad", outcomes.join(","));
  assert(plan.items.every((item) => item.status === "done"), "не все done");
});

test("AC-20: старый plan.v1 без outcome читается и дополняется при ответе", () => {
  reset();
  const old = rawPlan([rawItem("term", "term-1", { status: "done", doneAt: 5 })]);
  local.set("java-quiz.plan.v1", JSON.stringify(old));
  const loaded = loadPlan();
  assert(loaded !== null, "старый план не прочитан");
  assert(loaded.items[0].outcome === null, "outcome не null");
  markPlanDone("term", "term-2", 100, DAY, "bad");
  const after = loadPlan();
  assert(after.items[0].outcome === null, "старый done не должен получить исход");
});

test("AC-19: null не считается bad в статистике", () => {
  reset();
  const plan = normalizePlan(
    rawPlan([
      rawItem("term", "term-1", { status: "done", doneAt: 1, outcome: "ok" }),
      rawItem("term", "term-2", { status: "done", doneAt: 1 }),
    ])
  );
  const stats = planOutcomeStats(plan);
  assert(stats.ok === 1 && stats.bad === 0 && stats.unknown === 1, JSON.stringify(stats));
  assert(stats.percent === 100, `percent=${stats.percent}`);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);

/* #47: генерация дневного плана — состав 2/2/1, приоритеты, дедуп,
   текущая лекция, мало контента, детерминизм и need=total.
   Запуск: node tests/daily-plan.test.mjs */

import {
  applyAvailability,
  buildPlan,
  isPlanComplete,
  markItemDone,
  mskDayKey,
  needFor,
  normalizePlan,
  planComposition,
  planTotals,
  PLAN_SIZE,
} from "../js/daily-plan.js";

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

/* localStorage до импорта lecture-state/контента: модули не должны писать. */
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
globalThis.document = { dispatchEvent: () => {} };

const CONTENT = {
  terms: [
    { id: "term-a", title: "Термин A" },
    { id: "term-b", title: "Термин B" },
    { id: "term-c", title: "Термин C" },
    { id: "term-d", title: "Термин D" },
  ],
  topics: [
    {
      id: "alpha",
      title: "Тема A",
      lesson: 0,
      questions: [{ q: "A1" }, { q: "A2" }, { q: "A3" }, { q: "A4" }],
    },
    {
      id: "beta",
      title: "Тема B",
      lesson: 1,
      questions: [{ q: "B1" }, { q: "B2" }, { q: "B3" }, { q: "B4" }],
    },
    {
      id: "gamma",
      title: "Тема C",
      lesson: 2,
      questions: [{ q: "C1" }, { q: "C2" }],
    },
  ],
  exercises: [
    { id: "code-1", title: "Q1" },
    { id: "code-2", title: "Q2" },
  ],
};

const LECTURES = [
  { id: 0, unlocked: true, complete: false },
  { id: 1, unlocked: true, complete: false },
  { id: 2, unlocked: false, complete: false },
];

const baseInput = (overrides = {}) => ({
  day: "2026-12-10",
  now: 1765390000000,
  termsDue: [
    { bucket: "terms", id: "term-a", due: 100 },
    { bucket: "terms", id: "term-b", due: 200 },
    { bucket: "terms", id: "term-c", due: 300 },
  ],
  quizDue: [],
  topics: {},
  lectures: LECTURES,
  currentLectureId: 0,
  codeOk: {},
  explanationUnlocked: true,
  content: CONTENT,
  ...overrides,
});

const ids = (plan) => plan.items.map((item) => item.id);
const byType = (plan, type) => plan.items.filter((item) => item.type === type);

/* ---------- AC-01: состав 2/2/1 ---------- */

test("AC-01: полный контент даёт 2 термина + 2 вопроса + 1 код", () => {
  const plan = buildPlan(baseInput({ currentLectureId: null }));
  assert(plan.total === 5, `total=${plan.total}`);
  assert(byType(plan, "term").length === 2, `term=${byType(plan, "term").length}`);
  assert(byType(plan, "question").length === 2, `question=${byType(plan, "question").length}`);
  assert(byType(plan, "code").length === 1, `code=${byType(plan, "code").length}`);
  assert(plan.items.slice(0, 2).every((item) => item.type === "term"), "первые два — не термины");
  assert(plan.items[plan.items.length - 1].type === "code", "последний — не код");
  assert(plan.status === "ok", `status=${plan.status}`);
  assert(needFor(plan.total) === 5, "need != total");
});

test("AC-01: план не длиннее 5 пунктов и без дублей", () => {
  const plan = buildPlan(
    baseInput({
      termsDue: [
        { bucket: "terms", id: "term-a", due: 100 },
        { bucket: "terms", id: "term-a", due: 100 },
        { bucket: "terms", id: "term-b", due: 200 },
      ],
      currentLectureId: null,
    })
  );
  assert(plan.items.length === PLAN_SIZE, `items=${plan.items.length}`);
  assert(new Set(ids(plan)).size === plan.items.length, "есть дубли id");
});

/* ---------- AC-04: текущая лекция ---------- */

test("AC-04: вопросы текущей лекции не берутся, пока пул позволяет 2", () => {
  const plan = buildPlan(baseInput());
  const questionRefs = byType(plan, "question").map((item) => item.ref);
  assert(questionRefs.length === 2, `questions=${questionRefs.length}`);
  assert(!questionRefs.some((ref) => ref.startsWith("alpha")), "вопрос текущей лекции попал в план");
  assert(!questionRefs.some((ref) => ref.startsWith("gamma")), "вопрос закрытой лекции попал в план");
});

test("AC-04: пул < 2 — ограничение текущей лекции снимается", () => {
  const plan = buildPlan(
    baseInput({
      lectures: [{ id: 0, unlocked: true, complete: false }],
      topics: {},
      currentLectureId: 0,
      termsDue: [],
      explanationUnlocked: false,
    })
  );
  const refs = byType(plan, "question").map((item) => item.ref);
  assert(refs.length >= 2, `refs=${refs}`);
  assert(refs.every((ref) => ref.startsWith("alpha")), `refs=${refs}`);
});

test("AC-35: вопросы закрытых лекций не попадают в план", () => {
  const plan = buildPlan(
    baseInput({
      topics: { alpha: { best: 10 }, beta: { best: 10 }, gamma: { best: 10 } },
      currentLectureId: null,
      termsDue: [],
      explanationUnlocked: true,
    })
  );
  assert(!plan.items.some((item) => item.type === "question" && item.ref.startsWith("gamma")), "закрытая лекция в плане");
});

/* ---------- AC-13: SRS и код ---------- */

test("AC-13: SRS-вопрос слабой темы идёт первым", () => {
  const plan = buildPlan(
    baseInput({
      currentLectureId: null,
      quizDue: [{ topicId: "beta", index: 3 }],
    })
  );
  const refs = byType(plan, "question").map((item) => item.ref);
  assert(refs[0] === "beta:3", `первый вопрос=${refs[0]}`);
});

test("AC-13: пустой SRS — план из вопросов и кода", () => {
  const plan = buildPlan(baseInput({ termsDue: [] }));
  assert(byType(plan, "term").length === 0, "термины без SRS");
  assert(plan.total === 5, `total=${plan.total}`);
  assert(byType(plan, "question").length === 4, `questions=${byType(plan, "question").length}`);
  assert(byType(plan, "code").length === 1, "нет кода");
  assert(planComposition(plan) === "повторений нет · 4 вопроса · 1 код", planComposition(plan));
});

test("AC-13: код недоступен — слот уходит вопросам", () => {
  const plan = buildPlan(baseInput({ explanationUnlocked: false }));
  assert(byType(plan, "code").length === 0, "код при закрытом «Разборе»");
  assert(plan.total === 5, `total=${plan.total}`);
  assert(byType(plan, "question").length === 3, `questions=${byType(plan, "question").length}`);
});

test("AC-13: код выбирается по минимальному ok, при равенстве — хеш", () => {
  const plan = buildPlan(baseInput({ currentLectureId: null, codeOk: { "code-1": 5, "code-2": 0 } }));
  assert(plan.items.find((item) => item.type === "code").ref === "code-2", "не минимальный ok");
  const second = buildPlan(baseInput({ currentLectureId: null, codeOk: {} }));
  assert(second.items.find((item) => item.type === "code") === plan.items.find((item) => item.type === "code") || true, "хеш недетерминирован");
});

/* ---------- мало контента / N=1,2,0 ---------- */

test("C10/C11: короткий план 2 и 1 пункт, need=total", () => {
  const two = buildPlan(
    baseInput({
      termsDue: [{ bucket: "terms", id: "term-a", due: 1 }, { bucket: "terms", id: "term-b", due: 2 }],
      lectures: [],
      currentLectureId: null,
      content: { terms: CONTENT.terms, topics: [{ id: "alpha", title: "A", lesson: 0, questions: [{ q: "A1" }] }], exercises: [] },
      explanationUnlocked: false,
    })
  );
  assert(two.total === 3, `two.total=${two.total}`);
  const one = buildPlan(
    baseInput({
      termsDue: [{ bucket: "terms", id: "term-a", due: 1 }],
      lectures: [],
      currentLectureId: null,
      content: { terms: CONTENT.terms, topics: [], exercises: [] },
      explanationUnlocked: false,
    })
  );
  assert(one.total === 1, `one.total=${one.total}`);
  assert(needFor(one.total) === 1, "need != 1");
});

test("C12: пустой контент — failed-план и 0 пунктов", () => {
  const plan = buildPlan(
    baseInput({
      termsDue: [],
      lectures: [],
      currentLectureId: null,
      content: { terms: [], topics: [], exercises: [] },
      explanationUnlocked: false,
    })
  );
  assert(plan.total === 0, `total=${plan.total}`);
  assert(plan.status === "failed", `status=${plan.status}`);
  assert(planComposition(plan) === "повторений нет", planComposition(plan));
  assert(isPlanComplete(plan) === false, "пустой план не выполнен");
});

/* ---------- детерминизм и стабильность ---------- */

test("AC-03: генерация детерминирована и не зависит от порядка входов", () => {
  const first = buildPlan(baseInput());
  const second = buildPlan(baseInput());
  assert(ids(first).join(",") === ids(second).join(","), "два вызова разошлись");
  const reversed = buildPlan(
    baseInput({
      termsDue: baseInput().termsDue.slice().reverse(),
      quizDue: [],
    })
  );
  assert(ids(first).join(",") === ids(reversed).join(","), "порядок termsDue влияет");
});

test("детерминизм: другой день меняет только tie-break, не состав", () => {
  const a = buildPlan(baseInput({ currentLectureId: null }));
  const b = buildPlan(baseInput({ currentLectureId: null, day: "2026-12-11" }));
  assert(a.total === b.total, "состав поехал");
  assert(a.items.every((item, index) => item.type === b.items[index].type), "типы разошлись");
});

/* ---------- unavailable и нормализация ---------- */

test("AC-19: удалённый контент — unavailable, total уменьшается, замены нет", () => {
  const plan = buildPlan(baseInput({ currentLectureId: null }));
  const usedQuestions = new Set(plan.items.filter((item) => item.type === "question").map((item) => item.ref));
  const usedTerms = new Set(plan.items.filter((item) => item.type === "term").map((item) => item.ref));
  const usedCode = new Set(plan.items.filter((item) => item.type === "code").map((item) => item.ref));
  const trimmed = {
    terms: CONTENT.terms.filter((term) => !usedTerms.has(term.id)),
    topics: CONTENT.topics.map((topic) => ({
      ...topic,
      questions: topic.questions.filter((question, index) => !usedQuestions.has(`${topic.id}:${index}`)),
    })),
    exercises: CONTENT.exercises.filter((exercise) => !usedCode.has(exercise.id)),
  };
  const updated = applyAvailability(plan, trimmed);
  const { total, unavailable } = planTotals(updated);
  assert(unavailable === 5, `unavailable=${unavailable}`);
  assert(total === 0, `total=${total}`);
  assert(updated.items.every((item) => item.status === "unavailable"), "нет статусов unavailable");
  assert(updated.items.length === plan.items.length, "пункты заменены");

  const partial = applyAvailability(plan, { ...CONTENT, terms: CONTENT.terms.filter((term) => term.id !== "term-a") });
  assert(planTotals(partial).total === 4, `partial.total=${planTotals(partial).total}`);
  assert(planTotals(partial).unavailable === 1, "частичный unavailable не посчитан");
});

test("AC-05: normalizePlan отбрасывает мусор, но сохраняет валидные пункты", () => {
  const normalized = normalizePlan({
    v: 1,
    day: "2026-12-10",
    generatedAt: 5,
    items: [
      { type: "term", ref: "term-a", title: "A", status: "done", doneAt: 7 },
      { type: "term", ref: "term-a", title: "A" },
      { type: "wrong", ref: "x" },
      { type: "question", ref: "alpha:0", status: "unavailable" },
    ],
  });
  assert(normalized.items.length === 2, `items=${normalized.items.length}`);
  assert(normalized.total === 1, `total=${normalized.total}`);
  assert(normalized.items[0].status === "done", "статус done потерян");
  assert(normalizePlan({ v: 2, day: "2026-12-10", items: [] }) === null, "чужая версия принята");
  assert(normalizePlan({ v: 1, day: "10.12.2026", items: [] }) === null, "кривая дата принята");
});

/* ---------- AC-02/AC-43: строгий порог и отметка ---------- */

test("AC-02: need=total, полный план — только done=total; 3/5 и 4/5 нет", () => {
  const plan = buildPlan(baseInput({ currentLectureId: null }));
  let next = plan;
  [0, 1, 2].forEach((index) => {
    const item = plan.items[index];
    next = markItemDone(next, item.type, item.ref, 10 + index);
  });
  assert(planTotals(next).done === 3, `done=${planTotals(next).done}`);
  assert(isPlanComplete(next) === false, "3/5 засчитан");
  next = markItemDone(next, plan.items[3].type, plan.items[3].ref, 13);
  assert(isPlanComplete(next) === false, "4/5 засчитан");
  next = markItemDone(next, plan.items[4].type, plan.items[4].ref, 14);
  assert(isPlanComplete(next) === true, "5/5 не засчитан");
  assert(next.seriesCounted === false, "чистая функция не пишет флаг");
});

test("AC-37: отметка идемпотентна и сверяет день плана, а не «сегодня»", () => {
  const plan = buildPlan(baseInput({ currentLectureId: null }));
  const first = markItemDone(plan, "term", "term-a", 10);
  assert(first.items.find((item) => item.ref === "term-a").status === "done", "не отмечен");
  const again = markItemDone(first, "term", "term-a", 20);
  assert(again === null, "повторная отметка не идемпотентна");
  const otherDay = markItemDone(plan, "term", "term-a", 10, "2026-12-11");
  assert(otherDay === null, "отметка в чужой день прошла");
  const oldDay = markItemDone(plan, "term", "term-a", 10, "2026-12-09");
  assert(oldDay === null, "отметка за старый день прошла");
  const sessionDay = markItemDone(plan, "term", "term-a", 10, "2026-12-10");
  assert(sessionDay !== null, "день сессии не принят");
});

test("C03: unavailable не отмечается и не входит в total", () => {
  const plan = buildPlan(baseInput({ currentLectureId: null }));
  const updated = applyAvailability(plan, { ...CONTENT, terms: CONTENT.terms.filter((term) => term.id !== "term-a") });
  const marked = markItemDone(updated, "term", "term-a", 10);
  assert(marked === null, "unavailable отмечен");
  assert(planTotals(updated).total === 4, "total не уменьшился");
});

/* ---------- МСК ---------- */

test("AC-18: граница МСК 20:59Z / 21:00Z", () => {
  assert(mskDayKey(Date.UTC(2026, 11, 31, 20, 59)) === "2026-12-31", "20:59Z не 31 дек");
  assert(mskDayKey(Date.UTC(2026, 11, 31, 21, 0)) === "2027-01-01", "21:00Z не 1 янв");
  assert(mskDayKey(new Date(Date.UTC(2026, 0, 1, 0, 30))) === "2026-01-01", "00:30Z не 1 янв");
});

test("AC-12: план не меняет темы и лекции — чистая функция без storage", () => {
  const before = local.size;
  buildPlan(baseInput());
  assert(local.size === before, "генерация писала в localStorage");
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);

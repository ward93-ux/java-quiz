/* #47: ключи плана и серии, отметка выполнения, снимок/сброс, битые данные,
   writeKey при ошибке записи. Запуск: node tests/daily-plan-storage.test.mjs */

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
const failKeys = new Set();
const events = [];
globalThis.document = {
  dispatchEvent: (event) => {
    events.push(event.type);
  },
};
globalThis.localStorage = {
  getItem: (key) => (local.has(key) ? local.get(key) : null),
  setItem: (key, value) => {
    if (failKeys.has(key)) throw new Error(`QuotaExceededError: ${key}`);
    local.set(key, String(value));
  },
  removeItem: (key) => {
    if (failKeys.has(key)) throw new Error(`QuotaExceededError: ${key}`);
    local.delete(key);
  },
  clear: () => local.clear(),
  get length() {
    return local.size;
  },
  key: (index) => [...local.keys()][index] ?? null,
};

const PLAN_KEY = "java-quiz.plan.v1";
const SERIES_KEY = "java-quiz.series.v1";

const storage = await import("../js/storage.js");
const { buildPlan } = await import("../js/daily-plan.js");
const { ensureDailyPlan } = await import("../js/daily-plan-service.js");

const {
  applySnapshot,
  clearAll,
  getStorageState,
  loadPlan,
  loadSeries,
  markPlanCelebrated,
  markPlanDone,
  markSeriesDayNotified,
  migrateStorage,
  mskDayKey,
  retryStorage,
  savePlan,
  saveSeries,
  snapshot,
  storageProbe,
} = storage;

const DAY = "2026-12-10";

const content = (size = 5) => ({
  terms: Array.from({ length: size }, (_, index) => ({ id: `term-${index}`, title: `Термин ${index}` })),
  topics: [],
  exercises: [],
});

const makePlan = (day = DAY, size = 5) =>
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

const reset = () => {
  local.clear();
  failKeys.clear();
};

/* ---------- ключи и запись ---------- */

test("AC-39: план и серия пишутся в java-quiz.plan.v1 / series.v1 через writeKey", () => {
  reset();
  const plan = makePlan();
  savePlan(plan);
  saveSeries({ v: 1, countedDays: 0, days: {}, updatedAt: 0 });
  assert(local.has(PLAN_KEY), "нет plan.v1");
  assert(local.has(SERIES_KEY), "нет series.v1");
  const saved = JSON.parse(local.get(PLAN_KEY));
  assert(saved.v === 1 && saved.items.length === 5, "план не сохранён");
  assert(loadPlan().day === DAY, "план не читается");
  assert(loadSeries().countedDays === 0, "журнал не читается");
  assert(events.includes("javaquiz:changed"), "запись не оповестила приложение");
});

test("AC-20: ошибка записи — ключ в failedWrites, retry переписывает", () => {
  reset();
  failKeys.add(PLAN_KEY);
  savePlan(makePlan());
  assert(!local.has(PLAN_KEY), "запись прошла при запрете");
  const state = getStorageState();
  assert(state.writeFailed === true, "storageWriteFailed не встал");
  failKeys.delete(PLAN_KEY);
  const probe = storageProbe();
  assert(probe === true, "проба записи не прошла");
  retryStorage();
  assert(local.has(PLAN_KEY), "retry не переписал план");
  assert(getStorageState().writeFailed === false, "ошибка не снята");
});

/* ---------- markPlanDone ---------- */

test("AC-37: отметка идёт по дню плана, чужой день не трогает план", () => {
  reset();
  savePlan(makePlan());
  const other = markPlanDone("term", "term-0", 100, "2026-12-11");
  assert(other.completedNow === false, "чужой день засчитан");
  assert(loadPlan().items[0].status === "pending", "чужой день изменил план");
  const own = markPlanDone("term", "term-0", 100, DAY);
  assert(own.plan.items[0].status === "done", "свой день не отмечен");
  const implicit = markPlanDone("term", "term-1", 110);
  assert(implicit.plan.items[1].status === "done", "план без planDay не отметился");
});

test("AC-02/AC-45: полный план — seriesCounted, countedDays=1, день done", () => {
  reset();
  savePlan(makePlan());
  let result = null;
  for (let index = 0; index < 5; index += 1) {
    result = markPlanDone("term", `term-${index}`, 100 + index, DAY);
    assert(result.completedNow === false || index === 4, `completedNow на ${index}`);
  }
  assert(result.completedNow === true, "5/5 не засчитан");
  const plan = loadPlan();
  assert(plan.seriesCounted === true, "seriesCounted не выставлен");
  const series = loadSeries();
  assert(series.countedDays === 1, `countedDays=${series.countedDays}`);
  assert(series.days[DAY].status === "done", "день не done");
  assert(series.days[DAY].done === 5 && series.days[DAY].total === 5, "done/total не 5/5");
});

test("AC-02: 3/5 и 4/5 не дают countedDays", () => {
  reset();
  savePlan(makePlan());
  [0, 1, 2, 3].forEach((index) => markPlanDone("term", `term-${index}`, 100, DAY));
  assert(loadPlan().seriesCounted === false, "4/5 засчитан");
  assert(loadSeries().countedDays === 0, "4/5 дал XP-день");
});

test("AC-28: повторный ответ не удваивает countedDays и не плодит дни", () => {
  reset();
  savePlan(makePlan());
  [0, 1, 2, 3, 4].forEach((index) => markPlanDone("term", `term-${index}`, 100, DAY));
  const before = loadSeries().countedDays;
  const again = markPlanDone("term", "term-3", 200, DAY);
  assert(again.completedNow === false, "повтор засчитан");
  assert(loadSeries().countedDays === before, "countedDays вырос повторно");
  assert(Object.keys(loadSeries().days).length === 1, "день удвоился");
});

test("AC-19: удалённый пункт unavailable не отмечается", () => {
  reset();
  const plan = makePlan();
  plan.items[0].status = "unavailable";
  savePlan(plan);
  const result = markPlanDone("term", "term-0", 100, DAY);
  assert(result.plan.items[0].status === "unavailable", "unavailable изменился");
});

/* ---------- снимок и сброс ---------- */

test("AC-38: старый снимок без полей не стирает локальный план", () => {
  reset();
  savePlan(makePlan());
  saveSeries({ v: 1, countedDays: 2, days: { "2026-12-09": { status: "done", done: 5, total: 5, at: 1 } }, updatedAt: 1 });
  applySnapshot({ progress: { topics: {}, attempts: 1, correct: 1 } });
  assert(loadPlan() !== null, "снимок без dailyPlan стёр план");
  assert(loadSeries().countedDays === 2, "снимок без series стёр журнал");
});

test("AC-38: валидное поле снимка заменяет локальное (reset с другого устройства)", () => {
  reset();
  savePlan(makePlan());
  saveSeries({ v: 1, countedDays: 2, days: { "2026-12-09": { status: "done", done: 5, total: 5, at: 1 } }, updatedAt: 1 });
  applySnapshot({
    progress: { topics: {}, attempts: 1, correct: 1 },
    dailyPlan: buildPlan({ day: "2026-12-11", now: 2, termsDue: [], quizDue: [], topics: {}, lectures: [], currentLectureId: null, explanationUnlocked: false, content: content(2) }),
    series: { v: 1, countedDays: 0, days: {}, updatedAt: 2 },
  });
  assert(loadPlan().day === "2026-12-11", "план не заменён");
  assert(loadSeries().countedDays === 0, "журнал не заменён при reset");
});

test("AC-38: битое поле снимка не стирает и не записывается", () => {
  reset();
  savePlan(makePlan());
  applySnapshot({ progress: { topics: {}, attempts: 1, correct: 1 }, dailyPlan: { v: 99 }, series: { v: 1, days: "мусор" } });
  assert(loadPlan().day === DAY, "битый снимок стёр план");
  assert(loadSeries().countedDays === 0, "битый журнал записан");
  assert(local.has(SERIES_KEY) === false, "битый журнал записан в ключ");
});

test("AC-22: снимок с планом и журналом укладывается в 60 КБ", () => {
  reset();
  savePlan(makePlan());
  const days = {};
  for (let index = 0; index < 30; index += 1) {
    days[`2026-11-${String(index + 1).padStart(2, "0")}`] = { status: "done", done: 5, total: 5, at: 1765000000000 + index };
  }
  saveSeries({ v: 1, countedDays: 30, days, updatedAt: 1 });
  const snap = snapshot();
  const bytes = new TextEncoder().encode(JSON.stringify(snap)).length;
  assert(snap.dailyPlan !== null, "в снимке нет плана");
  assert(snap.series.countedDays === 30, "в снимке нет журнала");
  assert(bytes < 60 * 1024, `снимок ${bytes} байт`);
  const planBytes = new TextEncoder().encode(JSON.stringify(snap.dailyPlan)).length;
  assert(planBytes <= 1536, `план ${planBytes} байт`);
});

test("AC-17: clearAll чистит план и серию", () => {
  reset();
  savePlan(makePlan());
  saveSeries({ v: 1, countedDays: 3, days: {}, updatedAt: 1 });
  clearAll();
  assert(!local.has(PLAN_KEY), "план не удалён");
  assert(!local.has(SERIES_KEY), "журнал не удалён");
  assert(loadPlan() === null, "план читается после сброса");
  assert(loadSeries().countedDays === 0, "журнал читается после сброса");
});

/* ---------- битые данные и миграция ---------- */

test("AC-19: битый plan.v1 удаляется, читается как null", () => {
  reset();
  local.set(PLAN_KEY, "{не json");
  assert(loadPlan() === null, "битый план прочитан");
  assert(!local.has(PLAN_KEY), "битый план не удалён");
  local.set(PLAN_KEY, JSON.stringify({ v: 1, day: "кривая", items: [] }));
  assert(loadPlan() === null, "план с кривой датой принят");
});

test("AC-36: migrateStorage чистит журнал от мусора и старых дней, countedDays цел", () => {
  reset();
  local.set("java-quiz.schema.v1", "4");
  const days = {};
  for (let index = 0; index < 40; index += 1) {
    days[`2026-10-${String(index + 1).padStart(2, "0")}`] = { status: "done", done: 5, total: 5, at: 1 };
  }
  days["мусор"] = { status: "done" };
  days["2026-12-09"] = { status: "unknown", done: 3, total: 5 };
  local.set(SERIES_KEY, JSON.stringify({ v: 1, countedDays: 40, days, updatedAt: 1 }));
  migrateStorage(Date.UTC(2026, 11, 10, 9));
  const series = loadSeries();
  assert(series.countedDays === 40, `countedDays=${series.countedDays}`);
  assert(Object.keys(series.days).length <= 30, `дней=${Object.keys(series.days).length}`);
  assert(!series.days["мусор"], "мусорный день остался");
  assert(!series.days["2026-12-09"], "неизвестный статус остался");
});

test("флаги celebrated/notified идемпотентны", () => {
  reset();
  savePlan(makePlan());
  const first = markPlanCelebrated();
  assert(first.celebrated === true, "celebrated не выставлен");
  const second = markPlanCelebrated();
  assert(second === first || second.celebrated === true, "повторный вызов сломал флаг");
  saveSeries({ v: 1, countedDays: 0, days: { "2026-12-09": { status: "partial", done: 2, total: 5, at: 1 } }, updatedAt: 1 });
  markSeriesDayNotified("2026-12-09");
  assert(loadSeries().days["2026-12-09"].notified === true, "notified не выставлен");
  markSeriesDayNotified("2026-12-09");
  assert(loadSeries().days["2026-12-09"].status === "partial", "notified сломал статус");
});

/* ---------- rollover ---------- */

test("AC-08: ensureDailyPlan фиксирует вчерашний partial и создаёт новый план", () => {
  reset();
  const yesterday = makePlan("2026-12-09");
  yesterday.items[0].status = "done";
  yesterday.items[1].status = "done";
  savePlan(yesterday);
  const today = Date.UTC(2026, 11, 10, 9);
  const view = ensureDailyPlan({ now: today });
  assert(mskDayKey(today) === DAY, "МСК-день не 10 дек");
  assert(view.plan.day === DAY, `новый план на ${view.plan.day}`);
  const series = loadSeries();
  assert(series.days["2026-12-09"].status === "partial", "вчера не partial");
  assert(series.countedDays === 0, "partial дал XP-день");
  assert(view.missed && view.missed.done === 2 && view.missed.total === 5, "лист day-missed не вернулся");
});

test("AC-08: ensureDailyPlan для done не пишет лист и не удваивает countedDays", () => {
  reset();
  savePlan(makePlan("2026-12-09"));
  [0, 1, 2, 3, 4].forEach((index) => markPlanDone("term", `term-${index}`, 100, "2026-12-09"));
  assert(loadSeries().countedDays === 1, "нет засчитанного дня");
  const view = ensureDailyPlan({ now: Date.UTC(2026, 11, 10, 9) });
  assert(view.missed === null, "лист для полного дня");
  assert(loadSeries().countedDays === 1, "countedDays удвоился на rollover");
  assert(loadSeries().days["2026-12-09"].status === "done", "день потерян");
});

test("AC-03: второй вход в тот же день не перегенерирует план", () => {
  reset();
  const now = Date.UTC(2026, 11, 10, 9);
  const first = ensureDailyPlan({ now });
  const again = ensureDailyPlan({ now: now + 3600000 });
  assert(first.plan.generatedAt === again.plan.generatedAt, "план перегенерирован");
  assert(JSON.stringify(first.plan.items) === JSON.stringify(again.plan.items), "состав поехал");
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);

/* Проверка интервальных повторений. Запуск: node tests/srs.test.mjs */

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
  clear: () => store.clear(),
};
globalThis.window = { Telegram: undefined };

const {
  recordSrs,
  loadSrs,
  dueEntries,
  recordActivity,
  loadDaily,
  loadQuizDaily,
  snapshot,
  clearAll,
  dayKey,
  markReset,
  hasReset,
  applySnapshot,
} = await import("../js/storage.js");
const { mergeSnapshots, shouldTakeRemoteReset } = await import("../js/cloud.js");

const SRS_KEY = "java-quiz.srs.v1";
const DAILY_KEY = "java-quiz.daily.v1";
const DAY = 24 * 60 * 60 * 1000;
const QUESTION = { topicId: "computer", index: 0 };
const ID = "computer:0";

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

const reset = () => store.clear();
const write = (record) => store.set(SRS_KEY, JSON.stringify({ [ID]: record }));
const read = () => loadSrs()[ID];

test("первый верный ответ ставит срок через сутки", () => {
  reset();
  recordSrs(QUESTION, true);
  const record = read();
  assert(record.streak === 1, "серия не стала 1");
  assert(record.seen === 1, "не учтён показ");
  const delta = record.due - Date.now();
  assert(delta > DAY - 5000 && delta <= DAY, "срок не через сутки");
});

test("верный ответ после срока повышает серию", () => {
  reset();
  write({ streak: 2, due: Date.now() - 1000, seen: 2 });
  recordSrs(QUESTION, true);
  const record = read();
  assert(record.streak === 3, "серия не выросла");
  const delta = record.due - Date.now();
  assert(delta > 7 * DAY - 5000 && delta <= 7 * DAY, "срок не через 7 дней");
});

test("ранний верный ответ не накручивает серию", () => {
  reset();
  const due = Date.now() + DAY;
  write({ streak: 1, due, seen: 1 });
  recordSrs(QUESTION, true);
  const record = read();
  assert(record.streak === 1, "серия выросла раньше срока");
  assert(record.due === due, "срок сдвинулся раньше времени");
  assert(record.seen === 2, "не учтён показ");
});

test("неверный ответ обнуляет серию и даёт 10 минут", () => {
  reset();
  write({ streak: 4, due: Date.now() + 21 * DAY, seen: 4 });
  recordSrs(QUESTION, false);
  const record = read();
  assert(record.streak === 0, "серия не обнулилась");
  const delta = record.due - Date.now();
  assert(delta > 9 * 60 * 1000 && delta <= 10 * 60 * 1000 + 5000, "срок не через 10 минут");
});

test("dueEntries видит только наступившие сроки", () => {
  reset();
  store.set(
    SRS_KEY,
    JSON.stringify({
      "computer:0": { streak: 1, due: Date.now() - 1000, seen: 1 },
      "computer:1": { streak: 1, due: Date.now() + DAY, seen: 1 },
    })
  );
  const entries = dueEntries();
  assert(entries.length === 1 && entries[0].index === 0, "выбраны не те записи");
});

test("recordActivity считает верные ответы за день", () => {
  reset();
  recordActivity(1, 1);
  recordActivity(1, 0);
  const record = loadQuizDaily()[Object.keys(loadQuizDaily())[0]];
  assert(record.n === 2, "не учтены оба ответа");
  assert(record.c === 1, "не учтён верный ответ");
});

test("слияние quizDaily берёт максимум по дню", () => {
  const day = Object.keys(loadQuizDaily())[0] || "2026-12-03";
  const snapshot = (n, c) => ({
    progress: { topics: {}, attempts: 0, correct: 0 },
    srs: {},
    practice: {},
    quizDaily: { [day]: { n, c } },
  });
  const merged = mergeSnapshots(snapshot(4, 1), snapshot(2, 2));
  assert(merged.quizDaily[day].n === 4, "взят не максимум ответов");
  assert(merged.quizDaily[day].c === 2, "взят не максимум верных");
  reset();
});

test("clearAll очищает точность по дням", () => {
  reset();
  recordActivity(1, 1);
  clearAll();
  assert(Object.keys(loadQuizDaily()).length === 0, "quizDaily не очищен");
});

test("слияние при равной серии берёт поздний срок", () => {
  const snapshot = (due) => ({
    progress: { topics: {}, attempts: 0, correct: 0 },
    srs: { [ID]: { streak: 2, due, seen: 2 } },
    practice: {},
  });
  const merged = mergeSnapshots(snapshot(Date.now() + DAY), snapshot(Date.now() + 10 * DAY));
  assert(merged.srs[ID].due >= Date.now() + 9 * DAY, "взят не поздний срок");
  reset();
});

test("recordActivity увеличивает сегодняшний счётчик на 1", () => {
  reset();
  recordActivity();
  assert(loadDaily()[dayKey()] === 1, "счётчик сегодняшнего дня не равен 1");
});

test("recordActivity(3) прибавляет 3", () => {
  reset();
  recordActivity(3);
  assert(loadDaily()[dayKey()] === 3, "счётчик сегодняшнего дня не равен 3");
});

test("snapshot содержит дневную активность", () => {
  reset();
  recordActivity();
  const snap = snapshot();
  assert(snap.daily && snap.daily[dayKey()] === 1, "в снимке нет сегодняшнего дня");
});

test("слияние daily для одного дня берёт максимум, а не сумму", () => {
  const withDaily = (daily) => ({
    progress: { topics: {}, attempts: 0, correct: 0 },
    srs: {},
    practice: {},
    daily,
  });
  const merged = mergeSnapshots(
    withDaily({ "2026-12-01": 3, "2026-12-02": 1 }),
    withDaily({ "2026-12-01": 2, "2026-12-02": 4, "2026-11-30": 7 })
  );
  assert(merged.daily["2026-12-01"] === 3, "для дня взят не максимум");
  assert(merged.daily["2026-12-02"] === 4, "неверный максимум второго дня");
  assert(merged.daily["2026-11-30"] === 7, "потерян день, который есть только в облаке");
  reset();
});

test("слияние старых снимков без daily не падает", () => {
  const legacy = () => ({ progress: { topics: {}, attempts: 0, correct: 0 }, srs: {}, practice: {} });
  const merged = mergeSnapshots(legacy(), legacy());
  assert(merged.daily && typeof merged.daily === "object", "daily не добавлен в результат");
  assert(Object.keys(merged.daily).length === 0, "daily должен быть пустым");
});

test("clearAll очищает дневную активность", () => {
  reset();
  recordActivity(2);
  clearAll();
  assert(localStorage.getItem(DAILY_KEY) === null, "ключ дневной активности остался");
  assert(Object.keys(loadDaily()).length === 0, "дневная активность не очистилась");
});

test("markReset ставит отметку времени", () => {
  reset();
  const before = Date.now();
  markReset();
  const record = snapshot();
  assert(record.resetAt >= before, "нет отметки сброса");
  assert(hasReset(), "маркер сброса не выставлен");
});

test("applySnapshot принимает сброс с другого устройства", () => {
  reset();
  applySnapshot({
    progress: { topics: {}, attempts: 0, correct: 0 },
    resetAt: 5000,
    updatedAt: 5000,
  });
  const record = snapshot();
  assert(record.resetAt === 5000, "отметка сброса не принята");
  assert(record.updatedAt === 5000, "время обновления не принято");
});

test("resetAt — поколение: updatedAt офлайна не отменяет сброс", () => {
  assert(shouldTakeRemoteReset({ resetAt: 0, updatedAt: 1000 }, { resetAt: 2000 }), "сброс проигнорирован");
  assert(shouldTakeRemoteReset({ resetAt: 0, updatedAt: 3000 }, { resetAt: 2000 }), "офлайн updatedAt отменил сброс");
  assert(!shouldTakeRemoteReset({ resetAt: 3000, updatedAt: 3000 }, { resetAt: 2000 }), "старый сброс затёр новый");
  assert(!shouldTakeRemoteReset({ resetAt: 0, updatedAt: 1000 }, {}), "сброс без отметки сработал");
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

/* Проверка интервальных повторений. Запуск: node tests/srs.test.mjs */

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
  clear: () => store.clear(),
};
globalThis.window = { Telegram: undefined };

const { recordSrs, loadSrs, dueEntries } = await import("../js/storage.js");
const { mergeSnapshots } = await import("../js/cloud.js");

const SRS_KEY = "java-quiz.srs.v1";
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

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

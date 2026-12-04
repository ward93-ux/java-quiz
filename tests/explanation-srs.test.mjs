/* SRS «Разбора»: отдельный ключ, интервалы, due-очередь и снимок.
   Запуск: node tests/explanation-srs.test.mjs */

import {
  EXPLANATION_TERMS,
} from "../js/explanation-content.js";
import { explanationSrsQueue } from "../js/explanation-srs-state.js";
import {
  clearAll,
  explanationSrsDue,
  explanationSrsRecord,
  loadExplanationSrs,
  snapshot,
} from "../js/storage.js";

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
globalThis.localStorage = {
  getItem: (key) => (local.has(key) ? local.get(key) : null),
  setItem: (key, value) => local.set(key, String(value)),
  removeItem: (key) => local.delete(key),
  clear: () => local.clear(),
};

const reset = () => local.clear();
const SRS_KEY = "java-quiz.explanation-srs.v1";

test("SRS: верный ответ ставит интервал 1 день", () => {
  reset();
  const before = Date.now();
  explanationSrsRecord("term", "term-001", true);
  const record = loadExplanationSrs().terms["term-001"];
  assert(record.streak === 1, `streak=${record.streak}`);
  assert(record.due >= before + 24 * 60 * 60 * 1000 - 1000, "due не через день");
});

test("SRS: ошибка ставит повтор через 10 минут", () => {
  reset();
  const before = Date.now();
  explanationSrsRecord("term", "term-001", false);
  const record = loadExplanationSrs().terms["term-001"];
  assert(record.streak === 0, `streak=${record.streak}`);
  assert(record.due >= before + 10 * 60 * 1000 - 1000, "due не через 10 минут");
});

test("SRS: просроченные элементы попадают в очередь, но не больше 12", () => {
  reset();
  const now = Date.now();
  const terms = {};
  for (const term of EXPLANATION_TERMS.slice(0, 15)) {
    terms[term.id] = { streak: 1, due: now - 1000, seen: 1 };
  }
  local.set(SRS_KEY, JSON.stringify({ v: 1, terms, code: {}, phrases: {}, updatedAt: now }));
  const due = explanationSrsDue(now);
  const queue = explanationSrsQueue(now);
  assert(due.length === 15, `due=${due.length}`);
  assert(queue.length === 12, `queue=${queue.length}`);
  assert(queue[0].kind === "term", "первый вопрос не термин");
});

test("SRS: будущие элементы не попадают в очередь", () => {
  reset();
  const now = Date.now();
  local.set(SRS_KEY, JSON.stringify({
    v: 1,
    terms: { "term-001": { streak: 1, due: now + 60_000, seen: 1 } },
    code: {},
    phrases: {},
    updatedAt: now,
  }));
  assert(explanationSrsDue(now).length === 0, "будущее попало в due");
  assert(explanationSrsQueue(now).length === 0, "будущее попало в queue");
});

test("SRS: входит в snapshot и очищается clearAll", () => {
  reset();
  explanationSrsRecord("term", "term-001", true);
  const cloud = snapshot();
  assert(cloud.explanationSrs && cloud.explanationSrs.terms["term-001"], "SRS не в snapshot");
  clearAll();
  assert(local.get(SRS_KEY) === undefined, "SRS не очищен");
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

/* Версии storage и миграции. Запуск: node tests/storage.test.mjs */

import { migrateStorage, SCHEMA_VERSION, loadProgress } from "../js/storage.js";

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

const SCHEMA_KEY = "java-quiz.schema.v1";

const reset = () => local.clear();

test("чистое хранилище получает текущую версию", () => {
  reset();
  const result = migrateStorage();
  assert(result.to === SCHEMA_VERSION, `версия ${result.to}`);
  assert(local.get(SCHEMA_KEY) === String(SCHEMA_VERSION), "ключ версии не записан");
});

test("старые данные мигрируют и сохраняются", () => {
  reset();
  local.set("java-quiz.v1", JSON.stringify({ topics: {}, attempts: 3, correct: 2 }));
  const result = migrateStorage();
  assert(result.from === 1, `from: ${result.from}`);
  assert(result.to === SCHEMA_VERSION, `to: ${result.to}`);
  assert(loadProgress().attempts === 3, "прогресс потерялся");
});

test("повторный запуск идемпотентен", () => {
  reset();
  migrateStorage();
  const second = migrateStorage();
  assert(second.from === SCHEMA_VERSION && second.to === SCHEMA_VERSION, JSON.stringify(second));
});

test("явная версия 2 не откатывается", () => {
  reset();
  local.set(SCHEMA_KEY, "2");
  const result = migrateStorage();
  assert(result.to === 2, `to: ${result.to}`);
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

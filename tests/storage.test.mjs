/* Версии storage и миграции. Запуск: node tests/storage.test.mjs */

import {
  migrateStorage,
  SCHEMA_VERSION,
  loadProgress,
  saveProgress,
  loadPractice,
  saveTaskCode,
  markTaskSolved,
  markLectureRead,
  loadLectureRead,
  saveExamBest,
  loadExamBest,
  snapshot,
  applySnapshot,
  loadExplanation,
  saveExplanation,
  explanationRecord,
  clearAll,
  getStorageState,
  storageProbe,
  retryStorage,
  consumeAllowEmptyPush,
  STORAGE_ERROR_TITLE,
  STORAGE_ERROR_TEXT,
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

const SCHEMA_KEY = "java-quiz.schema.v1";

const reset = () => {
  local.clear();
  failKeys.clear();
  events.length = 0;
};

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

test("версия 2 мигрирует до 3", () => {
  reset();
  local.set(SCHEMA_KEY, "2");
  const result = migrateStorage();
  assert(result.from === 2 && result.to === 3, JSON.stringify(result));
});


test("в облачный снимок не попадает код практики", () => {
  reset();
  saveTaskCode("l0-t1", "class Main { /* локальный код */ }");
  markTaskSolved("l0-t1");
  const cloud = snapshot();
  assert(cloud.practice["l0-t1"]?.solved === true, "решение не попало");
  assert(!("code" in cloud.practice["l0-t1"]), "код утёк в облако");
});

test("облако не затирает локальный код", () => {
  reset();
  saveTaskCode("l0-t1", "class Main { /* мой код */ }");
  applySnapshot({
    practice: { "l0-t1": { solved: true }, "l0-t2": { solved: true } },
    updatedAt: 1,
  });
  const data = loadPractice();
  assert(data["l0-t1"].code === "class Main { /* мой код */ }", "локальный код потерян");
  assert(data["l0-t1"].solved === true, "решение не применилось");
  assert(data["l0-t2"].solved === true, "новая задача не применилась");
});

test("прочитанная лекция и экзамен попадают в снимок", () => {
  reset();
  markLectureRead(0);
  saveExamBest(0, 80);
  const cloud = snapshot();
  assert(cloud.lectures["0"].readAt > 0, "нет отметки прочтения");
  assert(cloud.exams["0"] === 80, "нет результата экзамена");
});

test("снимок не откатывает прочтение и лучший экзамен", () => {
  reset();
  markLectureRead(1);
  saveExamBest(1, 80);
  applySnapshot({
    lectures: { "1": { readAt: 1 } },
    exams: { "1": 60 },
    updatedAt: 1,
  });
  assert(loadLectureRead()["1"].readAt > 1000, "прочтение откатилось");
  assert(loadExamBest()["1"] === 80, "лучший экзамен откатился");
});

test("прогресс «Разбора» попадает в облачный снимок", () => {
  reset();
  explanationRecord("term-001", true);
  const cloud = snapshot();
  assert(cloud.explanation && cloud.explanation.terms["term-001"].ok === 1, "термин не попал в снимок");
});

test("clearAll удаляет отдельный прогресс «Разбора»", () => {
  reset();
  explanationRecord("term-002", true);
  clearAll();
  assert(Object.keys(loadExplanation().terms).length === 0, "прогресс объяснения остался");
});

test("битый ключ «Разбора» не валит приложение", () => {
  reset();
  local.set("java-quiz.explanation.v1", "{сломано");
  const data = loadExplanation();
  assert(data.v === 1 && Object.keys(data.terms).length === 0, JSON.stringify(data));
});

test("snapshot включает Разбор, applySnapshot его применяет", () => {
  reset();
  saveExplanation({ v: 1, terms: { "term-001": { ok: 2, bad: 1, lastAt: 5 } }, lastSetId: "set-1", updatedAt: 5 });
  const cloud = snapshot();
  assert(cloud.explanation && cloud.explanation.terms["term-001"].ok === 2, "Разбор не попал в snapshot");
  clearAll();
  applySnapshot({ explanation: cloud.explanation });
  assert(loadExplanation().terms["term-001"].bad === 1, "Разбор не применился");
});

/* ---------- Надёжность записи (задача 93) ---------- */

test("ошибка записи: флаг, lastStorageError и событие javaquiz:storage-error", () => {
  clearAll();
  events.length = 0;
  failKeys.add("java-quiz.v1");

  saveProgress({ topics: { computer: { best: 50, attempts: 1 } }, attempts: 1, correct: 1 });

  const state = getStorageState();
  assert(state.writeFailed, "флаг storageWriteFailed не выставлен");
  assert(
    state.lastError && String(state.lastError.message).includes("QuotaExceededError"),
    `lastStorageError: ${state.lastError}`
  );
  assert(events.includes("javaquiz:storage-error"), "событие javaquiz:storage-error не ушло");
  assert(!local.has("java-quiz.v1"), "запись не должна была пройти");
});

test("повтор записи переписывает отложенный ключ и снимает флаг", () => {
  clearAll();
  failKeys.add("java-quiz.v1");
  saveProgress({ topics: { computer: { best: 50, attempts: 1 } }, attempts: 1, correct: 1 });
  assert(getStorageState().writeFailed, "подготовка: флаг не выставлен");

  failKeys.delete("java-quiz.v1");
  assert(retryStorage() === true, "повтор не восстановил запись");
  assert(local.get("java-quiz.v1")?.includes("computer"), "прогресс не записался");
  assert(!getStorageState().writeFailed, "флаг не снят после успешной записи");
});

test("проба записи возвращает false и не падает", () => {
  clearAll();
  failKeys.add("java-quiz.probe.v1");

  let result = true;
  try {
    result = storageProbe();
  } catch (error) {
    throw new Error(`storageProbe упала: ${error.message}`);
  }

  assert(result === false, "проба не вернула false");
  assert(getStorageState().probeOk === false, "probeOk не выставлен");

  failKeys.delete("java-quiz.probe.v1");
  assert(storageProbe() === true, "успешная проба не вернула true");
  assert(getStorageState().probeOk === true, "probeOk не снят");
  assert(!local.has("java-quiz.probe.v1"), "служебный ключ пробы остался");
});

test("битый JSON: копия broken.*, пустой прогресс, оригинал не затёрт", () => {
  clearAll();
  local.set("java-quiz.v1", "{сломано");

  const progress = loadProgress();
  assert(progress.attempts === 0 && Object.keys(progress.topics).length === 0, "ожидался пустой прогресс");

  const broken = [...local.keys()].filter((key) => key.startsWith("java-quiz.v1.broken."));
  assert(broken.length === 1, `копий broken.*: ${broken.length}`);
  assert(local.get(broken[0]) === "{сломано", "в копию попали не те данные");
  assert(local.get("java-quiz.v1") === "{сломано", "оригинал затёрт до восстановления");
  assert(getStorageState().corrupted, "флаг storageCorrupted не выставлен");

  loadProgress();
  const again = [...local.keys()].filter((key) => key.startsWith("java-quiz.v1.broken."));
  assert(again.length === 1, `повторная загрузка наплодила копий: ${again.length}`);
});

test("полный снимок после повреждения снимает запрет на пуш", () => {
  assert(getStorageState().corrupted, "подготовка: ожидался флаг повреждения");

  applySnapshot({
    progress: { topics: { computer: { best: 80, attempts: 1 } }, attempts: 1, correct: 1 },
    updatedAt: 5,
  });

  assert(!getStorageState().corrupted, "флаг повреждения не снят после полного снимка");
  assert(loadProgress().topics.computer.best === 80, "снимок не записался");
});

test("clearAll разрешает пустой пуш", () => {
  consumeAllowEmptyPush();
  assert(getStorageState().allowEmptyPush === false, "подготовка: флаг уже стоял");

  clearAll();
  assert(getStorageState().allowEmptyPush === true, "clearAll не разрешил пустой пуш");
});

test("тексты баннера вынесены в storage и не пустые", () => {
  assert(STORAGE_ERROR_TITLE.includes("Не удалось сохранить прогресс"), STORAGE_ERROR_TITLE);
  assert(STORAGE_ERROR_TEXT.includes("освободите место"), STORAGE_ERROR_TEXT);
  assert(STORAGE_ERROR_TEXT.includes("Telegram"), STORAGE_ERROR_TEXT);
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

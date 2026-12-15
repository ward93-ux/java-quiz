/* Версии storage и миграции. Запуск: node tests/storage.test.mjs */

import {
  migrateStorage,
  SCHEMA_VERSION,
  loadProgress,
  saveProgress,
  loadPractice,
  saveTaskCode,
  markTaskSolved,
  markTaskRepeatFailed,
  loadPracticeLast,
  savePracticeLast,
  clearPractice,
  clearPracticeLast,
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
  isStorageCorrupted,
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
let writeCount = 0;
globalThis.document = {
  dispatchEvent: (event) => {
    events.push(event.type);
  },
};
globalThis.localStorage = {
  getItem: (key) => (local.has(key) ? local.get(key) : null),
  setItem: (key, value) => {
    if (failKeys.has(key)) throw new Error(`QuotaExceededError: ${key}`);
    writeCount += 1;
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
  writeCount = 0;
};

const PRACTICE_KEY = "java-quiz.practice.v1";
const PRACTICE_LAST_KEY = "java-quiz.practice-last.v1";

/* Локальная полночь и календарное +N дней — та же арифметика, что в ТЗ §7.3. */
const midnight = (timestamp) => {
  const date = new Date(timestamp);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
};
const plusDays = (timestamp, days) => {
  const date = new Date(midnight(timestamp));
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days).getTime();
};

/* D = 05.12.2026, 15:00 локального времени. */
const D = new Date(2026, 11, 5, 15, 0, 0, 0).getTime();

const readPractice = () => JSON.parse(local.get(PRACTICE_KEY) || "{}");
const writePractice = (data) => local.set(PRACTICE_KEY, JSON.stringify(data));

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

test("версия 2 мигрирует до 4", () => {
  reset();
  local.set(SCHEMA_KEY, "2");
  const result = migrateStorage();
  assert(result.from === 2 && result.to === 4, JSON.stringify(result));
});

/* ---------- Миграция 3 → 4: SRS задач (AC-50…AC-52) ---------- */

test("AC-51: миграция 3→4 бэкфиллит решённые и не трогает черновики", () => {
  reset();
  local.set(SCHEMA_KEY, "3");
  writePractice({
    "l0-t1": { solved: true, code: "class Main {}" },
    "l0-t2": { code: "черновик" },
  });

  const result = migrateStorage(D);

  assert(result.from === 3 && result.to === 4, JSON.stringify(result));
  assert(local.get(SCHEMA_KEY) === "4", "версия схемы не записана");

  const data = loadPractice();
  assert(data["l0-t1"].solved === true, "решение потеряно");
  assert(data["l0-t1"].code === "class Main {}", "код потерян");
  assert(data["l0-t1"].srs?.step === 1, `step: ${data["l0-t1"].srs?.step}`);
  assert(data["l0-t1"].srs?.due === plusDays(D, 3), `due: ${data["l0-t1"].srs?.due}`);
  assert(!("srs" in data["l0-t2"]), "черновик получил srs");
  assert(data["l0-t2"].code === "черновик", "код черновика потерян");
});

test("AC-51: у сломанного srs у решённой записи бэкфилл восстанавливает шаг 1", () => {
  reset();
  local.set(SCHEMA_KEY, "3");
  writePractice({
    "l0-t1": { solved: true, srs: { step: -1, due: Number.NaN } },
    "l0-t2": { solved: false, srs: { step: 2, due: D } },
  });

  migrateStorage(D);

  const data = loadPractice();
  assert(data["l0-t1"].srs?.step === 1, "битый srs не переписан");
  assert(data["l0-t1"].srs?.due === plusDays(D, 3), "due не бэкфиллен");
  assert(!("srs" in data["l0-t2"]), "srs без solved остался");
});

test("AC-51: повторный запуск миграции не пишет в localStorage", () => {
  reset();
  local.set(SCHEMA_KEY, "3");
  writePractice({ "l0-t1": { solved: true, code: "x" } });
  migrateStorage(D);

  const before = writeCount;
  const second = migrateStorage(D);

  assert(second.from === 4 && second.to === 4, JSON.stringify(second));
  assert(writeCount === before, `повторный запуск сделал ${writeCount - before} записей`);
});

test("AC-52: ошибка записи practice.v1 не поднимает версию и повторяет бэкфилл", () => {
  reset();
  local.set(SCHEMA_KEY, "3");
  writePractice({ "l0-t1": { solved: true, code: "x" } });
  failKeys.add(PRACTICE_KEY);

  const blocked = migrateStorage(D);

  assert(blocked.from === 3 && blocked.to === 3, JSON.stringify(blocked));
  assert(local.get(SCHEMA_KEY) === "3", "версия поднялась без записи практики");
  assert(!readPractice()["l0-t1"].srs, "бэкфилл прошёл мимо ошибки");

  failKeys.delete(PRACTICE_KEY);
  const done = migrateStorage(D);

  assert(done.from === 3 && done.to === 4, JSON.stringify(done));
  assert(local.get(SCHEMA_KEY) === "4", "версия не догнала после повтора");
  assert(loadPractice()["l0-t1"].srs?.step === 1, "бэкфилл не применился");
  assert(loadPractice()["l0-t1"].srs?.due === plusDays(D, 3), "due не тот");
});

test("миграция не перезаписывает битый practice.v1, но поднимает схему", () => {
  reset();
  local.set(SCHEMA_KEY, "3");
  local.set(PRACTICE_KEY, "{сломано");

  const result = migrateStorage(D);

  assert(result.to === 4, JSON.stringify(result));
  assert(local.get(PRACTICE_KEY) === "{сломано", "битый блоб перезаписан");
});

/* ---------- SRS задач: лестница, провал, инварианты записи ---------- */

test("SRS задачи: 3/7/14/30, успех в срок двигает шаг и дату", () => {
  reset();
  markTaskSolved("l0-t1", { now: D });
  let record = loadPractice()["l0-t1"];
  assert(record.solved === true && record.solvedAt === D, "успех не записан");
  assert(record.srs?.step === 1 && record.srs.due === plusDays(D, 3), "первый шаг не +3");

  markTaskSolved("l0-t1", { now: plusDays(D, 3) + 12 * 3600 * 1000 });
  record = loadPractice()["l0-t1"];
  assert(record.srs?.step === 2 && record.srs.due === plusDays(D, 10), "второй шаг не +7");

  writePractice({ "l0-t2": { solved: true, solvedAt: D, srs: { step: 3, due: midnight(D) } } });
  markTaskSolved("l0-t2", { now: D });
  record = loadPractice()["l0-t2"];
  assert(record.srs?.step === 4 && record.srs.due === plusDays(D, 30), "четвёртый шаг не +30");

  writePractice({ "l0-t3": { solved: true, solvedAt: D, srs: { step: 5, due: midnight(D) } } });
  markTaskSolved("l0-t3", { now: D });
  record = loadPractice()["l0-t3"];
  assert(record.srs?.step === 6 && record.srs.due === plusDays(D, 30), "пятая ступень не 30");
});

test("SRS задачи: досрочный успех не двигает шаг и дату, но обновляет solvedAt", () => {
  reset();
  writePractice({ "l0-t1": { solved: true, solvedAt: 1, srs: { step: 2, due: plusDays(D, 3) } } });

  markTaskSolved("l0-t1", { now: D });

  const record = loadPractice()["l0-t1"];
  assert(record.srs?.step === 2, `step: ${record.srs?.step}`);
  assert(record.srs?.due === plusDays(D, 3), "досрочный успех сдвинул due");
  assert(record.solvedAt === D, "solvedAt не обновлён");
});

test("SRS задачи: провал повтора — шаг 0 и завтра, solved не снимается", () => {
  reset();
  writePractice({ "l0-t1": { solved: true, solvedAt: 111, code: "x", srs: { step: 2, due: midnight(D) } } });

  const changed = markTaskRepeatFailed("l0-t1", D + 3600 * 1000);

  assert(changed === true, "провал не записан");
  const record = loadPractice()["l0-t1"];
  assert(record.srs?.step === 0 && record.srs.due === plusDays(D, 1), "не завтра/шаг 0");
  assert(record.solved === true, "solved снят");
  assert(record.solvedAt === 111, "solvedAt изменён");
  assert(record.code === "x", "черновик потерян");
});

test("SRS задачи: досрочный провал и провал без srs не меняют запись", () => {
  reset();
  writePractice({ "l0-t1": { solved: true, solvedAt: 111, srs: { step: 2, due: plusDays(D, 3) } } });
  assert(markTaskRepeatFailed("l0-t1", D) === false, "досрочный провал сработал");
  assert(loadPractice()["l0-t1"].srs.due === plusDays(D, 3), "досрочный провал сдвинул due");

  const before = writeCount;
  assert(markTaskRepeatFailed("l0-t2", D) === false, "провал без srs сработал");
  assert(writeCount === before, "провал без srs сделал запись");
});

test("AC-47: задача блока не получает srs даже при прямом markTaskSolved", () => {
  reset();
  saveTaskCode("fp-t1", "class Main {}");
  markTaskSolved("fp-t1", { now: D });
  const record = loadPractice()["fp-t1"];
  assert(record.solved === true && record.solvedAt === D, "задача блока не решена");
  assert(!("srs" in record), "srs появился у задачи блока");
  assert(record.code === "class Main {}", "код задачи блока потерян");
});

test("assisted-успех (counted:false): solved без solvedAt/srs, повтор — no-op", () => {
  reset();
  assert(markTaskSolved("l0-t1", { now: D, counted: false }) === true, "solved не записан");
  let record = loadPractice()["l0-t1"];
  assert(record.solved === true, "solved нет");
  assert(!("solvedAt" in record), "assisted-успех записал solvedAt");
  assert(!("srs" in record), "assisted-успех создал srs");

  const before = writeCount;
  assert(markTaskSolved("l0-t1", { now: D, counted: false }) === false, "повтор не no-op");
  assert(writeCount === before, "повтор сделал запись");
});

test("snapshot практики: только solved/solvedAt, без srs и code (AC-56)", () => {
  reset();
  saveTaskCode("l0-t1", "class Main {}");
  markTaskSolved("l0-t1", { now: D });

  const cloud = snapshot();
  const record = cloud.practice["l0-t1"];
  assert(record.solved === true && record.solvedAt === D, "solved/solvedAt потеряны");
  assert(!("srs" in record), "srs уехал в облако");
  assert(!("code" in record), "code уехал в облако");
});

/* ---------- «Продолжить»: practice-last (AC-60) ---------- */

test("AC-60: practice-last пишется тихо, вне снимка и без облачного пуша", () => {
  reset();
  const updatedBefore = snapshot().updatedAt;

  assert(savePracticeLast("l0-t7") === true, "запись не удалась");

  const raw = JSON.parse(local.get(PRACTICE_LAST_KEY));
  assert(raw.v === 1 && raw.id === "l0-t7" && Number.isFinite(raw.at), JSON.stringify(raw));
  assert(loadPracticeLast()?.id === "l0-t7", "id не читается");
  assert(snapshot().updatedAt === updatedBefore, "practice-last разбудил облако");
  assert(!("practiceLast" in snapshot()), "practice-last попал в снимок");
});

test("AC-60: practice-last валидируется по PRACTICE_TASKS, а не по блокам", () => {
  reset();
  assert(savePracticeLast("fp-t1") === false, "задача блока записана");
  assert(savePracticeLast("nope") === false, "неизвестный id записан");
  assert(!local.has(PRACTICE_LAST_KEY), "создан ключ для невалидного id");

  local.set(PRACTICE_LAST_KEY, JSON.stringify({ v: 1, id: "fp-t1", at: 1 }));
  assert(loadPracticeLast() === null, "fp-* принят при чтении");
  local.set(PRACTICE_LAST_KEY, JSON.stringify({ v: 1, id: "nope", at: 1 }));
  assert(loadPracticeLast() === null, "неизвестный id принят при чтении");

  savePracticeLast("l0-t7");
  clearAll();
  assert(!local.has(PRACTICE_LAST_KEY), "clearAll не удалил practice-last");
});

test("AC-60: ошибка setItem в practice-last тихая — без плашки и флага", () => {
  reset();
  const failedBefore = getStorageState().writeFailed;
  const errorsBefore = events.filter((name) => name === "javaquiz:storage-error").length;
  failKeys.add(PRACTICE_LAST_KEY);

  assert(savePracticeLast("l0-t7") === false, "ошибка не вернула false");
  assert(!local.has(PRACTICE_LAST_KEY), "ключ всё-таки записан");
  assert(getStorageState().writeFailed === failedBefore, "флаг записи изменился");
  assert(
    events.filter((name) => name === "javaquiz:storage-error").length === errorsBefore,
    "ушло событие ошибки хранилища"
  );
});

test("clearPractice/clearPracticeLast удаляют практику и «Продолжить»", () => {
  reset();
  saveTaskCode("l0-t1", "class Main {}");
  markTaskSolved("l0-t1", { now: D });
  savePracticeLast("l0-t1");

  clearPractice();
  clearPracticeLast();

  assert(Object.keys(loadPractice()).length === 0, "practice.v1 не очищен");
  assert(loadPracticeLast() === null, "practice-last не очищен");
  assert(Object.keys(snapshot().practice).length === 0, "снимок не пуст");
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
  const lectureId = 999;
  markLectureRead(lectureId);
  saveExamBest(lectureId, 80);
  const cloud = snapshot();
  assert(cloud.lectures[String(lectureId)].readAt > 0, "нет отметки прочтения");
  assert(cloud.exams[String(lectureId)] === 80, "нет результата экзамена");
});

test("снимок не откатывает прочтение и лучший экзамен", () => {
  reset();
  const lectureId = 999;
  markLectureRead(lectureId);
  saveExamBest(lectureId, 80);
  applySnapshot({
    lectures: { [String(lectureId)]: { readAt: 1 } },
    exams: { [String(lectureId)]: 60 },
    updatedAt: 1,
  });
  assert(loadLectureRead()[String(lectureId)].readAt > 1000, "прочтение откатилось");
  assert(loadExamBest()[String(lectureId)] === 80, "лучший экзамен откатился");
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

test("AC-53: битый practice.v1 — копия, флаг, блоб не затирается", () => {
  reset();
  clearAll();
  reset();
  local.set(SCHEMA_KEY, String(SCHEMA_VERSION));
  local.set("java-quiz.v1", JSON.stringify({ topics: {}, attempts: 0, correct: 0 }));
  local.set(PRACTICE_KEY, "{");

  const data = loadPractice();
  assert(Object.keys(data).length === 0, "битая практика должна читаться пустой");

  const broken = [...local.keys()].filter((key) => key.startsWith(`${PRACTICE_KEY}.broken.`));
  assert(broken.length === 1, `копий broken.*: ${broken.length}`);
  assert(local.get(broken[0]) === "{", "в копию попали не те данные");
  assert(local.get(PRACTICE_KEY) === "{", "оригинал затёрт при чтении");
  assert(isStorageCorrupted(), "флаг storageCorrupted не выставлен");
  assert(events.includes("javaquiz:storage-error"), "событие javaquiz:storage-error не ушло");

  /* Обычная запись — решённая задача — не затирает блоб до сброса. */
  markTaskSolved("l0-t5", { now: D });
  assert(local.get(PRACTICE_KEY) === "{", "запись решения затёрла битый блоб");

  /* «Повторить» не чинит нечитаемый текст: флаг и блоб на месте. */
  assert(retryStorage() === false, "повтор посчитал битый блоб восстановленным");
  assert(isStorageCorrupted(), "флаг снят при битом practice.v1");
  assert(local.get(PRACTICE_KEY) === "{", "оригинал затёрт после «Повторить»");

  loadPractice();
  const again = [...local.keys()].filter((key) => key.startsWith(`${PRACTICE_KEY}.broken.`));
  assert(again.length === 1, `повторная загрузка наплодила копий: ${again.length}`);
});

test("AC-53: «Повторить» снимает флаг, когда читаются оба ключа", () => {
  reset();
  clearAll();
  reset();
  local.set("java-quiz.v1", JSON.stringify({ topics: {}, attempts: 0, correct: 0 }));
  local.set(PRACTICE_KEY, "{");
  loadPractice();
  assert(isStorageCorrupted(), "подготовка: флаг не выставлен");

  /* Прогресс читается, практика нет — флаг остаётся. */
  assert(retryStorage() === false, "повтор снял флаг при битой практике");
  assert(isStorageCorrupted(), "флаг снят, хотя practice.v1 не читается");

  local.set(PRACTICE_KEY, JSON.stringify({ "l0-t5": { solved: true } }));
  assert(retryStorage() === true, "повтор не восстановил хранилище");
  assert(!isStorageCorrupted(), "флаг не снят при читаемых обоих ключах");
  assert(local.get(PRACTICE_KEY).includes("l0-t5"), "восстановленный блоб потерян");
});

test("AC-53: полный сброс удаляет битый practice.v1 и снимает плашку", () => {
  reset();
  clearAll();
  reset();
  local.set(PRACTICE_KEY, "{");
  loadPractice();
  assert(isStorageCorrupted(), "подготовка: флаг не выставлен");
  assert(events.includes("javaquiz:storage-error"), "подготовка: события не было");

  clearAll();
  assert(!local.has(PRACTICE_KEY), "practice.v1 не удалён");
  assert(!isStorageCorrupted(), "флаг не снят после сброса");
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

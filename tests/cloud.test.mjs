/* Проверка синхронизации через Worker. Запуск: node tests/cloud.test.mjs */

import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

import {
  mergeSnapshots,
  isTelegram,
  loadCloud,
  saveCloud,
  scheduleSave,
  flushCloud,
  hasPending,
  isSnapshotEmpty,
  cloudPushBlockedReason,
  shouldTakeRemoteReset,
  baseIsValid,
  readCloudBase,
  resetSyncState,
  setForceFullNextSave,
  getLastSyncDiag,
  PATCH_ENABLED,
  PATCH_MAX,
} from "../js/cloud.js";
import { createCloudSetup } from "../js/cloud-setup.js";
import {
  diffSnapshots,
  applyPatch,
  extrasFrom,
  knownTopSections,
  DELETABLE_SECTIONS,
} from "../js/cloud-patch.js";
import {
  makeFixtureSnapshot,
  makeInitData,
  applyScenario,
} from "./delta-fixture.mjs";

/* cloud.js импортирует storage.js с текущим ?v=<версия>. Если здесь
   захардкодить версию, после bump тест получает второй экземпляр модуля:
   clearAll/saveProgress меняют одни флаги, а cloud.js читает другие.
   Поэтому берём ровно тот же специфаер, что и продакшн-модуль. */
const cloudUrl = new URL("../js/cloud.js", import.meta.url);
const cloudSource = readFileSync(cloudUrl, "utf8");
const storageSpecifier = cloudSource.match(/from\s+["'](\.\/storage\.js(?:\?[^"']*)?)["']/);
const storageUrl = storageSpecifier
  ? new URL(storageSpecifier[1], cloudUrl)
  : new URL("../js/storage.js", import.meta.url);
const {
  loadProgress,
  saveProgress,
  clearAll,
  consumeAllowEmptyPush,
  getStorageState,
  loadPractice,
  applySnapshot,
  saveTaskCode,
  markTaskSolved,
  savePracticeLast,
  loadPracticeLast,
  snapshot: storageSnapshot,
  SCHEMA_VERSION,
} = await import(storageUrl.href);

let passed = 0;
let failed = 0;

const test = async (name, fn) => {
  try {
    await fn();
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

const snapshot = (overrides = {}) => ({
  progress: { topics: { computer: { best: 100, attempts: 2 } }, attempts: 10, correct: 8 },
  srs: { "computer:0": { streak: 2, due: 1000, seen: 3 } },
  practice: { "l0-t1": { solved: true, code: "class Main {}" } },
  ...overrides,
});

const emptySnapshot = () => ({
  progress: { topics: {}, attempts: 0, correct: 0 },
  srs: {},
  practice: {},
});

/* Мок Telegram + fetch */

const calls = [];
let stored = null;
let nextStatus = 200;

const local = new Map();
const failKeys = new Set();
const failRemoveKeys = new Set();
const BASE_KEY = "java-quiz.cloudbase.v1";

const installTelegram = (initDataValue = "mock-init-data") => {
  globalThis.localStorage = {
    getItem: (key) => (local.has(key) ? local.get(key) : null),
    setItem: (key, value) => {
      if (failKeys.has(key)) throw new Error(`QuotaExceededError: ${key}`);
      local.set(key, String(value));
    },
    removeItem: (key) => {
      if (failRemoveKeys.has(key)) throw new Error(`QuotaExceededError: ${key}`);
      local.delete(key);
    },
    clear: () => local.clear(),
    get length() {
      return local.size;
    },
    key: (index) => [...local.keys()][index] ?? null,
  };
  globalThis.window = {
    Telegram: { WebApp: { initData: initDataValue } },
    matchMedia: () => ({ matches: false }),
    addEventListener: () => {},
  };
  globalThis.fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    calls.push({ url, body, options });

    if (nextStatus !== 200) {
      return { ok: false, status: nextStatus, json: async () => ({ error: "unauthorized" }) };
    }

    if (body.mode === "save") {
      stored = body.progress;
      return { ok: true, status: 200, json: async () => ({ ok: true, updatedAt: "now" }) };
    }

    return { ok: true, status: 200, json: async () => ({ progress: stored, updatedAt: "now" }) };
  };
};

const removeTelegram = () => {
  delete globalThis.window;
  delete globalThis.fetch;
  delete globalThis.localStorage;
  local.clear();
  failKeys.clear();
  failRemoveKeys.clear();
  calls.length = 0;
  stored = null;
  nextStatus = 200;
  resetSyncState();
};

/* Даём догореть таймерам предыдущего кейса и начинаем с чистого хранилища:
   флаги записи/повреждения и разрешение на пустой пуш не должны течь. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const resetStorageState = () => {
  clearAll();
  consumeAllowEmptyPush();
};

await test("слияние: максимум по темам и попыткам", () => {
  const local = snapshot({
    progress: { topics: { computer: { best: 50, attempts: 1 } }, attempts: 3, correct: 2 },
  });
  const remote = snapshot({
    progress: { topics: { computer: { best: 100, attempts: 2 } }, attempts: 8, correct: 6 },
  });
  const merged = mergeSnapshots(local, remote);
  assert(merged.progress.topics.computer.best === 100, "best не максимум");
  assert(merged.progress.topics.computer.attempts === 2, "попытки не максимум");
  assert(merged.progress.attempts === 8, "общие попытки не максимум");
});

await test("слияние: SRS берёт большую серию", () => {
  const local = snapshot({ srs: { "computer:0": { streak: 5, due: 500, seen: 5 } } });
  const remote = snapshot({ srs: { "computer:0": { streak: 1, due: 900, seen: 2 } } });
  const merged = mergeSnapshots(local, remote);
  assert(merged.srs["computer:0"].streak === 5, "серия не максимум");
  assert(merged.srs["computer:0"].due === 500, "due не от лидера");
});

await test("слияние: прогресс Разбора объединяется по максимуму", () => {
  const local = snapshot({
    explanation: { v: 1, terms: { "term-001": { ok: 2, bad: 0, lastAt: 1 } }, lastSetId: "set-1", updatedAt: 10 },
    explanationCode: { v: 1, exercises: { "code-01": { ok: 1, bad: 0, lastAt: 1 } }, lastSetId: "code-set-1", updatedAt: 10 },
    explanationPhrase: {
      v: 2,
      situations: { "phrase-001": { ok: 1, bad: 2, lastAt: 1 } },
      cards: { "phrase-001": { known: 3, again: 1, lastAt: 1 } },
      lastSetId: "phrase-set-1",
      updatedAt: 10,
    },
  });
  const remote = snapshot({
    explanation: { v: 1, terms: { "term-001": { ok: 1, bad: 2, lastAt: 5 } }, lastSetId: "set-2", updatedAt: 20 },
    explanationCode: { v: 1, exercises: { "code-01": { ok: 3, bad: 1, lastAt: 5 } }, lastSetId: "code-set-2", updatedAt: 20 },
    explanationPhrase: {
      v: 2,
      situations: { "phrase-001": { ok: 4, bad: 0, lastAt: 5 } },
      cards: { "phrase-001": { known: 1, again: 4, lastAt: 5 } },
      lastSetId: "phrase-set-2",
      updatedAt: 20,
    },
  });
  const merged = mergeSnapshots(local, remote);
  assert(merged.explanation.terms["term-001"].ok === 2, "ok не максимум");
  assert(merged.explanation.terms["term-001"].bad === 2, "bad не максимум");
  assert(merged.explanation.lastSetId === "set-2", "lastSetId не из свежего");
  assert(merged.explanationCode.exercises["code-01"].ok === 3, "код не максимум");
  assert(merged.explanationPhrase.situations["phrase-001"].ok === 4, "ситуация не максимум");
  assert(merged.explanationPhrase.cards["phrase-001"].known === 3, "карточка known не максимум");
  assert(merged.explanationPhrase.cards["phrase-001"].again === 4, "карточка again не максимум");
});

await test("слияние: SRS Разбора берёт большую серию и свежий due", () => {
  const local = snapshot({
    explanationSrs: {
      v: 1,
      terms: { "term-001": { streak: 5, due: 500, seen: 5 } },
      code: {},
      phrases: {},
      updatedAt: 10,
    },
  });
  const remote = snapshot({
    explanationSrs: {
      v: 1,
      terms: { "term-001": { streak: 1, due: 900, seen: 2 } },
      code: {},
      phrases: {},
      updatedAt: 20,
    },
  });
  const merged = mergeSnapshots(local, remote);
  assert(merged.explanationSrs.terms["term-001"].streak === 5, "серия не максимум");
  assert(merged.explanationSrs.terms["term-001"].due === 500, "due не от лидера");
});

await test("слияние: старый снимок без Разбора не ломает новый", () => {
  const local = snapshot({ explanation: { v: 1, terms: { "term-001": { ok: 1, bad: 0, lastAt: 1 } }, lastSetId: null, updatedAt: 1 } });
  const remote = snapshot();
  const merged = mergeSnapshots(local, remote);
  assert(merged.explanation.terms["term-001"].ok === 1, "локальный Разбор потерян");
});

await test("слияние: задачи объединяются, код не теряется", () => {
  const local = snapshot({ practice: { "l0-t1": { solved: true, code: "" }, "l0-t2": { solved: true, code: "x" } } });
  const remote = snapshot({ practice: { "l0-t1": { solved: true, code: "remote" } } });
  const merged = mergeSnapshots(local, remote);
  assert(merged.practice["l0-t1"].code === "remote", "потерян удалённый код");
  assert(merged.practice["l0-t2"].solved, "потеряна локальная задача");
});

const installDocument = () => {
  globalThis.document = {
    addEventListener: () => {},
    dispatchEvent: () => {},
    body: { classList: { add: () => {}, toggle: () => {} } },
    documentElement: { style: { setProperty: () => {} } },
  };
};

/* ---------- Практика: production-путь applySnapshot(mergeSnapshots(...)) ---------- */

await test("AC-57: merge сохраняет solvedAt=max и не переносит srs", () => {
  installTelegram();
  resetStorageState();
  saveTaskCode("l0-t1", "черновик");
  markTaskSolved("l0-t1", { now: 1000 });

  const local = storageSnapshot();
  const remote = { ...local, practice: { "l0-t1": { solved: true, solvedAt: 2000 } } };
  const merged = mergeSnapshots(local, remote);

  assert(merged.practice["l0-t1"].solvedAt === 2000, `solvedAt: ${merged.practice["l0-t1"].solvedAt}`);
  assert(!("srs" in merged.practice["l0-t1"]), "srs попал в слияние");
  Object.values(merged.practice).forEach((record) => {
    assert(!("srs" in record), "srs есть у записи практики");
  });
});

await test("AC-58: локальные srs и code сохраняются, чужой srs игнорируется", () => {
  installTelegram();
  resetStorageState();
  saveTaskCode("l0-t1", "class Main { /* мой код */ }");
  markTaskSolved("l0-t1", { now: 1000 });

  const localRecord = loadPractice()["l0-t1"];
  const localSrs = JSON.stringify(localRecord.srs);
  assert(localRecord.srs && localRecord.srs.step === 1, "подготовка: нет локального srs");

  const remote = {
    ...storageSnapshot(),
    practice: {
      "l0-t1": { solved: true, solvedAt: 5000, srs: { step: 9, due: 1 }, code: "чужой код" },
    },
    updatedAt: 5000,
  };
  applySnapshot(mergeSnapshots(storageSnapshot(), remote));

  const record = loadPractice()["l0-t1"];
  assert(record.code === "class Main { /* мой код */ }", `code: ${record.code}`);
  assert(JSON.stringify(record.srs) === localSrs, `srs: ${JSON.stringify(record.srs)}`);
  assert(record.solvedAt === 5000, `solvedAt: ${record.solvedAt}`);
  assert(record.srs.step === 1 && record.srs.due !== 1, "вредный srs применён");
});

await test("AC-72: solvedAt из облака не теряется, solved:1 не становится true", () => {
  installTelegram();
  resetStorageState();
  saveTaskCode("l0-t2", "черновик");

  const remote = {
    ...emptySnapshot(),
    practice: {
      "l0-t2": { solved: true, solvedAt: 200 },
      "l0-t3": { solved: 1 },
    },
    updatedAt: 200,
  };
  applySnapshot(mergeSnapshots(storageSnapshot(), remote));

  const data = loadPractice();
  assert(data["l0-t2"].solvedAt === 200, `solvedAt: ${data["l0-t2"].solvedAt}`);
  assert(data["l0-t2"].code === "черновик", "черновик потерян");
  assert(!("solved" in data["l0-t3"]), `solved: ${data["l0-t3"].solved}`);
  assert(!("srs" in data["l0-t3"]), "srs создан у remote-only записи");
});

await test("AC-73: remote-only запись не создаёт srs ни при слиянии, ни при applySnapshot", () => {
  installTelegram();
  resetStorageState();

  const remote = {
    ...emptySnapshot(),
    practice: { "l0-t9": { solved: true, srs: { step: 9, due: 1 } } },
    updatedAt: 1,
  };
  const merged = mergeSnapshots(storageSnapshot(), remote);

  assert(merged.practice["l0-t9"].solved === true, "remote-only не решена");
  assert(!("srs" in merged.practice["l0-t9"]), "srs пришёл из облака");

  applySnapshot(merged);
  const record = loadPractice()["l0-t9"];
  assert(record.solved === true, "remote-only не применилась");
  assert(!("srs" in record), "applySnapshot создал srs");
});

await test("reset generation: updatedAt не отменяет сброс", () => {
  assert(
    shouldTakeRemoteReset({ resetAt: 0, updatedAt: 9000 }, { resetAt: 5000 }),
    "офлайн updatedAt перебил reset"
  );
  assert(
    !shouldTakeRemoteReset({ resetAt: 5000, updatedAt: 1000 }, { resetAt: 5000 }),
    "равное поколение не должно применяться"
  );
  assert(
    !shouldTakeRemoteReset({ resetAt: 6000, updatedAt: 1000 }, { resetAt: 5000 }),
    "старый reset перебил новый"
  );
});

await test("merge сохраняет поколение сброса", () => {
  const merged = mergeSnapshots({ ...snapshot(), resetAt: 7000 }, { ...snapshot(), resetAt: 5000 });
  assert(merged.resetAt === 7000, `resetAt потерян: ${merged.resetAt}`);
});

await test("AC-74: сброс с другого устройства чистит practice и practice-last до снимка", async () => {
  await settle();
  removeTelegram();
  installTelegram();
  resetStorageState();
  globalThis.localStorage.removeItem("java-quiz.pending.v1");

  saveTaskCode("l0-t1", "class Main {}");
  markTaskSolved("l0-t1", { now: 1000 });
  savePracticeLast("l0-t1");
  assert(loadPractice()["l0-t1"], "подготовка: нет локальной практики");
  assert(loadPracticeLast()?.id === "l0-t1", "подготовка: нет practice-last");

  const local = storageSnapshot();
  stored = {
    ...emptySnapshot(),
    resetAt: Number(local.updatedAt) + 10000,
    updatedAt: Number(local.updatedAt) + 10000,
  };

  installDocument();
  let renders = 0;
  const setup = createCloudSetup({
    cloudBadge: null,
    isTelegram: () => true,
    onBack: () => {},
    render: () => {
      renders += 1;
    },
  });
  setup.setupCloud();

  const started = Date.now();
  while (!renders && Date.now() - started < 1000) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert(renders > 0, "handleRemote не вызвал render");

  assert(Object.keys(loadPractice()).length === 0, "practice.v1 не очищен");
  assert(loadPracticeLast() === null, "practice-last.v1 не очищен");
  assert(Object.keys(storageSnapshot().practice).length === 0, "старые решения воскресли в снимке");

  delete globalThis.document;
  removeTelegram();
});

await test("AC-74: clearPractice/clearPracticeLast вызываются до applySnapshot", () => {
  const source = readFileSync(new URL("../js/cloud-setup.js", import.meta.url), "utf8");
  const resetStart = source.indexOf("shouldTakeRemoteReset");
  const clearPractice = source.indexOf("clearPractice();", resetStart);
  const clearLast = source.indexOf("clearPracticeLast();", resetStart);
  const apply = source.indexOf("applySnapshot(remote);", resetStart);

  assert(resetStart >= 0, "нет ветки shouldTakeRemoteReset");
  assert(clearPractice > resetStart, "нет clearPractice в ветке сброса");
  assert(clearLast > clearPractice, "нет clearPracticeLast в ветке сброса");
  assert(apply > clearLast, "applySnapshot идёт раньше очистки");
});

await test("вне Telegram облако недоступно", async () => {
  removeTelegram();
  assert(!isTelegram(), "Telegram определён без данных");
  let threw = false;
  try {
    await loadCloud();
  } catch (error) {
    threw = error.message === "not-telegram";
  }
  assert(threw, "loadCloud не отказал вне Telegram");
});

await test("#126: снимок с theory.done не пуст", async () => {
  const snap = {
    ...emptySnapshot(),
    theory: { v: 1, cards: { "java-wora": { done: true } }, updatedAt: 1 },
  };
  assert(isSnapshotEmpty(snap) === false, "theory.done не учитывается");
});

await test("#126: mergeSnapshots несёт theory, max/OR и srs", async () => {
  const local = {
    ...emptySnapshot(),
    theory: {
      v: 1,
      cards: {
        "java-wora": {
          done: true, ok: 1, bad: 0, hint: 0, revealed: false,
          readOnly: false, lastAt: 1, srs: { step: 1, due: 2 },
        },
      },
      updatedAt: 1,
    },
  };
  const remote = {
    ...emptySnapshot(),
    theory: {
      v: 1,
      cards: {
        "java-wora": {
          done: false, ok: 0, bad: 2, hint: 2, revealed: true,
          readOnly: false, lastAt: 2,
        },
        jit: { done: true, readOnly: true },
      },
      updatedAt: 2,
    },
  };
  const merged = mergeSnapshots(local, remote);
  assert(merged.theory, "theory потеряна");
  assert(merged.theory.cards["java-wora"].done === true, "done не OR");
  assert(merged.theory.cards["java-wora"].bad === 2, "bad не max");
  assert(merged.theory.cards["java-wora"].srs.step === 1, "srs потерян");
  assert(merged.theory.cards.jit.readOnly === true, "read-only потерян");
});

await test("пустой снимок не пушится, пока это не осознанный сброс", async () => {
  await settle();
  removeTelegram();
  installTelegram();
  resetStorageState();

  assert(isSnapshotEmpty(emptySnapshot()), "пустой снимок не распознан");
  assert(cloudPushBlockedReason(emptySnapshot()) === "empty-snapshot", "пустой снимок не заблокирован");

  /* в облаке уже есть данные — пустой снимок не должен их затереть */
  await saveCloud(snapshot());
  const cloudBefore = JSON.stringify(stored);
  calls.length = 0;

  let error = null;
  await new Promise((resolve) => {
    scheduleSave(emptySnapshot, (value) => {
      error = value;
      resolve();
    }, { saveDelay: 0, retryDelays: [] });
  });

  assert(calls.length === 0, `пустой снимок ушёл в облако: ${calls.length}`);
  assert(error && error.code === "empty-snapshot", `код ошибки: ${error && error.code}`);
  assert(JSON.stringify(stored) === cloudBefore, "облачные данные изменились");
  assert(!hasPending(), "пометка осталась после заблокированного пуша");
  removeTelegram();
});

await test("сохранение отправляет снимок и initData", async () => {
  removeTelegram();
  installTelegram();

  await saveCloud(snapshot());

  assert(calls.length === 1, `ожидался 1 запрос, получено ${calls.length}`);
  const body = calls[0].body;
  assert(body.mode === "save", "режим не save");
  assert(body.initData === "mock-init-data", "initData не передан");
  assert(body.progress.progress.topics.computer.best === 100, "снимок не передан");
});

await test("загрузка возвращает прогресс с сервера", async () => {
  removeTelegram();
  installTelegram();

  await saveCloud(snapshot());
  const loaded = await loadCloud();

  assert(loaded.progress.topics.computer.best === 100, "прогресс не загрузился");
});

await test("пустой ответ сервера — нет прогресса", async () => {
  removeTelegram();
  installTelegram();

  const loaded = await loadCloud();
  assert(loaded === null, "ожидался null");
});

await test("ошибка 401 пробрасывается", async () => {
  removeTelegram();
  installTelegram();
  nextStatus = 401;

  let message = "";
  try {
    await saveCloud(snapshot());
  } catch (error) {
    message = error.message;
  }

  assert(message === "http-401", `неверная ошибка: ${message}`);
});

const waitUntil = async (check, timeout = 1000) => {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (check()) return true;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  return false;
};

await test("очередь: ошибка сети ставит пометку и повторяет отправку", async () => {
  removeTelegram();
  installTelegram();

  let failures = 1;
  calls.length = 0;
  globalThis.fetch = async (url, options) => {
    calls.push(JSON.parse(options.body));
    if (failures > 0) {
      failures -= 1;
      throw new Error("network");
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, updatedAt: "now" }) };
  };

  const results = [];
  scheduleSave(() => snapshot(), (error) => results.push(error), { saveDelay: 0, retryDelays: [10] });

  const done = await waitUntil(() => !hasPending(), 1000);
  assert(done, "пометка не снялась после повтора");
  assert(calls.length === 2, `ожидалось 2 запроса, получено ${calls.length}`);
  assert(results[0] instanceof Error, "первая попытка не вернула ошибку");
  assert(results[1] === null, "повтор не завершился успехом");
});

await test("очередь: успешная отправка снимает пометку", async () => {
  removeTelegram();
  installTelegram();

  await saveCloud(snapshot());
  await new Promise((resolve) => scheduleSave(() => snapshot(), resolve, { saveDelay: 0 }));
  assert(!hasPending(), "пометка осталась после успеха");
});

await test("очередь: новый снимок во время сохранения уходит после", async () => {
  removeTelegram();
  installTelegram();
  calls.length = 0;
  local.clear();

  const originalFetch = globalThis.fetch;
  let releaseFirst;
  let saves = 0;
  globalThis.fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    calls.push({ url, body });
    if (body.mode === "save") {
      saves += 1;
      if (saves === 1) await new Promise((resolve) => { releaseFirst = resolve; });
      stored = body.progress;
      return { ok: true, status: 200, json: async () => ({ ok: true, updatedAt: "now" }) };
    }
    return { ok: true, status: 200, json: async () => ({ progress: stored, updatedAt: "now" }) };
  };

  const results = [];
  scheduleSave(
    () => snapshot({ practice: { "l0-t1": { solved: true, code: "A" } } }),
    (error) => results.push(error),
    { saveDelay: 0, retryDelays: [] }
  );
  assert(await waitUntil(() => calls.length === 1, 500), "первый снимок не стартовал");

  scheduleSave(
    () => snapshot({ practice: { "l0-t1": { solved: true, code: "B" } } }),
    (error) => results.push(error),
    { saveDelay: 0, retryDelays: [] }
  );
  assert(calls.length === 1, "второй запрос стартовал во время первого");

  releaseFirst();
  assert(await waitUntil(() => calls.length === 2, 1000), "второй снимок не ушёл");
  assert(await waitUntil(() => !hasPending(), 1000), "пометка не снялась после второго");

  const savedCodes = calls
    .filter((call) => call.body.mode === "save")
    .map((call) => call.body.progress.practice["l0-t1"].code);
  assert(saves === 2, `ожидалось 2 сохранения, получено ${saves}`);
  assert(savedCodes.join(",") === "A,B", `порядок снимков: ${savedCodes.join(",")}`);
  /* Обе отправки удались: успех сообщается и для первой (снимок уже в
     облаке), и для второй. Раньше при очереди успех не сообщался вовсе —
     из-за этого залипал красный значок после удачной записи. */
  assert(
    results.length === 2 && results.every((value) => value === null),
    `onDone: ${results.map((value) => (value && value.message) || "null").join(",")}`
  );

  globalThis.fetch = originalFetch;
  removeTelegram();
});

await test("flush: отправляет только при пометке", async () => {
  removeTelegram();
  installTelegram();

  calls.length = 0;
  flushCloud(() => snapshot(), () => {});
  assert(calls.length === 0, "flush отправил без пометки");

  globalThis.localStorage.setItem("java-quiz.pending.v1", "1");
  assert(hasPending(), "пометка не установилась");

  flushCloud(() => snapshot(), () => {});
  await waitUntil(() => calls.length > 0, 500);
  assert(calls.length === 1, `ожидался 1 запрос, получено ${calls.length}`);
});

await test("flush на скрытой странице: keepalive без abort", async () => {
  removeTelegram();
  installTelegram();
  calls.length = 0;
  globalThis.localStorage.setItem("java-quiz.pending.v1", "1");

  const previousDocument = globalThis.document;
  globalThis.document = {
    visibilityState: "hidden",
    addEventListener: () => {},
    dispatchEvent: () => {},
  };

  try {
    flushCloud(() => snapshot(), () => {});
    const sent = await waitUntil(() => calls.length > 0, 500);
    assert(sent, "запрос не ушёл");
    assert(calls[0].options.keepalive === true, "нет keepalive");
    /* Сигнал совместим с keepalive и обязателен: иначе зависший фоновый
       запрос висит вечно и занимает соединение. */
    assert(calls[0].options.signal, "нет signal — фоновый запрос не оборвать по сроку");
  } finally {
    globalThis.document = previousDocument;
    removeTelegram();
  }
});

removeTelegram();


await test("сохранение: 409 от сервера прокидывается со статусом", async () => {
  installTelegram();
  nextStatus = 409;
  try {
    await saveCloud(snapshot());
    throw new Error("409 не обработан");
  } catch (error) {
    assert(error.status === 409, `статус ошибки: ${error.status}`);
  } finally {
    removeTelegram();
  }
});


await test("слишком большой снапшот отклоняется до сети", async () => {
  installTelegram();
  const huge = snapshot({
    progress: {
      topics: { bloat: { best: 1, blob: "x".repeat(70 * 1024) } },
      attempts: 1,
      correct: 1,
    },
  });
  const before = calls.length;
  try {
    await saveCloud(huge);
    throw new Error("снапшот не отклонён");
  } catch (error) {
    assert(error.code === "too-large", `код: ${error.code}`);
  }
  assert(calls.length === before, "запрос всё-таки ушёл в сеть");
  removeTelegram();
});

await test("большой снапшот не повторяется очередью", async () => {
  installTelegram();
  const huge = snapshot({
    progress: {
      topics: { bloat: { best: 1, blob: "x".repeat(70 * 1024) } },
      attempts: 1,
      correct: 1,
    },
  });
  let result = null;
  scheduleSave(() => huge, (error) => { result = error; }, { saveDelay: 0, retryDelays: [10] });
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert(result && result.code === "too-large", "ошибка не пришла");
  assert(calls.length === 0, `запросов: ${calls.length}`);
  assert(hasPending() === false, "остался pending");
  removeTelegram();
});

await test("слияние: отметки лекций и лучшие экзамены", () => {
  const local = snapshot({
    lectures: { "0": { readAt: 100 } },
    exams: { "0": 80 },
  });
  const remote = snapshot({
    lectures: { "1": { readAt: 200 } },
    exams: { "0": 100, "1": 75 },
  });
  const merged = mergeSnapshots(local, remote);
  assert(merged.lectures["0"].readAt === 100, "потеряна отметка лекции 1");
  assert(merged.lectures["1"].readAt === 200, "потеряна отметка лекции 2");
  assert(merged.exams["0"] === 100, "не взял лучший экзамен");
  assert(merged.exams["1"] === 75, "потерян экзамен лекции 2");
});

await test("clearAll пушит пустой снимок", async () => {
  await settle();
  removeTelegram();
  installTelegram();
  resetStorageState();
  clearAll();
  assert(getStorageState().allowEmptyPush, "clearAll не разрешил пустой пуш");

  calls.length = 0;
  const result = await new Promise((resolve) => {
    scheduleSave(emptySnapshot, resolve, { saveDelay: 0, retryDelays: [] });
  });

  assert(result === null, `ошибка: ${result && result.code}`);
  assert(calls.length === 1, `ожидался 1 запрос, получено ${calls.length}`);
  assert(calls[0].body.mode === "save", "пустой снимок ушёл не как save");
  assert(!getStorageState().allowEmptyPush, "разрешение не снято после пуша");
  removeTelegram();
});

await test("сброс из прошлой сессии: пустой снимок уходит с allowEmpty", async () => {
  await settle();
  removeTelegram();
  installTelegram();
  resetStorageState();

  calls.length = 0;
  const result = await new Promise((resolve) => {
    scheduleSave(emptySnapshot, resolve, { saveDelay: 0, retryDelays: [], allowEmpty: true });
  });

  assert(result === null, `ошибка: ${result && result.code}`);
  assert(calls.length === 1, `ожидался 1 запрос, получено ${calls.length}`);
  removeTelegram();
});

await test("сбой записи: снимок не уходит в облако", async () => {
  await settle();
  removeTelegram();
  installTelegram();
  resetStorageState();
  failKeys.add("java-quiz.v1");

  saveProgress({ topics: { computer: { best: 50, attempts: 1 } }, attempts: 1, correct: 1 });
  assert(getStorageState().writeFailed, "флаг storageWriteFailed не выставлен");

  calls.length = 0;
  let error = null;
  await new Promise((resolve) => {
    scheduleSave(() => snapshot(), (value) => {
      error = value;
      resolve();
    }, { saveDelay: 0, retryDelays: [] });
  });

  assert(calls.length === 0, `облако перезаписано при сбое: ${calls.length}`);
  assert(error && error.code === "storage-broken", `код ошибки: ${error && error.code}`);
  assert(hasPending(), "пометка должна остаться до восстановления записи");

  /* после успешной записи пуш снова разрешён */
  failKeys.delete("java-quiz.v1");
  saveProgress({ topics: { computer: { best: 50, attempts: 1 } }, attempts: 1, correct: 1 });
  assert(!getStorageState().writeFailed, "флаг не снят после успешной записи");

  calls.length = 0;
  const result = await new Promise((resolve) => {
    scheduleSave(() => snapshot(), resolve, { saveDelay: 0, retryDelays: [] });
  });
  assert(result === null, `повторная отправка: ${result && result.code}`);
  assert(calls.length === 1, `после восстановления запросов: ${calls.length}`);
  removeTelegram();
});

await test("битый прогресс не пушится до восстановления", async () => {
  await settle();
  removeTelegram();
  installTelegram();
  resetStorageState();

  globalThis.localStorage.setItem("java-quiz.v1", "{сломано");
  assert(loadProgress().attempts === 0, "битый прогресс должен читаться пустым");
  assert(getStorageState().corrupted, "флаг storageCorrupted не выставлен");

  calls.length = 0;
  let error = null;
  await new Promise((resolve) => {
    scheduleSave(() => snapshot(), (value) => {
      error = value;
      resolve();
    }, { saveDelay: 0, retryDelays: [] });
  });

  assert(calls.length === 0, `битый прогресс ушёл в облако: ${calls.length}`);
  assert(error && error.code === "storage-broken", `код ошибки: ${error && error.code}`);

  resetStorageState();
  removeTelegram();
});

/* ---------- #47: план и серия в снимке ---------- */

const planOf = (day, generatedAt, items, extra = {}) => ({
  v: 1,
  day,
  generatedAt,
  total: items.filter((item) => item.status !== "unavailable").length,
  items: items.map((item) => ({
    id: `${item.type}:${item.ref}`,
    type: item.type,
    ref: item.ref,
    title: item.ref,
    status: item.status || "pending",
    doneAt: item.doneAt || null,
  })),
  seriesCounted: false,
  celebrated: false,
  updatedAt: generatedAt,
  ...extra,
});

const seriesOf = (countedDays, days) => ({ v: 1, countedDays, days, updatedAt: 1 });

const doneDays = (from, to) =>
  Object.fromEntries(
    Array.from({ length: to - from + 1 }, (_, index) => [
      `2026-12-${String(from + index).padStart(2, "0")}`,
      { status: "done", done: 5, total: 5, at: 1 },
    ])
  );

await test("#47: merge плана — ранний generatedAt, done по id, флаги OR", () => {
  const local = snapshot({
    dailyPlan: planOf("2026-12-10", 200, [
      { type: "term", ref: "term-a", status: "done" },
      { type: "term", ref: "term-b" },
      { type: "question", ref: "gamma:0", status: "done" },
    ]),
    series: seriesOf(0, {}),
  });
  const remote = snapshot({
    dailyPlan: planOf("2026-12-10", 100, [
      { type: "term", ref: "term-a" },
      { type: "term", ref: "term-b", status: "done" },
      { type: "question", ref: "alpha:0" },
    ], { seriesCounted: true, celebrated: true }),
    series: seriesOf(0, {}),
  });
  const merged = mergeSnapshots(local, remote);
  assert(merged.dailyPlan.generatedAt === 100, `generatedAt=${merged.dailyPlan.generatedAt}`);
  const done = merged.dailyPlan.items.filter((item) => item.status === "done").map((item) => item.id);
  assert(done.join(",") === "term:term-a,term:term-b", `done=${done}`);
  assert(!merged.dailyPlan.items.some((item) => item.id === "question:gamma:0"), "чужой пункт засчитан");
  assert(merged.dailyPlan.seriesCounted === true && merged.dailyPlan.celebrated === true, "флаги не OR");
});

await test("#47: merge планов разных дней — остаётся поздний день", () => {
  const local = snapshot({
    dailyPlan: planOf("2026-12-10", 100, [{ type: "term", ref: "term-a" }]),
    series: seriesOf(0, {}),
  });
  const remote = snapshot({
    dailyPlan: planOf("2026-12-11", 50, [{ type: "term", ref: "term-b" }]),
    series: seriesOf(0, {}),
  });
  const merged = mergeSnapshots(local, remote);
  assert(merged.dailyPlan.day === "2026-12-11", `day=${merged.dailyPlan.day}`);
  assert(merged.dailyPlan.items.length === 1 && merged.dailyPlan.items[0].ref === "term-b", "состав не позднего дня");
});

await test("#47: merge series — countedDays 10 + 5 без пересечения = 15", () => {
  const local = snapshot({ dailyPlan: null, series: seriesOf(10, doneDays(1, 10)) });
  const remote = snapshot({ dailyPlan: null, series: seriesOf(5, doneDays(11, 15)) });
  const merged = mergeSnapshots(local, remote);
  assert(merged.series.countedDays === 15, `countedDays=${merged.series.countedDays}`);
  assert(Object.keys(merged.series.days).length === 15, "дни потеряны");
});

await test("#47: merge series — те же дни не удваиваются, статусы по приоритету", () => {
  const local = snapshot({
    dailyPlan: null,
    series: seriesOf(1, {
      "2026-12-09": { status: "partial", done: 2, total: 5, at: 1 },
      "2026-12-10": { status: "done", done: 5, total: 5, at: 1 },
    }),
  });
  const remote = snapshot({
    dailyPlan: null,
    series: seriesOf(1, {
      "2026-12-09": { status: "missed", done: 0, total: 5, at: 1 },
      "2026-12-10": { status: "done", done: 5, total: 5, at: 1 },
    }),
  });
  const merged = mergeSnapshots(local, remote);
  assert(merged.series.countedDays === 1, `countedDays=${merged.series.countedDays}`);
  assert(merged.series.days["2026-12-09"].status === "partial", "partial проиграл missed");
  assert(merged.series.days["2026-12-10"].status === "done", "done потерян");
});

await test("#47: старый снимок без plan/series не стирает локальные (M2)", () => {
  const local = snapshot({
    dailyPlan: planOf("2026-12-10", 1, [{ type: "term", ref: "term-a" }]),
    series: seriesOf(3, doneDays(8, 9)),
  });
  const remote = snapshot({});
  const merged = mergeSnapshots(local, remote);
  assert(merged.dailyPlan && merged.dailyPlan.day === "2026-12-10", "план потерян при merge");
  assert(merged.series && merged.series.countedDays === 3, "серия потеряна при merge");
});

await test("#47: applySnapshot пишет валидные plan/series и не чистит при отсутствии", () => {
  installTelegram();
  resetStorageState();
  const localPlan = planOf("2026-12-10", 1, [{ type: "term", ref: "term-a" }]);
  applySnapshot({ dailyPlan: localPlan, series: seriesOf(2, doneDays(9, 10)), progress: { topics: {}, attempts: 1, correct: 1 } });
  const withFields = storageSnapshot();
  assert(withFields.dailyPlan && withFields.dailyPlan.day === "2026-12-10", "план не записан");
  assert(withFields.series.countedDays === 2, "серия не записана");

  applySnapshot({ progress: { topics: {}, attempts: 2, correct: 2 } });
  const withoutFields = storageSnapshot();
  assert(withoutFields.dailyPlan && withoutFields.dailyPlan.day === "2026-12-10", "снимок без полей стёр план");
  assert(withoutFields.series.countedDays === 2, "снимок без полей стёр серию");
  resetStorageState();
  removeTelegram();
});

/* Большие POST-тела теряются на мобильных сетях: крупный снимок едет сжатым
   в том же text/plain теле (без Content-Encoding — иначе CORS-preflight). */
await test("крупный снимок уходит сжатым, мелкий — как есть", async () => {
  removeTelegram();
  installTelegram();
  calls.length = 0;
  local.clear();

  const big = snapshot({
    srs: Object.fromEntries(
      Array.from({ length: 160 }, (_, index) => [
        `topic:${index}`,
        { streak: 1, due: 1000 + index, seen: 2 },
      ])
    ),
  });
  assert(JSON.stringify(big).length > 4096, "тестовый снимок слишком мал для сжатия");

  await saveCloud(big);
  const body = calls[calls.length - 1].body;
  assert(!body.progress, "крупный снимок ушёл без сжатия");
  assert(typeof body.gz === "string" && body.gz.length > 0, "нет поля gz");
  const decoded = JSON.parse(gunzipSync(Buffer.from(body.gz, "base64")).toString("utf8"));
  assert(JSON.stringify(decoded) === JSON.stringify(big), "gz не разворачивается в исходный снимок");

  calls.length = 0;
  await saveCloud(snapshot());
  assert(calls[calls.length - 1].body.progress, "мелкий снимок должен идти без сжатия");

  removeTelegram();
});

/* Зависшая фоновая отправка не должна держать очередь: iOS получает запрос,
   но ответа клиенту не отдаёт. Без срока `saving` остаётся true навсегда, и
   ни одна следующая запись не уходит — значок залипает. */
await test("зависший keepalive освобождает очередь по сроку", async () => {
  removeTelegram();
  installTelegram();
  calls.length = 0;
  local.clear();

  const originalFetch = globalThis.fetch;
  let hanging = true;
  const realCalls = () => calls.filter((call) => !String(call.options && call.options.body).includes("diag-"));
  globalThis.fetch = (url, options) => {
    calls.push({ url, options });
    if (hanging) {
      return new Promise((resolve, reject) => {
        const signal = options && options.signal;
        if (signal) signal.addEventListener("abort", () => {
          const error = new Error("aborted");
          error.name = "AbortError";
          reject(error);
        });
      });
    }
    return Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true, updatedAt: "now" }) });
  };

  const results = [];
  scheduleSave(
    () => snapshot(),
    (error) => results.push(error),
    { saveDelay: 0, retryDelays: [], keepalive: true, deadlineMs: 60 }
  );
  assert(await waitUntil(() => results.length === 1, 500), "срок не сработал — очередь держится");
  const error = results[0];
  assert(error && error.code === "deadline", `ошибка срока: ${error && error.code}`);
  assert(error.background === true, "ошибка срока не помечена как фоновая");

  /* Очередь свободна: обычная запись должна уйти */
  hanging = false;
  scheduleSave(() => snapshot(), (done) => results.push(done), { saveDelay: 0, retryDelays: [] });
  assert(await waitUntil(() => realCalls().length === 2, 500), "следующая запись не ушла после срока");
  assert(await waitUntil(() => results.length === 2 && results[1] === null, 500), "успех не подтверждён");

  globalThis.fetch = originalFetch;
  removeTelegram();
});

/* Повтор после неудачной фоновой отправки — обычный запрос, без keepalive.
   Иначе зависший фоновый повтор навсегда занимает очередь. */
await test("повтор после фонового сбоя уходит без keepalive", async () => {
  removeTelegram();
  installTelegram();
  calls.length = 0;
  local.clear();

  const originalFetch = globalThis.fetch;
  let attempt = 0;
  const progressCalls = () => calls.filter((call) => !String(call.options && call.options.body).includes("diag-"));
  globalThis.fetch = async (url, options) => {
    const body = String((options && options.body) || "");
    if (body.includes("diag-")) return { ok: true, status: 200, json: async () => ({ ok: true }) };
    attempt += 1;
    calls.push({ url, options });
    if (attempt === 1) throw new TypeError("Load failed");
    return { ok: true, status: 200, json: async () => ({ ok: true, updatedAt: "now" }) };
  };

  const previousDocument = globalThis.document;
  globalThis.document = { visibilityState: "hidden", addEventListener: () => {}, dispatchEvent: () => {} };

  try {
    globalThis.localStorage.setItem("java-quiz.pending.v1", "1");
    const results = [];
    flushCloud(() => snapshot(), (error) => results.push(error), { retryDelays: [40] });
    assert(await waitUntil(() => progressCalls().length === 1, 500), "первая отправка не ушла");
    assert(progressCalls()[0].options.keepalive === true, "первая отправка без keepalive");

    globalThis.document.visibilityState = "visible";
    assert(await waitUntil(() => progressCalls().length === 2, 1000), "повтор не ушёл");
    assert(!progressCalls()[1].options.keepalive, "повтор ушёл с keepalive — может зависнуть в очереди");
  } finally {
    globalThis.document = previousDocument;
    globalThis.fetch = originalFetch;
    removeTelegram();
  }
});

/* ---------- ТЗ-129 §6.2/§6.3/§6.6: патч, база, fallback (C1–C26) ---------- */

const bytesOf = (value) => new TextEncoder().encode(JSON.stringify(value)).length;

const decodeSaveBody = (body) => {
  if (body.progress) return body.progress;
  if (body.gz) return JSON.parse(gunzipSync(Buffer.from(body.gz, "base64")).toString("utf8"));
  return null;
};

const okAnswer = (body) => ({ ok: true, status: 200, json: async () => body });

/* Фейковый воркер: применяет патч к состоянию, ведёт rev, отвечает как §6.4. */
const createDeltaServer = (initial = null) => {
  const state = {
    data: initial ? JSON.parse(JSON.stringify(initial)) : null,
    rev: initial ? 1 : 0,
  };
  return {
    state,
    load: (oldWorker = false) => ({
      progress: state.data,
      rev: oldWorker ? undefined : state.rev,
      updatedAt: "now",
    }),
    handle(body) {
      if (body.patch) {
        if (!state.data) return { status: 409, body: { error: "no-base" } };
        if (body.base !== state.rev) {
          return { status: 409, body: { error: "revision-conflict", rev: state.rev } };
        }
        const storedReset = Number(state.data.resetAt) || 0;
        if (storedReset > body.baseReset) {
          return { status: 409, body: { error: "stale-after-reset", resetAt: storedReset } };
        }
        if (storedReset < body.baseReset) return { status: 409, body: { error: "patch-reset" } };
        const applied = applyPatch(state.data, body.patch);
        if (applied.skipped > 0) return { status: 400, body: { error: "bad-patch" } };
        state.data = applied.data;
        state.rev += 1;
        return { status: 200, body: { ok: true, rev: state.rev, updatedAt: "now" } };
      }
      const snapshot = decodeSaveBody(body);
      state.data = snapshot ? JSON.parse(JSON.stringify(snapshot)) : null;
      state.rev += 1;
      return { status: 200, body: { ok: true, rev: state.rev, updatedAt: "now" } };
    },
  };
};

const installDeltaFetch = (server, hooks = {}) => {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    const call = {
      body,
      size: new TextEncoder().encode(options.body).length,
      headers: options.headers,
    };
    calls.push(call);
    if (String(body.mode).startsWith("diag-")) return okAnswer({ ok: true });
    if (hooks.intercept) {
      const override = hooks.intercept(body, call);
      if (override) return override;
    }
    if (body.mode === "load") return okAnswer(server.load(hooks.oldWorker));
    const result = server.handle(body);
    if (body.mode === "save" && !body.patch && hooks.stripFullRev) {
      return okAnswer({ ok: true, updatedAt: "now" });
    }
    return { ok: result.status === 200, status: result.status, json: async () => result.body };
  };
  return calls;
};

/* Чистый стенд: свежая Telegram-сессия, новая база, сервер с rev. */
const primeDelta = async (snapshot, hooks = {}) => {
  removeTelegram();
  installTelegram(makeInitData(598));
  const server = createDeltaServer(snapshot);
  const calls = installDeltaFetch(server, hooks);
  await loadCloud();
  return { server, calls };
};

const baseRaw = () => {
  const raw = local.get(BASE_KEY);
  return raw ? JSON.parse(raw) : null;
};

const saveCalls = (calls) => calls.filter((call) => call.body.mode === "save");
const patchCalls = (calls) => saveCalls(calls).filter((call) => call.body.patch);
const fullCalls = (calls) => saveCalls(calls).filter((call) => !call.body.patch);

const createCloudDocument = () => {
  const listeners = new Map();
  const doc = {
    visibilityState: "visible",
    addEventListener: (name, fn) => {
      const list = listeners.get(name) || [];
      list.push(fn);
      listeners.set(name, list);
    },
    dispatchEvent: () => true,
    body: { classList: { add() {}, remove() {}, toggle() {} } },
    documentElement: { classList: { add() {}, remove() {}, toggle() {} }, dataset: {}, style: { setProperty() {} } },
  };
  return { doc, emit: (name) => (listeners.get(name) || []).forEach((fn) => fn()) };
};

const createCloudBadge = () => ({
  hidden: true,
  title: "",
  dataset: {},
  innerHTML: "",
  querySelector: () => null,
  setAttribute(name, value) {
    this[name] = value;
  },
});

const srsBulk = (snapshot, count) => {
  const next = JSON.parse(JSON.stringify(snapshot));
  Object.keys(snapshot.srs)
    .slice(0, count)
    .forEach((key) => {
      next.srs[key] = {
        due: snapshot.srs[key].due + 86400000,
        seen: snapshot.srs[key].seen + 1,
        streak: Math.min(5, snapshot.srs[key].streak + 1),
      };
    });
  next.updatedAt += 1000;
  return next;
};

await test("C1: diff(base, base) пуст, детерминирован, входы не мутированы", () => {
  const base = makeFixtureSnapshot();
  const before = JSON.stringify(base);
  const first = diffSnapshots(base, base);
  const second = diffSnapshots(base, base);
  assert(first.blocked === "" && first.del.length === 0 && Object.keys(first.d).length === 0, `не пуст: ${JSON.stringify(first)}`);
  /* AC-8/§6.2: контракт ровно {d, del, blocked}; why — решение выбора режима. */
  assert(JSON.stringify(first) === JSON.stringify({ d: {}, del: [], blocked: "" }), `контракт: ${JSON.stringify(first)}`);
  assert(!("why" in first), "лишний why в результате diff");
  assert(JSON.stringify(first) === JSON.stringify(second), "diff не детерминирован");
  assert(JSON.stringify(base) === before, "diff мутировал base");
  const current = applyScenario(base, "answer");
  const currentBefore = JSON.stringify(current);
  const changed = diffSnapshots(base, current);
  assert(Object.keys(changed.d).length > 0, "изменение не найдено");
  assert(JSON.stringify(current) === currentBefore, "diff мутировал current");
  assert(knownTopSections().length === 16, `knownTopSections: ${knownTopSections().length}`);
  assert(DELETABLE_SECTIONS.includes("practice"), "practice не deletable");
});

await test("C2: затронутые секции — ровно изменённые", async () => {
  const base = makeFixtureSnapshot();
  const changed = diffSnapshots(base, applyScenario(base, "answer"));
  const keys = Object.keys(changed.d).sort().join(",");
  assert(keys === "daily,progress,quizDaily,srs,updatedAt", `секции: ${keys}`);
  assert(changed.d.progress.topics && changed.d.progress.topics.styles, "нет ветки темы");
  assert(typeof changed.d.srs["styles:0"].due === "number", "нет записи srs");
});

await test("C3: ответ на вопрос — патч ≤512, тело ≤1200 (AC-2)", async () => {
  const fixture = makeFixtureSnapshot();
  const { calls } = await primeDelta(fixture);
  const ack = await saveCloud(applyScenario(fixture, "answer"));
  const last = saveCalls(calls).pop();
  assert(ack.kind === "patch", `kind: ${ack.kind} (${ack.why})`);
  assert(ack.why === "", `why: ${ack.why}`);
  assert(!last.body.progress && !last.body.gz, "патч ушёл полным снимком");
  assert(last.body.base === 1 && Number.isInteger(last.body.baseReset), "нет base/baseReset");
  assert(last.size <= 1200, `тело: ${last.size}`);
  assert(ack.patchBytes <= 512, `патч: ${ack.patchBytes}`);
  assert(String(last.headers["content-type"]).includes("text/plain"), "content-type не text/plain");
});

await test("C4: карточка теории — тело ≤1200 (AC-3)", async () => {
  const fixture = makeFixtureSnapshot();
  const { calls } = await primeDelta(fixture);
  const ack = await saveCloud(applyScenario(fixture, "theory"));
  const last = saveCalls(calls).pop();
  assert(ack.kind === "patch", `kind: ${ack.kind}`);
  assert(last.size <= 1200, `тело: ${last.size}`);
  assert(Object.keys(last.body.patch.d).join(",") === "theory", `секции: ${Object.keys(last.body.patch.d)}`);
});

await test("C5: пункт плана — разреженный items по id, тело ≤1200 (AC-4)", async () => {
  const fixture = makeFixtureSnapshot();
  const { calls } = await primeDelta(fixture);
  const current = applyScenario(fixture, "plan-item");
  const ack = await saveCloud(current);
  const last = saveCalls(calls).pop();
  const items = last.body.patch.d.dailyPlan.items;
  assert(items && !Array.isArray(items), `items не карта: ${JSON.stringify(items)}`);
  const ids = Object.keys(items);
  assert(ids.length === 1, `изменённых пунктов: ${ids.length}`);
  assert(ids[0] === current.dailyPlan.items[1].id, `id: ${ids[0]}`);
  const applied = applyPatch(fixture, last.body.patch);
  assert(
    applied.data.dailyPlan.items.map((item) => item.id).join(",") ===
      current.dailyPlan.items.map((item) => item.id).join(","),
    "порядок пунктов плана нарушен"
  );
  assert(ack.kind === "patch" && last.size <= 1200, `kind: ${ack.kind}, тело: ${last.size}`);
});

await test("C6: три ответа дебаунсом — тело ≤1200 (AC-5)", async () => {
  const fixture = makeFixtureSnapshot();
  const { calls } = await primeDelta(fixture);
  const ack = await saveCloud(applyScenario(fixture, "triple"));
  const last = saveCalls(calls).pop();
  assert(ack.kind === "patch", `kind: ${ack.kind}`);
  assert(last.size <= 1200, `тело: ${last.size}`);
  assert(patchCalls(calls).length === 1, `запросов патча: ${patchCalls(calls).length}`);
});

await test("C7: новый день (план пересобран) — тело ≤1800, секция dailyPlan (AC-6)", async () => {
  const fixture = makeFixtureSnapshot();
  const { calls } = await primeDelta(fixture);
  const ack = await saveCloud(applyScenario(fixture, "new-day"));
  const last = saveCalls(calls).pop();
  assert(ack.kind === "patch", `kind: ${ack.kind} (${ack.why})`);
  assert(last.size <= 1800, `тело: ${last.size}`);
  assert(ack.patchBytes <= 1000, `патч: ${ack.patchBytes}`);
  assert(ack.sections.includes("dailyPlan"), `секции: ${ack.sections.join(",")}`);
});

await test("C8: база пишется после ack/load, не пишется при сбое, rev не откатывается (AC-9)", async () => {
  const fixture = makeFixtureSnapshot();
  const hooks = {};
  const { calls, server } = await primeDelta(fixture, hooks);
  let base = baseRaw();
  assert(base && base.v === 1 && base.schema === SCHEMA_VERSION, "база после load не записана");
  assert(base.rev === 1 && !("rev" in base.snap), `база: ${JSON.stringify({ rev: base.rev })}`);

  const answer = applyScenario(fixture, "answer");
  await saveCloud(answer);
  base = baseRaw();
  assert(base.rev === 2, `rev базы после патча: ${base.rev}`);
  assert(base.snap.progress.attempts === answer.progress.attempts, "база не равна отправленному снимку");
  assert(!("rev" in base.snap) && !("lastCid" in base.snap) && !("lastU" in base.snap), "служебные ключи в базе");

  hooks.intercept = (body) => {
    if (body.mode === "save") throw new TypeError("network");
    return null;
  };
  let failed = false;
  try {
    await saveCloud(applyScenario(fixture, "theory"));
  } catch (error) {
    failed = true;
  }
  assert(failed, "сбой не проброшен");
  assert(JSON.stringify(baseRaw()) === JSON.stringify(base), "база записана при сбое");
  hooks.intercept = null;

  setForceFullNextSave(true);
  await saveCloud(answer);
  base = baseRaw();
  assert(base.rev === 3, `rev после полного: ${base.rev}`);

  hooks.loadRev = 1;
  server.load = () => ({ progress: server.state.data, rev: 1, updatedAt: "now" });
  await loadCloud();
  assert(baseRaw().rev === 3, `load со старым rev откатил базу: ${baseRaw().rev}`);
  assert(saveCalls(calls).length === 3, `save (включая сбойный): ${saveCalls(calls).length}`);
});

await test("C9: инвалидация базы → полный снимок с why (AC-14, AC-30)", async () => {
  const fixture = makeFixtureSnapshot();
  const run = async (mutate, expectedWhy) => {
    const { calls } = await primeDelta(makeFixtureSnapshot());
    mutate();
    const ack = await saveCloud(applyScenario(fixture, "answer"));
    const last = saveCalls(calls).pop();
    assert(!last.body.patch, `уходит патч, а не полный (${expectedWhy})`);
    assert(ack.why === expectedWhy, `why: ${ack.why}, ожидался ${expectedWhy}`);
    assert(ack.kind !== "patch", "kind = patch");
  };
  await run(() => local.delete(BASE_KEY), "no-base");
  await run(() => {
    const base = baseRaw();
    base.v = 2;
    local.set(BASE_KEY, JSON.stringify(base));
  }, "no-base");
  await run(() => {
    const base = baseRaw();
    base.schema = SCHEMA_VERSION - 1;
    local.set(BASE_KEY, JSON.stringify(base));
  }, "schema");
  await run(() => {
    const base = baseRaw();
    base.snap.resetAt = 0;
    local.set(BASE_KEY, JSON.stringify(base));
  }, "reset");
  await run(() => {
    local.delete(BASE_KEY);
  }, "no-base");
});

await test("C10: load без rev → ни одного патча, why old-worker (AC-18)", async () => {
  const fixture = makeFixtureSnapshot();
  const hooks = { oldWorker: true, stripFullRev: true };
  const { calls } = await primeDelta(fixture, hooks);
  const first = await saveCloud(applyScenario(fixture, "answer"));
  const second = await saveCloud(applyScenario(fixture, "theory"));
  assert(first.why === "old-worker", `первый why: ${first.why}`);
  assert(second.why === "old-worker", `второй why: ${second.why}`);
  assert(patchCalls(calls).length === 0, `патчей: ${patchCalls(calls).length}`);
  assert(fullCalls(calls).length === 2, `полных: ${fullCalls(calls).length}`);
  assert(baseRaw() === null, "база записана без rev");
});

await test("C11: 400 на патч → полный + patchDisabled; H-1.1 без повторов патча (AC-19/21/44)", async () => {
  const fixture = makeFixtureSnapshot();
  const hooks = {};
  const { calls } = await primeDelta(fixture, hooks);
  hooks.intercept = (body) => {
    if (body.patch) return { ok: false, status: 400, json: async () => ({ error: "bad-patch" }) };
    return null;
  };
  let ack = await saveCloud(applyScenario(fixture, "answer"));
  assert(ack.why === "rejected", `why: ${ack.why}`);
  assert(patchCalls(calls).length === 1, `патчей: ${patchCalls(calls).length}`);
  assert(fullCalls(calls).length === 1, `полных: ${fullCalls(calls).length}`);
  ack = await saveCloud(applyScenario(fixture, "theory"));
  assert(ack.kind === "full" || ack.kind === "full-gz", `kind: ${ack.kind}`);
  assert(patchCalls(calls).length === 1, "после отключения патч снова отправлен");

  const fixture2 = makeFixtureSnapshot();
  const hooks2 = {};
  const primed = await primeDelta({ ...fixture2, newMode: { v: 2 } }, hooks2);
  hooks2.intercept = (body) => {
    if (body.patch) return { ok: false, status: 400, json: async () => ({ error: "bad-progress" }) };
    return null;
  };
  ack = await saveCloud(applyScenario(fixture2, "answer"));
  assert(ack.why === "rejected", `H-1.1 why: ${ack.why}`);
  assert(patchCalls(primed.calls).length === 1, `H-1.1 патчей: ${patchCalls(primed.calls).length}`);
  assert(fullCalls(primed.calls).length === 1, `H-1.1 полных: ${fullCalls(primed.calls).length}`);
});

await test("C12: revision-conflict → load → merge → повтор; второй конфликт → полный (AC-12)", async () => {
  await settle();
  removeTelegram();
  installTelegram(makeInitData(598));
  const fixture = makeFixtureSnapshot();
  const server = createDeltaServer(fixture);
  const hooks = { conflictOnPatch: 0 };
  const calls = installDeltaFetch(server, {
    intercept: (body) => {
      if (hooks.conflictOnPatch > 0 && body.patch) {
        hooks.conflictOnPatch -= 1;
        return { ok: false, status: 409, json: async () => ({ error: "revision-conflict", rev: server.state.rev }) };
      }
      return null;
    },
  });
  const { doc, emit } = createCloudDocument();
  globalThis.document = doc;
  const badge = createCloudBadge();
  let renders = 0;
  resetSyncState();
  applySnapshot(fixture);
  const setup = createCloudSetup({
    cloudBadge: badge,
    isTelegram: () => true,
    onBack() {},
    render() {
      renders += 1;
    },
    saveTimings: { saveDelay: 0, retryDelays: [] },
    loadRetryDelays: [],
  });
  setup.setupCloud();
  assert(await waitUntil(() => badge.dataset.state === "synced", 1200), "начальный load не synced");

  server.state.data.srs["computer:0"] = { streak: 5, due: 2000, seen: 9 };
  hooks.conflictOnPatch = 1;
  applySnapshot({ ...storageSnapshot(), updatedAt: Date.now() + 1000 });
  emit("javaquiz:changed");
  assert(await waitUntil(() => badge.dataset.state === "synced" && patchCalls(calls).length >= 2, 1500), "конфликт не разрешён");
  const conflictLoads1 = calls.filter((call) => call.body.mode === "load").length;
  assert(conflictLoads1 === 2, `load: ${conflictLoads1}`);
  assert(storageSnapshot().srs["computer:0"].streak === 5, "merge не применён");
  assert(renders > 0, "render не вызван");

  server.state.data.exams["0"] = 100;
  hooks.conflictOnPatch = 2;
  applySnapshot({ ...storageSnapshot(), updatedAt: Date.now() + 2000 });
  emit("javaquiz:changed");
  assert(await waitUntil(() => fullCalls(calls).length >= 1 && badge.dataset.state === "synced", 2000), `два конфликта не дали полный: ${badge.dataset.state}`);
  const last = fullCalls(calls).pop();
  assert(last.body.why === "after-conflict", `why: ${last.body.why}`);
  assert(last.body.progress || last.body.gz, "полный без снимка");
  assert(calls.filter((call) => call.body.mode === "load").length === 4, "второй конфликт не дал два load");
});

await test("C13: патч без practice.code/resetAt/rev, del только по белому списку (AC-14/15/34)", async () => {
  const fixture = makeFixtureSnapshot();
  const { calls } = await primeDelta(fixture);
  const current = applyScenario(fixture, "prune");
  current.practice["l9-t99"] = { solved: true, solvedAt: 1 };
  await saveCloud(current);
  const last = saveCalls(calls).pop();
  const serialized = JSON.stringify(last.body.patch);
  ["\"code\"", "\"resetAt\"", "\"rev\"", "\"lastCid\"", "\"lastU\""].forEach((needle) => {
    assert(!serialized.includes(needle), `в патче есть ${needle}`);
  });
  const del = last.body.patch.del;
  assert(Array.isArray(del) && del.length <= 32, `del: ${JSON.stringify(del)}`);
  del.forEach((path) => {
    assert(/^(daily|quizDaily|series\.days)\.\d{4}-\d{2}-\d{2}$/.test(path), `путь del: ${path}`);
  });
  assert(last.body.patch.d.practice["l9-t99"], "изменение практики не в патче");
});

await test("C14: extrasFrom — неизвестная секция в полном, не в патче; diag (AC-17/31)", async () => {
  const newMode = { visits: 7, last: "x" };
  const prevBase = { rev: 4, snap: { resetAt: 100, progress: { attempts: 1 }, newMode } };
  assert(JSON.stringify(extrasFrom(prevBase, { resetAt: 100 })) === JSON.stringify({ newMode }), "extras не перенесены");
  assert(JSON.stringify(extrasFrom(prevBase, { resetAt: 200 })) === "{}", "extras при другом resetAt");
  assert(JSON.stringify(extrasFrom(null, { resetAt: 100 })) === "{}", "extras без базы");

  const fixture = makeFixtureSnapshot();
  const { calls } = await primeDelta({ ...fixture, newMode });
  setForceFullNextSave(true);
  const ack = await saveCloud(applyScenario(fixture, "answer"));
  const last = saveCalls(calls).pop();
  const body = decodeSaveBody(last.body);
  assert(JSON.stringify(body.newMode) === JSON.stringify(newMode), "полный без newMode");
  assert(!("rev" in body), "rev в теле полного");
  assert(ack.why === "after-conflict", `why: ${ack.why}`);
  const diff = diffSnapshots(baseRaw().snap, applyScenario(fixture, "answer"));
  assert(!JSON.stringify(diff.d).includes("newMode"), "newMode попал в d");
  const diag = getLastSyncDiag();
  assert(diag && diag.kind === ack.kind && diag.bytes > 0, `diag: ${JSON.stringify(diag)}`);
});

await test("C15: newMode в базе, нет в current → патч, после load+merge тоже патч (AC-31)", async () => {
  const fixture = makeFixtureSnapshot();
  const { calls } = await primeDelta({ ...fixture, newMode: { flag: true } });
  applySnapshot(fixture);
  const current = applyScenario(storageSnapshot(), "answer");
  let ack = await saveCloud(current);
  let last = saveCalls(calls).pop();
  assert(ack.kind === "patch", `kind: ${ack.kind} (${ack.why})`);
  assert(!JSON.stringify(last.body.patch).includes("newMode"), "newMode в патче");
  assert(last.size <= 1200, `тело: ${last.size}`);
  assert("newMode" in baseRaw().snap, "newMode потерян из базы");

  const loaded = await loadCloud();
  assert(JSON.stringify(loaded.newMode) === JSON.stringify({ flag: true }), "load не вернул newMode");
  applySnapshot(mergeSnapshots(storageSnapshot(), loaded));
  const merged = applyScenario(storageSnapshot(), "theory");
  ack = await saveCloud(merged);
  last = saveCalls(calls).pop();
  assert(ack.kind === "patch", `повтор kind: ${ack.kind} (${ack.why})`);
  assert(!JSON.stringify(last.body.patch).includes("newMode"), "newMode в повторном патче");
});

await test("C16: разбор тела ошибки — serverCode/serverRev/resetAt (AC-38)", async () => {
  const fixture = makeFixtureSnapshot();
  const hooks = {};
  const { calls } = await primeDelta(fixture, hooks);
  const capture = async (badBody, check) => {
    hooks.intercept = (body) => {
      if (!body.patch) return null;
      return badBody;
    };
    let error = null;
    try {
      await saveCloud(applyScenario(fixture, "answer"));
    } catch (caught) {
      error = caught;
    }
    hooks.intercept = null;
    assert(error, "ошибка не проброшена");
    check(error);
  };
  await capture(
    { ok: false, status: 409, json: async () => ({ error: "revision-conflict", rev: 42 }) },
    (error) => {
      assert(error.serverCode === "revision-conflict", `serverCode: ${error.serverCode}`);
      assert(error.serverRev === 42, `serverRev: ${error.serverRev}`);
    }
  );
  await capture(
    { ok: false, status: 409, json: async () => ({ error: "stale-after-reset", resetAt: 200 }) },
    (error) => {
      assert(error.serverCode === "stale-after-reset", `serverCode: ${error.serverCode}`);
      assert(error.resetAt === 200, `resetAt: ${error.resetAt}`);
    }
  );
  await capture(
    {
      ok: false,
      status: 409,
      json: async () => {
        throw new SyntaxError("Unexpected token");
      },
    },
    (error) => {
      assert(error.serverCode === "", `не-JSON serverCode: ${error.serverCode}`);
    }
  );
  await capture({ ok: false, status: 409, json: async () => null }, (error) => {
    assert(error.serverCode === "", `пустое тело serverCode: ${error.serverCode}`);
  });
});

await test("C17: патч 1,3–4,0 КБ уходит патчем, не полным (AC-37)", async () => {
  const fixture = makeFixtureSnapshot();
  const { calls } = await primeDelta(fixture);
  const current = srsBulk(fixture, 30);
  const ack = await saveCloud(current);
  const last = saveCalls(calls).pop();
  assert(ack.kind === "patch" && ack.why === "", `kind: ${ack.kind}, why: ${ack.why}`);
  assert(ack.patchBytes >= 1300 && ack.patchBytes <= 4000, `патч: ${ack.patchBytes}`);
  assert(last.size <= 4662, `тело: ${last.size}`);
  assert(last.body.patch, "уходит не патч");
});

await test("C18: baseIsValid — схема параметром, не литералом (AC-30)", async () => {
  const base = { v: 1, schema: 4, rev: 2, snap: {} };
  assert(baseIsValid({ ...base, schema: 5 }, 5) === true, "schema=5 при параметре 5");
  assert(baseIsValid({ ...base, schema: 4 }, 5) === false, "schema=4 при параметре 5");
  assert(baseIsValid({ ...base, schema: SCHEMA_VERSION }) === true, "текущая схема");
  assert(baseIsValid({ ...base, schema: SCHEMA_VERSION - 1 }) === false, "прошлая схема");

  const fixture = makeFixtureSnapshot();
  const { calls } = await primeDelta(fixture);
  const stored = baseRaw();
  stored.schema = SCHEMA_VERSION - 1;
  local.set(BASE_KEY, JSON.stringify(stored));
  const ack = await saveCloud(applyScenario(fixture, "answer"));
  const last = saveCalls(calls).pop();
  assert(ack.why === "schema", `why: ${ack.why}`);
  assert(!last.body.patch, "уходит патч при чужой схеме");
});

await test("C19: сбой записи базы → removeItem, storage-broken не поднят, следующий save полный (AC-29/36)", async () => {
  const fixture = makeFixtureSnapshot();
  const { calls } = await primeDelta(fixture);
  const answer = applyScenario(fixture, "answer");
  failKeys.add(BASE_KEY);
  await saveCloud(answer);
  assert(local.get(BASE_KEY) === undefined, "ключ базы остался");
  assert(getStorageState().writeFailed === false, "storage-broken поднят базой");
  assert(getStorageState().corrupted === false, "corrupted поднят базой");

  failKeys.delete(BASE_KEY);
  const ack = await saveCloud(applyScenario(fixture, "theory"));
  const last = saveCalls(calls).pop();
  assert(ack.kind !== "patch", `kind: ${ack.kind}`);
  assert(last.body.progress || last.body.gz, "полный снимок без тела");
  assert(baseRaw() && baseRaw().rev === 3, `база после полного: ${baseRaw() && baseRaw().rev}`);
});

await test("C20: baseReset — целое ≥0 = base.snap.resetAt, resetAt в d отсутствует (AC-14)", async () => {
  const fixture = makeFixtureSnapshot();
  const { calls } = await primeDelta(fixture);
  const base = baseRaw();
  await saveCloud(applyScenario(fixture, "answer"));
  const last = saveCalls(calls).pop();
  assert(Number.isInteger(last.body.baseReset) && last.body.baseReset >= 0, `baseReset: ${last.body.baseReset}`);
  assert(last.body.baseReset === base.snap.resetAt, `baseReset ${last.body.baseReset} != ${base.snap.resetAt}`);
  assert(!("resetAt" in last.body.patch.d), "resetAt в d");
  assert(!JSON.stringify(last.body.patch.d).includes("\"resetAt\""), "resetAt вложенно в d");
});

await test("C21: локально 30 дней серии, в базе 40 → del 10 путей, тело ≤1200 (AC-40)", async () => {
  const fixture = makeFixtureSnapshot();
  const base = makeFixtureSnapshot();
  const extraDay = (offset) =>
    new Date(Date.UTC(2026, 11, 13) - offset * 86400000).toISOString().slice(0, 10);
  for (let offset = 31; offset <= 40; offset += 1) {
    base.series.days[extraDay(offset)] = { status: "done", done: 5, total: 5, at: 1 };
  }
  const { calls } = await primeDelta(base);
  const ack = await saveCloud(fixture);
  const last = saveCalls(calls).pop();
  const del = last.body.patch.del;
  assert(del.length === 10, `del: ${del.length}`);
  del.forEach((path) => assert(/^series\.days\.\d{4}-\d{2}-\d{2}$/.test(path), `путь: ${path}`));
  assert(ack.why === "", `why: ${ack.why}`);
  assert(last.size <= 1200, `тело: ${last.size}`);
});

await test("C22: лимиты 60/64 КБ и PATCH_MAX 4096; del>32 и сброс → полный (AC-25)", async () => {
  assert(PATCH_MAX === 4096, `PATCH_MAX: ${PATCH_MAX}`);
  assert(PATCH_ENABLED === true, "PATCH_ENABLED выключен");
  const fixture = makeFixtureSnapshot();
  const { calls } = await primeDelta(fixture);

  const huge = makeFixtureSnapshot();
  huge.progress.topics.bloat = { best: 1, blob: "x".repeat(70 * 1024) };
  const before = calls.length;
  let tooLarge = null;
  try {
    await saveCloud(huge);
  } catch (error) {
    tooLarge = error;
  }
  assert(tooLarge && tooLarge.code === "too-large", `код: ${tooLarge && tooLarge.code}`);
  assert(calls.length === before, "слишком большой снимок ушёл в сеть");

  const bigPatch = srsBulk(fixture, 80);
  let ack = await saveCloud(bigPatch);
  let last = saveCalls(calls).pop();
  assert(ack.why === "size" && !last.body.patch, `why: ${ack.why}`);

  const fixture2 = makeFixtureSnapshot();
  const base2 = makeFixtureSnapshot();
  for (let offset = 0; offset < 50; offset += 1) {
    base2.daily[`2025-0${1 + (offset % 9)}-1${offset % 10}`] = 1;
  }
  const primed = await primeDelta(base2);
  ack = await saveCloud(fixture2);
  last = saveCalls(primed.calls).pop();
  assert(ack.why === "deletes" && !last.body.patch, `del>32 why: ${ack.why}`);

  const primed2 = await primeDelta(fixture);
  ack = await saveCloud({ ...fixture, resetAt: 200 });
  last = saveCalls(primed2.calls).pop();
  assert(ack.why === "reset" && !last.body.patch, `reset why: ${ack.why}`);
});

await test("C23: H-1 — база после патча с extras, полный снимок несёт newMode (AC-42)", async () => {
  const newMode = { visits: 7, last: "x" };
  const fixture = makeFixtureSnapshot();
  const { calls } = await primeDelta({ ...fixture, newMode });
  const current = { ...fixture, updatedAt: fixture.updatedAt + 1 };
  const ack = await saveCloud(current);
  assert(ack.kind === "patch", `kind: ${ack.kind} (${ack.why})`);
  const base = baseRaw();
  assert(JSON.stringify(base.snap.newMode) === JSON.stringify(newMode), "база после патча без newMode");
  assert(!("rev" in base.snap), "rev в базе");
  assert(base.snap.updatedAt === current.updatedAt, "база не из отправленного снимка");

  setForceFullNextSave(true);
  await saveCloud(current);
  const last = saveCalls(calls).pop();
  const body = decodeSaveBody(last.body);
  assert(JSON.stringify(body.newMode) === JSON.stringify(newMode), "полный без newMode байт-в-байт");
  assert(!("rev" in body), "rev в теле полного");
  const loaded = await loadCloud();
  assert(JSON.stringify(loaded.newMode) === JSON.stringify(newMode), "load не вернул newMode");
});

await test("C24: 400 bad-patch-del → один полный, patchDisabled не ставится (AC-43)", async () => {
  const fixture = makeFixtureSnapshot();
  const extraDay = (offset) =>
    new Date(Date.UTC(2026, 11, 13) - offset * 86400000).toISOString().slice(0, 10);
  const base = makeFixtureSnapshot();
  for (let offset = 31; offset <= 40; offset += 1) {
    base.series.days[extraDay(offset)] = { status: "done", done: 5, total: 5, at: 1 };
  }
  const hooks = { rejectDel: true };
  const { calls } = await primeDelta(base, {
    intercept: (body) => {
      if (body.patch && hooks.rejectDel) {
        hooks.rejectDel = false;
        return { ok: false, status: 400, json: async () => ({ error: "bad-patch-del" }) };
      }
      return null;
    },
  });
  const ack = await saveCloud(fixture);
  const last = saveCalls(calls).pop();
  assert(ack.why === "rejected-del", `why: ${ack.why}`);
  assert(last.body.progress || last.body.gz, "нет полного снимка");
  assert(patchCalls(calls).length === 1, `патчей: ${patchCalls(calls).length}`);
  assert(fullCalls(calls).length === 1, `полных: ${fullCalls(calls).length}`);

  const changed = applyScenario(fixture, "answer");
  const next = await saveCloud(changed);
  assert(next.kind === "patch", `следующий save: ${next.kind} (${next.why})`);

  const loaded = await loadCloud();
  assert(!(extraDay(40) in (loaded.series.days || {})), "удалённый день вернулся из облака");
});

await test("C25: H-1.1 — bad-progress/bad-json/bad-gzip от патча: база удалена, один полный, без повторов (AC-44)", async () => {
  const newMode = { visits: 3 };
  for (const code of ["bad-progress", "bad-json", "bad-gzip"]) {
    const fixture = makeFixtureSnapshot();
    const hooks = {};
    const primed = await primeDelta({ ...fixture, newMode }, hooks);
    const previousBase = baseRaw();
    assert(previousBase && previousBase.rev === 1, "подготовка: базы нет");
    hooks.stripFullRev = true;
    hooks.intercept = (body) => {
      if (body.patch) return { ok: false, status: 400, json: async () => ({ error: code }) };
      return null;
    };
    const ack = await saveCloud(applyScenario(fixture, "answer"));
    assert(ack.why === "rejected", `${code} why: ${ack.why}`);
    assert(patchCalls(primed.calls).length === 1, `${code} патчей: ${patchCalls(primed.calls).length}`);
    assert(fullCalls(primed.calls).length === 1, `${code} полных: ${fullCalls(primed.calls).length}`);
    assert(local.get(BASE_KEY) === undefined, `${code} база не удалена`);
    const full = fullCalls(primed.calls)[0];
    const body = decodeSaveBody(full.body);
    assert(JSON.stringify(body.newMode) === JSON.stringify(newMode), `${code} extras потеряны`);
    assert(!("rev" in body), `${code} rev в полном`);
    assert(baseRaw() === null, `${code} база записана без rev (старый воркер)`);

    const second = await saveCloud(applyScenario(fixture, "theory"));
    assert(second.why === "rejected", `${code} второй why: ${second.why}`);
    assert(patchCalls(primed.calls).length === 1, `${code} повтор патча`);
  }

  /* Повторный 400 на полный — обычная ошибка с повтором 2/10/60, без «полного сразу». */
  const fixture = makeFixtureSnapshot();
  const hooks = { rejectFull: "bad-progress" };
  const primed = await primeDelta(fixture, hooks);
  hooks.intercept = (body) => {
    if (body.patch) return { ok: false, status: 400, json: async () => ({ error: "bad-progress" }) };
    if (body.progress || body.gz) return { ok: false, status: 400, json: async () => ({ error: "bad-progress" }) };
    return null;
  };
  const fullBefore = fullCalls(primed.calls).length;
  const results = [];
  await new Promise((resolve) => {
    scheduleSave(
      () => applyScenario(fixture, "theory"),
      (error) => {
        results.push(error);
        if (results.length >= 2) resolve();
      },
      { saveDelay: 0, retryDelays: [10] }
    );
    setTimeout(resolve, 500);
  });
  assert(results.length === 2, `повторов: ${results.length}`);
  assert(fullCalls(primed.calls).length - fullBefore === 2, `полных после 400: ${fullCalls(primed.calls).length - fullBefore}`);
  assert(results.every((error) => error && error.status === 400), "ошибка не 400");
});

await test("C26: M-1 — без базы extras пуст, база пишется после полного, следующий save патч (AC-45)", async () => {
  const newMode = { visits: 3 };
  removeTelegram();
  installTelegram(makeInitData(598));
  resetSyncState();
  const server = createDeltaServer({ ...makeFixtureSnapshot(), newMode });
  const calls = installDeltaFetch(server);
  const fixture = makeFixtureSnapshot();
  const ack = await saveCloud(fixture);
  const last = saveCalls(calls).pop();
  const body = decodeSaveBody(last.body);
  assert(ack.kind === "full" || ack.kind === "full-gz", `kind: ${ack.kind}`);
  assert(ack.why === "no-base", `why: ${ack.why}`);
  assert(!("newMode" in body), "extras перенесены без базы");
  assert(!("rev" in body), "rev в теле полного");
  const base = baseRaw();
  assert(base && base.rev === 2, `база после полного: ${base && base.rev}`);
  assert(!("newMode" in base.snap), "newMode попал в базу без prevBase");

  const changed = applyScenario(fixture, "answer");
  const second = await saveCloud(changed);
  const secondCall = saveCalls(calls).pop();
  assert(second.kind === "patch", `следующий save: ${second.kind} (${second.why})`);
  assert(secondCall.body.patch, "следующий save без патча");

  const loaded = await loadCloud();
  assert(!("newMode" in loaded), "load вернул newMode после принятой потери");
});

await test("C27: 409 no-base/patch-reset — один патч + один полный, patchDisabled не ставится", async () => {
  for (const code of ["no-base", "patch-reset"]) {
    const fixture = makeFixtureSnapshot();
    const hooks = {};
    const primed = await primeDelta(fixture, hooks);
    hooks.intercept = (body) => {
      if (body.patch && !hooks.rejected) {
        hooks.rejected = true;
        return { ok: false, status: 409, json: async () => ({ error: code }) };
      }
      return null;
    };
    const ack = await saveCloud(applyScenario(fixture, "answer"));
    const expectedWhy = code === "no-base" ? "no-base" : "reset";
    assert(ack.why === expectedWhy, `${code}: why ${ack.why}`);
    assert(ack.kind === "full" || ack.kind === "full-gz", `${code}: kind ${ack.kind}`);
    assert(patchCalls(primed.calls).length === 1, `${code}: патчей ${patchCalls(primed.calls).length}`);
    assert(fullCalls(primed.calls).length === 1, `${code}: полных ${fullCalls(primed.calls).length}`);
    assert(baseRaw() && baseRaw().rev === 2, `${code}: база не записана ack'ом полного`);

    const next = await saveCloud(applyScenario(fixture, "theory"));
    assert(next.kind === "patch", `${code}: следующий save ${next.kind} (${next.why}) — patchDisabled выставлен зря`);
    assert(patchCalls(primed.calls).length === 2, `${code}: следующий save не патч`);
  }
});


await test("C28: ack rev=3 при базе 2 → база 3, следующий патч от 3 (живой дефект)", async () => {
  const fixture = makeFixtureSnapshot();
  const primed = await primeDelta(fixture);
  assert(baseRaw().rev === 1, `стартовая база: ${baseRaw().rev}`);

  /* Другое устройство записало rev2; конфликт разрешён load'ом. */
  primed.server.state.data.srs["computer:0"] = { streak: 5, due: 2000, seen: 9 };
  primed.server.state.rev = 2;
  await loadCloud();
  assert(baseRaw().rev === 2, `после load: ${baseRaw().rev}`);

  const current = applyScenario(fixture, "answer");
  const ack = await saveCloud(current);
  assert(ack.kind === "patch", `kind: ${ack.kind} (${ack.why})`);
  assert(ack.rev === 3, `ack.rev: ${ack.rev}`);
  assert(baseRaw().rev === 3, `база после ack rev=3 осталась ${baseRaw().rev}`);
  assert(baseRaw().snap.progress.attempts === current.progress.attempts, "база не из отправленного снимка");

  await saveCloud(applyScenario(fixture, "theory"));
  const last = saveCalls(primed.calls).pop();
  assert(last.body.base === 3, `следующий патч от base=${last.body.base}`);
});

await test("C29: запоздавший load rev=2 не откатывает базу rev=3 (живой дефект)", async () => {
  const fixture = makeFixtureSnapshot();
  const hooks = {};
  const primed = await primeDelta(fixture, hooks);
  primed.server.state.rev = 3; /* две подтверждённые записи */
  await loadCloud();
  assert(baseRaw().rev === 3, `подготовка базы: ${baseRaw().rev}`);

  /* Ответ load, выпущенного до нашей записи: rev=2 приходит позже. */
  hooks.intercept = (body) => {
    if (body.mode !== "load") return null;
    return { ok: true, status: 200, json: async () => ({ progress: primed.server.state.data, rev: 2, updatedAt: "now" }) };
  };
  await loadCloud();
  hooks.intercept = null;
  assert(baseRaw().rev === 3, `запоздавший load откатил базу до ${baseRaw().rev}`);

  await saveCloud(applyScenario(fixture, "answer"));
  const last = saveCalls(primed.calls).pop();
  assert(last.body.base === 3, `патч после запоздавшего load: base=${last.body.base}`);
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed > 0) {
  console.error(`\n${failed} проверок упало`);
  process.exit(1);
}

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
} from "../js/cloud.js";
import { createCloudSetup } from "../js/cloud-setup.js";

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

const installTelegram = () => {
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
  globalThis.window = {
    Telegram: { WebApp: { initData: "mock-init-data" } },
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
  calls.length = 0;
  stored = null;
  nextStatus = 200;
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

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed > 0) {
  console.error(`\n${failed} проверок упало`);
  process.exit(1);
}

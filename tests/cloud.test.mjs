/* Проверка синхронизации через Worker. Запуск: node tests/cloud.test.mjs */

import { mergeSnapshots, isTelegram, loadCloud, saveCloud } from "../js/cloud.js";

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

/* Мок Telegram + fetch */

const calls = [];
let stored = null;
let nextStatus = 200;

const installTelegram = () => {
  globalThis.window = { Telegram: { WebApp: { initData: "mock-init-data" } } };
  globalThis.fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    calls.push({ url, body });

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
  calls.length = 0;
  stored = null;
  nextStatus = 200;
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

await test("слияние: задачи объединяются, код не теряется", () => {
  const local = snapshot({ practice: { "l0-t1": { solved: true, code: "" }, "l0-t2": { solved: true, code: "x" } } });
  const remote = snapshot({ practice: { "l0-t1": { solved: true, code: "remote" } } });
  const merged = mergeSnapshots(local, remote);
  assert(merged.practice["l0-t1"].code === "remote", "потерян удалённый код");
  assert(merged.practice["l0-t2"].solved, "потеряна локальная задача");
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

removeTelegram();

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed > 0) {
  console.error(`\n${failed} проверок упало`);
  process.exit(1);
}

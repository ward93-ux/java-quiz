/* Проверка облачного хранилища Telegram. Запуск: node tests/cloud.test.mjs */

import { checksum, chunkString, mergeSnapshots, isTelegram, loadCloud, saveCloud } from "../js/cloud.js";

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

/* Мок Telegram CloudStorage */

const storage = new Map();

const installTelegram = () => {
  globalThis.window = {
    Telegram: {
      WebApp: {
        initData: "query_id=AAH&hash=test",
        CloudStorage: {
          getItems(keys, cb) {
            const values = {};
            keys.forEach((key) => values[key] = storage.has(key) ? storage.get(key) : "");
            setTimeout(() => cb(null, values), 0);
          },
          setItem(key, value, cb) {
            storage.set(key, value);
            setTimeout(() => cb(null), 0);
          },
          removeItems(keys, cb) {
            keys.forEach((key) => storage.delete(key));
            setTimeout(() => cb(null), 0);
          },
        },
      },
    },
  };
};

const removeTelegram = () => {
  delete globalThis.window;
  storage.clear();
};

await test("чексумма стабильна и зависит от текста", () => {
  assert(checksum("abc") === checksum("abc"), "нестабильная чексумма");
  assert(checksum("abc") !== checksum("abd"), "чексумма не реагирует на изменение");
  assert(/^[0-9a-f]{8}$/.test(checksum("abc")), "неверный формат");
});

await test("нарезка чанков сохраняет текст", () => {
  const text = "Привет, мир! ".repeat(500);
  const chunks = chunkString(text, 1000);
  assert(chunks.length > 1, "текст не разбит");
  assert(chunks.join("") === text, "текст потерялся при нарезке");
  chunks.forEach((chunk, index) => {
    const bytes = new TextEncoder().encode(chunk).length;
    assert(bytes <= 1000, `чанк ${index} больше лимита: ${bytes}`);
  });
});

await test("нарезка не рвёт многобайтовые символы", () => {
  const chunks = chunkString("😀".repeat(50), 12);
  chunks.forEach((chunk) => assert(!chunk.includes("\uFFFD"), "символ повреждён"));
  assert(chunks.join("") === "😀".repeat(50), "потеряны символы");
});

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

await test("вне Telegram облако недоступно", () => {
  removeTelegram();
  assert(!isTelegram(), "Telegram определён без данных");
});

await test("сохранение и чтение: несколько чанков", async () => {
  removeTelegram();
  installTelegram();
  assert(isTelegram(), "Telegram не определён");

  const big = snapshot({
    practice: Object.fromEntries(
      Array.from({ length: 10 }, (_, i) => [`l0-t${i + 1}`, { solved: true, code: "x".repeat(400) }])
    ),
  });

  const result = await saveCloud(big);
  assert(result.chunks >= 2, `ожидалось ≥2 чанка, получено ${result.chunks}`);

  const loaded = await loadCloud();
  assert(JSON.stringify(loaded) === JSON.stringify(big), "данные не совпали после круга");
});

await test("битый чанк отклоняется", async () => {
  removeTelegram();
  installTelegram();
  await saveCloud(snapshot());
  storage.set("jq:c1", storage.get("jq:c1").slice(0, -3) + "abc");
  let threw = false;
  try {
    await loadCloud();
  } catch (error) {
    threw = error.message === "cloud-corrupted";
  }
  assert(threw, "повреждение не обнаружено");
});

await test("лишние чанки удаляются при уменьшении", async () => {
  removeTelegram();
  installTelegram();
  const big = snapshot({
    practice: Object.fromEntries(
      Array.from({ length: 10 }, (_, i) => [`l0-t${i + 1}`, { solved: true, code: "x".repeat(400) }])
    ),
  });
  const first = await saveCloud(big);
  const second = await saveCloud(snapshot());
  assert(first.chunks > second.chunks, "подготовка не удалась");
  assert(!storage.has("jq:c" + first.chunks), "лишний чанк остался");
});

removeTelegram();

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed > 0) {
  console.error(`\n${failed} проверок упало`);
  process.exit(1);
}

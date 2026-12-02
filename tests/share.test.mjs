/* Проверка кодирования прогресса в ссылку. Запуск: node tests/share.test.mjs */

import { encodeProgress, decodeProgress, mergeProgress } from "../js/share.js";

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

const progress = {
  topics: { computer: { best: 100, attempts: 2 }, typing: { best: 80, attempts: 1 } },
  attempts: 12,
  correct: 9,
};

const practice = {
  "l0-t1": { solved: true, code: "class Main {}" },
  "l0-t2": { solved: true },
  "l0-t3": { code: "class Main {}" },
};

const roundtrip = (value, taskState) => decodeProgress(encodeProgress(value, taskState));

test("круговой рейс: темы и точность", () => {
  const decoded = roundtrip(progress, {});
  assert(decoded.topics.computer.best === 100, "потерян best");
  assert(decoded.attempts === 12, "потеряны попытки");
  assert(decoded.correct === 9, "потеряны правильные");
});

test("круговой рейс: решённые задачи и код", () => {
  const decoded = roundtrip(progress, practice);
  const ids = decoded.practice.map((entry) => entry.id).sort().join(",");
  assert(ids === "l0-t1,l0-t2", `ожидались l0-t1,l0-t2, получено ${ids}`);
  const first = decoded.practice.find((entry) => entry.id === "l0-t1");
  assert(first.code === "class Main {}", "код решения не перенесён");
});

test("нерешённые задачи не попадают в ссылку", () => {
  const decoded = roundtrip(progress, { "l0-t1": { code: "class Main {}" } });
  assert(decoded.practice.length === 0, "в ссылку попала нерешённая задача");
});

test("старая ссылка без задач открывается", () => {
  const legacy = encodeProgress(progress);
  const decoded = decodeProgress(legacy);
  assert(decoded && Array.isArray(decoded.practice) && decoded.practice.length === 0, "старый формат сломан");
});

test("неизвестные id задач отбрасываются", () => {
  const payload = JSON.stringify({ v: 1, topics: {}, attempts: 0, correct: 0, practice: ["hack", { id: "l0-t1", code: "" }] });
  const bytes = new TextEncoder().encode(payload);
  let binary = "";
  bytes.forEach((b) => { binary += String.fromCharCode(b); });
  const code = btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const decoded = decodeProgress(code);
  assert(decoded.practice.length === 1 && decoded.practice[0].id === "l0-t1", "чужой id не отфильтрован");
});

test("битая ссылка возвращает null", () => {
  assert(decodeProgress("не-base64") === null, "битая ссылка не отклонена");
});

test("слияние: максимум по темам", () => {
  const merged = mergeProgress(
    { topics: { computer: { best: 50, attempts: 1 }, typing: { best: 100, attempts: 1 } }, attempts: 5, correct: 3 },
    { topics: { computer: { best: 100, attempts: 2 }, tools: { best: 60, attempts: 1 } }, attempts: 8, correct: 6 }
  );
  assert(merged.topics.computer.best === 100, "best не максимум");
  assert(merged.topics.typing.best === 100, "потеряна тема");
  assert(merged.topics.tools.best === 60, "новая тема не добавлена");
  assert(merged.attempts === 8, "попытки не максимум");
});

test("длинный код обрезается, ссылка не растёт бесконечно", () => {
  const huge = { "l0-t1": { solved: true, code: "x".repeat(5000) } };
  const code = encodeProgress(progress, huge);
  assert(code.length < 2000, `ссылка слишком длинная: ${code.length}`);
});

test("размер ссылки разумный", () => {
  const code = encodeProgress(progress, practice);
  assert(code.length < 1200, `ссылка слишком длинная: ${code.length}`);
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed > 0) {
  console.error(`\n${failed} проверок упало`);
  process.exit(1);
}

/* Практический блок «Первая практика»: контент, unlock, завершение,
   хранение и share. Запуск: node tests/practice-block.test.mjs */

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

const { LESSONS } = await import("../js/data.js");
const { PRACTICE_TOTAL, ALL_PRACTICE_TOTAL, LECTURES_TOTAL } = await import("./counts.mjs");
const { LECTURES } = await import("../js/lectures.js");
const { PRACTICE_LEVELS, PRACTICE_TASKS } = await import("../js/practice.js");
const {
  PRACTICE_BLOCKS,
  BLOCK_TASKS,
  ALL_PRACTICE_TASKS,
  blockById,
  blockForLecture,
  blockForTask,
  taskInBlock,
} = await import("../js/practice-blocks.js");
const { practiceProgress, blockStat, blockState, blockStates, blockUnlocked } = await import(
  "../js/practice-state.js"
);
const {
  loadPractice,
  markTasksSolved,
  markTaskSolved,
  markLectureRead,
  saveExamBest,
  loadExamBest,
  saveTaskCode,
  snapshot,
  applySnapshot,
  clearAll,
  SCHEMA_VERSION,
} = await import("../js/storage.js");
const { practiceForLecture, lectureState } = await import("../js/lecture-state.js");
const { encodeProgress, decodeProgress } = await import("../js/share.js");

const reset = () => local.clear();
const block = PRACTICE_BLOCKS[0];
const requiredIds = block.tasks.filter((task) => task.required !== false).map((task) => task.id);
const optionalIds = block.tasks.filter((task) => task.required === false).map((task) => task.id);
const words = (text) => String(text || "").trim().split(/\s+/).filter(Boolean).length;

/* ---------- Реестры: лекционная практика не изменилась ---------- */

test("реестр лекционной практики: задачи и лекции 3–7 на месте", () => {
  assert(PRACTICE_TASKS.length === PRACTICE_TOTAL, `PRACTICE_TASKS: ${PRACTICE_TASKS.length} ≠ ${PRACTICE_TOTAL}`);
  assert(practiceForLecture(2).length === 8, `лекция 3: ${practiceForLecture(2).length}`);
  assert(practiceForLecture(3).length === 6, `лекция 4: ${practiceForLecture(3).length}`);
  assert(practiceForLecture(6).length === 8, `лекция 7: ${practiceForLecture(6).length}`);
  assert(PRACTICE_TASKS.every((task) => !("required" in task)), "в старые задачи добавлено поле required");
});

test("лекция 7: 8 задач l1-t1…l1-t8, lecture 7, level 2, описания «Лекция 7.»", () => {
  const tasks = practiceForLecture(6);
  assert(tasks.length === 8, `задач: ${tasks.length}`);
  assert(
    tasks.map((task) => task.id).join(",") === "l1-t1,l1-t2,l1-t3,l1-t4,l1-t5,l1-t6,l1-t7,l1-t8",
    tasks.map((task) => task.id).join(",")
  );
  tasks.forEach((task) => {
    assert(task.lecture === 7, `${task.id}: lecture=${task.lecture}`);
    assert(task.level === 2, `${task.id}: level=${task.level}`);
    assert(task.description.startsWith("Лекция 7."), `${task.id}: описание «${task.description.slice(0, 30)}»`);
  });
  assert(
    PRACTICE_TASKS.every((task) => !task.description.includes("Лекция 9")),
    "осталось описание «Лекция 9»"
  );
});

test("лекция 5 есть в данных и получила 6 задач", () => {
  assert(LESSONS.length === LECTURES_TOTAL, `LESSONS: ${LESSONS.length} ≠ ${LECTURES_TOTAL}`);
  assert(LECTURES.length === LECTURES_TOTAL, `LECTURES: ${LECTURES.length} ≠ ${LECTURES_TOTAL}`);
  assert(LESSONS.some((lesson) => lesson.id === 4), "нет лекции 5 в LESSONS");
  assert(LECTURES.some((lecture) => lecture.id === 4), "нет конспекта лекции 5");
  assert(practiceForLecture(4).length === 6, `лекция 5: ${practiceForLecture(4).length}`);
});

test("задачи блока не попали в практику лекций", () => {
  const lectureIds = new Set(PRACTICE_TASKS.map((task) => task.id));
  assert(ALL_PRACTICE_TASKS.length === ALL_PRACTICE_TOTAL, `ALL_PRACTICE_TASKS: ${ALL_PRACTICE_TASKS.length} ≠ ${ALL_PRACTICE_TOTAL}`);
  assert(BLOCK_TASKS.length === 10, `BLOCK_TASKS: ${BLOCK_TASKS.length}`);
  block.tasks.forEach((task) => assert(!lectureIds.has(task.id), `${task.id} попала в лекционную практику`));
  assert(blockForTask("l0-t1") === null, "лекционная задача привязана к блоку");
  assert(blockForTask("fp-t1") === block, "fp-t1 не найдена в блоке");
});

/* ---------- Контент блока ---------- */

test("блок: id, заголовок, место после лекции 4", () => {
  assert(PRACTICE_BLOCKS.length === 1, `блоков: ${PRACTICE_BLOCKS.length}`);
  assert(block.id === "first-practice", block.id);
  assert(block.title === "Первая практика", block.title);
  assert(block.subtitle === "Домашнее задание «Первая Java программа»", block.subtitle);
  assert(block.afterLectureId === 3, `afterLectureId: ${block.afterLectureId}`);
  assert(block.unlock.kind === "exam", block.unlock.kind);
  assert(block.unlock.lectureId === 3, `unlock.lectureId: ${block.unlock.lectureId}`);
  assert(blockForLecture(3) === block, "блок не найден после лекции 4");
  assert(blockForLecture(2) === null, "блок привязан к лекции 3");
  assert(blockById("first-practice") === block, "blockById не находит блок");
  assert(blockById("nope") === null, "blockById вернул несуществующий блок");
  assert(taskInBlock(block, "fp-t10") === true, "taskInBlock не видит задачу");
  assert(taskInBlock(block, "l0-t1") === false, "taskInBlock принимает чужую задачу");
});

test("блок: 10 задач fp-t1…fp-t10, 6 обязательных и 4 необязательных", () => {
  const ids = block.tasks.map((task) => task.id);
  assert(ids.length === 10, `задач: ${ids.length}`);
  assert(ids.join(",") === "fp-t1,fp-t2,fp-t3,fp-t4,fp-t5,fp-t6,fp-t7,fp-t8,fp-t9,fp-t10", ids.join(","));
  assert(requiredIds.length === 6, `обязательных: ${requiredIds.length}`);
  assert(optionalIds.length === 4, `необязательных: ${optionalIds.length}`);
  assert(requiredIds.join(",") === "fp-t1,fp-t2,fp-t3,fp-t4,fp-t5,fp-t6", requiredIds.join(","));
  assert(optionalIds.join(",") === "fp-t7,fp-t8,fp-t9,fp-t10", optionalIds.join(","));
  block.tasks.forEach((task) => assert(typeof task.required === "boolean", `${task.id}: required не задан`));
});

test("контент обязательных задач соответствует ТЗ", () => {
  const expected = {
    "fp-t1": ["MathOperations", "add", "subtract", "multiply", "divide"],
    "fp-t2": ["findMax"],
    "fp-t3": ["squareArea", "squarePerimeter"],
    "fp-t4": ["convertSecondsToMinutes"],
    "fp-t5": ["findHypotenuse", "Math.sqrt"],
    "fp-t6": ["celsiusToFahrenheit", "fahrenheitToCelsius"],
  };
  Object.entries(expected).forEach(([id, parts]) => {
    const task = block.tasks.find((item) => item.id === id);
    assert(task, `нет задачи ${id}`);
    const source = `${task.starter}\n${task.solution}`;
    parts.forEach((part) => assert(source.includes(part), `${id}: нет ${part}`));
  });
});

test("контент необязательных задач соответствует ТЗ", () => {
  const expected = {
    "fp-t7": ["difference"],
    "fp-t8": ["averageSpeed"],
    "fp-t9": ["circleCircumference", "Math.PI"],
    "fp-t10": ["calculatePercentage"],
  };
  Object.entries(expected).forEach(([id, parts]) => {
    const task = block.tasks.find((item) => item.id === id);
    assert(task, `нет задачи ${id}`);
    const source = `${task.starter}\n${task.solution}`;
    parts.forEach((part) => assert(source.includes(part), `${id}: нет ${part}`));
  });
});

test("схема задач блока: starter/solution/check/hints/время", () => {
  const types = new Set(["exact", "containsAll"]);
  const levelIds = new Set(PRACTICE_LEVELS.map((level) => level.id));
  for (const task of block.tasks) {
    assert(task.starter.includes("class Main"), `${task.id}: в starter нет class Main`);
    assert(task.solution.includes("class Main"), `${task.id}: в solution нет class Main`);
    assert(typeof task.description === "string" && words(task.description) >= 8, `${task.id}: короткое описание`);
    assert(Array.isArray(task.hints) && task.hints.length >= 1 && task.hints.length <= 3, `${task.id}: подсказок ${task.hints?.length}`);
    assert(Number.isInteger(task.difficulty) && task.difficulty >= 1 && task.difficulty <= 3, `${task.id}: difficulty=${task.difficulty}`);
    assert(Number.isFinite(task.minutes) && task.minutes >= 3 && task.minutes <= 30, `${task.id}: minutes=${task.minutes}`);
    assert(levelIds.has(task.level), `${task.id}: нет уровня ${task.level}`);
    assert(task.check && types.has(task.check.type), `${task.id}: тип проверки ${task.check?.type}`);
    if (task.check.type === "exact") {
      assert(typeof task.check.value === "string" && task.check.value.length > 0, `${task.id}: пустое exact`);
    } else {
      assert(Array.isArray(task.check.value) && task.check.value.length > 0, `${task.id}: пустой containsAll`);
    }
    if (task.check.codeIncludes !== undefined) {
      assert(Array.isArray(task.check.codeIncludes), `${task.id}: codeIncludes не массив`);
      task.check.codeIncludes.forEach((part) => assert(typeof part === "string" && part.length > 0, `${task.id}: пустой codeIncludes`));
    }
  }
});

test("id и заголовки уникальны относительно всей практики", () => {
  const ids = ALL_PRACTICE_TASKS.map((task) => task.id);
  assert(new Set(ids).size === ids.length, "дубли id в ALL_PRACTICE_TASKS");
  const titles = new Map();
  for (const task of ALL_PRACTICE_TASKS) {
    const key = task.title.trim();
    assert(!titles.has(key), `${task.id}: дубль названия «${key}» (уже есть ${titles.get(key)})`);
    titles.set(key, task.id);
  }
});

test("конспект-освежение: 5–7 коротких блоков", () => {
  assert(Array.isArray(block.refresh), "refresh не массив");
  assert(block.refresh.length >= 5 && block.refresh.length <= 7, `блоков освежения: ${block.refresh.length}`);
  block.refresh.forEach((item, index) => {
    assert(words(item.heading) >= 1, `блок ${index + 1}: пустой заголовок`);
    assert(words(item.text) >= 8 && words(item.text) <= 40, `блок ${index + 1}: ${words(item.text)} слов`);
  });
});

/* ---------- practiceProgress: обязательные/необязательные ---------- */

test("practiceProgress: старые задачи все обязательные", () => {
  const progress = practiceProgress(PRACTICE_TASKS, {});
  assert(progress.requiredTotal === PRACTICE_TOTAL, `requiredTotal: ${progress.requiredTotal} ≠ ${PRACTICE_TOTAL}`);
  assert(progress.optionalTotal === 0, `optionalTotal: ${progress.optionalTotal}`);
  assert(progress.done === false, "пустой набор закрыт");
});

test("practiceProgress: необязательные не закрывают набор", () => {
  const tasks = [
    { id: "a", required: true },
    { id: "b", required: true },
    { id: "c", required: false },
  ];
  const half = practiceProgress(tasks, { a: { solved: true }, c: { solved: true } });
  assert(half.done === false, "набор закрылся без обязательной b");
  assert(half.requiredSolved === 1 && half.requiredTotal === 2, JSON.stringify(half));
  assert(half.optionalRemaining === 0, "необязательная не учтена");
  const full = practiceProgress(tasks, { a: { solved: true }, b: { solved: true } });
  assert(full.done === true, "набор не закрылся при 2/2 обязательных");
  assert(full.optionalRemaining === 1, "остаток необязательных потерян");
  assert(full.allSolved === false, "allSolved не должен быть true");
});

test("practiceProgress: набор только из необязательных", () => {
  const tasks = [{ id: "a", required: false }, { id: "b", required: false }];
  assert(practiceProgress(tasks, {}).done === false, "пустой набор закрыт");
  assert(practiceProgress(tasks, { a: { solved: true } }).done === false, "набор закрыт частично");
  const done = practiceProgress(tasks, { a: { solved: true }, b: { solved: true } });
  assert(done.done === true && done.requiredTotal === 0, "набор из необязательных не закрылся");
});

/* ---------- Разблокировка ---------- */

test("unlock: без экзамена лекции 4 блок закрыт", () => {
  reset();
  assert(blockState("first-practice").unlocked === false, "блок открыт без экзамена");
  assert(blockState("first-practice").status === "locked", "неверный статус");
});

test("preview: открывает заблокированный блок без изменения прогресса", () => {
  local.clear();
  const locked = blockState("first-practice");
  assert(locked.unlocked === false && locked.status === "locked", "блок не закрыт");
  const preview = blockState("first-practice", undefined, true);
  assert(preview.unlocked === true, "preview не открыл блок");
  assert(preview.preview === true, "нет флага preview");
  assert(preview.status !== "locked", "preview остался locked");
  assert(blockState("first-practice").unlocked === false, "preview записал разблокировку");
});

test("unlock: порог 75, 74 — закрыт, 75 и 100 — открыт", () => {
  reset();
  saveExamBest(3, 74);
  assert(blockState("first-practice").unlocked === false, "74 открыло блок");
  saveExamBest(3, 75);
  assert(blockState("first-practice").unlocked === true, "75 не открыло блок");
  reset();
  saveExamBest(3, 100);
  assert(blockState("first-practice").unlocked === true, "100 не открыло блок");
});

test("unlock: чужой экзамен, чтение и решённая задача не открывают", () => {
  reset();
  saveExamBest(2, 100);
  markLectureRead(3);
  markTaskSolved("fp-t1");
  assert(blockState("first-practice").unlocked === false, "блок открылся не по экзамену лекции 4");
});

test("unlock: неудачная пересдача не запирает блок", () => {
  reset();
  saveExamBest(3, 80);
  saveExamBest(3, 60);
  assert(loadExamBest()["3"] === 80, `best сброшен: ${loadExamBest()["3"]}`);
  assert(blockState("first-practice").unlocked === true, "пересдача заперла блок");
});

test("unlock: lecture.complete не требуется, только экзамен", () => {
  reset();
  saveExamBest(3, 80);
  const lecture = lectureState(3);
  assert(lecture.complete === false, "лекция 4 не должна быть завершена без практики");
  assert(blockState("first-practice").unlocked === true, "блок ждёт завершения лекции 4");
});

test("unlock: blockUnlocked совпадает с состоянием карточки", () => {
  reset();
  const snapshotData = { practice: {}, exams: { 3: 75 } };
  assert(blockUnlocked(block, snapshotData) === blockState("first-practice", snapshotData).unlocked, "правила расходятся");
});

test("unlock: неизвестный kind закрыт (fail-closed)", () => {
  const synthetic = {
    id: "synthetic-unknown",
    title: "Синтетика",
    subtitle: "",
    afterLectureId: 0,
    unlock: { kind: "unknown" },
    refresh: [],
    tasks: [{ id: "u1", required: true }],
  };
  const stat = blockStat(synthetic, { practice: { u1: { solved: true } }, exams: { 0: 100 } });
  assert(stat.unlocked === false, "неизвестный kind открыл блок");
});

/* ---------- Завершение блока ---------- */

test("completion: 5/6 обязательных — блок не закрыт", () => {
  reset();
  saveExamBest(3, 75);
  markTasksSolved(requiredIds.slice(0, 5));
  const stat = blockState("first-practice");
  assert(stat.requiredSolved === 5 && stat.requiredTotal === 6, JSON.stringify(stat));
  assert(stat.complete === false, "блок закрылся на 5/6");
  assert(stat.optionalRemaining === 4, "остаток необязательных");
});

test("completion: 6/6 обязательных — блок засчитан, необязательные остались", () => {
  reset();
  saveExamBest(3, 75);
  markTasksSolved(requiredIds);
  const stat = blockState("first-practice");
  assert(stat.complete === true, "блок не закрылся на 6/6");
  assert(stat.status === "accepted", `статус: ${stat.status}`);
  assert(stat.optionalRemaining === 4, `осталось ${stat.optionalRemaining}`);
  assert(stat.allSolved === false, "все задачи уже решены?");
});

test("completion: 6/6 + 4/4 — полный done", () => {
  reset();
  saveExamBest(3, 75);
  markTasksSolved([...requiredIds, ...optionalIds]);
  const stat = blockState("first-practice");
  assert(stat.allSolved === true, "не все задачи решены");
  assert(stat.status === "done", `статус: ${stat.status}`);
  assert(stat.optionalRemaining === 0, "остаток необязательных");
});

test("completion: 4/6 + 4/4 — блок не закрыт", () => {
  reset();
  saveExamBest(3, 75);
  markTasksSolved([...requiredIds.slice(0, 4), ...optionalIds]);
  const stat = blockState("first-practice");
  assert(stat.requiredSolved === 4 && stat.optionalSolved === 4, JSON.stringify(stat));
  assert(stat.complete === false, "необязательные закрыли блок");
  assert(stat.status === "in-progress", `статус: ${stat.status}`);
});

test("completion: синтетический блок без необязательных", () => {
  const synthetic = {
    id: "synthetic-required",
    title: "Синтетика",
    subtitle: "",
    afterLectureId: 0,
    unlock: { kind: "exam", lectureId: 0 },
    refresh: [],
    tasks: [
      { id: "s1", required: true },
      { id: "s2", required: true },
    ],
  };
  const stat = blockStat(synthetic, { practice: { s1: { solved: true }, s2: { solved: true } }, exams: { 0: 100 } });
  assert(stat.optionalTotal === 0 && stat.optionalRemaining === 0, JSON.stringify(stat));
  assert(stat.complete === true && stat.status === "done", "блок без необязательных не закрылся");
});

test("completion: синтетический блок только из необязательных", () => {
  const synthetic = {
    id: "synthetic-optional",
    title: "Синтетика",
    subtitle: "",
    afterLectureId: 0,
    unlock: { kind: "exam", lectureId: 0 },
    refresh: [],
    tasks: [{ id: "o1", required: false }],
  };
  const partial = blockStat(synthetic, { practice: {}, exams: { 0: 100 } });
  assert(partial.complete === false, "пустой блок из необязательных закрыт");
  const done = blockStat(synthetic, { practice: { o1: { solved: true } }, exams: { 0: 100 } });
  assert(done.complete === true, "блок из необязательных не закрылся после решения");
});

test("blockStates: один блок, состояние совпадает с blockState", () => {
  reset();
  saveExamBest(3, 75);
  markTasksSolved(requiredIds);
  const states = blockStates();
  assert(states.length === 1, `blockStates: ${states.length}`);
  assert(states[0].complete === blockState("first-practice").complete, "blockStates расходится с blockState");
  assert(states[0].afterLectureId === 3, "afterLectureId потерян");
});

/* ---------- Хранение, сброс, share ---------- */

test("storage: fp-* лежат в java-quiz.practice.v1, новых ключей нет", () => {
  reset();
  saveTaskCode("fp-t1", "class Main {}");
  markTaskSolved("fp-t1");
  const data = loadPractice();
  assert(data["fp-t1"].solved === true, "решение не сохранилось");
  assert(data["fp-t1"].code === "class Main {}", "код не сохранился");
  assert(!("srs" in data["fp-t1"]), "srs появился у задачи блока");
  assert(SCHEMA_VERSION === 4, `SCHEMA_VERSION: ${SCHEMA_VERSION}`);
  assert([...local.keys()].every((key) => key.startsWith("java-quiz.")), "появился посторонний ключ");
});

test("cloud: fp-* уезжают в снимок без кода и не затирают локальный код", () => {
  reset();
  saveTaskCode("fp-t2", "class Main { /* мой код */ }");
  markTaskSolved("fp-t2");
  const cloud = snapshot();
  assert(cloud.practice["fp-t2"]?.solved === true, "fp-t2 не попала в снимок");
  assert(!("code" in cloud.practice["fp-t2"]), "код утёк в облако");
  applySnapshot({ practice: { "fp-t2": { solved: true }, "fp-t3": { solved: true } }, updatedAt: 1 });
  const data = loadPractice();
  assert(data["fp-t2"].code === "class Main { /* мой код */ }", "локальный код потерян");
  assert(data["fp-t3"].solved === true, "новая задача не применилась");
});

test("сброс: после clearAll блок снова закрыт и не засчитывается без решения", () => {
  reset();
  saveExamBest(3, 100);
  markTasksSolved(requiredIds);
  clearAll();
  assert(blockState("first-practice").unlocked === false, "блок остался открытым после сброса");
  saveExamBest(3, 100);
  const stat = blockState("first-practice");
  assert(stat.unlocked === true, "экзамен не открыл блок после сброса");
  assert(stat.requiredSolved === 0 && stat.complete === false, "сброс не очистил решения блока");
});

test("share: решённые fp-* кодируются и декодируются", () => {
  const decoded = decodeProgress(
    encodeProgress(
      { topics: {}, attempts: 0, correct: 0 },
      { "fp-t1": { solved: true, code: "class Main {}" }, "fp-t7": { solved: true } }
    )
  );
  assert(decoded, "ссылка не декодировалась");
  const ids = decoded.practice.map((entry) => entry.id).sort().join(",");
  assert(ids === "fp-t1,fp-t7", `получено ${ids}`);
  assert(decoded.practice.find((entry) => entry.id === "fp-t1").code === "class Main {}", "код не перенёсся");
});

test("share: неизвестные id по-прежнему отбрасываются", () => {
  const payload = JSON.stringify({
    v: 1,
    topics: {},
    attempts: 0,
    correct: 0,
    practice: ["hack", { id: "fp-t1", code: "" }],
  });
  const bytes = new TextEncoder().encode(payload);
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  const code = btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const decoded = decodeProgress(code);
  assert(decoded.practice.length === 1 && decoded.practice[0].id === "fp-t1", "чужой id не отфильтрован");
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed > 0) process.exit(1);

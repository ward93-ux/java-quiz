/* Модель главной: hero (8 режимов), числа, маршрут, строки (AC-25…AC-36,
   AC-38…AC-44, AC-47, AC-53). Seed-профили — из ТЗ §8.5. */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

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

/* localStorage-стаб до импорта home.js: модель не должна читать хранилище. */
const local = new Map();
let storageReads = 0;
globalThis.localStorage = {
  getItem: (key) => {
    storageReads += 1;
    return local.has(key) ? local.get(key) : null;
  },
  setItem: (key, value) => local.set(key, String(value)),
  removeItem: (key) => local.delete(key),
  clear: () => local.clear(),
};

const { buildHomeModel, renderHome } = await import("../js/screens/home.js?v=0.170");
const { lectureStates } = await import("../js/lecture-state.js?v=0.170");
const { blockStates } = await import("../js/practice-state.js?v=0.170");
const { loadProgress, loadDraft, migrateStorage, SCHEMA_VERSION } = await import("../js/storage.js?v=0.170");
const { TOPICS, ALL_QUESTIONS } = await import("../js/data.js?v=0.170");

/* Числа контента — из данных, чтобы новая лекция не ломала тест */
const LOCAL_QUESTIONS_BY_LECTURE = {};
TOPICS.forEach((topic) => {
  LOCAL_QUESTIONS_BY_LECTURE[topic.lesson] =
    (LOCAL_QUESTIONS_BY_LECTURE[topic.lesson] || 0) + topic.questions.length;
});

const { TOPIC_IDS, QUESTIONS_TOTAL, QUESTIONS_BY_LECTURE } = await import("./counts.mjs");
const L0 = Array.from({ length: 12 }, (_, index) => `l0-t${index + 1}`);
const CLS = Array.from({ length: 6 }, (_, index) => `cls-t${index + 1}`);
const OBJ = Array.from({ length: 6 }, (_, index) => `obj-t${index + 1}`);
const FP = Array.from({ length: 10 }, (_, index) => `fp-t${index + 1}`);
const ST = Array.from({ length: 6 }, (_, index) => `st-t${index + 1}`);
const L1 = Array.from({ length: 8 }, (_, index) => `l1-t${index + 1}`);

const topicsAll = (best) => Object.fromEntries(TOPIC_IDS.map((id) => [id, { best }]));
const readAll = () => ({ 0: { readAt: 1 }, 1: { readAt: 1 }, 2: { readAt: 1 }, 3: { readAt: 1 }, 4: { readAt: 1 } });
const readFirst = () => ({ 0: { readAt: 1 } });
const allExams = (best) => ({ 0: best, 1: best, 2: best, 3: best, 4: best });

const PROFILES = {
  "SEED-MID": {
    read: readFirst(),
    topics: { computer: { best: 11 } },
    attempts: 9,
    correct: 1,
  },
  "SEED-LECTURE1": {
    read: readFirst(),
    topics: { computer: { best: 80 }, languages: { best: 80 }, choosing: { best: 80 } },
    attempts: 30,
    correct: 26,
    exams: { 0: 80 },
  },
  "SEED-GATE": {
    read: readAll(),
    topics: topicsAll(85),
    attempts: 120,
    correct: 100,
    exams: allExams(80),
    practice: [...L0, ...CLS],
  },
  "SEED-ALL": {
    read: { 0: { readAt: 1 }, 1: { readAt: 1 }, 2: { readAt: 1 }, 3: { readAt: 1 }, 4: { readAt: 1 }, 5: { readAt: 1 }, 6: { readAt: 1 } },
    topics: topicsAll(95),
    attempts: 200,
    correct: 190,
    exams: { 0: 90, 1: 90, 2: 90, 3: 90, 4: 90, 5: 90, 6: 90 },
    practice: [...L0, ...CLS, ...OBJ, ...ST, ...FP, ...L1],
  },
  "SEED-BLOCK-DONE": {
    read: readAll(),
    topics: topicsAll(95),
    attempts: 200,
    correct: 190,
    exams: allExams(90),
    practice: [...L0, ...FP],
  },
  "SEED-BLOCK-INPROGRESS": {
    read: readAll(),
    topics: topicsAll(85),
    attempts: 120,
    correct: 100,
    exams: allExams(80),
    practice: [...L0, ...CLS, ...FP.slice(0, 3)],
  },
  "SEED-BLOCK-ACCEPTED": {
    read: readAll(),
    topics: topicsAll(85),
    attempts: 120,
    correct: 100,
    exams: allExams(80),
    practice: [...L0, ...CLS, ...FP.slice(0, 6)],
  },
  "SEED-EXAM": {
    read: readFirst(),
    topics: { computer: { best: 80 }, languages: { best: 80 }, choosing: { best: 80 } },
    attempts: 30,
    correct: 27,
  },
  "SEED-SUMMARY": {
    topics: { computer: { best: 80 }, languages: { best: 80 }, choosing: { best: 80 } },
    attempts: 30,
    correct: 27,
  },
};

const writeProfile = (profile) => {
  local.clear();
  if (!profile) return;
  local.set("java-quiz.schema.v1", "4");
  local.set("java-quiz.updated.v1", "1796416186912");
  if (profile.read) local.set("java-quiz.lectures.v1", JSON.stringify(profile.read));
  if (profile.exams) local.set("java-quiz.exams.v1", JSON.stringify(profile.exams));
  local.set(
    "java-quiz.v1",
    JSON.stringify({
      topics: profile.topics || {},
      attempts: profile.attempts || 0,
      correct: profile.correct || 0,
    })
  );
  if (profile.practice) {
    local.set(
      "java-quiz.practice.v1",
      JSON.stringify(Object.fromEntries(profile.practice.map((id) => [id, { solved: true }])))
    );
  }
};

const modelFor = (name, overrides = {}) => {
  writeProfile(PROFILES[name]);
  return buildHomeModel({
    lectures: lectureStates(),
    blocks: blockStates(),
    due: 0,
    draft: null,
    progress: loadProgress(),
    questionsByLecture: LOCAL_QUESTIONS_BY_LECTURE,
    questionsTotal: ALL_QUESTIONS.length,
    ...overrides,
  });
};

const renderFor = (name, overrides = {}) => {
  writeProfile(PROFILES[name]);
  const app = { innerHTML: "" };
  renderHome({ app });
  return app.innerHTML;
};

const numbers = (text) => [...text.matchAll(/\d+/g)].map((match) => Number(match[0]));
const between = (source, startToken, endToken) => {
  const start = source.indexOf(startToken);
  const end = source.indexOf(endToken, start);
  return start >= 0 && end > start ? source.slice(start + startToken.length, end) : "";
};

/* ---------- AC-25 ---------- */

test("AC-25: форма модели и hero, ноль обращений к localStorage за вызов", () => {
  const fixture = {
    lectures: [],
    blocks: [],
    due: 0,
    draft: null,
    progress: null,
    questionsByLecture: {},
    questionsTotal: QUESTIONS_TOTAL,
  };
  const before = storageReads;
  const model = buildHomeModel(fixture);
  assert(storageReads === before, `модель прочитала localStorage ${storageReads - before} раз`);
  ["stats", "lectures", "blocks", "blockDone", "currentLectureId", "hero"].forEach((key) =>
    assert(key in model, `нет ключа ${key}`)
  );
  ["mode", "kicker", "title", "meta", "meter", "meterRow", "cta", "action", "actionData", "blockId"].forEach(
    (key) => assert(key in model.hero, `hero: нет ${key}`)
  );
  assert(typeof document === "undefined", "тест не должен зависеть от DOM");
});

/* ---------- AC-26: S1 ---------- */

test("AC-26: S1 due и S1+draft review", () => {
  const model = modelFor("SEED-MID", { due: 4 });
  assert(model.hero.mode === "due", `mode=${model.hero.mode}`);
  assert(model.hero.title === "Повторение", `title=${model.hero.title}`);
  assert(model.hero.meta === "Пора повторить: 4", `meta=${model.hero.meta}`);
  assert(model.hero.meter === null, "meter должен быть null");
  assert(model.hero.cta === "Повторить", `cta=${model.hero.cta}`);
  assert(model.hero.action === "review", `action=${model.hero.action}`);
  assert(model.hero.actionData.topic === "review", `topic=${model.hero.actionData.topic}`);

  const resumed = modelFor("SEED-MID", {
    due: 4,
    draft: { topicId: "review", index: 1, queue: [1, 2, 3] },
  });
  assert(resumed.hero.cta === "Продолжить", `cta=${resumed.hero.cta}`);
  assert(resumed.hero.action === "resume", `action=${resumed.hero.action}`);
});

/* ---------- AC-27: S2 ---------- */

test("AC-27: SEED-MID — S2 «в процессе», пустой — «начать»", () => {
  const mid = modelFor("SEED-MID");
  assert(mid.hero.mode === "topics", `mode=${mid.hero.mode}`);
  assert(mid.hero.title === "Как выбрать язык", `title=${mid.hero.title}`);
  assert(mid.hero.meta === "в процессе · 3 темы · 27 вопросов", `meta=${mid.hero.meta}`);
  assert(mid.hero.meter.value === 0, `meter=${mid.hero.meter.value}`);
  assert(mid.hero.meterRow.left === "темы 0 / 3", `meterRow=${mid.hero.meterRow.left}`);
  assert(mid.hero.cta === "Продолжить", `cta=${mid.hero.cta}`);
  assert(mid.hero.action === "open-lecture", `action=${mid.hero.action}`);
  assert(mid.hero.actionData.lecture === "0", `lecture=${mid.hero.actionData.lecture}`);

  writeProfile(null);
  const empty = buildHomeModel({
    lectures: lectureStates(),
    blocks: blockStates(),
    due: 0,
    draft: null,
    progress: loadProgress(),
    questionsByLecture: LOCAL_QUESTIONS_BY_LECTURE,
    questionsTotal: ALL_QUESTIONS.length,
  });
  assert(empty.hero.mode === "topics", `empty mode=${empty.hero.mode}`);
  assert(empty.lectures[0].status === "начать", `status=${empty.lectures[0].status}`);
  assert(empty.hero.cta === "Начать", `cta=${empty.hero.cta}`);
  assert(empty.hero.meter.value === 0, `meter=${empty.hero.meter.value}`);
});

/* ---------- AC-28: S3 ---------- */

test("AC-28: S3 — конспект, не экзамен", () => {
  const model = modelFor("SEED-SUMMARY");
  assert(model.hero.mode === "summary", `mode=${model.hero.mode}`);
  assert(model.hero.cta === "Открыть конспект", `cta=${model.hero.cta}`);
  assert(model.hero.action === "open-summary", `action=${model.hero.action}`);
  assert(model.hero.action !== "lecture-exam", "S3 не должен вести в экзамен");
});

/* ---------- #126: S3 с теорией ---------- */

test("#126: S3 с теорией — «Открыть теорию», а не конспект", () => {
  const lecture = {
    id: 1,
    title: "Java и её характеристики",
    read: false,
    unlocked: true,
    complete: false,
    allTopics: true,
    topics: [{ id: "tools", title: "JVM, JRE и JDK", best: 80, passed: true }],
    practice: { total: 0, solved: 0, done: true },
    exam: { best: null, passed: false },
  };
  const model = buildHomeModel({
    lectures: [lecture],
    blocks: [],
    due: 0,
    draft: null,
    progress: loadProgress(),
    questionsByLecture: { 1: 51 },
    questionsTotal: 51,
    theory: { 1: { total: 9, done: 0, firstTry: 0, withHelp: 0, readOnly: 2, finished: false } },
  });
  assert(model.hero.mode === "theory", `mode=${model.hero.mode}`);
  assert(model.hero.cta === "Открыть теорию", `cta=${model.hero.cta}`);
  assert(model.hero.action === "open-theory", `action=${model.hero.action}`);
  assert(model.hero.actionData.lecture === "1", `lecture=${model.hero.actionData.lecture}`);
  assert(model.hero.actionData.mode === undefined, "mode до финала");

  const replay = buildHomeModel({
    lectures: [lecture],
    blocks: [],
    due: 0,
    draft: null,
    progress: loadProgress(),
    questionsByLecture: { 1: 51 },
    questionsTotal: 51,
    theory: { 1: { total: 9, done: 9, firstTry: 6, withHelp: 1, readOnly: 2, finished: true } },
  });
  assert(replay.hero.cta === "Повторить теорию", `cta=${replay.hero.cta}`);
  assert(replay.hero.actionData.mode === "replay", "нет replay");
});

/* ---------- AC-29: S4 ---------- */

test("AC-29: S4 — экзамен лекции 1", () => {
  const model = modelFor("SEED-EXAM");
  assert(model.hero.mode === "exam", `mode=${model.hero.mode}`);
  assert(model.hero.title === "Экзамен · Лекция 1", `title=${model.hero.title}`);
  assert(model.hero.meta === "темы 3 / 3 · порог 75%", `meta=${model.hero.meta}`);
  assert(model.hero.cta === "Начать экзамен", `cta=${model.hero.cta}`);
  assert(model.hero.action === "lecture-exam", `action=${model.hero.action}`);
  assert(model.hero.actionData.lecture === "0", `lecture=${model.hero.actionData.lecture}`);
});

/* ---------- AC-30: S5 ---------- */

test("AC-30: SEED-BLOCK-DONE — S5 практика лекции 4", () => {
  const model = modelFor("SEED-BLOCK-DONE");
  assert(model.hero.mode === "practice", `mode=${model.hero.mode}`);
  assert(model.hero.meta === "практика 0 / 6", `meta=${model.hero.meta}`);
  assert(model.hero.cta === "К практике", `cta=${model.hero.cta}`);
  assert(model.hero.action === "open-lecture-practice", `action=${model.hero.action}`);
  assert(model.hero.actionData.lecture === "3", `lecture=${model.hero.actionData.lecture}`);
});

/* ---------- AC-31: S6 × 3 ---------- */

test("AC-31: hero ведёт в 05, практика — milestone между 04 и 05", () => {
  const available = modelFor("SEED-GATE");
  assert(available.hero.title === "Объекты", `title=${available.hero.title}`);
  assert(
    available.hero.action === "open-lecture-practice" || available.hero.action === "open-lecture",
    `action=${available.hero.action}`
  );

  const gate = renderFor("SEED-GATE");
  assert(/class="practice-milestone[^"]*"[^>]*data-state="available"/.test(gate), "GATE: нет available milestone");
  assert(gate.includes("Первая практика"), "GATE: нет названия практики");
  assert(gate.includes("6 обязательных · 4 по желанию"), "GATE: нет меты практики");
  const route = gate.slice(gate.indexOf('<div class="rows">'));
  assert(route.indexOf('data-lecture="3"') < route.indexOf("practice-milestone"), "практика не после 04");
  assert(route.indexOf("practice-milestone") < route.indexOf('data-lecture="4"'), "практика не перед 05");

  const inProgress = renderFor("SEED-BLOCK-INPROGRESS");
  assert(/class="practice-milestone[^"]*"[^>]*data-state="in-progress"/.test(inProgress), "in-progress milestone");
  assert(inProgress.includes("в процессе"), "in-progress статус");

  const accepted = renderFor("SEED-BLOCK-ACCEPTED");
  assert(/class="practice-milestone[^"]*"[^>]*data-state="accepted"[^>]*data-focus="optional"/.test(accepted), "accepted milestone/focus");
  assert(accepted.includes("принята"), "accepted статус");
  assert(accepted.includes("Обязательные закрыты — осталось 4 необязательных"), "accepted reason");
});

/* ---------- AC-32: S7 ---------- */

test("AC-32: SEED-ALL — S7 через blockDone", () => {
  const model = modelFor("SEED-ALL");
  assert(model.hero.mode === "allDone", `mode=${model.hero.mode}`);
  assert(model.hero.blockId === "first-practice", `blockId=${model.hero.blockId}`);
  assert(model.hero.title === "Первая практика", `title=${model.hero.title}`);
  assert(model.hero.meta === "Все 10 задач решены", `meta=${model.hero.meta}`);
  assert(model.hero.meter === null, "meter должен быть null");
  assert(model.hero.cta === "К практике", `cta=${model.hero.cta}`);
  assert(model.hero.action === "nav-practice", `action=${model.hero.action}`);
  assert(model.blockDone && model.blockDone.status === "done", "blockDone не done");
  assert(!["start", "resume"].includes(model.hero.action), "S7 не должен предлагать «Начать»");
});

/* ---------- AC-33: S8 ---------- */

test("AC-33: S8 fallback с блоками [] и с пустым курсом", () => {
  const noBlocks = modelFor("SEED-ALL", { blocks: [] });
  assert(noBlocks.hero.mode === "fallback", `mode=${noBlocks.hero.mode}`);
  assert(noBlocks.hero.title === "Все темы подряд", `title=${noBlocks.hero.title}`);
  assert(noBlocks.hero.meta === `${QUESTIONS_TOTAL} вопросов`, `meta=${noBlocks.hero.meta}`);
  assert(noBlocks.hero.cta === "Начать", `cta=${noBlocks.hero.cta}`);
  assert(noBlocks.hero.action === "start", `action=${noBlocks.hero.action}`);

  const emptyCourse = modelFor("SEED-MID", { lectures: [], blocks: [] });
  assert(emptyCourse.hero.mode === "fallback", `empty mode=${emptyCourse.hero.mode}`);
  assert(emptyCourse.hero.title !== "" && emptyCourse.hero.meta !== "", "пустой hero");

  const drafted = modelFor("SEED-MID", {
    lectures: [],
    blocks: [],
    draft: { topicId: "all", index: 2, queue: [1, 2, 3] },
  });
  assert(drafted.hero.cta === "Продолжить", `draft cta=${drafted.hero.cta}`);
  assert(drafted.hero.action === "resume", `draft action=${drafted.hero.action}`);
});

/* ---------- AC-34 ---------- */

test("AC-34: вопросы 27/51/33/21/24/22/21, всего 199, accuracy из progress", () => {
  const mid = modelFor("SEED-MID");
  assert(mid.stats.questionsTotal === QUESTIONS_TOTAL, `questionsTotal=${mid.stats.questionsTotal}`);
  assert(
    mid.lectures.map((lecture) => lecture.questions).join(",") === QUESTIONS_BY_LECTURE.join(","),
    `questions: ${mid.lectures.map((lecture) => lecture.questions).join(",")}`
  );
  const accuracy = (name) => modelFor(name).stats.accuracy;
  assert(accuracy("SEED-MID") === 11, `MID=${accuracy("SEED-MID")}`);
  assert(accuracy("SEED-EXAM") === 90, `EXAM=${accuracy("SEED-EXAM")}`);
  assert(accuracy("SEED-GATE") === 83, `GATE=${accuracy("SEED-GATE")}`);
  assert(accuracy("SEED-ALL") === 95, `ALL=${accuracy("SEED-ALL")}`);
  assert(accuracy("SEED-BLOCK-DONE") === 95, `BLOCK-DONE=${accuracy("SEED-BLOCK-DONE")}`);

  writeProfile(null);
  assert(
    buildHomeModel({ lectures: [], blocks: [], questionsTotal: QUESTIONS_TOTAL }).stats.accuracy === null,
    "пустой профиль: accuracy не null"
  );
});

/* ---------- AC-35: число модели = число в разметке ---------- */

test("AC-35: .is-now у currentLectureId, числа маршрута и hero совпадают", () => {
  [
    ["SEED-MID", 0],
    ["SEED-EXAM", 0],
    ["SEED-BLOCK-DONE", 3],
  ].forEach(([name, expectedId]) => {
    const model = modelFor(name);
    const html = renderFor(name);
    const nowRow = html.match(
      /class="route-row is-now"[^>]*data-action="open-lecture" data-lecture="(\d+)"/
    );
    assert(Boolean(nowRow), `${name}: нет .is-now`);
    assert(Number(nowRow[1]) === expectedId, `${name}: is-now=${nowRow[1]}`);
    assert(model.currentLectureId === expectedId, `${name}: current=${model.currentLectureId}`);

    const lecture = model.lectures[expectedId];
    const rowHtml = html.slice(html.indexOf(nowRow[0]), html.indexOf("</button>", html.indexOf(nowRow[0])));
    const rowNums = numbers(between(rowHtml, '<span class="route-row__meta">', "</span>"));
    const expectedRow = [lecture.topicsTotal, lecture.questions];
    if (lecture.practiceTotal > 0) expectedRow.push(lecture.practiceSolved, lecture.practiceTotal);
    assert(
      rowNums.join(",") === expectedRow.join(","),
      `${name}: строка ${rowNums.join(",")} ≠ ${expectedRow.join(",")}`
    );

    const heroNums = numbers(between(html, '<p class="home-hero__meta">', "</p>"));
    let expectedHero = [];
    if (model.hero.mode === "topics") {
      expectedHero = [lecture.topicsTotal, lecture.questions];
    } else if (model.hero.mode === "exam") {
      expectedHero = [lecture.topicsTotal, lecture.topicsTotal, 75];
    } else if (model.hero.mode === "practice") {
      expectedHero = [lecture.practiceSolved, lecture.practiceTotal];
    }
    assert(
      heroNums.join(",") === expectedHero.join(","),
      `${name}: hero ${heroNums.join(",")} ≠ ${expectedHero.join(",")}`
    );
    assert(
      html.indexOf("route-row is-now") === html.lastIndexOf("route-row is-now"),
      `${name}: .is-now больше одной строки`
    );
  });
});

/* ---------- AC-36: множество action ---------- */

test("AC-36: все action героя из контракта, тост не предлагается", () => {
  const allowed = new Set([
    "open-lecture",
    "open-summary",
    "open-theory",
    "lecture-exam",
    "open-lecture-practice",
    "open-practice-block",
    "review",
    "resume",
    "start",
    "nav-practice",
  ]);
  const seen = new Set();
  [...Object.keys(PROFILES), "empty"].forEach((name) => {
    const model =
      name === "empty"
        ? (writeProfile(null),
          buildHomeModel({
            lectures: lectureStates(),
            blocks: blockStates(),
            due: 0,
            draft: null,
            progress: loadProgress(),
            questionsByLecture: LOCAL_QUESTIONS_BY_LECTURE,
            questionsTotal: ALL_QUESTIONS.length,
          }))
        : modelFor(name);
    assert(allowed.has(model.hero.action), `${name}: action=${model.hero.action}`);
    seen.add(model.hero.action);
  });
  const fallback = modelFor("SEED-MID", { lectures: [], blocks: [] });
  assert(fallback.hero.action === "start", `fallback action=${fallback.hero.action}`);
  ["open-lecture", "open-summary", "lecture-exam", "open-lecture-practice", "nav-practice", "start"].forEach(
    (action) => assert(seen.has(action) || action === "start", `не встретился action ${action}`)
  );
});

/* ---------- AC-68: схема и старый снимок ---------- */

test("AC-68: SCHEMA_VERSION 4, старый набор ключей читается без миграции", () => {
  writeProfile(PROFILES["SEED-MID"]);
  assert(SCHEMA_VERSION === 4, `SCHEMA_VERSION=${SCHEMA_VERSION}`);
  const migrated = migrateStorage();
  assert(migrated.to === 4, `migrateStorage.to=${migrated.to}`);
  const model = modelFor("SEED-MID");
  assert(model.stats.lecturesDone === 0, `lecturesDone=${model.stats.lecturesDone}`);
  assert(model.stats.questionsTotal === QUESTIONS_TOTAL, `questionsTotal=${model.stats.questionsTotal}`);
  assert(model.stats.accuracy === 11, `accuracy=${model.stats.accuracy}`);
});

/* ---------- AC-38/39: маршрут ---------- */

test("AC-38: 7 строк 01–07, мета по plural, статусы, min-height", () => {
  const html = renderFor("SEED-LECTURE1");
  const rows = [...html.matchAll(/class="route-row[^"]*" data-action="open-lecture" data-lecture="(\d)"/g)];
  assert(rows.length === 7, `строк: ${rows.length}`);
  const nums = [...html.matchAll(/<span class="route-row__num">(\d\d)<\/span>/g)].map((m) => m[1]);
  assert(nums.join(",") === "01,02,03,04,05,06,07", `номера: ${nums.join(",")}`);
  const statuses = [...html.matchAll(/<span class="route-row__status[^"]*">([^<]+)<\/span>/g)].map((m) =>
    m[1].trim()
  );
  assert(statuses.join(",") === "пройдена,начать,закрыта,закрыта,закрыта,закрыта,закрыта", `статусы: ${statuses.join(",")}`);
  const metas = [...html.matchAll(/<span class="route-row__meta">([^<]+)<\/span>/g)].map((m) => m[1]);
  assert(
    metas.join("|") ===
      "3 темы · 27 вопросов|6 тем · 51 вопрос|3 темы · 33 вопроса · 0 / 8 практики|2 темы · 21 вопрос · 0 / 6 практики|3 темы · 24 вопроса · 0 / 6 практики|3 темы · 22 вопроса · 0 / 6 практики|2 темы · 21 вопрос · 0 / 8 практики",
    `мета: ${metas.join("|")}`
  );
  const css = readFileSync(join(ROOT, "css/styles.css"), "utf8");
  assert(/\.route-row\s*\{[^}]*min-height: 62px/.test(css), "у .route-row нет min-height 62");
});

test("AC-39: причины у закрытых строк, у открытых причины нет", () => {
  const html = renderFor("SEED-MID");
  const reasons = [...html.matchAll(/<span class="route-row__reason">([^<]+)<\/span>/g)].map((m) =>
    m[1].trim()
  );
  assert(
    reasons.join(",") === "нужен экзамен лекции 1,нужен экзамен лекции 2,нужен экзамен лекции 3,нужен экзамен лекции 4,нужен экзамен лекции 5,нужен экзамен лекции 6",
    `причины: ${reasons.join(",")}`
  );
  const model = modelFor("SEED-MID");
  assert(model.lectures[0].reason === null, "у открытой лекции есть причина");
  assert(model.lectures[1].reason === "нужен экзамен лекции 1", `reason=${model.lectures[1].reason}`);
});

/* ---------- AC-41: сегменты ---------- */

test("AC-41: сегменты у открытых, линия-печать у пройденных, у закрытых ничего", () => {
  const gate = renderFor("SEED-GATE");
  const segs = [...gate.matchAll(/<span class="route-row__seg" aria-hidden="true">([\s\S]*?)<\/span>/g)].map(
    (m) => (m[1].match(/<i/g) || []).length
  );
  /* #124 вариант C: у пройденных вместо сегментов одна линия-печать. */
  const seals = (gate.match(/route-row__line--seal/g) || []).length;
  assert(seals === 4, `линий-печатей: ${seals}`);
  assert(segs.join(",") === "4,4,4", `сегменты GATE: ${segs.join(",")}`);

  const lecture1 = renderFor("SEED-LECTURE1");
  const segs2 = [...lecture1.matchAll(/<span class="route-row__seg" aria-hidden="true">([\s\S]*?)<\/span>/g)].map(
    (m) => (m[1].match(/<i/g) || []).length
  );
  /* Первая лекция пройдена — у неё линия-печать, сегменты остались у второй. */
  assert((lecture1.match(/route-row__line--seal/g) || []).length === 1, "нет линии-печати у пройденной");
  assert(segs2.join(",") === "3", `сегменты LECTURE1: ${segs2.join(",")}`);
  assert(/class="route-row[^"]*is-done/.test(lecture1), "у пройденной строки нет класса is-done");
  assert(lecture1.includes('class="is-now"'), "нет первого невыполненного сегмента");
});

/* ---------- AC-42/43: строка «Практики» ---------- */

test("AC-42: блок — available и locked", () => {
  const gate = renderFor("SEED-GATE");
  assert(/class="practice-milestone[^"]*"[^>]*data-action="open-practice-block"[^>]*data-block="first-practice"[^>]*data-state="available"/.test(gate), "GATE: нет available milestone");
  assert(gate.includes("6 обязательных · 4 по желанию"), "GATE: мета практики не та");
  assert(gate.includes("Блок закроют 6 обязательных задач"), "GATE: нет причины available");

  const mid = renderFor("SEED-MID");
  assert(/class="practice-milestone[^"]*"[^>]*data-state="locked"/.test(mid), "MID: нет locked milestone");
  assert(mid.includes("Откроется после экзамена лекции 4 — порог 75%"), "MID: причина locked не та");
  assert(mid.includes("закрыта"), "MID: нет статуса «закрыта»");
});

test("AC-43: accepted — focus=optional и строка про необязательные", () => {
  const html = renderFor("SEED-BLOCK-ACCEPTED");
  assert(/data-state="accepted"[^>]*data-focus="optional"/.test(html), "нет data-focus=optional");
  assert(html.includes("Обязательные закрыты — осталось 4 необязательных"), "нет строки accepted");
  assert(html.includes("принята"), "нет статуса «принята»");
});

/* ---------- AC-44: тренировка ---------- */

test("AC-44/AC-05: отдельной строки «Повторение» нет, «Все темы подряд» осталась", () => {
  const html = renderFor("SEED-MID");
  /* #47 v0.8: повторение живёт в карточке дня, reviewRow удалён. */
  assert(!/train-row[^>]*data-action="review"/.test(html), "reviewRow вернулся");
  assert(!html.includes("На сегодня всё повторено"), "вернулась копия reviewRow");
  assert(/class="train-row" data-action="start" data-topic="all"/.test(html), "нет start/all");
  assert(html.includes(`${QUESTIONS_TOTAL} вопросов`), "нет «178 вопросов»");
  assert(html.includes("Случайные вопросы из всех лекций — проверка перед зачётом."), "нет копии all");

  writeProfile(PROFILES["SEED-MID"]);
  local.set(
    "java-quiz.draft.v1",
    JSON.stringify({
      v: 1,
      topicId: "all",
      title: "Все темы",
      index: 0,
      queue: [{ t: "computer", i: 0, o: [0, 1, 2, 3] }],
      answers: [null],
      selected: null,
    })
  );
  const app = { innerHTML: "" };
  renderHome({ app });
  assert(/data-action="resume" data-topic="all"/.test(app.innerHTML), "draft all: нет resume");
  assert(app.innerHTML.includes("Продолжить"), "draft all: нет «Продолжить»");
  assert(loadDraft() && loadDraft().topicId === "all", "черновик не читается");
});

/* ---------- AC-47/53: чистая главная и пустой профиль ---------- */

test("AC-47: на главной нет старых карточек и «Объяснения кода»", () => {
  const html = renderFor("SEED-GATE");
  ["lecture-card", "topic-card", "chips", "review-banner", "Объяснение кода"].forEach((needle) =>
    assert(!html.includes(needle), `на главной остался «${needle}»`)
  );
});

test("AC-53: пустой профиль — «Ур. 1», «—», план дня и «Начать»", () => {
  writeProfile(null);
  const app = { innerHTML: "" };
  renderHome({ app });
  const html = app.innerHTML;
  /* #47: старые числа лекций/вопросов со стрипа ушли (AC-23). */
  assert(!html.includes(">0 / 6<"), "вернулось «0 / 6 лекций»");
  assert(!html.includes(`>${QUESTIONS_TOTAL}</span><span class="stat-strip__label"`), "вернулись вопросы в стрипе");
  assert(html.includes("Ур. 1"), "нет «Ур. 1»");
  assert(html.includes('class="stat-strip stat-strip--r"'), "нет стрипа R");
  assert(html.includes(">—<"), "нет «—» (серия/точность)");
  assert(html.includes("План на сегодня"), "нет карточки дня");
  assert(html.includes("Начать 5 минут"), "нет CTA плана");
  assert(/<section class="home-hero" hidden>/.test(html), "hero не скрыт при карточке");
  assert(!html.includes('class="home-hero__title" tabindex="-1" data-screen-focus'), "hero отдаёт фокус");
  assert((html.match(/<h1/g) || []).length === 1, "h1 не один");
  assert(html.includes('data-screen-focus'), "нет data-screen-focus");
  assert(html.includes('class="meter" aria-hidden="true"'), "meter без aria-hidden");
  assert(html.includes('class="route-row__seg" aria-hidden="true"'), "сегменты без aria-hidden");
});

/* ---------- Итог ---------- */

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);

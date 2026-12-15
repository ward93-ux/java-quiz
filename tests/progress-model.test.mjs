/* Чистая модель прогресса: сводка, окно активности, шаги, группы, баннер. */

import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  LECTURES as FIXTURE_LESSONS,
  TOPICS as FIXTURE_TOPICS,
  PRACTICE_TASKS as FIXTURE_PRACTICE,
} from "./fixtures/course.mjs";

const PRACTICE_TOTAL = FIXTURE_PRACTICE.length;
const [T0, T1, T2] = FIXTURE_TOPICS;
const COURSE = {
  lessons: FIXTURE_LESSONS,
  topics: FIXTURE_TOPICS,
  practiceTasks: FIXTURE_PRACTICE,
};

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

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

const {
  buildProgressModel,
  activityWindow,
  buildSteps,
  buildGroups,
  buildBanner,
  topicSrsStats,
} = await import("../js/progress-model.js");
const { mskDayKey, shiftDay } = await import("../js/daily-series.js");

/* Фиксированное «сейчас»: 05.12.2026, 12:00 (окно 22.11–05.12). */
const NOW = new Date(2026, 11, 5, 12, 0, 0, 0).getTime();

const dayKeyOf = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const shiftKey = (daysAgo) => {
  const date = new Date(NOW);
  date.setDate(date.getDate() - daysAgo);
  return dayKeyOf(date);
};

const SEED_P1 = {
  progress: { topics: { [T0.id]: { best: 11, attempts: 1 } }, attempts: 9, correct: 1 },
  daily: { [shiftKey(0)]: 9 },
  quizDaily: { [shiftKey(0)]: { n: 9, c: 1 } },
  practice: {},
  srs: {},
  due: 0,
};

const model = (overrides = {}) =>
  buildProgressModel({ ...SEED_P1, ...COURSE, now: NOW, ...overrides });

const FIXTURE_TOPIC_IDS = FIXTURE_TOPICS.map((topic) => topic.id);

/* ---------- сводка ---------- */

test("пустой профиль: empty, «—», нули, 0 / задачи", () => {
  const result = buildProgressModel({
    ...COURSE,
    progress: { topics: {}, attempts: 0, correct: 0 },
    due: 0,
    now: NOW,
  });
  assert(result.empty === true, "empty не true");
  assert(result.summary.accuracy === "—", `accuracy: ${result.summary.accuracy}`);
  assert(result.summary.accuracyLine === "за неделю: нет ответов", result.summary.accuracyLine);
  assert(result.summary.attemptsLabel === "ответов", result.summary.attemptsLabel);
  assert(result.summary.tasks.solved === 0, "solved");
  assert(result.summary.tasks.total === PRACTICE_TOTAL, `total: ${result.summary.tasks.total} ≠ ${PRACTICE_TOTAL}`);
  assert(result.summary.due === 0, "due");
  assert(result.head.meta === "—", `head: ${result.head.meta}`);
});

test("SEED-P1: 11% точности, 9 ответов, за неделю 11%", () => {
  const result = model();
  assert(result.empty === false, "empty");
  assert(result.summary.accuracy === "11%", result.summary.accuracy);
  assert(result.summary.attempts === 9, "attempts");
  assert(result.summary.attemptsLabel === "ответов", result.summary.attemptsLabel);
  assert(result.summary.accuracyLine === "за неделю 11%", result.summary.accuracyLine);
  assert(result.head.meta === "сегодня", result.head.meta);
});

test("склонение: 1 ответ / 2 ответа / 5 ответов", () => {
  const one = model({ progress: { topics: {}, attempts: 1, correct: 1 } });
  const two = model({ progress: { topics: {}, attempts: 2, correct: 1 } });
  const five = model({ progress: { topics: {}, attempts: 5, correct: 2 } });
  assert(one.summary.attemptsLabel === "ответ", one.summary.attemptsLabel);
  assert(one.summary.accuracy === "100%", one.summary.accuracy);
  assert(two.summary.attemptsLabel === "ответа", two.summary.attemptsLabel);
  assert(five.summary.attemptsLabel === "ответов", five.summary.attemptsLabel);
});

test("дельта точности: данные предыдущей недели дают (знак)", () => {
  const result = model({
    quizDaily: { [shiftKey(0)]: { n: 9, c: 1 }, [shiftKey(9)]: { n: 4, c: 2 } },
  });
  assert(result.summary.accuracyLine === "за неделю 11% (-39)", result.summary.accuracyLine);
});

test("дельта точности: рост показывает +", () => {
  const result = model({
    quizDaily: { [shiftKey(0)]: { n: 9, c: 7 }, [shiftKey(9)]: { n: 4, c: 2 } },
  });
  assert(result.summary.accuracyLine === "за неделю 78% (+28)", result.summary.accuracyLine);
});

test("нет ответов за неделю — «за неделю: нет ответов»", () => {
  const result = model({ daily: {}, quizDaily: {} });
  assert(result.summary.accuracyLine === "за неделю: нет ответов", result.summary.accuracyLine);
});

test("задачи считаются только по PRACTICE_TASKS и только решённые", () => {
  const result = model({
    practice: {
      [FIXTURE_PRACTICE[0].id]: { solved: true, code: "" },
      [FIXTURE_PRACTICE[1].id]: { solved: false },
      "unknown-task": { solved: true },
    },
  });
  assert(result.summary.tasks.solved === 1, `solved: ${result.summary.tasks.solved}`);
  assert(result.summary.tasks.total === PRACTICE_TOTAL, "total");
});

test("due берётся из входа, а не считается из srs (F04)", () => {
  const srs = {
    [`${T0.id}:0`]: { streak: 1, due: NOW - 1000 },
    [`${T0.id}:1`]: { streak: 1, due: NOW - 1000 },
  };
  const result = model({ srs, due: 3 });
  assert(result.summary.due === 3, `due: ${result.summary.due}`);
  assert(result.empty === false, "empty");
});

test("due: NaN / отрицательный / отсутствующий → 0", () => {
  assert(model({ due: NaN }).summary.due === 0, "NaN");
  assert(model({ due: -5 }).summary.due === 0, "отрицательный");
  assert(model({ due: undefined }).summary.due === 0, "undefined");
});

/* ---------- активность ---------- */

test("окно 14 дней, последний день — «сегодня», ключи по dayKey", () => {
  const activity = activityWindow(SEED_P1.daily, SEED_P1.quizDaily, NOW);
  assert(activity.days.length === 14, `дней: ${activity.days.length}`);
  assert(activity.days[13].key === "2026-12-05", activity.days[13].key);
  assert(activity.days[0].key === "2026-11-22", activity.days[0].key);
  assert(activity.days[0].label === "22 нояб.", activity.days[0].label);
});

test("SEED-P1: 14 баров, один активный, height 34, остальные 0", () => {
  const activity = model().activity;
  assert(activity.days.length === 14, "14");
  assert(activity.days.filter((day) => day.isOn).length === 1, "активных не 1");
  const active = activity.days[13];
  assert(active.height === 34, `height: ${active.height}`);
  assert(activity.days.slice(0, 13).every((day) => !day.isOn && day.height === 0), "нулевые дни");
  assert(activity.total === 9 && activity.week === 9 && activity.today === 9, "суммы");
  assert(activity.streak === 1, `streak: ${activity.streak}`);
});

test("высоты: 3 / 6 / 9 при max 9 → 11 / 23 / 34", () => {
  const daily = { [shiftKey(2)]: 3, [shiftKey(1)]: 6, [shiftKey(0)]: 9 };
  const activity = model({ daily }).activity;
  const heights = activity.days.slice(-3).map((day) => day.height);
  assert(heights.join(",") === "11,23,34", heights.join(","));
});

test("SEED-P3: серия 3 дня, за неделю 11, высоты 14 / 34 / 27", () => {
  const daily = { [shiftKey(2)]: 2, [shiftKey(1)]: 5, [shiftKey(0)]: 4 };
  const activity = model({ daily }).activity;
  assert(activity.streak === 3, `streak: ${activity.streak}`);
  assert(activity.week === 11, `week: ${activity.week}`);
  assert(activity.days.slice(-3).map((day) => day.height).join(",") === "14,34,27", "высоты");
});

test("разрыв серии: сегодня 0 — серия 0", () => {
  const daily = { [shiftKey(1)]: 5, [shiftKey(0)]: 0 };
  assert(model({ daily }).activity.streak === 0, "серия не 0");
});

test("aria-label спарклайна", () => {
  assert(
    model().activity.aria === "Активность за 14 дней: 9 ответов, сегодня 9",
    model().activity.aria
  );
});

test("SEED-P4: старые данные — не empty, 14 чёрточек, серия 0", () => {
  const result = buildProgressModel({
    ...COURSE,
    progress: { topics: {}, attempts: 12, correct: 5 },
    daily: { [shiftKey(100)]: 12 },
    due: 0,
    now: NOW,
  });
  assert(result.empty === false, "empty");
  assert(result.summary.accuracy === "42%", result.summary.accuracy);
  assert(result.summary.attemptsLabel === "ответов", result.summary.attemptsLabel);
  assert(result.activity.days.every((day) => !day.isOn), "есть активные дни");
  assert(result.activity.total === 0 && result.activity.streak === 0, "суммы");
  assert(result.head.meta === "—", result.head.meta);
});

test("битые значения daily (строка/NaN) считаются нулём", () => {
  const daily = { [shiftKey(0)]: "abc", [shiftKey(1)]: NaN, [shiftKey(2)]: -4 };
  const activity = model({ daily }).activity;
  assert(activity.days.slice(-3).every((day) => day.count === 0), "битые дни не нули");
});

test("окно не ломается на границе года", () => {
  const now = new Date(2026, 0, 2, 12).getTime();
  const activity = buildProgressModel({ ...COURSE, due: 0, now }).activity;
  assert(activity.days.length === 14, "14");
  assert(activity.days[13].key === "2026-01-02", activity.days[13].key);
  assert(activity.days[0].key === "2025-12-20", activity.days[0].key);
});

/* ---------- шаги ---------- */

test("SEED-P1: шаги — первые темы фикстуры в порядке курса", () => {
  const result = model();
  assert(result.steps.length === 3, `steps: ${result.steps.length}`);
  assert(
    result.steps.map((step) => step.topicId).join(",") === FIXTURE_TOPICS.map((topic) => topic.id).join(","),
    result.steps.map((step) => step.topicId).join(",")
  );
  assert(result.steps[0].title === T0.title, result.steps[0].title);
  assert(result.weakCount === FIXTURE_TOPICS.length, `weakCount: ${result.weakCount}`);
  assert(result.allPassed === false, "allPassed");
});

test("SEED-P1: note и cta шагов", () => {
  const result = model();
  const gap = Math.max(1, Math.ceil((T0.questions.length * (75 - 11)) / 100));
  assert(
    result.steps[0].note === `11% · до цели ${gap} ${gap === 1 ? "вопрос" : gap < 5 ? "вопроса" : "вопросов"}`,
    result.steps[0].note
  );
  assert(result.steps[0].cta === "тренировать →", result.steps[0].cta);
  assert(result.steps[1].note === "не начато · цель 75%", result.steps[1].note);
  assert(result.steps[1].cta === "начать →", result.steps[1].cta);
});

test("до цели минимум 1 вопрос", () => {
  const progress = { topics: { [T0.id]: { best: 74, attempts: 2 } }, attempts: 9, correct: 7 };
  const result = buildSteps(progress, FIXTURE_TOPICS);
  assert(result.steps[0].note === "74% · до цели 1 вопрос", result.steps[0].note);
});

test("все темы на пороге: allPassed, строк нет, счётчик 0", () => {
  const topics = {};
  FIXTURE_TOPIC_IDS.forEach((id, index) => {
    topics[id] = { best: 75 + (index % 4) * 5, attempts: 2 };
  });
  const result = buildProgressModel({ ...COURSE, progress: { topics, attempts: 28, correct: 21 }, now: NOW });
  assert(result.allPassed === true, "allPassed");
  assert(result.steps.length === 0, `steps: ${result.steps.length}`);
  assert(result.weakCount === 0, `weakCount: ${result.weakCount}`);
});

test("начатые слабые идут по возрастанию best", () => {
  const progress = {
    topics: {
      [T0.id]: { best: 40, attempts: 2 },
      [T1.id]: { best: 20, attempts: 2 },
      [T2.id]: { best: 60, attempts: 2 },
    },
    attempts: 10,
    correct: 4,
  };
  const result = buildSteps(progress, FIXTURE_TOPICS);
  assert(
    result.steps.map((step) => step.best).join(",") === "20,40,60",
    result.steps.map((step) => step.best).join(",")
  );
});

/* ---------- группы ---------- */

test("группы по лекциям фикстуры: total из данных, порядок лекций", () => {
  const groups = model().groups;
  assert(groups.length === FIXTURE_LESSONS.length, `groups: ${groups.length}`);
  const expectedTotals = FIXTURE_LESSONS.map(
    (lesson) => FIXTURE_TOPICS.filter((topic) => topic.lesson === lesson.id).length
  );
  assert(
    groups.map((group) => group.total).join(",") === expectedTotals.join(","),
    groups.map((group) => group.total).join(",")
  );
  assert(
    groups.map((group) => group.lessonId).join(",") === FIXTURE_LESSONS.map((lesson) => lesson.id).join(","),
    "lessonId"
  );
});

test("группа 1: заголовок, note, right, нумерация из данных", () => {
  const group = model().groups[0];
  const lessonTopics = FIXTURE_TOPICS.filter((topic) => topic.lesson === FIXTURE_LESSONS[0].id);
  assert(group.title === FIXTURE_LESSONS[0].title, group.title);
  assert(group.note === `0 из ${lessonTopics.length} на пороге 75%`, group.note);
  assert(group.right === `0 / ${lessonTopics.length}`, group.right);
  assert(
    group.topics.map((topic) => topic.topicId).join(",") === lessonTopics.map((topic) => topic.id).join(","),
    group.topics.map((topic) => topic.topicId).join(",")
  );
  assert(
    group.topics.map((topic) => topic.num).join(",") ===
      lessonTopics.map((_, index) => String(index + 1).padStart(2, "0")).join(","),
    "нумерация"
  );
});

test("все пройдено: группы «N из N», right «N / N»", () => {
  const topics = {};
  FIXTURE_TOPIC_IDS.forEach((id) => {
    topics[id] = { best: 80, attempts: 2 };
  });
  const groups = buildGroups({ topics }, {}, NOW, COURSE);
  assert(groups.every((group) => group.passed === group.total), "passed");
  const lessonTopics = FIXTURE_TOPICS.filter((topic) => topic.lesson === FIXTURE_LESSONS[0].id);
  assert(
    groups[0].note === `${lessonTopics.length} из ${lessonTopics.length} на пороге 75%`,
    groups[0].note
  );
  assert(groups[0].right === `${lessonTopics.length} / ${lessonTopics.length}`, groups[0].right);
});

test("уровни тем: none / low / warm / goal и right", () => {
  const progress = {
    topics: {
      [T0.id]: { best: 40, attempts: 2 },
      [T1.id]: { best: 60, attempts: 2 },
      [T2.id]: { best: 75, attempts: 2 },
    },
  };
  const groups = buildGroups(progress, {}, NOW, COURSE);
  const levels = groups.flatMap((group) =>
    group.topics.map((topic) => `${topic.topicId}:${topic.level}:${topic.right}`)
  );
  assert(
    levels.join(",") ===
      `${T0.id}:low:40%,${T1.id}:warm:60%,${T2.id}:goal:75%`,
    levels.join(",")
  );
});

test("meta темы: начатая и неначатая", () => {
  const group = model().groups[0];
  assert(group.topics[0].meta === "11% · 1 попытка · без повторений", group.topics[0].meta);
  assert(group.topics[1].meta === "нажми, чтобы начать", group.topics[1].meta);
  assert(group.topics[1].right === "—", group.topics[1].right);
  assert(group.topics[0].percent === 11 && group.topics[1].percent === 0, "percent");
});

test("SRS в мете: «повторить: N» и «в повторении: N»", () => {
  const srs = {
    [`${T0.id}:0`]: { streak: 1, due: NOW - 1000 },
    [`${T0.id}:1`]: { streak: 1, due: NOW - 1000 },
    [`${T0.id}:2`]: { streak: 1, due: NOW + 86400000 },
  };
  const group = model({ srs }).groups[0];
  assert(group.topics[0].meta === "11% · 1 попытка · повторить: 2", group.topics[0].meta);

  const future = { [`${T0.id}:0`]: { streak: 2, due: NOW + 86400000 } };
  const futureMeta = model({ srs: future }).groups[0].topics[0].meta;
  assert(futureMeta === "11% · 1 попытка · в повторении: 1", futureMeta);
});

test("topicSrsStats: scheduled / due / avgStreak", () => {
  const topic = { id: "topic-x", questions: [{}, {}, {}] };
  const srs = {
    "topic-x:0": { streak: 2, due: NOW - 1 },
    "topic-x:1": { streak: 4, due: NOW + 1000 },
  };
  const stats = topicSrsStats(srs, topic, NOW);
  assert(stats.scheduled === 2, `scheduled: ${stats.scheduled}`);
  assert(stats.due === 1, `due: ${stats.due}`);
  assert(stats.avgStreak === 3, `avgStreak: ${stats.avgStreak}`);
});

/* ---------- баннер ---------- */

test("AC-208: три комбинации cloud", () => {
  assert(buildBanner({ telegram: false, error: "x", online: true }) === null, "нет баннера без telegram");
  assert(buildBanner({ telegram: true, error: "x", online: false }) === null, "офлайн — оболочка");
  const banner = buildBanner({ telegram: true, error: "timeout", online: true });
  assert(banner.kind === "cloud", "kind");
  assert(banner.title === "Облако недоступно", banner.title);
  /* Причина называется человеческими словами: «нет ответа от облака» —
     чтобы «Облако недоступно» не путали с «нет связи» и «подпись истекла». */
  assert(
    banner.text.startsWith("Прогресс сохранён на устройстве. Синхронизируем позже."),
    banner.text
  );
  assert(banner.text.includes("Причина: нет ответа от облака"), banner.text);
  /* Техническая деталь помогает разбирать причину: код и время попытки. */
  assert(banner.text.includes("(timeout)"), banner.text);
  const unknown = buildBanner({ telegram: true, error: "нечто", online: true });
  assert(
    unknown.text.startsWith("Прогресс сохранён на устройстве. Синхронизируем позже."),
    unknown.text
  );
  assert(unknown.text.includes("(нечто)"), unknown.text);
  const long = buildBanner({ telegram: true, error: "timeout api.javatime.ru 10003ms очень длинный хвост", online: true });
  assert(!long.text.includes("10003ms очень"), `длинная деталь не обрезана: ${long.text}`);
});

test("модель: баннер по cloud из входа", () => {
  const result = model({ cloud: { telegram: true, error: "timeout", online: true } });
  assert(result.banner && result.banner.kind === "cloud", "баннер не построен");
  const offline = model({ cloud: { telegram: true, error: "timeout", online: false } });
  assert(offline.banner === null, "офлайн-дубль");
});

/* ---------- границы и чистота ---------- */

test("границы: correct > attempts не падает, клэмп до 100%", () => {
  const result = model({ progress: { topics: {}, attempts: 5, correct: 9 } });
  assert(result.summary.accuracy === "100%", result.summary.accuracy);
});

test("границы: NaN в attempts не падает", () => {
  const result = model({ progress: { topics: {}, attempts: NaN, correct: NaN } });
  assert(result.summary.attempts === 0, "attempts");
  assert(result.summary.accuracy === "—", result.summary.accuracy);
});

test("границы: чужой id темы игнорируется", () => {
  const result = model({
    progress: { topics: { alien: { best: 100, attempts: 2 }, [T0.id]: { best: 11, attempts: 1 } }, attempts: 9, correct: 1 },
  });
  assert(
    result.groups.reduce((sum, group) => sum + group.topics.length, 0) === FIXTURE_TOPICS.length,
    "чужой id попал в группы"
  );
  assert(result.weakCount === FIXTURE_TOPICS.length, `weakCount: ${result.weakCount}`);
});

test("модель не мутирует входные объекты", () => {
  const progress = { topics: { [T0.id]: { best: 11, attempts: 1 } }, attempts: 9, correct: 1 };
  const daily = { [shiftKey(0)]: 9 };
  const srs = { [`${T0.id}:0`]: { streak: 1, due: NOW - 1000 } };
  const quizDaily = { [shiftKey(0)]: { n: 9, c: 1 } };
  const before = JSON.stringify({ progress, daily, srs, quizDaily });
  buildProgressModel({ ...COURSE, progress, daily, srs, quizDaily, due: 2, now: NOW });
  assert(JSON.stringify({ progress, daily, srs, quizDaily }) === before, "вход изменён");
});

test("чистота модуля: нет localStorage/document/window, load*/save*/dueEntries", () => {
  const source = readFileSync(join(ROOT, "js/progress-model.js"), "utf8");
  ["localStorage", "document", "window", "dueEntries", "loadProgress", "loadSrs", "loadDaily", "saveProgress"].forEach(
    (needle) => {
      assert(!source.includes(needle), `в модели есть ${needle}`);
    }
  );
});

test("AC-175/217: dueEntries вызван один раз в экране; запрещённых записей нет", () => {
  const screen = readFileSync(join(ROOT, "js/screens/progress.js"), "utf8");
  const calls = screen.match(/dueEntries\(/g) || [];
  assert(calls.length === 1, `вызовов dueEntries(): ${calls.length}`);
  ["saveDaily", "recordActivity", "saveQuizDaily", "pruneDaily", "localStorage", "recordAttempt", "markTaskSolved"].forEach(
    (needle) => {
      assert(!screen.includes(needle), `в экране есть ${needle}`);
    }
  );
});

test("AC-199/217: в js/ нет вызовов window.confirm", () => {
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith(".js")) files.push(path);
    }
  };
  walk(join(ROOT, "js"));
  const offenders = files.filter((file) => readFileSync(file, "utf8").includes("window.confirm"));
  assert(offenders.length === 0, `window.confirm в: ${offenders.join(", ")}`);
});

/* ---------- #47: серия плана, 14 ячеек, XP-строка ---------- */

const TODAY_MSK = mskDayKey(NOW);
const dayRecords = (statuses) =>
  Object.fromEntries(
    statuses.map(([offset, status, done = 0, total = 0]) => [
      shiftDay(TODAY_MSK, offset),
      { status, done, total, at: 1 },
    ])
  );

test("#47: 14 ячеек МСК, done/partial/missed/neutral/none, сегодня — кольцо", () => {
  const result = model({
    series: {
      v: 1,
      countedDays: 1,
      days: dayRecords([
        [-1, "done", 5, 5],
        [-2, "partial", 2, 5],
        [-3, "missed", 0, 5],
        [-4, "neutral", 0, 0],
      ]),
      updatedAt: 1,
    },
  });
  assert(result.series.cells.length === 14, `cells=${result.series.cells.length}`);
  assert(result.series.cells[13].isToday === true, "сегодня не последняя");
  assert(result.series.cells[13].status === "none", "нет пустой сегодняшней ячейки");
  const statuses = result.series.cells.map((cell) => cell.status);
  assert(statuses.includes("done") && statuses.includes("partial"), "нет done/partial");
  assert(statuses.includes("missed") && statuses.includes("neutral") && statuses.includes("none"), "нет missed/neutral/none");
  assert(result.series.currentText === "Серия: 1 день", result.series.currentText);
  assert(result.series.legend.length === 4, "легенда не 4");
});

test("#47: partial не даёт серию, «Сегодня: 2 из 5 — день не засчитан»", () => {
  const plan = {
    v: 1,
    day: TODAY_MSK,
    generatedAt: 1,
    total: 5,
    items: Array.from({ length: 5 }, (_, index) => ({
      id: `term:t${index}`,
      type: "term",
      ref: `t${index}`,
      title: "T",
      status: index < 2 ? "done" : "pending",
      doneAt: index < 2 ? 1 : null,
    })),
    seriesCounted: false,
    celebrated: false,
    updatedAt: 1,
  };
  const result = model({ plan, series: { v: 1, countedDays: 0, days: {}, updatedAt: 1 } });
  assert(result.series.todayText === "Сегодня: 2 из 5 — день не засчитан", result.series.todayText);
  assert(result.series.currentText === "Серия: —", result.series.currentText);
  assert(result.series.current === 0, `current=${result.series.current}`);
});

test("#47: пустой журнал — «Серия: —», 14 пустых ячеек", () => {
  const result = model({ series: { v: 1, countedDays: 0, days: {}, updatedAt: 1 } });
  assert(result.series.empty === true, "не пусто");
  assert(result.series.cells.every((cell) => cell.status === "none"), "есть статусы без журнала");
  assert(result.series.currentText === "Серия: —", result.series.currentText);
});

test("#47: активность больше не называет себя серией плана", () => {
  const result = model({
    series: { v: 1, countedDays: 1, days: dayRecords([[-1, "done", 5, 5]]), updatedAt: 1 },
  });
  assert(!result.activity.aria.includes("серия"), result.activity.aria);
  assert(result.activity.daysWithAnswers === 1, `дней с ответами=${result.activity.daysWithAnswers}`);
  assert(result.series.current === 1, "серия плана не 1");
});

test("AC-31: «До уровня N: X XP» — 0, 1835, 2135", () => {
  assert(model({ xp: 0 }).xp.text === "До уровня 2: 100 XP", model({ xp: 0 }).xp.text);
  assert(model({ xp: 1835 }).xp.text === "До уровня 9: 365 XP", model({ xp: 1835 }).xp.text);
  assert(model({ xp: 2135 }).xp.text === "До уровня 9: 65 XP", model({ xp: 2135 }).xp.text);
  assert(model({ xp: 1835 }).xp.level === 8, "уровень не 8");
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

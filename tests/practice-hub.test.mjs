/* Хаб практики (#85): модель и разметка экрана — сводка, секции, фильтры,
   «Продолжить», строка-блок, очередь повтора, контекст лекции, пустые
   состояния. Без DOM-рендера: числа считает practice-state.js, строки собирает
   practiceHubHtml(); DOM-заглушка нужна только для импорта js/ui.js (D2).
   Запуск: node tests/practice-hub.test.mjs */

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
const equal = (actual, expected, message) =>
  assert(actual === expected, `${message}: ${actual} !== ${expected}`);
const includes = (html, needle, message) =>
  assert(String(html).includes(needle), `${message}: не найдено «${needle}»`);
const excludes = (html, needle, message) =>
  assert(!String(html).includes(needle), `${message}: найдено «${needle}»`);

const local = new Map();
globalThis.localStorage = {
  getItem: (key) => (local.has(key) ? local.get(key) : null),
  setItem: (key, value) => local.set(key, String(value)),
  removeItem: (key) => local.delete(key),
  clear: () => local.clear(),
};

/* js/ui.js (#modal-root/#toast-root) читает DOM уже на импорте (D2). */
globalThis.document = {
  dispatchEvent: () => {},
  getElementById: (id) =>
    id === "toast-root"
      ? { innerHTML: "" }
      : id === "modal-root"
        ? { innerHTML: "", children: [] }
        : null,
};
globalThis.window = { setTimeout: () => 1, clearTimeout: () => {} };

const { PRACTICE_TASKS } = await import("../js/practice.js");
const { LECTURES } = await import("../js/lectures.js");
const { PRACTICE_TOTAL, ALL_PRACTICE_TOTAL } = await import("./counts.mjs");
const { ALL_PRACTICE_TASKS, PRACTICE_BLOCKS, blockById } = await import(
  "../js/practice-blocks.js"
);
const {
  practiceBlockInfo,
  practiceContextLecture,
  practiceContinue,
  practiceEmptyKind,
  practiceFilterModel,
  practiceLectureTitle,
  practiceLectureUi,
  practiceOrderedTasks,
  practiceReturnTarget,
  practiceRowState,
  practiceReview,
  practiceSections,
  practiceSectionMeta,
  practiceStatusLine,
  practiceSummary,
  practiceTaskLecture,
  nextPracticeTask,
  clampPracticeScroll,
} = await import("../js/practice-state.js");
const { practiceHubHtml } = await import("../js/screens/practice.js");
const { pluralTaskAcc } = await import("../js/util.js");

/* ---------- Фикстура F1: D = 05.12.2026 ---------- */

const NOW = new Date(2026, 11, 5, 12, 0, 0).getTime();
const D = (offset = 0) => new Date(2026, 11, 5 + offset, 0, 0, 0).getTime();
const F1 = {
  "l0-t1": { solved: true, solvedAt: D(-6), srs: { step: 2, due: D(1) } },
  "l0-t2": { solved: true, solvedAt: D(0), srs: { step: 1, due: D(3) } },
  "l0-t3": { solved: true, solvedAt: D(-1), srs: { step: 3, due: D(13) } },
  "l0-t4": { solved: true, solvedAt: D(-3), srs: { step: 1, due: D(0) } },
  "cls-t1": { solved: true, solvedAt: D(-7), srs: { step: 2, due: D(0) } },
  "cls-t2": { solved: true, solvedAt: D(-1), srs: { step: 3, due: D(13) } },
  "l1-t1": { solved: true, solvedAt: D(-3), srs: { step: 1, due: D(0) } },
};

const block = blockById(PRACTICE_BLOCKS[0].id);
const lockedStat = { solved: 0, unlocked: false, status: "locked" };

const PRACTICE_IDS = [...new Set(PRACTICE_TASKS.map((task) => practiceTaskLecture(task)).filter((id) => id !== null))].sort((a, b) => a - b);
const PRACTICE_UI = PRACTICE_IDS.map((id) => id + 1);
const FIRST_ID = PRACTICE_IDS[0];
const FIRST_UI = FIRST_ID + 1;
const LAST_ID = PRACTICE_IDS[PRACTICE_IDS.length - 1];
const LAST_UI = LAST_ID + 1;
const NO_PRACTICE_ID = LECTURES.map((lecture) => lecture.id).find(
  (id) => !PRACTICE_IDS.includes(id)
);
const lectureTitle = (lectureId) => LECTURES.find((lecture) => lecture.id === lectureId).title;
const tasksOfId = (lectureId) => PRACTICE_TASKS.filter((task) => practiceTaskLecture(task) === lectureId);
const BLOCK_TOTAL = block.tasks.length;
const BLOCK_REQUIRED = block.tasks.filter((task) => task.required !== false).length;
const BLOCK_OPTIONAL = BLOCK_TOTAL - BLOCK_REQUIRED;
const F1_SOLVED = Object.values(F1).filter((record) => record.solved).length;
const openStat = { solved: 0, unlocked: true, status: "available" };

const render = (state = {}, practice = F1, extra = {}) =>
  practiceHubHtml({
    state,
    practice,
    now: NOW,
    block,
    blockStat: lockedStat,
    ...extra,
  });

const rowCount = (html) => (html.match(/<button class="task-row/g) || []).length;
const chipCount = (html) => (html.match(/<button class="practice-chip/g) || []).length;
const blockRowCount = (html) => (html.match(/<button class="practice-block-row"/g) || []).length;
const sectionCount = (html) => (html.match(/class="practice-section"/g) || []).length;
const chunkFor = (html, id) => {
  const index = html.indexOf(`data-action="open-task" data-task="${id}"`);
  if (index < 0) return "";
  const start = html.lastIndexOf("<button", index);
  const end = html.indexOf("</button>", index);
  return html.slice(start, end);
};
/* Только «Скоро»: due сегодня нет, ближайшие — D+1 и D+3. */
const SOON_ONLY = {
  "l0-t1": { solved: true, solvedAt: D(-6), srs: { step: 2, due: D(1) } },
  "l0-t2": { solved: true, solvedAt: D(0), srs: { step: 1, due: D(3) } },
};
/* Есть srs, но всё за горизонтом: для нормализации review → all. */
const FAR_AWAY = {
  "l0-t3": { solved: true, solvedAt: D(-1), srs: { step: 3, due: D(13) } },
};

const solvedAll = (ids = ALL_PRACTICE_TASKS.map((task) => task.id)) => {
  const records = { ...F1 };
  ids.forEach((id) => {
    records[id] = { solved: true, solvedAt: D(-3) };
  });
  return records;
};

/* ---------- Реестры и порядок ---------- */

test("AC-01: лекционные задачи и задачи блока разделены", () => {
  equal(PRACTICE_TASKS.length, PRACTICE_TOTAL, "все лекционные");
  assert(block.tasks.length > 0, "в блоке нет задач");
  assert(
    PRACTICE_TASKS.every((task) => !block.tasks.some((blockTask) => blockTask.id === task.id)),
    "задачи блока попали в PRACTICE_TASKS"
  );
});

test("#137: миграция lecture→lectureId не трогает id задач — старый прогресс читается", () => {
  const stored = {
    "l0-t1": { solved: true, solvedAt: D(-1) },
    "cls-t1": { solved: true, solvedAt: D(-1) },
  };
  const summary = practiceSummary({ tasks: PRACTICE_TASKS, practice: stored, now: NOW });
  equal(summary.solved, 2, "прогресс по task.id не потерян");
  const sections = practiceSections({ practice: stored });
  const first = sections.find((section) => section.lecture === FIRST_ID);
  equal(first.solved, 1, "решённая задача старой лекции 3 осталась в её секции");
  PRACTICE_TASKS.forEach((task) => {
    assert(!("lecture" in task), `${task.id}: старый UI-номер в поле lecture`);
    assert(Number.isInteger(task.lectureId) && task.lectureId >= 0, `${task.id}: lectureId`);
  });
  assert(
    practiceTaskLecture(PRACTICE_TASKS[0]) === PRACTICE_TASKS[0].lectureId,
    "practiceTaskLecture возвращает внутренний lectureId"
  );
});

test("AC-70: UI-номер практики — только id + 1 на границе отображения", () => {
  PRACTICE_IDS.forEach((id) => {
    equal(practiceLectureUi(id), id + 1, `UI ${id + 1}`);
    equal(practiceLectureTitle(id), lectureTitle(id), `название лекции ${id}`);
  });
  const lectureTask = PRACTICE_TASKS[0];
  equal(practiceTaskLecture(lectureTask), lectureTask.lectureId, "внутренний id");
  equal(practiceTaskLecture(block.tasks[0]), null, "задача блока");
  assert(!("lecture" in lectureTask), "старое поле lecture осталось");
});

test("AC-03/AC-07: practiceReview — сегодня, скоро и общий счёт", () => {
  const review = practiceReview({ practice: F1, now: NOW });
  equal(review.today.label, "Повторить сегодня", "label сегодня");
  equal(review.today.count, 3, "сегодня");
  equal(review.today.dateLabel, "5 декабря", "дата");
  equal(review.soon.label, "Скоро", "label скоро");
  equal(review.soon.count, 2, "скоро");
  equal(review.soon.sub, "Ближайшие дни", "подзаголовок");
  equal(review.total, 5, "всего");
  const soonOnly = practiceReview({ practice: SOON_ONLY, now: NOW });
  equal(soonOnly.today.count, 0, "сегодня пусто");
  equal(soonOnly.soon.count, 2, "скоро 2");
});

test("AC-08/AC-20: practiceEmptyKind — пустые состояния по контексту", () => {
  const full = practiceSummary({ tasks: ALL_PRACTICE_TASKS, practice: {}, now: NOW });
  equal(practiceEmptyKind({ context: null, filter: "all", summary: full }), null, "all не пуст");
  equal(
    practiceEmptyKind({ context: null, filter: "unresolved", summary: full }),
    null,
    "есть нерешённые"
  );
  const solved = practiceSummary({
    tasks: ALL_PRACTICE_TASKS,
    practice: solvedAll(ALL_PRACTICE_TASKS.map((task) => task.id)),
    now: NOW,
  });
  equal(
    practiceEmptyKind({ context: null, filter: "unresolved", summary: solved }),
    "all-solved",
    "всё решено"
  );
  equal(
    practiceEmptyKind({ context: 3, filter: "all", summary: solved }),
    "lecture-done",
    "лекция решена"
  );
  equal(
    practiceEmptyKind({ context: 3, filter: "review", summary: solved }),
    null,
    "review — не карточка"
  );
});

test("AC-03/AC-70: порядок задач растёт по номеру лекции, внутри — исходный", () => {
  const ordered = practiceOrderedTasks();
  equal(ordered.length, PRACTICE_TASKS.length, "состав");
  const lectureIds = ordered.map((task) => practiceTaskLecture(task));
  for (let index = 1; index < lectureIds.length; index += 1) {
    assert(lectureIds[index] >= lectureIds[index - 1], "лекции не по порядку");
  }
  PRACTICE_IDS.forEach((id) => {
    const expected = tasksOfId(id).map((task) => task.id);
    const actual = ordered
      .filter((task) => practiceTaskLecture(task) === id)
      .map((task) => task.id);
    equal(actual.join(","), expected.join(","), `порядок внутри лекции ${id + 1}`);
  });
});

/* ---------- Сводка ---------- */

test("AC-02: сводка F1 — 7/44, 16 %, 15.9 %, due 3, soon 2, осталось 37", () => {
  const summary = practiceSummary({ tasks: ALL_PRACTICE_TASKS, practice: F1, now: NOW });
  equal(summary.solved, 7, "solved");
  equal(summary.total, ALL_PRACTICE_TOTAL, "total");
  equal(summary.percent, 16, "percent");
  equal(summary.barPercent, 15.9, "barPercent");
  equal(summary.left, 37, "left");
  equal(summary.dueToday, 3, "dueToday");
  equal(summary.soonCount, 2, "soonCount");
  assert(summary.hasSrs, "hasSrs");
  equal(summary.dateLabel, "5 декабря", "дата");
  equal(
    summary.dueRows.map((row) => row.task.id).join(","),
    "l0-t4,cls-t1,l1-t1",
    "порядок сегодня"
  );
  equal(
    summary.soonRows.map((row) => row.task.id).join(","),
    "l0-t1,l0-t2",
    "порядок скоро"
  );
});

test("AC-02/канон макета: «Повтор сегодня · N задачи» — именительный падеж", () => {
  const dueFor = (ids) =>
    Object.fromEntries(
      ids.map((id) => [
        id,
        { solved: true, solvedAt: D(-3), srs: { step: 1, due: D(0) } },
      ])
    );
  const cases = [
    [["l0-t4"], "Повтор сегодня · 1 задача"],
    [["l0-t4", "cls-t1"], "Повтор сегодня · 2 задачи"],
    [["l0-t4", "cls-t1", "l1-t1"], "Повтор сегодня · 3 задачи"],
    [["l0-t4", "cls-t1", "l1-t1", "l0-t1", "l0-t2"], "Повтор сегодня · 5 задач"],
    [
      ["l0-t4", "cls-t1", "l1-t1", "l0-t1", "l0-t2", "l0-t3", "l0-t5", "l0-t7", "l0-t9"],
      "Повтор сегодня · 9 задач",
    ],
  ];
  for (const [ids, text] of cases) {
    const html = render({}, dueFor(ids));
    includes(html, text, `${ids.length} due`);
    excludes(html, `${text} ·`, "точки после счётчика нет");
  }
});

test("AC-12: aria progressbar по контексту (44 и 8)", () => {
  const full = render({}, F1);
  includes(full, 'role="progressbar"', "role");
  includes(full, 'aria-valuemin="0"', "min");
  includes(full, 'aria-valuemax="' + ALL_PRACTICE_TOTAL + '"', "max");
  includes(full, 'aria-valuenow="7"', "now 7");
  includes(full, 'aria-valuetext="Решено 7 из ' + ALL_PRACTICE_TOTAL + '"', "valuetext");
  const lecture = render({ practiceLecture: 2 }, F1);
  includes(lecture, 'aria-valuemax="8"', "max 12");
  includes(lecture, 'aria-valuenow="4"', "now 4");
  includes(lecture, 'aria-valuetext="Решено 4 из 8"', "valuetext 12");
});

test("AC-01: чистое хранилище — 0 из 44, 0 %, осталось 44, без srs", () => {
  const summary = practiceSummary({ tasks: ALL_PRACTICE_TASKS, practice: {}, now: NOW });
  equal(summary.solved, 0, "solved");
  equal(summary.percent, 0, "percent");
  equal(summary.left, ALL_PRACTICE_TOTAL, "left");
  equal(summary.dueToday, 0, "due");
  equal(summary.soonCount, 0, "soon");
  assert(!summary.hasSrs, "srs нет");
});

/* ---------- Секции ---------- */

test("AC-01/02: секции по лекциям с задачами, счётчики из данных", () => {
  const sections = practiceSections({ practice: F1 });
  equal(sections.length, PRACTICE_IDS.length, "секций");
  sections.forEach((section, index) => {
    equal(section.lecture, PRACTICE_IDS[index], `порядок секции ${index + 1}`);
    const expected = tasksOfId(section.lecture);
    equal(section.total, expected.length, `всего в лекции ${section.lecture + 1}`);
    equal(
      section.solved,
      expected.filter((task) => F1[task.id]?.solved).length,
      `решено в лекции ${section.lecture + 1}`
    );
    assert(
      section.tasks.every((task) => practiceTaskLecture(task) === section.lecture),
      `состав лекции ${section.lecture}`
    );
  });
});

test("AC-70: последняя секция практики подписана из данных", () => {
  const html = render({}, { ...F1 });
  const title = lectureTitle(LAST_ID);
  const expected = tasksOfId(LAST_ID);
  const solved = expected.filter((task) => F1[task.id]?.solved).length;
  includes(html, `data-lecture="${LAST_ID}"`, "id последней лекции");
  includes(html, `Лекция ${LAST_UI} · ${title}`, "aria-label");
  includes(html, `<span>Лекция ${LAST_UI}</span>`, "кикер");
  includes(html, `class="practice-section__count">${solved} / ${expected.length}<`, "счётчик");
  includes(html, title, "название");
});

test("AC-08: подпись последней секции и её задачи", () => {
  const meta = practiceSectionMeta(LAST_ID);
  const title = lectureTitle(LAST_ID);
  assert(
    JSON.stringify(meta) ===
      JSON.stringify({
        lecture: LAST_ID,
        uiLecture: LAST_UI,
        kicker: `Лекция ${LAST_UI}`,
        title,
        sub: "",
        ariaLabel: `Лекция ${LAST_UI} · ${title}`,
      }),
    `meta: ${JSON.stringify(meta)}`
  );
  equal(practiceLectureTitle(LAST_ID), title, "название последней лекции");
  const sections = practiceSections({ practice: {} });
  const last = sections[sections.length - 1];
  equal(last.lecture, LAST_ID, "последняя секция");
  equal(last.total, tasksOfId(LAST_ID).length, "задач в последней секции");
});

test("AC-05: секции в разметке идут по порядку лекций данных", () => {
  const html = render();
  let previous = -1;
  PRACTICE_IDS.forEach((id) => {
    const index = html.indexOf(`data-lecture="${id}"`);
    assert(index > previous, `нарушен порядок секции ${id + 1}: ${index}`);
    previous = index;
    includes(html, `Лекция ${id + 1}`, `кикер ${id + 1}`);
  });
});

/* ---------- Строки задачи ---------- */

test("AC-65: бейджи и aria строк F1", () => {
  const html = render();
  const tomorrow = chunkFor(html, "l0-t1");
  includes(tomorrow, "practice-badge--soon", "l0-t1 бейдж soon");
  includes(tomorrow, ">завтра<", "l0-t1 завтра");
  includes(tomorrow, "повтор завтра", "l0-t1 aria");
  const soon = chunkFor(html, "l0-t2");
  includes(soon, "через 3 дня", "l0-t2 через 3 дня");
  includes(soon, "повтор через 3 дня", "l0-t2 aria");
  const solved = chunkFor(html, "l0-t3");
  includes(solved, "practice-badge--ok", "l0-t3 бейдж ok");
  includes(solved, ">решено<", "l0-t3 решено");
  includes(solved, ", решено", "l0-t3 aria");
  const due = chunkFor(html, "l0-t4");
  includes(due, "practice-badge--due", "l0-t4 бейдж due");
  includes(due, ">сегодня<", "l0-t4 сегодня");
  includes(due, "решено 3 дня назад", "l0-t4 дата");
  includes(due, "повтор сегодня", "l0-t4 aria");
  const fresh = chunkFor(html, "l0-t5");
  excludes(fresh, "practice-badge", "у нерешённой нет бейджа");
  excludes(fresh, "Открыть задачу «Переменная int»,", "у нерешённой нет суффикса");
});

test("канон макета: у решённой без due — «~5 мин · решено вчера»", () => {
  const html = render();
  const solved = chunkFor(html, "l0-t3");
  includes(solved, "~5 мин", "время");
  includes(solved, "решено вчера", "дата решения");
  excludes(solved, "просто", "точек сложности у решённой нет");
  excludes(solved, "средне", "подписи сложности нет");
  const fresh = chunkFor(html, "l0-t5");
  includes(fresh, "просто", "у нерешённой сложность осталась");
  includes(fresh, "~5 мин", "время нерешённой");
  const due = chunkFor(html, "l0-t4");
  includes(due, "решено 3 дня назад", "у due — только дата");
  excludes(due, "~5 мин", "у due времени нет");
});

test("AC-06: due-строка помечена is-due и акцентным номером", () => {
  const html = render();
  const due = chunkFor(html, "l0-t4");
  includes(due, "task-row--solved is-due", "классы строки");
  includes(due, "task-row__num", "номер");
});

test("AC-05: нумерация в «Все» исходная, в «Не решено» не сбрасывается", () => {
  const all = render();
  includes(chunkFor(all, "l0-t12"), ">08<", "l0-t12 восьмая в «Все»");
  const unresolved = render({ practiceFilter: "unresolved" });
  includes(chunkFor(unresolved, "l0-t5"), ">05<", "l0-t5 сохраняет 05");
  includes(chunkFor(unresolved, "cls-t3"), ">03<", "cls-t3 сохраняет 03");
});

test("AC-55: мусор в записи — не решение, без даты и без «NaN»", () => {
  const garbage = {
    "l0-t1": { solved: 1, srs: "x", solvedAt: "abc" },
    "l0-t2": { solved: true, srs: { step: -1, due: NaN }, solvedAt: "abc" },
  };
  const first = practiceRowState(PRACTICE_TASKS[0], garbage["l0-t1"], NOW);
  assert(!first.solved, "solved:1 не считается");
  assert(first.schedule === null, "srs:строка не считается");
  assert(first.solvedAgoLabel === "", "дата не выдумывается");
  assert(first.badge === null, "бейджа нет");
  const second = practiceRowState(PRACTICE_TASKS[1], garbage["l0-t2"], NOW);
  assert(second.solved, "solved:true");
  assert(second.schedule === null, "битый srs не считается");
  equal(second.badge.kind, "ok", "только «решено»");
  assert(second.solvedAgoLabel === "", "дата не выдумывается");
  const html = render({}, garbage);
  excludes(html, "NaN", "NaN в разметке");
});

test("AC-54: srs без solved игнорируется", () => {
  const record = { srs: { step: 2, due: D(0) } };
  const state = practiceRowState(PRACTICE_TASKS[0], record, NOW);
  assert(!state.solved, "не решена");
  assert(state.schedule === null, "расписания нет");
  assert(state.badge === null, "бейджа нет");
});

test("AC-47: srs у задачи блока модель игнорирует", () => {
  const records = { "fp-t1": { solved: true, srs: { step: 1, due: D(0) }, solvedAt: D(-1) } };
  const summary = practiceSummary({ tasks: ALL_PRACTICE_TASKS, practice: records, now: NOW });
  equal(summary.solved, 1, "блок решён");
  equal(summary.dueToday, 0, "в should-сегодня не попадает");
  equal(summary.soonCount, 0, "в «Скоро» не попадает");
  assert(!summary.hasSrs, "srs блока не считается");
});

/* ---------- «Продолжить» ---------- */

test("AC-10: продолжение — первая нерешённая лекции 3 (l0-t5)", () => {
  const task = practiceContinue({ practice: F1 });
  equal(task && task.id, "l0-t5", "задача");
});

test("AC-10: последняя открытая незакрытая задача приоритетнее", () => {
  const task = practiceContinue({ practice: F1, lastOpenedId: "l0-t7" });
  equal(task && task.id, "l0-t7", "задача");
  const solvedLast = practiceContinue({ practice: F1, lastOpenedId: "l0-t1" });
  equal(solvedLast && solvedLast.id, "l0-t5", "решённая last игнорируется");
});

test("AC-10: fp-t1 и несуществующий id в practice-last игнорируются", () => {
  equal(practiceContinue({ practice: F1, lastOpenedId: "fp-t1" }).id, "l0-t5", "fp-t1");
  equal(practiceContinue({ practice: F1, lastOpenedId: "nope" }).id, "l0-t5", "nope");
});

test("AC-10: открыта задача лекции 4, контекст лекции 3 — l0-t5", () => {
  const sections = practiceSections({ practice: F1, context: FIRST_ID });
  const tasks = sections.flatMap((section) => section.tasks);
  const task = practiceContinue({ tasks, practice: F1, lastOpenedId: "cls-t1" });
  equal(task && task.id, "l0-t5", "задача");
});

test("AC-01/05: продолжение ведёт в l0-t1/l0-t5 с метой лекции", () => {
  const clean = render({}, {});
  includes(clean, 'data-action="practice-continue" data-task="l0-t1"', "чистое хранилище");
  includes(clean, "Продолжить: «Hello, World!», Лекция 3, ~5 мин", "aria");
  const full = render();
  includes(full, 'data-task="l0-t5"', "F1");
  includes(full, "Лекция 3 · ~5 мин", "мета");
});

test("AC-70: мета «Продолжить» называет лекцию и время последней задачи", () => {
  const task = PRACTICE_TASKS[PRACTICE_TASKS.length - 1];
  const practice = solvedAll(ALL_PRACTICE_TASKS.filter((item) => item.id !== task.id).map((item) => item.id));
  delete practice[task.id];
  const html = render({}, practice);
  includes(html, `data-task="${task.id}"`, "продолжение последней задачи");
  includes(
    html,
    `Лекция ${practiceLectureUi(practiceTaskLecture(task))} · ~${task.minutes} мин`,
    "мета"
  );
});

test("AC-11: все лекционные решены — «Продолжить» нет", () => {
  const practice = solvedAll(ALL_PRACTICE_TASKS.filter((task) => !task.id.startsWith("fp-")).map((task) => task.id));
  const html = render({}, practice);
  excludes(html, "practice-continue", "карточки нет");
  includes(html, "0 / 10", "строка блока 0/10");
});

/* ---------- Чипы и строка статуса ---------- */

test("AC-02/07: чип «Повторить» — с числом при due, без числа при soon", () => {
  const summary = practiceSummary({ tasks: ALL_PRACTICE_TASKS, practice: F1, now: NOW });
  const withDue = practiceFilterModel({ filter: "all", summary });
  equal(withDue.reviewChip.text, "Повторить 3", "текст с числом");
  equal(withDue.reviewChip.ariaLabel, "Повторить, 3 задачи", "aria");
  assert(withDue.visible, "чип виден");

  const soonOnly = practiceSummary({
    tasks: ALL_PRACTICE_TASKS,
    practice: SOON_ONLY,
    now: NOW,
  });
  equal(soonOnly.dueToday, 0, "due 0");
  equal(soonOnly.soonCount, 2, "soon 2");
  const chip = practiceFilterModel({ filter: "review", summary: soonOnly });
  equal(chip.reviewChip.text, "Повторить", "без числа");
  equal(chip.reviewChip.ariaLabel, "Повторить", "aria без числа");
  equal(chip.filter, "review", "фильтр остаётся review");
});

test("AC-01/16: у нового пользователя чипа и строки статуса нет", () => {
  const summary = practiceSummary({ tasks: ALL_PRACTICE_TASKS, practice: {}, now: NOW });
  const model = practiceFilterModel({ filter: "all", summary });
  assert(!model.visible, "чип скрыт");
  assert(model.reviewChip === null, "чипа нет");
  assert(!practiceStatusLine({ filter: "all", summary }), "строки нет");
  /* в review строка была бы видна, но фильтр у нового пользователя
     нормализуется в all — чипа нет, см. AC-01/14 */
});

test("AC-14: нормализация review → all, когда пусто везде", () => {
  const summary = practiceSummary({
    tasks: ALL_PRACTICE_TASKS,
    practice: FAR_AWAY,
    now: NOW,
  });
  equal(summary.dueToday, 0, "due 0");
  equal(summary.soonCount, 0, "soon 0");
  assert(summary.hasSrs, "srs есть");
  const model = practiceFilterModel({ filter: "review", summary });
  equal(model.filter, "all", "фильтр");
  assert(model.reviewChip === null, "чип скрыт");
  assert(practiceStatusLine({ filter: "all", summary }), "строка в all");
  const html = render({ practiceFilter: "review" }, FAR_AWAY);
  includes(html, 'data-filter="all"', "рендер нормализовал фильтр");
  includes(html, "practice-status-line", "строка под сводкой");
  includes(html, "Задачи по лекциям.", "лид общего хаба");
  includes(html, 'aria-pressed="true"', "нажатый чип «Все»");
});

test("AC-07/AC-15: строка «На сегодня всё повторено» — условия", () => {
  const dueNow = practiceSummary({ tasks: ALL_PRACTICE_TASKS, practice: F1, now: NOW });
  assert(!practiceStatusLine({ filter: "all", summary: dueNow }), "due>0 — нет строки");
  assert(!practiceStatusLine({ filter: "review", summary: dueNow }), "review due>0 — нет");

  const soonOnly = practiceSummary({ tasks: ALL_PRACTICE_TASKS, practice: SOON_ONLY, now: NOW });
  assert(practiceStatusLine({ filter: "review", summary: soonOnly }), "review при due=0");
  assert(!practiceStatusLine({ filter: "all", summary: soonOnly }), "all при soon>0 — нет");

  const empty = practiceSummary({ tasks: ALL_PRACTICE_TASKS, practice: FAR_AWAY, now: NOW });
  assert(practiceStatusLine({ filter: "all", summary: empty }), "all при 0/0 и srs");
  assert(!practiceStatusLine({ filter: "unresolved", summary: empty }), "unresolved — нет");
});

test("AC-15/§3.6.1: строка статуса в разметке появляется по правилу", () => {
  assert(!/practice-status-line/.test(render()), "F1: нет строки");
  const soonOnly = render({ practiceFilter: "review" }, SOON_ONLY);
  includes(soonOnly, "practice-status-line", "review при due=0");
  includes(soonOnly, "На сегодня всё повторено", "текст");
});

/* ---------- Фильтры и разметка ---------- */

test("AC-01: чистое хранилище — сводка, «Продолжить», 34 строк, строка-блок", () => {
  const html = render({}, {});
  equal(rowCount(html), PRACTICE_TOTAL, "строк");
  equal(blockRowCount(html), 1, "строка-блок");
  equal(chipCount(html), 2, "чипа «Повторить» нет");
  includes(html, "<h1 data-screen-focus tabindex=\"-1\">Практика</h1>", "h1");
  includes(html, "из " + ALL_PRACTICE_TOTAL + " задач", "сводка");
  includes(html, "Осталось " + ALL_PRACTICE_TOTAL, "осталось");
  excludes(html, "quiz-head", "старого заголовка нет");
  excludes(html, "Повтор сегодня", "бейджа повтора нет");
  excludes(html, "practice-status-line", "строки статуса нет");
  equal(blockRowCount(html), 1, "ровно одна строка-блок");
  excludes(html, "data-task=\"fp-", "задач блока в списке нет");
});

test("AC-02/05: фильтр «Все» — 34 строк, бейджи, «Продолжить»", () => {
  const html = render();
  equal(rowCount(html), PRACTICE_TOTAL, "строк");
  equal(chipCount(html), 3, "три чипа");
  includes(html, 'data-filter="review"', "чип review");
  includes(html, "Повторить <b>3</b>", "число в чипе");
  includes(html, "practice-continue", "продолжение");
});

test("AC-04: фильтр «Не решено» — число нерешённых из данных, строка-блок, без «Продолжить»", () => {
  const html = render({ practiceFilter: "unresolved" });
  equal(rowCount(html), PRACTICE_TOTAL - F1_SOLVED, "нерешённых строк");
  equal(blockRowCount(html), 1, "строка-блок");
  excludes(html, "practice-continue", "продолжения нет");
  excludes(html, "practice-status-line", "строки статуса нет");
  includes(html, `data-lecture="${FIRST_ID}"`, "секция первой лекции с практикой");
});

test("AC-03: фильтр «Повторить» — лид, секции, 5 строк, сноска", () => {
  const html = render({ practiceFilter: "review" });
  includes(html, "Сначала сегодня, потом скоро — по интервалам.", "лид");
  includes(html, "aria-pressed=\"true\"", "нажатый чип");
  includes(html, "Повторить сегодня", "секция 1");
  includes(html, "5 декабря", "дата");
  includes(html, "Скоро", "секция 2");
  includes(html, "Ближайшие дни", "подзаголовок");
  includes(html, "Засчитывается только успешный запуск.", "сноска");
  excludes(html, "practice-continue", "продолжения нет");
  excludes(html, "practice-block-row", "строки блока нет");
  equal(rowCount(html), 5, "3 сегодня + 2 скоро");
  const first = chunkFor(html, "l0-t4");
  includes(first, `Лекция ${practiceLectureUi(practiceTaskLecture(PRACTICE_TASKS.find((task) => task.id === "l0-t4")))} · решено 3 дня назад`, "мета сегодня");
  includes(first, "повтор сегодня", "aria");
  const lecture7 = chunkFor(html, "l1-t1");
  includes(lecture7, `Лекция ${practiceLectureUi(practiceTaskLecture(PRACTICE_TASKS.find((task) => task.id === "l1-t1")))} · решено 3 дня назад`, "мета лекции 7");
  const soon = chunkFor(html, "l0-t1");
  includes(soon, "practice-badge--soon", "бейдж завтра");
  includes(soon, `Лекция ${practiceLectureUi(practiceTaskLecture(PRACTICE_TASKS.find((task) => task.id === "l0-t1")))} · решено 6 дней назад`, "мета скоро");
});

test("AC-03: нумерация «Повторить» сквозная 01–05", () => {
  const html = render({ practiceFilter: "review" });
  for (const id of ["l0-t4", "cls-t1", "l1-t1", "l0-t1", "l0-t2"]) {
    const chunk = chunkFor(html, id);
    const number = chunk.match(/task-row__num">(\d{2})</);
    assert(number, `${id}: номера нет`);
  }
  includes(chunkFor(html, "l0-t4"), ">01<", "первая");
  includes(chunkFor(html, "cls-t1"), ">02<", "вторая");
  includes(chunkFor(html, "l1-t1"), ">03<", "третья");
  includes(chunkFor(html, "l0-t1"), ">04<", "четвёртая");
  includes(chunkFor(html, "l0-t2"), ">05<", "пятая");
});

test("AC-07/15: только «Скоро» — число в чипе отсутствует, строка над секцией", () => {
  const html = render({ practiceFilter: "review" }, SOON_ONLY);
  excludes(html, "Повторить <b>", "числа в чипе нет");
  includes(html, 'aria-label="Повторить"', "имя без числа");
  includes(html, "practice-status-line", "строка над «Скоро»");
  includes(html, "Скоро", "секция");
  equal(rowCount(html), 2, "2 строки «Скоро»");
  excludes(html, "Повторить сегодня", "секции «сегодня» нет");
});

/* ---------- Контекст лекции ---------- */

test("AC-17: контекст лекции — шапка, сводка, строки, без строки-блока", () => {
  const contextTasks = tasksOfId(FIRST_ID);
  const solved = contextTasks.filter((task) => F1[task.id]?.solved).length;
  const total = contextTasks.length;
  const due = contextTasks.filter((task) => F1[task.id]?.srs?.due <= NOW && F1[task.id]?.solved).length;
  const html = render({ practiceLecture: FIRST_ID });
  includes(html, 'data-context="lecture"', "контекст");
  includes(html, `>${lectureTitle(FIRST_ID)}</h1>`, "h1 лекции");
  includes(html, `${total} задач лекции. Пиши код на экране задачи.`, "лид");
  includes(html, `из ${total} задач`, "сводка");
  includes(html, `${Math.round((solved / total) * 100)}%`, "процент");
  includes(html, `Повтор сегодня · ${due} задача`, "повтор лекции");
  includes(html, `Осталось ${total - solved}`, "осталось");
  includes(html, `Повторить <b>${due}</b>`, "чип");
  equal(rowCount(html), total, "строки контекста");
  equal(sectionCount(html), 1, "одна секция");
  equal(blockRowCount(html), 0, "строки блока нет");
  const nextTask = contextTasks.find((task) => !F1[task.id]?.solved) || contextTasks[0];
  includes(html, `data-task="${nextTask.id}"`, "продолжение");
  LECTURES.forEach((lecture) => {
    if (lecture.id !== FIRST_ID) excludes(html, `Лекция ${lecture.id + 1}`, "другой лекции нет");
  });
});

test("B22/AC-21: контекст без задач — общий хаб", () => {
  if (NO_PRACTICE_ID !== undefined) {
    equal(practiceContextLecture(NO_PRACTICE_ID), null, "лекция без задач");
    const html = render({ practiceLecture: NO_PRACTICE_ID });
    includes(html, 'data-context="all"', "общий контекст");
    equal(rowCount(html), PRACTICE_TOTAL, "все строки");
  }
  PRACTICE_IDS.forEach((id) => {
    equal(practiceContextLecture(id), id, `контекст лекции ${id + 1}`);
  });
  equal(practiceContextLecture(null), null, "вся практика");
  equal(practiceContextLecture("oops"), null, "мусор");
});

test("AC-20: все 6 задач лекции 4 решены — карточка, без чипов и списка", () => {
  const practice = { ...F1 };
  ["cls-t1", "cls-t2", "cls-t3", "cls-t4", "cls-t5", "cls-t6"].forEach((id) => {
    practice[id] = { solved: true, solvedAt: D(-1) };
  });
  practice["cls-t1"] = { solved: true, solvedAt: D(-7), srs: { step: 2, due: D(0) } };
  const html = render({ practiceLecture: 3 }, practice);
  includes(html, "6 из 6", "сводка");
  includes(html, "100%", "процент");
  includes(html, "Повтор сегодня · 1 задача", "due");
  includes(html, "Все решены хотя бы раз.", "лид");
  includes(html, "В этой лекции всё решено", "заголовок");
  includes(html, "Повторить 1 задачу", "primary");
  includes(html, "Все задачи практики", "ghost");
  includes(html, "Повторение — та же задача и тот же редактор.", "сноска");
  excludes(html, "practice-chip", "чипов нет");
  excludes(html, "practice-continue", "продолжения нет");
  excludes(html, "practice-status-line", "строки статуса нет");
  equal(rowCount(html), 0, "списка нет");
});

test("AC-20: в фильтре «Повторить» карточка не показывается", () => {
  const practice = solvedAll(ALL_PRACTICE_TASKS.map((task) => task.id));
  practice["cls-t1"] = { solved: true, solvedAt: D(-7), srs: { step: 2, due: D(0) } };
  const html = render({ practiceLecture: 3, practiceFilter: "review" }, practice);
  includes(html, "Повторить сегодня", "секция");
  equal(rowCount(html), 1, "1 due-строка");
  excludes(html, "practice-empty", "карточки нет");
  includes(html, "practice-chip", "чипы есть");
});

/* ---------- Пустые состояния ---------- */

test("AC-08/09: «Не решено» при 44/44 — карточка «Все задачи решены»", () => {
  const practice = solvedAll(ALL_PRACTICE_TASKS.map((task) => task.id));
  practice["l0-t4"] = { solved: true, solvedAt: D(-3), srs: { step: 1, due: D(0) } };
  practice["cls-t1"] = { solved: true, solvedAt: D(-7), srs: { step: 2, due: D(0) } };
  const html = render({ practiceFilter: "unresolved" }, practice);
  equal(rowCount(html), 0, "строк нет");
  includes(html, "Все задачи решены", "заголовок");
  includes(html, "В фильтре «Не решено» пусто: " + ALL_PRACTICE_TOTAL + " из " + ALL_PRACTICE_TOTAL + " задач закрыты.", "текст");
  includes(html, "сегодня ждут 2 задачи", "динамика due");
  includes(html, "Повторить 2 задачи", "primary");
  includes(html, "Смотреть все задачи", "ghost");
  includes(html, "Новые задачи появятся здесь сами", "сноска");
  includes(html, "Повтор сегодня · 2 задачи", "сводка");
  includes(html, "100%", "процент");
  equal(blockRowCount(html), 0, "строки блока нет");
  includes(html, "practice-chip", "чипы остаются");
});

test("AC-08: due = 0 — текст без «ждут», primary нет", () => {
  const practice = solvedAll(ALL_PRACTICE_TASKS.map((task) => task.id));
  const html = render({ practiceFilter: "unresolved" }, practice);
  includes(html, "Дальше — повторение по интервалам.", "текст");
  excludes(html, "сегодня ждут", "нет предложения о due");
  excludes(html, "data-filter=\"review\"", "primary нет");
  includes(html, "Смотреть все задачи", "ghost есть");
});

test("AC-02/B25: все решены в «Все» — секции и строка-блок, без «Продолжить»", () => {
  const practice = solvedAll(ALL_PRACTICE_TASKS.map((task) => task.id));
  const html = render({}, practice);
  equal(rowCount(html), PRACTICE_TOTAL, "34 строк");
  excludes(html, "practice-continue", "продолжения нет");
  excludes(html, "data-filter=\"review\"", "чипа повтора нет");
  excludes(html, "practice-empty", "карточки быть не должно");
  includes(html, "practice-block-row", "строка-блок остаётся");
});

test("AC-01: в «Все» пустой карточки нет даже у нового пользователя", () => {
  const html = render({}, {});
  excludes(html, "practice-empty", "карточки нет");
  equal(rowCount(html), PRACTICE_TOTAL, "34 строк");
});

/* ---------- Строка-блок ---------- */

test("AC-13: разметка строки-блока, aria и статус locked", () => {
  const html = render();
  const chunk = html.slice(html.indexOf("<button class=\"practice-block-row\""));
  includes(chunk, 'data-action="open-practice-block"', "action");
  includes(chunk, 'data-block="first-practice"', "block id");
  includes(chunk, 'data-state="locked"', "state");
  includes(chunk, "icons/sprite.svg#block", "иконка block из спрайта");
  includes(chunk, "Первая практика", "заголовок");
  includes(chunk, "· 0 / 10", "прогресс");
  includes(chunk, "6 обязательных · 4 по желанию", "мета");
  includes(chunk, "после экзамена лекции 4", "статус");
  includes(
    chunk,
    "aria-label=\"Первая практика, 0 из 10, после экзамена лекции 4, открыть блок\"",
    "aria"
  );
});

test("AC-13: блок открыт — «доступна»; другой причиной — «закрыта»", () => {
  const open = render({}, F1, { blockStat: { ...openStat, solved: 3 } });
  includes(open, "· 3 / 10", "прогресс");
  includes(open, "доступна", "статус");
  includes(open, "Первая практика, 3 из 10, доступна, открыть блок", "aria");
  const future = {
    id: "future",
    title: "Будущая практика",
    unlock: { kind: "block", blockId: "first-practice" },
    tasks: [{ id: "fp-t1", required: true }],
  };
  const info = practiceBlockInfo(future, { solved: 0, unlocked: false, status: "locked" });
  equal(info.status, "закрыта", "статус");
  equal(info.ariaLabel, "Будущая практика, 0 из 1, закрыта, открыть блок", "aria");
});

test("AC-13: в «Повторить» и в контексте лекции строки-блока нет", () => {
  assert(!render({ practiceFilter: "review" }).includes("practice-block-row"), "review");
  assert(!render({ practiceLecture: 2 }).includes("practice-block-row"), "лекция");
});

test("AC-04: в «Не решено» строка-блок видна, пока есть нерешённые", () => {
  const practice = solvedAll(ALL_PRACTICE_TASKS.filter((task) => task.id !== "fp-t1").map((task) => task.id));
  const html = render({ practiceFilter: "unresolved" }, practice);
  equal(blockRowCount(html), 1, "строка-блок");
  includes(html, "· 0 / 10", "прогресс блока");
  const full = solvedAll(ALL_PRACTICE_TASKS.map((task) => task.id));
  const solved = render({ practiceFilter: "unresolved" }, full);
  equal(blockRowCount(solved), 0, "всё решено — строки нет");
});

/* ---------- Cводка контекста и мелочи ---------- */

test("AC-17: сводка лекции 4 и лид «Все решены хотя бы раз»", () => {
  const practice = solvedAll(ALL_PRACTICE_TASKS.filter((task) => task.id.startsWith("cls-")).map((task) => task.id));
  const html = render({ practiceLecture: 3 }, practice);
  includes(html, "6 задач лекции. Все решены хотя бы раз.", "лид");
  includes(html, "из 6 задач", "сводка");
  includes(html, "100%", "процент");
});

test("AC-02: сумма solved по секциям + блок = сводка", () => {
  const sections = practiceSections({ practice: F1 });
  const blockSolved = block.tasks.filter((task) => F1[task.id] && F1[task.id].solved).length;
  const total = sections.reduce((sum, section) => sum + section.solved, 0) + blockSolved;
  equal(total, 7, "сумма");
});

test("AC-36/65: подпись кнопки повтора в пустом состоянии склоняется", () => {
  equal(pluralTaskAcc(1), "задачу", "1 задачу");
  const practice = solvedAll(ALL_PRACTICE_TASKS.map((task) => task.id));
  practice["l0-t4"] = { solved: true, solvedAt: D(-3), srs: { step: 1, due: D(0) } };
  const html = render({ practiceFilter: "unresolved" }, practice);
  includes(html, "Повторить 1 задачу", "1 задачу");
});

/* ---------- Возврат с задачи: строка, позиция, фокус (§4.3) ---------- */

const RETURN_ROWS = [
  { taskId: "l0-t1", section: "lecture:3" },
  { taskId: "l0-t2", section: "lecture:3" },
  { taskId: "l0-t3", section: "lecture:3" },
  { taskId: "cls-t1", section: "lecture:4" },
];
const returnInfo = (overrides = {}) => ({
  taskId: "l0-t2",
  section: "lecture:3",
  sectionIndex: 0,
  index: 1,
  filter: "all",
  ...overrides,
});

test("AC-24: строка на месте — та же строка и сохранённая позиция", () => {
  const target = practiceReturnTarget({ info: returnInfo(), rows: RETURN_ROWS, filter: "all" });
  equal(target.kind, "row", "kind");
  equal(target.taskId, "l0-t2", "task");
  equal(target.restoreScroll, true, "позиция восстанавливается");
});

test("AC-25: строка исчезла — следующая в той же секции", () => {
  const rows = RETURN_ROWS.filter((row) => row.taskId !== "l0-t2");
  const target = practiceReturnTarget({ info: returnInfo(), rows, filter: "unresolved" });
  equal(target.taskId, "l0-t3", "следующая строка");
  equal(target.restoreScroll, undefined, "позиция не восстанавливается");
});

test("AC-25: исчезла последняя в секции — первая строка следующей", () => {
  const rows = RETURN_ROWS.filter((row) => row.taskId !== "l0-t3");
  const target = practiceReturnTarget({
    info: returnInfo({ taskId: "l0-t3", index: 2 }),
    rows,
    filter: "unresolved",
  });
  equal(target.taskId, "cls-t1", "следующая секция");
});

test("AC-25: секция опустела — первая строка следующей", () => {
  const rows = [{ taskId: "cls-t1", section: "lecture:4" }];
  const target = practiceReturnTarget({ info: returnInfo(), rows, filter: "unresolved" });
  equal(target.taskId, "cls-t1", "следующая секция");
});

test("AC-25: строк не осталось — чип, а не мёртвый фокус", () => {
  const target = practiceReturnTarget({ info: returnInfo(), rows: [], filter: "unresolved" });
  equal(target.kind, "chip", "чип");
  const lastSectionGone = practiceReturnTarget({
    info: returnInfo({ section: "lecture:4", sectionIndex: 1, index: 0 }),
    rows: [{ taskId: "l0-t1", section: "lecture:3" }],
    filter: "unresolved",
  });
  equal(lastSectionGone.kind, "chip", "следующей секции нет — чип");
});

test("AC-26: очередь «Повторить» опустела — чип «Все» и scrollTo(0,0)", () => {
  const target = practiceReturnTarget({
    info: returnInfo({ section: "review:Повторить сегодня", filter: "review" }),
    rows: RETURN_ROWS,
    filter: "all",
  });
  equal(target.kind, "chip", "чип");
  equal(target.filter, "all", "Все");
  equal(target.resetScroll, true, "прокрутка в начало");
});

test("§4.3: позиция прокрутки ограничена высотой документа", () => {
  equal(clampPracticeScroll(600, 2000), 600, "без изменений");
  equal(clampPracticeScroll(2500, 2000), 2000, "clamp");
  equal(clampPracticeScroll(-40, 2000), 0, "отрицательная");
  equal(clampPracticeScroll(600, 0), 0, "короткий документ");
  equal(clampPracticeScroll(600.4, 2000), 600, "округление");
});

test("next: следующая нерешённая, пропускает решённые", () => {
  const [first, second, third] = PRACTICE_TASKS;
  equal(nextPracticeTask({ task: first, state: {}, practice: {} }).taskId, second.id, "первая → вторая");
  equal(
    nextPracticeTask({ task: first, state: {}, practice: { [second.id]: { solved: true } } }).taskId,
    third.id,
    "решённая пропущена"
  );
  equal(nextPracticeTask({ task: first, state: { previewBlock: "first-practice" }, practice: {} }), null, "preview без next");
});

test("next: контекст лекции, блока и последней задачи", () => {
  const [first] = PRACTICE_TASKS;
  equal(
    nextPracticeTask({ task: first, state: { practiceLecture: FIRST_ID }, practice: {} }).taskId,
    PRACTICE_TASKS[1].id,
    "лекция 3"
  );
  const block = blockById("first-practice");
  const blockNext = nextPracticeTask({
    task: block.tasks[0],
    state: {},
    practice: {},
    blockId: block.id,
  });
  equal(blockNext.taskId, block.tasks[1].id, "блок");
  equal(blockNext.blockId, block.id, "blockId");
  const ordered = practiceOrderedTasks(PRACTICE_TASKS);
  equal(nextPracticeTask({ task: ordered.at(-1), state: {}, practice: {} }), null, "последняя");
});

console.log(`\nХаб практики: пройдено ${passed}, провалено ${failed}`);
process.exit(failed > 0 ? 1 : 0);

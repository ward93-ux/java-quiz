/* Модель лекции и нижнего листа: чистые функции без DOM и localStorage.
   v0.191: маршрут из 4 шагов, nowStep/variant, практика третьей, лист
   read → topics → practice → exam. */

import { readFileSync, readdirSync } from "node:fs";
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

/* Модуль не должен требовать localStorage/DOM: импортируем без стабов. */
const {
  LECTURE_STATUS,
  lectureStatusKey,
  lectureNowStep,
  lockStep,
  buildLectureModel,
  lectureLockSheet,
  examLockSheet,
  buildLockSheet,
} = await import("../js/lecture-model.js");

const topic = (id, title, best = null) => ({
  id,
  title,
  best,
  passed: (best || 0) >= 75,
});

const makeLecture = (over = {}) => ({
  id: 0,
  title: "Как выбрать язык",
  read: false,
  readAt: 0,
  allTopics: false,
  complete: false,
  unlocked: true,
  topics: [
    topic("computer", "Как работает компьютер"),
    topic("languages", "Языки и синтаксис"),
    topic("choosing", "Как выбрать язык"),
  ],
  practice: { total: 0, solved: 0, done: true },
  exam: { best: null, passed: false },
  ...over,
});

const content = {
  id: 0,
  title: "Как выбрать язык",
  description: "Зачем программисту понимать устройство памяти и уровни языков.",
  readMinutes: 2,
  summary: [{ heading: "Процесс и программа", text: "Процесс — это выполнение процессором инструкций программы." }],
};

const primaryCount = (model) => {
  const variants = [model.summary.variant, model.practice.variant, model.exam.variant, model.next && model.next.variant];
  model.topics.rows.forEach((row) => variants.push(row.variant));
  return variants.filter((variant) => variant === "primary").length;
};

/* ---------- Статусы (AC-96, AC-97) ---------- */

test("статус: complete → пройдена", () => {
  assert(lectureStatusKey(makeLecture({ complete: true })) === "done", "не done");
  assert(LECTURE_STATUS.done === "пройдена", LECTURE_STATUS.done);
});

test("статус: !unlocked → закрыта", () => {
  assert(lectureStatusKey(makeLecture({ unlocked: false })) === "locked", "не locked");
});

test("статус: свежая открытая → начать", () => {
  assert(lectureStatusKey(makeLecture()) === "available", "не available");
});

test("статус: read → в процессе", () => {
  assert(lectureStatusKey(makeLecture({ read: true })) === "in-progress", "не in-progress");
});

test("статус: solved практики → в процессе", () => {
  const lecture = makeLecture({ practice: { total: 12, solved: 1, done: false } });
  assert(lectureStatusKey(lecture) === "in-progress", "не in-progress");
});

test("статус: без topics/practice — гард, начать", () => {
  assert(lectureStatusKey({ unlocked: true }) === "available", "не available");
});

test("F09: правило статуса только в lecture-model.js, home.js вызывает его", () => {
  const home = readFileSync(join(ROOT, "js/screens/home.js"), "utf8");
  assert(!/complete\s*\?\s*"пройдена"/.test(home), "в home.js остался inline-статус");
  assert(home.includes("lectureStatusKey(lecture)"), "home.js не вызывает lectureStatusKey");
  assert(home.includes("LECTURE_STATUS["), "home.js не берёт слово из LECTURE_STATUS");
  const sources = [];
  [join(ROOT, "js"), join(ROOT, "js/screens")].forEach((dir) => {
    readdirSync(dir)
      .filter((name) => name.endsWith(".js"))
      .forEach((name) => sources.push(readFileSync(join(dir, name), "utf8")));
  });
  const declared = sources.filter((source) => /export const lectureStatusKey\b/.test(source)).length;
  assert(declared === 1, `объявлений lectureStatusKey: ${declared}`);
  assert(/export const lectureStatusKey\b/.test(readFileSync(join(ROOT, "js/lecture-model.js"), "utf8")), "нет в модели");
});

/* ---------- nowStep (AC-05) ---------- */

test("nowStep: locked → summary → topics → practice → exam → next", () => {
  assert(lectureNowStep({ lecture: makeLecture(), unlocked: false }) === "locked", "locked");
  assert(lectureNowStep({ lecture: makeLecture(), unlocked: true }) === "summary", "summary");
  assert(lectureNowStep({ lecture: makeLecture({ read: true }), unlocked: true }) === "topics", "topics");
  assert(
    lectureNowStep({
      lecture: makeLecture({ read: true, allTopics: true, practice: { total: 6, solved: 0, done: false } }),
      unlocked: true,
    }) === "practice",
    "practice"
  );
  assert(
    lectureNowStep({
      lecture: makeLecture({ read: true, allTopics: true, practice: { total: 6, solved: 6, done: true } }),
      unlocked: true,
    }) === "exam",
    "exam"
  );
  assert(
    lectureNowStep({
      lecture: makeLecture({
        read: true,
        allTopics: true,
        complete: true,
        practice: { total: 6, solved: 6, done: true },
        exam: { best: 86, passed: true },
      }),
      unlocked: true,
    }) === "next",
    "next"
  );
});

test("модель отдаёт nowStep", () => {
  assert(buildLectureModel({ lecture: makeLecture(), content }).nowStep === "summary", "summary");
  assert(
    buildLectureModel({ lecture: makeLecture({ read: true }), content }).nowStep === "topics",
    "topics"
  );
});

/* ---------- Маршрут (AC-01/AC-03) ---------- */

test("маршрут: 4 пункта, практика none при total=0, aria через ·", () => {
  const model = buildLectureModel({ lecture: makeLecture({ read: true }), content });
  assert(model.route.items.length === 4, `пунктов: ${model.route.items.length}`);
  assert(
    model.route.items.map((item) => item.label).join("|") === "конспект|темы 0 / 3|практика|экзамен",
    model.route.items.map((item) => item.label).join("|")
  );
  assert(
    model.route.items.map((item) => item.state).join("|") === "done|now|none|locked",
    model.route.items.map((item) => item.state).join("|")
  );
  assert(
    model.route.aria === "Маршрут: конспект прочитан · темы 0 из 3 · практика не предусмотрена · экзамен закрыт",
    model.route.aria
  );
});

test("маршрут: свежая открытая — now/next/none/locked", () => {
  const model = buildLectureModel({ lecture: makeLecture(), content });
  assert(
    model.route.items.map((item) => item.state).join("|") === "now|next|none|locked",
    model.route.items.map((item) => item.state).join("|")
  );
  assert(model.route.aria.includes("конспект не прочитан"), model.route.aria);
});

test("маршрут: темы 2/2 без практики — экзамен now", () => {
  const lecture = makeLecture({
    read: true,
    allTopics: true,
    topics: [topic("a", "a", 100), topic("b", "b", 100)],
  });
  const model = buildLectureModel({ lecture, content });
  assert(model.nowStep === "exam", model.nowStep);
  assert(
    model.route.items.map((item) => item.state).join("|") === "done|done|none|now",
    model.route.items.map((item) => item.state).join("|")
  );
  assert(model.route.aria.includes("· экзамен не сдан"), model.route.aria);
});

test("маршрут: практика X / N и now у практики", () => {
  const lecture = makeLecture({ read: true, allTopics: true, practice: { total: 12, solved: 3, done: false } });
  const model = buildLectureModel({ lecture, content });
  assert(model.route.items[2].label === "практика 3 / 12", model.route.items[2].label);
  assert(model.route.items[2].state === "now", model.route.items[2].state);
  assert(model.route.items[3].state === "next", model.route.items[3].state);
  assert(model.route.aria.includes("практика 3 из 12"), model.route.aria);
});

test("маршрут: complete — все done, экзамен сдан", () => {
  const lecture = makeLecture({
    complete: true,
    read: true,
    allTopics: true,
    topics: [topic("a", "a", 100), topic("b", "b", 92), topic("c", "c", 100)],
    practice: { total: 6, solved: 6, done: true },
    exam: { best: 86, passed: true },
  });
  const model = buildLectureModel({ lecture, content });
  assert(
    model.route.items.map((item) => item.state).join("|") === "done|done|done|done",
    model.route.items.map((item) => item.state).join("|")
  );
  assert(model.route.items[2].label === "практика 6 / 6", model.route.items[2].label);
  assert(
    model.route.aria === "Маршрут: конспект прочитан · темы 3 из 3 · практика пройдена · экзамен сдан",
    model.route.aria
  );
});

test("AC-03: закрытая — все шаги locked, практика none при 0, now нет", () => {
  const lecture = makeLecture({
    id: 3,
    unlocked: false,
    read: true,
    allTopics: true,
    topics: [topic("a", "a", 100), topic("b", "b", 100), topic("c", "c", 100)],
  });
  const model = buildLectureModel({
    lecture,
    prev: makeLecture({ id: 2 }),
    content: { ...content, id: 3 },
  });
  assert(
    model.route.items.map((item) => item.state).join("|") === "locked|locked|none|locked",
    model.route.items.map((item) => item.state).join("|")
  );
  assert(!model.route.items.some((item) => item.state === "now"), "есть now");
  assert(model.route.aria.includes("темы 3 из 3 закрыты"), model.route.aria);
  assert(model.route.aria.includes("экзамен закрыт"), model.route.aria);
});

test("маршрут закрытой: практика без счётчика даже при solved > 0 (M1)", () => {
  const lecture = makeLecture({ id: 3, unlocked: false, practice: { total: 6, solved: 2, done: false } });
  const model = buildLectureModel({ lecture, prev: makeLecture({ id: 2 }), content: { ...content, id: 3 } });
  assert(model.route.items[2].label === "практика", model.route.items[2].label);
  assert(model.route.items[2].state === "locked", model.route.items[2].state);
  assert(model.route.aria.includes("практика закрыта"), model.route.aria);
});

test("маршрут: без ✓/кольца/замка в пунктах и aria", () => {
  const model = buildLectureModel({ lecture: makeLecture({ read: true }), content });
  const text = model.route.items.map((item) => item.label).join(" ") + model.route.aria;
  assert(!/[✓○◯🔒]/u.test(text), `маркер в маршруте: ${text}`);
});

/* ---------- Primary-контракт (AC-05/AC-20) ---------- */

test("primary: summary — ровно один, у конспекта", () => {
  const model = buildLectureModel({ lecture: makeLecture(), content });
  assert(primaryCount(model) === 1, `primary: ${primaryCount(model)}`);
  assert(model.summary.variant === "primary", model.summary.variant);
  assert(model.summary.cta === "Открыть и прочитать →", model.summary.cta);
});

test("primary: topics — одна текущая строка, остальные neutral", () => {
  const lecture = makeLecture({
    read: true,
    topics: [topic("computer", "Компьютер", 100), topic("languages", "Языки"), topic("choosing", "Выбор")],
  });
  const model = buildLectureModel({ lecture, content });
  assert(model.summary.variant === "neutral", model.summary.variant);
  assert(model.topics.rows[0].variant === "neutral", model.topics.rows[0].variant);
  assert(model.topics.rows[1].variant === "primary", model.topics.rows[1].variant);
  assert(model.topics.rows[2].variant === "neutral", model.topics.rows[2].variant);
  assert(primaryCount(model) === 1, `primary: ${primaryCount(model)}`);
});

test("primary: practice 0/6 — практика primary, экзамен secondary", () => {
  const lecture = makeLecture({
    read: true,
    allTopics: true,
    topics: [topic("a", "a", 100), topic("b", "b", 100)],
    practice: { total: 6, solved: 0, done: false },
  });
  const model = buildLectureModel({ lecture, content });
  assert(model.nowStep === "practice", model.nowStep);
  assert(model.practice.variant === "primary", model.practice.variant);
  assert(model.exam.mode === "available" && model.exam.variant === "secondary", JSON.stringify(model.exam));
  assert(primaryCount(model) === 1, `primary: ${primaryCount(model)}`);
});

test("primary: практика 6/6 — экзамен primary", () => {
  const lecture = makeLecture({
    read: true,
    allTopics: true,
    topics: [topic("a", "a", 100), topic("b", "b", 100)],
    practice: { total: 6, solved: 6, done: true },
  });
  const model = buildLectureModel({ lecture, content });
  assert(model.nowStep === "exam", model.nowStep);
  assert(model.practice.variant === "neutral", model.practice.variant);
  assert(model.exam.variant === "primary", model.exam.variant);
  assert(primaryCount(model) === 1, `primary: ${primaryCount(model)}`);
});

test("primary: complete — «Дальше» primary, «Пересдать» secondary", () => {
  const lecture = makeLecture({
    id: 0,
    complete: true,
    read: true,
    allTopics: true,
    topics: [topic("a", "a", 100)],
    practice: { total: 0, solved: 0, done: true },
    exam: { best: 86, passed: true },
  });
  const model = buildLectureModel({
    lecture,
    content,
    next: makeLecture({ id: 1, title: "Java и её характеристики" }),
  });
  assert(model.next.variant === "primary", model.next.variant);
  assert(model.exam.variant === "secondary", model.exam.variant);
  assert(primaryCount(model) === 1, `primary: ${primaryCount(model)}`);
});

test("primary: у закрытой — ноль", () => {
  const lecture = makeLecture({ id: 3, unlocked: false });
  const model = buildLectureModel({ lecture, prev: makeLecture({ id: 2 }), content: { ...content, id: 3 } });
  assert(primaryCount(model) === 0, `primary: ${primaryCount(model)}`);
});

/* ---------- Конспект ---------- */

test("конспект: read → «✓ прочитан», нейтральное действие", () => {
  const model = buildLectureModel({ lecture: makeLecture({ read: true }), content });
  assert(model.summary.status === "✓ прочитан", model.summary.status);
  assert(model.summary.tone === "ok", model.summary.tone);
  assert(model.summary.cta === "Открыть конспект →", model.summary.cta);
  assert(model.summary.variant === "neutral", model.summary.variant);
});

test("конспект: unread → «читать», primary на summary", () => {
  const model = buildLectureModel({ lecture: makeLecture(), content });
  assert(model.summary.status === "читать", model.summary.status);
  assert(model.summary.cta === "Открыть и прочитать →", model.summary.cta);
  assert(model.summary.variant === "primary", model.summary.variant);
});

test("#126: карточка теории — статус N / M, CTA и ссылка на справку", () => {
  const theoryLecture = makeLecture({ id: 1, title: "Java и её характеристики" });
  const base = {
    total: 9,
    done: 0,
    firstTry: 0,
    withHelp: 0,
    readOnly: 2,
    finished: false,
  };
  const model = buildLectureModel({ lecture: theoryLecture, prev: makeLecture(), theory: base });
  assert(model.summary.kicker === "теория", model.summary.kicker);
  assert(model.summary.status === "0 / 9", model.summary.status);
  assert(model.summary.cta === "Начать теорию →", model.summary.cta);
  assert(model.summary.action === "open-theory", model.summary.action);
  assert(model.summary.mode === "session", model.summary.mode);
  assert(model.summary.readAll.action === "open-summary", "readAll");
  assert(model.route.items[0].label === "теория", model.route.items[0].label);

  const done = buildLectureModel({
    lecture: { ...theoryLecture, read: true },
    prev: makeLecture(),
    theory: { ...base, done: 9, firstTry: 6, withHelp: 1, finished: true },
  });
  assert(done.summary.status === "✓ пройдена", done.summary.status);
  assert(done.summary.cta === "Повторить теорию →", done.summary.cta);
  assert(done.summary.mode === "replay", done.summary.mode);
});

test("#126: lockStep и экзамен говорят «теория», а не «конспект»", () => {
  const theoryLecture = makeLecture({ id: 1, read: false });
  assert(lockStep(theoryLecture).text === "осталось пройти теорию", lockStep(theoryLecture).text);
  const model = buildLectureModel({ lecture: theoryLecture, prev: makeLecture() });
  assert(model.exam.text.includes("карточки теории"), model.exam.text);
  assert(model.topics.note.includes("Сначала пройди теорию"), model.topics.note);
});

test("конспект: закрыт — title с N−1, без действия и sub", () => {
  const lecture = makeLecture({ id: 4, title: "Объекты", unlocked: false });
  const model = buildLectureModel({ lecture, prev: makeLecture({ id: 3 }), content: { ...content, id: 4 } });
  assert(model.summary.status === "закрыт", model.summary.status);
  assert(model.summary.title === "Откроется после лекции 4", model.summary.title);
  assert(model.summary.sub === "", model.summary.sub);
  assert(model.summary.action === null, model.summary.action);
  assert(model.summary.variant === null, model.summary.variant);
});

/* ---------- Темы ---------- */

test("темы: note — приоритет !read", () => {
  const model = buildLectureModel({ lecture: makeLecture(), content });
  assert(model.topics.note === "Сначала прочитай конспект — темы идут следующим шагом.", model.topics.note);
});

test("темы: note — все пройдены, экзамен открыт/сдан", () => {
  const open = buildLectureModel({
    lecture: makeLecture({ read: true, allTopics: true, topics: [topic("a", "a", 100)] }),
    content,
  });
  assert(open.topics.note === "Все темы пройдены — экзамен открыт.", open.topics.note);
  const done = buildLectureModel({
    lecture: makeLecture({
      read: true,
      allTopics: true,
      complete: true,
      topics: [topic("a", "a", 100)],
      practice: { total: 0, solved: 0, done: true },
      exam: { best: 86, passed: true },
    }),
    content,
  });
  assert(done.topics.note === "Все темы пройдены — экзамен сдан.", done.topics.note);
});

test("темы: note — одна/несколько непройденных, 75% один раз (AC-11)", () => {
  const lecture = makeLecture({
    read: true,
    topics: [topic("a", "Компьютер", 100), topic("b", "Методы", 40)],
  });
  const model = buildLectureModel({ lecture, content });
  assert(model.topics.note === "Нужны обе темы на 75% — осталась «Методы».", model.topics.note);
  assert((model.topics.note.match(/75%/g) || []).length === 1, model.topics.note);
  model.topics.rows.forEach((row) => assert(!row.meta.includes("75%"), row.meta));

  const several = buildLectureModel({
    lecture: makeLecture({
      read: true,
      topics: [topic("a", "a", 100), topic("b", "b", 40), topic("c", "c")],
    }),
    content,
  });
  assert(several.topics.note === "Нужны все темы на 75% — осталось 2.", several.topics.note);

  const single = buildLectureModel({
    lecture: makeLecture({ read: true, topics: [topic("only", "Единственная", 40)] }),
    content,
  });
  assert(single.topics.note === "Нужна одна тема на 75% — осталась «Единственная».", single.topics.note);
});

test("темы: закрыто — 2 темы/3 темы/6 тем, rows []", () => {
  const two = buildLectureModel({
    lecture: makeLecture({ id: 3, unlocked: false, topics: [topic("a", "a"), topic("b", "b")] }),
    prev: makeLecture({ id: 2 }),
    content: { ...content, id: 3 },
  });
  assert(two.topics.note === "2 темы · откроются после лекции 3.", two.topics.note);
  assert(two.topics.rows.length === 0, `rows: ${two.topics.rows.length}`);
  const three = buildLectureModel({
    lecture: makeLecture({ id: 3, unlocked: false }),
    prev: makeLecture({ id: 2 }),
    content: { ...content, id: 3 },
  });
  assert(three.topics.note === "3 темы · откроются после лекции 3.", three.topics.note);
  const six = buildLectureModel({
    lecture: makeLecture({
      id: 3,
      unlocked: false,
      topics: Array.from({ length: 6 }, (_, index) => topic(`t${index}`, `Тема ${index}`)),
    }),
    prev: makeLecture({ id: 2 }),
    content: { ...content, id: 3 },
  });
  assert(six.topics.note === "6 тем · откроются после лекции 3.", six.topics.note);
});

test("темы: строки 100/92/40/0 и действия (AC-19)", () => {
  const lecture = makeLecture({
    read: true,
    topics: [
      topic("a", "A", 100),
      topic("b", "B", 92),
      topic("c", "C", 40),
      topic("d", "D"),
    ],
  });
  const model = buildLectureModel({ lecture, content });
  const [a, b, c, d] = model.topics.rows;
  assert(a.meta === "100% · пройдена" && a.cta === "Повторить →", JSON.stringify(a));
  assert(b.meta === "92% · пройдена" && b.cta === "Повторить →", JSON.stringify(b));
  assert(c.meta === "40% · не пройдена" && c.cta === "Продолжить →", JSON.stringify(c));
  assert(d.meta === "не начата" && d.cta === "Пройти →", JSON.stringify(d));
  assert(c.current === true && c.variant === "primary", JSON.stringify(c));
  assert(a.variant === "neutral" && b.variant === "neutral" && d.variant === "neutral", "не neutral");
  assert(model.topics.rows.every((row) => row.action === "start" && row.lecture === 0), "действия тем");
});

/* ---------- Практика (AC-09/AC-12/AC-13/AC-18) ---------- */

test("практика: total = 0 → none", () => {
  const model = buildLectureModel({ lecture: makeLecture(), content });
  assert(model.practice.mode === "none", model.practice.mode);
  assert(model.practice.counter === null, model.practice.counter);
  assert(model.practice.action === null, model.practice.action);
  assert(model.practice.track === null, JSON.stringify(model.practice.track));
  assert(model.practice.note === "Для этой лекции практика не предусмотрена.", model.practice.note);
});

test("практика: закрытая — counter null, без действия", () => {
  const lecture = makeLecture({ id: 3, unlocked: false, practice: { total: 6, solved: 2, done: false } });
  const model = buildLectureModel({ lecture, prev: makeLecture({ id: 2 }), content: { ...content, id: 3 } });
  assert(model.practice.mode === "locked", model.practice.mode);
  assert(model.practice.counter === null, model.practice.counter);
  assert(model.practice.status === "закрыто", model.practice.status);
  assert(model.practice.note === "Откроется после лекции 3.", model.practice.note);
  assert(model.practice.action === null, model.practice.action);
  assert(model.practice.variant === null, model.practice.variant);
});

test("практика: 0/6 в текущем шаге — primary и следующий шаг", () => {
  const lecture = makeLecture({
    read: true,
    allTopics: true,
    topics: [topic("a", "a", 100), topic("b", "b", 100)],
    practice: { total: 6, solved: 0, done: false },
  });
  const model = buildLectureModel({ lecture, content });
  assert(model.practice.counter === "0 / 6 · не начата", model.practice.counter);
  assert(
    model.practice.note === "Следующий шаг — 6 задач практики. Она нужна для завершения лекции.",
    model.practice.note
  );
  assert(model.practice.track === null, JSON.stringify(model.practice.track));
  assert(model.practice.variant === "primary", model.practice.variant);
  assert(model.practice.action === "open-lecture-practice", model.practice.action);
  assert(model.practice.cta === "Открыть задачи →", model.practice.cta);
});

test("практика: 0/6 не текущий шаг — нейтральная заметка", () => {
  const lecture = makeLecture({ practice: { total: 6, solved: 0, done: false } });
  const model = buildLectureModel({ lecture, content });
  assert(model.practice.note === "нужна для завершения лекции", model.practice.note);
  assert(model.practice.variant === "neutral", model.practice.variant);
});

test("практика: 3/12 — в процессе, трек 25%, осталось 9", () => {
  const lecture = makeLecture({ read: true, allTopics: true, practice: { total: 12, solved: 3, done: false } });
  const model = buildLectureModel({ lecture, content });
  assert(model.practice.counter === "3 / 12 · в процессе", model.practice.counter);
  assert(model.practice.note === "Осталось 9 задач практики.", model.practice.note);
  assert(
    JSON.stringify(model.practice.track) === JSON.stringify({ solved: 3, total: 12, percent: 25, full: false }),
    JSON.stringify(model.practice.track)
  );
});

test("практика: 6/6 — пройдена, полный трек, экзамен открыт", () => {
  const lecture = makeLecture({
    read: true,
    allTopics: true,
    topics: [topic("a", "a", 100), topic("b", "b", 100)],
    practice: { total: 6, solved: 6, done: true },
  });
  const model = buildLectureModel({ lecture, content });
  assert(model.practice.counter === "6 / 6 · пройдена", model.practice.counter);
  assert(model.practice.note === "Практика пройдена — экзамен открыт.", model.practice.note);
  assert(model.practice.track.percent === 100 && model.practice.track.full === true, JSON.stringify(model.practice.track));
  assert(model.practice.variant === "neutral", model.practice.variant);
});

test("практика: complete — «лекция зачтена»", () => {
  const lecture = makeLecture({
    complete: true,
    read: true,
    allTopics: true,
    topics: [topic("a", "a", 100)],
    practice: { total: 6, solved: 6, done: true },
    exam: { best: 86, passed: true },
  });
  const model = buildLectureModel({ lecture, content });
  assert(model.practice.note === "Практика пройдена — лекция зачтена.", model.practice.note);
});

/* ---------- Экзамен (AC-06/AC-12/AC-13) ---------- */

test("экзамен locked-by-lecture: без действия, без kicker", () => {
  const lecture = makeLecture({ id: 3, unlocked: false });
  const model = buildLectureModel({ lecture, prev: makeLecture({ id: 2 }), content: { ...content, id: 3 } });
  assert(model.exam.mode === "locked-by-lecture", model.exam.mode);
  assert(model.exam.status === "закрыт", model.exam.status);
  assert(model.exam.text === "Откроется после лекции 3.", model.exam.text);
  assert(model.exam.action === null, model.exam.action);
  assert(!("kicker" in model.exam), "kicker вернулся");
});

test("экзамен locked-by-data: «Как открыть экзамен →», сейчас", () => {
  const lecture = makeLecture({ read: true, topics: [topic("a", "A", 100), topic("b", "B", 40)] });
  const model = buildLectureModel({ lecture, content });
  assert(model.exam.mode === "locked-by-data", model.exam.mode);
  assert(model.exam.cta === "Как открыть экзамен →", model.exam.cta);
  assert(model.exam.action === "lecture-lock" && model.exam.lock === "exam", JSON.stringify(model.exam));
  assert(
    model.exam.now === "Сейчас: конспект прочитан, темы 1 из 2 на пороге.",
    model.exam.now
  );
  assert(!JSON.stringify(model.exam).includes("20 вопросов"), "кикер 20 вопросов остался");
});

test("экзамен available после тем: secondary и копирайт", () => {
  const lecture = makeLecture({
    read: true,
    allTopics: true,
    topics: [topic("a", "a", 100), topic("b", "b", 100)],
    practice: { total: 6, solved: 0, done: false },
  });
  const model = buildLectureModel({ lecture, content });
  assert(model.exam.mode === "available", model.exam.mode);
  assert(model.exam.status === "открыт", model.exam.status);
  assert(model.exam.text === "Темы пройдены — экзамен открыт.", model.exam.text);
  assert(model.exam.cta === "Начать экзамен →", model.exam.cta);
  assert(model.exam.variant === "secondary", model.exam.variant);
});

test("экзамен available после практики: primary и копирайт", () => {
  const lecture = makeLecture({
    read: true,
    allTopics: true,
    topics: [topic("a", "a", 100), topic("b", "b", 100)],
    practice: { total: 6, solved: 6, done: true },
  });
  const model = buildLectureModel({ lecture, content });
  assert(model.exam.text === "Все темы и практика пройдены — экзамен открыт.", model.exam.text);
  assert(model.exam.variant === "primary", model.exam.variant);
});

test("экзамен available без практики: «Темы пройдены», primary", () => {
  const lecture = makeLecture({
    read: true,
    allTopics: true,
    topics: [topic("a", "a", 100)],
  });
  const model = buildLectureModel({ lecture, content });
  assert(model.exam.mode === "available", model.exam.mode);
  assert(model.exam.text === "Темы пройдены — экзамен открыт.", model.exam.text);
  assert(model.exam.variant === "primary", model.exam.variant);
});

test("экзамен сдан: статус X%, secondary «Пересдать →»", () => {
  const lecture = makeLecture({
    complete: true,
    read: true,
    allTopics: true,
    topics: [topic("a", "a", 100)],
    practice: { total: 6, solved: 6, done: true },
    exam: { best: 86, passed: true },
  });
  const model = buildLectureModel({ lecture, content });
  assert(model.exam.mode === "passed", model.exam.mode);
  assert(model.exam.status === "сдан · 86%", model.exam.status);
  assert(model.exam.text === "Экзамен сдан. Можно пересдать или идти дальше.", model.exam.text);
  assert(model.exam.cta === "Пересдать →", model.exam.cta);
  assert(model.exam.variant === "secondary", model.exam.variant);
});

/* ---------- «Дальше» (AC-08/AC-18) ---------- */

test("CTA: следующая лекция", () => {
  const lecture = makeLecture({ complete: true });
  const model = buildLectureModel({ lecture, content, next: makeLecture({ id: 1, title: "Java и её характеристики" }) });
  assert(model.next.action === "open-lecture" && model.next.lecture === 1, JSON.stringify(model.next));
  assert(model.next.label === "Дальше: Java и её характеристики →", model.next.label);
  assert(model.next.variant === "primary", model.next.variant);
});

test("CTA: Первая практика после лекции 4", () => {
  const lecture = makeLecture({ id: 3, complete: true });
  const model = buildLectureModel({
    lecture,
    content: { ...content, id: 3 },
    block: { id: "first-practice", title: "Первая практика", unlocked: true },
  });
  assert(model.next.action === "open-practice-block" && model.next.block === "first-practice", JSON.stringify(model.next));
  assert(model.next.label === "Дальше: Первая практика →", model.next.label);
});

test("CTA: блок закрыт или лекция не complete → null", () => {
  const closedBlock = buildLectureModel({
    lecture: makeLecture({ id: 3, complete: true }),
    content: { ...content, id: 3 },
    block: { id: "first-practice", title: "Первая практика", unlocked: false },
  });
  assert(closedBlock.next === null, JSON.stringify(closedBlock.next));
  const notComplete = buildLectureModel({ lecture: makeLecture(), content, next: makeLecture({ id: 1 }) });
  assert(notComplete.next === null, JSON.stringify(notComplete.next));
});

/* ---------- lockStep (AC-04) ---------- */

test("lockStep: конспект", () => {
  assert(JSON.stringify(lockStep(makeLecture())) === JSON.stringify({ kind: "read", text: "осталось прочитать конспект" }), "read");
});

test("lockStep: темы 2 из 3", () => {
  const prev = makeLecture({
    read: true,
    topics: [topic("computer", "a", 100), topic("languages", "b", 100), topic("choosing", "c", 40)],
  });
  assert(lockStep(prev).text === "осталось пройти темы 2 из 3", lockStep(prev).text);
});

test("lockStep: практика раньше экзамена (AC-04)", () => {
  const prev = makeLecture({
    read: true,
    allTopics: true,
    topics: [topic("a", "a", 100)],
    exam: { best: null, passed: false },
    practice: { total: 12, solved: 0, done: false },
  });
  assert(lockStep(prev).kind === "practice", lockStep(prev).kind);
  assert(lockStep(prev).text === "осталось решить задачи практики 0 из 12", lockStep(prev).text);
});

test("lockStep: экзамен после практики/без неё", () => {
  const solvedPractice = makeLecture({
    read: true,
    allTopics: true,
    topics: [topic("a", "a", 100)],
    exam: { best: 11, passed: false },
    practice: { total: 12, solved: 12, done: true },
  });
  assert(lockStep(solvedPractice).kind === "exam", lockStep(solvedPractice).kind);
  assert(lockStep(solvedPractice).text === "осталось сдать экзамен — лучший 11%, порог 75%", lockStep(solvedPractice).text);
  const noPractice = makeLecture({
    read: true,
    allTopics: true,
    topics: [topic("a", "a", 100)],
  });
  assert(lockStep(noPractice).text === "осталось сдать экзамен — порог 75%", lockStep(noPractice).text);
});

test("lockStep: complete → null, prev = null → null", () => {
  assert(lockStep(makeLecture({ complete: true })) === null, "complete не null");
  assert(lockStep(null) === null, "null не null");
});

/* ---------- Баннер (AC-06) ---------- */

test("баннер: у открытой лекции lock = null", () => {
  const model = buildLectureModel({ lecture: makeLecture({ read: true }), content });
  assert(model.lock === null, JSON.stringify(model.lock));
});

test("баннер: без «Конспект доступен», N−1 и шаг", () => {
  const lecture = makeLecture({ id: 4, title: "Объекты", unlocked: false });
  const prev = makeLecture({
    id: 3,
    read: true,
    topics: [topic("a", "Классы и объекты", 100), topic("b", "Методы", 40)],
  });
  const model = buildLectureModel({ lecture, prev, content: { ...content, id: 4 } });
  assert(model.lock.title === "Лекция 5 закрыта", model.lock.title);
  assert(
    model.lock.text === "Откроется, когда закроешь лекцию 4: осталось пройти темы 1 из 2.",
    model.lock.text
  );
  assert(!model.lock.text.includes("Конспект доступен"), model.lock.text);
  assert(!("modules" in model.lock), "modules вернулся");
});

/* ---------- Лист лекции (AC-04/AC-07/AC-18) ---------- */

const closedPrev = () =>
  makeLecture({
    id: 2,
    title: "Переменные и примитивы",
    read: true,
    allTopics: false,
    topics: [topic("a", "a", 100), topic("b", "b", 100), topic("c", "c", 40)],
    exam: { best: 11, passed: false },
    practice: { total: 12, solved: 0, done: false },
  });

test("лист лекции: порядок read → topics → practice → exam, 4 строки", () => {
  const lecture = makeLecture({ id: 3, unlocked: false });
  const model = buildLectureModel({ lecture, prev: closedPrev(), content: { ...content, id: 3 } });
  const sheet = lectureLockSheet({ model });
  assert(sheet.rows.length === 4, `строк: ${sheet.rows.length}`);
  assert(sheet.rows.map((row) => row.label).join("|") === "конспект|темы|практика|экзамен", "порядок");
  assert(sheet.rows[0].value === "прочитан", sheet.rows[0].value);
  assert(sheet.rows[1].value === "2 из 3", sheet.rows[1].value);
  assert(sheet.rows[2].value === "0 из 12", sheet.rows[2].value);
  assert(sheet.rows[3].value === "11%", sheet.rows[3].value);
  assert(sheet.title === "Лекция 4 закрыта", sheet.title);
  assert(sheet.lead === "Откроется, когда закроешь лекцию 3. Осталось:", sheet.lead);
  assert(sheet.contextLabel === "ЛЕКЦИЯ 3", sheet.contextLabel);
  assert(sheet.primary.lecture === 2 && sheet.primary.label === "К лекции 3 →", JSON.stringify(sheet.primary));
  assert(sheet.secondary.label === "Понятно", sheet.secondary.label);
});

test("лист лекции: без практики — 3 строки, конспект не прочитан", () => {
  const prev = makeLecture();
  const lecture = makeLecture({ id: 1, unlocked: false });
  const sheet = lectureLockSheet({ model: { lecture, prev } });
  assert(sheet.rows.length === 3, `строк: ${sheet.rows.length}`);
  assert(sheet.rows.map((row) => row.label).join("|") === "конспект|темы|экзамен", "порядок");
  assert(sheet.rows[0].value === "не прочитан", sheet.rows[0].value);
  assert(sheet.rows[1].value === "0 из 3", sheet.rows[1].value);
  assert(sheet.rows[2].value === "не сдан", sheet.rows[2].value);
  assert(sheet.contextLabel === "ЛЕКЦИЯ 1", sheet.contextLabel);
});

test("buildLockSheet: валидный id → объект, kind exam → лист экзамена", () => {
  const prev = makeLecture();
  const lecture = makeLecture({ id: 1, title: "Java и её характеристики", unlocked: false });
  const sheet = buildLockSheet({ lectureId: 1, kind: "lecture", lectures: [prev, lecture] });
  assert(sheet && sheet.title === "Лекция 2 закрыта", sheet && sheet.title);
  const exam = buildLockSheet({ lectureId: 1, kind: "exam", lectures: [prev, lecture] });
  assert(exam && exam.title === "Экзамен закрыт", exam && exam.title);
});

test("buildLockSheet: NaN/undefined/99/строка → null (F04)", () => {
  const lectures = [makeLecture(), makeLecture({ id: 1 })];
  [NaN, undefined, 99, "x"].forEach((value) => {
    assert(buildLockSheet({ lectureId: value, kind: "lecture", lectures }) === null, `id=${value}`);
  });
});

/* ---------- Лист экзамена (AC-06/AC-07) ---------- */

test("лист экзамена: 2 строки, primary «К темам лекции»", () => {
  const lecture = makeLecture({
    id: 1,
    topics: Array.from({ length: 6 }, (_, index) => topic(`t${index}`, `Тема ${index + 1}`)),
  });
  const sheet = examLockSheet({ model: { lecture } });
  assert(sheet.rows.length === 2, `строк: ${sheet.rows.length}`);
  assert(sheet.rows[0].value === "не прочитан", sheet.rows[0].value);
  assert(sheet.rows[1].value === "0 из 6", sheet.rows[1].value);
  assert(sheet.primary.label === "К темам лекции", sheet.primary.label);
  assert(
    sheet.lead === "Откроется, когда все темы будут на 75% и конспект прочитан.",
    sheet.lead
  );
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

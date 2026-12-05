/* Модель лекции и нижнего листа: чистые функции без DOM и localStorage. */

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
  topics: [topic("computer", "Как работает компьютер"), topic("languages", "Языки и синтаксис"), topic("choosing", "Как выбрать язык")],
  practice: { total: 0, solved: 0, done: false },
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

/* ---------- Маршрут (AC-99…101) ---------- */

test("маршрут: read — done/now/next и aria", () => {
  const model = buildLectureModel({ lecture: makeLecture({ read: true }), content });
  assert(model.route.items.length === 3, `пунктов: ${model.route.items.length}`);
  assert(
    model.route.items.map((item) => item.label).join("|") === "конспект|темы 0 / 3|экзамен",
    model.route.items.map((item) => item.label).join("|")
  );
  assert(
    model.route.items.map((item) => item.state).join("|") === "done|now|next",
    model.route.items.map((item) => item.state).join("|")
  );
  assert(
    model.route.aria === "Маршрут: конспект прочитан · темы 0 из 3 · экзамен не сдан",
    model.route.aria
  );
});

test("маршрут: свежая открытая — now/next/next", () => {
  const model = buildLectureModel({ lecture: makeLecture(), content });
  assert(
    model.route.items.map((item) => item.state).join("|") === "now|next|next",
    model.route.items.map((item) => item.state).join("|")
  );
});

test("маршрут: закрытая без чтения — now/next/next, aria с «закрыты»", () => {
  const model = buildLectureModel({
    lecture: makeLecture({ id: 1, locked: true, unlocked: false }),
    prev: makeLecture(),
    content: { ...content, id: 1 },
  });
  assert(model.route.items[0].state === "now", model.route.items[0].state);
  assert(model.route.items[1].state === "next" && model.route.items[2].state === "next", "не next");
  assert(model.route.aria.includes("темы 0 из 3 закрыты"), model.route.aria);
  assert(model.route.aria.includes("экзамен закрыт"), model.route.aria);
});

test("маршрут: закрытая с прочитанным конспектом — done/next/next", () => {
  const model = buildLectureModel({
    lecture: makeLecture({ id: 1, unlocked: false, read: true }),
    prev: makeLecture(),
    content: { ...content, id: 1 },
  });
  assert(
    model.route.items.map((item) => item.state).join("|") === "done|next|next",
    model.route.items.map((item) => item.state).join("|")
  );
});

test("маршрут: complete — все done, экзамен сдан", () => {
  const lecture = makeLecture({
    complete: true,
    read: true,
    allTopics: true,
    topics: [topic("computer", "a", 100), topic("languages", "b", 100), topic("choosing", "c", 100)],
    exam: { best: 85, passed: true },
  });
  const model = buildLectureModel({ lecture, content });
  assert(
    model.route.items.map((item) => item.state).join("|") === "done|done|done",
    model.route.items.map((item) => item.state).join("|")
  );
  assert(
    model.route.aria === "Маршрут: конспект прочитан · темы 3 из 3 · экзамен сдан",
    model.route.aria
  );
});

/* ---------- lockStep (AC-104…107) ---------- */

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

test("lockStep: экзамен с лучшим результатом", () => {
  const prev = makeLecture({
    read: true,
    allTopics: true,
    topics: [topic("a", "a", 100), topic("b", "b", 100), topic("c", "c", 100)],
    exam: { best: 11, passed: false },
  });
  assert(lockStep(prev).text === "осталось сдать экзамен — лучший 11%, порог 75%", lockStep(prev).text);
});

test("lockStep: экзамен без попыток", () => {
  const prev = makeLecture({
    read: true,
    allTopics: true,
    topics: [topic("a", "a", 100)],
  });
  assert(lockStep(prev).text === "осталось сдать экзамен — порог 75%", lockStep(prev).text);
});

test("lockStep: практика", () => {
  const prev = makeLecture({
    read: true,
    allTopics: true,
    topics: [topic("a", "a", 100)],
    exam: { best: 80, passed: true },
    practice: { total: 12, solved: 0, done: false },
  });
  assert(lockStep(prev).text === "осталось решить задачи практики 0 из 12", lockStep(prev).text);
});

test("lockStep: complete → null, prev = null → null", () => {
  assert(lockStep(makeLecture({ complete: true })) === null, "complete не null");
  assert(lockStep(null) === null, "null не null");
});

/* ---------- Баннер (AC-103…107) ---------- */

test("баннер: у открытой лекции lock = null", () => {
  const model = buildLectureModel({ lecture: makeLecture({ read: true }), content });
  assert(model.lock === null, JSON.stringify(model.lock));
});

test("баннер: лекция 2 без практики — «Темы и экзамен»", () => {
  const model = buildLectureModel({
    lecture: makeLecture({ id: 1, title: "Java и её характеристики", unlocked: false }),
    prev: makeLecture(),
    content: { ...content, id: 1 },
  });
  assert(model.lock.title === "Лекция 2 закрыта", model.lock.title);
  assert(model.lock.modules === "Темы и экзамен", model.lock.modules);
  assert(
    model.lock.text ===
      "Конспект доступен. Темы и экзамен откроются, когда закроешь лекцию 1: осталось прочитать конспект.",
    model.lock.text
  );
});

test("баннер: лекция 4 с практикой — «Темы, экзамен и практика»", () => {
  const prev = makeLecture({
    id: 2,
    title: "Переменные и примитивы",
    read: true,
    allTopics: true,
    topics: [topic("a", "a", 100), topic("b", "b", 100), topic("c", "c", 100)],
    exam: { best: 80, passed: true },
    practice: { total: 12, solved: 0, done: false },
  });
  const lecture = makeLecture({ id: 3, title: "Классы и методы", unlocked: false, practice: { total: 6, solved: 0, done: false } });
  const model = buildLectureModel({ lecture, prev, content: { ...content, id: 3 } });
  assert(model.lock.modules === "Темы, экзамен и практика", model.lock.modules);
  assert(
    model.lock.text ===
      "Конспект доступен. Темы, экзамен и практика откроются, когда закроешь лекцию 3: осталось решить задачи практики 0 из 12.",
    model.lock.text
  );
});

/* ---------- Лист лекции (AC-108, AC-113) ---------- */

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

test("лист лекции: 4 строки и значения", () => {
  const lecture = makeLecture({ id: 3, unlocked: false });
  const model = buildLectureModel({ lecture, prev: closedPrev(), content: { ...content, id: 3 } });
  const sheet = lectureLockSheet({ model });
  assert(sheet.rows.length === 4, `строк: ${sheet.rows.length}`);
  assert(sheet.rows.map((row) => row.label).join("|") === "конспект|темы|экзамен|практика", "метки");
  assert(sheet.rows[0].value === "прочитан", sheet.rows[0].value);
  assert(sheet.rows[1].value === "2 из 3", sheet.rows[1].value);
  assert(sheet.rows[2].value === "11% · порог 75%", sheet.rows[2].value);
  assert(sheet.rows[3].value === "0 из 12", sheet.rows[3].value);
  assert(sheet.title === "Лекция 4 закрыта", sheet.title);
  assert(sheet.lead === "Откроется, когда закроешь лекцию 3. Осталось:", sheet.lead);
  assert(sheet.primary.lecture === 2 && sheet.primary.label === "К лекции 3 →", JSON.stringify(sheet.primary));
  assert(sheet.secondary.label === "Понятно", sheet.secondary.label);
});

test("лист лекции: без практики — 3 строки, конспект не прочитан", () => {
  const prev = makeLecture();
  const lecture = makeLecture({ id: 1, unlocked: false });
  const sheet = lectureLockSheet({ model: { lecture, prev } });
  assert(sheet.rows.length === 3, `строк: ${sheet.rows.length}`);
  assert(sheet.rows[0].value === "не прочитан", sheet.rows[0].value);
  assert(sheet.rows[1].value === "0 из 3", sheet.rows[1].value);
  assert(sheet.rows[2].value === "не сдан · порог 75%", sheet.rows[2].value);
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

/* ---------- Лист экзамена (AC-114) ---------- */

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

/* ---------- CTA «Дальше» (AC-124…126) ---------- */

test("CTA: следующая лекция", () => {
  const lecture = makeLecture({ complete: true });
  const model = buildLectureModel({ lecture, content, next: makeLecture({ id: 1, title: "Java и её характеристики" }) });
  assert(model.next.action === "open-lecture" && model.next.lecture === 1, JSON.stringify(model.next));
  assert(model.next.label === "Дальше: Java и её характеристики →", model.next.label);
});

test("CTA: Первая практика при открытом блоке", () => {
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

/* v1.1: исправленный SEED-ALLDONE задаёт topics — лекция 4 complete по данным. */
test("AC-125: SEED-ALLDONE (v1.1) — complete по read/темам/экзамену/практике → CTA на блок", () => {
  const topics = [topic("classes", "Классы и объекты", 100), topic("methods", "Методы", 100)];
  const lecture = makeLecture({
    id: 3,
    title: "Классы и методы",
    read: true,
    allTopics: true,
    complete: true,
    topics,
    exam: { best: 75, passed: true },
    practice: { total: 6, solved: 6, done: true },
  });
  assert(lectureStatusKey(lecture) === "done", lectureStatusKey(lecture));
  assert(lecture.read && lecture.allTopics && lecture.exam.passed && lecture.practice.done, "сид не complete по данным");
  const model = buildLectureModel({
    lecture,
    content: { ...content, id: 3 },
    block: { id: "first-practice", title: "Первая практика", unlocked: true },
  });
  assert(model.next && model.next.action === "open-practice-block", JSON.stringify(model.next));
  assert(model.next.label === "Дальше: Первая практика →", model.next && model.next.label);
  assert(model.exam.mode === "passed" && model.exam.button === "Пересдать", "экзамен не passed");
});

/* ---------- Практика ---------- */

test("практика: total = 0 → none", () => {
  const model = buildLectureModel({ lecture: makeLecture(), content });
  assert(model.practice.mode === "none", model.practice.mode);
  assert(model.practice.note === "Для этой лекции практика не предусмотрена.", model.practice.note);
});

test("практика: закрытая лекция → lecture-lock", () => {
  const lecture = makeLecture({ id: 1, unlocked: false, practice: { total: 12, solved: 0, done: false } });
  const model = buildLectureModel({ lecture, prev: makeLecture(), content: { ...content, id: 1 } });
  assert(model.practice.mode === "locked", model.practice.mode);
  assert(model.practice.action === "lecture-lock", model.practice.action);
  assert(model.practice.right === "закрыто", model.practice.right);
  assert(model.practice.counter === "0 / 12", model.practice.counter);
});

test("практика: открытая — счётчик, шкала и open-lecture-practice", () => {
  const lecture = makeLecture({ id: 2, practice: { total: 12, solved: 6, done: false } });
  const model = buildLectureModel({ lecture, content: { ...content, id: 2 } });
  assert(model.practice.mode === "active", model.practice.mode);
  assert(model.practice.action === "open-lecture-practice", model.practice.action);
  assert(model.practice.counter === "6 / 12", model.practice.counter);
  assert(model.practice.bar === 50, String(model.practice.bar));
});

/* ---------- Конспект-строка ---------- */

test("конспект-строка: read → «Открыть конспект →», прочитано", () => {
  const model = buildLectureModel({ lecture: makeLecture({ read: true }), content });
  assert(model.summary.cta === "Открыть конспект →", model.summary.cta);
  assert(model.summary.counter === "прочитано", model.summary.counter);
});

test("конспект-строка: unread → «Открыть и прочитать →», минуты", () => {
  const model = buildLectureModel({ lecture: makeLecture(), content });
  assert(model.summary.cta === "Открыть и прочитать →", model.summary.cta);
  assert(model.summary.counter === "2 мин", model.summary.counter);
  assert(model.summary.sub.startsWith("Процесс"), model.summary.sub);
});

/* ---------- Темы ---------- */

test("темы: открытая — меты, «готово» и «пройти →»", () => {
  const lecture = makeLecture({
    topics: [topic("computer", "Как работает компьютер", 11), topic("languages", "Языки и синтаксис", 100), topic("choosing", "Как выбрать язык")],
  });
  const model = buildLectureModel({ lecture, content });
  assert(model.topics.rows[0].meta === "11% · порог 75%", model.topics.rows[0].meta);
  assert(model.topics.rows[0].right === "пройти →", model.topics.rows[0].right);
  assert(model.topics.rows[1].right === "готово", model.topics.rows[1].right);
  assert(model.topics.rows[2].meta === "не начато · порог 75%", model.topics.rows[2].meta);
  assert(model.topics.rows.every((row) => row.action === "start" && row.lecture === 0), "действия тем");
});

test("темы: закрытая — «закрыто» и «откроется после лекции P»", () => {
  const lecture = makeLecture({ id: 1, unlocked: false });
  const model = buildLectureModel({ lecture, prev: makeLecture(), content: { ...content, id: 1 } });
  const row = model.topics.rows[0];
  assert(row.action === "lecture-lock", row.action);
  assert(row.right === "закрыто", row.right);
  assert(row.meta === "откроется после лекции 1", row.meta);
  assert(row.lecture === 1, String(row.lecture));
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

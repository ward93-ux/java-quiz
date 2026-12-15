/* Состояние сессии теории (#126): очередь, первая незакрытая, single/due/
   replay, лестница попыток, done, финал и агрегаты за всё время.
   Поведение проверяется на синтетической фикстуре курса (#135), без чтения
   реального контента: новая лекция не требует правок этого файла. */

import { THEORY as FIXTURE_THEORY } from "./fixtures/course.mjs";
import {
  THEORY_MODES,
  theoryCards,
  theoryRecord,
  isTheoryCardDone,
  allTheoryCardsDone,
  dueTheoryCardIds,
  buildTheorySession,
  theoryCardAt,
  theoryCardPosition,
  newTheoryAttempt,
  pickTheoryAnswer,
  applyTheoryVerdict,
  theoryAttemptRecord,
  theoryStats,
  isTheoryFinished,
} from "../js/theory-state.js";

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

const LECTURE_ID = 0;
const CARDS = FIXTURE_THEORY[LECTURE_ID].cards;
const IDS = CARDS.map((card) => card.id);
const READ_ONLY = CARDS.filter((card) => card.check === null).map((card) => card.id);
const LAST_LECTURE_ID = Math.max(...Object.keys(FIXTURE_THEORY).map(Number));
const MISSING_LECTURE_ID = LAST_LECTURE_ID + 1;

const record = (over = {}) => ({
  done: true,
  doneAt: 1,
  ok: 1,
  bad: 0,
  hint: 0,
  revealed: false,
  readOnly: false,
  lastAt: 1,
  ...over,
});

const progressWith = (doneIds, extra = {}) => ({
  v: 1,
  cards: Object.fromEntries(
    doneIds.map((id) => [id, record(READ_ONLY.includes(id) ? { ok: 0, readOnly: true } : {})])
  ),
  updatedAt: 1,
  ...extra,
});

const ALL_DONE = progressWith(IDS);
const PARTIAL = progressWith(IDS.slice(0, 3));

test("THEORY_MODES содержат session/single/due/replay", () => {
  assert(THEORY_MODES.join(",") === "session,single,due,replay", THEORY_MODES.join(","));
});

test("theoryCards/record/done: размер очереди берётся из данных фикстуры", () => {
  assert(theoryCards(LECTURE_ID, FIXTURE_THEORY).length === CARDS.length, "cards");
  assert(
    theoryCards(MISSING_LECTURE_ID, FIXTURE_THEORY).length === 0,
    "у лекции без теории пустой набор"
  );
  assert(theoryRecord(PARTIAL, IDS[0]).done === true, "record");
  assert(isTheoryCardDone(PARTIAL, IDS[0]) === true, "done");
  assert(isTheoryCardDone(PARTIAL, IDS[3]) === false, "не done");
});

test("buildTheorySession: каждая лекция фикстуры стартует с первого блока", () => {
  Object.keys(FIXTURE_THEORY).forEach((lectureId) => {
    const cards = FIXTURE_THEORY[lectureId].cards;
    const session = buildTheorySession({ lectureId: Number(lectureId), progress: {}, theory: FIXTURE_THEORY });
    assert(session.queue.length === cards.length, `лекция ${lectureId}: очередь ${session.queue.length}`);
    assert(session.queue[0] === cards[0].id, `лекция ${lectureId}: первая ${session.queue[0]}`);
    assert(session.index === 0 && session.finished === false, `лекция ${lectureId}: старт`);
  });
});

test("buildTheorySession: первая незакрытая и вся лекция в очереди", () => {
  const session = buildTheorySession({
    lectureId: LECTURE_ID,
    progress: PARTIAL,
    theory: FIXTURE_THEORY,
  });
  assert(session.queue.join(",") === IDS.join(","), "очередь не вся лекция");
  assert(session.index === 3, `index=${session.index}`);
  assert(session.finished === false, "рано финал");
  assert(session.cardId === IDS[3], session.cardId);
  assert(session.total === CARDS.length, session.total);
});

test("buildTheorySession: все done → финал; replay → с первой", () => {
  const finished = buildTheorySession({
    lectureId: LECTURE_ID,
    progress: ALL_DONE,
    theory: FIXTURE_THEORY,
  });
  assert(finished.finished === true, "нет финала");
  assert(finished.index === CARDS.length - 1, finished.index);
  const replay = buildTheorySession({
    lectureId: LECTURE_ID,
    progress: ALL_DONE,
    mode: "replay",
    theory: FIXTURE_THEORY,
  });
  assert(replay.finished === false && replay.index === 0, "replay не с первой");
  assert(replay.queue.length === CARDS.length, "replay: очередь");
});

test("buildTheorySession: cardId → одна карточка", () => {
  const session = buildTheorySession({
    lectureId: LECTURE_ID,
    progress: PARTIAL,
    cardId: IDS[5],
    theory: FIXTURE_THEORY,
  });
  assert(session.mode === "single", session.mode);
  assert(session.queue.join(",") === IDS[5], session.queue.join(","));
  assert(session.index === 0 && session.finished === false, "single");
});

test("buildTheorySession: due → только должные в порядке лекции", () => {
  const progress = {
    v: 1,
    cards: {
      [IDS[1]]: { ...record(), srs: { step: 1, due: 900 } },
      [IDS[4]]: { ...record(), srs: { step: 2, due: 1100 } },
      [IDS[5]]: { ...record(), srs: { step: 3, due: 500 } },
    },
    updatedAt: 1,
  };
  assert(
    dueTheoryCardIds(LECTURE_ID, progress, 1000, FIXTURE_THEORY).join(",") === `${IDS[1]},${IDS[5]}`,
    "due ids"
  );
  const session = buildTheorySession({
    lectureId: LECTURE_ID,
    progress,
    mode: "due",
    now: 1000,
    theory: FIXTURE_THEORY,
  });
  assert(session.mode === "due", session.mode);
  assert(session.queue.join(",") === `${IDS[1]},${IDS[5]}`, session.queue.join(","));
});

test("теория без карточек: пустая сессия не падает", () => {
  const session = buildTheorySession({
    lectureId: MISSING_LECTURE_ID,
    progress: {},
    theory: FIXTURE_THEORY,
  });
  assert(session.queue.length === 0 && session.finished === true, "пустая");
});

test("attempt: выбор → checked=false; верный ответ закрывает", () => {
  let attempt = newTheoryAttempt(IDS[1]);
  assert(attempt.answer === null && attempt.attempt === 0, "начало");
  attempt = pickTheoryAnswer(attempt, 2);
  assert(attempt.answer === 2 && attempt.checked === false, "выбор");
  attempt = applyTheoryVerdict(attempt, true);
  assert(attempt.done === true && attempt.ok === true && attempt.attempt === 0, "верно");
  const recordPatch = theoryAttemptRecord(attempt);
  assert(recordPatch.ok === 1 && recordPatch.bad === 0 && recordPatch.srsOk === true, JSON.stringify(recordPatch));
});

test("attempt: 1-я ошибка → hint 1, 2-я → hint 2 + narrowed, 3-я → reveal", () => {
  let attempt = pickTheoryAnswer(newTheoryAttempt(IDS[1]), 1);
  attempt = applyTheoryVerdict(attempt, false);
  assert(attempt.attempt === 1 && attempt.hinted === 1 && attempt.done === false, "ошибка 1");
  assert(attempt.narrowed === false && attempt.revealed === false, "ошибка 1: поля");
  attempt = pickTheoryAnswer(attempt, 2);
  assert(attempt.checked === false && attempt.attempt === 1, "перевыбор не сбрасывает ступень");
  attempt = applyTheoryVerdict({ ...attempt, answer: 2 }, false);
  assert(attempt.attempt === 2 && attempt.hinted === 2 && attempt.narrowed === true, "ошибка 2");
  assert(attempt.done === false, "ошибка 2: рано done");
  attempt = applyTheoryVerdict({ ...attempt, answer: 0 }, false);
  assert(attempt.attempt === 3 && attempt.revealed === true && attempt.done === true, "ошибка 3");
  assert(theoryAttemptRecord(attempt).bad === 3 && theoryAttemptRecord(attempt).srsOk === false, "patch");
});

test("attempt: после done выбор и вердикт — no-op", () => {
  const done = applyTheoryVerdict(pickTheoryAnswer(newTheoryAttempt(IDS[2]), 0), true);
  assert(pickTheoryAnswer(done, 2) === done, "выбор после done");
  assert(applyTheoryVerdict(done, false) === done, "вердикт после done");
});

test("stats: firstTry/withHelp/readOnly за всё время", () => {
  const cards = { ...ALL_DONE.cards };
  cards[IDS[0]] = record({ bad: 1 });
  cards[IDS[1]] = record({ hint: 2 });
  cards[IDS[2]] = record({ revealed: true, ok: 0, bad: 3, hint: 2 });
  const progress = { v: 1, cards, updatedAt: 1 };
  const stats = theoryStats(LECTURE_ID, progress, FIXTURE_THEORY);
  assert(stats.total === CARDS.length && stats.done === CARDS.length, JSON.stringify(stats));
  assert(stats.firstTry === 2, `firstTry=${stats.firstTry}`);
  assert(stats.withHelp === 3, `withHelp=${stats.withHelp}`);
  assert(stats.readOnly === 1, `readOnly=${stats.readOnly}`);
  assert(stats.finished === true, "finished");
  assert(isTheoryFinished(LECTURE_ID, progress, FIXTURE_THEORY) === true, "isTheoryFinished");
});

test("read-only закрывает лекцию: allDone учитывает все карточки", () => {
  const withoutReadOnly = progressWith(IDS.filter((id) => !READ_ONLY.includes(id)));
  assert(
    allTheoryCardsDone(LECTURE_ID, withoutReadOnly, FIXTURE_THEORY) === false,
    "read-only не учтены"
  );
  assert(allTheoryCardsDone(LECTURE_ID, ALL_DONE, FIXTURE_THEORY) === true, "все done");
  assert(
    allTheoryCardsDone(MISSING_LECTURE_ID, {}, FIXTURE_THEORY) === false,
    "у лекции без теории нет done"
  );
});

test("позиция карточки: 1-based в лекции и в очереди", () => {
  const session = buildTheorySession({
    lectureId: LECTURE_ID,
    progress: PARTIAL,
    theory: FIXTURE_THEORY,
  });
  assert(theoryCardPosition(session, IDS[0]) === 1, "первая");
  assert(theoryCardPosition(session, IDS[CARDS.length - 1]) === CARDS.length, "последняя");
  assert(theoryCardPosition(session, "nope") === 0, "битая");
  assert(theoryCardAt(session, 0).id === IDS[0], "cardAt");
  assert(theoryCardAt(session, 99) === null, "cardAt за границей");
});

console.log(`\nСостояние теории: пройдено ${passed}, провалено ${failed}`);
process.exit(failed > 0 ? 1 : 0);

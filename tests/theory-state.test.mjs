/* Состояние сессии теории (#126): очередь, первая незакрытая, single/due/
   replay, лестница попыток, done, финал и агрегаты за всё время. */

import { THEORY } from "../js/theory-cards.js";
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

const CARDS = THEORY[1].cards;
const IDS = CARDS.map((card) => card.id);
const READ_ONLY = CARDS.filter((card) => card.check === null).map((card) => card.id);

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

test("theoryCards/record/done: 8, 9, 7, 8, 12, 11 и 15 карточек лекций 1–7", () => {
  assert(theoryCards(0).length === 8, theoryCards(0).length);
  assert(theoryCards(1).length === 9, theoryCards(1).length);
  assert(theoryCards(2).length === 7, theoryCards(2).length);
  assert(theoryCards(3).length === 8, theoryCards(3).length);
  assert(theoryCards(4).length === 12, theoryCards(4).length);
  assert(theoryCards(5).length === 11, theoryCards(5).length);
  assert(theoryCards(6).length === 15, `у лекции 7: ${theoryCards(6).length}`);
  assert(theoryRecord(PARTIAL, IDS[0]).done === true, "record");
  assert(isTheoryCardDone(PARTIAL, IDS[0]) === true, "done");
  assert(isTheoryCardDone(PARTIAL, IDS[3]) === false, "не done");
});

test("buildTheorySession: лекции 1 и 3 стартуют с первого блока", () => {
  const first = buildTheorySession({ lectureId: 0, progress: {} });
  assert(first.queue.length === 8, first.queue.length);
  assert(first.queue[0] === "process-program", first.queue[0]);
  assert(first.index === 0 && first.finished === false, "старт лекции 1");

  const third = buildTheorySession({ lectureId: 2, progress: {} });
  assert(third.queue.length === 7, third.queue.length);
  assert(third.queue[0] === "variable-cell", third.queue[0]);
  assert(third.index === 0 && third.finished === false, "старт лекции 3");

  const fifth = buildTheorySession({ lectureId: 4, progress: {} });
  assert(fifth.queue.length === 12, fifth.queue.length);
  assert(fifth.queue[0] === "objects-class", fifth.queue[0]);
  assert(fifth.index === 0 && fifth.finished === false, "старт лекции 5");

  const sixth = buildTheorySession({ lectureId: 5, progress: {} });
  assert(sixth.queue.length === 11, sixth.queue.length);
  assert(sixth.queue[0] === "static-intro", sixth.queue[0]);
  assert(sixth.index === 0 && sixth.finished === false, "старт лекции 6");
});

test("buildTheorySession: первая незакрытая и вся лекция в очереди", () => {
  const session = buildTheorySession({ lectureId: 1, progress: PARTIAL });
  assert(session.queue.join(",") === IDS.join(","), "очередь не вся лекция");
  assert(session.index === 3, `index=${session.index}`);
  assert(session.finished === false, "рано финал");
  assert(session.cardId === IDS[3], session.cardId);
  assert(session.total === 9, session.total);
});

test("buildTheorySession: все done → финал; replay → с первой", () => {
  const finished = buildTheorySession({ lectureId: 1, progress: ALL_DONE });
  assert(finished.finished === true, "нет финала");
  assert(finished.index === 8, finished.index);
  const replay = buildTheorySession({ lectureId: 1, progress: ALL_DONE, mode: "replay" });
  assert(replay.finished === false && replay.index === 0, "replay не с первой");
  assert(replay.queue.length === 9, "replay: очередь");
});

test("buildTheorySession: cardId → одна карточка", () => {
  const session = buildTheorySession({ lectureId: 1, progress: PARTIAL, cardId: IDS[5] });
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
  assert(dueTheoryCardIds(1, progress, 1000).join(",") === `${IDS[1]},${IDS[5]}`, "due ids");
  const session = buildTheorySession({ lectureId: 1, progress, mode: "due", now: 1000 });
  assert(session.mode === "due", session.mode);
  assert(session.queue.join(",") === `${IDS[1]},${IDS[5]}`, session.queue.join(","));
});

test("теория без карточек: пустая сессия не падает", () => {
  const session = buildTheorySession({ lectureId: 7, progress: {} });
  assert(session.queue.length === 0 && session.finished === true, "пустая");
});

test("лекция 7: 15 карточек, старт с conditions-intro", () => {
  assert(theoryCards(6).length === 15, `карточек: ${theoryCards(6).length}`);
  const session = buildTheorySession({ lectureId: 6, progress: {} });
  assert(session.queue.length === 15, `очередь: ${session.queue.length}`);
  assert(session.queue[0] === "conditions-intro", `первая: ${session.queue[0]}`);
  assert(session.index === 0 && session.finished === false, "старт лекции 7");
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
  cards[IDS[4]] = record({ bad: 1 });
  cards[IDS[5]] = record({ hint: 2 });
  cards[IDS[6]] = record({ revealed: true, ok: 0, bad: 3, hint: 2 });
  const progress = { v: 1, cards, updatedAt: 1 };
  const stats = theoryStats(1, progress);
  assert(stats.total === 9 && stats.done === 9, JSON.stringify(stats));
  assert(stats.firstTry === 4, `firstTry=${stats.firstTry}`);
  assert(stats.withHelp === 3, `withHelp=${stats.withHelp}`);
  assert(stats.readOnly === 2, `readOnly=${stats.readOnly}`);
  assert(stats.finished === true, "finished");
  assert(isTheoryFinished(1, progress) === true, "isTheoryFinished");
});

test("read-only закрывает лекцию: allDone учитывает все карточки", () => {
  const withoutReadOnly = progressWith(IDS.filter((id) => !READ_ONLY.includes(id)));
  assert(allTheoryCardsDone(1, withoutReadOnly) === false, "read-only не учтены");
  assert(allTheoryCardsDone(1, ALL_DONE) === true, "все done");
  assert(allTheoryCardsDone(0, {}) === false, "у лекции без теории нет done");
});

test("позиция карточки: 1-based в лекции и в очереди", () => {
  const session = buildTheorySession({ lectureId: 1, progress: PARTIAL });
  assert(theoryCardPosition(session, IDS[0]) === 1, "первая");
  assert(theoryCardPosition(session, IDS[8]) === 9, "последняя");
  assert(theoryCardPosition(session, "nope") === 0, "битая");
  assert(theoryCardAt(session, 0).id === IDS[0], "cardAt");
  assert(theoryCardAt(session, 99) === null, "cardAt за границей");
});

console.log(`\nСостояние теории: пройдено ${passed}, провалено ${failed}`);
process.exit(failed > 0 ? 1 : 0);

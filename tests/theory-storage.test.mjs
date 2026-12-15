/* Хранилище теории (#126): ключ, санитайз, снимок, applySnapshot, merge,
   clearAll, ensureLectureRead и обратная совместимость старых снимков. */

import { THEORY } from "../js/theory-cards.js";
import {
  SCHEMA_VERSION,
  THEORY_KEY,
  loadTheory,
  saveTheory,
  mergeTheory,
  recordTheoryCard,
  loadLectureRead,
  markLectureRead,
  ensureLectureRead,
  snapshot,
  applySnapshot,
  clearAll,
} from "../js/storage.js";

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
globalThis.document = { dispatchEvent: () => {} };
globalThis.localStorage = {
  getItem: (key) => (local.has(key) ? local.get(key) : null),
  setItem: (key, value) => local.set(key, String(value)),
  removeItem: (key) => local.delete(key),
  clear: () => local.clear(),
};

const IDS = THEORY[1].cards.map((card) => card.id);
/* Лекция без теории не зависит от размера курса: берём id после последней. */
const NO_THEORY_ID = Math.max(...Object.keys(THEORY).map(Number)) + 1;
const READ_ONLY = THEORY[1].cards.filter((card) => card.check === null).map((card) => card.id);

const reset = () => {
  local.clear();
};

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

const doneAll = () => {
  IDS.forEach((id) => {
    recordTheoryCard(
      id,
      READ_ONLY.includes(id)
        ? { done: true, ok: 0, bad: 0, hint: 0, revealed: false, readOnly: true }
        : { done: true, ok: 1, bad: 0, hint: 0, revealed: false, srsOk: true },
      1000
    );
  });
};

const cardsOf = (theory) =>
  Object.keys(theory.cards)
    .sort()
    .map((id) => [id, theory.cards[id]]);

test("SCHEMA_VERSION остаётся 4; ключ теории отдельный", () => {
  assert(SCHEMA_VERSION === 4, SCHEMA_VERSION);
  assert(THEORY_KEY === "java-quiz.theory.v1", THEORY_KEY);
});

test("пустой ключ → пустая схема {v:1,cards:{},updatedAt}", () => {
  reset();
  const theory = loadTheory();
  assert(theory.v === 1, theory.v);
  assert(Object.keys(theory.cards).length === 0, "cards не пусты");
  assert(theory.updatedAt === 0, theory.updatedAt);
});

test("битый JSON и чужой v → пустая схема", () => {
  reset();
  local.set(THEORY_KEY, "{сломано");
  assert(Object.keys(loadTheory().cards).length === 0, "битый JSON");
  local.set(THEORY_KEY, JSON.stringify({ v: 2, cards: { "java-wora": record() } }));
  assert(Object.keys(loadTheory().cards).length === 0, "чужой v");
});

test("sanitize: неизвестные id, клэмпы, битый srs, пустые записи", () => {
  reset();
  local.set(
    THEORY_KEY,
    JSON.stringify({
      v: 1,
      cards: {
        "unknown-card": record(),
        "java-wora": {
          done: true,
          ok: 9999,
          bad: -3,
          hint: 99,
          revealed: 1,
          readOnly: true,
          lastAt: 5,
          srs: { step: -1, due: 0 },
        },
        "java-origin": {},
      },
      updatedAt: 7,
    })
  );
  const theory = loadTheory();
  assert(!theory.cards["unknown-card"], "неизвестная карточка осталась");
  const savedRecord = theory.cards["java-wora"];
  assert(savedRecord.ok === 1000, `ok=${savedRecord.ok}`);
  assert(savedRecord.bad === 0, `bad=${savedRecord.bad}`);
  assert(savedRecord.hint === 2, `hint=${savedRecord.hint}`);
  assert(savedRecord.revealed === true, "revealed");
  assert(!savedRecord.srs, "битый srs сохранён");
  assert(!theory.cards["java-origin"], "пустая запись сохранена");
  assert(theory.updatedAt === 7, theory.updatedAt);
});

test("save/load: валидная запись сохраняется и читается", () => {
  reset();
  const saved = saveTheory({
    v: 1,
    cards: { "java-wora": record({ srs: { step: 2, due: 1234 } }) },
    updatedAt: 10,
  });
  assert(saved === true, "saveTheory");
  const theory = loadTheory();
  assert(theory.cards["java-wora"].done === true, "done");
  assert(theory.cards["java-wora"].srs.step === 2, "srs");
  assert(theory.updatedAt === 10, theory.updatedAt);
});

test("recordTheoryCard: max/OR, srs вперёд, read-only без srs", () => {
  reset();
  recordTheoryCard("java-wora", { done: true, ok: 0, bad: 2, hint: 2, revealed: false, srsOk: false }, 1000);
  recordTheoryCard("java-wora", { done: true, ok: 1, bad: 1, hint: 1, revealed: true, srsOk: false }, 2000);
  const record = loadTheory().cards["java-wora"];
  assert(record.ok === 1, `ok=${record.ok}`);
  assert(record.bad === 2, `bad=${record.bad}`);
  assert(record.hint === 2, `hint=${record.hint}`);
  assert(record.revealed === true, "revealed");
  assert(record.doneAt === 2000, `doneAt=${record.doneAt}`);
  assert(record.srs && record.srs.due > 0, "srs не записан");

  reset();
  recordTheoryCard("jit", { done: true, ok: 0, bad: 0, hint: 0, revealed: false, readOnly: true }, 1000);
  assert(!loadTheory().cards.jit.srs, "read-only получил srs");
});

test("srs: чистый первый ответ двигает шаг, успех с помощью — завтра", () => {
  reset();
  recordTheoryCard("java-wora", { done: true, ok: 1, bad: 0, hint: 0, revealed: false, srsOk: true }, 1000);
  const clean = loadTheory().cards["java-wora"].srs;
  assert(clean.step === 1, `clean step=${clean.step}`);

  reset();
  recordTheoryCard("java-wora", { done: true, ok: 1, bad: 1, hint: 1, revealed: false, srsOk: false }, 1000);
  const helped = loadTheory().cards["java-wora"].srs;
  assert(helped.step === 0, `helped step=${helped.step}`);
});

test("snapshot содержит theory; applySnapshot без поля не стирает", () => {
  reset();
  recordTheoryCard("java-wora", { done: true, ok: 1, bad: 0, hint: 0, revealed: false }, 1000);
  const cloud = snapshot();
  assert(cloud.theory && cloud.theory.cards["java-wora"].ok === 1, "theory не в снимке");
  applySnapshot({ lectures: { "0": { readAt: 1 } }, updatedAt: 1 });
  assert(loadTheory().cards["java-wora"].done === true, "снимок без theory стёр локальное");
});

test("applySnapshot сливает theory по max/OR, а не заменяет", () => {
  reset();
  recordTheoryCard("java-wora", { done: true, ok: 1, bad: 0, hint: 0, revealed: false }, 1000);
  applySnapshot({
    theory: {
      v: 1,
      cards: { "java-wora": record({ ok: 0, bad: 2, hint: 2, revealed: true }), jit: record({ readOnly: true, ok: 0 }) },
      updatedAt: 2000,
    },
    updatedAt: 2000,
  });
  const theory = loadTheory();
  assert(theory.cards["java-wora"].ok === 1, "ok откатился");
  assert(theory.cards["java-wora"].bad === 2, "bad не слит");
  assert(theory.cards["java-wora"].revealed === true, "revealed не OR");
  assert(theory.cards.jit.readOnly === true, "новая карточка не применена");
});

test("mergeTheory: коммутативность и идемпотентность", () => {
  reset();
  const a = { v: 1, cards: { "java-wora": record({ ok: 1, bad: 0 }), jit: record({ readOnly: true, ok: 0 }) }, updatedAt: 1 };
  const b = { v: 1, cards: { "java-wora": record({ ok: 0, bad: 2, readOnly: true }), "static-typing": record() }, updatedAt: 2 };
  const ab = mergeTheory(a, b);
  const ba = mergeTheory(b, a);
  assert(JSON.stringify(cardsOf(ab)) === JSON.stringify(cardsOf(ba)), "не коммутативен");
  const aa = mergeTheory(a, a);
  assert(JSON.stringify(cardsOf(aa)) === JSON.stringify(cardsOf(a)), "не идемпотентен");
  assert(ab.cards["java-wora"].readOnly === true, "readOnly не OR");
  assert(ab.cards["java-wora"].ok === 1 && ab.cards["java-wora"].bad === 2, "max");
  assert(ab.updatedAt === 2, ab.updatedAt);
  assert(mergeTheory(undefined, undefined) === undefined, "обе стороны пусты");
});

test("mergeTheory: srs — лидер по step, при равенстве поздний due", () => {
  reset();
  const a = { v: 1, cards: { "java-wora": record({ srs: { step: 2, due: 100 } }) }, updatedAt: 1 };
  const b = { v: 1, cards: { "java-wora": record({ srs: { step: 3, due: 50 } }) }, updatedAt: 1 };
  assert(mergeTheory(a, b).cards["java-wora"].srs.step === 3, "step");
  const c = { v: 1, cards: { "java-wora": record({ srs: { step: 2, due: 300 } }) }, updatedAt: 1 };
  assert(mergeTheory(a, c).cards["java-wora"].srs.due === 300, "due");
  const invalid = { v: 1, cards: { "java-wora": record({ srs: { step: -1, due: 0 } }) }, updatedAt: 1 };
  assert(mergeTheory(a, invalid).cards["java-wora"].srs.step === 2, "валидный не выжил");
});

test("clearAll удаляет ключ теории", () => {
  reset();
  recordTheoryCard("java-wora", { done: true, ok: 1, bad: 0, hint: 0, revealed: false }, 1000);
  assert(local.has(THEORY_KEY), "ключа нет до сброса");
  clearAll();
  assert(!local.has(THEORY_KEY), "clearAll не удалил ключ");
  assert(Object.keys(loadTheory().cards).length === 0, "теория не пуста");
});

test("ensureLectureRead: read только когда все карточки done", () => {
  reset();
  assert(markLectureRead(NO_THEORY_ID) === true, "markLectureRead лекции без теории сломан");
  assert(markLectureRead(1) === false, "markLectureRead не заблокирован теорией");
  assert(!loadLectureRead()["1"], "read поставлен раньше времени");
  doneAll();
  assert(!loadLectureRead()["1"], "read поставлен до ensure");
  assert(ensureLectureRead(1) === true, "ensure не поставил read");
  assert(loadLectureRead()["1"].readAt > 0, "readAt");
  assert(ensureLectureRead(1) === false, "ensure не идемпотентен");

  reset();
  recordTheoryCard("java-wora", { done: true, ok: 1, bad: 0, hint: 0, revealed: false }, 1000);
  assert(ensureLectureRead(1) === false, "ensure на неполной лекции");
  assert(ensureLectureRead(NO_THEORY_ID) === false, "ensure у лекции без теории");
});

test("старый read не сбрасывается и не мешает теории", () => {
  reset();
  local.set("java-quiz.lectures.v1", JSON.stringify({ "1": { readAt: 123 } }));
  assert(loadLectureRead()["1"].readAt === 123, "старый read");
  assert(ensureLectureRead(1) === false, "ensure перезаписал старый read");
  assert(loadLectureRead()["1"].readAt === 123, "read изменился");
});

test("размер: 9 записей теории укладываются в 8 КБ", () => {
  reset();
  doneAll();
  const bytes = new TextEncoder().encode(JSON.stringify(loadTheory())).length;
  assert(bytes <= 8 * 1024, `теория ${bytes} Б`);
  console.log(`      размер теории: ${bytes} Б`);
});

console.log(`\nХранилище теории: пройдено ${passed}, провалено ${failed}`);
process.exit(failed > 0 ? 1 : 0);

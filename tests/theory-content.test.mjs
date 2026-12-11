/* Контент теории (#126): 55 стабильных id, ссылки карточек на блоки,
   форма check, read-only и распределение механик лекций 1–2. */

import { LECTURES } from "../js/lectures.js";
import { THEORY, allTheoryCardIds } from "../js/theory-cards.js";
import { MECHANICS, hasEmoji } from "../js/theory-mechanics.js";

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

const ALL_CARDS = Object.values(THEORY).flatMap((deck) => deck.cards || []);
const BLOCKS = LECTURES.flatMap((lecture) =>
  (lecture.summary || []).map((block) => ({ lecture: lecture.id, block }))
);
const ID_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

test("55 блоков summary имеют уникальные стабильные id", () => {
  assert(BLOCKS.length === 55, `блоков ${BLOCKS.length}`);
  const ids = BLOCKS.map((entry) => entry.block.id);
  ids.forEach((id) => assert(typeof id === "string" && ID_RE.test(id), `битый id: ${id}`));
  assert(new Set(ids).size === ids.length, "id блоков не уникальны");
});

test("id карточек уникальны и в v1 совпадают с block", () => {
  const ids = ALL_CARDS.map((card) => card.id);
  ids.forEach((id) => assert(ID_RE.test(id), `битый id карточки: ${id}`));
  assert(new Set(ids).size === ids.length, "id карточек не уникальны");
  ALL_CARDS.forEach((card) => assert(card.id === card.block, `${card.id}: id ≠ block`));
  assert(new Set(allTheoryCardIds()).size === allTheoryCardIds().length, "allTheoryCardIds");
});

test("каждая карточка ссылается на блок своей лекции", () => {
  Object.entries(THEORY).forEach(([rawLectureId, deck]) => {
    const lecture = LECTURES.find((item) => Number(item.id) === Number(rawLectureId));
    assert(lecture, `лекция ${rawLectureId} не найдена`);
    deck.cards.forEach((card) => {
      const block = lecture.summary.find((item) => item.id === card.block);
      assert(block, `${rawLectureId}/${card.id}: block «${card.block}» не найден`);
    });
  });
});

test("check: валидная форма или check:null с role/reason", () => {
  ALL_CARDS.forEach((card) => {
    if (card.check === null) {
      assert(["reference", "intro"].includes(card.role), `${card.id}: role=${card.role}`);
      assert(
        typeof card.reason === "string" && card.reason.trim().length >= 10,
        `${card.id}: reason короче 10`
      );
      return;
    }
    assert(card.check && typeof card.check === "object", `${card.id}: check не объект`);
    const mechanic = MECHANICS[card.check.type];
    assert(mechanic, `${card.id}: неизвестный тип ${card.check.type}`);
    const errors = mechanic.validate(card.check);
    assert(errors.length === 0, `${card.id}: ${errors.join("; ")}`);
  });
});

test("read-only: не больше 2 на лекцию", () => {
  Object.entries(THEORY).forEach(([lectureId, deck]) => {
    const count = deck.cards.filter((card) => card.check === null).length;
    assert(count <= 2, `лекция ${lectureId}: read-only ${count}`);
  });
  const total = ALL_CARDS.filter((card) => card.check === null).length;
  assert(total <= 2 * Object.keys(THEORY).length, `read-only всего ${total}`);
});

test("эмодзи нет в prompt/options/explain/hints (✓/✕ разрешены)", () => {
  const texts = [];
  ALL_CARDS.forEach((card) => {
    if (!card.check) return;
    texts.push(card.check.prompt, card.check.explain, ...(card.check.hints || []));
    (card.check.options || []).forEach((option) => texts.push(option));
  });
  texts.forEach((text) => assert(!hasEmoji(text), `эмодзи в «${String(text).slice(0, 40)}»`));
  assert(hasEmoji("🚀"), "эмодзи не ловится");
  assert(!hasEmoji("✓") && !hasEmoji("✕"), "✓/✕ не должны считаться эмодзи");
});

const typeCounts = (cards) => {
  const types = {};
  cards.forEach((card) => {
    const type = card.check ? card.check.type : "read-only";
    types[type] = (types[type] || 0) + 1;
  });
  return types;
};

const printTypes = (label, cards, types) =>
  console.log(
    `      ${label}: всего ${cards.length}, choice ${types.choice || 0}, gap ${types.gap || 0}, ` +
      `output ${types.output || 0}, bug ${types.bug || 0}, read-only ${types["read-only"] || 0}`
  );

test("распределение лекций 1–2: choice + код + 2 read-only", () => {
  const l0 = THEORY[0].cards;
  const l0Types = typeCounts(l0);
  printTypes("лекция 1 (id 0)", l0, l0Types);
  assert(l0.length === 8, `карточек лекции 1: ${l0.length}`);
  assert(l0Types.choice === 5, `choice: ${l0Types.choice}`);
  assert((l0Types.gap || 0) === 0, `gap: ${l0Types.gap || 0}`);
  assert((l0Types.output || 0) === 0, `output: ${l0Types.output || 0}`);
  assert(l0Types.bug === 1, `bug: ${l0Types.bug}`);
  assert(l0Types["read-only"] === 2, `read-only: ${l0Types["read-only"]}`);

  const l1 = THEORY[1].cards;
  const l1Types = typeCounts(l1);
  printTypes("лекция 2 (id 1)", l1, l1Types);
  assert(l1.length === 9, `карточек лекции 2: ${l1.length}`);
  assert(l1Types.choice === 5, `choice: ${l1Types.choice}`);
  assert(l1Types.gap === 1, `gap: ${l1Types.gap}`);
  assert(l1Types.output === 1, `output: ${l1Types.output}`);
  assert((l1Types.bug || 0) === 0, `bug: ${l1Types.bug || 0}`);
  assert(l1Types["read-only"] === 2, `read-only: ${l1Types["read-only"]}`);

  const blockIds = (lectureId) =>
    LECTURES.find((lecture) => Number(lecture.id) === Number(lectureId)).summary.map((block) => block.id);
  [0, 1].forEach((lectureId) => {
    const deckBlocks = THEORY[lectureId].cards.map((card) => card.block);
    assert(new Set(deckBlocks).size === deckBlocks.length, `лекция ${lectureId}: блок повторён`);
    assert(deckBlocks.length === blockIds(lectureId).length, `лекция ${lectureId}: не все блоки покрыты`);
    blockIds(lectureId).forEach((block) => assert(deckBlocks.includes(block), `лекция ${lectureId}: нет ${block}`));
  });
});

test("кодовые проверки: gap, output и bug валидны", () => {
  const gaps = ALL_CARDS.filter((card) => card.check && card.check.type === "gap");
  assert(gaps.length === 1, `gap: ${gaps.length}`);
  assert((gaps[0].check.code.match(/\{\{\}\}/g) || []).length === 1, "gap: не один {{}}");

  const outputs = ALL_CARDS.filter((card) => card.check && card.check.type === "output");
  assert(outputs.length === 1, `output: ${outputs.length}`);
  assert(outputs[0].check.answer === 0, `${outputs[0].id}: answer=${outputs[0].check.answer}`);
  assert(outputs[0].check.options[0] === "55", "output: ожидался 55");

  const bugs = ALL_CARDS.filter((card) => card.check && card.check.type === "bug");
  assert(bugs.length === 1, `bug: ${bugs.length}`);
  assert(bugs[0].id === "syntax", bugs[0].id);
  assert(bugs[0].check.answer === 3, `bug answer=${bugs[0].check.answer}`);
  assert(bugs[0].check.code.split("\n").length === 5, "bug: ожидалось 5 строк");
  assert(
    !bugs[0].check.code.split("\n")[2].trim().endsWith(";"),
    "bug: в строке 3 не должно быть ;"
  );
});

test("у каждой проверки ровно 2 подсказки и explain ≥20", () => {
  ALL_CARDS.forEach((card) => {
    if (!card.check) return;
    assert(Array.isArray(card.check.hints) && card.check.hints.length === 2, `${card.id}: hints`);
    assert(card.check.explain.trim().length >= 20, `${card.id}: explain`);
    assert(card.check.explain.length <= 220, `${card.id}: explain > 220`);
    assert(card.check.hints[0].length <= 100, `${card.id}: hint1 > 100`);
    assert(card.check.hints[1].length <= 140, `${card.id}: hint2 > 140`);
    assert(card.check.prompt.trim().length <= 180, `${card.id}: prompt > 180`);
    if (card.check.type === "bug") {
      assert(
        /строк[аеу]?\s*\d+/i.test(card.check.explain),
        `${card.id}: bug explain без «строка N»`
      );
    }
  });
});

console.log(`\nКонтент теории: пройдено ${passed}, провалено ${failed}`);
process.exit(failed > 0 ? 1 : 0);

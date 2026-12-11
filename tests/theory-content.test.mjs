/* Контент теории (#126): 55 стабильных id, ссылки карточек на блоки,
   форма check, read-only и распределение механик лекции 1. */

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
  let readOnly = 0;
  ALL_CARDS.forEach((card) => {
    if (card.check === null) {
      readOnly += 1;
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
  assert(readOnly === 2, `read-only на лекции 1: ${readOnly}`);
});

test("read-only: не больше 2 на лекцию и 3 на весь контент", () => {
  Object.entries(THEORY).forEach(([lectureId, deck]) => {
    const count = deck.cards.filter((card) => card.check === null).length;
    assert(count <= 2, `лекция ${lectureId}: read-only ${count}`);
  });
  const total = ALL_CARDS.filter((card) => card.check === null).length;
  assert(total <= 3, `read-only всего ${total}`);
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

test("распределение лекции 1: 5 choice + gap + output + 2 read-only", () => {
  const cards = THEORY[1].cards;
  const types = {};
  cards.forEach((card) => {
    const type = card.check ? card.check.type : "read-only";
    types[type] = (types[type] || 0) + 1;
  });
  console.log(
    `      факт: всего ${cards.length}, choice ${types.choice || 0}, gap ${types.gap || 0}, ` +
      `output ${types.output || 0}, bug ${types.bug || 0}, read-only ${types["read-only"] || 0}`
  );
  assert(cards.length === 9, `карточек лекции 1: ${cards.length}`);
  assert(types.choice === 5, `choice: ${types.choice}`);
  assert(types.gap === 1, `gap: ${types.gap}`);
  assert(types.output === 1, `output: ${types.output}`);
  assert((types.bug || 0) === 0, `bug: ${types.bug || 0}`);
  assert(types["read-only"] === 2, `read-only: ${types["read-only"]}`);
});

test("кодовые проверки: gap с одним {{}}, output с ответом 0", () => {
  const gap = ALL_CARDS.find((card) => card.check && card.check.type === "gap");
  const output = ALL_CARDS.find((card) => card.check && card.check.type === "output");
  assert(gap, "нет gap");
  assert((gap.check.code.match(/\{\{\}\}/g) || []).length === 1, "gap: не один {{}}");
  assert(output, "нет output");
  assert(output.check.answer === 0, `output answer=${output.check.answer}`);
  assert(output.check.options[output.check.answer] === "55", "output: ожидался 55");
});

test("у каждой проверки ровно 2 подсказки и explain ≥20", () => {
  ALL_CARDS.forEach((card) => {
    if (!card.check) return;
    assert(Array.isArray(card.check.hints) && card.check.hints.length === 2, `${card.id}: hints`);
    assert(card.check.explain.trim().length >= 20, `${card.id}: explain`);
    assert(card.check.prompt.trim().length <= 180, `${card.id}: prompt > 180`);
  });
});

console.log(`\nКонтент теории: пройдено ${passed}, провалено ${failed}`);
process.exit(failed > 0 ? 1 : 0);

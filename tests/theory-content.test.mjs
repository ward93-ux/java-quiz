/* Контент теории (#126): 70 стабильных id, ссылки карточек на блоки,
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

test("70 блоков summary имеют уникальные стабильные id", () => {
  assert(BLOCKS.length === 70, `блоков ${BLOCKS.length}`);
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

test("распределение лекций 1–7: индивидуальный состав", () => {
  const plans = [
    { id: 0, total: 8, choice: 5, gap: 0, output: 0, bug: 1, readOnly: 2 },
    { id: 1, total: 9, choice: 5, gap: 1, output: 1, bug: 0, readOnly: 2 },
    { id: 2, total: 7, choice: 4, gap: 1, output: 0, bug: 1, readOnly: 1 },
    { id: 3, total: 8, choice: 3, gap: 1, output: 1, bug: 2, readOnly: 1 },
    { id: 4, total: 12, choice: 2, gap: 5, output: 1, bug: 2, readOnly: 2 },
    { id: 5, total: 11, choice: 1, gap: 1, output: 3, bug: 4, readOnly: 2 },
    { id: 6, total: 15, choice: 3, gap: 2, output: 8, bug: 2, readOnly: 0 },
  ];
  plans.forEach((plan) => {
    const cards = THEORY[plan.id].cards;
    const types = typeCounts(cards);
    printTypes(`лекция ${plan.id + 1} (id ${plan.id})`, cards, types);
    assert(cards.length === plan.total, `лекция ${plan.id}: карточек ${cards.length}`);
    assert(types.choice === plan.choice, `лекция ${plan.id}: choice ${types.choice}`);
    assert((types.gap || 0) === plan.gap, `лекция ${plan.id}: gap ${types.gap || 0}`);
    assert((types.output || 0) === plan.output, `лекция ${plan.id}: output ${types.output || 0}`);
    assert((types.bug || 0) === plan.bug, `лекция ${plan.id}: bug ${types.bug || 0}`);
    assert((types["read-only"] || 0) === plan.readOnly, `лекция ${plan.id}: read-only ${types["read-only"] || 0}`);
  });

  const blockIds = (lectureId) =>
    LECTURES.find((lecture) => Number(lecture.id) === Number(lectureId)).summary.map((block) => block.id);
  plans.forEach((plan) => {
    const deckBlocks = THEORY[plan.id].cards.map((card) => card.block);
    assert(new Set(deckBlocks).size === deckBlocks.length, `лекция ${plan.id}: блок повторён`);
    assert(deckBlocks.length === blockIds(plan.id).length, `лекция ${plan.id}: не все блоки покрыты`);
    blockIds(plan.id).forEach((block) =>
      assert(deckBlocks.includes(block), `лекция ${plan.id}: нет ${block}`)
    );
  });
});

const significantLines = (code) =>
  code.split("\n").filter((line) => line.trim() && !/^[\s{}]*$/.test(line)).length;

test("кодовые проверки: gap, output и bug валидны", () => {
  const codeCards = ALL_CARDS.filter(
    (card) => card.check && ["gap", "output", "bug"].includes(card.check.type)
  );
  codeCards.forEach((card) => {
    const lines = significantLines(card.check.code);
    assert(lines >= 2 && lines <= 5, `${card.id}: значимых строк ${lines}`);
  });

  const gaps = codeCards.filter((card) => card.check.type === "gap");
  assert(gaps.length === 11, `gap: ${gaps.length}`);
  gaps.forEach((card) => {
    assert((card.check.code.match(/\{\{\}\}/g) || []).length === 1, `${card.id}: не один {{}}`);
  });

  const outputs = codeCards.filter((card) => card.check.type === "output");
  assert(outputs.length === 14, `output: ${outputs.length}`);
  outputs.forEach((card) => assert(card.check.answer === 0, `${card.id}: answer=${card.check.answer}`));
  const outputAnswers = Object.fromEntries(outputs.map((card) => [card.id, card.check.options[0]]));
  assert(outputAnswers["strong-typing"] === "55", "lecture 2 output: 55");
  assert(outputAnswers.methods === "8", "lecture 4 output: 8");
  assert(outputAnswers["objects-overload"] === "B", "lecture 5 overload: B");
  assert(outputAnswers["static-counter"] === "2", "lecture 6 counter: 2");
  assert(outputAnswers["static-method"] === "10", "lecture 6 method: 10");
  assert(outputAnswers["static-block"] === "3", "lecture 6 block: 3");
  assert(outputAnswers["if-else"] === "Несовершеннолетний", "lecture 7 if-else");
  assert(outputAnswers["else-if"] === "Хорошо", "lecture 7 else-if");
  assert(outputAnswers["nested-if"] === "Число положительное и чётное.", "lecture 7 nested-if");
  assert(outputAnswers["conditions-logic"] === "true", "lecture 7 conditions-logic");
  assert(outputAnswers["ternary"] === "Совершеннолетний", "lecture 7 ternary");
  assert(outputAnswers["switch-break"] === "Вторник Среда", "lecture 7 switch-break");
  assert(outputAnswers["do-while"] === "0 1 2", "lecture 7 do-while");
  assert(outputAnswers["nested-loops"] === "2 3 3 4", "lecture 7 nested-loops");

  const bugs = codeCards.filter((card) => card.check.type === "bug");
  assert(bugs.length === 12, `bug: ${bugs.length}`);
  const bugAnswers = Object.fromEntries(bugs.map((card) => [card.id, card.check.answer]));
  assert(bugAnswers.syntax === 3, `syntax answer=${bugAnswers.syntax}`);
  assert(bugAnswers["declaration-init"] === 4, `declaration-init answer=${bugAnswers["declaration-init"]}`);
  assert(bugAnswers.scope === 6, `scope answer=${bugAnswers.scope}`);
  assert(bugAnswers["method-calls"] === 4, `method-calls answer=${bugAnswers["method-calls"]}`);
  assert(bugAnswers["objects-default-constructor"] === 4, "objects-default-constructor: 4");
  assert(bugAnswers["objects-setters"] === 4, "objects-setters: 4");
  assert(bugAnswers["static-field"] === 4, "static-field: 4");
  assert(bugAnswers["final-variable"] === 4, "final-variable: 4");
  assert(bugAnswers["final-method"] === 5, "final-method: 5");
  assert(bugAnswers["access-modifiers"] === 4, "access-modifiers: 4");
  assert(bugAnswers["break-continue"] === 4, "break-continue: 4");
  assert(bugAnswers["block-scope"] === 4, "block-scope: 4");

  bugs
    .filter((card) =>
      ["objects-default-constructor", "objects-setters", "static-field", "final-variable", "final-method", "access-modifiers"].includes(card.id)
    )
    .forEach((card) =>
      assert(card.check.code.split("\n").length === 5, `${card.id}: bug не 5 строк`)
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

test("лекция 7: 15 карточек, ответы кодовых проверок", () => {
  const deck = THEORY[6];
  assert(deck && deck.cards.length === 15, `карточек: ${deck && deck.cards.length}`);
  const slideBlocks = LECTURES.find((lecture) => lecture.id === 6).summary.map((block) => block.id);
  assert(deck.cards.map((card) => card.id).join(",") === slideBlocks.join(","), "id карточек не совпали с блоками");
  const types = typeCounts(deck.cards);
  assert(types.choice === 3, `choice ${types.choice}`);
  assert((types.gap || 0) === 2, `gap ${types.gap || 0}`);
  assert((types.output || 0) === 8, `output ${types.output || 0}`);
  assert((types.bug || 0) === 2, `bug ${types.bug || 0}`);
  assert((types["read-only"] || 0) === 0, `read-only ${types["read-only"] || 0}`);
  deck.cards
    .filter((card) => ["output", "gap"].includes(card.check.type))
    .forEach((card) => assert(card.check.answer === 0, `${card.id}: answer=${card.check.answer}`));
  const byId = Object.fromEntries(deck.cards.map((card) => [card.id, card]));
  assert(byId["break-continue"].check.answer === 4, "break-continue: не 4");
  assert(byId["block-scope"].check.answer === 4, "block-scope: не 4");
  deck.cards.forEach((card) => {
    const check = card.check;
    const texts = [check.prompt, check.explain, ...(check.hints || []), ...(check.options || [])];
    texts.forEach((text) => assert(!String(text).includes("\n"), `${card.id}: перенос строки`));
    assert(Array.isArray(check.hints) && check.hints.length === 2, `${card.id}: hints`);
  });
});

console.log(`\nКонтент теории: пройдено ${passed}, провалено ${failed}`);
process.exit(failed > 0 ? 1 : 0);

/* Контент теории (#126): то, чего нет в validateCourse, и семантические
   Java-факты кодовых карточек. Форма, ссылки, уникальность, покрытие
   блок↔карточка и лимит read-only уже проверяет validateCourse. */

import { THEORY } from "../js/theory-cards.js";
import { hasEmoji } from "../js/theory-mechanics.js";
import {
  BUG_ANSWERS,
  BUG_SNIPPET_LINES,
  OUTPUT_ANSWERS,
} from "./fixtures/java-facts.mjs";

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
const BY_ID = new Map(ALL_CARDS.map((card) => [card.id, card]));
const codeCards = (type) => ALL_CARDS.filter((card) => card.check && card.check.type === type);
const answerText = (card) => String(card.check.options[card.check.answer]);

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

test("тексты проверок и кода не содержат переносов строк", () => {
  codeCards("choice").concat(codeCards("output"), codeCards("gap"), codeCards("bug")).forEach((card) => {
    const check = card.check;
    const texts = [check.prompt, check.explain, ...(check.hints || []), ...(check.options || [])];
    texts.forEach((text) => {
      assert(!String(text ?? "").includes("\n"), `${card.id}: перенос строки`);
    });
  });
});

test("Java-факты output-карточек: верный вариант совпадает с ожиданием", () => {
  Object.entries(OUTPUT_ANSWERS).forEach(([id, expected]) => {
    const card = BY_ID.get(id);
    assert(card, `нет карточки ${id}`);
    assert(card.check && card.check.type === "output", `${id}: не output`);
    assert(answerText(card) === expected, `${id}: ${answerText(card)} ≠ ${expected}`);
  });
  codeCards("output").forEach((card) => {
    assert(
      Object.prototype.hasOwnProperty.call(OUTPUT_ANSWERS, card.id),
      `${card.id}: output-карточка без семантического ожидания`
    );
  });
});

test("Java-факты bug-карточек: номер строки и длина сниппета", () => {
  Object.entries(BUG_ANSWERS).forEach(([id, expected]) => {
    const card = BY_ID.get(id);
    assert(card, `нет карточки ${id}`);
    assert(card.check && card.check.type === "bug", `${id}: не bug`);
    assert(card.check.answer === expected, `${id}: answer=${card.check.answer} ≠ ${expected}`);
    assert(
      /строк[аеу]?\s*\d+/i.test(card.check.explain),
      `${id}: bug explain без «строка N»`
    );
  });
  codeCards("bug").forEach((card) => {
    assert(
      Object.prototype.hasOwnProperty.call(BUG_ANSWERS, card.id),
      `${card.id}: bug-карточка без семантического ожидания`
    );
  });
  Object.entries(BUG_SNIPPET_LINES).forEach(([id, lines]) => {
    const card = BY_ID.get(id);
    assert(card, `нет карточки ${id}`);
    assert(
      card.check.code.split("\n").length === lines,
      `${id}: bug не ${lines} строк`
    );
  });
});

console.log(`\nКонтент теории: пройдено ${passed}, провалено ${failed}`);
process.exit(failed > 0 ? 1 : 0);

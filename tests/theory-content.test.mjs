/* Контент теории (#126): то, чего нет в validateCourse, и покрытие кодовых
   карточек/вопросов исполняемой проверкой JDK (#138). Сами Java-факты
   проверяет tools/verify-code-content.mjs; форма, ссылки, уникальность,
   покрытие блок↔карточка и лимит read-only — validateCourse. */

import { THEORY } from "../js/theory-cards.js";
import { TOPICS } from "../js/data.js";
import { hasEmoji } from "../js/theory-mechanics.js";
import { BUG_SNIPPET_LINES } from "./fixtures/java-facts.mjs";
import { collectCodeChecks } from "../tools/verify-code-content.mjs";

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

test("кодовые карточки и вопросы покрыты исполняемой проверкой JDK (#138)", () => {
  const { items } = collectCodeChecks({ theory: THEORY, topics: TOPICS });
  const cardItems = items.filter((item) => item.kind.startsWith("card-"));
  const questionItems = items.filter((item) => item.kind.startsWith("question-"));
  const expectedCards = [
    ...codeCards("output"),
    ...codeCards("gap"),
    ...codeCards("bug"),
  ];
  assert(
    cardItems.length === expectedCards.length,
    `верификатор видит ${cardItems.length} кодовых карточек из ${expectedCards.length}`
  );
  expectedCards.forEach((card) => {
    assert(
      cardItems.some((item) => item.id === `card:${card.id}`),
      `${card.id}: карточка потеряна верификатором`
    );
  });
  const codeQuestions = TOPICS.flatMap((topic) =>
    topic.questions.filter((question) => typeof question.code === "string" && question.code.trim())
  );
  assert(
    questionItems.length === codeQuestions.length,
    `верификатор видит ${questionItems.length} кодовых вопросов из ${codeQuestions.length}`
  );
  assert(
    new Set(items.map((item) => item.id)).size === items.length,
    "id проверок верификатора повторяются"
  );
});

test("bug-карточки: длина показательного сниппета", () => {
  Object.entries(BUG_SNIPPET_LINES).forEach(([id, lines]) => {
    const card = BY_ID.get(id);
    assert(card, `нет карточки ${id}`);
    assert(card.check && card.check.type === "bug", `${id}: не bug`);
    assert(
      card.check.code.split("\n").length === lines,
      `${id}: bug не ${lines} строк`
    );
  });
});

console.log(`\nКонтент теории: пройдено ${passed}, провалено ${failed}`);
process.exit(failed > 0 ? 1 : 0);

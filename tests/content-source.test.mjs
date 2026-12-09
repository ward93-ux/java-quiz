/* Канонический источник 59 ситуаций и точное совпадение с runtime.
   Запуск: node tests/content-source.test.mjs */

import { existsSync, readFileSync } from "node:fs";
import { EXPLANATION_PHRASE_SITUATIONS } from "../js/explanation-phrase-content.js";

let passed = 0;
let failed = 0;

/* Исходник 59 ситуаций — рабочий материал, в git не хранится.
   Есть локально — сверяем; нет (CI, новый клон) — пропускаем. */
const SOURCE = new URL("../content-source/phrase-situations.json", import.meta.url);
if (!existsSync(SOURCE)) {
  console.log("content-source: пропуск — исходник только локально, вне git.");
  process.exit(0);
}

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

const source = JSON.parse(
  readFileSync(SOURCE, "utf8")
);
const canonical = source.situations || [];
const runtime = EXPLANATION_PHRASE_SITUATIONS;

test("канонический источник: 59 ситуаций", () => {
  assert(canonical.length === 59, `в источнике ${canonical.length}`);
  assert(runtime.length === 59, `в runtime ${runtime.length}`);
});

test("канонический источник: id и группы уникальны", () => {
  const phrases = new Set();
  const situations = new Set();
  for (const item of canonical) {
    assert(item.phraseId && item.groupId && item.situation, "неполная запись");
    assert(!phrases.has(item.phraseId), `дубль phraseId ${item.phraseId}`);
    assert(!situations.has(item.situation), `дубль ситуации ${item.phraseId}`);
    phrases.add(item.phraseId);
    situations.add(item.situation);
  }
});

test("канонический источник: runtime совпадает по всем 59", () => {
  const byPhrase = new Map(runtime.map((item) => [item.phraseId, item]));
  for (const item of canonical) {
    const copy = byPhrase.get(item.phraseId);
    assert(copy, `в runtime нет ${item.phraseId}`);
    assert(copy.groupId === item.groupId, `${item.phraseId}: группа`);
    assert(copy.situation === item.situation, `${item.phraseId}: ситуация`);
  }
});

test("канонический источник: runtime не содержит лишних ситуаций", () => {
  const ids = new Set(canonical.map((item) => item.phraseId));
  for (const item of runtime) {
    assert(ids.has(item.phraseId), `лишняя ситуация ${item.phraseId}`);
  }
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

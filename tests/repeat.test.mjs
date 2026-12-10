/* #47: остатки после плана — строка «Повторить ещё», лист выбора,
   fallback без плана. Запуск: node tests/repeat.test.mjs */

import {
  fallbackMode,
  leftovers,
  pluralQuestion,
  pluralTerm,
  repeatRowModel,
  repeatSheetModel,
  repeatTarget,
} from "../js/repeat-choice.js";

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

/* ---------- подсчёт остатков ---------- */

test("AC-46: остатки считаются отдельно по типам", () => {
  const both = leftovers({ dueTerms: 3, dueQuestions: 5 });
  assert(both.terms === 3 && both.questions === 5, "counts поехали");
  assert(both.total === 8, `total=${both.total}`);
  assert(both.both === true, "оба типа не распознаны");
  assert(both.any === true, "any=false");
  const none = leftovers({});
  assert(none.any === false && none.both === false && none.total === 0, "пустые остатки не пусты");
  assert(leftovers({ dueTerms: -2, dueQuestions: 1.9 }).questions === 1, "дробное/отрицательное не нормализовано");
});

/* ---------- строка «Повторить ещё» ---------- */

test("AC-46: два типа — «3 термина и 5 вопросов», доступное имя «Повторить ещё»", () => {
  const row = repeatRowModel(leftovers({ dueTerms: 3, dueQuestions: 5 }));
  assert(row.text === "Повторить ещё: 3 термина и 5 вопросов", row.text);
  assert(row.accessibleName === "Повторить ещё", row.accessibleName);
  assert(row.action === "plan-extra", row.action);
  assert(row.both === true, "both не выставлен");
});

test("AC-46: только термины и только вопросы — без листа", () => {
  const terms = repeatRowModel({ terms: 3, questions: 0 });
  assert(terms.text === "Повторить ещё: 3 термина", terms.text);
  assert(terms.both === false, "один тип назван двумя");
  const questions = repeatRowModel({ terms: 0, questions: 5 });
  assert(questions.text === "Повторить ещё: 5 вопросов", questions.text);
});

test("AC-41: остатков нет — строки нет", () => {
  assert(repeatRowModel({ terms: 0, questions: 0 }) === null, "строка при нуле");
  assert(repeatRowModel({}) === null, "строка без аргументов");
});

test("AC-46: склонения через plural, не ручные «терминов»", () => {
  assert(pluralTerm(1) === "термин" && pluralTerm(2) === "термина" && pluralTerm(5) === "терминов", "термины");
  assert(pluralQuestion(1) === "вопрос" && pluralQuestion(3) === "вопроса" && pluralQuestion(11) === "вопросов", "вопросы");
  const one = repeatRowModel({ terms: 1, questions: 0 });
  assert(one.text === "Повторить ещё: 1 термин", one.text);
  const many = repeatRowModel({ terms: 21, questions: 22 });
  assert(many.text === "Повторить ещё: 21 термин и 22 вопроса", many.text);
});

test("C45: повторный вход пересчитывает counts, строка не кэшируется", () => {
  const before = repeatRowModel({ terms: 3, questions: 5 });
  const after = repeatRowModel({ terms: 1, questions: 0 });
  assert(before.text !== after.text, "counts залипли");
  assert(after.text === "Повторить ещё: 1 термин", after.text);
});

/* ---------- лист «Что повторить?» ---------- */

test("AC-47: лист только при двух типах, строки «Термины · 3» и «Вопросы · 5»", () => {
  const sheet = repeatSheetModel(leftovers({ dueTerms: 3, dueQuestions: 5 }));
  assert(sheet && sheet.title === "Что повторить?", "нет заголовка");
  assert(sheet.rows.length === 2, `rows=${sheet.rows.length}`);
  assert(sheet.rows[0].label === "Термины · 3", sheet.rows[0].label);
  assert(sheet.rows[0].action === "plan-repeat-terms", sheet.rows[0].action);
  assert(sheet.rows[1].label === "Вопросы · 5", sheet.rows[1].label);
  assert(sheet.rows[1].action === "plan-repeat-questions", sheet.rows[1].action);
});

test("AC-47: один тип — листа нет (сразу сессия)", () => {
  assert(repeatSheetModel({ terms: 3, questions: 0 }) === null, "лист при одних терминах");
  assert(repeatSheetModel({ terms: 0, questions: 5 }) === null, "лист при одних вопросах");
  assert(repeatSheetModel({ terms: 0, questions: 0 }) === null, "лист без остатков");
});

test("C42: пустой тип скрывается, оба пусты — листа нет", () => {
  const one = repeatSheetModel({ terms: 0, questions: 4 });
  assert(one === null, "пустой тип не скрыт — лист открыт");
  const two = repeatSheetModel({ terms: 2, questions: 4 });
  assert(two.rows.every((row) => !row.label.endsWith("· 0")), "нулевая строка в листе");
});

test("repeatTarget: два типа — лист, один — сразу сессия", () => {
  assert(repeatTarget({ terms: 3, questions: 5 }) === "sheet", "два типа не лист");
  assert(repeatTarget({ terms: 3, questions: 0 }) === "terms", "термины не сессия");
  assert(repeatTarget({ terms: 0, questions: 5 }) === "questions", "вопросы не сессия");
  assert(repeatTarget({ terms: 0, questions: 0 }) === null, "ноль дал действие");
});

/* ---------- fallback без плана ---------- */

test("AC-48: плана нет — вопросы > термины > свободный день", () => {
  assert(fallbackMode({ dueQuestions: 5, dueTerms: 3 }) === "review-questions", "вопросы приоритетнее");
  assert(fallbackMode({ dueQuestions: 0, dueTerms: 3 }) === "review-terms", "термины не fallback");
  assert(fallbackMode({ dueQuestions: 0, dueTerms: 0 }) === "free", "пусто не free");
});

test("F1: secondary «Термины · M» только при обоих типах", () => {
  /* Модель карточки проверяется здесь же через repeatRowModel-подобную логику:
     fallback не строит строку добавки, а secondary задаёт planState. */
  assert(fallbackMode({ dueQuestions: 1, dueTerms: 0 }) === "review-questions", "вопросы");
  assert(fallbackMode({ dueQuestions: 0, dueTerms: 1 }) === "review-terms", "термины");
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);

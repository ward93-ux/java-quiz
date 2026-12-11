/* Остатки после плана (#47): строка «Повторить ещё», лист «Что повторить?»
   и fallback-режимы без плана. Чистый модуль: только числа на входе. */

import { plural } from "./util.js?v=0.264";

export const pluralTerm = (n) => plural(n, "термин", "термина", "терминов");
export const pluralQuestion = (n) => plural(n, "вопрос", "вопроса", "вопросов");

const count = (value) => Math.max(0, Math.trunc(Number(value) || 0));

/* Counts берутся на момент рендера/открытия листа, без вычитания пунктов
   плана: просроченное после плана снова важно (§4.3.1). */
export const leftovers = ({ dueTerms = 0, dueQuestions = 0 } = {}) => {
  const terms = count(dueTerms);
  const questions = count(dueQuestions);
  return {
    terms,
    questions,
    total: terms + questions,
    both: terms > 0 && questions > 0,
    any: terms > 0 || questions > 0,
  };
};

/* Видимая строка с counts, accessible name — всегда «Повторить ещё». */
export const repeatRowModel = (left = {}) => {
  const terms = count(left.terms);
  const questions = count(left.questions);
  if (!terms && !questions) return null;

  let text;
  if (terms && questions) {
    text = `Повторить ещё: ${terms} ${pluralTerm(terms)} и ${questions} ${pluralQuestion(questions)}`;
  } else if (terms) {
    text = `Повторить ещё: ${terms} ${pluralTerm(terms)}`;
  } else {
    text = `Повторить ещё: ${questions} ${pluralQuestion(questions)}`;
  }

  return {
    text,
    accessibleName: "Повторить ещё",
    action: "plan-extra",
    terms,
    questions,
    both: terms > 0 && questions > 0,
  };
};

/* Лист «Что повторить?» — только когда остались оба типа (AC-47).
   При одном типе лист не открывается: сразу сессия, меньше одного тапа. */
export const repeatSheetModel = (left = {}) => {
  const terms = count(left.terms);
  const questions = count(left.questions);
  if (!terms || !questions) return null;
  return {
    title: "Что повторить?",
    text: "План закрыт. Дальше — то, что просрочено по расписанию.",
    rows: [
      { kind: "terms", label: `Термины · ${terms}`, action: "plan-repeat-terms" },
      { kind: "questions", label: `Вопросы · ${questions}`, action: "plan-repeat-questions" },
    ],
  };
};

/* F1/F2/F3: план не собран — повторяем то, что есть (§3.3). */
export const fallbackMode = ({ dueQuestions = 0, dueTerms = 0 } = {}) => {
  if (count(dueQuestions) > 0) return "review-questions";
  if (count(dueTerms) > 0) return "review-terms";
  return "free";
};

/* Один тап из строки добавки: два типа — лист, один — сразу сессия. */
export const repeatTarget = (left = {}) => {
  if (!count(left.terms) && !count(left.questions)) return null;
  if (count(left.terms) && count(left.questions)) return "sheet";
  return count(left.terms) ? "terms" : "questions";
};

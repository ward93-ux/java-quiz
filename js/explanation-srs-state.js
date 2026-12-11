/* SRS «Разбора»: очередь просроченных терминов, кодов и ситуаций.
   Отдельно от SRS тем; вопрос собирается существующими билдерами. */

import { EXPLANATION_TERMS } from "./explanation-content.js?v=0.281";
import { EXPLANATION_CODE_EXERCISES } from "./explanation-code-content.js?v=0.281";
import { EXPLANATION_PHRASES } from "./explanation-phrase-content.js?v=0.281";
import { explanationQuestion } from "./explanation-state.js?v=0.281";
import { explanationCodeQuestion } from "./explanation-code-state.js?v=0.281";
import { explanationPhraseSituationQuestion } from "./explanation-phrase-state.js?v=0.281";
import { explanationSrsDue } from "./storage.js?v=0.281";

export const EXPLANATION_SRS_SIZE = 12;

const TERM_BY_ID = new Map(EXPLANATION_TERMS.map((term) => [term.id, term]));
const CODE_BY_ID = new Map(EXPLANATION_CODE_EXERCISES.map((exercise) => [exercise.id, exercise]));
const PHRASE_BY_ID = new Map(EXPLANATION_PHRASES.map((phrase) => [phrase.id, phrase]));

const KIND = {
  terms: { kind: "term", kindLabel: "Термин" },
  code: { kind: "code", kindLabel: "Код" },
  phrases: { kind: "situation", kindLabel: "Ситуация" },
};

const buildQuestion = (bucket, id) => {
  if (bucket === "terms") {
    const term = TERM_BY_ID.get(id);
    return term ? { ...explanationQuestion(term, EXPLANATION_TERMS), ...KIND[bucket] } : null;
  }
  if (bucket === "code") {
    const exercise = CODE_BY_ID.get(id);
    return exercise
      ? { ...explanationCodeQuestion(exercise, EXPLANATION_CODE_EXERCISES), ...KIND[bucket] }
      : null;
  }
  const phrase = PHRASE_BY_ID.get(id);
  const question = phrase ? explanationPhraseSituationQuestion(phrase) : null;
  return question ? { ...question, ...KIND[bucket] } : null;
};

/* Один элемент по bucket/id: план #47 открывает сессию из одного термина
   или кода, не строя общую очередь. */
export const explanationSrsQuestion = (bucket, id) => buildQuestion(bucket, id);

/* Просроченные — только уже виденные элементы. Новые в SRS не попадают,
   пока пользователь сам не ответит на них в обычной сессии. */
export const explanationSrsQueue = (now = Date.now()) => {
  const queue = [];
  for (const entry of explanationSrsDue(now)) {
    const question = buildQuestion(entry.bucket, entry.id);
    if (question) queue.push({ ...question, due: entry.due });
  }
  return queue.slice(0, EXPLANATION_SRS_SIZE);
};

export const explanationSrsSummary = (answers) => {
  const list = Array.isArray(answers) ? answers : [];
  const byKind = {
    term: { total: 0, correct: 0 },
    code: { total: 0, correct: 0 },
    situation: { total: 0, correct: 0 },
  };
  let correct = 0;
  let wrong = 0;
  let skipped = 0;

  list.forEach((answer, index) => {
    const kind = answer && answer.kind;
    if (byKind[kind]) byKind[kind].total += 1;
    if (!answer || answer.skipped) {
      skipped += 1;
      return;
    }
    if (answer.ok) {
      correct += 1;
      if (byKind[kind]) byKind[kind].correct += 1;
    } else {
      wrong += 1;
    }
  });

  return { total: list.length, correct, wrong, skipped, byKind };
};

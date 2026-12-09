/* Смешанная мини-сессия «5 минут»: 3 термина + 1 разбор кода + 3 ситуации.
   Модуль чистый: переиспользует существующие билдеры вопросов и ничего не
   читает из storage. Никаких writers здесь нет и быть не должно — сессия не
   пишет прогресс ни в один бакет. */

import { EXPLANATION_TERMS } from "./explanation-content.js?v=0.247";
import { EXPLANATION_CODE_EXERCISES } from "./explanation-code-content.js?v=0.247";
import {
  EXPLANATION_PHRASES,
  EXPLANATION_PHRASE_SITUATIONS,
} from "./explanation-phrase-content.js?v=0.247";
import { explanationQuestion } from "./explanation-state.js?v=0.247";
import { explanationCodeQuestion } from "./explanation-code-state.js?v=0.247";
import { explanationPhraseSituationQuestion } from "./explanation-phrase-state.js?v=0.247";

export const EXPLANATION_MIXED_TERMS = 3;
export const EXPLANATION_MIXED_CODE = 1;
export const EXPLANATION_MIXED_SITUATIONS = 3;
export const EXPLANATION_MIXED_SIZE =
  EXPLANATION_MIXED_TERMS + EXPLANATION_MIXED_CODE + EXPLANATION_MIXED_SITUATIONS;

export const EXPLANATION_MIXED_KINDS = ["term", "code", "situation"];

export const EXPLANATION_MIXED_KIND_LABELS = {
  term: "Термин",
  code: "Код",
  situation: "Ситуация",
};

export const EXPLANATION_MIXED_KIND_GROUPS = {
  term: "термины",
  code: "код",
  situation: "ситуации",
};

const SITUATION_IDS = new Set(EXPLANATION_PHRASE_SITUATIONS.map((entry) => entry.phraseId));
const SITUATION_PHRASES = EXPLANATION_PHRASES.filter((phrase) => SITUATION_IDS.has(phrase.id));

/* Своё перемешивание: Math.random подменяется в тестах, чтобы очередь была
   воспроизводимой. */
const shuffleWith = (items, random = Math.random) => {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

/* Очередь строго в порядке: термины → код → ситуации. */
export const explanationMixedQueue = (random = Math.random) => {
  const terms = shuffleWith(EXPLANATION_TERMS, random)
    .slice(0, EXPLANATION_MIXED_TERMS)
    .map((term) => ({
      ...explanationQuestion(term, EXPLANATION_TERMS, random),
      kind: "term",
      kindLabel: EXPLANATION_MIXED_KIND_LABELS.term,
    }));

  const codeExercise = shuffleWith(EXPLANATION_CODE_EXERCISES, random)[0];
  const code = codeExercise
    ? [
        {
          ...explanationCodeQuestion(codeExercise, EXPLANATION_CODE_EXERCISES, random),
          kind: "code",
          kindLabel: EXPLANATION_MIXED_KIND_LABELS.code,
        },
      ]
    : [];

  const situations = shuffleWith(SITUATION_PHRASES, random)
    .slice(0, EXPLANATION_MIXED_SITUATIONS)
    .map((phrase) => {
      const question = explanationPhraseSituationQuestion(phrase, random);
      if (!question) return null;
      return {
        ...question,
        kind: "situation",
        kindLabel: EXPLANATION_MIXED_KIND_LABELS.situation,
      };
    })
    .filter(Boolean);

  return [...terms, ...code, ...situations];
};

/* Сводка: «верно X из 7» и разбивка по видам. Пропуск считается отдельно. */
export const explanationMixedSummary = (answers) => {
  const list = Array.isArray(answers) ? answers : [];
  const byKind = {
    term: { total: 0, correct: 0, wrong: 0, skipped: 0 },
    code: { total: 0, correct: 0, wrong: 0, skipped: 0 },
    situation: { total: 0, correct: 0, wrong: 0, skipped: 0 },
  };

  let correct = 0;
  let wrong = 0;
  let skipped = 0;

  for (const answer of list) {
    if (!answer) continue;
    const kind = EXPLANATION_MIXED_KIND_LABELS[answer.kind] ? answer.kind : "term";
    const bucket = byKind[kind];
    bucket.total += 1;
    if (answer.skipped) {
      skipped += 1;
      bucket.skipped += 1;
    } else if (answer.ok) {
      correct += 1;
      bucket.correct += 1;
    } else {
      wrong += 1;
      bucket.wrong += 1;
    }
  }

  return { total: list.length, correct, wrong, skipped, byKind };
};

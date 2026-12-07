/* Хаб «Разбора»: статическая таблица разделов и производные view-модели.
   Модуль только читает: карточки хаба не создают ключи прогресса. Цифры
   разделов (95/10, 15/3, 59/7) берутся из этой таблицы — единственного
   источника чисел для разметки. */

import { EXPLANATION_SETS, EXPLANATION_TERMS } from "./explanation-content.js?v=0.222";
import {
  EXPLANATION_CODE_EXERCISES,
  EXPLANATION_CODE_SETS,
} from "./explanation-code-content.js?v=0.222";
import {
  EXPLANATION_PHRASES,
  EXPLANATION_PHRASE_SETS,
} from "./explanation-phrase-content.js?v=0.222";
import { explanationProgress } from "./explanation-state.js?v=0.222";
import { explanationCodeProgress } from "./explanation-code-state.js?v=0.222";
import { explanationPhraseProgress } from "./explanation-phrase-state.js?v=0.222";
import {
  loadExplanation,
  loadExplanationCode,
  loadExplanationPhrase,
  explanationSrsDue,
} from "./storage.js?v=0.222";

export const EXPLANATION_SECTION_IDS = ["terms", "code", "phrases"];

export const normalizeExplanationSection = (id) =>
  EXPLANATION_SECTION_IDS.includes(id) ? id : null;

/* Три раздела свободного доступа. progressFn получает запись hubModel и
   возвращает освоенное; count — число наборов/сессий/порций. */
export const EXPLANATION_SECTIONS = [
  {
    id: "terms",
    title: "Термины",
    description: "Как называть вещи в коде и понимать определения.",
    icon: "exam",
    total: EXPLANATION_TERMS.length,
    count: EXPLANATION_SETS.length,
    unitForms: ["набор", "набора", "наборов"],
    progressFn: (entry) => entry.mastered,
  },
  {
    id: "code",
    title: "Код",
    description: "Что выведет сниппет и почему — разбор по строкам.",
    icon: "all",
    total: EXPLANATION_CODE_EXERCISES.length,
    count: EXPLANATION_CODE_SETS.length,
    unitForms: ["сессия", "сессии", "сессий"],
    progressFn: (entry) => entry.mastered,
  },
  {
    id: "phrases",
    title: "Фразы",
    description: "Готовые формулировки для ситуаций на собеседовании.",
    icon: "review",
    total: EXPLANATION_PHRASES.length,
    count: EXPLANATION_PHRASE_SETS.length,
    unitForms: ["порция", "порции", "порций"],
    progressFn: (entry) => entry.mastered,
  },
];

export const explanationSection = (id) =>
  EXPLANATION_SECTIONS.find((section) => section.id === id) || null;

/* Производная модель хаба: только чтение трёх ключей. */
export const explanationHubModel = ({
  terms = loadExplanation(),
  code = loadExplanationCode(),
  phrase = loadExplanationPhrase(),
} = {}) => {
  const termsProgress = explanationProgress(terms);
  const codeProgress = explanationCodeProgress(code);
  const phrasesProgress = explanationPhraseProgress(phrase);

  const due = { total: 0, terms: 0, code: 0, phrases: 0 };
  for (const entry of explanationSrsDue()) {
    due[entry.bucket] += 1;
    due.total += 1;
  }

  return {
    due,
    terms: {
      mastered: termsProgress.overall,
      total: termsProgress.total,
      unitsCount: termsProgress.sets.length,
      continueId: termsProgress.continueSetId,
    },
    code: {
      mastered: codeProgress.overall,
      total: codeProgress.total,
      unitsCount: codeProgress.sets.length,
      continueId: codeProgress.continueSetId,
    },
    phrases: {
      mastered: phrasesProgress.overall,
      total: phrasesProgress.total,
      unitsCount: EXPLANATION_PHRASE_SETS.length,
      continueId: phrasesProgress.continueSetId,
    },
  };
};

/* Правила «Разбора»: гейт по экзамену лекции 4, прогресс терминов и
   генерация вопросов. Модуль чистый: состояние читается в снимок, дальше
   только расчёты. Источник истины — exams.v1 для доступа и отдельный
   explanation.v1 для прогресса терминов (см. storage.js). */

import { PASS_PERCENT } from "./lecture-state.js?v=0.252";
import {
  EXPLANATION_AFTER_LECTURE_ID,
  EXPLANATION_SETS,
  EXPLANATION_TERMS,
} from "./explanation-content.js?v=0.252";
import { loadExplanation, loadExamBest } from "./storage.js?v=0.252";

const OPTION_COUNT = 4;
const MIXED_SESSION_SIZE = 10;
const SIMILARITY_LIMIT = 0.8;

const TERM_BY_ID = new Map(EXPLANATION_TERMS.map((term) => [term.id, term]));
const SET_BY_ID = new Map(EXPLANATION_SETS.map((set) => [set.id, set]));

/* ---------- Гейт ---------- */

/* Открыто при best экзамена лекции 4 ≥ порога (75), включительно.
   Доступ не зависит от текущей попытки: best не уменьшается. */
export const explanationUnlocked = (exams) =>
  Number(exams && exams[String(EXPLANATION_AFTER_LECTURE_ID)]) >= PASS_PERCENT;

/* Preview-режим (?preview=razbor|code): открывает блок без экзамена,
   но не пишет прогресс. Флаг живёт только в памяти страницы. */
let previewExplanation = false;

export const setExplanationPreview = (value) => {
  previewExplanation = Boolean(value);
};

export const isExplanationPreview = () => previewExplanation;

export const explanationUnlockedNow = () =>
  previewExplanation || explanationUnlocked(loadExamBest());

/* ---------- Доступ к контенту ---------- */

export const explanationTerm = (id) => TERM_BY_ID.get(id) || null;

export const explanationSet = (id) => SET_BY_ID.get(id) || null;

export const explanationSetTerms = (setId) => {
  const set = explanationSet(setId);
  return set ? set.termIds.map((id) => TERM_BY_ID.get(id)).filter(Boolean) : [];
};

export const explanationNextSetId = (setId) => {
  const index = EXPLANATION_SETS.findIndex((set) => set.id === setId);
  if (index < 0) return EXPLANATION_SETS[0].id;
  return EXPLANATION_SETS[(index + 1) % EXPLANATION_SETS.length].id;
};

/* ---------- Прогресс ---------- */

const mastered = (record) => Boolean(record && Number(record.ok) > 0);

export const explanationProgress = (map) => {
  const data = map && typeof map === "object" ? map : {};
  const records = data.terms && typeof data.terms === "object" ? data.terms : {};

  let overall = 0;
  let ok = 0;
  let bad = 0;

  for (const term of EXPLANATION_TERMS) {
    const record = records[term.id];
    if (!record) continue;
    ok += Number(record.ok) || 0;
    bad += Number(record.bad) || 0;
    if (mastered(record)) overall += 1;
  }

  const sets = EXPLANATION_SETS.map((set) => {
    const total = set.termIds.length;
    const done = set.termIds.filter((id) => mastered(records[id])).length;
    return {
      id: set.id,
      title: set.title,
      order: set.order,
      total,
      termIds: set.termIds.slice(),
      mastered: done,
      status: done === 0 ? "none" : done === total ? "done" : "progress",
    };
  });

  const total = EXPLANATION_TERMS.length;
  const lastSetId = SET_BY_ID.has(data.lastSetId) ? data.lastSetId : null;

  return {
    total,
    overall,
    ok,
    bad,
    accuracy: ok + bad > 0 ? ok / (ok + bad) : null,
    lastSetId,
    sets,
    continueSetId: explanationContinueSetId(sets, lastSetId),
  };
};

/* Продолжение: незакрытый lastSetId, иначе первый незакрытый набор,
   иначе первый. Все наборы всегда доступны, поэтому выбор только про UX. */
export const explanationContinueSetId = (sets, lastSetId = null) => {
  const list = Array.isArray(sets) ? sets : [];
  if (!list.length) return null;

  const last = lastSetId ? list.find((set) => set.id === lastSetId) : null;
  if (last && last.status !== "done") return last.id;

  const next = list.find((set) => set.status !== "done");
  return next ? next.id : list[0].id;
};

/* ---------- Вопросы ---------- */

const normalizeText = (text) => String(text || "").replace(/\s+/g, " ").trim().toLowerCase();

const tokens = (text) =>
  new Set(
    normalizeText(text)
      .split(/[^a-zа-яё0-9]+/i)
      .filter(Boolean)
  );

const similarity = (a, b) => {
  const left = tokens(a);
  const right = tokens(b);
  if (!left.size || !right.size) return 0;
  let shared = 0;
  for (const token of left) if (right.has(token)) shared += 1;
  return shared / (left.size + right.size - shared);
};

/* Своё перемешивание: Math.random можно подменить в тестах, чтобы
   проверять генерацию вопроса воспроизводимо. */
const shuffleWith = (items, random = Math.random) => {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

/* 4 варианта: определение термина + 3 дистрактора из пула.
   Близкие по смыслу определения в один вопрос не попадают; если после
   фильтра кандидатов меньше трёх, берём оставшиеся из того же пула —
   из других наборов не добираем, иначе ответ угадывается по категории. */
export const explanationOptions = (term, pool, random = Math.random) => {
  const candidates = (pool || [])
    .filter((item) => item && item.id !== term.id)
    .filter((item) => normalizeText(item.definition) !== normalizeText(term.definition));

  const distinct = [];
  for (const candidate of candidates) {
    if (distinct.some((chosen) => similarity(chosen.definition, candidate.definition) > SIMILARITY_LIMIT)) continue;
    distinct.push(candidate);
  }

  const chosen = shuffleWith(distinct, random).slice(0, OPTION_COUNT - 1);
  if (chosen.length < OPTION_COUNT - 1) {
    for (const candidate of shuffleWith(candidates, random)) {
      if (chosen.length >= OPTION_COUNT - 1) break;
      if (chosen.some((entry) => entry.id === candidate.id)) continue;
      chosen.push(candidate);
    }
  }

  return shuffleWith(
    [{ text: term.definition, ok: true }, ...chosen.map((item) => ({ text: item.definition, ok: false }))],
    random
  );
};

export const explanationQuestion = (term, pool, random = Math.random) => {
  const options = explanationOptions(term, pool, random);
  return {
    termId: term.id,
    title: term.title,
    prompt: `Что означает: «${term.title}»?`,
    options,
    correctIndex: options.findIndex((option) => option.ok),
  };
};

/* ---------- Очереди сессий ---------- */

const isMastered = (map, termId) => mastered(map && map.terms ? map.terms[termId] : null);

/* Набор: все его термины. Сначала неотвеченные (в случайном порядке),
   затем уже освоенные — так «продолжить» начинает с нового. */
export const explanationSetQueue = (setId, map, random = Math.random) => {
  const terms = explanationSetTerms(setId);
  const fresh = terms.filter((term) => !isMastered(map, term.id));
  const known = terms.filter((term) => isMastered(map, term.id));
  return [...shuffleWith(fresh, random), ...shuffleWith(known, random)].map((term) =>
    explanationQuestion(term, terms, random)
  );
};

/* «Все термины»: 10 случайных из 95, дистракторы — из всех 95. */
export const explanationMixedQueue = (map, random = Math.random) => {
  const picked = shuffleWith(EXPLANATION_TERMS, random).slice(0, MIXED_SESSION_SIZE);
  return picked.map((term) => explanationQuestion(term, EXPLANATION_TERMS, random));
};

export const EXPLANATION_SESSION_SIZE = MIXED_SESSION_SIZE;

/* Сводка сессии: верно/ошибки/пропущено. */
export const explanationSummary = (answers) => {
  const list = Array.isArray(answers) ? answers : [];
  const correct = list.filter((answer) => answer && answer.ok).length;
  const skipped = list.filter((answer) => answer && answer.skipped).length;
  const wrong = list.filter((answer) => answer && !answer.ok && !answer.skipped).length;
  return { total: list.length, correct, wrong, skipped };
};

/* Правила вкладки «Фразы»: генерация вопроса по фразе, фиксированные
   очереди сессий и прогресс. Модуль чистый: состояние читается в снимок,
   дальше только расчёты. Источник истины для прогресса — отдельный
   локальный ключ explanation-phrase.v1 (см. storage.js). */

import {
  EXPLANATION_PHRASE_GROUPS,
  EXPLANATION_PHRASES,
  EXPLANATION_PHRASE_SETS,
} from "./explanation-phrase-content.js?v=0.150";

const OPTION_COUNT = 4;

const PHRASE_BY_ID = new Map(EXPLANATION_PHRASES.map((phrase) => [phrase.id, phrase]));
const GROUP_BY_ID = new Map(EXPLANATION_PHRASE_GROUPS.map((group) => [group.id, group]));
const SET_BY_ID = new Map(EXPLANATION_PHRASE_SETS.map((set) => [set.id, set]));

/* Соседние группы по смыслу источника: их названия не годятся в дистракторы,
   иначе вопрос становится спорным («Параметры и аргументы» против «Вызова
   методов», «Модификаторы» против «Начала программы» и т. п.). Карта
   статическая и намеренно неполная — фильтр только убирает очевидные
   пересечения, а не пытается формально разложить все 11 групп. */
const NEIGHBOR_GROUPS = {
  "phrase-group-01": ["phrase-group-03", "phrase-group-05", "phrase-group-10"],
  "phrase-group-02": ["phrase-group-10"],
  "phrase-group-03": ["phrase-group-04", "phrase-group-05"],
  "phrase-group-04": ["phrase-group-05"],
  "phrase-group-05": ["phrase-group-11"],
};

/* ---------- Доступ к контенту ---------- */

export const explanationPhrase = (id) => PHRASE_BY_ID.get(id) || null;

export const explanationPhraseGroup = (id) => GROUP_BY_ID.get(id) || null;

export const explanationPhraseSet = (id) => SET_BY_ID.get(id) || null;

export const explanationPhraseSetPhrases = (setId) => {
  const set = explanationPhraseSet(setId);
  return set ? set.phraseIds.map((id) => PHRASE_BY_ID.get(id)).filter(Boolean) : [];
};

export const explanationPhraseNextSetId = (setId) => {
  const index = EXPLANATION_PHRASE_SETS.findIndex((set) => set.id === setId);
  if (index < 0) return EXPLANATION_PHRASE_SETS[0].id;
  return EXPLANATION_PHRASE_SETS[(index + 1) % EXPLANATION_PHRASE_SETS.length].id;
};

/* ---------- Вопрос ---------- */

/* Своё перемешивание: Math.random подменяется в тестах, чтобы варианты
   были воспроизводимы. */
const shuffleWith = (items, random = Math.random) => {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

/* 4 варианта: верная группа + 3 названия групп, не являющихся соседями.
   Синтетических вариантов нет — только реальные группы из pool. Если после
   фильтра соседей кандидатов меньше трёх, добираем из остальных групп. */
export const explanationPhraseOptions = (phrase, groups, random = Math.random) => {
  const pool = Array.isArray(groups) && groups.length ? groups : EXPLANATION_PHRASE_GROUPS;
  const correct = GROUP_BY_ID.get(phrase.groupId);
  if (!correct) return [];

  const blocked = new Set([phrase.groupId, ...(NEIGHBOR_GROUPS[phrase.groupId] || [])]);
  const candidates = pool.filter(
    (group) => group && group.id && group.title && !blocked.has(group.id)
  );

  const chosen = shuffleWith(candidates, random).slice(0, OPTION_COUNT - 1);
  if (chosen.length < OPTION_COUNT - 1) {
    for (const group of shuffleWith(pool, random)) {
      if (chosen.length >= OPTION_COUNT - 1) break;
      if (!group || !group.id || !group.title) continue;
      if (blocked.has(group.id)) continue;
      if (chosen.some((entry) => entry.id === group.id)) continue;
      chosen.push(group);
    }
  }

  return shuffleWith(
    [{ text: correct.title, ok: true }, ...chosen.map((group) => ({ text: group.title, ok: false }))],
    random
  );
};

export const explanationPhraseQuestion = (phrase, groups, random = Math.random) => {
  const options = explanationPhraseOptions(phrase, groups, random);
  const group = GROUP_BY_ID.get(phrase.groupId);
  return {
    phraseId: phrase.id,
    text: phrase.text,
    groupId: phrase.groupId,
    groupTitle: group ? group.title : "",
    prompt: "К какой группе относится фраза?",
    options,
    correctIndex: options.findIndex((option) => option.ok),
  };
};

/* ---------- Очереди сессий ---------- */

/* Очередь фиксированная: фразы сессии по sourceIndex, без перемешивания.
   Дистракторы берутся из всех 11 групп. */
export const explanationPhraseSetQueue = (setId) =>
  explanationPhraseSetPhrases(setId).map((phrase) =>
    explanationPhraseQuestion(phrase, EXPLANATION_PHRASE_GROUPS)
  );

/* ---------- Прогресс ---------- */

const mastered = (record) => Boolean(record && Number(record.ok) > 0);

export const explanationPhraseProgress = (map) => {
  const data = map && typeof map === "object" ? map : {};
  const records = data.phrases && typeof data.phrases === "object" ? data.phrases : {};

  let overall = 0;
  let ok = 0;
  let bad = 0;

  for (const phrase of EXPLANATION_PHRASES) {
    const record = records[phrase.id];
    if (!record) continue;
    ok += Number(record.ok) || 0;
    bad += Number(record.bad) || 0;
    if (mastered(record)) overall += 1;
  }

  const sets = EXPLANATION_PHRASE_SETS.map((set) => {
    const total = set.phraseIds.length;
    const done = set.phraseIds.filter((id) => mastered(records[id])).length;
    return {
      id: set.id,
      title: set.title,
      order: set.order,
      total,
      mastered: done,
      status: done === 0 ? "none" : done === total ? "done" : "progress",
    };
  });

  const total = EXPLANATION_PHRASES.length;
  const lastSetId = SET_BY_ID.has(data.lastSetId) ? data.lastSetId : null;

  return {
    total,
    overall,
    ok,
    bad,
    accuracy: ok + bad > 0 ? ok / (ok + bad) : null,
    lastSetId,
    sets,
    continueSetId: explanationPhraseContinueSetId(sets, lastSetId),
  };
};

/* Продолжение: незакрытый lastSetId, иначе первая незакрытая сессия,
   иначе первая. Все семь сессий доступны всегда. */
export const explanationPhraseContinueSetId = (sets, lastSetId = null) => {
  const list = Array.isArray(sets) ? sets : [];
  if (!list.length) return null;

  const last = lastSetId ? list.find((set) => set.id === lastSetId) : null;
  if (last && last.status !== "done") return last.id;

  const next = list.find((set) => set.status !== "done");
  return next ? next.id : list[0].id;
};

/* Сводка сессии: тот же shape, что у терминов и кода. */
export const explanationPhraseSummary = (answers) => {
  const list = Array.isArray(answers) ? answers : [];
  const correct = list.filter((answer) => answer && answer.ok).length;
  const skipped = list.filter((answer) => answer && answer.skipped).length;
  const wrong = list.filter((answer) => answer && !answer.ok && !answer.skipped).length;
  return { total: list.length, correct, wrong, skipped };
};

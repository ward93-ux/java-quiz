/* Правила вкладки «Код»: генерация вопроса по сниппету, фиксированные
   очереди сессий и прогресс. Модуль чистый: состояние читается в снимок,
   дальше только расчёты. Источник истины для прогресса — отдельный
   локальный ключ explanation-code.v1 (см. storage.js). */

import {
  EXPLANATION_CODE_EXERCISES,
  EXPLANATION_CODE_SETS,
} from "./explanation-code-content.js?v=0.215";

const OPTION_COUNT = 4;

const EXERCISE_BY_ID = new Map(EXPLANATION_CODE_EXERCISES.map((exercise) => [exercise.id, exercise]));
const SET_BY_ID = new Map(EXPLANATION_CODE_SETS.map((set) => [set.id, set]));

/* ---------- Доступ к контенту ---------- */

export const explanationCodeExercise = (id) => EXERCISE_BY_ID.get(id) || null;

export const explanationCodeSet = (id) => SET_BY_ID.get(id) || null;

export const explanationCodeSetExercises = (setId) => {
  const set = explanationCodeSet(setId);
  return set ? set.exerciseIds.map((id) => EXERCISE_BY_ID.get(id)).filter(Boolean) : [];
};

export const explanationCodeNextSetId = (setId) => {
  const index = EXPLANATION_CODE_SETS.findIndex((set) => set.id === setId);
  if (index < 0) return EXPLANATION_CODE_SETS[0].id;
  return EXPLANATION_CODE_SETS[(index + 1) % EXPLANATION_CODE_SETS.length].id;
};

/* ---------- Строки разбора ---------- */

/* Строка источника — «фрагмент — пояснение». Делим по первому « — »;
   если разделителя нет (code-09, последняя строка), весь текст идёт
   в пояснение, а фрагмент остаётся пустым. */
export const explanationCodeLine = (raw) => {
  const text = String(raw === null || raw === undefined ? "" : raw);
  const index = text.indexOf(" — ");
  if (index < 0) return { code: "", text };
  return { code: text.slice(0, index), text: text.slice(index + 3) };
};

export const explanationCodeLines = (exercise) =>
  exercise && Array.isArray(exercise.lines) ? exercise.lines.map(explanationCodeLine) : [];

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

/* 4 варианта: верный вывод сниппета + 3 разных вывода других сниппетов.
   Синтетических вариантов нет — только реальные output из пула 14. */
export const explanationCodeOptions = (exercise, pool, random = Math.random) => {
  const outputs = [];
  for (const item of pool || []) {
    if (!item || item.id === exercise.id) continue;
    if (item.output === exercise.output) continue;
    if (outputs.includes(item.output)) continue;
    outputs.push(item.output);
  }

  const chosen = shuffleWith(outputs, random).slice(0, OPTION_COUNT - 1);
  return shuffleWith(
    [{ text: exercise.output, ok: true }, ...chosen.map((text) => ({ text, ok: false }))],
    random
  );
};

export const explanationCodeQuestion = (exercise, pool, random = Math.random) => {
  const options = explanationCodeOptions(exercise, pool, random);
  return {
    exerciseId: exercise.id,
    title: exercise.title,
    prompt: "Что выведет этот код?",
    code: exercise.code,
    output: exercise.output,
    lines: explanationCodeLines(exercise),
    needsReview: Boolean(exercise.needsReview),
    options,
    correctIndex: options.findIndex((option) => option.ok),
  };
};

/* Вопрос по строке: показываем код с одной выделенной строкой и просим
   выбрать её объяснение. Дистракторы — реальные строки других сниппетов,
   без синтетики. */
const lineEntries = (exercise) =>
  explanationCodeLines(exercise).filter(
    (line) => line.code && findCodeLineIndex(exercise, line.code) >= 0
  );

const allLinePool = (() => {
  const pool = [];
  for (const exercise of EXPLANATION_CODE_EXERCISES) {
    for (const line of explanationCodeLines(exercise)) {
      if (line.code && line.text) pool.push({ code: line.code, text: line.text });
    }
  }
  return pool;
})();

const findCodeLineIndex = (exercise, code) => {
  const raw = String(exercise.code || "").split("\n");
  const needle = String(code || "").trim();
  return raw.findIndex((line) => line.trim() === needle);
};

export const explanationCodeLineQuestion = (exercise, random = Math.random) => {
  const lines = lineEntries(exercise);
  if (!lines.length) return null;
  const correct = lines[Math.floor(random() * lines.length)] || lines[0];
  const highlightIndex = findCodeLineIndex(exercise, correct.code);
  const capitalize = (text) => {
    const value = String(text || "");
    return value ? value[0].toUpperCase() + value.slice(1) : value;
  };
  const options = [];
  const seen = new Set([capitalize(correct.text)]);
  for (const item of shuffleWith(allLinePool, random)) {
    const text = capitalize(item.text);
    if (seen.has(text)) continue;
    seen.add(text);
    options.push({ text, ok: false });
    if (options.length === OPTION_COUNT - 1) break;
  }
  const all = shuffleWith([{ text: capitalize(correct.text), ok: true }, ...options], random);
  return {
    variant: "lines",
    exerciseId: exercise.id,
    title: exercise.title,
    prompt: "Что делает выделенная строка?",
    code: exercise.code,
    highlightIndex,
    highlightCode: correct.code,
    output: exercise.output,
    lines: explanationCodeLines(exercise),
    needsReview: Boolean(exercise.needsReview),
    options: all,
    correctIndex: all.findIndex((option) => option.ok),
  };
};

/* ---------- Очереди сессий ---------- */

/* Очередь фиксированная: 5 сниппетов набора по sourceIndex, без
   перемешивания. Дистракторы берутся из всех 15 сниппетов. */
export const explanationCodeSetQueue = (setId) => {
  const exercises = explanationCodeSetExercises(setId);
  return exercises.map((exercise) =>
    explanationCodeQuestion(exercise, EXPLANATION_CODE_EXERCISES)
  );
};

export const explanationCodeLineSetQueue = (setId) => {
  const exercises = explanationCodeSetExercises(setId);
  return exercises
    .map((exercise) => explanationCodeLineQuestion(exercise))
    .filter(Boolean);
};

/* ---------- Прогресс ---------- */

const mastered = (record) => Boolean(record && Number(record.ok) > 0);

export const explanationCodeProgress = (map) => {
  const data = map && typeof map === "object" ? map : {};
  const records = data.exercises && typeof data.exercises === "object" ? data.exercises : {};

  let overall = 0;
  let ok = 0;
  let bad = 0;

  for (const exercise of EXPLANATION_CODE_EXERCISES) {
    const record = records[exercise.id];
    if (!record) continue;
    ok += Number(record.ok) || 0;
    bad += Number(record.bad) || 0;
    if (mastered(record)) overall += 1;
  }

  const sets = EXPLANATION_CODE_SETS.map((set) => {
    const total = set.exerciseIds.length;
    const done = set.exerciseIds.filter((id) => mastered(records[id])).length;
    return {
      id: set.id,
      title: set.title,
      order: set.order,
      total,
      mastered: done,
      status: done === 0 ? "none" : done === total ? "done" : "progress",
    };
  });

  const total = EXPLANATION_CODE_EXERCISES.length;
  const lastSetId = SET_BY_ID.has(data.lastSetId) ? data.lastSetId : null;

  return {
    total,
    overall,
    ok,
    bad,
    accuracy: ok + bad > 0 ? ok / (ok + bad) : null,
    lastSetId,
    sets,
    continueSetId: explanationCodeContinueSetId(sets, lastSetId),
  };
};

/* Продолжение: незакрытый lastSetId, иначе первый незакрытый набор,
   иначе первый. Все три сессии доступны всегда. */
export const explanationCodeContinueSetId = (sets, lastSetId = null) => {
  const list = Array.isArray(sets) ? sets : [];
  if (!list.length) return null;

  const last = lastSetId ? list.find((set) => set.id === lastSetId) : null;
  if (last && last.status !== "done") return last.id;

  const next = list.find((set) => set.status !== "done");
  return next ? next.id : list[0].id;
};

/* Сводка сессии: тот же shape, что у терминов. */
export const explanationCodeSummary = (answers) => {
  const list = Array.isArray(answers) ? answers : [];
  const correct = list.filter((answer) => answer && answer.ok).length;
  const skipped = list.filter((answer) => answer && answer.skipped).length;
  const wrong = list.filter((answer) => answer && !answer.ok && !answer.skipped).length;
  return { total: list.length, correct, wrong, skipped };
};

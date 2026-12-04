/* Правила вкладки «Фразы»: вопрос по ситуации, карточки, разминка,
   фиксированные очереди сессий и прогресс трёх режимов. Модуль чистый:
   состояние читается в снимок, дальше только расчёты. Источник истины для
   прогресса — отдельный локальный ключ explanation-phrase.v2 (см. storage.js). */

import {
  EXPLANATION_PHRASE_GROUPS,
  EXPLANATION_PHRASES,
  EXPLANATION_PHRASE_SETS,
  EXPLANATION_PHRASE_SITUATIONS,
} from "./explanation-phrase-content.js?v=0.151";

const OPTION_COUNT = 4;

const PHRASE_BY_ID = new Map(EXPLANATION_PHRASES.map((phrase) => [phrase.id, phrase]));
const GROUP_BY_ID = new Map(EXPLANATION_PHRASE_GROUPS.map((group) => [group.id, group]));
const SET_BY_ID = new Map(EXPLANATION_PHRASE_SETS.map((set) => [set.id, set]));
const SITUATION_BY_ID = new Map(
  EXPLANATION_PHRASE_SITUATIONS.map((entry) => [entry.phraseId, entry])
);

/* Режимы вкладки: «Ситуации» — основной и единственный с mastery.
   «Карточки» — самооценка без mastery, «Разминка» — только точность. */
export const EXPLANATION_PHRASE_MODES = [
  {
    id: "situations",
    title: "Ситуации",
    description: "Выбери фразу, которая подходит к ситуации.",
  },
  {
    id: "cards",
    title: "Карточки",
    description: "Проговори фразу по ситуации, затем открой эталон.",
  },
  {
    id: "warmup",
    title: "Разминка",
    description: "Определи группу фразы. Коротко, 2–3 вопроса.",
  },
];

const MODE_BY_ID = new Map(EXPLANATION_PHRASE_MODES.map((mode) => [mode.id, mode]));

export const explanationPhraseMode = (id) => MODE_BY_ID.get(id) || null;

export const normalizeExplanationPhraseMode = (id) =>
  MODE_BY_ID.has(id) ? id : EXPLANATION_PHRASE_MODES[0].id;

export const explanationPhraseModeTitle = (id) =>
  (MODE_BY_ID.get(id) || EXPLANATION_PHRASE_MODES[0]).title;

/* Соседние группы по смыслу источника: их фразы не годятся в дистракторы,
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

export const explanationPhraseSituation = (id) => SITUATION_BY_ID.get(id) || null;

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

/* Разминка (старый формат): фраза → группа. Записи идут в бакет warmup и
   на mastery режима «Ситуации» не влияют. */
export const explanationPhraseQuestion = (phrase, groups, random = Math.random) => {
  const options = explanationPhraseOptions(phrase, groups, random);
  const group = GROUP_BY_ID.get(phrase.groupId);
  return {
    mode: "warmup",
    phraseId: phrase.id,
    text: phrase.text,
    groupId: phrase.groupId,
    groupTitle: group ? group.title : "",
    prompt: "К какой группе относится фраза?",
    options,
    correctIndex: options.findIndex((option) => option.ok),
  };
};

/* Ключевые слова Java и парные термины источника: если правильная фраза и
   дистрактор делят такой термин, дистрактор спорен для этой ситуации
   (static/final/void, параметры/аргументы, переопределение и т. п.). */
const KEYWORD_TOKENS = new Set([
  "static",
  "final",
  "void",
  "return",
  "new",
  "this",
  "super",
  "try",
  "catch",
  "finally",
  "public",
  "private",
  "protected",
  "abstract",
  "override",
  "class",
  "main",
  "if",
  "else",
  "for",
  "while",
  "break",
  "continue",
]);

const KEYWORD_STEMS = [
  "параметр",
  "аргумент",
  "конструктор",
  "переопредел",
  "перегруж",
  "наследник",
  "исключен",
  "переменн",
  "модификатор",
  "массив",
  "список",
  "коллекци",
  "цикл",
  "итерац",
  "индекс",
];

const normalizeText = (text) => String(text || "").toLowerCase();

const hasSharedKeyword = (left, right) => {
  const a = normalizeText(left);
  const b = normalizeText(right);
  if (!a || !b) return false;
  for (const token of KEYWORD_TOKENS) {
    const pattern = new RegExp(`(^|[^a-z0-9])${token}([^a-z0-9]|$)`);
    if (pattern.test(a) && pattern.test(b)) return true;
  }
  for (const stem of KEYWORD_STEMS) {
    if (a.includes(stem) && b.includes(stem)) return true;
  }
  return false;
};

const blockedGroups = (groupId) =>
  new Set([groupId, ...(NEIGHBOR_GROUPS[groupId] || [])]);

const situationOptions = (phrase, random) => {
  const blocked = blockedGroups(phrase.groupId);
  const others = EXPLANATION_PHRASES.filter(
    (item) => item.id !== phrase.id && item.groupId !== phrase.groupId && !blocked.has(item.groupId)
  );

  const clean = others.filter((item) => !hasSharedKeyword(item.text, phrase.text));
  let chosen = shuffleWith(clean, random).slice(0, OPTION_COUNT - 1);

  /* Fallback не добавляет спорную пару: сначала ослабляем keyword-guard,
     и только затем — запрет соседних групп. Группа ответа исключена всегда. */
  if (chosen.length < OPTION_COUNT - 1) {
    for (const item of shuffleWith(others, random)) {
      if (chosen.length >= OPTION_COUNT - 1) break;
      if (chosen.some((entry) => entry.id === item.id)) continue;
      chosen.push(item);
    }
  }
  if (chosen.length < OPTION_COUNT - 1) {
    for (const item of shuffleWith(EXPLANATION_PHRASES, random)) {
      if (chosen.length >= OPTION_COUNT - 1) break;
      if (item.id === phrase.id || item.groupId === phrase.groupId) continue;
      if (chosen.some((entry) => entry.id === item.id)) continue;
      chosen.push(item);
    }
  }

  return shuffleWith(
    [
      { phraseId: phrase.id, text: phrase.text, ok: true },
      ...chosen.map((item) => ({ phraseId: item.id, text: item.text, ok: false })),
    ],
    random
  );
};

/* Ситуации: одна ситуация + 4 реальные фразы, верная одна. Без ситуации
   в контенте вопрос не строится — такие фразы в очередь не попадают. */
export const explanationPhraseSituationQuestion = (phrase, random = Math.random) => {
  if (!phrase) return null;
  const situation = SITUATION_BY_ID.get(phrase.id);
  if (!situation) return null;

  const options = situationOptions(phrase, random);
  const group = GROUP_BY_ID.get(phrase.groupId);
  return {
    mode: "situations",
    phraseId: phrase.id,
    situation: situation.situation,
    text: phrase.text,
    groupId: phrase.groupId,
    groupTitle: group ? group.title : "",
    prompt: "Какая фраза подходит к ситуации?",
    options,
    correctIndex: options.findIndex((option) => option.ok),
  };
};

/* ---------- Очереди сессий ---------- */

/* Ситуации: фиксированный порядок сессии, как у старого теста. */
export const explanationPhraseSetSituationQueue = (setId) =>
  explanationPhraseSetPhrases(setId)
    .map((phrase) => explanationPhraseSituationQuestion(phrase))
    .filter(Boolean);

/* Карточки: ситуация → эталон. Без ситуации карточки нет. */
export const explanationPhraseCardQueue = (setId) =>
  explanationPhraseSetPhrases(setId)
    .map((phrase) => {
      const situation = SITUATION_BY_ID.get(phrase.id);
      if (!situation) return null;
      const group = GROUP_BY_ID.get(phrase.groupId);
      return {
        phraseId: phrase.id,
        situation: situation.situation,
        text: phrase.text,
        groupId: phrase.groupId,
        groupTitle: group ? group.title : "",
      };
    })
    .filter(Boolean);

/* Разминка: прежний формат фраза → группа, без перемешивания. */
export const explanationPhraseSetQueue = (setId) =>
  explanationPhraseSetPhrases(setId).map((phrase) =>
    explanationPhraseQuestion(phrase, EXPLANATION_PHRASE_GROUPS)
  );

/* ---------- Прогресс ---------- */

const mastered = (record) => Boolean(record && Number(record.ok) > 0);
const viewed = (record) => Boolean(record && Number(record.known) + Number(record.again) > 0);
const answered = (record) => Boolean(record && Number(record.ok) + Number(record.bad) > 0);

const countRecord = (record, field) => Math.max(0, Number(record && record[field]) || 0);

const setStatus = (done, total) => (done === 0 ? "none" : done === total ? "done" : "progress");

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

const lastSetFrom = (data) => (SET_BY_ID.has(data && data.lastSetId) ? data.lastSetId : null);

/* Ситуации: mastery, только ok > 0. Это единственный режим с «освоено». */
export const explanationPhraseProgress = (map) => {
  const data = map && typeof map === "object" ? map : {};
  const records = data.situations && typeof data.situations === "object" ? data.situations : {};

  let overall = 0;
  let ok = 0;
  let bad = 0;

  for (const phrase of EXPLANATION_PHRASES) {
    const record = records[phrase.id];
    if (!record) continue;
    ok += countRecord(record, "ok");
    bad += countRecord(record, "bad");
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
      status: setStatus(done, total),
    };
  });

  const total = EXPLANATION_PHRASES.length;
  const lastSetId = lastSetFrom(data);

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

/* Карточки: самооценка «знал / ещё раз». Просмотрено = known + again > 0,
   mastery не начисляется и на другие бакеты не влияет. */
export const explanationPhraseCardsProgress = (map) => {
  const data = map && typeof map === "object" ? map : {};
  const records = data.cards && typeof data.cards === "object" ? data.cards : {};

  let viewedCount = 0;
  let known = 0;
  let again = 0;

  for (const phrase of EXPLANATION_PHRASES) {
    const record = records[phrase.id];
    if (!record) continue;
    known += countRecord(record, "known");
    again += countRecord(record, "again");
    if (viewed(record)) viewedCount += 1;
  }

  const sets = EXPLANATION_PHRASE_SETS.map((set) => {
    const total = set.phraseIds.length;
    const done = set.phraseIds.filter((id) => viewed(records[id])).length;
    const setKnown = set.phraseIds.filter((id) => countRecord(records[id], "known") > 0).length;
    return {
      id: set.id,
      title: set.title,
      order: set.order,
      total,
      viewed: done,
      known: setKnown,
      status: setStatus(done, total),
    };
  });

  const total = EXPLANATION_PHRASES.length;
  const lastSetId = lastSetFrom(data);

  return {
    total,
    viewed: viewedCount,
    known,
    again,
    lastSetId,
    sets,
    continueSetId: explanationPhraseContinueSetId(sets, lastSetId),
  };
};

/* Разминка: только точность. Статус считается по отвеченным, но в панели
   mastery не показывается и на «Ситуации» не влияет. */
export const explanationPhraseWarmupProgress = (map) => {
  const data = map && typeof map === "object" ? map : {};
  const records = data.warmup && typeof data.warmup === "object" ? data.warmup : {};

  let answeredCount = 0;
  let ok = 0;
  let bad = 0;

  for (const phrase of EXPLANATION_PHRASES) {
    const record = records[phrase.id];
    if (!record) continue;
    ok += countRecord(record, "ok");
    bad += countRecord(record, "bad");
    if (answered(record)) answeredCount += 1;
  }

  const sets = EXPLANATION_PHRASE_SETS.map((set) => {
    const total = set.phraseIds.length;
    const done = set.phraseIds.filter((id) => answered(records[id])).length;
    let setOk = 0;
    let setBad = 0;
    for (const id of set.phraseIds) {
      setOk += countRecord(records[id], "ok");
      setBad += countRecord(records[id], "bad");
    }
    return {
      id: set.id,
      title: set.title,
      order: set.order,
      total,
      answered: done,
      ok: setOk,
      bad: setBad,
      accuracy: setOk + setBad > 0 ? setOk / (setOk + setBad) : null,
      status: setStatus(done, total),
    };
  });

  const total = EXPLANATION_PHRASES.length;
  const lastSetId = lastSetFrom(data);

  return {
    total,
    answered: answeredCount,
    ok,
    bad,
    accuracy: ok + bad > 0 ? ok / (ok + bad) : null,
    lastSetId,
    sets,
    continueSetId: explanationPhraseContinueSetId(sets, lastSetId),
  };
};

export const explanationPhraseProgressByMode = (mode, map) => {
  const value = normalizeExplanationPhraseMode(mode);
  if (value === "cards") return explanationPhraseCardsProgress(map);
  if (value === "warmup") return explanationPhraseWarmupProgress(map);
  return explanationPhraseProgress(map);
};

/* Сводка тестовых сессий (ситуации и разминка): тот же shape, что у
   терминов. */
export const explanationPhraseSummary = (answers) => {
  const list = Array.isArray(answers) ? answers : [];
  const correct = list.filter((answer) => answer && answer.ok).length;
  const skipped = list.filter((answer) => answer && answer.skipped).length;
  const wrong = list.filter((answer) => answer && !answer.ok && !answer.skipped).length;
  return { total: list.length, correct, wrong, skipped };
};

/* Сводка карточек: «Знал X из M» без ошибок и пропусков. */
export const explanationPhraseCardSummary = (answers) => {
  const list = Array.isArray(answers) ? answers : [];
  const known = list.filter((answer) => answer && answer.known).length;
  const again = list.filter((answer) => answer && answer.known === false).length;
  return { total: list.length, known, again };
};

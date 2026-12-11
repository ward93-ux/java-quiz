/* Вкладка «Фразы»: контент 59/11/7 и 59 ситуаций, вопросы «Ситуации»,
   карточки, разминка, три прогресса, отдельный ключ v2 и миграция v1.
   Запуск: node tests/explanation-phrase.test.mjs */

import { readFileSync } from "node:fs";

import {
  EXPLANATION_PHRASES,
  EXPLANATION_PHRASE_GROUPS,
  EXPLANATION_PHRASE_SETS,
  EXPLANATION_PHRASE_SITUATIONS,
} from "../js/explanation-phrase-content.js";
import {
  EXPLANATION_PHRASE_MODES,
  explanationPhraseCardQueue,
  explanationPhraseCardSummary,
  explanationPhraseCardsProgress,
  explanationPhraseContinueSetId,
  explanationPhraseGroup,
  explanationPhraseModeTitle,
  explanationPhraseNextSetId,
  explanationPhraseOptions,
  explanationPhraseProgress,
  explanationPhraseProgressByMode,
  explanationPhraseQuestion,
  explanationPhraseSet,
  explanationPhraseSetPhrases,
  explanationPhraseSetQueue,
  explanationPhraseSetSituationQueue,
  explanationPhraseSituation,
  explanationPhraseSituationQuestion,
  explanationPhraseSummary,
  explanationPhraseWarmupProgress,
  normalizeExplanationPhraseMode,
} from "../js/explanation-phrase-state.js";
import {
  SCHEMA_VERSION,
  clearAll,
  clearExplanationPhrase,
  explanationPhraseCardRecord,
  explanationPhraseLastSet,
  explanationPhraseSituationRecord,
  explanationPhraseWarmupRecord,
  explanationRecord,
  loadExplanation,
  loadExplanationPhrase,
  saveExplanationPhrase,
  snapshot,
} from "../js/storage.js";
import { createExplanationPhraseFlow } from "../js/explanation-phrase-flow.js";
/* Флаг preview живёт в модуле explanation-state.js, а flow импортирует его
   с ?v=<версия>. Если импортировать без того же ?v, Node создаст второй
   экземпляр модуля и setExplanationPreview не подействует на флоу. Поэтому
   версию берём из index.html — её обновляет bump.mjs, — а не хардкодим. */
const APP_VERSION = (() => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const match = html.match(/class="footer__version"[^>]*>([\d.]+)</);
  if (!match) throw new Error("не нашёл версию в подвале index.html");
  return match[1];
})();
const { setExplanationPreview } = await import(`../js/explanation-state.js?v=${APP_VERSION}`);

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

/* ---------- localStorage-мок ---------- */

const local = new Map();
globalThis.localStorage = {
  getItem: (key) => (local.has(key) ? local.get(key) : null),
  setItem: (key, value) => local.set(key, String(value)),
  removeItem: (key) => local.delete(key),
  clear: () => local.clear(),
};

const reset = () => local.clear();

const PHRASE_KEY = "java-quiz.explanation-phrase.v2";
const LEGACY_KEY = "java-quiz.explanation-phrase.v1";
const TERMS_KEY = "java-quiz.explanation.v1";
const CODE_KEY = "java-quiz.explanation-code.v1";
const EXAMS_KEY = "java-quiz.exams.v1";

/* Детерминированный ГПСЧ, чтобы перемешивание было воспроизводимым. */
const seeded = (seed = 1) => {
  let state = seed % 2147483647;
  if (state <= 0) state += 2147483646;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
};

const PHRASE_BY_ID = new Map(EXPLANATION_PHRASES.map((phrase) => [phrase.id, phrase]));
const GROUP_TITLES = new Set(EXPLANATION_PHRASE_GROUPS.map((group) => group.title));

/* Карта соседних групп — та же, что в state-модуле, продублирована в тесте
   намеренно: тест проверяет правило, а не реализацию. */
const NEIGHBOR_TITLES = {
  "phrase-group-01": ["Методы", "Вызов методов", "Модификаторы и ключевые слова"],
  "phrase-group-02": ["Модификаторы и ключевые слова"],
  "phrase-group-03": ["Параметры и аргументы", "Вызов методов"],
  "phrase-group-04": ["Вызов методов"],
  "phrase-group-05": ["Завершение программы"],
};

/* Тот же keyword-guard, что в state-модуле: тест проверяет правило. */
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

const sharedKeyword = (left, right) => {
  const a = String(left || "").toLowerCase();
  const b = String(right || "").toLowerCase();
  for (const token of KEYWORD_TOKENS) {
    const pattern = new RegExp(`(^|[^a-z0-9])${token}([^a-z0-9]|$)`);
    if (pattern.test(a) && pattern.test(b)) return token;
  }
  for (const stem of KEYWORD_STEMS) {
    if (a.includes(stem) && b.includes(stem)) return stem;
  }
  return null;
};

/* ---------- Контент ---------- */

test("контент: ровно 59 фраз, 11 групп, 7 сессий", () => {
  assert(EXPLANATION_PHRASES.length === 59, `фраз ${EXPLANATION_PHRASES.length}`);
  assert(EXPLANATION_PHRASE_GROUPS.length === 11, `групп ${EXPLANATION_PHRASE_GROUPS.length}`);
  assert(EXPLANATION_PHRASE_SETS.length === 7, `сессий ${EXPLANATION_PHRASE_SETS.length}`);
});

test("контент: сессии 9/9/9/8/8/8/8, каждая фраза ровно в одной", () => {
  const sizes = EXPLANATION_PHRASE_SETS.map((set) => set.phraseIds.length);
  assert(sizes.join(",") === "9,9,9,8,8,8,8", `размеры ${sizes.join(",")}`);
  assert(sizes.reduce((total, size) => total + size, 0) === 59, "сумма не 59");

  const seen = new Set();
  for (const [index, set] of EXPLANATION_PHRASE_SETS.entries()) {
    assert(set.id === `phrase-set-${index + 1}`, `${set.id}: id`);
    assert(set.title === `Сессия ${index + 1}`, `${set.id}: title ${set.title}`);
    assert(set.order === index + 1, `${set.id}: order`);
    for (const id of set.phraseIds) {
      assert(!seen.has(id), `${id}: фраза в двух сессиях`);
      seen.add(id);
    }
  }
  assert(seen.size === 59, `покрытие ${seen.size}`);
});

test("контент: id и sourceIndex уникальны и покрывают 1…59", () => {
  const ids = new Set(EXPLANATION_PHRASES.map((phrase) => phrase.id));
  const indexes = new Set(EXPLANATION_PHRASES.map((phrase) => phrase.sourceIndex));
  assert(ids.size === 59, `id ${ids.size}`);
  assert(indexes.size === 59, `sourceIndex ${indexes.size}`);
  EXPLANATION_PHRASES.forEach((phrase, index) => {
    assert(phrase.id === `phrase-${String(index + 1).padStart(3, "0")}`, `id ${phrase.id}`);
    assert(phrase.sourceIndex === index + 1, `${phrase.id}: sourceIndex`);
    assert(typeof phrase.text === "string" && phrase.text.trim().length > 5, `${phrase.id}: пустой текст`);
  });
});

test("контент: ситуации — 59 записей 1:1 к фразам с их группами", () => {
  assert(EXPLANATION_PHRASE_SITUATIONS.length === 59, `ситуаций ${EXPLANATION_PHRASE_SITUATIONS.length}`);
  const ids = new Set();
  const texts = new Set();
  for (const entry of EXPLANATION_PHRASE_SITUATIONS) {
    const phrase = PHRASE_BY_ID.get(entry.phraseId);
    assert(phrase, `${entry.phraseId}: фразы нет`);
    assert(!ids.has(entry.phraseId), `${entry.phraseId}: ситуация дважды`);
    ids.add(entry.phraseId);
    assert(entry.groupId === phrase.groupId, `${entry.phraseId}: groupId ${entry.groupId} ≠ ${phrase.groupId}`);
    assert(typeof entry.situation === "string" && entry.situation.trim().length > 10, `${entry.phraseId}: пустая ситуация`);
    assert(!texts.has(entry.situation), `${entry.phraseId}: ситуация дублируется`);
    texts.add(entry.situation);
  }
  assert(ids.size === 59, `покрытие ${ids.size}`);
});

test("контент: ситуации дословно из источника", () => {
  assert(
    explanationPhraseSituation("phrase-001").situation === "Нужно начать объявление нового класса и назвать его.",
    "phrase-001"
  );
  assert(
    explanationPhraseSituation("phrase-027").situation === "Нужно описать, как вызвать метод у объекта или класса.",
    "phrase-027"
  );
  assert(
    explanationPhraseSituation("phrase-059").situation === "Нужно указать, что это последняя инструкция метода main.",
    "phrase-059"
  );
  assert(explanationPhraseSituation("phrase-999") === null, "чужая ситуация");
});

test("контент: тексты и названия групп уникальны, все 11 групп непусты", () => {
  const texts = new Set(EXPLANATION_PHRASES.map((phrase) => phrase.text));
  const titles = new Set(EXPLANATION_PHRASE_GROUPS.map((group) => group.title));
  assert(texts.size === 59, `уникальных текстов ${texts.size}`);
  assert(titles.size === 11, `уникальных названий ${titles.size}`);
});

/* ---------- Режимы ---------- */

test("режимы: два UI-режима, «Ситуации» по умолчанию, legacy warmup → situations", () => {
  assert(EXPLANATION_PHRASE_MODES.length === 2, `режимов ${EXPLANATION_PHRASE_MODES.length}`);
  assert(
    EXPLANATION_PHRASE_MODES.map((mode) => mode.id).join(",") === "situations,cards",
    "id режимов"
  );
  assert(
    EXPLANATION_PHRASE_MODES.map((mode) => mode.title).join(",") === "Ситуации,Карточки",
    "названия"
  );
  assert(!EXPLANATION_PHRASE_MODES.some((mode) => mode.id === "warmup"), "warmup остался в UI");
  assert(normalizeExplanationPhraseMode("cards") === "cards", "cards");
  assert(normalizeExplanationPhraseMode("warmup") === "situations", "legacy warmup");
  assert(normalizeExplanationPhraseMode("unknown") === "situations", "fallback");
  assert(normalizeExplanationPhraseMode(undefined) === "situations", "undefined");
  assert(explanationPhraseModeTitle("cards") === "Карточки", "title cards");
  assert(explanationPhraseModeTitle("nope") === "Ситуации", "title fallback");
});

/* ---------- Доступ к контенту ---------- */

test("доступ: группа, сессия и фразы сессии по id", () => {
  assert(explanationPhraseGroup("phrase-group-01").title === "Начало программы", "группа");
  assert(explanationPhraseSet("phrase-set-2").title === "Сессия 2", "сессия");
  assert(
    explanationPhraseSetPhrases("phrase-set-1").map((phrase) => phrase.id).join(",") ===
      "phrase-001,phrase-008,phrase-015,phrase-022,phrase-029,phrase-036,phrase-043,phrase-050,phrase-057",
    "состав сессии"
  );
  assert(explanationPhraseSetPhrases("phrase-set-99").length === 0, "чужая сессия");
  assert(explanationPhraseGroup("phrase-group-99") === null, "чужая группа");
  assert(explanationPhraseSet("phrase-set-99") === null, "чужая сессия");
});

test("сессии: следующая по кругу, чужая — первая", () => {
  assert(explanationPhraseNextSetId("phrase-set-1") === "phrase-set-2", "set-1");
  assert(explanationPhraseNextSetId("phrase-set-7") === "phrase-set-1", "set-7");
  assert(explanationPhraseNextSetId("phrase-set-99") === "phrase-set-1", "чужая");
});

/* ---------- Вопрос «Ситуации» ---------- */

test("ситуации: 4 уникальные реальные фразы, верная одна", () => {
  for (const phrase of EXPLANATION_PHRASES) {
    for (let seed = 1; seed <= 20; seed += 1) {
      const question = explanationPhraseSituationQuestion(phrase, seeded(seed));
      assert(question, `${phrase.id}: null`);
      assert(question.mode === "situations", `${phrase.id}: mode`);
      assert(question.phraseId === phrase.id, "phraseId");
      assert(
        question.situation === explanationPhraseSituation(phrase.id).situation,
        `${phrase.id}: ситуация потеряна`
      );
      assert(question.prompt === "Какая фраза подходит к ситуации?", question.prompt);
      assert(question.options.length === 4, `${phrase.id} seed ${seed}: вариантов ${question.options.length}`);
      assert(new Set(question.options.map((option) => option.phraseId)).size === 4, `${phrase.id}: дубли id`);
      assert(new Set(question.options.map((option) => option.text)).size === 4, `${phrase.id}: дубли текстов`);
      assert(question.options.filter((option) => option.ok).length === 1, `${phrase.id}: верных не один`);
      assert(question.options[question.correctIndex].text === phrase.text, `${phrase.id}: верный вариант не фраза`);
      assert(question.groupTitle === explanationPhraseGroup(phrase.groupId).title, `${phrase.id}: группа`);
      for (const option of question.options) {
        const item = PHRASE_BY_ID.get(option.phraseId);
        assert(item, `${phrase.id}: вариант вне контента`);
        assert(option.text === item.text, `${phrase.id}: текст варианта потерян`);
      }
    }
  }
});

test("ситуации: дистракторы — другие группы и не соседи", () => {
  for (const phrase of EXPLANATION_PHRASES) {
    const blockedTitles = new Set(NEIGHBOR_TITLES[phrase.groupId] || []);
    for (let seed = 1; seed <= 20; seed += 1) {
      const question = explanationPhraseSituationQuestion(phrase, seeded(seed));
      for (const option of question.options) {
        if (option.ok) continue;
        const item = PHRASE_BY_ID.get(option.phraseId);
        assert(item.groupId !== phrase.groupId, `${phrase.id}: дистрактор из группы ответа`);
        const title = explanationPhraseGroup(item.groupId).title;
        assert(!blockedTitles.has(title), `${phrase.id}: сосед «${title}»`);
      }
    }
  }
});

test("ситуации: дистракторы без общего Java-ключевого слова", () => {
  for (const phrase of EXPLANATION_PHRASES) {
    for (let seed = 1; seed <= 20; seed += 1) {
      const question = explanationPhraseSituationQuestion(phrase, seeded(seed));
      for (const option of question.options) {
        if (option.ok) continue;
        const item = PHRASE_BY_ID.get(option.phraseId);
        const shared = sharedKeyword(phrase.text, item.text);
        assert(!shared, `${phrase.id} / ${item.id}: общий термин «${shared}»`);
      }
    }
  }
});

test("ситуации: seeded random воспроизводим", () => {
  const phrase = EXPLANATION_PHRASES[0];
  const first = explanationPhraseSituationQuestion(phrase, seeded(3));
  const second = explanationPhraseSituationQuestion(phrase, seeded(3));
  assert(
    first.options.map((option) => option.phraseId).join("|") ===
      second.options.map((option) => option.phraseId).join("|"),
    "seed не воспроизводится"
  );
  assert(explanationPhraseSituationQuestion(null) === null, "null-фраза");
});

test("ситуации: фиксированный порядок сессии", () => {
  for (const set of EXPLANATION_PHRASE_SETS) {
    const expected = set.phraseIds.join(",");
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const queue = explanationPhraseSetSituationQueue(set.id);
      assert(queue.length === set.phraseIds.length, `${set.id}: вопросов ${queue.length}`);
      assert(queue.map((question) => question.phraseId).join(",") === expected, `${set.id}: порядок сбит`);
      assert(queue.every((question) => question.mode === "situations"), `${set.id}: mode`);
    }
  }
  assert(explanationPhraseSetSituationQueue("phrase-set-99").length === 0, "чужая очередь");
});

/* ---------- Карточки ---------- */

test("карточки: 59 карточек с ситуацией и группой, порядок сессии", () => {
  let total = 0;
  for (const set of EXPLANATION_PHRASE_SETS) {
    const queue = explanationPhraseCardQueue(set.id);
    assert(queue.length === set.phraseIds.length, `${set.id}: карточек ${queue.length}`);
    assert(
      queue.map((card) => card.phraseId).join(",") === set.phraseIds.join(","),
      `${set.id}: порядок`
    );
    for (const card of queue) {
      const phrase = PHRASE_BY_ID.get(card.phraseId);
      assert(phrase, `${card.phraseId}: фразы нет`);
      assert(card.text === phrase.text, `${card.phraseId}: текст`);
      assert(card.situation === explanationPhraseSituation(card.phraseId).situation, `${card.phraseId}: ситуация`);
      assert(card.groupTitle === explanationPhraseGroup(phrase.groupId).title, `${card.phraseId}: группа`);
    }
    total += queue.length;
  }
  assert(total === 59, `карточек ${total}`);
  assert(explanationPhraseCardQueue("phrase-set-99").length === 0, "чужая очередь");
});

/* ---------- Разминка ---------- */

test("разминка: прежний вопрос «к какой группе относится фраза»", () => {
  for (const phrase of EXPLANATION_PHRASES) {
    for (let seed = 1; seed <= 20; seed += 1) {
      const question = explanationPhraseQuestion(phrase, EXPLANATION_PHRASE_GROUPS, seeded(seed));
      assert(question.mode === "warmup", `${phrase.id}: mode`);
      assert(question.prompt === "К какой группе относится фраза?", question.prompt);
      assert(question.phraseId === phrase.id, "phraseId");
      assert(question.text === phrase.text, "текст фразы");
      assert(question.options.length === 4, `${phrase.id}: вариантов ${question.options.length}`);
      assert(question.options.filter((option) => option.ok).length === 1, `${phrase.id}: верных не один`);
      assert(new Set(question.options.map((option) => option.text)).size === 4, `${phrase.id}: дубли`);
      assert(question.options[question.correctIndex].text === question.groupTitle, `${phrase.id}: верный не группа`);
      assert(GROUP_TITLES.has(question.groupTitle), `${phrase.id}: группы нет в контенте`);
      const blocked = new Set(NEIGHBOR_TITLES[phrase.groupId] || []);
      for (const option of question.options) {
        assert(GROUP_TITLES.has(option.text), `${phrase.id}: вариант вне групп`);
        if (option.ok) continue;
        assert(!blocked.has(option.text), `${phrase.id}: сосед «${option.text}»`);
      }
    }
  }
});

test("разминка: очередь сессии — фиксированный порядок фраз", () => {
  for (const set of EXPLANATION_PHRASE_SETS) {
    const queue = explanationPhraseSetQueue(set.id);
    assert(queue.length === set.phraseIds.length, `${set.id}: вопросов ${queue.length}`);
    assert(queue.map((question) => question.phraseId).join(",") === set.phraseIds.join(","), `${set.id}: порядок`);
  }
  assert(explanationPhraseSetQueue("phrase-set-99").length === 0, "чужая очередь");
  assert(explanationPhraseOptions(EXPLANATION_PHRASES[0], EXPLANATION_PHRASE_GROUPS, seeded(3)).length === 4, "опции");
});

/* ---------- Прогрев: три прогресса ---------- */

test("ситуации-прогресс: пустой — 0/59 и семь сессий не начаты", () => {
  const progress = explanationPhraseProgress({ situations: {} });
  assert(progress.overall === 0 && progress.total === 59, `${progress.overall}/${progress.total}`);
  assert(progress.accuracy === null, "точность без ответов");
  assert(progress.sets.length === 7, `сессий ${progress.sets.length}`);
  assert(progress.sets.every((set) => set.status === "none"), "сессия не «не начата»");
  assert(progress.continueSetId === "phrase-set-1", `продолжение ${progress.continueSetId}`);
});

test("ситуации-прогресс: mastery только при ok > 0, статусы сессий", () => {
  const situations = {
    "phrase-001": { ok: 1, bad: 0 },
    "phrase-008": { ok: 0, bad: 3 },
    ...Object.fromEntries(
      ["phrase-015", "phrase-022", "phrase-029", "phrase-036", "phrase-043", "phrase-050", "phrase-057"].map((id) => [
        id,
        { ok: 2, bad: 1 },
      ])
    ),
  };
  const progress = explanationPhraseProgress({ situations });
  assert(progress.overall === 8, `освоено ${progress.overall}`);
  assert(progress.sets[0].mastered === 8 && progress.sets[0].status === "progress", "статус сессии");
  assert(progress.sets[1].status === "none", "чужая сессия тронута");
  assert(progress.ok === 15 && progress.bad === 10, `ok=${progress.ok}, bad=${progress.bad}`);
});

test("ситуации-прогресс: сессия закрыта при всех ok > 0, чужой lastSetId", () => {
  const situations = Object.fromEntries(
    EXPLANATION_PHRASE_SETS[0].phraseIds.map((id) => [id, { ok: 1, bad: 2 }])
  );
  const progress = explanationPhraseProgress({ situations, lastSetId: "phrase-set-1" });
  assert(progress.sets[0].status === "done", "сессия не закрыта");
  assert(progress.continueSetId === "phrase-set-2", `продолжение ${progress.continueSetId}`);
  assert(explanationPhraseProgress({ situations: {}, lastSetId: "set-1" }).lastSetId === null, "чужой lastSetId");
});

test("карточки-прогресс: просмотрено, знал и статусы без mastery", () => {
  const cards = {
    "phrase-001": { known: 2, again: 0 },
    "phrase-008": { known: 0, again: 3 },
  };
  const progress = explanationPhraseCardsProgress({ cards });
  assert(progress.viewed === 2 && progress.known === 2 && progress.again === 3, JSON.stringify(progress).slice(0, 80));
  assert(progress.total === 59, `total ${progress.total}`);
  assert(progress.sets[0].viewed === 2 && progress.sets[0].known === 1, "сессия 1");
  assert(progress.sets[0].status === "progress", "статус");
  assert(progress.sets[1].status === "none", "чужая сессия");
  assert(explanationPhraseCardsProgress({ cards: {} }).continueSetId === "phrase-set-1", "продолжение");
});

test("разминка-прогресс: только отвечено и точность, без mastery", () => {
  const warmup = {
    "phrase-001": { ok: 3, bad: 1 },
    "phrase-008": { ok: 0, bad: 2 },
  };
  const progress = explanationPhraseWarmupProgress({ warmup });
  assert(progress.answered === 2, `отвечено ${progress.answered}`);
  assert(progress.ok === 3 && progress.bad === 3, `ok=${progress.ok}, bad=${progress.bad}`);
  assert(progress.accuracy === 0.5, `точность ${progress.accuracy}`);
  assert(progress.sets[0].answered === 2 && progress.sets[0].accuracy === 0.5, "сессия 1");
  assert(progress.sets[0].status === "progress", "статус");
  assert(progress.total === 59, `total ${progress.total}`);
});

test("прогресс по режиму: выбор калькулятора и общий lastSetId", () => {
  const data = {
    situations: { "phrase-001": { ok: 1, bad: 0 } },
    cards: { "phrase-002": { known: 1, again: 0 } },
    warmup: { "phrase-003": { ok: 1, bad: 1 } },
    lastSetId: "phrase-set-2",
  };
  assert(explanationPhraseProgressByMode("situations", data).overall === 1, "situations");
  assert(explanationPhraseProgressByMode("cards", data).viewed === 1, "cards");
  assert(explanationPhraseProgressByMode("warmup", data).overall === 1, "legacy warmup → situations");
  assert(explanationPhraseProgressByMode("unknown", data).overall === 1, "fallback");
  /* Legacy-бакет разминки остаётся данными, но UI-калькулятор его не отдаёт. */
  assert(explanationPhraseWarmupProgress(data).answered === 1, "warmup progress");
  assert(explanationPhraseProgressByMode("cards", data).lastSetId === "phrase-set-2", "lastSetId");
});

test("продолжение: lastSetId, затем первая незакрытая, затем первая", () => {
  const sets = [
    { id: "phrase-set-1", status: "done" },
    { id: "phrase-set-2", status: "progress" },
    { id: "phrase-set-3", status: "none" },
  ];
  assert(explanationPhraseContinueSetId(sets, "phrase-set-2") === "phrase-set-2", "не взял lastSetId");
  assert(explanationPhraseContinueSetId(sets, "phrase-set-1") === "phrase-set-2", "не взял первую незакрытую");
  assert(explanationPhraseContinueSetId(sets, "phrase-set-99") === "phrase-set-2", "чужой lastSetId");
  assert(
    explanationPhraseContinueSetId([{ id: "phrase-set-1", status: "done" }], "phrase-set-1") === "phrase-set-1",
    "не взял первую при всех закрытых"
  );
});

test("сводки: верно/ошибки/пропуски и «Знал X из M»", () => {
  const summary = explanationPhraseSummary([{ ok: true }, { ok: false }, { skipped: true }, null]);
  assert(
    summary.total === 4 && summary.correct === 1 && summary.wrong === 1 && summary.skipped === 1,
    JSON.stringify(summary)
  );
  const cards = explanationPhraseCardSummary([{ known: true }, { known: false }, { known: true }]);
  assert(cards.total === 3 && cards.known === 2 && cards.again === 1, JSON.stringify(cards));
});

/* ---------- Storage: v2 и миграция ---------- */

test("storage: записи трёх бакетов монотонно суммируются", () => {
  reset();
  explanationPhraseSituationRecord("phrase-001", true);
  explanationPhraseSituationRecord("phrase-001", true);
  explanationPhraseSituationRecord("phrase-001", false);
  explanationPhraseCardRecord("phrase-002", true);
  explanationPhraseCardRecord("phrase-002", false);
  explanationPhraseCardRecord("phrase-002", false);
  explanationPhraseWarmupRecord("phrase-003", false);
  explanationPhraseWarmupRecord("phrase-003", true);

  const data = loadExplanationPhrase();
  assert(data.v === 2, `v=${data.v}`);
  const situation = data.situations["phrase-001"];
  const card = data.cards["phrase-002"];
  const warmup = data.warmup["phrase-003"];
  assert(situation.ok === 2 && situation.bad === 1, JSON.stringify(situation));
  assert(card.known === 1 && card.again === 2, JSON.stringify(card));
  assert(warmup.ok === 1 && warmup.bad === 1, JSON.stringify(warmup));
  assert(situation.lastAt > 0 && card.lastAt > 0 && warmup.lastAt > 0, "нет отметок времени");
  assert(local.get(LEGACY_KEY) === undefined, "v1 создан без миграции");
});

test("storage: lastSetId только из известных сессий", () => {
  reset();
  explanationPhraseLastSet("phrase-set-2");
  assert(loadExplanationPhrase().lastSetId === "phrase-set-2", "lastSetId не записался");
  explanationPhraseLastSet("phrase-set-99");
  assert(loadExplanationPhrase().lastSetId === "phrase-set-2", "чужая сессия затёрла lastSetId");
});

test("storage: миграция v1→v2 без записи, идемпотентно и без потери v1", () => {
  reset();
  local.set(
    LEGACY_KEY,
    JSON.stringify({
      v: 1,
      phrases: {
        "phrase-001": { ok: 2, bad: 1, lastAt: 111 },
        "phrase-008": { ok: 1, bad: 0, lastAt: 222 },
        "phrase-999": { ok: 5 },
      },
      lastSetId: "phrase-set-2",
      updatedAt: 333,
    })
  );
  const legacyBefore = local.get(LEGACY_KEY);

  const loaded = loadExplanationPhrase();
  assert(loaded.situations["phrase-001"].ok === 2, "ok не перенесён");
  assert(loaded.situations["phrase-001"].bad === 1, "bad не перенесён");
  assert(loaded.situations["phrase-008"].ok === 1, "ok 008");
  assert(!loaded.situations["phrase-999"], "чужая фраза перенесена");
  assert(loaded.lastSetId === "phrase-set-2", `lastSetId ${loaded.lastSetId}`);
  assert(Object.keys(loaded.cards).length === 0 && Object.keys(loaded.warmup).length === 0, "чужие бакеты");
  assert(local.get(PHRASE_KEY) === undefined, "load записал v2");
  assert(local.get(LEGACY_KEY) === legacyBefore, "v1 изменился при чтении");

  explanationPhraseSituationRecord("phrase-015", true);
  const migrated = JSON.parse(local.get(PHRASE_KEY));
  assert(migrated.v === 2, "v2 не создан");
  assert(migrated.situations["phrase-001"].ok === 2, "миграция потеряна");
  assert(migrated.situations["phrase-015"].ok === 1, "новая запись потеряна");
  assert(migrated.lastSetId === "phrase-set-2", "lastSetId потерян");
  assert(local.get(LEGACY_KEY) === legacyBefore, "v1 удалён или изменён");

  explanationPhraseCardRecord("phrase-016", true);
  const repeated = JSON.parse(local.get(PHRASE_KEY));
  assert(repeated.situations["phrase-001"].ok === 2, `повторная миграция: ${repeated.situations["phrase-001"].ok}`);
  assert(Object.keys(repeated.situations).length === 3, `ситуаций ${Object.keys(repeated.situations).length}`);
});

test("storage: без v1 — пустой прогресс; битый JSON и чужой v не валят", () => {
  reset();
  assert(Object.keys(loadExplanationPhrase().situations).length === 0, "пустой без v1");
  local.set(PHRASE_KEY, "{не json");
  assert(Object.keys(loadExplanationPhrase().situations).length === 0, "битый JSON не пуст");
  local.set(PHRASE_KEY, JSON.stringify({ v: 3, situations: { "phrase-001": { ok: 3 } } }));
  assert(Object.keys(loadExplanationPhrase().situations).length === 0, "чужой v не пуст");
  local.set(PHRASE_KEY, JSON.stringify(null));
  assert(Object.keys(loadExplanationPhrase().situations).length === 0, "null не пуст");
});

test("storage: неизвестные id игнорируются и вычищаются", () => {
  reset();
  local.set(
    PHRASE_KEY,
    JSON.stringify({
      v: 2,
      situations: { "phrase-001": { ok: 1 }, "phrase-999": { ok: 5 } },
      cards: { "phrase-999": { known: 2 } },
      warmup: { "phrase-999": { ok: 2 } },
    })
  );
  const data = loadExplanationPhrase();
  assert(!data.situations["phrase-999"], "неизвестная фраза прочитана");
  saveExplanationPhrase(data);
  const saved = JSON.parse(local.get(PHRASE_KEY));
  assert(!saved.situations["phrase-999"], "неизвестная ситуация не вычищена");
  assert(Object.keys(saved.cards).length === 0 && Object.keys(saved.warmup).length === 0, "чужие бакеты");
});

test("storage: числа клэмпятся, пустые записи вычищаются", () => {
  reset();
  local.set(
    PHRASE_KEY,
    JSON.stringify({
      v: 2,
      situations: {
        "phrase-001": { ok: 999999999, bad: -5 },
        "phrase-002": { ok: 0, bad: 0 },
      },
      cards: { "phrase-003": { known: 0, again: 0 } },
      warmup: { "phrase-004": { ok: 1000001, bad: 0 } },
    })
  );
  const data = loadExplanationPhrase();
  assert(data.situations["phrase-001"].ok === 1000000, `ok=${data.situations["phrase-001"].ok}`);
  assert(data.situations["phrase-001"].bad === 0, `bad=${data.situations["phrase-001"].bad}`);
  assert(!data.situations["phrase-002"], "пустая запись не вычищена");
  assert(!data.cards["phrase-003"], "пустая карточка не вычищена");
  assert(data.warmup["phrase-004"].ok === 1000000, "warmup clamp");
});

test("storage: бакеты независимы, схема 4 и фразы в снимке", () => {
  reset();
  explanationPhraseSituationRecord("phrase-001", true);
  const situationsOnly = JSON.stringify(loadExplanationPhrase().situations);
  explanationPhraseCardRecord("phrase-002", true);
  assert(JSON.stringify(loadExplanationPhrase().situations) === situationsOnly, "карточка изменила ситуации");
  const cardsOnly = JSON.stringify(loadExplanationPhrase().cards);
  explanationPhraseWarmupRecord("phrase-003", false);
  assert(JSON.stringify(loadExplanationPhrase().cards) === cardsOnly, "разминка изменила карточки");

  const cloud = snapshot();
  assert(SCHEMA_VERSION === 4, `SCHEMA_VERSION=${SCHEMA_VERSION}`);
  assert(cloud.explanationPhrase && cloud.explanationPhrase.situations["phrase-001"].ok === 1, "фразы не попали в снимок");
  assert(cloud.theory && cloud.theory.v === 1, "теория не попала в снимок");
  assert(Object.keys(cloud).length === 16, `ключей снимка ${Object.keys(cloud).length}`);
});

test("storage: фразы не трогают explanation.v1 и код, но обновляют updated", () => {
  reset();
  explanationRecord("term-001", true);
  explanationRecord("term-002", false);
  const termsBefore = local.get(TERMS_KEY);
  local.set(CODE_KEY, JSON.stringify({ v: 1, exercises: { "code-01": { ok: 1 } }, lastSetId: null }));
  const codeBefore = local.get(CODE_KEY);
  explanationPhraseSituationRecord("phrase-002", true);
  local.set("java-quiz.updated.v1", "12345");
  local.set("java-quiz.v1", JSON.stringify({ topics: {}, attempts: 4, correct: 3 }));

  explanationPhraseCardRecord("phrase-003", true);
  explanationPhraseWarmupRecord("phrase-004", true);
  explanationPhraseLastSet("phrase-set-1");

  assert(local.get(TERMS_KEY) === termsBefore, "explanation.v1 изменился");
  assert(local.get(CODE_KEY) === codeBefore, "explanation-code.v1 изменился");
  assert(Number(local.get("java-quiz.updated.v1")) > 12345, "updated.v1 не обновился");
  assert(loadExplanation().terms["term-001"].ok === 1, "термины потерялись");
  assert(loadExplanationPhrase().lastSetId === "phrase-set-1", "прогресс фраз не записался");
});

test("storage: clearAll удаляет v1 и v2, clearExplanationPhrase — только фразы", () => {
  reset();
  explanationRecord("term-001", true);
  local.set(CODE_KEY, JSON.stringify({ v: 1, exercises: { "code-01": { ok: 1 } }, lastSetId: null }));
  local.set(
    LEGACY_KEY,
    JSON.stringify({ v: 1, phrases: { "phrase-001": { ok: 2 } }, lastSetId: "phrase-set-1" })
  );
  explanationPhraseSituationRecord("phrase-003", true);
  explanationPhraseLastSet("phrase-set-1");

  clearExplanationPhrase();
  assert(local.get(PHRASE_KEY) === undefined, "ключ v2 остался после clearExplanationPhrase");
  assert(local.get(LEGACY_KEY) === undefined, "ключ v1 остался после clearExplanationPhrase");
  assert(local.get(TERMS_KEY) !== undefined, "clearExplanationPhrase удалил термины");
  assert(local.get(CODE_KEY) !== undefined, "clearExplanationPhrase удалил код");

  explanationPhraseSituationRecord("phrase-003", true);
  local.set(
    LEGACY_KEY,
    JSON.stringify({ v: 1, phrases: { "phrase-001": { ok: 2 } }, lastSetId: "phrase-set-1" })
  );
  clearAll();
  assert(local.get(PHRASE_KEY) === undefined, "ключ v2 остался после clearAll");
  assert(local.get(LEGACY_KEY) === undefined, "ключ v1 остался после clearAll");
  assert(local.get(TERMS_KEY) === undefined, "ключ терминов остался после clearAll");
  assert(local.get(CODE_KEY) === undefined, "ключ кода остался после clearAll");
  assert(loadExplanationPhrase().lastSetId === null, "lastSetId не сброшен");
});

test("storage: запись фраз шлёт событие облака", () => {
  reset();
  let events = 0;
  globalThis.document = {
    dispatchEvent: () => {
      events += 1;
    },
  };
  explanationPhraseSituationRecord("phrase-004", true);
  explanationPhraseCardRecord("phrase-005", true);
  explanationPhraseWarmupRecord("phrase-006", true);
  explanationPhraseLastSet("phrase-set-2");
  delete globalThis.document;
  assert(events === 4, `notifyChange сработал ${events} раз`);
});

/* ---------- Flow: preview ничего не пишет ---------- */

const flowHarness = () => {
  globalThis.window = {
    requestAnimationFrame: (callback) => {
      callback();
      return 1;
    },
    scrollTo: () => {},
  };
  globalThis.document = { querySelector: () => null, dispatchEvent: () => {} };
  globalThis.history = {
    state: null,
    length: 1,
    calls: [],
    pushState(state, title) {
      this.state = state;
      this.calls.push({ method: "pushState", state });
      this.length += 1;
    },
    replaceState(state, title) {
      this.state = state;
      this.calls.push({ method: "replaceState", state });
    },
    back() {
      this.state = { screen: "explanation-section", section: "phrases", mode: "situations" };
    },
  };
  const state = {
    screen: "explanation-section",
    explanationSection: "phrases",
    explanationPhraseMode: "situations",
  };
  const flow = createExplanationPhraseFlow({
    state,
    render: () => {},
    announce: () => {},
  });
  return { state, flow };
};

const teardownFlow = () => {
  delete globalThis.window;
  delete globalThis.document;
  delete globalThis.history;
};

test("flow: ситуации и карточки пишут свой бакет, warmup через UI недоступен", () => {
  reset();
  local.set(EXAMS_KEY, JSON.stringify({ 3: 75 }));
  setExplanationPreview(false);
  const { state, flow } = flowHarness();
  try {
    flow.startSession("phrase-set-1", "situations");
    assert(state.screen === "explanation-phrase-session", "экран сессии");
    assert(state.explanationSection === "phrases", "раздел сессии");
    assert(state.explanationPhraseQueue[0].mode === "situations", "очередь ситуаций");
    flow.selectOption(0);
    flow.selectOption(state.explanationPhraseQueue[0].correctIndex);
    flow.checkAnswer();
    assert(loadExplanationPhrase().situations["phrase-001"].ok === 1, "situations не записаны");

    flow.startSession("phrase-set-1", "cards");
    assert(state.explanationPhraseQueue[0].situation, "карточка без ситуации");
    flow.revealCard();
    assert(state.explanationPhraseRevealed === true, "эталон не открыт");
    flow.cardKnown();
    assert(loadExplanationPhrase().cards["phrase-001"].known === 1, "cards не записаны");
    assert(loadExplanationPhrase().situations["phrase-001"].ok === 1, "cards тронули situations");
    assert(!loadExplanationPhrase().warmup || !loadExplanationPhrase().warmup["phrase-001"], "UI записал warmup");

    /* legacy-режим нормализуется в ситуации, а не открывает разминку */
    flow.startSession("phrase-set-1", "warmup");
    assert(state.explanationPhraseMode === "situations", "warmup не нормализован");
    assert(state.explanationPhraseQueue[0].mode === "situations", "открылась разминка");
  } finally {
    teardownFlow();
  }
});

test("flow: переключение режима — только replaceState", () => {
  reset();
  local.set(EXAMS_KEY, JSON.stringify({ 3: 75 }));
  setExplanationPreview(false);
  const { state, flow } = flowHarness();
  try {
    state.screen = "explanation-section";
    state.explanationSection = "phrases";
    globalThis.history.state = { screen: "explanation-section", section: "phrases", mode: "situations" };
    flow.setMode("cards");
    assert(state.explanationPhraseMode === "cards", "режим не переключился");
    const last = globalThis.history.calls[globalThis.history.calls.length - 1];
    assert(last.method === "replaceState", `метод ${last.method}`);
    assert(last.state.screen === "explanation-section" && last.state.section === "phrases", "раздел в history");
    assert(last.state.mode === "cards", "mode в history");
    assert(local.get(PHRASE_KEY) === undefined, "переключение создало ключ");
    flow.setMode("unknown");
    assert(state.explanationPhraseMode === "situations", "fallback режима");
  } finally {
    teardownFlow();
  }
});

test("flow: preview не создаёт v1/v2 ни в одном режиме", () => {
  reset();
  setExplanationPreview(true);
  const { state, flow } = flowHarness();
  try {
    flow.startSession("phrase-set-1", "situations");
    flow.selectOption(0);
    flow.selectOption(state.explanationPhraseQueue[0].correctIndex);
    flow.checkAnswer();
    assert(local.get(PHRASE_KEY) === undefined, "situations создали ключ");
    assert(local.get(LEGACY_KEY) === undefined, "situations создали v1");

    flow.startSession("phrase-set-1", "cards");
    flow.revealCard();
    flow.cardKnown();
    flow.cardAgain();
    assert(local.get(PHRASE_KEY) === undefined, "cards создали ключ");

    /* legacy warmup не открывает отдельный режим и не создаёт warmup-бакет */
    flow.startSession("phrase-set-1", "warmup");
    flow.selectOption(state.explanationPhraseQueue[0].correctIndex);
    flow.checkAnswer();
    assert(state.explanationPhraseMode === "situations", "warmup не нормализован");
    assert(local.get(PHRASE_KEY) === undefined, "warmup создали ключ");
    assert(loadExplanationPhrase().lastSetId === null, "lastSetId записан в preview");
  } finally {
    setExplanationPreview(false);
    teardownFlow();
  }
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

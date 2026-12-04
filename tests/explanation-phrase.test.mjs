/* Вкладка «Фразы»: контент 59/11/7, вопрос, очереди, прогресс и отдельный
   storage-ключ. Запуск: node tests/explanation-phrase.test.mjs */

import {
  EXPLANATION_PHRASES,
  EXPLANATION_PHRASE_GROUPS,
  EXPLANATION_PHRASE_SETS,
} from "../js/explanation-phrase-content.js";
import {
  explanationPhraseContinueSetId,
  explanationPhraseGroup,
  explanationPhraseNextSetId,
  explanationPhraseOptions,
  explanationPhraseProgress,
  explanationPhraseQuestion,
  explanationPhraseSet,
  explanationPhraseSetPhrases,
  explanationPhraseSetQueue,
  explanationPhraseSummary,
} from "../js/explanation-phrase-state.js";
import {
  SCHEMA_VERSION,
  clearAll,
  clearExplanationPhrase,
  explanationPhraseLastSet,
  explanationPhraseRecord,
  explanationRecord,
  loadExplanation,
  loadExplanationPhrase,
  saveExplanationPhrase,
  snapshot,
} from "../js/storage.js";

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

const PHRASE_KEY = "java-quiz.explanation-phrase.v1";
const TERMS_KEY = "java-quiz.explanation.v1";
const CODE_KEY = "java-quiz.explanation-code.v1";

/* Детерминированный ГПСЧ, чтобы перемешивание было воспроизводимым. */
const seeded = (seed = 1) => {
  let state = seed % 2147483647;
  if (state <= 0) state += 2147483646;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
};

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

test("контент: сессии нарезаны по (sourceIndex − 1) mod 7", () => {
  for (const [index, set] of EXPLANATION_PHRASE_SETS.entries()) {
    const expected = EXPLANATION_PHRASES.filter((phrase) => (phrase.sourceIndex - 1) % 7 === index).map(
      (phrase) => phrase.id
    );
    assert(set.phraseIds.join(",") === expected.join(","), `${set.id}: состав`);
  }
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

test("контент: тексты и названия групп уникальны, все 11 групп непусты", () => {
  const texts = new Set(EXPLANATION_PHRASES.map((phrase) => phrase.text));
  const titles = new Set(EXPLANATION_PHRASE_GROUPS.map((group) => group.title));
  assert(texts.size === 59, `уникальных текстов ${texts.size}`);
  assert(titles.size === 11, `уникальных названий ${titles.size}`);

  const covered = new Set();
  for (const [index, group] of EXPLANATION_PHRASE_GROUPS.entries()) {
    assert(group.id === `phrase-group-${String(index + 1).padStart(2, "0")}`, `${group.id}: id`);
    assert(group.order === index + 1, `${group.id}: order`);
    assert(group.phraseIds.length > 0, `${group.id}: пустая группа`);
    for (const id of group.phraseIds) {
      const phrase = EXPLANATION_PHRASES.find((item) => item.id === id);
      assert(phrase && phrase.groupId === group.id, `${id}: группа`);
      covered.add(id);
    }
  }
  assert(covered.size === 59, `покрытие групп ${covered.size}`);
});

test("контент: тексты с «…» и тире перенесены дословно", () => {
  assert(EXPLANATION_PHRASES[0].text === "Я создаю новый класс с именем …", EXPLANATION_PHRASES[0].text);
  assert(
    EXPLANATION_PHRASES[49].text === "public — доступ отовсюду",
    EXPLANATION_PHRASES[49].text
  );
  assert(
    EXPLANATION_PHRASES[58].text === "Это последняя инструкция метода main",
    EXPLANATION_PHRASES[58].text
  );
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

/* ---------- Вопрос ---------- */

test("вопрос: 4 уникальных варианта, ровно один верный", () => {
  for (const phrase of EXPLANATION_PHRASES) {
    for (let seed = 1; seed <= 25; seed += 1) {
      const question = explanationPhraseQuestion(phrase, EXPLANATION_PHRASE_GROUPS, seeded(seed));
      assert(question.prompt === "К какой группе относится фраза?", question.prompt);
      assert(question.phraseId === phrase.id, "phraseId");
      assert(question.text === phrase.text, "текст фразы потерян");
      assert(question.options.length === 4, `${phrase.id} seed ${seed}: вариантов ${question.options.length}`);
      assert(question.options.filter((option) => option.ok).length === 1, `${phrase.id}: верных не один`);
      assert(new Set(question.options.map((option) => option.text)).size === 4, `${phrase.id}: дубли`);
      assert(
        question.options[question.correctIndex].text === question.groupTitle,
        `${phrase.id}: верный вариант не группа`
      );
      assert(GROUP_TITLES.has(question.groupTitle), `${phrase.id}: группы нет в контенте`);
    }
  }
});

test("вопрос: дистракторы — названия реальных групп, соседи исключены", () => {
  for (const phrase of EXPLANATION_PHRASES) {
    const blocked = new Set(NEIGHBOR_TITLES[phrase.groupId] || []);
    for (let seed = 1; seed <= 25; seed += 1) {
      const question = explanationPhraseQuestion(phrase, EXPLANATION_PHRASE_GROUPS, seeded(seed));
      for (const option of question.options) {
        assert(GROUP_TITLES.has(option.text), `${phrase.id}: вариант вне групп`);
        if (option.ok) continue;
        assert(!blocked.has(option.text), `${phrase.id}: сосед «${option.text}» в дистракторах`);
      }
    }
  }
});

test("вопрос: seeded random воспроизводим", () => {
  const phrase = EXPLANATION_PHRASES[0];
  const first = explanationPhraseQuestion(phrase, EXPLANATION_PHRASE_GROUPS, seeded(3));
  const second = explanationPhraseQuestion(phrase, EXPLANATION_PHRASE_GROUPS, seeded(3));
  assert(
    first.options.map((option) => option.text).join("|") === second.options.map((option) => option.text).join("|"),
    "seed не воспроизводится"
  );
  assert(explanationPhraseOptions(phrase, EXPLANATION_PHRASE_GROUPS, seeded(3)).length === 4, "вариантов не 4");
});

test("вопрос: нехватка кандидатов не добавляет синтетику и не дублирует группу", () => {
  const phrase = EXPLANATION_PHRASES[0];
  for (let seed = 1; seed <= 25; seed += 1) {
    const options = explanationPhraseOptions(phrase, EXPLANATION_PHRASE_GROUPS, seeded(seed));
    assert(options.length === 4, `вариантов ${options.length}`);
    assert(options.every((option) => GROUP_TITLES.has(option.text)), "синтетический вариант");
    assert(new Set(options.map((option) => option.text)).size === 4, "дубль варианта");
  }
});

/* ---------- Очереди ---------- */

test("очередь: фиксированный порядок сессии, без перемешивания", () => {
  for (const set of EXPLANATION_PHRASE_SETS) {
    const expected = set.phraseIds.join(",");
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const queue = explanationPhraseSetQueue(set.id);
      assert(queue.length === set.phraseIds.length, `${set.id}: вопросов ${queue.length}`);
      assert(queue.map((question) => question.phraseId).join(",") === expected, `${set.id}: порядок сбит`);
    }
  }
  assert(explanationPhraseSetQueue("phrase-set-99").length === 0, "чужая очередь");
});

/* ---------- Прогресс ---------- */

test("прогресс: пустой ключ — 0/59 и семь сессий не начаты", () => {
  const progress = explanationPhraseProgress({ phrases: {} });
  assert(progress.overall === 0 && progress.total === 59, `${progress.overall}/${progress.total}`);
  assert(progress.accuracy === null, "точность без ответов");
  assert(progress.sets.length === 7, `сессий ${progress.sets.length}`);
  assert(progress.sets.every((set) => set.status === "none"), "сессия не «не начата»");
  assert(progress.continueSetId === "phrase-set-1", `продолжение ${progress.continueSetId}`);
});

test("прогресс: mastered только при ok > 0, статусы сессий", () => {
  const phrases = {
    "phrase-001": { ok: 1, bad: 0 },
    "phrase-008": { ok: 0, bad: 3 },
    ...Object.fromEntries(
      ["phrase-015", "phrase-022", "phrase-029", "phrase-036", "phrase-043", "phrase-050", "phrase-057"].map((id) => [
        id,
        { ok: 2, bad: 1 },
      ])
    ),
  };
  const progress = explanationPhraseProgress({ phrases });
  assert(progress.overall === 8, `освоено ${progress.overall}`);
  assert(progress.sets[0].mastered === 8 && progress.sets[0].status === "progress", "статус сессии");
  assert(progress.sets[1].status === "none", "чужая сессия тронута");
});

test("прогресс: сессия закрыта при всех ok > 0", () => {
  const phrases = Object.fromEntries(
    EXPLANATION_PHRASE_SETS[0].phraseIds.map((id) => [id, { ok: 1, bad: 2 }])
  );
  const progress = explanationPhraseProgress({ phrases, lastSetId: "phrase-set-1" });
  assert(progress.sets[0].status === "done", "сессия не закрыта");
  assert(progress.continueSetId === "phrase-set-2", `продолжение ${progress.continueSetId}`);
});

test("прогресс: чужой lastSetId не подставляется", () => {
  const progress = explanationPhraseProgress({ phrases: {}, lastSetId: "set-1" });
  assert(progress.lastSetId === null, `lastSetId ${progress.lastSetId}`);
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

test("сводка сессии: верно, ошибки и пропуски", () => {
  const summary = explanationPhraseSummary([{ ok: true }, { ok: false }, { skipped: true }, null]);
  assert(
    summary.total === 4 && summary.correct === 1 && summary.wrong === 1 && summary.skipped === 1,
    JSON.stringify(summary)
  );
});

/* ---------- Storage ---------- */

test("storage: запись ok/bad монотонно суммируется", () => {
  reset();
  explanationPhraseRecord("phrase-001", true);
  explanationPhraseRecord("phrase-001", true);
  explanationPhraseRecord("phrase-001", false);
  const record = loadExplanationPhrase().phrases["phrase-001"];
  assert(record.ok === 2 && record.bad === 1, JSON.stringify(record));
  assert(record.lastAt > 0, "нет отметки времени");
});

test("storage: lastSetId только из известных сессий", () => {
  reset();
  explanationPhraseLastSet("phrase-set-2");
  assert(loadExplanationPhrase().lastSetId === "phrase-set-2", "lastSetId не записался");
  explanationPhraseLastSet("phrase-set-99");
  assert(loadExplanationPhrase().lastSetId === "phrase-set-2", "чужая сессия затёрла lastSetId");
});

test("storage: неизвестные phraseId игнорируются и вычищаются", () => {
  reset();
  local.set(PHRASE_KEY, JSON.stringify({ v: 1, phrases: { "phrase-001": { ok: 1 }, "phrase-999": { ok: 5 } } }));
  assert(!loadExplanationPhrase().phrases["phrase-999"], "неизвестная фраза прочитана");
  saveExplanationPhrase(loadExplanationPhrase());
  assert(!JSON.parse(local.get(PHRASE_KEY)).phrases["phrase-999"], "неизвестная фраза не вычищена");
});

test("storage: битый JSON и чужой v дают пустой прогресс", () => {
  reset();
  local.set(PHRASE_KEY, "{не json");
  assert(Object.keys(loadExplanationPhrase().phrases).length === 0, "битый JSON не пуст");
  local.set(PHRASE_KEY, JSON.stringify({ v: 2, phrases: { "phrase-001": { ok: 3 } } }));
  assert(Object.keys(loadExplanationPhrase().phrases).length === 0, "чужой v не пуст");
  local.set(PHRASE_KEY, JSON.stringify(null));
  assert(Object.keys(loadExplanationPhrase().phrases).length === 0, "null не пуст");
});

test("storage: числа клэмпятся, пустые записи вычищаются", () => {
  reset();
  local.set(
    PHRASE_KEY,
    JSON.stringify({
      v: 1,
      phrases: { "phrase-001": { ok: 999999999, bad: -5 }, "phrase-002": { ok: 0, bad: 0 } },
    })
  );
  const data = loadExplanationPhrase();
  assert(data.phrases["phrase-001"].ok === 1000000, `ok=${data.phrases["phrase-001"].ok}`);
  assert(data.phrases["phrase-001"].bad === 0, `bad=${data.phrases["phrase-001"].bad}`);
  assert(!data.phrases["phrase-002"], "пустая запись не вычищена");
});

test("storage: схема остаётся 3, фразы вне облачного снимка", () => {
  reset();
  explanationPhraseRecord("phrase-001", true);
  const cloud = snapshot();
  assert(SCHEMA_VERSION === 3, `SCHEMA_VERSION=${SCHEMA_VERSION}`);
  assert(!("explanationPhrase" in cloud), "фразы попали в снимок");
  assert(!JSON.stringify(cloud).includes("phrase-001"), "фраза в снимке");
  assert(!JSON.stringify(cloud).includes("начинается выполнение"), "текст фразы в снимке");
  assert(Object.keys(cloud).length === 9, `ключей снимка ${Object.keys(cloud).length}`);
});

test("storage: сессия фраз не трогает explanation.v1, код и updated", () => {
  reset();
  explanationRecord("term-001", true);
  explanationRecord("term-002", false);
  const termsBefore = local.get(TERMS_KEY);
  local.set(CODE_KEY, JSON.stringify({ v: 1, exercises: { "code-01": { ok: 1 } }, lastSetId: null }));
  const codeBefore = local.get(CODE_KEY);
  explanationPhraseRecord("phrase-002", true);
  local.set("java-quiz.updated.v1", "12345");
  local.set("java-quiz.v1", JSON.stringify({ topics: {}, attempts: 4, correct: 3 }));

  explanationPhraseRecord("phrase-003", true);
  explanationPhraseLastSet("phrase-set-1");

  assert(local.get(TERMS_KEY) === termsBefore, "explanation.v1 изменился");
  assert(local.get(CODE_KEY) === codeBefore, "explanation-code.v1 изменился");
  assert(local.get("java-quiz.updated.v1") === "12345", "updated.v1 изменился");
  assert(loadExplanation().terms["term-001"].ok === 1, "термины потерялись");
  assert(loadExplanationPhrase().lastSetId === "phrase-set-1", "прогресс фраз не записался");
});

test("storage: clearAll удаляет все три ключа, clearExplanationPhrase — только фразы", () => {
  reset();
  explanationRecord("term-001", true);
  local.set(CODE_KEY, JSON.stringify({ v: 1, exercises: { "code-01": { ok: 1 } }, lastSetId: null }));
  explanationPhraseRecord("phrase-003", true);
  explanationPhraseLastSet("phrase-set-1");

  clearExplanationPhrase();
  assert(local.get(PHRASE_KEY) === undefined, "ключ фраз остался после clearExplanationPhrase");
  assert(local.get(TERMS_KEY) !== undefined, "clearExplanationPhrase удалил термины");
  assert(local.get(CODE_KEY) !== undefined, "clearExplanationPhrase удалил код");

  explanationPhraseRecord("phrase-003", true);
  clearAll();
  assert(local.get(PHRASE_KEY) === undefined, "ключ фраз остался после clearAll");
  assert(local.get(TERMS_KEY) === undefined, "ключ терминов остался после clearAll");
  assert(local.get(CODE_KEY) === undefined, "ключ кода остался после clearAll");
  assert(loadExplanationPhrase().lastSetId === null, "lastSetId не сброшен");
});

test("storage: запись фраз не шлёт notifyChange", () => {
  reset();
  let events = 0;
  globalThis.document = {
    dispatchEvent: () => {
      events += 1;
    },
  };
  explanationPhraseRecord("phrase-004", true);
  explanationPhraseLastSet("phrase-set-2");
  delete globalThis.document;
  assert(events === 0, `notifyChange сработал ${events} раз`);
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

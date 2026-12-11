/* «Разбор»: контент 95/10, вопросы, прогресс и отдельный storage-ключ.
   Запуск: node tests/explanation.test.mjs */

import {
  EXPLANATION_SETS,
  EXPLANATION_TERMS,
} from "../js/explanation-content.js";
import {
  explanationContinueSetId,
  explanationMixedQueue,
  explanationOptions,
  explanationProgress,
  explanationQuestion,
  explanationSetQueue,
  explanationSetTerms,
  explanationSummary,
  explanationUnlocked,
} from "../js/explanation-state.js";
import {
  SCHEMA_VERSION,
  clearAll,
  explanationLastSet,
  explanationRecord,
  loadExamBest,
  loadExplanation,
  saveExamBest,
  saveExplanation,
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

const EXPLANATION_KEY = "java-quiz.explanation.v1";

/* Детерминированный ГПСЧ, чтобы перемешивание было воспроизводимым. */
const seeded = (seed = 1) => {
  let state = seed % 2147483647;
  if (state <= 0) state += 2147483646;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
};

const normalize = (text) => String(text || "").replace(/\s+/g, " ").trim().toLowerCase();

/* ---------- Контент ---------- */

test("контент: 95 терминов и 10 наборов", () => {
  assert(EXPLANATION_TERMS.length === 95, `терминов ${EXPLANATION_TERMS.length}`);
  assert(EXPLANATION_SETS.length === 10, `наборов ${EXPLANATION_SETS.length}`);
});

test("контент: в каждом наборе 9–10 терминов, сумма 95", () => {
  const sizes = EXPLANATION_SETS.map((set) => set.termIds.length);
  assert(sizes.every((size) => size >= 9 && size <= 10), `размеры ${sizes.join(",")}`);
  assert(sizes.reduce((sum, size) => sum + size, 0) === 95, `сумма ${sizes.reduce((a, b) => a + b, 0)}`);
});

test("контент: каждый термин ровно в одном наборе", () => {
  const seen = new Map();
  for (const set of EXPLANATION_SETS) {
    for (const id of set.termIds) {
      assert(!seen.has(id), `${id} встречается в ${seen.get(id)} и ${set.id}`);
      seen.set(id, set.id);
    }
  }
  assert(seen.size === 95, `покрытие ${seen.size}`);
  for (const term of EXPLANATION_TERMS) {
    assert(seen.get(term.id) === term.setId, `${term.id}: setId=${term.setId}, набор=${seen.get(term.id)}`);
  }
});

test("контент: id и sourceIndex уникальны и стабильны", () => {
  const ids = new Set(EXPLANATION_TERMS.map((term) => term.id));
  const source = new Set(EXPLANATION_TERMS.map((term) => term.sourceIndex));
  assert(ids.size === 95 && source.size === 95, `id=${ids.size}, sourceIndex=${source.size}`);
  assert([...source].sort((a, b) => a - b).join(",") === Array.from({ length: 95 }, (_, i) => i + 1).join(","), "sourceIndex не 1..95");
});

test("контент: названия и определения уникальны", () => {
  const titles = new Map();
  const definitions = new Map();
  for (const term of EXPLANATION_TERMS) {
    const title = normalize(term.title);
    const definition = normalize(term.definition);
    assert(!titles.has(title), `${term.id}: дубль названия с ${titles.get(title)}`);
    assert(!definitions.has(definition), `${term.id}: дубль определения с ${definitions.get(definition)}`);
    titles.set(title, term.id);
    definitions.set(definition, term.id);
    assert(term.definition.length >= 12, `${term.id}: слишком короткое определение`);
    assert(/^[«A-ZА-ЯЁ0-9&]/.test(term.definition), `${term.id}: определение без заглавной`);
    assert(/[.!?]$/.test(term.definition), `${term.id}: нет точки в конце`);
  }
});

test("контент: термины в наборе не имеют пар с почти одинаковыми определениями", () => {
  const tokens = (text) => new Set(normalize(text).split(/[^a-zа-яё0-9]+/i).filter(Boolean));
  for (const set of EXPLANATION_SETS) {
    const terms = set.termIds.map((id) => EXPLANATION_TERMS.find((term) => term.id === id));
    for (let i = 0; i < terms.length; i += 1) {
      for (let j = i + 1; j < terms.length; j += 1) {
        const left = tokens(terms[i].definition);
        const right = tokens(terms[j].definition);
        let shared = 0;
        for (const token of left) if (right.has(token)) shared += 1;
        const jaccard = shared / (left.size + right.size - shared);
        assert(jaccard <= 0.8, `${set.id}: ${terms[i].id} и ${terms[j].id} похожи на ${jaccard.toFixed(2)}`);
      }
    }
  }
});

/* ---------- Гейт ---------- */

test("гейт: 74 закрыт, 75 и 100 открыты", () => {
  assert(explanationUnlocked({ "3": 74 }) === false, "74 открыло разбор");
  assert(explanationUnlocked({ "3": 75 }) === true, "75 не открыло разбор");
  assert(explanationUnlocked({ "3": 100 }) === true, "100 не открыло разбор");
});

test("гейт: строки, пустой и отсутствующий экзамен", () => {
  assert(explanationUnlocked({ "3": "75" }) === true, "строковый best не учитывается");
  assert(explanationUnlocked({ "3": 0 }) === false, "0 открыл разбор");
  assert(explanationUnlocked({}) === false, "пустой exams открыл разбор");
  assert(explanationUnlocked(null) === false, "null открыл разбор");
  assert(explanationUnlocked({ "4": 100 }) === false, "чужой экзамен открыл разбор");
});

/* ---------- Вопросы ---------- */

test("вопрос: 4 варианта, ровно один верный, все тексты разные", () => {
  for (const set of EXPLANATION_SETS) {
    const pool = explanationSetTerms(set.id);
    for (const term of pool) {
      const random = seeded(term.sourceIndex + 7);
      const question = explanationQuestion(term, pool, random);
      assert(question.options.length === 4, `${term.id}: вариантов ${question.options.length}`);
      assert(question.options.filter((option) => option.ok).length === 1, `${term.id}: верных не один`);
      assert(new Set(question.options.map((option) => option.text)).size === 4, `${term.id}: дубли вариантов`);
      assert(question.options[question.correctIndex].text === term.definition, `${term.id}: верный вариант не определение`);
      assert(question.prompt.includes(term.title), `${term.id}: промпт без термина`);
    }
  }
});

test("вопрос: дистракторы из того же набора", () => {
  for (const set of EXPLANATION_SETS) {
    const pool = explanationSetTerms(set.id);
    const definitions = new Set(pool.map((term) => term.definition));
    for (const term of pool) {
      const question = explanationQuestion(term, pool, seeded(44));
      for (const option of question.options) {
        assert(definitions.has(option.text), `${term.id}: дистрактор не из набора`);
      }
    }
  }
});

test("вопрос: близкие определения не попадают в один вопрос", () => {
  const pool = explanationSetTerms("set-4");
  const term = pool.find((item) => item.id === "term-034");
  for (let seed = 1; seed <= 30; seed += 1) {
    const options = explanationOptions(term, pool, seeded(seed));
    assert(options.length === 4 && new Set(options.map((option) => option.text)).size === 4, `seed ${seed}`);
  }
});

test("смешанная сессия: 10 случайных из 95, 4 уникальных варианта, 1 верный", () => {
  const allDefinitions = new Set(EXPLANATION_TERMS.map((term) => term.definition));
  for (let seed = 1; seed <= 20; seed += 1) {
    const queue = explanationMixedQueue(loadExplanation(), seeded(seed));
    assert(queue.length === 10, `seed ${seed}: терминов ${queue.length}`);
    assert(new Set(queue.map((item) => item.termId)).size === 10, `seed ${seed}: дубли терминов`);
    for (const question of queue) {
      assert(question.options.length === 4, "не 4 варианта");
      assert(question.options.filter((option) => option.ok).length === 1, "верных не один");
      assert(new Set(question.options.map((option) => option.text)).size === 4, "дубли вариантов");
      for (const option of question.options) assert(allDefinitions.has(option.text), "дистрактор вне 95");
    }
  }
});

test("очередь набора: все термины набора, сначала неотвеченные", () => {
  reset();
  explanationRecord("term-020", true);
  const queue = explanationSetQueue("set-3", loadExplanation(), seeded(5));
  assert(queue.length === 10, `вопросов ${queue.length}`);
  assert(queue[queue.length - 1].termId === "term-020", "освоенный термин не в конце");
});

test("сводка сессии: верно, ошибки и пропуски", () => {
  const summary = explanationSummary([{ ok: true }, { ok: false }, { skipped: true }, null]);
  assert(summary.total === 4 && summary.correct === 1 && summary.wrong === 1 && summary.skipped === 1, JSON.stringify(summary));
});

/* ---------- Прогресс ---------- */

test("прогресс: пустой ключ — 0/95", () => {
  const progress = explanationProgress({ terms: {} });
  assert(progress.overall === 0 && progress.total === 95, `${progress.overall}/${progress.total}`);
  assert(progress.accuracy === null, "точность без ответов");
  assert(progress.sets.every((set) => set.status === "none"), "набор не «не начат»");
});

test("прогресс: mastered только при ok > 0, статусы наборов", () => {
  const progress = explanationProgress({
    terms: {
      "term-001": { ok: 1, bad: 0 },
      "term-002": { ok: 0, bad: 3 },
      ...Object.fromEntries(EXPLANATION_SETS[0].termIds.slice(2).map((id) => [id, { ok: 2, bad: 1 }])),
    },
  });
  assert(progress.overall === 8, `освоено ${progress.overall}`);
  assert(progress.sets[0].mastered === 8 && progress.sets[0].status === "progress", "статус набора");
  assert(progress.sets[1].status === "none", "чужой набор тронут");
  assert(Math.abs(progress.accuracy - 15 / 25) < 1e-9, `точность ${progress.accuracy}`);
});

test("прогресс: набор закрыт при всех ok > 0", () => {
  const terms = Object.fromEntries(EXPLANATION_SETS[0].termIds.map((id) => [id, { ok: 1, bad: 2 }]));
  const progress = explanationProgress({ terms, lastSetId: "set-1" });
  assert(progress.sets[0].status === "done", "набор не закрыт");
  assert(progress.continueSetId === "set-2", `продолжение ${progress.continueSetId}`);
});

test("продолжение: lastSetId, затем первый незакрытый, затем первый", () => {
  const sets = [
    { id: "set-1", status: "done" },
    { id: "set-2", status: "progress" },
    { id: "set-3", status: "none" },
  ];
  assert(explanationContinueSetId(sets, "set-2") === "set-2", "не взял lastSetId");
  assert(explanationContinueSetId(sets, "set-1") === "set-2", "не взял первый незакрытый");
  assert(
    explanationContinueSetId([{ id: "set-1", status: "done" }], "set-1") === "set-1",
    "не взял первый при всех закрытых"
  );
});

/* ---------- Storage ---------- */

test("storage: схема 4, объяснение входит в snapshot", () => {
  reset();
  explanationRecord("term-001", true);
  const cloud = snapshot();
  assert(SCHEMA_VERSION === 4, `SCHEMA_VERSION=${SCHEMA_VERSION}`);
  assert(cloud.explanation && cloud.explanation.terms["term-001"].ok === 1, "объяснение не попало в снимок");
  assert(cloud.theory && cloud.theory.v === 1, "теория не попала в снимок");
  assert(Object.keys(cloud).length === 16, `ключей снимка ${Object.keys(cloud).length}`);
});

test("storage: запись ok/bad монотонно суммируется", () => {
  reset();
  explanationRecord("term-001", true);
  explanationRecord("term-001", true);
  explanationRecord("term-001", false);
  const record = loadExplanation().terms["term-001"];
  assert(record.ok === 2 && record.bad === 1, JSON.stringify(record));
  assert(record.lastAt > 0, "нет отметки времени");
});

test("storage: lastSetId только из известных наборов", () => {
  reset();
  explanationLastSet("set-4");
  assert(loadExplanation().lastSetId === "set-4", "lastSetId не записался");
  explanationLastSet("set-99");
  assert(loadExplanation().lastSetId === "set-4", "чужой набор затёр lastSetId");
});

test("storage: неизвестные termId игнорируются и вычищаются", () => {
  reset();
  local.set(EXPLANATION_KEY, JSON.stringify({ v: 1, terms: { "term-001": { ok: 1 }, "term-999": { ok: 5 } } }));
  assert(!loadExplanation().terms["term-999"], "неизвестный термин прочитан");
  saveExplanation(loadExplanation());
  assert(!JSON.parse(local.get(EXPLANATION_KEY)).terms["term-999"], "неизвестный термин не вычищен");
});

test("storage: битый JSON и чужой v дают пустой прогресс", () => {
  reset();
  local.set(EXPLANATION_KEY, "{не json");
  assert(Object.keys(loadExplanation().terms).length === 0, "битый JSON не пуст");
  local.set(EXPLANATION_KEY, JSON.stringify({ v: 2, terms: { "term-001": { ok: 3 } } }));
  assert(Object.keys(loadExplanation().terms).length === 0, "чужой v не пуст");
  local.set(EXPLANATION_KEY, JSON.stringify(null));
  assert(Object.keys(loadExplanation().terms).length === 0, "null не пуст");
});

test("storage: числа клэмпятся", () => {
  reset();
  local.set(
    EXPLANATION_KEY,
    JSON.stringify({ v: 1, terms: { "term-001": { ok: 999999999, bad: -5 }, "term-002": { ok: 0, bad: 0 } } })
  );
  const data = loadExplanation();
  assert(data.terms["term-001"].ok === 1000000, `ok=${data.terms["term-001"].ok}`);
  assert(data.terms["term-001"].bad === 0, `bad=${data.terms["term-001"].bad}`);
  assert(!data.terms["term-002"], "пустая запись не вычищена");
});

test("storage: запись трогает только объяснение и updated", () => {
  reset();
  local.set("java-quiz.v1", JSON.stringify({ topics: { classes: { best: 80, attempts: 1 } }, attempts: 1, correct: 1 }));
  local.set("java-quiz.srs.v1", JSON.stringify({ "classes:0": { streak: 1, due: 1, seen: 1 } }));
  local.set("java-quiz.updated.v1", "12345");
  const before = new Map([...local.entries()].filter(([key]) => key !== EXPLANATION_KEY && key !== "java-quiz.updated.v1"));

  explanationRecord("term-001", true);
  explanationLastSet("set-2");

  for (const [key, value] of before) {
    assert(local.get(key) === value, `ключ ${key} изменился`);
  }
  assert(Number(local.get("java-quiz.updated.v1")) > 12345, "updated.v1 не обновился");
});

test("storage: clearAll удаляет explanation-ключ и экзамены", () => {
  reset();
  saveExamBest(3, 75);
  explanationRecord("term-001", true);
  explanationLastSet("set-1");
  assert(loadExamBest()["3"] === 75, "экзамен не сохранился");
  clearAll();
  assert(local.get(EXPLANATION_KEY) === undefined, "explanation-ключ остался");
  assert(local.get("java-quiz.exams.v1") === undefined, "экзамены остались");
  assert(loadExplanation().lastSetId === null, "lastSetId не сброшен");
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

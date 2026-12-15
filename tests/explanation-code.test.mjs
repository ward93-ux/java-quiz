/* Вкладка «Код»: контент 15/3/5, вопрос, очереди, прогресс и отдельный
   storage-ключ. Запуск: node tests/explanation-code.test.mjs */

import {
  EXPLANATION_CODE_EXERCISES,
  EXPLANATION_CODE_SETS,
} from "../js/explanation-code-content.js";
import {
  explanationCodeContinueSetId,
  explanationCodeLine,
  explanationCodeLineQuestion,
  explanationCodeLineSetQueue,
  explanationCodeOptions,
  explanationCodeProgress,
  explanationCodeQuestion,
  explanationCodeSetQueue,
  explanationCodeSet,
  explanationCodeSetExercises,
  explanationCodeSummary,
} from "../js/explanation-code-state.js";
import {
  SCHEMA_VERSION,
  clearAll,
  clearExplanationCode,
  explanationCodeLastSet,
  explanationCodeRecord,
  explanationRecord,
  loadExplanation,
  loadExplanationCode,
  saveExplanationCode,
  snapshot,
} from "../js/storage.js";
import { collectCodeChecks } from "../tools/verify-code-content.mjs";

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

const CODE_KEY = "java-quiz.explanation-code.v1";
const TERMS_KEY = "java-quiz.explanation.v1";

/* Детерминированный ГПСЧ, чтобы перемешивание было воспроизводимым. */
const seeded = (seed = 1) => {
  let state = seed % 2147483647;
  if (state <= 0) state += 2147483646;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
};

const EXPECTED_LINE_COUNTS = [6, 6, 6, 6, 6, 6, 6, 6, 6, 5, 6, 5, 6, 6, 6];

const OUTPUT_POOL = new Set(EXPLANATION_CODE_EXERCISES.map((exercise) => exercise.output));

/* ---------- Контент ---------- */

test("контент: 15 сниппетов и 3 сессии по 5", () => {
  assert(EXPLANATION_CODE_EXERCISES.length === 15, `сниппетов ${EXPLANATION_CODE_EXERCISES.length}`);
  assert(EXPLANATION_CODE_SETS.length === 3, `сессий ${EXPLANATION_CODE_SETS.length}`);
  const sizes = EXPLANATION_CODE_SETS.map((set) => set.exerciseIds.length);
  assert(sizes.join(",") === "5,5,5", `размеры ${sizes.join(",")}`);
});

test("контент: сессии строго Q1–Q5, Q6–Q10, Q11–Q15", () => {
  const expected = [
    ["code-01", "code-02", "code-03", "code-04", "code-05"],
    ["code-06", "code-07", "code-08", "code-09", "code-10"],
    ["code-11", "code-12", "code-13", "code-14", "code-15"],
  ];
  EXPLANATION_CODE_SETS.forEach((set, index) => {
    assert(set.id === `code-set-${index + 1}`, `${set.id}: id`);
    assert(set.order === index + 1, `${set.id}: order`);
    assert(set.exerciseIds.join(",") === expected[index].join(","), `${set.id}: состав`);
    for (const id of set.exerciseIds) {
      const exercise = EXPLANATION_CODE_EXERCISES.find((item) => item.id === id);
      assert(exercise && exercise.setId === set.id, `${id}: setId`);
    }
  });
});

test("контент: id, title и sourceIndex стабильны", () => {
  const ids = new Set(EXPLANATION_CODE_EXERCISES.map((exercise) => exercise.id));
  assert(ids.size === 15, `id ${ids.size}`);
  const { items } = collectCodeChecks({
    theory: {},
    topics: [],
    explanation: EXPLANATION_CODE_EXERCISES,
  });
  assert(
    items.filter((item) => item.kind === "exercise-output").length === 15,
    `верификатор видит ${items.length} сниппетов из 15`
  );
  EXPLANATION_CODE_EXERCISES.forEach((exercise, index) => {
    assert(exercise.id === `code-${String(index + 1).padStart(2, "0")}`, `id ${exercise.id}`);
    assert(exercise.title === `Q${index + 1}`, `title ${exercise.title}`);
    assert(exercise.sourceIndex === index + 1, `${exercise.id}: sourceIndex ${exercise.sourceIndex}`);
    assert(typeof exercise.code === "string" && exercise.code.length > 20, `${exercise.id}: нет кода`);
    assert(Array.isArray(exercise.lines) && exercise.lines.length === EXPECTED_LINE_COUNTS[index], `${exercise.id}: lines`);
    assert(exercise.lines.every((line) => typeof line === "string" && line.length > 10), `${exercise.id}: пустая строка разбора`);
  });
});

/* Сам вывод сверяет с JDK tools/verify-code-content.mjs (#138); здесь —
   только форма данных, не зависящая от конкретных Java-значений. */
test("контент: выводы уникальны, непусты и многострочные не склеены", () => {
  const outputs = EXPLANATION_CODE_EXERCISES.map((exercise) => exercise.output);
  assert(new Set(outputs).size === outputs.length, "выводы повторяются");
  assert(
    outputs.every((output) => typeof output === "string" && output.trim().length > 0),
    "пустой вывод"
  );
  assert(
    outputs.some((output) => output.includes("\n")),
    "многострочные выводы склеены в одну строку"
  );
});

test("контент: needsReview только Q8, Q10, Q13", () => {
  const marked = EXPLANATION_CODE_EXERCISES.filter((exercise) => exercise.needsReview).map((exercise) => exercise.id);
  assert(marked.join(",") === "code-08,code-10,code-13", marked.join(","));
});

/* ---------- Строки разбора ---------- */

test("строки: делятся по первому « — », остальное — пояснение", () => {
  const line = explanationCodeLine("System.out.println(q.title); — в консоль выводится Hello.");
  assert(line.code === "System.out.println(q.title);", line.code);
  assert(line.text === "в консоль выводится Hello.", line.text);
});

test("строки: без разделителя весь текст идёт в пояснение (code-09)", () => {
  const exercise = EXPLANATION_CODE_EXERCISES.find((item) => item.id === "code-09");
  const parsed = exercise.lines.map(explanationCodeLine);
  const last = parsed[parsed.length - 1];
  assert(last.code === "", `code=${JSON.stringify(last.code)}`);
  assert(last.text.startsWith("System.out.println(q.sum(1, 2));"), last.text);
  assert(parsed.filter((line) => !line.code).length === 1, "лишние строки без фрагмента");
});

test("строки: каждый сниппет даёт связку «фрагмент — пояснение»", () => {
  for (const exercise of EXPLANATION_CODE_EXERCISES) {
    const lines = exercise.lines.map(explanationCodeLine);
    assert(lines.length === exercise.lines.length, `${exercise.id}: потеря строк`);
    assert(lines.every((line) => line.text.trim().length > 10), `${exercise.id}: пустое пояснение`);
    if (exercise.id !== "code-09") {
      assert(lines.every((line) => line.code.length > 0), `${exercise.id}: нет фрагмента`);
    }
  }
});

/* ---------- Вопрос ---------- */

test("вопрос: 4 варианта, ровно один верный, все тексты разные", () => {
  for (const exercise of EXPLANATION_CODE_EXERCISES) {
    for (let seed = 1; seed <= 25; seed += 1) {
      const question = explanationCodeQuestion(exercise, EXPLANATION_CODE_EXERCISES, seeded(seed));
      assert(question.prompt === "Что выведет этот код?", question.prompt);
      assert(question.exerciseId === exercise.id, "exerciseId");
      assert(question.code === exercise.code, "код потерян");
      assert(question.output === exercise.output, "вывод потерян");
      assert(question.options.length === 4, `${exercise.id} seed ${seed}: вариантов ${question.options.length}`);
      assert(question.options.filter((option) => option.ok).length === 1, `${exercise.id}: верных не один`);
      assert(new Set(question.options.map((option) => option.text)).size === 4, `${exercise.id}: дубли вариантов`);
      assert(question.options[question.correctIndex].text === exercise.output, `${exercise.id}: верный не output`);
    }
  }
});

test("вопрос: дистракторы — только реальные выводы других сниппетов", () => {
  for (const exercise of EXPLANATION_CODE_EXERCISES) {
    const question = explanationCodeQuestion(exercise, EXPLANATION_CODE_EXERCISES, seeded(77));
    for (const option of question.options) {
      assert(OUTPUT_POOL.has(option.text), `${exercise.id}: вариант вне пула`);
    }
    const others = question.options.filter((option) => option.text !== exercise.output);
    assert(others.every((option) => option.ok === false), "чужой вывод помечен верным");
  }
});

test("вопрос: перемешивание воспроизводимо и не ломает верный ответ", () => {
  const exercise = EXPLANATION_CODE_EXERCISES[0];
  const first = explanationCodeQuestion(exercise, EXPLANATION_CODE_EXERCISES, seeded(3));
  const second = explanationCodeQuestion(exercise, EXPLANATION_CODE_EXERCISES, seeded(3));
  assert(first.options.map((option) => option.text).join("|") === second.options.map((option) => option.text).join("|"), "seed не воспроизводится");
  assert(explanationCodeOptions(exercise, EXPLANATION_CODE_EXERCISES, seeded(3)).length === 4, "вариантов не 4");
});

/* ---------- Очереди ---------- */

test("очередь: фиксированный порядок по sourceIndex, без перемешивания", () => {
  for (const [index, set] of EXPLANATION_CODE_SETS.entries()) {
    const expected = set.exerciseIds.join(",");
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const queue = explanationCodeSetQueue(set.id);
      assert(queue.length === 5, `${set.id}: вопросов ${queue.length}`);
      assert(queue.map((question) => question.exerciseId).join(",") === expected, `${set.id}: порядок сбит`);
    }
    assert(index < 3, "лишняя сессия");
  }
});

test("очередь: сниппеты набора доступны по id", () => {
  const exercises = explanationCodeSetExercises("code-set-2");
  assert(exercises.map((exercise) => exercise.id).join(",") === "code-06,code-07,code-08,code-09,code-10", "состав");
  assert(explanationCodeSet("code-set-2").title === "Q6–Q10", "title");
  assert(explanationCodeSetExercises("code-set-99").length === 0, "чужой набор");
  assert(explanationCodeSetQueue("code-set-99").length === 0, "чужая очередь");
});

/* ---------- Прогресс ---------- */

test("прогресс: пустой ключ — 0/15, три сессии не начаты", () => {
  const progress = explanationCodeProgress({ exercises: {} });
  assert(progress.overall === 0 && progress.total === 15, `${progress.overall}/${progress.total}`);
  assert(progress.accuracy === null, "точность без ответов");
  assert(progress.sets.every((set) => set.status === "none"), "сессия не «не начата»");
  assert(progress.continueSetId === "code-set-1", `продолжение ${progress.continueSetId}`);
});

test("прогресс: mastered только при ok > 0, статусы сессий", () => {
  const exercises = {
    "code-01": { ok: 1, bad: 0 },
    "code-02": { ok: 0, bad: 3 },
    ...Object.fromEntries(["code-03", "code-04", "code-05"].map((id) => [id, { ok: 2, bad: 1 }])),
  };
  const progress = explanationCodeProgress({ exercises });
  assert(progress.overall === 4, `освоено ${progress.overall}`);
  assert(progress.ok === 7 && progress.bad === 6, `ok=${progress.ok}, bad=${progress.bad}`);
  assert(Math.abs(progress.accuracy - 7 / 13) < 1e-9, `точность ${progress.accuracy}`);
  assert(progress.sets[0].mastered === 4 && progress.sets[0].status === "progress", "статус сессии");
  assert(progress.sets[1].status === "none", "чужая сессия тронута");
  assert(progress.continueSetId === "code-set-1", `продолжение ${progress.continueSetId}`);
});

test("прогресс: сессия закрыта при всех ok > 0", () => {
  const exercises = Object.fromEntries(
    EXPLANATION_CODE_SETS[0].exerciseIds.map((id) => [id, { ok: 1, bad: 2 }])
  );
  const progress = explanationCodeProgress({ exercises, lastSetId: "code-set-1" });
  assert(progress.sets[0].status === "done", "сессия не закрыта");
  assert(progress.continueSetId === "code-set-2", `продолжение ${progress.continueSetId}`);
});

test("продолжение: lastSetId, затем первый незакрытый, затем первый", () => {
  const sets = [
    { id: "code-set-1", status: "done" },
    { id: "code-set-2", status: "progress" },
    { id: "code-set-3", status: "none" },
  ];
  assert(explanationCodeContinueSetId(sets, "code-set-2") === "code-set-2", "не взял lastSetId");
  assert(explanationCodeContinueSetId(sets, "code-set-1") === "code-set-2", "не взял первый незакрытый");
  assert(explanationCodeContinueSetId(sets, "code-set-99") === "code-set-2", "чужой lastSetId");
  assert(
    explanationCodeContinueSetId([{ id: "code-set-1", status: "done" }], "code-set-1") === "code-set-1",
    "не взял первый при всех закрытых"
  );
});

test("прогресс: чужой lastSetId не подставляется", () => {
  const progress = explanationCodeProgress({ exercises: {}, lastSetId: "set-1" });
  assert(progress.lastSetId === null, `lastSetId ${progress.lastSetId}`);
});

test("сводка сессии: верно, ошибки и пропуски", () => {
  const summary = explanationCodeSummary([{ ok: true }, { ok: false }, { skipped: true }, null]);
  assert(
    summary.total === 4 && summary.correct === 1 && summary.wrong === 1 && summary.skipped === 1,
    JSON.stringify(summary)
  );
});

/* ---------- Storage ---------- */

test("storage: запись ok/bad монотонно суммируется", () => {
  reset();
  explanationCodeRecord("code-01", true);
  explanationCodeRecord("code-01", true);
  explanationCodeRecord("code-01", false);
  const record = loadExplanationCode().exercises["code-01"];
  assert(record.ok === 2 && record.bad === 1, JSON.stringify(record));
  assert(record.lastAt > 0, "нет отметки времени");
});

test("storage: lastSetId только из известных сессий", () => {
  reset();
  explanationCodeLastSet("code-set-2");
  assert(loadExplanationCode().lastSetId === "code-set-2", "lastSetId не записался");
  explanationCodeLastSet("code-set-99");
  assert(loadExplanationCode().lastSetId === "code-set-2", "чужая сессия затёрла lastSetId");
});

test("storage: неизвестные exerciseId игнорируются и вычищаются", () => {
  reset();
  local.set(CODE_KEY, JSON.stringify({ v: 1, exercises: { "code-01": { ok: 1 }, "code-99": { ok: 5 } } }));
  assert(!loadExplanationCode().exercises["code-99"], "неизвестный сниппет прочитан");
  saveExplanationCode(loadExplanationCode());
  assert(!JSON.parse(local.get(CODE_KEY)).exercises["code-99"], "неизвестный сниппет не вычищен");
});

test("storage: битый JSON и чужой v дают пустой прогресс", () => {
  reset();
  local.set(CODE_KEY, "{не json");
  assert(Object.keys(loadExplanationCode().exercises).length === 0, "битый JSON не пуст");
  local.set(CODE_KEY, JSON.stringify({ v: 2, exercises: { "code-01": { ok: 3 } } }));
  assert(Object.keys(loadExplanationCode().exercises).length === 0, "чужой v не пуст");
  local.set(CODE_KEY, JSON.stringify(null));
  assert(Object.keys(loadExplanationCode().exercises).length === 0, "null не пуст");
});

test("storage: числа клэмпятся, пустые записи вычищаются", () => {
  reset();
  local.set(
    CODE_KEY,
    JSON.stringify({
      v: 1,
      exercises: { "code-01": { ok: 999999999, bad: -5 }, "code-02": { ok: 0, bad: 0 } },
    })
  );
  const data = loadExplanationCode();
  assert(data.exercises["code-01"].ok === 1000000, `ok=${data.exercises["code-01"].ok}`);
  assert(data.exercises["code-01"].bad === 0, `bad=${data.exercises["code-01"].bad}`);
  assert(!data.exercises["code-02"], "пустая запись не вычищена");
});

test("вопросы по строкам: 15 вопросов, 4 варианта, выделенная строка", () => {
  const questions = EXPLANATION_CODE_EXERCISES
    .map((exercise) => explanationCodeLineQuestion(exercise))
    .filter(Boolean);
  assert(questions.length === 15, `вопросов ${questions.length}`);
  for (const question of questions) {
    assert(question.variant === "lines", `${question.exerciseId}: variant`);
    assert(question.options.length === 4, `${question.exerciseId}: options`);
    assert(question.options.some((option) => option.ok), `${question.exerciseId}: нет верного`);
    assert(question.correctIndex >= 0, `${question.exerciseId}: correctIndex`);
    assert(question.highlightIndex >= 0, `${question.exerciseId}: highlightIndex`);
    assert(question.highlightCode, `${question.exerciseId}: highlightCode`);
  }
  const lineQueue = explanationCodeLineSetQueue("code-set-1");
  assert(lineQueue.length === 5, `очередь строк ${lineQueue.length}`);
  assert(new Set([...EXPLANATION_CODE_EXERCISES.map((exercise) => explanationCodeQuestion(exercise, EXPLANATION_CODE_EXERCISES).prompt), ...questions.map((question) => question.prompt)]).size === 2, "не два типа вопросов");
});

test("storage: схема 4, код входит в облачный снимок", () => {
  reset();
  explanationCodeRecord("code-01", true);
  const cloud = snapshot();
  assert(SCHEMA_VERSION === 4, `SCHEMA_VERSION=${SCHEMA_VERSION}`);
  assert(cloud.explanationCode && cloud.explanationCode.exercises["code-01"].ok === 1, "код не попал в снимок");
  assert(cloud.theory && cloud.theory.v === 1, "теория не попала в снимок");
  assert(Object.keys(cloud).length === 16, `ключей снимка ${Object.keys(cloud).length}`);
});

test("storage: сессия кода не трогает explanation.v1, но обновляет updated", () => {
  reset();
  explanationRecord("term-001", true);
  explanationRecord("term-002", false);
  const termsBefore = local.get(TERMS_KEY);
  local.set("java-quiz.updated.v1", "12345");
  local.set("java-quiz.v1", JSON.stringify({ topics: {}, attempts: 4, correct: 3 }));

  explanationCodeRecord("code-02", true);
  explanationCodeLastSet("code-set-1");

  assert(local.get(TERMS_KEY) === termsBefore, "explanation.v1 изменился");
  assert(Number(local.get("java-quiz.updated.v1")) > 12345, "updated.v1 не обновился");
  assert(loadExplanation().terms["term-001"].ok === 1, "термины потерялись");
  assert(loadExplanationCode().lastSetId === "code-set-1", "прогресс кода не записался");
});

test("storage: clearAll удаляет оба ключа, clearExplanationCode — только код", () => {
  reset();
  explanationRecord("term-001", true);
  explanationCodeRecord("code-03", true);
  explanationCodeLastSet("code-set-1");

  clearExplanationCode();
  assert(local.get(CODE_KEY) === undefined, "ключ кода остался после clearExplanationCode");
  assert(local.get(TERMS_KEY) !== undefined, "clearExplanationCode удалил термины");

  explanationCodeRecord("code-03", true);
  clearAll();
  assert(local.get(CODE_KEY) === undefined, "ключ кода остался после clearAll");
  assert(local.get(TERMS_KEY) === undefined, "ключ терминов остался после clearAll");
  assert(loadExplanationCode().lastSetId === null, "lastSetId не сброшен");
});

test("storage: запись кода шлёт событие облака", () => {
  reset();
  let events = 0;
  globalThis.document = {
    dispatchEvent: () => {
      events += 1;
    },
  };
  explanationCodeRecord("code-04", true);
  delete globalThis.document;
  assert(events === 1, `notifyChange сработал ${events} раз`);
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

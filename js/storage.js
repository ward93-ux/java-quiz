/* Хранилище: прогресс, расписание SRS, черновики, фильтр лекций. */
import { TOPICS, LESSONS } from "./data.js?v=0.309";
import { EXPLANATION_SETS, EXPLANATION_TERMS } from "./explanation-content.js?v=0.309";
import {
  EXPLANATION_CODE_EXERCISES,
  EXPLANATION_CODE_SETS,
} from "./explanation-code-content.js?v=0.309";
import {
  EXPLANATION_PHRASES,
  EXPLANATION_PHRASE_SETS,
} from "./explanation-phrase-content.js?v=0.309";
import { PRACTICE_TASKS } from "./practice.js?v=0.309";
import { BLOCK_TASKS } from "./practice-blocks.js?v=0.309";
import { backfillSrs, isValidSrs, next as nextPracticeSrs } from "./practice-srs.js?v=0.309";
import {
  isPlanComplete,
  markItemDone,
  mskDayKey,
  normalizePlan,
} from "./daily-plan.js?v=0.309";
import {
  emptySeries,
  normalizeSeries,
  pruneSeries,
  recordDay,
} from "./daily-series.js?v=0.309";
import { THEORY, allTheoryCardIds } from "./theory-cards.js?v=0.309";
import { allTheoryCardsDone } from "./theory-state.js?v=0.309";

const UPDATED_KEY = "java-quiz.updated.v1";
const SCHEMA_KEY = "java-quiz.schema.v1";
const SCHEMA_VERSION = 4;
const STORAGE_KEY = "java-quiz.v1";
const LECTURE_KEY = "java-quiz.lecture.v1";
const SRS_KEY = "java-quiz.srs.v1";
const DRAFT_KEY = "java-quiz.draft.v1";
const SRS_INTERVALS = [1, 3, 7, 21, 60];
const SRS_WRONG_DELAY = 10 * 60 * 1000;
const PRACTICE_KEY = "java-quiz.practice.v1";
/* «Продолжить»: последняя открытая лекционная задача. Локальный ключ:
   не входит в snapshot/applySnapshot/mergeSnapshots/share/worker. */
const PRACTICE_LAST_KEY = "java-quiz.practice-last.v1";
const PRACTICE_TASK_IDS = new Set(PRACTICE_TASKS.map((task) => task.id));
/* Задачи «Первой практики» вне SRS: их srs не создаётся и не двигается. */
const BLOCK_TASK_IDS = new Set(BLOCK_TASKS.map((task) => task.id));
const DAILY_KEY = "java-quiz.daily.v1";
const QUIZ_DAILY_KEY = "java-quiz.quizdaily.v1";
/* Дневной план и журнал серии (#47). Ключи опциональны: схема не растёт,
   старые клиенты их игнорируют, XP-ключа нет вообще. */
const PLAN_KEY = "java-quiz.plan.v1";
const SERIES_KEY = "java-quiz.series.v1";
/* #126: опциональный ключ теории. Не входит в SCHEMA_VERSION. */
const THEORY_KEY = "java-quiz.theory.v1";
const THEORY_CARD_IDS = new Set(allTheoryCardIds());
const PLAN_HISTORY_DAYS = 30;
const LECTURE_READ_KEY = "java-quiz.lectures.v1";
const EXAM_BEST_KEY = "java-quiz.exams.v1";
/* «Разбор»: отдельный локальный прогресс терминов. Ключ не входит в
   snapshot/applySnapshot/mergeSnapshots/share/worker и не влияет на схему. */
const EXPLANATION_KEY = "java-quiz.explanation.v1";
const EXPLANATION_TERM_IDS = new Set(EXPLANATION_TERMS.map((term) => term.id));
const EXPLANATION_SET_IDS = new Set(EXPLANATION_SETS.map((set) => set.id));
/* Вкладка «Код»: отдельный локальный прогресс. Ключ, как и explanation.v1,
   не входит в snapshot/applySnapshot/mergeSnapshots/share/worker. */
const EXPLANATION_CODE_KEY = "java-quiz.explanation-code.v1";
const EXPLANATION_CODE_EXERCISE_IDS = new Set(EXPLANATION_CODE_EXERCISES.map((exercise) => exercise.id));
const EXPLANATION_CODE_SET_IDS = new Set(EXPLANATION_CODE_SETS.map((set) => set.id));
/* Вкладка «Фразы»: отдельный локальный прогресс. Ключи, как и предыдущие два,
   не входят в snapshot/applySnapshot/mergeSnapshots/share/worker. v2 хранит
   три независимых бакета: ситуации (mastery), карточки (самооценка) и
   разминку (только точность). Старый v1 читается один раз при миграции
   и не удаляется — вкладка 0.150 продолжает писать туда без потери v2. */
const EXPLANATION_PHRASE_LEGACY_KEY = "java-quiz.explanation-phrase.v1";
const EXPLANATION_PHRASE_KEY = "java-quiz.explanation-phrase.v2";
const EXPLANATION_PHRASE_IDS = new Set(EXPLANATION_PHRASES.map((phrase) => phrase.id));
const EXPLANATION_PHRASE_SET_IDS = new Set(EXPLANATION_PHRASE_SETS.map((set) => set.id));
/* Отдельный SRS «Разбора»: не смешивается с SRS тем. */
const EXPLANATION_SRS_KEY = "java-quiz.explanation-srs.v1";
const EXPLANATION_SRS_IDS = {
  terms: EXPLANATION_TERM_IDS,
  code: EXPLANATION_CODE_EXERCISE_IDS,
  phrases: EXPLANATION_PHRASE_IDS,
};


const LEGACY_KEYS = [
  STORAGE_KEY,
  LECTURE_KEY,
  SRS_KEY,
  DRAFT_KEY,
  PRACTICE_KEY,
  DAILY_KEY,
  QUIZ_DAILY_KEY,
  LECTURE_READ_KEY,
  EXAM_BEST_KEY,
  UPDATED_KEY,
];

/* ---------- Слой записи и состояние хранилища ---------- */

/* Ошибки записи не глотаем: на флаги завязаны баннер и запрет отправлять
   в облако неполный снимок. */
const PROBE_KEY = "java-quiz.probe.v1";
const STORAGE_ERROR_TITLE = "Не удалось сохранить прогресс на устройстве";
const STORAGE_ERROR_TEXT =
  "Данные могут пропасть — освободите место или откройте приложение в Telegram, чтобы прогресс ушёл в облако.";

let storageWriteFailed = false;
/* Причины повреждения по отдельности: баннер и запрет пуша стоят, пока нечитаем
   хотя бы один блоб. «Повторить» снимает их только когда читаются оба (AC-53). */
let progressCorrupted = false;
let practiceCorrupted = false;
let storageCorrupted = false;
const refreshStorageCorrupted = () => {
  storageCorrupted = progressCorrupted || practiceCorrupted;
  return storageCorrupted;
};
let storageProbeOk = null;
let lastStorageError = null;
let lastBrokenKey = null;
/* Разрешение на один пустой пуш: ставит clearAll, снимает успешная отправка. */
let allowEmptyPush = false;
/* Не записавшиеся ключи храним вместе со значением: «Повторить» переписывает
   именно их, а не текущий (возможно уже пустой) снимок. */
const failedWrites = new Map();

const dispatchStorageError = () => {
  if (typeof document === "undefined" || typeof document.dispatchEvent !== "function") return;
  try {
    document.dispatchEvent(new Event("javaquiz:storage-error"));
  } catch (error) {
    /* событие — вспомогательный канал и само падать не должно */
  }
};

/* Единая точка записи: ключ и формат значения задаёт вызывающий. */
const writeKey = (key, value) => {
  try {
    localStorage.setItem(key, String(value));
    failedWrites.delete(key);
    storageProbeOk = true;
    if (failedWrites.size === 0) storageWriteFailed = false;
    return true;
  } catch (error) {
    storageWriteFailed = true;
    storageProbeOk = false;
    lastStorageError = error;
    failedWrites.set(key, value);
    dispatchStorageError();
    return false;
  }
};

const removeKey = (key) => {
  try {
    localStorage.removeItem(key);
    failedWrites.delete(key);
    storageProbeOk = true;
    if (failedWrites.size === 0) storageWriteFailed = false;
    return true;
  } catch (error) {
    storageWriteFailed = true;
    storageProbeOk = false;
    lastStorageError = error;
    dispatchStorageError();
    return false;
  }
};

/* Копия нечитаемого блоба: одна на одно и то же содержимое, чтобы повторные
   loadProgress не плодили ключи. */
const backupBrokenBlob = (key, raw) => {
  const prefix = `${key}.broken.`;
  try {
    if (lastBrokenKey && lastBrokenKey.indexOf(prefix) === 0 && localStorage.getItem(lastBrokenKey) === raw) {
      return lastBrokenKey;
    }
    const total = Number(localStorage.length) || 0;
    for (let i = 0; i < total; i += 1) {
      const name = localStorage.key(i);
      if (name && name.indexOf(prefix) === 0 && localStorage.getItem(name) === raw) return name;
    }
  } catch (error) {
    /* перечисление недоступно — просто пишем копию */
  }

  const backupKey = `${prefix}${Date.now()}`;
  writeKey(backupKey, raw);
  return backupKey;
};

const migrateStorage = (now = Date.now()) => {
  /* Опциональные ключи #47 проверяются всегда: схеме это не мешает,
     битый план удаляется, журнал обрезается, countedDays остаётся. */
  sanitizeDailyStorage(now);

  let version = 0;
  try {
    version = Number(localStorage.getItem(SCHEMA_KEY)) || 0;
  } catch (error) {
    return { from: 0, to: SCHEMA_VERSION };
  }

  if (!version) {
    const hasData = LEGACY_KEYS.some((key) => {
      try {
        return localStorage.getItem(key) !== null;
      } catch (error) {
        return false;
      }
    });
    if (hasData) {
      version = 1;
    } else {
      /* Чистое хранилище: сразу текущая версия, ключ записывается (AC-50). */
      writeKey(SCHEMA_KEY, SCHEMA_VERSION);
      return { from: SCHEMA_VERSION, to: SCHEMA_VERSION };
    }
  }

  const from = version;

  /* Уже текущая схема — выйти без записи (AC-51, повторный запуск). */
  if (version >= SCHEMA_VERSION) return { from, to: version };

  if (version < 2) {
    /* v2: структура данных совместима, здесь будут будущие преобразования */
    version = 2;
  }

  if (version < 3) {
    /* v3: отметки прочтения лекций и лучший экзамен по каждой лекции */
    version = 3;
  }

  if (version < 4) {
    /* v4: SRS задач. Сначала пишем practice.v1, только после успеха — версию;
       при quota/приватном режиме версия не растёт и бэкфилл повторится. */
    let raw = null;
    try {
      raw = localStorage.getItem(PRACTICE_KEY);
    } catch (error) {
      return { from, to: version };
    }

    if (raw !== null) {
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch (error) {
        /* Битый блоб не перезаписываем: версию всё же можно поднять. */
        parsed = null;
      }

      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const migrated = {};
        let changed = false;

        for (const [id, record] of Object.entries(parsed)) {
          if (!record || typeof record !== "object" || Array.isArray(record)) {
            migrated[id] = record;
            continue;
          }

          const copy = { ...record };
          /* solvedAt не выдумываем: §8.4 требует оставить его как есть. */
          if (copy.solved === true) {
            if (!isValidSrs(copy.srs)) {
              copy.srs = backfillSrs(now);
              changed = true;
            }
          } else if (Object.prototype.hasOwnProperty.call(copy, "srs")) {
            /* srs без solved — мусор (AC-54): при записи только валидные поля. */
            delete copy.srs;
            changed = true;
          }
          migrated[id] = copy;
        }

        if (changed && !writeKey(PRACTICE_KEY, JSON.stringify(migrated))) {
          return { from, to: version };
        }
      }
    }

    version = 4;
  }

  writeKey(SCHEMA_KEY, version);

  return { from, to: version };
};

/* ---------- Прогресс ---------- */

const emptyProgress = () => ({ topics: {}, attempts: 0, correct: 0 });


const loadUpdated = () => {
  try {
    return Number(localStorage.getItem(UPDATED_KEY)) || 0;
  } catch (error) {
    return 0;
  }
};

const setUpdated = (timestamp) => {
  const value = Number(timestamp);
  if (value > 0) writeKey(UPDATED_KEY, value);
};

const notifyChange = () => {
  setUpdated(Date.now());
  if (typeof document !== "undefined") document.dispatchEvent(new Event("javaquiz:changed"));
};

/* Прогресс «Разбора» не должен перерисовывать SRS/дневной план, но должен
   попадать в облако. Отдельное событие использует тот же канал синхронизации. */
let suppressExplanationSync = false;
const notifyExplanationChange = () => {
  if (suppressExplanationSync) return;
  setUpdated(Date.now());
  if (typeof document !== "undefined") document.dispatchEvent(new Event("javaquiz:changed"));
};

const loadProgress = () => {
  let raw;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    return emptyProgress();
  }
  if (!raw) return emptyProgress();

  try {
    const parsed = JSON.parse(raw);
    return {
      topics: parsed.topics && typeof parsed.topics === "object" ? parsed.topics : {},
      attempts: Number(parsed.attempts) || 0,
      correct: Number(parsed.correct) || 0,
    };
  } catch (error) {
    /* Нечитаемый блоб не затираем: сначала копия, флаг и пустой прогресс.
       Следующая запись возможна только после восстановления. */
    progressCorrupted = true;
    refreshStorageCorrupted();
    lastStorageError = error;
    lastBrokenKey = backupBrokenBlob(STORAGE_KEY, raw);
    dispatchStorageError();
    return emptyProgress();
  }
};

const saveProgress = (progress) => {
  writeKey(STORAGE_KEY, JSON.stringify(progress));
  notifyChange();
};

const loadLectureFilter = () => {
  try {
    const raw = localStorage.getItem(LECTURE_KEY);
    if (!raw || raw === "all") return "all";
    const id = Number(raw);
    return LESSONS.some((lesson) => lesson.id === id) ? id : "all";
  } catch (error) {
    return "all";
  }
};

const saveLectureFilter = (value) => {
  writeKey(LECTURE_KEY, value);
};

const srsId = (src) => `${src.topicId}:${src.index}`;

const loadSrs = () => {
  try {
    const raw = localStorage.getItem(SRS_KEY);
    const data = raw ? JSON.parse(raw) : {};
    return data && typeof data === "object" ? data : {};
  } catch (error) {
    return {};
  }
};

const saveSrs = (data) => {
  writeKey(SRS_KEY, JSON.stringify(data));
  notifyChange();
};

const nextSrsRecord = (previous, ok, now = Date.now()) => {
  if (ok) {
    const early = previous && typeof previous.due === "number" && now < previous.due;
    if (early) {
      // Ответили раньше срока — серию не повышаем, чтобы её нельзя было накрутить.
      return {
        streak: previous.streak,
        due: previous.due,
        seen: (previous.seen || 0) + 1,
      };
    }

    const streak = (previous ? previous.streak : 0) + 1;
    const days = SRS_INTERVALS[Math.min(streak - 1, SRS_INTERVALS.length - 1)];
    return {
      streak,
      due: now + days * 24 * 60 * 60 * 1000,
      seen: (previous ? previous.seen : 0) + 1,
    };
  }

  return {
    streak: 0,
    due: now + SRS_WRONG_DELAY,
    seen: (previous ? previous.seen : 0) + 1,
  };
};

const recordSrs = (src, ok) => {
  if (!src) return;
  const data = loadSrs();
  const id = srsId(src);
  const previous = data[id];
  data[id] = nextSrsRecord(previous, ok);
  saveSrs(data);
};

const dueEntries = (now = Date.now()) => {
  const data = loadSrs();
  const entries = [];
  TOPICS.forEach((topic) => {
    topic.questions.forEach((question, index) => {
      const record = data[`${topic.id}:${index}`];
      if (record && typeof record.due === "number" && record.due <= now) {
        entries.push({ topicId: topic.id, index });
      }
    });
  });
  return entries;
};

const recordAttempt = (topicId, percent) => {
  const progress = loadProgress();
  const current = progress.topics[topicId];
  progress.topics[topicId] = {
    best: current ? Math.max(current.best, percent) : percent,
    attempts: (current ? current.attempts : 0) + 1,
  };
  saveProgress(progress);
};


/* ---------- Дневной план и серия (#47) ---------- */

/* План и журнал — опциональные ключи: отсутствие не ошибка, а «нет данных».
   Битый план удаляется и генерируется заново; журнал чистится от мусора,
   но countedDays сохраняется (prune не трогает счётчик). */
const loadPlan = () => {
  try {
    const raw = localStorage.getItem(PLAN_KEY);
    if (!raw) return null;
    const plan = normalizePlan(JSON.parse(raw));
    if (!plan) removeKey(PLAN_KEY);
    return plan;
  } catch (error) {
    removeKey(PLAN_KEY);
    return null;
  }
};

const savePlan = (plan) => {
  const normalized = normalizePlan(plan);
  if (!normalized) return null;
  const payload = { ...normalized, updatedAt: Date.now() };
  writeKey(PLAN_KEY, JSON.stringify(payload));
  notifyChange();
  return payload;
};

const loadSeries = () => {
  try {
    const raw = localStorage.getItem(SERIES_KEY);
    if (!raw) return emptySeries();
    const parsed = normalizeSeries(JSON.parse(raw));
    return parsed || emptySeries();
  } catch (error) {
    return emptySeries();
  }
};

const saveSeries = (series) => {
  const normalized = normalizeSeries(series) || emptySeries();
  const payload = { ...normalized, updatedAt: Date.now() };
  writeKey(SERIES_KEY, JSON.stringify(payload));
  notifyChange();
  return payload;
};

/* Единый хук отметки (§6.4): planDay — день сессии, иначе день плана.
   Идемпотентен; done ставится на любой ответ, skip сюда не приходит.
   #128: outcome ("ok"/"bad") пишется вместе с done, старые вызовы без него
   дают outcome=null. */
const markPlanDone = (type, ref, at = Date.now(), planDay = null, outcome = null) => {
  const plan = loadPlan();
  if (!plan) return null;
  const day = planDay || plan.day;
  const updated = markItemDone(plan, type, ref, at, day, outcome);
  if (!updated) return { plan, completedNow: false, series: loadSeries() };

  let next = updated;
  let series = loadSeries();
  const completedNow = isPlanComplete(next) && !next.seriesCounted;
  if (completedNow) {
    next = { ...next, seriesCounted: true };
    series = recordDay(series, next, at);
  }
  const saved = savePlan(next);
  if (completedNow) series = saveSeries(series);
  return { plan: saved || next, completedNow, series };
};

/* Лист завершения показывается один раз за день (AC-07). */
const markPlanCelebrated = () => {
  const plan = loadPlan();
  if (!plan || plan.celebrated) return plan;
  const next = { ...plan, celebrated: true, updatedAt: Date.now() };
  writeKey(PLAN_KEY, JSON.stringify(next));
  notifyChange();
  return next;
};

/* Лист «День не засчитан» — тоже один раз на закрытый день (AC-44). */
const markSeriesDayNotified = (day) => {
  const series = loadSeries();
  const record = series.days[day];
  if (!record || record.notified) return series;
  return saveSeries({ ...series, days: { ...series.days, [day]: { ...record, notified: true } } });
};

/* Проверка ключей на старте: план валиден или удалён, журнал обрезан
   до 30 дней, countedDays не тронут. */
const sanitizeDailyStorage = (now = Date.now()) => {
  const plan = loadPlan();
  const loaded = loadSeries();
  const pruned = pruneSeries(loaded, mskDayKey(now), PLAN_HISTORY_DAYS);
  if (Object.keys(pruned.days).length !== Object.keys(loaded.days).length) saveSeries(pruned);
  return { plan, series: pruned };
};

/* ---------- Дневная активность ---------- */

const DAILY_HISTORY_DAYS = 90;

const dayKey = (date = new Date()) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const loadDaily = () => {
  try {
    const raw = localStorage.getItem(DAILY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};

    const daily = {};
    for (const [day, value] of Object.entries(parsed)) {
      const count = Number(value);
      if (Number.isFinite(count) && count >= 0) daily[day] = count;
    }
    return daily;
  } catch (error) {
    return {};
  }
};

const saveDaily = (data) => {
  writeKey(DAILY_KEY, JSON.stringify(data || {}));
  notifyChange();
};

const pruneDaily = (data) => {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - (DAILY_HISTORY_DAYS - 1));
  const cutoffKey = dayKey(cutoff);

  return Object.fromEntries(
    Object.entries(data)
      .filter(([day]) => day >= cutoffKey)
      .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
      .slice(0, DAILY_HISTORY_DAYS)
  );
};


const loadQuizDaily = () => {
  try {
    const raw = localStorage.getItem(QUIZ_DAILY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};

    const result = {};
    for (const [day, value] of Object.entries(parsed)) {
      const n = Number(value && value.n);
      const c = Number(value && value.c);
      if (Number.isFinite(n) && n >= 0) {
        result[day] = { n, c: Number.isFinite(c) && c >= 0 ? Math.min(c, n) : 0 };
      }
    }
    return result;
  } catch (error) {
    return {};
  }
};

const saveQuizDaily = (data) => {
  writeKey(QUIZ_DAILY_KEY, JSON.stringify(data || {}));
  notifyChange();
};

const recordActivity = (amount = 1, correct = null) => {
  const step = Number(amount);
  if (!Number.isFinite(step) || step <= 0) return;

  const today = dayKey();
  const data = loadDaily();
  data[today] = (data[today] || 0) + step;
  saveDaily(pruneDaily(data));

  if (correct === null || correct === undefined) return;

  const quiz = loadQuizDaily();
  const record = quiz[today] || { n: 0, c: 0 };
  const hits = Math.max(0, Math.min(step, Number(correct) || 0));
  quiz[today] = { n: record.n + step, c: record.c + hits };
  saveQuizDaily(pruneDaily(quiz));
};


/* ---------- Черновик незаконченной темы ---------- */

const restoreQueue = (saved) => {
  const queue = [];
  for (const raw of saved) {
    const topic = TOPICS.find((item) => item.id === raw.t);
    if (!topic) return null;
    const question = topic.questions[raw.i];
    if (!question) return null;

    const order = Array.isArray(raw.o) && raw.o.length === question.options.length
      ? raw.o
      : question.options.map((_, i) => i);
    if (order.some((srcIndex) => !Number.isInteger(srcIndex) || question.options[srcIndex] === undefined)) {
      return null;
    }

    queue.push({
      q: question.q,
      code: question.code || "",
      explain: question.explain,
      src: { topicId: raw.t, index: raw.i },
      options: order.map((srcIndex) => ({
        text: question.options[srcIndex],
        ok: srcIndex === question.correct,
        srcIndex,
        wrong: question.wrong ? question.wrong[srcIndex] : null,
      })),
    });
  }
  return queue.length ? queue : null;
};

const loadDraft = () => {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || data.v !== 1 || !Array.isArray(data.queue) || !data.queue.length) return null;

    const queue = restoreQueue(data.queue);
    if (!queue) {
      removeKey(DRAFT_KEY);
      return null;
    }

    const index = Math.max(0, Math.min(queue.length - 1, Number(data.index) || 0));
    const answers = Array.isArray(data.answers) ? data.answers.slice(0, queue.length) : [];
    while (answers.length < queue.length) answers.push(null);

    return {
      topicId: String(data.topicId || "all"),
      title: data.title || "Тренажёр",
      queue,
      index,
      answers,
      selected: Number.isInteger(data.selected) ? data.selected : null,
    };
  } catch (error) {
    return null;
  }
};

const saveDraft = (state) => {
  if (state.screen !== "quiz" || state.mode !== "practice") return;
  const hasWork = state.index > 0 || state.answers.some(Boolean);
  if (!hasWork) return;
  writeKey(
    DRAFT_KEY,
    JSON.stringify({
      v: 1,
      topicId: state.topicId,
      title: state.title,
      index: state.index,
      queue: state.queue.map((question) => ({
        t: question.src.topicId,
        i: question.src.index,
        o: question.options.map((option) => option.srcIndex),
      })),
      answers: state.answers,
      selected: state.selected,
    })
  );
};

const clearDraft = () => {
  removeKey(DRAFT_KEY);
};

const loadPractice = () => {
  let raw;
  try {
    raw = localStorage.getItem(PRACTICE_KEY);
  } catch (error) {
    return {};
  }
  if (!raw) return {};

  try {
    const data = JSON.parse(raw);
    return data && typeof data === "object" ? data : {};
  } catch (error) {
    /* Битый practice.v1: копия сырой строки, флаг и событие для баннера.
       Оригинал не трогаем — обычные записи заблокированы до сброса (AC-53). */
    practiceCorrupted = true;
    refreshStorageCorrupted();
    lastStorageError = error;
    lastBrokenKey = backupBrokenBlob(PRACTICE_KEY, raw);
    dispatchStorageError();
    return {};
  }
};

const savePractice = (data) => {
  /* Пока practice.v1 нечитаем, обычная запись (решённая задача, черновик)
     не должна затирать исходный блоб: сначала осознанный сброс/восстановление. */
  if (practiceCorrupted) return false;
  const saved = writeKey(PRACTICE_KEY, JSON.stringify(data));
  if (saved) notifyChange();
  return saved;
};

/* Сброс с другого устройства: practice.v1 вместе с локальным srs. */
const clearPractice = () => {
  if (removeKey(PRACTICE_KEY)) {
    practiceCorrupted = false;
    refreshStorageCorrupted();
  }
};

/* «Продолжить»: тихая запись, без failedWrites/событий/облачного пуша. */
const loadPracticeLast = () => {
  try {
    const raw = localStorage.getItem(PRACTICE_LAST_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object" || data.v !== 1) return null;
    if (!PRACTICE_TASK_IDS.has(data.id)) return null;
    if (!Number.isFinite(data.at) || data.at <= 0) return null;
    return { v: 1, id: data.id, at: data.at };
  } catch (error) {
    return null;
  }
};

const savePracticeLast = (id) => {
  if (!PRACTICE_TASK_IDS.has(id)) return false;
  try {
    localStorage.setItem(
      PRACTICE_LAST_KEY,
      JSON.stringify({ v: 1, id, at: Date.now() })
    );
    return true;
  } catch (error) {
    /* тихая запись: плашку хранилища и облако не трогаем */
    return false;
  }
};

const clearPracticeLast = () => {
  removeKey(PRACTICE_LAST_KEY);
};

const saveTaskCode = (id, code) => {
  const data = loadPractice();
  data[id] = { ...(data[id] || {}), code };
  savePractice(data);
};

const markTasksSolved = (entries) => {
  if (!Array.isArray(entries) || entries.length === 0) return;
  const data = loadPractice();

  entries.forEach((entry) => {
    const id = typeof entry === "string" ? entry : entry && entry.id;
    if (!id) return;
    const record = data[id] || {};
    data[id] = {
      ...record,
      solved: true,
      code: record.code || (typeof entry === "object" && entry.code ? entry.code : undefined),
    };
  });

  savePractice(data);
};

const practiceStamp = (value) => {
  const stamp = value instanceof Date ? value.getTime() : Number(value);
  return Number.isFinite(stamp) && stamp > 0 ? stamp : Date.now();
};

/* Успех: solved=true, solvedAt=now, SRS — по лестнице 3/7/14/30.
   counted === false (подсказка/решение) только фиксирует solved, если его не было.
   У задач блока srs не создаётся и не двигается (§7.6, AC-47). */
const markTaskSolved = (id, { now = Date.now(), counted = true } = {}) => {
  const data = loadPractice();
  const previous =
    data[id] && typeof data[id] === "object" && !Array.isArray(data[id]) ? data[id] : {};
  const at = practiceStamp(now);

  if (counted === false) {
    if (previous.solved === true) return false;
    data[id] = { ...previous, solved: true };
    return savePractice(data);
  }

  const record = { ...previous, solved: true, solvedAt: at };
  if (!BLOCK_TASK_IDS.has(id)) {
    record.srs = nextPracticeSrs(previous.srs, true, at);
  }
  data[id] = record;
  return savePractice(data);
};

/* Провал повтора: только запись с валидным srs и наступившим due.
   solved/solvedAt не трогаем, шаг — 0, следующий повтор — завтра. */
const markTaskRepeatFailed = (id, now = Date.now()) => {
  const at = practiceStamp(now);
  const data = loadPractice();
  const previous = data[id];
  if (!previous || previous.solved !== true) return false;
  if (!isValidSrs(previous.srs) || previous.srs.due > at) return false;
  data[id] = { ...previous, srs: nextPracticeSrs(previous.srs, false, at) };
  savePractice(data);
  return true;
};

const cloudPractice = (practice) => {
  const result = {};
  for (const [id, record] of Object.entries(practice || {})) {
    if (!record || record.solved !== true) continue;
    result[id] = { solved: true };
    if (Number.isFinite(record.solvedAt) && record.solvedAt > 0) {
      result[id].solvedAt = record.solvedAt;
    }
  }
  return result;
};

const loadLectureRead = () => {
  try {
    const raw = localStorage.getItem(LECTURE_READ_KEY);
    const data = raw ? JSON.parse(raw) : {};
    return data && typeof data === "object" ? data : {};
  } catch (error) {
    return {};
  }
};

/* ---------- Теория (#126): отдельный ключ, снимок и merge ---------- */

const theoryCount = (value) => {
  const number = Math.floor(Number(value));
  if (!Number.isFinite(number) || number <= 0) return 0;
  return Math.min(number, 1000);
};

const emptyTheory = () => ({ v: 1, cards: {}, updatedAt: 0 });

/* Неизвестные карточки, мусор и битые поля выбрасываются; пустые записи
   не сохраняются. Ключ опциональный: нет ключа — нет прогресса теории. */
const sanitizeTheory = (data) => {
  const source = data && typeof data === "object" && !Array.isArray(data) ? data : {};
  const cards = {};
  const input = source.cards && typeof source.cards === "object" ? source.cards : {};

  for (const [cardId, record] of Object.entries(input)) {
    if (!THEORY_CARD_IDS.has(cardId)) continue;
    if (!record || typeof record !== "object" || Array.isArray(record)) continue;

    const done = record.done === true;
    const ok = theoryCount(record.ok);
    const bad = theoryCount(record.bad);
    const hint = Math.min(2, theoryCount(record.hint));
    const revealed = Boolean(record.revealed);
    const readOnly = Boolean(record.readOnly);
    const srs = isValidSrs(record.srs)
      ? { step: Math.max(0, Math.floor(record.srs.step)), due: Math.max(1, Math.floor(record.srs.due)) }
      : null;

    if (!done && !ok && !bad && !hint && !readOnly && !srs) continue;

    const clean = {
      done,
      doneAt: Math.max(0, Math.floor(Number(record.doneAt) || 0)),
      ok,
      bad,
      hint,
      revealed,
      readOnly,
      lastAt: Math.max(0, Math.floor(Number(record.lastAt) || 0)),
    };
    if (srs) clean.srs = srs;
    cards[cardId] = clean;
  }

  return {
    v: 1,
    cards,
    updatedAt: Math.max(0, Math.floor(Number(source.updatedAt) || 0)),
  };
};

const loadTheory = () => {
  try {
    const raw = localStorage.getItem(THEORY_KEY);
    if (!raw) return emptyTheory();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || parsed.v !== 1) return emptyTheory();
    return sanitizeTheory(parsed);
  } catch (error) {
    return emptyTheory();
  }
};

const saveTheory = (data) => {
  const clean = sanitizeTheory(data);
  return writeKey(THEORY_KEY, JSON.stringify(clean));
};

const srsLeader = (a, b) => {
  const left = isValidSrs(a) ? a : null;
  const right = isValidSrs(b) ? b : null;
  if (!left) return right;
  if (!right) return left;
  if (left.step !== right.step) return left.step > right.step ? left : right;
  return (left.due || 0) >= (right.due || 0) ? left : right;
};

const mergeTheoryRecord = (a, b) => {
  if (!a) return b;
  if (!b) return a;
  const srs = srsLeader(a.srs, b.srs);
  const record = {
    done: Boolean(a.done || b.done),
    doneAt: Math.max(Number(a.doneAt) || 0, Number(b.doneAt) || 0),
    ok: Math.max(Number(a.ok) || 0, Number(b.ok) || 0),
    bad: Math.max(Number(a.bad) || 0, Number(b.bad) || 0),
    hint: Math.max(Number(a.hint) || 0, Number(b.hint) || 0),
    revealed: Boolean(a.revealed || b.revealed),
    /* readOnly — свойство контента: старый false не «оживляет» карточку. */
    readOnly: Boolean(a.readOnly || b.readOnly),
    lastAt: Math.max(Number(a.lastAt) || 0, Number(b.lastAt) || 0),
  };
  if (srs) record.srs = srs;
  return record;
};

/* Коммутативный и идемпотентный merge; отсутствующая сторона не стирает
   локальное, как у dailyPlan. */
const mergeTheory = (a, b) => {
  if (!a && !b) return undefined;
  const left = sanitizeTheory(a);
  const right = sanitizeTheory(b);
  const cards = {};
  const ids = new Set([...Object.keys(left.cards), ...Object.keys(right.cards)]);
  ids.forEach((id) => {
    const merged = mergeTheoryRecord(left.cards[id], right.cards[id]);
    if (!merged) return;
    const record = { ...merged };
    if (!isValidSrs(record.srs)) delete record.srs;
    cards[id] = record;
  });
  return {
    v: 1,
    cards,
    updatedAt: Math.max(left.updatedAt, right.updatedAt),
  };
};

/* Запись закрытой карточки. ok/bad/hint — max-агрегаты, а не сумма:
   один и тот же ответ может прийти с двух устройств. */
const recordTheoryCard = (cardId, patch = {}, now = Date.now()) => {
  if (!THEORY_CARD_IDS.has(cardId)) return false;
  const at = Math.max(0, Math.floor(Number(now) || 0)) || Date.now();
  const theory = loadTheory();
  const previous = theory.cards[cardId] || null;
  const readOnly = Boolean((previous && previous.readOnly) || patch.readOnly);
  const record = {
    done: Boolean((previous && previous.done) || patch.done),
    doneAt: Math.max(
      Number(previous && previous.doneAt) || 0,
      patch.done ? at : 0
    ),
    ok: Math.max(Number(previous && previous.ok) || 0, theoryCount(patch.ok)),
    bad: Math.max(Number(previous && previous.bad) || 0, theoryCount(patch.bad)),
    hint: Math.max(Number(previous && previous.hint) || 0, Math.min(2, theoryCount(patch.hint))),
    revealed: Boolean((previous && previous.revealed) || patch.revealed),
    readOnly,
    lastAt: at,
  };

  if (readOnly) {
    delete record.srs;
  } else if (patch.srsOk !== undefined) {
    record.srs = nextPracticeSrs(previous && previous.srs, Boolean(patch.srsOk), at);
  } else if (previous && isValidSrs(previous.srs)) {
    record.srs = previous.srs;
  }

  theory.cards[cardId] = record;
  const saved = writeKey(
    THEORY_KEY,
    JSON.stringify({ v: 1, cards: theory.cards, updatedAt: at })
  );
  if (saved) notifyChange();
  return saved;
};

const markLectureRead = (id) => {
  const key = String(id);
  /* #126: для лекции с теорией read ставится только когда закрыты все
     карточки — страховка от старого кэша и deep link. */
  if (THEORY[key] && !allTheoryCardsDone(Number(id), loadTheory())) return false;
  const data = loadLectureRead();
  if (!data[key] || !data[key].readAt) {
    data[key] = { ...(data[key] || {}), readAt: Date.now() };
    writeKey(LECTURE_READ_KEY, JSON.stringify(data));
    notifyChange();
    return true;
  }
  return false;
};

/* Идемпотентное восстановление read для лекции, все карточки которой done:
   вызывается из openTheory/рендера лекции, не из лоадера. */
const ensureLectureRead = (lectureId) => {
  const id = Number(lectureId);
  if (!THEORY[id]) return false;
  if (!allTheoryCardsDone(id, loadTheory())) return false;
  const data = loadLectureRead();
  if (data[String(id)] && data[String(id)].readAt) return false;
  return markLectureRead(id) === true;
};

const loadExamBest = () => {
  try {
    const raw = localStorage.getItem(EXAM_BEST_KEY);
    const data = raw ? JSON.parse(raw) : {};
    return data && typeof data === "object" ? data : {};
  } catch (error) {
    return {};
  }
};

const saveExamBest = (lectureId, percent) => {
  const id = String(lectureId);
  const value = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
  const data = loadExamBest();
  const previous = Number(data[id]) || 0;
  if (value <= previous) return;
  data[id] = value;
  writeKey(EXAM_BEST_KEY, JSON.stringify(data));
  notifyChange();
};

/* ---------- Прогресс «Разбора» (отдельный ключ) ---------- */

const EXPLANATION_COUNT_LIMIT = 1000000;

const explanationCount = (value) => {
  const number = Math.floor(Number(value));
  if (!Number.isFinite(number) || number <= 0) return 0;
  return Math.min(number, EXPLANATION_COUNT_LIMIT);
};

const emptyExplanation = () => ({ v: 1, terms: {}, lastSetId: null, updatedAt: 0 });

const sanitizeExplanation = (data) => {
  const source = data && typeof data === "object" ? data : {};
  const terms = {};

  for (const [id, record] of Object.entries(source.terms || {})) {
    if (!EXPLANATION_TERM_IDS.has(id)) continue;
    const ok = explanationCount(record && record.ok);
    const bad = explanationCount(record && record.bad);
    if (!ok && !bad) continue;
    terms[id] = {
      ok,
      bad,
      lastAt: Math.max(0, Number(record && record.lastAt) || 0),
    };
  }

  return {
    v: 1,
    terms,
    lastSetId: EXPLANATION_SET_IDS.has(source.lastSetId) ? source.lastSetId : null,
    updatedAt: Math.max(0, Number(source.updatedAt) || 0) || Date.now(),
  };
};

/* Битый JSON, чужой v и неизвестные termId не валят приложение:
   возвращается пустой прогресс, мусор вычищается при следующей записи. */
const loadExplanation = () => {
  try {
    const raw = localStorage.getItem(EXPLANATION_KEY);
    if (!raw) return emptyExplanation();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || parsed.v !== 1) return emptyExplanation();
    return sanitizeExplanation(parsed);
  } catch (error) {
    return emptyExplanation();
  }
};

/* Пишем напрямую, без notifyChange: SRS, daily и «Мой прогресс» не должны
   реагировать на локальный прогресс терминов. Для облака — отдельный notify. */
const saveExplanation = (data) => {
  const payload = sanitizeExplanation(data);
  writeKey(EXPLANATION_KEY, JSON.stringify(payload));
  notifyExplanationChange();
  return payload;
};

const clearExplanation = () => {
  removeKey(EXPLANATION_KEY);
};

const explanationRecord = (termId, ok) => {
  if (!EXPLANATION_TERM_IDS.has(termId)) return loadExplanation();
  const data = loadExplanation();
  const record = data.terms[termId] || { ok: 0, bad: 0, lastAt: 0 };
  const field = ok ? "ok" : "bad";
  record[field] = explanationCount(record[field] + 1);
  record.lastAt = Date.now();
  data.terms[termId] = record;
  data.updatedAt = Date.now();
  return saveExplanation(data);
};

const explanationLastSet = (setId) => {
  const data = loadExplanation();
  if (!EXPLANATION_SET_IDS.has(setId)) return data;
  data.lastSetId = setId;
  data.updatedAt = Date.now();
  return saveExplanation(data);
};

/* ---------- Прогресс вкладки «Код» (отдельный ключ) ---------- */

const emptyExplanationCode = () => ({ v: 1, exercises: {}, lastSetId: null, updatedAt: 0 });

const sanitizeExplanationCode = (data) => {
  const source = data && typeof data === "object" ? data : {};
  const exercises = {};

  for (const [id, record] of Object.entries(source.exercises || {})) {
    if (!EXPLANATION_CODE_EXERCISE_IDS.has(id)) continue;
    const ok = explanationCount(record && record.ok);
    const bad = explanationCount(record && record.bad);
    if (!ok && !bad) continue;
    exercises[id] = {
      ok,
      bad,
      lastAt: Math.max(0, Number(record && record.lastAt) || 0),
    };
  }

  return {
    v: 1,
    exercises,
    lastSetId: EXPLANATION_CODE_SET_IDS.has(source.lastSetId) ? source.lastSetId : null,
    updatedAt: Math.max(0, Number(source.updatedAt) || 0) || Date.now(),
  };
};

/* Битый JSON, чужой v и неизвестные exerciseId не валят приложение:
   возвращается пустой прогресс, мусор вычищается при следующей записи. */
const loadExplanationCode = () => {
  try {
    const raw = localStorage.getItem(EXPLANATION_CODE_KEY);
    if (!raw) return emptyExplanationCode();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || parsed.v !== 1) return emptyExplanationCode();
    return sanitizeExplanationCode(parsed);
  } catch (error) {
    return emptyExplanationCode();
  }
};

/* Пишем напрямую, без notifyChange: SRS, daily и «Мой прогресс» не должны
   реагировать на локальный прогресс вкладки «Код». */
const saveExplanationCode = (data) => {
  const payload = sanitizeExplanationCode(data);
  writeKey(EXPLANATION_CODE_KEY, JSON.stringify(payload));
  notifyExplanationChange();
  return payload;
};

const explanationCodeRecord = (exerciseId, ok) => {
  if (!EXPLANATION_CODE_EXERCISE_IDS.has(exerciseId)) return loadExplanationCode();
  const data = loadExplanationCode();
  const record = data.exercises[exerciseId] || { ok: 0, bad: 0, lastAt: 0 };
  const field = ok ? "ok" : "bad";
  record[field] = explanationCount(record[field] + 1);
  record.lastAt = Date.now();
  data.exercises[exerciseId] = record;
  data.updatedAt = Date.now();
  return saveExplanationCode(data);
};

const explanationCodeLastSet = (setId) => {
  const data = loadExplanationCode();
  if (!EXPLANATION_CODE_SET_IDS.has(setId)) return data;
  data.lastSetId = setId;
  data.updatedAt = Date.now();
  return saveExplanationCode(data);
};

const clearExplanationCode = () => {
  removeKey(EXPLANATION_CODE_KEY);
};

/* ---------- Прогресс вкладки «Фразы» (отдельный ключ v2) ---------- */

const emptyExplanationPhrase = () => ({
  v: 2,
  situations: {},
  cards: {},
  warmup: {},
  lastSetId: null,
  updatedAt: 0,
});

/* Счётчики ситуаций и разминки: ok/bad; карточек: known/again. */
const sanitizePhraseBucket = (bucket, fields) => {
  const result = {};
  for (const [id, record] of Object.entries(bucket || {})) {
    if (!EXPLANATION_PHRASE_IDS.has(id)) continue;
    const cleaned = {};
    let empty = true;
    for (const field of fields) {
      const value = explanationCount(record && record[field]);
      cleaned[field] = value;
      if (value) empty = false;
    }
    if (empty) continue;
    cleaned.lastAt = Math.max(0, Number(record && record.lastAt) || 0);
    result[id] = cleaned;
  }
  return result;
};

const sanitizeExplanationPhrase = (data) => {
  const source = data && typeof data === "object" ? data : {};
  return {
    v: 2,
    situations: sanitizePhraseBucket(source.situations, ["ok", "bad"]),
    cards: sanitizePhraseBucket(source.cards, ["known", "again"]),
    warmup: sanitizePhraseBucket(source.warmup, ["ok", "bad"]),
    lastSetId: EXPLANATION_PHRASE_SET_IDS.has(source.lastSetId) ? source.lastSetId : null,
    updatedAt: Math.max(0, Number(source.updatedAt) || 0) || Date.now(),
  };
};

/* Однократная миграция 0.150: phrases → situations, lastSetId сохраняется.
   Старый ключ не удаляем — устаревшая вкладка может продолжать в него писать,
   не затирая новые бакеты. Функция ничего не пишет: migration выполняется
   на первой настоящей записи, поэтому preview-режим не создаёт ключ. */
const migrateExplanationPhraseV1 = () => {
  try {
    const raw = localStorage.getItem(EXPLANATION_PHRASE_LEGACY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || parsed.v !== 1) return null;
    const situations = {};
    for (const [id, record] of Object.entries(parsed.phrases || {})) {
      if (!EXPLANATION_PHRASE_IDS.has(id)) continue;
      const ok = explanationCount(record && record.ok);
      const bad = explanationCount(record && record.bad);
      if (!ok && !bad) continue;
      situations[id] = {
        ok,
        bad,
        lastAt: Math.max(0, Number(record && record.lastAt) || 0),
      };
    }
    return sanitizeExplanationPhrase({
      v: 2,
      situations,
      lastSetId: parsed.lastSetId,
      updatedAt: parsed.updatedAt,
    });
  } catch (error) {
    return null;
  }
};

/* Битый JSON, чужой v и неизвестные phraseId не валят приложение:
   возвращается пустой прогресс, мусор вычищается при следующей записи.
   Если v2 ещё нет, но есть старый v1 — отдаём миграцию, не записывая её. */
const loadExplanationPhrase = () => {
  try {
    const raw = localStorage.getItem(EXPLANATION_PHRASE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && parsed.v === 2) {
        return sanitizeExplanationPhrase(parsed);
      }
    }
  } catch (error) {
    /* fallback на миграцию или пустой прогресс */
  }
  return migrateExplanationPhraseV1() || emptyExplanationPhrase();
};

/* Пишем напрямую, без notifyChange: SRS, daily и «Мой прогресс» не должны
   реагировать на локальный прогресс фраз. Пишем только v2; v1 не трогаем,
   чтобы старая вкладка не теряла свой прогресс. */
const saveExplanationPhrase = (data) => {
  const payload = sanitizeExplanationPhrase(data);
  writeKey(EXPLANATION_PHRASE_KEY, JSON.stringify(payload));
  notifyExplanationChange();
  return payload;
};

const explanationPhraseCountRecord = (bucket, phraseId, fields, field) => {
  if (!EXPLANATION_PHRASE_IDS.has(phraseId)) return loadExplanationPhrase();
  const data = loadExplanationPhrase();
  const records = data[bucket] && typeof data[bucket] === "object" ? data[bucket] : {};
  const record = records[phraseId] || { ...Object.fromEntries(fields.map((name) => [name, 0])), lastAt: 0 };
  record[field] = explanationCount(record[field] + 1);
  record.lastAt = Date.now();
  data[bucket] = { ...records, [phraseId]: record };
  data.updatedAt = Date.now();
  return saveExplanationPhrase(data);
};

/* Ситуации: единственный режим, который начисляет mastery (ok > 0). */
const explanationPhraseSituationRecord = (phraseId, ok) =>
  explanationPhraseCountRecord("situations", phraseId, ["ok", "bad"], ok ? "ok" : "bad");

/* Карточки: самооценка «знал / ещё раз». */
const explanationPhraseCardRecord = (phraseId, known) =>
  explanationPhraseCountRecord("cards", phraseId, ["known", "again"], known ? "known" : "again");

/* Разминка: только точность, mastery не начисляет. */
const explanationPhraseWarmupRecord = (phraseId, ok) =>
  explanationPhraseCountRecord("warmup", phraseId, ["ok", "bad"], ok ? "ok" : "bad");

const explanationPhraseLastSet = (setId) => {
  const data = loadExplanationPhrase();
  if (!EXPLANATION_PHRASE_SET_IDS.has(setId)) return data;
  data.lastSetId = setId;
  data.updatedAt = Date.now();
  return saveExplanationPhrase(data);
};

const clearExplanationPhrase = () => {
  removeKey(EXPLANATION_PHRASE_LEGACY_KEY);
  removeKey(EXPLANATION_PHRASE_KEY);
};

/* ---------- SRS «Разбора» ---------- */

const emptyExplanationSrs = () => ({ v: 1, terms: {}, code: {}, phrases: {}, updatedAt: 0 });

const sanitizeExplanationSrsBucket = (bucket, ids) => {
  const result = {};
  for (const [id, record] of Object.entries(bucket || {})) {
    if (!ids.has(id)) continue;
    const streak = Math.max(0, Math.floor(Number(record && record.streak) || 0));
    const due = Math.max(0, Number(record && record.due) || 0);
    const seen = Math.max(0, Math.floor(Number(record && record.seen) || 0));
    if (!due && !seen) continue;
    result[id] = { streak, due, seen };
  }
  return result;
};

const loadExplanationSrs = () => {
  try {
    const raw = localStorage.getItem(EXPLANATION_SRS_KEY);
    if (!raw) return emptyExplanationSrs();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || parsed.v !== 1) return emptyExplanationSrs();
    return {
      v: 1,
      terms: sanitizeExplanationSrsBucket(parsed.terms, EXPLANATION_SRS_IDS.terms),
      code: sanitizeExplanationSrsBucket(parsed.code, EXPLANATION_SRS_IDS.code),
      phrases: sanitizeExplanationSrsBucket(parsed.phrases, EXPLANATION_SRS_IDS.phrases),
      updatedAt: Math.max(0, Number(parsed.updatedAt) || 0),
    };
  } catch (error) {
    return emptyExplanationSrs();
  }
};

const saveExplanationSrs = (data) => {
  const payload = {
    v: 1,
    terms: data.terms || {},
    code: data.code || {},
    phrases: data.phrases || {},
    updatedAt: Date.now(),
  };
  writeKey(EXPLANATION_SRS_KEY, JSON.stringify(payload));
  notifyExplanationChange();
  return payload;
};

const EXPLANATION_SRS_BUCKET = { terms: "terms", code: "code", phrases: "phrases" };
const EXPLANATION_SRS_KIND = { term: "terms", code: "code", situation: "phrases" };

const explanationSrsRecord = (kind, id, ok) => {
  const bucket = EXPLANATION_SRS_KIND[kind] || EXPLANATION_SRS_BUCKET[kind];
  if (!bucket || !EXPLANATION_SRS_IDS[bucket].has(id)) return loadExplanationSrs();
  const data = loadExplanationSrs();
  data[bucket] = { ...data[bucket], [id]: nextSrsRecord(data[bucket][id], ok) };
  return saveExplanationSrs(data);
};

const explanationSrsDue = (now = Date.now()) => {
  const data = loadExplanationSrs();
  const entries = [];
  for (const bucket of ["terms", "code", "phrases"]) {
    for (const [id, record] of Object.entries(data[bucket] || {})) {
      if (record && typeof record.due === "number" && record.due <= now) {
        entries.push({ bucket, id, due: record.due });
      }
    }
  }
  return entries.sort((a, b) => a.due - b.due);
};

const clearExplanationSrs = () => {
  removeKey(EXPLANATION_SRS_KEY);
};

/* В облако едет компактный прогресс «Разбора»: без legacy-warmup и без
   лишних полей. Ключи те же, что в локальном storage. */
const cloudExplanation = (data) => ({
  v: 1,
  terms: data.terms || {},
  lastSetId: data.lastSetId || null,
  updatedAt: Number(data.updatedAt) || 0,
});

const cloudExplanationCode = (data) => ({
  v: 1,
  exercises: data.exercises || {},
  lastSetId: data.lastSetId || null,
  updatedAt: Number(data.updatedAt) || 0,
});

const cloudExplanationPhrase = (data) => ({
  v: 2,
  situations: data.situations || {},
  cards: data.cards || {},
  lastSetId: data.lastSetId || null,
  updatedAt: Number(data.updatedAt) || 0,
});

const snapshot = () => ({
  progress: loadProgress(),
  srs: loadSrs(),
  /* код практики остаётся локальным: в облако едет только факт решения */
  practice: cloudPractice(loadPractice()),
  daily: loadDaily(),
  quizDaily: loadQuizDaily(),
  lectures: loadLectureRead(),
  exams: loadExamBest(),
  explanation: cloudExplanation(loadExplanation()),
  explanationCode: cloudExplanationCode(loadExplanationCode()),
  explanationPhrase: cloudExplanationPhrase(loadExplanationPhrase()),
  explanationSrs: loadExplanationSrs(),
  /* #47: план текущего дня и журнал серии. XP не едет — его нет. */
  dailyPlan: loadPlan(),
  series: loadSeries(),
  /* #126: карточки теории; пустой объект тоже едет, чтобы клиент знал поле. */
  theory: loadTheory(),
  resetAt: resetTimestamp(),
  updatedAt: loadUpdated(),
});

const applySnapshot = (data) => {
  if (!data) return;
  const previousSuppress = suppressExplanationSync;
  suppressExplanationSync = true;
  try {
  if (data.explanation) saveExplanation(data.explanation);
  if (data.explanationCode) saveExplanationCode(data.explanationCode);
  if (data.explanationPhrase) saveExplanationPhrase(data.explanationPhrase);
  if (data.explanationSrs) saveExplanationSrs(data.explanationSrs);
  /* #47: снимок без полей не стирает локальный план (M2). Валидное поле
     заменяет локальное как есть — иначе reset с другого устройства
     не смог бы обнулить серию. */
  if (data.dailyPlan) {
    const plan = normalizePlan(data.dailyPlan);
    if (plan) writeKey(PLAN_KEY, JSON.stringify(plan));
  }
  if (data.series) {
    const series = normalizeSeries(data.series);
    if (series) writeKey(SERIES_KEY, JSON.stringify(series));
  }
  if (data.progress) {
    saveProgress({
      topics: data.progress.topics || {},
      attempts: Number(data.progress.attempts) || 0,
      correct: Number(data.progress.correct) || 0,
    });
  }
  if (data.srs) saveSrs(data.srs);
  if (data.practice) {
    const local = loadPractice();
    const merged = { ...local };
    for (const [id, incoming] of Object.entries(data.practice)) {
      const localRecord =
        local[id] && typeof local[id] === "object" && !Array.isArray(local[id]) ? local[id] : {};
      const remoteRecord =
        incoming && typeof incoming === "object" && !Array.isArray(incoming) ? incoming : {};
      /* srs всегда локальный: облачный (старый/чужой/повреждённый) отбрасываем. */
      const rest = { ...remoteRecord };
      delete rest.srs;

      const record = { ...localRecord, ...rest };
      const localCode = typeof localRecord.code === "string" ? localRecord.code : "";
      const remoteCode = typeof rest.code === "string" ? rest.code : "";
      record.code = localCode || remoteCode || "";

      const solved = localRecord.solved === true || rest.solved === true;
      if (solved) record.solved = true;
      else delete record.solved;

      const solvedAt = Math.max(
        Number.isFinite(localRecord.solvedAt) ? localRecord.solvedAt : 0,
        Number.isFinite(rest.solvedAt) ? rest.solvedAt : 0
      );
      if (solvedAt > 0) record.solvedAt = solvedAt;
      else delete record.solvedAt;

      if (solved && isValidSrs(localRecord.srs)) record.srs = localRecord.srs;
      else delete record.srs;

      merged[id] = record;
    }
    savePractice(merged);
  }
  if (data.daily) saveDaily(data.daily);
  if (data.quizDaily) saveQuizDaily(data.quizDaily);
  if (data.lectures && typeof data.lectures === "object") {
    const local = loadLectureRead();
    const merged = { ...local };
    for (const [id, record] of Object.entries(data.lectures)) {
      const readAt = Math.max(Number(record && record.readAt) || 0, Number(local[id] && local[id].readAt) || 0);
      if (readAt) merged[id] = { ...(merged[id] || {}), readAt };
    }
    writeKey(LECTURE_READ_KEY, JSON.stringify(merged));
  }
  if (data.exams && typeof data.exams === "object") {
    const local = loadExamBest();
    const merged = { ...local };
    for (const [id, value] of Object.entries(data.exams)) {
      merged[id] = Math.max(Number(local[id]) || 0, Number(value) || 0);
    }
    writeKey(EXAM_BEST_KEY, JSON.stringify(merged));
  }
  /* #126: поле отсутствует — локальная теория не стирается. Валидное поле
     сливается по max/OR, а не заменяет локальное: старый клиент не теряет
     прогресс, а пустой снимок не обнуляет карточки. */
  if (data.theory) {
    const merged = mergeTheory(loadTheory(), data.theory);
    if (merged) writeKey(THEORY_KEY, JSON.stringify(merged));
  }

  /* снимок с облака: сохраняем его отметки, чтобы сравнение было честным */
  setUpdated(data.updatedAt);
  if (Number(data.resetAt) > 0) {
    writeKey(RESET_KEY, Number(data.resetAt));
  }

  /* Полный снимок с прогрессом записался целиком — битый блоб заменён
     согласованными данными (обычно это merge с облаком), запрет на пуш
     можно снять. Без progress снимок не восстанавливает сломанный ключ;
     битую практику снимок не чинит — её ключ ждёт сброса (AC-53). */
  if (data.progress && !storageWriteFailed) {
    progressCorrupted = false;
    refreshStorageCorrupted();
  }
  } finally {
    suppressExplanationSync = previousSuppress;
  }
};

const RESET_KEY = "java-quiz.reset.v1";

const resetTimestamp = () => {
  try {
    return Number(localStorage.getItem(RESET_KEY)) || 0;
  } catch (error) {
    return 0;
  }
};

const markReset = () => {
  writeKey(RESET_KEY, Date.now());
  setUpdated(Date.now());
};

const hasReset = () => resetTimestamp() > 0;

const clearAll = () => {
  [
    STORAGE_KEY,
    SRS_KEY,
    DRAFT_KEY,
    DAILY_KEY,
    QUIZ_DAILY_KEY,
    LECTURE_READ_KEY,
    EXAM_BEST_KEY,
    PRACTICE_KEY,
    PRACTICE_LAST_KEY,
    EXPLANATION_KEY,
    EXPLANATION_CODE_KEY,
    EXPLANATION_PHRASE_LEGACY_KEY,
    EXPLANATION_PHRASE_KEY,
    EXPLANATION_SRS_KEY,
    PLAN_KEY,
    SERIES_KEY,
    THEORY_KEY,
    UPDATED_KEY,
  ].forEach((key) => removeKey(key));

  /* Это осознанный сброс: разрешаем один пустой пуш, иначе облако
     посчитает пустой снимок случайной потерей и не обновится. */
  progressCorrupted = false;
  practiceCorrupted = false;
  refreshStorageCorrupted();
  lastBrokenKey = null;
  allowEmptyPush = true;
};

/* Проба записи на старте: узнаём о приватном режиме/переполнении до того,
   как человек решил задачу, а не после. */
const storageProbe = () => {
  try {
    localStorage.setItem(PROBE_KEY, "1");
    localStorage.removeItem(PROBE_KEY);
    storageProbeOk = true;
    if (failedWrites.size === 0) storageWriteFailed = false;
    return true;
  } catch (error) {
    storageProbeOk = false;
    storageWriteFailed = true;
    lastStorageError = error;
    dispatchStorageError();
    return false;
  }
};

/* Читается ли ключ: отсутствие ключа — не повреждение. */
const isReadableStorageKey = (key) => {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return true;
    JSON.parse(raw);
    return true;
  } catch (error) {
    return false;
  }
};

/* «Повторить»: переписываем то, что не записалось, и проверяем, читаются ли
   оба блоба — прогресс и практика. Текущий снимок не трогаем, иначе можно
   затереть данные пустотой. Битый блоб кнопка не чинит (AC-53). */
const retryStorage = () => {
  const probe = storageProbe();
  const pending = [...failedWrites.entries()];
  pending.forEach(([key, value]) => {
    if (key !== PROBE_KEY) writeKey(key, value);
  });

  if (storageCorrupted) {
    progressCorrupted = !isReadableStorageKey(STORAGE_KEY);
    practiceCorrupted = !isReadableStorageKey(PRACTICE_KEY);
    refreshStorageCorrupted();
  }

  return probe && !storageWriteFailed && !storageCorrupted;
};

const getStorageState = () => ({
  writeFailed: storageWriteFailed,
  corrupted: storageCorrupted,
  probeOk: storageProbeOk,
  lastError: lastStorageError,
  lastBrokenKey,
  allowEmptyPush,
});

const isStorageWriteFailed = () => storageWriteFailed;
const isStorageCorrupted = () => storageCorrupted;
const isAllowEmptyPush = () => allowEmptyPush;
const consumeAllowEmptyPush = () => {
  allowEmptyPush = false;
};
const getLastStorageError = () => lastStorageError;

export {
  loadProgress,
  saveProgress,
  recordAttempt,
  loadLectureFilter,
  saveLectureFilter,
  recordSrs,
  dueEntries,
  loadDraft,
  saveDraft,
  clearDraft,
  clearAll,
  markReset,
  hasReset,
  loadPractice,
  saveTaskCode,
  markTaskSolved,
  markTaskRepeatFailed,
  markTasksSolved,
  loadPracticeLast,
  savePracticeLast,
  clearPractice,
  clearPracticeLast,
  loadSrs,
  snapshot,
  applySnapshot,
  loadLectureRead,
  markLectureRead,
  ensureLectureRead,
  THEORY_KEY,
  loadTheory,
  saveTheory,
  mergeTheory,
  recordTheoryCard,
  loadExamBest,
  saveExamBest,
  loadExplanation,
  saveExplanation,
  clearExplanation,
  explanationRecord,
  explanationLastSet,
  loadExplanationCode,
  saveExplanationCode,
  explanationCodeRecord,
  explanationCodeLastSet,
  clearExplanationCode,
  loadExplanationPhrase,
  saveExplanationPhrase,
  explanationPhraseSituationRecord,
  explanationPhraseCardRecord,
  explanationPhraseWarmupRecord,
  explanationPhraseLastSet,
  clearExplanationPhrase,
  loadExplanationSrs,
  explanationSrsRecord,
  explanationSrsDue,
  clearExplanationSrs,
  dayKey,
  mskDayKey,
  loadPlan,
  savePlan,
  loadSeries,
  saveSeries,
  markPlanDone,
  markPlanCelebrated,
  markSeriesDayNotified,
  loadDaily,
  loadQuizDaily,
  resetTimestamp,
  recordActivity,
  migrateStorage,
  storageProbe,
  retryStorage,
  getStorageState,
  isStorageWriteFailed,
  isStorageCorrupted,
  isAllowEmptyPush,
  consumeAllowEmptyPush,
  getLastStorageError,
  STORAGE_ERROR_TITLE,
  STORAGE_ERROR_TEXT,
  SCHEMA_VERSION,
};

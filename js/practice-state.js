/* Правила практических блоков и общий счётчик практики.
   Источник состояния — только контент (practice-blocks.js) и два существующих
   ключа storage: java-quiz.practice.v1 и java-quiz.exams.v1. Новых ключей,
   флагов прохождения и миграций нет: всё вычисляется из записей по id. */

import { LECTURES } from "./lectures.js?v=0.258";
import { PRACTICE_LEVELS, PRACTICE_TASKS } from "./practice.js?v=0.258";
import {
  PRACTICE_BLOCKS,
  blockById,
  blockForTask,
} from "./practice-blocks.js?v=0.258";
import { dayIndex, isValidSrs } from "./practice-srs.js?v=0.258";
import { plural, pluralTaskAcc } from "./util.js?v=0.258";
import { loadExamBest, loadPractice } from "./storage.js?v=0.258";

export const BLOCK_PASS_PERCENT = 75;

/* Флаги помощи на экране задачи (§7.2, AC-75): привязаны к конкретной задаче,
   чтобы подсказка/решение не переехали на соседнюю. Сбрасываются в openTask
   и в popstate-ветке task; перерисовки (show-hint, облако) их не трогают. */
export const resetTaskAssist = (state, taskId = null) => {
  state.assistTaskId = taskId ?? null;
  state.hintsShown = 0;
  state.solutionShown = false;
  return state;
};

export const taskAssistFlags = (state, taskId) => {
  const active = Boolean(state) && state.assistTaskId === taskId;
  const hints = active ? Number(state.hintsShown) : 0;
  return {
    hintsShown: Number.isFinite(hints) && hints > 0 ? hints : 0,
    solutionShown: active && state.solutionShown === true,
  };
};

/* Общий счётчик набора задач: required !== false — обязательная.
   Для старых 26 задач поля required нет, поэтому все они обязательные и
   результат прежний. Необязательные не влияют на done, но видны отдельно. */
export const practiceProgress = (tasks, practiceMap) => {
  const records = practiceMap || {};
  const list = (tasks || []).map((task) => ({
    ...task,
    solved: Boolean(records[task.id] && records[task.id].solved),
  }));

  const required = list.filter((task) => task.required !== false);
  const optional = list.filter((task) => task.required === false);
  const requiredSolved = required.filter((task) => task.solved).length;
  const optionalSolved = optional.filter((task) => task.solved).length;
  const solved = list.filter((task) => task.solved).length;

  return {
    tasks: list,
    solved,
    total: list.length,
    requiredSolved,
    requiredTotal: required.length,
    optionalSolved,
    optionalTotal: optional.length,
    optionalRemaining: optional.length - optionalSolved,
    /* завершение — только по обязательным; набор без обязательных закрывается
       лишь когда решены все задачи (задел на будущие блоки). Пустой набор
       считается закрытым: так лекция без практики не ломает завершение. */
    done:
      required.length > 0
        ? requiredSolved === required.length
        : list.length === 0 || solved === list.length,
    allSolved: list.length > 0 && solved === list.length,
  };
};

const readSnapshot = () => ({
  practice: loadPractice(),
  exams: loadExamBest(),
});

const unlockedWith = (block, snapshot, chain) => {
  const unlock = block.unlock || {};
  if (unlock.kind === "exam") {
    const best = Number(snapshot.exams[unlock.lectureId]) || 0;
    return best >= (Number(unlock.percent) || BLOCK_PASS_PERCENT);
  }
  if (unlock.kind === "block") {
    /* задел на будущие практики: предыдущий блок должен быть закрыт */
    if (chain.includes(block.id)) return false;
    const previous = blockById(unlock.blockId);
    if (!previous) return false;
    const progress = practiceProgress(previous.tasks, snapshot.practice);
    return progress.done;
  }
  return false;
};

const statFrom = (block, snapshot, chain = [], preview = false) => {
  const progress = practiceProgress(block.tasks, snapshot.practice);
  const unlocked = preview || unlockedWith(block, snapshot, chain);
  /* у блока без задач нет «засчитан»: complete только при реально решённых */
  const complete = block.tasks.length > 0 && progress.done;
  const status = !unlocked
    ? "locked"
    : complete && progress.allSolved
      ? "done"
      : complete
        ? "accepted"
        : progress.solved > 0
          ? "in-progress"
          : "available";

  return {
    id: block.id,
    title: block.title,
    subtitle: block.subtitle,
    afterLectureId: block.afterLectureId,
    unlock: block.unlock,
    refresh: block.refresh || [],
    unlocked,
    preview,
    status,
    ...progress,
    complete,
    progress: progress.requiredTotal
      ? Math.round((progress.requiredSolved / progress.requiredTotal) * 100)
      : progress.allSolved
        ? 100
        : 0,
  };
};

export const blockStat = (block, snapshot = readSnapshot(), preview = false) => {
  if (!block) return null;
  return statFrom(block, snapshot, [], preview);
};

export const blockState = (id, snapshot = readSnapshot(), preview = false) =>
  blockStat(blockById(id), snapshot, preview);

export const blockStates = (snapshot = readSnapshot()) =>
  PRACTICE_BLOCKS.map((block) => statFrom(block, snapshot));

export const blockUnlocked = (block, snapshot = readSnapshot()) =>
  Boolean(block) && unlockedWith(block, snapshot, []);

/* ---------- Хаб практики: чистые функции модели (без чтения storage) ----------
   Все числа хаба считаются здесь и принимают tasks/practice/now явно:
   экран только собирает разметку, тесты проверяют арифметику без DOM. */

/* 9 — номер из Excel-плана; в приложении это лекция 8 (ещё не написана).
   Данные задач не меняются — меняется только подпись в интерфейсе. */
const LEVEL_TWO_LECTURE = 9;

const asPracticeRecord = (record) =>
  record && typeof record === "object" && !Array.isArray(record) ? record : {};

const solvedIn = (record) => asPracticeRecord(record).solved === true;

/* Номер лекции приложения для задачи: 9 → 8 в подписях, 3 и 4 без изменений. */
export const practiceTaskLecture = (task) => {
  if (!task) return null;
  const lecture = Number(task.lecture);
  if (
    task.lecture !== null &&
    task.lecture !== undefined &&
    Number.isFinite(lecture) &&
    lecture > 0
  ) {
    return lecture;
  }
  /* у задач блока номера лекции нет: blockForTask — единственный источник */
  if (blockForTask(task.id)) return null;
  if (task.level === 2) return LEVEL_TWO_LECTURE;
  return task.level === 1 ? 4 : 3;
};

export const practiceLectureUi = (lecture) =>
  Number(lecture) === LEVEL_TWO_LECTURE ? 8 : Number(lecture);

export const practiceLectureTitle = (lecture) => {
  const number = Number(lecture);
  const ui = practiceLectureUi(number);
  const lesson = LECTURES.find((item) => item.id + 1 === ui);
  if (lesson) return lesson.title;
  if (number === LEVEL_TWO_LECTURE) {
    const level = PRACTICE_LEVELS.find((item) => item.id === 2);
    if (level) return level.title;
  }
  return `Лекция ${ui}`;
};

/* Шапка секции: «Лекция 3» + название; уровня 2 — «Практика · Условия и циклы ·
   для лекции 8», пока лекции 8 нет в LECTURES. */
export const practiceSectionMeta = (lecture) => {
  const number = Number(lecture);
  const ui = practiceLectureUi(number);
  const title = practiceLectureTitle(number);
  const lesson = LECTURES.find((item) => item.id + 1 === ui);
  if (number === LEVEL_TWO_LECTURE && !lesson) {
    const sub = `для лекции ${ui}`;
    return {
      lecture: number,
      uiLecture: ui,
      kicker: "Практика",
      title,
      sub,
      ariaLabel: `Практика · ${title} · ${sub}`,
    };
  }
  return {
    lecture: number,
    uiLecture: ui,
    kicker: `Лекция ${ui}`,
    title,
    sub: "",
    ariaLabel: `Лекция ${ui} · ${title}`,
  };
};

/* Секции по номеру лекции (3, 4, 9); context — номер лекции или null (вся практика).
   Счётчик «решено / всего» — по всем задачам секции, не по видимым строкам. */
export const practiceSections = ({
  tasks = PRACTICE_TASKS,
  practice = {},
  context = null,
} = {}) => {
  const records = asPracticeRecord(practice);
  const scoped =
    context === null || context === undefined
      ? tasks || []
      : (tasks || []).filter((task) => practiceTaskLecture(task) === Number(context));
  const lectures = [...new Set(scoped.map(practiceTaskLecture).filter((value) => value !== null))].sort(
    (a, b) => a - b
  );

  return lectures.map((lecture) => {
    const list = scoped.filter((task) => practiceTaskLecture(task) === lecture);
    const solved = list.filter((task) => solvedIn(records[task.id])).length;
    return { ...practiceSectionMeta(lecture), tasks: list, solved, total: list.length };
  });
};

/* Порядок задач хаба: лекция 3 → 4 → 8 (внутренне 9), внутри лекции —
   исходный порядок PRACTICE_TASKS. В контенте лекция 9 лежит между 3 и 4,
   поэтому сводка, «Продолжить» и очередь повтора сортируются явно. */
export const practiceOrderedTasks = (tasks = PRACTICE_TASKS) =>
  (tasks || []).slice().sort((a, b) => {
    const left = practiceTaskLecture(a);
    const right = practiceTaskLecture(b);
    const leftRank = left === null ? Number.MAX_SAFE_INTEGER : left;
    const rightRank = right === null ? Number.MAX_SAFE_INTEGER : right;
    return leftRank - rightRank;
  });

/* Состояние строки задачи: решено, бейдж, мета даты, aria-суффикс.
   Мусор в записи не считается ни решением, ни расписанием (A5). */
export const practiceRowState = (task, record = {}, now = Date.now()) => {
  const data = asPracticeRecord(record);
  const solved = data.solved === true;
  /* задачи блока вне SRS: чужой srs у fp-* модель игнорирует (§7.6) */
  const schedule = solved && !blockForTask(task.id) && isValidSrs(data.srs) ? data.srs : null;
  const today = dayIndex(now);
  let days = null;
  let due = null;
  if (schedule) {
    days = dayIndex(schedule.due) - today;
    due = days <= 0 ? "today" : days === 1 ? "tomorrow" : days <= 7 ? "soon" : null;
  }

  let solvedAgo = null;
  let solvedAgoLabel = "";
  const solvedAt = data.solvedAt;
  if (solved && Number.isFinite(solvedAt) && solvedAt > 0 && solvedAt <= now) {
    solvedAgo = Math.max(0, today - dayIndex(solvedAt));
    solvedAgoLabel =
      solvedAgo === 0
        ? "решено сегодня"
        : solvedAgo === 1
          ? "решено вчера"
          : `решено ${solvedAgo} ${plural(solvedAgo, "день", "дня", "дней")} назад`;
  }

  const dayWord = days === null ? "" : plural(days, "день", "дня", "дней");
  let badge = null;
  let ariaSuffix = "";
  if (due === "today") {
    badge = { kind: "due", label: "сегодня" };
    ariaSuffix = "повтор сегодня";
  } else if (due === "tomorrow") {
    badge = { kind: "soon", label: "завтра" };
    ariaSuffix = "повтор завтра";
  } else if (due === "soon") {
    badge = { kind: "soon", label: `через ${days} ${dayWord}` };
    ariaSuffix = `повтор через ${days} ${dayWord}`;
  } else if (solved) {
    badge = { kind: "ok", label: "решено" };
    ariaSuffix = "решено";
  }

  return { solved, schedule, due, days, badge, solvedAgo, solvedAgoLabel, ariaSuffix };
};

/* Сводка контекста: решено/всего, процент, полоса, «Повторить сегодня», «Осталось».
   dueToday — due ≤ сегодня; soonCount — завтра…+7 (горизонт «Скоро»). */
export const practiceSummary = ({
  tasks = PRACTICE_TASKS,
  practice = {},
  now = Date.now(),
} = {}) => {
  const records = asPracticeRecord(practice);
  const rows = practiceOrderedTasks(tasks).map((task) => ({
    task,
    record: asPracticeRecord(records[task.id]),
    state: practiceRowState(task, records[task.id], now),
  }));
  const total = rows.length;
  const solved = rows.filter((row) => row.state.solved).length;
  const byDays = (a, b) => (a.state.days ?? 0) - (b.state.days ?? 0);
  const dueRows = rows.filter((row) => row.state.due === "today").sort(byDays);
  const soonRows = rows
    .filter((row) => row.state.due === "tomorrow" || row.state.due === "soon")
    .sort(byDays);
  const date = new Date(now);

  return {
    rows,
    total,
    solved,
    left: total - solved,
    percent: total ? Math.round((solved / total) * 100) : 0,
    barPercent: total ? Math.round((solved / total) * 1000) / 10 : 0,
    dueToday: dueRows.length,
    soonCount: soonRows.length,
    hasSrs: rows.some((row) => row.state.schedule !== null),
    dueRows,
    soonRows,
    dateLabel: date.toLocaleDateString("ru-RU", { day: "numeric", month: "long" }),
  };
};

/* «Продолжить»: последняя открытая задача, если она ещё не решена в контексте,
   иначе первая нерешённая по порядку. lastOpenedId валидируется по PRACTICE_TASKS. */
/* Следующая нерешённая задача в том же контексте. Возвращает destination
   для primary «Дальше»; null — следующей нет, экран сам выберет fallback. */
export const nextPracticeTask = ({
  task,
  state = {},
  practice = {},
  blockId = null,
} = {}) => {
  if (!task || state.previewBlock) return null;
  const block = blockId ? blockById(blockId) : blockForTask(task.id);
  let list;
  let lecture = null;
  if (block) {
    list = block.tasks || [];
  } else {
    const raw = state.practiceLecture;
    lecture = raw !== null && raw !== undefined ? Number(raw) : null;
    list = lecture === null
      ? PRACTICE_TASKS
      : PRACTICE_TASKS.filter((item) => practiceTaskLecture(item) === lecture);
    list = practiceOrderedTasks(list);
  }
  const index = list.findIndex((item) => item.id === task.id);
  if (index < 0) return null;
  const next = list
    .slice(index + 1)
    .find((item) => !solvedIn(practice[item.id]));
  if (!next) return null;
  return {
    taskId: next.id,
    lecture: block ? null : lecture,
    blockId: block ? block.id : null,
  };
};

export const practiceContinue = ({
  tasks = PRACTICE_TASKS,
  practice = {},
  lastOpenedId = null,
} = {}) => {
  const records = asPracticeRecord(practice);
  const unresolved = practiceOrderedTasks(tasks).filter((task) => !solvedIn(records[task.id]));
  if (!unresolved.length) return null;
  if (lastOpenedId && PRACTICE_TASKS.some((task) => task.id === lastOpenedId)) {
    const candidate = unresolved.find((task) => task.id === lastOpenedId);
    if (candidate) return candidate;
  }
  return unresolved[0];
};

/* Очередь «Повторить»: сегодня (due ≤ сегодня) и «Скоро» (1–7 дней).
   Пустого состояния нет: при 0/0 фильтр нормализуется в «Все». */
export const practiceReview = ({
  tasks = PRACTICE_TASKS,
  practice = {},
  now = Date.now(),
} = {}) => {
  const summary = practiceSummary({ tasks, practice, now });
  return {
    today: {
      label: "Повторить сегодня",
      count: summary.dueToday,
      dateLabel: summary.dateLabel,
      rows: summary.dueRows,
    },
    soon: {
      label: "Скоро",
      count: summary.soonCount,
      sub: "Ближайшие дни",
      rows: summary.soonRows,
    },
    total: summary.dueToday + summary.soonCount,
  };
};

/* Строка «На сегодня всё повторено» — единственные условия показа (§3.6.1). */
export const practiceStatusLine = ({ filter = "all", summary } = {}) => {
  if (!summary) return false;
  if (filter === "review") return summary.dueToday === 0;
  if (filter === "all") {
    return summary.dueToday === 0 && summary.soonCount === 0 && summary.hasSrs;
  }
  return false;
};

/* Каноническое правило чипа «Повторить» (§3.5): с числом при due > 0,
   без числа при due = 0 и soon > 0, скрыт при 0/0; фильтр нормализуется в all. */
export const practiceFilterModel = ({ filter = "all", summary } = {}) => {
  const known = ["all", "unresolved", "review"];
  let next = known.includes(filter) ? filter : "all";
  const visible = Boolean(summary) && (summary.dueToday > 0 || summary.soonCount > 0);
  if (next === "review" && !visible) next = "all";

  let reviewChip = null;
  if (visible) {
    reviewChip =
      summary.dueToday > 0
        ? {
            text: `Повторить ${summary.dueToday}`,
            count: summary.dueToday,
            ariaLabel: `Повторить, ${summary.dueToday} ${pluralTaskAcc(summary.dueToday)}`,
          }
        : { text: "Повторить", count: null, ariaLabel: "Повторить" };
  }

  return { filter: next, visible, reviewChip };
};

/* Пустые состояния хаба: «в лекции всё решено» и «все задачи решены». */
export const practiceEmptyKind = ({ context = null, filter = "all", summary } = {}) => {
  if (!summary || summary.total === 0) return null;
  const allSolved = summary.solved === summary.total;
  if (context !== null && context !== undefined) {
    return allSolved && filter !== "review" ? "lecture-done" : null;
  }
  if (filter === "unresolved" && allSolved) return "all-solved";
  return null;
};

/* Контекст лекции из state.practiceLecture (0-based id): валиден только
   целый id, у которого есть задачи; иначе — вся практика (B22). */
export const practiceContextLecture = (practiceLecture) => {
  if (practiceLecture === null || practiceLecture === undefined || practiceLecture === "") {
    return null;
  }
  const id = Number(practiceLecture);
  if (!Number.isInteger(id) || id < 0) return null;
  const lecture = id + 1;
  return PRACTICE_TASKS.some((task) => practiceTaskLecture(task) === lecture) ? lecture : null;
};

/* Строка-блок «Первая практика»: прогресс, мета, статус, aria.
   stat — результат blockState()/blockStat(), функция сама storage не читает. */
export const practiceBlockInfo = (block, stat) => {
  if (!block || !stat) return null;
  const tasks = block.tasks || [];
  const total = tasks.length;
  const solved = Math.max(0, Math.min(total, Number(stat.solved) || 0));
  const requiredTotal = tasks.filter((task) => task.required !== false).length;
  const optionalTotal = total - requiredTotal;
  const unlock = block.unlock || {};
  const afterLectureFour = unlock.kind === "exam" && Number(unlock.lectureId) === 3;
  const status = stat.unlocked
    ? "доступна"
    : afterLectureFour
      ? "после экзамена лекции 4"
      : "закрыта";

  return {
    id: block.id,
    title: block.title,
    solved,
    total,
    unresolved: total - solved,
    requiredTotal,
    optionalTotal,
    meta: `${requiredTotal} ${plural(
      requiredTotal,
      "обязательная",
      "обязательных",
      "обязательных"
    )} · ${optionalTotal} по желанию`,
    status,
    state: stat.status || (stat.unlocked ? "available" : "locked"),
    ariaLabel: `${block.title}, ${solved} из ${total}, ${status}, открыть блок`,
  };
};

/* ---------- Возврат с задачи на хаб (§4.3) ----------
   Снимок строки делает DOM-слой (practice.js), а чистые правила выбора
   цели фокуса живут здесь: rows = [{taskId, section}], без DOM. */

/* Позиция прокрутки после пересборки хаба: не больше высоты документа. */
export const clampPracticeScroll = (value, max) => {
  const target = Number(value);
  if (!Number.isFinite(target) || target <= 0) return 0;
  const limit = Number(max);
  if (!Number.isFinite(limit)) return Math.round(target);
  return Math.round(Math.min(target, Math.max(0, limit)));
};

/* info — { taskId, section, sectionIndex, index, filter } с момента ухода;
   rows — текущие строки хаба в порядке документа. Правила §4.3 п.3:
   1) исчезнувшая из «Повторить» очередь → чип «Все» и scrollTo(0,0);
   2) строка на месте исчезнувшей → первая строка следующей секции → чип;
   3) секции больше нет → первая строка секции с тем же номером (следующая). */
export const practiceReturnTarget = ({ info = null, rows = [], filter = "all" } = {}) => {
  if (info && info.filter === "review" && filter === "all") {
    return { kind: "chip", filter: "all", resetScroll: true };
  }

  const list = (rows || []).filter((row) => row && row.taskId);
  if (!info) return list.length ? { kind: "row", taskId: list[0].taskId } : { kind: "chip" };

  const exact = list.find((row) => row.taskId === info.taskId);
  if (exact) return { kind: "row", taskId: exact.taskId, restoreScroll: true };

  const sections = [];
  list.forEach((row) => {
    if (!sections.includes(row.section)) sections.push(row.section);
  });

  const sameSection = list.filter((row) => row.section === info.section);
  if (sameSection.length) {
    const index = Number.isInteger(info.index) && info.index >= 0 ? info.index : 0;
    if (sameSection[index]) return { kind: "row", taskId: sameSection[index].taskId };
    const nextKey = sections[sections.indexOf(info.section) + 1];
    const nextRow = nextKey ? list.find((row) => row.section === nextKey) : null;
    if (nextRow) return { kind: "row", taskId: nextRow.taskId };
    return { kind: "chip" };
  }

  const sectionIndex = Number.isInteger(info.sectionIndex) ? info.sectionIndex : 0;
  const fallbackKey = sections[sectionIndex];
  const fallbackRow = fallbackKey ? list.find((row) => row.section === fallbackKey) : null;
  if (fallbackRow) return { kind: "row", taskId: fallbackRow.taskId };
  return { kind: "chip" };
};

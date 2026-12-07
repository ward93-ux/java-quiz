/* Практика кода: список задач, экран задачи и проверка решения. */

import { PRACTICE_TASKS, PRACTICE_LEVELS } from "../practice.js?v=0.209";
import { ALL_PRACTICE_TASKS, blockById, blockForTask } from "../practice-blocks.js?v=0.209";
import {
  blockState,
  practiceBlockInfo,
  practiceContextLecture,
  practiceContinue,
  practiceEmptyKind,
  practiceFilterModel,
  practiceLectureTitle,
  practiceLectureUi,
  nextPracticeTask,
  practiceRowState,
  practiceReview,
  practiceSections,
  practiceStatusLine,
  practiceSummary,
  practiceTaskLecture,
  practiceReturnTarget,
  clampPracticeScroll,
  taskAssistFlags,
} from "../practice-state.js?v=0.209";
import {
  dayStart,
  isValidSrs,
  next as nextPracticeSrs,
  PRACTICE_SRS_INTERVALS,
} from "../practice-srs.js?v=0.209";
import { escapeHtml, plural, pluralTaskAcc } from "../util.js?v=0.209";
import {
  loadPractice,
  loadPracticeLast,
  saveTaskCode,
  markTaskSolved,
  markTaskRepeatFailed,
  recordActivity,
} from "../storage.js?v=0.209";
import { runJava, checkOutput, RunnerError } from "../runner.js?v=0.209";
import { blockIcon, chevronIcon } from "../icons.js?v=0.209";
import { hapticError, hapticSuccess } from "../telegram.js?v=0.209";
import { toast } from "../ui.js?v=0.209";
import { renderBlock } from "./block.js?v=0.209";
import { mountTaskEditor } from "../task-editor.js?v=0.209";
import {
  diffOutput,
  summaryHtml,
  shouldShowAllButton,
  emptyMarker,
} from "../task-diff.js?v=0.209";
import { humanizeCompileError } from "../compile-hints.js?v=0.209";

export const taskById = (id) => ALL_PRACTICE_TASKS.find((task) => task.id === id);

let taskViewState = null;

const nextTaskTarget = (task, block = null) => {
  if (!task || !taskViewState) return null;
  return nextPracticeTask({
    task,
    state: taskViewState,
    practice: loadPractice(),
    blockId: block ? block.id : null,
  });
};

/* ---------- Правила успеха/провала повтора (§7.1–7.4) ----------
   Чистые планы: storage пишет только то, что решил экран, а тесты проверяют
   матрицу «чистый / подсказка / решение / блок / preview» без DOM и сети. */

const recordHasSrs = (record) =>
  Boolean(record) && record.solved === true && isValidSrs(record.srs);

const dueDateLabel = (time) =>
  new Date(time).toLocaleDateString("ru-RU", { day: "numeric", month: "long" });

const intervalDays = (step) =>
  PRACTICE_SRS_INTERVALS[
    Math.min(Math.max(Number(step) || 1, 1) - 1, PRACTICE_SRS_INTERVALS.length - 1)
  ];

const srsSuccessToast = (previous, now) => {
  const today = dayStart(now);
  if (isValidSrs(previous) && previous.due > today) {
    return `Повтор по плану — ${dueDateLabel(previous.due)}`;
  }
  const next = nextPracticeSrs(previous, true, now);
  if (next.step <= 1) return "Засчитано. Повтор через 3 дня";
  const days = intervalDays(next.step);
  return `Повтор через ${days} ${plural(days, "день", "дня", "дней")}`;
};

export const practiceSuccessPlan = ({
  record = {},
  hasBlock = false,
  preview = false,
  hintsShown = 0,
  solutionShown = false,
  now = Date.now(),
} = {}) => {
  if (preview) {
    return {
      write: false,
      counted: false,
      mode: "preview",
      toast: "Просмотр: результат не сохранён",
      statusText: "Верно",
      mainText: hasBlock
        ? "Режим просмотра: задача решена, но прогресс не сохранён. Закрой preview и пройди практику после экзамена."
        : "Режим просмотра: решение и прогресс не сохраняются.",
    };
  }

  /* Блок живёт вне SRS: успех закрывает задачу, но подсказка его не отменяет. */
  if (hasBlock) {
    return {
      write: true,
      counted: true,
      mode: "block",
      toast: "Задача решена",
      statusText: "Верно",
      mainText: "",
    };
  }

  const hasSrs = recordHasSrs(record);
  const assisted = Number(hintsShown) > 0 || solutionShown === true;

  if (assisted) {
    if (hasSrs) {
      return {
        write: true,
        counted: false,
        mode: "assisted",
        toast: "Повтор не засчитан",
        /* При показанном решении пояснение уже в .task-assist-note,
           результат остаётся обычным «Верно» (§7.2). */
        statusText: solutionShown ? "Верно" : "Повтор не засчитан",
        mainText: solutionShown
          ? ""
          : "Повтор засчитывается только успешным запуском без подсказки.",
      };
    }
    return {
      write: true,
      counted: false,
      mode: "assisted",
      toast: "Задача решена",
      statusText: "Верно",
      mainText:
        "Задача решена, но повтор не запланирован: была подсказка или показано решение.",
    };
  }

  return {
    write: true,
    counted: true,
    mode: "clean",
    toast: srsSuccessToast(record.srs, now),
    statusText: "Верно",
    mainText: "Задача решена и сохранена — можно идти дальше.",
  };
};

/* Провал засчитывается только на повторe с наступившим due; ошибка раннера,
   preview и задачи блока сюда не попадают (§7.4). */
export const practiceRepeatFailurePlan = ({
  record = {},
  hasBlock = false,
  preview = false,
  now = Date.now(),
} = {}) => {
  if (preview || hasBlock) return null;
  if (!recordHasSrs(record)) return null;
  if (record.srs.due > dayStart(now)) return null;
  return { toast: "Повторить завтра" };
};

/* Пояснение «Повтор не засчитан» — только на задаче с валидным srs и
   показанным решением; без srs / в preview его нет (AC-42, AC-44). */
export const shouldShowTaskAssistNote = ({
  record = {},
  solutionShown = false,
  preview = false,
} = {}) => !preview && solutionShown === true && recordHasSrs(record);

export const practiceAssistNoteHtml = () => `
  <div class="task-assist-note" role="note">
    <p class="task-assist-note__status">Повтор не засчитан</p>
    <p class="task-assist-note__text">Повтор засчитывается только успешным запуском без подсказки.</p>
    <button class="task-assist-note__button" type="button" data-action="hide-solution">Скрыть и попробовать</button>
  </div>`;

const formatTaskText = (text) =>
  escapeHtml(text)
    .split("\n\n")
    .map((paragraph) => `<p>${paragraph.replace(/`([^`]+)`/g, "<code>$1</code>")}</p>`)
    .join("");

const describeCheck = (check) => {
  if (check.type === "exact") return check.value;
  const parts = (check.value || []).map((part) => `«${part}»`).join(", ");
  const forbidden = (check.notContains || []).map((part) => `«${part}»`).join(", ");
  return `${parts}${forbidden ? `, но без ${forbidden}` : ""}`;
};

const taskDifficulty = (task) => Math.min(3, Math.max(1, Number(task.difficulty) || 1));

const difficultyHtml = (task) => {
  const level = taskDifficulty(task);
  const names = { 1: "просто", 2: "средне", 3: "сложно" };
  const dots = Array.from({ length: 3 }, (_, index) =>
    `<span class="difficulty__dot${index < level ? " is-on" : ""}"></span>`
  ).join("");
  return `<span class="difficulty" aria-label="Сложность: ${names[level]}">${dots}<span class="difficulty__label">${names[level]}</span></span>`;
};

/* ---------- Хаб практики ----------
   Числа и состояния считает practice-state.js; здесь только разметка.
   Чипы и «Продолжить» выставляют data-action, обработчик — в events.js.
   history/scroll/фокус фильтра — этап навигации (§3.5 ТЗ). */

const CHECK_MARK_SVG = `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;

const inlineText = (text) => escapeHtml(text).replace(/`([^`]+)`/g, "<code>$1</code>");

const descriptionLine = (task) =>
  String(task.description || "")
    .split("\n")[0]
    .replace(/^(Лекция\s+\d+\.|Первая практика\.)\s*/i, "");

const badgeHtml = (badge) =>
  badge
    ? `<span class="practice-badge practice-badge--${badge.kind}">${badge.label}</span>`
    : "";

const chipHtml = ({ value, label, pressed, ariaLabel }) => `
    <button class="practice-chip${pressed ? " is-on" : ""}" type="button" data-action="practice-filter" data-filter="${value}" aria-pressed="${pressed ? "true" : "false"}"${
      ariaLabel ? ` aria-label="${escapeHtml(ariaLabel)}"` : ""
    }>${label}</button>`;

const practiceSumHtml = (summary) => {
  /* Канон макета: «Повтор сегодня · 3 задачи», без точки и акцента.
     Сводка — счётчик, поэтому именительный падеж: «1 задача». */
  const leftDue =
    summary.dueToday > 0
      ? `<span>Повтор сегодня · ${summary.dueToday} ${plural(
          summary.dueToday,
          "задача",
          "задачи",
          "задач"
        )}</span>`
      : "";
  return `
  <section class="practice-sum" aria-label="Сводка практики">
    <p class="practice-sum__row">
      <span class="practice-sum__num">${summary.solved}</span>
      <span class="practice-sum__of">из ${summary.total} ${plural(summary.total, "задача", "задачи", "задач")}</span>
      <span class="practice-sum__pct">${summary.percent}%</span>
    </p>
    <div class="practice-sum__bar" role="progressbar" aria-valuemin="0" aria-valuemax="${summary.total}" aria-valuenow="${summary.solved}" aria-valuetext="Решено ${summary.solved} из ${summary.total}">
      <span style="width:${summary.barPercent}%"></span>
    </div>
    <p class="practice-sum__foot">${leftDue}<span class="practice-sum__left">Осталось ${summary.left}</span></p>
  </section>`;
};

const continueHtml = (task) => {
  const lecture = practiceLectureUi(practiceTaskLecture(task));
  const minutes = task.minutes || 8;
  const label = `Продолжить: «${task.title}», Лекция ${lecture}, ~${minutes} мин`;
  return `
  <button class="practice-continue" type="button" data-action="practice-continue" data-task="${task.id}" aria-label="${escapeHtml(label)}">
    <span class="practice-continue__k">Продолжить</span>
    <span class="practice-continue__t">${escapeHtml(task.title)}</span>
    <span class="practice-continue__m">Лекция ${lecture} · ~${minutes} мин</span>
    <span class="practice-continue__go" aria-hidden="true">→</span>
  </button>`;
};

const rowHtml = ({ task, state, number, filter, showLecture }) => {
  const minutes = task.minutes || 8;
  const lecture = practiceLectureUi(practiceTaskLecture(task));
  const description = descriptionLine(task);
  /* описание видят нерешённые, due-строки и весь фильтр «Повторить»;
     у решённой строки без бейджа остаётся одна мета (кадр 01) */
  const showDescription = !state.solved || state.due !== null || filter === "review";
  const prefix = showLecture && filter === "review" ? `Лекция ${lecture} · ` : "";
  let meta;
  if (filter === "review" && state.solvedAgoLabel) {
    meta = `<span>${prefix}${state.solvedAgoLabel}</span>`;
  } else if (state.due && state.solvedAgoLabel) {
    meta = `<span>${state.solvedAgoLabel}</span>`;
  } else if (state.solved && state.solvedAgoLabel) {
    /* кадр 01 после полировки: у решённой строки без due —
       «~5 мин · решено 6 дней назад», без точек сложности */
    meta = `<span>~${minutes} мин</span><span aria-hidden="true">·</span><span>${state.solvedAgoLabel}</span>`;
  } else {
    meta = `${difficultyHtml(task)}<span>~${minutes} мин</span>`;
  }
  const label = `Открыть задачу «${task.title}»${state.ariaSuffix ? `, ${state.ariaSuffix}` : ""}`;

  return `
    <li>
      <button class="task-row${state.solved ? " task-row--solved" : ""}${state.due === "today" ? " is-due" : ""}" type="button" data-action="open-task" data-task="${task.id}" aria-label="${escapeHtml(label)}">
        <span class="task-row__num">${String(number).padStart(2, "0")}</span>
        <span class="task-row__body">
          <span class="task-row__title">${escapeHtml(task.title)}${badgeHtml(state.badge)}</span>
          ${
            showDescription && description
              ? `<span class="task-row__desc">${inlineText(description)}</span>`
              : ""
          }
          <span class="task-row__meta">${meta}</span>
        </span>
        <span class="task-row__arrow" aria-hidden="true">→</span>
      </button>
    </li>`;
};

const sectionHtml = (section, rows) => `
  <section class="practice-section" data-lecture="${section.lecture}" aria-label="${escapeHtml(section.ariaLabel)}">
    <div class="practice-section__head">
      <p class="practice-section__kicker"><span>${section.kicker}</span><span class="practice-section__count">${section.solved} / ${section.total}</span></p>
      <h2 class="practice-section__title">${escapeHtml(section.title)}</h2>
      ${section.sub ? `<p class="practice-section__sub">${escapeHtml(section.sub)}</p>` : ""}
    </div>
    <ul class="task-list">${rows}</ul>
  </section>`;

const reviewSectionHtml = ({ label, count, title, rows }) => `
  <section class="practice-section practice-section--review" aria-label="${escapeHtml(label)}">
    <div class="practice-section__head">
      <p class="practice-section__kicker"><span>${escapeHtml(label)}</span><span class="practice-section__count">${count}</span></p>
      <h2 class="practice-section__title">${escapeHtml(title)}</h2>
    </div>
    <ul class="task-list">${rows}</ul>
  </section>`;

const blockRowHtml = (info) => `
  <button class="practice-block-row" type="button" data-action="open-practice-block" data-block="${info.id}" data-state="${info.state}" aria-label="${escapeHtml(info.ariaLabel)}">
    <span class="practice-block-row__ico" aria-hidden="true">${blockIcon(18)}</span>
    <span class="practice-block-row__title">${escapeHtml(info.title)}<span class="practice-block-row__count">· ${info.solved} / ${info.total}</span></span>
    <span class="practice-block-row__meta">${info.meta}</span>
    <span class="practice-block-row__status">${info.status}</span>
    <span class="practice-block-row__go" aria-hidden="true">→</span>
  </button>`;

const statusLineHtml = () =>
  `<p class="practice-status-line">На сегодня всё повторено</p>`;

const emptyHtml = ({ kind, summary }) => {
  const due = summary.dueToday;
  if (kind === "lecture-done") {
    const dueText =
      due === 0
        ? "Все вернутся позже — по интервалам."
        : due === 1
          ? "Одна ждёт повтора сегодня, остальные вернутся позже."
          : `${due} ждут повтора сегодня, остальные вернутся позже.`;
    const repeatButton =
      due > 0
        ? `<button class="btn btn--primary" type="button" data-action="practice-filter" data-filter="review">Повторить ${due} ${pluralTaskAcc(due)}</button>`
        : "";
    return `
  <section class="practice-empty" aria-label="В этой лекции всё решено">
    <span class="practice-empty__mark" aria-hidden="true">${CHECK_MARK_SVG}</span>
    <h2 class="practice-empty__title">В этой лекции всё решено</h2>
    <p class="practice-empty__text">${summary.total} из ${summary.total} задач закрыты. ${dueText}</p>
    <div class="practice-empty__actions">
      ${repeatButton}
      <button class="btn btn--secondary" type="button" data-action="open-practice">Все задачи практики</button>
    </div>
    <p class="practice-empty__note">Повторение — та же задача и тот же редактор. Засчитывается только успешный запуск.</p>
  </section>`;
  }

  const dueText =
    due === 0
      ? "Дальше — повторение по интервалам."
      : due === 1
        ? "Дальше — повторение по интервалам: сегодня ждёт 1 задача."
        : `Дальше — повторение по интервалам: сегодня ждут ${due} ${plural(due, "задача", "задачи", "задач")}.`;
  return `
  <section class="practice-empty" aria-label="Все задачи решены">
    <span class="practice-empty__mark" aria-hidden="true">${CHECK_MARK_SVG}</span>
    <h2 class="practice-empty__title">Все задачи решены</h2>
    <p class="practice-empty__text">В фильтре «Не решено» пусто: ${summary.solved} из ${summary.total} задач закрыты. ${dueText}</p>
    <div class="practice-empty__actions">
      ${
        due > 0
          ? `<button class="btn btn--primary" type="button" data-action="practice-filter" data-filter="review">Повторить ${due} ${pluralTaskAcc(due)}</button>`
          : ""
      }
      <button class="btn btn--secondary" type="button" data-action="practice-filter" data-filter="all">Смотреть все задачи</button>
    </div>
    <p class="practice-empty__note">Новые задачи появятся здесь сами — фильтр не нужно сбрасывать.</p>
  </section>`;
};

/* Чистая разметка хаба: тесты проверяют её без DOM. */
export const practiceHubHtml = ({
  state = {},
  practice = {},
  now = Date.now(),
  block = null,
  blockStat = null,
  lastOpenedId = null,
} = {}) => {
  const context = practiceContextLecture(state.practiceLecture);
  const sections = practiceSections({ practice, context });
  const lectureTasks = sections.flatMap((section) => section.tasks);
  const summary = practiceSummary({
    tasks: context === null ? ALL_PRACTICE_TASKS : lectureTasks,
    practice,
    now,
  });
  const filterModel = practiceFilterModel({ filter: state.practiceFilter, summary });
  const filter = filterModel.filter;
  const isReview = filter === "review";
  const emptyKind = practiceEmptyKind({ context, filter, summary });
  const isEmpty = emptyKind !== null;
  const statusLine = practiceStatusLine({ filter, summary });
  const showChips = emptyKind !== "lecture-done";
  const showContinue = !isEmpty && filter === "all";
  const continueTask = showContinue
    ? practiceContinue({ tasks: lectureTasks, practice, lastOpenedId })
    : null;

  const stateById = new Map(summary.rows.map((row) => [row.task.id, row.state]));
  const rowOf = (task) =>
    stateById.get(task.id) || practiceRowState(task, (practice || {})[task.id], now);

  const sectionList = sections
    .map((section) => {
      const rows = section.tasks
        .map((task, index) => ({ task, index, state: rowOf(task) }))
        .filter((row) => (filter === "unresolved" ? !row.state.solved : true))
        .map((row) => rowHtml({ ...row, number: row.index + 1, filter, showLecture: context === null }))
        .join("");
      if (!rows) return "";
      return sectionHtml(section, rows);
    })
    .join("");

  let reviewList = "";
  if (isReview) {
    const review = practiceReview({ tasks: lectureTasks, practice, now });
    let number = 0;
    const rowsHtml = (rows) =>
      rows
        .map(({ task, state }) => rowHtml({ task, state, number: (number += 1), filter, showLecture: context === null }))
        .join("");
    const todayRows = rowsHtml(review.today.rows);
    const soonRows = rowsHtml(review.soon.rows);
    reviewList =
      (review.today.count > 0
        ? reviewSectionHtml({
            label: review.today.label,
            count: review.today.count,
            title: review.today.dateLabel,
            rows: todayRows,
          })
        : "") +
      (review.soon.count > 0
        ? reviewSectionHtml({
            label: review.soon.label,
            count: review.soon.count,
            title: review.soon.sub,
            rows: soonRows,
          })
        : "");
  }

  const blockInfo = practiceBlockInfo(block, blockStat);
  const showBlock =
    context === null &&
    !isReview &&
    !isEmpty &&
    Boolean(blockInfo) &&
    (filter === "all" || blockInfo.unresolved > 0);

  const headTitle = context === null ? "Практика" : practiceLectureTitle(context);
  const lead = isReview
    ? "Сначала сегодня, потом скоро — по интервалам."
    : context === null
      ? "Задачи по лекциям. Код — на экране задачи."
      : `${summary.total} ${plural(summary.total, "задача", "задачи", "задач")} лекции. ${
          summary.solved === summary.total
            ? "Все решены хотя бы раз."
            : "Пиши код на экране задачи."
        }`;

  const chips = [
    chipHtml({ value: "all", label: "Все", pressed: filter === "all" }),
    chipHtml({ value: "unresolved", label: "Не решено", pressed: filter === "unresolved" }),
    filterModel.reviewChip
      ? chipHtml({
          value: "review",
          label:
            filterModel.reviewChip.count === null
              ? "Повторить"
              : `Повторить <b>${filterModel.reviewChip.count}</b>`,
          pressed: isReview,
          ariaLabel: filterModel.reviewChip.ariaLabel,
        })
      : "",
  ].join("");

  const body = isEmpty
    ? emptyHtml({ kind: emptyKind, summary })
    : isReview
      ? `${reviewList}<p class="practice-review-note">Засчитывается только успешный запуск.</p>`
      : `${sectionList}${showBlock ? blockRowHtml(blockInfo) : ""}`;

  return `
<div class="practice-hub" data-context="${context === null ? "all" : "lecture"}" data-filter="${filter}">
  <header class="practice-head">
    <h1 data-screen-focus tabindex="-1">${escapeHtml(headTitle)}</h1>
    <p class="practice-lead${isReview ? " practice-review-lead" : ""}">${escapeHtml(lead)}</p>
  </header>
  ${practiceSumHtml(summary)}
  ${filter === "all" && statusLine ? statusLineHtml() : ""}
  ${continueTask ? continueHtml(continueTask) : ""}
  ${showChips ? `<div class="practice-chips" role="group" aria-label="Фильтр задач">${chips}</div>` : ""}
  ${isReview && statusLine ? statusLineHtml() : ""}
  ${body}
</div>`;
};

/* ---------- Фокус и позиция при пересборке хаба ----------
   Облако вызывает render() на том же экране: до innerHTML запоминаем
   activeElement и scrollY, после — возвращаем их (AC-32). При возврате
   с задачи позицию и строку восстанавливает restorePracticeReturn (§4.3). */

const practiceSectionKey = (section) => {
  if (!section) return null;
  if (section.dataset.lecture !== undefined) return `lecture:${section.dataset.lecture}`;
  const kicker = section.querySelector(".practice-section__kicker span");
  return `review:${kicker ? kicker.textContent.trim() : "review"}`;
};

const collectPracticeSections = (root) => {
  const sections = [...root.querySelectorAll(".practice-hub .practice-section")];
  return sections.map((section) => ({
    key: practiceSectionKey(section),
    rows: [...section.querySelectorAll(".task-list .task-row")].map((row, index) => ({
      taskId: row.dataset.task,
      index,
    })),
  }));
};

/* Снимок строки перед уходом в задачу: секция, номер строки, фильтр. */
export const capturePracticeReturn = ({ app, taskId, filter = "all" } = {}) => {
  const sections = collectPracticeSections(app);
  const sectionIndex = sections.findIndex((section) =>
    section.rows.some((row) => row.taskId === taskId)
  );
  const section = sectionIndex >= 0 ? sections[sectionIndex] : null;
  const index = section ? section.rows.findIndex((row) => row.taskId === taskId) : 0;
  return {
    taskId,
    section: section ? section.key : null,
    sectionIndex: Math.max(0, sectionIndex),
    index: Math.max(0, index),
    filter,
  };
};

const focusPracticeElement = (element, { preventScroll = true } = {}) => {
  if (!element || typeof element.focus !== "function") return false;
  try {
    element.focus({ preventScroll });
  } catch (error) {
    element.focus();
  }
  return true;
};

const practiceFocusInfo = (root, active) => {
  if (!active || !root.contains(active)) return null;
  const task = active.closest && active.closest('[data-action="open-task"]');
  if (task) return { kind: "task", taskId: task.dataset.task };
  const filter = active.closest && active.closest("[data-filter]");
  if (filter) return { kind: "filter", filter: filter.dataset.filter };
  const continued = active.closest && active.closest('[data-action="practice-continue"]');
  if (continued) return { kind: "continue", taskId: continued.dataset.task };
  const block = active.closest && active.closest('[data-action="open-practice-block"]');
  if (block) return { kind: "block", block: block.dataset.block };
  if (active.closest && active.closest("[data-screen-focus]")) return { kind: "heading" };
  return null;
};

const findPracticeFocus = (root, info) => {
  if (!info) return null;
  if (info.kind === "task") {
    return root.querySelector(
      `.practice-hub [data-action="open-task"][data-task="${info.taskId}"]`
    );
  }
  if (info.kind === "filter") {
    return (
      root.querySelector(`.practice-chip[data-filter="${info.filter}"]`) ||
      root.querySelector(`[data-action="practice-filter"][data-filter="${info.filter}"]`)
    );
  }
  if (info.kind === "continue") {
    return root.querySelector(
      `[data-action="practice-continue"][data-task="${info.taskId}"]`
    );
  }
  if (info.kind === "block") {
    return root.querySelector(
      `[data-action="open-practice-block"][data-block="${info.block}"]`
    );
  }
  if (info.kind === "heading") return root.querySelector("[data-screen-focus]");
  return null;
};

/* §4.3: строка исчезла из фильтра → ближайшая строка/чип; позиция — только
   когда вернулись на ту же строку. Вызывается после sync истории. */
export const restorePracticeReturn = ({ app, state } = {}) => {
  if (!state || !state.practiceReturn) return false;
  const info = state.practiceReturn;
  const scrollY = state.practiceScrollY;
  const sections = collectPracticeSections(app);
  const rows = sections.flatMap((section) =>
    section.rows.map((row) => ({ taskId: row.taskId, section: section.key }))
  );
  const target = practiceReturnTarget({ info, rows, filter: state.practiceFilter });
  state.practiceReturn = null;
  state.practiceScrollY = null;

  const focusChip = () => {
    const filter = target.filter || state.practiceFilter;
    const chip =
      app.querySelector(`.practice-chip[data-filter="${filter}"]`) ||
      app.querySelector(`[data-action="practice-filter"][data-filter="${filter}"]`);
    return focusPracticeElement(chip);
  };
  const focusHeading = () => focusPracticeElement(app.querySelector("[data-screen-focus]"));

  if (target.kind === "row") {
    const row = app.querySelector(
      `.practice-hub [data-action="open-task"][data-task="${target.taskId}"]`
    );
    if (row) {
      if (target.restoreScroll) {
        const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        window.scrollTo(0, clampPracticeScroll(scrollY, max));
        focusPracticeElement(row);
      } else {
        if (typeof row.scrollIntoView === "function") row.scrollIntoView({ block: "nearest" });
        focusPracticeElement(row);
      }
      return true;
    }
  }

  if (target.resetScroll) window.scrollTo(0, 0);
  return focusChip() || focusHeading();
};

export const renderPractice = ({ app, state, announce }) => {
  destroyTaskEditor();
  const returning = Boolean(state && state.practiceReturn);
  const active = typeof document !== "undefined" ? document.activeElement : null;
  const previousFocus = returning ? null : practiceFocusInfo(app, active);
  const scrollY = typeof window !== "undefined" ? window.scrollY : 0;
  const block = blockById("first-practice");
  app.innerHTML = practiceHubHtml({
    state,
    practice: loadPractice(),
    now: Date.now(),
    block,
    blockStat: block ? blockState(block.id) : null,
    lastOpenedId: loadPracticeLast()?.id || null,
  });
  if (returning) return;
  if (previousFocus) {
    const next = findPracticeFocus(app, previousFocus);
    focusPracticeElement(next || app.querySelector("[data-screen-focus]"));
  }
  if (typeof window !== "undefined" && Math.abs(window.scrollY - scrollY) > 2) {
    const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    window.scrollTo(0, clampPracticeScroll(scrollY, max));
  }
};
/* ---------- Редактор: единственный активный экземпляр ---------- */

let activeEditor = null;
let checkSequence = 0;
let running = false;
let lastCheck = null;
let boundContext = null;

export const getTaskEditor = () => activeEditor;

export const collapseTaskEditor = () => {
  const editor = getTaskEditor();
  return editor && typeof editor.collapse === "function" ? editor.collapse() : false;
};

export const destroyTaskEditor = () => {
  closeTaskOutputView({ restoreFocus: false });
  if (activeEditor) {
    activeEditor.destroy();
    activeEditor = null;
  }
};

export const flushTaskDraft = () => {
  if (activeEditor) activeEditor.flush();
};

const markTaskCodeModified = () => Boolean(activeEditor && activeEditor.isModified());

const blockFeedback = (block, task, stat) => {
  const required = task.required !== false;
  const requiredLeft = stat.requiredTotal - stat.requiredSolved;
  let text;
  if (stat.complete) {
    text = required
      ? `Блок закрыт: ${stat.requiredSolved} из ${stat.requiredTotal} обязательных.`
      : `Блок уже засчитан · необязательных ${stat.optionalSolved} из ${stat.optionalTotal}.`;
    if (required && stat.optionalRemaining > 0) {
      text += ` Необязательных осталось ${stat.optionalRemaining} — они не влияют на закрытие, можно вернуться в любой момент.`;
    }
  } else if (required) {
    text = `Обязательные: ${stat.requiredSolved} из ${stat.requiredTotal}. До закрытия блока — ещё ${requiredLeft} ${plural(
      requiredLeft,
      "задача",
      "задачи",
      "задач"
    )}.`;
  } else {
    text = `Необязательные: ${stat.optionalSolved} из ${stat.optionalTotal}. До закрытия блока нужно ещё ${requiredLeft} обязательных.`;
  }

  return {
    text,
    button: `<button class="btn" data-action="open-practice-block" data-block="${block.id}"${
      stat.complete && stat.optionalRemaining > 0 ? ' data-focus="optional"' : ""
    } type="button">К практике →</button>`,
  };
};

/* ---------- Шапка задачи ---------- */

const blockPanelNote = (text) =>
  String(text || "").replace(/^Обязательные:\s*\d+\s*из\s*\d+\.\s*/, "");

const blockPanelHtml = (block, required, stat) => {
  const done = Math.max(0, Math.min(stat.requiredTotal, stat.requiredSolved));
  const segments = Array.from({ length: Math.min(6, stat.requiredTotal) }, (_, index) =>
    `<i class="${index < done ? "is-done" : ""}"></i>`
  ).join("");
  const feedback = blockFeedback(block, { required }, stat);
  return `
    <div class="block-panel">
      <div class="block-panel__row">
        <span class="block-panel__label">Обязательные</span>
        <span class="block-panel__value">${stat.requiredSolved} / ${stat.requiredTotal}</span>
      </div>
      <div class="block-panel__seg">${segments}</div>
      <p class="block-panel__note">${escapeHtml(blockPanelNote(feedback.text))}</p>
    </div>`;
};

const kickerFor = (task, block) => {
  if (block) {
    const number = block.tasks.findIndex((item) => item.id === task.id) + 1;
    return `${block.title} · Задача ${number} из ${block.tasks.length}`;
  }
  const level = PRACTICE_LEVELS.find((item) => item.id === task.level);
  return `Практика · ${level ? level.title : "задача"}`;
};

const pageLines = (task) => String(task.description || "").replace(/^(Лекция\s+\d+\.|Первая практика\.)\s*/i, "");

/* ---------- Пояснение «Повтор не засчитан» ---------- */

const removeAssistNote = () => {
  const note = document.querySelector(".task-assist-note");
  if (note) note.remove();
};

const mountAssistNote = () => {
  if (document.querySelector(".task-assist-note")) return;
  const view = document.querySelector(".task-view");
  const editor = view && view.querySelector(".task-editor");
  if (!editor) return;
  editor.insertAdjacentHTML("beforebegin", practiceAssistNoteHtml());
};

/* ---------- Экран задачи ---------- */

export const renderTask = ({ app, state, announce }) => {
  const task = taskById(state.practiceId);
  if (!task) {
    renderPractice({ app, state, announce });
    return;
  }

  /* Предыдущий редактор уничтожаем до пересборки разметки: draft уже
     сохранён, обработчики сняты, is-code-mode и --vvh сняты. */
  destroyTaskEditor();
  /* инвалидируем возможный ответ прошлой проверки: новый экран её не ждёт */
  checkSequence += 1;
  running = false;
  lastCheck = null;

  const block = blockForTask(task.id);
  const preview = Boolean(block && state.previewBlock === block.id);
  if (block && !preview && !blockState(block.id).unlocked) {
    /* guard: заблокированный блок нельзя открыть через историю или сохранённое
       состояние — вместо задачи показываем locked-экран блока */
    state.screen = "block";
    state.practiceBlock = block.id;
    state.practiceId = null;
    state.returnBlock = null;
    renderBlock({ app, state, announce });
    return;
  }

  const data = loadPractice();
  const record = data[task.id] || {};
  const assist = taskAssistFlags(state, task.id);
  const level = PRACTICE_LEVELS.find((item) => item.id === task.level);
  const hints = task.hints || [];
  const showAllHints = task.level === 0;
  const shown = showAllHints ? hints.length : Math.min(assist.hintsShown, hints.length);
  const stat = block ? blockState(block.id, undefined, preview) : null;
  const required = task.required !== false;
  const title = task.title;
  const description = pageLines(task);
  /* Показанное решение не пишется черновиком и даёт пояснение только там,
     где есть что не засчитывать — на задаче с валидным srs (§7.2). */
  const solutionShown = assist.solutionShown && !preview;
  const assistNote = shouldShowTaskAssistNote({
    record,
    solutionShown: assist.solutionShown,
    preview,
  })
    ? practiceAssistNoteHtml()
    : "";

  const hintsHtml = hints.length
    ? `<details class="hints">
         <summary class="hints__summary">
           <span>Подсказки${showAllHints ? ` (${hints.length})` : ` (${shown}/${hints.length})`}</span>
           ${chevronIcon()}
         </summary>
         <div class="hints__body">
           ${hints.slice(0, shown).map((hint) => `<div class="hint">${formatTaskText(hint)}</div>`).join("")}
           ${shown < hints.length ? `<button class="btn hints__more" data-action="show-hint">Следующая подсказка</button>` : ""}
         </div>
       </details>`
    : "";

  const reqChip = block
    ? `<span class="task-chip task-chip--req${required ? "" : " task-chip--optional"}">${required ? "обязательная" : "по желанию"}</span>`
    : "";
  const solvedChip = record.solved ? '<span class="task-chip task-chip--done">решено</span>' : "";
  const panel = block && stat ? blockPanelHtml(block, required, stat) : "";
  const metaChips = [
    `<span class="task-chip">${["просто", "средне", "сложно"][taskDifficulty(task) - 1]}</span>`,
    `<span class="task-chip">~${task.minutes || 8} мин</span>`,
    level ? `<span class="task-chip">${escapeHtml(level.requires)}</span>` : "",
  ]
    .filter(Boolean)
    .join("");

  const conditionHtml = `<div class="task-desc cond">${formatTaskText(description)}</div>`;

  app.innerHTML = `
    <section class="task-view">
      <header class="task-head">
        <p class="task-kicker">${escapeHtml(kickerFor(task, block))}</p>
        <div class="task-head__row">
          <h1 class="task-title">${escapeHtml(title)}</h1>
          <div class="task-head__chips">${reqChip}${solvedChip}</div>
        </div>
        ${conditionHtml}
        <div class="task-meta">${metaChips}</div>
        ${panel}
        ${preview ? '<p class="preview-note" role="note">Режим просмотра: решение и прогресс не сохраняются.</p>' : ""}
      </header>

      <div class="cond cond--code" id="task-cond-code" hidden><button class="cond__close" type="button" data-action="toggle-cond" aria-label="Закрыть условие">×</button>${formatTaskText(description)}</div>

      ${hintsHtml}

      ${assistNote}

      <section class="task-editor">
        <div class="edhead">
          <span>Код</span>
          <button class="task-link" type="button" data-action="reset-task">Сбросить код</button>
          <button class="switch" type="button" role="switch" aria-checked="true" data-action="toggle-wrap">
            <span class="sw" aria-hidden="true"><i></i></span>Перенос строк
          </button>
        </div>
        <div class="code-editor"
             contenteditable="true"
             role="textbox"
             aria-multiline="true"
             aria-label="Код решения"
             spellcheck="false"
             autocapitalize="off"
             autocorrect="off"
             autocomplete="off"
             data-wrap="on"
             tabindex="0"></div>
        <div class="ed-fade" aria-hidden="true"></div>
        <span class="edge__arrow" aria-hidden="true">→</span>
      </section>

      <div class="task-console" id="task-console" hidden>
        <div class="task-console__row">
          <span class="task-console__icon" aria-hidden="true"></span>
          <span class="task-console__text"><b id="task-console-title"></b><span id="task-console-sub"></span></span>
          <span class="task-console__actions" id="task-console-actions"></span>
          <button class="task-console__chev" type="button" data-action="toggle-task-console"
            aria-expanded="true" aria-controls="task-console-body" aria-label="Свернуть результат">⌃</button>
        </div>
        <div class="task-console__body" id="task-console-body">
          <div class="task-console__head" id="task-console-head">
            <button class="task-console__exit" type="button" data-action="exit-task" id="task-console-exit">
              <span aria-hidden="true">←</span> <span id="task-console-exit-label">К практике</span>
            </button>
            <span class="task-console__label" id="task-console-label">Вывод программы</span>
          </div>
          <div id="task-result" class="task-result" aria-live="polite" tabindex="-1"></div>
        </div>
      </div>

      <div class="task-dock">
        <div class="ins" role="toolbar" aria-label="Вставка символов">
          <button class="ins__k ins__k--tab" type="button" data-ins="tab" aria-label="Вставить Tab (4 пробела)">Tab</button>
          <button class="ins__k" type="button" data-ins="{" aria-label="Вставить {">{</button>
          <button class="ins__k" type="button" data-ins="}" aria-label="Вставить }">}</button>
          <button class="ins__k" type="button" data-ins="(" aria-label="Вставить (">(</button>
          <button class="ins__k" type="button" data-ins=")" aria-label="Вставить )">)</button>
          <button class="ins__k" type="button" data-ins="&quot;" aria-label="Вставить &quot;">"</button>
          <button class="ins__k" type="button" data-ins=";" aria-label="Вставить ;">;</button>
          <button class="ins__k" type="button" data-ins="eol" aria-label="В конец строки">→|</button>
          <span class="ins__more" aria-hidden="true">→</span>
        </div>
        <div class="actionbar" id="task-actions"></div>
      </div>

      <div class="task-output" id="task-output" role="dialog" aria-modal="true" aria-labelledby="task-output-title" hidden>
        <header class="task-output__head">
          <b id="task-output-title">Вывод</b>
          <span class="task-output__meta" id="task-output-meta"></span>
          <button class="task-output__close" type="button" data-action="close-task-output" aria-label="Закрыть вывод">×</button>
        </header>
        <div class="task-output__body" id="task-output-body"></div>
        <footer class="task-output__foot">
          <button class="btn btn--secondary" type="button" data-action="copy-task-output">Копировать</button>
          <button class="btn btn--primary" type="button" data-action="close-task-output">К коду</button>
        </footer>
      </div>
    </section>`;

  const view = app.querySelector(".task-view");
  taskViewState = state;
  boundContext = { task, block, preview, stat };
  activeEditor = mountTaskEditor({
    view,
    task,
    preview,
    initialValue: record.code || task.starter,
    starter: task.starter,
    save: preview ? null : (code) => saveTaskCode(task.id, code),
    onValueChange: () => markTaskResultStale(),
  });
  /* Возврат в задачу с показанным решением (AC-75 сбрасывает флаг, но
     show-hint/облако перерисовывают экран без сброса): редактор сразу
     в режиме solutionPreview, черновик не затирается. */
  if (activeEditor && solutionShown && task.solution) activeEditor.setSolution(task.solution);
  renderActions("default", boundContext);
};

/* ---------- Панель действий ---------- */

const secondary = (action, label, data = "") =>
  `<button class="btn btn--secondary" type="button" data-action="${action}"${data}>${label}</button>`;
const primary = (action, label, data = "") =>
  `<button class="btn btn--primary" type="button" data-action="${action}"${data}>${label}</button>`;

const renderActions = (kind, { task, block, preview, stat, errorLine }, { console: inConsole = false } = {}) => {
  const contextLine = errorLine;
  const bar = document.getElementById(inConsole ? "task-console-actions" : "task-actions");
  if (!bar) return;
  const check = primary("check-task", "Проверить");

  if (kind === "running" || kind === "pending") {
    bar.innerHTML = `<button class="btn btn--primary" type="button" disabled aria-busy="true"><span class="spin" aria-hidden="true"></span>Запускаю…</button>`;
    return;
  }
  if (kind === "wrong") {
    bar.innerHTML = `${primary("close-task-console", "К коду →")}${secondary("check-task", "Проверить")}`;
    return;
  }
  if (kind === "error") {
    const line = Number(contextLine);
    const label = Number.isFinite(line) && line > 0 ? `К строке ${line} →` : "К коду →";
    const data = Number.isFinite(line) && line > 0 ? ` data-line="${line}"` : "";
    bar.innerHTML = `${primary("focus-task-code", label, data)}${secondary("check-task", "Проверить")}`;
    return;
  }
  if (kind === "stale") {
    bar.innerHTML = check;
    return;
  }
  if (kind === "correct" || (kind === "correct-block" && block && stat)) {
    const next = nextTaskTarget(task, block);
    if (kind === "correct") {
      const nextButton = next
        ? primary(
            "next-task",
            "Дальше →",
            ` data-task="${next.taskId}"${next.lecture !== null ? ` data-lecture="${next.lecture}"` : ""}`
          )
        : taskViewState && taskViewState.returnLecture !== null && taskViewState.returnLecture !== undefined
          ? primary("open-lecture", "К лекции →", ` data-lecture="${taskViewState.returnLecture}"`)
          : primary("open-practice", "К практике →");
      bar.innerHTML = `${nextButton}${secondary("check-task", "Проверить")}`;
      return;
    }
    const focus = stat.complete && stat.optionalRemaining > 0 ? ' data-focus="optional"' : "";
    const nextButton = next
      ? primary(
          "next-task",
          "Дальше →",
          ` data-task="${next.taskId}" data-block="${next.blockId}"`
        )
      : primary("open-practice-block", "К практике →", ` data-block="${block.id}"${focus}`);
    bar.innerHTML = `${secondary("check-task", "Проверить")}${nextButton}`;
    return;
  }
  bar.innerHTML = check;
};

/* ---------- Результат проверки ---------- */

const resultBox = () => document.getElementById("task-result");

const scrollResultIntoView = () => {
  const box = document.getElementById("task-console") || resultBox();
  if (!box || typeof box.scrollIntoView !== "function") return;
  /* После проверки пользователь должен увидеть строку статуса и панель. */
  window.requestAnimationFrame(() => {
    box.scrollIntoView({ block: "start" });
  });
};

const focusResult = () => {
  const box = resultBox();
  if (!box) return;
  try {
    box.focus({ preventScroll: true });
  } catch (error) {
    box.focus();
  }
};

const compileErrHtml = (message) => {
  const { text, line, original } = humanizeCompileError(message);
  const title = line ? `Ошибка компиляции · строка ${line}` : "Ошибка компиляции";
  return `
  <div class="err">
    <p class="err__title">${escapeHtml(title)}</p>
    <p class="err__text">${escapeHtml(text)}</p>
    <details class="err__more">
      <summary>Показать оригинал javac</summary>
      <pre class="err__pre">${escapeHtml(original.slice(0, 1200))}</pre>
    </details>
    <p class="err__text">Проверь точку с запятой, парность скобок и имя класса <code>Main</code>.</p>
  </div>`;
};

const errHtml = (title, message, hint) => `
  <div class="err">
    <p class="err__title">${escapeHtml(title)}</p>
    <pre class="err__pre">${escapeHtml(String(message || "").slice(0, 1200))}</pre>
    ${hint ? `<p class="err__text">Проверь точку с запятой, парность скобок и имя класса <code>Main</code>.</p>` : ""}
  </div>`;

const networkErrHtml = (message) => `
  <div class="err">
    <p class="err__title">Не удалось запустить</p>
    <p class="err__text">${escapeHtml(message)}</p>
    <p class="err__text">Можно запустить локально: скопируй код в <code>Main.java</code> и выполни <code>javac Main.java &amp;&amp; java Main</code>.</p>
  </div>`;

const codeout = (text) => `<pre class="codeout">${escapeHtml(text)}</pre>`;

const OUTPUT_PREVIEW_LINES = 8;
const OUTPUT_PREVIEW_CHARS = 900;
const OUTPUT_FULL_CHARS = 4000;
let taskOutputRaw = "";

/* П0: вывод — доказательство, а не полотно. Превью + details на полный. */
const outputBlock = (value) => {
  const raw = String(value ?? "").replace(/\r\n/g, "\n");
  const lines = raw.split("\n");
  const totalLines = lines.length;
  if (raw.length <= OUTPUT_PREVIEW_CHARS && totalLines <= OUTPUT_PREVIEW_LINES) {
    return codeout(raw);
  }
  const preview = lines.slice(0, OUTPUT_PREVIEW_LINES).join("\n").slice(0, OUTPUT_PREVIEW_CHARS);
  taskOutputRaw = raw.slice(0, 65536);
  const lineNote =
    totalLines > OUTPUT_PREVIEW_LINES
      ? `Показаны первые ${OUTPUT_PREVIEW_LINES} из ${totalLines} строк.`
      : "Строка длинная — показано начало.";
  return `${codeout(preview)}
    <p class="outnote">${lineNote}</p>
    <button class="outmore" type="button" data-action="open-task-output">Показать всё${totalLines > OUTPUT_PREVIEW_LINES ? ` · ${totalLines} строк` : ""}</button>`;
};

const missingCodeHtml = (missingCode) =>
  missingCode.length
    ? `<p class="ftext">В коде не хватает: ${missingCode
        .map((part) => `<code>${escapeHtml(part)}</code>`)
        .join(", ")}</p>`
    : "";

const feedbackBad = (status, missingCode) => `
  <div class="feedback feedback--bad">
    <p class="feedback__status">${escapeHtml(status)}</p>
    ${missingCodeHtml(missingCode)}
  </div>`;

const ptext = (value, empty = false) =>
  `<span class="ptext${empty ? " ptext--empty" : ""}">${escapeHtml(empty ? emptyMarker : value)}</span>`;

const prow = (kind, num, tag, mark, text, empty) => `
  <div class="prow prow--${kind}">
    <span class="pnum">${num}</span>
    <span class="ptag">${tag}</span>
    <span class="pmark" aria-hidden="true">${mark}</span>
    ${ptext(text, empty)}
  </div>`;

const pairHtml = (line) =>
  `<div class="pair">${prow("exp", line.num, "ожидалось", "✓", line.exp)}${prow(
    "got",
    line.num,
    "получено",
    "✕",
    line.got,
    Boolean(line.empty)
  )}</div>`;

const diffRows = (diff, expanded) => {
  if (!expanded) {
    return diff.lines
      .map((line) => {
        if (line.type === "pair") return pairHtml(line);
        if (line.type === "miss") return prow("miss", line.num, "не хватает", "—", line.text);
        if (line.type === "extra") return prow("extra", line.num, "лишняя", "—", line.text);
        return "";
      })
      .join("");
  }

  const rows = diff.lines
    .map((line) => {
      if (line.type === "ok") {
        return `<div class="sline sline--ok"><span class="snum">${line.num}</span><span class="stext">${escapeHtml(line.text)}</span></div>`;
      }
      if (line.type === "pair") {
        return `<div class="sline sline--bad"><span class="snum">${line.num}</span><span class="stext">${escapeHtml(
          line.exp
        )}<span class="stag">ожидалось</span></span></div><div class="sline sline--bad"><span class="snum"></span><span class="stext">${escapeHtml(
          line.empty ? emptyMarker : line.got
        )}<span class="stag">получено</span></span></div>`;
      }
      if (line.type === "miss") {
        return `<div class="sline sline--miss"><span class="snum">${line.num}</span><span class="stext">${escapeHtml(
          line.text
        )}<span class="stag">не хватает</span></span></div>`;
      }
      return `<div class="sline sline--extra"><span class="snum">${line.num}</span><span class="stext">${escapeHtml(
        line.text
      )}<span class="stag">лишняя</span></span></div>`;
    })
    .join("");
  return `<div class="slist">${rows}</div>`;
};

const diffHtml = (diff, expanded) => {
  const button = shouldShowAllButton(diff)
    ? `<button class="dshow" type="button" data-action="toggle-diff" aria-expanded="${expanded ? "true" : "false"}">${
        expanded ? "Свернуть" : `Показать все ${diff.total} строк`
      }</button>`
    : "";
  return `<div class="ds">
    <p class="ds__sum">${summaryHtml(diff)}</p>
    ${diffRows(diff, expanded)}
    ${button}
  </div>`;
};

const containsAllHtml = (task, output, missingCode, outputOk) => `
  <div class="feedback feedback--bad">
    <p class="feedback__status">${outputOk ? "Почти получилось" : "Вывод не совпал"}</p>
    ${missingCodeHtml(missingCode)}
    <p class="flabel">Ожидалось</p>
    <p class="ftext">${escapeHtml(describeCheck(task.check))}</p>
    <p class="flabel">Получено</p>
    ${outputBlock(output)}
  </div>`;

const consoleExitLabel = (model) => {
  const actions = model && model.actions;
  if (actions && actions.block) return "К задачам";
  if (taskViewState && taskViewState.returnLecture !== null && taskViewState.returnLecture !== undefined) {
    return "К лекции";
  }
  return "К практике";
};

const consoleExitHidden = (model) => {
  if (!model || (model.kind !== "correct" && model.kind !== "correct-block")) return false;
  return !nextTaskTarget(model.actions && model.actions.task, model.actions && model.actions.block);
};

const syncTaskConsole = (model = lastCheck) => {
  const consoleEl = document.getElementById("task-console");
  const box = resultBox();
  if (!consoleEl || !box) return;
  consoleEl.hidden = false;
  consoleEl.classList.remove("is-collapsed");
  const title = consoleEl.querySelector("#task-console-title");
  const sub = consoleEl.querySelector("#task-console-sub");
  const icon = consoleEl.querySelector(".task-console__icon");
  const chev = consoleEl.querySelector(".task-console__chev");
  const exit = document.getElementById("task-console-exit");
  const exitLabel = document.getElementById("task-console-exit-label");
  const label = document.getElementById("task-console-label");
  const status = (model && model.status) || null;
  const labelText = status ? status.label : "Результат";
  const noteText = status ? status.note : "Проверка";
  const tone = status ? status.tone : "";
  if (title) title.textContent = labelText;
  if (sub) sub.textContent = noteText;
  if (icon) {
    icon.className = `task-console__icon${tone ? ` ${tone}` : ""}`;
    icon.textContent = tone === "ok" ? "✓" : tone === "bad" ? "✕" : "…";
  }
  if (exit) exit.hidden = consoleExitHidden(model);
  if (exitLabel) exitLabel.textContent = consoleExitLabel(model);
  if (label) label.textContent = (model && model.panelLabel) || "Результат";
  if (chev) {
    chev.setAttribute("aria-expanded", "true");
    chev.setAttribute("aria-label", "Свернуть результат");
  }
};

let outputTrigger = null;

const closeTaskOutput = ({ restoreFocus = true } = {}) => {
  const overlay = document.getElementById("task-output");
  if (!overlay || overlay.hidden) return false;
  overlay.hidden = true;
  document.body.classList.remove("output-open");
  document.removeEventListener("keydown", handleOutputKey);
  if (restoreFocus && outputTrigger && typeof outputTrigger.focus === "function") {
    outputTrigger.focus({ preventScroll: true });
  }
  return true;
};

const handleOutputKey = (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    closeTaskOutput();
  }
};

export const openTaskOutput = () => {
  const overlay = document.getElementById("task-output");
  const body = document.getElementById("task-output-body");
  const meta = document.getElementById("task-output-meta");
  if (!overlay || !body || !taskOutputRaw) return false;
  const lines = taskOutputRaw.replace(/\r\n/g, "\n").split("\n");
  const shown = lines.slice(0, 1000);
  body.innerHTML = shown
    .map((line, index) => `<div class="task-output__line"><span>${index + 1}</span><code>${escapeHtml(line)}</code></div>`)
    .join("");
  if (meta) {
    meta.textContent = lines.length > 1000
      ? `Показаны первые 1000 из ${lines.length} строк`
      : `${lines.length} ${lines.length === 1 ? "строка" : "строк"}`;
  }
  outputTrigger = document.activeElement;
  overlay.hidden = false;
  document.body.classList.add("output-open");
  document.addEventListener("keydown", handleOutputKey);
  const close = overlay.querySelector(".task-output__close");
  if (close) close.focus();
  return true;
};

export const copyTaskOutput = async () => {
  try {
    await navigator.clipboard.writeText(taskOutputRaw);
    toast("Вывод скопирован");
  } catch (error) {
    toast("Не удалось скопировать");
  }
};

export const closeTaskOutputView = (options = {}) => closeTaskOutput(options);

const renderCheckResult = (model, { focus = true, scroll = true } = {}) => {
  const box = resultBox();
  if (!box) return;
  box.innerHTML = model.html;
  resultStale = false;
  const view = document.querySelector(".task-view");
  const consoleEl = document.getElementById("task-console");
  if (consoleEl) consoleEl.classList.remove("is-stale");
  if (view) {
    view.classList.toggle("has-wrong", model.kind === "wrong");
    view.classList.toggle("has-result", model.kind !== "pending");
    view.classList.add("has-console");
  }
  if (model.kind === "wrong" && model.actions && model.actions.task && model.actions.task.solution) {
    const solution = document.createElement("button");
    solution.type = "button";
    solution.className = "outlink";
    solution.dataset.action = "show-solution";
    solution.textContent = "Показать решение";
    box.appendChild(solution);
  }
  if (model.actions) renderActions(model.kind, model.actions, { console: true });
  lastCheck = model;
  syncTaskConsole(model);
  if (scroll) scrollResultIntoView();
  if (focus) focusResult();
};

let resultStale = false;

export const focusTaskCode = (line = null) => {
  const consoleEl = document.getElementById("task-console");
  const view = document.querySelector(".task-view");
  if (consoleEl) consoleEl.hidden = true;
  if (view) view.classList.remove("has-console", "has-wrong");
  resultStale = false;
  const editor = activeEditor;
  if (!editor) return false;
  const number = Number(line);
  if (Number.isFinite(number) && number > 0) editor.focusLine(number);
  else editor.focus();
  return true;
};

export const closeTaskConsole = () => {
  const consoleEl = document.getElementById("task-console");
  const view = document.querySelector(".task-view");
  if (!consoleEl || consoleEl.hidden) return false;
  consoleEl.hidden = true;
  consoleEl.classList.remove("is-stale", "is-collapsed");
  if (view) view.classList.remove("has-console", "has-wrong");
  resultStale = false;
  const editor = document.querySelector(".code-editor");
  if (editor && typeof editor.focus === "function") editor.focus();
  return true;
};

export const markTaskResultStale = () => {
  const consoleEl = document.getElementById("task-console");
  const box = resultBox();
  if (!consoleEl || consoleEl.hidden || !box || !box.innerHTML.trim() || resultStale) return false;
  resultStale = true;
  consoleEl.classList.add("is-stale", "is-collapsed");
  const title = consoleEl.querySelector("#task-console-title");
  const sub = consoleEl.querySelector("#task-console-sub");
  const icon = consoleEl.querySelector(".task-console__icon");
  const chev = consoleEl.querySelector(".task-console__chev");
  if (title) title.textContent = "Код изменён";
  if (sub) sub.textContent = "Проверь снова";
  if (icon) {
    icon.className = "task-console__icon is-pending";
    icon.textContent = "…";
  }
  if (chev) {
    chev.setAttribute("aria-expanded", "false");
    chev.setAttribute("aria-label", "Развернуть результат");
  }
  renderActions("stale", boundContext, { console: true });
  return true;
};

export const clearTaskResult = () => {
  const box = resultBox();
  if (box) box.innerHTML = "";
  const view = document.querySelector(".task-view");
  if (view) view.classList.remove("has-wrong", "has-result", "has-console");
  resultStale = false;
  lastCheck = null;
  if (boundContext) renderActions("default", boundContext);
};

export const toggleTaskConsole = () => {
  const consoleEl = document.getElementById("task-console");
  const chev = consoleEl && consoleEl.querySelector(".task-console__chev");
  if (!consoleEl || !chev || consoleEl.hidden) return false;
  const collapsed = consoleEl.classList.toggle("is-collapsed");
  chev.setAttribute("aria-expanded", String(!collapsed));
  chev.setAttribute("aria-label", collapsed ? "Развернуть результат" : "Свернуть результат");
  if (!collapsed) {
    const body = document.getElementById("task-console-body");
    if (body && body.scrollIntoView) body.scrollIntoView({ block: "nearest" });
  }
  return true;
};

export const toggleTaskDiff = () => {
  if (!lastCheck || !lastCheck.diff) return;
  lastCheck.expanded = !lastCheck.expanded;
  lastCheck.html = diffHtml(lastCheck.diff, lastCheck.expanded);
  renderCheckResult(lastCheck, { focus: true });
};

/* ---------- Действия над кодом ---------- */

export const applyTaskStarter = (state, { focus = true } = {}) => {
  const editor = activeEditor;
  const task = taskById(state.practiceId);
  if (!editor || !task) return false;
  const preview = Boolean(state.previewBlock && blockForTask(task.id)?.id === state.previewBlock);
  /* Сброс кода — явный выход из режима показанного решения. */
  if (state.assistTaskId === task.id && state.solutionShown) {
    state.solutionShown = false;
    removeAssistNote();
  }
  editor.setValue(task.starter, { persist: !preview, focus, caret: 0 });
  clearTaskResult();
  return true;
};

export const showTaskSolution = (state) => {
  const editor = activeEditor;
  const task = taskById(state.practiceId);
  if (!editor || !task || !task.solution) return false;
  const preview = Boolean(state.previewBlock && blockForTask(task.id)?.id === state.previewBlock);
  /* Черновик пользователя уходит в storage до показа решения; само решение
     живёт только в модели редактора (§7.2). */
  flushTaskDraft();
  editor.setSolution(task.solution);
  state.assistTaskId = task.id;
  state.solutionShown = true;
  clearTaskResult();
  if (shouldShowTaskAssistNote({ record: loadPractice()[task.id], solutionShown: true, preview })) {
    mountAssistNote();
  }
  return true;
};

/* «Скрыть и попробовать»: возвращает черновик/starter, снимает блокировку
   сохранения и убирает пояснение; фокус — в редактор (AC-43). */
export const hideTaskSolution = (state) => {
  const editor = activeEditor;
  if (!editor) return false;
  if (state.assistTaskId !== state.practiceId) return false;
  state.solutionShown = false;
  editor.clearSolution();
  removeAssistNote();
  clearTaskResult();
  editor.focus();
  return true;
};

export const toggleTaskWrap = () => {
  if (activeEditor) activeEditor.toggleWrap();
};

export const toggleTaskCondition = () => {
  if (activeEditor) activeEditor.toggleCondition();
};

/* ---------- Проверка ---------- */

const updateSolvedChip = () => {
  const chips = document.querySelector(".task-head__chips");
  if (!chips || chips.querySelector(".task-chip--done")) return;
  const chip = document.createElement("span");
  chip.className = "task-chip task-chip--done";
  chip.textContent = "решено";
  chips.appendChild(chip);
};

const updateBlockPanel = (block) => {
  const panel = document.querySelector(".block-panel");
  if (!panel) return;
  const stat = blockState(block.id);
  const value = panel.querySelector(".block-panel__value");
  const segments = panel.querySelectorAll(".block-panel__seg i");
  const note = panel.querySelector(".block-panel__note");
  if (value) value.textContent = `${stat.requiredSolved} / ${stat.requiredTotal}`;
  segments.forEach((segment, index) => {
    segment.classList.toggle("is-done", index < stat.requiredSolved);
  });
  if (note) {
    const task = boundContext ? boundContext.task : null;
    const feedback = blockFeedback(block, task || {}, stat);
    note.textContent = blockPanelNote(feedback.text);
  }
};

const isCurrentCheck = (sequence, taskId) => {
  if (sequence !== checkSequence) return false;
  return Boolean(activeEditor && activeEditor.taskId === taskId && resultBox());
};

/* Результат проверки сообщаем двумя каналами: toast — видимая плашка,
   announce — aria-live (#status) для скринридера (AC-34…38, 44, 47). */
export const showTaskToast = (message, announce) => {
  if (typeof announce === "function") announce(message);
  toast(message);
};

export const runTaskCheck = async ({ app, state, announce }) => {
  const task = taskById(state.practiceId);
  const editor = activeEditor;
  if (!task || !editor || running) return;
  if (!resultBox()) return;

  const block = blockForTask(task.id);
  const preview = Boolean(block && state.previewBlock === block.id);
  if (block && !preview && !blockState(block.id).unlocked) {
    announce("Практика ещё закрыта");
    renderCheckResult(
      {
        kind: "default",
        status: { label: "Практика закрыта", note: "Сначала экзамен", tone: "bad" },
        panelLabel: "Результат",
        html: errHtml(
          "Практика закрыта",
          "Сначала сдай экзамен лекции 4 на 75 % — тогда блок откроется.",
          false
        ),
        actions: { task, block, preview, stat: block ? blockState(block.id) : null },
      },
      { focus: true }
    );
    return;
  }

  running = true;
  const sequence = (checkSequence += 1);

  editor.exitCodeMode();
  editor.setErrorLine(null);
  editor.flush();
  const code = editor.getValue();
  /* Показанное решение не становится черновиком даже при «Проверить» (AC-46). */
  const solutionPreview = editor.isSolutionPreview();
  if (!preview && !solutionPreview) saveTaskCode(task.id, code);

  const registerRepeatFailure = () => {
    if (preview) return;
    const plan = practiceRepeatFailurePlan({
      record: loadPractice()[task.id] || {},
      hasBlock: Boolean(block),
      preview,
    });
    if (!plan) return;
    markTaskRepeatFailed(task.id);
    showTaskToast(plan.toast, announce);
  };

  editor.setBusy(true);
  renderCheckResult(
    {
      kind: "pending",
      status: { label: "Проверяю…", note: "Компилирую и запускаю", tone: "pending" },
      panelLabel: "Проверка",
      html: `<div class="pending" role="status" aria-busy="true"><span class="spin" aria-hidden="true"></span>Компилирую и запускаю…</div>`,
      actions: { task, block, preview, stat: block ? blockState(block.id) : null },
    },
    { focus: false }
  );
  try {
    const result = await runJava(code);
    if (!isCurrentCheck(sequence, task.id)) return;

    if (!result.ok) {
      hapticError();
      registerRepeatFailure();
      if (result.kind === "compile") {
        const compileInfo = humanizeCompileError(result.message);
        editor.setErrorLine(compileInfo.line);
      }
      const title =
        result.kind === "compile"
          ? "Ошибка компиляции"
          : result.kind === "runtime"
            ? "Ошибка выполнения"
            : "Не удалось запустить";
      renderCheckResult(
        {
          kind: "error",
          status: {
            label: title,
            note: result.kind === "compile" ? "Проверь строку" : "Проверь код",
            tone: "bad",
          },
          panelLabel: "Ошибка",
          html: result.kind === "compile" ? compileErrHtml(result.message) : errHtml(title, result.message, true),
          actions: {
            task,
            block,
            preview,
            stat: block ? blockState(block.id) : null,
            errorLine: result.kind === "compile" ? humanizeCompileError(result.message).line : null,
          },
        },
        { focus: true }
      );
      return;
    }

    const missingCode = (task.check.codeIncludes || []).filter((part) => !code.includes(part));
    const outputOk = checkOutput(result.output, task.check);

    if (outputOk && missingCode.length === 0) {
      const now = Date.now();
      const assistFlags = taskAssistFlags(state, task.id);
      const plan = practiceSuccessPlan({
        record: preview ? {} : loadPractice()[task.id] || {},
        hasBlock: Boolean(block),
        preview,
        hintsShown: assistFlags.hintsShown,
        solutionShown: assistFlags.solutionShown,
        now,
      });

      let saveFailed = false;
      if (plan.write) {
        const saved = markTaskSolved(task.id, { now, counted: plan.counted });
        if (saved) {
          recordActivity(1);
          updateSolvedChip();
          if (block) updateBlockPanel(block);
        } else {
          saveFailed = true;
        }
      }
      showTaskToast(saveFailed ? "Не сохранено — попробуй ещё" : plan.toast, announce);
      hapticSuccess();
      const statusMark =
        plan.statusText === "Верно" ? '<span aria-hidden="true">✓</span> ' : "";
      renderCheckResult(
        {
          kind: block ? "correct-block" : "correct",
          status: {
            label: plan.statusText,
            note: saveFailed
              ? "Не сохранено — проверь хранилище"
              : plan.statusText === "Верно"
                ? "Решено"
                : "Проверь статус",
            tone: "ok",
          },
          panelLabel: "Вывод программы",
          html: `<div class="feedback feedback--ok">
            <p class="feedback__status">${statusMark}${escapeHtml(plan.statusText)}</p>
            ${outputBlock(result.output)}
            ${plan.mainText ? `<p class="ftext">${escapeHtml(plan.mainText)}</p>` : ""}
          </div>`,
          actions: { task, block, preview, stat: block ? blockState(block.id) : null },
        },
        { focus: true }
      );
      return;
    }

    if (task.check.type === "containsAll") {
      registerRepeatFailure();
      renderCheckResult(
        {
          kind: "wrong",
          status: {
            label: outputOk ? "Почти получилось" : "Вывод не совпал",
            note: "Проверь вывод",
            tone: "bad",
          },
          panelLabel: "Расхождение",
          html: containsAllHtml(task, result.output, missingCode, outputOk),
          actions: { task, block, preview, stat: block ? blockState(block.id) : null },
        },
        { focus: true }
      );
      return;
    }

    const diff = diffOutput(String(task.check.value ?? ""), result.output);
    if (diff.changed + diff.missing + diff.extra === 0) {
      registerRepeatFailure();
      const status = missingCode.length ? "Почти получилось" : "Вывод не совпал";
      renderCheckResult(
        {
          kind: "wrong",
          status: { label: status, note: "Проверь вывод", tone: "bad" },
          panelLabel: "Расхождение",
          html: feedbackBad(status, missingCode),
          actions: { task, block, preview, stat: block ? blockState(block.id) : null },
        },
        { focus: true }
      );
      return;
    }

    const model = {
      kind: "wrong",
      diff,
      expanded: false,
      status: { label: "Не совпало", note: "Проверь вывод", tone: "bad" },
      panelLabel: "Расхождение",
      actions: { task, block, preview, stat: block ? blockState(block.id) : null },
    };
    model.html = diffHtml(diff, false);
    registerRepeatFailure();
    renderCheckResult(model, { focus: true });
  } catch (error) {
    if (!isCurrentCheck(sequence, task.id)) return;
    const message =
      error instanceof RunnerError ? error.message : "Что-то пошло не так. Попробуй ещё раз.";
    renderCheckResult(
      {
        kind: "error",
        status: { label: "Не удалось запустить", note: "Попробуй ещё", tone: "bad" },
        panelLabel: "Ошибка",
        html: networkErrHtml(message),
        actions: { task, block, preview, stat: block ? blockState(block.id) : null, errorLine: null },
      },
      { focus: true }
    );
  } finally {
    running = false;
    if (activeEditor) activeEditor.setBusy(false);
  }
};

/* Экспорт для событий: изменён ли код относительно заготовки/идёт проверка. */
export const isTaskCodeModified = () => markTaskCodeModified();
export const isTaskRunning = () => running;

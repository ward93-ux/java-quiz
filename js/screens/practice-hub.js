/* Хаб практики: чистая разметка списков + фокус/позиция после пересборки.
   Числа и состояния считает practice-state.js; здесь только HTML и DOM-фокус. */

import { ALL_PRACTICE_TASKS, blockById } from "../practice-blocks.js?v=0.309";
import {
  clampPracticeScroll,
  practiceBlockInfo,
  practiceContextLecture,
  practiceContinue,
  practiceEmptyKind,
  practiceFilterModel,
  practiceLectureTitle,
  practiceLectureUi,
  practiceReview,
  practiceRowState,
  practiceSections,
  practiceStatusLine,
  practiceSummary,
  practiceTaskLecture,
  practiceReturnTarget,
} from "../practice-state.js?v=0.309";
import { escapeHtml, plural, pluralTaskAcc } from "../util.js?v=0.309";
import { blockIcon } from "../icons.js?v=0.309";

const taskDifficulty = (task) => Math.min(3, Math.max(1, Number(task.difficulty) || 1));

const difficultyHtml = (task) => {
  const level = taskDifficulty(task);
  const names = { 1: "просто", 2: "средне", 3: "сложно" };
  const dots = Array.from({ length: 3 }, (_, index) =>
    `<span class="difficulty__dot${index < level ? " is-on" : ""}"></span>`
  ).join("");
  return `<span class="difficulty" aria-label="Сложность: ${names[level]}">${dots}<span class="difficulty__label">${names[level]}</span></span>`;
};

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
  tasks = ALL_PRACTICE_TASKS,
  lectures = null,
} = {}) => {
  const context = practiceContextLecture(state.practiceLecture, tasks);
  const sections = practiceSections({ practice, context, tasks, ...(lectures ? { lectures } : {}) });
  const lectureTasks = sections.flatMap((section) => section.tasks);
  const summary = practiceSummary({
    tasks: context === null ? tasks : lectureTasks,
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

  const headTitle = context === null ? "Практика" : practiceLectureTitle(context, lectures || undefined);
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


export {
  practiceFocusInfo,
  findPracticeFocus,
  focusPracticeElement,
  taskDifficulty,
  difficultyHtml,
};

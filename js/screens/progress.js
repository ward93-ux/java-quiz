/* Экран «Мой прогресс»: сводка → активность → шаги → темы → «Ещё».
   Разметка — по ТЗ v1.0 (волна 2c); раскрытие групп живёт только в сессии. */

import { TOPICS } from "../data.js?v=0.275";
import { escapeHtml, plural } from "../util.js?v=0.275";
import {
  dueEntries,
  loadDaily,
  loadPlan,
  loadPractice,
  loadProgress,
  loadQuizDaily,
  loadSeries,
  loadSrs,
  mskDayKey,
} from "../storage.js?v=0.275";
import { GOAL_PERCENT } from "../lecture-state.js?v=0.275";
import { buildProgressModel } from "../progress-model.js?v=0.275";
import { currentXp } from "../xp.js?v=0.275";
import { brandlineHtml } from "../h2.js?v=0.275";

/* Раскрытые группы — состояние сессии, без storage (A10). */
const expandedLessons = new Set();

const syncLessonGroup = (lessonId) => {
  const panel = document.getElementById(`prg-topics-${lessonId}`);
  const button = document.querySelector(`.prg-group[data-lesson="${lessonId}"]`);
  const open = expandedLessons.has(lessonId);

  if (panel) panel.hidden = !open;
  if (button) {
    button.setAttribute("aria-expanded", String(open));
    button.classList.toggle("is-open", open);
  }
};

export const toggleLessonGroup = (lessonId) => {
  if (!Number.isFinite(lessonId)) return;
  if (expandedLessons.has(lessonId)) expandedLessons.delete(lessonId);
  else expandedLessons.add(lessonId);
  syncLessonGroup(lessonId);
};

export const resetLessonGroups = () => {
  expandedLessons.clear();
};

/* ---------- разметка ---------- */

const statsHtml = (summary) => `
  <div class="progress-stats">
    <div class="stat"><span class="stat__value">${summary.accuracy}</span><span class="stat__label">точность</span><span class="stat__delta">${escapeHtml(
      summary.accuracyLine
    )}</span></div>
    <div class="stat"><span class="stat__value">${summary.attempts}</span><span class="stat__label">${summary.attemptsLabel}</span></div>
    <div class="stat"><span class="stat__value">${summary.tasks.solved} / ${summary.tasks.total}</span><span class="stat__label">задач решено</span></div>
    <div class="stat"><span class="stat__value">${summary.due}</span><span class="stat__label">на повторение</span></div>
  </div>`;

const activityHtml = (activity) => `
  <div class="prg-activity" role="img" aria-label="${escapeHtml(activity.aria)}">
    ${activity.days
      .map(
        (day) =>
          `<span class="prg-activity__bar${day.isOn ? " is-on" : ""}"${
            day.isOn ? ` style="--h:${day.height}px"` : ""
          } aria-hidden="true"></span>`
      )
      .join("")}
  </div>
  <div class="prg-activity__labels"><span>${escapeHtml(activity.days[0].label)}</span><span>сегодня: ${activity.today}</span></div>
  <p class="prg-activity__meta">дней с ответами: ${activity.daysWithAnswers} · за неделю: ${activity.week}</p>`;

/* Серия плана (#47 §4.4): 14 ячеек МСК, legend и «Сегодня: …». */
const seriesHtml = (series) => `
  <div class="sec-head"><h2>Серия · МСК</h2><span class="sec-head__count">${escapeHtml(series.range)}</span></div>
  <div class="prg-series">
    <div class="prg-series__grid" role="img" aria-label="${escapeHtml(series.aria)}">
      ${series.cells
        .map(
          (cell) =>
            `<span class="prg-series__cell is-${cell.status}${cell.isToday ? " is-today" : ""}" aria-hidden="true">${escapeHtml(
              cell.mark
            )}</span>`
        )
        .join("")}
    </div>
    <div class="prg-series__labels"><span>${escapeHtml(series.currentText)}</span><span>${escapeHtml(
      series.todayText
    )}</span></div>
    <div class="prg-series__legend">
      ${series.legend
        .map(
          (item) =>
            `<span class="prg-series__key"><span class="prg-series__cell is-${item.key}" aria-hidden="true">${escapeHtml(
              item.mark
            )}</span>${escapeHtml(item.label)}</span>`
        )
        .join("")}
    </div>
  </div>`;

const emptyHtml = () => `
  <div class="prg-empty">
    <b class="prg-empty__title">Пока нет отметок</b>
    <p class="prg-empty__text">Здесь появятся дни занятий</p>
    <button class="btn btn--primary" data-action="start" data-topic="${TOPICS[0].id}">Начать первую тему</button>
  </div>`;

const stepsHtml = (model) => {
  const head = `<div class="sec-head"><h2>Следующие шаги</h2><span class="sec-head__count">${model.weakCount}</span></div>`;
  if (!model.steps.length) {
    return `${head}<p class="prg-done">Все темы на ${GOAL_PERCENT}% и выше — отличная работа.</p>`;
  }
  return `${head}
  <div class="rows prg-steps">
    ${model.steps
      .map(
        (step) => `<button class="prg-step" data-action="start" data-topic="${step.topicId}">
      <span class="prg-step__body">
        <span class="prg-step__title">${escapeHtml(step.title)}</span>
        <span class="prg-step__note">${escapeHtml(step.note)}</span>
      </span>
      <span class="prg-step__cta">${step.cta}</span>
    </button>`
      )
      .join("")}
  </div>`;
};

const topicHtml = (topic) => `
      <button class="progress-topic" data-action="start" data-topic="${topic.topicId}" data-level="${topic.level}">
        <span class="progress-topic__num">${topic.num}</span>
        <span class="progress-topic__body">
          <span class="progress-topic__title">${escapeHtml(topic.title)}</span>
          <span class="progress-topic__meta">${escapeHtml(topic.meta)}</span>
          <span class="progress-topic__bar"><span style="--w:${topic.percent}%"></span><i class="progress-topic__goal" aria-hidden="true"></i></span>
        </span>
        <span class="progress-topic__best">${topic.right}</span>
      </button>`;

const groupsHtml = (model) => {
  const total = TOPICS.length;
  const head = `<div class="sec-head"><h2>Темы по лекциям</h2><span class="sec-head__count">${total} ${plural(
    total,
    "тема",
    "темы",
    "тем"
  )}</span></div>`;

  return `${head}
  <div class="rows prg-groups">
    ${model.groups
      .map((group) => {
        const open = expandedLessons.has(group.lessonId);
        return `<button class="prg-group${open ? " is-open" : ""}" data-action="toggle-lesson" data-lesson="${
          group.lessonId
        }" aria-expanded="${open}" aria-controls="prg-topics-${group.lessonId}">
      <span class="prg-group__body">
        <span class="prg-group__title">Лекция ${group.lessonId + 1} · ${escapeHtml(group.title)}</span>
        <span class="prg-group__note">${escapeHtml(group.note)}</span>
      </span>
      <span class="prg-group__right">${group.right} <span class="prg-chev" aria-hidden="true">⌄</span></span>
    </button>
    <div class="prg-topics" id="prg-topics-${group.lessonId}"${open ? "" : " hidden"}>
      ${group.topics.map(topicHtml).join("")}
    </div>`;
      })
      .join("")}
  </div>`;
};

const moreHtml = (model, telegram) => `
  <div class="sec-head"><h2>Ещё</h2></div>
  <div class="rows prg-more">
    <button class="prg-row" data-action="exam">
      <span class="prg-row__body"><span class="prg-row__title">Экзамен</span>${
        model.more.examBest !== null ? `<span class="prg-row__note">лучший ${model.more.examBest}%</span>` : ""
      }</span>
      <span class="prg-row__right" aria-hidden="true">›</span>
    </button>
    <button class="prg-row" data-action="share">
      <span class="prg-row__body"><span class="prg-row__title">Поделиться прогрессом</span></span>
      <span class="prg-row__right" aria-hidden="true">›</span>
    </button>
    ${
      telegram
        ? `<button class="prg-row" data-action="cloud-probe">
      <span class="prg-row__body"><span class="prg-row__title">Проверить облако</span><span class="prg-row__note">покажет, отвечает ли API</span></span>
      <span class="prg-row__right" aria-hidden="true">›</span>
    </button>`
        : ""
    }
    ${
      telegram
        ? `<div class="prg-remind">
      <button class="btn remind-toggle" data-action="toggle-reminders" aria-pressed="false" disabled>Проверяю…</button>
      <p class="remind-note">Бот пришлёт сообщение, когда накопятся просроченные вопросы. Нужно нажать Start у бота <b>@java_ur_bot</b>.</p>
    </div>`
        : ""
    }
    <button class="prg-row prg-row--danger" data-action="reset-progress">
      <span class="prg-row__body">
        <span class="prg-row__title">Сбросить прогресс</span>
        <span class="prg-row__note">удаляет ответы, задачи и повторения</span>
      </span>
      <span class="prg-row__right" aria-hidden="true">›</span>
    </button>
  </div>`;

const cloudHtml = (banner) =>
  banner
    ? `<div class="offline-bar prg-cloud" role="status">
    <svg class="offline-bar__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="icons/sprite.svg#cloud-offline"></use></svg>
    <span class="offline-bar__body">
      <b class="offline-bar__title">${escapeHtml(banner.title)}</b>
      <span class="offline-bar__text">${escapeHtml(banner.text)}</span>
    </span>
  </div>`
    : "";

export const renderProgress = ({ app, telegram, lastCloudError, onRendered }) => {
  const progress = loadProgress();
  const srs = loadSrs();
  const practice = loadPractice();
  const daily = loadDaily();
  const quizDaily = loadQuizDaily();
  const plan = loadPlan();
  const series = loadSeries();
  const xp = currentXp();
  /* F04: due считается один раз здесь и уходит в модель числом. */
  const due = dueEntries().length;

  const model = buildProgressModel({
    progress,
    srs,
    practice,
    daily,
    quizDaily,
    due,
    now: Date.now(),
    plan,
    series,
    xp,
    today: mskDayKey(Date.now()),
    cloud: {
      telegram: Boolean(telegram),
      error: lastCloudError || "",
      online: navigator.onLine !== false,
    },
  });

  app.innerHTML = `
    <div class="progress-screen">
      ${brandlineHtml()}
      <div class="prg-head">
        <h1 class="prg-title" data-screen-focus tabindex="-1">Мой прогресс</h1>
        <span class="prg-head__meta">${escapeHtml(model.head.meta)}</span>
      </div>
      ${cloudHtml(model.banner)}
      ${statsHtml(model.summary)}
      <p class="prg-xp">${escapeHtml(model.xp.text)}</p>
      ${seriesHtml(model.series)}
      <div class="sec-head"><h2>Активность</h2><span class="sec-head__count">ответы</span></div>
      ${model.empty ? emptyHtml() : activityHtml(model.activity)}
      ${stepsHtml(model)}
      ${groupsHtml(model)}
      ${moreHtml(model, telegram)}
    </div>
  `;

  requestAnimationFrame(onRendered);
};

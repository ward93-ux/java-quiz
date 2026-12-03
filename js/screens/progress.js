/* Экран «Мой прогресс»: вынесен из app.js, чтобы не раздувать точку входа. */

import { LESSONS, TOPICS } from "../data.js?v=0.107";
import { topicIcon } from "../icons.js?v=0.107";
import { escapeHtml, plural } from "../util.js?v=0.107";
import {
  dueEntries,
  loadDaily,
  loadPractice,
  loadProgress,
  loadQuizDaily,
  loadSrs,
  dayKey,
} from "../storage.js?v=0.107";
import { PRACTICE_TASKS } from "../practice.js?v=0.107";

const topicSrsStats = (srs, topic) => {
  let scheduled = 0;
  let due = 0;
  let streakSum = 0;
  const now = Date.now();

  topic.questions.forEach((question, index) => {
    const record = srs[`${topic.id}:${index}`];
    if (!record) return;
    scheduled += 1;
    streakSum += record.streak || 0;
    if (typeof record.due === "number" && record.due <= now) due += 1;
  });

  return { scheduled, due, avgStreak: scheduled ? streakSum / scheduled : 0 };
};

export const renderProgress = ({ app, telegram, lastCloudError, onRendered }) => {
  const progress = loadProgress();
  const srs = loadSrs();
  const practice = loadPractice();

  const accuracy = progress.attempts ? Math.round((progress.correct / progress.attempts) * 100) : 0;
  const solvedTasks = PRACTICE_TASKS.filter((task) => practice[task.id]?.solved).length;
  const dueTotal = dueEntries().length;

  /* активность по дням */
  const daily = loadDaily();
  const activityDays = Array.from({ length: 14 }, (_, offset) => {
    const date = new Date();
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() - (13 - offset));
    return { date, count: daily[dayKey(date)] || 0 };
  });
  const activityMax = Math.max(1, ...activityDays.map((day) => day.count));
  const activityWeek = activityDays.slice(7).reduce((sum, day) => sum + day.count, 0);
  const activityTotal = activityDays.reduce((sum, day) => sum + day.count, 0);
  const todayCount = activityDays[activityDays.length - 1].count;
  const dayLabel = (date) => date.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });

  let streak = 0;
  for (let index = activityDays.length - 1; index >= 0; index -= 1) {
    if (!activityDays[index].count) break;
    streak += 1;
  }

  const quiz = loadQuizDaily();
  const weekSum = (days) =>
    days.reduce(
      (acc, day) => {
        const record = quiz[dayKey(day.date)];
        if (!record) return acc;
        return { n: acc.n + record.n, c: acc.c + record.c };
      },
      { n: 0, c: 0 }
    );

  const lastWeek = weekSum(activityDays.slice(7));
  const prevWeek = weekSum(activityDays.slice(0, 7));
  const weekAccuracy = lastWeek.n ? Math.round((lastWeek.c / lastWeek.n) * 100) : null;
  const weekDelta =
    weekAccuracy !== null && prevWeek.n
      ? weekAccuracy - Math.round((prevWeek.c / prevWeek.n) * 100)
      : null;
  const accuracyLine =
    weekAccuracy === null
      ? "за неделю: нет ответов"
      : `за неделю ${weekAccuracy}%${weekDelta === null ? "" : ` (${weekDelta >= 0 ? "+" : ""}${weekDelta})`}`;

  const lastActive = [...activityDays].reverse().find((day) => day.count > 0);
  const lastActiveAgo = lastActive ? 13 - activityDays.indexOf(lastActive) : null;
  const lastActiveLabel =
    lastActiveAgo === null
      ? ""
      : lastActiveAgo === 0
        ? "сегодня"
        : lastActiveAgo === 1
          ? "вчера"
          : `${lastActiveAgo} ${plural(lastActiveAgo, "день", "дня", "дней")} назад`;

  const activityHtml = activityTotal
    ? `<h2 class="section-title section-title--solo"><span>Активность</span></h2>
       <div class="activity" role="img" aria-label="Активность за 14 дней: ${activityTotal} ответов, сегодня ${todayCount}, серия ${streak}">
         <div class="activity__bars">
           ${activityDays
             .map(
               (day) => `<span class="activity__bar${day.count ? "" : " is-empty"}" title="${dayLabel(day.date)} · ${day.count} ${
                 plural(day.count, "ответ", "ответа", "ответов")
               }"><span style="--h:${Math.round((day.count / activityMax) * 100)}%"></span></span>`
             )
             .join("")}
         </div>
         <div class="activity__labels"><span>${dayLabel(activityDays[0].date)}</span><span>сегодня: ${todayCount}</span></div>
         <div class="activity__meta">серия: ${streak} ${plural(streak, "день", "дня", "дней")} · за неделю: ${activityWeek}</div>
       </div>`
    : `<h2 class="section-title section-title--solo"><span>Активность</span></h2>
       <p class="progress-done">Пока нет отметок — ответь на пару вопросов, и здесь появится график.</p>`;

  /* следующие шаги */
  const weakTopics = TOPICS.filter((topic) => {
    const record = progress.topics[topic.id];
    return !record || record.best < 80;
  });
  const startedWeak = weakTopics
    .filter((topic) => progress.topics[topic.id])
    .sort((a, b) => progress.topics[a.id].best - progress.topics[b.id].best);
  const notStarted = weakTopics.filter((topic) => !progress.topics[topic.id]);
  const steps = [...startedWeak, ...notStarted].slice(0, 3);

  const stepsHtml = steps.length
    ? `<h2 class="section-title"><span>Следующие шаги</span><span>${weakTopics.length}</span></h2>
       <div class="step-list">
         ${steps
           .map((topic) => {
             const record = progress.topics[topic.id];
             const best = record ? record.best : null;
             const gap = best === null ? null : Math.max(1, Math.ceil((topic.questions.length * (80 - best)) / 100));
             return `
           <button class="step" data-action="start" data-topic="${topic.id}">
             <span class="step__body">
               <span class="step__title">${topicIcon(topic.icon, 14)} ${escapeHtml(topic.title)}</span>
               <span class="step__note">${
                 best === null
                   ? "не начато · цель 80%"
                   : `${best}% · до цели ${gap} ${plural(gap, "вопрос", "вопроса", "вопросов")}`
               }</span>
             </span>
             <span class="step__cta">${best === null ? "начать" : "тренировать"} →</span>
           </button>`;
           })
           .join("")}
       </div>`
    : `<h2 class="section-title section-title--solo"><span>Следующие шаги</span></h2>
       <p class="progress-done">Все темы на 80% и выше — отличная работа.</p>`;

  /* список тем */
  const rows = LESSONS.map((lesson) => {
    const topics = TOPICS.filter((topic) => topic.lesson === lesson.id);
    if (!topics.length) return "";

    const items = topics
      .map((topic) => {
        const record = progress.topics[topic.id] || null;
        const best = record ? record.best : null;
        const attempts = record ? record.attempts : 0;
        const stats = topicSrsStats(srs, topic);
        const percent = best === null ? 0 : best;

        const repeatNote = stats.due
          ? `повторить: ${stats.due}`
          : stats.scheduled
            ? `в повторении: ${stats.scheduled}`
            : "без повторений";

        const meta = !attempts
          ? "нажми, чтобы начать"
          : [`${attempts} ${plural(attempts, "попытка", "попытки", "попыток")}`, repeatNote].join(" · ");

        return `
          <button class="progress-topic" data-action="start" data-topic="${topic.id}">
            <span class="progress-topic__head">
              <span class="progress-topic__title">${topicIcon(topic.icon, 14)} ${escapeHtml(topic.title)}</span>
              <span class="progress-topic__best${
                best === null
                  ? " progress-topic__best--empty"
                  : best < 50
                    ? " progress-topic__best--weak"
                    : best < 80
                      ? " progress-topic__best--half"
                      : ""
              }">${best === null ? "—" : `${best}%`}</span>
            </span>
            <span class="progress-topic__bar"><span style="--w:${percent}%"></span><i class="progress-topic__goal" aria-hidden="true"></i></span>
            <span class="progress-topic__meta">${meta}</span>
          </button>`;
      })
      .join("");

    return `
      <h2 class="section-title"><span>Лекция ${lesson.id + 1} · ${escapeHtml(lesson.title)}</span><span>${topics.length}</span></h2>
      <div class="progress-list">${items}</div>`;
  }).join("");

  const shareIcon = `<svg class="icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/></svg>`;

  app.innerHTML = `
    <div class="quiz-head">
      <span class="quiz-head__topic">Мой прогресс</span>
      <span class="quiz-head__count">${lastActiveLabel}</span>
    </div>

    <div class="progress-stats">
      <div class="stat"><div class="stat__value">${progress.attempts ? `${accuracy}%` : "—"}</div><div class="stat__label">точность</div><div class="stat__delta">${accuracyLine}</div></div>
      <div class="stat"><div class="stat__value">${progress.attempts}</div><div class="stat__label">ответов</div></div>
      <div class="stat"><div class="stat__value">${solvedTasks} / ${PRACTICE_TASKS.length}</div><div class="stat__label">задач решено</div></div>
      <div class="stat"><div class="stat__value">${dueTotal}</div><div class="stat__label">на повторение</div></div>
    </div>

    ${progress.attempts ? "" : '<p class="progress-hint">Точность появится после первой темы — начни с любой карточки ниже.</p>'}

    ${activityHtml}

    ${stepsHtml}

    ${rows}

    <h2 class="section-title section-title--solo"><span>Ещё</span></h2>
    <div class="more-actions">
      <button class="btn" data-action="exam">Экзамен${
        progress.topics.exam ? ` · лучший ${progress.topics.exam.best}%` : ""
      }</button>
      <button class="btn btn--share" data-action="share">${shareIcon} Поделиться прогрессом</button>
      ${
        telegram
          ? `<button class="btn remind-toggle" data-action="toggle-reminders" aria-pressed="false" disabled>Проверяю…</button>
             <p class="remind-note">Бот пришлёт сообщение, когда накопятся просроченные вопросы. Нужно нажать Start у бота <b>@java_ur_bot</b>.</p>`
          : ""
      }
      <button class="btn btn--reset" data-action="reset-progress">Сбросить прогресс</button>
      ${telegram && lastCloudError ? `<p class="cloud-error">Облако: ${lastCloudError}</p>` : ""}
    </div>
  `;

  requestAnimationFrame(onRendered);
};

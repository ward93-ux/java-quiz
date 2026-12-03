/* Главный экран: вынесен из app.js, чтобы не раздувать точку входа. */

import { LESSONS, TOPICS, ALL_QUESTIONS } from "../data.js?v=0.102";
import { topicIcon, checkIcon } from "../icons.js?v=0.102";
import { escapeHtml, plural } from "../util.js?v=0.102";
import { loadProgress, loadDraft, dueEntries } from "../storage.js?v=0.102";

const topicStats = (progress, topicId) => {
  const record = progress.topics[topicId];
  if (!record) return { best: null, attempts: 0 };
  return { best: record.best, attempts: record.attempts };
};

export const renderHome = ({ app, totalPill, activeLecture, examScope }) => {
  const progress = loadProgress();
  const visibleLessons =
    activeLecture === "all" ? LESSONS : LESSONS.filter((lesson) => lesson.id === activeLecture);
  const visibleTopics = TOPICS.filter((topic) =>
    visibleLessons.some((lesson) => lesson.id === topic.lesson)
  );

  const totalQuestions =
    activeLecture === "all"
      ? ALL_QUESTIONS.length
      : visibleTopics.reduce((sum, topic) => sum + topic.questions.length, 0);
  const doneTopics = visibleTopics.filter((topic) => progress.topics[topic.id]).length;
  const accuracy = progress.attempts
    ? Math.round((progress.correct / progress.attempts) * 100)
    : 0;

  totalPill.textContent = `${totalQuestions} ${plural(totalQuestions, "вопрос", "вопроса", "вопросов")}`;

  const allBest = topicStats(progress, "all").best;
  const examBest = topicStats(progress, "exam").best;
  const dueCount = dueEntries().length;
  const draft = loadDraft();
  const resumeFor = (topicId) => (draft && draft.topicId === topicId ? draft : null);

  const topicCard = (topic) => {
    const { best } = topicStats(progress, topic.id);
    const percent = best === null ? 0 : best;
    const resume = resumeFor(topic.id);
    const footLabel = resume
      ? `продолжить ${resume.index + 1}/${resume.queue.length}`
      : percent > 0
        ? "повторить"
        : "начать";
    const sourceBadge =
      topic.source === "черновик"
        ? '<span class="source-badge source-badge--draft">черновик</span>'
        : topic.source === "нужна сверка"
          ? '<span class="source-badge">сверка</span>'
          : "";

    return `
      <button class="topic-card${resume ? " topic-card--resume" : ""}${best === 100 ? " is-done" : ""}" data-action="${resume ? "resume" : "start"}" data-topic="${topic.id}">
        <span class="topic-card__head">
          <span class="topic-card__icon">${topicIcon(topic.icon)}</span>
          <span class="topic-card__title">${escapeHtml(topic.title)}${sourceBadge}</span>
          <span class="topic-card__percent">${best === null ? "—" : `${best}%`}</span>
        </span>
        <span class="topic-card__desc">${escapeHtml(topic.description)}</span>
        <span class="topic-card__foot">
          <span class="topic-card__meta">${topic.questions.length} ${plural(topic.questions.length, "вопрос", "вопроса", "вопросов")}</span>
          <span class="topic-card__action">${footLabel} →</span>
        </span>
        <span class="topic-card__bar"><span style="--w:${percent}%"></span></span>
      </button>`;
  };

  const tabs = `
    <div class="lecture-tabs" role="tablist" aria-label="Лекции">
      <button class="lecture-tab${activeLecture === "all" ? " is-active" : ""}" data-action="lecture" data-lecture="all" role="tab" aria-selected="${activeLecture === "all"}">Все лекции</button>
      ${LESSONS.map(
        (lesson) =>
          `<button class="lecture-tab${activeLecture === lesson.id ? " is-active" : ""}" data-action="lecture" data-lecture="${lesson.id}" role="tab" aria-selected="${activeLecture === lesson.id}">Лекция ${lesson.id + 1}</button>`
      ).join("")}
    </div>`;

  const sections = visibleLessons.map((lesson) => {
    const list = TOPICS.filter((topic) => topic.lesson === lesson.id);
    if (!list.length) return "";
    const passed = list.filter((topic) => progress.topics[topic.id]).length;
    return `
      <h2 class="section-title"><span>Лекция ${lesson.id + 1} · ${escapeHtml(lesson.title)}</span><span>${passed} / ${list.length}</span></h2>
      <div class="topics">${list.map(topicCard).join("")}</div>`;
  }).join("");

  const allResume = resumeFor("all");
  const allCard = `
    <button class="topic-card topic-card--all${allResume ? " topic-card--resume" : ""}${allBest === 100 ? " is-done" : ""}" data-action="${allResume ? "resume" : "start"}" data-topic="all">
      <span class="topic-card__head">
        <span class="topic-card__icon">${checkIcon("all")}</span>
        <span class="topic-card__title">Все темы подряд</span>
        <span class="topic-card__percent">${allBest === null ? "—" : `${allBest}%`}</span>
      </span>
      <span class="topic-card__desc">Случайные вопросы из всех лекций — проверка перед зачётом.</span>
      <span class="topic-card__foot">
        <span class="topic-card__meta">${ALL_QUESTIONS.length} вопросов</span>
        <span class="topic-card__action">${allResume ? `продолжить ${allResume.index + 1}/${allResume.queue.length}` : allBest ? "повторить" : "начать"} →</span>
      </span>
      <span class="topic-card__bar"><span style="--w:${allBest || 0}%"></span></span>
    </button>`;

  const scope = examScope();
  const examCard = `
    <button class="topic-card topic-card--exam${examBest === 100 ? " is-done" : ""}" data-action="exam">
      <span class="topic-card__head">
        <span class="topic-card__icon">${checkIcon("exam")}</span>
        <span class="topic-card__title">${scope.title}</span>
        <span class="topic-card__percent">${examBest === null ? "—" : `${examBest}%`}</span>
      </span>
      <span class="topic-card__desc">${scope.size} ${
        plural(scope.size, "вопрос", "вопроса", "вопросов")
      } · ${scope.minutes} минут · без подсказок и пояснений.${
        scope.lectureId === null ? "" : " Только по выбранной лекции."
      }</span>
      <span class="topic-card__foot">
        <span class="topic-card__meta">${scope.size} ${plural(scope.size, "вопрос", "вопроса", "вопросов")} · ${scope.minutes} мин</span>
        <span class="topic-card__action">${examBest ? "ещё раз" : "начать"} →</span>
      </span>
      <span class="topic-card__bar"><span style="--w:${examBest || 0}%"></span></span>
    </button>`;

  const reviewResume = resumeFor("review");
  const reviewCard = `
    <button class="topic-card topic-card--review${reviewResume ? " topic-card--resume" : ""}" data-action="${reviewResume ? "resume" : "review"}" data-topic="review">
      <span class="topic-card__head">
        <span class="topic-card__icon">${checkIcon("review")}</span>
        <span class="topic-card__title">Повторение</span>
        <span class="topic-card__percent">${dueCount ? `${dueCount}` : "0"}</span>
      </span>
      <span class="topic-card__desc">${
        dueCount
          ? `Пора повторить: ${dueCount}. Интервалы 1 → 3 → 7 → 21 день.`
          : "На сегодня всё повторено — возвращайся завтра."
      }</span>
      <span class="topic-card__foot">
        <span class="topic-card__meta">${reviewResume ? `продолжить ${reviewResume.index + 1}/${reviewResume.queue.length}` : dueCount ? `${dueCount} сегодня` : "всё сделано"}</span>
        <span class="topic-card__action">${reviewResume ? "продолжить" : dueCount ? "повторить" : "завтра"} →</span>
      </span>
    </button>`;

  const reviewBanner = dueCount
    ? `<button class="review-banner" data-action="review">
         <span class="review-banner__icon">${checkIcon("review")}</span>
         <span class="review-banner__text">
           <strong>Пора повторить: ${dueCount}</strong>
           <span>${plural(dueCount, "вопрос", "вопроса", "вопросов")} по интервальному повторению</span>
         </span>
         <span class="review-banner__cta">Начать →</span>
       </button>`
    : "";

  app.innerHTML = `
    <section class="home-head">
      <div class="chips">
        <span class="chip"><b>${totalQuestions}</b> ${plural(totalQuestions, "вопрос", "вопроса", "вопросов")}</span>
        <span class="chip"><b>${doneTopics} / ${visibleTopics.length}</b> тем</span>
        <span class="chip"><b>${progress.attempts ? `${accuracy}%` : "—"}</b> точность</span>
      </div>
    </section>

    ${reviewBanner}

    ${tabs}

    ${sections}

    <h2 class="section-title"><span>Проверка</span><span>${activeLecture === "all" ? "" : "по выбранной лекции"}</span></h2>
    <div class="topics">${dueCount ? "" : reviewCard}${allCard}${examCard}</div>
  `;

  requestAnimationFrame(() => {
    const tabsEl = app.querySelector(".lecture-tabs");
    if (!tabsEl) return;

    const active = tabsEl.querySelector(".lecture-tab.is-active");
    if (active) {
      const target = active.offsetLeft - (tabsEl.clientWidth - active.offsetWidth) / 2;
      tabsEl.scrollTo({ left: Math.max(0, target), behavior: "smooth" });
    }

    const update = () => {
      tabsEl.classList.toggle("has-overflow", tabsEl.scrollWidth > tabsEl.clientWidth + 1);
      tabsEl.classList.toggle("is-scrolled", tabsEl.scrollLeft > 2);
      tabsEl.classList.toggle(
        "is-scroll-end",
        tabsEl.scrollLeft + tabsEl.clientWidth >= tabsEl.scrollWidth - 2
      );
    };

    update();
    tabsEl.addEventListener("scroll", update, { passive: true });

    tabsEl.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      const tabs = [...tabsEl.querySelectorAll(".lecture-tab")];
      const current = tabs.indexOf(document.activeElement);
      if (current === -1) return;
      event.preventDefault();
      const step = event.key === "ArrowRight" ? 1 : tabs.length - 1;
      const next = tabs[(current + step) % tabs.length];
      next.focus();
      next.click();
      requestAnimationFrame(() => app.querySelector(".lecture-tab.is-active")?.focus());
    });
  });
};

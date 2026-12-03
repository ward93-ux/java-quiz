/* Главный экран: лекции как маршрут, ниже — повторение и общий прогон. */

import { LESSONS, TOPICS, ALL_QUESTIONS } from "../data.js?v=0.125";
import { LECTURES } from "../lectures.js?v=0.125";
import { checkIcon } from "../icons.js?v=0.125";
import { escapeHtml, plural } from "../util.js?v=0.125";
import { loadProgress, loadDraft, dueEntries } from "../storage.js?v=0.125";
import { lectureStates, completedLectures, PASS_PERCENT } from "../lecture-state.js?v=0.125";

const step = (done, label) =>
  `<span class="lecture-step${done ? " is-done" : ""}"><i></i>${label}</span>`;

const lectureCard = (lecture) => {
  const content = LECTURES.find((item) => item.id === lecture.id);
  const topicsDone = lecture.topics.filter((topic) => topic.passed).length;
  const practice = lecture.practice.total
    ? lecture.practice.done
    : true;
  const status = lecture.complete
    ? "пройдена"
    : !lecture.unlocked
      ? "закрыта"
      : topicsDone || lecture.read
        ? "в процессе"
        : "начать";
  const steps =
    step(lecture.read, "конспект") +
    step(lecture.allTopics, "темы") +
    step(lecture.exam.passed, "экзамен") +
    (lecture.practice.total ? step(practice, "практика") : "");

  return `
    <button class="lecture-card${lecture.complete ? " is-done" : ""}${lecture.unlocked ? "" : " is-locked"}${!lecture.complete && lecture.unlocked && (topicsDone || lecture.read) ? " is-current" : ""}"
      data-action="open-lecture" data-lecture="${lecture.id}" type="button">
      <span class="lecture-card__top">
        <span class="lecture-card__num"><b>${String(lecture.id + 1).padStart(2, "0")}</b><span>лекция</span></span>
        <span class="lecture-card__status">${status}</span>
      </span>
      <span class="lecture-card__title">${escapeHtml(lecture.title)}</span>
      ${content && content.description ? `<span class="lecture-card__desc">${escapeHtml(content.description)}</span>` : ""}
      <span class="lecture-card__meta">
        ${lecture.topics.length} ${plural(lecture.topics.length, "тема", "темы", "тем")}
        · ${lecture.topics.reduce((sum, topic) => sum + (TOPICS.find((item) => item.id === topic.id)?.questions.length || 0), 0)} ${plural(
          lecture.topics.reduce((sum, topic) => sum + (TOPICS.find((item) => item.id === topic.id)?.questions.length || 0), 0),
          "вопрос",
          "вопроса",
          "вопросов"
        )}
        ${lecture.practice.total ? `· ${lecture.practice.solved}/${lecture.practice.total} практики` : ""}
      </span>
      <span class="lecture-card__steps">${steps}</span>
      <span class="lecture-card__bar"><span style="--w:${lecture.complete ? 100 : Math.round(((topicsDone / Math.max(1, lecture.topics.length)) * 70) + (lecture.exam.passed ? 15 : 0) + (practice && lecture.practice.total ? 15 : 0))}%"></span></span>
      <span class="lecture-card__cta">${lecture.complete ? "повторить" : lecture.unlocked ? "открыть" : "читать"} →</span>
    </button>`;
};

export const renderHome = ({ app, totalPill }) => {
  const progress = loadProgress();
  const allBest = progress.topics.all ? progress.topics.all.best : null;
  const dueCount = dueEntries().length;
  const draft = loadDraft();
  const lectures = lectureStates();
  const done = completedLectures();
  const questions = ALL_QUESTIONS.length;

  totalPill.textContent = `${questions} ${plural(questions, "вопрос", "вопроса", "вопросов")}`;

  const reviewResume = draft && draft.topicId === "review" ? draft : null;
  const reviewCard = `
    <button class="topic-card topic-card--review${reviewResume ? " topic-card--resume" : ""}" data-action="${reviewResume ? "resume" : "review"}" data-topic="review">
      <span class="topic-card__head">
        <span class="topic-card__icon">${checkIcon("review")}</span>
        <span class="topic-card__title">Повторение</span>
        <span class="topic-card__percent">${dueCount || 0}</span>
      </span>
      <span class="topic-card__desc">${
        dueCount ? `Пора повторить: ${dueCount}. Интервалы 1 → 3 → 7 → 21 день.` : "На сегодня всё повторено — возвращайся завтра."
      }</span>
      <span class="topic-card__foot">
        <span class="topic-card__meta">${reviewResume ? `продолжить ${reviewResume.index + 1}/${reviewResume.queue.length}` : dueCount ? `${dueCount} сегодня` : "всё сделано"}</span>
        <span class="topic-card__action">${reviewResume ? "продолжить" : dueCount ? "повторить" : "завтра"} →</span>
      </span>
    </button>`;

  const allResume = draft && draft.topicId === "all" ? draft : null;
  const allCard = `
    <button class="topic-card topic-card--all${allResume ? " topic-card--resume" : ""}${allBest === 100 ? " is-done" : ""}" data-action="${allResume ? "resume" : "start"}" data-topic="all">
      <span class="topic-card__head">
        <span class="topic-card__icon">${checkIcon("all")}</span>
        <span class="topic-card__title">Все темы подряд</span>
        <span class="topic-card__percent">${allBest === null ? "—" : `${allBest}%`}</span>
      </span>
      <span class="topic-card__desc">Случайные вопросы из всех лекций — проверка перед зачётом.</span>
      <span class="topic-card__foot">
        <span class="topic-card__meta">${questions} вопросов</span>
        <span class="topic-card__action">${allResume ? `продолжить ${allResume.index + 1}/${allResume.queue.length}` : allBest ? "повторить" : "начать"} →</span>
      </span>
    </button>`;

  app.innerHTML = `
    <section class="home-head">
      <div class="chips">
        <span class="chip"><b>${done} / ${LESSONS.length}</b> лекций</span>
        <span class="chip"><b>${questions}</b> ${plural(questions, "вопрос", "вопроса", "вопросов")}</span>
        <span class="chip"><b>${progress.attempts ? `${Math.round((progress.correct / progress.attempts) * 100)}%` : "—"}</b> точность</span>
      </div>
    </section>

    ${dueCount ? `<button class="review-banner" data-action="review"><span class="review-banner__icon">${checkIcon("review")}</span><span class="review-banner__text"><strong>Пора повторить: ${dueCount}</strong><span>${plural(dueCount, "вопрос", "вопроса", "вопросов")} по интервальному повторению</span></span><span class="review-banner__cta">Начать →</span></button>` : ""}

    <h2 class="section-title"><span>Обучение</span><span>порог ${PASS_PERCENT}%</span></h2>
    <div class="lecture-list">${lectures.map(lectureCard).join("")}</div>

    <h2 class="section-title"><span>Проверка</span></h2>
    <div class="topics">${dueCount ? "" : reviewCard}${allCard}</div>
  `;
};

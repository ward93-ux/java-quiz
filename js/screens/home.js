/* Главный экран: лекции как маршрут, ниже — повторение и общий прогон. */

import { LESSONS, TOPICS, ALL_QUESTIONS } from "../data.js?v=0.159";
import { LECTURES } from "../lectures.js?v=0.159";
import { checkIcon, explanationIcon, practiceIcon } from "../icons.js?v=0.159";
import { escapeHtml, plural } from "../util.js?v=0.159";
import {
  loadProgress,
  loadDraft,
  dueEntries,
  loadExamBest,
} from "../storage.js?v=0.159";
import { lectureStates, completedLectures, PASS_PERCENT } from "../lecture-state.js?v=0.159";
import { blockStates } from "../practice-state.js?v=0.159";
import {
  EXPLANATION_AFTER_LECTURE_ID,
  EXPLANATION_SETS,
  EXPLANATION_TERMS,
} from "../explanation-content.js?v=0.159";
import { explanationUnlocked } from "../explanation-state.js?v=0.159";
import { explanationHubModel } from "../explanation-hub.js?v=0.159";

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
    (lecture.practice.total ? step(practice, "практика") : "") +
    step(lecture.exam.passed, "экзамен");

  return `
    <button class="lecture-card${lecture.complete ? " is-done" : ""}${lecture.unlocked ? "" : " is-locked"}${!lecture.complete && lecture.unlocked && (topicsDone || lecture.read) ? " is-current" : ""}"
      data-action="open-lecture" data-lecture="${lecture.id}" type="button">
      <span class="lecture-card__num"><b>${String(lecture.id + 1).padStart(2, "0")}</b><span>лекция</span></span>
      <span class="lecture-card__status">${status}</span>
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

const BLOCK_STATUS = {
  locked: "закрыта",
  available: "открыта",
  "in-progress": "в процессе",
  accepted: "засчитана",
  done: "пройдена",
};

const BLOCK_CTA = {
  locked: "как открыть",
  available: "начать",
  "in-progress": "продолжить",
  accepted: "по желанию",
  done: "повторить",
};

const blockOptionalLine = (block) => {
  if (block.status === "locked") return "Откроется после экзамена лекции 4 — порог 75%";
  if (block.status === "accepted") {
    return `Обязательные закрыты — осталось ${block.optionalRemaining} необязательных`;
  }
  if (block.status === "done") return `Все ${block.total} задач решены`;
  if (block.status === "in-progress") {
    return `До закрытия — ${block.requiredTotal - block.requiredSolved} обязательных`;
  }
  return `Блок закроют ${block.requiredTotal} ${plural(block.requiredTotal, "обязательная задача", "обязательные задачи", "обязательных задач")}`;
};

const blockCard = (block) => {
  const locked = block.status === "locked";
  const accepted = block.status === "accepted";
  const classes = [
    "lecture-card",
    "lecture-card--block",
    locked ? "is-locked" : "",
    block.status === "done" || accepted ? "is-done" : "",
    accepted ? "has-optional" : "",
    block.status === "in-progress" ? "has-progress" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const requiredPercent = block.requiredTotal
    ? Math.round((block.requiredSolved / block.requiredTotal) * 100)
    : block.allSolved
      ? 100
      : 0;
  const steps = locked
    ? ""
    : step(block.requiredTotal > 0 && block.requiredSolved === block.requiredTotal, `обязательные ${block.requiredSolved}/${block.requiredTotal}`) +
      (block.optionalTotal ? step(block.optionalSolved === block.optionalTotal, `необязательные ${block.optionalSolved}/${block.optionalTotal}`) : "");
  const aria = locked
    ? "Первая практика, закрыта, откроется после экзамена лекции 4, порог 75 процентов, открыть условия"
    : `Первая практика, ${BLOCK_STATUS[block.status]}, обязательные ${block.requiredSolved} из ${block.requiredTotal}${
        block.optionalRemaining > 0 ? `, осталось ${block.optionalRemaining} необязательных` : ""
      }, открыть практику`;

  return `
    <button class="${classes}" data-action="open-practice-block" data-block="${block.id}" data-state="${block.status}"${
      accepted ? ' data-focus="optional"' : ""
    } type="button" aria-label="${escapeHtml(aria)}">
      <span class="lecture-card__num"><b class="lecture-card__icon">${practiceIcon(18)}</b><span>практика · после лекции 4</span></span>
      <span class="lecture-card__status">${BLOCK_STATUS[block.status]}</span>
      <span class="lecture-card__title">${escapeHtml(block.title)}</span>
      <span class="lecture-card__desc">${escapeHtml(block.subtitle)}</span>
      <span class="lecture-card__meta">${block.total} ${plural(block.total, "задача", "задачи", "задач")} · ${block.requiredTotal} обязательных · ${block.optionalTotal} необязательных</span>
      ${locked ? "" : `<span class="lecture-card__steps">${steps}</span>`}
      <span class="lecture-card__optional${locked ? " is-locked" : ""}">${blockOptionalLine(block)}</span>
      ${locked ? "" : `<span class="lecture-card__bar"><span style="--w:${requiredPercent}%"></span></span>`}
      <span class="lecture-card__cta">${BLOCK_CTA[block.status]} →</span>
    </button>`;
};

/* Карточка «Объяснение кода» — не практика и не обязательный шаг.
   Стоит сразу после карточки «Первая практика»: порядок навсегда
   лекция 4 → блок → разбор (при появлении лекции 5 она будет после разбора).
   До экзамена лекции 4 карточки нет в разметке — никаких locked-тизеров. */
const EXPLANATION_STATUS = { new: "новое", "in-progress": "в процессе", done: "пройдено" };
const EXPLANATION_CTA = { new: "открыть", "in-progress": "продолжить", done: "повторить" };

const explanationCard = (model) => {
  const terms = model.terms;
  const code = model.code;
  const phrases = model.phrases;
  const total = terms.total + code.total + phrases.total;
  const mastered = terms.mastered + code.mastered + phrases.mastered;
  const complete = terms.mastered === terms.total && code.mastered === code.total && phrases.mastered === phrases.total;
  const status = complete ? "done" : mastered === 0 ? "new" : "in-progress";
  const percent = total ? Math.round((mastered / total) * 100) : 0;
  const sets = EXPLANATION_SETS.length;
  const meta = `${sets} ${plural(sets, "набор", "набора", "наборов")} · ${code.total} ${plural(code.total, "разбор", "разбора", "разборов")} · ${phrases.unitsCount} ${plural(phrases.unitsCount, "порция", "порции", "порций")}`;
  const counters = `Термины ${terms.mastered}/${terms.total} · Код ${code.mastered}/${code.total} · Фразы ${phrases.mastered}/${phrases.total}`;
  const aria = `Объяснение кода, ${sets} ${plural(sets, "набор", "набора", "наборов")}, ${terms.total} терминов, ${code.total} разборов кода, ${phrases.total} фраз, ${EXPLANATION_STATUS[status]}, прогресс ${mastered} из ${total}, ${EXPLANATION_CTA[status]} разбор`;

  return `
    <button class="lecture-card lecture-card--explanation${status === "done" ? " is-done" : ""}"
      data-action="open-explanation" data-state="${status}" type="button" aria-label="${escapeHtml(aria)}">
      <span class="lecture-card__num"><b class="lecture-card__icon">${explanationIcon(18)}</b><span>дополнительно · после лекции ${EXPLANATION_AFTER_LECTURE_ID + 1}</span></span>
      <span class="lecture-card__status">${EXPLANATION_STATUS[status]}</span>
      <span class="lecture-card__title">Объяснение кода</span>
      <span class="lecture-card__desc">Термины, разбор кода и фразы для ответов на собеседовании</span>
      <span class="lecture-card__meta">${meta}</span>
      <span class="lecture-card__optional">${counters}</span>
      <span class="lecture-card__bar"><span style="--w:${percent}%"></span></span>
      <span class="lecture-card__cta">${EXPLANATION_CTA[status]} →</span>
    </button>`;
};

export const renderHome = ({ app, totalPill }) => {
  const progress = loadProgress();
  const allBest = progress.topics.all ? progress.topics.all.best : null;
  const dueCount = dueEntries().length;
  const draft = loadDraft();
  const lectures = lectureStates();
  const blocks = blockStates();
  const done = completedLectures();
  const explanation = explanationUnlocked(loadExamBest()) ? explanationHubModel() : null;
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
    <div class="lecture-list">${lectures
      .map(
        (lecture) =>
          lectureCard(lecture) +
          blocks.filter((block) => block.afterLectureId === lecture.id).map(blockCard).join("") +
          (explanation && lecture.id === EXPLANATION_AFTER_LECTURE_ID ? explanationCard(explanation) : "")
      )
      .join("")}</div>

    <h2 class="section-title"><span>Проверка</span></h2>
    <div class="topics">${dueCount ? "" : reviewCard}${allCard}</div>
  `;
};

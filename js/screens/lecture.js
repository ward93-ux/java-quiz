/* Экран лекции: конспект, темы, экзамен, практика, завершение. */

import { LECTURES } from "../lectures.js?v=0.168";
import { escapeHtml, plural } from "../util.js?v=0.168";
import { lectureState, PASS_PERCENT } from "../lecture-state.js?v=0.168";
import { blockForLecture } from "../practice-blocks.js?v=0.168";
import { blockState } from "../practice-state.js?v=0.168";
import { topicIcon, practiceIcon } from "../icons.js?v=0.168";

const statusChip = (lecture) => {
  if (lecture.complete) return '<span class="lecture-status lecture-status--done">пройдена</span>';
  if (!lecture.unlocked) return '<span class="lecture-status lecture-status--locked">закрыта</span>';
  return '<span class="lecture-status">в процессе</span>';
};



export const renderLecture = ({ app, state }) => {
  const lecture = lectureState(state.lectureId);
  const content = LECTURES.find((item) => item.id === lecture.id);
  const next = lecture.complete ? lectureState(lecture.id + 1) : null;
  const hasNext = next && next.id <= 3;
  const block = blockForLecture(lecture.id);
  const blockStat = block ? blockState(block.id) : null;
  const blockNext = Boolean(blockStat && blockStat.unlocked);
  const lastLectureText = blockNext ? "Экзамен сдан. Дальше — Первая практика." : "Это последняя лекция.";
  const summaryPreview = content && content.summary && content.summary[0] ? content.summary[0].text : "";
  const practiceTotal = lecture.practice.total;
  const practiceDone = lecture.practice.done;
  const examLocked = !lecture.unlocked || !lecture.read || !lecture.allTopics;
  const examLabel = lecture.exam.passed
    ? `Пройден · ${lecture.exam.best}%`
    : lecture.exam.best
      ? `Лучший ${lecture.exam.best}% · порог ${PASS_PERCENT}%`
      : `20 вопросов · порог ${PASS_PERCENT}%`;

  const topicCards = lecture.topics
    .map((topic) => {
      const disabled = !lecture.unlocked;
      return `
        <button class="lecture-topic${topic.passed ? " is-done" : ""}" data-action="start" data-topic="${topic.id}" data-lecture="${lecture.id}" ${disabled ? "disabled" : ""}>
          <span class="lecture-topic__icon">${topicIcon(topic.id, 16)}</span>
          <span class="lecture-topic__body">
            <span class="lecture-topic__title">${escapeHtml(topic.title)}</span>
            <span class="lecture-topic__meta">${topic.best === null ? "не начато" : `${topic.best}%`} · порог ${PASS_PERCENT}%</span>
          </span>
          <span class="lecture-topic__state">${topic.passed ? "готово" : "пройти"} →</span>
        </button>`;
    })
    .join("");



  app.innerHTML = `
    <section class="lecture-screen">
      
      <header class="lecture-head">
        <p class="lecture-kicker">Лекция ${lecture.id + 1}</p>
        <h1 class="lecture-title">${escapeHtml(lecture.title)}</h1>
        ${content && content.description ? `<p class="lecture-desc">${escapeHtml(content.description)}</p>` : ""}
        <div class="lecture-meta">
          ${statusChip(lecture)}
          <span>${lecture.topics.length} ${plural(lecture.topics.length, "тема", "темы", "тем")}</span>
          ${content && content.readMinutes ? `<span>${content.readMinutes} мин чтения</span>` : ""}
        </div>
      </header>

      ${lecture.complete ? `<div class="lecture-done"><strong>Лекция пройдена.</strong> ${hasNext ? "Следующая уже открыта." : lastLectureText}</div>` : ""}
      ${!lecture.unlocked ? `<div class="lecture-locked">Конспект доступен. Темы, экзамен и практика откроются после прохождения предыдущей лекции.</div>` : ""}

      <button class="lecture-block lecture-block--summary" data-action="open-summary" data-lecture="${lecture.id}" type="button">
        <span class="lecture-block__head"><span class="lecture-block__kicker">Конспект</span><span class="lecture-block__status">${lecture.read ? "прочитано" : `${content && content.readMinutes ? `${content.readMinutes} мин` : "читать"}`}</span></span>
        <span class="lecture-block__title">Коротко о главном</span>
        <span class="lecture-block__desc">${escapeHtml(summaryPreview)}</span>
        <span class="lecture-block__cta">${lecture.read ? "Открыть конспект" : "Открыть и прочитать"} →</span>
      </button>

      <section class="lecture-section">
        <h2>Темы <span class="lecture-count">${lecture.topics.filter((topic) => topic.passed).length} / ${lecture.topics.length}</span></h2>
        <p class="lecture-muted">Пройди каждую тему на ${PASS_PERCENT}% — тогда откроется экзамен.</p>
        <div class="lecture-topics">${topicCards}</div>
      </section>

      <section class="lecture-section">
        <h2>Практика${practiceTotal ? ` <span class="lecture-count">${lecture.practice.solved} / ${practiceTotal}</span>` : ""}</h2>
        ${practiceTotal
          ? `<button class="lecture-practice-card" data-action="open-lecture-practice" data-lecture="${lecture.id}" type="button">
               <span class="lecture-practice-card__icon">${practiceIcon(18)}</span>
               <span class="lecture-practice-card__body">
                 <span class="lecture-practice-card__head"><b>Задачи по лекции</b><span>${lecture.practice.solved} / ${practiceTotal}</span></span>
                 <span class="lecture-practice-card__bar"><span style="--w:${Math.round((lecture.practice.solved / practiceTotal) * 100)}%"></span></span>
                 <span class="lecture-practice-card__meta">${practiceTotal} ${plural(practiceTotal, "задача", "задачи", "задач")} · проверка кода</span>
               </span>
               <span class="lecture-practice-card__cta">→</span>
             </button>`
          : `<p class="lecture-muted">Для этой лекции практика не предусмотрена.</p>`}
      </section>

      <section class="lecture-block lecture-block--exam">
        <div class="lecture-block__head"><span class="lecture-block__kicker">Экзамен</span><span class="lecture-block__status">20 вопросов · ${PASS_PERCENT}%</span></div>
        <p class="lecture-block__desc">${examLocked ? `Откроется, когда все темы будут на ${PASS_PERCENT}% и конспект прочитан.` : examLabel}</p>
        <button class="btn ${lecture.exam.passed ? "btn--ghost" : "btn--primary"}" data-action="lecture-exam" data-lecture="${lecture.id}" type="button" ${examLocked ? "disabled" : ""}>
          ${lecture.exam.passed ? "Пересдать" : examLocked ? "Экзамен закрыт" : "Начать экзамен"}
        </button>
      </section>

      ${hasNext ? `<button class="btn btn--primary lecture-next" data-action="open-lecture" data-lecture="${next.id}" type="button">Дальше: ${escapeHtml(next.title)} →</button>` : ""}
      ${!hasNext && blockNext ? `<button class="btn btn--primary lecture-next" data-action="open-practice-block" data-block="${block.id}" type="button">Дальше: ${escapeHtml(block.title)} →</button>` : ""}
    </section>
  `;
};

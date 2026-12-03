/* Экран лекции: конспект, темы, экзамен, практика, завершение. */

import { LECTURES } from "../lectures.js?v=0.124";
import { escapeHtml, plural } from "../util.js?v=0.124";
import { lectureState, PASS_PERCENT } from "../lecture-state.js?v=0.124";
import { topicIcon } from "../icons.js?v=0.124";

const statusChip = (lecture) => {
  if (lecture.complete) return '<span class="lecture-status lecture-status--done">пройдена</span>';
  if (!lecture.unlocked) return '<span class="lecture-status lecture-status--locked">закрыта</span>';
  return '<span class="lecture-status">в процессе</span>';
};

const summaryHtml = (lecture) => {
  const content = LECTURES.find((item) => item.id === lecture.id);
  if (!content || !Array.isArray(content.summary)) return "";

  return content.summary
    .map(
      (block) => `
        <section class="lecture-note">
          <h3>${escapeHtml(block.heading || "")}</h3>
          <p>${escapeHtml(block.text || "")}</p>
          ${block.code ? `<pre><code>${escapeHtml(block.code)}</code></pre>` : ""}
        </section>`
    )
    .join("");
};

export const renderLecture = ({ app, state }) => {
  const lecture = lectureState(state.lectureId);
  const content = LECTURES.find((item) => item.id === lecture.id);
  const next = lecture.complete ? lectureState(lecture.id + 1) : null;
  const hasNext = next && next.id <= 3;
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
        <button class="lecture-topic${topic.passed ? " is-done" : ""}" data-action="start" data-topic="${topic.id}" ${disabled ? "disabled" : ""}>
          <span class="lecture-topic__icon">${topicIcon(topic.id, 16)}</span>
          <span class="lecture-topic__body">
            <span class="lecture-topic__title">${escapeHtml(topic.title)}</span>
            <span class="lecture-topic__meta">${topic.best === null ? "не начато" : `${topic.best}%`} · порог ${PASS_PERCENT}%</span>
          </span>
          <span class="lecture-topic__state">${topic.passed ? "готово" : "пройти"} →</span>
        </button>`;
    })
    .join("");

  const practiceHtml = practiceTotal
    ? `<ul class="lecture-practice">${lecture.practice.tasks
        .map(
          (task) =>
            `<li class="${task.solved ? "is-solved" : ""}">${escapeHtml(task.title)} · ${task.minutes} мин${task.solved ? " · решено" : ""}</li>`
        )
        .join("")}</ul>
       <button class="btn btn--ghost" data-action="open-practice" type="button">Открыть практику</button>`
    : `<p class="lecture-muted">Для этой лекции практика не предусмотрена.</p>`;

  app.innerHTML = `
    <section class="lecture-screen">
      <button class="lecture-back" data-action="lecture-back" type="button">← К лекциям</button>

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

      ${lecture.complete ? `<div class="lecture-done"><strong>Лекция пройдена.</strong> ${hasNext ? "Следующая уже открыта." : "Это последняя лекция."}</div>` : ""}
      ${!lecture.unlocked ? `<div class="lecture-locked">Конспект доступен. Темы, экзамен и практика откроются после прохождения предыдущей лекции.</div>` : ""}

      <section class="lecture-section">
        <h2>Конспект</h2>
        <p class="lecture-muted">Коротко о главном — перед темами.</p>
        <div class="lecture-notes">${summaryHtml(lecture)}</div>
        <button class="btn ${lecture.read ? "btn--ghost" : "btn--primary"}" data-action="mark-lecture-read" data-lecture="${lecture.id}" type="button" ${lecture.read ? "disabled" : ""}>
          ${lecture.read ? "Прочитано" : "Я прочитал"}
        </button>
      </section>

      <section class="lecture-section">
        <h2>Темы <span class="lecture-count">${lecture.topics.filter((topic) => topic.passed).length} / ${lecture.topics.length}</span></h2>
        <p class="lecture-muted">Пройди каждую тему на ${PASS_PERCENT}% — тогда откроется экзамен.</p>
        <div class="lecture-topics">${topicCards}</div>
      </section>

      <section class="lecture-section">
        <h2>Экзамен</h2>
        <p class="lecture-muted">${examLocked ? `Откроется, когда все темы будут на ${PASS_PERCENT}% и конспект прочитан.` : examLabel}</p>
        <button class="btn ${lecture.exam.passed ? "btn--ghost" : "btn--primary"}" data-action="lecture-exam" data-lecture="${lecture.id}" type="button" ${examLocked ? "disabled" : ""}>
          ${lecture.exam.passed ? "Пересдать" : examLocked ? "Экзамен закрыт" : "Начать экзамен"}
        </button>
      </section>

      <section class="lecture-section">
        <h2>Практика</h2>
        <p class="lecture-muted">${practiceTotal ? `${lecture.practice.solved} / ${practiceTotal} задач решено.` : "Практика появится в следующих лекциях."}</p>
        ${practiceHtml}
      </section>

      ${hasNext ? `<button class="btn btn--primary lecture-next" data-action="open-lecture" data-lecture="${next.id}" type="button">Дальше: ${escapeHtml(next.title)} →</button>` : ""}
    </section>
  `;
};

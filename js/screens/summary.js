/* Конспект лекции: отдельный экран, чтобы не мотать лекцию до низа. */

import { LECTURES } from "../lectures.js?v=0.126";
import { escapeHtml, plural } from "../util.js?v=0.126";
import { lectureState } from "../lecture-state.js?v=0.126";

export const renderSummary = ({ app, state }) => {
  const lecture = lectureState(state.lectureId);
  const content = LECTURES.find((item) => item.id === lecture.id);
  if (!content) {
    app.innerHTML = `<section class="lecture-screen"><button class="lecture-back" data-action="lecture-back" type="button">← К лекциям</button><p class="lecture-muted">Конспект не найден.</p></section>`;
    return;
  }

  const blocks = content.summary
    .map(
      (block) => `
        <section class="lecture-note">
          <h3>${escapeHtml(block.heading || "")}</h3>
          <p>${escapeHtml(block.text || "")}</p>
          ${block.code ? `<pre><code>${escapeHtml(block.code)}</code></pre>` : ""}
        </section>`
    )
    .join("");

  const preview = content.summary[0] ? content.summary[0].text : "";

  app.innerHTML = `
    <section class="lecture-screen summary-screen">
      <button class="lecture-back" data-action="summary-back" type="button">← К лекции</button>

      <header class="lecture-head">
        <p class="lecture-kicker">Лекция ${lecture.id + 1} · конспект</p>
        <h1 class="lecture-title">${escapeHtml(lecture.title)}</h1>
        <p class="lecture-desc">${escapeHtml(preview)}</p>
        <div class="lecture-meta">
          <span>${content.summary.length} ${plural(content.summary.length, "блок", "блока", "блоков")}</span>
          ${content.readMinutes ? `<span>${content.readMinutes} мин чтения</span>` : ""}
          <span>${lecture.read ? "прочитано" : "не прочитано"}</span>
        </div>
      </header>

      <div class="summary-bar">
        <button class="btn ${lecture.read ? "btn--ghost" : "btn--primary"}" data-action="mark-lecture-read" data-lecture="${lecture.id}" type="button" ${lecture.read ? "disabled" : ""}>
          ${lecture.read ? "Прочитано" : "Я прочитал"}
        </button>
        <span class="lecture-muted">После отметки откроются темы и экзамен.</span>
      </div>

      <div class="lecture-notes">${blocks}</div>
    </section>
  `;
};

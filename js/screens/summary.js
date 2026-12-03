/* Конспект лекции: отдельный экран с понятным возвратом. */

import { LECTURES } from "../lectures.js?v=0.129";
import { escapeHtml, plural } from "../util.js?v=0.129";
import { lectureState } from "../lecture-state.js?v=0.129";

export const renderSummary = ({ app, state }) => {
  const lecture = lectureState(state.lectureId);
  const content = LECTURES.find((item) => item.id === lecture.id);
  if (!content) {
    app.innerHTML = `<section class="lecture-screen"><div class="lecture-nav"><button class="lecture-back" data-action="summary-back" type="button">← К лекции</button></div><p class="lecture-muted">Конспект не найден.</p></section>`;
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

  app.innerHTML = `
    <section class="lecture-screen summary-screen">
      <div class="lecture-nav"><button class="lecture-back" data-action="summary-back" type="button">← К лекции</button></div>

      <header class="lecture-head">
        <p class="lecture-kicker">Лекция ${lecture.id + 1} · конспект</p>
        <h1 class="lecture-title">${escapeHtml(lecture.title)}</h1>
        <div class="lecture-meta">
          <span>${content.summary.length} ${plural(content.summary.length, "блок", "блока", "блоков")}</span>
          ${content.readMinutes ? `<span>${content.readMinutes} мин чтения</span>` : ""}
          <span class="summary-status${lecture.read ? " is-done" : ""}">${lecture.read ? "прочитано" : "не прочитано"}</span>
        </div>
      </header>

      <div class="lecture-notes">${blocks}</div>

      <div class="summary-actions">
        ${lecture.read
          ? `<span class="summary-read"><b>Прочитано</b><span>Можно переходить к темам.</span></span>
             <button class="btn btn--primary" data-action="summary-back" type="button">Вернуться к лекции →</button>`
          : `<button class="btn btn--primary" data-action="mark-lecture-read" data-lecture="${lecture.id}" type="button">Я прочитал</button>
             <button class="btn" data-action="summary-back" type="button">К лекции</button>`}
      </div>
    </section>
  `;
};

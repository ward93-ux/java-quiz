/* Конспект лекции: полоса прочтения, блоки 18/16/13 и липкая панель. */

import { LECTURES } from "../lectures.js?v=0.311";
import { escapeHtml, plural } from "../util.js?v=0.311";
import { lectureState } from "../lecture-state.js?v=0.311";
import { theoryByLecture } from "../course-graph.js?v=0.311";
import { theoryStats } from "../theory-state.js?v=0.311";
import { loadTheory } from "../storage.js?v=0.311";

const pluralBlock = (n) => plural(n, "блок", "блока", "блоков");

/* Прогресс прокрутки документа: 0 — верх, 100 — низ (или всё видно). */
export const readingProgress = ({ scrollTop, scrollHeight, clientHeight } = {}) => {
  const top = Number(scrollTop);
  const height = Number(scrollHeight);
  const view = Number(clientHeight);
  if (!Number.isFinite(top) || !Number.isFinite(height) || !Number.isFinite(view)) return 0;
  if (!(view > 0)) return 0;
  const max = height - view;
  if (!(max > 1)) return 100;
  return Math.min(100, Math.max(0, Math.round((top / max) * 100)));
};

let scrollRoot = null;
let readlineBound = false;
let readlineFrame = 0;

const refreshReadline = () => {
  if (!scrollRoot) return;
  const fill = scrollRoot.querySelector(".sum-readline i");
  if (!fill) return;
  const doc = document.documentElement;
  const value = readingProgress({
    scrollTop: window.scrollY,
    scrollHeight: doc.scrollHeight,
    clientHeight: doc.clientHeight,
  });
  fill.style.setProperty("--read", `${value}%`);
};

const scheduleReadline = () => {
  if (readlineFrame) return;
  readlineFrame = window.requestAnimationFrame(() => {
    readlineFrame = 0;
    refreshReadline();
  });
};

/* Слушатель один на жизнь модуля; элемент после innerHTML ищется заново. */
const bindReadline = () => {
  if (readlineBound) return;
  readlineBound = true;
  window.addEventListener("scroll", scheduleReadline, { passive: true });
  window.addEventListener("resize", scheduleReadline, { passive: true });
};

export const renderSummary = ({ app, state }) => {
  const lecture = lectureState(state.lectureId);
  const content = LECTURES.find((item) => item.id === lecture.id);
  scrollRoot = app;

  if (!content) {
    app.innerHTML = `
      <section class="lecture-screen summary-screen">
        <header class="lec-head">
          <p class="lec-kicker">Конспект</p>
          <h1 class="lec-title" tabindex="-1" data-screen-focus>Конспект</h1>
        </header>
        <p class="lec-note">Конспект не найден.</p>
        <button class="btn btn--primary" type="button" data-action="summary-back">К лекции</button>
      </section>
    `;
    return;
  }

  /* Guard: у закрытой лекции конспект не рендерится и не помечается
     прочитанным — только причина и возврат к текущей лекции (AC-15). */
  if (!lecture.unlocked) {
    const number = Number(lecture.id) + 1;
    app.innerHTML = `
      <section class="lecture-screen summary-screen">
        <header class="lec-head">
          <p class="lec-kicker">Конспект</p>
          <h1 class="lec-title" tabindex="-1" data-screen-focus>${escapeHtml(lecture.title)}</h1>
        </header>
        <p class="lec-note">Конспект откроется после лекции ${number - 1}.</p>
        <div class="summary-actions">
          <button class="btn btn--primary" type="button" data-action="summary-locked-back" data-lecture="${lecture.id}">К лекции ${number}</button>
        </div>
      </section>
    `;
    return;
  }

  const blocks = content.summary
    .map(
      (block) => `
        <section class="sum-block">
          ${block.heading ? `<h2>${escapeHtml(block.heading)}</h2>` : ""}
          ${block.text ? `<p>${escapeHtml(block.text)}</p>` : ""}
          ${block.code ? `<div class="sum-code"><code>${escapeHtml(block.code)}</code></div>` : ""}
        </section>`
    )
    .join("");

  const read = Boolean(lecture.read);
  const readMinutes = Number(content.readMinutes) || 0;
  const hasTheory = Boolean(theoryByLecture(lecture.id));
  const theory = hasTheory ? theoryStats(lecture.id, loadTheory()) : null;

  app.innerHTML = `
    <section class="lecture-screen summary-screen">
      <div class="sum-readline" aria-hidden="true"><i style="--read:0%"></i></div>
      <header class="lec-head">
        <p class="lec-kicker">Лекция ${Number(lecture.id) + 1} · конспект</p>
        <h1 class="lec-title" tabindex="-1" data-screen-focus>${escapeHtml(lecture.title)}</h1>
        <p class="lec-stat">
          <span>${content.summary.length} ${pluralBlock(content.summary.length)}</span>
          <span aria-hidden="true">·</span>
          <span>${readMinutes} мин чтения</span>
          <span aria-hidden="true">·</span>
          <span class="sum-state${read ? " is-done" : ""}">${read ? "прочитано" : "не прочитано"}</span>
        </p>
      </header>

      <div class="sum-blocks">${blocks}</div>

      <div class="summary-actions">
        ${
          hasTheory
            ? `<button class="btn btn--primary" type="button" data-action="open-theory" data-lecture="${lecture.id}">${
                theory && theory.finished ? "Вернуться к теории" : "К теории"
              }</button>
               <button class="btn" type="button" data-action="summary-back">К лекции</button>`
            : read
              ? `<button class="btn btn--primary" type="button" data-action="summary-back">Вернуться к лекции →</button>`
              : `<button class="btn btn--primary" type="button" data-action="mark-lecture-read" data-lecture="${lecture.id}">Я прочитал</button>
               <button class="btn" type="button" data-action="summary-back">К лекции</button>`
        }
      </div>
    </section>
  `;

  bindReadline();
  refreshReadline();
  window.requestAnimationFrame(refreshReadline);
};

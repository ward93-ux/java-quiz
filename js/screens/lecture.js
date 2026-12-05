/* Экран лекции: маршрут конспект → темы → практика → экзамен.
   Разметка — кадр 05/03; закрытая лекция объясняет причину баннером и листом (#69). */

import { LECTURES } from "../lectures.js?v=0.174";
import { escapeHtml, plural } from "../util.js?v=0.174";
import { lectureState, lectureStates } from "../lecture-state.js?v=0.174";
import { blockForLecture } from "../practice-blocks.js?v=0.174";
import { blockState } from "../practice-state.js?v=0.174";
import { buildLectureModel, buildLockSheet } from "../lecture-model.js?v=0.174";
import { showModal } from "../ui.js?v=0.174";

const pluralTopic = (n) => plural(n, "тема", "темы", "тем");

const routeHtml = (route) =>
  route.items
    .map(
      (item) =>
        `<span class="lec-route__i${item.state === "done" ? " is-done" : item.state === "now" ? " is-now" : ""}">${escapeHtml(item.label)}</span>`
    )
    .join("");

const sheetBody = (sheet) => `
  <p class="lec-sheet__lead">${escapeHtml(sheet.lead)}</p>
  <ul class="lec-sheet__list">
    ${sheet.rows
      .map(
        (row) => `
      <li class="lec-sheet__row${row.done ? " is-done" : ""}">
        <span class="lec-sheet__mark" aria-hidden="true">${row.done ? "✓" : "—"}</span>
        <span class="lec-sheet__label">${escapeHtml(row.label)}</span>
        <span class="lec-sheet__value">${escapeHtml(row.value)}</span>
      </li>`
      )
      .join("")}
  </ul>`;

/* Нижний лист: единственная модель — buildLockSheet; невалидный id → no-op (F04). */
export const showLectureLockSheet = ({ lectureId, kind = "lecture", onOpenLecture, onScrollTopics } = {}) => {
  const sheet = buildLockSheet({ lectureId, kind, lectures: lectureStates() });
  if (!sheet) return false;

  const actions = [];
  if (sheet.primary) {
    actions.push({
      label: sheet.primary.label,
      variant: "primary",
      onClick: () => {
        if (kind === "exam") {
          if (onScrollTopics) onScrollTopics();
        } else if (onOpenLecture && Number.isInteger(sheet.primary.lecture)) {
          onOpenLecture(sheet.primary.lecture);
        }
      },
    });
  }
  if (sheet.secondary) actions.push({ label: sheet.secondary.label });

  showModal({ title: sheet.title, body: sheetBody(sheet), actions, sheet: true });
  return true;
};

export const renderLecture = ({ app, state }) => {
  const lectures = lectureStates();
  const id = Number(state.lectureId);
  const lecture = lectures.find((item) => item.id === id) || lectureState(state.lectureId);
  const prev = Number.isInteger(lecture.id) && lecture.id > 0
    ? lectures.find((item) => item.id === lecture.id - 1) || null
    : null;
  const next = Number.isInteger(lecture.id) && lecture.id < 3
    ? lectures.find((item) => item.id === lecture.id + 1) || null
    : null;
  const content = LECTURES.find((item) => item.id === lecture.id) || null;
  const block = blockForLecture(lecture.id);
  const blockStat = block ? blockState(block.id) : null;
  const blockNext = block ? { id: block.id, title: block.title, unlocked: Boolean(blockStat && blockStat.unlocked) } : null;

  const model = buildLectureModel({
    lecture,
    prev,
    content,
    block: blockNext,
    next,
  });

  const { summary, topics, practice, exam } = model;
  const status = model.status;

  app.innerHTML = `
    <section class="lecture-screen">
      <header class="lec-head">
        <p class="lec-kicker">${escapeHtml(model.kicker)}</p>
        <h1 class="lec-title" tabindex="-1" data-screen-focus>${escapeHtml(model.title)}</h1>
        ${model.lead ? `<p class="lec-lead">${escapeHtml(model.lead)}</p>` : ""}
        <p class="lec-stat">
          <span class="lec-stat__state">${escapeHtml(status)}</span>
          <span aria-hidden="true">·</span>
          <span>${escapeHtml(model.stat.topicsLabel)}</span>
          <span aria-hidden="true">·</span>
          <span>${model.stat.readMinutes} мин чтения</span>
        </p>
        <div class="lec-route" role="img" aria-label="${escapeHtml(model.route.aria)}">${routeHtml(model.route)}</div>
      </header>

      ${
        model.lock
          ? `<button class="lec-lock" type="button" data-action="lecture-lock" data-lecture="${lecture.id}" aria-haspopup="dialog">
               <span class="lec-lock__title">${escapeHtml(model.lock.title)}</span>
               <span class="lec-lock__text">${escapeHtml(model.lock.text)}</span>
             </button>`
          : ""
      }

      <div class="sec-head"><h2>Конспект</h2><span class="sec-head__count">${escapeHtml(summary.counter)}</span></div>
      <div class="rows">
        <button class="lec-row lec-row--summary" type="button" data-action="open-summary" data-lecture="${lecture.id}">
          <span class="lec-row__body">
            <span class="lec-row__title">${escapeHtml(summary.title)}</span>
            ${summary.sub ? `<span class="lec-row__sub">${escapeHtml(summary.sub)}</span>` : ""}
          </span>
          <span class="lec-row__right">${escapeHtml(summary.cta)}</span>
        </button>
      </div>

      <div class="sec-head"><h2>Темы</h2><span class="sec-head__count">${topics.passed} / ${topics.total}</span></div>
      ${topics.note ? `<p class="lec-note">${escapeHtml(topics.note)}</p>` : ""}
      <div class="rows" data-topics>
        ${topics.rows
          .map(
            (row) => `
          <button class="lec-row${row.state === "locked" ? " is-locked" : row.state === "done" ? " is-done" : ""}" type="button"
            data-action="${row.action}"${row.action === "start" ? ` data-topic="${escapeHtml(row.id)}"` : ""} data-lecture="${lecture.id}"
            ${row.action === "lecture-lock" ? 'aria-haspopup="dialog"' : ""}>
            <span class="lec-row__body">
              <span class="lec-row__title">${escapeHtml(row.title)}</span>
              <span class="lec-row__meta">${escapeHtml(row.meta)}</span>
            </span>
            <span class="lec-row__right">${escapeHtml(row.right)}</span>
          </button>`
          )
          .join("")}
      </div>

      <div class="sec-head"><h2>Практика</h2>${practice.counter ? `<span class="sec-head__count">${escapeHtml(practice.counter)}</span>` : ""}</div>
      ${
        practice.mode === "none"
          ? `<p class="lec-note">${escapeHtml(practice.note)}</p>`
          : `<div class="rows">
               <button class="lec-row lecture-practice-card${practice.mode === "locked" ? " is-locked" : ""}" type="button"
                 data-action="${practice.action}" data-lecture="${lecture.id}"
                 ${practice.action === "lecture-lock" ? 'aria-haspopup="dialog"' : ""}>
                 <span class="lec-row__body">
                   <span class="lec-row__title">${escapeHtml(practice.title)}</span>
                   <span class="lec-row__meta">${escapeHtml(practice.meta)}</span>
                   ${
                     practice.mode === "active"
                       ? `<span class="lec-bar" aria-hidden="true"><span style="--w:${practice.bar}%"></span></span>`
                       : ""
                   }
                 </span>
                 <span class="lec-row__right">${escapeHtml(practice.right)}</span>
               </button>
             </div>`
      }

      <section class="lec-exam${exam.action === "lecture-lock" ? " is-locked" : ""}" aria-labelledby="lec-exam-kicker">
        <p class="lec-exam__kicker" id="lec-exam-kicker">${escapeHtml(exam.kicker)}</p>
        ${exam.text ? `<p class="lec-exam__text" id="lec-exam-reason">${escapeHtml(exam.text)}</p>` : ""}
        ${exam.now ? `<p class="lec-exam__now">${escapeHtml(exam.now)}</p>` : ""}
        ${
          exam.action === "lecture-lock"
            ? `<button class="lec-exam__btn" type="button" data-action="lecture-lock" data-lock="${exam.lock}" data-lecture="${lecture.id}" aria-haspopup="dialog" aria-describedby="lec-exam-reason">${escapeHtml(exam.button)}</button>`
            : `<button class="btn ${exam.variant === "secondary" ? "btn--secondary" : "btn--primary"}" type="button" data-action="lecture-exam" data-lecture="${lecture.id}">${escapeHtml(exam.button)}</button>`
        }
      </section>

      ${
        model.next
          ? `<button class="btn btn--primary lec-next" type="button" data-action="${model.next.action}" ${
              model.next.lecture !== undefined
                ? `data-lecture="${model.next.lecture}"`
                : `data-block="${escapeHtml(model.next.block)}"`
            }>${escapeHtml(model.next.label)}</button>`
          : ""
      }
    </section>
  `;
};

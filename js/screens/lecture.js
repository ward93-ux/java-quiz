/* Экран лекции: четыре карточки final-cards — конспект → темы → практика → экзамен.
   Ровно один primary у текущего шага (data-primary), закрытая лекция — статичные
   карточки и нижний лист с причиной (#69, v0.191). */

import { LECTURES } from "../lectures.js?v=0.314";
import { escapeHtml } from "../util.js?v=0.314";
import { lectureState, lectureStates } from "../lecture-state.js?v=0.314";
import { blockForLecture } from "../practice-blocks.js?v=0.314";
import { nextLectureId } from "../course-manifest.js?v=0.314";
import { blockState } from "../practice-state.js?v=0.314";
import { buildLectureModel, buildLockSheet } from "../lecture-model.js?v=0.314";
import { theoryByLecture } from "../course-graph.js?v=0.314";
import { theoryStats } from "../theory-state.js?v=0.314";
import { loadTheory, ensureLectureRead } from "../storage.js?v=0.314";
import { showModal } from "../ui.js?v=0.314";
import { brandlineHtml } from "../h2.js?v=0.314";

const primaryAttr = (variant) => (variant === "primary" ? ' data-primary="true"' : "");

const actionClass = (variant, base = "lec-card__action") => {
  if (variant === "primary") return `${base} is-primary`;
  if (variant === "secondary") return `${base} is-secondary`;
  return `${base} is-neutral`;
};

const routeHtml = (route) =>
  route.items
    .map(
      (item) =>
        `<span class="lec-route__i is-${item.state}">${escapeHtml(item.label)}</span>`
    )
    .join("");

const sheetBody = (sheet) => `
  <p class="lec-sheet__lead">${escapeHtml(sheet.lead)}</p>
  <p class="lec-sheet__context">${escapeHtml(sheet.contextLabel)}</p>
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
export const showLectureLockSheet = ({
  lectureId,
  kind = "lecture",
  onOpenLecture,
  onScrollTopics,
  returnFocus = null,
} = {}) => {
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
  if (sheet.secondary) actions.push({ label: sheet.secondary.label, variant: "secondary" });

  showModal({
    title: sheet.title,
    body: sheetBody(sheet),
    actions,
    sheet: true,
    text: true,
    returnFocus,
  });
  return true;
};

const summaryCard = ({ lecture, summary }) => `
  <section class="lec-card lec-card--summary" aria-labelledby="lec-card-summary">
    <div class="lec-card__head">
      <p class="lec-card__kicker" id="lec-card-summary">${escapeHtml(summary.kicker || "конспект")}</p>
      <span class="lec-card__status${summary.tone === "ok" ? " is-ok" : ""}">${escapeHtml(summary.status)}</span>
    </div>
    <p class="lec-card__title">${escapeHtml(summary.title)}</p>
    ${summary.sub ? `<p class="lec-card__text">${escapeHtml(summary.sub)}</p>` : ""}
    ${
      summary.action
        ? `<div class="lec-card__actions">
             <button class="${actionClass(summary.variant)}" type="button" data-action="${summary.action}" data-lecture="${lecture.id}"${summary.mode ? ` data-mode="${summary.mode}"` : ""}${primaryAttr(summary.variant)}>${escapeHtml(summary.cta)}</button>
           </div>`
        : ""
    }
    ${
      summary.readAll
        ? `<button class="theory-link" type="button" data-action="${summary.readAll.action}" data-lecture="${summary.readAll.lecture}"><span>${escapeHtml(summary.readAll.label)}</span><span class="theory-link__arrow" aria-hidden="true">→</span></button>`
        : ""
    }
  </section>`;

const topicsCard = ({ lecture, topics }) => `
  <section class="lec-card lec-card--topics" aria-labelledby="lec-card-topics">
    <div class="lec-card__head">
      <p class="lec-card__kicker" id="lec-card-topics">темы</p>
      <span class="lec-card__status">${topics.rows.length ? `${topics.passed} / ${topics.total}` : "закрыто"}</span>
    </div>
    <p class="lec-card__note">${escapeHtml(topics.note)}</p>
    ${
      topics.rows.length
        ? `<div class="lec-topic-list" data-topics>
             ${topics.rows
               .map(
                 (row) => `
               <button class="lec-topic${row.state === "done" ? " is-done" : ""}${row.current ? " is-current" : ""}" type="button"
                 data-action="${row.action}" data-topic="${escapeHtml(row.id)}" data-lecture="${lecture.id}"${primaryAttr(row.variant)}>
                 <span class="lec-topic__mark${row.state === "done" ? " is-done" : ""}" aria-hidden="true">${row.state === "done" ? "✓" : ""}</span>
                 <span class="lec-topic__body">
                   <span class="lec-topic__title">${escapeHtml(row.title)}</span>
                   <span class="lec-topic__meta">${escapeHtml(row.meta)}</span>
                 </span>
                 <span class="lec-topic__right${row.variant === "primary" ? " is-primary" : ""}">${escapeHtml(row.cta)}</span>
               </button>`
               )
               .join("")}
           </div>`
        : ""
    }
  </section>`;

const practiceCard = ({ lecture, practice }) => `
  <section class="lec-card lec-card--practice" aria-labelledby="lec-card-practice">
    <div class="lec-card__head">
      <p class="lec-card__kicker" id="lec-card-practice">практика</p>
      ${practice.counter || practice.status ? `<span class="lec-card__status">${escapeHtml(practice.counter || practice.status)}</span>` : ""}
    </div>
    ${practice.title ? `<p class="lec-card__title">${escapeHtml(practice.title)}</p>` : ""}
    ${practice.meta ? `<p class="lec-card__text">${escapeHtml(practice.meta)}</p>` : ""}
    ${
      practice.track
        ? `<span class="lec-bar" aria-hidden="true"><span style="--w:${practice.track.percent}%"></span></span>`
        : ""
    }
    <p class="lec-card__note">${escapeHtml(practice.note)}</p>
    ${
      practice.action
        ? `<div class="lec-card__actions">
             <button class="${actionClass(practice.variant)}" type="button" data-action="${practice.action}" data-lecture="${lecture.id}"${primaryAttr(practice.variant)}>${escapeHtml(practice.cta)}</button>
           </div>`
        : ""
    }
  </section>`;

const examCard = ({ lecture, exam }) => `
  <section class="lec-card lec-card--exam${exam.mode === "locked-by-lecture" || exam.mode === "locked-by-data" ? " is-locked" : ""}" aria-labelledby="lec-card-exam">
    <div class="lec-card__head">
      <p class="lec-card__kicker" id="lec-card-exam">экзамен</p>
      <span class="lec-card__status">${escapeHtml(exam.status)}</span>
    </div>
    <p class="lec-card__text">${escapeHtml(exam.text)}</p>
    ${exam.now ? `<p class="lec-card__note">${escapeHtml(exam.now)}</p>` : ""}
    ${
      exam.action === "lecture-lock"
        ? `<div class="lec-card__actions">
             <button class="${actionClass(exam.variant)}" type="button" data-action="lecture-lock" data-lock="${exam.lock}" data-lecture="${lecture.id}" aria-haspopup="dialog" aria-describedby="lec-exam-reason"${primaryAttr(exam.variant)}>${escapeHtml(exam.cta)}</button>
           </div>
           <span class="sr-only" id="lec-exam-reason">${escapeHtml(exam.text)}</span>`
        : exam.action
          ? `<div class="lec-card__actions">
               <button class="${actionClass(exam.variant)}" type="button" data-action="${exam.action}" data-lecture="${lecture.id}"${primaryAttr(exam.variant)}>${escapeHtml(exam.cta)}</button>
             </div>`
          : ""
    }
  </section>`;

export const renderLecture = ({ app, state }) => {
  const id = Number(state.lectureId);
  /* #126: если все карточки уже done, read восстанавливается идемпотентно
     (страховка от сбоя записи/старого кэша); лоадер этого не делает. */
  ensureLectureRead(id);
  const lectures = lectureStates();
  const lecture = lectures.find((item) => item.id === id) || lectureState(state.lectureId);
  const prev =
    Number.isInteger(lecture.id) && lecture.id > 0
      ? lectures.find((item) => item.id === lecture.id - 1) || null
      : null;
  const nextId = nextLectureId(lecture.id);
  const next =
    nextId === null ? null : lectures.find((item) => item.id === nextId) || null;
  const content = LECTURES.find((item) => item.id === lecture.id) || null;
  const block = blockForLecture(lecture.id);
  const blockStat = block ? blockState(block.id) : null;
  const blockNext = block
    ? { id: block.id, title: block.title, unlocked: Boolean(blockStat && blockStat.unlocked) }
    : null;

  const theory = theoryByLecture(lecture.id) ? theoryStats(lecture.id, loadTheory()) : null;
  const model = buildLectureModel({ lecture, prev, content, block: blockNext, next, theory });
  const { summary, topics, practice, exam } = model;

  /* Закрытая лекция: мета без времени чтения (AC-06). */
  const stat = model.unlocked
    ? `<span class="lec-stat__state">${escapeHtml(model.status)}</span>
       <span aria-hidden="true">·</span>
       <span>${escapeHtml(model.stat.topicsLabel)}</span>
       <span aria-hidden="true">·</span>
       <span>${model.stat.readMinutes} мин чтения</span>`
    : `<span class="lec-stat__state">${escapeHtml(model.status)}</span>
       <span aria-hidden="true">·</span>
       <span>${escapeHtml(model.stat.topicsLabel)}</span>`;

  app.innerHTML = `
    <section class="lecture-screen">
      ${brandlineHtml()}
      <header class="lec-head">
        <p class="lec-kicker">${escapeHtml(model.kicker)}</p>
        <h1 class="lec-title" tabindex="-1" data-screen-focus>${escapeHtml(model.title)}</h1>
        ${model.lead ? `<p class="lec-lead">${escapeHtml(model.lead)}</p>` : ""}
        <p class="lec-stat">${stat}</p>
        <div class="lec-route" role="img" aria-label="${escapeHtml(model.route.aria)}">${routeHtml(model.route)}</div>
      </header>

      ${
        model.lock
          ? `<button class="lec-lock" type="button" data-action="lecture-lock" data-lecture="${lecture.id}" aria-haspopup="dialog">
               <span class="lec-lock__title">${escapeHtml(model.lock.title)}</span>
               <span class="lec-lock__text">${escapeHtml(model.lock.text)}</span>
               <span class="lec-lock__action">Как открыть →</span>
             </button>`
          : ""
      }

      ${summaryCard({ lecture, summary })}
      ${topicsCard({ lecture, topics })}
      ${practiceCard({ lecture, practice })}
      ${examCard({ lecture, exam })}

      ${
        model.next
          ? `<button class="lec-next" type="button" data-action="${model.next.action}" ${
              model.next.lecture !== undefined
                ? `data-lecture="${model.next.lecture}"`
                : `data-block="${escapeHtml(model.next.block)}"`
            }${primaryAttr(model.next.variant)}>
               <span>${escapeHtml(model.next.label.replace(/ →$/, ""))}</span>
               <span aria-hidden="true">→</span>
             </button>`
          : ""
      }
    </section>
  `;
};

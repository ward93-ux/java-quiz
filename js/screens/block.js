/* Экран практического блока: locked-состояние и сам блок с задачами.
   Блок — отдельная сущность после лекции: без номера лекции, со своим
   прогрессом по обязательным и необязательным задачам. */

import { PRACTICE_BLOCKS, blockById } from "../practice-blocks.js?v=0.217";
import { blockState } from "../practice-state.js?v=0.217";
import { PASS_PERCENT } from "../lecture-state.js?v=0.217";
import { loadExamBest } from "../storage.js?v=0.217";
import { escapeHtml, plural } from "../util.js?v=0.217";
import { chevronIcon } from "../icons.js?v=0.217";

const KEYWORD_TERMS = new Set(["static", "return", "int", "double", "void", "class", "main", "public", "new", "Math"]);

const formatInline = (text) =>
  escapeHtml(text).replace(/`([^`]+)`/g, (match, token) => {
    const keyword = KEYWORD_TERMS.has(token);
    return `<code${keyword ? ' class="is-keyword"' : ""}>${token}</code>`;
  });

const formatTaskText = (text) =>
  formatInline(text)
    .split("\n\n")
    .map((paragraph) => `<p>${paragraph}</p>`)
    .join("");

const stripTaskPrefix = (text) =>
  String(text || "").replace(/^(Лекция\s+\d+\.|Первая практика\.)\s*/i, "");

const taskDifficulty = (task) => Math.min(3, Math.max(1, Number(task.difficulty) || 1));

const difficultyHtml = (task) => {
  const level = taskDifficulty(task);
  const names = { 1: "просто", 2: "средне", 3: "сложно" };
  const dots = Array.from({ length: 3 }, (_, index) =>
    `<span class="difficulty__dot${index < level ? " is-on" : ""}"></span>`
  ).join("");
  return `<span class="difficulty" aria-label="Сложность: ${names[level]}">${dots}<span class="difficulty__label">${names[level]}</span></span>`;
};

const statusChip = (stat) => {
  if (stat.preview) return '<span class="lecture-status lecture-status--preview">просмотр</span>';
  if (stat.status === "locked") return '<span class="lecture-status lecture-status--locked">закрыта</span>';
  if (stat.status === "done" || stat.status === "accepted") {
    return `<span class="lecture-status lecture-status--done">${stat.status === "done" ? "пройдена" : "засчитана"}</span>`;
  }
  return `<span class="lecture-status">${stat.status === "in-progress" ? "в процессе" : "открыта"}</span>`;
};

const blockMeta = (stat) =>
  `${stat.total} ${plural(stat.total, "задача", "задачи", "задач")} · ${stat.requiredTotal} обязательных · ${stat.optionalTotal} необязательных`;

const noteFor = (stat) => {
  if (stat.status === "accepted") {
    return {
      text: `Обязательные закрыты — блок засчитан. Необязательные не влияют на закрытие, можно вернуться в любой момент: осталось ${stat.optionalRemaining} необязательных.`,
      variant: "accepted",
    };
  }
  if (stat.status === "done") return { text: `Все ${stat.total} задач решены — блок пройден.`, variant: "done" };
  const left = stat.requiredTotal - stat.requiredSolved;
  if (stat.status === "in-progress") {
    return { text: `До закрытия блока осталось ${left} обязательных.`, variant: "" };
  }
  return { text: "Начни с обязательных — они закрывают блок.", variant: "" };
};

const taskRow = (block, task, index, stat) => {
  const required = task.required !== false;
  const solved = Boolean(task.solved);
  const attention = !required && stat.status === "accepted" && !solved;
  const description = stripTaskPrefix((task.description || "").split("\n")[0]);
  const number = String(index + 1).padStart(2, "0");
  return `
    <button class="task-row${solved ? " task-row--solved" : ""}${required ? "" : " task-row--optional"}${attention ? " is-attention" : ""}"
      data-action="open-task" data-task="${task.id}" data-block="${block.id}" type="button"
      aria-label="Задача ${index + 1} из ${stat.total}, ${required ? "обязательная" : "необязательная, на закрытие не влияет"}, ${solved ? "решено" : "не решено"}, открыть">
      <span class="task-row__num">${number}</span>
      <span class="task-row__body">
        <span class="task-row__title">${escapeHtml(task.title)}
          <span class="task-row__req${required ? "" : " task-row__req--optional"}">${required ? "обязательная" : "по желанию"}</span>
          ${solved ? '<span class="task-row__done">решено</span>' : ""}
        </span>
        <span class="task-row__desc">${formatTaskText(description)}</span>
        <span class="task-row__meta">${difficultyHtml(task)}<span>~${task.minutes || 8} мин</span></span>
      </span>
      <span class="task-row__arrow">→</span>
    </button>`;
};

const progressRows = (stat) => {
  const rows = [];
  if (stat.requiredTotal > 0) {
    const percent = Math.round((stat.requiredSolved / stat.requiredTotal) * 100);
    rows.push(`
      <div class="block-progress__row">
        <span class="block-progress__top">
          <span class="block-progress__label">Обязательные</span>
          <span class="block-progress__value">${stat.requiredSolved} / ${stat.requiredTotal}</span>
        </span>
        <span class="block-progress__bar" aria-hidden="true"><span style="--w:${percent}%"></span></span>
      </div>`);
  }
  if (stat.optionalTotal > 0) {
    const percent = Math.round((stat.optionalSolved / stat.optionalTotal) * 100);
    rows.push(`
      <div class="block-progress__row block-progress__row--optional">
        <span class="block-progress__top">
          <span class="block-progress__label">По желанию</span>
          <span class="block-progress__value">${stat.optionalSolved} / ${stat.optionalTotal}</span>
        </span>
        <span class="block-progress__bar" aria-hidden="true"><span style="--w:${percent}%"></span></span>
      </div>`);
  }
  return rows.join("");
};

const refreshHtml = (stat) => {
  if (!stat.refresh.length) return "";
  const rows = stat.refresh
    .map(
      (item) => `
        <div class="block-refresh__item">
          <div class="block-refresh__term">${formatInline(item.heading)}</div>
          <div class="block-refresh__text">${formatTaskText(item.text)}</div>
        </div>`
    )
    .join("");
  return `
    <details class="block-refresh">
      <summary class="block-refresh__summary">
        <span>Освежить память · ${stat.refresh.length} ${plural(stat.refresh.length, "правило", "правила", "правил")}</span>
        ${chevronIcon("block-refresh__chevron")}
      </summary>
      <div class="block-refresh__body">${rows}</div>
    </details>`;
};

const lockedHtml = (block, stat) => {
  const best = Number(loadExamBest()[block.unlock.lectureId]) || 0;
  const percent = Number(block.unlock.percent) || PASS_PERCENT;
  const attempt =
    best > 0 && best < percent
      ? ` Твой лучший результат: ${best} % — до порога не хватает ${percent - best} %.`
      : "";
  return `
    <div class="lecture-locked">
      Практика откроется после успешной сдачи экзамена лекции ${block.unlock.lectureId + 1} — порог ${percent} %.${attempt}
      Экзамен доступен, когда конспект прочитан и все темы лекции ${block.unlock.lectureId + 1} пройдены.
    </div>
    <button class="btn btn--primary block-next" data-action="open-lecture" data-lecture="${block.unlock.lectureId}" type="button">
      К лекции ${block.unlock.lectureId + 1} →
    </button>`;
};

export const renderBlock = ({ app, state, announce }) => {
  const block = blockById(state.practiceBlock) || PRACTICE_BLOCKS[0];
  if (!block) {
    app.innerHTML = '<div class="lecture-locked">Практический блок не найден.</div>';
    return;
  }

  const preview = state.previewBlock === block.id;
  const stat = blockState(block.id, undefined, preview) || blockState(PRACTICE_BLOCKS[0].id);
  const note = noteFor(stat);
  const requiredTasks = stat.tasks.filter((task) => task.required !== false);
  const optionalTasks = stat.tasks.filter((task) => task.required === false);
  const requiredRows = requiredTasks
    .map((task) => taskRow(block, task, stat.tasks.indexOf(task), stat))
    .join("");
  const optionalRows = optionalTasks
    .map((task) => taskRow(block, task, stat.tasks.indexOf(task), stat))
    .join("");

  app.innerHTML = `
    <section class="block-screen">
      <header class="lecture-head">
        <p class="lecture-kicker">Практика · после лекции ${block.afterLectureId + 1}</p>
        <h1 class="lecture-title">${escapeHtml(block.title)}</h1>
        <p class="lecture-desc">${escapeHtml(block.subtitle)}</p>
        <div class="lecture-meta">
          ${statusChip(stat)}
          <span>${blockMeta(stat)}</span>
        </div>
      </header>

      ${
        preview
          ? '<p class="preview-note" role="note">Режим просмотра: прогресс не сохраняется. Задачи можно открыть и проверить, но результат не попадёт в статистику и облако.</p>'
          : ""
      }

      ${
        stat.unlocked
          ? `
      <section class="block-progress${stat.complete ? " block-progress--complete" : ""}" aria-label="Прогресс блока">
        ${progressRows(stat)}
        <p class="block-note${note.variant ? ` block-note--${note.variant}` : ""}" role="note">${escapeHtml(note.text)}</p>
      </section>

      ${refreshHtml(stat)}

      ${
        requiredTasks.length
          ? `<section class="block-group">
               <h2 class="section-title section-title--solo"><span>Обязательные</span><span>${stat.requiredSolved} / ${stat.requiredTotal}</span></h2>
               <p class="task-list__note">Эти задачи закрывают блок — нужно решить все ${stat.requiredTotal}.</p>
               <section class="task-list">${requiredRows}</section>
             </section>`
          : ""
      }

      ${
        optionalTasks.length
          ? `<section class="block-group${stat.status === "accepted" ? " is-attention" : ""}" id="block-optional">
               <h2 class="section-title section-title--solo${stat.status === "accepted" ? " is-attention" : ""}"><span>По желанию</span><span>${stat.optionalSolved} / ${stat.optionalTotal}</span></h2>
               <p class="task-list__note">На закрытие блока не влияют — можно вернуться в любой момент.</p>
               <section class="task-list">${optionalRows}</section>
             </section>`
          : ""
      }`
          : lockedHtml(block, stat)
      }
    </section>`;

  if (stat.unlocked && state.blockFocus === "optional") {
    const target = document.getElementById("block-optional");
    if (target) {
      window.requestAnimationFrame(() => target.scrollIntoView({ block: "start", behavior: "auto" }));
    }
  }

  if (announce) announce(preview ? "Режим просмотра" : stat.unlocked ? "Практика открыта" : "Практика закрыта");
};

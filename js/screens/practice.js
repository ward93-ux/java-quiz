/* Практика кода: список задач, экран задачи и проверка решения. */

import { LESSONS } from "../data.js?v=0.188";
import { PRACTICE_TASKS, PRACTICE_LEVELS } from "../practice.js?v=0.188";
import { ALL_PRACTICE_TASKS, blockForTask } from "../practice-blocks.js?v=0.188";
import { blockState } from "../practice-state.js?v=0.188";
import { escapeHtml, plural } from "../util.js?v=0.188";
import { loadPractice, saveTaskCode, markTaskSolved, recordActivity } from "../storage.js?v=0.188";
import { runJava, checkOutput, RunnerError } from "../runner.js?v=0.188";
import { chevronIcon } from "../icons.js?v=0.188";
import { hapticError, hapticSuccess } from "../telegram.js?v=0.188";
import { renderBlock } from "./block.js?v=0.188";
import { mountTaskEditor } from "../task-editor.js?v=0.188";
import {
  diffOutput,
  summaryHtml,
  shouldShowAllButton,
  emptyMarker,
} from "../task-diff.js?v=0.188";
import { humanizeCompileError } from "../compile-hints.js?v=0.188";

export const taskById = (id) => ALL_PRACTICE_TASKS.find((task) => task.id === id);

const formatTaskText = (text) =>
  escapeHtml(text)
    .split("\n\n")
    .map((paragraph) => `<p>${paragraph.replace(/`([^`]+)`/g, "<code>$1</code>")}</p>`)
    .join("");

const describeCheck = (check) => {
  if (check.type === "exact") return check.value;
  const parts = (check.value || []).map((part) => `«${part}»`).join(", ");
  const forbidden = (check.notContains || []).map((part) => `«${part}»`).join(", ");
  return `${parts}${forbidden ? `, но без ${forbidden}` : ""}`;
};

const practiceStats = (tasks = PRACTICE_TASKS) => {
  const data = loadPractice();
  return {
    solved: tasks.filter((task) => data[task.id]?.solved).length,
    total: tasks.length,
  };
};

/* У задач блока нет номера лекции: blockForTask — единственный источник
   принадлежности, фолбэк по уровню к ним не применяется. */
const taskLecture = (task) => {
  if (!task) return null;
  if (task.lecture) return task.lecture;
  if (blockForTask(task.id)) return null;
  return task.level === 2 ? 9 : task.level === 1 ? 4 : 3;
};

const taskDifficulty = (task) => Math.min(3, Math.max(1, Number(task.difficulty) || 1));

const difficultyHtml = (task) => {
  const level = taskDifficulty(task);
  const names = { 1: "просто", 2: "средне", 3: "сложно" };
  const dots = Array.from({ length: 3 }, (_, index) =>
    `<span class="difficulty__dot${index < level ? " is-on" : ""}"></span>`
  ).join("");
  return `<span class="difficulty" aria-label="Сложность: ${names[level]}">${dots}<span class="difficulty__label">${names[level]}</span></span>`;
};

const lectureTitleFor = (lecture, tasks) => {
  const lesson = LESSONS.find((item) => item.id + 1 === lecture);
  if (lesson) return lesson.title;
  const level = PRACTICE_LEVELS.find((item) => tasks.some((task) => task.level === item.id));
  return level ? level.title : `Лекция ${lecture}`;
};

/* ---------- Редактор: единственный активный экземпляр ---------- */

let activeEditor = null;
let checkSequence = 0;
let running = false;
let lastCheck = null;
let boundContext = null;

export const getTaskEditor = () => activeEditor;

export const destroyTaskEditor = () => {
  if (activeEditor) {
    activeEditor.destroy();
    activeEditor = null;
  }
};

export const flushTaskDraft = () => {
  if (activeEditor) activeEditor.flush();
};

const markTaskCodeModified = () => Boolean(activeEditor && activeEditor.isModified());

/* ---------- Экран списка ---------- */

export const renderPractice = ({ app, state, announce }) => {
  destroyTaskEditor();
  const data = loadPractice();
  const filterLecture =
    state.practiceLecture === null || state.practiceLecture === undefined
      ? null
      : Number(state.practiceLecture);
  const filterTaskLecture = filterLecture === null ? null : filterLecture + 1;
  const visibleTasks = filterTaskLecture === null
    ? PRACTICE_TASKS
    : PRACTICE_TASKS.filter((task) => taskLecture(task) === filterTaskLecture);
  const { solved, total } = practiceStats(visibleTasks);

  const lectures = filterTaskLecture === null
    ? [...new Set(PRACTICE_TASKS.map(taskLecture))].sort((a, b) => a - b)
    : [filterTaskLecture];

  const sections = lectures
    .map((lecture) => {
      const tasks = PRACTICE_TASKS.filter((task) => taskLecture(task) === lecture);
      if (!tasks.length) return "";

      const solvedHere = tasks.filter((task) => data[task.id]?.solved).length;
      const level = PRACTICE_LEVELS.find((item) => item.id === tasks[0].level);
      const note = level ? level.requires : "";

      const items = tasks
        .map((task, index) => {
          const record = data[task.id] || {};
          const description = (task.description || "")
            .split("\n")[0]
            .replace(/^Лекция\s+\d+\.\s*/i, "");
          return `
      <button class="task-row${record.solved ? " task-row--solved" : ""}" data-action="open-task" data-task="${task.id}">
        <span class="task-row__num">${String(index + 1).padStart(2, "0")}</span>
        <span class="task-row__body">
          <span class="task-row__title">${escapeHtml(task.title)}${record.solved ? '<span class="task-row__done">решено</span>' : ""}</span>
          <span class="task-row__desc">${formatTaskText(description)}</span>
          <span class="task-row__meta">
            ${difficultyHtml(task)}
            <span>~${task.minutes || 8} мин</span>
          </span>
        </span>
        <span class="task-row__arrow">→</span>
      </button>`;
        })
        .join("");

      return `
      <h2 class="section-title"><span>Лекция ${lecture} · ${escapeHtml(lectureTitleFor(lecture, tasks))}</span><span>${solvedHere} / ${tasks.length}</span></h2>
      <p class="task-list__note">${escapeHtml(note)}</p>
      <section class="task-list">${items}</section>`;
    })
    .join("");

  app.innerHTML = `
    <div class="quiz-head">
      <span class="quiz-head__topic">${filterLecture === null ? "Практика" : `Практика · Лекция ${filterLecture + 1}`}</span>
      <span class="quiz-head__count">${solved} / ${total}</span>
    </div>

    <p class="task-list__note">${
      filterLecture === null
        ? "Задачи сгруппированы по лекциям. Пиши код прямо здесь, запускай — проверим по выводу программы."
        : "Задачи этой лекции. Пиши код прямо здесь, запускай — проверим по выводу программы."
    }</p>
    ${sections}`;
};

const blockFeedback = (block, task, stat) => {
  const required = task.required !== false;
  const requiredLeft = stat.requiredTotal - stat.requiredSolved;
  let text;
  if (stat.complete) {
    text = required
      ? `Блок закрыт: ${stat.requiredSolved} из ${stat.requiredTotal} обязательных.`
      : `Блок уже засчитан · необязательных ${stat.optionalSolved} из ${stat.optionalTotal}.`;
    if (required && stat.optionalRemaining > 0) {
      text += ` Необязательных осталось ${stat.optionalRemaining} — они не влияют на закрытие, можно вернуться в любой момент.`;
    }
  } else if (required) {
    text = `Обязательные: ${stat.requiredSolved} из ${stat.requiredTotal}. До закрытия блока — ещё ${requiredLeft} ${plural(
      requiredLeft,
      "задача",
      "задачи",
      "задач"
    )}.`;
  } else {
    text = `Необязательные: ${stat.optionalSolved} из ${stat.optionalTotal}. До закрытия блока нужно ещё ${requiredLeft} обязательных.`;
  }

  return {
    text,
    button: `<button class="btn" data-action="open-practice-block" data-block="${block.id}"${
      stat.complete && stat.optionalRemaining > 0 ? ' data-focus="optional"' : ""
    } type="button">К практике →</button>`,
  };
};

/* ---------- Шапка задачи ---------- */

const blockPanelNote = (text) =>
  String(text || "").replace(/^Обязательные:\s*\d+\s*из\s*\d+\.\s*/, "");

const blockPanelHtml = (block, required, stat) => {
  const done = Math.max(0, Math.min(stat.requiredTotal, stat.requiredSolved));
  const segments = Array.from({ length: Math.min(6, stat.requiredTotal) }, (_, index) =>
    `<i class="${index < done ? "is-done" : ""}"></i>`
  ).join("");
  const feedback = blockFeedback(block, { required }, stat);
  return `
    <div class="block-panel">
      <div class="block-panel__row">
        <span class="block-panel__label">Обязательные</span>
        <span class="block-panel__value">${stat.requiredSolved} / ${stat.requiredTotal}</span>
      </div>
      <div class="block-panel__seg">${segments}</div>
      <p class="block-panel__note">${escapeHtml(blockPanelNote(feedback.text))}</p>
    </div>`;
};

const kickerFor = (task, block) => {
  if (block) {
    const number = block.tasks.findIndex((item) => item.id === task.id) + 1;
    return `${block.title} · Задача ${number} из ${block.tasks.length}`;
  }
  const level = PRACTICE_LEVELS.find((item) => item.id === task.level);
  return `Практика · ${level ? level.title : "задача"}`;
};

const pageLines = (task) => String(task.description || "").replace(/^(Лекция\s+\d+\.|Первая практика\.)\s*/i, "");

/* ---------- Экран задачи ---------- */

export const renderTask = ({ app, state, announce }) => {
  const task = taskById(state.practiceId);
  if (!task) {
    renderPractice({ app, state, announce });
    return;
  }

  /* Предыдущий редактор уничтожаем до пересборки разметки: draft уже
     сохранён, обработчики сняты, is-code-mode и --vvh сняты. */
  destroyTaskEditor();
  /* инвалидируем возможный ответ прошлой проверки: новый экран её не ждёт */
  checkSequence += 1;
  running = false;
  lastCheck = null;

  const block = blockForTask(task.id);
  const preview = Boolean(block && state.previewBlock === block.id);
  if (block && !preview && !blockState(block.id).unlocked) {
    /* guard: заблокированный блок нельзя открыть через историю или сохранённое
       состояние — вместо задачи показываем locked-экран блока */
    state.screen = "block";
    state.practiceBlock = block.id;
    state.practiceId = null;
    state.returnBlock = null;
    renderBlock({ app, state, announce });
    return;
  }

  const data = loadPractice();
  const record = data[task.id] || {};
  const level = PRACTICE_LEVELS.find((item) => item.id === task.level);
  const hints = task.hints || [];
  const showAllHints = task.level === 0;
  const shown = showAllHints ? hints.length : Math.min(state.hintsShown, hints.length);
  const stat = block ? blockState(block.id, undefined, preview) : null;
  const required = task.required !== false;
  const title = task.title;
  const description = pageLines(task);

  const hintsHtml = hints.length
    ? `<details class="hints">
         <summary class="hints__summary">
           <span>Подсказки${showAllHints ? ` (${hints.length})` : ` (${shown}/${hints.length})`}</span>
           ${chevronIcon()}
         </summary>
         <div class="hints__body">
           ${hints.slice(0, shown).map((hint) => `<div class="hint">${formatTaskText(hint)}</div>`).join("")}
           ${shown < hints.length ? `<button class="btn hints__more" data-action="show-hint">Следующая подсказка</button>` : ""}
         </div>
       </details>`
    : "";

  const reqChip = block
    ? `<span class="task-chip task-chip--req${required ? "" : " task-chip--optional"}">${required ? "обязательная" : "по желанию"}</span>`
    : "";
  const solvedChip = record.solved ? '<span class="task-chip task-chip--done">решено</span>' : "";
  const panel = block && stat ? blockPanelHtml(block, required, stat) : "";
  const metaChips = [
    `<span class="task-chip">${["просто", "средне", "сложно"][taskDifficulty(task) - 1]}</span>`,
    `<span class="task-chip">~${task.minutes || 8} мин</span>`,
    level ? `<span class="task-chip">${escapeHtml(level.requires)}</span>` : "",
  ]
    .filter(Boolean)
    .join("");

  const conditionHtml = `<div class="task-desc cond">${formatTaskText(description)}</div>`;

  app.innerHTML = `
    <section class="task-view">
      <header class="task-head">
        <p class="task-kicker">${escapeHtml(kickerFor(task, block))}</p>
        <div class="task-head__row">
          <h1 class="task-title">${escapeHtml(title)}</h1>
          <div class="task-head__chips">${reqChip}${solvedChip}</div>
        </div>
        ${conditionHtml}
        <div class="task-meta">${metaChips}</div>
        ${panel}
        ${preview ? '<p class="preview-note" role="note">Режим просмотра: решение и прогресс не сохраняются.</p>' : ""}
      </header>

      <div class="ctx" hidden>
        <span class="ctx__t">${escapeHtml(title)}</span>
        <button class="ctx__u" type="button" data-action="toggle-cond" aria-expanded="false" aria-controls="task-cond-code">Условие ▸</button>
      </div>
      <div class="cond cond--code" id="task-cond-code" hidden>${formatTaskText(description)}</div>

      ${hintsHtml}

      <section class="task-editor">
        <div class="edhead">
          <span>Код</span>
          <button class="task-link" type="button" data-action="reset-task">Сбросить код</button>
          <button class="switch" type="button" role="switch" aria-checked="true" data-action="toggle-wrap">
            <span class="sw" aria-hidden="true"><i></i></span>Перенос строк
          </button>
        </div>
        <div class="code-editor"
             contenteditable="true"
             role="textbox"
             aria-multiline="true"
             aria-label="Код решения"
             spellcheck="false"
             autocapitalize="off"
             autocorrect="off"
             autocomplete="off"
             data-wrap="on"
             tabindex="0"></div>
        <div class="ed-fade" aria-hidden="true"></div>
        <span class="edge__arrow" aria-hidden="true">→</span>
      </section>

      <p class="wrapnote" hidden>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01" stroke-width="1.7" stroke-linecap="round"/></svg>
        <span>Длинная строка переносится, Enter нажимать не нужно.</span>
      </p>

      <div id="task-result" class="task-result" aria-live="polite" tabindex="-1"></div>

      <div class="task-dock">
        <div class="ins" role="toolbar" aria-label="Вставка символов">
          <button class="ins__k ins__k--tab" type="button" data-ins="tab" aria-label="Вставить Tab (4 пробела)">Tab</button>
          <button class="ins__k" type="button" data-ins="{" aria-label="Вставить {">{</button>
          <button class="ins__k" type="button" data-ins="}" aria-label="Вставить }">}</button>
          <button class="ins__k" type="button" data-ins="(" aria-label="Вставить (">(</button>
          <button class="ins__k" type="button" data-ins=")" aria-label="Вставить )">)</button>
          <button class="ins__k" type="button" data-ins="&quot;" aria-label="Вставить &quot;">"</button>
          <button class="ins__k" type="button" data-ins=";" aria-label="Вставить ;">;</button>
          <button class="ins__k" type="button" data-ins="eol" aria-label="В конец строки">→|</button>
          <span class="ins__more" aria-hidden="true">→</span>
        </div>
        <div class="actionbar" id="task-actions"></div>
      </div>
    </section>`;

  const view = app.querySelector(".task-view");
  boundContext = { task, block, preview, stat };
  activeEditor = mountTaskEditor({
    view,
    task,
    preview,
    initialValue: record.code || task.starter,
    starter: task.starter,
    save: preview ? null : (code) => saveTaskCode(task.id, code),
  });
  renderActions("default", boundContext);
};

/* ---------- Панель действий ---------- */

const secondary = (action, label, data = "") =>
  `<button class="btn btn--secondary" type="button" data-action="${action}"${data}>${label}</button>`;
const primary = (action, label, data = "") =>
  `<button class="btn btn--primary" type="button" data-action="${action}"${data}>${label}</button>`;

const renderActions = (kind, { task, block, preview, stat }) => {
  const bar = document.getElementById("task-actions");
  if (!bar) return;
  const check = primary("check-task", "Проверить");

  if (kind === "running") {
    bar.innerHTML = `<button class="btn btn--primary" type="button" disabled aria-busy="true"><span class="spin" aria-hidden="true"></span>Запускаю…</button>`;
    return;
  }
  if (kind === "wrong") {
    bar.innerHTML = `${task && task.solution ? secondary("show-solution", "Показать решение") : ""}${check}`;
    return;
  }
  if (kind === "correct-block" && block && stat) {
    const focus = stat.complete && stat.optionalRemaining > 0 ? ' data-focus="optional"' : "";
    bar.innerHTML = `${secondary("check-task", "Проверить")}${primary(
      "open-practice-block",
      "К практике →",
      ` data-block="${block.id}"${focus}`
    )}`;
    return;
  }
  bar.innerHTML = check;
};

/* ---------- Результат проверки ---------- */

const resultBox = () => document.getElementById("task-result");

const focusResult = () => {
  const box = resultBox();
  if (!box) return;
  try {
    box.focus({ preventScroll: true });
  } catch (error) {
    box.focus();
  }
};

const compileErrHtml = (message) => {
  const { text, line, original } = humanizeCompileError(message);
  const title = line ? `Ошибка компиляции · строка ${line}` : "Ошибка компиляции";
  return `
  <div class="err">
    <p class="err__title">${escapeHtml(title)}</p>
    <p class="err__text">${escapeHtml(text)}</p>
    <details class="err__more">
      <summary>Показать оригинал javac</summary>
      <pre class="err__pre">${escapeHtml(original.slice(0, 1200))}</pre>
    </details>
    <p class="err__text">Проверь точку с запятой, парность скобок и имя класса <code>Main</code>.</p>
  </div>`;
};

const errHtml = (title, message, hint) => `
  <div class="err">
    <p class="err__title">${escapeHtml(title)}</p>
    <pre class="err__pre">${escapeHtml(String(message || "").slice(0, 1200))}</pre>
    ${hint ? `<p class="err__text">Проверь точку с запятой, парность скобок и имя класса <code>Main</code>.</p>` : ""}
  </div>`;

const networkErrHtml = (message) => `
  <div class="err">
    <p class="err__title">Не удалось запустить</p>
    <p class="err__text">${escapeHtml(message)}</p>
    <p class="err__text">Можно запустить локально: скопируй код в <code>Main.java</code> и выполни <code>javac Main.java &amp;&amp; java Main</code>.</p>
  </div>`;

const codeout = (text) => `<pre class="codeout">${escapeHtml(text)}</pre>`;

const missingCodeHtml = (missingCode) =>
  missingCode.length
    ? `<p class="ftext">В коде не хватает: ${missingCode
        .map((part) => `<code>${escapeHtml(part)}</code>`)
        .join(", ")}</p>`
    : "";

const feedbackBad = (status, missingCode) => `
  <div class="feedback feedback--bad">
    <p class="feedback__status">${escapeHtml(status)}</p>
    ${missingCodeHtml(missingCode)}
  </div>`;

const ptext = (value, empty = false) =>
  `<span class="ptext${empty ? " ptext--empty" : ""}">${escapeHtml(empty ? emptyMarker : value)}</span>`;

const prow = (kind, num, tag, mark, text, empty) => `
  <div class="prow prow--${kind}">
    <span class="pnum">${num}</span>
    <span class="ptag">${tag}</span>
    <span class="pmark" aria-hidden="true">${mark}</span>
    ${ptext(text, empty)}
  </div>`;

const pairHtml = (line) =>
  `<div class="pair">${prow("exp", line.num, "ожидалось", "✓", line.exp)}${prow(
    "got",
    line.num,
    "получено",
    "✕",
    line.got,
    Boolean(line.empty)
  )}</div>`;

const diffRows = (diff, expanded) => {
  if (!expanded) {
    return diff.lines
      .map((line) => {
        if (line.type === "pair") return pairHtml(line);
        if (line.type === "miss") return prow("miss", line.num, "не хватает", "—", line.text);
        if (line.type === "extra") return prow("extra", line.num, "лишняя", "—", line.text);
        return "";
      })
      .join("");
  }

  const rows = diff.lines
    .map((line) => {
      if (line.type === "ok") {
        return `<div class="sline sline--ok"><span class="snum">${line.num}</span><span class="stext">${escapeHtml(line.text)}</span></div>`;
      }
      if (line.type === "pair") {
        return `<div class="sline sline--bad"><span class="snum">${line.num}</span><span class="stext">${escapeHtml(
          line.exp
        )}<span class="stag">ожидалось</span></span></div><div class="sline sline--bad"><span class="snum"></span><span class="stext">${escapeHtml(
          line.empty ? emptyMarker : line.got
        )}<span class="stag">получено</span></span></div>`;
      }
      if (line.type === "miss") {
        return `<div class="sline sline--miss"><span class="snum">${line.num}</span><span class="stext">${escapeHtml(
          line.text
        )}<span class="stag">не хватает</span></span></div>`;
      }
      return `<div class="sline sline--extra"><span class="snum">${line.num}</span><span class="stext">${escapeHtml(
        line.text
      )}<span class="stag">лишняя</span></span></div>`;
    })
    .join("");
  return `<div class="slist">${rows}</div>`;
};

const diffHtml = (diff, expanded) => {
  const button = shouldShowAllButton(diff)
    ? `<button class="dshow" type="button" data-action="toggle-diff" aria-expanded="${expanded ? "true" : "false"}">${
        expanded ? "Свернуть" : `Показать все ${diff.total} строк`
      }</button>`
    : "";
  return `<div class="ds">
    <p class="ds__sum">${summaryHtml(diff)}</p>
    ${diffRows(diff, expanded)}
    ${button}
  </div>`;
};

const containsAllHtml = (task, output, missingCode, outputOk) => `
  <div class="feedback feedback--bad">
    <p class="feedback__status">${outputOk ? "Почти получилось" : "Вывод не совпал"}</p>
    ${missingCodeHtml(missingCode)}
    <p class="flabel">Ожидалось</p>
    <p class="ftext">${escapeHtml(describeCheck(task.check))}</p>
    <p class="flabel">Получено</p>
    ${codeout(output)}
  </div>`;

const renderCheckResult = (model, { focus = true } = {}) => {
  const box = resultBox();
  if (!box) return;
  box.innerHTML = model.html;
  const view = document.querySelector(".task-view");
  if (view) {
    view.classList.toggle("has-wrong", model.kind === "wrong");
    view.classList.toggle("has-result", model.kind !== "pending");
  }
  if (model.actions) renderActions(model.kind, model.actions);
  lastCheck = model;
  if (focus) focusResult();
};

export const clearTaskResult = () => {
  const box = resultBox();
  if (box) box.innerHTML = "";
  const view = document.querySelector(".task-view");
  if (view) view.classList.remove("has-wrong", "has-result");
  lastCheck = null;
  if (boundContext) renderActions("default", boundContext);
};

export const toggleTaskDiff = () => {
  if (!lastCheck || !lastCheck.diff) return;
  lastCheck.expanded = !lastCheck.expanded;
  lastCheck.html = diffHtml(lastCheck.diff, lastCheck.expanded);
  renderCheckResult(lastCheck, { focus: true });
};

/* ---------- Действия над кодом ---------- */

export const applyTaskStarter = (state, { focus = true } = {}) => {
  const editor = activeEditor;
  const task = taskById(state.practiceId);
  if (!editor || !task) return false;
  const preview = Boolean(state.previewBlock && blockForTask(task.id)?.id === state.previewBlock);
  editor.setValue(task.starter, { persist: !preview, focus, caret: 0 });
  clearTaskResult();
  return true;
};

export const showTaskSolution = (state) => {
  const editor = activeEditor;
  const task = taskById(state.practiceId);
  if (!editor || !task || !task.solution) return false;
  const preview = Boolean(state.previewBlock && blockForTask(task.id)?.id === state.previewBlock);
  editor.setValue(task.solution, {
    persist: !preview,
    focus: false,
    caret: task.solution.length,
  });
  clearTaskResult();
  return true;
};

export const toggleTaskWrap = () => {
  if (activeEditor) activeEditor.toggleWrap();
};

export const toggleTaskCondition = () => {
  if (activeEditor) activeEditor.toggleCondition();
};

/* ---------- Проверка ---------- */

const updateSolvedChip = () => {
  const chips = document.querySelector(".task-head__chips");
  if (!chips || chips.querySelector(".task-chip--done")) return;
  const chip = document.createElement("span");
  chip.className = "task-chip task-chip--done";
  chip.textContent = "решено";
  chips.appendChild(chip);
};

const updateBlockPanel = (block) => {
  const panel = document.querySelector(".block-panel");
  if (!panel) return;
  const stat = blockState(block.id);
  const value = panel.querySelector(".block-panel__value");
  const segments = panel.querySelectorAll(".block-panel__seg i");
  const note = panel.querySelector(".block-panel__note");
  if (value) value.textContent = `${stat.requiredSolved} / ${stat.requiredTotal}`;
  segments.forEach((segment, index) => {
    segment.classList.toggle("is-done", index < stat.requiredSolved);
  });
  if (note) {
    const task = boundContext ? boundContext.task : null;
    const feedback = blockFeedback(block, task || {}, stat);
    note.textContent = blockPanelNote(feedback.text);
  }
};

const isCurrentCheck = (sequence, taskId) => {
  if (sequence !== checkSequence) return false;
  return Boolean(activeEditor && activeEditor.taskId === taskId && resultBox());
};

export const runTaskCheck = async ({ app, state, announce }) => {
  const task = taskById(state.practiceId);
  const editor = activeEditor;
  if (!task || !editor || running) return;
  if (!resultBox()) return;

  const block = blockForTask(task.id);
  const preview = Boolean(block && state.previewBlock === block.id);
  if (block && !preview && !blockState(block.id).unlocked) {
    announce("Практика ещё закрыта");
    renderCheckResult(
      {
        kind: "default",
        html: errHtml(
          "Практика закрыта",
          "Сначала сдай экзамен лекции 4 на 75 % — тогда блок откроется.",
          false
        ),
        actions: { task, block, preview, stat: block ? blockState(block.id) : null },
      },
      { focus: true }
    );
    return;
  }

  running = true;
  const sequence = (checkSequence += 1);

  editor.exitCodeMode();
  editor.flush();
  const code = editor.getValue();
  if (!preview) saveTaskCode(task.id, code);

  editor.setBusy(true);
  renderCheckResult(
    {
      kind: "pending",
      html: `<div class="pending" role="status" aria-busy="true"><span class="spin" aria-hidden="true"></span>Компилирую и запускаю…</div>`,
      actions: { task, block, preview, stat: block ? blockState(block.id) : null },
    },
    { focus: false }
  );
  renderActions("running", { task, block, preview, stat: block ? blockState(block.id) : null });

  try {
    const result = await runJava(code);
    if (!isCurrentCheck(sequence, task.id)) return;

    if (!result.ok) {
      hapticError();
      const title =
        result.kind === "compile"
          ? "Ошибка компиляции"
          : result.kind === "runtime"
            ? "Ошибка выполнения"
            : "Не удалось запустить";
      renderCheckResult(
        {
          kind: "default",
          html: result.kind === "compile" ? compileErrHtml(result.message) : errHtml(title, result.message, true),
          actions: { task, block, preview, stat: block ? blockState(block.id) : null },
        },
        { focus: true }
      );
      return;
    }

    const missingCode = (task.check.codeIncludes || []).filter((part) => !code.includes(part));
    const outputOk = checkOutput(result.output, task.check);

    if (outputOk && missingCode.length === 0) {
      if (!preview) {
        markTaskSolved(task.id);
        recordActivity(1);
        updateSolvedChip();
        if (block) updateBlockPanel(block);
      }
      announce(preview ? "Просмотр: результат не сохранён" : "Задача решена");
      hapticSuccess();
      const mainText = preview
        ? block
          ? "Режим просмотра: задача решена, но прогресс не сохранён. Закрой preview и пройди практику после экзамена."
          : "Режим просмотра: решение и прогресс не сохраняются."
        : block
          ? ""
          : "Задача решена и сохранена — можно идти дальше.";
      renderCheckResult(
        {
          kind: block ? "correct-block" : "default",
          html: `<div class="feedback feedback--ok">
            <p class="feedback__status"><span aria-hidden="true">✓</span> Верно</p>
            <p class="flabel">вывод программы</p>
            ${codeout(result.output.slice(0, 800))}
            ${mainText ? `<p class="ftext">${escapeHtml(mainText)}</p>` : ""}
          </div>`,
          actions: { task, block, preview, stat: block ? blockState(block.id) : null },
        },
        { focus: true }
      );
      return;
    }

    if (task.check.type === "containsAll") {
      renderCheckResult(
        {
          kind: "wrong",
          html: containsAllHtml(task, result.output, missingCode, outputOk),
          actions: { task, block, preview, stat: block ? blockState(block.id) : null },
        },
        { focus: true }
      );
      return;
    }

    const diff = diffOutput(String(task.check.value ?? ""), result.output);
    if (diff.changed + diff.missing + diff.extra === 0) {
      const status = missingCode.length ? "Почти получилось" : "Вывод не совпал";
      renderCheckResult(
        {
          kind: "wrong",
          html: feedbackBad(status, missingCode),
          actions: { task, block, preview, stat: block ? blockState(block.id) : null },
        },
        { focus: true }
      );
      return;
    }

    const model = {
      kind: "wrong",
      diff,
      expanded: false,
      actions: { task, block, preview, stat: block ? blockState(block.id) : null },
    };
    model.html = diffHtml(diff, false);
    renderCheckResult(model, { focus: true });
  } catch (error) {
    if (!isCurrentCheck(sequence, task.id)) return;
    const message =
      error instanceof RunnerError ? error.message : "Что-то пошло не так. Попробуй ещё раз.";
    renderCheckResult(
      {
        kind: "default",
        html: networkErrHtml(message),
        actions: { task, block, preview, stat: block ? blockState(block.id) : null },
      },
      { focus: true }
    );
  } finally {
    running = false;
    if (activeEditor) activeEditor.setBusy(false);
  }
};

/* Экспорт для событий: изменён ли код относительно заготовки/идёт проверка. */
export const isTaskCodeModified = () => markTaskCodeModified();
export const isTaskRunning = () => running;

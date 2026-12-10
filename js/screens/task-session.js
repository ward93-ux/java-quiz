/* Практика кода: список задач, экран задачи и проверка решения. */

import { PRACTICE_TASKS, PRACTICE_LEVELS } from "../practice.js?v=0.258";
import { ALL_PRACTICE_TASKS, blockById, blockForTask } from "../practice-blocks.js?v=0.258";
import {
  blockState,
  practiceBlockInfo,
  practiceContextLecture,
  practiceContinue,
  practiceEmptyKind,
  practiceFilterModel,
  practiceLectureTitle,
  practiceLectureUi,
  nextPracticeTask,
  practiceRowState,
  practiceReview,
  practiceSections,
  practiceStatusLine,
  practiceSummary,
  practiceTaskLecture,
  practiceReturnTarget,
  clampPracticeScroll,
  taskAssistFlags,
} from "../practice-state.js?v=0.258";
import {
  dayStart,
  isValidSrs,
  next as nextPracticeSrs,
  PRACTICE_SRS_INTERVALS,
} from "../practice-srs.js?v=0.258";
import { escapeHtml, plural, pluralTaskAcc } from "../util.js?v=0.258";
import { loadPractice, loadPracticeLast, saveTaskCode } from "../storage.js?v=0.258";
import { blockIcon, chevronIcon } from "../icons.js?v=0.258";
import { toast } from "../ui.js?v=0.258";
import { renderBlock } from "./block.js?v=0.258";
import { mountTaskEditor } from "../task-editor.js?v=0.258";
import { summaryHtml, shouldShowAllButton, emptyMarker } from "../task-diff.js?v=0.258";
import { openTaskOutput, copyTaskOutput, closeTaskOutputView } from "./task-output.js?v=0.258";
import { diffHtml } from "./task-result.js?v=0.258";
import { createTaskCheck } from "./task-check.js?v=0.258";
import {
  taskDifficulty,
  difficultyHtml,
  practiceHubHtml,
  practiceFocusInfo,
  findPracticeFocus,
  focusPracticeElement,
  capturePracticeReturn,
  restorePracticeReturn,
} from "./practice-hub.js?v=0.258";


/* task-session: экран задачи, редактор, действия, проверка и выходы. */
export const taskById = (id) => ALL_PRACTICE_TASKS.find((task) => task.id === id);

let taskViewState = null;

const nextTaskTarget = (task, block = null) => {
  if (!task || !taskViewState) return null;
  return nextPracticeTask({
    task,
    state: taskViewState,
    practice: loadPractice(),
    blockId: block ? block.id : null,
  });
};

/* ---------- Правила успеха/провала повтора (§7.1–7.4) ----------
   Чистые планы: storage пишет только то, что решил экран, а тесты проверяют
   матрицу «чистый / подсказка / решение / блок / preview» без DOM и сети. */

const recordHasSrs = (record) =>
  Boolean(record) && record.solved === true && isValidSrs(record.srs);

const dueDateLabel = (time) =>
  new Date(time).toLocaleDateString("ru-RU", { day: "numeric", month: "long" });

const intervalDays = (step) =>
  PRACTICE_SRS_INTERVALS[
    Math.min(Math.max(Number(step) || 1, 1) - 1, PRACTICE_SRS_INTERVALS.length - 1)
  ];

const srsSuccessToast = (previous, now) => {
  const today = dayStart(now);
  if (isValidSrs(previous) && previous.due > today) {
    return `Повтор по плану — ${dueDateLabel(previous.due)}`;
  }
  const next = nextPracticeSrs(previous, true, now);
  if (next.step <= 1) return "Засчитано. Повтор через 3 дня";
  const days = intervalDays(next.step);
  return `Повтор через ${days} ${plural(days, "день", "дня", "дней")}`;
};

export const practiceSuccessPlan = ({
  record = {},
  hasBlock = false,
  preview = false,
  hintsShown = 0,
  solutionShown = false,
  now = Date.now(),
} = {}) => {
  if (preview) {
    return {
      write: false,
      counted: false,
      mode: "preview",
      toast: "Просмотр: результат не сохранён",
      statusText: "Верно",
      mainText: hasBlock
        ? "Режим просмотра: задача решена, но прогресс не сохранён. Закрой preview и пройди практику после экзамена."
        : "Режим просмотра: решение и прогресс не сохраняются.",
    };
  }

  /* Блок живёт вне SRS: успех закрывает задачу, но подсказка его не отменяет. */
  if (hasBlock) {
    return {
      write: true,
      counted: true,
      mode: "block",
      toast: "Задача решена",
      statusText: "Верно",
      mainText: "",
    };
  }

  const hasSrs = recordHasSrs(record);
  const assisted = Number(hintsShown) > 0 || solutionShown === true;

  if (assisted) {
    if (hasSrs) {
      return {
        write: true,
        counted: false,
        mode: "assisted",
        toast: "Повтор не засчитан",
        /* При показанном решении пояснение уже в .task-assist-note,
           результат остаётся обычным «Верно» (§7.2). */
        statusText: solutionShown ? "Верно" : "Повтор не засчитан",
        mainText: solutionShown
          ? ""
          : "Повтор засчитывается только успешным запуском без подсказки.",
      };
    }
    return {
      write: true,
      counted: false,
      mode: "assisted",
      toast: "Задача решена",
      statusText: "Верно",
      mainText:
        "Задача решена, но повтор не запланирован: была подсказка или показано решение.",
    };
  }

  return {
    write: true,
    counted: true,
    mode: "clean",
    toast: srsSuccessToast(record.srs, now),
    statusText: "Верно",
    mainText: "Задача решена и сохранена — можно идти дальше.",
  };
};

/* Провал засчитывается только на повторe с наступившим due; ошибка раннера,
   preview и задачи блока сюда не попадают (§7.4). */
export const practiceRepeatFailurePlan = ({
  record = {},
  hasBlock = false,
  preview = false,
  now = Date.now(),
} = {}) => {
  if (preview || hasBlock) return null;
  if (!recordHasSrs(record)) return null;
  if (record.srs.due > dayStart(now)) return null;
  return { toast: "Повторить завтра" };
};

/* Пояснение «Повтор не засчитан» — только на задаче с валидным srs и
   показанным решением; без srs / в preview его нет (AC-42, AC-44). */
export const shouldShowTaskAssistNote = ({
  record = {},
  solutionShown = false,
  preview = false,
} = {}) => !preview && solutionShown === true && recordHasSrs(record);

export const practiceAssistNoteHtml = () => `
  <div class="task-assist-note" role="note">
    <p class="task-assist-note__status">Повтор не засчитан</p>
    <p class="task-assist-note__text">Повтор засчитывается только успешным запуском без подсказки.</p>
    <button class="task-assist-note__button" type="button" data-action="hide-solution">Скрыть и попробовать</button>
  </div>`;

const formatTaskText = (text) =>
  escapeHtml(text)
    .split("\n\n")
    .map((paragraph) => `<p>${paragraph.replace(/`([^`]+)`/g, "<code>$1</code>")}</p>`)
    .join("");

/* ---------- Хаб практики ----------
   Числа и состояния считает practice-state.js; здесь только разметка.
   Чипы и «Продолжить» выставляют data-action, обработчик — в events.js.
   history/scroll/фокус фильтра — этап навигации (§3.5 ТЗ). */

/* ---------- Редактор: единственный активный экземпляр ---------- */

let activeEditor = null;
let checkSequence = 0;
let running = false;
let lastCheck = null;
let boundContext = null;

export const getTaskEditor = () => activeEditor;

export const collapseTaskEditor = () => {
  const editor = getTaskEditor();
  return editor && typeof editor.collapse === "function" ? editor.collapse() : false;
};

export const destroyTaskEditor = () => {
  closeTaskOutputView({ restoreFocus: false });
  if (activeEditor) {
    activeEditor.destroy();
    activeEditor = null;
  }
};

export const flushTaskDraft = () => {
  if (activeEditor) activeEditor.flush();
};

const markTaskCodeModified = () => Boolean(activeEditor && activeEditor.isModified());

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

/* ---------- Пояснение «Повтор не засчитан» ---------- */

const removeAssistNote = () => {
  const note = document.querySelector(".task-assist-note");
  if (note) note.remove();
};

const mountAssistNote = () => {
  if (document.querySelector(".task-assist-note")) return;
  const view = document.querySelector(".task-view");
  const editor = view && view.querySelector(".task-editor");
  if (!editor) return;
  editor.insertAdjacentHTML("beforebegin", practiceAssistNoteHtml());
};

/* ---------- Экран задачи ---------- */

let taskFallback = null;
export const setTaskFallback = (fn) => { taskFallback = fn; };

export const renderTask = ({ app, state, announce }) => {
  const task = taskById(state.practiceId);
  if (!task) {
    if (taskFallback) taskFallback({ app, state, announce });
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
  const assist = taskAssistFlags(state, task.id);
  const level = PRACTICE_LEVELS.find((item) => item.id === task.level);
  const hints = task.hints || [];
  const showAllHints = task.level === 0;
  const shown = showAllHints ? hints.length : Math.min(assist.hintsShown, hints.length);
  const stat = block ? blockState(block.id, undefined, preview) : null;
  const required = task.required !== false;
  const title = task.title;
  const description = pageLines(task);
  /* Показанное решение не пишется черновиком и даёт пояснение только там,
     где есть что не засчитывать — на задаче с валидным srs (§7.2). */
  const solutionShown = assist.solutionShown && !preview;
  const assistNote = shouldShowTaskAssistNote({
    record,
    solutionShown: assist.solutionShown,
    preview,
  })
    ? practiceAssistNoteHtml()
    : "";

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

      <div class="cond cond--code" id="task-cond-code" hidden><button class="cond__close" type="button" data-action="toggle-cond" aria-label="Закрыть условие">×</button>${formatTaskText(description)}</div>

      ${hintsHtml}

      ${assistNote}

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

      <div class="task-console" id="task-console" hidden>
        <div class="task-console__row">
          <span class="task-console__icon" aria-hidden="true"></span>
          <span class="task-console__text"><b id="task-console-title"></b><span id="task-console-sub"></span></span>
          <span class="task-console__actions" id="task-console-actions"></span>
          <button class="task-console__chev" type="button" data-action="toggle-task-console"
            aria-expanded="true" aria-controls="task-console-body" aria-label="Свернуть результат">⌃</button>
        </div>
        <div class="task-console__body" id="task-console-body">
          <div class="task-console__head" id="task-console-head">
            <button class="task-console__exit" type="button" data-action="exit-task" id="task-console-exit">
              <span aria-hidden="true">←</span> <span id="task-console-exit-label">К практике</span>
            </button>
            <span class="task-console__label" id="task-console-label">Вывод программы</span>
          </div>
          <div id="task-result" class="task-result" aria-live="polite" tabindex="-1"></div>
        </div>
      </div>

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

      <div class="task-output" id="task-output" role="dialog" aria-modal="true" aria-labelledby="task-output-title" hidden>
        <header class="task-output__head">
          <b id="task-output-title">Вывод</b>
          <span class="task-output__meta" id="task-output-meta"></span>
          <button class="task-output__close" type="button" data-action="close-task-output" aria-label="Закрыть вывод">×</button>
        </header>
        <div class="task-output__body" id="task-output-body"></div>
        <footer class="task-output__foot">
          <button class="btn btn--secondary" type="button" data-action="copy-task-output">Копировать</button>
          <button class="btn btn--primary" type="button" data-action="close-task-output">К коду</button>
        </footer>
      </div>
    </section>`;

  const view = app.querySelector(".task-view");
  taskViewState = state;
  boundContext = { task, block, preview, stat };
  activeEditor = mountTaskEditor({
    view,
    task,
    preview,
    initialValue: record.code || task.starter,
    starter: task.starter,
    save: preview ? null : (code) => saveTaskCode(task.id, code),
    onValueChange: () => markTaskResultStale(),
  });
  /* Возврат в задачу с показанным решением (AC-75 сбрасывает флаг, но
     show-hint/облако перерисовывают экран без сброса): редактор сразу
     в режиме solutionPreview, черновик не затирается. */
  if (activeEditor && solutionShown && task.solution) activeEditor.setSolution(task.solution);
  renderActions("default", boundContext);
};

/* ---------- Панель действий ---------- */

const secondary = (action, label, data = "") =>
  `<button class="btn btn--secondary" type="button" data-action="${action}"${data}>${label}</button>`;
const primary = (action, label, data = "") =>
  `<button class="btn btn--primary" type="button" data-action="${action}"${data}>${label}</button>`;

const renderActions = (kind, { task, block, preview, stat, errorLine }, { console: inConsole = false } = {}) => {
  const contextLine = errorLine;
  const bar = document.getElementById(inConsole ? "task-console-actions" : "task-actions");
  if (!bar) return;
  const check = primary("check-task", "Проверить");

  if (kind === "running" || kind === "pending") {
    bar.innerHTML = `<button class="btn btn--primary" type="button" disabled aria-busy="true"><span class="spin" aria-hidden="true"></span>Запускаю…</button>`;
    return;
  }
  if (kind === "wrong") {
    bar.innerHTML = `${primary("close-task-console", "К коду →")}${secondary("check-task", "Проверить")}`;
    return;
  }
  if (kind === "error") {
    const line = Number(contextLine);
    const label = Number.isFinite(line) && line > 0 ? `К строке ${line} →` : "К коду →";
    const data = Number.isFinite(line) && line > 0 ? ` data-line="${line}"` : "";
    bar.innerHTML = `${primary("focus-task-code", label, data)}${secondary("check-task", "Проверить")}`;
    return;
  }
  if (kind === "stale") {
    bar.innerHTML = check;
    return;
  }
  if (kind === "correct" || (kind === "correct-block" && block && stat)) {
    const next = nextTaskTarget(task, block);
    if (kind === "correct") {
      const nextButton = next
        ? primary(
            "next-task",
            "Дальше →",
            ` data-task="${next.taskId}"${next.lecture !== null ? ` data-lecture="${next.lecture}"` : ""}`
          )
        : taskViewState && taskViewState.returnLecture !== null && taskViewState.returnLecture !== undefined
          ? primary("open-lecture", "К лекции →", ` data-lecture="${taskViewState.returnLecture}"`)
          : primary("open-practice", "К практике →");
      bar.innerHTML = `${nextButton}${secondary("check-task", "Проверить")}`;
      return;
    }
    const focus = stat.complete && stat.optionalRemaining > 0 ? ' data-focus="optional"' : "";
    const nextButton = next
      ? primary(
          "next-task",
          "Дальше →",
          ` data-task="${next.taskId}" data-block="${next.blockId}"`
        )
      : primary("open-practice-block", "К практике →", ` data-block="${block.id}"${focus}`);
    bar.innerHTML = `${secondary("check-task", "Проверить")}${nextButton}`;
    return;
  }
  bar.innerHTML = check;
};

/* ---------- Результат проверки ---------- */

const resultBox = () => document.getElementById("task-result");

const scrollResultIntoView = () => {
  const box = document.getElementById("task-console") || resultBox();
  if (!box || typeof box.scrollIntoView !== "function") return;
  /* После проверки пользователь должен увидеть строку статуса и панель. */
  window.requestAnimationFrame(() => {
    box.scrollIntoView({ block: "start" });
  });
};

const focusResult = () => {
  const box = resultBox();
  if (!box) return;
  try {
    box.focus({ preventScroll: true });
  } catch (error) {
    box.focus();
  }
};

const consoleExitLabel = (model) => {
  const actions = model && model.actions;
  if (actions && actions.block) return "К задачам";
  if (taskViewState && taskViewState.returnLecture !== null && taskViewState.returnLecture !== undefined) {
    return "К лекции";
  }
  return "К практике";
};

const consoleExitHidden = (model) => {
  if (!model || (model.kind !== "correct" && model.kind !== "correct-block")) return false;
  return !nextTaskTarget(model.actions && model.actions.task, model.actions && model.actions.block);
};

const syncTaskConsole = (model = lastCheck) => {
  const consoleEl = document.getElementById("task-console");
  const box = resultBox();
  if (!consoleEl || !box) return;
  consoleEl.hidden = false;
  consoleEl.classList.remove("is-collapsed");
  const title = consoleEl.querySelector("#task-console-title");
  const sub = consoleEl.querySelector("#task-console-sub");
  const icon = consoleEl.querySelector(".task-console__icon");
  const chev = consoleEl.querySelector(".task-console__chev");
  const exit = document.getElementById("task-console-exit");
  const exitLabel = document.getElementById("task-console-exit-label");
  const label = document.getElementById("task-console-label");
  const status = (model && model.status) || null;
  const labelText = status ? status.label : "Результат";
  const noteText = status ? status.note : "Проверка";
  const tone = status ? status.tone : "";
  if (title) title.textContent = labelText;
  if (sub) sub.textContent = noteText;
  if (icon) {
    icon.className = `task-console__icon${tone ? ` ${tone}` : ""}`;
    icon.textContent = tone === "ok" ? "✓" : tone === "bad" ? "✕" : "…";
  }
  if (exit) exit.hidden = consoleExitHidden(model);
  if (exitLabel) exitLabel.textContent = consoleExitLabel(model);
  if (label) label.textContent = (model && model.panelLabel) || "Результат";
  if (chev) {
    chev.setAttribute("aria-expanded", "true");
    chev.setAttribute("aria-label", "Свернуть результат");
  }
};

const renderCheckResult = (model, { focus = true, scroll = true } = {}) => {
  const box = resultBox();
  if (!box) return;
  box.innerHTML = model.html;
  resultStale = false;
  const view = document.querySelector(".task-view");
  const consoleEl = document.getElementById("task-console");
  if (consoleEl) consoleEl.classList.remove("is-stale");
  if (view) {
    view.classList.toggle("has-wrong", model.kind === "wrong");
    view.classList.toggle("has-result", model.kind !== "pending");
    view.classList.add("has-console");
  }
  if (model.kind === "wrong" && model.actions && model.actions.task && model.actions.task.solution) {
    const solution = document.createElement("button");
    solution.type = "button";
    solution.className = "outlink";
    solution.dataset.action = "show-solution";
    solution.textContent = "Показать решение";
    box.appendChild(solution);
  }
  if (model.actions) renderActions(model.kind, model.actions, { console: true });
  lastCheck = model;
  syncTaskConsole(model);
  if (scroll) scrollResultIntoView();
  if (focus) focusResult();
};

let resultStale = false;

export const focusTaskCode = (line = null) => {
  const consoleEl = document.getElementById("task-console");
  const view = document.querySelector(".task-view");
  if (consoleEl) consoleEl.hidden = true;
  if (view) view.classList.remove("has-console", "has-wrong");
  resultStale = false;
  const editor = activeEditor;
  if (!editor) return false;
  const number = Number(line);
  if (Number.isFinite(number) && number > 0) editor.focusLine(number);
  else editor.focus();
  return true;
};

export const closeTaskConsole = () => {
  const consoleEl = document.getElementById("task-console");
  const view = document.querySelector(".task-view");
  if (!consoleEl || consoleEl.hidden) return false;
  consoleEl.hidden = true;
  consoleEl.classList.remove("is-stale", "is-collapsed");
  if (view) view.classList.remove("has-console", "has-wrong");
  resultStale = false;
  const editor = document.querySelector(".code-editor");
  if (editor && typeof editor.focus === "function") editor.focus();
  return true;
};

export const markTaskResultStale = () => {
  const consoleEl = document.getElementById("task-console");
  const box = resultBox();
  if (!consoleEl || consoleEl.hidden || !box || !box.innerHTML.trim() || resultStale) return false;
  resultStale = true;
  consoleEl.classList.add("is-stale", "is-collapsed");
  const title = consoleEl.querySelector("#task-console-title");
  const sub = consoleEl.querySelector("#task-console-sub");
  const icon = consoleEl.querySelector(".task-console__icon");
  const chev = consoleEl.querySelector(".task-console__chev");
  if (title) title.textContent = "Код изменён";
  if (sub) sub.textContent = "Проверь снова";
  if (icon) {
    icon.className = "task-console__icon is-pending";
    icon.textContent = "…";
  }
  if (chev) {
    chev.setAttribute("aria-expanded", "false");
    chev.setAttribute("aria-label", "Развернуть результат");
  }
  renderActions("stale", boundContext, { console: true });
  return true;
};

export const clearTaskResult = () => {
  const box = resultBox();
  if (box) box.innerHTML = "";
  const view = document.querySelector(".task-view");
  if (view) view.classList.remove("has-wrong", "has-result", "has-console");
  resultStale = false;
  lastCheck = null;
  if (boundContext) renderActions("default", boundContext);
};

export const toggleTaskConsole = () => {
  const consoleEl = document.getElementById("task-console");
  const chev = consoleEl && consoleEl.querySelector(".task-console__chev");
  if (!consoleEl || !chev || consoleEl.hidden) return false;
  const collapsed = consoleEl.classList.toggle("is-collapsed");
  chev.setAttribute("aria-expanded", String(!collapsed));
  chev.setAttribute("aria-label", collapsed ? "Развернуть результат" : "Свернуть результат");
  if (!collapsed) {
    const body = document.getElementById("task-console-body");
    if (body && body.scrollIntoView) body.scrollIntoView({ block: "nearest" });
  }
  return true;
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
  /* Сброс кода — явный выход из режима показанного решения. */
  if (state.assistTaskId === task.id && state.solutionShown) {
    state.solutionShown = false;
    removeAssistNote();
  }
  editor.setValue(task.starter, { persist: !preview, focus, caret: 0 });
  clearTaskResult();
  return true;
};

export const showTaskSolution = (state) => {
  const editor = activeEditor;
  const task = taskById(state.practiceId);
  if (!editor || !task || !task.solution) return false;
  const preview = Boolean(state.previewBlock && blockForTask(task.id)?.id === state.previewBlock);
  /* Черновик пользователя уходит в storage до показа решения; само решение
     живёт только в модели редактора (§7.2). */
  flushTaskDraft();
  editor.setSolution(task.solution);
  state.assistTaskId = task.id;
  state.solutionShown = true;
  clearTaskResult();
  if (shouldShowTaskAssistNote({ record: loadPractice()[task.id], solutionShown: true, preview })) {
    mountAssistNote();
  }
  return true;
};

/* «Скрыть и попробовать»: возвращает черновик/starter, снимает блокировку
   сохранения и убирает пояснение; фокус — в редактор (AC-43). */
export const hideTaskSolution = (state) => {
  const editor = activeEditor;
  if (!editor) return false;
  if (state.assistTaskId !== state.practiceId) return false;
  state.solutionShown = false;
  editor.clearSolution();
  removeAssistNote();
  clearTaskResult();
  editor.focus();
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

/* Результат проверки сообщаем двумя каналами: toast — видимая плашка,
   announce — aria-live (#status) для скринридера (AC-34…38, 44, 47). */
export const showTaskToast = (message, announce) => {
  if (typeof announce === "function") announce(message);
  toast(message);
};

const taskCheck = createTaskCheck({
  taskById,
  practiceSuccessPlan,
  practiceRepeatFailurePlan,
  renderCheckResult,
  updateSolvedChip,
  updateBlockPanel,
  showTaskToast,
  getEditor: () => activeEditor,
  isRunning: () => running,
  setRunning: (value) => { running = value; },
  nextSequence: () => (checkSequence += 1),
  isCurrentCheck,
  resultBox,
});

export const runTaskCheck = (args) => taskCheck(args);

/* Экспорт для событий: изменён ли код относительно заготовки/идёт проверка. */
export const isTaskCodeModified = () => markTaskCodeModified();
export const isTaskRunning = () => running;

export { openTaskOutput, copyTaskOutput, closeTaskOutputView };

export { practiceHubHtml, capturePracticeReturn, restorePracticeReturn };

/* Практика кода: список задач, экран задачи и проверка решения. */

import { LESSONS } from "../data.js?v=0.156";
import { PRACTICE_TASKS, PRACTICE_LEVELS } from "../practice.js?v=0.156";
import { ALL_PRACTICE_TASKS, blockForTask } from "../practice-blocks.js?v=0.156";
import { blockState } from "../practice-state.js?v=0.156";
import { escapeHtml, plural } from "../util.js?v=0.156";
import { loadPractice, saveTaskCode, markTaskSolved, recordActivity } from "../storage.js?v=0.156";
import { runJava, checkOutput, RunnerError } from "../runner.js?v=0.156";
import { chevronIcon } from "../icons.js?v=0.156";
import { hapticError, hapticSuccess } from "../telegram.js?v=0.156";
import { renderBlock } from "./block.js?v=0.156";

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

export const renderPractice = ({ app, state, announce }) => {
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

export const renderTask = ({ app, state, announce }) => {
  const task = taskById(state.practiceId);
  if (!task) {
    renderPractice({ app, state, announce });
    return;
  }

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

  const taskNumber = block
    ? block.tasks.findIndex((item) => item.id === task.id) + 1
    : PRACTICE_TASKS.filter((item) => taskLecture(item) === taskLecture(task)).indexOf(task) + 1;
  const difficulty = ["просто", "средне", "сложно"][taskDifficulty(task) - 1];
  const kicker = block
    ? `${block.title} · Задача ${taskNumber} из ${block.tasks.length}`
    : `Лекция ${taskLecture(task)} · Задача ${taskNumber}`;
  const reqChip = block
    ? `<span class="task-chip task-chip--req${required ? "" : " task-chip--optional"}">${required ? "обязательная" : "по желанию"}</span>`
    : "";
  const blockLine = block
    ? `<p class="task-block-line">Блок: обязательные ${stat.requiredSolved} / ${stat.requiredTotal} · необязательные ${stat.optionalSolved} / ${stat.optionalTotal}${
        stat.complete ? " · блок засчитан" : ""
      }</p>`
    : "";

  app.innerHTML = `
    <section class="task-view">
      <header class="task-head">
        <p class="task-kicker">${escapeHtml(kicker)}</p>
        <div class="task-head__row">
          <h1 class="task-title">${escapeHtml(task.title)}</h1>
          <div class="task-head__chips">
            ${reqChip}
            ${record.solved ? '<span class="task-chip task-chip--done">решено</span>' : ""}
          </div>
        </div>
        <div class="task-desc">${formatTaskText((task.description || "").replace(/^(Лекция\s+\d+\.|Первая практика\.)\s*/i, ""))}</div>
        <div class="task-meta">
          <span class="task-chip">${difficulty}</span>
          <span class="task-chip">~${task.minutes || 8} мин</span>
          ${level ? `<span class="task-chip">${escapeHtml(level.requires)}</span>` : ""}
        </div>
        ${blockLine}
        ${preview ? '<p class="preview-note" role="note">Режим просмотра: решение и прогресс не сохраняются.</p>' : ""}
      </header>

      ${hintsHtml}

      <section class="task-editor">
        <div class="task-editor__head">
          <span>Код</span>
          <button class="task-link" data-action="reset-task" type="button">Сбросить код</button>
        </div>
        <textarea class="code-editor" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off">${escapeHtml(record.code || task.starter)}</textarea>
      </section>

      <div class="task-actions">
        <button class="btn btn--primary" data-action="check-task">Проверить</button>
      </div>
      <div id="task-result" class="task-result" aria-live="polite"></div>
    </section>`;
};

const setTaskBusy = (busy) => {
  const button = app.querySelector('[data-action="check-task"]');
  if (!button) return;
  button.disabled = busy;
  button.textContent = busy ? "Запускаю…" : "Проверить";
};

const renderTaskResult = (html) => {
  const box = document.getElementById("task-result");
  if (box) box.innerHTML = html;
};

const firstDifference = (expected, actual) => {
  const left = String(expected).split("\n");
  const right = String(actual).split("\n");

  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    if ((left[index] || "") === (right[index] || "")) continue;
    return `Строка ${index + 1}: ожидалось «${(left[index] || "").slice(0, 60)}», получено «${(right[index] || "").slice(0, 60)}».`;
  }

  return "Проверь код и условие задачи.";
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

const updateBlockLine = (block) => {
  const line = document.querySelector(".task-block-line");
  if (!line) return;
  const stat = blockState(block.id);
  line.textContent = `Блок: обязательные ${stat.requiredSolved} / ${stat.requiredTotal} · необязательные ${stat.optionalSolved} / ${stat.optionalTotal}${
    stat.complete ? " · блок засчитан" : ""
  }`;
};

export const runTaskCheck = async ({ app, state, announce }) => {
  const task = taskById(state.practiceId);
  const editor = app.querySelector(".code-editor");
  if (!task || !editor) return;

  const block = blockForTask(task.id);
  const preview = Boolean(block && state.previewBlock === block.id);
  if (block && !preview && !blockState(block.id).unlocked) {
    announce("Практика ещё закрыта");
    renderTaskResult(`
      <div class="feedback is-bad">
        <div class="feedback__head"><span class="feedback__status">Практика закрыта</span></div>
        <p class="feedback__text">Сначала сдай экзамен лекции 4 на 75 % — тогда блок откроется.</p>
      </div>`);
    return;
  }

  if (!preview) saveTaskCode(task.id, editor.value);
  setTaskBusy(true);
  renderTaskResult(`<p class="task-result__pending">Компилирую и запускаю…</p>`);

  try {
    const result = await runJava(editor.value);

    if (!result.ok) {
      hapticError();
      renderTaskResult(`
        <div class="feedback is-bad">
          <div class="feedback__head"><span class="feedback__status">${
            result.kind === "compile" ? "Ошибка компиляции" : "Ошибка выполнения"
          }</span></div>
          <div class="feedback__answer">
            <span class="feedback__label">Сообщение</span>
            <pre class="feedback__pre">${escapeHtml(result.message.slice(0, 1200))}</pre>
          </div>
          <p class="feedback__text">Проверь точку с запятой, парность скобок и имя класса <code>Main</code>.</p>
        </div>`);
      return;
    }

    const missingCode = (task.check.codeIncludes || []).filter((part) => !editor.value.includes(part));

    if (checkOutput(result.output, task.check) && missingCode.length === 0) {
      if (!preview) {
        markTaskSolved(task.id);
        recordActivity(1);
      }
      announce(preview ? "Просмотр: результат не сохранён" : "Задача решена");
      hapticSuccess();
      const head = app.querySelector(".quiz-head__count");
      if (head) head.textContent = "решено ✓";
      const feedback = block
        ? preview
          ? {
              text: "Режим просмотра: задача решена, но прогресс не сохранён. Закрой preview и пройди практику после экзамена.",
              button: `<button class="btn" data-action="open-practice-block" data-block="${block.id}" type="button">К практике →</button>`,
            }
          : blockFeedback(block, task, blockState(block.id))
        : { text: "Задача решена и сохранена — можно идти дальше.", button: "" };
      if (block && !preview) updateBlockLine(block);
      renderTaskResult(`
        <div class="feedback is-ok">
          <div class="feedback__head">
            <span class="feedback__status">Верно</span>
            ${block ? `<span class="task-chip task-chip--req${task.required === false ? " task-chip--optional" : ""}">${task.required === false ? "по желанию" : "обязательная"}</span>` : ""}
          </div>
          <div class="feedback__answer">
            <span class="feedback__label">Вывод программы</span>
            <pre class="feedback__pre">${escapeHtml(result.output.slice(0, 800))}</pre>
          </div>
          <p class="feedback__text">${escapeHtml(feedback.text)}</p>
          ${feedback.button}
        </div>`);
      return;
    }

    const expected = describeCheck(task.check);
    const actual = result.output.slice(0, 800) || "(пусто)";

    renderTaskResult(`
      <div class="feedback is-bad">
        <div class="feedback__head"><span class="feedback__status">${
          missingCode.length && checkOutput(result.output, task.check) ? "Почти получилось" : "Вывод не совпал"
        }</span></div>
        ${
          missingCode.length
            ? `<p class="feedback__text">В коде не хватает: ${missingCode
                .map((part) => `<code>${escapeHtml(part)}</code>`)
                .join(", ")}</p>`
            : ""
        }
        <div class="feedback__answer">
          <span class="feedback__label">Ожидаемый вывод</span>
          <pre class="feedback__pre">${escapeHtml(expected)}</pre>
        </div>
        <div class="feedback__answer">
          <span class="feedback__label">Твой вывод</span>
          <pre class="feedback__pre">${escapeHtml(actual)}</pre>
        </div>
        <p class="feedback__text">${escapeHtml(firstDifference(expected, actual))}</p>
        ${
          task.solution
            ? `<button class="btn task-result__solution" data-action="show-solution">Показать решение</button>`
            : ""
        }
      </div>`);
  } catch (error) {
    const message = error instanceof RunnerError ? error.message : "Что-то пошло не так. Попробуй ещё раз.";
    renderTaskResult(`
      <div class="task-result__box task-result__box--bad">
        <div class="task-result__title">Не удалось запустить</div>
        <p class="task-result__text">${escapeHtml(message)}</p>
        <p class="task-result__text">Можно запустить локально: скопируй код в <code>Main.java</code> и выполни <code>javac Main.java &amp;&amp; java Main</code>.</p>
      </div>`);
  } finally {
    setTaskBusy(false);
  }
};

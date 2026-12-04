/* Вкладка «Фразы» и экран сессии: панель хаба и вопрос «к какой группе
   относится фраза». Переиспользует компоненты и токены «Разбора»:
   progressBar, option, feedback. Текст фразы и названия групп экранируются. */

import { EXPLANATION_PHRASE_SETS } from "../explanation-phrase-content.js?v=0.150";
import {
  explanationPhraseNextSetId,
  explanationPhraseProgress,
  explanationPhraseSet,
  explanationPhraseSummary,
} from "../explanation-phrase-state.js?v=0.150";
import { loadExplanationPhrase } from "../storage.js?v=0.150";
import { escapeHtml, plural } from "../util.js?v=0.150";
import { isExplanationPreview } from "../explanation-state.js?v=0.150";
import { progressBar } from "./explanation-code.js?v=0.150";

const LETTERS = ["A", "B", "C", "D"];

const previewNote = () =>
  isExplanationPreview()
    ? '<p class="preview-note" role="note">Режим просмотра: ответы и прогресс не сохраняются.</p>'
    : "";

const SET_STATUS = { none: "не начат", progress: "в процессе", done: "пройден" };

/* ---------- Панель вкладки «Фразы» ---------- */

const setRow = (set, index) => {
  const percent = set.total > 0 ? Math.round((set.mastered / set.total) * 100) : 0;
  return `
  <button class="task-row${set.status === "done" ? " task-row--solved" : ""}"
    data-action="open-explanation-phrase-set" data-set="${set.id}" type="button"
    aria-label="${escapeHtml(`${set.title}, сессия ${index + 1} из ${EXPLANATION_PHRASE_SETS.length}, фраз ${set.total}, освоено ${set.mastered}, ${SET_STATUS[set.status]}, открыть`)}">
    <span class="task-row__num">${String(index + 1).padStart(2, "0")}</span>
    <span class="task-row__body">
      <span class="task-row__title">${escapeHtml(set.title)}</span>
      <span class="task-row__meta">${set.total} ${plural(set.total, "фраза", "фразы", "фраз")} · ${set.mastered} / ${set.total} · ${SET_STATUS[set.status]}</span>
      <span class="task-row__bar" aria-hidden="true"><span style="--w:${percent}%"></span></span>
    </span>
    <span class="task-row__arrow">→</span>
  </button>`;
};

export const renderExplanationPhrasePanel = () => {
  const progress = explanationPhraseProgress(loadExplanationPhrase());
  const total = progress.total;
  const complete = progress.overall === total;
  const continueSet = progress.sets.find((set) => set.id === progress.continueSetId) || progress.sets[0];
  const verb = progress.overall === 0 ? "Начать" : complete ? "Повторить" : "Продолжить";

  return `
    <section class="explanation-panel explanation-phrase-panel" role="tabpanel" id="explanation-panel-phrases" aria-labelledby="explanation-tab-phrases">
      ${previewNote()}
      ${progressBar(progress.overall, total, "Фразы", complete ? " block-progress--complete" : "")}
      <p class="block-note" role="note">Свободный режим: все семь сессий открыты, ошибки ничего не блокируют. Прогресс хранится на этом устройстве.</p>

      <div class="explanation-primary">
        <button class="btn btn--primary" data-action="open-explanation-phrase-set" data-set="${continueSet.id}" type="button">
          ${verb}: ${escapeHtml(continueSet.title)}
        </button>
      </div>

      <section class="block-group">
        <h2 class="section-title section-title--solo"><span>Сессии</span><span>свободный доступ</span></h2>
        <p class="task-list__note">Сессия пройдена, когда все её фразы отвечены верно хотя бы раз; ошибки не блокируют.</p>
        <section class="task-list">${progress.sets.map(setRow).join("")}</section>
      </section>
    </section>`;
};

/* ---------- Сессия ---------- */

const optionClass = (state, option, index) => {
  const classes = ["option"];
  if (!state.explanationPhraseChecked) {
    if (state.explanationPhraseSelected === index) classes.push("is-selected");
    return classes.join(" ");
  }
  if (state.explanationPhraseSkipped) return classes.join(" ");
  if (option.ok) classes.push("is-correct");
  else if (state.explanationPhraseSelected === index) classes.push("is-wrong");
  else classes.push("is-dimmed");
  return classes.join(" ");
};

const feedbackHtml = (state, question) => {
  if (!state.explanationPhraseChecked) return "";

  const answer = state.explanationPhraseAnswers[state.explanationPhraseIndex];
  const skipped = state.explanationPhraseSkipped;
  const ok = Boolean(answer && answer.ok);
  const status = skipped ? "Пропущено" : ok ? "Верно" : "Неверно";
  const modifier = skipped ? "" : ok ? " is-ok" : " is-bad";

  return `
    <div class="feedback${modifier}">
      <div class="feedback__head"><span class="feedback__status">${status}</span></div>
      <div class="feedback__answer">
        <span class="feedback__label">Фраза</span>
        <p>${escapeHtml(question.text)}</p>
      </div>
      <div class="feedback__answer">
        <span class="feedback__label">Группа</span>
        <p>${escapeHtml(question.groupTitle)}</p>
      </div>
    </div>`;
};

const renderSessionSummary = ({ app, state }) => {
  const summary = explanationPhraseSummary(state.explanationPhraseAnswers);
  const progress = explanationPhraseProgress(loadExplanationPhrase());
  const set = explanationPhraseSet(state.explanationPhraseSet);
  const label = set ? set.title : "Сессия";
  const complete = summary.correct === summary.total && summary.total > 0;
  const allDone = progress.overall === progress.total;
  const nextSet = explanationPhraseSet(explanationPhraseNextSetId(state.explanationPhraseSet));

  app.innerHTML = `
    <section class="explanation-session explanation-phrase-session explanation-summary">
      <header class="lecture-head">
        <p class="lecture-kicker">Сессия пройдена · ${escapeHtml(label)}</p>
        <h1 class="lecture-title">Верно ${summary.correct} из ${summary.total}</h1>
        <div class="lecture-meta">
          <span>верно ${summary.correct}</span>
          <span>ошибок ${summary.wrong}</span>
          <span>пропущено ${summary.skipped}</span>
        </div>
      </header>

      ${previewNote()}
      ${progressBar(summary.correct, summary.total, "Верно", complete ? " block-progress--complete" : "")}
      <p class="block-note${allDone ? " block-note--done" : ""}" role="note">${
        allDone
          ? `Все ${progress.total} фраз разобраны.`
          : "Ошибки не блокируют: сессию можно пройти ещё раз или открыть другую — доступ свободный."
      }</p>

      <div class="explanation-summary__actions">
        <button class="btn btn--primary" data-action="explanation-phrase-retry" type="button">Ещё раз</button>
        ${
          nextSet
            ? `<button class="btn" data-action="explanation-phrase-next-set" type="button">Следующая сессия: ${escapeHtml(nextSet.title)} →</button>`
            : ""
        }
        <button class="btn" data-action="explanation-phrase-hub" type="button">К сессиям</button>
      </div>
    </section>`;
};

export const renderExplanationPhraseSession = ({ app, state }) => {
  if (state.explanationPhraseFinished) {
    renderSessionSummary({ app, state });
    return;
  }

  const question = state.explanationPhraseQueue[state.explanationPhraseIndex];
  if (!question) {
    app.innerHTML = `
      <section class="explanation-session explanation-phrase-session">
        <div class="lecture-locked">Сессия не найдена — вернись к разбору.</div>
        <button class="btn" data-action="explanation-phrase-hub" type="button">К сессиям</button>
      </section>`;
    return;
  }

  const total = state.explanationPhraseQueue.length;
  const percent = Math.round(((state.explanationPhraseIndex + 1) / total) * 100);
  const last = state.explanationPhraseIndex === total - 1;

  const options = question.options
    .map(
      (option, index) => `
      <button class="${optionClass(state, option, index)}"
              data-action="explanation-phrase-select"
              data-index="${index}"
              aria-pressed="${state.explanationPhraseSelected === index}"
              ${state.explanationPhraseChecked ? "disabled" : ""}>
        <span class="option__key"><span>${LETTERS[index]}</span></span>
        <span class="option__text">${escapeHtml(option.text)}</span>
      </button>`
    )
    .join("");

  const actionButton = state.explanationPhraseChecked
    ? `<button class="btn btn--primary" data-action="explanation-phrase-next" type="button">${last ? "Результат" : "Далее"} →</button>`
    : `<button class="btn btn--primary" data-action="explanation-phrase-check" type="button" ${state.explanationPhraseSelected === null ? "disabled" : ""}>Ответить</button>`;

  app.innerHTML = `
    <section class="explanation-session explanation-phrase-session">
      ${previewNote()}
      <div class="quiz-progress">
        <div class="progress"><div class="progress__fill" style="--w:${percent}%"></div></div>
        <span class="quiz-progress__label">Фраза ${state.explanationPhraseIndex + 1} из ${total}</span>
      </div>

      <section class="question">
        <div class="question__tag">Фраза</div>
        <h2 class="question__text" tabindex="-1">${escapeHtml(question.text)}</h2>
        <p class="explanation-phrase-prompt">${escapeHtml(question.prompt)}</p>
        <div class="options">${options}</div>
        ${feedbackHtml(state, question)}
      </section>

      <div class="actions explanation-actions">
        ${
          state.explanationPhraseChecked
            ? actionButton
            : `<button class="btn" data-action="explanation-phrase-skip" type="button">Пропустить</button>${actionButton}`
        }
      </div>
    </section>`;
};

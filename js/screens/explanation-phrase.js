/* Вкладка «Фразы»: хаб с тремя режимами и экраны сессий.
   «Ситуации» — ситуация и 4 реальные фразы, «Карточки» — ситуация → эталон
   с самооценкой, «Разминка» — прежний тест фраза → группа. Переиспользует
   компоненты и токены «Разбора»: progressBar, option, feedback, task-row.
   Все тексты фраз, ситуаций и названий групп экранируются. */

import { EXPLANATION_PHRASE_SETS } from "../explanation-phrase-content.js?v=0.151";
import {
  EXPLANATION_PHRASE_MODES,
  explanationPhraseCardSummary,
  explanationPhraseModeTitle,
  explanationPhraseNextSetId,
  explanationPhraseProgressByMode,
  explanationPhraseSet,
  explanationPhraseSummary,
  normalizeExplanationPhraseMode,
} from "../explanation-phrase-state.js?v=0.151";
import { loadExplanationPhrase } from "../storage.js?v=0.151";
import { escapeHtml, plural } from "../util.js?v=0.151";
import { isExplanationPreview } from "../explanation-state.js?v=0.151";
import { checkIcon } from "../icons.js?v=0.151";
import { progressBar } from "./explanation-code.js?v=0.151";

const LETTERS = ["A", "B", "C", "D"];

const previewNote = () =>
  isExplanationPreview()
    ? '<p class="preview-note" role="note">Режим просмотра: ответы и прогресс не сохраняются.</p>'
    : "";

const SET_STATUS = { none: "не начат", progress: "в процессе", done: "пройден" };

const MODE_ICONS = { situations: "exam", cards: "review", warmup: "all" };

const accuracyPercent = (value) => (value === null || value === undefined ? null : Math.round(value * 100));

const modeNote = (mode, progress) => {
  if (mode === "cards") {
    return `Просмотрено ${progress.viewed} из ${progress.total} · знал ${progress.known} · ещё раз ${progress.again}. Карточки — самооценка: «Знал» не начисляет освоение и не влияет на гейты. Прогресс хранится на этом устройстве.`;
  }
  if (mode === "warmup") {
    const accuracy = accuracyPercent(progress.accuracy);
    return `Точность ${accuracy === null ? "—" : `${accuracy}%`} · отвечено ${progress.answered} из ${progress.total} · не влияет на освоение. Прогресс хранится на этом устройстве.`;
  }
  return "Свободный режим: все семь сессий открыты, ошибки ничего не блокируют. Прогресс хранится на этом устройстве.";
};

/* ---------- Переключатель режимов ---------- */

const modeRow = (mode, active) => `
  <button class="phrase-mode${active ? " is-active" : ""}" type="button"
    data-action="explanation-phrase-mode" data-mode="${mode.id}" aria-pressed="${active}">
    <span class="phrase-mode__icon" aria-hidden="true">${checkIcon(MODE_ICONS[mode.id] || "all", 18)}</span>
    <span class="phrase-mode__body">
      <span class="phrase-mode__title">${escapeHtml(mode.title)}</span>
      <span class="phrase-mode__desc">${escapeHtml(mode.description)}</span>
    </span>
    <span class="phrase-mode__arrow" aria-hidden="true">→</span>
  </button>`;

/* ---------- Строки сессий ---------- */

const situationRow = (set, index) => {
  const percent = set.total > 0 ? Math.round((set.mastered / set.total) * 100) : 0;
  return `
  <button class="task-row${set.status === "done" ? " task-row--solved" : ""}"
    data-action="open-explanation-phrase-set" data-set="${set.id}" data-mode="situations" type="button"
    aria-label="${escapeHtml(`${set.title}, ситуации, сессия ${index + 1} из ${EXPLANATION_PHRASE_SETS.length}, фраз ${set.total}, освоено ${set.mastered}, ${SET_STATUS[set.status]}, открыть`)}">
    <span class="task-row__num">${String(index + 1).padStart(2, "0")}</span>
    <span class="task-row__body">
      <span class="task-row__title">${escapeHtml(set.title)}</span>
      <span class="task-row__meta">${set.total} ${plural(set.total, "фраза", "фразы", "фраз")} · ${set.mastered} / ${set.total} · ${SET_STATUS[set.status]}</span>
      <span class="task-row__bar" aria-hidden="true"><span style="--w:${percent}%"></span></span>
    </span>
    <span class="task-row__arrow">→</span>
  </button>`;
};

const cardsRow = (set, index) => {
  const percent = set.total > 0 ? Math.round((set.viewed / set.total) * 100) : 0;
  return `
  <button class="task-row"
    data-action="open-explanation-phrase-set" data-set="${set.id}" data-mode="cards" type="button"
    aria-label="${escapeHtml(`${set.title}, карточки, сессия ${index + 1} из ${EXPLANATION_PHRASE_SETS.length}, фраз ${set.total}, просмотрено ${set.viewed}, знал ${set.known}, открыть`)}">
    <span class="task-row__num">${String(index + 1).padStart(2, "0")}</span>
    <span class="task-row__body">
      <span class="task-row__title">${escapeHtml(set.title)}</span>
      <span class="task-row__meta">${set.total} ${plural(set.total, "фраза", "фразы", "фраз")} · просмотрено ${set.viewed} / ${set.total} · знал ${set.known}</span>
      <span class="task-row__bar" aria-hidden="true"><span style="--w:${percent}%"></span></span>
    </span>
    <span class="task-row__arrow">→</span>
  </button>`;
};

const warmupRow = (set, index) => {
  const percent = set.total > 0 ? Math.round((set.answered / set.total) * 100) : 0;
  const accuracy = accuracyPercent(set.accuracy);
  return `
  <button class="task-row"
    data-action="open-explanation-phrase-set" data-set="${set.id}" data-mode="warmup" type="button"
    aria-label="${escapeHtml(`${set.title}, разминка, сессия ${index + 1} из ${EXPLANATION_PHRASE_SETS.length}, фраз ${set.total}, отвечено ${set.answered}${accuracy === null ? "" : `, точность ${accuracy}%`}, открыть`)}">
    <span class="task-row__num">${String(index + 1).padStart(2, "0")}</span>
    <span class="task-row__body">
      <span class="task-row__title">${escapeHtml(set.title)}</span>
      <span class="task-row__meta">${set.total} ${plural(set.total, "фраза", "фразы", "фраз")} · точность ${accuracy === null ? "—" : `${accuracy}%`} · отвечено ${set.answered} / ${set.total}</span>
      <span class="task-row__bar" aria-hidden="true"><span style="--w:${percent}%"></span></span>
    </span>
    <span class="task-row__arrow">→</span>
  </button>`;
};

const setRow = (mode, set, index) => {
  if (mode === "cards") return cardsRow(set, index);
  if (mode === "warmup") return warmupRow(set, index);
  return situationRow(set, index);
};

const setListNote = (mode) => {
  if (mode === "cards") {
    return "Карточка просмотрена, когда открыт эталон и выбраны «Знал» или «Ещё раз»; mastery не начисляется.";
  }
  if (mode === "warmup") {
    return "Точность считается по ответам разминки; на освоение ситуаций она не влияет.";
  }
  return "Сессия пройдена, когда все её фразы отвечены верно хотя бы раз; ошибки не блокируют.";
};

/* ---------- Панель вкладки «Фразы» ---------- */

const panelProgress = (mode, progress) => {
  if (mode === "cards") {
    const complete = progress.viewed === progress.total;
    return progressBar(progress.viewed, progress.total, "Просмотрено", complete ? " block-progress--complete" : "");
  }
  if (mode === "warmup") {
    return progressBar(progress.answered, progress.total, "Разминка");
  }
  const complete = progress.overall === progress.total;
  return progressBar(progress.overall, progress.total, "Фразы", complete ? " block-progress--complete" : "");
};

const primaryText = (mode, progress) => {
  const verb =
    mode === "cards"
      ? progress.viewed === 0
        ? "Начать"
        : progress.viewed === progress.total
          ? "Повторить"
          : "Продолжить"
      : mode === "warmup"
        ? progress.answered === 0
          ? "Начать"
          : progress.answered === progress.total
            ? "Повторить"
            : "Продолжить"
        : progress.overall === 0
          ? "Начать"
          : progress.overall === progress.total
            ? "Повторить"
            : "Продолжить";
  return `${verb}: ${explanationPhraseModeTitle(mode)}`;
};

export const renderExplanationPhrasePanel = (state) => {
  const mode = normalizeExplanationPhraseMode(state && state.explanationPhraseMode);
  const progress = explanationPhraseProgressByMode(mode, loadExplanationPhrase());
  const continueSet = progress.sets.find((set) => set.id === progress.continueSetId) || progress.sets[0];
  const sizes = EXPLANATION_PHRASE_SETS.map((set) => set.phraseIds.length);
  const range = `${Math.min(...sizes)}–${Math.max(...sizes)}`;

  return `
    <section class="explanation-panel explanation-phrase-panel" role="tabpanel" id="explanation-panel-phrases" aria-labelledby="explanation-tab-phrases">
      ${panelProgress(mode, progress)}
      <p class="block-note" role="note">${escapeHtml(modeNote(mode, progress))}</p>

      <div class="explanation-primary">
        <button class="btn btn--primary" data-action="open-explanation-phrase-set" data-set="${continueSet.id}" data-mode="${mode}" type="button"
          aria-label="${escapeHtml(`${primaryText(mode, progress)} — сессия ${continueSet.title}`)}">
          ${escapeHtml(primaryText(mode, progress))}
        </button>
      </div>

      <section class="block-group">
        <h2 class="section-title section-title--solo"><span>Режимы</span><span>свободный доступ</span></h2>
        <div class="phrase-modes">
          ${EXPLANATION_PHRASE_MODES.map((item) => modeRow(item, item.id === mode)).join("")}
        </div>
      </section>

      <section class="block-group">
        <h2 class="section-title section-title--solo"><span>Сессии</span><span>${EXPLANATION_PHRASE_SETS.length} сессий · ${range} фраз</span></h2>
        <p class="task-list__note">${escapeHtml(setListNote(mode))}</p>
        <section class="task-list">${progress.sets.map((set, index) => setRow(mode, set, index)).join("")}</section>
      </section>
    </section>`;
};

/* ---------- Сессия: общие части ---------- */

const sessionKicker = (state) => {
  const set = explanationPhraseSet(state.explanationPhraseSet);
  if (!set) return "";
  if (state.explanationPhraseMode === "cards") return `Карточки · ${set.title}`;
  if (state.explanationPhraseMode === "warmup") return `Разминка · ${set.title}`;
  return `Ситуации · ${set.title}`;
};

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

const optionsHtml = (state, question) =>
  question.options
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

const correctOption = (question) =>
  question.options[question.correctIndex] || question.options.find((option) => option.ok) || null;

/* Фидбэк и ситуаций, и разминки показывает полную фразу и группу.
   В ситуациях важна верная фраза ответа, в разминке — сама фраза вопроса. */
const phraseFeedbackHtml = (state, question, value) => {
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
        <p>${escapeHtml(value)}</p>
      </div>
      <div class="feedback__answer">
        <span class="feedback__label">Группа</span>
        <p>${escapeHtml(question.groupTitle)}</p>
      </div>
    </div>`;
};

/* ---------- Сессия: ситуации ---------- */

const renderSituationQuestion = (app, state) => {
  const question = state.explanationPhraseQueue[state.explanationPhraseIndex];
  const total = state.explanationPhraseQueue.length;
  const percent = Math.round(((state.explanationPhraseIndex + 1) / total) * 100);
  const last = state.explanationPhraseIndex === total - 1;

  const actionButton = state.explanationPhraseChecked
    ? `<button class="btn btn--primary" data-action="explanation-phrase-next" type="button">${last ? "Результат" : "Далее"} →</button>`
    : `<button class="btn btn--primary" data-action="explanation-phrase-check" type="button" ${state.explanationPhraseSelected === null ? "disabled" : ""}>Ответить</button>`;

  app.innerHTML = `
    <section class="explanation-session explanation-phrase-session">
      ${previewNote()}
      <p class="phrase-session__kicker">${escapeHtml(sessionKicker(state))}</p>
      <div class="quiz-progress">
        <div class="progress"><div class="progress__fill" style="--w:${percent}%"></div></div>
        <span class="quiz-progress__label">Ситуация ${state.explanationPhraseIndex + 1} из ${total}</span>
      </div>

      <section class="question">
        <div class="question__tag">Ситуация</div>
        <h2 class="question__text" tabindex="-1" data-question-focus>${escapeHtml(question.situation)}</h2>
        <p class="explanation-phrase-prompt">${escapeHtml(question.prompt)}</p>
        <div class="options">${optionsHtml(state, question)}</div>
        ${phraseFeedbackHtml(state, question, (correctOption(question) || {}).text || question.text)}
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

/* ---------- Сессия: разминка (прежний формат) ---------- */

const renderWarmupQuestion = (app, state) => {
  const question = state.explanationPhraseQueue[state.explanationPhraseIndex];
  const total = state.explanationPhraseQueue.length;
  const percent = Math.round(((state.explanationPhraseIndex + 1) / total) * 100);
  const last = state.explanationPhraseIndex === total - 1;

  const actionButton = state.explanationPhraseChecked
    ? `<button class="btn btn--primary" data-action="explanation-phrase-next" type="button">${last ? "Результат" : "Далее"} →</button>`
    : `<button class="btn btn--primary" data-action="explanation-phrase-check" type="button" ${state.explanationPhraseSelected === null ? "disabled" : ""}>Ответить</button>`;

  app.innerHTML = `
    <section class="explanation-session explanation-phrase-session explanation-phrase-warmup">
      ${previewNote()}
      <p class="phrase-session__kicker">${escapeHtml(sessionKicker(state))}</p>
      <div class="quiz-progress">
        <div class="progress"><div class="progress__fill" style="--w:${percent}%"></div></div>
        <span class="quiz-progress__label">Фраза ${state.explanationPhraseIndex + 1} из ${total}</span>
      </div>

      <section class="question">
        <div class="question__tag">Фраза</div>
        <h2 class="question__text" tabindex="-1" data-question-focus>${escapeHtml(question.text)}</h2>
        <p class="explanation-phrase-prompt">${escapeHtml(question.prompt)}</p>
        <div class="options">${optionsHtml(state, question)}</div>
        ${phraseFeedbackHtml(state, question, question.text)}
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

/* ---------- Сессия: карточки ---------- */

const renderCardQuestion = (app, state) => {
  const card = state.explanationPhraseQueue[state.explanationPhraseIndex];
  const total = state.explanationPhraseQueue.length;
  const percent = Math.round(((state.explanationPhraseIndex + 1) / total) * 100);

  let actions = "";
  if (state.explanationPhraseChecked) {
    const last = state.explanationPhraseIndex === total - 1;
    actions = `<button class="btn btn--primary" data-action="explanation-phrase-next" type="button">${last ? "Результат" : "Далее"} →</button>`;
  } else if (state.explanationPhraseRevealed) {
    actions = `
      <button class="btn phrase-card__known" data-action="explanation-phrase-known" type="button">Знал</button>
      <button class="btn" data-action="explanation-phrase-again" type="button">Ещё раз</button>`;
  } else {
    actions = `<button class="btn btn--primary" data-action="explanation-phrase-reveal" type="button">Показать эталон</button>`;
  }

  const reveal = state.explanationPhraseRevealed
    ? `
        <span class="phrase-card__divider" aria-hidden="true"></span>
        <span class="phrase-card__tag">Эталон</span>
        <p class="phrase-card__phrase">«${escapeHtml(card.text)}»</p>
        <p class="phrase-card__group">Группа · ${escapeHtml(card.groupTitle)}</p>`
    : `<p class="phrase-card__hint">Сначала проговори фразу вслух, потом открой эталон.</p>`;

  app.innerHTML = `
    <section class="explanation-session explanation-phrase-session explanation-phrase-cards">
      ${previewNote()}
      <p class="phrase-session__kicker">${escapeHtml(sessionKicker(state))}</p>
      <div class="quiz-progress">
        <div class="progress"><div class="progress__fill" style="--w:${percent}%"></div></div>
        <span class="quiz-progress__label">Карточка ${state.explanationPhraseIndex + 1} из ${total}</span>
      </div>

      <p class="phrase-card__stage">Проговори вслух</p>
      <div class="phrase-card">
        <span class="phrase-card__tag">Ситуация</span>
        <h2 class="phrase-card__situation" tabindex="-1" data-question-focus>${escapeHtml(card.situation)}</h2>
        ${reveal}
      </div>

      <div class="actions explanation-actions explanation-phrase-cards__actions">${actions}</div>
      <p class="block-note" role="note">Карточки не блокируют прогресс — можно повторять.</p>
    </section>`;
};

/* ---------- Сводки ---------- */

const summaryActions = (nextSet) => `
  <div class="explanation-summary__actions">
    <button class="btn btn--primary" data-action="explanation-phrase-retry" type="button">Ещё раз</button>
    ${
      nextSet
        ? `<button class="btn" data-action="explanation-phrase-next-set" type="button">Следующая сессия: ${escapeHtml(nextSet.title)} →</button>`
        : ""
    }
    <button class="btn" data-action="explanation-phrase-hub" type="button">К сессиям</button>
  </div>`;

const renderSituationsSummary = ({ app, state, set, nextSet }) => {
  const summary = explanationPhraseSummary(state.explanationPhraseAnswers);
  const progress = explanationPhraseProgressByMode("situations", loadExplanationPhrase());
  const complete = summary.correct === summary.total && summary.total > 0;
  const allDone = progress.overall === progress.total;

  app.innerHTML = `
    <section class="explanation-session explanation-phrase-session explanation-summary">
      <header class="lecture-head">
        <p class="lecture-kicker">Сессия пройдена · ${escapeHtml(set ? set.title : "Сессия")}</p>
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

      ${summaryActions(nextSet)}
    </section>`;
};

const renderCardsSummary = ({ app, state, set, nextSet }) => {
  const summary = explanationPhraseCardSummary(state.explanationPhraseAnswers);
  const progress = explanationPhraseProgressByMode("cards", loadExplanationPhrase());
  const complete = summary.known === summary.total && summary.total > 0;
  const allDone = progress.viewed === progress.total;

  app.innerHTML = `
    <section class="explanation-session explanation-phrase-session explanation-summary">
      <header class="lecture-head">
        <p class="lecture-kicker">Карточки · ${escapeHtml(set ? set.title : "Сессия")}</p>
        <h1 class="lecture-title">Знал ${summary.known} из ${summary.total}</h1>
        <div class="lecture-meta">
          <span>знал ${summary.known}</span>
          <span>ещё раз ${summary.again}</span>
        </div>
      </header>

      ${previewNote()}
      ${progressBar(summary.known, summary.total, "Знал", complete ? " block-progress--complete" : "")}
      <p class="block-note${allDone ? " block-note--done" : ""}" role="note">${
        allDone
          ? `Все ${progress.total} карточек просмотрены.`
          : "Карточки — самооценка: mastery не начисляется, можно повторять сколько угодно."
      }</p>

      ${summaryActions(nextSet)}
    </section>`;
};

const renderWarmupSummary = ({ app, state, set, nextSet }) => {
  const summary = explanationPhraseSummary(state.explanationPhraseAnswers);
  const progress = explanationPhraseProgressByMode("warmup", loadExplanationPhrase());
  const answeredInSession = summary.correct + summary.wrong;
  const accuracy = answeredInSession > 0 ? Math.round((summary.correct / answeredInSession) * 100) : 0;
  const complete = summary.correct === summary.total && summary.total > 0;

  app.innerHTML = `
    <section class="explanation-session explanation-phrase-session explanation-summary">
      <header class="lecture-head">
        <p class="lecture-kicker">Разминка · ${escapeHtml(set ? set.title : "Сессия")}</p>
        <h1 class="lecture-title">Точность ${accuracy}%</h1>
        <div class="lecture-meta">
          <span>верно ${summary.correct}</span>
          <span>ошибок ${summary.wrong}</span>
          <span>пропущено ${summary.skipped}</span>
        </div>
      </header>

      ${previewNote()}
      ${progressBar(summary.correct, summary.total, "Верно", complete ? " block-progress--complete" : "")}
      <p class="block-note" role="note">Разминка не влияет на освоение — это только точность. Доступ свободный.</p>

      ${summaryActions(nextSet)}
    </section>`;
};

export const renderExplanationPhraseSession = ({ app, state }) => {
  const mode = normalizeExplanationPhraseMode(state.explanationPhraseMode);
  const set = explanationPhraseSet(state.explanationPhraseSet);
  const nextSet = explanationPhraseSet(explanationPhraseNextSetId(state.explanationPhraseSet));

  if (state.explanationPhraseFinished) {
    if (mode === "cards") renderCardsSummary({ app, state, set, nextSet });
    else if (mode === "warmup") renderWarmupSummary({ app, state, set, nextSet });
    else renderSituationsSummary({ app, state, set, nextSet });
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

  if (mode === "cards") renderCardQuestion(app, state);
  else if (mode === "warmup") renderWarmupQuestion(app, state);
  else renderSituationQuestion(app, state);
};

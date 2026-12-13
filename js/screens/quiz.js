/* Экраны вопроса и результата: вынесены из app.js.
   Волна 2: чистые модели buildQuizModel/requiredCorrect/buildResultModel —
   без DOM и localStorage (ТЗ §3.1–3.6, 6.4, 8.1). */

import { escapeHtml, plural, formatTime } from "../util.js?v=0.294";
import { PASS_PERCENT } from "../lecture-state.js?v=0.294";
import { blockForLecture } from "../practice-blocks.js?v=0.294";
import { blockState } from "../practice-state.js?v=0.294";
import { planHeaderHtml, planStepLabel } from "../plan-run-ui.js?v=0.294";

const LETTERS = ["A", "B", "C", "D", "E"];

/* ---------- Порог в «верных» (ТЗ 6.4) ---------- */

/* Минимальное число верных ответов c, при котором
   Math.round(c / total * 100) >= PASS_PERCENT. Единственный источник истины
   для «не хватило N» / «запас N»; эквивалентность passed проверяется тестом. */
export const requiredCorrect = (total) => {
  const size = Number(total);
  if (!size || size < 1) return 0;
  for (let correct = 0; correct <= size; correct += 1) {
    if (Math.round((correct / size) * 100) >= PASS_PERCENT) return correct;
  }
  return size;
};

/* ---------- Модель экрана вопроса ---------- */

/* Состояние варианта по §3.2: default | selected | correct | wrong | dimmed.
   В экзамене правильные/неверные не показываются до завершения (3.5). */
const optionVariant = (state, option, index) => {
  const checked = Boolean(state.checked) && state.mode !== "exam";
  const selected = state.selected === index;
  if (checked) {
    if (option.ok) return "correct";
    if (selected) return "wrong";
    return "dimmed";
  }
  return selected ? "selected" : "default";
};

export const buildQuizModel = (state) => {
  const total = state.queue.length;
  const index = state.index;
  const question = state.queue[index];
  const isExam = state.mode === "exam";
  const last = index === total - 1;
  const checked = Boolean(state.checked) && !isExam;
  const selected = state.selected;
  /* #128: в прогоне плана нет экрана результата и нет повторной попытки. */
  const planMode = state.returnTo === "plan";

  const segments = Array.from({ length: total }, (_, position) => {
    if (position < index) return "done";
    if (position === index) return "now";
    return "future";
  });

  const options = question.options.map((option, position) => {
    const variant = optionVariant(state, option, position);
    let badge = null;
    if (checked) {
      if (option.ok) badge = "верный";
      else if (position === selected) badge = "твой выбор";
    }
    return {
      index: position,
      letter: LETTERS[position],
      text: option.text,
      variant,
      badge,
      disabled: checked,
    };
  });

  let feedback = null;
  if (checked) {
    const answered = state.answers[index];
    const ok = Boolean(answered && answered.ok);
    const correctText = question.options.find((option) => option.ok).text;
    const picked = selected === null || selected === undefined ? null : question.options[selected];
    const wrongText = picked && !picked.ok && picked.wrong ? picked.wrong : null;
    feedback = {
      ok,
      glyph: ok ? "✓" : "✕",
      status: ok ? "Верно" : "Неверно",
      quote: correctText,
      explain: question.explain,
      wrong: wrongText,
    };
  }

  /* Таблица 3.4: hint и кнопка панели. */
  let action = "check";
  let label = "Проверить";
  if (isExam || checked) action = "next";
  if (isExam) label = last ? "Завершить экзамен →" : "Далее →";
  else if (checked && planMode) {
    action = "plan-advance";
    label = planStepLabel(state.planRun);
  } else if (checked) label = last ? "Показать результат" : "Дальше →";
  const hint = planMode
    ? null
    : selected === null || selected === undefined
      ? "выбери вариант"
      : null;

  const left = isExam ? Math.max(0, Number(state.examDeadline || 0) - Date.now()) : null;

  return {
    mode: state.mode,
    isExam,
    checked,
    total,
    index,
    last,
    selected: selected === undefined ? null : selected,
    segments,
    options,
    feedback,
    examNote: isExam,
    head: {
      topic: isExam ? "Экзамен" : state.title,
      count: isExam ? null : `${index + 1} / ${total}`,
      timer: isExam ? formatTime(left) : null,
    },
    progressLabel: `Вопрос ${index + 1} из ${total}`,
    question: { text: question.q, code: question.code || "" },
    planMode,
    bar: {
      hint,
      action,
      label,
      /* До проверки шаг плана недоступен: кнопка проверки disabled. */
      disabled: selected === null || selected === undefined,
    },
  };
};

const optionClass = (variant) => (variant === "default" ? "option" : `option is-${variant}`);

const renderFeedback = (feedback) => {
  if (!feedback) return "";
  return `
      <div class="feedback ${feedback.ok ? "is-ok" : "is-bad"}">
        <p class="feedback__status"><span aria-hidden="true">${feedback.glyph}</span> ${feedback.status}</p>
        <span class="feedback__label">Правильный ответ</span>
        <p class="feedback__quote">${escapeHtml(feedback.quote)}</p>
        <p class="feedback__text">${escapeHtml(feedback.explain)}</p>${
          feedback.wrong
            ? `
        <div class="feedback__div"></div>
        <span class="feedback__label">Почему твой вариант не подошёл</span>
        <p class="feedback__text">${escapeHtml(feedback.wrong)}</p>`
            : ""
        }
      </div>`;
};

export const renderQuiz = ({ app, state }) => {
  const model = buildQuizModel(state);
  const planMode = model.planMode && state.planRun;

  const segments = model.segments
    .map((kind) => `<i${kind === "future" ? "" : ` class="is-${kind}"`}></i>`)
    .join("");

  const options = model.options
    .map(
      (option) => `
      <button class="${optionClass(option.variant)}" type="button" data-action="select" data-index="${option.index}"
              aria-pressed="${option.index === model.selected}"${option.disabled ? " disabled" : ""}>
        <span class="option__key"><span>${option.letter}</span></span>
        <span class="option__text">${escapeHtml(option.text)}${
          option.badge ? `<span class="option__badge">${option.badge}</span>` : ""
        }</span>
      </button>`
    )
    .join("");

  const count = model.isExam
    ? `<span class="timer" data-timer role="timer" aria-live="off">${model.head.timer}</span>`
    : `<span class="quiz-head__count">${model.head.count}</span>`;
  /* #128: шапка плана заменяет «тема + вопрос 1 из 1». */
  const head = planMode
    ? planHeaderHtml(state.planRun)
    : `<div class="quiz-head">
        <span class="quiz-head__topic">${escapeHtml(model.head.topic)}</span>
        ${count}
      </div>
      <div class="quiz-progress">
        <div class="quiz-seg" aria-hidden="true">${segments}</div>
        <span class="quiz-progress__label">${model.progressLabel}</span>
      </div>`;

  app.innerHTML = `
    <div class="quiz-screen${planMode ? " quiz-screen--plan" : ""}">
      ${head}
      <section class="question">
        <h1 class="question__text" tabindex="-1" data-question-focus>${escapeHtml(model.question.text)}</h1>
        ${model.question.code ? `<pre class="code-block"><code>${escapeHtml(model.question.code)}</code></pre>` : ""}
        <div class="options">${options}</div>
        ${model.examNote ? '<p class="exam-note">Ответ можно менять до „Далее“</p>' : ""}
        ${renderFeedback(model.feedback)}
      </section>
      <div class="quiz-bar${planMode ? " plan-bar" : ""}">
        ${model.bar.hint ? `<p class="quiz-bar__hint">${model.bar.hint}</p>` : ""}
        <button class="btn btn--primary" data-action="${model.bar.action}"${model.bar.disabled ? " disabled" : ""}>${model.bar.label}</button>
      </div>
    </div>
  `;
};

/* ---------- Модель экрана результата ---------- */

const normalizeAnswer = (question, answer) => {
  if (!answer) return { ok: false, selected: null };
  const selected = answer.selected === undefined ? null : answer.selected;
  if (typeof answer.ok === "boolean") return { ok: answer.ok, selected };
  const correctIndex = question.options.findIndex((option) => option.ok);
  return { ok: selected === correctIndex, selected };
};

export const buildResultModel = ({
  queue,
  answers,
  mode,
  examElapsed,
  examLecture,
  block,
}) => {
  const total = queue.length;
  const isExam = mode === "exam";
  const normalized = queue.map((question, index) => normalizeAnswer(question, answers[index]));
  const correct = normalized.filter((answer) => answer.ok).length;
  const percent = total ? Math.round((correct / total) * 100) : 0;
  const passed = percent >= PASS_PERCENT;
  const required = requiredCorrect(total);
  const gap = passed ? correct - required : required - correct;
  const gapText =
    gap === 0
      ? null
      : `${passed ? "запас" : "не хватило"} ${gap} ${plural(gap, "верного", "верных", "верных")}`;

  const mistakes = [];
  queue.forEach((question, index) => {
    const answer = normalized[index];
    if (answer.ok) return;
    const correctIndex = question.options.findIndex((option) => option.ok);
    const picked =
      answer.selected === null ? null : question.options[answer.selected] || null;
    mistakes.push({
      index,
      question: question.q,
      your: picked ? picked.text : "Без ответа",
      correct: correctIndex >= 0 ? question.options[correctIndex].text : "",
      explain: question.explain || "",
      answered: Boolean(picked),
    });
  });

  /* Матрица действий M1–M5 (§3.6). blockNext — из аргумента block (F01). */
  const blockNext = Boolean(block && block.unlocked);
  const retryMistakes = { action: "retry-mistakes", label: `Повторить ошибки (${mistakes.length})` };
  const blockAction = blockNext
    ? { action: "open-practice-block", label: `Дальше: ${block.title} →`, block: block.id }
    : null;
  const retry = { action: "retry", label: isExam ? "Новый экзамен" : "Пройти заново" };
  const exit = { action: "exit", label: "К темам" };

  let primary;
  let secondary = null;
  let row;
  if (mistakes.length && !blockNext) {
    primary = retryMistakes;
    row = [retry, exit];
  } else if (mistakes.length && blockNext && !passed) {
    primary = retryMistakes;
    secondary = blockAction;
    row = [retry, exit];
  } else if (mistakes.length && passed && blockNext) {
    primary = blockAction;
    secondary = retryMistakes;
    row = [retry, exit];
  } else if (!mistakes.length && blockNext) {
    primary = blockAction;
    row = [retry, exit];
  } else {
    primary = exit;
    row = [retry];
  }

  return {
    total,
    correct,
    percent,
    passed,
    required,
    gap,
    gapText,
    status: passed ? "PASS" : "FAIL",
    isExam,
    examLecture: examLecture === undefined ? null : examLecture,
    empty: mistakes.length === 0,
    score: `${percent}% (${correct}/${total})`,
    questionsLabel: `${correct} из ${total} ${plural(total, "вопрос", "вопроса", "вопросов")}`,
    time: isExam ? formatTime(examElapsed || 0) : null,
    mistakes,
    mistakesCount: mistakes.length,
    actions: { primary, secondary, row },
  };
};

/* Блок «Первой практики» — единственное место, где renderResult читает
   localStorage (blockState); модель получает уже готовый {id,title,unlocked}. */
const resolveBlock = (state) => {
  if (state.mode !== "exam" || state.examLecture === null || state.examLecture === undefined) return null;
  const block = blockForLecture(state.examLecture);
  if (!block) return null;
  const stat = blockState(block.id);
  return { id: block.id, title: block.title, unlocked: Boolean(stat && stat.unlocked) };
};

const actionButton = (item, variant) => {
  if (!item) return "";
  return `<button class="btn${variant ? ` ${variant}` : ""}" type="button" data-action="${item.action}"${
    item.block ? ` data-block="${item.block}"` : ""
  }>${escapeHtml(item.label)}</button>`;
};

const renderMistakes = (model) => {
  const head = (count, toggle) => `
      <div class="mistakes__head">
        <h2 id="mistakes-title">Разбор ошибок</h2>
        <span class="mistakes__count">${count}</span>${
          toggle
            ? `
        <button class="mistakes__toggle" type="button" data-action="toggle-mistakes" aria-expanded="true">свернуть <span aria-hidden="true">⌃</span></button>`
            : ""
        }
      </div>`;

  if (!model.mistakes.length) {
    return `
    <section class="mistakes" aria-labelledby="mistakes-title">${head(`0 из ${model.total}`, false)}
      <p class="mistakes__empty">✓ ошибок нет</p>
    </section>`;
  }

  const rows = model.mistakes
    .map((mistake, position) => {
      const open = position === 0;
      return `
      <div class="mistake${open ? " is-open" : ""}">
        <button class="mistake__row" type="button" data-action="toggle-mistake" data-index="${mistake.index}" aria-expanded="${open}" aria-controls="mistake-body-${mistake.index}">
          <span class="mistake__x" aria-hidden="true">✕</span>
          <span>
            <span class="mistake__q">${escapeHtml(mistake.question)}</span>
            <span class="mistake__sum"><span class="sr-only">твой ответ: </span><span class="is-bad">${escapeHtml(mistake.your)}</span> → <span class="sr-only">верный ответ: </span><span class="is-ok">${escapeHtml(mistake.correct)}</span></span>
          </span>
          <span class="mistake__chev" aria-hidden="true">${open ? "⌃" : "⌄"}</span>
        </button>
        <div class="mistake__body" id="mistake-body-${mistake.index}">
          <div class="mline"><span class="mlabel">твой ответ</span><p class="mtext mtext--bad">${escapeHtml(mistake.your)}</p></div>
          <div class="mline"><span class="mlabel">верный ответ</span><p class="mtext mtext--ok">${escapeHtml(mistake.correct)}</p></div>
          <p class="mexplain">${escapeHtml(mistake.explain)}</p>
        </div>
      </div>`;
    })
    .join("");

  return `
    <section class="mistakes" aria-labelledby="mistakes-title">${head(`${model.mistakesCount} из ${model.total}`, true)}${rows}
    </section>`;
};

export const renderResult = ({ app, state }) => {
  const model = buildResultModel({
    queue: state.queue,
    answers: state.answers,
    mode: state.mode,
    examElapsed: state.examElapsed,
    examLecture: state.examLecture,
    block: resolveBlock(state),
  });

  /* #128: в plan-режиме экран результата не показывается вовсе — разбор
     остаётся в пункте, дальше ведёт plan-advance. */
  const actions = model.actions;

  const protocol = `
      <div><dt>score</dt><dd>${model.score}</dd></div>
      <div><dt>status</dt><dd class="${model.passed ? "is-pass" : "is-fail"}">${model.status}</dd></div>
      <div><dt>threshold</dt><dd>${PASS_PERCENT}%</dd></div>
      <div><dt>questions</dt><dd>${model.total}</dd></div>${
        model.time ? `
      <div><dt>time</dt><dd>${model.time}</dd></div>` : ""
      }`;

  /* 0.251 (ADR-114, этап 4): шапки в fullscreen нет — контекст даём подписью */
  const resultKicker = () => {
    if (state.mode === "exam" && state.examLecture !== null && state.examLecture !== undefined) {
      return `Лекция ${Number(state.examLecture) + 1} · экзамен`;
    }
    if (state.quizLecture !== null && state.quizLecture !== undefined) {
      return `Лекция ${Number(state.quizLecture) + 1} · вопросы`;
    }
    if (state.practiceBlock) return "Практический блок · итог";
    return "Итог";
  };

  app.innerHTML = `
    <div class="result-screen">
      <p class="result-kicker">${escapeHtml(resultKicker())}</p>
      <h1 class="sr-only" tabindex="-1" data-screen-focus>Результат: ${model.percent}%, ${model.correct} из ${model.total}</h1>
      <span class="result-big${model.passed ? " is-pass" : ""}">${model.percent}<small>%</small></span>
      <p class="result-stat"><span>${model.questionsLabel}</span><span>·</span><span>порог ${PASS_PERCENT}%</span></p>${
        model.gapText
          ? `
      <p class="result-gap${model.passed ? " is-pass" : ""}">${escapeHtml(model.gapText)}</p>`
          : ""
      }
      <dl class="result-protocol">${protocol}
      </dl>
      <div class="result-actions">${actionButton(actions.primary, "btn--primary")}${
        actionButton(actions.secondary, "")
      }${
        actions.row.length
          ? `<div class="result-actions__row">${actions.row
              .map((item) => actionButton(item, "btn--secondary"))
              .join("")}</div>`
          : ""
      }
      </div>${renderMistakes(model)}
    </div>
  `;
};

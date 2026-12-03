/* Экраны вопроса и результата: вынесены из app.js. */

import { escapeHtml, plural, formatTime } from "../util.js?v=0.143";
import { TOPICS } from "../data.js?v=0.143";
import { PASS_PERCENT } from "../lecture-state.js?v=0.143";
import { blockForLecture } from "../practice-blocks.js?v=0.143";
import { blockState } from "../practice-state.js?v=0.143";

const LETTERS = ["A", "B", "C", "D", "E"];

const optionClass = (state, option, index) => {
  const classes = ["option"];
  if (!state.checked) {
    if (state.selected === index) classes.push("is-selected");
    return classes.join(" ");
  }
  if (option.ok) classes.push("is-correct");
  else if (state.selected === index) classes.push("is-wrong");
  else classes.push("is-dimmed");
  return classes.join(" ");
};

export const renderQuiz = ({ app, state }) => {
  const question = state.queue[state.index];
  const total = state.queue.length;
  const percent = Math.round(((state.index + 1) / total) * 100);
  const last = state.index === total - 1;
  const isExam = state.mode === "exam";
  const locked = !isExam && state.checked;

  const options = question.options
    .map(
      (option, index) => `
      <button class="${optionClass(state, option, index)}${state.checked && state.selected === index ? " option--chosen" : ""}"
              data-action="select"
              data-index="${index}"
              aria-pressed="${state.selected === index}"
              ${locked ? "disabled" : ""}>
        <span class="option__key"><span>${LETTERS[index]}</span></span>
        <span class="option__text">${escapeHtml(option.text)}</span>
        ${state.checked && state.selected === index ? '<span class="option__badge">твой выбор</span>' : ""}
      </button>`
    )
    .join("");

  let feedback = "";
  if (!isExam && state.checked) {
    const isOk = state.answers[state.index].ok;
    const correctText = question.options.find((option) => option.ok).text;
    const selectedWrong =
      state.selected !== null &&
      !question.options[state.selected].ok &&
      question.options[state.selected].wrong;

    const wrongList = selectedWrong
      ? `<div class="wrong-list">
           <div class="wrong-list__title">Почему твой вариант не подошёл</div>
           <p class="wrong-list__text">${escapeHtml(question.options[state.selected].wrong)}</p>
         </div>`
      : "";

    feedback = `
      <div class="feedback ${isOk ? "is-ok" : "is-bad"}">
        <div class="feedback__head">
          <span class="feedback__status">${isOk ? "Верно" : "Неверно"}</span>
        </div>
        <div class="feedback__answer">
          <span class="feedback__label">Правильный ответ</span>
          <p>${escapeHtml(correctText)}</p>
        </div>
        <p class="feedback__text">${escapeHtml(question.explain)}</p>
        ${wrongList}
      </div>`;
  }

  let actionButton;
  if (isExam) {
    actionButton = `<button class="btn btn--primary" data-action="next" ${state.selected === null ? "disabled" : ""}>${
      last ? "Завершить экзамен" : "Далее"
    } →</button>`;
  } else if (state.checked) {
    actionButton = `<button class="btn btn--primary" data-action="next">${last ? "Показать результат" : "Дальше"} →</button>`;
  } else {
    actionButton = `<button class="btn btn--primary" data-action="check" ${state.selected === null ? "disabled" : ""}>Проверить</button>`;
  }

  const counter = isExam
    ? `${state.index + 1} / ${total} · <span class="timer" data-timer>${formatTime(state.examDeadline - Date.now())}</span>`
    : "";

  app.innerHTML = `
    <div class="quiz-head">
      <span class="quiz-head__topic">${escapeHtml(state.title)}</span>
      <span class="quiz-head__count">${counter}</span>
    </div>
    <div class="quiz-progress">
      <div class="progress"><div class="progress__fill" style="--w:${percent}%"></div></div>
      <span class="quiz-progress__label">${isExam ? "Экзамен" : "Вопрос"} ${state.index + 1} из ${total}</span>
    </div>

    <section class="question">
      ${isExam ? '<div class="question__tag">Экзамен</div>' : ""}
      <h2 class="question__text">${escapeHtml(question.q)}</h2>
      ${question.code ? `<pre class="code-block"><code>${escapeHtml(question.code)}</code></pre>` : ""}
      <div class="options">${options}</div>
      ${feedback}
    </section>

    <div class="actions">${actionButton}</div>
  `;
};

/* ---------- Экран результата ---------- */

const scoreMessage = (percent) => {
  if (percent === 100) return ["Идеально 🎉", "Все вопросы закрыты. Можно переходить к следующему уроку."];
  if (percent >= PASS_PERCENT) return ["Хорошо 👍", "База есть. Пробегись по ошибкам ниже — и будет отлично."];
  if (percent >= 50) return ["Половина пути", "Основное уловил, но часть тем стоит перечитать в конспекте."];
  return ["Стоит повторить", "Ничего страшного: прочитай пояснения к ошибкам и пройди ещё раз."];
};

export const renderResult = ({ app, state }) => {
  const total = state.queue.length;
  const correct = state.answers.filter((answer) => answer.ok).length;
  const percent = Math.round((correct / total) * 100);
  const isExam = state.mode === "exam";
  const passed = percent >= PASS_PERCENT;
  /* Точка входа в практику — по лучшему результату экзамена (best), а не по
     текущей попытке: неудачная пересдача не прячет уже открытый блок. */
  const block = isExam && state.examLecture !== null && state.examLecture !== undefined
    ? blockForLecture(state.examLecture)
    : null;
  const blockStat = block ? blockState(block.id) : null;
  const blockNext = Boolean(block && blockStat && blockStat.unlocked);
  const color = passed ? "var(--ok)" : percent >= 50 ? "var(--accent)" : "var(--bad)";
  const pluralQuestions = plural(total, "вопрос", "вопроса", "вопросов");

  const mistakes = state.queue
    .map((question, index) => ({ question, answer: state.answers[index] }))
    .filter((item) => !item.answer.ok);

  const topicTitle = (topicId) => {
    const topic = TOPICS.find((item) => item.id === topicId);
    return topic ? topic.title : "Тема";
  };

  const byTopic = new Map();
  for (const item of mistakes) {
    const id = item.question.src && item.question.src.topicId;
    if (!id) continue;
    const current = byTopic.get(id) || { id, count: 0, hint: "" };
    current.count += 1;
    if (!current.hint) current.hint = item.question.explain || "";
    byTopic.set(id, current);
  }
  const errorTopics = [...byTopic.values()].slice(0, 4);

  const errorLines = errorTopics.length
    ? errorTopics
        .map((topic) => {
          const topicData = TOPICS.find((item) => item.id === topic.id);
          const topicTotal = topicData ? topicData.questions.length : null;
          const hint = topic.hint.replace(/\s+/g, " ").trim().slice(0, 90);
          return `<div class="result-term__error">
            <b>!</b>
            <span>${escapeHtml(topicTitle(topic.id))} <span class="result-term__muted">${topic.count}${topicTotal ? `/${topicTotal}` : ""}</span><span class="result-term__hint">→ ${escapeHtml(hint)}${hint.length >= 90 ? "…" : ""}</span></span>
          </div>`;
        })
        .join("")
    : `<div class="result-term__line"><span class="result-term__ok">✓</span> ошибок нет</div>`;

  const mistakesHtml = mistakes.length
    ? `<h2 class="section-title"><span>Разбор ошибок</span><span>${mistakes.length}</span></h2>
       <div class="mistakes">${mistakes
         .map(({ question, answer }) => {
           const picked =
             answer.selected === null
               ? `<span class="mistake__none">Без ответа</span>`
               : `<b>${escapeHtml(question.options[answer.selected].text)}</b>`;
           return `
         <div class="mistake">
           <div class="mistake__q">${escapeHtml(question.q)}</div>
           <div class="mistake__row mistake__row--bad">Твой ответ: ${picked}</div>
           <div class="mistake__row mistake__row--ok">Правильно: <b>${escapeHtml(question.options[answer.correct].text)}</b></div>
           <div class="mistake__row">${escapeHtml(question.explain)}</div>
         </div>`;
         })
         .join("")}</div>`
    : "";

  app.innerHTML = `
    <h1 class="sr-only">Результат: ${percent}%, ${correct} из ${total}</h1>
    <section class="result result--terminal">
      <div class="result-score">
        <b style="color:${color}">${percent}<small>%</small></b>
        <span>${correct} из ${total} ${pluralQuestions}</span>
      </div>

      <div class="result-term">
        <div class="result-term__bar"><span class="result-term__dots"><i></i><i></i><i></i></span> java-time — результат</div>
        <div class="result-term__body">
          <div><span class="result-term__muted">$</span> java-time result${isExam ? " --exam" : ""}</div>
          <div><span class="result-term__ok">score:</span> <b>${percent}%</b> <span class="result-term__muted">(${correct}/${total})</span></div>
          <div><span class="result-term__ok">status:</span> <b style="color:${color}">${passed ? "PASS" : "FAIL"}</b> <span class="result-term__muted">threshold ${PASS_PERCENT}%</span></div>
          <div><span class="result-term__ok">${isExam ? "time:" : "questions:"}</span> ${isExam ? formatTime(state.examElapsed || 0) : total}</div>
          <div class="result-term__divider"></div>
          ${errorLines}
        </div>
      </div>

      <div class="result-actions">
        ${mistakes.length ? `<button class="btn btn--primary" data-action="retry-mistakes">Повторить ошибки (${mistakes.length})</button>` : ""}
        ${blockNext ? `<button class="btn${mistakes.length ? "" : " btn--primary"}" data-action="open-practice-block" data-block="${block.id}">Дальше: ${escapeHtml(block.title)} →</button>` : ""}
        <div class="result-actions__row">
          <button class="btn" data-action="retry">${isExam ? "Новый экзамен" : "Пройти заново"}</button>
          <button class="btn" data-action="exit">К темам</button>
        </div>
      </div>
    </section>
    ${mistakesHtml}
  `;
};

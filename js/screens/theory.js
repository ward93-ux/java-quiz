/* Экран теории (#126, композиция B): одна поверхность, степпер, тезис,
   проверка под разделителем, липкая панель и финал. Механики приходят из
   theory-mechanics.js; экран не знает их типов. */

import { LECTURES } from "../lectures.js?v=0.273";
import { escapeHtml } from "../util.js?v=0.273";
import { lectureState } from "../lecture-state.js?v=0.273";
import { practiceForLecture } from "../lecture-state.js?v=0.273";
import {
  theoryCards,
  theoryCardPosition,
  theoryStats
} from "../theory-state.js?v=0.273";
import { loadTheory } from "../storage.js?v=0.273";
import { mechanicFor, isUsableCheck } from "../theory-mechanics.js?v=0.273";

const lectureNumber = (id) => Number(id) + 1;

const recordOf = (progress, cardId) => {
  const cards = progress && progress.cards;
  return (cards && cards[cardId]) || null;
};

const cardDone = (progress, cardId) => Boolean(recordOf(progress, cardId)?.done);

const stepsHtml = (progress, queue, index) => {
  if (!queue.length) return "";
  return `<div class="theory-steps" aria-hidden="true">${queue
    .map((cardId, step) => {
      const done = cardDone(progress, cardId);
      const now = step === index;
      const className = now ? " class=\"is-now\"" : done ? " class=\"is-done\"" : "";
      return `<i${className}></i>`;
    })
    .join("")}</div>`;
};

const feedbackHtml = (result) => {
  if (!result) return "";
  if (result.tone === "ok") {
    return `<div class="theory-feedback is-ok" role="status" aria-live="polite">
      <p class="theory-feedback__status">${escapeHtml(result.title)}</p>
      <p class="theory-feedback__text">${escapeHtml(result.explain)}</p>
    </div>`;
  }
  if (result.tone === "reveal") {
    return `<div class="theory-feedback is-reveal" role="status" aria-live="polite">
      <p class="theory-feedback__status">${escapeHtml(result.title)}</p>
      <p class="theory-feedback__label">верный ответ</p>
      <p class="theory-feedback__quote">${escapeHtml(result.correctText)}</p>
      <p class="theory-feedback__text">${escapeHtml(result.explain)}</p>
    </div>`;
  }
  return `<div class="theory-feedback" role="status" aria-live="polite">
    <p class="theory-feedback__status">${escapeHtml(result.title)}</p>
    <p class="theory-feedback__text">Этот вариант не подходит — прочитай подсказку и попробуй ещё раз.</p>
    ${
      result.narrowed
        ? `<p class="theory-feedback__text">Сузили выбор: остались верный вариант и один дистрактор.</p>`
        : ""
    }
  </div>`;
};

const hintHtml = (result, attempt) => {
  if (!result || !result.hint) return "";
  return `<div class="theory-hint">
    <p class="theory-hint__label">подсказка ${Math.max(1, attempt.attempt)} из 2</p>
    <p class="theory-hint__text">${escapeHtml(result.hint)}</p>
  </div>`;
};

const checkHtml = (card, attempt) => {
  const check = card.check;
  const mechanic = mechanicFor(check && check.type);
  if (!mechanic || !isUsableCheck(check)) {
    return `<div class="theory-check">
      <p class="theory-check__prompt">Проверка недоступна</p>
      <p class="theory-card__text">Эту карточку можно прочитать и перейти дальше.</p>
    </div>`;
  }
  const model = mechanic.model(check, {
    answer: attempt.answer,
    checked: attempt.checked,
    ok: attempt.ok,
    attempt: attempt.attempt,
    narrowed: attempt.narrowed,
    revealed: attempt.revealed
  });
  const result = attempt.checked
    ? mechanic.result(check, {
        ok: attempt.ok,
        attempt: attempt.attempt,
        checked: attempt.checked
      })
    : null;
  return `<section class="theory-check" aria-labelledby="theory-prompt">
    <p class="theory-check__prompt" id="theory-prompt">${escapeHtml(model.prompt)}</p>
    ${mechanic.render(model)}
    ${feedbackHtml(result)}
    ${hintHtml(result, attempt)}
  </section>`;
};

const readOnlyHtml = () => `<div class="theory-check">
  <p class="theory-check__prompt"><span class="theory-tag">без проверки</span> Эта карточка не идёт в повторение</p>
  <p class="theory-card__text">Прочитай тезис и переходи дальше — карточка засчитается.</p>
</div>`;

const blockContent = (content, card) => {
  const block =
    content && Array.isArray(content.summary)
      ? content.summary.find((item) => item.id === card.block)
      : null;
  return {
    ...card,
    heading: block ? block.heading : "",
    text: block ? block.text : "",
    code: block ? block.code || "" : ""
  };
};

const cardHtml = (card, lectureId, progress, attempt, index, queue) => {
  const position = theoryCardPosition(
    { cards: theoryCards(lectureId), queue },
    card.id
  );
  const check = card.check;
  const usable = check ? isUsableCheck(check) : false;
  const summaryCode = usable || !check ? card.code || "" : "";
  const isLast = index >= queue.length - 1;
  const nextLabel = isLast ? "Завершить" : "Дальше";
  let barAction = "theory-next";
  let barLabel = nextLabel;
  let disabled = false;

  if (check && usable) {
    if (!attempt.checked) {
      barAction = "theory-check";
      barLabel = "Проверить";
      disabled = attempt.answer === null;
    } else if (!attempt.ok && !attempt.revealed) {
      barAction = "theory-check";
      barLabel = "Проверить ещё";
      disabled = attempt.answer === null;
    }
  }

  const checkBody = !check ? readOnlyHtml() : checkHtml(card, attempt);
  return `
    <article class="theory-card" aria-labelledby="theory-card-title">
      <p class="theory-card__kicker">Тезис ${position}</p>
      <h1 class="theory-card__title" id="theory-card-title" tabindex="-1" data-screen-focus>${escapeHtml(
        card.heading
      )}</h1>
      <div class="theory-card__body"><p>${escapeHtml(card.text)}</p></div>
      ${
        summaryCode
          ? `<pre class="theory-code"><code>${escapeHtml(summaryCode)}</code></pre>`
          : ""
      }
      <button class="theory-link" type="button" data-action="theory-read">
        <span>Читать всю теорию</span><span class="theory-link__arrow" aria-hidden="true">→</span>
      </button>
      ${checkBody}
    </article>
    <div class="theory-fade" aria-hidden="true"></div>
    <footer class="theory-bar">
      <button class="btn btn--primary" type="button" data-action="${barAction}"${
        disabled ? " disabled" : ""
      }>${barLabel}</button>
    </footer>`;
};

const finishHtml = (lectureId, stats) => {
  const practiceAvailable = practiceForLecture(lectureId).length > 0;
  const nextContent = LECTURES.find((item) => Number(item.id) === Number(lectureId) + 1) || null;
  const nextUnlocked = Boolean(nextContent && lectureState(nextContent.id).unlocked);
  const backPrimary = !practiceAvailable && !nextUnlocked;
  return `
    <div class="theory-finish">
      <h1 class="theory-finish__title" data-screen-focus tabindex="-1">Теория пройдена</h1>
      <p class="theory-finish__text">${stats.done} из ${stats.total} карточек. Числа считаются за всё время.</p>
      <div class="theory-finish__stats">
        <div class="theory-finish__stat"><b>${stats.done} / ${stats.total}</b><span>карточек</span></div>
        <div class="theory-finish__stat"><b>${stats.firstTry}</b><span>с первой попытки</span></div>
        <div class="theory-finish__stat"><b>${stats.withHelp}</b><span>с подсказкой или разбором</span></div>
      </div>
      <div class="theory-finish__actions">
        ${
          practiceAvailable
            ? `<button class="btn btn--primary" type="button" data-action="theory-practice" data-lecture="${lectureId}">К практике</button>`
            : ""
        }
        ${
          nextUnlocked
            ? `<button class="btn" type="button" data-action="theory-next-lecture" data-lecture="${nextContent.id}">Следующая лекция</button>`
            : ""
        }
        <button class="btn${backPrimary ? " btn--primary" : ""}" type="button" data-action="theory-back">Назад к лекции</button>
      </div>
    </div>`;
};

export const renderTheory = ({ app, state }) => {
  const lectureId = Number(state.theoryLectureId);
  const content = LECTURES.find((item) => Number(item.id) === lectureId) || null;
  const cards = content ? theoryCards(lectureId) : [];
  const progress = loadTheory();

  if (!content || !cards.length) {
    app.innerHTML = `
      <section class="theory-screen">
        <header class="theory-head">
          <p class="theory-head__kicker">Теория</p>
        </header>
        <p class="theory-card__text">Теория не найдена.</p>
        <footer class="theory-bar">
          <button class="btn btn--primary" type="button" data-action="theory-back">К лекции</button>
        </footer>
      </section>`;
    return;
  }

  const kit = {
    cards,
    queue: Array.isArray(state.theoryQueue) && state.theoryQueue.length
      ? state.theoryQueue
      : cards.map((card) => card.id)
  };
  const queue = kit.queue;
  const stats = theoryStats(lectureId, progress);
  const attempt = state.theoryAttempt || {
    cardId: null,
    answer: null,
    checked: false,
    ok: false,
    attempt: 0,
    hinted: 0,
    narrowed: false,
    revealed: false,
    done: false
  };

  if (state.theoryFinished) {
    app.innerHTML = `
      <section class="theory-screen theory-screen--finish">
        <header class="theory-head">
          <p class="theory-head__kicker">Теория · лекция ${lectureNumber(lectureId)}</p>
          <button class="theory-link" type="button" data-action="theory-read"><span>Читать всю теорию</span><span class="theory-link__arrow" aria-hidden="true">→</span></button>
        </header>
        ${finishHtml(lectureId, stats)}
      </section>`;
    return;
  }

  const index = Math.max(0, Math.min(queue.length - 1, Number(state.theoryIndex) || 0));
  const cardId = queue[index];
  const card = cards.find((item) => item.id === cardId) || null;
  const view = card ? blockContent(content, card) : null;
  if (!view) {
    app.innerHTML = `
      <section class="theory-screen">
        <header class="theory-head">
          <p class="theory-head__kicker">Теория · лекция ${lectureNumber(lectureId)}</p>
        </header>
        <p class="theory-card__text">Карточка не найдена.</p>
        <footer class="theory-bar">
          <button class="btn btn--primary" type="button" data-action="theory-back">К лекции</button>
        </footer>
      </section>`;
    return;
  }

  app.innerHTML = `
    <section class="theory-screen">
      <header class="theory-head">
        <p class="theory-head__kicker">Теория · лекция ${lectureNumber(lectureId)}</p>
        <span class="theory-head__count">${index + 1} / ${queue.length}</span>
      </header>
      ${stepsHtml(progress, queue, index)}
      ${cardHtml(view, lectureId, progress, attempt, index, queue)}
    </section>`;
};

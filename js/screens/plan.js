/* #128: карточка плана на главной, итог дня и служебные листы.
   Списка пунктов больше нет: пункт открывается прогоном, а route `plan`
   показывает только финальный экран дня. */

import { escapeHtml, plural } from "../util.js?v=0.291";
import { dayLabel } from "../daily-series.js?v=0.291";
import { planFinalModel } from "../plan-run.js?v=0.291";
import { repeatSheetModel } from "../repeat-choice.js?v=0.291";
import { markSeriesDayNotified } from "../storage.js?v=0.291";
import { showModal } from "../ui.js?v=0.291";

/* ---------- карточка ---------- */

const extraLine = (extra) => {
  const terms = Math.max(0, Number(extra && extra.terms) || 0);
  const questions = Math.max(0, Number(extra && extra.questions) || 0);
  return [
    terms ? `${terms} ${plural(terms, "термин", "термина", "терминов")}` : "",
    questions ? `${questions} ${plural(questions, "вопрос", "вопроса", "вопросов")}` : "",
  ].filter(Boolean).join(" и ");
};

const seriesLineText = (card) => (card.seriesText ? escapeHtml(card.seriesText) : "");

export const planCardHtml = (card, { compact = false } = {}) => {
  if (!card || !card.visible) return "";

  const review = card.mode === "review-questions" || card.mode === "review-terms";
  const meter =
    card.meter && !review
      ? `<div class="meter" aria-hidden="true"><span class="meter__fill" style="--w:${card.percent}%"></span></div>`
      : "";
  const meterRow =
    card.remaining && !review
      ? `<div class="meter-row"><span>${seriesLineText(card)}</span><span>${escapeHtml(card.remaining)}</span></div>`
      : "";
  const banner = card.banner ? `<p class="home-plan__banner">${escapeHtml(card.banner)}</p>` : "";
  const meta = card.meta ? `<p class="home-plan__meta">${escapeHtml(card.meta)}</p>` : "";
  const note = card.note ? `<p class="home-plan__note">${escapeHtml(card.note)}</p>` : "";
  /* #47, вариант B: без заголовка — одна фактическая строка остатков и
     залитая кнопка на всю ширину. */
  const extra = card.extra
    ? `<section class="home-repeat" aria-label="Повторить"><p class="home-repeat__meta">Ещё ${extraLine(
        card.extra
      )}</p><button class="btn btn--primary home-repeat__cta" data-action="plan-extra" type="button">Повторить</button></section>`
    : "";
  const link = card.link
    ? `<button class="home-plan__link home-plan__link--plain" data-action="${card.link.action}" type="button"><span>${escapeHtml(
        card.link.label
      )}</span><span aria-hidden="true">→</span></button>`
    : "";
  const secondary = card.secondary
    ? `<button class="home-plan__link home-plan__link--plain" data-action="${card.secondary.action}" type="button"><span>${escapeHtml(
        card.secondary.label
      )}</span><span aria-hidden="true">→</span></button>`
    : "";
  const actionAttrs = (data = {}) => {
    let attrs = "";
    if (data.lecture !== undefined) attrs += ` data-lecture="${escapeHtml(data.lecture)}"`;
    if (data.block !== undefined) attrs += ` data-block="${escapeHtml(data.block)}"`;
    if (data.state !== undefined) attrs += ` data-state="${escapeHtml(data.state)}"`;
    if (data.topic !== undefined) attrs += ` data-topic="${escapeHtml(data.topic)}"`;
    return attrs;
  };
  const primary = card.primary
    ? `<button class="btn btn--primary home-plan__cta" data-action="${card.primary.action}"${actionAttrs(
        card.primary.actionData
      )} type="button">${escapeHtml(card.primary.label)}</button>`
    : "";
  /* compact — главная: состав скрыт, но счётчик и строка итога остаются. */
  const count = card.count
    ? `<span class="home-plan__count">${escapeHtml(card.count)}</span>`
    : "";
  const composition = !compact && card.composition
    ? `<p class="home-plan__meta">${escapeHtml(card.composition)}</p>`
    : "";

  return `
    <section class="home-plan${review ? " home-plan--review" : ""}" aria-label="${escapeHtml(card.aria || "План на сегодня")}">
      ${card.kicker ? `<p class="home-plan__kicker"><span>${escapeHtml(card.kicker)}</span></p>` : ""}
      <div class="home-plan__head">
        <h2 class="home-plan__title" tabindex="-1" data-screen-focus>${escapeHtml(card.title)}</h2>
        ${count}
      </div>
      ${meter}
      ${meterRow}
      ${banner}
      ${composition}
      ${meta}
      ${note}
      ${extra}
      ${link}
      ${primary}
      ${secondary}
    </section>`;
};

/* ---------- листы ---------- */

const showMissedSheet = (missed, onHome) => {
  showModal({
    sheet: true,
    grab: true,
    text: true,
    kicker: `${dayLabel(missed.day)} · день закрыт · МСК`,
    title: "День не засчитан",
    body: `
      <p class="modal__text">Закрыто ${missed.done} из ${missed.total} — день не засчитан</p>
      <p class="plan-sheet__series">серия прервана</p>
      <p class="modal__text">Серия начнётся заново с первого полного плана.</p>`,
    actions: [{ label: "На главную", variant: "primary", onClick: onHome }],
  });
};

const showRepeatChoiceSheet = (sheet, onHome) => {
  const body = `
    <p class="modal__text">${escapeHtml(sheet.text)}</p>
    <div class="plan-sheet__rows">
      ${sheet.rows
        .map(
          (row) =>
            `<button class="plan-sheet__row" type="button" data-action="${row.action}"><span>${escapeHtml(
              row.label
            )}</span><span class="plan-sheet__arrow" aria-hidden="true">→</span></button>`
        )
        .join("")}
    </div>`;
  showModal({
    sheet: true,
    grab: true,
    text: true,
    title: sheet.title,
    body,
    actions: [{ label: "На главную", onClick: onHome }],
  });
};

/* Полный набор служебных листов дня. #128: лист «План выполнен» больше
   не показывается — его заменил итог дня. */
export const maybePlanSheets = ({ missed, onHome = () => {} } = {}) => {
  if (missed && missed.done > 0 && missed.done < missed.total) {
    markSeriesDayNotified(missed.day);
    showMissedSheet(missed, onHome);
  }
};

export const openRepeatChoice = (counts, onHome = () => {}) => {
  const sheet = repeatSheetModel(counts);
  if (!sheet) return false;
  showRepeatChoiceSheet(sheet, onHome);
  return true;
};

/* ---------- итог дня ---------- */

const actionButton = (item, variant) => {
  if (!item) return "";
  return `<button class="btn ${variant || ""}" type="button" data-action="${item.action}">${escapeHtml(
    item.label
  )}</button>`;
};

const finalRow = (row) => `
        <li>
          <span class="plan-end__mark is-${row.tone}" aria-hidden="true">${row.mark}</span>
          <span class="plan-end__item">${escapeHtml(row.label)}</span>
        </li>`;

/* route `plan` — только итог дня (§3.3, AC-22). */
export const renderPlan = ({ app, plan, rollover = false }) => {
  if (!plan) {
    app.innerHTML = `
      <section class="plan-end">
        <p class="plan-end__kicker">План · МСК</p>
        <h1 class="plan-end__title" tabindex="-1" data-screen-focus>План не собран</h1>
        <p class="plan-end__note">Вернись на главную — план соберётся из доступных задач.</p>
        <div class="plan-end__actions">
          <button class="btn btn--primary" data-action="nav-home" type="button">На главную</button>
        </div>
      </section>`;
    return;
  }

  const model = planFinalModel(plan, { rollover });
  const percent = model.percent === null ? "—" : `${model.percent}%`;
  const percentLabel = model.percent === null ? "статистика недоступна" : "верно";
  const rows = model.rows.length
    ? `<section class="plan-end__errors" aria-labelledby="plan-end-list">
        <h2 class="plan-end__sub" id="plan-end-list">${model.listTitle}</h2>
        <ul>${model.rows.map(finalRow).join("")}</ul>
      </section>`
    : "";

  app.innerHTML = `
    <section class="plan-end" data-plan-final>
      <div class="plan-end__body">
        <p class="plan-end__kicker">План · ${escapeHtml(dayLabel(plan.day))} · МСК</p>
        <h1 class="plan-end__title" tabindex="-1" data-screen-focus>${escapeHtml(model.title)}</h1>
        <div class="plan-end__score">
          <div class="plan-end__done">
            <b>${model.stats.done} / ${model.stats.total}</b>
            <span>пунктов закрыто</span>
          </div>
          <div class="plan-end__pct is-${model.percentTone}">
            <b>${percent}</b>
            <span>${percentLabel}</span>
          </div>
        </div>
        ${model.split ? `<p class="plan-end__split">${escapeHtml(model.split)}</p>` : ""}
        ${model.knownNote ? `<p class="plan-end__note">${escapeHtml(model.knownNote)}</p>` : ""}
        ${rows}
        ${model.note ? `<p class="plan-end__note">${escapeHtml(model.note)}</p>` : ""}
      </div>
      <div class="plan-end__actions">
        ${actionButton(model.actions.primary, "btn--primary")}
        ${actionButton(model.actions.secondary, "")}
      </div>
    </section>`;
};

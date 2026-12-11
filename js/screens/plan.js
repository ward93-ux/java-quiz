/* Экран «План на сегодня» (#47) и листы complete / day-missed / repeat-choice.
   Одна карточка-композиция используется и на главной, и на экране плана. */

import { escapeHtml, plural } from "../util.js?v=0.270";
import { dayLabel } from "../daily-series.js?v=0.270";
import { planTotals } from "../daily-plan.js?v=0.270";
import { planItemMeta, planItemStatus } from "../daily-plan-service.js?v=0.270";
import { repeatSheetModel } from "../repeat-choice.js?v=0.270";
import { markPlanCelebrated, markSeriesDayNotified, loadTheory } from "../storage.js?v=0.270";
import { lectureStates } from "../lecture-state.js?v=0.270";
import { THEORY } from "../theory-cards.js?v=0.270";
import { theoryStats } from "../theory-state.js?v=0.270";
import { showModal } from "../ui.js?v=0.270";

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
  /* compact — главная: у выполненного плана только название, полоса и
     зелёная галочка; на экране плана счётчик и состав остаются. */
  const count = card.count && !compact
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

const showCompleteSheet = (card, plan, onHome) => {
  const { total } = planTotals(plan);
  const series =
    card.series > 0
      ? `серия ${card.series} ${card.series % 10 === 1 && card.series % 100 !== 11 ? "день" : [2, 3, 4].includes(card.series % 10) && ![12, 13, 14].includes(card.series % 100) ? "дня" : "дней"}`
      : "";
  showModal({
    sheet: true,
    grab: true,
    text: true,
    kicker: `План · ${dayLabel(plan.day)} · МСК`,
    title: "План выполнен",
    body: `
      <p class="plan-sheet__big">${total} из ${total}</p>
      ${series ? `<p class="plan-sheet__series">${escapeHtml(series)}</p>` : ""}
      <p class="modal__text">${escapeHtml(card.composition || "")}</p>`,
    actions: [{ label: "На главную", variant: "primary", onClick: onHome }],
  });
};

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

/* Полный набор листов дня: вызывается после рендера главной и экрана плана,
   чтобы модалка не попадала в кадр незавершённого DOM. */
export const maybePlanSheets = ({ card, plan, missed, onHome = () => {} } = {}) => {
  if (missed && missed.done > 0 && missed.done < missed.total) {
    markSeriesDayNotified(missed.day);
    showMissedSheet(missed, onHome);
    return;
  }
  if (card && card.state === "plan-complete" && plan && !plan.celebrated) {
    markPlanCelebrated();
    showCompleteSheet(card, plan, onHome);
  }
};

export const openRepeatChoice = (counts, onHome = () => {}) => {
  const sheet = repeatSheetModel(counts);
  if (!sheet) return false;
  showRepeatChoiceSheet(sheet, onHome);
  return true;
};

const itemRowHtml = (item, index) => {
  const classes = [
    "route-row",
    item.status === "done" ? "is-done" : "",
    item.status === "unavailable" ? "is-unavailable" : "",
  ]
    .filter(Boolean)
    .join(" ");
  return `
    <button class="${classes}" data-action="plan-item" data-type="${item.type}" data-ref="${escapeHtml(
    item.ref
  )}" type="button">
      <span class="route-row__num">${String(index + 1).padStart(2, "0")}</span>
      <span class="route-row__body">
        <span class="route-row__title">${escapeHtml(item.title)}</span>
        <span class="route-row__meta">${escapeHtml(planItemMeta(item))}</span>
      </span>
      <span class="route-row__status">${planItemStatus(item)}</span>
    </button>`;
};

/* ---------- экран ---------- */

export const renderPlan = ({ app, card, view, onHome }) => {
  const plan = view.plan;
  const day = view.today;
  const actions = [];
  const planMode = card.mode === "plan";

  if (planMode && card.state === "plan-complete") {
    actions.push('<button class="btn btn--primary" data-action="nav-home" type="button">На главную</button>');
  } else if (planMode) {
    actions.push(
      `<button class="btn btn--primary" data-action="plan-start" type="button">${escapeHtml(
        card.primary ? card.primary.label : "Продолжить"
      )}</button>`
    );
    actions.push('<button class="btn btn--secondary" data-action="nav-home" type="button">На главную</button>');
  } else if (card.mode === "free") {
    actions.push('<button class="btn btn--primary" data-action="nav-home" type="button">На главную</button>');
  } else {
    actions.push(
      `<button class="btn btn--primary" data-action="${card.primary.action}" type="button">${escapeHtml(
        card.primary.label
      )}</button>`
    );
    actions.push('<button class="btn btn--secondary" data-action="nav-home" type="button">На главную</button>');
  }

  const rows = planMode && plan && plan.items.length ? plan.items.map(itemRowHtml).join("") : "";
  const title = planMode ? "План на сегодня" : card.title;
  const meta = planMode ? card.composition : card.mode === "free" ? `План не собран: ${card.reason}` : card.meta;
  const meter = planMode
    ? `<div class="meter" aria-hidden="true"><span class="meter__fill" style="--w:${card.percent || 0}%"></span></div>`
    : "";
  /* #126: тихая ссылка на теорию, не пункт плана и не влияет на серию. */
  const theoryLink = (() => {
    const lecture = lectureStates().find(
      (item) => item.unlocked && THEORY[item.id]
    );
    if (!lecture) return "";
    const stats = theoryStats(lecture.id, loadTheory());
    return `<button class="home-plan__link home-plan__link--plain" type="button" data-action="open-theory" data-lecture="${lecture.id}" data-return-to="plan"><span>Теория · ${stats.done} / ${stats.total}</span><span aria-hidden="true">→</span></button>`;
  })();

  app.innerHTML = `
    <div class="plan-screen">
      <p class="plan-screen__kicker"><span>${escapeHtml(dayLabel(day))} · МСК</span></p>
      <div class="plan-screen__head">
        <h1 class="plan-screen__title" data-screen-focus tabindex="-1">${escapeHtml(title)}</h1>
        <span class="plan-screen__count">${escapeHtml(card.count || "")}</span>
      </div>
      ${meter}
      <p class="plan-screen__meta">${escapeHtml(meta || "")}</p>
      ${theoryLink}
      ${card.banner ? `<p class="home-plan__banner">${escapeHtml(card.banner)}</p>` : ""}
      ${card.note ? `<p class="home-plan__note">${escapeHtml(card.note)}</p>` : ""}
      <div class="rows plan-screen__rows">${rows || '<p class="prg-done">В плане нет пунктов.</p>'}</div>
      ${
        card.extra
          ? `<section class="home-repeat" aria-label="Повторить"><p class="home-repeat__meta">Ещё ${extraLine(
              card.extra
            )}</p><button class="btn btn--primary home-repeat__cta" data-action="plan-extra" type="button">Повторить</button></section>`
          : ""
      }
      <div class="plan-screen__actions">${actions.join("")}</div>
    </div>`;
};

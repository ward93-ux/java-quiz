/* #128: общая шапка пункта плана для трёх раннеров (вопрос/термин/код).
   Одна строка «ПЛАН ДНЯ · ТИП» + «N / M», под ней сегменты по пунктам. */

import { escapeHtml } from "./util.js?v=0.289";

export const planHeaderHtml = (run) => {
  if (!run) return "";
  const kicker = run.typeLabel ? `План дня · ${run.typeLabel}` : "План дня";
  const segments = run.segments
    .map((kind) => `<i${kind === "future" ? "" : ` class="is-${kind}"`}></i>`)
    .join("");
  return `
      <div class="plan-run">
        <span class="plan-run__kicker">${escapeHtml(kicker)}</span>
        <span class="plan-run__count">${escapeHtml(run.count)}</span>
      </div>
      <div class="plan-run__seg" aria-hidden="true">${segments}</div>`;
};

/* Подпись кнопки шага: у последнего пункта — «Завершить». */
export const planStepLabel = (run) => (run && run.last ? "Завершить" : "Дальше");

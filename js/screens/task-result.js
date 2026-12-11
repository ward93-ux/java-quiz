/* Разметка результата проверки: missingCode, diff, ошибки и «ожидалось/получено». */

import { escapeHtml } from "../util.js?v=0.263";
import { emptyMarker, summaryHtml, shouldShowAllButton } from "../task-diff.js?v=0.263";
import { outputBlock } from "./task-output.js?v=0.263";
import { humanizeCompileError } from "../compile-hints.js?v=0.263";

export const compileErrHtml = (message) => {
  const { text, line, original } = humanizeCompileError(message);
  const title = line ? `Ошибка компиляции · строка ${line}` : "Ошибка компиляции";
  return `
  <div class="err">
    <p class="err__title">${escapeHtml(title)}</p>
    <p class="err__text">${escapeHtml(text)}</p>
    <details class="err__more">
      <summary>Показать оригинал javac</summary>
      <pre class="err__pre">${escapeHtml(original.slice(0, 1200))}</pre>
    </details>
    <p class="err__text">Проверь точку с запятой, парность скобок и имя класса <code>Main</code>.</p>
  </div>`;
};

export const errHtml = (title, message, hint) => `
  <div class="err">
    <p class="err__title">${escapeHtml(title)}</p>
    <pre class="err__pre">${escapeHtml(String(message || "").slice(0, 1200))}</pre>
    ${hint ? `<p class="err__text">Проверь точку с запятой, парность скобок и имя класса <code>Main</code>.</p>` : ""}
  </div>`;

export const networkErrHtml = (message) => `
  <div class="err">
    <p class="err__title">Не удалось запустить</p>
    <p class="err__text">${escapeHtml(message)}</p>
    <p class="err__text">Можно запустить локально: скопируй код в <code>Main.java</code> и выполни <code>javac Main.java &amp;&amp; java Main</code>.</p>
  </div>`;

export const describeCheck = (check) => {
  if (check.type === "exact") return check.value;
  const parts = (check.value || []).map((part) => `«${part}»`).join(", ");
  const forbidden = (check.notContains || []).map((part) => `«${part}»`).join(", ");
  return `${parts}${forbidden ? `, но без ${forbidden}` : ""}`;
};

export const missingCodeHtml = (missingCode) =>
  missingCode.length
    ? `<p class="ftext">В коде не хватает: ${missingCode
        .map((part) => `<code>${escapeHtml(part)}</code>`)
        .join(", ")}</p>`
    : "";

export const feedbackBad = (status, missingCode) => `
  <div class="feedback feedback--bad">
    <p class="feedback__status">${escapeHtml(status)}</p>
    ${missingCodeHtml(missingCode)}
  </div>`;

export const ptext = (value, empty = false) =>
  `<span class="ptext${empty ? " ptext--empty" : ""}">${escapeHtml(empty ? emptyMarker : value)}</span>`;

export const prow = (kind, num, tag, mark, text, empty) => `
  <div class="prow prow--${kind}">
    <span class="pnum">${num}</span>
    <span class="ptag">${tag}</span>
    <span class="pmark" aria-hidden="true">${mark}</span>
    ${ptext(text, empty)}
  </div>`;

export const pairHtml = (line) =>
  `<div class="pair">${prow("exp", line.num, "ожидалось", "✓", line.exp)}${prow(
    "got",
    line.num,
    "получено",
    "✕",
    line.got,
    Boolean(line.empty)
  )}</div>`;

export const diffRows = (diff, expanded) => {
  if (!expanded) {
    return diff.lines
      .map((line) => {
        if (line.type === "pair") return pairHtml(line);
        if (line.type === "miss") return prow("miss", line.num, "не хватает", "—", line.text);
        if (line.type === "extra") return prow("extra", line.num, "лишняя", "—", line.text);
        return "";
      })
      .join("");
  }

  const rows = diff.lines
    .map((line) => {
      if (line.type === "ok") {
        return `<div class="sline sline--ok"><span class="snum">${line.num}</span><span class="stext">${escapeHtml(line.text)}</span></div>`;
      }
      if (line.type === "pair") {
        return `<div class="sline sline--bad"><span class="snum">${line.num}</span><span class="stext">${escapeHtml(
          line.exp
        )}<span class="stag">ожидалось</span></span></div><div class="sline sline--bad"><span class="snum"></span><span class="stext">${escapeHtml(
          line.empty ? emptyMarker : line.got
        )}<span class="stag">получено</span></span></div>`;
      }
      if (line.type === "miss") {
        return `<div class="sline sline--miss"><span class="snum">${line.num}</span><span class="stext">${escapeHtml(
          line.text
        )}<span class="stag">не хватает</span></span></div>`;
      }
      return `<div class="sline sline--extra"><span class="snum">${line.num}</span><span class="stext">${escapeHtml(
        line.text
      )}<span class="stag">лишняя</span></span></div>`;
    })
    .join("");
  return `<div class="slist">${rows}</div>`;
};

export const diffHtml = (diff, expanded) => {
  const button = shouldShowAllButton(diff)
    ? `<button class="dshow" type="button" data-action="toggle-diff" aria-expanded="${expanded ? "true" : "false"}">${
        expanded ? "Свернуть" : `Показать все ${diff.total} строк`
      }</button>`
    : "";
  return `<div class="ds">
    <p class="ds__sum">${summaryHtml(diff)}</p>
    ${diffRows(diff, expanded)}
    ${button}
  </div>`;
};

export const containsAllHtml = (task, output, missingCode, outputOk) => `
  <div class="feedback feedback--bad">
    <p class="feedback__status">${outputOk ? "Почти получилось" : "Вывод не совпал"}</p>
    ${missingCodeHtml(missingCode)}
    <p class="flabel">Ожидалось</p>
    <p class="ftext">${escapeHtml(describeCheck(task.check))}</p>
    <p class="flabel">Получено</p>
    ${outputBlock(output)}
  </div>`;

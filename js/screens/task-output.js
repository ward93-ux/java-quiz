/* Полноэкранный вывод задачи: превью, оверлей, копирование, закрытие.
   Состояние оверлея живёт здесь, а не в 1700-строчном practice.js. */

import { escapeHtml } from "../util.js?v=0.267";
import { toast } from "../ui.js?v=0.267";

const OUTPUT_PREVIEW_LINES = 8;
const OUTPUT_PREVIEW_CHARS = 900;
let taskOutputRaw = "";
let outputTrigger = null;

const codeout = (text) => `<pre class="codeout">${escapeHtml(text)}</pre>`;

/* П0: вывод — доказательство, а не полотно. Превью + details на полный. */
export const outputBlock = (value) => {
  const raw = String(value ?? "").replace(/\r\n/g, "\n");
  const lines = raw.split("\n");
  const totalLines = lines.length;
  if (raw.length <= OUTPUT_PREVIEW_CHARS && totalLines <= OUTPUT_PREVIEW_LINES) {
    return codeout(raw);
  }
  const preview = lines.slice(0, OUTPUT_PREVIEW_LINES).join("\n").slice(0, OUTPUT_PREVIEW_CHARS);
  taskOutputRaw = raw.slice(0, 65536);
  const lineNote =
    totalLines > OUTPUT_PREVIEW_LINES
      ? `Показаны первые ${OUTPUT_PREVIEW_LINES} из ${totalLines} строк.`
      : "Строка длинная — показано начало.";
  return `${codeout(preview)}
    <p class="outnote">${lineNote}</p>
    <button class="outmore" type="button" data-action="open-task-output">Показать всё${totalLines > OUTPUT_PREVIEW_LINES ? ` · ${totalLines} строк` : ""}</button>`;
};

const handleOutputKey = (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    closeTaskOutput();
  }
};

const closeTaskOutput = ({ restoreFocus = true } = {}) => {
  const overlay = document.getElementById("task-output");
  if (!overlay || overlay.hidden) return false;
  overlay.hidden = true;
  document.body.classList.remove("output-open");
  document.removeEventListener("keydown", handleOutputKey);
  if (restoreFocus && outputTrigger && typeof outputTrigger.focus === "function") {
    outputTrigger.focus({ preventScroll: true });
  }
  return true;
};

export const openTaskOutput = () => {
  const overlay = document.getElementById("task-output");
  const body = document.getElementById("task-output-body");
  const meta = document.getElementById("task-output-meta");
  if (!overlay || !body || !taskOutputRaw) return false;
  const lines = taskOutputRaw.replace(/\r\n/g, "\n").split("\n");
  const shown = lines.slice(0, 1000);
  body.innerHTML = shown
    .map((line, index) => `<div class="task-output__line"><span>${index + 1}</span><code>${escapeHtml(line)}</code></div>`)
    .join("");
  if (meta) {
    meta.textContent = lines.length > 1000
      ? `Показаны первые 1000 из ${lines.length} строк`
      : `${lines.length} ${lines.length === 1 ? "строка" : "строк"}`;
  }
  outputTrigger = document.activeElement;
  overlay.hidden = false;
  document.body.classList.add("output-open");
  document.addEventListener("keydown", handleOutputKey);
  const close = overlay.querySelector(".task-output__close");
  if (close) close.focus();
  return true;
};

export const copyTaskOutput = async () => {
  try {
    await navigator.clipboard.writeText(taskOutputRaw);
    toast("Вывод скопирован");
  } catch (error) {
    toast("Не удалось скопировать");
  }
};

export const closeTaskOutputView = (options = {}) => closeTaskOutput(options);

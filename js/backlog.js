/* Дашборд бэклога: GitHub Issues через Worker, доступен только владельцу.
   Экран живёт отдельно от app.js, чтобы не раздувать и без того большой файл. */

import { escapeHtml } from "./util.js?v=0.82";
import { toast } from "./ui.js?v=0.82";

const ENDPOINT = "https://java-quiz-sync.u-vouba.workers.dev/api/backlog";
const WORK_LABEL = "in-progress";

const REQUIRED_LABELS = [
  { name: "tech-debt", color: "d4c5f9", description: "Технический долг" },
  { name: "content", color: "0e8a16", description: "Лекции, вопросы, задачи" },
  { name: "design", color: "f89820", description: "Дизайн и UX" },
  { name: WORK_LABEL, color: "fbca04", description: "В работе" },
];

const state = {
  issues: [],
  labels: [],
  loading: true,
  error: "",
  openIssue: null,
  formOpen: false,
  formLabels: new Set(),
  busy: false,
};

let root = null;
let options = null;
let listeners = null;

const initData = () => {
  try {
    return (window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initData) || "";
  } catch (error) {
    return "";
  }
};

const request = async (action, payload = {}) => {
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ initData: initData(), action, ...payload }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || `http-${response.status}`);
    error.code = data.error || `http-${response.status}`;
    throw error;
  }
  return data;
};

const errorText = (error) => {
  const code = error && error.code;
  if (code === "unauthorized") return "Нужно открыть дашборд внутри Telegram.";
  if (code === "forbidden") return "Доступ только владельцу.";
  if (code === "no-owner") return "В Worker не задан OWNER_ID.";
  if (code === "github-not-configured") return "В Worker не задан GITHUB_TOKEN.";
  if (code === "github-forbidden") return "GitHub отклонил токен — проверь права.";
  if (code === "github-not-found") return "Репозиторий не найден.";
  if (code === "github-error") return "GitHub временно недоступен.";
  return "Не удалось загрузить бэклог.";
};

const relative = (iso) => {
  if (!iso) return "";
  const diff = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diff) || diff < 0) return "";
  const hours = Math.round(diff / 3600000);
  if (hours < 1) return "только что";
  if (hours < 24) return `${hours} ч назад`;
  const days = Math.round(hours / 24);
  if (days === 1) return "вчера";
  return `${days} дн назад`;
};

const labelByName = (name) => state.labels.find((label) => label.name === name);

const labelChips = (names) =>
  names
    .map((name) => {
      const label = labelByName(name);
      const color = label ? `#${label.color}` : "#4a5568";
      return `<span class="backlog-chip" style="--chip:${color}">${escapeHtml(name)}</span>`;
    })
    .join("");

const issueCard = (issue) => `
  <button class="backlog-card" data-action="backlog-open" data-number="${issue.number}" type="button">
    <span class="backlog-card__top">
      <span class="backlog-card__num">#${issue.number}</span>
      <span class="backlog-card__date">${relative(issue.updatedAt)}</span>
    </span>
    <span class="backlog-card__title">${escapeHtml(issue.title)}</span>
    <span class="backlog-card__labels">${labelChips(issue.labels)}</span>
  </button>`;

const column = (title, issues, hint) => `
  <section class="backlog-column">
    <h2 class="backlog-column__title">${title}<span>${issues.length}</span></h2>
    <div class="backlog-column__list">
      ${issues.length ? issues.map(issueCard).join("") : `<p class="backlog-column__empty">${hint}</p>`}
    </div>
  </section>`;

const missingLabels = () => REQUIRED_LABELS.filter((required) => !labelByName(required.name));

const createForm = () => `
  <form class="backlog-form" data-form="create">
    <label class="backlog-form__field">
      <span>Название</span>
      <input type="text" name="title" maxlength="120" placeholder="Что нужно сделать" required />
    </label>
    <label class="backlog-form__field">
      <span>Описание</span>
      <textarea name="body" rows="4" maxlength="4000" placeholder="Контекст и критерий готовности"></textarea>
    </label>
    <div class="backlog-form__labels">
      ${state.labels
        .map(
          (label) => `<label class="backlog-form__label">
            <input type="checkbox" name="labels" value="${escapeHtml(label.name)}" ${
              state.formLabels.has(label.name) ? "checked" : ""
            } />
            <span>${escapeHtml(label.name)}</span>
          </label>`
        )
        .join("")}
    </div>
    <div class="backlog-form__actions">
      <button class="btn btn--primary" type="submit" ${state.busy ? "disabled" : ""}>Создать</button>
      <button class="btn" type="button" data-action="backlog-form-close">Отмена</button>
    </div>
  </form>`;

const sheet = () => {
  const issue = state.issues.find((item) => item.number === state.openIssue);
  if (!issue) return "";
  const inWork = issue.labels.includes(WORK_LABEL);
  const isOpen = issue.state === "open";

  return `
    <div class="backlog-sheet" data-action="backlog-sheet-backdrop">
      <div class="backlog-sheet__card" role="dialog" aria-modal="true" aria-labelledby="backlog-sheet-title">
        <button class="backlog-sheet__close" data-action="backlog-sheet-close" type="button" aria-label="Закрыть">✕</button>
        <p class="backlog-sheet__num">#${issue.number} · ${isOpen ? "открыт" : "закрыт"}</p>
        <h2 class="backlog-sheet__title" id="backlog-sheet-title">${escapeHtml(issue.title)}</h2>
        <p class="backlog-sheet__labels">${labelChips(issue.labels) || '<span class="backlog-chip backlog-chip--empty">без меток</span>'}</p>
        ${
          issue.body
            ? `<pre class="backlog-sheet__body">${escapeHtml(issue.body.slice(0, 4000))}</pre>`
            : ""
        }
        <div class="backlog-sheet__actions">
          <button class="btn btn--primary" data-action="backlog-toggle-work" data-number="${issue.number}" type="button" ${
            state.busy ? "disabled" : ""
          }>${inWork ? "Убрать из работы" : "Взять в работу"}</button>
          <button class="btn" data-action="backlog-toggle-state" data-number="${issue.number}" type="button" ${
            state.busy ? "disabled" : ""
          }>${isOpen ? "Закрыть задачу" : "Открыть снова"}</button>
          <a class="btn" href="${escapeHtml(issue.url)}" target="_blank" rel="noreferrer noopener">Открыть на GitHub</a>
        </div>
      </div>
    </div>`;
};

const board = () => {
  const open = state.issues.filter((issue) => issue.state === "open" && !issue.labels.includes(WORK_LABEL));
  const work = state.issues.filter((issue) => issue.state === "open" && issue.labels.includes(WORK_LABEL));
  const closed = state.issues.filter((issue) => issue.state === "closed").slice(0, 20);

  return `
    <div class="backlog-board">
      ${column("Открытые", open, "Пусто — можно дышать.")}
      ${column("В работе", work, "Возьми задачу в работу из «Открытых».")}
      ${column("Закрытые", closed, "Пока ничего не закрыто.")}
    </div>`;
};

const render = () => {
  const error = state.error
    ? `<div class="backlog-error">
         <p>${escapeHtml(state.error)}</p>
         <button class="btn" data-action="backlog-refresh" type="button">Повторить</button>
       </div>`
    : "";

  const missing = missingLabels();
  const tools = `
    <div class="backlog-tools">
      <button class="btn btn--primary" data-action="backlog-new" type="button" ${
        state.loading ? "disabled" : ""
      }>+ Задача</button>
      ${
        missing.length
          ? `<button class="btn" data-action="backlog-labels-setup" type="button" ${
              state.busy ? "disabled" : ""
            }>Подготовить метки (${missing.length})</button>`
          : ""
      }
      <button class="btn" data-action="backlog-refresh" type="button" ${state.loading ? "disabled" : ""}>Обновить</button>
    </div>`;

  root.innerHTML = `
    <div class="backlog-head">
      <button class="back-btn" data-action="backlog-exit" type="button">← Прогресс</button>
      <span class="quiz-head__topic">Бэклог</span>
      <span class="quiz-head__count">${state.loading ? "…" : state.issues.length}</span>
    </div>
    ${tools}
    ${state.formOpen ? createForm() : ""}
    ${error}
    ${state.loading ? '<div class="backlog-loading">Загружаю задачи…</div>' : board()}
    ${sheet()}
  `;
};

const load = async () => {
  state.loading = true;
  state.error = "";
  render();

  try {
    const data = await request("list");
    state.issues = data.issues || [];
    state.labels = data.labels || [];
  } catch (error) {
    state.error = errorText(error);
  } finally {
    state.loading = false;
    render();
  }
};

const patchIssue = async (payload, action) => {
  if (state.busy) return;
  state.busy = true;
  render();

  try {
    const data = await request(action, payload);
    if (data.issue) {
      const index = state.issues.findIndex((issue) => issue.number === data.issue.number);
      if (index >= 0) state.issues[index] = data.issue;
    }
    toast("Обновлено");
  } catch (error) {
    toast(errorText(error));
  } finally {
    state.busy = false;
    render();
  }
};

const toggleWork = (number) => {
  const issue = state.issues.find((item) => item.number === number);
  if (!issue) return;

  const labels = issue.labels.includes(WORK_LABEL)
    ? issue.labels.filter((label) => label !== WORK_LABEL)
    : [...issue.labels, WORK_LABEL];

  patchIssue({ number, labels }, "labels");
};

const setupLabels = async () => {
  state.busy = true;
  render();

  try {
    for (const label of missingLabels()) {
      await request("create-label", label);
    }
    toast("Метки созданы");
    await load();
  } catch (error) {
    toast(errorText(error));
  } finally {
    state.busy = false;
    render();
  }
};

const createIssue = async (form) => {
  const data = new FormData(form);
  const title = String(data.get("title") || "").trim();
  if (title.length < 3) {
    toast("Название слишком короткое");
    return;
  }

  state.busy = true;
  state.formLabels = new Set(data.getAll("labels"));
  render();

  try {
    await request("create", {
      title,
      body: String(data.get("body") || "").trim(),
      labels: [...state.formLabels],
    });
    toast("Задача создана");
    state.formOpen = false;
    state.formLabels = new Set();
    await load();
  } catch (error) {
    toast(errorText(error));
  } finally {
    state.busy = false;
    render();
  }
};

const onClick = (event) => {
  const target = event.target.closest("[data-action]");
  if (!target) return;

  const action = target.dataset.action;

  if (action === "backlog-exit") {
    destroyBacklog();
    if (options && options.onExit) options.onExit();
    return;
  }
  if (action === "backlog-refresh") {
    load();
    return;
  }
  if (action === "backlog-new") {
    state.formOpen = !state.formOpen;
    render();
    return;
  }
  if (action === "backlog-form-close") {
    state.formOpen = false;
    render();
    return;
  }
  if (action === "backlog-labels-setup") {
    setupLabels();
    return;
  }
  if (action === "backlog-open") {
    state.openIssue = Number(target.dataset.number);
    render();
    return;
  }
  if (action === "backlog-sheet-close") {
    state.openIssue = null;
    render();
    return;
  }
  if (action === "backlog-sheet-backdrop") {
    if (event.target === target) {
      state.openIssue = null;
      render();
    }
    return;
  }
  if (action === "backlog-toggle-work") {
    toggleWork(Number(target.dataset.number));
    return;
  }
  if (action === "backlog-toggle-state") {
    const issue = state.issues.find((item) => item.number === Number(target.dataset.number));
    if (issue) {
      patchIssue({ number: issue.number, state: issue.state === "open" ? "closed" : "open" }, "state");
    }
  }
};

const onSubmit = (event) => {
  if (event.target.matches('[data-form="create"]')) {
    event.preventDefault();
    createIssue(event.target);
  }
};

export const openBacklog = (appRoot, config = {}) => {
  root = appRoot;
  options = config;
  state.loading = true;
  state.error = "";
  state.openIssue = null;
  state.formOpen = false;
  state.formLabels = new Set();

  listeners = new AbortController();
  root.addEventListener("click", onClick, { signal: listeners.signal });
  root.addEventListener("submit", onSubmit, { signal: listeners.signal });

  render();
  load();
};

export const destroyBacklog = () => {
  if (listeners) listeners.abort();
  listeners = null;
  root = null;
};

/* Админка бэклога Java Time: вход по паролю, GitHub Issues через Worker. */

const API_BASE = "https://java-quiz-sync.u-vouba.workers.dev";
const TOKEN_KEY = "java-time.admin.token";
const CACHE_KEY = "java-time.admin.cache.v2";
const ARCHIVE_CACHE_KEY = "java-time.admin.archive.v1";
const REQUEST_TIMEOUT = 4000;
const SNAPSHOT_URL = new URL("../backlog.json", location.href).href;
/* Архив — отдельный файл: грузится по кнопке, а не вместе с доской. */
const ARCHIVE_URL = new URL("../backlog-archive.json", location.href).href;
const WORK_LABEL = "in-progress";
const DONE_LABEL = "done";
const STATUS_LABEL = {
  analysis: "status:analysis",
  development: "status:development",
  archive: "archive",
};

const REQUIRED_LABELS = [
  { name: "tech-debt", color: "d4c5f9", description: "Технический долг" },
  { name: "content", color: "0e8a16", description: "Лекции, вопросы, задачи" },
  { name: "design", color: "f89820", description: "Дизайн и UX" },
  { name: STATUS_LABEL.analysis, color: "1d76db", description: "Аналитика" },
  { name: STATUS_LABEL.development, color: "d93f0b", description: "Разработка" },
  { name: STATUS_LABEL.archive, color: "6b7280", description: "Архив отменённых и завершённых" },
  { name: DONE_LABEL, color: "3fb950", description: "Выполнено" },
];

const statusOf = (issue) => {
  if (issue.labels.includes(STATUS_LABEL.archive)) return "archive";
  if (issue.state === "closed") return "closed";
  if (issue.labels.includes(STATUS_LABEL.development) || issue.labels.includes(WORK_LABEL)) {
    return "development";
  }
  if (issue.labels.includes(STATUS_LABEL.analysis)) return "analysis";
  return "backlog";
};

const root = document.getElementById("admin-root");
const toastRoot = document.getElementById("admin-toast");

const state = {
  token: "",
  issues: [],
  labels: [],
  archiveIssues: [],
  archiveCount: 0,
  archiveLoaded: false,
  archiveLoading: false,
  loading: false,
  error: "",
  openIssue: null,
  questionDraft: "",
  view: "board",
  formOpen: false,
  formLabels: new Set(),
  busy: false,
  pending: {},
};

const escapeHtml = (value) =>
  String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const toast = (message) => {
  if (!toastRoot) return;
  const item = document.createElement("div");
  item.className = "admin-toast";
  item.textContent = message;
  toastRoot.appendChild(item);
  setTimeout(() => item.remove(), 3200);
};

const token = () => {
  try {
    return sessionStorage.getItem(TOKEN_KEY) || "";
  } catch (error) {
    return "";
  }
};

const setToken = (value) => {
  state.token = value || "";
  try {
    if (value) sessionStorage.setItem(TOKEN_KEY, value);
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch (error) {
    /* приватный режим */
  }
};

const request = async (path, payload, options = {}) => {
  const { timeout = REQUEST_TIMEOUT, attempts = 2 } = options;
  const attempt = Number(options.attempt) || 0;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(`${API_BASE}${path}`, {
      method: "POST",
      // text/plain — простой запрос без preflight; токен едет в теле
      headers: { "content-type": "text/plain;charset=UTF-8" },
      body: JSON.stringify({ ...(payload || {}), ...(state.token ? { token: state.token } : {}) }),
      signal: controller.signal,
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.error || `http-${response.status}`);
      error.code = data.error || `http-${response.status}`;
      throw error;
    }
    return data;
  } catch (error) {
    if (error.name === "AbortError" && attempt + 1 < attempts) {
      return request(path, payload, { ...options, attempt: attempt + 1 });
    }
    if (error.name === "AbortError") {
      const timeout = new Error("timeout");
      timeout.code = "timeout";
      throw timeout;
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
};

const loadSnapshot = async (attempt = 0) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);

  try {
    const response = await fetch(`${SNAPSHOT_URL}?t=${Date.now()}`, {
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`snapshot-${response.status}`);
    return await response.json();
  } catch (error) {
    if (error.name === "AbortError" && attempt < 1) return loadSnapshot(attempt + 1);
    throw error;
  } finally {
    clearTimeout(timer);
  }
};

const errorText = (error) => {
  const code = error && error.code;
  if (code === "timeout") return "Сервер не ответил — попробуй ещё раз.";
  if (code === "bad-credentials") return "Неверный пароль.";
  if (code === "not-configured") return "Админка не настроена: в Worker нет ADMIN_PASSWORD_HASH / ADMIN_SESSION_SECRET.";
  if (code === "unauthorized") return "Сессия истекла — войди заново.";
  if (code === "github-not-configured") return "В Worker не задан GITHUB_TOKEN.";
  if (code === "github-forbidden") return "GitHub отклонил токен — проверь права.";
  if (code === "github-not-found") return "Репозиторий не найден.";
  if (code === "github-error") return "GitHub временно недоступен.";
  return "Не удалось выполнить запрос.";
};

const relative = (iso) => {
  if (!iso) return "";
  const diff = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diff)) return "";
  const hours = Math.round(diff / 3600000);
  if (hours < 1) return "только что";
  if (hours < 24) return `${hours} ч назад`;
  const days = Math.round(hours / 24);
  return days === 1 ? "вчера" : `${days} дн назад`;
};

const labelByName = (name) => state.labels.find((label) => label.name === name);

const readCache = () => {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return data && Array.isArray(data.issues)
      ? { ...data, pending: data.pending && typeof data.pending === "object" ? data.pending : {} }
      : null;
  } catch (error) {
    return null;
  }
};

const saveCache = () => {
  try {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({
        issues: state.issues,
        labels: state.labels,
        pending: state.pending,
        at: Date.now(),
      })
    );
  } catch (error) {
    /* приватный режим */
  }
};

const readArchiveCache = () => {
  try {
    const raw = localStorage.getItem(ARCHIVE_CACHE_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch (error) {
    return [];
  }
};

const visibleLabels = (names) =>
  names.filter(
    (name) => !name.startsWith("status:") && name !== STATUS_LABEL.archive && name !== WORK_LABEL
  );

const labelChips = (names) =>
  visibleLabels(names)
    .map((name) => {
      const label = labelByName(name);
      return `<span class="backlog-chip" style="--chip:${label ? `#${label.color}` : "#4a5568"}">${escapeHtml(name)}</span>`;
    })
    .join("");

const issueCard = (issue) => `
  <button class="backlog-card" data-action="open-issue" data-number="${issue.number}" type="button">
    <span class="backlog-card__top">
      <span class="backlog-card__num">#${issue.number}</span>
      <span class="backlog-card__date">${relative(issue.updatedAt)}</span>
    </span>
    <span class="backlog-card__title">${escapeHtml(issue.title)}</span>
    <span class="backlog-card__labels">${labelChips(issue.labels)}</span>
    ${state.pending[issue.number] ? '<span class="backlog-card__pending">не синхронизировано</span>' : ""}
  </button>`;

const column = (title, issues, hint) => `
  <section class="backlog-column">
    <h2 class="backlog-column__title">${title}<span>${issues.length}</span></h2>
    <div class="backlog-column__list">
      ${issues.length ? issues.map(issueCard).join("") : `<p class="backlog-column__empty">${hint}</p>`}
    </div>
  </section>`;

const missingLabels = () => REQUIRED_LABELS.filter((required) => !labelByName(required.name));

const board = () => {
  const groups = { backlog: [], analysis: [], development: [], closed: [] };
  for (const issue of state.issues) {
    const status = statusOf(issue);
    if (status === "archive") continue;
    groups[status].push(issue);
  }

  return `
    <div class="backlog-board">
      ${column("Бэклог", groups.backlog, "Пусто.")}
      ${column("Анализ", groups.analysis, "Открой карточку и задай вопрос.")}
      ${column("Разработка", groups.development, "Задачи в работе.")}
      ${column("Ждёт проверки", groups.closed, "Всё проверено на проде.")}
    </div>`;
};

const loadArchive = async () => {
  if (state.archiveLoading) return;
  state.archiveLoading = true;
  render();

  try {
    const response = await fetch(`${ARCHIVE_URL}?t=${Date.now()}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`archive-${response.status}`);
    const data = await response.json();
    state.archiveIssues = Array.isArray(data.issues) ? data.issues : [];
    state.archiveLoaded = true;
    try {
      localStorage.setItem(ARCHIVE_CACHE_KEY, JSON.stringify(state.archiveIssues));
    } catch (error) {
      /* приватный режим */
    }
  } catch (error) {
    const cached = readArchiveCache();
    if (cached.length) {
      state.archiveIssues = cached;
      state.archiveLoaded = true;
    } else {
      toast("Архив не загрузился — проверь связь.");
    }
  } finally {
    state.archiveLoading = false;
    if (state.archiveLoaded) state.archiveCount = state.archiveIssues.length;
    render();
  }
};

const archiveItems = () =>
  [...state.archiveIssues].sort((a, b) =>
    String(b.updatedAt).localeCompare(String(a.updatedAt))
  );

const archiveView = () => `
  <div class="backlog-board backlog-board--single">
    ${
      state.archiveLoading && !state.archiveIssues.length
        ? `<section class="backlog-column">
             <h2 class="backlog-column__title">Архив</h2>
             <div class="backlog-column__list"><p class="backlog-column__empty">Загружаю архив…</p></div>
           </section>`
        : column("Архив", archiveItems(), "Архив пуст.")
    }
  </div>`;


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
        .filter(
          (label) =>
            !label.name.startsWith("status:") &&
            label.name !== STATUS_LABEL.archive &&
            label.name !== WORK_LABEL &&
            label.name !== DONE_LABEL
        )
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
      <button class="btn" type="button" data-action="close-form">Отмена</button>
    </div>
  </form>`;

const findIssue = (number) =>
  state.issues.find((item) => item.number === number) ||
  state.archiveIssues.find((item) => item.number === number);

const sheet = () => {
  const issue = findIssue(state.openIssue);
  if (!issue) return "";
  const status = statusOf(issue);
  const statusText = {
    backlog: "бэклог",
    analysis: "анализ",
    development: "разработка",
    closed: issue.labels.includes(DONE_LABEL) ? "выполнено · ждёт проверки" : "закрыто · ждёт проверки",
    archive: issue.labels.includes(DONE_LABEL) ? "выполнено · архив" : "архив",
  }[status];
  const description =
    status === "archive"
      ? issue.preview
        ? `<p class="backlog-sheet__preview">${escapeHtml(issue.preview)}…</p>
           <p class="backlog-sheet__loading">Карточка из архива: тело и обсуждение — на GitHub.</p>`
        : ""
      : issue.body
    ? `<pre class="backlog-sheet__body">${escapeHtml(issue.body.slice(0, 4000))}</pre>`
    : issue.preview
      ? `<p class="backlog-sheet__preview">${escapeHtml(issue.preview)}…</p>${
          issue.body === undefined ? '<p class="backlog-sheet__loading">Догружаю полное описание…</p>' : ""
        }`
      : issue.body === undefined
        ? issue.detailError
          ? '<p class="backlog-sheet__loading">Описание не загрузилось. Попробуй обновить.</p>'
          : '<p class="backlog-sheet__loading">Загружаю описание…</p>'
        : "";

  const comments = issue.comments || [];
  const commentsHtml = `<div class="backlog-thread">
    ${
      comments.length
        ? comments
            .map(
              (comment) => `<div class="backlog-comment">
                <p class="backlog-comment__meta">${escapeHtml(comment.author || "кто-то")} · ${relative(comment.createdAt)}</p>
                <p class="backlog-comment__body">${escapeHtml(comment.body)}</p>
              </div>`
            )
            .join("")
        : '<p class="backlog-thread__empty">Вопросов пока нет.</p>'
    }
  </div>`;

  const questionForm =
    status === "closed" || status === "archive"
      ? ""
      : `<form class="backlog-question" data-form="comment" data-number="${issue.number}">
           <label>
             <span>Вопрос по задаче</span>
             <textarea name="question" data-question rows="3" maxlength="2000" required placeholder="Что уточнить?">${escapeHtml(state.questionDraft)}</textarea>
           </label>
           <button class="btn ${status === "backlog" ? "btn--primary" : ""}" type="submit" ${state.busy ? "disabled" : ""}>${
             status === "backlog" ? "Отправить вопрос и в анализ" : "Отправить вопрос"
           }</button>
         </form>`;

  return `
    <div class="backlog-sheet" data-action="sheet-backdrop">
      <div class="backlog-sheet__card" role="dialog" aria-modal="true" aria-labelledby="admin-sheet-title">
        <button class="backlog-sheet__close" data-action="close-sheet" type="button" aria-label="Закрыть">✕</button>
        <p class="backlog-sheet__num">#${issue.number} · ${statusText}</p>
        <h2 class="backlog-sheet__title" id="admin-sheet-title">${escapeHtml(issue.title)}</h2>
        <p class="backlog-sheet__labels">${labelChips(issue.labels) || '<span class="backlog-chip backlog-chip--empty">без меток</span>'}</p>
        ${state.pending[issue.number] ? '<p class="backlog-sheet__pending" role="status">Изменение сохранено локально и ждёт отправки в GitHub.</p>' : ""}
        ${description}
        ${commentsHtml}
        ${questionForm}
        <div class="backlog-sheet__actions">
          ${
            status === "backlog"
              ? `<button class="btn" data-action="status" data-status="analysis" data-number="${issue.number}" type="button" ${state.busy ? "disabled" : ""}>В анализ без вопроса</button>`
              : ""
          }
          ${
            status === "analysis"
              ? `<button class="btn btn--primary" data-action="status" data-status="development" data-number="${issue.number}" type="button" ${state.busy ? "disabled" : ""}>В разработку</button>
                 <button class="btn" data-action="status" data-status="backlog" data-number="${issue.number}" type="button" ${state.busy ? "disabled" : ""}>← В бэклог</button>`
              : ""
          }
          ${
            status === "development"
              ? `<button class="btn btn--primary" data-action="close-issue" data-number="${issue.number}" type="button" ${state.busy ? "disabled" : ""}>Закрыть задачу</button>
                 <button class="btn" data-action="status" data-status="analysis" data-number="${issue.number}" type="button" ${state.busy ? "disabled" : ""}>← В анализ</button>
                 <button class="btn" data-action="status" data-status="backlog" data-number="${issue.number}" type="button" ${state.busy ? "disabled" : ""}>← В бэклог</button>`
              : ""
          }
          ${
            status === "closed"
              ? `<button class="btn btn--primary" data-action="cancel-issue" data-number="${issue.number}" type="button" ${state.busy ? "disabled" : ""}>Проверил на проде — в архив</button>
                 <button class="btn" data-action="status" data-status="backlog" data-number="${issue.number}" type="button" ${state.busy ? "disabled" : ""}>Вернуть в бэклог</button>
                 <button class="btn" data-action="status" data-status="development" data-number="${issue.number}" type="button" ${state.busy ? "disabled" : ""}>← В разработку</button>`
              : ""
          }
          ${
            status === "archive"
              ? `<button class="btn btn--primary" data-action="restore-issue" data-number="${issue.number}" type="button" ${state.busy ? "disabled" : ""}>Вернуть из архива</button>
                 <button class="btn btn--cancel" data-action="delete-issue" data-number="${issue.number}" type="button" ${state.busy ? "disabled" : ""}>Удалить навсегда</button>`
              : ""
          }
          ${
            status !== "closed" && status !== "archive"
              ? `<button class="btn btn--cancel" data-action="cancel-issue" data-number="${issue.number}" type="button" ${state.busy ? "disabled" : ""}>В архив</button>`
              : ""
          }
          <a class="btn" href="${escapeHtml(issue.url)}" target="_blank" rel="noreferrer noopener">Открыть на GitHub</a>
        </div>
      </div>
    </div>`;
};

const loginView = (error = "") => `
  <div class="admin-topbar">
    <span class="admin-brand">
      <span class="admin-badge" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="../icons/sprite.svg#cup-outline"/></svg>
      </span>
      Java Time · Админка
    </span>
  </div>
  <form class="admin-login" data-form="login">
    <h1>Бэклог</h1>
    <p>Вход по паролю. Пароль проверяется на сервере, страница публичная, но данные без входа недоступны.</p>
    <label>
      <span>Пароль</span>
      <input type="password" name="password" autocomplete="current-password" required />
    </label>
    <button class="btn btn--primary" type="submit">Войти</button>
    ${error ? `<div class="admin-error">${escapeHtml(error)}</div>` : ""}
    <p class="admin-note">Забыл пароль — смени секреты ADMIN_PASSWORD_HASH и ADMIN_SESSION_SECRET в Cloudflare Worker.</p>
  </form>`;

const boardView = () => {
  const archived = state.archiveLoaded ? state.archiveIssues.length : state.archiveCount;
  const body = state.loading
    ? '<div class="backlog-loading">Загружаю задачи…</div>'
    : state.view === "archive"
      ? archiveView()
      : board();

  return `
  <div class="admin-topbar">
    <span class="admin-brand">
      <span class="admin-badge" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="../icons/sprite.svg#cup-outline"/></svg>
      </span>
      Java Time · ${state.view === "archive" ? "Архив" : "Бэклог"}
    </span>
    <span class="admin-topbar__right">
      <button class="btn" data-action="toggle-archive" type="button">${
        state.view === "archive" ? "К доске" : `Архив (${archived})`
      }</button>
      ${Object.keys(state.pending).length ? `<button class="btn" data-action="flush" type="button" ${state.busy ? "disabled" : ""}>Отправить изменения (${Object.keys(state.pending).length})</button>` : ""}
      <button class="btn" data-action="refresh" type="button" ${state.loading ? "disabled" : ""}>Обновить</button>
      <button class="btn" data-action="logout" type="button">Выйти</button>
    </span>
  </div>
  ${
    state.view === "board"
      ? `<div class="backlog-tools">
    <button class="btn btn--primary" data-action="new-issue" type="button" ${state.loading ? "disabled" : ""}>+ Задача</button>
    ${
      missingLabels().length
        ? `<button class="btn" data-action="setup-labels" type="button" ${state.busy ? "disabled" : ""}>Подготовить метки (${missingLabels().length})</button>`
        : ""
    }
  </div>
  ${state.formOpen ? createForm() : ""}`
      : ""
  }
  ${state.error ? `<div class="backlog-error"><p>${escapeHtml(state.error)}</p><button class="btn" data-action="refresh" type="button">Повторить</button></div>` : ""}
  ${body}
  ${sheet()}`;
};

const render = (loginError = "") => {
  root.innerHTML = state.token ? boardView() : loginView(loginError);
};

const issueTimestamp = (issue) => {
  const value = Date.parse(issue && issue.updatedAt);
  return Number.isFinite(value) ? value : 0;
};

/* Снимок/API дополняют локальный кэш, но не перетирают карточки с
   неотправленными изменениями. Тело, уже загруженное из снимка, сохраняем:
   API-список отдаёт только preview. */
const mergeIssues = (base, incoming) => {
  const map = new Map((base || []).map((issue) => [issue.number, issue]));
  for (const item of incoming || []) {
    if (state.pending[item.number]) continue;
    const current = map.get(item.number);
    const currentTime = issueTimestamp(current);
    const incomingTime = issueTimestamp(item);
    const keepLocal = current && currentTime > incomingTime;
    const merged = keepLocal ? { ...current } : { ...(current || {}), ...item };
    if (current && current.body !== undefined && item.body === undefined) merged.body = current.body;
    if (current && current.comments && !item.comments) merged.comments = current.comments;
    map.set(item.number, merged);
  }
  return [...map.values()];
};

const applySnapshotData = (data) => {
  if (!data || !Array.isArray(data.issues)) return false;
  state.issues = mergeIssues(state.issues, data.issues);
  if (Array.isArray(data.labels) && data.labels.length) state.labels = data.labels;
  const archiveCount = Number(data.archiveCount);
  if (Number.isFinite(archiveCount) && archiveCount >= 0) state.archiveCount = archiveCount;
  saveCache();
  return true;
};

const flushPending = async () => {
  const numbers = Object.keys(state.pending);
  if (!numbers.length || state.busy) return;
  state.busy = true;
  render();
  try {
    for (const raw of numbers) {
      const payload = state.pending[raw];
      if (!payload) continue;
      const number = Number(raw);
      const data = await request(
        "/api/backlog",
        { action: "update", number, labels: payload.labels, ...(payload.state ? { state: payload.state } : {}) },
        { timeout: 5000, attempts: 2 }
      );
      if (data.issue) {
        const index = state.issues.findIndex((issue) => issue.number === number);
        if (index >= 0) {
          state.issues[index] = {
            ...state.issues[index],
            ...data.issue,
            body: state.issues[index].body,
            comments: state.issues[index].comments,
          };
        }
        delete state.pending[raw];
      }
    }
    saveCache();
  } catch (error) {
    toast("Часть изменений ждёт сети — попробую ещё раз позже");
  } finally {
    state.busy = false;
    render();
  }
};

const load = async () => {
  if (!state.token) return render();

  const cached = readCache();
  if (cached && !state.issues.length) {
    state.issues = cached.issues;
    state.labels = cached.labels || [];
    state.pending = cached.pending || {};
  }

  state.loading = !state.issues.length;
  state.error = "";
  render();

  let loaded = Boolean(cached && cached.issues.length);

  try {
    const snapshot = await loadSnapshot();
    if (applySnapshotData(snapshot)) {
      loaded = true;
      state.loading = false;
      render();
    }
  } catch (snapshotError) {
    /* снимок — bootstrap; API ниже может быть свежее */
  }

  /* Полный список по API намеренно не запрашиваем: ответ на десятки задач
     на этом канале зависает. Доска читается из снимка/кэша, а записи идут
     точечными update-запросами. */
  if (!loaded) state.error = "Нет ни кэша, ни снимка доски";

  state.loading = false;
  render();

  if (Object.keys(state.pending).length) flushPending();
};

const patchIssue = async (payload, action) => {
  if (state.busy) return false;
  const number = Number(payload.number);
  const issue = state.issues.find((item) => item.number === number);

  if (action === "update" && issue) {
    if (Array.isArray(payload.labels)) issue.labels = payload.labels;
    if (payload.state) issue.state = payload.state;
    issue.updatedAt = new Date().toISOString();
    state.pending[number] = {
      labels: issue.labels,
      ...(payload.state ? { state: payload.state } : {}),
      at: Date.now(),
    };
    saveCache();
  }

  state.busy = true;
  render();
  try {
    const data = await request("/api/backlog", { action, ...payload }, { timeout: 6000, attempts: 2 });
    if (data.issue) {
      const index = state.issues.findIndex((item) => item.number === data.issue.number);
      if (index >= 0) {
        state.issues[index] = {
          ...state.issues[index],
          ...data.issue,
          body: state.issues[index].body,
          comments: state.issues[index].comments,
        };
      }
    }
    if (action === "update") delete state.pending[number];
    saveCache();
    toast(action === "update" ? "Сохранено" : "Обновлено");
    return true;
  } catch (error) {
    if (action === "update") {
      toast("Сохранено локально — отправлю, когда появится сеть");
    } else {
      toast(errorText(error));
    }
    return false;
  } finally {
    state.busy = false;
    render();
  }
};

const waitForIdle = async () => {
  let steps = 0;
  while (state.busy && steps < 40) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    steps += 1;
  }
};

const labelsWithoutStatus = (issue) =>
  issue.labels.filter(
    (label) =>
      !label.startsWith("status:") &&
      label !== WORK_LABEL &&
      label !== STATUS_LABEL.archive &&
      label !== DONE_LABEL
  );

const setStatus = (number, status) => {
  const issue = state.issues.find((item) => item.number === number);
  if (!issue) return;
  const labels = labelsWithoutStatus(issue);
  if (status === "analysis") labels.push(STATUS_LABEL.analysis);
  if (status === "development") labels.push(STATUS_LABEL.development);
  /* Любой переход по флоу, включая назад из «Закрыто», снова открывает issue. */
  patchIssue({ number, labels, state: "open" }, "update");
};

const closeIssue = (number) => {
  const issue = state.issues.find((item) => item.number === number);
  if (!issue) return;
  const labels = [...labelsWithoutStatus(issue), DONE_LABEL];
  patchIssue({ number, labels, state: "closed" }, "update");
};

const cancelIssue = async (number) => {
  const issue = findIssue(number);
  if (!issue) return;

  state.openIssue = null;
  render();
  await waitForIdle();

  const labels = [...labelsWithoutStatus(issue), STATUS_LABEL.archive];
  const ok = await patchIssue({ number, labels, state: "closed" }, "update");
  if (ok) {
    /* Проверено на проде: карточка уходит с доски в архив. */
    state.issues = state.issues.filter((item) => item.number !== number);
    if (state.archiveLoaded && !state.archiveIssues.some((item) => item.number === number)) {
      state.archiveIssues.push({ ...issue, labels, state: "closed" });
      state.archiveCount = state.archiveIssues.length;
    } else if (!state.archiveLoaded && state.archiveCount > 0) {
      state.archiveCount += 1;
    }
    saveCache();
    render();
  } else {
    await load();
  }
};

const deleteIssue = async (number) => {
  const issue = findIssue(number);
  if (!issue) return;

  const confirmed = window.confirm(
    `Удалить задачу #${number} навсегда? Восстановить её будет нельзя.`
  );
  if (!confirmed) return;

  await waitForIdle();
  state.busy = true;
  render();

  try {
    await request(
      "/api/backlog",
      { action: "delete", number },
      { timeout: 4000, attempts: 2 }
    );
    state.issues = state.issues.filter((item) => item.number !== number);
    state.archiveIssues = state.archiveIssues.filter((item) => item.number !== number);
    if (state.archiveLoaded) state.archiveCount = state.archiveIssues.length;
    state.openIssue = null;
    saveCache();
    toast("Задача удалена навсегда");
  } catch (error) {
    toast(errorText(error));
  } finally {
    state.busy = false;
    render();
  }
};

const restoreIssue = async (number) => {
  const issue = findIssue(number);
  if (!issue) return;

  state.openIssue = null;
  render();
  await waitForIdle();

  const ok = await patchIssue({ number, labels: labelsWithoutStatus(issue), state: "open" }, "update");
  if (ok) {
    /* Вернули в работу: карточка уходит из архива и снова попадает на доску. */
    state.archiveIssues = state.archiveIssues.filter((item) => item.number !== number);
    if (state.archiveLoaded) state.archiveCount = state.archiveIssues.length;
    if (!state.issues.some((item) => item.number === number)) {
      state.issues.push({ ...issue, state: "open" });
    }
    saveCache();
    render();
  } else {
    await load();
  }
};

const detailLoading = new Set();

const loadIssueDetail = async (number) => {
  const issue = state.issues.find((item) => item.number === number);
  if (!issue || issue.body !== undefined || detailLoading.has(number)) return;

  detailLoading.add(number);

  try {
    const data = await request(
      "/api/backlog",
      { action: "issue", number },
      { timeout: 1500, attempts: 3 }
    );
    if (!data.issue) return;
    const index = state.issues.findIndex((item) => item.number === number);
    if (index < 0) return;
    state.issues[index] = { ...state.issues[index], ...data.issue };
    saveCache();
    if (state.openIssue === number) render();
  } catch (error) {
    if (error.code === "unauthorized") {
      setToken("");
      state.issues = [];
      state.labels = [];
      state.openIssue = null;
      render("Сессия истекла — войди заново.");
      return;
    }

    const index = state.issues.findIndex((item) => item.number === number);
    if (index >= 0) state.issues[index] = { ...state.issues[index], detailError: true };
    if (state.openIssue === number) render();
    toast("Описание не загрузилось — попробуй ещё раз");
  } finally {
    detailLoading.delete(number);
  }
};

const setupLabels = async () => {
  state.busy = true;
  render();
  try {
    for (const label of missingLabels()) {
      await request("/api/backlog", { action: "create-label", ...label });
    }
    toast("Метки созданы");
    state.busy = false;
    await load();
  } catch (error) {
    state.busy = false;
    toast(errorText(error));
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
    await request("/api/backlog", {
      action: "create",
      title,
      body: String(data.get("body") || "").trim(),
      labels: [...state.formLabels],
    });
    toast("Задача создана");
    state.formOpen = false;
    state.formLabels = new Set();
    state.busy = false;
    await load();
  } catch (error) {
    state.busy = false;
    toast(errorText(error));
    render();
  }
};

const login = async (password) => {
  state.loading = true;
  render();
  try {
    const data = await request("/api/admin/login", { password }, { timeout: 2500, attempts: 4 });
    setToken(data.token);
    state.loading = false;
    await load();
  } catch (error) {
    state.loading = false;
    render(errorText(error));
  }
};

const onClick = (event) => {
  const target = event.target.closest("[data-action]");
  if (!target) return;
  const action = target.dataset.action;
  const number = Number(target.dataset.number);

  if (action === "logout") {
    setToken("");
    state.issues = [];
    state.labels = [];
    render();
    return;
  }
  if (action === "refresh") {
    load();
    if (state.archiveLoaded) loadArchive();
    return;
  }
  if (action === "flush") {
    flushPending();
    return;
  }
  if (action === "new-issue") {
    state.formOpen = !state.formOpen;
    render();
    return;
  }
  if (action === "close-form") {
    state.formOpen = false;
    render();
    return;
  }
  if (action === "setup-labels") {
    setupLabels();
    return;
  }
  if (action === "open-issue") {
    state.openIssue = number;
    state.questionDraft = "";
    render();
    loadIssueDetail(number);
    return;
  }
  if (action === "close-sheet") {
    state.openIssue = null;
    state.questionDraft = "";
    render();
    return;
  }
  if (action === "sheet-backdrop") {
    if (event.target === target) {
      state.openIssue = null;
      render();
    }
    return;
  }
  if (action === "toggle-archive") {
    state.view = state.view === "archive" ? "board" : "archive";
    state.openIssue = null;
    render();
    if (state.view === "archive" && !state.archiveLoaded) loadArchive();
    return;
  }
  if (action === "status") {
    setStatus(number, target.dataset.status);
    return;
  }
  if (action === "close-issue") {
    closeIssue(number);
    return;
  }
  if (action === "cancel-issue") {
    cancelIssue(number);
    return;
  }
  if (action === "restore-issue") {
    restoreIssue(number);
    return;
  }
  if (action === "delete-issue") {
    deleteIssue(number);
    return;
  }
};

const sendComment = async (number, text) => {
  const value = String(text || "").trim();
  if (!value) return;

  state.questionDraft = value;
  state.busy = true;
  render();

  try {
    const data = await request(
      "/api/backlog",
      { action: "comment", number, body: value, notify: true },
      { timeout: 2500, attempts: 3 }
    );
    const issue = state.issues.find((item) => item.number === number);
    if (issue && data.comment) {
      issue.comments = [...(issue.comments || []), data.comment];
    }

    let moved = false;
    if (issue && statusOf(issue) === "backlog") {
      const labels = [...labelsWithoutStatus(issue), STATUS_LABEL.analysis];
      const updated = await request(
        "/api/backlog",
        { action: "update", number, labels },
        { timeout: 2500, attempts: 3 }
      );
      if (updated.issue) {
        const index = state.issues.findIndex((item) => item.number === number);
        if (index >= 0) state.issues[index] = { ...state.issues[index], ...updated.issue };
        moved = true;
      }
    }

    state.questionDraft = "";
    saveCache();
    toast(moved ? "Вопрос отправлен, задача в анализе" : "Вопрос отправлен");
  } catch (error) {
    toast(errorText(error));
  } finally {
    state.busy = false;
    render();
  }
};

const onSubmit = (event) => {
  if (event.target.matches('[data-form="login"]')) {
    event.preventDefault();
    const password = String(new FormData(event.target).get("password") || "");
    login(password);
    return;
  }
  if (event.target.matches('[data-form="create"]')) {
    event.preventDefault();
    createIssue(event.target);
  }
  if (event.target.matches('[data-form="comment"]')) {
    event.preventDefault();
    const number = Number(event.target.dataset.number);
    const text = String(new FormData(event.target).get("question") || "");
    sendComment(number, text);
  }
};

root.addEventListener("click", onClick);
root.addEventListener("submit", onSubmit);

root.addEventListener("input", (event) => {
  if (event.target.matches("[data-question]")) state.questionDraft = event.target.value;
});

root.addEventListener("pointerover", (event) => {
  if (!window.matchMedia || !window.matchMedia("(hover: hover)").matches) return;
  const card = event.target.closest('[data-action="open-issue"]');
  if (!card || card.dataset.prefetched) return;
  card.dataset.prefetched = "1";
  loadIssueDetail(Number(card.dataset.number));
});

window.addEventListener("online", () => {
  if (Object.keys(state.pending).length) flushPending();
});

state.token = token();
render();
load();

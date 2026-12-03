/* Админка бэклога Java Time: вход по паролю, GitHub Issues через Worker. */

const API_BASE = "https://java-quiz-sync.u-vouba.workers.dev";
const TOKEN_KEY = "java-time.admin.token";
const CACHE_KEY = "java-time.admin.cache.v1";
const REQUEST_TIMEOUT = 4000;
const SNAPSHOT_URL = new URL("../backlog.json", location.href).href;
const WORK_LABEL = "in-progress";

const REQUIRED_LABELS = [
  { name: "tech-debt", color: "d4c5f9", description: "Технический долг" },
  { name: "content", color: "0e8a16", description: "Лекции, вопросы, задачи" },
  { name: "design", color: "f89820", description: "Дизайн и UX" },
  { name: WORK_LABEL, color: "fbca04", description: "В работе" },
];

const root = document.getElementById("admin-root");
const toastRoot = document.getElementById("admin-toast");

const state = {
  token: "",
  issues: [],
  labels: [],
  loading: false,
  error: "",
  openIssue: null,
  formOpen: false,
  formLabels: new Set(),
  busy: false,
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
    return data && Array.isArray(data.issues) ? data : null;
  } catch (error) {
    return null;
  }
};

const saveCache = () => {
  try {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({ issues: state.issues, labels: state.labels, at: Date.now() })
    );
  } catch (error) {
    /* приватный режим */
  }
};

const labelChips = (names) =>
  names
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
  const open = state.issues.filter((issue) => issue.state === "open" && !issue.labels.includes(WORK_LABEL));
  const work = state.issues.filter((issue) => issue.state === "open" && issue.labels.includes(WORK_LABEL));
  const closed = state.issues.filter((issue) => issue.state === "closed").slice(0, 20);

  return `
    <div class="backlog-board">
      ${column("Открытые", open, "Пусто.")}
      ${column("В работе", work, "Возьми задачу из «Открытых».")}
      ${column("Закрытые", closed, "Пока ничего не закрыто.")}
    </div>`;
};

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
      <button class="btn" type="button" data-action="close-form">Отмена</button>
    </div>
  </form>`;

const sheet = () => {
  const issue = state.issues.find((item) => item.number === state.openIssue);
  if (!issue) return "";
  const inWork = issue.labels.includes(WORK_LABEL);
  const isOpen = issue.state === "open";
  const description = issue.body
    ? `<pre class="backlog-sheet__body">${escapeHtml(issue.body.slice(0, 4000))}</pre>`
    : issue.preview
      ? `<p class="backlog-sheet__preview">${escapeHtml(issue.preview)}…</p>${
          issue.body === undefined ? '<p class="backlog-sheet__loading">Догружаю полное описание…</p>' : ""
        }`
      : issue.body === undefined
        ? '<p class="backlog-sheet__loading">Загружаю описание…</p>'
        : "";

  return `
    <div class="backlog-sheet" data-action="sheet-backdrop">
      <div class="backlog-sheet__card" role="dialog" aria-modal="true" aria-labelledby="admin-sheet-title">
        <button class="backlog-sheet__close" data-action="close-sheet" type="button" aria-label="Закрыть">✕</button>
        <p class="backlog-sheet__num">#${issue.number} · ${isOpen ? "открыт" : "закрыт"}</p>
        <h2 class="backlog-sheet__title" id="admin-sheet-title">${escapeHtml(issue.title)}</h2>
        <p class="backlog-sheet__labels">${labelChips(issue.labels) || '<span class="backlog-chip backlog-chip--empty">без меток</span>'}</p>
        ${description}
        <div class="backlog-sheet__actions">
          <button class="btn btn--primary" data-action="toggle-work" data-number="${issue.number}" type="button" ${state.busy ? "disabled" : ""}>
            ${inWork ? "Убрать из работы" : "Взять в работу"}
          </button>
          <button class="btn" data-action="toggle-state" data-number="${issue.number}" type="button" ${state.busy ? "disabled" : ""}>
            ${isOpen ? "Закрыть задачу" : "Открыть снова"}
          </button>
          <a class="btn" href="${escapeHtml(issue.url)}" target="_blank" rel="noreferrer noopener">Открыть на GitHub</a>
        </div>
      </div>
    </div>`;
};

const loginView = (error = "") => `
  <div class="admin-topbar">
    <span class="admin-brand">
      <span class="admin-badge" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 9h10v6.2a3.8 3.8 0 0 1-3.8 3.8H8.8A3.8 3.8 0 0 1 5 15.2V9Z"/><path d="M15 10.2h1.3a2.4 2.4 0 0 1 0 4.8H15"/></svg>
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

const boardView = () => `
  <div class="admin-topbar">
    <span class="admin-brand">
      <span class="admin-badge" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 9h10v6.2a3.8 3.8 0 0 1-3.8 3.8H8.8A3.8 3.8 0 0 1 5 15.2V9Z"/><path d="M15 10.2h1.3a2.4 2.4 0 0 1 0 4.8H15"/></svg>
      </span>
      Java Time · Бэклог
    </span>
    <span class="admin-topbar__right">
      <button class="btn" data-action="refresh" type="button" ${state.loading ? "disabled" : ""}>Обновить</button>
      <button class="btn" data-action="logout" type="button">Выйти</button>
    </span>
  </div>
  <div class="backlog-tools">
    <button class="btn btn--primary" data-action="new-issue" type="button" ${state.loading ? "disabled" : ""}>+ Задача</button>
    ${
      missingLabels().length
        ? `<button class="btn" data-action="setup-labels" type="button" ${state.busy ? "disabled" : ""}>Подготовить метки (${missingLabels().length})</button>`
        : ""
    }
  </div>
  ${state.formOpen ? createForm() : ""}
  ${state.error ? `<div class="backlog-error"><p>${escapeHtml(state.error)}</p><button class="btn" data-action="refresh" type="button">Повторить</button></div>` : ""}
  ${state.loading ? '<div class="backlog-loading">Загружаю задачи…</div>' : board()}
  ${sheet()}`;

const render = (loginError = "") => {
  root.innerHTML = state.token ? boardView() : loginView(loginError);
};

const load = async () => {
  if (!state.token) return render();

  const cached = readCache();
  if (cached && !state.issues.length) {
    state.issues = cached.issues;
    state.labels = cached.labels || [];
    saveCache();
  }

  state.loading = !state.issues.length;
  state.error = "";
  render();

  try {
    const snapshot = await loadSnapshot();
    if (!snapshot || !Array.isArray(snapshot.issues)) throw new Error("bad-snapshot");
    state.issues = snapshot.issues;
    state.labels = snapshot.labels || [];
    saveCache();
  } catch (snapshotError) {
    try {
      const data = await request("/api/backlog", { action: "list" });
      state.issues = data.issues || [];
      state.labels = data.labels || [];
      saveCache();
    } catch (error) {
      if (error.code === "unauthorized") {
        setToken("");
        render("Сессия истекла — войди заново.");
        return;
      }
      state.error = errorText(error);
    }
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
    const data = await request("/api/backlog", { action, ...payload });
    if (data.issue) {
      const index = state.issues.findIndex((issue) => issue.number === data.issue.number);
      if (index >= 0) state.issues[index] = data.issue;
    }
    saveCache();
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
    if (index >= 0) state.issues[index] = { ...state.issues[index], body: "" };
    if (state.openIssue === number) render();
    toast(errorText(error));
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
    render();
    loadIssueDetail(number);
    return;
  }
  if (action === "close-sheet") {
    state.openIssue = null;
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
  if (action === "toggle-work") {
    toggleWork(number);
    return;
  }
  if (action === "toggle-state") {
    const issue = state.issues.find((item) => item.number === number);
    if (issue) patchIssue({ number, state: issue.state === "open" ? "closed" : "open" }, "state");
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
};

root.addEventListener("click", onClick);
root.addEventListener("submit", onSubmit);

root.addEventListener("pointerover", (event) => {
  if (!window.matchMedia || !window.matchMedia("(hover: hover)").matches) return;
  const card = event.target.closest('[data-action="open-issue"]');
  if (!card || card.dataset.prefetched) return;
  card.dataset.prefetched = "1";
  loadIssueDetail(Number(card.dataset.number));
});

state.token = token();
render();
load();

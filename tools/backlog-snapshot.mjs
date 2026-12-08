/* Снимок бэклога для доски: пагинация GitHub и разделение на «активные» и «архив».

   Активные — открытые задачи и закрытые, которые ещё ждут проверки на проде.
   Архив — задачи с меткой `archive` (проверены на проде, замечаний нет).
   Архив возит только шапку задачи: тело и комментарии остаются на GitHub.

   Чистые функции без сети и файлов — их проверяет tests/backlog-snapshot.test.mjs. */

export const ARCHIVE_LABEL = "archive";
export const PER_PAGE = 100;
export const MAX_PAGES = 30;
export const BODY_LIMIT = 4000;
export const PREVIEW_LIMIT = 140;
export const COMMENT_LIMIT = 10;
export const COMMENT_BODY_LIMIT = 1500;

export const isArchived = (issue) =>
  Array.isArray(issue?.labels) && issue.labels.includes(ARCHIVE_LABEL);

/* GitHub отдаёт не больше per_page за раз. Одна страница на 100 задач молча
   отрезала хвост репозитория: открытые задачи старше сотни не попадали в снимок
   и не появлялись на доске. */
export const fetchAllPages = async (fetchPage, perPage = PER_PAGE, maxPages = MAX_PAGES) => {
  const all = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const rows = await fetchPage(page);
    if (!Array.isArray(rows) || rows.length === 0) break;
    all.push(...rows);
    if (rows.length < perPage) break;
  }
  return all;
};

export const previewOf = (body) =>
  String(body || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, PREVIEW_LIMIT);

export const normalizeComment = (comment) => ({
  author: (comment.user && comment.user.login) || "",
  body: (comment.body || "").slice(0, COMMENT_BODY_LIMIT),
  createdAt: comment.created_at,
});

export const normalizeIssue = (issue, comments = []) => {
  const body = issue.body || "";
  return {
    number: issue.number,
    title: issue.title,
    state: issue.state,
    labels: (issue.labels || []).map((label) => (typeof label === "string" ? label : label.name)),
    updatedAt: issue.updated_at,
    url: issue.html_url,
    body: body.slice(0, BODY_LIMIT),
    preview: previewOf(body),
    comments,
  };
};

/* Архивная карточка — только шапка: номер, заголовок, метки, дата, ссылка. */
export const slimIssue = (issue) => ({
  number: issue.number,
  title: issue.title,
  state: issue.state,
  labels: [...(issue.labels || [])],
  updatedAt: issue.updatedAt,
  url: issue.url,
  preview: issue.preview || previewOf(issue.body),
});

export const splitIssues = (issues) => {
  const active = [];
  const archived = [];
  for (const issue of issues || []) {
    (isArchived(issue) ? archived : active).push(issue);
  }
  return { active, archived };
};

/* Два файла: backlog.json (активные) и backlog-archive.json (архив). */
export const buildSnapshots = ({ issues, labels }) => {
  const { active, archived } = splitIssues(issues);
  return {
    /* archiveCount — чтобы кнопка «Архив (N)» знала счёт, не скачивая файл. */
    active: { issues: active, labels: [...(labels || [])], archiveCount: archived.length },
    archive: { issues: archived.map(slimIssue), labels: [...(labels || [])] },
  };
};

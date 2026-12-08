/* Снимок бэклога для админки: issues + labels → backlog.json и backlog-archive.json.
   Запускается GitHub Action при изменениях issues и по расписанию.

   Активные задачи (открытые + закрытые без метки archive) едут с телом и
   комментариями — это работающая доска. Архив (метка archive) едет только
   шапкой: номер, заголовок, метки, дата, ссылка. */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  COMMENT_LIMIT,
  buildSnapshots,
  fetchAllPages,
  normalizeComment,
  normalizeIssue,
  splitIssues,
} from "./backlog-snapshot.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const REPO = process.env.GITHUB_REPOSITORY || "ward93-ux/java-quiz";
const TOKEN = process.env.GITHUB_TOKEN || "";

if (!TOKEN) {
  console.error("Нужен GITHUB_TOKEN");
  process.exit(1);
}

const api = async (path) => {
  const response = await fetch(`https://api.github.com/repos/${REPO}${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${TOKEN}`,
      "User-Agent": "java-quiz-backlog-snapshot",
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });
  if (!response.ok) throw new Error(`github-${response.status} ${path}`);
  return response.json();
};

const labels = await api("/labels?per_page=100");

/* Все страницы: репозиторий перевалил за 100 задач, и хвост терялся. */
const raw = await fetchAllPages((page) =>
  api(`/issues?state=all&per_page=100&sort=updated&page=${page}`)
);

const issues = (raw || []).filter((issue) => !issue.pull_request);
const commentCount = new Map(
  issues.map((issue) => [issue.number, Number(issue.comments) || 0])
);

const normalized = issues.map((issue) => normalizeIssue(issue));
const { active, archived } = splitIssues(normalized);

/* Комментарии тянем только для активных: архивная карточка ведёт на GitHub. */
const commentsByNumber = new Map();
for (const issue of active) {
  if ((commentCount.get(issue.number) || 0) > 0) {
    try {
      const rows = await api(`/issues/${issue.number}/comments?per_page=100`);
      commentsByNumber.set(issue.number, (rows || []).slice(-COMMENT_LIMIT).map(normalizeComment));
    } catch (error) {
      commentsByNumber.set(issue.number, []);
    }
  }
}

const withComments = normalized.map((issue) =>
  commentsByNumber.has(issue.number)
    ? { ...issue, comments: commentsByNumber.get(issue.number) }
    : issue
);

const labelList = (labels || []).map((label) => ({ name: label.name, color: label.color }));

const writeIfChanged = (name, snapshot) => {
  const file = join(ROOT, name);
  const next = `${JSON.stringify(snapshot, null, 2)}\n`;

  try {
    if (readFileSync(file, "utf8") === next) {
      console.log(`${name} без изменений`);
      return false;
    }
  } catch (error) {
    /* файла ещё нет */
  }

  writeFileSync(file, next);
  console.log(`${name}: ${snapshot.issues.length} задач, ${snapshot.labels.length} меток`);
  return true;
};

const snapshots = buildSnapshots({ issues: withComments, labels: labelList });

writeIfChanged("backlog.json", snapshots.active);
writeIfChanged("backlog-archive.json", snapshots.archive);

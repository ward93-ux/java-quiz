/* Снимок бэклога для админки: issues + labels → backlog.json.
   Запускается GitHub Action при изменениях issues и по расписанию. */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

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

const issues = await api("/issues?state=all&per_page=100&sort=updated");
const labels = await api("/labels?per_page=100");

const normalize = (issue) => {
  const body = issue.body || "";
  return {
    number: issue.number,
    title: issue.title,
    state: issue.state,
    labels: (issue.labels || []).map((label) => (typeof label === "string" ? label : label.name)),
    updatedAt: issue.updated_at,
    url: issue.html_url,
    body: body.slice(0, 4000),
    preview: body.replace(/\s+/g, " ").trim().slice(0, 140),
  };
};

const snapshot = {
  issues: (issues || []).filter((issue) => !issue.pull_request).map(normalize),
  labels: (labels || []).map((label) => ({ name: label.name, color: label.color })),
};

const file = join(ROOT, "backlog.json");
const next = `${JSON.stringify(snapshot, null, 2)}\n`;

try {
  if (readFileSync(file, "utf8") === next) {
    console.log("backlog.json без изменений");
    process.exit(0);
  }
} catch (error) {
  /* файла ещё нет */
}

writeFileSync(file, next);
console.log(`backlog.json: ${snapshot.issues.length} задач, ${snapshot.labels.length} меток`);

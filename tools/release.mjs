/* Релиз одной командой: bump → тесты → коммит → пуш → проверка живой версии.
   Запуск: node tools/release.mjs "сообщение коммита" */

import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SITE = "https://javatime.ru/";
const REPO = "ward93-ux/java-quiz";
const TIMEOUT_MS = 8 * 60 * 1000;
const STEP_MS = 15 * 1000;
const message = process.argv[2] || "";

const run = (command) => execSync(command, { cwd: ROOT, stdio: "inherit" });

const currentVersion = () => {
  const html = readFileSync(join(ROOT, "index.html"), "utf8");
  const match = html.match(/class="footer__version"[^>]*>([\d.]+)</);
  if (!match) throw new Error("не нашёл версию в подвале index.html");
  return match[1];
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const liveVersion = async () => {
  try {
    const response = await fetch(`${SITE}index.html`, { headers: { "cache-control": "no-cache" } });
    if (!response.ok) return null;
    const html = await response.text();
    const match = html.match(/class="footer__version"[^>]*>([\d.]+)</);
    return match ? match[1] : null;
  } catch (error) {
    /* сеть моргнула — попробуем на следующем шаге, релиз не валим */
    return null;
  }
};

const pagesFailure = async (sha) => {
  try {
    const response = await fetch(
      `https://api.github.com/repos/${REPO}/actions/runs?per_page=5`
    );
    if (!response.ok) return false;
    const data = await response.json();
    return data.workflow_runs.some(
      (run) =>
        run.name.startsWith("pages") &&
        run.head_sha.startsWith(sha) &&
        run.conclusion === "failure"
    );
  } catch (error) {
    return false;
  }
};

const main = async () => {
  const from = currentVersion();
  const [major, minor] = from.split(".");
  const to = `${major}.${Number(minor) + 1}`;

  console.log(`\nРелиз v${from} → v${to}\n`);

  run(`node tools/bump.mjs ${to}`);
  /* Фид квиза — производная банка вопросов: перегенерировать до тестов,
     чтобы забыть про него было нельзя (#134e). */
  run("node tools/gen-quiz-feed.mjs");
  run("npm test");
  /* Задачи практики: решение должно компилироваться и совпадать с проверкой */
  run("npm run tasks:java");
  /* Кодовые карточки и вопросы: вывод/ошибка компиляции по данным (#138) */
  run("npm run verify-code-content");
  /* Вёрстка: эталон проверяем до пуша, иначе дрейф замечают только глазами */
  run("npm run css:check");

  run("git add -A");
  const text = message || `release v${to}`;
  run(`git commit -q -m ${JSON.stringify(text)}`);

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      run("git pull --rebase");
      run("git push");
      break;
    } catch (error) {
      if (attempt === 2) throw error;
      console.log("Пуш не прошёл, пробую ещё раз…");
      await sleep(2000);
    }
  }
  const sha = execSync("git rev-parse --short HEAD", { cwd: ROOT }).toString().trim();
  run("git push");

  console.log(`\nПуш ${sha}. Ждём публикацию v${to} на ${SITE} …\n`);

  const started = Date.now();
  while (Date.now() - started < TIMEOUT_MS) {
    const live = await liveVersion();
    if (live === to) {
      console.log(`\nГотово: сайт отдаёт v${to} — ${SITE}`);
      return;
    }

    const failed = await pagesFailure(sha);
    if (failed) {
      console.error(
        `\nСборка Pages упала для ${sha} (часто это сбой загрузки образа Jekyll).\n` +
          "Перезапусти пустым коммитом:\n" +
          '  git commit --allow-empty -m "chore: перезапуск Pages" && git push\n'
      );
      process.exit(1);
    }

    await sleep(STEP_MS);
  }

  console.error(
    `\nНе дождались v${to} за 8 минут. Проверь Actions: https://github.com/${REPO}/actions\n` +
      "Если сборка зависла — перезапусти пустым коммитом."
  );
  process.exit(1);
};

main().catch((error) => {
  console.error(`\nОшибка релиза: ${error.message}`);
  process.exit(1);
});

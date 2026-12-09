/* Проверка задач практики компилятором — по изменениям.

   Для каждой задачи (`js/practice.js` + `js/practice-blocks.js`):
   1. solution компилируется и даёт ровно ожидаемый вывод (exact) или все
      подстроки (containsAll);
   2. starter НЕ даёт готовый ответ: либо не компилируется (там, где надо писать
      метод), либо собирается, но выдаёт не то (там, где надо искать баг);
   3. ответ выводим из условия: слова из ожидаемого вывода есть в стартере,
      описании или подсказках (иначе ученику придётся угадывать).

   Режимы:
   - по умолчанию — только задачи, которых нет в baseline или у которых
     изменились starter/solution/check (это секунды, а не минуты);
   - `--all` — все задачи (CI и «проверить всё»);
   - `--save-baseline` — сохранить отпечатки без запуска (первичный baseline).

   Нет JDK — проверка пропускается с понятным сообщением (код 0).

   Запуск: node tools/tasks-java.mjs [--all] [--save-baseline]
*/

import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { cpus, tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";

import { PRACTICE_TASKS } from "../js/practice.js";
import { PRACTICE_BLOCKS } from "../js/practice-blocks.js";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const BASELINE_FILE = join(ROOT, "tools", "tasks-java-baseline.json");
const RUN_TIMEOUT = 20_000;

const args = new Set(process.argv.slice(2));
const checkAll = args.has("--all");
const saveBaseline = args.has("--save-baseline");

const tasks = [...PRACTICE_TASKS, ...(PRACTICE_BLOCKS || []).flatMap((block) => block.tasks || [])];

/* Отпечаток задачи: меняется только когда меняется сама задача, а не текст лекции. */
const fingerprint = (task) =>
  createHash("sha256")
    .update(JSON.stringify({ starter: task.starter, solution: task.solution, check: task.check }))
    .digest("hex")
    .slice(0, 16);

const loadBaseline = () => {
  try {
    return JSON.parse(readFileSync(BASELINE_FILE, "utf8"));
  } catch (error) {
    return {};
  }
};

const saveFingerprints = (baseline) => {
  writeFileSync(BASELINE_FILE, `${JSON.stringify(baseline, null, 2)}\n`);
};

const hasJava = () => {
  try {
    execFileSync("javac", ["-version"], { stdio: "pipe", timeout: RUN_TIMEOUT });
    execFileSync("java", ["-version"], { stdio: "pipe", timeout: RUN_TIMEOUT });
    return true;
  } catch (error) {
    return false;
  }
};

const matches = (task, output) => {
  const { type, value } = task.check || {};
  const text = String(output ?? "").replace(/\r\n/g, "\n").trim();
  if (Array.isArray(value)) {
    return value.every((part) => text.includes(String(part)));
  }
  return type === "exact" ? text === String(value ?? "").trim() : text.includes(String(value ?? ""));
};

const execAsync = promisify(execFile);

const runJava = async (source, workDir) => {
  writeFileSync(join(workDir, "Main.java"), source);

  try {
    await execAsync("javac", ["-encoding", "UTF-8", "Main.java"], { cwd: workDir, timeout: RUN_TIMEOUT });
  } catch (error) {
    return { compiled: false, output: "", error: String(error.stderr || error.message).split("\n")[0] };
  }

  try {
    const { stdout } = await execAsync("java", ["-Dfile.encoding=UTF-8", "Main"], {
      cwd: workDir,
      timeout: RUN_TIMEOUT,
    });
    return { compiled: true, output: stdout, error: "" };
  } catch (error) {
    return { compiled: true, output: String(error.stdout || ""), error: "ошибка выполнения" };
  }
};

const unknownExpectation = (task) => {
  const expected = Array.isArray(task.check.value)
    ? task.check.value.join(" ")
    : String(task.check.value ?? "");
  const known = [task.starter, task.description, ...(task.hints || [])].join(" ").toLowerCase();
  const words = [...new Set(expected.split(/[^0-9A-Za-zА-Яа-яЁё-]+/))].filter(
    (word) => word.length > 2 && !/^[0-9.]+$/.test(word)
  );
  return words.filter((word) => !known.includes(word.toLowerCase()));
};

const baseline = loadBaseline();

if (saveBaseline) {
  const next = {};
  tasks.forEach((task) => {
    next[task.id] = fingerprint(task);
  });
  saveFingerprints(next);
  console.log(`tasks:java — baseline сохранён: ${tasks.length} задач (без прогона).`);
  process.exit(0);
}

const changed = checkAll
  ? tasks
  : tasks.filter((task) => baseline[task.id] !== fingerprint(task));

if (!changed.length) {
  console.log(`tasks:java — изменений нет: пропущено ${tasks.length} задач (полный прогон — --all).`);
  process.exit(0);
}

if (!hasJava()) {
  console.log("tasks:java — пропуск: не найден JDK (javac/java). В CI нужен actions/setup-java.");
  process.exit(0);
}

const problems = [];
const root = mkdtempSync(join(tmpdir(), "java-quiz-tasks-"));
const CONCURRENCY = Math.max(4, Math.min(10, cpus().length - 1));

const checkTask = async (task) => {
  const workDir = mkdtempSync(join(root, `${task.id}-`));
  try {
    const solution = await runJava(task.solution, workDir);
    if (!solution.compiled) {
      problems.push(`${task.id} (${task.title}): решение не компилируется — ${solution.error}`);
    } else if (!matches(task, solution.output)) {
      problems.push(
        `${task.id} (${task.title}): вывод решения не совпал\n    ожидалось: ${JSON.stringify(
          task.check.value
        )}\n    получено:  ${JSON.stringify(String(solution.output).trim())}`
      );
    }

    const unknown = unknownExpectation(task);
    if (unknown.length) {
      problems.push(
        `${task.id} (${task.title}): ответ нельзя вывести из условия — в описании/стартере нет: ${unknown
          .map((word) => `«${word}»`)
          .join(", ")}`
      );
    }

    const starter = await runJava(task.starter, workDir);
    if (starter.compiled && matches(task, starter.output)) {
      problems.push(`${task.id} (${task.title}): стартер уже даёт готовый ответ — задача ничего не проверяет`);
    }
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
};

const queue = [...changed];
const workers = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
  while (queue.length) await checkTask(queue.shift());
});

try {
  await Promise.all(workers);
} finally {
  rmSync(root, { recursive: true, force: true });
}

if (problems.length) {
  console.error(`\ntasks:java — проблем в задачах: ${problems.length}\n`);
  problems.forEach((problem) => console.error(`  • ${problem}`));
  console.error("\nЗадача должна решаться, стартер не должен её решать, ответ — выводиться из условия.");
  process.exit(1);
}

/* Успешный прогон: запоминаем отпечатки проверенных задач. */
const next = { ...baseline };
changed.forEach((task) => {
  next[task.id] = fingerprint(task);
});
if (existsSync(BASELINE_FILE) || changed.length) saveFingerprints(next);

console.log(
  `tasks:java — проверено ${changed.length} из ${tasks.length} (изменённые): решения совпадают, стартеры требуют работы.`
);

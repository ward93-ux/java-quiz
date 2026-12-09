/* Проверка задач практики компилятором: задача должна решаться.

   Для каждой задачи (`js/practice.js` + `js/practice-blocks.js`):
   1. solution компилируется и даёт ровно ожидаемый вывод (exact) или все
      подстроки (containsAll);
   2. starter НЕ даёт готовый ответ: либо не компилируется (там, где надо писать
      метод), либо собирается, но выдаёт не то (там, где надо искать баг).

   Нет JDK — проверка пропускается с понятным сообщением (код 0), чтобы релиз
   не блокировался на машине без Java. В CI включается отдельным шагом.

   Запуск: node tools/tasks-java.mjs
*/

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

import { PRACTICE_TASKS } from "../js/practice.js";
import { PRACTICE_BLOCKS } from "../js/practice-blocks.js";

const RUN_TIMEOUT = 20_000;

const tasks = [...PRACTICE_TASKS, ...(PRACTICE_BLOCKS || []).flatMap((block) => block.tasks || [])];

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

/* Компилирует и запускает Main.java во временной папке.
   Возвращает { compiled, output, error }. */
const runJava = (source, workDir) => {
  writeFileSync(join(workDir, "Main.java"), source);

  try {
    execFileSync("javac", ["-encoding", "UTF-8", "Main.java"], {
      cwd: workDir,
      stdio: "pipe",
      timeout: RUN_TIMEOUT,
    });
  } catch (error) {
    return { compiled: false, output: "", error: String(error.stderr || error.message).split("\n")[0] };
  }

  try {
    const output = execFileSync("java", ["-Dfile.encoding=UTF-8", "Main"], {
      cwd: workDir,
      stdio: "pipe",
      timeout: RUN_TIMEOUT,
    }).toString();
    return { compiled: true, output, error: "" };
  } catch (error) {
    return { compiled: true, output: String(error.stdout || ""), error: "ошибка выполнения" };
  }
};

if (!hasJava()) {
  console.log("tasks:java — пропуск: не найден JDK (javac/java). В CI нужен actions/setup-java.");
  process.exit(0);
}

/* Ответ должен быть выводим из условия: иначе ученику придётся угадывать.
   Числа не проверяем — они обычно вычисляются; слова и идентификаторы — да. */
const unknownExpectation = (task) => {
  const expected = Array.isArray(task.check.value)
    ? task.check.value.join(" ")
    : String(task.check.value ?? "");
  const known = [task.starter, task.description, ...(task.hints || [])]
    .join(" ")
    .toLowerCase();
  const words = [...new Set(expected.split(/[^0-9A-Za-zА-Яа-яЁё-]+/))]
    .filter((word) => word.length > 2 && !/^[0-9.]+$/.test(word));
  return words.filter((word) => !known.includes(word.toLowerCase()));
};

const problems = [];
const root = mkdtempSync(join(tmpdir(), "java-quiz-tasks-"));

try {
  for (const task of tasks) {
    const workDir = mkdtempSync(join(root, `${task.id}-`));

    const solution = runJava(task.solution, workDir);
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

    const starter = runJava(task.starter, workDir);
    if (starter.compiled && matches(task, starter.output)) {
      problems.push(`${task.id} (${task.title}): стартер уже даёт готовый ответ — задача ничего не проверяет`);
    }

    rmSync(workDir, { recursive: true, force: true });
  }
} finally {
  rmSync(root, { recursive: true, force: true });
}

if (problems.length) {
  console.error(`\ntasks:java — проблем в задачах: ${problems.length}\n`);
  problems.forEach((problem) => console.error(`  • ${problem}`));
  console.error("\nЗадача должна решаться: решение совпадает с проверкой, стартер — нет.");
  process.exit(1);
}

console.log(`tasks:java — ${tasks.length} задач проверено: решения совпадают, стартеры требуют работы.`);

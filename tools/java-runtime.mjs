/* Общий запуск Java для инструментов проверки (tasks:java, verify-code-content):
   поиск JDK, компиляция/запуск сниппета и нормализация stdout в одном месте. */

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";

export const RUN_TIMEOUT = 20_000;

const execAsync = promisify(execFile);

export const hasJava = () => {
  try {
    execFileSync("javac", ["-version"], { stdio: "pipe", timeout: RUN_TIMEOUT });
    execFileSync("java", ["-version"], { stdio: "pipe", timeout: RUN_TIMEOUT });
    return true;
  } catch (error) {
    return false;
  }
};

/* Точное сравнение вывода: как в tasks:java — только нормализуем переводы строк
   и убираем крайние пробелы. */
export const exactOutput = (value) => String(value ?? "").replace(/\r\n/g, "\n").trim();

/* Сравнение однострочных ожиданий квиза: многострочный stdout склеивается в
   одну строку через пробел («Вторник\nСреда» → «Вторник Среда»). */
export const collapseOutput = (value) =>
  String(value ?? "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .join(" ")
    .trim();

const PUBLIC_CLASS_RE = /\bpublic\s+(?:final\s+|abstract\s+)?class\s+([A-Za-z_$][\w$]*)/;
const CLASS_RE = /\bclass\s+([A-Za-z_$][\w$]*)/g;
const MAIN_RE = /\bstatic\s+void\s+main\s*\(/;

/* Класс с main: последний объявленный до main. Публичный класс задаёт имя файла. */
const publicClassName = (source) => {
  const match = String(source).match(PUBLIC_CLASS_RE);
  return match ? match[1] : null;
};

const mainClassName = (source) => {
  const text = String(source);
  const mainIndex = text.search(MAIN_RE);
  if (mainIndex < 0) return null;
  const classes = [...text.slice(0, mainIndex).matchAll(CLASS_RE)];
  return classes.length ? classes[classes.length - 1][1] : null;
};

export const hasMainMethod = (source) => MAIN_RE.test(String(source));

export const runJava = async (source, workDir, { run = true } = {}) => {
  const code = String(source ?? "");
  const fileName = `${publicClassName(code) || "Main"}.java`;
  writeFileSync(join(workDir, fileName), code);

  try {
    await execAsync("javac", ["-encoding", "UTF-8", fileName], {
      cwd: workDir,
      timeout: RUN_TIMEOUT,
    });
  } catch (error) {
    const stderr = String(error.stderr || error.message);
    const errorLines = [...stderr.matchAll(/\.java:(\d+):\s*error:/g)].map((match) =>
      Number(match[1])
    );
    return {
      compiled: false,
      ran: false,
      output: "",
      error: stderr.split("\n")[0],
      stderr,
      errorLines,
    };
  }

  const mainClass = mainClassName(code);
  if (!run || !mainClass) {
    return {
      compiled: true,
      ran: false,
      mainClass,
      output: "",
      error: "",
      stderr: "",
      errorLines: [],
    };
  }

  try {
    const { stdout } = await execAsync("java", ["-Dfile.encoding=UTF-8", mainClass], {
      cwd: workDir,
      timeout: RUN_TIMEOUT,
    });
    return {
      compiled: true,
      ran: true,
      mainClass,
      output: stdout,
      error: "",
      stderr: "",
      errorLines: [],
    };
  } catch (error) {
    return {
      compiled: true,
      ran: true,
      mainClass,
      output: String(error.stdout || ""),
      error: "ошибка выполнения",
      stderr: String(error.stderr || ""),
      errorLines: [],
    };
  }
};

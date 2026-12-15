/* Проверка кодовых карточек/вопросов через JDK (#138).

   Что запускается:
   - output-карточки теории: compile + run, stdout сравнивается с
     options[answer] (многострочный вывод склеивается в строку через пробел);
   - gap-карточки: верный вариант подставляется вместо {{}}, compile + run;
   - bug-карточки: код не должен компилироваться, ошибка — на строке answer;
   - кодовые вопросы квиза: по умолчанию output (stdout = options[correct]);
     вопрос с ожидаемой ошибкой явно помечен в js/data.js:
       codeExpect: "compile-error"            — компиляция обязана упасть;
       codeErrorLine: 4                        — ошибка на этой строке сниппета;
     маркеров нет — значит вопрос output, эвристики по тексту нет;
   - сниппеты вкладки «Код»: stdout сравнивается с exercise.output.

   Что не запускается: choice-карточки и вопросы без code — концептуальные,
   их проверяет ревьюер. Без JDK проверка пропускается с понятным сообщением.

   Запуск: node tools/verify-code-content.mjs (или npm run verify-code-content) */

import { mkdtempSync, rmSync } from "node:fs";
import { cpus, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { THEORY } from "../js/theory-cards.js";
import { TOPICS } from "../js/data.js";
import { EXPLANATION_CODE_EXERCISES } from "../js/explanation-code-content.js";
import {
  collapseOutput,
  exactOutput,
  hasJava,
  hasMainMethod,
  runJava,
} from "./java-runtime.mjs";

/* ---------- Разбор и обёртка фрагментов кода ---------- */

const isWordChar = (char) => /[\w$]/.test(char || "");

/* Диапазоны top-level class-блоков: фрагмент вопроса может содержать
   объявление класса и идущие после него statements (пример — Counter). */
const classRanges = (code) => {
  const ranges = [];
  const length = code.length;
  let index = 0;
  let depth = 0;
  let start = -1;

  while (index < length) {
    const char = code[index];

    if (char === '"' || char === "'") {
      const quote = char;
      index += 1;
      while (index < length) {
        if (code[index] === "\\") {
          index += 2;
          continue;
        }
        if (code[index] === quote) {
          index += 1;
          break;
        }
        index += 1;
      }
      continue;
    }
    if (char === "/" && code[index + 1] === "/") {
      while (index < length && code[index] !== "\n") index += 1;
      continue;
    }
    if (char === "/" && code[index + 1] === "*") {
      const end = code.indexOf("*/", index + 2);
      index = end < 0 ? length : end + 2;
      continue;
    }

    if (
      depth === 0 &&
      code.startsWith("class", index) &&
      !isWordChar(code[index - 1]) &&
      !isWordChar(code[index + 5])
    ) {
      const lineStart = code.lastIndexOf("\n", index - 1) + 1;
      const prefix = code.slice(lineStart, index);
      if (/^\s*(?:(?:public|final|abstract|private|protected|static)\s+)*$/.test(prefix)) {
        let cursor = index + 5;
        while (cursor < length && /\s/.test(code[cursor])) cursor += 1;
        while (cursor < length && isWordChar(code[cursor])) cursor += 1;
        while (cursor < length && code[cursor] !== "{" && code[cursor] !== ";") cursor += 1;
        if (cursor < length && code[cursor] === "{") {
          start = lineStart;
          depth = 1;
          index = cursor + 1;
          continue;
        }
      }
    }

    if (char === "{") {
      depth += 1;
      index += 1;
      continue;
    }
    if (char === "}") {
      if (depth > 0) depth -= 1;
      if (depth === 0 && start >= 0) {
        ranges.push({ start, end: index + 1 });
        start = -1;
      }
      index += 1;
      continue;
    }
    index += 1;
  }
  return ranges;
};

const lineOfIndex = (code, index) => {
  let line = 1;
  for (let cursor = 0; cursor < index; cursor += 1) {
    if (code[cursor] === "\n") line += 1;
  }
  return line;
};

/* Фрагмент без main: top-level классы — наружу, остальные строки — в
   class Main { main }. Возвращает source и карту «строка source → строка
   исходного сниппета», чтобы номера строк ошибок не сдвигались. */
const wrapFragment = (code) => {
  const text = String(code ?? "");
  const lines = text.split("\n");
  const intervals = classRanges(text).map((range) => ({
    start: lineOfIndex(text, range.start),
    end: lineOfIndex(text, Math.max(range.start, range.end - 1)),
  }));
  const isClassLine = new Array(lines.length).fill(false);
  intervals.forEach(({ start, end }) => {
    for (let line = start; line <= end; line += 1) isClassLine[line - 1] = true;
  });

  const output = [];
  const lineMap = [];
  const push = (line, original) => {
    output.push(line);
    lineMap.push(original);
  };

  intervals.forEach(({ start, end }) => {
    for (let line = start; line <= end; line += 1) push(lines[line - 1], line);
  });
  push("class Main {", null);
  push("    public static void main(String[] args) {", null);
  lines.forEach((line, index) => {
    if (!isClassLine[index]) push(line, index + 1);
  });
  push("    }", null);
  push("}", null);

  return { source: `${output.join("\n")}\n`, lineMap };
};

const identityMap = (source) =>
  Array.from({ length: String(source ?? "").split("\n").length }, (_, index) => index + 1);

const prepareFragment = (code) => {
  if (hasMainMethod(code)) return { source: code, lineMap: identityMap(code) };
  return wrapFragment(code);
};

const prepareCardCode = (code) => {
  if (hasMainMethod(code) || /\bclass\s+[A-Za-z_$]/.test(code)) {
    return { source: code, lineMap: identityMap(code) };
  }
  return wrapFragment(code);
};

/* ---------- Сбор проверяемых единиц ---------- */

export const collectCodeChecks = ({
  theory = THEORY,
  topics = TOPICS,
  explanation = EXPLANATION_CODE_EXERCISES,
} = {}) => {
  const items = [];
  const skipped = { theoryChoice: 0, theoryReadOnly: 0, questionsWithoutCode: 0 };

  Object.entries(theory || {}).forEach(([lectureId, deck]) => {
    (deck.cards || []).forEach((card) => {
      if (card.check === null) {
        skipped.theoryReadOnly += 1;
        return;
      }
      const type = card.check?.type;
      if (type === "choice") {
        skipped.theoryChoice += 1;
        return;
      }
      if (!["output", "gap", "bug"].includes(type)) return;
      items.push({
        kind: `card-${type}`,
        id: `card:${card.id}`,
        label: `карточка ${card.id} (лекция ${lectureId})`,
        card,
      });
    });
  });

  (topics || []).forEach((topic) => {
    (topic.questions || []).forEach((question, index) => {
      if (typeof question.code !== "string" || !question.code.trim()) {
        skipped.questionsWithoutCode += 1;
        return;
      }
      const compileError = question.codeExpect === "compile-error";
      items.push({
        kind: compileError ? "question-compile-error" : "question-output",
        id: `${topic.id}[${index}]`,
        label: `вопрос ${topic.id}[${index}] «${String(question.q ?? "").slice(0, 50)}»`,
        question,
      });
    });
  });

  (explanation || []).forEach((exercise) => {
    items.push({
      kind: "exercise-output",
      id: exercise.id,
      label: `сниппет «Код» ${exercise.id}`,
      exercise,
    });
  });

  return { items, skipped };
};

const statsOf = (items, skipped) => {
  const stats = {
    cards: { output: 0, gap: 0, bug: 0 },
    questions: { output: 0, compileError: 0 },
    exercises: 0,
    skipped,
  };
  items.forEach((item) => {
    if (item.kind === "card-output") stats.cards.output += 1;
    if (item.kind === "card-gap") stats.cards.gap += 1;
    if (item.kind === "card-bug") stats.cards.bug += 1;
    if (item.kind === "question-output") stats.questions.output += 1;
    if (item.kind === "question-compile-error") stats.questions.compileError += 1;
    if (item.kind === "exercise-output") stats.exercises += 1;
  });
  return stats;
};

/* ---------- Проверка одной единицы ---------- */

const firstLine = (value) => String(value ?? "").split("\n")[0];

const checkItem = async (item, workDir, problems) => {
  const pushProblem = (message) => problems.push(`${item.label}: ${message}`);

  if (item.kind === "card-output" || item.kind === "card-gap") {
    const check = item.card.check;
    const code =
      item.kind === "card-gap"
        ? String(check.code).replace("{{}}", String(check.options[check.answer]))
        : check.code;
    const prepared = prepareCardCode(code);
    const result = await runJava(prepared.source, workDir);
    if (!result.compiled) {
      pushProblem(`код не компилируется — ${firstLine(result.stderr)}`);
      return;
    }
    if (!result.ran) {
      pushProblem("код не запускается — нет метода main");
      return;
    }
    if (result.error) {
      pushProblem(`ошибка выполнения — ${firstLine(result.stderr)}`);
      return;
    }
    if (item.kind === "card-output") {
      const expected = String(check.options[check.answer]);
      if (collapseOutput(result.output) !== collapseOutput(expected)) {
        pushProblem(
          `вывод не совпал\n    ожидалось: ${JSON.stringify(collapseOutput(expected))}\n    получено:  ${JSON.stringify(
            collapseOutput(result.output)
          )}`
        );
      }
    }
    return;
  }

  if (item.kind === "card-bug") {
    const check = item.card.check;
    const prepared = prepareCardCode(check.code);
    const result = await runJava(prepared.source, workDir, { run: false });
    if (result.compiled) {
      pushProblem("bug-карточка компилируется — ожидалась ошибка компиляции");
      return;
    }
    const lines = result.errorLines
      .map((line) => prepared.lineMap[line - 1])
      .filter((line) => Number.isInteger(line));
    if (!lines.includes(check.answer)) {
      pushProblem(
        `ожидалась ошибка на строке ${check.answer}, компилятор сообщил строки: ${
          lines.length ? lines.join(", ") : "нет"
        } — ${firstLine(result.stderr)}`
      );
    }
    return;
  }

  if (item.kind === "question-output" || item.kind === "question-compile-error") {
    const question = item.question;
    if (question.codeExpect !== undefined && question.codeExpect !== "compile-error") {
      pushProblem(`неизвестный codeExpect=${JSON.stringify(question.codeExpect)}`);
      return;
    }
    const prepared = prepareFragment(question.code);
    const result = await runJava(prepared.source, workDir, {
      run: item.kind === "question-output",
    });

    if (item.kind === "question-compile-error") {
      if (result.compiled) {
        pushProblem("ожидалась ошибка компиляции, а код компилируется");
        return;
      }
      if (question.codeErrorLine !== undefined) {
        const lines = result.errorLines
          .map((line) => prepared.lineMap[line - 1])
          .filter((line) => Number.isInteger(line));
        if (!lines.includes(question.codeErrorLine)) {
          pushProblem(
            `ожидалась ошибка на строке ${question.codeErrorLine}, компилятор сообщил строки: ${
              lines.length ? lines.join(", ") : "нет"
            }`
          );
        }
      }
      return;
    }

    if (!result.compiled) {
      pushProblem(`код не компилируется — ${firstLine(result.stderr)}`);
      return;
    }
    if (!result.ran) {
      pushProblem("код не запускается — нет метода main");
      return;
    }
    if (result.error) {
      pushProblem(`ошибка выполнения — ${firstLine(result.stderr)}`);
      return;
    }
    const expected = String(question.options[question.correct]);
    if (collapseOutput(result.output) !== collapseOutput(expected)) {
      pushProblem(
        `вывод не совпал\n    ожидалось: ${JSON.stringify(collapseOutput(expected))}\n    получено:  ${JSON.stringify(
          collapseOutput(result.output)
        )}`
      );
    }
    return;
  }

  if (item.kind === "exercise-output") {
    const exercise = item.exercise;
    const result = await runJava(exercise.code, workDir);
    if (!result.compiled) {
      pushProblem(`код не компилируется — ${firstLine(result.stderr)}`);
      return;
    }
    if (!result.ran) {
      pushProblem("код не запускается — нет метода main");
      return;
    }
    if (result.error) {
      pushProblem(`ошибка выполнения — ${firstLine(result.stderr)}`);
      return;
    }
    if (exactOutput(result.output) !== exactOutput(exercise.output)) {
      pushProblem(
        `вывод не совпал\n    ожидалось: ${JSON.stringify(exactOutput(exercise.output))}\n    получено:  ${JSON.stringify(
          exactOutput(result.output)
        )}`
      );
    }
  }
};

/* ---------- Публичный запуск ---------- */

export const verifyCodeContent = async ({
  theory = THEORY,
  topics = TOPICS,
  explanation = EXPLANATION_CODE_EXERCISES,
  javaAvailable = hasJava,
} = {}) => {
  const { items, skipped } = collectCodeChecks({ theory, topics, explanation });
  const stats = statsOf(items, skipped);

  if (!javaAvailable()) {
    return { skipped: true, verified: 0, problems: [], stats };
  }

  const problems = [];
  const root = mkdtempSync(join(tmpdir(), "java-quiz-code-content-"));
  const queue = [...items];
  const concurrency = Math.max(4, Math.min(10, cpus().length - 1));
  const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    while (queue.length) {
      const item = queue.shift();
      const workDir = mkdtempSync(join(root, `${item.id.replace(/[^\w.-]+/g, "-")}-`));
      try {
        await checkItem(item, workDir, problems);
      } finally {
        rmSync(workDir, { recursive: true, force: true });
      }
    }
  });
  try {
    await Promise.all(workers);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }

  problems.sort();
  return { skipped: false, verified: items.length, problems, stats };
};

export const formatSummary = ({ verified, stats }) => {
  const executed = [
    `карточки: output ${stats.cards.output}, gap ${stats.cards.gap}, bug ${stats.cards.bug}`,
    `вопросы: output ${stats.questions.output}, ошибка компиляции ${stats.questions.compileError}`,
    `сниппеты «Код»: ${stats.exercises}`,
  ].join("; ");
  const skipped = [];
  if (stats.skipped.theoryChoice) skipped.push(`choice-карточки ${stats.skipped.theoryChoice}`);
  if (stats.skipped.theoryReadOnly) skipped.push(`read-only карточки ${stats.skipped.theoryReadOnly}`);
  if (stats.skipped.questionsWithoutCode) {
    skipped.push(`вопросы без кода ${stats.skipped.questionsWithoutCode}`);
  }
  const tail = skipped.length ? ` Вне JDK (концептуальные, ревью): ${skipped.join(", ")}.` : "";
  return `verify-code-content — проверено ${verified}: ${executed}.${tail}`;
};

const isMain =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const result = await verifyCodeContent();
  if (result.skipped) {
    console.log("verify-code-content — пропуск: не найден JDK (javac/java).");
    process.exit(0);
  }
  if (result.problems.length) {
    console.error(`\nverify-code-content — проблем: ${result.problems.length}\n`);
    result.problems.forEach((problem) => console.error(`  • ${problem}`));
    console.error("\nКодовые карточки/вопросы должны совпадать с реальным выводом JDK.");
    process.exit(1);
  }
  console.log(formatSummary(result));
}

/* Единый раннер тестов (#128). Запуск: node tools/run-tests.mjs [флаги] [файлы...]
   Флаги: --headless (только tests/*-headless.test.mjs, SKIP = ошибка),
          --bail (остановиться на первом упавшем), --verbose (вывод всех тестов),
          --timeout=ms (переопределить таймаут на файл),
          --allow-skip (разрешить SKIP в headless-режиме, только вручную),
          --help.
   Каждый файл — отдельный процесс Node (в тестах есть process.exit()),
   последовательно, таймаут 60 с на файл и 300 с для headless.
   Истина — exit code ребёнка; PASS/FAIL из вывода — best-effort для сводки. */

import { spawn } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const TESTS_DIR = join(ROOT, "tests");
const DEFAULT_TIMEOUT_MS = 60_000;
const HEADLESS_TIMEOUT_MS = 300_000;
const KILL_GRACE_MS = 2_000;

const byCodePoint = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const isHeadlessName = (name) => name.endsWith("-headless.test.mjs");
const toPosix = (path) => path.replace(/\\/g, "/");

const USAGE = `Запуск: node tools/run-tests.mjs [флаги] [файлы...]

Без аргументов — все tests/*.test.mjs, кроме *-headless.test.mjs.
--headless      только tests/*-headless.test.mjs; строки SKIP считаются ошибкой
--bail          остановиться на первом упавшем файле
--verbose       печатать полный вывод каждого файла
--timeout=ms    таймаут на файл (по умолчанию 60000, для headless 300000)
--allow-skip    не считать SKIP ошибкой в headless-режиме (ручной запуск)
--help          эта справка
Файлы           явный список для отладки (путь относительно корня проекта или cwd)`;

const failUsage = (message) => {
  console.error(`run-tests: ${message}\n\n${USAGE}`);
  process.exit(2);
};

const parseTimeout = (value) => {
  if (!/^\d+$/.test(value) || Number(value) <= 0) {
    failUsage(`некорректный --timeout: ${JSON.stringify(value)}`);
  }
  return Number(value);
};

const parseArgs = (argv) => {
  const options = {
    headless: false,
    bail: false,
    verbose: false,
    allowSkip: false,
    timeoutMs: null,
    help: false,
    files: [],
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--headless") options.headless = true;
    else if (arg === "--bail") options.bail = true;
    else if (arg === "--verbose" || arg === "-v") options.verbose = true;
    else if (arg === "--allow-skip") options.allowSkip = true;
    else if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg.startsWith("--timeout=")) options.timeoutMs = parseTimeout(arg.slice("--timeout=".length));
    else if (arg === "--timeout") {
      if (index + 1 >= argv.length) failUsage("--timeout требует значение в миллисекундах");
      options.timeoutMs = parseTimeout(argv[index + 1]);
      index += 1;
    } else if (arg.startsWith("-")) failUsage(`неизвестный флаг: ${arg}`);
    else options.files.push(arg);
  }
  return options;
};

const discoverTests = () => {
  let entries;
  try {
    entries = readdirSync(TESTS_DIR, { withFileTypes: true });
  } catch (error) {
    console.error(`run-tests: не прочитал ${TESTS_DIR}: ${error.message}`);
    process.exit(1);
  }
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".test.mjs"))
    .map((entry) => entry.name)
    .sort(byCodePoint);
};

const toEntry = (name, path) => ({
  name,
  path,
  headless: isHeadlessName(name),
});

const resolveExplicit = (input) => {
  const candidates = isAbsolute(input) ? [input] : [resolve(ROOT, input), resolve(process.cwd(), input)];
  for (const candidate of candidates) {
    try {
      if (statSync(candidate).isFile()) return toEntry(toPosix(relative(ROOT, candidate)), candidate);
    } catch {
      /* пробуем следующий вариант */
    }
  }
  console.error(`run-tests: файл не найден: ${input}`);
  process.exit(1);
};

const runFile = (entry, timeoutMs, { skipIsError }) =>
  new Promise((resolve) => {
    const startedAt = Date.now();
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let spawnError = null;
    let killTimer = null;
    let exitFallback = null;
    let settled = false;
    let exitInfo = null;

    const child = spawn(process.execPath, [entry.path], {
      cwd: ROOT,
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
    });
    currentChild = child;

    const finish = (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      if (exitFallback) clearTimeout(exitFallback);
      if (currentChild === child) currentChild = null;

      const output = `${stdout}${stderr}`;
      const pass = (output.match(/^PASS\s+/gm) || []).length;
      const fail = (output.match(/^FAIL\s+/gm) || []).length;
      const skipped = /^SKIP\b/m.test(output);
      const failed =
        timedOut ||
        Boolean(spawnError) ||
        Boolean(signal) ||
        code !== 0 ||
        (skipIsError && skipped);
      resolve({
        ...entry,
        ms: Date.now() - startedAt,
        code,
        signal,
        timedOut,
        spawnError,
        skipped,
        output,
        pass,
        fail,
        ok: !failed,
      });
    };

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill("SIGINT");
      } catch {
        /* процесс уже завершился */
      }
      killTimer = setTimeout(() => {
        try {
          child.kill("SIGKILL");
        } catch {
          /* процесс уже завершился */
        }
      }, KILL_GRACE_MS);
    }, timeoutMs);

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      spawnError = error;
      finish(null, null);
    });
    /* close ждёт закрытия stdout/stderr; если внук (Chrome) держит трубу,
       не зависаем — при уходе самого процесса добираем вывод через паузу. */
    child.on("exit", (code, signal) => {
      exitInfo = { code, signal };
      exitFallback = setTimeout(() => finish(code, signal), 250);
    });
    child.on("close", (code, signal) => {
      const finalCode = exitInfo ? exitInfo.code : code;
      const finalSignal = exitInfo ? exitInfo.signal : signal;
      finish(finalCode, finalSignal);
    });
  });

let currentChild = null;
let interrupted = 0;
const handleSignal = (signal, exitCode) => {
  interrupted = exitCode;
  if (currentChild) {
    try {
      currentChild.kill(signal === "SIGINT" ? "SIGINT" : "SIGTERM");
    } catch {
      /* процесс уже завершился */
    }
    const child = currentChild;
    setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
        /* процесс уже завершился */
      }
      process.exit(exitCode);
    }, 1000).unref();
  } else {
    process.exit(exitCode);
  }
};
process.on("SIGINT", () => handleSignal("SIGINT", 130));
process.on("SIGTERM", () => handleSignal("SIGTERM", 143));

const colorEnabled = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
const paint = (code, text) => (colorEnabled ? `\x1b[${code}m${text}\x1b[0m` : text);
const green = (text) => paint(32, text);
const red = (text) => paint(31, text);
const yellow = (text) => paint(33, text);
const dim = (text) => paint(2, text);

const printOutput = (output) => {
  const trimmed = output.replace(/\s+$/, "");
  if (!trimmed) return;
  for (const line of trimmed.split("\n")) console.log(`    ${line}`);
};

const failureLabel = (result) => {
  if (result.timedOut) return "timeout";
  if (result.spawnError) return `ошибка запуска: ${result.spawnError.message}`;
  if (result.signal) return `signal ${result.signal}`;
  if (result.skipped && !result.ok) return "SKIP";
  if (result.code !== 0) return `exit ${result.code}`;
  return "ошибка";
};

const main = async () => {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(USAGE);
    return;
  }

  const discovered = discoverTests();
  let selected;
  if (options.files.length > 0) {
    selected = options.files.map(resolveExplicit);
  } else if (options.headless) {
    selected = discovered.filter(isHeadlessName).map((name) => toEntry(toPosix(join("tests", name)), join(TESTS_DIR, name)));
  } else {
    selected = discovered
      .filter((name) => !isHeadlessName(name))
      .map((name) => toEntry(toPosix(join("tests", name)), join(TESTS_DIR, name)));
  }

  if (selected.length === 0) {
    console.error(
      options.headless
        ? "run-tests: нет headless-тестов (tests/*-headless.test.mjs) — пустой прогон"
        : "run-tests: нет тестов для запуска — пустой прогон"
    );
    process.exit(1);
  }

  /* SKIP — ошибка для headless-файлов (в режиме --headless или при явном запуске
     такого файла), кроме --allow-skip для ручной отладки. */
  const skipIsError = !options.allowSkip && (options.headless || selected.some((entry) => entry.headless));

  const results = [];
  const startedAt = Date.now();

  for (const entry of selected) {
    if (interrupted) break;
    const timeoutMs =
      options.timeoutMs ?? (entry.headless ? HEADLESS_TIMEOUT_MS : DEFAULT_TIMEOUT_MS);
    const result = await runFile(entry, timeoutMs, { skipIsError });
    results.push(result);

    const seconds = `${(result.ms / 1000).toFixed(2)}s`;
    if (result.ok && !result.skipped) {
      console.log(`${green("ok    ")} ${result.name}  ${dim(seconds)}`);
      if (options.verbose) printOutput(result.output);
    } else if (result.ok && result.skipped) {
      console.log(`${yellow("ok (SKIP)")} ${result.name}  ${dim(seconds)}`);
      if (options.verbose) printOutput(result.output);
    } else if (result.timedOut) {
      console.log(`${red("FAIL (timeout)")} ${result.name}  ${dim(seconds)}`);
      printOutput(result.output);
    } else {
      console.log(`${red("FAIL  ")} ${result.name}  ${dim(seconds)}  ${dim(`(${failureLabel(result)})`)}`);
      printOutput(result.output);
    }

    if (!result.ok && options.bail) break;
    if (interrupted) break;
  }

  if (interrupted) {
    console.error(`run-tests: прервано сигналом, выполнено ${results.length} из ${selected.length} файлов`);
    process.exit(interrupted);
  }

  const pass = results.reduce((sum, result) => sum + result.pass, 0);
  const fail = results.reduce((sum, result) => sum + result.fail, 0);
  const failedResults = results.filter((result) => !result.ok);
  const totalSeconds = Math.round((Date.now() - startedAt) / 1000);
  const excluded = discovered.length - selected.length;

  let scope;
  if (options.files.length > 0) {
    scope = `${excluded} не запускались`;
  } else if (options.headless) {
    scope = `${excluded} обычных → npm test`;
  } else {
    scope = `${excluded} headless → smoke`;
  }

  console.log(
    `${results.length} из ${discovered.length} файлов (${scope}), ${pass} PASS, ${fail} FAIL, ${failedResults.length} ошибок, ${totalSeconds} с`
  );

  if (failedResults.length > 0) {
    console.log(`\nУпавшие файлы (${failedResults.length}):`);
    for (const result of failedResults) {
      console.log(`  - ${result.name} — FAIL (${failureLabel(result)})`);
    }
  }

  process.exitCode = failedResults.length > 0 ? 1 : 0;
};

main().catch((error) => {
  console.error(`run-tests: непредвиденная ошибка: ${error.stack || error.message}`);
  process.exit(1);
});

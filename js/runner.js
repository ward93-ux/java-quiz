/* Запуск Java-кода через публичный Wandbox API.
   Код уходит на wandbox.org — не пиши туда ничего личного. */

const ENDPOINT = "https://wandbox.org/api/compile.json";
const COMPILER = "openjdk-jdk-22+36";
const TIMEOUT_MS = 25000;

export class RunnerError extends Error {
  constructor(message, kind = "network") {
    super(message);
    this.kind = kind;
  }
}

export const runJava = async (code) => {
  if (!navigator.onLine) {
    throw new RunnerError("Нет сети: запустить Java в браузере нельзя. Запусти код локально.", "offline");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  let response;
  try {
    response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ compiler: COMPILER, code }),
      signal: controller.signal,
    });
  } catch (error) {
    throw new RunnerError(
      error.name === "AbortError" ? "Сервер не ответил за 25 секунд. Попробуй ещё раз." : "Не удалось связаться с сервером запуска.",
      "network"
    );
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    throw new RunnerError(`Сервер запуска ответил ошибкой ${response.status}.`, "server");
  }

  const data = await response.json();

  if (data.compiler_error) {
    return { ok: false, kind: "compile", message: data.compiler_error, output: "" };
  }
  if (data.program_error) {
    return { ok: false, kind: "runtime", message: data.program_error, output: data.program_output || "" };
  }

  return { ok: true, output: data.program_output || "" };
};

const normalize = (text) =>
  String(text)
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .trim();

export const checkOutput = (output, check) => {
  const text = normalize(output);

  if (check.type === "exact") {
    return text === normalize(check.value);
  }

  const missing = (check.value || []).filter((part) => !text.includes(part));
  const forbidden = (check.notContains || []).filter((part) => text.includes(part));

  return missing.length === 0 && forbidden.length === 0;
};

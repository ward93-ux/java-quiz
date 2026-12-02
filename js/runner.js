/* Запуск Java-кода: Judge0 (основной) и Wandbox (резерв).
   Код уходит на внешний сервер — не пиши туда ничего личного. */

const JUDGE0_ENDPOINT = "https://ce.judge0.com/submissions?base64_encoded=false&wait=true";
const JUDGE0_JAVA = 91; // Java (JDK 17.0.6)
const WANDBOX_ENDPOINT = "https://wandbox.org/api/compile.json";
const WANDBOX_COMPILER = "openjdk-jdk-22+36";
const TIMEOUT_MS = 20000;

export class RunnerError extends Error {
  constructor(message, kind = "network") {
    super(message);
    this.kind = kind;
  }
}

const postJson = async (url, payload) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!response.ok) throw new RunnerError(`Сервер запуска ответил ошибкой ${response.status}.`, "server");
    return await response.json();
  } catch (error) {
    if (error instanceof RunnerError) throw error;
    throw new RunnerError(
      error.name === "AbortError" ? "Сервер не ответил за 20 секунд. Попробуй ещё раз." : "Не удалось связаться с сервером запуска.",
      "network"
    );
  } finally {
    clearTimeout(timer);
  }
};

const runJudge0 = async (code) => {
  const data = await postJson(JUDGE0_ENDPOINT, {
    language_id: JUDGE0_JAVA,
    source_code: code,
    cpu_time_limit: 5,
  });

  const output = data.stdout || "";

  if (data.compile_output) {
    return { ok: false, kind: "compile", message: data.compile_output, output };
  }

  const statusId = data.status && data.status.id;
  if (statusId !== 3) {
    return {
      ok: false,
      kind: "runtime",
      message: data.stderr || data.message || (data.status && data.status.description) || "Ошибка выполнения",
      output,
    };
  }

  return { ok: true, output };
};

const runWandbox = async (code) => {
  const data = await postJson(WANDBOX_ENDPOINT, { compiler: WANDBOX_COMPILER, code });

  if (data.compiler_error) {
    return { ok: false, kind: "compile", message: data.compiler_error, output: "" };
  }
  if (data.program_error) {
    return { ok: false, kind: "runtime", message: data.program_error, output: data.program_output || "" };
  }

  return { ok: true, output: data.program_output || "" };
};

export const checkOutput = (output, check) => {
  const text = String(output ?? "").replace(/\r\n/g, "\n").trim();

  const forbidden = check.notContains || [];
  if (forbidden.some((part) => text.includes(part))) return false;

  if (check.type === "containsAll") {
    return (check.value || []).every((part) => text.includes(part));
  }

  const expected = String(check.value ?? "").replace(/\r\n/g, "\n").trim();
  return text === expected;
};

export const runJava = async (code) => {
  if (!navigator.onLine) {
    throw new RunnerError("Нет сети: запустить Java в браузере нельзя. Запусти код локально.", "offline");
  }

  try {
    return await runJudge0(code);
  } catch (error) {
    if (error.kind !== "network" && error.kind !== "server") throw error;
    return runWandbox(code);
  }
};

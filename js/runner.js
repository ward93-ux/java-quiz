/* Запуск Java-кода: Judge0 (основной) и Wandbox (резерв).
   Код уходит на внешний сервер — не пиши туда ничего личного. */

/* base64 обязателен: в режиме base64_encoded=false Judge0 портит кириллицу
   в исходнике — вместо «Возраст: 25» приходит «?????: 25». */
const JUDGE0_SUBMIT = "https://ce.judge0.com/submissions?base64_encoded=true";
const JUDGE0_STATUS = "https://ce.judge0.com/submissions/";
const POLL_INTERVAL_MS = globalThis.__RUNNER_POLL_INTERVAL_MS__ || 1500;
const POLL_TOTAL_MS = globalThis.__RUNNER_POLL_TOTAL_MS__ || 35000;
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

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const getJson = async (url) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new RunnerError(`Сервер запуска ответил ошибкой ${response.status}.`, "server");
    return await response.json();
  } catch (error) {
    if (error instanceof RunnerError) throw error;
    throw new RunnerError(
      error.name === "AbortError" ? "Сервер запуска не ответил. Попробуй ещё раз." : "Не удалось связаться с сервером запуска.",
      "network"
    );
  } finally {
    clearTimeout(timer);
  }
};

/* UTF-8 → base64 и обратно: работает и в браузере, и в Node. */
const toBase64 = (text) => {
  const bytes = new TextEncoder().encode(String(text ?? ""));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};

const fromBase64 = (text) => {
  if (!text) return "";
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
};

/* Judge0 отдаёт токен и ставит задачу в очередь. Ждём выполнения опросом:
   режим wait=true висит до минуты и не переживает перегрузку сервера. */
const runJudge0 = async (code) => {
  const submitted = await postJson(JUDGE0_SUBMIT, {
    language_id: JUDGE0_JAVA,
    source_code: toBase64(code),
    cpu_time_limit: 5,
  });

  const token = submitted && submitted.token;
  if (!token) throw new RunnerError("Сервер запуска не принял код. Попробуй ещё раз.", "server");

  const startedAt = Date.now();
  let data = null;
  let lastStatus = 0;

  while (Date.now() - startedAt < POLL_TOTAL_MS) {
    await sleep(POLL_INTERVAL_MS);
    data = await getJson(`${JUDGE0_STATUS}${token}?base64_encoded=true`);
    lastStatus = (data.status && data.status.id) || 0;
    if (lastStatus && lastStatus !== 1 && lastStatus !== 2) break;
  }

  if (!data || lastStatus === 1 || lastStatus === 2 || !lastStatus) {
    throw new RunnerError(
      "Сервер запуска перегружен: код не дошёл до выполнения. Попробуй ещё раз через минуту.",
      "busy"
    );
  }

  const output = fromBase64(data.stdout);

  if (data.compile_output) {
    return { ok: false, kind: "compile", message: fromBase64(data.compile_output), output };
  }

  const statusId = data.status && data.status.id;
  if (statusId !== 3) {
    return {
      ok: false,
      kind: "runtime",
      message:
        fromBase64(data.stderr) ||
        fromBase64(data.message) ||
        (data.status && data.status.description) ||
        "Ошибка выполнения",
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

    /* Резервный Wandbox не умеет UTF-8: кириллица в выводе превращается в «?»,
       и правильный ответ показался бы неверным. Такой код туда не отправляем. */
    if (/[^\x00-\x7F]/.test(code)) throw error;
    return runWandbox(code);
  }
};

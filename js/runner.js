/* Запуск Java-кода: Judge0 (основной) и Wandbox (резерв).
   Код уходит на внешний сервер — не пиши туда ничего личного. */

/* base64 обязателен: в режиме base64_encoded=false Judge0 портит кириллицу
   в исходнике — вместо «Возраст: 25» приходит «?????: 25». */
const JUDGE0_SUBMIT = "https://ce.judge0.com/submissions?base64_encoded=true";
const JUDGE0_STATUS = "https://ce.judge0.com/submissions/";
const POLL_INTERVAL_MS = globalThis.__RUNNER_POLL_INTERVAL_MS__ || 1500;
const POLL_TOTAL_MS = globalThis.__RUNNER_POLL_TOTAL_MS__ || 20000;
const JUDGE0_JAVA = 91; // Java (JDK 17.0.6)
const WANDBOX_ENDPOINT = "https://wandbox.org/api/compile.json";
const WANDBOX_COMPILER = "openjdk-jdk-22+36";
/* Без этих флагов Wandbox пишет вывод в ASCII: «Возраст: 25» → «???????: 25». */
const WANDBOX_RUNTIME = "-Dfile.encoding=UTF-8 -Dsun.stdout.encoding=UTF-8 -Dsun.stderr.encoding=UTF-8";
const PAIZA_CREATE = "https://api.paiza.io/runners/create";
const PAIZA_DETAILS = "https://api.paiza.io/runners/get_details";
const PAIZA_POLL_MS = globalThis.__RUNNER_PAIZA_POLL_MS__ || 1500;
const PAIZA_TOTAL_MS = globalThis.__RUNNER_PAIZA_TOTAL_MS__ || 15000;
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

const postForm = async (url, fields) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(fields).toString(),
      signal: controller.signal,
    });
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
  const data = await postJson(WANDBOX_ENDPOINT, {
    compiler: WANDBOX_COMPILER,
    code,
    "runtime-option-raw": WANDBOX_RUNTIME,
  });

  if (data.compiler_error) {
    return { ok: false, kind: "compile", message: data.compiler_error, output: "" };
  }
  if (data.program_error) {
    return { ok: false, kind: "runtime", message: data.program_error, output: data.program_output || "" };
  }

  return { ok: true, output: data.program_output || "" };
};

/* Paiza:create → id, затем опрос get_details. Держит UTF-8 без флагов. */
const runPaiza = async (code) => {
  const created = await postForm(PAIZA_CREATE, {
    source_code: code,
    language: "java",
    api_key: "guest",
  });
  const id = created && created.id;
  if (!id) throw new RunnerError("Сервер запуска не принял код. Попробуй ещё раз.", "server");

  const startedAt = Date.now();
  let details = null;
  let status = "";

  while (Date.now() - startedAt < PAIZA_TOTAL_MS) {
    await sleep(PAIZA_POLL_MS);
    const raw = await getJson(`${PAIZA_DETAILS}?id=${encodeURIComponent(id)}&api_key=guest`);
    details = Array.isArray(raw) ? raw[0] : raw;
    status = (details && details.status) || "";
    if (status === "completed") break;
  }

  if (!details || status !== "completed") {
    throw new RunnerError("Сервер запуска перегружен: код не дошёл до выполнения. Попробуй ещё раз через минуту.", "busy");
  }

  if (details.build_result && details.build_result !== "success") {
    return { ok: false, kind: "compile", message: details.build_stderr || "Ошибка компиляции", output: "" };
  }
  if (details.result !== "success") {
    return { ok: false, kind: "runtime", message: details.stderr || "Ошибка выполнения", output: details.stdout || "" };
  }

  return { ok: true, output: details.stdout || "" };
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

  /* Три провайдера идут одновременно: публичный Judge0 часто перегружен,
     Wandbox бывает медленным, Paiza — запасной. Ждём первый успешный ответ,
     а не перебираем их по очереди (иначе проверка занимает до минуты). */
  const providers = [runJudge0, runWandbox, runPaiza];
  const failures = [];
  const results = [];

  return new Promise((resolve, reject) => {
    let pending = providers.length;
    let settled = false;

    const finish = () => {
      if (settled) return;
      if (results.length) {
        settled = true;
        resolve(results[0]);
        return;
      }
      settled = true;
      const busy = failures.find((error) => error && error.kind === "busy");
      reject(busy || failures[0] || new RunnerError("Серверы запуска перегружены. Попробуй ещё раз через минуту.", "busy"));
    };

    providers.forEach((run) => {
      Promise.resolve()
        .then(() => run(code))
        .then((result) => {
          if (settled) return;
          if (result && result.ok) {
            settled = true;
            resolve(result);
          } else if (result) {
            results.push(result);
          }
        })
        .catch((error) => {
          failures.push(error);
        })
        .finally(() => {
          pending -= 1;
          if (pending === 0) finish();
        });
    });
  });
};

/* Раннер: три провайдера — Judge0 (base64 + опрос токена), Wandbox (UTF-8 флаги),
   Paiza (create + опрос). Тест держит порядок и транспорт. */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const source = readFileSync(join(ROOT, "js/runner.js"), "utf8");

let passed = 0;
let failed = 0;

const test = async (name, fn) => {
  try {
    await fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL  ${name}\n      ${error.message}`);
  }
};

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const b64 = (text) => Buffer.from(text, "utf8").toString("base64");

/* Быстрые опросы, иначе кейсы ждут реальные секунды. */
globalThis.__RUNNER_POLL_INTERVAL_MS__ = 5;
globalThis.__RUNNER_POLL_TOTAL_MS__ = 60;
globalThis.__RUNNER_PAIZA_POLL_MS__ = 5;
globalThis.__RUNNER_PAIZA_TOTAL_MS__ = 200;
Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true });

const CODE = 'class Main { public static void main(String[] a) { System.out.println("Возраст: " + 25); } }';

await test("R-01: Judge0 в base64-режиме и без wait", () => {
  assert(/JUDGE0_SUBMIT\s*=\s*"[^"]*base64_encoded=true/.test(source), "нет base64_encoded=true");
  assert(!/JUDGE0_SUBMIT\s*=\s*"[^"]*wait=true/.test(source), "остался wait=true");
});

await test("R-02: исходник кодируется, вывод декодируется", () => {
  assert(source.includes("const toBase64"), "нет toBase64");
  assert(source.includes("const fromBase64"), "нет fromBase64");
  assert(source.includes("source_code: toBase64(code)"), "source_code не кодируется");
  assert(source.includes("fromBase64(data.stdout)"), "stdout не декодируется");
});

await test("R-03: Judge0 отдаёт результат, кириллица целая", async () => {
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    const target = String(url);
    calls.push({ target, body: options.body ? JSON.parse(options.body) : null });
    if (target.includes("/submissions?")) return { ok: true, json: async () => ({ token: "t1" }) };
    if (target.startsWith("https://ce.judge0.com")) {
      return {
        ok: true,
        json: async () => ({ status: { id: 3, description: "Accepted" }, stdout: b64("Возраст: 25\n") }),
      };
    }
    throw new Error("other-provider-down");
  };

  const { runJava } = await import("../js/runner.js");
  const result = await runJava(CODE);

  const judge0Submit = calls.find((call) => call.target.includes("/submissions?"));
  assert(judge0Submit.body.source_code === b64(CODE), "source_code не в base64");
  assert(calls.some((call) => call.target.includes("t1")), "не запрошен статус по токену");
  assert(result.ok === true, "runJava вернул ошибку");
  assert(result.output === "Возраст: 25\n", `вывод: ${JSON.stringify(result.output)}`);
});

await test("R-04: перегрузка Judge0 → уходим в Wandbox с UTF-8 флагами", async () => {
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    const target = String(url);
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ target, body });
    if (target.includes("/submissions?")) return { ok: true, json: async () => ({ token: "t2" }) };
    if (target.startsWith("https://ce.judge0.com")) {
      return { ok: true, json: async () => ({ status: { id: 1, description: "In Queue" } }) };
    }
    if (target.includes("wandbox")) return { ok: true, json: async () => ({ program_output: "Возраст: 25\n" }) };
    throw new Error("unexpected " + target);
  };

  const { runJava } = await import("../js/runner.js");
  const result = await runJava(CODE);

  const wandbox = calls.find((call) => call.target.includes("wandbox"));
  assert(wandbox, "не было запроса в Wandbox");
  assert(/sun\.stdout\.encoding=UTF-8/.test(wandbox.body["runtime-option-raw"] || ""), "нет UTF-8 флагов");
  assert(result.ok === true, "runJava вернул ошибку");
  assert(result.output === "Возраст: 25\n", `вывод: ${JSON.stringify(result.output)}`);
});

await test("R-05: Judge0 и Wandbox лежат → Paiza отдаёт вывод", async () => {
  globalThis.fetch = async (url, options = {}) => {
    const target = String(url);
    if (target.includes("/submissions?")) return { ok: true, json: async () => ({ token: "t3" }) };
    if (target.startsWith("https://ce.judge0.com")) {
      return { ok: true, json: async () => ({ status: { id: 1, description: "In Queue" } }) };
    }
    if (target.includes("wandbox")) throw new Error("wandbox-down");
    if (target.includes("runners/create")) return { ok: true, json: async () => ({ id: "p1" }) };
    if (target.includes("get_details")) {
      return { ok: true, json: async () => [{ status: "completed", build_result: "success", result: "success", stdout: "Возраст: 25\n" }] };
    }
    throw new Error("unexpected " + target);
  };

  const { runJava } = await import("../js/runner.js");
  const result = await runJava(CODE);

  assert(result.ok === true, "runJava вернул ошибку");
  assert(result.output === "Возраст: 25\n", `вывод: ${JSON.stringify(result.output)}`);
});

await test("R-06: все три лежат → ошибка busy, а не молчание", async () => {
  globalThis.fetch = async (url) => {
    const target = String(url);
    if (target.includes("/submissions?")) return { ok: true, json: async () => ({ token: "t4" }) };
    if (target.startsWith("https://ce.judge0.com")) {
      return { ok: true, json: async () => ({ status: { id: 1, description: "In Queue" } }) };
    }
    if (target.includes("wandbox")) throw new Error("wandbox-down");
    if (target.includes("runners/create")) return { ok: true, json: async () => ({ id: "p2" }) };
    return { ok: true, json: async () => [{ status: "running" }] };
  };

  const { runJava, RunnerError } = await import("../js/runner.js");
  let error = null;
  try {
    await runJava(CODE);
  } catch (caught) {
    error = caught;
  }

  assert(error instanceof RunnerError, "нет RunnerError");
  assert(error.kind === "busy", `kind: ${error.kind}`);
  assert(/перегружен/i.test(error.message), error.message);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;

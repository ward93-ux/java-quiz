/* Раннер: Judge0 ходит в base64-режиме, без wait — токен и опрос статуса.
   Причина: в base64_encoded=false сервер портит кириллицу в исходнике,
   а wait=true висит минуту при перегрузке. Тест держит транспорт. */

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

/* Быстрый опрос: иначе каждый кейс ждёт реальные 1.5 с и 35 с. */
globalThis.__RUNNER_POLL_INTERVAL_MS__ = 5;
globalThis.__RUNNER_POLL_TOTAL_MS__ = 400;
Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true });

await test("R-01: Judge0 в base64-режиме и без wait", () => {
  assert(/JUDGE0_SUBMIT\s*=\s*"[^"]*base64_encoded=true/.test(source), "нет base64_encoded=true");
  assert(!/JUDGE0_SUBMIT\s*=\s*"[^"]*wait=true/.test(source), "остался wait=true");
  assert(!/JUDGE0_SUBMIT\s*=\s*"[^"]*base64_encoded=false/.test(source), "есть base64_encoded=false");
});

await test("R-02: исходник кодируется, вывод декодируется", () => {
  assert(source.includes("const toBase64"), "нет toBase64");
  assert(source.includes("const fromBase64"), "нет fromBase64");
  assert(source.includes("source_code: toBase64(code)"), "source_code не кодируется");
  assert(source.includes("fromBase64(data.stdout)"), "stdout не декодируется");
});

await test("R-03: runJava отправляет код, ждёт токен и возвращает кириллицу", async () => {
  const code =
    'class Main { public static void main(String[] a) { System.out.println("Возраст: " + 25); } }';
  const calls = [];

  globalThis.fetch = async (url, options = {}) => {
    const target = String(url);
    calls.push({ target, body: options.body ? JSON.parse(options.body) : null });
    if (target.includes("/submissions?")) {
      return { ok: true, json: async () => ({ token: "token-1" }) };
    }
    return {
      ok: true,
      json: async () => ({
        status: { id: 3, description: "Accepted" },
        stdout: b64("Возраст: 25\n"),
      }),
    };
  };

  const { runJava } = await import("../js/runner.js");
  const result = await runJava(code);

  assert(calls[0].body.source_code === b64(code), "source_code не в base64");
  assert(calls[1].target.includes("token-1"), "не запрошен статус по токену");
  assert(result.ok === true, "runJava вернул ошибку");
  assert(result.output === "Возраст: 25\n", `неверный вывод: ${JSON.stringify(result.output)}`);
});

await test("R-04: очередь не висит бесконечно — ошибка busy", async () => {
  globalThis.fetch = async (url) => {
    const target = String(url);
    if (target.includes("/submissions?")) {
      return { ok: true, json: async () => ({ token: "token-2" }) };
    }
    return { ok: true, json: async () => ({ status: { id: 1, description: "In Queue" } }) };
  };

  const { runJava, RunnerError } = await import("../js/runner.js");
  let error = null;
  try {
    await runJava("class Main {}");
  } catch (caught) {
    error = caught;
  }

  assert(error instanceof RunnerError, "нет RunnerError");
  assert(error.kind === "busy", `kind: ${error.kind}`);
  assert(/перегружен/i.test(error.message), error.message);
});

await test("R-05: код с кириллицей не уходит в Wandbox", async () => {
  assert(source.includes("x00-\\x7F"), "нет проверки ASCII перед Wandbox");
  assert(/if \(\/\[\^/.test(source), "нет условия ASCII");
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;

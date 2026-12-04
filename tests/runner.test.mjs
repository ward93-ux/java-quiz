/* Раннер: Judge0 ходит только в base64-режиме.
   Причина: в режиме base64_encoded=false сервер портит кириллицу в исходнике —
   вместо «Возраст: 25» возвращает «?????: 25». Тест держит транспорт. */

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

const toBase64 = (text) => Buffer.from(text, "utf8").toString("base64");

await test("R-01: эндпоинт Judge0 в base64-режиме", () => {
  assert(
    /JUDGE0_ENDPOINT\s*=\s*"[^"]*base64_encoded=true/.test(source),
    "эндпоинт без base64_encoded=true"
  );
  assert(
    !/JUDGE0_ENDPOINT\s*=\s*"[^"]*base64_encoded=false/.test(source),
    "эндпоинт с base64_encoded=false"
  );
});

await test("R-02: исходник кодируется, вывод декодируется", () => {
  assert(source.includes("const toBase64"), "нет toBase64");
  assert(source.includes("const fromBase64"), "нет fromBase64");
  assert(source.includes("source_code: toBase64(code)"), "source_code не кодируется");
  assert(source.includes("fromBase64(data.stdout)"), "stdout не декодируется");
});

await test("R-03: runJava отправляет base64 и возвращает кириллицу", async () => {
  Object.defineProperty(globalThis, "navigator", {
    value: { onLine: true },
    configurable: true,
  });

  const code =
    'class Main { public static void main(String[] a) { System.out.println("Возраст: " + 25); } }';
  let sentBody = null;
  let sentUrl = "";

  globalThis.fetch = async (url, options) => {
    sentUrl = String(url);
    sentBody = JSON.parse(options.body);
    return {
      ok: true,
      json: async () => ({
        stdout: toBase64("Возраст: 25\n"),
        status: { id: 3, description: "Accepted" },
      }),
    };
  };

  const { runJava } = await import("../js/runner.js");
  const result = await runJava(code);

  assert(sentUrl.includes("base64_encoded=true"), "URL без base64");
  assert(sentBody.source_code === toBase64(code), "source_code не в base64");
  assert(result.ok === true, "runJava вернул ошибку");
  assert(result.output === "Возраст: 25\n", `неверный вывод: ${JSON.stringify(result.output)}`);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;

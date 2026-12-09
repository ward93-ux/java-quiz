/* Раннер: Judge0 напрямую (base64 + опрос токена), Wandbox и Paiza — за нашим
   прокси. Тест держит порядок, транспорт и единственный источник адресов: все
   четыре адреса Worker живут в js/config.js (#98 R-07′). */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const source = readFileSync(join(ROOT, "js/runner.js"), "utf8");
const configSource = readFileSync(join(ROOT, "js/config.js"), "utf8");
const cloudSource = readFileSync(join(ROOT, "js/cloud.js"), "utf8");
const perfSource = readFileSync(join(ROOT, "js/perf.js"), "utf8");
const indexPath = readFileSync(join(ROOT, "index.html"), "utf8");
const version = (indexPath.match(/class="footer__version"[^>]*>([\d.]+)</) || [])[1] || "";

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

const JUDGE0 = "https://ce.judge0.com";
const { API } = await import("../js/config.js");
const PROXY = API.run;

const mockJudge0 = (code, { busy = false } = {}) => async (url, options = {}) => {
  const target = String(url);
  if (target.startsWith(JUDGE0) && target.includes("/submissions?")) {
    return { ok: true, json: async () => ({ token: "t" }) };
  }
  if (target.startsWith(JUDGE0)) {
    return busy
      ? { ok: true, json: async () => ({ status: { id: 1, description: "In Queue" } }) }
      : { ok: true, json: async () => ({ status: { id: 3 }, stdout: b64(code) }) };
  }
  throw new Error("proxy-down");
};

await test("R-03: Judge0 отдаёт результат", async () => {
  globalThis.fetch = mockJudge0("Возраст: 25\n");
  const { runJava } = await import("../js/runner.js");
  const result = await runJava(CODE);
  assert(result.ok === true, "runJava вернул ошибку");
  assert(result.output === "Возраст: 25\n", `вывод: ${JSON.stringify(result.output)}`);
});

await test("R-04: Judge0 в очереди → ответ даёт наш прокси", async () => {
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push(String(url));
    if (String(url).startsWith(JUDGE0) && String(url).includes("/submissions?")) {
      return { ok: true, json: async () => ({ token: "t" }) };
    }
    if (String(url).startsWith(JUDGE0)) {
      return { ok: true, json: async () => ({ status: { id: 1 } }) };
    }
    if (String(url) === PROXY) {
      return { ok: true, json: async () => ({ ok: true, output: "Возраст: 25\n" }) };
    }
    throw new Error("unexpected " + url);
  };

  const { runJava } = await import("../js/runner.js");
  const result = await runJava(CODE);

  assert(calls.includes(PROXY), "не было запроса к прокси");
  assert(result.ok === true, "runJava вернул ошибку");
  assert(result.output === "Возраст: 25\n", `вывод: ${JSON.stringify(result.output)}`);
});

await test("R-05: прокси вернул 503 → понятная ошибка busy", async () => {
  globalThis.fetch = async (url) => {
    if (String(url).includes("/submissions?")) return { ok: true, json: async () => ({ token: "t" }) };
    if (String(url).startsWith(JUDGE0)) return { ok: true, json: async () => ({ status: { id: 1 } }) };
    return { ok: false, status: 503, json: async () => ({ error: "busy" }) };
  };

  const { runJava, RunnerError } = await import("../js/runner.js");
  let error = null;
  try { await runJava(CODE); } catch (caught) { error = caught; }

  assert(error instanceof RunnerError, "нет RunnerError");
  assert(error.kind === "busy", `kind: ${error.kind}`);
  assert(/перегружен/i.test(error.message), error.message);
});

await test("R-06: прокси вернул ошибку компиляции — отдаём как есть", async () => {
  globalThis.fetch = async (url) => {
    if (String(url).includes("/submissions?")) return { ok: true, json: async () => ({ token: "t" }) };
    if (String(url).startsWith(JUDGE0)) return { ok: true, json: async () => ({ status: { id: 1 } }) };
    return { ok: true, json: async () => ({ ok: false, kind: "compile", message: "Main.java:3: error: ';' expected", output: "" }) };
  };

  const { runJava } = await import("../js/runner.js");
  const result = await runJava(CODE);

  assert(result.ok === false, "должна быть ошибка");
  assert(result.kind === "compile", `kind: ${result.kind}`);
  assert(/expected/.test(result.message), result.message);
});

await test("R-07′: все четыре адреса — из config.js и посимвольно верные", () => {
  const expected = {
    run: "/api/run",
    progress: "/api/progress",
    remind: "/api/remind",
    perf: "/api/perf",
  };
  Object.entries(expected).forEach(([key, path]) => {
    assert(new RegExp(`${key}: \`\\$\\{API_ORIGIN\\}${path}\``).test(configSource), `config.${key} не ${path}`);
  });
  assert(!/workers\.dev/.test(source), "в runner.js остался литерал адреса");
  assert(!/workers\.dev/.test(cloudSource), "в cloud.js остался литерал адреса");
  assert(!/workers\.dev/.test(perfSource), "в perf.js остался литерал адреса");
  [source, cloudSource, perfSource].forEach((text) => {
    assert(/from "\.\/config\.js\?v=[\d.]+"/.test(text), "нет импорта config.js с версией");
  });
});

await test("R-08: версия в импортах совпадает с footer__version", () => {
  assert(version, "в index.html нет footer__version");
  [source, cloudSource, perfSource].forEach((text) => {
    const match = text.match(/from "\.\/config\.js\?v=([\d.]+)"/);
    assert(match, "нет ?v= у config.js");
    assert(match[1] === version, `версия конфига ${match[1]} ≠ ${version}`);
  });
});

await test("R-09: postForm удалён, мёртвых глобалов Paiza нет", () => {
  assert(!source.includes("postForm"), "postForm остался");
  assert(!/__RUNNER_PAIZA_/.test(source), "в раннере остались глобалы Paiza");
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;

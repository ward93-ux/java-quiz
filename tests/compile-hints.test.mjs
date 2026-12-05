/* Перевод ошибок javac на русский: частые сообщения, имя файла, строка. */

import { humanizeCompileError, compileLine, normalizeCompileOutput } from "../js/compile-hints.js";

let passed = 0;
let failed = 0;

const test = (name, fn) => {
  try { fn(); passed += 1; console.log(`PASS  ${name}`); }
  catch (error) { failed += 1; console.log(`FAIL  ${name}\n      ${error.message}`); }
};
const assert = (condition, message) => { if (!condition) throw new Error(message); };

test("C-01: prog.java приводится к Main.java", () => {
  assert(normalizeCompileOutput("prog.java:5: error: x") === "Main.java:5: error: x", "не заменил");
});

test("C-02: номер строки из Main.java", () => {
  assert(compileLine("prog.java:7: error: ';' expected") === 7, "не нашёл строку");
  assert(compileLine("нет номера") === null, "нашёл лишнее");
});

test("C-03: обрыв файла переводится", () => {
  const r = humanizeCompileError("prog.java:5: error: reached end of file while parsing\n} гг\n ^\n1 error");
  assert(/не хватает закрывающей скобки/i.test(r.text), r.text);
  assert(r.line === 5, `line: ${r.line}`);
});

test("C-04: точка с запятой", () => {
  const r = humanizeCompileError("Main.java:3: error: ';' expected");
  assert(/точки с запятой/i.test(r.text), r.text);
});

test("C-05: cannot find symbol", () => {
  const r = humanizeCompileError("Main.java:9: error: cannot find symbol\n  symbol: variable x");
  assert(/Неизвестное имя/i.test(r.text), r.text);
});

test("C-06: несовместимые типы", () => {
  const r = humanizeCompileError("Main.java:4: error: incompatible types: int cannot be converted to String");
  assert(/Несовместимые типы/i.test(r.text), r.text);
});

test("C-07: незакрытая кавычка", () => {
  const r = humanizeCompileError('Main.java:2: error: unclosed string literal');
  assert(/кавычка/i.test(r.text), r.text);
});

test("C-08: неизвестное сообщение оставляет оригинал", () => {
  const r = humanizeCompileError("Main.java:1: error: something totally new");
  assert(/оригинал/i.test(r.text), r.text);
  assert(r.original.includes("something totally new"), "оригинал потерян");
});

test("C-09: пустое сообщение", () => {
  const r = humanizeCompileError("");
  assert(/не объяснил/i.test(r.text), r.text);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;

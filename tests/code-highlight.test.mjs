/* Чистая подсветка Java: токены не теряют и не добавляют символы. */
import { highlightJava, highlightJavaHtml } from "../js/code-highlight.js";

let passed = 0;
let failed = 0;
const test = (name, fn) => {
  try { fn(); passed += 1; console.log(`PASS  ${name}`); }
  catch (error) { failed += 1; console.log(`FAIL  ${name}\n      ${error.message}`); }
};
const equal = (actual, expected, message) =>
  { if (actual !== expected) throw new Error(`${message}: ${actual} !== ${expected}`); };
const ok = (value, message) => { if (!value) throw new Error(message); };

test("токены сохраняют исходник", () => {
  const code = 'public class Main {\n  static int x = 42; // hi\n}';
  equal(highlightJava(code).map((token) => token.text).join(""), code, "склейка");
});

test("ключевые слова, типы, строки, числа и комментарии", () => {
  const tokens = highlightJava('public static int x = 42; String s = "hi"; // note');
  equal(tokens.find((token) => token.text === "public")?.type, "keyword", "public");
  equal(tokens.find((token) => token.text === "static")?.type, "keyword", "static");
  equal(tokens.find((token) => token.text === "int")?.type, "type", "int");
  equal(tokens.find((token) => token.text === "String")?.type, "type", "String");
  equal(tokens.find((token) => token.text === "42")?.type, "number", "42");
  equal(tokens.find((token) => token.text === '"hi"')?.type, "string", "string");
  equal(tokens.find((token) => token.text === "// note")?.type, "comment", "comment");
});

test("HTML экранирует текст и оставляет классы", () => {
  const html = highlightJavaHtml('String s = "<x>";', (value) => value.replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;"));
  ok(html.includes("&lt;x&gt;"), "строка экранирована");
  ok(html.includes('class="tok tok--string"'), "класс строки");
});

console.log(`\nПодсветка: пройдено ${passed}, провалено ${failed}`);
process.exit(failed > 0 ? 1 : 0);

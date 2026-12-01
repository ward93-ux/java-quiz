/* Проверка сравнения вывода. Запуск: node tests/check.test.mjs */

import { checkOutput } from "../js/runner.js";

let passed = 0;
let failed = 0;

const test = (name, fn) => {
  try {
    fn();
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

test("exact: совпадение с лишними пробелами", () => {
  assert(checkOutput("9125\n\n", { type: "exact", value: "9125" }), "не совпало");
});

test("exact: лишний текст не проходит", () => {
  assert(!checkOutput("9125 дней", { type: "exact", value: "9125" }), "лишний текст зачтен");
});

test("exact: CRLF нормализуется", () => {
  assert(checkOutput("a\r\nb\r\n", { type: "exact", value: "a\nb" }), "CRLF не нормализован");
});

test("containsAll: все части найдены", () => {
  assert(checkOutput("a = 7\nb = 5", { type: "containsAll", value: ["a = 7", "b = 5"] }), "не найдено");
});

test("containsAll: не хватает части", () => {
  assert(!checkOutput("a = 7", { type: "containsAll", value: ["a = 7", "b = 5"] }), "пропущена нехватка");
});

test("notContains: запрещённая часть блокирует", () => {
  assert(
    !checkOutput("199.99\n199", { type: "containsAll", value: ["199"], notContains: ["199.99"] }),
    "запрещённая часть не заблокировала"
  );
});

test("пустой вывод не проходит containsAll", () => {
  assert(!checkOutput("", { type: "containsAll", value: ["A"] }), "пустой вывод зачтен");
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed > 0) {
  console.error(`\n${failed} проверок упало`);
  process.exit(1);
}

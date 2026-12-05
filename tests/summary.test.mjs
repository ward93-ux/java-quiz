/* Полоса прочтения конспекта: чистая функция и монотонность. */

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

/* Импорт без DOM: модуль не должен требовать document на верхнем уровне. */
const { readingProgress } = await import("../js/screens/summary.js");

test("верх страницы — 0%", () => {
  assert(readingProgress({ scrollTop: 0, scrollHeight: 3000, clientHeight: 844 }) === 0, "не 0");
});

test("низ страницы — 100%", () => {
  assert(readingProgress({ scrollTop: 2156, scrollHeight: 3000, clientHeight: 844 }) === 100, "не 100");
});

test("середина — округление до 46", () => {
  const value = readingProgress({ scrollTop: 1000, scrollHeight: 3000, clientHeight: 844 });
  assert(value === 46, `получено ${value}`);
});

test("нет прокрутки — 100%", () => {
  assert(readingProgress({ scrollTop: 0, scrollHeight: 800, clientHeight: 844 }) === 100, "не 100");
});

test("отрицательный и чрезмерный scrollTop зажаты", () => {
  assert(readingProgress({ scrollTop: -50, scrollHeight: 3000, clientHeight: 844 }) === 0, "не 0");
  assert(readingProgress({ scrollTop: 4000, scrollHeight: 3000, clientHeight: 844 }) === 100, "не 100");
});

test("NaN и нулевая высота — 0, без исключений", () => {
  assert(readingProgress({ scrollTop: NaN, scrollHeight: 3000, clientHeight: 844 }) === 0, "NaN");
  assert(readingProgress({ scrollTop: 0, scrollHeight: 3000, clientHeight: 0 }) === 0, "clientHeight 0");
  assert(readingProgress({}) === 0, "пустой объект");
  assert(readingProgress() === 0, "без аргумента");
});

test("монотонность: 0 / 500 / 1000 / 1500 не убывает", () => {
  const values = [0, 500, 1000, 1500].map((scrollTop) =>
    readingProgress({ scrollTop, scrollHeight: 3000, clientHeight: 844 })
  );
  for (let index = 1; index < values.length; index += 1) {
    assert(values[index] >= values[index - 1], `${values.join(" → ")}`);
  }
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

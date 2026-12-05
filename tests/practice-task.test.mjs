/* Волна 2d: редактор задачи и diff. Чистые функции без DOM.
   Покрывает AC-10, 13, 19, 20, 21, 25, 31–37 (модель) и AC-22 (наблюдатель
   viewport в unit-режиме, F20). */

import {
  layoutCode,
  applyEnter,
  applyBrace,
  insertSnippet,
  createUndoStack,
  readWrap,
  writeWrap,
  viewportHeight,
  createViewportWatcher,
  WRAP_KEY,
  LINE_HEIGHT,
  CONT_INDENT_PX,
} from "../js/task-editor.js";
import {
  diffOutput,
  summaryHtml,
  summaryText,
  shouldShowAllButton,
  showAllThreshold,
  MAX_DIFF_LINES,
} from "../js/task-diff.js";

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
const eq = (actual, expected, label) =>
  assert(
    JSON.stringify(actual) === JSON.stringify(expected),
    `${label}: получили ${JSON.stringify(actual)}, ждали ${JSON.stringify(expected)}`
  );

/* ---------- AC-10: точки переноса ---------- */

test("AC-10: пробел внутри лимита — перенос после него, продолжение с args", () => {
  const layout = layoutCode("    public static void main(String[] args) {", 38);
  eq(layout.length, 1, "логических строк");
  eq(layout[0].segments.length, 2, "сегментов");
  assert(layout[0].segments[0].text.endsWith("String[] "), `первый сегмент: «${layout[0].segments[0].text}»`);
  eq(layout[0].segments[1].text, "args) {", "второй сегмент");
  eq(layout[0].visualRows, 2, "визуальных рядов");
  eq(layout[0].segments.map((segment) => segment.cont), [false, true], "cont-флаги");
});

test("AC-10: строка без пробелов рвётся жёстко по лимиту", () => {
  const layout = layoutCode("a".repeat(100), 38);
  eq(layout[0].segments.map((segment) => segment.text.length), [38, 34, 28], "длины сегментов");
  assert(layout[0].segments.every((segment) => !segment.text.includes(" ")), "пробел появился");
});

test("AC-10: таб считается за 4 колонки и не рвётся внутри", () => {
  const layout = layoutCode("\t" + "a".repeat(20), 10);
  const widths = layout[0].segments.map((segment) =>
    [...segment.text].reduce((sum, char) => sum + (char === "\t" ? 4 : 1), 0)
  );
  assert(widths[0] <= 10, `первый сегмент шире лимита: ${widths[0]}`);
  assert(layout[0].segments[0].text.startsWith("\t"), "таб потерян");
  eq(layout[0].segments[0].text, "\taaaaaa", "таб + 6 символов");
});

test("AC-10: перенос выключен — один сегмент на строку; пустая строка", () => {
  const layout = layoutCode("a\n\nbb", 12, false);
  eq(layout.map((line) => line.segments.length), [1, 1, 1], "сегменты");
  eq(layout.map((line) => line.visualRows), [1, 1, 1], "ряды");
  eq(layout[1].segments[0].text, "", "пустая строка");
  eq(layoutCode("x", 12, true)[0].segments[0].text, "x", "wrap on");
});

test("LINE_HEIGHT и отступ продолжения — числа контракта", () => {
  eq(LINE_HEIGHT, 24, "line height");
  eq(CONT_INDENT_PX, 38, "отступ");
});

/* ---------- AC-19: автоотступ ---------- */

test("AC-19: Enter после { добавляет 4 пробела к отступу строки", () => {
  const result = applyEnter("if (a > b) {", 12);
  eq(result.text, "if (a > b) {\n    ", "текст");
  eq(result.caret, 17, "каретка");
  const nested = applyEnter("    if (a > b) {", 18);
  eq(nested.text, "    if (a > b) {\n        ", "вложенный отступ");
});

test("AC-19: Enter перед } оставляет отступ строки", () => {
  const text = "if (a > b) {\n    x;\n}";
  const result = applyEnter(text, text.indexOf("\n}"));
  eq(result.text, "if (a > b) {\n    x;\n    \n}", "текст");
});

test("AC-19: Enter в остальных случаях — ведущие пробелы строки", () => {
  eq(applyEnter("  foo", 5).text, "  foo\n  ", "с отступом");
  eq(applyEnter("abc", 1).text, "a\nbc", "без отступа");
  const withSpaces = applyEnter("if (a) {   ", 12);
  eq(withSpaces.text, "if (a) {   \n    ", "пробелы после {");
});

test("AC-19: } в пробельной строке уменьшает отступ на 4", () => {
  eq(applyBrace("    }", 5), { text: "}", caret: 1 }, "4 пробела");
  eq(applyBrace("        }", 9), { text: "    }", caret: 5 }, "8 пробелов");
  eq(applyBrace("   }", 4), { text: "   }", caret: 4 }, "3 пробела не трогаем");
  eq(applyBrace("    x }", 7), { text: "    x }", caret: 7 }, "код в строке не трогаем");
});

/* ---------- AC-20: вставка из буфера ---------- */

test("AC-20: plain text, CRLF → LF, каретка в конце вставленного", () => {
  eq(insertSnippet("ac", 1, 2, "b"), { text: "ab", caret: 2 }, "замена выделения");
  eq(insertSnippet("", 0, 0, "a\r\nb"), { text: "a\nb", caret: 3 }, "CRLF");
  eq(insertSnippet("ab", 1, 1, "XY"), { text: "aXYb", caret: 3 }, "вставка в каретку");
});

/* ---------- AC-21: undo/redo ---------- */

test("AC-21: снимки, склейка 400 мс, лимит 50, redo", () => {
  let now = 0;
  const stack = createUndoStack({ now: () => now });
  eq(stack.record({ text: "a", caret: 0 }), true, "первый снимок");
  now = 100;
  eq(stack.record({ text: "ab", caret: 1 }), false, "склейка");
  now = 500;
  eq(stack.record({ text: "abc", caret: 2 }), true, "новый снимок");
  eq(stack.sizes, { undo: 2, redo: 0 }, "размеры");
  eq(stack.undo({ text: "abcd", caret: 3 }), { text: "abc", caret: 2 }, "undo");
  eq(stack.sizes, { undo: 1, redo: 1 }, "после undo");
  eq(stack.undo({ text: "abc", caret: 2 }), { text: "a", caret: 0 }, "второй undo — до серии");
  eq(stack.redo({ text: "a", caret: 0 }), { text: "abc", caret: 2 }, "redo");

  const many = createUndoStack({ now: () => now });
  for (let index = 0; index < 60; index += 1) {
    now += 1000;
    many.record({ text: String(index), caret: 0 });
  }
  eq(many.sizes.undo, 50, "лимит 50");
});

/* ---------- AC-13: java-quiz.ui.v1 ---------- */

const fakeStorage = (initial = {}) => {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    map,
  };
};

test("AC-13: отсутствие/битый/не-boolean wrap → включён", () => {
  eq(readWrap(fakeStorage()), true, "нет ключа");
  eq(readWrap(fakeStorage({ [WRAP_KEY]: "{" })), true, "битый JSON");
  eq(readWrap(fakeStorage({ [WRAP_KEY]: '{"wrap":"no"}' })), true, "строка вместо boolean");
  eq(readWrap(fakeStorage({ [WRAP_KEY]: '{"v":1,"wrap":false}' })), false, "false");
  eq(readWrap(null), true, "нет storage");
});

test("AC-13: запись ровно {v:1,wrap:boolean}", () => {
  const storage = fakeStorage();
  eq(writeWrap(storage, false), true, "запись");
  eq(storage.map.get(WRAP_KEY), '{"v":1,"wrap":false}', "содержимое ключа");
  eq(readWrap(storage), false, "чтение обратно");
  writeWrap(storage, true);
  eq(storage.map.get(WRAP_KEY), '{"v":1,"wrap":true}', "включён");
});

/* ---------- AC-25: без visualViewport ---------- */

test("AC-25: нет visualViewport → innerHeight; pinch не применяем", () => {
  eq(viewportHeight({ innerHeight: 700 }), 700, "innerHeight");
  eq(viewportHeight({ innerHeight: 700, visualViewport: { height: 508, scale: 1 } }), 508, "vv.height");
  eq(viewportHeight({ innerHeight: 700, visualViewport: { height: 508, scale: 1.5 } }), null, "pinch");
});

/* ---------- AC-22 (F20): один обработчик viewport ---------- */

const fakeWindow = (withVv = true) => {
  const added = [];
  const removed = [];
  const win = {
    innerHeight: 844,
    addEventListener: (type, handler) => added.push([type, handler]),
    removeEventListener: (type, handler) => removed.push([type, handler]),
  };
  if (withVv) {
    win.visualViewport = {
      height: 844,
      scale: 1,
      addEventListener: (type, handler) => added.push([`vv:${type}`, handler]),
      removeEventListener: (type, handler) => removed.push([`vv:${type}`, handler]),
    };
  }
  return { win, added, removed };
};

test("AC-22: bind идемпотентен, один обработчик, rAF-дедупликация", () => {
  const { win, added, removed } = fakeWindow(true);
  const queue = [];
  let calls = 0;
  const watcher = createViewportWatcher({
    win,
    onViewport: () => {
      calls += 1;
    },
    schedule: (callback) => {
      queue.push(callback);
      return queue.length;
    },
    cancel: () => {},
  });
  watcher.bind();
  watcher.bind();
  eq(added.map(([type]) => type).sort(), ["orientationchange", "resize", "vv:resize", "vv:scroll"], "подписки");
  const handlers = new Set(added.map(([, handler]) => handler));
  eq(handlers.size, 1, "разные обработчики");
  watcher.trigger();
  watcher.trigger();
  eq(queue.length, 1, "два события — один кадр");
  queue.shift()();
  eq(calls, 1, "вызов onViewport");
  watcher.trigger();
  eq(queue.length, 1, "после кадра снова можно");
  queue.shift()();
  watcher.destroy();
  watcher.trigger();
  eq(queue.length, 0, "после destroy не планирует");
  eq(removed.length, 4, "все подписки сняты");
});

test("AC-25: без visualViewport подписан на window resize/orientationchange", () => {
  const { win, added } = fakeWindow(false);
  const watcher = createViewportWatcher({ win, onViewport: () => {}, schedule: () => 1, cancel: () => {} });
  watcher.bind();
  eq(added.map(([type]) => type).sort(), ["orientationchange", "resize"], "подписки");
});

/* ---------- AC-32: LCS и нормализация ---------- */

test("AC-32: пропуск, лишняя строка, CRLF, одиночный CR, trim", () => {
  const missing = diffOutput("1\n2\n3\n4\n5", "1\n2\n4\n5");
  eq([missing.changed, missing.missing, missing.extra], [0, 1, 0], "(1) счётчики");
  eq(missing.lines.filter((line) => line.type === "miss")[0], { type: "miss", num: 3, text: "3" }, "(1) строка");
  eq(summaryText(missing), "Не хватает 1", "(1) сводка");

  const extra = diffOutput("1\n2\n3\n4\n5", "1\n2\n4\n5\n6");
  eq([extra.changed, extra.missing, extra.extra], [0, 1, 1], "(2) счётчики");
  eq(extra.lines.filter((line) => line.type === "extra")[0].num, 5, "(2) номер лишней строки");
  eq(extra.lines.filter((line) => line.type === "extra")[0].text, "6", "(2) текст лишней");

  eq(diffOutput("a\r\nb", "a\nb").lines.filter((line) => line.type !== "ok").length, 0, "(3) CRLF");
  eq([diffOutput("a\r\nb", "a\nb").changed, diffOutput("a\r\nb", "a\nb").missing], [0, 0], "(3) нет diff");

  const cr = diffOutput("a\rb", "a\nb");
  eq([cr.changed, cr.extra], [1, 1], "(4) одиночный CR не нормализуется");
  const pair = cr.lines.find((line) => line.type === "pair");
  eq(pair.exp, "a\rb", "(4) ожидаемое");
  eq(pair.got, "a", "(4) полученное");
  eq(summaryText(cr), "Не совпало в 1 строке, лишняя 1", "(4) сводка");

  eq([diffOutput(" 12 ", "12").changed, diffOutput(" 12 ", "12").missing], [0, 0], "(5) trim");
});

/* ---------- AC-31 / AC-33 / AC-34 / AC-35 ---------- */

test("AC-31: 12 vs 7 — одна пара по ожидаемому", () => {
  const diff = diffOutput("12", "7");
  eq([diff.changed, diff.missing, diff.extra], [1, 0, 0], "счётчики");
  eq(diff.lines.length, 1, "строк");
  eq(diff.lines[0], { type: "pair", num: 1, exp: "12", got: "7" }, "пара");
  eq(shouldShowAllButton(diff), false, "кнопки нет");
  eq(diff.total, 1, "N");
});

test("AC-33: пустой вывод — (пусто), пустая строка внутри не превращается", () => {
  const empty = diffOutput("12", "");
  const pair = empty.lines[0];
  eq(pair.type, "pair", "пара");
  eq(pair.empty, true, "флаг (пусто)");
  eq(pair.got, "", "значение");
  eq(summaryText(empty), "Не совпало в 1 строке", "сводка");
  const inside = diffOutput("a\n\nc", "a\n\nd");
  eq(inside.lines.filter((line) => line.type === "pair")[0].num, 3, "пустая строка — обычная");
});

test("AC-34: сводка и склонения с <b>", () => {
  eq(summaryHtml({ changed: 1, missing: 0, extra: 0 }), "Не совпало в <b>1</b> строке", "(1,0,0)");
  eq(summaryHtml({ changed: 2, missing: 1, extra: 0 }), "Не совпало в <b>2</b> строках, не хватает <b>1</b>", "(2,1,0)");
  eq(summaryHtml({ changed: 1, missing: 0, extra: 1 }), "Не совпало в <b>1</b> строке, лишняя <b>1</b>", "(1,0,1)");
  eq(summaryHtml({ changed: 1, missing: 0, extra: 2 }), "Не совпало в <b>1</b> строке, лишних <b>2</b>", "(1,0,2)");
  eq(summaryHtml({ changed: 0, missing: 0, extra: 1 }), "Лишняя <b>1</b>", "(0,0,1)");
  eq(summaryHtml({ changed: 0, missing: 0, extra: 0 }), "", "пусто");
});

test("AC-35: N = строки ожидаемого + лишние, кнопка при N > 8", () => {
  const output = Array.from({ length: 10 }, (_, index) => String(index + 1)).join("\n");
  const diff = diffOutput("12", output);
  eq(diff.total, 10, "N");
  eq(shouldShowAllButton(diff), true, "кнопка");
  eq(showAllThreshold, 8, "порог");
  eq(shouldShowAllButton(diffOutput("a", "b")), false, "N=1");
});

/* ---------- AC-36: лимит 200 строк ---------- */

test("AC-36: 250 строк — по 200 на сторону, < 50 мс", () => {
  const expected = Array.from({ length: 250 }, (_, index) => `line ${index}`).join("\n");
  const actual = Array.from({ length: 250 }, (_, index) => `other ${index}`).join("\n");
  const started = performance.now();
  const diff = diffOutput(expected, actual);
  const elapsed = performance.now() - started;
  assert(diff.truncated, "лимит не отмечен");
  eq(diff.expectedCount, MAX_DIFF_LINES, "строк ожидаемого");
  eq(diff.changed, 200, "пар не больше 200");
  assert(elapsed < 50, `медленно: ${elapsed.toFixed(1)} мс`);
  eq(diffOutput(expected, expected).changed, 0, "равные длинные выводы");
});

/* ---------- AC-37: fallback без строк ---------- */

test("AC-37: checkOutput false при пустом diff — счётчики 0 (рендер без .ds)", () => {
  const diff = diffOutput("12", "12");
  eq([diff.changed, diff.missing, diff.extra], [0, 0, 0], "счётчики");
  eq(summaryHtml(diff), "", "сводки нет");
  const notContains = diffOutput("a\nb", "a\nb");
  eq(notContains.lines.every((line) => line.type === "ok"), true, "все строки равны");
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);

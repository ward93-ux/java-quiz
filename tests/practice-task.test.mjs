/* Волна 2d: редактор задачи и diff. Чистые функции без DOM.
   Покрывает AC-10, 13, 19, 20, 21, 25, 31–37 (модель) и AC-22 (наблюдатель
   viewport в unit-режиме, F20).

   Этап 3 #85: засчитывание повтора, assist-флаги и решение без черновика —
   AC-34…AC-46, AC-75, AC-76. DOM для AC-76 — минимальный стенд редактора. */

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
  mountTaskEditor,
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

/* Storage и экран задачи требуют localStorage/document уже на импорте.
   js/ui.js (#modal-root/#toast-root) тоже читает DOM на импорте (D2). */
const local = new Map();
globalThis.localStorage = {
  getItem: (key) => (local.has(key) ? local.get(key) : null),
  setItem: (key, value) => local.set(key, String(value)),
  removeItem: (key) => local.delete(key),
  clear: () => local.clear(),
};
const toastRoot = { innerHTML: "" };
globalThis.document = {
  dispatchEvent: () => {},
  getElementById: (id) =>
    id === "toast-root"
      ? toastRoot
      : id === "modal-root"
        ? { innerHTML: "", children: [] }
        : null,
};
globalThis.window = { setTimeout: () => 1, clearTimeout: () => {} };

const {
  practiceSuccessPlan,
  practiceRepeatFailurePlan,
  shouldShowTaskAssistNote,
  practiceAssistNoteHtml,
  showTaskToast,
} = await import("../js/screens/practice.js");
const { resetTaskAssist, taskAssistFlags } = await import("../js/practice-state.js");
const { loadPractice, markTaskSolved, markTaskRepeatFailed } = await import(
  "../js/storage.js"
);

const PRACTICE_KEY = "java-quiz.practice.v1";
const NOW = new Date(2026, 11, 5, 15, 0, 0).getTime();
/* D(0) — локальная полночь 5 декабря 2026. */
const D = (offset = 0) => new Date(2026, 11, 5 + offset, 0, 0, 0).getTime();
const writePractice = (records) =>
  local.set(PRACTICE_KEY, JSON.stringify(records || {}));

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

/* ---------- Этап 3 #85: засчитывание, провал, assist ---------- */

test("AC-34/35/36: чистый успех двигает SRS 3/7/14/30 и даёт тост", () => {
  local.clear();

  const first = practiceSuccessPlan({ record: {}, now: NOW });
  eq(first.counted, true, "первый успех counted");
  eq(first.toast, "Засчитано. Повтор через 3 дня", "тост первого успеха");
  markTaskSolved("l0-t5", { now: NOW, counted: first.counted });
  let record = loadPractice()["l0-t5"];
  eq(record.srs, { step: 1, due: D(3) }, "первый шаг +3");
  eq(record.solvedAt, NOW, "solvedAt первого успеха");

  writePractice({ "l0-t5": { solved: true, solvedAt: 1, srs: { step: 1, due: D(0) } } });
  const second = practiceSuccessPlan({ record: loadPractice()["l0-t5"], now: NOW });
  eq(second.toast, "Повтор через 7 дней", "тост второго успеха");
  markTaskSolved("l0-t5", { now: NOW, counted: second.counted });
  record = loadPractice()["l0-t5"];
  eq(record.srs, { step: 2, due: D(7) }, "шаг 2 → +7");

  writePractice({ "l0-t5": { solved: true, solvedAt: 1, srs: { step: 2, due: D(0) } } });
  const third = practiceSuccessPlan({ record: loadPractice()["l0-t5"], now: NOW });
  eq(third.toast, "Повтор через 14 дней", "тост третьего успеха");
  markTaskSolved("l0-t5", { now: NOW, counted: third.counted });
  record = loadPractice()["l0-t5"];
  eq(record.srs, { step: 3, due: D(14) }, "шаг 3 → +14");

  writePractice({ "l0-t5": { solved: true, solvedAt: 1, srs: { step: 3, due: D(0) } } });
  const fourth = practiceSuccessPlan({ record: loadPractice()["l0-t5"], now: NOW });
  eq(fourth.toast, "Повтор через 30 дней", "тост четвёртого успеха");
  markTaskSolved("l0-t5", { now: NOW, counted: fourth.counted });
  record = loadPractice()["l0-t5"];
  eq(record.srs, { step: 4, due: D(30) }, "шаг 4 → +30");
});

test("AC-37/AC-43: досрочный успех не двигает SRS, тост «Повтор по плану»", () => {
  writePractice({ "l0-t1": { solved: true, solvedAt: 111, srs: { step: 2, due: D(3) } } });
  const early = practiceSuccessPlan({ record: loadPractice()["l0-t1"], now: NOW });
  eq(early.counted, true, "досрочный успех counted");
  eq(early.toast, "Повтор по плану — 8 декабря", "тост досрочного успеха");
  markTaskSolved("l0-t1", { now: NOW, counted: early.counted });
  let record = loadPractice()["l0-t1"];
  eq(record.srs, { step: 2, due: D(3) }, "шаг и дата не изменились");
  eq(record.solvedAt, NOW, "solvedAt обновлён");

  /* AC-43: после провала due = завтра; «Скрыть и попробовать» → чистый успех. */
  writePractice({ "l0-t1": { solved: true, solvedAt: 111, srs: { step: 0, due: D(1) } } });
  const afterHide = practiceSuccessPlan({
    record: loadPractice()["l0-t1"],
    hintsShown: 0,
    solutionShown: false,
    now: NOW,
  });
  eq(afterHide.counted, true, "после скрытия — снова чистый");
  eq(afterHide.toast, "Повтор по плану — 6 декабря", "завтра: досрочно, дата из due");
  markTaskSolved("l0-t1", { now: NOW, counted: afterHide.counted });
  record = loadPractice()["l0-t1"];
  eq(record.srs, { step: 0, due: D(1) }, "досрочный успех не сдвинул завтрашний due");
});

test("AC-42/44/45: успех после решения или подсказки — counted:false, SRS заморожен", () => {
  const base = { solved: true, solvedAt: 111, code: "мой код", srs: { step: 2, due: D(0) } };
  writePractice({ "l0-t1": base });

  const shown = practiceSuccessPlan({ record: base, solutionShown: true, now: NOW });
  eq(shown.counted, false, "после решения counted:false");
  eq(shown.toast, "Повтор не засчитан", "тост после решения");
  eq(shown.statusText, "Верно", "результат после решения — обычное «Верно»");
  eq(shown.mainText, "", "пояснение уже в .task-assist-note");
  markTaskSolved("l0-t1", { now: NOW, counted: shown.counted });
  eq(loadPractice()["l0-t1"], base, "решение не изменило запись");

  const hint = practiceSuccessPlan({ record: base, hintsShown: 1, now: NOW });
  eq(hint.counted, false, "после подсказки counted:false");
  eq(hint.toast, "Повтор не засчитан", "тост после подсказки");
  eq(hint.statusText, "Повтор не засчитан", "статус в результате");
  eq(
    hint.mainText,
    "Повтор засчитывается только успешным запуском без подсказки.",
    "текст подсказки"
  );
  markTaskSolved("l0-t1", { now: NOW, counted: hint.counted });
  eq(loadPractice()["l0-t1"], base, "подсказка не изменила запись");

  writePractice({ "l0-t5": { code: "x" } });
  const bare = practiceSuccessPlan({
    record: loadPractice()["l0-t5"],
    solutionShown: true,
    now: NOW,
  });
  eq(bare.counted, false, "без srs counted:false");
  eq(bare.toast, "Задача решена", "без srs тост «Задача решена»");
  eq(
    bare.mainText,
    "Задача решена, но повтор не запланирован: была подсказка или показано решение.",
    "текст без srs"
  );
  markTaskSolved("l0-t5", { now: NOW, counted: bare.counted });
  eq(loadPractice()["l0-t5"], { code: "x", solved: true }, "solved без srs/solvedAt");
});

test("AC-47/preview: блок вне SRS, просмотр ничего не пишет", () => {
  const blockPlan = practiceSuccessPlan({
    record: { solved: true, srs: { step: 1, due: D(0) } },
    hasBlock: true,
    hintsShown: 1,
    now: NOW,
  });
  eq(blockPlan.write, true, "блок пишется");
  eq(blockPlan.counted, true, "блок засчитывается");
  eq(blockPlan.toast, "Задача решена", "тост блока");
  eq(blockPlan.mainText, "", "у блока нет пояснения про SRS");

  const previewPlan = practiceSuccessPlan({ record: {}, hasBlock: true, preview: true, now: NOW });
  eq(previewPlan.write, false, "preview не пишет");
  eq(previewPlan.toast, "Просмотр: результат не сохранён", "тост preview");
});

test("AC-38/39/40: провал повтора — шаг 0 и завтра; без srs/досрочно — без тоста", () => {
  writePractice({
    "l0-t4": { solved: true, solvedAt: 111, code: "x", srs: { step: 1, due: D(0) } },
  });

  const plan = practiceRepeatFailurePlan({ record: loadPractice()["l0-t4"], now: NOW });
  eq(plan?.toast, "Повторить завтра", "тост провала повтора");
  assert(markTaskRepeatFailed("l0-t4", NOW) === true, "провал не записан");
  const record = loadPractice()["l0-t4"];
  eq(record.srs, { step: 0, due: D(1) }, "шаг 0 и завтра");
  eq(record.solved, true, "solved остался");
  eq(record.solvedAt, 111, "solvedAt не изменился");
  eq(record.code, "x", "черновик сохранён");

  eq(
    practiceRepeatFailurePlan({ record: { solved: true, srs: { step: 2, due: D(3) } }, now: NOW }),
    null,
    "досрочный провал — плана нет"
  );
  eq(practiceRepeatFailurePlan({ record: { code: "x" }, now: NOW }), null, "без srs — плана нет");
  eq(
    practiceRepeatFailurePlan({
      record: { solved: true, srs: { step: 1, due: D(0) } },
      hasBlock: true,
      now: NOW,
    }),
    null,
    "задача блока вне SRS"
  );
  assert(markTaskRepeatFailed("l0-t2", NOW) === false, "провал без записи сработал");
});

test("AC-42/44: пояснение — только на задаче с srs и показанным решением", () => {
  const record = { solved: true, solvedAt: 1, srs: { step: 1, due: D(0) } };
  eq(shouldShowTaskAssistNote({ record, solutionShown: true }), true, "srs + решение");
  eq(shouldShowTaskAssistNote({ record, solutionShown: false }), false, "решение не показано");
  eq(
    shouldShowTaskAssistNote({ record: { code: "x" }, solutionShown: true }),
    false,
    "без srs блока нет"
  );
  eq(
    shouldShowTaskAssistNote({ record, solutionShown: true, preview: true }),
    false,
    "в preview блока нет"
  );

  const html = practiceAssistNoteHtml();
  assert(html.includes('class="task-assist-note" role="note"'), "нет .task-assist-note/role");
  assert(html.includes("Повтор не засчитан"), "нет статуса");
  assert(
    html.includes("Повтор засчитывается только успешным запуском без подсказки."),
    "нет текста"
  );
  assert(
    html.includes('data-action="hide-solution"') && html.includes("Скрыть и попробовать"),
    "нет кнопки «Скрыть и попробовать»"
  );
});

test("AC-75: assist-флаги привязаны к задаче и сбрасываются на входе", () => {
  const state = { assistTaskId: null, hintsShown: 0, solutionShown: false };

  resetTaskAssist(state, "l0-t5");
  eq(state.assistTaskId, "l0-t5", "assistTaskId");
  eq(taskAssistFlags(state, "l0-t5"), { hintsShown: 0, solutionShown: false }, "сброс");

  state.hintsShown = 2;
  state.solutionShown = true;
  eq(
    taskAssistFlags(state, "l0-t5"),
    { hintsShown: 2, solutionShown: true },
    "флаги текущей задачи"
  );
  eq(
    taskAssistFlags(state, "l0-t1"),
    { hintsShown: 0, solutionShown: false },
    "чужая задача не видит флаги"
  );

  /* Повторный вход (openTask/popstate) — те же три присваивания. */
  resetTaskAssist(state, "l0-t5");
  eq(
    taskAssistFlags(state, "l0-t5"),
    { hintsShown: 0, solutionShown: false },
    "повторный вход сбросил"
  );
});

/* ---------- D2: видимое сообщение SRS ---------- */

test("AC-34/35/38/47: результат SRS — тост в #toast-root и aria в #status", () => {
  const announced = [];
  showTaskToast("Засчитано. Повтор через 3 дня", (text) => announced.push(text));
  eq(announced, ["Засчитано. Повтор через 3 дня"], "announce");
  assert(
    toastRoot.innerHTML.includes('class="toast"') &&
      toastRoot.innerHTML.includes("Засчитано. Повтор через 3 дня"),
    `#toast-root: ${toastRoot.innerHTML}`
  );

  showTaskToast("Повторить завтра", () => {});
  assert(toastRoot.innerHTML.includes("Повторить завтра"), "нет видимого тоста провала повтора");
});

/* ---------- AC-76: DOM-стенд редактора ---------- */

const fakeClassList = () => {
  const names = new Set();
  return {
    add: (...list) => list.forEach((name) => names.add(name)),
    remove: (...list) => list.forEach((name) => names.delete(name)),
    toggle: (name, force) => {
      const on = force === undefined ? !names.has(name) : Boolean(force);
      if (on) names.add(name);
      else names.delete(name);
      return on;
    },
    contains: (name) => names.has(name),
  };
};

const fakeElement = () => {
  const listeners = new Map();
  return {
    listeners,
    style: {},
    classList: fakeClassList(),
    dataset: {},
    hidden: false,
    isConnected: true,
    scrollWidth: 0,
    clientWidth: 390,
    scrollTop: 0,
    scrollHeight: 0,
    clientHeight: 200,
    textContent: "",
    innerHTML: "",
    addEventListener(type, handler) {
      listeners.set(type, handler);
    },
    removeEventListener(type) {
      listeners.delete(type);
    },
    dispatch(type, event = {}) {
      const handler = listeners.get(type);
      if (handler) handler(event);
    },
    setAttribute() {},
    getAttribute() {
      return null;
    },
    appendChild() {},
    remove() {},
    focus() {},
    blur() {},
    querySelector() {
      return null;
    },
    querySelectorAll() {
      return [];
    },
    contains() {
      return false;
    },
    closest() {
      return null;
    },
    getBoundingClientRect() {
      return { width: 96, top: 0, left: 0 };
    },
    insertAdjacentHTML() {},
  };
};

const docListeners = new Map();
const winListeners = new Map();

const installEditorDom = () => {
  const root = fakeElement();
  const section = fakeElement();
  const view = fakeElement();
  view.querySelector = (selector) => {
    if (selector === ".code-editor") return root;
    if (selector === ".task-editor") return section;
    return null;
  };

  globalThis.document = {
    visibilityState: "visible",
    body: { appendChild() {}, classList: fakeClassList() },
    documentElement: { style: { setProperty() {}, removeProperty() {} } },
    createElement: () => fakeElement(),
    getElementById: () => null,
    querySelector: () => null,
    addEventListener(type, handler) {
      docListeners.set(type, handler);
    },
    removeEventListener(type) {
      docListeners.delete(type);
    },
    dispatchEvent() {},
  };
  globalThis.window = {
    innerWidth: 390,
    innerHeight: 844,
    scrollY: 0,
    scrollTo() {},
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
    cancelAnimationFrame() {},
    getSelection: () => null,
    getComputedStyle: () => ({
      fontFamily: "monospace",
      fontSize: "14px",
      lineHeight: "24px",
      letterSpacing: "0px",
      paddingLeft: "16px",
      paddingRight: "16px",
    }),
    addEventListener(type, handler) {
      winListeners.set(type, handler);
    },
    removeEventListener(type) {
      winListeners.delete(type);
    },
  };

  return { root, view };
};

test("AC-76: setSolution не пишет черновик ни в одной точке сохранения", () => {
  const { root, view } = installEditorDom();
  const saved = [];
  const editor = mountTaskEditor({
    view,
    task: { id: "l0-t5" },
    initialValue: "мой код",
    save: (code) => saved.push(code),
  });

  editor.setSolution("class Main {}");
  eq(editor.getValue(), "class Main {}", "решение в модели");
  eq(editor.isSolutionPreview(), true, "режим solutionPreview");
  eq(editor.flush(), false, "flush не сохранил");

  root.dispatch("focusout", { relatedTarget: null });
  globalThis.document.visibilityState = "hidden";
  docListeners.get("visibilitychange")();
  winListeners.get("pagehide")();
  eq(saved, [], "blur/visibilitychange/pagehide не сохранили");

  editor.destroy();
  eq(saved, [], "destroy не сохранил решение");
});

test("AC-76: clearSolution возвращает initialValue; первый ввод снова сохраняется", () => {
  installEditorDom();
  const { root, view } = installEditorDom();
  const saved = [];
  const editor = mountTaskEditor({
    view,
    task: { id: "l0-t5" },
    initialValue: "мой код",
    save: (code) => saved.push(code),
  });

  editor.setSolution("class Main {}");
  eq(editor.clearSolution(), "мой код", "clearSolution вернул черновик");
  eq(editor.getValue(), "мой код", "в редакторе черновик");
  eq(editor.isSolutionPreview(), false, "режим снят");

  /* Первый ввод после показа решения — обычный черновик, он сохраняется. */
  root.textContent = "class Main { }";
  root.dispatch("input");
  editor.flush();
  eq(saved, ["class Main { }"], "ввод после setSolution сохраняется");

  editor.destroy();
  eq(saved, ["class Main { }"], "повторного сохранения нет");
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);

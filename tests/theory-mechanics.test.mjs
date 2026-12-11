/* Контракт четырёх механик (#126): validate/model/parseAnswer/check/result/
   render, шесть состояний, лестница подсказок и детерминированное сужение. */

import { MECHANICS, MECHANIC_TYPES, isUsableCheck, hasEmoji } from "../js/theory-mechanics.js";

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

const explain = "Объяснение длиннее двадцати символов.";
const hints = ["Первая подсказка автора.", "Вторая подсказка автора."];

const CHOICE = {
  type: "choice",
  prompt: "Что означает WORA?",
  options: ["Один байт-код и JVM", "Перекомпиляция под ОС", "Работа без JVM", "Компиляция в машинный код"],
  answer: 0,
  explain,
  hints,
  narrow: 2,
};

const GAP = {
  type: "gap",
  prompt: "Какое слово пропущено?",
  code: "class A {\n    public static {{}} main(String[] args) { }\n}",
  options: ["void", "int", "String"],
  answer: 0,
  explain,
  hints,
  narrow: 1,
};

const BUG = {
  type: "bug",
  prompt: "Где ошибка?",
  code: 'class A {\n    void f() {\n        int x = "1";\n    }\n}',
  answer: 3,
  explain,
  hints,
  narrow: [2, 3, 4],
};

const OUTPUT = {
  type: "output",
  prompt: "Что выведет код?",
  code: 'class A {\n    public static void main(String[] args) {\n        System.out.println("5" + 3);\n    }\n}',
  options: ["53", "8", "Ошибка компиляции"],
  answer: 0,
  explain,
  hints,
  narrow: 1,
};

const clone = (value) => JSON.parse(JSON.stringify(value));
const modelOf = (check, state = {}) =>
  MECHANICS[check.type].model(check, {
    answer: null,
    checked: false,
    ok: false,
    attempt: 0,
    narrowed: false,
    revealed: false,
    ...state,
  });

test("все четыре механики реализуют шесть методов", () => {
  assert(MECHANIC_TYPES.join(",") === "choice,gap,bug,output", MECHANIC_TYPES.join(","));
  MECHANIC_TYPES.forEach((type) => {
    const mechanic = MECHANICS[type];
    assert(mechanic && mechanic.type === type, `${type}: нет объекта`);
    ["validate", "model", "parseAnswer", "check", "result", "render"].forEach((method) =>
      assert(typeof mechanic[method] === "function", `${type}: нет ${method}`)
    );
  });
});

test("validate: валидные проверки дают пустой список", () => {
  [CHOICE, GAP, BUG, OUTPUT].forEach((check) => {
    assert(MECHANICS[check.type].validate(check).length === 0, check.type);
    assert(isUsableCheck(check), `${check.type}: isUsableCheck`);
  });
});

test("validate: ловит prompt/explain/hints/options/answer", () => {
  const broken = [
    ["choice", { ...CHOICE, prompt: "" }, "prompt"],
    ["choice", { ...CHOICE, explain: "коротко" }, "explain"],
    ["choice", { ...CHOICE, hints: ["одна"] }, "hints"],
    ["choice", { ...CHOICE, hints: ["коротко", "вторая подсказка автора."] }, "hints[0]"],
    ["choice", { ...CHOICE, options: ["A", "A"] }, "дубль"],
    ["choice", { ...CHOICE, answer: 9 }, "answer"],
    ["choice", { ...CHOICE, narrow: 0 }, "narrow"],
    ["gap", { ...GAP, code: "int x = {{}} + {{}};" }, "gap"],
    ["gap", { ...GAP, code: "" }, "code"],
    ["bug", { ...BUG, answer: 0 }, "answer"],
    ["bug", { ...BUG, code: "class A { }" }, "многострочный"],
    ["bug", { ...BUG, narrow: [3] }, "narrow"],
    ["bug", { ...BUG, narrow: [1, 2] }, "narrow"],
    ["output", { ...OUTPUT, code: "" }, "code"],
    ["output", { ...OUTPUT, options: ["1"] }, "options"],
  ];
  broken.forEach(([type, check, needle]) => {
    const errors = MECHANICS[type].validate(check);
    assert(errors.length > 0, `${type}: ошибка не поймана (${needle})`);
    assert(errors.some((error) => error.includes(needle)), `${type}: нет «${needle}» в ${errors.join("; ")}`);
  });
  assert(!MECHANICS.bogus, "неизвестный тип не должен давать механику");
  assert(
    MECHANICS.choice.validate({ ...CHOICE, type: "bogus" }).some((error) => error.includes("type")),
    "validate не ловит неизвестный type"
  );
});

test("validate: пять подсказок/эмодзи ловятся", () => {
  const emoji = { ...CHOICE, prompt: "Что 🚀?" };
  assert(MECHANICS.choice.validate(emoji).some((error) => error.includes("эмодзи")), "эмодзи");
  assert(hasEmoji("🚀") && !hasEmoji("✓") && !hasEmoji("✕"), "hasEmoji");
});

test("choice: шесть состояний и блокировка после верного/показа", () => {
  const idle = modelOf(CHOICE);
  assert(idle.options.every((option) => option.state === "idle"), "idle");

  const selected = modelOf(CHOICE, { answer: 1 });
  assert(selected.options[1].state === "selected", "selected");
  assert(selected.options[0].state === "idle", "selected: верный не подсвечен");

  const correct = modelOf(CHOICE, { answer: 0, checked: true, ok: true });
  assert(correct.options[0].state === "checked-correct", "checked-correct");
  assert(correct.options[1].state === "idle", "correct: чужие idle");
  assert(correct.locked === true, "correct: не заблокирован");

  const wrong = modelOf(CHOICE, { answer: 1, checked: true, ok: false, attempt: 1 });
  assert(wrong.options[1].state === "checked-wrong", "checked-wrong");
  assert(wrong.locked === false, "wrong: рано блокировать");

  const narrowed = modelOf(CHOICE, {
    answer: 1,
    checked: true,
    ok: false,
    attempt: 2,
    narrowed: true,
  });
  assert(narrowed.options[1].state === "checked-wrong", "narrowed: выбранный виден");
  assert(narrowed.options[2].state === "idle", "narrowed: narrow-дистрактор остаётся");
  assert(narrowed.options[3].state === "narrowed-out", "narrowed: скрытый погашен");
  assert(narrowed.options[0].state === "idle", "narrowed: верный не погашен");

  const revealed = modelOf(CHOICE, { answer: 1, checked: true, ok: false, attempt: 3, revealed: true });
  assert(revealed.options[0].state === "revealed", "revealed: верный");
  assert(revealed.options[1].state === "narrowed-out", "revealed: неверный погашен");
  assert(revealed.options[2].state === "narrowed-out", "revealed: все неверные погашены");
  assert(revealed.locked === true, "revealed: не заблокирован");
});

test("gap: before/after, filled, mono и вставка", () => {
  const model = modelOf(GAP, { answer: 1 });
  assert(model.kind === "gap", model.kind);
  assert(model.mono === true, "mono");
  assert(model.gap.before.includes("public static"), model.gap.before);
  assert(model.gap.after.includes("main"), model.gap.after);
  assert(model.gap.filled === "int", model.gap.filled);
  assert(model.options[1].state === "selected", "selected");
  assert(MECHANICS.gap.check(GAP, 0).ok === true, "верный индекс");
  assert(MECHANICS.gap.check(GAP, 2).ok === false, "неверный индекс");
});

test("bug: строки 1-based, состояния строк и narrow", () => {
  const model = modelOf(BUG, { answer: 2, checked: true, ok: false, attempt: 2, narrowed: true });
  assert(model.lines.length === 5, `строк ${model.lines.length}`);
  assert(model.lines[0].n === 1, "первая строка 1-based");
  assert(model.lines[1].state === "checked-wrong", "выбранная строка");
  assert(model.lines[0].state === "narrowed-out", "строка вне кандидатов");
  assert(model.lines[3].state === "idle", "кандидат");
  assert(MECHANICS.bug.check(BUG, 3).ok === true, "верная строка");
  assert(MECHANICS.bug.check(BUG, 2).ok === false, "неверная строка");
});

test("bug: детерминированное сужение без narrow", () => {
  const check = clone(BUG);
  delete check.narrow;
  const model = modelOf(check, { answer: 2, checked: true, ok: false, attempt: 2, narrowed: true });
  const states = model.lines.map((line) => line.state);
  assert(states[1] === "checked-wrong", "выбранная строка");
  // Верная 3-я и соседние 2-я/4-я остаются; 1-я и 5-я погашены.
  assert(states[0] === "narrowed-out" && states[4] === "narrowed-out", states.join(","));
});

test("output: код, варианты, mono", () => {
  const model = modelOf(OUTPUT);
  assert(model.kind === "output", model.kind);
  assert(model.code.includes("System.out.println"), model.code);
  assert(model.mono === true, "mono");
  assert(model.options.length === 3, "options");
  assert(MECHANICS.output.check(OUTPUT, 0).ok === true, "0");
  assert(MECHANICS.output.check(OUTPUT, 1).ok === false, "1");
});

test("parseAnswer: индексы, bug с 1, мусор → null", () => {
  assert(MECHANICS.choice.parseAnswer("0") === 0, "choice 0");
  assert(MECHANICS.choice.parseAnswer("2") === 2, "choice 2");
  assert(MECHANICS.choice.parseAnswer("-1") === null, "choice -1");
  assert(MECHANICS.choice.parseAnswer("1.5") === null, "choice 1.5");
  assert(MECHANICS.gap.parseAnswer("") === null, "gap пусто");
  assert(MECHANICS.output.parseAnswer("x") === null, "output x");
  assert(MECHANICS.bug.parseAnswer("1") === 1, "bug 1");
  assert(MECHANICS.bug.parseAnswer("0") === null, "bug 0");
  assert(MECHANICS.bug.parseAnswer("3") === 3, "bug 3");
});

test("result: верно, подсказки 1/2, разбор, checked", () => {
  assert(MECHANICS.choice.result(CHOICE, { ok: true, attempt: 0, checked: false }) === null, "без checked");
  const ok = MECHANICS.choice.result(CHOICE, { ok: true, attempt: 0, checked: true });
  assert(ok.tone === "ok" && ok.title === "Верно" && ok.checked === true, "ok");
  assert(ok.correctText === CHOICE.options[0], "ok: correctText");
  assert(ok.hint === null && ok.revealed === false && ok.narrowed === false, "ok: поля");

  const wrong1 = MECHANICS.choice.result(CHOICE, { ok: false, attempt: 1, checked: true });
  assert(wrong1.tone === "bad" && wrong1.title === "Пока нет", "wrong1");
  assert(wrong1.hint === hints[0], "wrong1: hint");
  assert(wrong1.narrowed === false && wrong1.revealed === false, "wrong1: поля");

  const wrong2 = MECHANICS.choice.result(CHOICE, { ok: false, attempt: 2, checked: true });
  assert(wrong2.hint === hints[1], "wrong2: hint");
  assert(wrong2.narrowed === true && wrong2.revealed === false, "wrong2: narrowed");

  const wrong3 = MECHANICS.choice.result(CHOICE, { ok: false, attempt: 3, checked: true });
  assert(wrong3.tone === "reveal" && wrong3.title === "Разбор", "wrong3");
  assert(wrong3.revealed === true && wrong3.hint === null, "wrong3: reveal");
  assert(wrong3.correctText === CHOICE.options[0], "result: correctText");
});

test("render: HTML тела, data-pick, aria и экранирование", () => {
  const choiceHtml = MECHANICS.choice.render(modelOf(CHOICE, { answer: 0 }));
  assert(choiceHtml.includes("theory-options"), "options");
  assert(choiceHtml.includes('data-action="theory-pick"'), "data-action");
  assert(choiceHtml.includes('data-pick="0"'), "data-pick");
  assert(choiceHtml.includes('aria-pressed="true"'), "aria-pressed");
  assert(choiceHtml.includes("Вариант A:"), "aria-label");

  const gapHtml = MECHANICS.gap.render(modelOf(GAP));
  assert(gapHtml.includes("theory-code theory-code--gap"), "gap code");
  assert(gapHtml.includes("theory-gap"), "gap placeholder");
  assert(gapHtml.includes("&#39;") || !gapHtml.includes("'"), "gap escape");

  const bugHtml = MECHANICS.bug.render(modelOf(BUG));
  assert(bugHtml.includes("theory-line"), "bug lines");
  assert(bugHtml.includes('aria-label="Строка 1:'), "bug aria");

  const outputHtml = MECHANICS.output.render(modelOf(OUTPUT));
  assert(outputHtml.includes("<pre class=\"theory-code\">"), "output code");

  const escaped = MECHANICS.choice.render(
    modelOf({ ...CHOICE, options: ["<script>", "B", "C"] })
  );
  assert(escaped.includes("&lt;script&gt;"), "escapeHtml");
  assert(!escaped.includes("<script>"), "script не экранирован");
});

test("choice: детерминированное сужение оставляет верный + последний дистрактор", () => {
  const check = clone(CHOICE);
  delete check.narrow;
  const model = modelOf(check, { answer: 1, checked: true, ok: false, attempt: 2, narrowed: true });
  const visible = model.options.filter((option) => option.state !== "narrowed-out").map((option) => option.index);
  assert(visible.includes(0), "верный скрыт");
  assert(visible.includes(3), `последний дистрактор скрыт: ${visible}`);
  assert(visible.includes(1), "выбранный скрыт");
});

console.log(`\nМеханики теории: пройдено ${passed}, провалено ${failed}`);
process.exit(failed > 0 ? 1 : 0);

/* Квиз (#120), шаг 2: чистая логика — шаффл, выбор вопроса, время МСК,
   тексты, клавиатуры, callback. Без сети и D1.

   Запуск: node tests/quiz-logic.test.mjs
*/

import { QUIZ_FEED } from "../worker/src/quiz-feed.js";
import {
  closedKeypad,
  escapeHtml,
  makeRng,
  mskDay,
  nextQuizStart,
  optionLabel,
  parseQuizCallback,
  pickQuestion,
  quizKeypad,
  renderAnswerText,
  renderQuestionText,
  renderReviewText,
  shuffleQuestion,
  assertTextFits,
} from "../worker/src/quiz.js";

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

test("L-01: шаффл сохраняет набор вариантов и верный ответ", () => {
  QUIZ_FEED.forEach((question) => {
    const post = shuffleQuestion(question, makeRng(42));
    assert(post.options.length === 4, `${question.id}: вариантов ${post.options.length}`);
    const set = new Set(post.options);
    question.options.forEach((option) => assert(set.has(option), `${question.id}: потерян вариант`));
    assert(
      post.options[post.correctIndex] === question.options[question.correct],
      `${question.id}: верный вариант съехал`
    );
  });
});

test("L-02: шаффл ломает баг «A всегда верна»", () => {
  const rng = makeRng(2026);
  let first = 0;
  for (let i = 0; i < 2000; i += 1) {
    const question = QUIZ_FEED[i % QUIZ_FEED.length];
    const post = shuffleQuestion(question, rng);
    if (post.correctIndex === 0) first += 1;
  }
  const share = first / 2000;
  assert(share > 0.15 && share < 0.4, `доля «A» = ${(share * 100).toFixed(1)}%`);
});

test("L-03: pickQuestion исключает недавние и сообщает об исчерпании пула", () => {
  const rng = makeRng(7);
  const recentIds = QUIZ_FEED.slice(0, QUIZ_FEED.length - 3).map((q) => q.id);
  for (let i = 0; i < 50; i += 1) {
    const { question, recycled } = pickQuestion({ recentIds, rng });
    assert(!recentIds.includes(question.id), `выбран недавний ${question.id}`);
    assert(recycled === false, "recycled должен быть false");
  }
  const all = pickQuestion({ recentIds: QUIZ_FEED.map((q) => q.id), rng });
  assert(all.recycled === true, "recycled должен быть true");
});

test("L-04: nextQuizStart — 10:00 МСК, не в прошлом", () => {
  const before = new Date("2026-12-10T05:00:00Z"); // 08:00 МСК
  const start1 = nextQuizStart(before);
  assert(start1.toISOString() === "2026-12-10T07:00:00.000Z", `получили ${start1.toISOString()}`);

  const after = new Date("2026-12-10T08:00:00Z"); // 11:00 МСК
  const start2 = nextQuizStart(after);
  assert(start2.toISOString() === "2026-12-11T07:00:00.000Z", `получили ${start2.toISOString()}`);

  const boundary = new Date("2026-12-10T22:30:00Z"); // 01:30 МСК следующего дня
  const start3 = nextQuizStart(boundary);
  assert(start3.toISOString() === "2026-12-11T07:00:00.000Z", `получили ${start3.toISOString()}`);
});

test("L-05: mskDay переключает день по МСК, а не UTC", () => {
  assert(mskDay(new Date("2026-12-10T20:59:00Z")) === "2026-12-10", "до полуночи МСК");
  assert(mskDay(new Date("2026-12-10T21:01:00Z")) === "2026-12-11", "после полуночи МСК");
});

test("L-06: подписи кнопок с буквами и обрезкой", () => {
  assert(optionLabel(0, "2.5") === "A) 2.5", optionLabel(0, "2.5"));
  assert(optionLabel(3, "x") === "D) x", optionLabel(3, "x"));
  const long = "Слишком длинный вариант ".repeat(5);
  const label = optionLabel(1, long);
  assert(label.length <= 60 && label.endsWith("…"), `длина ${label.length}`);
});

test("L-07: callback_data влезает в 64 байта и парсится", () => {
  const post = shuffleQuestion(QUIZ_FEED[0], makeRng(1));
  post.id = 123456;
  const keypad = quizKeypad(post);
  assert(keypad.inline_keyboard.length === 2, "должно быть два ряда");
  keypad.inline_keyboard.flat().forEach((button, index) => {
    assert(Buffer.byteLength(button.callback_data, "utf8") <= 64, `длинный callback ${button.callback_data}`);
    assert(button.text === String.fromCharCode(65 + index), `на кнопке не буква: ${button.text}`);
    const parsed = parseQuizCallback(button.callback_data);
    assert(parsed && parsed.kind === "answer", `не парсится ${button.callback_data}`);
  });
  assert(parseQuizCallback("qzr:me").kind === "review", "review не парсится");
  assert(parseQuizCallback("чужое") === null, "мусор должен отклоняться");
});

test("L-08: тексты экранируют HTML и влезают в лимит", () => {
  const base = shuffleQuestion(QUIZ_FEED[0], makeRng(3));
  const post = { ...base, id: 1, q: "Что выведет <script>alert(1)</script>?", code: "if (a < b && c > d) {&#x27;}" };
  const text = assertTextFits(renderQuestionText(post));
  assert(text.includes("&lt;script&gt;"), "вопрос не экранирован");
  assert(text.includes("A) "), "варианты не попали в текст");
  assert(text.includes("a &lt; b &amp;&amp; c &gt; d"), "код не экранирован");
  assert(!text.includes("<script"), "опасный тег прошёл");
  assert(escapeHtml("a & b < c") === "a &amp; b &lt; c", "escapeHtml");
});

test("L-09: счётчики и разбор", () => {
  assert(renderAnswerText({ ...QUIZ_FEED[0], lecture: 1, q: "q", options: ["a", "b", "c", "d"], correctIndex: 0 }, 0, 0).includes("Пока никто не ответил"), "пустой счётчик");
  const text = renderAnswerText({ lecture: 1, q: "q", options: ["a", "b", "c", "d"], correctIndex: 0 }, 7, 5);
  assert(text.includes("7 ответили · 5 верно"), "счётчик");
  const review = renderReviewText({ options: ["a", "b", "c", "d"], correctIndex: 1, explain: "потому что" }, { correct: true, streak: 4, total: 12 });
  assert(review.includes("✅ Верно: B) b"), review);
  assert(review.includes("потому что"), "объяснение потеряно");
});

test("L-10: клавиатура закрытого поста — разбор и приложение", () => {
  const keypad = closedKeypad("https://javatime.ru/");
  const flat = keypad.inline_keyboard.flat();
  assert(flat.length === 2, `кнопок ${flat.length}`);
  assert(flat[0].callback_data === "qzr:me", "нет кнопки разбора");
  assert(flat[1].url === "https://javatime.ru/", "нет ссылки в приложение");
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;

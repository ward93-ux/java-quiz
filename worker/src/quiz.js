/* Квиз в Telegram (#120): чистая логика без сети и БД.
   Здесь — выбор вопроса, шаффл вариантов, тексты и клавиатуры.
   Побочные эффекты (D1, Bot API) живут в index.js и подключаются на шаге 3. */

import { QUIZ_FEED } from "./quiz-feed.js";

export const QUIZ_TZ_OFFSET_MIN = 180; // МСК = UTC+3, без перехода на летнее время
export const QUIZ_HOUR_MSK = 10;
export const QUIZ_COMMAND_COOLDOWN_MS = 60 * 60 * 1000;
export const QUIZ_CLOSE_AFTER_MS = 24 * 60 * 60 * 1000;
export const QUIZ_MAX_TEXT = 4096;
export const QUIZ_BUTTON_LABEL_MAX = 60;

const base64 = (text) =>
  Buffer.from(text, "utf8").toString("base64").replace(/=+$/, "");

export const escapeHtml = (text) =>
  String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

/* Дата по МСК в формате YYYY-MM-DD: по ней считается «один вопрос в день». */
export const mskDay = (now) =>
  new Date(now.getTime() + QUIZ_TZ_OFFSET_MIN * 60 * 1000).toISOString().slice(0, 10);

/* Ближайшие 10:00 МСК строго в будущем (или сегодня, если ещё не наступили). */
export const nextQuizStart = (now) => {
  const msk = new Date(now.getTime() + QUIZ_TZ_OFFSET_MIN * 60 * 1000);
  const start = new Date(msk);
  start.setUTCHours(QUIZ_HOUR_MSK, 0, 0, 0);
  if (start <= msk) start.setUTCDate(start.getUTCDate() + 1);
  return new Date(start.getTime() - QUIZ_TZ_OFFSET_MIN * 60 * 1000);
};

/* Детерминированный ГПСЧ (mulberry32): тестам нужен воспроизводимый шаффл. */
export const makeRng = (seed) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/* Шаффл один раз при создании поста: порядок и верный индекс попадают в снимок.
   Без шаффла «A» верна в 172 из 178 вопросов — см. tests/quiz-feed.test.mjs (Q-05). */
export const shuffleQuestion = (question, rng = Math.random) => {
  const order = question.options.map((_, index) => index);
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const options = order.map((index) => question.options[index]);
  const correctIndex = order.indexOf(question.correct);
  return {
    id: question.id,
    lecture: question.lecture,
    topic: question.topic,
    q: question.q,
    ...(question.code ? { code: question.code } : {}),
    options,
    correctIndex,
    explain: question.explain,
    ...(question.wrong ? { wrong: question.wrong } : {}),
  };
};

/* Выбор вопроса: случайный из тех, что не задавались `recentIds` (обычно 30 дней).
   Если пул исчерпан — берём из всех и сообщаем об этом флагом recycled. */
export const pickQuestion = ({ feed = QUIZ_FEED, recentIds = [], rng = Math.random } = {}) => {
  const recent = new Set(recentIds);
  const fresh = feed.filter((question) => !recent.has(question.id));
  const pool = fresh.length ? fresh : feed;
  const index = Math.floor(rng() * pool.length);
  return { question: pool[index], recycled: fresh.length === 0 };
};

/* Параметры кнопки: буква + текст, обрезанный до лимита подписи. */
export const optionLabel = (index, text) => {
  const prefix = `${String.fromCharCode(65 + index)}) `;
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  const room = QUIZ_BUTTON_LABEL_MAX - prefix.length;
  const trimmed = clean.length > room ? `${clean.slice(0, room - 1)}…` : clean;
  return `${prefix}${trimmed}`;
};

/* Полные варианты живут в тексте сообщения: подписи кнопок Telegram обрезает,
   и «Данные, которые…» выбрать невозможно. Кнопки — только буквы. */
export const quizKeypad = (post) => ({
  inline_keyboard: [
    [0, 1].map((index) => ({
      text: String.fromCharCode(65 + index),
      callback_data: `qz:${post.callbackTag ?? post.id}:${index}`,
    })),
    [2, 3].map((index) => ({
      text: String.fromCharCode(65 + index),
      callback_data: `qz:${post.callbackTag ?? post.id}:${index}`,
    })),
  ],
});

export const closedKeypad = (appUrl) => ({
  inline_keyboard: [
    [{ text: "Мой разбор", callback_data: "qzr:me" }],
    [{ text: "Открыть тренажёр", url: appUrl }],
  ],
});

export const parseQuizCallback = (data) => {
  const text = String(data || "");
  const answer = /^qz:(\d+):([0-3])$/.exec(text);
  if (answer) return { kind: "answer", postId: Number(answer[1]), optionIndex: Number(answer[2]) };
  if (text === "qzr:me") return { kind: "review" };
  return null;
};

/* Текст поста в группе: заголовок, вопрос, код. Подпись под кнопками — счётчики. */
export const renderQuestionText = (post) => {
  const lines = [`<b>ВОПРОС ДНЯ</b> · лекция ${post.lecture}`];
  if (post.topic) lines.push(`<i>${escapeHtml(post.topic)}</i>`);
  lines.push("");
  lines.push(`<b>${escapeHtml(post.q)}</b>`);
  if (post.code) lines.push("", `<pre>${escapeHtml(post.code)}</pre>`);
  lines.push("");
  post.options.forEach((text, index) => {
    lines.push(`${String.fromCharCode(65 + index)}) ${escapeHtml(text)}`);
  });
  return lines.join("\n");
};

export const renderStatsLine = ({ answered = 0, correct = 0 } = {}) => {
  if (!answered) return "Пока никто не ответил";
  return `${answered} ответили · ${correct} верно`;
};

export const renderAnswerText = (post, answered, correct) =>
  `${renderQuestionText(post)}\n\n${renderStatsLine({ answered, correct })}`;

export const renderReviewText = (post, { correct: wasCorrect, streak = 0, total = 0 } = {}) => {
  const letter = String.fromCharCode(65 + post.correctIndex);
  const verdict = wasCorrect ? "✅ Верно" : "❌ Неверно";
  const lines = [
    `<b>${verdict}: ${letter}) ${escapeHtml(post.options[post.correctIndex])}</b>`,
    "",
    escapeHtml(post.explain),
  ];
  if (total) {
    lines.push("", `<i>Серия: ${streak} · верно ${total} всего</i>`);
  }
  return lines.join("\n");
};

/* Telegram режет сообщения длиннее 4096 символов — отдаём ошибку, а не молчим. */
export const assertTextFits = (text, limit = QUIZ_MAX_TEXT) => {
  if (text.length > limit) {
    throw new Error(`quiz: текст ${text.length} символов > ${limit}`);
  }
  return text;
};

export { base64 };

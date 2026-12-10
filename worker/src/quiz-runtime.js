/* Квиз в Telegram (#120), шаги 3–5: команда /quiz, ответы кнопками,
   личный разбор (ephemeral), дневной cron 10:00 МСК, закрытие постов.

   Всё аккуратно обёрнуто: сбой квиза не должен ломать напоминания и webhook. */

import {
  QUIZ_COMMAND_COOLDOWN_MS,
  QUIZ_CLOSE_AFTER_MS,
  closedKeypad,
  makeRng,
  mskDay,
  parseQuizCallback,
  pickQuestion,
  quizKeypad,
  renderAnswerText,
  renderQuestionText,
  renderReviewText,
  shuffleQuestion,
} from "./quiz.js";

const RENDER_THROTTLE_MS = 6000;
const RECENT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const nowIso = () => new Date().toISOString();

const metaGet = async (env, key) => {
  try {
    const row = await env.DB.prepare("SELECT value FROM meta WHERE key = ?").bind(key).first();
    return row ? row.value : null;
  } catch (error) {
    return null;
  }
};

const metaSet = async (env, key, value) => {
  try {
    await env.DB.prepare(
      "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
    )
      .bind(key, String(value))
      .run();
  } catch (error) {
    /* флаги квиза не критичны */
  }
};

export const quizChatId = async (env) => {
  if (env.QUIZ_CHAT_ID) return Number(env.QUIZ_CHAT_ID);
  const stored = await metaGet(env, "quiz.chat_id");
  return stored ? Number(stored) : 0;
};

const quizEnabled = async (env) => (await metaGet(env, "quiz.enabled")) !== "0";

/* Настройки теста без релиза: quiz.cooldown_ms = 0 снимает часовой лимит,
   quiz.allow_open = 1 разрешает новый вопрос, даже если предыдущий не закрыт. */
const quizSettings = async (env) => {
  const cooldownRaw = await metaGet(env, "quiz.cooldown_ms");
  return {
    cooldownMs: cooldownRaw === null ? QUIZ_COMMAND_COOLDOWN_MS : Number(cooldownRaw),
    allowOpen: (await metaGet(env, "quiz.allow_open")) === "1",
  };
};

const send = async (env, method, payload) => {
  const token = env.BOT_TOKEN;
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return response.json().catch(() => ({ ok: false }));
};

/* Недавние вопросы: массив {id, at}, старше 30 дней вычищаем. */
const getRecent = async (env) => {
  const raw = await metaGet(env, "quiz.recent");
  if (!raw) return [];
  try {
    const list = JSON.parse(raw);
    const fresh = list.filter((item) => Date.now() - new Date(item.at).getTime() < RECENT_TTL_MS);
    return fresh.map((item) => item.id);
  } catch (error) {
    return [];
  }
};

const pushRecent = async (env, id) => {
  const ids = await getRecent(env);
  ids.push(id);
  await metaSet(env, "quiz.recent", JSON.stringify(ids.map((item) => ({ id: item, at: nowIso() }))));
};

const openPost = async (env, chatId) => {
  try {
    const row = await env.DB.prepare(
      "SELECT * FROM quiz_posts WHERE chat_id = ? AND status IN ('pending','sent') ORDER BY id DESC LIMIT 1"
    )
      .bind(chatId)
      .first();
    return row || null;
  } catch (error) {
    return null;
  }
};

const statsFor = async (env, postId) => {
  try {
    const row = await env.DB.prepare(
      "SELECT COUNT(*) AS answered, COALESCE(SUM(correct), 0) AS correct FROM quiz_answers WHERE post_id = ?"
    )
      .bind(postId)
      .first();
    return { answered: Number(row.answered) || 0, correct: Number(row.correct) || 0 };
  } catch (error) {
    return { answered: 0, correct: 0 };
  }
};

/* Создание поста: выбор вопроса, шаффл, отправка, запись message_id. */
export const createQuizPost = async (env, chatId, mode, now = new Date()) => {
  const recentIds = await getRecent(env);
  const { question } = pickQuestion({ recentIds, rng: makeRng(now.getTime()) });
  const post = { ...shuffleQuestion(question, makeRng(now.getTime() + 17)), status: "pending" };
  const text = renderQuestionText(post);

  /* Два шага: сначала строка, потом сообщение. Уникальный индекс для cron
     гарантирует, что дневной пост не появится дважды даже при гонке тиков. */
  const inserted = await env.DB.prepare(
    `INSERT INTO quiz_posts (chat_id, day, mode, question_id, question_json, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'pending', ?)`
  )
    .bind(chatId, mskDay(now), mode, post.id, JSON.stringify(post), nowIso())
    .run();

  const postId = inserted.meta && inserted.meta.last_row_id;
  post.id = postId;
  post.callbackTag = postId;

  const sent = await send(env, "sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    reply_markup: quizKeypad(post),
    disable_web_page_preview: true,
  });

  if (!sent.ok) {
    await env.DB.prepare("UPDATE quiz_posts SET status = 'failed' WHERE id = ?").bind(postId).run();
    return { ok: false, error: sent.description };
  }

  await env.DB.prepare("UPDATE quiz_posts SET status = 'sent', message_id = ?, sent_at = ? WHERE id = ?")
    .bind(sent.result.message_id, nowIso(), postId)
    .run();

  await pushRecent(env, post.id);
  return { ok: true, postId };
};

/* Нажатие варианта: один ответ на человека, тихое обновление счётчиков. */
const handleAnswer = async (env, callback, postId, optionIndex) => {
  const postRow = await env.DB.prepare("SELECT * FROM quiz_posts WHERE id = ?").bind(postId).first();
  if (!postRow || postRow.status === "closed") {
    await send(env, "answerCallbackQuery", { callback_query_id: callback.id, text: "Вопрос уже закрыт", show_alert: true });
    return;
  }

  const post = JSON.parse(postRow.question_json);
  const correct = optionIndex === post.correctIndex ? 1 : 0;

  const inserted = await env.DB.prepare(
    `INSERT INTO quiz_answers (post_id, user_id, option_index, correct, created_at)
     VALUES (?, ?, ?, ?, ?) ON CONFLICT(post_id, user_id) DO NOTHING`
  )
    .bind(postId, callback.from.id, optionIndex, correct, nowIso())
    .run();

  const isNew = Boolean(inserted.meta && inserted.meta.changes);

  /* Личный разбор: виден только нажавшему. Если Telegram не умеет —
     фолбэк в alert, чтобы человек всё равно узнал ответ. */
  const review = renderReviewText(post, { correct: Boolean(correct) });
  const ephemeral = await send(env, "sendMessage", {
    chat_id: postRow.chat_id,
    text: review,
    parse_mode: "HTML",
    ephemeral_message_parameters: { receiver_user_id: callback.from.id },
  }).catch(() => ({ ok: false }));

  if (!ephemeral.ok) {
    await send(env, "answerCallbackQuery", {
      callback_query_id: callback.id,
      text: correct ? "Верно" : "Неверно — правильный ответ в приложении",
      show_alert: true,
    });
  } else {
    await send(env, "answerCallbackQuery", { callback_query_id: callback.id }).catch(() => {});
  }

  if (!isNew) return;

  /* Счётчики обновляем не чаще раза в 6 секунд — иначе флуд правок. */
  const key = `quiz.last_render:${postId}`;
  const last = Number(await metaGet(env, key)) || 0;
  if (Date.now() - last < RENDER_THROTTLE_MS) return;
  await metaSet(env, key, Date.now());

  const stats = await statsFor(env, postId);
  await send(env, "editMessageText", {
    chat_id: postRow.chat_id,
    message_id: postRow.message_id,
    text: renderAnswerText(post, stats.answered, stats.correct),
    parse_mode: "HTML",
    reply_markup: quizKeypad(post),
    disable_web_page_preview: true,
  }).catch(() => {});
};

/* «Мой разбор» после закрытия: личное сообщение, без раскрытия ответа группе. */
const handleReview = async (env, callback) => {
  const postRow = await env.DB.prepare(
    "SELECT * FROM quiz_posts WHERE chat_id = ? ORDER BY id DESC LIMIT 1"
  )
    .bind(callback.message && callback.message.chat ? callback.message.chat.id : 0)
    .first();
  if (!postRow) {
    await send(env, "answerCallbackQuery", { callback_query_id: callback.id, text: "Разбора пока нет", show_alert: true });
    return;
  }
  const answer = await env.DB.prepare("SELECT correct FROM quiz_answers WHERE post_id = ? AND user_id = ?")
    .bind(postRow.id, callback.from.id)
    .first();
  if (!answer) {
    await send(env, "answerCallbackQuery", {
      callback_query_id: callback.id,
      text: "Ты не отвечал на этот вопрос",
      show_alert: true,
    });
    return;
  }
  const post = JSON.parse(postRow.question_json);
  const text = renderReviewText(post, { correct: Boolean(answer.correct) });
  const delivered = await send(env, "sendMessage", {
    chat_id: postRow.chat_id,
    text,
    parse_mode: "HTML",
    ephemeral_message_parameters: { receiver_user_id: callback.from.id },
  }).catch(() => ({ ok: false }));
  await send(env, "answerCallbackQuery", {
    callback_query_id: callback.id,
    text: delivered.ok ? "" : "Открой приложение, чтобы увидеть разбор",
    show_alert: !delivered.ok,
  }).catch(() => {});
};

/* Команда /quiz: любой участник, но не чаще раза в час на чат. */
const handleCommand = async (env, message) => {
  const chatId = message.chat.id;
  if (!(await quizEnabled(env))) {
    await send(env, "sendMessage", { chat_id: chatId, text: "Квиз выключен." });
    return;
  }
  const { cooldownMs, allowOpen } = await quizSettings(env);
  const key = `quiz.last_command:${chatId}`;
  const last = Number(await metaGet(env, key)) || 0;
  if (cooldownMs > 0 && Date.now() - last < cooldownMs) {
    const left = Math.ceil((cooldownMs - (Date.now() - last)) / 60000);
    await send(env, "sendMessage", { chat_id: chatId, text: `Новый вопрос будет через ${left} мин.` });
    return;
  }
  if (!allowOpen) {
    const open = await openPost(env, chatId);
    if (open) {
      await send(env, "sendMessage", { chat_id: chatId, text: "Сначала ответьте на текущий вопрос." });
      return;
    }
  }
  await metaSet(env, key, Date.now());
  await createQuizPost(env, chatId, "command");
};

/* Точка входа из webhook: обрабатывает только квиз, остальное пропускает. */
export const handleQuizUpdate = async (env, update) => {
  if (!env || !env.DB || !env.BOT_TOKEN) return false;
  try {
    const callback = update.callback_query;
    if (callback) {
      const parsed = parseQuizCallback(callback.data);
      if (!parsed) return false;
      if (parsed.kind === "answer") await handleAnswer(env, callback, parsed.postId, parsed.optionIndex);
      else await handleReview(env, callback);
      return true;
    }

    const message = update.message;
    if (!message || !message.text) return false;
    const command = message.text.trim().split(/\s+/)[0];
    if (command === "/quiz" || command === "/quiz@java_ur_bot") {
      await handleCommand(env, message);
      return true;
    }
    return false;
  } catch (error) {
    return false;
  }
};

/* Дневной пост: 10:00 МСК, один на чат в день (уникальный индекс это держит). */
export const maybeSendDailyQuiz = async (env, scheduledAt) => {
  if (!env || !env.DB || !env.BOT_TOKEN) return;
  if (!(await quizEnabled(env))) return;
  const chatId = await quizChatId(env);
  if (!chatId) return;

  const now = new Date(scheduledAt);
  const mskHour = new Date(now.getTime() + 180 * 60 * 1000).getUTCHours();
  if (mskHour < 10) return;

  const day = mskDay(now);
  const existing = await env.DB.prepare(
    "SELECT id FROM quiz_posts WHERE chat_id = ? AND day = ? AND mode = 'cron'"
  )
    .bind(chatId, day)
    .first()
    .catch(() => null);
  if (existing) return;

  await createQuizPost(env, chatId, "cron", now);
};

/* Закрытие: посты старше 24 часов теряют кнопки ответа, остаётся «Мой разбор». */
export const closeStaleQuizzes = async (env, appUrl) => {
  if (!env || !env.DB || !env.BOT_TOKEN) return;
  try {
    const rows = await env.DB.prepare(
      "SELECT * FROM quiz_posts WHERE status = 'sent' AND sent_at IS NOT NULL"
    ).all();
    const now = Date.now();
    for (const row of rows.results || []) {
      if (now - new Date(row.sent_at).getTime() < QUIZ_CLOSE_AFTER_MS) continue;
      const post = JSON.parse(row.question_json);
      const stats = await statsFor(env, row.id);
      await send(env, "editMessageText", {
        chat_id: row.chat_id,
        message_id: row.message_id,
        text: renderAnswerText(post, stats.answered, stats.correct),
        parse_mode: "HTML",
        reply_markup: closedKeypad(appUrl),
        disable_web_page_preview: true,
      }).catch(() => {});
      await env.DB.prepare("UPDATE quiz_posts SET status = 'closed', closed_at = ? WHERE id = ?")
        .bind(nowIso(), row.id)
        .run();
    }
  } catch (error) {
    /* закрытие не критично для напоминаний */
  }
};

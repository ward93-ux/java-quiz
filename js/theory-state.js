/* Чистое состояние сессии теории (#126): очередь, позиция, попытка, done,
   финал и агрегаты. Без DOM, localStorage и Date.now по умолчанию — время
   передаётся аргументом, поэтому тесты детерминированы. */

import { theoryDeck } from "./theory-cards.js?v=0.311";

export const THEORY_MODES = Object.freeze(["session", "single", "due", "replay"]);

const deckOf = (lectureId, theory) => {
  if (!theory) return theoryDeck(lectureId);
  const deck = theory[Number(lectureId)];
  return deck && Array.isArray(deck.cards) ? deck : null;
};

export const theoryCards = (lectureId, theory = null) => {
  const deck = deckOf(lectureId, theory);
  return deck ? deck.cards.slice() : [];
};

export const theoryRecord = (progress, cardId) => {
  const cards = progress && progress.cards;
  const record = cards && cards[cardId];
  return record && typeof record === "object" ? record : null;
};

export const isTheoryCardDone = (progress, cardId) =>
  Boolean(theoryRecord(progress, cardId) && theoryRecord(progress, cardId).done);

export const allTheoryCardsDone = (lectureId, progress, theory = null) => {
  const cards = theoryCards(lectureId, theory);
  return cards.length > 0 && cards.every((card) => isTheoryCardDone(progress, card.id));
};

export const dueTheoryCardIds = (lectureId, progress, now = Date.now(), theory = null) => {
  const at = Number(now);
  return theoryCards(lectureId, theory)
    .filter((card) => {
      const record = theoryRecord(progress, card.id);
      const srs = record && record.srs;
      return Boolean(srs) && Number.isFinite(srs.due) && srs.due <= at;
    })
    .map((card) => card.id);
};

/* Очередь сессии:
   cardId — одна карточка (из лекции/плана/SRS), due — только должные,
   иначе — вся лекция с позиции первой незакрытой карточки. */
export const buildTheorySession = ({
  lectureId,
  progress = {},
  cardId = null,
  mode = "session",
  now = Date.now(),
  theory = null
} = {}) => {
  const cards = theoryCards(lectureId, theory);
  const ids = cards.map((card) => card.id);
  const total = ids.length;
  const base = { lectureId, cards, mode, total, cardId: null };

  if (!total) {
    return { ...base, queue: [], index: 0, finished: true, mode: "session" };
  }

  if (cardId && ids.includes(cardId)) {
    return { ...base, queue: [cardId], index: 0, finished: false, mode: "single", cardId };
  }

  if (mode === "replay") {
    return { ...base, queue: ids, index: 0, finished: false, mode: "replay", cardId: ids[0] };
  }

  if (mode === "due") {
    const due = dueTheoryCardIds(lectureId, progress, now, theory);
    if (due.length) {
      return { ...base, queue: due, index: 0, finished: false, mode: "due", cardId: due[0] };
    }
  }

  const first = ids.findIndex((id) => !isTheoryCardDone(progress, id));
  if (first < 0) {
    const last = ids[total - 1] || null;
    return { ...base, queue: ids, index: Math.max(0, total - 1), finished: true, mode: "session", cardId: last };
  }
  return { ...base, queue: ids, index: first, finished: false, mode: "session", cardId: ids[first] };
};

export const theoryCardAt = (session, index) => {
  if (!session || !Array.isArray(session.queue)) return null;
  const cardId = session.queue[index];
  if (!cardId) return null;
  return session.cards.find((card) => card.id === cardId) || null;
};

export const theoryCardPosition = (session, cardId) => {
  if (!session) return 0;
  const index = session.cards.findIndex((card) => card.id === cardId);
  return index < 0 ? 0 : index + 1;
};

/* ---------- Попытка и лестница ---------- */

export const newTheoryAttempt = (cardId = null) => ({
  cardId,
  answer: null,
  checked: false,
  ok: false,
  attempt: 0,
  hinted: 0,
  narrowed: false,
  revealed: false,
  done: false
});

export const pickTheoryAnswer = (attempt, answer) => {
  if (!attempt || attempt.done || attempt.revealed) return attempt;
  return { ...attempt, answer, checked: false, ok: false };
};

/* Верный ответ закрывает карточку; третья ошибка показывает разбор.
   attempt — число уже сделанных неверных проверок (0..2 до проверки). */
export const applyTheoryVerdict = (attempt, ok) => {
  if (!attempt) return newTheoryAttempt();
  if (attempt.done) return attempt;
  if (ok) {
    return {
      ...attempt,
      checked: true,
      ok: true,
      revealed: false,
      done: true
    };
  }
  const tries = Math.min(3, Number(attempt.attempt) + 1 || 1);
  if (tries >= 3) {
    return {
      ...attempt,
      checked: true,
      ok: false,
      attempt: 3,
      hinted: 2,
      narrowed: false,
      revealed: true,
      done: true
    };
  }
  return {
    ...attempt,
    checked: true,
    ok: false,
    attempt: tries,
    hinted: Math.max(Number(attempt.hinted) || 0, tries),
    narrowed: tries === 2,
    revealed: false,
    done: false
  };
};

/* Запись прогресса: ok — 0/1, bad — число неверных проверок,
   hint — максимальная ступень, revealed — был показ ответа. */
export const theoryAttemptRecord = (attempt) => {
  if (!attempt) return null;
  return {
    done: Boolean(attempt.done),
    ok: attempt.ok ? 1 : 0,
    bad: Math.max(0, Math.min(3, Number(attempt.attempt) || 0)),
    hint: Math.max(0, Math.min(2, Number(attempt.hinted) || 0)),
    revealed: Boolean(attempt.revealed),
    srsOk:
      Boolean(attempt.ok) &&
      Number(attempt.attempt) === 0 &&
      Number(attempt.hinted) === 0 &&
      !attempt.revealed
  };
};

/* ---------- Агрегаты финала (за всё время) ---------- */

export const theoryStats = (lectureId, progress = {}, theory = null) => {
  const cards = theoryCards(lectureId, theory);
  let done = 0;
  let firstTry = 0;
  let withHelp = 0;
  let readOnly = 0;

  cards.forEach((card) => {
    const record = theoryRecord(progress, card.id);
    if (!record || !record.done) return;
    done += 1;
    if (record.readOnly) {
      readOnly += 1;
      return;
    }
    const ok = Number(record.ok) || 0;
    const bad = Number(record.bad) || 0;
    const hint = Number(record.hint) || 0;
    const revealed = Boolean(record.revealed);
    if (ok > 0 && bad === 0 && hint === 0 && !revealed) firstTry += 1;
    if (bad > 0 || hint > 0 || revealed) withHelp += 1;
  });

  return {
    total: cards.length,
    done,
    firstTry,
    withHelp,
    readOnly,
    finished: cards.length > 0 && done === cards.length
  };
};

export const isTheoryFinished = (lectureId, progress, theory = null) =>
  allTheoryCardsDone(lectureId, progress, theory);

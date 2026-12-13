/* Детерминированная фикстура снимка прогресса для дельта-тестов (ТЗ-129 A).
   Без Date.now()/Math.random(): всё считается от фиксированного дня.
   Состав: 20 тем, 178 srs, 5 пунктов плана, 30 дней серии, 55 карточек
   теории, 95 терминов «Разбора», 90 дней daily/quizDaily, 26 задач практики.
   Размер JSON — не меньше 18 000 Б (ассерт в тестах).
   Запуск вручную: node tests/delta-fixture.mjs [--empty] */

import { TOPICS } from "../js/data.js";
import { PRACTICE_TASKS } from "../js/practice.js";
import { allTheoryCardIds } from "../js/theory-cards.js";
import { EXPLANATION_TERMS } from "../js/explanation-content.js";
import { EXPLANATION_CODE_EXERCISES } from "../js/explanation-code-content.js";
import { EXPLANATION_PHRASES } from "../js/explanation-phrase-content.js";

/* Фиксированный «сегодняшний» день: тесты детерминированы. */
export const TODAY = "2026-12-13";
const TODAY_MS = Date.UTC(2026, 11, 13, 12, 0, 0);
export const OLD_DAY = "2026-08-15"; /* старше 90 дней — годится для del */
const DAY_MS = 24 * 60 * 60 * 1000;

/* Ключ дня за N дней до TODAY (0 — сегодня). */
export const dayKey = (offset = 0) => {
  const date = new Date(Date.UTC(2026, 11, 13) - offset * DAY_MS);
  return date.toISOString().slice(0, 10);
};

/* Инициализация Telegram ровно 598 Б — бюджет §7.1 (правило H1). */
export const makeInitData = (length = 598) => {
  const size = Math.max(0, Math.trunc(Number(length) || 0));
  let text = "";
  while (text.length < size) {
    text += "initdata0123456789abcdefghijklmnopqrstuvwxyz";
  }
  return text.slice(0, size);
};

/* Пустой снимок сброса: JSON.stringify = 562 Б (ТЗ A). */
export const emptySnapshot = () => ({
  progress: { topics: {}, attempts: 0, correct: 0 },
  srs: {},
  practice: {},
  daily: {},
  quizDaily: {},
  lectures: {},
  exams: {},
  explanation: { v: 1, terms: {}, lastSetId: null, updatedAt: 0 },
  explanationCode: { v: 1, exercises: {}, lastSetId: null, updatedAt: 0 },
  explanationPhrase: { v: 2, situations: {}, cards: {}, lastSetId: null, updatedAt: 0 },
  explanationSrs: { v: 1, terms: {}, code: {}, phrases: {}, updatedAt: 0 },
  dailyPlan: null,
  series: { v: 1, countedDays: 0, days: {}, updatedAt: 0 },
  theory: { v: 1, cards: {}, updatedAt: 0 },
  resetAt: 0,
  updatedAt: 0,
});

const planItem = (type, ref, title, status = "pending") => ({
  id: `${type}:${ref}`,
  type,
  ref,
  title,
  status,
  doneAt: null,
  outcome: null,
});

export const fixturePlan = (day = TODAY) => ({
  v: 1,
  day,
  generatedAt: TODAY_MS - 3 * 60 * 60 * 1000,
  total: 5,
  items: [
    planItem("term", EXPLANATION_TERMS[0].id, EXPLANATION_TERMS[0].title),
    planItem("question", `${TOPICS[0].id}:0`, TOPICS[0].questions[0].q),
    planItem("question", `${TOPICS[1].id}:0`, TOPICS[1].questions[0].q),
    planItem("term", EXPLANATION_TERMS[1].id, EXPLANATION_TERMS[1].title),
    planItem("code", EXPLANATION_CODE_EXERCISES[0].id, `Разбор кода · ${EXPLANATION_CODE_EXERCISES[0].title}`),
  ],
  status: "ok",
  seriesCounted: false,
  celebrated: false,
  updatedAt: TODAY_MS - 3 * 60 * 60 * 1000,
});

/* Базовый снимок. Каждый вызов — новый объект (тесты его мутируют). */
export const makeFixtureSnapshot = () => {
  const snapshot = emptySnapshot();

  TOPICS.forEach((topic, index) => {
    snapshot.progress.topics[topic.id] = {
      best: 40 + ((index * 7) % 55),
      attempts: 2 + index,
    };
  });
  snapshot.progress.attempts = 271;
  snapshot.progress.correct = 233;

  /* 178 записей SRS: по одной на каждый из первых 178 ключей тем. */
  let srsCount = 0;
  for (let index = 0; index < TOPICS.length && srsCount < 178; index += 1) {
    const topic = TOPICS[index];
    for (let question = 0; question < topic.questions.length && srsCount < 178; question += 1) {
      snapshot.srs[`${topic.id}:${question}`] = {
        due: 1797444000000 + srsCount * 3600000,
        seen: 1 + (srsCount % 9),
        streak: srsCount % 5,
      };
      srsCount += 1;
    }
  }

  PRACTICE_TASKS.slice(0, 26).forEach((task, index) => {
    snapshot.practice[task.id] = { solved: true, solvedAt: TODAY_MS - (30 - index) * 3600000 };
  });

  for (let offset = 0; offset < 90; offset += 1) {
    const day = dayKey(offset);
    snapshot.daily[day] = 1 + (offset % 7);
    const quizN = 2 + (offset % 9);
    snapshot.quizDaily[day] = { n: quizN, c: Math.min(quizN, 1 + (offset % 7)) };
  }
  snapshot.daily[OLD_DAY] = 4;
  snapshot.quizDaily[OLD_DAY] = { n: 5, c: 4 };

  [0, 1, 2, 3].forEach((index) => {
    snapshot.lectures[String(index)] = { readAt: TODAY_MS - (index + 1) * DAY_MS };
    snapshot.exams[String(index)] = 60 + index * 10;
  });

  EXPLANATION_TERMS.forEach((term, index) => {
    snapshot.explanation.terms[term.id] = {
      ok: 1 + (index % 4),
      bad: index % 3,
      lastAt: TODAY_MS - (index + 1) * 60000,
    };
  });
  snapshot.explanation.lastSetId = "set-1";
  snapshot.explanation.updatedAt = TODAY_MS - 3600000;

  EXPLANATION_CODE_EXERCISES.forEach((exercise, index) => {
    snapshot.explanationCode.exercises[exercise.id] = {
      ok: 1 + (index % 3),
      bad: index % 2,
      lastAt: TODAY_MS - (index + 1) * 60000,
    };
  });
  snapshot.explanationCode.lastSetId = "code-set-1";
  snapshot.explanationCode.updatedAt = TODAY_MS - 3600000;

  EXPLANATION_PHRASES.forEach((phrase, index) => {
    snapshot.explanationPhrase.situations[phrase.id] = {
      ok: 1 + (index % 3),
      bad: index % 2,
      lastAt: TODAY_MS - (index + 1) * 60000,
    };
    snapshot.explanationPhrase.cards[phrase.id] = {
      known: 1 + (index % 4),
      again: index % 3,
      lastAt: TODAY_MS - (index + 1) * 60000,
    };
  });
  snapshot.explanationPhrase.lastSetId = "phrase-set-1";
  snapshot.explanationPhrase.updatedAt = TODAY_MS - 3600000;

  EXPLANATION_TERMS.forEach((term, index) => {
    snapshot.explanationSrs.terms[term.id] = {
      due: 1797444000000 + index * 7200000,
      seen: 1 + (index % 7),
      streak: index % 4,
    };
  });
  snapshot.explanationSrs.updatedAt = TODAY_MS - 3600000;

  allTheoryCardIds().forEach((cardId, index) => {
    snapshot.theory.cards[cardId] = {
      done: index % 3 !== 2,
      doneAt: TODAY_MS - (index + 1) * 60000,
      ok: 1 + (index % 4),
      bad: index % 2,
      hint: index % 3 === 0 ? 1 : 0,
      revealed: false,
      readOnly: false,
      lastAt: TODAY_MS - (index + 1) * 60000,
    };
  });
  snapshot.theory.updatedAt = TODAY_MS - 3600000;

  snapshot.dailyPlan = fixturePlan();
  snapshot.series = {
    v: 1,
    /* countedDays = число done в окне 30 дней (normalizeSeries не даёт его уменьшить). */
    countedDays: 24,
    days: {},
    updatedAt: TODAY_MS - 3600000,
  };
  for (let offset = 1; offset <= 30; offset += 1) {
    const day = dayKey(offset);
    snapshot.series.days[day] = {
      status: offset % 5 === 0 ? "partial" : "done",
      done: offset % 5 === 0 ? 3 : 5,
      total: 5,
      at: TODAY_MS - offset * DAY_MS,
    };
  }

  snapshot.resetAt = 100;
  snapshot.updatedAt = TODAY_MS - 1000;
  return snapshot;
};

const clone = (value) => JSON.parse(JSON.stringify(value));
const TOPIC_OFF_PLAN = TOPICS[6];
const TOPIC_SECOND = TOPICS[7];
const TOPIC_THIRD = TOPICS[8];

const bumpDay = (snapshot, answers = 1) => {
  snapshot.daily[TODAY] = (Number(snapshot.daily[TODAY]) || 0) + answers;
  const record = snapshot.quizDaily[TODAY] || { n: 0, c: 0 };
  snapshot.quizDaily[TODAY] = {
    n: (Number(record.n) || 0) + answers,
    c: (Number(record.c) || 0) + answers,
  };
};

const answer = (snapshot, topicId, question = 0, correct = 1) => {
  const record = snapshot.progress.topics[topicId] || { best: 0, attempts: 0 };
  snapshot.progress.topics[topicId] = {
    best: Math.max(Number(record.best) || 0, 50),
    attempts: (Number(record.attempts) || 0) + 1,
  };
  snapshot.progress.attempts += 1;
  snapshot.progress.correct += correct;
  const key = `${topicId}:${question}`;
  const srs = snapshot.srs[key] || { due: 1797444000000, seen: 0, streak: 0 };
  snapshot.srs[key] = {
    due: srs.due + DAY_MS,
    seen: srs.seen + 1,
    streak: Math.min(5, srs.streak + 1),
  };
  bumpDay(snapshot);
  snapshot.updatedAt += 1000;
};

const markPlanItem = (snapshot, index) => {
  const item = snapshot.dailyPlan.items[index];
  item.status = "done";
  item.doneAt = TODAY_MS;
  snapshot.dailyPlan.updatedAt = TODAY_MS;
};

const markTheoryCard = (snapshot) => {
  const cardId = allTheoryCardIds()[4];
  const card = snapshot.theory.cards[cardId] || {};
  snapshot.theory.cards[cardId] = {
    ...card,
    done: true,
    doneAt: TODAY_MS,
    ok: (Number(card.ok) || 0) + 1,
    lastAt: TODAY_MS,
  };
  snapshot.theory.updatedAt = TODAY_MS;
};

const newDayPlan = () => ({
  v: 1,
  day: TODAY,
  generatedAt: TODAY_MS + 60 * 60 * 1000,
  total: 5,
  items: [
    planItem("question", `${TOPICS[2].id}:1`, TOPICS[2].questions[1].q),
    planItem("question", `${TOPICS[3].id}:1`, TOPICS[3].questions[1].q),
    planItem("term", EXPLANATION_TERMS[10].id, EXPLANATION_TERMS[10].title),
    planItem("term", EXPLANATION_TERMS[11].id, EXPLANATION_TERMS[11].title),
    planItem("code", EXPLANATION_CODE_EXERCISES[1].id, "Разбор кода · второй"),
  ],
  seriesCounted: false,
  celebrated: false,
  updatedAt: TODAY_MS + 60 * 60 * 1000,
});

/* Десять сценариев M1 (§7.1). Смена дня (dailyPlan целиком) сюда не входит:
   новый день — отдельный сценарий C7/M3. */
export const SCENARIOS = [
  "answer",
  "plan-item",
  "theory",
  "triple",
  "prune",
  "merge-topic",
  "new-topic",
  "repeat-answer",
  "srs-review",
  "two-actions",
];

export const applyScenario = (snapshot, name) => {
  const next = clone(snapshot);
  switch (name) {
    case "answer":
      answer(next, TOPIC_OFF_PLAN.id, 0);
      break;
    case "plan-item":
      answer(next, TOPIC_OFF_PLAN.id, 0);
      markPlanItem(next, 1);
      break;
    case "theory":
      markTheoryCard(next);
      break;
    case "triple":
      answer(next, TOPIC_OFF_PLAN.id, 0);
      answer(next, TOPIC_SECOND.id, 1);
      answer(next, TOPIC_THIRD.id, 2);
      break;
    case "prune":
      delete next.daily[OLD_DAY];
      next.updatedAt += 1000;
      break;
    case "merge-topic": {
      const topicId = TOPICS[10].id;
      const record = next.progress.topics[topicId] || { best: 0, attempts: 0 };
      next.progress.topics[topicId] = {
        best: Math.max(Number(record.best) || 0, 70),
        attempts: (Number(record.attempts) || 0) + 1,
      };
      next.updatedAt += 1000;
      break;
    }
    case "new-topic": {
      next.progress.topics["fresh-topic"] = { best: 41, attempts: 1 };
      next.srs["fresh-topic:0"] = { due: 1797444000000, seen: 1, streak: 1 };
      bumpDay(next);
      next.updatedAt += 1000;
      break;
    }
    case "repeat-answer": {
      const topicId = TOPIC_OFF_PLAN.id;
      const record = next.progress.topics[topicId];
      next.progress.topics[topicId] = {
        best: Math.max(Number(record.best) || 0, 55),
        attempts: (Number(record.attempts) || 0) + 1,
      };
      next.progress.attempts += 1;
      next.progress.correct += 1;
      const key = `${topicId}:0`;
      const srs = next.srs[key];
      next.srs[key] = { due: srs.due + DAY_MS, seen: srs.seen + 1, streak: Math.min(5, srs.streak + 1) };
      next.updatedAt += 1000;
      break;
    }
    case "srs-review": {
      const key = `${TOPIC_OFF_PLAN.id}:0`;
      const srs = next.srs[key];
      next.srs[key] = { due: srs.due + 2 * DAY_MS, seen: srs.seen + 1, streak: Math.min(5, srs.streak + 1) };
      next.updatedAt += 1000;
      break;
    }
    case "two-actions":
      answer(next, TOPIC_SECOND.id, 0);
      markTheoryCard(next);
      break;
    case "new-day":
      next.dailyPlan = newDayPlan();
      next.series.days[TODAY] = { status: "done", done: 5, total: 5, at: TODAY_MS };
      next.series.countedDays = 13;
      next.series.updatedAt = TODAY_MS;
      next.updatedAt += 1000;
      break;
    default:
      throw new Error(`неизвестный сценарий: ${name}`);
  }
  return next;
};

/* CLI: печать фикстуры или пустого снимка (--empty). */
const isMain = () => {
  try {
    return import.meta.url === new URL(`file://${process.argv[1]}`).href;
  } catch (error) {
    return false;
  }
};

if (isMain()) {
  const value = process.argv.includes("--empty") ? emptySnapshot() : makeFixtureSnapshot();
  process.stdout.write(`${JSON.stringify(value)}\n`);
}

/* Главный экран: «Сейчас» + маршрут 01–04 + практика и тренировка строками.
   Числа экрана считает одна чистая модель buildHomeModel. */

import { TOPICS, ALL_QUESTIONS } from "../data.js?v=0.306";
import { escapeHtml, plural } from "../util.js?v=0.306";
import { loadProgress, loadDraft, dueEntries } from "../storage.js?v=0.306";
import { lectureStates, PASS_PERCENT } from "../lecture-state.js?v=0.306";
import { LECTURE_STATUS, lectureStatusKey } from "../lecture-model.js?v=0.306";
import { blockStates } from "../practice-state.js?v=0.306";
import { THEORY } from "../theory-cards.js?v=0.306";
import { theoryStats } from "../theory-state.js?v=0.306";
import { loadTheory } from "../storage.js?v=0.306";
import { brandlineHtml } from "../h2.js?v=0.306";
import { planCardModel } from "../daily-plan-service.js?v=0.306";
import { stripModel } from "../home-strip.js?v=0.306";
import { xpFrom, xpInputs } from "../xp.js?v=0.306";
import { maybePlanSheets, planCardHtml } from "./plan.js?v=0.306";

const BLOCK_STATUS = {
  locked: "закрыта",
  available: "доступна",
  "in-progress": "в процессе",
  accepted: "принята",
  done: "пройдена",
};

const BLOCK_CTA = {
  available: "Начать",
  "in-progress": "Продолжить",
  accepted: "По желанию",
};

const pluralTopic = (n) => plural(n, "тема", "темы", "тем");
const pluralQuestion = (n) => plural(n, "вопрос", "вопроса", "вопросов");
const pluralTask = (n) => plural(n, "задача", "задачи", "задач");

const blockOptionalLine = (block) => {
  if (block.status === "locked") return "Откроется после экзамена лекции 4 — порог 75%";
  if (block.status === "accepted") {
    return `Обязательные закрыты — осталось ${block.optionalRemaining} необязательных`;
  }
  if (block.status === "done") return `Все ${block.total} задач решены`;
  if (block.status === "in-progress") {
    return `До закрытия — ${block.requiredTotal - block.requiredSolved} обязательных`;
  }
  return `Блок закроют ${block.requiredTotal} ${plural(
    block.requiredTotal,
    "обязательная задача",
    "обязательные задачи",
    "обязательных задач"
  )}`;
};

const normalizeLecture = (lecture, questionsByLecture, theoryMap = null) => {
  const topicsTotal = lecture.topics.length;
  const topicsPassed = lecture.topics.filter((topic) => topic.passed).length;
  const practiceTotal = Number(lecture.practice && lecture.practice.total) || 0;
  const practiceSolved = Number(lecture.practice && lecture.practice.solved) || 0;
  const practiceDone = Boolean(lecture.practice && lecture.practice.done);
  const examPassed = Boolean(lecture.exam && lecture.exam.passed);
  const examBest = lecture.exam && lecture.exam.best !== undefined ? lecture.exam.best : null;
  const read = Boolean(lecture.read);
  const allTopics = Boolean(lecture.allTopics);
  const complete = Boolean(lecture.complete);
  const unlocked = Boolean(lecture.unlocked);
  const status = LECTURE_STATUS[lectureStatusKey(lecture)];
  const reason = !unlocked ? `нужен экзамен лекции ${lecture.id}` : null;
  const questions = Number(questionsByLecture[lecture.id]) || 0;
  const steps = [read, allTopics, examPassed];
  if (practiceTotal > 0) steps.push(practiceDone);
  const theory = theoryMap && theoryMap[lecture.id] ? theoryMap[lecture.id] : null;

  return {
    id: lecture.id,
    title: lecture.title,
    status,
    reason,
    unlocked,
    complete,
    read,
    allTopics,
    examPassed,
    examBest,
    practiceDone,
    practiceSolved,
    practiceTotal,
    topicsPassed,
    topicsTotal,
    questions,
    steps,
    theory,
  };
};

const normalizeBlock = (block) => ({
  id: block.id,
  title: block.title,
  status: block.status,
  requiredSolved: Number(block.requiredSolved) || 0,
  requiredTotal: Number(block.requiredTotal) || 0,
  optionalSolved: Number(block.optionalSolved) || 0,
  optionalTotal: Number(block.optionalTotal) || 0,
  total: Number(block.total) || 0,
  afterLectureId: Number.isInteger(Number(block.afterLectureId)) ? Number(block.afterLectureId) : null,
  reason: blockOptionalLine(block),
  focus: block.status === "accepted" ? "optional" : null,
});

const percent = (part, total) => (total > 0 ? Math.round((part / total) * 100) : 0);

const heroFor = ({ lectures, blocks, blockDone, due, draft, questionsTotal }) => {
  const L = lectures.find((lecture) => lecture.unlocked && !lecture.complete) || null;
  const B =
    blocks.find((block) => ["available", "in-progress", "accepted"].includes(block.status)) || null;
  const allComplete = lectures.every((lecture) => lecture.complete);
  const meterRow = (left) => ({ left, right: `порог ${PASS_PERCENT}%` });
  const base = {
    mode: "fallback",
    kicker: "Сейчас",
    title: "",
    meta: "",
    meter: null,
    meterRow: null,
    cta: "Начать",
    action: "start",
    actionData: { topic: "all" },
    blockId: null,
  };

  if (due > 0) {
    const resuming = Boolean(draft && draft.topicId === "review");
    return {
      ...base,
      mode: "due",
      title: "Повторение",
      meta: `Пора повторить: ${due}`,
      cta: resuming ? "Продолжить" : "Повторить",
      action: resuming ? "resume" : "review",
      actionData: { topic: "review" },
    };
  }

  if (L && !L.allTopics) {
    return {
      ...base,
      mode: "topics",
      title: L.title,
      meta: `${L.status} · ${L.topicsTotal} ${pluralTopic(L.topicsTotal)} · ${L.questions} ${pluralQuestion(L.questions)}`,
      meter: { value: percent(L.topicsPassed, L.topicsTotal) },
      meterRow: meterRow(`темы ${L.topicsPassed} / ${L.topicsTotal}`),
      cta: L.status === "начать" ? "Начать" : "Продолжить",
      action: "open-lecture",
      actionData: { lecture: String(L.id) },
    };
  }

  if (L && L.allTopics && !L.read) {
    if (L.theory) {
      return {
        ...base,
        mode: "theory",
        title: L.title,
        meta: `темы ${L.topicsTotal} / ${L.topicsTotal} · ${L.questions} ${pluralQuestion(L.questions)}`,
        meter: { value: 100 },
        meterRow: meterRow(`темы ${L.topicsPassed} / ${L.topicsTotal}`),
        cta: L.theory.finished ? "Повторить теорию" : "Открыть теорию",
        action: "open-theory",
        actionData: {
          lecture: String(L.id),
          ...(L.theory.finished ? { mode: "replay" } : {}),
        },
      };
    }
    return {
      ...base,
      mode: "summary",
      title: L.title,
      meta: `темы ${L.topicsTotal} / ${L.topicsTotal} · ${L.questions} ${pluralQuestion(L.questions)}`,
      meter: { value: 100 },
      meterRow: meterRow(`темы ${L.topicsPassed} / ${L.topicsTotal}`),
      cta: "Открыть конспект",
      action: "open-summary",
      actionData: { lecture: String(L.id) },
    };
  }

  if (L && L.read && L.allTopics && !L.examPassed) {
    return {
      ...base,
      mode: "exam",
      title: `Экзамен · Лекция ${L.id + 1}`,
      meta: `темы ${L.topicsTotal} / ${L.topicsTotal} · порог ${PASS_PERCENT}%`,
      meter: { value: 100 },
      meterRow: meterRow(`темы ${L.topicsPassed} / ${L.topicsTotal}`),
      cta: "Начать экзамен",
      action: "lecture-exam",
      actionData: { lecture: String(L.id) },
    };
  }

  if (L && L.read && L.examPassed && !L.practiceDone) {
    return {
      ...base,
      mode: "practice",
      title: L.title,
      meta: `практика ${L.practiceSolved} / ${L.practiceTotal}`,
      meter: { value: percent(L.practiceSolved, L.practiceTotal) },
      meterRow: meterRow(`практика ${L.practiceSolved} / ${L.practiceTotal}`),
      cta: "К практике",
      action: "open-lecture-practice",
      actionData: { lecture: String(L.id) },
    };
  }

  if (B) {
    return {
      ...base,
      mode: "block",
      title: B.title,
      meta: `обязательные ${B.requiredSolved} / ${B.requiredTotal} · по желанию ${B.optionalSolved} / ${B.optionalTotal}`,
      meter: { value: percent(B.requiredSolved, B.requiredTotal) },
      meterRow: meterRow(`обязательные ${B.requiredSolved} / ${B.requiredTotal}`),
      cta: BLOCK_CTA[B.status] || "Начать",
      action: "open-practice-block",
      actionData: { block: B.id, state: B.status },
      blockId: B.id,
    };
  }

  if (allComplete && B === null && blockDone) {
    return {
      ...base,
      mode: "allDone",
      title: blockDone.title,
      meta: `Все ${blockDone.total} задач решены`,
      cta: "К практике",
      action: "nav-practice",
      actionData: null,
      blockId: blockDone.id,
    };
  }

  const resuming = Boolean(draft && draft.topicId === "all");
  return {
    ...base,
    mode: "fallback",
    title: "Все темы подряд",
    meta: `${questionsTotal} ${pluralQuestion(questionsTotal)}`,
    cta: resuming ? "Продолжить" : "Начать",
    action: resuming ? "resume" : "start",
    actionData: { topic: "all" },
  };
};

export const buildHomeModel = ({
  lectures = [],
  blocks = [],
  due = 0,
  draft = null,
  progress = null,
  questionsByLecture = {},
  questionsTotal = 0,
  card = null,
  theory = null,
} = {}) => {
  const normalizedLectures = lectures.map((lecture) =>
    normalizeLecture(lecture, questionsByLecture, theory)
  );
  const normalizedBlocks = blocks.map(normalizeBlock);
  const blockDone = normalizedBlocks.find((block) => block.status === "done") || null;
  const currentLecture =
    normalizedLectures.find((lecture) => lecture.unlocked && !lecture.complete) || null;
  const attempts = progress ? Number(progress.attempts) || 0 : 0;
  const correct = progress ? Number(progress.correct) || 0 : 0;

  return {
    stats: {
      lecturesDone: normalizedLectures.filter((lecture) => lecture.complete).length,
      lecturesTotal: normalizedLectures.length,
      questionsTotal: Number(questionsTotal) || 0,
      accuracy: attempts > 0 ? Math.round((correct / attempts) * 100) : null,
    },
    lectures: normalizedLectures,
    blocks: normalizedBlocks,
    blockDone,
    currentLectureId: currentLecture ? currentLecture.id : null,
    card,
    /* Hero и карточка дня никогда не видны одновременно (§4.1/AC-51).
       #128/H-1: выполненный план без остатков уступает место hero, иначе
       цепочка «Повторить → Продолжить лекцию» обрывается пустой карточкой. */
    showCard: Boolean(card && card.visible && !(card.state === "plan-complete" && !card.extra)),
    heroVisible: !Boolean(card && card.visible && !(card.state === "plan-complete" && !card.extra)),
    hero: heroFor({
      lectures: normalizedLectures,
      blocks: normalizedBlocks,
      blockDone,
      due: Number(due) || 0,
      draft,
      questionsTotal: Number(questionsTotal) || 0,
    }),
  };
};

const heroAttrs = (hero) => {
  let attrs = `data-action="${hero.action}"`;
  const data = hero.actionData || {};
  if (data.lecture !== undefined) attrs += ` data-lecture="${data.lecture}"`;
  if (data.block !== undefined) attrs += ` data-block="${data.block}"`;
  if (data.state !== undefined) attrs += ` data-state="${data.state}"`;
  if (data.topic !== undefined) attrs += ` data-topic="${data.topic}"`;
  if (data.mode !== undefined) attrs += ` data-mode="${data.mode}"`;
  return attrs;
};

const segments = (lecture) => {
  let firstOpen = true;
  const marks = lecture.steps
    .map((done) => {
      if (done) return '<i class="is-done"></i>';
      const mark = firstOpen ? '<i class="is-now"></i>' : "<i></i>";
      firstOpen = false;
      return mark;
    })
    .join("");
  return `<span class="route-row__seg" aria-hidden="true">${marks}</span>`;
};

const routeRow = (lecture, currentLectureId) => {
  const done = lecture.complete === true;
  const classes = [
    "route-row",
    lecture.id === currentLectureId ? "is-now" : "",
    lecture.unlocked ? "" : "is-locked",
    done ? "is-done" : "",
    /* #124: закрытые приглушаем, чтобы иерархия читалась без цвета. */
    lecture.unlocked ? "" : "route-row--dim-3",
  ]
    .filter(Boolean)
    .join(" ");
  const practice =
    lecture.practiceTotal > 0 ? ` · ${lecture.practiceSolved} / ${lecture.practiceTotal} практики` : "";
  const meta = `${lecture.topicsTotal} ${pluralTopic(lecture.topicsTotal)} · ${lecture.questions} ${pluralQuestion(
    lecture.questions
  )}${practice}`;

  return `
    <button class="${classes}" data-action="open-lecture" data-lecture="${lecture.id}" type="button">
      <span class="route-row__num">${String(lecture.id + 1).padStart(2, "0")}</span>
      <span class="route-row__body">
        <span class="route-row__title">${escapeHtml(lecture.title)}</span>
        <span class="route-row__meta">${meta}</span>
        ${lecture.reason ? `<span class="route-row__reason">${escapeHtml(lecture.reason)}</span>` : ""}
        ${
          /* #124 вариант C: у пройденной — короткая линия-печать вместо сегментов;
             у закрытой полос нет вовсе. */
          done
            ? '<span class="route-row__line route-row__line--seal" aria-hidden="true"></span>'
            : lecture.unlocked
            ? segments(lecture)
            : ""
        }
      </span>
      <span class="route-row__status${done ? " route-row__status--done" : ""}">${lecture.status}</span>
    </button>`;
};

const practiceMilestone = (block) => {
  const status = BLOCK_STATUS[block.status] || "";
  const statusClass = block.status ? ` is-${block.status}` : "";
  const focus = block.focus ? ` data-focus="${block.focus}"` : "";
  const cta =
    block.status === "available" || block.status === "in-progress" || block.status === "accepted"
      ? `<span class="practice-milestone__cta">${BLOCK_CTA[block.status]} →</span>`
      : "";
  const required = Array.from({ length: block.requiredTotal }, (_, index) =>
    `<i class="is-req${index < block.requiredSolved ? " is-filled" : ""}"></i>`
  ).join("");
  const optional = Array.from({ length: block.optionalTotal }, (_, index) =>
    `<i class="is-opt${index < block.optionalSolved ? " is-filled" : ""}"></i>`
  ).join("");
  return `
    <button class="practice-milestone${statusClass}" data-action="open-practice-block" data-block="${block.id}" data-state="${block.status}"${focus} type="button">
      <span class="practice-milestone__mark" aria-hidden="true">П</span>
      <span class="practice-milestone__body">
        <span class="practice-milestone__kicker">практика · после лекции 4</span>
        <span class="practice-milestone__title">${escapeHtml(block.title)}</span>
        <span class="practice-milestone__meta">${block.requiredTotal} обязательных · ${block.optionalTotal} по желанию</span>
        <span class="practice-milestone__reason">${escapeHtml(block.reason)}</span>
        <span class="practice-milestone__progress" aria-hidden="true">${required}${optional}</span>
      </span>
      <span class="practice-milestone__side">
        <span class="practice-milestone__status">${status}</span>
        ${cta}
      </span>
    </button>`;
};

const allRow = (questionsTotal, draft) => {
  const resuming = Boolean(draft && draft.topicId === "all");
  return `
    <button class="train-row" data-action="${resuming ? "resume" : "start"}" data-topic="all" type="button">
      <span class="train-row__body">
        <span class="train-row__title">Все темы подряд</span>
        <span class="train-row__meta">Случайные вопросы из всех лекций — проверка перед зачётом.</span>
      </span>
      <span class="train-row__status">${questionsTotal} ${pluralQuestion(questionsTotal)}</span>
    </button>`;
};

/* Скрытый hero не занимает высоту и не отдаёт фокус в h1:
   data-screen-focus уходит на заголовок карточки плана. */
const heroBlock = (hero, hidden = false) => {
  const meter = hero.meter
    ? `<div class="meter" aria-hidden="true"><span class="meter__fill" style="--w:${hero.meter.value}%"></span><span class="meter__goal"></span></div>
      <div class="meter-row"><span>${hero.meterRow.left}</span><span>${hero.meterRow.right}</span></div>`
    : "";

  return `
    <p class="home-kicker"${hidden ? " hidden" : ""}>${hero.kicker}</p>
    <section class="home-hero"${hidden ? " hidden" : ""}>
      <p class="h2-hero-kicker">${escapeHtml(hero.kicker)}</p>
      <h1 class="home-hero__title" tabindex="-1"${hidden ? "" : " data-screen-focus"}>${escapeHtml(hero.title)}</h1>
      <p class="home-hero__meta">${escapeHtml(hero.meta)}</p>
      ${meter}
      <button class="btn btn--primary home-hero__cta" type="button" ${heroAttrs(hero)}>${hero.cta}</button>
    </section>`;
};

const stripIcon = (name) =>
  `<svg class="stat-strip__icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><use href="icons/sprite.svg#${name}"/></svg>`;

const stripCell = (cell, valueHtml, extraClass = "", srText = "") =>
  `<div class="stat-strip__cell"><span class="stat-strip__value${extraClass}">${valueHtml}</span>${
    srText ? `<span class="sr-only">${escapeHtml(srText)}</span>` : ""
  }<span class="stat-strip__label">${escapeHtml(cell.label)}</span></div>`;

const stripHtml = (strip) => `
  <div class="stat-strip stat-strip--r">
    ${stripCell(
      strip.level,
      `${strip.level.showIcon ? stripIcon(strip.level.icon) : ""}${escapeHtml(strip.level.text)}`,
      "",
      strip.level.text === strip.level.full ? "" : strip.level.aria
    )}
    ${stripCell(
      strip.streak,
      `${strip.streak.showIcon ? stripIcon(strip.streak.icon) : ""}${escapeHtml(strip.streak.text)}${
        strip.streak.unit ? `<span class="stat-strip__unit"> ${escapeHtml(strip.streak.unit)}</span>` : ""
      }`,
      strip.streak.idle ? " is-idle" : "",
      strip.streak.state === "active" ? "" : strip.streak.aria
    )}
    ${stripCell(
      strip.accuracy,
      `${strip.accuracy.showIcon ? stripIcon(strip.accuracy.icon) : ""}${escapeHtml(strip.accuracy.text)}`
    )}
  </div>`;

export const renderHome = ({ app }) => {
  const lectures = lectureStates();
  const blocks = blockStates();
  const due = dueEntries().length;
  const draft = loadDraft();
  const progress = loadProgress();
  const theoryProgress = loadTheory();
  const theory = {};
  Object.keys(THEORY).forEach((lectureId) => {
    theory[Number(lectureId)] = theoryStats(Number(lectureId), theoryProgress);
  });
  const questionsByLecture = {};
  TOPICS.forEach((topic) => {
    questionsByLecture[topic.lesson] = (questionsByLecture[topic.lesson] || 0) + topic.questions.length;
  });

  /* Карточка дня: план → повтор вопросов → повтор терминов → свободный день.
     При plan/review hero скрыт, при free блока нет (§3.1/§4.1). */
  const daily = planCardModel({
    offline: typeof navigator !== "undefined" && navigator.onLine === false,
  });
  const card = daily.card;
  const model = buildHomeModel({
    lectures,
    blocks,
    due,
    draft,
    progress,
    questionsByLecture,
    questionsTotal: ALL_QUESTIONS.length,
    card,
    theory,
  });
  const { hero, stats } = model;
  const accuracy = stats.accuracy === null ? "—" : `${stats.accuracy}%`;
  const journal = daily.series && daily.series.days ? Object.keys(daily.series.days).length : 0;
  const strip = stripModel({
    xp: xpFrom(xpInputs()),
    series: { current: daily.current, state: daily.current > 0 ? "active" : journal > 0 ? "broken" : "none" },
    accuracy: stats.accuracy,
    width: typeof window !== "undefined" ? Number(window.innerWidth) || 390 : 390,
  });

  app.innerHTML = `
    ${brandlineHtml()}
    ${heroBlock(hero, !model.heroVisible)}
    ${model.showCard ? planCardHtml(card, { compact: Boolean(card && card.state === "plan-complete") }) : ""}
    ${stripHtml(strip)}

    <div class="sec-head"><h2>Обучение</h2><span class="sec-head__count">порог ${PASS_PERCENT}%</span></div>
    <div class="rows">${model.lectures
      .map((lecture) => {
        const milestone = model.blocks
          .filter((block) => block.afterLectureId === lecture.id)
          .map(practiceMilestone)
          .join("");
        return routeRow(lecture, model.currentLectureId) + milestone;
      })
      .join("")}</div>

    <div class="sec-head"><h2>Тренировка</h2><span class="sec-head__count">${stats.questionsTotal} ${pluralQuestion(stats.questionsTotal)}</span></div>
    ${allRow(stats.questionsTotal, draft)}
  `;

  /* В node-тестах requestAnimationFrame нет: листы — no-op без DOM. */
  const schedule = (fn) => (typeof requestAnimationFrame === "function" ? requestAnimationFrame(fn) : fn());
  schedule(() => maybePlanSheets({ card, plan: daily.plan, missed: daily.missed }));
};

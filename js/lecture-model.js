/* Чистая модель экрана лекции, конспект-строки и нижнего листа.
   Без DOM и localStorage: тесты импортируют модуль без стабов (R16).
   Единственный источник словесного статуса лекции (F09).
   v0.191: маршрут из 4 шагов, nowStep/variant, практика третьей. */

import { PASS_PERCENT } from "./lecture-state.js?v=0.278";
import { plural } from "./util.js?v=0.278";
import { THEORY } from "./theory-cards.js?v=0.278";

export const LECTURE_STATUS = {
  locked: "закрыта",
  available: "начать",
  "in-progress": "в процессе",
  done: "пройдена",
};

export const lectureStatusKey = (lecture = {}) => {
  if (lecture.complete) return "done";
  if (!lecture.unlocked) return "locked";
  const topics = Array.isArray(lecture.topics) ? lecture.topics : [];
  const practice = lecture.practice || {};
  return lecture.read || topics.some((topic) => topic.passed) || Number(practice.solved) > 0
    ? "in-progress"
    : "available";
};

const topicsOf = (lecture) => (Array.isArray(lecture.topics) ? lecture.topics : []);

const passedTopics = (lecture) => topicsOf(lecture).filter((topic) => topic.passed).length;

const practiceOf = (lecture) =>
  lecture.practice || { total: 0, solved: 0, done: false };

const examOf = (lecture) => lecture.exam || { best: null, passed: false };

const pluralTopic = (n) => plural(n, "тема", "темы", "тем");

const pluralTask = (n) => plural(n, "задача", "задачи", "задач");

/* Номер лекции в тексте — 1-based, как в интерфейсе. */
const lectureNumber = (lecture) => Number(lecture.id) + 1;

/* Номер предыдущей лекции (N−1); без prev — текущий id (он же N−1). */
const lockNumber = (lecture, prev) =>
  prev && Number.isInteger(Number(prev.id)) ? Number(prev.id) + 1 : Number(lecture.id);

const examReady = (lecture) => Boolean(lecture.read) && Boolean(lecture.allTopics);

/* Шаг, который мешает разблокировке: порядок = порядок модулей лекции
   read → topics → practice → exam (AC-04). */
export const lockStep = (prev) => {
  if (!prev || prev.complete) return null;
  if (!prev.read) {
    return {
      kind: "read",
      text: THEORY[prev.id] ? "осталось пройти теорию" : "осталось прочитать конспект",
    };
  }
  const topics = topicsOf(prev);
  const passed = topics.filter((topic) => topic.passed).length;
  if (!prev.allTopics) {
    return { kind: "topics", text: `осталось пройти темы ${passed} из ${topics.length}` };
  }
  const practice = practiceOf(prev);
  if (Number(practice.total) > 0 && !practice.done) {
    return {
      kind: "practice",
      text: `осталось решить задачи практики ${practice.solved} из ${practice.total}`,
    };
  }
  const exam = examOf(prev);
  if (!exam.passed) {
    return {
      kind: "exam",
      text: exam.best
        ? `осталось сдать экзамен — лучший ${exam.best}%, порог ${PASS_PERCENT}%`
        : `осталось сдать экзамен — порог ${PASS_PERCENT}%`,
    };
  }
  return null; // prev.complete — баннер не нужен
};

/* nowStep — единственный текущий шаг (AC-05). */
export const lectureNowStep = ({ lecture, unlocked } = {}) => {
  if (!lecture) return "locked";
  if (!unlocked) return "locked";
  if (!lecture.read) return "summary";
  if (!lecture.allTopics) return "topics";
  const practice = practiceOf(lecture);
  if (Number(practice.total) > 0 && !practice.done) return "practice";
  if (!examOf(lecture).passed) return "exam";
  return "next";
};

/* ---------- Маршрут ---------- */

const routeWord = ({ lecture, unlocked, passed, total, practice, exam }) => {
  const hasTheory = Boolean(THEORY[lecture.id]);
  const read = !unlocked
    ? "закрыт"
    : lecture.read
      ? hasTheory
        ? "пройдена"
        : "прочитан"
      : hasTheory
        ? "не пройдена"
        : "не прочитан";
  const topics = unlocked ? `темы ${passed} из ${total}` : `темы ${passed} из ${total} закрыты`;
  let practiceWord = "практика не предусмотрена";
  if (Number(practice.total) > 0) {
    if (!unlocked) practiceWord = "практика закрыта";
    else if (practice.solved >= practice.total) practiceWord = "практика пройдена";
    else if (practice.solved > 0) practiceWord = `практика ${practice.solved} из ${practice.total}`;
    else practiceWord = "практика не начата";
  }
  const examWord = exam.passed ? "экзамен сдан" : unlocked && examReady(lecture) ? "экзамен не сдан" : "экзамен закрыт";
  const summaryWord = hasTheory ? "теория" : "конспект";
  return `Маршрут: ${summaryWord} ${read} · ${topics} · ${practiceWord} · ${examWord}`;
};

/* 4 шага: конспект, темы X / Y, практика, экзамен. Маркеров нет —
   состояние передаётся классом, словами и aria (AC-01/AC-03). */
const buildRoute = ({ lecture, unlocked, passed, total, practice, exam, nowStep }) => {
  const hasTheory = Boolean(THEORY[lecture.id]);
  const readDone = Boolean(lecture.read);
  const topicsDone = Boolean(lecture.allTopics);
  const practiceTotal = Number(practice.total) || 0;
  const practiceDone = Boolean(practice.done);
  const examOpen = unlocked && examReady(lecture);
  const stateAt = (done, step) => {
    /* У закрытой лекции прогресс в UI не показываем: все шаги locked (AC-03). */
    if (!unlocked) return "locked";
    if (done) return "done";
    return nowStep === step ? "now" : "next";
  };
  const practiceLabel =
    practiceTotal > 0 && unlocked && Number(practice.solved) > 0
      ? `практика ${practice.solved} / ${practiceTotal}`
      : "практика";
  const examState = !unlocked
    ? "locked"
    : exam.passed
      ? "done"
      : !examOpen
        ? "locked"
        : nowStep === "exam"
          ? "now"
          : "next";
  const items = [
    { key: "summary", label: hasTheory ? "теория" : "конспект", state: stateAt(readDone, "summary") },
    { key: "topics", label: `темы ${passed} / ${total}`, state: stateAt(topicsDone, "topics") },
    {
      key: "practice",
      label: practiceLabel,
      state: practiceTotal > 0 ? stateAt(practiceDone, "practice") : "none",
    },
    {
      key: "exam",
      label: "экзамен",
      state: examState,
    },
  ];
  return {
    items,
    aria: routeWord({ lecture, unlocked, passed, total, practice, exam }),
  };
};

/* ---------- Конспект ---------- */

const buildSummaryRow = ({ lecture, prev, content, nowStep, unlocked, theory }) => {
  const read = Boolean(lecture.read);
  const prevNumber = lockNumber(lecture, prev);
  const first = content && Array.isArray(content.summary) ? content.summary[0] : null;
  const sub = first && first.text ? first.text : "";
  if (!unlocked) {
    return {
      read,
      status: "закрыт",
      tone: "muted",
      title: `Откроется после лекции ${prevNumber}`,
      sub: "",
      cta: "",
      action: null,
      variant: null,
    };
  }
  if (theory && theory.total > 0) {
    const finished = Boolean(theory.finished);
    return {
      read,
      kicker: "теория",
      status: finished ? "✓ пройдена" : `${theory.done} / ${theory.total}`,
      tone: finished ? "ok" : "muted",
      title: "Карточки с проверкой",
      sub: "Одна мысль — один вопрос. Прогресс сохраняется.",
      cta: finished
        ? "Повторить теорию →"
        : theory.done > 0
          ? "Продолжить теорию →"
          : "Начать теорию →",
      action: "open-theory",
      mode: finished ? "replay" : "session",
      variant: nowStep === "summary" ? "primary" : "neutral",
      readAll: { label: "Читать всю теорию", action: "open-summary", lecture: lecture.id },
    };
  }
  return {
    read,
    kicker: "конспект",
    status: read ? "✓ прочитан" : "читать",
    tone: read ? "ok" : "muted",
    title: "Коротко о главном",
    sub,
    cta: read ? "Открыть конспект →" : "Открыть и прочитать →",
    action: "open-summary",
    variant: nowStep === "summary" ? "primary" : "neutral",
  };
};

/* ---------- Темы ---------- */

const lockedTopicsNote = (total, prevNumber) => {
  const noun = pluralTopic(total);
  const verb = total === 1 ? "откроется" : "откроются";
  return `${total} ${noun} · ${verb} после лекции ${prevNumber}.`;
};

const topicsNote = ({ lecture, topics, exam, nowStep }) => {
  if (!lecture.read) {
    return THEORY[lecture.id]
      ? "Сначала пройди теорию — темы идут следующим шагом."
      : "Сначала прочитай конспект — темы идут следующим шагом.";
  }
  const missing = topics.filter((topic) => !topic.passed);
  if (!missing.length) {
    return exam.passed ? "Все темы пройдены — экзамен сдан." : "Все темы пройдены — экзамен открыт.";
  }
  if (missing.length === 1) {
    if (topics.length === 1) {
      return `Нужна одна тема на ${PASS_PERCENT}% — осталась «${missing[0].title}».`;
    }
    if (topics.length === 2) {
      return `Нужны обе темы на ${PASS_PERCENT}% — осталась «${missing[0].title}».`;
    }
    return `Нужны все темы на ${PASS_PERCENT}% — осталась «${missing[0].title}».`;
  }
  return `Нужны все темы на ${PASS_PERCENT}% — осталось ${missing.length}.`;
};

const buildTopics = ({ lecture, prev, unlocked, nowStep }) => {
  const topics = topicsOf(lecture);
  const total = topics.length;
  const passed = passedTopics(lecture);
  const prevNumber = lockNumber(lecture, prev);
  if (!unlocked) {
    return {
      passed,
      total,
      note: lockedTopicsNote(total, prevNumber),
      rows: [],
      current: null,
    };
  }
  const exam = examOf(lecture);
  const missing = topics.find((topic) => !topic.passed);
  const currentId = nowStep === "topics" && missing ? missing.id : null;
  return {
    passed,
    total,
    note: topicsNote({ lecture, topics, exam, nowStep }),
    current: currentId,
    rows: topics.map((topic) => {
      const best = topic.best === undefined || topic.best === null ? null : Number(topic.best);
      const done = Boolean(topic.passed);
      const current = !done && topic.id === currentId;
      let meta;
      let cta;
      if (done) {
        meta = `${best === null ? 100 : best}% · пройдена`;
        cta = "Повторить →";
      } else if (best !== null && best > 0) {
        meta = `${best}% · не пройдена`;
        cta = "Продолжить →";
      } else {
        meta = "не начата";
        cta = "Пройти →";
      }
      return {
        id: topic.id,
        title: topic.title,
        lecture: lecture.id,
        state: done ? "done" : "open",
        current,
        meta,
        cta,
        right: cta,
        action: "start",
        variant: current ? "primary" : "neutral",
        tone: done ? "ok" : "muted",
      };
    }),
  };
};

/* ---------- Практика ---------- */

const practiceNote = ({ solved, total, done, exam, nowStep }) => {
  if (done) {
    return exam.passed ? "Практика пройдена — лекция зачтена." : "Практика пройдена — экзамен открыт.";
  }
  if (solved === 0) {
    return nowStep === "practice"
      ? `Следующий шаг — ${total} ${pluralTask(total)} практики. Она нужна для завершения лекции.`
      : "нужна для завершения лекции";
  }
  const left = total - solved;
  return left === 1
    ? "Осталась 1 задача практики."
    : `Осталось ${left} ${pluralTask(left)} практики.`;
};

const buildPractice = ({ lecture, prev, unlocked, nowStep }) => {
  const practice = practiceOf(lecture);
  const total = Number(practice.total) || 0;
  const solved = Number(practice.solved) || 0;
  const done = Boolean(practice.done);
  const prevNumber = lockNumber(lecture, prev);
  if (total === 0) {
    return {
      mode: "none",
      counter: null,
      status: "",
      note: "Для этой лекции практика не предусмотрена.",
      cta: "",
      title: "",
      meta: "",
      action: null,
      variant: null,
      track: null,
      total: 0,
      solved: 0,
    };
  }
  if (!unlocked) {
    return {
      mode: "locked",
      counter: null,
      status: "закрыто",
      note: `Откроется после лекции ${prevNumber}.`,
      cta: "",
      title: "Задачи по лекции",
      meta: "",
      action: null,
      variant: null,
      track: null,
      total,
      solved,
    };
  }
  const full = done || solved >= total;
  const counter = full
    ? `${solved} / ${total} · пройдена`
    : solved === 0
      ? `0 / ${total} · не начата`
      : `${solved} / ${total} · в процессе`;
  return {
    mode: "active",
    counter,
    status: "",
    note: practiceNote({ solved, total, done: full, exam: examOf(lecture), nowStep }),
    cta: "Открыть задачи →",
    title: "Задачи по лекции",
    meta: `${total} ${pluralTask(total)} · проверка кода`,
    action: "open-lecture-practice",
    variant: nowStep === "practice" ? "primary" : "neutral",
    track:
      solved > 0
        ? {
            solved,
            total,
            percent: Math.round((Math.min(solved, total) / total) * 100),
            full,
          }
        : null,
    total,
    solved,
  };
};

/* ---------- Экзамен ---------- */

const buildExam = ({ lecture, unlocked, passed, total, prev, nowStep }) => {
  const exam = examOf(lecture);
  const practice = practiceOf(lecture);
  const prevNumber = lockNumber(lecture, prev);
  if (!unlocked) {
    return {
      mode: "locked-by-lecture",
      status: "закрыт",
      text: `Откроется после лекции ${prevNumber}.`,
      now: "",
      cta: "",
      action: null,
      lock: null,
      variant: null,
    };
  }
  if (!examReady(lecture)) {
    const hasTheory = Boolean(THEORY[lecture.id]);
    return {
      mode: "locked-by-data",
      status: "закрыт",
      text: hasTheory
        ? `Откроется, когда все карточки теории пройдены и все темы на ${PASS_PERCENT}%.`
        : `Откроется, когда все темы будут на ${PASS_PERCENT}% и конспект прочитан.`,
      now: hasTheory
        ? `Сейчас: теория ${lecture.read ? "пройдена" : "не пройдена"}, темы ${passed} из ${total} на пороге.`
        : `Сейчас: конспект ${lecture.read ? "прочитан" : "не прочитан"}, темы ${passed} из ${total} на пороге.`,
      cta: "Как открыть экзамен →",
      action: "lecture-lock",
      lock: "exam",
      variant: "neutral",
    };
  }
  if (exam.passed) {
    return {
      mode: "passed",
      status: `сдан · ${exam.best}%`,
      text: "Экзамен сдан. Можно пересдать или идти дальше.",
      now: "",
      cta: "Пересдать →",
      action: "lecture-exam",
      lock: null,
      variant: "secondary",
    };
  }
  const practiceRequired = Number(practice.total) > 0;
  const afterPractice = practiceRequired && Boolean(practice.done);
  return {
    mode: "available",
    status: "открыт",
    text: afterPractice
      ? "Все темы и практика пройдены — экзамен открыт."
      : "Темы пройдены — экзамен открыт.",
    now: "",
    cta: "Начать экзамен →",
    action: "lecture-exam",
    lock: null,
    variant: nowStep === "exam" ? "primary" : "secondary",
  };
};

/* ---------- Дальше ---------- */

const buildNext = ({ lecture, block, next }) => {
  if (!lecture.complete) return null;
  if (next && Number.isInteger(Number(next.id)) && Number(next.id) > Number(lecture.id)) {
    return {
      label: `Дальше: ${next.title} →`,
      action: "open-lecture",
      lecture: Number(next.id),
      variant: "primary",
    };
  }
  if (block && block.unlocked) {
    return {
      label: `Дальше: ${block.title} →`,
      action: "open-practice-block",
      block: block.id,
      variant: "primary",
    };
  }
  return null;
};

export const buildLectureModel = ({
  lecture,
  prev = null,
  content = null,
  block = null,
  next = null,
  theory = null,
} = {}) => {
  if (!lecture) return null;
  const topics = topicsOf(lecture);
  const practice = practiceOf(lecture);
  const exam = examOf(lecture);
  const unlocked = Boolean(lecture.unlocked);
  const passed = passedTopics(lecture);
  const nowStep = lectureNowStep({ lecture, unlocked });
  const step = unlocked ? null : lockStep(prev);
  const lock =
    step && prev
      ? {
          title: `Лекция ${lectureNumber(lecture)} закрыта`,
          text: `Откроется, когда закроешь лекцию ${lockNumber(lecture, prev)}: ${step.text}.`,
          step,
          prevId: Number(prev.id),
        }
      : null;
  const readMinutes = content && Number(content.readMinutes) ? Number(content.readMinutes) : 0;

  return {
    lecture,
    prev,
    id: lecture.id,
    kicker: `Лекция ${lectureNumber(lecture)}`,
    title: lecture.title,
    lead: content && content.description ? content.description : "",
    statusKey: lectureStatusKey(lecture),
    status: LECTURE_STATUS[lectureStatusKey(lecture)],
    unlocked,
    nowStep,
    stat: {
      topics: topics.length,
      readMinutes,
      topicsLabel: `${topics.length} ${pluralTopic(topics.length)}`,
    },
    route: buildRoute({ lecture, unlocked, passed, total: topics.length, practice, exam, nowStep }),
    lock,
    summary: buildSummaryRow({ lecture, prev, content, nowStep, unlocked, theory }),
    theory,
    topics: buildTopics({ lecture, prev, unlocked, nowStep }),
    practice: buildPractice({ lecture, prev, unlocked, nowStep }),
    exam: buildExam({ lecture, prev, unlocked, passed, total: topics.length, nowStep }),
    next: buildNext({ lecture, block, next }),
  };
};

export const lectureLockSheet = ({ model } = {}) => {
  if (!model) return null;
  const lecture = model.lecture || null;
  const prev = model.prev || (model.lock && model.lock.prev) || null;
  if (!lecture || !prev) return null;
  const topics = topicsOf(prev);
  const practice = practiceOf(prev);
  const exam = examOf(prev);
  const passed = topics.filter((topic) => topic.passed).length;
  const prevNumber = Number(prev.id) + 1;
  const rows = [
    {
      done: Boolean(prev.read),
      label: THEORY[prev.id] ? "теория" : "конспект",
      value: prev.read
        ? THEORY[prev.id]
          ? "пройдена"
          : "прочитан"
        : THEORY[prev.id]
          ? "не пройдена"
          : "не прочитан",
    },
    { done: Boolean(prev.allTopics), label: "темы", value: `${passed} из ${topics.length}` },
  ];
  if (Number(practice.total) > 0) {
    rows.push({
      done: Boolean(practice.done),
      label: "практика",
      value: `${practice.solved} из ${practice.total}`,
    });
  }
  rows.push({
    done: Boolean(exam.passed),
    label: "экзамен",
    value: exam.best ? `${exam.best}%` : "не сдан",
  });
  return {
    kind: "lecture",
    title: `Лекция ${lectureNumber(lecture)} закрыта`,
    lead: `Откроется, когда закроешь лекцию ${prevNumber}. Осталось:`,
    contextLabel: `ЛЕКЦИЯ ${prevNumber}`,
    rows,
    primary: { label: `К лекции ${prevNumber} →`, lecture: Number(prev.id) },
    secondary: { label: "Понятно" },
  };
};

export const examLockSheet = ({ model } = {}) => {
  if (!model || !model.lecture) return null;
  const lecture = model.lecture;
  const topics = topicsOf(lecture);
  const passed = topics.filter((topic) => topic.passed).length;
  const hasTheory = Boolean(THEORY[lecture.id]);
  return {
    kind: "exam",
    title: "Экзамен закрыт",
    lead: hasTheory
      ? `Откроется, когда все карточки теории пройдены и все темы на ${PASS_PERCENT}%.`
      : `Откроется, когда все темы будут на ${PASS_PERCENT}% и конспект прочитан.`,
    contextLabel: `ЛЕКЦИЯ ${lectureNumber(lecture)}`,
    rows: [
      {
        done: Boolean(lecture.read),
        label: hasTheory ? "теория" : "конспект",
        value: hasTheory
          ? lecture.read
            ? "пройдена"
            : "не пройдена"
          : lecture.read
            ? "прочитан"
            : "не прочитан",
      },
      { done: Boolean(lecture.allTopics), label: "темы", value: `${passed} из ${topics.length}` },
    ],
    primary: { label: "К темам лекции" },
    secondary: { label: "Понятно" },
  };
};

export const buildLockSheet = ({ lectureId, kind = "lecture", lectures = [] } = {}) => {
  const id = Number(lectureId);
  if (!Number.isInteger(id)) return null;
  const list = Array.isArray(lectures) ? lectures : [];
  const lecture = list.find((item) => item && Number(item.id) === id);
  if (!lecture) return null;
  if (kind === "exam") return examLockSheet({ model: { lecture } });
  const prev = id > 0 ? list.find((item) => item && Number(item.id) === id - 1) || null : null;
  if (!prev || prev.complete) return null;
  return lectureLockSheet({ model: { lecture, prev } });
};

/* Чистая модель экрана лекции, конспект-строки и нижнего листа.
   Без DOM и localStorage: тесты импортируют модуль без стабов (R16).
   Единственный источник словесного статуса лекции (F09). */

import { PASS_PERCENT } from "./lecture-state.js?v=0.184";
import { plural } from "./util.js?v=0.184";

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

/* Шаг, который мешает разблокировке: порядок = порядок модулей лекции. */
export const lockStep = (prev) => {
  if (!prev || prev.complete) return null;
  if (!prev.read) return { kind: "read", text: "осталось прочитать конспект" };
  const topics = topicsOf(prev);
  const practice = practiceOf(prev);
  const exam = examOf(prev);
  const passed = topics.filter((topic) => topic.passed).length;
  if (!prev.allTopics) {
    return { kind: "topics", text: `осталось пройти темы ${passed} из ${topics.length}` };
  }
  if (!exam.passed) {
    return {
      kind: "exam",
      text: exam.best
        ? `осталось сдать экзамен — лучший ${exam.best}%, порог ${PASS_PERCENT}%`
        : `осталось сдать экзамен — порог ${PASS_PERCENT}%`,
    };
  }
  if (Number(practice.total) > 0 && !practice.done) {
    return {
      kind: "practice",
      text: `осталось решить задачи практики ${practice.solved} из ${practice.total}`,
    };
  }
  return null; // prev.complete — баннер не нужен
};

/* Маршрут: всегда 3 пункта. done — шаг выполнен; now — первый невыполненный
   у открытой лекции (у закрытой — только конспект, он читается всегда);
   next — остальные. */
const buildRoute = ({ lecture, unlocked, passed, total, exam }) => {
  const done = [Boolean(lecture.read), Boolean(lecture.allTopics), Boolean(exam.passed)];
  const firstOpen = done.findIndex((value) => !value);
  const stateAt = (index) => {
    if (done[index]) return "done";
    if (unlocked) return index === firstOpen ? "now" : "next";
    return index === 0 && !lecture.read ? "now" : "next";
  };
  const items = [
    { label: "конспект", state: stateAt(0) },
    { label: `темы ${passed} / ${total}`, state: stateAt(1) },
    { label: "экзамен", state: stateAt(2) },
  ];
  const readWord = lecture.read ? "прочитан" : "не прочитан";
  const topicsWord = unlocked ? `темы ${passed} из ${total}` : `темы ${passed} из ${total} закрыты`;
  const examWord = exam.passed ? "экзамен сдан" : unlocked ? "экзамен не сдан" : "экзамен закрыт";
  return {
    items,
    aria: `Маршрут: конспект ${readWord} · ${topicsWord} · ${examWord}`,
  };
};

const buildSummaryRow = ({ lecture, content }) => {
  const read = Boolean(lecture.read);
  const readMinutes = content && Number(content.readMinutes) ? Number(content.readMinutes) : 0;
  const first = content && Array.isArray(content.summary) ? content.summary[0] : null;
  return {
    read,
    counter: read ? "прочитано" : readMinutes ? `${readMinutes} мин` : "читать",
    title: "Коротко о главном",
    sub: first && first.text ? first.text : "",
    cta: read ? "Открыть конспект →" : "Открыть и прочитать →",
    action: "open-summary",
    lecture: lecture.id,
  };
};

const buildTopics = ({ lecture, prev, unlocked }) => {
  const topics = topicsOf(lecture);
  const passed = passedTopics(lecture);
  const lockLecture = prev && Number.isInteger(Number(prev.id)) ? Number(prev.id) + 1 : Number(lecture.id);
  return {
    passed,
    total: topics.length,
    note: unlocked ? `Пройди каждую тему на ${PASS_PERCENT}% — тогда откроется экзамен.` : "",
    rows: topics.map((topic) => {
      if (!unlocked) {
        return {
          id: topic.id,
          title: topic.title,
          lecture: lecture.id,
          state: "locked",
          meta: `откроется после лекции ${lockLecture}`,
          right: "закрыто",
          action: "lecture-lock",
        };
      }
      const best = topic.best === undefined ? null : topic.best;
      return {
        id: topic.id,
        title: topic.title,
        lecture: lecture.id,
        state: topic.passed ? "done" : "open",
        meta: topic.passed
          ? `${best === null ? PASS_PERCENT : best}% · порог ${PASS_PERCENT}%`
          : best === null
            ? `не начато · порог ${PASS_PERCENT}%`
            : `${best}% · порог ${PASS_PERCENT}%`,
        right: topic.passed ? "готово" : "пройти →",
        action: "start",
      };
    }),
  };
};

const buildPractice = ({ lecture, prev, unlocked }) => {
  const practice = practiceOf(lecture);
  const total = Number(practice.total) || 0;
  const solved = Number(practice.solved) || 0;
  const lockLecture = prev && Number.isInteger(Number(prev.id)) ? Number(prev.id) + 1 : Number(lecture.id);
  if (total === 0) {
    return {
      mode: "none",
      counter: null,
      note: "Для этой лекции практика не предусмотрена.",
      total: 0,
      solved: 0,
    };
  }
  if (!unlocked) {
    return {
      mode: "locked",
      counter: `0 / ${total}`,
      title: "Задачи по лекции",
      meta: `откроется после лекции ${lockLecture}`,
      right: "закрыто",
      action: "lecture-lock",
      total,
      solved,
    };
  }
  return {
    mode: "active",
    counter: `${solved} / ${total}`,
    title: "Задачи по лекции",
    meta: `${total} ${pluralTask(total)} · проверка кода`,
    right: "→",
    action: "open-lecture-practice",
    bar: Math.round((solved / total) * 100),
    total,
    solved,
  };
};

const buildExam = ({ lecture, prev, unlocked, passed, total }) => {
  const exam = examOf(lecture);
  const kicker = `Экзамен · 20 вопросов · ${PASS_PERCENT}%`;
  const lockLecture = prev && Number.isInteger(Number(prev.id)) ? Number(prev.id) + 1 : Number(lecture.id);
  if (!unlocked) {
    return {
      mode: "locked-by-lecture",
      kicker,
      text: `Откроется после лекции ${lockLecture}`,
      now: "",
      button: "Экзамен закрыт",
      action: "lecture-lock",
      lock: "lecture",
      variant: null,
    };
  }
  if (!lecture.read || !lecture.allTopics) {
    return {
      mode: "locked-by-data",
      kicker,
      text: `Откроется, когда все темы будут на ${PASS_PERCENT}% и конспект прочитан.`,
      now: `Сейчас: конспект ${lecture.read ? "прочитан" : "не прочитан"}, темы ${passed} из ${total} на пороге, ${
        exam.best ? `лучший результат — ${exam.best}%` : "экзамена ещё не было"
      }.`,
      button: "Экзамен закрыт",
      action: "lecture-lock",
      lock: "exam",
      variant: null,
    };
  }
  if (exam.passed) {
    return {
      mode: "passed",
      kicker,
      text: `Пройден · ${exam.best}%`,
      now: "",
      button: "Пересдать",
      action: "lecture-exam",
      lock: null,
      variant: "secondary",
    };
  }
  return {
    mode: "available",
    kicker,
    text: exam.best ? `Лучший ${exam.best}% · порог ${PASS_PERCENT}%` : "",
    now: "",
    button: "Начать экзамен",
    action: "lecture-exam",
    lock: null,
    variant: "primary",
  };
};

const buildNext = ({ lecture, block, next }) => {
  if (!lecture.complete) return null;
  if (next && Number(next.id) <= 3) {
    return { label: `Дальше: ${next.title} →`, action: "open-lecture", lecture: Number(next.id) };
  }
  if (block && block.unlocked) {
    return {
      label: `Дальше: ${block.title} →`,
      action: "open-practice-block",
      block: block.id,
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
} = {}) => {
  if (!lecture) return null;
  const topics = topicsOf(lecture);
  const practice = practiceOf(lecture);
  const exam = examOf(lecture);
  const unlocked = Boolean(lecture.unlocked);
  const passed = passedTopics(lecture);
  const step = unlocked ? null : lockStep(prev);
  const modules = Number(practice.total) > 0 ? "Темы, экзамен и практика" : "Темы и экзамен";
  const lock =
    step && prev
      ? {
          title: `Лекция ${Number(lecture.id) + 1} закрыта`,
          text: `Конспект доступен. ${modules} откроются, когда закроешь лекцию ${Number(
            prev.id
          ) + 1}: ${step.text}.`,
          modules,
          step,
          prevId: Number(prev.id),
        }
      : null;
  const readMinutes = content && Number(content.readMinutes) ? Number(content.readMinutes) : 0;

  return {
    lecture,
    prev,
    id: lecture.id,
    kicker: `Лекция ${Number(lecture.id) + 1}`,
    title: lecture.title,
    lead: content && content.description ? content.description : "",
    statusKey: lectureStatusKey(lecture),
    status: LECTURE_STATUS[lectureStatusKey(lecture)],
    stat: {
      topics: topics.length,
      readMinutes,
      topicsLabel: `${topics.length} ${pluralTopic(topics.length)}`,
    },
    route: buildRoute({ lecture, unlocked, passed, total: topics.length, exam }),
    lock,
    summary: buildSummaryRow({ lecture, content }),
    topics: buildTopics({ lecture, prev, unlocked }),
    practice: buildPractice({ lecture, prev, unlocked }),
    exam: buildExam({ lecture, prev, unlocked, passed, total: topics.length }),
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
  const rows = [
    {
      done: Boolean(prev.read),
      label: "конспект",
      value: prev.read ? "прочитан" : "не прочитан",
    },
    { done: Boolean(prev.allTopics), label: "темы", value: `${passed} из ${topics.length}` },
    {
      done: Boolean(exam.passed),
      label: "экзамен",
      value: exam.best ? `${exam.best}% · порог ${PASS_PERCENT}%` : `не сдан · порог ${PASS_PERCENT}%`,
    },
  ];
  if (Number(practice.total) > 0) {
    rows.push({
      done: Boolean(practice.done),
      label: "практика",
      value: `${practice.solved} из ${practice.total}`,
    });
  }
  return {
    title: `Лекция ${Number(lecture.id) + 1} закрыта`,
    lead: `Откроется, когда закроешь лекцию ${Number(prev.id) + 1}. Осталось:`,
    rows,
    primary: { label: `К лекции ${Number(prev.id) + 1} →`, lecture: Number(prev.id) },
    secondary: { label: "Понятно" },
  };
};

export const examLockSheet = ({ model } = {}) => {
  if (!model || !model.lecture) return null;
  const lecture = model.lecture;
  const topics = topicsOf(lecture);
  const passed = topics.filter((topic) => topic.passed).length;
  return {
    title: "Экзамен закрыт",
    lead: `Откроется, когда все темы будут на ${PASS_PERCENT}% и конспект прочитан.`,
    rows: [
      {
        done: Boolean(lecture.read),
        label: "конспект",
        value: lecture.read ? "прочитан" : "не прочитан",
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

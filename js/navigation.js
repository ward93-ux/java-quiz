/* Чистые контексты навигации: что показать в шапке и какой экран вернуть. */

import { courseLecture, uiLectureId } from "./course-manifest.js?v=0.308";
import { practiceLectureIds } from "./course-graph.js?v=0.308";
import { blockById } from "./practice-blocks.js?v=0.308";
import { EXPLANATION_SETS } from "./explanation-content.js?v=0.308";
import { EXPLANATION_CODE_SETS } from "./explanation-code-content.js?v=0.308";
import { EXPLANATION_PHRASE_SETS } from "./explanation-phrase-content.js?v=0.308";
import { explanationPhraseModeTitle } from "./explanation-phrase-state.js?v=0.308";
import { explanationSection } from "./explanation-hub.js?v=0.308";

const lectureTitle = (id) => {
  const content = courseLecture(id);
  return content ? content.title : "";
};

const lectureLabel = (id) => {
  const title = lectureTitle(id);
  const ui = uiLectureId(id);
  return `Лекция ${ui === null ? "" : ui}${title ? ` · ${title}` : ""}`.trim();
};

/* UI-номер для подписей: единственная конвертация id → id + 1. */
const uiLectureNumber = (id) => {
  const ui = uiLectureId(id);
  return ui === null ? Number(id) + 1 : ui;
};

/* ---------- Хаб практики (#85): чистые правила контекста и истории ----------
   Экран один, контекстов два. Все значения нормализуются здесь, чтобы
   popstate/reload и обработчики кликов не расходились:
   filter — "all" | "unresolved" | "review";
   lecture — 0-based id лекции, у которой есть задачи (2, 3, 4, 5, 6), иначе null;
   parent — "home" | "lecture", иначе null. */

/* id лекций с практикой — из графа курса (#137), 0-based. */
const PRACTICE_LECTURES = new Set(practiceLectureIds());

export const PRACTICE_FILTERS = ["all", "unresolved", "review"];
export const PRACTICE_PARENTS = ["home", "lecture"];

export const normalizePracticeFilter = (value) =>
  PRACTICE_FILTERS.includes(value) ? value : "all";

export const normalizePracticeParent = (value) =>
  PRACTICE_PARENTS.includes(value) ? value : null;

/* id лекции — как в LECTURES (0-based). Валиден только id лекции с задачами
   практики; UI-номер на экране получается через course-manifest.uiLectureId. */
export const normalizePracticeLecture = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const id = Number(value);
  if (!Number.isInteger(id) || id < 0) return null;
  return PRACTICE_LECTURES.has(id) ? id : null;
};

/* Родитель контекста: явный аргумент важнее сохранённого, сохранённый —
   важнее экрана-источника. С дока «Практика» родитель — главная. */
export const practiceParentFor = ({ source = null, explicit = null, previous = null } = {}) => {
  if (PRACTICE_PARENTS.includes(explicit)) return explicit;
  if (PRACTICE_PARENTS.includes(previous)) return previous;
  return source === "lecture" ? "lecture" : "home";
};

/* Повторный вход в уже открытую практику не плодит записи истории. */
export const practiceEntryMethod = (currentScreen) =>
  currentScreen === "practice" ? "replaceState" : "pushState";

/* Двойной тап по строке задачи: второй вызов при уже открытом экране задачи
   игнорируется — одна запись истории и одна запись practice-last (AC-30). */
export const canOpenPracticeTask = (state, taskId) =>
  Boolean(state) && Boolean(taskId) && state.screen !== "task";

/* Запись истории текущего хаба: контекст + фильтр + родитель. */
export const practiceHistoryEntry = ({
  practiceLecture = null,
  practiceFilter = "all",
  practiceParent = null,
} = {}) => ({
  screen: "practice",
  lecture: normalizePracticeLecture(practiceLecture),
  filter: normalizePracticeFilter(practiceFilter),
  parent: normalizePracticeParent(practiceParent),
});

/* Восстановление хаба из history.state (popstate/reload): неизвестные
   lecture/filter/parent нормализуются, changed говорит, нужен ли replaceState. */
export const practiceHistoryContext = (historyState = {}) => {
  const source = historyState && typeof historyState === "object" ? historyState : {};
  const lecture = normalizePracticeLecture(source.lecture);
  const filter = normalizePracticeFilter(source.filter);
  const parent = normalizePracticeParent(source.parent);
  return {
    screen: "practice",
    lecture,
    filter,
    parent,
    changed:
      source.screen !== "practice" ||
      source.lecture !== lecture ||
      source.filter !== filter ||
      source.parent !== parent,
  };
};

export const navigationContext = (state) => {
  if (state.screen === "lecture") {
    const lectureId = Number(state.lectureId);
    const valid = Number.isInteger(lectureId);
    return {
      kind: "lecture",
      text: valid ? lectureLabel(lectureId) : "Лекция",
      /* v0.191: на 320 подпись сокращается до «Лекция N» (AC-10). */
      shortText: valid ? `Лекция ${uiLectureNumber(lectureId)}` : "Лекция",
      aria: "Вернуться на главную",
    };
  }

  if (state.screen === "theory") {
    const lectureId = Number(state.theoryLectureId ?? state.lectureId);
    const valid = Number.isInteger(lectureId);
    return {
      kind: "theory",
      text: valid ? `Теория · Лекция ${uiLectureNumber(lectureId)}` : "Теория",
      shortText: valid ? `Теория · Лекция ${uiLectureNumber(lectureId)}` : "Теория",
      aria: valid ? `Вернуться к лекции ${uiLectureNumber(lectureId)}` : "Вернуться к лекции",
    };
  }

  if (state.screen === "summary") {
    return {
      kind: "summary",
      text: `Конспект · Лекция ${uiLectureNumber(state.lectureId)}`,
      aria: `Вернуться к лекции ${uiLectureNumber(state.lectureId)}`,
    };
  }

  if (state.screen === "practice" && state.practiceLecture !== null && state.practiceLecture !== undefined) {
    return {
      kind: "practice-lecture",
      text: `Практика · Лекция ${uiLectureNumber(state.practiceLecture)}`,
      /* C2/AC-19: подпись возврата зависит от входа — лекция или главная. */
      aria:
        state.practiceParent === "home"
          ? "Вернуться на главную"
          : "Вернуться к лекции",
    };
  }

  /* #71: у квиза и результата всегда есть контекст (всегда видимый ←).
     Приоритет подписи — ТЗ 3.7: экзамен → лекция → title без лекции. */
  if (state.screen === "quiz") {
    const examLecture = state.examLecture;
    const topicLecture = state.quizLecture;
    if (state.mode === "exam") {
      return {
        kind: "quiz",
        text:
          examLecture !== null && examLecture !== undefined
            ? `Экзамен · Лекция ${uiLectureNumber(examLecture)}`
            : state.title || "Экзамен",
        aria: "Выйти из квиза",
      };
    }
    return {
      kind: "quiz",
      text:
        topicLecture !== null && topicLecture !== undefined
          ? lectureLabel(topicLecture)
          : state.title || "Все темы подряд",
      aria: "Выйти из квиза",
    };
  }

  if (state.screen === "result") {
    const examLecture = state.examLecture;
    const topicLecture = state.quizLecture;
    let text;
    if (state.mode === "exam") {
      text =
        examLecture !== null && examLecture !== undefined
          ? `Экзамен · Лекция ${uiLectureNumber(examLecture)}`
          : state.title || "Экзамен";
    } else if (topicLecture !== null && topicLecture !== undefined) {
      text = `Лекция ${uiLectureNumber(topicLecture)} · результат`;
    } else {
      text = `${state.title || "Все темы подряд"} · результат`;
    }
    return {
      kind: "result",
      text,
      aria: "Вернуться из результата",
    };
  }

  if (state.screen === "block") {
    const block = blockById(state.practiceBlock);
    return {
      kind: "block",
      text: block ? `Практика · ${block.title}` : "Практика",
      aria: "Вернуться на главную",
    };
  }

  if (state.screen === "task") {
    if (state.returnBlock) {
      const block = blockById(state.returnBlock);
      return {
        kind: "task-block",
        text: block ? `Задача · ${block.title}` : "Задача · Первая практика",
        aria: block ? "Вернуться к «Первой практике»" : "Вернуться к практике",
      };
    }
    if (state.returnLecture !== null && state.returnLecture !== undefined) {
      return {
        kind: "task-lecture",
        text: `Задача · ${lectureLabel(state.returnLecture)}`,
        aria: `Вернуться к лекции ${uiLectureNumber(state.returnLecture)}`,
      };
    }
    return {
      kind: "task-practice",
      text: "Практика",
      aria: "Вернуться к практике",
    };
  }

  if (state.screen === "explanation-section") {
    const section = explanationSection(state.explanationSection);
    return {
      kind: "explanation-section",
      text: section ? `Разбор · ${section.title}` : "Разбор",
      aria: "Вернуться в разбор",
    };
  }

  if (state.screen === "explanation-mixed-session") {
    return {
      kind: "explanation-mixed-session",
      text: "Разбор · Смешанная тренировка",
      aria: "Вернуться в разбор",
    };
  }

  if (state.screen === "explanation-srs-session") {
    return {
      kind: "explanation-srs-session",
      text: "Разбор · Повторение",
      aria: "Вернуться в разбор",
    };
  }

  if (state.screen === "explanation-session") {
    const set = EXPLANATION_SETS.find((item) => item.id === state.explanationSet);
    return {
      kind: "explanation-session",
      text: `Термины · ${state.explanationSet === "all" ? "Все термины" : set ? set.title : "Набор"}`,
      aria: "Вернуться к терминам",
    };
  }

  if (state.screen === "explanation-code-session") {
    const set = EXPLANATION_CODE_SETS.find((item) => item.id === state.explanationCodeSet);
    return {
      kind: "explanation-code-session",
      text: state.explanationCodeVariant === "lines"
        ? `Код по строкам · ${set ? set.title : "сессия"}`
        : `Код · ${set ? set.title : "Сессия"}`,
      aria: "Вернуться к разбору кода",
    };
  }

  if (state.screen === "explanation-phrase-session") {
    const set = EXPLANATION_PHRASE_SETS.find((item) => item.id === state.explanationPhraseSet);
    const mode = explanationPhraseModeTitle(state.explanationPhraseMode);
    return {
      kind: "explanation-phrase-session",
      text: `Фразы · ${mode}`,
      aria: `Вернуться к фразам${set ? `: ${set.title}` : ""}`,
    };
  }

  return null;
};

/* Куда уводит ←/Escape/BackButton. Для конспекта «lecture» — только фолбэк:
   родителя выбирает returnFromSummary по записи истории (F05). */
export const backDestination = (state) => {
  if (!state) return null;
  if (state.screen === "lecture") return "home";
  if (state.screen === "summary") return "lecture";
  if (state.screen === "theory") return "lecture";
  return null;
};

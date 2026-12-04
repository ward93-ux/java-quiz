/* Чистые контексты навигации: что показать в шапке и какой экран вернуть. */

import { LECTURES } from "./lectures.js?v=0.160";
import { blockById } from "./practice-blocks.js?v=0.160";
import { EXPLANATION_SETS } from "./explanation-content.js?v=0.160";
import { EXPLANATION_CODE_SETS } from "./explanation-code-content.js?v=0.160";
import { EXPLANATION_PHRASE_SETS } from "./explanation-phrase-content.js?v=0.160";
import { explanationPhraseModeTitle } from "./explanation-phrase-state.js?v=0.160";
import { explanationSection } from "./explanation-hub.js?v=0.160";

const lectureTitle = (id) => {
  const content = LECTURES.find((item) => item.id === Number(id));
  return content ? content.title : "";
};

const lectureLabel = (id) => {
  const title = lectureTitle(id);
  return `Лекция ${Number(id) + 1}${title ? ` · ${title}` : ""}`;
};

export const navigationContext = (state) => {
  if (state.screen === "lecture") {
    return {
      kind: "lecture",
      text: lectureLabel(state.lectureId),
      aria: "Вернуться к лекциям",
    };
  }

  if (state.screen === "summary") {
    return {
      kind: "summary",
      text: `Конспект · Лекция ${Number(state.lectureId) + 1}`,
      aria: `Вернуться к лекции ${Number(state.lectureId) + 1}`,
    };
  }

  if (state.screen === "practice" && state.practiceLecture !== null && state.practiceLecture !== undefined) {
    return {
      kind: "practice-lecture",
      text: `Практика · Лекция ${Number(state.practiceLecture) + 1}`,
      aria: "Вернуться к лекции",
    };
  }

  if (state.screen === "quiz") {
    const examLecture = state.examLecture;
    const topicLecture = state.quizLecture;
    const id = examLecture !== null && examLecture !== undefined ? examLecture : topicLecture;
    if (id !== null && id !== undefined) {
      return {
        kind: "quiz",
        text: state.mode === "exam" ? `Экзамен · Лекция ${Number(id) + 1}` : lectureLabel(id),
        aria: "Выйти из квиза",
      };
    }
    return null;
  }

  if (state.screen === "result") {
    const examLecture = state.examLecture;
    const topicLecture = state.quizLecture;
    const id = examLecture !== null && examLecture !== undefined ? examLecture : topicLecture;
    if (id !== null && id !== undefined) {
      return {
        kind: "result",
        text: state.mode === "exam" ? `Экзамен · Лекция ${Number(id) + 1}` : `Лекция ${Number(id) + 1} · результат`,
        aria: "Вернуться из результата",
      };
    }
    return null;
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
        aria: `Вернуться к лекции ${Number(state.returnLecture) + 1}`,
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

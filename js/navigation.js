/* Чистые контексты навигации: что показать в шапке и какой экран вернуть. */

import { LECTURES } from "./lectures.js?v=0.131";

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

  if (state.screen === "task") {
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

  return null;
};

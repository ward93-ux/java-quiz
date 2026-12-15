/* Контракт курса: порядок лекций и единственное место конвертации
   внутреннего lectureId (0-based) ↔ UI-номера (1-based).
   LECTURES — источник порядка и названий лекций. Манифест не хранит прогресс
   и не меняет storage.

   Срезы/счётчики курса (темы, вопросы, теория, практика, courseStats) —
   в course-graph.js. */

import { LECTURES } from "./lectures.js?v=0.311";

export const COURSE_LECTURES = LECTURES.map((lecture) => ({
  id: Number(lecture.id),
  uiId: Number(lecture.id) + 1,
  title: lecture.title,
}));

const byId = new Map(COURSE_LECTURES.map((lecture) => [lecture.id, lecture]));

export const courseLecture = (id) => byId.get(Number(id)) || null;

export const nextLectureId = (id) => {
  const index = COURSE_LECTURES.findIndex((lecture) => lecture.id === Number(id));
  return index >= 0 && index < COURSE_LECTURES.length - 1
    ? COURSE_LECTURES[index + 1].id
    : null;
};

export const previousLectureId = (id) => {
  const index = COURSE_LECTURES.findIndex((lecture) => lecture.id === Number(id));
  return index > 0 ? COURSE_LECTURES[index - 1].id : null;
};

/* Внутренний lectureId (0-based) → UI-номер (1-based). Мусор → null. */
export const uiLectureId = (lectureId) => {
  if (lectureId === null || lectureId === undefined || lectureId === "") return null;
  const id = Number(lectureId);
  return Number.isInteger(id) && id >= 0 ? id + 1 : null;
};

/* UI-номер (1-based) → внутренний lectureId (0-based). Мусор → null. */
export const lectureIdFromUi = (uiId) => {
  if (uiId === null || uiId === undefined || uiId === "") return null;
  const ui = Number(uiId);
  return Number.isInteger(ui) && ui >= 1 ? ui - 1 : null;
};

/* Совместимый алиас прежнего имени: UI-номер лекции → внутренний lectureId
   практики (0-based). */
export const practiceLectureForUi = lectureIdFromUi;

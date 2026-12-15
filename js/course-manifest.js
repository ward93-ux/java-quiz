/* Контракт курса: единственное место, где лекции и их практика сходятся.
   LECTURES — источник порядка и названий лекций; practice-state — правила
   номера практики. Манифест не хранит прогресс и не меняет storage. */

import { LECTURES } from "./lectures.js?v=0.304";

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

/* Внутренний номер практики для UI-лекции: теперь UI = внутренний.
   Возвращает null для неизвестной лекции. */
export const practiceLectureForUi = (uiId) => {
  const number = Number(uiId);
  return Number.isInteger(number) && number > 0 ? number : null;
};

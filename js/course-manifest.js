/* Контракт курса: единственное место, где лекции и их практика сходятся.
   LECTURES — источник порядка и названий лекций; practice-state — правила
   номера практики. Манифест не хранит прогресс и не меняет storage. */

import { LECTURES } from "./lectures.js?v=0.283";
import { PRACTICE_TASKS } from "./practice.js?v=0.283";
import { PRACTICE_BLOCKS } from "./practice-blocks.js?v=0.283";
import {
  practiceLectureUi,
  practiceTaskLecture,
} from "./practice-state.js?v=0.283";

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

/* Внутренний номер практики для UI-лекции: 8 — «Условия и циклы» (9 в данных).
   Возвращает null для неизвестной лекции. */
export const practiceLectureForUi = (uiId) => {
  const number = Number(uiId);
  return number === 8 ? 9 : Number.isInteger(number) && number > 0 ? number : null;
};

/* Проверка контента перед добавлением лекций 5–8.
   Ошибки возвращаются строками, тест обязан получить пустой массив. */
export const courseValidation = ({
  lectures = COURSE_LECTURES,
  tasks = PRACTICE_TASKS,
  blocks = PRACTICE_BLOCKS,
} = {}) => {
  const errors = [];
  const lectureIds = new Set();
  for (const lecture of lectures) {
    if (!Number.isInteger(lecture.id) || lecture.id < 0) errors.push(`lecture id: ${lecture}`);
    if (lectureIds.has(lecture.id)) errors.push(`дубль лекции: ${lecture.id}`);
    lectureIds.add(lecture.id);
    if (!lecture.title) errors.push(`пустое название: ${lecture.id}`);
  }

  /* Один UI-номер = один внутренний номер. Иначе lecture: 8 и lecture: 9
     дадут две секции «Лекция 8». */
  const internalByUi = new Map();
  const taskIds = new Set();
  for (const task of tasks) {
    if (taskIds.has(task.id)) errors.push(`дубль задачи: ${task.id}`);
    taskIds.add(task.id);
    const internal = practiceTaskLecture(task);
    if (internal === null) continue;
    const ui = practiceLectureUi(internal);
    if (internalByUi.has(ui) && internalByUi.get(ui) !== internal) {
      errors.push(`две практики на UI-лекцию ${ui}: ${internalByUi.get(ui)} и ${internal}`);
    }
    internalByUi.set(ui, internal);
  }

  const blockIds = new Set();
  for (const block of blocks) {
    if (blockIds.has(block.id)) errors.push(`дубль блока: ${block.id}`);
    blockIds.add(block.id);
    if (!lectureIds.has(Number(block.afterLectureId))) {
      errors.push(`блок ${block.id} после неизвестной лекции ${block.afterLectureId}`);
    }
  }
  return errors;
};

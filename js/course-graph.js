/* Канонический граф курса (#137): единственное место, где контентные модули
   сходятся в производные срезы и счётчики. Ничего не хранит, не читает DOM и
   storage, не меняет контент.

   Источники (единственные ручные правки):
   - lectures.js — лекции, порядок, блоки summary;
   - data.js     — темы и банк вопросов (LESSONS вычисляется из LECTURES);
   - theory-cards.js — карточки теории;
   - practice.js — лекционная практика (поле lectureId, 0-based id лекции);
   - practice-blocks.js — блоки практики (afterLectureId/unlock.lectureId, 0-based).

   Нумерация: наружу (в UI) отдаётся номер лекции id + 1, но только на границе
   отображения через course-manifest.js (uiLectureId/lectureIdFromUi). Внутри
   всего приложения используется lectureId 0-based. */

import { LECTURES } from "./lectures.js?v=0.307";
import { TOPICS } from "./data.js?v=0.307";
import { THEORY } from "./theory-cards.js?v=0.307";
import { PRACTICE_TASKS } from "./practice.js?v=0.307";
import { PRACTICE_BLOCKS } from "./practice-blocks.js?v=0.307";

const lectureIdOf = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const id = Number(value);
  return Number.isInteger(id) && id >= 0 ? id : null;
};

/* Внутренний id лекции задачи практики (0-based) или null (задачи блоков). */
export const taskLectureId = (task) => {
  if (!task) return null;
  return lectureIdOf(task.lectureId);
};

/* ---------- Срезы графа по лекции ---------- */

export const topicsByLecture = (lectureId, topics = TOPICS) => {
  const id = lectureIdOf(lectureId);
  if (id === null) return [];
  const list = Array.isArray(topics) ? topics : [];
  return list.filter((topic) => Number(topic?.lesson) === id);
};

export const questionsByLecture = (lectureId, topics = TOPICS) => {
  const id = lectureIdOf(lectureId);
  if (id === null) return [];
  return topicsByLecture(id, topics).flatMap((topic) =>
    (Array.isArray(topic.questions) ? topic.questions : []).map((question) => ({
      ...question,
      topicId: topic.id,
      topicTitle: topic.title,
    }))
  );
};

export const theoryByLecture = (lectureId, theory = THEORY) => {
  const id = lectureIdOf(lectureId);
  if (id === null || !theory || typeof theory !== "object") return null;
  const deck = theory[id];
  return deck && Array.isArray(deck.cards) ? deck : null;
};

export const practiceByLecture = (lectureId, tasks = PRACTICE_TASKS) => {
  const id = lectureIdOf(lectureId);
  if (id === null) return [];
  const list = Array.isArray(tasks) ? tasks : [];
  return list.filter((task) => taskLectureId(task) === id);
};

/* Синоним для существующих вызовов: практика лекции строго по lectureId. */
export const practiceForLecture = practiceByLecture;

/* Упорядоченный список id лекций, у которых есть практика. */
export const practiceLectureIds = (tasks = PRACTICE_TASKS) =>
  [...new Set((Array.isArray(tasks) ? tasks : []).map(taskLectureId).filter((id) => id !== null))].sort(
    (a, b) => a - b
  );

export const hasPracticeForLecture = (lectureId, tasks = PRACTICE_TASKS) =>
  practiceByLecture(lectureId, tasks).length > 0;

export const questionsTotal = (topics = TOPICS) =>
  (Array.isArray(topics) ? topics : []).reduce(
    (sum, topic) => sum + (Array.isArray(topic?.questions) ? topic.questions.length : 0),
    0
  );

/* ---------- Счётчики курса ---------- */

const significantLines = (code) =>
  String(code ?? "")
    .split("\n")
    .filter((line) => line.trim().length > 0).length;

/* Единая статистика для home, отчётов, тестов и генератора фида.
   Можно передать свои наборы (фикстуры); по умолчанию — реальный курс. */
export const courseStats = ({
  lectures = LECTURES,
  topics = TOPICS,
  theory = THEORY,
  practice = PRACTICE_TASKS,
  blocks = PRACTICE_BLOCKS,
} = {}) => {
  const lectureList = Array.isArray(lectures) ? lectures : [];
  const topicList = Array.isArray(topics) ? topics : [];
  const theoryMap = theory && typeof theory === "object" ? theory : {};
  const taskList = Array.isArray(practice) ? practice : [];
  const blockList = Array.isArray(blocks) ? blocks : [];

  const lectureIds = lectureList.map((lecture) => Number(lecture.id));
  const maxId = lectureIds.length ? Math.max(...lectureIds) : -1;
  const size = maxId + 1;
  const questionsByLecture = Array.from({ length: Math.max(size, 0) }, () => 0);
  const tasksByLecture = Array.from({ length: Math.max(size, 0) }, () => 0);

  let questions = 0;
  let codeQuestions = 0;
  for (const topic of topicList) {
    const list = Array.isArray(topic?.questions) ? topic.questions : [];
    questions += list.length;
    const lesson = Number(topic?.lesson);
    if (Number.isInteger(lesson) && lesson >= 0 && lesson < questionsByLecture.length) {
      questionsByLecture[lesson] += list.length;
    }
    for (const question of list) {
      if (typeof question?.code === "string" && question.code.trim()) codeQuestions += 1;
    }
  }

  let contentBlocks = 0;
  for (const lecture of lectureList) {
    contentBlocks += Array.isArray(lecture?.summary) ? lecture.summary.length : 0;
  }

  const cardsByType = { choice: 0, gap: 0, output: 0, bug: 0, readOnly: 0 };
  let cards = 0;
  for (const deck of Object.values(theoryMap)) {
    const list = Array.isArray(deck?.cards) ? deck.cards : [];
    for (const card of list) {
      cards += 1;
      if (!card || card.check === null || card.check === undefined) {
        cardsByType.readOnly += 1;
        continue;
      }
      const type = String(card.check.type ?? "unknown");
      cardsByType[type] = (cardsByType[type] || 0) + 1;
    }
  }

  let lines = 0;
  for (const task of taskList) {
    const id = taskLectureId(task);
    if (id !== null) {
      if (id < tasksByLecture.length) tasksByLecture[id] += 1;
    }
    lines += significantLines(task?.starter) + significantLines(task?.solution);
  }

  let blockTasks = 0;
  for (const block of blockList) {
    const list = Array.isArray(block?.tasks) ? block.tasks : [];
    blockTasks += list.length;
    for (const task of list) {
      lines += significantLines(task?.starter) + significantLines(task?.solution);
    }
  }

  for (const deck of Object.values(theoryMap)) {
    const list = Array.isArray(deck?.cards) ? deck.cards : [];
    for (const card of list) {
      if (card?.check?.code) lines += significantLines(card.check.code);
    }
  }
  for (const topic of topicList) {
    const list = Array.isArray(topic?.questions) ? topic.questions : [];
    for (const question of list) {
      if (question?.code) lines += significantLines(question.code);
    }
  }

  return {
    lectures: lectureList.length,
    topics: topicList.length,
    topicIds: topicList.map((topic) => topic.id),
    questions,
    codeQuestions,
    questionsByLecture,
    blocks: contentBlocks,
    cards,
    cardsByType,
    practice: taskList.length,
    blockTasks,
    allPractice: taskList.length + blockTasks,
    tasksByLecture,
    practiceLectureIds: practiceLectureIds(taskList),
    lines,
  };
};

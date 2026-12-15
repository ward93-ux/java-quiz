/* Обёртка над каноническим графом курса (#137): числа считает courseStats,
   тесты не держат собственных копий контента. */

const { courseStats } = await import("../js/course-graph.js");

const stats = courseStats();

export const LECTURES_TOTAL = stats.lectures;
export const TOPICS_TOTAL = stats.topics;
export const QUESTIONS_TOTAL = stats.questions;
export const PRACTICE_TOTAL = stats.practice;
export const BLOCK_TASKS_TOTAL = stats.blockTasks;
export const ALL_PRACTICE_TOTAL = stats.allPractice;
export const TOPIC_IDS = stats.topicIds;
export const QUESTIONS_BY_LECTURE = stats.questionsByLecture;

/* Сколько задач лекционной практики у лекции (lectureId 0-based). */
export const practiceCountForLecture = (lectureId) =>
  stats.tasksByLecture[Number(lectureId)] || 0;

/* Правила обучения: порог темы, шаги лекции, блокировки.
   Данные читаются один раз в снимок, дальше расчёт чистый. */

import { TOPICS, LESSONS } from "./data.js?v=0.140";
import { PRACTICE_TASKS } from "./practice.js?v=0.140";
import {
  loadProgress,
  loadLectureRead,
  loadExamBest,
  loadPractice,
} from "./storage.js?v=0.140";

export const PASS_PERCENT = 75;
export const GOAL_PERCENT = 75;

export const topicsForLecture = (lectureId) =>
  TOPICS.filter((topic) => topic.lesson === Number(lectureId));

export const practiceForLecture = (lectureId) =>
  PRACTICE_TASKS.filter((task) => task.lecture === Number(lectureId) + 1);

const readSnapshot = () => ({
  progress: loadProgress(),
  read: loadLectureRead(),
  exams: loadExamBest(),
  practice: loadPractice(),
});

const bestOf = (progress, topicId) => {
  const record = progress.topics[topicId];
  return record ? Number(record.best) || 0 : null;
};

export const topicPassed = (progress, topicId) =>
  (bestOf(progress, topicId) || 0) >= PASS_PERCENT;

const practiceStat = (snapshot, lectureId) => {
  const tasks = practiceForLecture(lectureId).map((task) => ({
    ...task,
    solved: Boolean(snapshot.practice[task.id] && snapshot.practice[task.id].solved),
  }));
  const solved = tasks.filter((task) => task.solved).length;
  return { tasks, solved, total: tasks.length, done: solved === tasks.length };
};

const hasProgress = (snapshot, lectureId, topics, practice, exam) =>
  topics.some((topic) => Boolean(snapshot.progress.topics[topic.id])) ||
  Boolean(exam.best) ||
  practice.solved > 0;

const lectureFrom = (snapshot, lectureId, cache) => {
  const id = Number(lectureId);
  if (cache.has(id)) return cache.get(id);

  const lesson = LESSONS.find((item) => item.id === id);
  const topics = topicsForLecture(id).map((topic) => {
    const best = bestOf(snapshot.progress, topic.id);
    return { id: topic.id, title: topic.title, best, passed: (best || 0) >= PASS_PERCENT };
  });
  const practice = practiceStat(snapshot, id);
  const examValue = Number(snapshot.exams[id]) || 0;
  const exam = { best: examValue || null, passed: examValue >= PASS_PERCENT };
  const readAt = Number(snapshot.read[id]?.readAt) || 0;
  const allTopics = topics.length > 0 && topics.every((topic) => topic.passed);
  const complete = Boolean(readAt) && allTopics && exam.passed && practice.done;
  const unlocked =
    id === 0 ||
    lectureFrom(snapshot, id - 1, cache).complete ||
    hasProgress(snapshot, id, topics, practice, exam);

  const state = {
    id,
    title: lesson ? lesson.title : `Лекция ${id + 1}`,
    topics,
    practice,
    exam,
    read: Boolean(readAt),
    readAt,
    allTopics,
    complete,
    unlocked,
  };
  cache.set(id, state);
  return state;
};

export const lectureState = (lectureId) =>
  lectureFrom(readSnapshot(), Number(lectureId), new Map());

export const lectureStates = () => {
  const snapshot = readSnapshot();
  const cache = new Map();
  return LESSONS.map((lesson) => lectureFrom(snapshot, lesson.id, cache));
};

export const completedLectures = () =>
  lectureStates().filter((lecture) => lecture.complete).length;

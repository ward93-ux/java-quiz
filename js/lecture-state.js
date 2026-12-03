/* Правила обучения: порог темы, шаги лекции, блокировки. */

import { TOPICS, LESSONS } from "./data.js?v=0.126";
import { PRACTICE_TASKS } from "./practice.js?v=0.126";
import {
  loadProgress,
  loadLectureRead,
  loadExamBest,
  loadPractice,
} from "./storage.js?v=0.126";

export const PASS_PERCENT = 75;
export const GOAL_PERCENT = 75;

export const topicsForLecture = (lectureId) =>
  TOPICS.filter((topic) => topic.lesson === Number(lectureId));

export const practiceForLecture = (lectureId) =>
  PRACTICE_TASKS.filter((task) => task.lecture === Number(lectureId) + 1);

const bestOf = (progress, topicId) => {
  const record = progress.topics[topicId];
  return record ? Number(record.best) || 0 : null;
};

export const topicPassed = (progress, topicId) =>
  (bestOf(progress, topicId) || 0) >= PASS_PERCENT;

const practiceStat = (lectureId) => {
  const tasks = practiceForLecture(lectureId);
  const saved = loadPractice();
  const withState = tasks.map((task) => ({ ...task, solved: Boolean(saved[task.id] && saved[task.id].solved) }));
  const solved = withState.filter((task) => task.solved).length;
  return { tasks: withState, solved, total: withState.length, done: solved === withState.length };
};

const lectureReadAt = (lectureId) => Number(loadLectureRead()[lectureId]?.readAt) || 0;

const lectureExam = (lectureId) => {
  const value = Number(loadExamBest()[lectureId]) || 0;
  return { best: value || null, passed: value >= PASS_PERCENT };
};

const hasProgressInLecture = (lectureId, topics, practice, exam) =>
  topics.some((topic) => Boolean(loadProgress().topics[topic.id])) ||
  Boolean(exam.best) ||
  practice.solved > 0;

export const lectureState = (lectureId) => {
  const id = Number(lectureId);
  const lesson = LESSONS.find((item) => item.id === id);
  const progress = loadProgress();
  const topics = topicsForLecture(id).map((topic) => {
    const best = bestOf(progress, topic.id);
    return { id: topic.id, title: topic.title, best, passed: (best || 0) >= PASS_PERCENT };
  });
  const practice = practiceStat(id);
  const exam = lectureExam(id);
  const readAt = lectureReadAt(id);
  const allTopics = topics.length > 0 && topics.every((topic) => topic.passed);
  const complete = Boolean(readAt) && allTopics && exam.passed && practice.done;

  return {
    id,
    title: lesson ? lesson.title : `Лекция ${id + 1}`,
    topics,
    practice,
    exam,
    read: Boolean(readAt),
    readAt,
    allTopics,
    complete,
    unlocked:
      id === 0 ||
      lectureState(id - 1).complete ||
      hasProgressInLecture(id, topics, practice, exam),
  };
};

export const lectureStates = () => LESSONS.map((lesson) => lectureState(lesson.id));

export const completedLectures = () => lectureStates().filter((lecture) => lecture.complete).length;

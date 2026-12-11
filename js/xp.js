/* Уровень и XP (#47): XP нигде не хранится, а считается из пяти счётчиков.
   Формула и пороги — ТЗ §4.6; адаптер xpInputs() — единственное место,
   которое читает прогресс. xpFrom/levelFor остаются чистыми. */

import { BLOCK_TASKS } from "./practice-blocks.js?v=0.272";
import { PRACTICE_TASKS } from "./practice.js?v=0.272";
import { EXPLANATION_TERMS } from "./explanation-content.js?v=0.272";
import { PASS_PERCENT, lectureStates } from "./lecture-state.js?v=0.272";
import {
  loadExamBest,
  loadExplanation,
  loadPractice,
  loadSeries,
} from "./storage.js?v=0.272";

export const XP_RULES = {
  lecture: 50,
  exam: 30,
  task: 20,
  term: 5,
  day: 10,
};

export const XP_LEVEL_BASE = 100;
export const XP_LEVEL_STEP = 50;

const asCount = (value) => Math.max(0, Math.trunc(Number(value) || 0));

/* XP = 50·лекции + 30·экзамены + 20·задачи + 5·термины + 10·дни серии. */
export const xpFrom = ({
  lecturesComplete = 0,
  examsPassed = 0,
  tasksSolved = 0,
  termsMastered = 0,
  countedDays = 0,
} = {}) =>
  XP_RULES.lecture * asCount(lecturesComplete) +
  XP_RULES.exam * asCount(examsPassed) +
  XP_RULES.task * asCount(tasksSolved) +
  XP_RULES.term * asCount(termsMastered) +
  XP_RULES.day * asCount(countedDays);

/* XP до следующего уровня: 100, 150, 200, 250… (§4.6). */
export const xpToNext = (level = 1) => {
  const current = Math.max(1, Math.trunc(Number(level) || 1));
  return XP_LEVEL_BASE + XP_LEVEL_STEP * (current - 1);
};

/* Уровень 1 = 0 XP, максимума нет; 1750 → 8, 2200 → 9, 2700 → 10. */
export const levelFor = (xp = 0) => {
  let left = Math.max(0, Math.trunc(Number(xp) || 0));
  let level = 1;
  let need = xpToNext(level);
  while (left >= need) {
    left -= need;
    level += 1;
    need = xpToNext(level);
  }
  return level;
};

export const levelProgress = (xp = 0) => {
  const total = Math.max(0, Math.trunc(Number(xp) || 0));
  const level = levelFor(total);
  let spent = total;
  for (let index = 1; index < level; index += 1) spent -= xpToNext(index);
  const need = xpToNext(level);
  return {
    xp: total,
    level,
    spent,
    need,
    toNext: Math.max(0, need - spent),
  };
};

/* Повышение — только если уровень вырос; понижение тост не даёт (AC-30). */
export const leveled = (before, after) => {
  const from = Number(before) || 0;
  const to = Number(after) || 0;
  return { before: from, after: to, levelUp: to > from };
};

const solvedTasks = (practice) =>
  [...PRACTICE_TASKS, ...BLOCK_TASKS].filter((task) => practice && practice[task.id] && practice[task.id].solved === true)
    .length;

const passedExams = (exams) =>
  Object.values(exams || {}).filter((value) => Number(value) >= PASS_PERCENT).length;

const masteredTerms = (explanation) => {
  const terms = explanation && explanation.terms ? explanation.terms : {};
  return EXPLANATION_TERMS.filter((term) => {
    const record = terms[term.id];
    return record && Number(record.ok) > 0;
  }).length;
};

/* Адаптер: читает пять хранилищ и отдаёт голые числа в xpFrom. */
export const xpInputs = () => {
  const practice = loadPractice();
  const explanation = loadExplanation();
  const lectures = lectureStates();
  const series = loadSeries();
  return {
    lecturesComplete: lectures.filter((lecture) => lecture.complete).length,
    examsPassed: passedExams(loadExamBest()),
    tasksSolved: solvedTasks(practice),
    termsMastered: masteredTerms(explanation),
    countedDays: Math.max(0, Number(series.countedDays) || 0),
  };
};

export const currentXp = () => xpFrom(xpInputs());

export const currentLevel = () => levelProgress(currentXp());

export { solvedTasks, passedExams, masteredTerms };

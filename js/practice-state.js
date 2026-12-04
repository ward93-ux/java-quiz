/* Правила практических блоков и общий счётчик практики.
   Источник состояния — только контент (practice-blocks.js) и два существующих
   ключа storage: java-quiz.practice.v1 и java-quiz.exams.v1. Новых ключей,
   флагов прохождения и миграций нет: всё вычисляется из записей по id. */

import { PRACTICE_BLOCKS, blockById } from "./practice-blocks.js?v=0.152";
import { loadExamBest, loadPractice } from "./storage.js?v=0.152";

export const BLOCK_PASS_PERCENT = 75;

/* Общий счётчик набора задач: required !== false — обязательная.
   Для старых 26 задач поля required нет, поэтому все они обязательные и
   результат прежний. Необязательные не влияют на done, но видны отдельно. */
export const practiceProgress = (tasks, practiceMap) => {
  const records = practiceMap || {};
  const list = (tasks || []).map((task) => ({
    ...task,
    solved: Boolean(records[task.id] && records[task.id].solved),
  }));

  const required = list.filter((task) => task.required !== false);
  const optional = list.filter((task) => task.required === false);
  const requiredSolved = required.filter((task) => task.solved).length;
  const optionalSolved = optional.filter((task) => task.solved).length;
  const solved = list.filter((task) => task.solved).length;

  return {
    tasks: list,
    solved,
    total: list.length,
    requiredSolved,
    requiredTotal: required.length,
    optionalSolved,
    optionalTotal: optional.length,
    optionalRemaining: optional.length - optionalSolved,
    /* завершение — только по обязательным; набор без обязательных закрывается
       лишь когда решены все задачи (задел на будущие блоки). Пустой набор
       считается закрытым: так лекция без практики не ломает завершение. */
    done:
      required.length > 0
        ? requiredSolved === required.length
        : list.length === 0 || solved === list.length,
    allSolved: list.length > 0 && solved === list.length,
  };
};

const readSnapshot = () => ({
  practice: loadPractice(),
  exams: loadExamBest(),
});

const unlockedWith = (block, snapshot, chain) => {
  const unlock = block.unlock || {};
  if (unlock.kind === "exam") {
    const best = Number(snapshot.exams[unlock.lectureId]) || 0;
    return best >= (Number(unlock.percent) || BLOCK_PASS_PERCENT);
  }
  if (unlock.kind === "block") {
    /* задел на будущие практики: предыдущий блок должен быть закрыт */
    if (chain.includes(block.id)) return false;
    const previous = blockById(unlock.blockId);
    if (!previous) return false;
    const progress = practiceProgress(previous.tasks, snapshot.practice);
    return progress.done;
  }
  return false;
};

const statFrom = (block, snapshot, chain = [], preview = false) => {
  const progress = practiceProgress(block.tasks, snapshot.practice);
  const unlocked = preview || unlockedWith(block, snapshot, chain);
  /* у блока без задач нет «засчитан»: complete только при реально решённых */
  const complete = block.tasks.length > 0 && progress.done;
  const status = !unlocked
    ? "locked"
    : complete && progress.allSolved
      ? "done"
      : complete
        ? "accepted"
        : progress.solved > 0
          ? "in-progress"
          : "available";

  return {
    id: block.id,
    title: block.title,
    subtitle: block.subtitle,
    afterLectureId: block.afterLectureId,
    unlock: block.unlock,
    refresh: block.refresh || [],
    unlocked,
    preview,
    status,
    ...progress,
    complete,
    progress: progress.requiredTotal
      ? Math.round((progress.requiredSolved / progress.requiredTotal) * 100)
      : progress.allSolved
        ? 100
        : 0,
  };
};

export const blockStat = (block, snapshot = readSnapshot(), preview = false) => {
  if (!block) return null;
  return statFrom(block, snapshot, [], preview);
};

export const blockState = (id, snapshot = readSnapshot(), preview = false) =>
  blockStat(blockById(id), snapshot, preview);

export const blockStates = (snapshot = readSnapshot()) =>
  PRACTICE_BLOCKS.map((block) => statFrom(block, snapshot));

export const blockUnlocked = (block, snapshot = readSnapshot()) =>
  Boolean(block) && unlockedWith(block, snapshot, []);

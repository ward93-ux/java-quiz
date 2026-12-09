/* Числа контента для тестов: считаются из данных, а не вбиты руками.
   Добавили лекцию, тему, вопрос или задачу — тесты подстроятся сами,
   а содержательные проверки остаются в своих файлах. */

const { LECTURES } = await import("../js/lectures.js");
const { TOPICS, ALL_QUESTIONS } = await import("../js/data.js");
const { PRACTICE_TASKS } = await import("../js/practice.js");
const { PRACTICE_BLOCKS } = await import("../js/practice-blocks.js");

const blockTasks = (PRACTICE_BLOCKS || []).flatMap((block) => block.tasks || []);

export const LECTURES_TOTAL = LECTURES.length;
export const TOPICS_TOTAL = TOPICS.length;
export const QUESTIONS_TOTAL = ALL_QUESTIONS.length;
export const PRACTICE_TOTAL = PRACTICE_TASKS.length;
export const BLOCK_TASKS_TOTAL = blockTasks.length;
export const ALL_PRACTICE_TOTAL = PRACTICE_TOTAL + BLOCK_TASKS_TOTAL;
export const TOPIC_IDS = TOPICS.map((topic) => topic.id);

const byLecture = new Map();
for (const topic of TOPICS) {
  const lesson = Number(topic.lesson);
  byLecture.set(lesson, (byLecture.get(lesson) || 0) + topic.questions.length);
}

/* Вопросы по лекциям в порядке id: [27, 51, …] */
export const QUESTIONS_BY_LECTURE = Array.from({ length: LECTURES_TOTAL }, (_, id) =>
  byLecture.get(id) || 0
);

/* Сколько задач практики у лекции (по полю lecture у задачи) */
export const practiceCountForLecture = (lecture) =>
  PRACTICE_TASKS.filter((task) => Number(task.lecture) === Number(lecture)).length;

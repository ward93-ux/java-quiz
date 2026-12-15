/* Синтетический курс для поведенческих тестов (#135).
   Никаких фактов реального курса: всё собирается здесь, имена «Topic A»,
   id topic-a1 и т. п. Фикстура проходит тот же validateCourse, что и
   реальный контент, поэтому не может разойтись с контрактом данных.

   Состав: 2 лекции, 3 темы, 15 вопросов, 12 блоков, 12 карточек,
   2 задачи практики. Практика есть только у второй лекции — первая
   специально остаётся без задач (допустимое состояние). */

const text = (id) =>
  `Блок ${id}: синтетический учебный текст для проверки контракта фикстуры курса.`;

const makeQuestion = (topicId, index) => ({
  q: `Вопрос ${topicId} номер ${index + 1}: какой вариант верный?`,
  options: [
    `Вариант A ${topicId} ${index + 1}`,
    `Вариант B ${topicId} ${index + 1}`,
    `Вариант C ${topicId} ${index + 1}`,
    `Вариант D ${topicId} ${index + 1}`,
  ],
  correct: index % 4,
  explain: `Подробное объяснение к вопросу ${topicId} номер ${index + 1} для проверки.`,
  wrong: [0, 1, 2, 3].map((optionIndex) =>
    optionIndex === index % 4 ? null : `Неверный вариант ${optionIndex} ${topicId} ${index + 1}`
  ),
});

const makeTopic = (id, lesson, title) => ({
  id,
  source: `лекция ${lesson + 1}`,
  lesson,
  title,
  icon: "star",
  description: `${title}: синтетическое описание темы для проверки формы.`,
  questions: Array.from({ length: 5 }, (_, index) => makeQuestion(id, index)),
});

const makeBlocks = (lectureId) =>
  Array.from({ length: 6 }, (_, index) => ({
    id: `block-${lectureId}-${index + 1}`,
    heading: `Блок ${index + 1} лекции ${lectureId + 1}`,
    text: text(`block-${lectureId}-${index + 1}`),
  }));

const makeLecture = (id, title) => ({
  id,
  title,
  description: `${title}: синтетическое описание лекции для проверки формы курса.`,
  readMinutes: 5,
  takeaway: `${title}: синтетический вывод лекции для проверки формы курса.`,
  summary: makeBlocks(id),
});

const makeCard = (blockId) => ({
  id: blockId,
  block: blockId,
  check: {
    type: "choice",
    prompt: `Что проверяет блок ${blockId}?`,
    options: [`Первый ответ ${blockId}`, `Второй ответ ${blockId}`, `Третий ответ ${blockId}`],
    answer: 0,
    explain: `Достаточно длинное объяснение для карточки ${blockId} из фикстуры.`,
    hints: [`Первая подсказка к ${blockId}`, `Вторая подсказка к ${blockId}`],
  },
});

const makeReadOnlyCard = (blockId) => ({
  id: blockId,
  block: blockId,
  role: "reference",
  reason: "Справочная карточка фикстуры без проверки",
  check: null,
});

const makeMain = () => "class Main {\n    public static void main(String[] args) {\n    }\n}";

const makeTask = (id, lectureId) => ({
  id,
  lectureId,
  level: 0,
  difficulty: 1,
  minutes: 5,
  title: `Задача ${id}`,
  description: "Синтетическое описание задачи практики для проверки формы курса.",
  hints: ["Первая подсказка к задаче"],
  starter: makeMain(),
  solution: makeMain(),
  check: { type: "exact", value: "1" },
});

export const LECTURES = [makeLecture(0, "Topic A"), makeLecture(1, "Topic B")];

export const LESSONS = LECTURES.map((lecture) => ({ id: lecture.id, title: lecture.title }));

export const TOPICS = [
  makeTopic("topic-a1", 0, "Topic A1"),
  makeTopic("topic-a2", 0, "Topic A2"),
  makeTopic("topic-b1", 1, "Topic B1"),
];

export const THEORY = Object.fromEntries(
  LECTURES.map((lecture) => [
    lecture.id,
    {
      v: 1,
      cards: lecture.summary.map((block, index) =>
        lecture.id === 0 && index === lecture.summary.length - 1
          ? makeReadOnlyCard(block.id)
          : makeCard(block.id)
      ),
    },
  ])
);

export const PRACTICE_LEVELS = [{ id: 0, title: "Синтетический уровень", requires: "форма" }];

export const PRACTICE_TASKS = [
  makeTask("task-b1", 1),
  makeTask("task-b2", 1),
];

export const PRACTICE_BLOCKS = [];

export const taskCountForLecture = (lecture) =>
  PRACTICE_TASKS.filter((task) => task.lectureId === lecture).length;

export const questionsForTopic = (topicId) =>
  TOPICS.find((topic) => topic.id === topicId).questions.length;

export const course = {
  lectures: LECTURES,
  topics: TOPICS,
  theory: THEORY,
  practice: PRACTICE_TASKS,
  blocks: PRACTICE_BLOCKS,
  lessons: LESSONS,
  levels: PRACTICE_LEVELS,
};

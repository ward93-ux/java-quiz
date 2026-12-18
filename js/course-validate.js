/* Единый валидатор контента курса (#134a).
   Чистая функция: получает данные курса явно и возвращает массив понятных
   ошибок. Не читает DOM/storage и не импортирует контент, поэтому его могут
   вызывать тесты и будущий `content:check`, а экраны — не вызывают.

   validateCourse({ lectures, topics, theory, practice, blocks,
                    feed, lessons, levels })

   Обязательные пять наборов данных — lectures/topics/theory/practice/blocks.
   Необязательные:
   - feed    — сгенерированный фид квиза; если передан, обязан совпадать с банком;
   - lessons — список LESSONS из data.js; если передан, сверяется с lectures;
   - levels  — PRACTICE_LEVELS; если передан, проверяются level у задач. */

import { MECHANICS } from "./theory-mechanics.js?v=0.314";

const ID_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const PRACTICE_CHECK_TYPES = new Set(["exact", "containsAll"]);
const FEED_KEYS = new Set([
  "id",
  "lecture",
  "topic",
  "q",
  "options",
  "correct",
  "explain",
  "code",
  "wrong",
]);
const READ_ONLY_ROLES = new Set(["reference", "intro"]);
const QUESTION_CODE_EXPECT = new Set(["compile-error"]);

const isObject = (value) =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);
const textOf = (value) => (typeof value === "string" ? value : "");
const words = (text) => textOf(text).trim().split(/\s+/).filter(Boolean).length;
const questionLabel = (topicId, index, question) =>
  `${topicId}[${index}] "${String(question?.q ?? "").slice(0, 50)}"`;
const significantLines = (code) =>
  String(code ?? "")
    .split("\n")
    .filter((line) => line.trim() && !/^[\s{}]*$/.test(line)).length;

/* Фид квиза — производная банка вопросов. Тот же построитель использует
   tools/gen-quiz-feed.mjs, поэтому проверка сравнивает фид с единственным
   источником, а не с копией правил. */
export const buildQuizFeed = (topics = []) => {
  const feed = [];
  let index = 0;
  for (const topic of Array.isArray(topics) ? topics : []) {
    const questions = Array.isArray(topic?.questions) ? topic.questions : [];
    for (const question of questions) {
      const entry = {
        id: `${topic.id}-${index}`,
        lecture: Number(topic.lesson) + 1,
        topic: topic.title,
        q: question.q,
        options: question.options,
        correct: question.correct,
        explain: question.explain,
      };
      if (question.code) entry.code = question.code;
      if (Array.isArray(question.wrong) && question.wrong.length) {
        entry.wrong = question.wrong;
      }
      feed.push(entry);
      index += 1;
    }
  }
  return feed;
};

const validateLectures = (lectures, errors) => {
  const byId = new Map();
  const blockIds = new Set();
  if (!Array.isArray(lectures)) {
    errors.push("лекции: не массив");
    return { byId, blockIds };
  }
  if (lectures.length === 0) errors.push("лекции: пустой список");
  lectures.forEach((lecture, index) => {
    const id = lecture?.id;
    if (!Number.isInteger(id) || id < 0) {
      errors.push(`лекция ${String(id)}: id должен быть целым неотрицательным`);
    } else {
      if (id !== index) errors.push(`лекция ${id}: id должен быть ${index} (порядок лекций)`);
      if (byId.has(id)) errors.push(`дубль лекции: ${id}`);
      else byId.set(id, lecture);
    }
    if (words(lecture?.title) < 1) errors.push(`лекция ${id}: пустое название`);
    if (words(lecture?.description) < 5) errors.push(`лекция ${id}: короткое описание`);
    if (
      !Number.isFinite(lecture?.readMinutes) ||
      lecture.readMinutes < 1 ||
      lecture.readMinutes > 15
    ) {
      errors.push(`лекция ${id}: readMinutes=${lecture?.readMinutes}`);
    }
    if (words(lecture?.takeaway) < 5) errors.push(`лекция ${id}: короткий takeaway`);
    if (!Array.isArray(lecture?.summary)) {
      errors.push(`лекция ${id}: summary не массив`);
      return;
    }
    if (lecture.summary.length < 6 || lecture.summary.length > 15) {
      errors.push(`лекция ${id}: блоков ${lecture.summary.length} (нужно 6–15)`);
    }
    lecture.summary.forEach((block, blockIndex) => {
      const blockId = block?.id;
      const position = `лекция ${id}, блок ${blockIndex + 1}`;
      if (typeof blockId !== "string" || !ID_RE.test(blockId)) {
        errors.push(`${position}: битый id ${String(blockId)}`);
      } else if (blockIds.has(blockId)) {
        errors.push(`дубль блока: ${blockId}`);
      } else {
        blockIds.add(blockId);
      }
      if (words(block?.heading) < 1) errors.push(`${position}: пустой заголовок`);
      if (words(block?.text) < 8) errors.push(`${position}: короткий текст`);
    });
  });
  return { byId, blockIds };
};

const validateQuestion = (topicId, topic, question, index, state, errors) => {
  const label = questionLabel(topicId, index, question);
  if (typeof question?.q !== "string" || !question.q.trim()) {
    errors.push(`${label}: пустой текст вопроса`);
  } else {
    const key = question.q.trim();
    if (state.questionTexts.has(key)) {
      errors.push(
        `дубль вопроса: "${key.slice(0, 60)}" (уже есть в ${state.questionTexts.get(key)})`
      );
    } else {
      state.questionTexts.set(key, topicId);
    }
  }

  const options = question?.options;
  if (!Array.isArray(options) || options.length !== 4) {
    errors.push(`${label}: вариантов ${options?.length ?? 0} (нужно 4)`);
  }
  if (Array.isArray(options)) {
    options.forEach((option, optionIndex) => {
      if (typeof option !== "string" || !option.trim()) {
        errors.push(`${label}: пустой вариант ${optionIndex}`);
      }
    });
    if (new Set(options).size !== options.length) {
      errors.push(`${label}: повторяются варианты`);
    }
  }

  const correct = question?.correct;
  if (
    !Number.isInteger(correct) ||
    correct < 0 ||
    !Array.isArray(options) ||
    correct >= options.length
  ) {
    errors.push(`${label}: correct=${String(correct)} вне диапазона`);
  }

  if (typeof question?.explain !== "string" || question.explain.trim().length < 20) {
    errors.push(`${label}: нет внятного explain (нужно ≥20 символов)`);
  }

  if (question?.wrong !== undefined) {
    if (!Array.isArray(question.wrong) || question.wrong.length !== 4) {
      errors.push(`${label}: wrong не из 4 элементов`);
    } else {
      question.wrong.forEach((text, wrongIndex) => {
        if (wrongIndex === correct) {
          if (text !== null) errors.push(`${label}: wrong[${wrongIndex}] у верного варианта должен быть null`);
        } else if (typeof text !== "string" || text.trim().length <= 5) {
          errors.push(`${label}: пустое объяснение wrong[${wrongIndex}]`);
        }
      });
    }
  }

  if (question?.code !== undefined) {
    if (typeof question.code !== "string" || !question.code.trim()) {
      errors.push(`${label}: пустой code`);
    }
  }

  /* Явная разметка кодовых вопросов (#138): без неё верификатор считает
     вопрос output-вопросом и сравнивает stdout с options[correct]. */
  if (question?.codeExpect !== undefined) {
    if (!QUESTION_CODE_EXPECT.has(question.codeExpect)) {
      errors.push(`${label}: неизвестный codeExpect=${String(question.codeExpect)}`);
    }
    if (typeof question.code !== "string" || !question.code.trim()) {
      errors.push(`${label}: codeExpect без code`);
    }
    if (question.codeErrorLine !== undefined) {
      const lines = String(question.code ?? "").split("\n").length;
      if (
        !Number.isInteger(question.codeErrorLine) ||
        question.codeErrorLine < 1 ||
        question.codeErrorLine > lines
      ) {
        errors.push(
          `${label}: codeErrorLine=${String(question.codeErrorLine)} вне code (строк ${lines})`
        );
      }
    }
  } else if (question?.codeErrorLine !== undefined) {
    errors.push(`${label}: codeErrorLine без codeExpect`);
  }
};

const validateTopics = (topics, lectureById, errors) => {
  if (!Array.isArray(topics)) {
    errors.push("темы: не массив");
    return;
  }
  const topicIds = new Set();
  const questionTexts = new Map();
  const topicsByLecture = new Map();
  const state = { questionTexts };

  topics.forEach((topic, topicIndex) => {
    const rawId = topic?.id;
    const topicId =
      typeof rawId === "string" && rawId.trim() ? rawId : `тема[${topicIndex}]`;
    if (typeof rawId !== "string" || !rawId.trim()) {
      errors.push(`${topicId}: пустой id темы`);
    } else if (topicIds.has(rawId)) {
      errors.push(`дубль темы: ${rawId}`);
    } else {
      topicIds.add(rawId);
    }

    const lesson = topic?.lesson;
    if (!Number.isInteger(lesson) || !lectureById.has(lesson)) {
      errors.push(`тема ${topicId}: lesson=${String(lesson)} нет в лекциях`);
    } else {
      topicsByLecture.set(lesson, (topicsByLecture.get(lesson) || 0) + 1);
    }

    if (topic?.source !== `лекция ${Number(lesson) + 1}`) {
      errors.push(`тема ${topicId}: source=${String(topic?.source)} (ожидалось «лекция ${Number(lesson) + 1}»)`);
    }
    if (words(topic?.title) < 1) errors.push(`тема ${topicId}: пустой заголовок`);
    if (words(topic?.description) < 5) errors.push(`тема ${topicId}: короткое описание`);
    if (typeof topic?.icon !== "string" || !topic.icon) {
      errors.push(`тема ${topicId}: нет иконки`);
    }

    if (!Array.isArray(topic?.questions)) {
      errors.push(`тема ${topicId}: questions не массив`);
      return;
    }
    if (topic.questions.length === 0) {
      errors.push(`тема ${topicId}: нет вопросов`);
    } else if (topic.questions.length < 5) {
      errors.push(`тема ${topicId}: вопросов ${topic.questions.length} (нужно ≥5)`);
    }
    topic.questions.forEach((question, index) =>
      validateQuestion(topicId, topic, question, index, state, errors)
    );
  });

  for (const lectureId of lectureById.keys()) {
    if (!topicsByLecture.get(lectureId)) {
      errors.push(`лекция ${lectureId}: без тем`);
    }
  }
};

const validateTheory = (theory, lectureById, errors) => {
  if (!isObject(theory)) {
    errors.push("теория: не объект");
    return;
  }
  const cardIds = new Set();
  for (const [rawLectureId, deck] of Object.entries(theory)) {
    const lectureId = Number(rawLectureId);
    const lecture = lectureById.get(lectureId);
    if (!Number.isInteger(lectureId) || !lecture) {
      errors.push(`теория: лекция ${rawLectureId} не найдена`);
      continue;
    }
    if (!isObject(deck) || !Array.isArray(deck.cards)) {
      errors.push(`теория ${rawLectureId}: cards не массив`);
      continue;
    }
    const blockIds = new Set(
      (Array.isArray(lecture.summary) ? lecture.summary : []).map((block) => block?.id)
    );
    const covered = new Set();
    let readOnly = 0;

    deck.cards.forEach((card, index) => {
      const cardId = card?.id;
      const label = `карточка ${String(cardId ?? `#${index}`)}`;
      if (typeof cardId !== "string" || !ID_RE.test(cardId)) {
        errors.push(`${label}: битый id`);
      } else if (cardIds.has(cardId)) {
        errors.push(`дубль карточки: ${cardId}`);
      } else {
        cardIds.add(cardId);
      }

      if (card?.block !== cardId) {
        errors.push(`${label}: block «${String(card?.block)}» ≠ id`);
      }
      if (!blockIds.has(card?.block)) {
        errors.push(`теория ${rawLectureId}/${label}: block «${String(card?.block)}» не найден в блоках лекции`);
      } else if (covered.has(card.block)) {
        errors.push(`теория ${rawLectureId}: блок «${card.block}» покрыт дважды`);
      } else {
        covered.add(card.block);
      }

      if (card?.check === null) {
        readOnly += 1;
        if (!READ_ONLY_ROLES.has(card?.role)) {
          errors.push(`${label}: role=${String(card?.role)} (нужно reference/intro)`);
        }
        if (typeof card?.reason !== "string" || card.reason.trim().length < 10) {
          errors.push(`${label}: reason короче 10`);
        }
        return;
      }

      const check = card?.check;
      if (!isObject(check)) {
        errors.push(`${label}: check не объект`);
        return;
      }
      const mechanic = MECHANICS[check.type];
      if (!mechanic) {
        errors.push(`${label}: неизвестный тип ${String(check.type)}`);
        return;
      }
      mechanic.validate(check).forEach((message) => errors.push(`${label}: ${message}`));

      if (textOf(check.explain).length > 220) {
        errors.push(`${label}: explain длиннее 220 символов`);
      }
      if (Array.isArray(check.hints)) {
        if (textOf(check.hints[0]).length > 100) {
          errors.push(`${label}: hints[0] длиннее 100 символов`);
        }
        if (textOf(check.hints[1]).length > 140) {
          errors.push(`${label}: hints[1] длиннее 140 символов`);
        }
      }
      if (check.type === "bug" && !/строк[аеу]?\s*\d+/i.test(textOf(check.explain))) {
        errors.push(`${label}: bug explain без «строка N»`);
      }
      if (["gap", "output", "bug"].includes(check.type)) {
        const lines = significantLines(check.code);
        if (lines < 2 || lines > 5) {
          errors.push(`${label}: значимых строк ${lines} (нужно 2–5)`);
        }
      }
    });

    if (readOnly > 2) {
      errors.push(`теория ${rawLectureId}: read-only ${readOnly} (не больше 2)`);
    }
    if (covered.size !== blockIds.size) {
      errors.push(
        `теория ${rawLectureId}: покрыто блоков ${covered.size}, а блоков лекции ${blockIds.size}`
      );
    }
    for (const blockId of blockIds) {
      if (!covered.has(blockId)) {
        errors.push(`теория ${rawLectureId}: у блока ${String(blockId)} нет карточки`);
      }
    }
  }
};

const validatePracticeTaskShape = (task, label, state, errors) => {
  if (typeof task?.title !== "string" || !task.title.trim()) {
    errors.push(`${label}: пустое название`);
  } else {
    const key = task.title.trim();
    if (state.titles.has(key)) {
      errors.push(`${label}: дубль названия «${key}» (уже есть ${state.titles.get(key)})`);
    } else {
      state.titles.set(key, task.id);
    }
  }
  if (words(task?.description) < 8) errors.push(`${label}: короткое описание`);
  if (!Array.isArray(task?.hints) || task.hints.length < 1 || task.hints.length > 3) {
    errors.push(`${label}: подсказок ${task?.hints?.length ?? 0} (нужно 1–3)`);
  }
  if (!Number.isFinite(task?.minutes) || task.minutes < 3 || task.minutes > 30) {
    errors.push(`${label}: minutes=${String(task?.minutes)} (нужно 3–30)`);
  }
  if (!Number.isInteger(task?.difficulty) || task.difficulty < 1 || task.difficulty > 3) {
    errors.push(`${label}: difficulty=${String(task?.difficulty)} (нужно 1–3)`);
  }
  if (state.levels && (!Number.isInteger(task?.level) || !state.levels.has(task.level))) {
    errors.push(`${label}: level=${String(task?.level)} не существует`);
  }
  if (typeof task?.starter !== "string" || !task.starter.includes("class Main")) {
    errors.push(`${label}: в starter нет class Main`);
  }
  if (typeof task?.solution !== "string" || !task.solution.includes("class Main")) {
    errors.push(`${label}: в решении нет class Main`);
  }
  const check = task?.check;
  if (!isObject(check) || !PRACTICE_CHECK_TYPES.has(check.type)) {
    errors.push(`${label}: неверный тип проверки ${String(check?.type)}`);
  } else if (check.type === "exact") {
    if (typeof check.value !== "string" || check.value.length === 0) {
      errors.push(`${label}: пустое exact`);
    }
  } else if (!Array.isArray(check.value) || check.value.length === 0) {
    errors.push(`${label}: пустой containsAll`);
  }
  if (check?.codeIncludes !== undefined) {
    if (!Array.isArray(check.codeIncludes)) {
      errors.push(`${label}: codeIncludes не массив`);
    } else {
      check.codeIncludes.forEach((part, index) => {
        if (typeof part !== "string" || !part.length) {
          errors.push(`${label}: пустой codeIncludes[${index}]`);
        }
      });
    }
  }
};

const validatePractice = (practice, lectureById, state, errors) => {
  if (!Array.isArray(practice)) {
    errors.push("практика: не массив");
    return;
  }
  practice.forEach((task, index) => {
    const taskId = task?.id;
    const label = `задача ${String(taskId ?? `#${index}`)}`;
    if (typeof taskId !== "string" || !taskId.trim()) {
      errors.push(`${label}: пустой id`);
    } else if (state.taskIds.has(taskId)) {
      errors.push(`дубль задачи: ${taskId}`);
    } else {
      state.taskIds.add(taskId);
    }

    if (task?.lecture !== undefined) {
      errors.push(`${label}: устаревшее поле lecture — используй lectureId`);
    }
    const lectureId = task?.lectureId;
    if (!Number.isInteger(lectureId) || lectureId < 0) {
      errors.push(`${label}: lectureId=${String(lectureId)} (нужен 0-based id лекции)`);
    } else if (!lectureById.has(lectureId)) {
      errors.push(`${label}: неизвестная лекция ${lectureId}`);
    }

    validatePracticeTaskShape(task, label, state, errors);
  });
};

const validateBlocks = (blocks, lectureById, state, errors) => {
  if (!Array.isArray(blocks)) {
    errors.push("блоки практики: не массив");
    return;
  }
  const blockIds = new Set();
  blocks.forEach((block, blockIndex) => {
    const blockId = block?.id;
    const label = `блок ${String(blockId ?? `#${blockIndex}`)}`;
    if (typeof blockId !== "string" || !blockId.trim()) {
      errors.push(`${label}: пустой id`);
    } else if (blockIds.has(blockId)) {
      errors.push(`дубль блока: ${blockId}`);
    } else {
      blockIds.add(blockId);
    }
    if (words(block?.title) < 1) errors.push(`${label}: пустое название`);

    if (!lectureById.has(Number(block?.afterLectureId))) {
      errors.push(`блок ${String(blockId)} после неизвестной лекции ${String(block?.afterLectureId)}`);
    }
    if (!isObject(block?.unlock)) {
      errors.push(`${label}: unlock не объект`);
    } else if (!lectureById.has(Number(block.unlock.lectureId))) {
      errors.push(`${label}: unlock после неизвестной лекции ${String(block.unlock.lectureId)}`);
    }

    if (!Array.isArray(block?.tasks) || block.tasks.length === 0) {
      errors.push(`${label}: нет задач`);
      return;
    }
    block.tasks.forEach((task, taskIndex) => {
      const taskId = task?.id;
      const taskLabel = `задача ${String(taskId ?? `${blockId}#${taskIndex}`)}`;
      if (typeof taskId !== "string" || !taskId.trim()) {
        errors.push(`${taskLabel}: пустой id`);
      } else if (state.taskIds.has(taskId)) {
        errors.push(`дубль задачи: ${taskId}`);
      } else {
        state.taskIds.add(taskId);
      }
      validatePracticeTaskShape(task, taskLabel, state, errors);
    });
  });
};

const validateFeed = (feed, topics, errors) => {
  if (!Array.isArray(feed)) {
    errors.push("фид: не массив");
    return;
  }
  const expected = buildQuizFeed(topics);
  if (feed.length !== expected.length) {
    errors.push(`фид: ${feed.length} вопросов ≠ банк ${expected.length}`);
  }
  const ids = new Set();
  const count = Math.min(feed.length, expected.length);
  for (let index = 0; index < count; index += 1) {
    const entry = feed[index];
    const source = expected[index];
    const label = `фид[${index}] ${String(entry?.id ?? "?")}`;
    if (typeof entry?.id !== "string" || !entry.id) {
      errors.push(`${label}: нет id`);
    } else if (ids.has(entry.id)) {
      errors.push(`фид: дубль id ${entry.id}`);
    } else {
      ids.add(entry.id);
    }
    if (isObject(entry)) {
      for (const key of Object.keys(entry)) {
        if (!FEED_KEYS.has(key)) errors.push(`${label}: лишнее поле ${key}`);
      }
    }
    for (const key of ["id", "lecture", "topic", "q", "correct", "explain"]) {
      if (entry?.[key] !== source[key]) {
        errors.push(`${label}: поле ${key} разошлось с банком`);
      }
    }
    if (JSON.stringify(entry?.options) !== JSON.stringify(source.options)) {
      errors.push(`${label}: варианты разошлись с банком`);
    }
    if (source.code === undefined ? entry?.code !== undefined : entry?.code !== source.code) {
      errors.push(`${label}: код разошёлся с банком`);
    }
    if (
      source.wrong === undefined
        ? entry?.wrong !== undefined
        : JSON.stringify(entry?.wrong) !== JSON.stringify(source.wrong)
    ) {
      errors.push(`${label}: wrong разошёлся с банком`);
    }
  }
};

const validateLessons = (lessons, lectures, errors) => {
  if (!Array.isArray(lessons)) {
    errors.push("лекции data.js: не массив");
    return;
  }
  if (!Array.isArray(lectures) || lessons.length !== lectures.length) {
    errors.push(
      `конспектов ${Array.isArray(lectures) ? lectures.length : 0}, лекций data.js ${lessons.length}`
    );
    return;
  }
  const seen = new Set();
  lessons.forEach((lesson, index) => {
    const id = lesson?.id;
    if (!Number.isInteger(id) || id < 0) {
      errors.push(`lecture id: ${String(id)} (нужно целое неотрицательное)`);
      return;
    }
    if (seen.has(id)) errors.push(`дубль лекции data.js: ${id}`);
    seen.add(id);
    const lecture = lectures.find((item) => item?.id === id);
    if (!lecture) {
      errors.push(`нет конспекта для лекции ${id}`);
    } else if (lecture.title !== lesson.title) {
      errors.push(
        `лекция ${id}: заголовок конспекта «${String(lecture.title)}» ≠ «${String(lesson.title)}»`
      );
    }
  });
};

export const validateCourse = ({
  lectures = [],
  topics = [],
  theory = {},
  practice = [],
  blocks = [],
  feed = null,
  lessons = null,
  levels = null,
} = {}) => {
  const errors = [];
  const { byId: lectureById } = validateLectures(lectures, errors);
  validateTopics(topics, lectureById, errors);
  validateTheory(theory, lectureById, errors);
  const state = {
    taskIds: new Set(),
    titles: new Map(),
    levels: Array.isArray(levels) ? new Set(levels.map((level) => level?.id)) : null,
  };
  validatePractice(practice, lectureById, state, errors);
  validateBlocks(blocks, lectureById, state, errors);
  if (feed !== null && feed !== undefined) validateFeed(feed, topics, errors);
  if (lessons !== null && lessons !== undefined) validateLessons(lessons, lectures, errors);
  return errors;
};

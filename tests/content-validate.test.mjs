/* Негативные и позитивные тесты единого валидатора курса (#134a).
   Проверяем, что каждая проверка validateCourse ловит свой класс поломки:
   дубли id, пустой explain, correct вне диапазона, битые ссылки,
   блок↔карточка, практика→лекция, фид ≠ банк. */

import {
  buildQuizFeed,
  validateCourse,
} from "../js/course-validate.js";
import { LECTURES } from "../js/lectures.js";
import { LESSONS, TOPICS } from "../js/data.js";
import { THEORY } from "../js/theory-cards.js";
import { PRACTICE_LEVELS, PRACTICE_TASKS } from "../js/practice.js";
import { PRACTICE_BLOCKS } from "../js/practice-blocks.js";
import { QUIZ_FEED } from "../worker/src/quiz-feed.js";

let passed = 0;
let failed = 0;

const test = (name, fn) => {
  try {
    fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL  ${name}\n      ${error.message}`);
  }
};

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

/* ---------- Синтетическая валидная фикстура (без реального контента) ---------- */

const makeQuestion = (index) => ({
  q: `Вопрос номер ${index + 1}: что выведет код?`,
  options: [
    `Ответ A ${index + 1}`,
    `Ответ B ${index + 1}`,
    `Ответ C ${index + 1}`,
    `Ответ D ${index + 1}`,
  ],
  correct: 0,
  explain: `Подробное объяснение к вопросу номер ${index + 1} для проверки.`,
  wrong: [
    null,
    `Неверный вариант B ${index + 1}`,
    `Неверный вариант C ${index + 1}`,
    `Неверный вариант D ${index + 1}`,
  ],
});

const makeChoiceCard = (id) => ({
  id,
  block: id,
  check: {
    type: "choice",
    prompt: `Что делает блок ${id}?`,
    options: ["Первый вариант", "Второй вариант", "Третий вариант", "Четвёртый вариант"],
    answer: 0,
    explain: "Достаточно длинное объяснение правильного ответа для проверки.",
    hints: ["Первая подсказка", "Вторая подсказка"],
  },
});

const makeOutputCard = (id) => ({
  id,
  block: id,
  check: {
    type: "output",
    prompt: "Что выведет код?",
    code: "int a = 1;\nSystem.out.println(a);",
    options: ["1", "2", "3", "4"],
    answer: 0,
    explain: "Код объявляет переменную и печатает её значение.",
    hints: ["Посмотри на присваивание.", "Затем на println."],
  },
});

const makeBugCard = (id) => ({
  id,
  block: id,
  check: {
    type: "bug",
    prompt: "В какой строке ошибка компиляции?",
    code: "int a = 1;\nint b = ;\nint c = 3;\nint d = 4;\nint e = 5;",
    answer: 2,
    explain: "Ошибка компиляции находится в строке 2: пропущено значение.",
    hints: ["Посмотри на объявление переменной.", "Проверь строки по порядку."],
  },
});

const makeMainClass = () =>
  "class Main {\n    public static void main(String[] args) {\n    }\n}";

const makePracticeTask = (id) => ({
  id,
  lectureId: 0,
  level: 0,
  difficulty: 1,
  minutes: 5,
  title: `Задача ${id}`,
  description: "Описание тестовой задачи для проверки формы практики курса.",
  hints: ["Подсказка для задачи"],
  starter: makeMainClass(),
  solution: makeMainClass(),
  check: { type: "exact", value: "1" },
});

const makeBlockTask = (id) => ({
  id,
  level: 0,
  required: true,
  difficulty: 1,
  minutes: 10,
  title: `Задача блока ${id}`,
  description: "Описание тестовой задачи блока для проверки формы практики курса.",
  hints: ["Подсказка блока"],
  starter: makeMainClass(),
  solution: makeMainClass(),
  check: { type: "containsAll", value: ["1"] },
});

const validCourse = () => {
  const lectures = [
    {
      id: 0,
      title: "Тестовая лекция",
      description: "Описание тестовой лекции номер один для проверки формы.",
      readMinutes: 5,
      summary: Array.from({ length: 6 }, (_, index) => ({
        id: `block-${index + 1}`,
        heading: `Блок ${index + 1}`,
        text: `Достаточно длинный текст блока номер ${index + 1} для проверки формы.`,
      })),
      takeaway: "Короткий вывод тестовой лекции для проверки формы.",
    },
  ];
  const topics = [
    {
      id: "topic-a",
      source: "лекция 1",
      lesson: 0,
      title: "Тема A",
      icon: "icon-a",
      description: "Описание тестовой темы для проверки формы.",
      questions: Array.from({ length: 5 }, (_, index) => makeQuestion(index)),
    },
  ];
  const theory = {
    0: {
      v: 1,
      cards: Array.from({ length: 6 }, (_, index) => makeChoiceCard(`block-${index + 1}`)),
    },
  };
  const practice = [makePracticeTask("task-1")];
  const blocks = [
    {
      id: "block-practice",
      title: "Блок практики",
      afterLectureId: 0,
      unlock: { kind: "exam", lectureId: 0, percent: 75 },
      tasks: [makeBlockTask("bt-1")],
    },
  ];
  return {
    lectures,
    topics,
    theory,
    practice,
    blocks,
    feed: buildQuizFeed(topics),
    lessons: [{ id: 0, title: lectures[0].title }],
    levels: [{ id: 0, title: "Уровень" }],
  };
};

const expectValid = (name, mutate = () => {}) => {
  test(name, () => {
    const course = validCourse();
    mutate(course);
    const errors = validateCourse(course);
    assert(errors.length === 0, `ожидалось 0 ошибок, получено ${errors.length}:\n      ${errors.join("\n      ")}`);
  });
};

const expectInvalid = (name, mutate, fragment) => {
  test(name, () => {
    const course = validCourse();
    mutate(course);
    const errors = validateCourse(course);
    assert(errors.length > 0, "валидатор не нашёл ошибку");
    assert(
      errors.some((error) => error.includes(fragment)),
      `нет ошибки «${fragment}»; получено: ${errors.join(" | ")}`
    );
  });
};

const realCourse = () => ({
  lectures: LECTURES,
  topics: TOPICS,
  theory: THEORY,
  practice: PRACTICE_TASKS,
  blocks: PRACTICE_BLOCKS,
  feed: QUIZ_FEED,
  lessons: LESSONS,
  levels: PRACTICE_LEVELS,
});

/* ---------- Позитивные ---------- */

test("реальный контент курса проходит validateCourse без ошибок", () => {
  const errors = validateCourse(realCourse());
  assert(errors.length === 0, `ошибок ${errors.length}:\n      ${errors.join("\n      ")}`);
});

expectValid("синтетическая фикстура проходит validateCourse");
expectValid("лекция без карточек теории допустима (флаг выкатки)", (course) => {
  course.theory = {};
});

/* ---------- Лекции и блоки ---------- */

expectInvalid("дубль id лекции", (course) => {
  course.lectures.push({ ...course.lectures[0] });
}, "дубль лекции: 0");

expectInvalid("id лекции не по порядку", (course) => {
  course.lectures[0].id = 5;
}, "id должен быть 0 (порядок лекций)");

expectInvalid("пустое название лекции", (course) => {
  course.lectures[0].title = "";
}, "пустое название");

expectInvalid("короткое описание лекции", (course) => {
  course.lectures[0].description = "Мало";
}, "короткое описание");

expectInvalid("readMinutes вне диапазона", (course) => {
  course.lectures[0].readMinutes = 0;
}, "readMinutes=0");

expectInvalid("короткий takeaway", (course) => {
  course.lectures[0].takeaway = "Мало";
}, "короткий takeaway");

expectInvalid("блоков summary меньше 6", (course) => {
  course.lectures[0].summary.pop();
}, "блоков 5");

expectInvalid("дубль id блока", (course) => {
  course.lectures[0].summary[1].id = course.lectures[0].summary[0].id;
}, "дубль блока: block-1");

expectInvalid("битый id блока", (course) => {
  course.lectures[0].summary[0].id = "Block 1";
}, "битый id");

expectInvalid("пустой заголовок блока", (course) => {
  course.lectures[0].summary[0].heading = "";
}, "пустой заголовок");

expectInvalid("короткий текст блока", (course) => {
  course.lectures[0].summary[0].text = "Мало";
}, "короткий текст");

/* ---------- Темы и вопросы ---------- */

expectInvalid("дубль id темы", (course) => {
  course.topics.push({ ...course.topics[0], questions: [] });
}, "дубль темы: topic-a");

expectInvalid("пустой id темы", (course) => {
  course.topics[0].id = "";
}, "пустой id темы");

expectInvalid("тема ссылается на несуществующую лекцию", (course) => {
  course.topics[0].lesson = 9;
}, "lesson=9 нет в лекциях");

expectInvalid("у лекции нет тем", (course) => {
  course.topics = [];
  course.feed = [];
}, "лекция 0: без тем");

expectInvalid("source темы не совпадает с лекцией", (course) => {
  course.topics[0].source = "лекция 2";
}, "source=лекция 2");

expectInvalid("короткое описание темы", (course) => {
  course.topics[0].description = "Мало";
}, "короткое описание");

expectInvalid("у темы нет иконки", (course) => {
  course.topics[0].icon = "";
}, "нет иконки");

expectInvalid("у темы нет вопросов", (course) => {
  course.topics[0].questions = [];
}, "нет вопросов");

expectInvalid("у темы меньше 5 вопросов", (course) => {
  course.topics[0].questions.pop();
}, "нужно ≥5");

expectInvalid("дубль текста вопроса", (course) => {
  course.topics[0].questions[1].q = course.topics[0].questions[0].q;
}, "дубль вопроса");

expectInvalid("пустой текст вопроса", (course) => {
  course.topics[0].questions[0].q = "";
}, "пустой текст вопроса");

expectInvalid("у вопроса не 4 варианта", (course) => {
  course.topics[0].questions[0].options.pop();
}, "вариантов 3");

expectInvalid("повторяются варианты", (course) => {
  course.topics[0].questions[0].options[1] = course.topics[0].questions[0].options[0];
}, "повторяются варианты");

expectInvalid("пустой вариант", (course) => {
  course.topics[0].questions[0].options[1] = " ";
}, "пустой вариант 1");

expectInvalid("correct вне диапазона", (course) => {
  course.topics[0].questions[0].correct = 4;
}, "correct=4 вне диапазона");

expectInvalid("короткий explain вопроса", (course) => {
  course.topics[0].questions[0].explain = "Коротко";
}, "explain");

expectInvalid("wrong не из 4 элементов", (course) => {
  course.topics[0].questions[0].wrong = course.topics[0].questions[0].wrong.slice(0, 3);
}, "wrong не из 4 элементов");

expectInvalid("wrong[correct] не null", (course) => {
  course.topics[0].questions[0].wrong[0] = "Не null";
}, "должен быть null");

expectInvalid("пустое объяснение неверного варианта", (course) => {
  course.topics[0].questions[0].wrong[1] = " ";
}, "пустое объяснение wrong[1]");

expectInvalid("пустой code вопроса", (course) => {
  course.topics[0].questions[0].code = " ";
}, "пустой code");

expectInvalid("неизвестный codeExpect вопроса", (course) => {
  course.topics[0].questions[0].code = "int x = 1;";
  course.topics[0].questions[0].codeExpect = "runtime-error";
}, "неизвестный codeExpect=runtime-error");

expectInvalid("codeExpect без code", (course) => {
  course.topics[0].questions[0].codeExpect = "compile-error";
}, "codeExpect без code");

expectInvalid("codeErrorLine вне code", (course) => {
  const question = course.topics[0].questions[0];
  question.code = "int x = 1;\nint y = ;";
  question.codeExpect = "compile-error";
  question.codeErrorLine = 5;
}, "codeErrorLine=5 вне code");

expectInvalid("codeErrorLine без codeExpect", (course) => {
  const question = course.topics[0].questions[0];
  question.code = "int x = 1;";
  question.codeErrorLine = 1;
}, "codeErrorLine без codeExpect");

/* ---------- Теория: карточки и блоки ---------- */

expectInvalid("блок без карточки", (course) => {
  course.theory[0].cards.pop();
}, "нет карточки");

expectInvalid("карточка без блока", (course) => {
  course.theory[0].cards.push(makeChoiceCard("block-7"));
}, "не найден в блоках лекции");

expectInvalid("дубль id карточки", (course) => {
  course.theory[0].cards[1].id = course.theory[0].cards[0].id;
}, "дубль карточки: block-1");

expectInvalid("id карточки не совпадает с block", (course) => {
  course.theory[0].cards[0].block = "block-2";
}, "≠ id");

expectInvalid("карточки ссылаются на несуществующую лекцию", (course) => {
  course.theory[9] = { v: 1, cards: [] };
}, "лекция 9 не найдена");

expectInvalid("неизвестный тип проверки карточки", (course) => {
  course.theory[0].cards[0].check.type = "unknown";
}, "неизвестный тип");

expectInvalid("correct карточки choice вне диапазона", (course) => {
  course.theory[0].cards[0].check.answer = 4;
}, "answer: вне диапазона вариантов");

expectInvalid("ответ output вне диапазона", (course) => {
  course.theory[0].cards[0] = makeOutputCard("block-1");
  course.theory[0].cards[0].check.answer = 5;
}, "answer: вне диапазона вариантов");

expectInvalid("ответ bug вне диапазона строк", (course) => {
  course.theory[0].cards[0] = makeBugCard("block-1");
  course.theory[0].cards[0].check.answer = 9;
}, "answer: вне диапазона строк");

expectInvalid("bug explain без номера строки", (course) => {
  course.theory[0].cards[0] = makeBugCard("block-1");
  course.theory[0].cards[0].check.explain =
    "Достаточно длинное объяснение без указания номера строки.";
}, "bug explain без «строка N»");

expectInvalid("explain карточки длиннее 220", (course) => {
  course.theory[0].cards[0].check.explain = "а".repeat(221);
}, "explain длиннее 220");

expectInvalid("hints[0] длиннее 100", (course) => {
  course.theory[0].cards[0].check.hints[0] = "а".repeat(101);
}, "hints[0] длиннее 100");

expectInvalid("кодовый сниппет из одной значимой строки", (course) => {
  course.theory[0].cards[0] = makeOutputCard("block-1");
  course.theory[0].cards[0].check.code = "System.out.println(1);";
}, "значимых строк 1");

expectInvalid("read-only карточек больше 2 на лекцию", (course) => {
  for (let index = 0; index < 3; index += 1) {
    course.theory[0].cards[index] = {
      ...course.theory[0].cards[index],
      check: null,
      role: "intro",
      reason: "Достаточно длинная причина карточки.",
    };
  }
}, "read-only 3 (не больше 2)");

expectInvalid("read-only без reason", (course) => {
  course.theory[0].cards[0] = {
    ...course.theory[0].cards[0],
    check: null,
    role: "intro",
    reason: "коротко",
  };
}, "reason короче 10");

expectInvalid("read-only с неверной ролью", (course) => {
  course.theory[0].cards[0] = {
    ...course.theory[0].cards[0],
    check: null,
    role: "weird",
    reason: "Достаточно длинная причина карточки.",
  };
}, "role=weird");

/* ---------- Практика ---------- */

expectInvalid("дубль id задачи", (course) => {
  course.practice.push({ ...course.practice[0] });
}, "дубль задачи: task-1");

expectInvalid("практика ссылается на несуществующую лекцию", (course) => {
  course.practice[0].lectureId = 99;
}, "неизвестная лекция 99");

expectInvalid("устаревшее поле lecture у задачи", (course) => {
  course.practice[0].lecture = 1;
}, "устаревшее поле lecture");

expectInvalid("lectureId вне диапазона (отрицательный)", (course) => {
  course.practice[0].lectureId = -1;
}, "lectureId=-1");

expectInvalid("несуществующий уровень практики", (course) => {
  course.practice[0].level = 9;
}, "level=9 не существует");

expectInvalid("неверный тип проверки практики", (course) => {
  course.practice[0].check = { type: "regex", value: "1" };
}, "неверный тип проверки");

expectInvalid("пустое значение exact", (course) => {
  course.practice[0].check = { type: "exact", value: "" };
}, "пустое exact");

expectInvalid("в starter нет class Main", (course) => {
  course.practice[0].starter = "void main() {}";
}, "в starter нет class Main");

expectInvalid("в решении нет class Main", (course) => {
  course.practice[0].solution = "void main() {}";
}, "в решении нет class Main");

expectInvalid("нет подсказок у задачи", (course) => {
  course.practice[0].hints = [];
}, "подсказок 0");

expectInvalid("короткое описание задачи", (course) => {
  course.practice[0].description = "Мало";
}, "короткое описание");

expectInvalid("minutes задачи вне диапазона", (course) => {
  course.practice[0].minutes = 1;
}, "minutes=1");

expectInvalid("difficulty задачи вне диапазона", (course) => {
  course.practice[0].difficulty = 5;
}, "difficulty=5");

expectInvalid("дубль названия задачи", (course) => {
  course.practice.push({ ...course.practice[0], id: "task-2" });
}, "дубль названия");

expectInvalid("codeIncludes не массив", (course) => {
  course.practice[0].check.codeIncludes = "x";
}, "codeIncludes не массив");

/* ---------- Блоки практики ---------- */

expectInvalid("дубль id блока практики", (course) => {
  course.blocks.push({ ...course.blocks[0], tasks: [] });
}, "дубль блока: block-practice");

expectInvalid("блок практики после несуществующей лекции", (course) => {
  course.blocks[0].afterLectureId = 99;
}, "после неизвестной лекции 99");

expectInvalid("unlock после несуществующей лекции", (course) => {
  course.blocks[0].unlock.lectureId = 99;
}, "unlock после неизвестной лекции 99");

expectInvalid("дубль id задачи блока с лекционной", (course) => {
  course.blocks[0].tasks[0].id = "task-1";
}, "дубль задачи: task-1");

expectInvalid("в блоке практики нет задач", (course) => {
  course.blocks[0].tasks = [];
}, "нет задач");

expectInvalid("задача блока без class Main", (course) => {
  course.blocks[0].tasks[0].starter = "void main() {}";
}, "в starter нет class Main");

/* ---------- Фид = банк ---------- */

expectInvalid("фид: текст вопроса разошёлся с банком", (course) => {
  course.feed[0].q = "Другой текст вопроса";
}, "поле q разошлось с банком");

expectInvalid("фид: варианты разошлись с банком", (course) => {
  course.feed[0].options = ["1", "2", "3", "5"];
}, "варианты разошлись с банком");

expectInvalid("фид: correct разошёлся с банком", (course) => {
  course.feed[0].correct = 1;
}, "поле correct разошлось с банком");

expectInvalid("фид: explain разошёлся с банком", (course) => {
  course.feed[0].explain = "Другое объяснение";
}, "поле explain разошлось с банком");

expectInvalid("фид: размер не совпадает с банком", (course) => {
  course.feed.pop();
}, "≠ банк");

expectInvalid("фид: дубль id", (course) => {
  course.feed[1].id = course.feed[0].id;
}, "дубль id");

expectInvalid("фид: служебное поле topicId утекло", (course) => {
  course.feed[0].topicId = "topic-a";
}, "лишнее поле topicId");

expectInvalid("фид: потерян код вопроса", (course) => {
  course.topics[0].questions[0].code = "int x = 1;";
  course.feed = buildQuizFeed(course.topics);
  delete course.feed[0].code;
}, "код разошёлся с банком");

expectInvalid("фид: потерян wrong вопроса", (course) => {
  delete course.feed[0].wrong;
}, "wrong разошёлся с банком");

expectInvalid("фид: не массив", (course) => {
  course.feed = {};
}, "фид: не массив");

/* ---------- Списки лекций и уровней (необязательные проверки) ---------- */

expectInvalid("конспектов и лекций data.js разное количество", (course) => {
  course.lessons = [];
}, "конспектов 1, лекций data.js 0");

expectInvalid("заголовок конспекта не совпадает с data.js", (course) => {
  course.lessons[0].title = "Другое название";
}, "заголовок конспекта");

expectInvalid("несуществующий уровень у задачи блока", (course) => {
  course.blocks[0].tasks[0].level = 9;
}, "level=9 не существует");

console.log(`\nВалидатор контента: пройдено ${passed}, провалено ${failed}`);
process.exit(failed > 0 ? 1 : 0);

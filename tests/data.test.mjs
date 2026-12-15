/* Проверка целостности банка вопросов. Запуск: node tests/data.test.mjs */

import { LESSONS, TOPICS, ALL_QUESTIONS } from "../js/data.js";
import { PRACTICE_LEVELS, PRACTICE_TASKS } from "../js/practice.js";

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

const label = (topic, index) => `${topic.id}[${index}] "${topic.questions[index].q.slice(0, 50)}"`;

test("есть хотя бы одна лекция", () => {
  assert(LESSONS.length > 0, "LESSONS пуст");
});

test("id лекций уникальны и числовые", () => {
  const ids = LESSONS.map((lesson) => lesson.id);
  assert(new Set(ids).size === ids.length, `дубли id лекций: ${ids.join(", ")}`);
  ids.forEach((id) => assert(Number.isInteger(id), `id лекции не число: ${id}`));
});

test("id тем уникальны", () => {
  const ids = TOPICS.map((topic) => topic.id);
  assert(new Set(ids).size === ids.length, `дубли id тем: ${ids.join(", ")}`);
});

test("у каждой темы есть существующая лекция", () => {
  const lessonIds = new Set(LESSONS.map((lesson) => lesson.id));
  TOPICS.forEach((topic) => {
    assert(lessonIds.has(topic.lesson), `тема ${topic.id}: lesson=${topic.lesson} нет в LESSONS`);
  });
});

test("в каждой лекции есть темы", () => {
  LESSONS.forEach((lesson) => {
    const count = TOPICS.filter((topic) => topic.lesson === lesson.id).length;
    assert(count > 0, `лекция ${lesson.id} без тем`);
  });
});

test("у каждой темы есть вопросы", () => {
  TOPICS.forEach((topic) => {
    assert(Array.isArray(topic.questions), `тема ${topic.id}: questions не массив`);
    assert(topic.questions.length > 0, `тема ${topic.id}: нет вопросов`);
  });
});

test("тексты вопросов не повторяются", () => {
  const seen = new Map();
  ALL_QUESTIONS.forEach((question) => {
    const key = question.q.trim();
    assert(key.length > 0, "пустой текст вопроса");
    assert(!seen.has(key), `дубль вопроса: "${key.slice(0, 60)}" (уже есть в ${seen.get(key)})`);
    seen.set(key, question.topicId);
  });
});

test("у каждого вопроса ровно 4 варианта", () => {
  TOPICS.forEach((topic) => {
    topic.questions.forEach((question, index) => {
      assert(
        Array.isArray(question.options) && question.options.length === 4,
        `${label(topic, index)}: ${question.options?.length ?? 0} вариантов`
      );
    });
  });
});

test("варианты не пустые и не повторяются внутри вопроса", () => {
  TOPICS.forEach((topic) => {
    topic.questions.forEach((question, index) => {
      question.options.forEach((option, optionIndex) => {
        assert(typeof option === "string" && option.trim().length > 0, `${label(topic, index)}: пустой вариант ${optionIndex}`);
      });
      assert(new Set(question.options).size === 4, `${label(topic, index)}: повторяются варианты`);
    });
  });
});

test("correct указывает на существующий вариант", () => {
  TOPICS.forEach((topic) => {
    topic.questions.forEach((question, index) => {
      assert(
        Number.isInteger(question.correct) && question.correct >= 0 && question.correct < question.options.length,
        `${label(topic, index)}: correct=${question.correct}`
      );
    });
  });
});

test("у каждого вопроса есть пояснение", () => {
  TOPICS.forEach((topic) => {
    topic.questions.forEach((question, index) => {
      assert(
        typeof question.explain === "string" && question.explain.trim().length >= 20,
        `${label(topic, index)}: нет внятного explain`
      );
    });
  });
});

test("ALL_QUESTIONS собран из всех тем", () => {
  const expected = TOPICS.reduce((sum, topic) => sum + topic.questions.length, 0);
  assert(ALL_QUESTIONS.length === expected, `ожидалось ${expected}, получено ${ALL_QUESTIONS.length}`);
  ALL_QUESTIONS.forEach((question) => {
    assert(question.topicId, "у вопроса нет topicId");
    assert(question.topicTitle, "у вопроса нет topicTitle");
  });
});

test("практика: id задач уникальны", () => {
  const ids = PRACTICE_TASKS.map((task) => task.id);
  assert(new Set(ids).size === ids.length, "дубли id задач");
});

test("практика: уровень существует", () => {
  const levels = new Set(PRACTICE_LEVELS.map((level) => level.id));
  PRACTICE_TASKS.forEach((task) => assert(levels.has(task.level), `${task.id}: нет уровня ${task.level}`));
});

test("практика: есть заготовка class Main", () => {
  PRACTICE_TASKS.forEach((task) => {
    assert(task.starter.includes("class Main"), `${task.id}: в starter нет class Main`);
  });
});

test("практика: корректная проверка", () => {
  const types = new Set(["exact", "containsAll"]);
  PRACTICE_TASKS.forEach((task) => {
    assert(task.check && types.has(task.check.type), `${task.id}: неверный тип проверки`);
    if (task.check.type === "exact") {
      assert(typeof task.check.value === "string" && task.check.value.length > 0, `${task.id}: пустое value`);
    } else {
      assert(Array.isArray(task.check.value) && task.check.value.length > 0, `${task.id}: пустой список value`);
    }
  });
});

test("практика: есть решение и корректный codeIncludes", () => {
  PRACTICE_TASKS.forEach((task) => {
    assert(typeof task.solution === "string" && task.solution.includes("class Main"), `${task.id}: нет решения`);
    if (task.check.codeIncludes !== undefined) {
      assert(Array.isArray(task.check.codeIncludes), `${task.id}: codeIncludes не массив`);
      task.check.codeIncludes.forEach((part) => assert(typeof part === "string" && part.length > 0, `${task.id}: пустой codeIncludes`));
    }
  });
});

test("практика: есть подсказки и описание", () => {
  PRACTICE_TASKS.forEach((task) => {
    assert(Array.isArray(task.hints) && task.hints.length >= 1, `${task.id}: нет подсказок`);
    assert(task.description.trim().length > 20, `${task.id}: короткое описание`);
  });
});

test("код в вопросах — строка, если есть", () => {
  ALL_QUESTIONS.forEach((question) => {
    if (question.code === undefined) return;
    assert(typeof question.code === "string" && question.code.trim().length > 0, `${question.q}: пустой code`);
  });
});

test("объяснения неверных вариантов корректны", () => {
  ALL_QUESTIONS.forEach((question) => {
    if (question.wrong === undefined) return;
    assert(Array.isArray(question.wrong) && question.wrong.length === 4, `${question.q}: wrong не из 4 элементов`);
    question.wrong.forEach((text, index) => {
      if (index === question.correct) {
        assert(text === null, `${question.q}: у верного варианта должно быть null`);
      } else {
        assert(typeof text === "string" && text.length > 5, `${question.q}: пустое объяснение варианта ${index}`);
      }
    });
  });
});

test("лекция 7: 2 темы, 21 вопрос, формат вопросов", () => {
  const conditions = TOPICS.find((topic) => topic.id === "conditions");
  const loops = TOPICS.find((topic) => topic.id === "loops");
  assert(conditions, "нет темы conditions");
  assert(loops, "нет темы loops");
  assert(conditions.questions.length === 10, `conditions: ${conditions.questions.length}`);
  assert(loops.questions.length === 11, `loops: ${loops.questions.length}`);
  for (const topic of [conditions, loops]) {
    assert(topic.lesson === 6, `${topic.id}: lesson=${topic.lesson}`);
    assert(topic.source === "лекция 7", `${topic.id}: source=${topic.source}`);
  }
  const fresh = [...conditions.questions, ...loops.questions];
  for (const question of fresh) {
    assert(question.options.length === 4, `${question.q}: вариантов ${question.options.length}`);
    assert(question.correct === 0, `${question.q}: correct=${question.correct}`);
    assert(question.explain.trim().length >= 20, `${question.q}: короткий explain`);
    assert(Array.isArray(question.wrong) && question.wrong.length === 4, `${question.q}: wrong не из 4`);
    assert(question.wrong[0] === null, `${question.q}: wrong[0] не null`);
    for (let index = 1; index < question.wrong.length; index += 1) {
      assert(
        typeof question.wrong[index] === "string" && question.wrong[index].trim().length > 5,
        `${question.q}: пустой wrong[${index}]`
      );
    }
    for (const value of [question.q, question.explain, ...question.options, ...question.wrong.slice(1)]) {
      assert(!String(value).includes("\n"), `${question.q}: перенос строки в тексте`);
    }
  }
  const codeQuestions = fresh.filter((question) => question.code);
  assert(codeQuestions.length === 11, "код не у 11 новых вопросов");
  assert(
    codeQuestions.map((question) => question.q).join("|") ===
      [
        "Что выведет код проверки возраста через if-else?",
        "Что выведет код с тернарным оператором?",
        "Что выведет switch без break?",
        "Что выведет вложенный if для числа 10?",
        "Что выведет switch с default при неизвестном дне?",
        "Что выведет код с цепочкой else if?",
        "Что выведет код со сравнением строк и отрицанием?",
        "Что выведет цикл for от 0 до 2?",
        "Что выведет цикл for с continue для чётных?",
        "Что выведет do-while для 0, 1, 2?",
        "В какой строке ошибка компиляции?",
      ].join("|"),
    "набор кодовых вопросов не совпал с §5"
  );
  const texts = ALL_QUESTIONS.map((question) => question.q.trim());
  assert(new Set(texts).size === texts.length, "дубли q по банку");
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed > 0) {
  console.error(`\n${failed} проверок упало`);
  process.exit(1);
}

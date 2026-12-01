/* Проверка целостности банка вопросов. Запуск: node tests/data.test.mjs */

import { LESSONS, TOPICS, ALL_QUESTIONS } from "../js/data.js";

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

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed > 0) {
  console.error(`\n${failed} проверок упало`);
  process.exit(1);
}

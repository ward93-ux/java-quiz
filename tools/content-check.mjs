/* Единая проверка контента курса (#134a, #134e, #138).

   Импортирует реальные данные и тот же `validateCourse`, что и тесты:
   форма лекций/тем/вопросов/карточек/практики, ссылки, дубли и
   совпадение сгенерированного фида с банком вопросов. Плюс, при наличии
   JDK, исполняемая проверка кодовых карточек/вопросов (verify-code-content).

   Запуск: npm run content:check */

import { validateCourse } from "../js/course-validate.js";
import { LECTURES } from "../js/lectures.js";
import { LESSONS, TOPICS } from "../js/data.js";
import { THEORY } from "../js/theory-cards.js";
import { PRACTICE_LEVELS, PRACTICE_TASKS } from "../js/practice.js";
import { PRACTICE_BLOCKS } from "../js/practice-blocks.js";
import { QUIZ_FEED } from "../worker/src/quiz-feed.js";
import { formatSummary, verifyCodeContent } from "./verify-code-content.mjs";

const errors = validateCourse({
  lectures: LECTURES,
  topics: TOPICS,
  theory: THEORY,
  practice: PRACTICE_TASKS,
  blocks: PRACTICE_BLOCKS,
  feed: QUIZ_FEED,
  lessons: LESSONS,
  levels: PRACTICE_LEVELS,
});

if (errors.length > 0) {
  console.error(`content:check: ${errors.length} ошибок`);
  for (const error of errors) console.error(`- ${error}`);
  if (errors.some((error) => error.startsWith("фид"))) {
    console.error("Фид устарел — запусти npm run quiz:feed");
  }
  process.exitCode = 1;
} else {
  console.log("content:check: контент курса и фид в порядке");
  /* Исполняемые Java-факты карточек/вопросов (#138). Без JDK — пропуск с
     понятным сообщением, форма контента уже проверена выше. */
  const codeCheck = await verifyCodeContent();
  if (codeCheck.skipped) {
    console.log("content:check: verify-code-content пропущен — не найден JDK (javac/java).");
  } else if (codeCheck.problems.length > 0) {
    console.error(`\ncontent:check: verify-code-content — проблем: ${codeCheck.problems.length}\n`);
    for (const problem of codeCheck.problems) console.error(`- ${problem}`);
    console.error("\nКодовые карточки/вопросы должны совпадать с реальным выводом JDK.");
    process.exitCode = 1;
  } else {
    console.log(formatSummary(codeCheck));
  }
}

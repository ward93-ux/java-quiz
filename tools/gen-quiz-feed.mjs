/* Генератор фида вопросов для квиза в Telegram (#120, шаг 1).

   Источник — `js/data.js` (банк вопросов приложения). Worker не может импортировать
   браузерный модуль напрямую, поэтому фид собирается в `worker/src/quiz-feed.js`.

   Важно: исходный порядок вариантов сохраняется как есть, `correct` — индекс в нём.
   Перемешивание делает Worker при создании поста (снимок), иначе «A» верна в 193 из
   199 вопросов — тест `quiz-feed` это проверяет.

   Запуск: node tools/gen-quiz-feed.mjs
*/

import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { TOPICS } from "../js/data.js";
import { buildQuizFeed } from "../js/course-validate.js";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const OUT = join(ROOT, "worker", "src", "quiz-feed.js");

/* Построитель фида общий с валидатором курса: проверка «фид = банк»
   и генерация не могут разойтись. */
const feed = buildQuizFeed(TOPICS);

const header = `/* СГЕНЕРИРОВАНО: node tools/gen-quiz-feed.mjs — не правь руками.
   Источник: js/data.js (${feed.length} вопросов). Порядок вариантов исходный,
   correct — индекс в нём; перемешивание делает Worker при создании поста. */

export const QUIZ_FEED = `;

writeFileSync(OUT, `${header}${JSON.stringify(feed, null, 2)};\n`);
console.log(`quiz-feed: ${feed.length} вопросов → worker/src/quiz-feed.js`);

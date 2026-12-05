/* Иконки: единый SVG-спрайт icons/sprite.svg.
   Модуль только собирает <use>, данные лежат в спрайте. */

const SPRITE = "icons/sprite.svg";

const TOPIC_KEYS = new Set([
  "computer",
  "languages",
  "choosing",
  "basics",
  "tools",
  "bytecode",
  "typing",
  "styles",
  "memory",
  "variables",
  "primitives",
  "codesnips",
  "classes",
  "methods",
]);

const CHECK_KEYS = new Set(["review", "all", "exam"]);

const use = (name, size, className = "icon", strokeWidth = 1.5) =>
  `<svg class="${className}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><use href="${SPRITE}#${name}"/></svg>`;

export const topicIcon = (key, size = 20) =>
  use(TOPIC_KEYS.has(key) ? `topic-${key}` : "topic-computer", size);

export const practiceIcon = (size = 18) => use("nav-practice", size);

/* «Разбор»: Lucide message-square-code (речевое облако с </>) из sprite.
   Живёт только в 4-й вкладке дока — класс иконки дока обязателен. */
export const explanationIcon = (size = 18) => use("nav-explanation", size, "app-nav__icon");

/* «Первая практика»: куб из sprite, 18 px в строке-блоке хаба. */
export const blockIcon = (size = 18) => use("block", size);

export const checkIcon = (key, size = 20) =>
  use(CHECK_KEYS.has(key) ? `check-${key}` : "check-all", size);

export const syncIcon = (state) =>
  `<svg class="cloud-badge__icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="${SPRITE}#cloud-${state}"/></svg>`;

export const shareIcon = (size = 16) => use("share", size);

export const chevronIcon = (className = "hints__chevron") =>
  use("chevron", 24, className, 1.8);

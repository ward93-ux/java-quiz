/* Реестр экранов: единый список, навигационные флаги и восстановление.
   Рендереры остаются в app.js (они замыкают state/deps), но выбор экрана,
   нижний док и explanation-гейт больше не дублируются по файлам. */

export const SCREEN_DEFINITIONS = [
  { id: "home", nav: true, explanation: false, render: "home", restore: "home" },
  { id: "plan", nav: false, explanation: false, render: "plan", restore: "plan" },
  { id: "lecture", nav: false, explanation: false, render: "lecture", restore: "lecture" },
  { id: "summary", nav: false, explanation: false, render: "summary", restore: "summary" },
  { id: "theory", nav: false, explanation: false, render: "theory", restore: "theory" },
  { id: "quiz", nav: false, explanation: false, render: "quiz", restore: null },
  { id: "result", nav: false, explanation: false, render: "result", restore: null },
  { id: "practice", nav: true, explanation: false, render: "practice", restore: "practice" },
  { id: "progress", nav: true, explanation: false, render: "progress", restore: "progress" },
  { id: "block", nav: false, explanation: false, render: "block", restore: "block" },
  { id: "task", nav: false, explanation: false, render: "task", restore: "task" },
  { id: "explanation", nav: true, explanation: true, render: "explanation", restore: "explanation" },
  { id: "explanation-section", nav: false, explanation: true, render: "explanation-section", restore: "explanation" },
  { id: "explanation-session", nav: false, explanation: true, render: "explanation-session", restore: "explanation" },
  { id: "explanation-code-session", nav: false, explanation: true, render: "explanation-code-session", restore: "explanation" },
  { id: "explanation-phrase-session", nav: false, explanation: true, render: "explanation-phrase-session", restore: "explanation" },
  { id: "explanation-mixed-session", nav: false, explanation: true, render: "explanation-mixed-session", restore: "explanation" },
  { id: "explanation-srs-session", nav: false, explanation: true, render: "explanation-srs-session", restore: "explanation" },
];

export const SCREEN_REGISTRY = Object.fromEntries(
  SCREEN_DEFINITIONS.map((screen) => [screen.id, screen])
);

export const NAV_SCREENS = SCREEN_DEFINITIONS.filter((screen) => screen.nav).map(
  (screen) => screen.id
);

export const EXPLANATION_SCREENS = SCREEN_DEFINITIONS.filter(
  (screen) => screen.explanation
).map((screen) => screen.id);

export const isExplanationScreen = (screen) => Boolean(SCREEN_REGISTRY[screen]?.explanation);

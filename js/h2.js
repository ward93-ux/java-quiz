/* H2 chrome: brandline home/lecture/progress.
   Разметка — чистая, состояние/перенос theme/cloud — в app.js. */

export const H2_BRANDLINE_SCREENS = Object.freeze(["home", "lecture", "progress"]);

/* 0.251 (ADR-114, этап 4): своей шапки больше нет ни у одного экрана.
   Задача получает compact только в режиме кода — это решает app.js. */
export const H2_COMPACT_SCREENS = Object.freeze([]);

/* Экраны без своего хрома: fullscreen есть, шапки нет (ADR-114: практика) */
export const H2_BARE_SCREENS = Object.freeze([
  "practice",
  "plan",
  "quiz",
  "summary",
  "theory",
  "block",
  "task",
  "result",
  "explanation",
  "explanation-section",
  "explanation-session",
  "explanation-code-session",
  "explanation-phrase-session",
  "explanation-mixed-session",
  "explanation-srs-session",
]);

export const H2_SCREENS = Object.freeze([
  ...H2_BRANDLINE_SCREENS,
  ...H2_COMPACT_SCREENS,
  ...H2_BARE_SCREENS,
]);

export const isH2Screen = (screen) => H2_SCREENS.includes(screen);
export const isBrandlineScreen = (screen) => H2_BRANDLINE_SCREENS.includes(screen);
export const isCompactScreen = (screen) => H2_COMPACT_SCREENS.includes(screen);
export const isBareScreen = (screen) => H2_BARE_SCREENS.includes(screen);

export const h2Active = ({
  telegram = false,
  supported = false,
  fullscreen = false,
  screen = "",
} = {}) => Boolean(telegram && supported && fullscreen && isH2Screen(screen));

/* Entry виден только в expanded (не в confirming/pending/fullscreen). */
export const entryVisible = ({ telegram = false, supported = false, state = "" } = {}) =>
  Boolean(telegram && supported && state === "expanded");

/* Brandline: content T, topbar-h T+32. Compact: content T+44, topbar-h T+44.
   Bare (без своего хрома, например практика): content T, topbar-h T. */
export const chromeMetrics = ({
  top = 0,
  compact = false,
  bare = false,
  brandlineHeight = 32,
  compactHeight = 44,
} = {}) => {
  const parsedTop = Math.max(0, Math.round(Number(top) || 0));
  const parsedBrandline = Math.max(0, Math.round(Number(brandlineHeight) || 0));
  const parsedCompact = Math.max(0, Math.round(Number(compactHeight) || 0));
  const chrome = compact ? parsedCompact : bare ? 0 : parsedBrandline;
  return {
    contentTop: parsedTop + (compact ? parsedCompact : 0),
    topbarH: parsedTop + chrome,
  };
};

const MARK = `<svg viewBox="0 0 64 64" fill="none" focusable="false" aria-hidden="true">
  <g fill="none" stroke="currentColor" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M11.5 15L30.5 32L11.5 49"/>
    <path d="M40.5 49H52.5"/>
  </g>
</svg>`;

export const brandlineHtml = () => `
  <div class="h2-brandline" data-h2-brandline>
    <span class="h2-brandline__mark" aria-hidden="true">${MARK}</span>
    <span class="h2-brandline__word">JAVA TIME</span>
    <span class="h2-brandline__controls">
      <span class="h2-slot h2-slot--theme" data-h2-slot="theme"></span>
      <span class="h2-slot h2-slot--cloud" data-h2-slot="cloud"></span>
    </span>
  </div>`;

/* H2 chrome: brandline и пульт home/lecture/progress.
   Разметка — чистая, состояние/перенос theme/cloud — в app.js. */

export const H2_PULT_SCREENS = Object.freeze(["home", "lecture", "progress"]);

export const H2_COMPACT_SCREENS = Object.freeze([
  "task",
  "quiz",
  "summary",
  "result",
  "block",
  "practice",
  "explanation",
  "explanation-section",
  "explanation-session",
  "explanation-code-session",
  "explanation-phrase-session",
  "explanation-mixed-session",
  "explanation-srs-session",
]);

export const H2_SCREENS = Object.freeze([...H2_PULT_SCREENS, ...H2_COMPACT_SCREENS]);

export const isH2Screen = (screen) => H2_SCREENS.includes(screen);
export const isPultScreen = (screen) => H2_PULT_SCREENS.includes(screen);
export const isCompactScreen = (screen) => H2_COMPACT_SCREENS.includes(screen);

export const h2Active = ({
  telegram = false,
  supported = false,
  fullscreen = false,
  screen = "",
} = {}) => Boolean(telegram && supported && fullscreen && isH2Screen(screen));

/* Entry виден только в expanded (не в confirming/pending/fullscreen). */
export const entryVisible = ({ telegram = false, supported = false, state = "" } = {}) =>
  Boolean(telegram && supported && state === "expanded");

/* Pult: content T, topbar-h T+32. Compact: content T+44, topbar-h T+44. */
export const chromeMetrics = ({
  top = 0,
  compact = false,
  brandlineHeight = 32,
  compactHeight = 44,
} = {}) => {
  const parsedTop = Math.max(0, Math.round(Number(top) || 0));
  const parsedBrandline = Math.max(0, Math.round(Number(brandlineHeight) || 0));
  const parsedCompact = Math.max(0, Math.round(Number(compactHeight) || 0));
  return {
    contentTop: parsedTop + (compact ? parsedCompact : 0),
    topbarH: parsedTop + (compact ? parsedCompact : parsedBrandline),
  };
};

const MARK = `<svg viewBox="0 0 64 64" fill="none" focusable="false" aria-hidden="true">
  <g fill="none" stroke="currentColor" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M11.5 15L30.5 32L11.5 49"/>
    <path d="M40.5 49H52.5"/>
  </g>
</svg>`;

export const brandlineHtml = () => `
  <div class="h2-brandline">
    <span class="h2-brandline__mark" aria-hidden="true">${MARK}</span>
    <span class="h2-brandline__word">JAVA TIME</span>
  </div>`;

export const pultHtml = () => `
  <div class="h2-pult" data-h2-pult>
    <span class="h2-pult__label">УПРАВЛЕНИЕ</span>
    <span class="h2-pult__cluster">
      <span class="h2-slot h2-slot--theme" data-h2-slot="theme"></span>
      <span class="h2-slot h2-slot--cloud" data-h2-slot="cloud"></span>
      <button class="h2-slot h2-slot--exit" type="button" data-action="exit-fullscreen"
        aria-label="Свернуть — выйти из fullscreen" title="Свернуть — выйти из fullscreen">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"
          stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
          <use href="icons/sprite.svg#chevron"/>
        </svg>
      </button>
    </span>
  </div>`;

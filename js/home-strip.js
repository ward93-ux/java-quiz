/* Стрип главной «Ур. · серия · точность» (#47, вариант R «Строка»).
   Чистая модель: значения, подписи, aria и правила 320/3-значных. */

import { levelProgress } from "./xp.js?v=0.282";
import { plural } from "./util.js?v=0.282";

export const STRIP_ICONS = {
  level: "strip-level",
  streak: "strip-streak",
  accuracy: "strip-target",
};

const asAccuracy = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.max(0, Math.min(100, Math.round(number)));
};

/* series: {current, state} где state — none | active | broken.
   Без журнала — «—» и «нет данных»; при обрыве — «—» и «серия прервана». */
export const stripModel = ({ xp = 0, series = {}, accuracy = null, width = 390 } = {}) => {
  const progress = levelProgress(xp);
  const current = Math.max(0, Math.trunc(Number(series.current) || 0));
  const hasJournal = series.state === "active" || series.state === "broken" || current > 0;
  const state = current > 0 ? "active" : hasJournal ? "broken" : "none";
  const percent = asAccuracy(accuracy);
  const narrow = Number(width) < 320;
  const threeDigitLevel = progress.level >= 100;
  const threeDigitStreak = current >= 100;
  const threeDigit = threeDigitLevel || threeDigitStreak;

  const level = {
    key: "level",
    text: threeDigitLevel ? String(progress.level) : `Ур. ${progress.level}`,
    full: `Ур. ${progress.level}`,
    label: "уровень",
    icon: STRIP_ICONS.level,
    showIcon: true,
    idle: false,
    aria: `Уровень ${progress.level}`,
  };

  const streak = {
    key: "streak",
    text: state === "active" ? String(current) : "—",
    unit: state === "active" ? plural(current, "день", "дня", "дней") : "",
    full: state === "active" ? `${current} ${plural(current, "день", "дня", "дней")}` : "—",
    label: "серия",
    icon: STRIP_ICONS.streak,
    /* Сначала гасим огонь (3-значная серия/уровень), затем «Ур.».
       На <320 огня нет совсем: остаются числа (AC-24/C30). */
    showIcon: !narrow && !threeDigit,
    idle: state !== "active",
    state,
    aria:
      state === "active"
        ? `Серия: ${current} ${plural(current, "день", "дня", "дней")}`
        : state === "broken"
          ? "Серия прервана"
          : "Серия: нет данных",
  };

  const target = {
    key: "accuracy",
    text: percent === null ? "—" : `${percent}%`,
    full: percent === null ? "—" : `${percent}%`,
    label: "точность",
    icon: STRIP_ICONS.accuracy,
    showIcon: true,
    idle: percent === null,
    aria: percent === null ? "Точность: нет данных" : `Точность: ${percent}%`,
  };

  return {
    width: Number(width) || 390,
    compact: Number(width) < 390,
    level,
    streak,
    accuracy: target,
    cells: [level, streak, target],
    threeDigit,
  };
};

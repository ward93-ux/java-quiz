/* Токены и каскад пилота: css/styles.css (AC-01…AC-06, AC-63, AC-14 grep).
   Проверки текстовые: файл читается как строка, браузер не нужен. */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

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

const norm = (value) => String(value).replace(/\s+/g, "").toLowerCase();

const css = readFileSync(join(ROOT, "css/styles.css"), "utf8");

/* ---------- Разбор :root-блоков ---------- */

const blockAt = (source, start) => {
  const open = source.indexOf("{", start);
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    else if (source[index] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(open + 1, index);
    }
  }
  throw new Error("незакрытый блок");
};

const declarations = (body) => {
  const map = new Map();
  body
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .forEach((part) => {
      const colon = part.indexOf(":");
      if (colon < 0) return;
      const name = part.slice(0, colon).trim();
      const value = part.slice(colon + 1).trim();
      if (name.startsWith("--")) map.set(name, value);
    });
  return map;
};

const darkStart = css.indexOf(":root {");
const lightStart = css.indexOf(':root[data-theme="light"] {');
assert(darkStart >= 0 && lightStart > darkStart, "не найдены оба :root-блока");

const dark = declarations(blockAt(css, darkStart));
const light = declarations(blockAt(css, lightStart));

const expectTokens = (map, expected, label) => {
  Object.entries(expected).forEach(([name, value]) => {
    assert(map.has(name), `${label}: нет ${name}`);
    assert(
      norm(map.get(name)) === norm(value),
      `${label}: ${name} = «${map.get(name)}», ожидалось «${value}»`
    );
  });
};

/* ---------- AC-01: тёмная тема ---------- */

test("AC-01: тёмные токены §7", () => {
  expectTokens(
    dark,
    {
      "--bg": "#0d0f12",
      "--surface": "#14171b",
      "--surface-2": "#1a1f24",
      "--line": "#252a31",
      "--line-2": "#343b44",
      "--control": "#5d6773",
      "--text": "#e9edf2",
      "--text-2": "#a7b2be",
      "--text-3": "#7f8a96",
      "--accent": "#f89820",
      "--accent-soft": "rgba(248, 152, 32, 0.13)",
      "--accent-line": "rgba(248, 152, 32, 0.45)",
      "--accent-ink": "#20160a",
      "--ok": "#4cc38a",
      "--ok-fill": "rgba(76, 195, 138, 0.22)",
      "--bad": "#ff6b5f",
      "--bad-fill": "rgba(255, 107, 95, 0.22)",
      "--code-bg": "#0a0c0f",
      "--code-fg": "#dfe6ed",
      "--tint": "rgba(255,255,255,0.045)",
      "--focus": "#f89820",
    },
    "dark"
  );
});

/* ---------- AC-02: светлая тема ---------- */

test("AC-02: светлые токены §7", () => {
  expectTokens(
    light,
    {
      "--bg": "#f3f1ec",
      "--surface": "#fbfaf7",
      "--surface-2": "#eae6dd",
      "--line": "#ded9ce",
      "--line-2": "#cbc4b6",
      "--control": "#8e8677",
      "--text": "#191c20",
      "--text-2": "#4e565f",
      "--text-3": "#5f6871",
      "--accent": "#a34f06",
      "--accent-ink": "#fffdf8",
      "--ok": "#16703f",
      "--bad": "#a72a20",
      "--focus": "#a34f06",
    },
    "light"
  );
});

/* ---------- AC-03: шкалы и ритм ---------- */

test("AC-03: шкалы 12–48, отступы, радиусы, тап, шапка, док, движение, z", () => {
  expectTokens(
    dark,
    {
      "--fs-12": "12px",
      "--fs-14": "14px",
      "--fs-16": "16px",
      "--fs-18": "18px",
      "--fs-20": "20px",
      "--fs-24": "24px",
      "--fs-32": "32px",
      "--fs-48": "48px",
      "--sp-1": "4px",
      "--sp-2": "8px",
      "--sp-3": "12px",
      "--sp-4": "16px",
      "--sp-5": "24px",
      "--sp-6": "32px",
      "--sp-7": "48px",
      "--r-4": "4px",
      "--r-8": "8px",
      "--r-10": "10px",
      "--tap": "44px",
      "--topbar": "52px",
      "--dock": "56px",
      "--dur": "160ms",
      "--ease": "cubic-bezier(0.22, 1, 0.36, 1)",
      "--z-dock": "8",
      "--z-topbar": "20",
      "--z-sheet": "40",
    },
    "dark"
  );
});

/* ---------- AC-04: алиасы и перенесённые --tint-* ---------- */

test("AC-04: алиасы 0.170 → A, --faint, --accent-bright, --tint-soft/strong", () => {
  const aliases = [
    "--card",
    "--card-hover",
    "--border",
    "--border-strong",
    "--border-soft",
    "--muted",
    "--text-soft",
    "--faint",
    "--topbar-bg",
    "--nav-bg",
    "--btn-bg",
    "--btn-hover",
    "--on-accent",
    "--accent-on-soft",
    "--accent-bright",
    "--accent-rgb",
    "--ok-rgb",
    "--bad-rgb",
    "--radius",
    "--shadow",
    "--dim-opacity",
    "--fs-xs",
    "--fs-sm",
    "--fs-md",
    "--fs-lg",
    "--fs-xl",
    "--fs-2xl",
  ];
  aliases.forEach((name) => assert(dark.has(name), `dark: нет алиаса ${name}`));
  assert(norm(dark.get("--faint")) === norm("var(--text-3)"), "--faint не указывает на --text-3");
  assert(dark.get("--accent-bright").trim() !== "", "--accent-bright пуст");
  assert(norm(dark.get("--tint-soft")) === "var(--tint-soft)", "тёмный --tint-soft потерян");
  assert(norm(dark.get("--tint-strong")) === "var(--tint-strong)", "тёмный --tint-strong потерян");
  assert(
    norm(light.get("--tint-soft")) === "rgba(16,23,31,0.03)",
    `light --tint-soft: ${light.get("--tint-soft")}`
  );
  assert(
    norm(light.get("--tint-strong")) === "rgba(16,23,31,0.06)",
    `light --tint-strong: ${light.get("--tint-strong")}`
  );
});

/* ---------- AC-05: плоский фон, 0.62, без transition: all ---------- */

test("AC-05: body без radial-gradient, --dim-opacity 0.62, нет transition: all", () => {
  const body = css.slice(css.indexOf("body {"), css.indexOf(".app {"));
  assert(!body.includes("radial-gradient"), "у body остался radial-gradient");
  assert(norm(dark.get("--dim-opacity")) === "0.62", `dark dim: ${dark.get("--dim-opacity")}`);
  assert(norm(light.get("--dim-opacity")) === "0.62", `light dim: ${light.get("--dim-opacity")}`);
  assert(!/transition\s*:\s*all/.test(css), "в файле есть transition: all");
});

/* ---------- AC-06: маркеры, удалённые селекторы, баланс ---------- */

const START_MARKER = "/* === PILOT v0.3: главная и оболочка — начало === */";
const END_MARKER = "/* === PILOT v0.3: главная и оболочка — конец === */";
/* Волна 2: после END пилота допустим блок WAVE 2 до своего END, затем
   волна 2b — до своего END, после которого — только перевод строки
   (санкционированная правка одной ассерции под цепочку wave-блоков). */
const WAVE_START_MARKER = "/* === WAVE 2 v0.2: квиз и результат — начало === */";
const WAVE_END_MARKER = "/* === WAVE 2 v0.2: квиз и результат — конец === */";
const WAVE2B_START_MARKER = "/* === WAVE 2b v1.0: лекция и конспект — начало === */";
const WAVE2B_END_MARKER = "/* === WAVE 2b v1.0: лекция и конспект — конец === */";
const WAVE2C_START_MARKER = "/* === WAVE 2c v1.0: прогресс — начало === */";
const WAVE2C_END_MARKER = "/* === WAVE 2c v1.0: прогресс — конец === */";

test("AC-06: маркеры блока и закрывающий маркер последний", () => {
  const start = css.indexOf(START_MARKER);
  const end = css.indexOf(END_MARKER);
  assert(start >= 0, "нет начального маркера");
  assert(end > start, "нет конечного маркера");
  let tail = css.slice(end + END_MARKER.length);
  const chain = [
    [WAVE_START_MARKER, WAVE_END_MARKER, "WAVE 2"],
    [WAVE2B_START_MARKER, WAVE2B_END_MARKER, "WAVE 2b"],
    [WAVE2C_START_MARKER, WAVE2C_END_MARKER, "WAVE 2c"],
    ["/* === WAVE 2d v1.0: задача практики — начало === */", "/* === WAVE 2d v1.0: задача практики — конец === */", "WAVE 2d"],
  ];
  chain.forEach(([waveStart, waveEnd, label]) => {
    const from = tail.indexOf(waveStart);
    if (from < 0) return;
    const to = tail.indexOf(waveEnd, from);
    assert(to > from, `блок ${label} не закрыт`);
    tail = tail.slice(0, from) + tail.slice(to + waveEnd.length);
  });
  assert(tail.trim() === "", "после закрывающего маркера есть контент");
});

test("AC-06: удалённые селекторы и остатки хвоста шапки", () => {
  const forbidden = [
    "body.is-compact .topbar",
    "body.is-compact .topbar__inner",
    "body.is-compact .brand",
    "body.is-compact .brand__logo",
    "body.is-compact .brand__title",
    "body.is-compact .brand__subtitle",
    "@media (max-width: 479.98px)",
    "@media (min-width: 45.06em)",
    "@media (max-width: 720px)",
    "padding-bottom: calc(96px",
    "Разметка в index.html",
    '<a class="brand"',
    ".app { padding: 16px 14px 30px",
  ];
  forbidden.forEach((needle) => assert(!css.includes(needle), `в файле осталось «${needle}»`));
});

test("AC-06: баланс скобок и не тронутые правила 560", () => {
  let depth = 0;
  for (const char of css) {
    if (char === "{") depth += 1;
    else if (char === "}") depth -= 1;
    assert(depth >= 0, "лишняя закрывающая скобка");
  }
  assert(depth === 0, `баланс скобок: ${depth}`);
  const mediaStart = css.lastIndexOf("@media (max-width: 560px)");
  const media = css.slice(mediaStart, css.indexOf("\n}\n", mediaStart));
  assert(media.includes(".pill"), "в @media 560 пропал .pill");
  assert(media.includes(".stat"), "в @media 560 пропал .stat");
  assert(css.includes(".lecture-block__title"), "пропало правило вне скоупа .lecture-block__title");
  assert(css.includes(".task-row"), "пропало правило вне скоупа .task-row");
});

/* ---------- AC-63: hover только в media ---------- */

test("AC-63: три hover-селектора только внутри @media (hover: hover)", () => {
  const ranges = [];
  let from = 0;
  while (true) {
    const start = css.indexOf("@media (hover: hover) and (pointer: fine)", from);
    if (start < 0) break;
    const open = css.indexOf("{", start);
    let depth = 0;
    for (let index = open; index < css.length; index += 1) {
      if (css[index] === "{") depth += 1;
      else if (css[index] === "}") {
        depth -= 1;
        if (depth === 0) {
          ranges.push([start, index]);
          from = index + 1;
          break;
        }
      }
    }
  }
  assert(ranges.length >= 2, `медиа-блоков: ${ranges.length}`);

  const inside = (index) => ranges.some(([start, end]) => index > start && index < end);

  [".btn:hover", ".app-nav__item:hover", ".topbar__back:hover"].forEach((selector) => {
    let index = css.indexOf(selector);
    let found = 0;
    while (index >= 0) {
      found += 1;
      assert(inside(index), `${selector} вне @media (hover: hover)`);
      index = css.indexOf(selector, index + selector.length);
    }
    assert(found > 0, `${selector} не найден`);
  });
  assert(!css.includes(".btn--primary:hover:not(:disabled)"), "старый primary-hover не удалён");
});

/* ---------- AC-14 (grep): цвета из одного helper ---------- */

test("AC-14: theme.js/telegram.js без старой палитры, hex из helper", () => {
  const theme = readFileSync(join(ROOT, "js/theme.js"), "utf8");
  const telegram = readFileSync(join(ROOT, "js/telegram.js"), "utf8");
  [theme, telegram].forEach((source, index) => {
    const label = index === 0 ? "theme.js" : "telegram.js";
    assert(!source.includes("#0b0f14"), `${label}: старый тёмный hex`);
    assert(!source.includes("#f4f6f8"), `${label}: старый светлый hex`);
  });
  assert(theme.includes("#0d0f12") && theme.includes("#f3f1ec"), "theme.js: нет новых hex");
  assert(theme.includes("THEME_HEX"), "theme.js: нет единого helper");
  assert(telegram.includes("themeColor("), "telegram.js: цвет не из helper");
  assert(!/#[0-9a-fA-F]{6}/.test(telegram), "telegram.js: hex захардкожен");
});

/* ---------- Итог ---------- */

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);

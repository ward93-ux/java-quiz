/* H2 home/lecture/progress: чистые расчёты, brandline controls, CSS и entry.
   Без браузера; bbox/headless — tests/h2-headless.test.mjs. */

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

const {
  H2_SCREENS,
  H2_BRANDLINE_SCREENS,
  H2_COMPACT_SCREENS,
  isH2Screen,
  isBrandlineScreen,
  isCompactScreen,
  isBareScreen,
  h2Active,
  entryVisible,
  chromeMetrics,
  brandlineHtml,
} = await import("../js/h2.js");
const { shouldAutoExit } = await import("../js/task-editor.js");

/* #121: канон типографики живёт в токенах --fs-N. Разворачиваем их обратно
   в пиксели, чтобы ожидания ниже продолжали читаться как раньше. */
const css = readFileSync(join(ROOT, "css/styles.css"), "utf8").replace(
  /var\(--fs-(\d+)\)/g,
  (_match, size) => `${size}px`
);
const home = readFileSync(join(ROOT, "js/screens/home.js"), "utf8");
const lecture = readFileSync(join(ROOT, "js/screens/lecture.js"), "utf8");
const progress = readFileSync(join(ROOT, "js/screens/progress.js"), "utf8");
const cloudSetup = readFileSync(join(ROOT, "js/cloud-setup.js"), "utf8");
const appSource = readFileSync(join(ROOT, "js/app.js"), "utf8");
const editorSource = readFileSync(join(ROOT, "js/task-editor.js"), "utf8");
const themeSource = readFileSync(join(ROOT, "js/theme.js"), "utf8");
const html = readFileSync(join(ROOT, "index.html"), "utf8");

const parseRules = (source) => {
  const stripped = source.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [];
  const stack = [];
  let buffer = "";
  let index = 0;
  while (index < stripped.length) {
    const char = stripped[index];
    if (char === "{") {
      const prelude = buffer.trim();
      buffer = "";
      if (prelude.startsWith("@")) {
        stack.push(prelude);
        index += 1;
        continue;
      }
      let depth = 1;
      let cursor = index + 1;
      let body = "";
      while (cursor < stripped.length) {
        const inner = stripped[cursor];
        if (inner === "{") depth += 1;
        else if (inner === "}") {
          depth -= 1;
          if (depth === 0) break;
        }
        body += inner;
        cursor += 1;
      }
      rules.push({
        selector: prelude,
        selectors: prelude.split(",").map((part) => part.trim()).filter(Boolean),
        body,
        media: stack.slice(),
      });
      index = cursor + 1;
      continue;
    }
    if (char === "}") {
      stack.pop();
      buffer = "";
      index += 1;
      continue;
    }
    if (char === ";") {
      buffer = "";
      index += 1;
      continue;
    }
    buffer += char;
    index += 1;
  }
  return rules;
};

const rules = parseRules(css);
const ruleFor = (selector) => rules.find((rule) => rule.selectors.includes(selector));
const has = (rule, name, pattern) =>
  rule &&
  rule.body
    .split(";")
    .map((part) => part.trim())
    .some((part) => {
      const colon = part.indexOf(":");
      if (colon < 0) return false;
      return part.slice(0, colon).trim() === name && pattern.test(part.slice(colon + 1).trim());
    });
const narrow = (selector) =>
  rules.find(
    (rule) =>
      rule.selectors.includes(selector) && rule.media.some((media) => media.includes("359.98"))
  );

/* ---------- Чистые правила ---------- */

test("H2 Scope B: brandline 3, compact только задача в коде, остальные bare", () => {
  assert(H2_BRANDLINE_SCREENS.join("|") === "home|lecture|progress", H2_BRANDLINE_SCREENS.join("|"));
  /* 0.251: своих compact-экранов не осталось, задача — только в режиме кода */
  assert(H2_COMPACT_SCREENS.length === 0, `compact: ${H2_COMPACT_SCREENS.join(",")}`);
  /* 0.251: result и «Разбор» — bare, у них теперь есть контекст в контенте */
  ["result", "explanation", "explanation-section", "explanation-session",
   "explanation-code-session", "explanation-phrase-session", "explanation-mixed-session",
   "explanation-srs-session"].forEach((screen) => {
    assert(!isCompactScreen(screen), `${screen} без compact`);
    assert(isBareScreen(screen), `${screen} в bare-списке`);
  });
  /* 0.248: у практики в fullscreen своего хрома нет (ADR-114, этап 1) */
  assert(!isCompactScreen("practice"), "practice без compact");
  /* 0.249: quiz/summary/block тоже без шапки (ADR-114, этап 2) */
  ["quiz", "summary", "block", "theory"].forEach((screen) => {
    assert(!isCompactScreen(screen), `${screen} без compact`);
    assert(isBareScreen(screen), `${screen} в bare-списке`);
  });

  /* 0.250: задача без шапки в обычном режиме, compact только в режиме кода */
  assert(!isCompactScreen("task"), "task не в базовом compact");
  assert(isBareScreen("task"), "task в bare-списке");
  assert(isH2Screen("practice"), "practice остаётся H2-экраном");
  assert(H2_SCREENS.length === 18, `всего: ${H2_SCREENS.length}`);
  /* #47: экран «План на сегодня» — bare, контекст и «На главную» в контенте */
  assert(isBareScreen("plan"), "plan в bare-списке");
  assert(isH2Screen("home") && isH2Screen("summary") && isH2Screen("quiz"), "Scope B");
  assert(!isH2Screen("home2") && !isH2Screen(""), "не Scope B");
  assert(
    h2Active({ telegram: true, supported: true, fullscreen: true, screen: "summary" }) === true,
    "summary fullscreen"
  );
  assert(
    h2Active({ telegram: false, supported: true, fullscreen: true, screen: "task" }) === false,
    "не TG"
  );
  assert(
    h2Active({ telegram: true, supported: true, fullscreen: false, screen: "task" }) === false,
    "expanded"
  );
  assert(isBrandlineScreen("home") && !isBrandlineScreen("task"), "brandline/compact");
});

test("entry виден только в expanded", () => {
  ["unsupported", "confirming", "pending-enter", "fullscreen", "pending-exit"].forEach((state) => {
    assert(
      entryVisible({ telegram: true, supported: true, state }) === false,
      `state ${state}`
    );
  });
  assert(entryVisible({ telegram: true, supported: true, state: "expanded" }) === true, "expanded");
  assert(entryVisible({ telegram: false, supported: true, state: "expanded" }) === false, "не TG");
  assert(entryVisible({ telegram: true, supported: false, state: "expanded" }) === false, "нет API");
});

test("chromeMetrics: brandline T/T+32, compact T+44/T+44", () => {
  assert(chromeMetrics({ top: 105 }).contentTop === 105, "brandline content 105");
  assert(chromeMetrics({ top: 105 }).topbarH === 137, "brandline topbar 137");
  assert(chromeMetrics({ top: 93 }).topbarH === 125, "brandline 125");
  assert(chromeMetrics({ top: 66 }).topbarH === 98, "brandline 98");
  assert(chromeMetrics({ top: 0 }).topbarH === 32, "brandline 32");
  assert(chromeMetrics({ top: 105, compact: true }).contentTop === 149, "compact content 149");
  assert(chromeMetrics({ top: 105, compact: true }).topbarH === 149, "compact 149");
  assert(chromeMetrics({ top: 93, compact: true }).topbarH === 137, "compact 137");
  assert(chromeMetrics({ top: 66, compact: true }).topbarH === 110, "compact 110");
  assert(chromeMetrics({ top: 0, compact: true }).contentTop === 44, "compact 44");
});

test("разметка brandline: mark, wordmark, theme/cloud справа, без exit", () => {
  const brand = brandlineHtml();
  assert(brand.includes("h2-brandline__mark"), "mark");
  assert(brand.includes("JAVA TIME"), "wordmark");
  assert(brand.includes("h2-brandline__controls"), "controls");
  assert(brand.includes('data-h2-slot="theme"'), "theme slot");
  assert(brand.includes('data-h2-slot="cloud"'), "cloud slot");
  assert(!brand.includes("exit-fullscreen"), "no exit");
  assert(!brand.includes("УПРАВЛЕНИЕ"), "no pult label");
  assert(!brand.includes("cloud-dot"), "точка облака");
  assert(brand.indexOf("h2-brandline__word") < brand.indexOf("h2-brandline__controls"), "theme/cloud right");
});

test("экраны: brandline без пульта", () => {
  [home, lecture, progress].forEach((source, index) => {
    assert(source.includes("brandlineHtml()"), `brandline ${index}`);
    assert(!source.includes("pultHtml()"), `no pult ${index}`);
  });
  assert(home.includes('class="h2-hero-kicker"'), "home kicker");
  assert(lecture.includes("summaryCard"), "lecture summary");
  assert(!html.includes("УПРАВЛЕНИЕ"), "no pult label in shell");
  assert(!html.includes("h2-pult"), "no pult in shell");
  assert(!html.includes("exit-fullscreen"), "no exit in shell");
});

/* ---------- CSS ---------- */

test("is-h2 скрывает topbar и задаёт content top", () => {
  const topbar = ruleFor("html.is-h2 .topbar");
  assert(topbar && has(topbar, "display", /^none$/), "topbar display none");
  const app = ruleFor("html.is-h2 .app");
  assert(app && has(app, "padding-top", /^var\(--h2-content-top, 0px\)$/), "app padding-top");
});

test("brandline: 32, mark 24, wordmark 10/.16em; 320 — 10/.1em", () => {
  const brand = ruleFor(".h2-brandline");
  assert(brand && has(brand, "height", /^32px$/), "height 32");
  assert(brand && has(brand, "gap", /^8px$/), "gap 8");
  assert(brand && has(brand, "display", /^none$/), "hidden expanded");
  const shown = ruleFor("html.is-h2 .h2-brandline");
  assert(shown && has(shown, "display", /^flex$/), "flex in H2");
  const mark = ruleFor(".h2-brandline__mark");
  assert(mark && has(mark, "width", /^24px$/) && has(mark, "height", /^24px$/), "mark 24");
  const word = ruleFor(".h2-brandline__word");
  assert(word && has(word, "font", /^600 10px\/1 var\(--font-mono\)$/), "word 10/600");
  assert(word && has(word, "letter-spacing", /^\.16em$/), "word .16");
  const small = narrow(".h2-brandline__word");
  assert(small && has(small, "font-size", /^10px$/) && has(small, "letter-spacing", /^\.1em$/), "320 word");
});

test("brandline controls: 32 visual, 44 hit, theme/cloud right", () => {
  const controls = ruleFor(".h2-brandline__controls");
  assert(controls && has(controls, "height", /^32px$/), "controls 32");
  assert(controls && has(controls, "gap", /^12px$/), "gap 12");
  assert(controls && has(controls, "margin-left", /^auto$/), "right");
  const slot = ruleFor(".h2-slot");
  assert(slot && has(slot, "width", /^32px$/) && has(slot, "height", /^32px$/), "slot 32");
  assert(slot && has(slot, "position", /^relative$/), "slot relative");
  const theme = ruleFor(".h2-brandline .theme-btn");
  assert(theme && has(theme, "min-width", /^44px$/) && has(theme, "height", /^44px$/), "hit 44");
  assert(theme && has(theme, "padding", /^6px$/), "visual 32");
  assert(theme && has(theme, "position", /^absolute$/), "overhang");
  assert(theme && has(theme, "transition", /color \.18s/), "colors 180");
  assert(theme && has(theme, "grid-template-columns", /^auto auto$/), "two columns");
  assert(theme && has(theme, "justify-content", /^end$/), "icon at right");
  assert(theme && has(theme, "width", /^max-content$/), "grows in flow");
  assert(theme && has(theme, "right", /^0$/), "anchored right");
  assert(theme && has(theme, "overflow", /^visible$/), "label overhang");
  const label = ruleFor(".h2-brandline .theme-btn__text");
  assert(label && has(label, "grid-column", /^2$/), "label second");
  assert(label && has(label, "grid-row", /^1$/), "label row");
  assert(label && !has(label, "position", /^absolute$/), "label in flow");
  const baseLabel = ruleFor(".theme-btn__text");
  assert(baseLabel && has(baseLabel, "max-width", /^0$/), "label collapsed");
  assert(baseLabel && has(baseLabel, "opacity", /^0$/), "label hidden");
  assert(baseLabel && has(baseLabel, "transform", /translateX\(-4px\)/), "label slide");
  assert(baseLabel && has(baseLabel, "transition", /max-width 0\.18s/), "label width 180");
  assert(baseLabel && has(baseLabel, "transition", /opacity 0\.12s/), "label fade 120");
  const reveal = ruleFor(".theme-btn.is-reveal .theme-btn__text");
  assert(reveal && has(reveal, "max-width", /^46px$/), "label 46");
  assert(reveal && has(reveal, "opacity", /^1$/), "label visible");
  assert(reveal && has(reveal, "transform", /^none$/), "label final");
  const revealGap = ruleFor(".h2-brandline .theme-btn.is-reveal");
  assert(revealGap && has(revealGap, "column-gap", /^6px$/), "gap 6");
  const iconRule = ruleFor(".h2-brandline .theme-btn [data-theme-icon]");
  assert(iconRule && has(iconRule, "grid-column", /^1$/), "icon first");
  assert(iconRule && !has(iconRule, "transform", /translateX\(4px\)/), "icon не сдвигается вправо");
  const icon = ruleFor(".h2-brandline .theme-btn [data-theme-icon] svg");
  assert(icon && has(icon, "width", /^17px$/), "theme icon 17");
  const cloud = ruleFor(".h2-brandline .cloud-badge");
  assert(cloud && has(cloud, "width", /^44px$/) && has(cloud, "padding", /^6px$/), "cloud 44/6");
  const cloudIcon = ruleFor(".h2-brandline .cloud-badge__icon");
  assert(cloudIcon && has(cloudIcon, "width", /^17px$/), "cloud icon 17");
});

test("theme/cloud в brandline: 5 состояний, cross-fade 150, без точки", () => {
  const layer = ruleFor(".cloud-badge__layer");
  assert(layer && has(layer, "transition", /opacity 150ms/), "layer 150");
  ["synced", "saving", "offline", "error", "initial"].forEach((state) => {
    assert(
      rules.some((rule) =>
        rule.selectors.some(
          (selector) =>
            selector.includes(`.cloud-badge[data-state="${state}"]`) &&
            selector.includes(`[data-cloud-icon="${state}"]`)
        )
      ),
      `state ${state}`
    );
  });
  assert(!css.includes(".cloud-dot"), "cloud-dot");
});

test("home H2: 24/650/1.1, meta 10, meter 4, padding 14; 320 — 11/20", () => {
  const hero = ruleFor("html.is-h2 .home-hero");
  assert(hero && has(hero, "padding", /^14px$/), "padding 14");
  assert(hero && has(hero, "border-radius", /^var\(--r-10\)$/), "radius");
  const title = ruleFor("html.is-h2 .home-hero__title");
  assert(title && has(title, "font-size", /^24px$/), "24");
  assert(title && has(title, "font-weight", /^650$/), "650");
  assert(title && has(title, "line-height", /^1\.1$/), "1.1");
  assert(title && has(title, "letter-spacing", /^-\.035em$/), "-.035");
  assert(has(ruleFor("html.is-h2 .home-hero__meta"), "font", /10px\/1\.45/), "meta 10");
  assert(has(ruleFor("html.is-h2 .meter"), "height", /^4px$/), "meter 4");
  const smallHero = narrow("html.is-h2 .home-hero");
  assert(smallHero && has(smallHero, "padding", /^11px$/), "320 padding 11");
  const smallTitle = narrow("html.is-h2 .home-hero__title");
  assert(smallTitle && has(smallTitle, "font-size", /^20px$/), "320 title 20");
});

test("entry: 44 hit/32 visual/17 icon, скрыт по умолчанию, перед theme", () => {
  const entry = ruleFor(".topbar__entry");
  assert(entry && has(entry, "width", /^44px$/) && has(entry, "height", /^44px$/), "44");
  assert(entry && has(entry, "padding", /^6px$/), "visual 32");
  assert(entry && has(entry, "border", /^0$/), "no border");
  assert(entry && has(entry, "background", /^none$/), "no bg");
  assert(ruleFor(".topbar__entry[hidden]"), "hidden rule");
  const icon = ruleFor(".topbar__entry svg");
  assert(icon && has(icon, "width", /^17px$/) && has(icon, "transform", /^rotate\(180deg\)$/), "icon 17 up");
  const entryAt = html.indexOf('id="topbar-entry"');
  const themeAt = html.indexOf('id="theme-btn"');
  assert(entryAt >= 0 && themeAt > entryAt, "entry перед theme");
  assert(html.includes('aria-label="Развернуть на весь экран"'), "aria");
  assert(html.includes('title="Развернуть на весь экран"'), "title");
});

test("cloud-setup: 5 слоёв, role=img, существующий #cloud-badge", () => {
  ["synced", "saving", "offline", "error", "initial"].forEach((state) =>
    assert(cloudSetup.includes(`"${state}"`), `state ${state}`)
  );
  assert(cloudSetup.includes("cloud-badge__layer"), "layer markup");
  assert(cloudSetup.includes('querySelector(".cloud-badge__layer")'), "innerHTML не пересобирается");
  assert(cloudSetup.includes('setAttribute("role", "img")'), "role img");
  assert(cloudSetup.includes("onFullscreenChange"), "fullscreen callback");
  assert(cloudSetup.includes("onViewportChange"), "viewport callback");
  assert(appSource.includes("is-h2-compact"), "app compact class");
  assert(appSource.includes("h2-compact-condition"), "app compact condition");
  assert(appSource.includes("mountBrandlineNodes"), "app brandline mount");
  assert(!appSource.includes("h2-pult") && !appSource.includes("mountPult"), "app no pult");
  assert(appSource.includes("onFullscreenChange: () => syncH2Content()"), "app fullscreen sync");
  assert(appSource.includes("onViewportChange: () => {"), "app viewport callback");
  assert(/onViewportChange:[\s\S]{0,120}syncH2Content\(\);[\s\S]{0,80}splashTStable\(\);/.test(appSource), "viewport sync");
  assert(
    appSource.includes('onFullscreenUnsupported: () => toast("Полноэкранный режим недоступен")'),
    "app unsupported toast"
  );
});

test("compact 44: sticky top T, height 44, bg, inset line, без exit", () => {
  const compact = ruleFor(".h2-compact");
  assert(compact && has(compact, "position", /^sticky$/), "sticky");
  assert(compact && has(compact, "top", /^var\(--jq-top, 0px\)$/), "top jq");
  assert(compact && has(compact, "height", /^44px$/), "height 44");
  assert(compact && has(compact, "z-index", /^6$/), "z 6");
  assert(compact && has(compact, "background", /^var\(--bg\)$/), "bg");
  assert(compact && has(compact, "box-shadow", /inset 0 -1px 0 var\(--line\)/), "inset line");
  assert(compact && has(compact, "padding", /^0 8px 0 0$/), "padding-right 8");
  assert(compact && has(compact, "display", /^none$/), "hidden expanded");
  const shown = ruleFor("html.is-h2-compact .h2-compact");
  assert(shown && has(shown, "display", /^flex$/), "flex in compact");
  const app = ruleFor("html.is-h2-compact .app");
  assert(app && has(app, "padding-top", /^0$/), "app padding 0");
  assert(app && has(app, "min-height", /calc\(100dvh - var\(--h2-content-top, 0px\)\)/), "app min-height compact");
});

test("compact: back/title/condition, без exit", () => {
  const back = ruleFor(".h2-compact__back");
  assert(back && has(back, "width", /^44px$/) && has(back, "height", /^44px$/), "back 44");
  const title = ruleFor(".h2-compact__title");
  assert(title && has(title, "font", /^600 13px\/1\.2 var\(--font-ui\)$/), "title 13/600");
  assert(title && has(title, "text-overflow", /^ellipsis$/), "ellipsis");
  assert(title && has(title, "white-space", /^nowrap$/), "nowrap");
  const condition = ruleFor(".h2-compact__condition");
  assert(condition && has(condition, "min-height", /^44px$/), "condition 44");
  assert(condition && has(condition, "padding", /^0 10px$/), "condition padding");
  assert(condition && has(condition, "border", /^1px solid var\(--line-2\)$/), "border");
  assert(condition && has(condition, "border-radius", /^8px$/), "radius 8");
  assert(condition && has(condition, "font", /^10px\/1 var\(--font-mono\)$/), "10 mono");
  assert(!css.includes(".h2-compact__exit"), "no compact exit CSS");
  assert(!html.includes("h2-compact-exit"), "no compact exit markup");
  const scroll = ruleFor("html.is-h2-compact #block-optional");
  assert(scroll && has(scroll, "scroll-margin-top", /calc\(var\(--topbar-h, 110px\) \+ 8px\)/), "scroll margin compact");
  const topics = ruleFor("html.is-h2 .lecture-screen [data-topics]");
  assert(topics && has(topics, "scroll-margin-top", /^8px$/), "topics scroll margin 8");
});

test("theme transition: 150 icons, 180 colors, is-theme-changing 220", () => {
  const icon = ruleFor(".theme-btn [data-theme-icon]");
  assert(icon && has(icon, "transition", /opacity 0\.15s/), "icons 150");
  const base = ruleFor(".theme-btn");
  assert(base && has(base, "transition", /color 0\.18s/), "colors 180");
  const changing = ruleFor("html.is-theme-changing .h2-brandline__word");
  assert(changing && has(changing, "transition", /background-color \.18s/), "theme-changing surfaces");
  assert(ruleFor("html.is-theme-changing .home-hero"), "home surface");
  assert(themeSource.includes("is-theme-changing"), "class");
  assert(themeSource.includes("220"), "220 ms");
  assert(!/\.h2-brandline[^}]*transition:\s*none/.test(css), "no H2 transition:none");
});

test("no pult/no exit: CSS и разметка чисты", () => {
  assert(!css.includes(".h2-pult"), "no pult CSS");
  assert(!html.includes("h2-pult"), "no pult markup");
  assert(!css.includes(".h2-compact__exit"), "no exit CSS");
  assert(!html.includes("exit-fullscreen"), "no exit markup");
  assert(!readFileSync(join(ROOT, "js/events.js"), "utf8").includes("exit-fullscreen"), "no exit action");
});

test("shouldAutoExit: <120 только fullscreen+editor+focus, один раз", () => {
  assert(shouldAutoExit({ height: 544, topbarH: 137, focused: true, codeMode: true, fullscreen: true }) === false, "390");
  assert(shouldAutoExit({ height: 308, topbarH: 110, focused: true, codeMode: true, fullscreen: true }) === false, "320×568");
  assert(shouldAutoExit({ height: 500, topbarH: 114, focused: true, codeMode: true, fullscreen: true }) === false, "360");
  assert(shouldAutoExit({ height: 220, topbarH: 110, focused: true, codeMode: true, fullscreen: true }) === true, "320×480");
  assert(shouldAutoExit({ height: 220, topbarH: 110, focused: true, codeMode: true, fullscreen: true, done: true }) === false, "done");
  assert(shouldAutoExit({ height: 220, topbarH: 110, focused: false, codeMode: true, fullscreen: true }) === false, "no focus");
  assert(shouldAutoExit({ height: 220, topbarH: 110, focused: true, codeMode: false, fullscreen: true }) === false, "no code");
  assert(shouldAutoExit({ height: 220, topbarH: 110, focused: true, codeMode: true, fullscreen: false }) === false, "expanded");
  assert(shouldAutoExit({ height: null, topbarH: 110, focused: true, codeMode: true, fullscreen: true }) === false, "pinch null");
  assert(/autoExitDone = true;[\s\S]*saveDraft\(false\);\s*\n\s*exitFullscreen\(\)/.test(editorSource), "draft до exit");
  assert(/requestAnimationFrame\(\(\) => \{[\s\S]*root\.focus\(\{ preventScroll: true \}\)/.test(editorSource), "focus restore");
  assert(editorSource.includes("getFullscreenState() !== \"fullscreen\""), "только fullscreen");
  assert(editorSource.includes("AUTO_EXIT_DEBOUNCE_MS"), "debounce");
});

test("H2 CSS без !important и старых маркеров", () => {
  const h2Rules = rules.filter((rule) =>
    rule.selectors.some((selector) => selector.startsWith(".h2-") || selector.startsWith("html.is-h2"))
  );
  assert(h2Rules.length > 15, `H2 правил: ${h2Rules.length}`);
  h2Rules.forEach((rule) => {
    assert(!/!\s*important/i.test(rule.body), `!important: ${rule.selector}`);
    assert(!/\bPILOT\b|\bWAVE\b/.test(rule.selector), `маркер: ${rule.selector}`);
  });
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

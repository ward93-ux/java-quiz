/* H2 home/lecture/progress: чистые расчёты, разметка, CSS и entry.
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
  H2_PULT_SCREENS,
  H2_COMPACT_SCREENS,
  isH2Screen,
  isPultScreen,
  isCompactScreen,
  h2Active,
  entryVisible,
  chromeMetrics,
  brandlineHtml,
  pultHtml,
} = await import("../js/h2.js");
const { shouldAutoExit } = await import("../js/task-editor.js");

const css = readFileSync(join(ROOT, "css/styles.css"), "utf8");
const home = readFileSync(join(ROOT, "js/screens/home.js"), "utf8");
const lecture = readFileSync(join(ROOT, "js/screens/lecture.js"), "utf8");
const progress = readFileSync(join(ROOT, "js/screens/progress.js"), "utf8");
const cloudSetup = readFileSync(join(ROOT, "js/cloud-setup.js"), "utf8");
const appSource = readFileSync(join(ROOT, "js/app.js"), "utf8");
const editorSource = readFileSync(join(ROOT, "js/task-editor.js"), "utf8");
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
const rulesFor = (selector) => rules.filter((rule) => rule.selectors.includes(selector));
const ruleFor = (selector) => rulesFor(selector)[0];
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

test("H2 Scope B: pult home/lecture/progress + compact остальные", () => {
  assert(H2_PULT_SCREENS.join("|") === "home|lecture|progress", H2_PULT_SCREENS.join("|"));
  ["task", "quiz", "summary", "result", "block", "practice", "explanation", "explanation-section", "explanation-session"].forEach(
    (screen) => assert(isCompactScreen(screen), `compact ${screen}`)
  );
  assert(H2_COMPACT_SCREENS.includes("explanation-mixed-session"), "mixed compact");
  assert(H2_SCREENS.length === 16, `всего: ${H2_SCREENS.length}`);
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
  assert(isPultScreen("home") && !isPultScreen("task"), "pult/compact");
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

test("chromeMetrics: pult T/T+32, compact T+44/T+44", () => {
  assert(chromeMetrics({ top: 105 }).contentTop === 105, "pult content 105");
  assert(chromeMetrics({ top: 105 }).topbarH === 137, "pult topbar 137");
  assert(chromeMetrics({ top: 93 }).topbarH === 125, "pult 125");
  assert(chromeMetrics({ top: 66 }).topbarH === 98, "pult 98");
  assert(chromeMetrics({ top: 0 }).topbarH === 32, "pult 32");
  assert(chromeMetrics({ top: 105, compact: true }).contentTop === 149, "compact content 149");
  assert(chromeMetrics({ top: 105, compact: true }).topbarH === 149, "compact 149");
  assert(chromeMetrics({ top: 93, compact: true }).topbarH === 137, "compact 137");
  assert(chromeMetrics({ top: 66, compact: true }).topbarH === 110, "compact 110");
  assert(chromeMetrics({ top: 0, compact: true }).contentTop === 44, "compact 44");
});

test("разметка pult: label, cluster, theme/cloud слоты, exit", () => {
  const markup = pultHtml();
  assert(markup.includes(">УПРАВЛЕНИЕ<"), "label");
  assert(markup.includes('data-h2-slot="theme"'), "theme slot");
  assert(markup.includes('data-h2-slot="cloud"'), "cloud slot");
  assert(markup.includes('data-action="exit-fullscreen"'), "exit");
  assert(markup.includes("icons/sprite.svg#chevron"), "chevron");
  assert(!markup.includes("cloud-dot"), "точка облака");
  const brand = brandlineHtml();
  assert(brand.includes("h2-brandline__mark"), "mark");
  assert(brand.includes("JAVA TIME"), "wordmark");
});

test("экраны вставляют brandline/pult в нужные места", () => {
  [home, lecture, progress].forEach((source, index) => {
    assert(source.includes("brandlineHtml()"), `brandline ${index}`);
    assert(source.includes("pultHtml()"), `pult ${index}`);
  });
  assert(home.includes('class="h2-hero-kicker"'), "home kicker");
  assert(lecture.includes("summaryCard"), "lecture summary");
  assert(progress.indexOf("pultHtml()") > progress.indexOf("statsHtml(model.summary)"), "progress after stats");
});

/* ---------- CSS ---------- */

test("is-h2 скрывает topbar и задаёт content top", () => {
  const topbar = ruleFor("html.is-h2 .topbar");
  assert(topbar && has(topbar, "display", /^none$/), "topbar display none");
  const app = ruleFor("html.is-h2 .app");
  assert(app && has(app, "padding-top", /^var\(--h2-content-top, 0px\)$/), "app padding-top");
});

test("brandline: 32, mark 24, wordmark 9/.16em; 320 — 8/.1em", () => {
  const brand = ruleFor(".h2-brandline");
  assert(brand && has(brand, "height", /^32px$/), "height 32");
  assert(brand && has(brand, "gap", /^8px$/), "gap 8");
  assert(brand && has(brand, "display", /^none$/), "hidden expanded");
  const shown = ruleFor("html.is-h2 .h2-brandline");
  assert(shown && has(shown, "display", /^flex$/), "flex in H2");
  const mark = ruleFor(".h2-brandline__mark");
  assert(mark && has(mark, "width", /^24px$/) && has(mark, "height", /^24px$/), "mark 24");
  const word = ruleFor(".h2-brandline__word");
  assert(word && has(word, "font", /^600 9px\/1 var\(--font-mono\)$/), "word 9/600");
  assert(word && has(word, "letter-spacing", /^\.16em$/), "word .16");
  const small = narrow(".h2-brandline__word");
  assert(small && has(small, "font-size", /^8px$/) && has(small, "letter-spacing", /^\.1em$/), "320 word");
});

test("pult: grid 1fr auto, 55 total, label 8.5, cluster 148", () => {
  const pult = ruleFor(".h2-pult");
  assert(pult && has(pult, "grid-template-columns", /^1fr auto$/), "grid");
  assert(pult && has(pult, "gap", /^8px$/), "gap");
  assert(pult && has(pult, "padding-top", /^10px$/), "padding-top 10");
  assert(pult && has(pult, "border-top", /^1px solid var\(--line\)$/), "border");
  assert(pult && has(pult, "display", /^none$/), "hidden expanded");
  const shown = ruleFor("html.is-h2 .h2-pult");
  assert(shown && has(shown, "display", /^grid$/), "grid in H2");
  const label = ruleFor(".h2-pult__label");
  assert(label && has(label, "height", /^44px$/), "label 44");
  assert(label && has(label, "font", /^8\.5px\/1 var\(--font-mono\)$/), "label 8.5/1");
  assert(label && has(label, "text-transform", /^uppercase$/), "uppercase");
  assert(label && has(label, "letter-spacing", /^\.06em$/), "letter-spacing");
  const small = narrow(".h2-pult__label");
  assert(small && has(small, "font-size", /^8px$/), "320 label 8");
  const cluster = ruleFor(".h2-pult__cluster");
  assert(cluster && has(cluster, "grid-auto-flow", /^column$/), "cluster column");
  assert(cluster && has(cluster, "grid-auto-columns", /^44px$/), "columns 44");
  assert(cluster && has(cluster, "column-gap", /^8px$/), "gap 8");
  assert(cluster && has(cluster, "width", /^148px$/), "width 148");
  assert(cluster && has(cluster, "height", /^44px$/), "height 44");
});

test("slots: 44 hit, no circle, exit 17 accent", () => {
  const slot = ruleFor(".h2-slot");
  assert(slot && has(slot, "width", /^44px$/) && has(slot, "height", /^44px$/), "slot 44");
  assert(slot && has(slot, "background", /^transparent$/), "transparent");
  assert(slot && has(slot, "border", /^0$/), "no border");
  assert(slot && has(slot, "border-radius", /^0$/), "no radius");
  const exit = ruleFor(".h2-slot--exit");
  assert(exit && has(exit, "padding", /^6px$/), "visual 32");
  assert(exit && has(exit, "color", /^var\(--accent\)$/), "accent");
  const icon = ruleFor(".h2-slot--exit svg");
  assert(icon && has(icon, "width", /^17px$/) && has(icon, "height", /^17px$/), "icon 17");
});

test("theme/cloud в пульте: 44, icon 17, cross-fade 150/colors 180", () => {
  const theme = ruleFor(".h2-pult .theme-btn");
  assert(theme && has(theme, "width", /^44px$/) && has(theme, "padding", /^6px$/), "theme 44/6");
  assert(theme && has(theme, "transition", /color \.18s/), "colors 180");
  const themeIcon = ruleFor(".h2-pult .theme-btn [data-theme-icon] svg");
  assert(themeIcon && has(themeIcon, "width", /^17px$/), "theme icon 17");
  const cloud = ruleFor(".h2-pult .cloud-badge");
  assert(cloud && has(cloud, "width", /^44px$/) && has(cloud, "padding", /^6px$/), "cloud 44/6");
  const cloudIcon = ruleFor(".h2-pult .cloud-badge__icon");
  assert(cloudIcon && has(cloudIcon, "width", /^17px$/), "cloud icon 17");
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

test("home H2: 25/650/1.1, meta 10, meter 4, padding 14; 320 — 11/21", () => {
  const hero = ruleFor("html.is-h2 .home-hero");
  assert(hero && has(hero, "padding", /^14px$/), "padding 14");
  assert(hero && has(hero, "border-radius", /^var\(--r-10\)$/), "radius");
  const title = ruleFor("html.is-h2 .home-hero__title");
  assert(title && has(title, "font-size", /^25px$/), "25");
  assert(title && has(title, "font-weight", /^650$/), "650");
  assert(title && has(title, "line-height", /^1\.1$/), "1.1");
  assert(title && has(title, "letter-spacing", /^-\.035em$/), "-.035");
  assert(has(ruleFor("html.is-h2 .home-hero__meta"), "font", /10px\/1\.45/), "meta 10");
  assert(has(ruleFor("html.is-h2 .meter"), "height", /^4px$/), "meter 4");
  const smallHero = narrow("html.is-h2 .home-hero");
  assert(smallHero && has(smallHero, "padding", /^11px$/), "320 padding 11");
  const smallTitle = narrow("html.is-h2 .home-hero__title");
  assert(smallTitle && has(smallTitle, "font-size", /^21px$/), "320 title 21");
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
  assert(appSource.includes("onFullscreenChange: () => syncH2Content()"), "app fullscreen sync");
  assert(appSource.includes("onViewportChange: () => {"), "app viewport callback");
  assert(/onViewportChange:[\s\S]{0,120}syncH2Content\(\);[\s\S]{0,80}splashTStable\(\);/.test(appSource), "viewport sync");
  assert(
    appSource.includes('onFullscreenUnsupported: () => toast("Полноэкранный режим недоступен")'),
    "app unsupported toast"
  );
});

test("compact 44: sticky top T, height 44, bg, inset line, padding-right 8", () => {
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

test("compact: back/title/condition/exit", () => {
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
  const exit = ruleFor(".h2-compact__exit");
  assert(exit && has(exit, "width", /^44px$/) && has(exit, "padding", /^6px$/), "exit 44/6");
  const icon = ruleFor(".h2-compact__exit svg");
  assert(icon && has(icon, "width", /^17px$/), "exit icon 17");
  const scroll = ruleFor("html.is-h2-compact #block-optional");
  assert(scroll && has(scroll, "scroll-margin-top", /calc\(var\(--topbar-h, 110px\) \+ 8px\)/), "scroll margin compact");
  const pultScroll = ruleFor("html.is-h2 .lecture-screen [data-topics]");
  assert(pultScroll && has(pultScroll, "scroll-margin-top", /^8px$/), "pult scroll margin 8");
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

test("reduced motion: theme/cloud transitions none", () => {
  const reduced = rules.filter((rule) =>
    rule.media.some((media) => media.includes("prefers-reduced-motion"))
  );
  assert(
    reduced.some(
      (rule) =>
        rule.selectors.includes(".h2-pult .theme-btn") &&
        rule.selectors.includes(".h2-pult .cloud-badge__layer") &&
        /transition:\s*none/.test(rule.body)
    ),
    "reduced"
  );
});

test("H2 CSS без !important и старых маркеров", () => {
  const h2Rules = rules.filter((rule) =>
    rule.selectors.some((selector) => selector.startsWith(".h2-") || selector.startsWith("html.is-h2"))
  );
  assert(h2Rules.length > 20, `H2 правил: ${h2Rules.length}`);
  h2Rules.forEach((rule) => {
    assert(!/!\s*important/i.test(rule.body), `!important: ${rule.selector}`);
    assert(!/\bPILOT\b|\bWAVE\b/.test(rule.selector), `маркер: ${rule.selector}`);
  });
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

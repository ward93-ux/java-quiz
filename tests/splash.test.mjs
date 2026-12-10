/* Splash «Ось»: skip-флаги, разметка, CSS и тайминги. Без браузера. */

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
  shouldSkipSplash,
  SPLASH_SLOW_MS,
  SPLASH_T_CAP_MS,
  SPLASH_SAFETY_MS,
  SPLASH_HIDE_MS,
  SPLASH_MIN_MS,
} = await import("../js/splash.js");

/* #121: канон типографики живёт в токенах --fs-N. Разворачиваем их обратно
   в пиксели, чтобы ожидания ниже продолжали читаться как раньше. */
const css = readFileSync(join(ROOT, "css/styles.css"), "utf8").replace(
  /var\(--fs-(\d+)\)/g,
  (_match, size) => `${size}px`
);
const html = readFileSync(join(ROOT, "index.html"), "utf8");
const app = readFileSync(join(ROOT, "js/app.js"), "utf8");
const splashSource = readFileSync(join(ROOT, "js/splash.js"), "utf8");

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
const narrow = (selector, media = "410") =>
  rules.find(
    (rule) => rule.selectors.includes(selector) && rule.media.some((item) => item.includes(media))
  );

test("skip: smoke/css-baseline/preview/off/admin/non-home/start", () => {
  ["?smoke=1", "?css-baseline=1", "?preview=razbor", "?splash=off", "?start=progress"].forEach(
    (search) => assert(shouldSkipSplash({ search }) === true, search)
  );
  assert(shouldSkipSplash({ search: "?start=home" }) === false, "start=home");
  assert(shouldSkipSplash({ search: "?splash=start" }) === false, "splash=start");
  assert(shouldSkipSplash({ pathname: "/admin/" }) === true, "admin");
  assert(shouldSkipSplash({ historyScreen: "practice" }) === true, "history practice");
  assert(shouldSkipSplash({ historyScreen: "home" }) === false, "history home");
  assert(shouldSkipSplash({ startParam: "review" }) === true, "start_param review");
  assert(shouldSkipSplash({ startParam: "progress" }) === true, "start_param progress");
  assert(shouldSkipSplash({ startParam: "remind:on" }) === false, "start_param remind");
  assert(shouldSkipSplash({}) === false, "plain");
});

test("тайминги: min 1300, slow 600, T-cap 2500, safety 8000, hide 320", () => {
  assert(SPLASH_MIN_MS === 1300, String(SPLASH_MIN_MS));
  assert(SPLASH_SLOW_MS === 600, String(SPLASH_SLOW_MS));
  assert(SPLASH_T_CAP_MS === 2500, String(SPLASH_T_CAP_MS));
  assert(SPLASH_SAFETY_MS === 8000, String(SPLASH_SAFETY_MS));
  assert(SPLASH_HIDE_MS === 320, String(SPLASH_HIDE_MS));
  assert(splashSource.includes("pageshow") && splashSource.includes("persisted"), "bfcache");
  assert(splashSource.includes("window.__splash"), "test hook");
});

test("разметка: aria-hidden, тексты, версия, foot, без фокуса", () => {
  assert(html.includes('id="splash"'), "нет #splash");
  assert(/<section class="splash" id="splash" role="presentation" aria-hidden="true">/.test(html), "role/aria");
  ["время", "практиковать", "теория · практика · квизы", "java --time", "готовим интерфейс", "запуск"].forEach(
    (text) => assert(html.includes(text), text)
  );
  const splashHtml = html.slice(html.indexOf('<section class="splash"'), html.indexOf('</section>', html.indexOf('<section class="splash"')));
  assert(!splashHtml.includes("sp-name") && !splashHtml.includes("Java"), "no Java Time in splash");
  assert(html.includes('class="sp-endtick rv"'), "end tick");
  assert(html.includes('class="sp-endver rv"'), "end version");
  assert(!html.includes('class="sp-ver"'), "old top version");
  assert(!/<button[^>]*class="[^"]*sp-/.test(html), "кнопка внутри splash");
  assert(html.includes("is-splash-lock"), "scroll lock inline");
  assert(html.includes("dataset.splashTop"), "inline mode");
});

test("CSS: fixed z90, top 105/0/env, bottom max(...34)", () => {
  const splash = ruleFor(".splash");
  assert(splash && has(splash, "position", /^fixed$/), "fixed");
  assert(splash && has(splash, "z-index", /^90$/), "z90");
  assert(splash && has(splash, "display", /^none$/), "default none");
  assert(has(ruleFor("html.is-splash .splash"), "display", /^flex$/), "active flex");
  assert(has(ruleFor(".splash.is-out"), "display", /^flex$/), "exit flex");
  assert(splash && has(splash, "padding", /max\(env\(safe-area-inset-bottom, 0px\), var\(--jq-bottom, 0px\), 34px\)/), "bottom 34");
  assert(ruleFor("html[data-splash-top=\"fullscreen\"] .splash"), "fullscreen top");
  assert(has(ruleFor("html[data-splash-top=\"fullscreen\"] .splash"), "--splash-top", /^105px$/), "105");
  assert(has(ruleFor("html[data-splash-top=\"expanded\"] .splash"), "--splash-top", /^0px$/), "0");
  assert(
    has(ruleFor("html[data-splash-top=\"pwa\"] .splash"), "--splash-top", /env\(safe-area-inset-top, 0px\)/),
    "pwa env"
  );
  assert(has(ruleFor("html.is-splash .app"), "visibility", /^hidden$/), "app hidden");
  assert(has(ruleFor("html.is-splash .topbar"), "visibility", /^hidden$/), "topbar hidden");
  assert(has(ruleFor("body.is-splash-lock"), "overflow", /^hidden$/), "lock");
});

test("CSS: mark 96/92/80, axis, title 48/48/40, meta/foot", () => {
  const hero = rules.find((rule) => rule.selectors.includes(".sp-hero") && /--mk/.test(rule.body));
  assert(hero && has(hero, "height", /^var\(--mk, 96px\)$/) && has(hero, "--mk", /^96px$/), "mk96");
  assert(narrow(".sp-hero", "410") && has(narrow(".sp-hero", "410"), "--mk", /^92px$/), "mk92");
  assert(narrow(".sp-hero", "340") && has(narrow(".sp-hero", "340"), "--mk", /^80px$/), "mk80");
  const axis = ruleFor(".sp-axis");
  assert(axis && has(axis, "left", /calc\(-1 \* var\(--sp-pad\)\)/), "axis from edge");
  assert(axis && has(axis, "height", /^1\.5px$/), "axis 1.5");
  assert(axis && has(axis, "right", /^var\(--sp-pad\)$/), "axis to tick gap");
  assert(has(ruleFor(".sp-endtick"), "height", /^11px$/), "end tick");
  assert(has(ruleFor(".sp-endver"), "font", /10px\/1 var\(--font-mono\)/), "end version");
  const title = ruleFor(".sp-title");
  assert(title && has(title, "font", /650 48px\/\.94 var\(--font-ui\)/), "title 48");
  assert(narrow(".sp-title", "410") && has(narrow(".sp-title", "410"), "font-size", /^48px$/), "48");
  assert(narrow(".sp-title", "340") && has(narrow(".sp-title", "340"), "font-size", /^40px$/), "40");
  assert(has(ruleFor(".sp-meta"), "font", /10px\/1\.5 var\(--font-mono\)/), "meta");
  assert(!css.includes(".sp-name"), "no splash name CSS");
  const foot = rules.find((rule) => rule.selectors.includes(".sp-foot") && /display/.test(rule.body));
  assert(foot && has(foot, "display", /^flex$/), "foot");
});

test("CSS: entrance/exit/reduced/handoff", () => {
  assert(ruleFor(".splash.is-in .sp-axis i"), "axis in");
  assert(ruleFor(".splash.is-out .sp-mark--hero"), "mark out");
  const out = ruleFor(".splash.is-out .sp-mark--hero");
  assert(out && has(out, "transform", /translate\(var\(--hx/), "handoff transform");
  assert(ruleFor(".splash.is-out .splash__bg"), "bg out");
  const reduced = rules.find(
    (rule) => rule.media.some((media) => media.includes("prefers-reduced-motion")) && rule.selectors.includes(".sp-mark--hero")
  );
  assert(reduced && /transition:\s*none\s*!important/.test(reduced.body), "reduced");
  assert(/\.caret\s*\{[^}]*animation:\s*none/.test(css), "caret none");
});

test("версия: footer, sw cache, ?v=", () => {
  const version = (html.match(/class="footer__version"[^>]*>([\d.]+)</) || [])[1];
  assert(version, "версия в footer");
  assert(new RegExp(`java-quiz-v${version.replace(/\./g, "\\.")}`).test(readFileSync(join(ROOT, "sw.js"), "utf8")), `sw cache ${version}`);
  assert(html.includes(`css/styles.css?v=${version}`), `css v=${version}`);
  assert(html.includes(`js/app.js?v=${version}`), `app v=${version}`);
});

test("app: initSplash до render, appReady в render, T-stable на viewport", () => {
  const version = (html.match(/class="footer__version"[^>]*>([\d.]+)</) || [])[1];
  const initAt = app.indexOf("initSplash();");
  const renderAt = app.indexOf("  render();", initAt);
  assert(initAt >= 0 && renderAt > initAt, "initSplash до render");
  assert(app.includes("splashAppReady();"), "appReady");
  assert(app.includes("splashTStable();"), "T-stable");
  assert(app.includes(`from "./splash.js?v=${version}"`), "import");
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

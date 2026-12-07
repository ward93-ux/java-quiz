/* CSS компонента «Задача практики»: маркеров волн нет, файл читается целиком.
   Проверяем scoping, шапку/условие, редактор, результат (diff и ошибки),
   нижний док, 320 px, лист сброса и reduced-motion. Браузер не нужен. */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const css = readFileSync(join(ROOT, "css/styles.css"), "utf8");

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
const eq = (label, actual, expected) =>
  assert(actual === expected, `${label}: получили «${actual}», ждали «${expected}»`);

/* Разбор CSS: селектор + тело + стек media-контекстов. @keyframes не
   разворачиваем в правила — для компонента они не нужны. */
const parseRules = (source) => {
  const clean = source.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [];
  const walk = (text, media) => {
    let position = 0;
    while (position < text.length) {
      const open = text.indexOf("{", position);
      if (open < 0) break;
      const selector = text.slice(position, open).trim();
      let depth = 1;
      let cursor = open + 1;
      for (; cursor < text.length && depth > 0; cursor += 1) {
        if (text[cursor] === "{") depth += 1;
        else if (text[cursor] === "}") depth -= 1;
      }
      const body = text.slice(open + 1, cursor - 1);
      if (/^@media/.test(selector)) walk(body, [...media, selector.replace(/\s+/g, " ").trim()]);
      else if (!/^@/.test(selector) && selector) {
        const cleanSelector = selector.replace(/\s+/g, " ").trim();
        rules.push({
          selector: cleanSelector,
          selectors: cleanSelector.split(",").map((part) => part.trim()).filter(Boolean),
          body,
          media,
        });
      }
      position = cursor;
    }
  };
  walk(clean, []);
  return rules;
};

const rules = parseRules(css);
const base = (media) => media.length === 0;
const media340 = (media) => media.some((query) => query.includes("max-width: 340px"));
const reduced = (media) => media.some((query) => query.includes("prefers-reduced-motion: reduce"));

const declarations = (body) => {
  const map = new Map();
  body
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split(";")
    .forEach((part) => {
      const colon = part.indexOf(":");
      if (colon < 0) return;
      map.set(part.slice(0, colon).trim(), part.slice(colon + 1).trim());
    });
  return map;
};

const matchesSelector = (rule, selector) =>
  rule.selector === selector ||
  rule.selectors.includes(selector);

const findRules = (selector, mediaFilter = base) =>
  rules.filter((rule) => matchesSelector(rule, selector) && mediaFilter(rule.media));

const decl = (selector, property, mediaFilter = base) => {
  const found = findRules(selector, mediaFilter);
  assert(found.length > 0, `нет правила ${selector}${mediaFilter ? " (media)" : ""}`);
  for (let index = found.length - 1; index >= 0; index -= 1) {
    const map = declarations(found[index].body);
    if (map.has(property)) return map.get(property);
  }
  throw new Error(`${selector}: нет ${property}`);
};

/* Классы экрана задачи. Базовые общие .feedback/.hints сюда не входят:
   у них свои потребители и свои секции. */
const TASK_CLASSES = new Set([
  "task-view",
  "task-head",
  "task-head__row",
  "task-head__chips",
  "task-kicker",
  "task-title",
  "task-desc",
  "task-meta",
  "task-chip",
  "task-chip--req",
  "task-chip--optional",
  "task-chip--done",
  "task-editor",
  "task-link",
  "task-dock",
  "task-result",
  "task-assist-note",
  "task-assist-note__status",
  "task-assist-note__text",
  "task-assist-note__button",
  "block-panel",
  "block-panel__row",
  "block-panel__label",
  "block-panel__value",
  "block-panel__seg",
  "block-panel__note",
  "edhead",
  "ed-line",
  "ed-line--cont",
  "ed-seg",
  "ed-measure",
  "ed-fade",
  "edge__arrow",
  "switch",
  "sw",
  "code-editor",
  "ctx",
  "ctx__t",
  "ctx__u",
  "cond--code",
  "ins",
  "ins__k",
  "ins__k--tab",
  "ins__more",
  "actionbar",
  "actionbar--kb",
  "pending",
  "spin",
  "flabel",
  "ftext",
  "codeout",
  "ds",
  "ds__sum",
  "pair",
  "prow",
  "prow--exp",
  "prow--got",
  "prow--miss",
  "prow--extra",
  "pnum",
  "ptag",
  "pmark",
  "ptext",
  "ptext--empty",
  "dshow",
  "slist",
  "sline",
  "sline--ok",
  "sline--bad",
  "sline--miss",
  "sline--extra",
  "snum",
  "stext",
  "stag",
  "err",
  "err__title",
  "err__pre",
  "err__text",
  "err__more",
]);

const classTokens = (selector) =>
  [...selector.matchAll(/\.([A-Za-z0-9_-]+)/g)].map((match) => match[1]);
const isTaskSelector = (selector) =>
  classTokens(selector).some((name) => TASK_CLASSES.has(name));

/* .task-result code — сохранённое базовое оформление <code> в тексте ошибки;
   схлопнутая волна задачи его не перекрывала. */
const LEGACY_KEPT = new Set([".task-result code"]);

/* ---------- Границы компонента и scoping ---------- */

test("компонент «Задача практики» — в своей базовой секции", () => {
  const section = css.indexOf("/* ---------- Задача практики ---------- */");
  const head = css.indexOf(".task-view {");
  assert(head >= 0, "нет .task-view");
  assert(section >= 0 && head > section, "правила задачи вне секции «Задача практики»");
});

test("маркеров волн нет; после последней секции — ничего", () => {
  assert(!/\bPILOT\b|\bWAVE\b/i.test(css), "маркер схлопнутой волны вернулся");
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const lastBrace = clean.lastIndexOf("}");
  assert(lastBrace >= 0, "в файле нет закрывающих скобок");
  assert(clean.slice(lastBrace + 1).trim() === "", "после последней секции остался мусор");
});

test(".task-view объявлен ровно один раз top-level", () => {
  const top = rules.filter((rule) => rule.selector === ".task-view" && base(rule.media));
  eq("top-level .task-view", top.length, 1);
});

test("все селекторы задачи скоупятся .task-view (кроме body и листа сброса)", () => {
  const allowed = new Set(["body.is-code-mode", ".modal--sheet .sheet__grab"]);
  rules.forEach((rule) => {
    rule.selectors.forEach((selector) => {
      if (!isTaskSelector(selector) || LEGACY_KEPT.has(selector)) return;
      const ok = selector.startsWith(".task-view") || allowed.has(selector);
      assert(ok, `вне скоупа: ${selector}`);
    });
  });
});

test("в правилах .task-view нет .task-row* и .task-list*", () => {
  rules.forEach((rule) => {
    rule.selectors.forEach((selector) => {
      if (!selector.startsWith(".task-view")) return;
      assert(!/\.task-row|\.task-list/.test(selector), `запрещённый селектор: ${selector}`);
    });
  });
});

test("старые базовые правила задачи удалены", () => {
  const legacy = [
    ".task-head",
    ".task-head__row",
    ".task-kicker",
    ".task-title",
    ".task-desc",
    ".task-desc p",
    ".task-desc code",
    ".task-meta",
    ".task-chip",
    ".task-chip--done",
    ".task-chip--req",
    ".task-chip--optional",
    ".task-head__chips",
    ".task-editor",
    ".task-editor__head",
    ".task-link",
    ".task-editor .code-editor",
    ".task-actions",
    ".task-result",
    ".task-result__pending",
    ".task-result__box",
    ".task-result__title",
    ".task-result__text",
    ".task-result__solution",
    ".task-level",
    ".code-editor",
    ".code-editor:focus",
  ];
  legacy.forEach((selector) => {
    const found = rules.filter((rule) => rule.selectors.includes(selector));
    assert(found.length === 0, `осталось глобальное правило ${selector}`);
  });
});

test("R-3: хардкод .task-desc code снят, .task-result code сохранён вне .task-view", () => {
  assert(!rules.some((rule) => rule.selectors.includes(".task-desc code")), "старый .task-desc code вернулся");
  const kept = rules.find((rule) => rule.selectors.includes(".task-result code"));
  assert(kept, "потерян .task-result code");
  assert(/rgba\(255, 255, 255, 0\.07\)/.test(kept.body), ".task-result code потерял базовую заливку");
});

test("в правилах задачи нет hex, числового rgb/rgba, hsl и transition: all", () => {
  rules
    .filter((rule) => rule.selectors.some((selector) => selector.startsWith(".task-view")))
    .forEach((rule) => {
      assert(!/#[0-9a-fA-F]{3,8}\b/.test(rule.body), `hex-цвет: ${rule.selector}`);
      assert(!/\brgba?\((?!var)/.test(rule.body), `rgb/rgba: ${rule.selector}`);
      assert(!/\bhsla?\(/.test(rule.body), `hsl: ${rule.selector}`);
      assert(!/transition\s*:\s*all/.test(rule.body), `transition: all: ${rule.selector}`);
    });
});

/* ---------- Шапка и условие ---------- */

test("AC-01: kicker 12 mono uppercase .08em text-3", () => {
  eq("font", decl(".task-view .task-kicker", "font"), "12px/1.4 var(--font-mono)");
  eq("transform", decl(".task-view .task-kicker", "text-transform"), "uppercase");
  eq("spacing", decl(".task-view .task-kicker", "letter-spacing"), ".08em");
  eq("color", decl(".task-view .task-kicker", "color"), "var(--text-3)");
});

test("AC-01: h1 22/1.12/-.028em/700, на 320 — 21", () => {
  eq("size", decl(".task-view .task-title", "font-size"), "22px");
  eq("line", decl(".task-view .task-title", "line-height"), "1.12");
  eq("tracking", decl(".task-view .task-title", "letter-spacing"), "-.028em");
  eq("weight", decl(".task-view .task-title", "font-weight"), "700");
  eq("320", decl(".task-view .task-title", "font-size", media340), "21px");
});

test("AC-01: условие 16/1.55 text-2, code 13 mono surface-2", () => {
  eq("size", decl(".task-view .task-desc", "font-size"), "16px");
  eq("line", decl(".task-view .task-desc", "line-height"), "1.55");
  eq("color", decl(".task-view .task-desc", "color"), "var(--text-2)");
  eq("code size", decl(".task-view .task-desc code", "font"), "13px/1.4 var(--font-mono)");
  eq("code bg", decl(".task-view .task-desc code", "background"), "var(--surface-2)");
  eq("code pad", decl(".task-view .task-desc code", "padding"), "1px 5px");
  eq("code radius", decl(".task-view .task-desc code", "border-radius"), "3px");
});

test("AC-01: чипы 12 mono, высота 26, радиус 4, border line-2", () => {
  eq("font", decl(".task-view .task-chip", "font"), "12px/1 var(--font-mono)");
  eq("height", decl(".task-view .task-chip", "height"), "26px");
  eq("radius", decl(".task-view .task-chip", "border-radius"), "4px");
  eq("border", decl(".task-view .task-chip", "border"), "1px solid var(--line-2)");
  eq("req", decl(".task-view .task-chip--req", "color"), "var(--accent)");
  eq("optional", decl(".task-view .task-chip--optional", "border-style"), "dashed");
  eq("done", decl(".task-view .task-chip--done", "color"), "var(--ok)");
});

test("AC-03: панель блока — border line-2, radius 8, surface, padding 14", () => {
  eq("border", decl(".task-view .block-panel", "border"), "1px solid var(--line-2)");
  eq("radius", decl(".task-view .block-panel", "border-radius"), "8px");
  eq("bg", decl(".task-view .block-panel", "background"), "var(--surface)");
  eq("pad", decl(".task-view .block-panel", "padding"), "14px");
  eq("seg", decl(".task-view .block-panel__seg i", "height"), "4px");
  eq("done", decl(".task-view .block-panel__seg i.is-done", "background"), "var(--accent)");
  eq("value", decl(".task-view .block-panel__value", "font"), "12px/1.4 var(--font-mono)");
});

/* ---------- Редактор ---------- */

test("AC-05: редактор 16/24, tab 4, моно; меньше 16 нет", () => {
  eq("size", decl(".task-view .code-editor", "font-size"), "16px");
  eq("line", decl(".task-view .code-editor", "line-height"), "24px");
  eq("tab", decl(".task-view .code-editor", "tab-size"), "4");
  eq("font", decl(".task-view .code-editor", "font-family"), "var(--font-mono)");
  rules.forEach((rule) => {
    if (!rule.selectors.some((selector) => selector.includes(".code-editor"))) return;
    assert(!/font-size:\s*1[0-5]px/.test(rule.body), `уменьшение шрифта: ${rule.selector}`);
  });
});

test("AC-04/09: .ed-line 24 px, продолжение по отступу строки (calc ch)", () => {
  eq("min", decl(".task-view .ed-line", "min-height"), "24px");
  eq("white", decl(".task-view .ed-line", "white-space"), "pre");
  eq("tab", decl(".task-view .ed-line", "tab-size"), "4");
  eq("pad", decl(".task-view .ed-line--cont", "padding-left"), "4ch");
  eq("border", decl(".task-view .ed-line--cont", "border-left"), "2px solid var(--accent)");
  eq("margin", decl(".task-view .ed-line--cont", "margin-left"), "-2px");
  eq("color", decl(".task-view .ed-line--cont", "color"), "var(--text-2)");

  /* отступ продолжения считается от отступа логической строки, а не фикс 38px */
  const editor = readFileSync(new URL("../js/task-editor.js", import.meta.url), "utf8");
  if (!editor.includes("contIndent") || !/padding-left:calc\(\$\{contIndent\}ch/.test(editor)) {
    throw new Error("task-editor не выставляет padding-left для продолжения");
  }
});

test("AC-09: подсказка переноса удалена из CSS", () => {
  assert(!css.includes("wrapnote"), "в CSS остался wrapnote");
});

test("AC-11: затухание 34 px и стрелка 36 px, обе pointer-events none", () => {
  eq("width", decl(".task-view .ed-fade", "width"), "34px");
  eq(
    "gradient",
    decl(".task-view .ed-fade", "background"),
    "linear-gradient(90deg, transparent, var(--code-bg) 78%)"
  );
  eq("pe", decl(".task-view .ed-fade", "pointer-events"), "none");
  eq("arrow", decl(".task-view .edge__arrow", "width"), "36px");
  eq("arrow h", decl(".task-view .edge__arrow", "height"), "36px");
  eq("arrow right", decl(".task-view .edge__arrow", "right"), "8px");
  eq("arrow top", decl(".task-view .edge__arrow", "top"), "calc(50% - 18px)");
  eq("arrow pe", decl(".task-view .edge__arrow", "pointer-events"), "none");
  eq("scroll", decl(".task-view .code-editor", "overflow"), "auto");
});

test("AC-13: switch 44, .sw 32×18, подпись 11/1.3, на 320 — 10/5", () => {
  eq("tap", decl(".task-view .switch", "min-height"), "44px");
  eq("font", decl(".task-view .switch", "font"), "11px/1.3 var(--font-mono)");
  eq("gap", decl(".task-view .switch", "gap"), "6px");
  eq("sw w", decl(".task-view .sw", "width"), "32px");
  eq("sw h", decl(".task-view .sw", "height"), "18px");
  eq("sw r", decl(".task-view .sw", "border-radius"), "9px");
  eq("knob", decl(".task-view .sw i", "width"), "14px");
  eq("off bg", decl('.task-view .switch[aria-checked="false"] .sw', "background"), "var(--surface-2)");
  eq("320 font", decl(".task-view .switch", "font-size", media340), "10px");
  eq("320 gap", decl(".task-view .switch", "gap", media340), "5px");
});

test("AC-14: панель вставки — 8×44, gap 2, nowrap, snap, скролл", () => {
  eq("gap", decl(".task-view .ins", "gap"), "2px");
  eq("wrap", decl(".task-view .ins", "flex-wrap"), "nowrap");
  eq("x", decl(".task-view .ins", "overflow-x"), "auto");
  eq("snap", decl(".task-view .ins", "scroll-snap-type"), "x mandatory");
  eq("pad", decl(".task-view .ins", "padding"), "0 12px");
  eq("btn w", decl(".task-view .ins__k", "width"), "44px");
  eq("btn h", decl(".task-view .ins__k", "height"), "44px");
  eq("btn r", decl(".task-view .ins__k", "border-radius"), "6px");
  eq("btn snap", decl(".task-view .ins__k", "scroll-snap-align"), "start");
  eq("btn bg", decl(".task-view .ins__k", "background"), "var(--surface-2)");
  eq("btn font", decl(".task-view .ins__k", "font"), "12px/1 var(--font-mono)");
  eq("more pe", decl(".task-view .ins__more", "pointer-events"), "none");
});

test("AC-15: на 320 карусель — .ins__more 32 px, pointer-events none", () => {
  eq("w", decl(".task-view .ins.is-scroll:not(.is-end) .ins__more", "width", media340), "32px");
  eq("h", decl(".task-view .ins.is-scroll:not(.is-end) .ins__more", "height", media340), "32px");
  eq("pe", decl(".task-view .ins.is-scroll:not(.is-end) .ins__more", "pointer-events", media340), "none");
  eq("fade", decl(".task-view .ins.is-scroll:not(.is-end)::after", "width", media340), "34px");
});

/* ---------- Панель действий ---------- */

test("AC-30: нижний отступ 10 + env(safe-area-inset-bottom), в коде 7/7", () => {
  eq(
    "pad",
    decl(".task-view .actionbar", "padding"),
    "10px 16px calc(10px + env(safe-area-inset-bottom))"
  );
  eq("border", decl(".task-view .actionbar", "border-top"), "1px solid var(--line-2)");
  eq("bg", decl(".task-view .actionbar", "background"), "var(--surface)");
  eq("kb top", decl(".task-view .actionbar--kb", "padding-top"), "7px");
  eq("kb bottom", decl(".task-view .actionbar--kb", "padding-bottom"), "7px");
  eq("btn", decl(".task-view .actionbar .btn", "min-height"), "44px");
  eq("radius", decl(".task-view .actionbar .btn", "border-radius"), "8px");
  eq("secondary", decl(".task-view .actionbar .btn--secondary", "flex"), "1.25");
  eq("primary", decl(".task-view .actionbar .btn--primary", "flex"), "1");
  eq("320 dir", decl(".task-view .actionbar", "flex-direction", media340), "column");
  eq("320 btn", decl(".task-view .actionbar .btn", "width", media340), "100%");
});

test("AC-12/§3.1: док sticky снизу с bleed и border-top", () => {
  eq("pos", decl(".task-view .task-dock", "position"), "sticky");
  eq("bottom", decl(".task-view .task-dock", "bottom"), "0");
  eq(
    "margin",
    decl(".task-view .task-dock", "margin"),
    "auto calc(-1 * var(--task-bleed-r)) 0 calc(-1 * var(--task-bleed-l))"
  );
  eq("border", decl(".task-view .task-dock", "border-top"), "1px solid var(--line)");
  eq("bg", decl(".task-view .task-dock", "background"), "var(--surface)");
});

test("§3.1: редактор/подсказка — bleed, внутренние поля 12", () => {
  eq(
    "margin",
    decl(".task-view .task-editor", "margin"),
    "0 calc(-1 * var(--task-bleed-r)) 0 calc(-1 * var(--task-bleed-l))"
  );
  eq("unpad", decl(".task-view .code-editor", "padding"), "0 12px 0 42px");
  eq("edhead", decl(".task-view .edhead", "min-height"), "44px");
  eq("edhead pad", decl(".task-view .edhead", "padding"), "0 12px");
});

/* ---------- Результат ---------- */

test("0.204: выход в шапке панели и строка над панелью", () => {
  eq("row border", decl(".task-view .task-console__row", "border-bottom"), "1px solid var(--line)");
  eq("head", decl(".task-view .task-console__head", "min-height"), "44px");
  eq("sticky", decl(".task-view .task-console__head", "position"), "sticky");
  eq("exit", decl(".task-view .task-console__exit", "min-height"), "44px");
  eq("exit color", decl(".task-view .task-console__exit", "color"), "var(--accent)");
  eq("label", decl(".task-view .task-console__label", "font"), "10px/1.2 var(--font-mono)");
});

test("C/D: подсветка и fullscreen редактора", () => {
  eq("keyword", decl(".task-view .tok--keyword", "color"), "var(--code-keyword)");
  eq("string", decl(".task-view .tok--string", "color"), "var(--code-string)");
  eq("comment", decl(".task-view .tok--comment", "font-style"), "italic");
  eq("full tap", decl(".task-view .edhead__full", "width"), "44px");
  eq("full hide ctx", decl(".task-view.is-editor-fullscreen .ctx", "display"), "none");
  eq("full editor", decl(".task-view.is-editor-fullscreen .code-editor", "flex"), "1 1 auto");
});

test("B: номера строк — жёлоб, attr(data-line), active/error", () => {
  eq("content", decl(".task-view .ed-line:not(.ed-line--cont)::before", "content"), "attr(data-line)");
  eq("width", decl(".task-view .ed-line:not(.ed-line--cont)::before", "width"), "22px");
  eq("active", decl(".task-view .ed-line.is-active::before", "color"), "var(--accent)");
  eq("error", decl(".task-view .ed-line.is-error::before", "color"), "var(--bad)");
  eq("320 pad", decl(".task-view .code-editor", "padding", media340), "0 10px 0 34px");
});

test("AC-28: pending 96 px, спиннер 14/0.8s, reduced motion", () => {
  eq("min", decl(".task-view .pending", "min-height"), "96px");
  eq("border", decl(".task-view .pending", "border-left"), "2px solid var(--line-2)");
  eq("font", decl(".task-view .pending", "font"), "14px/1.5 var(--font-mono)");
  eq("spin", decl(".task-view .spin", "width"), "14px");
  eq("spin border", decl(".task-view .spin", "border"), "2px solid var(--text-3)");
  eq("anim", decl(".task-view .spin", "animation"), "task-spin .8s linear infinite");
  eq("rm", decl(".task-view .spin", "animation", reduced), "none");
});

test("AC-29: feedback ok, status/flabel/ftext, codeout", () => {
  eq("border", decl(".task-view .feedback", "border-left"), "2px solid var(--bad)");
  eq("ok", decl(".task-view .feedback--ok", "border-left-color"), "var(--ok)");
  eq("pad", decl(".task-view .feedback", "padding"), "4px 0 0 14px");
  eq("margin", decl(".task-view .feedback", "margin-top"), "18px");
  eq("status", decl(".task-view .feedback__status", "font"), "12px/1.4 var(--font-mono)");
  eq("status ls", decl(".task-view .feedback__status", "letter-spacing"), ".08em");
  eq("label", decl(".task-view .flabel", "font"), "11px/1.4 var(--font-mono)");
  eq("ftext", decl(".task-view .ftext", "font-size"), "16px");
  eq("codeout", decl(".task-view .codeout", "font"), "14px/1.5 var(--font-mono)");
  eq("codeout bg", decl(".task-view .codeout", "background"), "var(--code-bg)");
  eq("codeout border", decl(".task-view .codeout", "border"), "1px solid var(--line)");
  eq("codeout radius", decl(".task-view .codeout", "border-radius"), "6px");
  eq("codeout pad", decl(".task-view .codeout", "padding"), "8px 10px");
  eq("codeout white", decl(".task-view .codeout", "white-space"), "pre");
  eq("codeout scroll", decl(".task-view .codeout", "overflow-x"), "auto");
});

test("A′2b: full-вывод и панель условия", () => {
  eq("output fixed", decl(".task-output", "position"), "fixed");
  eq("output body", decl(".task-output__body", "overflow"), "auto");
  eq("output line", decl(".task-output__line", "grid-template-columns"), "34px minmax(0, 1fr)");
  eq("output foot", decl(".task-output__foot", "border-top"), "1px solid var(--line)");
  eq("cond fixed", decl(".task-view.is-code-mode.cond-open .cond--code", "position"), "fixed");
  eq("cond height", decl(".task-view.is-code-mode.cond-open .cond--code", "max-height"), "55dvh");
  eq("cond close", decl(".task-view .cond__close", "width"), "44px");
});

test("A′1b: строка 64 и панель результата, без переноса действий", () => {
  eq("border", decl(".task-view .task-console", "border"), "1px solid var(--line)");
  eq("row", decl(".task-view .task-console__row", "min-height"), "64px");
  eq("icon", decl(".task-view .task-console__icon", "width"), "24px");
  eq("body", decl(".task-view .task-console__body", "max-height"), "55dvh");
  eq("hidden", decl(".task-view .task-console[hidden]", "display"), "none");
  eq("code mode", decl(".task-view.is-code-mode .task-console", "display"), "none");
});

test("P0: результат сам подкручивается, вывод — превью с details", () => {
  eq("scroll top", decl(".task-view .task-result", "scroll-margin-top"), "72px");
  eq("scroll bottom", decl(".task-view .task-result", "scroll-margin-bottom"), "90px");
  eq("outnote", decl(".task-view .outnote", "font"), "11px/1.5 var(--font-mono)");
  eq("more tap", decl(".task-view .outmore", "min-height"), "44px");
  eq("more color", decl(".task-view .outmore", "color"), "var(--accent)");
});

test("AC-42: .task-assist-note — accent-soft, статус-кикер, кнопка 44 px", () => {
  eq("border", decl(".task-view .task-assist-note", "border"), "1px solid var(--accent-line)");
  eq("bg", decl(".task-view .task-assist-note", "background"), "var(--accent-soft)");
  eq("radius", decl(".task-view .task-assist-note", "border-radius"), "var(--r-8)");
  eq("status", decl(".task-view .task-assist-note__status", "font"), "11px/1.4 var(--font-mono)");
  eq(
    "status transform",
    decl(".task-view .task-assist-note__status", "text-transform"),
    "uppercase"
  );
  eq("text", decl(".task-view .task-assist-note__text", "font-size"), "14px");
  eq("button hit", decl(".task-view .task-assist-note__button", "min-height"), "var(--tap)");
});

test("AC-31: .ds, .prow grid 26/78/18, пары, (пусто), dshow", () => {
  eq("ds margin", decl(".task-view .ds", "margin-top"), "16px");
  eq("ds border", decl(".task-view .ds", "border-top"), "2px solid var(--line-2)");
  eq("ds pad", decl(".task-view .ds", "padding-top"), "12px");
  eq("sum", decl(".task-view .ds__sum", "font"), "14px/1.5 var(--font-ui)");
  eq("sum b", decl(".task-view .ds__sum b", "color"), "var(--text)");
  eq("pair", decl(".task-view .pair", "margin-top"), "10px");
  eq("prow grid", decl(".task-view .prow", "grid-template-columns"), "26px 78px 18px minmax(0, 1fr)");
  eq("prow gap", decl(".task-view .prow", "gap"), "8px");
  eq("prow pad", decl(".task-view .prow", "padding"), "8px 10px");
  eq("prow radius", decl(".task-view .prow", "border-radius"), "0 4px 4px 0");
  eq("prow border", decl(".task-view .prow", "border-left"), "2px solid transparent");
  eq("exp bg", decl(".task-view .prow--exp", "background"), "var(--ok-fill)");
  eq("got bg", decl(".task-view .prow--got", "background"), "var(--bad-fill)");
  eq("miss bg", decl(".task-view .prow--miss", "background"), "var(--surface-2)");
  eq("miss border", decl(".task-view .prow--miss", "border-left"), "2px dashed var(--line-2)");
  eq("extra border", decl(".task-view .prow--extra", "border-left"), "2px dashed var(--bad)");
  eq("pnum", decl(".task-view .pnum", "font"), "12px/1.5 var(--font-mono)");
  eq("ptag", decl(".task-view .ptag", "font"), "11px/1.5 var(--font-mono)");
  eq("ptag tt", decl(".task-view .ptag", "text-transform"), "uppercase");
  eq("ptext", decl(".task-view .ptext", "font"), "14px/1.5 var(--font-mono)");
  eq("ptext wrap", decl(".task-view .ptext", "white-space"), "pre-wrap");
  eq("ptext anywhere", decl(".task-view .ptext", "overflow-wrap"), "anywhere");
  eq("empty", decl(".task-view .prow--got .ptext--empty", "color"), "var(--text-3)");
  eq("dshow", decl(".task-view .dshow", "min-height"), "44px");
  eq("dshow border", decl(".task-view .dshow", "border"), "1px solid var(--control)");
  eq("dshow radius", decl(".task-view .dshow", "border-radius"), "8px");
});

test("AC-35: .slist/.sline/.stag свёртка", () => {
  eq("slist border", decl(".task-view .slist", "border"), "1px solid var(--line-2)");
  eq("slist radius", decl(".task-view .slist", "border-radius"), "6px");
  eq("slist hidden", decl(".task-view .slist", "overflow"), "hidden");
  eq("sline grid", decl(".task-view .sline", "grid-template-columns"), "28px minmax(0, 1fr)");
  eq("sline pad", decl(".task-view .sline", "padding"), "2px 8px");
  eq("snum", decl(".task-view .snum", "font"), "12px/1.45 var(--font-mono)");
  eq("stext", decl(".task-view .stext", "font"), "14px/1.45 var(--font-mono)");
  eq("stag", decl(".task-view .stag", "font"), "11px/1.4 var(--font-mono)");
});

test("AC-38/39: .err, .err__pre лимит 240, .err__text", () => {
  eq("err border", decl(".task-view .err", "border-left"), "2px solid var(--bad)");
  eq("err margin", decl(".task-view .err", "margin-top"), "10px");
  eq("err pad", decl(".task-view .err", "padding"), "4px 0 0 14px");
  eq("title", decl(".task-view .err__title", "font"), "12px/1.4 var(--font-mono)");
  eq("title color", decl(".task-view .err__title", "color"), "var(--bad)");
  eq("pre", decl(".task-view .err__pre", "font"), "13px/1.45 var(--font-mono)");
  eq("pre bg", decl(".task-view .err__pre", "background"), "var(--surface-2)");
  eq("pre wrap", decl(".task-view .err__pre", "white-space"), "pre-wrap");
  eq("pre max", decl(".task-view .err__pre", "max-height"), "240px");
  eq("pre scroll", decl(".task-view .err__pre", "overflow-y"), "auto");
  eq("text", decl(".task-view .err__text", "font"), "14px/1.5 var(--font-ui)");
});

test("AC-42: на 320 diff-сетка 22/64/16, gap 6, padding 7/8", () => {
  eq("grid", decl(".task-view .prow", "grid-template-columns", media340), "22px 64px 16px minmax(0, 1fr)");
  eq("gap", decl(".task-view .prow", "gap", media340), "6px");
  eq("pad", decl(".task-view .prow", "padding", media340), "7px 8px");
  eq("tag", decl(".task-view .ptag", "font-size", media340), "11px");
});

/* ---------- Режим кода ---------- */

test("AC-22: код-режим — колонка по --vvh, скрытие шапки/результата", () => {
  eq("height", decl(".task-view.is-code-mode", "height"), "calc(var(--vvh, 100dvh) - var(--topbar-h, 52px))");
  eq("head", decl(".task-view.is-code-mode .task-head", "display"), "none");
  eq("hints", decl(".task-view.is-code-mode .hints", "display"), "none");
  eq("result", decl(".task-view.is-code-mode #task-result", "display"), "none");
  eq("ctx", decl(".task-view.is-code-mode .ctx", "display"), "flex");
  eq("ctx base", decl(".task-view .ctx", "height"), "44px");
  eq("ctx title", decl(".task-view .ctx__t", "font-size"), "15px");
  eq("ctx btn", decl(".task-view .ctx__u", "min-height"), "44px");
  eq("ctx btn font", decl(".task-view .ctx__u", "font"), "11px/1.3 var(--font-mono)");
  eq("body", decl("body.is-code-mode", "overflow"), "hidden");
  eq("editor", decl(".task-view.is-code-mode .code-editor", "min-height"), "192px");
  eq("flex", decl(".task-view.is-code-mode .code-editor", "flex"), "1 1 auto");
});

test("AC-23: условие в коде — ≤ 30% --vvh, внутренний скролл, минимум 144", () => {
  eq("display", decl(".task-view.is-code-mode .cond--code:not([hidden])", "display"), "block");
  eq("max", decl(".task-view.is-code-mode .cond--code:not([hidden])", "max-height"), "calc(.3 * var(--vvh, 100dvh))");
  eq("scroll", decl(".task-view.is-code-mode .cond--code:not([hidden])", "overflow-y"), "auto");
  eq("editor", decl(".task-view.is-code-mode.cond-open .code-editor", "min-height"), "144px");
});

test("D-9: панель вставки только в режиме кода", () => {
  eq("hidden", decl(".task-view:not(.is-code-mode) .ins", "display"), "none");
  eq("base", decl(".task-view .ins", "display"), "flex");
  eq("code ctx", decl(".task-view.is-code-mode .ctx", "display"), "flex");
});

test("F14: ручка листа сброса 36×4 px", () => {
  eq("w", decl(".modal--sheet .sheet__grab", "width"), "36px");
  eq("h", decl(".modal--sheet .sheet__grab", "height"), "4px");
  eq("r", decl(".modal--sheet .sheet__grab", "border-radius"), "2px");
  eq("bg", decl(".modal--sheet .sheet__grab", "background"), "var(--line-2)");
});

test("§3.1: .task-view — колонка без карточки, min-height от topbar", () => {
  eq("display", decl(".task-view", "display"), "flex");
  eq("dir", decl(".task-view", "flex-direction"), "column");
  eq("min", decl(".task-view", "min-height"), "calc(100dvh - var(--topbar-h, 52px))");
  eq("bg", decl(".task-view", "background"), "transparent");
  eq("border", decl(".task-view", "border"), "0");
  eq("pad", decl(".task-view", "padding"), "0");
  eq("bleed", decl(".task-view", "--task-bleed-l"), "max(16px, env(safe-area-inset-left))");
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);

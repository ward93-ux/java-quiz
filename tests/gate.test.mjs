/* Затвор доступа (мягкий) по Telegram-ID: текстовые проверки T-01…T-16.
   Запуск: node tests/gate.test.mjs. Браузер не нужен. */

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const read = (path) => readFileSync(join(ROOT, path), "utf8");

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

const html = read("index.html");
const css = read("css/styles.css");
const appSource = read("js/app.js");
const gateSource = read("js/gate.js");
const themeSource = read("js/theme.js");
const swSource = read("sw.js");

await import(pathToFileURL(join(ROOT, "js/gate.js")).href);
const gate = globalThis.JavaTimeGate;

const OWNER = 149809532;

const webApp = (id) => ({
  initData: "query_id=gate-test",
  initDataUnsafe: { user: { id } },
});

const resolve = (input) => gate.resolve(input);

const collectFiles = (directory) => {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...collectFiles(full));
    else files.push(full);
  }
  return files;
};

/* ---------- T-01 ---------- */

test("T-01: OWNER_IDS — [149809532], числа, frozen; ID только в gate.js", () => {
  assert(Array.isArray(gate.OWNER_IDS), "OWNER_IDS не массив");
  assert(gate.OWNER_IDS.length === 1 && gate.OWNER_IDS[0] === OWNER, `OWNER_IDS: ${gate.OWNER_IDS.join(",")}`);
  assert(gate.OWNER_IDS.every((id) => typeof id === "number"), "OWNER_IDS не числа");
  assert(Object.isFrozen(gate.OWNER_IDS), "OWNER_IDS не frozen");
  assert(Object.isFrozen(gate), "JavaTimeGate не frozen");
  const needle = String(OWNER);
  const jsFiles = collectFiles(join(ROOT, "js")).filter((file) => !file.endsWith(join("js", "gate.js")));
  const hits = jsFiles.filter((file) => readFileSync(file, "utf8").includes(needle));
  assert(hits.length === 0, `ID найден вне gate.js: ${hits.map((file) => file.slice(ROOT.length + 1)).join(", ")}`);
  assert(!html.includes(needle), "ID найден в index.html");
});

/* ---------- T-02 ---------- */

test("T-02: владелец в Telegram → allowed/owner", () => {
  const decision = resolve({ webApp: webApp(OWNER), hostname: "javatime.ru", telegramSignals: false });
  assert(decision.access === "allowed" && decision.reason === "owner", JSON.stringify(decision));
});

/* ---------- T-03 ---------- */

test("T-03: чужой в Telegram → denied/foreign", () => {
  const decision = resolve({ webApp: webApp(123456789), hostname: "javatime.ru", telegramSignals: false });
  assert(decision.access === "denied" && decision.reason === "foreign", JSON.stringify(decision));
});

/* ---------- T-04 ---------- */

test("T-04: нет Telegram на проде → denied/no-telegram", () => {
  const none = resolve({ webApp: null, hostname: "javatime.ru", telegramSignals: false });
  assert(none.access === "denied" && none.reason === "no-telegram", JSON.stringify(none));
  const empty = resolve({ webApp: { initData: "" }, hostname: "javatime.ru", telegramSignals: false });
  assert(empty.access === "denied" && empty.reason === "no-telegram", JSON.stringify(empty));
});

/* ---------- T-05 ---------- */

test("T-05: Telegram-контекст без личности → fail-open/no-user", () => {
  const variants = [
    { initData: "query_id=x" },
    { initData: "query_id=x", initDataUnsafe: null },
    { initData: "query_id=x", initDataUnsafe: {} },
    { initData: "query_id=x", initDataUnsafe: { user: null } },
    { initData: "query_id=x", initDataUnsafe: { user: {} } },
  ];
  variants.forEach((app, index) => {
    const decision = resolve({ webApp: app, hostname: "javatime.ru", telegramSignals: false });
    assert(
      decision.access === "fail-open" && decision.reason === "no-user",
      `вариант ${index}: ${JSON.stringify(decision)}`
    );
  });
});

/* ---------- T-06 ---------- */

test("T-06: формат id — строка допустима, мусор → denied/foreign", () => {
  const allowed = resolve({ webApp: webApp("149809532"), hostname: "javatime.ru", telegramSignals: false });
  assert(allowed.access === "allowed" && allowed.reason === "owner", JSON.stringify(allowed));
  const bad = ["149809532x", 0, -1, 149809532.5, null];
  bad.forEach((id) => {
    const decision = resolve({ webApp: webApp(id), hostname: "javatime.ru", telegramSignals: false });
    assert(
      decision.access === "denied" && decision.reason === "foreign",
      `id=${String(id)}: ${JSON.stringify(decision)}`
    );
  });
});

/* ---------- T-07 ---------- */

test("T-07: localhost-исключение и похожие хосты", () => {
  const local = (hostname, app) =>
    resolve({ webApp: app, hostname, telegramSignals: false });
  ["localhost", "127.0.0.1"].forEach((hostname) => {
    const decision = local(hostname, null);
    assert(decision.access === "allowed" && decision.reason === "test-localhost", `${hostname}: ${JSON.stringify(decision)}`);
  });
  const prod = local("javatime.ru", null);
  assert(prod.access === "denied" && prod.reason === "no-telegram", JSON.stringify(prod));
  const foreign = local("localhost", webApp(42));
  assert(foreign.access === "denied" && foreign.reason === "foreign", JSON.stringify(foreign));
  const near = ["localhost.evil", "127.0.0.1.evil", "evil.localhost", "[::1]", "127.0.0.2", "localhost?x=1", "localhost#x"];
  near.forEach((hostname) => {
    const decision = local(hostname, null);
    assert(
      decision.access === "denied" && decision.reason === "no-telegram",
      `${hostname}: ${JSON.stringify(decision)}`
    );
  });
});

/* ---------- T-08 ---------- */

test("T-08: guard app.js внутри IIFE до startPerf и только для denied", () => {
  const iife = appSource.indexOf("(() => {");
  const guard = appSource.indexOf('document.documentElement.dataset.access === "denied"', iife);
  const perf = appSource.indexOf("startPerf();", iife);
  assert(iife >= 0, "не найден IIFE app.js");
  assert(guard > iife, "guard не внутри IIFE");
  assert(perf > guard, "guard не до startPerf()");
  const line = appSource.slice(iife, guard).trimEnd().split("\n").pop() || "";
  assert(!/fail-open/.test(line), "guard не должен трогать fail-open");
  assert(appSource.includes('if (document.documentElement.dataset.access === "denied") return;'), "guard не strict === denied");
});

/* ---------- T-09 ---------- */

test("T-09: разметка #gate, копия, семантика, только финальные классы", () => {
  assert(/<html[^>]*\bdata-gate-page\b/.test(html), "у <html> нет data-gate-page");
  const appOpen = html.indexOf('<div class="app">');
  const navEnd = html.indexOf("</nav>", appOpen);
  const appClose = html.indexOf("</div>", navEnd);
  const gateId = html.indexOf('id="gate"');
  const gateStart = html.lastIndexOf("<section", gateId);
  const gateEnd = html.indexOf("</section>", gateId) + "</section>".length;
  const modal = html.indexOf('<div id="modal-root">');
  assert(gateId > 0 && gateStart >= 0, "нет секции #gate");
  assert(gateStart > appClose, "#gate не после .app");
  assert(gateEnd < modal, "#gate не перед #modal-root");
  const gateHtml = html.slice(gateStart, gateEnd);

  const titleMatch = gateHtml.match(/<p[^>]*class="gate__title"[^>]*>([\s\S]*?)<\/p>/);
  assert(titleMatch, "нет .gate__title");
  const titleText = titleMatch[1]
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
  assert(titleText === "Мы скоро вернёмся", `заголовок: «${titleText}»`);
  assert(titleMatch[0].includes('role="heading"') && titleMatch[0].includes('aria-level="1"'), "заголовок без role=heading/aria-level=1");

  const subMatch = gateHtml.match(/<p[^>]*class="gate__sub"[^>]*>([\s\S]*?)<\/p>/);
  assert(subMatch, "нет .gate__sub");
  const subText = subMatch[1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  assert(subText === "Загляните чуть позже.", `подпись: «${subText}»`);

  assert(!/<h1/i.test(html), "в index.html есть <h1>");
  assert(!/<\s*a\b/i.test(gateHtml), "в #gate есть <a>");
  assert(!/<\s*button\b/i.test(gateHtml), "в #gate есть <button>");
  assert(!/tabindex/i.test(gateHtml), "в #gate есть tabindex");
  assert(!/role="button"/i.test(gateHtml), "в #gate есть role=button");

  const artTag = gateHtml.match(/<svg[^>]*class="gate__art"[^>]*>/);
  assert(artTag, "нет .gate__art");
  assert(artTag[0].includes('role="img"'), "арт без role=img");
  assert(
    artTag[0].includes('aria-label="Чашка кофе с паром на столе и окно терминала Java Time с курсором"'),
    "aria-label арта не из v3"
  );
  assert(gateHtml.includes("M11.5 15L30.5 32L11.5 49") && gateHtml.includes("M40.5 49H52.5"), "нет знака «Курсор»");

  const classes = [...gateHtml.matchAll(/class="([^"]+)"/g)]
    .flatMap((match) => match[1].split(/\s+/))
    .filter(Boolean);
  classes.forEach((name) => {
    assert(
      name === "gate" || name.startsWith("gate__") || name.startsWith("gate-art__"),
      `посторонний класс в #gate: .${name}`
    );
  });
});

/* ---------- T-10 ---------- */

test("T-10: порядок head, gate.js в sw-регулярке и с версией подвала", () => {
  const theme = html.indexOf("тема до отрисовки");
  const cssLink = html.indexOf('rel="stylesheet"');
  const vendor = html.indexOf("js/vendor/telegram-web-app.js");
  const gateScript = html.indexOf('src="js/gate.js');
  const splash = html.indexOf("splash skip/top");
  assert(theme >= 0 && theme < cssLink, "тема не перед CSS");
  assert(cssLink < vendor, "вендор не после CSS");
  assert(vendor < gateScript, "gate.js не после вендора");
  assert(gateScript < splash, "gate.js не до splash-скрипта");

  const tagMatch = html.match(/<script src="js\/gate\.js\?v=([\d.]+)"><\/script>/);
  assert(tagMatch, "нет подключения js/gate.js?v=");
  const swRegex = /(?:src|href)="((?:js|css)\/[^"]+)"/g;
  const matched = [...`<script src="js/gate.js?v=${tagMatch[1]}"></script>`.matchAll(swRegex)];
  assert(matched.length === 1 && matched[0][1] === `js/gate.js?v=${tagMatch[1]}`, "sw-регулярка не ловит gate.js");
  const footer = html.match(/class="footer__version"[^>]*>([\d.]+)</);
  assert(footer, "нет версии подвала");
  assert(tagMatch[1] === footer[1], `?v=${tagMatch[1]} ≠ подвал ${footer[1]}`);
  assert(swSource.includes("(?:src|href)"), "sw.js без регулярки ассетов");
});

/* ---------- T-11 ---------- */

test("T-11: CSS-контракт заглушки и page-scoped скрытие", () => {
  const start = css.indexOf("/* ---------- Заглушка доступа ---------- */");
  const end = css.indexOf("/* ---------- Утилиты ---------- */", start);
  assert(start >= 0 && end > start, "нет секции «Заглушка доступа» перед «Утилиты»");
  const section = css.slice(start, end);

  assert(/html\[data-gate-page\]\s+\.gate\s*\{[^}]*display:\s*none/.test(section), "по умолчанию .gate не скрыта");
  assert(
    /html\[data-gate-page\]\[data-access="denied"\]\s+\.gate\s*\{[^}]*display:\s*flex/.test(section),
    "denied .gate не display:flex"
  );

  const hideTargets = [".topbar", ".h2-compact", ".app", ".app-nav", ".footer", ".splash", "#modal-root", "#toast-root"];
  const withoutComments = section.replace(/\/\*[\s\S]*?\*\//g, " ");
  const rules = [...withoutComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  rules.forEach(([, selectorText, body]) => {
    if (!/display\s*:\s*none|visibility\s*:\s*hidden/.test(body)) return;
    selectorText
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean)
      .forEach((selector) => {
        if (selector.endsWith(".gate")) return;
        const hidesShell = hideTargets.some((target) => new RegExp(`${target.replace(".", "\\.")}(?![\\w-])`).test(selector));
        if (hidesShell) {
          assert(
            selector.startsWith('html[data-gate-page][data-access="denied"]'),
            `глобальное скрытие: ${selector}`
          );
        }
      });
  });
  assert(section.includes("env(safe-area-inset-top"), "нет env(safe-area-inset-top)");
  assert(section.includes("env(safe-area-inset-bottom"), "нет env(safe-area-inset-bottom)");
  assert(section.includes("var(--gate-top"), "нет var(--gate-top)");
  assert(section.includes("var(--gate-bottom"), "нет var(--gate-bottom)");
  assert(/@media\s*\(max-width:\s*340px\)/.test(section), "нет @media (max-width: 340px)");

  const fontSizes = [...section.matchAll(/font-size\s*:\s*([^;]+);/g)].map((match) => match[1].trim());
  fontSizes.forEach((value) => assert(/^var\(--fs-\d+\)$/.test(value), `сырой font-size: ${value}`));
  assert((css.match(/--fs-\d+\s*:/g) || []).length === 12, "изменилось число токенов --fs-*");
  assert(!/!important/.test(section), "!important в секции заглушки");

  const fsDefs = [...css.matchAll(/--fs-\d+\s*:/g)].length;
  assert(fsDefs === 12, `токенов --fs-*: ${fsDefs}`);

  ["docs/design.html", "promo.html", "admin/index.html"].forEach((file) => {
    /* promo.html — локальный файл вне git (.gitignore): на CI его нет. */
    if (!existsSync(join(ROOT, file))) return;
    const source = read(file);
    assert(!/data-gate-page/.test(source), `${file}: появился data-gate-page`);
    assert(!/js\/gate\.js/.test(source), `${file}: подключён js/gate.js`);
  });
});

/* ---------- T-12 ---------- */

test("T-12: splash-skip пропускает сплэш только при data-access=denied", () => {
  const marker = html.indexOf("splash skip/top");
  const scriptEnd = html.indexOf("</script>", marker);
  const scriptStart = html.lastIndexOf("<script>", marker);
  assert(scriptStart >= 0 && scriptEnd > marker, "не найден inline splash-скрипт");
  const script = html.slice(scriptStart, scriptEnd);
  assert(script.includes('document.documentElement.dataset.access === "denied"'), "splash-skip не смотрит на denied");
  assert(!/dataset\.access\s*!==?\s*"denied"/.test(script), "splash-skip инвертирует denied");
  ["q.has(\"smoke\")", "q.has(\"css-baseline\")", "q.has(\"preview\")", 'q.get("splash") === "off"', "startParam ==="].forEach(
    (needle) => assert(script.includes(needle), `потеряно условие: ${needle}`)
  );
});

/* ---------- T-13 ---------- */

test("T-13: gate.js без сети/storage/ESM и с фиксированным набором решений", () => {
  ["fetch(", "XMLHttpRequest", "sendBeacon", "localStorage.setItem", "sessionStorage.setItem"].forEach((needle) => {
    assert(!gateSource.includes(needle), `запрещённое в gate.js: ${needle}`);
  });
  assert(!/\bimport\b/.test(gateSource), "в gate.js есть import");
  assert(!/\bexport\b/.test(gateSource), "в gate.js есть export");

  const accesses = new Set(["allowed", "denied", "fail-open"]);
  const reasons = new Set([
    "owner",
    "test-localhost",
    "foreign",
    "no-telegram",
    "no-user",
    "telegram-object-missing",
  ]);
  const inputs = [
    undefined,
    null,
    {},
    { webApp: null },
    { webApp: 5 },
    { webApp: {} },
    { webApp: { initData: "x" } },
    { webApp: { initData: "x", initDataUnsafe: {} } },
    { webApp: { initData: "x", initDataUnsafe: { user: { id: OWNER } } } },
    { webApp: { initData: "x", initDataUnsafe: { user: { id: 1 } } } },
    { webApp: null, hostname: "localhost", telegramSignals: false },
    { webApp: null, hostname: "javatime.ru", telegramSignals: true },
  ];
  inputs.forEach((input) => {
    const decision = resolve(input);
    assert(accesses.has(decision.access), `access вне набора: ${JSON.stringify(decision)}`);
    assert(reasons.has(decision.reason), `reason вне набора: ${JSON.stringify(decision)}`);
  });
});

/* ---------- T-14 ---------- */

test("T-14: hex темы в gate.js совпадают с THEME_HEX в theme.js", () => {
  const match = themeSource.match(/THEME_HEX\s*=\s*\{\s*dark:\s*"([^"]+)",\s*light:\s*"([^"]+)"\s*\}/);
  assert(match, "не разобран THEME_HEX");
  assert(match[1] === "#0d0f12" && match[2] === "#f3f1ec", `THEME_HEX: ${match.slice(1).join(" / ")}`);
  assert(gateSource.includes(`"${match[1]}"`), "в gate.js нет тёмного hex");
  assert(gateSource.includes(`"${match[2]}"`), "в gate.js нет светлого hex");
});

/* ---------- T-15 ---------- */

test("T-15: Node-safe импорт и resolve без DOM", () => {
  assert(typeof window === "undefined", "в Node есть window");
  assert(typeof document === "undefined", "в Node есть document");
  assert(gate && typeof gate.resolve === "function", "JavaTimeGate.resolve недоступна");
  const decision = gate.resolve({ webApp: null, hostname: "javatime.ru", telegramSignals: false });
  assert(decision.access === "denied" && decision.reason === "no-telegram", JSON.stringify(decision));
  const result = gate.resolve(undefined);
  assert(result.access === "denied" && result.reason === "no-telegram", JSON.stringify(result));
});

/* ---------- T-16 ---------- */

test("T-16: fail-open-решения", () => {
  const missing = resolve({ webApp: null, hostname: "javatime.ru", telegramSignals: true });
  assert(
    missing.access === "fail-open" && missing.reason === "telegram-object-missing",
    JSON.stringify(missing)
  );
  const none = resolve({ webApp: null, hostname: "javatime.ru", telegramSignals: false });
  assert(none.access === "denied" && none.reason === "no-telegram", JSON.stringify(none));
  const local = resolve({ webApp: null, hostname: "localhost", telegramSignals: false });
  assert(local.access === "allowed" && local.reason === "test-localhost", JSON.stringify(local));
  const empty = resolve({ webApp: { initData: "" }, hostname: "javatime.ru", telegramSignals: true });
  assert(empty.access === "denied" && empty.reason === "no-telegram", JSON.stringify(empty));
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed > 0) process.exit(1);

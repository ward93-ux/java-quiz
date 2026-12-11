/* Оболочка пилота: index.html, шапка, док, офлайн-баннер, версия, оболочка JS.
   Проверки текстовые — браузер для этих AC не нужен. */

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

const html = readFileSync(join(ROOT, "index.html"), "utf8");
const shell = readFileSync(join(ROOT, "js/app-shell.js"), "utf8");
const css = readFileSync(join(ROOT, "css/styles.css"), "utf8");

const header = html.slice(html.indexOf("<header"), html.indexOf("</header>") + "</header>".length);
const appStart = html.indexOf('<div class="app">');
const offlineStart = html.indexOf('id="offline-bar"');
const mainStart = html.indexOf('<main id="app"');
const footerStart = html.indexOf('<footer class="footer">');
const footerEnd = html.indexOf("</footer>") + "</footer>".length;
const navStart = html.indexOf('<nav class="app-nav"');

test("AC-17: три вкладки дока с data-action и подписями", () => {
  assert(navStart > footerEnd, "#app-nav не последний ребёнок .app");
  assert(html.slice(navStart).includes("</nav>"), "нет закрытия дока");
  const nav = html.slice(navStart, html.indexOf("</nav>", navStart));
  const actions = [...nav.matchAll(/data-action="(nav-[a-z-]+)"/g)].map((match) => match[1]);
  assert(
    actions.join(",") === "nav-home,nav-practice,nav-progress",
    `data-action: ${actions.join(",")}`
  );
  const labels = [...nav.matchAll(/<span class="app-nav__text">([^<]+)<\/span>/g)].map((match) =>
    match[1].trim()
  );
  assert(labels.join(",") === "Курс,Практика,Прогресс", `подписи: ${labels.join(",")}`);
  const icons = [...nav.matchAll(/<svg class="app-nav__icon"/g)].length;
  assert(icons === 3, `иконок дока: ${icons}`);
});

test("AC-10: знак 28/24 px по спеке, span-заголовок, aria-label, без подзаголовка", () => {
  assert(header.includes('class="brand"'), "нет .brand");
  assert(header.includes('data-action="home"'), "бренд не ведёт на главную");
  assert(header.includes('aria-label="Java Time — на главную"'), "нет aria-label бренда");
  assert(
    /<span class="brand__logo"[^>]*>[\s\S]*?<svg viewBox="0 0 64 64"(?![^>]*width=)/.test(header),
    "знак без фиксированного размера в атрибутах (размер задаёт CSS: 28/24)"
  );
  assert(
    /<span class="brand__title">Java Time<\/span>/.test(header),
    "заголовок бренда не <span> или не 15/700-разметка"
  );
  assert(!/<h1[^>]*>Java Time/.test(header), "бренд остался <h1>");
  assert(!header.includes("тренажёр по Java"), "в шапке остался подзаголовок");
  assert(
    header.includes("M11.5 15L30.5 32L11.5 49") && header.includes("M40.5 49H52.5"),
    "пути знака «Курсор» не совпадают с утверждёнными"
  );
});

test("AC-11: кнопка возврата — id, hidden, aria-label", () => {
  assert(/<button class="topbar__back" id="topbar-back" type="button" hidden aria-label="Назад">/.test(html), "разметка ← не совпадает");
  assert(
    html.includes('<span class="topbar__back-arrow" aria-hidden="true">←</span>'),
    "стрелка ← не aria-hidden"
  );
  assert(html.includes('<span class="topbar__back-label">'), "нет label возврата");
});

test("AC-10: две подписи возврата — полная и короткая для 320", () => {
  assert(
    html.includes(
      '<span class="topbar__back-label"><span class="topbar__back-text"></span><span class="topbar__back-short"></span></span>'
    ),
    "нет двух span внутри topbar__back-label"
  );
  const topbar = readFileSync(join(ROOT, "js/topbar.js"), "utf8");
  assert(topbar.includes("shortText"), "topbar.set не принимает shortText");
  assert(topbar.includes("topbar__back-short"), "topbar не пишет короткую подпись");
  assert(topbar.includes("has-short"), "нет класса has-short для 320");
  assert(topbar.includes("shortText !== full"), "shortText не сравнивается с text");
});

test("H2 entry: hidden, aria/title, chevron, перед theme", () => {
  assert(html.includes('id="topbar-entry"'), "нет #topbar-entry");
  assert(
    /<button class="topbar__entry" id="topbar-entry" type="button" hidden\s+aria-label="Развернуть на весь экран" title="Развернуть на весь экран">/.test(
      html
    ),
    "разметка entry не совпадает"
  );
  assert(html.includes("icons/sprite.svg#chevron"), "нет chevron");
  assert(html.indexOf('id="topbar-entry"') < html.indexOf('id="theme-btn"'), "entry не перед theme");
});

test("compact 44: header до .app, back/title/condition без exit", () => {
  const compactAt = html.indexOf('id="h2-compact"');
  const appAt = html.indexOf('<div class="app">');
  assert(compactAt > 0 && appAt > compactAt, "compact не перед .app");
  assert(/<header class="h2-compact" id="h2-compact" hidden>/.test(html), "нет hidden-заголовка");
  assert(html.includes('id="h2-compact-back"'), "нет back");
  assert(html.includes('id="h2-compact-title"'), "нет title");
  assert(html.includes('id="h2-compact-condition"'), "нет condition");
  assert(!html.includes('id="h2-compact-exit"'), "exit не нужен");
  assert(!html.includes('data-action="exit-fullscreen"'), "exit action не нужен");
  assert(!html.includes("Свернуть — выйти из fullscreen"), "exit aria не нужна");
});

test("AC-12: кнопка темы — 44 px, три иконки, data-pref, title/aria-label", () => {
  assert(html.includes('class="theme-btn" id="theme-btn"'), "нет кнопки темы");
  assert(html.includes('data-pref="auto"'), "нет data-pref=auto");
  assert((html.match(/data-theme-icon=/g) || []).length === 3, "не три иконки темы");
  assert(html.includes('title="Тема: Авто. Нажми, чтобы переключить"'), "title темы не совпадает");
  assert(html.includes('aria-label="Тема: Авто. Переключить тему"'), "aria-label темы не совпадает");
  assert(html.includes('<span class="theme-btn__text">авто</span>'), "нет подписи режима");
});

test("AC-13: viewport-fit=cover и inline-скрипт на новых hex", () => {
  assert(
    html.includes('name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover"'),
    "viewport без viewport-fit=cover"
  );
  assert(html.includes('<meta name="theme-color" content="#0d0f12" />'), "theme-color не #0d0f12");
  const inline = html.slice(html.indexOf("<script>"), html.indexOf("</script>"));
  assert(inline.includes("#0d0f12") && inline.includes("#f3f1ec"), "inline-скрипт не на новых hex");
  assert(inline.indexOf("#0d0f12") < html.indexOf('rel="stylesheet"'), "скрипт темы после CSS");
});

test("AC-48/AC-49: офлайн-баннер — место, hidden, role, копии §9.3", () => {
  assert(offlineStart > appStart, "баннер вне .app");
  assert(offlineStart < mainStart, "баннер не перед <main>");
  assert(/id="offline-bar" role="status" hidden/.test(html), "нет role=status/hidden");
  assert(html.includes('<b class="offline-bar__title">Нет сети</b>'), "нет копии №16");
  assert(
    html.includes(
      '<span class="offline-bar__text">Прогресс сохраняется на устройстве. Проверка кода — когда вернётся сеть.</span>'
    ),
    "нет копии №17"
  );
  assert(html.includes("icons/sprite.svg#cloud-offline"), "нет иконки cloud-offline");
});

test("задача 93: баннер ошибки записи — место, hidden, кнопка «Повторить»", () => {
  const storageStart = html.indexOf('id="storage-bar"');
  assert(storageStart > offlineStart, "баннер ошибки записи не после офлайн-баннера");
  assert(storageStart < mainStart, "баннер ошибки записи не перед <main>");
  assert(/id="storage-bar" role="alert" hidden/.test(html), "нет role=alert/hidden");
  assert(html.includes('id="storage-retry"'), "нет кнопки повтора");
  assert(html.includes(">Повторить</button>"), "подпись кнопки не «Повторить»");
  assert(html.includes("icons/sprite.svg#cloud-error"), "нет иконки cloud-error");
  assert(shell.includes('"javaquiz:storage-error"'), "оболочка не слушает ошибку записи");
  assert(shell.includes("retryStorage"), "оболочка не вызывает retryStorage");
  assert(shell.includes("getStorageState"), "оболочка не проверяет состояние хранилища");
});

test("AC-16: облако — span[id=cloud-badge], hidden, не кнопка", () => {
  assert(html.includes('<span class="cloud-badge" id="cloud-badge" hidden></span>'), "разметка облака не та");
  assert(!/<button[^>]*id="cloud-badge"/.test(html), "облако стало кнопкой");
});

test("AC-21: #app-nav — после footer внутри .app", () => {
  assert(footerStart > mainStart, "footer не после main");
  assert(navStart > footerStart, "док не после footer");
  const afterNav = html.slice(html.indexOf("</nav>", navStart) + "</nav>".length);
  assert(afterNav.includes("</div>"), "нет закрытия .app после дока");
  const appClose = html.indexOf("</div>", html.indexOf("</nav>", navStart));
  assert(html.indexOf('<div id="modal-root">') > appClose, "модалка попала в .app");
});

test("AC-55: семантика — один h1 на главной нет, ARIA в оболочке", () => {
  assert(!/<h1/.test(html), "в оболочке остался h1 (главная даёт hero-h1)");
  assert(html.includes('role="status" aria-live="polite"'), "статус-регион потерян");
  assert(html.includes('id="toast-root" class="toast-root" aria-live="polite"'), "тост-регион потерян");
});

test("AC-68: подвал скрыт везде, версия — строкой в прогрессе", () => {
  assert(/\.footer\s*\{\s*display:\s*none;?\s*\}/.test(css), "подвал не скрыт");
  assert(/body\[data-screen="progress"\]\s+\.footer\s*\{[^}]*display:\s*block/.test(css), "нет строки версии в прогрессе");
  assert(css.includes('content: "Версия "'), "нет подписи «Версия»");
  assert(/body\.no-dock\s+\.app\s*\{[^}]*padding-bottom:\s*0/.test(css), "нет no-dock padding-bottom 0");
  assert(css.includes(".footer > span:not(.footer__version)"), "скрываются и версия, и текст подвала");
  assert(/body\[data-screen="progress"\]\s+\.footer__version\s*\{[^}]*display:\s*inline/.test(css), "версия не показана строкой");
});

test("AC-68: версия в подвале валидна и совпадает с кэшем SW", () => {
  const match = html.match(/<span class="footer__version"[^>]*>(\d+\.\d+)<\/span>/);
  assert(match, "нет footer__version в разметке");
  const version = match[1];
  const sw = readFileSync(join(ROOT, "sw.js"), "utf8");
  assert(sw.includes(`java-quiz-v${version}`), `кэш SW не совпадает с версией ${version}`);
});

test("AC-71: один interval, один visibilitychange, ResizeObserver, офлайн", () => {
  assert((shell.match(/setInterval\(refreshDue/g) || []).length === 1, "не один setInterval(refreshDue)");
  assert((shell.match(/visibilitychange/g) || []).length === 1, "не один visibilitychange");
  assert(shell.includes("ResizeObserver"), "нет ResizeObserver");
  assert(shell.includes('document.querySelector(".topbar")'), "observer не на .topbar");
  assert(shell.includes("navigator.onLine"), "нет показа баннера по navigator.onLine");
  assert(shell.includes('"online"') && shell.includes('"offline"'), "нет online/offline слушателей");
});

test("#127: controllerchange не перезагружает страницу без клика", () => {
  const start = shell.indexOf('addEventListener("controllerchange"');
  assert(start > 0, "нет обработчика controllerchange");
  const end = shell.indexOf("});", start);
  const block = shell.slice(start, end);

  assert(block.includes("showUpdateBar(reload)"), "нет баннера обновления по controllerchange");
  assert(!/\breload\(\);/.test(block), "остался автоматический reload()");
  assert(!block.includes('state.screen !== "home"'), "остался путь с авто-reload на главной");
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);

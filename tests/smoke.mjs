/* Дымовой тест в headless Chrome. Запуск: node tests/smoke.mjs
   Требуется Node 22+ (глобальный WebSocket), Python 3 и Chrome/Chromium.
   Поднимает свой сервер на PORT (по умолчанию 8199) и свой профиль Chrome. */

import { spawn } from "node:child_process";
import { existsSync, rmSync, mkdtempSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, dirname, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const PORT = Number(process.env.PORT || 8199);
const BASE = `http://127.0.0.1:${PORT}`;

const CHROME_CANDIDATES = [
  process.env.CHROME,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter(Boolean);

const chromePath = CHROME_CANDIDATES.find((candidate) => existsSync(candidate));
if (!chromePath) {
  console.log("SKIP  Chrome не найден — smoke-тест пропущен");
  process.exit(0);
}
if (typeof WebSocket === "undefined") {
  console.log("SKIP  нужен Node 22+ (глобальный WebSocket) — smoke-тест пропущен");
  process.exit(0);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const profile = mkdtempSync(join(tmpdir(), "jq-smoke-"));
let server;
let chrome;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
};

const startServer = () =>
  new Promise((resolve) => {
    server = createServer((request, response) => {
      const url = new URL(request.url, "http://localhost");
      const safePath = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, "");
      let filePath = join(ROOT, safePath);
      if (safePath === "/" || safePath === "") filePath = join(ROOT, "index.html");

      try {
        if (statSync(filePath).isDirectory()) filePath = join(filePath, "index.html");
        const body = readFileSync(filePath);
        response.writeHead(200, { "content-type": MIME[extname(filePath)] || "application/octet-stream" });
        response.end(body);
      } catch (error) {
        response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        response.end("not found");
      }
    });
    server.listen(PORT, "127.0.0.1", () => resolve());
  });
let ws;

const cleanup = () => {
  try { ws?.close(); } catch {}
  try { chrome?.kill("SIGKILL"); } catch {}
  try { server?.kill("SIGKILL"); } catch {}
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
};

process.on("exit", cleanup);
process.on("SIGINT", () => { cleanup(); process.exit(130); });

const waitFor = async (url, timeoutMs = 15000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return true;
    } catch {}
    await sleep(200);
  }
  return false;
};

const results = [];
const check = async (name, fn) => {
  try {
    const value = await fn();
    const ok = value === true || (typeof value === "object" && value.ok);
    results.push({ name, ok, value: typeof value === "object" ? value.value : value });
  } catch (error) {
    results.push({ name, ok: false, value: `ERR ${error.message.slice(0, 80)}` });
  }
};

try {
  await startServer();
  if (!(await waitFor(`${BASE}/`))) throw new Error("сервер не поднялся");

  chrome = spawn(
    chromePath,
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--disable-crash-reporter",
      "--disable-dev-shm-usage",
      `--remote-debugging-port=9333`,
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "about:blank",
    ],
    { stdio: "ignore" }
  );

  if (!(await waitFor("http://127.0.0.1:9333/json/version"))) throw new Error("Chrome не запустился");

  const targets = await (await fetch("http://127.0.0.1:9333/json/list")).json();
  const page = targets.find((target) => target.type === "page");
  if (!page) throw new Error("нет страницы для теста");

  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });

  let messageId = 0;
  const pending = new Map();
  const consoleErrors = [];

  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      message.error ? reject(new Error(JSON.stringify(message.error))) : resolve(message.result);
    } else if (message.method === "Log.entryAdded" && message.params.entry.level === "error") {
      consoleErrors.push(message.params.entry.text);
    }
  };

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      messageId += 1;
      pending.set(messageId, { resolve, reject });
      ws.send(JSON.stringify({ id: messageId, method, params }));
    });

  const evaluate = async (expression) => {
    const result = await send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (result.exceptionDetails) throw new Error(`EXPR: ${expression} | ${JSON.stringify(result.exceptionDetails.exception?.description || result.exceptionDetails).slice(0, 300)}`);
    return result.result.value;
  };

  await send("Runtime.enable");
  await send("Log.enable");
  await send("Page.enable");
  await send("Network.enable");
  await send("Network.setCacheDisabled", { cacheDisabled: true });
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1100,
    height: 1400,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await send("Page.navigate", { url: `${BASE}/?smoke=1` });
  await sleep(1200);
  await evaluate("localStorage.clear(); location.reload()");
  await sleep(1200);

  await check("страница отрисована", () => evaluate("!!document.querySelector('.home-head')"));
  await check("карточки лекций", async () => {
    const cards = await evaluate("document.querySelectorAll('.lecture-card[data-lecture]').length");
    const expected = await evaluate("import('/js/data.js').then(m => m.LESSONS.length)");
    const blocks = await evaluate("document.querySelectorAll('.lecture-card--block').length");
    return { ok: cards === expected && blocks === 1, value: `лекции ${cards} = ${expected}, блоков ${blocks}` };
  });
  await check("вторая лекция закрыта", () =>
    evaluate("document.querySelector(\".lecture-card[data-lecture='1']\")?.classList.contains('is-locked') === true")
  );

  await check("разбор: до экзамена 4 вкладки нет", async () => {
    const tabs = await evaluate("document.querySelectorAll('.app-nav__item').length");
    const nav = await evaluate("!!document.querySelector('[data-action=nav-explanation]')");
    const card = await evaluate("!!document.querySelector('[data-action=open-explanation]')");
    const text = await evaluate("document.body.textContent.includes('Объяснение кода')");
    return { ok: tabs === 3 && !nav && !card && !text, value: `tabs=${tabs}, nav=${nav}, card=${card}, text=${text}` };
  });

  await check("практика: карточка после лекции 4", async () => {
    const after = await evaluate(
      "document.querySelector(\".lecture-card[data-lecture='3']\").nextElementSibling?.classList.contains('lecture-card--block') === true"
    );
    const state = await evaluate("document.querySelector('.lecture-card--block')?.dataset.state");
    const text = await evaluate("document.querySelector('.lecture-card--block')?.textContent || ''");
    const noLectureFive = !/Лекция\s*5/.test(text) && !/\b05\b/.test(text);
    const bodyNoLectureFive = await evaluate("!/Лекция\\s*5/.test(document.body.textContent)");
    return { ok: after && state === "locked" && noLectureFive && bodyNoLectureFive && text.includes("порог 75%"), value: `${after}, ${state}, ${noLectureFive}` };
  });
  await check("практика: locked-карточка не приглушена", () =>
    evaluate("getComputedStyle(document.querySelector('.lecture-card--block')).opacity === '1'")
  );

  await evaluate("document.querySelector('.lecture-card--block').click()");
  await sleep(500);
  await check("практика: locked-экран блока", async () => {
    const locked = await evaluate("!!document.querySelector('.block-screen .lecture-locked')");
    const rows = await evaluate("document.querySelectorAll('.task-row').length");
    const editor = await evaluate("!!document.querySelector('.code-editor')");
    const cta = await evaluate("!!document.querySelector(\"[data-action='open-lecture'][data-lecture='3']\")");
    return { ok: locked && rows === 0 && !editor && cta, value: `locked=${locked}, rows=${rows}, editor=${editor}, cta=${cta}` };
  });
  await evaluate("document.getElementById('topbar-back').click()");
  await sleep(400);
  await check("практика: locked-экран возвращает на главную", () => evaluate("!!document.querySelector('.home-head')"));

  await evaluate("document.querySelector(\".lecture-card[data-lecture='0']\").click()");
  await sleep(300);
  await check("лекция открывается", () => evaluate("!!document.querySelector('.lecture-screen')"));
  await check("шапка: возврат на месте", () =>
    evaluate("document.querySelector('.topbar').classList.contains('is-context') && document.getElementById('topbar-back').textContent.includes('Лекция 1')")
  );
  await evaluate("document.querySelector('[data-action=open-summary]').click()");
  await sleep(300);
  await check("конспект открывается карточкой", () => evaluate("!!document.querySelector('.summary-screen')"));
  await evaluate("document.querySelector('[data-action=mark-lecture-read]').click()");
  await sleep(300);
  await check("прочтение сохраняется", () =>
    evaluate("JSON.parse(localStorage.getItem('java-quiz.lectures.v1') || '{}')['0']?.readAt > 0")
  );
  await check("после прочтения есть возврат", () => evaluate("document.querySelector('.summary-actions')?.textContent.includes('Вернуться к лекции') === true"));
  await evaluate("document.getElementById('topbar-back').click()");
  await sleep(300);
  await evaluate("window.scrollTo(0, document.body.scrollHeight)");
  const beforeTopic = await evaluate("window.scrollY");
  await evaluate("document.querySelector('[data-topic=computer]').click()");
  await sleep(400);
  await check("тема открывается", () => evaluate("!!document.querySelector('.question__text')"));
  await check("тема открывается сверху", async () => {
    const top = await evaluate("window.scrollY");
    return { ok: beforeTopic > 0 && top === 0, value: `scroll ${beforeTopic} → ${top}` };
  });

  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true }))");
  await sleep(200);
  await check("клавиатура: выбор варианта цифрой", () =>
    evaluate("document.querySelectorAll('.option.is-selected').length === 1")
  );

  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))");
  await sleep(300);
  await check("фидбэк с пояснением", () =>
    evaluate("!!document.querySelector('.feedback') && document.querySelector('.feedback__text').textContent.length > 20")
  );
  await check("SRS записан", () =>
    evaluate("Object.keys(JSON.parse(localStorage.getItem('java-quiz.srs.v1') || '{}')).length === 1")
  );

  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))");
  await sleep(400);
  await check("клавиатура: Enter ведёт к следующему", () =>
    evaluate("(document.querySelector('.quiz-progress__label')?.textContent || '').includes('Вопрос 2')")
  );

  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(400);
  await check("клавиатура: Escape выходит к лекции", () => evaluate("!!document.querySelector('.lecture-screen')"));

  await evaluate("document.querySelector('[data-topic=computer]').click()");
  await sleep(300);
  await evaluate("history.back()");
  await sleep(400);
  await check("навигация: история назад", () => evaluate("!!document.querySelector('.lecture-screen')"));

  await evaluate(`(async () => {
    const m = await import('/js/data.js');
    const p = JSON.parse(localStorage.getItem('java-quiz.v1') || '{}');
    p.topics = p.topics || {};
    m.TOPICS.filter((topic) => topic.lesson === 0).forEach((topic) => {
      p.topics[topic.id] = { best: 100, attempts: 1 };
    });
    localStorage.setItem('java-quiz.v1', JSON.stringify(p));
    location.reload();
  })()`);
  await sleep(1500);
  await evaluate("document.querySelector(\".lecture-card[data-lecture='0']\").click()");
  await sleep(500);
  await evaluate("document.querySelector('[data-action=lecture-exam]').click()");
  await sleep(500);
  await check("экзамен: таймер", () => evaluate("/^\\d{2}:\\d{2}$/.test(document.querySelector('[data-timer]')?.textContent || '')"));
  await check("квиз: возврат в шапке", () =>
    evaluate("document.querySelector('.topbar').classList.contains('is-context') && !document.querySelector('.quiz-head .back-btn')")
  );
  await evaluate("document.getElementById('topbar-back').click()");
  await sleep(300);
  await evaluate("[...document.querySelectorAll('.modal__actions .btn')].find(b => b.textContent.includes('Выйти')).click()");
  await sleep(400);

  await check("ссылка с прогрессом", async () => {
    await evaluate("Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { window.__c = t; } }, configurable: true })");
    await evaluate("document.querySelector('[data-action=nav-progress]').click()");
    await sleep(400);
    await evaluate("document.querySelector('[data-action=share]').click()");
    await sleep(300);
    await evaluate("document.querySelector('[data-action=nav-home]').click()");
    await sleep(300);
    await sleep(300);
    const link = await evaluate("window.__c || ''");
    return { ok: link.includes("#p="), value: link.slice(0, 40) + "…" };
  });

  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(400);
  await check("мобильный без прокрутки", () =>
    evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth === false")
  );

  await send("Emulation.setDeviceMetricsOverride", { width: 320, height: 700, deviceScaleFactor: 2, mobile: true });
  await sleep(400);
  await check("мобильный 320: без прокрутки", () =>
    evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth === false")
  );
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(300);

  await check("прогресс: экран", async () => {
    await evaluate("document.querySelector('[data-action=nav-progress]').click()");
    await sleep(500);
    const stats = await evaluate("document.querySelectorAll('.progress-stats .stat').length");
    const topics = await evaluate("document.querySelectorAll('.progress-topic').length");
    const expectedTopics = await evaluate("import('./js/data.js').then(m => m.TOPICS.length)");
    await evaluate("document.querySelector('[data-action=nav-home]').click()");
    await sleep(400);
    return { ok: stats === 4 && topics === expectedTopics, value: `stats=${stats}, topics=${topics}/${expectedTopics}` };
  });

  await check("навигация: практика", () => evaluate("!!document.querySelector('[data-action=nav-practice]')"));
  await evaluate("document.querySelector('[data-action=nav-practice]').click()");
  await sleep(400);
  await check("практика: 26 задач", async () => {
    const count = await evaluate("document.querySelectorAll('.task-row').length");
    const expected = await evaluate("import('/js/practice.js').then(m => m.PRACTICE_TASKS.length)");
    return { ok: count === expected, value: `${count} = ${expected}` };
  });
  await check("практика: задачи блока не дублируются", () =>
    evaluate("document.querySelectorAll('.task-row[data-task^=\"fp-\"]').length === 0")
  );
  await evaluate("document.querySelectorAll('.task-row')[0].click()");
  await sleep(400);
  await check("практика: задача и редактор", () =>
    evaluate("!!document.querySelector('.code-editor') && document.querySelector('.code-editor').value.includes('class Main')")
  );
  await check("практика: подсказки свёрнуты", () =>
    evaluate("!!document.querySelector('.hints') && !document.querySelector('.hints').open")
  );
  await evaluate("document.getElementById('topbar-back').click()");
  await sleep(400);
  await evaluate("document.querySelector('[data-action=nav-home]').click()");
  await sleep(400);

  await evaluate(`(async () => {
    const m = await import('/js/data.js');
    const p = JSON.parse(localStorage.getItem('java-quiz.v1') || '{}');
    p.topics = p.topics || {};
    m.TOPICS.filter((topic) => topic.lesson <= 1).forEach((topic) => {
      p.topics[topic.id] = { best: 100, attempts: 1 };
    });
    localStorage.setItem('java-quiz.v1', JSON.stringify(p));
    localStorage.setItem('java-quiz.lectures.v1', JSON.stringify({ "0": { readAt: 1 }, "1": { readAt: 1 } }));
    localStorage.setItem('java-quiz.exams.v1', JSON.stringify({ "0": 100, "1": 100 }));
    location.reload();
  })()`);
  await sleep(1500);
  await evaluate("document.querySelector(\".lecture-card[data-lecture='2']\").click()");
  await sleep(500);
  await evaluate("document.querySelector('.lecture-practice-card').click()");
  await sleep(500);
  await check("практика лекции: экран задач", () =>
    evaluate("document.querySelector('.quiz-head__topic')?.textContent.includes('Практика · Лекция 3') === true")
  );
  await evaluate("document.querySelector('.task-row').click()");
  await sleep(400);
  await check("практика внутри лекции: задача открывается", () =>
    evaluate("!!document.querySelector('.code-editor')")
  );
  await check("задача: возврат в практику", async () => {
    const label = await evaluate("document.querySelector('.topbar__back-label').textContent");
    await evaluate("document.getElementById('topbar-back').click()");
    await sleep(400);
    const practice = await evaluate("!!document.querySelector('.task-list')");
    return { ok: label.includes("Практика") && practice, value: `${label.trim()} / ${practice}` };
  });
  await evaluate("document.getElementById('topbar-back').click()");
  await sleep(400);
  await check("практика лекции: возврат в лекцию", () => evaluate("!!document.querySelector('.lecture-screen')"));

  await evaluate(`(async () => {
    const exams = JSON.parse(localStorage.getItem('java-quiz.exams.v1') || '{}');
    exams["3"] = 75;
    localStorage.setItem('java-quiz.exams.v1', JSON.stringify(exams));
    location.reload();
  })()`);
  await sleep(1500);
  await check("практика: открыта после экзамена 75", async () => {
    const state = await evaluate("document.querySelector('.lecture-card--block')?.dataset.state");
    const text = await evaluate("document.querySelector('.lecture-card--block')?.textContent || ''");
    return { ok: state === "available" && text.includes("начать"), value: `${state}` };
  });

  await evaluate("document.querySelector('.lecture-card--block').click()");
  await sleep(500);
  await check("практика: экран блока", async () => {
    const kicker = await evaluate("document.querySelector('.block-screen .lecture-kicker')?.textContent || ''");
    const title = await evaluate("document.querySelector('.block-screen .lecture-title')?.textContent || ''");
    const required = await evaluate("document.querySelectorAll('.block-group .task-row').length");
    const optional = await evaluate("document.querySelectorAll('.task-row--optional').length");
    const progress = await evaluate("document.querySelector('.block-progress')?.textContent || ''");
    return {
      ok: kicker === "Практика · после лекции 4" && title === "Первая практика" && required === 10 && optional === 4 && progress.includes("0 / 6"),
      value: `${kicker} / ${title} / rows=${required} / optional=${optional}`,
    };
  });
  await check("практика: конспект-освежение", () =>
    evaluate("document.querySelectorAll('.block-refresh__item').length >= 5 && !!document.querySelector('.block-refresh__summary')")
  );
  await check("практика: группы и маркеры обязательности", async () => {
    const groups = await evaluate("document.querySelectorAll('.block-group').length");
    const req = await evaluate("document.querySelector('.task-row__req')?.textContent || ''");
    const opt = await evaluate("document.querySelector('.task-row__req--optional')?.textContent || ''");
    return { ok: groups === 2 && req.includes("обязательная") && opt.includes("по желанию"), value: `groups=${groups}` };
  });

  await evaluate("document.querySelector(\"[data-task='fp-t1']\").click()");
  await sleep(400);
  await check("практика: задача блока", async () => {
    const kicker = await evaluate("document.querySelector('.task-kicker')?.textContent || ''");
    const chip = await evaluate("document.querySelector('.task-chip--req')?.textContent || ''");
    const editor = await evaluate("document.querySelector('.code-editor')?.value.includes('MathOperations') === true");
    return { ok: kicker === "Первая практика · Задача 1 из 10" && chip.includes("обязательная") && editor, value: kicker };
  });
  await check("практика: задача блока без «Лекции»", () =>
    evaluate("!document.querySelector('.task-kicker').textContent.includes('Лекция')")
  );
  await check("практика: назад в блок", async () => {
    const label = await evaluate("document.querySelector('.topbar__back-label').textContent");
    await evaluate("document.getElementById('topbar-back').click()");
    await sleep(400);
    const block = await evaluate("!!document.querySelector('.block-screen')");
    return { ok: label.includes("Задача · Первая практика") && block, value: `${label.trim()} / ${block}` };
  });
  await evaluate("document.getElementById('topbar-back').click()");
  await sleep(400);

  await evaluate(`(() => {
    const data = JSON.parse(localStorage.getItem('java-quiz.practice.v1') || '{}');
    ["fp-t1", "fp-t2", "fp-t3", "fp-t4", "fp-t5", "fp-t6"].forEach((id) => {
      data[id] = { solved: true, solvedAt: 1 };
    });
    localStorage.setItem('java-quiz.practice.v1', JSON.stringify(data));
    location.reload();
  })()`);
  await sleep(1500);
  await check("практика: засчитана при 6/6 обязательных", async () => {
    const state = await evaluate("document.querySelector('.lecture-card--block')?.dataset.state");
    const line = await evaluate("document.querySelector('.lecture-card__optional')?.textContent || ''");
    const visible = await evaluate("(() => { const el = document.querySelector('.lecture-card__optional'); return !!el && getComputedStyle(el).display !== 'none' && el.offsetParent !== null; })()");
    const opacity = await evaluate("getComputedStyle(document.querySelector('.lecture-card--block')).opacity");
    return { ok: state === "accepted" && line.includes("осталось 4 необязательных") && visible && opacity === "1", value: `${state} / ${line.trim()}` };
  });

  await evaluate("document.querySelector('.lecture-card--block').click()");
  await sleep(500);
  await check("практика: блок засчитан, необязательные подсвечены", async () => {
    const note = await evaluate("document.querySelector('.block-note--accepted')?.textContent || ''");
    const attention = await evaluate("document.querySelector('.block-group.is-attention') !== null");
    const optional = await evaluate("document.querySelectorAll('.task-row--optional').length");
    const progress = await evaluate("document.querySelector('.block-progress')?.textContent || ''");
    return { ok: note.includes("блок засчитан") && attention && optional === 4 && progress.includes("6 / 6"), value: `${note.slice(0, 40)}…` };
  });
  await evaluate("document.getElementById('topbar-back').click()");
  await sleep(400);

  await check("разбор: после экзамена 4 — 4-я вкладка", async () => {
    const tabs = await evaluate("document.querySelectorAll('.app-nav__item').length");
    const label = await evaluate("document.querySelector('[data-action=nav-explanation] .app-nav__text')?.textContent.trim() || ''");
    const dot = await evaluate("(() => { const el = document.querySelector('[data-action=nav-explanation] .app-nav__new'); return !!el && !el.hidden; })()");
    return { ok: tabs === 4 && label === "Разбор" && dot, value: `tabs=${tabs}, label=${label}, dot=${dot}` };
  });

  await check("разбор: карточка сразу после «Первой практики»", async () => {
    const after = await evaluate("document.querySelector('.lecture-card--block')?.nextElementSibling?.classList.contains('lecture-card--explanation') === true");
    const state = await evaluate("document.querySelector('.lecture-card--explanation')?.dataset.state");
    const title = await evaluate("document.querySelector('.lecture-card--explanation .lecture-card__title')?.textContent || ''");
    const meta = await evaluate("document.querySelector('.lecture-card--explanation .lecture-card__meta')?.textContent || ''");
    const note = await evaluate("document.querySelector('.lecture-card--explanation .lecture-card__optional')?.textContent || ''");
    return {
      ok: after && state === "new" && title === "Объяснение кода" && meta.includes("10 наборов") && meta.includes("95") && note.includes("прогресс хранится на этом устройстве"),
      value: `${after}, ${state}, ${meta.trim()}`,
    };
  });

  await evaluate("document.querySelector('[data-action=nav-explanation]').click()");
  await sleep(500);

  await check("разбор: хаб с 10 наборами и 95 терминами", async () => {
    const kicker = await evaluate("document.querySelector('.explanation-hub .lecture-kicker')?.textContent || ''");
    const title = await evaluate("document.querySelector('.explanation-hub .lecture-title')?.textContent || ''");
    const rows = await evaluate("document.querySelectorAll('.explanation-hub .task-row').length");
    const sizes = await evaluate("[...document.querySelectorAll('.explanation-hub .task-row__meta')].map((el) => Number(el.textContent.trim().split(' ')[0]))");
    const progress = await evaluate("document.querySelector('.explanation-hub .block-progress__value')?.textContent || ''");
    const primary = await evaluate("document.querySelector('.explanation-primary .btn')?.textContent.trim() || ''");
    const all = await evaluate("!!document.querySelector('[data-action=open-explanation-all]')");
    const sum = sizes.reduce((total, size) => total + size, 0);
    return {
      ok: kicker.includes("Дополнительно · после лекции 4") && title === "Объяснение кода" && rows === 10 && sizes.every((size) => size >= 9 && size <= 10) && sum === 95 && progress.includes("0 / 95") && primary.startsWith("Начать:") && all,
      value: `${rows} наборов, сумма ${sum}, ${progress.trim()}, ${primary.trim()}`,
    };
  });

  await check("разбор: ровно три вкладки «Термины», «Код» и «Фразы»", async () => {
    const labels = await evaluate("[...document.querySelectorAll('.explanation-hub .explanation-tab')].map((el) => el.textContent.trim())");
    const selected = await evaluate("document.querySelector('.explanation-hub .explanation-tab[aria-selected=true]')?.textContent.trim() || ''");
    const phrases = await evaluate("document.querySelector('.explanation-hub').textContent.includes('Фразы')");
    const role = await evaluate("document.querySelector('.explanation-hub [role=tablist]')?.getAttribute('aria-label') || ''");
    const panels = await evaluate("[...document.querySelectorAll('.explanation-hub [role=tabpanel]')].map((el) => el.id)");
    const parts = [
      labels.join(",") === "Термины,Код,Фразы",
      selected === "Термины",
      phrases,
      role === "Разбор",
      panels.join(",") === "explanation-panel-terms",
    ];
    return {
      ok: parts.every(Boolean),
      value: `${labels.join(" / ")} | выбрано ${selected} | role=${role} | панель ${panels.join(",")}`,
    };
  });

  await check("разбор: мета хаба упоминает 59 фраз", async () => {
    const meta = await evaluate("document.querySelector('.explanation-hub .lecture-meta')?.textContent || ''");
    const tabs = await evaluate("document.querySelectorAll('.explanation-hub .explanation-tab').length");
    return { ok: meta.includes("59 фраз") && tabs === 3, value: `${meta.trim()} · вкладок ${tabs}` };
  });

  await check("разбор: подписи про свободный режим и локальный прогресс", async () => {
    const note = await evaluate("document.querySelector('.explanation-hub .block-note')?.textContent || ''");
    const rowsNote = await evaluate("document.querySelector('.explanation-hub .task-list__note')?.textContent || ''");
    return {
      ok: note.includes("Свободный режим") && note.includes("ошибки ничего не блокируют") && note.includes("на этом устройстве") && rowsNote.includes("ошибки не блокируют"),
      value: note.slice(0, 60),
    };
  });

  await evaluate("window.__exBefore = ['java-quiz.v1','java-quiz.srs.v1','java-quiz.daily.v1','java-quiz.quizdaily.v1','java-quiz.exams.v1','java-quiz.lectures.v1','java-quiz.practice.v1','java-quiz.updated.v1'].map((key) => [key, localStorage.getItem(key)])");

  await evaluate("document.querySelector('.explanation-hub .task-row').click()");
  await sleep(500);

  await check("разбор: сессия набора — вопрос и 4 варианта", async () => {
    const label = await evaluate("document.querySelector('.quiz-progress__label')?.textContent || ''");
    const options = await evaluate("document.querySelectorAll('.explanation-session .option').length");
    const tag = await evaluate("document.querySelector('.explanation-session .question__tag')?.textContent || ''");
    const prompt = await evaluate("document.querySelector('.explanation-session .question__text')?.textContent || ''");
    const hiddenNav = await evaluate("document.getElementById('app-nav').hidden === true");
    return {
      ok: label === "Термин 1 из 9" && options === 4 && tag === "Термин" && prompt.startsWith("Что означает:") && hiddenNav,
      value: `${label}, вариантов ${options}, dock=${hiddenNav}`,
    };
  });

  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true }))");
  await check("разбор: клавиши 1–4 не перехватываются", async () => {
    const selected = await evaluate("document.querySelectorAll('.explanation-session .option.is-selected').length");
    const checked = await evaluate("!!document.querySelector('.explanation-session .feedback')");
    return { ok: selected === 0 && !checked, value: `selected=${selected}, feedback=${checked}` };
  });

  await evaluate("document.querySelector('.explanation-session .option').click()");
  await evaluate("document.querySelector('[data-action=explanation-check]').click()");
  await sleep(300);

  await check("разбор: фидбэк и запись в отдельный ключ", async () => {
    const feedback = await evaluate("document.querySelector('.explanation-session .feedback')?.textContent || ''");
    const definition = await evaluate("document.querySelector('.explanation-session .feedback__answer p')?.textContent || ''");
    const key = await evaluate("JSON.parse(localStorage.getItem('java-quiz.explanation.v1') || '{}')");
    const terms = key.terms ? Object.keys(key.terms).length : 0;
    const lastSet = key.lastSetId;
    return {
      ok: feedback.length > 10 && definition.length > 10 && terms === 1 && lastSet === "set-1",
      value: `${feedback.trim().slice(0, 24)}…, terms=${terms}, lastSet=${lastSet}`,
    };
  });

  /* Детерминированные ответы: берём верное определение из контента, иначе
     прогресс хаба зависит от случайного порядка вариантов. */
  await evaluate("import('/js/explanation-content.js').then((m) => { window.__termsContent = m.EXPLANATION_TERMS; return true; })");
  await evaluate(`(() => {
    for (let step = 0; step < 40; step += 1) {
      if (document.querySelector('.explanation-summary')) break;
      const next = document.querySelector('[data-action=explanation-next]');
      if (next) { next.click(); continue; }
      const check = document.querySelector('[data-action=explanation-check]');
      if (check && !check.disabled) { check.click(); continue; }
      const text = document.querySelector('.explanation-session .question__text')?.textContent || '';
      const title = text.slice(text.indexOf('«') + 1, text.lastIndexOf('»'));
      const term = (window.__termsContent || []).find((item) => item.title === title);
      const options = [...document.querySelectorAll('.explanation-session .option:not([disabled])')];
      const option = term
        ? options.find((button) => button.querySelector('.option__text').textContent.trim() === term.definition)
        : options[0];
      if (option) { option.click(); continue; }
      break;
    }
  })()`);
  await sleep(400);

  await check("разбор: сводка сессии", async () => {
    const kicker = await evaluate("document.querySelector('.explanation-summary .lecture-kicker')?.textContent || ''");
    const title = await evaluate("document.querySelector('.explanation-summary .lecture-title')?.textContent || ''");
    const meta = await evaluate("document.querySelector('.explanation-summary .lecture-meta')?.textContent || ''");
    const actions = await evaluate("document.querySelectorAll('.explanation-summary__actions .btn').length");
    return {
      ok: kicker.includes("Набор пройден") && /^Верно \d+ из 9$/.test(title.trim()) && meta.includes("верно") && meta.includes("ошибок") && meta.includes("пропущено") && actions === 3,
      value: `${title.trim()}, actions=${actions}`,
    };
  });

  await evaluate("[...document.querySelectorAll('.explanation-summary__actions .btn')].find((button) => button.textContent.includes('К наборам')).click()");
  await sleep(500);

  await check("разбор: прогресс хаба после сессии", async () => {
    const value = await evaluate("document.querySelector('.explanation-hub .block-progress__value')?.textContent || ''");
    const primary = await evaluate("document.querySelector('.explanation-primary .btn')?.textContent.trim() || ''");
    const firstRow = await evaluate("document.querySelector('.explanation-hub .task-row__meta')?.textContent || ''");
    const dot = await evaluate("(() => { const el = document.querySelector('[data-action=nav-explanation] .app-nav__new'); return !!el && !el.hidden; })()");
    const mastered = Number(value.trim().split(' / ')[0]);
    return {
      ok: mastered > 0 && primary.startsWith("Продолжить:") && !firstRow.includes("не начат") && !dot,
      value: `${value.trim()}, ${primary.trim()}`,
    };
  });

  await evaluate("document.querySelector('[data-action=open-explanation-all]').click()");
  await sleep(400);
  await check("разбор: «Все термины» — 10 из 95", async () => {
    const label = await evaluate("document.querySelector('.quiz-progress__label')?.textContent || ''");
    return { ok: label === "Термин 1 из 10", value: label };
  });
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(400);
  await check("разбор: Escape из сессии ведёт в хаб", async () => {
    const hub = await evaluate("!!document.querySelector('.explanation-hub')");
    const lastSet = await evaluate("JSON.parse(localStorage.getItem('java-quiz.explanation.v1') || '{}').lastSetId");
    return { ok: hub && lastSet === "set-1", value: `hub=${hub}, lastSet=${lastSet}` };
  });

  /* ---------- Вкладка «Код» ---------- */
  await evaluate("window.__termsAfter = localStorage.getItem('java-quiz.explanation.v1')");
  await evaluate("document.querySelector('[data-action=explanation-tab][data-tab=code]').click()");
  await sleep(400);

  await check("код: вкладка — 3 сессии по 5 и 0 / 15", async () => {
    const selected = await evaluate("document.querySelector('.explanation-hub .explanation-tab[aria-selected=true]')?.textContent.trim() || ''");
    const rows = await evaluate("document.querySelectorAll('.explanation-code-panel .task-row').length");
    const sizes = await evaluate("[...document.querySelectorAll('.explanation-code-panel .task-row__meta')].map((el) => Number(el.textContent.trim().split(' ')[0]))");
    const progress = await evaluate("document.querySelector('.explanation-code-panel .block-progress__value')?.textContent || ''");
    const primary = await evaluate("document.querySelector('.explanation-code-panel .explanation-primary .btn')?.textContent.trim() || ''");
    const note = await evaluate("document.querySelector('.explanation-code-panel .block-note')?.textContent || ''");
    const termsPanel = await evaluate("!!document.querySelector('.explanation-panel-terms, #explanation-panel-terms')");
    const titles = await evaluate("[...document.querySelectorAll('.explanation-code-panel .task-row__title')].map((el) => el.textContent.trim())");
    return {
      ok: selected === "Код" && rows === 3 && sizes.every((size) => size === 5) && progress.includes("0 / 15") && primary.startsWith("Начать:") && note.includes("Свободный режим") && !termsPanel && titles.join(",") === "Q1–Q5,Q6–Q10,Q11–Q15",
      value: `${selected}, ${rows} сессии, ${progress.trim()}, ${primary.trim()}`,
    };
  });

  await evaluate("document.querySelector('.explanation-code-panel .task-row').click()");
  await sleep(500);

  await check("код: сессия Q1–Q5 показывает код и вопрос", async () => {
    const label = await evaluate("document.querySelector('.quiz-progress__label')?.textContent || ''");
    const code = await evaluate("document.querySelector('.explanation-code-session .code-block')?.textContent || ''");
    const options = await evaluate("document.querySelectorAll('.explanation-code-session .option').length");
    const tag = await evaluate("document.querySelector('.explanation-code-session .question__tag')?.textContent || ''");
    const prompt = await evaluate("document.querySelector('.explanation-code-session .question__text')?.textContent || ''");
    const hiddenNav = await evaluate("document.getElementById('app-nav').hidden === true");
    const review = await evaluate("!!document.querySelector('.explanation-code-session .explanation-code-review')");
    const points = await evaluate("[...document.querySelectorAll('.explanation-code-session .option__text')].map((el) => el.textContent)");
    return {
      ok: label === "Код 1 из 5" && code.includes("public class Q1") && options === 4 && tag === "Код" && prompt === "Что выведет этот код?" && hiddenNav && !review && points.includes("Hello"),
      value: `${label}, вариантов ${options}, dock=${hiddenNav}`,
    };
  });

  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true }))");
  await check("код: клавиши 1–4 не перехватываются", async () => {
    const selected = await evaluate("document.querySelectorAll('.explanation-code-session .option.is-selected').length");
    const checked = await evaluate("!!document.querySelector('.explanation-code-session .feedback')");
    return { ok: selected === 0 && !checked, value: `selected=${selected}, feedback=${checked}` };
  });

  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(400);
  await check("код: Escape из сессии ведёт в хаб на вкладку «Код»", async () => {
    const selected = await evaluate("document.querySelector('.explanation-hub .explanation-tab[aria-selected=true]')?.textContent.trim() || ''");
    const rows = await evaluate("document.querySelectorAll('.explanation-code-panel .task-row').length");
    return { ok: selected === "Код" && rows === 3, value: `${selected}, rows=${rows}` };
  });

  await evaluate("document.querySelector('.explanation-code-panel .task-row').click()");
  await sleep(400);
  await evaluate(`(() => {
    const options = [...document.querySelectorAll('.explanation-code-session .option')];
    const target = options.find((button) => button.querySelector('.option__text').textContent.trim() === "Hello");
    if (target) target.click();
    const check = document.querySelector('[data-action=explanation-code-check]');
    if (check && !check.disabled) check.click();
  })()`);
  await sleep(300);

  await check("код: после ответа — вывод, разбор по строкам и запись", async () => {
    const feedback = await evaluate("document.querySelector('.explanation-code-session .feedback')?.textContent || ''");
    const output = await evaluate("document.querySelector('.explanation-code-session .feedback__pre')?.textContent || ''");
    const lines = await evaluate("document.querySelectorAll('.explanation-code-session .explanation-code-lines li').length");
    const key = await evaluate("JSON.parse(localStorage.getItem('java-quiz.explanation-code.v1') || '{}')");
    const records = key.exercises ? Object.keys(key.exercises).length : 0;
    const termsSame = await evaluate("localStorage.getItem('java-quiz.explanation.v1') === window.__termsAfter");
    return {
      ok: feedback.includes("Верно") && output === "Hello" && lines >= 5 && records === 1 && key.lastSetId === "code-set-1" && termsSame,
      value: `вывод=${JSON.stringify(output)}, строк=${lines}, записей=${records}, terms=${termsSame}`,
    };
  });

  await evaluate(`(() => {
    const outputs = ${JSON.stringify(["Hello", "Local\nField", "10", "5", "14"])};
    for (let step = 1; step < 5; step += 1) {
      const advance = document.querySelector('[data-action=explanation-code-next]');
      if (advance) advance.click();
      const options = [...document.querySelectorAll('.explanation-code-session .option')];
      const target = options.find((button) => button.querySelector('.option__text').textContent.trim() === outputs[step]);
      if (target) target.click();
      const check = document.querySelector('[data-action=explanation-code-check]');
      if (check && !check.disabled) check.click();
    }
    const finish = document.querySelector('[data-action=explanation-code-next]');
    if (finish) finish.click();
  })()`);
  await sleep(400);

  await check("код: сводка сессии", async () => {
    const kicker = await evaluate("document.querySelector('.explanation-summary .lecture-kicker')?.textContent || ''");
    const title = await evaluate("document.querySelector('.explanation-summary .lecture-title')?.textContent || ''");
    const meta = await evaluate("document.querySelector('.explanation-summary .lecture-meta')?.textContent || ''");
    const actions = await evaluate("document.querySelectorAll('.explanation-summary__actions .btn').length");
    return {
      ok: kicker.includes("Сессия пройдена") && kicker.includes("Q1–Q5") && /^Верно 5 из 5$/.test(title.trim()) && meta.includes("верно") && meta.includes("ошибок") && meta.includes("пропущено") && actions === 3,
      value: `${title.trim()}, actions=${actions}`,
    };
  });

  await evaluate("[...document.querySelectorAll('.explanation-summary__actions .btn')].find((button) => button.textContent.includes('К сессиям')).click()");
  await sleep(500);

  await check("код: прогресс вкладки после сессии", async () => {
    const selected = await evaluate("document.querySelector('.explanation-hub .explanation-tab[aria-selected=true]')?.textContent.trim() || ''");
    const value = await evaluate("document.querySelector('.explanation-code-panel .block-progress__value')?.textContent || ''");
    const primary = await evaluate("document.querySelector('.explanation-code-panel .explanation-primary .btn')?.textContent.trim() || ''");
    const firstRow = await evaluate("document.querySelector('.explanation-code-panel .task-row__meta')?.textContent || ''");
    return {
      ok: selected === "Код" && value.includes("5 / 15") && primary === "Продолжить: Q6–Q10" && firstRow.includes("5 / 5") && firstRow.includes("пройден"),
      value: `${value.trim()}, ${primary.trim()}, ${firstRow.trim()}`,
    };
  });

  await evaluate("[...document.querySelectorAll('.explanation-code-panel .task-row')][1].click()");
  await sleep(400);
  await check("код: первая сессия Q6–Q10", async () => {
    const label = await evaluate("document.querySelector('.quiz-progress__label')?.textContent || ''");
    const code = await evaluate("document.querySelector('.explanation-code-session .code-block')?.textContent || ''");
    return { ok: label === "Код 1 из 5" && code.includes("public class Q6"), value: `${label}, Q6=${code.includes("public class Q6")}` };
  });

  await evaluate("document.querySelector('[data-action=explanation-code-skip]').click()");
  await sleep(200);
  await check("код: пропуск показывает вывод и разбор", async () => {
    const feedback = await evaluate("document.querySelector('.explanation-code-session .feedback')?.textContent || ''");
    const output = await evaluate("document.querySelector('.explanation-code-session .feedback__pre')?.textContent || ''");
    const lines = await evaluate("document.querySelectorAll('.explanation-code-session .explanation-code-lines li').length");
    return { ok: feedback.includes("Пропущено") && output === "2" && lines >= 5, value: `вывод=${JSON.stringify(output)}, строк=${lines}` };
  });

  await evaluate("document.querySelector('[data-action=explanation-code-next]').click()");
  await sleep(200);
  await check("код: многострочный вывод не схлопывается", async () => {
    const code = await evaluate("document.querySelector('.explanation-code-session .code-block')?.textContent || ''");
    const multiline = await evaluate("[...document.querySelectorAll('.explanation-code-session .option__text')].some((el) => el.textContent.includes('\\n'))");
    const whiteSpace = await evaluate("getComputedStyle(document.querySelector('.explanation-code-session .option__text')).whiteSpace");
    return { ok: code.includes("public class Q7") && multiline && whiteSpace === "pre-line", value: `multiline=${multiline}, white-space=${whiteSpace}` };
  });

  await evaluate("document.querySelector('[data-action=explanation-code-skip]').click()");
  await evaluate("document.querySelector('[data-action=explanation-code-next]').click()");
  await sleep(200);
  await check("код: пометка needsReview видна", async () => {
    const code = await evaluate("document.querySelector('.explanation-code-session .code-block')?.textContent || ''");
    const review = await evaluate("document.querySelector('.explanation-code-session .explanation-code-review')?.textContent || ''");
    const display = await evaluate("(() => { const el = document.querySelector('.explanation-code-session .explanation-code-review'); return !!el && getComputedStyle(el).display !== 'none'; })()");
    return {
      ok: code.includes("public class Q8") && review.includes("закомментированные строки") && review.includes("не выполняются") && display,
      value: review.slice(0, 50),
    };
  });

  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(400);
  await check("код: возврат из Q8 в хаб на вкладку «Код»", async () => {
    const selected = await evaluate("document.querySelector('.explanation-hub .explanation-tab[aria-selected=true]')?.textContent.trim() || ''");
    const progress = await evaluate("document.querySelector('.explanation-code-panel .block-progress__value')?.textContent || ''");
    return { ok: selected === "Код" && progress.includes("5 / 15"), value: `${selected}, ${progress.trim()}` };
  });

  await check("код: изоляция прогресса и облачного снимка", async () => {
    const termsSame = await evaluate("localStorage.getItem('java-quiz.explanation.v1') === window.__termsAfter");
    const codeKey = await evaluate("localStorage.getItem('java-quiz.explanation-code.v1')");
    const otherKeys = await evaluate("window.__exBefore.every(([key, value]) => localStorage.getItem(key) === value)");
    const snapshotSafe = await evaluate("import('/js/storage.js').then((m) => !JSON.stringify(m.snapshot()).includes('code-0'))");
    return {
      ok: termsSame && Boolean(codeKey) && otherKeys && snapshotSafe,
      value: `terms=${termsSame}, code=${Boolean(codeKey)}, keys=${otherKeys}, snapshot=${snapshotSafe}`,
    };
  });

  /* ---------- Вкладка «Фразы» ---------- */
  await evaluate("window.__termsAfterPhrase = localStorage.getItem('java-quiz.explanation.v1')");
  await evaluate("window.__codeAfterPhrase = localStorage.getItem('java-quiz.explanation-code.v1')");
  await evaluate("document.querySelector('[data-action=explanation-tab][data-tab=phrases]').click()");
  await sleep(400);

  await check("фразы: хаб — «Ситуации» по умолчанию, 7 сессий и 0 / 59", async () => {
    const selected = await evaluate("document.querySelector('.explanation-hub .explanation-tab[aria-selected=true]')?.textContent.trim() || ''");
    const modes = await evaluate("[...document.querySelectorAll('.explanation-phrase-panel .phrase-mode__title')].map((el) => el.textContent.trim())");
    const active = await evaluate("document.querySelector('.explanation-phrase-panel .phrase-mode[aria-pressed=true] .phrase-mode__title')?.textContent.trim() || ''");
    const rows = await evaluate("document.querySelectorAll('.explanation-phrase-panel .task-row').length");
    const sizes = await evaluate("[...document.querySelectorAll('.explanation-phrase-panel .task-row__meta')].map((el) => Number(el.textContent.trim().split(' ')[0]))");
    const progress = await evaluate("document.querySelector('.explanation-phrase-panel .block-progress__value')?.textContent || ''");
    const primary = await evaluate("document.querySelector('.explanation-phrase-panel .explanation-primary .btn')?.textContent.trim() || ''");
    const note = await evaluate("document.querySelector('.explanation-phrase-panel .block-note')?.textContent || ''");
    const titles = await evaluate("[...document.querySelectorAll('.explanation-phrase-panel .task-row__title')].map((el) => el.textContent.trim())");
    const bars = await evaluate("document.querySelectorAll('.explanation-phrase-panel .task-row__bar').length");
    const termsPanel = await evaluate("!!document.querySelector('#explanation-panel-terms')");
    return {
      ok: selected === "Фразы" && modes.join(",") === "Ситуации,Карточки,Разминка" && active === "Ситуации" && rows === 7 && sizes.join(",") === "9,9,9,8,8,8,8" && progress.includes("0 / 59") && primary === "Начать: Ситуации" && note.includes("Свободный режим") && titles.join(",") === "Сессия 1,Сессия 2,Сессия 3,Сессия 4,Сессия 5,Сессия 6,Сессия 7" && bars === 7 && !termsPanel,
      value: `${active}, ${rows} сессии, ${progress.trim()}, ${primary}`,
    };
  });

  await check("фразы: переключение режима — без записи истории и прогресса", async () => {
    const before = await evaluate("window.__phraseHistory = history.length");
    const wrote = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v2')");
    await evaluate("document.querySelector('[data-action=explanation-phrase-mode][data-mode=cards]').click()");
    await sleep(250);
    const after = await evaluate("history.length");
    const active = await evaluate("document.querySelector('.explanation-phrase-panel .phrase-mode[aria-pressed=true] .phrase-mode__title')?.textContent.trim() || ''");
    const label = await evaluate("document.querySelector('.explanation-phrase-panel .block-progress__label')?.textContent || ''");
    const primary = await evaluate("document.querySelector('.explanation-phrase-panel .explanation-primary .btn')?.textContent.trim() || ''");
    const meta = await evaluate("document.querySelector('.explanation-phrase-panel .task-row__meta')?.textContent || ''");
    const key = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v2')");
    return {
      ok: after === before && active === "Карточки" && label === "Просмотрено" && primary === "Начать: Карточки" && meta.includes("просмотрено 0 / 9") && meta.includes("знал 0") && wrote === key,
      value: `history ${before}→${after}, ${active}, ${primary}, ${meta.trim()}`,
    };
  });

  await evaluate("document.querySelector('[data-action=explanation-phrase-mode][data-mode=warmup]').click()");
  await sleep(200);
  await check("фразы: разминка в хабе — точность и отвечено", async () => {
    const active = await evaluate("document.querySelector('.explanation-phrase-panel .phrase-mode[aria-pressed=true] .phrase-mode__title')?.textContent.trim() || ''");
    const label = await evaluate("document.querySelector('.explanation-phrase-panel .block-progress__label')?.textContent || ''");
    const primary = await evaluate("document.querySelector('.explanation-phrase-panel .explanation-primary .btn')?.textContent.trim() || ''");
    const meta = await evaluate("document.querySelector('.explanation-phrase-panel .task-row__meta')?.textContent || ''");
    const solved = await evaluate("document.querySelectorAll('.explanation-phrase-panel .task-row--solved').length");
    return {
      ok: active === "Разминка" && label === "Разминка" && primary === "Начать: Разминка" && meta.includes("точность —") && meta.includes("отвечено 0 / 9") && solved === 0,
      value: `${active}, ${meta.trim()}`,
    };
  });

  /* «Ситуации» — основной режим: ситуация → 4 фразы. */
  await evaluate("document.querySelector('[data-action=explanation-phrase-mode][data-mode=situations]').click()");
  await sleep(200);
  await evaluate("document.querySelector('.explanation-phrase-panel .task-row').click()");
  await sleep(500);

  await check("ситуации: «Ситуация 1 из 9», ситуация и 4 фразы", async () => {
    const label = await evaluate("document.querySelector('.quiz-progress__label')?.textContent || ''");
    const options = await evaluate("document.querySelectorAll('.explanation-phrase-session .option').length");
    const tag = await evaluate("document.querySelector('.explanation-phrase-session .question__tag')?.textContent || ''");
    const text = await evaluate("document.querySelector('.explanation-phrase-session .question__text')?.textContent || ''");
    const prompt = await evaluate("document.querySelector('.explanation-phrase-prompt')?.textContent || ''");
    const kicker = await evaluate("document.querySelector('.phrase-session__kicker')?.textContent || ''");
    const hiddenNav = await evaluate("document.getElementById('app-nav').hidden === true");
    const back = await evaluate("document.querySelector('.topbar__back-label')?.textContent || ''");
    const buttons = await evaluate("[...document.querySelectorAll('.explanation-phrase-session [data-action]')].map((el) => el.dataset.action)");
    return {
      ok: label === "Ситуация 1 из 9" && options === 4 && tag === "Ситуация" && text === "Нужно начать объявление нового класса и назвать его." && prompt === "Какая фраза подходит к ситуации?" && kicker.includes("Сессия 1") && hiddenNav && back.includes("Фразы") && back.includes("Ситуации") && buttons.includes("explanation-phrase-skip") && buttons.includes("explanation-phrase-check"),
      value: `${label}, вариантов ${options}, back=${back.trim()}`,
    };
  });

  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true }))");
  await check("ситуации: клавиши 1–4 не перехватываются", async () => {
    const selected = await evaluate("document.querySelectorAll('.explanation-phrase-session .option.is-selected').length");
    const checked = await evaluate("!!document.querySelector('.explanation-phrase-session .feedback')");
    return { ok: selected === 0 && !checked, value: `selected=${selected}, feedback=${checked}` };
  });

  await evaluate(`(() => {
    const options = [...document.querySelectorAll('.explanation-phrase-session .option')];
    const target = options.find((button) => button.querySelector('.option__text').textContent.trim() === "Я создаю новый класс с именем …");
    if (target) target.click();
    const check = document.querySelector('[data-action=explanation-phrase-check]');
    if (check && !check.disabled) check.click();
  })()`);
  await sleep(300);

  await check("ситуации: после ответа — фраза, группа и запись в situations", async () => {
    const feedback = await evaluate("document.querySelector('.explanation-phrase-session .feedback')?.textContent || ''");
    const labels = await evaluate("[...document.querySelectorAll('.explanation-phrase-session .feedback__label')].map((el) => el.textContent.trim())");
    const values = await evaluate("[...document.querySelectorAll('.explanation-phrase-session .feedback__answer p')].map((el) => el.textContent)");
    const key = await evaluate("JSON.parse(localStorage.getItem('java-quiz.explanation-phrase.v2') || '{}')");
    const legacy = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v1')");
    const records = key.situations ? Object.keys(key.situations).length : 0;
    const termsSame = await evaluate("localStorage.getItem('java-quiz.explanation.v1') === window.__termsAfterPhrase");
    const codeSame = await evaluate("localStorage.getItem('java-quiz.explanation-code.v1') === window.__codeAfterPhrase");
    return {
      ok: labels.join(",") === "Фраза,Группа" && values[0] === "Я создаю новый класс с именем …" && values[1] === "Начало программы" && feedback.includes("Верно") && key.v === 2 && records === 1 && key.situations["phrase-001"].ok === 1 && key.lastSetId === "phrase-set-1" && (!key.cards || Object.keys(key.cards).length === 0) && (!key.warmup || Object.keys(key.warmup).length === 0) && legacy === null && termsSame && codeSame,
      value: `v=${key.v}, ситуаций=${records}, lastSet=${key.lastSetId}, legacy=${legacy}`,
    };
  });

  await evaluate("window.__phraseAfterAnswer = localStorage.getItem('java-quiz.explanation-phrase.v2')");
  await evaluate("document.querySelector('[data-action=explanation-phrase-next]').click()");
  await sleep(200);
  await evaluate("document.querySelector('[data-action=explanation-phrase-skip]').click()");
  await sleep(200);
  await check("ситуации: пропуск не пишет прогресс", async () => {
    const same = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v2') === window.__phraseAfterAnswer");
    const feedback = await evaluate("document.querySelector('.explanation-phrase-session .feedback')?.textContent || ''");
    return { ok: same && feedback.includes("Пропущено"), value: `key=${same}, ${feedback.trim().slice(0, 20)}` };
  });

  await evaluate(`(() => {
    for (let step = 0; step < 40; step += 1) {
      if (document.querySelector('.explanation-summary')) break;
      const next = document.querySelector('[data-action=explanation-phrase-next]');
      if (next) { next.click(); continue; }
      const skip = document.querySelector('[data-action=explanation-phrase-skip]');
      if (skip) { skip.click(); continue; }
      break;
    }
  })()`);
  await sleep(400);

  await check("ситуации: сводка сессии", async () => {
    const kicker = await evaluate("document.querySelector('.explanation-summary .lecture-kicker')?.textContent || ''");
    const title = await evaluate("document.querySelector('.explanation-summary .lecture-title')?.textContent || ''");
    const meta = await evaluate("document.querySelector('.explanation-summary .lecture-meta')?.textContent || ''");
    const actions = await evaluate("document.querySelectorAll('.explanation-summary__actions .btn').length");
    const buttons = await evaluate("[...document.querySelectorAll('.explanation-summary__actions .btn')].map((el) => el.textContent.trim())");
    return {
      ok: kicker.includes("Сессия пройдена") && /^Верно 1 из 9$/.test(title.trim()) && meta.includes("верно") && meta.includes("ошибок") && meta.includes("пропущено") && actions === 3 && buttons.some((text) => text.includes("Ещё раз")) && buttons.some((text) => text.includes("Следующая сессия")) && buttons.some((text) => text.includes("К сессиям")),
      value: `${title.trim()}, ${buttons.length} действия`,
    };
  });

  await evaluate("[...document.querySelectorAll('.explanation-summary__actions .btn')].find((button) => button.textContent.includes('К сессиям')).click()");
  await sleep(500);

  await check("ситуации: mastery и статус сессии в хабе", async () => {
    const active = await evaluate("document.querySelector('.explanation-phrase-panel .phrase-mode[aria-pressed=true] .phrase-mode__title')?.textContent.trim() || ''");
    const value = await evaluate("document.querySelector('.explanation-phrase-panel .block-progress__value')?.textContent || ''");
    const primary = await evaluate("document.querySelector('.explanation-phrase-panel .explanation-primary .btn')?.textContent.trim() || ''");
    const firstRow = await evaluate("document.querySelector('.explanation-phrase-panel .task-row__meta')?.textContent || ''");
    const rows = await evaluate("document.querySelectorAll('.explanation-phrase-panel .task-row').length");
    return {
      ok: active === "Ситуации" && value.includes("1 / 59") && primary === "Продолжить: Ситуации" && firstRow.includes("1 / 9") && firstRow.includes("в процессе") && rows === 7,
      value: `${value.trim()}, ${primary}, ${firstRow.trim()}`,
    };
  });

  /* «Карточки»: ситуация → эталон → Знал/Ещё раз. */
  await evaluate("document.querySelector('[data-action=explanation-phrase-mode][data-mode=cards]').click()");
  await sleep(250);
  await evaluate("window.__situationsBeforeCards = JSON.stringify(JSON.parse(localStorage.getItem('java-quiz.explanation-phrase.v2')).situations)");
  await evaluate("document.querySelector('.explanation-phrase-panel .task-row').click()");
  await sleep(500);

  await check("карточки: «Карточка 1 из 9» и ситуация без эталона", async () => {
    const label = await evaluate("document.querySelector('.quiz-progress__label')?.textContent || ''");
    const stage = await evaluate("document.querySelector('.phrase-card__stage')?.textContent || ''");
    const situation = await evaluate("document.querySelector('.phrase-card__situation')?.textContent || ''");
    const phraseShown = await evaluate("!!document.querySelector('.phrase-card__phrase')");
    const options = await evaluate("document.querySelectorAll('.explanation-phrase-session .option').length");
    const skip = await evaluate("!!document.querySelector('[data-action=explanation-phrase-skip]')");
    const reveal = await evaluate("!!document.querySelector('[data-action=explanation-phrase-reveal]')");
    return {
      ok: label === "Карточка 1 из 9" && stage === "Проговори вслух" && situation === "Нужно начать объявление нового класса и назвать его." && !phraseShown && options === 0 && !skip && reveal,
      value: `${label}, ${stage}, options=${options}`,
    };
  });

  await evaluate("document.querySelector('[data-action=explanation-phrase-reveal]').click()");
  await sleep(250);
  await check("карточки: эталон — фраза и группа, reveal не пишет", async () => {
    const phrase = await evaluate("document.querySelector('.phrase-card__phrase')?.textContent || ''");
    const group = await evaluate("document.querySelector('.phrase-card__group')?.textContent || ''");
    const known = await evaluate("!!document.querySelector('[data-action=explanation-phrase-known]')");
    const again = await evaluate("!!document.querySelector('[data-action=explanation-phrase-again]')");
    const key = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v2')");
    const situationsSame = await evaluate("JSON.stringify(JSON.parse(localStorage.getItem('java-quiz.explanation-phrase.v2')).situations) === window.__situationsBeforeCards");
    const cardsEmpty = await evaluate("(() => { const data = JSON.parse(localStorage.getItem('java-quiz.explanation-phrase.v2')); return !data.cards || Object.keys(data.cards).length === 0; })()");
    return {
      ok: phrase.includes("Я создаю новый класс с именем …") && group.includes("Начало программы") && known && again && situationsSame && cardsEmpty,
      value: `${phrase.trim().slice(0, 30)}, ${group.trim()}`,
    };
  });

  await evaluate("document.querySelector('[data-action=explanation-phrase-known]').click()");
  await sleep(250);
  await check("карточки: «Знал» пишет cards и не трогает situations", async () => {
    const key = await evaluate("JSON.parse(localStorage.getItem('java-quiz.explanation-phrase.v2'))");
    const known = key.cards && key.cards["phrase-001"] ? key.cards["phrase-001"].known : 0;
    const situationsSame = await evaluate("JSON.stringify(JSON.parse(localStorage.getItem('java-quiz.explanation-phrase.v2')).situations) === window.__situationsBeforeCards");
    const next = await evaluate("!!document.querySelector('[data-action=explanation-phrase-next]')");
    const warmupEmpty = await evaluate("(() => { const data = JSON.parse(localStorage.getItem('java-quiz.explanation-phrase.v2')); return !data.warmup || Object.keys(data.warmup).length === 0; })()");
    return {
      ok: known === 1 && situationsSame && next && warmupEmpty,
      value: `known=${known}, situations=${situationsSame}`,
    };
  });

  await evaluate(`(() => {
    for (let step = 0; step < 80; step += 1) {
      if (document.querySelector('.explanation-summary')) break;
      const next = document.querySelector('[data-action=explanation-phrase-next]');
      if (next) { next.click(); continue; }
      const reveal = document.querySelector('[data-action=explanation-phrase-reveal]');
      if (reveal) { reveal.click(); continue; }
      const known = document.querySelector('[data-action=explanation-phrase-known]');
      if (known) { known.click(); continue; }
      break;
    }
  })()`);
  await sleep(400);

  await check("карточки: сводка «Знал X из 9»", async () => {
    const kicker = await evaluate("document.querySelector('.explanation-summary .lecture-kicker')?.textContent || ''");
    const title = await evaluate("document.querySelector('.explanation-summary .lecture-title')?.textContent || ''");
    const meta = await evaluate("document.querySelector('.explanation-summary .lecture-meta')?.textContent || ''");
    const actions = await evaluate("document.querySelectorAll('.explanation-summary__actions .btn').length");
    return {
      ok: kicker.includes("Карточки") && /^Знал \d+ из 9$/.test(title.trim()) && meta.includes("знал") && meta.includes("ещё раз") && actions === 3,
      value: `${title.trim()}, ${meta.trim()}`,
    };
  });

  await evaluate("[...document.querySelectorAll('.explanation-summary__actions .btn')].find((button) => button.textContent.includes('К сессиям')).click()");
  await sleep(500);
  await check("карточки: прогресс самооценки в хабе", async () => {
    const active = await evaluate("document.querySelector('.explanation-phrase-panel .phrase-mode[aria-pressed=true] .phrase-mode__title')?.textContent.trim() || ''");
    const label = await evaluate("document.querySelector('.explanation-phrase-panel .block-progress__label')?.textContent || ''");
    const value = await evaluate("document.querySelector('.explanation-phrase-panel .block-progress__value')?.textContent || ''");
    const meta = await evaluate("document.querySelector('.explanation-phrase-panel .task-row__meta')?.textContent || ''");
    return {
      ok: active === "Карточки" && label === "Просмотрено" && value.includes("9 / 59") && meta.includes("просмотрено 9 / 9") && meta.includes("знал"),
      value: `${label}: ${value.trim()}, ${meta.trim()}`,
    };
  });

  /* «Разминка»: прежний формат фраза → группа, только точность. */
  await evaluate("document.querySelector('[data-action=explanation-phrase-mode][data-mode=warmup]').click()");
  await sleep(250);
  await evaluate("window.__situationsBeforeWarmup = JSON.stringify(JSON.parse(localStorage.getItem('java-quiz.explanation-phrase.v2')).situations)");
  await evaluate("document.querySelector('.explanation-phrase-panel .task-row').click()");
  await sleep(500);
  await check("разминка: «Фраза 1 из 9», текст фразы и 4 группы", async () => {
    const label = await evaluate("document.querySelector('.quiz-progress__label')?.textContent || ''");
    const options = await evaluate("document.querySelectorAll('.explanation-phrase-session .option').length");
    const tag = await evaluate("document.querySelector('.explanation-phrase-session .question__tag')?.textContent || ''");
    const text = await evaluate("document.querySelector('.explanation-phrase-session .question__text')?.textContent || ''");
    const prompt = await evaluate("document.querySelector('.explanation-phrase-prompt')?.textContent || ''");
    const back = await evaluate("document.querySelector('.topbar__back-label')?.textContent || ''");
    return {
      ok: label === "Фраза 1 из 9" && options === 4 && tag === "Фраза" && text === "Я создаю новый класс с именем …" && prompt === "К какой группе относится фраза?" && back.includes("Разминка"),
      value: `${label}, вариантов ${options}, back=${back.trim()}`,
    };
  });

  await evaluate(`(() => {
    const options = [...document.querySelectorAll('.explanation-phrase-session .option')];
    const target = options.find((button) => button.querySelector('.option__text').textContent.trim() === "Начало программы");
    if (target) target.click();
    const check = document.querySelector('[data-action=explanation-phrase-check]');
    if (check && !check.disabled) check.click();
  })()`);
  await sleep(300);
  await check("разминка: ответ пишет warmup и не трогает situations", async () => {
    const key = await evaluate("JSON.parse(localStorage.getItem('java-quiz.explanation-phrase.v2'))");
    const warmup = key.warmup && key.warmup["phrase-001"] ? key.warmup["phrase-001"].ok : 0;
    const situationsSame = await evaluate("JSON.stringify(JSON.parse(localStorage.getItem('java-quiz.explanation-phrase.v2')).situations) === window.__situationsBeforeWarmup");
    const feedback = await evaluate("document.querySelector('.explanation-phrase-session .feedback')?.textContent || ''");
    return { ok: warmup === 1 && situationsSame && feedback.includes("Верно"), value: `warmup.ok=${warmup}, situations=${situationsSame}` };
  });

  await evaluate(`(() => {
    for (let step = 0; step < 40; step += 1) {
      if (document.querySelector('.explanation-summary')) break;
      const next = document.querySelector('[data-action=explanation-phrase-next]');
      if (next) { next.click(); continue; }
      const skip = document.querySelector('[data-action=explanation-phrase-skip]');
      if (skip) { skip.click(); continue; }
      break;
    }
  })()`);
  await sleep(400);
  await check("разминка: сводка — только точность", async () => {
    const kicker = await evaluate("document.querySelector('.explanation-summary .lecture-kicker')?.textContent || ''");
    const title = await evaluate("document.querySelector('.explanation-summary .lecture-title')?.textContent || ''");
    const meta = await evaluate("document.querySelector('.explanation-summary .lecture-meta')?.textContent || ''");
    const note = await evaluate("document.querySelector('.explanation-summary .block-note')?.textContent || ''");
    return {
      ok: kicker.includes("Разминка") && /^Точность 100%$/.test(title.trim()) && meta.includes("верно") && meta.includes("ошибок") && meta.includes("пропущено") && note.includes("не влияет на освоение"),
      value: `${title.trim()}, ${meta.trim()}`,
    };
  });

  await evaluate("[...document.querySelectorAll('.explanation-summary__actions .btn')].find((button) => button.textContent.includes('К сессиям')).click()");
  await sleep(500);
  await check("разминка: в хабе точность, без mastery-статуса", async () => {
    const active = await evaluate("document.querySelector('.explanation-phrase-panel .phrase-mode[aria-pressed=true] .phrase-mode__title')?.textContent.trim() || ''");
    const meta = await evaluate("document.querySelector('.explanation-phrase-panel .task-row__meta')?.textContent || ''");
    const solved = await evaluate("document.querySelectorAll('.explanation-phrase-panel .task-row--solved').length");
    const note = await evaluate("document.querySelector('.explanation-phrase-panel .block-note')?.textContent || ''");
    return {
      ok: active === "Разминка" && meta.includes("точность 100%") && meta.includes("отвечено 1 / 9") && !meta.includes("освоено") && solved === 0 && note.includes("не влияет на освоение"),
      value: `${meta.trim()}, solved=${solved}`,
    };
  });

  await evaluate("document.querySelector('.explanation-phrase-panel .task-row').click()");
  await sleep(400);
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(400);
  await check("фразы: Escape из сессии ведёт в хаб с тем же режимом", async () => {
    const selected = await evaluate("document.querySelector('.explanation-hub .explanation-tab[aria-selected=true]')?.textContent.trim() || ''");
    const active = await evaluate("document.querySelector('.explanation-phrase-panel .phrase-mode[aria-pressed=true] .phrase-mode__title')?.textContent.trim() || ''");
    const rows = await evaluate("document.querySelectorAll('.explanation-phrase-panel .task-row').length");
    return { ok: selected === "Фразы" && active === "Разминка" && rows === 7, value: `${selected}, ${active}, rows=${rows}` };
  });

  await check("фразы: изоляция — только свой ключ v2, снимок и схема", async () => {
    const termsSame = await evaluate("localStorage.getItem('java-quiz.explanation.v1') === window.__termsAfterPhrase");
    const codeSame = await evaluate("localStorage.getItem('java-quiz.explanation-code.v1') === window.__codeAfterPhrase");
    const phraseKey = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v2')");
    const legacyKey = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v1')");
    const otherKeys = await evaluate("window.__exBefore.every(([key, value]) => localStorage.getItem(key) === value)");
    const storage = await evaluate("import('/js/storage.js').then((m) => ({ version: m.SCHEMA_VERSION, keys: Object.keys(m.snapshot()), text: JSON.stringify(m.snapshot()) }))");
    return {
      ok: termsSame && codeSame && Boolean(phraseKey) && legacyKey === null && otherKeys && storage.version === 3 && storage.keys.length === 9 && !storage.text.includes("phrase-0") && !storage.text.includes("Я создаю новый класс"),
      value: `terms=${termsSame}, code=${codeSame}, keys=${otherKeys}, version=${storage.version}`,
    };
  });

  await evaluate("document.querySelector('[data-action=explanation-tab][data-tab=code]').click()");
  await sleep(300);

  await check("разбор: другие ключи и облачный снимок не изменились", async () => {
    const same = await evaluate("window.__exBefore.every(([key, value]) => localStorage.getItem(key) === value)");
    const snapshotSafe = await evaluate("import('/js/storage.js').then((m) => !JSON.stringify(m.snapshot()).includes('term-'))");
    return { ok: same && snapshotSafe, value: `keys=${same}, snapshot=${snapshotSafe}` };
  });

  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(400);
  await check("разбор 390: хаб без горизонтального скролла", async () => {
    const noScroll = await evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth === false");
    const tabs = await evaluate("document.querySelectorAll('.app-nav__item').length");
    const fits = await evaluate("[...document.querySelectorAll('.app-nav__item')].every((item) => item.getBoundingClientRect().right <= document.getElementById('app-nav').getBoundingClientRect().right + 1)");
    const codeTab = await evaluate("document.querySelector('.explanation-hub .explanation-tab[aria-selected=true]')?.textContent.trim() || ''");

    await evaluate("document.querySelector('[data-action=explanation-tab][data-tab=phrases]').click()");
    await sleep(200);
    const phraseScroll = await evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth === false");
    const phraseRows = await evaluate("document.querySelectorAll('.explanation-phrase-panel .task-row').length");
    await evaluate("document.querySelector('[data-action=explanation-tab][data-tab=code]').click()");
    await sleep(200);

    return { ok: noScroll && tabs === 4 && fits && codeTab === "Код" && phraseScroll && phraseRows === 7, value: `scroll=${!noScroll}, tabs=${tabs}, fits=${fits}, фразы=${phraseRows}` };
  });

  /* Возвращаем состояние «новый пользователь при открытом гейте»: чистим
     только прогресс терминов, экзамены остаются — вкладка и точка на месте. */
  await evaluate("localStorage.removeItem('java-quiz.explanation.v1')");
  await evaluate("document.querySelector('[data-action=nav-home]').click()");
  await sleep(400);
  await send("Emulation.setDeviceMetricsOverride", { width: 320, height: 700, deviceScaleFactor: 2, mobile: true });
  await sleep(400);
  await check("разбор 320: 4 вкладки, точка «новое» и карточка", async () => {
    const noScroll = await evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth === false");
    const tabs = await evaluate("document.querySelectorAll('.app-nav__item').length");
    const fits = await evaluate("[...document.querySelectorAll('.app-nav__item')].every((item) => item.getBoundingClientRect().right <= document.getElementById('app-nav').getBoundingClientRect().right + 1)");
    const dot = await evaluate("(() => { const el = document.querySelector('[data-action=nav-explanation] .app-nav__new'); return !!el && !el.hidden && getComputedStyle(el).display !== 'none'; })()");
    const card = await evaluate("document.querySelector('.lecture-card--explanation')?.dataset.state");
    return { ok: noScroll && tabs === 4 && fits && dot && card === "new", value: `scroll=${!noScroll}, tabs=${tabs}, fits=${fits}, dot=${dot}, card=${card}` };
  });

  await evaluate("document.querySelector('[data-action=nav-explanation]').click()");
  await sleep(400);
  await check("разбор 320: хаб без горизонтального скролла", async () => {
    const noScroll = await evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth === false");
    const rows = await evaluate("document.querySelectorAll('.explanation-hub .task-row').length");
    return { ok: noScroll && rows === 10, value: `scroll=${!noScroll}, rows=${rows}` };
  });

  await evaluate("document.querySelector('.explanation-hub .task-row').click()");
  await sleep(400);
  await check("разбор 320: сессия без горизонтального скролла", async () => {
    const noScroll = await evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth === false");
    const hidden = await evaluate("document.getElementById('app-nav').hidden === true");
    const back = await evaluate("document.querySelector('.topbar__back-label')?.textContent || ''");
    return { ok: noScroll && hidden && back.includes("Термины"), value: `scroll=${!noScroll}, dock=${hidden}, back=${back.trim()}` };
  });

  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(400);
  await evaluate("document.querySelector('[data-action=explanation-tab][data-tab=code]').click()");
  await sleep(300);
  await evaluate("document.querySelector('.explanation-code-panel .task-row').click()");
  await sleep(400);
  await check("код 320: сессия без горизонтального скролла", async () => {
    const noScroll = await evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth === false");
    const hidden = await evaluate("document.getElementById('app-nav').hidden === true");
    const back = await evaluate("document.querySelector('.topbar__back-label')?.textContent || ''");
    const fits = await evaluate("(() => { const el = document.querySelector('.explanation-code-session .code-block'); return !!el && el.getBoundingClientRect().right <= window.innerWidth + 1; })()");
    return { ok: noScroll && hidden && back.includes("Код") && fits, value: `scroll=${!noScroll}, dock=${hidden}, back=${back.trim()}, fits=${fits}` };
  });

  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(400);
  await evaluate("document.querySelector('[data-action=explanation-tab][data-tab=phrases]').click()");
  await sleep(300);
  await check("фразы 320: хаб, режимы и ситуации без горизонтального скролла", async () => {
    const noScroll = () => evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth === false");
    const hubScroll = await noScroll();
    const rows = await evaluate("document.querySelectorAll('.explanation-phrase-panel .task-row').length");
    const modeFit = await evaluate("[...document.querySelectorAll('.explanation-phrase-panel .phrase-mode')].every((el) => el.getBoundingClientRect().right <= window.innerWidth + 1)");
    const modeTargets = await evaluate("[...document.querySelectorAll('.explanation-phrase-panel .phrase-mode')].every((el) => el.getBoundingClientRect().height >= 44)");
    await evaluate("document.querySelector('[data-action=explanation-phrase-mode][data-mode=situations]').click()");
    await sleep(200);
    await evaluate("document.querySelector('.explanation-phrase-panel .task-row').click()");
    await sleep(400);
    const sessionScroll = await noScroll();
    const hidden = await evaluate("document.getElementById('app-nav').hidden === true");
    const back = await evaluate("document.querySelector('.topbar__back-label')?.textContent || ''");
    const options = await evaluate("document.querySelectorAll('.explanation-phrase-session .option').length");
    const textFits = await evaluate("(() => { const el = document.querySelector('.explanation-phrase-session .question__text'); return !!el && el.getBoundingClientRect().right <= window.innerWidth + 1; })()");
    const optionsFit = await evaluate("[...document.querySelectorAll('.explanation-phrase-session .option')].every((el) => el.getBoundingClientRect().right <= window.innerWidth + 1)");
    await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
    await sleep(300);
    return { ok: hubScroll && rows === 7 && modeFit && modeTargets && sessionScroll && hidden && back.includes("Фразы") && back.includes("Ситуации") && options === 4 && textFits && optionsFit, value: `hub=${!hubScroll}, modes=${modeFit}/${modeTargets}, session=${!sessionScroll}, rows=${rows}` };
  });

  await check("фразы 320: карточки без горизонтального скролла", async () => {
    const noScroll = () => evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth === false");
    await evaluate("document.querySelector('[data-action=explanation-phrase-mode][data-mode=cards]').click()");
    await sleep(200);
    await evaluate("document.querySelector('.explanation-phrase-panel .task-row').click()");
    await sleep(400);
    const sessionScroll = await noScroll();
    const hidden = await evaluate("document.getElementById('app-nav').hidden === true");
    const back = await evaluate("document.querySelector('.topbar__back-label')?.textContent || ''");
    const situationFits = await evaluate("(() => { const el = document.querySelector('.phrase-card__situation'); return !!el && el.getBoundingClientRect().right <= window.innerWidth + 1; })()");
    await evaluate("document.querySelector('[data-action=explanation-phrase-reveal]').click()");
    await sleep(200);
    const phraseFits = await evaluate("(() => { const el = document.querySelector('.phrase-card__phrase'); return !!el && el.getBoundingClientRect().right <= window.innerWidth + 1; })()");
    await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
    await sleep(300);
    return { ok: sessionScroll && hidden && back.includes("Карточки") && situationFits && phraseFits, value: `session=${!sessionScroll}, back=${back.trim()}, fits=${situationFits}/${phraseFits}` };
  });

  await evaluate("location.reload()");
  await sleep(1500);
  await check("разбор: перезагрузка открывает главную", () => evaluate("!!document.querySelector('.home-head')"));

  await evaluate("import('/js/storage.js').then((m) => { localStorage.setItem('java-quiz.explanation-phrase.v1', JSON.stringify({ v: 1, phrases: { 'phrase-001': { ok: 2 } } })); m.clearAll(); location.reload(); })");
  await sleep(1500);
  await check("разбор: сброс убирает вкладку, карточку и все три ключа", async () => {
    const tabs = await evaluate("document.querySelectorAll('.app-nav__item').length");
    const nav = await evaluate("!!document.querySelector('[data-action=nav-explanation]')");
    const card = await evaluate("!!document.querySelector('[data-action=open-explanation]')");
    const key = await evaluate("localStorage.getItem('java-quiz.explanation.v1')");
    const codeKey = await evaluate("localStorage.getItem('java-quiz.explanation-code.v1')");
    const phraseKey = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v2')");
    const legacyKey = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v1')");
    return { ok: tabs === 3 && !nav && !card && key === null && codeKey === null && phraseKey === null && legacyKey === null, value: `tabs=${tabs}, nav=${nav}, card=${card}, key=${key}, code=${codeKey}, phrase=${phraseKey}, legacy=${legacyKey}` };
  });

  await check("service worker зарегистрирован", () =>
    evaluate("navigator.serviceWorker.getRegistration().then(r => !!r)")
  );
  await check("страница под контролем service worker", () =>
    evaluate("navigator.serviceWorker.ready.then(() => !!navigator.serviceWorker.controller)")
  );
  await check("офлайн-кэш: модули экранов и спрайт", async () => {
    const found = await evaluate(`(async () => {
      const paths = ["js/screens/home.js", "js/screens/practice.js", "js/screens/block.js", "js/screens/explanation.js", "js/screens/explanation-code.js", "js/screens/explanation-phrase.js", "js/practice-blocks.js", "js/practice-state.js", "js/explanation-content.js", "js/explanation-state.js", "js/explanation-flow.js", "js/explanation-code-content.js", "js/explanation-code-state.js", "js/explanation-code-flow.js", "js/explanation-phrase-content.js", "js/explanation-phrase-state.js", "js/explanation-phrase-flow.js", "js/events.js", "icons/sprite.svg"];
      const version = new URL(document.querySelector('script[type=module]').src).search;
      const urls = paths.map((path) => new URL(path + (path.endsWith(".js") ? version : ""), location.href).href);
      return Promise.all(urls.map((url) => caches.match(url).then(Boolean)));
    })()`);
    return { ok: found.every(Boolean), value: found.join(", ") };
  });

  await send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await send("Page.reload", { ignoreCache: false });
  await sleep(1500);
  await check("офлайн: страница отрисована", () => evaluate("!!document.querySelector('.home-head')"));
  await check("офлайн: лекция открывается", async () => {
    await evaluate("document.querySelector(\".lecture-card[data-lecture='0']\").click()");
    await sleep(500);
    return evaluate("!!document.querySelector('.lecture-screen')");
  });
  await send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await sleep(300);

  /* ---------- Preview «Разбора» ---------- */
  await send("Page.navigate", { url: `${BASE}/?preview=phrases` });
  await sleep(1200);
  await check("preview phrases: «Ситуации» по умолчанию, ключей нет", async () => {
    const hub = await evaluate("!!document.querySelector('.explanation-hub')");
    const selected = await evaluate("document.querySelector('.explanation-hub .explanation-tab[aria-selected=true]')?.textContent.trim() || ''");
    const active = await evaluate("document.querySelector('.explanation-phrase-panel .phrase-mode[aria-pressed=true] .phrase-mode__title')?.textContent.trim() || ''");
    const phraseMode = await evaluate("history.state && history.state.phraseMode");
    const key = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v2')");
    const legacy = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v1')");
    const exam = await evaluate("localStorage.getItem('java-quiz.exams.v1')");
    return { ok: hub && selected === "Фразы" && active === "Ситуации" && phraseMode === "situations" && key === null && legacy === null && exam === null, value: `hub=${hub}, tab=${selected}, mode=${active}, key=${key}, exams=${exam}` };
  });

  await evaluate("document.querySelector('.explanation-phrase-panel .task-row').click()");
  await sleep(500);
  await evaluate(`(() => {
    const options = [...document.querySelectorAll('.explanation-phrase-session .option')];
    const target = options.find((button) => button.querySelector('.option__text').textContent.trim() === "Я создаю новый класс с именем …");
    if (target) target.click();
    const check = document.querySelector('[data-action=explanation-phrase-check]');
    if (check && !check.disabled) check.click();
  })()`);
  await sleep(300);
  await check("preview phrases: ситуации не пишут ключ", async () => {
    const feedback = await evaluate("document.querySelector('.explanation-phrase-session .feedback')?.textContent || ''");
    const key = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v2')");
    const legacy = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v1')");
    const label = await evaluate("document.querySelector('.quiz-progress__label')?.textContent || ''");
    return { ok: feedback.includes("Верно") && key === null && legacy === null && label === "Ситуация 1 из 9", value: `${label}, key=${key}, legacy=${legacy}` };
  });

  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(400);
  await evaluate("document.querySelector('[data-action=explanation-phrase-mode][data-mode=cards]').click()");
  await sleep(200);
  await evaluate("document.querySelector('.explanation-phrase-panel .task-row').click()");
  await sleep(400);
  await evaluate("document.querySelector('[data-action=explanation-phrase-reveal]').click()");
  await sleep(200);
  await evaluate("document.querySelector('[data-action=explanation-phrase-known]').click()");
  await sleep(250);
  await check("preview phrases: карточки не пишут ключ", async () => {
    const key = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v2')");
    const legacy = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v1')");
    const label = await evaluate("document.querySelector('.quiz-progress__label')?.textContent || ''");
    const phrase = await evaluate("document.querySelector('.phrase-card__phrase')?.textContent || ''");
    return { ok: key === null && legacy === null && label === "Карточка 1 из 9" && phrase.includes("Я создаю новый класс"), value: `${label}, key=${key}` };
  });

  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(400);
  await evaluate("document.querySelector('[data-action=explanation-phrase-mode][data-mode=warmup]').click()");
  await sleep(200);
  await evaluate("document.querySelector('.explanation-phrase-panel .task-row').click()");
  await sleep(400);
  await evaluate(`(() => {
    const options = [...document.querySelectorAll('.explanation-phrase-session .option')];
    const target = options.find((button) => button.querySelector('.option__text').textContent.trim() === "Начало программы");
    if (target) target.click();
    const check = document.querySelector('[data-action=explanation-phrase-check]');
    if (check && !check.disabled) check.click();
  })()`);
  await sleep(250);
  await check("preview phrases: разминка не пишет ключ", async () => {
    const key = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v2')");
    const legacy = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v1')");
    const label = await evaluate("document.querySelector('.quiz-progress__label')?.textContent || ''");
    const feedback = await evaluate("document.querySelector('.explanation-phrase-session .feedback')?.textContent || ''");
    return { ok: key === null && legacy === null && label === "Фраза 1 из 9" && feedback.includes("Верно"), value: `${label}, key=${key}` };
  });

  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(400);
  await check("preview phrases: возврат в хаб сохраняет режим", async () => {
    const selected = await evaluate("document.querySelector('.explanation-hub .explanation-tab[aria-selected=true]')?.textContent.trim() || ''");
    const active = await evaluate("document.querySelector('.explanation-phrase-panel .phrase-mode[aria-pressed=true] .phrase-mode__title')?.textContent.trim() || ''");
    const key = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v2')");
    return { ok: selected === "Фразы" && active === "Разминка" && key === null, value: `${selected}, ${active}, key=${key}` };
  });

  await send("Page.navigate", { url: `${BASE}/?preview=razbor` });
  await sleep(1000);
  await check("preview razbor: по-прежнему вкладка «Термины»", async () => {
    const selected = await evaluate("document.querySelector('.explanation-hub .explanation-tab[aria-selected=true]')?.textContent.trim() || ''");
    const key = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v2')");
    const legacy = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v1')");
    return { ok: selected === "Термины" && key === null && legacy === null, value: `${selected}, key=${key}, legacy=${legacy}` };
  });

  await send("Page.navigate", { url: `${BASE}/?preview=code` });
  await sleep(1000);
  await check("preview code: по-прежнему вкладка «Код»", async () => {
    const selected = await evaluate("document.querySelector('.explanation-hub .explanation-tab[aria-selected=true]')?.textContent.trim() || ''");
    const key = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v2')");
    const legacy = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v1')");
    return { ok: selected === "Код" && key === null && legacy === null, value: `${selected}, key=${key}, legacy=${legacy}` };
  });

  await send("Page.navigate", { url: `${BASE}/admin/` });
  await sleep(1200);
  await check("админка: форма входа", () =>
    evaluate("!!document.querySelector('[data-form=login]') && !!document.querySelector('input[name=password]')")
  );
  await send("Page.navigate", { url: `${BASE}/?smoke=2` });
  await sleep(600);

  await check("консоль без ошибок", () => ({ ok: consoleErrors.length === 0, value: consoleErrors.slice(0, 2).join("; ") || "чисто" }));

  process.stdout.write("\n");
  let failed = 0;
  for (const result of results) {
    if (!result.ok) failed += 1;
    console.log(`${result.ok ? "PASS" : "FAIL"}  ${result.name}  → ${String(result.value).slice(0, 70)}`);
  }
  console.log(`\n${results.length - failed} / ${results.length} проверок прошло`);

  cleanup();
  process.exit(failed > 0 ? 1 : 0);
} catch (error) {
  console.error("SMOKE ERROR:", error.message);
  cleanup();
  process.exit(1);
}

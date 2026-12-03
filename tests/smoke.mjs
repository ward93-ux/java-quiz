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

  await check("service worker зарегистрирован", () =>
    evaluate("navigator.serviceWorker.getRegistration().then(r => !!r)")
  );
  await check("страница под контролем service worker", () =>
    evaluate("navigator.serviceWorker.ready.then(() => !!navigator.serviceWorker.controller)")
  );
  await check("офлайн-кэш: модули экранов и спрайт", async () => {
    const found = await evaluate(`(async () => {
      const paths = ["js/screens/home.js", "js/screens/practice.js", "js/screens/block.js", "js/practice-blocks.js", "js/practice-state.js", "js/events.js", "icons/sprite.svg"];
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

  await sleep(300);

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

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

  await check("страница отрисована", () => evaluate("!!document.querySelector('.home-hero')"));
  await check("#47: стрип «Ур. · серия · точность» и карточка дня вместо hero", () =>
    evaluate(`(() => {
      const cells = [...document.querySelectorAll('.stat-strip__cell')];
      const values = cells.map((cell) => cell.querySelector('.stat-strip__value')?.textContent.trim() || '');
      const card = document.querySelector('.home-plan');
      const hero = document.querySelector('.home-hero');
      return {
        ok: cells.length === 3 && values[0].startsWith('Ур.') && values[1] === '—' && values[2] === '—' &&
            Boolean(card) && hero.hidden === true && !document.querySelector('[data-action=review][data-topic=review]'),
        value: values.join(' | ') + ', card=' + Boolean(card) + ', heroHidden=' + hero.hidden,
      };
    })()`)
  );
  /* #47 (AC-51…56): hero и карточка — ровно одна сущность на экране.
     Проверяем переход P4 (закрыт + остатки) → P3 (закрыт без остатков). */
  await evaluate(`(() => {
    const raw = localStorage.getItem("java-quiz.plan.v1");
    if (!raw) return "нет плана";
    const plan = JSON.parse(raw);
    plan.items.forEach((item) => { item.status = "done"; item.doneAt = Date.now(); });
    plan.celebrated = true;
    plan.notified = true;
    localStorage.setItem("java-quiz.plan.v1", JSON.stringify(plan));
    const now = Date.now();
    localStorage.setItem("java-quiz.explanation-srs.v1", JSON.stringify({
      v: 1,
      terms: { "term-001": { streak: 1, due: now - 86400000, seen: 1 } },
      code: {}, phrases: {}, updatedAt: now,
    }));
    location.reload();
  })()`);
  await sleep(1600);
  await check("#47 P4: план закрыт с остатками — карточка «Ещё …» и «Повторить», hero скрыт", () =>
    evaluate(`(() => {
      const hero = document.querySelector('.home-hero');
      const card = document.querySelector('.home-plan');
      const extra = document.querySelector('.home-repeat__meta');
      const cta = card && card.querySelector('[data-action="plan-extra"]');
      const heroShown = Boolean(hero && !hero.hidden);
      const cardShown = Boolean(card);
      return {
        ok: cardShown && !heroShown && Boolean(extra) && /^Ещё /.test(extra.textContent.trim()) &&
            Boolean(cta) && cta.textContent.trim() === 'Повторить',
        value: 'card=' + cardShown + ', hero=' + heroShown + ', extra=' + (extra ? extra.textContent.trim() : '—'),
      };
    })()`)
  );
  await evaluate(`(() => {
    localStorage.removeItem("java-quiz.explanation-srs.v1");
    localStorage.removeItem("java-quiz.srs.v1");
    location.reload();
  })()`);
  await sleep(1600);
  await check("#128 P3/H-1: план закрыт, повторять нечего — hero виден, карточки нет", () =>
    evaluate(`(() => {
      const hero = document.querySelector('.home-hero');
      const card = document.querySelector('.home-plan');
      const cta = hero && hero.querySelector('.home-hero__cta');
      const heroShown = Boolean(hero && !hero.hidden);
      return {
        ok: heroShown && Boolean(cta) && !card && !document.querySelector('[data-action="plan-result"]'),
        value: 'hero=' + heroShown + ', cta=' + Boolean(cta) + ', card=' + Boolean(card),
      };
    })()`)
  );
  /* #128, сценарий 1: прогон плана до итога — без списка и без per-item
     результата; D7 — тип только при смене, N/M всегда. */
  await evaluate("localStorage.clear(); location.reload()");
  await sleep(1600);
  await send("Emulation.setDeviceMetricsOverride", {
    width: 320,
    height: 900,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await sleep(400);
  await check("#47 320: три ячейки в одну строку, без обрезки, подписи sr-only", () =>
    evaluate(`(() => {
      const strip = document.querySelector('.stat-strip');
      const cells = [...strip.querySelectorAll('.stat-strip__cell')];
      const tops = new Set(cells.map((cell) => Math.round(cell.getBoundingClientRect().top)));
      const label = strip.querySelector('.stat-strip__label');
      const labelStyle = getComputedStyle(label);
      return {
        ok: document.documentElement.scrollWidth <= document.documentElement.clientWidth &&
            tops.size === 1 && strip.scrollWidth <= strip.clientWidth + 1 &&
            labelStyle.position === 'absolute' && labelStyle.overflow === 'hidden',
        value: 'tops=' + tops.size + ', strip=' + strip.scrollWidth + '/' + strip.clientWidth +
          ', label=' + labelStyle.position,
      };
    })()`)
  );
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1100,
    height: 1400,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await sleep(300);
  await evaluate("document.querySelector('[data-action=plan-start]').click()");
  await sleep(500);
  await check("#128/AC-01: primary плана открывает первый pending, списка нет", () =>
    evaluate(`(() => {
      const screen = document.body.dataset.screen;
      const run = document.querySelector('.plan-run');
      const list = document.querySelector('[data-action="plan-item"], .plan-screen__rows, .route-row[data-type]');
      return {
        ok: (screen === 'quiz' || screen === 'explanation-srs-session' || screen === 'explanation-code-session') &&
            Boolean(run) && !list,
        value: 'screen=' + screen + ', run=' + Boolean(run) + ', list=' + Boolean(list),
      };
    })()`)
  );
  const runPlan = await evaluate(`(async () => {
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const kickers = [];
    const labels = [];
    const checks = [];
    const advanceBefore = [];
    for (let index = 0; index < 5; index += 1) {
      await sleep(220);
      const run = document.querySelector('.plan-run');
      kickers.push(run ? run.querySelector('.plan-run__kicker').textContent.trim() : '');
      checks.push(!document.querySelector('.result-screen') && !document.querySelector('.explanation-summary'));
      advanceBefore.push(!document.querySelector('[data-action="plan-advance"]'));
      const select = document.querySelector('[data-action="select"], [data-action="explanation-srs-select"], [data-action="explanation-code-select"]');
      if (!select) return { error: 'нет варианта на ' + index, screen: document.body.dataset.screen, kickers };
      select.click();
      await sleep(80);
      const check = document.querySelector('[data-action="check"], [data-action="explanation-srs-check"], [data-action="explanation-code-check"]');
      if (!check) return { error: 'нет проверки на ' + index, screen: document.body.dataset.screen, kickers };
      check.click();
      await sleep(140);
      checks.push(!document.querySelector('.result-screen') && !document.querySelector('.explanation-summary'));
      const step = document.querySelector('[data-action="plan-advance"], [data-action="explanation-srs-next"], [data-action="explanation-code-next"]');
      if (!step) return { error: 'нет шага на ' + index, screen: document.body.dataset.screen, kickers };
      labels.push(step.textContent.trim());
      step.click();
    }
    await sleep(350);
    const final = document.querySelector('[data-plan-final]');
    return {
      kickers,
      labels,
      checks,
      advanceBefore,
      final: Boolean(final),
      finalText: final ? final.textContent.replace(/\s+/g, ' ').trim() : '',
      result: Boolean(document.querySelector('.result-screen')),
      summary: Boolean(document.querySelector('.explanation-summary')),
    };
  })()`);
  await check("#128/AC-04/AC-05/AC-06/AC-07/AC-08/AC-10: пункты идут подряд, итог один", () => ({
    ok: !runPlan.error && runPlan.final && !runPlan.result && !runPlan.summary &&
        runPlan.checks.length === 10 && runPlan.checks.every(Boolean) &&
        runPlan.advanceBefore.every(Boolean) &&
        runPlan.labels.length === 5 && runPlan.labels[4] === 'Завершить' &&
        runPlan.labels.slice(0, 4).every((label) => label === 'Дальше') &&
        /5 \/ 5/.test(runPlan.finalText),
    value: JSON.stringify(runPlan).slice(0, 420),
  }));
  await check("#128/D7/AC-26: тип показан на входе и при смене, повтор не подписан; N/M всегда", () => {
    const kickers = runPlan.kickers || [];
    const typed = kickers.filter((kicker) => kicker.includes('·'));
    const plain = kickers.filter((kicker) => kicker === 'План дня');
    return {
      ok: !runPlan.error && kickers.length === 5 && kickers[0].includes('·') && typed.length >= 1 && plain.length >= 1,
      value: kickers.join(' | '),
    };
  });
  await evaluate("document.querySelector('[data-action=nav-home]').click()");
  await sleep(450);
  await check("#128/H-1: после финала без остатков — hero, а не пустая карточка", () =>
    evaluate(`(() => {
      const hero = document.querySelector('.home-hero');
      const card = document.querySelector('.home-plan');
      const cta = hero && hero.querySelector('.home-hero__cta');
      return {
        ok: Boolean(hero) && !hero.hidden && Boolean(cta) && !card &&
            !document.body.textContent.includes('Результат дня'),
        value: 'hero=' + Boolean(hero && !hero.hidden) + ', cta=' + Boolean(cta) + ', card=' + Boolean(card),
      };
    })()`)
  );

  /* #128, сценарий 2: холодный старт — home с «Продолжить», без авто-старта. */
  await evaluate(`(() => {
    const raw = localStorage.getItem('java-quiz.plan.v1');
    const plan = JSON.parse(raw);
    plan.items.forEach((item, index) => {
      item.status = index < 2 ? 'done' : 'pending';
      item.outcome = index < 2 ? 'ok' : null;
      item.doneAt = index < 2 ? 1 : null;
    });
    plan.seriesCounted = false;
    localStorage.setItem('java-quiz.plan.v1', JSON.stringify(plan));
    localStorage.setItem('java-quiz.series.v1', JSON.stringify({ v: 1, countedDays: 0, days: {}, updatedAt: 1 }));
    location.reload();
  })()`);
  await sleep(1600);
  await check("#128/D1/AC-14: reload в середине — home с «Продолжить», не авто-старт", () =>
    evaluate(`(() => {
      const screen = document.body.dataset.screen;
      const card = document.querySelector('.home-plan');
      const cta = card && card.querySelector('[data-action="plan-start"]');
      return {
        ok: screen === 'home' && !document.querySelector('.plan-run') && Boolean(cta) &&
            cta.textContent.trim() === 'Продолжить' && card.textContent.includes('2 из 5'),
        value: 'screen=' + screen + ', cta=' + (cta ? cta.textContent.trim() : '—'),
      };
    })()`)
  );
  await evaluate("document.querySelector('[data-action=plan-start]').click()");
  await sleep(500);
  await check("#128/AC-15: «Продолжить» открывает первый pending, N/M = 3 / 5", () =>
    evaluate(`(() => {
      const count = document.querySelector('.plan-run__count')?.textContent.trim() || '';
      const kicker = document.querySelector('.plan-run__kicker')?.textContent.trim() || '';
      return { ok: count === '3 / 5' && kicker.includes('·'), value: count + ' · ' + kicker };
    })()`)
  );
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))");
  await sleep(300);
  await evaluate(`(() => {
    const buttons = [...document.querySelectorAll('.modal .btn, .modal button')];
    const exit = buttons.find((button) => button.textContent.trim() === 'Выйти');
    if (exit) exit.click();
  })()`);
  await sleep(450);

  /* #128, сценарий 3: неверные ответы — разбор в пункте, final с ошибками. */
  await evaluate(`(() => {
    const mskDay = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const item = (ref) => ({ id: 'question:' + ref, type: 'question', ref, title: 'Что выведет код?', status: 'pending', doneAt: null, outcome: null });
    localStorage.setItem('java-quiz.plan.v1', JSON.stringify({
      v: 1, day: mskDay, generatedAt: 1, total: 2,
      items: [item('codesnips:0'), item('codesnips:1')],
      seriesCounted: false, celebrated: false, updatedAt: 1,
    }));
    localStorage.setItem('java-quiz.series.v1', JSON.stringify({ v: 1, countedDays: 0, days: {}, updatedAt: 1 }));
    location.reload();
  })()`);
  await sleep(1600);
  await evaluate("document.querySelector('[data-action=plan-start]').click()");
  await sleep(500);
  const wrongRun = await evaluate(`(async () => {
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const data = await import('/js/data.js');
    const topic = data.TOPICS.find((entry) => entry.id === 'codesnips');
    const feedback = [];
    for (let index = 0; index < 2; index += 1) {
      await sleep(220);
      const question = topic.questions[index];
      const correct = question.options[question.correct];
      const options = [...document.querySelectorAll('[data-action="select"]')];
      const wrong = options.find((option) => option.querySelector('.option__text').textContent.trim() !== correct);
      if (!wrong) return { error: 'нет неверного варианта на ' + index };
      wrong.click();
      await sleep(80);
      document.querySelector('[data-action="check"]').click();
      await sleep(150);
      feedback.push(Boolean(document.querySelector('.feedback.is-bad')));
      document.querySelector('[data-action="plan-advance"]').click();
    }
    await sleep(350);
    const final = document.querySelector('[data-plan-final]');
    return {
      feedback,
      final: Boolean(final),
      text: final ? final.textContent.replace(/\\s+/g, ' ').trim() : '',
      tone: document.querySelector('.plan-end__pct')?.className || '',
      rows: document.querySelectorAll('.plan-end__errors li').length,
      result: Boolean(document.querySelector('.result-screen')),
      summary: Boolean(document.querySelector('.explanation-summary')),
      repeat: final ? final.textContent.includes('Повторить ошибки') : false,
    };
  })()`);
  await check("#128/AC-09/AC-18: неверный ответ — разбор, final с ошибками, без повтора", () => ({
    ok: !wrongRun.error && wrongRun.feedback.join(',') === 'true,true' && wrongRun.final &&
        !wrongRun.result && !wrongRun.summary && !wrongRun.repeat &&
        /0 из 2 верно/.test(wrongRun.text) && wrongRun.rows === 2 &&
        wrongRun.tone.includes('is-neutral'),
    value: JSON.stringify(wrongRun).slice(0, 380),
  }));
  await send("Emulation.setDeviceMetricsOverride", {
    width: 320,
    height: 720,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await sleep(350);
  await check("#128/AC-24: final 320 без переполнения, кнопки ≥ 44", () =>
    evaluate(`(() => {
      const final = document.querySelector('[data-plan-final]');
      const buttons = [...final.querySelectorAll('.plan-end__actions .btn')];
      const heights = buttons.map((button) => Math.round(button.getBoundingClientRect().height));
      return {
        ok: document.documentElement.scrollWidth <= document.documentElement.clientWidth &&
            final.scrollWidth <= final.clientWidth + 1 &&
            heights.length === 2 && heights.every((height) => height >= 44),
        value: 'w=' + document.documentElement.scrollWidth + '/' + document.documentElement.clientWidth +
          ', buttons=' + heights.join(','),
      };
    })()`)
  );
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1100,
    height: 1400,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await sleep(300);
  await evaluate("document.querySelector('[data-action=nav-home]').click()");
  await sleep(350);

  /* #128, сценарий 4: reload в середине и выход через шит. */
  await evaluate(`(() => {
    const mskDay = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const item = (ref) => ({ id: 'question:' + ref, type: 'question', ref, title: 'Что выведет код?', status: 'pending', doneAt: null, outcome: null });
    localStorage.setItem('java-quiz.plan.v1', JSON.stringify({
      v: 1, day: mskDay, generatedAt: 1, total: 3,
      items: [item('codesnips:0'), item('codesnips:1'), item('codesnips:2')],
      seriesCounted: false, celebrated: false, updatedAt: 1,
    }));
    localStorage.setItem('java-quiz.series.v1', JSON.stringify({ v: 1, countedDays: 0, days: {}, updatedAt: 1 }));
    location.reload();
  })()`);
  await sleep(1600);
  await evaluate("document.querySelector('[data-action=plan-start]').click()");
  await sleep(500);
  await evaluate("location.reload()");
  await sleep(1600);
  await check("#128/AC-14: закрытие до проверки — home, тот же пункт pending", () =>
    evaluate(`(() => {
      const card = document.querySelector('.home-plan');
      const cta = card && card.querySelector('[data-action="plan-start"]');
      const plan = JSON.parse(localStorage.getItem('java-quiz.plan.v1'));
      const pending = plan.items.filter((item) => item.status === 'pending').length;
      return {
        ok: document.body.dataset.screen === 'home' && Boolean(cta) && pending === 3 &&
            !document.querySelector('.plan-run'),
        value: (cta ? cta.textContent.trim() : '—') + ', pending=' + pending,
      };
    })()`)
  );
  await evaluate("document.querySelector('[data-action=plan-start]').click()");
  await sleep(500);
  await check("#128/AC-14: до проверки открывается тот же первый пункт (1 / 3)", () =>
    evaluate(`(() => {
      const count = document.querySelector('.plan-run__count')?.textContent.trim() || '';
      return { ok: count === '1 / 3', value: count };
    })()`)
  );
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))");
  await sleep(350);
  await check("#128/AC-12: Escape/Back на пункте — шит «Выйти из плана?»", () =>
    evaluate(`(() => {
      const title = document.querySelector('.modal__title')?.textContent.trim() || '';
      return { ok: title === 'Выйти из плана?', value: title };
    })()`)
  );
  await evaluate(`(() => {
    const buttons = [...document.querySelectorAll('.modal .btn, .modal button')];
    const keep = buttons.find((button) => button.textContent.trim() === 'Продолжить');
    if (keep) keep.click();
  })()`);
  await sleep(300);
  await check("#128/AC-12: «Продолжить» возвращает в тот же пункт", () =>
    evaluate(`(() => ({
      ok: !document.querySelector('.modal__title') &&
          document.querySelector('.plan-run__count')?.textContent.trim() === '1 / 3',
      value: document.querySelector('.plan-run__count')?.textContent.trim() || '—',
    }))()`)
  );
  await evaluate(`(async () => {
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    document.querySelector('[data-action="select"]').click();
    await sleep(80);
    document.querySelector('[data-action="check"]').click();
    await sleep(150);
    document.querySelector('[data-action="plan-advance"]').click();
  })()`);
  await sleep(500);
  await evaluate("location.reload()");
  await sleep(1600);
  await evaluate("document.querySelector('[data-action=plan-start]').click()");
  await sleep(500);
  await check("#128/AC-13: после проверки reload — следующий pending (2 / 3)", () =>
    evaluate(`(() => {
      const count = document.querySelector('.plan-run__count')?.textContent.trim() || '';
      return {
        ok: count === '2 / 3' && !document.querySelector('.result-screen') &&
            !document.querySelector('.explanation-summary'),
        value: count,
      };
    })()`)
  );
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))");
  await sleep(350);
  await evaluate(`(() => {
    const buttons = [...document.querySelectorAll('.modal .btn, .modal button')];
    const exit = buttons.find((button) => button.textContent.trim() === 'Выйти');
    if (exit) exit.click();
  })()`);
  await sleep(500);
  await check("#128/AC-12: «Выйти» → home, pending не закрыт", () =>
    evaluate(`(() => {
      const plan = JSON.parse(localStorage.getItem('java-quiz.plan.v1'));
      const pending = plan.items.filter((item) => item.status === 'pending').length;
      return {
        ok: document.body.dataset.screen === 'home' && pending === 2,
        value: 'screen=' + document.body.dataset.screen + ', pending=' + pending,
      };
    })()`)
  );

  await check("карточки лекций", async () => {
    const cards = await evaluate("document.querySelectorAll('.route-row[data-lecture]').length");
    const expected = await evaluate("import('/js/data.js').then(m => m.LESSONS.length)");
    const blocks = await evaluate("document.querySelectorAll('.practice-milestone').length");
    return { ok: cards === expected && blocks === 1, value: `лекции ${cards} = ${expected}, блоков ${blocks}` };
  });
  await check("вторая лекция: закрыта (или открыта временным флагом)", () =>
    evaluate(`(async () => {
      const { FEATURE_FLAGS } = await import('/js/feature-flags.js');
      const locked = document.querySelector(".route-row[data-lecture='1']")?.classList.contains('is-locked') === true;
      return FEATURE_FLAGS.unlockAllLectures ? !locked : locked;
    })()`)
  );

  await check("главная: строки маршрута и мета последней лекции совпадают с данными", () =>
    evaluate(`(async () => {
      const { LECTURES } = await import('/js/lectures.js');
      const { TOPICS } = await import('/js/data.js');
      const { PRACTICE_TASKS } = await import('/js/practice.js');
      const { FEATURE_FLAGS } = await import('/js/feature-flags.js');
      const plural = (n, one, few, many) => {
        const mod10 = n % 10;
        const mod100 = n % 100;
        if (mod10 === 1 && mod100 !== 11) return one;
        if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
        return many;
      };
      const rows = [...document.querySelectorAll('.route-row[data-lecture]')];
      const nums = [...document.querySelectorAll('.route-row__num')].map((n) => n.textContent.trim());
      const last = LECTURES[LECTURES.length - 1];
      const row = document.querySelector('.route-row[data-lecture="' + last.id + '"]');
      const meta = row?.querySelector('.route-row__meta')?.textContent.trim() || '';
      const status = row?.querySelector('.route-row__status')?.textContent.trim() || '';
      const title = row?.querySelector('.route-row__title')?.textContent.trim() || '';
      const topics = TOPICS.filter((topic) => topic.lesson === last.id);
      const questions = topics.reduce((sum, topic) => sum + topic.questions.length, 0);
      const practice = PRACTICE_TASKS.filter((task) => task.lectureId === last.id).length;
      const expectedMeta = \`\${topics.length} \${plural(topics.length, 'тема', 'темы', 'тем')} · \${questions} \${plural(questions, 'вопрос', 'вопроса', 'вопросов')}\${practice > 0 ? \` · 0 / \${practice} практики\` : ''}\`;
      const expectedNums = LECTURES.map((lecture, index) => String(index + 1).padStart(2, '0')).join(',');
      /* Временный флаг открывает все лекции: тогда строка последней — «начать». */
      const expectedStatus = FEATURE_FLAGS.unlockAllLectures ? 'начать' : 'закрыта';
      const ok = rows.length === LECTURES.length && nums.join(',') === expectedNums &&
        Boolean(row) && meta === expectedMeta && status === expectedStatus && title === last.title;
      return { ok, value: \`rows=\${rows.length}, meta=\${meta}, status=\${status}, title=\${title}\` };
    })()`)
  );

  await check("разбор: до экзамена 4 вкладки нет", async () => {
    const tabs = await evaluate("document.querySelectorAll('.app-nav__item').length");
    const nav = await evaluate("!!document.querySelector('[data-action=nav-explanation]')");
    const card = await evaluate("!!document.querySelector('[data-action=open-explanation]')");
    const text = await evaluate("document.body.textContent.includes('Объяснение кода')");
    return { ok: tabs === 3 && !nav && !card && !text, value: `tabs=${tabs}, nav=${nav}, card=${card}, text=${text}` };
  });

  await check("практика: milestone между 04 и 05", async () => {
    const rows = await evaluate("document.querySelectorAll('.route-row').length");
    const exists = await evaluate("!!document.querySelector('.practice-milestone')");
    const state = await evaluate("document.querySelector('.practice-milestone')?.dataset.state");
    const text = await evaluate("document.querySelector('.practice-milestone')?.textContent || ''");
    const order = await evaluate(`(() => {
      const rows = document.querySelector('.rows');
      const i4 = rows.innerHTML.indexOf('data-lecture="3"');
      const ip = rows.innerHTML.indexOf('practice-milestone');
      const i5 = rows.innerHTML.indexOf('data-lecture="4"');
      return i4 < ip && ip < i5;
    })()`);
    const lectures = await evaluate("import('/js/lectures.js').then(m => m.LECTURES.length)");
    return { ok: rows === lectures && exists && state === "locked" && order && text.includes("порог 75%"), value: `${rows}, ${exists}, ${state}, order=${order}` };
  });
  await check("практика: locked-карточка не приглушена", () =>
    evaluate("getComputedStyle(document.querySelector('.practice-milestone')).opacity === '1'")
  );

  await evaluate("document.querySelector('.practice-milestone').click()");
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
  await check("практика: locked-экран возвращает на главную", () => evaluate("!!document.querySelector('.home-hero')"));

  const routeStarted = Date.now();
  while (!(await evaluate("!!document.querySelector(\".route-row[data-lecture='0']\")")) && Date.now() - routeStarted < 1500) {
    await sleep(100);
  }
  await evaluate("document.querySelector(\".route-row[data-lecture='0']\").click()");
  await sleep(400);
  await check("лекция открывается", () => evaluate("!!document.querySelector('.lecture-screen')"));
  await check("лекция: без дока и подвала, низ без резерва", async () => {
    const st = await evaluate("(() => { const app = document.querySelector('.app'); const f = document.querySelector('.footer'); return { noDock: document.body.classList.contains('no-dock'), pad: getComputedStyle(app).paddingBottom, footer: getComputedStyle(f).display }; })()");
    return { ok: st.noDock && st.pad === '0px' && st.footer === 'none', value: JSON.stringify(st) };
  });
  await check("шапка: возврат на месте", () =>
    evaluate("document.querySelector('.topbar').classList.contains('is-context') && document.getElementById('topbar-back').textContent.includes('Лекция 1')")
  );
  await check("лекция 1: карточка теории вместо конспекта", () =>
    evaluate(`(() => {
      const card = document.querySelector('.lec-card--summary');
      const kicker = card?.querySelector('.lec-card__kicker')?.textContent.trim() || '';
      const cta = card?.querySelector('[data-action=open-theory]')?.textContent.trim() || '';
      const readAll = card?.querySelector('[data-action=open-summary]')?.textContent.trim() || '';
      return { ok: kicker === 'теория' && cta === 'Начать теорию →' && readAll.includes('Читать всю теорию'), value: \`\${kicker} · \${cta} · \${readAll}\` };
    })()`)
  );
  await evaluate("document.querySelector('.lec-card--summary [data-action=open-summary]').click()");
  await sleep(300);
  await check("справка теории: карточка, без «Я прочитал», «К теории»", () =>
    evaluate(`(() => {
      const summary = Boolean(document.querySelector('.summary-screen'));
      const toTheory = document.querySelector('[data-action=open-theory]')?.textContent.trim() || '';
      const mark = Boolean(document.querySelector('[data-action=mark-lecture-read]'));
      const read = localStorage.getItem('java-quiz.lectures.v1');
      return { ok: summary && toTheory === 'К теории' && !mark && !read, value: \`summary=\${summary}, cta=\${toTheory}, mark=\${mark}, read=\${read}\` };
    })()`)
  );
  await evaluate("document.querySelector('[data-action=summary-back]').click()");
  await sleep(300);
  await check("справка возвращает на лекцию", () => evaluate("!!document.querySelector('.lecture-screen')"));
  await evaluate("window.scrollTo(0, document.body.scrollHeight)");
  const beforeTopic = await evaluate("window.scrollY");
  await evaluate("document.querySelector('[data-topic=computer]').click()");
  await sleep(400);
  await check("тема открывается", () => evaluate("!!document.querySelector('.question__text')"));
  await check("тема открывается сверху", async () => {
    const top = await evaluate("window.scrollY");
    return { ok: top === 0, value: `scroll ${beforeTopic} → ${top}` };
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
  /* Выше по сценарию уже мог остаться SRS-ответ из сессии плана (#47):
     проверяем, что запись появилась, а не ровно одна. */
  await check("SRS записан", () =>
    evaluate("Object.keys(JSON.parse(localStorage.getItem('java-quiz.srs.v1') || '{}')).length >= 1")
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
    const read = JSON.parse(localStorage.getItem('java-quiz.lectures.v1') || '{}');
    read['0'] = { readAt: 1 };
    localStorage.setItem('java-quiz.lectures.v1', JSON.stringify(read));
    location.reload();
  })()`);
  await sleep(1500);
  await evaluate("document.querySelector(\".route-row[data-lecture='0']\").click()");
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
    const footer = await evaluate("(() => { const f = document.querySelector('.footer'); return { display: getComputedStyle(f).display, version: f.querySelector('.footer__version')?.innerText || '' }; })()");
    await evaluate("document.querySelector('[data-action=nav-home]').click()");
    await sleep(400);
    return { ok: stats === 4 && topics === expectedTopics && footer.display === 'block' && /^\d+\.\d+$/.test(footer.version), value: `stats=${stats}, topics=${topics}/${expectedTopics}, version=${footer.version}` };
  });

  await check("навигация: практика", () => evaluate("!!document.querySelector('[data-action=nav-practice]')"));
  await evaluate("document.querySelector('[data-action=nav-practice]').click()");
  await sleep(400);
  await check("хаб практики: последняя секция и счётчики совпадают с данными", () =>
    evaluate(`(async () => {
      const { LECTURES } = await import('/js/lectures.js');
      const { PRACTICE_TASKS } = await import('/js/practice.js');
      const practiceIds = [...new Set(PRACTICE_TASKS.map((task) => task.lectureId))].sort((a, b) => a - b);
      const lastId = practiceIds[practiceIds.length - 1];
      const lastUi = lastId + 1;
      const section = document.querySelector('.practice-section[data-lecture="' + lastId + '"]');
      const rows = section ? section.querySelectorAll('.task-row').length : 0;
      const kicker = section?.querySelector('.practice-section__kicker span')?.textContent.trim() || '';
      const count = section?.querySelector('.practice-section__count')?.textContent.trim() || '';
      const title = section?.querySelector('.practice-section__title')?.textContent.trim() || '';
      const expectedRows = PRACTICE_TASKS.filter((task) => task.lectureId === lastId).length;
      const expectedTitle = LECTURES.find((lecture) => lecture.id === lastId)?.title || '';
      const sectionIds = [...document.querySelectorAll('.practice-section')].map((node) => Number(node.dataset.lecture));
      const unknown = sectionIds.filter((id) => !practiceIds.includes(id));
      const ok = Boolean(section) && rows === expectedRows && kicker === 'Лекция ' + lastUi &&
        title === expectedTitle && count === '0 / ' + expectedRows && unknown.length === 0;
      return { ok, value: \`rows=\${rows}, kicker=\${kicker}, count=\${count}, title=\${title}\` };
    })()`)
  );
  await check("практика: 26 задач", async () => {
    const count = await evaluate("document.querySelectorAll('.task-row').length");
    const expected = await evaluate("import('/js/practice.js').then(m => m.PRACTICE_TASKS.length)");
    return { ok: count === expected, value: `${count} = ${expected}` };
  });
  await check("практика: хаб — сводка, чипы и строка-блок", () =>
    evaluate(`(() => {
      const hub = document.querySelector('.practice-hub');
      return Boolean(
        hub && hub.dataset.context === 'all' &&
        document.querySelector('.practice-sum') &&
        document.querySelectorAll('.practice-chip').length >= 2 &&
        document.querySelector('.practice-block-row')
      );
    })()`)
  );
  await check("практика: задачи блока не дублируются", () =>
    evaluate("document.querySelectorAll('.task-row[data-task^=\"fp-\"]').length === 0")
  );

  /* ---- #85, этап 4: фильтр в истории, возврат, фокус, reload ---- */

  await check("AC-23: фильтр — replaceState, scrollTo(0,0), фокус на чипе", () =>
    evaluate(`(() => {
      const before = history.length;
      window.scrollTo(0, 500);
      document.querySelector('.practice-chip[data-filter="unresolved"]').click();
      return new Promise((resolve) => setTimeout(() => {
        const chip = document.activeElement;
        resolve({
          ok: history.state.filter === 'unresolved' &&
              history.length === before &&
              window.scrollY === 0 &&
              Boolean(chip) && chip.dataset.filter === 'unresolved',
          value: \`filter=\${history.state.filter}, len=\${before}->\${history.length}, y=\${window.scrollY}, focus=\${chip && chip.dataset.filter}\`
        });
      }, 450));
    })()`)
  );

  await evaluate("location.reload()");
  await sleep(1500);
  await check("AC-31: reload на хабе — practice и фильтр из history.state", () =>
    evaluate(`(() => {
      const hub = document.querySelector('.practice-hub');
      const state = history.state || {};
      return {
        ok: document.body.dataset.screen === 'practice' &&
            Boolean(hub) && hub.dataset.context === 'all' &&
            state.screen === 'practice' && state.filter === 'unresolved' &&
            state.parent === null &&
            !document.querySelector('.home-hero'),
        value: \`screen=\${document.body.dataset.screen}, filter=\${state.filter}, parent=\${state.parent}, hub=\${Boolean(hub)}\`
      };
    })()`)
  );

  await evaluate("document.querySelector('.practice-chip[data-filter=\"all\"]').click()");
  await sleep(300);
  await check("AC-32: перерисовка хаба сохраняет scroll и фокус строки", async () => {
    const before = await evaluate(`(() => {
      const row = document.querySelector('[data-action="open-task"][data-task="l0-t5"]');
      row.scrollIntoView({ block: 'center' });
      window.scrollTo(0, 300);
      row.focus();
      return { y: window.scrollY, focus: document.activeElement.dataset.task };
    })()`);
    await evaluate("window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }))");
    await sleep(450);
    const after = await evaluate(`(() => ({
      y: window.scrollY,
      focus: document.activeElement && document.activeElement.dataset.task,
      screen: document.body.dataset.screen,
      rows: document.querySelectorAll('.task-row').length
    }))()`);
    return {
      ok: after.screen === 'practice' &&
          after.rows === (await evaluate("import('/js/practice.js').then(m => m.PRACTICE_TASKS.length)")) &&
          after.focus === 'l0-t5' && Math.abs(after.y - before.y) <= 2,
      value: `y=${before.y}->${after.y}, focus=${before.focus}->${after.focus}, rows=${after.rows}`
    };
  });
  await check("AC-24/60: задача → назад — та же позиция, фокус и practice-last", async () => {
    const before = await evaluate(`(() => {
      const row = document.querySelector('[data-action="open-task"][data-task="l0-t7"]');
      row.scrollIntoView({ block: 'center' });
      window.__practiceY = window.scrollY;
      window.__historyBefore = history.length;
      row.click();
      return { y: window.__practiceY, len: window.__historyBefore };
    })()`);
    await sleep(400);
    const opened = await evaluate(`(() => {
      const last = JSON.parse(localStorage.getItem('java-quiz.practice-last.v1') || 'null');
      return {
        editor: Boolean(document.querySelector('.code-editor')),
        len: history.length,
        last: last && last.id,
        screen: history.state && history.state.screen
      };
    })()`);
    await evaluate("document.getElementById('topbar-back').click()");
    await sleep(500);
    const back = await evaluate(`(() => ({
      y: window.scrollY,
      focus: document.activeElement && document.activeElement.dataset.task,
      screen: document.body.dataset.screen,
      filter: history.state && history.state.filter,
      rows: document.querySelectorAll('.task-row').length
    }))()`);
    return {
      ok: opened.editor && opened.screen === 'task' && opened.len === before.len + 1 &&
          opened.last === 'l0-t7' &&
          back.screen === 'practice' && back.filter === 'all' &&
          back.focus === 'l0-t7' && Math.abs(back.y - before.y) <= 2,
      value: `task=${opened.editor}, len=${before.len}->${opened.len}, last=${opened.last}, back=${back.screen}/${back.filter}, y=${before.y}->${back.y}, focus=${back.focus}`
    };
  });

  await evaluate("document.querySelector('.practice-chip[data-filter=\"unresolved\"]').click()");
  await sleep(350);
  await check("AC-25: решённая строка исчезла — фокус на следующей, фильтр сохранён", async () => {
    await evaluate(`(() => {
      window.__practiceBefore = localStorage.getItem('java-quiz.practice.v1');
      const row = document.querySelector('[data-action="open-task"][data-task="l0-t7"]');
      row.scrollIntoView({ block: 'center' });
      row.click();
    })()`);
    await sleep(400);
    await evaluate(`(() => {
      const data = JSON.parse(localStorage.getItem('java-quiz.practice.v1') || '{}');
      data['l0-t7'] = { solved: true, solvedAt: Date.now() };
      localStorage.setItem('java-quiz.practice.v1', JSON.stringify(data));
    })()`);
    await evaluate("history.back()");
    await sleep(500);
    const after = await evaluate(`(() => {
      const active = document.activeElement;
      const rect = active && active.getBoundingClientRect ? active.getBoundingClientRect() : null;
      return {
        screen: document.body.dataset.screen,
        filter: history.state && history.state.filter,
        focus: active && active.dataset.task,
        visible: Boolean(rect) && rect.top < innerHeight && rect.bottom > 0,
        gone: !document.querySelector('[data-action="open-task"][data-task="l0-t7"]')
      };
    })()`);
    await evaluate(`(() => {
      if (window.__practiceBefore === null) localStorage.removeItem('java-quiz.practice.v1');
      else localStorage.setItem('java-quiz.practice.v1', window.__practiceBefore);
    })()`);
    return {
      ok: after.screen === 'practice' && after.filter === 'unresolved' &&
          after.focus === 'l0-t9' && after.visible && after.gone,
      value: `focus=${after.focus}, filter=${after.filter}, visible=${after.visible}, gone=${after.gone}`
    };
  });

  await evaluate("document.querySelectorAll('.task-row')[0].click()");
  await sleep(400);
  await check("практика: задача и редактор", () =>
    evaluate("!!document.querySelector('.code-editor') && document.querySelector('.code-editor').textContent.includes('class Main')")
  );
  await check("0.207: редактор, К задаче + Условие, без fullscreen", async () => {
    const before = await evaluate(`(() => ({
      titleHidden: document.getElementById('topbar-title').hidden,
      condHidden: document.getElementById('topbar-condition').hidden,
      full: Boolean(document.querySelector('.edhead__full'))
    }))()`);
    const rect = await evaluate(`(() => {
      const r = document.querySelector('.code-editor').getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()`);
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: rect.x, y: rect.y, button: "left", clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: rect.x, y: rect.y, button: "left", clickCount: 1 });
    await sleep(350);
    const mode = await evaluate(`(() => ({
      label: document.querySelector('.topbar__back-label').textContent.trim(),
      title: document.getElementById('topbar-title').textContent.trim(),
      titleHidden: document.getElementById('topbar-title').hidden,
      condHidden: document.getElementById('topbar-condition').hidden,
      code: document.body.classList.contains('is-code-mode'),
      full: Boolean(document.querySelector('.edhead__full'))
    }))()`);
    await evaluate("document.getElementById('topbar-condition').click()");
    await sleep(350);
    const cond = await evaluate(`(() => {
      const panel = document.getElementById('task-cond-code');
      return {
        hidden: panel.hidden,
        fixed: getComputedStyle(panel).position === 'fixed',
        aria: document.getElementById('topbar-condition').getAttribute('aria-expanded'),
        code: document.body.classList.contains('is-code-mode')
      };
    })()`);
    const esc = await evaluate(`(() => {
      const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      document.querySelector('.code-editor').dispatchEvent(event);
      return {
        hidden: document.getElementById('task-cond-code').hidden,
        prevented: event.defaultPrevented,
        code: document.body.classList.contains('is-code-mode')
      };
    })()`);
    await sleep(250);
    await evaluate("document.getElementById('topbar-back').click()");
    await sleep(350);
    const collapsed = await evaluate(`(() => ({
      code: document.body.classList.contains('is-code-mode'),
      label: document.querySelector('.topbar__back-label').textContent.trim(),
      titleHidden: document.getElementById('topbar-title').hidden,
      condHidden: document.getElementById('topbar-condition').hidden
    }))()`);
    return {
      ok: before.titleHidden && before.condHidden && !before.full &&
          mode.label.includes('К задаче') && mode.title.includes('Hello, World!') &&
          !mode.titleHidden && !mode.condHidden && mode.code && !mode.full &&
          !cond.hidden && cond.fixed && cond.aria === 'true' && cond.code &&
          esc.hidden && esc.prevented && esc.code &&
          !collapsed.code && collapsed.label.includes('Выйти') &&
          collapsed.titleHidden && collapsed.condHidden,
      value: `mode=${mode.label}, cond=${cond.hidden}/${cond.fixed}/${cond.aria}, back=${collapsed.label}`
    };
  });

  await check("практика: панель символов только после тапа в код", async () => {
    const before = await evaluate(`(() => {
      const ins = document.querySelector('.ins');
      return { ins: ins && getComputedStyle(ins).display, wrap: Boolean(document.querySelector('.wrapnote')) };
    })()`);
    const rect = await evaluate(`(() => {
      const r = document.querySelector('.code-editor').getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()`);
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: rect.x, y: rect.y, button: "left", clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: rect.x, y: rect.y, button: "left", clickCount: 1 });
    await sleep(350);
    const after = await evaluate(`(() => {
      const ins = document.querySelector('.ins');
      const view = document.querySelector('.task-view');
      return { ins: ins && getComputedStyle(ins).display, code: view?.classList.contains('is-code-mode') };
    })()`);
    const modeLabel = await evaluate("document.querySelector('.topbar__back-label').textContent");
    await evaluate("document.getElementById('topbar-back').click()");
    await sleep(350);
    const collapsed = await evaluate(`(() => {
      const ins = document.querySelector('.ins');
      const view = document.querySelector('.task-view');
      return { ins: getComputedStyle(ins).display, code: view?.classList.contains('is-code-mode') };
    })()`);
    return {
      ok: before.ins === "none" && !before.wrap && after.ins === "flex" && after.code &&
          modeLabel.includes("К задаче") && collapsed.ins === "none" && !collapsed.code,
      value: `ins ${before.ins} → ${after.ins}, mode=${modeLabel.trim()}, collapsed=${collapsed.ins}/${collapsed.code}, wrap=${before.wrap}`,
    };
  });
  await check("практика: подсказки свёрнуты", () =>
    evaluate("!!document.querySelector('.hints') && !document.querySelector('.hints').open")
  );
  await check("0.207: полный вывод закрывается при выходе из задачи", async () => {
    await evaluate(`(() => {
      const overlay = document.getElementById('task-output');
      overlay.hidden = false;
      document.body.classList.add('output-open');
    })()`);
    await evaluate("document.getElementById('topbar-back').click()");
    await sleep(400);
    const result = await evaluate(`(() => ({
      screen: document.body.dataset.screen,
      outputOpen: document.body.classList.contains('output-open'),
      overlayHidden: document.getElementById('task-output') ? document.getElementById('task-output').hidden : true,
      hub: Boolean(document.querySelector('.practice-hub')),
      titleHidden: document.getElementById('topbar-title').hidden,
      condHidden: document.getElementById('topbar-condition').hidden
    }))()`);
    return {
      ok: result.screen === 'practice' && result.hub && !result.outputOpen &&
          result.overlayHidden && result.titleHidden && result.condHidden,
      value: `screen=${result.screen}, output=${result.outputOpen}/${result.overlayHidden}`
    };
  });
  await evaluate("document.getElementById('topbar-back').click()");
  await sleep(400);
  await check("0.207: history.back из редактора сбрасывает шапку", async () => {
    await evaluate("document.querySelector('.task-row').click()");
    await sleep(350);
    const rect = await evaluate(`(() => {
      const r = document.querySelector('.code-editor').getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()`);
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: rect.x, y: rect.y, button: "left", clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: rect.x, y: rect.y, button: "left", clickCount: 1 });
    await sleep(300);
    await evaluate("history.back()");
    await sleep(450);
    const after = await evaluate(`(() => ({
      screen: document.body.dataset.screen,
      hub: Boolean(document.querySelector('.practice-hub')),
      code: document.body.classList.contains('is-code-mode'),
      editor: document.querySelector('.topbar').classList.contains('is-editor'),
      titleHidden: document.getElementById('topbar-title').hidden,
      condHidden: document.getElementById('topbar-condition').hidden
    }))()`);
    return {
      ok: after.screen === 'practice' && after.hub && !after.code && !after.editor &&
          after.titleHidden && after.condHidden,
      value: `screen=${after.screen}, editor=${after.editor}, title=${after.titleHidden}, cond=${after.condHidden}`
    };
  });

  await check("Escape на хабе не перехватывается (ТЗ §4.2)", () =>
    evaluate(`(() => {
      const before = document.body.dataset.screen;
      const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      const dispatched = document.dispatchEvent(event);
      return {
        ok: before === 'practice' &&
            document.body.dataset.screen === 'practice' &&
            document.querySelector('.practice-hub') !== null &&
            event.defaultPrevented === false && dispatched === true,
        value: \`\${before} → \${document.body.dataset.screen}, prevented=\${event.defaultPrevented}, dispatched=\${dispatched}\`
      };
    })()`)
  );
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
  const l2Started = Date.now();
  while (!(await evaluate("!!document.querySelector(\".route-row[data-lecture='2']\")")) && Date.now() - l2Started < 3000) {
    await sleep(100);
  }
  await evaluate("document.querySelector(\".route-row[data-lecture='2']\")?.click()");
  await sleep(500);
  await evaluate("document.querySelector('[data-action=open-lecture-practice]')?.click()");
  await sleep(500);
  await check("практика лекции: хаб лекции", async () => {
    const lecture3 = await evaluate(
      "import('/js/course-graph.js').then(m => m.practiceForLecture(2).length)"
    );
    return evaluate(`(() => {
      const hub = document.querySelector('.practice-hub');
      const title = document.querySelector('.practice-hub h1')?.textContent.trim();
      return Boolean(
        hub && hub.dataset.context === 'lecture' &&
        title === 'Переменные и примитивы' &&
        !document.querySelector('.practice-block-row') &&
        document.querySelectorAll('.task-row').length === ${lecture3}
      );
    })()`);
  });

  await evaluate("location.reload()");
  await sleep(1500);
  await check("AC-17/31: reload на практике лекции — контекст и родитель", () =>
    evaluate(`(() => {
      const hub = document.querySelector('.practice-hub');
      const state = history.state || {};
      const back = document.getElementById('topbar-back');
      return {
        ok: document.body.dataset.screen === 'practice' &&
            Boolean(hub) && hub.dataset.context === 'lecture' &&
            document.querySelector('.practice-hub h1')?.textContent.trim() === 'Переменные и примитивы' &&
            state.screen === 'practice' && state.lecture === 2 &&
            state.filter === 'all' && state.parent === 'lecture' &&
            back.getAttribute('aria-label') === 'Вернуться к лекции' &&
            !document.querySelector('.home-hero'),
        value: \`screen=\${document.body.dataset.screen}, lecture=\${state.lecture}, filter=\${state.filter}, parent=\${state.parent}, aria=\${back.getAttribute('aria-label')}\`
      };
    })()`)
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
    return { ok: label.includes("Выйти") && practice, value: `${label.trim()} / ${practice}` };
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
    const state = await evaluate("document.querySelector('.practice-milestone')?.dataset.state");
    const text = await evaluate("document.querySelector('.practice-milestone')?.textContent || ''");
    return { ok: state === "available" && text.includes("доступна") && text.includes("Блок закроют 6 обязательных задач"), value: `${state}` };
  });

  await evaluate("document.querySelector('.practice-milestone').click()");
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
    const editor = await evaluate("document.querySelector('.code-editor')?.textContent.includes('MathOperations') === true");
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
    return { ok: label.includes("Выйти") && block, value: `${label.trim()} / ${block}` };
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
    const state = await evaluate("document.querySelector('.practice-milestone')?.dataset.state");
    const line = await evaluate("document.querySelector('.practice-milestone__reason')?.textContent || ''");
    const visible = await evaluate("(() => { const el = document.querySelector('.practice-milestone__reason'); return !!el && getComputedStyle(el).display !== 'none' && el.offsetParent !== null; })()");
    const opacity = await evaluate("getComputedStyle(document.querySelector('.practice-milestone')).opacity");
    return { ok: state === "accepted" && line.includes("осталось 4 необязательных") && visible && opacity === "1", value: `${state} / ${line.trim()}` };
  });

  await evaluate("document.querySelector('.practice-milestone').click()");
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

  await check("разбор: на главной карточки «Объяснение кода» нет", async () => {
    const card = await evaluate("!!document.querySelector('[data-action=open-explanation]')");
    const text = await evaluate("document.body.textContent.includes('Объяснение кода')");
    const tab = await evaluate("!!document.querySelector('[data-action=nav-explanation]')");
    return { ok: !card && !text && tab, value: `card=${card}, text=${text}, tab=${tab}` };
  });

  await evaluate("document.querySelector('[data-action=nav-explanation]').click()");
  await sleep(500);

  await check("разбор: hub без вкладок — «Один план на сегодня» и три карточки разделов", async () => {
    const tablist = await evaluate("document.querySelector('.explanation-hub [role=tablist]') !== null");
    const tabs = await evaluate("document.querySelectorAll('.explanation-hub .explanation-tab').length");
    const title = await evaluate("document.querySelector('.explanation-hero__title')?.textContent.trim() || ''");
    const tag = await evaluate("document.querySelector('.explanation-hero__eyebrow')?.textContent.trim() || ''");
    const headline = await evaluate("document.querySelector('.explanation-hero__headline')?.textContent.trim() || ''");
    const desc = await evaluate("document.querySelector('.explanation-hero__desc')?.textContent || ''");
    const meta = await evaluate("document.querySelector('.explanation-hero__meta')?.textContent || ''");
    const primary = await evaluate("document.querySelector('.explanation-hero__start')?.textContent.trim() || ''");
    const cards = await evaluate("[...document.querySelectorAll('.explanation-section-cards .section-card')].map((el) => el.dataset.section)");
    const metaTexts = await evaluate("[...document.querySelectorAll('.section-card__meta')].map((el) => el.textContent.trim())");
    const guide = await evaluate("document.querySelector('.explanation-guide')?.textContent || ''");
    const dock = await evaluate("document.getElementById('app-nav').hidden === false");
    const current = await evaluate("document.querySelector('[data-action=nav-explanation]')?.getAttribute('aria-current')");
    const back = await evaluate("document.getElementById('topbar-back').hidden === true");
    const focus = await evaluate("document.activeElement?.textContent.trim() || ''");
    const parts = [
      !tablist,
      tabs === 0,
      title === "Один план на сегодня",
      tag === "5 минут сегодня",
      headline === "Смешанная тренировка",
      desc.includes("3 термина") && desc.includes("1 разбор кода") && desc.includes("3 ситуации") && desc.includes("Всё понемногу"),
      meta.includes("~5 минут") && meta.includes("0 / 7"),
      primary.includes("Начать"),
      cards.join(",") === "terms,code,phrases",
      metaTexts[0].includes("0 из 95") && metaTexts[0].includes("10 наборов"),
      metaTexts[1].includes("0 из 15") && metaTexts[1].includes("3 сессии"),
      metaTexts[2].includes("0 из 59") && metaTexts[2].includes("7 порций"),
      guide.includes("Свободный режим") && guide.includes("термины") && guide.includes("код") && guide.includes("фразы") && guide.includes("повторение"),
      dock,
      current === "page",
      back,
      focus === "Один план на сегодня",
    ];
    return { ok: parts.every(Boolean), value: `${title}, ${cards.join("/")}, focus=${focus}` };
  });

  await evaluate("window.__exBefore = ['java-quiz.v1','java-quiz.srs.v1','java-quiz.daily.v1','java-quiz.quizdaily.v1','java-quiz.exams.v1','java-quiz.lectures.v1','java-quiz.practice.v1','java-quiz.updated.v1'].map((key) => [key, localStorage.getItem(key)])");
  await evaluate("window.__phraseKeyBefore = localStorage.getItem('java-quiz.explanation-phrase.v2')");
  await evaluate("window.__termsKeyBefore = localStorage.getItem('java-quiz.explanation.v1')");
  await evaluate("window.__codeKeyBefore = localStorage.getItem('java-quiz.explanation-code.v1')");

  /* ---------- Смешанная мини-сессия ---------- */
  await evaluate("document.querySelector('[data-action=open-explanation-mixed]').click()");
  await sleep(500);
  await check("mixed: шаг 1 из 7, тег «Термин», без дока и с back", async () => {
    const screen = await evaluate("!!document.querySelector('.explanation-mixed-session')");
    const label = await evaluate("document.querySelector('.explanation-mixed-session .quiz-progress__label')?.textContent || ''");
    const tag = await evaluate("document.querySelector('.explanation-mixed-session .question__tag')?.textContent.trim() || ''");
    const options = await evaluate("document.querySelectorAll('.explanation-mixed-session .option').length");
    const hiddenNav = await evaluate("document.getElementById('app-nav').hidden === true");
    const back = await evaluate("document.querySelector('.topbar__back-label')?.textContent || ''");
    const kicker = await evaluate("document.querySelector('.explanation-mixed-session .phrase-session__kicker')?.textContent || ''");
    const focus = await evaluate("document.activeElement?.classList.contains('question__text') === true");
    return {
      ok: screen && label === "Шаг 1 из 7" && tag === "Термин" && options === 4 && hiddenNav && back.includes("Смешанная") && kicker.includes("Смешанная тренировка") && focus,
      value: `${label}, ${tag}, options=${options}, dock=${hiddenNav}, focus=${focus}`,
    };
  });

  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(400);
  await check("mixed: Escape возвращает в хаб, счётчик 0 / 7 и док", async () => {
    const hub = await evaluate("!!document.querySelector('.explanation-hub')");
    const meta = await evaluate("document.querySelector('.explanation-hero__meta')?.textContent || ''");
    const dock = await evaluate("document.getElementById('app-nav').hidden === false");
    return { ok: hub && meta.includes("0 / 7") && dock, value: `${meta.trim()}, hub=${hub}, dock=${dock}` };
  });

  await evaluate("document.querySelector('[data-action=open-explanation-mixed]').click()");
  await sleep(400);
  await evaluate(`(async () => {
    const content = await import('/js/explanation-content.js');
    const codeContent = await import('/js/explanation-code-content.js');
    const phraseContent = await import('/js/explanation-phrase-content.js');
    const termByTitle = new Map(content.EXPLANATION_TERMS.map((term) => [term.title, term]));
    const codeBySource = new Map(codeContent.EXPLANATION_CODE_EXERCISES.map((exercise) => [exercise.code, exercise]));
    const phraseById = new Map(phraseContent.EXPLANATION_PHRASES.map((phrase) => [phrase.id, phrase]));
    const situationToPhrase = new Map(phraseContent.EXPLANATION_PHRASE_SITUATIONS.map((entry) => [entry.situation, entry.phraseId]));
    const text = (value) => String(value || '').replace(/\s+/g, ' ').trim();
    for (let step = 0; step < 7; step += 1) {
      if (document.querySelector('.explanation-summary')) break;
      const session = document.querySelector('.explanation-mixed-session');
      if (!session) break;
      const tag = session.querySelector('.question__tag')?.textContent.trim() || '';
      let correct = '';
      if (tag === 'Термин') {
        const prompt = session.querySelector('.question__text')?.textContent || '';
        const title = prompt.slice(prompt.indexOf('«') + 1, prompt.lastIndexOf('»'));
        correct = (termByTitle.get(title) || {}).definition || '';
      } else if (tag === 'Код') {
        const shown = text(session.querySelector('.code-block')?.textContent || '');
        const exercise = [...codeBySource.entries()].find(([source]) => text(source) === shown);
        correct = exercise ? exercise[1].output : '';
      } else {
        const situation = session.querySelector('.question__text')?.textContent || '';
        const phraseId = situationToPhrase.get(situation);
        correct = (phraseById.get(phraseId) || {}).text || '';
      }
      const options = [...session.querySelectorAll('.option:not([disabled])')];
      const target = correct
        ? options.find((button) => text(button.querySelector('.option__text')?.textContent) === text(correct))
        : options[0];
      if (!target) break;
      target.click();
      const check = document.querySelector('[data-action=explanation-mixed-check]');
      if (check && !check.disabled) check.click();
      const next = document.querySelector('[data-action=explanation-mixed-next]');
      if (next) next.click();
    }
    return true;
  })()`);
  await sleep(500);

  await check("mixed: сводка «Верно 7 из 7», разбивка и три действия", async () => {
    const kicker = await evaluate("document.querySelector('.explanation-summary .lecture-kicker')?.textContent || ''");
    const title = await evaluate("document.querySelector('.explanation-summary .lecture-title')?.textContent.trim() || ''");
    const breakdown = await evaluate("[...document.querySelectorAll('.explanation-mixed__kind')].map((el) => el.textContent.trim())");
    const buttons = await evaluate("[...document.querySelectorAll('.explanation-summary__actions .btn')].map((el) => el.textContent.trim())");
    return {
      ok: kicker.includes("Смешанная тренировка пройдена") && title === "Верно 7 из 7" && breakdown.length === 3 && breakdown[0].includes("термины") && breakdown[0].includes("3 / 3") && breakdown[1].includes("код") && breakdown[1].includes("1 / 1") && breakdown[2].includes("ситуации") && breakdown[2].includes("3 / 3") && buttons.includes("Ещё 5 минут") && buttons.includes("К разделам") && buttons.includes("На главную"),
      value: `${title}; ${breakdown.join(" | ")}`,
    };
  });

  await check("mixed: ни один ключ прогресса не изменился", async () => {
    const termsSame = await evaluate("localStorage.getItem('java-quiz.explanation.v1') === window.__termsKeyBefore");
    const codeSame = await evaluate("localStorage.getItem('java-quiz.explanation-code.v1') === window.__codeKeyBefore");
    const phraseSame = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v2') === window.__phraseKeyBefore");
    const othersSame = await evaluate("window.__exBefore.filter(([key]) => key !== 'java-quiz.updated.v1').every(([key, value]) => localStorage.getItem(key) === value)");
    const legacy = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v1')");
    return { ok: termsSame && codeSame && phraseSame && othersSame && legacy === null, value: `terms=${termsSame}, code=${codeSame}, phrase=${phraseSame}, keys=${othersSame}, legacy=${legacy}` };
  });

  await evaluate("[...document.querySelectorAll('.explanation-summary__actions .btn')].find((button) => button.textContent.includes('К разделам')).click()");
  await sleep(500);
  await check("mixed: «К разделам» возвращает hub со счётчиком 7 / 7", async () => {
    const hub = await evaluate("!!document.querySelector('.explanation-hub')");
    const meta = await evaluate("document.querySelector('.explanation-hero__meta')?.textContent || ''");
    const dock = await evaluate("document.getElementById('app-nav').hidden === false");
    return { ok: hub && meta.includes("7 / 7") && dock, value: `${meta.trim()}, dock=${dock}` };
  });

  /* ---------- Раздел «Термины» ---------- */
  await evaluate("document.querySelector('[data-action=open-explanation-section][data-section=terms]').click()");
  await sleep(500);
  await check("термины: раздел 0 / 95, primary, 10 наборов и «Все термины»", async () => {
    const screen = await evaluate("!!document.querySelector('.explanation-section.explanation-terms-section')");
    const hiddenNav = await evaluate("document.getElementById('app-nav').hidden === true");
    const back = await evaluate("document.querySelector('.topbar__back-label')?.textContent || ''");
    const title = await evaluate("document.querySelector('.explanation-terms-section .lecture-title')?.textContent.trim() || ''");
    const progress = await evaluate("document.querySelector('.explanation-terms-section .block-progress__value')?.textContent || ''");
    const primary = await evaluate("document.querySelector('.explanation-terms-section .explanation-primary .btn')?.textContent.trim() || ''");
    const rows = await evaluate("document.querySelectorAll('.explanation-terms-section .task-row').length");
    const all = await evaluate("!!document.querySelector('.explanation-terms-section [data-action=open-explanation-all]')");
    const tabs = await evaluate("document.querySelectorAll('.explanation-hub, .explanation-terms-section [role=tablist]').length");
    const focus = await evaluate("document.activeElement?.textContent.trim() || ''");
    return {
      ok: screen && hiddenNav && back === "Разбор · Термины" && title === "Термины" && progress.includes("0 / 95") && primary.startsWith("Продолжить:") && rows === 10 && all && tabs === 0 && focus === "Термины",
      value: `${back.trim()}, ${progress.trim()}, rows=${rows}, focus=${focus}`,
    };
  });

  await evaluate("document.querySelector('.explanation-terms-section .task-row').click()");
  await sleep(500);
  await check("термины: сессия набора — вопрос, 4 варианта, без дока", async () => {
    const label = await evaluate("document.querySelector('.explanation-session .quiz-progress__label')?.textContent || ''");
    const options = await evaluate("document.querySelectorAll('.explanation-session .option').length");
    const hiddenNav = await evaluate("document.getElementById('app-nav').hidden === true");
    const back = await evaluate("document.querySelector('.topbar__back-label')?.textContent || ''");
    const tag = await evaluate("document.querySelector('.explanation-session .question__tag')?.textContent.trim() || ''");
    const focus = await evaluate("document.activeElement?.classList.contains('question__text') === true");
    return { ok: label === "Термин 1 из 9" && options === 4 && hiddenNav && back.includes("Термины") && tag === "Термин" && focus, value: `${label}, back=${back.trim()}, focus=${focus}` };
  });

  await evaluate(`(async () => {
    const content = await import('/js/explanation-content.js');
    const session = document.querySelector('.explanation-session');
    const prompt = session.querySelector('.question__text')?.textContent || '';
    const title = prompt.slice(prompt.indexOf('«') + 1, prompt.lastIndexOf('»'));
    const term = content.EXPLANATION_TERMS.find((item) => item.title === title);
    const options = [...session.querySelectorAll('.option')];
    const target = term ? options.find((button) => button.querySelector('.option__text').textContent.trim() === term.definition) : options[0];
    if (target) target.click();
    const check = document.querySelector('[data-action=explanation-check]');
    if (check && !check.disabled) check.click();
    return true;
  })()`);
  await sleep(300);
  await check("термины: ответ пишет свой ключ и показывает фидбэк", async () => {
    const feedback = await evaluate("document.querySelector('.explanation-session .feedback')?.textContent || ''");
    const key = await evaluate("JSON.parse(localStorage.getItem('java-quiz.explanation.v1') || '{}')");
    const terms = key.terms ? Object.keys(key.terms).length : 0;
    const codeSame = await evaluate("localStorage.getItem('java-quiz.explanation-code.v1') === window.__codeKeyBefore");
    return { ok: feedback.includes("Верно") && terms === 1 && key.lastSetId === "set-1" && codeSame, value: `terms=${terms}, lastSet=${key.lastSetId}, code=${codeSame}` };
  });

  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(400);
  await check("термины: Escape из сессии ведёт в свой раздел с прогрессом", async () => {
    const section = await evaluate("!!document.querySelector('.explanation-terms-section')");
    const progress = await evaluate("document.querySelector('.explanation-terms-section .block-progress__value')?.textContent || ''");
    const back = await evaluate("document.querySelector('.topbar__back-label')?.textContent || ''");
    const focus = await evaluate("document.activeElement?.textContent.trim() || ''");
    return { ok: section && progress.includes("1 / 95") && back === "Разбор · Термины" && focus === "Термины", value: `${progress.trim()}, back=${back.trim()}, focus=${focus}` };
  });

  await evaluate("document.querySelector('[data-action=open-explanation-all]').click()");
  await sleep(400);
  await check("термины: «Все термины» — 10 из 95", async () => {
    const label = await evaluate("document.querySelector('.quiz-progress__label')?.textContent || ''");
    return { ok: label === "Термин 1 из 10", value: label };
  });
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(400);
  await evaluate("document.getElementById('topbar-back').click()");
  await sleep(400);
  await check("термины: topbar-back из раздела ведёт в hub", async () => {
    const hub = await evaluate("!!document.querySelector('.explanation-hub')");
    const meta = await evaluate("[...document.querySelectorAll('.section-card__meta')][0]?.textContent.trim() || ''");
    const dock = await evaluate("document.getElementById('app-nav').hidden === false");
    return { ok: hub && meta.includes("1 из 95") && dock, value: `${meta}, dock=${dock}` };
  });

  /* ---------- Раздел «Код» ---------- */
  await evaluate("window.__termsAfterTerms = localStorage.getItem('java-quiz.explanation.v1')");
  await evaluate("document.querySelector('[data-action=open-explanation-section][data-section=code]').click()");
  await sleep(500);
  await check("код: раздел 0 / 15, 3 сессии и back", async () => {
    const screen = await evaluate("!!document.querySelector('.explanation-section.explanation-code-panel')");
    const hiddenNav = await evaluate("document.getElementById('app-nav').hidden === true");
    const back = await evaluate("document.querySelector('.topbar__back-label')?.textContent || ''");
    const progress = await evaluate("document.querySelector('.explanation-code-panel .block-progress__value')?.textContent || ''");
    const rows = await evaluate("document.querySelectorAll('.explanation-code-panel .task-row').length");
    const titles = await evaluate("[...document.querySelectorAll('.explanation-code-panel .task-row__title')].map((el) => el.textContent.trim())");
    const primary = await evaluate("document.querySelector('.explanation-code-panel .explanation-primary .btn')?.textContent.trim() || ''");
    const note = await evaluate("document.querySelector('.explanation-code-panel .block-note')?.textContent || ''");
    return {
      ok: screen && hiddenNav && back === "Разбор · Код" && progress.includes("0 / 15") && rows === 3 && titles.join(",") === "Q1–Q5,Q6–Q10,Q11–Q15" && primary.startsWith("Начать:") && note.includes("Свободный режим"),
      value: `${back.trim()}, ${progress.trim()}, ${titles.join("/")}`,
    };
  });

  await evaluate("document.querySelector('.explanation-code-panel .task-row').click()");
  await sleep(500);
  await check("код: сессия Q1–Q5 показывает код, вопрос и 4 варианта", async () => {
    const label = await evaluate("document.querySelector('.quiz-progress__label')?.textContent || ''");
    const code = await evaluate("document.querySelector('.explanation-code-session .code-block')?.textContent || ''");
    const options = await evaluate("document.querySelectorAll('.explanation-code-session .option').length");
    const hiddenNav = await evaluate("document.getElementById('app-nav').hidden === true");
    const back = await evaluate("document.querySelector('.topbar__back-label')?.textContent || ''");
    return { ok: label === "Код 1 из 5" && code.includes("public class Q1") && options === 4 && hiddenNav && back === "Код · Q1–Q5", value: `${label}, back=${back.trim()}` };
  });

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
    const termsSame = await evaluate("localStorage.getItem('java-quiz.explanation.v1') === window.__termsAfterTerms");
    return { ok: feedback.includes("Верно") && output === "Hello" && lines >= 5 && records === 1 && key.lastSetId === "code-set-1" && termsSame, value: `вывод=${JSON.stringify(output)}, строк=${lines}, terms=${termsSame}` };
  });

  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(400);
  await check("код: Escape из сессии ведёт в раздел «Код» с прогрессом", async () => {
    const section = await evaluate("!!document.querySelector('.explanation-code-panel')");
    const progress = await evaluate("document.querySelector('.explanation-code-panel .block-progress__value')?.textContent || ''");
    const back = await evaluate("document.querySelector('.topbar__back-label')?.textContent || ''");
    return { ok: section && progress.includes("1 / 15") && back === "Разбор · Код", value: `${progress.trim()}, back=${back.trim()}` };
  });
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(400);
  await check("код: hub показывает 1 из 15", async () => {
    const meta = await evaluate("[...document.querySelectorAll('.section-card__meta')][1]?.textContent.trim() || ''");
    const dock = await evaluate("document.getElementById('app-nav').hidden === false");
    return { ok: meta.includes("1 из 15") && meta.includes("3 сессии") && dock, value: `${meta}, dock=${dock}` };
  });

  /* ---------- Раздел «Фразы» ---------- */
  await evaluate("window.__termsAfterCode = localStorage.getItem('java-quiz.explanation.v1')");
  await evaluate("window.__codeAfterCode = localStorage.getItem('java-quiz.explanation-code.v1')");
  await evaluate("document.querySelector('[data-action=open-explanation-section][data-section=phrases]').click()");
  await sleep(500);
  await check("фразы: раздел 0 / 59, ровно 2 режима, без разминки и списка 7 сессий", async () => {
    const screen = await evaluate("!!document.querySelector('.explanation-section.explanation-phrase-panel')");
    const hiddenNav = await evaluate("document.getElementById('app-nav').hidden === true");
    const back = await evaluate("document.querySelector('.topbar__back-label')?.textContent || ''");
    const progress = await evaluate("document.querySelector('.explanation-phrase-panel .block-progress__value')?.textContent || ''");
    const modes = await evaluate("[...document.querySelectorAll('.explanation-phrase-panel .phrase-mode__title')].map((el) => el.textContent.trim())");
    const active = await evaluate("document.querySelector('.explanation-phrase-panel .phrase-mode[aria-pressed=true] .phrase-mode__title')?.textContent.trim() || ''");
    const primary = await evaluate("document.querySelector('.explanation-phrase-panel .explanation-primary .btn')?.textContent.trim() || ''");
    const note = await evaluate("document.querySelector('.explanation-phrase-panel .block-note')?.textContent || ''");
    const rows = await evaluate("document.querySelectorAll('.explanation-phrase-panel .task-row').length");
    const hasWarmup = await evaluate("document.querySelector('.explanation-phrase-panel').textContent.includes('Разминка')");
    const modeProgress = await evaluate("[...document.querySelectorAll('.explanation-phrase-panel .phrase-mode__progress')].map((el) => el.textContent.trim())");
    const targets = await evaluate("[...document.querySelectorAll('.explanation-phrase-panel .phrase-mode')].every((el) => el.getBoundingClientRect().height >= 44)");
    return {
      ok: screen && hiddenNav && back === "Разбор · Фразы" && progress.includes("0 / 59") && modes.join(",") === "Ситуации,Карточки" && active === "Ситуации" && primary === "Продолжить: Ситуации" && note.includes("порции по 8–9 фраз") && note.includes("ошибки не блокируют") && rows === 0 && !hasWarmup && modeProgress[0].includes("0 из 59") && modeProgress[1].includes("0 из 59") && targets,
      value: `${back.trim()}, ${modes.join("/")}, ${primary}, rows=${rows}, warmup=${hasWarmup}`,
    };
  });

  await check("фразы: переключение режима — replaceState, без записи и новой истории", async () => {
    const before = await evaluate("window.__phraseHistory = history.length");
    const keyBefore = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v2')");
    await evaluate("document.querySelector('[data-action=explanation-phrase-mode][data-mode=cards]').click()");
    await sleep(250);
    const after = await evaluate("history.length");
    const active = await evaluate("document.querySelector('.explanation-phrase-panel .phrase-mode[aria-pressed=true] .phrase-mode__title')?.textContent.trim() || ''");
    const primary = await evaluate("document.querySelector('.explanation-phrase-panel .explanation-primary .btn')?.textContent.trim() || ''");
    const cardsProgress = await evaluate("[...document.querySelectorAll('.explanation-phrase-panel .phrase-mode__progress')].map((el) => el.textContent.trim())");
    const state = await evaluate("history.state");
    const keyAfter = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v2')");
    return {
      ok: after === before && active === "Карточки" && primary === "Продолжить: Карточки" && cardsProgress[1].includes("0 из 59") && cardsProgress[1].includes("знал 0") && state.screen === "explanation-section" && state.section === "phrases" && state.mode === "cards" && keyAfter === keyBefore,
      value: `history ${before}→${after}, ${active}, ${primary}, state=${JSON.stringify(state)}`,
    };
  });

  await evaluate("document.querySelector('.explanation-phrase-panel .explanation-primary .btn').click()");
  await sleep(500);
  await check("карточки: «Карточка 1 из 9», эталон и самооценка", async () => {
    const label = await evaluate("document.querySelector('.quiz-progress__label')?.textContent || ''");
    const situation = await evaluate("document.querySelector('.phrase-card__situation')?.textContent || ''");
    const phraseHidden = await evaluate("!document.querySelector('.phrase-card__phrase')");
    const reveal = await evaluate("!!document.querySelector('[data-action=explanation-phrase-reveal]')");
    return { ok: label === "Карточка 1 из 9" && situation.length > 10 && phraseHidden && reveal, value: `${label}, reveal=${reveal}` };
  });
  await evaluate("document.querySelector('[data-action=explanation-phrase-reveal]').click()");
  await sleep(200);
  await evaluate("document.querySelector('[data-action=explanation-phrase-known]').click()");
  await sleep(250);
  await check("карточки: «Знал» пишет cards и не трогает situations", async () => {
    const key = await evaluate("JSON.parse(localStorage.getItem('java-quiz.explanation-phrase.v2') || '{}')");
    const known = key.cards && key.cards["phrase-001"] ? key.cards["phrase-001"].known : 0;
    const situationsEmpty = await evaluate("(() => { const data = JSON.parse(localStorage.getItem('java-quiz.explanation-phrase.v2')); return !data.situations || Object.keys(data.situations).length === 0; })()");
    const warmupEmpty = await evaluate("(() => { const data = JSON.parse(localStorage.getItem('java-quiz.explanation-phrase.v2')); return !data.warmup || Object.keys(data.warmup).length === 0; })()");
    return { ok: known === 1 && situationsEmpty && warmupEmpty, value: `known=${known}, situations=${situationsEmpty}, warmup=${warmupEmpty}` };
  });
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(400);
  await evaluate("document.querySelector('[data-action=explanation-phrase-mode][data-mode=situations]').click()");
  await sleep(200);
  await evaluate("document.querySelector('.explanation-phrase-panel .explanation-primary .btn').click()");
  await sleep(500);
  await check("ситуации: «Ситуация 1 из 9» и подпись «Порция 1»", async () => {
    const label = await evaluate("document.querySelector('.quiz-progress__label')?.textContent || ''");
    const options = await evaluate("document.querySelectorAll('.explanation-phrase-session .option').length");
    const tag = await evaluate("document.querySelector('.explanation-phrase-session .question__tag')?.textContent.trim() || ''");
    const kicker = await evaluate("document.querySelector('.phrase-session__kicker')?.textContent || ''");
    const hiddenNav = await evaluate("document.getElementById('app-nav').hidden === true");
    const back = await evaluate("document.querySelector('.topbar__back-label')?.textContent || ''");
    return { ok: label === "Ситуация 1 из 9" && options === 4 && tag === "Ситуация" && kicker.includes("Порция 1") && hiddenNav && back === "Фразы · Ситуации", value: `${label}, kicker=${kicker.trim()}, back=${back.trim()}` };
  });

  await evaluate(`(async () => {
    const content = await import('/js/explanation-phrase-content.js');
    const session = document.querySelector('.explanation-phrase-session');
    const situationText = session.querySelector('.question__text')?.textContent || '';
    const entry = content.EXPLANATION_PHRASE_SITUATIONS.find((item) => item.situation === situationText);
    const phrase = entry ? content.EXPLANATION_PHRASES.find((item) => item.id === entry.phraseId) : null;
    const options = [...session.querySelectorAll('.option')];
    const target = phrase ? options.find((button) => button.querySelector('.option__text').textContent.trim() === phrase.text) : options[0];
    if (target) target.click();
    const check = document.querySelector('[data-action=explanation-phrase-check]');
    if (check && !check.disabled) check.click();
    return true;
  })()`);
  await sleep(300);
  await check("ситуации: фидбэк, запись в situations и изоляция", async () => {
    const labels = await evaluate("[...document.querySelectorAll('.explanation-phrase-session .feedback__label')].map((el) => el.textContent.trim())");
    const feedback = await evaluate("document.querySelector('.explanation-phrase-session .feedback')?.textContent || ''");
    const key = await evaluate("JSON.parse(localStorage.getItem('java-quiz.explanation-phrase.v2') || '{}')");
    const records = key.situations ? Object.keys(key.situations).length : 0;
    const termsSame = await evaluate("localStorage.getItem('java-quiz.explanation.v1') === window.__termsAfterCode");
    const codeSame = await evaluate("localStorage.getItem('java-quiz.explanation-code.v1') === window.__codeAfterCode");
    const warmupEmpty = await evaluate("(() => { const data = JSON.parse(localStorage.getItem('java-quiz.explanation-phrase.v2')); return !data.warmup || Object.keys(data.warmup).length === 0; })()");
    return {
      ok: labels.join(",") === "Фраза,Группа" && feedback.includes("Верно") && key.v === 2 && records === 1 && key.lastSetId === "phrase-set-1" && termsSame && codeSame && warmupEmpty,
      value: `v=${key.v}, situations=${records}, lastSet=${key.lastSetId}, terms=${termsSame}, code=${codeSame}`,
    };
  });

  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(400);
  await check("фразы: Escape из сессии ведёт в раздел с режимом и прогрессом", async () => {
    const section = await evaluate("!!document.querySelector('.explanation-phrase-panel')");
    const progress = await evaluate("document.querySelector('.explanation-phrase-panel .block-progress__value')?.textContent || ''");
    const active = await evaluate("document.querySelector('.explanation-phrase-panel .phrase-mode[aria-pressed=true] .phrase-mode__title')?.textContent.trim() || ''");
    const back = await evaluate("document.querySelector('.topbar__back-label')?.textContent || ''");
    return { ok: section && progress.includes("1 / 59") && active === "Ситуации" && back === "Разбор · Фразы", value: `${progress.trim()}, ${active}, back=${back.trim()}` };
  });
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(400);
  await check("фразы: hub показывает 1 из 59 · 7 порций", async () => {
    const meta = await evaluate("[...document.querySelectorAll('.section-card__meta')][2]?.textContent.trim() || ''");
    return { ok: meta.includes("1 из 59") && meta.includes("7 порций"), value: meta };
  });

  await check("разбор: другие ключи не изменились, прогресс попал в снимок", async () => {
    const same = await evaluate("window.__exBefore.filter(([key]) => key !== 'java-quiz.updated.v1').every(([key, value]) => localStorage.getItem(key) === value)");
    const snapshotSafe = await evaluate("import('/js/storage.js').then((m) => { const s = m.snapshot(); return Boolean(s.explanation && JSON.stringify(s.explanation).includes('term-')) && Boolean(s.explanationCode) && Boolean(s.explanationPhrase); })");
    return { ok: same && snapshotSafe, value: `keys=${same}, snapshot=${snapshotSafe}` };
  });

  /* ---------- Reload восстанавливает экран по history.state ---------- */
  await evaluate("location.reload()");
  await sleep(1500);
  await check("reload на hub: hub восстановлен, не главная", async () => {
    const hub = await evaluate("!!document.querySelector('.explanation-hub')");
    const home = await evaluate("!!document.querySelector('.home-hero')");
    const state = await evaluate("history.state");
    return { ok: hub && !home && state.screen === "explanation", value: `hub=${hub}, home=${home}, state=${JSON.stringify(state)}` };
  });

  await evaluate("document.querySelector('[data-action=open-explanation-section][data-section=terms]').click()");
  await sleep(400);
  await evaluate("location.reload()");
  await sleep(1500);
  await check("reload на разделе: раздел «Термины» и прогресс восстановлены", async () => {
    const section = await evaluate("!!document.querySelector('.explanation-terms-section')");
    const progress = await evaluate("document.querySelector('.explanation-terms-section .block-progress__value')?.textContent || ''");
    const state = await evaluate("history.state");
    const back = await evaluate("document.querySelector('.topbar__back-label')?.textContent || ''");
    return { ok: section && progress.includes("1 / 95") && state.section === "terms" && back === "Разбор · Термины", value: `${progress.trim()}, state=${JSON.stringify(state)}, back=${back.trim()}` };
  });

  await evaluate("document.querySelector('.explanation-terms-section .task-row').click()");
  await sleep(400);
  await evaluate("location.reload()");
  await sleep(1500);
  await check("reload на сессии терминов: сессия пересобрана", async () => {
    const label = await evaluate("document.querySelector('.quiz-progress__label')?.textContent || ''");
    const back = await evaluate("document.querySelector('.topbar__back-label')?.textContent || ''");
    const state = await evaluate("history.state");
    return { ok: label === "Термин 1 из 9" && back.includes("Термины") && state.section === "terms", value: `${label}, state=${JSON.stringify(state)}` };
  });
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(400);
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(400);

  await evaluate("document.querySelector('[data-action=open-explanation-mixed]').click()");
  await sleep(400);
  await evaluate("location.reload()");
  await sleep(1500);
  await check("reload на mixed: очередь пересобрана, счётчик 0 / 7", async () => {
    const screen = await evaluate("!!document.querySelector('.explanation-mixed-session')");
    const label = await evaluate("document.querySelector('.explanation-mixed-session .quiz-progress__label')?.textContent || ''");
    const meta = await evaluate("document.querySelector('.explanation-hero__meta')?.textContent || ''");
    const state = await evaluate("history.state");
    return { ok: screen && label === "Шаг 1 из 7" && state.screen === "explanation-mixed-session", value: `${label}, state=${JSON.stringify(state)}` };
  });
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(400);

  await evaluate("document.querySelector('[data-action=open-explanation-section][data-section=phrases]').click()");
  await sleep(400);
  await evaluate("location.reload()");
  await sleep(1500);
  await check("reload на разделе «Фразы»: режим сохранён", async () => {
    const section = await evaluate("!!document.querySelector('.explanation-phrase-panel')");
    const active = await evaluate("document.querySelector('.explanation-phrase-panel .phrase-mode[aria-pressed=true] .phrase-mode__title')?.textContent.trim() || ''");
    const state = await evaluate("history.state");
    return { ok: section && active === "Ситуации" && state.section === "phrases" && state.mode === "situations", value: `${active}, state=${JSON.stringify(state)}` };
  });
  await evaluate("document.querySelector('.explanation-phrase-panel .explanation-primary .btn').click()");
  await sleep(400);
  await evaluate("location.reload()");
  await sleep(1500);
  await check("reload на сессии фраз: «Ситуация 1 из 9» восстановлена", async () => {
    const label = await evaluate("document.querySelector('.quiz-progress__label')?.textContent || ''");
    const state = await evaluate("history.state");
    return { ok: label === "Ситуация 1 из 9" && state.section === "phrases" && state.mode === "situations", value: `${label}, state=${JSON.stringify(state)}` };
  });
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(400);
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(400);

  /* ---------- 390 и темы ---------- */
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(400);
  await check("390: hub без горизонтального скролла, док и aria-current", async () => {
    const noScroll = await evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth === false");
    const tabs = await evaluate("document.querySelectorAll('.app-nav__item').length");
    const fits = await evaluate("[...document.querySelectorAll('.app-nav__item')].every((item) => item.getBoundingClientRect().right <= document.getElementById('app-nav').getBoundingClientRect().right + 1)");
    const current = await evaluate("document.querySelector('[data-action=nav-explanation]')?.getAttribute('aria-current')");
    const cardsFit = await evaluate("[...document.querySelectorAll('.section-card')].every((el) => el.getBoundingClientRect().right <= window.innerWidth + 1)");
    return { ok: noScroll && tabs === 4 && fits && current === "page" && cardsFit, value: `scroll=${!noScroll}, tabs=${tabs}, fits=${fits}, current=${current}` };
  });

  await check("темы: light/dark переключают токены без новых цветов", async () => {
    const light = await evaluate("(document.documentElement.dataset.theme = 'light', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim())");
    const dark = await evaluate("(document.documentElement.dataset.theme = 'dark', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim())");
    await evaluate("document.documentElement.dataset.theme = 'auto'");
    return { ok: light === "#f3f1ec" && dark === "#0d0f12", value: `light=${light}, dark=${dark}` };
  });

  await evaluate("document.querySelector('[data-action=open-explanation-section][data-section=terms]').click()");
  await sleep(400);
  await check("390: раздел без горизонтального скролла и без дока", async () => {
    const noScroll = await evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth === false");
    const hidden = await evaluate("document.getElementById('app-nav').hidden === true");
    const back = await evaluate("document.querySelector('.topbar__back-label')?.textContent || ''");
    return { ok: noScroll && hidden && back === "Разбор · Термины", value: `scroll=${!noScroll}, dock=${hidden}, back=${back.trim()}` };
  });
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(300);

  /* ---------- 320 ---------- */
  await send("Emulation.setDeviceMetricsOverride", { width: 320, height: 700, deviceScaleFactor: 2, mobile: true });
  await sleep(400);
  await check("320: hub без горизонтального скролла", async () => {
    const noScroll = await evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth === false");
    const cardsFit = await evaluate("[...document.querySelectorAll('.section-card')].every((el) => el.getBoundingClientRect().right <= window.innerWidth + 1)");
    const heroFit = await evaluate("(() => { const el = document.querySelector('.explanation-hero__title'); return !!el && el.getBoundingClientRect().right <= window.innerWidth + 1; })()");
    const targets = await evaluate("[...document.querySelectorAll('.section-card')].every((el) => el.getBoundingClientRect().height >= 44)");
    return { ok: noScroll && cardsFit && heroFit && targets, value: `scroll=${!noScroll}, cards=${cardsFit}, hero=${heroFit}, targets=${targets}` };
  });

  await evaluate("document.querySelector('[data-action=open-explanation-section][data-section=phrases]').click()");
  await sleep(400);
  await check("320: раздел «Фразы» — 2 режима без скролла", async () => {
    const noScroll = await evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth === false");
    const modes = await evaluate("document.querySelectorAll('.explanation-phrase-panel .phrase-mode').length");
    const fits = await evaluate("[...document.querySelectorAll('.explanation-phrase-panel .phrase-mode')].every((el) => el.getBoundingClientRect().right <= window.innerWidth + 1)");
    const rows = await evaluate("document.querySelectorAll('.explanation-phrase-panel .task-row').length");
    return { ok: noScroll && modes === 2 && fits && rows === 0, value: `scroll=${!noScroll}, modes=${modes}, fits=${fits}, rows=${rows}` };
  });
  await evaluate("document.querySelector('[data-action=explanation-phrase-mode][data-mode=situations]').click()");
  await sleep(200);
  await evaluate("document.querySelector('.explanation-phrase-panel .explanation-primary .btn').click()");
  await sleep(400);
  await check("320: ситуация и 4 варианта без горизонтального скролла", async () => {
    const noScroll = await evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth === false");
    const hidden = await evaluate("document.getElementById('app-nav').hidden === true");
    const textFits = await evaluate("(() => { const el = document.querySelector('.explanation-phrase-session .question__text'); return !!el && el.getBoundingClientRect().right <= window.innerWidth + 1; })()");
    const optionsFit = await evaluate("[...document.querySelectorAll('.explanation-phrase-session .option')].every((el) => el.getBoundingClientRect().right <= window.innerWidth + 1)");
    return { ok: noScroll && hidden && textFits && optionsFit, value: `scroll=${!noScroll}, dock=${hidden}, fits=${textFits}/${optionsFit}` };
  });
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(300);
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(300);

  await evaluate("document.querySelector('[data-action=open-explanation-mixed]').click()");
  await sleep(400);
  await check("320: mixed без горизонтального скролла, без дока", async () => {
    const noScroll = await evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth === false");
    const hidden = await evaluate("document.getElementById('app-nav').hidden === true");
    const back = await evaluate("document.querySelector('.topbar__back-label')?.textContent || ''");
    return { ok: noScroll && hidden && back.includes("Смешанная"), value: `scroll=${!noScroll}, dock=${hidden}, back=${back.trim()}` };
  });
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(300);

  /* Возвращаем состояние «новый пользователь при открытом гейте»: чистим
     только прогресс терминов, экзамены остаются — вкладка и точка на месте. */
  await evaluate("['java-quiz.explanation.v1','java-quiz.explanation-code.v1','java-quiz.explanation-phrase.v2'].forEach((key) => localStorage.removeItem(key))");
  await evaluate("document.querySelector('[data-action=nav-home]').click()");
  await sleep(400);
  await check("разбор 320: 4 вкладки и точка «новое»", async () => {
    const noScroll = await evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth === false");
    const tabs = await evaluate("document.querySelectorAll('.app-nav__item').length");
    const fits = await evaluate("[...document.querySelectorAll('.app-nav__item')].every((item) => item.getBoundingClientRect().right <= document.getElementById('app-nav').getBoundingClientRect().right + 1)");
    const dot = await evaluate("(() => { const el = document.querySelector('[data-action=nav-explanation] .app-nav__new'); return !!el && !el.hidden && getComputedStyle(el).display !== 'none'; })()");
    const card = await evaluate("!!document.querySelector('[data-action=open-explanation]')");
    return { ok: noScroll && tabs === 4 && fits && dot && !card, value: `scroll=${!noScroll}, tabs=${tabs}, fits=${fits}, dot=${dot}, card=${card}` };
  });

  await evaluate("location.reload()");
  await sleep(1500);
  await check("разбор: перезагрузка открывает главную", () => evaluate("!!document.querySelector('.home-hero')"));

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
      const paths = ["js/screens/home.js", "js/screens/practice.js", "js/screens/block.js", "js/screens/explanation.js", "js/screens/explanation-code.js", "js/screens/explanation-phrase.js", "js/practice-blocks.js", "js/practice-state.js", "js/explanation-content.js", "js/explanation-state.js", "js/explanation-flow.js", "js/explanation-code-content.js", "js/explanation-code-state.js", "js/explanation-code-flow.js", "js/explanation-phrase-content.js", "js/explanation-phrase-state.js", "js/explanation-phrase-flow.js", "js/explanation-hub.js", "js/explanation-mixed-state.js", "js/explanation-mixed-flow.js", "js/screens/explanation-mixed.js", "js/events.js", "icons/sprite.svg"];
      const version = new URL(document.querySelector('script[type=module]').src).search;
      const urls = paths.map((path) => new URL(path + (path.endsWith(".js") ? version : ""), location.href).href);
      return Promise.all(urls.map((url) => caches.match(url).then(Boolean)));
    })()`);
    return { ok: found.every(Boolean), value: found.join(", ") };
  });

  await send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await send("Page.reload", { ignoreCache: false });
  await sleep(1500);
  await check("офлайн: страница отрисована", () => evaluate("!!document.querySelector('.home-hero')"));
  await check("офлайн: лекция открывается", async () => {
    await evaluate("document.querySelector(\".route-row[data-lecture='0']\").click()");
    await sleep(500);
    return evaluate("!!document.querySelector('.lecture-screen')");
  });
  await send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await sleep(300);

  /* ---------- Preview «Разбора» ---------- */
  await send("Page.navigate", { url: `${BASE}/?preview=phrases` });
  await sleep(1200);
  await check("preview phrases: раздел «Фразы», ситуации, preview-note и ни одного ключа", async () => {
    const section = await evaluate("!!document.querySelector('.explanation-phrase-panel')");
    const hub = await evaluate("!!document.querySelector('.explanation-hub')");
    const note = await evaluate("document.querySelector('.preview-note')?.textContent || ''");
    const active = await evaluate("document.querySelector('.explanation-phrase-panel .phrase-mode[aria-pressed=true] .phrase-mode__title')?.textContent.trim() || ''");
    const state = await evaluate("history.state");
    const key = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v2')");
    const legacy = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v1')");
    const exam = await evaluate("localStorage.getItem('java-quiz.exams.v1')");
    const dock = await evaluate("document.getElementById('app-nav').hidden === true");
    return { ok: section && !hub && note.includes("Режим просмотра") && active === "Ситуации" && state.screen === "explanation-section" && state.section === "phrases" && state.mode === "situations" && dock && key === null && legacy === null && exam === null, value: `active=${active}, state=${JSON.stringify(state)}, key=${key}, legacy=${legacy}, exams=${exam}` };
  });

  await evaluate("document.querySelector('.explanation-phrase-panel .explanation-primary .btn').click()");
  await sleep(500);
  await evaluate(`(async () => {
    const content = await import('/js/explanation-phrase-content.js');
    const session = document.querySelector('.explanation-phrase-session');
    const situationText = session.querySelector('.question__text')?.textContent || '';
    const entry = content.EXPLANATION_PHRASE_SITUATIONS.find((item) => item.situation === situationText);
    const phrase = entry ? content.EXPLANATION_PHRASES.find((item) => item.id === entry.phraseId) : null;
    const options = [...session.querySelectorAll('.option')];
    const target = phrase ? options.find((button) => button.querySelector('.option__text').textContent.trim() === phrase.text) : options[0];
    if (target) target.click();
    const check = document.querySelector('[data-action=explanation-phrase-check]');
    if (check && !check.disabled) check.click();
    return true;
  })()`);
  await sleep(300);
  await check("preview phrases: ситуация отвечена, но ключ не создан", async () => {
    const feedback = await evaluate("document.querySelector('.explanation-phrase-session .feedback')?.textContent || ''");
    const label = await evaluate("document.querySelector('.quiz-progress__label')?.textContent || ''");
    const key = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v2')");
    const legacy = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v1')");
    return { ok: feedback.includes("Верно") && label === "Ситуация 1 из 9" && key === null && legacy === null, value: `${label}, key=${key}, legacy=${legacy}` };
  });

  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(400);
  await evaluate("document.querySelector('[data-action=explanation-phrase-mode][data-mode=cards]').click()");
  await sleep(250);
  await check("preview phrases: режим «Карточки» — replaceState и без записи", async () => {
    const active = await evaluate("document.querySelector('.explanation-phrase-panel .phrase-mode[aria-pressed=true] .phrase-mode__title')?.textContent.trim() || ''");
    const state = await evaluate("history.state");
    const key = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v2')");
    const primary = await evaluate("document.querySelector('.explanation-phrase-panel .explanation-primary .btn')?.textContent.trim() || ''");
    return { ok: active === "Карточки" && state.mode === "cards" && key === null && primary === "Продолжить: Карточки", value: `${active}, state=${JSON.stringify(state)}, key=${key}` };
  });

  await evaluate("document.querySelector('.explanation-phrase-panel .explanation-primary .btn').click()");
  await sleep(400);
  await evaluate("document.querySelector('[data-action=explanation-phrase-reveal]').click()");
  await sleep(200);
  await evaluate("document.querySelector('[data-action=explanation-phrase-known]').click()");
  await sleep(250);
  await check("preview phrases: «Знал» в карточках не создаёт ключ", async () => {
    const key = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v2')");
    const legacy = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v1')");
    const label = await evaluate("document.querySelector('.quiz-progress__label')?.textContent || ''");
    return { ok: key === null && legacy === null && label === "Карточка 1 из 9", value: `${label}, key=${key}, legacy=${legacy}` };
  });
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(400);

  await evaluate("location.reload()");
  await sleep(1500);
  await check("preview phrases: reload сохраняет раздел и режим «Карточки» без записи", async () => {
    const section = await evaluate("!!document.querySelector('.explanation-phrase-panel')");
    const active = await evaluate("document.querySelector('.explanation-phrase-panel .phrase-mode[aria-pressed=true] .phrase-mode__title')?.textContent.trim() || ''");
    const state = await evaluate("history.state");
    const key = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v2')");
    const legacy = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v1')");
    return { ok: section && active === "Карточки" && state.section === "phrases" && state.mode === "cards" && key === null && legacy === null, value: `${active}, state=${JSON.stringify(state)}, key=${key}` };
  });

  await send("Page.navigate", { url: `${BASE}/?preview=razbor` });
  await sleep(1000);
  await check("preview razbor: hub без вкладок, hero «5 минут», preview-note", async () => {
    const hub = await evaluate("!!document.querySelector('.explanation-hub')");
    const tablist = await evaluate("document.querySelector('.explanation-hub [role=tablist]') !== null");
    const title = await evaluate("document.querySelector('.explanation-hero__title')?.textContent.trim() || ''");
    const note = await evaluate("document.querySelector('.preview-note')?.textContent || ''");
    const state = await evaluate("history.state");
    const key = await evaluate("localStorage.getItem('java-quiz.explanation.v1')");
    const codeKey = await evaluate("localStorage.getItem('java-quiz.explanation-code.v1')");
    const phraseKey = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v2')");
    return { ok: hub && !tablist && title === "Один план на сегодня" && note.includes("Режим просмотра") && state.screen === "explanation" && key === null && codeKey === null && phraseKey === null, value: `title=${title}, state=${JSON.stringify(state)}, keys=${key}/${codeKey}/${phraseKey}` };
  });

  await evaluate("document.querySelector('[data-action=open-explanation-mixed]').click()");
  await sleep(400);
  await evaluate(`(() => {
    for (let step = 0; step < 7; step += 1) {
      if (document.querySelector('.explanation-summary')) break;
      const skip = document.querySelector('[data-action=explanation-mixed-skip]');
      if (skip) skip.click();
      const next = document.querySelector('[data-action=explanation-mixed-next]');
      if (next) next.click();
    }
    return true;
  })()`);
  await sleep(400);
  await check("preview mixed: 7 шагов и сводка, ключей нет", async () => {
    const summary = await evaluate("document.querySelector('.explanation-summary .lecture-title')?.textContent.trim() || ''");
    const key = await evaluate("localStorage.getItem('java-quiz.explanation.v1')");
    const codeKey = await evaluate("localStorage.getItem('java-quiz.explanation-code.v1')");
    const phraseKey = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v2')");
    /* updated может быть непустым после главной (план дня пишется один раз за
       день): проверяем именно ключи «Разбора», а не общий маркер. */
    return { ok: /^Верно \d+ из 7$/.test(summary) && key === null && codeKey === null && phraseKey === null, value: `${summary}, keys=${key}/${codeKey}/${phraseKey}` };
  });

  await evaluate("[...document.querySelectorAll('.explanation-summary__actions .btn')].find((button) => button.textContent.includes('Ещё 5 минут')).click()");
  await sleep(400);
  await check("preview mixed: «Ещё 5 минут» пересобирает очередь и не пишет", async () => {
    const label = await evaluate("document.querySelector('.explanation-mixed-session .quiz-progress__label')?.textContent || ''");
    const state = await evaluate("history.state");
    const key = await evaluate("localStorage.getItem('java-quiz.explanation.v1')");
    const phraseKey = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v2')");
    return { ok: label === "Шаг 1 из 7" && state.screen === "explanation-mixed-session" && key === null && phraseKey === null, value: `${label}, state=${JSON.stringify(state)}, keys=${key}/${phraseKey}` };
  });

  await send("Page.navigate", { url: `${BASE}/?preview=code` });
  await sleep(1000);
  await check("preview code: раздел «Код», preview-note, без записи", async () => {
    const section = await evaluate("!!document.querySelector('.explanation-code-panel')");
    const note = await evaluate("document.querySelector('.preview-note')?.textContent || ''");
    const state = await evaluate("history.state");
    const progress = await evaluate("document.querySelector('.explanation-code-panel .block-progress__value')?.textContent || ''");
    const key = await evaluate("localStorage.getItem('java-quiz.explanation-code.v1')");
    const phraseKey = await evaluate("localStorage.getItem('java-quiz.explanation-phrase.v2')");
    const dock = await evaluate("document.getElementById('app-nav').hidden === true");
    return { ok: section && note.includes("Режим просмотра") && state.screen === "explanation-section" && state.section === "code" && progress.includes("0 / 15") && key === null && phraseKey === null && dock, value: `state=${JSON.stringify(state)}, ${progress.trim()}, key=${key}` };
  });

  /* #128: план из термина и кода — те же три раннера, но один финал. */
  await send("Page.navigate", { url: `${BASE}/?smoke=plan-items` });
  await sleep(900);
  await evaluate(`(() => {
    const mskDay = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
    localStorage.setItem('java-quiz.exams.v1', JSON.stringify({ 3: 80 }));
    localStorage.setItem('java-quiz.explanation-srs.v1', JSON.stringify({
      v: 1,
      terms: { 'term-001': { streak: 1, due: Date.now() - 1000, seen: 1 } },
      code: {}, phrases: {}, updatedAt: 1,
    }));
    localStorage.setItem('java-quiz.plan.v1', JSON.stringify({
      v: 1, day: mskDay, generatedAt: 1, total: 2,
      items: [
        { id: 'term:term-001', type: 'term', ref: 'term-001', title: 'Объявлять класс', status: 'pending', doneAt: null, outcome: null },
        { id: 'code:code-01', type: 'code', ref: 'code-01', title: 'Разбор кода · Q1', status: 'pending', doneAt: null, outcome: null },
      ],
      seriesCounted: false, celebrated: false, updatedAt: 1,
    }));
    localStorage.setItem('java-quiz.series.v1', JSON.stringify({ v: 1, countedDays: 0, days: {}, updatedAt: 1 }));
  })()`);
  await evaluate("location.reload()");
  await sleep(1100);
  await evaluate("document.querySelector('[data-action=plan-start]').click()");
  await sleep(600);
  await check("#128/AC-06: пункт-термин — шапка плана, SRS-сессия из одного", () =>
    evaluate(`(() => {
      const screen = document.body.dataset.screen;
      const count = document.querySelector('.plan-run__count')?.textContent.trim() || '';
      const kicker = document.querySelector('.plan-run__kicker')?.textContent.trim() || '';
      return {
        ok: screen === 'explanation-srs-session' && count === '1 / 2' && kicker === 'План дня · термин' &&
            !document.querySelector('.quiz-progress__label'),
        value: 'screen=' + screen + ', ' + count + ', ' + kicker,
      };
    })()`)
  );
  await evaluate("document.querySelector('[data-action=explanation-srs-select]').click()");
  await sleep(150);
  await evaluate("document.querySelector('[data-action=explanation-srs-check]').click()");
  await sleep(250);
  await check("#128/AC-06: после проверки — разбор, без сводки SRS", () =>
    evaluate(`(() => ({
      ok: Boolean(document.querySelector('.feedback')) && !document.querySelector('.explanation-summary') &&
          !document.querySelector('.result-screen'),
      value: 'feedback=' + Boolean(document.querySelector('.feedback')) +
          ', summary=' + Boolean(document.querySelector('.explanation-summary')),
    }))()`)
  );
  await evaluate("document.querySelector('[data-action=explanation-srs-next]').click()");
  await sleep(500);
  await check("#128/AC-07/D7: термин → код, шапка «2 / 2 · код», списка нет", () =>
    evaluate(`(() => {
      const screen = document.body.dataset.screen;
      const count = document.querySelector('.plan-run__count')?.textContent.trim() || '';
      const kicker = document.querySelector('.plan-run__kicker')?.textContent.trim() || '';
      return {
        ok: screen === 'explanation-code-session' && count === '2 / 2' && kicker === 'План дня · код' &&
            !document.querySelector('[data-action="plan-item"]'),
        value: 'screen=' + screen + ', ' + count + ', ' + kicker,
      };
    })()`)
  );
  await evaluate("document.querySelector('[data-action=explanation-code-select]').click()");
  await sleep(150);
  await evaluate("document.querySelector('[data-action=explanation-code-check]').click()");
  await sleep(250);
  await evaluate("document.querySelector('[data-action=explanation-code-next]').click()");
  await sleep(600);
  await check("#128/AC-10/AC-22: после кода — итог, лист «План выполнен» не появился", () =>
    evaluate(`(() => {
      const final = document.querySelector('[data-plan-final]');
      const text = final ? final.textContent.replace(/\\s+/g, ' ').trim() : '';
      return {
        ok: Boolean(final) && text.includes('2 / 2') && !document.querySelector('.explanation-summary') &&
            !document.querySelector('.result-screen') &&
            !document.querySelector('.modal__title') &&
            !document.querySelector('[data-action="plan-item"]'),
        value: text.slice(0, 160),
      };
    })()`)
  );
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))");
  await sleep(450);
  await check("#128/D-1: Escape на итоге → home без шита", () =>
    evaluate(`(() => ({
      ok: document.body.dataset.screen === 'home' && !document.querySelector('.modal__title') &&
          !document.querySelector('[data-plan-final]'),
      value: 'screen=' + document.body.dataset.screen + ', modal=' + Boolean(document.querySelector('.modal__title')),
    }))()`)
  );

  await send("Page.navigate", { url: `${BASE}/?start=progress&smoke=3` });
  await sleep(1200);
  await check("AC-31: start=progress — первый экран «Прогресс», не главная", () =>
    evaluate(`(() => ({
      ok: document.body.dataset.screen === 'progress' &&
          Boolean(document.querySelector('.progress-screen, .progress-stats')) &&
          !document.querySelector('.home-hero'),
      value: \`screen=\${document.body.dataset.screen}, home=\${Boolean(document.querySelector('.home-hero'))}\`
    }))()`)
  );

  /* #126: лекция 1 (id 0) — второй контентный блок теории, 8 карточек. */
  await send("Page.navigate", { url: `${BASE}/?preview=theory&lecture=0&smoke=theory-l1` });
  await sleep(1000);
  await evaluate("localStorage.clear(); location.reload()");
  await sleep(1100);
  await check("теория: лекция 1 (id 0) открывается с 8 делениями", () =>
    evaluate(`(() => {
      const kicker = document.querySelector('.theory-head__kicker')?.textContent.trim() || '';
      const count = document.querySelector('.theory-head__count')?.textContent.trim() || '';
      const steps = document.querySelectorAll('.theory-steps i').length;
      const title = document.querySelector('.theory-card__title')?.textContent.trim() || '';
      const options = document.querySelectorAll('.theory-option').length;
      const check = document.querySelector('[data-action=theory-check]');
      return {
        ok: kicker === 'Теория · лекция 1' && count === '1 / 8' && steps === 8 &&
            title === 'Процесс и программа' && options === 4 && check && check.disabled === true,
        value: \`\${kicker} · \${count} · \${steps} · \${title} · options=\${options}\`
      };
    })()`)
  );

  /* #126: bug-механика в лекции 1 — единственная карточка «найди ошибку». */
  await send("Page.navigate", { url: `${BASE}/?preview=theory&lecture=0&card=syntax&smoke=bug` });
  await sleep(1000);
  await evaluate("localStorage.clear(); location.reload()");
  await sleep(1100);
  await check("#126 bug: 5 строк, неверная строка → верная, «Дальше» появляется", () =>
    evaluate(`(async () => {
      const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const lines = () => [...document.querySelectorAll('.theory-line')];
      const pick = (n) => document.querySelector('[data-action=theory-pick][data-pick="' + n + '"]');
      const checkBtn = () => document.querySelector('[data-action=theory-check]');
      const status = () => document.querySelector('.theory-feedback__status')?.textContent.trim() || '';
      const until = async (predicate, timeout = 2500) => {
        const started = Date.now();
        while (!predicate() && Date.now() - started < timeout) await wait(50);
        return predicate();
      };
      const initial = lines().length;
      pick(2).click();
      const enabledAfterPick = await until(() => checkBtn() && !checkBtn().disabled);
      checkBtn().click();
      const wrongShown = await until(() => status() === 'Пока нет');
      const nextAfterWrong = Boolean(document.querySelector('[data-action=theory-next]'));
      await wait(400);
      pick(3).click();
      const selected3 = await until(() => pick(3)?.classList.contains('is-selected'));
      const canRetry = await until(() => checkBtn() && !checkBtn().disabled);
      if (canRetry) checkBtn().click();
      const nextShown = await until(() => Boolean(document.querySelector('[data-action=theory-next]')));
      const next = document.querySelector('[data-action=theory-next]');
      const locked = lines().every((line) => line.disabled);
      return {
        ok: initial === 5 && enabledAfterPick && wrongShown && !nextAfterWrong &&
            selected3 && canRetry && nextShown && Boolean(next) && locked,
        value: 'lines=' + initial + ', check=' + enabledAfterPick + ', wrong=' + wrongShown +
          ', selected=' + selected3 + ', retry=' + canRetry + ', next=' + Boolean(next) +
          ', locked=' + locked,
      };
    })()`)
  );

  /* #126 пакет лекций 3–4: первые карточки и gap/bug E2E. */
  await send("Page.navigate", { url: `${BASE}/?preview=theory&lecture=2&smoke=theory-l3` });
  await sleep(1500);
  await evaluate("localStorage.clear(); location.reload()");
  await sleep(1500);
  await check("теория: лекция 3 (id 2) — 7 делений и первая карточка", () =>
    evaluate(`(() => {
      const kicker = document.querySelector('.theory-head__kicker')?.textContent.trim() || '';
      const count = document.querySelector('.theory-head__count')?.textContent.trim() || '';
      const steps = document.querySelectorAll('.theory-steps i').length;
      const title = document.querySelector('.theory-card__title')?.textContent.trim() || '';
      const options = document.querySelectorAll('.theory-option').length;
      const check = document.querySelector('[data-action=theory-check]');
      return {
        ok: kicker === 'Теория · лекция 3' && count === '1 / 7' && steps === 7 &&
            title === 'Переменная как ячейка памяти' && options === 4 && check && check.disabled === true,
        value: \`\${kicker} · \${count} · \${steps} · \${title} · options=\${options}\`
      };
    })()`)
  );

  await send("Page.navigate", { url: `${BASE}/?preview=theory&lecture=2&card=integer-types&smoke=gap` });
  await sleep(1500);
  await evaluate("localStorage.clear(); location.reload()");
  await sleep(1500);
  await evaluate("document.querySelector('.theory-option[data-pick=\"0\"]')?.click()");
  await sleep(120);
  await evaluate("document.querySelector('[data-action=theory-check]')?.click()");
  await sleep(300);
  await check("#126 gap E2E: integer-types — L, «Верно», вставка в код", () =>
    evaluate(`(() => {
      const status = document.querySelector('.theory-feedback__status')?.textContent.trim() || '';
      const gap = document.querySelector('.theory-gap')?.textContent.trim() || '';
      const filled = document.querySelector('.theory-gap')?.classList.contains('is-filled');
      const next = document.querySelector('[data-action=theory-next]');
      return { ok: status === 'Верно' && gap === 'L' && filled && Boolean(next), value: \`\${status} · \${gap} · filled=\${filled}\` };
    })()`)
  );

  await send("Page.navigate", { url: `${BASE}/?preview=theory&lecture=3&smoke=theory-l4` });
  await sleep(1500);
  await evaluate("localStorage.clear(); location.reload()");
  await sleep(1500);
  await check("теория: лекция 4 (id 3) — 8 делений и первая карточка", () =>
    evaluate(`(() => {
      const kicker = document.querySelector('.theory-head__kicker')?.textContent.trim() || '';
      const count = document.querySelector('.theory-head__count')?.textContent.trim() || '';
      const steps = document.querySelectorAll('.theory-steps i').length;
      const title = document.querySelector('.theory-card__title')?.textContent.trim() || '';
      const options = document.querySelectorAll('.theory-option').length;
      const check = document.querySelector('[data-action=theory-check]');
      return {
        ok: kicker === 'Теория · лекция 4' && count === '1 / 8' && steps === 8 &&
            title === 'Класс как шаблон' && options === 4 && check && check.disabled === true,
        value: \`\${kicker} · \${count} · \${steps} · \${title} · options=\${options}\`
      };
    })()`)
  );

  await send("Page.navigate", { url: `${BASE}/?preview=theory&lecture=3&card=scope&smoke=bug2` });
  await sleep(1500);
  await evaluate("localStorage.clear(); location.reload()");
  await sleep(1500);
  await evaluate("document.querySelector('.theory-line[data-pick=\"6\"]')?.click()");
  await sleep(120);
  await evaluate("document.querySelector('[data-action=theory-check]')?.click()");
  await sleep(300);
  await check("#126 bug E2E: scope — 8 строк, строка 6 верная", () =>
    evaluate(`(() => {
      const lines = document.querySelectorAll('.theory-line').length;
      const status = document.querySelector('.theory-feedback__status')?.textContent.trim() || '';
      const correct = document.querySelectorAll('.theory-line.is-correct').length;
      const next = document.querySelector('[data-action=theory-next]');
      return { ok: lines === 8 && status === 'Верно' && correct === 1 && Boolean(next), value: \`lines=\${lines}, \${status}, correct=\${correct}\` };
    })()`)
  );

  /* #126 пакет лекций 5–6: первые карточки и gap E2E. */
  await send("Page.navigate", { url: `${BASE}/?preview=theory&lecture=4&smoke=theory-l5` });
  await sleep(1500);
  await evaluate("localStorage.clear(); location.reload()");
  await sleep(1500);
  await check("теория: лекция 5 (id 4) — 12 делений и первая карточка", () =>
    evaluate(`(() => {
      const kicker = document.querySelector('.theory-head__kicker')?.textContent.trim() || '';
      const count = document.querySelector('.theory-head__count')?.textContent.trim() || '';
      const steps = document.querySelectorAll('.theory-steps i').length;
      const title = document.querySelector('.theory-card__title')?.textContent.trim() || '';
      const options = document.querySelectorAll('.theory-option').length;
      const check = document.querySelector('[data-action=theory-check]');
      return {
        ok: kicker === 'Теория · лекция 5' && count === '1 / 12' && steps === 12 &&
            title === 'Класс и объект' && options === 4 && check && check.disabled === true,
        value: \`\${kicker} · \${count} · \${steps} · \${title} · options=\${options}\`
      };
    })()`)
  );

  await send("Page.navigate", { url: `${BASE}/?preview=theory&lecture=4&card=objects-new&smoke=gap2` });
  await sleep(1500);
  await evaluate("localStorage.clear(); location.reload()");
  await sleep(1500);
  await evaluate("document.querySelector('.theory-option[data-pick=\"0\"]')?.click()");
  await sleep(120);
  await evaluate("document.querySelector('[data-action=theory-check]')?.click()");
  await sleep(300);
  await check("#126 gap E2E: objects-new — new, «Верно», вставка в код", () =>
    evaluate(`(() => {
      const status = document.querySelector('.theory-feedback__status')?.textContent.trim() || '';
      const gap = document.querySelector('.theory-gap')?.textContent.trim() || '';
      const filled = document.querySelector('.theory-gap')?.classList.contains('is-filled');
      const next = document.querySelector('[data-action=theory-next]');
      return { ok: status === 'Верно' && gap === 'new' && filled && Boolean(next), value: \`\${status} · \${gap} · filled=\${filled}\` };
    })()`)
  );

  await send("Page.navigate", { url: `${BASE}/?preview=theory&lecture=5&smoke=theory-l6` });
  await sleep(1500);
  await evaluate("localStorage.clear(); location.reload()");
  await sleep(1500);
  await check("теория: лекция 6 (id 5) — 11 делений и первая карточка", () =>
    evaluate(`(() => {
      const kicker = document.querySelector('.theory-head__kicker')?.textContent.trim() || '';
      const count = document.querySelector('.theory-head__count')?.textContent.trim() || '';
      const steps = document.querySelectorAll('.theory-steps i').length;
      const title = document.querySelector('.theory-card__title')?.textContent.trim() || '';
      const options = document.querySelectorAll('.theory-option').length;
      const check = document.querySelector('[data-action=theory-check]');
      return {
        ok: kicker === 'Теория · лекция 6' && count === '1 / 11' && steps === 11 &&
            title === 'Три разных вопроса' && options === 4 && check && check.disabled === true,
        value: \`\${kicker} · \${count} · \${steps} · \${title} · options=\${options}\`
      };
    })()`)
  );

  const lastTheory = await evaluate(`(async () => {
    const { THEORY } = await import('/js/theory-cards.js');
    const { LECTURES } = await import('/js/lectures.js');
    const ids = Object.keys(THEORY).map(Number);
    const id = ids[ids.length - 1];
    const lecture = LECTURES.find((item) => item.id === id);
    const cards = THEORY[id].cards;
    return { id, count: cards.length, title: lecture?.summary?.[0]?.heading || '' };
  })()`);
  await send("Page.navigate", { url: `${BASE}/?preview=theory&lecture=${lastTheory.id}&smoke=theory-last` });
  await sleep(1500);
  await evaluate("localStorage.clear(); location.reload()");
  await sleep(1500);
  await check("теория: последняя лекция с теорией — деления и первая карточка из данных", () =>
    evaluate(`(() => {
      const kicker = document.querySelector('.theory-head__kicker')?.textContent.trim() || '';
      const count = document.querySelector('.theory-head__count')?.textContent.trim() || '';
      const steps = document.querySelectorAll('.theory-steps i').length;
      const title = document.querySelector('.theory-card__title')?.textContent.trim() || '';
      const options = document.querySelectorAll('.theory-option').length;
      const check = document.querySelector('[data-action=theory-check]');
      const expected = ${JSON.stringify(lastTheory)};
      return {
        ok: kicker === 'Теория · лекция ' + (expected.id + 1) && count === '1 / ' + expected.count &&
            steps === expected.count && title === expected.title && options >= 2 && check && check.disabled === true,
        value: \`\${kicker} · \${count} · \${steps} · \${title} · options=\${options}\`
      };
    })()`)
  );

  /* #126: теория — превью-хук, обязательная проверка, лестница, read-гейт,
     справка, reload в середине и 320. */
  await send("Page.navigate", { url: `${BASE}/?preview=theory&lecture=1&smoke=theory` });
  await sleep(1200);
  await evaluate(`(() => {
    localStorage.clear();
    localStorage.setItem('java-quiz.schema.v1', '4');
    localStorage.setItem('java-quiz.v1', JSON.stringify({ topics: { tools: { best: 80, attempts: 1 } }, attempts: 1, correct: 1 }));
    location.reload();
  })()`);
  await sleep(1200);

  await check("теория: композиция B, 9 делений и выбор без проверки", () =>
    evaluate(`(() => {
      const screen = document.querySelector('.theory-screen');
      const kicker = document.querySelector('.theory-head__kicker')?.textContent.trim() || '';
      const count = document.querySelector('.theory-head__count')?.textContent.trim() || '';
      const steps = document.querySelectorAll('.theory-steps i').length;
      const title = document.querySelector('.theory-card__title')?.textContent.trim() || '';
      const options = document.querySelectorAll('.theory-option').length;
      const check = document.querySelector('[data-action=theory-check]');
      const next = document.querySelector('[data-action=theory-next]');
      const readAll = document.querySelector('.theory-card [data-action=theory-read]')?.textContent.trim() || '';
      return {
        ok: Boolean(screen) && kicker === 'Теория · лекция 2' && count === '1 / 9' && steps === 9 &&
            title === 'Появление и цель' && options === 3 && check && check.disabled === true && !next &&
            readAll.includes('Читать всю теорию'),
        value: \`\${kicker} · \${count} · \${steps} · \${title} · options=\${options} · check=\${Boolean(check)} · next=\${Boolean(next)} · \${readAll}\`
      };
    })()`)
  );

  await evaluate("document.querySelector('.theory-option[data-pick=\"0\"]')?.click()");
  await sleep(150);
  await evaluate("document.querySelector('[data-action=theory-check]')?.click()");
  await sleep(300);
  await check("теория: верный ответ на первой карточке — «Верно» и «Дальше»", () =>
    evaluate(`(() => {
      const status = document.querySelector('.theory-feedback__status')?.textContent.trim() || '';
      const next = document.querySelector('[data-action=theory-next]');
      return { ok: status === 'Верно' && Boolean(next), value: \`\${status}, next=\${Boolean(next)}\` };
    })()`)
  );
  await evaluate("document.querySelector('[data-action=theory-next]')?.click()");
  await sleep(300);

  await check("теория: до ответа «Проверить» disabled", () =>
    evaluate(`(() => {
      const count = document.querySelector('.theory-head__count')?.textContent.trim() || '';
      const title = document.querySelector('.theory-card__title')?.textContent.trim() || '';
      const button = document.querySelector('[data-action=theory-check]');
      const done = document.querySelectorAll('.theory-steps i.is-done').length;
      return {
        ok: count === '2 / 9' && title === 'Принцип WORA' && button && button.disabled === true && done === 1,
        value: \`\${count}, \${title}, disabled=\${button ? button.disabled : '—'}, done=\${done}\`
      };
    })()`)
  );

  await evaluate("document.querySelector('.theory-option[data-pick=\"1\"]')?.click()");
  await sleep(150);
  await check("теория: выбор варианта включает «Проверить»", () =>
    evaluate(`(() => {
      const button = document.querySelector('[data-action=theory-check]');
      const picked = document.querySelector('.theory-option.is-selected');
      return { ok: Boolean(button) && button.disabled === false && Boolean(picked), value: \`disabled=\${button ? button.disabled : '—'}, picked=\${Boolean(picked)}\` };
    })()`)
  );
  await evaluate("document.querySelector('[data-action=theory-check]')?.click()");
  await sleep(300);
  await check("теория: 1-я ошибка — «Пока нет», подсказка 1 из 2", () =>
    evaluate(`(() => {
      const status = document.querySelector('.theory-feedback__status')?.textContent.trim() || '';
      const hint = document.querySelector('.theory-hint__label')?.textContent.trim() || '';
      const check = document.querySelector('[data-action=theory-check]')?.textContent.trim() || '';
      return { ok: status === 'Пока нет' && hint === 'подсказка 1 из 2' && check === 'Проверить ещё', value: \`\${status} · \${hint} · \${check}\` };
    })()`)
  );

  await evaluate("document.querySelector('.theory-option[data-pick=\"1\"]')?.click()");
  await sleep(120);
  await evaluate("document.querySelector('[data-action=theory-check]')?.click()");
  await sleep(300);
  await check("теория: 2-я ошибка — подсказка 2 из 2 и сужение", () =>
    evaluate(`(() => {
      const hint = document.querySelector('.theory-hint__label')?.textContent.trim() || '';
      const dimmed = document.querySelectorAll('.theory-option.is-dimmed').length;
      const note = document.querySelector('.theory-feedback')?.textContent || '';
      return { ok: hint === 'подсказка 2 из 2' && dimmed >= 1 && note.includes('Сузили выбор'), value: \`\${hint}, dimmed=\${dimmed}\` };
    })()`)
  );

  await evaluate("document.querySelector('.theory-option[data-pick=\"1\"]')?.click()");
  await sleep(120);
  await evaluate("document.querySelector('[data-action=theory-check]')?.click()");
  await sleep(300);
  await check("теория: 3-я ошибка — «Разбор», верный ответ, «Дальше»", () =>
    evaluate(`(() => {
      const status = document.querySelector('.theory-feedback__status')?.textContent.trim() || '';
      const quote = document.querySelector('.theory-feedback__quote')?.textContent.trim() || '';
      const next = document.querySelector('[data-action=theory-next]')?.textContent.trim() || '';
      const disabled = [...document.querySelectorAll('.theory-option')].every((button) => button.disabled);
      return { ok: status === 'Разбор' && quote.includes('Один байт-код') && next === 'Дальше' && disabled, value: \`\${status} · \${quote.slice(0, 32)} · \${next} · disabled=\${disabled}\` };
    })()`)
  );
  await evaluate("document.querySelector('[data-action=theory-next]')?.click()");
  await sleep(300);

  await evaluate("document.querySelector('.theory-option[data-pick=\"0\"]')?.click()");
  await sleep(120);
  await evaluate("document.querySelector('[data-action=theory-check]')?.click()");
  await sleep(300);
  await check("теория: код-пропуск void — верный ответ и вставка в код", () =>
    evaluate(`(() => {
      const title = document.querySelector('.theory-card__title')?.textContent.trim() || '';
      const status = document.querySelector('.theory-feedback__status')?.textContent.trim() || '';
      const gap = document.querySelector('.theory-gap')?.textContent.trim() || '';
      const filled = document.querySelector('.theory-gap')?.classList.contains('is-filled');
      return { ok: title === 'Путь к байт-коду' && status === 'Верно' && gap === 'void' && filled, value: \`\${title} · \${status} · gap=\${gap} · filled=\${filled}\` };
    })()`)
  );
  await evaluate("document.querySelector('[data-action=theory-next]')?.click()");
  await sleep(450);

  await check("теория: read-only карточка — маркер, «Дальше», без проверки", () =>
    evaluate(`(() => {
      const title = document.querySelector('.theory-card__title')?.textContent.trim() || '';
      const tag = document.querySelector('.theory-tag')?.textContent.trim().toLowerCase() || '';
      const next = document.querySelector('[data-action=theory-next]')?.textContent.trim() || '';
      const check = document.querySelector('[data-action=theory-check]');
      return { ok: title === 'Интерпретация и JIT' && tag === 'без проверки' && next === 'Дальше' && !check, value: \`\${title} · \${tag} · \${next}\` };
    })()`)
  );
  await evaluate("document.querySelector('[data-action=theory-next]')?.click()");
  await sleep(300);

  const theoryAnswer = async (pick) => {
    await evaluate(`document.querySelector('.theory-option[data-pick="${pick}"]')?.click()`);
    await sleep(120);
    await evaluate("document.querySelector('[data-action=theory-check]')?.click()");
    await sleep(300);
    await evaluate("document.querySelector('[data-action=theory-next]')?.click()");
    await sleep(300);
  };
  await theoryAnswer(0); // JVM, JRE и JDK
  await theoryAnswer(1); // Статическая типизация
  await theoryAnswer(0); // Строгая типизация: output 53
  await theoryAnswer(0); // Память и безопасность

  await check("теория: перед финалом read ещё не стоит, read-only идёт последней", () =>
    evaluate(`(() => {
      const read = localStorage.getItem('java-quiz.lectures.v1');
      const title = document.querySelector('.theory-card__title')?.textContent.trim() || '';
      const next = document.querySelector('[data-action=theory-next]')?.textContent.trim() || '';
      return { ok: !read && title === 'Стили программирования' && next === 'Завершить', value: \`read=\${read}, \${title}, \${next}\` };
    })()`)
  );

  await sleep(400);
  await evaluate("document.querySelector('[data-action=theory-next]')?.click()");
  await sleep(400);
  await check("теория: финал — 9/9, 6 с первой попытки, 1 с разбором, read поставлен", () =>
    evaluate(`(() => {
      const read = localStorage.getItem('java-quiz.lectures.v1');
      const stats = [...document.querySelectorAll('.theory-finish__stat b')].map((b) => b.textContent.trim());
      const title = document.querySelector('.theory-finish__title')?.textContent.trim() || '';
      const theory = JSON.parse(localStorage.getItem('java-quiz.theory.v1') || '{}');
      const origin = theory.cards && theory.cards['java-origin'];
      const styles = theory.cards && theory.cards['java-styles'];
      const wora = theory.cards && theory.cards['java-wora'];
      return {
        ok: read && JSON.parse(read)['1'] && title === 'Теория пройдена' && stats[0] === '9 / 9' && stats[1] === '6' && stats[2] === '1' &&
            origin && origin.ok === 1 && styles && styles.readOnly === true && wora && wora.revealed === true && wora.bad === 3,
        value: \`read=\${Boolean(read && JSON.parse(read)['1'])}, \${title}, stats=\${stats.join('/')}\`
      };
    })()`)
  );

  await evaluate("document.querySelector('[data-action=theory-read]')?.click()");
  await sleep(400);
  await check("теория: «Читать всю теорию» — summary без «Я прочитал», с «К теории»", () =>
    evaluate(`(() => {
      const summary = Boolean(document.querySelector('.summary-screen'));
      const toTheory = document.querySelector('[data-action=open-theory]')?.textContent.trim() || '';
      const mark = Boolean(document.querySelector('[data-action=mark-lecture-read]'));
      return { ok: summary && toTheory === 'Вернуться к теории' && !mark, value: \`summary=\${summary}, cta=\${toTheory}, mark=\${mark}\` };
    })()`)
  );
  await evaluate("document.querySelector('[data-action=open-theory]')?.click()");
  await sleep(450);
  await check("теория: справка возвращает в финал с сохранённой позицией", () =>
    evaluate(`(() => {
      const finish = Boolean(document.querySelector('.theory-screen--finish'));
      const title = document.querySelector('.theory-finish__title')?.textContent.trim() || '';
      return { ok: finish && title === 'Теория пройдена', value: \`finish=\${finish}, title=\${title}\` };
    })()`)
  );

  /* Reload в середине: done сохранён, незавершённая попытка — нет. */
  await send("Page.navigate", { url: `${BASE}/?preview=theory&lecture=1&smoke=reload` });
  await sleep(900);
  await evaluate(`(() => {
    localStorage.clear();
    localStorage.setItem('java-quiz.schema.v1', '4');
    localStorage.setItem('java-quiz.v1', JSON.stringify({ topics: { tools: { best: 80, attempts: 1 } }, attempts: 1, correct: 1 }));
    location.reload();
  })()`);
  await sleep(1100);
  await evaluate("document.querySelector('.theory-option[data-pick=\"0\"]')?.click()");
  await sleep(120);
  await evaluate("document.querySelector('[data-action=theory-check]')?.click()");
  await sleep(250);
  await evaluate("document.querySelector('[data-action=theory-next]')?.click()");
  await sleep(300);
  await evaluate("document.querySelector('.theory-option[data-pick=\"2\"]')?.click()");
  await sleep(150);
  await evaluate("location.reload()");
  await sleep(1100);
  await check("теория: reload в середине — та же карточка, ответ не сохранён", () =>
    evaluate(`(() => {
      const title = document.querySelector('.theory-card__title')?.textContent.trim() || '';
      const count = document.querySelector('.theory-head__count')?.textContent.trim() || '';
      const selected = document.querySelector('.theory-option.is-selected');
      const button = document.querySelector('[data-action=theory-check]');
      const read = localStorage.getItem('java-quiz.lectures.v1');
      return {
        ok: title === 'Принцип WORA' && count === '2 / 9' && !selected && button && button.disabled === true && !read,
        value: \`\${title}, \${count}, selected=\${Boolean(selected)}, read=\${read}\`
      };
    })()`)
  );

  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(300);
  await check("теория: выход — S4 «Прогресс сохранён: 1 из 9», «Продолжить»", () =>
    evaluate(`(() => {
      const title = document.querySelector('.modal__title')?.textContent.trim() || '';
      const text = document.querySelector('.modal__text')?.textContent.trim() || '';
      const actions = [...document.querySelectorAll('.modal__action')].map((b) => b.textContent.trim());
      return { ok: title === 'Выйти из теории?' && text.includes('1 из 9') && actions.includes('Продолжить') && actions.includes('Выйти'), value: \`\${title} · \${text} · \${actions.join('/')}\` };
    })()`)
  );
  await evaluate("[...document.querySelectorAll('.modal__action')].find((b) => b.textContent.trim() === 'Продолжить')?.click()");
  await sleep(250);
  await check("теория: «Продолжить» закрывает S4 и оставляет карточку", () =>
    evaluate(`(() => ({ ok: !document.querySelector('.modal__title') && document.body.dataset.screen === 'theory' && (document.querySelector('.theory-card__title')?.textContent.trim() || '') === 'Принцип WORA', value: \`modal=\${Boolean(document.querySelector('.modal__title'))}, screen=\${document.body.dataset.screen}\` }))()`)
  );

  /* Вход с лекции: карточка «Теория» вместо «Конспект». */
  await send("Page.navigate", { url: `${BASE}/?smoke=theory-entry` });
  await sleep(900);
  await evaluate("document.querySelector('.route-row[data-lecture=\"1\"]')?.click()");
  await sleep(400);
  await check("теория: вход с лекции — карточка «теория», N / M и «Продолжить»", () =>
    evaluate(`(() => {
      const card = document.querySelector('.lec-card--summary');
      const kicker = card?.querySelector('.lec-card__kicker')?.textContent.trim() || '';
      const status = card?.querySelector('.lec-card__status')?.textContent.trim() || '';
      const cta = card?.querySelector('[data-action=open-theory]')?.textContent.trim() || '';
      const readAll = card?.querySelector('[data-action=open-summary]')?.textContent.trim() || '';
      return { ok: Boolean(card) && kicker === 'теория' && status === '1 / 9' && cta === 'Продолжить теорию →' && readAll.includes('Читать всю теорию'), value: \`\${kicker} · \${status} · \${cta}\` };
    })()`)
  );
  await evaluate("document.querySelector('.lec-card--summary [data-action=open-theory]')?.click()");
  await sleep(450);
  await check("теория: CTA лекции продолжает с первой незакрытой", () =>
    evaluate(`(() => {
      const count = document.querySelector('.theory-head__count')?.textContent.trim() || '';
      const title = document.querySelector('.theory-card__title')?.textContent.trim() || '';
      return { ok: count === '2 / 9' && title === 'Принцип WORA', value: \`\${count} · \${title}\` };
    })()`)
  );

  /* 320: код-пропуск без горизонтального скролла. */
  await send("Emulation.setDeviceMetricsOverride", { width: 320, height: 900, deviceScaleFactor: 2, mobile: true });
  await send("Page.navigate", { url: `${BASE}/?preview=theory&lecture=1&card=bytecode-path&smoke=320` });
  await sleep(1000);
  await check("теория 320: нет горизонтального скролла, варианты 56 px, код переносится", () =>
    evaluate(`(() => {
      const overflow = document.documentElement.scrollWidth - window.innerWidth;
      const option = document.querySelector('.theory-option');
      const code = document.querySelector('.theory-code');
      const optionH = option ? Math.round(option.getBoundingClientRect().height) : 0;
      const white = code ? getComputedStyle(code).whiteSpace : '';
      return { ok: overflow <= 1 && optionH >= 56 && white === 'pre-wrap', value: \`overflow=\${overflow}, option=\${optionH}, white=\${white}\` };
    })()`)
  );
  await send("Emulation.setDeviceMetricsOverride", { width: 1100, height: 1400, deviceScaleFactor: 1, mobile: false });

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

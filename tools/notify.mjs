#!/usr/bin/env node
/**
 * Уведомление владельцу в Telegram через воркер.
 *
 *   node tools/notify.mjs "Текст сообщения"
 *   node tools/notify.mjs --file /tmp/report.txt
 *
 * Ключ берётся из `.chrome-tmp/notify.key` (локально, в git не попадает)
 * или из переменной окружения NOTIFY_KEY. Ключ не печатается.
 *
 * Код выхода: 0 — отправлено, 1 — ошибка (нет ключа, сеть, отказ воркера).
 */

import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const KEY_FILE = resolve(ROOT, ".chrome-tmp/notify.key");
const ENDPOINT = process.env.NOTIFY_URL || "https://java-quiz-sync.u-vouba.workers.dev/api/telegram/notify";

const readKey = () => {
  if (process.env.NOTIFY_KEY) return process.env.NOTIFY_KEY.trim();
  if (existsSync(KEY_FILE)) return readFileSync(KEY_FILE, "utf8").trim();
  return "";
};

const args = process.argv.slice(2);
let text = "";

if (args[0] === "--file") {
  const path = args[1];
  if (!path || !existsSync(path)) {
    console.error("notify: нет файла", path || "(путь не указан)");
    process.exit(1);
  }
  text = readFileSync(path, "utf8").trim();
} else {
  text = args.join(" ").trim();
}

if (!text) {
  console.error('notify: пустой текст. Пример: node tools/notify.mjs "Релиз 0.190 в проде"');
  process.exit(1);
}

const key = readKey();
if (!key) {
  console.error(
    "notify: нет ключа. Положи его в .chrome-tmp/notify.key (одна строка, без пробелов) " +
      "или задай NOTIFY_KEY в окружении."
  );
  process.exit(1);
}

try {
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Notify-Key": key,
    },
    body: JSON.stringify({ text }),
    signal: AbortSignal.timeout(20000),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ok !== true) {
    console.error("notify: воркер отказал", response.status, data.error || "");
    process.exit(1);
  }
  console.log("notify: отправлено");
} catch (error) {
  console.error("notify: сеть или таймаут —", error.message);
  process.exit(1);
}

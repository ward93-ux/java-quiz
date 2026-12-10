#!/usr/bin/env node
/* Проверка галереи дизайн-системы: каждый класс из docs/design.html должен
   существовать в css/styles.css или в разметке js/** / index.html.
   Каркас галереи (.ds-*) исключён: это её собственная обвязка.

   Запуск: node tools/design-check.mjs
   Код возврата: 0 — выдуманных классов нет, 1 — есть. */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const GALLERY = path.join(ROOT, "docs", "design.html");
const CSS = path.join(ROOT, "css", "styles.css");
const INDEX = path.join(ROOT, "index.html");
const JS_DIR = path.join(ROOT, "js");

const read = (file) => fs.readFileSync(file, "utf8");

const walkJs = (dir, out = []) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules" || entry.name === "vendor") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkJs(full, out);
    else if (entry.name.endsWith(".js")) out.push(full);
  }
  return out;
};

if (!fs.existsSync(GALLERY) || !fs.existsSync(CSS)) {
  console.error("design-check: не найден docs/design.html или css/styles.css");
  process.exit(1);
}

const css = read(CSS);
const gallery = read(GALLERY);
const appSources = [INDEX, ...walkJs(JS_DIR)].map(read).join("\n");

/* Классы, объявленные в CSS-селекторах. */
const cssClasses = new Set([...css.matchAll(/\.([a-zA-Z_][a-zA-Z0-9_-]*)/g)].map((m) => m[1]));

/* Классы, реально встречающиеся в разметке приложения (class=, className, classList). */
const appClasses = new Set();
for (const match of appSources.matchAll(/(?:class|className)\s*=\s*(?:"([^"]*)"|`([^`]*)`|'([^']*)')/g)) {
  const value = match[1] ?? match[2] ?? match[3] ?? "";
  for (const token of value.split(/\s+/)) if (token && !token.includes("$")) appClasses.add(token);
}
for (const match of appSources.matchAll(/classList\.(?:add|remove|toggle|replace)\(([^)]*)\)/g)) {
  for (const str of match[1].matchAll(/["'`]([^"'`]+)["'`]/g)) {
    for (const token of str[1].split(/\s+/)) if (token && !token.includes("$")) appClasses.add(token);
  }
}

const galleryClasses = new Set();
for (const match of gallery.matchAll(/class="([^"]*)"/g)) {
  for (const token of match[1].split(/\s+/)) if (token) galleryClasses.add(token);
}

const isChrome = (name) => name === "ds" || name.startsWith("ds-");
const component = [...galleryClasses].filter((name) => !isChrome(name));
const invented = component.filter((name) => !cssClasses.has(name) && !appClasses.has(name));

if (invented.length) {
  console.error(`design-check: выдуманные классы (${invented.length}): ${invented.join(", ")}`);
  process.exit(1);
}

console.log(
  `design-check: OK — ${galleryClasses.size} классов в галерее, ` +
    `${component.length} компонентных, выдуманных 0.`
);

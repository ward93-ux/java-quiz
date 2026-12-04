/* Отдельный релиз админки: не трогает версию приложения, Service Worker и
   app-ассеты. Меняет только ?v=admin-N у admin.css/admin.js, коммитит admin/
   и пушит. Запуск: node tools/admin-release.mjs "сообщение" */

import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const htmlPath = join(ROOT, "admin/index.html");
const message = process.argv[2] || "admin: обновление доски";

let html = readFileSync(htmlPath, "utf8");
const match = html.match(/admin\.(?:css|js)\?v=admin-(\d+)/);
const current = match ? Number(match[1]) : 0;
const next = current + 1;
html = html.replace(/(admin\.css\?v=admin-)\d+/g, `$1${next}`);
html = html.replace(/(admin\.js\?v=admin-)\d+/g, `$1${next}`);
writeFileSync(htmlPath, html);

const run = (command) => execSync(command, { cwd: ROOT, stdio: "inherit" });
run("node .agents/skills/unprompted/scripts/slop-audit.mjs --strict index.html css/styles.css >/dev/null");
run(`git add admin`);
run(`git commit -q -m ${JSON.stringify(message)}`);
run("git pull --rebase");
run("git push");
console.log(`\nАдминка admin-${next} запушена. Версия приложения не менялась.`);

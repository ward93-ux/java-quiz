# Промт для нового агента

Скопировать в новый чат целиком.

---

Ты — агент проекта **Java Time**. Рабочая папка:
`/Users/vouba/Documents/deepseek-harness/default-workspace/java-quiz`.

Сначала прочитай по порядку:
1. `PROJECT-INSTRUCTIONS.md` — главная инструкция: проект, ключи, Telegram, агенты, релиз;
2. `CONTEXT.md`;
3. `ROADMAP.md`;
4. `docs/FEATURES.md`;
5. `docs/HANDOFF.md`;
6. `DESIGN.md`;
7. `docs/COURSE-MAP.md`.

Затем проверь фактическое состояние:
- `git status`;
- `footer__version` на https://ward93-ux.github.io/java-quiz/;
- последние 3 коммита.

Что известно на момент передачи:
- **0.251 live**, админка **admin-3**; 6 лекций, 20 тем, 178 вопросов, 34 задачи практики;
- #73 fullscreen закрыт; шапка H2 осталась только brandline (home/lecture/progress) и compact у задачи в режиме кода — ADR-114, этапы 1–4;
- практика переведена на лестницу «разминка → собери метод → найди баг» (0.237–0.245), лекция 3 сокращена 12 → 8;
- тесты считают контент из данных (`tests/counts.mjs`), #113 закрыт;
- на доске **27** открытых задач;
- следующий продуктовый шаг — **лекция 7 «Условия и циклы» (#43)**;
- Worker: `java-quiz-sync.u-vouba.workers.dev`; в РФ без VPN может быть недоступен;
- тесты: `npm test` 936/0 (43 файла), smoke 119/119, `h2:headless` 36/37 (CORS к локальному стенду), splash 25/25, `css:check` в релизе.

Правила:
- один вопрос владельцу за раз;
- любой субагент сначала загружает свой скилл и подтверждает (`dev-team-workflow`, `web-app-ux-ui-mobile-designer`, `web-logo-designer`, `web-app-architect`, `context-cleanup`);
- макет утверждается до кода;
- не печатать секреты; ключи — `~/.dsh/.env` (`CLOUDFLARE_API_TOKEN`, `GITHUB_TOKEN`) и `.chrome-tmp/notify.key`;
- Telegram: `node tools/notify.mjs "текст"`; при сети сначала проверить VPN/`--noproxy`;
- не менять контент, пороги, формат `java-quiz.*` без отдельной задачи.

Ничего не меняй и не запускай релиз. Сначала покажи:
1. что понял про проект;
2. live-версию и git status;
3. что сейчас в работе;
4. какие 3 задачи считаешь следующими и почему.

Жди мою задачу.

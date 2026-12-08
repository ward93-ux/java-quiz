# Fullscreen hybrid prototypes (#73)

Три самостоятельные гибридные раскладки управления на home. Все — рабочие HTML с интерактивом и состояниями. Приложение не менялось: `js/`, `css/styles.css`, `index.html`, тесты и Worker не тронуты.

## Файлы

- `hybrid-1.html` — «Маяк»: правая вертикальная рейка (тема/облако сверху, «Свернуть» внизу).
- `hybrid-2.html` — «Пульт в hero»: тема/облако/«Свернуть» в 44 px-строке внутри hero.
- `hybrid-3.html` — «Разнесённый статус»: тема/облако в скроллящейся строке, «Свернуть» внизу справа.
- `index.html` — презентация: измерения, три варианта, 320-риски, рекомендация.
- `prototype.css`, `prototype.js` — общие стили и интерактив.
- PNG: `hybrid-{1,2,3}-dark-430.png`, `hybrid-{1,2,3}-dark-320.png`, `hybrid-{1,2,3}-light-390.png`; `splash-*`; `task-*`.

## База

- iPhone 14 Pro Max 430×932; safe top 59 / bottom 34; Telegram floating controls 46; fullscreen free zone 105.
- Home / lecture / progress: нашей шапки нет, content 105.
- Task / editor / quiz: компактная шапка 44 (back, title, «Условие»), content 149.
- Знак C «Курсор» без плитки: `#f89820` dark, `#b45309` light.
- Нижний док остаётся в home; в task/quiz скрыт.
- Тема/облако/exit — только на home/lecture/progress; в task/quiz — back/title/«Условие».
- Без «⋯». «Свернуть» = exitFullscreen → expanded, не закрытие Mini App; при `support=0` кнопка скрыта.

## Измерения

| | Current | Hybrid | Gain |
|---|---|---|---|
| Home / lecture / progress | 168 px | 105 px | **+63 px** |
| Task / editor / quiz | 168 px | 149 px | **+19 px** (+9 vs safe-header 158) |
| Compact task header | 53 px | 44 px | +9 px |

105 = 59 safe + 46 TG. 168 = 59 + 56 TG expanded + 53 наша шапка. 149 = 105 + 44 compact. У всех трёх одинаковые 105/149; разница — композиция, ширина и доступность.

## Что проверено

- Splash: logo C, `Java Time`, `время / практиковать`, `> java --time`; start/slow >600/disappear; reduced motion; один раз за launch/reload.
- Тема auto/light/dark; 5 статусов облака (synced/saving/offline/error/initial); облако — точка.
- Enter/exit fullscreen; «Свернуть» → expanded, приложение остаётся; «Развернуть» в expanded-шапке.
- Home ↔ lecture/task; task back/«Условие» (bottom sheet); quiz options; progress.
- 430×932, 320 floor, light 390 sanity; tap ≥44; без горизонтального скролла.
- Task compact 44: title truncate на 320, «Условие» 44, editor без overflow.

## Риски 320

- **H1**: контент 252 px; длинные route-title переносятся; рейка конкурирует с правой колонкой статусов.
- **H2**: полная ширина, но hero-строка с 3 кнопками плотная; controls уходят при скролле; exit не в thumb zone.
- **H3**: нижний exit конфликтует с правым статусом практики, доком и тостом; клавиатура редактора.

## Рекомендация

**H2 «Пульт в hero»**: полные +63 px на home, +19 px на task, полная ширина на 430/320, нет постоянной рейки и нижнего перекрытия. Плата — controls скроллятся с hero; настройки нужны редко. H1 — если controls обязаны быть всегда; H3 — если exit важнее настроек и готовы к нижнему конфликту.

## Запуск

Открыть `hybrid-1.html`, `hybrid-2.html`, `hybrid-3.html` или `index.html`. Параметры для скриншотов: `?size=320`, `?theme=light&size=390`, `?screen=task`, `?splash=start|slow`, `?cloud=saving`, `?support=0`.

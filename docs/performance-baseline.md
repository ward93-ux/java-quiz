# TTI baseline — #111

Дата: 2026-12-07  
Версия: **0.223**  
Замер: `npm run perf:baseline`

## Методика

- живой URL: https://ward93-ux.github.io/java-quiz/
- холодный кеш, новый профиль Chrome
- Headless Chrome, мобильный viewport **390×844**, DPR 3
- сеть **Fast 3G**: latency 150 мс, 1.6 Мбит/с вниз, 750 Кбит/с вверх
- CPU **4× slowdown**
- «App ready» — появление `.home-hero` после загрузки; это proxy TTI, а не Lighthouse TTI

## Результат

Два прогона:

| Метрика | Прогон 1 | Прогон 2 |
|---|---:|---:|
| App ready (proxy TTI) | 4721 мс | 5722 мс |
| FCP | 2904 мс | 3512 мс |
| DOMContentLoaded | 4676 мс | 5671 мс |
| DOM interactive | 2907 мс | 3518 мс |
| Load | 4681 мс | 5676 мс |
| Requests | 66 | 66 |
| Transfer | 314 КБ | 314 КБ |
| Encoded | 294 КБ | 294 КБ |
| Long tasks | 1 / 52 мс | 1 / 59 мс |

Разброс — сетевой шум GitHub Pages/CDN. Даже лучший прогон **в 2.3 раза выше бюджета 2 с**.

## Что грузится на главной

63 JS-модуля, среди них:

| Модуль | Transfer |
|---|---:|
| `data.js` | ~33 КБ |
| `vendor/telegram-web-app.js` | ~19 КБ |
| `app.js` | ~13 КБ |
| `storage.js` | ~13 КБ |
| `task-editor.js` | ~12 КБ |
| `screens/task-session.js` | ~10 КБ |
| `lectures.js` | ~8 КБ |
| `practice-state.js` | ~8 КБ |
| `events.js` | ~7 КБ |
| `explanation-*` | ~6 + 5.7 КБ |
| `practice-hub.js` | ~6.5 КБ |

Главная получает весь контент и почти все экраны, хотя для первого экрана нужны только названия лекций, счётчики и прогресc.

## Вывод

**Lazy-load нужен.** Основная проблема — не один длинный JS-таск (long task всего 52–59 мс), а **66 запросов и большой статический граф модулей** на throttled mobile.

Бюджет: **App ready ≤ 2000 мс** на этой методике.

## План #111

1. Вынести лёгкий manifest лекций: названия, количество тем/вопросов, без полного банка.
2. Главная не должна импортировать `data.js`, `lectures.js`, `practice` и `explanation`.
3. Контент лекции и вопросы — динамический импорт при открытии лекции/квиза.
4. «Разбор», task-editor и админку — грузить только при входе.
5. Service worker: ядро — precache, лекции/модули — runtime cache; offline не ломать.
6. Повторить `npm run perf:baseline`, цель — ≤ 2000 мс.

## Что не делать

- не переходить на Vite/TS;
- не резать контент вслепую;
- не ломать офлайн и Telegram WebView;
- не оптимизировать до замера — baseline уже есть.

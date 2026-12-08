# #73 Fullscreen — decision record

**Статус:** research завершён, **SPEC_FINAL**, код не начинался. Ждём решение владельца.
**Дата:** 2026-12-08. **База:** 0.229. **Research:** [telegram-fullscreen-research.md](telegram-fullscreen-research.md).

## Что уже решено research

- Fullscreen — это Bot API 8.0+, нужен `requestFullscreen()` + guard `isVersionAtLeast('8.0')`.
- Вход — только по явной кнопке, без auto-request.
- `contentSafeAreaInset` **складывается** с `safeAreaInset`; `max()` и 56 px — неверно.
- Старые клиенты должны сохранить текущий низ и поведение.
- `css:check` baseline переснят на 0.229: 28 расхождений drift 0.228 закрыты.
- Скептик: **SPEC_FINAL**, блокирующих дефектов research нет.

## Варианты

| | A — шапка остаётся | B — chrome-less | Гибрид |
|---|---|---|---|
| Выигрыш | ≈10 px (2–18) | ≈63 px | 63 px на home/lecture, меньше на задаче |
| Наша шапка | остаётся | скрыта | скрывается только без контекстных действий |
| Логотип | остаётся | убрать из fullscreen; Telegram уже показывает имя | убрать в chrome-less экранах |
| Тема | остаётся в шапке | переносится в плавающее меню «⋯» | в меню только там, где шапки нет |
| Облако | остаётся | статус-точка в «⋯» + toast/offline-bar | так же |
| Выход | наша шапка/back | плавающая «Выйти» | «Выйти» на chrome-less, back на задаче |
| Риск | мало выигрыша | новый паттерн, 320/редактор | сложнее состояние, но сохраняет контекст |

## Что нужно от владельца

1. **A / B / гибрид**.
2. Если B: подтвердить перенос темы/облака в меню «⋯» и удаление логотипа из fullscreen.
3. Один лог с iPhone/Android: `platform`, `version`, `isFullscreen`, `safeAreaInset`, `contentSafeAreaInset`, `viewportStableHeight` в expanded и fullscreen — для приёмки.

## Макеты

- 390×844: [A/B](../mockups/fullscreen-ab/index.html), [PNG](../mockups/fullscreen-ab/ab.png)
- 430×932 iPhone 14 Pro Max: [A/B](../mockups/fullscreen-ab-430/index.html), [PNG](../mockups/fullscreen-ab-430/ab-430.png)

## Что не делать до решения

- не писать `requestFullscreen` в код;
- не менять topbar/theme/cloud;
- не переснимать baseline повторно;
- не обещать «вернуть 150 px».

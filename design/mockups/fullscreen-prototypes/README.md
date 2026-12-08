# H2 «Пульт в hero» — финальная доработка

H2 принят. Здесь только H2: кнопки, анимация темы, размеры. Splash — отдельная задача логотипного дизайнера (`splash-1/2/3.html` оставлены как референс, в презентацию H2 не входят). Приложение не менялось.

## Файлы

- `hybrid-2.html` — H2, выбранный вариант B (36 px visual, 44 hit), тема/облако/«Свернуть» в hero.
- `hybrid-2-buttons-a.html` — A: 44 px visual, 44 hit.
- `hybrid-2-buttons-b.html` — B: 36 px visual, 44 hit (тот же H2).
- `hybrid-2-buttons-c.html` — C: 32 px quiet, без круга, 44 hit.
- `index.html` — презентация только H2.
- `prototype.css`, `prototype.js` — общие.
- PNG: `hybrid-2-*`, `hybrid-2-buttons-a/c-*`, `task-*`.

## Кнопки

| | A | B (выбран) | C |
|---|---|---|---|
| Visual | 44 | 36 | 32 |
| Hit | 44 | 44 | 44 |
| Подача | круг | круг | quiet, без круга |
| 320 hero | тесно | ок | просторно |
| Заметность | высокая | средняя | низкая |

B — компромисс: меньше визуально, но сохраняет affordance и 44 tap. A — если кнопки должны быть заметнее; C — если нужен самый тихий вид.

## Тема

- Три иконки auto/light/dark лежат стопкой; смена — cross-fade **150 мс**.
- Цвета интерфейса переходят 180 мс.
- `prefers-reduced-motion: reduce` — без переходов, мгновенная смена.
- `data-pref` на кнопке; `aria-label` «тема: …».

## Измерения

| | Current | H2 | Gain |
|---|---|---|---|
| Home / lecture | 168 | 105 | **+63** |
| Task / editor | 168 | 149 | **+19** (+9 vs safe-header 158) |
| Compact header | 53 | 44 | +9 |

## 320 / риски

- Hero-панель: 3 кнопки 36 + hit 44 влезают; label «УПРАВЛЕНИЕ» + 3 кнопки в одной строке — плотно.
- Тема/облако/exit при скролле уезжают с hero; выход не в thumb zone.
- Task: compact 44, title truncate; editor и клавиатуру проверять на устройстве.
- C 32 quiet визуально слабее; B — компромисс.

## Что проверено

- 430×932 / 320 / light 390; tap 44; без горизонтального скролла.
- Тема auto/light/dark; cloud synced/saving/offline/error/initial; «Свернуть» = exitFullscreen → expanded, не закрытие.
- Task back/«Условие»; editor; quiz compact.
- Splash не входит в H2: отдельная задача; файлы `splash-1/2/3.html` не трогались после передачи.

## Рекомендация

**B · 36 px visual / 44 hit.** Тема — cross-fade 150 мс, reduced motion off. Splash — вне этой презентации.

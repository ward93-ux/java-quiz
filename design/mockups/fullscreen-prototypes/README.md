# H2 C — финальный кластер

H2 принят; владелец выбрал **C**: 32 px визуально, 44 hit, quiet без круга. Иконки — наши из `icons/sprite.svg`: theme auto/light/dark (cross-fade 150 мс), cloud 5 состояний. Splash — отдельная задача, в H2 не входит; `splash-1/2/3.html` не трогались.

## Файлы

- `hybrid-2.html` — финальный H2 C.
- `hybrid-2-buttons-a/b/c.html` — предыдущие варианты (A 44, B 36, C 32) для истории.
- `index.html` — презентация H2 C: до/после, иконки, тема, task, 320.
- PNG: `hybrid-2-*` (после C), `h2-c-before-*` (до), `task-*`.

## Кластер

- Label «УПРАВЛЕНИЕ»: min-height 44, по центру с иконками.
- Три hit-box по 44; visual 32; иконки по центру.
- Gaps 8 / 8 / 8; на 320 label + 3×44 + 2×8 = 230 px в 296.
- Theme: 3 иконки стопкой, cross-fade 150 мс; reduced motion — без.
- Cloud: 5 иконок (synced/saving/offline/error/initial) + цвет состояния; без отдельной точки.
- «Свернуть» = exitFullscreen → expanded; без «⋯».

## Измерения

| | Current | H2 | Gain |
|---|---|---|---|
| Home / lecture | 168 | 105 | **+63** |
| Task / editor | 168 | 149 | **+19** (+9 vs 158) |

## До / после

- **До:** label и иконки на разных осях; gaps/визуальные размеры не приведены к сетке; одна иконка темы/облака.
- **После:** label 44, hit 44, visual 32, gaps 8; theme 3, cloud 5; 430 и 320 проверены.

## Риски 320

- Кластер 230 px — плотно, но без overflow.
- Theme/cloud/exit уезжают с hero при скролле.
- Quiet C слабее по affordance; task title truncate; клавиатуру проверять на устройстве.

## Splash

Не входит. Владелец выбрал «Ось»; splash-файлы оставлены отдельному логотипному дизайнеру. В этой презентации splash нет.

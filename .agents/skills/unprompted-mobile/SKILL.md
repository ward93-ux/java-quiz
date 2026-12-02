---
name: unprompted-mobile
version: 3.2.0
license: MIT
description: >-
  Responsive mobile reflow, breakpoint choreography, touch target sizing,
  overflow prevention, and small-screen data density rules. Load whenever
  building responsive pages, navigation bars, dashboards, tables, or forms.
compatibility: [windows, macos, linux]
metadata:
  author: mocasus
  category: responsive
  repository: https://github.com/mocasus/unprompted
  openclaw:
    emoji: "📱"
---

# unprompted-mobile — Responsive Reflow & Touch Ergonomics

Extends core rules `U-11`, `U-24`, and `U-25`. Desktop screens shrunk onto a `375px` phone with clipped headlines, horizontal page scroll, and `24px` buttons are a classic AI blind spot.

---

## 1. Zero Unintended Horizontal Scroll (`U-11`)

- Every layout must adapt cleanly down to **`320px` CSS width** without causing `document.documentElement.scrollWidth > window.innerWidth`.
- Always apply `min-width: 0` (`minmax(0, 1fr)` in CSS Grid, `min-w-0` in Flex/Grid children) around code blocks, URLs, long identifiers, and charts so intrinsic content never blows out its parent track.
- Fluid display sizing (`clamp(2.1rem, 1.6rem + 3vw, 4.1rem)`) prevents long words from clipping off the right viewport edge on narrow screens.

---

## 2. Touch Target & Spacing Ergonomics (`U-24`)

- Every interactive tap target (menu triggers, icon buttons, pagination links, filter pills, checkboxes, close buttons) must provide at least **`44x44 CSS px`** of clickable hit area (`min-height: 44px; min-width: 44px` or invisible pseudo-element hit expansion), separated by at least `8px` from adjacent actions.
- Set form control font size to **`>= 16px` (`1rem`)** on mobile viewports so iOS Safari does not trigger jarring auto-zoom on input focus.
- Use `100dvh` (dynamic viewport height) instead of `100vh` for full-height mobile drawers and hero shells so mobile browser address bars never clip bottom primary buttons, and respect `env(safe-area-inset-bottom)`.

---

## 3. Data Tables, Dashboards & Navigation Reflow (`U-25`)

Never squeeze a 6-column desktop table or 5-item horizontal toolbar into unreadable `9px` columns on mobile:
1. **Tables -> Structured Ledger Cards or Bounded Scroll**:
   - When `<= 4` key attributes matter per row, transform rows below `640px` into compact stacked ledger items (primary identifier + right-aligned tabular metric on top, secondary metadata underneath).
   - When exact cross-row column comparison is essential, wrap the `<table>` inside an explicit `overflow-x: auto` container with a sticky first column—never let the whole page scroll horizontally.
2. **Multi-Column Grids**:
   - Collapse `7fr/5fr` asymmetric splits and 3-column hairline matrices cleanly to `1fr` single-column stacks below `840px`, re-ordering visual proofs only when reading logic demands it.
3. **Charts & KPI Strips**:
   - Replace wide multi-axis desktop charts on phone viewports with single-column stacked bars, compact sparklines, or 2-up metric cells with `tabular-nums`.

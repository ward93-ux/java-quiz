# AGENTS.md — Unprompted Web Design Operating Rules

Whenever creating, styling, refactoring, or reviewing any website, landing page, web application, component library, or CSS/Tailwind stylesheet in this workspace, strictly follow the **Unprompted Craft Protocol**.

## 1. Core Mandate: Never Ship "Prompted" UI
Your output must look human-directed, intentional, and typographically disciplined—never generated from a generic LLM template.

### Strictly Banned Patterns (Zero Tolerance)
- **Color & Surface Clichés**:
  - Never default to indigo/violet/purple/pink gradients (`from-indigo-500 via-purple-500 to-pink-500`, `#6366f1`, `#8b5cf6`, `#a855f7`).
  - Never scatter glowing decorative blur orbs (`blur-3xl rounded-full opacity-30 absolute`) behind heroes or sections.
  - Never apply rainbow gradient text (`bg-clip-text text-transparent bg-gradient-to-r`) to headings.
  - Never stack gratuitous `backdrop-blur` glassmorphism across every surface or drown dark mode in muddy `#0f172a` slate soup.
- **Structural & Layout Clichés**:
  - Never build the cookie-cutter AI landing page: `[✨ Sparkle Pill Badge] -> [Centered Gradient H1] -> [2 Centered Buttons] -> [3 Identical Rounded-2xl Icon-in-Circle Cards]`.
  - Never trap every paragraph, metric, or list item inside uniform `rounded-2xl shadow-lg p-6` card boxes ("card prison"). Use whitespace, `1px` hairline dividers, typographic hierarchy, and open layout zones.
- **Typography Clichés**:
  - Never pair uncalibrated `Inter`/`Roboto` for both display and body with uniform `font-semibold`.
  - Never render large display headings (`>= 2.25rem` / `text-4xl+`) without tight optical tracking (`-0.025em` to `-0.04em` / `tracking-tight` or `tracking-tighter`) and tight line-height (`1.0` to `1.12`).
  - Never allow long-form body copy wider than `65ch–68ch`, and never omit `tabular-nums` (`font-variant-numeric: tabular-nums`) on metrics, pricing, timestamps, or tables.
- **Motion Clichés**:
  - Never use `transition-all` (explicitly transition `transform`, `opacity`, `background-color`, or `border-color`).
  - Never apply rubbery `hover:scale-105` or `hover:scale-110` bounce to cards. Always honor `@media (prefers-reduced-motion: reduce)`.
- **Copywriting & Content Clichés**:
  - Banned phrases: *"Supercharge your..."*, *"Unlock the power of..."*, *"Seamlessly integrate"*, *"Revolutionize"*, *"Elevate your..."*, *"Next-generation"*, *"Cutting-edge"*, *"Game-changing"*, *"✨ Introducing"*.
  - Banned filler: emoji bullet spam (`🚀`, `⚡`, `🔒`, `🔥`), `"Lorem ipsum"`, fake `"Trusted by 10,000+ teams"` claims, and `"Acme Corp"` / `"John Doe"` placeholders. Write concrete, specific, domain-authentic copy.

## 2. Mandatory Execution Workflow
1. **Commit to Aesthetic Direction**: Define domain mood, surface polarity (warm tinted paper light vs architectural obsidian/mineral dark), 1 dominant neutral family + 1 sharp purposeful accent, and a deliberate font pairing before writing markup.
2. **Establish Semantic Tokens First**: Define CSS custom properties (`--bg-canvas`, `--bg-surface`, `--fg-primary`, `--fg-muted`, `--border-hairline`, `--accent`, fluid `clamp()` type steps, and easing curves) before building components.
3. **Vary Spatial Rhythm**: Alternate asymmetric 2-column splits (e.g., `7fr / 5fr`), full-bleed product/editorial frames, shared-hairline architectural matrices, and clean specification rows.
4. **Verify with `slop-audit`**: If `skills/unprompted/scripts/slop-audit.mjs` or `.agents/skills/unprompted/scripts/slop-audit.mjs` is present, run it with `node` against your modified frontend files and fix all reported issues before completing the task.

#!/usr/bin/env node
/**
 * unprompted-direction — Art-Directed Archetype Engine, Validator & Extractor
 * Ships 6 contrast-verified web design archetypes (`atelier`, `ledger`, `press`,
 * `instrument`, `nordic`, `brutalist`), plus DESIGN.md validation & extraction.
 * Repository: https://github.com/mocasus/unprompted
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { evaluatePair, parseHex, relativeLuminance, rgbToHsl } from "../../unprompted-a11y/scripts/contrast-check.mjs";

export const DESIGN_ARCHETYPES = {
  atelier: {
    label: "Atelier — Warm Craft & Storefront",
    bestFor: "E-commerce, independent studios, hospitality, D2C physical goods, culinary & lifestyle",
    referenceWorld: "Tactile travertine showroom, uncoated cotton stock & warm natural daylight",
    polarity: "Warm Alabaster Light",
    density: "Spacious Tactile",
    tokens: {
      "--bg-canvas": "#f6f3ec",
      "--bg-surface": "#fcfbf8",
      "--bg-subtle": "#ebe6dc",
      "--fg-primary": "#1c1917",
      "--fg-secondary": "#4f4943",
      "--fg-muted": "#6b645c",
      "--border-hairline": "rgba(28, 25, 23, 0.12)",
      "--accent": "#a83e1f",
      "--accent-fg": "#fcfbf8"
    },
    fonts: {
      display: '"Newsreader", "Instrument Serif", Georgia, serif',
      sans: '"Plus Jakarta Sans", system-ui, sans-serif',
      mono: '"JetBrains Mono", ui-monospace, monospace'
    },
    motif: "Editorial product photography paired with structured provenance & specification rows",
    radii: "4px buttons, 8px media frames, concentric nested radii"
  },
  ledger: {
    label: "Ledger — Institutional Fintech & B2B SaaS",
    bestFor: "Fintech, treasury, billing, B2B operations, analytics, enterprise workflows",
    referenceWorld: "Swiss central-bank statement & high-precision accounting ledger",
    polarity: "Crisp Mineral Light",
    density: "Balanced High-Clarity",
    tokens: {
      "--bg-canvas": "#f5f7f6",
      "--bg-surface": "#ffffff",
      "--bg-subtle": "#eaeeec",
      "--fg-primary": "#0f1915",
      "--fg-secondary": "#3e4d46",
      "--fg-muted": "#596861",
      "--border-hairline": "rgba(15, 25, 21, 0.11)",
      "--accent": "#14533d",
      "--accent-fg": "#ffffff"
    },
    fonts: {
      display: '"Plus Jakarta Sans", "Inter Tight", system-ui, sans-serif',
      sans: '"Inter", system-ui, sans-serif',
      mono: '"IBM Plex Mono", "JetBrains Mono", ui-monospace, monospace'
    },
    motif: "Multi-currency KPI header + clean horizontal approval/transaction tables with tabular-nums",
    radii: "6px controls, 8px sheets, 1px hairline borders over heavy shadows"
  },
  press: {
    label: "Press — Editorial Publication & Research",
    bestFor: "Technical journals, AI/research labs, documentation, essays, long-form media",
    referenceWorld: "Print monograph, academic journal masthead & footnote margin rail",
    polarity: "Newsprint Cream Light",
    density: "Editorial Reading Cadence",
    tokens: {
      "--bg-canvas": "#faf7f2",
      "--bg-surface": "#ffffff",
      "--bg-subtle": "#f0ebe1",
      "--fg-primary": "#161615",
      "--fg-secondary": "#464440",
      "--fg-muted": "#66635d",
      "--border-hairline": "rgba(22, 22, 21, 0.13)",
      "--accent": "#9f1239",
      "--accent-fg": "#ffffff"
    },
    fonts: {
      display: '"Instrument Serif", "Playfair Display", Georgia, serif',
      sans: '"Inter", system-ui, sans-serif',
      mono: '"JetBrains Mono", ui-monospace, monospace'
    },
    motif: "Masthead rule + 62ch essay column paired with side-rail citations and table of contents",
    radii: "2px sharp rules, 4px code blocks"
  },
  instrument: {
    label: "Instrument — Obsidian Hardware & DevTools",
    bestFor: "Developer CLIs, observability, cloud infrastructure, audio/video creative tools",
    referenceWorld: "Anodized aluminum hardware console & calibrated phosphor display",
    polarity: "Architectural Obsidian Dark",
    density: "High-Density Operational",
    tokens: {
      "--bg-canvas": "#101012",
      "--bg-surface": "#18181b",
      "--bg-subtle": "#222226",
      "--fg-primary": "#f4f4f5",
      "--fg-secondary": "#b4b4bc",
      "--fg-muted": "#8e8e98",
      "--border-hairline": "rgba(244, 244, 245, 0.11)",
      "--accent": "#f59e0b",
      "--accent-fg": "#101012"
    },
    fonts: {
      display: '"Space Grotesk", "Plus Jakarta Sans", system-ui, sans-serif',
      sans: '"Inter", system-ui, sans-serif',
      mono: '"JetBrains Mono", "Fira Code", ui-monospace, monospace'
    },
    motif: "Workspace-first split pane + monochrome telemetry bars and keyboard-shortcut affordances",
    radii: "4px controls, 6px panels"
  },
  nordic: {
    label: "Nordic — Quiet Consumer & Workspace",
    bestFor: "Productivity apps, scheduling, health, collaborative docs, calm SaaS",
    referenceWorld: "Matte ceramic architectural model & overcast Nordic daylight",
    polarity: "Limestone Cool Light",
    density: "Airy & Calm",
    tokens: {
      "--bg-canvas": "#f4f5f7",
      "--bg-surface": "#ffffff",
      "--bg-subtle": "#e8eaee",
      "--fg-primary": "#11141a",
      "--fg-secondary": "#454b54",
      "--fg-muted": "#5c6470",
      "--border-hairline": "rgba(17, 20, 26, 0.10)",
      "--accent": "#1d4ed8",
      "--accent-fg": "#ffffff"
    },
    fonts: {
      display: '"Plus Jakarta Sans", system-ui, sans-serif',
      sans: '"Inter", system-ui, sans-serif',
      mono: '"JetBrains Mono", ui-monospace, monospace'
    },
    motif: "Generous negative space + single focal task canvas with restrained secondary chrome",
    radii: "6px controls, 10px workspace cards"
  },
  brutalist: {
    label: "Brutalist — Raw Swiss Structural Grid",
    bestFor: "Design engineering studios, architecture portfolios, developer launches, cultural events",
    referenceWorld: "1960s Basel poster grid & exposed concrete gallery signage",
    polarity: "Stark Chalk & Pure Carbon",
    density: " Crisp Exposed Grid",
    tokens: {
      "--bg-canvas": "#f2f2ef",
      "--bg-surface": "#fafaf8",
      "--bg-subtle": "#e4e4df",
      "--fg-primary": "#111111",
      "--fg-secondary": "#383838",
      "--fg-muted": "#575757",
      "--border-hairline": "rgba(17, 17, 17, 0.22)",
      "--accent": "#c2410c",
      "--accent-fg": "#ffffff"
    },
    fonts: {
      display: '"Archivo", "Space Grotesk", system-ui, sans-serif',
      sans: '"IBM Plex Sans", "Inter", system-ui, sans-serif',
      mono: '"IBM Plex Mono", ui-monospace, monospace'
    },
    motif: "Visible 1px full-bleed structural grid lines, oversized typographic scale, zero drop shadows",
    radii: "0px sharp corners across all surfaces and buttons"
  }
};

const PRESET_ALIASES = {
  "editorial-paper": "atelier",
  "obsidian-terminal": "instrument",
  "swiss-mineral": "ledger",
  "industrial-cobalt": "nordic"
};

// Backwards-compatible export for MCP server & tests
export const DESIGN_PRESETS = DESIGN_ARCHETYPES;

export function resolveArchetypeKey(key = "atelier") {
  const normalized = String(key).trim().toLowerCase();
  return PRESET_ALIASES[normalized] || normalized;
}

const REQUIRED_SECTIONS = [
  "Aesthetic Point of View",
  "Color Tokens",
  "Typography",
  "Spatial Grid",
  "Motion",
  "Anti-Patterns"
];

export function renderDesignMd({ projectName = "Project", presetKey = "atelier", customOverrides = {} }) {
  const resolvedKey = resolveArchetypeKey(presetKey);
  const preset = DESIGN_ARCHETYPES[resolvedKey];
  if (!preset) {
    throw new Error(
      `Unknown archetype "${presetKey}". Available: ${Object.keys(DESIGN_ARCHETYPES).join(", ")}`
    );
  }

  const t = { ...preset.tokens, ...(customOverrides.tokens || {}) };
  const f = { ...preset.fonts, ...(customOverrides.fonts || {}) };

  return `# DESIGN.md — ${projectName}

## 1. Aesthetic Point of View
- **Archetype**: ${preset.label} (\`${resolvedKey}\`)
- **Domain Fit**: ${preset.bestFor}
- **Reference World**: ${preset.referenceWorld}
- **Surface Polarity**: ${preset.polarity}
- **Density**: ${preset.density}

## 2. Color Tokens (90% Neutral / 10% Accent)
- \`--bg-canvas\`: \`${t["--bg-canvas"]}\` — Primary page background
- \`--bg-surface\`: \`${t["--bg-surface"]}\` — Elevated panels and sheets
- \`--bg-subtle\`: \`${t["--bg-subtle"]}\` — Hover rows and recessed wells
- \`--fg-primary\`: \`${t["--fg-primary"]}\` — Primary ink (>= 7:1 AAA contrast on canvas)
- \`--fg-secondary\`: \`${t["--fg-secondary"]}\` — Supporting prose (>= 4.5:1 AA contrast on canvas)
- \`--fg-muted\`: \`${t["--fg-muted"]}\` — Metadata and captions (>= 4.5:1 AA contrast on canvas)
- \`--border-hairline\`: \`${t["--border-hairline"]}\` — 1px structural dividers
- \`--accent\`: \`${t["--accent"]}\` — Single deliberate primary signal hue (<= 10% viewport)
- \`--accent-fg\`: \`${t["--accent-fg"]}\` — Foreground ink on \`--accent\` (>= 4.5:1 AA contrast)

## 3. Typography & Optical Rules
- **Display Font**: \`${f.display}\` — \`line-height: 1.04\`, \`letter-spacing: -0.03em\`, \`text-wrap: balance\`
- **Body / UI Font**: \`${f.sans}\` — \`max-width: 64ch\`, \`line-height: 1.6\`, \`text-wrap: pretty\`
- **Monospace Font**: \`${f.mono}\` — \`tabular-nums\` on all prices, metrics, timestamps, and tables

## 4. Spatial Grid & Geometry
- **Max Container**: \`76rem\` (\`1216px\`) with \`clamp(1.25rem, 3.5vw, 3rem)\` horizontal gutter
- **Primary Layout Motif**: ${preset.motif}
- **Corner Radius Scale**: ${preset.radii}

## 5. Motion & Affordances
- **Curve & Timing**: \`cubic-bezier(0.22, 1, 0.36, 1)\` — \`150ms\` micro-feedback, \`220ms\` panels
- **Interactive States**: Explicit property transitions only (never \`transition-all\`), \`translateY(1px)\` active press, \`2px\` offset \`:focus-visible\` ring, and \`@media (prefers-reduced-motion: reduce)\`

## 6. Anti-Patterns Specific to This Brand
- Never introduce indigo/purple/pink neon gradients, rainbow clipped headings, or floating \`blur-3xl\` orbs.
- Never scatter decorative 4-point AI sparkle SVGs, tinted icon-box badges, or candy-colored ring gauges.
- Never fabricate unverified social proof, ROI multipliers, or placeholder \`Lorem ipsum\` copy.
`;
}

export function renderTokensCssFromPreset(presetKey = "atelier", { format = "css" } = {}) {
  const resolvedKey = resolveArchetypeKey(presetKey);
  const preset = DESIGN_ARCHETYPES[resolvedKey];
  if (!preset) {
    throw new Error(`Unknown archetype "${presetKey}".`);
  }
  const t = preset.tokens;
  const f = preset.fonts;
  const radiusValue = resolvedKey === "brutalist" ? "0rem" : resolvedKey === "press" ? "0.25rem" : "0.5rem";

  if (format === "tailwind") {
    return `/* Generated by /unprompted (${preset.label} · Tailwind CSS v4) */
@import "tailwindcss";

@theme {
  --color-canvas: ${t["--bg-canvas"]};
  --color-surface: ${t["--bg-surface"]};
  --color-subtle: ${t["--bg-subtle"]};
  --color-ink: ${t["--fg-primary"]};
  --color-ink-secondary: ${t["--fg-secondary"]};
  --color-ink-muted: ${t["--fg-muted"]};
  --color-hairline: ${t["--border-hairline"]};
  --color-accent: ${t["--accent"]};
  --color-accent-fg: ${t["--accent-fg"]};

  --font-display: ${f.display};
  --font-sans: ${f.sans};
  --font-mono: ${f.mono};

  --radius-sm: calc(${radiusValue} * 0.5);
  --radius-md: ${radiusValue};
  --ease-out-quart: cubic-bezier(0.22, 1, 0.36, 1);
}
`;
  }

  if (format === "shadcn") {
    return `/* Generated by /unprompted (${preset.label} · shadcn/ui WCAG 2.2 Theme) */
:root {
  --background: ${t["--bg-canvas"]};
  --foreground: ${t["--fg-primary"]};
  --card: ${t["--bg-surface"]};
  --card-foreground: ${t["--fg-primary"]};
  --popover: ${t["--bg-surface"]};
  --popover-foreground: ${t["--fg-primary"]};
  --primary: ${t["--accent"]};
  --primary-foreground: ${t["--accent-fg"]};
  --secondary: ${t["--bg-subtle"]};
  --secondary-foreground: ${t["--fg-primary"]};
  --muted: ${t["--bg-subtle"]};
  --muted-foreground: ${t["--fg-muted"]};
  --accent: ${t["--bg-subtle"]};
  --accent-foreground: ${t["--fg-primary"]};
  --border: ${t["--border-hairline"]};
  --input: ${t["--border-hairline"]};
  --ring: ${t["--accent"]};
  --radius: ${radiusValue};

  --font-display: ${f.display};
  --font-sans: ${f.sans};
  --font-mono: ${f.mono};
}
`;
  }

  return `/* Generated by /unprompted (${preset.label}) */
:root {
  --bg-canvas: ${t["--bg-canvas"]};
  --bg-surface: ${t["--bg-surface"]};
  --bg-subtle: ${t["--bg-subtle"]};
  --fg-primary: ${t["--fg-primary"]};
  --fg-secondary: ${t["--fg-secondary"]};
  --fg-muted: ${t["--fg-muted"]};
  --border-hairline: ${t["--border-hairline"]};
  --accent: ${t["--accent"]};
  --accent-fg: ${t["--accent-fg"]};

  --font-display: ${f.display};
  --font-sans: ${f.sans};
  --font-mono: ${f.mono};

  --ease-out-quart: cubic-bezier(0.22, 1, 0.36, 1);
  --duration-fast: 150ms;
  --duration-base: 220ms;
}
`;
}

export function validateDesignMd(content) {
  const missingSections = [];
  for (const sec of REQUIRED_SECTIONS) {
    if (!new RegExp(`^##\\s+.*${sec}`, "im").test(content)) {
      missingSections.push(sec);
    }
  }

  const tokens = {};
  const tokenRegex = /`(--[a-z0-9-]+)`\s*:\s*`(#[0-9a-fA-F]{3,6})`/g;
  let m;
  while ((m = tokenRegex.exec(content)) !== null) {
    tokens[m[1]] = m[2];
  }

  const contrastChecks = [];
  const bgs = ["--bg-canvas", "--bg-surface"].filter((k) => tokens[k]);
  const fgs = ["--fg-primary", "--fg-secondary", "--fg-muted"].filter((k) => tokens[k]);

  for (const bg of bgs) {
    for (const fg of fgs) {
      contrastChecks.push({
        pair: `${fg} on ${bg}`,
        ...evaluatePair(tokens[fg], tokens[bg])
      });
    }
  }
  if (tokens["--accent"] && tokens["--accent-fg"]) {
    contrastChecks.push({
      pair: "--accent-fg on --accent",
      ...evaluatePair(tokens["--accent-fg"], tokens["--accent"])
    });
  }

  const failedContrast = contrastChecks.filter((c) => !c.aaNormal);
  return {
    valid: missingSections.length === 0 && failedContrast.length === 0,
    missingSections,
    tokensFound: Object.keys(tokens).length,
    contrastChecks,
    failedContrast
  };
}

export function extractSpecFromSource(sourceText, sourceLabel = "Reference") {
  const hexCounts = new Map();
  const hexMatches = sourceText.matchAll(/#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g);
  for (const match of hexMatches) {
    let hex = "#" + match[1].toLowerCase();
    if (hex.length === 4) {
      hex = "#" + hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3];
    }
    hexCounts.set(hex, (hexCounts.get(hex) || 0) + 1);
  }

  const sortedHexes = [...hexCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([hex]) => {
      const rgb = parseHex(hex);
      const lum = relativeLuminance(rgb);
      const [, sat] = rgbToHsl(rgb);
      return { hex, lum, sat };
    });

  const lightSurfaces = sortedHexes.filter((c) => c.lum > 0.75 && c.sat < 25);
  const darkSurfaces = sortedHexes.filter((c) => c.lum < 0.08 && c.sat < 30);
  const chromatic = sortedHexes.filter((c) => c.sat >= 35 && c.lum > 0.06 && c.lum < 0.82);

  const isDarkTheme = darkSurfaces.length > lightSurfaces.length;
  const bgCanvas = isDarkTheme ? (darkSurfaces[0]?.hex || "#101012") : (lightSurfaces[0]?.hex || "#f6f3ec");
  const bgSurface = isDarkTheme ? (darkSurfaces[1]?.hex || "#18181b") : (lightSurfaces[1]?.hex || "#fcfbf8");
  const fgPrimary = isDarkTheme ? "#f4f4f5" : (darkSurfaces[0]?.hex || "#1c1917");
  const accentRaw = chromatic[0]?.hex || (isDarkTheme ? "#f59e0b" : "#a83e1f");
  const accentCheck = evaluatePair("#fcfbf8", accentRaw);
  const accentFg = accentCheck.aaNormal ? "#fcfbf8" : "#101012";

  const fonts = [];
  for (const fm of sourceText.matchAll(/font-family\s*:\s*([^;}{]+)/gi)) {
    const cleaned = fm[1].trim().replace(/\s+/g, " ");
    if (!cleaned.startsWith("var(") && !fonts.includes(cleaned)) {
      fonts.push(cleaned);
    }
  }

  const presetKey = isDarkTheme ? "instrument" : "atelier";
  return renderDesignMd({
    projectName: sourceLabel,
    presetKey,
    customOverrides: {
      tokens: {
        "--bg-canvas": bgCanvas,
        "--bg-surface": bgSurface,
        "--fg-primary": fgPrimary,
        "--accent": accentRaw,
        "--accent-fg": accentFg
      },
      fonts: {
        display: fonts[0] || DESIGN_ARCHETYPES[presetKey].fonts.display,
        sans: fonts[1] || fonts[0] || DESIGN_ARCHETYPES[presetKey].fonts.sans,
        mono: fonts.find((f) => /mono|consolas|menlo/i.test(f)) || DESIGN_ARCHETYPES[presetKey].fonts.mono
      }
    }
  });
}

export async function runDesignSpecCli(args) {
  const getArg = (flag) => {
    const idx = args.indexOf(flag);
    return idx !== -1 ? args[idx + 1] : null;
  };

  if (args.includes("-h") || args.includes("--help") || args.length === 0) {
    console.log(`
unprompted // design-spec v2.3.0

Usage:
  node design-spec.mjs --init [--archetype <name>] [--project <name>] [--out <dir>] [--with-tokens]
  node design-spec.mjs --list
  node design-spec.mjs --validate <path-to-DESIGN.md> [--json]
  node design-spec.mjs --extract <file-or-url> [--out <dir>]

Built-in Art-Directed Archetypes:
${Object.entries(DESIGN_ARCHETYPES)
  .map(([k, v]) => `  - ${k.padEnd(12)} ${v.label} (${v.bestFor})`)
  .join("\n")}
`.trim());
    return 0;
  }

  if (args.includes("--list")) {
    for (const [k, v] of Object.entries(DESIGN_ARCHETYPES)) {
      console.log(`${k.padEnd(12)} | ${v.label}\n             | Best for: ${v.bestFor}\n`);
    }
    return 0;
  }

  const jsonMode = args.includes("--json");
  const validateTarget = getArg("--validate");
  const extractTarget = getArg("--extract");
  const initMode = args.includes("--init");
  const outDir = path.resolve(getArg("--out") || process.cwd());

  if (validateTarget) {
    const full = path.resolve(validateTarget);
    const content = fs.readFileSync(full, "utf8");
    const report = validateDesignMd(content);
    if (jsonMode) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(`DESIGN.md Validation: ${report.valid ? "PASS" : "FAIL"} (${full})`);
      if (report.missingSections.length > 0) {
        console.log(`  Missing sections: ${report.missingSections.join(", ")}`);
      }
      for (const c of report.contrastChecks) {
        const tag = c.aaNormal ? "PASS" : "FAIL";
        const fix = !c.aaNormal ? ` -> Suggested AA hex: ${c.suggestedAA} (${c.suggestedAARatio}:1)` : "";
        console.log(`  [${tag}] ${c.pair} (${c.fg} on ${c.bg}): ${c.ratio}:1${fix}`);
      }
    }
    return report.valid ? 0 : 1;
  }

  if (extractTarget) {
    let rawSource = "";
    let label = path.basename(extractTarget);
    if (/^https?:\/\//i.test(extractTarget)) {
      const res = await fetch(extractTarget);
      rawSource = await res.text();
      label = new URL(extractTarget).hostname;
    } else {
      rawSource = fs.readFileSync(path.resolve(extractTarget), "utf8");
    }
    const md = extractSpecFromSource(rawSource, label);
    const dest = path.join(outDir, "DESIGN.md");
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(dest, md, "utf8");
    console.log(`unprompted // extracted measured DESIGN.md -> ${dest}`);
    return 0;
  }

  if (initMode) {
    const presetKey = getArg("--archetype") || getArg("--preset") || "atelier";
    const projectName = getArg("--project") || path.basename(outDir);
    const tokenFormat = (getArg("--format") || "css").toLowerCase();
    if (!["css", "tailwind", "shadcn"].includes(tokenFormat)) {
      console.error(`[unprompted] Unsupported --format "${tokenFormat}". Use: css | tailwind | shadcn`);
      return 1;
    }
    const md = renderDesignMd({ projectName, presetKey });
    fs.mkdirSync(outDir, { recursive: true });
    const designPath = path.join(outDir, "DESIGN.md");
    fs.writeFileSync(designPath, md, "utf8");
    console.log(`/unprompted: created DESIGN.md (${resolveArchetypeKey(presetKey)}) -> ${designPath}`);

    if (args.includes("--with-tokens") || args.includes("--format")) {
      const fileName = tokenFormat === "shadcn" ? "shadcn-theme.css" : tokenFormat === "tailwind" ? "tailwind-theme.css" : "tokens.css";
      const cssPath = path.join(outDir, fileName);
      fs.writeFileSync(cssPath, renderTokensCssFromPreset(presetKey, { format: tokenFormat }), "utf8");
      console.log(`/unprompted: created ${fileName} (${tokenFormat}) -> ${cssPath}`);
    }
    return 0;
  }

  return 1;
}

const invokedDirectly =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (invokedDirectly) {
  runDesignSpecCli(process.argv.slice(2)).then((code) => process.exit(code));
}

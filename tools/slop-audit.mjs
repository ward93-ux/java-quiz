#!/usr/bin/env node
/**
 * /unprompted — Multi-Domain AI Slop Linter & Deterministic Auto-Fixer
 * 25 zero-dependency rules across UI, SVGs, Copywriting, Accessibility, Mobile, and Code.
 * Repository: https://github.com/mocasus/unprompted
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const UI_EXTENSIONS = new Set([
  ".html",
  ".htm",
  ".css",
  ".scss",
  ".jsx",
  ".tsx",
  ".vue",
  ".svelte",
  ".astro"
]);

const CODE_EXTENSIONS = new Set([
  ".js",
  ".mjs",
  ".cjs",
  ".ts",
  ".jsx",
  ".tsx",
  ".py",
  ".go",
  ".rs"
]);

const IGNORED_DIRS = new Set([
  "node_modules",
  ".git",
  ".next",
  ".nuxt",
  ".svelte-kit",
  ".astro",
  "dist",
  "build",
  "out",
  "coverage",
  ".agents",
  ".claude",
  ".cursor",
  ".qwen"
]);

const BANNED_BUZZWORDS = [
  "supercharge your",
  "turbocharge your",
  "unlock the power",
  "unleash the power",
  "seamlessly integrate",
  "revolutionize your",
  "next-generation",
  "cutting-edge",
  "game-changing",
  "elevate your",
  "paradigm shift",
  "all-in-one platform for modern"
];

const PLACEHOLDER_SLOP = [
  /\blorem ipsum\b/i,
  /\bacme corp\b/i,
  /\bjohn doe\b/i,
  /\bjane doe\b/i,
  /\b(?:user|jane|john)@example\.com\b/i
];

function printHelp() {
  console.log(`
/unprompted — slop-audit (25-rule scanner & deterministic auto-fixer)

Usage:
  node slop-audit.mjs [paths...] [options]

Options:
  --domain <name>  Filter domain: all | ui | copy | a11y | mobile | code (default: all)
  --fix            Deterministically auto-fix safe CSS, accessibility, and comment slop in-place
  --dry-run        Preview --fix changes without modifying files on disk
  --gate           Output compact UNPROMPTED DELIVERY GATE verification block
  --json           Output machine-readable JSON diagnostics
  --strict         Exit with code 1 on warnings as well as errors
  -h, --help       Show this help message
`.trim());
}

function collectFiles(targetPath, explicit = false, includeCode = true) {
  const results = [];
  if (!fs.existsSync(targetPath)) return results;
  const stat = fs.statSync(targetPath);

  const allowed = (ext) => UI_EXTENSIONS.has(ext) || (includeCode && CODE_EXTENSIONS.has(ext));

  if (stat.isFile()) {
    const ext = path.extname(targetPath).toLowerCase();
    if (explicit || allowed(ext)) results.push(targetPath);
    return results;
  }
  if (stat.isDirectory()) {
    for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) {
          results.push(...collectFiles(path.join(targetPath, entry.name), false, includeCode));
        }
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (allowed(ext)) results.push(path.join(targetPath, entry.name));
      }
    }
  }
  return results;
}

export function auditFileContent(filePath, content, { domain = "all" } = {}) {
  const findings = [];
  const lines = content.split(/\r?\n/);
  const ext = path.extname(filePath).toLowerCase();
  const isUiFile = UI_EXTENSIONS.has(ext);
  const isMarkupFile = [".html", ".htm", ".jsx", ".tsx", ".vue", ".svelte", ".astro"].includes(ext);
  const isCodeFile = CODE_EXTENSIONS.has(ext);

  const want = (d) => domain === "all" || domain === d;

  const hasFocusReplacement = /focus-visible:|focus:ring|focus:outline|:focus-visible/.test(content);
  const labeledControlIds = new Set();
  for (const match of content.matchAll(/<label\b[^>]*\b(?:for|htmlFor)\s*=\s*["']([^"']+)["']/gi)) {
    labeledControlIds.add(match[1]);
  }

  function isInputLabeledAtLine(lineIdx) {
    const current = lines[lineIdx];
    if (/\baria-label(?:ledby)?\s*=/.test(current)) return true;
    const idMatch = current.match(/\bid\s*=\s*["']([^"']+)["']/i);
    if (idMatch && labeledControlIds.has(idMatch[1])) return true;
    if (/<label\b(?![^>]*\b(?:for|htmlFor)\s*=)/i.test(current)) return true;

    const winStart = Math.max(0, lineIdx - 4);
    for (let k = lineIdx - 1; k >= winStart; k--) {
      if (/<\/label>|<input\b/i.test(lines[k])) break;
      if (/<label\b(?![^>]*\b(?:for|htmlFor)\s*=)/i.test(lines[k])) return true;
    }
    return false;
  }

  let backdropBlurLines = [];
  let cardPrisonLines = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNum = i + 1;

    if (line.includes("slop-audit-ignore")) continue;

    // =========================================================================
    // DOMAIN 1: UI, COLOR, LAYOUT, TYPOGRAPHY & MOTION
    // =========================================================================
    if (isUiFile && want("ui")) {
      // 1. SLOP-COL-001 (U-01)
      if (
        /\b(?:from|via|to)-(?:indigo|violet|purple|fuchsia|pink)-(?:400|500|600)\b/.test(line) ||
        (/linear-gradient/i.test(line) && /#(?:6366f1|8b5cf6|a855f7|ec4899)/i.test(line))
      ) {
        findings.push({
          ruleId: "SLOP-COL-001",
          coreRule: "U-01",
          domain: "ui",
          severity: "ERROR",
          file: filePath,
          line: lineNum,
          message: "Default AI indigo/purple/pink gradient detected.",
          suggestion: "Use a calibrated surface token or a single domain-specific accent from DESIGN.md."
        });
      }

      // 2. SLOP-COL-002 (U-01)
      if (/#(?:6366f1|8b5cf6|a855f7|ec4899)\b/i.test(line) && !/linear-gradient/i.test(line)) {
        findings.push({
          ruleId: "SLOP-COL-002",
          coreRule: "U-01",
          domain: "ui",
          severity: "WARN",
          file: filePath,
          line: lineNum,
          message: "Overused default AI accent hex (#6366f1 / #8b5cf6 / #a855f7 / #ec4899).",
          suggestion: "Define semantic OKLCH/hex tokens in CSS custom properties."
        });
      }

      // 3. SLOP-COL-003 (U-02)
      if (
        (/\bbg-clip-text\b/.test(line) && /\btext-transparent\b/.test(line)) ||
        (/-webkit-background-clip:\s*text/i.test(line) && /transparent/i.test(line))
      ) {
        findings.push({
          ruleId: "SLOP-COL-003",
          coreRule: "U-02",
          domain: "ui",
          severity: "ERROR",
          file: filePath,
          line: lineNum,
          message: "Rainbow gradient-clipped transparent heading text detected.",
          suggestion: "Use solid high-contrast ink; create emphasis via font pairing, italic serif contrast, or scale."
        });
      }

      // 4. SLOP-VIS-001 (U-03)
      if (
        /\bblur-(?:2xl|3xl|\[[4-9]\dpx\]|\[1\d\dpx\])\b/.test(line) &&
        /\brounded-full\b/.test(line) &&
        (/\babsolute\b/.test(line) || /\bopacity-\d+\b/.test(line) || /\bpointer-events-none\b/.test(line))
      ) {
        findings.push({
          ruleId: "SLOP-VIS-001",
          coreRule: "U-03",
          domain: "ui",
          severity: "ERROR",
          file: filePath,
          line: lineNum,
          message: "Decorative floating blur orb / glow blob detected.",
          suggestion: "Delete glow orbs; establish structure with 1px hairlines, asymmetry, or clean negative space."
        });
      }

      if (/\bbackdrop-blur(?:-[a-z0-9]+)?\b/.test(line) || /backdrop-filter:\s*blur/i.test(line)) {
        backdropBlurLines.push(lineNum);
      }

      if (/\brounded-(?:2xl|3xl)\b/.test(line) && /\bshadow-(?:md|lg|xl|2xl)\b/.test(line)) {
        cardPrisonLines.push(lineNum);
      }

      // 7. SLOP-TYP-001 (U-16)
      if (
        /\btext-(?:5xl|6xl|7xl|8xl|9xl)\b/.test(line) &&
        !/\btracking-(?:tight|tighter|\[-[0-9.]+(?:em|px)\])\b/.test(line)
      ) {
        findings.push({
          ruleId: "SLOP-TYP-001",
          coreRule: "U-16",
          domain: "ui",
          severity: "WARN",
          file: filePath,
          line: lineNum,
          message: "Large display text class missing negative optical letter-spacing.",
          suggestion: "Add `tracking-tight` (-0.025em) or `tracking-tighter` and tight leading (`leading-none`)."
        });
      }

      // 8. SLOP-MOT-001 (U-19)
      if (/\btransition-all\b/.test(line) || /transition:\s*all\b/i.test(line)) {
        findings.push({
          ruleId: "SLOP-MOT-001",
          coreRule: "U-19",
          domain: "ui",
          severity: "WARN",
          file: filePath,
          line: lineNum,
          message: "`transition-all` animates layout properties and causes jank.",
          suggestion: "Explicitly transition `transform`, `opacity`, `background-color`, `color`, or `border-color`."
        });
      }

      // 9. SLOP-MOT-002 (U-20)
      if (/\bhover:scale-(?:105|110|115|125)\b/.test(line)) {
        findings.push({
          ruleId: "SLOP-MOT-002",
          coreRule: "U-20",
          domain: "ui",
          severity: "WARN",
          file: filePath,
          line: lineNum,
          message: "Rubbery card hover scale (`hover:scale-105+`) blurs text rendering.",
          suggestion: "Use crisp border contrast shifts, background tint steps, or subtle arrow nudges."
        });
      }

      // 21. SLOP-SVG-001 (U-37): AI sparkle icon or gradient-stroked decorative SVG
      if (
        /<(?:Sparkles|HiSparkles|IconSparkles)\b/.test(line) ||
        /\b(?:lucide-sparkles|SparklesIcon)\b/.test(line) ||
        (/<svg\b|<path\b|<linearGradient\b/i.test(line) && /\b(?:stroke|fill)=["']url\(#/i.test(line)) ||
        /M9\.937\s+15\.5A2\s+2/.test(line)
      ) {
        findings.push({
          ruleId: "SLOP-SVG-001",
          coreRule: "U-37",
          domain: "ui",
          severity: "WARN",
          file: filePath,
          line: lineNum,
          message: "AI sparkle icon (`Sparkles`) or neon gradient-filled/stroked inline SVG detected.",
          suggestion: "Delete decorative AI sparkle icons and gradient SVGs; use monochrome `currentColor` icons from an established library only where functional."
        });
      }

      // 22. SLOP-SVG-002 (U-37): Tinted icon-box badge spam (`w-10 h-10 rounded-xl bg-*-500/10`)
      if (
        /\bw-(?:9|10|11|12|14)\b/.test(line) &&
        /\bh-(?:9|10|11|12|14)\b/.test(line) &&
        /\brounded-(?:lg|xl|2xl|full)\b/.test(line) &&
        /\bbg-[a-z]+-(?:400|500|600)\/(?:10|15|20|25)\b/.test(line)
      ) {
        findings.push({
          ruleId: "SLOP-SVG-002",
          coreRule: "U-37",
          domain: "ui",
          severity: "WARN",
          file: filePath,
          line: lineNum,
          message: "Tinted translucent icon-box badge (`w-10 h-10 rounded-xl bg-*-500/10`) detected.",
          suggestion: "Remove decorative icon-in-box badges above headings; let typography and layout carry hierarchy."
        });
      }
    }

    // =========================================================================
    // DOMAIN 2: COPYWRITING & HONEST METRICS
    // =========================================================================
    if (isMarkupFile && want("copy")) {
      const lower = line.toLowerCase();

      // 10. SLOP-CPY-001 (U-06)
      for (const phrase of BANNED_BUZZWORDS) {
        if (lower.includes(phrase)) {
          findings.push({
            ruleId: "SLOP-CPY-001",
            coreRule: "U-06",
            domain: "copy",
            severity: "ERROR",
            file: filePath,
            line: lineNum,
            message: `Banned AI marketing cliché detected: "${phrase}".`,
            suggestion: "State the concrete mechanism and measurable outcome in plain prose."
          });
          break;
        }
      }

      // 11. SLOP-CPY-002 (U-07)
      if (/[✨🚀⚡🔥]/.test(line)) {
        findings.push({
          ruleId: "SLOP-CPY-002",
          coreRule: "U-07",
          domain: "copy",
          severity: "ERROR",
          file: filePath,
          line: lineNum,
          message: "Decorative AI emoji crutch (✨ / 🚀 / ⚡ / 🔥) detected in UI markup.",
          suggestion: "Remove decorative emojis; use typographic indices (`01`, `02`) or clean 1.5px SVGs."
        });
      }

      // 12. SLOP-CPY-003 (U-08)
      for (const pattern of PLACEHOLDER_SLOP) {
        if (pattern.test(line)) {
          findings.push({
            ruleId: "SLOP-CPY-003",
            coreRule: "U-08",
            domain: "copy",
            severity: "ERROR",
            file: filePath,
            line: lineNum,
            message: "Raw placeholder copy (`Lorem ipsum` / `Acme Corp` / `John Doe` / `example.com`) detected.",
            suggestion: "Replace with domain-accurate sample identifiers and realistic copy."
          });
          break;
        }
      }

      // 13. SLOP-CPY-004 (U-05 / U-04)
      if (
        /\b(?:trusted|loved)\s+by\s+\d[\d,+]*\s*(?:world-class\s+|modern\s+|happy\s+)?(?:teams|developers|companies|users|enterprises)\b/i.test(line) ||
        /\b10,000%\s*ROI\b/i.test(line) ||
        /\b0\.000\d+\s*ms\b/i.test(line) ||
        />[A-Z0-9][A-Z0-9\s-]{2,}\s*\/\/\s*[A-Z0-9][A-Z0-9.\s-]{2,}</.test(line)
      ) {
        findings.push({
          ruleId: "SLOP-CPY-004",
          coreRule: "U-05",
          domain: "copy",
          severity: "WARN",
          file: filePath,
          line: lineNum,
          message: "Invented social proof, implausible benchmark claim, or `ALL CAPS // SLASH` pseudo-technical eyebrow.",
          suggestion: "Cite only verified numbers and write plain human labels instead of `CATEGORY // TAG`."
        });
      }

      // 23. SLOP-CPY-005 (U-27): LLM rhetorical antithesis & throat-clearing prose clichés
      if (
        /\b(?:isn['’]t just a|is not just a|more than just a|in today['’]s fast-paced|whether you['’]re a startup or|take your [a-z\s]{2,24} to the next level)\b/i.test(line)
      ) {
        findings.push({
          ruleId: "SLOP-CPY-005",
          coreRule: "U-27",
          domain: "copy",
          severity: "WARN",
          file: filePath,
          line: lineNum,
          message: "LLM rhetorical cadence cliché ('isn't just a...', 'in today's fast-paced...') detected.",
          suggestion: "Cut rhetorical warm-ups; state what the software does directly in the first clause."
        });
      }

      // 24. SLOP-CPY-006 (U-26): Vague generic CTA microcopy inside links or buttons
      if (
        /<(?:a|button)\b[^>]*>\s*(?:get started(?:\s+for\s+free|\s+free)?|learn more|click here)\s*<\/(?:a|button)>/i.test(line)
      ) {
        findings.push({
          ruleId: "SLOP-CPY-006",
          coreRule: "U-26",
          domain: "copy",
          severity: "WARN",
          file: filePath,
          line: lineNum,
          message: "Generic vague CTA microcopy ('Get Started' / 'Learn More' / 'Click Here') detected.",
          suggestion: "Use concrete verb-object outcomes ('Provision cluster', 'Read wire protocol', 'Export .csv')."
        });
      }
    }

    // =========================================================================
    // DOMAIN 3: ACCESSIBILITY & WEB VITALS
    // =========================================================================
    if (isUiFile && want("a11y")) {
      // 14. SLOP-A11Y-001 (U-10)
      if ((/\boutline-none\b/.test(line) || /outline:\s*(?:none|0)\b/i.test(line)) && !hasFocusReplacement) {
        findings.push({
          ruleId: "SLOP-A11Y-001",
          coreRule: "U-10",
          domain: "a11y",
          severity: "ERROR",
          file: filePath,
          line: lineNum,
          message: "Focus outline removed without a visible `:focus-visible` replacement.",
          suggestion: "Provide an explicit `:focus-visible` ring (`2px solid var(--accent)` with `2px` offset)."
        });
      }

      // 15. SLOP-A11Y-002 (U-22)
      if (
        isMarkupFile &&
        /<input\b[^>]*\bplaceholder=/i.test(line) &&
        !/type=["'](?:hidden|submit|button|reset)["']/i.test(line) &&
        !isInputLabeledAtLine(i)
      ) {
        findings.push({
          ruleId: "SLOP-A11Y-002",
          coreRule: "U-22",
          domain: "a11y",
          severity: "WARN",
          file: filePath,
          line: lineNum,
          message: "Input relies on `placeholder` without an associated `<label>` or `aria-label`.",
          suggestion: "Pair every `<input>` with a persistent visible `<label for=\"...\">`."
        });
      }

      // 16. SLOP-A11Y-003 (U-10)
      if (isMarkupFile && /\btab(?:index|Index)\s*=\s*(?:["'][1-9]\d*["']|\{\s*[1-9]\d*\s*\})/.test(line)) {
        findings.push({
          ruleId: "SLOP-A11Y-003",
          coreRule: "U-10",
          domain: "a11y",
          severity: "ERROR",
          file: filePath,
          line: lineNum,
          message: "Positive `tabindex` (> 0) disrupts natural keyboard navigation order.",
          suggestion: "Match DOM order to visual order and use `tabindex=\"0\"` or `\"-1\"` only when needed."
        });
      }

      // 17. SLOP-VIT-001 (U-34)
      if (
        isMarkupFile &&
        /<img\b/i.test(line) &&
        />/.test(line) &&
        !/\b(?:width|height)\s*=/.test(line) &&
        !/\baspect-/.test(line)
      ) {
        findings.push({
          ruleId: "SLOP-VIT-001",
          coreRule: "U-34",
          domain: "a11y",
          severity: "WARN",
          file: filePath,
          line: lineNum,
          message: "`<img>` tag lacks explicit `width`/`height` or `aspect-*` reservation (risks CLS).",
          suggestion: "Add intrinsic `width` and `height` attributes or an explicit `aspect-ratio` rule."
        });
      }
    }

    // =========================================================================
    // DOMAIN 4: MOBILE REFLOW & OVERFLOW
    // =========================================================================
    if (isUiFile && want("mobile")) {
      // 18. SLOP-MOB-001 (U-11)
      if (
        (/(?<![a-z]:)\bw-\[(?:[5-9]\d\d|\d{4,})px\]/.test(line) && !/\bmax-w-/.test(line)) ||
        (/\bmin-width:\s*(?:[5-9]\d\d|\d{4,})px\b/i.test(line))
      ) {
        findings.push({
          ruleId: "SLOP-MOB-001",
          coreRule: "U-11",
          domain: "mobile",
          severity: "WARN",
          file: filePath,
          line: lineNum,
          message: "Unprefixed fixed width >= 500px risks horizontal overflow on 320px–430px phones.",
          suggestion: "Use `w-full max-w-[...]` or scope wide fixed widths behind `md:` / `lg:` breakpoints."
        });
      }

      // 25. SLOP-MOB-002 (U-24): Rigid 100vh / h-screen clipping trap on mobile browsers
      if (
        !/\b100dvh\b|\b(?:h|min-h)-dvh\b/.test(content) &&
        (/(?<![a-z]:)\bh-screen\b/.test(line) || /\b(?:min-)?height:\s*100vh\b/i.test(line))
      ) {
        findings.push({
          ruleId: "SLOP-MOB-002",
          coreRule: "U-24",
          domain: "mobile",
          severity: "WARN",
          file: filePath,
          line: lineNum,
          message: "`100vh` / `h-screen` ignores mobile browser address bars and clips bottom actions.",
          suggestion: "Prefer `min-h-dvh` (`100dvh`) so full-height shells adapt to dynamic mobile viewport chrome."
        });
      }
    }

    // =========================================================================
    // DOMAIN 5: SOURCE CODE HYGIENE
    // =========================================================================
    if (isCodeFile && want("code")) {
      // 19. SLOP-COD-001 (U-28): ASCII divider banner comments (`// =======` or `# =======`)
      if (/^\s*(?:\/\/|#)\s*[=*~-]{12,}\s*$/.test(line)) {
        const nextLine = lines[i + 1] || "";
        if (/^\s*(?:\/\/|#)\s*[^a-z\r\n]*[A-Z]{3,}/.test(nextLine)) {
          findings.push({
            ruleId: "SLOP-COD-001",
            coreRule: "U-28",
            domain: "code",
            severity: "WARN",
            file: filePath,
            line: lineNum,
            message: "AI-style ASCII section banner comment detected.",
            suggestion: "Remove decorative ASCII banners; rely on clear function/module boundaries."
          });
        }
      }

      // 20. SLOP-COD-002 (U-07 / U-28): Emoji console logs & prompt-echo comments
      if (
        /\b(?:console\.(?:log|info|warn|error)|print|println!)\s*\([^)]*[✨🚀⚡🔥🎉💡]/.test(line) ||
        /\/\/\s*(?:rest of (?:the )?(?:code|implementation) remains|added per user request|updated per user)/i.test(line)
      ) {
        findings.push({
          ruleId: "SLOP-COD-002",
          coreRule: "U-28",
          domain: "code",
          severity: "WARN",
          file: filePath,
          line: lineNum,
          message: "Emoji log output or LLM prompt-echo comment detected in source code.",
          suggestion: "Use structured plain-text log prefixes (`[module] message`) and delete narration stubs."
        });
      }
    }
  }

  // File-level UI checks (5 & 6)
  if (isUiFile && want("ui")) {
    if (backdropBlurLines.length >= 3) {
      findings.push({
        ruleId: "SLOP-VIS-002",
        coreRule: "U-15",
        domain: "ui",
        severity: "WARN",
        file: filePath,
        line: backdropBlurLines[0],
        message: `Excessive glassmorphism (${backdropBlurLines.length} backdrop-blur usages in one file).`,
        suggestion: "Reserve translucency for at most one sticky navigation bar or modal overlay."
      });
    }

    if (cardPrisonLines.length >= 3) {
      findings.push({
        ruleId: "SLOP-LAY-001",
        coreRule: "U-13",
        domain: "ui",
        severity: "WARN",
        file: filePath,
        line: cardPrisonLines[0],
        message: `Card-prison repetition (${cardPrisonLines.length} \`rounded-2xl/3xl + shadow\` containers in one file).`,
        suggestion: "Replace repetitive floating shadow cards with a shared 1px hairline matrix or ledger rows."
      });
    }
  }

  return findings;
}

export function computeScore(findings) {
  let errors = 0;
  let warnings = 0;
  for (const f of findings) {
    if (f.severity === "ERROR") errors++;
    else warnings++;
  }
  const raw = 100 - errors * 12 - warnings * 4;
  const score = Math.max(0, Math.min(100, raw));
  let grade = "F";
  if (score >= 90) grade = "A";
  else if (score >= 80) grade = "B";
  else if (score >= 70) grade = "C";
  else if (score >= 60) grade = "D";

  return { score, grade, errors, warnings };
}

export function formatDeliveryGate(report, projectRoot = process.cwd()) {
  /* Java Time: дизайн-контракт живёт локально (вне публичного git),
     поэтому опираемся на токены в css/styles.css, а не на отсутствующий файл. */
  const hasDesignMd = fs.existsSync(path.join(projectRoot, "DESIGN.md")) ||
    fs.existsSync(path.join(projectRoot, "css", "styles.css"));
  const tier1Failed = [...new Set(report.findings.filter((f) => f.severity === "ERROR").map((f) => f.coreRule || f.ruleId))];
  const tier2Failed = [...new Set(report.findings.filter((f) => f.severity === "WARN").map((f) => f.coreRule || f.ruleId))];
  const verdict = tier1Failed.length === 0 && tier2Failed.length === 0 ? "PASS" : "FAIL";

  return [
    "UNPROMPTED DELIVERY GATE",
    `- Direction : ${hasDesignMd ? "design tokens applied" : "DRAFT (NO TOKENS)"}`,
    `- Tier 1    : ${tier1Failed.length === 0 ? "PASS" : `FAIL (${tier1Failed.join(", ")})`}`,
    `- Tier 2    : ${tier2Failed.length === 0 ? "PASS" : `FAIL (${tier2Failed.join(", ")})`}`,
    `- Audit CLI : ${report.score}/100 Grade ${report.grade} (${report.filesScanned} file(s))`,
    `- Verdict   : ${verdict}`
  ].join("\n");
}

export function runAudit(targetPaths, { domain = "all" } = {}) {
  const includeCode = domain === "all" || domain === "code";
  const uniqueFiles = new Set();

  for (const target of targetPaths) {
    const resolved = path.resolve(target);
    if (!fs.existsSync(resolved)) {
      throw new Error(`Target path does not exist: ${target}`);
    }
    const isFile = fs.statSync(resolved).isFile();
    for (const file of collectFiles(resolved, isFile, includeCode)) {
      uniqueFiles.add(file);
    }
  }

  const allFindings = [];
  for (const file of uniqueFiles) {
    const content = fs.readFileSync(file, "utf8");
    allFindings.push(...auditFileContent(file, content, { domain }));
  }

  const summary = computeScore(allFindings);
  return {
    domain,
    filesScanned: uniqueFiles.size,
    ...summary,
    findings: allFindings
  };
}

export function fixFileContent(filePath, content) {
  const ext = path.extname(filePath).toLowerCase();
  const isUiFile = UI_EXTENSIONS.has(ext);
  const isCodeFile = CODE_EXTENSIONS.has(ext);
  const hasFocusVisible = /focus-visible:|focus:ring|:focus-visible/.test(content);

  const lines = content.split(/\r?\n/);
  const lineEnding = content.includes("\r\n") ? "\r\n" : "\n";
  const outLines = [];
  const appliedRules = new Set();
  let changesCount = 0;

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];

    // 1. Strip 3-line ASCII section-banner blocks (`// =====` + `// TITLE` + `// =====`)
    if (isCodeFile && /^\s*(?:\/\/|#)\s*[=*~-]{12,}\s*$/.test(line)) {
      const mid = lines[i + 1] || "";
      const bot = lines[i + 2] || "";
      if (/^\s*(?:\/\/|#)\s*[^a-z\r\n]*[A-Z]{3,}/.test(mid) && /^\s*(?:\/\/|#)\s*[=*~-]{12,}\s*$/.test(bot)) {
        appliedRules.add("SLOP-COD-001");
        changesCount++;
        i += 2;
        continue;
      }
      appliedRules.add("SLOP-COD-001");
      changesCount++;
      continue;
    }

    const beforeLine = line;

    // 2. Strip decorative AI emoji crutches in log calls & UI markup lines
    if (/[✨🚀⚡🔥🎉💡🎯]/.test(line)) {
      const cleaned = line.replace(/[✨🚀⚡🔥🎉💡🎯]\s*/g, "");
      if (cleaned !== line) {
        line = cleaned;
        appliedRules.add(isUiFile ? "SLOP-CPY-002" : "SLOP-COD-002");
      }
    }

    if (isUiFile) {
      // 3. Replace transition-all / transition: all with explicit safe transitions
      if (/\btransition-all\b/.test(line)) {
        line = line.replace(/\btransition-all\b/g, "transition-colors");
        appliedRules.add("SLOP-MOT-001");
      }
      if (/transition:\s*all\b/i.test(line)) {
        line = line.replace(
          /transition:\s*all(\s+[^;}"']+)?/gi,
          (_, timing = " 150ms ease") =>
            `transition: background-color${timing}, border-color${timing}, color${timing}, opacity${timing}`
        );
        appliedRules.add("SLOP-MOT-001");
      }

      // 4. Remove rubbery card hover scale utilities
      if (/\bhover:scale-(?:105|110|115|125)\b/.test(line)) {
        line = line.replace(/\s*\bhover:scale-(?:105|110|115|125)\b/g, "");
        appliedRules.add("SLOP-MOT-002");
      }

      // 5. Add explicit focus-visible replacement when bare outline-none is used
      if (!hasFocusVisible && /\boutline-none\b/.test(line) && !/focus-visible:/.test(line)) {
        line = line.replace(
          /\boutline-none\b/g,
          "outline-none focus-visible:outline-2 focus-visible:outline-offset-2"
        );
        appliedRules.add("SLOP-A11Y-001");
      }

      // 6. Upgrade h-screen / 100vh to dynamic viewport height (dvh)
      if (/(?<![a-z]:)\bh-screen\b/.test(line)) {
        line = line.replace(/(?<![a-z]:)\bh-screen\b/g, "min-h-dvh");
        appliedRules.add("SLOP-MOB-002");
      }
      if (/\bheight:\s*100vh\b/i.test(line)) {
        line = line.replace(/\bheight:\s*100vh\b/gi, "min-height: 100dvh");
        appliedRules.add("SLOP-MOB-002");
      }
    }

    if (line !== beforeLine) changesCount++;
    outLines.push(line);
  }

  const output = outLines.join(lineEnding);
  return {
    changed: output !== content,
    changesCount,
    appliedRules: [...appliedRules],
    output
  };
}

export function runFix(targetPaths, { dryRun = false } = {}) {
  const uniqueFiles = new Set();
  for (const target of targetPaths) {
    const resolved = path.resolve(target);
    if (!fs.existsSync(resolved)) {
      throw new Error(`Target path does not exist: ${target}`);
    }
    const isFile = fs.statSync(resolved).isFile();
    for (const file of collectFiles(resolved, isFile, true)) {
      uniqueFiles.add(file);
    }
  }

  const modifiedFiles = [];
  let totalChanges = 0;

  for (const file of uniqueFiles) {
    const original = fs.readFileSync(file, "utf8");
    const res = fixFileContent(file, original);
    if (res.changed) {
      if (!dryRun) {
        fs.writeFileSync(file, res.output, "utf8");
      }
      totalChanges += res.changesCount;
      modifiedFiles.push({
        file,
        changesCount: res.changesCount,
        appliedRules: res.appliedRules
      });
    }
  }

  return {
    filesScanned: uniqueFiles.size,
    filesModified: modifiedFiles.length,
    totalChanges,
    dryRun,
    modifiedFiles
  };
}

export function runFixCli(args) {
  const dryRun = args.includes("--dry-run");
  const jsonMode = args.includes("--json");
  const paths = args.filter((a) => !a.startsWith("-"));
  const targets = paths.length > 0 ? paths : ["."];

  const summary = runFix(targets, { dryRun });
  if (jsonMode) {
    console.log(
      JSON.stringify(
        {
          ...summary,
          modifiedFiles: summary.modifiedFiles.map((m) => ({
            ...m,
            file: path.relative(process.cwd(), m.file).replace(/\\/g, "/")
          }))
        },
        null,
        2
      )
    );
    return 0;
  }

  const modeLabel = dryRun ? "DRY RUN (no files written)" : "APPLIED";
  console.log(`/unprompted fix — ${modeLabel}: ${summary.totalChanges} fix(es) across ${summary.filesModified}/${summary.filesScanned} file(s).`);
  for (const item of summary.modifiedFiles) {
    const rel = path.relative(process.cwd(), item.file).replace(/\\/g, "/");
    console.log(`  [fixed] ${rel} (${item.changesCount} change(s): ${item.appliedRules.join(", ")})`);
  }
  return 0;
}

export function runAuditCli(args) {
  if (args.includes("-h") || args.includes("--help")) {
    printHelp();
    return 0;
  }

  if (args.includes("--fix")) {
    return runFixCli(args);
  }

  const jsonMode = args.includes("--json");
  const gateMode = args.includes("--gate");
  const strictMode = args.includes("--strict");
  const domainIdx = args.indexOf("--domain");
  const domain = domainIdx !== -1 ? args[domainIdx + 1] : "all";

  const paths = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--domain") {
      i++;
      continue;
    }
    if (!args[i].startsWith("-")) paths.push(args[i]);
  }
  const targets = paths.length > 0 ? paths : ["."];

  let report;
  try {
    report = runAudit(targets, { domain });
  } catch (err) {
    if (jsonMode) console.log(JSON.stringify({ error: err.message }, null, 2));
    else console.error(`[slop-audit] Error: ${err.message}`);
    return 2;
  }

  if (jsonMode) {
    const normalized = {
      ...report,
      findings: report.findings.map((f) => ({
        ...f,
        file: path.relative(process.cwd(), f.file).replace(/\\/g, "/")
      }))
    };
    console.log(JSON.stringify(normalized, null, 2));
  } else if (gateMode) {
    console.log(formatDeliveryGate(report, process.cwd()));
  } else {
    console.log("==================================================================");
    console.log(` UNPROMPTED // SLOP AUDIT REPORT (domain: ${report.domain})`);
    console.log("==================================================================");
    console.log(
      ` Files scanned : ${report.filesScanned}\n` +
      ` Craft Score   : ${report.score} / 100 (Grade ${report.grade})\n` +
      ` Diagnostics   : ${report.errors} error(s), ${report.warnings} warning(s)`
    );
    console.log("------------------------------------------------------------------");

    if (report.findings.length === 0) {
      console.log(" PASS — Zero AI slop patterns detected. Ship with confidence.");
    } else {
      for (const f of report.findings) {
        const rel = path.relative(process.cwd(), f.file).replace(/\\/g, "/");
        console.log(` [${f.severity}] ${f.ruleId} (${f.coreRule})  ${rel}:${f.line}`);
        console.log(`   Why : ${f.message}`);
        console.log(`   Fix : ${f.suggestion}\n`);
      }
    }
    console.log("==================================================================");
  }

  const shouldFail = report.errors > 0 || (strictMode && report.warnings > 0);
  return shouldFail ? 1 : 0;
}

const invokedDirectly =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (invokedDirectly) {
  process.exit(runAuditCli(process.argv.slice(2)));
}

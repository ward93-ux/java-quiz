---
name: unprompted-copywriting
version: 3.2.0
license: MIT
description: >-
  Write direct, honest, human-cadence interface copy, headlines, microcopy,
  changelogs, and documentation free of AI hype, invented metrics, emoji
  crutches, and LLM sentence patterns. Load whenever writing or editing text.
compatibility: [windows, macos, linux]
metadata:
  author: mocasus
  category: copywriting
  repository: https://github.com/mocasus/unprompted
  openclaw:
    emoji: "✍️"
---

# unprompted-copywriting — Direct Prose & Interface Copy

Extends core rules `U-05`–`U-08`, `U-26`, and `U-27`. Load this skill whenever writing landing page headlines, UI microcopy, onboarding flows, error messages, release notes, or READMEs.

---

## 1. Headlines & Value Claims (`U-05`, `U-06`)

### State Mechanism + Concrete Outcome
A strong headline tells the reader **what the software actually does** and **what measurable change results**—without leaning on hype verbs.

| AI-Slop Headline (`FAIL`) | Unprompted Headline (`PASS`) |
| :--- | :--- |
| *"Supercharge your cloud workflow with next-generation AI"* | *"Deploy Docker containers to Jakarta bare metal in 1.8 seconds."* |
| *"Unlock seamless team collaboration at scale"* | *"Review SQL migrations inline before they merge to main."* |
| *"Revolutionizing financial operations for modern teams"* | *"Reconcile BCA, Mandiri, and Stripe payouts in one daily ledger."* |

### Never Invent Numbers or Quotes (`U-05`)
- Never fabricate `"10,000+ developers"`, `"99.999% uptime"`, `"10x productivity"`, star ratings, or fictional testimonials.
- When real figures are not yet known, write factual architectural statements (*"Single-binary Go collector, zero external runtime"*) or mark explicit bracketed slots (`[INSERT VERIFIED P99 LATENCY]`) for the user to supply.

---

## 2. Eliminate LLM Sentence Fingerprints (`U-27`)

Cut these unmistakable AI prose habits on sight:
1. **The "Not Just X, It's Y" Antithesis**:
   - *Slop*: *"Kestrel isn't just a logger—it's a complete observability paradigm."*
   - *Fix*: *"Kestrel captures kernel trace spans directly to S3 Parquet files."*
2. **Rule-of-Three Adjective Stacking**:
   - *Slop*: *"Fast, secure, and effortlessly scalable."*
   - *Fix*: State the actual latency, the actual encryption/isolation model, or delete the line.
3. **Throat-Clearing Openers & Closers**:
   - Delete *"In today's fast-paced digital landscape..."*, *"Whether you're a startup or an enterprise..."*, and *"Ready to take your workflow to the next level?"*.
4. **Em-Dash & Bold-Lead List Overuse**:
   - Do not put an em-dash (`—`) in every second sentence or format every paragraph as `- **Bold Noun Phrase**: generic explanation`. Vary sentence length naturally; use plain prose paragraphs when a list adds no clarity.
5. **Emoji Crutches (`U-07`)**:
   - Zero `✨`, `🚀`, `⚡`, `🔥`, `💡`, `🎉` in badges, headings, release notes, or bullet points.

---

## 3. Microcopy, Controls & Error States (`U-08`, `U-26`, `U-32`)

- **Buttons & Links (`U-26`)**: Pair a specific verb with the object acted upon:
  - Prefer *"Create API key"*, *"Export 412 rows (.csv)"*, *"Read wire protocol"* over *"Submit"*, *"Get Started"*, or *"Learn More"*.
- **Empty States**: Tell the user what belongs here and give one direct action to create the first item—no cute filler apologies.
- **Error Messages**: State **what failed**, **why**, and **how to recover** in plain language:
  - *Slop*: *"Oops! Something went wrong. Please try again later."*
  - *Fix*: *"Connection to `db-primary:5432` timed out after 5s. Check VPN status or retry connection."*
- **Realistic Sample Data (`U-08`)**: Replace `Lorem ipsum`, `John Doe`, and `Acme Corp` with plausible domain data (real city names, realistic timestamps `2026-11-29 21:40 WIB`, realistic filenames `payroll_nov_2026.csv`).

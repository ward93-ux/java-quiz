/* Контракт механик теории (#126): validate / model / parseAnswer / check /
   result / render. Чистый модуль: без DOM, localStorage, Date.now и рандома.
   Экран вызывает MECHANICS[type].render(model) и не знает типов проверок. */

import { escapeHtml } from "./util.js?v=0.272";

export const MECHANIC_TYPES = Object.freeze(["choice", "gap", "bug", "output"]);

const TYPE_SET = new Set(MECHANIC_TYPES);
const OPTION_KEYS = ["A", "B", "C", "D"];
const MAX_PROMPT = 180;
const MIN_EXPLAIN = 20;
const MIN_HINT = 10;

/* Эмодзи запрещены, но текстовые глифы ✓/✕ — часть языка квиза. */
const EMOJI_RE =
  /[\u{1F000}-\u{1FAFF}\u{1F900}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u;

export const hasEmoji = (value) => {
  const text = String(value ?? "");
  for (const char of text) {
    if (char === "✓" || char === "✕") continue;
    if (EMOJI_RE.test(char)) return true;
  }
  return false;
};

const textOf = (value) => (typeof value === "string" ? value.trim() : "");
const linesOf = (code) => String(code ?? "").split("\n");
const countOf = (text, part) => String(text).split(part).length - 1;
const isIndex = (value) => Number.isInteger(value);
const inRange = (value, min, max) => isIndex(value) && value >= min && value <= max;

const pushError = (errors, condition, message) => {
  if (!condition) errors.push(message);
};

const checkPrompt = (check, errors) => {
  const prompt = textOf(check.prompt);
  pushError(errors, prompt.length > 0, "prompt: пустой");
  pushError(errors, prompt.length <= MAX_PROMPT, "prompt: больше 180 символов");
  pushError(errors, !hasEmoji(prompt), "prompt: эмодзи");
};

const checkExplain = (check, errors) => {
  const explain = textOf(check.explain);
  pushError(errors, explain.length >= MIN_EXPLAIN, "explain: короче 20 символов");
  pushError(errors, !hasEmoji(explain), "explain: эмодзи");
};

const checkHints = (check, errors) => {
  const hints = Array.isArray(check.hints) ? check.hints : [];
  pushError(errors, hints.length === 2, "hints: нужна ровно 2 подсказки");
  hints.forEach((hint, index) => {
    const value = textOf(hint);
    pushError(errors, value.length >= MIN_HINT, `hints[${index}]: короче 10 символов`);
    pushError(errors, !hasEmoji(value), `hints[${index}]: эмодзи`);
  });
};

const checkOptions = (check, errors) => {
  const options = Array.isArray(check.options) ? check.options : [];
  pushError(errors, options.length >= 2 && options.length <= 4, "options: нужно 2–4 варианта");
  const seen = new Set();
  options.forEach((option, index) => {
    const value = textOf(option);
    pushError(errors, value.length > 0, `options[${index}]: пустой`);
    pushError(errors, !hasEmoji(value), `options[${index}]: эмодзи`);
    const key = value.toLowerCase();
    pushError(errors, !seen.has(key), `options[${index}]: дубль`);
    seen.add(key);
  });
  pushError(errors, inRange(check.answer, 0, options.length - 1), "answer: вне диапазона вариантов");
};

const narrowOfChoice = (check, errors, total) => {
  if (check.narrow === undefined) return;
  pushError(errors, inRange(check.narrow, 0, total - 1), "narrow: вне диапазона вариантов");
  pushError(errors, check.narrow !== check.answer, "narrow: не может указывать на верный ответ");
};

const narrowOfBug = (check, errors, total) => {
  if (check.narrow === undefined) return;
  const narrow = Array.isArray(check.narrow) ? check.narrow : null;
  pushError(errors, Boolean(narrow), "narrow: нужен массив строк");
  if (!narrow) return;
  pushError(errors, narrow.length >= 2 && narrow.length <= 4, "narrow: нужно 2–4 строки");
  pushError(
    errors,
    narrow.every((line) => inRange(line, 1, total)),
    "narrow: номер строки вне кода"
  );
  pushError(errors, new Set(narrow).size === narrow.length, "narrow: дубли строк");
  pushError(errors, narrow.includes(check.answer), "narrow: не содержит верную строку");
};

const validateCommon = (check) => {
  const errors = [];
  if (!check || typeof check !== "object" || Array.isArray(check)) return ["check: не объект"];
  pushError(errors, TYPE_SET.has(check.type), `type: неизвестный тип ${check.type}`);
  checkPrompt(check, errors);
  checkExplain(check, errors);
  checkHints(check, errors);
  if (check.type === "bug") {
    const lines = linesOf(check.code);
    pushError(errors, textOf(check.code).length > 0, "code: пустой");
    pushError(errors, lines.length >= 2, "code: нужен многострочный сниппет");
    pushError(errors, inRange(check.answer, 1, lines.length), "answer: вне диапазона строк");
    narrowOfBug(check, errors, lines.length);
    return errors;
  }
  checkOptions(check, errors);
  if (check.type === "gap") {
    pushError(errors, textOf(check.code).length > 0, "code: пустой");
    pushError(errors, countOf(check.code, "{{}}") === 1, "gap: нужен ровно один {{}}");
    narrowOfChoice(check, errors, Array.isArray(check.options) ? check.options.length : 0);
  }
  if (check.type === "output") {
    pushError(errors, textOf(check.code).length > 0, "code: пустой");
    narrowOfChoice(check, errors, Array.isArray(check.options) ? check.options.length : 0);
  }
  if (check.type === "choice") {
    narrowOfChoice(check, errors, Array.isArray(check.options) ? check.options.length : 0);
  }
  return errors;
};

const narrowBounds = (check) => {
  if (check.type === "bug") {
    const total = linesOf(check.code).length;
    const source = Array.isArray(check.narrow) ? check.narrow : [];
    return { kind: "lines", total, values: source };
  }
  const total = Array.isArray(check.options) ? check.options.length : 0;
  return {
    kind: "options",
    total,
    values: isIndex(check.narrow) ? [check.narrow] : []
  };
};

/* Детерминированное сужение, если автор не задал narrow:
   choice/gap/output — верный + последний дистрактор;
   bug — верная строка и две соседние в пределах кода. */
const defaultNarrow = (check) => {
  if (check.type === "bug") {
    const total = linesOf(check.code).length;
    const values = [check.answer - 1, check.answer, check.answer + 1].filter(
      (line) => line >= 1 && line <= total
    );
    if (values.length < 2) {
      for (let line = 1; line <= total && values.length < 2; line += 1) {
        if (!values.includes(line)) values.push(line);
      }
    }
    return values.sort((a, b) => a - b);
  }
  const total = Array.isArray(check.options) ? check.options.length : 0;
  if (total < 2) return [];
  for (let index = total - 1; index >= 0; index -= 1) {
    if (index !== check.answer) return [check.answer, index].sort((a, b) => a - b);
  }
  return [check.answer];
};

const keepSet = (check, narrowed, selected) => {
  if (!narrowed) return null;
  const bounds = narrowBounds(check);
  const base =
    bounds.values.length > 0
      ? bounds.values
      : defaultNarrow(check);
  const kept = new Set(base);
  /* Верный вариант не скрывается никогда: narrow для choice/gap/output —
     это дистрактор, который остаётся рядом с ответом. */
  kept.add(check.answer);
  if (isIndex(selected)) kept.add(selected);
  return kept;
};

const answerState = ({ index, correct, selected, checked, ok, narrowed, revealed, keep }) => {
  if (revealed) return index === correct ? "revealed" : "narrowed-out";
  if (checked && ok) return index === correct ? "checked-correct" : "idle";
  if (checked && !ok) {
    if (index === selected) return "checked-wrong";
    if (narrowed && keep && !keep.has(index)) return "narrowed-out";
    return "idle";
  }
  if (index === selected) return "selected";
  if (narrowed && keep && !keep.has(index)) return "narrowed-out";
  return "idle";
};

const normalizeState = (state = {}) => {
  const answer = isIndex(state.answer) ? state.answer : null;
  const checked = Boolean(state.checked);
  const ok = checked && Boolean(state.ok);
  const narrowed = Boolean(state.narrowed);
  const revealed = Boolean(state.revealed);
  return { answer, checked, ok, narrowed, revealed };
};

const baseModel = (check, state) => ({
  kind: check.type,
  prompt: textOf(check.prompt),
  code: null,
  options: null,
  lines: null,
  gap: null,
  mono: false,
  answer: state.answer,
  checked: state.checked,
  ok: state.ok,
  narrowed: state.narrowed,
  revealed: state.revealed,
  locked: state.revealed || (state.checked && state.ok)
});

const optionsModel = (check, state) => {
  const correct = check.answer;
  const keep = keepSet(check, state.narrowed, state.answer);
  return check.options.map((text, index) => ({
    index,
    text: String(text),
    state: answerState({
      index,
      correct,
      selected: state.answer,
      checked: state.checked,
      ok: state.ok,
      narrowed: state.narrowed,
      revealed: state.revealed,
      keep
    })
  }));
};

const modelOfChoice = (check, state) => ({
  ...baseModel(check, state),
  options: optionsModel(check, state)
});

const modelOfGap = (check, state) => {
  const parts = String(check.code).split("{{}}");
  return {
    ...baseModel(check, state),
    code: check.code,
    mono: true,
    gap: {
      before: parts[0] || "",
      after: parts[1] || "",
      filled: isIndex(state.answer) ? String(check.options[state.answer] ?? "") : ""
    },
    options: optionsModel(check, state)
  };
};

const modelOfOutput = (check, state) => ({
  ...baseModel(check, state),
  code: check.code,
  mono: true,
  options: optionsModel(check, state)
});

const modelOfBug = (check, state) => {
  const correct = check.answer;
  const keep = keepSet(check, state.narrowed, state.answer);
  return {
    ...baseModel(check, state),
    code: check.code,
    mono: true,
    lines: linesOf(check.code).map((text, index) => {
      const n = index + 1;
      return {
        n,
        text,
        state: answerState({
          index: n,
          correct,
          selected: state.answer,
          checked: state.checked,
          ok: state.ok,
          narrowed: state.narrowed,
          revealed: state.revealed,
          keep
        })
      };
    })
  };
};

const PARSERS = {
  choice: (raw) => {
    const value = String(raw ?? "").trim();
    return /^\d+$/.test(value) ? Number(value) : null;
  },
  gap: (raw) => {
    const value = String(raw ?? "").trim();
    return /^\d+$/.test(value) ? Number(value) : null;
  },
  output: (raw) => {
    const value = String(raw ?? "").trim();
    return /^\d+$/.test(value) ? Number(value) : null;
  },
  bug: (raw) => {
    const value = String(raw ?? "").trim();
    if (!/^\d+$/.test(value)) return null;
    const number = Number(value);
    return number >= 1 ? number : null;
  }
};

const correctTextOf = (check) => {
  if (check.type === "bug") {
    const line = linesOf(check.code)[check.answer - 1] ?? "";
    return `Строка ${check.answer}: ${line.trim()}`;
  }
  return String(check.options[check.answer] ?? "");
};

const resultOf = (check, { ok, attempt, checked }) => {
  if (!checked) return null;
  const tries = Math.max(0, Math.min(3, Math.trunc(Number(attempt) || 0)));
  const correctText = correctTextOf(check);
  if (ok) {
    return {
      tone: "ok",
      title: "Верно",
      correctText,
      explain: check.explain,
      hint: null,
      narrowed: false,
      revealed: false,
      checked: true
    };
  }
  if (tries >= 3) {
    return {
      tone: "reveal",
      title: "Разбор",
      correctText,
      explain: check.explain,
      hint: null,
      narrowed: false,
      revealed: true,
      checked: true
    };
  }
  return {
    tone: "bad",
    title: "Пока нет",
    correctText,
    explain: check.explain,
    hint: check.hints[tries - 1] || null,
    narrowed: tries === 2,
    revealed: false,
    checked: true
  };
};

const STATE_CLASS = {
  selected: "is-selected",
  "checked-correct": "is-correct",
  "checked-wrong": "is-wrong",
  "narrowed-out": "is-dimmed",
  revealed: "is-correct"
};

const STATE_WORD = {
  selected: "выбран",
  "checked-correct": "верно",
  "checked-wrong": "неверно",
  "narrowed-out": "исключён",
  revealed: "верный ответ"
};

const optionHtml = (model) => {
  const items = model.options || [];
  return `
    <div class="theory-options" role="group" aria-label="Варианты ответа">
      ${items
        .map((option) => {
          const classes = ["theory-option", STATE_CLASS[option.state] || ""]
            .filter(Boolean)
            .join(" ");
          const pressed =
            option.state === "selected" ||
            option.state === "checked-correct" ||
            option.state === "checked-wrong" ||
            option.state === "revealed";
          const disabled =
            option.state === "narrowed-out" || model.locked || option.state === "revealed";
          const word = STATE_WORD[option.state];
          const key = OPTION_KEYS[option.index] || String(option.index + 1);
          const label = `Вариант ${key}: ${option.text}${word ? `, ${word}` : ""}`;
          return `<button class="${classes}" type="button" data-action="theory-pick" data-pick="${option.index}"
            aria-pressed="${pressed}" aria-label="${escapeHtml(label)}"${disabled ? " disabled" : ""}>
            <span class="theory-option__key" aria-hidden="true">${key}</span>
            <span class="theory-option__text${model.mono ? " is-mono" : ""}">${escapeHtml(option.text)}</span>
          </button>`;
        })
        .join("")}
    </div>`;
};

const linesHtml = (model) => `
  <div class="theory-code theory-code--lines" role="group" aria-label="Строки кода">
    ${(model.lines || [])
      .map((line) => {
        const classes = ["theory-line", STATE_CLASS[line.state] || ""]
          .filter(Boolean)
          .join(" ");
        const pressed =
          line.state === "selected" ||
          line.state === "checked-correct" ||
          line.state === "checked-wrong" ||
          line.state === "revealed";
        const disabled = line.state === "narrowed-out" || model.locked;
        const word = STATE_WORD[line.state];
        const label = `Строка ${line.n}: ${line.text.trim()}${word ? `, ${word}` : ""}`;
        return `<button class="${classes}" type="button" data-action="theory-pick" data-pick="${line.n}"
          aria-pressed="${pressed}" aria-label="${escapeHtml(label)}"${disabled ? " disabled" : ""}>
          <span class="theory-line__n" aria-hidden="true">${line.n}</span>
          <span class="theory-line__code">${escapeHtml(line.text)}</span>
        </button>`;
      })
      .join("")}
  </div>`;

const gapHtml = (model) => `
  <pre class="theory-code theory-code--gap"><code>${escapeHtml(model.gap.before)}<span class="theory-gap${
    model.checked && model.ok ? " is-filled" : ""
  }">${escapeHtml(model.gap.filled || "?")}</span>${escapeHtml(model.gap.after)}</code></pre>
  ${optionHtml(model)}`;

const outputHtml = (model) => `
  <pre class="theory-code"><code>${escapeHtml(model.code)}</code></pre>
  ${optionHtml(model)}`;

const renderers = {
  choice: optionHtml,
  gap: gapHtml,
  bug: linesHtml,
  output: outputHtml
};

const modelFor = {
  choice: modelOfChoice,
  gap: modelOfGap,
  bug: modelOfBug,
  output: modelOfOutput
};

const validateOf = {
  choice: validateCommon,
  gap: validateCommon,
  bug: validateCommon,
  output: validateCommon
};

export const MECHANICS = Object.freeze({
  choice: Object.freeze({
    type: "choice",
    validate: validateOf.choice,
    model: (check, state) => modelOfChoice(check, normalizeState(state)),
    parseAnswer: PARSERS.choice,
    check: (check, answer) => ({ ok: answer === check.answer, correct: check.answer }),
    result: resultOf,
    render: renderers.choice
  }),
  gap: Object.freeze({
    type: "gap",
    validate: validateOf.gap,
    model: (check, state) => modelOfGap(check, normalizeState(state)),
    parseAnswer: PARSERS.gap,
    check: (check, answer) => ({ ok: answer === check.answer, correct: check.answer }),
    result: resultOf,
    render: renderers.gap
  }),
  bug: Object.freeze({
    type: "bug",
    validate: validateOf.bug,
    model: (check, state) => modelOfBug(check, normalizeState(state)),
    parseAnswer: PARSERS.bug,
    check: (check, answer) => ({ ok: answer === check.answer, correct: check.answer }),
    result: resultOf,
    render: renderers.bug
  }),
  output: Object.freeze({
    type: "output",
    validate: validateOf.output,
    model: (check, state) => modelOfOutput(check, normalizeState(state)),
    parseAnswer: PARSERS.output,
    check: (check, answer) => ({ ok: answer === check.answer, correct: check.answer }),
    result: resultOf,
    render: renderers.output
  })
});

/* Пятая механика подключается одним объектом с теми же шестью методами. */
export const mechanicFor = (type) => MECHANICS[type] || null;

/* Битая/неизвестная проверка не роняет экран: карточка становится read-only. */
export const isUsableCheck = (check) => {
  const mechanic = mechanicFor(check && check.type);
  return Boolean(mechanic) && mechanic.validate(check).length === 0;
};

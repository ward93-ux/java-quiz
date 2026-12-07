/* Волна 2d: построчный diff для экрана задачи практики.
   Чистые функции без DOM: нормализация как в checkOutput, LCS по строкам,
   сводка, «(пусто)», лимит 200 строк на сторону. */

export const MAX_DIFF_LINES = 200;

/* Ровно правило checkOutput (js/runner.js): CRLF → LF и trim.
   Одиночный \r не нормализуем — иначе diff разойдётся с вердиктом. */
export const normalizeDiffText = (value) =>
  String(value ?? "").replace(/\r\n/g, "\n").trim();

export const splitDiffLines = (text) => (text === "" ? [] : text.split("\n"));

const clampLimit = (limit) => {
  const value = Math.floor(Number(limit));
  if (!Number.isFinite(value) || value <= 0) return MAX_DIFF_LINES;
  return Math.min(value, MAX_DIFF_LINES);
};

/* Суффиксная DP-таблица LCS: dp[i][j] — LCS строк i.. и j..
   Память — Uint16Array(n * m) ≤ 200 × 200 = 40 000 ячеек. */
const lcsTable = (left, right) => {
  const n = left.length;
  const m = right.length;
  const dp = new Uint16Array(n * m);
  const at = (i, j) => (i >= n || j >= m ? 0 : dp[i * m + j]);

  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[i * m + j] =
        left[i] === right[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
    }
  }

  return { at, n, m };
};

/* Один проход по LCS: equal → ok; иначе при dp[i+1][j] >= dp[i][j+1] —
   строка только в ожидаемом (del), иначе только в полученном (ins). */
const align = (expectedLines, actualLines) => {
  const { at, n, m } = lcsTable(expectedLines, actualLines);
  const ops = [];
  let i = 0;
  let j = 0;

  while (i < n || j < m) {
    if (i < n && j < m && expectedLines[i] === actualLines[j]) {
      ops.push({ type: "ok", num: i + 1, text: expectedLines[i] });
      i += 1;
      j += 1;
      continue;
    }
    if (j < m && (i >= n || at(i + 1, j) < at(i, j + 1))) {
      ops.push({ type: "ins", num: j + 1, text: actualLines[j] });
      j += 1;
      continue;
    }
    ops.push({ type: "del", num: i + 1, text: expectedLines[i] });
    i += 1;
  }

  return ops;
};

/* Подряд идущие del/ins — один хунк. В хунке D удалений, I вставок:
   k = min(D, I) пар, остаток удалений → miss, остаток вставок → extra.
   Порядок внутри хунка: пары → пропуски → лишние. */
const groupHunks = (ops) => {
  const lines = [];
  const counts = { changed: 0, missing: 0, extra: 0 };
  let index = 0;

  while (index < ops.length) {
    const op = ops[index];
    if (op.type === "ok") {
      lines.push({ type: "ok", num: op.num, text: op.text });
      index += 1;
      continue;
    }

    const removed = [];
    const inserted = [];
    while (index < ops.length && ops[index].type !== "ok") {
      if (ops[index].type === "del") removed.push(ops[index]);
      else inserted.push(ops[index]);
      index += 1;
    }

    const pairs = Math.min(removed.length, inserted.length);
    for (let pair = 0; pair < pairs; pair += 1) {
      lines.push({
        type: "pair",
        num: removed[pair].num,
        exp: removed[pair].text,
        got: inserted[pair].text,
      });
      counts.changed += 1;
    }
    for (let rest = pairs; rest < removed.length; rest += 1) {
      lines.push({ type: "miss", num: removed[rest].num, text: removed[rest].text });
      counts.missing += 1;
    }
    for (let rest = pairs; rest < inserted.length; rest += 1) {
      lines.push({ type: "extra", num: inserted[rest].num, text: inserted[rest].text });
      counts.extra += 1;
    }
  }

  return { lines, counts };
};

/* Пустой нормализованный вывод: строк полученного нет; первая ожидаемая
   строка становится парой с «(пусто)», остальные — пропусками. */
const emptyOutputLines = (expectedLines) => {
  const lines = [];
  if (!expectedLines.length) return { lines, counts: { changed: 0, missing: 0, extra: 0 } };
  lines.push({ type: "pair", num: 1, exp: expectedLines[0], got: "", empty: true });
  for (let index = 1; index < expectedLines.length; index += 1) {
    lines.push({ type: "miss", num: index + 1, text: expectedLines[index] });
  }
  return {
    lines,
    counts: { changed: 1, missing: expectedLines.length - 1, extra: 0 },
  };
};

/* diffOutput(expected, actual) → модель результата.
   - lines: ok / pair / miss / extra в порядке вывода;
   - changed / missing / extra — счётчики для сводки;
   - total — число строк вывода для «Показать все N строк»;
   - truncated — сработал ли лимит 200 строк на сторону. */
export const diffOutput = (expected, actual, options = {}) => {
  const limit = clampLimit(options.limit);
  const expectedAll = splitDiffLines(normalizeDiffText(expected));
  const actualAll = splitDiffLines(normalizeDiffText(actual));
  const expectedLines = expectedAll.slice(0, limit);
  const actualLines = actualAll.slice(0, limit);
  const truncated = expectedAll.length > limit || actualAll.length > limit;

  let groups;
  if (actualAll.length === 0) groups = emptyOutputLines(expectedLines);
  else groups = groupHunks(align(expectedLines, actualLines));

  const { lines, counts } = groups;
  return {
    lines,
    ...counts,
    expectedCount: expectedLines.length,
    total: expectedLines.length + counts.extra,
    truncated,
    limit,
  };
};

const escapeSummary = (value) => String(value);

/* Сводка: числа в <b>, первая буква — заглавная. Слово «не совпало» живёт
   в строке статуса, поэтому здесь только объём: «1 строка», «2 строки,
   не хватает 1», «Лишняя 1». */
const lineWord = (count) => {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return "строка";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "строки";
  return "строк";
};

export const summaryHtml = ({ changed = 0, missing = 0, extra = 0 } = {}) => {
  const parts = [];
  if (changed) {
    parts.push(`<b>${escapeSummary(changed)}</b> ${lineWord(changed)}`);
  }
  if (missing) parts.push(`${changed ? "не хватает" : "Не хватает"} <b>${escapeSummary(missing)}</b>`);
  if (extra) {
    parts.push(`${extra === 1 ? "лишняя" : "лишних"} <b>${escapeSummary(extra)}</b>`);
  }
  const text = parts.join(", ");
  if (!text) return "";
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export const summaryText = (counts) =>
  summaryHtml(counts)
    .replace(/<[^>]+>/g, "")
    .trim();

/* Кнопка свёртки показывается при N > 8 (в C-11 — 10 строк). */
export const showAllThreshold = 8;
export const shouldShowAllButton = (diff) => Boolean(diff && diff.total > showAllThreshold);

export const emptyMarker = "(пусто)";

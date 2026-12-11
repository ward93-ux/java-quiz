/* Волна 2d: редактор кода задачи практики.
   contenteditable с явной моделью текста: модель — строка, DOM — её проекция
   (логическая строка = один или несколько блоков .ed-line, продолжение —
   .ed-line--cont). Каретка/выделение/IME — нативные; пересборка DOM только
   после завершённого ввода, каретка восстанавливается по смещению в модели.

   Чистые функции (layoutCode, applyEnter, applyBrace, insertSnippet,
   createUndoStack, readWrap/writeWrap, createViewportWatcher) не трогают DOM
   на уровне модуля и покрыты unit-тестами. */

import { highlightJavaHtml } from "./code-highlight.js?v=0.261";
import { exitFullscreen, getFullscreenState } from "./telegram.js?v=0.261";

export const WRAP_KEY = "java-quiz.ui.v1";
export const LINE_HEIGHT = 24;
export const CONT_INDENT_PX = 38;
export const CONT_INDENT_CHARS = 4;
export const MIN_HEIGHT_WIDE = 160;
export const MIN_HEIGHT_NARROW = 144;
export const MIN_HEIGHT_CODE_MODE = 176;
export const NARROW_WIDTH = 340;
export const SAVE_DEBOUNCE_MS = 300;
export const AUTO_EXIT_MIN_AREA = 120;
export const AUTO_EXIT_DEBOUNCE_MS = 150;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const widthOfChar = (char) => (char === "\t" ? 4 : 1);

export const textWidth = (text) => {
  let width = 0;
  for (const char of String(text ?? "")) width += widthOfChar(char);
  return width;
};

const clampCols = (cols) => {
  const value = Math.floor(Number(cols));
  if (!Number.isFinite(value) || value <= 0) return 8;
  return Math.max(8, value);
};

/* Длина куска, который влезает в limit колонок. Пробел остаётся в конце
   первого сегмента (визуально невидим), перенос — после него; без пробела
   внутри лимита — жёсткий разрыв. Таб — 4 колонки, внутри таба не рвём. */
const segmentCut = (text, limit) => {
  let width = 0;
  let hard = 0;
  let lastSpace = -1;

  for (let index = 0; index < text.length; index += 1) {
    const size = widthOfChar(text[index]);
    if (width + size > limit) break;
    width += size;
    hard = index + 1;
    if (text[index] === " ") lastSpace = index + 1;
  }

  if (hard === 0) return 1;
  if (hard < text.length && lastSpace > 0) return lastSpace;
  return hard;
};

/* layoutCode(text, cols, wrap) → [{ line, segments: [{ text, cont }], visualRows }] */
export const layoutCode = (text, cols, wrap = true) => {
  const source = String(text ?? "");
  const safeCols = clampCols(cols);
  const contCols = Math.max(4, safeCols - CONT_INDENT_CHARS);

  return source.split("\n").map((line, lineIndex) => {
    if (!wrap || line === "") {
      return { line: lineIndex, segments: [{ text: line, cont: false }], visualRows: 1 };
    }

    const segments = [];
    let rest = line;
    let limit = safeCols;

    while (rest.length > 0) {
      if (textWidth(rest) <= limit) {
        segments.push({ text: rest, cont: segments.length > 0 });
        rest = "";
        break;
      }
      const cut = segmentCut(rest, limit);
      segments.push({ text: rest.slice(0, cut), cont: segments.length > 0 });
      rest = rest.slice(cut);
      limit = contCols;
    }

    if (!segments.length) segments.push({ text: "", cont: false });
    return { line: lineIndex, segments, visualRows: segments.length };
  });
};

/* Enter: отступ = ведущие пробелы строки; после «{» — +4; перед «}» — без +4. */
export const applyEnter = (text, caret) => {
  const source = String(text ?? "");
  const position = clamp(Number(caret) || 0, 0, source.length);
  const lineStart = source.lastIndexOf("\n", position - 1) + 1;
  const lineBefore = source.slice(lineStart, position);
  const leading = (lineBefore.match(/^[ \t]*/) || [""])[0];
  const prefix = source.slice(0, position);
  const trimmed = prefix.replace(/[ \t]+$/, "");
  const nextNonSpace = source.slice(position).match(/^[ \t]*(\S)/);
  const indent = trimmed.endsWith("{") ? `${leading}    ` : leading;
  const insert = `\n${indent}`;
  return {
    text: `${prefix}${insert}${source.slice(position)}`,
    caret: position + insert.length,
  };
};

/* Ввод «}» в строке, где до каретки только пробелы (≥ 4): отступ минус 4.
   caret — позиция сразу после введённой «}». */
export const applyBrace = (text, caret) => {
  const source = String(text ?? "");
  const position = clamp(Number(caret) || 0, 0, source.length);
  const lineStart = source.lastIndexOf("\n", position - 1) + 1;
  const before = source.slice(lineStart, position);
  if (!before.endsWith("}")) return { text: source, caret: position };
  const prefix = before.slice(0, -1);
  if (!/^[ \t]+$/.test(prefix) || prefix.length < 4) return { text: source, caret: position };
  /* Убираем 4 пробела непосредственно перед «}», саму скобку оставляем. */
  return {
    text: `${source.slice(0, position - 5)}${source.slice(position - 1)}`,
    caret: position - 4,
  };
};

export const insertSnippet = (text, start, end, snippet) => {
  const source = String(text ?? "");
  const from = clamp(Number(start) || 0, 0, source.length);
  const to = clamp(Number(end) || from, from, source.length);
  const payload = String(snippet ?? "").replace(/\r\n/g, "\n");
  return {
    text: `${source.slice(0, from)}${payload}${source.slice(to)}`,
    caret: from + payload.length,
  };
};

/* Стек отмены: снимки { text, caret }, склейка 400 мс, максимум 50. */
export const createUndoStack = ({ now = () => Date.now(), limit = 50, mergeMs = 400 } = {}) => {
  const past = [];
  const future = [];
  let lastAt = 0;

  return {
    record(state) {
      const time = now();
      if (past.length && time - lastAt < mergeMs) {
        lastAt = time;
        return false;
      }
      past.push({ text: String(state.text ?? ""), caret: Number(state.caret) || 0 });
      if (past.length > limit) past.shift();
      lastAt = time;
      future.length = 0;
      return true;
    },
    undo(current) {
      const state = past.pop();
      if (!state) return null;
      future.push({ text: String(current.text ?? ""), caret: Number(current.caret) || 0 });
      lastAt = 0;
      return state;
    },
    redo(current) {
      const state = future.pop();
      if (!state) return null;
      past.push({ text: String(current.text ?? ""), caret: Number(current.caret) || 0 });
      lastAt = 0;
      return state;
    },
    clear() {
      past.length = 0;
      future.length = 0;
      lastAt = 0;
    },
    get sizes() {
      return { undo: past.length, redo: future.length };
    },
  };
};

const readRaw = (raw) => {
  if (typeof raw !== "string" || raw === "") return true;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed.wrap === "boolean" ? parsed.wrap : true;
  } catch (error) {
    return true;
  }
};

/* Отсутствие ключа, битый JSON, не-boolean wrap → перенос включён. */
export const readWrap = (storage) => {
  try {
    if (!storage) return true;
    return readRaw(storage.getItem(WRAP_KEY));
  } catch (error) {
    return true;
  }
};

export const writeWrap = (storage, wrap) => {
  try {
    if (!storage) return false;
    storage.setItem(WRAP_KEY, JSON.stringify({ v: 1, wrap: Boolean(wrap) }));
    return true;
  } catch (error) {
    return false;
  }
};

/* Auto-exit fullscreen из редактора при клавиатуре: area = vvh - --topbar-h. */
export const shouldAutoExit = ({
  height,
  topbarH,
  focused = false,
  codeMode = false,
  fullscreen = false,
  done = false,
} = {}) => {
  if (height === null || height === undefined) return false;
  if (topbarH === null || topbarH === undefined) return false;
  const area = Number(height) - Number(topbarH);
  if (!Number.isFinite(area)) return false;
  return Boolean(fullscreen && codeMode && focused && !done && area < AUTO_EXIT_MIN_AREA);
};

/* Высота видимой области для --vvh: visualViewport.height, а при pinch-zoom
   (scale > 1.01) значение не применяем; без API — innerHeight. */
export const viewportHeight = (win) => {
  if (!win) return 0;
  const vv = win.visualViewport;
  if (vv && Number(vv.scale) > 1.01) return null;
  return vv && Number(vv.height) > 0 ? Number(vv.height) : Number(win.innerHeight) || 0;
};

/* Один идемпотентный подписчик: visualViewport.resize/scroll (если API есть)
   + window.resize всегда + orientationchange; одно изменение — один вызов
   onViewport после requestAnimationFrame-дедупликации. */
export const createViewportWatcher = ({ win, onViewport, schedule, cancel } = {}) => {
  let bound = false;
  let destroyed = false;
  let frame = null;
  const registered = [];

  const scheduleFrame =
    schedule ||
    ((callback) => {
      if (win && typeof win.requestAnimationFrame === "function") {
        return win.requestAnimationFrame(callback);
      }
      return setTimeout(callback, 16);
    });
  const cancelFrame =
    cancel ||
    ((handle) => {
      if (win && typeof win.cancelAnimationFrame === "function") win.cancelAnimationFrame(handle);
      else clearTimeout(handle);
    });

  const handler = () => {
    if (destroyed || frame !== null) return;
    frame = scheduleFrame(() => {
      frame = null;
      if (!destroyed) onViewport();
    });
  };

  const add = (target, type) => {
    if (!target || typeof target.addEventListener !== "function") return;
    target.addEventListener(type, handler, { passive: true });
    registered.push([target, type]);
  };

  return {
    bind() {
      if (bound || destroyed || !win) return this;
      bound = true;
      const vv = win.visualViewport;
      if (vv) {
        add(vv, "resize");
        add(vv, "scroll");
      }
      add(win, "resize");
      add(win, "orientationchange");
      return this;
    },
    destroy() {
      destroyed = true;
      if (frame !== null) cancelFrame(frame);
      frame = null;
      registered.splice(0).forEach(([target, type]) => {
        target.removeEventListener(type, handler);
      });
    },
    get bound() {
      return bound;
    },
    trigger: handler,
  };
};

const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const TEXT_NODE = 3;
const isContinuation = (block) => block.classList.contains("ed-line--cont");

const blocksOf = (root) => [...root.querySelectorAll(".ed-line")];

const readInline = (block) => {
  let text = "";
  const walk = (node) => {
    node.childNodes.forEach((child) => {
      if (child.nodeType === TEXT_NODE) text += child.nodeValue;
      else if (child.nodeName === "BR") return;
      else walk(child);
    });
  };
  walk(block);
  return text;
};

const readModel = (root) => {
  const blocks = blocksOf(root);
  let text = blocks.length ? "" : root.textContent || "";
  blocks.forEach((block, index) => {
    if (index > 0 && !isContinuation(block)) text += "\n";
    text += readInline(block);
  });
  return text.replace(/\u00a0/g, " ");
};

const modelLength = (root) => readModel(root).length;

const blockStarts = (blocks) => {
  let offset = 0;
  const starts = [];
  blocks.forEach((block, index) => {
    if (index > 0 && !isContinuation(block)) offset += 1;
    starts.push(offset);
    offset += readInline(block).length;
  });
  return starts;
};

const textNodesOf = (block) => {
  const nodes = [];
  const walk = (node) => {
    node.childNodes.forEach((child) => {
      if (child.nodeType === TEXT_NODE) nodes.push(child);
      else if (child.nodeName !== "BR") walk(child);
    });
  };
  walk(block);
  return nodes;
};

const textOfFirstChildren = (element, count) => {
  let total = 0;
  const limit = Math.min(count, element.childNodes.length);
  for (let index = 0; index < limit; index += 1) {
    const child = element.childNodes[index];
    if (child.nodeType === TEXT_NODE) total += child.nodeValue.length;
    else if (child.nodeName !== "BR") total += child.textContent.length;
  }
  return total;
};

const boundaryOffset = (block, node, offset) => {
  if (node === block) return textOfFirstChildren(block, offset);
  let total = 0;
  let found = null;

  const walk = (parent) => {
    for (let index = 0; index < parent.childNodes.length; index += 1) {
      const child = parent.childNodes[index];
      if (child === node) {
        if (child.nodeType === TEXT_NODE) {
          total += Math.min(offset, child.nodeValue.length);
          found = total;
        } else {
          found = total + textOfFirstChildren(child, offset);
        }
        return true;
      }
      if (child.nodeType === TEXT_NODE) total += child.nodeValue.length;
      else if (child.nodeName !== "BR" && walk(child)) return true;
    }
    return false;
  };

  walk(block);
  return found === null ? readInline(block).length : found;
};

const offsetInRoot = (root, node, offset) => {
  if (!node || !root.contains(node)) return null;
  if (node === root) {
    const blocks = blocksOf(root);
    const starts = blockStarts(blocks);
    if (!blocks.length) return 0;
    const last = blocks.length - 1;
    const total = starts[last] + readInline(blocks[last]).length;
    if (offset <= 0) return 0;
    if (offset >= root.childNodes.length) return total;
    const child = root.childNodes[offset];
    const index = blocks.findIndex(
      (block) =>
        block === child ||
        (child.nodeType === 1 && child.contains(block)) ||
        (child.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
    );
    return index >= 0 ? starts[index] : total;
  }
  const block =
    node.nodeType === TEXT_NODE
      ? node.parentElement && node.parentElement.closest(".ed-line")
      : node.closest && node.closest(".ed-line");
  if (!block) return null;
  const blocks = blocksOf(root);
  const index = blocks.indexOf(block);
  if (index < 0) return null;
  const starts = blockStarts(blocks);
  return starts[index] + boundaryOffset(block, node, offset);
};

const selectionOffsets = (root) => {
  const selection = window.getSelection();
  if (!selection || !selection.rangeCount || !root.contains(selection.anchorNode)) return null;
  const start = offsetInRoot(root, selection.anchorNode, selection.anchorOffset);
  const end = offsetInRoot(root, selection.focusNode, selection.focusOffset);
  if (start === null || end === null) return null;
  return { start: Math.min(start, end), end: Math.max(start, end) };
};

const setCaretOffset = (root, offset) => {
  const blocks = blocksOf(root);
  if (!blocks.length) return;
  const starts = blockStarts(blocks);
  const limit = starts[blocks.length - 1] + readInline(blocks[blocks.length - 1]).length;
  const position = clamp(offset, 0, limit);

  let blockIndex = 0;
  for (let index = 0; index < blocks.length; index += 1) {
    if (starts[index] <= position) blockIndex = index;
  }
  const block = blocks[blockIndex];
  const within = position - starts[blockIndex];
  const nodes = textNodesOf(block);
  const range = document.createRange();

  let placed = false;
  let consumed = 0;
  for (const node of nodes) {
    const length = node.nodeValue.length;
    if (within <= consumed + length) {
      range.setStart(node, Math.max(0, within - consumed));
      placed = true;
      break;
    }
    consumed += length;
  }

  if (!placed) {
    if (nodes.length) {
      const last = nodes[nodes.length - 1];
      range.setStart(last, last.nodeValue.length);
    } else {
      range.setStart(block, 0);
    }
  }

  range.collapse(true);
  const selection = window.getSelection();
  if (!selection) return;
  selection.removeAllRanges();
  selection.addRange(range);
};

export const mountTaskEditor = (options) => {
  const {
    view,
    task,
    preview = false,
    initialValue = "",
    starter = "",
    save = null,
    onValueChange = null,
  } = options;

  const root = view.querySelector(".code-editor");
  const section = view.querySelector(".task-editor");
  const ins = view.querySelector(".ins");
  const actions = view.querySelector(".actionbar");
  const result = view.querySelector("#task-result");
  const wrapButton = view.querySelector('[data-action="toggle-wrap"]');
  const resetButton = view.querySelector('[data-action="reset-task"]');
  const condButton = document.getElementById("topbar-condition");
  const condBox = view.querySelector(".cond--code");
  const fade = view.querySelector(".ed-fade");
  const arrow = view.querySelector(".edge__arrow");

  if (!root || !section) return null;

  const controller = new AbortController();
  const signal = controller.signal;

  const initialModel = String(initialValue ?? "").replace(/\r\n/g, "\n");
  let model = initialModel;
  /* Режим «показано решение»: значение живёт только в модели, ни одна
     точка сохранения не пишет его в practice[id].code (AC-46, §7.2). */
  let solutionPreview = false;
  let wrap = readWrap(typeof localStorage === "undefined" ? null : localStorage);
  let cols = 38;
  let charWidth = 9.6;
  let focused = false;
  let composing = false;
  let codeMode = false;
  let conditionOpen = false;
  let destroyed = false;
  let savedScrollY = 0;
  let lastSaved = model;
  let saveTimer = 0;
  let scrollFrame = null;
  let compositionBase = null;
  let lastCaret = model.length;
  let activeLine = 1;
  let errorLine = null;
  const stack = createUndoStack();
  const measure = document.createElement("span");

  measure.className = "ed-measure";
  measure.setAttribute("aria-hidden", "true");

  const clearSaveTimer = () => {
    if (saveTimer) {
      window.clearTimeout(saveTimer);
      saveTimer = 0;
    }
  };

  const saveDraft = (force = false) => {
    clearSaveTimer();
    if (preview || !save || solutionPreview) return false;
    if (!force && model === lastSaved) return false;
    lastSaved = model;
    try {
      save(model);
    } catch (error) {
      /* черновик не должен ломать ввод */
    }
    return true;
  };

  const scheduleSave = () => {
    if (preview || !save || solutionPreview) return;
    clearSaveTimer();
    saveTimer = window.setTimeout(() => {
      saveTimer = 0;
      saveDraft(false);
    }, SAVE_DEBOUNCE_MS);
  };

  /* Первый пользовательский ввод после показа решения делает значение
     обычным черновиком — дальше оно сохраняется как раньше. */
  const releaseSolutionPreview = () => {
    if (solutionPreview) solutionPreview = false;
  };

  const writeVvh = () => {
    if (!codeMode) return true;
    const height = viewportHeight(window);
    if (height === null) {
      /* pinch-zoom: значение не применяем, остаётся 100dvh, cols не трогаем */
      document.documentElement.style.removeProperty("--vvh");
      return false;
    }
    if (!height) return true;
    document.documentElement.style.setProperty("--vvh", `${height}px`);
    return true;
  };

  const updateEditorOverflow = () => {
    const maxScroll = root.scrollWidth - root.clientWidth;
    const overflow = !wrap && maxScroll > 1;
    const atEnd = root.scrollLeft >= maxScroll - 1;
    const visible = overflow && !atEnd;
    if (fade) fade.hidden = !visible;
    if (arrow) arrow.hidden = !visible;
  };

  const updateInsOverflow = () => {
    if (!ins) return;
    const overflow = ins.scrollWidth > ins.clientWidth + 1;
    const atEnd = ins.scrollLeft >= ins.scrollWidth - ins.clientWidth - 1;
    ins.classList.toggle("is-scroll", overflow);
    ins.classList.toggle("is-end", overflow && atEnd);
  };

  const measureChar = () => {
    const style = window.getComputedStyle(root);
    measure.style.cssText = `position:absolute;visibility:hidden;white-space:pre;pointer-events:none;left:-9999px;top:0;font-family:${style.fontFamily};font-size:${style.fontSize};line-height:${style.lineHeight};letter-spacing:${style.letterSpacing};`;
    measure.textContent = "0".repeat(10);
    if (!measure.isConnected) document.body.appendChild(measure);
    const width = measure.getBoundingClientRect().width / 10;
    if (width > 1) charWidth = width;
  };

  const measureCols = () => {
    const style = window.getComputedStyle(root);
    const padding =
      (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0);
    const width = root.clientWidth - padding;
    if (width <= 0) return cols;
    return Math.max(8, Math.floor(width / charWidth));
  };

  const updateHeight = (layout) => {
    const rows = layout.reduce((total, line) => total + line.visualRows, 0);
    const narrow = window.innerWidth <= NARROW_WIDTH;
    const minimum = narrow ? MIN_HEIGHT_NARROW : MIN_HEIGHT_WIDE;
    if (codeMode) {
      root.style.height = "";
      root.style.minHeight = `${MIN_HEIGHT_CODE_MODE}px`;
      return;
    }
    const maxHeight = Math.max(minimum, Math.floor((window.innerHeight || 844) * 0.4));
    const height = Math.min(Math.max(rows * LINE_HEIGHT, minimum), maxHeight);
    root.style.height = `${height}px`;
    root.style.minHeight = "";
  };

  const lineAtCaret = (offset) => {
    const safe = clamp(Number(offset) || 0, 0, model.length);
    return (model.slice(0, safe).match(/\n/g) || []).length + 1;
  };

  const paintLineState = () => {
    root.querySelectorAll(".ed-line").forEach((line) => {
      if (line.classList.contains("ed-line--cont")) return;
      const number = Number(line.dataset.line);
      line.classList.toggle("is-active", number === activeLine);
      line.classList.toggle("is-error", number === errorLine);
    });
  };

  const render = (caretOffset, layoutInput) => {
    const layout = layoutInput || layoutCode(model, cols, wrap);
    const previousScroll = root.scrollTop;
    let html = "";

    layout.forEach((line) => {
      /* Продолжение переноса выравниваем по отступу самой строки, иначе
         «World!»);» уезжает к левому краю и читается как новая строка. */
      const lead = (line.segments[0] && line.segments[0].text.match(/^ */)[0].length) || 0;
      const contIndent = Math.max(lead + 1, 4);

      line.segments.forEach((segment, index) => {
        const continuation = index > 0;
        const className = continuation ? "ed-line ed-line--cont" : "ed-line";
        const style = continuation ? ` style="padding-left:calc(${contIndent}ch + 2px)"` : "";
        const content =
          segment.text === ""
            ? "<br>"
            : `<span class="ed-seg">${highlightJavaHtml(segment.text, escapeHtml)}</span>`;
        html += `<div class="${className}"${style} data-line="${line.line + 1}">${content}</div>`;
      });
    });

    root.innerHTML = html;
    root.scrollTop = previousScroll;
    lastCaret = caretOffset === null || caretOffset === undefined ? lastCaret : caretOffset;
    activeLine = lineAtCaret(lastCaret);
    paintLineState();
    if (focused && lastCaret !== null) setCaretOffset(root, lastCaret);
    updateHeight(layout);
    updateEditorOverflow();
    if (focused) scrollCaretIntoView();
    return layout;
  };

  const scrollCaretIntoView = () => {
    if (!focused) return;
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return;
    const range = selection.getRangeAt(0);
    if (!root.contains(range.startContainer)) return;
    if (root.scrollHeight <= root.clientHeight + 1) {
      root.scrollTop = 0;
      return;
    }
    const rect = range.getBoundingClientRect();
    const rootRect = root.getBoundingClientRect();
    const caretTop = rect.top - rootRect.top + root.scrollTop;
    root.scrollTop = clamp(
      caretTop - root.clientHeight + LINE_HEIGHT * 2,
      0,
      root.scrollHeight - root.clientHeight
    );
  };

  const currentCaret = () => {
    const offsets = selectionOffsets(root);
    return offsets ? offsets.start : lastCaret;
  };

  /* Выделение заменяется вводом (Enter/}): берём модель без выделенного
     куска, каретка — на месте начала выделения. */
  /* Удаление ведём по модели: нативный Backspace на стыке двух блоков
     одной логической строки не удаляет символ, а только склеивает блоки. */
  const deleteChar = (direction) => {
    const offsets = focused ? selectionOffsets(root) : null;
    if (!offsets) return false;
    let start = offsets.start;
    let end = offsets.end;
    if (start === end) {
      if (direction < 0) {
        if (start === 0) return false;
        start -= 1;
      } else {
        if (start >= model.length) return false;
        end += 1;
      }
    }
    applyChange(
      { text: `${model.slice(0, start)}${model.slice(end)}`, caret: start },
      { caret: start }
    );
    return true;
  };

  const deleteSelection = () => {
    const offsets = focused ? selectionOffsets(root) : null;
    if (!offsets || offsets.start === offsets.end) {
      return { text: model, caret: offsets ? offsets.start : lastCaret };
    }
    return {
      text: `${model.slice(0, offsets.start)}${model.slice(offsets.end)}`,
      caret: offsets.start,
    };
  };

  const applyChange = (next, { record = true, caret = null } = {}) => {
    const targetCaret = caret === null ? next.caret : caret;
    if (record) stack.record({ text: model, caret: currentCaret() });
    releaseSolutionPreview();
    errorLine = null;
    model = next.text;
    render(targetCaret);
    scheduleSave();
    if (onValueChange) onValueChange(model);
  };

  const relayout = () => {
    if (destroyed) return;
    measureChar();
    cols = measureCols();
    if (focused) {
      const caret = currentCaret();
      render(caret);
    } else {
      render(lastCaret);
    }
    updateInsOverflow();
  };

  const announceMode = () => {
    document.dispatchEvent(
      new CustomEvent("javaquiz:task-mode", { detail: { codeMode } })
    );
  };

  const enterCodeMode = () => {
    if (codeMode || destroyed) return;
    codeMode = true;
    autoExitDone = false;
    savedScrollY = window.scrollY || 0;
    document.body.classList.add("is-code-mode");
    view.classList.add("is-code-mode");
    if (actions) actions.classList.add("actionbar--kb");
    setCondition(false);
    window.scrollTo(0, 0);
    writeVvh();
    announceMode();
    relayout();
  };

  const exitCodeMode = ({ restoreScroll = true, keepFocus = false } = {}) => {
    if (!codeMode) return;
    codeMode = false;
    clearAutoExitTimer();
    document.body.classList.remove("is-code-mode");
    view.classList.remove("is-code-mode");
    if (actions) actions.classList.remove("actionbar--kb");
    setCondition(false);
    document.documentElement.style.removeProperty("--vvh");
    announceMode();
    relayout();
    if (restoreScroll) window.scrollTo(0, savedScrollY || 0);
    if (!keepFocus && document.activeElement === root) root.blur();
  };

  const collapse = ({ focusTask = true } = {}) => {
    if (!codeMode) return false;
    if (document.activeElement === root) root.blur();
    exitCodeMode({ restoreScroll: true, keepFocus: true });
    if (focusTask) {
      const title = view.querySelector(".task-title");
      if (title) {
        title.tabIndex = -1;
        title.focus({ preventScroll: true });
      }
    }
    return true;
  };

  const setCondition = (open) => {
    conditionOpen = Boolean(open) && codeMode;
    if (condBox) condBox.hidden = !conditionOpen;
    if (condButton) {
      const label = condButton.querySelector(".topbar__condition-label");
      const chev = condButton.querySelector(".topbar__condition-chev");
      if (label) label.textContent = "Условие";
      if (chev) chev.textContent = conditionOpen ? "⌃" : "⌄";
      condButton.setAttribute("aria-expanded", String(conditionOpen));
      condButton.classList.toggle("is-open", conditionOpen);
    }
    const compactCondition = document.getElementById("h2-compact-condition");
    if (compactCondition) {
      const label = compactCondition.querySelector(".h2-compact__condition-label");
      const chev = compactCondition.querySelector(".h2-compact__condition-chev");
      if (label) label.textContent = "Условие";
      if (chev) chev.textContent = conditionOpen ? "⌃" : "⌄";
      compactCondition.setAttribute("aria-expanded", String(conditionOpen));
      compactCondition.classList.toggle("is-open", conditionOpen);
    }
    view.classList.toggle("cond-open", conditionOpen);
  };

  const syncWrapUi = () => {
    if (!wrapButton) return;
    wrapButton.setAttribute("aria-checked", String(wrap));
    wrapButton.dataset.wrap = wrap ? "on" : "off";
    root.dataset.wrap = wrap ? "on" : "off";
  };

  const toggleWrap = () => {
    wrap = !wrap;
    writeWrap(localStorage, wrap);
    syncWrapUi();
    relayout();
    if (focused) focusAt(lastCaret);
  };

  const toggleCondition = () => {
    if (!codeMode) return;
    setCondition(!conditionOpen);
    if (focused) focusAt(lastCaret);
  };

  const focusAt = (offset) => {
    if (destroyed) return;
    root.focus({ preventScroll: true });
    setCaretOffset(root, clamp(offset, 0, model.length));
    lastCaret = clamp(offset, 0, model.length);
    scrollCaretIntoView();
  };

  const insertAtSelection = (snippet) => {
    const offsets = focused ? selectionOffsets(root) : null;
    const start = offsets ? offsets.start : lastCaret;
    const end = offsets ? offsets.end : lastCaret;
    if (!focused) root.focus({ preventScroll: true });
    applyChange(insertSnippet(model, start, end, snippet), { caret: start + String(snippet).length });
    focusAt(start + String(snippet).length);
  };

  const moveToLineEnd = () => {
    const caret = focused ? currentCaret() : lastCaret;
    const next = model.indexOf("\n", caret);
    const target = next < 0 ? model.length : next;
    if (!focused) root.focus({ preventScroll: true });
    focusAt(target);
  };

  const undo = () => {
    const state = stack.undo({ text: model, caret: currentCaret() });
    if (!state) return;
    releaseSolutionPreview();
    model = state.text;
    render(state.caret);
    lastCaret = state.caret;
    scheduleSave();
    if (onValueChange) onValueChange(model);
  };

  const redo = () => {
    const state = stack.redo({ text: model, caret: currentCaret() });
    if (!state) return;
    releaseSolutionPreview();
    model = state.text;
    render(state.caret);
    lastCaret = state.caret;
    scheduleSave();
    if (onValueChange) onValueChange(model);
  };

  const handleInput = () => {
    if (composing || destroyed) return;
    const next = readModel(root);
    if (next === model) return;
    const caret = clamp(caretOffsetOrLast(), 0, next.length);
    stack.record({ text: model, caret: lastCaret });
    releaseSolutionPreview();
    model = next;
    render(caret);
    scheduleSave();
    if (onValueChange) onValueChange(model);
  };

  const caretOffsetOrLast = () => {
    const offsets = selectionOffsets(root);
    return offsets ? offsets.start : lastCaret;
  };

  const handleBeforeInput = (event) => {
    if (composing || destroyed) return;
    const type = event.inputType || "";

    if (type === "insertLineBreak" || type === "insertParagraph") {
      event.preventDefault();
      const base = deleteSelection();
      const next = applyEnter(base.text, base.caret);
      applyChange(next, { caret: next.caret });
      return;
    }
    if (type === "historyUndo") {
      event.preventDefault();
      undo();
      return;
    }
    if (type === "historyRedo") {
      event.preventDefault();
      redo();
      return;
    }
    if (type === "deleteContentBackward") {
      event.preventDefault();
      deleteChar(-1);
      return;
    }
    if (type === "deleteContentForward") {
      event.preventDefault();
      deleteChar(1);
      return;
    }
    if (type === "insertText" && event.data === "\n") {
      event.preventDefault();
      const base = deleteSelection();
      const next = applyEnter(base.text, base.caret);
      applyChange(next, { caret: next.caret });
      return;
    }
    if (type === "insertText" && event.data === "\t") {
      event.preventDefault();
      insertAtSelection("    ");
      return;
    }
    if (type === "insertText" && event.data === "}") {
      event.preventDefault();
      const base = deleteSelection();
      const inserted = insertSnippet(base.text, base.caret, base.caret, "}");
      const next = applyBrace(inserted.text, inserted.caret);
      applyChange(next, { caret: next.caret });
      return;
    }
  };

  const handleKeydown = (event) => {
    if (composing || destroyed) return;
    if (event.key === "Escape" && codeMode) {
      event.preventDefault();
      event.stopPropagation();
      if (conditionOpen) setCondition(false);
      else collapse();
      return;
    }
    const meta = event.metaKey || event.ctrlKey;

    if (event.key === "Tab") {
      event.preventDefault();
      insertAtSelection("    ");
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const base = deleteSelection();
      const next = applyEnter(base.text, base.caret);
      applyChange(next, { caret: next.caret });
      return;
    }
    if (meta && !event.altKey && (event.key === "z" || event.key === "Z")) {
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
      return;
    }
    if (meta && !event.altKey && (event.key === "y" || event.key === "Y")) {
      event.preventDefault();
      redo();
      return;
    }
    if (!meta && !event.altKey && event.key === "Backspace") {
      event.preventDefault();
      deleteChar(-1);
      return;
    }
    if (!meta && !event.altKey && event.key === "Delete") {
      event.preventDefault();
      deleteChar(1);
    }
  };

  const handlePaste = (event) => {
    if (composing || destroyed) return;
    const clipboard = event.clipboardData;
    if (!clipboard) return;
    event.preventDefault();
    const text = clipboard.getData("text/plain").replace(/\r\n/g, "\n");
    insertAtSelection(text);
  };

  const handleCompositionStart = () => {
    composing = true;
    compositionBase = { text: model, caret: currentCaret() };
  };

  const handleCompositionEnd = () => {
    composing = false;
    window.requestAnimationFrame(() => {
      if (destroyed) return;
      const next = readModel(root);
      if (next === model) return;
      const caret = clamp(caretOffsetOrLast(), 0, next.length);
      stack.record(compositionBase || { text: model, caret: lastCaret });
      compositionBase = null;
      releaseSolutionPreview();
      model = next;
      render(caret);
      scheduleSave();
      if (onValueChange) onValueChange(model);
    });
  };

  const handleFocusIn = () => {
    focused = true;
    enterCodeMode();
    lastCaret = caretOffsetOrLast();
    scrollCaretIntoView();
    scheduleAutoExitCheck();
  };

  const handleFocusOut = (event) => {
    const next = event.relatedTarget;
    if (next && (root.contains(next) || (ins && ins.contains(next)))) return;
    focused = false;
    saveDraft(false);
    /* Режим живёт до явного «К задаче»/проверки/навигации. */
  };

  const handleSelectionChange = () => {
    if (!focused || composing || destroyed) return;
    const offsets = selectionOffsets(root);
    if (!offsets) return;
    lastCaret = offsets.start;
    activeLine = lineAtCaret(lastCaret);
    paintLineState();
    if (scrollFrame !== null) return;
    scrollFrame = window.requestAnimationFrame(() => {
      scrollFrame = null;
      scrollCaretIntoView();
      updateEditorOverflow();
    });
  };

  const handleVisibility = () => {
    if (document.visibilityState === "hidden") saveDraft(false);
  };

  const handlePageHide = () => {
    saveDraft(false);
  };

  const handleRemove = () => {
    saveDraft(false);
  };

  const handleInsClick = (event) => {
    const button = event.target.closest("[data-ins]");
    if (!button) return;
    event.preventDefault();
    const key = button.dataset.ins;
    if (key === "tab") insertAtSelection("    ");
    else if (key === "eol") moveToLineEnd();
    else insertAtSelection(key);
  };

  const handleInsPointerDown = (event) => {
    /* Тап по панели не должен снимать фокус с редактора (клавиатура остаётся). */
    if (event.target.closest("[data-ins]")) event.preventDefault();
  };

  const lineStartOffsets = () => {
    const starts = [0];
    for (let index = 0; index < model.length; index += 1) {
      if (model[index] === "\n") starts.push(index + 1);
    }
    return starts;
  };

  const handleGutterPointerDown = (event) => {
    if (event.button !== 0 || destroyed) return;
    const style = window.getComputedStyle(root);
    const paddingLeft = Number.parseFloat(style.paddingLeft) || 0;
    const rect = root.getBoundingClientRect();
    const x = event.clientX - rect.left;
    if (x < 0 || x > paddingLeft) return;
    event.preventDefault();
    const visualRow = Math.max(
      0,
      Math.floor((event.clientY - rect.top + root.scrollTop) / LINE_HEIGHT)
    );
    const layout = layoutCode(model, cols, wrap);
    let row = 0;
    let lineIndex = 0;
    for (const line of layout) {
      if (visualRow < row + line.visualRows) {
        lineIndex = line.line;
        break;
      }
      row += line.visualRows;
      lineIndex = line.line;
    }
    const starts = lineStartOffsets();
    focusAt(starts[lineIndex] ?? 0);
  };

  const guardFocus = (event) => {
    if (event.target.closest("[data-action='toggle-wrap'], [data-action='toggle-cond']")) {
      event.preventDefault();
    }
  };

  const handleResetClick = () => {
    /* Реальный сброс делает экран (лист подтверждения), здесь только выход
       из режима кода — клавиатура закрывается до листа. */
    exitCodeMode();
    saveDraft(false);
  };

  const handleRootScroll = () => {
    updateEditorOverflow();
  };

  const handleInsScroll = () => {
    updateInsOverflow();
  };

  /* Страховка R-9: если экран перерисован другим render() без destroy()
     (Telegram back, прямой render), снимаем блокировку прокрутки и --vvh. */
  let screenObserver = null;
  const appRoot = document.getElementById("app");
  if (appRoot && typeof MutationObserver === "function") {
    screenObserver = new MutationObserver(() => {
      if (destroyed || root.isConnected) return;
      saveDraft(false);
      document.documentElement.style.removeProperty("--vvh");
      document.body.classList.remove("is-code-mode");
      if (actions) actions.classList.remove("actionbar--kb");
    });
    screenObserver.observe(appRoot, { childList: true });
  }

  let autoExitDone = false;
  let autoExitTimer = 0;

  const clearAutoExitTimer = () => {
    if (autoExitTimer) window.clearTimeout(autoExitTimer);
    autoExitTimer = 0;
  };

  const maybeAutoExit = () => {
    if (destroyed || autoExitDone || !codeMode) return;
    if (getFullscreenState() !== "fullscreen") return;
    if (!document.body.classList.contains("is-code-mode")) return;
    if (!(document.activeElement === root || root.contains(document.activeElement))) return;
    const height = viewportHeight(window);
    if (height === null) return;
    const topbarH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--topbar-h")) || 0;
    if (
      !shouldAutoExit({
        height,
        topbarH,
        focused: true,
        codeMode,
        fullscreen: true,
        done: autoExitDone,
      })
    ) {
      return;
    }
    autoExitDone = true;
    saveDraft(false);
    exitFullscreen();
    window.requestAnimationFrame(() => {
      if (!destroyed && codeMode) root.focus({ preventScroll: true });
    });
  };

  const scheduleAutoExitCheck = () => {
    if (destroyed || !codeMode) return;
    clearAutoExitTimer();
    autoExitTimer = window.setTimeout(() => {
      autoExitTimer = 0;
      window.requestAnimationFrame(() => {
        if (!destroyed) maybeAutoExit();
      });
    }, AUTO_EXIT_DEBOUNCE_MS);
  };

  const viewportWatcher = createViewportWatcher({
    win: window,
    onViewport: () => {
      if (destroyed) return;
      if (viewportHeight(window) === null) {
        writeVvh();
        return;
      }
      writeVvh();
      relayout();
      scheduleAutoExitCheck();
    },
  });
  viewportWatcher.bind();

  root.addEventListener("focusin", handleFocusIn, { signal });
  root.addEventListener("focusout", handleFocusOut, { signal });
  root.addEventListener("input", handleInput, { signal });
  root.addEventListener("beforeinput", handleBeforeInput, { signal });
  root.addEventListener("keydown", handleKeydown, { signal });
  root.addEventListener("pointerdown", handleGutterPointerDown, { signal });
  root.addEventListener("paste", handlePaste, { signal });
  root.addEventListener("compositionstart", handleCompositionStart, { signal });
  root.addEventListener("compositionend", handleCompositionEnd, { signal });
  root.addEventListener("scroll", handleRootScroll, { passive: true, signal });
  document.addEventListener("selectionchange", handleSelectionChange, { signal });
  document.addEventListener("visibilitychange", handleVisibility, { signal });
  window.addEventListener("pagehide", handlePageHide, { signal });
  window.addEventListener("popstate", handleRemove, { signal });

  if (ins) {
    ins.addEventListener("click", handleInsClick, { signal });
    ins.addEventListener("pointerdown", handleInsPointerDown, { signal });
    ins.addEventListener("scroll", handleInsScroll, { passive: true, signal });
  }
  if (wrapButton) wrapButton.addEventListener("pointerdown", guardFocus, { signal });
  if (condButton) condButton.addEventListener("pointerdown", guardFocus, { signal });
  if (resetButton) {
    resetButton.addEventListener("click", handleResetClick, { signal });
  }

  measureChar();
  cols = measureCols();
  syncWrapUi();
  render(null);
  updateInsOverflow();

  if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === "function") {
    document.fonts.ready.then(() => {
      if (!destroyed) relayout();
    });
  }

  return {
    get taskId() {
      return task ? task.id : null;
    },
    getValue() {
      return model;
    },
    isSolutionPreview() {
      return solutionPreview;
    },
    /* Показать решение: модель = решение, но ни autosave, ни blur/pagehide/
       destroy его не сохраняют. lastSaved = model, чтобы после снятия режима
       первый же ввод отличался от сохранённого и обычный autosave сработал. */
    setSolution(value) {
      model = String(value ?? "").replace(/\r\n/g, "\n");
      stack.clear();
      clearSaveTimer();
      solutionPreview = true;
      lastSaved = model;
      lastCaret = model.length;
      render(clamp(model.length, 0, model.length));
    },
    /* Вернуть редактор к значению, с которым он смонтирован (черновик или
       starter), и снять блокировку сохранения. Возвращает это значение. */
    clearSolution() {
      model = initialModel;
      stack.clear();
      clearSaveTimer();
      solutionPreview = false;
      lastSaved = model;
      lastCaret = 0;
      render(0);
      return model;
    },
    getStarter() {
      return String(starter ?? "");
    },
    isModified() {
      return model !== String(starter ?? "");
    },
    isFocus() {
      return focused;
    },
    isCodeMode() {
      return codeMode;
    },
    isWrap() {
      return wrap;
    },
    getCaret() {
      return focused ? currentCaret() : lastCaret;
    },
    setValue(value, { persist = false, focus = false, caret = 0 } = {}) {
      releaseSolutionPreview();
      model = String(value ?? "").replace(/\r\n/g, "\n");
      stack.clear();
      if (persist && !preview && save) {
        lastSaved = model;
        try {
          save(model);
        } catch (error) {
          /* превью/ошибка хранения не ломают редактор */
        }
      }
      render(clamp(caret, 0, model.length));
      if (focus) focusAt(caret);
      if (onValueChange) onValueChange(model);
    },
    focusAt,
    focus() {
      focusAt(lastCaret);
    },
    focusLine(line) {
      const starts = lineStartOffsets();
      const index = Math.max(0, Math.min(starts.length - 1, Number(line) - 1));
      focusAt(starts[index] || 0);
    },
    flush() {
      return saveDraft(false);
    },
    forceSave() {
      return saveDraft(true);
    },
    toggleWrap,
    toggleCondition,
    enterCodeMode,
    exitCodeMode,
    collapse,
    relayout,
    setErrorLine(line) {
      const number = Number(line);
      errorLine = Number.isFinite(number) && number > 0 ? number : null;
      paintLineState();
      if (errorLine) {
        const target = root.querySelector(`.ed-line[data-line="${errorLine}"]`);
        if (target && typeof target.scrollIntoView === "function") {
          target.scrollIntoView({ block: "nearest" });
        }
      }
    },
    setBusy(busy) {
      if (resetButton) {
        resetButton.setAttribute("aria-disabled", String(Boolean(busy)));
        resetButton.tabIndex = busy ? -1 : 0;
      }
    },
    destroy({ save: saveOnDestroy = true } = {}) {
      if (destroyed) return;
      if (saveOnDestroy) saveDraft(false);
      clearSaveTimer();
      if (scrollFrame !== null) window.cancelAnimationFrame(scrollFrame);
      scrollFrame = null;
      clearAutoExitTimer();
      destroyed = true;
      controller.abort();
      if (screenObserver) screenObserver.disconnect();
      viewportWatcher.destroy();
      document.documentElement.style.removeProperty("--vvh");
      document.body.classList.remove("is-code-mode");
      if (codeMode) window.scrollTo(0, savedScrollY || 0);
      view.classList.remove("is-code-mode", "cond-open");
      if (actions) actions.classList.remove("actionbar--kb");
      measure.remove();
      focused = false;
    },
  };
};

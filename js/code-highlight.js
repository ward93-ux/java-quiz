/* Подсветка Java для редактора практики.
   Токены покрывают текст без потерь: склейка token.text всегда даёт исходник.
   Строки и комментарии не разрываются по переносам: сегменты переноса
   передаются сюда по отдельности, поэтому подсветка остаётся безопасной. */

const KEYWORDS = new Set([
  "abstract", "assert", "break", "case", "catch", "class", "const", "continue",
  "default", "do", "else", "enum", "extends", "final", "finally", "for", "goto",
  "if", "implements", "import", "instanceof", "interface", "native", "new",
  "package", "private", "protected", "public", "return", "static", "strictfp",
  "super", "switch", "synchronized", "this", "throw", "throws", "transient",
  "try", "volatile", "while", "true", "false", "null", "void", "var", "record",
  "sealed", "permits", "yield",
]);

const TYPES = new Set([
  "boolean", "byte", "char", "double", "float", "int", "long", "short",
  "String", "System", "Math", "Object", "Integer", "Double", "Boolean",
]);

const isIdentStart = (char) => /[A-Za-z_$]/.test(char);
const isIdentPart = (char) => /[A-Za-z0-9_$]/.test(char);
const isDigit = (char) => /[0-9]/.test(char);

export const highlightJava = (value) => {
  const text = String(value ?? "");
  const tokens = [];
  let plain = "";
  let index = 0;

  const flush = () => {
    if (plain) {
      tokens.push({ text: plain, type: "plain" });
      plain = "";
    }
  };
  const push = (part, type) => {
    flush();
    tokens.push({ text: part, type });
  };

  while (index < text.length) {
    const char = text[index];
    const next = text[index + 1];

    if (char === "/" && next === "/") {
      push(text.slice(index), "comment");
      break;
    }
    if (char === "/" && next === "*") {
      const end = text.indexOf("*/", index + 2);
      const stop = end < 0 ? text.length : end + 2;
      push(text.slice(index, stop), "comment");
      index = stop;
      continue;
    }
    if (char === '"' || char === "'") {
      const quote = char;
      let stop = index + 1;
      while (stop < text.length) {
        if (text[stop] === "\\") {
          stop += 2;
          continue;
        }
        stop += 1;
        if (text[stop - 1] === quote) break;
      }
      push(text.slice(index, Math.min(stop, text.length)), "string");
      index = Math.min(stop, text.length);
      continue;
    }
    if (isDigit(char)) {
      let stop = index + 1;
      while (stop < text.length && /[0-9._eE+\-xXa-fA-F]/.test(text[stop])) stop += 1;
      push(text.slice(index, stop), "number");
      index = stop;
      continue;
    }
    if (isIdentStart(char)) {
      let stop = index + 1;
      while (stop < text.length && isIdentPart(text[stop])) stop += 1;
      const word = text.slice(index, stop);
      push(word, KEYWORDS.has(word) ? "keyword" : TYPES.has(word) ? "type" : "plain");
      index = stop;
      continue;
    }

    plain += char;
    index += 1;
  }
  flush();
  return tokens;
};

export const highlightJavaHtml = (value, escape) => {
  const esc = typeof escape === "function" ? escape : (part) => part;
  return highlightJava(value)
    .map((token) =>
      token.type === "plain"
        ? esc(token.text)
        : `<span class="tok tok--${token.type}">${esc(token.text)}</span>`
    )
    .join("");
};

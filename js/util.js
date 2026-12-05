/* Общие утилиты: экранирование, перемешивание, склонения, время. */

/* ---------- Утилиты ---------- */

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (char) => {
    const map = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    return map[char];
  });

const shuffle = (items) => {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

const plural = (n, one, few, many) => {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
};

/* Винительный падеж для кнопок: «Повторить 1 задачу / 2 задачи / 5 задач».
   Обычный plural() здесь не подходит — он даёт именительный («1 задача»). */
const pluralTaskAcc = (n) => plural(n, "задачу", "задачи", "задач");

const formatTime = (ms) => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = String(Math.floor(total / 60)).padStart(2, "0");
  const seconds = String(total % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
};

export { escapeHtml, shuffle, plural, pluralTaskAcc, formatTime };

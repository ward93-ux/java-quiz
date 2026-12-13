/* Чистые функции патча снимка прогресса (ТЗ-129 §6.2, §6.6).
   Ни DOM, ни storage, ни Date.now(): вход — снимки, выход — патч.
   Порядок правил §6.2 важен: первое совпадение выигрывает. */

/* Ровно верхнеуровневые ключи snapshot() (js/storage.js:1498–1517).
   Список — часть контракта: по нему отличаем «известную» секцию от чужой. */
export const KNOWN_TOP_SECTIONS = Object.freeze([
  "progress",
  "srs",
  "practice",
  "daily",
  "quizDaily",
  "lectures",
  "exams",
  "explanation",
  "explanationCode",
  "explanationPhrase",
  "explanationSrs",
  "dailyPlan",
  "series",
  "theory",
  "resetAt",
  "updatedAt",
]);

/* Секции с пользовательским удалением (для них есть clear*-функции).
   Вложенный ключ, пропавший из такой секции, — только полный снимок. */
export const DELETABLE_SECTIONS = Object.freeze([
  "practice",
  "explanation",
  "explanationCode",
  "explanationPhrase",
  "explanationSrs",
]);

/* Служебные ключи снимка: в d их нельзя, в базе их нет, extras их не переносит. */
const RESERVED_KEYS = new Set(["rev", "lastCid", "lastU"]);
const KNOWN = new Set(KNOWN_TOP_SECTIONS);
const DELETABLE = new Set(DELETABLE_SECTIONS);
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

const isPlainObject = (value) =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

export const knownTopSections = () => KNOWN_TOP_SECTIONS.slice();

/* Путь удаляемого дня: daily.<YYYY-MM-DD>, quizDaily.<...>, series.days.<...>. */
const isDayPath = (path) => {
  if (path.length === 2 && (path[0] === "daily" || path[0] === "quizDaily")) {
    return DAY_RE.test(path[1]);
  }
  if (path.length === 3 && path[0] === "series" && path[1] === "days") {
    return DAY_RE.test(path[2]);
  }
  return false;
};

const pathString = (path) => path.join(".");

/* Структурное равенство JSON-значений (порядок ключей не важен). */
const sameValue = (left, right) => {
  if (left === right) return true;
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
    for (let index = 0; index < left.length; index += 1) {
      if (!sameValue(left[index], right[index])) return false;
    }
    return true;
  }
  if (isPlainObject(left) || isPlainObject(right)) {
    if (!isPlainObject(left) || !isPlainObject(right)) return false;
    const leftKeys = Object.keys(left);
    const rightKeys = Object.keys(right);
    if (leftKeys.length !== rightKeys.length) return false;
    for (const key of leftKeys) {
      if (!Object.prototype.hasOwnProperty.call(right, key)) return false;
      if (!sameValue(left[key], right[key])) return false;
    }
    return true;
  }
  return false;
};

/* Пункт плана — единственный массив с устойчивыми id (§6.2 правило 9). */
const sparsePlanItems = (left, right, path) => {
  const leftIds = left.map((item) => (isPlainObject(item) ? item.id : undefined));
  const rightIds = right.map((item) => (isPlainObject(item) ? item.id : undefined));
  if (leftIds.length !== rightIds.length) return null;
  for (let index = 0; index < rightIds.length; index += 1) {
    if (leftIds[index] !== rightIds[index]) return null;
  }
  const sparse = {};
  let changed = false;
  for (let index = 0; index < right.length; index += 1) {
    const result = visit(left[index], right[index], [...path, rightIds[index]]);
    if (!result) continue;
    if (result.blocked) return result;
    /* Удалять пункт плана клиент не умеет: любой del — массив целиком. */
    if (result.del) return { hasValue: true, value: right };
    if (result.hasValue) {
      sparse[rightIds[index]] = result.value;
      changed = true;
    }
  }
  return changed ? { hasValue: true, value: sparse } : null;
};

/* Возвращает null (без изменений) либо {hasValue,value} / {del:[...]} / {blocked}. */
const visit = (left, right, path) => {
  if (sameValue(left, right)) return null;

  /* Правило 2: день исчез из current — удаляем путём, а не полным снимком. */
  if (right === undefined) {
    if (isDayPath(path)) return { del: [pathString(path)] };
    /* Правило 4/5: верхнеуровневый ключ. Неизвестный — игнорируем. */
    if (path.length === 1) {
      if (RESERVED_KEYS.has(path[0])) return null;
      return KNOWN.has(path[0]) ? { blocked: path[0] } : null;
    }
    /* Правило 6/7: вложенный. Удалять можно только в deletable-секциях. */
    return DELETABLE.has(path[0]) ? { blocked: pathString(path) } : null;
  }

  /* Правило 3: ключ появился — значение целиком. */
  if (left === undefined) {
    if (path.length === 1 && RESERVED_KEYS.has(path[0])) return null;
    return { hasValue: true, value: right };
  }

  /* Правило 8: объект ↔ объект — рекурсия по объединению ключей. */
  if (isPlainObject(left) && isPlainObject(right)) {
    const child = {};
    const del = [];
    let changed = false;
    const keys = [...Object.keys(left)];
    for (const key of Object.keys(right)) {
      if (!Object.prototype.hasOwnProperty.call(left, key)) keys.push(key);
    }
    for (const key of keys) {
      const result = visit(left[key], right[key], [...path, key]);
      if (!result) continue;
      if (result.blocked) return result;
      if (result.del) {
        del.push(...result.del);
        continue;
      }
      child[key] = result.value;
      changed = true;
    }
    const out = {};
    if (changed) {
      out.hasValue = true;
      out.value = child;
    }
    if (del.length) out.del = del;
    return out.hasValue || out.del ? out : null;
  }

  /* Правило 9: тот же набор и порядок id — разреженная карта по id. */
  if (Array.isArray(left) && Array.isArray(right)) {
    if (path.length === 2 && path[0] === "dailyPlan" && path[1] === "items") {
      const sparse = sparsePlanItems(left, right, path);
      if (sparse) return sparse;
    }
    /* Правило 10: прочие массивы (и другой набор id) — целиком. */
    return { hasValue: true, value: right };
  }

  /* Правило 11: скаляр/null/смена типа. */
  return { hasValue: true, value: right };
};

export const diffSnapshots = (base, current) => {
  const left = isPlainObject(base) ? base : {};
  const right = isPlainObject(current) ? current : {};
  const result = { d: {}, del: [], blocked: "" };

  /* Правило 1: поколение сброса не совпало — только полный снимок. */
  if ((Number(left.resetAt) || 0) !== (Number(right.resetAt) || 0)) {
    result.blocked = "resetAt";
    return result;
  }

  const keys = [...Object.keys(left)];
  for (const key of Object.keys(right)) {
    if (!Object.prototype.hasOwnProperty.call(left, key)) keys.push(key);
  }
  const del = [];
  for (const key of keys) {
    const node = visit(left[key], right[key], [key]);
    if (!node) continue;
    if (node.blocked) {
      return { d: {}, del: [], blocked: node.blocked };
    }
    if (node.del) del.push(...node.del);
    if (node.hasValue) result.d[key] = node.value;
  }
  result.del = del;
  return result;
};

/* Рабочее имя из брифа этапа 2. */
export const diff = diffSnapshots;

/* Клиентская копия воркерской раскладки (§6.4 п. 7–8): та же семантика,
   те же счётчики. Входы не мутируются, rev не пишется. */
export const applyPatch = (stored, patch) => {
  const counter = { set: 0, skipped: 0 };
  const danger = new Set(["__proto__", "constructor", "prototype"]);

  const mergeInto = (target, value) => {
    if (Array.isArray(value)) {
      counter.set += value.length;
      return value;
    }
    if (!value || typeof value !== "object") {
      counter.set += 1;
      return value;
    }
    if (Array.isArray(target)) {
      const next = target.slice();
      for (const [id, item] of Object.entries(value)) {
        const index = next.findIndex((entry) => entry && entry.id === id);
        if (index < 0) {
          counter.skipped += 1;
          continue;
        }
        next[index] = mergeInto(next[index], item);
      }
      return next;
    }
    const next = isPlainObject(target) ? { ...target } : {};
    for (const [key, child] of Object.entries(value)) {
      if (danger.has(key)) continue;
      next[key] = mergeInto(next[key], child);
    }
    return next;
  };

  const data = JSON.parse(JSON.stringify(isPlainObject(stored) ? stored : {}));
  const d = isPlainObject(patch && patch.d) ? patch.d : {};
  for (const [key, value] of Object.entries(d)) {
    if (danger.has(key)) continue;
    data[key] = mergeInto(data[key], value);
  }

  const removeDay = (section, day) => {
    if (!isPlainObject(section) || !(day in section)) return 0;
    delete section[day];
    return 1;
  };

  let delCount = 0;
  const del = patch && Array.isArray(patch.del) ? patch.del : [];
  for (const path of del) {
    const match = typeof path === "string" ? /^(daily|quizDaily|series\.days)\.(\d{4}-\d{2}-\d{2})$/.exec(path) : null;
    if (!match) continue;
    if (match[1] === "daily") delCount += removeDay(data.daily, match[2]);
    else if (match[1] === "quizDaily") delCount += removeDay(data.quizDaily, match[2]);
    else delCount += removeDay(data.series && data.series.days, match[2]);
  }

  return { data, setCount: counter.set, delCount, skipped: counter.skipped };
};

/* Неизвестные верхнеуровневые секции из базы (§6.6, H-1).
   Переносятся только при совпавшем поколении сброса; иначе {} — иначе
   после сброса воскресли бы старые секции. Без базы — всегда {}. */
export const extrasFrom = (prevBase, sent) => {
  const extras = {};
  if (!prevBase || !isPlainObject(prevBase.snap) || !isPlainObject(sent)) return extras;
  if ((Number(prevBase.snap.resetAt) || 0) !== (Number(sent.resetAt) || 0)) return extras;
  for (const [key, value] of Object.entries(prevBase.snap)) {
    if (KNOWN.has(key) || RESERVED_KEYS.has(key)) continue;
    extras[key] = value;
  }
  return extras;
};

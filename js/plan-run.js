/* #128: чистая модель непрерывного прогона плана и итога дня.
   Без DOM/storage: план приходит аргументом, поэтому порядок, шапка,
   проценты и список пунктов проверяются unit-тестами. */

export const PLAN_TYPE_LABEL = {
  term: "термин",
  question: "вопрос",
  code: "код",
};

export const PLAN_TYPE_TITLE = {
  term: "Термин",
  question: "Вопрос",
  code: "Код",
};

const activeItems = (plan) =>
  plan && Array.isArray(plan.items)
    ? plan.items.filter((item) => item && item.status !== "unavailable")
    : [];

/* Текущий пункт — первый pending. N/M всегда; тип — только на входе
   (старт/возобновление) или при смене типа (D7, AC-26). */
export const planRunModel = (plan, { enter = false, itemId = null } = {}) => {
  const items = activeItems(plan);
  const pending = items.filter((item) => item.status === "pending");
  if (!pending.length) return null;

  let item = itemId ? pending.find((entry) => entry.id === itemId) : null;
  if (!item) item = pending[0];
  const index = items.indexOf(item);
  const previous = index > 0 ? items[index - 1] : null;
  const showType = Boolean(enter) || !previous || previous.type !== item.type;

  return {
    item,
    itemId: item.id,
    type: item.type,
    typeLabel: showType ? PLAN_TYPE_LABEL[item.type] || "" : null,
    number: index + 1,
    total: items.length,
    index,
    last: index === items.length - 1,
    pending: pending.length,
    count: `${index + 1} / ${items.length}`,
    kicker: showType
      ? `План дня · ${PLAN_TYPE_LABEL[item.type] || ""}`.trim()
      : "План дня",
    segments: items.map((entry, position) => {
      if (entry.status === "done") return "done";
      return position === index ? "now" : "future";
    }),
  };
};

/* Исходы: ok/bad — известные, null — старый план/нет данных. */
export const planOutcomeStats = (plan) => {
  const items = activeItems(plan);
  const ok = items.filter((item) => item.outcome === "ok").length;
  const bad = items.filter((item) => item.outcome === "bad").length;
  const total = items.length;
  const unknown = total - ok - bad;
  const known = ok + bad;
  const done = items.filter((item) => item.status === "done").length;
  const percent = known > 0 ? Math.round((ok / known) * 100) : null;
  return { total, done, ok, bad, unknown, known, percent };
};

/* Итог дня (§5, D2–D5, D8). Никакой теории и «Повторить ошибки» —
   только факты по пунктам и две кнопки. */
export const planFinalModel = (plan, { practice = true, rollover = false } = {}) => {
  const stats = planOutcomeStats(plan);
  const items = activeItems(plan);
  const total = stats.total;

  const allOk = total > 0 && stats.ok === total;
  const allBad = total > 0 && stats.bad === total;
  const knownOnly = stats.known > 0;

  let title = "План закрыт";
  if (allBad) title = `План закрыт · 0 из ${total} верно`;
  else if (allOk) title = "План закрыт чисто";

  /* D3: процент только по известным исходам; known=0 — без процента. */
  const percent = stats.percent;
  const percentTone = percent === null ? "na" : allBad ? "neutral" : percent >= 75 ? "ok" : "base";

  /* D4 (правка владельца, N-1): короткий финал или 0–2 ошибки — все пункты;
     иначе только ошибки. Старый план без исходов списка не имеет. */
  const showAll = total <= 2 || stats.bad <= 2;
  const listed = !knownOnly ? [] : showAll ? items : items.filter((item) => item.outcome === "bad");
  const rows = listed.map((item) => {
    const mark = item.outcome === "ok" ? "✓" : item.outcome === "bad" ? "✗" : "—";
    const tone = item.outcome === "ok" ? "ok" : item.outcome === "bad" ? "bad" : "unknown";
    return {
      id: item.id,
      type: item.type,
      title: item.title,
      mark,
      tone,
      label: `${PLAN_TYPE_TITLE[item.type] || ""}: ${item.title}`.trim(),
    };
  });

  let split = null;
  if (total > 0 && stats.bad === 0 && stats.unknown === 0) split = `Все ${total} верно`;
  else if (knownOnly) split = `Верно ${stats.ok} · Ошибки ${stats.bad}`;

  /* D3/AC-19: старый план — без выдуманного процента. */
  const note =
    total > 0 && !knownOnly ? `${stats.done} из ${total} закрыто · оценок нет` : null;
  const knownNote =
    knownOnly && stats.unknown > 0
      ? `статистика по ${stats.known} из ${stats.done}; ${stats.unknown} без оценки`
      : null;

  let primary = { label: "На главную", action: "nav-home" };
  let secondary = practice ? { label: "К практике", action: "nav-practice" } : null;
  if (rollover) {
    primary = { label: "Новый план", action: "plan-start" };
    secondary = { label: "На главную", action: "nav-home" };
  } else if (allOk && practice) {
    primary = { label: "К практике", action: "nav-practice" };
    secondary = { label: "На главную", action: "nav-home" };
  }

  return {
    complete: total > 0 && stats.done === total,
    stats,
    title,
    percent,
    percentTone,
    split,
    note,
    knownNote,
    rows,
    listTitle: showAll ? "Пункты" : "Ошибки",
    allOk,
    allBad,
    actions: { primary, secondary },
  };
};

export { activeItems as planActiveItems };

/* Проверка снимка бэклога: пагинация и разделение на активные/архив.
   Запуск: node tests/backlog-snapshot.test.mjs */

import {
  ARCHIVE_LABEL,
  buildSnapshots,
  fetchAllPages,
  normalizeIssue,
  previewOf,
  slimIssue,
  splitIssues,
} from "../tools/backlog-snapshot.mjs";

let passed = 0;
let failed = 0;

const test = (name, fn) => {
  try {
    fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL  ${name}\n      ${error.message}`);
  }
};

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const rawIssue = (number, extra = {}) => ({
  number,
  title: `Задача ${number}`,
  state: "open",
  labels: [],
  updated_at: "2026-12-08T10:00:00Z",
  html_url: `https://github.com/ward93-ux/java-quiz/issues/${number}`,
  body: `Описание ${number}`,
  comments: 0,
  ...extra,
});

const pageOf = (from, count) =>
  Array.from({ length: count }, (unused, index) => rawIssue(from + index));

/* --- пагинация ------------------------------------------------------------ */

const paginate = async (pages) => {
  const calls = [];
  const result = await fetchAllPages(async (page) => {
    calls.push(page);
    return pages[page - 1] || [];
  });
  return { result, calls };
};

const paged = await paginate([pageOf(1, 100), pageOf(101, 100), pageOf(201, 3)]);

test("пагинация: берёт все страницы, а не первую сотню", () => {
  assert(paged.result.length === 203, `получено ${paged.result.length}, ждали 203`);
  assert(paged.calls.length === 3, `страниц запрошено ${paged.calls.length}, ждали 3`);
});

test("пагинация: репозиторий 103 задачи больше не обрезается", () => {
  assert(paged.result[202].number === 203, "потерян последний элемент");
});

const exact = await paginate([pageOf(1, 100), pageOf(101, 100)]);

test("пагинация: ровно 200 — один пробный запрос за концом списка", () => {
  assert(exact.result.length === 200, `получено ${exact.result.length}`);
  /* Без разбора Link-заголовка конец списка виден только по пустой странице. */
  assert(exact.calls.length === 3, `запросов ${exact.calls.length}, ждали 3`);
});

const short = await paginate([pageOf(1, 5)]);

test("пагинация: короткая страница — конец", () => {
  assert(short.result.length === 5 && short.calls.length === 1, "должен быть один запрос");
});

const empty = await paginate([[]]);

test("пагинация: пустой ответ не зацикливает", () => {
  assert(empty.result.length === 0 && empty.calls.length === 1, "должен быть один запрос");
});

/* --- разделение активные/архив ------------------------------------------- */

const open = normalizeIssue(rawIssue(10));
const waiting = normalizeIssue(rawIssue(11, { state: "closed" }));
const archived = normalizeIssue(rawIssue(12, { state: "closed", labels: [ARCHIVE_LABEL] }));
const archivedObject = normalizeIssue(
  rawIssue(13, { state: "closed", labels: [{ name: ARCHIVE_LABEL }] })
);

const split = splitIssues([open, waiting, archived, archivedObject]);

test("разделение: archive уходит в архив, остальное остаётся на доске", () => {
  assert(split.active.length === 2, `на доске ${split.active.length}, ждали 2`);
  assert(split.archived.length === 2, `в архиве ${split.archived.length}, ждали 2`);
  assert(
    split.active.map((issue) => issue.number).join(",") === "10,11",
    "на доске должны быть открытая и закрытая-ждёт-проверки"
  );
});

test("разделение: метка приходит и объектом, и строкой", () => {
  assert(archivedObject.labels.includes(ARCHIVE_LABEL), "метка-объект потеряна");
  assert(split.archived.some((issue) => issue.number === 13), "13 не попала в архив");
});

test("закрытая без archive остаётся ждать проверки", () => {
  assert(split.active.some((issue) => issue.number === 11), "#11 не на доске");
});

/* --- архивная карточка лёгкая -------------------------------------------- */

const slim = slimIssue(archived);

test("архив без тела и комментариев", () => {
  assert(!("body" in slim), "тело попало в архив");
  assert(!("comments" in slim), "комментарии попали в архив");
});

test("архив сохраняет шапку и превью", () => {
  assert(slim.number === 12 && slim.title === "Задача 12", "шапка потеряна");
  assert(typeof slim.preview === "string" && slim.preview.length > 0, "превью потеряно");
  assert(slim.url.includes("/issues/12"), "ссылка потеряна");
});

test("превью схлопывает переносы и режется до 140", () => {
  const preview = previewOf(`${"a\n  b  ".repeat(60)}`);
  assert(preview.length <= 140, `превью ${preview.length}`);
  assert(!preview.includes("\n"), "переносы остались");
});

/* --- два файла ----------------------------------------------------------- */

const snapshots = buildSnapshots({
  issues: [open, waiting, archived],
  labels: [{ name: "content", color: "0e8a16" }],
});

test("active и archive — разные снимки", () => {
  assert(snapshots.active.issues.length === 2, "в активных не 2");
  assert(snapshots.archive.issues.length === 1, "в архиве не 1");
  assert(!("body" in snapshots.archive.issues[0]), "тело в архивном снимке");
});

test("счётчик архива едет в активный снимок", () => {
  assert(snapshots.active.archiveCount === 1, `archiveCount = ${snapshots.active.archiveCount}`);
});

test("метки едут в оба файла", () => {
  assert(snapshots.active.labels.length === 1 && snapshots.archive.labels.length === 1, "метки потеряны");
});

test("снимок стабилен: одинаковый вход — одинаковые байты", () => {
  const again = buildSnapshots({ issues: [open, waiting, archived], labels: [] });
  assert(
    JSON.stringify(again.active) === JSON.stringify(buildSnapshots({ issues: [open, waiting, archived], labels: [] }).active),
    "снимок нестабилен"
  );
});

test("пустой вход не падает", () => {
  const empty = buildSnapshots({ issues: [], labels: [] });
  assert(empty.active.issues.length === 0 && empty.archive.issues.length === 0, "пустой снимок не пуст");
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed > 0) {
  console.error(`\n${failed} проверок упало`);
  process.exit(1);
}

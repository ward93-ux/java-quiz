/* Навигация теории (#126): реестр, H2, контекст, вход/выход, справка,
   `returnTo: "plan"`, reload и контракт «экран не знает типов». */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SCREEN_REGISTRY } from "../js/screen-registry.js";
import { H2_BARE_SCREENS, isBareScreen } from "../js/h2.js";
import { navigationContext, backDestination } from "../js/navigation.js";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const read = (file) => readFileSync(join(ROOT, file), "utf8");
const app = read("js/app.js");
const events = read("js/events.js");
const summary = read("js/screens/summary.js");
const lecture = read("js/screens/lecture.js");
const plan = read("js/screens/plan.js");
const theory = read("js/screens/theory.js");
const registry = read("js/screen-registry.js");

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

test("реестр: theory с nav:false и restore:theory", () => {
  const screen = SCREEN_REGISTRY.theory;
  assert(screen, "theory не в реестре");
  assert(screen.nav === false, "nav");
  assert(screen.restore === "theory", "restore");
  assert(screen.render === "theory", "render");
  assert(registry.includes('{ id: "theory"'), "строка реестра");
});

test("H2: theory в bare-списке, своим хромом не обзавёлся", () => {
  assert(H2_BARE_SCREENS.includes("theory"), "нет в H2_BARE_SCREENS");
  assert(isBareScreen("theory"), "isBareScreen");
});

test("контекст: «Теория · Лекция N», назад в лекцию", () => {
  const context = navigationContext({ screen: "theory", theoryLectureId: 1 });
  assert(context.kind === "theory", context.kind);
  assert(context.text === "Теория · Лекция 2", context.text);
  assert(context.shortText === "Теория · Лекция 2", context.shortText);
  assert(context.aria === "Вернуться к лекции 2", context.aria);
  assert(backDestination({ screen: "theory" }) === "lecture", "backDestination");
});

test("контекст: битый id не даёт NaN", () => {
  const context = navigationContext({ screen: "theory", theoryLectureId: "x" });
  assert(!context.text.includes("NaN"), context.text);
  assert(!context.aria.includes("NaN"), context.aria);
});

test("контекст: лекция 1 (id 0) — «Теория · Лекция 1»", () => {
  const context = navigationContext({ screen: "theory", theoryLectureId: 0 });
  assert(context.text === "Теория · Лекция 1", context.text);
  assert(context.aria === "Вернуться к лекции 1", context.aria);
  assert(backDestination({ screen: "theory" }) === "lecture", "backDestination");
});

test("app: openTheory, exitTheory, restoreTheory и preview", () => {
  [
    "const openTheory =",
    "const exitTheory =",
    "const restoreTheory =",
    "const requestTheoryExit =",
    'preview === "theory"',
    'startScreen === "theory"',
    'key === "theory"',
    "ensureLectureRead",
  ].forEach((needle) => assert(app.includes(needle), `нет «${needle}»`));
  assert(/screen:\s*"theory"/.test(app), "запись истории theory");
  assert(app.includes("theoryReturnTo"), "theoryReturnTo");
});

test("app: locked-лекция редиректит без записи теории", () => {
  const block = app.slice(app.indexOf("const openTheory ="), app.indexOf("const openTheorySummary ="));
  assert(block.includes("!lectureState(id).unlocked"), "нет проверки unlocked");
  assert(block.includes("openLecture(id)"), "нет редиректа на лекцию");
  assert(block.includes("replaceState"), "нет replaceState");
});

test("app: справка не затирает запись теории (H-2)", () => {
  const block = app.slice(app.indexOf("const openSummary ="), app.indexOf("const returnFromSummary ="));
  assert(block.includes('state.screen === "theory"'), "parentState не знает theory");
  assert(block.includes('screen: "theory"'), "parentState.theory");
  assert(block.includes('backTo: fromTheory ? "theory" : null'), "summary не помечен backTo");
  assert(block.includes("history.state.screen !== parentState.screen"), "защита записи");
});

test("app: returnTo:plan и выход через returnToPlan", () => {
  const block = app.slice(app.indexOf("const exitTheory ="), app.indexOf("const leaveTheoryToLecture ="));
  assert(block.includes('returnTo === "plan"'), "нет ветки plan");
  assert(block.includes("planReturn({ advance: false })"), "нет returnToPlan");
  assert(block.includes("history.back()"), "нет history.back");
  assert(block.includes("replaceState"), "нет fallback-replaceState");
});

test("app: shell back и keyboard-ветка теории ведут в S4", () => {
  assert(app.includes("requestTheoryExit()"), "handleShellBack не зовёт S4");
  assert(events.includes('state.screen === "theory"'), "Escape не знает theory");
  assert(events.includes("requestTheoryExit"), "events не знает S4");
});

test("events: действия open-theory/check/next/back/read", () => {
  [
    'case "open-theory"',
    'case "theory-read"',
    'case "theory-pick"',
    'case "theory-check"',
    'case "theory-next"',
    'case "theory-exit"',
    'case "theory-back"',
    'case "theory-practice"',
    'case "theory-next-lecture"',
  ].forEach((needle) => assert(events.includes(needle), `нет «${needle}»`));
  assert(events.includes('"open-theory",'), "open-theory не в guard");
  assert(events.includes('"theory-check",'), "theory-check не в guard");
  assert(events.includes('"theory-next",'), "theory-next не в guard");
});

test("summary: для лекции с теорией primary — «К теории», без «Я прочитал»", () => {
  assert(summary.includes("const hasTheory"), "summary не знает теорию");
  assert(summary.includes('data-action="open-theory"'), "нет open-theory");
  assert(summary.includes("Вернуться к теории"), "нет повторного входа");
  assert(summary.includes("theory.finished"), "нет статуса прохождения");
});

test("lecture: карточка теории, CTA и ensureLectureRead", () => {
  assert(lecture.includes("ensureLectureRead"), "нет ensureLectureRead");
  assert(lecture.includes("theoryStats"), "нет stats");
  assert(lecture.includes("summary.readAll"), "нет ссылки «Читать всю теорию»");
  assert(lecture.includes("data-mode"), "нет replay-режима");
});

test("#128/D8: в плане больше нет ссылки на теорию", () => {
  assert(!plan.includes('data-action="open-theory"'), "ссылка на теорию вернулась");
  assert(!plan.includes('data-return-to="plan"'), "returnTo=plan вернулся");
  assert(!plan.includes("theoryStats"), "счётчик теории вернулся");
  /* Теория остаётся на карточке лекции — там ссылка обязана быть. */
  assert(lecture.includes("summary.readAll.action"), "теория пропала из лекции");
});

test("экран теории не содержит switch (check.type)", () => {
  assert(!/switch\s*\(\s*[^)]*\.type/.test(theory), "switch по типу в экране");
  assert(theory.includes("mechanic.render(model)"), "экран не зовёт mechanic.render");
  assert(theory.includes("mechanicFor("), "нет mechanicFor");
});

console.log(`\nНавигация теории: пройдено ${passed}, провалено ${failed}`);
process.exit(failed > 0 ? 1 : 0);

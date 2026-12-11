/* Реестр экранов: один список для nav/explanation/render. */
import {
  EXPLANATION_SCREENS,
  NAV_SCREENS,
  SCREEN_DEFINITIONS,
  SCREEN_REGISTRY,
  isExplanationScreen,
} from "../js/screen-registry.js";

let passed = 0;
let failed = 0;
const test = (name, fn) => {
  try { fn(); passed += 1; console.log(`PASS  ${name}`); }
  catch (error) { failed += 1; console.log(`FAIL  ${name}\n      ${error.message}`); }
};
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const equal = (actual, expected, message) =>
  assert(actual === expected, `${message}: ${actual} !== ${expected}`);

test("id экранов уникальны и есть в реестре", () => {
  const ids = SCREEN_DEFINITIONS.map((screen) => screen.id);
  equal(new Set(ids).size, ids.length, "дубли id");
  ids.forEach((id) => assert(SCREEN_REGISTRY[id], `нет ${id}`));
});

test("нижний док только home/practice/progress/explanation", () => {
  equal(NAV_SCREENS.join(","), "home,practice,progress,explanation", "nav");
});

test("explanation-гейт покрывает хаб, раздел и все сессии", () => {
  equal(EXPLANATION_SCREENS.length, 7, "explanation screens");
  assert(EXPLANATION_SCREENS.every((id) => isExplanationScreen(id)), "гейт");
  assert(!isExplanationScreen("practice"), "практика под гейтом");
});

test("#126: экран теории — nav:false, restore:theory, render:theory", () => {
  const theory = SCREEN_REGISTRY.theory;
  assert(theory, "нет theory");
  equal(theory.nav, false, "nav");
  equal(theory.restore, "theory", "restore");
  equal(theory.render, "theory", "render");
  assert(!NAV_SCREENS.includes("theory"), "теория в нижнем доке");
});

test("у каждого экрана есть render-ключ", () => {
  SCREEN_DEFINITIONS.forEach((screen) => assert(screen.render, `${screen.id}: нет render`));
});

console.log(`\nРеестр экранов: пройдено ${passed}, провалено ${failed}`);
process.exit(failed > 0 ? 1 : 0);

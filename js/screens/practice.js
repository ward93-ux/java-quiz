/* Практика: тонкий фасад. Хаб — practice-hub.js, задача — task-session.js. */

import { blockById } from "../practice-blocks.js?v=0.279";
import { blockState, clampPracticeScroll } from "../practice-state.js?v=0.279";
import { loadPractice, loadPracticeLast } from "../storage.js?v=0.279";
import {
  practiceHubHtml,
  practiceFocusInfo,
  findPracticeFocus,
  focusPracticeElement,
  capturePracticeReturn,
  restorePracticeReturn,
} from "./practice-hub.js?v=0.279";
import { destroyTaskEditor, setTaskFallback } from "./task-session.js?v=0.279";

export const renderPractice = ({ app, state, announce }) => {
  destroyTaskEditor();
  const returning = Boolean(state && state.practiceReturn);
  const active = typeof document !== "undefined" ? document.activeElement : null;
  const previousFocus = returning ? null : practiceFocusInfo(app, active);
  const scrollY = typeof window !== "undefined" ? window.scrollY : 0;
  const block = blockById("first-practice");
  app.innerHTML = practiceHubHtml({
    state,
    practice: loadPractice(),
    now: Date.now(),
    block,
    blockStat: block ? blockState(block.id) : null,
    lastOpenedId: loadPracticeLast()?.id || null,
  });
  if (returning) return;
  if (previousFocus) {
    const next = findPracticeFocus(app, previousFocus);
    focusPracticeElement(next || app.querySelector("[data-screen-focus]"));
  }
  if (typeof window !== "undefined" && Math.abs(window.scrollY - scrollY) > 2) {
    const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    window.scrollTo(0, clampPracticeScroll(scrollY, max));
  }
};

setTaskFallback(renderPractice);

export * from "./task-session.js?v=0.279";
export { practiceHubHtml, capturePracticeReturn, restorePracticeReturn };

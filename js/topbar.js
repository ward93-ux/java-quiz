/* Контекстная шапка: стрелка возврата вместо логотипа.
   v0.191: две подписи — полная и короткая для 320 (AC-10). */

export const createTopbar = ({ root, back, label }) => {
  if (!root || !back) return { set: () => {}, clear: () => {} };

  let onBack = null;
  const textEl = label ? label.querySelector(".topbar__back-text") : null;
  const shortEl = label ? label.querySelector(".topbar__back-short") : null;

  const writeLabel = (text, shortText) => {
    if (!label) return;
    const full = text || "";
    const short = shortText && shortText !== full ? shortText : "";
    if (textEl && shortEl) {
      textEl.textContent = full;
      shortEl.textContent = short;
      label.classList.toggle("has-short", Boolean(short));
      return;
    }
    label.textContent = full;
  };

  const set = ({ text, shortText, aria, action }) => {
    root.classList.add("is-context");
    back.hidden = false;
    writeLabel(text || "Назад", shortText || "");
    back.setAttribute("aria-label", aria || "Назад");
    onBack = typeof action === "function" ? action : null;
  };

  const clear = () => {
    root.classList.remove("is-context");
    back.hidden = true;
    writeLabel("", "");
    back.setAttribute("aria-label", "Назад");
    onBack = null;
  };

  back.addEventListener("click", () => {
    if (onBack) onBack();
  });

  return { set, clear };
};

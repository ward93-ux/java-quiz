/* Контекстная шапка: стрелка возврата вместо логотипа. */

export const createTopbar = ({ root, back, label }) => {
  if (!root || !back) return { set: () => {}, clear: () => {} };

  let onBack = null;

  const set = ({ text, aria, action }) => {
    root.classList.add("is-context");
    back.hidden = false;
    if (label) label.textContent = text || "Назад";
    back.setAttribute("aria-label", aria || "Назад");
    onBack = typeof action === "function" ? action : null;
  };

  const clear = () => {
    root.classList.remove("is-context");
    back.hidden = true;
    if (label) label.textContent = "";
    back.setAttribute("aria-label", "Назад");
    onBack = null;
  };

  back.addEventListener("click", () => {
    if (onBack) onBack();
  });

  return { set, clear };
};

/* UI-примитивы: модальные окна, тосты, буфер обмена. */
import { escapeHtml } from "./util.js?v=0.266";

/* ---------- Модальные окна и тосты ---------- */

/* Модуль импортируется и в node-тестах без DOM: корни находятся лениво,
   а вызовы модалок/тостов без документа — no-op. */
const modalRoot = typeof document !== "undefined" ? document.getElementById("modal-root") : null;
const toastRoot = typeof document !== "undefined" ? document.getElementById("toast-root") : null;

let lastFocused = null;
let lastCloseHandler = null;

const focusable = (root) =>
  [...root.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(
    (element) => !element.disabled && element.offsetParent !== null
  );

const onModalKeydown = (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    closeModal();
    return;
  }

  if (event.key !== "Tab") return;

  const card = modalRoot.querySelector(".modal__card");
  if (!card) return;

  const items = focusable(card);
  if (!items.length) {
    event.preventDefault();
    return;
  }

  const first = items[0];
  const last = items[items.length - 1];

  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
};

const closeModal = () => {
  if (!modalRoot) return;
  document.removeEventListener("keydown", onModalKeydown);
  modalRoot.innerHTML = "";
  document.body.classList.remove("is-locked");

  if (lastFocused && typeof lastFocused.focus === "function") {
    lastFocused.focus();
  }
  lastFocused = null;

  const onClose = lastCloseHandler;
  lastCloseHandler = null;
  if (typeof onClose === "function") onClose();
};

const showModal = ({
  title,
  body,
  actions = [],
  input,
  returnFocus,
  sheet = false,
  text = false,
  grab = false,
  kicker = "",
  onClose = null,
}) => {
  if (!modalRoot) return;
  modalRoot.innerHTML = `
    <div class="modal${sheet ? " modal--sheet" : ""}">
      <div class="modal__backdrop" data-modal-close></div>
      <div class="modal__card" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        ${grab ? '<div class="sheet__grab" aria-hidden="true"></div>' : ""}
        ${kicker ? `<p class="modal__kicker">${escapeHtml(kicker)}</p>` : ""}
        <h2 class="modal__title" id="modal-title">${escapeHtml(title)}</h2>
        <div class="modal__text">${body}</div>
        ${input ? `<input class="modal__input" readonly value="${escapeHtml(input)}" onclick="this.select()" />` : ""}
        <div class="modal__actions"></div>
      </div>
    </div>`;
  document.body.classList.add("is-locked");
  lastFocused = returnFocus || document.activeElement;
  lastCloseHandler = typeof onClose === "function" ? onClose : null;
  document.addEventListener("keydown", onModalKeydown);

  const box = modalRoot.querySelector(".modal__actions");
  const textActions = Boolean(text && sheet);
  actions.forEach(({ label, variant, onClick }) => {
    const button = document.createElement("button");
    if (textActions) {
      /* text/sheet: только текст, 44 px, primary — accent (H4). */
      button.className = `modal__action${variant === "primary" ? " is-primary" : ""}`;
    } else {
      button.className = `btn${variant === "primary" ? " btn--primary" : variant === "danger" ? " btn--danger" : ""}`;
    }
    button.type = "button";
    button.textContent = label;
    button.addEventListener("click", () => {
      closeModal();
      if (onClick) onClick();
    });
    box.appendChild(button);
  });

  modalRoot.querySelector("[data-modal-close]").addEventListener("click", closeModal);

  const card = modalRoot.querySelector(".modal__card");
  const firstAction = box.querySelector("button") || card.querySelector("input") || card;
  if (!firstAction.hasAttribute("tabindex") && firstAction === card) {
    card.setAttribute("tabindex", "-1");
  }
  firstAction.focus();
};

let toastTimer = null;
const toast = (message) => {
  if (!toastRoot) {
    console.log(`[toast] ${message}`);
    return;
  }
  toastRoot.innerHTML = `<div class="toast">${escapeHtml(message)}</div>`;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { toastRoot.innerHTML = ""; }, 2800);
};

const copyText = async (text) => {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (error) {
    /* пробуем запасной способ */
  }
  const previousFocus = document.activeElement;
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    if (previousFocus && typeof previousFocus.focus === "function") previousFocus.focus();
    return ok;
  } catch (error) {
    return false;
  }
};

const isModalOpen = () => Boolean(modalRoot && modalRoot.children.length > 0);

let updateBar = null;

const showUpdateBar = (onUpdate) => {
  if (updateBar || typeof document === "undefined") return;

  updateBar = document.createElement("div");
  updateBar.className = "update-bar";
  updateBar.setAttribute("role", "status");
  updateBar.innerHTML = `
    <span class="update-bar__icon">⬆️</span>
    <span class="update-bar__text">Доступно обновление</span>
    <button class="btn btn--primary update-bar__btn" type="button" data-update>Обновить</button>
    <button class="update-bar__close" type="button" aria-label="Скрыть уведомление" data-dismiss>×</button>`;

  updateBar.querySelector("[data-update]").addEventListener("click", () => {
    updateBar.remove();
    updateBar = null;
    onUpdate();
  });

  updateBar.querySelector("[data-dismiss]").addEventListener("click", () => {
    updateBar.remove();
    updateBar = null;
  });

  document.body.appendChild(updateBar);
};

const clearHash = () => {
  if (location.hash) history.replaceState(null, "", location.pathname + location.search);
};

export { showModal, closeModal, toast, copyText, clearHash, isModalOpen, showUpdateBar };

/* UI-примитивы: модальные окна, тосты, буфер обмена. */
import { escapeHtml } from "./util.js?v=35";

/* ---------- Модальные окна и тосты ---------- */

const modalRoot = document.getElementById("modal-root");
const toastRoot = document.getElementById("toast-root");

const closeModal = () => {
  modalRoot.innerHTML = "";
  document.body.classList.remove("is-locked");
};

const showModal = ({ title, body, actions = [], input }) => {
  modalRoot.innerHTML = `
    <div class="modal">
      <div class="modal__backdrop" data-modal-close></div>
      <div class="modal__card" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <h2 class="modal__title" id="modal-title">${escapeHtml(title)}</h2>
        <div class="modal__text">${body}</div>
        ${input ? `<input class="modal__input" readonly value="${escapeHtml(input)}" onclick="this.select()" />` : ""}
        <div class="modal__actions"></div>
      </div>
    </div>`;
  document.body.classList.add("is-locked");

  const box = modalRoot.querySelector(".modal__actions");
  actions.forEach(({ label, variant, onClick }) => {
    const button = document.createElement("button");
    button.className = `btn${variant === "primary" ? " btn--primary" : ""}`;
    button.textContent = label;
    button.addEventListener("click", () => {
      closeModal();
      if (onClick) onClick();
    });
    box.appendChild(button);
  });

  modalRoot.querySelector("[data-modal-close]").addEventListener("click", closeModal);
};

let toastTimer = null;
const toast = (message) => {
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
    return ok;
  } catch (error) {
    return false;
  }
};

const isModalOpen = () => modalRoot.children.length > 0;

let updateBar = null;

const showUpdateBar = (onUpdate) => {
  if (updateBar) return;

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

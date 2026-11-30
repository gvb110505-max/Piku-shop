// 모든 손님 페이지 공통: 상단 장바구니 개수, 인스타그램 링크, 알림 메시지

import { api } from "./api.js";

export function setCartCount(count) {
  document.querySelectorAll("[data-cart-count]").forEach((el) => (el.textContent = count));
}

export async function refreshCartCount() {
  try {
    const cart = await api("/api/cart", { errorPage: false });
    setCartCount(cart.count);
  } catch {
    /* 개수 표시는 실패해도 페이지는 그대로 */
  }
}

export function setInstagram(id) {
  document.querySelectorAll("[data-insta-link]").forEach((a) => {
    if (id) a.href = "https://instagram.com/" + id;
    else a.remove();
  });
}

let toastTimer;
export function toast(message, { error = false } = {}) {
  let el = document.querySelector(".toast");
  if (!el) {
    el = document.createElement("div");
    el.className = "toast";
    el.setAttribute("role", "status");
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.classList.toggle("err", error);
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}

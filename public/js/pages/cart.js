// 장바구니 페이지: 서버에 저장된 장바구니 표시, 수량 변경, 결제 시작
// 결제 버튼은 누르는 즉시 잠기고(중복 클릭 방지), 서버도 같은 장바구니로는 결제창을 하나만 만듦

import { api, ApiError } from "../core/api.js";
import { setCartCount, toast } from "../core/layout.js";
import { won, noStr, detailUrl, esc, photo } from "../core/format.js";

const box = document.getElementById("cart");
const PHONE_KEY = "piku_phone";
let paying = false;

const store = {
  get(k) { try { return localStorage.getItem(k) || ""; } catch { return ""; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};

function render(cart) {
  setCartCount(cart.count);
  if (!cart.items.length) {
    box.innerHTML = `<div class="empty-cart">장바구니가 비어 있어요.<br><a class="btn-dark" href="/#shop">쇼핑하러 가기</a></div>`;
    return;
  }
  box.innerHTML = `
    <div class="lines">${cart.items.map((i) => `
      <div class="line">
        <div class="ph">${photo(i.image, noStr(i.no))}</div>
        <div class="meta">
          <a class="no" href="${detailUrl(i.no)}">${noStr(i.no)}</a>
          <div class="sub">${esc(i.type)} · ${esc(i.size)}</div>
        </div>
        <div class="right">
          <div class="pr">${won(i.price * i.qty)}</div>
          <div class="qty">
            <button data-act="qty" data-no="${i.no}" data-size="${esc(i.size)}" data-qty="${i.qty - 1}" aria-label="수량 빼기">−</button>
            <span>${i.qty}</span>
            <button data-act="qty" data-no="${i.no}" data-size="${esc(i.size)}" data-qty="${i.qty + 1}" aria-label="수량 더하기">＋</button>
          </div>
          <button class="rm" data-act="rm" data-no="${i.no}" data-size="${esc(i.size)}">삭제</button>
        </div>
      </div>`).join("")}
    </div>
    <div class="sum"><span>TOTAL</span><b>${won(cart.total)}</b></div>
    <div class="pay">
      <label for="phone">휴대폰 번호</label>
      <input class="field" id="phone" type="tel" inputmode="numeric" autocomplete="tel" placeholder="01012345678" value="${esc(store.get(PHONE_KEY))}">
      <p class="note">결제는 페이앱(PayApp) 결제창에서 진행돼요. 한 번 결제된 주문은 다시 결제되지 않아요.</p>
      <button class="btn-dark" id="payBtn">${won(cart.total)} 결제하기</button>
    </div>`;
}

async function change(act, no, size, qty) {
  try {
    const cart = act === "rm"
      ? await api("/api/cart/items", { method: "DELETE", body: { no, size } })
      : await api("/api/cart/items", { method: "PATCH", body: { no, size, qty } });
    render(cart);
  } catch (e) {
    if (e instanceof ApiError && e.status < 500) toast(e.message, { error: true });
  }
}

async function checkout() {
  if (paying) return; // 이미 결제 진행 중이면 무시
  const btn = document.getElementById("payBtn");
  const phone = document.getElementById("phone").value.replace(/\D/g, "");
  if (!/^01[016789]\d{7,8}$/.test(phone)) {
    toast("휴대폰 번호를 정확히 입력해 주세요.", { error: true });
    return;
  }
  paying = true;
  btn.disabled = true;
  btn.textContent = "결제창 여는 중…";
  store.set(PHONE_KEY, phone);
  try {
    const { payurl } = await api("/api/checkout", { method: "POST", body: { phone } });
    location.href = payurl;
  } catch (e) {
    paying = false;
    btn.disabled = false;
    btn.textContent = "다시 결제하기";
    if (e instanceof ApiError && e.status < 500) toast(e.message, { error: true });
  }
}

box.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.id === "payBtn") return checkout();
  if (b.dataset.act) change(b.dataset.act, Number(b.dataset.no), b.dataset.size, Number(b.dataset.qty));
});

// 결제창에서 '뒤로'로 돌아오면 버튼 잠금 풀기
window.addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});

render(await api("/api/cart"));

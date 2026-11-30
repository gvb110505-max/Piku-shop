// 주문 결과 페이지: 결제 상태 확인 (결제창에서 돌아오면 여기로 옴)
// 결제 완료된 주문은 잠겨서 결제 버튼이 다시 나오지 않음

import { api } from "../core/api.js";
import { refreshCartCount } from "../core/layout.js";
import { won, noStr, esc, dateTime } from "../core/format.js";

const box = document.getElementById("order");
const id = new URLSearchParams(location.search).get("id") || "";

const LABEL = {
  pending: ["결제 대기", "아직 결제가 완료되지 않았어요."],
  paid: ["결제 완료", "주문이 정상 처리됐어요. 이 주문은 다시 결제되지 않아요."],
  cancelled: ["결제 취소", "결제가 취소됐어요."],
  refunded: ["환불 완료", "결제가 취소되어 환불됐어요."],
  superseded: ["주문 변경됨", "장바구니가 바뀌어 새 주문으로 대체됐어요."],
  failed: ["결제 실패", "결제창을 열지 못했어요. 장바구니에서 다시 시도해 주세요."],
  review: ["확인 중", "결제 내용을 확인하고 있어요. 문의 주시면 안내해 드릴게요."],
};

function render(o) {
  const [title, msg] = LABEL[o.status] || [o.status, ""];
  box.innerHTML = `
    <div class="status-box">
      <div class="st">${esc(title)}</div>
      <p>${esc(msg)}</p>
      <p style="margin-top:8px">${won(o.amount)}${o.paidAt ? " · " + dateTime(o.paidAt) : ""}</p>
      <div class="oid">주문번호 ${esc(o.id)}</div>
      <div class="actions">
        ${o.status === "pending" && o.payurl ? `<a class="btn-dark" href="${esc(o.payurl)}">결제 계속하기</a>` : ""}
        ${["failed", "superseded", "cancelled"].includes(o.status) ? `<a class="btn-dark" href="/cart.html">장바구니로</a>` : ""}
        <a class="btn-line" href="/">쇼핑 계속하기</a>
      </div>
    </div>
    <div class="lines">${o.items.map((i) => `
      <div class="line">
        <div class="meta"><span class="no">${noStr(i.no)}</span><div class="sub">${esc(i.type)} · ${esc(i.size)} · ${i.qty}개</div></div>
        <div class="right"><div class="pr">${won(i.price * i.qty)}</div></div>
      </div>`).join("")}
    </div>`;
}

// 결제 대기 중이면 잠깐 동안 상태를 다시 확인 (페이앱 통보가 조금 늦게 올 수 있음)
async function poll(tries = 0) {
  const { order } = await api(`/api/orders/${encodeURIComponent(id)}`);
  render(order);
  if (order.status === "pending" && tries < 20) setTimeout(() => poll(tries + 1), 3000);
  if (order.status === "paid") refreshCartCount();
}

refreshCartCount();
if (!id) box.innerHTML = `<div class="empty-cart">주문 번호가 없어요.<br><a class="btn-dark" href="/">홈으로</a></div>`;
else poll();

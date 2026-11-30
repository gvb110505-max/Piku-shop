// 주문·결제
//  더블결제 방지:
//   1) 같은 장바구니로는 결제 대기 주문이 하나만 생김 (DB 유니크 잠금 orders_one_pending)
//      → 결제 버튼을 여러 번 눌러도 같은 결제창을 다시 돌려줌
//   2) 장바구니가 바뀌어 새 주문을 만들면, 이전 결제 대기 주문의 결제요청은 취소
//   3) 결제 완료 처리는 status='pending'인 주문에만 한 번 적용 (조건부 UPDATE)
//      → 페이앱 통보가 여러 번 와도 한 번만 처리되고, 완료된 주문은 잠김

import { HttpError, json, text, readJson, now, randomId, sha256, safeEqual } from "../lib/http.js";
import { loadCart } from "./cart.js";
import * as payapp from "../lib/payapp.js";

const noStr = (n) => "NO." + String(n).padStart(2, "0");

function normalizePhone(v) {
  const digits = String(v || "").replace(/\D/g, "");
  return /^01[016789]\d{7,8}$/.test(digits) ? digits : null;
}

function newOrderId() {
  const d = new Date(Date.now() + 9 * 3600e3); // 한국 시간
  const ymd = d.toISOString().slice(0, 10).replace(/-/g, "");
  return `P${ymd}-${randomId(4).toUpperCase()}`;
}

function goodName(items) {
  const first = `${noStr(items[0].no)} ${items[0].type}`;
  return items.length > 1 ? `${first} 외 ${items.length - 1}건` : first;
}

async function pendingFor(env, sessionId, cartHash) {
  return env.DB.prepare(
    "SELECT id, payurl FROM orders WHERE session_id = ? AND cart_hash = ? AND status = 'pending'"
  ).bind(sessionId, cartHash).first();
}

function reuse(existing) {
  if (!existing.payurl) {
    throw new HttpError(409, "결제창을 준비하고 있어요. 잠시 후 다시 눌러 주세요.", "in_progress");
  }
  return json({ orderId: existing.id, payurl: existing.payurl, reused: true });
}

// POST /api/checkout { phone }
export async function checkout(request, env, session) {
  if (!payapp.isMock(env) && !payapp.isConfigured(env)) {
    throw new HttpError(503, "결제 준비 중이에요. 잠시 후 다시 시도해 주세요.", "payment_not_ready");
  }
  const body = await readJson(request);
  const phone = normalizePhone(body.phone);
  if (!phone) throw new HttpError(400, "휴대폰 번호를 정확히 입력해 주세요.");

  const cart = await loadCart(env, session.id);
  if (!cart.items.length) throw new HttpError(400, "장바구니가 비어 있어요.", "empty_cart");
  if (cart.total < 1000) throw new HttpError(400, "1,000원 이상부터 결제할 수 있어요.");

  const items = cart.items.map(({ no, type, size, qty, price }) => ({ no, type, size, qty, price }));
  const cartHash = await sha256(JSON.stringify({ items, phone }));

  // 같은 장바구니로 이미 결제 대기 중이면 그 결제창을 그대로 사용
  const existing = await pendingFor(env, session.id, cartHash);
  if (existing) return reuse(existing);

  // 장바구니가 바뀌었으면 이전 결제 대기 주문은 취소 (예전 결제창으로 또 결제되지 않게)
  const { results: stale } = await env.DB.prepare(
    "SELECT id, mul_no FROM orders WHERE session_id = ? AND status = 'pending'"
  ).bind(session.id).all();
  for (const o of stale) {
    if (o.mul_no) {
      try {
        await payapp.cancelPayment(env, { mul_no: o.mul_no, memo: "새 주문으로 대체", ready: true });
      } catch (e) {
        console.warn("이전 결제요청 취소 실패", o.id, e.message);
      }
    }
    await env.DB.prepare(
      "UPDATE orders SET status = 'superseded', updated_at = ? WHERE id = ? AND status = 'pending'"
    ).bind(now(), o.id).run();
  }

  const orderId = newOrderId();
  try {
    await env.DB.prepare(
      `INSERT INTO orders (id, session_id, items, amount, phone, cart_hash, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
    ).bind(orderId, session.id, JSON.stringify(items), cart.total, phone, cartHash, now(), now()).run();
  } catch (e) {
    // 동시에 두 번 눌러서 다른 요청이 먼저 주문을 만든 경우
    const raced = await pendingFor(env, session.id, cartHash);
    if (raced) return reuse(raced);
    throw e;
  }

  const origin = new URL(request.url).origin;
  try {
    const { mul_no, payurl } = await payapp.requestPayment(env, {
      orderId,
      goodname: goodName(items),
      price: cart.total,
      phone,
      feedbackurl: `${origin}/api/payapp/feedback`,
      returnurl: `${origin}/order.html?id=${orderId}`,
    });
    await env.DB.prepare("UPDATE orders SET mul_no = ?, payurl = ?, updated_at = ? WHERE id = ?")
      .bind(mul_no, payurl, now(), orderId).run();
    return json({ orderId, payurl }, 201);
  } catch (e) {
    await env.DB.prepare("UPDATE orders SET status = 'failed', note = ?, updated_at = ? WHERE id = ?")
      .bind(String(e.message).slice(0, 300), now(), orderId).run();
    throw new HttpError(502, "결제창을 열지 못했어요. 다시 시도해 주세요.", "payment_request_failed");
  }
}

export function orderView(o, { admin = false } = {}) {
  const view = {
    id: o.id,
    status: o.status,
    amount: o.amount,
    items: JSON.parse(o.items),
    createdAt: o.created_at,
    paidAt: o.paid_at,
    payurl: o.status === "pending" ? o.payurl : null,
  };
  if (admin) Object.assign(view, { phone: o.phone, mulNo: o.mul_no, note: o.note, updatedAt: o.updated_at });
  return view;
}

// GET /api/orders/:id — 본인(같은 세션) 주문만 조회
export async function getOrder(request, env, session, id) {
  const o = await env.DB.prepare("SELECT * FROM orders WHERE id = ? AND session_id = ?").bind(id, session.id).first();
  if (!o) throw new HttpError(404, "주문을 찾을 수 없어요.", "not_found");
  return json({ order: orderView(o) });
}

// ---------------- 페이앱 결제 통보 ----------------

// 통보 내용을 검증하고 주문 상태를 한 번만 바꿈. 반환값은 기록용 결과 문자열.
export async function applyFeedback(env, f) {
  const ok =
    (await safeEqual(f.userid || "", env.PAYAPP_USERID || "")) &&
    (await safeEqual(f.linkkey || "", env.PAYAPP_LINKKEY || "")) &&
    (await safeEqual(f.linkval || "", env.PAYAPP_LINKVAL || ""));
  if (!ok) return "rejected";

  const order = await env.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(f.var1 || "").first();
  if (!order) return "unknown_order";
  if (order.mul_no && f.mul_no && order.mul_no !== f.mul_no) return "mul_no_mismatch";

  const t = now();
  const state = String(f.pay_state || "");

  if (state === payapp.PAY_STATE.PAID) {
    if (Number(f.price) !== order.amount) {
      await env.DB.prepare(
        "UPDATE orders SET status = 'review', note = ?, updated_at = ? WHERE id = ? AND status IN ('pending', 'superseded')"
      ).bind(`결제 금액 불일치: ${f.price}원 (주문 ${order.amount}원)`, t, order.id).run();
      return "amount_mismatch";
    }
    const res = await env.DB.prepare(
      "UPDATE orders SET status = 'paid', paid_at = ?, updated_at = ? WHERE id = ? AND status IN ('pending', 'superseded')"
    ).bind(t, t, order.id).run();
    if (!res.meta.changes) return "already_" + order.status;
    // 결제한 상품은 장바구니에서 빼기
    const items = JSON.parse(order.items);
    await env.DB.batch(items.map((i) =>
      env.DB.prepare("DELETE FROM cart_items WHERE session_id = ? AND product_no = ? AND size = ?")
        .bind(order.session_id, i.no, i.size)
    ));
    return "paid";
  }
  if (payapp.PAY_STATE.REQUEST_CANCELLED.includes(state)) {
    const res = await env.DB.prepare(
      "UPDATE orders SET status = 'cancelled', updated_at = ? WHERE id = ? AND status IN ('pending', 'superseded')"
    ).bind(t, order.id).run();
    return res.meta.changes ? "cancelled" : "ignored";
  }
  if (payapp.PAY_STATE.PAYMENT_CANCELLED.includes(state)) {
    const res = await env.DB.prepare(
      "UPDATE orders SET status = 'refunded', updated_at = ? WHERE id = ? AND status = 'paid'"
    ).bind(t, order.id).run();
    return res.meta.changes ? "refunded" : "ignored";
  }
  return "ignored";
}

// POST /api/payapp/feedback — 페이앱 서버가 호출
export async function feedback(request, env) {
  const raw = await request.text();
  const f = Object.fromEntries(new URLSearchParams(raw));
  let result;
  try {
    result = await applyFeedback(env, f);
  } catch (e) {
    console.error("결제 통보 처리 오류", e);
    await logEvent(env, f, "error: " + e.message, raw);
    return text("FAIL", 500); // 페이앱이 다시 보내도록
  }
  await logEvent(env, f, result, raw);
  if (result === "rejected") return text("FAIL", 403);
  return text("SUCCESS");
}

async function logEvent(env, f, result, raw) {
  const safeRaw = raw.replace(/(linkkey|linkval)=[^&]*/g, "$1=***");
  await env.DB.prepare(
    "INSERT INTO payment_events (order_id, mul_no, pay_state, result, raw, created_at) VALUES (?, ?, ?, ?, ?, ?)"
  ).bind(f.var1 || null, f.mul_no || null, f.pay_state || null, result, safeRaw.slice(0, 4000), now()).run();
}

// ---------------- 테스트용 가짜 결제창 (PAYMENT_MODE=mock 일 때만) ----------------

export async function mockPayPage(request, env) {
  if (!payapp.isMock(env)) throw new HttpError(404, "없는 페이지예요.", "not_found");
  const id = new URL(request.url).searchParams.get("order") || "";
  const o = await env.DB.prepare("SELECT id, amount, status FROM orders WHERE id = ?").bind(id).first();
  if (!o) throw new HttpError(404, "주문을 찾을 수 없어요.", "not_found");
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>테스트 결제</title><body style="font-family:sans-serif;text-align:center;padding:60px 16px">
<p style="color:#c0392b">⚠ 테스트 결제창 (실제 결제 아님)</p><h2>${esc(o.id)}</h2><p>${o.amount.toLocaleString("ko-KR")}원 · 상태 ${esc(o.status)}</p>
<form method="post" action="/api/mock-pay"><input type="hidden" name="order" value="${esc(o.id)}">
<button name="state" value="4" style="padding:14px 30px">결제 완료</button>
<button name="state" value="8" style="padding:14px 30px">결제 취소</button></form>`,
    { headers: { "content-type": "text/html; charset=utf-8" } });
}

export async function mockPaySubmit(request, env) {
  if (!payapp.isMock(env)) throw new HttpError(404, "없는 페이지예요.", "not_found");
  const form = await request.formData();
  const o = await env.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(form.get("order") || "").first();
  if (!o) throw new HttpError(404, "주문을 찾을 수 없어요.", "not_found");
  const f = {
    userid: env.PAYAPP_USERID, linkkey: env.PAYAPP_LINKKEY, linkval: env.PAYAPP_LINKVAL,
    var1: o.id, mul_no: o.mul_no, price: String(o.amount), pay_state: String(form.get("state") || "4"),
  };
  const result = await applyFeedback(env, f);
  await logEvent(env, f, result + " (mock)", new URLSearchParams(f).toString());
  return Response.redirect(new URL(`/order.html?id=${o.id}`, request.url).toString(), 303);
}

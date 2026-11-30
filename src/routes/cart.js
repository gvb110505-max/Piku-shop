// 장바구니: 세션별로 서버(DB)에 저장 → 새로고침하거나 창을 닫아도 유지

import { HttpError, json, readJson, now, toInt } from "../lib/http.js";
import { toProduct } from "./products.js";

const MAX_QTY = 20;

// 현재 장바구니를 상품 정보와 함께 읽음 (숨김·삭제된 상품은 제외)
export async function loadCart(env, sessionId) {
  const { results } = await env.DB.prepare(
    `SELECT c.product_no, c.size, c.qty, p.*
       FROM cart_items c JOIN products p ON p.no = c.product_no
      WHERE c.session_id = ? AND p.visible = 1
      ORDER BY c.added_at`
  ).bind(sessionId).all();
  const items = results.map((r) => {
    const p = toProduct(r);
    return { no: p.no, type: p.type, price: p.price, size: r.size, qty: r.qty, image: p.images[0] || "" };
  });
  const total = items.reduce((s, i) => s + i.price * i.qty, 0);
  return { items, count: items.reduce((s, i) => s + i.qty, 0), total };
}

function sizeOptions(sizes) {
  return String(sizes || "FREE").split(",").map((s) => s.trim()).filter(Boolean);
}

async function checkItem(env, body) {
  const no = toInt(body.no, { min: 1 });
  if (no === null) throw new HttpError(400, "상품 번호가 올바르지 않아요.");
  const product = await env.DB.prepare("SELECT sizes FROM products WHERE no = ? AND visible = 1").bind(no).first();
  if (!product) throw new HttpError(404, "판매하지 않는 상품이에요.", "not_found");
  const options = sizeOptions(product.sizes);
  const size = String(body.size ?? options[0] ?? "").trim();
  if (!options.includes(size)) throw new HttpError(400, "사이즈를 골라 주세요.");
  return { no, size };
}

// GET /api/cart
export async function getCart(request, env, session) {
  return json(await loadCart(env, session.id));
}

// POST /api/cart/items { no, size, qty } — 담기 (이미 있으면 수량 추가)
export async function addItem(request, env, session) {
  const body = await readJson(request);
  const { no, size } = await checkItem(env, body);
  const qty = toInt(body.qty ?? 1, { min: 1, max: MAX_QTY });
  if (qty === null) throw new HttpError(400, `수량은 1~${MAX_QTY}개로 골라 주세요.`);
  await env.DB.prepare(
    `INSERT INTO cart_items (session_id, product_no, size, qty, added_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (session_id, product_no, size) DO UPDATE SET qty = MIN(qty + excluded.qty, ${MAX_QTY})`
  ).bind(session.id, no, size, qty, now()).run();
  return json(await loadCart(env, session.id));
}

// PATCH /api/cart/items { no, size, qty } — 수량 변경 (0이면 삭제)
export async function setQty(request, env, session) {
  const body = await readJson(request);
  const no = toInt(body.no, { min: 1 });
  const qty = toInt(body.qty, { min: 0, max: MAX_QTY });
  if (no === null || qty === null) throw new HttpError(400, "수량이 올바르지 않아요.");
  const size = String(body.size ?? "");
  if (qty === 0) {
    await env.DB.prepare("DELETE FROM cart_items WHERE session_id = ? AND product_no = ? AND size = ?")
      .bind(session.id, no, size).run();
  } else {
    await env.DB.prepare("UPDATE cart_items SET qty = ? WHERE session_id = ? AND product_no = ? AND size = ?")
      .bind(qty, session.id, no, size).run();
  }
  return json(await loadCart(env, session.id));
}

// DELETE /api/cart/items { no, size }
export async function removeItem(request, env, session) {
  const body = await readJson(request);
  await env.DB.prepare("DELETE FROM cart_items WHERE session_id = ? AND product_no = ? AND size = ?")
    .bind(session.id, toInt(body.no) ?? 0, String(body.size ?? "")).run();
  return json(await loadCart(env, session.id));
}

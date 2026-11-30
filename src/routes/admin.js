// 관리자 전용 API (권한은 lib/auth.js 에서 확인)

import { HttpError, json, readJson, now, randomId } from "../lib/http.js";
import { hashToken, ROLES } from "../lib/auth.js";
import { orderView } from "./orders.js";
import { getSettings } from "./products.js";
import * as payapp from "../lib/payapp.js";

// GET /api/admin/me
export async function me(request, env, admin) {
  return json({
    name: admin.name,
    role: admin.role,
    permissions: ROLES[admin.role],
    payment: payapp.isMock(env) ? "mock" : payapp.isConfigured(env) ? "ready" : "not_configured",
  });
}

// ---------------- 주문 ----------------

const STATUSES = ["pending", "paid", "cancelled", "refunded", "superseded", "failed", "review"];

// GET /api/admin/orders?status=paid
export async function listOrders(request, env) {
  const status = new URL(request.url).searchParams.get("status");
  const stmt = STATUSES.includes(status)
    ? env.DB.prepare("SELECT * FROM orders WHERE status = ? ORDER BY created_at DESC LIMIT 200").bind(status)
    : env.DB.prepare("SELECT * FROM orders ORDER BY created_at DESC LIMIT 200");
  const { results } = await stmt.all();
  return json({ orders: results.map((o) => orderView(o, { admin: true })) });
}

// POST /api/admin/orders/:id/cancel { memo } — 결제 취소 (owner)
export async function cancelOrder(request, env, admin, id) {
  const body = await readJson(request);
  const o = await env.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(id).first();
  if (!o) throw new HttpError(404, "주문을 찾을 수 없어요.", "not_found");
  if (!["paid", "pending", "review"].includes(o.status)) throw new HttpError(409, "이미 끝난 주문이에요.");
  if (o.mul_no) {
    try {
      await payapp.cancelPayment(env, { mul_no: o.mul_no, memo: String(body.memo || "").slice(0, 100), ready: o.status === "pending" });
    } catch (e) {
      throw new HttpError(502, "페이앱 취소 실패: " + e.message, "payment_cancel_failed");
    }
  }
  const next = o.status === "pending" ? "cancelled" : "refunded";
  await env.DB.prepare("UPDATE orders SET status = ?, note = ?, updated_at = ? WHERE id = ?")
    .bind(next, `${admin.name} 취소${body.memo ? ": " + String(body.memo).slice(0, 100) : ""}`, now(), id).run();
  const row = await env.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(id).first();
  return json({ order: orderView(row, { admin: true }) });
}

// ---------------- 설정 ----------------

export async function readSettings(request, env) {
  return json({ settings: await getSettings(env) });
}

export async function writeSettings(request, env) {
  const body = await readJson(request);
  const insta = String(body.insta ?? "").trim().replace(/^@/, "");
  if (insta && !/^[A-Za-z0-9._]{1,30}$/.test(insta)) throw new HttpError(400, "인스타그램 아이디 형식이 올바르지 않아요.");
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('insta', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .bind(insta).run();
  return json({ settings: await getSettings(env) });
}

// ---------------- 관리자 토큰 (owner) ----------------

export async function listTokens(request, env) {
  const { results } = await env.DB.prepare(
    "SELECT id, name, role, created_at, last_used, revoked FROM admin_tokens ORDER BY created_at DESC"
  ).all();
  return json({ tokens: results });
}

// POST /api/admin/tokens { name, role } → 토큰 원문은 이때 한 번만 보여줌
export async function createToken(request, env) {
  const body = await readJson(request);
  const name = String(body.name || "").trim().slice(0, 40);
  if (!name) throw new HttpError(400, "이름을 입력해 주세요.");
  if (!(body.role in ROLES)) throw new HttpError(400, "권한을 골라 주세요.");
  const token = "piku_" + randomId(24);
  const id = randomId(8);
  await env.DB.prepare(
    "INSERT INTO admin_tokens (id, name, role, token_hash, created_at) VALUES (?, ?, ?, ?, ?)"
  ).bind(id, name, body.role, await hashToken(token), now()).run();
  return json({ id, name, role: body.role, token }, 201);
}

// DELETE /api/admin/tokens/:id — 토큰 취소
export async function revokeToken(request, env, admin, id) {
  const res = await env.DB.prepare("UPDATE admin_tokens SET revoked = 1 WHERE id = ?").bind(id).run();
  if (!res.meta.changes) throw new HttpError(404, "토큰을 찾을 수 없어요.", "not_found");
  return json({ ok: true });
}

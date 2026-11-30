// PIKU 서버 진입점: /api/* 요청을 기능별 라우트로 나눠 보냄 (나머지는 public/ 정적 파일)

import { HttpError, json, toInt } from "./lib/http.js";
import { getSession } from "./lib/session.js";
import { authenticate, requirePermission } from "./lib/auth.js";
import * as products from "./routes/products.js";
import * as images from "./routes/images.js";
import * as cart from "./routes/cart.js";
import * as orders from "./routes/orders.js";
import * as admin from "./routes/admin.js";

// [메서드, 경로, 처리 함수, 종류]  종류: public(누구나) / session(손님 세션) / admin:<권한>
const routes = [
  ["GET", "/api/products", products.listPublic, "public"],
  ["GET", "/api/products/:no", (r, e, p) => products.getPublic(r, e, num(p.no)), "public"],
  ["GET", "/api/images/:id", (r, e, p) => images.getImage(r, e, p.id), "public"],

  ["GET", "/api/cart", cart.getCart, "session"],
  ["POST", "/api/cart/items", cart.addItem, "session"],
  ["PATCH", "/api/cart/items", cart.setQty, "session"],
  ["DELETE", "/api/cart/items", cart.removeItem, "session"],

  ["POST", "/api/checkout", orders.checkout, "session"],
  ["GET", "/api/orders/:id", (r, e, s, p) => orders.getOrder(r, e, s, p.id), "session"],
  ["POST", "/api/payapp/feedback", orders.feedback, "public"],
  ["GET", "/api/mock-pay", orders.mockPayPage, "public"],
  ["POST", "/api/mock-pay", orders.mockPaySubmit, "public"],

  ["GET", "/api/admin/me", admin.me, "admin"],
  ["GET", "/api/admin/products", products.adminList, "admin:products"],
  ["POST", "/api/admin/products", products.adminCreate, "admin:products"],
  ["PUT", "/api/admin/products/:no", (r, e, a, p) => products.adminUpdate(r, e, num(p.no)), "admin:products"],
  ["DELETE", "/api/admin/products/:no", (r, e, a, p) => products.adminDelete(r, e, num(p.no)), "admin:products"],
  ["POST", "/api/admin/images", images.uploadImage, "admin:products"],
  ["GET", "/api/admin/orders", admin.listOrders, "admin:orders:read"],
  ["POST", "/api/admin/orders/:id/cancel", (r, e, a, p) => admin.cancelOrder(r, e, a, p.id), "admin:orders:cancel"],
  ["GET", "/api/admin/settings", admin.readSettings, "admin:settings"],
  ["PUT", "/api/admin/settings", admin.writeSettings, "admin:settings"],
  ["GET", "/api/admin/tokens", admin.listTokens, "admin:tokens"],
  ["POST", "/api/admin/tokens", admin.createToken, "admin:tokens"],
  ["DELETE", "/api/admin/tokens/:id", (r, e, a, p) => admin.revokeToken(r, e, a, p.id), "admin:tokens"],
];

function num(v) {
  const n = toInt(v, { min: 1 });
  if (n === null) throw new HttpError(404, "없는 상품이에요.", "not_found");
  return n;
}

function match(pattern, path) {
  const a = pattern.split("/"), b = path.split("/");
  if (a.length !== b.length) return null;
  const params = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(":")) params[a[i].slice(1)] = decodeURIComponent(b[i]);
    else if (a[i] !== b[i]) return null;
  }
  return params;
}

async function handleApi(request, env) {
  const path = new URL(request.url).pathname.replace(/\/+$/, "");
  let allowed = false;
  for (const [method, pattern, handler, kind] of routes) {
    const params = match(pattern, path);
    if (!params) continue;
    allowed = true;
    if (method !== request.method) continue;

    if (kind === "public") return handler(request, env, params);
    if (kind === "session") {
      const session = getSession(request);
      const res = await handler(request, env, session, params);
      if (session.setCookie) res.headers.append("set-cookie", session.setCookie);
      return res;
    }
    // 관리자: 토큰 확인 → 권한 확인
    const who = await authenticate(request, env);
    const permission = kind.split(":").slice(1).join(":");
    if (permission) requirePermission(who, permission);
    return handler(request, env, who, params);
  }
  if (allowed) throw new HttpError(405, "허용되지 않은 요청이에요.", "method_not_allowed");
  throw new HttpError(404, "없는 API예요.", "not_found");
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    try {
      return await handleApi(request, env);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status);
      console.error("서버 오류", e);
      return json({ error: "server_error", message: "일시적인 오류가 생겼어요. 다시 시도해 주세요." }, 500);
    }
  },
};

// 관리자 인증: Authorization: Bearer <토큰> 으로 권한(owner/staff)을 서버에서 확인
//  - owner: 환경 비밀값 ADMIN_TOKEN, 또는 owner로 발급된 토큰
//  - staff: owner가 관리자 페이지에서 발급한 토큰 (상품 관리·주문 조회만)

import { HttpError, safeEqual, sha256, now } from "./http.js";

export const ROLES = {
  owner: ["products", "orders:read", "orders:cancel", "settings", "tokens"],
  staff: ["products", "orders:read"],
};

export async function hashToken(token) {
  return sha256("piku-admin:" + token);
}

export async function authenticate(request, env) {
  const header = request.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) throw new HttpError(401, "로그인이 필요해요.", "unauthorized");

  if (env.ADMIN_TOKEN && (await safeEqual(token, env.ADMIN_TOKEN))) {
    return { id: "root", name: "최고관리자", role: "owner" };
  }

  const row = await env.DB.prepare(
    "SELECT id, name, role FROM admin_tokens WHERE token_hash = ? AND revoked = 0"
  ).bind(await hashToken(token)).first();
  if (!row) throw new HttpError(401, "토큰이 올바르지 않거나 취소됐어요.", "unauthorized");

  await env.DB.prepare("UPDATE admin_tokens SET last_used = ? WHERE id = ?").bind(now(), row.id).run();
  return row;
}

export function can(admin, permission) {
  return (ROLES[admin.role] || []).includes(permission);
}

export function requirePermission(admin, permission) {
  if (!can(admin, permission)) throw new HttpError(403, "이 기능을 쓸 권한이 없어요.", "forbidden");
}

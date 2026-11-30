// 상품 사진: 관리자 업로드 + 손님용 조회

import { HttpError, json, randomId, now } from "../lib/http.js";

const MAX_BYTES = 1.5 * 1024 * 1024; // 관리자 페이지가 1600px JPEG로 줄여서 올림
const TYPES = ["image/jpeg", "image/png", "image/webp"];

// GET /api/images/:id
export async function getImage(request, env, id) {
  if (!/^[0-9a-f]{32}$/.test(id)) throw new HttpError(404, "사진이 없어요.", "not_found");
  const row = await env.DB.prepare("SELECT mime, data FROM images WHERE id = ?").bind(id).first();
  if (!row) throw new HttpError(404, "사진이 없어요.", "not_found");
  return new Response(new Uint8Array(row.data), {
    headers: { "content-type": row.mime, "cache-control": "public, max-age=31536000, immutable" },
  });
}

// POST /api/admin/images (본문: 사진 파일 그대로)
export async function uploadImage(request, env) {
  const mime = (request.headers.get("content-type") || "").split(";")[0].trim();
  if (!TYPES.includes(mime)) throw new HttpError(400, "JPG, PNG, WEBP 사진만 올릴 수 있어요.");
  const data = await request.arrayBuffer();
  if (!data.byteLength) throw new HttpError(400, "사진이 비어 있어요.");
  if (data.byteLength > MAX_BYTES) throw new HttpError(413, "사진이 너무 커요. (1.5MB 이하)");
  const id = randomId(16);
  await env.DB.prepare("INSERT INTO images (id, mime, data, created_at) VALUES (?, ?, ?, ?)")
    .bind(id, mime, data, now()).run();
  return json({ id, url: `/api/images/${id}` }, 201);
}

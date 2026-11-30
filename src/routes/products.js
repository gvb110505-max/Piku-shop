// 상품: 손님용 조회 + 관리자용 등록·수정·삭제

import { HttpError, json, readJson, now, toInt } from "../lib/http.js";

const SEASONS = ["spring", "summer", "fall", "winter"];

export function toProduct(row) {
  const images = JSON.parse(row.images || "[]");
  return {
    no: row.no,
    type: row.type,
    price: row.price,
    season: row.season,
    sizes: row.sizes,
    fabric: row.fabric,
    desc: row.descr,
    images: images.map((id) => `/api/images/${id}`),
    imageIds: images,
    visible: Boolean(row.visible),
  };
}

export async function getSettings(env) {
  const { results } = await env.DB.prepare("SELECT key, value FROM settings").all();
  return Object.fromEntries(results.map((r) => [r.key, r.value]));
}

// GET /api/products — 노출 중인 상품 + 사이트 설정
export async function listPublic(request, env) {
  const [{ results }, settings] = await Promise.all([
    env.DB.prepare("SELECT * FROM products WHERE visible = 1 ORDER BY no").all(),
    getSettings(env),
  ]);
  return json({ settings: { insta: settings.insta || "" }, products: results.map(publicView) });
}

// GET /api/products/:no
export async function getPublic(request, env, no) {
  const row = await env.DB.prepare("SELECT * FROM products WHERE no = ? AND visible = 1").bind(no).first();
  if (!row) throw new HttpError(404, "상품을 찾을 수 없어요.", "not_found");
  return json({ product: publicView(row) });
}

function publicView(row) {
  const { imageIds, visible, ...p } = toProduct(row);
  return p;
}

// ---------------- 관리자 ----------------

function validate(body, { partial = false } = {}) {
  const out = {};
  if (!partial || "type" in body) {
    const type = String(body.type || "").trim();
    if (!type || type.length > 30) throw new HttpError(400, "종류를 입력해 주세요.");
    out.type = type;
  }
  if (!partial || "price" in body) {
    const price = toInt(body.price, { min: 1000, max: 10_000_000 });
    if (price === null) throw new HttpError(400, "가격은 1,000원 이상으로 입력해 주세요.");
    out.price = price;
  }
  if (!partial || "season" in body) {
    if (!SEASONS.includes(body.season)) throw new HttpError(400, "시즌을 골라 주세요.");
    out.season = body.season;
  }
  if ("sizes" in body || !partial) out.sizes = String(body.sizes || "FREE").trim().slice(0, 100) || "FREE";
  if ("fabric" in body || !partial) out.fabric = String(body.fabric || "").trim().slice(0, 200);
  if ("desc" in body || !partial) out.descr = String(body.desc || "").trim().slice(0, 3000);
  if ("imageIds" in body || !partial) {
    const ids = Array.isArray(body.imageIds) ? body.imageIds : [];
    if (ids.length > 10 || ids.some((id) => !/^[0-9a-f]{32}$/.test(id))) throw new HttpError(400, "사진 정보가 올바르지 않아요.");
    out.images = JSON.stringify(ids);
  }
  if ("visible" in body || !partial) out.visible = body.visible === false ? 0 : 1;
  return out;
}

// GET /api/admin/products
export async function adminList(request, env) {
  const { results } = await env.DB.prepare("SELECT * FROM products ORDER BY no").all();
  return json({ products: results.map(toProduct) });
}

// POST /api/admin/products
export async function adminCreate(request, env) {
  const data = validate(await readJson(request));
  const max = await env.DB.prepare("SELECT COALESCE(MAX(no), 0) AS m FROM products").first();
  const no = max.m + 1;
  await env.DB.prepare(
    `INSERT INTO products (no, type, price, season, sizes, fabric, descr, images, visible, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(no, data.type, data.price, data.season, data.sizes, data.fabric, data.descr, data.images, data.visible, now()).run();
  const row = await env.DB.prepare("SELECT * FROM products WHERE no = ?").bind(no).first();
  return json({ product: toProduct(row) }, 201);
}

// PUT /api/admin/products/:no
export async function adminUpdate(request, env, no) {
  const data = validate(await readJson(request), { partial: true });
  const cols = Object.keys(data);
  if (!cols.length) throw new HttpError(400, "바꿀 내용이 없어요.");
  const res = await env.DB.prepare(
    `UPDATE products SET ${cols.map((c) => `${c} = ?`).join(", ")}, updated_at = ? WHERE no = ?`
  ).bind(...cols.map((c) => data[c]), now(), no).run();
  if (!res.meta.changes) throw new HttpError(404, "상품을 찾을 수 없어요.", "not_found");
  const row = await env.DB.prepare("SELECT * FROM products WHERE no = ?").bind(no).first();
  return json({ product: toProduct(row) });
}

// DELETE /api/admin/products/:no
export async function adminDelete(request, env, no) {
  const res = await env.DB.batch([
    env.DB.prepare("DELETE FROM products WHERE no = ?").bind(no),
    env.DB.prepare("DELETE FROM cart_items WHERE product_no = ?").bind(no),
  ]);
  if (!res[0].meta.changes) throw new HttpError(404, "상품을 찾을 수 없어요.", "not_found");
  return json({ ok: true });
}

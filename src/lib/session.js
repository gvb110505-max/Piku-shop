// 손님 세션: 쿠키에 무작위 ID를 넣고, 장바구니·주문을 이 ID로 서버에 저장

import { randomId } from "./http.js";

const COOKIE = "piku_sid";
const MAX_AGE = 60 * 60 * 24 * 180; // 180일

function readCookie(request, name) {
  const raw = request.headers.get("cookie") || "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}

// 세션 ID를 돌려주고, 새로 만들었으면 응답에 붙일 Set-Cookie 값도 함께 돌려줌
export function getSession(request) {
  const existing = readCookie(request, COOKIE);
  if (existing && /^[0-9a-f]{32}$/.test(existing)) return { id: existing, setCookie: null };
  const id = randomId(16);
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return {
    id,
    setCookie: `${COOKIE}=${id}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; SameSite=Lax${secure}`,
  };
}

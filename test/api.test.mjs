// 로컬 서버 API 시나리오 테스트 — `npm run dev` 실행 후 새 DB에서 `npm test`
const B = process.env.BASE || "http://127.0.0.1:8787";
let pass = 0, failN = 0;
const ok = (c, m) => { if (c) { pass++; console.log("  ✓", m); } else { failN++; console.log("  ✗", m); } };

function client() {
  let cookie = "";
  return async (path, { method = "GET", body, headers = {}, form } = {}) => {
    const h = { ...headers }; if (cookie) h.cookie = cookie;
    let b;
    if (form) { h["content-type"] = "application/x-www-form-urlencoded"; b = new URLSearchParams(form).toString(); }
    else if (body instanceof Uint8Array) b = body;
    else if (body !== undefined) { h["content-type"] = "application/json"; b = JSON.stringify(body); }
    const r = await fetch(B + path, { method, headers: h, body: b, redirect: "manual" });
    const sc = r.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { s: r.status, j, h: r.headers };
  };
}
const OWNER = { authorization: "Bearer dev-owner-token" };
const adm = client();

console.log("관리자 권한");
ok((await adm("/api/admin/me")).s === 401, "토큰 없으면 401");
ok((await adm("/api/admin/me", { headers: { authorization: "Bearer nope" } })).s === 401, "틀린 토큰 401");
const me = await adm("/api/admin/me", { headers: OWNER });
ok(me.s === 200 && me.j.role === "owner" && me.j.payment === "mock", "owner 로그인");
const st = await adm("/api/admin/tokens", { method: "POST", headers: OWNER, body: { name: "직원A", role: "staff" } });
ok(st.s === 201 && st.j.token.startsWith("piku_"), "직원 토큰 발급");
const STAFF = { authorization: "Bearer " + st.j.token };
ok((await adm("/api/admin/products", { headers: STAFF })).s === 200, "직원: 상품 조회 가능");
ok((await adm("/api/admin/settings", { headers: STAFF })).s === 403, "직원: 설정 403");
ok((await adm("/api/admin/tokens", { headers: STAFF })).s === 403, "직원: 토큰 관리 403");
ok((await adm("/api/admin/orders/x/cancel", { method: "POST", headers: STAFF, body: {} })).s === 403, "직원: 결제 취소 403");

console.log("상품");
ok((await adm("/api/products")).j.products.length === 0, "숨김 상품은 손님에게 안 보임");
const img = await adm("/api/admin/images", { method: "POST", headers: { ...STAFF, "content-type": "image/jpeg" }, body: new Uint8Array([255, 216, 255, 224, 1, 2, 3]) });
ok(img.s === 201 && /^[0-9a-f]{32}$/.test(img.j.id), "사진 업로드");
const up = await adm("/api/admin/products/13", { method: "PUT", headers: STAFF, body: { visible: true, sizes: "S, M", imageIds: [img.j.id], desc: "울 코트" } });
ok(up.s === 200 && up.j.product.visible && up.j.product.images[0] === img.j.url, "상품 수정·노출");
const np = await adm("/api/admin/products", { method: "POST", headers: OWNER, body: { type: "Top", price: 30000, season: "fall", sizes: "FREE" } });
ok(np.s === 201 && np.j.product.no === 17, "새 상품 17번");
ok((await adm("/api/admin/products", { method: "POST", headers: OWNER, body: { type: "Top", price: 10, season: "fall" } })).s === 400, "가격 검증");
ok((await adm(img.j.url)).h.get("content-type") === "image/jpeg", "사진 조회");
ok((await adm("/api/products")).j.products.length === 2, "손님 목록 2개");

console.log("장바구니 (서버 저장)");
const a = client(), b = client();
ok((await a("/api/cart/items", { method: "POST", body: { no: 13, size: "L" } })).s === 400, "없는 사이즈 거절");
ok((await a("/api/cart/items", { method: "POST", body: { no: 1 } })).s === 404, "숨김 상품 담기 거절");
await a("/api/cart/items", { method: "POST", body: { no: 13, size: "M", qty: 2 } });
const ca = await a("/api/cart");
ok(ca.j.count === 2 && ca.j.total === 138000, "같은 쿠키로 다시 불러와도 유지 (새로고침)");
ok((await b("/api/cart")).j.count === 0, "다른 손님 장바구니는 따로");

console.log("결제 · 더블결제 방지");
ok((await a("/api/checkout", { method: "POST", body: { phone: "123" } })).s === 400, "전화번호 검증");
const tries = await Promise.all([1, 2, 3, 4].map(() => a("/api/checkout", { method: "POST", body: { phone: "010-1234-5678" } })));
const ids = new Set(tries.filter((t) => t.s < 300).map((t) => t.j.orderId));
ok(ids.size === 1, `결제 버튼 4번 동시 클릭 → 주문 1개 (${tries.map((t) => t.s).join(",")})`);
const again = await a("/api/checkout", { method: "POST", body: { phone: "01012345678" } });
ok(again.j.reused === true && ids.has(again.j.orderId), "다시 눌러도 같은 결제창 재사용");
const orderId = again.j.orderId;
ok((await b(`/api/orders/${orderId}`)).s === 404, "남의 주문은 못 봄");

const fb = (over) => adm("/api/payapp/feedback", { method: "POST", form: { userid: "mockseller", linkkey: "mock-linkkey", linkval: "mock-linkval", var1: orderId, mul_no: "mock-" + orderId, price: "138000", pay_state: "4", ...over } });
const bad = await fb({ linkval: "hack" });
ok(bad.s === 403 && bad.j === "FAIL", "연동값 틀린 통보 거절");
ok((await a(`/api/orders/${orderId}`)).j.order.status === "pending", "거절 후 여전히 결제 대기");
const r1 = await fb({});
ok(r1.s === 200 && r1.j === "SUCCESS", "결제 완료 통보 SUCCESS");
const r2 = await fb({});
ok(r2.j === "SUCCESS", "같은 통보 중복 → SUCCESS (재처리 없음)");
const paid = (await a(`/api/orders/${orderId}`)).j.order;
ok(paid.status === "paid" && paid.payurl === null, "결제 완료 → 잠김 (결제창 주소 없음)");
ok((await a("/api/cart")).j.count === 0, "결제된 상품은 장바구니에서 빠짐");
ok((await a("/api/checkout", { method: "POST", body: { phone: "01012345678" } })).s === 400, "빈 장바구니로 결제 불가");

console.log("장바구니 변경 → 이전 결제창 무효");
await a("/api/cart/items", { method: "POST", body: { no: 17 } });
const o1 = (await a("/api/checkout", { method: "POST", body: { phone: "01012345678" } })).j.orderId;
await a("/api/cart/items", { method: "POST", body: { no: 13, size: "S" } });
const o2 = (await a("/api/checkout", { method: "POST", body: { phone: "01012345678" } })).j.orderId;
ok(o1 !== o2 && (await a(`/api/orders/${o1}`)).j.order.status === "superseded", "이전 주문 대체됨");
const mm = await adm("/api/payapp/feedback", { method: "POST", form: { userid: "mockseller", linkkey: "mock-linkkey", linkval: "mock-linkval", var1: o2, mul_no: "mock-" + o2, price: "1000", pay_state: "4" } });
ok(mm.j === "SUCCESS" && (await a(`/api/orders/${o2}`)).j.order.status === "review", "금액이 다르면 결제완료 대신 '확인 필요'");

console.log("관리자 주문 · 취소");
const list = await adm("/api/admin/orders", { headers: STAFF });
ok(list.s === 200 && list.j.orders.length >= 3 && list.j.orders[0].phone, "직원: 주문 조회");
const cx = await adm(`/api/admin/orders/${orderId}/cancel`, { method: "POST", headers: OWNER, body: { memo: "테스트" } });
ok(cx.s === 200 && cx.j.order.status === "refunded", "owner: 결제 취소 → 환불");
ok((await adm(`/api/admin/orders/${orderId}/cancel`, { method: "POST", headers: OWNER, body: {} })).s === 409, "이미 취소된 주문 재취소 불가");
const rv = await adm(`/api/admin/tokens/${st.j.id}`, { method: "DELETE", headers: OWNER });
ok(rv.s === 200 && (await adm("/api/admin/me", { headers: STAFF })).s === 401, "토큰 취소 → 즉시 로그인 불가");

console.log("오류 처리");
ok((await adm("/api/nope")).s === 404, "없는 API 404 JSON");
ok((await adm("/api/products", { method: "DELETE" })).s === 405, "잘못된 메서드 405");
const nf = await adm("/no-such-page");
ok(nf.s === 404 && String(nf.j).includes("페이지를 찾을 수 없어요"), "없는 페이지 → 404 페이지");

console.log(`\n${pass} 통과, ${failN} 실패`);
process.exit(failN ? 1 : 0);

// 관리자 페이지: 토큰으로 로그인하고, 서버가 확인한 권한(owner/staff)에 맞는 기능만 보여줌
// (화면에서 숨겨도 실제 권한 검사는 서버가 매 요청마다 다시 함)

import { api, ApiError } from "../core/api.js";
import { toast } from "../core/layout.js";
import { KO, won, noStr, esc, dateTime, seasonNow } from "../core/format.js";

const $ = (id) => document.getElementById(id);
const TOKEN_KEY = "piku_admin_token";
const store = {
  get() { try { return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || ""; } catch { return ""; } },
  set(v) { try { localStorage.setItem(TOKEN_KEY, v); } catch {} },
  clear() { try { localStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(TOKEN_KEY); } catch {} },
};

let token = "";
let me = null;
let products = [];

// 관리자 API 호출 (입력 오류·권한 오류는 메시지로, 서버 장애는 오류 페이지로)
async function adminApi(path, opts = {}) {
  try {
    return await api(path, { ...opts, headers: { ...(opts.headers || {}), authorization: "Bearer " + token } });
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) { logout(e.message); }
    throw e;
  }
}
function fail(e) {
  if (e instanceof ApiError && e.status < 500) toast(e.message, { error: true });
}

// ---------------- 로그인 ----------------

async function login(t) {
  token = t;
  me = await adminApi("/api/admin/me", { errorPage: false });
  store.set(t);
  $("loginView").classList.add("hidden");
  $("tabs").classList.remove("hidden");
  $("who").classList.remove("hidden");
  $("who").innerHTML = `${esc(me.name)} <span class="badge on">${me.role === "owner" ? "관리자" : "직원"}</span>
    <a class="btn-line sm" href="/" target="_blank">사이트</a><button class="btn-line sm" id="logoutBtn">로그아웃</button>`;
  $("logoutBtn").addEventListener("click", () => logout());
  document.querySelectorAll("[data-perm]").forEach((b) => b.classList.toggle("hidden", !me.permissions.includes(b.dataset.perm)));
  const banner = {
    mock: "테스트 결제 모드예요. 실제 결제가 되지 않아요.",
    not_configured: "페이앱 연동 정보가 아직 등록되지 않아 손님이 결제할 수 없어요. (서버 비밀값 PAYAPP_USERID / PAYAPP_LINKKEY / PAYAPP_LINKVAL)",
  }[me.payment];
  $("banner").textContent = banner || "";
  $("banner").classList.toggle("hidden", !banner);
  showTab("products");
}

function logout(msg) {
  store.clear();
  token = ""; me = null;
  document.querySelectorAll("main > section").forEach((s) => s.classList.add("hidden"));
  $("tabs").classList.add("hidden");
  $("who").classList.add("hidden");
  $("banner").classList.add("hidden");
  $("loginView").classList.remove("hidden");
  $("loginMsg").textContent = msg || "";
  $("loginMsg").className = "msg" + (msg ? " err" : "");
}

$("loginBtn").addEventListener("click", async () => {
  const t = $("tokenInput").value.trim();
  if (!t) return;
  $("loginMsg").className = "msg";
  $("loginMsg").textContent = "확인 중…";
  try { await login(t); $("tokenInput").value = ""; }
  catch (e) {
    $("loginMsg").className = "msg err";
    $("loginMsg").textContent = e.message;
  }
});
$("tokenInput").addEventListener("keydown", (e) => { if (e.key === "Enter") $("loginBtn").click(); });

// ---------------- 탭 ----------------

const loaders = { products: loadProducts, orders: loadOrders, settings: loadSettings, tokens: loadTokens };
function showTab(name) {
  document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === name));
  document.querySelectorAll("main > section[id^=tab-]").forEach((s) => s.classList.toggle("hidden", s.id !== "tab-" + name));
  loaders[name]().catch(fail);
}
document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));

// ---------------- 상품 ----------------

async function loadProducts() {
  ({ products } = await adminApi("/api/admin/products"));
  $("pCnt").textContent = products.length + "개";
  $("productList").innerHTML = products.length ? products.map((p) => `
    <div class="item">
      <div class="thumb" style="${p.images[0] ? `background-image:url('${esc(p.images[0])}')` : ""}"></div>
      <div class="meta">
        <div class="t">${noStr(p.no)} · ${esc(p.type)} ${p.visible ? `<span class="badge on">노출</span>` : `<span class="badge">숨김</span>`}</div>
        <div class="s">${won(p.price)} · ${KO[p.season]} · ${esc(p.sizes)}</div>
      </div>
      <button class="btn-line sm" data-edit="${p.no}">수정</button>
    </div>`).join("") : `<p class="empty">상품이 없어요.</p>`;
}
$("productList").addEventListener("click", (e) => {
  const b = e.target.closest("[data-edit]");
  if (b) openEdit(products.find((p) => p.no === Number(b.dataset.edit)));
});
$("newProduct").addEventListener("click", () => openEdit(null));

let editing = null; // { no|null, imageIds: [] }
function openEdit(p) {
  editing = { no: p ? p.no : null, imageIds: p ? [...p.imageIds] : [] };
  $("editTitle").textContent = p ? noStr(p.no) : "새 상품";
  $("fType").value = p ? p.type : "Top";
  $("fPrice").value = p ? p.price : "";
  $("fSeason").value = p ? p.season : seasonNow();
  $("fSizes").value = p ? p.sizes : "FREE";
  $("fFabric").value = p ? p.fabric : "";
  $("fDesc").value = p ? p.desc : "";
  $("fVisible").checked = p ? p.visible : true;
  $("delProduct").classList.toggle("hidden", !p);
  $("upMsg").textContent = "";
  renderPhotos();
  $("editDim").classList.add("open");
}
function closeEdit() { $("editDim").classList.remove("open"); editing = null; }
$("closeEdit").addEventListener("click", closeEdit);

function renderPhotos() {
  $("photos").innerHTML = editing.imageIds.map((id, i) => `
    <div class="p ${i ? "" : "main"}" style="background-image:url('/api/images/${id}')">
      ${i ? `<button class="mk" data-main="${i}">대표로</button>` : `<span class="tag">대표</span>`}
      <button class="x" data-rm="${i}" aria-label="사진 빼기">✕</button>
    </div>`).join("") + `
    <label class="add-ph">＋<br>사진 추가<input type="file" accept="image/*" multiple id="fileInput"></label>`;
  $("fileInput").addEventListener("change", (e) => upload(e.target));
}
$("photos").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const ids = editing.imageIds;
  if (b.dataset.main) ids.unshift(ids.splice(Number(b.dataset.main), 1)[0]);
  if (b.dataset.rm) ids.splice(Number(b.dataset.rm), 1);
  renderPhotos();
});

// 사진을 최대 1600px JPEG로 줄여서 서버에 올림
function resize(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const r = Math.min(1, 1600 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error("사진을 읽지 못했어요"))), "image/jpeg", 0.85);
    };
    img.onerror = () => reject(new Error("사진을 읽지 못했어요"));
    img.src = URL.createObjectURL(file);
  });
}
async function upload(input) {
  const files = [...input.files];
  for (let i = 0; i < files.length; i++) {
    if (editing.imageIds.length >= 10) { $("upMsg").textContent = "사진은 10장까지 넣을 수 있어요."; break; }
    $("upMsg").className = "msg";
    $("upMsg").textContent = `사진 올리는 중… (${i + 1}/${files.length})`;
    try {
      const blob = await resize(files[i]);
      const { id } = await adminApi("/api/admin/images", { method: "POST", body: blob, raw: true, headers: { "content-type": "image/jpeg" } });
      editing.imageIds.push(id);
      renderPhotos();
    } catch (e) {
      $("upMsg").className = "msg err";
      $("upMsg").textContent = "사진 업로드 실패: " + e.message;
      return;
    }
  }
  $("upMsg").textContent = "사진을 올렸어요. 저장을 눌러야 상품에 반영돼요.";
}

$("saveProduct").addEventListener("click", async () => {
  const body = {
    type: $("fType").value.trim(), price: Number($("fPrice").value), season: $("fSeason").value,
    sizes: $("fSizes").value, fabric: $("fFabric").value, desc: $("fDesc").value,
    visible: $("fVisible").checked, imageIds: editing.imageIds,
  };
  $("saveProduct").disabled = true;
  try {
    if (editing.no) await adminApi(`/api/admin/products/${editing.no}`, { method: "PUT", body });
    else await adminApi("/api/admin/products", { method: "POST", body });
    closeEdit(); toast("저장했어요."); await loadProducts();
  } catch (e) { fail(e); }
  finally { $("saveProduct").disabled = false; }
});
$("delProduct").addEventListener("click", async () => {
  if (!editing.no || !confirm(noStr(editing.no) + " 상품을 삭제할까요?")) return;
  try { await adminApi(`/api/admin/products/${editing.no}`, { method: "DELETE" }); closeEdit(); toast("삭제했어요."); await loadProducts(); }
  catch (e) { fail(e); }
});

// ---------------- 주문 ----------------

const ST = {
  pending: "결제 대기", paid: "결제 완료", cancelled: "취소", refunded: "환불",
  superseded: "대체됨", failed: "실패", review: "확인 필요",
};
async function loadOrders() {
  const status = $("orderFilter").value;
  const { orders } = await adminApi("/api/admin/orders" + (status ? "?status=" + status : ""));
  const canCancel = me.permissions.includes("orders:cancel");
  $("orderList").innerHTML = orders.length ? orders.map((o) => `
    <div class="item">
      <div class="meta">
        <div class="t">${esc(o.id)} <span class="badge ${o.status === "paid" ? "on" : o.status === "review" ? "warn" : ""}">${ST[o.status] || esc(o.status)}</span></div>
        <div class="s">${won(o.amount)} · ${esc(o.phone)} · ${dateTime(o.createdAt)}${o.paidAt ? " (결제 " + dateTime(o.paidAt) + ")" : ""}</div>
        <div class="s">${o.items.map((i) => `${noStr(i.no)} ${esc(i.size)} × ${i.qty}`).join(", ")}</div>
        ${o.note ? `<div class="s">메모: ${esc(o.note)}</div>` : ""}
      </div>
      ${canCancel && ["paid", "pending", "review"].includes(o.status) ? `<button class="btn-line sm red" data-cancel="${esc(o.id)}">결제 취소</button>` : ""}
    </div>`).join("") : `<p class="empty">주문이 없어요.</p>`;
}
$("orderFilter").addEventListener("change", () => loadOrders().catch(fail));
$("orderList").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-cancel]");
  if (!b) return;
  const memo = prompt(b.dataset.cancel + " 결제를 취소할까요? 취소 사유를 적어 주세요.");
  if (memo === null) return;
  b.disabled = true;
  try { await adminApi(`/api/admin/orders/${encodeURIComponent(b.dataset.cancel)}/cancel`, { method: "POST", body: { memo } }); toast("취소했어요."); await loadOrders(); }
  catch (err) { b.disabled = false; fail(err); }
});

// ---------------- 설정 ----------------

async function loadSettings() {
  const { settings } = await adminApi("/api/admin/settings");
  $("instaInput").value = settings.insta || "";
}
$("saveSettings").addEventListener("click", async () => {
  try { await adminApi("/api/admin/settings", { method: "PUT", body: { insta: $("instaInput").value } }); toast("저장했어요."); }
  catch (e) { fail(e); }
});

// ---------------- 관리자 토큰 ----------------

async function loadTokens() {
  const { tokens } = await adminApi("/api/admin/tokens");
  $("tokenList").innerHTML = tokens.length ? tokens.map((t) => `
    <div class="item">
      <div class="meta">
        <div class="t">${esc(t.name)} <span class="badge ${t.role === "owner" ? "on" : ""}">${t.role === "owner" ? "관리자" : "직원"}</span>${t.revoked ? `<span class="badge warn">취소됨</span>` : ""}</div>
        <div class="s">만든 날 ${dateTime(t.created_at)} · 마지막 사용 ${t.last_used ? dateTime(t.last_used) : "없음"}</div>
      </div>
      ${t.revoked ? "" : `<button class="btn-line sm red" data-revoke="${esc(t.id)}">취소</button>`}
    </div>`).join("") : `<p class="empty">만든 토큰이 없어요.</p>`;
}
$("createToken").addEventListener("click", async () => {
  try {
    const t = await adminApi("/api/admin/tokens", { method: "POST", body: { name: $("tkName").value, role: $("tkRole").value } });
    $("newToken").innerHTML = `<b>${esc(t.name)}</b> 토큰이 만들어졌어요. 지금 복사해 두세요 — 다시 볼 수 없어요.<br><code>${esc(t.token)}</code>`;
    $("newToken").classList.remove("hidden");
    $("tkName").value = "";
    await loadTokens();
  } catch (e) { fail(e); }
});
$("tokenList").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-revoke]");
  if (!b || !confirm("이 토큰을 취소할까요? 바로 로그인할 수 없게 돼요.")) return;
  try { await adminApi(`/api/admin/tokens/${b.dataset.revoke}`, { method: "DELETE" }); await loadTokens(); }
  catch (err) { fail(err); }
});

// ---------------- 시작 ----------------

const saved = store.get();
if (saved) login(saved).catch((e) => logout(e.status === 401 ? "다시 로그인해 주세요." : e.message));
else logout();

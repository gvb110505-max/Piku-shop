// 메인 페이지: 이번 시즌 상품, 오늘의 추천, 검색

import { api } from "../core/api.js";
import { refreshCartCount, setInstagram } from "../core/layout.js";
import { KO, EN, won, noStr, detailUrl, esc, seasonNow, photo } from "../core/format.js";

const $ = (id) => document.getElementById(id);

function card(p) {
  return `
    <a class="card" href="${detailUrl(p.no)}">
      <span class="tag">${KO[p.season]}</span>
      <div class="ph">${photo(p.images[0], noStr(p.no))}</div>
      <div class="meta" style="display:block">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <div><div class="no">${noStr(p.no)}</div><div class="tp">${esc(p.type)}</div></div>
          <div class="pr">${won(p.price)}</div>
        </div>
      </div>
    </a>`;
}

function renderShop(seasonal, season) {
  $("shopTitle").textContent = EN[season];
  $("shopCnt").textContent = seasonal.length + " ITEMS";
  $("productGrid").innerHTML = seasonal.length
    ? seasonal.map(card).join("")
    : `<div class="empty">이번 계절 상품이 아직 없어요.</div>`;
}

// 날짜를 기준으로 매일 바뀌는 추천 상품
function renderToday(seasonal) {
  const d = new Date();
  $("todayDate").textContent = d.getMonth() + 1 + "." + d.getDate();
  if (!seasonal.length) {
    $("todayCard").innerHTML = `<div class="empty">추천할 상품이 없어요.</div>`;
    return;
  }
  const seed = d.getFullYear() * 1000 + (d.getMonth() + 1) * 50 + d.getDate();
  const pick = seasonal[seed % seasonal.length];
  $("todayCard").innerHTML = `
    <div class="ph">${photo(pick.images[0], noStr(pick.no))}</div>
    <div class="info">
      <h3>${noStr(pick.no)}</h3>
      <div class="tp">${esc(pick.type)}</div>
      <div class="pr">${won(pick.price)}</div>
      <a class="btn" href="${detailUrl(pick.no)}">자세히 보기</a>
    </div>`;
}

// 검색: 전체 상품에서 번호·종류·계절로 찾기
function setupSearch(products) {
  const input = $("searchInput"), box = $("searchResults");
  input.addEventListener("input", () => {
    const q = input.value.trim().toLowerCase();
    if (!q) { box.classList.remove("open"); box.innerHTML = ""; return; }
    const hits = products.filter((p) =>
      String(p.no).includes(q) || noStr(p.no).toLowerCase().includes(q) ||
      p.type.toLowerCase().includes(q) || KO[p.season].includes(q) || p.season.includes(q));
    box.innerHTML = hits.length
      ? hits.map((p) => `
        <a class="sr-item" href="${detailUrl(p.no)}">
          <div><div class="no">${noStr(p.no)}</div><div class="tp">${esc(p.type)}</div></div>
          <div class="r"><span class="tag">${KO[p.season]}</span><span class="pr">${won(p.price)}</span></div>
        </a>`).join("")
      : `<div class="sr-empty">검색 결과 없음</div>`;
    box.classList.add("open");
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".searchbox")) box.classList.remove("open");
  });
}

function setupNewsletter() {
  $("subscribeBtn").addEventListener("click", () => {
    const e = $("email");
    if (e.value && e.value.includes("@")) { e.value = ""; e.placeholder = "등록됐어요"; }
    else e.placeholder = "이메일 주소를 확인해 주세요";
  });
}

async function main() {
  setupNewsletter();
  refreshCartCount();
  const { products, settings } = await api("/api/products");
  setInstagram(settings.insta);
  const season = seasonNow();
  const seasonal = products.filter((p) => p.season === season);
  renderShop(seasonal, season);
  renderToday(seasonal);
  setupSearch(products);
}

main();

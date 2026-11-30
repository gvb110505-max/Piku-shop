// 상품 상세 페이지: 사진, 정보, 사이즈·수량 선택, 장바구니 담기 / 바로 구매

import { api, ApiError } from "../core/api.js";
import { refreshCartCount, setCartCount, toast } from "../core/layout.js";
import { KO, EN, won, noStr, detailUrl, esc, photo, sizeOptions } from "../core/format.js";

const main = document.getElementById("main");
const no = Number(new URLSearchParams(location.search).get("no"));

function notFound() {
  main.innerHTML = `
    <div class="notfound">
      상품을 찾을 수 없어요.<br>
      <a class="btn-dark" href="/#shop">SHOP으로 돌아가기</a>
    </div>`;
}

function render(p, all) {
  document.title = noStr(p.no) + " — PIKU";
  const photos = p.images;
  const sizes = sizeOptions(p.sizes);
  const idx = all.findIndex((x) => x.no === p.no);
  const prev = all[idx - 1], next = all[idx + 1];
  const related = all.filter((r) => r.season === p.season && r.no !== p.no).slice(0, 4);

  main.innerHTML = `
    <div class="detail">
      <div class="gallery">
        <div class="ph main" id="mainPh">${photo(photos[0], noStr(p.no))}</div>
        ${photos.length > 1 ? `<div class="thumbs">${photos.map((src, i) =>
          `<button class="${i ? "" : "on"}" data-photo="${i}"><img src="${esc(src)}" alt=""></button>`).join("")}</div>` : ""}
      </div>
      <div class="info">
        <h1>${noStr(p.no)}</h1>
        <div class="tp">${esc(p.type)}</div>
        <div class="pr">${won(p.price)}</div>
        <dl class="spec">
          <div><dt>Size</dt><dd>${esc(p.sizes || "FREE")}</dd></div>
          ${p.fabric ? `<div><dt>Fabric</dt><dd>${esc(p.fabric)}</dd></div>` : ""}
          <div><dt>Season</dt><dd>${KO[p.season]}</dd></div>
        </dl>
        ${p.desc ? `<p class="desc">${esc(p.desc)}</p>` : ""}
        <div class="opts">
          <div>
            <label>Size</label>
            <div class="sizes">${sizes.map((s, i) => `<button class="${i ? "" : "on"}" data-size="${esc(s)}">${esc(s)}</button>`).join("")}</div>
          </div>
          <div>
            <label>Qty</label>
            <div class="qty"><button data-q="-1" aria-label="수량 빼기">−</button><span id="qty">1</span><button data-q="1" aria-label="수량 더하기">＋</button></div>
          </div>
        </div>
        <div class="buy">
          <button class="btn-line" id="addBtn">장바구니 담기</button>
          <button class="btn-dark" id="buyBtn">바로 구매</button>
        </div>
      </div>
    </div>

    <div class="pager">
      ${prev ? `<a href="${detailUrl(prev.no)}">← ${noStr(prev.no)}</a>` : "<span></span>"}
      ${next ? `<a href="${detailUrl(next.no)}">${noStr(next.no)} →</a>` : "<span></span>"}
    </div>

    ${related.length ? `
    <section class="rel">
      <h2>More ${EN[p.season]}</h2>
      <div class="grid">${related.map((r) => `
        <a class="card" href="${detailUrl(r.no)}">
          <div class="ph">${photo(r.images[0], noStr(r.no))}</div>
          <div class="meta">
            <div><div class="no">${noStr(r.no)}</div><div class="tp">${esc(r.type)}</div></div>
            <div class="pr">${won(r.price)}</div>
          </div>
        </a>`).join("")}
      </div>
    </section>` : ""}`;

  let size = sizes[0];
  let qty = 1;

  main.querySelectorAll("[data-photo]").forEach((b) => b.addEventListener("click", () => {
    const i = Number(b.dataset.photo);
    document.getElementById("mainPh").innerHTML = photo(photos[i], noStr(p.no));
    main.querySelectorAll("[data-photo]").forEach((x) => x.classList.toggle("on", x === b));
  }));
  main.querySelectorAll("[data-size]").forEach((b) => b.addEventListener("click", () => {
    size = b.dataset.size;
    main.querySelectorAll("[data-size]").forEach((x) => x.classList.toggle("on", x === b));
  }));
  main.querySelectorAll("[data-q]").forEach((b) => b.addEventListener("click", () => {
    qty = Math.min(20, Math.max(1, qty + Number(b.dataset.q)));
    document.getElementById("qty").textContent = qty;
  }));

  const addBtn = document.getElementById("addBtn"), buyBtn = document.getElementById("buyBtn");
  async function add(goCart) {
    addBtn.disabled = buyBtn.disabled = true;
    try {
      const cart = await api("/api/cart/items", { method: "POST", body: { no: p.no, size, qty } });
      setCartCount(cart.count);
      if (goCart) location.href = "/cart.html";
      else toast("장바구니에 담았어요.");
    } catch (e) {
      if (e instanceof ApiError && e.status < 500) toast(e.message, { error: true });
    } finally {
      addBtn.disabled = buyBtn.disabled = false;
    }
  }
  addBtn.addEventListener("click", () => add(false));
  buyBtn.addEventListener("click", () => add(true));
}

async function main_() {
  refreshCartCount();
  if (!no) return notFound();
  const { products } = await api("/api/products");
  const p = products.find((x) => x.no === no);
  if (!p) return notFound();
  render(p, products);
}

main_();

// 화면 표시용 도우미 (가격, 상품번호, 시즌 이름 등)

export const KO = { winter: "겨울", spring: "봄", summer: "여름", fall: "가을" };
export const EN = { winter: "WINTER", spring: "SPRING", summer: "SUMMER", fall: "FALL" };

export const won = (n) => "₩" + Number(n || 0).toLocaleString("ko-KR");
export const noStr = (n) => "NO." + String(n).padStart(2, "0");
export const detailUrl = (no) => "/product.html?no=" + no;

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// 12~3 겨울 / 4~6 봄 / 7~9 여름 / 10~11 가을
export function seasonNow(date = new Date()) {
  const m = date.getMonth() + 1;
  if (m >= 12 || m <= 3) return "winter";
  if (m <= 6) return "spring";
  if (m <= 9) return "summer";
  return "fall";
}

export function sizeOptions(sizes) {
  return String(sizes || "FREE").split(",").map((s) => s.trim()).filter(Boolean);
}

// 사진 칸: 사진이 있으면 이미지, 없으면 "사진 넣기" 자리표시
export function photo(src, alt = "") {
  return `${src ? `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy">` : ""}
    <span class="icon">＋</span><span class="hint">사진 넣기</span>`;
}

export function dateTime(ms) {
  if (!ms) return "";
  const d = new Date(ms);
  return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/* PIKU 상품 데이터 — index.html, product.html 공용 */

/* 상품 목록과 인스타 아이디는 data.js에 있음 (admin.html에서 관리)
   no: 상품 번호 / type: 종류 / price: 가격 / season: "winter" "spring" "summer" "fall"
   img: 대표 사진 경로 / imgs: 추가 사진들 / sizes, fabric, desc: 상세 정보 */
const INSTA_ID = (window.SHOP && SHOP.insta) || "";
const products = (window.SHOP && SHOP.products) || [];

/* ---------- 공용 도우미 ---------- */
const KO = {winter:"겨울", spring:"봄", summer:"여름", fall:"가을"};
const EN = {winter:"WINTER", spring:"SPRING", summer:"SUMMER", fall:"FALL"};
const won = n => "₩" + n.toLocaleString("ko-KR");
const noStr = n => "NO." + String(n).padStart(2,"0");
const INSTA_URL = INSTA_ID ? "https://instagram.com/" + INSTA_ID : "";
const INSTA_LABEL = INSTA_ID ? "@" + INSTA_ID : "계정 준비 중";
const detailUrl = no => "product.html?no=" + no;

/* 구매하기 버튼: 인스타 아이디가 있으면 프로필로 이동 */
function goBuy(){
  if (INSTA_URL) { window.open(INSTA_URL, "_blank", "noopener"); }
  else { alert("인스타그램 계정 준비 중이에요."); }
  return false;
}

// 오류 페이지: "다시 시도"를 누르면 원래 보던 페이지를 다시 불러옴
(function () {
  var q = new URLSearchParams(location.search);
  var from = q.get("from") || "/";
  // 같은 사이트 안의 주소로만 돌아가기
  if (!/^\/(?!\/)/.test(from) || /^\/error(\.html)?(\?|$)/.test(from)) from = "/";
  document.getElementById("retry").href = from;
  var msg = q.get("msg");
  if (msg) document.getElementById("msg").textContent = msg.slice(0, 200);
})();

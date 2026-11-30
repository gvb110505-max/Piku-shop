// 서버 API 호출: 네트워크 오류·서버 오류는 자동으로 다시 시도하고,
// 그래도 안 되면 "다시 시도" 오류 페이지로 이동. (입력 오류 같은 4xx는 메시지를 돌려줌)

export class ApiError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const RETRY_DELAYS = [400, 1200]; // 최대 2번 더 시도
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const retryable = (status) => status >= 500 || status === 409 || status === 429 || status === 0;

export async function api(path, { method = "GET", body, headers = {}, raw = false, errorPage = true } = {}) {
  let last;
  for (let attempt = 0; attempt <= RETRY_DELAYS.length; attempt++) {
    if (attempt) await sleep(RETRY_DELAYS[attempt - 1]);
    let res;
    try {
      res = await fetch(path, {
        method,
        credentials: "same-origin",
        headers: {
          ...(body !== undefined && !raw ? { "content-type": "application/json" } : {}),
          ...headers,
        },
        body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
      });
    } catch {
      last = new ApiError(0, "인터넷 연결을 확인해 주세요.", "network");
      continue;
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok) return data;
    last = new ApiError(res.status, data.message || "요청을 처리하지 못했어요.", data.error);
    if (!retryable(res.status)) throw last;
  }
  if (errorPage) {
    goErrorPage(last);
    return new Promise(() => {}); // 오류 페이지로 넘어가는 중 — 이어지는 코드는 멈춤
  }
  throw last;
}

export function goErrorPage(err) {
  const q = new URLSearchParams({
    from: location.pathname + location.search,
    msg: err?.message || "",
  });
  location.href = "/error.html?" + q.toString();
}

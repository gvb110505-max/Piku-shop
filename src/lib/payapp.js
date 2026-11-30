// 페이앱(PayApp) 연동
//  결제요청: POST https://api.payapp.kr/oapi/apiLoad.html (cmd=payrequest)
//  결과 통보: 결제 상태가 바뀌면 페이앱이 feedbackurl 로 POST (같은 통보가 여러 번 올 수 있음)
//  pay_state: 1 요청 / 4 결제완료 / 8,16,32 요청취소 / 9,64 승인취소

const API_URL = "https://api.payapp.kr/oapi/apiLoad.html";

export const PAY_STATE = {
  REQUESTED: "1",
  PAID: "4",
  REQUEST_CANCELLED: ["8", "16", "32"],
  PAYMENT_CANCELLED: ["9", "64"],
};

export function isMock(env) {
  return env.PAYMENT_MODE === "mock";
}

export function isConfigured(env) {
  return Boolean(env.PAYAPP_USERID && env.PAYAPP_LINKKEY && env.PAYAPP_LINKVAL);
}

async function call(env, params) {
  const res = await fetch(API_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded; charset=utf-8" },
    body: new URLSearchParams({ userid: env.PAYAPP_USERID, ...params }),
  });
  if (!res.ok) throw new Error(`페이앱 응답 오류 (HTTP ${res.status})`);
  const out = Object.fromEntries(new URLSearchParams(await res.text()));
  if (out.state !== "1") throw new Error(out.errorMessage || "페이앱 요청이 거절됐어요.");
  return out;
}

// 결제요청 → { mul_no, payurl }
export async function requestPayment(env, { orderId, goodname, price, phone, feedbackurl, returnurl }) {
  if (isMock(env)) {
    return { mul_no: "mock-" + orderId, payurl: `/api/mock-pay?order=${encodeURIComponent(orderId)}` };
  }
  const out = await call(env, {
    cmd: "payrequest",
    goodname,
    price: String(price),
    recvphone: phone,
    feedbackurl,
    returnurl,
    var1: orderId,
    smsuse: "n",
    checkretry: "y",
  });
  return { mul_no: out.mul_no, payurl: out.payurl };
}

// 결제취소 (ready=true면 결제 전 요청만 취소)
export async function cancelPayment(env, { mul_no, memo = "", ready = false }) {
  if (isMock(env)) return;
  const params = { cmd: "paycancel", linkkey: env.PAYAPP_LINKKEY, mul_no, cancelmemo: memo || "관리자 취소" };
  if (ready) params.cancelmode = "ready";
  await call(env, params);
}

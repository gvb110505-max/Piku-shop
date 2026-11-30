# PIKU 쇼핑몰

Cloudflare Workers(서버) + D1(데이터베이스) + 페이앱(PayApp, 결제)으로 돌아가는 쇼핑몰이에요.

## 폴더 구조 (기능별)

```
public/                  손님·관리자가 보는 화면
  index.html             메인
  product.html           상품 상세 (?no=번호)
  cart.html              장바구니 + 결제 시작
  order.html             주문 결과 (?id=주문번호)
  admin.html             관리자
  error.html / 404.html  오류 → "다시 시도" 페이지 / 없는 페이지
  css/                   base(공통) · home · product · cart · admin · error
  js/core/               api(서버 호출·자동 재시도·오류 페이지) · format · layout
  js/pages/              페이지별 동작
src/                     서버
  index.js               주소별로 기능 연결 + 권한 검사
  lib/                   http · session(장바구니 쿠키) · auth(관리자 토큰·권한) · payapp(결제 연동)
  routes/                products · images · cart · orders(결제·더블결제 방지) · admin
migrations/              데이터베이스 표 만들기
test/api.test.mjs        API 시나리오 테스트
```

## 동작 방식

- **장바구니**: 브라우저 쿠키의 세션 ID로 서버 DB에 저장돼요. 새로고침하거나 창을 닫아도 유지돼요.
- **더블결제 방지**
  - 결제 버튼은 누르는 즉시 잠겨요.
  - 서버는 같은 장바구니로 결제 대기 주문을 하나만 만들어요(DB 유니크 잠금). 여러 번 눌러도 같은 결제창을 돌려줘요.
  - 장바구니가 바뀌면 이전 결제요청은 취소해요.
  - 결제 완료 처리는 결제 대기 주문에 한 번만 적용돼요. 페이앱 통보가 여러 번 와도 한 번만 처리되고, 완료된 주문은 잠겨서 다시 결제되지 않아요.
  - 결제 금액이 주문 금액과 다르면 '확인 필요'로 표시돼요.
- **오류 처리**: 서버 오류나 네트워크 오류는 자동으로 두 번 더 시도해요. 그래도 안 되면 "다시 시도" 페이지로 이동해요.
- **관리자 권한**: 모든 관리자 요청은 서버가 토큰을 확인해요.

  | 권한 | 할 수 있는 것 |
  |---|---|
  | owner (관리자) | 상품, 주문 조회, 결제 취소, 설정, 토큰 발급·취소 |
  | staff (직원) | 상품, 주문 조회 |

  최고관리자 토큰은 서버 비밀값 `ADMIN_TOKEN`이에요. 직원 토큰은 관리자 페이지에서 발급하고, DB에는 해시로만 저장돼요.

## 로컬에서 실행

```bash
npm install
cp .dev.vars.example .dev.vars   # 테스트 결제(mock) 모드, 관리자 토큰 dev-owner-token
npm run dev                      # http://localhost:8787
npm test                         # (새 DB에서) API 시나리오 테스트
```

## 배포 (처음 한 번)

```bash
npx wrangler d1 create piku-shop          # 나온 database_id를 wrangler.toml에 넣기
npm run db:migrate
npx wrangler secret put ADMIN_TOKEN       # 길고 무작위한 값
npx wrangler secret put PAYAPP_USERID     # 페이앱 판매자 아이디
npx wrangler secret put PAYAPP_LINKKEY    # 페이앱 판매자 사이트 → 설정 → 연동 KEY
npx wrangler secret put PAYAPP_LINKVAL    # 페이앱 판매자 사이트 → 설정 → 연동 VALUE
npm run deploy
```

페이앱 비밀값이 없으면 사이트는 열리지만 결제 버튼은 "결제 준비 중"으로 막혀요. 관리자 페이지 위쪽에도 안내가 떠요.

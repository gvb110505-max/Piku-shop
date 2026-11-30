-- PIKU 쇼핑몰 데이터베이스 (Cloudflare D1 / SQLite)

-- 상품
CREATE TABLE products (
  no         INTEGER PRIMARY KEY,
  type       TEXT    NOT NULL DEFAULT 'Top',
  price      INTEGER NOT NULL DEFAULT 0,
  season     TEXT    NOT NULL DEFAULT 'fall',
  sizes      TEXT    NOT NULL DEFAULT 'FREE',
  fabric     TEXT    NOT NULL DEFAULT '',
  descr      TEXT    NOT NULL DEFAULT '',
  images     TEXT    NOT NULL DEFAULT '[]',   -- JSON 배열, 첫 번째가 대표 사진
  visible    INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL DEFAULT 0
);

-- 상품 사진 (관리자 페이지에서 업로드)
CREATE TABLE images (
  id         TEXT PRIMARY KEY,
  mime       TEXT NOT NULL,
  data       BLOB NOT NULL,
  created_at INTEGER NOT NULL
);

-- 장바구니 (브라우저 쿠키의 세션 ID별로 서버에 저장)
CREATE TABLE cart_items (
  session_id TEXT    NOT NULL,
  product_no INTEGER NOT NULL,
  size       TEXT    NOT NULL DEFAULT '',
  qty        INTEGER NOT NULL,
  added_at   INTEGER NOT NULL,
  PRIMARY KEY (session_id, product_no, size)
);

-- 주문
-- status: pending(결제 대기) → paid(결제 완료, 잠금) / cancelled / refunded / superseded / failed / review
CREATE TABLE orders (
  id         TEXT PRIMARY KEY,
  session_id TEXT    NOT NULL,
  items      TEXT    NOT NULL,          -- JSON: [{no,type,size,qty,price}]
  amount     INTEGER NOT NULL,
  phone      TEXT    NOT NULL,
  cart_hash  TEXT    NOT NULL,
  status     TEXT    NOT NULL,
  mul_no     TEXT,                      -- 페이앱 결제요청 번호
  payurl     TEXT,
  note       TEXT    NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  paid_at    INTEGER
);
-- 같은 장바구니로 결제 대기 주문이 두 개 생기지 않게 막는 잠금
CREATE UNIQUE INDEX orders_one_pending ON orders(session_id, cart_hash) WHERE status = 'pending';
CREATE UNIQUE INDEX orders_mul_no ON orders(mul_no) WHERE mul_no IS NOT NULL;
CREATE INDEX orders_session ON orders(session_id, created_at);
CREATE INDEX orders_created ON orders(created_at);

-- 페이앱 결제 통보 기록 (같은 통보가 여러 번 와도 기록만 남고 처리는 한 번)
CREATE TABLE payment_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id   TEXT,
  mul_no     TEXT,
  pay_state  TEXT,
  result     TEXT,
  raw        TEXT,
  created_at INTEGER NOT NULL
);

-- 관리자 토큰 (owner: 전체 권한 / staff: 상품·주문 조회만)
CREATE TABLE admin_tokens (
  id         TEXT PRIMARY KEY,
  name       TEXT    NOT NULL,
  role       TEXT    NOT NULL CHECK (role IN ('owner', 'staff')),
  token_hash TEXT    NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  last_used  INTEGER,
  revoked    INTEGER NOT NULL DEFAULT 0
);

-- 사이트 설정
CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
INSERT INTO settings (key, value) VALUES ('insta', '');

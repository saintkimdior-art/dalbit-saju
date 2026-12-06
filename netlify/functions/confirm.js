// 결제 승인 서버: 토스페이먼츠에 "이 결제 진짜 맞아요?" 하고 최종 확인한 뒤, 진짜일 때만 '영수증 도장'을 찍어 줘요.
// Netlify 금고: TOSS_SECRET_KEY (test_sk_... 또는 live_sk_...)
// ★ 상품 가격을 바꾸면 index.html 의 CATALOG 가격과 여기 PRICES 를 똑같이 바꿔 주세요.
const PRICES = {"life": 9900, "wealth": 4900, "love": 3900, "match": 5900, "reunion": 5900, "marriage": 4900, "charm": 3900, "job": 3900, "move": 3900, "office": 3900, "business": 5900, "aptitude": 3900, "exam": 3900, "study": 3900, "child": 4900, "baby": 4900, "health": 3900, "daewoon": 6900, "newyear": 7900, "monthly": 5900, "thismonth": 2900, "samjae": 3900, "element": 3900, "windfall": 3900};

// ── 영수증 도장(서명) ─────────────────────────────────────────────
// 토스가 결제를 승인하면 서버(confirm)가 "이 주문은 진짜 결제됨" 도장을 찍어 줘요.
// 도장은 서버 금고의 열쇠로만 만들 수 있어서 손님이 흉내 낼 수 없어요.
// 열쇠: RECEIPT_SECRET (따로 안 넣으면 TOSS_SECRET_KEY 를 대신 써요)
import { createHmac, timingSafeEqual } from 'node:crypto';
const b64u = b => Buffer.from(b).toString('base64url');
const stampKey = () => 'untum-receipt-v1|' + (process.env.RECEIPT_SECRET || process.env.TOSS_SECRET_KEY || '');
const sign = body => createHmac('sha256', stampKey()).update(body).digest('base64url');

const RECEIPT_DAYS = 30; // 도장 유효 기간

export default async (req) => {
  if (req.method !== 'POST') return new Response('POST only', { status: 405 });
  let body; try { body = await req.json(); } catch { return new Response('bad json', { status: 400 }); }
  const { paymentKey, orderId, amount } = body || {};
  if (typeof paymentKey !== 'string' || typeof orderId !== 'string' || !/^ut-[a-z]+-\d+-[a-z0-9]+$/.test(orderId))
    return new Response('bad order', { status: 400 });
  // 주문번호 모양: ut-상품id-시간-임의문자
  const pid = orderId.split('-')[1];
  const price = PRICES[pid];
  // 금액이 앱에서 몰래 바뀌지 않았는지 확인해요
  if (!price || Number(amount) !== price) return new Response('amount mismatch', { status: 400 });
  const auth = Buffer.from(process.env.TOSS_SECRET_KEY + ':').toString('base64');
  const r = await fetch('https://api.tosspayments.com/v1/payments/confirm', {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ paymentKey, orderId, amount: price })
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) return Response.json({ code: data.code, message: data.message }, { status: r.status });
  // 토스가 돌려준 내용이 우리가 요청한 것과 같은지 한 번 더 확인
  if (data.status !== 'DONE' || data.orderId !== orderId || Number(data.totalAmount) !== price)
    return Response.json({ message: '결제 확인값이 맞지 않아요' }, { status: 400 });
  // 영수증 도장: 상품·주문번호·유효기간을 적고 서명해요
  const payload = b64u(JSON.stringify({ p: pid, o: orderId, e: Math.floor(Date.now() / 1000) + RECEIPT_DAYS * 86400 }));
  return Response.json({ ok: true, orderId, receipt: payload + '.' + sign(payload) });
};

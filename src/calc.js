// 정산: 모든 금액을 원화 기준으로 바꿔 계산하고, 마지막에 표시 통화로 바꾼다.
export const toKRW = (amt, cur, rate) => cur === 'KRW' ? amt : amt * rate / 100;
export function settle(members, expenses, paids, rate) {
  const bal = Object.fromEntries(members.map(m => [m, 0])); const spent = { ...bal }; let total = 0;
  for (const e of expenses) {
    const share = (e.share || []).filter(m => m in bal); if (!share.length || !(e.payer in bal)) continue;
    const w = toKRW(e.amount, e.cur, rate); total += w; bal[e.payer] += w;
    for (const m of share) { bal[m] -= w / share.length; spent[m] += w / share.length; }
  }
  for (const p of paids) if (p.from in bal && p.to in bal) { const w = toKRW(p.amount, p.cur, rate); bal[p.from] += w; bal[p.to] -= w; }
  const plus = [], minus = [];
  for (const m of members) bal[m] > 0 ? plus.push([m, bal[m]]) : bal[m] < 0 && minus.push([m, -bal[m]]);
  plus.sort((a, b) => b[1] - a[1]); minus.sort((a, b) => b[1] - a[1]);
  const out = []; let i = 0, j = 0;
  while (i < minus.length && j < plus.length) {
    const v = Math.min(minus[i][1], plus[j][1]);
    if (v >= 10) out.push({ from: minus[i][0], to: plus[j][0], won: v });
    minus[i][1] -= v; plus[j][1] -= v;
    if (minus[i][1] < 1e-6) i++; if (plus[j][1] < 1e-6) j++;
  }
  return { total, spent, out };
}

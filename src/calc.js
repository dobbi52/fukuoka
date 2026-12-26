// 정산: 기록마다 적은 날의 환율(rate)로 원화로 바꿔 계산한다. 환율이 바뀌어도 이미 적은 돈의 정산은 그대로다.
export const toKRW = (amt, cur, rate) => cur === 'KRW' ? amt : amt * rate / 100;
export function settle(members, expenses, paids, rate) {
  const bal = Object.fromEntries(members.map(m => [m, 0])); const spent = { ...bal }; let total = 0, yen = 0;
  for (const e of expenses) {
    const share = (e.share || []).filter(m => m in bal); if (!share.length || !(e.payer in bal)) continue;
    const w = toKRW(e.amount, e.cur, e.rate || rate); total += w; yen += e.cur === 'KRW' ? w * 100 / (e.rate || rate) : e.amount; bal[e.payer] += w;
    for (const m of share) { bal[m] -= w / share.length; spent[m] += w / share.length; }
  }
  for (const p of paids) if (p.from in bal && p.to in bal) { const w = toKRW(p.amount, p.cur, p.rate || rate); bal[p.from] += w; bal[p.to] -= w; }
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
  // eff: 엔으로 볼 때 쓰는 평균 환율. 엔 합계가 실제 쓴 엔과 맞는다.
  return { total, spent, out, eff: yen ? total * 100 / yen : rate };
}

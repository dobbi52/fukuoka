// 정산: 기록마다 적은 날의 환율(rate)로 원화로 바꿔 계산한다. 환율이 바뀌어도 이미 적은 돈의 정산은 그대로다.
export const toKRW = (amt, cur, rate) => cur === 'KRW' ? amt : amt * rate / 100;
// funds: 공금으로 걷은 돈. done이 아니면 남은 공금은 각자 낸 비율만큼 자기 몫으로 보고 보낼 돈에서 뺀다.
export function settle(members, expenses, paids, rate, funds = [], done = false) {
  const bal = Object.fromEntries(members.map(m => [m, 0])), spent = { ...bal }, dep = { ...bal }; let total = 0, yen = 0, won = 0, wonY = 0;
  bal.pool = 0;
  for (const f of funds) for (const m of f.who || []) if (m in dep) {
    const r = f.rate || rate, w = toKRW(f.amount, f.cur, r); bal[m] += w; dep[m] += w; bal.pool -= w; won += w; wonY += w * 100 / r;
  }
  // 공금으로 쓴 돈은 걷을 때의 평균 환율로 계산해야, 걷은 엔을 다 쓰면 정확히 0이 된다.
  const poolRate = wonY ? won * 100 / wonY : rate; let used = 0;
  // back: 먼저 낸 사람이 공금에서 돌려받을 돈. 공금으로 쓴 것으로 치고, 아직 못 받은 만큼(owe)은 공금이 그 사람에게 줄 돈이다.
  const owe = {};
  for (const e of expenses) {
    const share = (e.share || []).filter(m => m in spent); if (!share.length || !(e.payer in bal)) continue;
    const byPool = e.payer === 'pool' || !!e.back, r = byPool ? poolRate : e.rate || rate, w = toKRW(e.amount, e.cur, r); total += w; yen += e.cur === 'KRW' ? w * 100 / r : e.amount; bal[e.payer] += w; if (byPool) used += w; if (e.back && e.payer !== 'pool') owe[e.payer] = (owe[e.payer] || 0) + w;
    for (const m of share) { bal[m] -= w / share.length; spent[m] += w / share.length; }
  }
  for (const p of paids) if (p.from in bal && p.to in bal) { const w = toKRW(p.amount, p.cur, p.from === 'pool' || p.to === 'pool' ? poolRate : p.rate || rate); bal[p.from] += w; bal[p.to] -= w; }
  for (const p of paids) if (p.from === 'pool' && owe[p.to]) owe[p.to] = Math.max(0, owe[p.to] - toKRW(p.amount, p.cur, poolRate));
  let pend = 0; for (const m in owe) { if (owe[m] < 10) { delete owe[m]; continue; } pend += owe[m]; bal[m] -= owe[m]; bal.pool += owe[m]; }
  const left = -bal.pool;
  if (left > 0 && !done) { for (const m of members) bal[m] -= left * dep[m] / won; bal.pool = 0; }
  const plus = [], minus = [];
  for (const m of [...members, 'pool']) bal[m] > 0 ? plus.push([m, bal[m]]) : bal[m] < 0 && minus.push([m, -bal[m]]);
  plus.sort((a, b) => b[1] - a[1]); minus.sort((a, b) => b[1] - a[1]);
  const out = []; let i = 0, j = 0;
  while (i < minus.length && j < plus.length) {
    const v = Math.min(minus[i][1], plus[j][1]);
    if (v >= 10) out.push({ from: minus[i][0], to: plus[j][0], won: v });
    minus[i][1] -= v; plus[j][1] -= v;
    if (minus[i][1] < 1e-6) i++; if (plus[j][1] < 1e-6) j++;
  }
  // 공금이 줄 돈을 합친다. 같은 사람에게 줄 돈은 더하고, 그 사람이 공금에 낼 돈이 있으면 서로 뺀다.
  for (const m in owe) {
    const same = out.find(o => o.from === 'pool' && o.to === m), rev = out.find(o => o.from === m && o.to === 'pool'); let v = owe[m];
    if (rev) { const c = Math.min(rev.won, v); rev.won -= c; v -= c; }
    if (same) same.won += v; else if (v >= 10) out.unshift({ from: 'pool', to: m, won: v });
  }
  for (let k = out.length; k--;) if (out[k].won < 10) out.splice(k, 1);
  // eff: 엔으로 볼 때 쓰는 평균 환율. 엔 합계가 실제 쓴 엔과 맞는다.
  return { total, spent, out, won, used, left, pend, poolRate, eff: yen ? total * 100 / yen : rate };
}
// 환율 계산 창의 식: 숫자와 +, × 만 쓴다. 끝에 남은 기호는 무시한다.
export const evalSum = x => x.replace(/[+×]+$/, '').split('+').reduce((s, t) => s + t.split('×').reduce((a, n) => a * Number(n || 0), 1), 0);
// 금액을 한글로 읽는다: 500000 → 오십만, 12800 → 만 이천팔백
export function hangul(n) {
  n = Math.round(n); if (!(n > 0) || n >= 1e16) return '';
  const out = [];
  for (let u = 0; n > 0; u++, n = Math.floor(n / 1e4)) {
    const g = n % 1e4; if (!g) continue;
    let t = ''; String(g).padStart(4, '0').split('').forEach((d, i) => { if (d !== '0') t += (d === '1' && i < 3 ? '' : '일이삼사오육칠팔구'[d - 1]) + ['천', '백', '십', ''][i]; });
    out.unshift((g === 1 && u === 1 && n === 1 ? '' : t) + ['', '만', '억', '조'][u]);
  }
  return out.join(' ');
}

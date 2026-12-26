import * as S from 'STORE';
import { settle, toKRW } from './calc.js';
const DEMO = window.DEMO_SEED;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const ls = { get(k) { try { return localStorage.getItem('fk_' + k); } catch { return null; } }, set(k, v) { try { v === null ? localStorage.removeItem('fk_' + k) : localStorage.setItem('fk_' + k, v); } catch {} } };
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
async function derive(pw, link) {
  const e = new TextEncoder(), k = await crypto.subtle.importKey('raw', e.encode(pw.normalize('NFC').trim()), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: e.encode('fukuoka-trip-app-v2|' + link), iterations: 600000 }, k, 256));
}
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function openSeed(k) {
  const d = unb64((await (await fetch('seed.txt?v=3', { cache: 'no-store' })).text()).trim());
  const key = await crypto.subtle.importKey('raw', unb64(k), 'AES-GCM', false, ['decrypt']);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: d.slice(0, 12) }, key, d.slice(12))));
}

let key = null, me = null, trip = null, items = [], meta = {}, tab = 'home', day = null, area = 'all', cur = ls.get('cur') || 'JPY';
const of = t => items.filter(x => x.type === t);
const byId = id => items.find(x => x.id === id);
const members = () => of('member').sort((a, b) => a.ord - b.ord);
const nm = id => id === 'all' ? '모두' : byId(id)?.name || '담당 미정';
const now9 = () => new Date(Date.now() + 9 * 36e5).toISOString();
const today = () => window.DEMO_TODAY || now9().slice(0, 10);
const addDay = (d, n) => new Date(Date.parse(d + 'T00:00Z') + n * 864e5).toISOString().slice(0, 10);
const diff = (a, b) => Math.round((Date.parse(a + 'T00:00Z') - Date.parse(b + 'T00:00Z')) / 864e5);
const dLabel = d => { const x = new Date(d + 'T00:00Z'); return { d: x.getUTCDate(), m: x.getUTCMonth() + 1, w: '일월화수목금토'[x.getUTCDay()] }; };
const money = won => cur === 'KRW' ? Math.round(won).toLocaleString('ko-KR') + '원' : Math.round(won * 100 / rate()).toLocaleString('ko-KR') + '엔';
const raw = e => e.amount.toLocaleString('ko-KR') + (e.cur === 'KRW' ? '원' : '엔');
const rate = () => byId('settings')?.rate || 900;
const mapUrl = (q, drive) => drive ? 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' + encodeURIComponent(q) : 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
const safeUrl = u => /^https?:\/\//i.test(u || '') ? u : '';
let toastT; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600); }
const fail = e => { console.error(e); toast(e?.code === 'permission-denied' ? '저장 권한이 없습니다. 다시 들어와 주세요.' : '저장하지 못했습니다. 잠시 뒤 다시 해주세요.'); };
const add = d => S.add(key, d).catch(fail), upd = (id, p) => S.update(key, id, p).catch(fail), del = id => S.remove(key, id).catch(fail);

/* ---------- 화면 ---------- */
const heart = on => `<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="${on ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><path d="M12 20.500C5 15 3 12 3 8.500A4.500 4.500 0 0 1 12 6.700A4.500 4.500 0 0 1 21 8.500C21 12 19 15 12 20.500Z"/></svg>`;
const head = (t, act, label) => `<header class="hd"><h1>${t}</h1>${act ? `<button class="pri" data-a="${act}">${label}</button>` : ''}</header>`;
const flight = f => f ? `<section class="blue"><div class="sb s13"><span>${esc(f.label)}</span><span>${esc(f.air)}</span></div><div class="line"><b>${esc(f.dep)}</b><i class="dot"></i><i class="bar"></i><i class="dot y"></i><b>${esc(f.arr)}</b></div><div class="sb s14"><span>${esc(f.from)}</span><span>${esc(f.to)}</span></div></section>` : '';

function vHome() {
  const t = today(), n = diff(trip.start, t), len = diff(trip.end, trip.start), cd = -n;
  const dur = cd >= 0 && cd <= len; if (day === null) day = dur ? cd : 0;
  const a = dLabel(trip.start), b = dLabel(trip.end);
  let top;
  if (dur) {
    const hm = window.DEMO_TIME || now9().slice(11, 16), nx = of('event').filter(e => e.day === cd && e.time >= hm).sort((x, y) => x.time < y.time ? -1 : 1)[0];
    top = nx ? `<section class="blue"><div class="s13">다음 갈 곳</div><div class="nx"><b>${esc(nx.time)}</b><span>${esc(nx.title)}</span></div>${nx.memo ? `<div class="s14">${esc(nx.memo)}</div>` : ''}${nx.map ? `<a class="ybtn" target="_blank" rel="noopener" href="${esc(mapUrl(nx.map, 0))}">지도 열기</a>` : ''}</section>` : `<section class="blue"><div class="s14">오늘 남은 일정이 없습니다.</div></section>`;
  } else top = n > 0 ? flight(byId('fly1')) : `<section class="blue"><div class="s14">여행이 끝났습니다. 정산 탭에서 보낼 돈을 확인하세요.</div></section>`;
  const td = of('todo').sort((x, y) => x.ord - y.ord), left = td.filter(x => !x.done).length;
  const todos = `<section><div class="sb h2r"><h2>출발 전에 할 일</h2><button class="txt" data-a="todoAdd">추가</button></div><div class="card">${td.map(x => ck('todo', x, x.done, nm(x.who))).join('') || '<p class="emp">할 일이 없습니다.</p>'}</div></section>`;
  const ev = of('event').filter(e => e.day === day).sort((x, y) => (x.time || '99') < (y.time || '99') ? -1 : 1);
  const sched = `<section><div class="sb h2r"><h2>일정</h2><button class="txt" data-a="evAdd">추가</button></div><div class="days" role="group" aria-label="날짜">${Array.from({ length: len + 1 }, (_, i) => { const d = dLabel(addDay(trip.start, i)); return `<button data-a="day" data-id="${i}" aria-pressed="${i === day}"><b>${d.d}</b>${d.w}</button>`; }).join('')}</div>
  <div class="tl">${ev.map(e => `<div class="tr"><button class="tb" data-a="evEdit" data-id="${e.id}"><span class="tm">${esc(e.time || '미정')}</span><i class="st"></i><span class="tt">${esc(e.title)}${e.memo ? `<small>${esc(e.memo)}</small>` : ''}</span></button>${e.map ? `<a target="_blank" rel="noopener" href="${esc(mapUrl(e.map, 0))}">지도</a>` : ''}</div>`).join('') || '<p class="emp">아직 비어 있습니다. 투표에서 뽑힌 곳을 넣거나 직접 추가하세요.</p>'}</div></section>`;
  return `<header class="hd"><div><h1>${esc(trip.title)}</h1><div class="sub">${a.m}월 ${a.d}일(${a.w}) – ${b.d}일(${b.w}), ${members().length}명</div></div><div class="dd">${n > 0 ? 'D-' + n : dur ? cd + 1 + '일째' : ''}</div></header>${top}${dur || (n > 0 && !left) ? sched + (left ? todos : '') : n > 0 ? todos + sched : sched}`;
}
const ck = (a, x, on, right, edit = 1) => `<div class="ck"><label><input type="checkbox" data-a="${a}Chk" data-id="${x.id}" ${on ? 'checked' : ''}><span>${esc(x.text)}</span></label>${edit ? `<button class="who" data-a="${a}Edit" data-id="${x.id}" aria-label="${esc(x.text)} 고치기">${esc(right)}</button>` : ''}</div>`;

function vPlaces() {
  const ms = members(), vs = p => ms.filter(m => p.votes?.[m.id]).length;
  const l = of('place').filter(p => area === 'all' || p.area === area).sort((a, b) => vs(b) - vs(a) || a.at - b.at);
  return head('가고 싶은 곳', 'plAdd', '장소 추가') + `<div class="chips" role="group" aria-label="지역">${[['all', '전체'], ['city', '시내'], ['out', '근교']].map(([k, t]) => `<button data-a="area" data-id="${k}" aria-pressed="${k === area}">${t}</button>`).join('')}</div>` + (l.map(p => {
    const v = vs(p), mine = p.votes?.[me], placed = of('event').some(e => e.place === p.id), u = safeUrl(p.url);
    return `<section class="card pl"><div class="sb"><button class="pn" data-a="plEdit" data-id="${p.id}"><b>${esc(p.name)}</b><small>${p.area === 'out' ? '근교, 렌트' : '시내'} / ${esc(nm(p.by))} 추천</small></button><button class="vote" data-a="vote" data-id="${p.id}" aria-pressed="${!!mine}" aria-label="${esc(p.name)} 투표, 지금 ${v}명">${heart(mine)}${v}</button></div>${p.memo ? `<p class="memo">${esc(p.memo)}</p>` : ''}<div class="seg" aria-hidden="true">${ms.map((_, i) => `<i class="${i < v ? 'on' : ''}"></i>`).join('')}</div><div class="sb lk"><span>${ms.filter(m => p.votes?.[m.id]).map(m => esc(m.name)).join(', ') || '아직 투표가 없습니다'}</span><span>${u ? `<a target="_blank" rel="noopener" href="${esc(u)}">링크</a>` : ''}<a target="_blank" rel="noopener" href="${esc(mapUrl(p.name + ' 후쿠오카', p.area === 'out'))}">${p.area === 'out' ? '길찾기' : '지도'}</a></span></div>${placed ? '<div class="done">일정에 넣었습니다</div>' : v === ms.length ? `<button class="yel" data-a="plPut" data-id="${p.id}">일정에 넣기</button>` : ''}</section>`;
  }).join('') || '<p class="emp big">가고 싶은 맛집이나 명소를 올려보세요. 네 명이 모두 하트를 누르면 일정에 넣는 버튼이 나옵니다.</p>');
}

const CATS = ['식비', '교통', '렌트', '숙소·항공', '쇼핑', '기타'];
function vMoney() {
  const ex = of('expense').sort((a, b) => b.at - a.at), pd = of('paid').sort((a, b) => b.at - a.at), ms = members();
  const r = settle(ms.map(m => m.id), ex, pd, rate());
  const car = ex.filter(e => e.cat === '렌트').reduce((s, e) => s + toKRW(e.amount, e.cur, rate()), 0);
  return head('정산', 'exAdd', '쓴 돈 적기') + `<section class="blue"><div class="sb s14"><span>모두 쓴 돈</span><button class="cur" data-a="cur">${cur === 'JPY' ? '원화로 보기' : '엔화로 보기'}</button></div><div class="big">${money(r.total)}</div><div class="sb s14"><span>${car ? '이 중 렌트 ' + money(car) : ''}</span><button class="cur" data-a="rate">100엔 = ${rate().toLocaleString('ko-KR')}원</button></div></section>
  <section><h2>보낼 돈</h2><div class="card">${r.out.map(o => `<div class="pay"><b>${esc(nm(o.from))}</b><i class="bar"></i><i class="dot y"></i><b class="g">${esc(nm(o.to))}</b><span>${money(o.won)}</span><button class="txt" data-a="paid" data-id="${o.from}|${o.to}|${Math.round(o.won)}">보냄</button></div>`).join('') || '<p class="emp">지금은 보낼 돈이 없습니다.</p>'}</div></section>
  <section><h2>한 사람이 쓴 돈</h2><div class="card">${ms.map(m => `<div class="rw"><span>${esc(m.name)}</span><b>${money(r.spent[m.id])}</b></div>`).join('')}</div></section>
  <section><h2>쓴 돈 목록</h2><div class="card">${ex.map(e => `<button class="ex" data-a="exEdit" data-id="${e.id}"><span><b>${esc(e.title)}</b><small>${esc(nm(e.payer))} 냄, ${esc(e.cat)}${e.share.length < ms.length ? ', ' + e.share.map(x => esc(nm(x))).join('·') + '만' : ''}</small></span><b>${raw(e)}</b></button>`).join('') || '<p class="emp">항공·숙소비처럼 이미 낸 돈부터 적어보세요.</p>'}${pd.map(p => `<button class="ex" data-a="paidDel" data-id="${p.id}"><span><b>${esc(nm(p.from))} → ${esc(nm(p.to))}</b><small>보낸 돈</small></span><b>${raw(p)}</b></button>`).join('')}</div></section>`;
}
function vPack() {
  const sh = of('pack').sort((a, b) => a.ord - b.ord), my = of('my').filter(x => (!x.owner || x.owner === me) && !x.hide?.[me]).sort((a, b) => a.ord - b.ord);
  return head('준비물') + `<section><div class="sb h2r"><h2>함께 챙길 것</h2><button class="txt" data-a="packAdd">추가</button></div><div class="card">${sh.map(x => ck('pack', x, x.done, nm(x.who))).join('') || '<p class="emp">함께 챙길 것이 없습니다.</p>'}</div></section><section><div class="sb h2r"><h2>내 준비물</h2><button class="txt" data-a="myAdd">추가</button></div><div class="card">${my.map(x => ck('my', x, x.chk?.[me], '빼기')).join('') || '<p class="emp">내 준비물이 없습니다.</p>'}</div><p class="note">체크는 사람마다 따로 됩니다.</p></section>`;
}
function vBook() {
  const h = byId('hotel') || {}, c = byId('car') || {}, f = ['fly1', 'fly2'].map(byId).filter(Boolean), bk = of('booking').sort((a, b) => a.at - b.at);
  return head('예약·렌트', 'bkAdd', '예약 추가') + `<section class="card ho"><div class="sb"><h2>${esc(h.name)}</h2><button class="txt" data-a="hoEdit">고치기</button></div><p>${esc(h.addr)}</p><div class="sb s14"><span><b>${esc(h.in)}</b> 체크인</span><span><b>${esc(h.out)}</b> 체크아웃</span></div>${h.memo ? `<p>${esc(h.memo)}</p>` : ''}<div class="two"><button data-a="copy">주소 복사</button><a target="_blank" rel="noopener" href="${esc(mapUrl(h.map || h.name || ''))}">지도 열기</a></div></section>
  <section><h2>항공</h2><div class="card">${f.map(x => `<button class="ex" data-a="flyEdit" data-id="${x.id}"><span><b>${esc(x.date)} ${esc(x.from)} 출발</b><small>${esc(x.air)}</small></span><b>${esc(x.dep)} – ${esc(x.arr)}</b></button>`).join('')}</div></section>
  <section><div class="sb h2r"><h2>렌터카</h2><span class="badge ${c.ok ? 'ok' : ''}">${c.ok ? '예약 완료' : '예약 전'}</span></div><div class="card">${[['빌릴 때', c.pick], ['돌려줄 때', c.drop], ['장소', c.place], ['운전자', c.driver], ['차, 업체', c.co], ['메모', c.memo]].filter((x, i) => i < 4 || x[1]).map(([a, b]) => `<div class="rw"><span>${a}</span><b class="${b ? '' : 'no'}">${esc(b || '미정')}</b></div>`).join('')}${c.place ? `<a class="full" target="_blank" rel="noopener" href="${esc(mapUrl(c.place))}">렌터카 장소 지도</a>` : ''}<button class="full" data-a="carEdit">예약 내용 적기</button></div></section>
  ${bk.length ? `<section><h2>다른 예약</h2><div class="card">${bk.map(b => `<button class="ex" data-a="bkEdit" data-id="${b.id}"><span><b>${esc(b.title)}</b><small>${esc(b.memo || '')}</small></span><b>${esc(b.when || '')}</b></button>`).join('')}</div></section>` : ''}
  <section class="sos"><b>급할 때</b><span>경찰 <a href="tel:110">110</a></span><span>구급차, 화재 <a href="tel:119">119</a></span></section><p class="note">여권 번호와 예약 QR은 올리지 마세요.</p>${DEMO ? '' : '<button class="full out" data-a="invite">친구 초대 주소 복사</button>'}<button class="full out" data-a="logout">${esc(nm(me))} 이름으로 보는 중, 나가기</button>`;
}
const TABS = [['home', '홈·일정', vHome], ['places', '가고 싶은 곳', vPlaces], ['money', '정산', vMoney], ['pack', '준비물', vPack], ['book', '예약·렌트', vBook]];
function render() {
  if (!trip || !me) return;
  $('#main').innerHTML = TABS.find(t => t[0] === tab)[2]();
  $('#nav').innerHTML = TABS.map(([k, t]) => `<button data-a="tab" data-id="${k}" ${k === tab ? 'aria-current="page"' : ''}>${t}</button>`).join('');
  bar();
}
function bar() { const off = !navigator.onLine; $('#net').hidden = !(off && trip && me); $('#net').textContent = meta.pending ? '인터넷이 끊겼습니다. 고친 내용은 연결되면 올라갑니다.' : '인터넷이 끊겼습니다. 마지막으로 본 내용입니다.'; }

/* ---------- 입력 창 ---------- */
let F = null;
function form(o) {
  F = o; const v = o.val || {};
  $('#dlg').innerHTML = `<form><h2>${o.title}</h2>${o.fields.map(f => {
    const id = 'f_' + f.k, x = v[f.k] ?? f.def ?? '';
    if (f.t === 'pick' || f.t === 'multi') return `<fieldset><legend>${f.l}</legend><div class="opts">${f.o.map(([k, t]) => `<label><input type="${f.t === 'multi' ? 'checkbox' : 'radio'}" name="${f.k}" value="${esc(k)}" ${(f.t === 'multi' ? x.includes(k) : String(x) === String(k)) ? 'checked' : ''}><span>${esc(t)}</span></label>`).join('')}</div></fieldset>`;
    return `<label class="fl" for="${id}">${f.l}</label><input id="${id}" name="${f.k}" type="${f.t || 'text'}" ${f.t === 'number' ? 'inputmode="decimal" step="any" min="0"' : 'maxlength="300"'} value="${esc(x)}" placeholder="${esc(f.p || '')}" ${f.r ? 'required' : ''} autocomplete="off">`;
  }).join('')}<p class="err" role="alert"></p><button class="yel" type="submit">${o.ok || '저장'}</button>${o.extra ? `<button class="sec" type="button" data-f="extra">${o.extra[0]}</button>` : ''}${o.del ? `<button class="red" type="button" data-f="del">지우기</button>` : ''}<button class="sec" type="button" data-f="x">닫기</button></form>`;
  $('#dlg').showModal();
}
const close = () => { $('#dlg').close(); F = null; };
$('#dlg').addEventListener('submit', e => {
  e.preventDefault(); const d = new FormData(e.target), r = {};
  for (const f of F.fields) { r[f.k] = f.t === 'multi' ? d.getAll(f.k) : String(d.get(f.k) ?? '').trim(); if (f.t === 'number') r[f.k] = Number(r[f.k]); if (f.r && f.t !== 'number' && !r[f.k].length) return bad(f.l + ' 칸을 채워주세요.'); if (f.t === 'number' && !(r[f.k] > 0)) return bad(f.l + ' 칸에 0보다 큰 수를 넣어주세요.'); }
  const s = F.save; close(); s(r);
});
const bad = m => { $('#dlg .err').textContent = m; };
$('#dlg').addEventListener('click', e => {
  const b = e.target.closest('[data-f]'); if (!b) return;
  if (b.dataset.f === 'x') return close();
  if (b.dataset.f === 'extra') { const g = F.extra[1]; close(); return g(); }
  if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = '한 번 더 누르면 지워집니다'; return; }
  const g = F.del; close(); g();
});
const mOpt = () => members().map(m => [m.id, m.name]);
const whoF = { k: 'who', l: '담당', t: 'pick', get o() { return [['', '미정'], ['all', '모두'], ...mOpt()]; } };
const dayF = () => ({ k: 'day', l: '날짜', t: 'pick', def: day ?? 0, o: Array.from({ length: diff(trip.end, trip.start) + 1 }, (_, i) => { const d = dLabel(addDay(trip.start, i)); return [i, `${d.d}일(${d.w})`]; }) });
const evF = () => [{ k: 'title', l: '할 일이나 장소', r: 1 }, dayF(), { k: 'time', l: '시간', t: 'time' }, { k: 'map', l: '지도에서 찾을 이름', p: '비워두면 지도 버튼이 없습니다' }, { k: 'memo', l: '메모' }];
const ev = r => ({ ...r, day: Number(r.day) });
const plF = [{ k: 'name', l: '이름', r: 1, p: '구글 지도에 나오는 이름' }, { k: 'area', l: '지역', t: 'pick', def: 'city', o: [['city', '시내'], ['out', '근교, 렌트']] }, { k: 'url', l: '링크', p: 'https://' }, { k: 'memo', l: '메모' }];
const exF = () => [{ k: 'title', l: '어디에 썼나요', r: 1 }, { k: 'amount', l: '금액', t: 'number' }, { k: 'cur', l: '통화', t: 'pick', def: 'JPY', o: [['JPY', '엔'], ['KRW', '원']] }, { k: 'payer', l: '낸 사람', t: 'pick', def: me, o: mOpt(), r: 1 }, { k: 'share', l: '나눠 낼 사람', t: 'multi', def: members().map(m => m.id), o: mOpt(), r: 1 }, { k: 'cat', l: '분류', t: 'pick', def: '식비', o: CATS.map(c => [c, c]) }];
const txtF = [{ k: 'text', l: '내용', r: 1 }];
const put = p => { form({ title: '일정에 넣기', fields: evF(), val: { title: p.name, map: p.name + ' 후쿠오카', memo: p.memo }, ok: '일정에 넣기', save: r => { add({ type: 'event', place: p.id, ...ev(r) }); day = Number(r.day); tab = 'home'; render(); scrollTo(0, 0); toast('일정에 넣었습니다.'); } }); };
const listAdd = (type, title, who) => form({ title, fields: who ? [...txtF, whoF] : txtF, save: r => add({ type, ...r, ...(type === 'my' ? { owner: me } : { done: false }), ord: Date.now() }) });
const listEdit = x => form({ title: '고치기', fields: [...txtF, whoF], val: x, save: r => upd(x.id, r), del: () => del(x.id) });

const A = {
  tab: id => { tab = id; render(); scrollTo(0, 0); }, day: id => { day = Number(id); render(); }, area: id => { area = id; render(); },
  cur: () => { cur = cur === 'JPY' ? 'KRW' : 'JPY'; ls.set('cur', cur); render(); },
  todoAdd: () => listAdd('todo', '할 일 추가', 1), todoEdit: id => listEdit(byId(id)), todoChk: (id, on) => upd(id, { done: on }),
  packAdd: () => listAdd('pack', '함께 챙길 것 추가', 1), packEdit: id => listEdit(byId(id)), packChk: (id, on) => upd(id, { done: on }),
  myAdd: () => listAdd('my', '내 준비물 추가'), myChk: (id, on) => upd(id, { ['chk.' + me]: on || null }), myEdit: id => { const x = byId(id); x.owner ? del(id) : upd(id, { ['hide.' + me]: true }); toast('내 목록에서 뺐습니다.'); },
  evAdd: () => form({ title: '일정 추가', fields: evF(), save: r => { day = Number(r.day); add({ type: 'event', ...ev(r) }); } }),
  evEdit: id => form({ title: '일정 고치기', fields: evF(), val: byId(id), save: r => { day = Number(r.day); upd(id, ev(r)); }, del: () => del(id) }),
  plAdd: () => form({ title: '장소 추가', fields: plF, save: r => add({ type: 'place', ...r, by: me, at: Date.now(), votes: { [me]: true } }) }),
  plEdit: id => { const p = byId(id); form({ title: '장소 고치기', fields: plF, val: p, save: r => upd(id, r), extra: ['투표와 상관없이 일정에 넣기', () => put(p)], del: () => del(id) }); },
  plPut: id => put(byId(id)), vote: id => upd(id, { ['votes.' + me]: byId(id).votes?.[me] ? null : true }),
  exAdd: () => form({ title: '쓴 돈 적기', fields: exF(), save: r => add({ type: 'expense', ...r, at: Date.now() }) }),
  exEdit: id => form({ title: '쓴 돈 고치기', fields: exF(), val: byId(id), save: r => upd(id, r), del: () => del(id) }),
  rate: () => form({ title: '환율 정하기', fields: [{ k: 'rate', l: '100엔은 몇 원인가요', t: 'number' }], val: { rate: rate() }, save: r => upd('settings', r) }),
  paid: id => { const [from, to, w] = id.split('|'); form({ title: `${esc(nm(from))}님이 ${esc(nm(to))}님에게 보냄`, fields: [{ k: 'amount', l: '보낸 금액', t: 'number' }, { k: 'cur', l: '통화', t: 'pick', o: [['KRW', '원'], ['JPY', '엔']] }], val: cur === 'KRW' ? { amount: Number(w), cur } : { amount: Math.round(w * 100 / rate()), cur }, save: r => add({ type: 'paid', from, to, ...r, at: Date.now() }) }); },
  paidDel: id => form({ title: '보낸 돈 기록', fields: [], ok: '그대로 두기', save() {}, del: () => del(id) }),
  hoEdit: () => form({ title: '숙소 고치기', fields: [{ k: 'name', l: '이름', r: 1 }, { k: 'addr', l: '주소' }, { k: 'in', l: '체크인' }, { k: 'out', l: '체크아웃' }, { k: 'memo', l: '메모' }], val: byId('hotel'), save: r => upd('hotel', r) }),
  flyEdit: id => form({ title: '항공편 고치기', fields: [{ k: 'date', l: '날짜' }, { k: 'dep', l: '출발 시간' }, { k: 'arr', l: '도착 시간' }, { k: 'air', l: '항공사' }], val: byId(id), save: r => upd(id, r) }),
  carEdit: () => form({ title: '렌터카', fields: [{ k: 'ok', l: '예약', t: 'pick', o: [['', '예약 전'], ['1', '예약 완료']] }, { k: 'pick', l: '빌릴 때', p: '18일 09:00' }, { k: 'drop', l: '돌려줄 때' }, { k: 'place', l: '장소', p: '지점 이름' }, { k: 'driver', l: '운전자' }, { k: 'co', l: '차, 업체' }, { k: 'memo', l: '메모', p: '스터드리스 타이어 요청 등' }], val: byId('car'), save: r => upd('car', r) }),
  bkAdd: () => form({ title: '예약 추가', fields: bkF, save: r => add({ type: 'booking', ...r, at: Date.now() }) }),
  bkEdit: id => form({ title: '예약 고치기', fields: bkF, val: byId(id), save: r => upd(id, r), del: () => del(id) }),
  copy: async () => { try { await navigator.clipboard.writeText(byId('hotel').addr); toast('주소를 복사했습니다.'); } catch { toast('복사하지 못했습니다. 주소를 길게 눌러 복사하세요.'); } },
  invite: async () => { try { await navigator.clipboard.writeText(inviteUrl()); toast('초대 주소를 복사했습니다. 암호는 따로 알려주세요.'); } catch { toast('복사하지 못했습니다. 주소창의 주소를 보내주세요.'); } },
  logout: () => { stop?.(); stop = null; ls.set('key', null); ls.set('me', null); key = me = trip = null; tab = 'home'; day = null; enter(); }
};
const bkF = [{ k: 'title', l: '예약 이름', r: 1, p: '식당, 입장권 등' }, { k: 'when', l: '날짜와 시간' }, { k: 'memo', l: '메모' }];
document.addEventListener('click', e => { const b = e.target.closest('button[data-a]'); if (b) A[b.dataset.a]?.(b.dataset.id); });
document.addEventListener('change', e => { const b = e.target; if (b.matches('input[data-a]')) A[b.dataset.a]?.(b.dataset.id, b.checked); });

/* ---------- 들어가기 ---------- */
let stop = null, wantName = null;
const norm = s => s.normalize('NFC').replace(/\s/g, '');
const findMe = n => members().find(m => norm(n) === m.name || norm(n).endsWith(m.name));
// 짧은 암호를 쓸 수 있도록 초대 주소에 든 값(link)을 함께 섞어 계산한다.
const inviteUrl = () => location.origin + location.pathname + '#t=' + ls.get('link');
const showLink = () => { if (ls.get('link')) history.replaceState(null, '', inviteUrl()); };
function enter(msg = '', setup = null) {
  const link = setup?.link || ls.get('link');
  if (!DEMO && !link && !msg) msg = '단톡방에서 받은 초대 주소로 열어주세요.';
  document.body.className = 'in'; bar();
  $('#gate').innerHTML = `<div class="gt"><h1>후쿠오카 여행</h1><div><div class="gl" aria-hidden="true"><i class="dot"></i><i class="bar"></i><i class="dot y"></i></div><div class="sb"><span>부산 김해</span><span>후쿠오카</span></div></div></div><form class="gf">${setup ? '<p class="lead">처음 여는 여행입니다. 친구들과 함께 쓸 여행 암호를 정해주세요.</p>' : ''}<label for="pw">여행 암호</label><input id="pw" type="${setup ? 'text' : 'password'}" required minlength="${setup ? 4 : 1}" autocomplete="off" autocapitalize="none" placeholder="${setup ? '4자 이상' : '단톡방에서 받은 암호'}"><label for="nm">이름</label><input id="nm" required autocomplete="off" placeholder="성 없이 이름만"><p class="err" role="alert">${esc(msg)}</p><button class="yel">${setup ? '여행 만들기' : '들어가기'}</button><p class="note">${setup ? '암호는 나중에 볼 수 없으니 적어두세요.' : '다른 폰에서도 같은 이름을 넣으면 내 투표와 준비물이 그대로 이어집니다.'}</p></form>`;
  $('.gf').onsubmit = async e => {
    e.preventDefault(); const pw = $('#pw').value, name = $('#nm').value, er = $('.gf .err'), bt = $('.gf .yel'), lab = bt.textContent;
    if (!DEMO && !link) { er.textContent = '단톡방에서 받은 초대 주소로 열어주세요.'; return; }
    er.textContent = ''; bt.disabled = true; bt.textContent = '확인하는 중';
    try {
      if (setup && !setup.items.some(m => m.type === 'member' && (norm(name) === m.name || norm(name).endsWith(m.name)))) throw { m: '함께 가는 네 분의 이름 중 하나를 넣어주세요.' };
      const k = DEMO ? 'demo' : await derive(pw, link); let t = await S.getTrip(k);
      if (!t && setup) { if (await S.claimed()) throw { m: '이미 만든 여행입니다. 정해둔 암호를 넣어주세요.' }; await S.createTrip(k, setup.trip); t = { seeded: false }; }
      if (!t) throw { m: '암호가 맞지 않습니다.' };
      if (setup && !t.seeded) await S.seedTrip(k, setup.items);
      if (setup) { ls.set('link', link); showLink(); }
      key = k; wantName = name; start();
    } catch (x) { console.error(x); er.textContent = x.m || (!navigator.onLine || x.code === 'unavailable' ? '처음 들어올 때는 인터넷이 필요합니다.' : x.code === 'permission-denied' ? '저장소 규칙이 아직 설정되지 않았습니다.' : '들어가지 못했습니다. 잠시 뒤 다시 해주세요.'); bt.disabled = false; bt.textContent = lab; }
  };
}
function start() {
  stop?.();
  stop = S.watch(key, (t, it, m) => {
    trip = t; items = it; meta = m; if (!members().length) return;
    if (!me) { const x = findMe(wantName || ''); if (!x) { stop?.(); stop = null; trip = null; return enter('함께 가는 네 분의 이름 중 하나를 넣어주세요.'); } me = x.id; ls.set('key', key); ls.set('me', me); }
    document.body.className = ''; render();
  }, e => { console.error(e); if (e.code === 'gone' || e.code === 'permission-denied') A.logout(); });
}
addEventListener('hashchange', () => { if (/^#(setup|t)=/.test(location.hash)) location.reload(); });
addEventListener('online', bar); addEventListener('offline', bar);
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
(async () => {
  if (DEMO) { S.init(DEMO); key = 'demo'; me = DEMO.me; return start(); }
  if (!window.FIREBASE_CONFIG?.projectId) return enter('아직 준비 중입니다. 저장소 연결이 필요합니다.');
  S.init(window.FIREBASE_CONFIG);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  const h = location.hash.match(/^#setup=([\w-]+)$/);
  if (h) { try { return enter('', await openSeed(h[1])); } catch (e) { console.error(e); return enter('처음 만들기 주소가 올바르지 않습니다.'); } }
  const t = location.hash.match(/^#t=([\w-]+)$/); if (t) ls.set('link', t[1]); showLink();
  key = ls.get('key'); me = ls.get('me'); key && me ? start() : enter();
})();

import * as S from 'STORE';
import { settle, toKRW, evalSum, hangul } from './calc.js';
const DEMO = window.DEMO_SEED;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const ls = { get(k) { try { return localStorage.getItem('fk_' + k); } catch { return null; } }, set(k, v) { try { v === null ? localStorage.removeItem('fk_' + k) : localStorage.setItem('fk_' + k, v); } catch {} } };
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
// 여행 문서의 주소(64자). 단톡방 주소에 그대로 들어 있고, 이 값을 모르면 열 수 없다.
const newKey = () => hex(crypto.getRandomValues(new Uint8Array(32)).buffer);
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function openSeed(k) {
  const d = unb64((await (await fetch('seed.txt?v=20', { cache: 'no-store' })).text()).trim());
  const key = await crypto.subtle.importKey('raw', unb64(k), 'AES-GCM', false, ['decrypt']);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: d.slice(0, 12) }, key, d.slice(12))));
}

let key = null, trip = null, items = [], meta = {}, tab = 'home', day = null, area = 'all', cur = ls.get('cur') || 'JPY';
const of = t => items.filter(x => x.type === t);
const byId = id => items.find(x => x.id === id);
const members = () => of('member').sort((a, b) => a.ord - b.ord);
const nm = id => Array.isArray(id) ? id.map(byId).filter(Boolean).map(m => m.name).join(', ') || '담당 미정' : id === 'all' ? '모두' : id === 'pool' ? '공금' : byId(id)?.name || '담당 미정';
const now9 = () => new Date(Date.now() + 9 * 36e5).toISOString();
const today = () => window.DEMO_TODAY || now9().slice(0, 10);
const addDay = (d, n) => new Date(Date.parse(d + 'T00:00Z') + n * 864e5).toISOString().slice(0, 10);
const diff = (a, b) => Math.round((Date.parse(a + 'T00:00Z') - Date.parse(b + 'T00:00Z')) / 864e5);
const dLabel = d => { const x = new Date(d + 'T00:00Z'); return { d: x.getUTCDate(), m: x.getUTCMonth() + 1, w: '일월화수목금토'[x.getUTCDay()] }; };
const money = (won, r) => cur === 'KRW' ? Math.round(won).toLocaleString('ko-KR') + '원' : Math.round(won * 100 / (r || eff || rate())).toLocaleString('ko-KR') + '엔';
const raw = e => e.amount.toLocaleString('ko-KR') + (e.cur === 'KRW' ? '원' : '엔');
const rate = () => byId('settings')?.rate || 900;
let eff = 0, poolRate = 0;
const rateNote = () => { const s = byId('settings') || {}; if (s.auto === false) return '직접 정한 환율'; if (!s.at) return '임시 환율'; const d = dLabel(new Date(s.at + 9 * 36e5).toISOString().slice(0, 10)); return `${d.m}월 ${d.d}일 환율`; };
const mapUrl = (q, drive) => drive ? 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' + encodeURIComponent(q) : 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
const safeUrl = u => /^https?:\/\//i.test(u || '') ? u : '';
let toastT; function toast(m, act) {
  const t = $('#toast'); t.textContent = m; clearTimeout(toastT); const off = () => t.classList.remove('on');
  if (act) { const b = document.createElement('button'); b.textContent = act[0]; b.onclick = () => { off(); act[1](); }; t.append(b); }
  t.classList.add('on'); toastT = setTimeout(off, act ? 8000 : 2600);
}
const fail = e => { console.error(e); toast(e?.code === 'permission-denied' ? '저장 권한이 없습니다. 다시 들어와 주세요.' : '저장하지 못했습니다. 잠시 뒤 다시 해주세요.'); };
const add = d => S.add(key, d).catch(fail), upd = (id, p) => S.update(key, id, p).catch(fail), del = (id, more = []) => {
  const old = [byId(id), ...more].map(({ id, ...d }) => [id, d]); old.forEach(([i]) => S.remove(key, i).catch(fail));
  toast('지웠습니다.', ['되돌리기', () => { old.forEach(([i, d]) => S.restore(key, i, d).catch(fail)); toast('되돌렸습니다.'); }]);
};

/* ---------- 환율 ---------- */
// 하루 한 번 갱신되는 공개 환율. 가져온 값은 여행 문서에 저장해 네 사람이 같은 환율을 본다.
let lastTry = 0;
async function getRate() {
  try {
    const j = await (await fetch('https://open.er-api.com/v6/latest/JPY', { cache: 'no-store' })).json(), r = Math.round(j.rates.KRW * 1e4) / 100;
    return j.result === 'success' && r > 300 && r < 3000 ? { rate: r, at: j.time_last_update_unix * 1000 } : null;
  } catch { return null; }
}
async function syncRate() {
  const s = byId('settings');
  if (!s || meta.cached || s.auto === false || Date.now() - (s.at || 0) < 864e5 || Date.now() - lastTry < 18e5) return;
  lastTry = Date.now();
  const q = await getRate(), n = byId('settings'); if (!q || !n || n.auto === false || n.at >= q.at) return;
  upd('settings', q); setRates(q.rate, x => !x.rate);
}
const setRates = (r, f) => [...of('expense'), ...of('paid'), ...of('fund')].filter(f).forEach(x => upd(x.id, { rate: r }));

/* ---------- 날씨 ---------- */
// 예보는 16일 뒤까지만 나온다. 여행 날짜가 그 안에 들어오면 날짜 칸에 보인다.
let wx = null, wxTry = 0;
const WX = c => c < 2 ? '맑음' : c === 2 ? '구름' : c === 3 ? '흐림' : c < 50 ? '안개' : c < 60 ? '이슬비' : c < 70 ? '비' : c < 80 ? '눈' : c < 83 ? '소나기' : c < 90 ? '눈' : '번개';
async function syncWx() {
  if (!wx) try { wx = JSON.parse(ls.get('wx')); } catch {}
  if (diff(trip.start, today()) > 15 || today() > trip.end || Date.now() - (wx?.t || 0) < 216e5 || Date.now() - wxTry < 6e5) return;
  wxTry = Date.now();
  try {
    const d = (await (await fetch('https://api.open-meteo.com/v1/forecast?latitude=33.59&longitude=130.40&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FTokyo&forecast_days=16')).json()).daily, o = {};
    d.time.forEach((x, i) => { if (d.weather_code[i] !== null) o[x] = [d.weather_code[i], Math.round(d.temperature_2m_max[i]), Math.round(d.temperature_2m_min[i]), d.precipitation_probability_max[i]]; });
    wx = { t: Date.now(), d: o }; ls.set('wx', JSON.stringify(wx)); render();
  } catch (e) { console.error(e); }
}

/* ---------- 화면 ---------- */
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
  const wd = i => wx?.d?.[addDay(trip.start, i)], w = wd(day);
  const sched = `<section><div class="sb h2r"><h2>일정</h2><button class="txt" data-a="evAdd">추가</button></div><div class="days" role="group" aria-label="날짜">${Array.from({ length: len + 1 }, (_, i) => { const d = dLabel(addDay(trip.start, i)); return `<button data-a="day" data-id="${i}" aria-pressed="${i === day}"><b>${d.d}</b>${d.w}${wd(i) ? `<small>${WX(wd(i)[0])}</small>` : ''}</button>`; }).join('')}</div>${w ? `<p class="wx">시내 ${WX(w[0])}, ${w[2]}~${w[1]}도${w[3] == null ? '' : `, 비나 눈 올 확률 ${w[3]}%`} <a target="_blank" rel="noopener" href="https://open-meteo.com/">Open-Meteo</a></p>` : ''}
  <div class="tl">${ev.map(e => `<div class="tr" data-k="${e.id}"><button class="tb" data-a="evEdit" data-id="${e.id}"><span class="tm">${esc(e.time || '미정')}</span><i class="st"></i><span class="tt">${esc(e.title)}${e.memo ? `<small>${esc(e.memo)}</small>` : ''}</span></button>${e.map ? `<a target="_blank" rel="noopener" href="${esc(mapUrl(e.map, 0))}">지도</a>` : ''}</div>`).join('') || '<p class="emp">아직 비어 있습니다. 가고 싶은 곳에서 골라 넣거나 직접 추가하세요.</p>'}</div></section>`;
  return `<header class="hd"><div><h1>${esc(trip.title)}</h1><div class="sub">${a.m}월 ${a.d}일(${a.w}) – ${b.d}일(${b.w}), ${members().length}명</div></div><div class="dd">${n > 0 ? 'D-' + n : dur ? cd + 1 + '일째' : ''}</div></header>${top}${dur || (n > 0 && !left) ? sched + (left ? todos : '') : n > 0 ? todos + sched : sched}`;
}
const ck = (a, x, on, right, edit = 1) => `<div class="ck" data-k="${x.id}"><label><input type="checkbox" data-a="${a}Chk" data-id="${x.id}" ${on ? 'checked' : ''}><span>${esc(x.text)}</span></label>${edit ? `<button class="who" data-a="${a}Edit" data-id="${x.id}" aria-label="${esc(x.text)} 고치기">${esc(right)}</button>` : ''}</div>`;

// 네 사람 이름을 눌러 켜고 끄는 줄
const names = (id, map, act, label) => `<div class="nms" role="group" aria-label="${esc(label)}">${members().map(m => `<button data-a="${act}" data-id="${id}|${m.id}" aria-pressed="${!!map?.[m.id]}">${esc(m.name)}</button>`).join('')}</div>`;

/* ---------- 사진 ---------- */
// 사진은 휴대폰에서 작게 줄여(긴 쪽 1080, 200KB 안쪽) 항목 하나로 저장한다. 문서 하나는 1MB를 넘을 수 없다.
const PMAX = 4, JPG = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/, urls = new Map();
const photos = id => of('photo').filter(x => x.place === id && picUrl(x)).sort((a, b) => a.at - b.at);
function toUrl(data) {
  if (typeof data !== 'string' || !JPG.test(data)) return '';
  const b = atob(data.slice(23)), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
  return URL.createObjectURL(new Blob([a], { type: 'image/jpeg' }));
}
const picUrl = x => { if (!urls.has(x.id)) urls.set(x.id, toUrl(x.data)); return urls.get(x.id); };
async function shrink(file) {
  const u = URL.createObjectURL(file), im = new Image();
  try {
    await new Promise((ok, no) => { im.onload = ok; im.onerror = no; im.src = u; });
    const w = im.naturalWidth, h = im.naturalHeight, c = document.createElement('canvas'), g = c.getContext('2d');
    for (const [max, q] of [[1080, .75], [1080, .6], [900, .55], [700, .5]]) {
      const k = Math.min(1, max / Math.max(w, h)); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
      const d = c.toDataURL('image/jpeg', q); if (!JPG.test(d)) break; if (d.length <= 270000 || max === 700) return d;
    }
    throw 0;
  } finally { URL.revokeObjectURL(u); }
}
// 입력 창의 사진 칸. 저장을 눌러야 실제로 올라가거나 지워진다.
let PH = null;
const phHtml = () => { const l = [...PH.old.filter(x => !PH.del.has(x.id)).map(x => [x.id, picUrl(x)]), ...PH.add.map((x, i) => [i, x.url])];
  return l.map(([k, u]) => `<div class="phx"><img alt="" src="${u}"><button type="button" data-ph="${k}" aria-label="사진 빼기">×</button></div>`).join('') + (PH.busy ? '<p class="s13">사진을 줄이는 중입니다.</p>' : l.length < PMAX ? '<label class="pha"><input type="file" id="phf" accept="image/*" multiple><span>사진 추가</span></label>' : ''); };
const phShow = () => { const e = $('#dlg .phs'); if (e && PH) e.innerHTML = phHtml(); };
$('#dlg').addEventListener('change', async e => {
  if (e.target.id !== 'phf' || !PH) return; const me = PH, room = PMAX - (me.old.length - me.del.size) - me.add.length, l = [...e.target.files]; let no = 0;
  me.busy = true; phShow();
  for (const f of l.slice(0, room)) try { const d = await shrink(f); me.add.push({ data: d, url: toUrl(d) }); } catch { no++; }
  me.busy = false; if (PH !== me) return; phShow();
  bad(no ? '열 수 없는 사진이 있어 뺐습니다.' : l.length > room ? `사진은 ${PMAX}장까지 넣을 수 있습니다.` : '');
});
$('#dlg').addEventListener('click', e => { const b = e.target.closest('[data-ph]'); if (!b || !PH) return; const k = b.dataset.ph; PH.old.some(x => x.id === k) ? PH.del.add(k) : PH.add.splice(Number(k), 1); phShow(); });
const phSave = (me, place) => { me.del.forEach(id => S.remove(key, id).catch(fail)); me.add.forEach((x, i) => add({ type: 'photo', place, data: x.data, at: Date.now() + i })); };
const newId = () => 'p' + [...crypto.getRandomValues(new Uint8Array(10))].map(b => b.toString(16).padStart(2, '0')).join('');
function viewer(v) {
  const [id, n] = v.split('|'), p = byId(id), l = photos(id); if (!p) return;
  F = { fields: [], save() {} };
  $('#dlg').innerHTML = `<form><h2 tabindex="-1" autofocus>${esc(p.name)}</h2>${l.length ? `<div class="view">${l.map((x, i) => `<img alt="${esc(p.name)} 사진 ${i + 1}" src="${picUrl(x)}">`).join('')}</div>${l.length > 1 ? `<p class="note ctr">사진 ${l.length}장, 옆으로 넘겨 보세요.</p>` : ''}` : ''}${p.memo ? `<p class="mf">${esc(p.memo)}</p>` : ''}<button class="sec" type="button" data-f="x">닫기</button></form>`;
  lock(); fit(); $('#dlg').showModal(); $('#dlg').scrollTop = 0; const w = $('#dlg .view'); if (w) w.scrollLeft = w.clientWidth * Number(n);
}
const KINDS = ['맛집', '카페', '볼거리', '쇼핑'];
let kind = 'all';
function vPlaces() {
  const at = p => of('event').filter(e => e.place === p.id).sort((a, b) => a.day - b.day || ((a.time || '99') < (b.time || '99') ? -1 : 1))[0];
  const l = of('place').filter(p => (area === 'all' || p.area === area) && (kind === 'all' || p.kind === kind)).map(p => ({ p, e: at(p) }));
  const wait = l.filter(x => !x.e).sort((a, b) => a.p.at - b.p.at), done = l.filter(x => x.e).sort((a, b) => a.e.day - b.e.day || ((a.e.time || '99') < (b.e.time || '99') ? -1 : 1));
  const row = ({ p, e }) => {
    const ph = photos(p.id), more = p.memo || ph.length ? `<div class="pd">${ph.length ? `<div class="ths">${ph.map((x, i) => `<button data-a="pic" data-id="${p.id}|${i}" aria-label="${esc(p.name)} 사진 ${i + 1} 크게 보기"><img alt="" src="${picUrl(x)}"></button>`).join('')}</div>` : ''}${p.memo ? `<button class="mm" data-a="pic" data-id="${p.id}|0">${esc(p.memo)}</button>` : ''}</div>` : '';
    const u = safeUrl(p.url), out = p.area === 'out', d = e && dLabel(addDay(trip.start, e.day));
    return `<div class="plw" data-k="${p.id}"><div class="plr"><button class="pn" data-a="${e ? 'evEdit' : 'plPut'}" data-id="${e ? e.id : p.id}"><i class="${e ? 'on' : 'plus'}"></i><span><b>${esc(p.name)}</b><small>${e ? `${d.d}일(${d.w})${e.time ? ' ' + esc(e.time) : ''}` : (p.kind ? esc(p.kind) + ', ' : '') + (out ? '근교' : '시내')}</small></span></button>${u ? `<a target="_blank" rel="noopener" href="${esc(u)}">링크</a>` : ''}<a target="_blank" rel="noopener" href="${esc(mapUrl(p.name + ' 후쿠오카', out))}">${out ? '길찾기' : '지도'}</a><button class="who" data-a="plEdit" data-id="${p.id}" aria-label="${esc(p.name)} 고치기">고치기</button></div>${more}</div>`;
  };
  return head('가고 싶은 곳', 'plAdd', '장소 추가') + `<div class="chips" role="group" aria-label="지역">${[['all', '전체'], ['city', '시내'], ['out', '근교']].map(([k, t]) => `<button data-a="area" data-id="${k}" aria-pressed="${k === area}">${t}</button>`).join('')}</div>`
    + `<div class="chips kd" role="group" aria-label="종류">${['all', ...KINDS].map(k => `<button data-a="kind" data-id="${k}" aria-pressed="${k === kind}">${k === 'all' ? '모든 종류' : k}</button>`).join('')}</div>`
    + (!l.length && of('place').length ? '<p class="emp big">여기에 맞는 곳이 없습니다.</p>' : l.length ? `<section><h2>아직 안 정한 곳</h2><div class="card">${wait.map(row).join('') || '<p class="emp">모두 일정에 넣었습니다.</p>'}</div>${wait.length ? '<p class="note">장소를 누르면 일정에 넣을 수 있습니다.</p>' : ''}</section>${done.length ? `<section><h2>일정에 넣은 곳</h2><div class="card">${done.map(row).join('')}</div><p class="note">누르면 날짜와 시간을 바꿀 수 있습니다.</p></section>` : ''}`
      : '<p class="emp big">가고 싶은 맛집이나 명소를 올려보세요. 올린 장소를 누르면 날짜를 골라 일정에 넣을 수 있습니다.</p>');
}

const CATS = ['식비', '교통', '렌트', '숙소·항공', '쇼핑', '기타'];
const result = () => { const r = settle(members().map(m => m.id), of('expense'), of('paid'), rate(), of('fund'), !!byId('settings')?.fundDone); eff = r.eff; poolRate = r.poolRate; return r; };
const outRate = (a, b) => a === 'pool' || b === 'pool' ? poolRate : eff;
/* 나만 보는 돈: 이 기기의 저장 공간에만 둔다. S(서버)로 보내지 않는다. */
let mv = ls.get('mv') || 'all';
const mine = () => { try { return JSON.parse(ls.get('mine')) || []; } catch { return []; } };
const setMine = l => { const t = JSON.stringify(l); ls.set('mine', t); if (ls.get('mine') !== t) toast('이 휴대폰에 저장하지 못했습니다. 저장 공간이나 비공개 모드를 확인해 주세요.'); render(); };
const kst = t => dLabel(new Date(t + 9 * 36e5).toISOString().slice(0, 10));
const both = (won, yen) => cur === 'KRW' ? Math.round(won).toLocaleString('ko-KR') + '원' : Math.round(yen).toLocaleString('ko-KR') + '엔';
function mySum() {
  const l = mine().sort((a, b) => b.at - a.at), r = result(), me = members().find(m => m.id === ls.get('me')), sw = me ? r.spent[me.id] : 0, sy = sw * 100 / r.eff;
  const w = l.reduce((s, e) => s + toKRW(e.amount, e.cur, e.rate), 0), y = l.reduce((s, e) => s + (e.cur === 'KRW' ? e.amount * 100 / e.rate : e.amount), 0);
  return { l, me, own: both(w, y), share: both(sw, sy), all: both(w + sw, y + sy) };
}
const mvBar = () => `<div class="chips" role="group" aria-label="볼 돈">${[['all', '함께'], ['me', '나만']].map(([k, t]) => `<button data-a="mv" data-id="${k}" aria-pressed="${k === mv}">${t}</button>`).join('')}<button class="cv" data-a="conv">환율 계산</button></div>`;
function vMine() {
  const s = mySum();
  return head('정산', 'mnAdd', '내 돈 적기') + mvBar() + `<section class="blue"><div class="sb s14"><span>${s.me ? '이번 여행에 내가 쓴 돈' : '내가 따로 쓴 돈'}</span><button class="cur" data-a="cur">${cur === 'JPY' ? '원화로 보기' : '엔화로 보기'}</button></div><div class="big" id="sum" data-n="${parseInt(s.all.replace(/,/g, ''))}">${s.all}</div>${s.me ? `<div class="sb s14"><span>따로 쓴 돈</span><b>${s.own}</b></div><div class="sb s14"><span>함께 쓴 돈 중 내 몫</span><b>${s.share}</b></div>` : ''}</section>
  <section><h2>내 이름</h2><div class="nms" role="group" aria-label="내 이름">${members().map(m => `<button data-a="me" data-id="${m.id}" aria-pressed="${m.id === s.me?.id}">${esc(m.name)}</button>`).join('')}</div><p class="note">고르면 함께 쓴 돈 중 내 몫도 더해서 보여줍니다.</p></section>
  <section><div class="sb h2r"><h2>따로 쓴 돈</h2>${s.l.length ? '<button class="txt" data-a="mnCopy">글로 복사</button>' : ''}</div><div class="card">${s.l.map(e => { const d = kst(e.at); return `<button class="ex" data-k="${e.id}" data-a="mnEdit" data-id="${e.id}"><span><b>${esc(e.title)}</b><small>${d.m}월 ${d.d}일, ${esc(e.cat)}</small></span><b>${raw(e)}</b></button>`; }).join('') || '<p class="emp">기념품이나 간식처럼 혼자 쓴 돈을 적어보세요.</p>'}</div><p class="note">이 휴대폰에만 저장되고 친구에게는 보이지 않습니다. 브라우저 기록을 지우면 함께 사라지니, 가끔 글로 복사해 두세요. 늘 같은 앱에서 열어야 이어집니다.</p></section>`;
}
// 쓴 날짜: 오늘이면 지금 시각, 다른 날이면 그날 낮으로 저장한다.
const kday = t => new Date(t + 9 * 36e5).toISOString().slice(0, 10);
const dateF = { k: 'date', l: '쓴 날짜', t: 'date', get def() { return kday(Date.now()); }, r: 1 };
const dated = ({ date, ...r }) => date ? { ...r, at: date === kday(Date.now()) ? Date.now() : Date.parse(date + 'T12:00:00+09:00') + Date.now() % 36e5 } : r;
const withDate = e => ({ ...e, date: kday(e.at) });
const mnF = () => [{ k: 'title', l: '어디에 썼나요', r: 1 }, { k: 'amount', l: '금액', t: 'number' }, { k: 'cur', l: '통화', t: 'pick', def: 'JPY', o: [['JPY', '엔'], ['KRW', '원']] }, dateF, { k: 'cat', l: '분류', t: 'pick', def: '쇼핑', o: CATS.map(c => [c, c]) }];
// 접어 두는 기록 (보낸 돈, 걷은 돈)
const opened = {};
const fold = (k, t, n, rows) => n ? `<button class="full fold" data-a="fold" data-id="${k}" aria-expanded="${!!opened[k]}">${t} ${n}건</button>${opened[k] ? rows : ''}` : '';
const dl = t => { const d = kst(t); return `${d.m}월 ${d.d}일`; };
// 쓴 돈을 적은 날짜별로 묶는다. 그날 통화가 하나면 그 통화로, 섞였으면 보고 있는 통화로 합계를 보여준다.
function byDay(ex, row, conv) {
  const g = new Map(); for (const e of ex) { const k = dl(e.at) + `(${kst(e.at).w})`; g.has(k) ? g.get(k).push(e) : g.set(k, [e]); }
  return [...g].map(([k, l]) => `<div class="sb dh"><span>${k}</span><span>${l.every(e => e.cur === l[0].cur) ? raw({ cur: l[0].cur, amount: l.reduce((s, e) => s + e.amount, 0) }) : money(l.reduce((s, e) => s + conv(e), 0))}</span></div><div class="card">${l.map(row).join('')}</div>`).join('');
}
const exRate = e => e.payer === 'pool' || e.back ? poolRate : e.rate || rate();
function vMoney() {
  if (mv === 'me') return vMine();
  const ex = of('expense').sort((a, b) => b.at - a.at), pd = of('paid').sort((a, b) => b.at - a.at), ms = members();
  const fd = of('fund').sort((a, b) => b.at - a.at), fin = !!byId('settings')?.fundDone, r = result();
  const car = ex.filter(e => e.cat === '렌트').reduce((s, e) => s + toKRW(e.amount, e.cur, exRate(e)), 0);
  const conv = e => toKRW(e.amount, e.cur, exRate(e));
  const sent = `${pd.map(p => `<button class="ex" data-k="${p.id}" data-a="paidDel" data-id="${p.id}"><span><b>${esc(nm(p.from))} → ${esc(nm(p.to))}</b><small>${dl(p.at)}</small></span><b>${raw(p)}</b></button>`).join('')}`, got = `${fd.map(f => `<button class="ex" data-k="${f.id}" data-a="fundEdit" data-id="${f.id}"><span><b>${dl(f.at)}</b><small>${f.who.length === ms.length ? '모두' : f.who.map(x => esc(nm(x))).join('·')}, 한 사람 ${raw(f)}</small></span><b>${raw({ ...f, amount: f.amount * f.who.length })}</b></button>`).join('')}`;
  const lack = r.left < -10, pool = fd.length || r.used ? `<section><h2>공금</h2><div class="card"><div class="rw"><span>${lack ? '모자란 돈' : '남은 돈'}</span><b class="pl-n">${money(Math.abs(r.left), poolRate)}</b></div><div class="rw"><span>걷은 돈</span><b>${money(r.won, poolRate)}</b></div><div class="rw"><span>공금으로 쓴 돈</span><b>${money(r.used, poolRate)}</b></div>${r.pend ? `<div class="rw"><span>이 중 아직 안 돌려준 돈</span><b>${money(r.pend, poolRate)}</b></div>` : ''}<button class="full" data-a="fundAdd">더 걷기</button>${r.left > 10 || fin ? `<button class="full" data-a="fundEnd">${fin ? '아직 쓰는 중으로 되돌리기' : '다 썼으면 남은 돈 나누기'}</button>` : ''}${fold('fund', '걷은 기록', fd.length, got)}</div></section>` : '';
  return head('정산', 'exAdd', '쓴 돈 적기') + mvBar() + `<section class="blue"><div class="sb s14"><span>모두 쓴 돈</span><button class="cur" data-a="cur">${cur === 'JPY' ? '원화로 보기' : '엔화로 보기'}</button></div><div class="big" id="sum" data-n="${parseInt(money(r.total).replace(/,/g, ''))}">${money(r.total)}</div><div class="sb s14"><span>${car ? '이 중 렌트 ' + money(car) : ''}</span><button class="cur" data-a="rate">100엔 = ${rate().toLocaleString('ko-KR')}원</button></div><div class="s13 rn">${rateNote()}</div></section>
  ${pool}<section><div class="sb h2r"><h2>보낼 돈</h2>${r.out.length ? '<button class="txt" data-a="share">단톡방용 복사</button>' : ''}</div><div class="card">${r.out.map(o => `<div class="pay" data-k="${o.from}${o.to}"><b>${esc(nm(o.from))}</b><i class="bar"></i><i class="dot y"></i><b class="g">${esc(nm(o.to))}</b><span>${money(o.won, outRate(o.from, o.to))}</span><button class="txt" data-a="paid" data-id="${o.from}|${o.to}|${Math.round(o.won)}">보냄</button></div>`).join('') || '<p class="emp">지금은 보낼 돈이 없습니다.</p>'}${fold('paid', '보낸 기록', pd.length, sent)}</div></section>${pool ? '' : '<section><h2>공금</h2><div class="card"><p class="emp">돈을 미리 걷어서 함께 쓰려면 여기에 적어두세요.</p><button class="full" data-a="fundAdd">공금 걷기</button></div></section>'}
  <section><h2>한 사람이 쓴 돈</h2><div class="card">${ms.map(m => `<div class="rw"><span>${esc(m.name)}</span><b>${money(r.spent[m.id])}</b></div>`).join('')}</div></section>
  <section><h2>쓴 돈 목록</h2>${ex.length ? byDay(ex, e => `<button class="ex" data-k="${e.id}" data-a="exEdit" data-id="${e.id}"><span><b>${esc(e.title)}</b><small>${esc(nm(e.payer))} 냄${e.back && e.payer !== 'pool' ? ' (공금에서 돌려받음)' : ''}, ${esc(e.cat)}${e.share.length < ms.length ? ', ' + e.share.map(x => esc(nm(x))).join('·') + '만' : ''}</small></span><b>${raw(e)}</b></button>`, conv) : '<div class="card"><p class="emp">항공·숙소비처럼 이미 낸 돈부터 적어보세요.</p></div>'}<p class="note">엔으로 쓴 돈은 적은 날의 환율로 계산해서, 나중에 환율이 바뀌어도 정산이 달라지지 않습니다. 환율 출처 <a target="_blank" rel="noopener" href="https://www.exchangerate-api.com">Exchange Rate API</a></p></section>`;
}
function vPack() {
  const sh = of('pack').sort((a, b) => a.ord - b.ord), my = of('my').sort((a, b) => a.ord - b.ord);
  return head('준비물') + `<section><div class="sb h2r"><h2>함께 챙길 것</h2><button class="txt" data-a="packAdd">추가</button></div><div class="card">${sh.map(x => ck('pack', x, x.done, nm(x.who))).join('') || '<p class="emp">함께 챙길 것이 없습니다.</p>'}</div></section><section><div class="sb h2r"><h2>각자 챙길 것</h2><button class="txt" data-a="myAdd">추가</button></div><div class="card">${my.map(x => `<div class="each" data-k="${x.id}"><button class="et" data-a="myEdit" data-id="${x.id}">${esc(x.text)}</button>${names(x.id, x.chk, 'myChk', x.text)}</div>`).join('') || '<p class="emp">각자 챙길 것이 없습니다.</p>'}</div><p class="note">챙긴 사람이 자기 이름을 누르면 됩니다.</p></section>`;
}
function vBook() {
  const h = byId('hotel') || {}, c = byId('car') || {}, f = ['fly1', 'fly2'].map(byId).filter(Boolean), bk = of('booking').sort((a, b) => a.at - b.at);
  return head('예약·렌트', 'bkAdd', '예약 추가') + `<section class="card ho"><div class="sb"><h2>${esc(h.name)}</h2><button class="txt" data-a="hoEdit">고치기</button></div><p>${esc(h.addr)}</p><div class="sb s14"><span><b>${esc(h.in)}</b> 체크인</span><span><b>${esc(h.out)}</b> 체크아웃</span></div>${h.memo ? `<p>${esc(h.memo)}</p>` : ''}<div class="two"><button data-a="copy">주소 복사</button><a target="_blank" rel="noopener" href="${esc(mapUrl(h.map || h.name || ''))}">지도 열기</a></div></section>
  <section><h2>항공</h2><div class="card">${f.map(x => `<button class="ex" data-a="flyEdit" data-id="${x.id}"><span><b>${esc(x.date)} ${esc(x.from)} 출발</b><small>${esc(x.air)}</small></span><b>${esc(x.dep)} – ${esc(x.arr)}</b></button>`).join('')}</div></section>
  <section><div class="sb h2r"><h2>렌터카</h2><span class="badge ${c.ok ? 'ok' : ''}">${c.ok ? '예약 완료' : '예약 전'}</span></div><div class="card">${[['빌릴 때', c.pick], ['돌려줄 때', c.drop], ['장소', c.place], ['운전자', c.driver], ['차, 업체', c.co], ['메모', c.memo]].filter((x, i) => i < 4 || x[1]).map(([a, b]) => `<div class="rw"><span>${a}</span><b class="${b ? '' : 'no'}">${esc(b || '미정')}</b></div>`).join('')}${c.place ? `<a class="full" target="_blank" rel="noopener" href="${esc(mapUrl(c.place))}">렌터카 장소 지도</a>` : ''}<button class="full" data-a="carEdit">예약 내용 적기</button></div></section>
  ${bk.length ? `<section><h2>다른 예약</h2><div class="card">${bk.map(b => `<button class="ex" data-k="${b.id}" data-a="bkEdit" data-id="${b.id}"><span><b>${esc(b.title)}</b><small>${esc(b.memo || '')}</small></span><b>${esc(b.when || '')}</b></button>`).join('')}</div></section>` : ''}
  <section class="sos"><b>급할 때</b><span>경찰 <a href="tel:110">110</a></span><span>구급차, 화재 <a href="tel:119">119</a></span></section><p class="note">여권 번호와 예약 QR은 올리지 마세요.</p>
  <section><h2>화면 색</h2><div class="nms th" role="group" aria-label="화면 색">${[['light', '밝게'], ['dark', '어둡게']].map(([k, t]) => `<button data-a="theme" data-id="${k}" aria-pressed="${k === (ls.get('theme') === 'dark' ? 'dark' : 'light')}">${t}</button>`).join('')}</div><p class="note">이 휴대폰에만 적용됩니다.</p></section>
  <section><h2>백업</h2><div class="card"><button class="full" data-a="bkup">백업 파일 저장</button><button class="full" data-a="rest">백업에서 되살리기</button></div><p class="note">함께 쓰는 내용 전체를 파일로 저장합니다. 되살려도 그 뒤에 새로 적은 것은 지워지지 않습니다. "나만"에 적은 돈은 들어가지 않습니다.</p></section>${DEMO ? '' : '<button class="full out" data-a="invite">단톡방에 보낼 주소 복사</button>'}`;
}
/* ---------- 백업 ---------- */
const TYPES = ['member', 'settings', 'flight', 'hotel', 'car', 'event', 'todo', 'pack', 'my', 'place', 'expense', 'paid', 'fund', 'booking', 'photo'];
const NUM = ['amount', 'rate', 'at', 'ord', 'day'];
// 남이 만든 파일이 섞여 들어와도 화면이 깨지지 않게, 앱이 만든 모양만 받는다.
const okItem = x => x && typeof x === 'object' && /^[\w-]{1,64}$/.test(x.id) && TYPES.includes(x.type) && NUM.every(k => !(k in x) || Number.isFinite(x[k])) && (!['expense', 'paid', 'fund'].includes(x.type) || (x.amount > 0 && x.at > 0)) && (x.type !== 'expense' || Array.isArray(x.share)) && (x.type !== 'fund' || Array.isArray(x.who)) && (x.type !== 'photo' || (typeof x.data === 'string' && x.data.length < 9e5 && JPG.test(x.data)));
async function backup() {
  const d = kday(Date.now()), name = `fukuoka-backup-${d}.txt`, f = new File([JSON.stringify({ app: 'fukuoka-trip', v: 1, at: Date.now(), items })], name, { type: 'text/plain' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [f] })) {
    try { await navigator.share({ files: [f] }); return toast('백업 파일을 내보냈습니다.'); } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
  toast('백업 파일을 저장했습니다.');
}
const same = (a, b) => { const t = v => v && typeof v === 'object' && !Array.isArray(v) ? '{' + Object.keys(v).sort().map(k => k + ':' + t(v[k])).join() + '}' : JSON.stringify(v); return t(a) === t(b); };
function restore() {
  const i = document.createElement('input'); i.type = 'file'; i.id = 'bkfile'; i.hidden = true; document.body.append(i);
  i.oncancel = () => i.remove();
  i.onchange = async () => {
    let j; try { j = JSON.parse(await i.files[0].text()); } catch {} i.remove();
    if (j?.app !== 'fukuoka-trip' || !Array.isArray(j.items) || !j.items.length || j.items.length > 3000 || !j.items.every(okItem)) return toast('이 앱의 백업 파일이 아닙니다.');
    const gone = j.items.filter(x => !byId(x.id)), diffs = j.items.filter(x => byId(x.id) && !same(x, byId(x.id))), d = kst(j.at || 0);
    if (!gone.length && !diffs.length) return toast('지금 내용과 같아서 되살릴 것이 없습니다.');
    form({ title: `${d.m}월 ${d.d}일 백업에서 되살리기`, fields: [{ k: 'how', l: '되살릴 것', t: 'pick', def: gone.length ? 'gone' : 'all', o: [...(gone.length ? [['gone', `지워진 것만 (${gone.length}건)`]] : []), ...(diffs.length ? [['all', gone.length ? `지워진 것 ${gone.length}건, 바뀐 것 ${diffs.length}건 모두` : `바뀐 것 (${diffs.length}건)`]] : [])] }], ok: '되살리기', save: r => {
      const l = r.how === 'all' ? [...gone, ...diffs] : gone;
      l.forEach(({ id, ...x }) => S.restore(key, id, x).catch(fail)); toast(`${l.length}건을 되살렸습니다.`);
    } });
  };
  i.click();
}
const TABS = [['home', '홈·일정', vHome], ['places', '가고 싶은 곳', vPlaces], ['money', '정산', vMoney], ['pack', '준비물', vPack], ['book', '예약·렌트', vBook]];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const EASE = 'cubic-bezier(.2,.7,.2,1)';
let html = '', pop = '', sum = 0, sumT = 0;
// how: 'l'·'r' 탭을 옮길 때의 방향, 'dl'·'dr' 날짜를 옮길 때의 방향, 없으면 내용만 바뀐 것
function render(how) {
  if (!trip) return;
  const m = $('#main'), i = TABS.findIndex(t => t[0] === tab), h = TABS[i][2](), n = $('#nav');
  if (!n.children.length) n.innerHTML = TABS.map(([k, t]) => `<button data-a="tab" data-id="${k}">${t}</button>`).join('');
  [...n.children].forEach((b, j) => j === i ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  n.style.setProperty('--i', i); bar();
  if (h === html && !how) return;
  const move = !how && html && !calm.matches, was = new Map(move ? [...m.querySelectorAll('[data-k]')].map(e => [e.dataset.k, e.getBoundingClientRect().top]) : []);
  html = h; m.className = how ? 'go ' + how : ''; m.innerHTML = h;
  if (move) for (const e of m.querySelectorAll('[data-k]')) {
    const o = was.get(e.dataset.k), d = o - e.getBoundingClientRect().top;
    if (o === undefined) e.animate([{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: EASE });
    else if (Math.abs(d) > 1) e.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 320, easing: EASE });
  }
  if (pop && !how) { m.querySelector(pop)?.closest('.ck, button')?.classList.add('pop'); pop = ''; }
  count(how === 'l' || how === 'r');
}
// 모두 쓴 돈의 숫자가 올라가는 효과
function count(fresh) {
  cancelAnimationFrame(sumT); const e = $('#sum'); if (!e) return;
  const to = Number(e.dataset.n), from = fresh ? 0 : sum, end = e.textContent, unit = end.slice(-1); sum = to;
  if (from === to || calm.matches || document.hidden) return;
  const t0 = performance.now(), step = t => {
    if (performance.now() - t0 > 700) { e.textContent = end; return; }
    const p = Math.min(1, Math.max(0, (t - t0) / 600)), v = from + (to - from) * (1 - (1 - p) ** 3);
    e.textContent = p < 1 ? Math.round(v).toLocaleString('ko-KR') + unit : end; if (p < 1) sumT = requestAnimationFrame(step);
  };
  sumT = requestAnimationFrame(step);
  // 화면 갱신이 멈추는 기기에서도 마지막 값은 반드시 보이게 한다.
  setTimeout(() => { if (e.isConnected) { e.textContent = end; } }, 750);
}
function bar() { const off = !navigator.onLine; $('#net').hidden = !(off && trip); $('#net').textContent = meta.pending ? '인터넷이 끊겼습니다. 고친 내용은 연결되면 올라갑니다.' : '인터넷이 끊겼습니다. 마지막으로 본 내용입니다.'; }

/* ---------- 입력 창 ---------- */
// 금액 칸: 치는 동안 천 단위 쉼표를 찍고, 커서는 치던 숫자 옆에 그대로 둔다.
const digits = t => { const [a, ...b] = t.replace(/[０-９．]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/[^\d.]/g, '').split('.'); return a.replace(/^0+(?=\d)/, '').slice(0, 12) + (b.length ? '.' + b.join('').slice(0, 4) : ''); };
const comma = t => { const [a, b] = digits(t).split('.'); return a.replace(/\B(?=(\d{3})+$)/g, ',') + (b === undefined ? '' : '.' + b); };
$('#dlg').addEventListener('input', e => {
  const i = e.target; if (!i.matches('[data-num]') || e.isComposing) return;
  let v = i.value, at = i.selectionStart ?? v.length; const old = i.dataset.old ?? '';
  // 쉼표만 지워졌으면 그 앞의 숫자를 지운다.
  if (e.inputType === 'deleteContentBackward' && digits(v) === digits(old) && v.length < old.length && at) { v = v.slice(0, at - 1) + v.slice(at); at--; }
  const right = digits('1' + v.slice(at)).length - 1, out = comma(v); let p = out.length, n = right;
  while (p > 0 && n > 0) { p--; if (out[p] !== ',') n--; }
  i.value = i.dataset.old = out; i.setSelectionRange(p, p); han();
});
$('#dlg').addEventListener('focusin', e => { if (e.target.matches('[data-num]')) e.target.dataset.old = e.target.value; });
// 금액 아래에 한글로 읽은 값을 보여준다.
function han() {
  const h = $('#han'); if (!h) return; const v = hangul(Number($('#f_amount').value.replace(/,/g, '')));
  h.textContent = v ? v + ($('#dlg input[name=cur]:checked')?.value === 'KRW' ? ' 원' : ' 엔') : '';
}
$('#dlg').addEventListener('change', () => { han(); poolForm(); });
// 공금에서 나가는 돈이면 나눠 낼 사람을 비워도 된다 (비우면 모두 함께 쓴 것으로 본다).
const byPool = () => $('#dlg input[name=payer]:checked')?.value === 'pool' || $('#dlg input[name=back]:checked')?.value === '1';
function poolForm() {
  const l = $('#dlg [data-k=share] legend'), b = $('#dlg [data-k=back]'); if (!l) return;
  l.textContent = byPool() ? '함께 쓴 사람 (모두면 비워도 됩니다)' : '나눠 낼 사람';
  if (b) b.hidden = $('#dlg input[name=payer]:checked')?.value === 'pool';
}
let F = null;
function form(o) {
  F = o; const v = o.val || {}; PH = o.place ? { old: photos(o.place), del: new Set(), add: [], busy: false } : null;
  $('#dlg').innerHTML = `<form><h2 tabindex="-1" autofocus>${o.title}</h2>${o.fields.map(f => {
    const id = 'f_' + f.k, x = v[f.k] ?? f.def ?? '';
    if (f.t === 'pick' || f.t === 'multi') return `<fieldset data-k="${f.k}"><legend>${f.l}</legend><div class="opts">${f.o.map(([k, t]) => `<label><input type="${f.t === 'multi' ? 'checkbox' : 'radio'}" name="${f.k}" value="${esc(k)}" ${(f.t === 'multi' ? x.includes(k) : String(x) === String(k)) ? 'checked' : ''}><span>${esc(t)}</span></label>`).join('')}</div></fieldset>`;
    if (f.t === 'area') return `<label class="fl" for="${id}">${f.l}</label><textarea id="${id}" name="${f.k}" rows="3" maxlength="500" placeholder="${esc(f.p || '')}">${esc(x)}</textarea>`;
    return `<label class="fl" for="${id}">${f.l}</label><input id="${id}" name="${f.k}" type="${f.t === 'number' ? 'text' : f.t || 'text'}" ${f.t === 'number' ? 'inputmode="decimal" data-num' : 'maxlength="300"'} value="${esc(f.t === 'number' ? comma(String(x)) : x)}" placeholder="${esc(f.p || '')}" ${f.r ? 'required' : ''} autocomplete="off" ${f.k === 'amount' ? 'aria-describedby="han"' : ''}>${f.k === 'amount' ? '<p id="han" class="han"></p>' : ''}`;
  }).join('')}${PH ? `<p class="fl">사진 (${PMAX}장까지)</p><div class="phs">${phHtml()}</div>` : ''}<p class="err" role="alert"></p><button class="yel" type="submit">${o.ok || '저장'}</button>${o.extra ? `<button class="sec" type="button" data-f="extra">${o.extra[0]}</button>` : ''}${o.del ? `<button class="red" type="button" data-f="del">지우기</button>` : ''}<button class="sec" type="button" data-f="x">닫기</button></form>`;
  han(); poolForm(); lock(); fit(); $('#dlg').showModal(); $('#dlg').scrollTop = 0;
}
/* ---------- 환율 계산 ---------- */
let cx = '', cIn = 'JPY';
const KEYS = ['7', '8', '9', '⌫', '4', '5', '6', '×', '1', '2', '3', '+', 'C', '0', '00', '⇅'];
const KNAME = { '⌫': '한 글자 지우기', '×': '곱하기', '+': '더하기', C: '모두 지우기', '⇅': '엔과 원 바꾸기' };
function conv() {
  F = { fields: [], save() {} };
  $('#dlg').innerHTML = `<form><div class="sb"><h2 tabindex="-1" autofocus>환율 계산</h2><span class="s13 cr">100엔 = ${rate().toLocaleString('ko-KR')}원<small>${rateNote()}</small></span></div><div class="cvd" aria-live="polite"></div><div class="pad">${KEYS.map(k => `<button type="button" data-c="${k}" ${KNAME[k] ? `aria-label="${KNAME[k]}"` : ''} class="${/\d/.test(k) ? '' : 'op'}">${k}</button>`).join('')}</div><div class="two"><button type="button" data-c="me">내 돈으로 적기</button><button type="button" data-c="all">함께 쓴 돈으로 적기</button></div><button class="sec" type="button" data-f="x">닫기</button></form>`;
  convShow(); lock(); fit(); $('#dlg').showModal(); $('#dlg').scrollTop = 0;
}
const unit = c => c === 'JPY' ? '엔' : '원', other = () => cIn === 'JPY' ? 'KRW' : 'JPY';
function convShow() {
  const v = evalSum(cx), o = cIn === 'JPY' ? v * rate() / 100 : v * 100 / rate(), n = x => Math.round(x).toLocaleString('ko-KR');
  $('#dlg .cvd').innerHTML = `<div class="cx">${/[+×]/.test(cx) ? cx.replace(/\d+/g, d => n(Number(d))).replace(/[+×]/g, ' $& ') : '&nbsp;'}</div><div class="ci">${n(v)}<i>${unit(cIn)}</i></div><div class="co">${n(o)}<i>${unit(other())}</i></div><div class="han">${hangul(o) ? hangul(o) + ' ' + unit(other()) : '&nbsp;'}</div>`;
  $('#dlg .cvd').classList.toggle('sm', n(Math.max(v, o)).length > 11);
  document.querySelectorAll('#dlg .two button').forEach(b => { b.disabled = !(Math.round(v) > 0); });
}
function convKey(k) {
  const last = cx.split(/[+×]/).pop();
  if (k === 'me' || k === 'all') { const val = { amount: Math.round(evalSum(cx)), cur: cIn }; close(); return A[k === 'me' ? 'mnAdd' : 'exAdd'](val); }
  if (k === 'C') cx = ''; else if (k === '⌫') cx = cx.slice(0, -1); else if (k === '⇅') cIn = other();
  else if (k === '+' || k === '×') { if (cx) cx = cx.replace(/[+×]$/, '') + k; }
  else if (last.length + k.length <= 8 && cx.length < 40 && !(last === '' && k === '00')) cx = last === '0' ? cx.slice(0, -1) + (k === '00' ? '0' : k) : cx + k;
  convShow();
}
$('#dlg').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (b) convKey(b.dataset.c); });
$('#dlg').addEventListener('keydown', e => {
  if (!$('#dlg .pad') || e.ctrlKey || e.metaKey) return; const k = { Backspace: '⌫', '*': '×', x: '×', '+': '+' }[e.key] || (/^\d$/.test(e.key) ? e.key : '');
  if (k) { e.preventDefault(); convKey(k); }
});
const close = () => { $('#dlg').close(); unlock(); F = PH = null; };
// 창이 열려 있는 동안 뒤 화면을 그 자리에 고정한다 (아이폰은 overflow만으로 막히지 않는다).
let lockY = null;
function lock() { if (lockY !== null) return; lockY = scrollY; Object.assign(document.body.style, { position: 'fixed', top: -lockY + 'px', left: 0, right: 0 }); }
function unlock() { if (lockY === null) return; const y = lockY; lockY = null; document.body.removeAttribute('style'); scrollTo(0, y); }
$('#dlg').addEventListener('close', () => { if (!$('#dlg').open) unlock(); });
// 창을 키보드를 뺀 보이는 공간에 맞춘다.
const vv = window.visualViewport;
function fit() { if (!vv || vv.scale > 1.01) return; const d = $('#dlg').style; d.setProperty('--vh', vv.height + 'px'); d.setProperty('--kb', Math.max(0, innerHeight - vv.height - vv.offsetTop) + 'px'); }
vv?.addEventListener('resize', fit); vv?.addEventListener('scroll', fit);
// 창 바깥(어두운 부분)을 끌거나, 스크롤할 것이 없는 창을 끌 때 뒤가 딸려 오지 않게 한다.
$('#dlg').addEventListener('touchmove', e => { const d = $('#dlg'); if (e.touches.length === 1 && (!e.target.closest('.view') && (!e.target.closest('form') || d.scrollHeight <= d.clientHeight + 1)) && e.target.type !== 'range') e.preventDefault(); }, { passive: false });
$('#dlg').addEventListener('submit', e => {
  e.preventDefault(); const d = new FormData(e.target), r = {};
  for (const f of F.fields) { r[f.k] = f.t === 'multi' ? d.getAll(f.k) : String(d.get(f.k) ?? '').replace(/\r\n/g, '\n').trim(); if (f.k === 'share' && !r.share.length && byPool()) r.share = members().map(m => m.id); if (f.t === 'number') r[f.k] = Number(r[f.k].replace(/,/g, '')); if (f.r && f.t !== 'number' && !r[f.k].length) return bad(f.l + ' 칸을 채워주세요.'); if (f.t === 'number' && !(r[f.k] > 0)) return bad(f.l + ' 칸에 0보다 큰 수를 넣어주세요.'); }
  // 고칠 때는 바뀐 칸만 저장한다. 두 사람이 같은 항목의 다른 칸을 고쳐도 서로 지우지 않는다.
  const s = F.save, v = F.val, txt = x => Array.isArray(x) ? [...x].sort().join() : String(x ?? '');
  if (v?.id) { for (const f of F.fields) if (txt(r[f.k]) === txt(v[f.k] ?? f.def)) delete r[f.k]; }
  if (PH?.busy) return bad('사진을 줄이는 중입니다. 잠시 뒤에 저장해 주세요.');
  const me = PH, place = F.place; close(); if (!v?.id || Object.keys(r).length) s(r); if (me) phSave(me, place);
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
const whoF = { k: 'who', l: '담당 (여러 명 고를 수 있고, 비우면 미정)', t: 'multi', get o() { return [['all', '모두'], ...mOpt()]; } };
// 담당은 미정이면 '', 모두면 'all', 한 명이면 그 사람, 둘 이상이면 목록으로 저장한다.
const whoIn = w => Array.isArray(w) ? w : w ? [w] : [];
const whoOut = r => { if (!r.who) return r; const w = r.who; return { ...r, who: w.includes('all') || w.length === members().length ? 'all' : w.length > 1 ? w : w[0] || '' }; };
$('#dlg').addEventListener('change', e => {
  const i = e.target; if (i.name !== 'who' || !i.checked || !$('#dlg input[name=who][value=all]')) return;
  document.querySelectorAll('#dlg input[name=who]').forEach(b => { if (b !== i && (i.value === 'all' || b.value === 'all')) b.checked = false; });
});
const dayF = () => ({ k: 'day', l: '날짜', t: 'pick', def: day ?? 0, o: Array.from({ length: diff(trip.end, trip.start) + 1 }, (_, i) => { const d = dLabel(addDay(trip.start, i)); return [i, `${d.d}일(${d.w})`]; }) });
const evF = () => [{ k: 'title', l: '할 일이나 장소', r: 1 }, dayF(), { k: 'time', l: '시간', t: 'time' }, { k: 'map', l: '지도에서 찾을 이름', p: '비워두면 지도 버튼이 없습니다' }, { k: 'memo', l: '메모' }];
const ev = r => 'day' in r ? { ...r, day: Number(r.day) } : r;
const plF = [{ k: 'name', l: '이름', r: 1, p: '구글 지도에 나오는 이름' }, { k: 'kind', l: '종류', t: 'pick', r: 1, o: KINDS.map(k => [k, k]) }, { k: 'area', l: '지역', t: 'pick', def: 'city', o: [['city', '시내'], ['out', '근교, 렌트']] }, { k: 'url', l: '링크', p: 'https://' }, { k: 'memo', l: '메모', t: 'area', p: '먹고 싶은 메뉴, 쉬는 날, 예약 여부' }];
const exF = () => [{ k: 'title', l: '어디에 썼나요', r: 1 }, { k: 'amount', l: '금액', t: 'number' }, { k: 'cur', l: '통화', t: 'pick', def: 'JPY', o: [['JPY', '엔'], ['KRW', '원']] }, { k: 'payer', l: '낸 사람', t: 'pick', o: [...mOpt(), ...(of('fund').length || of('expense').some(e => e.payer === 'pool') ? [['pool', '공금']] : [])], r: 1 }, { k: 'share', l: '나눠 낼 사람', t: 'multi', def: members().map(m => m.id), o: mOpt(), r: 1 }, ...(of('fund').length || of('expense').some(e => e.back) ? [{ k: 'back', l: '공금에서 돌려받기 (먼저 낸 경우)', t: 'pick', def: '', o: [['', '아니요'], ['1', '네']] }] : []), dateF, { k: 'cat', l: '분류', t: 'pick', def: '식비', o: CATS.map(c => [c, c]) }];
const fdF = () => [{ k: 'amount', l: '한 사람이 낸 금액', t: 'number' }, { k: 'cur', l: '통화', t: 'pick', def: 'JPY', o: [['JPY', '엔'], ['KRW', '원']] }, { k: 'who', l: '낸 사람', t: 'multi', def: members().map(m => m.id), o: mOpt(), r: 1 }];
const txtF = [{ k: 'text', l: '내용', r: 1 }];
const put = p => form({ title: `${esc(p.name)} 일정에 넣기`, fields: [dayF(), { k: 'time', l: '시간 (비워도 됩니다)', t: 'time' }, { k: 'memo', l: '메모' }], val: { memo: (p.memo || '').split('\n').filter(Boolean).join(', ') }, ok: '일정에 넣기', save: r => {
  const e = ev(r); add({ type: 'event', place: p.id, title: p.name, map: p.name + ' 후쿠오카', ...e }); day = e.day;
  const d = dLabel(addDay(trip.start, e.day)); toast(`${d.d}일(${d.w}) 일정에 넣었습니다.`, ['일정 보기', () => { day = e.day; A.tab('home'); }]);
} });
const listAdd = (type, title, who) => form({ title, fields: who ? [...txtF, whoF] : txtF, save: r => add({ type, ...whoOut(r), ...(type === 'my' ? {} : { done: false }), ord: Date.now() }) });
const listEdit = x => form({ title: '고치기', fields: [...txtF, whoF], val: { ...x, who: whoIn(x.who) }, save: r => upd(x.id, whoOut(r)), del: () => del(x.id) });

const flip = (v, k) => { const [id, m] = v.split('|'); pop = `[data-a="myChk"][data-id="${v}"]`; upd(id, { [k + '.' + m]: byId(id)[k]?.[m] ? null : true }); };
const A = {
  tab: id => { if (id === tab) return scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' }); const ix = k => TABS.findIndex(t => t[0] === k), d = ix(id) > ix(tab) ? 'r' : 'l'; tab = id; scrollTo(0, 0); render(d); },
  day: id => { const d = Number(id) - day; if (!d) return; day = Number(id); render(d > 0 ? 'dr' : 'dl'); }, area: id => { area = id; render(); }, kind: id => { kind = id; render(); },
  cur: () => { cur = cur === 'JPY' ? 'KRW' : 'JPY'; ls.set('cur', cur); render(); },
  todoAdd: () => listAdd('todo', '할 일 추가', 1), todoEdit: id => listEdit(byId(id)), todoChk: (id, on) => { pop = `[data-a="todoChk"][data-id="${id}"]`; upd(id, { done: on }); },
  packAdd: () => listAdd('pack', '함께 챙길 것 추가', 1), packEdit: id => listEdit(byId(id)), packChk: (id, on) => { pop = `[data-a="packChk"][data-id="${id}"]`; upd(id, { done: on }); },
  myAdd: () => listAdd('my', '각자 챙길 것 추가'), myChk: id => flip(id, 'chk'), myEdit: id => form({ title: '고치기', fields: txtF, val: byId(id), save: r => upd(id, r), del: () => del(id) }),
  evAdd: () => form({ title: '일정 추가', fields: evF(), save: r => { day = Number(r.day); add({ type: 'event', ...ev(r) }); } }),
  evEdit: id => form({ title: '일정 고치기', fields: evF(), val: byId(id), save: r => { if ('day' in r) day = Number(r.day); upd(id, ev(r)); }, del: () => del(id) }),
  plAdd: () => { const id = newId(); form({ title: '장소 추가', fields: plF, place: id, val: { ...(KINDS.includes(kind) ? { kind } : {}), ...(area !== 'all' ? { area } : {}) }, save: r => S.restore(key, id, { type: 'place', ...r, at: Date.now() }).catch(fail) }); }, pic: viewer,
  plEdit: id => { const p = byId(id); form({ title: '장소 고치기', fields: plF, place: id, val: p, save: r => upd(id, r), del: () => del(id, photos(id)) }); },
  plPut: id => put(byId(id)),
  exAdd: v => form({ title: '쓴 돈 적기', fields: exF(), val: v, save: r => { fromConv(v, 'all'); add({ type: 'expense', ...dated(r), rate: rate() }); } }),
  exEdit: id => form({ title: '쓴 돈 고치기', fields: exF(), val: withDate(byId(id)), save: r => upd(id, dated(r)), del: () => del(id) }),
  rate: () => form({ title: '환율', fields: [{ k: 'mode', l: '정하는 방법', t: 'pick', o: [['auto', '매일 자동으로'], ['me', '직접 정하기']] }, { k: 'rate', l: '100엔은 몇 원인가요 (직접 정할 때)', t: 'number' }, { k: 'all', l: '적용할 곳', t: 'pick', def: '', o: [['', '앞으로 적는 돈부터'], ['1', '이미 적은 돈까지']] }], val: { mode: byId('settings')?.auto === false ? 'me' : 'auto', rate: rate() }, save: async r => {
    let v = { rate: r.rate, auto: false };
    if (r.mode === 'auto') { const q = await getRate(); if (!q) return toast('환율을 가져오지 못했습니다. 인터넷 연결을 확인해 주세요.'); v = { ...q, auto: true }; }
    upd('settings', v); if (r.all) setRates(v.rate, () => true); toast(`100엔 = ${v.rate.toLocaleString('ko-KR')}원으로 맞췄습니다.`);
  } }),
  fold: k => { opened[k] = !opened[k]; render(); },
  mv: k => { if (k === mv) return; mv = k; ls.set('mv', k); render(k === 'me' ? 'r' : 'l'); },
  me: id => { ls.set('me', ls.get('me') === id ? null : id); render(); },
  conv, mnAdd: v => form({ title: '내 돈 적기', fields: mnF(), val: v, save: r => { fromConv(v, 'me'); navigator.storage?.persist?.().catch(() => {}); setMine([...mine(), { id: 'u' + Date.now().toString(36), ...dated(r), rate: rate() }]); } }),
  mnEdit: id => form({ title: '내 돈 고치기', fields: mnF(), val: withDate(mine().find(e => e.id === id)), save: r => setMine(mine().map(e => e.id === id ? { ...e, ...dated(r) } : e)), del: () => {
    const old = mine().find(e => e.id === id); setMine(mine().filter(e => e.id !== id));
    toast('지웠습니다.', ['되돌리기', () => { setMine([...mine(), old]); toast('되돌렸습니다.'); }]);
  } }),
  mnCopy: async () => {
    const s = mySum(), t = [`${trip.title} 내가 쓴 돈`, ...(s.me ? [`모두 ${s.all}`, `함께 쓴 돈 중 내 몫 ${s.share}`] : []), `따로 쓴 돈 ${s.own}`, '', ...s.l.map(e => { const d = kst(e.at); return `${d.m}/${d.d} ${e.title} ${raw(e)} (${e.cat})`; })].join('\n');
    try { await navigator.clipboard.writeText(t); toast('복사했습니다. 메모장이나 나에게 보내기에 붙여 넣으세요.'); } catch { toast('복사하지 못했습니다. 화면을 캡처해 두세요.'); }
  },
  fundAdd: () => form({ title: '공금 걷기', fields: fdF(), save: r => { add({ type: 'fund', ...r, rate: rate(), at: Date.now() }); if (byId('settings')?.fundDone) upd('settings', { fundDone: false }); } }),
  fundEdit: id => form({ title: '걷은 돈 고치기', fields: fdF(), val: byId(id), save: r => upd(id, r), del: () => del(id) }),
  fundEnd: () => { const on = !byId('settings')?.fundDone; upd('settings', { fundDone: on }); toast(on ? '남은 공금을 보낼 돈에 넣었습니다.' : '공금을 다시 쓰는 중으로 바꿨습니다.'); },
  share: async () => {
    const r = result(), t = dLabel(today()), won = cur === 'KRW';
    const s = [`${trip.title} 정산 (${t.m}월 ${t.d}일)`, `모두 쓴 돈 ${money(r.total)}`, ...(r.left > 10 && !byId('settings')?.fundDone ? [`남은 공금 ${money(r.left, poolRate)}`] : []), '', ...r.out.map(o => `${nm(o.from)} → ${nm(o.to)} ${money(o.won, outRate(o.from, o.to))}`), ...(won ? [] : ['', `100엔 = ${rate().toLocaleString('ko-KR')}원 (${rateNote()})`])].join('\n');
    try { await navigator.clipboard.writeText(s); toast('복사했습니다. 단톡방에 붙여 넣으세요.'); } catch { toast('복사하지 못했습니다. 화면을 캡처해서 보내주세요.'); }
  },
  paid: id => { const [from, to, w] = id.split('|'); form({ title: `${esc(nm(from))}${from === 'pool' ? '에서' : '님이'} ${to === 'pool' ? '공금으로' : esc(nm(to)) + '님에게'} 보냄`, fields: [{ k: 'amount', l: '보낸 금액', t: 'number' }, { k: 'cur', l: '통화', t: 'pick', o: [['KRW', '원'], ['JPY', '엔']] }], val: cur === 'KRW' ? { amount: Number(w), cur } : { amount: Math.round(w * 100 / outRate(from, to)), cur }, save: r => add({ type: 'paid', from, to, ...r, rate: outRate(from, to), at: Date.now() }) }); },
  paidDel: id => form({ title: '보낸 돈 기록', fields: [], ok: '그대로 두기', save() {}, del: () => del(id) }),
  hoEdit: () => form({ title: '숙소 고치기', fields: [{ k: 'name', l: '이름', r: 1 }, { k: 'addr', l: '주소' }, { k: 'in', l: '체크인' }, { k: 'out', l: '체크아웃' }, { k: 'memo', l: '메모' }], val: byId('hotel'), save: r => upd('hotel', r) }),
  flyEdit: id => form({ title: '항공편 고치기', fields: [{ k: 'date', l: '날짜' }, { k: 'dep', l: '출발 시간' }, { k: 'arr', l: '도착 시간' }, { k: 'air', l: '항공사' }], val: byId(id), save: r => upd(id, r) }),
  carEdit: () => form({ title: '렌터카', fields: [{ k: 'ok', l: '예약', t: 'pick', o: [['', '예약 전'], ['1', '예약 완료']] }, { k: 'pick', l: '빌릴 때', p: '18일 09:00' }, { k: 'drop', l: '돌려줄 때' }, { k: 'place', l: '장소', p: '지점 이름' }, { k: 'driver', l: '운전자' }, { k: 'co', l: '차, 업체' }, { k: 'memo', l: '메모', p: '스터드리스 타이어 요청 등' }], val: byId('car'), save: r => upd('car', r) }),
  bkAdd: () => form({ title: '예약 추가', fields: bkF, save: r => add({ type: 'booking', ...r, at: Date.now() }) }),
  bkEdit: id => form({ title: '예약 고치기', fields: bkF, val: byId(id), save: r => upd(id, r), del: () => del(id) }),
  theme: k => { ls.set('theme', k); window.applyTheme?.(); render(); },
  bkup: backup, rest: restore,
  copy: async () => { try { await navigator.clipboard.writeText(byId('hotel').addr); toast('주소를 복사했습니다.'); } catch { toast('복사하지 못했습니다. 주소를 길게 눌러 복사하세요.'); } },
  invite: async () => { try { await navigator.clipboard.writeText(inviteUrl()); toast('주소를 복사했습니다. 단톡방에만 올려주세요.'); } catch { toast('복사하지 못했습니다. 주소창의 주소를 보내주세요.'); } }
};
// 환율 계산에서 넘어와 적었으면 적은 쪽 화면을 보여준다.
const fromConv = (v, to) => { if (!v) return; cx = ''; mv = to; ls.set('mv', to); render(); toast(to === 'me' ? '"나만"에 적었습니다.' : '함께 쓴 돈에 적었습니다.'); };
const bkF = [{ k: 'title', l: '예약 이름', r: 1, p: '식당, 입장권 등' }, { k: 'when', l: '날짜와 시간' }, { k: 'memo', l: '메모' }];
document.addEventListener('click', e => { const b = e.target.closest('button[data-a]'); if (b) A[b.dataset.a]?.(b.dataset.id); });
document.addEventListener('change', e => { const b = e.target; if (b.matches('input[data-a]')) A[b.dataset.a]?.(b.dataset.id, b.checked); });

/* ---------- 열기 ---------- */
let stop = null;
// 짧은 주소(#열 글자)는 여행 문서 주소를 가리키는 문서 하나로 이어진다. 긴 주소(#t=64자)도 계속 열린다.
const inviteUrl = () => location.origin + location.pathname + (trip?.short ? '#' + trip.short : '#t=' + key);
const CODE = /^#([a-hjkmnp-z2-9]{10})$/;
async function openShort(c) {
  if (ls.get('code') === c && ls.get('key')) return ls.get('key');
  const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('fukuoka:' + c)))].map(b => b.toString(16).padStart(2, '0')).join('');
  const d = await S.getTrip(h); return /^[0-9a-f]{64}$/.test(d?.to || '') ? d.to : null;
}
const showLink = () => { ls.set('key', key); history.replaceState(null, '', inviteUrl()); };
function gate(msg, btn) {
  document.body.className = 'in';
  $('#gate').innerHTML = `<div class="gt"><h1>후쿠오카 여행</h1><div><div class="gl" aria-hidden="true"><i class="dot"></i><i class="bar"></i><i class="dot y"></i></div><div class="sb"><span>부산 김해</span><span>후쿠오카</span></div></div></div><div class="gf"><p class="lead" role="status">${esc(msg)}</p>${btn ? `<button class="yel">${btn[0]}</button>` : ''}</div>`;
  if (btn) $('.gf .yel').onclick = btn[1];
}
async function create(seed) {
  gate('여행을 만드는 중입니다.');
  try {
    const k = seed.key ??= newKey(); let t = await S.getTrip(k);
    if (!t) { if (await S.claimed()) return gate('이미 만든 여행입니다. 단톡방의 주소로 열어주세요.'); await S.createTrip(k, seed.trip); t = {}; }
    if (!t.seeded) await S.seedTrip(k, seed.items);
    key = k; showLink(); start();
  } catch (e) { console.error(e); gate('만들지 못했습니다. 잠시 뒤 다시 눌러주세요.', ['다시 만들기', () => create(seed)]); }
}
function start() {
  stop?.();
  const slow = setTimeout(() => { if (!trip) gate('불러오는 데 시간이 걸립니다. 인터넷 연결을 확인해 주세요.', ['다시 열기', () => location.reload()]); }, 12000);
  stop = S.watch(key, (t, it, m) => { if (!it.some(x => x.type === 'member')) return; clearTimeout(slow); trip = t; items = it; meta = m; const first = document.body.className === 'in'; if (first && !DEMO) { showLink(); ls.set('code', t.short || null); } document.body.className = ''; render(first ? 'r' : undefined); syncRate(); syncWx(); },
    e => { console.error(e); clearTimeout(slow); if (!trip) gate('주소가 맞지 않습니다. 단톡방의 주소를 다시 눌러주세요.'); });
}
addEventListener('hashchange', () => { if (/^#(setup|t)=/.test(location.hash) || (CODE.test(location.hash) && location.hash !== '#' + trip?.short)) location.reload(); });
addEventListener('storage', e => { if (/^fk_(mine|me)$/.test(e.key)) render(); });
addEventListener('online', bar); addEventListener('offline', bar);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { render(); if (trip) { syncRate(); syncWx(); } } });
(async () => {
  if (DEMO) { S.init(DEMO); key = 'demo'; return start(); }
  gate('여는 중입니다.');
  S.init(window.FIREBASE_CONFIG);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  const h = location.hash.match(/^#setup=([\w-]+)$/), t = location.hash.match(/^#t=([0-9a-f]{64})$/);
  if (h) { try { const seed = await openSeed(h[1]); return gate('처음 여는 여행입니다.', ['여행 만들기', () => create(seed)]); } catch (e) { console.error(e); return gate('처음 만들기 주소가 올바르지 않습니다.'); } }
  const c = location.hash.match(CODE);
  if (c) {
    try { key = await openShort(c[1]); } catch (e) { console.error(e); return gate('주소를 확인하지 못했습니다. 인터넷 연결을 확인해 주세요.', ['다시 열기', () => location.reload()]); }
    if (!key) return gate('주소가 맞지 않습니다. 단톡방의 주소를 다시 눌러주세요.');
    ls.set('key', key); return start();
  }
  key = t ? t[1] : ls.get('key'); if (!key) return gate('단톡방에 올라온 주소를 눌러 열어주세요.');
  showLink(); start();
})();

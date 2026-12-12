/* YKS Asistanı – arayüz. Bütün hesaplar engine.js'teki tek motordan gelir. */
(function () {
'use strict';
const E = window.Engine;
const KEY = 'yks-asistan-v1', SNAP = 'yks-asistan-snapshots';
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COLORS = { Matematik: '#6366f1', Geometri: '#a855f7', Fizik: '#0ea5e9', Kimya: '#10b981', Biyoloji: '#84cc16', Türkçe: '#f59e0b', Deneme: '#ef4444' };
const col = s => COLORS[s] || '#64748b';
const STATUS = { todo: ['Yapılacak', 'mute'], doing: ['Devam ediyor', ''], done: ['Bitti', 'ok'], review: ['Tekrar 🔁', 'warn'], weak: ['Eksik ⚠️', 'bad'], unknown: ['Belirsiz', 'warn'] };
const WD = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const WDS = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const SUBJECTS = ['Matematik', 'Geometri', 'Fizik', 'Kimya', 'Biyoloji', 'Türkçe'];
const fmtMin = m => { m = Math.max(0, Math.round(m || 0)); const h = Math.floor(m / 60), r = m % 60; return h ? (r ? `${h} sa ${r} dk` : `${h} sa`) : `${r} dk`; };
const fmtDate = (d, y) => { if (!d) return '—'; const [yy, m, dd] = d.split('-'); return `${+dd} ${MONTHS[m - 1]}${y === false ? '' : ' ' + yy}`; };
const hrs = m => m >= 60 ? (m / 60).toFixed(1).replace('.', ',') + ' sa' : Math.round(m) + ' dk';
const fmtShort = d => d ? fmtDate(d, false) : '—';
const today = () => E.localToday();
const num = (v, def) => { const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : def; };

let state, simCache = null, view = 'today', calCursor = null, openSrc = null, deferredInstall = null;
const filters = { exam: 'all', subject: 'all', status: 'all', q: '' };

/* ---------- kalıcılık ---------- */
function valid(s) { return s && Array.isArray(s.sources) && s.settings && typeof s.days === 'object'; }
function migrate(s) {
  const d = E.defaultSettings();
  s.settings = Object.assign({}, d, s.settings, { deneme: Object.assign({}, d.deneme, s.settings.deneme || {}) });
  s.settings.dayCap = s.settings.dayCap || {};
  ['reviews', 'logs', 'denemeler', 'targets'].forEach(k => { if (!Array.isArray(s[k])) s[k] = []; });
  s.speed = s.speed || {}; s.meta = s.meta || {};
  s.settings.examStart = s.settings.examStart || {}; s.settings.examTarget = s.settings.examTarget || {};
  let changed = E.applyReviewMap(s, window.YKSData.REVIEW_MAP, today());
  if ((s.planV || 0) < 2) { // TYT Ocak sonu, AYT Şubat'ta başlar, Geometri Mayıs başına kadar
    s.planV = 2;
    if (!s.targets.some(t => t.srcId === 'geo') && s.sources.some(x => x.id === 'geo')) s.targets.push({ srcId: 'geo', date: '2027-05-01' });
    changed = true;
  }
  if (s.planV < 3) { // tekrar yükünü azalt: pay %30, daha kısa tekrarlar
    s.planV = 3;
    Object.assign(s.settings, { reviewShare: 0.3, reviewMin: 3, reviewFactors: [0.10, 0.07, 0.05, 0.04, 0.03] });
    changed = true;
  }
  if (changed) { const d = s.days[today()]; if (d && !d.closed) E.replanToday(s, today()); }
  return s;
}
function load() {
  try { const raw = localStorage.getItem(KEY); if (raw) { const s = JSON.parse(raw); if (valid(s)) return migrate(s); } } catch (e) { console.error(e); }
  return migrate(E.initState(window.YKSData.seedSources(), today(), window.YKSData.REVIEW_MAP));
}
// user=false: uygulamanın kendi yaptığı değişiklik (gün planı oluşturma, taşıma). Bunlar eşitlemede "yeni veri" sayılmaz.
function save(user) {
  simCache = null;
  if (user !== false) { state.meta.updatedAt = Date.now(); Sync.markDirty(); }
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { toast('Kaydedilemedi: depolama dolu olabilir. Yedek alın.'); }
}
function snapshots() { try { return JSON.parse(localStorage.getItem(SNAP) || '[]'); } catch (e) { return []; } }
function snapshot(force, dataStr) {
  let arr = snapshots();
  if (!force && arr.length && arr[0].date === today()) return;
  arr.unshift({ date: today(), at: Date.now(), data: dataStr || JSON.stringify(state) });
  arr = arr.slice(0, 5);
  try { localStorage.setItem(SNAP, JSON.stringify(arr)); } catch (e) { try { localStorage.setItem(SNAP, JSON.stringify(arr.slice(0, 2))); } catch (e2) { /* yer yok */ } }
}
const sim = () => simCache || (simCache = E.forecast(state, today()));

/* ---------- cihazlar arası eşitleme: GitHub hesabındaki gizli bir Gist dosyası ----------
   Token sadece bu cihazda (localStorage) durur; yedek dosyalarına ve buluta yazılmaz. */
const Sync = (() => {
  const CFG = 'yks-asistan-sync', FILE = 'yks-asistani.json', API = 'https://api.github.com';
  let cfg = {}; try { cfg = JSON.parse(localStorage.getItem(CFG) || '{}'); } catch (e) { cfg = {}; }
  if (!cfg.device) cfg.device = Math.random().toString(36).slice(2, 10);
  let dirty = !!cfg.dirty, busy = false, timer = null;
  const persist = () => { cfg.dirty = dirty; try { localStorage.setItem(CFG, JSON.stringify(cfg)); } catch (e) { /* yer yok */ } };
  const on = () => !!(cfg.token && cfg.gistId);
  async function gh(path, opts) {
    opts = opts || {};
    const r = await fetch(API + path, { method: opts.method || 'GET', cache: 'no-store', body: opts.body,
      headers: Object.assign({ Authorization: 'Bearer ' + cfg.token, Accept: 'application/vnd.github+json' }, opts.body ? { 'Content-Type': 'application/json' } : {}) });
    if (!r.ok) { const e = new Error('GitHub ' + r.status); e.status = r.status; throw e; }
    return r.json();
  }
  const payload = () => JSON.stringify({ app: 'yks-asistani', updatedAt: state.meta.updatedAt || 0, device: cfg.device, state });
  async function readRemote() {
    const g = await gh('/gists/' + cfg.gistId);
    const f = g.files && g.files[FILE]; if (!f) return null;
    const txt = f.truncated ? await (await fetch(f.raw_url, { cache: 'no-store' })).text() : f.content;
    const obj = JSON.parse(txt);
    return obj && obj.state && valid(obj.state) ? obj : null;
  }
  async function writeRemote() {
    await gh('/gists/' + cfg.gistId, { method: 'PATCH', body: JSON.stringify({ files: { [FILE]: { content: payload() } } }) });
    cfg.lastRemote = state.meta.updatedAt || 0;
  }
  function adopt(rem) {
    stopTimer(); state = migrate(rem.state); state.timer = null; E.ensureToday(state, today());
    cfg.lastRemote = rem.updatedAt || 0; save(false); render();
  }
  const errText = e => e.status === 401 ? 'Token geçersiz veya süresi dolmuş' : e.status === 404 ? 'Eşitleme dosyası bulunamadı' : e.status === 403 ? 'GitHub erişimi reddetti (token izni: gist)' : (navigator.onLine ? 'Bağlantı hatası' : 'İnternet yok – bağlanınca eşitlenecek');
  async function syncNow(manual) {
    if (!on() || busy) return;
    if (!navigator.onLine) { cfg.err = errText({}); cfg.offline = true; persist(); renderNav(); return; }
    busy = true;
    try {
      const rem = await readRemote();
      const rU = rem ? rem.updatedAt || 0 : 0;
      if (rem && rU > (cfg.lastRemote || 0)) { // diğer cihazda değişiklik var
        if (dirty && (state.meta.updatedAt || 0) > rU) { snapshot(true, JSON.stringify(rem.state)); await writeRemote(); toast('İki cihazda da değişiklik vardı: bu cihazdaki daha yeni olan kaydedildi, diğeri yerel yedeklere kondu'); }
        else { if (dirty) { snapshot(true); toast('Diğer cihazdaki daha yeni veri alındı; bu cihazın önceki hali yerel yedeklere kondu'); } else if (manual) toast('Diğer cihazdaki değişiklikler alındı'); adopt(rem); }
      } else if (dirty || !rem) { await writeRemote(); if (manual) toast('Eşitlendi'); }
      else if (manual) toast('Zaten güncel');
      dirty = false; cfg.lastAt = Date.now(); cfg.err = null; cfg.offline = false;
    } catch (e) { console.warn(e); cfg.err = errText(e); cfg.offline = !navigator.onLine; if (manual) toast('Eşitlenemedi: ' + cfg.err); }
    finally { busy = false; persist(); renderNav(); if (view === 'settings' && $('#modal').hidden) render(); }
  }
  async function connect(token) {
    cfg.token = token.trim(); cfg.gistId = null; cfg.lastRemote = 0;
    let found = null;
    for (let page = 1; page <= 10 && !found; page++) {
      const list = await gh('/gists?per_page=100&page=' + page);
      found = list.find(g => g.files && g.files[FILE]);
      if (list.length < 100) break;
    }
    if (found) {
      cfg.gistId = found.id; persist();
      const rem = await readRemote();
      return rem; // var olan bulut verisi: hangisinin kullanılacağını kullanıcı seçer
    }
    const g = await gh('/gists', { method: 'POST', body: JSON.stringify({ description: 'YKS Asistanı eşitleme verisi (elle düzenlemeyin)', public: false, files: { [FILE]: { content: payload() } } }) });
    cfg.gistId = g.id; cfg.lastRemote = state.meta.updatedAt || 0; dirty = false; cfg.lastAt = Date.now(); cfg.err = null; persist();
    return null;
  }
  return {
    on, cfg: () => cfg, connect, syncNow, adopt, writeRemote: async () => { await writeRemote(); dirty = false; cfg.lastAt = Date.now(); cfg.err = null; persist(); },
    markDirty() { if (!on()) return; dirty = true; persist(); clearTimeout(timer); timer = setTimeout(() => syncNow(false), 2500); },
    disconnect() { cfg = { device: cfg.device }; dirty = false; persist(); },
    status() {
      if (!on()) return null;
      if (cfg.err) return { bad: !cfg.offline, text: cfg.err };
      if (dirty) return { text: 'Eşitlenmeyi bekliyor' };
      return { text: cfg.lastAt ? 'Eşitlendi ' + new Date(cfg.lastAt).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : 'Bağlı' };
    },
  };
})();

/* ---------- genel UI ---------- */
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 2600); }
let modalActions = [];
function modal(title, body, buttons) {
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML = body;
  modalActions = buttons || [];
  $('#modal-foot').innerHTML = modalActions.map((b, i) => `<button class="btn ${b.cls || ''}" data-act="modalBtn" data-i="${i}">${esc(b.label)}</button>`).join('');
  $('#modal').hidden = false;
  const first = $('#modal-body').querySelector('input,select'); if (first && matchMedia('(pointer:fine)').matches) first.focus();
}
function closeModal() { $('#modal').hidden = true; $('#modal-body').innerHTML = ''; modalActions = []; }
function confirmBox(title, text, okLabel, fn, danger) {
  modal(title, `<p>${text}</p>`, [{ label: 'Vazgeç', fn: closeModal }, { label: okLabel, cls: danger ? 'pri danger' : 'pri', fn: () => { closeModal(); fn(); } }]);
}
const val = id => { const el = document.getElementById(id); return el ? el.value : ''; };

/* ---------- görev bilgisi ---------- */
function rangeText(src, a, b) {
  if (a == null) return '';
  const n = b - a + 1;
  return src.measure === 'page' ? `s.${a}${b > a ? '–' + b : ''} · ${n} sayfa` : `Test ${a}${b > a ? '–' + b : ''} · ${n} test`;
}
function unitRange(src, u) {
  if (u.start == null || u.end == null) return src.measure === 'page' ? (u.start != null ? `s.${u.start}–?` : 'sayfa bilgisi yok') : 'miktar bilgisi yok';
  return rangeText(src, u.start, u.end);
}
function taskInfo(t) {
  if (t.kind === 'deneme') return { color: col('Deneme'), title: `${t.type} Denemesi`, sub: `Deneme ${t.type === 'TYT' ? state.settings.deneme.tyt : state.settings.deneme.ayt} dk + analiz ${state.settings.deneme.analysis} dk`, subject: 'Deneme' };
  const f = E.findUnit(state, t.unitId);
  if (!f) return { color: '#64748b', title: 'Silinmiş konu', sub: '', subject: '' };
  if (t.kind === 'review' && t.via && t.via.length) {
    const vs = (E.findUnit(state, t.via[0].unitId) || {}).src;
    const where = t.via.map(v => { const fv = E.findUnit(state, v.unitId); return (fv ? fv.unit.title + ' ' : '') + (vs ? rangeText(vs, v.from, v.to) : ''); }).join(' + ');
    return { color: col(f.src.subject), title: `Tekrar ${t.step + 1}/5 · ${f.unit.title}`, sub: `${vs ? vs.name : ''}: ${where}`, subject: f.src.subject };
  }
  if (t.kind === 'review') return { color: col(f.src.subject), title: `Tekrar ${t.step + 1}/5 · ${f.unit.title}`, sub: `${f.src.name} · ${state.settings.intervals[t.step]}. gün tekrarı`, subject: f.src.subject };
  return { color: col(f.src.subject), title: f.unit.title, sub: `${f.src.name}${f.unit.section ? ' · ' + f.unit.section : ''} · ${rangeText(f.src, t.from, t.to)}`, subject: f.src.subject };
}
function elapsed(t) { const tm = state.timer; return (t.tAcc || 0) + (tm && tm.taskId === t.id ? Date.now() - tm.start : 0); }
const clock = ms => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 3600) ? Math.floor(s / 3600) + ':' : ''}${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
function taskCard(t, opts) {
  const i = taskInfo(t), live = opts && opts.live;
  const running = state.timer && state.timer.taskId === t.id;
  let acts = '';
  if (live && !t.done) acts = `<span class="timer" data-timer="${t.id}">${elapsed(t) ? clock(elapsed(t)) : ''}</span>
    <button class="btn sm" data-act="timer" data-id="${t.id}" aria-label="Zamanlayıcı">${running ? '⏸' : '▶'}</button>
    <button class="btn sm pri" data-act="complete" data-id="${t.id}">✓ Tamamla</button>`;
  else if (t.done) acts = `<span class="chip ok">✓ ${fmtMin(t.actual)}${t.kind === 'new' && t.doneAmount !== t.amount ? ` · ${t.doneAmount}/${t.amount}` : ''}</span>${live ? `<button class="btn sm" data-act="undo" data-id="${t.id}">Geri al</button>` : ''}`;
  else if (t.missed) acts = `<span class="chip warn">Yeniden planlandı</span>`;
  return `<div class="task ${t.done ? 'done' : ''}"><span class="bar" style="background:${i.color}"></span>
    <div class="grow"><div class="t">${esc(i.title)}</div><div class="m">${esc(i.sub)}</div></div>
    <span class="chip mute">~${fmtMin(t.minutes)}</span><div class="acts">${acts}</div></div>`;
}
function groupTasks(tasks, opts) {
  const g = [['deneme', 'Deneme'], ['review', 'Aralıklı tekrar (1-3-7-14-30)'], ['new', 'Konu çalışması']];
  const out = g.map(([k, label]) => { const list = tasks.filter(t => t.kind === k); return list.length ? `<h3 style="margin-top:14px">${label}</h3>` + list.map(t => taskCard(t, opts)).join('') : ''; }).join('');
  return out || `<div class="empty">Bu gün için planlanmış görev yok.</div>`;
}

/* ---------- hesaplanan uyarılar ---------- */
function behindInfo() {
  const s = sim(), S = state.settings;
  // Her kaynağın kendi hedef tarihinde kalan işi, o tarihe kadarki günlere bölünür
  let short = 0, perDay = 0; const late = [];
  for (const src of state.sources) {
    const left = (s.atTarget || {})[src.id] || 0; if (!left) continue;
    const tg = E.targetFor(state, src);
    short += left; perDay += left / Math.max(1, E.diffDays(today(), tg) + 1);
    late.push(src.name + ' (' + fmtShort(tg) + ')');
  }
  return { short, extra: Math.ceil(perDay / S.focus), late };
}

/* ---------- GÖRÜNÜMLER ---------- */
const NAV = [['today', 'Bugün', '☀️'], ['calendar', 'Takvim', '🗓️'], ['topics', 'Konular', '📚'], ['sources', 'Kaynaklar', '📖'], ['targets', 'Hedefler', '🎯'], ['stats', 'İstatistik', '📊'], ['settings', 'Ayarlar', '⚙️']];
function renderNav() {
  $('#nav').innerHTML = `<div class="brand">YKS Asistanı<small>Sınava ${Math.max(0, E.diffDays(today(), state.settings.examDate))} gün</small>${(() => { const st = Sync.status(); return st ? `<small style="color:${st.bad ? 'var(--bad)' : 'var(--ok)'}">☁ ${esc(st.text)}</small>` : ''; })()}</div>` +
    NAV.map(([k, l, ic]) => `<button class="${view === k ? 'on' : ''}" data-act="nav" data-v="${k}"><span class="ic">${ic}</span>${l}</button>`).join('');
}
function render() {
  renderNav();
  const fn = { today: vToday, calendar: vCalendar, topics: vTopics, sources: vSources, targets: vTargets, stats: vStats, settings: vSettings }[view];
  $('#main').innerHTML = fn();
  if (view === 'topics') { const q = $('#fq'); if (q && filters._focus) { filters._focus = false; q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
}

function vToday() {
  const t = today(), S = state.settings, day = state.days[t];
  const tasks = day.tasks, planned = tasks.reduce((a, x) => a + x.minutes, 0), doneMin = tasks.filter(x => x.done).reduce((a, x) => a + (x.actual || 0), 0);
  const doneN = tasks.filter(x => x.done).length;
  const alerts = [];
  if (!S.examDateConfirmed) alerts.push(`<div class="alert info"><span class="grow">Sınav tarihi şu an <b>${fmtDate(S.examDate)}</b> olarak tahmini girildi. ÖSYM takvimi açıklanınca güncelle.</span><button class="btn sm" data-act="nav" data-v="settings">Ayarlar</button></div>`);
  const iss = E.issues(state);
  if (iss.length) alerts.push(`<div class="alert warn"><span class="grow"><b>${iss.length}</b> konuda eksik/belirsiz bilgi var (bitiş sayfası, durum). Uydurulmadı; senin girmen gerekiyor.</span><button class="btn sm" data-act="issues">Gözden geçir</button></div>`);
  const bi = behindInfo();
  if (bi.short > 0) alerts.push(`<div class="alert bad"><span class="grow">Bu kapasiteyle hedef tarihlerde toplam <b>${fmtMin(bi.short)}</b> iş kalıyor (${esc(bi.late.slice(0, 3).join(', '))}${bi.late.length > 3 ? ' +' + (bi.late.length - 3) : ''}). Yetişmek için günde yaklaşık <b>+${fmtMin(bi.extra)}</b> gerekiyor.</span><button class="btn sm" data-act="nav" data-v="targets">Hedefler</button></div>`);
  const sst = Sync.status(); if (sst && sst.bad) alerts.push(`<div class="alert bad"><span class="grow">☁ Eşitleme: ${esc(sst.text)}</span><button class="btn sm" data-act="nav" data-v="settings">Ayarlar</button></div>`);
  const lb = state.meta.lastBackup;
  if (!lb || E.diffDays(lb.slice(0, 10), t) >= 7) alerts.push(`<div class="alert info"><span class="grow">${lb ? 'Son yedek ' + fmtDate(lb.slice(0, 10)) : 'Henüz yedek alınmadı'}. Cihaz değiştirmek ve veri kaybetmemek için yedek al.</span><button class="btn sm" data-act="exportData">Yedek al</button></div>`);
  let body;
  if (day.closed) {
    const s = sim(); const tomorrow = s.days[0];
    body = `<div class="card"><div class="row between"><div><h2>Gün kapatıldı ✓</h2><div class="m sub" style="margin:4px 0 0">${doneN}/${tasks.length} görev · ${fmtMin(doneMin)} çalışma. Kalanlar yeniden planlandı.</div></div>
      <button class="btn" data-act="reopenDay">Günü yeniden aç</button></div></div>
      <div class="card"><div class="row between"><h2>Yarının planı · ${tomorrow ? fmtDate(tomorrow.date) : ''}</h2><span class="chip">${tomorrow ? fmtMin(tomorrow.total) : ''}</span></div>${tomorrow ? groupTasks(tomorrow.tasks) : '<div class="empty">Sınava kadar plan kalmadı.</div>'}</div>`;
  } else {
    body = `<div class="card">${groupTasks(tasks, { live: true })}</div>
      <div class="row" style="justify-content:flex-end"><button class="btn big" data-act="replan">↻ Yeniden planla</button><button class="btn big pri" data-act="endDay">GÜNÜ BİTİR</button></div>`;
  }
  return `<h1>Bugün · ${fmtDate(t, false)} ${WD[E.weekday(t)]}</h1><p class="sub">Plan, kapasitene, hedef tarihine ve öğrenilmiş hızına göre otomatik oluşturuldu.</p>
    <div class="grid g4" style="margin-bottom:14px">
      <div class="stat"><b>${Math.max(0, E.diffDays(t, S.examDate))}</b><span>gün kaldı (YKS)</span></div>
      <div class="stat"><b>${fmtMin(planned)}</b><span>planlanan / kapasite ${fmtMin(E.capacity(S, t))}</span></div>
      <div class="stat"><b>${fmtMin(doneMin)}</b><span>bugün çalışılan</span></div>
      <div class="stat"><b>${doneN}/${tasks.length}</b><span>görev tamamlandı</span></div>
    </div>${alerts.join('')}${body}`;
}

function vCalendar() {
  const t = today();
  if (!calCursor) calCursor = t.slice(0, 7);
  const [y, m] = calCursor.split('-').map(Number);
  const first = `${calCursor}-01`;
  const startOff = (E.weekday(first) + 6) % 7;
  const gridStart = E.addDays(first, -startOff);
  const s = sim(); const fmap = {}; s.days.forEach(d => fmap[d.date] = d);
  const logsBy = {}; state.logs.forEach(l => logsBy[l.date] = (logsBy[l.date] || 0) + l.minutes);
  let cells = WDS.slice(1).concat(WDS[0]).map(w => `<div class="hd">${w}</div>`).join('');
  let monthPlan = 0, monthDone = 0;
  for (let i = 0; i < 42; i++) {
    const d = E.addDays(gridStart, i), inM = d.slice(0, 7) === calCursor;
    const off = state.settings.offDays.includes(d);
    let inner = '';
    if (d < t) {
      const mins = logsBy[d] || 0; if (inM) monthDone += mins;
      inner = mins ? `<div class="mins">✓ ${fmtMin(mins)}</div>` : (state.days[d] ? `<div class="mins">—</div>` : '');
    } else if (d > state.settings.examDate) inner = '';
    else if (d === state.settings.examDate) inner = `<span class="tag">YKS</span>`;
    else {
      const fd = fmap[d]; if (fd) {
        if (inM) monthPlan += fd.total;
        const bySub = {}; fd.tasks.forEach(x => { const sub = x.kind === 'deneme' ? 'Deneme' : taskInfo(x).subject; bySub[sub] = (bySub[sub] || 0) + x.minutes; });
        const tot = fd.total || 1;
        const den = fd.tasks.find(x => x.kind === 'deneme'); const rv = fd.tasks.filter(x => x.kind === 'review').length;
        inner = `${den ? `<span class="tag">${den.type} deneme</span>` : ''}<div class="mins">${fmtMin(fd.total)}${rv ? ` · ${rv} tekrar` : ''}</div>
          <div class="stack">${Object.entries(bySub).map(([k, v]) => `<i style="width:${v / tot * 100}%;background:${col(k)}"></i>`).join('')}</div>`;
      }
    }
    cells += `<button class="c ${inM ? '' : 'out'} ${d === t ? 'today' : ''} ${off ? 'off' : ''}" data-act="dayDetail" data-d="${d}"><div class="dn"><span>${+d.slice(8)}</span>${off ? '<span class="m">izin</span>' : ''}</div>${inner}</button>`;
  }
  return `<h1>Aylık Takvim</h1><p class="sub">Gelecek günler motorun simülasyonundan gelir; her değişiklikte yeniden hesaplanır. Güne dokun: ayrıntı, izin günü, özel süre.</p>
    <div class="row between" style="margin-bottom:12px"><div class="row"><button class="btn" data-act="calMove" data-n="-1">‹</button><h2 style="min-width:150px;text-align:center">${MONTHS[m - 1]} ${y}</h2><button class="btn" data-act="calMove" data-n="1">›</button><button class="btn sm" data-act="calMove" data-n="0">Bugün</button></div>
    <div class="row"><span class="chip">Plan: ${fmtMin(monthPlan)}</span><span class="chip ok">Yapılan: ${fmtMin(monthDone)}</span></div></div>
    <div class="cal">${cells}</div>
    <div class="legend">${Object.keys(COLORS).map(k => `<span class="row" style="gap:6px"><span class="dot" style="background:${col(k)}"></span>${k}</span>`).join('')}</div>`;
}
function dayDetail(d) {
  const t = today(), S = state.settings;
  let tasks = [], title = `${fmtDate(d)} ${WD[E.weekday(d)]}`;
  if (d <= t && state.days[d]) tasks = state.days[d].tasks;
  else { const f = sim().days.find(x => x.date === d); tasks = f ? f.tasks : []; }
  const isFuture = d > t, off = S.offDays.includes(d);
  const custom = S.dayCap[d];
  const ctl = isFuture && d < S.examDate ? `<div class="card" style="margin-top:12px"><div class="form">
      <label class="f">Bu günün çalışma süresi (dk)<input id="dcap" type="number" min="0" step="10" value="${custom != null ? custom : S.cap[E.weekday(d)]}"></label>
      <label class="f row" style="flex-direction:row;align-items:center;gap:10px;margin-top:22px"><input id="doff" type="checkbox" ${off ? 'checked' : ''}> İzin / tatil günü</label></div>
      <p class="m" style="color:var(--mute);margin:8px 0 0">Varsayılan ${WD[E.weekday(d)]}: ${S.cap[E.weekday(d)]} dk (verim %${Math.round(S.focus * 100)} uygulanır).</p></div>` : '';
  const tot = tasks.reduce((a, x) => a + x.minutes, 0);
  modal(title, `<p class="m" style="color:var(--mute)">${tasks.length} görev · ${fmtMin(tot)}</p>${groupTasks(tasks)}${ctl}`,
    isFuture && d < S.examDate ? [{ label: custom != null ? 'Varsayılana dön' : 'Kapat', fn: () => { if (custom != null) { delete S.dayCap[d]; save(); render(); } closeModal(); } },
      { label: 'Kaydet', cls: 'pri', fn: () => {
        const v = Math.max(0, Math.round(num(val('dcap'), S.cap[E.weekday(d)])));
        if (v !== S.cap[E.weekday(d)]) S.dayCap[d] = v; else delete S.dayCap[d];
        const o = $('#doff').checked; S.offDays = S.offDays.filter(x => x !== d); if (o) S.offDays.push(d); S.offDays.sort();
        save(); closeModal(); render(); toast('Gün ayarı kaydedildi, plan yeniden hesaplandı');
      } }] : [{ label: 'Kapat', fn: closeModal }]);
}

function matchesFilters(src, u) {
  if (filters.exam !== 'all' && !src.exam.includes(filters.exam)) return false;
  if (filters.subject !== 'all' && src.subject !== filters.subject) return false;
  if (filters.status !== 'all' && u.status !== filters.status) return false;
  if (filters.q && !(u.title + ' ' + u.section + ' ' + src.name).toLocaleLowerCase('tr').includes(filters.q.toLocaleLowerCase('tr'))) return false;
  return true;
}
function examProgress(exam) {
  let tot = 0, done = 0;
  for (const s of state.sources) if (s.exam.includes(exam) && s.measure === 'page') { const p = E.sourceProgress(state, s); tot += p.total; done += p.done; }
  return tot ? done / tot : 0;
}
function unitRow(src, u, uf) {
  const st = STATUS[u.status] || STATUS.todo;
  const a = E.unitAmount(u);
  let extra = '';
  if (u.status === 'doing' && a) extra = ` · ${u.tests && src.measure === 'page' ? `~${Math.round(u.done / a * u.tests)}/${u.tests} test` : `${u.done}/${a}`}`;
  const when = u.status === 'done' || u.status === 'review' ? (u.doneDate ? 'bitti ' + fmtShort(u.doneDate) : '') : (uf[u.id] ? 'tahmini ' + fmtShort(uf[u.id]) : (E.PLANNABLE[u.status] && a == null ? '<span class="chip bad">bilgi eksik</span>' : ''));
  return `<div class="unit" data-act="editUnit" data-id="${u.id}"><span class="dot" style="background:${col(src.subject)}"></span>
    <div class="grow"><div style="font-weight:650">${esc(u.title)}</div><div class="m" style="color:var(--mute);font-size:13px">${esc(unitRange(src, u))}${u.tests ? ` · ${u.tests} test` : ''}${extra}${u.note ? ' · ' + esc(u.note) : ''}</div></div>
    <span class="m" style="font-size:12.5px;color:var(--mute)">${when}</span><span class="chip ${st[1]}">${st[0]}</span></div>`;
}
function vTopics() {
  const uf = sim().unitFinish;
  const subjects = [...new Set(state.sources.map(s => s.subject))];
  let html = '';
  for (const sub of subjects) {
    let block = '';
    for (const src of state.sources.filter(s => s.subject === sub)) {
      const units = src.units.filter(u => matchesFilters(src, u));
      if (!units.length) continue;
      let sec = null, rows = '';
      for (const u of units) { if (u.section !== sec) { sec = u.section; rows += `<div class="sec">${esc(sec)}</div>`; } rows += unitRow(src, u, uf); }
      const p = E.sourceProgress(state, src);
      block += `<details class="src card" ${filters.q || filters.status !== 'all' ? 'open' : ''}><summary class="row between"><div class="grow"><b>${esc(src.name)}</b> <span class="chip mute">${src.exam}</span><div class="prog" style="margin-top:8px"><i style="width:${p.pct * 100}%;background:${col(sub)}"></i></div></div><span class="chip">%${Math.round(p.pct * 100)}</span></summary>${rows}</details>`;
    }
    if (block) html += `<h3 style="margin-top:18px"><span class="dot" style="background:${col(sub)}"></span> ${sub}</h3>${block}`;
  }
  const seg = (k, opts) => `<div class="seg">${opts.map(([v, l]) => `<button class="${filters[k] === v ? 'on' : ''}" data-act="filter" data-k="${k}" data-v="${v}">${l}</button>`).join('')}</div>`;
  return `<h1>TYT-AYT Konu Takibi</h1><p class="sub">Konuya dokunarak durumunu, sayfalarını ve ilerlemesini düzenle.</p>
    <div class="grid g4" style="margin-bottom:14px"><div class="stat"><b>%${Math.round(examProgress('TYT') * 100)}</b><span>TYT sayfa ilerlemesi</span></div><div class="stat"><b>%${Math.round(examProgress('AYT') * 100)}</b><span>AYT sayfa ilerlemesi</span></div>
    <div class="stat"><b>${state.sources.reduce((a, s) => a + s.units.filter(u => u.status === 'done' || u.status === 'review').length, 0)}</b><span>biten konu</span></div><div class="stat"><b>${state.sources.reduce((a, s) => a + s.units.filter(u => E.PLANNABLE[u.status]).length, 0)}</b><span>kalan konu</span></div></div>
    <div class="row" style="margin-bottom:12px">${seg('exam', [['all', 'Tümü'], ['TYT', 'TYT'], ['AYT', 'AYT']])}
      <select style="width:auto" data-change="filterSel" data-k="subject"><option value="all">Tüm dersler</option>${subjects.map(s => `<option ${filters.subject === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
      <select style="width:auto" data-change="filterSel" data-k="status"><option value="all">Tüm durumlar</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${filters.status === k ? 'selected' : ''}>${v[0]}</option>`).join('')}</select>
      <input id="fq" class="grow" style="max-width:260px" placeholder="Konu ara…" value="${esc(filters.q)}" data-input="filterQ"></div>
    ${html || '<div class="empty card">Filtreye uyan konu yok.</div>'}`;
}

function vSources() {
  const s = sim();
  if (openSrc) { const src = state.sources.find(x => x.id === openSrc); if (src) return vSourceDetail(src, s); openSrc = null; }
  const cards = state.sources.map(src => {
    const p = E.sourceProgress(state, src), sp = state.speed[src.id];
    let remAmt = 0; src.units.forEach(u => { const r = E.unitRemaining(u); if (r) remAmt += r; });
    const unit = src.measure === 'page' ? 'sayfa' : 'test';
    return `<div class="card" data-act="openSrc" data-id="${src.id}" style="cursor:pointer"><div class="row between"><div class="grow"><b>${esc(src.name)}</b></div><span class="chip mute">${src.exam}</span></div>
      <div class="prog" style="margin:10px 0"><i style="width:${p.pct * 100}%;background:${col(src.subject)}"></i></div>
      <div class="m" style="color:var(--mute);font-size:13.5px">%${Math.round(p.pct * 100)} · kalan ${remAmt} ${unit}${src.reviewOnly ? '' : ` (~${fmtMin(s.remaining[src.id])})`}${p.unknown ? ` · <span style="color:var(--bad)">${p.unknown} konu bilgi eksik</span>` : ''}<br>
      Hız: ${E.rate(state, src).toFixed(1)} dk/${unit} ${sp && sp.n ? `(öğrenildi, ${sp.n} kayıt)` : '(başlangıç tahmini)'} · ${src.reviewOnly ? '<b>Tekrar kaynağı:</b> TYT Matematik tekrarlarıyla ilerler' : 'Bitiş: ' + (s.finish[src.id] ? fmtDate(s.finish[src.id]) : (s.remaining[src.id] ? 'sınava yetişmiyor' : 'tamam'))}</div></div>`;
  }).join('');
  return `<div class="row between"><div><h1>Kaynaklar</h1><p class="sub">Kitaplar, bölümler, sayfa aralıkları ve öğrenilen hızlar.</p></div><button class="btn pri" data-act="addSource">+ Kaynak ekle</button></div><div class="grid g2">${cards}</div>`;
}
function vSourceDetail(src, s) {
  const uf = s.unitFinish; let sec = null, rows = '';
  src.units.forEach(u => { if (u.section !== sec) { sec = u.section; rows += `<div class="sec">${esc(sec || 'Bölümsüz')}</div>`; } rows += unitRow(src, u, uf); });
  return `<button class="btn sm" data-act="closeSrc">‹ Kaynaklar</button>
    <div class="row between" style="margin:12px 0"><div><h1>${esc(src.name)}</h1><p class="sub" style="margin:0">${src.exam} · ${src.subject} · ölçü: ${src.measure === 'page' ? 'sayfa' : 'test'}</p></div>
    <div class="row"><button class="btn" data-act="editSource" data-id="${src.id}">Düzenle</button><button class="btn pri" data-act="addUnit" data-id="${src.id}">+ Konu ekle</button></div></div>
    <div class="card">${rows || '<div class="empty">Henüz konu yok.</div>'}</div>`;
}
function sourceForm(src) {
  src = src || { name: '', exam: 'TYT', subject: 'Matematik', measure: 'page', prior: 8 };
  return `<div class="form"><label class="f" style="grid-column:1/-1">Kaynak adı<input id="s_name" value="${esc(src.name)}"></label>
    <label class="f">Sınav<select id="s_exam">${['TYT', 'AYT', 'TYT+AYT'].map(x => `<option ${src.exam === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
    <label class="f">Ders<input id="s_subject" list="subjList" value="${esc(src.subject)}"><datalist id="subjList">${SUBJECTS.map(x => `<option>${x}</option>`).join('')}</datalist></label>
    <label class="f">Ölçü birimi<select id="s_measure"><option value="page" ${src.measure === 'page' ? 'selected' : ''}>Sayfa</option><option value="test" ${src.measure === 'test' ? 'selected' : ''}>Test</option></select></label>
    <label class="f">Başlangıç hız tahmini (dk/birim)<input id="s_prior" type="number" step="0.5" min="0.5" value="${src.prior}"></label>
    ${src.measure === 'page' && (src.units || []).some(u => u.tests && E.unitAmount(u)) ? `<label class="f">…veya 1 test kaç dakika sürüyor?<input id="s_tmin" type="number" min="1" placeholder="örn. 35"></label>` : ''}</div>
    <p class="m" style="color:var(--mute)">Hız tahmini sadece ilk kayıtlara kadar kullanılır; tamamladığın her görevle uygulama gerçek hızını öğrenir.</p>`;
}
function readSourceForm(src) {
  const name = val('s_name').trim(), subject = val('s_subject').trim();
  let prior = num(val('s_prior'), NaN);
  const tmin = num(val('s_tmin'), NaN);
  if (src && tmin > 0) { // test süresinden sayfa süresi: bu kitaptaki toplam test / toplam sayfa oranıyla
    let tests = 0, pages = 0; for (const u of src.units) { const a = E.unitAmount(u); if (u.tests && a) { tests += u.tests; pages += a; } }
    if (pages) prior = Math.round(tmin * tests / pages * 10) / 10;
  }
  if (!name || !subject || !(prior > 0)) { toast('Ad, ders ve geçerli bir hız tahmini gerekli'); return null; }
  return { name, subject, exam: val('s_exam'), measure: val('s_measure'), prior };
}
function unitForm(src, u) {
  const isNew = !u; u = u || { section: (src.units[src.units.length - 1] || {}).section || '', title: '', start: '', end: '', tests: '', status: 'todo', done: 0, note: '' };
  const a = E.unitAmount(u);
  const lbl = src.measure === 'page' ? 'sayfa' : 'test';
  return `<div class="form"><label class="f" style="grid-column:1/-1">Konu adı<input id="u_title" value="${esc(u.title)}"></label>
    <label class="f" style="grid-column:1/-1">Bölüm<input id="u_section" value="${esc(u.section)}"></label>
    <label class="f">Başlangıç ${lbl}<input id="u_start" type="number" min="0" value="${u.start == null ? '' : u.start}"></label>
    <label class="f">Bitiş ${lbl}<input id="u_end" type="number" min="0" value="${u.end == null ? '' : u.end}"></label>
    <label class="f">Test sayısı<input id="u_tests" type="number" min="0" value="${u.tests == null ? '' : u.tests}"></label>
    <label class="f">Durum<select id="u_status">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${u.status === k ? 'selected' : ''}>${v[0]}</option>`).join('')}</select></label>
    <label class="f">Tamamlanan ${lbl}${a ? ` (/${a})` : ''}<input id="u_done" type="number" min="0" value="${u.done || 0}"></label>
    ${src.measure === 'page' ? `<label class="f">…veya çözülen test<input id="u_dtests" type="number" min="0" placeholder="${u.tests ? '0-' + u.tests : 'test sayısı gir'}"></label>` : ''}
    <label class="f" style="grid-column:1/-1">Not<input id="u_note" value="${esc(u.note)}"></label>
    ${!isNew && u.status !== 'done' && u.status !== 'review' ? `<label class="f row" style="flex-direction:row;gap:10px;grid-column:1/-1"><input id="u_rev" type="checkbox" checked> "Bitti" yaparsam 1-3-7-14-30 tekrarlarını başlat</label>` : ''}</div>`;
}
function saveUnit(src, u) {
  const isNew = !u;
  const title = val('u_title').trim(); if (!title) { toast('Konu adı gerekli'); return false; }
  const sRaw = val('u_start'), eRaw = val('u_end');
  const start = sRaw === '' ? null : Math.round(num(sRaw, NaN)), end = eRaw === '' ? null : Math.round(num(eRaw, NaN));
  if ((start != null && !(start >= 0)) || (end != null && !(end >= 0))) { toast('Sayfa/test numaraları geçersiz'); return false; }
  if (start != null && end != null && end < start) { toast('Bitiş, başlangıçtan küçük olamaz'); return false; }
  if (end != null && start == null) { toast('Bitiş varsa başlangıç da girilmeli'); return false; }
  const tests = val('u_tests') === '' ? null : Math.round(num(val('u_tests'), 0));
  const status = val('u_status');
  const prevStatus = u ? u.status : null;
  if (!u) { u = { id: src.id + '-' + E.uid('u'), done: 0 }; src.units.push(u); }
  Object.assign(u, { title, section: val('u_section').trim(), start, end, tests, note: val('u_note').trim(), status });
  const a = E.unitAmount(u);
  let done = Math.round(num(val('u_done'), 0));
  const dt = $('#u_dtests') ? val('u_dtests') : '';
  if (dt !== '' && a && tests) done = Math.round(a * clampN(num(dt, 0), 0, tests) / tests);
  else if (dt !== '' && !tests) { toast('Test sayısından hesaplamak için test sayısını gir'); }
  done = a ? clampN(done, 0, a) : 0;
  if (status === 'done' || status === 'review') { done = a || 0; u.doneDate = u.doneDate || today(); }
  else if (status === 'todo' || status === 'unknown') { if (done > 0 && status === 'todo') u.status = 'doing'; }
  if (a && done >= a && E.PLANNABLE[u.status]) { u.status = 'done'; u.doneDate = today(); }
  u.done = done;
  if (u.status !== 'done' && u.status !== 'review') { delete u.doneDate; state.reviews = state.reviews.filter(r => r.unitId !== u.id || r.done); }
  if (u.status === 'review' && prevStatus !== 'review') E.startReviewCycle(state, u.id, E.addDays(today(), -1));
  if (u.status === 'done' && prevStatus !== 'done' && !isNew && $('#u_rev') && $('#u_rev').checked) E.startReviewCycle(state, u.id, today());
  return true;
}
const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
function afterDataChange(msg) {
  const t = today(); if (state.days[t] && !state.days[t].closed) { stopTimer(); E.replanToday(state, t); }
  save(); render(); if (msg) toast(msg);
}
function editUnit(id) {
  const f = E.findUnit(state, id); if (!f) return;
  const { src, unit } = f;
  const pend = state.reviews.filter(r => r.unitId === id && !r.done);
  const via = (unit.reviewVia || []).map(x => E.findUnit(state, x)).filter(Boolean).map(x => esc(x.src.name + ' – ' + x.unit.title));
  modal(unit.title, unitForm(src, unit) + (via.length ? `<p class="m" style="color:var(--mute)">Tekrarları şuradan yapılır: ${via.join(', ')}</p>` : '') + (pend.length ? `<p class="m" style="color:var(--mute)">Bekleyen tekrarlar: ${pend.map(r => fmtShort(r.due)).join(', ')}</p>` : ''), [
    { label: 'Sil', cls: 'danger', fn: () => confirmBox('Konuyu sil', `"${esc(unit.title)}" silinsin mi? Bu konuya ait tekrarlar da silinir.`, 'Sil', () => {
      src.units = src.units.filter(u => u.id !== id); state.reviews = state.reviews.filter(r => r.unitId !== id); afterDataChange('Konu silindi');
    }, true) },
    ...(unit.status === 'done' ? [{ label: 'Tekrar döngüsü başlat', fn: () => { E.startReviewCycle(state, id, today()); closeModal(); afterDataChange('1-3-7-14-30 tekrarları planlandı'); } }] : []),
    { label: 'Kaydet', cls: 'pri', fn: () => { if (saveUnit(src, unit)) { closeModal(); afterDataChange('Konu güncellendi, plan yenilendi'); } } }]);
}

function vTargets() {
  const S = state.settings, s = sim(), rep = E.targetsReport(state, s), bi = behindInfo();
  const allDone = rep.rows.every(r => !r.remMin);
  const finishTxt = rep.allFinish === 'never' ? 'sınava yetişmiyor' : (rep.allFinish ? fmtDate(rep.allFinish) : (allDone ? 'tamamlandı' : '—'));
  const rows = rep.rows.map(r => {
    const tgt = state.targets.find(x => x.srcId === r.src.id);
    const status = r.src.reviewOnly ? '<span class="chip">Tekrar kaynağı</span>' : !r.remMin ? (r.unknown ? '<span class="chip warn">Bilgi eksik</span>' : '<span class="chip ok">Tamam</span>') : r.onTrack ? '<span class="chip ok">Yetişiyor</span>' : '<span class="chip bad">Gecikiyor</span>';
    return `<tr><td><span class="dot" style="background:${col(r.src.subject)}"></span> ${esc(r.src.name)}${r.unknown ? ` <span class="chip bad">${r.unknown} eksik</span>` : ''}</td><td class="num">%${Math.round(r.pct * 100)}</td>
      <td class="num">${r.remAmt} ${r.src.measure === 'page' ? 'sf' : 'test'}</td><td class="num">${hrs(r.remMin)}</td>
      <td><input type="date" value="${r.target}" data-change="srcTarget" data-id="${r.src.id}" style="min-width:150px">${tgt ? `<button class="icon-btn" data-act="clearTarget" data-id="${r.src.id}" title="Genel hedefe dön">↺</button>` : ''}</td>
      <td>${r.finish ? fmtDate(r.finish) : (r.remMin ? 'yetişmiyor' : '—')}</td><td class="num">${r.remMin ? fmtMin(r.perDay) : '—'}</td><td>${status}</td></tr>`;
  }).join('');
  const subjT = state.targets.filter(x => x.subject && !x.srcId);
  return `<h1>Hedefler ve Yetişme Hesabı</h1><p class="sub">Kalan iş, öğrenilen hızınla süreye çevrilir; tekrarlar ve denemeler düşüldükten sonra kalan kapasiteyle simüle edilir.</p>
    <div class="grid g4" style="margin-bottom:14px">
      <div class="stat"><b>${Math.max(0, E.diffDays(today(), S.examDate))} gün</b><span>YKS: ${fmtDate(S.examDate)}</span></div>
      <div class="stat"><b>${fmtMin(rep.totRem)}</b><span>kalan konu çalışması</span></div>
      <div class="stat"><b>${fmtMin(rep.availToTarget)}</b><span>hedefe kadar net kapasite</span></div>
      <div class="stat"><b>${finishTxt}</b><span>tüm konuların tahmini bitişi</span></div></div>
    <div class="card"><div class="row between"><div class="grow"><h2>Genel konu bitirme hedefi</h2><p class="m" style="color:var(--mute);margin:4px 0 0">Kendi hedefi olmayan bütün kaynaklar için geçerli. Nisan denemeleri bundan sonra yoğunlaşır.</p></div>
      <input type="date" value="${S.targetDate}" data-change="globalTarget" style="max-width:180px"></div>
      ${bi.short > 0 ? `<div class="alert bad" style="margin:12px 0 0"><span>Hedef tarihte <b>${fmtMin(bi.short)}</b> iş kalıyor. Yetişmek için günlük kapasiteyi yaklaşık <b>+${fmtMin(bi.extra)}</b> artır, hedefi ileri al ya da kaynak azalt.</span></div>` : `<div class="alert info" style="margin:12px 0 0">Mevcut kapasiteyle bütün hedeflere yetişiliyor.</div>`}</div>
    <div class="card tbl"><table><thead><tr><th>Kaynak</th><th class="num">İlerleme</th><th class="num">Kalan</th><th class="num">Süre</th><th>Hedef</th><th>Tahmini bitiş</th><th class="num">Gereken/gün</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
    <div class="card"><h2 style="margin-bottom:10px">Ders hedefleri</h2>
      ${subjT.map(x => `<div class="row between unit"><span><span class="dot" style="background:${col(x.subject)}"></span> ${esc(x.subject)}: ${fmtDate(x.date)}</span><button class="btn sm danger" data-act="delSubjTarget" data-s="${esc(x.subject)}">Kaldır</button></div>`).join('') || '<p class="m" style="color:var(--mute)">Ders bazlı hedef yok.</p>'}
      <div class="row" style="margin-top:10px"><select id="st_sub" style="width:auto">${[...new Set(state.sources.map(s => s.subject))].map(x => `<option>${x}</option>`).join('')}</select><input id="st_date" type="date" style="width:auto" value="${S.targetDate}"><button class="btn" data-act="addSubjTarget">Ders hedefi ekle</button></div></div>`;
}

function barChart(data, opts) {
  const W = 640, H = 170, pad = 24, n = data.length || 1, bw = (W - pad) / n;
  const max = Math.max(60, ...data.map(d => d.v), opts && opts.line ? opts.line : 0);
  const bars = data.map((d, i) => { const h = d.v / max * (H - 30); return `<rect x="${pad + i * bw + 2}" y="${H - 18 - h}" width="${Math.max(2, bw - 4)}" height="${h}" rx="3" fill="${d.c || 'var(--pri)'}"><title>${d.l}: ${fmtMin(d.v)}</title></rect>` + (i % Math.ceil(n / 10) === 0 ? `<text x="${pad + i * bw + bw / 2}" y="${H - 4}" text-anchor="middle">${d.s}</text>` : ''); }).join('');
  const grid = [0.5, 1].map(f => `<line x1="${pad}" x2="${W}" y1="${H - 18 - f * (H - 30)}" y2="${H - 18 - f * (H - 30)}" stroke="var(--line)"/><text x="0" y="${H - 14 - f * (H - 30)}">${hrs(max * f)}</text>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img">${grid}${bars}</svg>`;
}
function lineChart(series) {
  const W = 640, H = 170, pad = 28; const all = series.flatMap(s => s.pts.map(p => p.y));
  if (!all.length) return '<div class="empty">Henüz net girilmiş deneme yok.</div>';
  const max = Math.max(...all) * 1.1 || 1, min = Math.min(0, ...all);
  const n = Math.max(...series.map(s => s.pts.length), 2);
  const X = i => pad + i * (W - pad - 10) / (n - 1), Y = v => H - 20 - (v - min) / (max - min) * (H - 34);
  return `<svg viewBox="0 0 ${W} ${H}" width="100%">${series.map(s => `<polyline fill="none" stroke="${s.c}" stroke-width="2.5" points="${s.pts.map((p, i) => X(i) + ',' + Y(p.y)).join(' ')}"/>` + s.pts.map((p, i) => `<circle cx="${X(i)}" cy="${Y(p.y)}" r="4" fill="${s.c}"><title>${s.name} ${fmtShort(p.d)}: ${p.y}</title></circle><text x="${X(i)}" y="${Y(p.y) - 8}" text-anchor="middle">${p.y}</text>`).join('')).join('')}</svg>`;
}
function vStats() {
  const t = today(), L = state.logs;
  const byDay = {}; L.forEach(l => byDay[l.date] = (byDay[l.date] || 0) + l.minutes);
  const total = L.reduce((a, l) => a + l.minutes, 0);
  let last7 = 0, last14 = 0; for (let i = 0; i < 14; i++) { const v = byDay[E.addDays(t, -i)] || 0; if (i < 7) last7 += v; last14 += v; }
  let streak = 0; for (let i = byDay[t] ? 0 : 1; byDay[E.addDays(t, -i)]; i++) streak++;
  const days30 = []; for (let i = 29; i >= 0; i--) { const d = E.addDays(t, -i); days30.push({ v: byDay[d] || 0, l: fmtDate(d), s: +d.slice(8) }); }
  const subj = {}; state.sources.forEach(s => { const p = E.sourceProgress(state, s); if (s.measure !== 'page') return; const o = subj[s.subject] || (subj[s.subject] = { t: 0, d: 0 }); o.t += p.total; o.d += p.done; });
  const subjMin = {}; L.forEach(l => { if (l.subject) subjMin[l.subject] = (subjMin[l.subject] || 0) + l.minutes; });
  const q = {}; L.filter(l => l.questions > 0).forEach(l => { const o = q[l.subject] || (q[l.subject] = { q: 0, c: 0, m: 0, cn: 0 }); o.q += l.questions; o.m += l.minutes; if (l.correct > 0) { o.c += l.correct; o.cn += l.questions; } });
  const speedRows = state.sources.map(s => { const sp = state.speed[s.id]; const u = s.measure === 'page' ? 'sayfa' : 'test';
    return `<tr><td>${esc(s.name)}</td><td class="num">${s.prior} dk/${u}</td><td class="num"><b>${E.rate(state, s).toFixed(1)}</b> dk/${u}</td><td class="num">${sp ? sp.n : 0}</td></tr>`; }).join('');
  const den = state.denemeler.filter(d => d.net != null).sort((a, b) => a.date < b.date ? -1 : 1);
  const doneUnits = L.filter(l => l.kind === 'new').length;
  return `<h1>İstatistik</h1><p class="sub">Bütün değerler kayıtlarından otomatik hesaplanır.</p>
    <div class="grid g4" style="margin-bottom:14px"><div class="stat"><b>${fmtMin(total)}</b><span>toplam çalışma</span></div><div class="stat"><b>${fmtMin(last7)}</b><span>son 7 gün</span></div>
    <div class="stat"><b>${fmtMin(last14 / 14)}</b><span>günlük ort. (14 gün)</span></div><div class="stat"><b>${streak} gün</b><span>kesintisiz seri</span></div></div>
    <div class="card"><h2 style="margin-bottom:8px">Son 30 gün</h2>${barChart(days30)}</div>
    <div class="grid g2"><div class="card"><h2 style="margin-bottom:10px">Ders ilerlemesi (sayfa)</h2>${Object.entries(subj).map(([k, o]) => `<div style="margin-bottom:10px"><div class="row between"><span><span class="dot" style="background:${col(k)}"></span> ${k}</span><span class="m">${o.d}/${o.t} · ${fmtMin(subjMin[k] || 0)}</span></div><div class="prog"><i style="width:${o.t ? o.d / o.t * 100 : 0}%;background:${col(k)}"></i></div></div>`).join('')}</div>
    <div class="card"><h2 style="margin-bottom:10px">Soru çözme hızı</h2>${Object.keys(q).length ? `<table><tr><th>Ders</th><th class="num">Soru</th><th class="num">sn/soru</th><th class="num">Doğruluk</th></tr>${Object.entries(q).map(([k, o]) => `<tr><td>${esc(k)}</td><td class="num">${o.q}</td><td class="num">${Math.round(o.m * 60 / o.q)}</td><td class="num">${o.cn ? '%' + Math.round(o.c / o.cn * 100) : '—'}</td></tr>`).join('')}</table>` : '<p class="m" style="color:var(--mute)">Görev tamamlarken soru sayısı girdiğinde burada otomatik hesaplanır.</p>'}
    <p class="m" style="color:var(--mute)">${doneUnits} konu görevi tamamlandı.</p></div></div>
    <div class="card tbl"><h2 style="margin-bottom:8px">Öğrenilen çalışma hızı</h2><table><tr><th>Kaynak</th><th class="num">Başlangıç tahmini</th><th class="num">Şu anki</th><th class="num">Kayıt</th></tr>${speedRows}</table></div>
    <div class="card"><h2 style="margin-bottom:8px">Deneme netleri</h2>${lineChart([{ name: 'TYT', c: '#4f46e5', pts: den.filter(d => d.type === 'TYT').map(d => ({ d: d.date, y: d.net })) }, { name: 'AYT', c: '#ef4444', pts: den.filter(d => d.type === 'AYT').map(d => ({ d: d.date, y: d.net })) }])}
      <div class="legend"><span><span class="dot" style="background:#4f46e5"></span> TYT</span><span><span class="dot" style="background:#ef4444"></span> AYT</span></div></div>`;
}

function vSettings() {
  const S = state.settings, D = S.deneme;
  const mOrder = [9, 10, 11, 12, 1, 2, 3, 4, 5, 6];
  const daySel = (i) => `<select id="dd${i}"><option value="">—</option>${[1, 2, 3, 4, 5, 6, 0].map(w => `<option value="${w}" ${D.days[i] === w ? 'selected' : ''}>${WD[w]}</option>`).join('')}</select>`;
  const snaps = snapshots();
  return `<h1>Ayarlar</h1><p class="sub">Kaydettiğinde bugünün kalan görevleri ve bütün gelecek plan yeniden hesaplanır.</p>
  <div class="card"><h2 style="margin-bottom:12px">Sınav ve hedef</h2><div class="form">
    <label class="f">YKS tarihi<input id="st_exam" type="date" value="${S.examDate}"></label>
    <label class="f row" style="flex-direction:row;gap:10px;align-items:center;margin-top:22px"><input id="st_examok" type="checkbox" ${S.examDateConfirmed ? 'checked' : ''}> Tarih ÖSYM'den doğrulandı</label>
    <label class="f">TYT konuları bitiş hedefi<input id="st_tyt" type="date" value="${S.examTarget.TYT || ''}"></label>
    <label class="f">AYT konularına başlama<input id="st_ayts" type="date" value="${S.examStart.AYT || ''}"></label>
    <label class="f">Genel hedef (AYT ve diğerleri)<input id="st_target" type="date" value="${S.targetDate}"></label></div>
    <p class="m" style="color:var(--mute);margin:8px 0 0">Kaynağa özel hedefler (örn. Geometri) Hedefler ekranından değiştirilir. Boş bırakılan alan kullanılmaz.</p></div>
  <div class="card"><h2 style="margin-bottom:4px">Günlük kapasite (dakika)</h2><p class="m" style="color:var(--mute);margin:0 0 12px">Masada geçireceğin toplam süre. Verim oranı mola/dağılma payını düşer.</p><div class="form">
    ${[1, 2, 3, 4, 5, 6, 0].map(w => `<label class="f">${WD[w]}<input id="cap${w}" type="number" min="0" step="10" value="${S.cap[w]}"></label>`).join('')}
    <label class="f">Verim oranı (%)<input id="st_focus" type="number" min="30" max="100" value="${Math.round(S.focus * 100)}"></label></div>
    <p class="m" style="color:var(--mute)">Haftalık net kapasite: <b>${fmtMin(S.cap.reduce((a, b) => a + b, 0) * S.focus)}</b></p></div>
  <div class="card"><h2 style="margin-bottom:12px">Gün düzeni</h2><div class="form">
    <label class="f">Günde en fazla ders<input id="st_maxsub" type="number" min="1" max="8" value="${S.maxSubjects}"></label>
    <label class="f">Günde en fazla kaynak<input id="st_maxsrc" type="number" min="1" max="10" value="${S.maxSources}"></label>
    <label class="f">Ders başına günlük üst sınır (dk)<input id="st_maxper" type="number" min="30" step="10" value="${S.maxPerSubject}"></label>
    <label class="f">En kısa blok (dk)<input id="st_minb" type="number" min="10" step="5" value="${S.minBlock}"></label>
    <label class="f">En uzun blok (dk)<input id="st_maxb" type="number" min="30" step="10" value="${S.maxBlock}"></label>
    <label class="f">Tekrarlara ayrılacak en fazla pay (%)<input id="st_rshare" type="number" min="10" max="80" value="${Math.round(S.reviewShare * 100)}"></label>
    <label class="f">Bir tekrarın en kısa süresi (dk)<input id="st_rmin" type="number" min="1" max="30" value="${S.reviewMin != null ? S.reviewMin : 5}"></label>
    <label class="f" style="grid-column:1/-1">Aralıklı tekrar günleri<input id="st_int" value="${S.intervals.join(', ')}"></label></div></div>
  <div class="card"><h2 style="margin-bottom:4px">Denemeler</h2><p class="m" style="color:var(--mute);margin:0 0 12px">Ay başına haftalık deneme sayısı. Nisan varsayılan olarak haftada 2.</p><div class="form">
    ${mOrder.map(m => `<label class="f">${MONTHS[m - 1]}<input id="dm${m}" type="number" min="0" max="3" value="${D.perMonth[m] || 0}"></label>`).join('')}</div>
    <div class="form" style="margin-top:12px"><label class="f">1. deneme günü${daySel(0)}</label><label class="f">2. deneme günü${daySel(1)}</label><label class="f">3. deneme günü${daySel(2)}</label>
    <label class="f">TYT süresi (dk)<input id="d_tyt" type="number" min="30" value="${D.tyt}"></label><label class="f">AYT süresi (dk)<input id="d_ayt" type="number" min="30" value="${D.ayt}"></label><label class="f">Analiz (dk)<input id="d_an" type="number" min="0" value="${D.analysis}"></label></div></div>
  <div class="card"><h2 style="margin-bottom:12px">İzin günleri</h2>
    <div class="row" style="margin-bottom:10px">${S.offDays.filter(d => d >= today()).map(d => `<span class="chip">${fmtDate(d)} <button class="icon-btn" style="width:26px;height:26px" data-act="delOff" data-d="${d}">✕</button></span>`).join('') || '<span class="m" style="color:var(--mute)">Yok</span>'}</div>
    <div class="row"><input id="offd" type="date" style="width:auto" min="${today()}"><button class="btn" data-act="addOff">İzin günü ekle</button></div></div>
  <div class="row" style="justify-content:flex-end;margin-bottom:20px"><button class="btn big pri" data-act="saveSettings">Ayarları kaydet ve yeniden planla</button></div>
  ${syncCard()}
  <div class="card"><h2 style="margin-bottom:6px">Yedekleme ve geri yükleme</h2><p class="m" style="color:var(--mute);margin:0 0 12px">Veriler bu cihazda kalıcı saklanır ve internetsiz çalışır. PC ↔ tablet aktarımı için yedeği indir, diğer cihazda geri yükle.${state.meta.lastBackup ? ' Son yedek: ' + fmtDate(state.meta.lastBackup.slice(0, 10)) : ''}</p>
    <div class="row"><button class="btn pri" data-act="exportData">⬇ Yedeği indir (.json)</button><button class="btn" data-act="importData">⬆ Yedekten geri yükle</button>${deferredInstall ? '<button class="btn" data-act="install">📲 Uygulamayı yükle</button>' : ''}</div>
    <h3 style="margin-top:16px">Otomatik günlük yerel yedekler</h3>${snaps.map((s, i) => `<div class="row between unit"><span>${fmtDate(s.date)} ${s.at ? new Date(s.at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : ''}</span><button class="btn sm" data-act="restoreSnap" data-i="${i}">Bu yedeğe dön</button></div>`).join('') || '<p class="m" style="color:var(--mute)">Henüz yok.</p>'}
    <div class="row" style="margin-top:14px"><button class="btn danger" data-act="resetAll">Bütün verileri sıfırla</button></div></div>`;
}

function syncCard() {
  const st = Sync.status();
  if (st) return `<div class="card"><h2 style="margin-bottom:6px">Cihazlar arası otomatik eşitleme</h2>
    <p class="m" style="margin:0 0 12px;color:${st.bad ? 'var(--bad)' : 'var(--ok)'}">☁ ${esc(st.text)}</p>
    <p class="m" style="color:var(--mute);margin:0 0 12px">Bu cihaz bağlı. Yaptığın her işlem birkaç saniye içinde buluta yazılır; diğer cihazlar açıldığında ve her dakika yeni veriyi alır. İnternet yokken çalışmaya devam eder, bağlanınca eşitler.</p>
    <div class="row"><button class="btn pri" data-act="syncNow">↻ Şimdi eşitle</button><button class="btn danger" data-act="syncOff">Bu cihazın bağlantısını kes</button></div></div>`;
  return `<div class="card"><h2 style="margin-bottom:6px">Cihazlar arası otomatik eşitleme</h2>
    <p class="m" style="color:var(--mute);margin:0 0 10px">Bilgisayar, tablet ve telefon aynı veriyi kullanır. Veri, GitHub hesabında gizli bir dosyada (Gist) saklanır. Her cihazda bir kez aynı token'ı girmen yeterli.</p>
    <details style="margin-bottom:12px"><summary style="cursor:pointer;font-weight:650">Token nasıl alınır? (bir kez, 1 dakika)</summary>
      <ol class="m" style="color:var(--mute);padding-left:20px;line-height:1.7">
        <li>github.com → sağ üstte profil resmi → <b>Settings</b></li>
        <li>Sol menüde en altta <b>Developer settings</b> → <b>Personal access tokens</b> → <b>Tokens (classic)</b></li>
        <li><b>Generate new token</b> → <b>Generate new token (classic)</b></li>
        <li>Note: <i>YKS</i> · Expiration: <b>No expiration</b> · İzinlerden sadece <b>gist</b> kutusunu işaretle</li>
        <li>En altta <b>Generate token</b> → çıkan <b>ghp_…</b> ile başlayan kodu kopyala ve aşağıya yapıştır</li>
      </ol><p class="m" style="color:var(--mute)">Token sadece bu cihazda saklanır, yedek dosyalarına yazılmaz. Sadece gist izni olduğu için hesabındaki başka hiçbir şeye erişemez.</p></details>
    <div class="row"><input id="sync_tok" type="password" autocomplete="off" placeholder="ghp_…" class="grow" style="max-width:380px"><button class="btn pri" data-act="syncConnect">Bağlan</button></div></div>`;
}

/* ---------- eylemler ---------- */
function stopTimer() {
  const tm = state.timer; if (!tm) return;
  const day = state.days[tm.date]; const t = day && day.tasks.find(x => x.id === tm.taskId);
  if (t) t.tAcc = (t.tAcc || 0) + Date.now() - tm.start;
  state.timer = null;
}
function exportData() {
  state.meta.lastBackup = new Date().toISOString(); save();
  const blob = new Blob([JSON.stringify({ app: 'yks-asistani', exportedAt: state.meta.lastBackup, state }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `yks-yedek-${today()}.json`;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  toast('Yedek indirildi'); render();
}
function importText(text) {
  let obj; try { obj = JSON.parse(text); } catch (e) { toast('Dosya okunamadı: geçerli JSON değil'); return; }
  const s = obj && obj.state ? obj.state : obj;
  if (!valid(s)) { toast('Bu dosya bir YKS Asistanı yedeği değil'); return; }
  confirmBox('Yedeği geri yükle', `Bu cihazdaki veriler yedekteki verilerle değiştirilecek (${s.sources.length} kaynak, ${s.logs ? s.logs.length : 0} kayıt). Devam edilsin mi?`, 'Geri yükle', () => {
    snapshot(); state = migrate(s); state.timer = null; E.ensureToday(state, today()); save(); render(); toast('Yedek geri yüklendi');
  });
}
const A = {
  syncConnect: async (d, el) => {
    const tok = val('sync_tok').trim();
    if (tok.length < 20) return toast('Token eksik görünüyor');
    el.disabled = true; el.textContent = 'Bağlanıyor…';
    try {
      const rem = await Sync.connect(tok);
      if (!rem) { toast('Bağlandı: bu cihazdaki veri buluta yazıldı'); render(); return; }
      const when = rem.updatedAt ? new Date(rem.updatedAt).toLocaleString('tr-TR') : 'bilinmeyen tarih';
      modal('Bulutta veri bulundu', `<p>Bulutta <b>${esc(when)}</b> tarihli veri var (${rem.state.logs.length} çalışma kaydı). Bu cihazda ${state.logs.length} kayıt var.</p><p class="m" style="color:var(--mute)">Hangisi kullanılsın? Seçilmeyen veri bu cihazın yerel yedeklerine konur.</p>`, [
        { label: 'Bu cihazdakini buluta yaz', fn: async () => { closeModal(); snapshot(true, JSON.stringify(rem.state)); try { await Sync.writeRemote(); toast('Bu cihazdaki veri buluta yazıldı'); } catch (e) { toast('Yazılamadı: ' + e.message); } render(); } },
        { label: 'Buluttakini kullan', cls: 'pri', fn: () => { closeModal(); snapshot(true); Sync.adopt(rem); Sync.writeRemote().catch(() => {}); toast('Buluttaki veri alındı'); } }]);
    } catch (e) {
      Sync.disconnect();
      toast(e.status === 401 ? 'Token geçersiz' : e.status === 403 || e.status === 404 ? 'Token\'da "gist" izni yok' : 'Bağlanılamadı: internet bağlantısını kontrol et');
      render();
    }
  },
  syncNow: () => Sync.syncNow(true),
  syncOff: () => confirmBox('Bağlantıyı kes', 'Bu cihaz artık eşitlenmeyecek. Veriler bu cihazda ve bulutta durmaya devam eder. Token bu cihazdan silinir.', 'Bağlantıyı kes', () => { Sync.disconnect(); render(); renderNav(); toast('Eşitleme kapatıldı'); }, true),
  nav: d => { view = d.v; openSrc = null; render(); $('#main').focus(); window.scrollTo(0, 0); },
  closeModal, modalBtn: d => { const b = modalActions[+d.i]; if (b) b.fn(); },
  timer: d => {
    const t = state.days[today()].tasks.find(x => x.id === d.id); if (!t) return;
    const on = state.timer && state.timer.taskId === d.id; stopTimer();
    if (!on) state.timer = { date: today(), taskId: d.id, start: Date.now() };
    save(); render();
  },
  complete: d => {
    const day = state.days[today()], t = day.tasks.find(x => x.id === d.id); if (!t) return;
    const el = elapsed(t), est = el > 60000 ? Math.round(el / 60000) : t.minutes;
    const i = taskInfo(t); let f = '';
    if (t.kind === 'new') {
      const fu = E.findUnit(state, t.unitId); if (!fu) { toast('Konu silinmiş; yeniden planla'); return; }
      const unitLeft = E.unitAmount(fu.unit) - (fu.unit.done || 0), lbl = fu.src.measure === 'page' ? 'sayfa' : 'test';
      f = `<div class="form"><label class="f">Yapılan ${lbl} (plan ${t.amount}, konu kalanı ${unitLeft})<input id="c_amt" type="number" min="0" max="${unitLeft}" value="${t.amount}"></label>
        <label class="f">Geçen süre (dk)<input id="c_min" type="number" min="1" value="${est}"></label>
        <label class="f">Çözülen soru (isteğe bağlı)<input id="c_q" type="number" min="0" placeholder="örn. 24"></label>
        <label class="f">Doğru sayısı (isteğe bağlı)<input id="c_c" type="number" min="0"></label></div>`;
    } else if (t.kind === 'review') {
      f = `<div class="form"><label class="f">Geçen süre (dk)<input id="c_min" type="number" min="1" value="${est}"></label><label class="f">Çözülen soru (isteğe bağlı)<input id="c_q" type="number" min="0"></label><label class="f">Doğru (isteğe bağlı)<input id="c_c" type="number" min="0"></label></div>`;
    } else {
      f = `<div class="form"><label class="f">Deneme türü<select id="c_type"><option ${t.type === 'TYT' ? 'selected' : ''}>TYT</option><option ${t.type === 'AYT' ? 'selected' : ''}>AYT</option></select></label>
        <label class="f">Toplam net<input id="c_net" type="number" step="0.25" placeholder="örn. 78.5"></label><label class="f">Geçen süre (dk)<input id="c_min" type="number" min="1" value="${est}"></label></div>`;
    }
    modal('Tamamla: ' + i.title, `<p class="m" style="color:var(--mute)">${esc(i.sub)}</p>${f}<p class="m" style="color:var(--mute)">Girdiğin süre, bu kaynak için hız modelini günceller.</p>`, [{ label: 'Vazgeç', fn: closeModal }, { label: 'Kaydet', cls: 'pri', fn: () => {
      const input = { minutes: num(val('c_min'), t.minutes), questions: num(val('c_q'), 0), correct: num(val('c_c'), 0) };
      if (!(input.minutes > 0)) { toast('Süre gerekli'); return; }
      if (input.correct > input.questions && input.questions > 0) { toast('Doğru sayısı soru sayısından büyük olamaz'); return; }
      if (t.kind === 'new') { input.amount = num(val('c_amt'), t.amount); if (!(input.amount >= 0)) { toast('Miktar geçersiz'); return; } }
      if (t.kind === 'deneme') { input.type = val('c_type'); input.net = val('c_net'); }
      if (state.timer && state.timer.taskId === t.id) stopTimer();
      E.completeTask(state, today(), t.id, input); save(); closeModal(); render(); toast('Kaydedildi ✓');
    } }]);
  },
  undo: d => { E.undoTask(state, today(), d.id); save(); render(); toast('Geri alındı'); },
  replan: () => { stopTimer(); E.replanToday(state, today()); save(); render(); toast('Bugünün kalanı yeniden planlandı'); },
  endDay: () => {
    const day = state.days[today()], open = day.tasks.filter(t => !t.done);
    const rows = open.map(t => { const i = taskInfo(t); if (t.kind !== 'new') return `<div class="unit"><div class="grow"><b>${esc(i.title)}</b><div class="m" style="color:var(--mute)">${t.kind === 'review' ? 'Yapılmadı → ilk uygun güne kayar' : 'Yapılmadı olarak işaretlenir'}</div></div></div>`;
      const fu = E.findUnit(state, t.unitId), lbl = fu ? (fu.src.measure === 'page' ? 'sayfa' : 'test') : '';
      return `<div class="unit" style="flex-wrap:wrap"><div class="grow"><b>${esc(i.title)}</b><div class="m" style="color:var(--mute)">${esc(i.sub)}</div></div>
        <label class="f" style="width:120px">Yapılan ${lbl}<input type="number" min="0" max="${t.amount}" value="${elapsed(t) > 60000 ? '' : 0}" placeholder="0-${t.amount}" data-pa="${t.id}"></label>
        <label class="f" style="width:110px">Süre (dk)<input type="number" min="0" value="${elapsed(t) > 60000 ? Math.round(elapsed(t) / 60000) : ''}" placeholder="oto" data-pm="${t.id}"></label></div>`; }).join('');
    modal('GÜNÜ BİTİR', open.length ? `<p>Tamamlanmamış ${open.length} görev var. Kısmen yaptıklarını gir; kalan her şey otomatik olarak sonraki günlere yeniden planlanır.</p>${rows}` : '<p>Bütün görevler tamamlandı. Harika! 🎉</p>', [{ label: 'Vazgeç', fn: closeModal }, { label: 'Günü bitir', cls: 'pri', fn: () => {
      const partials = {};
      document.querySelectorAll('[data-pa]').forEach(el => { const id = el.dataset.pa; const a = num(el.value, 0); if (a > 0) partials[id] = { amount: a, minutes: num((document.querySelector(`[data-pm="${id}"]`) || {}).value, 0) }; });
      stopTimer(); const sum = E.endDay(state, today(), partials); save(); closeModal(); render();
      toast(`Gün kapandı: ${sum.done} tamam, ${sum.partial} kısmi, ${sum.moved} yeniden planlandı`);
    } }]);
  },
  reopenDay: () => { const day = state.days[today()]; day.closed = false; day.tasks.forEach(t => { delete t.missed; }); save(); render(); },
  issues: () => {
    const iss = E.issues(state);
    modal('Eksik / belirsiz bilgiler', `<p class="m" style="color:var(--mute)">Uygulama bu bilgileri uydurmaz. Bitiş sayfası eksik konular planlanamaz; durumu belirsiz olanlar yapılacak sayılır.</p>` +
      iss.map(x => `<div class="unit" style="flex-wrap:wrap"><div class="grow"><b>${esc(x.unit.title)}</b><div class="m" style="color:var(--mute)">${esc(x.src.name)} · ${esc(unitRange(x.src, x.unit))}<br><span style="color:var(--warn)">${esc(x.text)}</span></div></div>
        ${x.kind === 'status' ? `<button class="btn sm" data-act="quickStatus" data-id="${x.unit.id}" data-s="done">Bitti</button><button class="btn sm" data-act="quickStatus" data-id="${x.unit.id}" data-s="todo">Yapılacak</button>` : ''}<button class="btn sm pri" data-act="editUnit" data-id="${x.unit.id}">Düzenle</button></div>`).join(''), [{ label: 'Kapat', fn: closeModal }]);
  },
  quickStatus: d => {
    const f = E.findUnit(state, d.id); if (!f) return; const u = f.unit, a = E.unitAmount(u);
    u.status = d.s; if (d.s === 'done') { u.done = a || 0; u.doneDate = today(); } else u.done = 0;
    afterDataChange('Durum güncellendi'); A.issues();
  },
  editUnit: d => editUnit(d.id),
  calMove: d => { const n = +d.n; if (!n) calCursor = today().slice(0, 7); else { let [y, m] = calCursor.split('-').map(Number); m += n; if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; } calCursor = `${y}-${String(m).padStart(2, '0')}`; } render(); },
  dayDetail: d => dayDetail(d.d),
  filter: d => { filters[d.k] = d.v; render(); },
  openSrc: d => { openSrc = d.id; render(); window.scrollTo(0, 0); },
  closeSrc: () => { openSrc = null; render(); },
  addSource: () => modal('Yeni kaynak', sourceForm(), [{ label: 'Vazgeç', fn: closeModal }, { label: 'Ekle', cls: 'pri', fn: () => {
    const v = readSourceForm(); if (!v) return; const src = Object.assign({ id: E.uid('s'), units: [] }, v); state.sources.push(src); openSrc = src.id; closeModal(); save(); render(); toast('Kaynak eklendi; şimdi konularını ekle');
  } }]),
  editSource: d => { const src = state.sources.find(s => s.id === d.id); modal('Kaynağı düzenle', sourceForm(src), [
    { label: 'Kaynağı sil', cls: 'danger', fn: () => confirmBox('Kaynağı sil', `"${esc(src.name)}" ve ${src.units.length} konusu silinsin mi?`, 'Sil', () => {
      const ids = new Set(src.units.map(u => u.id)); state.sources = state.sources.filter(s => s !== src); state.reviews = state.reviews.filter(r => !ids.has(r.unitId));
      state.targets = state.targets.filter(t => t.srcId !== src.id); delete state.speed[src.id]; openSrc = null; afterDataChange('Kaynak silindi'); }, true) },
    { label: 'Kaydet', cls: 'pri', fn: () => { const v = readSourceForm(src); if (!v) return; Object.assign(src, v); closeModal(); afterDataChange('Kaynak güncellendi'); } }]); },
  addUnit: d => { const src = state.sources.find(s => s.id === d.id); modal('Yeni konu · ' + src.name, unitForm(src), [{ label: 'Vazgeç', fn: closeModal }, { label: 'Ekle', cls: 'pri', fn: () => { if (saveUnit(src, null)) { closeModal(); afterDataChange('Konu eklendi'); } } }]); },
  clearTarget: d => { state.targets = state.targets.filter(t => t.srcId !== d.id); afterDataChange('Genel hedefe dönüldü'); },
  addSubjTarget: () => { const s = val('st_sub'), dt = val('st_date'); if (!dt) return toast('Tarih seç'); state.targets = state.targets.filter(t => !(t.subject === s && !t.srcId)); state.targets.push({ subject: s, date: dt }); afterDataChange('Ders hedefi eklendi'); },
  delSubjTarget: d => { state.targets = state.targets.filter(t => !(t.subject === d.s && !t.srcId)); afterDataChange('Ders hedefi kaldırıldı'); },
  addOff: () => { const d = val('offd'); if (!d) return toast('Tarih seç'); if (!state.settings.offDays.includes(d)) state.settings.offDays.push(d); state.settings.offDays.sort(); afterDataChange('İzin günü eklendi'); },
  delOff: d => { state.settings.offDays = state.settings.offDays.filter(x => x !== d.d); afterDataChange('İzin günü kaldırıldı'); },
  saveSettings: () => {
    const S = state.settings, n = (id, def) => num(val(id), def);
    const exam = val('st_exam'), target = val('st_target');
    if (!exam || !target) return toast('Tarihler boş olamaz');
    if (exam <= today()) return toast('Sınav tarihi bugünden sonra olmalı');
    if (target > exam) return toast('Konu hedefi sınav tarihinden sonra olamaz');
    const ints = val('st_int').split(/[,; ]+/).map(Number).filter(x => x > 0);
    if (ints.length !== 5 || ints.some((x, i) => i && x <= ints[i - 1])) return toast('Tekrar günleri artan 5 sayı olmalı (örn. 1, 3, 7, 14, 30)');
    const days = [0, 1, 2].map(i => val('dd' + i)).filter(x => x !== '').map(Number);
    if (new Set(days).size !== days.length) return toast('Deneme günleri birbirinden farklı olmalı');
    const tytT = val('st_tyt'), aytS = val('st_ayts');
    if (tytT && tytT > exam) return toast('TYT hedefi sınav tarihinden sonra olamaz');
    if (aytS && aytS >= exam) return toast('AYT başlangıcı sınavdan önce olmalı');
    S.examDate = exam; S.examDateConfirmed = $('#st_examok').checked; S.targetDate = target;
    if (tytT) S.examTarget.TYT = tytT; else delete S.examTarget.TYT;
    if (aytS) S.examStart.AYT = aytS; else delete S.examStart.AYT;
    for (let w = 0; w < 7; w++) S.cap[w] = Math.max(0, Math.round(n('cap' + w, S.cap[w])));
    S.focus = clampN(n('st_focus', 90), 30, 100) / 100;
    S.maxSubjects = clampN(Math.round(n('st_maxsub', 4)), 1, 8); S.maxSources = clampN(Math.round(n('st_maxsrc', 4)), 1, 10);
    S.maxPerSubject = Math.max(30, n('st_maxper', 150)); S.minBlock = Math.max(10, n('st_minb', 40)); S.maxBlock = Math.max(S.minBlock, n('st_maxb', 120));
    S.reviewShare = clampN(n('st_rshare', 30), 10, 80) / 100; S.reviewMin = clampN(Math.round(n('st_rmin', 3)), 1, 30); S.intervals = ints;
    [9, 10, 11, 12, 1, 2, 3, 4, 5, 6].forEach(m => { const v = clampN(Math.round(n('dm' + m, 0)), 0, 3); if (v) S.deneme.perMonth[m] = v; else delete S.deneme.perMonth[m]; });
    S.deneme.days = days; S.deneme.tyt = Math.max(30, n('d_tyt', 165)); S.deneme.ayt = Math.max(30, n('d_ayt', 180)); S.deneme.analysis = Math.max(0, n('d_an', 45));
    afterDataChange('Ayarlar kaydedildi, plan yeniden hesaplandı');
  },
  exportData,
  importData: () => { const f = $('#importFile'); f.value = ''; f.click(); },
  restoreSnap: d => { const s = snapshots()[+d.i]; if (s) importText(s.data); },
  resetAll: () => confirmBox('Bütün verileri sıfırla', 'Bütün ilerleme, kayıtlar ve ayarlar silinip başlangıç kaynak verisine dönülecek. Önce yedek almanı öneririz.', 'Sıfırla', () => {
    snapshot(); state = migrate(E.initState(window.YKSData.seedSources(), today(), window.YKSData.REVIEW_MAP)); E.ensureToday(state, today()); save(); view = 'today'; render(); toast('Sıfırlandı');
  }, true),
  install: async () => { if (!deferredInstall) return; deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = null; render(); },
};
const CH = {
  filterSel: (el) => { filters[el.dataset.k] = el.value; render(); },
  srcTarget: (el) => { if (!el.value) return; state.targets = state.targets.filter(t => t.srcId !== el.dataset.id); state.targets.push({ srcId: el.dataset.id, date: el.value }); afterDataChange('Kaynak hedefi kaydedildi'); },
  globalTarget: (el) => { if (!el.value || el.value > state.settings.examDate) return toast('Geçersiz tarih'); state.settings.targetDate = el.value; afterDataChange('Genel hedef güncellendi'); },
};

/* ---------- başlatma ---------- */
function boot() {
  state = load();
  const closed = E.ensureToday(state, today());
  save(false); snapshot();
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]'); if (!el) return;
    if (el.tagName === 'SUMMARY') return;
    const fn = A[el.dataset.act]; if (fn) { e.preventDefault(); try { fn(el.dataset, el); } catch (err) { console.error(err); toast('Hata: ' + err.message); } }
  });
  document.addEventListener('change', e => { const el = e.target.closest('[data-change]'); if (el && CH[el.dataset.change]) CH[el.dataset.change](el); });
  document.addEventListener('input', e => { if (e.target.dataset.input === 'filterQ') { filters.q = e.target.value; filters._focus = true; render(); } });
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#modal').hidden) closeModal(); });
  $('#importFile').addEventListener('change', e => { const f = e.target.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => importText(r.result); r.readAsText(f); });
  setInterval(() => { document.querySelectorAll('[data-timer]').forEach(el => { const t = (state.days[today()] || { tasks: [] }).tasks.find(x => x.id === el.dataset.timer); if (t && elapsed(t)) el.textContent = clock(elapsed(t)); }); }, 1000);
  let lastDay = today();
  const dayCheck = () => { if (today() !== lastDay) { lastDay = today(); stopTimer(); E.ensureToday(state, today()); save(false); snapshot(); render(); toast('Yeni gün: plan hazırlandı'); } };
  setInterval(dayCheck, 30000); document.addEventListener('visibilitychange', () => { if (!document.hidden) { dayCheck(); Sync.syncNow(false); } });
  setInterval(() => { if (!document.hidden) Sync.syncNow(false); }, 60000);
  window.addEventListener('online', () => Sync.syncNow(false));
  setTimeout(() => Sync.syncNow(false), 800);
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; if (view === 'settings') render(); });
  render();
  if (closed.length) toast(`${closed.length} kapatılmamış gün otomatik kapatıldı; yapılmayanlar yeniden planlandı`);
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
  window.__yks = { get state() { return state; }, E, A, render, save, Sync };
}
boot();
})();

/* YKS Asistanı – YENİ arayüz (sade tasarım, Odak modu, Yanlış defteri, Gemini koç). Eski arayüz: app.js / index_eski.html. Bütün hesaplar engine.js'teki tek motordan gelir. */
(function () {
'use strict';
const E = window.Engine;
const KEY = 'yks-asistan-v1', SNAP = 'yks-asistan-snapshots';
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COLORS = { Matematik: '#6f8fd8', Geometri: '#a487d6', Fizik: '#4fa3c7', Kimya: '#4fae8f', Biyoloji: '#8fb35a', Türkçe: '#dba25a', Deneme: '#d9776f' };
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
function save(user) {
  simCache = null;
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
  const i = taskInfo(t), live = opts && opts.live, compact = opts && opts.compact;
  const running = state.timer && state.timer.taskId === t.id;
  let check = '', acts = '';
  if (live && !t.done) {
    check = `<button class="check" data-act="complete" data-id="${t.id}" aria-label="Tamamla" title="Tamamla"></button>`;
    acts = `<span class="timer" data-timer="${t.id}">${elapsed(t) ? clock(elapsed(t)) : ''}</span>
      <button class="ibtn ${running ? 'on' : ''}" data-act="timer" data-id="${t.id}" aria-label="Kronometre" title="${running ? 'Duraklat' : 'Kronometreyi başlat'}">${ic(running ? 'pause' : 'play')}</button>
      ${t.kind !== 'deneme' ? `<button class="ibtn" data-act="focus" data-id="${t.id}" aria-label="Odak modu" title="Odak modu (Pomodoro)">${ic('focus')}</button>` : ''}`;
  } else if (t.done) {
    check = `<span class="check on" aria-hidden="true">${ic('check')}</span>`;
    acts = `<span class="m">${fmtMin(t.actual)}${t.kind === 'new' && t.doneAmount !== t.amount ? ` · ${t.doneAmount}/${t.amount}` : ''}</span>${live ? `<button class="ibtn" data-act="undo" data-id="${t.id}" title="Geri al" aria-label="Geri al">${ic('undo')}</button>` : ''}`;
  } else {
    check = `<span class="check ghost" aria-hidden="true"></span>`;
    if (t.missed) acts = `<span class="chip warn">Ertelendi</span>`;
  }
  return `<div class="task ${t.done ? 'done' : ''} ${compact ? 'compact' : ''} ${running ? 'running' : ''}" style="--c:${i.color}">${check}
    <div class="grow"><div class="t">${esc(i.title)}</div><div class="m">${esc(i.sub)}${t.done ? '' : ` · ~${fmtMin(t.minutes)}`}</div></div>
    <div class="acts">${acts}</div></div>`;
}
/* Sıra: önce ana dersler (konu çalışması, derse göre gruplu), sonra deneme, en altta tekrarlar. */
function groupTasks(tasks, opts) {
  const news = tasks.filter(t => t.kind === 'new'), dens = tasks.filter(t => t.kind === 'deneme'), revs = tasks.filter(t => t.kind === 'review');
  let out = '';
  if (news.length) {
    const bySub = {}; news.forEach(t => { const s = taskInfo(t).subject || 'Diğer'; (bySub[s] = bySub[s] || []).push(t); });
    out += `<div class="subjects">${Object.entries(bySub).map(([s, list]) => {
      const tot = list.reduce((a, t) => a + t.minutes, 0), dn = list.filter(t => t.done).length;
      return `<section class="subj" style="--c:${col(s)}"><header><span class="dot" style="background:${col(s)}"></span><b>${esc(s)}</b><span class="m">${dn}/${list.length} · ${fmtMin(tot)}</span></header>${list.map(t => taskCard(t, opts)).join('')}</section>`;
    }).join('')}</div>`;
  }
  if (dens.length) out += `<h3 class="sec-h">Deneme</h3>` + dens.map(t => taskCard(t, opts)).join('');
  if (revs.length) {
    const tot = revs.reduce((a, t) => a + t.minutes, 0), dn = revs.filter(t => t.done).length;
    out += `<details class="reviews" ${opts && opts.closedReviews ? '' : 'open'}><summary><span class="sec-h">Tekrarlar</span><span class="m">${dn}/${revs.length} · ${fmtMin(tot)} · 1-3-7-14-30 aralıklı tekrar</span><span class="chev">${ic('chev')}</span></summary>
      <div class="rev-list">${revs.map(t => taskCard(t, Object.assign({}, opts, { compact: true }))).join('')}</div></details>`;
  }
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

/* ---------- ikonlar (sade çizgi ikonlar) ---------- */
const ICONS = {
  today: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/>',
  topics: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5M8 7h7M8 11h5"/>',
  sources: '<path d="M4 4h4v16H4zM10 4h4v16h-4z"/><path d="m16.5 4.6 3.8-1 3.2 14.6-3.8 1z" transform="translate(-2 1)"/>',
  targets: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  stats: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  coach: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M12 8.5l.9 2 2.1.5-2.1.6-.9 2-.9-2-2.1-.6 2.1-.5z"/>',
  notebook: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 7h6M9 11h6M9 15h3"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  play: '<path d="M8 5.5v13l11-6.5z"/>', pause: '<path d="M8 5v14M16 5v14"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>', undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  focus: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M10 2h4"/>',
  chev: '<path d="m6 9 6 6 6-6"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  send: '<path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/>', refresh: '<path d="M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M3 21v-5h5"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>', key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.8-9.8M17 6l3 3M15 8l2 2"/>',
  bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0"/>', skip: '<path d="m5 4 10 8-10 8zM19 5v14"/>',
};
const ic = (n, s) => `<svg class="i" viewBox="0 0 24 24" width="${s || 20}" height="${s || 20}" aria-hidden="true" fill="${n === 'play' ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[n] || ''}</svg>`;

/* ---------- kişisel tercihler / tema ---------- */
const prefs = () => state.prefs || (state.prefs = { name: '', theme: 'auto' });
function applyTheme() { const t = prefs().theme; if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t; }
const QUOTES = [
  'Bugün attığın küçük adım, haziranda büyük fark olur.', 'Mükemmel gün diye bir şey yok; yapılmış gün var.', 'Bir sayfa daha. Sonra bir sayfa daha.',
  'Disiplin, motivasyonun bittiği yerde başlar.', 'Yavaş ilerlemek, durmaktan iyidir.', 'Zor konu, henüz tekrar edilmemiş konudur.',
  'Sınav bir gün; hazırlık her gün.', 'Bugünkü sen, dünkü senden bir adım önde olsun yeter.', 'Odaklan, nefes al, devam et.',
  'Yanlışların, en iyi öğretmenlerin.', 'Hedefe değil, bir sonraki göreve bak.', 'Az ama her gün; çok ama ara sıra yapılandan güçlüdür.',
  'Kendine nazik ol, ama işi bırakma.', 'Her tekrar, bilgiyi biraz daha kalıcı yapar.', 'Bugünün işini yarına bırakma; yarının da kendi işi var.',
];
function greeting() { const h = new Date().getHours(); return h < 6 ? 'İyi geceler' : h < 12 ? 'Günaydın' : h < 18 ? 'İyi günler' : 'İyi akşamlar'; }
const MOODS = [['😣', 'Çok kötü'], ['😕', 'Durgun'], ['😐', 'İdare eder'], ['🙂', 'İyi'], ['🤩', 'Harika']];

/* ---------- zayıf noktalar (Koç ve İstatistik için) ---------- */
function weakSpots() {
  const t = today(), out = [];
  const weak = []; state.sources.forEach(s => s.units.forEach(u => { if (u.status === 'weak') weak.push(`${u.title} (${s.name})`); }));
  if (weak.length) out.push({ lv: 'bad', title: `${weak.length} konu "eksik" işaretli`, text: weak.slice(0, 6).join(', ') + (weak.length > 6 ? '…' : '') });
  const late = state.reviews.filter(r => !r.done && r.due < t);
  if (late.length) { const names = [...new Set(late.map(r => (E.findUnit(state, r.unitId) || { unit: {} }).unit.title).filter(Boolean))];
    out.push({ lv: 'warn', title: `${late.length} tekrar gecikmiş`, text: names.slice(0, 6).join(', ') + (names.length > 6 ? '…' : '') }); }
  const q = {}; state.logs.filter(l => l.questions > 0 && l.correct > 0).forEach(l => { const o = q[l.subject] || (q[l.subject] = { q: 0, c: 0 }); o.q += l.questions; o.c += l.correct; });
  Object.entries(q).forEach(([k, o]) => { const p = o.c / o.q; if (o.q >= 10 && p < 0.7) out.push({ lv: p < 0.55 ? 'bad' : 'warn', title: `${k}: doğruluk %${Math.round(p * 100)}`, text: `${o.q} soruda ${o.c} doğru. Yanlışları deftere yaz, konu tekrarı yap.` }); });
  const recent = {}; state.logs.filter(l => E.diffDays(l.date, t) < 7).forEach(l => { if (l.subject) recent[l.subject] = (recent[l.subject] || 0) + l.minutes; });
  const active = [...new Set(state.sources.filter(s => !s.reviewOnly && s.units.some(u => E.unitRemaining(u) > 0) && (!E.startFor(state, s) || E.startFor(state, s) <= t)).map(s => s.subject))];
  const neglected = active.filter(s => !recent[s]);
  if (neglected.length && state.logs.length) out.push({ lv: 'warn', title: 'Son 7 günde hiç çalışılmayan ders', text: neglected.join(', ') });
  let missed = 0; for (let i = 1; i <= 7; i++) { const d = state.days[E.addDays(t, -i)]; if (d) missed += d.tasks.filter(x => x.missed).length; }
  if (missed >= 3) out.push({ lv: 'warn', title: `Son 7 günde ${missed} görev yapılmadı`, text: 'Planı biraz hafiflet ya da günlük süreni gözden geçir.' });
  const bi = behindInfo(); if (bi.short > 0) out.push({ lv: 'bad', title: `Hedeflerin gerisindesin (${fmtMin(bi.short)})`, text: `Günde yaklaşık +${fmtMin(bi.extra)} gerekiyor. Geciken: ${bi.late.slice(0, 3).join(', ')}` });
  const nb = (state.notebook || []).filter(x => !x.solved);
  if (nb.length) { const by = {}; nb.forEach(x => by[x.subject] = (by[x.subject] || 0) + 1); out.push({ lv: 'info', title: `Yanlış defterinde ${nb.length} açık soru`, text: Object.entries(by).map(([k, v]) => `${k}: ${v}`).join(', ') }); }
  return out;
}
function weakCard(list) {
  list = list || weakSpots();
  return `<div class="card"><h2 class="card-h">Zayıf noktalar</h2>${list.length ? list.map(w => `<div class="weak ${w.lv}"><b>${esc(w.title)}</b><span>${esc(w.text)}</span></div>`).join('') : '<p class="m">Şu an göze batan bir eksik yok. Böyle devam!</p>'}</div>`;
}

/* ---------- GÖRÜNÜMLER ---------- */
const NAV = [['today', 'Bugün'], ['topics', 'Konular'], ['calendar', 'Takvim'], ['coach', 'Koç'], ['notebook', 'Yanlış defteri'], ['stats', 'İstatistik'], ['targets', 'Hedefler'], ['sources', 'Kaynaklar'], ['settings', 'Ayarlar']];
const NAV_MOBILE = ['today', 'topics', 'coach', 'stats'];
function renderNav() {
  const btn = (k, l) => `<button class="${view === k ? 'on' : ''}" data-act="nav" data-v="${k}" aria-label="${l}">${ic(k)}<span>${l}</span></button>`;
  const dark = document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
  $('#nav').innerHTML = `<div class="brand"><span class="logo">Y</span><div>YKS Asistanı<small>${Math.max(0, E.diffDays(today(), state.settings.examDate))} gün kaldı</small></div></div>
    <div class="nav-main">${NAV.slice(0, 4).map(([k, l]) => btn(k, l)).join('')}</div>
    <div class="nav-sep"></div><div class="nav-main">${NAV.slice(4).map(([k, l]) => btn(k, l)).join('')}</div>
    <button class="theme-t" data-act="toggleTheme" aria-label="Tema">${ic(dark ? 'sun' : 'moon', 18)}<span>${dark ? 'Açık tema' : 'Koyu tema'}</span></button>`;
  $('#mnav').innerHTML = NAV.filter(([k]) => NAV_MOBILE.includes(k)).map(([k, l]) => btn(k, l)).join('') +
    `<button class="${NAV_MOBILE.includes(view) ? '' : 'on'}" data-act="moreNav" aria-label="Diğer">${ic('more')}<span>Diğer</span></button>`;
}
function render() {
  renderNav();
  const fn = { today: vToday, calendar: vCalendar, topics: vTopics, sources: vSources, targets: vTargets, stats: vStats, settings: vSettings, coach: vCoach, notebook: vNotebook }[view] || vToday;
  $('#main').innerHTML = `<div class="view v-${view}">${fn()}</div>`;
  const lock = view === 'coach' && !!gkey(); document.documentElement.classList.toggle('no-scroll', lock); if (lock) window.scrollTo(0, 0);
  if (view === 'topics') { const q = $('#fq'); if (q && filters._focus) { filters._focus = false; q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
  if (view === 'coach') { const m = $('#chatLog'); if (m) m.scrollTop = m.scrollHeight; }
}

function ring(p, size) {
  const r = 26, c = 2 * Math.PI * r, v = Math.max(0, Math.min(1, p));
  return `<svg class="ring" viewBox="0 0 64 64" width="${size || 64}" height="${size || 64}"><defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6d7bff"/><stop offset=".55" stop-color="#a77bff"/><stop offset="1" stop-color="#e07bd8"/></linearGradient></defs><circle cx="32" cy="32" r="${r}" fill="none" stroke="var(--line)" stroke-width="6"/>
    <circle class="rp" cx="32" cy="32" r="${r}" fill="none" stroke="var(--pri)" stroke-width="6" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - v)}" transform="rotate(-90 32 32)"/>
    <text x="32" y="37" text-anchor="middle" class="ring-t">%${Math.round(v * 100)}</text></svg>`;
}
function vToday() {
  const t = today(), S = state.settings, day = state.days[t], P = prefs();
  const tasks = day.tasks, planned = tasks.reduce((a, x) => a + x.minutes, 0), doneMin = tasks.filter(x => x.done).reduce((a, x) => a + (x.actual || 0), 0);
  const doneN = tasks.filter(x => x.done).length;
  const plannedDoneMin = tasks.filter(x => x.done).reduce((a, x) => a + x.minutes, 0);
  const alerts = [];
  if (!S.examDateConfirmed) alerts.push(`<div class="note"><span class="grow">Sınav tarihi şimdilik <b>${fmtDate(S.examDate)}</b> (tahmini). ÖSYM açıklayınca güncelle.</span><button class="btn sm" data-act="nav" data-v="settings">Ayarlar</button></div>`);
  const iss = E.issues(state);
  if (iss.length) alerts.push(`<div class="note"><span class="grow"><b>${iss.length}</b> konuda eksik bilgi var (bitiş sayfası, durum).</span><button class="btn sm" data-act="issues">Gözden geçir</button></div>`);
  const bi = behindInfo();
  if (bi.short > 0) alerts.push(`<div class="note bad"><span class="grow">Hedef tarihlerde <b>${fmtMin(bi.short)}</b> iş kalıyor (${esc(bi.late.slice(0, 2).join(', '))}${bi.late.length > 2 ? ' +' + (bi.late.length - 2) : ''}). Günde ~<b>+${fmtMin(bi.extra)}</b> gerekli.</span><button class="btn sm" data-act="nav" data-v="targets">Hedefler</button></div>`);
  const lb = state.meta.lastBackup;
  if (!lb || E.diffDays(lb.slice(0, 10), t) >= 7) alerts.push(`<div class="note"><span class="grow">${lb ? 'Son yedek ' + fmtDate(lb.slice(0, 10)) : 'Henüz yedek alınmadı'}. Veri kaybetmemek için yedek al.</span><button class="btn sm" data-act="exportData">Yedek al</button></div>`);
  const mood = (state.moods || {})[t];
  const name = P.name ? ', ' + esc(P.name) : '';
  const quote = QUOTES[(E.diffDays('2026-01-01', t) % QUOTES.length + QUOTES.length) % QUOTES.length];
  let body;
  if (day.closed) {
    const s = sim(); const tomorrow = s.days[0];
    body = `<div class="card closed"><div class="row between"><div><h2>Gün kapatıldı ✓</h2><p class="m">${doneN}/${tasks.length} görev · ${fmtMin(doneMin)} çalışma. Kalanlar yeniden planlandı.</p></div>
      <button class="btn" data-act="reopenDay">Günü yeniden aç</button></div></div>
      <div class="row between head-row"><h2 class="sec-title">Yarın · ${tomorrow ? fmtDate(tomorrow.date, false) : ''}</h2><span class="m">${tomorrow ? fmtMin(tomorrow.total) : ''}</span></div>
      ${tomorrow ? groupTasks(tomorrow.tasks, { closedReviews: true }) : '<div class="empty">Sınava kadar plan kalmadı.</div>'}`;
  } else {
    body = `<div class="row between head-row"><h2 class="sec-title">Bugünün dersleri</h2><span class="m">${fmtMin(planned)} planlı</span></div>
      ${groupTasks(tasks, { live: true })}
      <div class="day-acts"><button class="btn ghost" data-act="replan">${ic('refresh', 18)} Yeniden planla</button><button class="btn pri" data-act="endDay">Günü bitir</button></div>`;
  }
  return `<header class="hero"><div class="grow"><p class="eyebrow">${WD[E.weekday(t)]}, ${fmtDate(t, false)}</p><h1>${greeting()}${name}</h1><p class="quote">${esc(quote)}</p></div>
      <div class="count"><b>${Math.max(0, E.diffDays(t, S.examDate))}</b><span>gün kaldı</span></div></header>
    <div class="card strip">${ring(planned ? plannedDoneMin / planned : 0)}
      <div class="mini"><b>${fmtMin(doneMin)}</b><span>çalışıldı</span></div>
      <div class="mini"><b>${doneN}/${tasks.length}</b><span>görev</span></div>
      <div class="mini"><b>${fmtMin(E.capacity(S, t))}</b><span>günlük kapasite</span></div>
      <div class="mood"><span class="m">Bugün nasılsın?</span><div>${MOODS.map((m, i) => `<button class="${mood === i + 1 ? 'on' : ''}" data-act="mood" data-v="${i + 1}" title="${m[1]}" aria-label="${m[1]}">${m[0]}</button>`).join('')}</div></div></div>
    ${alerts.length ? `<details class="notes"><summary>${ic('bell', 16)} ${alerts.length} hatırlatma<span class="chev">${ic('chev', 16)}</span></summary>${alerts.join('')}</details>` : ''}
    ${body}
    <button class="coach-teaser" data-act="nav" data-v="coach">${ic('coach', 22)}<span class="grow"><b>Koçunla konuş</b><span class="m">Eksiklerini görsün, moral versin ya da biraz kızsın.</span></span>${ic('chev', 18)}</button>`;
}

/* ---------- ODAK MODU (Pomodoro) ---------- */
let focus = null;
function beep() { try { const ac = new (window.AudioContext || window.webkitAudioContext)(); [0, 0.25, 0.5].forEach(d => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = 660; g.gain.setValueAtTime(0.0001, ac.currentTime + d); g.gain.exponentialRampToValueAtTime(0.2, ac.currentTime + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + d + 0.2); o.connect(g).connect(ac.destination); o.start(ac.currentTime + d); o.stop(ac.currentTime + d + 0.22); }); } catch (e) { /* ses yok */ } }
function startTaskTimer(id) { if (!id) return; if (state.timer && state.timer.taskId === id) return; stopTimer(); state.timer = { date: today(), taskId: id, start: Date.now() }; save(); }
function openFocus(taskId) {
  const P = prefs(), work = P.pomoWork || 25, brk = P.pomoBreak || 5;
  focus = { taskId: taskId || null, phase: 'work', work, brk, left: work * 60000, endAt: Date.now() + work * 60000, paused: false, rounds: 0 };
  startTaskTimer(focus.taskId); drawFocus(); $('#focus').hidden = false;
}
function focusLeft() { return focus.paused ? focus.left : Math.max(0, focus.endAt - Date.now()); }
function drawFocus() {
  if (!focus) return;
  const t = focus.taskId && (state.days[today()] || { tasks: [] }).tasks.find(x => x.id === focus.taskId);
  const info = t ? taskInfo(t) : null, total = (focus.phase === 'work' ? focus.work : focus.brk) * 60000, left = focusLeft();
  const r = 120, c = 2 * Math.PI * r;
  $('#focus').innerHTML = `<div class="focus-in" style="--c:${info ? info.color : 'var(--pri)'}">
    <button class="ibtn close" data-act="closeFocus" aria-label="Kapat">${ic('x')}</button>
    <p class="eyebrow">${focus.phase === 'work' ? 'Odaklanma' : 'Mola · nefes al, su iç'} · ${focus.rounds} tur tamamlandı</p>
    <h2>${info ? esc(info.title) : 'Serbest çalışma'}</h2>${info ? `<p class="m">${esc(info.sub)}</p>` : ''}
    <div class="fring"><svg viewBox="0 0 280 280"><circle cx="140" cy="140" r="${r}" fill="none" stroke="var(--line)" stroke-width="10"/>
      <circle id="fArc" cx="140" cy="140" r="${r}" fill="none" stroke="${focus.phase === 'work' ? 'var(--c)' : 'var(--ok)'}" stroke-width="10" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - left / total)}" transform="rotate(-90 140 140)"/></svg>
      <div class="ftime" id="fTime">${clock(left)}</div></div>
    <div class="row center"><button class="btn" data-act="focusPause">${ic(focus.paused ? 'play' : 'pause', 18)} ${focus.paused ? 'Devam' : 'Duraklat'}</button>
      <button class="btn" data-act="focusSkip">${ic('skip', 18)} ${focus.phase === 'work' ? 'Molaya geç' : 'Molayı bitir'}</button>
      ${t && !t.done ? `<button class="btn pri" data-act="focusDone">${ic('check', 18)} Görevi tamamla</button>` : ''}</div>
    <div class="seg small">${[[25, 5], [50, 10], [90, 15]].map(([w, b]) => `<button class="${focus.work === w ? 'on' : ''}" data-act="focusLen" data-w="${w}" data-b="${b}">${w}/${b}</button>`).join('')}</div>
    <p class="m">Telefonu uzağa koy. Bir sekmede tek iş.</p></div>`;
}
function tickFocus() {
  if (!focus || $('#focus').hidden) return;
  const left = focusLeft(), total = (focus.phase === 'work' ? focus.work : focus.brk) * 60000;
  const el = $('#fTime'), arc = $('#fArc'); if (el) el.textContent = clock(left);
  if (arc) arc.setAttribute('stroke-dashoffset', 2 * Math.PI * 120 * (1 - left / total));
  if (left <= 0 && !focus.paused) switchPhase(true);
}
function switchPhase(sound) {
  if (focus.phase === 'work') { focus.rounds++; focus.phase = 'break'; if (focus.taskId && state.timer && state.timer.taskId === focus.taskId) { stopTimer(); save(); } }
  else { focus.phase = 'work'; startTaskTimer(focus.taskId); }
  const len = (focus.phase === 'work' ? focus.work : focus.brk) * 60000;
  focus.left = len; focus.endAt = Date.now() + len; focus.paused = false;
  if (sound) { beep(); toast(focus.phase === 'break' ? 'Mola zamanı ☕' : 'Molaya son, odaklanma zamanı'); }
  drawFocus();
}

/* ---------- YANLIŞ DEFTERİ ---------- */
let nbFilter = 'open';
function vNotebook() {
  const nb = (state.notebook || []).slice().sort((a, b) => (a.solved - b.solved) || (a.date < b.date ? 1 : -1));
  const list = nb.filter(x => nbFilter === 'all' || (nbFilter === 'open' ? !x.solved : x.solved));
  const subjects = [...new Set(state.sources.map(s => s.subject).concat(SUBJECTS))];
  return `<h1>Yanlış defteri</h1><p class="sub">Yanlış yaptığın ya da boş bıraktığın soruları kısaca not et. Koç bunları görür; tekrar ettikçe işaretle.</p>
    <div class="card"><div class="form">
      <label class="f">Ders<select id="nb_sub">${subjects.map(s => `<option>${esc(s)}</option>`).join('')}</select></label>
      <label class="f">Konu<input id="nb_topic" placeholder="örn. Hareket problemleri"></label>
      <label class="f">Kaynak / sayfa (isteğe bağlı)<input id="nb_src" placeholder="örn. Acil s.214 soru 7"></label>
      <label class="f" style="grid-column:1/-1">Neden yanlış? Ne öğrendin?<textarea id="nb_text" rows="2" placeholder="örn. Bağıl hızı ters aldım; aynı yönde hızlar çıkarılır."></textarea></label></div>
      <div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn pri" data-act="nbAdd">Deftere ekle</button></div></div>
    <div class="row between" style="margin:18px 0 10px"><div class="seg">${[['open', 'Açık'], ['solved', 'Öğrendim'], ['all', 'Tümü']].map(([k, l]) => `<button class="${nbFilter === k ? 'on' : ''}" data-act="nbFilter" data-v="${k}">${l}</button>`).join('')}</div><span class="m">${nb.filter(x => !x.solved).length} açık · ${nb.length} toplam</span></div>
    ${list.length ? list.map(x => `<div class="nb ${x.solved ? 'done' : ''}" style="--c:${col(x.subject)}"><div class="grow"><div class="t">${esc(x.topic || 'Konu belirtilmedi')} <span class="chip mute">${esc(x.subject)}</span></div>
      <div class="m">${esc(x.text || '')}</div><div class="m small">${fmtDate(x.date)}${x.src ? ' · ' + esc(x.src) : ''}${x.reviews ? ` · ${x.reviews} kez tekrar edildi` : ''}</div></div>
      <div class="acts"><button class="btn sm" data-act="nbReview" data-id="${x.id}">${x.solved ? 'Tekrar aç' : 'Tekrar ettim'}</button><button class="ibtn" data-act="nbDel" data-id="${x.id}" aria-label="Sil">${ic('trash', 18)}</button></div></div>`).join('') : '<div class="empty">Burada henüz bir şey yok.</div>'}`;
}

/* ---------- KOÇ (Gemini) ---------- */
const GKEY = 'yks-gemini-key', GCHAT = 'yks-coach';
const PERSONAS = {
  koc: { name: 'Motivasyon koçu', emoji: '💪', desc: 'Enerjik, destekleyici, hedef odaklı',
    p: 'Sen enerjik ve destekleyici bir YKS motivasyon koçusun. Öğrencinin emeğini fark et, somut ve küçük adımlar öner, umut ver ama gerçekçi ol.' },
  sert: { name: 'Sert hoca', emoji: '😤', desc: 'Disiplinli, lafını esirgemez',
    p: 'Sen disiplinli, sert ama öğrencisini önemseyen bir dershane hocasısın. Aksatılan işleri, geciken tekrarları ve bahaneleri açıkça eleştirir, gerektiğinde kızarsın. Asla hakaret etme, aşağılama; sertliğin öğrenciyi harekete geçirmek için. Sonunda mutlaka net bir görev ver.' },
  kanka: { name: 'Çalışma arkadaşı', emoji: '🤝', desc: 'Samimi, esprili, yanında',
    p: 'Sen öğrencinin aynı sınava hazırlanan samimi, esprili çalışma arkadaşısın (kanka). Rahat bir dille konuş, birlikte çalışıyormuş gibi davran, ama onu işten de kaçırma.' },
  ogretmen: { name: 'Konu öğretmeni', emoji: '📐', desc: 'Konu anlatır, soru sorar',
    p: 'Sen alanında uzman, sabırlı bir YKS öğretmenisin. Konuları kısa, adım adım ve örnekli anlat; ÖSYM tarzı mini sorular sor, cevabı bekle ve açıkla. Formülleri sade yaz.' },
  mentor: { name: 'Sakin mentor', emoji: '🌿', desc: 'Stres, kaygı ve denge',
    p: 'Sen sakin, şefkatli bir mentorsun. Sınav kaygısı, stres, uyku ve tükenmişlik konularında öğrenciyi dinler, sakinleştirir, nefes ve mola önerileri verirsin. Gerektiğinde bir yakına ya da uzmana danışmasını önerirsin.' },
  aile: { name: 'Aile büyüğü', emoji: '🫶', desc: 'Tatlı-sert, sahiplenici',
    p: 'Sen öğrenciyi çok seven, tatlı-sert bir aile büyüğüsün. Emeğine teşekkür eder, gurur duyduğunu söylersin; tembellik görünce sitem eder, uyku ve yemek düzenini de sorarsın.' },
  ozel: { name: 'Kendi karakterim', emoji: '✏️', desc: 'Kimle konuşacağını sen yaz', p: '' },
};
const TOPICS = {
  genel: 'Genel durum değerlendirmesi', eksik: 'Eksiklerim ve zayıf noktalarım', plan: 'Bugünün / bu haftanın planı', motivasyon: 'Motivasyon ve moral',
  deneme: 'Deneme analizi', konu: 'Konu anlatımı / soru çözümü', stres: 'Stres, kaygı, uyku', serbest: 'Serbest sohbet',
};
const QUICK = [['Moral ver', 'Biraz moralim bozuk, bana moral verir misin?'], ['Kız bana', 'Son günlerdeki performansıma bak ve hak ettiysem bana kız, beni silkele.'],
  ['Teşekkür et', 'Son günlerde yaptıklarıma bak; iyi gittiğim yerler için beni tebrik et.'], ['Eksiklerim', 'Verilerime göre en büyük eksiklerim neler? Öncelik sırasıyla söyle.'],
  ['Bugün ne yapayım?', 'Bugünkü plana ve durumuma göre bugün neye odaklanmalıyım?']];
let coach = null, coachBusy = false, coachDraft = '', coachCtl = null, modelList = null;
function coachLoad() {
  if (coach) return coach;
  try { coach = JSON.parse(localStorage.getItem(GCHAT) || 'null'); } catch (e) { coach = null; }
  coach = Object.assign({ persona: 'koc', topic: 'genel', custom: '', subject: '', model: 'gemini-flash-latest', share: true, msgs: [] }, coach || {});
  return coach;
}
function coachSave() { try { localStorage.setItem(GCHAT, JSON.stringify(Object.assign({}, coach, { msgs: coach.msgs.slice(-80) }))); } catch (e) { /* yer yok */ } }
const gkey = () => localStorage.getItem(GKEY) || '';

function coachContext() {
  const t = today(), S = state.settings, day = state.days[t], L = state.logs, P = prefs();
  const lines = [];
  lines.push(`Bugün: ${fmtDate(t)} ${WD[E.weekday(t)]}. YKS: ${fmtDate(S.examDate)} (${E.diffDays(t, S.examDate)} gün kaldı${S.examDateConfirmed ? '' : ', tarih tahmini'}).`);
  if (P.name) lines.push(`Öğrencinin adı: ${P.name}.`);
  if (day) {
    const done = day.tasks.filter(x => x.done), open = day.tasks.filter(x => !x.done);
    lines.push(`Bugünün planı: ${day.tasks.length} görev, ${fmtMin(day.tasks.reduce((a, x) => a + x.minutes, 0))}. Tamamlanan: ${done.length} (${fmtMin(done.reduce((a, x) => a + (x.actual || 0), 0))} çalışıldı).${day.closed ? ' Gün kapatıldı.' : ''}`);
    if (done.length) lines.push('Bugün bitenler: ' + done.map(x => taskInfo(x).title).slice(0, 8).join('; '));
    if (open.length) lines.push('Bugün bekleyenler: ' + open.map(x => `${taskInfo(x).title} (${taskInfo(x).subject}, ~${x.minutes} dk)`).slice(0, 8).join('; '));
  }
  const byDay = {}; L.forEach(l => byDay[l.date] = (byDay[l.date] || 0) + l.minutes);
  const last7 = []; for (let i = 7; i >= 1; i--) { const d = E.addDays(t, -i); last7.push(`${fmtDate(d, false)}: ${fmtMin(byDay[d] || 0)}`); }
  lines.push('Son 7 gün çalışma: ' + last7.join(', ') + '.');
  let streak = 0; for (let i = byDay[t] ? 0 : 1; byDay[E.addDays(t, -i)]; i++) streak++;
  const capAvg = S.cap.reduce((a, b) => a + b, 0) / 7 * S.focus;
  lines.push(`Kesintisiz çalışma serisi: ${streak} gün. Planlanan günlük ortalama kapasite: ${fmtMin(capAvg)}. Toplam kayıtlı çalışma: ${fmtMin(L.reduce((a, l) => a + l.minutes, 0))}.`);
  const sub = {}; state.sources.forEach(s => { if (s.measure !== 'page') return; const p = E.sourceProgress(state, s); const o = sub[s.subject] || (sub[s.subject] = { t: 0, d: 0 }); o.t += p.total; o.d += p.done; });
  const r7 = {}; L.filter(l => E.diffDays(l.date, t) <= 7).forEach(l => { if (l.subject) r7[l.subject] = (r7[l.subject] || 0) + l.minutes; });
  lines.push('Derslere göre ilerleme: ' + Object.entries(sub).map(([k, o]) => `${k} %${o.t ? Math.round(o.d / o.t * 100) : 0} (son 7 gün ${fmtMin(r7[k] || 0)})`).join(', ') + '.');
  lines.push('Kaynaklar: ' + state.sources.map(s => { const p = E.sourceProgress(state, s); return `${s.name} %${Math.round(p.pct * 100)}, hedef ${fmtShort(E.targetFor(state, s))}`; }).join('; ') + '.');
  const ws = weakSpots(); if (ws.length) lines.push('Uygulamanın tespit ettiği zayıf noktalar: ' + ws.map(w => `${w.title} — ${w.text}`).join(' | '));
  const den = state.denemeler.filter(d => d.net != null).sort((a, b) => a.date < b.date ? -1 : 1).slice(-6);
  if (den.length) lines.push('Son denemeler: ' + den.map(d => `${fmtShort(d.date)} ${d.type} ${d.net} net`).join(', ') + '.'); else lines.push('Henüz net girilmiş deneme yok.');
  const nb = (state.notebook || []).filter(x => !x.solved).slice(-6);
  if (nb.length) lines.push('Yanlış defterindeki son açık notlar: ' + nb.map(x => `${x.subject}/${x.topic}: ${x.text}`).join(' | '));
  const moods = Object.entries(state.moods || {}).sort().slice(-5);
  if (moods.length) lines.push('Son ruh hali kayıtları: ' + moods.map(([d, v]) => `${fmtDate(d, false)} ${MOODS[v - 1][1]}`).join(', ') + '.');
  return lines.join('\n');
}
function systemPrompt() {
  const c = coachLoad(), per = PERSONAS[c.persona] || PERSONAS.koc;
  const who = c.persona === 'ozel' ? (c.custom.trim() ? `Şu karakteri canlandır: ${c.custom.trim()}` : PERSONAS.koc.p) : per.p;
  return `${who}
Öğrenci YKS'ye (TYT-AYT) hazırlanıyor ve "YKS Asistanı" adlı çalışma uygulamasını kullanıyor.
Sohbetin konusu: ${TOPICS[c.topic] || 'Serbest'}${c.subject.trim() ? ` (özellikle: ${c.subject.trim()})` : ''}.
Kurallar:
- Her zaman Türkçe konuş. Öz ve anlaşılır yaz; öğrenci uzun anlatım isterse uzat. Yanıtını her zaman tam cümleyle bitir, yarım bırakma.
- ${c.share ? 'Aşağıdaki uygulama verilerine dayanarak somut konuş (ders adı, konu adı, dakika, tarih ver). Verilerde olmayan şeyi uydurma; bilmiyorsan sor.' : 'Öğrenci verilerini paylaşmadı; genel konuş, gerekirse durumunu sor.'}
- Karakterine sadık kal. Kızman istenirse kız ama hakaret etme; teşekkür, tebrik ve moral vermekten çekinme.
- Gerekirse sonunda tek, net bir sonraki adım öner.
${c.share ? '\n--- UYGULAMA VERİLERİ ---\n' + coachContext() : ''}`;
}
function md(s) {
  const lines = esc(s).split('\n'); let out = '', list = null, code = false;
  const inline = x => x.replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>');
  const close = () => { if (list) { out += `</${list}>`; list = null; } };
  for (const ln of lines) {
    if (/^```/.test(ln)) { close(); out += code ? '</pre>' : '<pre>'; code = !code; continue; }
    if (code) { out += ln + '\n'; continue; }
    let m;
    if ((m = ln.match(/^\s*[-*•]\s+(.*)/))) { if (list !== 'ul') { close(); out += '<ul>'; list = 'ul'; } out += `<li>${inline(m[1])}</li>`; continue; }
    if ((m = ln.match(/^\s*\d+[.)]\s+(.*)/))) { if (list !== 'ol') { close(); out += '<ol>'; list = 'ol'; } out += `<li>${inline(m[1])}</li>`; continue; }
    close();
    if ((m = ln.match(/^#{1,4}\s+(.*)/))) { out += `<h4>${inline(m[1])}</h4>`; continue; }
    if (ln.trim()) out += `<p>${inline(ln)}</p>`;
  }
  close(); if (code) out += '</pre>';
  return out;
}
function vCoach() {
  const c = coachLoad(), key = gkey(), per = PERSONAS[c.persona] || PERSONAS.koc;
  if (!key) return `<h1>Koç</h1><p class="sub">Google Gemini ile çalışan kişisel koçun. Verilerini görür; moral verir, kızar, teşekkür eder, konu anlatır.</p>
    <div class="card setup"><h2 class="card-h">${ic('key')} Gemini API anahtarını gir</h2>
      <ol class="steps"><li><a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a> adresine Google hesabınla gir.</li><li><b>Create API key</b> ile ücretsiz bir anahtar oluştur ve kopyala.</li><li>Aşağıya yapıştırıp kaydet.</li></ol>
      <div class="row"><input id="g_key" type="password" class="grow" placeholder="AIza…" autocomplete="off"><button class="btn pri" data-act="saveKey">Kaydet</button></div>
      <p class="m small">Anahtar yalnızca bu cihazdaki tarayıcıda saklanır, yedek dosyasına girmez. Mesajların ve (izin verirsen) çalışma özetin doğrudan Google'a gönderilir.</p></div>
    ${weakCard()}`;
  const msgs = c.msgs.map(m => `<div class="msg ${m.role}">${m.role === 'model' ? `<span class="av">${per.emoji}</span>` : ''}<div class="bubble">${m.role === 'model' ? md(m.text) : esc(m.text).replace(/\n/g, '<br>')}${m.cut && m === c.msgs[c.msgs.length - 1] && !coachBusy ? `<div class="cont"><button class="chip-btn" data-act="contChat">Yanıt yarım kaldı · Devam ettir</button></div>` : ''}</div></div>`).join('');
  return `<div class="coach">
    <section class="chat card">
      <header class="chat-h"><span class="av big">${per.emoji}</span><div class="grow"><b>${esc(c.persona === 'ozel' && c.custom.trim() ? c.custom.trim().slice(0, 40) : per.name)}</b><span class="m">${esc(TOPICS[c.topic])}${c.subject ? ' · ' + esc(c.subject) : ''}</span></div>
        <details class="kebab"><summary class="ibtn" aria-label="Menü" title="Menü">${ic('more', 20)}</summary><div class="menu">
          <button data-act="coachSettings">${ic('settings', 18)} Ayarlar</button>
          <button data-act="clearChat" class="danger">${ic('trash', 18)} Mesajları sil</button></div></details></header>
      <div class="chat-log" id="chatLog">${msgs || `<div class="empty">Merhaba! Ne konuşmak istersin? Aşağıya yaz; örneğin "bana moral ver", "eksiklerim neler?" ya da "bugün ne çalışayım?"</div>`}</div>
      <div class="composer"><textarea id="chatIn" rows="1" placeholder="Mesajını yaz…" title="Enter gönderir, Shift+Enter alt satır" data-input="chatDraft">${esc(coachDraft)}</textarea>
        ${coachBusy ? `<button class="btn" data-act="stopChat">Durdur</button>` : `<button class="btn pri send" data-act="sendChat" aria-label="Gönder">${ic('send', 18)}</button>`}</div>
    </section></div>`;
}
/* Koç ayarları: sağ üstteki ⋮ menüsünden açılan pencere */
function coachSettingsHtml() {
  const c = coachLoad();
  return `<div class="coach-set">
      <div class="card"><h2 class="card-h">Kiminle konuşuyorsun?</h2><div class="personas">${Object.entries(PERSONAS).map(([k, p]) => `<button class="persona ${c.persona === k ? 'on' : ''}" data-act="persona" data-v="${k}"><span>${p.emoji}</span><b>${p.name}</b><small>${p.desc}</small></button>`).join('')}</div>
        ${c.persona === 'ozel' ? `<label class="f" style="margin-top:10px">Karakteri tarif et<textarea id="g_custom" rows="2" data-change="coachCustom" placeholder="örn. Esprili bir fizik hocası, futbol benzetmeleri yapar">${esc(c.custom)}</textarea></label>` : ''}</div>
      <div class="card"><h2 class="card-h">Ne hakkında?</h2>
        <select data-change="coachTopic">${Object.entries(TOPICS).map(([k, v]) => `<option value="${k}" ${c.topic === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
        <input style="margin-top:8px" data-change="coachSubject" placeholder="Ders / konu (isteğe bağlı) örn. Türev" value="${esc(c.subject)}">
        <label class="f row chk"><input type="checkbox" data-change="coachShare" ${c.share ? 'checked' : ''}> Çalışma verilerimi koçla paylaş</label>
        <button class="btn sm ghost" data-act="showContext" style="margin-top:6px">Koçun gördüğü özeti göster</button></div>
      ${weakCard()}
      <div class="card"><h2 class="card-h">Bağlantı</h2>
        <label class="f">Model<div class="row"><select class="grow" data-change="coachModel">${[...new Set([c.model].concat(modelList || ['gemini-flash-latest', 'gemini-pro-latest']))].map(m => `<option ${m === c.model ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select><button class="ibtn" data-act="loadModels" title="Modelleri getir" aria-label="Modelleri getir">${ic('refresh', 18)}</button></div></label>
        <button class="btn sm danger" data-act="removeKey" style="margin-top:8px">API anahtarını sil</button></div>
</div>`;
}
function refreshCoachSettings() { const b = $('#modal-body'); if (b && !$('#modal').hidden && b.querySelector('.coach-set')) b.innerHTML = coachSettingsHtml(); }
async function gemini(path, body, signal) {
  const url = `https://generativelanguage.googleapis.com/v1beta/${path}${path.includes('?') ? '&' : '?'}key=${encodeURIComponent(gkey())}`;
  const r = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal } : { signal });
  if (!r.ok) { let msg = 'HTTP ' + r.status; try { const j = await r.json(); msg = (j.error && j.error.message) || msg; } catch (e) { /* */ }
    if (r.status === 400 && /API key/i.test(msg)) msg = 'API anahtarı geçersiz görünüyor. Koç ekranından silip yeniden gir.';
    if (r.status === 429) msg = 'Kota doldu ya da çok hızlı istek gönderildi. Biraz bekleyip tekrar dene. (' + msg + ')';
    if (r.status === 404) msg = 'Model bulunamadı. Bağlantı bölümünden ↻ ile modelleri getir ve başka bir model seç. (' + msg + ')';
    throw new Error(msg); }
  return r;
}
async function loadModels(silent) {
  try {
    const j = await (await gemini('models?pageSize=200')).json();
    modelList = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent') && /gemini/.test(m.name) && !/embedding|image|tts|audio|live/i.test(m.name)).map(m => m.name.replace('models/', ''));
    const c = coachLoad(); if (modelList.length && !modelList.includes(c.model) && !/latest$/.test(c.model)) { c.model = modelList.find(m => /flash/.test(m)) || modelList[0]; coachSave(); }
    if (!silent) toast(`${modelList.length} model bulundu`); if (view === 'coach') { render(); refreshCoachSettings(); }
  } catch (e) { if (!silent) toast('Modeller alınamadı: ' + e.message); }
}
/* Tek bir akış isteği: metni parça parça ekrana yazar; bitiş nedenini (finishReason) döndürür. */
async function streamOnce(c, contents, onText) {
  const body = { systemInstruction: { parts: [{ text: systemPrompt() }] }, contents, generationConfig: { temperature: 0.9, maxOutputTokens: 8192 } };
  const r = await gemini(`models/${encodeURIComponent(c.model)}:streamGenerateContent?alt=sse`, body, coachCtl.signal);
  const reader = r.body.getReader(), dec = new TextDecoder(); let buf = '', text = '', finish = null, blocked = false;
  const handle = line => {
    line = line.trim(); if (!line.startsWith('data:')) return;
    let j; try { j = JSON.parse(line.slice(5)); } catch (e) { return; }
    const cand = (j.candidates || [])[0] || {};
    const parts = (cand.content || {}).parts || [];
    const add = parts.filter(p => !p.thought && typeof p.text === 'string').map(p => p.text).join('');
    if (add) { text += add; onText(text); }
    if (cand.finishReason) finish = cand.finishReason;
    if (j.promptFeedback && j.promptFeedback.blockReason) blocked = true;
  };
  try {
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let k; while ((k = buf.indexOf('\n')) >= 0) { handle(buf.slice(0, k)); buf = buf.slice(k + 1); }
    }
    buf += dec.decode(); if (buf.trim()) handle(buf); // son satır yeni satırla bitmeyebilir
  } catch (e) { if (e.name === 'AbortError') throw e; finish = finish || 'NETWORK'; }
  return { text, finish: blocked ? 'BLOCKED' : finish };
}
async function sendChat(text, isContinue) {
  const c = coachLoad(); text = (text || '').trim(); if ((!text && !isContinue) || coachBusy) return;
  if (!gkey()) return toast('Önce API anahtarını gir');
  if (!isContinue) c.msgs.push({ role: 'user', text, at: Date.now() });
  coachDraft = isContinue ? coachDraft : ''; coachBusy = true; coachSave(); render();
  const per = PERSONAS[c.persona] || PERSONAS.koc;
  let prev = '';
  if (isContinue) { const last = c.msgs[c.msgs.length - 1]; if (last && last.role === 'model') { prev = last.text.replace(/\s*…$/, ''); c.msgs.pop(); last.cut = false; } }
  const log = $('#chatLog');
  if (log && isContinue && log.lastElementChild && log.lastElementChild.classList.contains('model')) log.lastElementChild.remove();
  const div = document.createElement('div'); div.className = 'msg model'; div.innerHTML = `<span class="av">${per.emoji}</span><div class="bubble">${prev ? md(prev) : '<span class="typing"><i></i><i></i><i></i></span>'}</div>`;
  if (log) { const em = log.querySelector('.empty'); if (em) em.remove(); log.appendChild(div); log.scrollTop = log.scrollHeight; }
  const show = t => { const cur = $('#chatLog'); const b = cur && cur.lastElementChild && cur.lastElementChild.querySelector('.bubble'); if (b) { b.innerHTML = md(t); cur.scrollTop = cur.scrollHeight; } };
  coachCtl = new AbortController();
  let acc = prev, finish = null;
  try {
    const base = c.msgs.slice(-24).map(m => ({ role: m.role, parts: [{ text: m.text }] }));
    // Yanıt yarıda kesilirse (token sınırı, bağlantı) kaldığı yerden otomatik devam ettir: en fazla 3 kez.
    for (let round = 0; round < 4; round++) {
      const contents = acc ? base.concat([{ role: 'model', parts: [{ text: acc }] }, { role: 'user', parts: [{ text: 'Yanıtın yarıda kesildi. Tekrar etmeden, tam kaldığın yerden (cümlenin ortasıysa ortasından) devam et.' }] }]) : base;
      const before = acc;
      const res = await streamOnce(c, contents, t => show(before + t));
      acc = before + res.text; finish = res.finish;
      if (finish === 'STOP' || finish === 'BLOCKED' || finish === 'SAFETY' || finish === 'PROHIBITED_CONTENT') break;
      if (!res.text && round > 0) break;
    }
    if (finish === 'SAFETY' || finish === 'BLOCKED' || finish === 'PROHIBITED_CONTENT') acc += '\n\n_(Yanıt Google\'ın güvenlik filtresine takıldı. Soruyu farklı ifade etmeyi dene.)_';
    if (!acc.trim()) acc = 'Boş yanıt geldi. Başka bir model seçmeyi ya da tekrar sormayı dene.';
    c.msgs.push({ role: 'model', text: acc, at: Date.now(), cut: finish !== 'STOP' && !/SAFETY|BLOCKED|PROHIBITED/.test(finish || '') });
  } catch (e) {
    if (e.name === 'AbortError') { if (acc) c.msgs.push({ role: 'model', text: acc + ' …', at: Date.now(), cut: true }); }
    else if (acc) { c.msgs.push({ role: 'model', text: acc, at: Date.now(), cut: true }); toast('Bağlantı kesildi: ' + e.message); }
    else { if (!isContinue) { c.msgs.pop(); coachDraft = text; } toast('Gemini hatası: ' + e.message); }
  }
  coachBusy = false; coachCtl = null; coachSave(); if (view === 'coach') render();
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
  return `<h1>İstatistik</h1><p class="sub">Bütün değerler kayıtlarından otomatik hesaplanır.</p>${weakCard()}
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
  ${personalCard()}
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
  <div class="card"><h2 style="margin-bottom:6px">Yedekleme ve geri yükleme</h2><p class="m" style="color:var(--mute);margin:0 0 12px">Veriler bu cihazda kalıcı saklanır ve internetsiz çalışır. PC ↔ tablet aktarımı için yedeği indir, diğer cihazda geri yükle.${state.meta.lastBackup ? ' Son yedek: ' + fmtDate(state.meta.lastBackup.slice(0, 10)) : ''}</p>
    <div class="row"><button class="btn pri" data-act="exportData">⬇ Yedeği indir (.json)</button><button class="btn" data-act="importData">⬆ Yedekten geri yükle</button>${deferredInstall ? '<button class="btn" data-act="install">📲 Uygulamayı yükle</button>' : ''}</div>
    <h3 style="margin-top:16px">Otomatik günlük yerel yedekler</h3>${snaps.map((s, i) => `<div class="row between unit"><span>${fmtDate(s.date)} ${s.at ? new Date(s.at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : ''}</span><button class="btn sm" data-act="restoreSnap" data-i="${i}">Bu yedeğe dön</button></div>`).join('') || '<p class="m" style="color:var(--mute)">Henüz yok.</p>'}
    <div class="row" style="margin-top:14px"><button class="btn danger" data-act="resetAll">Bütün verileri sıfırla</button></div></div>`;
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

/* ---------- yeni arayüzün eylemleri ---------- */
Object.assign(A, {
  toggleTheme: () => { const P = prefs(); const dark = document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches); P.theme = dark ? 'light' : 'dark'; applyTheme(); save(); render(); },
  setTheme: d => { prefs().theme = d.v; applyTheme(); save(); render(); },
  moreNav: () => modal('Menü', `<div class="more-grid">${NAV.filter(([k]) => !NAV_MOBILE.includes(k)).map(([k, l]) => `<button class="more-b ${view === k ? 'on' : ''}" data-act="navClose" data-v="${k}">${ic(k, 24)}<span>${l}</span></button>`).join('')}</div>`, []),
  navClose: d => { closeModal(); A.nav(d); },
  mood: d => { state.moods = state.moods || {}; const v = +d.v; if (state.moods[today()] === v) delete state.moods[today()]; else state.moods[today()] = v; save(); render(); if (state.moods[today()]) toast(v <= 2 ? 'Zor bir gün olabilir. Küçük adımlarla başla; istersen koçunla konuş.' : 'Kaydedildi'); },
  focus: d => openFocus(d.id),
  closeFocus: () => { $('#focus').hidden = true; if (focus && focus.taskId && state.timer && state.timer.taskId === focus.taskId) stopTimer(); focus = null; save(); render(); },
  focusPause: () => { if (!focus) return; if (focus.paused) { focus.endAt = Date.now() + focus.left; focus.paused = false; if (focus.phase === 'work') startTaskTimer(focus.taskId); } else { focus.left = focusLeft(); focus.paused = true; if (focus.taskId && state.timer && state.timer.taskId === focus.taskId) { stopTimer(); save(); } } drawFocus(); },
  focusSkip: () => { if (focus) switchPhase(false); },
  focusLen: d => { if (!focus) return; const P = prefs(); P.pomoWork = +d.w; P.pomoBreak = +d.b; save(); focus.work = +d.w; focus.brk = +d.b; const len = (focus.phase === 'work' ? focus.work : focus.brk) * 60000; focus.left = len; focus.endAt = Date.now() + len; drawFocus(); },
  focusDone: () => { const id = focus && focus.taskId; $('#focus').hidden = true; focus = null; render(); if (id) A.complete({ id }); },
  nbAdd: () => {
    const text = val('nb_text').trim(), topic = val('nb_topic').trim(); if (!text && !topic) return toast('Konu ya da not yaz');
    (state.notebook = state.notebook || []).push({ id: E.uid('n'), date: today(), subject: val('nb_sub'), topic, src: val('nb_src').trim(), text, solved: false, reviews: 0 });
    save(); render(); toast('Deftere eklendi');
  },
  nbFilter: d => { nbFilter = d.v; render(); },
  nbReview: d => { const x = (state.notebook || []).find(n => n.id === d.id); if (!x) return; if (x.solved) x.solved = false; else { x.reviews = (x.reviews || 0) + 1; x.solved = true; } save(); render(); },
  nbDel: d => confirmBox('Notu sil', 'Bu not silinsin mi?', 'Sil', () => { state.notebook = (state.notebook || []).filter(n => n.id !== d.id); save(); render(); }, true),
  saveKey: () => { const k = val('g_key').trim(); if (k.length < 20) return toast('Geçerli bir API anahtarı yapıştır'); localStorage.setItem(GKEY, k); render(); toast('Anahtar kaydedildi'); loadModels(true); },
  removeKey: () => confirmBox('API anahtarını sil', 'Anahtar bu cihazdan silinsin mi? Sohbet geçmişi kalır.', 'Sil', () => { localStorage.removeItem(GKEY); modelList = null; render(); }, true),
  loadModels: () => loadModels(false),
  persona: d => { coachLoad().persona = d.v; coachSave(); render(); refreshCoachSettings(); },
  quick: d => sendChat(QUICK[+d.i][1]),
  sendChat: () => { const el = $('#chatIn'); sendChat(el ? el.value : coachDraft); },
  coachSettings: () => modal('Koç ayarları', coachSettingsHtml(), [{ label: 'Tamam', cls: 'pri', fn: closeModal }]),
  contChat: () => sendChat('', true),
  stopChat: () => { if (coachCtl) coachCtl.abort(); },
  clearChat: () => confirmBox('Sohbeti temizle', 'Bütün mesajlar silinsin mi?', 'Temizle', () => { coachLoad().msgs = []; coachSave(); render(); }, true),
  showContext: () => modal('Koçun gördüğü özet', `<p class="m">Her mesajda güncel hâli gönderilir.</p><pre class="ctx">${esc(coachContext())}</pre>`, [{ label: 'Kapat', fn: closeModal }]),
});
Object.assign(CH, {
  coachTopic: el => { coachLoad().topic = el.value; coachSave(); render(); refreshCoachSettings(); },
  coachSubject: el => { coachLoad().subject = el.value; coachSave(); render(); refreshCoachSettings(); },
  coachCustom: el => { coachLoad().custom = el.value; coachSave(); render(); refreshCoachSettings(); },
  coachShare: el => { coachLoad().share = el.checked; coachSave(); },
  coachModel: el => { coachLoad().model = el.value; coachSave(); },
  prefName: el => { prefs().name = el.value.trim(); save(); render(); toast('Kaydedildi'); },
});
function personalCard() {
  const P = prefs();
  return `<div class="card"><h2 class="card-h">Kişisel</h2><div class="form">
    <label class="f">Adın (karşılamada ve koçta kullanılır)<input data-change="prefName" value="${esc(P.name)}" placeholder="örn. Talha"></label>
    <label class="f">Tema<div class="seg">${[['auto', 'Otomatik'], ['light', 'Açık'], ['dark', 'Koyu']].map(([k, l]) => `<button class="${P.theme === k ? 'on' : ''}" data-act="setTheme" data-v="${k}">${l}</button>`).join('')}</div></label></div>
    <p class="m small">Eski görünüme dönmek için klasördeki <b>index_eski.html</b> dosyasını aç. İki sürüm aynı verileri kullanır.</p></div>`;
}

/* ---------- başlatma ---------- */
function boot() {
  // Dosyalar aynı sürümden mi? (GitHub'a eksik yükleme boş sayfaya yol açmasın)
  const need = ['applyReviewMap', 'startFor', 'viaChunk', 'simulate', 'replanToday'].filter(k => typeof E[k] !== 'function');
  if (need.length || !window.YKSData.REVIEW_MAP) throw new Error((need.length ? 'engine.js' : 'data.js') + ' eski sürüm – en son gönderilen haliyle yeniden yükle');
  state = load();
  applyTheme();
  const closed = E.ensureToday(state, today());
  save(false); snapshot();
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]'); if (!el) return;
    if (el.tagName === 'SUMMARY') return;
    const fn = A[el.dataset.act]; if (fn) { e.preventDefault(); try { fn(el.dataset, el); } catch (err) { console.error(err); toast('Hata: ' + err.message); } }
  });
  document.addEventListener('change', e => { const el = e.target.closest('[data-change]'); if (el && CH[el.dataset.change]) CH[el.dataset.change](el); });
  document.addEventListener('input', e => { if (e.target.dataset.input === 'chatDraft') { coachDraft = e.target.value; e.target.style.height = 'auto'; e.target.style.height = Math.min(160, e.target.scrollHeight) + 'px'; return; } if (e.target.dataset.input === 'filterQ') { filters.q = e.target.value; filters._focus = true; render(); } });
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !$('#modal').hidden) return closeModal();
    if (e.key === 'Escape' && !$('#focus').hidden) return A.closeFocus();
    if (e.key === 'Enter' && !e.shiftKey && e.target.id === 'chatIn') { e.preventDefault(); A.sendChat(); }
  });
  setInterval(tickFocus, 500);
  document.addEventListener('click', e => { document.querySelectorAll('details.kebab[open]').forEach(d => { if (!d.contains(e.target) || e.target.closest('.menu button')) d.open = false; }); }, true);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => renderNav());
  if (gkey()) loadModels(true);
  $('#importFile').addEventListener('change', e => { const f = e.target.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => importText(r.result); r.readAsText(f); });
  setInterval(() => { document.querySelectorAll('[data-timer]').forEach(el => { const t = (state.days[today()] || { tasks: [] }).tasks.find(x => x.id === el.dataset.timer); if (t && elapsed(t)) el.textContent = clock(elapsed(t)); }); }, 1000);
  let lastDay = today();
  const dayCheck = () => { if (today() !== lastDay) { lastDay = today(); stopTimer(); E.ensureToday(state, today()); save(false); snapshot(); render(); toast('Yeni gün: plan hazırlandı'); } };
  setInterval(dayCheck, 30000); document.addEventListener('visibilitychange', () => { if (!document.hidden) dayCheck(); });
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; if (view === 'settings') render(); });
  render();
  if (closed.length) toast(`${closed.length} kapatılmamış gün otomatik kapatıldı; yapılmayanlar yeniden planlandı`);
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
  window.__yks = { get state() { return state; }, E, A, render, save };
}
boot();
})();

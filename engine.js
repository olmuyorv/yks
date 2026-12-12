/* YKS Asistanı – tek planlama motoru (UI'dan bağımsız, saf fonksiyonlar). */
(function (root) {
'use strict';
const DAY = 86400000;
const pad = n => String(n).padStart(2, '0');
const parseD = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const fmtD = t => { const d = new Date(t); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); };
const addDays = (s, n) => fmtD(parseD(s) + n * DAY);
const diffDays = (a, b) => Math.round((parseD(b) - parseD(a)) / DAY); // b - a
const weekday = s => new Date(parseD(s)).getUTCDay(); // 0=Pazar
const localToday = (now = new Date()) => now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
let _seq = 0;
const uid = p => (p || 'x') + Date.now().toString(36) + (++_seq).toString(36) + Math.random().toString(36).slice(2, 5);
const clone = o => JSON.parse(JSON.stringify(o));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const PLANNABLE = { todo: 1, doing: 1, weak: 1, unknown: 1 };

function defaultSettings() {
  return {
    examDate: '2027-06-19', examDateConfirmed: false,
    targetDate: '2027-03-31',
    cap: [240, 300, 300, 300, 300, 300, 360], // Pazar..Cumartesi, dakika
    focus: 0.9,            // verim oranı (mola/dağılma payı)
    maxSubjects: 4, maxSources: 4, maxPerSubject: 150, minBlock: 40, maxBlock: 120, reviewShare: 0.3, reviewMin: 3,
    offDays: [], dayCap: {},
    examStart: { AYT: '2027-02-01' },   // AYT kaynaklarına bu tarihten önce başlanmaz
    examTarget: { TYT: '2027-01-31' },  // TYT kaynaklarının bitiş hedefi
    deneme: { perMonth: { 4: 2 }, days: [6, 3], tyt: 165, ayt: 180, analysis: 45 },
    intervals: [1, 3, 7, 14, 30],
    reviewFactors: [0.10, 0.07, 0.05, 0.04, 0.03],
  };
}

/* ---------- birim yardımcıları ---------- */
const unitAmount = u => (u.start != null && u.end != null && u.end >= u.start) ? u.end - u.start + 1 : null;
function unitRemaining(u) {
  if (!PLANNABLE[u.status]) return 0;
  const a = unitAmount(u);
  return a == null ? null : Math.max(0, a - (u.done || 0));
}
function typeFactor(title) {
  const t = (title || '').toLocaleLowerCase('tr');
  if (/ösym|çıkmış/.test(t)) return 1.15;
  if (/deneme/.test(t)) return 1.2;
  if (/tümevarım|değerlendirme|karma|testler|^test$/.test(t)) return 1.05;
  if (/gündelik|tekrar/.test(t)) return 0.9;
  return 1;
}
function rate(state, src) { // dk / birim (sayfa veya test) — öğrenilmiş
  const sp = state.speed[src.id] || { amt: 0, min: 0 };
  const K = src.measure === 'page' ? 4 : 2; // düşük ağırlık: ilk gerçek kayıtlar tahmini hızla geçersiz kılar
  return (src.prior * K + sp.min) / (K + sp.amt);
}
const unitMpu = (state, src, u) => rate(state, src) * typeFactor(u.title);
function findUnit(state, unitId) {
  for (const s of state.sources) { const u = s.units.find(x => x.id === unitId); if (u) return { src: s, unit: u }; }
  return null;
}
function reviewMinutes(state, src, u, step) {
  const a = unitAmount(u);
  const full = a ? a * unitMpu(state, src, u) : 40;
  return Math.round(clamp(full * state.settings.reviewFactors[Math.min(step, 4)], (state.settings.reviewMin != null ? state.settings.reviewMin : 5), 60));
}

/* ---------- tekrar kaynağı (örn. TYT Mat tekrarları Acil'den) ---------- */
const doneOf = (u, doneMap) => doneMap && doneMap[u.id] != null ? doneMap[u.id] : ((u.status === 'done' || u.status === 'review') ? (unitAmount(u) || 0) : (u.done || 0));
function reviewPool(state, unit) {
  if (!unit || !unit.reviewVia || !unit.reviewVia.length) return null;
  const out = []; for (const id of unit.reviewVia) { const f = findUnit(state, id); if (f && unitAmount(f.unit)) out.push(f); }
  return out.length ? out : null;
}
// Tekrar için tekrar kaynağından sıradaki sayfalar: kalan sayfalar kalan tekrar adımlarına eşit bölünür (sayfa atlanmaz).
function viaChunk(state, unitId, doneMap, stepsLeft) {
  const f = findUnit(state, unitId); const pool = f && reviewPool(state, f.unit); if (!pool) return null;
  const rem = pool.reduce((a, p) => a + Math.max(0, unitAmount(p.unit) - doneOf(p.unit, doneMap)), 0);
  if (rem <= 0) return null;
  let n = Math.ceil(rem / Math.max(1, stepsLeft)); const via = []; let minutes = 0;
  for (const p of pool) {
    if (n <= 0) break;
    const d = doneOf(p.unit, doneMap), r = unitAmount(p.unit) - d; if (r <= 0) continue;
    const k = Math.min(r, n);
    via.push({ srcId: p.src.id, unitId: p.unit.id, from: p.unit.start + d, to: p.unit.start + d + k - 1, amount: k });
    minutes += k * unitMpu(state, p.src, p.unit); n -= k;
  }
  return { via, minutes: Math.max(5, Math.round(minutes)) };
}
function applyReviewMap(state, RM, today) {
  if (!RM || (state.reviewMapV || 0) >= RM.version) return false;
  state.reviewMapV = RM.version;
  const rs = state.sources.find(s => s.id === RM.reviewSource); if (!rs) return false;
  rs.reviewOnly = true;
  const mapped = [];
  for (const sid of RM.from) {
    const src = state.sources.find(s => s.id === sid); if (!src) continue;
    for (const u of src.units) {
      const titles = RM.map[u.title]; if (!titles) continue;
      u.reviewVia = titles.map(t => rs.units.find(x => x.title === t)).filter(Boolean).map(x => x.id);
      if (u.reviewVia.length) mapped.push(u);
    }
  }
  // Önceden bitmiş ama tekrar döngüsü olmayan konular: Acil sayfaları boşa kalmasın diye günde 2 konu olacak şekilde döngü başlat.
  let k = 0;
  for (const u of mapped) {
    if (u.status !== 'done' || state.reviews.some(r => r.unitId === u.id && !r.done)) continue;
    const pool = reviewPool(state, u); if (!pool) continue;
    if (pool.some(p => unitAmount(p.unit) - doneOf(p.unit) > 0)) { startReviewCycle(state, u.id, addDays(today, Math.floor(k / 2) - 1)); k++; }
  }
  return true;
}

/* ---------- durum oluşturma ---------- */
function initState(seedSources, today, reviewMap) {
  const state = { v: 1, settings: defaultSettings(), sources: clone(seedSources), reviews: [], days: {},
    logs: [], speed: {}, denemeler: [], targets: [], meta: { createdAt: today, lastBackup: null } };
  for (const s of state.sources) for (const u of s.units) if (u.status === 'review') startReviewCycle(state, u.id, addDays(today, -1));
  if (reviewMap) applyReviewMap(state, reviewMap, today);
  return state;
}
function startReviewCycle(state, unitId, fromDate, byTask) {
  state.reviews = state.reviews.filter(r => !(r.unitId === unitId && !r.done));
  state.settings.intervals.forEach((iv, step) => state.reviews.push({ id: uid('r'), unitId, step, due: addDays(fromDate, iv), done: false, byTask: byTask || null }));
}

/* ---------- kapasite ve deneme ---------- */
function capacity(settings, d) {
  if (settings.offDays.includes(d)) return 0;
  if (settings.dayCap && settings.dayCap[d] != null) return Math.round(settings.dayCap[d] * settings.focus);
  return Math.round(settings.cap[weekday(d)] * settings.focus);
}
function denemeOn(settings, d) {
  if (d >= settings.examDate || settings.offDays.includes(d)) return null;
  const n = Math.min(settings.deneme.perMonth[parseInt(d.slice(5, 7), 10)] || 0, settings.deneme.days.length);
  if (!n) return null;
  const chosen = settings.deneme.days.slice(0, n);
  const wd = weekday(d);
  if (!chosen.includes(wd)) return null;
  const order = chosen.slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  const type = order.indexOf(wd) % 2 === 0 ? 'TYT' : 'AYT';
  return { type, minutes: (type === 'TYT' ? settings.deneme.tyt : settings.deneme.ayt) + settings.deneme.analysis };
}
function targetFor(state, src) {
  const t = state.targets.find(x => x.srcId === src.id) || state.targets.find(x => x.subject === src.subject && !x.srcId);
  const et = state.settings.examTarget || {};
  let d = t ? t.date : (et[src.exam] || state.settings.targetDate);
  const last = addDays(state.settings.examDate, -1);
  return d > last ? last : d;
}
function startFor(state, src) {
  const es = state.settings.examStart || {};
  return src.startDate || es[src.exam] || null;
}

/* ---------- SİMÜLASYON: bütün planların tek kaynağı ---------- */
function simulate(state, opts) {
  const S = state.settings;
  const from = opts.from;
  const last = addDays(S.examDate, -1);
  const nDays = Math.max(0, diffDays(from, last) + 1);
  const dates = []; for (let i = 0; i < nDays; i++) dates.push(addDays(from, i));
  // kullanılabilir dakika (deneme düşülmüş) ve kümülatif toplam
  const avail = dates.map(d => { const den = denemeOn(S, d); return Math.max(0, capacity(S, d) - (den ? den.minutes : 0)); });
  const cum = [0]; avail.forEach((a, i) => cum.push(cum[i] + a));
  const idxOf = d => clamp(diffDays(from, d), 0, nDays - 1);

  const streams = state.sources.map(src => {
    const units = src.reviewOnly ? [] : src.units.filter(u => unitRemaining(u) > 0);
    units.sort((a, b) => (b.status === 'doing') - (a.status === 'doing'));
    const queue = units.map(u => ({ u, rem: unitRemaining(u), pos: u.start + (u.done || 0), mpu: unitMpu(state, src, u) }));
    return { src, queue, remMin: queue.reduce((t, q) => t + q.rem * q.mpu, 0), target: targetFor(state, src), start: startFor(state, src),
      entitled: 0, assigned: 0, finish: queue.length ? null : 'done', initRem: 0 };
  });
  for (const s of streams) s.initRem = s.remMin;
  const pending = state.reviews.filter(r => !r.done).map(r => {
    const f = findUnit(state, r.unitId); return f ? { ...r, minutes: reviewMinutes(state, f.src, f.unit, r.step), srcId: f.src.id } : null;
  }).filter(Boolean);
  const unitFinish = {};
  // Tekrar kaynağı: simülasyondaki sayfa ilerlemesi ve aynı sayfaları paylaşan tekrar adımlarının sayısı
  const viaDone = {}, sharers = {};
  const sharerIds = u => {
    const key = (u.reviewVia || []).join(',');
    if (!sharers[key]) { const pool = new Set(u.reviewVia || []), ids = new Set();
      for (const s of state.sources) for (const x of s.units) if ((x.reviewVia || []).some(id => pool.has(id))) ids.add(x.id);
      sharers[key] = ids; }
    return sharers[key];
  };
  const stepsLeft = unitId => {
    const f = findUnit(state, unitId); if (!f) return 1;
    const ids = sharerIds(f.unit);
    let n = pending.filter(r => ids.has(r.unitId)).length;
    for (const s of state.sources) for (const x of s.units) if (ids.has(x.id) && PLANNABLE[x.status] && unitAmount(x) && !unitFinish[x.id]) n += S.intervals.length;
    return n;
  };
  const commitVia = via => { for (const v of via || []) { const f = findUnit(state, v.unitId); if (f) viaDone[v.unitId] = doneOf(f.unit, viaDone) + v.amount; } };

  const finishUnit = (s, q, d) => {
    unitFinish[q.u.id] = d;
    S.intervals.forEach((iv, step) => pending.push({ id: 'p' + q.u.id + step, unitId: q.u.id, srcId: s.src.id, step, due: addDays(d, iv),
      minutes: reviewMinutes(state, s.src, q.u, step), projected: true }));
  };
  const consume = (s, unitId, amount, d) => {
    const qi = s.queue.findIndex(q => q.u.id === unitId); if (qi < 0) return;
    const q = s.queue[qi]; const n = Math.min(amount, q.rem);
    q.rem -= n; q.pos += n; s.remMin -= n * q.mpu;
    if (q.rem <= 0) { s.queue.splice(qi, 1); finishUnit(s, q, d); }
  };
  const take = (s, budget, d, tasks) => {
    let left = budget, used = 0;
    while (left > 0 && s.queue.length) {
      const q = s.queue[0];
      let n = Math.floor(left / q.mpu + 1e-9);
      if (n < 1) { if (used === 0 && left >= q.mpu * 0.6) n = 1; else break; }
      n = Math.min(n, q.rem);
      if (q.rem - n > 0 && (q.rem - n) * q.mpu < 15) n = q.rem; // küçük artık bırakma
      const minutes = Math.round(n * q.mpu);
      const prev = tasks.find(x => x.kind === 'new' && x.unitId === q.u.id && x.to + 1 === q.pos);
      if (prev) { prev.to += n; prev.amount += n; prev.minutes += minutes; }
      else tasks.push({ kind: 'new', srcId: s.src.id, unitId: q.u.id, from: q.pos, to: q.pos + n - 1, amount: n, minutes });
      q.pos += n; q.rem -= n; left -= minutes; used += minutes; s.remMin -= n * q.mpu;
      if (q.rem <= 0) { s.queue.shift(); finishUnit(s, q, d); }
    }
    if (s.remMin < 0.5) s.remMin = 0;
    return used;
  };

  const days = [];
  for (let i = 0; i < nDays; i++) {
    const d = dates[i];
    if (i === 0 && opts.locked) {
      for (const t of opts.locked) {
        if (t.done) continue;
        if (t.kind === 'new') { const s = streams.find(x => x.src.id === t.srcId); if (s) consume(s, t.unitId, t.amount, d); }
        if (t.kind === 'review') { const k = pending.findIndex(r => r.id === t.reviewId); if (k >= 0) pending.splice(k, 1); commitVia(t.via); }
      }
      for (const s of streams) if (!s.finish && s.remMin <= 0 && !s.queue.length) s.finish = d;
      days.push({ date: d, cap: capacity(S, d), tasks: opts.locked, total: opts.locked.reduce((a, t) => a + (t.minutes || 0), 0), locked: true });
      continue;
    }
    let cap = opts.capOverride && opts.capOverride[d] != null ? opts.capOverride[d] : capacity(S, d);
    const fullCap = cap;
    const tasks = [];
    const den = denemeOn(S, d);
    if (den) { tasks.push({ kind: 'deneme', type: den.type, minutes: den.minutes }); cap = Math.max(0, cap - den.minutes); }
    // 1) vadesi gelen tekrarlar (öncelikli)
    const due = pending.filter(r => r.due <= d).sort((a, b) => a.due < b.due ? -1 : a.due > b.due ? 1 : a.step - b.step);
    let rUsed = 0; const rLimit = Math.max(cap * S.reviewShare, Math.min(cap, 30));
    for (const r of due) {
      const ch = viaChunk(state, r.unitId, viaDone, stepsLeft(r.unitId));
      const rm = ch ? ch.minutes : r.minutes;
      if (rUsed + rm > rLimit) continue;
      const task = { kind: 'review', reviewId: r.id, unitId: r.unitId, srcId: r.srcId, step: r.step, minutes: rm, projected: !!r.projected };
      if (ch) { task.via = ch.via; commitVia(ch.via); }
      tasks.push(task);
      rUsed += rm; pending.splice(pending.indexOf(r), 1);
    }
    cap -= rUsed;
    // 2) yeni konu: hedef tarihe göre aciliyet ağırlıklı adil paylaştırma
    const active = streams.filter(s => s.remMin > 0 && (!s.start || d >= s.start));
    if (cap > 0 && active.length) {
      let sumP = 0;
      for (const s of active) { const ti = idxOf(s.target); const av = Math.max(1, cum[Math.max(ti, i) + 1] - cum[i]); s.p = s.remMin / av; sumP += s.p; }
      for (const s of active) s.entitled += cap * s.p / sumP;
      const subjMin = {}; const picked = new Set(); let nSrc = 0;
      for (let guard = 0; guard < 40 && cap >= Math.min(S.minBlock, 15); guard++) {
        const ok = s => s.remMin > 0 && (subjMin[s.src.subject] || 0) < S.maxPerSubject && (picked.has(s) || nSrc < S.maxSources) &&
          (subjMin[s.src.subject] != null || Object.keys(subjMin).length < S.maxSubjects);
        let cands = active.filter(s => ok(s) && !picked.has(s));
        if (!cands.length) cands = active.filter(s => ok(s) && !s.blocked);
        if (!cands.length) break;
        cands.sort((a, b) => (b.entitled - b.assigned) - (a.entitled - a.assigned));
        const s = cands[0];
        const perLeft = S.maxPerSubject - (subjMin[s.src.subject] || 0);
        const block = Math.min(cap, perLeft, S.maxBlock, Math.max(S.minBlock, Math.round(s.entitled - s.assigned)));
        const used = block >= Math.min(S.minBlock, cap) ? take(s, block, d, tasks) : 0;
        if (!picked.has(s)) { picked.add(s); nSrc++; }
        if (!used) { s.blocked = true; continue; }
        cap -= used; s.assigned += used; subjMin[s.src.subject] = (subjMin[s.src.subject] || 0) + used;
        if (!s.finish && s.remMin <= 0) s.finish = d;
      }
      for (const s of active) delete s.blocked;
    }
    for (const s of streams) if (s.target === d) s.remAtTarget = s.remMin;
    days.push({ date: d, cap: fullCap, tasks, total: tasks.reduce((a, t) => a + t.minutes, 0) });
  }
  const finish = {}, remaining = {}, leftover = {}, atTarget = {};
  for (const s of streams) { finish[s.src.id] = s.finish === 'done' ? null : s.finish; remaining[s.src.id] = Math.round(s.initRem); leftover[s.src.id] = Math.round(s.remMin);
    atTarget[s.src.id] = Math.round(s.remAtTarget != null ? s.remAtTarget : (s.target < from ? s.initRem : s.remMin)); }
  return { days, finish, remaining, leftover, atTarget, unitFinish, overdueReviews: pending.filter(r => r.due <= last).length, avail, from };
}

/* ---------- günlük plan ---------- */
function decorate(tasks) { return tasks.map(t => ({ ...t, id: uid('t'), done: false })); }
function buildToday(state, today) {
  const sim = simulate(state, { from: today });
  const tasks = sim.days.length ? decorate(sim.days[0].tasks) : [];
  state.days[today] = { tasks, closed: false, createdAt: Date.now() };
  return state.days[today];
}
function replanToday(state, today) {
  const day = state.days[today];
  const keep = day ? day.tasks.filter(t => t.done) : [];
  const spent = keep.reduce((a, t) => a + (t.actual || t.minutes || 0), 0);
  const cap = Math.max(0, capacity(state.settings, today) - spent);
  const keepDeneme = keep.some(t => t.kind === 'deneme');
  const sim = simulate(state, { from: today, capOverride: { [today]: cap } });
  let fresh = sim.days.length ? sim.days[0].tasks : [];
  if (keepDeneme) fresh = fresh.filter(t => t.kind !== 'deneme');
  state.days[today] = { tasks: keep.concat(decorate(fresh)), closed: false, createdAt: Date.now() };
  return state.days[today];
}
function ensureToday(state, today) {
  const closedAuto = [];
  for (const d of Object.keys(state.days)) if (d < today && !state.days[d].closed) { state.days[d].closed = true; state.days[d].autoClosed = true; closedAuto.push(d); }
  if (!state.days[today]) buildToday(state, today);
  return closedAuto;
}
function forecast(state, today) {
  const day = state.days[today];
  if (day && !day.closed) return simulate(state, { from: today, locked: day.tasks });
  const sim = simulate(state, { from: day && day.closed ? addDays(today, 1) : today });
  return sim;
}

/* ---------- görev tamamlama / geri alma / günü bitir ---------- */
function updateSpeed(state, src, amount, minutesNorm) {
  if (!(amount > 0) || !(minutesNorm > 0)) return;
  const r = rate(state, src);
  const m = clamp(minutesNorm, amount * r / 4, amount * r * 4);
  const sp = state.speed[src.id] || { amt: 0, min: 0, n: 0 };
  sp.amt = sp.amt * 0.97 + amount; sp.min = sp.min * 0.97 + m; sp.n = (sp.n || 0) + 1;
  state.speed[src.id] = sp;
}
function completeTask(state, date, taskId, input) {
  const day = state.days[date]; if (!day) throw new Error('Gün bulunamadı');
  const t = day.tasks.find(x => x.id === taskId); if (!t || t.done) return null;
  const minutes = Math.max(1, Math.round(+input.minutes || t.minutes));
  const undo = { speed: clone(state.speed) };
  const log = { id: uid('l'), taskId, date, kind: t.kind, minutes, questions: +input.questions || 0, correct: +input.correct || 0 };
  if (t.kind === 'new') {
    const f = findUnit(state, t.unitId); if (!f) throw new Error('Konu bulunamadı');
    const { src, unit } = f;
    const amount = clamp(Math.round(input.amount != null ? +input.amount : t.amount), 0, unitAmount(unit) - (unit.done || 0));
    undo.unit = { done: unit.done, status: unit.status, doneDate: unit.doneDate };
    unit.done = (unit.done || 0) + amount;
    if (amount > 0 && unit.status !== 'doing') unit.status = 'doing';
    if (unit.done >= unitAmount(unit)) { unit.status = 'done'; unit.doneDate = date; startReviewCycle(state, unit.id, date, taskId); }
    updateSpeed(state, src, amount, minutes / typeFactor(unit.title));
    Object.assign(log, { srcId: src.id, unitId: unit.id, subject: src.subject, amount, measure: src.measure });
    t.doneAmount = amount;
  } else if (t.kind === 'review') {
    const r = state.reviews.find(x => x.id === t.reviewId);
    const f = findUnit(state, t.unitId);
    if (r) {
      undo.reviews = clone(state.reviews.filter(x => x.unitId === r.unitId));
      r.done = true; r.doneDate = date;
      const iv = state.settings.intervals;
      for (const o of state.reviews) if (o.unitId === r.unitId && !o.done && o.step > r.step) {
        const min = addDays(date, iv[o.step] - iv[r.step]); if (o.due < min) o.due = min;
      }
    }
    Object.assign(log, { srcId: t.srcId, unitId: t.unitId, subject: f ? f.src.subject : '' });
    if (t.via && t.via.length) { // tekrar, tekrar kaynağının sayfalarından yapıldı: oradaki ilerlemeyi işle
      undo.via = []; let amt = 0, vsrc = null, tf = 1;
      for (const v of t.via) {
        const fv = findUnit(state, v.unitId); if (!fv) continue;
        undo.via.push({ unitId: v.unitId, done: fv.unit.done, status: fv.unit.status, doneDate: fv.unit.doneDate });
        const a = unitAmount(fv.unit) || 0;
        fv.unit.done = Math.min(a, doneOf(fv.unit) + v.amount);
        if (fv.unit.done >= a) { fv.unit.status = 'done'; fv.unit.doneDate = date; } else if (fv.unit.done > 0) fv.unit.status = 'doing';
        amt += v.amount; vsrc = fv.src; tf = typeFactor(fv.unit.title);
      }
      if (vsrc) { updateSpeed(state, vsrc, amt, minutes / tf); log.viaSrcId = vsrc.id; log.amount = amt; }
    }
  } else if (t.kind === 'deneme') {
    const rec = { id: uid('d'), taskId, date, type: input.type || t.type, net: input.net !== '' && input.net != null ? +input.net : null, minutes };
    state.denemeler.push(rec);
    Object.assign(log, { subject: 'Deneme', denemeType: rec.type, net: rec.net });
  }
  state.logs.push(log);
  t.done = true; t.actual = minutes; t.undo = undo;
  return t;
}
function undoTask(state, date, taskId) {
  const day = state.days[date]; const t = day && day.tasks.find(x => x.id === taskId);
  if (!t || !t.done) return false;
  const u = t.undo || {};
  if (t.kind === 'new' && u.unit) {
    const f = findUnit(state, t.unitId);
    if (f) Object.assign(f.unit, u.unit);
    state.reviews = state.reviews.filter(r => r.byTask !== taskId);
  }
  if (t.kind === 'review' && u.reviews) {
    const unitId = t.unitId;
    state.reviews = state.reviews.filter(r => r.unitId !== unitId).concat(u.reviews);
  }
  if (t.kind === 'review' && u.via) for (const v of u.via) {
    const fv = findUnit(state, v.unitId); if (!fv) continue;
    fv.unit.done = v.done; fv.unit.status = v.status;
    if (v.doneDate === undefined) delete fv.unit.doneDate; else fv.unit.doneDate = v.doneDate;
  }
  if (t.kind === 'deneme') state.denemeler = state.denemeler.filter(d => d.taskId !== taskId);
  if (u.speed) state.speed = u.speed;
  state.logs = state.logs.filter(l => l.taskId !== taskId);
  t.done = false; delete t.actual; delete t.undo; delete t.doneAmount;
  return true;
}
function endDay(state, date, partials) {
  const day = state.days[date]; if (!day || day.closed) return null;
  const sum = { done: 0, partial: 0, moved: 0 };
  for (const t of day.tasks) {
    if (t.done) { sum.done++; continue; }
    const p = partials && partials[t.id];
    if (t.kind === 'new' && p && +p.amount > 0) {
      completeTask(state, date, t.id, { amount: Math.min(+p.amount, t.amount), minutes: +p.minutes || Math.round(t.minutes * (+p.amount) / t.amount) });
      t.partial = true; sum.partial++;
    } else { t.missed = true; sum.moved++; }
  }
  day.closed = true; day.closedAt = Date.now();
  return sum;
}

/* ---------- analiz: hedefler, eksik bilgiler, istatistik ---------- */
function issues(state) {
  const out = [];
  for (const s of state.sources) for (const u of s.units) {
    if (PLANNABLE[u.status] && unitAmount(u) == null) out.push({ kind: 'amount', src: s, unit: u, text: s.measure === 'page' ? 'Bitiş sayfası eksik – planlanamıyor' : 'Test/sayfa sayısı eksik – planlanamıyor' });
    if (u.status === 'unknown') out.push({ kind: 'status', src: s, unit: u, text: 'Durumu belirtilmemiş – şimdilik yapılacak sayılıyor' });
    if (/yaklaşık/i.test(u.note || '')) out.push({ kind: 'approx', src: s, unit: u, text: u.note });
  }
  return out;
}
function sourceProgress(state, src) {
  let total = 0, done = 0, unknown = 0;
  for (const u of src.units) {
    const a = unitAmount(u); if (a == null) { if (PLANNABLE[u.status]) unknown++; continue; }
    total += a; done += (u.status === 'done' || u.status === 'review') ? a : Math.min(a, u.done || 0);
  }
  return { total, done, pct: total ? done / total : 0, unknown };
}
function targetsReport(state, sim) {
  const S = state.settings; const rows = [];
  const cumUntil = d => { const i = clamp(diffDays(sim.from, d), -1, sim.avail.length - 1); let t = 0; for (let k = 0; k <= i; k++) t += sim.avail[k]; return t; };
  let totRem = 0;
  for (const s of state.sources) {
    const remMin = sim.remaining[s.id] != null ? sim.remaining[s.id] : 0;
    let remAmt = 0; for (const u of s.units) { const r = unitRemaining(u); if (r) remAmt += r; }
    const target = targetFor(state, s);
    const daysLeft = Math.max(1, diffDays(sim.from, target) + 1);
    const fin = sim.finish[s.id];
    const pr = sourceProgress(state, s);
    rows.push({ src: s, remAmt, remMin, target, finish: fin, onTrack: remMin === 0 || (fin && fin <= target),
      perDay: Math.round(remMin / daysLeft), pct: pr.pct, unknown: pr.unknown });
    totRem += remMin;
  }
  const availToTarget = cumUntil(S.targetDate);
  const availToExam = cumUntil(addDays(S.examDate, -1));
  const allFinish = rows.reduce((m, r) => r.remMin > 0 ? (r.finish == null ? 'never' : (m === 'never' ? m : (r.finish > (m || '') ? r.finish : m))) : m, null);
  return { rows, totRem, availToTarget, availToExam, ratio: availToTarget ? totRem / availToTarget : Infinity, allFinish };
}

const Engine = { startFor, applyReviewMap, viaChunk, reviewPool, DAY, parseD, fmtD, addDays, diffDays, weekday, localToday, uid, clone, clamp,
  defaultSettings, initState, unitAmount, unitRemaining, typeFactor, rate, unitMpu, findUnit, reviewMinutes,
  startReviewCycle, capacity, denemeOn, targetFor, simulate, buildToday, replanToday, ensureToday, forecast,
  completeTask, undoTask, endDay, updateSpeed, issues, sourceProgress, targetsReport, PLANNABLE };
if (typeof module !== 'undefined' && module.exports) module.exports = Engine; else root.Engine = Engine;
})(typeof window !== 'undefined' ? window : globalThis);

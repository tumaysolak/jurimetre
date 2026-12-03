'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const PUB = path.join(__dirname, 'public');
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_FILE = path.join(DATA_DIR, 'events.json');

let events = {};
try { events = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch (e) { events = {}; }

let saveTimer = null;
function save() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const tmp = DB_FILE + '.tmp';
    fs.writeFile(tmp, JSON.stringify(events), err => { if (!err) fs.rename(tmp, DB_FILE, () => {}); });
  }, 400);
}

const ALPH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function code(n) { const b = crypto.randomBytes(n); let s = ''; for (let i = 0; i < n; i++) s += ALPH[b[i] % ALPH.length]; return s; }
const uid = () => crypto.randomBytes(5).toString('hex');
const tok = () => crypto.randomBytes(16).toString('hex');
const str = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
function int(v, min, max, d) { v = Math.round(Number(v)); return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d; }

function cleanConfig(b, prev) {
  const prevC = prev ? prev.criteria : [];
  const prevP = prev ? prev.presentations : [];
  const criteria = (Array.isArray(b.criteria) ? b.criteria : []).slice(0, 20).map(c => {
    const name = str(c && c.name, 80);
    const keep = prevC.find(p => (c.id && p.id === c.id) || p.name === name);
    const w = Math.round(Math.min(10, Math.max(0.1, Number(c.weight) || 1)) * 10) / 10;
    return { id: keep ? keep.id : uid(), name, max: int(c.max, 1, 100, 10), weight: w };
  }).filter(c => c.name);
  const used = new Set();
  const presentations = (Array.isArray(b.presentations) ? b.presentations : []).slice(0, 200).map(p => {
    const name = str(p && p.name, 120);
    const team = str(p && p.team, 120);
    const keep = prevP.find(x => !used.has(x.id) && ((p.id && x.id === p.id) || x.name === name));
    const id = keep ? keep.id : uid();
    used.add(id);
    return { id, name, team };
  }).filter(p => p.name);
  return {
    name: str(b.name, 120) || 'Yeni etkinlik',
    criteria,
    presentations,
    presDuration: int(b.presDuration, 10, 7200, 300),
    scoreDuration: int(b.scoreDuration, 10, 3600, 120),
    autoScoring: b.autoScoring !== false,
    earlyScoring: b.earlyScoring !== false,
    hideResults: b.hideResults !== false
  };
}

function newTimer(sec) { return { total: sec * 1000, endsAt: Date.now() + sec * 1000, left: null, running: true, done: false }; }
function timerLeft(t, now) { if (!t) return null; return t.running ? Math.max(0, t.endsAt - now) : Math.max(0, t.left || 0); }

function canScore(ev, presId) {
  return presId === ev.current && (ev.phase === 'puanlama' || (ev.phase === 'sunum' && ev.earlyScoring));
}

function results(ev) {
  const maxTotal = ev.criteria.reduce((s, c) => s + c.max * c.weight, 0) || 1;
  const list = ev.presentations.map(p => {
    const rows = Object.entries(ev.scores[p.id] || {}).filter(([j]) => ev.jurors[j]);
    const totals = rows.map(([, s]) => ev.criteria.reduce((a, c) => a + (Number(s.c[c.id]) || 0) * c.weight, 0));
    const n = totals.length;
    const avg = n ? totals.reduce((a, b) => a + b, 0) / n : null;
    const crit = ev.criteria.map(c => {
      const v = rows.map(([, s]) => s.c[c.id]).filter(x => typeof x === 'number');
      return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
    });
    return {
      id: p.id, name: p.name, team: p.team, n, avg,
      pct: avg == null ? null : (avg / maxTotal) * 100,
      crit,
      byJuror: rows.map(([j, s], i) => ({ jid: j, name: ev.jurors[j].name, total: totals[i], c: s.c, note: s.note || '' }))
    };
  });
  const ranked = list.filter(r => r.n).sort((a, b) => b.avg - a.avg);
  ranked.forEach((r, i) => { r.rank = i + 1; });
  return { maxTotal, list };
}

function base(ev, now) {
  const t = ev.timer;
  return {
    id: ev.id, name: ev.name,
    criteria: ev.criteria,
    presentations: ev.presentations,
    current: ev.current, phase: ev.phase,
    timer: t ? { total: t.total, left: timerLeft(t, now), running: t.running, done: !!t.done } : null,
    earlyScoring: ev.earlyScoring,
    jurorCount: Object.keys(ev.jurors).length,
    submitted: ev.current ? Object.keys(ev.scores[ev.current] || {}).filter(j => ev.jurors[j]).length : 0
  };
}

function view(ev, sub) {
  const now = Date.now();
  const v = base(ev, now);
  v.role = sub.role;
  if (sub.role === 'host') {
    v.config = { presDuration: ev.presDuration, scoreDuration: ev.scoreDuration, autoScoring: ev.autoScoring, earlyScoring: ev.earlyScoring, hideResults: ev.hideResults };
    v.revealed = ev.revealed;
    v.jurors = Object.entries(ev.jurors).map(([jid, j]) => ({ jid, name: j.name, done: !!(ev.current && ev.scores[ev.current] && ev.scores[ev.current][jid]) }));
    v.results = results(ev);
  } else if (sub.role === 'juror') {
    const j = ev.jurors[sub.jid];
    if (!j) return { kicked: true };
    v.me = { jid: sub.jid, name: j.name };
    v.mine = {};
    for (const p of ev.presentations) { const s = ev.scores[p.id] && ev.scores[p.id][sub.jid]; if (s) v.mine[p.id] = s; }
    v.canScore = ev.current ? canScore(ev, ev.current) : false;
  } else {
    v.revealed = ev.revealed;
    if (!ev.hideResults || ev.revealed) {
      const r = results(ev);
      v.results = { maxTotal: r.maxTotal, list: r.list.map(x => ({ id: x.id, name: x.name, team: x.team, n: x.n, avg: x.avg, pct: x.pct, rank: x.rank })) };
    }
  }
  return v;
}

const subs = new Map();
function send(sub, ev) { try { sub.res.write('data: ' + JSON.stringify(view(ev, sub)) + '\n\n'); } catch (e) { /* closed */ } }
function broadcast(ev) { const set = subs.get(ev.id); if (set) for (const s of set) send(s, ev); }

setInterval(() => {
  const now = Date.now();
  for (const ev of Object.values(events)) {
    const t = ev.timer;
    if (!t || !t.running || t.endsAt > now) continue;
    t.running = false; t.left = 0; t.done = true;
    if (ev.phase === 'sunum' && ev.autoScoring) {
      ev.phase = 'puanlama'; ev.timer = newTimer(ev.scoreDuration);
    } else if (ev.phase === 'puanlama') {
      ev.phase = 'kapali'; ev.timer = null;
    }
    save(); broadcast(ev);
  }
}, 250);

// Remove events untouched for 45 days
setInterval(() => {
  const lim = Date.now() - 45 * 864e5;
  for (const [id, ev] of Object.entries(events)) if ((ev.touched || ev.createdAt) < lim && !subs.get(id)?.size) delete events[id];
  save();
}, 3600e3);

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let d = '';
    req.on('data', c => { d += c; if (d.length > 200000) { reject(new Error('too big')); req.destroy(); } });
    req.on('end', () => { try { resolve(d ? JSON.parse(d) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

function adminAction(ev, b) {
  const has = id => ev.presentations.some(p => p.id === id);
  const t = ev.timer;
  switch (b.action) {
    case 'select':
      if (!has(b.presId)) throw new Error('Sunum bulunamadı');
      ev.current = b.presId; ev.phase = 'hazir'; ev.timer = null; break;
    case 'start_pres':
      if (b.presId) { if (!has(b.presId)) throw new Error('Sunum bulunamadı'); ev.current = b.presId; }
      if (!ev.current) throw new Error('Önce bir sunum seçin');
      ev.phase = 'sunum'; ev.timer = newTimer(ev.presDuration); break;
    case 'open_scoring':
      if (b.presId) { if (!has(b.presId)) throw new Error('Sunum bulunamadı'); ev.current = b.presId; }
      if (!ev.current) throw new Error('Önce bir sunum seçin');
      ev.phase = 'puanlama'; ev.timer = newTimer(ev.scoreDuration); break;
    case 'close_scoring':
      ev.phase = 'kapali'; ev.timer = null; break;
    case 'pause':
      if (t && t.running) { t.left = Math.max(0, t.endsAt - Date.now()); t.running = false; } break;
    case 'resume':
      if (t && !t.running && t.left > 0) { t.endsAt = Date.now() + t.left; t.left = null; t.running = true; t.done = false; } break;
    case 'add': {
      if (!t) break;
      const ms = int(b.sec, -3600, 3600, 0) * 1000;
      if (t.running) t.endsAt = Math.max(Date.now(), t.endsAt + ms);
      else { t.left = Math.max(0, (t.left || 0) + ms); if (t.left > 0) t.done = false; }
      t.total = Math.max(t.total + ms, 1000); break;
    }
    case 'restart':
      if (ev.phase === 'sunum') ev.timer = newTimer(ev.presDuration);
      else if (ev.phase === 'puanlama') ev.timer = newTimer(ev.scoreDuration);
      break;
    case 'next': {
      const i = ev.presentations.findIndex(p => p.id === ev.current);
      const nx = ev.presentations[i + 1];
      if (!nx) throw new Error('Son sunumdasınız');
      ev.current = nx.id; ev.phase = 'hazir'; ev.timer = null; break;
    }
    case 'prev': {
      const i = ev.presentations.findIndex(p => p.id === ev.current);
      const pv = ev.presentations[i - 1];
      if (!pv) throw new Error('İlk sunumdasınız');
      ev.current = pv.id; ev.phase = 'hazir'; ev.timer = null; break;
    }
    case 'reveal':
      ev.revealed = !!b.on; break;
    case 'config': {
      const c = cleanConfig(b.config || {}, ev);
      Object.assign(ev, c);
      if (ev.current && !has(ev.current)) { ev.current = null; ev.phase = 'hazir'; ev.timer = null; }
      break;
    }
    case 'remove_juror':
      delete ev.jurors[b.jid];
      for (const k of Object.keys(ev.scores)) delete ev.scores[k][b.jid];
      break;
    case 'clear_scores':
      if (b.presId) delete ev.scores[b.presId]; break;
    default:
      throw new Error('Bilinmeyen işlem');
  }
}

function csv(ev) {
  const r = results(ev);
  const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const n2 = v => v == null ? '' : (Math.round(v * 100) / 100).toString().replace('.', ',');
  const lines = [];
  lines.push(['Sıra', 'Sunum', 'Ekip', 'Jüri sayısı', 'Ortalama toplam', 'Yüzde', ...ev.criteria.map(c => c.name + ' (ort.)')].map(q).join(';'));
  const sorted = [...r.list].sort((a, b) => (a.rank || 999) - (b.rank || 999));
  for (const x of sorted) lines.push([x.rank || '', x.name, x.team, x.n, n2(x.avg), n2(x.pct), ...x.crit.map(n2)].map(q).join(';'));
  lines.push('');
  lines.push(['Sunum', 'Jüri', 'Toplam', ...ev.criteria.map(c => c.name), 'Not'].map(q).join(';'));
  for (const x of r.list) for (const j of x.byJuror) lines.push([x.name, j.name, n2(j.total), ...ev.criteria.map(c => j.c[c.id]), j.note].map(q).join(';'));
  return '﻿' + lines.join('\r\n');
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
function serveFile(res, file) {
  const p = path.join(PUB, file);
  if (!p.startsWith(PUB)) { res.writeHead(404); return res.end(); }
  fs.readFile(p, (err, buf) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Bulunamadı'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(buf);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    if (req.method === 'GET' && p === '/health') return json(res, 200, { ok: true });

    if (req.method === 'POST' && p === '/api/events') {
      const b = await readBody(req);
      const c = cleanConfig(b);
      if (!c.criteria.length) return json(res, 400, { error: 'En az bir kriter ekleyin' });
      if (!c.presentations.length) c.presentations.push({ id: uid(), name: 'Sunum 1', team: '' });
      let id; do { id = code(5); } while (events[id]);
      const ev = Object.assign({ id, adminKey: tok(), createdAt: Date.now(), touched: Date.now(), current: c.presentations[0] ? c.presentations[0].id : null, phase: 'hazir', timer: null, jurors: {}, scores: {}, revealed: false }, c);
      events[id] = ev; save();
      return json(res, 200, { id, adminKey: ev.adminKey });
    }

    let m = p.match(/^\/api\/e\/([A-Z0-9]{5})\/(stream|admin|join|score|csv|info)$/i);
    if (m) {
      const ev = events[m[1].toUpperCase()];
      if (!ev) return json(res, 404, { error: 'Etkinlik bulunamadı' });
      const act = m[2];
      const isAdmin = k => k && crypto.timingSafeEqual(Buffer.from(String(k).padEnd(32).slice(0, 32)), Buffer.from(ev.adminKey));

      if (act === 'info' && req.method === 'GET') return json(res, 200, { id: ev.id, name: ev.name });

      if (act === 'stream' && req.method === 'GET') {
        const role = url.searchParams.get('role');
        let sub;
        if (role === 'host') { if (!isAdmin(url.searchParams.get('k'))) return json(res, 403, { error: 'Yetkisiz' }); sub = { role: 'host' }; }
        else if (role === 'juror') {
          const t = url.searchParams.get('t');
          const jid = Object.keys(ev.jurors).find(j => ev.jurors[j].token === t);
          if (!jid) return json(res, 403, { error: 'Jüri kaydı bulunamadı' });
          sub = { role: 'juror', jid };
        } else sub = { role: 'display' };
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
        res.write('retry: 2000\n\n');
        sub.res = res;
        if (!subs.has(ev.id)) subs.set(ev.id, new Set());
        subs.get(ev.id).add(sub);
        send(sub, ev);
        const ka = setInterval(() => { try { res.write(': k\n\n'); } catch (e) {} }, 15000);
        req.on('close', () => { clearInterval(ka); subs.get(ev.id) && subs.get(ev.id).delete(sub); });
        return;
      }

      if (act === 'csv' && req.method === 'GET') {
        if (!isAdmin(url.searchParams.get('k'))) return json(res, 403, { error: 'Yetkisiz' });
        const fname = 'juri-sonuclari-' + ev.id + '.csv';
        res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="' + fname + '"' });
        return res.end(csv(ev));
      }

      if (req.method !== 'POST') return json(res, 405, { error: 'Desteklenmeyen istek' });
      const b = await readBody(req);
      ev.touched = Date.now();

      if (act === 'admin') {
        if (!isAdmin(b.k)) return json(res, 403, { error: 'Yetkisiz' });
        try { adminAction(ev, b); } catch (e) { return json(res, 400, { error: e.message }); }
        console.log(new Date().toISOString(), ev.id, 'yönetim', b.action, ev.phase);
        save(); broadcast(ev);
        return json(res, 200, { ok: true });
      }

      if (act === 'join') {
        const name = str(b.name, 60);
        if (!name) return json(res, 400, { error: 'Adınızı yazın' });
        if (Object.keys(ev.jurors).length >= 300) return json(res, 400, { error: 'Jüri sınırı doldu' });
        const jid = uid(); const token = tok();
        ev.jurors[jid] = { name, token, joinedAt: Date.now() };
        save(); broadcast(ev);
        return json(res, 200, { jid, token });
      }

      if (act === 'score') {
        const jid = Object.keys(ev.jurors).find(j => ev.jurors[j].token === b.t);
        if (!jid) return json(res, 403, { error: 'Jüri kaydı bulunamadı' });
        if (!canScore(ev, b.presId)) { console.log(new Date().toISOString(), ev.id, 'puan reddedildi', ev.phase); return json(res, 409, { error: 'Bu sunum için puanlama şu an kapalı' }); }
        const c = {};
        for (const cr of ev.criteria) {
          const v = Number(b.c && b.c[cr.id]);
          if (!Number.isFinite(v) || v < 0 || v > cr.max) return json(res, 400, { error: '"' + cr.name + '" için 0 ile ' + cr.max + ' arasında puan verin' });
          c[cr.id] = Math.round(v * 10) / 10;
        }
        if (!ev.scores[b.presId]) ev.scores[b.presId] = {};
        ev.scores[b.presId][jid] = { c, note: str(b.note, 500), at: Date.now() };
        console.log(new Date().toISOString(), ev.id, 'puan', b.presId, ev.jurors[jid].name.slice(0, 1) + '.');
        save(); broadcast(ev);
        return json(res, 200, { ok: true });
      }
    }

    if (req.method === 'GET') {
      if (p === '/' || p === '/index.html') return serveFile(res, 'index.html');
      if (/^\/h\/[A-Z0-9]{5}$/i.test(p)) return serveFile(res, 'host.html');
      if (/^\/j\/[A-Z0-9]{5}$/i.test(p)) return serveFile(res, 'juror.html');
      if (/^\/s\/[A-Z0-9]{5}$/i.test(p)) return serveFile(res, 'display.html');
      if (/^\/[a-z0-9._-]+$/i.test(p)) return serveFile(res, p.slice(1));
    }
    json(res, 404, { error: 'Bulunamadı' });
  } catch (e) {
    json(res, 400, { error: 'İstek okunamadı' });
  }
});

server.listen(PORT, () => console.log('Jürimetre ' + PORT + ' portunda çalışıyor'));

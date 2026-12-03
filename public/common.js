/* Jürimetre ortak yardımcılar (web ve Mac uygulaması birlikte kullanır) */
const APP_NAME = 'Jürimetre';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = (v, d = 1) => v == null ? '–' : Number(v).toLocaleString('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: d });
const PHASE = { hazir: 'Hazır', sunum: 'Sunum sürüyor', puanlama: 'Puanlama açık', kapali: 'Puanlama kapandı' };
const COLORS = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', 'var(--c5)', 'var(--c6)', 'var(--c7)'];
const LOGO_SVG = '<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="16" fill="#4a5ff7"/><rect x="11" y="30" width="9" height="22" rx="3" fill="#ff6fa3"/><rect x="23" y="20" width="9" height="32" rx="3" fill="#ffc93c"/><rect x="35" y="26" width="9" height="26" rx="3" fill="#1fb88f"/><rect x="47" y="14" width="9" height="38" rx="3" fill="#fff"/></svg>';
const logoHTML = (href = '/') => `<a class="logo" href="${href}">${LOGO_SVG}<span>${APP_NAME}</span></a>`;
const eventId = () => location.pathname.split('/')[2]?.toUpperCase();
function phasePill(el, phase) {
  const live = phase === 'sunum' || phase === 'puanlama';
  el.innerHTML = (live ? '<i class="dot"></i> ' : '') + esc(PHASE[phase] || phase);
  el.className = 'pill' + (phase === 'sunum' ? ' blue' : phase === 'puanlama' ? ' live' : phase === 'kapali' ? ' ok' : '');
}

async function api(url, body) {
  const r = await fetch(url, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Bir hata oluştu');
  return j;
}
function store(k, v) {
  try {
    if (v === undefined) return JSON.parse(localStorage.getItem(k) || 'null');
    if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v));
  } catch (e) { return null; }
}
function fmt(ms) {
  const s = Math.ceil(Math.max(0, ms) / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const mm = String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
  return h ? h + ':' + mm : mm;
}
function toast(msg) {
  let t = $('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('on');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 2400);
}
function stream(url, onData, onStatus) {
  const es = new EventSource(url);
  es.onopen = () => onStatus && onStatus(true);
  es.onmessage = e => { onStatus && onStatus(true); onData(JSON.parse(e.data)); };
  es.onerror = () => onStatus && onStatus(false);
  return es;
}
/* Geri sayım: sunucunun gönderdiği kalan süreyi yerel saate bağlar */
function makeClock(render) {
  let t = null, deadline = 0, ended = false;
  const clock = {
    set(nt) { t = nt; if (t) { deadline = performance.now() + t.left; if (t.left > 0) ended = false; } tick(); },
    get() { return t ? { left: t.running ? Math.max(0, deadline - performance.now()) : t.left, total: t.total, running: t.running } : null; },
    onEnd: null
  };
  const tick = () => {
    const v = clock.get(); render(v);
    if (t && t.running && v.left <= 0 && !ended) { ended = true; clock.onEnd && clock.onEnd(); }
  };
  setInterval(tick, 200);
  return clock;
}
function timerClass(left, total) {
  if (left == null) return '';
  if (left <= 10000 || left <= total * 0.1) return 't-end';
  if (left <= 60000 || left <= total * 0.25) return 't-warn';
  return '';
}
let audioCtx = null;
function beep(times = 3) {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    for (let i = 0; i < times; i++) {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain(), st = audioCtx.currentTime + i * 0.35;
      o.frequency.value = 880; o.connect(g); g.connect(audioCtx.destination);
      g.gain.setValueAtTime(0.0001, st); g.gain.exponentialRampToValueAtTime(0.3, st + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, st + 0.25);
      o.start(st); o.stop(st + 0.3);
    }
  } catch (e) {}
}
function unlockAudio() { try { audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)(); audioCtx.resume(); } catch (e) {} }
function drawQR(el, text) {
  if (!el) return;
  if (typeof qrcode !== 'function') { el.textContent = text; return; }
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  el.innerHTML = q.createSvgTag({ cellSize: 8, margin: 2, scalable: true });
  const svg = el.querySelector('svg'); if (svg) { svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Katılım QR kodu'); }
}
const RING_C = 2 * Math.PI * 46;
function ringHTML(id, stroke = 7) {
  return `<div class="ring" id="${id}"><svg viewBox="0 0 100 100" aria-hidden="true"><circle class="trk" cx="50" cy="50" r="46" stroke-width="${stroke}"/><circle class="val" cx="50" cy="50" r="46" stroke-width="${stroke}" stroke-dasharray="${RING_C}" stroke-dashoffset="${RING_C}"/></svg><div class="in"><div class="timer">--:--</div><div class="lbl"></div></div></div>`;
}
function setRing(el, t, label) {
  if (!el) return;
  const tm = el.querySelector('.timer'), v = el.querySelector('.val'), lb = el.querySelector('.lbl');
  if (lb && label !== undefined) lb.textContent = label;
  if (!t) { tm.textContent = '--:--'; v.style.strokeDashoffset = RING_C; el.className = 'ring'; return; }
  tm.textContent = fmt(t.left);
  el.className = 'ring ' + timerClass(t.left, t.total) + (t.running ? '' : ' paused');
  v.style.strokeDashoffset = RING_C * (1 - Math.max(0, Math.min(1, t.left / t.total)));
}
function drawCols(el, items) {
  const max = Math.max(...items.map(i => i.max), 1);
  const key = items.map(i => i.id).join(',');
  if (el.dataset.k !== key) {
    el.dataset.k = key;
    el.innerHTML = `<div class="cols">${items.map((it, i) => `<div class="col" style="--cc:${COLORS[i % COLORS.length]}"><div class="v"></div><div class="b"></div><div class="l"></div></div>`).join('')}</div>`;
  }
  const cols = $$('.col', el);
  requestAnimationFrame(() => items.forEach((it, i) => {
    const c = cols[i];
    c.querySelector('.v').textContent = it.value == null ? '' : nf(it.value);
    c.querySelector('.l').textContent = it.label;
    c.querySelector('.b').style.height = it.value == null ? '6px' : `calc((100% - 90px) * ${Math.max(0.02, it.value / max)})`;
  }));
}

/* Etkinlik formu: kurulum ve düzenleme */
const PRESETS = {
  girisim: { label: 'Girişim yarışması', c: [['Problem ve çözüm', 10, 1], ['Pazar ve müşteri', 10, 1], ['İş modeli', 10, 1], ['Ekip', 10, 1], ['Sunum', 10, 1]] },
  hackathon: { label: 'Hackathon', c: [['Yenilikçilik', 10, 1.5], ['Teknik uygulama', 10, 1.5], ['Etki', 10, 1], ['Demo ve sunum', 10, 1]] },
  inovasyon: { label: 'Kurum içi inovasyon', c: [['Stratejik uyum', 10, 1.5], ['İş değeri', 10, 1.5], ['Uygulanabilirlik', 10, 1], ['Ölçeklenebilirlik', 10, 1], ['Sunum', 5, 1]] },
  basit: { label: 'Tek puan', c: [['Genel puan', 10, 1]] }
};
const DEFAULT_CFG = () => ({ name: '', presDuration: 300, scoreDuration: 120, autoScoring: true, earlyScoring: true, hideResults: true, criteria: PRESETS.girisim.c.map(([name, max, weight]) => ({ name, max, weight })), presentations: [{ name: '', team: '' }] });
function configForm(root, init) {
  init = init || DEFAULT_CFG();
  root.innerHTML = `
  <div class="fsec"><h3><span class="n">1</span>Etkinlik</h3>
    <label for="cf-name">Etkinlik adı</label><input id="cf-name" maxlength="120" placeholder="Örnek: Demo Day 2026 final" autocomplete="off"></div>
  <div class="fsec"><h3><span class="n">2</span>Değerlendirme kriterleri</h3>
    <div class="chips" role="group" aria-label="Hazır kriter setleri">${Object.entries(PRESETS).map(([k, p]) => `<button type="button" data-preset="${k}">${esc(p.label)}</button>`).join('')}</div>
    <div class="crow tiny mute" aria-hidden="true"><span>Kriter</span><span>En yüksek</span><span>Ağırlık</span><span></span></div>
    <div id="cf-crit" style="margin-top:6px"></div>
    <div class="row between" style="margin-top:10px"><button type="button" class="sm" id="cf-add">+ Kriter ekle</button><span class="small mute" id="cf-max"></span></div>
    <p class="hint">Ağırlık, kriterin toplam puandaki çarpanıdır. Hepsi 1 ise kriterler eşit sayılır.</p></div>
  <div class="fsec"><h3><span class="n">3</span>Sunumlar</h3>
    <div id="cf-pres"></div>
    <div class="row" style="margin-top:10px"><button type="button" class="sm" id="cf-padd">+ Sunum ekle</button><button type="button" class="sm ghost" id="cf-bulk">Listeden yapıştır</button></div>
    <div id="cf-bulkbox" hidden style="margin-top:10px"><textarea id="cf-bulktxt" placeholder="Her satıra bir sunum. Ekip adı için: Proje | Ekip"></textarea><div class="row" style="margin-top:8px"><button type="button" class="sm pri" id="cf-bulkok">Listeye ekle</button><button type="button" class="sm ghost" id="cf-bulkno">Vazgeç</button></div></div></div>
  <div class="fsec"><h3><span class="n">4</span>Süreler ve kurallar</h3>
    <div class="durs">
      <div><label for="cf-pres-d">Sunum süresi</label><div class="stepper"><button type="button" data-step="cf-pres-d" data-d="-0.5" aria-label="Azalt">−</button><input id="cf-pres-d" type="number" inputmode="decimal" min="0.5" max="120" step="0.5"><span>dakika</span><button type="button" data-step="cf-pres-d" data-d="0.5" aria-label="Artır">+</button></div></div>
      <div><label for="cf-score-d">Puanlama süresi</label><div class="stepper"><button type="button" data-step="cf-score-d" data-d="-0.5" aria-label="Azalt">−</button><input id="cf-score-d" type="number" inputmode="decimal" min="0.5" max="60" step="0.5"><span>dakika</span><button type="button" data-step="cf-score-d" data-d="0.5" aria-label="Artır">+</button></div></div>
    </div>
    <div style="margin-top:10px">
      <label class="chk"><input type="checkbox" id="cf-early"><span><b>Jüri sunum sırasında da puan verebilsin</b><br><span class="small mute">Kağıt formdaki gibi dinlerken puanlar.</span></span></label>
      <label class="chk"><input type="checkbox" id="cf-auto"><span><b>Sunum bitince puanlama süresi kendiliğinden başlasın</b></span></label>
      <label class="chk"><input type="checkbox" id="cf-hide"><span><b>Sonuçlar sahnede ben açana kadar gizli kalsın</b></span></label>
    </div></div>`;
  const crit = $('#cf-crit', root), pres = $('#cf-pres', root);
  const maxInfo = () => {
    const rows = $$('.crow', crit).map(d => [+$('.c-max', d).value || 0, parseFloat(String($('.c-w', d).value).replace(',', '.')) || 0]);
    $('#cf-max', root).textContent = rows.length ? 'En yüksek toplam: ' + nf(rows.reduce((a, [m, w]) => a + m * w, 0)) : '';
  };
  const addCrit = c => {
    const d = document.createElement('div'); d.className = 'crow'; if (c.id) d.dataset.id = c.id;
    d.innerHTML = `<input aria-label="Kriter adı" maxlength="80" class="c-name" placeholder="Kriter adı"><input aria-label="En yüksek puan" type="number" min="1" max="100" class="c-max" inputmode="numeric"><input aria-label="Ağırlık" type="number" min="0.1" max="10" step="0.1" class="c-w" inputmode="decimal"><button type="button" class="ghost" aria-label="Kriteri sil">✕</button>`;
    $('.c-name', d).value = c.name || ''; $('.c-max', d).value = c.max || 10; $('.c-w', d).value = c.weight || 1;
    $('button', d).onclick = () => { d.remove(); maxInfo(); };
    crit.appendChild(d);
  };
  const renum = () => $$('.prow .no', pres).forEach((n, i) => { n.textContent = i + 1; });
  const addPres = p => {
    const d = document.createElement('div'); d.className = 'prow'; if (p.id) d.dataset.id = p.id;
    d.innerHTML = `<span class="no"></span><input class="p-name" maxlength="120" placeholder="Proje / sunum adı" aria-label="Sunum adı"><input class="p-team team" maxlength="120" placeholder="Ekip (isteğe bağlı)" aria-label="Ekip adı"><button type="button" class="ghost" aria-label="Sunumu sil">✕</button>`;
    $('.p-name', d).value = p.name || ''; $('.p-team', d).value = p.team || '';
    $('button', d).onclick = () => { d.remove(); renum(); };
    $('.p-team', d).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addPres({}); renum(); $$('.p-name', pres).pop().focus(); } });
    pres.appendChild(d); renum();
  };
  $('#cf-name', root).value = init.name || '';
  $('#cf-pres-d', root).value = (init.presDuration || 300) / 60;
  $('#cf-score-d', root).value = (init.scoreDuration || 120) / 60;
  $('#cf-auto', root).checked = init.autoScoring !== false;
  $('#cf-early', root).checked = init.earlyScoring !== false;
  $('#cf-hide', root).checked = init.hideResults !== false;
  (init.criteria || []).forEach(addCrit); maxInfo();
  ((init.presentations && init.presentations.length) ? init.presentations : [{}]).forEach(addPres);
  crit.addEventListener('input', maxInfo);
  $('#cf-add', root).onclick = () => { addCrit({ name: '', max: 10, weight: 1 }); maxInfo(); $$('.c-name', crit).pop().focus(); };
  $('#cf-padd', root).onclick = () => { addPres({}); $$('.p-name', pres).pop().focus(); };
  $$('[data-preset]', root).forEach(b => b.onclick = () => { crit.innerHTML = ''; PRESETS[b.dataset.preset].c.forEach(([name, max, weight]) => addCrit({ name, max, weight })); maxInfo(); toast(PRESETS[b.dataset.preset].label + ' kriterleri yüklendi'); });
  $('#cf-bulk', root).onclick = () => { $('#cf-bulkbox', root).hidden = false; $('#cf-bulktxt', root).focus(); };
  $('#cf-bulkno', root).onclick = () => { $('#cf-bulkbox', root).hidden = true; };
  $('#cf-bulkok', root).onclick = () => {
    const lines = $('#cf-bulktxt', root).value.split('\n').map(l => l.trim()).filter(Boolean);
    $$('.prow', pres).forEach(r => { if (!$('.p-name', r).value.trim() && !$('.p-team', r).value.trim()) r.remove(); });
    lines.forEach(l => { const [n, ...t] = l.split('|'); addPres({ name: n.trim(), team: t.join('|').trim() }); });
    $('#cf-bulktxt', root).value = ''; $('#cf-bulkbox', root).hidden = true; renum();
  };
  $$('[data-step]', root).forEach(b => b.onclick = () => {
    const inp = $('#' + b.dataset.step, root), v = (parseFloat(String(inp.value).replace(',', '.')) || 0) + parseFloat(b.dataset.d);
    inp.value = Math.max(0.5, Math.min(+inp.max, Math.round(v * 2) / 2));
  });
  return {
    get() {
      const num = id => parseFloat(String($('#' + id, root).value).replace(',', '.'));
      return {
        name: $('#cf-name', root).value,
        presDuration: Math.round(num('cf-pres-d') * 60) || 300,
        scoreDuration: Math.round(num('cf-score-d') * 60) || 120,
        autoScoring: $('#cf-auto', root).checked,
        earlyScoring: $('#cf-early', root).checked,
        hideResults: $('#cf-hide', root).checked,
        criteria: $$('.crow', crit).map(d => ({ id: d.dataset.id, name: $('.c-name', d).value, max: +$('.c-max', d).value, weight: parseFloat(String($('.c-w', d).value).replace(',', '.')) })),
        presentations: $$('.prow', pres).map(d => ({ id: d.dataset.id, name: $('.p-name', d).value.trim(), team: $('.p-team', d).value.trim() })).filter(p => p.name)
      };
    },
    focus() { $('#cf-name', root).focus(); }
  };
}

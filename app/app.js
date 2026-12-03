/* Jürimetre Mac uygulaması: sunucuyla Mac'in curl komutu üzerinden konuşur */
{
const SERVER = 'https://jurimetre-production.up.railway.app';
const CURL = '/usr/bin/curl';
const DIR = '~/.jurimetre', FILE = DIR + '/etkinlikler.json', OLD_FILE = '~/.juri-masasi/etkinlikler.json';
const JOIN_HOST = SERVER.replace('https://', '') + '/j';
let D = null, events = [], cur = null, S = null, view = 'host', proc = null, gen = 0, trayOk = true, lastTray = '';
let host = null, stage = null, form = null, editing = false;

/* dosya ve ağ */
async function loadEvents() {
  try { events = JSON.parse(await D.fs.readFile(FILE, 'utf8')); if (Array.isArray(events)) return; } catch (e) {}
  events = [];
  /* eski Jüri Masası listesini, eski sunucu adresiyle birlikte içe al */
  try { const old = JSON.parse(await D.fs.readFile(OLD_FILE, 'utf8')); if (Array.isArray(old)) { events = old.map(e => Object.assign({}, e, { server: 'https://juri-masasi-production.up.railway.app' })); await saveEvents(); } } catch (e) {}
}
async function saveEvents() { try { await D.fs.mkdir(DIR, { recursive: true }); await D.fs.writeFile(FILE, JSON.stringify(events, null, 2), 'utf8'); } catch (e) { toast('Etkinlik listesi kaydedilemedi: ' + e.message); } }
const okId = id => /^[A-Z0-9]{5}$/.test(id), okKey = k => /^[a-f0-9]{32}$/.test(k);
const base = e => e.server || SERVER;
async function http(method, path, body, srv) {
  if (!/^[\w\/?=&.-]+$/.test(path)) throw new Error('Geçersiz istek');
  const cmd = `${CURL} -sS -m 20 -X ${method} -H 'Content-Type: application/json'${body ? ' --data-binary @-' : ''} -w '\\n__ST__%{http_code}' '${srv || SERVER}${path}'`;
  const r = await D.childProcess.exec(cmd, body ? { input: JSON.stringify(body), timeout: 25000 } : { timeout: 25000 });
  const i = r.stdout.lastIndexOf('\n__ST__'), code = i < 0 ? 0 : +r.stdout.slice(i + 7), txt = i < 0 ? r.stdout : r.stdout.slice(0, i);
  if (!code) throw new Error('Sunucuya ulaşılamadı, internet bağlantını kontrol et.');
  if (code >= 400) { let j = {}; try { j = JSON.parse(txt); } catch (e) {} throw new Error(j.error || 'Sunucu hatası ' + code); }
  try { return JSON.parse(txt); } catch (e) { return txt; }
}
const act = (action, extra) => http('POST', `/api/e/${cur.id}/admin`, Object.assign({ k: cur.k, action }, extra), base(cur));
function setConn(ok, msg) { const c = $('#conn'); c.hidden = false; c.textContent = msg || (ok ? 'Canlı' : 'Yeniden bağlanıyor'); c.className = 'conn' + (ok ? '' : ' off'); }
function disconnect() { gen++; if (proc) { proc.kill().catch(() => {}); proc = null; } }
function connect() {
  disconnect(); const my = gen; let buf = '', got = false;
  setConn(false, 'Bağlanıyor');
  const p = D.childProcess.spawn(CURL, ['-sSNf', '--no-buffer', '-H', 'Accept: text/event-stream', `${base(cur)}/api/e/${cur.id}/stream?role=host&k=${cur.k}`]);
  proc = p;
  p.stdout.on('data', ch => {
    if (my !== gen) return; got = true; buf += ch; let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const line = buf.slice(0, i).split('\n').find(l => l.startsWith('data: ')); buf = buf.slice(i + 2);
      if (line) { try { S = JSON.parse(line.slice(6)); setConn(true); render(); } catch (e) {} }
    }
  });
  p.on('exit', code => {
    if (my !== gen) return;
    if ((code === 22 || code === 56) && !got) { setConn(false, 'Etkinlik bulunamadı'); return; }
    setConn(false); setTimeout(() => { if (my === gen) connect(); }, 2000);
  });
  p.on('error', e => { if (my === gen) setConn(false, e.message); });
}

/* menü çubuğu ve bildirim */
let lastEndKey = '';
setInterval(() => {
  if (!D || !S || !cur) return;
  const t = S.timer, left = t ? (t.running ? Math.max(0, t.left - (Date.now() - S._at)) : t.left) : null;
  if (t && t.running && left <= 0) {
    const k = S.current + S.phase + t.total;
    if (k !== lastEndKey) { lastEndKey = k; const p = S.presentations.find(x => x.id === S.current); D.notification.show({ body: (S.phase === 'sunum' ? 'Sunum süresi doldu' : 'Puanlama süresi doldu') + (p ? ': ' + p.name : '') }).catch(() => {}); }
  }
  if (!trayOk) return;
  const title = t ? (t.running ? '' : '❚❚ ') + fmt(left) : (S.phase === 'kapali' ? '✓' : '');
  if (title === lastTray) return;
  lastTray = title;
  if (!title) D.tray.remove().catch(() => {});
  else D.tray.set({ title, toolTip: S.name, click: () => D.window.show() }).catch(() => { trayOk = false; });
}, 500);

/* görünüm */
function setTabs() { $$('#tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.v === view)); }
$('#tabs').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) show(b.dataset.v); });
function show(v) {
  view = v; setTabs();
  if (host) { host.destroy(); host = null; } stage = null;
  const m = $('#main');
  if (!cur) { m.innerHTML = `<div class="card welcome"><h1>Hoş geldin</h1><p class="mute">Yeni bir etkinlik oluştur ya da üstteki menüden birini seç. Jüri, sahne ekranındaki QR kodu okutarak telefonundan katılır.</p><button class="pri" id="w-new" style="min-height:56px;font-size:17px">Yeni etkinlik oluştur</button></div>`; $('#w-new').onclick = () => openForm(); return; }
  const ctx = { id: cur.id, joinUrl: base(cur) + '/j/' + cur.id, joinHost: base(cur).replace('https://', '') + '/j', act, beep: () => beep(3), onStage: () => show('stage'), onSettings: openSettings };
  if (v === 'stage') {
    m.innerHTML = '<div class="stagewrap" id="sw"><div id="stage-root"></div><button class="fsb sm" id="fsb">Tam ekran (F)</button></div>';
    stage = mountStage($('#stage-root'), ctx);
    $('#fsb').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : $('#sw').requestFullscreen()).catch(() => toast('Tam ekran açılamadı'));
  } else { m.innerHTML = '<div class="wrap" id="host-root"></div>'; host = mountHost($('#host-root'), ctx); }
  if (S) render();
}
document.addEventListener('keydown', e => {
  if (e.target.closest('input,textarea,select') || $('.modal.on')) return;
  if (view === 'stage' && (e.key === 'f' || e.key === 'F')) $('#fsb')?.click();
  if (view === 'stage' && e.key === 'Escape' && !document.fullscreenElement) show('host');
});
function render() {
  if (!S || !cur) return;
  S._at = Date.now();
  $('#evname').textContent = S.name;
  if (cur.name !== S.name) { cur.name = S.name; saveEvents(); }
  if (host) host.update(S); if (stage) stage.update(S);
}

/* etkinlik menüsü */
function renderMenu() {
  $('#menu').innerHTML = (events.length ? events.slice().reverse().map(e => `<button class="it${cur && cur.id === e.id ? ' on' : ''}" role="menuitem" data-id="${esc(e.id)}"><span><b>${esc(e.name)}</b><br><span class="tiny mute">${new Date(e.at).toLocaleDateString('tr-TR')}</span></span><span class="codechip" style="font-size:12px">${esc(e.id)}</span></button>`).join('') : '<p class="small mute" style="padding:8px 12px">Henüz etkinlik yok.</p>')
    + '<hr><button class="it" role="menuitem" data-new>+ Yeni etkinlik</button><button class="it" role="menuitem" data-link>Bağlantı ile ekle</button>';
}
const closeMenu = () => { $('#menu').hidden = true; $('#evbtn').setAttribute('aria-expanded', 'false'); };
$('#evbtn').onclick = e => { e.stopPropagation(); const m = $('#menu'); if (!m.hidden) return closeMenu(); renderMenu(); m.hidden = false; $('#evbtn').setAttribute('aria-expanded', 'true'); };
document.addEventListener('click', e => { if (!e.target.closest('#menu')) closeMenu(); });
$('#menu').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; closeMenu();
  if (b.dataset.id) select(b.dataset.id); else if ('new' in b.dataset) openForm(); else if ('link' in b.dataset) { $('#l-err').textContent = ''; $('#lmodal').classList.add('on'); $('#l-in').focus(); }
});
function select(id) {
  cur = events.find(e => e.id === id); S = null; lastTray = '-';
  $('#evname').textContent = cur.name; $('#tabs').hidden = false; $('#btn-settings').hidden = false; $('#btn-csv').hidden = false;
  show('host'); connect();
}
$('#l-cancel').onclick = () => $('#lmodal').classList.remove('on');
$('#l-form').addEventListener('submit', async e => {
  e.preventDefault();
  const m = $('#l-in').value.trim().match(/^(https:\/\/[a-z0-9.-]+)\/h\/([A-Za-z0-9]{5})\?k=([a-f0-9]{32})/);
  if (!m) { $('#l-err').textContent = 'Bağlantı tanınmadı.'; return; }
  const srv = m[1], id = m[2].toUpperCase(), k = m[3];
  try {
    const info = await http('GET', `/api/e/${id}/info`, null, srv);
    if (!events.find(x => x.id === id)) events.push({ id, k, name: info.name, at: Date.now(), server: srv === SERVER ? undefined : srv });
    await saveEvents(); $('#l-in').value = ''; $('#lmodal').classList.remove('on'); select(id);
  } catch (er) { $('#l-err').textContent = er.message; }
});

/* etkinlik formu */
function openForm(init) {
  editing = !!init; form = configForm($('#m-cfg'), init);
  $('#m-title').textContent = editing ? 'Etkinlik ayarları' : 'Yeni etkinlik'; $('#m-ok').textContent = editing ? 'Kaydet' : 'Oluştur'; $('#m-err').textContent = '';
  $('#modal').classList.add('on'); form.focus();
}
const openSettings = () => S && openForm(Object.assign({ name: S.name, criteria: S.criteria, presentations: S.presentations }, S.config));
const closeForm = () => $('#modal').classList.remove('on');
$('#m-cancel').onclick = closeForm; $('#m-x').onclick = closeForm;
$('#modal').addEventListener('keydown', e => { if (e.key === 'Escape') closeForm(); });
$('#lmodal').addEventListener('keydown', e => { if (e.key === 'Escape') $('#lmodal').classList.remove('on'); });
$('#m-form').addEventListener('submit', async e => {
  e.preventDefault(); const cfg = form.get();
  if (!cfg.criteria.some(c => c.name.trim())) { $('#m-err').textContent = 'En az bir kriter ekleyin.'; return; }
  $('#m-ok').disabled = true; $('#m-err').textContent = '';
  try {
    if (editing) { await act('config', { config: cfg }); toast('Ayarlar kaydedildi'); }
    else {
      const r = await http('POST', '/api/events', cfg);
      if (!okId(r.id) || !okKey(r.adminKey)) throw new Error('Beklenmeyen yanıt');
      events.push({ id: r.id, k: r.adminKey, name: cfg.name || 'Yeni etkinlik', at: Date.now() }); await saveEvents(); select(r.id);
    }
    closeForm();
  } catch (er) { $('#m-err').textContent = er.message; }
  $('#m-ok').disabled = false;
});
$('#btn-new').onclick = () => openForm();
$('#btn-settings').onclick = openSettings;
$('#btn-csv').onclick = async () => {
  try {
    const txt = await http('GET', `/api/e/${cur.id}/csv?k=${cur.k}`, null, base(cur));
    const path = `~/Downloads/jurimetre-${cur.id}.csv`;
    await D.fs.writeFile(path, typeof txt === 'string' ? txt : JSON.stringify(txt), 'utf8');
    toast('İndirilenler klasörüne kaydedildi'); D.shell.showItemInFolder(path).catch(() => {});
  } catch (e) { toast(e.message); }
};

/* ikon ve açılış */
function icon() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#4a5ff7'; g.beginPath(); g.roundRect(0, 0, 256, 256, 60); g.fill();
  [['#ff6fa3', 44, 120, 88], ['#ffc93c', 92, 80, 128], ['#1fb88f', 140, 104, 104], ['#ffffff', 188, 56, 152]].forEach(([col, x, y, h]) => { g.fillStyle = col; g.beginPath(); g.roundRect(x, y, 36, h, 12); g.fill(); });
  return c.toDataURL('image/png');
}
async function start() {
  $('#gate').hidden = true; $('#app').hidden = false;
  document.addEventListener('pointerdown', unlockAudio, { once: true });
  await loadEvents();
  if (events.length) select(events[events.length - 1].id); else show('host');
}
function gate(msg, btns) {
  $('#gate').hidden = false; $('#app').hidden = true; $('#gate-msg').textContent = msg; const a = $('#gate-act'); a.innerHTML = '';
  for (const [label, fn, cls] of btns) { const b = document.createElement('button'); b.textContent = label; b.className = cls || ''; b.style.minHeight = '54px'; b.onclick = fn; a.append(b); }
}
(async () => {
  const d = typeof claude !== 'undefined' ? await claude.use('desktop').catch(() => null) : null;
  if (!d?.childProcess) {
    const offer = async st => {
      if (st === 'installed' && d.install.open) gate('Jürimetre bu Mac\'te kurulu.', [['Uygulamayı aç', () => d.install.open().then(offer), 'pri']]);
      else if (st === 'available') gate('Jürimetre bir Mac uygulaması olarak çalışır. Kurduğunda etkinliklerini yönetir, geri sayımı menü çubuğunda gösterir ve sahne moduna geçer.', [['Mac\'e kur', () => d.install.request().then(r => offer(r === 'installed' ? 'installed' : 'available')), 'pri']]);
      else gate('Bu sayfa yalnızca masaüstü uygulaması olarak çalışır. Claude masaüstü uygulamasında bu artifact\'i açıp menüden "Install as app" ile kurabilirsin. Web sürümü için ' + SERVER.replace('https://', '') + ' adresini kullanabilirsin.', []);
    };
    offer(d ? await d.install.state().catch(() => 'unavailable') : 'unavailable');
    return;
  }
  D = d;
  D.app.dock.setIcon(icon()).catch(() => {});
  D.window.setOptions({ titleBarStyle: 'hiddenInset', dragHeight: 56, width: 1400, height: 900, minWidth: 820, minHeight: 600 }).catch(() => {});
  const st = await D.permissions.state('full-access').catch(() => 'unavailable');
  if (st === 'granted') return start();
  const ask = async () => {
    const r = await D.permissions.request(['full-access', 'notifications', 'menu-bar']).catch(() => ({ 'full-access': 'error' }));
    if (r['full-access'] === 'granted') start();
    else if (r['full-access'] === 'denied') gate('Sunucuya bağlanmak için tam erişim gerekiyor. İzni açmak için izin ayarlarını aç.', [['İzin ayarları', () => D.permissions.manage().then(() => D.permissions.state('full-access')).then(s => s === 'granted' ? start() : null), 'pri']]);
    else gate('Tam erişim bu pencerede kullanılamıyor. Uygulamayı kapatıp yeniden açmayı dene.', [['Tekrar dene', ask, 'pri']]);
  };
  gate('Jürimetre sunucuyla konuşmak ve etkinlik listeni Mac\'inde saklamak için tam erişim, süre bitince haber vermek için bildirim, geri sayımı göstermek için menü çubuğu izni ister.', [['İzin ver ve başla', ask, 'pri']]);
})();
}

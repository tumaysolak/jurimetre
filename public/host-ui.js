/* Jürimetre yönetim ve sahne ekranları (web ve Mac uygulaması aynı modülü kullanır)
   ctx: { id, joinUrl, joinHost, act(action, extra) -> Promise, onStage(), onCsv(), onSettings(), beep } */

function hostState(S) {
  const idx = S.presentations.findIndex(p => p.id === S.current);
  return { idx, cur: S.presentations[idx], hasNext: idx >= 0 && idx < S.presentations.length - 1, hasPrev: idx > 0 };
}

/* Bağlama göre tek ana işlem */
function primaryAction(S) {
  const { cur, hasNext } = hostState(S);
  if (!cur) return { label: 'Soldan bir sunum seçin', disabled: true };
  if (S.phase === 'hazir') return { label: '▶  Sunumu başlat', a: 'start_pres', cls: 'pri' };
  if (S.phase === 'sunum') return { label: 'Puanlamaya geç', a: 'open_scoring', cls: 'hotb' };
  if (S.phase === 'puanlama') return { label: 'Puanlamayı bitir', a: 'close_scoring', cls: 'dark' };
  if (hasNext) return { label: 'Sonraki sunuma geç  →', a: 'next', cls: 'pri' };
  if (!S.revealed) return { label: 'Sonuçları sahnede göster', a: 'reveal', x: { on: true }, cls: 'okb' };
  return { label: 'Sonuçlar sahnede', a: 'reveal', x: { on: false }, cls: 'okb' };
}

function mountHost(root, ctx) {
  root.innerHTML = `
  <div class="hgrid">
    <aside class="card rail" aria-label="Sunumlar">
      <h2>Sunumlar <span class="pill" id="h-count"></span></h2>
      <ol class="slist" id="h-list"></ol>
      <button class="sm ghost" id="h-edit" style="width:100%;margin-top:8px">Sunum ve kriterleri düzenle</button>
    </aside>
    <div class="center stack">
      <section class="card now" aria-live="polite">
        <div class="row between"><span class="pill" id="h-phase"></span><span class="small mute" id="h-pos"></span></div>
        <div class="nowgrid">
          <div>
            <div class="ttl" id="h-title"></div><div class="mute" id="h-team"></div>
            <div class="steps" id="h-steps"><span>Hazır</span><span>Sunum</span><span>Puanlama</span><span>Tamam</span></div>
            <div class="small mute" id="h-sub"></div>
          </div>
          ${ringHTML('h-ring')}
        </div>
        <button class="prim" id="h-prim"></button>
        <div class="sec" id="h-sec"></div>
        <div class="kbdline"><span><kbd>Enter</kbd> ana işlem</span><span><kbd>Boşluk</kbd> duraklat</span><span><kbd>←</kbd><kbd>→</kbd> sunum değiştir</span><span><kbd>1</kbd>–<kbd>5</kbd> dakika ekle</span><span><kbd>R</kbd> sonuçları sahnede aç/kapat</span></div>
        <p class="err" id="h-err" role="alert"></p>
      </section>
      <section class="card">
        <div class="row between"><h2 style="margin:0">Canlı sıralama</h2><label class="chk" style="padding:0"><input type="checkbox" id="h-reveal"> Sahnede göster</label></div>
        <div id="h-chart" style="height:240px;margin:16px 0"></div>
        <div class="scroll"><table id="h-table"></table></div>
        <div id="h-detail" style="margin-top:8px"></div>
      </section>
    </div>
    <div class="side stack">
      <section class="card" style="text-align:center">
        <div class="small mute" style="font-weight:600">Jüri telefonla bu kodu okutsun</div>
        <div class="qrbox" id="h-qr" style="margin-top:12px"></div>
        <div class="bigcode">${esc(ctx.id)}</div>
        <div class="small mute" style="overflow-wrap:anywhere">${esc(ctx.joinHost)}</div>
        <div class="row" style="justify-content:center;margin-top:10px"><button class="sm" id="h-copy">Bağlantıyı kopyala</button><button class="sm pri" id="h-stage">Sahneyi aç</button></div>
      </section>
      <section class="card">
        <div class="row between"><h2 style="margin:0">Jüri</h2><span class="small mute" id="h-jc"></span></div>
        <div class="prog"><i id="h-prog" style="width:0"></i></div>
        <div class="jlist" id="h-jurors"></div>
      </section>
    </div>
  </div>
  <div class="mbar" id="h-mbar"><button class="icon" data-a="prev" aria-label="Önceki sunum">←</button><button id="h-mprim"></button><button class="icon" id="h-mpause" aria-label="Duraklat ya da devam et">❚❚</button><button class="icon" data-a="next" aria-label="Sonraki sunum">→</button></div>`;
  document.body.classList.add('hasbar');
  drawQR($('#h-qr', root), ctx.joinUrl);
  let S = null;
  const err = m => { $('#h-err', root).textContent = m || ''; };
  const run = (a, x) => { err(''); return Promise.resolve(ctx.act(a, x)).catch(e => err(e.message)); };
  const clock = makeClock(t => {
    const lbl = S ? (S.phase === 'sunum' ? 'sunum süresi' : S.phase === 'puanlama' ? 'puanlama süresi' : '') + (t && !t.running && t.left > 0 ? ' · duraklatıldı' : '') : '';
    setRing($('#h-ring', root), t, lbl);
  });
  clock.onEnd = () => ctx.beep && ctx.beep();
  /* Puan vermemiş jüri varken puanlamayı kapatmak ya da sunum değiştirmek için ikinci onay ister */
  let armed = null, armT = null;
  const risky = a => S && S.jurorCount > S.submitted && (a === 'close_scoring' || ((a === 'next' || a === 'prev' || a === 'select') && (S.phase === 'sunum' || S.phase === 'puanlama')));
  const guarded = (a, x, el) => {
    if (risky(a) && armed !== a) {
      armed = a; clearTimeout(armT);
      const left = S.jurorCount - S.submitted;
      err(`${left} jüri henüz puan vermedi. Yine de devam etmek için aynı düğmeye tekrar bas.`);
      if (el) { el.dataset.old = el.textContent; el.textContent = 'Emin misin? Tekrar bas'; }
      armT = setTimeout(() => { armed = null; err(''); if (el && el.dataset.old) el.textContent = el.dataset.old; }, 5000);
      return;
    }
    armed = null; clearTimeout(armT); run(a, x);
  };
  const doPrim = e => { if (!S) return; const p = primaryAction(S); if (!p.disabled) guarded(p.a, p.x, e && e.currentTarget); };
  const doPause = () => { if (S && S.timer) run(S.timer.running ? 'pause' : 'resume'); };
  $('#h-prim', root).onclick = doPrim; $('#h-mprim', root).onclick = doPrim; $('#h-mpause', root).onclick = doPause;
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (b) { guarded(b.dataset.a, b.dataset.x ? JSON.parse(b.dataset.x) : undefined, b); return; }
    const s = e.target.closest('[data-sel]'); if (s) { guarded('select', { presId: s.dataset.sel }, null); return; }
    const j = e.target.closest('[data-j]');
    if (j) { if (j.dataset.sure) run('remove_juror', { jid: j.dataset.j }); else { j.dataset.sure = 1; j.textContent = 'Çıkar?'; setTimeout(() => { j.textContent = '✕'; delete j.dataset.sure; }, 3000); } }
  });
  $('#h-reveal', root).onchange = e => run('reveal', { on: e.target.checked });
  $('#h-copy', root).onclick = () => navigator.clipboard.writeText(ctx.joinUrl).then(() => toast('Jüri bağlantısı kopyalandı'), () => toast(ctx.joinUrl));
  $('#h-stage', root).onclick = () => ctx.onStage && ctx.onStage();
  $('#h-edit', root).onclick = () => ctx.onSettings && ctx.onSettings();
  const onKey = e => {
    if (!S || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.closest('input,textarea,select,[contenteditable]') || $('.modal.on')) return;
    if (!root.isConnected || root.offsetParent === null) return;
    const k = e.key;
    if (k === 'Enter') { e.preventDefault(); doPrim(); }
    else if (k === ' ') { e.preventDefault(); doPause(); }
    else if (k === 'ArrowRight') { e.preventDefault(); guarded('next'); }
    else if (k === 'ArrowLeft') { e.preventDefault(); guarded('prev'); }
    else if (/^[1-5]$/.test(k) && S.timer) run('add', { sec: +k * 60 });
    else if (k === 'r' || k === 'R') run('reveal', { on: !S.revealed });
  };
  document.addEventListener('keydown', onKey);

  function update(nS) {
    S = nS;
    const { idx, cur, hasNext, hasPrev } = hostState(S);
    const R = S.results, by = Object.fromEntries(R.list.map(r => [r.id, r]));
    $('#h-count', root).textContent = S.presentations.length;
    $('#h-list', root).innerHTML = S.presentations.map((p, i) => {
      const r = by[p.id], isCur = p.id === S.current;
      const st = isCur ? `<span class="pill ${S.phase === 'sunum' ? 'blue' : S.phase === 'puanlama' ? 'live' : S.phase === 'kapali' ? 'ok' : ''}">${esc(PHASE[S.phase])}</span>` : r && r.n ? `<span class="pill ok">✓ ${r.n} jüri</span>` : '<span class="pill">Bekliyor</span>';
      return `<li class="${isCur ? 'cur' : ''}"><button data-sel="${esc(p.id)}"${isCur ? ' aria-current="true"' : ''}><span class="no">${i + 1}</span><span><b>${esc(p.name)}</b>${p.team ? `<span class="small mute">${esc(p.team)}</span>` : ''}<span class="meta">${st}${r && r.n ? `<span class="pill">ort. ${nf(r.avg)}</span>` : ''}</span></span></button></li>`;
    }).join('') || '<li class="small mute" style="padding:8px">Henüz sunum yok. Düzenle ile ekleyin.</li>';
    phasePill($('#h-phase', root), S.phase);
    $('.now', root).style.borderTopColor = S.phase === 'puanlama' ? 'var(--hot)' : S.phase === 'kapali' ? 'var(--ok)' : 'var(--acc)';
    $('#h-pos', root).textContent = cur ? `Sunum ${idx + 1} / ${S.presentations.length}` : '';
    $('#h-title', root).textContent = cur ? cur.name : 'Sunum seçilmedi';
    $('#h-team', root).textContent = cur && cur.team ? cur.team : '';
    const order = ['hazir', 'sunum', 'puanlama', 'kapali'], pi = order.indexOf(S.phase);
    $$('#h-steps span', root).forEach((s, i) => { s.className = !cur ? '' : i < pi ? 'done' : i === pi ? 'on' : ''; });
    $('#h-sub', root).textContent = cur ? (S.phase === 'puanlama' || S.phase === 'kapali' || (S.phase === 'sunum' && S.earlyScoring) ? `${S.submitted} / ${S.jurorCount} jüri puan verdi` : `${S.jurorCount} jüri bağlı`) : '';
    const p = primaryAction(S);
    for (const b of [$('#h-prim', root), $('#h-mprim', root)]) { b.textContent = p.label.trim(); b.className = (b.id === 'h-prim' ? 'prim ' : '') + (p.cls || ''); b.disabled = !!p.disabled; }
    const t = S.timer, B = (l, a, x, cls = '') => `<button class="sm ${cls}" data-a="${a}"${x ? ` data-x='${JSON.stringify(x)}'` : ''}>${l}</button>`;
    let h = '';
    if (t) h += (t.running ? B('❚❚ Duraklat', 'pause') : B('▶ Devam', 'resume')) + B('+1 dk', 'add', { sec: 60 }) + B('−30 sn', 'add', { sec: -30 }) + B('↺ Baştan', 'restart');
    if (cur && S.phase === 'hazir') h += B('Doğrudan puanlama', 'open_scoring');
    if (cur && S.phase === 'kapali') h += B('Puanlamayı yeniden aç', 'open_scoring');
    h += '<span class="sp"></span>' + B('← Önceki', 'prev', null, 'ghost') + B('Sonraki →', 'next', null, 'ghost');
    $('#h-sec', root).innerHTML = h;
    $$('#h-sec [data-a=prev]', root).forEach(b => b.disabled = !hasPrev); $$('#h-sec [data-a=next]', root).forEach(b => b.disabled = !hasNext);
    $$('#h-mbar [data-a=prev]', root).forEach(b => b.disabled = !hasPrev); $$('#h-mbar [data-a=next]', root).forEach(b => b.disabled = !hasNext);
    const mp = $('#h-mpause', root); mp.disabled = !t; mp.textContent = t && !t.running ? '▶' : '❚❚';
    clock.set(S.timer);
    $('#h-reveal', root).checked = !!S.revealed;
    const done = S.jurors.filter(j => j.done).length;
    $('#h-jc', root).textContent = cur ? `${done} / ${S.jurors.length} puan verdi` : `${S.jurors.length} kişi`;
    $('#h-prog', root).style.width = S.jurors.length ? (done / S.jurors.length * 100) + '%' : '0';
    $('#h-jurors', root).innerHTML = S.jurors.length ? S.jurors.map(j => `<span class="pill${j.done ? ' ok' : ''}">${j.done ? '✓ ' : ''}${esc(j.name)}<button data-j="${esc(j.jid)}" aria-label="${esc(j.name)} jüriden çıkar">✕</button></span>`).join('') : '<span class="small mute">Henüz katılan yok. QR kodu gösterin.</span>';
    const crit = S.criteria, ranked = R.list.filter(r => r.n).sort((a, b) => a.rank - b.rank), rest = R.list.filter(r => !r.n);
    const ch = $('#h-chart', root);
    if (ranked.length) drawCols(ch, ranked.slice(0, 8).map(r => ({ id: r.id, label: r.name, value: r.avg, max: R.maxTotal })));
    else { ch.innerHTML = '<div style="height:100%;display:grid;place-items:center;text-align:center" class="mute">Puanlar geldikçe sütunlar burada büyüyecek.</div>'; delete ch.dataset.k; }
    $('#h-table', root).innerHTML = `<thead><tr><th class="n">#</th><th>Sunum</th><th class="n">Jüri</th><th class="n">Ortalama</th>${crit.map(c => `<th class="n" title="${esc(c.name)}">${esc(c.name.length > 13 ? c.name.slice(0, 12) + '…' : c.name)}</th>`).join('')}</tr></thead><tbody>` +
      [...ranked, ...rest].map(r => `<tr><td class="n">${r.rank || ''}</td><td><b>${esc(r.name)}</b></td><td class="n">${r.n}</td><td class="n"><b>${nf(r.avg)}</b><span class="mute small"> / ${nf(R.maxTotal)}</span></td>${r.crit.map(v => `<td class="n">${nf(v)}</td>`).join('')}</tr>`).join('') + '</tbody>';
    const open = new Set($$('#h-detail details[open]', root).map(d => d.dataset.id));
    $('#h-detail', root).innerHTML = ranked.map(r => `<details class="jd" data-id="${esc(r.id)}"${open.has(r.id) ? ' open' : ''}><summary>${esc(r.name)} · jüri bazında puanlar</summary><div class="scroll"><table><thead><tr><th>Jüri</th><th class="n">Toplam</th>${crit.map(c => `<th class="n">${esc(c.name)}</th>`).join('')}</tr></thead><tbody>${r.byJuror.map(j => `<tr><td>${esc(j.name)}${j.note ? `<div class="small mute">${esc(j.note)}</div>` : ''}</td><td class="n"><b>${nf(j.total)}</b></td>${crit.map(c => `<td class="n">${nf(j.c[c.id])}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`).join('');
  }
  return { update, destroy() { document.removeEventListener('keydown', onKey); document.body.classList.remove('hasbar'); } };
}

/* Sahne / projeksiyon ekranı */
function mountStage(root, ctx) {
  let S = null, mode = '';
  const clock = makeClock(t => setRing($('#s-ring', root), t, S ? (S.phase === 'sunum' ? 'sunum süresi' : S.phase === 'puanlama' ? 'puanlama süresi' : '') : ''));
  clock.onEnd = () => ctx.beep && ctx.beep();
  function update(nS) {
    S = nS;
    const cur = S.presentations.find(p => p.id === S.current);
    const scored = S.results && S.results.list.some(r => r.n);
    const showRes = !!(scored && (S.revealed || (S.phase === 'kapali' && !(S.config && S.config.hideResults))));
    const m = (showRes ? 'r' : 'l') + S.revealed;
    if (mode !== m) {
      mode = m;
      root.innerHTML = `<div class="stage"><div class="joinbar"><div>Telefonundan <b>${esc(ctx.joinHost)}</b> adresine git, kodu gir <b class="codechip">${esc(ctx.id)}</b></div></div>
        ${showRes ? `<div class="sres"><div class="evn" id="s-ev"></div><h1>${S.revealed ? 'Genel sıralama' : 'Şu ana kadarki sıralama'}</h1><div class="chart" id="s-chart"></div></div>`
        : `<div class="stagelive"><div><div class="evn" id="s-ev"></div><div class="pn" id="s-pn"></div><div class="tm" id="s-tm"></div>
            <div class="meta"><span class="pill" id="s-ph"></span></div><div class="dots" id="s-dots"></div>
            <div class="sq"><div class="qrbox" id="s-qr"></div><div class="mute" style="font-weight:600">Jüri bu kodu<br>okutarak katılır</div></div></div>
            <div class="tmw">${ringHTML('s-ring', 6)}</div></div>`}
        <div class="foot"><span class="logo" style="font-size:16px">${LOGO_SVG}<span>${APP_NAME}</span></span><span class="count" id="s-count"></span></div></div>`;
      if (!showRes) drawQR($('#s-qr', root), ctx.joinUrl);
    }
    $('#s-ev', root).textContent = S.name;
    const scoring = S.phase === 'puanlama' || (S.phase === 'sunum' && S.earlyScoring);
    $('#s-count', root).innerHTML = (scoring || S.phase === 'kapali' ? `<span>${S.submitted} / ${S.jurorCount}</span><span class="small mute" style="font-family:Inter">puan verdi</span>` : `<span>${S.jurorCount}</span><span class="small mute" style="font-family:Inter">jüri bağlı</span>`);
    if (showRes) {
      const L = S.results.list.filter(r => r.n).sort((a, b) => a.rank - b.rank).slice(0, 8);
      drawCols($('#s-chart', root), L.map(r => ({ id: r.id, label: r.rank + '. ' + r.name, value: r.avg, max: S.results.maxTotal })));
      clock.set(null);
    } else {
      $('#s-pn', root).textContent = cur ? cur.name : 'Birazdan başlıyoruz';
      $('#s-tm', root).textContent = cur && cur.team ? cur.team : '';
      phasePill($('#s-ph', root), S.phase);
      $('#s-dots', root).innerHTML = Array.from({ length: Math.min(S.jurorCount, 60) }, (_, i) => {
        const on = i < S.submitted, c = COLORS[i % COLORS.length];
        return `<i class="${scoring && on ? 'on' : ''}" style="background:${scoring ? (on ? c : 'var(--soft)') : c}"></i>`;
      }).join('');
      clock.set(S.timer);
    }
  }
  return { update };
}

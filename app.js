(() => {
  const $ = (s) => document.querySelector(s);
  const grid = $('#grid'), cats = $('#cats'), q = $('#q'), stackSel = $('#stack'), sortSel = $('#sort');
  const viewer = $('#viewer'), vVideo = $('#viewer-video');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const touch = matchMedia('(hover: none)').matches;

  let lib = { items: [], categories: [] };
  let view = [];          // items currently shown
  let current = -1;       // index into view for the viewer
  let autoplay = localStorage.getItem('kinetica-autoplay') === '1';

  const short = (cat) => cat.replace(/ (Animations?|Effects|Menus)$/i, '').replace('Webgl & ThreeJS', 'WebGL');
  const code = (it) => `${short(it.category)} ${String(it.number).padStart(2, '0')}`;
  const ref = (it) => `${it.category} ${it.number}`;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // Hosted copy (GitHub Pages) is a static build: data comes from files, categories use ?c=
  const STATIC = !!window.KINETICA_STATIC;
  if (STATIC) { $('#reveal').hidden = true; $('#refresh').hidden = true; }
  const BASE = STATIC ? location.pathname.replace(/[^/]*$/, '') : '/';
  function currentSlug() {
    return (STATIC ? new URLSearchParams(location.search).get('c') : location.pathname.replace(/^\/+|\/+$/g, '')) || 'all';
  }
  const catHref = (slug) => STATIC ? (slug === 'all' ? BASE : `${BASE}?c=${slug}`) : `/${slug === 'all' ? '' : slug}`;

  // ---------- data ----------
  async function load(refresh) {
    const r = await fetch(STATIC ? `data/library.json?t=${Date.now()}` : '/api/library' + (refresh ? '?refresh=1' : ''), { cache: 'no-store' });
    const next = await r.json();
    const sig = (l) => l.items.map((i) => i.id + i.name).join('|');
    const changed = !lib.site || sig(next) !== sig(lib);
    lib = next;
    document.querySelectorAll('[data-site-name]').forEach((n) => (n.textContent = lib.site.name));
    document.title = lib.site.name;
    $('#tagline').textContent = lib.site.tagline;
    $('#stat-total').textContent = lib.items.length;
    $('#stat-cats').textContent = lib.categories.length;
    $('#stat-new').textContent = lib.items.filter((i) => i.isNew).length;
    $('#scanned').textContent = (STATIC ? 'Updated ' + new Date(lib.scannedAt).toLocaleString() : 'Last scan ' + new Date(lib.scannedAt).toLocaleTimeString());
    const stacks = {};
    lib.items.forEach((i) => i.stack.forEach((s) => (stacks[s] = (stacks[s] || 0) + 1)));
    const keep = stackSel.value;
    stackSel.innerHTML = '<option value="">Any stack</option>' + Object.entries(stacks).sort((a, b) => b[1] - a[1])
      .map(([s, n]) => `<option value="${esc(s)}">${esc(s)} (${n})</option>`).join('');
    stackSel.value = keep;
    if (changed) { renderCats(); render(); }
  }

  function renderCats() {
    const slug = currentSlug();
    const pills = [{ name: 'All', slug: 'all', count: lib.items.length }, ...lib.categories];
    cats.innerHTML = pills.map((c) => `<a class="pill" href="${catHref(c.slug)}" data-cat="${c.slug}"
      ${c.slug === slug ? 'aria-current="page"' : ''}>${esc(c.slug === 'all' ? 'All' : short(c.name))} <small>${c.count}</small></a>`).join('');
  }

  function filtered() {
    const slug = currentSlug();
    const term = q.value.trim().toLowerCase();
    const stack = stackSel.value;
    let out = lib.items.filter((i) =>
      (slug === 'all' || i.slug === slug) &&
      (!stack || i.stack.includes(stack)) &&
      (!term || `${i.name} ${i.description} ${i.category} ${code(i)} ${i.number} ${i.stack.join(' ')} ${i.isNew ? 'new' : ''}`.toLowerCase().includes(term)));
    if (sortSel.value === 'name') out = [...out].sort((a, b) => a.name.localeCompare(b.name));
    if (sortSel.value === 'new') out = [...out].sort((a, b) => b.isNew - a.isNew);
    return out;
  }

  // ---------- grid ----------
  function render() {
    view = filtered();
    const slug = currentSlug();
    const cat = lib.categories.find((c) => c.slug === slug);
    $('#section-title').textContent = cat ? cat.name : 'All components';
    $('#count').textContent = `${view.length} shown`;
    $('#empty').hidden = view.length > 0;
    grid.innerHTML = view.map((it, i) => `
      <article class="card" data-i="${i}">
        <div class="media">
          <div class="shimmer"></div>
          ${it.thumb ? `<img alt="" loading="lazy" decoding="async" src="${it.thumb}" onload="this.classList.add('loaded');this.previousElementSibling.remove()" onerror="this.previousElementSibling.remove()">` : `<span class="placeholder">${esc(short(it.category))}</span>`}
          ${it.isNew ? '<span class="badge new">New</span>' : ''}
          ${it.video ? '<span class="play" aria-hidden="true"></span>' : (it.image ? '' : '<span class="badge novid">No preview</span>')}
        </div>
        <div class="meta">
          <p class="code">${esc(code(it))}</p>
          <h3>${esc(it.name)}</h3>
          ${it.stack.length ? `<ul class="chips">${it.stack.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
        </div>
        <button class="card-link" aria-label="Open ${esc(code(it))}: ${esc(it.name)}"></button>
      </article>`).join('');
    observe();
  }

  // Hover to play. Autoplay mode plays everything on screen (up to a cap).
  function startVideo(card) {
    const it = view[card.dataset.i];
    if (!it || !it.video || reduced) return;
    let v = card.querySelector('video');
    if (!v) {
      v = document.createElement('video');
      Object.assign(v, { muted: true, loop: true, playsInline: true, preload: 'auto', src: it.video });
      v.addEventListener('playing', () => v.classList.add('on'));
      card.querySelector('.media').append(v);
    }
    v.play().catch(() => {});
  }
  function stopVideo(card, unload) {
    const v = card.querySelector('video');
    if (!v) return;
    v.pause(); v.classList.remove('on');
    if (unload) { v.removeAttribute('src'); v.load(); v.remove(); }
  }

  grid.addEventListener('pointerover', (e) => {
    const c = e.target.closest('.card'); if (c && !touch && !autoplay) startVideo(c);
  });
  grid.addEventListener('pointerout', (e) => {
    const c = e.target.closest('.card');
    if (c && !c.contains(e.relatedTarget) && !autoplay) stopVideo(c, false);
  });
  grid.addEventListener('click', (e) => {
    const c = e.target.closest('.card'); if (c) open(Number(c.dataset.i));
  });

  let io;
  const MAX_PLAYING = 8;
  function observe() {
    io && io.disconnect();
    if (!autoplay) return;
    const visible = new Set();
    io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) visible.add(en.target); else { visible.delete(en.target); stopVideo(en.target, true); }
      });
      [...visible].slice(0, MAX_PLAYING).forEach(startVideo);
    }, { threshold: 0.35 });
    grid.querySelectorAll('.card').forEach((c) => io.observe(c));
  }
  function setAutoplay(on) {
    autoplay = on;
    localStorage.setItem('kinetica-autoplay', on ? '1' : '0');
    const b = $('#autoplay');
    b.setAttribute('aria-pressed', on); b.textContent = on ? 'Autoplay on' : 'Autoplay off';
    if (!on) grid.querySelectorAll('.card').forEach((c) => stopVideo(c, true));
    observe();
  }

  // ---------- viewer ----------
  function open(i) {
    if (i < 0 || i >= view.length) return;
    current = i;
    const it = view[i];
    $('#v-code').textContent = code(it) + (it.isNew ? '  ·  New' : '');
    $('#v-name').textContent = it.name;
    $('#v-cat').textContent = `${it.category}, folder ${it.number}`;
    const d = $('#v-desc'); d.hidden = !it.description; d.textContent = it.description || '';
    const s = $('#v-source'); s.hidden = !it.source;
    if (it.source) s.innerHTML = `From <a href="${esc(it.source.url || '#')}" target="_blank" rel="noopener">${esc(it.source.label || 'Telegram')}</a>${it.added ? `, added ${esc(new Date(it.added).toLocaleDateString())}` : ''}`;
    const links = (it.links || []).filter((l) => !it.source || l.url !== it.source.url);
    if (it.source && (links.length || it.codeNote)) {
      s.innerHTML += `<span class="v-links">${links.map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label || 'Link')}</a>`).join('')}</span>`
        + (it.codeNote ? `<span class="v-note">${esc(it.codeNote)}</span>` : '');
    }
    loadInside(it);
    $('#v-stack').innerHTML = it.stack.map((s) => `<li>${esc(s)}</li>`).join('');
    $('#v-ref').textContent = ref(it);
    const img = $('#viewer-image');
    vVideo.hidden = !it.video; img.hidden = !it.image; $('#viewer-empty').hidden = !!(it.video || it.image);
    if (it.video) { vVideo.src = it.video; vVideo.play().catch(() => {}); } else { vVideo.removeAttribute('src'); vVideo.load(); }
    if (it.image) img.src = it.image; else img.removeAttribute('src');
    if (!viewer.open) viewer.showModal();
    history.replaceState(null, '', location.pathname + location.search + '#' + it.id);
  }
  const kb = (n) => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
  async function loadInside(it) {
    const box = $('#v-inside'); box.hidden = true;
    const r = await fetch(STATIC ? `data/contents/${it.id}.json` : `/api/contents?category=${encodeURIComponent(it.category)}&number=${encodeURIComponent(it.number)}`);
    if (!r.ok || view[current] !== it) return;
    const c = await r.json();
    const notes = $('#v-notes'); notes.hidden = !c.notes; notes.textContent = c.notes;
    const base = `/pack/${encodeURIComponent(it.category)}/${encodeURIComponent(it.number)}/`;
    $('#v-files').innerHTML = c.zips.map((z) => `
      <p class="zipname"><span>${esc(z.name)} · ${kb(z.size)} · ${z.entries.length} files</span>${STATIC ? '' : `<a href="${base}${encodeURIComponent(z.name)}?download">Download</a>`}</p>
      <ul class="tree">${z.entries.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>`).join('') ||
      `<ul class="tree">${c.files.map((f) => `<li>${esc(f.name)} · ${kb(f.size)}</li>`).join('')}</ul>`;
    box.hidden = false;
    box.open = !it.video && !it.image;
  }

  function close() {
    vVideo.pause(); vVideo.removeAttribute('src'); vVideo.load();
    if (viewer.open) viewer.close();
    history.replaceState(null, '', location.pathname + location.search);
  }
  viewer.addEventListener('close', () => { vVideo.pause(); current = -1; });
  viewer.addEventListener('click', (e) => { if (e.target === viewer || e.target.classList.contains('viewer-inner')) close(); });
  $('#close').onclick = close;
  $('#prev').onclick = () => open((current - 1 + view.length) % view.length);
  $('#next').onclick = () => open((current + 1) % view.length);
  $('#copy').onclick = async () => {
    const it = view[current]; if (!it) return;
    const ok = await copyText(ref(it));
    const b = $('#copy');
    b.textContent = ok ? 'Copied' : 'Press Ctrl+C';
    clearTimeout(b.t); b.t = setTimeout(() => { b.textContent = 'Copy reference'; }, 1800);
    toast(ok ? `Copied "${ref(it)}"` : `Could not copy. Reference: ${ref(it)}`);
    if (!ok) getSelection().selectAllChildren($('#v-ref'));
  };
  // Some browsers block the clipboard API, so fall back to the older copy command.
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* try the fallback */ }
    const box = document.createElement('textarea');
    box.value = text; box.readOnly = true; box.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    (viewer.open ? viewer : document.body).append(box); // outside an open dialog nothing can be selected
    box.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* blocked too */ }
    box.remove(); $('#copy').focus();
    return ok;
  }
  $('#reveal').onclick = async () => {
    const it = view[current]; if (!it) return;
    const r = await fetch(`/api/reveal?category=${encodeURIComponent(it.category)}&number=${encodeURIComponent(it.number)}`, { method: 'POST' });
    toast(r.ok ? 'Opened in File Explorer' : 'Could not open that folder');
  };

  function toast(msg) {
    const t = $('#toast');
    const home = viewer.open ? viewer : document.body; // an open dialog covers everything outside it
    if (t.parentNode !== home) { home.append(t); t.offsetWidth; }
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 1800);
  }

  // ---------- nav, search, keys ----------
  // When the chip row is a single scrolling line, let the mouse wheel move it sideways.
  cats.addEventListener('wheel', (e) => {
    if (cats.scrollWidth <= cats.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    e.preventDefault(); cats.scrollLeft += e.deltaY;
  }, { passive: false });
  cats.addEventListener('click', (e) => {
    const a = e.target.closest('a.pill'); if (!a) return;
    e.preventDefault();
    history.pushState(null, '', a.getAttribute('href'));
    renderCats(); render();
    window.scrollTo({ top: grid.offsetTop - 200, behavior: reduced ? 'auto' : 'smooth' });
  });
  document.querySelector('.brand').addEventListener('click', (e) => {
    e.preventDefault(); history.pushState(null, '', catHref('all')); q.value = ''; renderCats(); render(); window.scrollTo({ top: 0 });
  });
  addEventListener('popstate', () => { renderCats(); render(); });
  let qt; q.addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(render, 120); });
  stackSel.onchange = render; sortSel.onchange = render;
  $('#autoplay').onclick = () => setAutoplay(!autoplay);
  $('#refresh').onclick = async () => { toast('Rescanning the pack...'); await load(true); toast(`${lib.items.length} components found`); };

  addEventListener('keydown', (e) => {
    if (viewer.open) {
      if (e.key === 'ArrowRight') $('#next').click();
      if (e.key === 'ArrowLeft') $('#prev').click();
      return;
    }
    if (e.key === '/' && document.activeElement !== q) { e.preventDefault(); q.focus(); }
  });

  // Quietly pick up pack changes while the page is open.
  setInterval(() => { if (!viewer.open && document.visibilityState === 'visible') load(false); }, 120000);

  setAutoplay(autoplay);
  load(false).then(() => {
    const id = location.hash.slice(1);
    if (id) { const i = view.findIndex((it) => it.id === id); if (i >= 0) open(i); }
  });
})();

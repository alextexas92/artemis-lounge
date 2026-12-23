/* Artemis Lounge: home bar companion.
 * Everything a person enters is kept in this browser (localStorage), so each
 * phone holds its own bar. Backup/Restore in "Settings" moves it between devices.
 */
(function () {
  'use strict';

  const STORE_KEY = 'artemis-lounge.v1';
  const ING = window.AL_INGREDIENTS;
  const PANTRY = new Set(window.AL_PANTRY);
  const SUBS = window.AL_SUBS;
  const BUILTIN = window.AL_RECIPES;
  const KNOWN_BARCODES = window.AL_KNOWN_BARCODES || {};
  const LEVELS = [['full', 'Full'], ['three', '¾'], ['half', 'Half'], ['low', '¼'], ['out', 'Out']];
  const GROUP_ORDER = ['Spirits', 'Liqueurs & Aperitifs', 'Wine', 'Beer & Cider', 'Mixers', 'Juices', 'Syrups', 'Bitters & Brine', 'Fresh & Pantry', 'Other'];
  // My Bar categories. Each covers one or more ingredient groups.
  const CATS = [
    ['spirits', 'Spirits', ['Spirits']],
    ['liqueurs', 'Liqueurs', ['Liqueurs & Aperitifs']],
    ['wine', 'Wine', ['Wine']],
    ['beer', 'Beer & Cider', ['Beer & Cider']],
    ['premix', 'Premix', []],
    ['mixers', 'Mixers & Juices', ['Mixers', 'Juices']],
    ['syrups', 'Syrups & Bitters', ['Syrups', 'Bitters & Brine']],
    ['garnish', 'Garnish & Fresh', ['Fresh & Pantry']],
    ['other', 'Other', ['Other']],
  ];
  const CAT_GUESS = [
    ['beer', /\b(beer|lager|ipa|stout|porter|pilsner|cider|hard seltzer|white claw|modelo|corona|michelob)\b/i],
    ['wine', /\b(wine|prosecco|champagne|cava|ros[ée]|merlot|cabernet|chardonnay|pinot|riesling|sangria)\b/i],
    ['liqueurs', /cream liqueur|baileys|rumchata/i],
    ['mixers', /craft & pour|stirrings|\bmix(er)?\b|cream of coconut/i],
    ['spirits', /\b(vodka|gin|rum|tequila|mezcal|whiske?y|bourbon|scotch|rye|brandy|cognac)\b/i],
    ['liqueurs', /liqueur|schnapps|amaro|aperitif|vermouth|\bcr[eè]me de\b/i],
    ['syrups', /syrup|bitters|grenadine|orgeat/i],
    ['mixers', /juice|soda|tonic|ginger (beer|ale)|cola|lemonade|\bsour\b|water/i],
    ['garnish', /olive|cherr|\blimes?\b|\blemons?\b|orange peel|mint|garnish|salt|sugar|cream|egg|espresso|coffee/i],
  ];
  // Ready-to-drink cocktails: bottled or canned drinks you pour as is.
  // "Margarita mix" and the like stay in Mixers.
  const PREMIX = /\b(espresso martini|premix(ed)?|pre-mix(ed)?|ready[- ]to[- ]drink|rtd|canned cocktails?|bottled cocktails?|cutwater|buzzballz?|on the rocks|crafthouse|tip top|club cocktails|long drink|ranch water|margarita|mojito|old fashioned|cosmopolitan|paloma|moscow mule|pi[ñn]a colada|daiquiri|manhattan|negroni|mai tai|bloody mary)\b/i;
  const isPremix = (name) => PREMIX.test(name || '') && !/\bmix(er)?\b|\bsalt\b|\brim\b|\bsyrup\b|\bglass/i.test(name || '');
  function catOf(b) {
    if (b.cat) return b.cat;
    if (isPremix(b.name)) return 'premix';
    if (b.key) { const g = groupOf(b.key); const c = CATS.find((x) => x[2].includes(g)); if (c) return c[0]; }
    const hit = CAT_GUESS.find(([, re]) => re.test(b.name || ''));
    return hit ? hit[0] : 'other';
  }

  // ── State ────────────────────────────────────────────────────────────
  const blank = () => ({ barName: 'Artemis Lounge', bottles: [], learned: {}, custom: [], menu: { title: 'Artemis Lounge', ids: [], notes: {}, printPhotos: true }, shop: [], bigText: false, favs: [], rnotes: {}, wines: [], dinner: { title: 'Dinner at Artemis Lounge', courses: [] }, zip: '', types: {} });
  let state = load();

  function load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const s = Object.assign(blank(), JSON.parse(raw));
        s.menu = Object.assign(blank().menu, s.menu || {});
        return s;
      }
    } catch (e) { /* storage blocked or damaged: start fresh */ }
    return blank();
  }
  // Types she named herself ("Peppermint Vodka") join the built-in ingredient list
  function applyTypes() { Object.entries(state.types || {}).forEach(([k, v]) => { ING[k] = v; }); }
  function save() {
    applyTypes();
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
    catch (e) { toast('Could not save on this device. Use Settings > Backup.'); }
  }
  const uid = () => Math.random().toString(36).slice(2, 9);
  applyTypes();

  // ── Helpers ──────────────────────────────────────────────────────────
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const label = (key) => (ING[key] ? ING[key].label : key);
  const groupOf = (key) => (ING[key] ? ING[key].group : 'Other');

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), 2600);
  }

  // ── Photos ───────────────────────────────────────────────────────────
  // Pictures are too big for localStorage, so they live in IndexedDB on this
  // device. photoURL holds a ready-to-show link for each recipe that has one.
  const photoURL = {};
  function photoDB() {
    if (photoDB.p) return photoDB.p;
    photoDB.p = new Promise((res, rej) => {
      const r = indexedDB.open('artemis-lounge-photos', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('photos');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return photoDB.p;
  }
  async function photoTx(mode, fn) {
    const db = await photoDB();
    return new Promise((res, rej) => {
      const tx = db.transaction('photos', mode);
      const out = fn(tx.objectStore('photos'));
      tx.oncomplete = () => res(out && out.result);
      tx.onerror = () => rej(tx.error);
    });
  }
  async function loadPhotos() {
    try {
      const db = await photoDB();
      await new Promise((res) => {
        const req = db.transaction('photos').objectStore('photos').openCursor();
        req.onsuccess = () => { const c = req.result; if (!c) return res(); photoURL[c.key] = URL.createObjectURL(c.value); c.continue(); };
        req.onerror = () => res();
      });
    } catch (e) { /* no IndexedDB: photos unavailable */ }
  }
  async function setPhoto(id, blob) {
    if (photoURL[id]) URL.revokeObjectURL(photoURL[id]);
    delete photoURL[id];
    if (blob) { await photoTx('readwrite', (s) => s.put(blob, id)); photoURL[id] = URL.createObjectURL(blob); }
    else await photoTx('readwrite', (s) => s.delete(id));
  }
  // Shrink a camera photo to a sensible size before saving it.
  function shrinkImage(file, max = 1000) {
    return new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(img.src);
        c.toBlob((b) => (b ? res(b) : rej(new Error('no image'))), 'image/jpeg', 0.82);
      };
      img.onerror = rej;
      img.src = URL.createObjectURL(file);
    });
  }
  const blobToDataURL = (b) => new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b); });
  async function photosForBackup() {
    const out = {};
    for (const id of Object.keys(photoURL)) out[id] = await blobToDataURL(await (await fetch(photoURL[id])).blob());
    return out;
  }
  async function restorePhotos(map) {
    for (const [id, url] of Object.entries(map || {})) { try { await setPhoto(id, await (await fetch(url)).blob()); } catch (e) { /* skip bad photo */ } }
  }

  function allRecipes() { return BUILTIN.concat(state.custom); }
  function recipeById(id) { return allRecipes().find((r) => r.id === id); }

  // ── Availability ─────────────────────────────────────────────────────
  // A bottle counts unless it is marked Out. Low still pours.
  function stockedKeys() {
    const s = new Set(PANTRY);
    state.bottles.forEach((b) => { if (b.key && b.level !== 'out') s.add(b.key); });
    // Wine in the rack also counts for cocktails that call for it
    state.wines.forEach((w) => {
      if (w.wish || !(w.count > 0)) return;
      if (w.type === 'Sparkling') s.add('sparkling-wine');
      if (w.type === 'White') s.add('dry-white-wine');
      if (/gew[uü]rz|traminac/i.test(`${w.grape || ''} ${w.name || ''}`)) s.add('gewurztraminer');
      if (w.type === 'Red') s.add('red-wine');
    });
    return s;
  }

  // ── Party batches ────────────────────────────────────────────────────
  const FRAC = { '½': 1 / 2, '¼': 1 / 4, '¾': 3 / 4, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 1 / 8 };
  function num(s) {
    const m = String(s).match(/^(\d+(?:\.\d+)?)?([½¼¾⅓⅔⅛])?$/);
    if (!m || (!m[1] && !m[2])) return NaN;
    return (m[1] ? parseFloat(m[1]) : 0) + (m[2] ? FRAC[m[2]] : 0);
  }
  function fmt(x) {
    const whole = Math.floor(x + 1e-9), rest = x - whole;
    const opts = [[0, ''], [1 / 4, '¼'], [1 / 3, '⅓'], [1 / 2, '½'], [2 / 3, '⅔'], [3 / 4, '¾'], [1, '']];
    const [v, sym] = opts.reduce((a, b) => (Math.abs(b[0] - rest) < Math.abs(a[0] - rest) ? b : a));
    const w = whole + (v === 1 ? 1 : 0);
    return (w || !sym ? String(w) : '') + sym;
  }
  const PLURAL = { dash: 'dashes', barspoon: 'barspoons', cup: 'cups', bottle: 'bottles', leaf: 'leaves', pinch: 'pinches', sprig: 'sprigs' };
  function scaleAmt(amt, n) {
    const t = (amt || '').trim();
    if (n === 1 || !t || /^top$/i.test(t)) return t;
    if (/^(dash|pinch)( of)?$/i.test(t)) return `${n} ${PLURAL[t.split(' ')[0].toLowerCase()]}`;
    const m = t.match(/^([\d.]*[½¼¾⅓⅔⅛]?)(?:\s*-\s*([\d.]*[½¼¾⅓⅔⅛]?))?\s*(.*)$/);
    const a = m && num(m[1]);
    if (!m || isNaN(a)) return `${t} × ${n}`;
    const b = m[2] ? num(m[2]) * n : null;
    let unit = m[3];
    const top = b || a * n;
    if (top > 1) unit = unit.replace(/^(dash|barspoon|cup|bottle|pinch|sprig)\b/i, (u) => PLURAL[u.toLowerCase()]);
    let out = fmt(a * n) + (b ? '-' + fmt(b) : '') + (unit ? ' ' + unit : '');
    if (/^oz$/i.test(unit) && top >= 8) out += ` (about ${fmt(top / 8)} cup${top / 8 > 1 ? 's' : ''})`;
    return out;
  }

  // Returns {ok, swaps:[{need, use}], missing:[ingredient]}
  function check(recipe, have) {
    const swaps = [], missing = [];
    if (!recipe.ingredients.length) return { ok: false, swaps, missing: [{ name: 'Ingredients not entered yet', keys: [] }] };
    for (const ing of recipe.ingredients) {
      if (ing.optional || !ing.keys.length) continue;
      if (ing.keys.some((k) => have.has(k))) continue;
      const sub = ing.keys.flatMap((k) => (SUBS[k] || []).map((s) => [k, s])).find(([, s]) => have.has(s));
      if (sub) { swaps.push({ need: label(sub[0]), use: label(sub[1]) }); continue; }
      missing.push(ing);
    }
    return { ok: missing.length === 0, swaps, missing };
  }

  // ── Router ───────────────────────────────────────────────────────────
  let tab = 'make';
  const ui = { q: '', base: 'All' };

  function go(name) {
    tab = name;
    document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
    render();
    window.scrollTo(0, 0);
  }
  function render() {
    $('#barName').textContent = state.barName || 'Artemis Lounge';
    document.body.classList.toggle('big-text', !!state.bigText);
    const v = $('#view');
    ({ make: renderMake, bar: renderBar, menu: renderMenu, shop: renderShop, more: renderMore })[tab](v);
  }

  // ── Make tab ─────────────────────────────────────────────────────────
  function baseOf(r) {
    const b = (r.base || '').split(/[\/,]/)[0].trim();
    return b || 'Other';
  }
  function renderMake(v) {
    const have = stockedKeys();
    const bases = ['All', '★ Favorites', ...new Set(allRecipes().map(baseOf))];
    const q = ui.q.trim().toLowerCase();
    const rows = allRecipes()
      .filter((r) => ui.base === 'All' || (ui.base === '★ Favorites' ? state.favs.includes(r.id) : baseOf(r) === ui.base))
      .filter((r) => !q || r.name.toLowerCase().includes(q) || r.ingredients.some((i) => i.name.toLowerCase().includes(q)) || (state.rnotes[r.id] || '').toLowerCase().includes(q))
      .map((r) => ({ r, c: check(r, have) }));
    const ready = rows.filter((x) => x.c.ok);
    const close = rows.filter((x) => !x.c.ok && x.c.missing.length === 1 && x.c.missing[0].keys.length);
    const rest = rows.filter((x) => !x.c.ok && !close.includes(x));

    v.innerHTML = `
      <p class="intro">Drinks you can mix with what’s in My Bar. Tap a drink for the full recipe. Zero Proof holds the mocktails.</p>
      <div class="btn-row"><button class="btn" id="newRecipe">＋ Add your own or a screenshot</button><button class="btn" id="findOnline">🔎 Find drinks online</button></div>
      <input class="search" id="q" type="search" placeholder="Search drinks, ingredients or your notes" value="${esc(ui.q)}" autocomplete="off">
      <div class="chips">${bases.map((b) => `<button class="chip ${b === ui.base ? 'on' : ''}" data-base="${esc(b)}">${esc(b)}</button>`).join('')}</div>
      ${state.bottles.length ? '' : `<p class="hint">Your bar is empty, so nothing is ready yet. Add bottles under <b>My Bar</b>, or <a href="#" id="guideLink">see how it works</a>.</p>`}
      <h3>Ready to make <span class="count">${ready.length}</span></h3>
      <div class="list">${ready.map(card).join('') || `<div class="empty">${ui.base === '★ Favorites' && !state.favs.length ? 'No favorites yet. Open any recipe and tap the star.' : 'Nothing yet. Add bottles in My Bar.'}</div>`}</div>
      ${close.length ? `<h3>One bottle away <span class="count">${close.length}</span></h3><div class="list">${close.map(card).join('')}</div>` : ''}
      ${rest.length ? `<h3>Everything else <span class="count">${rest.length}</span></h3><div class="list">${rest.map(card).join('')}</div>` : ''}`;

    const qi = $('#q', v);
    qi.addEventListener('input', () => { ui.q = qi.value; const pos = qi.selectionStart; renderMake(v); const n = $('#q', v); n.focus(); n.setSelectionRange(pos, pos); });
    v.querySelectorAll('[data-base]').forEach((b) => b.addEventListener('click', () => { ui.base = b.dataset.base; renderMake(v); }));
    const gl = $('#guideLink', v); if (gl) gl.onclick = (e) => { e.preventDefault(); openGuide(); };
    $('#newRecipe', v).onclick = () => editRecipe();
    $('#findOnline', v).onclick = () => findOnline();
    v.querySelectorAll('[data-recipe]').forEach((b) => b.addEventListener('click', () => openRecipe(b.dataset.recipe)));
  }
  function card({ r, c }) {
    const facts = [r.base, r.glass].filter(Boolean).join(' · ');
    let extra = '';
    if (!c.ok) extra = `<div class="miss">Need: ${esc(c.missing.map((m) => m.keys.length ? label(m.keys[0]) : m.name).join(', '))}</div>`;
    else if (c.swaps.length) extra = `<div class="swap">Using ${esc(c.swaps.map((s) => `${s.use} for ${s.need}`).join(', '))}</div>`;
    const note = state.rnotes[r.id];
    const fav = state.favs.includes(r.id) ? '<span class="fav" aria-label="Favorite">★</span> ' : '';
    const thumb = photoURL[r.id] ? `<img class="thumb" src="${photoURL[r.id]}" alt="">` : '';
    return `<button class="card" data-recipe="${esc(r.id)}"><div class="row"><div class="grow"><div class="title">${fav}${esc(r.name)}${r.custom ? '<span class="pill">yours</span>' : ''}</div><div class="sub">${esc(facts)}</div>${extra}${note ? `<div class="note-line">${esc(note.length > 90 ? note.slice(0, 88) + '…' : note)}</div>` : ''}</div>${thumb}</div></button>`;
  }

  // ── Recipe detail ────────────────────────────────────────────────────
  let wakeLock = null;
  async function keepAwake(on) {
    try {
      if (on && 'wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen');
      else if (wakeLock) { await wakeLock.release(); wakeLock = null; }
    } catch (e) { /* not supported */ }
  }

  function openRecipe(id) {
    const r = recipeById(id);
    if (!r) return;
    const have = stockedKeys();
    const c = check(r, have);
    const onMenu = state.menu.ids.includes(r.id);
    const isFav = state.favs.includes(r.id);
    const n = ui.serves || 1;
    const ingHtml = r.ingredients.map((i) => {
      const ok = !i.keys.length || i.keys.some((k) => have.has(k));
      const swap = !ok && c.swaps.find((s) => i.keys.some((k) => label(k) === s.need));
      const cls = i.optional || ok ? 'ok' : swap ? 'ok' : 'no';
      return `<li class="${cls}"><span class="amt">${amtHtml(scaleAmt(i.amt, n))}</span><span>${esc(i.name)}${i.optional ? ' <span class="pill">optional</span>' : ''}${swap ? `<span class="sub-note">Use ${esc(swap.use)}</span>` : ''}</span></li>`;
    }).join('');
    const used = state.bottles.filter((b) => b.key && r.ingredients.some((i) => i.keys.includes(b.key)) && b.level !== 'out');
    const tops = r.ingredients.filter((i) => /^top$/i.test(i.amt) || /soda|tonic|ginger (beer|ale)|cola|champagne|prosecco|sparkling/i.test(i.name)).map((i) => i.name.toLowerCase());
    const shaken = /shake/i.test(r.method || '');
    const batchTip = n > 1 ? [
      tops.length ? `Mix everything except the ${[...new Set(tops)].join(' and ')} ahead of time and keep it cold. Add ${tops.length > 1 ? 'those' : 'that'} to each glass as you serve so the fizz stays.` : 'Mix it ahead of time and keep it cold.',
      shaken ? 'Shaken drinks still need ice and a shake. Shake two drinks at a time from the batch.' : '',
    ].filter(Boolean).join(' ') : '';

    openSheet(`
      <article class="recipe">
        ${photoURL[r.id] ? `<img class="hero" src="${photoURL[r.id]}" alt="${esc(r.name)}">` : ''}
        <div class="row"><h2 class="grow">${esc(r.name)}</h2><button class="star ${isFav ? 'on' : ''}" id="favBtn" aria-pressed="${isFav}" aria-label="${isFav ? 'Remove from favorites' : 'Add to favorites'}">${isFav ? '★' : '☆'}</button></div>
        <div class="facts">${esc([r.category, r.glass, r.method, r.difficulty].filter(Boolean).join(' · '))}</div>
        <h3>Ingredients ${n > 1 ? `<span class="count">for ${n}</span>` : ''}</h3>
        <div class="serves" role="group" aria-label="How many drinks">${[1, 2, 4, 6, 8, 10, 12].map((k) => `<button class="${k === n ? 'on' : ''}" data-serves="${k}">${k === 1 ? '1 drink' : k}</button>`).join('')}</div>
        <ul class="ings">${ingHtml || '<li>No ingredients entered.</li>'}</ul>
        ${r.keep ? `<p class="hint batch-tip">🧊 ${esc(r.keep)}</p>` : batchTip ? `<p class="hint batch-tip">${esc(batchTip)}</p>` : ''}
        ${r.garnish ? `<h3>Garnish</h3><p class="steps">${esc(r.garnish)}</p>` : ''}
        ${r.steps ? `<h3>How to make it</h3><p class="steps">${esc(r.steps)}</p>` : ''}
        ${r.source ? `<p class="hint">Recipe from ${esc(r.source)}</p>` : ''}
        ${photoURL['shot:' + r.id] ? `<h3>Screenshot</h3><button class="shot-wrap" id="shotView" aria-label="Show the whole screenshot"><img class="shot-full" src="${photoURL['shot:' + r.id]}" alt="Screenshot of ${esc(r.name)}"></button>` : ''}
        <label class="field">Your notes, like who loved it or how you tweaked it<textarea id="rNote" placeholder="Maria loved this. Use less syrup next time.">${esc(state.rnotes[r.id] || '')}</textarea></label>
        <div class="btn-row">
          <button class="btn ${onMenu ? '' : 'primary'}" id="menuToggle">${onMenu ? 'Remove from menu' : 'Add to tonight’s menu'}</button>
          <button class="btn" id="share">Share recipe</button>
        </div>
        <div class="btn-row">
          <button class="btn small" id="bigText">${state.bigText ? 'Normal text' : 'Larger text'}</button>
          ${'wakeLock' in navigator ? `<button class="btn small" id="awake">${wakeLock ? 'Let screen sleep' : 'Keep screen on'}</button>` : ''}
          ${c.missing.some((m) => m.keys.length) ? `<button class="btn small" id="addMissing">Add missing to Shop</button>` : ''}
          <button class="btn small" id="photoBtn">${photoURL[r.id] ? 'Change photo' : 'Add photo'}</button>
          ${photoURL[r.id] ? '<button class="btn small" id="photoDel">Remove photo</button>' : ''}
          ${r.custom ? `<button class="btn small" id="editRecipe">Edit recipe</button><button class="btn small danger" id="delRecipe">Delete recipe</button>` : ''}
        </div>
        <input type="file" id="photoIn" accept="image/*" hidden>
        ${used.length ? `<h3>Bottles used. Running low?</h3>${used.map(bottleRow).join('')}` : ''}
      </article>`);

    const body = $('#sheetBody');
    $('#menuToggle', body).onclick = () => {
      const ids = state.menu.ids;
      if (ids.includes(r.id)) ids.splice(ids.indexOf(r.id), 1); else ids.push(r.id);
      save(); toast(ids.includes(r.id) ? 'Added to menu' : 'Removed from menu'); openRecipe(id); render();
    };
    $('#share', body).onclick = () => shareRecipe(r, n);
    $('#favBtn', body).onclick = () => {
      const f = state.favs;
      if (f.includes(r.id)) f.splice(f.indexOf(r.id), 1); else f.push(r.id);
      save(); toast(f.includes(r.id) ? 'Added to favorites' : 'Removed from favorites'); openRecipe(id); render();
    };
    body.querySelectorAll('[data-serves]').forEach((b) => b.addEventListener('click', () => { ui.serves = +b.dataset.serves; openRecipe(id); }));
    $('#rNote', body).addEventListener('change', (e) => {
      const t = e.target.value.trim();
      if (t) state.rnotes[r.id] = t; else delete state.rnotes[r.id];
      save(); render(); toast('Note saved');
    });
    const pin = $('#photoIn', body);
    $('#photoBtn', body).onclick = () => pin.click();
    pin.addEventListener('change', async () => {
      const f = pin.files[0]; if (!f) return;
      try { await setPhoto(r.id, await shrinkImage(f)); toast('Photo saved'); }
      catch (e) { toast('Could not save that photo'); }
      openRecipe(id); render();
    });
    const pd = $('#photoDel', body);
    if (pd) pd.onclick = async () => { if (confirm('Remove this photo?')) { await setPhoto(r.id, null); openRecipe(id); render(); } };
    $('#bigText', body).onclick = () => { state.bigText = !state.bigText; save(); render(); openRecipe(id); };
    const aw = $('#awake', body);
    if (aw) aw.onclick = async () => { await keepAwake(!wakeLock); openRecipe(id); };
    const am = $('#addMissing', body);
    if (am) am.onclick = () => { c.missing.forEach((m) => m.keys.length && addShop(label(m.keys[0]), m.keys[0])); save(); toast('Added to Shop'); };
    const er = $('#editRecipe', body);
    if (er) er.onclick = () => editRecipe(r);
    const sv = $('#shotView', body);
    if (sv) sv.onclick = () => sv.classList.toggle('open');
    const dr = $('#delRecipe', body);
    if (dr) dr.onclick = () => { if (confirm(`Delete ${r.name}?`)) { state.custom = state.custom.filter((x) => x.id !== r.id); state.menu.ids = state.menu.ids.filter((x) => x !== r.id); state.favs = state.favs.filter((x) => x !== r.id); delete state.rnotes[r.id]; if (photoURL[r.id]) setPhoto(r.id, null); if (photoURL['shot:' + r.id]) setPhoto('shot:' + r.id, null); save(); closeSheet(); render(); } };
    wireBottleRows(body, () => { openRecipe(id); render(); });
  }

  function amtHtml(a) {
    const k = a.indexOf(' (about ');
    return k < 0 ? esc(a) : `${esc(a.slice(0, k))}<span class="sub-note">${esc(a.slice(k + 2, -1))}</span>`;
  }
  function recipeText(r, n = 1) {
    const lines = [r.name.toUpperCase() + (n > 1 ? ` (for ${n})` : ''), [r.glass, r.method].filter(Boolean).join(' · '), ''];
    r.ingredients.forEach((i) => { const a = scaleAmt(i.amt, n); lines.push(`${a ? a + ' ' : ''}${i.name}${i.optional ? ' (optional)' : ''}`); });
    if (r.garnish) lines.push('', 'Garnish: ' + r.garnish);
    if (r.steps) lines.push('', r.steps);
    return lines.join('\n');
  }
  // Links go out on their own so Messages shows the picture card instead of a long web address
  async function shareLink(title, url) {
    try {
      if (navigator.share) { await navigator.share({ title, url }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(url); toast('Link copied. Paste it in a text.'); }
    catch (e) { prompt('Copy this link:', url); }
  }
  async function shareText(title, text) {
    try {
      if (navigator.share) { await navigator.share({ title, text }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(text); toast('Copied. Paste it anywhere.'); }
    catch (e) { prompt('Copy this:', text); }
  }

  // ── My Bar tab ───────────────────────────────────────────────────────
  function bottleRow(b) {
    const typeTxt = b.key ? label(b.key) : catOf(b) === 'premix' ? 'Ready to pour' : '<span class="warn">Pick a type so recipes can use it</span>';
    return `<div class="bottle" data-bottle="${esc(b.id)}">
      <div class="row"><div class="grow"><div class="name">${esc(b.name)}</div><div class="meta">${typeTxt}${b.size ? ' · ' + esc(b.size) : ''}</div></div>
      <div class="qty" role="group" aria-label="Number of bottles"><button data-qty="-1" aria-label="One fewer bottle">−</button><span>${b.qty || 1}</span><button data-qty="1" aria-label="One more bottle">+</button></div>
      <button class="btn small" data-edit="${esc(b.id)}" aria-label="Edit ${esc(b.name)}">Edit</button></div>
      <div class="levels" role="group" aria-label="Level">${LEVELS.map(([k, t]) => `<button class="${k} ${b.level === k ? 'on' : ''}" data-level="${k}">${t}</button>`).join('')}</div>
    </div>`;
  }
  function wireBottleRows(root, after) {
    root.querySelectorAll('[data-bottle]').forEach((el) => {
      const b = state.bottles.find((x) => x.id === el.dataset.bottle);
      el.querySelectorAll('[data-level]').forEach((btn) => btn.addEventListener('click', () => {
        const q = b.qty || 1;
        if (btn.dataset.level === 'out' && q > 1) {
          // Finished one bottle but there are more, so open the next one
          b.qty = q - 1; b.level = 'full'; delete b.noShop; save();
          toast(`Opened the next bottle. ${b.qty} left.`);
        } else {
          b.level = btn.dataset.level; delete b.noShop; save();
          if ((b.level === 'low' || b.level === 'out') && q === 1) toast(`${b.name} is on your Shop list`);
        }
        after ? after() : render();
      }));
      el.querySelectorAll('[data-qty]').forEach((btn) => btn.addEventListener('click', () => {
        const n = (b.qty || 1) + Number(btn.dataset.qty);
        if (n < 1) { if (confirm(`Remove ${b.name} from your bar?`)) { state.bottles = state.bottles.filter((x) => x.id !== b.id); save(); after ? after() : render(); } return; }
        b.qty = n; save(); after ? after() : render();
      }));
      const ed = el.querySelector('[data-edit]');
      if (ed) ed.addEventListener('click', () => editBottle(b));
    });
  }

  function barSwitch() {
    const cur = ui.barView || 'all';
    const n = {}; state.bottles.forEach((b) => { const c = catOf(b); n[c] = (n[c] || 0) + 1; });
    n.wine = (n.wine || 0) + state.wines.filter((w) => !w.wish && w.count > 0).length;
    const tabs = [['all', 'All', state.bottles.length]].concat(CATS.filter(([k]) => k !== 'other' || n.other).map(([k, t]) => [k, t, n[k] || 0]));
    return `<div class="chips cat-chips" role="tablist">${tabs.map(([k, t, c]) => `<button role="tab" class="chip ${k === cur ? 'on' : ''}" data-view="${k}">${esc(t)}${c ? ` <span class="ccount">${c}</span>` : ''}</button>`).join('')}</div>`;
  }
  function wireSwitch(v) { v.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => { ui.barView = b.dataset.view; render(); })); }

  // My Bar order: by type (Gin, Rum, Vodka...), then by name. Bottles with no type go last.
  function byTypeThenName(a, b) {
    const ta = a.key ? label(a.key) : '\uffff', tb = b.key ? label(b.key) : '\uffff';
    return ta.localeCompare(tb) || a.name.localeCompare(b.name);
  }
  function renderBar(v) {
    if (ui.barView === 'wine') return renderWine(v);
    const cur = ui.barView || 'all';
    const shown = state.bottles.filter((b) => cur === 'all' || catOf(b) === cur);
    const groups = {};
    shown.forEach((b) => { const c = catOf(b); (groups[c] = groups[c] || []).push(b); });
    const untyped = shown.filter((b) => !b.key && ['spirits', 'liqueurs', 'syrups'].includes(catOf(b))).length;
    const catName = cur === 'all' ? '' : (CATS.find((c) => c[0] === cur) || [, ''])[1];
    v.innerHTML = `${barSwitch()}
      <div class="btn-row">
        <button class="btn primary" id="scanBtn">Scan a bottle</button>
        <button class="btn" id="addBtn">Add ${catName ? esc(catName.toLowerCase()) : 'by name'}</button>
      </div>
      <p class="intro">${catName ? `Your ${esc(catName.toLowerCase())}.` : 'Everything in your bar. Tap a category above to narrow it down.'} Set each bottle’s level as you use it. <b>¼</b> adds it to Shop. <b>Out</b> stops recipes counting it.</p>
      <p class="hint">Using a Bluetooth barcode scanner? Tap “Scan a bottle”, then scan. The number fills in by itself.</p>
      ${untyped ? `<p class="hint">${untyped} item${untyped > 1 ? 's need' : ' needs'} a type before recipes can count ${untyped > 1 ? 'them' : 'it'}. Tap Edit.</p>` : ''}
      ${state.bottles.length ? (shown.length ? '' : `<div class="empty">Nothing here yet. Tap <b>Add ${esc(catName.toLowerCase())}</b> or scan one.</div>`) : `<div class="empty">Your bar is empty. Scan or add your first bottle.<br><br>Moving from another phone? Use <b>Settings &gt; Restore from file</b>.</div>`}
      ${CATS.filter(([k]) => groups[k]).map(([k, t]) => `${cur === 'all' ? `<h3>${esc(t)} <span class="count">${groups[k].length}</span></h3>` : ''}<div class="list">${groups[k].sort(byTypeThenName).map(bottleRow).join('')}</div>`).join('')}`;
    $('#scanBtn', v).onclick = () => openScanner('bar');
    $('#addBtn', v).onclick = () => editBottle(null, cur !== 'all' ? { cat: cur } : null);
    wireBottleRows(v);
    wireSwitch(v);
  }

  // ── Wine ─────────────────────────────────────────────────────────────
  const WINE_TYPES = ['Red', 'White', 'Rosé', 'Sparkling', 'Dessert', 'Other'];
  // Grapes and styles offered when adding a wine. Picking one also sets the wine type.
  const VARIETALS = [['Cabernet Sauvignon', 'Red'], ['Merlot', 'Red'], ['Pinot Noir', 'Red'], ['Malbec', 'Red'], ['Syrah', 'Red'], ['Shiraz', 'Red'], ['Zinfandel', 'Red'], ['Tempranillo', 'Red'], ['Sangiovese', 'Red'], ['Chianti', 'Red'], ['Grenache', 'Red'], ['Gamay', 'Red'], ['Barbera', 'Red'], ['Red Blend', 'Red'],
    ['Chardonnay', 'White'], ['Sauvignon Blanc', 'White'], ['Pinot Grigio', 'White'], ['Riesling', 'White'], ['Moscato', 'Dessert'], ['Albariño', 'White'], ['Grüner Veltliner', 'White'], ['Chenin Blanc', 'White'], ['Viognier', 'White'], ['Gewürztraminer', 'White'], ['White Blend', 'White'],
    ['Rosé', 'Rosé'], ['Prosecco', 'Sparkling'], ['Champagne', 'Sparkling'], ['Cava', 'Sparkling'], ['Crémant', 'Sparkling'], ['Lambrusco', 'Sparkling'], ['Port', 'Dessert'], ['Sauternes', 'Dessert'], ['Late Harvest', 'Dessert'], ['Ice Wine', 'Dessert'], ['Sherry', 'Dessert']];
  const plain = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  function guessGrape(name) {
    const n = plain(name || '');
    return (VARIETALS.find(([g]) => n.includes(plain(g))) || [''])[0];
  }
  const WINE_GUESS = [
    ['prosecco|champagne|cava|cr[ée]mant|sparkling|brut|spumante', 'Sparkling'],
    ['ros[ée]\\b', 'Rosé'],
    ['port\\b|sauternes|ice wine|moscato|late harvest', 'Dessert'],
    ['chardonnay|sauvignon blanc|pinot gri|riesling|albari|gr[üu]ner|chenin|viognier|gew[üu]rz|vermentino|white', 'White'],
    ['cabernet|merlot|malbec|pinot noir|syrah|shiraz|tempranillo|chianti|zinfandel|sangiovese|grenache|barbera|rioja|bordeaux|ch[âa]teauneuf|gamay|red', 'Red'],
  ];
  function guessWineType(name) {
    const n = (name || '').toLowerCase();
    for (const [pat, t] of WINE_GUESS) if (new RegExp(pat).test(n)) return t;
    return '';
  }
  const stars = (n) => '★★★★★'.slice(0, n || 0) + '☆☆☆☆☆'.slice(0, 5 - (n || 0));

  function wineRow(w) {
    const meta = [w.grape, w.region, w.vintage].filter(Boolean).join(' · ');
    return `<div class="bottle" data-wine="${esc(w.id)}">
      <div class="row"><div class="grow"><div class="name">${esc(w.name)}</div>
        <div class="meta">${esc(meta || w.type || '')}${w.rating ? ` · <span class="gold">${stars(w.rating)}</span>` : ''}</div>
        ${w.pair ? `<div class="meta">Pair with ${esc(w.pair)}</div>` : ''}
        ${w.notes ? `<div class="note-line">${esc(w.notes)}</div>` : ''}</div>
      <button class="btn small" data-wedit="${esc(w.id)}">Edit</button></div>
      ${w.wish
        ? `<div class="btn-row"><button class="btn small primary" data-got="${esc(w.id)}">Got it</button><button class="btn small" data-wshop="${esc(w.id)}">+ Shop list</button><button class="btn small" data-buy="${esc(w.name)}">📍 Find nearby</button></div>${w.where ? `<div class="meta">Where to buy: ${esc(w.where)}</div>` : ''}`
        : `<div class="counter"><button data-wdec="${esc(w.id)}" aria-label="One less bottle">−</button><span>${w.count} bottle${w.count === 1 ? '' : 's'}</span><button data-winc="${esc(w.id)}" aria-label="One more bottle">+</button></div>`}
    </div>`;
  }

  function renderWine(v) {
    const rack = state.wines.filter((w) => !w.wish && w.count > 0);
    const gone = state.wines.filter((w) => !w.wish && !(w.count > 0));
    const wish = state.wines.filter((w) => w.wish);
    const barWine = state.bottles.filter((b) => catOf(b) === 'wine');
    const byType = {};
    rack.forEach((w) => { const t = w.type || 'Other'; (byType[t] = byType[t] || []).push(w); });
    const total = rack.reduce((a, w) => a + w.count, 0);
    v.innerHTML = `${barSwitch()}
      <div class="btn-row"><button class="btn primary" id="wScan">Scan a wine</button><button class="btn" id="wAdd">Add a wine</button></div>
      <p class="intro">Your wine rack, a list of wines to try, and a pairing guide. Use + and − as you buy and open bottles. White and sparkling wine here also count for cocktails.</p>
      <button class="btn block" id="wPair">Wine and food pairing guide</button>
      <h3>In your rack <span class="count">${total}</span></h3>
      ${rack.length ? WINE_TYPES.filter((t) => byType[t]).map((t) => `<h3 class="sub-h">${t}</h3><div class="list">${byType[t].sort((a, b) => a.name.localeCompare(b.name)).map(wineRow).join('')}</div>`).join('') : '<p class="hint">No wine yet. Scan or add a bottle.</p>'}
      <h3>Wines to try <span class="count">${wish.length}</span></h3>
      <p class="hint">Heard about a wine you want? Add it here with <b>Add a wine</b> and pick “Want to try”.</p>
      <div class="list">${wish.map(wineRow).join('')}</div>
      ${gone.length ? `<h3>Finished <span class="count">${gone.length}</span></h3><div class="list">${gone.map(wineRow).join('')}</div>` : ''}
      ${barWine.length ? `<h3>Wine for cocktails <span class="count">${barWine.length}</span></h3><p class="hint">Bottles added under My Bar, with Full, ¾, Half, ¼ and Out levels.</p><div class="list">${barWine.sort((a, b) => a.name.localeCompare(b.name)).map(bottleRow).join('')}</div>` : ''}`;
    wireSwitch(v);
    wireBottleRows(v);
    $('#wScan', v).onclick = () => openScanner('wine');
    $('#wAdd', v).onclick = () => editWine(null);
    $('#wPair', v).onclick = openPairing;
    const find = (id) => state.wines.find((w) => w.id === id);
    v.querySelectorAll('[data-wedit]').forEach((b) => b.addEventListener('click', () => editWine(find(b.dataset.wedit))));
    v.querySelectorAll('[data-winc]').forEach((b) => b.addEventListener('click', () => { find(b.dataset.winc).count++; save(); render(); }));
    v.querySelectorAll('[data-wdec]').forEach((b) => b.addEventListener('click', () => {
      const w = find(b.dataset.wdec); if (w.count <= 0) return;
      w.count--; save(); render();
      if (w.count === 0 && confirm(`That was the last ${w.name}. Add it to your Shop list?`)) { addShop(w.name); save(); toast('Added to Shop'); }
    }));
    v.querySelectorAll('[data-got]').forEach((b) => b.addEventListener('click', () => { const w = find(b.dataset.got); w.wish = false; w.count = Math.max(1, w.count || 0); save(); render(); toast(`${w.name} is in your rack`); }));
    v.querySelectorAll('[data-buy]').forEach((b) => b.addEventListener('click', () => openBuy(b.dataset.buy)));
    v.querySelectorAll('[data-wshop]').forEach((b) => b.addEventListener('click', () => { addShop(find(b.dataset.wshop).name); save(); toast('Added to Shop'); }));
  }

  function editWine(w, prefill) {
    const isNew = !w;
    const d = w || Object.assign({ id: uid(), name: '', type: '', grape: '', region: '', vintage: '', count: 1, rating: 0, pair: '', notes: '', where: '', barcode: '', wish: false }, prefill || {});
    if (!d.grape) d.grape = guessGrape(d.name);
    if (isNew && !d.type) d.type = guessWineType(d.name);
    openSheet(`
      <h2>${isNew ? 'Add a wine' : 'Edit wine'}</h2>
      ${d.barcode ? `<p class="hint">Barcode ${esc(d.barcode)}</p>` : ''}
      <div class="seg"><button class="${d.wish ? '' : 'on'}" data-wish="0">In my rack</button><button class="${d.wish ? 'on' : ''}" data-wish="1">Want to try</button></div>
      <label class="field">Name<input id="wName" value="${esc(d.name)}" placeholder="e.g. Kirkland Asolo Prosecco Superiore" autocomplete="off"></label>
      <label class="field">Type<select id="wType"><option value="">Choose</option>${WINE_TYPES.map((t) => `<option ${t === d.type ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="field">Grape or style, like Moscato, Riesling or Pinot Noir. This makes dinner pairing pick from your rack.<input id="wGrape" list="grapeList" value="${esc(d.grape)}" placeholder="Pick or type one" autocomplete="off"></label>
      <datalist id="grapeList">${VARIETALS.map(([g]) => `<option value="${esc(g)}">`).join('')}</datalist>
      <div class="row"><label class="field grow">Region (optional)<input id="wRegion" value="${esc(d.region)}" placeholder="Rioja, Spain"></label>
      <label class="field" style="flex:0 0 7em">Vintage<input id="wVintage" inputmode="numeric" value="${esc(d.vintage)}" placeholder="2021"></label></div>
      <label class="field" id="wCountF" ${d.wish ? 'hidden' : ''}>How many bottles<input id="wCount" type="number" min="0" inputmode="numeric" value="${d.count}"></label>
      <label class="field" id="wWhereF" ${d.wish ? '' : 'hidden'}>Where to buy (optional)<input id="wWhere" value="${esc(d.where)}" placeholder="Total Wine, Spec’s, Costco"></label>
      <div class="field">Your rating<div class="rate">${[1, 2, 3, 4, 5].map((k) => `<button data-rate="${k}" class="${k <= d.rating ? 'on' : ''}" aria-label="${k} star${k > 1 ? 's' : ''}">★</button>`).join('')}</div></div>
      <label class="field">Pair with (optional)<input id="wPairIn" value="${esc(d.pair)}" placeholder="Steak frites, baked brie"></label>
      <label class="field">Notes (optional)<textarea id="wNotes" placeholder="Who liked it, where you had it">${esc(d.notes)}</textarea></label>
      <div class="btn-row"><button class="btn primary" id="wSave">${isNew ? 'Save wine' : 'Save'}</button>${isNew ? '' : '<button class="btn danger" id="wDel">Remove</button>'}</div>`);
    const body = $('#sheetBody');
    const typeIn = $('#wType', body), nameIn = $('#wName', body);
    const grapeIn = $('#wGrape', body);
    const typeFromGrape = () => { const v = VARIETALS.find(([g]) => plain(g) === plain(grapeIn.value.trim())); if (v && !typeIn.dataset.touched) typeIn.value = v[1]; };
    nameIn.addEventListener('input', () => {
      if (isNew && !grapeIn.dataset.touched) grapeIn.value = guessGrape(nameIn.value);
      if (isNew && !typeIn.dataset.touched) typeIn.value = guessWineType(nameIn.value) || typeIn.value;
      typeFromGrape();
    });
    grapeIn.addEventListener('input', () => { grapeIn.dataset.touched = '1'; typeFromGrape(); });
    typeIn.addEventListener('change', () => { typeIn.dataset.touched = '1'; });
    let wish = !!d.wish, rating = d.rating || 0;
    body.querySelectorAll('[data-wish]').forEach((b) => b.addEventListener('click', () => {
      wish = b.dataset.wish === '1';
      body.querySelectorAll('[data-wish]').forEach((x) => x.classList.toggle('on', x === b));
      $('#wCountF', body).hidden = wish; $('#wWhereF', body).hidden = !wish;
    }));
    body.querySelectorAll('[data-rate]').forEach((b) => b.addEventListener('click', () => {
      rating = +b.dataset.rate === rating ? 0 : +b.dataset.rate;
      body.querySelectorAll('[data-rate]').forEach((x) => x.classList.toggle('on', +x.dataset.rate <= rating));
    }));
    if (isNew && !d.name) setTimeout(() => nameIn.focus(), 250);
    $('#wSave', body).onclick = () => {
      const g = (id) => $('#' + id, body).value.trim();
      d.name = g('wName'); if (!d.name) { toast('Give it a name'); return; }
      Object.assign(d, { type: typeIn.value, grape: g('wGrape'), region: g('wRegion'), vintage: g('wVintage'), where: g('wWhere'), pair: g('wPairIn'), notes: g('wNotes'), rating, wish, count: wish ? 0 : Math.max(0, parseInt(g('wCount'), 10) || 0) });
      if (isNew) { d.added = new Date().toISOString().slice(0, 10); state.wines.push(d); }
      if (d.barcode) state.learned[d.barcode] = { name: d.name, wine: true, type: d.type };
      save(); closeSheet(); render(); toast(isNew ? `${d.name} added${d.qty > 1 ? ` (${d.qty} bottles)` : ''}` : 'Saved');
    };
    const del = $('#wDel', body);
    if (del) del.onclick = () => { if (confirm(`Remove ${d.name}?`)) { state.wines = state.wines.filter((x) => x.id !== d.id); save(); closeSheet(); render(); } };
  }

  function openPairing() {
    const P = window.AL_PAIRING;
    openSheet(`<h2>Wine and food pairing</h2>
      <p class="hint">From the pairing guide in your original spreadsheet.</p>
      <h3>By sauce</h3>
      ${P.sauces.map(([sauce, wines, why, dishes]) => `<div class="pair"><div class="name">${esc(sauce)}</div><div class="gold">${esc(wines)}</div><p>${esc(why)}</p><div class="meta">Try it with ${esc(dishes)}</div></div>`).join('')}
      <h3>Dinner ideas</h3>
      ${P.foods.map(([food, wine, type]) => `<div class="pair"><div class="name">${esc(food)}</div><div class="meta">${esc(wine)} · ${esc(type)}</div></div>`).join('')}
      <h3>Appetizers</h3>
      ${P.apps.map(([app, what, wines]) => `<div class="pair"><div class="name">${esc(app)}</div><p>${esc(what)}</p><div class="gold">${esc(wines)}</div></div>`).join('')}`);
  }

  // Suggestions for the "What is it?" box. She can pick one or type her own.
  function typeList() {
    return `<datalist id="typeList">${Object.entries(ING).filter(([k]) => !PANTRY.has(k)).map(([, v]) => v.label)
      .sort((a, b) => a.localeCompare(b)).map((l) => `<option value="${esc(l)}"></option>`).join('')}</datalist>`;
  }
  // Blank means not used in recipes. A known type gives its key. Anything else is a new type.
  function keyFromText(t) {
    const v = (t || '').trim().replace(/\s+/g, ' ').toLowerCase();
    if (!v) return '';
    const hit = Object.entries(ING).find(([k, x]) => !PANTRY.has(k) && x.label.toLowerCase() === v);
    return hit ? hit[0] : '__new';
  }
  // Make a new type from a name she typed, then link any of her recipes that use it
  function addType(name, cat) {
    const lbl = name.trim().replace(/\s+/g, ' ');
    const key = 'my-' + lbl.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (!ING[key]) {
      const c = CATS.find((x) => x[0] === cat);
      state.types = state.types || {};
      state.types[key] = { label: lbl, group: (c && c[2][0]) || 'Other' };
      applyTypes();
    }
    relinkRecipes();
    return key;
  }
  // Her recipes get another look after she names a new type: unplaced ingredients, and
  // ones that now match her more specific type ("peppermint vodka" moves from Vodka)
  function relinkRecipes() {
    state.custom.forEach((r) => r.ingredients.forEach((i) => { const k = guessKey(i.name); if (k && (!i.keys.length || k.startsWith('my-'))) i.keys = [k]; }));
  }

  // Guess the ingredient type from a product name. Word-boundary matches only,
  // so "Original" is never read as gin and "Ginger Beer" never counts as gin.
  const GUESS = [
    ['slivovitz|slivovic|ljivovica|plum brandy', 'plum-brandy'], ['gew[uü]rz|traminac', 'gewurztraminer'], ['apricot nectar', 'apricot-nectar'],
    ['white grape juice', 'white-grape-juice'], ['(?:tart|sour) cherry juice', 'tart-cherry-juice'], ['lychees?\\b(?! liqueur)', 'lychees'], ['rose ?water', 'rose-water'],
    ['black tea', 'black-tea'], ['plum (?:jam|preserves|butter)', 'plum-jam'], ['fresh rosemary|rosemary sprig', 'rosemary'],
    ['kahl[uú]a|coffee liqueur', 'coffee-liqueur'], ['chambord|raspberry liqueur', 'raspberry-liqueur'], ['ginger beer', 'ginger-beer'],
    ['ginger ale', 'ginger-ale'], ['hard seltzer|white claw|truly|high noon', 'hard-seltzer'], ['\\bcider\\b', 'cider'], ['\\b(beer|lager|ipa|stout|porter|pilsner|modelo|corona|michelob|heineken|stella)\\b', 'beer'],
    ['\\bolives?\\b', 'olives'], ['maraschino cherr|cocktail cherr|luxardo cherr', 'cherries'], ['tonic', 'tonic'], ['club soda|soda water|seltzer', 'club-soda'], ['grapefruit soda|squirt|jarritos toronja', 'grapefruit-soda'],
    ['\\bcola\\b|coca-cola|coke|pepsi', 'cola'], ['lime juice', 'lime-juice'], ['lemon juice', 'lemon-juice'], ['pineapple juice', 'pineapple-juice'],
    ['white cranberry', null], ['cranberry', 'cranberry-juice'], ['orgeat', 'orgeat'], ['honey syrup', 'honey-syrup'], ['strawberry syrup', 'strawberry-syrup'],
    ['grenadine', 'grenadine'], ['simple syrup', 'simple-syrup'], ['peach pur', 'peach-puree'], ['orange bitters', 'orange-bitters'], ['angostura', 'angostura'],
    ['olive brine|olive juice', 'olive-brine'], ['heavy cream|whipping cream', 'heavy-cream'], ['espresso', 'espresso'],
    ['prosecco|champagne|cava|cr[ée]mant|sparkling wine|brut', 'sparkling-wine'], ['sauvignon blanc|pinot grigio|dry white', 'dry-white-wine'],
    ['sweet vermouth|rosso', 'sweet-vermouth'], ['dry vermouth|extra dry', 'dry-vermouth'], ['campari', 'campari'],
    ['cointreau|triple sec|grand marnier|orange liqueur', 'triple-sec'], ['chocolate liqueur|cr[eè]me de cacao|godiva', 'chocolate-liqueur'],
    ['lillet', 'lillet-blanc'], ['cherry heering|cherry liqueur', 'cherry-liqueur'], ['b[ée]n[ée]dictine', 'benedictine'], ['maraschino', 'maraschino'],
    ['violette', 'creme-de-violette'], ['amaretto|disaronno', 'amaretto'], ['galliano', 'galliano'], ['cura[cç]ao', 'blue-curacao'], ['limoncello', 'limoncello'],
    ['cassis', 'creme-de-cassis'], ['absinthe', 'absinthe'], ['cognac|brandy|hennessy|r[ée]my', 'cognac'], ['tequila|blanco|silver', 'tequila'],
    ['bourbon', 'bourbon'], ['\\brye\\b', 'rye'], ['dark rum|black rum|gosling|myers', 'dark-rum'], ['gold rum|amber rum', 'gold-rum'],
    ['white rum|light rum|silver rum|superior', 'white-rum'], ['\\brum\\b', 'white-rum'], ['\\bgin\\b', 'gin'], ['vodka', 'vodka'],
  ];
  function guessKey(name) {
    const n = ` ${(name || '').toLowerCase()} `;
    // Her own types come first, since they are more specific ("Peppermint Vodka" before "Vodka")
    const own = Object.entries(state.types || {}).map(([k, v]) => [k, v.label.toLowerCase().split(/\s+/).filter((w) => w.length > 1)])
      .filter(([, ws]) => ws.length && ws.every((w) => n.includes(w))).sort((a, b) => b[1].length - a[1].length)[0];
    if (own) return own[0];
    for (const [pat, key] of GUESS) if (new RegExp(pat.startsWith('\\b') ? pat : `\\b(?:${pat})`).test(n)) return key;
    return '';
  }

  function editBottle(b, prefill) {
    const isNew = !b;
    const d = b || Object.assign({ id: uid(), name: '', key: '', level: 'full', barcode: '', size: '', brand: '' }, prefill || {});
    if (isNew && !d.key) d.key = guessKey(d.name);
    openSheet(`
      <h2>${isNew ? 'Add a bottle' : 'Edit bottle'}</h2>
      ${d.barcode ? `<p class="hint">Barcode ${esc(d.barcode)}</p>` : ''}
      ${isNew && !d.name ? `<button class="btn block" id="bLabel">📷 Fill in from a photo of the label</button><input type="file" id="bLabelIn" accept="image/*" capture="environment" hidden><p class="hint" id="scanMsg"></p>` : ''}
      <label class="field">Name<input id="bName" value="${esc(d.name)}" placeholder="e.g. Tanqueray London Dry Gin" autocomplete="off"></label>
      <label class="field">Category<select id="bCat">${CATS.map(([k, t]) => `<option value="${k}" ${k === catOf(d) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
      <label class="field">What is it? Pick from the list or type your own, like Peppermint Vodka. Recipes use this to find the bottle.<input id="bKey" list="typeList" value="${esc(d.key ? label(d.key) : '')}" placeholder="e.g. Gin, or leave blank" autocomplete="off">${typeList()}</label>
      <label class="field">Size (optional)<input id="bSize" value="${esc(d.size)}" placeholder="750ml"></label>
      <div class="field">How many bottles<div class="qty big" role="group" aria-label="Number of bottles"><button type="button" id="bQm" aria-label="One fewer">−</button><input id="bQty" type="number" inputmode="numeric" min="1" value="${d.qty || 1}"><button type="button" id="bQp" aria-label="One more">+</button></div></div>
      <div class="btn-row"><button class="btn primary" id="bSave">${isNew ? 'Add to My Bar' : 'Save'}</button>
      ${isNew ? '' : '<button class="btn danger" id="bDel">Remove</button>'}</div>`);
    const body = $('#sheetBody');
    const nameIn = $('#bName', body), keyIn = $('#bKey', body);
    const catIn = $('#bCat', body);
    const bl = $('#bLabel', body);
    if (bl) { bl.onclick = () => $('#bLabelIn', body).click(); $('#bLabelIn', body).addEventListener('change', (e) => { const f = e.target.files[0]; if (f) { scanMode = 'bar'; scanLabel(f, { barcode: d.barcode, size: $('#bSize', body).value.trim() }); } }); }
    const curKey = () => { const k = keyFromText(keyIn.value); return k === '__new' ? '' : k; };
    const syncCat = () => { if (!catIn.dataset.touched) catIn.value = catOf({ name: nameIn.value, key: curKey() }); };
    nameIn.addEventListener('input', () => { if (isNew && !keyIn.dataset.touched) { const g = guessKey(nameIn.value); keyIn.value = g ? label(g) : ''; } if (!(prefill && prefill.cat)) syncCat(); });
    keyIn.addEventListener('input', () => { keyIn.dataset.touched = '1'; syncCat(); });
    catIn.addEventListener('change', () => { catIn.dataset.touched = '1'; });
    if (prefill && prefill.cat) catIn.dataset.touched = '1';
    if (isNew && !d.name) setTimeout(() => nameIn.focus(), 250);
    const qIn = $('#bQty', body);
    $('#bQm', body).onclick = () => { qIn.value = Math.max(1, (parseInt(qIn.value, 10) || 1) - 1); };
    $('#bQp', body).onclick = () => { qIn.value = (parseInt(qIn.value, 10) || 1) + 1; };
    $('#bSave', body).onclick = () => {
      d.name = nameIn.value.trim(); d.size = $('#bSize', body).value.trim();
      if (!d.name) { toast('Give it a name'); return; }
      d.key = keyFromText(keyIn.value) || null;
      if (d.key === '__new') d.key = addType(keyIn.value, catIn.value);
      d.qty = Math.max(1, parseInt(qIn.value, 10) || 1); if (d.qty === 1) delete d.qty;
      // Keep the category only when it differs from what the type implies
      const auto = catOf({ name: d.name, key: d.key }); if (catIn.value !== auto) d.cat = catIn.value; else delete d.cat;
      if (!d.name) { toast('Give it a name'); return; }
      if (isNew) { d.added = new Date().toISOString().slice(0, 10); state.bottles.push(d); }
      if (d.barcode) state.learned[d.barcode] = { name: d.name, key: d.key, size: d.size };
      save(); closeSheet(); render(); toast(isNew ? `${d.name} added` : 'Saved');
    };
    const del = $('#bDel', body);
    if (del) del.onclick = () => { if (confirm(`Remove ${d.name} from your bar?`)) { state.bottles = state.bottles.filter((x) => x.id !== d.id); save(); closeSheet(); render(); } };
  }

  // ── Scanning ─────────────────────────────────────────────────────────
  // Only accept a code when its check digit is valid. A wrong check digit was the
  // usual cause of the old app "finding" the wrong product.
  function validCode(code) {
    if (!/^\d+$/.test(code)) return /^[A-Z0-9]{8,14}$/i.test(code); // Amazon-style codes (e.g. X002U45087)
    if (![8, 12, 13, 14].includes(code.length)) return false;
    const digits = code.split('').map(Number);
    const check = digits.pop();
    let sum = 0;
    digits.reverse().forEach((d, i) => { sum += d * (i % 2 === 0 ? 3 : 1); });
    return (10 - (sum % 10)) % 10 === check;
  }
  function codeVariants(code) {
    const v = new Set([code]);
    if (code.length === 12) v.add('0' + code);
    if (code.length === 13 && code[0] === '0') v.add(code.slice(1));
    return [...v];
  }

  let stream = null, scanTimer = null;
  function stopCamera() {
    clearInterval(scanTimer); scanTimer = null;
    if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
  }

  let scanMode = 'bar';
  function openScanner(mode) {
    scanMode = mode === 'wine' ? 'wine' : 'bar';
    openSheet(`
      <h2>${scanMode === 'wine' ? 'Scan a wine' : 'Scan a bottle'}</h2>
      <label class="field">Barcode scanner or type the number<input id="codeIn" inputmode="numeric" autocomplete="off" placeholder="Scan now, or type digits and press Enter"></label>
      <div class="btn-row"><button class="btn primary" id="camBtn">Use phone camera</button><button class="btn" id="labelScan">📷 Photo of the label</button><button class="btn" id="photoScan">Photo of the barcode</button><button class="btn" id="nameBtn">No barcode? Add by name</button></div>
      <input type="file" id="scanFile" accept="image/*" capture="environment" hidden>
      <input type="file" id="labelFile" accept="image/*" capture="environment" hidden>
      <div id="camArea"></div>
      <p class="hint" id="scanMsg"></p>`, stopCamera);
    const body = $('#sheetBody');
    const codeIn = $('#codeIn', body);
    setTimeout(() => codeIn.focus(), 250);
    codeIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); handleCode(codeIn.value.trim()); } });
    $('#camBtn', body).onclick = startCamera;
    $('#photoScan', body).onclick = () => { stopCamera(); $('#camArea').innerHTML = ''; $('#scanFile', body).click(); };
    $('#labelScan', body).onclick = () => { stopCamera(); $('#camArea').innerHTML = ''; $('#labelFile', body).click(); };
    $('#labelFile', body).addEventListener('change', (e) => { if (e.target.files[0]) scanLabel(e.target.files[0]); e.target.value = ''; });
    $('#scanFile', body).addEventListener('change', (e) => { if (e.target.files[0]) scanPhoto(e.target.files[0]); e.target.value = ''; });
    $('#nameBtn', body).onclick = () => { stopCamera(); (scanMode === 'wine' ? editWine : editBottle)(null); };
  }

  async function startCamera() {
    const area = $('#camArea'), msg = $('#scanMsg');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { msg.textContent = 'This browser cannot open the camera. Type the number instead.'; return; }
    area.innerHTML = '<div class="scanbox"><video playsinline muted></video><div class="aim"></div></div>';
    const video = $('video', area);
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } });
    } catch (e) { msg.textContent = 'Camera permission was not given. Type the number instead.'; area.innerHTML = ''; return; }
    video.srcObject = stream;
    try { await video.play(); } catch (e) { /* iPhone may need a tap; the stream still runs */ }
    msg.textContent = 'Hold the barcode inside the gold box, about 6 inches away. Not working? Tap Photo of the barcode.';

    // Android has a built-in barcode reader, but on some phones it is missing or
    // reads nothing. iPhone has none. So the ZXing-C++ reader (vendor/) always runs too.
    let native = null, zx = null;
    if ('BarcodeDetector' in window && !window.BarcodeDetector.__poly) {
      try {
        const have = window.BarcodeDetector.getSupportedFormats ? await window.BarcodeDetector.getSupportedFormats() : BAR_FORMATS;
        const formats = BAR_FORMATS.filter((f) => have.includes(f));
        if (formats.length) native = new window.BarcodeDetector({ formats });
      } catch (e) { native = null; }
    }
    try { zx = await barcodeReader(); } catch (e) { if (!native) { msg.textContent = 'Could not load the scanner. Tap Photo of the barcode, or type the number.'; return; } }
    const detect = async () => {
      if (!video.videoWidth) return null;
      if (native) { try { const r = await native.detect(video); if (r[0] && r[0].rawValue) return r[0].rawValue; } catch (e) { /* fall through */ } }
      return zx ? zx(video) : null;
    };
    // Store barcodes carry a check digit, so one good read is enough.
    // Other codes must read the same twice in a row.
    let last = null, busy = false;
    scanTimer = setInterval(async () => {
      if (busy || !stream) return; busy = true;
      try {
        const code = await detect();
        if (code && validCode(code)) {
          if (/^\d+$/.test(code) || code === last) { stopCamera(); area.innerHTML = ''; handleCode(code); }
          last = code;
        }
      } catch (e) { /* keep trying */ }
      busy = false;
    }, 200);
  }

  // Returns a function that reads a barcode from a video, canvas or picture, or null if none.
  // Uses ZXing-C++ compiled to WebAssembly (vendor/), which reads tilted and blurry codes.
  const BAR_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'];
  let readerP = null;
  function barcodeReader() {
    if (!readerP) readerP = loadScript('vendor/barcode-detector.js').then(async () => {
      const A = window.BarcodeDetectionAPI;
      const wasm = new URL('vendor/zxing_reader.wasm', location.href).href;
      A.setZXingModuleOverrides({ locateFile: (path, prefix) => (path.endsWith('.wasm') ? wasm : prefix + path) });
      const det = new A.BarcodeDetector({ formats: BAR_FORMATS });
      await det.detect(new ImageData(8, 8)).catch(() => {}); // load the reader now
      return async (src) => { try { const r = await det.detect(src); return (r[0] && r[0].rawValue) || null; } catch (e) { return null; } };
    }).catch((e) => { readerP = null; throw e; });
    return readerP;
  }
  // ── Reading a bottle from a photo of its label ──────────────────────
  const BRANDS = ['Empress 1908', 'Sipsmith', 'Monkey 47', 'Plymouth', 'Bombay Sapphire', "Ford's", "Uncle Val's", 'Malfy', 'Drumshanbo', 'Citadelle', "Nolet's", 'Brockmans', 'Bols', 'Lucas Bols', 'Ron Zacapa', 'Zacapa', 'Flor de Caña', 'Havana Club', 'Goslings', 'Myers', 'Sailor Jerry', 'Cruzan', 'Casa Noble', 'Cazadores', 'Olmeca', 'El Jimador', 'Avión', 'Codigo 1530', 'Maestro Dobel', 'Volcán', 'Fortaleza', 'Siete Leguas', 'Ocho', 'Mezcal Vago', 'Ilegal', 'Montelobos', "Blanton's", 'Weller', 'Pappy', 'Old Forester', 'Heaven Hill', 'Larceny', 'Michter', 'Rittenhouse', 'Sazerac', 'High West', 'Whistlepig', 'Redbreast', 'Writers Tears', 'Glenmorangie', 'Oban', 'Talisker', 'Ardbeg', 'Chivas Regal', 'Suntory', 'Toki', 'Hibiki', 'Nikka', 'Yamazaki', 'Hakushu', 'Cîroc', 'Ciroc', 'Stolichnaya', 'Stoli', 'Chopin', 'Reyka', 'Skyy', 'Pinnacle', 'Western Son', 'Dripping Springs', 'Garrison Brothers', 'Balcones', 'Still Austin', 'Treaty Oak', 'Hanson', 'Chatham', 'Rumple Minze', 'Goldschläger', 'Drambuie', 'Galliano', 'Amaretto', 'Pama', 'Pimm', 'Fernet', 'Branca', 'Montenegro', 'Averna', 'Cynar', 'Suze', 'Pernod', 'Ricard', 'Absente', 'St. George', 'Giffard', 'Rothman', 'Mr Black', 'Tia Maria', 'Ole Smoky', 'Screwball', 'Skrewball', "Tito's", 'Smirnoff', 'Absolut', 'Grey Goose', 'Ketel One', 'Belvedere', 'Deep Eddy', 'Svedka', 'New Amsterdam', 'Bacardi', 'Captain Morgan', 'Malibu', 'Kraken', 'Mount Gay', 'Appleton', 'Plantation', 'Diplomatico', 'Tanqueray', 'Bombay', "Hendrick's", 'Beefeater', "Gordon's", 'Aviation', 'Roku', 'The Botanist', 'Patrón', 'Patron', 'Don Julio', 'Casamigos', 'Espolòn', 'Espolon', 'Jose Cuervo', 'Hornitos', 'Sauza', 'Herradura', 'Milagro', 'Teremana', 'Lalo', 'Clase Azul', '1800', 'Del Maguey', "Jack Daniel's", 'Jim Beam', "Maker's Mark", 'Bulleit', 'Woodford Reserve', 'Buffalo Trace', 'Wild Turkey', 'Four Roses', 'Knob Creek', 'Basil Hayden', "Angel's Envy", 'Eagle Rare', 'Elijah Craig', 'Evan Williams', 'Crown Royal', 'Jameson', 'Tullamore', 'Bushmills', 'Johnnie Walker', 'Glenlivet', 'Glenfiddich', 'Macallan', 'Balvenie', 'Lagavulin', 'Laphroaig', 'Monkey Shoulder', 'Dewar', 'Hennessy', 'Rémy Martin', 'Remy Martin', 'Courvoisier', 'Martell', 'Kahlúa', 'Kahlua', 'Baileys', 'Cointreau', 'Grand Marnier', 'Aperol', 'Campari', 'Fireball', 'Disaronno', 'Chambord', 'St-Germain', 'St Germain', 'Frangelico', 'Luxardo', 'Chartreuse', 'Bénédictine', 'Jägermeister', 'Jagermeister', 'Midori', 'DeKuyper', 'Hiram Walker', 'Martini & Rossi', 'Dolin', 'Carpano', 'Cinzano', 'Lillet', 'Angostura', "Peychaud's", 'Fee Brothers', 'Licor 43', 'Tuaca', 'Southern Comfort', "Rose's", 'Monin', 'Fever-Tree', 'Q Mixers', 'Schweppes', 'Canada Dry', 'Topo Chico', 'Mr & Mrs T', 'Filthy', 'Kirkland', "Trader Joe's"];
  const LABEL_NOISE = /\b(\d+(\.\d+)?\s?(ml|l|cl|oz|liters?|litre)|alc|vol|proof|abv|%|distilled|bottled|produced|product of|imported|government|warning|surgeon|pregnan|machinery|health|contains|sulfites|www|\.com|inc|llc|co\.|est\.?|since|ky|tx|usa|u\.s\.a|aged|years?|batch|lot)\b/i;
  function editDist(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }
  const STATES = /^(alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|georgia|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new|hampshire|jersey|mexico|york|carolina|dakota|ohio|oklahoma|oregon|pennsylvania|rhode|island|tennessee|texas|utah|vermont|virginia|washington|west|wisconsin|wyoming|scotland|ireland|france|italy|jalisco|kentucky|usa|america|american)$/i;
  const TYPE_WORDS = ['vodka', 'gin', 'rum', 'tequila', 'mezcal', 'whiskey', 'whisky', 'bourbon', 'rye', 'scotch', 'brandy', 'cognac', 'liqueur', 'cassis', 'amaretto', 'vermouth', 'bitters', 'schnapps', 'aperitif', 'aperitivo', 'amaro', 'absinthe', 'triple sec', 'limoncello', 'sambuca', 'curaçao', 'curacao', 'cream', 'cordial', 'sherry', 'port', 'syrup', 'tonic', 'mixer'];
  // lines: [{ text, h }] where h is the letter height, so the big words on a label win.
  function parseLabel(lines) {
    const text = lines.map((l) => l.text).join('\n');
    const flat = text.replace(/\s+/g, ' ');
    const low = flat.toLowerCase();
    // Only trust the usual bottle sizes, since small print often misreads
    const sz = flat.match(/(\d+(?:\.\d+)?)\s?(ml|l|liter|litre)\b/i);
    let size = '';
    if (sz) {
      const v = sz[1].replace(/^175$/, '1.75').replace(/^15$/, '1.5');
      if (/ml/i.test(sz[2])) size = ['200', '375', '700', '750', '1000'].includes(v) ? `${v}ml` : '';
      else size = ['1', '1.5', '1.75', '3'].includes(v) ? `${v}L` : '';
    }
    // 1. A bottle this phone or the Mac app already knows
    const known = Object.values(KNOWN_BARCODES).concat(Object.values(state.learned || {}), state.bottles);
    const words = new Set(low.match(/[a-zà-ÿ0-9']{3,}/g) || []);
    let best = null, bestScore = 0;
    for (const k of known) {
      const kw = (k.name || '').toLowerCase().match(/[a-zà-ÿ0-9']{3,}/g) || [];
      if (kw.length < 2) continue;
      const score = kw.filter((w) => words.has(w)).length / kw.length;
      if (score > bestScore) { bestScore = score; best = k; }
    }
    if (best && bestScore >= 0.6) return { name: best.name, key: best.key || guessKey(best.name), size: size || best.size || '', sure: true };
    // 2. Otherwise build a name. Brand names are matched loosely, since fancy fonts lose letters.
    const toks = (text.match(/[A-Za-zÀ-ÿ0-9'&]+/g) || []);
    let brand = null;
    const tokLow = toks.map((x) => x.toLowerCase().replace(/[^a-zà-ÿ0-9]/g, ''));
    const tokMatch = (bw) => tokLow.some((w) => w === bw || (w.length >= 4 && bw.length >= 5 && editDist(w, bw) <= Math.floor(bw.length / 4)) || (w.length >= 5 && bw.length >= 6 && bw.includes(w)));
    for (const b of BRANDS) {
      const bws = b.toLowerCase().split(' ').map((w) => w.replace(/[^a-zà-ÿ0-9]/g, '')).filter((w) => w.length >= 3 && /[a-zà-ÿ]/.test(w));
      if (!bws.length || bws[0].length < 4) { if (low.includes(b.toLowerCase())) { brand = b; break; } continue; }
      // Every word of a brand must show up, so "Mount Defiance" never reads as "Mount Gay"
      if (bws.every(tokMatch)) { brand = b; break; }
    }
    // Small makers print "Name Distillery" on the label
    // (small print often misreads "Distillery", so match it loosely)
    const isMaker = (w) => /^(distill|distilling|winery|brewing|brewery|spirits)/i.test(w) || (/^di/i.test(w) && w.length >= 5 && editDist(w.toLowerCase(), 'distillery') <= 5);
    if (!brand) {
      for (const l of lines) {
        const ws = l.text.split(/\s+/), k = ws.findIndex((w, j) => j >= 1 && isMaker(w));
        if (k >= 1) { brand = ws.slice(Math.max(0, k - 3), k).filter((w) => /^[A-Za-z'.]{2,}$/.test(w)).map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(' '); if (brand) break; }
      }
    }
    const brandWords = brand ? brand.toLowerCase().split(' ') : [];
    const isBrandish = (w) => brandWords.some((b) => b === w || (w.length >= 4 && (b.includes(w) || editDist(w, b) <= Math.floor(b.length / 4))));
    // Keep label words that are not fine print, places, or the brand again
    const cand = lines.filter((l) => l.text.length >= 3 && !LABEL_NOISE.test(l.text) && !l.text.split(/\s+/).some(isMaker))
      .map((l, i) => ({ i, h: l.h, words: l.text.split(/\s+/).filter((w) => !/,$/.test(w)).map((w) => w.replace(/[^A-Za-zÀ-ÿ0-9'&-]/g, '')).filter((w) => w.length >= 3 && /[A-Za-zÀ-ÿ]{3}/.test(w) && !STATES.test(w) && !isBrandish(w.toLowerCase())) }))
      .filter((l) => l.words.length);
    const big = cand.slice().sort((x, y) => y.h - x.h).slice(0, 2).sort((x, y) => x.i - y.i);
    let ws = brand ? brand.split(' ') : [];
    big.forEach((l) => ws.push(...l.words));
    // Add the kind of drink if the label shows it and it isn't in the name yet
    const type = TYPE_WORDS.find((t) => t.length > 3 ? toks.some((x) => { const w = x.toLowerCase(); return w === t || (w.length >= 4 && t.startsWith(w)) || (w.length >= 5 && editDist(w, t) <= 1); }) : new RegExp(`\\b${t}\\b`).test(low));
    if (type && !ws.some((w) => w.toLowerCase().startsWith(type.slice(0, 4)))) ws.push(type);
    // Fix words cut short, like CASS for Cassis
    ws = ws.map((w) => { const t = TYPE_WORDS.find((t) => t.length > 4 && w.length >= 4 && t.startsWith(w.toLowerCase())); return t || w; });
    let name = ws.filter((w, i, a) => a.findIndex((x) => x.toLowerCase() === w.toLowerCase()) === i).slice(0, 6).join(' ');
    name = name.split(' ').map((w) => (brand && brand.split(' ').includes(w) ? w : w[0].toUpperCase() + w.slice(1).toLowerCase())).join(' ');
    return { name, key: guessKey(name) || guessKey(flat), size, sure: false };
  }
  // Labels sit on colored, shiny bottles, so read a gray copy and a high-contrast copy.
  function labelCanvas(img, mode) {
    const c = document.createElement('canvas');
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const W = c.width = Math.round(img.naturalWidth * k), H = c.height = Math.round(img.naturalHeight * k);
    const x = c.getContext('2d'); x.drawImage(img, 0, 0, W, H);
    const id = x.getImageData(0, 0, W, H), a = id.data, g = new Float32Array(W * H);
    for (let i = 0; i < g.length; i++) g[i] = 0.299 * a[i * 4] + 0.587 * a[i * 4 + 1] + 0.114 * a[i * 4 + 2];
    if (mode === 'contrast') {
      const I = new Float64Array((W + 1) * (H + 1));
      for (let y = 0; y < H; y++) { let rs = 0; for (let j = 0; j < W; j++) { rs += g[y * W + j]; I[(y + 1) * (W + 1) + j + 1] = I[y * (W + 1) + j + 1] + rs; } }
      const r = Math.round(W / 16), out = new Float32Array(g.length);
      for (let y = 0; y < H; y++) for (let j = 0; j < W; j++) {
        const x0 = Math.max(0, j - r), x1 = Math.min(W, j + r), y0 = Math.max(0, y - r), y1 = Math.min(H, y + r);
        const m = (I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0]) / ((x1 - x0) * (y1 - y0));
        out[y * W + j] = g[y * W + j] < m - 12 ? 0 : 255;
      }
      g.set(out);
    }
    for (let i = 0; i < g.length; i++) { a[i * 4] = a[i * 4 + 1] = a[i * 4 + 2] = g[i]; }
    x.putImageData(id, 0, 0);
    return c;
  }
  async function readLabel(file, onMsg) {
    const T = await loadOcr();
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
    const abs = (p) => new URL(p, location.href).href;
    let pass = 0;
    const w = await T.createWorker('eng', 1, { workerPath: abs('ocr/worker.min.js'), corePath: abs('ocr/'), langPath: abs('ocr/'),
      logger: (m) => { if (m.status === 'recognizing text') onMsg(Math.round((pass + m.progress) * 50)); } });
    const lines = [], seen = new Set();
    try {
      for (const mode of ['gray', 'contrast']) {
        const r = await w.recognize(labelCanvas(img, mode));
        for (const l of r.data.lines || []) {
          const good = l.words.filter((x) => x.confidence >= 60 && /[A-Za-z0-9]/.test(x.text));
          const t = good.map((x) => x.text).join(' ').trim();
          if (!t || seen.has(t.toLowerCase())) continue;
          seen.add(t.toLowerCase());
          lines.push({ text: t, h: Math.max(...good.map((x) => x.bbox.y1 - x.bbox.y0)) });
        }
        pass++;
      }
    } finally { w.terminate(); URL.revokeObjectURL(img.src); }
    return lines;
  }
  async function scanLabel(file, prefill) {
    const msg = $('#scanMsg') || { set textContent(t) { toast(t); } };
    msg.textContent = 'Reading the label… The first time takes a little longer.';
    try {
      const lines = await readLabel(file, (n) => { msg.textContent = `Reading the label… ${n}%`; });
      const p = parseLabel(lines);
      if (!p.name) { msg.textContent = 'Could not read the label. Try again in good light with the label filling the picture, or type the name.'; return; }
      const have = !prefill && scanMode === 'bar' && state.bottles.find((b) => b.name.toLowerCase() === p.name.toLowerCase());
      if (have && addMore(have)) return;
      const base = Object.assign({}, prefill || {});
      if (scanMode === 'wine') editWine(null, Object.assign(base, { name: p.name, type: guessWineType(lines.map((l) => l.text).join(' ')) }));
      else editBottle(null, Object.assign(base, { name: p.name, key: p.key, size: p.size || base.size || '' }));
      toast(p.sure ? 'Found it. Check and save.' : 'Check the name and fix anything it misread');
    } catch (e) { msg.textContent = 'The label reader could not load. Check your connection, or type the name.'; }
  }

  // Backup plan: read the barcode from a photo taken with the regular camera app.
  async function scanPhoto(file) {
    const msg = $('#scanMsg');
    msg.textContent = 'Reading the photo…';
    try {
      const zx = await barcodeReader();
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
      const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
      const W = img.naturalWidth, H = img.naturalHeight;
      // Try the whole photo, then the middle, then each half, in case the barcode is small
      const crops = [[0, 0, W, H], [W * 0.2, H * 0.2, W * 0.6, H * 0.6], [0, 0, W, H / 2], [0, H / 2, W, H / 2], [0, 0, W / 2, H], [W / 2, 0, W / 2, H]];
      let code = null;
      for (const [x, y, w, h] of crops) {
        const k = Math.min(1, 2000 / Math.max(w, h));
        canvas.width = Math.round(w * k); canvas.height = Math.round(h * k);
        ctx.drawImage(img, x, y, w, h, 0, 0, canvas.width, canvas.height);
        code = await zx(canvas);
        if (code && validCode(code)) break;
        code = null;
      }
      URL.revokeObjectURL(img.src);
      if (code) { msg.textContent = ''; handleCode(code); }
      else msg.textContent = 'Could not find a barcode in that photo. Hold the phone 4 to 6 inches away so the barcode is sharp and fills about half the picture, and try again.';
    } catch (e) { msg.textContent = 'Could not read that photo. Type the number instead.'; }
  }


  function loadScript(src) {
    return new Promise((res, rej) => {
      if (document.querySelector(`script[src="${src}"][data-ok]`)) return res();
      const s = document.createElement('script'); s.src = src;
      s.onload = () => { s.dataset.ok = '1'; res(); };
      s.onerror = () => { s.remove(); rej(new Error('load ' + src)); };
      document.head.appendChild(s);
    });
  }

  // A bottle already in the bar: ask how many more instead of adding a copy
  function addMore(b) {
    const q = b.qty || 1;
    const ans = prompt(`${b.name} is already in your bar (${q} bottle${q > 1 ? 's' : ''}). How many more are you adding?`, '1');
    const n = parseInt(ans, 10);
    if (!n || n < 1) return false;
    b.qty = q + n; delete b.noShop; save(); closeSheet(); render(); toast(`${b.name}: ${b.qty} bottles`);
    return true;
  }
  async function handleCode(raw) {
    const code = (raw || '').replace(/\s/g, '');
    const msg = $('#scanMsg');
    if (!code) return;
    if (!validCode(code)) { if (msg) msg.textContent = `“${code}” did not read cleanly. Scan it again.`; const ci = $('#codeIn'); if (ci) { ci.value = ''; ci.focus(); } return; }
    if (scanMode === 'wine') {
      const w = state.wines.find((x) => codeVariants(code).includes(x.barcode));
      if (w) { if (confirm(`${w.name} is already listed. Add one more bottle?`)) { w.wish = false; w.count = (w.count || 0) + 1; save(); closeSheet(); render(); toast(`${w.count} bottles of ${w.name}`); } return; }
    }
    const existing = scanMode === 'bar' && state.bottles.find((b) => codeVariants(code).includes(b.barcode));
    if (existing) { addMore(existing); return; }
    for (const c of codeVariants(code)) {
      const hit = state.learned[c] || KNOWN_BARCODES[c];
      if (hit) {
        if (scanMode === 'wine') editWine(null, { barcode: code, name: hit.name, type: hit.type || '' });
        else editBottle(null, { barcode: code, name: hit.name, key: hit.key || '', size: hit.size || '' });
        return;
      }
    }
    if (msg) msg.textContent = 'Looking it up…';
    const found = await lookupOnline(code);
    if (scanMode === 'wine') editWine(null, { barcode: code, name: (found && found.name) || '' });
    else editBottle(null, Object.assign({ barcode: code }, found || {}));
    if (!found) toast('Not found online. Type the name once and it will be remembered.');
  }

  async function lookupOnline(code) {
    const tries = [
      async () => {
        const r = await fetchTimeout(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,brands,quantity`);
        const j = await r.json();
        if (j.status === 1 && j.product && j.product.product_name) return { name: [j.product.brands, j.product.product_name].filter(Boolean).join(' ').trim(), size: j.product.quantity || '' };
      },
      async () => {
        const r = await fetchTimeout(`https://api.upcitemdb.com/prod/trial/lookup?upc=${code}`);
        const j = await r.json();
        if (j.items && j.items[0] && j.items[0].title) return { name: j.items[0].title, size: j.items[0].size || '' };
      },
    ];
    for (const t of tries) { try { const x = await t(); if (x) return x; } catch (e) { /* next source */ } }
    return null;
  }
  function fetchTimeout(url, ms = 6000) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
    return fetch(url, { signal: ctl.signal }).finally(() => clearTimeout(t));
  }

  // ── Menu tab ─────────────────────────────────────────────────────────
  function guestLine(r) {
    if (state.menu.notes[r.id]) return state.menu.notes[r.id];
    if (r.guest) return r.guest;
    const parts = r.ingredients.filter((i) => !i.optional && i.keys.length && !PANTRY.has(i.keys[0]))
      .map((i) => i.name.replace(/\b(fresh|london dry|green)\b/gi, '').replace(/\s+/g, ' ').trim())
      .map((n) => (/^(Campari|Chambord|Cointreau|Lillet|Galliano|Angostura|DOM|Kahl)/.test(n) ? n : n.toLowerCase()));
    const uniq = [...new Set(parts)];
    const list = uniq.length > 1 ? uniq.slice(0, -1).join(', ') + ' and ' + uniq[uniq.length - 1] : (uniq[0] || '');
    const flute = /flute|wine/i.test(r.glass || '');
    const how = { shake: 'shaken', stir: 'stirred', build: flute ? '' : 'built over ice', muddle: 'muddled' }[(r.method || '').toLowerCase().split(/\s/)[0]] || '';
    const s = list ? list.charAt(0).toUpperCase() + list.slice(1) : r.name;
    return how ? `${s}, ${how}.` : `${s}.`;
  }
  // Drinks are listed in the order they're served: bubbles to start, then
  // cocktails, then stirred and strong, then after-dinner drinks. Mocktails go last.
  const SERVE = ['To start', 'Cocktails', 'Stirred & strong', 'After dinner', 'Zero proof'];
  function serveStep(r) {
    if (r.zeroProof) return 4;
    const c = (r.category || '').toLowerCase();
    if (c === 'sparkling') return 0;
    if (c === 'spirit-forward') return 2;
    if (c === 'dessert') return 3;
    return 1;
  }
  function menuRecipes() {
    return state.menu.ids.map(recipeById).filter(Boolean).map((r, i) => ({ r, i })).sort((a, b) => serveStep(a.r) - serveStep(b.r) || a.i - b.i).map((x) => x.r);
  }
  // Adds a heading wherever the serving step changes
  function withHeadings(items, row, head) {
    let last = -1;
    return items.map((r) => { const st = serveStep(r); const h = st !== last ? head(SERVE[st]) : ''; last = st; return h + row(r, !!h); }).join('');
  }

  function menuSwitch() {
    const on = (k) => ((ui.menuView || 'drinks') === k ? 'on' : '');
    return `<div class="seg" role="tablist"><button role="tab" class="${on('drinks')}" data-mview="drinks">Drinks</button><button role="tab" class="${on('dinner')}" data-mview="dinner">Dinner</button><button role="tab" class="${on('party')}" data-mview="party">Party</button></div>`;
  }
  // Drinks without alcohol she simply has on hand: tea, sodas, sparkling water
  const softList = () => (state.menu.soft || []).filter(Boolean);
  const SOFT_IDEAS = ['Iced tea', 'Hot tea', 'Coffee', 'Sparkling water', 'Lemonade'];
  const SOFT_WORDS = /soda|water|seltzer|tea\b|cola|coke|pepsi|sprite|lemonade|ginger (ale|beer)|tonic|la ?croix|bubly|topo chico|spindrift|perrier|pellegrino|kombucha|root beer|dr\.? pepper/i;
  function softBox() {
    const soft = softList(), have = new Set(soft.map((x) => x.toLowerCase()));
    const fromBar = state.bottles.filter((b) => catOf(b) === 'mixers' && SOFT_WORDS.test(b.name) && b.level !== 'out').map((b) => b.name);
    const ideas = [...new Set([...fromBar, ...SOFT_IDEAS])].filter((x) => !have.has(x.toLowerCase()));
    return `<h3>Also available, no alcohol</h3>
      <label class="field">Tea, sodas, sparkling water or anything else you have. One per line.<textarea id="mSoft" rows="3" placeholder="Iced tea&#10;Topo Chico Lime&#10;Coke Zero">${esc(soft.join('\n'))}</textarea></label>
      ${ideas.length ? `<div class="chips">${ideas.slice(0, 12).map((x) => `<button class="chip" data-soft="${esc(x)}">＋ ${esc(x)}</button>`).join('')}</div>` : ''}`;
  }
  function renderMenu(v) {
    if (ui.menuView === 'dinner') return renderDinner(v);
    if (ui.menuView === 'party') return renderParty(v);
    const items = menuRecipes();
    const soft = softList();
    const have = stockedKeys();
    v.innerHTML = `${menuSwitch()}
      <h2>Tonight’s menu</h2>
      <ol class="steps-list">
        <li>Tap <b>Choose drinks</b> and tick the ones you’ll offer.</li>
        <li>Edit what guests read under each drink, if you like.</li>
        <li>Tap <b>Guest link &amp; QR</b> so guests can open it on their phones, or <b>Print menu</b>.</li>
        <li>When a guest picks, tap that drink below to see your recipe.</li>
      </ol>
      <label class="field">Menu title<input id="mTitle" value="${esc(state.menu.title)}"></label>
      <label class="field">Phone number that gets drink orders (optional)<input id="mBarPhone" type="tel" value="${esc(state.menu.barPhone || '')}" placeholder="210 555 0123"></label>
      <p class="hint">Guests who tap a drink and then Text my pick send it here. Leave it blank and they pick who to send it to.</p>
      <button class="btn block" id="pick">Choose drinks (${items.length})</button>
      ${items.length || soft.length ? `<p class="hint">Drinks are listed in the order they’re served.</p><div>${withHeadings(items, (r) => {
        const c = check(r, have);
        return `<div class="menu-item"><button class="card" data-recipe="${esc(r.id)}"><div class="title">${esc(r.name)}</div>${c.ok ? '' : `<div class="miss">Need: ${esc(c.missing.map((m) => m.keys.length ? label(m.keys[0]) : m.name).join(', '))}</div>`}</button>
          <label class="field">What guests read<textarea data-note="${esc(r.id)}">${esc(guestLine(r))}</textarea></label></div>`;
      }, (h) => `<h3>${esc(h)}</h3>`)}</div>
      ${softBox()}
      <div class="btn-row"><button class="btn primary" id="shareMenu">Guest link &amp; QR</button><button class="btn" id="printMenu">Print menu</button></div>
      <button class="btn block" id="packBtn">🧳 Packing list for making these away from home</button>
      ${items.some((r) => photoURL[r.id]) ? `<label class="check"><input type="checkbox" id="printPhotos" ${state.menu.printPhotos ? 'checked' : ''}><span class="grow">Show drink photos on the printed menu</span></label>` : ''}
      <button class="btn small danger" id="clearMenu">Clear menu</button>` : `<div class="empty">No drinks on the menu yet.</div>${softBox()}`}`;
    $('#mTitle', v).addEventListener('change', (e) => { state.menu.title = e.target.value.trim() || 'Artemis Lounge'; save(); });
    $('#mBarPhone', v).addEventListener('input', (e) => { state.menu.barPhone = e.target.value.trim(); save(); });
    $('#pick', v).onclick = pickDrinks;
    v.querySelectorAll('[data-mview]').forEach((b) => b.addEventListener('click', () => { ui.menuView = b.dataset.mview; render(); }));
    v.querySelectorAll('[data-recipe]').forEach((b) => b.addEventListener('click', () => openRecipe(b.dataset.recipe)));
    v.querySelectorAll('[data-note]').forEach((t) => t.addEventListener('change', () => { state.menu.notes[t.dataset.note] = t.value.trim(); save(); }));
    const sb = $('#mSoft', v);
    const keepSoft = () => { state.menu.soft = sb.value.split('\n').map((x) => x.trim()).filter(Boolean); save(); };
    // Save as she types. Re-drawing the page here would swallow a tap on Print.
    sb.addEventListener('input', keepSoft);
    sb.addEventListener('change', () => { keepSoft(); if (!$('#printMenu', v) && state.menu.soft.length) render(); });
    v.querySelectorAll('[data-soft]').forEach((c) => c.addEventListener('click', () => {
      sb.value = [...sb.value.split('\n').map((x) => x.trim()).filter(Boolean), c.dataset.soft].join('\n'); keepSoft(); render();
    }));
    if (items.length || soft.length) {
      $('#shareMenu', v).onclick = shareMenu;
      $('#printMenu', v).onclick = printMenu;
      $('#packBtn', v).onclick = () => openPacking();
      const pp = $('#printPhotos', v); if (pp) pp.onchange = () => { state.menu.printPhotos = pp.checked; save(); };
      $('#clearMenu', v).onclick = () => { if (confirm('Clear the menu?')) { state.menu.ids = []; state.menu.soft = []; save(); render(); } };
    }
  }

  // ── Packing list ─────────────────────────────────────────────────────
  // Everything to bring to make tonight's menu somewhere else: bottles with
  // how much is needed, fresh items, garnishes, bar tools and glasses.
  const ML_PER_OZ = 29.57;
  function ozOf(amt) {
    const t = (amt || '').trim();
    let m = t.match(/^([\d.]*[½¼¾⅓⅔⅛]?)\s*(oz|cups?)\b/i);
    if (m) { const a = num(m[1]); return isNaN(a) ? 0 : a * (/cup/i.test(m[2]) ? 8 : 1); }
    m = t.match(/(\d+)\s*ml/i);
    return m ? parseInt(m[1], 10) / ML_PER_OZ : 0;
  }
  function bottleSize(b) {
    const m = (b && b.size || '').match(/([\d.]+)\s*(ml|l|oz)\b/i);
    if (!m) return 25.4;
    const v = parseFloat(m[1]);
    return /^l$/i.test(m[2]) ? v * 1000 / ML_PER_OZ : /ml/i.test(m[2]) ? v / ML_PER_OZ : v;
  }
  const LEVEL_SHARE = { full: 1, three: 0.75, half: 0.5, low: 0.25, out: 0 };
  function packingList(n, recipes = menuRecipes()) {
    const need = new Map(); // key or name -> { label, oz, other, opt, key }
    recipes.forEach((r) => r.ingredients.forEach((i) => {
      const id = i.keys[0] || 'n:' + i.name.toLowerCase();
      const e = need.get(id) || { label: i.keys[0] ? label(i.keys[0]) : i.name, key: i.keys[0], oz: 0, other: new Set(), opt: true, drinks: new Set() };
      const oz = ozOf(i.amt) * n;
      if (oz) e.oz += oz; else if (i.amt) e.other.add(/^top$/i.test(i.amt) ? 'to top each drink' : `${scaleAmt(i.amt, n)} for ${r.name}`);
      if (!i.optional) e.opt = false;
      e.drinks.add(r.name);
      need.set(id, e);
    }));
    const bottles = [], fresh = [];
    for (const e of need.values()) {
      const mine = e.key ? state.bottles.filter((b) => b.key === e.key && b.level !== 'out') : [];
      const amt = [e.oz ? `about ${fmt(Math.ceil(e.oz * 4) / 4)} oz` : '', ...e.other].filter(Boolean).join(', ');
      let note = '';
      if (mine.length) {
        const b = mine[0];
        const inBottle = bottleSize(b) * (LEVEL_SHARE[b.level] ?? 1);
        const left = inBottle + bottleSize(b) * ((b.qty || 1) - 1);
        note = `Bring ${b.name}`;
        if (e.oz && e.oz > inBottle && (b.qty || 1) > 1) note += ', plus a spare bottle';
        if (e.oz && e.oz > left) note += '. You may run short, so buy more';
      } else if (e.key && !PANTRY.has(e.key)) note = 'Not in your bar yet';
      const row = { id: 'i:' + (e.key || e.label), label: e.label, amt, note, opt: e.opt, missing: !mine.length && e.key && !PANTRY.has(e.key) };
      const g = e.key ? groupOf(e.key) : 'Other';
      (['Mixers', 'Juices', 'Fresh & Pantry'].includes(g) || (!e.key && !mine.length) ? fresh : bottles).push(row);
    }
    const garnish = [...new Set(recipes.flatMap((r) => (r.garnish || '').split(/,| or /).map((x) => x.trim()).filter(Boolean)).map((x) => x[0].toUpperCase() + x.slice(1)))].map((x) => ({ id: 'g:' + x, label: x }));
    const methods = recipes.map((r) => (r.method || '').toLowerCase()).join(' ');
    const anyGarnish = recipes.map((r) => (r.garnish || '').toLowerCase()).join(' ');
    const tools = [
      ['Jigger for measuring', true],
      ['Cocktail shaker and strainer', /shake/.test(methods)],
      ['Mixing glass, bar spoon and strainer', /stir/.test(methods)],
      ['Muddler', /muddle/.test(methods) || recipes.some((r) => /muddle/i.test(r.steps || ''))],
      ['Bar spoon for stirring tall drinks', /build/.test(methods)],
      ['Small knife and cutting board', /lime|lemon|orange|wheel|wedge|slice|peel|twist|fruit/.test(anyGarnish)],
      ['Peeler for twists and peels', /peel|twist/.test(anyGarnish)],
      ['Small plate for salt or sugar rims', /rim/.test(anyGarnish)],
      ['Cocktail picks', /olive|cherr|pick/.test(anyGarnish)],
      ['Pitcher for batching', n >= 4],
      ['Swing-top bottles and a funnel for the make-ahead batches', recipes.some((r) => r.batch && !/slow cooker/i.test(r.keep || ''))],
      ['Slow cooker and a ladle for the warm drinks', recipes.some((r) => /slow cooker/i.test(r.keep || ''))],
      ['Mugs for the warm drinks', recipes.some((r) => /slow cooker/i.test(r.keep || ''))],
      ['Cooler with plenty of ice, plus a scoop', true],
      ['Bottle opener and corkscrew', recipes.some((r) => r.ingredients.some((i) => /wine|champagne|prosecco|beer|soda|tonic|ginger/i.test(i.name)))],
      ['Bar towel', true],
    ].filter(([, on]) => on).map(([t]) => ({ id: 't:' + t, label: t }));
    const glassCount = {};
    recipes.forEach((r) => { if (r.glass) glassCount[r.glass] = (glassCount[r.glass] || 0) + n; });
    const glasses = Object.entries(glassCount).map(([g, c]) => ({ id: 'w:' + g, label: g, amt: `${c}` }));
    return { bottles, fresh, garnish, tools, glasses };
  }
  // src is tonight's menu by default, or a party: { recipes, title, pack }
  function openPacking(src) {
    if (!src || !src.recipes) { state.pack = state.pack || { n: 4, done: [] }; src = { recipes: menuRecipes(), title: `${state.menu.title} packing`, pack: state.pack, intro: `For the ${menuRecipes().length} drinks on tonight’s menu. Tick things off as you pack.` }; }
    const P = src.pack, recipes = src.recipes;
    const L = packingList(P.n, recipes);
    const done = new Set(P.done);
    const row = (x) => `<label class="check pack"><input type="checkbox" data-pack="${esc(x.id)}" ${done.has(x.id) ? 'checked' : ''}><span class="grow">${esc(x.label)}${x.opt ? ' <span class="pill">optional</span>' : ''}${x.amt ? `<span class="sub-note">${esc(x.amt)}</span>` : ''}${x.note ? `<span class="sub-note ${x.missing ? 'warn' : ''}">${esc(x.note)}</span>` : ''}</span></label>`;
    const sec = (t, xs) => (xs.length ? `<h3>${t}</h3>${xs.map(row).join('')}` : '');
    openSheet(`<h2>Packing list</h2>
      <p class="hint">${esc(src.intro)}</p>
      <div class="field">About how many of each drink?<div class="qty big" role="group" aria-label="Drinks of each"><button type="button" id="pkM">−</button><input id="pkN" type="number" inputmode="numeric" min="1" value="${P.n}"><button type="button" id="pkP">+</button></div></div>
      ${sec('Bottles', L.bottles)}${sec('Juices, mixers and fresh', L.fresh)}${sec('Garnishes', L.garnish)}${sec('Bar tools', L.tools)}${sec('Glasses', L.glasses)}
      <div class="btn-row"><button class="btn primary" id="pkShare">Send the list</button><button class="btn" id="pkClear">Untick all</button></div>
      ${L.bottles.some((x) => x.missing) || L.fresh.some((x) => x.missing) ? '<button class="btn block" id="pkShop">Add what you’re missing to Shop</button>' : ''}`);
    const body = $('#sheetBody');
    const setN = (v) => { P.n = Math.max(1, Math.min(99, v || 1)); save(); openPacking(src); };
    $('#pkM', body).onclick = () => setN(P.n - 1);
    $('#pkP', body).onclick = () => setN(P.n + 1);
    $('#pkN', body).addEventListener('change', (e) => setN(parseInt(e.target.value, 10)));
    body.querySelectorAll('[data-pack]').forEach((c) => c.addEventListener('change', () => {
      const s2 = new Set(P.done); c.checked ? s2.add(c.dataset.pack) : s2.delete(c.dataset.pack); P.done = [...s2]; save();
    }));
    $('#pkClear', body).onclick = () => { P.done = []; save(); openPacking(src); };
    $('#pkShare', body).onclick = () => {
      const t = (title, xs) => (xs.length ? `\n${title}\n` + xs.map((x) => `☐ ${x.label}${x.amt ? ` (${x.amt})` : ''}${x.note ? `. ${x.note}` : ''}`).join('\n') + '\n' : '');
      shareText('Packing list', `${src.title} list, ${P.n} of each drink\n` + t('BOTTLES', L.bottles) + t('JUICES, MIXERS AND FRESH', L.fresh) + t('GARNISHES', L.garnish) + t('BAR TOOLS', L.tools) + t('GLASSES', L.glasses));
    };
    const ps = $('#pkShop', body);
    if (ps) ps.onclick = () => {
      const miss = recipes.flatMap((r) => r.ingredients).filter((i) => i.keys[0] && !i.optional && !PANTRY.has(i.keys[0]) && !state.bottles.some((b) => b.key === i.keys[0] && b.level !== 'out'));
      [...new Set(miss.map((i) => i.keys[0]))].forEach((k) => addShop(label(k), k));
      save(); toast('Added to Shop');
    };
  }

  function pickDrinks() {
    const have = stockedKeys();
    const rows = allRecipes().map((r) => ({ r, c: check(r, have) })).sort((a, b) => (b.c.ok - a.c.ok) || a.r.name.localeCompare(b.r.name));
    openSheet(`<h2>Choose drinks</h2><p class="hint">Drinks you can make now are listed first.</p>
      ${rows.map(({ r, c }) => `<label class="check"><input type="checkbox" value="${esc(r.id)}" ${state.menu.ids.includes(r.id) ? 'checked' : ''}><span class="grow">${esc(r.name)}${c.ok ? '' : ' <span class="pill">missing items</span>'}</span></label>`).join('')}
      <div class="btn-row"><button class="btn primary" id="done">Done</button></div>`);
    $('#done').onclick = () => {
      state.menu.ids = [...document.querySelectorAll('#sheetBody input[type=checkbox]:checked')].map((i) => i.value);
      save(); closeSheet(); render();
    };
  }

  // The guest menu travels inside the link itself, so guests need no account.
  async function menuLink() {
    const data = { t: state.menu.title, s: SERVE, d: menuRecipes().map((r) => [r.name, guestLine(r), r.zeroProof ? 1 : 0, serveStep(r)]) };
    if (softList().length) data.n = softList();
    const bp = (state.menu.barPhone || '').replace(/[^\d+]/g, '');
    if (bp) data.bp = bp;
    const json = JSON.stringify(data);
    let bytes = new TextEncoder().encode(json), prefix = 'j';
    if ('CompressionStream' in window) {
      try {
        const cs = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
        bytes = new Uint8Array(await new Response(cs).arrayBuffer()); prefix = 'z';
      } catch (e) { bytes = new TextEncoder().encode(json); prefix = 'j'; }
    }
    let bin = ''; bytes.forEach((b) => { bin += String.fromCharCode(b); });
    const b64 = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return new URL('menu.html#' + prefix + b64, location.href).href;
  }

  // QR codes come from a vendored generator. The old CDN library failed on long menu links.
  async function qrFor(text) {
    await loadScript('vendor/qrcode.js');
    const q = window.qrcode(0, 'L'); q.addData(text, 'Byte'); q.make();
    return q;
  }
  // Draw with whole device pixels per square so phone cameras read it cleanly
  async function makeQR(el, text, size) {
    const q = await qrFor(text), n = q.getModuleCount() + 8, dpr = window.devicePixelRatio || 1;
    const cell = Math.max(1, Math.floor((size * dpr) / n)), px = cell * n;
    const c = document.createElement('canvas'); c.width = c.height = px;
    c.style.width = c.style.height = `${px / dpr}px`;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, px, px); g.fillStyle = '#000';
    for (let r = 0; r < n - 8; r++) for (let k = 0; k < n - 8; k++) if (q.isDark(r, k)) g.fillRect((k + 4) * cell, (r + 4) * cell, cell, cell);
    el.innerHTML = ''; el.appendChild(c); el.dataset.qr = text;
  }

  async function shareMenu() {
    const url = await menuLink();
    openSheet(`<h2>Guest menu</h2><p class="hint">Guests scan this with their phone camera. No app or account needed.</p>
      <div style="text-align:center"><div class="qr" id="qrBox"></div></div>
      <div class="btn-row"><button class="btn primary" id="sendLink">Send link</button><a class="btn" href="${esc(url.replace('menu.html#', 'menu.html?preview=1#'))}">Preview</a></div>`);
    try { await makeQR($('#qrBox'), url, Math.min(320, innerWidth - 60)); } catch (e) { $('#qrBox').textContent = 'The QR code could not be made. Use Send link instead.'; }
    $('#sendLink').onclick = () => shareLink(state.menu.title, url);
  }

  // Art deco trim for printed menus: sunburst crest, diamond rules, small diamonds between items
  const P_FAN = '<svg class="fan" viewBox="0 0 120 60" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.2"><line x1="60" y1="56" x2="106.4" y2="43.6"/><line x1="60" y1="56" x2="101.6" y2="32.0"/><line x1="60" y1="56" x2="93.9" y2="22.1"/><line x1="60" y1="56" x2="84.0" y2="14.4"/><line x1="60" y1="56" x2="72.4" y2="9.6"/><line x1="60" y1="56" x2="60.0" y2="8.0"/><line x1="60" y1="56" x2="47.6" y2="9.6"/><line x1="60" y1="56" x2="36.0" y2="14.4"/><line x1="60" y1="56" x2="26.1" y2="22.1"/><line x1="60" y1="56" x2="18.4" y2="32.0"/><line x1="60" y1="56" x2="13.6" y2="43.6"/><path d="M8 56 A52 52 0 0 1 112 56"/><path d="M24 56 A36 36 0 0 1 96 56"/></g><circle cx="60" cy="56" r="4" fill="currentColor"/></svg>';
  const P_RULE = '<svg class="rule" viewBox="0 0 240 16" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1"><line x1="0" y1="8" x2="96" y2="8"/><line x1="144" y1="8" x2="240" y2="8"/><path d="M104 8 L110 2 L116 8 L110 14 Z"/><path d="M124 8 L130 2 L136 8 L130 14 Z"/></g><circle cx="120" cy="8" r="2.5" fill="currentColor"/></svg>';
  const P_DOT = '<svg class="dot" viewBox="0 0 20 10" aria-hidden="true"><path d="M10 0 L13 5 L10 10 L7 5 Z" fill="currentColor"/></svg>';
  // Phones block print() unless it runs right on a tap. The menu takes a moment to
  // build (QR code, photos), so a second tap starts the print.
  // Shrink the printed menu to fit one page. Phones add their own print margins, so the
  // target is smaller than Letter or A4. Scaling uses transform, which every browser prints.
  function fitOnePage() {
    const area = $('#printArea'), m = area.querySelector('.pmenu');
    if (!m) return;
    const W = 7 * 96, H = 9.2 * 96;
    const scaleFor = () => {
      m.style.width = ''; let z = 1, h = m.scrollHeight;
      for (let i = 0; i < 4 && h * z > H; i++) { z = H / h; m.style.width = `${W / z}px`; h = m.scrollHeight; }
      return { z: Math.min(1, H / h), h };
    };
    m.style.transform = area.style.height = '';
    m.classList.remove('two');
    area.classList.add('measure');
    let fit = scaleFor();
    // Long menus read better in two columns than in tiny print
    if (fit.z < 0.85 && m.querySelectorAll('.plist .drink').length > 5) {
      m.classList.add('two');
      const two = scaleFor();
      if (two.z > fit.z) fit = two; else m.classList.remove('two');
    }
    m.style.width = `${W / fit.z}px`;
    const h = m.scrollHeight;
    area.classList.remove('measure');
    m.style.transform = `scale(${fit.z})`;
    area.style.height = `${Math.ceil(h * fit.z) + 2}px`;
  }
  // Phone print settings kept splitting the menu, so the menu is turned into a
  // one-page PDF instead. The picture is fitted inside a Letter page, so it can never spill.
  async function menuPdf(title) {
    await Promise.all([loadScript('vendor/html2canvas.min.js'), loadScript('vendor/jspdf.umd.min.js')]);
    const area = $('#printArea'), m = area.querySelector('.pmenu');
    m.style.width = m.style.transform = area.style.height = '';
    m.classList.remove('two');
    // The QR code is drawn straight into the PDF, sharp and full size, below the menu
    const foot = m.querySelector('.foot'), qrText = foot && foot.querySelector('.pqr') && foot.querySelector('.pqr').dataset.qr;
    const q = qrText ? await qrFor(qrText).catch(() => null) : null;
    if (foot) foot.style.display = 'none';
    area.classList.add('measure');
    try {
      // A tall menu reads better in two columns than shrunk into tiny print
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      if (m.scrollHeight > 1.45 * m.scrollWidth && m.querySelectorAll('.plist .drink').length > 5) m.classList.add('two');
      // A heading never sits apart from its items. A short section stays whole in one
      // column. A long one keeps at least its heading and first item together.
      m.querySelectorAll('.plist > .psec').forEach((h) => {
        const part = [];
        for (let x = h.nextElementSibling; x && !x.classList.contains('psec'); x = x.nextElementSibling) part.push(x);
        const items = part.filter((x) => x.classList.contains('drink')).length;
        if (!items) return;
        const keep = items <= 4 ? part : part.slice(0, part.findIndex((x) => x.classList.contains('drink')) + 1);
        const w = document.createElement('div'); w.className = 'pkeep'; h.before(w); w.append(h, ...keep);
      });
      // Widen a tall menu until its shape is close to the page, so the print stays larger
      for (let i = 0; i < 5 && m.offsetHeight / m.offsetWidth > 1.4; i++) m.style.width = `${Math.round(m.offsetWidth * Math.sqrt(m.offsetHeight / m.offsetWidth / 1.33))}px`;
      const w = m.offsetWidth, h = m.offsetHeight;
      // Links stay tappable in the PDF: note where each one sits on the menu
      const box = m.getBoundingClientRect();
      const links = [...m.querySelectorAll('a[href^="http"], a[href^="sms:"]')].map((a) => { const r = a.getBoundingClientRect(); return { url: a.href, x: r.left - box.left, y: r.top - box.top, w: r.width, h: r.height }; });
      const scale = Math.min(2.5, Math.sqrt(14e6 / (w * h)));
      // The canvas copy skips inline SVG, so the art deco trim goes in as pictures
      const svgs = [...m.querySelectorAll('svg')].map((el) => {
        const r = el.getBoundingClientRect(), c = getComputedStyle(el).color;
        const x = el.cloneNode(true); x.setAttribute('width', r.width); x.setAttribute('height', r.height); x.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        return { src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(x.outerHTML.replace(/currentColor/g, c)), w: r.width, h: r.height };
      });
      const canvas = await window.html2canvas(m, { scale, backgroundColor: '#ffffff', useCORS: true, logging: false,
        onclone: (doc, el) => el.querySelectorAll('svg').forEach((sv, i) => {
          const im = doc.createElement('img'); im.src = svgs[i].src; im.className = sv.getAttribute('class') || '';
          im.style.width = `${svgs[i].w}px`; im.style.height = `${svgs[i].h}px`; sv.replaceWith(im);
        }) });
      const pdf = new window.jspdf.jsPDF({ unit: 'in', format: 'letter' });
      const PW = 8.5, PH = 11, MG = 0.5;
      const n = q ? q.getModuleCount() + 8 : 0, qs = q ? Math.min(2.2, Math.max(1.4, n * 0.018)) : 0, footH = q ? qs + 0.45 : 0;
      const fit = Math.min((PW - 2 * MG) / w, (PH - 2 * MG - footH) / h);
      const iw = w * fit, ih = h * fit;
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', (PW - iw) / 2, MG, iw, ih);
      links.forEach((l) => pdf.link((PW - iw) / 2 + l.x * fit, MG + l.y * fit, l.w * fit, l.h * fit, { url: l.url }));
      if (q) {
        const top = MG + ih + 0.2, x0 = (PW - qs) / 2, cell = qs / n;
        pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.setTextColor(102);
        pdf.text((foot.firstElementChild && foot.firstElementChild.textContent) || 'Scan to see this menu on your phone', PW / 2, top + 0.05, { align: 'center' });
        pdf.setFillColor(0, 0, 0);
        for (let r = 0; r < n - 8; r++) for (let k = 0; k < n - 8; k++) if (q.isDark(r, k)) pdf.rect(x0 + (k + 4) * cell, top + 0.15 + (r + 4) * cell, cell, cell, 'F');
      }
      const name = (title || 'Menu').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-') || 'Menu';
      const file = new File([pdf.output('blob')], `${name}.pdf`, { type: 'application/pdf' });
      // A picture copy for texting. Messages shows a picture right in the chat, but a PDF only as a file icon.
      const jpg = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.9));
      if (jpg) file.picture = new File([jpg], `${name}.jpg`, { type: 'image/jpeg' });
      return file;
    } finally { area.classList.remove('measure'); if (foot) foot.style.display = ''; }
  }
  async function readyToPrint(title) {
    openSheet(`<h2>Your menu</h2><p class="hint" id="pdfMsg">Making a one-page PDF…</p>
      <div class="btn-row"><button class="btn primary" id="doPrint" disabled>🖨️ Print or share</button><button class="btn" id="sendPic" hidden>💬 Text as a picture</button><a class="btn" id="pdfOpen" hidden>Open PDF</a></div>`);
    let file;
    try { file = await menuPdf(title); } catch (e) { file = null; }
    const msg = $('#pdfMsg'), btn = $('#doPrint'), open = $('#pdfOpen');
    if (!msg) return; // sheet was closed while it worked
    btn.disabled = false;
    if (!file) {
      // Fall back to the browser's own print
      msg.textContent = 'Tap Print, then choose a printer or Save as PDF.';
      const pq = $('#pqr'); if (pq && pq.dataset.qr) await makeQR(pq, pq.dataset.qr, 150).catch(() => {});
      fitOnePage();
      btn.onclick = () => { closeSheet(); window.print(); };
      return;
    }
    const url = URL.createObjectURL(file);
    open.href = url; open.download = file.name; open.hidden = false;
    const canShare = navigator.canShare && navigator.canShare({ files: [file] }) && matchMedia('(pointer: coarse)').matches;
    msg.textContent = canShare
      ? 'Your menu is a one-page PDF. Tap Print or share, then pick Print. You can also save it to Files or send it.'
      : 'Your menu is a one-page PDF. Open it, then print it from there.';
    if (canShare) btn.onclick = () => navigator.share({ files: [file], title: title || 'Menu' }).catch(() => {});
    const pic = $('#sendPic');
    if (canShare && file.picture && navigator.canShare({ files: [file.picture] })) {
      pic.hidden = false;
      msg.textContent += ' To text it, tap Text as a picture so it shows up right in the chat.';
      pic.onclick = () => navigator.share({ files: [file.picture] }).catch(() => {});
    }
    else { btn.textContent = '🖨️ Open to print'; btn.onclick = () => { if (!window.open(url, '_blank')) location.href = url; }; open.hidden = true; }
  }
  // Dinner courses that have a dish go at the bottom of the printed drinks menu
  function foodForPrint() {
    const food = state.dinner && state.dinner.courses ? dinnerData().c.filter(([, dish]) => dish && dish.trim()) : [];
    if (!food.length) return '';
    return `${P_RULE}<div class="psec">Dinner</div>` + food.map(([course, dish, pours], i) => `${i ? P_DOT : ''}<div class="drink"><span class="pcourse">${esc(course)}</span><b>${esc(dish)}</b>${pours.length ? `<span>${esc(pours.join('  ·  '))}</span>` : ''}</div>`).join('');
  }
  async function printMenu() {
    const url = await menuLink();
    const area = $('#printArea');
    area.innerHTML = `<div class="pmenu"><div class="pframe">${P_FAN}<h1>${esc(state.menu.title)}</h1>${P_RULE}
      <div class="plist">${withHeadings(menuRecipes(), (r, first) => `${first ? '' : P_DOT}<div class="drink">${state.menu.printPhotos && photoURL[r.id] ? `<img class="pphoto" src="${photoURL[r.id]}" alt="">` : ''}<b>${esc(r.name)}${r.zeroProof ? ' <i>zero proof</i>' : ''}</b><span>${esc(guestLine(r))}</span></div>`, (h) => `<div class="psec">${esc(h)}</div>`)}</div>
      ${softList().length ? `<div class="psec">Also available</div><div class="drink psoft"><span>${softList().map(esc).join('  ·  ')}</span></div>` : ''}
      ${foodForPrint()}
      ${P_RULE}<div class="foot"><div>Scan to see this menu on your phone</div><div id="pqr" class="pqr"></div></div></div></div>`;
    $('#pqr').dataset.qr = url;
    await Promise.all([...area.querySelectorAll('img.pphoto')].map((im) => (im.complete ? 0 : new Promise((r) => { im.onload = im.onerror = r; }))));
    readyToPrint(state.menu.title);
  }

  // ── Dinner pairing ───────────────────────────────────────────────────
  const STYLES = window.AL_FOOD_STYLES;
  function guessStyle(dish, course) {
    const d = (dish || '').toLowerCase();
    // Course hints win for dessert and after-dinner so "lemon tart" is not read as seafood
    const order = course === 'Dessert' ? ['chocolate', 'fruit'] : course === 'After dinner' ? ['digestif', 'chocolate'] : course === 'Cheese' ? ['cheese'] : [];
    for (const k of order.concat(Object.keys(STYLES))) if (d && new RegExp(STYLES[k].match).test(d)) return k;
    return window.AL_COURSE_DEFAULT[course] || 'poultry';
  }
  function rackMatches(st) {
    const grapes = st.grapes.map((g) => g.toLowerCase());
    const rack = state.wines.filter((w) => !w.wish && w.count > 0);
    const byGrape = rack.filter((w) => grapes.some((g) => plain(`${w.name} ${w.grape} ${w.region}`).includes(plain(g))));
    const byType = rack.filter((w) => !byGrape.includes(w) && st.types[0] === w.type);
    return byGrape.concat(byType).slice(0, 4);
  }
  function courseOptions(c) {
    const st = STYLES[c.style] || STYLES.poultry;
    const have = stockedKeys();
    const rack = rackMatches(st);
    const wines = rack.map((w) => ({ v: w.name, label: w.name, mine: true })).concat(st.grapes.slice(0, 3).map((g) => ({ v: g, label: g })));
    const drinks = st.drinks.map(recipeById).filter(Boolean).map((r) => ({ r, ok: check(r, have).ok })).sort((a, b) => b.ok - a.ok);
    const neat = (st.neat || []).map((k) => { const b = state.bottles.find((x) => x.key === k && x.level !== 'out'); return { v: b ? b.name : label(k), mine: !!b }; });
    return { st, wines, drinks, neat, zp: recipeById(st.zp) };
  }
  function fillDefaults(c) {
    const o = courseOptions(c);
    if (c.wine == null) c.wine = o.wines[0].v;
    if (c.drink == null) {
      // Prefer a cocktail no other course is already pouring
      const taken = new Set(state.dinner.courses.filter((x) => x !== c).map((x) => x.drink));
      const pick = o.drinks.find((d) => d.ok && !taken.has(d.r.id)) || o.drinks.find((d) => d.ok) || o.drinks.find((d) => !taken.has(d.r.id)) || o.drinks[0];
      c.drink = pick ? pick.r.id : '';
    }
    if (c.neat == null) c.neat = '';
    return o;
  }

  // A new course slots in where it's served. The arrows can still move courses by hand.
  function sortCourses(D) {
    const at = (c) => { const k = window.AL_COURSES.indexOf(c.course); return k < 0 ? 99 : k; };
    D.courses = D.courses.map((c, i) => ({ c, i })).sort((a, b) => at(a.c) - at(b.c) || a.i - b.i).map((x) => x.c);
  }
  function renderDinner(v) {
    const D = state.dinner;
    const used = new Set(D.courses.map((c) => c.course));
    v.innerHTML = `${menuSwitch()}
      <h2>Dinner pairing</h2>
      <ol class="steps-list">
        <li>Add each course and type the dish.</li>
        <li>Check the food style. The app guesses it from the dish, and you can change it.</li>
        <li>Tap the wine, cocktail or neat pour you want for each course. Bottles you own are marked.</li>
        <li>Share the dinner menu with guests, or print it.</li>
      </ol>
      <label class="field">Dinner title<input id="dTitle" value="${esc(D.title)}"></label>
      ${D.courses.map((c, i) => courseCard(c, i)).join('') || '<div class="empty">No courses yet. Add your first one below.</div>'}
      <div class="row add-course"><select id="dCourse" class="grow">${window.AL_COURSES.map((n) => `<option ${used.has(n) ? '' : ''}>${n}</option>`).join('')}</select><button class="btn" id="dAdd">Add course</button></div>
      ${D.courses.length ? `<div class="btn-row"><button class="btn primary" id="dShare">Guest link &amp; QR</button><button class="btn" id="dPrint">Print dinner menu</button></div>
      <button class="btn block" id="dToMenu">Add these cocktails to the drinks menu</button>
      <button class="btn small danger" id="dClear" style="margin-top:12px">Clear dinner</button>` : ''}`;
    save();
    v.querySelectorAll('[data-mview]').forEach((b) => b.addEventListener('click', () => { ui.menuView = b.dataset.mview; render(); }));
    $('#dTitle', v).addEventListener('change', (e) => { D.title = e.target.value.trim() || 'Dinner at Artemis Lounge'; save(); });
    const sel = $('#dCourse', v);
    const next = window.AL_COURSES.find((n) => !used.has(n)); if (next) sel.value = next;
    $('#dAdd', v).onclick = () => { D.courses.push({ id: uid(), course: sel.value, dish: '', style: window.AL_COURSE_DEFAULT[sel.value] }); sortCourses(D); save(); render(); };
    const find = (el) => D.courses.find((c) => c.id === el.closest('[data-course]').dataset.course);
    v.querySelectorAll('[data-dish]').forEach((inp) => inp.addEventListener('change', () => {
      const c = find(inp); c.dish = inp.value.trim();
      if (!c.styleTouched) { const ns = guessStyle(c.dish, c.course); if (ns !== c.style) { c.style = ns; c.wine = c.drink = c.neat = null; } }
      save(); render();
    }));
    v.querySelectorAll('[data-style]').forEach((s) => s.addEventListener('change', () => { const c = find(s); c.style = s.value; c.styleTouched = true; c.wine = c.drink = c.neat = null; save(); render(); }));
    v.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
      const c = find(b); const [kind, val] = [b.dataset.pick, b.dataset.val];
      c[kind] = c[kind] === val ? '' : val; save(); render();
    }));
    v.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => openRecipe(b.dataset.open)));
    v.querySelectorAll('[data-buy]').forEach((b) => b.addEventListener('click', () => openBuy(b.dataset.buy)));
    v.querySelectorAll('[data-cmove]').forEach((b) => b.addEventListener('click', () => {
      const i = D.courses.indexOf(find(b)), j = i + +b.dataset.cmove;
      if (j < 0 || j >= D.courses.length) return;
      [D.courses[i], D.courses[j]] = [D.courses[j], D.courses[i]]; save(); render();
    }));
    v.querySelectorAll('[data-cdel]').forEach((b) => b.addEventListener('click', () => { const c = find(b); if (confirm(`Remove ${c.course}?`)) { D.courses.splice(D.courses.indexOf(c), 1); save(); render(); } }));
    if (D.courses.length) {
      $('#dShare', v).onclick = shareDinner;
      $('#dPrint', v).onclick = printDinner;
      $('#dToMenu', v).onclick = () => {
        let n = 0; D.courses.forEach((c) => { if (c.drink && !state.menu.ids.includes(c.drink)) { state.menu.ids.push(c.drink); n++; } });
        save(); toast(n ? `Added ${n} cocktail${n > 1 ? 's' : ''} to the drinks menu` : 'Those cocktails are already on the menu');
      };
      $('#dClear', v).onclick = () => { if (confirm('Clear all courses?')) { D.courses = []; save(); render(); } };
    }
  }

  function courseCard(c, i) {
    const o = fillDefaults(c);
    const chip = (kind, val, text, mine, ok) => `<button class="pchip ${c[kind] === val ? 'on' : ''}" data-pick="${kind}" data-val="${esc(val)}">${esc(text)}${mine ? ' <span class="mine">yours</span>' : ''}${ok === false ? ' <span class="need">need a bottle</span>' : ''}</button>`;
    return `<div class="course" data-course="${esc(c.id)}">
      <div class="row"><div class="grow course-name">${i + 1}. ${esc(c.course)}</div>
        <button class="btn small" data-cmove="-1" aria-label="Move up">↑</button><button class="btn small" data-cmove="1" aria-label="Move down">↓</button><button class="btn small danger" data-cdel="1" aria-label="Remove course">✕</button></div>
      <label class="field">Dish<input data-dish="1" value="${esc(c.dish)}" placeholder="e.g. Seared scallops with lemon butter"></label>
      <label class="field">Food style<select data-style="1">${Object.entries(STYLES).map(([k, s]) => `<option value="${k}" ${k === c.style ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</select></label>
      <p class="hint">${esc(o.st.why)}</p>
      <div class="pick-label">Wine</div><div class="pchips">${o.wines.map((w) => chip('wine', w.v, w.label, w.mine)).join('')}</div>
      <div class="pick-label">Cocktail</div><div class="pchips">${o.drinks.map(({ r, ok }) => chip('drink', r.id, r.name, false, ok)).join('')}</div>
      ${c.wine && !o.wines.some((w) => w.mine && w.v === c.wine) ? `<button class="linkish" data-buy="${esc(c.wine)}">📍 Find ${esc(c.wine)} near you</button>` : ''}
      ${c.drink ? `<button class="linkish" data-open="${esc(c.drink)}">See the ${esc((recipeById(c.drink) || {}).name || '')} recipe</button>` : ''}
      ${o.neat.length ? `<div class="pick-label">Neat or on the rocks</div><div class="pchips">${o.neat.map((n) => chip('neat', n.v, n.v, n.mine)).join('')}</div>` : ''}
      ${o.zp ? `<div class="pick-label">Zero proof</div><button class="linkish" data-open="${esc(o.zp.id)}">${esc(o.zp.name)}</button>` : ''}
    </div>`;
  }

  function dinnerData() {
    const D = state.dinner;
    return { k: 'dinner', t: D.title, c: D.courses.map((c) => {
      fillDefaults(c);
      const r = c.drink && recipeById(c.drink);
      return [c.course, c.dish, [c.wine, r ? r.name : '', c.neat].filter(Boolean)];
    }) };
  }
  // Squeeze data into a link-safe string. Used by guest menus and shared recipes.
  async function packHash(data) {
    const json = JSON.stringify(data);
    let bytes = new TextEncoder().encode(json), prefix = 'j';
    if ('CompressionStream' in window) {
      try {
        const cs = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
        bytes = new Uint8Array(await new Response(cs).arrayBuffer()); prefix = 'z';
      } catch (e) { bytes = new TextEncoder().encode(json); prefix = 'j'; }
    }
    let bin = ''; bytes.forEach((b) => { bin += String.fromCharCode(b); });
    return prefix + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  async function unpackHash(prefix, str) {
    const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '==='.slice((b64.length + 3) % 4));
    let bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    if (prefix === 'z') bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  async function encodeMenu(data) {
    return new URL('menu.html#' + await packHash(data), location.href).href;
  }
  // A link that adds a recipe to someone else's app when they tap it.
  async function recipeLink(r) {
    const base = new URL('index.html', location.href).href;
    if (!r.custom) return base + '#r=' + encodeURIComponent(r.id);
    const d = { n: r.name, b: r.base, g: r.glass, m: r.method, ga: r.garnish, s: r.steps, i: r.ingredients.map((x) => [x.amt, x.name, x.optional ? 1 : 0]) };
    return base + '#recipe=' + await packHash(d);
  }
  async function shareRecipe(r, n) {
    const url = await recipeLink(r);
    shareText(r.name, `${recipeText(r, n)}\n\nTap to add it to your Artemis Lounge app:\n${url}`);
  }

  async function shareDinner() {
    const url = await encodeMenu(dinnerData());
    openSheet(`<h2>Dinner menu</h2><p class="hint">Guests scan this with their phone camera to see each course and what’s poured with it.</p>
      <div style="text-align:center"><div class="qr" id="qrBox"></div></div>
      <div class="btn-row"><button class="btn primary" id="sendLink">Send link</button><a class="btn" href="${esc(url.replace('menu.html#', 'menu.html?preview=1#'))}">Preview</a></div>`);
    try { await makeQR($('#qrBox'), url, Math.min(320, innerWidth - 60)); } catch (e) { $('#qrBox').textContent = 'The QR code could not be made. Use Send link instead.'; }
    $('#sendLink').onclick = () => shareLink(state.dinner.title, url);
  }
  async function printDinner() {
    const d = dinnerData();
    const url = await encodeMenu(d);
    const area = $('#printArea');
    area.innerHTML = `<div class="pmenu"><div class="pframe">${P_FAN}<h1>${esc(d.t)}</h1>${P_RULE}
      ${d.c.map(([course, dish, pours], i) => `${i ? P_DOT : ''}<div class="drink"><span class="pcourse">${esc(course)}</span>${dish ? `<b>${esc(dish)}</b>` : ''}<span>${esc(pours.join('  ·  '))}</span></div>`).join('')}
      ${P_RULE}<div class="foot"><div>Scan to see this menu on your phone</div><div id="pqr" class="pqr"></div></div></div></div>`;
    $('#pqr').dataset.qr = url;
    readyToPrint(d.t);
  }

  // ── Party invite ─────────────────────────────────────────────────────
  // One link for guests: the invite on top (when, where, RSVP, giving back),
  // then the food and drinks. Amounts of food stay on the host's side.
  const blankParty = () => ({ title: 'Party', hosts: '', date: '', guests: 10,
    stops: [{ time: '', what: '', place: '', addr: '' }], travel: '',
    give: { title: '', note: '', url: '', btn: '' }, rsvpPhone: '', rsvpBy: '',
    foodHead: 'Bites', sweetHead: 'Sweets', drinkHead: 'Cocktails', food: [], drinks: [] });
  const fmtTime = (t) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(t || '');
    if (!m) return t || '';
    const h = +m[1];
    return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
  };
  const fmtDate = (d) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || '');
    return m ? new Date(+m[1], m[2] - 1, +m[3]).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) : '';
  };
  function partyRecipes() {
    const P = curParty();
    return P.drinks.map(recipeById).filter(Boolean).map((r, i) => ({ r, i })).sort((a, b) => (a.r.zeroProof ? 1 : 0) - (b.r.zeroProof ? 1 : 0) || a.i - b.i).map((x) => x.r);
  }
  // Parties are kept in a list so a past one can be opened or used again
  function partyList() {
    if (!Array.isArray(state.parties)) state.parties = [];
    if (state.party) {
      state.party.id = state.party.id || uid(); state.parties.push(state.party); ui.partyId = state.party.id; delete state.party; save(); }
    return state.parties;
  }
  const curParty = () => partyList().find((x) => x.id === ui.partyId);
  function startParty(P) {
    P.id = uid(); P.food.forEach((f) => { f.id = uid(); });
    partyList().push(P); ui.partyId = P.id; save(); render(); window.scrollTo(0, 0);
  }
  function renderParty(v) {
    const P = curParty();
    if (!P) {
      const presets = window.AL_PARTY_PRESETS || [];
      const list = partyList().slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      v.innerHTML = `${menuSwitch()}
        <h2>Parties</h2>
        <p class="intro">Each party gets one link for guests with the invite, an RSVP button and the food and drinks menu. You can also print it on one page. Your parties stay here, so you can open one again or use it as a starting point.</p>
        ${list.length ? list.map((x) => `<div class="course"><div class="course-name">${esc(x.title || 'Party')}</div><div class="hint">${esc([fmtDate(x.date) || 'No date yet', x.guests ? `${x.guests} guests` : ''].filter(Boolean).join(' · '))}</div>
          <div class="btn-row"><button class="btn small primary" data-popen="${esc(x.id)}">Open</button><button class="btn small" data-pcopy="${esc(x.id)}">Use again</button></div></div>`).join('') : '<div class="empty">No parties yet.</div>'}
        <h3>Start a new party</h3>
        ${presets.map((p, i) => `<button class="btn block" data-preset="${i}">From ${esc(p.label)}</button>`).join('')}
        <button class="btn block" id="pNew">Blank party</button>
        <h3>Party games</h3>
        <button class="btn block" id="pGameLib">🎲 Browse party games</button>`;
      v.querySelectorAll('[data-mview]').forEach((b) => b.addEventListener('click', () => { ui.menuView = b.dataset.mview; render(); }));
      v.querySelectorAll('[data-popen]').forEach((b) => b.addEventListener('click', () => { ui.partyId = b.dataset.popen; render(); window.scrollTo(0, 0); }));
      v.querySelectorAll('[data-pcopy]').forEach((b) => b.addEventListener('click', () => {
        const c = JSON.parse(JSON.stringify(partyList().find((x) => x.id === b.dataset.pcopy)));
        c.date = ''; c.rsvpBy = ''; startParty(Object.assign(blankParty(), c)); toast('Copied. Set the new date.');
      }));
      v.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => {
        const pr = presets[+b.dataset.preset];
        startParty(Object.assign(blankParty(), JSON.parse(JSON.stringify(pr.party)), { preset: pr.id }));
      }));
      $('#pNew', v).onclick = () => startParty(blankParty());
      $('#pGameLib', v).onclick = () => openGames(null);
      return;
    }
    P.food.forEach((f) => { if (!f.id) f.id = uid(); });
    const have = stockedKeys();
    const inp = (path, val, ph, type) => `<input data-p="${path}" ${type ? `type="${type}"` : ''} value="${esc(val || '')}" placeholder="${esc(ph || '')}">`;
    const stop = (s, k) => `<div class="course"><div class="row"><div class="grow course-name">${k ? 'Then' : 'First'}</div>${P.stops.length > 1 ? `<button class="btn small danger" data-sdel="${k}" aria-label="Remove this stop">✕</button>` : ''}</div>
      <label class="field">Time${inp(`stops.${k}.time`, s.time, '', 'time')}</label>
      <label class="field">What’s happening${inp(`stops.${k}.what`, s.what, 'Cocktails and appetizers')}</label>
      <label class="field">Place name${inp(`stops.${k}.place`, s.place, 'Our place')}</label>
      <label class="field">Street address, so guests get a map button${inp(`stops.${k}.addr`, s.addr, '123 Main St, City, TX')}</label></div>`;
    const foodRow = (f) => `<div class="course" data-food="${esc(f.id)}">
      <div class="row"><input class="grow dish-name" data-f="name" value="${esc(f.name)}" placeholder="Dish name"><button class="btn small danger" data-fdel="1" aria-label="Remove ${esc(f.name)}">✕</button></div>
      <label class="field">What guests read<textarea data-f="desc" rows="2">${esc(f.desc)}</textarea></label>
      <label class="field">How much to make. Only you see this.<input data-f="qty" value="${esc(f.qty)}" placeholder="20 pieces"></label></div>`;
    const savory = P.food.filter((f) => !f.sweet), sweet = P.food.filter((f) => f.sweet);
    const drinks = partyRecipes();
    v.innerHTML = `${menuSwitch()}
      <button class="linkish" id="pAll">‹ All parties</button>
      <h2>Party invite</h2>
      <ol class="steps-list">
        <li>Check the details. Everything saves as you type.</li>
        <li>Tap <b>Choose party drinks</b>. Make-ahead batches are listed first.</li>
        <li>Tap <b>Guest link</b> to send the invite, or <b>Print</b> for a one-page copy.</li>
      </ol>
      <label class="field">Party name${inp('title', P.title)}</label>
      <label class="field">Hosted by${inp('hosts', P.hosts, 'Your names')}</label>
      <div class="row"><label class="field grow">Date${inp('date', P.date, '', 'date')}</label><label class="field" style="width:110px">Guests${inp('guests', P.guests, '10', 'number')}</label></div>
      <h3>Where and when</h3>
      ${P.stops.map(stop).join('')}
      <button class="btn small" id="pStop">＋ Add another stop</button>
      <label class="field">Getting there${inp('travel', P.travel, 'Parking is on the street')}</label>
      <h3>RSVP</h3>
      <label class="field">Phone number that gets the RSVP texts<input data-p="rsvpPhone" type="tel" value="${esc(P.rsvpPhone)}" placeholder="210 555 0123"></label>
      <p class="hint">Leave it blank and guests pick who to send it to.</p>
      <label class="field">RSVP by (optional)${inp('rsvpBy', P.rsvpBy, 'November 28')}</label>
      <h3>Drink orders</h3>
      <label class="field">Phone number that gets drink orders<input data-p="barPhone" type="tel" value="${esc(P.barPhone || '')}" placeholder="210 555 0123"></label>
      <p class="hint">When a guest taps a drink and then Text my pick, the text goes to this number. Leave it blank and guests pick who to send it to.</p>
      <h3>Giving back</h3>
      <label class="field">Heading${inp('give.title', P.give.title, 'In the spirit of giving')}</label>
      <label class="field">What guests read<textarea data-p="give.note" rows="3">${esc(P.give.note)}</textarea></label>
      <label class="field">Link${inp('give.url', P.give.url, 'https://')}</label>
      <label class="field">Button words${inp('give.btn', P.give.btn, 'See the list')}</label>
      <h3>Food</h3>
      <label class="field">Heading for savory food${inp('foodHead', P.foodHead)}</label>
      ${savory.map(foodRow).join('')}
      <button class="btn small" data-fadd="0">＋ Add savory dish</button>
      <label class="field" style="margin-top:14px">Heading for desserts${inp('sweetHead', P.sweetHead)}</label>
      ${sweet.map(foodRow).join('')}
      <button class="btn small" data-fadd="1">＋ Add dessert</button>
      <h3>Drinks</h3>
      <label class="field">Heading for drinks${inp('drinkHead', P.drinkHead)}</label>
      <button class="btn block" id="pPick">Choose party drinks (${drinks.length})</button>
      ${drinks.map((r) => { const c = check(r, have); return `<div class="menu-item"><button class="card" data-precipe="${esc(r.id)}"><div class="title">${esc(r.name)}${r.zeroProof ? ' <span class="pill">zero proof</span>' : ''}${r.batch ? ' <span class="pill">batch</span>' : ''}</div>${r.keep ? `<div class="hint">${esc(r.keep)}</div>` : ''}${c.ok ? '' : `<div class="miss">Need: ${esc(c.missing.map((m) => m.keys.length ? label(m.keys[0]) : m.name).join(', '))}</div>`}<div class="hint">Tap for the recipe for ${P.guests || 10}</div></button>
        <label class="field">What guests read<textarea data-note="${esc(r.id)}">${esc(guestLine(r))}</textarea></label></div>`; }).join('')}
      <div class="btn-row"><button class="btn primary" id="pShare">Guest link</button><button class="btn" id="pPrint">Print</button></div>
      <button class="btn block" id="pPrep">📝 Send my prep list</button>
      <button class="btn block" id="pPack">🧺 Everything to have on hand</button>
      <h3>Games <span class="pill">only you see these</span></h3>
      <p class="hint">Games stay off the guest link, the invite and the printed menu, so prizes stay a surprise.</p>
      ${partyGames(P).map((g) => `<button class="card" data-pgame="${esc(g.id)}" style="margin:8px 0"><div class="title">${g.artie ? '🐾 ' : ''}${esc(g.name)}</div><div class="sub">${esc([g.players && `${g.players} players`, g.time].filter(Boolean).join(' · '))}</div></button>`).join('')}
      <button class="btn block" id="pGames">🎲 Choose party games (${partyGames(P).length})</button>
      ${partyGames(P).length ? '<div class="btn-row"><button class="btn" id="pHostSheet">🖨️ Print host sheet</button><button class="btn" id="pGamePlan">📝 Send game plan</button></div>' : ''}
      <button class="btn small danger" id="pClear" style="margin-top:12px">Delete this party</button>`;
    v.querySelectorAll('[data-mview]').forEach((b) => b.addEventListener('click', () => { ui.menuView = b.dataset.mview; render(); }));
    // Save as she types so Share or Print right after has the newest words
    v.querySelectorAll('[data-p]').forEach((el) => el.addEventListener('input', () => {
      const path = el.dataset.p.split('.');
      let o = P; for (let k = 0; k < path.length - 1; k++) o = o[path[k]];
      o[path[path.length - 1]] = path[0] === 'guests' ? Math.max(1, parseInt(el.value, 10) || 1) : el.value;
      save();
    }));
    $('#pAll', v).onclick = () => { ui.partyId = null; render(); window.scrollTo(0, 0); };
    v.querySelectorAll('[data-sdel]').forEach((b) => b.addEventListener('click', () => { P.stops.splice(+b.dataset.sdel, 1); save(); render(); }));
    $('#pStop', v).onclick = () => { P.stops.push({ time: '', what: '', place: '', addr: '' }); save(); render(); };
    const findF = (el) => P.food.find((f) => f.id === el.closest('[data-food]').dataset.food);
    v.querySelectorAll('[data-f]').forEach((el) => el.addEventListener('input', () => { findF(el)[el.dataset.f] = el.value; save(); }));
    v.querySelectorAll('[data-fdel]').forEach((b) => b.addEventListener('click', () => { const f = findF(b); if (confirm(`Remove ${f.name || 'this dish'}?`)) { P.food.splice(P.food.indexOf(f), 1); save(); render(); } }));
    v.querySelectorAll('[data-fadd]').forEach((b) => b.addEventListener('click', () => {
      const sweetNew = b.dataset.fadd === '1', f = { id: uid(), sweet: sweetNew, name: '', desc: '', qty: '' };
      const last = P.food.map((x) => x.sweet).lastIndexOf(sweetNew);
      P.food.splice(last < 0 ? (sweetNew ? P.food.length : 0) : last + 1, 0, f); save(); render();
    }));
    v.querySelectorAll('[data-precipe]').forEach((b) => b.addEventListener('click', () => { ui.serves = P.guests || 10; openRecipe(b.dataset.precipe); }));
    v.querySelectorAll('[data-note]').forEach((t) => t.addEventListener('input', () => { state.menu.notes[t.dataset.note] = t.value.trim(); save(); }));
    $('#pPick', v).onclick = pickPartyDrinks;
    $('#pShare', v).onclick = shareParty;
    $('#pPrint', v).onclick = printParty;
    $('#pPrep', v).onclick = sharePrep;
    $('#pGames', v).onclick = () => openGames(P);
    v.querySelectorAll('[data-pgame]').forEach((b) => b.addEventListener('click', () => openGame(b.dataset.pgame, P)));
    const gp = $('#pGamePlan', v); if (gp) gp.onclick = () => shareGamePlan(P);
    const hs = $('#pHostSheet', v); if (hs) hs.onclick = () => printHostSheet(P);
    $('#pPack', v).onclick = () => {
      const P = curParty();
      P.pack = P.pack || { n: P.guests || 10, done: [] };
      openPacking({ recipes: partyRecipes(), title: `${P.title} on-hand`, pack: P.pack, intro: `Bottles, mixers, garnishes, tools and glasses for the ${partyRecipes().length} party drinks. Tick things off as you go.` });
    };
    $('#pClear', v).onclick = () => { if (confirm(`Delete ${P.title}? This can’t be undone.`)) { state.parties = partyList().filter((x) => x !== P); ui.partyId = null; save(); render(); } };
  }
  function pickPartyDrinks() {
    const have = stockedKeys(), P = curParty();
    const rows = allRecipes().map((r) => ({ r, c: check(r, have) }));
    const row = ({ r, c }) => `<label class="check"><input type="checkbox" value="${esc(r.id)}" ${P.drinks.includes(r.id) ? 'checked' : ''}><span class="grow">${esc(r.name)}${r.zeroProof ? ' <span class="pill">zero proof</span>' : ''}${c.ok ? '' : ' <span class="pill">missing items</span>'}${r.keep ? `<span class="sub-note">${esc(r.keep)}</span>` : ''}</span></label>`;
    const sortOk = (a, b) => (b.c.ok - a.c.ok) || a.r.name.localeCompare(b.r.name);
    const batches = rows.filter((x) => x.r.batch);
    openSheet(`<h2>Party drinks</h2>
      <p class="hint">Batches are mixed ahead, bottled and kept in the fridge, so you pour instead of shake. Drinks you can make now are listed first.</p>
      <h3>Make-ahead cocktails</h3>${batches.filter((x) => !x.r.zeroProof).sort(sortOk).map(row).join('')}
      <h3>Make-ahead mocktails</h3>${batches.filter((x) => x.r.zeroProof).sort(sortOk).map(row).join('')}
      <h3>All other drinks</h3>${rows.filter((x) => !x.r.batch).sort(sortOk).map(row).join('')}
      <div class="btn-row"><button class="btn primary" id="done">Done</button></div>`);
    $('#done').onclick = () => {
      const picked = [...document.querySelectorAll('#sheetBody input[type=checkbox]:checked')].map((i) => i.value);
      // Keep the order she already had, and add new picks at the end
      P.drinks = P.drinks.filter((id) => picked.includes(id)).concat(picked.filter((id) => !P.drinks.includes(id)));
      save(); closeSheet(); render();
    };
  }
  // The guest link has to fit a QR code that phones can read, so it stays short:
  // a party started from a preset sends only what changed, and a built-in drink
  // with its usual description goes as its id. The guest page fills in the rest.
  function partyData() {
    const P = curParty();
    const d = window.AL_partyGuest(P);
    if (P.preset) {
      const pr = (window.AL_PARTY_PRESETS || []).find((x) => x.id === P.preset);
      if (pr) {
        const base = window.AL_partyGuest(pr.party);
        Object.keys(base).forEach((k) => { if (k === 'k') return; if (!(k in d)) d[k] = null; else if (JSON.stringify(d[k]) === JSON.stringify(base[k])) delete d[k]; });
        d.p = P.preset;
      }
    }
    d.d = partyRecipes().map((r) => (!r.custom && r.guest && !state.menu.notes[r.id] ? r.id : [r.name, guestLine(r), r.zeroProof ? 1 : 0]));
    return d;
  }
  async function shareParty() {
    const P = curParty(), pd = partyData(), url = await encodeMenu(pd);
    const pr = P.preset && (window.AL_PARTY_PRESETS || []).find((x) => x.id === P.preset);
    const flat = (o) => JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]]));
    const link = pr && pr.short && flat(pd) === flat(pr.short.data) ? new URL(pr.short.path, location.href).href
      : url.replace('menu.html#', `${(pr && pr.page) || 'invite.html'}#`);
    openSheet(`<h2>Party invite</h2><p class="hint">Text guests the link. It shows up as a picture card they tap to open the invite, RSVP and menu. No app or account needed.</p>
      <div class="btn-row"><button class="btn primary" id="sendLink">Send link</button><a class="btn" href="${esc(url.replace('menu.html#', 'menu.html?preview=1#'))}">Preview</a></div>`);
    $('#sendLink').onclick = () => shareLink(P.title, link);
  }
  // Mid-century holiday trim for the printed party page
  const MCM_TREE = '<svg class="mtree" viewBox="0 0 120 124" aria-hidden="true"><g stroke="#e2a52a" stroke-width="1.4" stroke-linecap="round"><line x1="24.2" y1="30.0" x2="31.0" y2="30.0"/><line x1="22.9" y1="30.9" x2="25.5" y2="33.5"/><line x1="22.0" y1="32.2" x2="22.0" y2="39.0"/><line x1="21.1" y1="30.9" x2="18.5" y2="33.5"/><line x1="19.8" y1="30.0" x2="13.0" y2="30.0"/><line x1="21.1" y1="29.1" x2="18.5" y2="26.5"/><line x1="22.0" y1="27.8" x2="22.0" y2="21.0"/><line x1="22.9" y1="29.1" x2="25.5" y2="26.5"/></g><circle cx="22" cy="30" r="1.5" fill="#e2a52a"/><g stroke="#c8432b" stroke-width="1.3" stroke-linecap="round"><line x1="99.8" y1="44.0" x2="105.0" y2="44.0"/><line x1="98.7" y1="44.7" x2="100.7" y2="46.7"/><line x1="98.0" y1="45.8" x2="98.0" y2="51.0"/><line x1="97.3" y1="44.7" x2="95.3" y2="46.7"/><line x1="96.2" y1="44.0" x2="91.0" y2="44.0"/><line x1="97.3" y1="43.3" x2="95.3" y2="41.3"/><line x1="98.0" y1="42.2" x2="98.0" y2="37.0"/><line x1="98.7" y1="43.3" x2="100.7" y2="41.3"/></g><circle cx="98" cy="44" r="1.5" fill="#c8432b"/><g stroke="#2f7d74" stroke-width="1.2" stroke-linecap="round"><line x1="17.5" y1="92.0" x2="22.0" y2="92.0"/><line x1="16.6" y1="92.6" x2="18.3" y2="94.3"/><line x1="16.0" y1="93.5" x2="16.0" y2="98.0"/><line x1="15.4" y1="92.6" x2="13.7" y2="94.3"/><line x1="14.5" y1="92.0" x2="10.0" y2="92.0"/><line x1="15.4" y1="91.4" x2="13.7" y2="89.7"/><line x1="16.0" y1="90.5" x2="16.0" y2="86.0"/><line x1="16.6" y1="91.4" x2="18.3" y2="89.7"/></g><circle cx="16" cy="92" r="1.5" fill="#2f7d74"/><g stroke="#e2a52a" stroke-width="1.4" stroke-linecap="round"><line x1="106.0" y1="96.0" x2="112.0" y2="96.0"/><line x1="104.8" y1="96.8" x2="107.1" y2="99.1"/><line x1="104.0" y1="98.0" x2="104.0" y2="104.0"/><line x1="103.2" y1="96.8" x2="100.9" y2="99.1"/><line x1="102.0" y1="96.0" x2="96.0" y2="96.0"/><line x1="103.2" y1="95.2" x2="100.9" y2="92.9"/><line x1="104.0" y1="94.0" x2="104.0" y2="88.0"/><line x1="104.8" y1="95.2" x2="107.1" y2="92.9"/></g><circle cx="104" cy="96" r="1.5" fill="#e2a52a"/><rect x="54" y="100" width="12" height="14" rx="2" fill="#8a4b2a"/><polygon points="60,56 100,102 20,102" fill="#2f7d74"/><polygon points="60,38 88,76 32,76" fill="#6f8a3a"/><polygon points="60,20 78,52 42,52" fill="#2f7d74"/><circle cx="50" cy="46" r="3.4" fill="#c8432b"/><circle cx="68" cy="40" r="3.4" fill="#e2a52a"/><circle cx="44" cy="70" r="3.4" fill="#e2a52a"/><circle cx="74" cy="66" r="3.4" fill="#c8432b"/><circle cx="58" cy="62" r="3.4" fill="#c8432b"/><circle cx="36" cy="96" r="3.4" fill="#c8432b"/><circle cx="60" cy="90" r="3.4" fill="#e2a52a"/><circle cx="84" cy="95" r="3.4" fill="#c8432b"/><circle cx="70" cy="84" r="3.4" fill="#fffaf0"/><circle cx="46" cy="86" r="3.4" fill="#fffaf0"/><g stroke="#e2a52a" stroke-width="2" stroke-linecap="round"><line x1="62.8" y1="13.0" x2="71.0" y2="13.0"/><line x1="61.1" y1="14.1" x2="64.3" y2="17.3"/><line x1="60.0" y1="15.8" x2="60.0" y2="24.0"/><line x1="58.9" y1="14.1" x2="55.7" y2="17.3"/><line x1="57.2" y1="13.0" x2="49.0" y2="13.0"/><line x1="58.9" y1="11.9" x2="55.7" y2="8.7"/><line x1="60.0" y1="10.2" x2="60.0" y2="2.0"/><line x1="61.1" y1="11.9" x2="64.3" y2="8.7"/></g><circle cx="60" cy="13" r="1.5" fill="#e2a52a"/></svg>';
  const MCM_RULE = '<svg class="mrule" viewBox="0 0 240 24" aria-hidden="true"><g stroke="#2f7d74" stroke-width="1.6" stroke-linecap="round"><line x1="6" y1="12" x2="96" y2="12"/><line x1="144" y1="12" x2="234" y2="12"/></g><circle cx="104" cy="12" r="2.6" fill="#c8432b"/><circle cx="136" cy="12" r="2.6" fill="#c8432b"/><g stroke="#e2a52a" stroke-width="1.6" stroke-linecap="round"><line x1="122.5" y1="12.0" x2="130.0" y2="12.0"/><line x1="121.0" y1="13.0" x2="123.9" y2="15.9"/><line x1="120.0" y1="14.5" x2="120.0" y2="22.0"/><line x1="119.0" y1="13.0" x2="116.1" y2="15.9"/><line x1="117.5" y1="12.0" x2="110.0" y2="12.0"/><line x1="119.0" y1="11.0" x2="116.1" y2="8.1"/><line x1="120.0" y1="9.5" x2="120.0" y2="2.0"/><line x1="121.0" y1="11.0" x2="123.9" y2="8.1"/></g><circle cx="120" cy="12" r="1.5" fill="#e2a52a"/></svg>';
  const MCM_DOT = '<svg class="mdot" viewBox="0 0 20 20" aria-hidden="true"><g stroke="#e2a52a" stroke-width="1.4" stroke-linecap="round"><line x1="12.0" y1="10.0" x2="18.0" y2="10.0"/><line x1="10.8" y1="10.8" x2="13.1" y2="13.1"/><line x1="10.0" y1="12.0" x2="10.0" y2="18.0"/><line x1="9.2" y1="10.8" x2="6.9" y2="13.1"/><line x1="8.0" y1="10.0" x2="2.0" y2="10.0"/><line x1="9.2" y1="9.2" x2="6.9" y2="6.9"/><line x1="10.0" y1="8.0" x2="10.0" y2="2.0"/><line x1="10.8" y1="9.2" x2="13.1" y2="6.9"/></g><circle cx="10" cy="10" r="1.5" fill="#e2a52a"/></svg>';
  const fmtPhone = (p) => { const x = String(p).replace(/\D/g, '').replace(/^1(?=\d{10}$)/, ''); return x.length === 10 ? `${x.slice(0, 3)}-${x.slice(3, 6)}-${x.slice(6)}` : p; };
  // Guests get the invite by text, so the printed page is the party menu with no QR code.
  // The RSVP line links back to the invite.
  async function printParty() {
    const url = await encodeMenu(partyData());
    const d = window.AL_partyGuest(curParty());
    d.d = partyRecipes().map((r) => [r.name, guestLine(r), r.zeroProof ? 1 : 0]);
    const area = $('#printArea');
    const foods = (sweet) => d.f.filter(([s]) => !!s === sweet);
    const sec = (head, items) => (items.length ? `<div class="psec">${esc(head)}</div>` + items.map((x, i) => `${i ? MCM_DOT : ''}<div class="drink"><b>${esc(x[0])}${x[2] ? ' <i>zero proof</i>' : ''}</b>${x[1] ? `<span>${esc(x[1])}</span>` : ''}</div>`).join('') : '');
    const ck = d.d.filter((x) => !x[2]), zp = d.d.filter((x) => x[2]);
    area.innerHTML = `<div class="pmenu mcm"><div class="pframe">${MCM_TREE}<div class="pkick">You’re invited</div><h1>${esc(d.t)}</h1>
      ${d.h ? `<div class="phost">Hosted by ${esc(d.h)}</div>` : ''}${MCM_RULE}
      ${d.dt ? `<div class="pdate">${esc(fmtDate(d.dt))}</div>` : ''}
      <div class="pstops">${d.st.map(([t, what, place, addr]) => `<div class="pstop">${t ? `<div class="ptime">${esc(fmtTime(t))}</div>` : ''}${what ? `<b>${esc(what)}</b>` : ''}${place ? `<span>${esc(place)}</span>` : ''}${addr ? `<a class="paddr" href="https://www.google.com/maps/search/?api=1&amp;query=${esc(encodeURIComponent(addr))}">${esc(addr)}</a><span class="prides">Rideshare: <a href="https://m.uber.com/ul/?action=setPickup&amp;pickup=my_location&amp;dropoff[formatted_address]=${esc(encodeURIComponent(addr))}">Uber</a> · <a href="https://lyft.com/ride?id=lyft">Lyft</a>${window.AL_waymoHere && window.AL_waymoHere(addr) ? ' · <a href="https://waymo.com/">Waymo</a>' : ''}</span>` : ''}</div>`).join('')}</div>
      ${d.go ? `<div class="pnote">${esc(d.go)}</div>` : ''}
      ${d.gv ? `<div class="pgive"><div class="pgtext"><b>${esc(d.gv[0])}</b><span>${esc(d.gv[1])}</span><a class="plink" href="${esc(d.gv[2])}">${esc(d.gv[3])}</a><span class="pgurl">${esc(d.gv[2].replace(/^https?:\/\/(www\.)?/, ''))}</span></div></div>` : ''}
      <div class="prsvp"><b>RSVP${d.rb ? ` by ${esc(d.rb)}` : ''}</b><a class="plink" href="${esc(url)}">Open the invite to RSVP</a>${d.rs ? `<span>or text <a href="sms:${esc(d.rs)}">${esc(fmtPhone(d.rs))}</a></span>` : ''}</div>
      ${MCM_RULE}
      <div class="pcols">${foods(false).length ? `<div class="pcol">${sec(d.fh[0], foods(false).map(([, n, ds]) => [n, ds]))}</div>` : ''}${d.d.length ? `<div class="pcol">${sec(d.fh[2], ck)}${sec('Zero proof', zp)}</div>` : ''}</div>
      ${foods(true).length ? `<div class="psweet"><div class="psec">${esc(d.fh[1])}</div><div class="prow">${foods(true).map(([, n, ds]) => `<div class="drink"><b>${esc(n)}</b>${ds ? `<span>${esc(ds)}</span>` : ''}</div>`).join('')}</div></div>` : ''}
      ${MCM_RULE}</div></div>`;
    readyToPrint(d.t);
  }
  // Her own checklist: how much food to make and the batch amounts for the guest count
  function sharePrep() {
    const P = curParty(), n = P.guests || 10;
    const food = (sweet) => P.food.filter((f) => !!f.sweet === sweet && f.name.trim()).map((f) => `☐ ${f.name}${f.qty ? `, ${f.qty}` : ''}`).join('\n');
    const drinks = partyRecipes().map((r) => `☐ ${r.name} for ${n}${r.keep ? `\n   ${r.keep}` : ''}\n` + r.ingredients.map((i) => `   ${scaleAmt(i.amt, n)} ${i.name}`.trimEnd()).join('\n')).join('\n');
    shareText(`${P.title} prep list`, `${P.title} prep list${P.date ? `, ${fmtDate(P.date)}` : ''}\n\n${(P.foodHead || 'Food').toUpperCase()}\n${food(false)}\n\n${(P.sweetHead || 'Desserts').toUpperCase()}\n${food(true)}\n\nDRINKS\n${drinks || 'No drinks picked yet.'}`);
  }

  // ── Party games ──────────────────────────────────────────────────────
  // Host only. Games never go on the guest link, the invite or the printed menu.
  const allGames = () => (window.AL_GAMES || []).concat(state.myGames || []);
  const gameById = (id) => allGames().find((g) => g.id === id);
  const catName = (c) => ((window.AL_GAME_CATS || []).find((x) => x[0] === c) || [c, 'My games'])[1];
  function partyGames(P) {
    if (!Array.isArray(P.games)) P.games = P.preset === 'holiday-2026' ? ['artie-boxing', 'artie-leftright'] : [];
    return P.games.map(gameById).filter(Boolean);
  }
  const lrMark = (t) => esc(t).replace(/\b(LEFT|RIGHT)\b/g, '<b class="lr">$1</b>');
  function openGames(P) {
    const cats = [['all', 'All']].concat(window.AL_GAME_CATS || [], [['mine', 'My games']]);
    const draw = () => {
      const c = ui.gameCat || 'all';
      const list = allGames().filter((g) => c === 'all' || (c === 'mine' ? g.mine : (g.cats || []).includes(c)));
      const on = P ? partyGames(P).map((g) => g.id) : [];
      openSheet(`<h2>Party games</h2>
        <p class="hint">Only you see these. Games never show on the guest link, the invite or the printed menu.${P ? ` Tick a game to add it to ${esc(P.title)}.` : ''} Tap a name for the rules.</p>
        <div class="chips">${cats.map(([k, n]) => `<button class="chip ${k === c ? 'on' : ''}" data-gcat="${k}">${esc(n)}</button>`).join('')}</div>
        ${list.length ? list.map((g) => `<div class="check">${P ? `<input type="checkbox" data-gpick="${esc(g.id)}" ${on.includes(g.id) ? 'checked' : ''} aria-label="Add ${esc(g.name)} to the party">` : ''}<button class="linkish grow game-row" data-gopen="${esc(g.id)}"><b>${g.artie ? '🐾 ' : ''}${esc(g.name)}</b><span class="hint">${esc([g.players && `${g.players} players`, g.time].filter(Boolean).join(' · '))}</span></button></div>`).join('') : '<div class="empty">No games here yet.</div>'}
        <button class="btn block" id="gAdd" style="margin-top:14px">＋ Add my own game</button>`, P ? () => render() : null);
      document.querySelectorAll('[data-gcat]').forEach((b) => b.addEventListener('click', () => { ui.gameCat = b.dataset.gcat; draw(); }));
      document.querySelectorAll('[data-gpick]').forEach((cb) => cb.addEventListener('change', () => {
        partyGames(P);
        P.games = P.games.filter((x) => x !== cb.dataset.gpick);
        if (cb.checked) P.games.push(cb.dataset.gpick);
        save();
      }));
      document.querySelectorAll('[data-gopen]').forEach((b) => b.addEventListener('click', () => openGame(b.dataset.gopen, P, draw)));
      $('#gAdd').onclick = () => editGame(null, P, draw);
    };
    draw();
  }
  function openGame(id, P, back) {
    const g = gameById(id); if (!g) return;
    const inParty = P && partyGames(P).some((x) => x.id === id);
    const list = (a) => a.map((x) => `<li>${esc(x)}</li>`).join('');
    openSheet(`${back ? '<button class="linkish" id="gBack">‹ All games</button>' : ''}
      <h2>${g.artie ? '🐾 ' : ''}${esc(g.name)}</h2>
      ${g.kicker ? `<p class="hint">${esc(g.kicker)}</p>` : ''}
      <p class="hint">${esc([g.players && `${g.players} players`, g.time, (g.cats || []).map(catName).join(', ')].filter(Boolean).join(' · '))}</p>
      ${g.needs && g.needs.length ? `<h3>You need</h3><ul class="steps-list">${list(g.needs)}</ul>` : ''}
      ${g.how && g.how.length ? `<h3>How to play</h3><ol class="steps-list">${list(g.how)}</ol>` : ''}
      ${g.rules && g.rules.length ? `<h3>House rules</h3><ul class="steps-list">${list(g.rules)}</ul>` : ''}
      ${g.tips ? `<h3>Host tips</h3><p>${esc(g.tips)}</p>` : ''}
      ${g.qa ? `<h3>Questions</h3><ol class="steps-list">${g.qa.map(([q, a]) => `<li>${esc(q)}${a ? `<br><span class="hint">Answer: ${esc(a)}</span>` : ''}</li>`).join('')}</ol>` : ''}
      ${g.story ? '<button class="btn block primary" id="gStory">📖 Read the story</button>' : ''}
      <div class="btn-row">${P ? `<button class="btn ${inParty ? '' : 'primary'}" id="gToggle">${inParty ? 'Remove from party' : 'Add to party'}</button>` : ''}<button class="btn" id="gShare">Send to my phone</button></div>
      ${g.mine ? '<div class="btn-row"><button class="btn small" id="gEdit">Edit</button><button class="btn small danger" id="gDel">Delete</button></div>' : ''}`, P ? () => render() : null);
    if (back) $('#gBack').onclick = back;
    if (g.story) $('#gStory').onclick = () => {
      openSheet(`<button class="linkish" id="gsBack">‹ Rules</button><h2>${esc(g.name)}</h2><p class="hint">Pass LEFT or RIGHT each time you read it.</p>
        <div class="story">${g.story.map((p) => `<p>${lrMark(p)}</p>`).join('')}</div>`, P ? () => render() : null);
      $('#gsBack').onclick = () => openGame(id, P, back);
    };
    if (P) $('#gToggle').onclick = () => {
      partyGames(P);
      P.games = inParty ? P.games.filter((x) => x !== id) : P.games.concat(id);
      save(); toast(inParty ? 'Removed from the party' : 'Added to the party'); openGame(id, P, back);
    };
    $('#gShare').onclick = () => shareText(g.name, gameText(g));
    if (g.mine) {
      $('#gEdit').onclick = () => editGame(g, P, back);
      $('#gDel').onclick = () => {
        if (!confirm(`Delete ${g.name}?`)) return;
        state.myGames = state.myGames.filter((x) => x !== g);
        partyList().forEach((x) => { if (Array.isArray(x.games)) x.games = x.games.filter((y) => y !== g.id); });
        save(); if (back) back(); else { closeSheet(); render(); }
      };
    }
  }
  function gameText(g) {
    const out = [g.name.toUpperCase()];
    if (g.kicker) out.push(g.kicker);
    if (g.players || g.time) out.push([g.players && `${g.players} players`, g.time].filter(Boolean).join(', '));
    if (g.needs && g.needs.length) out.push('', 'YOU NEED', ...g.needs.map((x) => `☐ ${x}`));
    if (g.how && g.how.length) out.push('', 'HOW TO PLAY', ...g.how.map((x, i) => `${i + 1}. ${x}`));
    if (g.rules && g.rules.length) out.push('', 'HOUSE RULES', ...g.rules.map((x) => `• ${x}`));
    if (g.tips) out.push('', `Host tips. ${g.tips}`);
    if (g.qa) out.push('', 'QUESTIONS', ...g.qa.map(([q, a], i) => `${i + 1}. ${q}${a ? `\n   Answer: ${a}` : ''}`));
    if (g.story) out.push('', 'THE STORY', ...g.story.map((p) => `${p}\n`));
    return out.join('\n');
  }
  function editGame(g, P, back) {
    const cats = window.AL_GAME_CATS || [];
    const cur = g || { cats: [] };
    openSheet(`<h2>${g ? 'Edit game' : 'Add my own game'}</h2>
      <p class="hint">Saved on this phone and in your backup file. Only you see it.</p>
      <label class="field">Game name<input id="geName" value="${esc(cur.name || '')}" placeholder="Reindeer Ring Toss"></label>
      <label class="field">One line about it (optional)<input id="geKick" value="${esc(cur.kicker || '')}"></label>
      <div class="row"><label class="field grow">Players<input id="gePl" value="${esc(cur.players || '')}" placeholder="6 to 12"></label><label class="field grow">Time<input id="geTime" value="${esc(cur.time || '')}" placeholder="15 min"></label></div>
      <p class="hint">Kind of game</p>
      <div class="chips" style="flex-wrap:wrap">${cats.map(([k, n]) => `<label class="chip"><input type="checkbox" data-gecat="${k}" ${(cur.cats || []).includes(k) ? 'checked' : ''}> ${esc(n)}</label>`).join('')}</div>
      <label class="field">You need, one per line<textarea id="geNeeds" rows="3">${esc((cur.needs || []).join('\n'))}</textarea></label>
      <label class="field">How to play, one step per line<textarea id="geHow" rows="5">${esc((cur.how || []).join('\n'))}</textarea></label>
      <label class="field">House rules, one per line (optional)<textarea id="geRules" rows="2">${esc((cur.rules || []).join('\n'))}</textarea></label>
      <label class="field">Host notes and prizes (optional)<textarea id="geTips" rows="3">${esc(cur.tips || '')}</textarea></label>
      <div class="btn-row"><button class="btn primary" id="geSave">Save game</button><button class="btn" id="geCancel">Cancel</button></div>`, P ? () => render() : null);
    const lines = (sel) => $(sel).value.split('\n').map((x) => x.trim()).filter(Boolean);
    $('#geCancel').onclick = () => (g ? openGame(g.id, P, back) : back ? back() : closeSheet());
    $('#geSave').onclick = () => {
      const name = $('#geName').value.trim();
      if (!name) { toast('Give the game a name'); return; }
      const d = { name, kicker: $('#geKick').value.trim(), players: $('#gePl').value.trim(), time: $('#geTime').value.trim(),
        cats: [...document.querySelectorAll('[data-gecat]:checked')].map((x) => x.dataset.gecat),
        needs: lines('#geNeeds'), how: lines('#geHow'), rules: lines('#geRules'), tips: $('#geTips').value.trim() };
      if (!Array.isArray(state.myGames)) state.myGames = [];
      let id;
      if (g) { Object.assign(g, d); id = g.id; } else { id = `my-${uid()}`; state.myGames.push(Object.assign({ id, mine: true }, d)); }
      if (P && !g) { partyGames(P); P.games.push(id); }
      save(); toast('Game saved'); openGame(id, P, back);
    };
  }
  // Printed host sheet: every picked game with supplies, rules and the story.
  // Drawn as real text so it runs onto as many pages as it needs and stays sharp.
  async function hostSheetPdf(P) {
    await loadScript('vendor/jspdf.umd.min.js');
    const gs = partyGames(P);
    const pdf = new window.jspdf.jsPDF({ unit: 'pt', format: 'letter' });
    const PW = 612, PH = 792, M = 54, W = PW - 2 * M;
    const RED = [181, 48, 43], TEAL = [31, 111, 107], INK = [34, 34, 34], GREY = [110, 110, 110];
    // Standard PDF fonts have no emoji or box characters
    const clean = (t) => String(t || '').replace(/[\u{1F300}-\u{1FAFF}☀-➿️]/gu, '').replace(/[☐☑]/g, '').trim();
    let y = M, page = 1;
    const foot = () => { pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8); pdf.setTextColor(...GREY); pdf.text(`${clean(P.title)} · Host only · Page ${page}`, PW / 2, PH - 28, { align: 'center' }); };
    const newPage = () => { foot(); pdf.addPage(); page++; y = M; };
    const need = (h) => { if (y + h > PH - M) newPage(); };
    const para = (t, { size = 10.5, style = 'normal', color = INK, x = M, w = W, gap = 4, lh = 1.35 } = {}) => {
      pdf.setFont('helvetica', style); pdf.setFontSize(size); pdf.setTextColor(...color);
      pdf.splitTextToSize(clean(t), w).forEach((ln) => { need(size * lh); pdf.text(ln, x, y + size); y += size * lh; });
      y += gap;
    };
    const head = (t) => { need(40); y += 6; pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9); pdf.setTextColor(...TEAL); pdf.setCharSpace(1.2); pdf.text(clean(t).toUpperCase(), M, y + 9); pdf.setCharSpace(0); y += 16; };
    const box = (t) => { need(16); pdf.setDrawColor(...INK); pdf.setLineWidth(0.8); pdf.rect(M + 2, y + 2, 9, 9); para(t, { x: M + 20, w: W - 20, gap: 3 }); };
    const num = (t, i) => { pdf.setFont('helvetica', 'bold'); pdf.setFontSize(10.5); pdf.setTextColor(...RED); need(14); pdf.text(`${i}.`, M + 2, y + 10.5); para(t, { x: M + 20, w: W - 20, gap: 3 }); };
    // Read-aloud story in large type with LEFT and RIGHT in bold red
    const story = (paras) => {
      const size = 13, lh = size * 1.42;
      paras.forEach((p) => {
        let x = M; need(lh);
        clean(p).split(/\s+/).forEach((word) => {
          const hot = /\b(LEFT|RIGHT)\b/.test(word);
          pdf.setFont('helvetica', hot ? 'bold' : 'normal'); pdf.setFontSize(size); pdf.setTextColor(...(hot ? RED : INK));
          const ww = pdf.getTextWidth(word), sp = pdf.getTextWidth(' ');
          if (x > M && x + ww > M + W) { y += lh; x = M; need(lh); }
          pdf.text(word, x, y + size); x += ww + sp;
        });
        y += lh + 5;
      });
    };
    // Title block
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9); pdf.setTextColor(...RED); pdf.setCharSpace(2);
    pdf.text('HOST ONLY  ·  NOT FOR GUESTS', PW / 2, y + 9, { align: 'center' }); pdf.setCharSpace(0); y += 22;
    pdf.setFontSize(24); pdf.setTextColor(...INK); pdf.text(`${clean(P.title)} Games`, PW / 2, y + 22, { align: 'center' }); y += 32;
    const sub = [fmtDate(P.date), P.guests ? `${P.guests} guests` : '', `${gs.length} game${gs.length === 1 ? '' : 's'}`].filter(Boolean).join('  ·  ');
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(11); pdf.setTextColor(...GREY); pdf.text(sub, PW / 2, y + 11, { align: 'center' }); y += 22;
    pdf.setDrawColor(...RED); pdf.setLineWidth(1.5); pdf.line(M + W / 3, y, M + 2 * W / 3, y); y += 14;
    head('Get ready');
    [...new Set(gs.flatMap((g) => g.needs || []))].filter((x) => !/^this (story|list)/i.test(x)).forEach(box);
    head('Order of play');
    gs.forEach((g, i) => num(`${clean(g.name)}${g.time ? `  (${g.time})` : ''}`, i + 1));
    gs.forEach((g) => {
      need(160); if (y > M) { y += 10; pdf.setDrawColor(...TEAL); pdf.setLineWidth(0.6); pdf.line(M, y, M + W, y); y += 16; }
      pdf.setFont('helvetica', 'bold'); pdf.setFontSize(18); pdf.setTextColor(...RED); pdf.text(clean(g.name), M, y + 18); y += 26;
      const meta = [g.kicker, g.players && `${g.players} players`, g.time].filter(Boolean).join('  ·  ');
      if (meta) para(meta, { size: 10, style: 'italic', color: GREY, gap: 6 });
      if (g.needs && g.needs.length) { head('You need'); g.needs.forEach(box); }
      if (g.how && g.how.length) { need(40 + Math.min(g.how.length, 4) * 16); head('How to play'); g.how.forEach((t, i) => num(t, i + 1)); }
      if (g.rules && g.rules.length) { need(40 + g.rules.length * 16); head('House rules'); g.rules.forEach((t) => para(`•  ${t}`, { x: M + 4, w: W - 4, gap: 3 })); }
      if (g.tips) { need(56); head('Host tips'); para(g.tips); }
      if (g.qa) { head('Questions'); g.qa.forEach(([q, a], i) => { need(a ? 34 : 16); num(q, i + 1); if (a) para(`Answer: ${a}`, { x: M + 20, w: W - 20, size: 9.5, style: 'italic', color: TEAL, gap: 5 }); }); }
      if (g.story) { newPage(); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(18); pdf.setTextColor(...RED); pdf.text(`${clean(g.name)}: read aloud`, M, y + 18); y += 28; para('Pass one person LEFT or RIGHT every time you read the word.', { size: 10, style: 'italic', color: GREY, gap: 12 }); story(g.story); }
    });
    foot();
    const name = `${clean(P.title).replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-') || 'Party'}-host-games`;
    return new File([pdf.output('blob')], `${name}.pdf`, { type: 'application/pdf' });
  }
  async function printHostSheet(P) {
    if (!partyGames(P).length) { toast('Pick some games first'); return; }
    openSheet(`<h2>Host game sheet</h2><p class="hint" id="hsMsg">Making the PDF…</p>
      <div class="btn-row"><button class="btn primary" id="hsGo" disabled>🖨️ Print or share</button><a class="btn" id="hsOpen" hidden>Open PDF</a></div>`, () => render());
    let file; try { file = await hostSheetPdf(P); } catch (e) { file = null; }
    const msg = $('#hsMsg'), btn = $('#hsGo'), open = $('#hsOpen');
    if (!msg) return;
    if (!file) { msg.textContent = 'The PDF could not be made. Use Send my game plan instead.'; return; }
    const url = URL.createObjectURL(file); open.href = url; open.download = file.name;
    btn.disabled = false;
    const canShare = navigator.canShare && navigator.canShare({ files: [file] }) && matchMedia('(pointer: coarse)').matches;
    msg.textContent = 'Your games with supplies, rules and the read-aloud story. Only for you and your co-host.';
    if (canShare) { btn.onclick = () => navigator.share({ files: [file], title: file.name }).catch(() => {}); open.hidden = false; }
    else { btn.textContent = '🖨️ Open to print'; btn.onclick = () => { if (!window.open(url, '_blank')) location.href = url; }; }
  }
  function shareGamePlan(P) {
    const gs = partyGames(P);
    if (!gs.length) { toast('Pick some games first'); return; }
    const needs = [...new Set(gs.flatMap((g) => g.needs || []))];
    shareText(`${P.title} games`, `${P.title} games${P.date ? `, ${fmtDate(P.date)}` : ''}\nHost only\n\nGET READY\n${needs.map((x) => `☐ ${x}`).join('\n')}\n\n${gs.map(gameText).join('\n\n────────\n\n')}`);
  }

  // ── Where to buy ─────────────────────────────────────────────────────
  // No store shares live stock without a paid account, so these are search
  // links aimed at the person's zip code. They work anywhere in the US.
  // Store brands are only sold at their own chain (from the old wine finder)
  const STORE_BRANDS = [[/kirkland/i, 'Costco'], [/trader joe/i, 'Trader Joe’s'], [/whole foods|365 by/i, 'Whole Foods'], [/h-e-b|\bheb\b/i, 'H-E-B'], [/\baldi\b/i, 'Aldi'], [/\blidl\b/i, 'Lidl']];
  function buyLinks(name, zip) {
    const q = encodeURIComponent(name), z = encodeURIComponent(zip || '');
    const sb = STORE_BRANDS.find(([re]) => re.test(name));
    if (sb) return [[`${sb[1]} near me`, `${name} is a ${sb[1]} brand, so only ${sb[1]} carries it.`, `https://www.google.com/maps/search/${encodeURIComponent(sb[1])}+near+${z}`]];
    return [
      ['Stores near me', 'Searches stores around your zip. Big chains often show “in stock nearby.”', `https://www.google.com/search?q=${q}+near+${z}`],
      ['Map of liquor and wine stores', 'Shops around your zip on Google Maps.', `https://www.google.com/maps/search/liquor+and+wine+store+near+${z}`],
      ['Compare prices', 'Wine-Searcher lists shops and prices for one bottle.', `https://www.wine-searcher.com/find/${q}`],
      ['Total Wine', 'Pick your nearest store on their site to see if it’s in stock.', `https://www.totalwine.com/search/all?text=${q}`],
      ['Delivery', 'Instacart shows what stores near your address can deliver.', `https://www.instacart.com/store/s?k=${q}`],
    ];
  }
  function openBuy(name) {
    const draw = () => {
      const zip = state.zip;
      openSheet(`<h2>Find ${esc(name)}</h2>
        <label class="field">Your zip code<input id="zipIn" inputmode="numeric" maxlength="5" value="${esc(zip)}" placeholder="78201"></label>
        ${/^\d{5}$/.test(zip) ? `<p class="hint">These open a search for stores near ${esc(zip)}. They can’t promise the bottle is on the shelf, so call ahead for anything rare.</p>
        <div class="buy-list">${buyLinks(name, zip).map(([t, d, u]) => `<a class="buy" href="${esc(u)}" target="_blank" rel="noopener"><b>${esc(t)}</b><span>${esc(d)}</span></a>`).join('')}</div>` : '<p class="hint">Type your 5-digit zip code to see stores near you. It’s saved on this device only.</p>'}`);
      const zi = $('#zipIn');
      zi.addEventListener('input', () => { const v = zi.value.replace(/\D/g, '').slice(0, 5); if (v.length === 5 && v !== state.zip) { state.zip = v; save(); draw(); } });
      if (!/^\d{5}$/.test(zip)) setTimeout(() => zi.focus(), 250);
    };
    draw();
  }

  // ── Shop tab ─────────────────────────────────────────────────────────
  function addShop(name, key) {
    if (state.shop.some((s) => !s.done && s.name.toLowerCase() === name.toLowerCase())) return;
    state.shop.push({ id: uid(), name, key: key || null, done: false });
  }
  function renderShop(v) {
    const have = stockedKeys();
    const low = state.bottles.filter((b) => (b.level === 'low' || b.level === 'out') && (b.qty || 1) === 1 && !b.noShop);
    // Which single missing ingredient unlocks the most drinks?
    const unlock = {};
    allRecipes().forEach((r) => {
      const c = check(r, have);
      if (c.missing.length === 1 && c.missing[0].keys.length) { const k = c.missing[0].keys[0]; (unlock[k] = unlock[k] || []).push(r.name); }
    });
    const hidden = state.hideIdeas || [];
    const ideas = Object.entries(unlock).filter(([k]) => !hidden.includes(k)).sort((a, b) => b[1].length - a[1].length).slice(0, 10);
    v.innerHTML = `
      <h2>Shopping list</h2>
      <p class="intro">Bottles you marked ¼ or Out, your own items, and the purchases that would unlock the most drinks. Tap 📍 to find a store near you, or ✕ to take something off the list.</p>
      <h3>Running low <span class="count">${low.length}</span></h3>
      ${low.length ? low.map((b) => `<div class="check"><span class="grow">${esc(b.name)} <span class="pill">${b.level === 'out' ? 'out' : '¼ left'}</span></span><button class="btn small" data-buy="${esc(b.name)}" aria-label="Find ${esc(b.name)} nearby">📍</button><button class="btn small" data-restock="${esc(b.id)}">Bought it</button><button class="btn small danger" data-unlow="${esc(b.id)}" aria-label="Remove ${esc(b.name)} from the list">✕</button></div>`).join('') : '<p class="hint">Nothing marked Low or Out.</p>'}
      <h3>My list</h3>
      <div class="row"><input class="search grow" id="shopIn" placeholder="Add an item"><button class="btn" id="shopAdd">Add</button></div>
      ${state.shop.map((s) => `<div class="check ${s.done ? 'done' : ''}"><label class="row grow"><input type="checkbox" data-shop="${esc(s.id)}" ${s.done ? 'checked' : ''}><span class="grow">${esc(s.name)}</span></label>${s.done ? '' : `<button class="btn small" data-buy="${esc(s.name)}" aria-label="Find ${esc(s.name)} nearby">📍</button>`}<button class="btn small danger" data-sdel="${esc(s.id)}" aria-label="Delete ${esc(s.name)}">✕</button></div>`).join('')}
      ${state.shop.some((s) => s.done) ? '<button class="btn small" id="clearDone">Clear checked items</button>' : ''}
      ${ideas.length ? `<h3>Buy one, unlock more</h3>${ideas.map(([k, names]) => `<div class="check"><span class="grow"><b>${esc(label(k))}</b><br><span class="hint">${esc(names.join(', '))}</span></span><button class="btn small" data-idea="${k}">+ List</button><button class="btn small danger" data-hideidea="${k}" aria-label="Hide this idea">✕</button></div>`).join('')}` : ''}
      <div class="btn-row"><button class="btn" id="shareList">Share list</button></div>`;
    v.querySelectorAll('[data-restock]').forEach((b) => b.addEventListener('click', () => { state.bottles.find((x) => x.id === b.dataset.restock).level = 'full'; save(); render(); toast('Marked Full'); }));
    const add = () => { const i = $('#shopIn', v); if (i.value.trim()) { addShop(i.value.trim(), guessKey(i.value) || null); save(); render(); } };
    $('#shopAdd', v).onclick = add;
    $('#shopIn', v).addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
    v.querySelectorAll('[data-shop]').forEach((c) => c.addEventListener('change', () => {
      const s = state.shop.find((x) => x.id === c.dataset.shop); s.done = c.checked; save();
      if (s.done && s.key && !state.bottles.some((b) => b.key === s.key && b.level !== 'out') && confirm(`Add ${s.name} to My Bar?`)) {
        state.bottles.push({ id: uid(), name: s.name, key: s.key, level: 'full', barcode: '', size: '', added: new Date().toISOString().slice(0, 10) }); save();
      }
      render();
    }));
    v.querySelectorAll('[data-buy]').forEach((b) => b.addEventListener('click', () => openBuy(b.dataset.buy)));
    const cd = $('#clearDone', v); if (cd) cd.onclick = () => { state.shop = state.shop.filter((s) => !s.done); save(); render(); };
    v.querySelectorAll('[data-sdel]').forEach((b) => b.addEventListener('click', () => { state.shop = state.shop.filter((x) => x.id !== b.dataset.sdel); save(); render(); toast('Deleted'); }));
    v.querySelectorAll('[data-unlow]').forEach((b) => b.addEventListener('click', () => { const x = state.bottles.find((y) => y.id === b.dataset.unlow); x.noShop = true; save(); render(); toast(`${x.name} removed from the list`); }));
    v.querySelectorAll('[data-hideidea]').forEach((b) => b.addEventListener('click', () => { state.hideIdeas = (state.hideIdeas || []).concat(b.dataset.hideidea); save(); render(); }));
    v.querySelectorAll('[data-idea]').forEach((b) => b.addEventListener('click', () => { addShop(label(b.dataset.idea), b.dataset.idea); save(); render(); toast('Added'); }));
    $('#shareList', v).onclick = () => {
      const lines = low.map((b) => '• ' + b.name).concat(state.shop.filter((s) => !s.done).map((s) => '• ' + s.name));
      shareText('Shopping list', lines.length ? 'Bar shopping list\n' + lines.join('\n') : 'Nothing on the list.');
    };
  }

  // ── Settings tab ─────────────────────────────────────────────────────────
  const APP_VERSION = '66';
  // Home screen apps have no reload button, so this pulls the newest files and reloads.
  async function refreshApp() {
    toast('Checking for updates…');
    try {
      const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
      if (reg) await reg.update();
    } catch (e) {}
    window.__reloaded = true;
    setTimeout(() => location.reload(), 400);
  }

  function renderMore(v) {
    v.innerHTML = `
      <h2>Settings</h2>
      <button class="btn block" id="guideBtn">How to use Artemis Lounge</button>
      <label class="field">Name of your bar<input id="barIn" value="${esc(state.barName)}"></label>
      <label class="field">Your zip code, for finding stores near you<input id="zipMore" inputmode="numeric" maxlength="5" value="${esc(state.zip)}" placeholder="78201"></label>
      <label class="check"><input type="checkbox" id="bigMore" ${state.bigText ? 'checked' : ''}><span class="grow">Larger text everywhere</span></label>
      <h3>Updates</h3>
      <p class="hint">The app checks for a new version each time it opens. Tap below, or the ↻ button at the top, to check right now. Your bar stays saved.</p>
      <button class="btn block" id="updBtn">Check for updates</button>
      <p class="hint" id="verLbl">Version ${APP_VERSION}</p>
      <h3>Backup</h3>
      <p class="hint">Your bar is saved on this device. Save a backup file now and then, and use it to move to a new phone. The backup includes your drink photos.</p>
      <div class="btn-row"><button class="btn" id="backup">Save backup file</button><button class="btn" id="restore">Restore from file</button></div>
      <input type="file" id="restoreFile" accept="application/json,.json" hidden>
      <h3>Install on your phone</h3>
      <p class="hint">iPhone: tap Share, then “Add to Home Screen”. Android: tap the menu, then “Install app” or “Add to Home screen”.</p>
      <h3>Start over</h3>
      <button class="btn small danger" id="reset">Erase everything on this phone</button>
      <p class="hint" style="margin-top:28px">Artemis Lounge is free to use. Each person’s bar stays on their own phone and is never uploaded.</p>`;
    $('#barIn', v).addEventListener('change', (e) => { state.barName = e.target.value.trim() || 'Artemis Lounge'; save(); render(); });
    $('#zipMore', v).addEventListener('change', (e) => { const z = e.target.value.replace(/\D/g, '').slice(0, 5); state.zip = z; save(); toast(z.length === 5 ? 'Zip code saved' : 'Zip code cleared'); });
    $('#guideBtn', v).onclick = openGuide;
    $('#updBtn', v).onclick = refreshApp;
    $('#bigMore', v).onchange = (e) => { state.bigText = e.target.checked; save(); render(); };
    $('#backup', v).onclick = backup;
    $('#restore', v).onclick = () => $('#restoreFile', v).click();
    $('#restoreFile', v).addEventListener('change', (e) => restore(e.target.files[0]));
    $('#reset', v).onclick = () => { if (confirm('Erase your bar, menu and list on this phone? Save a backup first if unsure.')) { state = blank(); save(); render(); } };
  }

  async function backup() {
    const data = Object.assign({ app: 'artemis-lounge', version: 1, exported: new Date().toISOString() }, state);
    try { const ph = await photosForBackup(); if (Object.keys(ph).length) data.photos = ph; } catch (e) { /* back up without photos */ }
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `Artemis-Lounge-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function restore(file) {
    if (!file) return;
    const fr = new FileReader();
    fr.onload = async () => {
      try {
        const d = JSON.parse(fr.result);
        if (d.app !== 'artemis-lounge' || !Array.isArray(d.bottles)) throw new Error('not a backup');
        if (!confirm(`Replace what's on this phone with ${d.bottles.length} bottles from the file?`)) return;
        const photos = d.photos;
        state = Object.assign(blank(), d); delete state.app; delete state.version; delete state.exported; delete state.photos;
        state.menu = Object.assign(blank().menu, state.menu || {});
        save(); await restorePhotos(photos); render(); toast('Restored');
      } catch (e) { toast('That file is not an Artemis Lounge backup'); }
    };
    fr.readAsText(file);
  }

  // ── Reading a recipe from a screenshot ──────────────────────────────
  // Text reading runs on the phone with Tesseract (files in ocr/), so the
  // screenshot is never uploaded. It loads only the first time it's used.
  let ocrLib = null;
  function loadOcr() {
    if (ocrLib) return ocrLib;
    ocrLib = new Promise((res, rej) => {
      const sc = document.createElement('script');
      sc.src = 'ocr/tesseract.min.js';
      sc.onload = () => res(window.Tesseract);
      sc.onerror = () => { ocrLib = null; rej(new Error('ocr')); };
      document.head.appendChild(sc);
    });
    return ocrLib;
  }
  async function readImageText(blob, onPct = () => {}, sparse = false) {
    const T = await loadOcr();
    const w = await T.createWorker('eng', 1, {
      workerPath: new URL('ocr/worker.min.js', location.href).href, corePath: new URL('ocr/', location.href).href, langPath: new URL('ocr/', location.href).href,
      logger: (m) => { if (m.status === 'recognizing text') onPct(Math.round(m.progress * 100)); },
    });
    try {
      // Labels have scattered words in big fonts, which reads better as sparse text
      if (sparse) await w.setParameters({ tessedit_pageseg_mode: '11' });
      return (await w.recognize(blob)).data.text;
    } finally { w.terminate(); }
  }
  const ING_LINE = /^([\d½¼¾⅓⅔⅛]|(one|two|three|half|a|an)\s+(dash|splash|pinch|barspoon|ounce|oz|cup|teaspoon|tablespoon|slice|sprig|wedge|few|handful)|(dash|dashes|splash|pinch|top|barspoon)\b)|\b(\d+(\.\d+)?\s?(oz|ml|cl)|ounces?|tsp|tbsp|teaspoons?|tablespoons?|cups?|parts?|dashes)\b/i;
  const HEADING = /^(ingredients?|method|instructions?|directions?|steps?|how to make( it)?|garnish|recipe|you('ll)? need|preparation)\s*:?$/i;
  function parseRecipeText(text) {
    const lines = text.split('\n').map((l) => l.replace(/^[\s•●▪◦·*\-–—«»©®~>]+/, '').replace(/(\d)\s?0z\b/g, '$1 oz').replace(/\s+/g, ' ').trim()).filter((l) => l.length > 1);
    const out = { name: '', ings: [], steps: [], garnish: '' };
    for (const l of lines) {
      if (HEADING.test(l)) continue;
      const g = l.match(/^garnish(?: with)?\s*:?\s*(.+)$/i);
      if (g && !out.garnish) { out.garnish = g[1]; continue; }
      if (ING_LINE.test(l) && l.length < 70) { out.ings.push(l); continue; }
      // Titles often wrap onto a second line, so join short lines at the top
      if (!out.ings.length && !out.steps.length && (out.name + ' ' + l).length < 48 && !/[.!?:]$/.test(l)) { out.name = (out.name + ' ' + l).trim(); continue; }
      out.steps.push(l);
    }
    return { name: out.name, ings: out.ings.join('\n'), steps: out.steps.join(' '), garnish: out.garnish };
  }


  // ── Drink search (TheCocktailDB) ─────────────────────────────────────
  // Free test key "1". A found drink opens in the recipe form so she can check it
  // before saving, and then it is one of her own recipes (shareable by link).
  const CDB = 'https://www.thecocktaildb.com/api/json/v1/1/';
  async function cdb(path) {
    const res = await fetch(CDB + path);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const j = await res.json();
    return Array.isArray(j.drinks) ? j.drinks : [];
  }
  // "3 cl" and "30 ml" become ounces, rounded to the nearest quarter
  function toOz(measure) {
    const m = (measure || '').trim().replace(/\s+/g, ' ');
    const metric = m.match(/^([\d.]+)\s*(cl|ml)\b(.*)$/i);
    if (!metric) return m;
    const oz = parseFloat(metric[1]) / (metric[2].toLowerCase() === 'cl' ? 2.957 : 29.57);
    const q = Math.max(0.25, Math.round(oz * 4) / 4), whole = Math.floor(q), part = { 0.25: '¼', 0.5: '½', 0.75: '¾' }[q - whole] || '';
    return `${whole || ''}${part} oz${metric[3]}`.trim();
  }
  function cdbToDraft(d) {
    const ings = [];
    for (let i = 1; i <= 15; i++) {
      const name = (d['strIngredient' + i] || '').trim();
      if (name) ings.push([toOz(d['strMeasure' + i]), name].filter(Boolean).join(' '));
    }
    const steps = (d.strInstructions || '').trim(), low = steps.toLowerCase();
    const method = /\bstir/.test(low) ? 'Stir' : /\bmuddle/.test(low) ? 'Muddle' : /\bshake/.test(low) ? 'Shake' : 'Build';
    const firstSpirit = ings.map((l) => guessKey(l)).find((k) => k && ING[k] && ING[k].group === 'Spirits');
    return { name: d.strDrink || '', base: firstSpirit ? label(firstSpirit) : '', ings: ings.join('\n'), glass: d.strGlass || '', method, steps };
  }
  async function addFromOnline(id) {
    toast('Getting the recipe…');
    let d;
    try { d = (await cdb('lookup.php?i=' + encodeURIComponent(id)))[0]; } catch (e) { d = null; }
    if (!d) { toast('Could not get that recipe. Check your connection and try again.'); return; }
    const x = cdbToDraft(d);
    editRecipe();
    const set = (fid, v) => { const el = $('#' + fid); if (el && v) el.value = v; };
    set('rName', x.name); set('rBase', x.base); set('rIngs', x.ings); set('rGlass', x.glass); set('rMethod', x.method); set('rSteps', x.steps);
    const msg = $('#shotMsg'); if (msg) msg.textContent = 'Found online at TheCocktailDB. Check the amounts and ingredients, fix anything you like, then save it to your recipes.';
  }
  function findOnline() {
    openSheet(`<h2>Find drinks online</h2>
      <p class="hint">Type a drink name, like Paloma, or an ingredient you have, like Mezcal. Tap a drink to check it and save it to your recipes. Needs a connection.</p>
      <input class="search" id="oq" type="search" placeholder="Drink name or ingredient" autocomplete="off" enterkeyhint="search">
      <div class="btn-row"><button class="btn primary" id="oGo">Search</button></div>
      <div id="oRes"></div>
      <p class="hint">Recipes from TheCocktailDB.com.</p>`);
    const q = $('#oq'), out = $('#oRes');
    setTimeout(() => q.focus(), 250);
    const mine = new Set(state.custom.map((r) => r.name.toLowerCase()));
    const row = (d) => `<button class="card" data-cdb="${esc(d.idDrink)}"><div class="title">${esc(d.strDrink)}</div>${mine.has((d.strDrink || '').toLowerCase()) ? '<div class="meta">Already in your recipes</div>' : ''}</button>`;
    const go = async () => {
      const t = q.value.trim(); if (!t) return;
      out.innerHTML = '<p class="hint">Searching…</p>';
      const [byName, byIng] = await Promise.allSettled([cdb('search.php?s=' + encodeURIComponent(t)), cdb('filter.php?i=' + encodeURIComponent(t))]);
      if (byName.status === 'rejected' && byIng.status === 'rejected') { out.innerHTML = '<p class="hint">Could not reach the drink list. Check your connection and try again.</p>'; return; }
      const names = byName.status === 'fulfilled' ? byName.value : [];
      const seen = new Set(names.map((d) => d.idDrink));
      const withIng = (byIng.status === 'fulfilled' ? byIng.value : []).filter((d) => !seen.has(d.idDrink)).sort((a, b) => a.strDrink.localeCompare(b.strDrink));
      out.innerHTML = (names.length ? `<h3>Drinks named “${esc(t)}” <span class="count">${names.length}</span></h3><div class="list">${names.map(row).join('')}</div>` : '') +
        (withIng.length ? `<h3>Drinks with ${esc(t)} <span class="count">${withIng.length}</span></h3><div class="list">${withIng.map(row).join('')}</div>` : '') ||
        `<p class="hint">Nothing found for “${esc(t)}”. Try a shorter name, or one ingredient like Gin or Lime.</p>`;
      out.querySelectorAll('[data-cdb]').forEach((b) => b.addEventListener('click', () => addFromOnline(b.dataset.cdb)));
    };
    $('#oGo').onclick = go;
    q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); q.blur(); go(); } });
  }

  function editRecipe(r) {
    r = r && r.custom ? r : null;
    const shotKey = (id) => 'shot:' + id;
    const oldShot = r && photoURL[shotKey(r.id)];
    let shot = null;
    const ingText = r ? r.ingredients.map((i) => [i.amt, i.name].filter(Boolean).join(' ')).join('\n') : '';
    openSheet(`<h2>${r ? 'Edit recipe' : 'Add a recipe'}</h2>
      <div class="shot-box">
        <button class="btn block" id="shotBtn">📷 ${oldShot ? 'Change screenshot' : 'Add from a screenshot'}</button>
        <input type="file" id="shotIn" accept="image/*" hidden>
        <img id="shotPrev" class="shot-prev" alt="Recipe screenshot" ${oldShot ? `src="${oldShot}"` : 'hidden'}>
        <p class="hint" id="shotMsg">${oldShot ? 'Your screenshot is saved with this recipe.' : 'Found a drink online? Pick a screenshot of it. The app reads the words and fills in what it can, and keeps the screenshot with the recipe. Check the boxes before you save.'}</p>
      </div>
      <label class="field">Name<input id="rName" value="${esc(r ? r.name : '')}"></label>
      <label class="field">Main spirit<input id="rBase" placeholder="Gin" value="${esc(r ? r.base : '')}"></label>
      <label class="field">Ingredients, one per line with the amount first<textarea id="rIngs" rows="5" placeholder="2 oz Gin&#10;¾ oz Lime Juice&#10;¾ oz Simple Syrup">${esc(ingText)}</textarea></label>
      <label class="field">Glass<input id="rGlass" placeholder="Coupe" value="${esc(r ? r.glass : '')}"></label>
      <label class="field">Method<select id="rMethod">${['Shake', 'Stir', 'Build', 'Muddle'].map((m) => `<option ${r && r.method === m ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
      <label class="field">Garnish<input id="rGarnish" value="${esc(r ? r.garnish : '')}"></label>
      <label class="field">How to make it<textarea id="rSteps" rows="4">${esc(r ? r.steps : '')}</textarea></label>
      <div class="btn-row"><button class="btn primary" id="rSave">Save recipe</button></div>`);
    const msg = $('#shotMsg');
    $('#shotBtn').onclick = () => $('#shotIn').click();
    $('#shotIn').addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { shot = await shrinkImage(f, 1800); } catch (err) { toast('Could not open that picture'); return; }
      const prev = $('#shotPrev'); prev.src = URL.createObjectURL(shot); prev.hidden = false;
      msg.textContent = 'Reading the screenshot… The first time takes a little longer.';
      try {
        const p = parseRecipeText(await readImageText(shot, (n) => { msg.textContent = `Reading the screenshot… ${n}%`; }));
        const fill = (id, v) => { const el = $('#' + id); if (v && !el.value.trim()) el.value = v; };
        fill('rName', p.name); fill('rIngs', p.ings); fill('rSteps', p.steps); fill('rGarnish', p.garnish);
        const m = $('#rMethod'), all = p.steps.toLowerCase();
        if (!r && /\bstir/.test(all)) m.value = 'Stir'; else if (!r && /\bmuddle/.test(all)) m.value = 'Muddle'; else if (!r && /\bshake/.test(all)) m.value = 'Shake'; else if (!r && /\b(build|top with|pour)/.test(all)) m.value = 'Build';
        msg.textContent = p.ings || p.steps ? 'Done. Check the boxes below and fix anything it misread. The screenshot will be saved with the recipe.' : 'I could not find a recipe in the words. The screenshot will still be saved, so type in the parts you need.';
      } catch (err) {
        msg.textContent = 'The text reader could not load. Check your connection and try again, or type the recipe in. The screenshot will still be saved.';
      }
    });
    $('#rSave').onclick = async () => {
      const g = (id) => $('#' + id).value.trim();
      if (!g('rName')) { toast('Give it a name'); $('#rName').focus(); return; }
      const ingredients = g('rIngs').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
        const m = l.match(/^((?:[\d.\/½¼¾⅓⅔]+\s*)+(?:oz|ml|cl|dashes|dash|barspoon|tsp|tbsp|cups?)?|top|dash|splash)\s+(.*)$/i);
        const amt = m ? m[1] : '', name = m ? m[2] : l, key = guessKey(name);
        return { amt, name, keys: key ? [key] : [], optional: /optional/i.test(l) };
      });
      const id = r ? r.id : 'my-' + uid();
      const rec = { id, custom: true, name: g('rName'), base: g('rBase'), category: '', glass: g('rGlass'), method: g('rMethod'), garnish: g('rGarnish'), difficulty: '', steps: g('rSteps'), source: r ? r.source : '', ingredients };
      if (r) state.custom = state.custom.map((x) => (x.id === id ? rec : x)); else state.custom.push(rec);
      save();
      if (shot) { try { await setPhoto(shotKey(id), shot); } catch (err) { toast('The screenshot could not be saved on this phone'); } }
      closeSheet(); render(); toast('Recipe saved');
    };
  }

  // ── How-to guide ─────────────────────────────────────────────────────
  const GUIDE = [
    ['🍾', 'Stock your bar', 'Go to <b>My Bar</b> and tap <b>Scan a bottle</b>. Scan with your Bluetooth scanner or the phone camera. No luck? Tap <b>Photo of the label</b> and snap the front of the bottle, or <b>Photo of the barcode</b>. You can also type the number. No barcode? Tap <b>Add by name</b>. Then choose what the bottle is, for example Gin or Coffee Liqueur. That choice is how recipes know you have it. Not in the list? Pick <b>Not listed? Name it yourself</b> and type it in, like Peppermint Vodka. Recipes you add later will find it.'],
    ['🗂️', 'Find things fast', 'At the top of <b>My Bar</b>, tap a category like <b>Spirits</b>, <b>Wine</b>, <b>Beer &amp; Cider</b>, <b>Mixers &amp; Juices</b> or <b>Garnish &amp; Fresh</b> to see just those. Adding from a category puts the new bottle there.'],
    ['↻', 'Refresh', 'Tap the <b>↻</b> button at the top to refresh and get the newest version. Your bar stays saved. You can also use <b>Settings</b> &gt; <b>Check for updates</b>.'],
    ['🎚️', 'Keep levels current', 'Every bottle has level buttons: <b>Full</b>, <b>¾</b>, <b>Half</b>, <b>¼</b> and <b>Out</b>. Tap <b>¼</b> when a bottle runs down and it goes on your Shop list. Tap <b>Out</b> when it’s empty and recipes stop counting it. Have more than one of the same bottle? Use <b>−</b> and <b>+</b> to set how many. When you tap <b>Out</b> and you have a spare, the app opens the next bottle for you.'],
    ['🍸', 'Find a drink', 'The <b>Make</b> tab lists what you can mix right now. Below that, <b>One bottle away</b> shows what a single purchase would unlock. Tap any drink for the full recipe. While you mix, tap <b>Larger text</b> or <b>Keep screen on</b>. Mocktails are under <b>Zero Proof</b>.'],
    ['⭐', 'Make it yours', 'In any recipe, tap the <b>star</b> to save it to <b>★ Favorites</b> on the Make tab. Write notes, like who loved it, and search them later. Tap <b>Add photo</b> to snap a picture of your drink. Saw a drink online? On the <b>Make</b> tab, tap <b>Add your own recipe</b> and pick a screenshot. The app reads it and fills in the recipe for you to check. <b>Share recipe</b> sends a link that adds the drink to a friend’s app. Hosting a crowd? Pick <b>2, 4, 6, 8 or 12</b> above the ingredients and every amount scales for a batch.'],
    ['🎄', 'Party invite', 'On the <b>Menu</b> tab, tap <b>Party</b>. Fill in the date, places, RSVP number and food, then tap <b>Choose party drinks</b>. Make-ahead batches you bottle and chill come first. <b>Guest link</b> sends one link with the invite, an RSVP button, map buttons and the menu. <b>Print</b> makes a one-page copy. <b>Send my prep list</b> gives you food amounts and batch recipes for your guest count. <b>Everything to have on hand</b> lists the bottles, mixers, garnishes, tools and glasses. Every party stays on the Party list. Tap <b>Open</b> to see one again, or <b>Use again</b> to copy it for a new date.'],
    ['🎲', 'Party games', 'Inside a party, tap <b>Choose party games</b>. Pick from holiday games, gift and prize games, icebreakers, team games and bar games, or tap <b>Add my own game</b>. Tap a game for the supplies and rules. <b>Print host sheet</b> makes a PDF with supplies, rules and the read-aloud story. <b>Send game plan</b> texts you the same as plain text. Games are for the host only and never show on the guest link, invite or printed menu.'],
    ['🍽️', 'Dinner pairing', 'On the <b>Menu</b> tab, tap <b>Dinner</b>. Add each course, type the dish, and the app suggests a wine, a cocktail, a neat pour when it fits, and a zero-proof option. Bottles you own are marked. Share the dinner menu with guests or print it.'],
    ['🍷', 'Wine', 'In <b>My Bar</b>, tap the <b>Wine</b> category to see your wine rack. Scan or add bottles, use + and − as you buy and open them, and rate them with stars. Keep a <b>Wines to try</b> list, and open the <b>pairing guide</b> when you plan a meal.'],
    ['📜', 'Host guests', 'Open a drink and tap <b>Add to tonight’s menu</b>, or use <b>Choose drinks</b> on the <b>Menu</b> tab. You can edit the short line guests read. Tap <b>Guest link &amp; QR</b> and guests scan the code with their phone camera, with no app or account. Or tap <b>Print menu</b>. Making drinks somewhere else? Tap <b>Packing list</b> for the bottles, garnishes, tools and glasses to bring. When a guest picks a drink, tap that drink on your Menu tab to see how to make it.'],
    ['🛒', 'Shop', 'The <b>Shop</b> tab lists bottles at ¼ or Out, plus the bottles that would unlock the most new drinks. Tap <b>Bought it</b> after you restock. Tap <b>📍</b> to search stores near your zip code. You can also add your own items and share the list.'],
    ['💾', 'Keep it safe', 'Your bar is saved only in this browser on this device. Now and then, go to <b>Settings</b> and tap <b>Save backup file</b>. To get one-tap access, add this page to your Home Screen. On iPhone, tap Share, then <b>Add to Home Screen</b>.'],
  ];
  function openGuide() {
    openSheet(`<h2>How Artemis Lounge works</h2>
      ${GUIDE.map(([icon, title, text], i) => `<div class="guide-step"><div class="guide-icon" aria-hidden="true">${icon}</div><div><div class="guide-title">${i + 1}. ${title}</div><p>${text}</p></div></div>`).join('')}
      <div class="btn-row"><button class="btn primary" id="guideDone">${state.bottles.length ? 'Got it' : 'Start with My Bar'}</button></div>`);
    $('#guideDone').onclick = () => { closeSheet(); if (!state.bottles.length) go('bar'); };
    if (!state.seenGuide) { state.seenGuide = true; save(); }
  }

  // ── Sheet ────────────────────────────────────────────────────────────
  let onSheetClose = null;
  function openSheet(html, onClose) {
    if (onSheetClose) { const f = onSheetClose; onSheetClose = null; f(); }
    $('#sheetBody').innerHTML = html;
    $('#sheet').hidden = false;
    $('.sheet-panel').scrollTop = 0;
    onSheetClose = onClose || null;
    document.body.style.overflow = 'hidden';
  }
  function closeSheet() {
    $('#sheet').hidden = true;
    document.body.style.overflow = '';
    if (onSheetClose) { const f = onSheetClose; onSheetClose = null; f(); }
  }
  document.querySelectorAll('#sheet [data-close]').forEach((el) => el.addEventListener('click', closeSheet));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet(); });
  document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => go(b.dataset.tab)));
  window.addEventListener('afterprint', () => { $('#printArea').innerHTML = ''; });

  // A "#load=..." link carries a whole bar (made from a backup), so a person can
  // move their bar to a phone by tapping one link instead of transferring a file.
  async function loadFromLink() {
    const rr = location.hash.match(/^#r=(.+)$/);
    if (rr) { history.replaceState(null, '', location.pathname); const id = decodeURIComponent(rr[1]); if (recipeById(id)) openRecipe(id); return; }
    const rm = location.hash.match(/^#recipe=([jz])(.+)$/);
    if (rm) {
      history.replaceState(null, '', location.pathname);
      try {
        const d = await unpackHash(rm[1], rm[2]);
        if (!d.n) throw new Error('no name');
        const same = state.custom.find((x) => x.name.toLowerCase() === String(d.n).toLowerCase());
        if (same) { openRecipe(same.id); toast('You already have this recipe'); return; }
        const rec = { id: 'my-' + uid(), custom: true, name: String(d.n), base: d.b || '', category: '', glass: d.g || '', method: d.m || '', garnish: d.ga || '', difficulty: '', steps: d.s || '', source: 'a friend', ingredients: (d.i || []).map(([amt, name, opt]) => { const key = guessKey(name); return { amt: amt || '', name, keys: key ? [key] : [], optional: !!opt }; }) };
        state.custom.push(rec); save(); render(); openRecipe(rec.id); toast('Added to your recipes');
      } catch (e) { toast('That recipe link is incomplete'); }
      return;
    }
    const m = location.hash.match(/^#load=([jz])(.+)$/);
    if (!m) return;
    history.replaceState(null, '', location.pathname);
    try {
      const d = await unpackHash(m[1], m[2]);
      if (!Array.isArray(d.bottles)) throw new Error('no bottles');
      const msg = state.bottles.length
        ? `Load ${d.bottles.length} bottles? This replaces the ${state.bottles.length} already on this phone.`
        : `Load ${d.bottles.length} bottles into your bar?`;
      if (!confirm(msg)) return;
      state = Object.assign(blank(), d);
      state.menu = Object.assign(blank().menu, d.menu || {});
      save(); render(); toast(`Loaded ${d.bottles.length} bottles`);
    } catch (e) { toast('That load link is incomplete'); }
  }

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    // When a newer version takes over, reload once so the update shows right away
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !window.__reloaded) { window.__reloaded = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => r.update()).catch(() => {});
  }
  // iPhone ignores the no-zoom setting for pinches, so stop pinch zoom here too.
  // The Larger text button is the way to make words bigger.
  ['gesturestart', 'gesturechange'].forEach((t) => document.addEventListener(t, (e) => e.preventDefault(), { passive: false }));
  $('#helpBtn').addEventListener('click', openGuide);
  $('#refreshBtn').addEventListener('click', refreshApp);
  render();
  loadPhotos().then(() => { if (Object.keys(photoURL).length) render(); });
  const linked = /^#(load|recipe|r)=/.test(location.hash);
  loadFromLink();
  if (!state.seenGuide && !linked) setTimeout(openGuide, 400);
})();

/* Ricettario — app.js
 * Tutto gira sul telefono: le ricette stanno nel browser (IndexedDB), niente server, niente account.
 */
(function () {
  'use strict';
  const P = window.RicetteParser;

  // ---------------- Archivio (IndexedDB) ----------------
  const DB_NAME = 'ricettario';
  const STORE = 'ricette';
  let dbPromise = null;

  function db() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const d = req.result;
          if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: 'id' });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return dbPromise;
  }
  function tx(mode, fn) {
    return db().then(d => new Promise((resolve, reject) => {
      const t = d.transaction(STORE, mode);
      const s = t.objectStore(STORE);
      const out = fn(s);
      t.oncomplete = () => resolve(out && out.result !== undefined ? out.result : out);
      t.onerror = () => reject(t.error);
    }));
  }
  const store = {
    all: () => tx('readonly', s => s.getAll()),
    get: id => tx('readonly', s => s.get(id)),
    put: r => tx('readwrite', s => s.put(r)),
    del: id => tx('readwrite', s => s.delete(id)),
  };
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  // ---------------- Utilità ----------------
  const $view = document.getElementById('view');
  const $title = document.getElementById('barTitle');
  const $actions = document.getElementById('barActions');
  const $back = document.getElementById('backBtn');

  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'html') el.innerHTML = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat(Infinity)) {
      if (c == null || c === false) continue;
      el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    }
    return el;
  }
  function render(...nodes) {
    $view.replaceChildren(...nodes.flat(Infinity).filter(n => n != null && n !== false));
  }
  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2200);
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function setBar(title, { back = false, actions = [] } = {}) {
    $title.textContent = title;
    $back.hidden = !back;
    $actions.replaceChildren(...actions);
  }
  function go(hash) { location.hash = hash; }
  $back.addEventListener('click', () => { if (history.length > 1) history.back(); else go('#/'); });

  function qtyText(ing, factor = 1) {
    if (ing.qb) return 'q.b.';
    if (ing.qty == null) return '';
    const round = v => (!ing.unit && factor !== 1) ? Math.max(0.5, Math.round(v * 2) / 2) : v;
    const q = P.formatQty(round(ing.qty * factor));
    const qm = ing.qtyMax != null ? '–' + P.formatQty(round(ing.qtyMax * factor)) : '';
    return `${q}${qm}${ing.unit ? ' ' + ing.unit : ''}`;
  }

  // Ingredienti <-> testo modificabile (una riga per ingrediente, "Per la crema:" = gruppo)
  function ingredientsToText(list) {
    const out = [];
    let g = null;
    for (const ing of list) {
      if ((ing.group || null) !== g) {
        g = ing.group || null;
        if (g) { if (out.length) out.push(''); out.push(g + ':'); }
      }
      if (ing.qb) out.push(`${ing.name} q.b.`);
      else if (ing.qty == null) out.push(ing.name);
      else out.push(`${qtyText(ing)} ${ing.name}`.replace(/\s+/g, ' ').trim());
    }
    return out.join('\n');
  }
  function textToIngredients(text) {
    const out = [];
    let g = null;
    for (const raw of text.split('\n')) {
      const line = raw.trim();
      if (!line) continue;
      if (/:$/.test(line) && !/\d/.test(line)) { g = line.slice(0, -1).trim(); continue; }
      const ing = P.parseIngredientLine(line.replace('½', '1/2').replace('¼', '1/4').replace('¾', '3/4'));
      if (ing) { delete ing.raw; out.push({ ...ing, group: g }); }
    }
    return out;
  }

  function resizeImage(file, max = 900) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = reject;
      img.src = url;
    });
  }

  // ---------------- Categorie, stato, voto ----------------
  const CATEGORIE = ['Antipasti', 'Primi', 'Secondi', 'Contorni', 'Dolci', 'Pane e lievitati', 'Salse e condimenti', 'Bevande', 'Altro'];
  const CAT_EMOJI = { 'Antipasti': '🫒', 'Primi': '🍝', 'Secondi': '🍗', 'Contorni': '🥗', 'Dolci': '🍰', 'Pane e lievitati': '🥖', 'Salse e condimenti': '🫙', 'Bevande': '🍹', 'Altro': '🍽️' };
  const CAT_HINTS = [
    ['Dolci', /\b(torta|tiramis|dolce|dolci|biscott|crostat|muffin|cheesecake|cioccolat|crema|budino|gelato|plumcake|ciambell|brownie|cookie|pancake|semifreddo|panna cotta|zucchero a velo|dessert)/i],
    ['Primi', /\b(pasta|spaghett|penne|rigaton|fusill|linguin|tagliatell|lasagn|gnocch|risott|ravioli|tortellin|zuppa|minestr|vellutat|carbonara|amatriciana|primi|orecchiette|paccheri)/i],
    ['Pane e lievitati', /\b(pane|pizza|focaccia|lievitat|brioche|panini|piadin|grissin|lievito di birra)/i],
    ['Secondi', /\b(pollo|manzo|maiale|vitello|polpett|arrost|bistecc|salmone|tonno|merluzz|pesce|gamber|frittata|secondi|scaloppin|cotolett|spezzatino|filetto)/i],
    ['Contorni', /\b(contorn|insalat|verdure|patate al forno|caponata|parmigiana)/i],
    ['Antipasti', /\b(antipast|bruschett|crostin|tartin|finger food|stuzzichin|aperitiv)/i],
    ['Salse e condimenti', /\b(salsa|sugo|pesto|maionese|condimento|dressing|ragù)/i],
    ['Bevande', /\b(cocktail|drink|smoothie|frullat|spritz|bevanda|tisana|liquore)/i],
  ];
  function guessCategory(r) {
    const hay = [r.title, ...(r.tags || []), r.description].join(' ');
    for (const [c, re] of CAT_HINTS) if (re.test(hay)) return c;
    return '';
  }
  const isTried = r => r.status === 'provata';
  function starsText(n) { return n ? '★'.repeat(n) + '☆'.repeat(5 - n) : ''; }

  // Stelle cliccabili: tocca la stessa stella per togliere il voto
  function starPicker(value, onChange) {
    const wrap = h('div', { class: 'stars', role: 'radiogroup', 'aria-label': 'Voto' });
    function draw() {
      wrap.replaceChildren(...[1, 2, 3, 4, 5].map(n =>
        h('button', { class: 'starbtn' + (n <= value ? ' on' : ''), 'aria-label': `${n} stelle`,
          onclick: () => { value = value === n ? 0 : n; draw(); onChange(value); } }, n <= value ? '★' : '☆')));
    }
    draw();
    return wrap;
  }
  function statusPicker(value, onChange) {
    const wrap = h('div', { class: 'seg' });
    function draw() {
      wrap.replaceChildren(
        h('button', { class: value !== 'provata' ? 'on' : '', onclick: () => { value = 'da-provare'; draw(); onChange(value); } }, '⏳ Da provare'),
        h('button', { class: value === 'provata' ? 'on' : '', onclick: () => { value = 'provata'; draw(); onChange(value); } }, '✓ Provata'));
    }
    draw();
    return wrap;
  }

  // ---------------- Vista: elenco ----------------
  let listState = { q: '', cat: null, stato: 'tutte', ordine: 'recenti' };

  async function viewList() {
    setBar('Ricettario', {
      actions: [h('button', { class: 'icon-btn', 'aria-label': 'Impostazioni', onclick: () => go('#/impostazioni') }, '⚙︎')],
    });
    const all = await store.all();
    // Ricette salvate con la versione precedente: provo a dare una categoria
    for (const r of all) if (r.category === undefined) { r.category = guessCategory(r); r.status = r.status || 'da-provare'; await store.put(r); }
    const fab = h('button', { class: 'fab', 'aria-label': 'Nuova ricetta', onclick: () => go('#/nuova') }, '+');

    if (!all.length) {
      render(
        h('div', { class: 'empty' },
          h('div', { class: 'big' }, '🍝'),
          h('p', null, h('strong', null, 'Nessuna ricetta, per ora.')),
          h('p', null, 'Tocca + e aggiungi la prima da uno screenshot di Instagram.')),
        fab);
      return;
    }

    const search = h('input', { type: 'search', class: 'search', placeholder: 'Cerca per nome, ingrediente o #etichetta…', value: listState.q });
    const statoSeg = h('div', { class: 'seg seg-full' });
    const chips = h('div', { class: 'chips' });
    const ordine = h('select', { class: 'sort', 'aria-label': 'Ordina' },
      [['recenti', 'Più recenti'], ['voto', 'Voto più alto'], ['nome', 'Nome A–Z']].map(([v, t]) =>
        h('option', { value: v, selected: listState.ordine === v }, t)));
    const count = h('span', { class: 'muted', style: 'font-size:14px' });
    const list = h('div', { class: 'list' });

    function renderStato() {
      const n = { tutte: all.length, 'da-provare': all.filter(r => !isTried(r)).length, provata: all.filter(isTried).length };
      statoSeg.replaceChildren(...[['tutte', 'Tutte'], ['da-provare', 'Da provare'], ['provata', 'Provate']].map(([v, t]) =>
        h('button', { class: listState.stato === v ? 'on' : '', onclick: () => { listState.stato = v; renderStato(); renderList(); } }, `${t} ${n[v]}`)));
    }
    function renderChips() {
      const used = CATEGORIE.filter(c => all.some(r => (r.category || '') === c));
      const senza = all.some(r => !r.category);
      chips.replaceChildren(
        h('button', { class: 'chip' + (!listState.cat ? ' on' : ''), onclick: () => { listState.cat = null; renderChips(); renderList(); } }, 'Tutte le categorie'),
        ...used.map(c => h('button', { class: 'chip' + (listState.cat === c ? ' on' : ''), onclick: () => { listState.cat = listState.cat === c ? null : c; renderChips(); renderList(); } }, `${CAT_EMOJI[c] || ''} ${c}`)),
        senza ? h('button', { class: 'chip' + (listState.cat === '-' ? ' on' : ''), onclick: () => { listState.cat = listState.cat === '-' ? null : '-'; renderChips(); renderList(); } }, 'Senza categoria') : null);
    }
    function renderList() {
      const q = listState.q.trim().toLowerCase().replace(/^#/, '');
      let items = all.filter(r => {
        if (listState.stato === 'provata' && !isTried(r)) return false;
        if (listState.stato === 'da-provare' && isTried(r)) return false;
        if (listState.cat === '-' && r.category) return false;
        if (listState.cat && listState.cat !== '-' && r.category !== listState.cat) return false;
        if (!q) return true;
        const hay = [r.title, r.description, r.category, ...(r.ingredients || []).map(i => i.name), ...(r.tags || [])].join(' ').toLowerCase();
        return q.split(/\s+/).every(w => hay.includes(w.replace(/^#/, '')));
      });
      const cmp = {
        recenti: (a, b) => b.updatedAt - a.updatedAt,
        voto: (a, b) => (b.rating || 0) - (a.rating || 0) || b.updatedAt - a.updatedAt,
        nome: (a, b) => (a.title || '').localeCompare(b.title || '', 'it'),
      }[listState.ordine];
      items.sort(cmp);
      count.textContent = items.length === 1 ? '1 ricetta' : `${items.length} ricette`;
      list.replaceChildren(...(items.length ? items.map(r =>
        h('a', { class: 'card item', href: '#/r/' + r.id },
          r.photo ? h('img', { class: 'thumb', src: r.photo, alt: '' }) : h('div', { class: 'thumb' }, CAT_EMOJI[r.category] || '🍽️'),
          h('div', { style: 'min-width:0;flex:1' },
            h('h3', null, r.title || 'Senza titolo'),
            h('p', null, [r.category || null, `${(r.ingredients || []).length} ingredienti`, r.servings ? `${r.servings} porz.` : null].filter(Boolean).join(' · ')),
            h('div', { class: 'badges' },
              isTried(r) ? h('span', { class: 'badge ok' }, '✓ Provata') : h('span', { class: 'badge' }, '⏳ Da provare'),
              r.rating ? h('span', { class: 'star', 'aria-label': `${r.rating} stelle su 5` }, starsText(r.rating)) : null)))
      ) : [h('p', { class: 'empty' }, 'Nessuna ricetta con questi filtri.')]));
    }
    search.addEventListener('input', () => { listState.q = search.value; renderList(); });
    ordine.addEventListener('change', () => { listState.ordine = ordine.value; renderList(); });
    renderStato(); renderChips(); renderList();
    render(search, statoSeg, chips,
      h('div', { class: 'row', style: 'justify-content:space-between;margin:2px 0 10px' }, h('span', { style: 'flex:none' }, count), h('span', { style: 'flex:none' }, ordine)),
      list, fab);
  }

  // ---------------- Vista: dettaglio ----------------
  let wakeLock = null;
  async function toggleWake(btn) {
    try {
      if (wakeLock) { await wakeLock.release(); wakeLock = null; btn.textContent = '☀︎ Schermo sempre acceso'; return; }
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; btn.textContent = '☀︎ Schermo sempre acceso'; });
      btn.textContent = '☀︎ Schermo acceso: ON';
    } catch (e) { toast('Il telefono non permette di tenere lo schermo acceso.'); }
  }

  async function viewRecipe(id) {
    const r = await store.get(id);
    if (!r) { go('#/'); return; }
    setBar('', { back: true, actions: [h('button', { class: 'icon-btn', 'aria-label': 'Modifica', onclick: () => go('#/modifica/' + r.id) }, '✎')] });

    const quickSave = async () => { r.updatedAt = r.updatedAt || Date.now(); await store.put(r); };
    const ratingRow = h('div', { class: 'row', style: 'justify-content:space-between;margin-top:10px' },
      h('span', { class: 'muted', style: 'flex:none;font-size:14px' }, 'Voto'),
      h('span', { style: 'flex:none' }, starPicker(r.rating || 0, async v => { r.rating = v; await quickSave(); toast(v ? `Voto: ${v} su 5` : 'Voto tolto'); })));
    const statusBox = h('div', { class: 'card', style: 'padding:12px 14px;margin:8px 0 4px' },
      statusPicker(r.status || 'da-provare', async v => {
        r.status = v;
        if (v === 'provata' && !r.triedAt) r.triedAt = Date.now();
        await quickSave();
        ratingRow.hidden = v !== 'provata' && !r.rating;
        toast(v === 'provata' ? 'Segnata come provata. Dalle un voto!' : 'Segnata da provare.');
      }),
      ratingRow);
    ratingRow.hidden = !isTried(r) && !r.rating;

    const base = r.servings || 1;
    let servings = base;
    const factor = () => servings / base;

    const servLabel = h('span');
    const ingList = h('ul', { class: 'ings' });
    function renderIngs() {
      servLabel.textContent = r.servings ? `${servings} porzion${servings === 1 ? 'e' : 'i'}` : `dose ×${P.formatQty(servings)}`;
      let g = null;
      const rows = [];
      for (const ing of r.ingredients || []) {
        if ((ing.group || null) !== g) { g = ing.group || null; if (g) rows.push(h('li', { class: 'group' }, g)); }
        const li = h('li', { onclick: () => li.classList.toggle('done') },
          h('span', { class: 'q' }, qtyText(ing, factor())),
          h('span', null, ing.name));
        rows.push(li);
      }
      ingList.replaceChildren(...rows);
    }
    const step = r.servings ? 1 : 0.5;
    const stepper = h('div', { class: 'stepper' },
      h('button', { 'aria-label': 'Meno', onclick: () => { if (servings - step > 0) { servings -= step; renderIngs(); } } }, '−'),
      servLabel,
      h('button', { 'aria-label': 'Più', onclick: () => { servings += step; renderIngs(); } }, '+'));
    renderIngs();

    const wakeBtn = h('button', null, '☀︎ Schermo sempre acceso');
    wakeBtn.addEventListener('click', () => toggleWake(wakeBtn));

    render(
      r.photo ? h('img', { class: 'hero', src: r.photo, alt: '' }) : null,
      h('h2', { class: 'title' }, r.title || 'Senza titolo'),
      statusBox,
      h('div', { class: 'meta' },
        r.category ? h('span', { class: 'pill' }, `${CAT_EMOJI[r.category] || ''} ${r.category}`) : null,
        r.time ? h('span', { class: 'pill' }, '⏱ ' + r.time) : null,
        (r.tags || []).map(t => h('span', { class: 'pill' }, '#' + t))),
      r.description ? h('p', { class: 'desc' }, r.description) : null,
      h('div', { class: 'row', style: 'justify-content:space-between;margin-top:14px' },
        h('h3', { class: 'sec', style: 'margin:0;flex:none' }, 'Ingredienti'),
        h('div', { style: 'flex:none' }, stepper)),
      h('div', { class: 'card', style: 'margin-top:8px' }, ingList),
      (r.steps || []).length ? [
        h('h3', { class: 'sec' }, 'Procedimento'),
        h('div', { class: 'card' }, h('ol', { class: 'steps' },
          r.steps.map(s => { const li = h('li', { onclick: () => li.classList.toggle('done') }, s); return li; }))),
      ] : null,
      r.notes ? [h('h3', { class: 'sec' }, 'Note'), h('div', { class: 'card notes' }, r.notes)] : null,
      h('div', { class: 'toolbar' },
        'wakeLock' in navigator ? wakeBtn : null,
        r.source ? h('a', { class: 'btn', href: r.source, target: '_blank', rel: 'noopener' }, '↗ Post originale') : null,
        navigator.share ? h('button', { onclick: () => shareRecipe(r) }, '⇪ Condividi') : null),
    );
  }

  function recipeAsText(r) {
    const lines = [r.title || 'Ricetta', ''];
    if (r.servings) lines.push(`Per ${r.servings} porzioni`, '');
    lines.push('INGREDIENTI');
    let g = null;
    for (const i of r.ingredients || []) {
      if ((i.group || null) !== g) { g = i.group || null; if (g) lines.push('', g + ':'); }
      lines.push(`- ${qtyText(i)} ${i.name}`.replace(/\s+/g, ' '));
    }
    if ((r.steps || []).length) { lines.push('', 'PROCEDIMENTO'); r.steps.forEach((s, k) => lines.push(`${k + 1}. ${s}`)); }
    if (r.notes) lines.push('', 'NOTE', r.notes);
    if (r.source) lines.push('', r.source);
    return lines.join('\n');
  }
  function shareRecipe(r) { navigator.share({ title: r.title, text: recipeAsText(r) }).catch(() => {}); }

  // ---------------- Vista: nuova ricetta (import) ----------------
  function extractUrl(text) {
    const m = (text || '').match(/https?:\/\/\S+/);
    return m ? m[0] : '';
  }

  async function takeShared() {
    // Quello che arriva da "Condividi → Ricettario" (testo, link, screenshot), parcheggiato dal service worker
    if (!('caches' in window)) return null;
    try {
      const c = await caches.open('ricettario-condivisi');
      const meta = await c.match('meta');
      if (!meta) return null;
      const info = await meta.json();
      const files = [];
      for (let i = 0; i < (info.files || 0); i++) {
        const r = await c.match('file-' + i);
        if (r) files.push(new File([await r.blob()], `screenshot-${i + 1}`, { type: r.headers.get('content-type') || 'image/png' }));
      }
      await caches.delete('ricettario-condivisi');
      return { text: info.text || '', url: info.url || extractUrl(info.text || ''), files };
    } catch (e) { return null; }
  }

  function viewNew(prefill = {}) {
    setBar('Nuova ricetta', { back: true });
    const link = h('input', { type: 'url', placeholder: 'https://www.instagram.com/reel/…', value: prefill.url || '' });
    const caption = h('textarea', { rows: 10, placeholder: 'Incolla qui tutta la didascalia del post…' });
    if (prefill.text && !/^https?:\/\/\S+$/.test(prefill.text.trim())) caption.value = prefill.text;

    const pasteBtn = h('button', { onclick: async () => {
      try {
        const t = await navigator.clipboard.readText();
        if (!t) { toast('Gli appunti sono vuoti.'); return; }
        if (/^https?:\/\/\S+$/.test(t.trim())) { link.value = t.trim(); toast('Link incollato. Ora copia la didascalia.'); }
        else { caption.value = t; toast('Didascalia incollata.'); }
      } catch (e) { toast('Tieni premuto nel riquadro e scegli Incolla.'); }
    } }, '📋 Incolla');

    const status = h('p', { class: 'hint', style: 'min-height:1.4em' });
    const ocrIn = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: () => {
      const files = [...ocrIn.files]; ocrIn.value = '';
      if (files.length) runOcr(files);
    } });
    const ocrBtn = h('button', { onclick: () => ocrIn.click() }, '🖼 Da screenshot');
    async function runOcr(files) {
      if (!window.RicettarioOCR) { toast('Lettura screenshot non disponibile.'); return; }
      ocrBtn.disabled = pasteBtn.disabled = true;
      status.textContent = 'Preparo la lettura…';
      try {
        const text = await window.RicettarioOCR.readImages(files, (msg, p) => {
          status.textContent = msg + (p > 0 && p < 1 ? ` ${Math.round(p * 100)}%` : '');
        });
        if (!text) { status.textContent = 'Non ho trovato testo nello screenshot.'; return; }
        caption.value = caption.value.trim() ? caption.value.trim() + '\n' + text : text;
        status.textContent = 'Testo letto. Togli le righe che non c\'entrano (nome utente, like…) e tocca Analizza.';
      } catch (e) {
        status.textContent = e.message || 'Lettura non riuscita.';
      } finally {
        ocrBtn.disabled = pasteBtn.disabled = false;
      }
    }
    if (prefill.files && prefill.files.length) setTimeout(() => runOcr(prefill.files), 50);

    const go2 = h('button', { class: 'primary', style: 'width:100%;margin-top:16px;padding:14px', onclick: () => {
      if (!caption.value.trim()) { toast('Incolla prima la didascalia.'); caption.focus(); return; }
      const parsed = P.parseCaption(caption.value);
      const draft = {
        id: null,
        title: parsed.title,
        description: parsed.description,
        servings: parsed.servings,
        time: parsed.time,
        ingredients: parsed.ingredients.map(i => { const c = { ...i }; delete c.raw; return c; }),
        steps: parsed.steps,
        notes: parsed.notes,
        tags: parsed.tags,
        category: guessCategory({ title: parsed.title, tags: parsed.tags, description: parsed.description }),
        status: 'da-provare',
        rating: 0,
        source: link.value.trim() || extractUrl(caption.value),
        photo: null,
        original: caption.value,
      };
      sessionStorage.setItem('draft', JSON.stringify(draft));
      go('#/modifica/nuova');
    } }, 'Analizza la ricetta →');

    render(
      h('div', { class: 'card', style: 'padding:14px 16px' },
        h('ol', { class: 'steps-guide' },
          h('li', null, 'Su Instagram apri il post e tocca "altro" per vedere tutta la didascalia.'),
          h('li', null, 'Fai uno screenshot (anche due, se è lunga).'),
          h('li', null, 'Qui tocca "Da screenshot" e scegli le immagini. Oppure, dalla Galleria: Condividi → Ricettario.'))),
      h('label', null, 'Didascalia'),
      caption,
      h('div', { class: 'row', style: 'margin-top:8px' }, ocrBtn, pasteBtn),
      ocrIn, status,
      h('label', null, 'Link al post (facoltativo)'),
      link,
      go2,
      h('p', { class: 'hint' }, 'Nella schermata successiva potrai correggere tutto prima di salvare.'),
    );
  }

  // ---------------- Vista: modifica ----------------
  async function viewEdit(id) {
    let r;
    if (id === 'nuova') {
      r = JSON.parse(sessionStorage.getItem('draft') || 'null');
      if (!r) { go('#/nuova'); return; }
    } else {
      r = await store.get(id);
      if (!r) { go('#/'); return; }
    }
    setBar(id === 'nuova' ? 'Controlla e salva' : 'Modifica', { back: true });

    const f = {
      title: h('input', { type: 'text', value: r.title || '', placeholder: 'Es. Tiramisù classico' }),
      servings: h('input', { type: 'number', min: '1', inputmode: 'numeric', value: r.servings || '', placeholder: '—' }),
      time: h('input', { type: 'text', value: r.time || '', placeholder: 'Es. 40 min' }),
      description: h('textarea', { rows: 2, style: 'min-height:60px' }, r.description || ''),
      ingredients: h('textarea', { rows: Math.max(6, (r.ingredients || []).length + 2) }, ingredientsToText(r.ingredients || [])),
      steps: h('textarea', { rows: Math.max(6, (r.steps || []).length * 2) }, (r.steps || []).join('\n\n')),
      notes: h('textarea', { rows: 3, style: 'min-height:70px' }, r.notes || ''),
      tags: h('input', { type: 'text', value: (r.tags || []).join(', '), placeholder: 'veloce, vegetariano, natale' }),
      category: h('select', { class: 'select' },
        h('option', { value: '' }, '— Scegli —'),
        CATEGORIE.map(c => h('option', { value: c, selected: r.category === c }, `${CAT_EMOJI[c]} ${c}`))),
      source: h('input', { type: 'url', value: r.source || '' }),
    };
    let photo = r.photo || null;
    let editStatus = r.status || 'da-provare';
    let editRating = r.rating || 0;
    const photoPrev = h('div');
    function renderPhoto() {
      photoPrev.replaceChildren(photo ? h('img', { class: 'preview-photo', src: photo, alt: '' }) : h('span'));
      removePhoto.hidden = !photo;
    }
    const fileIn = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => {
      const file = fileIn.files[0]; if (!file) return;
      try { photo = await resizeImage(file); renderPhoto(); } catch (e) { toast('Immagine non leggibile.'); }
    } });
    const removePhoto = h('button', { class: 'ghost', onclick: () => { photo = null; renderPhoto(); } }, 'Rimuovi');

    // Anteprima dell'interpretazione degli ingredienti, aggiornata mentre scrivi
    const ingPreview = h('ul', { class: 'ings card', style: 'margin-top:8px;font-size:14px' });
    function renderIngPreview() {
      const list = textToIngredients(f.ingredients.value);
      let g = null; const rows = [];
      for (const i of list) {
        if ((i.group || null) !== g) { g = i.group || null; if (g) rows.push(h('li', { class: 'group' }, g)); }
        rows.push(h('li', { style: 'cursor:default;padding:7px 14px' },
          h('span', { class: 'q' }, qtyText(i) || h('span', { class: 'muted' }, '—')), h('span', null, i.name)));
      }
      ingPreview.replaceChildren(...(rows.length ? rows : [h('li', { class: 'muted', style: 'cursor:default' }, 'Nessun ingrediente')]));
    }
    f.ingredients.addEventListener('input', renderIngPreview);

    async function save() {
      const title = f.title.value.trim();
      if (!title) { toast('Dai un nome alla ricetta.'); f.title.focus(); return; }
      const now = Date.now();
      const rec = {
        id: r.id || uid(),
        title,
        description: f.description.value.trim(),
        servings: parseInt(f.servings.value, 10) || null,
        time: f.time.value.trim() || null,
        ingredients: textToIngredients(f.ingredients.value),
        steps: f.steps.value.split(/\n\s*\n|\n(?=\s*\d+[.)]\s)/).map(s => s.replace(/^\s*\d+[.)]\s*/, '').replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean),
        notes: f.notes.value.trim(),
        tags: [...new Set(f.tags.value.split(/[,#\s]+/).map(t => t.trim().toLowerCase()).filter(Boolean))],
        source: f.source.value.trim(),
        photo,
        favorite: !!r.favorite,
        category: f.category.value || '',
        status: editStatus,
        rating: editRating,
        triedAt: editStatus === 'provata' ? (r.triedAt || now) : (r.triedAt || null),
        original: r.original || null,
        createdAt: r.createdAt || now,
        updatedAt: now,
      };
      await store.put(rec);
      sessionStorage.removeItem('draft');
      toast('Ricetta salvata.');
      location.replace('#/r/' + rec.id);
    }

    async function remove() {
      if (!confirm('Eliminare questa ricetta? Non si può annullare.')) return;
      await store.del(r.id);
      toast('Ricetta eliminata.');
      location.replace('#/');
    }

    renderPhoto(); renderIngPreview();
    render(
      h('label', null, 'Titolo'), f.title,
      h('label', null, 'Categoria'), f.category,
      h('label', null, 'Stato e voto'),
      h('div', { class: 'row', style: 'flex-wrap:wrap;gap:10px' },
        h('span', { style: 'flex:none' }, statusPicker(editStatus, v => { editStatus = v; })),
        h('span', { style: 'flex:none' }, starPicker(editRating, v => { editRating = v; }))),
      h('div', { class: 'row' },
        h('div', null, h('label', null, 'Porzioni'), f.servings),
        h('div', null, h('label', null, 'Tempo'), f.time)),
      h('label', null, 'Foto (facoltativa)'),
      h('div', { class: 'row', style: 'justify-content:flex-start' },
        h('button', { style: 'flex:none', onclick: () => fileIn.click() }, '🖼 Scegli foto o screenshot'), h('span', { style: 'flex:none' }, removePhoto)),
      fileIn, photoPrev,
      h('label', null, 'Ingredienti'),
      f.ingredients,
      h('p', { class: 'hint' }, 'Uno per riga. Per un gruppo scrivi una riga che finisce con i due punti, es. "Per la crema:". Sotto vedi come l\'app interpreta le quantità.'),
      ingPreview,
      h('label', null, 'Procedimento'),
      f.steps,
      h('p', { class: 'hint' }, 'Separa i passaggi con una riga vuota.'),
      h('label', null, 'Descrizione'), f.description,
      h('label', null, 'Note'), f.notes,
      h('label', null, 'Etichette'), f.tags,
      h('label', null, 'Link al post'), f.source,
      r.original ? h('details', { style: 'margin-top:16px' },
        h('summary', { class: 'muted' }, 'Didascalia originale'),
        h('p', { class: 'desc', style: 'margin-top:8px' }, r.original)) : null,
      h('button', { class: 'primary', style: 'width:100%;margin-top:22px;padding:14px', onclick: save }, 'Salva ricetta'),
      r.id ? h('button', { class: 'danger', style: 'width:100%;margin-top:8px', onclick: remove }, 'Elimina ricetta') : null,
    );
  }

  // ---------------- Vista: impostazioni / backup ----------------
  async function viewSettings() {
    setBar('Backup e info', { back: true });
    const all = await store.all();
    const fileIn = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async () => {
      const file = fileIn.files[0]; if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        const list = Array.isArray(data) ? data : data.ricette;
        if (!Array.isArray(list)) throw new Error('formato');
        let n = 0;
        for (const rec of list) { if (rec && rec.id && rec.title) { await store.put(rec); n++; } }
        toast(`${n} ricette importate.`);
        viewSettings();
      } catch (e) { toast('File di backup non valido.'); }
    } });

    function exportAll() {
      const blob = new Blob([JSON.stringify({ app: 'ricettario', versione: 1, esportato: new Date().toISOString(), ricette: all }, null, 1)], { type: 'application/json' });
      const a = h('a', { href: URL.createObjectURL(blob), download: `ricettario-backup-${new Date().toISOString().slice(0, 10)}.json` });
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }

    render(
      h('div', { class: 'card', style: 'padding:16px' },
        h('p', { style: 'margin-top:0' }, h('strong', null, `${all.length} ricette`), ' salvate su questo telefono.'),
        h('p', { class: 'hint' }, 'Le ricette restano nel browser del telefono. Se cancelli i dati di Chrome o cambi telefono si perdono: fai un backup ogni tanto e tienilo su Drive o mandalo via mail.'),
        h('div', { class: 'toolbar', style: 'margin-bottom:0' },
          h('button', { class: 'primary', onclick: exportAll, disabled: !all.length }, '⬇ Esporta backup'),
          h('button', { onclick: () => fileIn.click() }, '⬆ Importa backup'))),
      fileIn,
      h('h3', { class: 'sec' }, 'Come funziona'),
      h('div', { class: 'card', style: 'padding:14px 16px' },
        h('p', { style: 'margin-top:0' }, 'L\'app legge la didascalia, cerca le sezioni "Ingredienti" e "Procedimento" e separa quantità, unità e ingrediente.'),
        h('p', { class: 'hint' }, 'Dagli screenshot legge il testo scritto. Se la ricetta è solo detta a voce nel video, non c\'è niente da leggere: va scritta a mano.')),
      h('p', { class: 'hint', style: 'text-align:center;margin-top:24px' }, 'Ricettario v3 · ingredienti: recipe-ingredient-parser-v3 (MIT) · lettura screenshot: Tesseract.js (Apache 2.0)'),
    );
  }

  // ---------------- Router ----------------
  async function route() {
    window.scrollTo(0, 0);
    const hash = location.hash || '#/';
    let m;
    try {
      if ((m = hash.match(/^#\/r\/(.+)$/))) return await viewRecipe(decodeURIComponent(m[1]));
      if ((m = hash.match(/^#\/modifica\/(.+)$/))) return await viewEdit(decodeURIComponent(m[1]));
      if (hash.startsWith('#/nuova')) {
        let sp = shareParams; shareParams = null;
        if (!sp && hash.includes('condiviso')) sp = await takeShared();
        return viewNew(sp || {});
      }
      if (hash === '#/impostazioni') return await viewSettings();
      return await viewList();
    } catch (e) {
      console.error(e);
      render(h('p', { class: 'empty' }, 'Qualcosa è andato storto: ' + e.message));
    }
  }

  // Condivisione da Instagram (Condividi → Ricettario): arrivano title/text/url
  let shareParams = null;
  (function readShare() {
    const sp = new URLSearchParams(location.search);
    if (sp.has('text') || sp.has('url') || sp.has('title')) {
      const text = [sp.get('title'), sp.get('text')].filter(Boolean).join('\n');
      shareParams = { text, url: sp.get('url') || extractUrl(text) };
      history.replaceState(null, '', location.pathname + '#/nuova');
    }
  })();

  window.addEventListener('hashchange', route);
  route();
})();

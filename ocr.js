/* Ricettario — ocr.js
 * Legge il testo dagli screenshot con Tesseract (open source), tutto dentro il telefono.
 * I file del motore stanno nella cartella ./ocr e vengono caricati solo al primo uso.
 */
(function () {
  'use strict';

  const base = new URL('./ocr/', location.href).href;
  let workerPromise = null;
  let progressCb = null;

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      if (window.Tesseract) return resolve();
      const s = document.createElement('script');
      s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('Motore OCR non caricato (serve internet la prima volta).'));
      document.head.appendChild(s);
    });
  }

  const STATUS = {
    'loading tesseract core': 'Carico il motore di lettura…',
    'initializing tesseract': 'Avvio il motore…',
    'loading language traineddata': 'Carico il dizionario italiano…',
    'initializing api': 'Quasi pronto…',
    'recognizing text': 'Leggo il testo…',
  };

  async function getWorker() {
    if (!workerPromise) {
      workerPromise = (async () => {
        await loadScript(base + 'tesseract.min.js');
        return window.Tesseract.createWorker('ita', 1, {
          workerPath: base + 'worker.min.js',
          corePath: base + 'core',
          langPath: base + 'lang',
          workerBlobURL: false,
          logger: m => { if (progressCb) progressCb(STATUS[m.status] || m.status, m.progress || 0); },
        });
      })();
      workerPromise.catch(() => { workerPromise = null; });
    }
    return workerPromise;
  }

  // Scala di grigi + contrasto; se lo screenshot è in modalità scura, inverte i colori
  function prepare(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const k = img.width < 900 ? 1.6 : 1;
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        const d = ctx.getImageData(0, 0, c.width, c.height);
        const px = d.data;
        let sum = 0;
        for (let i = 0; i < px.length; i += 4) {
          const r = px[i], gg = px[i + 1], b = px[i + 2];
          const g = 0.299 * r + 0.587 * gg + 0.114 * b;
          // Le emoji sono colorate, il testo no: segno i pixel molto colorati per cancellarli
          px[i + 3] = (Math.max(r, gg, b) - Math.min(r, gg, b) > 70) ? 0 : 255;
          px[i] = g; sum += g;
        }
        const dark = sum / (px.length / 4) < 110;
        for (let i = 0; i < px.length; i += 4) {
          let g = px[i];
          if (dark) g = 255 - g;
          if (px[i + 3] === 0) { g = 255; px[i + 3] = 255; }
          g = g < 40 ? 0 : g > 215 ? 255 : (g - 40) * 255 / 175;
          px[i] = px[i + 1] = px[i + 2] = g;
        }
        ctx.putImageData(d, 0, 0);
        resolve(c);
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Immagine non leggibile.')); };
      img.src = url;
    });
  }

  // Righe dell'interfaccia di Instagram da buttare
  const UI_LINE = new RegExp([
    '^(piace a|mi piace|visualizza (tutti|altri)|aggiungi un commento|vedi traduzione|audio originale|post consigliati|sponsorizzato|invia messaggio)\\b',
    '^(segui|seguito|altro|meno|condividi|salva|rispondi|traduzione|modificato)\\s*$',
    '^\\d+[.,]?\\d*\\s*(mila|k|mln)?\\s*(mi piace|commenti|visualizzazioni|risposte)\\b',
    '^\\d{1,2}:\\d{2}\\b',
    '\\s(segui|follow)\\s*$',
    '^\\d+\\s*(min|h|ore|giorni|sett\\.?|settimane)\\s*(fa)?\\s*$',
  ].join('|'), 'i');

  const HEADER_WORD = /^(ingredienti|procedimento|preparazione|istruzioni|metodo|note|consigli|per (il|la|lo|l'|i|gli|le)\s)/i;

  // Ripulisce una riga dagli "sporchi" dell'OCR: emoji lette come @ " = | o lettere isolate
  function fixLine(l) {
    let t = l.replace(/[|¦]/g, ' ').replace(/\s+/g, ' ').trim();
    t = t.replace(/^[^\p{L}\p{N}#]+/u, '');                       // simboli in testa
    t = t.replace(/(\s+[^\p{L}\p{N}\s]{1,3})+$/u, '');               // simboli in coda (@ =)
    const m = t.match(/^(\S{1,2})\s+(.*)$/u);                         // 1-2 caratteri isolati in testa...
    if (m && (HEADER_WORD.test(m[2]) || (/^\d/.test(m[2]) && !/^\d+[.)]$/.test(m[1])))) t = m[2]; // ...prima di un titolo o di una quantità
    t = t.replace(/(\d)\s*m[I|]\b/g, '$1ml').replace(/(\d)\s*[I|]\b/g, '$1 l');  // 300mI -> 300ml
    return t.trim();
  }

  function cleanOcr(text) {
    const lines = text.split('\n').map(fixLine).filter(l => {
      if (l.length < 2 || UI_LINE.test(l)) return false;
      const alnum = (l.match(/[\p{L}\p{N}]/gu) || []).length;
      const longestWord = Math.max(0, ...(l.match(/\p{L}+/gu) || []).map(w => w.length));
      return alnum >= 3 && (longestWord >= 3 || /\d/.test(l));  // via le righe di sole icone ("VE >")
    });
    // Nome utente in testa alla didascalia: "chef_mario TIRAMISÙ…" -> "TIRAMISÙ…"
    if (lines.length) lines[0] = lines[0].replace(/^[a-z0-9_.]{3,30}\s+(?=\p{Lu})/u, '');
    return lines.join('\n').replace(/\s*\.{2,}\s*altro$/i, '');
  }

  // Due screenshot che si sovrappongono: tolgo le righe ripetute all'attacco
  function joinTexts(a, b) {
    if (!a) return b;
    const A = a.split('\n'), B = b.split('\n');
    const norm = s => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    let best = 0;
    for (let k = Math.min(A.length, B.length); k > 0; k--) {
      let ok = true;
      for (let i = 0; i < k; i++) if (norm(A[A.length - k + i]) !== norm(B[i])) { ok = false; break; }
      if (ok) { best = k; break; }
    }
    return A.concat(B.slice(best)).join('\n');
  }

  /**
   * files: lista di immagini (in ordine). onProgress(testo, 0..1).
   * Ritorna il testo letto, già ripulito.
   */
  async function readImages(files, onProgress) {
    progressCb = onProgress;
    const worker = await getWorker();
    let out = '';
    for (let i = 0; i < files.length; i++) {
      const label = files.length > 1 ? ` (${i + 1} di ${files.length})` : '';
      progressCb = (s, p) => onProgress && onProgress(s + label, p);
      const canvas = await prepare(files[i]);
      const { data } = await worker.recognize(canvas);
      out = joinTexts(out, cleanOcr(data.text || ''));
    }
    progressCb = null;
    return out.trim();
  }

  window.RicettarioOCR = { readImages, _cleanOcr: cleanOcr, _joinTexts: joinTexts };
})();

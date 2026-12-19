'use strict';

/* =========================================================
   Mein Bücherregal – gelesene Bücher als Regal, ein Regal pro Jahr
   Daten liegen nur lokal auf dem Gerät (siehe platform.js).
   ========================================================= */

const STORE = 'buecherregal.v1';
const NONE = 'none';
const PALETTE = [
  '#7b2d26', '#a33b3b', '#c4573a', '#2f4a3a', '#4f6b4a', '#b9c7a5', '#1f3a5a', '#2c5d6e',
  '#9fb7d0', '#c69b3c', '#6b3f6b', '#8e6fae', '#3d2b4f', '#d98aa0', '#e9b6c3', '#e8dcc0',
  '#2b2b2e', '#8a5a3b'
];
const FONTS = ['f-fraunces', 'f-cormorant', 'f-josefin'];
const WOODS = { walnut: 'Nussbaum', oak: 'Eiche hell', dark: 'Dunkles Holz', white: 'Weiß' };
const ROW_H = 170;

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const nf = new Intl.NumberFormat('de-DE');

/* ---------- Zustand ---------- */
function defaults() {
  return { books: [], settings: { decor: true, lights: true, wood: 'walnut', seed: 0 }, goals: {} };
}
async function load() {
  const raw = await platform.read(STORE);
  if (!raw) return defaults();
  try {
    const s = JSON.parse(raw);
    if (s && Array.isArray(s.books)) {
      const d = defaults();
      return { books: s.books, settings: Object.assign(d.settings, s.settings), goals: s.goals || {} };
    }
  } catch (e) { /* unten behandelt */ }
  // Unlesbare Daten beiseitelegen statt sie beim nächsten Speichern zu überschreiben
  await platform.write(STORE + '.defekt', raw);
  return defaults();
}
function save() {
  platform.write(STORE, JSON.stringify(state))
    .catch(() => toast('<b>Speichern fehlgeschlagen</b><i>Ist der Gerätespeicher voll?</i>', 6000));
}

let state = defaults();
let currentYear = null;
let newIds = new Set();

/* ---------- Hilfen ---------- */
function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function lum(hex) {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); });
  return .2126 * ch[0] + .7152 * ch[1] + .0722 * ch[2];
}
const bookKey = b => (b.title || '') + '|' + (b.author || '');
const colorOf = b => b.color || PALETTE[hash(bookKey(b)) % PALETTE.length];
const yearOf = b => (b.dateRead ? parseInt(b.dateRead.slice(0, 4), 10) : null);
const thisYear = () => new Date().getFullYear();
function fmtDate(d) {
  if (!d) return '';
  const [y, m, day] = d.split('-');
  return `${day}.${m}.${y}`;
}

function yearKeys() {
  const ys = new Set([thisYear()]);
  let undated = false;
  for (const b of state.books) { const y = yearOf(b); if (y) ys.add(y); else undated = true; }
  const keys = [...ys].sort((a, b) => b - a);
  if (undated) keys.push(NONE);
  return keys;
}
function booksFor(key) {
  return state.books
    .filter(b => (key === NONE ? !yearOf(b) : yearOf(b) === key))
    .sort((a, b) => (a.dateRead || '').localeCompare(b.dateRead || '') || (a.addedAt || 0) - (b.addedAt || 0));
}

/* ---------- CSV / Goodreads ---------- */
function parseCSV(text) {
  const rows = []; let row = []; let f = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
      else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
    else if (c !== '\r') f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}
function splitSeries(raw) {
  const m = raw.match(/^(.*?)\s*\(([^()]*?),?\s*#(\d+(?:\.\d+)?)\)\s*$/);
  if (m) return { title: m[1].trim(), series: m[2].trim(), no: m[3] };
  return { title: raw.trim(), series: '', no: '' };
}
const cleanIsbn = s => String(s || '').replace(/[^0-9Xx]/g, '');
function grDate(s) {
  const m = String(s || '').match(/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : null;
}

function importGoodreads(text) {
  const rows = parseCSV(text.replace(/^\uFEFF/, ''));
  if (rows.length < 2) throw new Error('Die Datei ist leer.');
  const head = rows[0].map(h => h.trim());
  const ix = n => head.indexOf(n);
  if (ix('Title') < 0 || ix('Exclusive Shelf') < 0) throw new Error('Das sieht nicht wie ein Goodreads-Export aus.');
  const get = (r, n) => { const i = ix(n); return i < 0 ? '' : (r[i] || '').trim(); };

  let added = 0, updated = 0;
  const byGr = new Map(state.books.filter(b => b.grId).map(b => [b.grId, b]));
  for (const r of rows.slice(1)) {
    if (r.length < 5 || get(r, 'Exclusive Shelf') !== 'read') continue;
    const t = splitSeries(get(r, 'Title'));
    const data = {
      grId: get(r, 'Book Id'),
      title: t.title, series: t.series, seriesNo: t.no,
      author: get(r, 'Author'),
      isbn: cleanIsbn(get(r, 'ISBN13')) || cleanIsbn(get(r, 'ISBN')),
      pages: parseInt(get(r, 'Number of Pages'), 10) || null,
      rating: parseInt(get(r, 'My Rating'), 10) || 0,
      dateRead: grDate(get(r, 'Date Read')),
      publisher: get(r, 'Publisher'),
    };
    const ex = byGr.get(data.grId) ||
      state.books.find(b => !b.grId && norm(b.title) === norm(data.title) && norm(b.author) === norm(data.author));
    if (ex) {
      data.dateRead = data.dateRead || ex.dateRead;
      data.pages = data.pages || ex.pages;
      Object.assign(ex, data);
      updated++;
    } else {
      const b = Object.assign({ id: uid(), addedAt: Date.now(), source: 'goodreads' }, data);
      state.books.push(b); newIds.add(b.id); added++;
    }
  }
  save();
  return { added, updated };
}

/* ---------- Deko (SVG) ---------- */
let gid = 0;
function leaf(x, y, s, rot, fill) {
  return `<path transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${rot.toFixed(0)}) scale(${s})" d="M0 0C-5-1-9-5-7-9C-9-12-5-15-2-13C-1-17 1-17 2-13C5-15 9-12 7-9C9-5 5-1 0 0Z" fill="${fill}" stroke="#20361b" stroke-width=".6"/>`;
}
function bez(p0, p1, p2, p3, t) {
  const u = 1 - t;
  return [0, 1].map(k => u * u * u * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * p3[k]);
}
const LEAF_C = ['#4f7a3a', '#6a9a48', '#3d6430', '#7fae55', '#5c8a40'];
function pot(cx, base, wTop, wBot, h) {
  return `<path d="M${cx - wTop / 2} ${base - h}L${cx + wTop / 2} ${base - h}L${cx + wBot / 2} ${base}L${cx - wBot / 2} ${base}Z" fill="#b86a3e"/>
  <path d="M${cx - wTop / 2} ${base - h}L${cx - wBot / 2} ${base}L${cx - wBot / 2 + 6} ${base}L${cx - wTop / 2 + 7} ${base - h}Z" fill="#000" opacity=".15"/>
  <rect x="${cx - wTop / 2 - 3}" y="${base - h - 7}" width="${wTop + 6}" height="9" rx="2" fill="#c97a4b"/>
  <rect x="${cx - wTop / 2 - 3}" y="${base - h - 7}" width="${wTop + 6}" height="3" rx="1.5" fill="#fff" opacity=".12"/>`;
}

const DECOS = {
  ivy: {
    w: 92, weight: 3, draw(r) {
      const H = ROW_H, cx = 46, base = H;
      let leaves = '', vines = '';
      const strands = [
        [[24, base - 44], [14, base - 10], [6, base + 20], [12, base + 62]],
        [[66, base - 44], [80, base - 20], [86, base + 5], [80, base + 36]],
        [[40, base - 44], [34, base - 24], [30, base - 4], [36, base + 12]],
      ];
      for (const s of strands) {
        vines += `<path d="M${s[0]}C${s[1]} ${s[2]} ${s[3]}" fill="none" stroke="#3d5a2c" stroke-width="1.4"/>`;
        for (let t = .12; t <= 1; t += .14) {
          const [x, y] = bez(...s, t);
          leaves += leaf(x, y, .8 + r() * .35, (r() * 80 - 40) + 180, LEAF_C[Math.floor(r() * LEAF_C.length)]);
        }
      }
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI - Math.PI;
        const rad = 14 + r() * 18;
        leaves += leaf(cx + Math.cos(a) * rad, base - 50 + Math.sin(a) * rad * .9, 1 + r() * .4, (a * 180 / Math.PI) + 90, LEAF_C[Math.floor(r() * LEAF_C.length)]);
      }
      return `<svg width="92" height="${H}" viewBox="0 0 92 ${H}">${pot(cx, base, 52, 38, 40)}${vines}${leaves}</svg>`;
    }
  },
  sprout: {
    w: 46, weight: 2, draw() {
      const H = ROW_H, b = H;
      return `<svg width="46" height="${H}" viewBox="0 0 46 ${H}">${pot(23, b, 32, 24, 26)}
        <path d="M23 ${b - 33}C23 ${b - 42} 22 ${b - 48} 23 ${b - 54}" stroke="#4f7a3a" stroke-width="2" fill="none"/>
        <path d="M23 ${b - 50}C14 ${b - 58} 6 ${b - 54} 6 ${b - 48}C14 ${b - 46} 19 ${b - 47} 23 ${b - 50}Z" fill="#7fae55"/>
        <path d="M23 ${b - 53}C30 ${b - 63} 40 ${b - 60} 41 ${b - 54}C33 ${b - 50} 27 ${b - 50} 23 ${b - 53}Z" fill="#6a9a48"/></svg>`;
    }
  },
  succulent: {
    w: 50, weight: 2, draw(r) {
      const H = ROW_H, b = H; let p = '';
      for (let i = 0; i < 11; i++) {
        const a = -Math.PI + (i / 10) * Math.PI;
        const len = 14 + r() * 8;
        const x2 = 25 + Math.cos(a) * len, y2 = b - 34 + Math.sin(a) * len;
        p += `<path d="M25 ${b - 32}Q${(25 + x2) / 2 - 4} ${(b - 34 + y2) / 2} ${x2.toFixed(1)} ${y2.toFixed(1)}Q${(25 + x2) / 2 + 4} ${(b - 30 + y2) / 2} 25 ${b - 32}Z" fill="${i % 2 ? '#8fb89a' : '#6f9e83'}"/>`;
      }
      return `<svg width="50" height="${H}" viewBox="0 0 50 ${H}">${p}<path d="M7 ${b - 28}L43 ${b - 28}L39 ${b}L11 ${b}Z" fill="#e8dcc0"/><rect x="5" y="${b - 31}" width="40" height="6" rx="2" fill="#f3ead8"/><path d="M11 ${b - 16}L39 ${b - 16}" stroke="#c69b3c" stroke-width="1.5"/></svg>`;
    }
  },
  candle: {
    w: 34, weight: 2, draw() {
      const H = ROW_H, b = H, id = 'g' + (++gid);
      return `<svg width="34" height="${H}" viewBox="0 0 34 ${H}">
        <defs><radialGradient id="${id}"><stop offset="0" stop-color="#ffd27a" stop-opacity=".55"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></radialGradient></defs>
        <circle class="glow" cx="17" cy="${b - 70}" r="28" fill="url(#${id})"/>
        <ellipse cx="17" cy="${b - 2}" rx="15" ry="3.5" fill="#8a6b3c"/>
        <rect x="8" y="${b - 58}" width="18" height="56" rx="2" fill="#efe6d2"/>
        <rect x="8" y="${b - 58}" width="5" height="56" fill="#000" opacity=".07"/>
        <path d="M18 ${b - 58}C18 ${b - 52} 21 ${b - 50} 21 ${b - 46}C21 ${b - 43} 24 ${b - 43} 24 ${b - 47}L24 ${b - 58}Z" fill="#fff" opacity=".6"/>
        <path d="M17 ${b - 58}L17 ${b - 63}" stroke="#333" stroke-width="1.2"/>
        <path class="flame" d="M17 ${b - 62}C12 ${b - 68} 15 ${b - 74} 17 ${b - 80}C19 ${b - 74} 22 ${b - 68} 17 ${b - 62}Z" fill="#ffcf5c"/>
        </svg>`;
    }
  },
  tea: {
    w: 58, weight: 2, draw() {
      const H = ROW_H, b = H;
      return `<svg width="58" height="${H}" viewBox="0 0 58 ${H}">
        <path class="steam" d="M22 ${b - 40}c-4-6 4-10 0-16" stroke="#f3e9d8" stroke-width="1.6" fill="none" stroke-linecap="round"/>
        <path class="steam b" d="M31 ${b - 40}c-4-6 4-10 0-16" stroke="#f3e9d8" stroke-width="1.6" fill="none" stroke-linecap="round"/>
        <ellipse cx="27" cy="${b - 3}" rx="25" ry="4" fill="#e9e0cf"/>
        <path d="M9 ${b - 34}L45 ${b - 34}C45 ${b - 14} 38 ${b - 6} 27 ${b - 6}C16 ${b - 6} 9 ${b - 14} 9 ${b - 34}Z" fill="#d98aa0"/>
        <path d="M44 ${b - 28}C55 ${b - 29} 55 ${b - 15} 41 ${b - 15}" stroke="#d98aa0" stroke-width="4" fill="none"/>
        <ellipse cx="27" cy="${b - 34}" rx="18" ry="3" fill="#6b3a26"/>
        <path d="M14 ${b - 25}C17 ${b - 22} 21 ${b - 22} 24 ${b - 25}" stroke="#fff" stroke-width="1.2" fill="none" opacity=".6"/>
        </svg>`;
    }
  },
  stack: {
    w: 84, weight: 2, draw(r) {
      const H = ROW_H; let y = H, s = '';
      const n = 3 + Math.floor(r() * 2);
      for (let i = 0; i < n; i++) {
        const h = 11 + Math.floor(r() * 5), w = 66 + Math.floor(r() * 16), x = (84 - w) / 2 + (r() * 6 - 3);
        const c = PALETTE[Math.floor(r() * PALETTE.length)];
        y -= h;
        s += `<rect x="${x.toFixed(1)}" y="${y}" width="${w}" height="${h}" rx="2" fill="${c}"/>
          <rect x="${(x + w - 5).toFixed(1)}" y="${y + 2}" width="4" height="${h - 4}" fill="#f3ead8" opacity=".85"/>
          <rect x="${(x + 6).toFixed(1)}" y="${y + h / 2 - 1}" width="${w * .45}" height="1.6" fill="#d9b36a" opacity=".8"/>
          <rect x="${x.toFixed(1)}" y="${y}" width="${w}" height="${h}" rx="2" fill="none" stroke="#000" stroke-opacity=".25"/>`;
      }
      // kleiner Kristall obendrauf
      s += `<path d="M38 ${y}L42 ${y - 14}L47 ${y - 9}L48 ${y}Z" fill="#c9b4e6"/><path d="M42 ${y - 14}L44 ${y}L38 ${y}Z" fill="#e6dbf5"/>`;
      return `<svg width="84" height="${H}" viewBox="0 0 84 ${H}">${s}</svg>`;
    }
  },
  moon: {
    w: 52, weight: 1, draw() {
      const H = ROW_H, b = H, id = 'm' + (++gid);
      return `<svg width="52" height="${H}" viewBox="0 0 52 ${H}">
        <defs><radialGradient id="${id}" cx=".4" cy=".35"><stop offset="0" stop-color="#fff6dc"/><stop offset="1" stop-color="#e6c987"/></radialGradient>
        <radialGradient id="${id}h"><stop offset="0" stop-color="#ffe3a3" stop-opacity=".45"/><stop offset="1" stop-color="#ffe3a3" stop-opacity="0"/></radialGradient></defs>
        <circle class="glow" cx="26" cy="${b - 34}" r="34" fill="url(#${id}h)"/>
        <circle cx="26" cy="${b - 34}" r="20" fill="url(#${id})"/>
        <circle cx="19" cy="${b - 40}" r="3.5" fill="#d8b977" opacity=".6"/><circle cx="31" cy="${b - 28}" r="4.5" fill="#d8b977" opacity=".5"/><circle cx="30" cy="${b - 44}" r="2" fill="#d8b977" opacity=".6"/>
        <path d="M12 ${b}L40 ${b}L36 ${b - 10}L16 ${b - 10}Z" fill="#8a5a3b"/>
        </svg>`;
    }
  },
};
function pickDeco(r, last) {
  const pool = [];
  for (const [k, d] of Object.entries(DECOS)) if (k !== last) for (let i = 0; i < d.weight; i++) pool.push(k);
  return pool[Math.floor(r() * pool.length)];
}

/* ---------- Lichterkette ---------- */
function lightsSVG(W) {
  const span = 88, sag = 7;
  let d = `M0 4`; const bulbs = [];
  for (let x = 0; x < W; x += span) {
    const x2 = Math.min(W, x + span);
    d += `Q${(x + x2) / 2} ${4 + sag * 2 * ((x2 - x) / span)} ${x2} 4`;
  }
  const step = 46;
  let i = 0;
  for (let x = 14; x < W - 6; x += step, i++) {
    const t = (x % span) / span;
    const y = 4 + sag * 2 * 2 * t * (1 - t) + 2;
    bulbs.push([x, y, (i * 0.37) % 3.2]);
  }
  const id = 'l' + (++gid);
  return `<svg class="lights" width="${W}" height="24" viewBox="0 0 ${W} 24" preserveAspectRatio="none">
    <defs><radialGradient id="${id}"><stop offset="0" stop-color="#ffe7a6" stop-opacity=".9"/><stop offset=".35" stop-color="#ffd27a" stop-opacity=".35"/><stop offset="1" stop-color="#ffd27a" stop-opacity="0"/></radialGradient></defs>
    <path d="${d}" stroke="#2b1d14" stroke-width="1.2" fill="none" opacity=".9"/>
    ${bulbs.map(([x, y, dl]) => `<circle class="halo" cx="${x}" cy="${y}" r="11" fill="url(#${id})" style="animation-delay:${dl.toFixed(2)}s"/><circle class="bulb" cx="${x}" cy="${y}" r="3.4" fill="#fff4cf" style="animation-delay:${dl.toFixed(2)}s"/>`).join('')}
  </svg>`;
}

/* ---------- Buch-Darstellung ---------- */
function dims(b) {
  const hs = hash(bookKey(b));
  const pages = b.pages || 320;
  const h = 116 + (hs % 44);
  if (b.faceOut) return { w: Math.round(h * 0.66), h };
  return { w: Math.round(Math.max(20, Math.min(52, 15 + pages / 19))), h };
}
const initial = s => (String(s || '?').trim().split(/\s+/).pop()[0] || '?').toUpperCase();

function bookHTML(it) {
  const b = it.b, c = colorOf(b), hs = hash(bookKey(b));
  const font = FONTS[(hs >>> 3) % FONTS.length];
  const ink = lum(c) > 0.42 ? 'ink-dark' : 'ink-light';
  const isNew = newIds.has(b.id) ? ' new' : '';
  if (b.faceOut) {
    return `<button class="book face ${font} ${ink}${isNew}" data-id="${b.id}" style="--c:${c};width:${it.w}px;height:${it.h}px">
      <span class="ft">${esc(b.title)}</span><span class="fa">${esc(b.author)}</span>
      <img alt="" data-cover="${b.id}"></button>`;
  }
  const style = (hs >>> 7) % 4;
  const top = style === 2 ? 28 : 22;
  const L = it.h - top - 26;
  const showAuthor = it.w >= 30 && b.author;
  const cols = showAuthor ? 1.7 : 1;
  const len = Math.max(b.title.length, 5);
  let fs = Math.min((it.w - 6) / cols * .78, L / (len * .55));
  fs = Math.max(7.5, Math.min(15, fs));
  return `<button class="book s${style} ${font} ${ink}${isNew}" data-id="${b.id}" style="--c:${c};--fs:${fs.toFixed(1)}px;width:${it.w}px;height:${it.h}px">
    <span class="cap">${esc(b.seriesNo || '')}</span>
    <span class="txt"><span class="t">${esc(b.title)}</span>${showAuthor ? `<span class="a">${esc(b.author)}</span>` : ''}</span>
    <span class="emb">${esc(initial(b.author))}</span></button>`;
}

function decoHTML(key, r, extra = '') {
  const d = DECOS[key];
  return `<div class="deco ${extra}" style="width:${d.w}px">${d.draw(r)}</div>`;
}

/* ---------- Rendern ---------- */
function render() {
  const keys = yearKeys();
  if (!keys.includes(currentYear)) currentYear = keys[0];
  renderYears(keys);
  renderHero();
  renderCase();
}

function renderYears(keys) {
  const nav = $('#years');
  nav.innerHTML = keys.map(k => {
    const n = booksFor(k).length;
    return `<button class="chip${k === currentYear ? ' on' : ''}" data-year="${k}">${k === NONE ? 'Ohne Datum' : k}<span class="n">${n}</span></button>`;
  }).join('');
  const on = nav.querySelector('.on');
  if (on) on.scrollIntoView({ inline: 'center', block: 'nearest' });
}

function renderHero() {
  const books = booksFor(currentYear);
  const pages = books.reduce((s, b) => s + (b.pages || 0), 0);
  $('#heroTitle').textContent = currentYear === NONE ? 'Ohne Datum' : `Regal ${currentYear}`;
  let sub;
  if (!books.length) sub = currentYear === thisYear() ? 'Ein neues Regal wartet auf dich.' : 'Noch leer.';
  else sub = `${books.length} ${books.length === 1 ? 'Buch' : 'Bücher'}` + (pages ? ` · ${nf.format(pages)} Seiten` : '');
  $('#heroSub').textContent = sub;

  const goalBtn = $('#goal');
  if (currentYear === NONE) { goalBtn.hidden = true; return; }
  goalBtn.hidden = false;
  const goal = state.goals[currentYear];
  $('#goalFill').style.width = goal ? Math.min(100, books.length / goal * 100) + '%' : '0%';
  $('#goalText').textContent = goal
    ? (books.length >= goal ? `Jahresziel geschafft: ${books.length} / ${goal} ✨` : `Jahresziel: ${books.length} von ${goal}`)
    : 'Jahresziel festlegen';
}

function renderCase() {
  const el = $('#case');
  el.className = 'case ' + state.settings.wood;
  const W = el.clientWidth - 32 - 8;
  const books = booksFor(currentYear);
  const S = state.settings;
  const r = rng(hash(String(currentYear)) + S.seed * 7919);

  // Bücher + Deko in eine Reihe bringen
  const items = [];
  let next = Math.floor(r() * 3), last = null;
  books.forEach((b, i) => {
    if (S.decor && i === next) {
      const k = pickDeco(r, last); last = k;
      items.push({ type: 'deco', key: k, w: DECOS[k].w + 12 });
      next = i + 6 + Math.floor(r() * 8);
    }
    const d = dims(b);
    items.push({ type: 'book', b, w: d.w, h: d.h, space: d.w + 1 });
  });

  // auf Regalbretter verteilen
  const rows = [[]]; let used = 0;
  for (const it of items) {
    const need = it.type === 'book' ? it.space : it.w;
    if (used + need > W && rows[rows.length - 1].length) { rows.push([]); used = 0; }
    rows[rows.length - 1].push(it); used += need;
  }
  if (used > W * .7) rows.push([]);
  while (rows.length < 3) rows.push([]);

  let html = '<div class="crown"></div>';
  rows.forEach((row, ri) => {
    let inner = '';
    const empty = !row.length;
    if (empty) {
      if (S.decor && r() < .85) {
        const k = pickDeco(r, last); last = k;
        inner += decoHTML(k, r, r() < .5 ? 'end' : '');
      }
    } else {
      for (const it of row) inner += it.type === 'book' ? bookHTML(it) : decoHTML(it.key, r);
    }
    const note = (!books.length && ri === 0)
      ? `<div class="shelf-note">${currentYear === thisYear() ? `Hier ist Platz für alles, was du ${currentYear} liest.` : 'Hier steht noch nichts.'}</div>` : '';
    html += `<div class="shelf">${note}<div class="row${empty ? ' empty-row' : ''}">${inner}</div><div class="board"></div>${S.lights ? lightsSVG(W + 24) : ''}</div>`;
  });
  html += '<div class="plinth"></div>';
  el.innerHTML = html;

  el.querySelectorAll('img[data-cover]').forEach(img => {
    const b = state.books.find(x => x.id === img.dataset.cover);
    if (b) loadCover(img, b);
  });
  newIds.clear();
}

/* ---------- Cover (Open Library) ---------- */
async function coverUrl(b) {
  if (b.coverUrl !== undefined) return b.coverUrl;
  let url = '';
  try {
    if (b.isbn) {
      const u = `https://covers.openlibrary.org/b/isbn/${b.isbn}-M.jpg?default=false`;
      if (await probe(u)) url = u;
    }
    if (!url) {
      const q = new URLSearchParams({ title: b.title, author: b.author || '', limit: '1', fields: 'cover_i' });
      const res = await fetch('https://openlibrary.org/search.json?' + q);
      if (res.ok) {
        const j = await res.json();
        const id = j.docs && j.docs[0] && j.docs[0].cover_i;
        if (id) url = `https://covers.openlibrary.org/b/id/${id}-M.jpg`;
      }
    }
  } catch (e) { return ''; } // offline: später erneut versuchen
  b.coverUrl = url; save();
  return url;
}
function probe(u) {
  return new Promise(res => { const i = new Image(); i.onload = () => res(i.naturalWidth > 2); i.onerror = () => res(false); i.src = u; });
}
async function loadCover(img, b) {
  const u = await coverUrl(b);
  if (!u) return;
  img.onload = () => img.classList.add('ok');
  img.src = u;
}

/* ---------- Sheets ---------- */
function openSheet(html) {
  const s = $('#sheet');
  s.innerHTML = '<div class="grip"></div>' + html;
  s.hidden = false; $('#scrim').hidden = false;
  s.scrollTop = 0;
}
function closeSheet() {
  $('#sheet').hidden = true; $('#scrim').hidden = true;
  document.querySelectorAll('.book.pulled').forEach(b => b.classList.remove('pulled'));
}
let toastT;
function toast(html, ms = 3200) {
  const t = $('#toast'); t.innerHTML = html; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms);
}

function stars(n) {
  return `<div class="stars" id="stars">${[1, 2, 3, 4, 5].map(i => `<button type="button" data-star="${i}" class="${i <= n ? 'on' : ''}">★</button>`).join('')}</div>`;
}

function showDetail(b) {
  const c = colorOf(b);
  const meta = [
    b.series ? `${esc(b.series)}${b.seriesNo ? ' · Band ' + esc(b.seriesNo) : ''}` : '',
    b.dateRead ? `Gelesen am ${fmtDate(b.dateRead)}` : 'Lesedatum unbekannt',
    b.pages ? `${nf.format(b.pages)} Seiten` : '',
    b.publisher ? esc(b.publisher) : '',
  ].filter(Boolean).join('<br>');
  openSheet(`
    <div class="detail">
      <div class="cv ${lum(c) > 0.42 ? 'ink-dark' : ''}" style="--c:${c}"><span>${esc(b.title)}</span><img alt="" id="dcover"></div>
      <div>
        <h2>${esc(b.title)}</h2>
        <div class="by">${esc(b.author)}</div>
        <div class="stars" style="pointer-events:none;margin-top:6px">${[1, 2, 3, 4, 5].map(i => `<button class="${i <= (b.rating || 0) ? 'on' : ''}" style="font-size:20px">★</button>`).join('')}</div>
        <div class="meta">${meta}</div>
      </div>
    </div>
    <div class="row-btns" style="margin-top:16px">
      <button class="btn ghost" id="dFace">${b.faceOut ? 'Rücken zeigen' : 'Cover nach vorn'}</button>
      <button class="btn" id="dEdit">Bearbeiten</button>
    </div>`);
  loadCover($('#dcover'), b);
  $('#dEdit').onclick = () => showForm(b);
  $('#dFace').onclick = () => { b.faceOut = !b.faceOut; save(); closeSheet(); render(); };
}

function showForm(b) {
  const isNew = !b;
  const today = new Date().toISOString().slice(0, 10);
  const d = b || { title: '', author: '', dateRead: currentYear === thisYear() || currentYear === NONE ? today : `${currentYear}-12-31`, rating: 0, pages: '', seriesNo: '', series: '' };
  let rating = d.rating || 0, color = b ? b.color || '' : '';
  openSheet(`
    <h2>${isNew ? 'Buch ins Regal stellen' : 'Buch bearbeiten'}</h2>
    <label>Titel</label><input type="text" id="fTitle" value="${esc(d.title)}" autocomplete="off">
    <label>Autor:in</label><input type="text" id="fAuthor" value="${esc(d.author)}" autocomplete="off">
    <div class="two">
      <div><label>Gelesen am</label><input type="date" id="fDate" value="${esc(d.dateRead || '')}"></div>
      <div><label>Seiten</label><input type="number" id="fPages" inputmode="numeric" value="${esc(d.pages || '')}"></div>
    </div>
    <div class="two">
      <div><label>Reihe</label><input type="text" id="fSeries" value="${esc(d.series || '')}"></div>
      <div><label>Band Nr.</label><input type="text" id="fNo" inputmode="decimal" value="${esc(d.seriesNo || '')}"></div>
    </div>
    <label>Bewertung</label>${stars(rating)}
    <label>Farbe des Buchrückens</label>
    <div class="swatches" id="sw"><button type="button" class="swatch auto${color ? '' : ' on'}" data-c="" title="automatisch"></button>${PALETTE.map(p => `<button type="button" class="swatch${p === color ? ' on' : ''}" data-c="${p}" style="background:${p}"></button>`).join('')}</div>
    <button class="btn" id="fSave" style="margin-top:20px">${isNew ? 'Ins Regal stellen' : 'Speichern'}</button>
    ${isNew ? '' : '<button class="btn danger" id="fDel">Aus dem Regal nehmen</button>'}`);

  $('#stars').onclick = e => {
    const s = e.target.closest('[data-star]'); if (!s) return;
    const v = +s.dataset.star; rating = rating === v ? 0 : v;
    $('#stars').querySelectorAll('button').forEach(x => x.classList.toggle('on', +x.dataset.star <= rating));
  };
  $('#sw').onclick = e => {
    const s = e.target.closest('.swatch'); if (!s) return;
    color = s.dataset.c;
    $('#sw').querySelectorAll('.swatch').forEach(x => x.classList.toggle('on', x === s));
  };
  $('#fSave').onclick = () => {
    const title = $('#fTitle').value.trim();
    if (!title) { $('#fTitle').focus(); return; }
    const t = b || { id: uid(), addedAt: Date.now(), source: 'manual' };
    const oldKey = b && bookKey(b);
    Object.assign(t, {
      title, author: $('#fAuthor').value.trim(),
      dateRead: $('#fDate').value || null,
      pages: parseInt($('#fPages').value, 10) || null,
      series: $('#fSeries').value.trim(), seriesNo: $('#fNo').value.trim(),
      rating, color: color || undefined,
    });
    if (oldKey && oldKey !== bookKey(t)) delete t.coverUrl;
    if (isNew) { state.books.push(t); newIds.add(t.id); }
    save(); closeSheet();
    const y = yearOf(t); currentYear = y || NONE;
    render();
    if (isNew) toast(`<b>Eingeräumt!</b><i>„${esc(title)}“ steht jetzt im Regal.</i>`);
  };
  if (!isNew) {
    const del = $('#fDel');
    del.onclick = () => {
      if (!del.classList.contains('armed')) { del.classList.add('armed'); del.textContent = 'Wirklich entfernen?'; return; }
      state.books = state.books.filter(x => x !== b); save(); closeSheet(); render();
    };
  }
  if (isNew) setTimeout(() => $('#fTitle').focus(), 300);
}

function showGoal() {
  const g = state.goals[currentYear] || '';
  openSheet(`<h2>Jahresziel ${currentYear}</h2>
    <p>Wie viele Bücher möchtest du ${currentYear} lesen?</p>
    <input type="number" id="gVal" inputmode="numeric" min="1" value="${g}">
    <button class="btn" id="gSave">Speichern</button>
    ${g ? '<button class="btn ghost" id="gDel">Kein Ziel</button>' : ''}`);
  $('#gSave').onclick = () => {
    const v = parseInt($('#gVal').value, 10);
    if (v > 0) state.goals[currentYear] = v; else delete state.goals[currentYear];
    save(); closeSheet(); renderHero();
  };
  if (g) $('#gDel').onclick = () => { delete state.goals[currentYear]; save(); closeSheet(); renderHero(); };
}

function showMenu() {
  const S = state.settings;
  openSheet(`
    <h2>Regal</h2>
    <button class="btn" id="mImport">Goodreads-Export importieren</button>
    <details style="margin-top:8px"><summary style="font-size:15px;color:#7b6550;padding:6px 0">So bekommst du die Datei aus Goodreads</summary>
      <ol>
        <li>Am Handy Chrome öffnen und <a href="https://www.goodreads.com/review/import" target="_blank" rel="noopener">goodreads.com/review/import</a> aufrufen (ggf. im Chrome-Menü „Desktopwebsite“ aktivieren) und einloggen.</li>
        <li>Auf <b>„Export Library“</b> tippen und kurz warten.</li>
        <li>Den erscheinenden Link <b>„Your export from …“</b> antippen – die Datei <i>goodreads_library_export.csv</i> landet in den Downloads.</li>
        <li>Hier oben auf „Goodreads-Export importieren“ tippen und die Datei auswählen.</li>
      </ol>
      <p>Alle Bücher im Regal „read“ werden nach ihrem Lesedatum auf die Jahres-Regale verteilt. Du kannst jederzeit neu importieren – vorhandene Bücher werden aktualisiert, nicht doppelt eingestellt.</p>
    </details>

    <h3>Regal-Schmuck</h3>
    <div class="toggle">Pflanzen, Kerzen & Deko<input type="checkbox" id="tDecor" ${S.decor ? 'checked' : ''}></div>
    <div class="toggle">Lichterkette<input type="checkbox" id="tLights" ${S.lights ? 'checked' : ''}></div>
    <label>Holz</label>
    <select id="tWood">${Object.entries(WOODS).map(([k, v]) => `<option value="${k}"${k === S.wood ? ' selected' : ''}>${v}</option>`).join('')}</select>
    <button class="btn ghost" id="tShuffle">Deko neu anordnen</button>

    <h3>Sicherung</h3>
    <div class="row-btns"><button class="btn ghost" id="bExport">Backup speichern</button><button class="btn ghost" id="bImport">Backup laden</button></div>
    <button class="btn danger" id="bWipe">Alle Bücher löschen</button>
    <p style="font-size:14px;color:#8a7056;margin-top:18px">${state.books.length} Bücher gespeichert – nur auf diesem Gerät.</p>`);

  $('#mImport').onclick = () => $('#fileCsv').click();
  const upd = () => { save(); renderCase(); };
  $('#tDecor').onchange = e => { S.decor = e.target.checked; upd(); };
  $('#tLights').onchange = e => { S.lights = e.target.checked; upd(); };
  $('#tWood').onchange = e => { S.wood = e.target.value; upd(); };
  $('#tShuffle').onclick = () => { S.seed = (S.seed + 1) % 100000; upd(); };
  $('#bExport').onclick = exportBackup;
  $('#bImport').onclick = () => $('#fileJson').click();
  const wipe = $('#bWipe');
  wipe.onclick = () => {
    if (!wipe.classList.contains('armed')) { wipe.classList.add('armed'); wipe.textContent = 'Wirklich alles löschen?'; return; }
    state.books = []; state.goals = {}; save(); closeSheet(); render();
  };
}

async function exportBackup() {
  try {
    await platform.saveFile(`buecherregal-backup-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(state, null, 1), 'application/json');
  } catch (err) {
    toast(`<b>Backup fehlgeschlagen</b><i>${esc(err.message)}</i>`, 5000);
  }
}

/* ---------- Ereignisse ---------- */
$('#years').onclick = e => {
  const c = e.target.closest('[data-year]'); if (!c) return;
  currentYear = c.dataset.year === NONE ? NONE : +c.dataset.year;
  render();
};
$('#case').onclick = e => {
  const el = e.target.closest('.book'); if (!el) return;
  const b = state.books.find(x => x.id === el.dataset.id); if (!b) return;
  el.classList.add('pulled');
  setTimeout(() => showDetail(b), 120);
};
$('#btnAdd').onclick = () => showForm(null);
$('#btnMenu').onclick = showMenu;
$('#goal').onclick = showGoal;
$('#scrim').onclick = closeSheet;
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

$('#fileCsv').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try {
    const { added, updated } = importGoodreads(await f.text());
    closeSheet();
    const ys = yearKeys();
    currentYear = ys.includes(thisYear()) && booksFor(thisYear()).length ? thisYear() : ys[0];
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    toast(`<b>Dein Regal steht</b><i>${added} ${added === 1 ? 'Buch ist' : 'Bücher sind'} eingezogen${updated ? `, ${updated} aktualisiert` : ''}.</i>`, 4500);
  } catch (err) {
    toast(`<b>Import fehlgeschlagen</b><i>${esc(err.message)}</i>`, 5000);
  }
};
$('#fileJson').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try {
    const s = JSON.parse(await f.text());
    if (!Array.isArray(s.books)) throw new Error('Keine gültige Sicherung.');
    state = { books: s.books, settings: Object.assign(defaults().settings, s.settings), goals: s.goals || {} };
    save(); closeSheet(); render();
    toast(`<b>Backup geladen</b><i>${state.books.length} Bücher wiederhergestellt.</i>`);
  } catch (err) {
    toast(`<b>Laden fehlgeschlagen</b><i>${esc(err.message)}</i>`, 5000);
  }
};

// Wischen zwischen den Jahren
let tx = null, ty = 0;
$('#main').addEventListener('touchstart', e => { if (e.touches.length === 1) { tx = e.touches[0].clientX; ty = e.touches[0].clientY; } }, { passive: true });
$('#main').addEventListener('touchend', e => {
  if (tx === null) return;
  const dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty; tx = null;
  if (Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * .6) return;
  const keys = yearKeys(); const i = keys.indexOf(currentYear);
  const j = dx < 0 ? i + 1 : i - 1; // nach links wischen = älteres Jahr
  if (j >= 0 && j < keys.length) { currentYear = keys[j]; render(); }
}, { passive: true });

platform.onBack(() => {
  if ($('#sheet').hidden) return false;
  closeSheet();
  return true;
});

// Erst die Daten laden, dann alles starten, was rendert oder speichert
load().then(s => {
  state = s;
  render();
  if (document.fonts) document.fonts.ready.then(renderCase);

  // Regalbreite ändert sich (Drehen, Fenstergröße) -> Bücher neu verteilen
  let rz, lastW = 0;
  new ResizeObserver(entries => {
    const w = Math.round(entries[0].contentRect.width);
    if (w === lastW) return;
    const first = !lastW; lastW = w;
    if (first) return;
    clearTimeout(rz); rz = setTimeout(renderCase, 120);
  }).observe($('#case'));
  // Wenn die App über Neujahr offen bleibt: neues Regal anlegen
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
  document.body.inert = false;
}).catch(err => {
  // Bedienung bleibt gesperrt, damit vorhandene Daten nicht überschrieben werden
  toast(`<b>Daten konnten nicht geladen werden</b><i>${esc(err.message)}</i>`, 60000);
});

// In der Android-App liegen alle Dateien lokal, dort braucht es keinen Service Worker
if (!platform.native && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

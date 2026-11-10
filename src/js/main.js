/**
 * Pranch — moodboard em canvas livre.
 *
 * Arquivo principal da interface: estado, desenho do quadro, interação com
 * ponteiro e teclado, pranchas, importação e exportação.
 * Veja docs/ARQUITETURA.md para o mapa das seções.
 */
import '@fontsource/archivo/latin-400.css';
import '@fontsource/archivo/latin-600.css';
import '@fontsource/archivo/latin-700.css';
import '@fontsource/archivo/latin-800.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import '../styles/app.css';
import { store } from './storage.js';
import { makePDF } from './pdf.js';
import { cleanBoard, imageFromDataURL, isAcceptedImageFile, LIMITS } from './sanitize.js';

const $ = (s, r = document) => r.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const IS_DESKTOP = location.protocol === 'app:';
const SVGNS = 'http://www.w3.org/2000/svg';
const stage = $('#stage'), world = $('#world'), svg = $('#links'), hsvg = $('#hsvg'), labels = $('#labels'), grid = $('#grid');
const marquee = $('#marquee'), ctx = $('#ctx'), statusEl = $('#status'), nameInput = $('#board-name');

/* ---------- Estado ---------- */
let boards = [];            // todas as pranchas (em memória)
let board = null;           // prancha atual
let view = { x: 0, y: 0, k: 1 };
const sel = new Set();      // ids de itens selecionados
let selLink = null;
let tool = 'select';
let editing = null;         // id do texto em edição
let editingLabel = null;
let drag = null;
let spaceDown = false;
let lastWorld = null, lastPt = null, lastLbl = null;
const blobs = new Map(), urls = new Map(), els = new Map();
let undoStack = [], redoStack = [], lastSnap = '';

const item = id => board.items.find(i => i.id === id);
const snap = () => JSON.stringify({ items: board.items, links: board.links });

/* ---------- Vista ---------- */
function applyView() {
  world.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.k})`;
  world.style.setProperty('--inv', 1 / view.k);
  let s = 24 * view.k; while (s < 14) s *= 4;
  grid.style.backgroundSize = `${s}px ${s}px`;
  grid.style.backgroundPosition = `${view.x}px ${view.y}px`;
  $('#z-pct').textContent = Math.round(view.k * 100) + '%';
}
function toWorld(cx, cy) { const r = stage.getBoundingClientRect(); return { x: (cx - r.left - view.x) / view.k, y: (cy - r.top - view.y) / view.k }; }
function centerWorld() { const r = stage.getBoundingClientRect(); return toWorld(r.left + r.width / 2, r.top + r.height / 2); }
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const clampK = k => Math.min(4, Math.max(0.08, k));
let anim = null, animRaf = 0, animT = 0;
function stopAnim() { if (anim) { anim = null; cancelAnimationFrame(animRaf); animRaf = 0; scheduleSave(); } }
function runAnim() { if (!animRaf) { animT = performance.now(); animRaf = requestAnimationFrame(tick); } }
function tick(now) {
  animRaf = 0; if (!anim) return;
  const dt = Math.min(40, now - animT); animT = now;
  if (anim.kind === 'inertia') {
    view.x += anim.vx * dt; view.y += anim.vy * dt; const f = Math.exp(-dt / 280); anim.vx *= f; anim.vy *= f; applyView();
    if (Math.hypot(anim.vx, anim.vy) < 0.03) { anim = null; scheduleSave(); return; }
  } else {
    const g = anim.goal, f = 1 - Math.exp(-dt / anim.tau), an = anim.anchor;
    view.k += (g.k - view.k) * f;
    if (an) { view.x = an.ax - an.wx * view.k; view.y = an.ay - an.wy * view.k; } else { view.x += (g.x - view.x) * f; view.y += (g.y - view.y) * f; }
    if (Math.abs(g.k / view.k - 1) < 0.0008 && (an || (Math.abs(g.x - view.x) < 0.3 && Math.abs(g.y - view.y) < 0.3))) {
      view.k = g.k; if (an) { view.x = an.ax - an.wx * g.k; view.y = an.ay - an.wy * g.k; } else { view.x = g.x; view.y = g.y; }
      anim = null; applyView(); scheduleSave(); return;
    }
    applyView();
  }
  animRaf = requestAnimationFrame(tick);
}
/* Zoom preso a um ponto da tela: o ponto do quadro sob ele fica parado enquanto a escala suaviza. */
function zoomTo(k, ax, ay, tau) {
  k = clampK(k); const wx = (ax - view.x) / view.k, wy = (ay - view.y) / view.k;
  if (reduceMotion.matches) { stopAnim(); view.k = k; view.x = ax - wx * k; view.y = ay - wy * k; applyView(); scheduleSave(); return; }
  anim = { kind: 'ease', tau: tau || 80, goal: { k }, anchor: { ax, ay, wx, wy } }; runAnim();
}
function zoomBy(f) { const r = stage.getBoundingClientRect(); const base = anim && anim.kind === 'ease' && anim.anchor ? anim.goal.k : view.k; zoomTo(base * f, r.width / 2, r.height / 2, 90); }
function goToView(g) {
  if (reduceMotion.matches) { stopAnim(); view = { ...g }; applyView(); scheduleSave(); return; }
  anim = { kind: 'ease', tau: 95, goal: g }; runAnim();
}
function fitView(animate) {
  if (!board.items.length) { const g = { x: 0, y: 0, k: 1 }; if (animate) return goToView(g); view = g; applyView(); return; }
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const it of board.items) { const r = rectOf(it); a = Math.min(a, r.x); b = Math.min(b, r.y); c = Math.max(c, r.x + r.w); d = Math.max(d, r.y + r.h); }
  const s = stage.getBoundingClientRect(), pad = 64, L = 80, T = 64, W = s.width - L, H = s.height - T - 56;
  const k = Math.min(1, Math.max(0.08, Math.min((W - pad * 2) / (c - a), (H - pad * 2) / (d - b))));
  const g = { k, x: L + (W - (c - a) * k) / 2 - a * k, y: T + (H - (d - b) * k) / 2 - b * k };
  if (animate) return goToView(g);
  stopAnim(); view = g; applyView(); scheduleSave();
}

/* ---------- Itens ---------- */
function rectOf(it) { const el = els.get(it.id); return { x: it.x, y: it.y, w: el ? el.offsetWidth : it.w, h: el ? el.offsetHeight : (it.type === 'image' ? it.w / it.ratio : 60) }; }
let animateIn = false;
const FS = { p: 14, m: 21, g: 44 }, DIRS = { nw: [-1, -1], n: [0, -1], ne: [1, -1], e: [1, 0], se: [1, 1], s: [0, 1], sw: [-1, 1], w: [-1, 0] };
const fsOf = it => it.fs || FS[it.size || 'p'];
const FS_MIN = 4, FS_MAX = 1000;
const pctOfFs = f => Math.max(0, Math.min(100, Math.round(Math.log(f / FS_MIN) / Math.log(FS_MAX / FS_MIN) * 100)));
const fsOfPct = p => Math.round(FS_MIN * Math.pow(FS_MAX / FS_MIN, p / 100) * 10) / 10;
/* Maior tamanho de fonte em que o texto cabe na altura fixa da caixa. */
function fitFont(el) {
  const t = el.firstChild, cs = getComputedStyle(el);
  const fits = f => { el.style.fontSize = f + 'px'; return parseFloat(cs.paddingTop) + t.offsetHeight + parseFloat(cs.paddingBottom) <= el.clientHeight; };
  let lo = FS_MIN, hi = FS_MAX; if (!fits(lo)) return lo;
  for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
  el.style.fontSize = lo + 'px'; return Math.round(lo * 10) / 10;
}
function createEl(it) {
  const el = document.createElement('div'); el.dataset.id = it.id;
  if (it.type === 'image') { const img = document.createElement('img'); img.alt = ''; img.draggable = false; el.appendChild(img); }
  else {
    const t = document.createElement('div'); t.className = 'txt'; t.spellcheck = false; el.appendChild(t);
    t.addEventListener('blur', () => { if (editing === it.id) finishEdit(); });
    t.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); t.blur(); } e.stopPropagation(); });
    t.addEventListener('input', () => { const o = item(it.id); if (o && o.h && o.sc !== false) o.fs = fitFont(el); drawLinks(); });
  }
  for (const k in DIRS) { const hr = document.createElement('div'); hr.className = 'h-r ' + k; hr.dataset.hd = k; el.appendChild(hr); }
  const hl = document.createElement('div'); hl.className = 'h-link'; hl.title = 'Arraste até outro item para ligar'; el.appendChild(hl);
  if (animateIn && !reduceMotion.matches) { el.dataset.enter = '1'; el.addEventListener('animationend', () => delete el.dataset.enter, { once: true }); }
  world.appendChild(el); els.set(it.id, el); return el;
}
function updateEl(it) {
  const el = els.get(it.id) || createEl(it);
  el.style.left = it.x + 'px'; el.style.top = it.y + 'px'; el.style.width = it.w + 'px'; el.style.zIndex = it.z || 1;
  let cls = 'item ' + it.type;
  if (it.type === 'image') {
    el.style.height = (it.w / it.ratio) + 'px';
    const img = el.firstChild, u = urls.get(it.blob) || ''; if (img.getAttribute('src') !== u) img.setAttribute('src', u);
  } else {
    cls += ` s-${it.size || 'p'} k-${it.kind || 'texto'} f-${it.fill || 'none'} a-${it.align || 'left'}`;
    const fit = !!it.h && it.sc !== false;
    el.style.fontSize = fsOf(it) + 'px'; el.style.height = fit ? it.h + 'px' : ''; el.style.minHeight = !fit && it.h ? it.h + 'px' : '';
    if (editing !== it.id) { const t = el.firstChild; if (t.textContent !== it.text) t.textContent = it.text; }
    else cls += ' editing';
  }
  if (sel.has(it.id)) cls += ' sel' + (sel.size === 1 ? ' single' : '');
  el.className = cls;
}
function sync() {
  const ids = new Set(board.items.map(i => i.id));
  for (const [id, el] of els) if (!ids.has(id)) { el.remove(); els.delete(id); }
  for (const it of board.items) updateEl(it);
  $('#empty').classList.toggle('hide', !!board.items.length);
  drawLinks(); renderCtx();
}
function topZ() { return board.items.reduce((m, i) => Math.max(m, i.z || 1), 0); }

/* ---------- Ligações ---------- */
function edge(r, tx, ty, pad) {
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2, dx = tx - cx, dy = ty - cy;
  if (!dx && !dy) return { x: cx, y: cy };
  const s = Math.min(dx ? (r.w / 2 + pad) / Math.abs(dx) : Infinity, dy ? (r.h / 2 + pad) / Math.abs(dy) : Infinity);
  return { x: cx + dx * s, y: cy + dy * s };
}
function mk(tag, attrs) { const n = document.createElementNS(SVGNS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; }
/* Cada ponta da seta é um item (from/to) ou um ponto livre (fp/tp). pts são pontos intermediários que você insere
   clicando na seta; smooth desenha uma curva passando por eles em vez de segmentos retos. */
function endRef(l, end) {
  const id = end === 'a' ? l.from : l.to;
  if (id) { const it = item(id); if (!it) return null; const r = rectOf(it); return { rect: r, x: r.x + r.w / 2, y: r.y + r.h / 2 }; }
  const p = end === 'a' ? l.fp : l.tp; return p ? { x: p.x, y: p.y } : null;
}
function migrateBend(l) { // setas curvadas na versão anterior viram um ponto + curva suave
  if (!l.bend) return; const A = endRef(l, 'a'), B = endRef(l, 'b');
  if (A && B) { const m = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 }, c = { x: m.x + l.bend.x, y: m.y + l.bend.y }; l.pts = [{ x: .25 * A.x + .5 * c.x + .25 * B.x, y: .25 * A.y + .5 * c.y + .25 * B.y }]; l.smooth = true; }
  delete l.bend;
}
function geom(l) {
  migrateBend(l);
  const A = endRef(l, 'a'), B = endRef(l, 'b'); if (!A || !B) return null;
  const pts = l.pts || [], n1 = pts[0] || B, n2 = pts[pts.length - 1] || A;
  const a = A.rect ? edge(A.rect, n1.x, n1.y, 6) : { x: A.x, y: A.y }, b = B.rect ? edge(B.rect, n2.x, n2.y, 8) : { x: B.x, y: B.y };
  const P = [a, ...pts, b]; if (P.length === 2 && Math.hypot(b.x - a.x, b.y - a.y) < 2) return null;
  return { a, b, P, smooth: !!l.smooth && pts.length > 0 };
}
/* Curva Catmull-Rom passando por todos os pontos, convertida em béziers cúbicas. */
function segs(P, smooth) {
  const out = [];
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[i - 1] || P[i], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2] || p2;
    out.push(smooth ? [p1, { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 }, { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 }, p2] : [p1, p1, p2, p2]);
  }
  return out;
}
const bez = (s, t) => { const u = 1 - t; return { x: u * u * u * s[0].x + 3 * u * u * t * s[1].x + 3 * u * t * t * s[2].x + t * t * t * s[3].x, y: u * u * u * s[0].y + 3 * u * u * t * s[1].y + 3 * u * t * t * s[2].y + t * t * t * s[3].y }; };
function pathD(S) { let d = `M${S[0][0].x},${S[0][0].y}`; for (const s of S) d += s[1] === s[0] && s[2] === s[3] ? ` L${s[3].x},${s[3].y}` : ` C${s[1].x},${s[1].y} ${s[2].x},${s[2].y} ${s[3].x},${s[3].y}`; return d; }
/* Ponto no meio do comprimento (para o rótulo) e segmento mais próximo de um clique (para inserir ponto). */
function sample(S, f) { const out = []; S.forEach((s, i) => { for (let k = 0; k <= 16; k++) out.push({ i, ...f(s, k / 16) }); }); return out; }
function midOf(S) {
  const pts = sample(S, bez); let L = 0; const acc = [0]; for (let i = 1; i < pts.length; i++) { L += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); acc.push(L); }
  const h = L / 2; for (let i = 1; i < pts.length; i++) if (acc[i] >= h) { const t = (h - acc[i - 1]) / ((acc[i] - acc[i - 1]) || 1); return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t }; }
  return pts[0];
}
function nearestSeg(S, q) { let best = 0, bd = Infinity; for (const p of sample(S, bez)) { const d = Math.hypot(p.x - q.x, p.y - q.y); if (d < bd) { bd = d; best = p.i; } } return best; }
function drawLinks() {
  if (editingLabel) return;
  svg.textContent = ''; hsvg.textContent = ''; labels.textContent = ''; let selG = null, selL = null;
  for (const l of board.links) {
    const gm = geom(l); if (!gm) continue;
    const S = segs(gm.P, gm.smooth), last = S[S.length - 1], b = gm.b, sw = l.sw || 1.6, hs = 9 + sw * 1.5, arrow = l.arrow !== false;
    let from = last[2] !== last[3] && Math.hypot(b.x - last[2].x, b.y - last[2].y) > 1 ? last[2] : last[0];
    let dx = b.x - from.x, dy = b.y - from.y, dl = Math.hypot(dx, dy) || 1; const ux = dx / dl, uy = dy / dl;
    const g = mk('g', { 'data-link': l.id }); if (selLink === l.id) g.setAttribute('class', 'sel');
    g.appendChild(mk('path', { class: 'hit', d: pathD(S) }));
    let V = S;
    if (arrow) { const e = { x: b.x - ux * hs * .75, y: b.y - uy * hs * .75 }; V = S.slice(0, -1).concat([[last[0], last[1], last[2] === last[3] ? e : last[2], e]]); }
    g.appendChild(mk('path', { class: 'vis', 'stroke-width': sw, d: pathD(V) }));
    if (arrow) { const hw = hs * .45; g.appendChild(mk('polygon', { class: 'head', points: `${b.x},${b.y} ${b.x - ux * hs - uy * hw},${b.y - uy * hs + ux * hw} ${b.x - ux * hs + uy * hw},${b.y - uy * hs - ux * hw}` })); }
    svg.appendChild(g);
    if (l.label) { const m = midOf(S); labels.appendChild(labelEl(l, m.x, m.y)); }
    if (selLink === l.id) { selG = gm; selL = l; }
  }
  if (selG) {
    const handle = (k, pt, cls) => {
      const h = mk('g', { class: 'hd ' + cls, 'data-h': k });
      h.setAttribute('style', `transform:translate(${pt.x}px,${pt.y}px) scale(var(--inv))`);
      h.appendChild(mk('circle', { class: 'z', r: 14 })); h.appendChild(mk('circle', { class: 'v', r: cls === 'm' ? 6 : 7 }));
      if (cls === 'm') h.appendChild(mk('title', {})).textContent = 'Arraste para mover · duplo clique remove'; hsvg.appendChild(h);
    };
    handle('a', selG.a, 'end'); handle('b', selG.b, 'end');
    (selL.pts || []).forEach((p, i) => handle('p' + i, p, 'm'));
  }
  if (drag && drag.type === 'link' && drag.to) {
    let s0 = drag.fp; if (drag.from) { const A = item(drag.from); s0 = A ? edge(rectOf(A), drag.to.x, drag.to.y, 6) : null; }
    if (s0) svg.appendChild(mk('line', { class: 'temp', x1: s0.x, y1: s0.y, x2: drag.to.x, y2: drag.to.y }));
  }
}
function insertPoint(l, q) {
  const gm = geom(l); if (!gm) return -1; const i = nearestSeg(segs(gm.P, gm.smooth), q);
  l.pts = l.pts || []; l.pts.splice(i, 0, { x: q.x, y: q.y }); return i;
}
function labelEl(l, x, y) {
  const d = document.createElement('div'); d.className = 'lbl' + (selLink === l.id ? ' sel' : ''); d.dataset.link = l.id; d.textContent = l.label || '';
  d.style.left = x + 'px'; d.style.top = y + 'px'; return d;
}
function editLabel(id) {
  const l = board.links.find(x => x.id === id); if (!l) return;
  selLink = id; sel.clear(); sync();
  let d = labels.querySelector(`[data-link="${id}"]`);
  if (!d) { const gm = geom(l); if (!gm) return; const m = midOf(segs(gm.P, gm.smooth)); d = labelEl(l, m.x, m.y); labels.appendChild(d); }
  editingLabel = id; d.contentEditable = 'true'; d.spellcheck = false;
  d.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); d.blur(); } e.stopPropagation(); });
  d.addEventListener('blur', () => { l.label = d.textContent.trim().slice(0, 80); editingLabel = null; changed(); sync(); }, { once: true });
  setTimeout(() => { d.focus(); const r = document.createRange(); r.selectNodeContents(d); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }, 0);
}

/* ---------- Histórico e salvamento ---------- */
function histUI() { $('#btn-undo').disabled = !undoStack.length; $('#btn-redo').disabled = !redoStack.length; }
function changed() {
  const now = snap(); if (now === lastSnap) return;
  undoStack.push(lastSnap); if (undoStack.length > 80) undoStack.shift(); redoStack = []; lastSnap = now; histUI(); scheduleSave();
}
function restore(s) { setTimeout(histUI); const o = JSON.parse(s); board.items = o.items; board.links = o.links; lastSnap = s; for (const id of [...sel]) if (!item(id)) sel.delete(id); selLink = null; sync(); scheduleSave(); }
function undo() { if (!undoStack.length) return; redoStack.push(lastSnap); restore(undoStack.pop()); }
function redo() { if (!redoStack.length) return; undoStack.push(lastSnap); restore(redoStack.pop()); }
let saveTimer = 0, storeOk = false;
function scheduleSave() { clearTimeout(saveTimer); saveTimer = setTimeout(save, 400); }
async function save() {
  clearTimeout(saveTimer); if (!board) return;
  board.view = { ...view }; board.updated = Date.now();
  const ok = storeOk && (await store.put('boards', board)) !== undefined;
  if (ok) { store.put('meta', board.id, 'current'); setStatus((IS_DESKTOP ? 'Salvo neste computador às ' : 'Salvo neste navegador às ') + new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })); }
  else setStatus('Sem salvamento automático aqui. Use Salvar arquivo.', true);
}
function setStatus(t, warn) { statusEl.textContent = t; statusEl.classList.toggle('warn', !!warn); }

/* ---------- Criar conteúdo ---------- */
function imageSize(url) { return new Promise(res => { const im = new Image(); im.onload = () => { const w = im.naturalWidth || 400, h = im.naturalHeight || 300; res(w > LIMITS.imageSide || h > LIMITS.imageSide || w * h > LIMITS.imagePixels ? null : { w, h }); }; im.onerror = () => res(null); im.src = url; }); }
async function addImages(files, pos) {
  const all = [...files], list = all.filter(isAcceptedImageFile);
  if (!list.length) { toast(all.some(f => f.size > LIMITS.imageBytes) ? 'Imagem grande demais. O limite é 64 MB por imagem.' : 'Nesta etapa a prancha aceita imagens (PNG, JPEG, GIF, WebP, AVIF, BMP ou SVG).'); return; }
  if (list.length < all.length) toast('Alguns arquivos foram ignorados: só imagens de até 64 MB entram.');
  pos = pos || centerWorld(); sel.clear(); selLink = null; let n = 0;
  for (const f of list) {
    const id = uid(), url = URL.createObjectURL(f); const d = await imageSize(url);
    if (!d) { URL.revokeObjectURL(url); toast('Não consegui ler "' + f.name + '". O arquivo está corrompido ou a imagem é grande demais (limite de 100 megapixels).'); continue; }
    blobs.set(id, f); urls.set(id, url); if (storeOk) store.put('blobs', f, id);
    const w = Math.min(360, d.w); const it = { id: uid(), type: 'image', blob: id, x: pos.x - w / 2 + n * 28, y: pos.y - (w / (d.w / d.h)) / 2 + n * 28, w, ratio: d.w / d.h, z: topZ() + 1 };
    board.items.push(it); sel.add(it.id); n++;
  }
  sync(); changed();
}
function addText(pos, text, kind, edit) {
  const it = { id: uid(), type: 'text', kind: kind || 'texto', text: text || '', x: pos.x, y: pos.y, w: kind === 'trecho' ? 300 : 240, size: 'p', fill: 'none', z: topZ() + 1 };
  board.items.push(it); sel.clear(); selLink = null; sel.add(it.id); sync();
  if (edit) startEdit(it.id); else changed();
  return it;
}
function startEdit(id) {
  const it = item(id); if (!it || it.type !== 'text') return;
  editing = id; sel.clear(); sel.add(id); sync();
  const t = els.get(id).firstChild; try { t.contentEditable = 'plaintext-only'; } catch { t.contentEditable = 'true'; }
  if (t.contentEditable !== 'plaintext-only') t.contentEditable = 'true';
  setTimeout(() => { t.focus(); const r = document.createRange(); r.selectNodeContents(t); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }, 0);
}
function finishEdit() {
  const id = editing, it = item(id); editing = null; if (!it) return;
  const t = els.get(id).firstChild; t.contentEditable = 'false'; it.text = t.innerText.replace(/\n+$/, '').slice(0, LIMITS.textChars);
  t.textContent = it.text; // descarta qualquer marcação que tenha entrado durante a edição
  if (!it.text.trim()) { removeItems([id]); changed(); sync(); return; }
  if (it.h && it.sc !== false) it.fs = fitFont(els.get(id));
  changed(); sync();
}
function removeItems(ids) {
  const s = new Set(ids); board.items = board.items.filter(i => !s.has(i.id)); board.links = board.links.filter(l => !s.has(l.from) && !s.has(l.to)); for (const id of ids) sel.delete(id);
}
function deleteSelection() {
  if (selLink) { board.links = board.links.filter(l => l.id !== selLink); selLink = null; }
  else if (sel.size) removeItems([...sel]); else return;
  sync(); changed();
}
function duplicate() {
  if (!sel.size) return; const map = new Map(); let z = topZ();
  for (const id of [...sel]) { const it = item(id); const c = { ...it, id: uid(), x: it.x + 28, y: it.y + 28, z: ++z }; map.set(id, c.id); board.items.push(c); }
  for (const l of [...board.links]) if (map.has(l.from) && map.has(l.to)) board.links.push({ ...l, id: uid(), from: map.get(l.from), to: map.get(l.to), pts: l.pts && l.pts.map(o => ({ x: o.x + 28, y: o.y + 28 })) });
  sel.clear(); for (const v of map.values()) sel.add(v); sync(); changed();
}
function order(front) {
  const chosen = board.items.filter(i => sel.has(i.id)).sort((a, b) => (a.z || 1) - (b.z || 1));
  if (front) { let z = topZ(); for (const it of chosen) it.z = ++z; }
  else { const min = board.items.reduce((m, i) => Math.min(m, i.z || 1), Infinity); let z = min - chosen.length; for (const it of chosen) it.z = z++; const lo = board.items.reduce((m, i) => Math.min(m, i.z), Infinity); if (lo < 1) for (const it of board.items) it.z += 1 - lo; }
  sync(); changed();
}

/* ---------- Barra de contexto ---------- */
function renderCtx() {
  let h = '';
  if (selLink) {
    const l = board.links.find(x => x.id === selLink);
    if (l) {
      const w = l.sw || 1.6;
      h = `<div class="grp"><button data-act="arrow" aria-pressed="${l.arrow !== false}" title="Mostrar ou esconder a ponta da seta">Seta</button><button data-act="flip" title="Inverter o sentido">Inverter</button><button data-act="label" title="Escrever um rótulo na ligação">Rótulo</button></div>`;
      h += `<div class="grp">${[['1.6', 'Fina'], ['3.5', 'Média'], ['6', 'Grossa']].map(([v, t]) => `<button data-act="sw" data-v="${v}" aria-pressed="${w === parseFloat(v)}" title="Espessura da linha">${t}</button>`).join('')}</div>`;
      if (l.pts && l.pts.length) h += `<div class="grp"><button data-act="smooth" aria-pressed="${!!l.smooth}" title="Curva suave passando pelos pontos">Curva</button><button data-act="straight" title="Remover todos os pontos">Limpar pontos</button></div>`;
      h += `<div class="grp"><button class="danger" data-act="del">Excluir</button></div>`;
    }
  } else if (sel.size && !editing) {
    const its = [...sel].map(item).filter(Boolean);
    if (its.length && its.every(i => i.type === 'text')) {
      const fl = its[0].fill || 'none', fs = Math.round(fsOf(its[0])), al = its[0].align || 'left';
      const AL = [['left', 'M2 3h12M2 7h8M2 11h11', 'Alinhar à esquerda'], ['center', 'M2 3h12M4 7h8M3 11h10', 'Centralizar'], ['right', 'M2 3h12M6 7h8M3 11h11', 'Alinhar à direita'], ['justify', 'M2 3h12M2 7h12M2 11h12', 'Justificar']];
      h += `<div class="grp">${[['p', 'P'], ['m', 'M'], ['g', 'G']].map(([v, t]) => `<button data-act="size" data-v="${v}" aria-pressed="${fs === FS[v]}" title="Tamanho do texto (${FS[v]}px)">${t}</button>`).join('')}</div>`;
      const pc = pctOfFs(fsOf(its[0]));
      h += `<div class="grp rng"><input type="range" min="0" max="100" step="1" value="${pc}" data-act="fs" aria-label="Tamanho do texto, de 0 a 100%" title="${fs}px"><span class="val">${pc}%</span></div>`;
      h += `<div class="grp">${AL.map(([v, d, t]) => `<button class="sw" data-act="align" data-v="${v}" aria-pressed="${al === v}" title="${t}"><svg width="16" height="14" viewBox="0 0 16 14" fill="none" stroke="currentColor" stroke-width="1.6"><path d="${d}"/></svg></button>`).join('')}</div>`;
      h += `<div class="grp"><button data-act="scale" aria-pressed="${its[0].sc !== false}" title="Ligado: o texto cresce e encolhe junto com o bloco. Desligado: só a caixa muda e o texto se reorganiza.">Escalar texto</button></div>`;
      h += `<div class="grp">${[['none', 'var(--surface)', 'Sem cor'], ['amarelo', 'var(--note)', 'Amarelo'], ['azul', 'var(--accent)', 'Azul'], ['preto', 'var(--ink)', 'Preto']].map(([v, c, t]) => `<button class="sw" data-act="fill" data-v="${v}" aria-pressed="${fl === v}" title="Fundo: ${t}"><i style="background:${c}"></i></button>`).join('')}</div>`;
    }
    h += `<div class="grp"><button data-act="front" title="Trazer para frente ( ] )">Frente</button><button data-act="back" title="Enviar para trás ( [ )">Trás</button><button data-act="dup" title="Duplicar (Ctrl+D)">Duplicar</button></div><div class="grp"><button class="danger" data-act="del" title="Excluir (Delete)">Excluir</button></div>`;
  }
  if (h) ctx.innerHTML = h; ctx.classList.toggle('on', !!h);
}
ctx.addEventListener('pointerdown', e => e.stopPropagation());
ctx.addEventListener('input', e => {
  const r = e.target.closest('input[data-act="fs"]'); if (!r) return;
  const p = +r.value, f = fsOfPct(p);
  for (const id of sel) { const it = item(id); if (it && it.type === 'text') { it.fs = f; if (it.sc !== false) delete it.h; updateEl(it); } }
  r.nextElementSibling.textContent = p + '%'; r.title = Math.round(f) + 'px'; drawLinks();
});
ctx.addEventListener('change', e => { if (e.target.closest('input[data-act="fs"]')) { changed(); sync(); } });
ctx.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const a = b.dataset.act, v = b.dataset.v;
  if (a === 'del') return deleteSelection();
  if (a === 'dup') return duplicate();
  if (a === 'front') return order(true);
  if (a === 'back') return order(false);
  if (a === 'size' || a === 'fill' || a === 'align') { for (const id of sel) { const it = item(id); if (it && it.type === 'text') { it[a] = v; if (a === 'size') { it.fs = FS[v]; if (it.sc !== false) delete it.h; } } } sync(); changed(); return; }
  if (a === 'scale') { const first = item([...sel][0]), on = !(first && first.sc !== false); for (const id of sel) { const it = item(id); if (it && it.type === 'text') { it.sc = on; if (on && it.h) { updateEl(it); it.fs = fitFont(els.get(id)); } } } sync(); changed(); return; }
  const l = board.links.find(x => x.id === selLink); if (!l) return;
  if (a === 'arrow') { l.arrow = l.arrow === false; sync(); changed(); }
  if (a === 'flip') { [l.from, l.to] = [l.to, l.from]; [l.fp, l.tp] = [l.tp, l.fp]; if (l.pts) l.pts.reverse(); sync(); changed(); }
  if (a === 'sw') { l.sw = parseFloat(v); sync(); changed(); }
  if (a === 'straight') { delete l.pts; delete l.bend; sync(); changed(); }
  if (a === 'smooth') { l.smooth = !l.smooth; sync(); changed(); }
  if (a === 'label') editLabel(l.id);
});

/* ---------- Ferramentas ---------- */
function setTool(t) {
  if (t === 'image') { $('#pick-image').click(); return; }
  tool = t; document.querySelectorAll('.tool[data-tool]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tool === t));
  stage.classList.toggle('pan', t === 'hand'); stage.classList.toggle('t-text', t === 'text'); stage.classList.toggle('t-link', t === 'link');
}
document.querySelectorAll('.tool[data-tool]').forEach(b => b.addEventListener('click', () => setTool(b.dataset.tool)));
$('#btn-undo').addEventListener('click', undo); $('#btn-redo').addEventListener('click', redo);
$('#pick-image').addEventListener('change', e => { addImages(e.target.files); e.target.value = ''; });

/* ---------- Redimensionar ---------- */
/* Texto com "Escalar texto" ligado: o lado puxado acompanha o mouse, os outros ficam parados e a fonte
   se ajusta para ocupar a caixa. Desligado: só a caixa muda (a largura reorganiza o texto).
   Imagens mantêm a proporção e escalam presas ao lado ou canto oposto. */
function doResize(d, wx, wy) {
  const it = d.it, txt = it.type === 'text', el = els.get(it.id);
  if (txt && it.sc !== false) {
    it.w = Math.round(Math.max(60, d.w0 + d.sx * wx)); it.h = Math.round(Math.max(30, d.h0 + d.sy * wy));
    it.x = d.sx === -1 ? d.x0 + d.w0 - it.w : d.x0; it.y = d.sy === -1 ? d.y0 + d.h0 - it.h : d.y0;
    updateEl(it); it.fs = fitFont(el);
  } else if (!txt) {
    const rw = d.sx ? (d.w0 + d.sx * wx) / d.w0 : null, rh = d.sy ? (d.h0 + d.sy * wy) / d.h0 : null;
    let k = rw !== null && rh !== null ? (rw + rh) / 2 : (rw !== null ? rw : rh);
    k = Math.max(k, 48 / d.w0); it.w = Math.round(d.w0 * k); updateEl(it); const h = el.offsetHeight;
    it.x = Math.round(d.sx === 1 ? d.x0 : d.sx === -1 ? d.x0 + d.w0 - it.w : d.x0 + (d.w0 - it.w) / 2);
    it.y = Math.round(d.sy === 1 ? d.y0 : d.sy === -1 ? d.y0 + d.h0 - h : d.y0 + (d.h0 - h) / 2);
  } else {
    if (d.sx) it.w = Math.round(Math.max(60, d.w0 + d.sx * wx));
    if (d.sy) it.h = Math.round(Math.max(30, d.h0 + d.sy * wy));
    updateEl(it); const h = el.offsetHeight;
    it.x = d.sx === -1 ? d.x0 + d.w0 - it.w : d.x0; it.y = d.sy === -1 ? d.y0 + d.h0 - h : d.y0;
  }
  updateEl(it);
}

/* ---------- Ponteiro ---------- */
function hit(cx, cy) { const el = document.elementFromPoint(cx, cy); return el && stage.contains(el) ? el : null; }
stage.addEventListener('pointerdown', e => {
  if (e.target.closest('.zoom,.ctx,.rail,.pill,.menu')) return;
  if (e.target.closest('.lbl[contenteditable="true"]')) return;
  stopAnim();
  const itemEl = e.target.closest('.item'), id = itemEl && itemEl.dataset.id;
  if (editing && id === editing) return;
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  closeMenu();
  e.preventDefault();
  try { stage.setPointerCapture(e.pointerId); } catch {}
  const p = { x: e.clientX, y: e.clientY };
  if (e.button === 1 || e.button === 2 || spaceDown || tool === 'hand') { drag = { type: 'pan', p, vx: view.x, vy: view.y }; stage.classList.add('panning'); return; }
  const hd = e.target.closest('[data-h]');
  if (hd && selLink) {
    const l = board.links.find(x => x.id === selLink);
    if (l) { const k = hd.dataset.h, now = performance.now();
      if (k[0] === 'p') { if (lastPt && lastPt.k === k && lastPt.id === l.id && now - lastPt.t < 380) { lastPt = null; l.pts.splice(+k.slice(1), 1); if (!l.pts.length) delete l.pts; sync(); changed(); return; } lastPt = { k, id: l.id, t: now }; }
      drag = k[0] === 'p' ? { type: 'lpt', link: l, i: +k.slice(1), moved: false, p } : { type: 'lend', link: l, end: k }; return; }
  }
  if (id && !item(id)) return;
  const hr = id && e.target.closest('.h-r');
  if (hr) { const it = item(id), el = els.get(id), [sx, sy] = DIRS[hr.dataset.hd]; drag = { type: 'resize', p, it, sx, sy, x0: it.x, y0: it.y, w0: el.offsetWidth, h0: el.offsetHeight, fs0: it.type === 'text' ? fsOf(it) : 0, h: it.h }; return; }
  if (id && (e.target.closest('.h-link') || tool === 'link')) { const w = toWorld(e.clientX, e.clientY); drag = { type: 'link', from: id, to: w, s0: w }; drawLinks(); return; }
  if (id) {
    selLink = null; let wasSel = sel.has(id);
    if (e.shiftKey) { if (wasSel) sel.delete(id); else sel.add(id); } else if (!wasSel) { sel.clear(); sel.add(id); }
    drag = { type: 'move', p, id, moved: false, shift: e.shiftKey, start: [...sel].map(i => { const it = item(i); return { it, x: it.x, y: it.y }; }) };
    sync(); return;
  }
  const lb = e.target.closest('.lbl');
  if (lb) { // o rótulo é redesenhado a cada clique, então o duplo clique é detectado aqui
    const now = performance.now();
    if (lastLbl && lastLbl.id === lb.dataset.link && now - lastLbl.t < 380) { lastLbl = null; editLabel(lb.dataset.link); return; }
    lastLbl = { id: lb.dataset.link, t: now };
  }
  const lk = e.target.closest('[data-link]');
  if (lk) {
    const was = selLink === lk.dataset.link; selLink = lk.dataset.link; sel.clear();
    const l = board.links.find(x => x.id === selLink);
    if (l && e.target.closest('#links')) {
      const q = toWorld(e.clientX, e.clientY);
      if (was) { const i = insertPoint(l, q); sync(); if (i >= 0) drag = { type: 'lpt', link: l, i, moved: false, p, added: true }; return; }
      drag = { type: 'lbody', p, q, link: l, free: !l.from && !l.to, fp: l.fp && { ...l.fp }, tp: l.tp && { ...l.tp }, pts: (l.pts || []).map(o => ({ ...o })), moved: false };
    }
    sync(); return;
  }
  if (tool === 'link') { const w = toWorld(e.clientX, e.clientY); drag = { type: 'link', from: null, fp: w, to: w, s0: w }; return; }
  if (tool === 'text') { addText(toWorld(e.clientX, e.clientY), '', 'texto', true); setTool('select'); return; }
  if (!e.shiftKey) sel.clear(); selLink = null; sync();
  drag = { type: 'marquee', p, base: new Set(sel) };
});
function onMove(e) {
  if (!drag) return;
  const dx = e.clientX - drag.p?.x, dy = e.clientY - drag.p?.y;
  if (drag.type === 'pan') { view.x = drag.vx + dx; view.y = drag.vy + dy; applyView(); const t = performance.now(); (drag.hist ||= []).push({ t, x: view.x, y: view.y }); while (drag.hist.length > 1 && t - drag.hist[0].t > 120) drag.hist.shift(); }
  else if (drag.type === 'move') {
    if (!drag.moved && Math.hypot(dx, dy) < 4) return; drag.moved = true;
    for (const s of drag.start) { s.it.x = Math.round(s.x + dx / view.k); s.it.y = Math.round(s.y + dy / view.k); const el = els.get(s.it.id); el.style.left = s.it.x + 'px'; el.style.top = s.it.y + 'px'; }
    drawLinks();
  } else if (drag.type === 'resize') {
    doResize(drag, dx / view.k, dy / view.k); drawLinks();
  } else if (drag.type === 'link') {
    drag.to = lastWorld; const t = hit(e.clientX, e.clientY)?.closest('.item');
    for (const el of els.values()) el.classList.toggle('target', el === t && el.dataset.id !== drag.from);
    drawLinks();
  } else if (drag.type === 'lend') {
    const l = drag.link, t = hit(e.clientX, e.clientY)?.closest('.item'), tid = t && t.dataset.id, other = drag.end === 'a' ? l.to : l.from;
    const ok = !!(tid && item(tid) && tid !== other);
    for (const el of els.values()) el.classList.toggle('target', ok && el.dataset.id === tid);
    const k1 = drag.end === 'a' ? 'from' : 'to', k2 = drag.end === 'a' ? 'fp' : 'tp';
    if (ok) { l[k1] = tid; delete l[k2]; } else { l[k1] = null; l[k2] = lastWorld; }
    drawLinks();
  } else if (drag.type === 'lpt') {
    if (!drag.moved && Math.hypot(dx, dy) < 2) return; drag.moved = true;
    const l = drag.link; if (l.pts && l.pts[drag.i]) { l.pts[drag.i] = { x: lastWorld.x, y: lastWorld.y }; drawLinks(); }
  } else if (drag.type === 'lbody') {
    if (!drag.moved && Math.hypot(dx, dy) < 4) return; drag.moved = true;
    const l = drag.link, wx = dx / view.k, wy = dy / view.k;
    if (drag.free) { l.fp = { x: drag.fp.x + wx, y: drag.fp.y + wy }; l.tp = { x: drag.tp.x + wx, y: drag.tp.y + wy }; l.pts = drag.pts.map(o => ({ x: o.x + wx, y: o.y + wy })); drawLinks(); }
    else { const i = insertPoint(l, drag.q); if (i >= 0) { drag = { type: 'lpt', link: l, i, moved: true, p: drag.p, added: true }; l.pts[i] = { x: lastWorld.x, y: lastWorld.y }; } drawLinks(); }
  } else if (drag.type === 'marquee') {
    const r = stage.getBoundingClientRect(); const x = Math.min(e.clientX, drag.p.x), y = Math.min(e.clientY, drag.p.y), w = Math.abs(dx), h = Math.abs(dy);
    Object.assign(marquee.style, { display: 'block', left: x - r.left + 'px', top: y - r.top + 'px', width: w + 'px', height: h + 'px' });
    const a = toWorld(x, y), b = toWorld(x + w, y + h); sel.clear(); for (const i of drag.base) sel.add(i);
    for (const it of board.items) { const q = rectOf(it); if (q.x < b.x && q.x + q.w > a.x && q.y < b.y && q.y + q.h > a.y) sel.add(it.id); }
    for (const it of board.items) updateEl(it);
  }
}
let mvEv = null, mvRaf = 0;
function flushMove() { if (mvRaf) { cancelAnimationFrame(mvRaf); mvRaf = 0; } const ev = mvEv; mvEv = null; if (ev && drag) onMove(ev); }
stage.addEventListener('pointermove', e => {
  lastWorld = toWorld(e.clientX, e.clientY);
  if (!drag) return;
  mvEv = { clientX: e.clientX, clientY: e.clientY };
  if (!mvRaf) mvRaf = requestAnimationFrame(() => { mvRaf = 0; flushMove(); });
});
function endDrag(e) {
  flushMove();
  if (!drag) return; const d = drag; drag = null; stage.classList.remove('panning');
  if (d.type === 'pan') {
    const h = d.hist || [], last = h[h.length - 1], first = h[0], now = performance.now();
    if (!reduceMotion.matches && e.type === 'pointerup' && last && first && last !== first && now - last.t < 60 && last.t - first.t > 20) {
      const vx = (last.x - first.x) / (last.t - first.t), vy = (last.y - first.y) / (last.t - first.t);
      if (Math.hypot(vx, vy) > 0.25) { anim = { kind: 'inertia', vx: Math.max(-4, Math.min(4, vx)), vy: Math.max(-4, Math.min(4, vy)) }; runAnim(); return; }
    }
    scheduleSave();
  }
  else if (d.type === 'move') { if (d.moved) changed(); else if (!d.shift && sel.size > 1) { sel.clear(); sel.add(d.id); } sync(); }
  else if (d.type === 'resize') { changed(); sync(); }
  else if (d.type === 'lend') { for (const el of els.values()) el.classList.remove('target'); changed(); sync(); }
  else if (d.type === 'lpt') { if (d.moved || d.added) changed(); sync(); }
  else if (d.type === 'lbody') { if (d.moved) changed(); sync(); }
  else if (d.type === 'link') {
    for (const el of els.values()) el.classList.remove('target');
    const up = e.type === 'pointerup', t = up ? hit(e.clientX, e.clientY)?.closest('.item') : null, to = t && t.dataset.id;
    if (to && to !== d.from && item(to)) {
      const dup = d.from && board.links.find(l => (l.from === d.from && l.to === to) || (l.from === to && l.to === d.from));
      if (dup) { selLink = dup.id; sel.clear(); toast('Esses dois itens já estão ligados.'); }
      else { const l = { id: uid(), from: d.from, to, arrow: true, label: '', sw: 1.6 }; if (!d.from) l.fp = d.fp; board.links.push(l); selLink = l.id; sel.clear(); }
    } else if (up && Math.hypot(d.to.x - d.s0.x, d.to.y - d.s0.y) * view.k > 24) {
      const l = { id: uid(), from: d.from, to: null, tp: d.to, arrow: true, label: '', sw: 1.6 }; if (!d.from) l.fp = d.fp; board.links.push(l); selLink = l.id; sel.clear();
    }
    sync(); changed();
  } else if (d.type === 'marquee') { marquee.style.display = 'none'; sync(); }
}
stage.addEventListener('pointerup', endDrag); stage.addEventListener('pointercancel', endDrag);
stage.addEventListener('dblclick', e => {
  const el = hit(e.clientX, e.clientY); if (!el || el.closest('.zoom,.ctx,.rail,.pill,.menu') || editing || editingLabel) return;
  const it = el.closest('.item'); if (it) { const o = item(it.dataset.id); if (o && o.type === 'text') startEdit(o.id); return; }
  const hp = el.closest('[data-h]');
  if (hp && hp.dataset.h[0] === 'p' && selLink) { const l = board.links.find(x => x.id === selLink); if (l && l.pts) { l.pts.splice(+hp.dataset.h.slice(1), 1); if (!l.pts.length) delete l.pts; sync(); changed(); } return; }
  const lb = el.closest('.lbl'); if (lb) return editLabel(lb.dataset.link);
  if (el.closest('[data-link]')) return;
  if (tool === 'select') addText(toWorld(e.clientX, e.clientY), '', 'texto', true);
});
stage.addEventListener('wheel', e => {
  e.preventDefault(); const r = stage.getBoundingClientRect(), dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
  if (anim && anim.kind === 'inertia') stopAnim();
  const base = anim && anim.kind === 'ease' && anim.anchor ? anim.goal.k : view.k;
  zoomTo(base * Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0016)), e.clientX - r.left, e.clientY - r.top, 75);
}, { passive: false });
stage.addEventListener('contextmenu', e => e.preventDefault());
$('#z-in').addEventListener('click', () => zoomBy(1.25)); $('#z-out').addEventListener('click', () => zoomBy(0.8));
$('#z-pct').addEventListener('click', () => zoomBy(1 / view.k)); $('#z-fit').addEventListener('click', () => fitView(true));

/* ---------- Soltar e colar ---------- */
// Fora do quadro, soltar um arquivo faria o navegador abrir o arquivo no lugar do app.
for (const type of ['dragover', 'drop']) document.addEventListener(type, e => e.preventDefault());
const dropEl = $('#drop'); let dragDepth = 0;
stage.addEventListener('dragenter', e => { e.preventDefault(); dragDepth++; dropEl.classList.add('on'); });
stage.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; dropEl.classList.remove('on'); } });
stage.addEventListener('dragover', e => e.preventDefault());
stage.addEventListener('drop', e => {
  e.preventDefault(); dragDepth = 0; dropEl.classList.remove('on'); const pos = toWorld(e.clientX, e.clientY);
  if (e.dataTransfer.files && e.dataTransfer.files.length) return addImages(e.dataTransfer.files, pos);
  const t = e.dataTransfer.getData('text/plain'); if (t && t.trim()) addText(pos, t.trim(), 'trecho');
});
document.addEventListener('paste', e => {
  const a = document.activeElement, cd = e.clipboardData; if (!cd) return;
  if (a && a.isContentEditable) { e.preventDefault(); const t = cd.getData('text/plain'); if (t) document.execCommand('insertText', false, a.classList.contains('lbl') ? t.replace(/\s+/g, ' ') : t); return; }
  if (a && a.tagName === 'INPUT') return;
  e.preventDefault(); const pos = lastWorld || centerWorld();
  const files = [...(cd.files || [])].filter(isAcceptedImageFile);
  if (files.length) return addImages(files, pos);
  const t = cd.getData('text/plain'); if (t && t.trim()) addText({ x: pos.x - 150, y: pos.y - 30 }, t.trim(), 'trecho');
});

/* ---------- Teclado ---------- */
document.addEventListener('keydown', e => {
  const a = document.activeElement; if (a && (a.isContentEditable || a.tagName === 'INPUT')) return;
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (e.code === 'Space') { if (!spaceDown) { spaceDown = true; stage.classList.add('pan'); } e.preventDefault(); return; }
  if (mod && k === 'z') { e.preventDefault(); return e.shiftKey ? redo() : undo(); }
  if (mod && k === 'y') { e.preventDefault(); return redo(); }
  if (mod && k === 'd') { e.preventDefault(); return duplicate(); }
  if (mod && k === 'a') { e.preventDefault(); sel.clear(); selLink = null; for (const it of board.items) sel.add(it.id); return sync(); }
  if (mod) return;
  if (k === 'delete' || k === 'backspace') { e.preventDefault(); return deleteSelection(); }
  if (k === 'escape') { if (xmenu.classList.contains('open')) return closeXMenu(); sel.clear(); selLink = null; setTool('select'); closeMenu(); return sync(); }
  if (k === 'enter' && sel.size === 1) { const it = item([...sel][0]); if (it && it.type === 'text') { e.preventDefault(); startEdit(it.id); } return; }
  if (k.startsWith('arrow') && sel.size) { e.preventDefault(); const s = e.shiftKey ? 10 : 1, dx = k === 'arrowleft' ? -s : k === 'arrowright' ? s : 0, dy = k === 'arrowup' ? -s : k === 'arrowdown' ? s : 0; for (const id of sel) { const it = item(id); it.x += dx; it.y += dy; } sync(); return changed(); }
  if (k === ']') return order(true); if (k === '[') return order(false);
  if (k === 'f') return fitView(true);
  const t = { v: 'select', h: 'hand', t: 'text', i: 'image', l: 'link' }[k]; if (t) setTool(t);
});
document.addEventListener('keyup', e => { if (e.code === 'Space') { spaceDown = false; stage.classList.toggle('pan', tool === 'hand'); } });

/* ---------- Pranchas ---------- */
const menu = $('#menu');
function closeMenu() { menu.classList.remove('open'); $('#btn-boards').setAttribute('aria-expanded', 'false'); }
function renderMenu() {
  const list = $('#menu-list'); list.textContent = '';
  for (const b of [...boards].sort((x, y) => (y.updated || 0) - (x.updated || 0))) {
    const btn = document.createElement('button'); if (b.id === board.id) btn.className = 'cur';
    btn.append(b.name || 'Sem nome'); const s = document.createElement('span'); s.textContent = b.items.length + (b.items.length === 1 ? ' item' : ' itens'); btn.appendChild(s);
    btn.addEventListener('click', () => { closeMenu(); if (b.id !== board.id) openBoard(b); }); list.appendChild(btn);
  }
}
$('#btn-boards').addEventListener('click', () => { const o = !menu.classList.contains('open'); if (o) { renderMenu(); const r = $('#btn-boards').getBoundingClientRect(), sr = stage.getBoundingClientRect(); menu.style.top = 'auto'; menu.style.bottom = (sr.bottom - r.bottom) + 'px'; } menu.classList.toggle('open', o); $('#btn-boards').setAttribute('aria-expanded', o); });
$('#menu-new').addEventListener('click', async () => { closeMenu(); const b = { id: uid(), name: 'Prancha ' + (boards.length + 1), items: [], links: [], view: { x: 0, y: 0, k: 1 }, updated: Date.now() }; boards.push(b); await openBoard(b); nameInput.focus(); nameInput.select(); });
$('#menu-del').addEventListener('click', async () => {
  closeMenu(); if (!(await ask(`Excluir a prancha "${board.name}" com seus ${board.items.length} itens? Isso não pode ser desfeito.`))) return;
  const gone = board; boards = boards.filter(b => b.id !== gone.id); clearTimeout(saveTimer); if (storeOk) await store.del('boards', gone.id);
  if (!boards.length) boards.push({ id: uid(), name: 'Prancha 1', items: [], links: [], view: { x: 0, y: 0, k: 1 }, updated: Date.now() });
  board = null; await openBoard(boards[0]);
});
nameInput.addEventListener('input', () => { board.name = nameInput.value; scheduleSave(); });
nameInput.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === 'Escape') nameInput.blur(); });
async function openBoard(b, fit) {
  if (board && board !== b) await save();
  board = b; b.items = b.items || []; b.links = b.links || []; animateIn = false; stopAnim();
  for (const el of els.values()) el.remove(); els.clear(); sel.clear(); selLink = null; editing = null; editingLabel = null;
  for (const it of b.items) if (it.type === 'image' && !urls.has(it.blob)) { let bl = blobs.get(it.blob); if (!bl && storeOk) bl = await store.get('blobs', it.blob); if (bl) { blobs.set(it.blob, bl); urls.set(it.blob, URL.createObjectURL(bl)); } }
  view = b.view ? { ...b.view } : { x: 0, y: 0, k: 1 }; nameInput.value = b.name || '';
  undoStack = []; redoStack = []; lastSnap = snap(); histUI(); applyView(); sync();
  if (fit || !b.view) fitView(); animateIn = true; save();
}

/* ---------- Arquivo ---------- */
const toDataURL = bl => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(bl); });
function fileBase() { return ((board.name || 'prancha').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'prancha'); }
async function deliver(data, filename) {
  let dl = null; try { dl = window.claude && window.claude.use ? await window.claude.use('downloads') : null; } catch {}
  if (dl) { try { await dl.save({ filename, data }); toast('Arquivo baixado: ' + filename); } catch (err) { if (!err || err.code !== 'declined') toast('Não foi possível baixar o arquivo nesta janela.'); } return; }
  try { const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
  catch { toast('Não foi possível baixar o arquivo nesta janela.'); }
}
async function saveJSON() {
  const out = { app: 'pranch', version: 1, board: { name: board.name, items: board.items, links: board.links, view: { ...view } }, blobs: {} };
  try { for (const it of board.items) if (it.type === 'image' && blobs.has(it.blob) && !out.blobs[it.blob]) out.blobs[it.blob] = await toDataURL(blobs.get(it.blob)); }
  catch { return toast('Não consegui ler uma das imagens para salvar.'); }
  await deliver(new Blob([JSON.stringify(out)], { type: 'application/json' }), fileBase() + '.json');
}

/* ---------- Exportar como imagem ou PDF ----------
   O quadro é redesenhado num canvas a partir dos dados (não é uma captura de tela),
   com as cores do tema atual e sem seleção, alças ou grade. */
function wrapLines(g, text, maxW) {
  const out = [];
  for (const para of text.split('\n')) {
    if (!para) { out.push({ t: '', end: true }); continue; }
    const words = para.split(/(\s+)/); let line = '';
    const push = (t, end) => out.push({ t, end });
    for (const w of words) {
      const test = line + w;
      if (g.measureText(test.trimEnd()).width <= maxW || !line.trim()) {
        if (g.measureText(test.trimEnd()).width > maxW && !/^\s+$/.test(w)) { // palavra maior que a linha: quebra por letra
          let chunk = line;
          for (const ch of w) { if (g.measureText(chunk + ch).width > maxW && chunk) { push(chunk, false); chunk = ''; } chunk += ch; }
          line = chunk;
        } else line = test;
      } else { push(line.trimEnd(), false); line = /^\s+$/.test(w) ? '' : w; }
    }
    push(line.trimEnd(), true);
  }
  return out;
}
function drawText(g, it, el, ox, oy) {
  const cs = getComputedStyle(el), t = el.firstChild, ts = getComputedStyle(t);
  const x = it.x - ox, y = it.y - oy, w = el.offsetWidth, h = el.offsetHeight;
  const bg = cs.backgroundColor; if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') { g.fillStyle = bg; g.fillRect(x, y, w, h); }
  const bt = parseFloat(cs.borderTopWidth), bl = parseFloat(cs.borderLeftWidth);
  if (bt > 0) { g.strokeStyle = cs.borderTopColor; g.lineWidth = bt; g.strokeRect(x + bt / 2, y + bt / 2, w - bt, h - bt); }
  else if (bl > 0) { g.fillStyle = cs.borderLeftColor; g.fillRect(x, y, bl, h); }
  const pl = parseFloat(cs.paddingLeft) + bl, pr = parseFloat(cs.paddingRight) + parseFloat(cs.borderRightWidth), pt = parseFloat(cs.paddingTop) + bt;
  const fs = parseFloat(ts.fontSize), lh = ts.lineHeight === 'normal' ? fs * 1.2 : parseFloat(ts.lineHeight), maxW = w - pl - pr;
  g.font = `${ts.fontWeight} ${fs}px ${ts.fontFamily}`; try { g.letterSpacing = ts.letterSpacing === 'normal' ? '0px' : ts.letterSpacing; } catch {}
  g.fillStyle = ts.color; g.textBaseline = 'alphabetic';
  const m = g.measureText('Hg'), asc = m.fontBoundingBoxAscent || fs * .8, dsc = m.fontBoundingBoxDescent || fs * .2;
  const align = ts.textAlign, lines = wrapLines(g, it.text || '', maxW);
  lines.forEach((ln, i) => {
    const by = y + pt + i * lh + (lh - (asc + dsc)) / 2 + asc, tw = g.measureText(ln.t).width;
    if (align === 'justify' && !ln.end && ln.t.includes(' ')) {
      const ws = ln.t.split(' '), gap = (maxW - ws.reduce((s, q) => s + g.measureText(q).width, 0)) / (ws.length - 1); let cx = x + pl;
      for (const q of ws) { g.fillText(q, cx, by); cx += g.measureText(q).width + gap; }
    } else g.fillText(ln.t, x + pl + (align === 'center' ? (maxW - tw) / 2 : align === 'right' || align === 'end' ? maxW - tw : 0), by);
  });
}
async function renderBoard(onlySel) {
  await document.fonts.ready;
  const items = board.items.filter(i => !onlySel || sel.has(i.id)).sort((a, b) => (a.z || 1) - (b.z || 1));
  const ids = new Set(items.map(i => i.id));
  const links = board.links.filter(l => onlySel ? (!l.from || ids.has(l.from)) && (!l.to || ids.has(l.to)) && (ids.has(l.from) || ids.has(l.to)) : true);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const it of items) { const r = rectOf(it); grow(r.x, r.y); grow(r.x + r.w, r.y + r.h); }
  const geos = links.map(l => [l, geom(l)]).filter(([, gm]) => gm);
  for (const [, gm] of geos) for (const p of gm.P) grow(p.x, p.y);
  if (!isFinite(x0)) return null;
  const pad = 48; x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
  const W = x1 - x0, H = y1 - y0, sc = Math.max(0.1, Math.min(2, 8000 / Math.max(W, H), Math.sqrt(30e6 / (W * H))));
  const c = document.createElement('canvas'); c.width = Math.round(W * sc); c.height = Math.round(H * sc);
  const g = c.getContext('2d'), root = getComputedStyle(document.documentElement);
  g.scale(sc, sc); g.fillStyle = root.getPropertyValue('--paper').trim() || '#E7E6E0'; g.fillRect(0, 0, W, H);
  for (const it of items) {
    const el = els.get(it.id); if (!el) continue;
    if (it.type === 'image') { const img = el.querySelector('img'); if (img && img.complete && img.naturalWidth) g.drawImage(img, it.x - x0, it.y - y0, el.offsetWidth, el.offsetHeight); }
    else drawText(g, it, el, x0, y0);
  }
  const ink = root.getPropertyValue('--ink').trim() || '#121211';
  g.save(); g.translate(-x0, -y0); g.lineCap = 'round'; g.lineJoin = 'round';
  for (const [l, gm] of geos) {
    const S = segs(gm.P, gm.smooth), last = S[S.length - 1], b = gm.b, sw = l.sw || 1.6, hs = 9 + sw * 1.5, arrow = l.arrow !== false;
    const from = last[2] !== last[3] && Math.hypot(b.x - last[2].x, b.y - last[2].y) > 1 ? last[2] : last[0];
    const dl = Math.hypot(b.x - from.x, b.y - from.y) || 1, ux = (b.x - from.x) / dl, uy = (b.y - from.y) / dl;
    let V = S; if (arrow) { const e = { x: b.x - ux * hs * .75, y: b.y - uy * hs * .75 }; V = S.slice(0, -1).concat([[last[0], last[1], last[2] === last[3] ? e : last[2], e]]); }
    g.strokeStyle = ink; g.lineWidth = sw; g.stroke(new Path2D(pathD(V)));
    if (arrow) { const hw = hs * .45; g.fillStyle = ink; g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(b.x - ux * hs - uy * hw, b.y - uy * hs + ux * hw); g.lineTo(b.x - ux * hs + uy * hw, b.y - uy * hs - ux * hw); g.closePath(); g.fill(); }
    if (l.label) {
      const m = midOf(S); g.font = `400 11px ${root.getPropertyValue('--mono')}`; try { g.letterSpacing = '0px'; } catch {}
      const tw = g.measureText(l.label).width, bw = Math.max(24, tw + 14), bh = 20;
      g.fillStyle = root.getPropertyValue('--paper').trim(); g.fillRect(m.x - bw / 2, m.y - bh / 2, bw, bh);
      g.strokeStyle = ink; g.lineWidth = 1; g.strokeRect(m.x - bw / 2 + .5, m.y - bh / 2 + .5, bw - 1, bh - 1);
      g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(l.label, m.x, m.y + .5); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    }
  }
  g.restore();
  return { canvas: c, W, H };
}
const toBlobP = (c, type, q) => new Promise(r => c.toBlob(r, type, q));
async function exportAs(fmt, onlySel) {
  if (fmt === 'json') return saveJSON();
  if (!board.items.length) return toast('A prancha está vazia. Adicione algo antes de baixar.');
  const r = await renderBoard(onlySel); if (!r) return toast('Nada para baixar na seleção.');
  const base = fileBase() + (onlySel ? '-selecao' : '');
  let data;
  if (fmt === 'png') data = await toBlobP(r.canvas, 'image/png');
  else if (fmt === 'jpg') data = await toBlobP(r.canvas, 'image/jpeg', 0.92);
  else {
    const jb = await toBlobP(r.canvas, 'image/jpeg', 0.92);
    data = jb && makePDF(new Uint8Array(await jb.arrayBuffer()), r.canvas.width, r.canvas.height, r.W, r.H);
  }
  if (!data) return toast('A prancha ficou grande demais para gerar a imagem. Tente baixar só a seleção.');
  await deliver(data, `${base}.${fmt}`);
}
const xmenu = $('#xmenu'); let xOnlySel = false;
function closeXMenu() { xmenu.classList.remove('open'); $('#btn-save').setAttribute('aria-expanded', 'false'); }
function setXScope(only) { xOnlySel = only; $('#x-all').setAttribute('aria-pressed', !only); $('#x-sel').setAttribute('aria-pressed', only); }
$('#btn-save').addEventListener('click', () => {
  const o = !xmenu.classList.contains('open'); closeMenu();
  if (o) { const has = sel.size > 0; $('#x-sel').disabled = !has; setXScope(has); const r = $('#btn-save').getBoundingClientRect(), sr = stage.getBoundingClientRect(); xmenu.style.top = 'auto'; xmenu.style.bottom = (sr.bottom - r.bottom) + 'px'; }
  xmenu.classList.toggle('open', o); $('#btn-save').setAttribute('aria-expanded', o);
});
$('#x-all').addEventListener('click', () => setXScope(false));
$('#x-sel').addEventListener('click', () => { if (sel.size) setXScope(true); });
xmenu.addEventListener('click', async e => {
  const b = e.target.closest('[data-fmt]'); if (!b || b.disabled) return;
  const btns = xmenu.querySelectorAll('[data-fmt]'); btns.forEach(x => x.disabled = true); const old = b.innerHTML; b.firstChild.textContent = 'Gerando…';
  try { await exportAs(b.dataset.fmt, xOnlySel); } catch { toast('Não foi possível gerar o arquivo.'); }
  b.innerHTML = old; btns.forEach(x => x.disabled = false); closeXMenu();
});
$('#btn-open').addEventListener('click', () => $('#pick-file').click());
$('#pick-file').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  if (f.size > LIMITS.fileBytes) return toast('Arquivo grande demais para abrir (limite de 512 MB).');
  let o;
  try { o = JSON.parse(await f.text()); } catch { return toast('Este arquivo não é uma prancha. Escolha um .json salvo pela Pranch.'); }
  if (!o || (o.app !== 'pranch' && o.app !== 'prancha') || !o.board || !Array.isArray(o.board.items)) return toast('Este arquivo não é uma prancha. Escolha um .json salvo pela Pranch.');
  const clean = cleanBoard(o.board);
  if (!clean) return toast('Este arquivo não é uma prancha. Escolha um .json salvo pela Pranch.');
  // Imagens: só data URLs de imagem válidos; cada uma ganha um id novo.
  const bmap = new Map(), imap = new Map(), src = o.blobs && typeof o.blobs === 'object' ? o.blobs : {};
  let skipped = 0;
  for (const k of Object.keys(src).slice(0, LIMITS.items)) {
    const bl = imageFromDataURL(src[k]); if (!bl) { skipped++; continue; }
    const nid = uid(); bmap.set(k, nid); blobs.set(nid, bl); if (storeOk) store.put('blobs', bl, nid);
  }
  const items = clean.items.filter(i => i.type === 'text' || bmap.has(i.blob)).map(i => { const nid = uid(); imap.set(i.id, nid); return { ...i, id: nid, ...(i.type === 'image' ? { blob: bmap.get(i.blob) } : {}) }; });
  const okEnd = (lid, p) => (lid ? imap.has(lid) : !!p);
  const links = clean.links.filter(l => okEnd(l.from, l.fp) && okEnd(l.to, l.tp)).map(l => ({ ...l, id: uid(), from: l.from ? imap.get(l.from) : null, to: l.to ? imap.get(l.to) : null }));
  const b = { id: uid(), name: clean.name || f.name.replace(/\.json$/i, ''), items, links, view: clean.view, updated: Date.now() };
  boards.push(b); await openBoard(b);
  toast(skipped ? `Prancha "${b.name}" aberta. ${skipped} imagem(ns) inválida(s) foram ignoradas.` : `Prancha "${b.name}" aberta.`);
});

/* ---------- Avisos ---------- */
let toastTimer = 0;
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('on'), 3600); }
function ask(msg) {
  return new Promise(res => {
    const m = $('#modal'); $('#modal-msg').textContent = msg; m.classList.add('on'); $('#modal-no').focus();
    const done = v => { m.classList.remove('on'); $('#modal-yes').onclick = $('#modal-no').onclick = null; res(v); };
    $('#modal-yes').onclick = () => done(true); $('#modal-no').onclick = () => done(false);
  });
}
document.addEventListener('pointerdown', e => { if (!e.target.closest('#menu,#btn-boards')) closeMenu(); if (!e.target.closest('#xmenu,#btn-save')) closeXMenu(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && board) save(); });
window.addEventListener('pagehide', () => { if (board) save(); });

/* ---------- Prancha de exemplo ---------- */
function canvasBlob(w, h, paint) { return new Promise(res => { const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h); c.toBlob(b => res(b), 'image/png'); }); }
async function seed() {
  const tile = await canvasBlob(480, 480, (g, w) => {
    g.fillStyle = '#F3F1EA'; g.fillRect(0, 0, w, w); const n = 4, s = w / n, rot = [0, 1, 3, 2, 2, 0, 1, 3, 1, 3, 0, 2, 3, 2, 2, 0];
    for (let i = 0; i < n * n; i++) { const x = (i % n) * s, y = Math.floor(i / n) * s, r = rot[i]; const cx = x + (r === 1 || r === 2 ? s : 0), cy = y + (r >= 2 ? s : 0); g.fillStyle = i % 5 === 3 ? '#F2C230' : '#1B3FD0'; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, s, r * Math.PI / 2, (r + 1) * Math.PI / 2); g.closePath(); g.fill(); }
    g.strokeStyle = '#F3F1EA'; g.lineWidth = 4; for (let i = 1; i < n; i++) { g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s, w); g.moveTo(0, i * s); g.lineTo(w, i * s); g.stroke(); }
  });
  const ribs = await canvasBlob(440, 560, (g, w, h) => {
    g.fillStyle = '#BDBBB3'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 22) { const gr = g.createLinearGradient(x, 0, x + 22, 0); gr.addColorStop(0, '#D2D0C8'); gr.addColorStop(.55, '#A9A79F'); gr.addColorStop(1, '#84827B'); g.fillStyle = gr; g.fillRect(x, 0, 22, h); }
    g.fillStyle = '#121211'; g.fillRect(0, 300, w, 120); g.fillStyle = '#BDBBB3'; for (let x = 44; x < w; x += 88) g.fillRect(x, 300, 10, 120);
    g.fillStyle = 'rgba(18,18,17,.28)'; g.beginPath(); g.moveTo(0, 0); g.lineTo(w, 0); g.lineTo(w, 110); g.lineTo(0, 210); g.closePath(); g.fill();
  });
  const b1 = uid(), b2 = uid(); blobs.set(b1, tile); blobs.set(b2, ribs); if (storeOk) { store.put('blobs', tile, b1); store.put('blobs', ribs, b2); }
  const T = uid(), I1 = uid(), I2 = uid(), N1 = uid(), N2 = uid(), N3 = uid();
  return {
    id: uid(), name: 'Prancha de exemplo', updated: Date.now(),
    items: [
      { id: T, type: 'text', kind: 'texto', size: 'g', fill: 'none', text: 'Exemplo.\nApague tudo quando quiser.', x: 0, y: 0, w: 430, z: 1 },
      { id: I1, type: 'image', blob: b1, x: 0, y: 200, w: 300, ratio: 1, z: 2 },
      { id: I2, type: 'image', blob: b2, x: 520, y: 40, w: 270, ratio: 440 / 560, z: 3 },
      { id: N1, type: 'text', kind: 'texto', size: 'p', fill: 'amarelo', text: 'Arraste o ponto azul de um item até outro para ligar, ou até o vazio para soltar a ponta. Clique na seta para selecionar; clique de novo nela para criar um ponto e arrastar.', x: 360, y: 430, w: 250, z: 4 },
      { id: N2, type: 'text', kind: 'trecho', size: 'p', fill: 'none', text: 'Trecho colado: copie qualquer texto, clique no quadro e use Ctrl+V. Ele entra assim, com a barra azul.', x: 850, y: 120, w: 290, z: 5 },
      { id: N3, type: 'text', kind: 'texto', size: 'm', fill: 'preto', text: 'Duplo clique no vazio para escrever. Solte imagens em qualquer lugar.', x: 850, y: 330, w: 290, z: 6 },
    ],
    links: [
      { id: uid(), from: I1, to: I2, arrow: true, label: 'mesma modulação' },
      { id: uid(), from: N1, to: I1, arrow: true, label: '' },
      { id: uid(), from: N2, to: I2, arrow: false, label: '' },
    ],
  };
}

/* ---------- Início ---------- */
(async function init() {
  storeOk = await store.open();
  boards = ((storeOk && await store.all('boards')) || []).map(b => { const c = cleanBoard(b); return c && b.id ? { ...c, id: b.id } : null; }).filter(Boolean);
  let first = false;
  if (!boards.length) { boards = [await seed()]; first = true; }
  const cur = storeOk ? await store.get('meta', 'current') : null;
  await openBoard(boards.find(b => b.id === cur) || boards[0], first);
  if (storeOk) { // limpa imagens que nenhuma prancha usa mais
    const used = new Set(); for (const b of boards) for (const it of b.items) if (it.blob) used.add(it.blob);
    for (const k of (await store.keys('blobs')) || []) if (!used.has(k)) store.del('blobs', k);
  }
})();

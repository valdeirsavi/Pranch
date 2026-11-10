/**
 * Validação de dados vindos de fora do app (arquivos .json abertos pelo usuário)
 * e, por precaução, do próprio armazenamento local.
 *
 * Regra: nada é copiado "como veio". Cada campo é reconstruído a partir de uma
 * lista fechada de tipos, valores e limites. Campos desconhecidos são descartados.
 * Isso impede que um arquivo malicioso injete HTML/CSS (via valores usados em
 * classes ou atributos), estoure memória com números ou listas absurdas, ou
 * carregue arquivos que não sejam imagens.
 */

export const LIMITS = {
  fileBytes: 512 * 1024 * 1024,   // tamanho máximo de um .json aberto
  imageBytes: 64 * 1024 * 1024,   // tamanho máximo de cada imagem
  imageSide: 30000,               // lado máximo em pixels
  imagePixels: 100e6,             // área máxima (evita imagens-bomba que estouram a memória)
  items: 5000,
  links: 10000,
  pointsPerLink: 200,
  textChars: 100000,
  nameChars: 80,
  labelChars: 80,
  idChars: 64,
  coord: 1e7,
};

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif', 'image/bmp', 'image/svg+xml'];

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const num = (v, d, min = -LIMITS.coord, max = LIMITS.coord) => {
  const n = typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
};
const oneOf = (v, list, d) => (list.includes(v) ? v : d);
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const RESERVED = new Set(['__proto__', 'constructor', 'prototype']);
const id = v => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v) && !RESERVED.has(v) ? v : null);
const point = p => (isObj(p) && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: num(p.x, 0), y: num(p.y, 0) } : null);

export function cleanItem(i) {
  if (!isObj(i) || !id(i.id)) return null;
  const base = { id: i.id, x: num(i.x, 0), y: num(i.y, 0), w: num(i.w, 240, 8, 1e5), z: Math.round(num(i.z, 1, -1e6, 1e6)) };
  if (i.type === 'image') {
    const blob = id(i.blob); if (!blob) return null;
    return { ...base, type: 'image', blob, ratio: num(i.ratio, 1, 0.01, 100) };
  }
  if (i.type === 'text') {
    const t = {
      ...base, type: 'text',
      text: str(i.text, LIMITS.textChars),
      kind: oneOf(i.kind, ['texto', 'trecho'], 'texto'),
      size: oneOf(i.size, ['p', 'm', 'g'], 'p'),
      fill: oneOf(i.fill, ['none', 'amarelo', 'azul', 'preto'], 'none'),
      align: oneOf(i.align, ['left', 'center', 'right', 'justify'], 'left'),
    };
    if (i.fs !== undefined) t.fs = num(i.fs, 14, 4, 1000);
    if (i.h !== undefined && i.h !== null) t.h = num(i.h, 60, 10, 1e5);
    if (i.sc === false) t.sc = false;
    return t;
  }
  return null;
}

export function cleanLink(l) {
  if (!isObj(l) || !id(l.id)) return null;
  const out = {
    id: l.id,
    from: id(l.from), to: id(l.to),
    arrow: l.arrow !== false,
    label: str(l.label, LIMITS.labelChars),
    sw: num(l.sw, 1.6, 0.5, 20),
  };
  if (!out.from) { const p = point(l.fp); if (!p) return null; out.fp = p; }
  if (!out.to) { const p = point(l.tp); if (!p) return null; out.tp = p; }
  if (Array.isArray(l.pts)) { const pts = l.pts.slice(0, LIMITS.pointsPerLink).map(point).filter(Boolean); if (pts.length) out.pts = pts; }
  if (l.smooth === true) out.smooth = true;
  if (isObj(l.bend) && Number.isFinite(l.bend.x) && Number.isFinite(l.bend.y)) out.bend = { x: num(l.bend.x, 0), y: num(l.bend.y, 0) };
  return out;
}

export function cleanView(v) {
  return isObj(v) ? { x: num(v.x, 0), y: num(v.y, 0), k: num(v.k, 1, 0.08, 4) } : null;
}

/** Valida uma prancha inteira. Ligações que apontam para itens inexistentes são removidas. */
export function cleanBoard(b) {
  if (!isObj(b)) return null;
  const items = (Array.isArray(b.items) ? b.items : []).slice(0, LIMITS.items).map(cleanItem).filter(Boolean);
  const ids = new Set(items.map(i => i.id));
  const links = (Array.isArray(b.links) ? b.links : []).slice(0, LIMITS.links).map(cleanLink)
    .filter(l => l && (!l.from || ids.has(l.from)) && (!l.to || ids.has(l.to)));
  return {
    id: id(b.id) || undefined,
    name: str(b.name, LIMITS.nameChars).trim() || 'Prancha',
    items, links,
    view: cleanView(b.view),
    updated: num(b.updated, Date.now(), 0, 1e15),
  };
}

/**
 * Converte um data URL de imagem em Blob, aceitando apenas tipos de imagem
 * conhecidos e codificação base64, dentro do limite de tamanho.
 */
export function imageFromDataURL(u) {
  if (typeof u !== 'string') return null;
  const m = /^data:([a-z0-9.+/-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(u);
  if (!m) return null;
  const type = m[1].toLowerCase();
  if (!IMAGE_TYPES.includes(type)) return null;
  const b64 = m[2].replace(/\s+/g, '');
  if (b64.length * 0.75 > LIMITS.imageBytes) return null;
  let bin;
  try { bin = atob(b64); } catch { return null; }
  const a = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return new Blob([a], { type });
}

export function isAcceptedImageFile(f) {
  return !!f && IMAGE_TYPES.includes(f.type) && f.size <= LIMITS.imageBytes;
}

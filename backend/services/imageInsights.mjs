// Görsel içgörü: dosya adına bakmadan görüntünün kendisinden özellik çıkarır.
// Uygulama Electron içinde çalışırken nativeImage (JPEG/PNG/WebP) kullanılır; düz Node'da PNG için yerleşik çözücü devreye girer.
// Anlamsal içerik (bu bir otobüs mü, hangi şehir) buradan bilinmez; bunun için görsel model gerekir. Burada teknik ve kompozisyon özellikleri çıkar.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';

let nativeImage = null;
try { nativeImage = createRequire(import.meta.url)('electron')?.nativeImage || null; } catch { nativeImage = null; }

// ---- Piksel okuma ----
function paethPredictor(a, b, c) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }

export function decodePng(buf, maxSide = 192) {
  if (buf.length < 33 || buf.readUInt32BE(0) !== 0x89504e47) return null;
  let off = 8, w = 0, h = 0, depth = 0, ctype = 0, interlace = 0; const idat = []; let plte = null, trns = null;
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off), type = buf.toString('latin1', off + 4, off + 8), data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); depth = data[8]; ctype = data[9]; interlace = data[12]; }
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'PLTE') plte = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (!w || !h || depth !== 8 || interlace) return { w, h, data: null }; // yalnız 8 bit, aradeğerlemesiz
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ctype];
  if (!ch) return { w, h, data: null };
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * ch, img = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], rs = y * (stride + 1) + 1, os = y * stride;
    for (let x = 0; x < stride; x++) {
      const cur = raw[rs + x], a = x >= ch ? img[os + x - ch] : 0, b = y ? img[os - stride + x] : 0, c = x >= ch && y ? img[os - stride + x - ch] : 0;
      img[os + x] = (cur + (f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? ((a + b) >> 1) : paethPredictor(a, b, c))) & 255;
    }
  }
  const sc = Math.max(1, Math.ceil(Math.max(w, h) / maxSide));
  const ow = Math.max(1, Math.floor(w / sc)), oh = Math.max(1, Math.floor(h / sc)), out = Buffer.alloc(ow * oh * 4);
  for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) {
    const sx = x * sc, sy = y * sc, p = sy * stride + sx * ch, o = (y * ow + x) * 4;
    if (ctype === 6) { out[o] = img[p]; out[o + 1] = img[p + 1]; out[o + 2] = img[p + 2]; out[o + 3] = img[p + 3]; }
    else if (ctype === 2) { out[o] = img[p]; out[o + 1] = img[p + 1]; out[o + 2] = img[p + 2]; out[o + 3] = 255; }
    else if (ctype === 0) { out[o] = out[o + 1] = out[o + 2] = img[p]; out[o + 3] = 255; }
    else if (ctype === 4) { out[o] = out[o + 1] = out[o + 2] = img[p]; out[o + 3] = img[p + 1]; }
    else { const i = img[p]; out[o] = plte?.[i * 3] ?? 0; out[o + 1] = plte?.[i * 3 + 1] ?? 0; out[o + 2] = plte?.[i * 3 + 2] ?? 0; out[o + 3] = trns && i < trns.length ? trns[i] : 255; }
  }
  return { w: ow, h: oh, origW: w, origH: h, data: out };
}

// JPEG üst bilgisinden yalnız boyut (piksel çözmeden).
export function jpegSize(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const m = buf[i + 1];
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return null;
}

export function loadPixels(file, maxSide = 192) {
  try {
    if (nativeImage) {
      const img = nativeImage.createFromPath(file);
      if (!img.isEmpty()) {
        const { width, height } = img.getSize();
        const k = Math.min(1, maxSide / Math.max(width, height));
        const small = k < 1 ? img.resize({ width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)), quality: 'good' }) : img;
        const s = small.getSize(), bgra = small.toBitmap(), out = Buffer.alloc(bgra.length);
        for (let i = 0; i < bgra.length; i += 4) { out[i] = bgra[i + 2]; out[i + 1] = bgra[i + 1]; out[i + 2] = bgra[i]; out[i + 3] = bgra[i + 3]; }
        return { w: s.width, h: s.height, origW: width, origH: height, data: out };
      }
    }
    const buf = fs.readFileSync(file);
    const png = decodePng(buf, maxSide);
    if (png) return { origW: png.w, origH: png.h, ...png, ...(png.data ? {} : { data: null }) };
    const j = jpegSize(buf);
    if (j) return { w: 0, h: 0, origW: j.w, origH: j.h, data: null };
  } catch { /* çözülemeyen dosya: özelliksiz döner */ }
  return null;
}

// ---- Özellikler ----
const lumOf = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const hex = (r, g, b) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();

function bandStats(px, x0, x1, y0, y1) {
  const { w, data } = px; let n = 0, sum = 0, grad = 0;
  for (let y = Math.max(1, y0); y < Math.min(px.h - 1, y1); y++) for (let x = Math.max(1, x0); x < Math.min(w - 1, x1); x++) {
    const i = (y * w + x) * 4, l = lumOf(data[i], data[i + 1], data[i + 2]);
    const lr = lumOf(data[i + 4], data[i + 5], data[i + 6]), lb = lumOf(data[i + w * 4], data[i + w * 4 + 1], data[i + w * 4 + 2]);
    sum += l; grad += Math.abs(l - lr) + Math.abs(l - lb); n++;
  }
  return n ? { lum: sum / n, busy: Math.min(1, grad / n / 40) } : { lum: 128, busy: 0.5 };
}

export function analyzePhotoPixels(px) {
  const base = { w: px.origW, h: px.origH, mp: +((px.origW * px.origH) / 1e6).toFixed(2), aspect: +(px.origW / px.origH).toFixed(3), orientation: px.origW > px.origH * 1.1 ? 'landscape' : px.origH > px.origW * 1.1 ? 'portrait' : 'square' };
  if (!px.data) return { ...base, pixels: false };
  const { w, h, data } = px; let sum = 0, sum2 = 0, n = w * h, sat = 0; const hist = new Map();
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2], l = lumOf(r, g, b);
    sum += l; sum2 += l * l; sat += Math.max(r, g, b) - Math.min(r, g, b);
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const e = hist.get(key) || [0, 0, 0, 0]; e[0]++; e[1] += r; e[2] += g; e[3] += b; hist.set(key, e);
  }
  const mean = sum / n, std = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
  const dominant = [...hist.values()].sort((a, b) => b[0] - a[0]).slice(0, 3).map(e => ({ color: hex(e[1] / e[0], e[2] / e[0], e[3] / e[0]), share: +(e[0] / n).toFixed(2) }));
  const zones = {
    top: bandStats(px, 0, w, 0, Math.round(h * 0.35)), middle: bandStats(px, 0, w, Math.round(h * 0.3), Math.round(h * 0.7)), bottom: bandStats(px, 0, w, Math.round(h * 0.6), h),
    left: bandStats(px, 0, Math.round(w * 0.5), 0, h), right: bandStats(px, Math.round(w * 0.5), w, 0, h)
  };
  return { ...base, pixels: true, brightness: Math.round(mean), contrast: Math.round(std), saturation: Math.round(sat / n), dominant, zones };
}

// Logo: görünür (saydam olmayan / arka plandan ayrışan) pikselin açıklığı ve rengi.
export function analyzeLogoPixels(px) {
  const base = { w: px.origW, h: px.origH };
  if (!px.data) return { ...base, pixels: false, kind: 'unknown' };
  const { w, h, data } = px; let transparent = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 200) transparent++;
  const hasAlpha = transparent / (w * h) > 0.02;
  const corner = [0, (w - 1) * 4, (h - 1) * w * 4, ((h - 1) * w + w - 1) * 4].map(i => [data[i], data[i + 1], data[i + 2]]);
  const bg = [0, 1, 2].map(c => corner.map(p => p[c]).sort((a, b) => a - b)[1]);
  let n = 0, rs = 0, gs = 0, bs = 0, ls = 0;
  for (let i = 0; i < data.length; i += 4) {
    const fg = hasAlpha ? data[i + 3] > 128 : (Math.abs(data[i] - bg[0]) + Math.abs(data[i + 1] - bg[1]) + Math.abs(data[i + 2] - bg[2])) > 90;
    if (!fg) continue;
    n++; rs += data[i]; gs += data[i + 1]; bs += data[i + 2]; ls += lumOf(data[i], data[i + 1], data[i + 2]);
  }
  if (!n) return { ...base, pixels: true, hasAlpha, boxed: !hasAlpha, kind: 'unknown' };
  const lum = ls / n, color = hex(rs / n, gs / n, bs / n), sat = Math.max(rs, gs, bs) / n - Math.min(rs, gs, bs) / n;
  const kind = lum > 190 && sat < 60 ? 'light' : lum < 70 && sat < 60 ? 'dark' : 'color';
  return { ...base, pixels: true, hasAlpha, boxed: !hasAlpha, kind, lum: Math.round(lum), color, coverage: +(n / (w * h)).toFixed(2) };
}

const cache = new Map();
function cached(file, kind) {
  let st; try { st = fs.statSync(file); } catch { return null; }
  const key = `${kind}|${file}|${st.size}|${Math.round(st.mtimeMs)}`;
  if (cache.has(key)) return cache.get(key);
  const px = loadPixels(file, kind === 'logo' ? 256 : 192);
  const res = px ? (kind === 'logo' ? analyzeLogoPixels(px) : analyzePhotoPixels(px)) : null;
  cache.set(key, res);
  return res;
}
export const analyzePhoto = file => cached(file, 'photo');
export const analyzeLogo = file => cached(file, 'logo');

// Görsel modele gönderilecek küçültülmüş JPEG (base64). Electron dışında yalnızca küçük JPEG dosyaları olduğu gibi gönderilir.
export function jpegForVision(file, maxSide = 1024) {
  try {
    if (nativeImage) {
      const img = nativeImage.createFromPath(file);
      if (!img.isEmpty()) {
        const { width, height } = img.getSize();
        const k = Math.min(1, maxSide / Math.max(width, height));
        const small = k < 1 ? img.resize({ width: Math.round(width * k), height: Math.round(height * k), quality: 'good' }) : img;
        return { mime: 'image/jpeg', data: small.toJPEG(80).toString('base64') };
      }
    }
    const buf = fs.readFileSync(file);
    if (buf.length <= 3 * 1024 * 1024 && buf[0] === 0xff && buf[1] === 0xd8) return { mime: 'image/jpeg', data: buf.toString('base64') };
    if (buf.length <= 3 * 1024 * 1024 && buf.readUInt32BE(0) === 0x89504e47) return { mime: 'image/png', data: buf.toString('base64') };
  } catch { /* okunamadı */ }
  return null;
}

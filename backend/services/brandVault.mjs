// Marka klasörü (Brand Vault): her marka için diskte bir klasör; kurumsal kimlik, logo, font, fotoğraf, referans, üretilenler.
import fs from 'node:fs';
import path from 'node:path';
import { analyzeLogo } from './imageInsights.mjs';

export const FOLDERS = {
  logo: new Set(['.png']),
  fonts: new Set(['.ttf', '.otf']),
  photos: new Set(['.jpg', '.jpeg', '.png', '.webp']),
  references: new Set(['.jpg', '.jpeg', '.png', '.webp', '.psd']),
  generated: new Set(['.jpg', '.jpeg', '.png', '.webp']),
  designs: new Set(['.psd', '.png', '.jpg'])
};
export const MAX_ASSET_BYTES = 30 * 1024 * 1024;
const HEX = /^#[0-9a-fA-F]{6}$/;

export const safeId = id => String(id || '').replace(/[^\w-]/g, '').slice(0, 60);
export function safeFileName(name) {
  const base = path.basename(String(name || '')).replace(/[^\w.\- ()çğıöşüÇĞİÖŞÜ]/g, '_').replace(/^\.+/, '').slice(0, 100);
  return base;
}

export function vaultDir(dataDir, id) {
  const sid = safeId(id);
  if (!sid) throw new Error('Geçersiz marka kimliği');
  return path.join(dataDir, 'brands', sid);
}

export function ensureVault(dir) {
  for (const f of Object.keys(FOLDERS)) fs.mkdirSync(path.join(dir, f), { recursive: true });
  return dir;
}

const DEFAULT_KIT = {
  version: 1, fontHeading: '', fontBody: '', colors: {}, tone: '', forbidden: [], logo: { onDark: '', onLight: '' }, notes: '',
  contact: { phone: '', web: '', whatsapp: '' }, hashtags: [], references: [], ctaPhrases: []
};

export function readKit(dir) {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, 'brand.json'), 'utf8'));
    return sanitizeKit(raw);
  } catch { return sanitizeKit({}); }
}

const text = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
export function sanitizeKit(input = {}) {
  const colors = {};
  for (const k of ['primary', 'secondary', 'accent', 'background']) {
    const c = input.colors?.[k];
    if (typeof c === 'string' && HEX.test(c)) colors[k] = c.toUpperCase();
  }
  const fontOk = v => (typeof v === 'string' && /^[\w .-]{2,60}$/.test(v.trim()) ? v.trim() : '');
  return {
    ...DEFAULT_KIT,
    version: 1,
    fontHeading: fontOk(input.fontHeading), fontBody: fontOk(input.fontBody),
    colors,
    tone: text(input.tone, 300),
    forbidden: Array.isArray(input.forbidden) ? input.forbidden.map(x => text(x, 60)).filter(Boolean).slice(0, 50) : [],
    logo: { onDark: safeFileName(input.logo?.onDark), onLight: safeFileName(input.logo?.onLight) },
    notes: text(input.notes, 2000),
    contact: { phone: text(input.contact?.phone, 40), web: text(input.contact?.web, 120), whatsapp: text(input.contact?.whatsapp, 40) },
    hashtags: Array.isArray(input.hashtags) ? input.hashtags.map(x => '#' + text(x, 40).replace(/^#+/, '').replace(/\s+/g, '')).filter(x => x.length > 1).slice(0, 20) : [],
    references: Array.isArray(input.references) ? input.references.map(r => ({ handle: text(r?.handle, 60).replace(/^@/, ''), role: text(r?.role, 120) })).filter(r => r.handle).slice(0, 10) : [],
    ctaPhrases: Array.isArray(input.ctaPhrases) ? input.ctaPhrases.map(x => text(x, 40)).filter(Boolean).slice(0, 12) : []
  };
}

export function writeKit(dir, input) {
  const kit = sanitizeKit(input);
  ensureVault(dir);
  fs.writeFileSync(path.join(dir, 'brand.json'), JSON.stringify(kit, null, 2), 'utf8');
  return kit;
}

export function scan(dir) {
  const out = {};
  for (const [folder, exts] of Object.entries(FOLDERS)) {
    const p = path.join(dir, folder);
    let files = [];
    try {
      files = fs.readdirSync(p, { withFileTypes: true })
        .filter(d => d.isFile() && exts.has(path.extname(d.name).toLowerCase()))
        .map(d => { const full = path.join(p, d.name); const st = fs.statSync(full); return { name: d.name, fullPath: full, size: st.size, mtimeMs: Math.round(st.mtimeMs) }; })
        .sort((a, b) => b.mtimeMs - a.mtimeMs);
    } catch {}
    out[folder] = files;
  }
  return out;
}

export function saveAsset(dir, folder, name, buffer) {
  const exts = FOLDERS[folder];
  if (!exts) throw new Error('Geçersiz klasör');
  const fname = safeFileName(name);
  if (!fname || !exts.has(path.extname(fname).toLowerCase())) throw new Error(`Bu klasör için desteklenmeyen dosya türü: ${path.extname(fname) || '(yok)'}`);
  if (!buffer?.length) throw new Error('Boş dosya');
  if (buffer.length > MAX_ASSET_BYTES) throw new Error('Dosya çok büyük (en fazla 30 MB)');
  ensureVault(dir);
  const full = path.join(dir, folder, fname);
  fs.writeFileSync(full, buffer);
  return { name: fname, fullPath: full, size: buffer.length };
}

export function removeAsset(dir, folder, name) {
  if (!FOLDERS[folder]) throw new Error('Geçersiz klasör');
  const full = path.join(dir, folder, safeFileName(name));
  if (!full.startsWith(path.join(dir, folder) + path.sep)) throw new Error('Geçersiz yol');
  if (!fs.existsSync(full)) throw new Error('Dosya yok');
  fs.rmSync(full);
}

// PNG boyutu (IHDR) — logoyu oranını bozmadan yerleştirmek için.
export function pngSize(file) {
  try {
    const fd = fs.openSync(file, 'r');
    const b = Buffer.alloc(24); fs.readSync(fd, b, 0, 24, 0); fs.closeSync(fd);
    if (b.readUInt32BE(0) !== 0x89504e47) return null;
    return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  } catch { return null; }
}

const lum = h => { const n = parseInt(h.slice(1), 16); const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255); };

// Koyu ve açık zemin için logo sürümlerini çözer. Dosya adına bakılmaz: kitte açıkça seçilmediyse logonun
// görünen pikselleri analiz edilir (açık/koyu/renkli). Koyu zemine açık logo, açık zemine koyu ya da renkli logo uygun düşer.
export function resolveLogos(dir, kit, analyze = analyzeLogo) {
  const files = scan(dir).logo;
  const exact = n => { if (!n) return null; const full = path.join(dir, 'logo', safeFileName(n)); return fs.existsSync(full) && path.extname(full).toLowerCase() === '.png' ? { path: full, size: pngSize(full) } : null; };
  const info = files.map(f => ({ f, a: analyze(f.fullPath) || { kind: 'unknown' } }));
  const pick = kinds => { for (const k of kinds) { const m = info.find(x => x.a.kind === k && !x.a.boxed) || info.find(x => x.a.kind === k); if (m) return exact(m.f.name); } return null; };
  const first = files[0] ? exact(files[0].name) : null;
  const onDark = exact(kit.logo?.onDark) || pick(['light', 'color', 'unknown', 'dark']) || first;
  const onLight = exact(kit.logo?.onLight) || pick(['dark', 'color', 'unknown', 'light']) || first;
  return { onDark, onLight };
}

export function vaultReport(dir, kit, dbBrand) {
  const assets = scan(dir);
  const warnings = [];
  if (!assets.logo.length) warnings.push('Logo yok (logo/ klasörüne PNG ekleyin; açık ve koyu zemin için iki sürüm önerilir).');
  if (!kit.fontHeading && !(dbBrand?.font_family)) warnings.push('Marka fontu tanımlı değil.');
  if (!assets.fonts.length && (kit.fontHeading || kit.fontBody)) warnings.push('Font dosyası fonts/ klasöründe yok. Font Photoshop\'ta kurulu olmalıdır; yoksa yedek font kullanılır.');
  if (!assets.photos.length) warnings.push('Marka fotoğrafı yok.');
  if (!Object.keys(kit.colors).length && !(dbBrand?.primary_color)) warnings.push('Marka renkleri tanımlı değil.');
  return { assets, warnings };
}

// Marka Kiti hazırlık denetimi: üretimin kalitesi bu materyallere bağlıdır.
export function kitReadiness(kit, assets, dbBrand = {}) {
  const items = [
    { key: 'logo', label: 'Logo (saydam arka planlı PNG)', ok: (assets.logo || []).length >= 1, hint: 'logo/ klasörüne PNG ekleyin. Açık ve koyu zemin için iki sürüm önerilir; sistem hangisinin nerede okunacağını görüntüden anlar.' },
    { key: 'colors', label: 'Marka renkleri (ana, vurgu)', ok: !!(kit.colors.primary && kit.colors.accent), hint: 'Resmî renk kodlarını girin.' },
    { key: 'fonts', label: 'Marka fontu (başlık ve gövde)', ok: !!((kit.fontHeading || dbBrand.font_family) && (assets.fonts || []).length), hint: 'Font dosyalarını fonts/ klasörüne koyun ve Windows’a kurun (kalın ağırlıklar dahil).' },
    { key: 'photos', label: 'Fotoğraflar (en az 5, yüksek çözünürlüklü)', ok: (assets.photos || []).length >= 5, hint: 'Tasarımlarda kullanılacak gerçek fotoğrafları photos/ klasörüne koyun. Dosya adı önemli değil; sistem görüntüyü analiz eder.' },
    { key: 'contact', label: 'İletişim (telefon, web)', ok: !!(kit.contact?.phone && kit.contact?.web), hint: 'Telefon ve web adresini girin.' },
    { key: 'references', label: 'Referans hesaplar', ok: (kit.references || []).length >= 1, hint: 'Beğendiğiniz hesapları ekleyin.' },
    { key: 'tone', label: 'Ton ve yasaklı sözcükler', ok: !!kit.tone, hint: 'Marka sesini birkaç sözcükle yazın.' }
  ];
  return { score: items.filter(i => i.ok).length, total: items.length, items };
}

// ---- Fotoğraf etiketleri (görsel model çıktısı); dosya değişirse anahtar değişir, eski etiket geçersiz sayılır ----
const tagKey = a => `${a.name}|${a.size}|${a.mtimeMs}`;
export function readTags(dir) { try { return JSON.parse(fs.readFileSync(path.join(dir, 'photos.tags.json'), 'utf8')); } catch { return {}; } }
export function writeTags(dir, map) { ensureVault(dir); fs.writeFileSync(path.join(dir, 'photos.tags.json'), JSON.stringify(map, null, 2), 'utf8'); }
export function setTag(dir, asset, tags) { const m = readTags(dir); m[tagKey(asset)] = tags; writeTags(dir, m); }
// Fotoğraf listesine etiket metni ekler (varsa).
export function withTags(dir, photos) {
  const m = readTags(dir);
  return photos.map(a => { const t = m[tagKey(a)]; return t ? { ...a, tags: [t.subject, ...(t.tags || [])].join(' '), tagInfo: t } : a; });
}

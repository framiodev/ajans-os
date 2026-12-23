// Tasarımın ihtiyacına göre fotoğraf seçer: dosya adı beklemez, görüntünün kendisinden çıkarılan özelliklere bakar.
// Ölçütler: çözünürlük yeterliliği, kırpma riski (en-boy oranı), metin bölgesinin sakinliği, tekrarın önlenmesi.
// Konu/şehir ipucu (takvim kaleminin photoQuery'si) dosya adı ya da klasör sözcükleriyle eşleşirse küçük bir bonus verir, zorunlu değildir.
import { analyzePhoto } from './imageInsights.mjs';

export const FORMAT_PX = { post: [1080, 1350], story: [1080, 1920], square: [1080, 1080], linkedin: [1920, 1080] };
// Tarifin metin yerleştirdiği bölgeler (görüntüde sakin olması istenen alanlar).
export const TEXT_ZONES = {
  'foto-hero': ['bottom'], 'editorial-dark': ['left', 'top'], 'bold-center': ['middle'], 'sehir-vurgu': ['top'],
  'color-block': ['top'], 'editoryal-acik': ['top'], 'zit-baslik': ['top', 'bottom'], 'kampanya-fiyat': ['top']
};

const norm = s => String(s || '').toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const tokens = s => norm(s).split(/[^a-z0-9]+/).filter(t => t.length > 2);

export function scorePhoto(insight, { format = 'post', recipe, query, name = '', tags = '' } = {}) {
  const reasons = []; let score = 0;
  const [tw, th] = FORMAT_PX[format] || FORMAT_PX.post;
  if (insight?.w && insight?.h) {
    const res = Math.min(1, insight.w / tw, insight.h / th);
    score += res >= 0.99 ? 1 : res * 0.8;
    if (res < 0.6) reasons.push('çözünürlük düşük');
    const diff = Math.abs(Math.log(insight.aspect / (tw / th)));
    score += 1 - Math.min(1, diff / 1.2);
    if (diff > 0.7) reasons.push('kırpma kaybı yüksek');
  } else score += 1;
  const zones = TEXT_ZONES[recipe] || ['top'];
  if (insight?.zones) {
    const busy = zones.reduce((s, z) => s + (insight.zones[z]?.busy ?? 0.5), 0) / zones.length;
    score += 1 - busy;
    if (busy > 0.6) reasons.push('metin bölgesi yoğun');
  } else score += 0.5;
  const q = tokens(query), n = tokens(name), tg = tokens(tags);
  const hit = q.filter(t => n.some(x => x.includes(t) || t.includes(x))).length;
  if (hit) { score += 0.8 * Math.min(2, hit); reasons.push('konu adı eşleşti'); }
  const thit = q.filter(t => tg.some(x => x.includes(t) || t.includes(x))).length;
  if (thit) { score += 1.2 * Math.min(3, thit); reasons.push('içerik etiketi eşleşti'); }
  return { score, reasons };
}

// photos: [{ name, fullPath }]; used: Map(path -> kullanım sayısı)
export function pickHero(photos, ctx, used = new Map(), analyze = analyzePhoto) {
  let best = null;
  for (const a of photos || []) {
    const insight = analyze(a.fullPath);
    const s = scorePhoto(insight, { ...ctx, name: a.name, tags: a.tags || '' });
    const total = s.score - 0.9 * (used.get(a.fullPath) || 0);
    if (!best || total > best.total) best = { path: a.fullPath, name: a.name, total, reasons: s.reasons, insight, used: used.get(a.fullPath) || 0 };
  }
  return best;
}

// İçerik takvimi: takvim kalemlerini tarif + format + görsel eşleşmesiyle üretim işlerine çevirir.
import path from 'node:path';
import kale202701 from './calendars/kale-2027-01.mjs';
import { searchVaultPhotos } from './imageProvider.mjs';
import { safeSegment } from '../security.mjs';

export const CALENDARS = { [kale202701.id]: kale202701 };
const FORMATS_OK = new Set(['post', 'story', 'square']);

export const listCalendars = () => Object.values(CALENDARS).map(c => ({ id: c.id, title: c.title, month: c.month, brandId: c.brandId, items: c.items.length }));
export const getCalendar = id => CALENDARS[id] || null;

// Kullanıcıdan gelen onay/veri: { price:'...', kampanya:true, izin:true }. Eksik "needs" varsa kalem bekler.
export function missingNeeds(item, provided = {}) {
  return (item.needs || []).filter(k => !provided[k]);
}

export function baseName(calendar, item, format) {
  return `${safeSegment(calendar.brandId, 'brand')}_${item.date}_${safeSegment(item.pillar + '-' + item.id, 'item')}_${format}`;
}

// Çıktı: her (kalem × format) için bir iş. Görsel yalnızca marka klasöründeki fotoğraflardan seçilir.
export function planJobs(calendar, { photos = [], provided = {}, itemIds, formats } = {}) {
  const jobs = [], skipped = [];
  for (const item of calendar.items) {
    if (itemIds?.length && !itemIds.includes(item.id)) continue;
    const miss = missingNeeds(item, provided);
    if (miss.length) { skipped.push({ id: item.id, date: item.date, reason: `Bekliyor: ${miss.join(', ')}` }); continue; }
    for (const format of item.formats) {
      if (!FORMATS_OK.has(format) || (formats?.length && !formats.includes(format))) continue;
      const hero = item.photoQuery ? searchVaultPhotos(photos, item.photoQuery, 1)[0] : null;
      const copy = { ...item.copy };
      if (provided.price && item.recipe === 'kampanya-fiyat') copy.price = String(provided.price);
      const warnings = [];
      if (item.recipe === 'foto-hero' && !hero) warnings.push('Marka klasöründe uygun fotoğraf yok; fotoğrafsız yedek düzen kullanıldı.');
      jobs.push({ id: item.id, date: item.date, pillar: item.pillar, format, recipe: item.recipe, copy, heroImagePath: hero?.path || undefined, heroName: hero?.name, base: baseName(calendar, item, format), warnings });
    }
  }
  return { jobs, skipped };
}

export const outputPaths = (outDir, base) => ({ psdPath: path.join(outDir, `${base}.psd`), pngPath: path.join(outDir, `${base}.png`) });

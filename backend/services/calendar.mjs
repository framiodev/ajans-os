// İçerik takvimi: takvim kalemlerini tarif + format + görsel eşleşmesiyle üretim işlerine çevirir.
import path from 'node:path';
import kale202701 from './calendars/kale-2027-01.mjs';
import { searchVaultPhotos } from './imageProvider.mjs';
import { buildSceneBrief } from './sceneBrief.mjs';
import { safeSegment } from '../security.mjs';

export const CALENDARS = { [kale202701.id]: kale202701 };
const HERO_RECIPES = new Set(['editorial-dark', 'bold-center', 'foto-hero', 'zit-baslik']); // fotoğrafı doğrudan taşıyabilen tarifler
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
// Çıktı: her (kalem × format) için bir iş. Eksik bilgi (fiyat/izin) üretimi durdurmaz: iş "taslak" olarak üretilir
// ve bilgi gelince yenilenir. Fotoğraf yoksa fotoğrafsız tasarım üretilir; sonradan fotoğraf gelirse düzen fotoğraflı tarife geçer.
const VEHICLE_RX = /otobus|arac|filo|bus|euroline|relax|kale/;
const plain = s => String(s || '').toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// Şehir/konu eşleşmesi yoksa araç fotoğraflarından sırayla verir (yoksa herhangi bir fotoğraf).
function fallbackPool(photos) {
  const veh = photos.filter(a => VEHICLE_RX.test(plain(a.name)));
  return (veh.length ? veh : photos).slice().sort((a, b) => a.name.localeCompare(b.name));
}

export function planJobs(calendar, { photos = [], generated = [], kit = {}, provided = {}, itemIds, formats } = {}) {
  const jobs = [];
  const pool = fallbackPool(photos);
  let fbIndex = 0;
  for (const item of calendar.items) {
    const wantsPhoto = !!(item.photoQuery || item.scene);
    const fb = wantsPhoto && pool.length ? pool[fbIndex++ % pool.length] : null;
    if (itemIds?.length && !itemIds.includes(item.id)) continue;
    const miss = missingNeeds(item, provided);
    for (const format of item.formats) {
      if (!FORMATS_OK.has(format) || (formats?.length && !formats.includes(format))) continue;
      // Önce bu kalem için üretilmiş sahne görseli (dosya adı kalem kimliğiyle başlar), sonra gerçek fotoğraf eşleşmesi.
      const gen = generated.find(a => new RegExp(`^${item.id}[-_.]`, 'i').test(a.name) && (a.name.toLowerCase().includes(format) || !/-(post|story|square)-/i.test(a.name)))
        || generated.find(a => new RegExp(`^${item.id}[-_.]`, 'i').test(a.name));
      const matched = gen ? null : (item.photoQuery ? searchVaultPhotos(photos, item.photoQuery, 1)[0] : null);
      const hero = gen ? { path: gen.fullPath, name: gen.name, ai: true } : matched || (fb ? { path: fb.fullPath, name: fb.name, ai: false, fallback: true } : null);
      const copy = { ...item.copy };
      const warnings = [];
      let recipe = item.recipe;
      if (provided.price && recipe === 'kampanya-fiyat') copy.price = String(provided.price);
      if (hero && !HERO_RECIPES.has(recipe)) { recipe = 'foto-hero'; warnings.push(`Fotoğraf geldiği için düzen ${item.recipe} yerine foto-hero oldu.`); }
      if (hero?.fallback) warnings.push(`Konuya özel fotoğraf yok; genel fotoğraf kullanıldı (${hero.name}). Şehir/konu adını dosya adına yazarsanız o eşleşir.`);
      if (hero?.ai) warnings.push('YAPAY ZEKÂ görseli: paylaşırken yapay zekâ etiketi kullanın.');
      if ((item.photoQuery || item.scene) && !hero) warnings.push('Marka klasöründe uygun fotoğraf yok; fotoğrafsız düzen kullanıldı. Fotoğraf eklenince "Fotoğrafları uygula" ile yenilenir.');
      if (miss.length) warnings.push(`TASLAK — yayınlamadan önce onay gerekli: ${miss.join(', ')}.`);
      jobs.push({ caption: buildCaption(item, kit), id: item.id, date: item.date, pillar: item.pillar, format, recipe, copy, heroImagePath: hero?.path || undefined, heroName: hero?.name, ai: !!hero?.ai, brief: item.scene ? buildSceneBrief({ item, format, recipe: item.recipe, brand: {} }) : null, draft: miss, base: baseName(calendar, item, format), warnings });
    }
  }
  return { jobs, skipped: [] };
}

// Yenileme kararı: önceki üretimin kaydına (manifest) göre iş değişmiş mi?
export function needsRefresh(job, manifest) {
  if (!manifest) return true;
  if ((manifest.heroPath || '') !== (job.heroImagePath || '')) return true;
  if ((manifest.draft || []).join() !== job.draft.join()) return true;
  if (manifest.recipe !== job.recipe) return true;
  return false;
}

export const outputPaths = (outDir, base) => ({ psdPath: path.join(outDir, `${base}.psd`), pngPath: path.join(outDir, `${base}.png`) });

// Instagram açıklaması: kanca + fayda + CTA bloğu + marka kitindeki hashtag'ler.
export function buildCaption(item, kit = {}) {
  const c = item.copy || {};
  const lines = [[c.title, c.title2].filter(Boolean).join(' '), c.desc && !/onaylanınca|izin onayından/.test(c.desc) ? c.desc : ''].filter(Boolean);
  const cta = [];
  if (kit.contact?.web) cta.push(`🎫 ${kit.contact.web}`);
  if (kit.contact?.phone) cta.push(`📞 ${kit.contact.phone}`);
  return [lines.join('\n\n'), cta.join('\n'), (kit.hashtags || []).join(' ')].filter(Boolean).join('\n\n');
}

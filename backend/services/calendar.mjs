// İçerik takvimi: takvim kalemlerini tarif + format + görsel eşleşmesiyle üretim işlerine çevirir.
// Takvimler kullanıcı verisidir (kullanıcı tarafından içe aktarılır, markaya bağlanır); kodda hiçbir markaya ait içerik yoktur.
import path from 'node:path';
import { pickHero } from './assetPicker.mjs';
import { buildSceneBrief } from './sceneBrief.mjs';
import { safeSegment } from '../security.mjs';

const HERO_RECIPES = new Set(['editorial-dark', 'bold-center', 'foto-hero', 'zit-baslik']); // fotoğrafı doğrudan taşıyabilen tarifler
const FORMATS_OK = new Set(['post', 'story', 'square']);

// Dışarıdan gelen takvim JSON'unu doğrular ve temizler.
export function normalizeCalendar(raw, knownRecipes = null) {
  const err = m => { const e = new Error(m); e.status = 400; throw e; };
  if (!raw || typeof raw !== 'object') err('Takvim JSON nesnesi olmalı.');
  const str = (v, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const id = safeSegment(str(raw.id, 60), '');
  if (!id) err('Takvimde "id" gerekli.');
  if (!Array.isArray(raw.items) || !raw.items.length) err('Takvimde en az bir kalem gerekli.');
  if (raw.items.length > 400) err('Bir takvimde en fazla 400 kalem olabilir.');
  const seen = new Set();
  const items = raw.items.map((it, i) => {
    const iid = safeSegment(str(it?.id, 40), '');
    if (!iid || seen.has(iid)) err(`Kalem ${i + 1}: "id" eksik ya da tekrar ediyor.`);
    seen.add(iid);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(str(it.date, 10))) err(`Kalem ${iid}: tarih YYYY-AA-GG olmalı.`);
    const recipe = str(it.recipe, 40);
    if (knownRecipes && !knownRecipes.includes(recipe)) err(`Kalem ${iid}: bilinmeyen tarif "${recipe}".`);
    const formats = (Array.isArray(it.formats) ? it.formats : ['post']).filter(f => FORMATS_OK.has(f));
    if (!formats.length) err(`Kalem ${iid}: geçerli format yok (post, story, square).`);
    const copy = {};
    for (const [k, v] of Object.entries(it.copy || {})) if (typeof v === 'string') copy[str(k, 20)] = str(v, 400);
    return {
      id: iid, date: str(it.date, 10), pillar: str(it.pillar, 4) || '-', recipe, formats, copy,
      ...(str(it.photoQuery, 120) ? { photoQuery: str(it.photoQuery, 120) } : {}),
      ...(str(it.scene, 500) ? { scene: str(it.scene, 500) } : {}),
      ...(str(it.angle, 120) ? { angle: str(it.angle, 120) } : {}),
      ...(Array.isArray(it.needs) && it.needs.length ? { needs: it.needs.map(n => str(n, 30)).filter(Boolean).slice(0, 6) } : {})
    };
  });
  const pillars = {};
  for (const [k, v] of Object.entries(raw.pillars || {})) if (typeof v === 'string') pillars[str(k, 4)] = str(v, 80);
  return { id, brandId: str(raw.brandId, 60), month: str(raw.month, 7), title: str(raw.title, 120) || id, pillars, rhythm: str(raw.rhythm, 200), items };
}

// Kullanıcıdan gelen onay/veri: { price:'...', kampanya:true, izin:true }. Eksik "needs" varsa kalem bekler.
export function missingNeeds(item, provided = {}) {
  return (item.needs || []).filter(k => !provided[k]);
}

export function baseName(calendar, item, format) {
  return `${safeSegment(calendar.brandId || calendar.id, 'brand')}_${item.date}_${safeSegment(item.pillar + '-' + item.id, 'item')}_${format}`;
}

// Çıktı: her (kalem × format) için bir iş. Eksik bilgi (fiyat/izin) üretimi durdurmaz: iş "taslak" olarak üretilir
// ve bilgi gelince yenilenir. Fotoğraf: önce bu kalem için üretilmiş sahne görseli (dosya adı kalem kimliğiyle başlar),
// sonra marka klasöründeki fotoğraflardan tasarıma en uygun olanı (görüntü analiziyle). Fotoğraf yoksa fotoğrafsız tasarım üretilir.
export function planJobs(calendar, { photos = [], generated = [], kit = {}, provided = {}, itemIds, formats, analyze } = {}) {
  const jobs = [];
  const used = new Map(); // fotoğraf yolu -> kaç kalemde kullanıldı (tekrarı azaltmak için)
  for (const item of calendar.items) {
    const wantsPhoto = !!(item.photoQuery || item.scene || item.recipe === 'foto-hero');
    const chosenByItem = new Map(); // aynı kalemin post ve story'si aynı fotoğrafı kullansın
    const miss = missingNeeds(item, provided);
    const selected = !(itemIds?.length && !itemIds.includes(item.id));
    for (const format of item.formats) {
      if (!FORMATS_OK.has(format)) continue;
      const gen = generated.find(a => new RegExp(`^${item.id}[-_.]`, 'i').test(a.name) && (a.name.toLowerCase().includes(format) || !/-(post|story|square)-/i.test(a.name)))
        || generated.find(a => new RegExp(`^${item.id}[-_.]`, 'i').test(a.name));
      let hero = gen ? { path: gen.fullPath, name: gen.name, ai: true } : null;
      let pickNote = '';
      if (!hero && wantsPhoto && photos.length) {
        let pick = chosenByItem.get('p');
        if (!pick) {
          pick = pickHero(photos, { format, recipe: item.recipe, query: [item.photoQuery, item.scene].filter(Boolean).join(' ') }, used, analyze);
          chosenByItem.set('p', pick);
          if (pick) used.set(pick.path, (used.get(pick.path) || 0) + 1);
        }
        if (pick) { hero = { path: pick.path, name: pick.name, ai: false }; pickNote = pick.reasons.length ? ` (${pick.reasons.join(', ')})` : ''; }
      }
      if (!selected || (formats?.length && !formats.includes(format))) continue;
      const copy = { ...item.copy };
      const warnings = [];
      let recipe = item.recipe;
      if (provided.price && recipe === 'kampanya-fiyat') copy.price = String(provided.price);
      if (hero && !HERO_RECIPES.has(recipe)) { recipe = 'foto-hero'; warnings.push(`Fotoğraf geldiği için düzen ${item.recipe} yerine foto-hero oldu.`); }
      if (hero?.ai) warnings.push('YAPAY ZEKÂ görseli: paylaşırken yapay zekâ etiketi kullanın.');
      if (hero && !hero.ai && pickNote.includes('yoğun')) warnings.push(`Seçilen fotoğrafta metin bölgesi yoğun${pickNote}.`);
      if (wantsPhoto && !hero) warnings.push('Marka klasöründe fotoğraf yok; fotoğrafsız düzen kullanıldı. Fotoğraf eklenince "Fotoğrafları uygula" ile yenilenir.');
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

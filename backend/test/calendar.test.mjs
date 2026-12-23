import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { planJobs, needsRefresh, normalizeCalendar, buildCaption } from '../services/calendar.mjs';
import { analyzePhoto, analyzeLogo } from '../services/imageInsights.mjs';
import { pickHero } from '../services/assetPicker.mjs';
import { buildOps, SEED_RECIPES } from '../services/ps/recipes.mjs';
import { OPS } from '../services/ps/bridge.mjs';
import { writePng, logoFn } from './helpers/png.mjs';

// Nötr deneme verisi: hiçbir gerçek markaya ait değildir.
const RAW = {
  id: 'ornek-2030-01', brandId: 'marka-x', month: '2030-01', title: 'Örnek Takvim', rhythm: 'Haftada 3 tasarım',
  pillars: { A: 'Hikâye', B: 'Etkileşim' },
  items: [
    { id: 'n01', date: '2030-01-01', pillar: 'A', recipe: 'bold-center', formats: ['post', 'story'], copy: { eyebrow: 'Yeni', title: 'Yeni yıl, yeni başlangıç.', desc: 'Kısa açıklama.', cta: 'İncele' } },
    { id: 'n02', date: '2030-01-03', pillar: 'A', recipe: 'foto-hero', formats: ['post', 'story'], photoQuery: 'dag kis', scene: 'a snowy mountain road with the main vehicle, bright cold daylight', copy: { eyebrow: 'Rota', title: 'Karlı yollar seni bekliyor', desc: 'Açıklama.', cta: 'Keşfet' } },
    { id: 'n03', date: '2030-01-05', pillar: 'B', recipe: 'zit-baslik', formats: ['post'], photoQuery: 'sehir', copy: { eyebrow: 'Anket', title: 'Deniz mi?', title2: 'Dağ mı?', desc: 'Hangisi?', cta: 'Yorumla' } },
    { id: 'n04', date: '2030-01-08', pillar: 'B', recipe: 'kampanya-fiyat', formats: ['post'], needs: ['price', 'kampanya'], copy: { eyebrow: 'Fırsat', title: 'Sezon fırsatı', desc: 'Detaylar yakında.', cta: 'Al' } },
    { id: 'n05', date: '2030-01-10', pillar: 'A', recipe: 'sehir-vurgu', formats: ['post', 'story'], photoQuery: 'sehir', scene: 'a modern vehicle approaching a historic city at golden hour', copy: { eyebrow: 'Şehir', title: 'Şehir seni bekliyor', desc: 'Açıklama.', cta: 'Git' } }
  ]
};
const cal = normalizeCalendar(RAW, SEED_RECIPES.map(r => r.id));
const brand = { id: 'marka-x', name: 'Örnek Marka', sector: 'Hizmet', primary_color: '#1D4ED8', accent_color: '#FFFFFF', font_family: 'Montserrat', website: 'https://ornek.test' };
const none = () => null; // görüntü analizi yok: dosya adı ve sıra dışında ölçüt kalmaz

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cal-'));

test('takvim doğrulanır: tarih, tarif, format, tekrar eden kimlik ve tehlikeli alanlar', () => {
  const ids = SEED_RECIPES.map(r => r.id);
  assert.throws(() => normalizeCalendar({ id: 'x', items: [] }, ids), /en az bir kalem/);
  assert.throws(() => normalizeCalendar({ id: 'x', items: [{ id: 'a', date: '1/2/3', recipe: 'bold-center', copy: {} }] }, ids), /tarih/);
  assert.throws(() => normalizeCalendar({ id: 'x', items: [{ id: 'a', date: '2030-01-01', recipe: 'yok', copy: {} }] }, ids), /bilinmeyen tarif/);
  assert.throws(() => normalizeCalendar({ id: 'x', items: [{ id: 'a', date: '2030-01-01', recipe: 'bold-center', formats: ['reel'], copy: {} }] }, ids), /format/);
  const dup = { id: 'x', items: [{ id: 'a', date: '2030-01-01', recipe: 'bold-center', copy: {} }, { id: 'a', date: '2030-01-02', recipe: 'bold-center', copy: {} }] };
  assert.throws(() => normalizeCalendar(dup, ids), /tekrar/);
  const c = normalizeCalendar({ id: '../../evil', title: 'T', items: [{ id: 'a', date: '2030-01-01', recipe: 'bold-center', copy: { title: 'X', junk: 5 }, hacked: true }] }, ids);
  assert.ok(!c.id.includes('/') && !c.id.includes('.'));
  assert.equal(c.items[0].hacked, undefined);
  assert.equal(c.items[0].copy.junk, undefined);
  assert.deepEqual(c.items[0].formats, ['post']);
});

test('needs olan kalemler atlanmaz, taslak olarak planlanır; bilgi gelince taslak kalkar', () => {
  const a = planJobs(cal, { analyze: none });
  assert.equal(a.skipped.length, 0);
  assert.deepEqual(a.jobs.find(j => j.id === 'n04').draft, ['price', 'kampanya']);
  const b = planJobs(cal, { provided: { price: '999 TL', kampanya: true }, analyze: none });
  assert.equal(b.jobs.find(j => j.id === 'n04').copy.price, '999 TL');
  assert.deepEqual(b.jobs.find(j => j.id === 'n04').draft, []);
});

test('yenileme: fotoğraf veya onay gelince stale, değişmediyse değil', () => {
  const j = planJobs(cal, { itemIds: ['n05'], analyze: none }).jobs[0];
  const m = { recipe: j.recipe, heroPath: '', draft: j.draft };
  assert.equal(needsRefresh(j, m), false);
  const j2 = planJobs(cal, { itemIds: ['n05'], photos: [{ name: 'x.jpg', fullPath: '/v/x.jpg' }], analyze: none }).jobs[0];
  assert.equal(j2.recipe, 'foto-hero');
  assert.equal(needsRefresh(j2, m), true);
  assert.equal(needsRefresh(j, null), true);
});

test('fotoğraf adı ne olursa olsun fotoğraf isteyen kalemlere atanır; yoksa uyarı verilir', () => {
  const photos = [{ name: 'IMG_0001.jpg', fullPath: '/v/IMG_0001.jpg' }, { name: 'IMG_0002.jpg', fullPath: '/v/IMG_0002.jpg' }];
  const { jobs } = planJobs(cal, { photos, analyze: none });
  const withPhoto = jobs.filter(j => ['n02', 'n03', 'n05'].includes(j.id));
  assert.ok(withPhoto.every(j => j.heroImagePath), 'konu eşleşmesi olmasa da seçilir');
  assert.equal(jobs.find(j => j.id === 'n01').heroImagePath, undefined, 'fotoğraf istemeyen kalem fotoğrafsız kalır');
  // aynı kalemin post ve story'si aynı fotoğrafı kullanır; farklı kalemler döner
  const n02 = jobs.filter(j => j.id === 'n02');
  assert.equal(n02[0].heroImagePath, n02[1].heroImagePath);
  assert.equal(new Set(jobs.filter(j => j.heroImagePath).map(j => j.heroName)).size, 2);
  const empty = planJobs(cal, { photos: [], analyze: none }).jobs.find(j => j.id === 'n02');
  assert.ok(empty.warnings.some(w => /fotoğrafsız/.test(w)));
});

test('üretilen sahne görseli kalem kimliğiyle eşleşir ve yapay zekâ olarak işaretlenir', () => {
  const generated = [{ name: 'n02-post-sahne.png', fullPath: '/v/generated/n02-post-sahne.png' }];
  const jobs = planJobs(cal, { generated, itemIds: ['n02'], analyze: none }).jobs;
  assert.equal(jobs.find(j => j.format === 'post').heroImagePath, '/v/generated/n02-post-sahne.png');
  assert.ok(jobs.find(j => j.format === 'post').ai);
  assert.ok(jobs.find(j => j.format === 'story').heroImagePath);
  assert.ok(jobs[0].brief && jobs[0].brief.prompt);
});

test('her iş geçerli Photoshop işlemleri üretir (tüm formatlar)', () => {
  const { jobs } = planJobs(cal, { provided: { price: '999 TL', kampanya: true }, analyze: none });
  assert.ok(jobs.length >= 8);
  assert.equal(new Set(jobs.map(j => j.base)).size, jobs.length);
  for (const j of jobs) {
    const ops = buildOps({ brand, copy: j.copy, format: j.format, recipeId: j.recipe, psdPath: '/tmp/a.psd', pngPath: '/tmp/a.png' });
    for (const o of ops) assert.ok(OPS[o.op](o.args), `${j.id} ${j.format} ${o.op}`);
    assert.ok(j.base.length <= 48, j.base);
  }
});

test('sahne brief: oran, metin bölgesi ve dosya adı tarife göre üretilir; kodda sektöre özel sözcük yok', async () => {
  const { buildSceneBrief } = await import('../services/sceneBrief.mjs');
  const item = cal.items.find(i => i.id === 'n02');
  const b = buildSceneBrief({ item, format: 'story', recipe: item.recipe, brand: { primary_color: '#1D4ED8' } });
  assert.equal(b.aspect, '9:16');
  assert.match(b.prompt, /lower 40%/);
  assert.match(b.prompt, /no license plate/);
  assert.doesNotMatch(b.prompt, /\bbus\b|livery/i);
  assert.equal(b.fileName, 'n02-story-sahne.png');
  assert.equal(buildSceneBrief({ item: cal.items.find(i => i.id === 'n01') }), null);
});

test('açıklama: başlık, fayda, CTA bloğu ve kit hashtag’leri', () => {
  const c = buildCaption(cal.items.find(i => i.id === 'n03'), { contact: { phone: '0000 000', web: 'ornek.test' }, hashtags: ['#Ornek'] });
  assert.match(c, /Deniz mi\? Dağ mı\?/);
  assert.match(c, /📞 0000 000/);
  assert.match(c, /#Ornek$/);
});

test('kit hazırlığı: eksik materyali söyler, tam olunca geçer; sektöre özel kural yok', async () => {
  const { kitReadiness, sanitizeKit } = await import('../services/brandVault.mjs');
  const kit = sanitizeKit({ fontHeading: 'Montserrat', colors: { primary: '#1D4ED8', accent: '#FFFFFF' }, tone: 'samimi', contact: { phone: '1', web: 'a.com' }, references: [{ handle: '@ornek' }], hashtags: ['Ornek'] });
  assert.deepEqual(kit.hashtags, ['#Ornek']);
  assert.equal(kit.references[0].handle, 'ornek');
  const r0 = kitReadiness(kit, { logo: [], fonts: [], photos: [] });
  assert.ok(!r0.items.find(i => i.key === 'logo').ok && !r0.items.find(i => i.key === 'photos').ok);
  const mk = n => ({ name: n });
  const full = kitReadiness(kit, { logo: [mk('a.png')], fonts: [mk('m.ttf')], photos: ['a', 'b', 'c', 'd', 'e'].map(n => mk(`IMG_${n}.jpg`)) });
  assert.equal(full.score, full.total);
});

test('serbest prompt: Türkçe açıklama, kompozisyon bölgesi, referans cümlesi ve sözlük', async () => {
  const { buildFreeBrief, roughTranslate } = await import('../services/sceneBrief.mjs');
  const rt = roughTranslate('karlı yol, çam ormanı, gün batımı');
  for (const k of ['winter', 'a winding asphalt mountain road', 'pine trees', 'dense forest']) assert.ok(rt.includes(k), k);
  assert.ok(rt.some(x => /sunset/.test(x)));
  const a = buildFreeBrief({ description: 'karlı yol, gün batımı', format: 'story', recipe: 'foto-hero' });
  assert.match(a.prompt, /9:16/); assert.match(a.prompt, /lower 40%/); assert.match(a.prompt, /Scenery only/);
  const b = buildFreeBrief({ description: 'bir ürün çekimi', withVehicle: true, kit: { colors: { primary: '#1D4ED8' } } });
  assert.match(b.prompt, /reference photo/); assert.match(b.prompt, /#1D4ED8/);
  assert.equal(buildFreeBrief({ description: '  ' }), null);
  // konuşma kalıbı kopyalanmaz; yer, mevsim ve araç için boş alan ayrıştırılır
  const c = buildFreeBrief({ description: 'Uludağ manzarasında duran kendi çekimimiz için bir görsel gerekiyor. Kış manzarası olmalı.', recipe: 'foto-hero' });
  assert.doesNotMatch(c.prompt, /gerekiyor|olmalı|çekimimiz/);
  assert.match(c.prompt, /Mount Uludağ/); assert.match(c.prompt, /deep fresh snow/); assert.match(c.prompt, /empty, flat, clean paved area/);
});

test('görüntü analizi: logo açık/koyu/renkli ayrılır, fotoğraf yönü ve sakin bölge okunur', () => {
  const d = tmpDir();
  writePng(path.join(d, 'l1.png'), 100, 40, logoFn([250, 250, 250], 100, 40));
  writePng(path.join(d, 'l2.png'), 100, 40, logoFn([15, 15, 15], 100, 40));
  writePng(path.join(d, 'l3.png'), 100, 40, logoFn([200, 16, 46], 100, 40));
  writePng(path.join(d, 'l4.png'), 100, 40, () => [255, 255, 255, 255]);
  assert.equal(analyzeLogo(path.join(d, 'l1.png')).kind, 'light');
  assert.equal(analyzeLogo(path.join(d, 'l2.png')).kind, 'dark');
  assert.equal(analyzeLogo(path.join(d, 'l3.png')).kind, 'color');
  assert.equal(analyzeLogo(path.join(d, 'l1.png')).hasAlpha, true);
  assert.equal(analyzeLogo(path.join(d, 'l4.png')).boxed, true);
  writePng(path.join(d, 'p.png'), 80, 120, (x, y) => [y * 2, 100, 150, 255]);
  const p = analyzePhoto(path.join(d, 'p.png'));
  assert.equal(p.orientation, 'portrait');
  assert.ok(p.zones.top.busy < 0.3 && p.zones.bottom.busy < 0.3);
  assert.equal(analyzePhoto(path.join(d, 'yok.png')), null);
});

test('fotoğraf seçimi: sakin metin bölgesi ve uygun oran önde; kullanılmış olan geriye düşer', () => {
  const d = tmpDir();
  const calm = path.join(d, 'a.png'), busy = path.join(d, 'b.png'), wide = path.join(d, 'c.png'), calm2 = path.join(d, 'd.png');
  writePng(calm, 1100, 1400, (x, y) => [60 + (y >> 5), 90, 140, 255]);
  writePng(busy, 1100, 1400, (x, y) => ((x >> 4) + (y >> 4)) % 2 ? [255, 255, 255, 255] : [0, 0, 0, 255]);
  writePng(wide, 1600, 700, () => [80, 120, 90, 255]);
  writePng(calm2, 1100, 1400, (x, y) => [90, 70 + (y >> 5), 120, 255]);
  const photos = [busy, wide, calm2, calm].map(f => ({ name: path.basename(f), fullPath: f }));
  const used = new Map();
  const first = pickHero(photos, { format: 'post', recipe: 'foto-hero' }, used);
  assert.ok([calm, calm2].includes(first.path));
  used.set(first.path, 1);
  const second = pickHero(photos, { format: 'post', recipe: 'foto-hero' }, used);
  assert.ok([calm, calm2].includes(second.path) && second.path !== first.path);
  const reasons = pickHero([photos[0]], { format: 'post', recipe: 'foto-hero' }, new Map()).reasons;
  assert.ok(reasons.includes('metin bölgesi yoğun'));
});

test('sahne yönetmeni: anahtar yoksa null, varsa temiz prompt döner', async () => {
  const { directScene } = await import('../services/aiPlanner.mjs');
  const { db } = await import('../db.mjs');
  const set = (k, v) => db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(k, v);
  set('claude_api_key', ''); set('gemini_api_key', '');
  assert.equal(await directScene({ description: 'x', zone: 'z' }), null);
  set('claude_api_key', 'sk-test');
  const call = async (u, h, body) => ({ usage: {}, content: [{ type: 'text', text: '{"prompt":"A snowbound fir forest road.","notes":["ipucu"]}' }] });
  const r = await directScene({ description: 'kış', zone: 'lower 40%', call });
  assert.equal(r.prompt, 'A snowbound fir forest road.');
  set('claude_api_key', '');
});

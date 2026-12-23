import test from 'node:test';
import assert from 'node:assert/strict';
import { getCalendar, planJobs, listCalendars, needsRefresh } from '../services/calendar.mjs';
import { buildOps, SEED_RECIPES } from '../services/ps/recipes.mjs';
import { OPS } from '../services/ps/bridge.mjs';

const cal = getCalendar('kale-2027-01');
const brand = { id: 'kale-seyahat', name: 'Kale Seyahat', sector: 'Şehirlerarası Otobüs', primary_color: '#C8102E', accent_color: '#FFFFFF', font_family: 'Montserrat', website: 'https://www.kaleseyahat.com.tr' };

test('takvim listelenir ve Ocak 2027 tarihlerine uyar', () => {
  assert.equal(listCalendars()[0].id, 'kale-2027-01');
  const ids = new Set();
  for (const it of cal.items) {
    assert.match(it.date, /^2027-01-\d\d$/);
    assert.ok(!ids.has(it.id)); ids.add(it.id);
    assert.ok(SEED_RECIPES.some(r => r.id === it.recipe), it.recipe);
    assert.ok(it.copy.title && it.copy.cta);
  }
  const dows = cal.items.filter(i => i.date !== '2027-01-01').map(i => new Date(i.date + 'T12:00:00Z').getUTCDay());
  assert.ok(dows.every(d => [1, 3, 5, 6].includes(d)), 'Pzt/Çar/Cum/Cmt ritmi');
});

test('aynı tarif ardışık iki gün üst üste kullanılmaz', () => {
  for (let i = 1; i < cal.items.length; i++) assert.notEqual(cal.items[i].recipe + cal.items[i].pillar, cal.items[i - 1].recipe + cal.items[i - 1].pillar);
});

test('needs olan kalemler atlanmaz, taslak olarak planlanır; bilgi gelince taslak kalkar', () => {
  const a = planJobs(cal, {});
  assert.equal(a.skipped.length, 0);
  assert.deepEqual(a.jobs.find(j => j.id === 'k12').draft, ['price', 'kampanya']);
  const b = planJobs(cal, { provided: { price: '999 TL', kampanya: true, izin: true } });
  assert.equal(b.jobs.find(j => j.id === 'k12').copy.price, '999 TL');
  assert.deepEqual(b.jobs.find(j => j.id === 'k12').draft, []);
});

test('yenileme: fotoğraf veya onay gelince stale, değişmediyse değil', () => {
  const j = planJobs(cal, { itemIds: ['k06'] }).jobs[0];
  const m = { recipe: j.recipe, heroPath: '', draft: j.draft };
  assert.equal(needsRefresh(j, m), false);
  const j2 = planJobs(cal, { itemIds: ['k06'], photos: [{ name: 'bursa.jpg', fullPath: '/v/bursa.jpg' }] }).jobs[0];
  assert.equal(j2.recipe, 'foto-hero');
  assert.equal(needsRefresh(j2, m), true);
  assert.equal(needsRefresh(j, null), true);
});

test('foto eşleşmesi marka klasöründen yapılır, yoksa uyarı verilir', () => {
  const photos = [{ name: 'bursa-uludag-kis.jpg', fullPath: '/v/photos/bursa-uludag-kis.jpg' }];
  const { jobs } = planJobs(cal, { photos, itemIds: ['k02'] });
  assert.equal(jobs[0].heroImagePath, '/v/photos/bursa-uludag-kis.jpg');
  const none = planJobs(cal, { photos: [], itemIds: ['k02'] }).jobs[0];
  assert.ok(none.warnings.length);
});

test('her iş geçerli Photoshop işlemleri üretir (tüm formatlar)', () => {
  const { jobs } = planJobs(cal, { provided: { price: '999 TL', kampanya: true, izin: true } });
  assert.ok(jobs.length >= 25);
  const bases = new Set(jobs.map(j => j.base)); assert.equal(bases.size, jobs.length);
  for (const j of jobs) {
    const ops = buildOps({ brand, copy: j.copy, format: j.format, recipeId: j.recipe, psdPath: '/tmp/a.psd', pngPath: '/tmp/a.png' });
    for (const o of ops) assert.ok(OPS[o.op](o.args), `${j.id} ${j.format} ${o.op}`);
    assert.ok(j.base.length <= 40, j.base);
  }
});

test('sahne brief: oran, metin bölgesi ve dosya adı tarife göre üretilir', async () => {
  const { buildSceneBrief } = await import('../services/sceneBrief.mjs');
  const item = cal.items.find(i => i.id === 'k02');
  const b = buildSceneBrief({ item, format: 'story', recipe: item.recipe, brand: { primary_color: '#C8102E', accent_color: '#FFFFFF' } });
  assert.equal(b.aspect, '9:16');
  assert.match(b.prompt, /lower 40%/);
  assert.match(b.prompt, /no license plate/);
  assert.equal(b.fileName, 'k02-story-sahne.png');
  assert.equal(buildSceneBrief({ item: cal.items.find(i => i.id === 'k01') }), null);
});

test('üretilen sahne görseli kalem kimliğiyle eşleşir ve yapay zekâ olarak işaretlenir', () => {
  const generated = [{ name: 'k02-post-sahne.png', fullPath: '/v/generated/k02-post-sahne.png' }];
  const jobs = planJobs(cal, { generated, itemIds: ['k02'] }).jobs;
  assert.equal(jobs.find(j => j.format === 'post').heroImagePath, '/v/generated/k02-post-sahne.png');
  assert.ok(jobs.find(j => j.format === 'post').ai);
  assert.ok(jobs.find(j => j.format === 'story').heroImagePath, 'story için de aynı kalem görseli kullanılır');
  assert.ok(jobs[0].brief && jobs[0].brief.prompt);
});

test('açıklama: başlık, fayda, CTA bloğu ve kit hashtag’leri', async () => {
  const { buildCaption } = await import('../services/calendar.mjs');
  const c = buildCaption(cal.items.find(i => i.id === 'k09'), { contact: { phone: '0850 811 59 59', web: 'kaleseyahat.com.tr' }, hashtags: ['#Kaleyiz'] });
  assert.match(c, /Bursa mı\? İzmir mi\?/);
  assert.match(c, /📞 0850 811 59 59/);
  assert.match(c, /#Kaleyiz$/);
});

test('kit hazırlığı: eksik materyali söyler, tam olunca geçer', async () => {
  const { kitReadiness, sanitizeKit } = await import('../services/brandVault.mjs');
  const kit = sanitizeKit({ fontHeading: 'Montserrat', colors: { primary: '#C8102E', accent: '#FFFFFF' }, tone: 'samimi', contact: { phone: '1', web: 'a.com' }, references: [{ handle: '@varanturkiye' }], hashtags: ['Kaleyiz'] });
  assert.deepEqual(kit.hashtags, ['#Kaleyiz']);
  assert.equal(kit.references[0].handle, 'varanturkiye');
  const r0 = kitReadiness(kit, { logo: [], fonts: [], photos: [] });
  assert.ok(!r0.items.find(i => i.key === 'logo').ok && !r0.items.find(i => i.key === 'vehicles').ok);
  const mk = n => ({ name: n });
  const full = kitReadiness(kit, { logo: [mk('a.png'), mk('b.png')], fonts: [mk('m.ttf')], photos: ['otobus-1', 'otobus-2', 'otobus-3', 'otobus-4', 'otobus-5', 'bursa-kis', 'izmir-1', 'uludag-1'].map(n => mk(n + '.jpg')) });
  assert.equal(full.score, full.total);
});

test('serbest prompt: Türkçe açıklama, kompozisyon bölgesi, araç yan cümlesi ve sözlük', async () => {
  const { buildFreeBrief, roughTranslate } = await import('../services/sceneBrief.mjs');
  assert.deepEqual(roughTranslate("Uludağ'da karlı yol, çam ormanı, gün batımı").sort(), ['Uludağ mountain', 'forest', 'pine', 'road', 'snowy', 'sunset'].sort());
  const a = buildFreeBrief({ description: "Uludağ'da karlı yol, gün batımı", format: 'story', recipe: 'foto-hero' });
  assert.match(a.prompt, /9:16/); assert.match(a.prompt, /lower 40%/); assert.match(a.prompt, /Scenery only/);
  assert.match(a.prompt, /karlı yol/);
  const b = buildFreeBrief({ description: 'otogarda otobüs', withVehicle: true, kit: { colors: { primary: '#C8102E' } } });
  assert.match(b.prompt, /reference photo/); assert.match(b.prompt, /#C8102E/);
  assert.equal(buildFreeBrief({ description: '  ' }), null);
});

test('konuya özel fotoğraf yoksa araç fotoğrafları sırayla yedek olarak verilir', async () => {
  const { planJobs } = await import('../services/calendar.mjs');
  const { getCalendar } = await import('../services/calendar.mjs');
  const cal = getCalendar('kale-2027-01');
  const photos = [{ name: 'otobus.jpg', fullPath: '/v/otobus.jpg' }, { name: 'otobus-2.jpg', fullPath: '/v/otobus-2.jpg' }];
  const { jobs } = planJobs(cal, { photos });
  const k06 = jobs.filter(j => j.id === 'k06');
  assert.ok(k06.length && k06.every(j => j.heroImagePath && /otobus/.test(j.heroName)));
  assert.ok(k06[0].warnings.some(w => /genel fotoğraf/.test(w)));
  assert.equal(k06[0].recipe, 'foto-hero');
  const used = new Set(jobs.filter(j => j.heroImagePath).map(j => j.heroName));
  assert.equal(used.size, 2);
  const none = planJobs(cal, { photos: [] }).jobs.filter(j => j.heroImagePath);
  assert.equal(none.length, 0);
});

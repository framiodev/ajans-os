import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.AJANSOS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ajans-plan-'));
const { planFromText, applyEdits } = await import('../services/calendarPlanner.mjs');
const { normalizeCalendar } = await import('../services/calendar.mjs');
const { SEED_RECIPES } = await import('../services/ps/recipes.mjs');
const { researchCalendar, buildResearchPrompt, tagPhoto, aiStatus } = await import('../services/aiPlanner.mjs');
const { db } = await import('../db.mjs');
const ids = SEED_RECIPES.map(r => r.id);
const setKey = (k, v) => db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(k, v);

test('yazıdan takvim: ay, ritim ve temalar kalemlere dağılır; kategoriye göre tarif seçilir', () => {
  const r = planFromText('Mart 2030, haftada 3\nBir mi iki mi?\nsezon kampanyası\ngüven ve tecrübe\nipucu: hazırlık listesi\n14 Mart: Özel gün | Kısa açıklama | Git | düzen=bold-center', { brandId: 'm1', kit: { ctaPhrases: ['A', 'B'] } });
  const cal = normalizeCalendar(r.calendar, ids);
  assert.equal(cal.month, '2030-03');
  assert.equal(cal.items.length, 5);
  assert.ok(cal.items.every(i => i.date.startsWith('2030-03')));
  const by = t => cal.items.find(i => i.copy.title.toLowerCase().includes(t));
  assert.equal(by('bir mi')?.recipe, 'zit-baslik');
  assert.equal(by('bir mi').copy.title2, 'İki mi?');
  assert.equal(by('kampanya').recipe, 'kampanya-fiyat');
  assert.deepEqual(by('kampanya').needs, ['price', 'kampanya']);
  assert.equal(by('güven').recipe, 'editorial-dark');
  assert.equal(by('hazırlık').copy.title, 'Hazırlık listesi');
  const explicit = cal.items.find(i => i.date === '2030-03-14');
  assert.equal(explicit.recipe, 'bold-center'); assert.equal(explicit.copy.cta, 'Git'); assert.equal(explicit.copy.desc, 'Kısa açıklama');
  // haftada 3 => Pzt/Çar/Cum günleri (açık tarihli satır hariç)
  for (const i of cal.items.filter(i => i.date !== '2030-03-14')) assert.ok([1, 3, 5].includes(new Date(i.date + 'T12:00:00Z').getUTCDay()), i.date);
  assert.ok(r.warnings.some(w => /boş gün/.test(w)));
});

test('yazıdan takvim: tek satırda başlık + temalar, yasaklı sözcük uyarısı, boş metin hatası', () => {
  const r = planFromText('Ocak 2031, haftada 2, güven ve tecrübe, çok ucuz fırsat', { kit: { forbidden: ['ucuz'] } });
  assert.equal(r.calendar.items.length, 2);
  assert.ok(r.warnings.some(w => /yasaklı sözcük "ucuz"/.test(w)));
  assert.throws(() => planFromText('   '), /yazın/);
  assert.throws(() => planFromText('Ocak 2031, haftada 2'), /en az bir tema/);
});

test('yazıyla düzenleme: alan, tarih, düzen, ekle, sil ve hatalı komutlar', () => {
  const base = normalizeCalendar(planFromText('Mart 2030, haftada 2\nilk tema\nikinci tema\nüçüncü tema').calendar, ids);
  const r = applyEdits(base, '1: başlık = Yeni başlık\n2: cta = Git\n2: düzen = foto-hero\n3: tarih = 29 Mart\nekle: 20 Mart | Duyuru | Detay | Bak\n9: sil\n1: düzen = yok\n3: foto = hayır', ids);
  assert.equal(r.calendar.items.find(i => i.copy.title === 'Yeni başlık').date.slice(0, 7), '2030-03');
  assert.ok(r.calendar.items.some(i => i.date === '2030-03-29'));
  assert.ok(r.calendar.items.some(i => i.copy.title === 'Duyuru'));
  assert.equal(r.errors.length, 2);
  const del = applyEdits(r.calendar, '1: sil', ids);
  assert.equal(del.calendar.items.length, r.calendar.items.length - 1);
  assert.equal(applyEdits(base, '1: sil\n1: sil\n1: sil', ids).calendar.items.length, base.items.length, 'tümünü silmek reddedilir');
  assert.equal(base.items.length, 3, 'özgün nesne değişmez');
});

const goodReply = {
  research: { summary: 'Özet', findings: ['bulgu'], special_days: [{ date: '2030-03-08', name: 'Özel gün' }], limits: ['sosyal medya girişi gerektiriyor'] },
  calendar: { title: 'AI Takvim', rhythm: 'Haftada 2', pillars: { A: 'Hikâye' }, items: [
    { id: 'a01', date: '2030-03-04', pillar: 'A', recipe: 'foto-hero', formats: ['post'], copy: { title: 'Başlık', desc: 'Açıklama', cta: 'Git' }, photoQuery: 'dağ' },
    { id: 'a02', date: '2030-03-08', pillar: 'A', recipe: 'bold-center', formats: ['post'], copy: { title: 'Ucuz fırsat', cta: 'Al' }, needs: ['kampanya'] }
  ] }
};

test('yapay zekâ modu: istek biçimi (web aracı), pause_turn devamı, kaynaklar ve doğrulama', async () => {
  setKey('claude_api_key', 'sk-test'); setKey('gemini_api_key', '');
  assert.deepEqual(aiStatus(), { claude: true, gemini: false });
  const calls = [];
  const call = async (url, headers, body) => {
    calls.push({ url, headers, body: JSON.parse(JSON.stringify(body)) });
    if (calls.length === 1) return { stop_reason: 'pause_turn', content: [{ type: 'server_tool_use', name: 'web_search', input: { query: 'x' } }], usage: { input_tokens: 10, output_tokens: 5 } };
    return { stop_reason: 'end_turn', usage: { input_tokens: 20, output_tokens: 30, server_tool_use: { web_search_requests: 2 } }, content: [
      { type: 'text', text: 'Araştırıyorum' },
      { type: 'server_tool_use', name: 'web_search', input: {} },
      { type: 'web_search_tool_result', content: [{ type: 'web_search_result', url: 'https://a.test/x', title: 'A' }] },
      { type: 'text', text: JSON.stringify(goodReply), citations: [{ url: 'https://b.test/y', title: 'B' }] }
    ] };
  };
  const r = await researchCalendar({ brand: { name: 'Marka', sector: 'S' }, kit: { forbidden: ['ucuz'], references: [{ handle: 'ornek', role: '' }] }, brief: 'dengeli', month: '2030-03', recipes: SEED_RECIPES, photoSummary: [], brandId: 'm1', knownRecipes: ids, call });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].body.tools[0].type, 'web_search_20250305');
  assert.equal(calls[0].headers['x-api-key'], 'sk-test');
  assert.equal(calls[1].body.messages.at(-1).role, 'assistant', 'pause_turn yanıtı aynen geri gönderilir');
  assert.equal(r.calendar.items.length, 2);
  assert.equal(r.calendar.brandId, 'm1');
  assert.deepEqual(r.research.sources.map(s => s.url).sort(), ['https://a.test/x', 'https://b.test/y']);
  assert.equal(r.research.searches, 2);
  assert.ok(r.warnings.some(w => /ucuz/.test(w)));
  assert.match(buildResearchPrompt({ brand: { name: 'Marka' }, kit: { references: [{ handle: 'ornek' }] }, month: '2030-03', recipes: SEED_RECIPES }), /@ornek[\s\S]*KOPYALAMA/);
});

test('yapay zekâ modu: bozuk yanıt ya da anahtar yokluğu anlaşılır hata verir; geçersiz tarif reddedilir', async () => {
  setKey('claude_api_key', 'sk-test');
  const bad = async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'json yok' }], usage: {} });
  await assert.rejects(researchCalendar({ brand: {}, kit: {}, brief: '', month: '2030-03', recipes: [], brandId: 'm1', knownRecipes: ids, call: bad }), /beklenen biçimde değil/);
  const wrong = async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ calendar: { items: [{ id: 'a', date: '2030-03-01', recipe: 'uydurma', copy: {} }] } }) }], usage: {} });
  await assert.rejects(researchCalendar({ brand: {}, kit: {}, brief: '', month: '2030-03', recipes: [], brandId: 'm1', knownRecipes: ids, call: wrong }), /bilinmeyen tarif/);
  setKey('claude_api_key', ''); setKey('gemini_api_key', '');
  await assert.rejects(researchCalendar({ brand: {}, kit: {}, brief: '', month: '', recipes: [], brandId: 'm1', knownRecipes: ids }), /anahtarı yok/);
});

test('fotoğraf etiketleme: görsel modele gönderim ve çıktı temizliği', async () => {
  const { writePng } = await import('./helpers/png.mjs');
  const f = path.join(process.env.AJANSOS_DATA_DIR, 'p.png');
  writePng(f, 40, 40, () => [10, 20, 30, 255]);
  setKey('claude_api_key', 'sk-test');
  let seen;
  const call = async (url, headers, body) => { seen = body; return { usage: {}, content: [{ type: 'text', text: '{"subject":"dağ yolu","tags":["kar","road","kış"],"has_license_plate":true}' }] }; };
  const r = await tagPhoto(f, { call });
  assert.equal(seen.messages[0].content[0].type, 'image');
  assert.deepEqual(r.tags.tags, ['kar', 'road', 'kış']);
  assert.equal(r.tags.hasPlate, true);
  setKey('claude_api_key', '');
  assert.equal((await tagPhoto(f, { call })).ok, false);
});

test('referanslı sahne üretimi: düzenleme prompt\'u açıyı değiştirir, istek biçimi doğru, görsel kaydedilir', async () => {
  const { buildEditPrompt, generateWithGemini, saveGenerated } = await import('../services/sceneEdit.mjs');
  const { writePng } = await import('./helpers/png.mjs');
  const pr = buildEditPrompt({ description: 'Uludağ kış', angle: 'side', light: 'golden', motion: 'driving', format: 'story', recipe: 'foto-hero' });
  assert.match(pr, /Do not reuse the reference photo's camera angle/);
  assert.match(pr, /clean side profile/); assert.match(pr, /golden-hour/); assert.match(pr, /deep fresh snow/); assert.match(pr, /plate must be blurred/); assert.match(pr, /9:16/);
  const f = path.join(process.env.AJANSOS_DATA_DIR, 'ref.png');
  writePng(f, 40, 40, () => [200, 10, 10, 255]);
  setKey('gemini_api_key', 'g-test');
  const calls = [];
  const out = Buffer.from('PNGDATA').toString('base64');
  const call = async (url, headers, body) => { calls.push({ url, headers, body }); return { usageMetadata: {}, candidates: [{ content: { parts: [{ text: 'tamam' }, { inlineData: { mimeType: 'image/png', data: out } }] } }] }; };
  const r = await generateWithGemini({ imagePath: f, prompt: pr, format: 'post', call });
  assert.match(calls[0].url, /gemini-2\.5-flash-image:generateContent/);
  assert.equal(calls[0].headers['x-goog-api-key'], 'g-test');
  assert.ok(calls[0].body.contents[0].parts.some(p => p.inline_data?.data));
  assert.equal(r.buffer.toString(), 'PNGDATA');
  const dir = path.join(process.env.AJANSOS_DATA_DIR, 'v'); 
  const sv = saveGenerated(dir, { itemId: 'a01', format: 'post', buffer: r.buffer, mime: r.mime });
  assert.match(sv.name, /^a01-post-sahne-.*\.png$/); assert.ok(fs.existsSync(sv.fullPath));
  // imageConfig reddedilirse metinle oran isteyerek yeniden dener
  let n = 0;
  const flaky = async (u, h, body) => { n++; if (n === 1) throw new Error('400 Unknown name "imageConfig"'); return call(u, h, body); };
  await generateWithGemini({ imagePath: f, prompt: pr, call: flaky });
  assert.equal(n, 2);
  // görsel yoksa nedenini söyler
  const refuse = async () => ({ candidates: [{ finishReason: 'SAFETY', content: { parts: [{ text: 'olmaz' }] } }] });
  await assert.rejects(generateWithGemini({ imagePath: f, prompt: pr, call: refuse }), /görsel döndürmedi \(SAFETY\)/);
  setKey('gemini_api_key', '');
});

// Yapay zekâ modu: araştırma yapan takvim planlayıcısı ve fotoğraf etiketleyici.
// Anahtar uygulamanın ayarlarından (claude_api_key / gemini_api_key) okunur; sohbete yazılmaz. Anahtar yoksa bu mod kapalıdır.
// Claude yolu resmî dokümana göre kuruldu (web_search_20250305 sunucu aracı). Gemini yolu (google_search) canlı doğrulanmadı.
import { extractJson, postJson, getSetting, getModel, logCost } from './aiProvider.mjs';
import { normalizeCalendar } from './calendar.mjs';
import { jpegForVision } from './imageInsights.mjs';

export const aiStatus = () => ({ claude: !!getSetting('claude_api_key'), gemini: !!getSetting('gemini_api_key') });

const clip = (v, n) => String(v ?? '').slice(0, n);

export function buildResearchPrompt({ brand = {}, kit = {}, brief = '', month = '', recipes = [], photoSummary = [] }) {
  const refs = (kit.references || []).map(r => `@${r.handle}${r.role ? ` (${r.role})` : ''}`).join(', ') || 'yok';
  return `Sen kıdemli bir sosyal medya içerik stratejistisin. Aşağıdaki marka için ${month || 'önümüzdeki ay'} içerik takvimi hazırla.
ÖNCE web aramasıyla araştır, SONRA takvimi yaz.

MARKA
- Ad: ${clip(brand.name, 80)}
- Sektör: ${clip(brand.sector, 80)}
- Web: ${clip(brand.website || kit.contact?.web, 120) || 'yok'}
- Ton: ${clip(kit.tone || brand.tone, 300) || 'belirtilmedi'}
- Yasaklı sözcükler: ${(kit.forbidden || []).join(', ') || 'yok'}
- CTA ifadeleri: ${(kit.ctaPhrases || []).join(', ') || 'serbest'}
- Referans hesaplar: ${refs}
- Elindeki fotoğraflar (özet): ${photoSummary.length ? photoSummary.join('; ') : 'bilgi yok'}
KULLANICI İSTEĞİ
${clip(brief, 2000) || '(belirtilmedi: sektöre uygun dengeli bir ay planla)'}

ARAŞTIRMA GÖREVLERİ
1. Markanın web sitesini ve herkese açık sayfalarını incele; ürün/hizmetleri ve sesini anla. Giriş gerektiren sayfalara erişemezsen bunu "limits" alanına yaz.
2. Referans hesapların ve sektörün herkese açık içerik yapısından (konu türleri, ritim, etkileşim kurguları) ilham al. Metinlerini, sloganlarını, görsellerini KOPYALAMA; yalnızca yapıdan öğren.
3. Ay içindeki resmî tatil, özel gün ve sektörle ilgili tarihleri belirle (ülkeyi marka bilgisinden çıkar).
4. Kaynağını bulamadığın istatistik, fiyat, kampanya ya da iddia yazma. Fiyat, kampanya ve izin gerektiren içerikler için "needs" alanına ["price","kampanya","izin"] değerlerinden uygun olanı koy.

ÇIKTI: Yalnızca geçerli JSON (başka metin yok):
{
 "research": { "summary": "3-5 cümle", "findings": ["..."], "special_days": [{"date":"YYYY-AA-GG","name":"..."}], "limits": ["erişilemeyenler"] },
 "calendar": {
  "title": "...", "rhythm": "...", "pillars": {"A":"..."},
  "items": [ { "id":"a01", "date":"YYYY-AA-GG", "pillar":"A", "recipe":"<aşağıdaki düzenlerden biri>", "formats":["post","story"],
     "copy": {"eyebrow":"","title":"","title2":"","desc":"","cta":""},
     "photoQuery":"fotoğrafta aranacak konu sözcükleri (isteğe bağlı)", "scene":"İNGİLİZCE sahne tarifi (yalnızca yapay zekâ görseli gerekirse)", "needs":[] } ]
 }
}
KURALLAR: Türkçe yaz. Başlık en fazla 60, açıklama en fazla 140, CTA en fazla 28 karakter. Aynı düzen üst üste gelmesin. Tarihler ${month || 'seçilen ay'} içinde olsun. En fazla 31 kalem. Ritmi kullanıcı isteğine göre kur.
DÜZENLER:
${recipes.map(r => `- ${r.id}: ${clip(r.description || r.name, 140)}`).join('\n')}`;
}

function claudeText(data) {
  const blocks = data.content || [];
  const lastTool = blocks.map(b => b.type).lastIndexOf('web_search_tool_result');
  const text = blocks.slice(lastTool + 1).filter(b => b.type === 'text').map(b => b.text).join('');
  const sources = new Map();
  for (const b of blocks) {
    if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) for (const r of b.content) if (r.url) sources.set(r.url, r.title || r.url);
    for (const c of b.citations || []) if (c.url) sources.set(c.url, c.title || c.url);
  }
  return { text, sources: [...sources].map(([url, title]) => ({ url, title: clip(title, 120) })).slice(0, 20) };
}

async function viaClaude(prompt, brandId, { call = postJson } = {}) {
  const key = getSetting('claude_api_key'); if (!key) return null;
  const model = getModel('claude_model', 'claude-sonnet-5-5');
  const headers = { 'x-api-key': key, 'anthropic-version': '2023-06-01' };
  const messages = [{ role: 'user', content: prompt }];
  let data, searches = 0, inT = 0, outT = 0;
  for (let turn = 0; turn < 4; turn++) {
    data = await call('https://api.anthropic.com/v1/messages', headers, { model, max_tokens: 12000, tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 6 }], messages }, { timeoutMs: 240000, retries: 0 });
    inT += data.usage?.input_tokens || 0; outT += data.usage?.output_tokens || 0; searches += data.usage?.server_tool_use?.web_search_requests || 0;
    if (data.stop_reason !== 'pause_turn') break;
    messages.push({ role: 'assistant', content: data.content }); // doküman: pause_turn'de yanıt aynen geri gönderilir
  }
  logCost({ provider: 'anthropic', model, input: inT, output: outT, purpose: 'calendar-research', brandId });
  if (data.stop_reason === 'max_tokens') throw new Error('yanıt kesildi (max_tokens)');
  return { provider: 'claude', model, searches, ...claudeText(data) };
}

async function viaGemini(prompt, brandId, { call = postJson } = {}) {
  const key = getSetting('gemini_api_key'); if (!key) return null;
  const model = getModel('gemini_model', 'gemini-2.5-flash');
  const data = await call(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { 'x-goog-api-key': key },
    { contents: [{ parts: [{ text: prompt }] }], tools: [{ google_search: {} }], generationConfig: { maxOutputTokens: 12000 } }, { timeoutMs: 240000, retries: 0 });
  logCost({ provider: 'google', model, input: data.usageMetadata?.promptTokenCount, output: data.usageMetadata?.candidatesTokenCount, purpose: 'calendar-research', brandId });
  const cand = data.candidates?.[0];
  if (cand?.finishReason === 'MAX_TOKENS') throw new Error('yanıt kesildi (MAX_TOKENS)');
  const text = (cand?.content?.parts || []).map(p => p.text || '').join('');
  const sources = (cand?.groundingMetadata?.groundingChunks || []).map(c => c.web).filter(w => w?.uri).map(w => ({ url: w.uri, title: clip(w.title || w.uri, 120) })).slice(0, 20);
  return { provider: 'gemini', model, searches: cand?.groundingMetadata?.webSearchQueries?.length || 0, text, sources };
}

// Dönüş: { calendar (normalize edilmiş), research, provider, model, warnings }
export async function researchCalendar({ brand, kit, brief, month, recipes, photoSummary, brandId, knownRecipes, call }) {
  const prompt = buildResearchPrompt({ brand, kit, brief, month, recipes, photoSummary });
  const failures = [];
  for (const run of [viaClaude, viaGemini]) {
    let r;
    try { r = await run(prompt, brandId, { call }); } catch (e) { failures.push(`${run === viaClaude ? 'Claude' : 'Gemini'}: ${e.message}`); continue; }
    if (!r) continue;
    const parsed = extractJson(r.text);
    if (!parsed?.calendar) { failures.push(`${r.provider}: yanıt beklenen biçimde değil`); continue; }
    try {
      const cal = normalizeCalendar({ ...parsed.calendar, id: parsed.calendar.id || `${brandId || 'takvim'}-${month || 'ay'}`, brandId, month }, knownRecipes);
      const rs = parsed.research || {};
      const arr = (v, n) => (Array.isArray(v) ? v.map(x => clip(typeof x === 'string' ? x : JSON.stringify(x), 240)).slice(0, n) : []);
      const warnings = [];
      for (const it of cal.items) {
        const t = String(Object.values(it.copy).join(' ')).toLocaleLowerCase('tr');
        for (const f of kit.forbidden || []) if (f && t.includes(String(f).toLocaleLowerCase('tr'))) warnings.push(`${it.id}: yasaklı sözcük "${f}" geçiyor.`);
        if (month && !it.date.startsWith(month)) warnings.push(`${it.id}: tarih ${month} dışında (${it.date}).`);
      }
      return {
        calendar: cal, provider: r.provider, model: r.model, warnings, failures,
        research: { summary: clip(rs.summary, 800), findings: arr(rs.findings, 8), specialDays: Array.isArray(rs.special_days) ? rs.special_days.slice(0, 15).map(d => ({ date: clip(d?.date, 10), name: clip(d?.name, 80) })) : [], limits: arr(rs.limits, 6), sources: r.sources, searches: r.searches }
      };
    } catch (e) { failures.push(`${r.provider}: ${e.message}`); }
  }
  const e = new Error(failures.length ? `Yapay zekâ takvimi üretilemedi — ${failures.join('; ')}` : 'Yapay zekâ anahtarı yok. Ayarlar > Claude ya da Gemini anahtarı girin.');
  e.status = failures.length ? 502 : 400; throw e;
}

// ---- Fotoğraf içeriği etiketleme (görsel model) ----
const TAG_PROMPT = `Bu fotoğrafı sosyal medya tasarımında kullanılacak bir varlık olarak etiketle. Yalnızca JSON döndür:
{"subject":"ana nesne/konu (kısa)","tags":["en fazla 12 kısa etiket; Türkçe ve İngilizce karışık olabilir: nesne, mekân, mevsim, hava, gün saati, renk, atmosfer"],"has_text_or_logo":true|false,"has_license_plate":true|false,"people_close_up":true|false}
Emin olmadığın şeyi yazma.`;

export async function tagPhoto(file, { call = postJson } = {}) {
  const img = jpegForVision(file);
  if (!img) return { ok: false, reason: 'Görsel okunamadı ya da çok büyük' };
  const cKey = getSetting('claude_api_key'), gKey = getSetting('gemini_api_key');
  let text = '';
  if (cKey) {
    const model = getModel('claude_vision_model', getModel('claude_model', 'claude-sonnet-5-5'));
    const d = await call('https://api.anthropic.com/v1/messages', { 'x-api-key': cKey, 'anthropic-version': '2023-06-01' },
      { model, max_tokens: 600, messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: img.mime, data: img.data } }, { type: 'text', text: TAG_PROMPT }] }] }, { timeoutMs: 60000, retries: 1 });
    logCost({ provider: 'anthropic', model, input: d.usage?.input_tokens, output: d.usage?.output_tokens, purpose: 'photo-tag', brandId: '' });
    text = (d.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  } else if (gKey) {
    const model = getModel('gemini_model', 'gemini-2.5-flash');
    const d = await call(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { 'x-goog-api-key': gKey },
      { contents: [{ parts: [{ inline_data: { mime_type: img.mime, data: img.data } }, { text: TAG_PROMPT }] }], generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 600 } }, { timeoutMs: 60000, retries: 1 });
    logCost({ provider: 'google', model, input: d.usageMetadata?.promptTokenCount, output: d.usageMetadata?.candidatesTokenCount, purpose: 'photo-tag', brandId: '' });
    text = d.candidates?.[0]?.content?.parts?.[0]?.text || '';
  } else return { ok: false, reason: 'Yapay zekâ anahtarı yok' };
  const j = extractJson(text);
  if (!j) return { ok: false, reason: 'Yanıt çözümlenemedi' };
  return { ok: true, tags: { subject: clip(j.subject, 80), tags: (Array.isArray(j.tags) ? j.tags : []).map(t => clip(t, 30)).filter(Boolean).slice(0, 12), hasTextOrLogo: !!j.has_text_or_logo, hasPlate: !!j.has_license_plate, peopleCloseUp: !!j.people_close_up } };
}


// ---- Sahne yönetmeni: Türkçe isteği, görsel üretim modeli için sinematografik İngilizce prompt'a çevirir ----
export async function directScene({ description, format = 'post', zone, withVehicle, kit = {}, call = postJson }) {
  const cKey = getSetting('claude_api_key'), gKey = getSetting('gemini_api_key');
  if (!cKey && !gKey) return null;
  const prompt = `You are a commercial photographer and art director writing a prompt for an image-generation model (Adobe Firefly).
Client request (Turkish): """${clip(description, 500)}"""
Format: ${format}. Text will be overlaid in this area, keep it calm and empty: ${zone}.
${withVehicle ? 'A real reference photo of the main subject will be attached; describe how to place it in the scene.' : 'Scenery only, no vehicles unless asked. If the request implies a vehicle will be added later, leave a clear flat foreground area for it.'}
${kit.tone ? 'Brand mood: ' + clip(kit.tone, 120) : ''}
Rules: write ONE English paragraph of at most 120 words. Be concrete and visual: real-world location look (if a place is named, describe what it really looks like), season and weather made unmistakable (use positive descriptions of what is visible, e.g. snow cover on every surface, rather than negations), time of day and light quality, lens and camera height, foreground/midground/background, color palette. Never include text, logos, watermarks, license plates, power lines. Do not repeat the client's sentence.
Return only JSON: {"prompt":"...","notes":["short Turkish tip, max 2"]}`;
  let text = '';
  if (cKey) {
    const model = getModel('claude_model', 'claude-sonnet-5-5');
    const d = await call('https://api.anthropic.com/v1/messages', { 'x-api-key': cKey, 'anthropic-version': '2023-06-01' }, { model, max_tokens: 700, messages: [{ role: 'user', content: prompt }] }, { timeoutMs: 60000, retries: 1 });
    logCost({ provider: 'anthropic', model, input: d.usage?.input_tokens, output: d.usage?.output_tokens, purpose: 'scene-director', brandId: '' });
    text = (d.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  } else {
    const model = getModel('gemini_model', 'gemini-2.5-flash');
    const d = await call(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { 'x-goog-api-key': gKey }, { contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 700 } }, { timeoutMs: 60000, retries: 1 });
    logCost({ provider: 'google', model, input: d.usageMetadata?.promptTokenCount, output: d.usageMetadata?.candidatesTokenCount, purpose: 'scene-director', brandId: '' });
    text = d.candidates?.[0]?.content?.parts?.[0]?.text || '';
  }
  const j = extractJson(text);
  if (!j?.prompt || typeof j.prompt !== 'string') return null;
  return { prompt: clip(j.prompt, 1200), notes: (Array.isArray(j.notes) ? j.notes : []).map(n => clip(n, 160)).slice(0, 2) };
}

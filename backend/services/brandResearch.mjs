import { extractJson, getModel, getSetting, logCost, postJson } from './aiProvider.mjs';

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const hex = (v, fb) => (HEX_RE.test(String(v || '').trim()) ? String(v).trim().toUpperCase() : fb);
const str = (v, n = 200) => String(v ?? '').trim().slice(0, n);

function matchInstalledFont(suggested, installedFonts = []) {
  if (!suggested || !installedFonts.length) return null;
  const target = suggested.toLowerCase().replace(/[^a-z0-9]/g, '');
  const exact = installedFonts.find(f => String(f.family || f).toLowerCase().replace(/[^a-z0-9]/g, '') === target);
  if (exact) return exact.family || exact;
  const partial = installedFonts.find(f => String(f.family || f).toLowerCase().replace(/[^a-z0-9]/g, '').includes(target));
  return partial ? (partial.family || partial) : null;
}

export function validateResearch(raw, { name, sector, installedFonts = [] } = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const headingFont = str(raw.fonts?.heading || raw.font_family || 'Montserrat', 60) || 'Montserrat';
  const bodyFont = str(raw.fonts?.body || 'Inter', 60) || 'Inter';
  const matchedHeading = matchInstalledFont(headingFont, installedFonts);
  const matchedBody = matchInstalledFont(bodyFont, installedFonts);

  const colors = {
    primary: hex(raw.colors?.primary || raw.primary_color, '#111827'),
    secondary: hex(raw.colors?.secondary || raw.secondary_color, '#1F2937'),
    accent: hex(raw.colors?.accent || raw.accent_color, '#E11D48')
  };

  const contentPillars = Array.isArray(raw.contentPillars)
    ? raw.contentPillars.slice(0, 6).map(p => ({
        name: str(p?.name, 80),
        description: str(p?.description, 220),
        ratio: Math.max(5, Math.min(80, Math.round(Number(p?.ratio) || 25)))
      })).filter(p => p.name)
    : [];

  const competitorInsights = Array.isArray(raw.competitorInsights)
    ? raw.competitorInsights.slice(0, 5).map(c => ({
        name: str(c?.name, 80),
        strength: str(c?.strength, 180),
        visualStyle: str(c?.visualStyle, 180)
      })).filter(c => c.name)
    : [];

  const designConcepts = Array.isArray(raw.designConcepts)
    ? raw.designConcepts.slice(0, 4).map(d => ({
        title: str(d?.title, 90),
        style: str(d?.style, 140),
        recipeId: str(d?.recipeId || 'editorial-dark', 40),
        mood: str(d?.mood, 120),
        hook: str(d?.hook, 160)
      })).filter(d => d.title)
    : [];

  const forbiddenWords = Array.isArray(raw.forbiddenWords)
    ? raw.forbiddenWords.slice(0, 12).map(w => str(w, 40)).filter(Boolean)
    : [];

  const resolvedSector = str(raw.sector || sector || 'Genel', 80);
  const resolvedTone = str(raw.tone || 'Özgüvenli, modern ve net', 120);
  const targetAudience = str(raw.targetAudience || 'Dijital odaklı modern tüketiciler', 240);
  const summary = str(raw.summary || `${name} için marka araştırması tamamlandı.`, 600);

  const guidelinesMd = str(raw.guidelinesMd, 4000) || [
    `# ${name} — Marka & Tasarım Rehberi`,
    `- **Sektör:** ${resolvedSector}`,
    `- **Hedef Kitle:** ${targetAudience}`,
    `- **Ses Tonu:** ${resolvedTone}`,
    `- **Renk Paleti:** Ana ${colors.primary}, İkincil ${colors.secondary}, Vurgu ${colors.accent}`,
    `- **Tipografi:** Başlık ${headingFont}, Gövde ${bodyFont}`,
    forbiddenWords.length ? `- **Yasaklı Sözcükler:** ${forbiddenWords.join(', ')}` : '',
    contentPillars.length ? `\n## İçerik Sütunları\n${contentPillars.map(p => `- **${p.name} (%${p.ratio}):** ${p.description}`).join('\n')}` : ''
  ].filter(Boolean).join('\n');

  return {
    name: str(name, 80),
    sector: resolvedSector,
    summary,
    targetAudience,
    tone: resolvedTone,
    colors,
    fonts: {
      heading: headingFont,
      body: bodyFont,
      rationale: str(raw.fonts?.rationale, 240),
      matchedInstalled: [matchedHeading, matchedBody].filter(Boolean)
    },
    forbiddenWords,
    contentPillars,
    competitorInsights,
    designConcepts,
    guidelinesMd
  };
}

function buildOfflineResearch({ name, sector, referenceAccounts = [], installedFonts = [], reason = '' }) {
  const s = sector || 'Dijital Marka';
  const base = validateResearch({
    sector: s,
    summary: `${name} (${s}) için çevrimdışı başlangıç marka profili oluşturuldu. Canlı web araştırması ve rakip analizi için Ayarlar'dan Gemini veya Claude API anahtarı girin.${reason ? ` (${reason})` : ''}`,
    targetAudience: `${s} alanında kalite, güven ve modern deneyim arayan 22-45 yaş arası kullanıcılar`,
    tone: 'Net, iddialı, ajans kalitesinde ve güven veren',
    colors: { primary: '#0F172A', secondary: '#1E293B', accent: '#E11D48' },
    fonts: {
      heading: 'Montserrat',
      body: 'Inter',
      rationale: 'Yüksek kontrastlı geometrik başlıklar ve mobilde yüksek okunabilirlik sağlayan gövde fontu.'
    },
    forbiddenWords: ['ucuz', 'en iyi', 'şok', 'kaçırma'],
    contentPillars: [
      { name: 'Marka Hikayesi & Otorite', description: 'Markanın farkını, üretim kalitesini ve vizyonunu anlatan editoryal gönderiler.', ratio: 35 },
      { name: 'Ürün / Hizmet Vitrini', description: 'Yüksek estetikli sahne ve fayda odaklı hero tasarımlar.', ratio: 35 },
      { name: 'Sosyal Kanıt & Deneyim', description: 'Müşteri deneyimleri, kamera arkası ve güven inşası.', ratio: 30 }
    ],
    competitorInsights: (referenceAccounts.length ? referenceAccounts : ['Sektör Lideri A', 'Global Referans B']).map(acc => ({
      name: acc,
      strength: 'Tutarlı tipografi hiyerarşisi ve sade kompozisyon',
      visualStyle: 'Koyu/kontrastlı zemin, güçlü tek başlık, geniş negatif alan'
    })),
    designConcepts: [
      { title: 'Editoryal Koyu Vitrin', style: 'Sinematik fotoğraf + derin gradyan + büyük tipografi', recipeId: 'editorial-dark', mood: 'Premium & Sinematik', hook: 'İlk 1 saniyede dikkat çeken tek güçlü başlık' },
      { title: 'Hero Sahne Odaklı', style: 'Tam ekran atmosferik görsel + alt cam kart', recipeId: 'foto-hero', mood: 'Modern & Dinamik', hook: 'Ürünü/hizmeti gerçek ortamında parlatan kompozisyon' },
      { title: 'Zıt Başlık Kampanya', style: 'Üst-alt güçlü tipografi dengesi ve net CTA', recipeId: 'zit-baslik', mood: 'Dönüşüm Odaklı', hook: 'Kampanya ve duyurularda net hiyerarşi' }
    ]
  }, { name, sector: s, installedFonts });

  return { mode: 'offline', sources: [], ...base };
}

function extractGeminiSources(data) {
  const chunks = data?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  return chunks
    .map(c => ({ title: str(c?.web?.title, 120), url: str(c?.web?.uri, 300) }))
    .filter(s => s.url)
    .slice(0, 8);
}

export async function researchBrand({ name, sector = '', website = '', referenceAccounts = [], installedFonts = [] }) {
  const cleanName = str(name, 100);
  if (!cleanName) throw new Error('Marka adı gerekli.');

  const refs = Array.isArray(referenceAccounts)
    ? referenceAccounts.map(r => str(r, 80)).filter(Boolean)
    : String(referenceAccounts || '').split(/[,\n]+/).map(r => r.trim()).filter(Boolean);

  const claudeKey = getSetting('claude_api_key');
  const geminiKey = getSetting('gemini_api_key');

  const prompt = `Sen üst düzey bir kreatif reklam ajansının Strateji Direktörü ve Sanat Yönetmenisin.
Aşağıdaki marka için kapsamlı bir marka, sektör, rakip ve tasarım dili araştırması yap. Canva şablonu gibi değil, gerçek bir reklam ajansı ve kıdemli grafik tasarımcı gözüyle öneri üret.

Marka Adı: ${cleanName}
Sektör (verildiyse): ${sector || 'Araştırıp tespit et'}
Web Sitesi: ${website || 'Belirtilmedi'}
Kullanıcının Verdiği Referans Hesaplar: ${refs.length ? refs.join(', ') : 'Sektördeki en iyi 3 yerel/global referans hesabı sen belirle'}
${installedFonts.length ? `Photoshop'ta Yüklü Örnek Fontlar: ${installedFonts.slice(0, 40).map(f => f.family || f).join(', ')}` : ''}

Sadece geçerli JSON döndür:
{
  "sector": "Net sektör adı",
  "summary": "2-3 cümlelik marka konumlandırma ve strateji özeti",
  "targetAudience": "Hedef kitle profili",
  "tone": "Ses tonu (ör. Özgüvenli, editoryal, samimi ama seçkin)",
  "colors": { "primary": "#HEX", "secondary": "#HEX", "accent": "#HEX" },
  "fonts": { "heading": "Başlık font ailesi", "body": "Gövde font ailesi", "rationale": "Neden bu fontlar seçildi" },
  "forbiddenWords": ["klişe1", "klişe2"],
  "contentPillars": [
    { "name": "Sütun adı", "description": "Kısa açıklama", "ratio": 35 }
  ],
  "competitorInsights": [
    { "name": "Rakip veya Referans Hesap", "strength": "Güçlü yanı", "visualStyle": "Görsel/tipografi dili" }
  ],
  "designConcepts": [
    { "title": "Konsept adı", "style": "Görsel yaklaşım", "recipeId": "editorial-dark | foto-hero | zit-baslik | sehir-vurgu | kampanya-fiyat | editoryal-acik | bold-center | color-block", "mood": "Atmosfer", "hook": "Kanca fikir" }
  ]
}
Türkçe yaz. Uydurma istatistik verme; gerçek sektör dinamiklerine ve görsel tasarım ilkelerine dayan.`;

  const failures = [];

  if (geminiKey) {
    const model = getModel('gemini_model', 'gemini-2.5-flash');
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    try {
      const data = await postJson(url, { 'x-goog-api-key': geminiKey }, {
        contents: [{ parts: [{ text: prompt }] }],
        tools: [{ google_search: {} }],
        generationConfig: { maxOutputTokens: 8000 }
      });
      logCost({ provider: 'google', model, input: data.usageMetadata?.promptTokenCount, output: data.usageMetadata?.candidatesTokenCount, purpose: 'brand_research' });
      const text = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('\n');
      const parsed = validateResearch(extractJson(text), { name: cleanName, sector, installedFonts });
      if (!parsed) throw new Error('yanıt şemaya uymuyor');
      return { mode: 'gemini_search', sources: extractGeminiSources(data), ...parsed };
    } catch (err) {
      failures.push(`Gemini Search: ${err.message}`);
      try {
        const data = await postJson(url, { 'x-goog-api-key': geminiKey }, {
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 8000 }
        });
        logCost({ provider: 'google', model, input: data.usageMetadata?.promptTokenCount, output: data.usageMetadata?.candidatesTokenCount, purpose: 'brand_research_std' });
        const text = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('\n');
        const parsed = validateResearch(extractJson(text), { name: cleanName, sector, installedFonts });
        if (!parsed) throw new Error('yanıt şemaya uymuyor');
        return { mode: 'gemini', sources: [], ...parsed };
      } catch (err2) {
        failures.push(`Gemini: ${err2.message}`);
      }
    }
  }

  if (claudeKey) {
    const model = getModel('claude_model', 'claude-sonnet-5-5');
    try {
      const data = await postJson(
        'https://api.anthropic.com/v1/messages',
        { 'x-api-key': claudeKey, 'anthropic-version': '2023-06-01' },
        {
          model,
          max_tokens: 8000,
          tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3 }],
          messages: [{ role: 'user', content: prompt }]
        }
      );
      logCost({ provider: 'anthropic', model, input: data.usage?.input_tokens, output: data.usage?.output_tokens, purpose: 'brand_research' });
      const text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n');
      const parsed = validateResearch(extractJson(text), { name: cleanName, sector, installedFonts });
      if (!parsed) throw new Error('yanıt şemaya uymuyor');
      return { mode: 'claude_search', sources: [], ...parsed };
    } catch (err) {
      failures.push(`Claude: ${err.message}`);
    }
  }

  return { ...buildOfflineResearch({ name: cleanName, sector, referenceAccounts: refs, installedFonts, reason: failures.join('; ') }), failures };
}

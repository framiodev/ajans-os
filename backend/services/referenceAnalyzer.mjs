import fs from 'node:fs/promises';
import { extractJson, getModel, getSetting, logCost, postJson } from './aiProvider.mjs';

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const hex = (v, fb) => (HEX_RE.test(String(v || '').trim()) ? String(v).trim().toUpperCase() : fb);
const str = (v, n = 200) => String(v ?? '').trim().slice(0, n);
const clamp = (n, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, Math.round(Number(n) || 0)));

const VALID_BASE_RECIPES = ['editorial-dark', 'foto-hero', 'zit-baslik', 'sehir-vurgu', 'kampanya-fiyat', 'editoryal-acik', 'bold-center', 'color-block'];

export function validateReferenceAnalysis(raw, { label = 'Referans Stil' } = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const baseRecipeId = VALID_BASE_RECIPES.includes(raw.baseRecipeId) ? raw.baseRecipeId : 'editorial-dark';
  const palette = {
    bg: hex(raw.palette?.bg, '#0B0F19'),
    surface: hex(raw.palette?.surface, '#161E2E'),
    text: hex(raw.palette?.text, '#F8FAFC'),
    accent: hex(raw.palette?.accent, '#E11D48')
  };
  const typography = {
    headingWeight: ['Regular', 'Medium', 'SemiBold', 'Bold', 'ExtraBold', 'Black'].includes(raw.typography?.headingWeight) ? raw.typography.headingWeight : 'ExtraBold',
    alignment: ['left', 'center', 'right'].includes(raw.typography?.alignment) ? raw.typography.alignment : 'left',
    uppercaseHeading: Boolean(raw.typography?.uppercaseHeading),
    tracking: clamp(raw.typography?.tracking ?? -20, -60, 120),
    suggestedFont: str(raw.typography?.suggestedFont || 'Montserrat', 60)
  };
  const effects = {
    vignette: raw.effects?.vignette !== false,
    grain: Boolean(raw.effects?.grain ?? true),
    gradientOverlay: raw.effects?.gradientOverlay !== false,
    glassCard: Boolean(raw.effects?.glassCard),
    dropShadow: raw.effects?.dropShadow !== false,
    colorGrade: ['cinematic', 'warm', 'cool', 'high-contrast', 'clean', 'none'].includes(raw.effects?.colorGrade) ? raw.effects.colorGrade : 'cinematic'
  };

  return {
    styleName: str(raw.styleName || label, 80),
    mood: str(raw.mood || 'Editoryal & Yüksek Kontrastlı', 120),
    baseRecipeId,
    palette,
    typography,
    effects,
    layoutNotes: str(raw.layoutNotes || 'Güçlü görsel odak, net tipografi hiyerarşisi ve kontrollü negatif alan.', 500),
    doList: Array.isArray(raw.doList) ? raw.doList.slice(0, 5).map(x => str(x, 120)).filter(Boolean) : [],
    dontList: Array.isArray(raw.dontList) ? raw.dontList.slice(0, 5).map(x => str(x, 120)).filter(Boolean) : []
  };
}

export async function analyzeReference({ imagePath, imageBase64, mimeType = 'image/png', brand, notes = '', accountHandle = '' }) {
  const geminiKey = getSetting('gemini_api_key');
  let b64 = imageBase64 || '';
  if (!b64 && imagePath) {
    const buf = await fs.readFile(imagePath);
    b64 = buf.toString('base64');
  }
  if (!b64) throw new Error('Referans görseli gerekli.');

  if (!geminiKey) {
    return {
      mode: 'offline',
      ...validateReferenceAnalysis({
        styleName: accountHandle ? `${accountHandle} Stili` : 'Editoryal Referans (Çevrimdışı)',
        mood: 'Sinematik, kontrastlı, ajans kalitesi',
        baseRecipeId: 'foto-hero',
        palette: {
          bg: brand?.primary_color || '#0B0F19',
          surface: brand?.secondary_color || '#161E2E',
          text: '#F8FAFC',
          accent: brand?.accent_color || '#E11D48'
        },
        typography: { headingWeight: 'ExtraBold', alignment: 'left', uppercaseHeading: false, tracking: -20, suggestedFont: brand?.font_family || 'Montserrat' },
        effects: { vignette: true, grain: true, gradientOverlay: true, glassCard: false, dropShadow: true, colorGrade: 'cinematic' },
        layoutNotes: 'Canlı görsel stil analizi için Ayarlar ekranından Gemini API anahtarı girin. Varsayılan ajans sinematik şablonu uygulandı.',
        doList: ['Tek güçlü ana mesaj', 'Yüksek okunabilirlikli gradyan örtü', 'Tutarlı kenar boşlukları'],
        dontList: ['Kalabalık metin blokları', 'Düşük kontrastlı ince fontlar']
      })
    };
  }

  const model = getModel('gemini_model', 'gemini-2.5-flash');
  const prompt = `Sen kıdemli bir Sanat Yönetmenisin. Ekteki referans reklam / sosyal medya tasarımını (${accountHandle ? `Hesap: ${accountHandle}, ` : ''}Marka bağlamı: ${brand?.name || 'Genel'}) teknik olarak çözümle.
Kullanıcı notu: ${notes || 'Yok'}

Sadece geçerli JSON döndür:
{
  "styleName": "Bu görsel dilin kısa adı (ör. Sinematik Koyu Editoryal)",
  "mood": "Atmosfer ve his (ör. Lüks, minimal, yüksek kontrastlı)",
  "baseRecipeId": "editorial-dark | foto-hero | zit-baslik | sehir-vurgu | kampanya-fiyat | editoryal-acik | bold-center | color-block",
  "palette": { "bg": "#HEX", "surface": "#HEX", "text": "#HEX", "accent": "#HEX" },
  "typography": { "headingWeight": "Bold | ExtraBold | Black | SemiBold | Medium | Regular", "alignment": "left | center | right", "uppercaseHeading": false, "tracking": -20, "suggestedFont": "Font adı" },
  "effects": { "vignette": true, "grain": true, "gradientOverlay": true, "glassCard": false, "dropShadow": true, "colorGrade": "cinematic | warm | cool | high-contrast | clean | none" },
  "layoutNotes": "2-3 cümlelik Türkçe kompozisyon ve Photoshop uygulama notu",
  "doList": ["Bu stilde mutlaka yapılacak 3 şey"],
  "dontList": ["Bu stilde kaçınılacak 3 şey"]
}`;

  const data = await postJson(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    { 'x-goog-api-key': geminiKey },
    {
      contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mimeType, data: b64 } }] }],
      generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 4000 }
    }
  );
  logCost({ provider: 'google', model, input: data.usageMetadata?.promptTokenCount, output: data.usageMetadata?.candidatesTokenCount, purpose: 'reference_analyze', brandId: brand?.id });
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  const parsed = validateReferenceAnalysis(extractJson(text), { label: accountHandle || 'Referans Stil' });
  if (!parsed) throw new Error('Referans analiz yanıtı şemaya uymuyor.');
  return { mode: 'gemini_vision', ...parsed };
}

export async function compareWithReference({ outputPngPath, referencePngPath, referenceBase64, brand }) {
  const geminiKey = getSetting('gemini_api_key');
  if (!geminiKey) {
    return {
      mode: 'no_vision_key',
      similarity: null,
      breakdown: null,
      differences: ['Benzerlik karşılaştırması için Gemini API anahtarı gerekli.'],
      nextFix: ''
    };
  }
  const outBuf = await fs.readFile(outputPngPath);
  const refB64 = referenceBase64 || (await fs.readFile(referencePngPath)).toString('base64');
  const model = getModel('gemini_model', 'gemini-2.5-flash');
  const prompt = `Sen kıdemli bir Kreatif Direktörsün.
İlk görsel: REFERANS tasarım.
İkinci görsel: AJANSIN ÜRETTİĞİ çıktı (${brand?.name || 'Marka'}).

İkinci görselin birinci referansın görsel diline, tipografi ağırlığına, boşluk ritmine ve atmosferine ne kadar yaklaştığını 0-100 arası dürüstçe puanla.
Sadece geçerli JSON döndür:
{
  "composition": 0-100,
  "typography": 0-100,
  "colorMood": 0-100,
  "visualImpact": 0-100,
  "differences": ["En önemli 3 somut fark (Türkçe)"],
  "nextFix": "Photoshop'ta hemen uygulanabilecek tek cümlelik revizyon komutu"
}`;

  const data = await postJson(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    { 'x-goog-api-key': geminiKey },
    {
      contents: [{
        parts: [
          { text: prompt },
          { inline_data: { mime_type: 'image/png', data: refB64 } },
          { inline_data: { mime_type: 'image/png', data: outBuf.toString('base64') } }
        ]
      }],
      generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 2000 }
    }
  );
  logCost({ provider: 'google', model, input: data.usageMetadata?.promptTokenCount, output: data.usageMetadata?.candidatesTokenCount, purpose: 'reference_compare', brandId: brand?.id });
  const obj = extractJson(data.candidates?.[0]?.content?.parts?.[0]?.text || '');
  if (!obj) throw new Error('Karşılaştırma yanıtı şemaya uymuyor.');
  const breakdown = {
    composition: clamp(obj.composition),
    typography: clamp(obj.typography),
    colorMood: clamp(obj.colorMood),
    visualImpact: clamp(obj.visualImpact)
  };
  const similarity = clamp((breakdown.composition + breakdown.typography + breakdown.colorMood + breakdown.visualImpact) / 4);
  return {
    mode: 'gemini_vision',
    similarity,
    breakdown,
    differences: Array.isArray(obj.differences) ? obj.differences.slice(0, 5).map(d => str(d, 200)) : [],
    nextFix: str(obj.nextFix, 240)
  };
}

// Referanslı sahne üretimi: gerçek araç/ürün fotoğrafını koruyup açı, ışık ve ortamı değiştirir (Gemini görsel modeli).
// Model adı ve istek biçimi Google dokümanına göre: gemini-2.5-flash-image, generateContent, parçalar metin + inline_data.
import fs from 'node:fs';
import path from 'node:path';
import { postJson, getSetting, getModel, logCost } from './aiProvider.mjs';
import { jpegForVision } from './imageInsights.mjs';
import { describeScene, textZoneOf, aspectOf, ANGLE_EN, LIGHT_EN, MOTION_EN } from './sceneBrief.mjs';

export const ANGLE_OPTIONS = [['three-quarter-low', 'Alçak 3/4 ön (dinamik)'], ['side', 'Yan profil'], ['front', 'Tam ön'], ['rear', '3/4 arka'], ['high', 'Yüksekten 3/4'], ['wide', 'Çok alçak geniş açı']];
export const LIGHT_OPTIONS = [['', 'Sahneye uygun'], ['overcast', 'Yumuşak kapalı hava'], ['golden', 'Altın saat'], ['blue', 'Mavi saat (farlar yanık)'], ['noon', 'Parlak gün ışığı'], ['dramatic', 'Dramatik yan ışık']];

export function buildEditPrompt({ description = '', angle, light, motion, format = 'post', recipe }) {
  const sc = describeScene(description);
  const zone = textZoneOf(recipe);
  const a = ANGLE_EN[angle] || ANGLE_EN['three-quarter-low'];
  const lines = [
    'Edit task: create a NEW photograph of the exact same subject shown in the reference image, as a professional advertising photographer would.',
    'Keep identical to the reference: the subject\'s shape, proportions, paint colors, livery, logos, lettering, wheels and glass. Do not redesign it and do not invent or alter any lettering.',
    `Change completely: the camera position and angle (${a}), the surroundings and the lighting. Do not reuse the reference photo's camera angle, framing or background.`,
    sc.scene ? `New setting: ${sc.scene}.` : (description ? `New setting: ${String(description).slice(0, 300)}.` : ''),
    sc.seasonLine,
    LIGHT_EN[light] ? `Lighting: ${LIGHT_EN[light]}.` : '',
    motion === 'driving' ? `Motion: ${MOTION_EN.driving}.` : 'The subject is stationary.',
    'Match reflections, contact shadows and color temperature on the subject to the new environment so it looks photographed there, not pasted.',
    `Format: ${aspectOf(format)} vertical composition. Keep the ${zone} calm, simple and uncluttered for overlaid text.`,
    'The license plate must be blurred and unreadable. No added text, no watermark, no extra logos, no power lines or pylons, no people close to the camera.'
  ];
  return lines.filter(Boolean).join(' ');
}

export function imageModel() { return getModel('gemini_image_model', 'gemini-2.5-flash-image'); }
export const canGenerateImages = () => !!getSetting('gemini_api_key');

// Dönüş: { buffer, mime, text }
export async function generateWithGemini({ imagePath, prompt, format = 'post', call = postJson }) {
  const key = getSetting('gemini_api_key');
  if (!key) { const e = new Error('Gemini anahtarı yok. Ayarlar bölümünden girin.'); e.status = 400; throw e; }
  const img = jpegForVision(imagePath, 1536);
  if (!img) { const e = new Error('Referans fotoğraf okunamadı ya da küçültülemedi.'); e.status = 400; throw e; }
  const model = imageModel();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const parts = [{ text: `${prompt} Output aspect ratio ${aspectOf(format)}.` }, { inline_data: { mime_type: img.mime, data: img.data } }];
  const withCfg = { contents: [{ parts }], generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: aspectOf(format) } } };
  let d;
  try { d = await call(url, { 'x-goog-api-key': key }, withCfg, { timeoutMs: 180000, retries: 0 }); }
  catch (e) {
    // imageConfig bu model/sürümde kabul edilmediyse oran yalnızca metinden istenir.
    if (!/imageConfig|aspectRatio|Unknown name|INVALID_ARGUMENT|400/i.test(String(e.message))) throw e;
    d = await call(url, { 'x-goog-api-key': key }, { contents: [{ parts }], generationConfig: { responseModalities: ['IMAGE'] } }, { timeoutMs: 180000, retries: 0 });
  }
  logCost({ provider: 'google', model, input: d.usageMetadata?.promptTokenCount, output: d.usageMetadata?.candidatesTokenCount, purpose: 'scene-edit', brandId: '' });
  const cand = d.candidates?.[0];
  const ps = cand?.content?.parts || [];
  const imgPart = ps.map(p => p.inlineData || p.inline_data).find(x => x?.data);
  const text = ps.map(p => p.text || '').join(' ').trim();
  if (!imgPart) {
    const why = d.promptFeedback?.blockReason || cand?.finishReason || '';
    const e = new Error(`Model görsel döndürmedi${why ? ` (${why})` : ''}${text ? `: ${text.slice(0, 160)}` : ''}`); e.status = 502; throw e;
  }
  return { buffer: Buffer.from(imgPart.data, 'base64'), mime: imgPart.mimeType || imgPart.mime_type || 'image/png', text };
}

export function saveGenerated(dir, { itemId, format, buffer, mime }) {
  const ext = /jpeg|jpg/.test(mime) ? '.jpg' : '.png';
  const stem = `${String(itemId || 'sahne').replace(/[^a-z0-9_-]/gi, '').slice(0, 40) || 'sahne'}-${format}-sahne-${Date.now().toString(36)}${ext}`;
  const folder = path.join(dir, 'generated');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, stem), buffer);
  return { name: stem, fullPath: path.join(folder, stem) };
}

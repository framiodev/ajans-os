// Tasarımdan görsele: tarifin metin bölgesini ve formatı bilerek, yapay zekâ görsel üretimi için brief çıkarır.
// Gerçek araç fotoğrafı referans verilir; model sahneyi, açıyı ve ışığı kurar. Araç boyası ve logosu korunmalıdır.
const ASPECT = { post: '4:5', story: '9:16', square: '1:1', linkedin: '16:9' };
const SIZE = { post: '1080x1350', story: '1080x1920', square: '1080x1080', linkedin: '1920x1080' };
// Tarifin başlık/metin yerleştirdiği bölge: görselde burası sakin ve sade bırakılmalı.
const TEXT_ZONE = {
  'foto-hero': 'lower 40% of the frame (headline sits there over a dark gradient)',
  'editorial-dark': 'left half and upper area of the frame',
  'bold-center': 'central horizontal band of the frame',
  'sehir-vurgu': 'upper 45% of the frame',
  'color-block': 'upper half of the frame',
  'editoryal-acik': 'upper third of the frame',
  'zit-baslik': 'top 30% and bottom 25% of the frame (two large headlines sit there); keep the middle for the main subject',
  'kampanya-fiyat': 'upper half of the frame'
};
const STORY_NOTE = 'Keep the top 14% and bottom 20% free of important details (story UI safe area).';

export function buildSceneBrief({ item, format = 'post', recipe, brand = {} }) {
  if (!item?.scene) return null;
  const zone = TEXT_ZONE[recipe || item.recipe] || 'upper third of the frame';
  const accent = brand.accent_color && brand.accent_color !== '#FFFFFF' ? brand.accent_color : brand.primary_color;
  const lines = [
    `Photorealistic vertical photograph, ${ASPECT[format]}: ${item.scene}.`,
    'Use the attached reference photo for the bus: keep its body shape, livery, colors and logo exactly as in the reference; do not redesign or invent any lettering.',
    `Camera: ${item.angle || 'three-quarter front view'}, natural perspective, realistic scale and ground contact shadows.`,
    `Composition: leave the ${zone} calm, simple and uncluttered for overlaid text.${format === 'story' ? ' ' + STORY_NOTE : ''}`,
    accent ? `Color mood: harmonize with brand red/white; subtle warm accents near ${accent}.` : '',
    'No text, no watermark, no license plate visible, no extra logos, no people close to the camera.'
  ].filter(Boolean);
  const file = `${item.id}-${format}-sahne.png`;
  return {
    itemId: item.id, format, aspect: ASPECT[format], size: SIZE[format], textZone: zone,
    prompt: lines.join(' '),
    fileName: file,
    sourceHint: 'Marka Merkezi > Fotoğraflar içinden bu aracı en net gösteren gerçek kareyi referans olarak yükleyin (otogarda çekilmiş olması sorun değil).',
    checklist: [
      'Otobüsün boyası, logosu ve yazıları referanstakiyle aynı mı?',
      'Plaka okunmuyor mu? (okunuyorsa Photoshop’ta kapat)',
      'Metin bölgesi sade mi?',
      'Tekerlek, ayna ve kapı gibi detaylar bozulmamış mı?'
    ],
    labelNote: 'Bu görsel yapay zekâ ile üretildi; paylaşırken yapay zekâ etiketini kullanın.',
    saveAs: `Üretilen görseli "${file}" adıyla Marka Merkezi > Üretilen klasörüne yükleyin; ardından "Fotoğrafları / onayları uygula"ya basın.`
  };
}

// ---- Serbest metinden prompt: kullanıcı Türkçe anlatır, sistem kompozisyon kurallarıyla Firefly prompt'u üretir ----
// Basit Türkçe→İngilizce sözlük (kök eşleşmesi). Tam çeviri değildir; Firefly Türkçe metni de anlar, o yüzden özgün cümle de prompt'ta kalır.
const GLOSSARY = [
  ['karlı', 'snowy'], ['kar', 'snow'], ['kış', 'winter'], ['yaz', 'summer'], ['sonbahar', 'autumn'], ['ilkbahar', 'spring'],
  ['uludağ', 'Uludağ mountain'], ['boğaz', 'Bosphorus'], ['yol', 'road'], ['orman', 'forest'], ['çam', 'pine'], ['dağ', 'mountain'],
  ['deniz', 'sea'], ['sahil', 'coast'], ['köprü', 'bridge'], ['şehir', 'city'], ['tarihi', 'historic'], ['gün batımı', 'sunset'],
  ['gün doğumu', 'sunrise'], ['sabah', 'morning'], ['akşam', 'evening'], ['gece', 'night'], ['sis', 'fog'], ['yağmur', 'rain'],
  ['güneşli', 'sunny'], ['bulutlu', 'cloudy'], ['otogar', 'bus terminal'], ['otobüs', 'coach bus'], ['aile', 'family'],
  ['çocuk', 'child'], ['mutlu', 'happy'], ['kayak', 'ski'], ['tatil', 'holiday'], ['manzara', 'landscape'], ['yamaç', 'slope'],
  ['göl', 'lake'], ['palmiye', 'palm trees'], ['gökyüzü', 'sky'], ['altın saat', 'golden hour'], ['drone', 'aerial drone view']
];
export function roughTranslate(tr) {
  let t = ' ' + String(tr || '').toLocaleLowerCase('tr') + ' ';
  const hits = [];
  for (const [k, v] of GLOSSARY) {
    const rx = new RegExp(`(^|[^\\p{L}])${k}[\\p{L}]*`, 'gu');
    if (rx.test(t)) { hits.push(v); t = t.replace(rx, '$1 '); }
  }
  return [...new Set(hits)];
}

export function buildFreeBrief({ description, format = 'post', recipe, withVehicle = false, kit = {}, brand = {} }) {
  const desc = String(description || '').trim().slice(0, 400);
  if (!desc) return null;
  const zone = TEXT_ZONE[recipe] || 'upper third of the frame';
  const words = roughTranslate(desc);
  const accent = (kit.colors?.primary || brand.primary_color || '').toUpperCase();
  const parts = [
    `Photorealistic vertical photograph, ${ASPECT[format] || '4:5'}: ${desc}.`,
    words.length ? `(Key elements: ${words.join(', ')}.)` : '',
    withVehicle
      ? 'Use the attached reference photo for the bus: keep its body shape, livery, colors and logo exactly as in the reference; do not redesign or invent lettering. Realistic scale, perspective and ground contact shadows.'
      : 'Scenery only: no vehicles, no people close to the camera.',
    `Composition: leave the ${zone} calm, simple and uncluttered for overlaid text.${format === 'story' ? ' ' + STORY_NOTE : ''}`,
    accent ? `Color mood: harmonize with brand red/white accents near ${accent}.` : '',
    'Natural light, high detail, no text, no watermark, no license plate visible, no extra logos.'
  ].filter(Boolean);
  return {
    format, aspect: ASPECT[format] || '4:5', size: SIZE[format] || SIZE.post, textZone: zone, withVehicle,
    prompt: parts.join(' '),
    translatedKeys: words,
    note: 'Prompt’taki İngilizce anahtar sözcükler basit bir sözlükten gelir. Firefly Türkçe cümleyi de anlar; sonuç tutmazsa cümleyi İngilizce yazıp tekrar deneyin.',
    checklist: withVehicle
      ? ['Otobüsün boyası, logosu ve yazıları referanstakiyle aynı mı?', 'Plaka okunmuyor mu?', 'Metin bölgesi sade mi?']
      : ['Metin bölgesi sade mi?', 'Görselde yazı, logo ya da filigran yok mu?'],
    labelNote: 'Bu görsel yapay zekâ ile üretildi; paylaşırken yapay zekâ etiketini kullanın.'
  };
}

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

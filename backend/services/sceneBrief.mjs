// Tasarımdan görsele: tarifin metin bölgesini ve formatı bilerek, yapay zekâ görsel üretimi için brief çıkarır.
// Gerçek ürün/araç fotoğrafı referans verilir; model sahneyi, açıyı ve ışığı kurar. Ürünün biçimi, rengi ve markalaması korunmalıdır.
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
    'Use the attached reference photo for the main subject: keep its shape, colors, branding and logo exactly as in the reference; do not redesign or invent any lettering.',
    `Camera: ${item.angle || 'three-quarter front view'}, natural perspective, realistic scale and ground contact shadows.`,
    `Composition: leave the ${zone} calm, simple and uncluttered for overlaid text.${format === 'story' ? ' ' + STORY_NOTE : ''}`,
    accent ? `Color mood: harmonize with the brand palette; subtle accents near ${accent}.` : '',
    'No text, no watermark, no license plate visible, no extra logos, no people close to the camera.'
  ].filter(Boolean);
  const file = `${item.id}-${format}-sahne.png`;
  return {
    itemId: item.id, format, aspect: ASPECT[format], size: SIZE[format], textZone: zone,
    prompt: lines.join(' '),
    fileName: file,
    sourceHint: 'Marka Merkezi > Fotoğraflar içinden ana nesneyi en net gösteren gerçek kareyi referans olarak yükleyin (farklı bir ortamda çekilmiş olması sorun değil).',
    checklist: [
      'Ana nesnenin rengi, logosu ve yazıları referanstakiyle aynı mı?',
      'Plaka okunmuyor mu? (okunuyorsa Photoshop’ta kapat)',
      'Metin bölgesi sade mi?',
      'Nesnenin detayları (bağlantılar, aynalar, kenarlar) bozulmamış mı?'
    ],
    labelNote: 'Bu görsel yapay zekâ ile üretildi; paylaşırken yapay zekâ etiketini kullanın.',
    saveAs: `Üretilen görseli "${file}" adıyla Marka Merkezi > Üretilen klasörüne yükleyin; ardından "Fotoğrafları / onayları uygula"ya basın.`
  };
}

// ---- Serbest metinden prompt: Türkçe anlatımı "sahne yönetmeni" gibi okur; konuyu ayıklar, mevsim/ışık/mekânı somut İngilizce tarife çevirir ----
// Bu veri marka değil, dünya bilgisidir (mevsim, yer, hava). Yapay zekâ anahtarı varsa aiPlanner.directScene çok daha zengin prompt yazar.
const W = w => `(^|[^\\p{L}])(${w})[\\p{L}]*`;
const rx = (w, f = 'giu') => new RegExp(W(w), f);

// Brief'in konusu olmayan konuşma kalıpları ("... için bir görsel gerekiyor", "... olmalı").
const FILLER = [
  /\b(kendi|bizim)\s+çekimimiz(i|in|le)?\b/giu, /için\s+(bir\s+)?(görsel|fotoğraf|resim|arka plan)[\p{L}]*\s*(gerekiyor|lazım|istiyorum|isteniyor|üret[\p{L}]*)?/giu,
  /(^|[^\p{L}])(gerekiyor|lazım|istiyorum|istiyoruz|olmalı|olsun|olmasını istiyorum|yapar mısın|üret|oluştur)[\p{L}]*/giu
];
const SEASONS = [
  { k: 'kış|kar|buz|donmuş', en: 'winter', block: 'deep fresh snow covering the ground, the road shoulders and every branch, snow-laden fir and pine trees, light snowfall in the air, cold blue-white color palette, no green foliage and no dry bare ground anywhere' },
  { k: 'yaz|yazın', en: 'summer', block: 'lush green vegetation, clear blue sky with a few white clouds, warm bright sunlight, long soft shadows' },
  { k: 'sonbahar|güz', en: 'autumn', block: 'trees in orange, red and golden foliage, fallen leaves on the ground, soft low golden light, light mist' },
  { k: 'ilkbahar|bahar', en: 'spring', block: 'fresh light-green leaves, blooming flowers, soft clear morning light, a few wet patches on the ground' }
];
const TIMES = [
  ['gün batımı|günbatımı|akşam üstü', 'at sunset, warm low orange light, long shadows'], ['gün doğumu|şafak', 'at sunrise, soft pink and golden light'],
  ['altın saat', 'during golden hour, warm directional light'], ['gece', 'at night, deep blue sky, warm artificial lights glowing'],
  ['sabah', 'in the early morning, soft clear light'], ['sis|sisli', 'with low drifting fog, muted atmospheric depth'], ['yağmur|yağmurlu', 'in light rain, wet reflective surfaces']
];
// Tanınmış yerler: gerçek görünümlerini tarif eder. Listede olmayan yer adı olduğu gibi (özel isim) korunur.
const PLACES = [
  ['uludağ', 'Mount Uludağ ski-resort area near Bursa, Turkey: a mountain road through dense fir and black-pine forest on steep slopes'],
  ['kapadokya', 'Cappadocia, Turkey: soft tuff rock formations, fairy chimneys and cave houses'],
  ['pamukkale', 'Pamukkale, Turkey: white travertine terraces'],
  ['uzungöl', 'Uzungöl, Trabzon, Turkey: a mountain lake surrounded by green forested slopes and a small village'],
  ['ağrı dağı', 'Mount Ararat, Turkey: a huge snow-capped volcanic peak rising over a high plateau'],
  ['nemrut', 'Mount Nemrut, Turkey: ancient stone statue heads on a high summit'],
  ['bodrum', 'Bodrum, Turkey: white houses, a castle and a blue bay'], ['antalya', 'Antalya coast, Turkey: turquoise sea and the Taurus mountains behind'],
  ['istanbul|i̇stanbul', 'Istanbul, Turkey: the Bosphorus with historic skyline and minarets'], ['ankara', 'Ankara, Turkey: steppe hills and city skyline'],
  ['izmir|i̇zmir', 'Izmir, Turkey: the Aegean bay and waterfront promenade'], ['bursa', 'Bursa, Turkey: historic city at the foot of Mount Uludağ'],
  ['çanakkale', 'Çanakkale, Turkey: the Dardanelles strait and rolling green hills'], ['trabzon', 'Trabzon, Turkey: green Black Sea mountains with tea plantations'],
  ['sapanca', 'Sapanca Lake, Turkey: calm lake framed by forested hills'], ['abant', 'Lake Abant, Turkey: a forest lake with dense woods']
];
const ELEMENTS = [
  ['yol', 'a winding asphalt mountain road'], ['orman', 'dense forest'], ['çam', 'pine trees'], ['dağ', 'mountains'], ['deniz', 'the sea'], ['sahil', 'a coastline'],
  ['köprü', 'a bridge'], ['göl', 'a lake'], ['yamaç', 'steep slopes'], ['palmiye', 'palm trees'], ['tarihi', 'historic stone architecture'], ['şehir', 'a city skyline'],
  ['aile', 'a happy family far from the camera'], ['manzara', 'a wide landscape view'], ['drone', 'an aerial drone perspective']
];
const VEHICLE_HINT = /(araç|araba|otobüs|minibüs|duran|çekim)/iu;

export const ANGLE_EN = {
  'three-quarter-low': 'from a low three-quarter front view, camera at bumper height, slightly wide-angle lens, the vehicle angled toward the camera',
  side: 'from a clean side profile, camera at mid-height, 85mm lens, the whole vehicle visible from end to end',
  front: 'from a symmetrical straight-on front view, low camera, the vehicle centered',
  rear: 'from a three-quarter rear view',
  high: 'from a raised position looking slightly down at a three-quarter front angle',
  wide: 'from a very low wide-angle front-corner view with strong perspective, the vehicle large in the frame'
};
export const LIGHT_EN = {
  overcast: 'soft overcast diffused light',
  golden: 'warm golden-hour low sun with a subtle rim light on the edges',
  blue: 'blue-hour dusk light with headlights and interior lights switched on',
  noon: 'bright clear daylight with crisp shadows',
  dramatic: 'moody directional side light with long shadows'
};
export const MOTION_EN = { driving: 'the vehicle is driving along the road with subtle motion blur on the road and background while the vehicle stays sharp' };

export function roughTranslate(tr) {
  const t = ' ' + String(tr || '').toLocaleLowerCase('tr') + ' ';
  const hits = [];
  for (const [k, v] of [...PLACES, ...ELEMENTS, ...SEASONS.map(x => [x.k, x.en]), ...TIMES]) if (rx(k).test(t)) hits.push(v);
  return [...new Set(hits)];
}
export function cleanDescription(desc) {
  let t = String(desc || '');
  for (const f of FILLER) t = t.replace(f, '$1 ');
  return t.replace(/\s+/g, ' ').replace(/[.,;\s]+$/g, '').trim();
}

// Serbest metni yer/mevsim/ışık/öğe olarak ayrıştırıp somut İngilizce sahne tarifi döndürür.
export function describeScene(desc) {
  const low = ' ' + desc.toLocaleLowerCase('tr') + ' ';
  const place = PLACES.find(([k]) => rx(k).test(low))?.[1];
  const season = SEASONS.find(s => rx(s.k).test(low));
  const time = TIMES.find(([k]) => rx(k).test(low))?.[1];
  const elements = ELEMENTS.filter(([k]) => rx(k).test(low)).map(x => x[1]);
  const scene = [place || (elements.length ? elements.join(', ') : cleanDescription(desc)), place && elements.length ? `with ${elements.join(', ')}` : '', time || ''].filter(Boolean).join(' ');
  return { scene, season, time, place, elements, vehicleHint: VEHICLE_HINT.test(desc), seasonLine: season ? `Season and weather (very important, must be unmistakable): ${season.en}; ${season.block}.` : '' };
}
export const textZoneOf = recipe => TEXT_ZONE[recipe] || 'upper third of the frame';
export const aspectOf = f => ASPECT[f] || '4:5';

export function buildFreeBrief({ description, format = 'post', recipe, withVehicle = false, kit = {}, brand = {}, angle, light, motion }) {
  const desc = String(description || '').trim().slice(0, 400);
  if (!desc) return null;
  const zone = TEXT_ZONE[recipe] || 'upper third of the frame';
  const { scene, season, time, place, elements, vehicleHint, seasonLine } = describeScene(desc);
  const room = withVehicle || vehicleHint; // sonradan gerçek araç fotoğrafı eklenecek mi
  const accent = (kit.colors?.primary || brand.primary_color || '').toUpperCase();
  const parts = [
    `Photorealistic vertical photograph, ${ASPECT[format] || '4:5'}, shot on a full-frame camera with a 35mm lens, natural color, sharp detail.`,
    `Scene: ${scene}.`,
    seasonLine,
    room && !withVehicle ? 'Foreground: an empty, flat, clean paved area in the lower middle of the frame, camera at low height, so a real vehicle photo can be placed there afterwards. No vehicles in the scene.' : '',
    withVehicle
      ? `Use the attached reference photo only for the identity of the main subject: keep its shape, colors, branding and logo exactly, do not invent lettering. Do NOT keep the reference photo's camera angle, pose or background: re-photograph the subject ${ANGLE_EN[angle] || ANGLE_EN['three-quarter-low']}${light && LIGHT_EN[light] ? ', ' + LIGHT_EN[light] : ''}${motion === 'driving' ? ', ' + MOTION_EN.driving : ''}, with realistic scale, perspective, ground contact shadows and reflections matching the scene.`
      : (room ? '' : 'Scenery only: no vehicles, no people close to the camera.'),
    `Composition: leave the ${zone} calm, simple and uncluttered for overlaid text.${format === 'story' ? ' ' + STORY_NOTE : ''}`,
    accent ? `Color mood: harmonize with the brand palette, subtle accents near ${accent}.` : '',
    'No text, no watermark, no license plate, no extra logos, no power lines or pylons.'
  ].filter(Boolean);
  const keys = [place && 'yer', season && 'mevsim', time && 'ışık', elements.length && 'öğeler'].filter(Boolean);
  return {
    format, aspect: ASPECT[format] || '4:5', size: SIZE[format] || SIZE.post, textZone: zone, withVehicle,
    prompt: parts.join(' '),
    translatedKeys: [place, season?.en, time, ...elements].filter(Boolean),
    note: `Çevrimdışı sahne yönetmeni: ${keys.length ? keys.join(', ') + ' ayrıştırıldı' : 'hiçbir tanınan öğe bulunamadı; cümle olduğu gibi kullanıldı'}. ` +
      'Yapay zekâ anahtarı girerseniz prompt’u bir model sinematografi diliyle yazar (daha güçlü).',
    checklist: withVehicle
      ? ['Ana nesnenin rengi, logosu ve yazıları referanstakiyle aynı mı?', 'Plaka okunmuyor mu?', 'Mevsim/hava istediğiniz gibi mi?', 'Metin bölgesi sade mi?']
      : ['Mevsim ve hava istediğiniz gibi mi?', 'Metin bölgesi sade mi?', 'Görselde yazı, logo ya da filigran yok mu?'],
    labelNote: 'Bu görsel yapay zekâ ile üretildi; paylaşırken yapay zekâ etiketini kullanın.'
  };
}

// Yazıyla takvim: kullanıcının yazdığı metni (ay, ritim, tema ve tarihli satırlar) takvim kalemlerine çevirir.
// Dil modeli kullanmaz: metinleri yazmaz, kullanıcının sözcüklerini kalemlere dağıtır. Kodda markaya özel içerik yoktur.
import { normalizeCalendar } from './calendar.mjs';

const norm = s => String(s || '').toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');
const MONTHS = ['ocak', 'subat', 'mart', 'nisan', 'mayis', 'haziran', 'temmuz', 'agustos', 'eylul', 'ekim', 'kasim', 'aralik'];
const WEEKDAYS = { pazar: 0, pzr: 0, paz: 0, pazartesi: 1, pzt: 1, sali: 2, sal: 2, carsamba: 3, car: 3, persembe: 4, per: 4, cuma: 5, cum: 5, cumartesi: 6, cmt: 6 };
const DEFAULT_DAYS = { 1: [3], 2: [2, 5], 3: [1, 3, 5], 4: [1, 3, 5, 6], 5: [1, 2, 3, 4, 5], 6: [1, 2, 3, 4, 5, 6], 7: [0, 1, 2, 3, 4, 5, 6] };
const PILLAR = { engagement: 'B', offer: 'D', trust: 'C', education: 'E', story: 'A', product: 'A' };
const PILLAR_NAME = { A: 'Hikâye ve tanıtım', B: 'Etkileşim', C: 'Güven', D: 'Kampanya', E: 'Bilgi ve ipucu' };
const EYEBROW = { engagement: 'Sizce', offer: 'Fırsat', trust: 'Güven', education: 'İpucu', story: '', product: 'Tanıtım' };
const CYCLE = ['bold-center', 'editorial-dark', 'color-block', 'editoryal-acik'];
const STOP = new Set(['icin', 'ile', 'bir', 'bu', 'bunu', 'olan', 'gibi', 'daha', 'cok', 'icerik', 'paylasim', 'tasarim', 'haftada', 'story', 'post', 'olsun', 'olacak', 'yapalim', 'bizim', 'bizden']);

const pad = n => String(n).padStart(2, '0');
const sentence = s => { const t = String(s || '').trim().replace(/[.,;:\s]+$/, ''); return t ? t[0].toLocaleUpperCase('tr') + t.slice(1) : ''; };

export function categoryOf(text) {
  const t = norm(text);
  if (/\bmi\b.*\bmi\b|\bmu\b.*\bmu\b|anket|sizce|hangisi|yorum|soru\b|oylama/.test(t)) return 'engagement';
  if (/kampanya|indirim|firsat|fiyat|paket|son gun|sinirli/.test(t)) return 'offer';
  if (/guven|tecrube|referans|memnuniyet|yillik|tarihce|sertifika|garanti/.test(t)) return 'trust';
  if (/ipucu|rehber|nasil|oneri|sss|bilgi|hatirlat|dikkat/.test(t)) return 'education';
  if (/urun|hizmet|mekan|ekip|tanitim|yeni|lansman|menu|koleksiyon/.test(t)) return 'product';
  return 'story';
}

function recipeFor(cat, text, idx, prev) {
  const t = norm(text);
  if (cat === 'engagement' && /\bm[iu]\b.*\bm[iu]\b/.test(t)) return 'zit-baslik';
  if (cat === 'engagement') return 'color-block';
  if (cat === 'offer') return 'kampanya-fiyat';
  if (cat === 'trust') return 'editorial-dark';
  if (cat === 'education') return 'editoryal-acik';
  if (cat === 'product') return 'foto-hero';
  let r = CYCLE[idx % CYCLE.length];
  if (r === prev) r = CYCLE[(idx + 1) % CYCLE.length];
  return r;
}

function parseDate(text, year) {
  const t = norm(text).trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = t.match(/^(\d{1,2})[./](\d{1,2})(?:[./](\d{4}))?$/);
  if (m) return `${m[3] || year}-${pad(+m[2])}-${pad(+m[1])}`;
  m = t.match(/^(\d{1,2})\s+([a-z]+)(?:\s+(\d{4}))?$/);
  if (m && MONTHS.includes(m[2])) return `${m[3] || year}-${pad(MONTHS.indexOf(m[2]) + 1)}-${pad(+m[1])}`;
  return null;
}

const DATE_LEAD = /^\s*((?:\d{4}-\d{2}-\d{2})|(?:\d{1,2}[./]\d{1,2}(?:[./]\d{4})?)|(?:\d{1,2}\s+[A-Za-zÇĞİÖŞÜçğıöşü]+(?:\s+\d{4})?))\s*[:|–—-]\s*(.+)$/;

function parseSegments(rest) {
  const parts = rest.split('|').map(s => s.trim()).filter(Boolean);
  const out = { text: [], kv: {} };
  for (const p of parts) {
    const kv = p.match(/^(düzen|duzen|tarif|format|foto|fotoğraf|fotograf|sahne|gerek|ara)\s*=\s*(.+)$/i);
    if (kv) out.kv[norm(kv[1]).replace('duzen', 'recipe').replace('tarif', 'recipe').replace('fotograf', 'foto')] = kv[2].trim(); else out.text.push(p);
  }
  return out;
}

function themeCopy(seg, kit, ctaIdx, cat) {
  const [first = '', second = '', third = ''] = seg.text;
  let title = sentence(first.replace(/^(ipucu|anket|kampanya|guven|güven|rehber)\s*:\s*(?=\S)/iu, '')), title2 = '', desc = sentence(second);
  const two = first.match(/^(.+?\sm[ıiuü])\??[\s,/]+(?:veya\s+)?(.+?\sm[ıiuü])\??$/iu);
  if (cat === 'engagement' && two) { title = sentence(two[1]) + '?'; title2 = sentence(two[2]) + '?'; }
  else if (title.length > 64) {
    const cut = title.search(/[,;:–—]\s/);
    if (cut > 12) { desc = desc || sentence(title.slice(cut + 1)); title = sentence(title.slice(0, cut)); }
  }
  const phrases = (kit.ctaPhrases || []).filter(Boolean);
  const cta = third || (phrases.length ? phrases[ctaIdx % phrases.length] : { engagement: 'Yorumla', offer: 'İncele', trust: 'Tanıyın', education: 'Kaydet', product: 'İncele', story: 'Keşfet' }[cat]);
  return { title, title2, desc, cta };
}

function hintWords(text) {
  return [...new Set(norm(text).split(/[^a-z0-9]+/).filter(w => w.length > 3 && !STOP.has(w)))].slice(0, 5).join(' ');
}

function monthSlots(month, weekdays) {
  const [y, m] = month.split('-').map(Number), n = new Date(Date.UTC(y, m, 0)).getUTCDate(), out = [];
  for (let d = 1; d <= n; d++) if (weekdays.includes(new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay())) out.push(`${month}-${pad(d)}`);
  return out;
}

function nextMonth() { const d = new Date(); d.setUTCMonth(d.getUTCMonth() + 1); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`; }

// "Ocak 2027, haftada 4, kış hikâyeleri, güven" gibi tek satırda başlık + tema karışımını böler.
const HEADERISH = new RegExp(`^(\\d{4}(-\\d{2})?|${MONTHS.join('|')}|haftada\\s+\\d|story\\s*[:=].*|gunler\\s*[:=].*|bu ay|ay)(\\s+\\d{4})?(\\s+ayi|\\s+icin)?$`);
function explodeMixed(lines) {
  const out = [];
  for (const l of lines) {
    const nl = norm(l);
    const first = nl.split(',')[0].trim();
    if (!l.includes(',') || DATE_LEAD.test(l) || l.includes('|') || !HEADERISH.test(first.replace(/\s+(ayi|icin)$/, ''))) { out.push(l); continue; }
    for (const part of l.split(',').map(x => x.trim()).filter(Boolean)) out.push(part);
  }
  return out;
}

// brief: serbest metin. opts: { month, brandId, kit, title }
export function planFromText(brief, { month, brandId = '', kit = {}, title = '' } = {}) {
  const warnings = [];
  const lines = explodeMixed(String(brief || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean));
  if (!lines.length) { const e = new Error('Önce ne istediğinizi yazın.'); e.status = 400; throw e; }
  const all = norm(lines.join('\n'));
  let mon = month || '';
  const mm = all.match(/\b(\d{4})-(\d{2})\b(?!-\d)/);
  const mn = all.match(new RegExp(`\\b(${MONTHS.join('|')})\\b(?:\\s+(\\d{4}))?`));
  if (mm) mon = `${mm[1]}-${mm[2]}`;
  else if (mn) { const y = mn[2] || (mon ? mon.slice(0, 4) : String(new Date().getUTCFullYear())); mon = `${y}-${pad(MONTHS.indexOf(mn[1]) + 1)}`; }
  if (!/^\d{4}-\d{2}$/.test(mon)) mon = nextMonth();
  const year = mon.slice(0, 4);

  const perWeek = Math.min(7, Math.max(1, +(all.match(/haftada\s+(\d)/)?.[1] || 3)));
  let weekdays = DEFAULT_DAYS[perWeek];
  const dayLine = lines.find(l => /^(gunler|günler|gun)\s*[:=]/i.test(norm(l)) || /^(gün|gunler)/i.test(l));
  if (dayLine) {
    const ds = norm(dayLine).split(/[^a-z]+/).map(w => WEEKDAYS[w]).filter(v => v !== undefined);
    if (ds.length) weekdays = [...new Set(ds)].sort();
  }
  const storyAll = /story\s*[:=]\s*(hepsi|hepsine|tum)/.test(all) || /her\s+paylasimin\s+story/.test(all);

  const items = [], themes = [];
  for (const line of lines) {
    const nl = norm(line);
    if (/^(ay|gunler|gun|haftada|story|baslik|marka)\b\s*[:=]/.test(nl) || HEADERISH.test(nl) || /^haftada\s+\d/.test(nl)) continue; // başlık satırları
    const dm = line.match(DATE_LEAD);
    const date = dm ? parseDate(dm[1], year) : null;
    if (dm && date) {
      const seg = parseSegments(dm[2]);
      const cat = categoryOf(seg.text.join(' '));
      items.push({ date, seg, cat, explicit: true });
    } else themes.push({ seg: parseSegments(line), cat: categoryOf(line), raw: line });
  }
  // yalnız ay/ritim yazıldıysa tema yok
  const slots = monthSlots(mon, weekdays).filter(d => !items.some(i => i.date === d));
  let placed = 0;
  for (const th of themes) {
    const date = slots[placed++];
    if (!date) { warnings.push(`Yer kalmadı, eklenemedi: "${th.raw.slice(0, 60)}". Haftalık paylaşım sayısını artırın.`); continue; }
    items.push({ date, seg: th.seg, cat: th.cat, explicit: false });
  }
  const empty = Math.max(0, slots.length - placed);
  if (!items.length) { const e = new Error('Takvim için en az bir tema ya da tarihli satır yazın.'); e.status = 400; throw e; }
  if (empty) warnings.push(`${empty} boş gün kaldı. Tema ekleyin ya da yapay zekâ modunu kullanın.`);

  items.sort((a, b) => a.date.localeCompare(b.date));
  const raw = { id: '', brandId, month: mon, title: title || `${mon} içerik takvimi`, pillars: {}, rhythm: `Haftada ${weekdays.length} paylaşım`, items: [] };
  let prev = '', ctaIdx = 0;
  items.forEach((it, i) => {
    const text = it.seg.text.join(' ');
    const recipe = it.seg.kv.recipe || recipeFor(it.cat, text, i, prev);
    prev = recipe;
    const c = themeCopy(it.seg, kit, ctaIdx++, it.cat);
    const pillar = PILLAR[it.cat];
    raw.pillars[pillar] = PILLAR_NAME[pillar];
    const copy = { eyebrow: EYEBROW[it.cat] || '', title: c.title, desc: c.desc, cta: c.cta };
    if (c.title2) copy.title2 = c.title2;
    const wantsPhoto = it.seg.kv.foto ? !/^(hayir|yok|hayır)/i.test(norm(it.seg.kv.foto)) : ['product', 'story'].includes(it.cat);
    const formats = it.seg.kv.format ? it.seg.kv.format.split(/[,\s]+/).map(f => norm(f)).filter(f => ['post', 'story', 'square'].includes(f)) : (storyAll ? ['post', 'story'] : ['post']);
    raw.items.push({
      id: `i${pad(i + 1)}`, date: it.date, pillar, recipe, formats: formats.length ? formats : ['post'], copy,
      ...(wantsPhoto ? { photoQuery: (it.seg.kv.foto && !/^(evet|var)$/i.test(norm(it.seg.kv.foto)) ? it.seg.kv.foto : hintWords(text)) } : {}),
      ...(it.seg.kv.sahne ? { scene: it.seg.kv.sahne } : {}),
      ...(it.cat === 'offer' || recipe === 'kampanya-fiyat' ? { needs: ['price', 'kampanya'] } : {})
    });
  });
  raw.id = `${(brandId || 'takvim').slice(0, 30)}-${mon}`;
  // Marka kitindeki yasaklı sözcükler
  for (const it of raw.items) {
    const t = norm(Object.values(it.copy).join(' '));
    for (const f of kit.forbidden || []) if (f && t.includes(norm(f))) warnings.push(`${it.id}: yasaklı sözcük "${f}" geçiyor.`);
  }
  return { calendar: raw, warnings, emptySlots: empty };
}

// ---- Yazıyla düzenleme ----
const FIELD = { baslik: 'title', baslik2: 'title2', aciklama: 'desc', desc: 'desc', cta: 'cta', etiket: 'eyebrow', eyebrow: 'eyebrow', fiyat: 'price' };

// commands: satır satır. "3: başlık = ...", "3: sil", "3: foto = hayır", "3: düzen = zit-baslik", "ekle: 15 Ocak | Başlık | Açıklama | CTA"
export function applyEdits(calendar, commands, knownRecipes = []) {
  const cal = JSON.parse(JSON.stringify(calendar));
  const applied = [], errors = [];
  const sorted = () => cal.items.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  sorted();
  const year = (cal.month || '').slice(0, 4) || String(new Date().getUTCFullYear());
  for (const line of String(commands || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean)) {
    const add = line.match(/^ekle\s*:\s*(.+)$/i);
    if (add) {
      const dm = add[1].match(DATE_LEAD); const date = dm ? parseDate(dm[1], year) : null;
      if (!date) { errors.push(`"${line}": tarih anlaşılamadı (örn. "ekle: 15 Ocak | Başlık | Açıklama | CTA").`); continue; }
      const seg = parseSegments(dm[2]); const cat = categoryOf(seg.text.join(' '));
      const recipe = seg.kv.recipe || recipeFor(cat, seg.text.join(' '), cal.items.length, '');
      const c = themeCopy(seg, {}, 0, cat);
      const ids = new Set(cal.items.map(i => i.id)); let n = cal.items.length + 1; while (ids.has(`i${pad(n)}`)) n++;
      cal.items.push({ id: `i${pad(n)}`, date, pillar: PILLAR[cat], recipe, formats: ['post'], copy: { eyebrow: EYEBROW[cat] || '', title: c.title, desc: c.desc, cta: c.cta, ...(c.title2 ? { title2: c.title2 } : {}) }, ...(recipe === 'kampanya-fiyat' ? { needs: ['price', 'kampanya'] } : {}) });
      sorted(); applied.push(`Eklendi: ${date}`); continue;
    }
    const m = line.match(/^(\d{1,3})\s*[:.)]\s*(.+)$/);
    if (!m) { errors.push(`"${line}": anlaşılamadı. Biçim: "3: başlık = Yeni başlık".`); continue; }
    const item = cal.items[+m[1] - 1];
    if (!item) { errors.push(`${m[1]}. kalem yok (toplam ${cal.items.length}).`); continue; }
    const body = m[2].trim();
    if (/^sil$/i.test(norm(body))) { cal.items.splice(cal.items.indexOf(item), 1); applied.push(`${m[1]}. kalem silindi`); continue; }
    const kv = body.match(/^([^=]+?)\s*=\s*(.*)$/);
    if (!kv) { errors.push(`"${line}": "alan = değer" biçimi gerekli.`); continue; }
    const key = norm(kv[1]).trim(), val = kv[2].trim();
    if (FIELD[key]) { item.copy[FIELD[key]] = val; applied.push(`${m[1]}. ${key} güncellendi`); }
    else if (key === 'tarih') { const d = parseDate(val, year); if (d) { item.date = d; sorted(); applied.push(`${m[1]}. tarih ${d}`); } else errors.push(`${m[1]}: tarih anlaşılamadı.`); }
    else if (key === 'duzen' || key === 'tarif') { if (!knownRecipes.length || knownRecipes.includes(val)) { item.recipe = val; applied.push(`${m[1]}. düzen ${val}`); } else errors.push(`${m[1]}: bilinmeyen düzen "${val}". Seçenekler: ${knownRecipes.join(', ')}.`); }
    else if (key === 'format') { const f = val.split(/[,\s]+/).map(norm).filter(x => ['post', 'story', 'square'].includes(x)); if (f.length) { item.formats = f; applied.push(`${m[1]}. format ${f.join('+')}`); } else errors.push(`${m[1]}: format post, story ya da square olmalı.`); }
    else if (key === 'foto' || key === 'fotograf') { if (/^(hayir|yok)/.test(norm(val))) delete item.photoQuery; else item.photoQuery = /^(evet|var)$/.test(norm(val)) ? hintWords(item.copy.title || '') || 'genel' : val; applied.push(`${m[1]}. fotoğraf ayarı`); }
    else if (key === 'sahne') { item.scene = val; applied.push(`${m[1]}. sahne`); }
    else errors.push(`${m[1]}: bilinmeyen alan "${kv[1]}".`);
  }
  if (!cal.items.length) { errors.push('Takvimde kalem kalmadı; değişiklikler uygulanmadı.'); return { calendar, applied: [], errors }; }
  return { calendar: normalizeCalendar(cal, knownRecipes.length ? knownRecipes : null), applied, errors };
}

import { useEffect, useRef, useState } from 'react';

type Job = { id: string; date: string; pillar: string; format: string; recipe: string; copy: { title: string }; heroName?: string; warnings: string[]; done: boolean; stale?: boolean; draft: string[]; caption?: string; ai?: boolean; brief?: { prompt: string; aspect: string; fileName: string; sourceHint: string; checklist: string[]; saveAs: string; labelNote: string } | null };
type Readiness = { score: number; total: number; items: { key: string; label: string; ok: boolean; hint: string }[] };
type Plan = { ok: boolean; vaultInfo?: { brandId: string; brandName: string; logos: { name: string; kind: string; boxed: boolean; role: string }[]; photos: { name: string; orientation: string; size: string; brightness: number | null; subject?: string }[]; primary: string } | null; readiness?: Readiness | null; calendar: { title: string; pillars: Record<string, string>; rhythm: string }; brandReady: boolean; photoCount: number; skipped: { id: string; date: string; reason: string }[]; jobs: Job[] };
type JobState = { state: string; total: number; done: number; error?: string; results: { id: string; format: string; ok: boolean; lintOk?: boolean; error?: string; warnings?: string[] }[] };

type CalItem = { id: string; title: string; month: string; brandId: string; items: number };
type BrandItem = { id: string; name: string };
const KIND: Record<string, string> = { light: 'açık renkli (koyu zeminde)', dark: 'koyu (açık zeminde)', color: 'renkli', unknown: 'çözümlenemedi' };

type FreeBrief = { prompt: string; aspect: string; note: string; checklist: string[]; labelNote: string; translatedKeys: string[] };
const RECIPE_OPTS = [['foto-hero', 'Fotoğraflı Hero'], ['zit-baslik', 'Zıt Başlık'], ['editorial-dark', 'Editoryal Koyu'], ['bold-center', 'Ortalı Cesur'], ['sehir-vurgu', 'Şehir Vurgu']];


type DraftItem = { id: string; date: string; recipe: string; pillar: string; formats: string[]; copy: Record<string, string>; photoQuery?: string; needs?: string[] };
type Draft = { id: string; title: string; month: string; brandId: string; rhythm: string; items: DraftItem[] };
type Research = { summary: string; findings: string[]; specialDays: { date: string; name: string }[]; limits: string[]; sources: { url: string; title: string }[]; searches: number };

function TextCalendar({ notify, brandId: brandProp, brands, onSaved, editId, onEdited }: { notify: (m: string) => void; brandId: string; brands: BrandItem[]; onSaved: (id: string) => void; editId?: string; onEdited?: () => void }) {
  const [pick, setPick] = useState('');
  const brandId = pick || brandProp || brands[0]?.id || '';
  const [brief, setBrief] = useState('');
  const [mode, setMode] = useState<'text' | 'ai'>('text');
  const [ai, setAi] = useState<{ claude: boolean; gemini: boolean }>({ claude: false, gemini: false });
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [warn, setWarn] = useState<string[]>([]);
  const [research, setResearch] = useState<Research | null>(null);
  const [cmd, setCmd] = useState('');
  const [msgs, setMsgs] = useState<string[]>([]);
  useEffect(() => { fetch('/api/ai/status').then(r => r.json()).then(setAi).catch(() => {}); }, []);
  const hasAi = ai.claude || ai.gemini;

  const make = async () => {
    if (!brandId) { notify('Önce üstten bir marka seçin.'); return; }
    setBusy(true); setDraft(null); setResearch(null); setMsgs([]);
    try {
      const r = await (await fetch('/api/calendars/draft', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode, brief, brandId }) })).json();
      if (!r.ok) { notify(r.error || 'Taslak üretilemedi.'); return; }
      setDraft(r.calendar); setWarn(r.warnings || []); setResearch(r.research || null);
    } catch { notify('Taslak üretilemedi.'); } finally { setBusy(false); }
  };
  const edit = async () => {
    if (!cmd.trim()) return;
    const body = editId && !draft ? { id: editId, commands: cmd } : { calendar: draft, commands: cmd };
    const r = await (await fetch('/api/calendars/edit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
    if (!r.ok) { notify(r.error || 'Düzenlenemedi.'); return; }
    setMsgs([...(r.applied || []), ...(r.errors || []).map((e: string) => '⚠ ' + e)]);
    if (draft) setDraft(r.calendar); else onEdited?.();
    if (!(r.errors || []).length) setCmd('');
  };
  const save = async () => {
    if (!draft) return;
    const r = await (await fetch('/api/calendars', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ calendar: { ...draft, research: undefined }, brandId }) })).json();
    if (!r.ok) { notify(r.error || 'Kaydedilemedi.'); return; }
    notify('Takvim kaydedildi.'); setDraft(null); onSaved(r.calendar.id);
  };
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-2 text-xs">
      <div className="flex flex-wrap items-center gap-2"><span className="font-semibold text-zinc-200">Yazıyla takvim</span>{!editId && <select value={brandId} onChange={e => setPick(e.target.value)} className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1">{brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select>}</div>
      <div className="text-zinc-400">Ayı, ritmi ve temaları yazın; her satır bir tema ya da tarihli bir kalem olabilir. Örnek: "Ocak 2027, haftada 3" ardından satırlar: "güven ve tecrübe", "Bursa mı İzmir mi?", "kış kampanyası", "12 Ocak: Başlık | Açıklama | CTA".</div>
      <textarea value={brief} onChange={e => setBrief(e.target.value)} rows={5} placeholder={'Ocak 2027, haftada 3\nkış hikâyeleri\nBursa mı İzmir mi?\nkış kampanyası\n12 Ocak: Yeni sezon | Kısa açıklama | Keşfet'} className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-zinc-100 outline-none" />
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1.5 text-zinc-300"><input type="radio" checked={mode === 'text'} onChange={() => setMode('text')} /> Yazdıklarımdan (API gerekmez)</label>
        <label className={`flex items-center gap-1.5 ${hasAi ? 'text-zinc-300' : 'text-zinc-600'}`}><input type="radio" disabled={!hasAi} checked={mode === 'ai'} onChange={() => setMode('ai')} /> Yapay zekâ araştırsın{hasAi ? '' : ' (Ayarlar\'dan anahtar girin)'}</label>
        <button onClick={make} disabled={busy || !brief.trim() && mode === 'text'} className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 cursor-pointer">{busy ? (mode === 'ai' ? 'Araştırıyor…' : 'Hazırlanıyor…') : 'Taslak oluştur'}</button>
      </div>
      {mode === 'ai' && <div className="text-zinc-500">Yapay zekâ modu web araması kullanır; kullanım anahtarınızın hesabından ücretlendirilir. Bir istek birkaç dakika sürebilir.</div>}
      {warn.map(w => <div key={w} className="text-amber-400">⚠ {w}</div>)}
      {research && (
        <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-2 space-y-1">
          <div className="font-semibold text-zinc-200">Araştırma özeti</div>
          <div className="text-zinc-300">{research.summary}</div>
          {research.findings.map(f => <div key={f} className="text-zinc-400">• {f}</div>)}
          {research.specialDays.length > 0 && <div className="text-zinc-400">Özel günler: {research.specialDays.map(d => `${d.date} ${d.name}`).join(' · ')}</div>}
          {research.limits.map(l => <div key={l} className="text-amber-400">Erişilemedi: {l}</div>)}
          {research.sources.length > 0 && <div className="text-zinc-500">Kaynaklar ({research.searches} arama): {research.sources.slice(0, 8).map(x => <a key={x.url} href={x.url} target="_blank" rel="noreferrer" className="mr-2 text-indigo-400 hover:underline">{x.title}</a>)}</div>}
        </div>
      )}
      {draft && (
        <div className="space-y-2">
          <div className="font-semibold text-zinc-200">{draft.title} · {draft.items.length} kalem</div>
          <div className="max-h-72 overflow-auto rounded-lg border border-zinc-800">
            {draft.items.map((it, i) => (
              <div key={it.id} className="flex gap-2 border-b border-zinc-800/60 px-2 py-1.5 text-zinc-300">
                <span className="w-5 text-zinc-500">{i + 1}</span><span className="w-20 shrink-0 text-zinc-400">{it.date}</span>
                <span className="w-28 shrink-0 text-indigo-300">{it.recipe}</span>
                <span className="flex-1"><b>{[it.copy.title, it.copy.title2].filter(Boolean).join(' / ')}</b>{it.copy.desc ? <span className="text-zinc-400"> — {it.copy.desc}</span> : null}{it.needs?.length ? <span className="text-amber-400"> · onay: {it.needs.join(', ')}</span> : null}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {(draft || editId) && (
        <div className="space-y-1">
          <div className="text-zinc-400">Yazıyla düzenle (her satır bir komut; numara listedeki sıradır, silmeleri alttan yukarı yapın): <span className="text-zinc-500">"3: başlık = Yeni başlık", "3: açıklama = …", "3: cta = …", "3: tarih = 15 Ocak", "3: düzen = foto-hero", "3: foto = hayır", "3: sil", "ekle: 20 Ocak | Başlık | Açıklama | CTA"</span></div>
          <textarea value={cmd} onChange={e => setCmd(e.target.value)} rows={3} className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-zinc-100 outline-none" />
          <div className="flex items-center gap-3">
            <button onClick={edit} className="rounded-lg bg-zinc-800 px-3 py-1.5 text-zinc-200 hover:bg-zinc-700 cursor-pointer">Uygula</button>
            {draft && <button onClick={save} className="rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-600 cursor-pointer">Takvimi kaydet</button>}
          </div>
          {msgs.map(m => <div key={m} className={m.startsWith('⚠') ? 'text-amber-400' : 'text-emerald-400'}>{m}</div>)}
        </div>
      )}
    </div>
  );
}

function PromptMaker({ notify, seed, brandId }: { notify: (m: string) => void; seed?: string; brandId?: string }) {
  const [desc, setDesc] = useState(seed || '');
  const [format, setFormat] = useState('post');
  const [recipe, setRecipe] = useState('foto-hero');
  const [veh, setVeh] = useState(false);
  const [out, setOut] = useState<FreeBrief | null>(null);
  const [angle, setAngle] = useState('three-quarter-low');
  const [light, setLight] = useState('');
  const [motion, setMotion] = useState('parked');
  const [photo, setPhoto] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [st, setSt] = useState<{ imageEdit: boolean; angles: [string, string][]; lights: [string, string][] }>({ imageEdit: false, angles: [], lights: [] });
  const [gen, setGen] = useState<{ image?: string; name?: string; busy?: boolean; error?: string; labelNote?: string }>({});
  useEffect(() => { if (seed) setDesc(seed); }, [seed]);
  useEffect(() => { fetch('/api/ai/status').then(r => r.json()).then(setSt).catch(() => {}); }, []);
  useEffect(() => { if (!brandId) return; fetch(`/api/brands/${brandId}/photo-names`).then(r => r.json()).then(r => { if (r.ok) { setPhotos(r.photos); setPhoto(p => p || r.photos[0] || ''); } }).catch(() => {}); }, [brandId]);
  const generate = async () => {
    if (!brandId) { notify('Önce marka seçin.'); return; }
    setGen({ busy: true });
    try {
      const r = await (await fetch(`/api/brands/${brandId}/scene/generate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ photo, description: desc, angle, light, motion, format, recipe }) })).json();
      if (!r.ok) setGen({ error: r.error || 'Üretilemedi.' }); else { setGen({ image: r.image, name: r.name, labelNote: r.labelNote }); notify('Görsel üretildi ve Üretilen klasörüne kaydedildi.'); }
    } catch { setGen({ error: 'Üretilemedi (bağlantı).' }); }
  };
  const make = async () => {
    const r = await (await fetch('/api/prompts/scene', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ description: desc, format, recipe, withVehicle: veh, brand_id: brandId, angle, light, motion }) })).json();
    if (!r.ok) { notify(r.error || 'Prompt üretilemedi.'); return; }
    setOut(r.brief);
  };
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-2">
      <div className="font-semibold text-zinc-200">Görsel Prompt Üretici (Firefly)</div>
      <div className="text-zinc-400">Ne istediğinizi Türkçe yazın. Tasarımın metin alanına uygun kompozisyon kuralıyla Firefly için hazır prompt üretilir.</div>
      <textarea value={desc} onChange={e => setDesc(e.target.value)} rows={2} placeholder="Örn: karlı bir dağ yolu, gün batımı, çam ormanı" className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-zinc-100 outline-none" />
      <div className="flex flex-wrap items-center gap-3">
        <select value={format} onChange={e => setFormat(e.target.value)} className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5"><option value="post">Post 4:5</option><option value="story">Story 9:16</option><option value="square">Kare 1:1</option></select>
        <select value={recipe} onChange={e => setRecipe(e.target.value)} className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5">{RECIPE_OPTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <label className="flex items-center gap-1.5 text-zinc-300"><input type="checkbox" checked={veh} onChange={e => setVeh(e.target.checked)} /> Referans fotoğraf yükleyeceğim (ana nesne korunsun)</label>
        <button onClick={make} className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-500 cursor-pointer">Prompt üret</button>
      </div>
      {veh && (
        <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-950/60 p-2">
          <div className="text-zinc-300">Referans fotoğraf korunur; açı, ışık ve ortam değişir.</div>
          <div className="flex flex-wrap items-center gap-2">
            <select value={photo} onChange={e => setPhoto(e.target.value)} className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5">{photos.length ? photos.map(p => <option key={p} value={p}>{p}</option>) : <option value="">(fotoğraf yok)</option>}</select>
            <select value={angle} onChange={e => setAngle(e.target.value)} className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5">{st.angles.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            <select value={light} onChange={e => setLight(e.target.value)} className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5">{st.lights.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            <select value={motion} onChange={e => setMotion(e.target.value)} className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5"><option value="parked">Duruyor</option><option value="driving">Yolda gidiyor (hareket bulanıklığı)</option></select>
            <button onClick={generate} disabled={!st.imageEdit || gen.busy || !photo} className="rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-600 disabled:opacity-50 cursor-pointer">{gen.busy ? 'Üretiyor…' : 'Uygulama içinde üret (Gemini)'}</button>
          </div>
          {!st.imageEdit && <div className="text-amber-400">Bu özellik için Ayarlar'dan Gemini anahtarı girin. Anahtarı sohbete yazmayın.</div>}
          {gen.error && <div className="text-red-400">{gen.error}</div>}
          {gen.image && <div className="space-y-1"><img src={gen.image} alt="Üretilen sahne" className="max-h-96 rounded-lg border border-zinc-700" /><div className="text-emerald-400">Kaydedildi: Üretilen/{gen.name}. Takvim kaleminin sahnesi olarak kullanmak için dosya adı "kalemid-format-sahne" ile başlamalı ya da fotoğraf seçici kendisi uygun bulur.</div><div className="text-zinc-500">{gen.labelNote} Plaka bulanık olmalı; okunuyorsa Photoshop'ta kapatın.</div></div>}
        </div>
      )}
      {out && (
        <div className="space-y-2">
          <div className="whitespace-pre-wrap rounded bg-zinc-950 p-2 text-[11px] text-zinc-200">{out.prompt}</div>
          <button onClick={() => { navigator.clipboard?.writeText(out.prompt); notify('Prompt kopyalandı.'); }} className="text-indigo-400 hover:underline cursor-pointer">Prompt'u kopyala</button>
          <div className="text-zinc-500">{out.note}</div>
          <ul className="list-disc pl-4 text-zinc-400">{out.checklist.map(c => <li key={c}>{c}</li>)}</ul>
          <div className="text-zinc-500">{out.labelNote}</div>
        </div>
      )}
    </div>
  );
}

export default function PsCalendar({ psConnected, notify }: { psConnected: boolean; notify: (m: string) => void }) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [job, setJob] = useState<JobState | null>(null);
  const [price, setPrice] = useState('');
  const [campaign, setCampaign] = useState(false);
  const [permit, setPermit] = useState(false);
  const [seed, setSeed] = useState('');
  const [cals, setCals] = useState<CalItem[]>([]);
  const [calId, setCalId] = useState('');
  const [brands, setBrands] = useState<BrandItem[]>([]);
  const timer = useRef<number | undefined>(undefined);

  const loadList = async (pick?: string) => {
    try {
      const l: CalItem[] = await (await fetch('/api/calendars')).json();
      setCals(l);
      setCalId(prev => pick || (l.some(c => c.id === prev) ? prev : l[0]?.id || ''));
      if (!l.length) setPlan(null);
    } catch { notify('Takvim listesi yüklenemedi.'); }
  };
  const load = async () => {
    if (!calId) return;
    try { setPlan(await (await fetch(`/api/calendars/${calId}`)).json()); } catch { notify('Takvim yüklenemedi.'); }
  };
  useEffect(() => { fetch('/api/brands').then(r => r.json()).then(setBrands).catch(() => {}); loadList(); }, []);
  const setBrand = async (brandId: string) => {
    await fetch(`/api/calendars/${calId}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId }) });
    await loadList(calId); load();
  };
  const importFile = async (f: File | undefined) => {
    if (!f) return;
    let json: unknown;
    try { json = JSON.parse(await f.text()); } catch { notify('Dosya geçerli bir JSON değil.'); return; }
    const r = await (await fetch('/api/calendars', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ calendar: json, brandId: cals.find(c => c.id === calId)?.brandId || brands[0]?.id || '' }) })).json();
    if (!r.ok) { notify(r.error || 'İçe aktarılamadı.'); return; }
    notify(`${r.calendar.items} kalemlik takvim eklendi. Üstten markasını seçin.`);
    loadList(r.calendar.id);
  };
  const removeCal = async () => { if (!calId || !window.confirm('Bu takvim silinsin mi? (Üretilmiş dosyalar silinmez.)')) return; await fetch(`/api/calendars/${calId}`, { method: 'DELETE' }); setPlan(null); loadList(); };
  useEffect(() => { load(); }, [calId]);
  useEffect(() => () => window.clearInterval(timer.current), []);

  const run = async (itemIds?: string[], onlyMissing = false, refresh = false) => {
    if (!psConnected) { notify('Önce Photoshop eklentisini bağlayın.'); return; }
    const provided = { price: price.trim() || undefined, kampanya: campaign || undefined, izin: permit || undefined };
    const r = await (await fetch(`/api/calendars/${calId}/run`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ itemIds, onlyMissing, refresh, provided }) })).json();
    if (!r.ok) { notify(r.error || 'Başlatılamadı.'); return; }
    notify(`${r.total} tasarım üretiliyor.`);
    window.clearInterval(timer.current);
    timer.current = window.setInterval(async () => {
      const j = await (await fetch(`/api/calendars/jobs/${r.jobId}`)).json();
      setJob(j);
      if (j.state !== 'running') { window.clearInterval(timer.current); load(); notify(j.state === 'done' ? 'Takvim üretimi bitti.' : `Durdu: ${j.error}`); }
    }, 2000);
  };

  const picker = (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 flex flex-wrap items-center gap-2 text-xs">
      <span className="font-semibold text-zinc-200">Takvim</span>
      <select value={calId} onChange={e => setCalId(e.target.value)} className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5">{cals.length ? cals.map(c => <option key={c.id} value={c.id}>{c.title} ({c.items})</option>) : <option value="">Takvim yok</option>}</select>
      <span className="text-zinc-400">Marka</span>
      <select value={cals.find(c => c.id === calId)?.brandId || ''} onChange={e => setBrand(e.target.value)} disabled={!calId} className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5"><option value="">Seçin…</option>{brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
      <label className="rounded-lg bg-zinc-800 px-3 py-1.5 text-zinc-200 hover:bg-zinc-700 cursor-pointer">Takvim içe aktar (JSON)<input type="file" accept=".json,application/json" className="hidden" onChange={e => { importFile(e.target.files?.[0]); e.target.value = ''; }} /></label>
      {calId && <button onClick={removeCal} className="text-zinc-500 hover:text-red-400 cursor-pointer">Sil</button>}
    </div>
  );
  if (!cals.length) return <div className="space-y-4 text-xs">{picker}<div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 text-zinc-400">Henüz takvim yok. Bir takvim JSON dosyasını içe aktarın, sonra markasını seçin. Takvimler ve markalar tamamen size aittir; uygulama içinde hazır marka verisi yoktur.</div><TextCalendar notify={notify} brandId="" brands={brands} onSaved={id => loadList(id)} /><PromptMaker notify={notify} /></div>;
  if (!plan) return <div className="space-y-4 text-xs">{picker}<div className="text-zinc-400">Takvim yükleniyor…</div></div>;
  const total = plan.jobs.length, done = plan.jobs.filter(j => j.done).length;
  const byDate = new Map<string, Job[]>();
  plan.jobs.forEach(j => byDate.set(j.date, [...(byDate.get(j.date) || []), j]));

  return (
    <div className="space-y-4 text-xs">
      {picker}
      {!plan.brandReady && <div className="rounded-xl border border-amber-700/50 bg-amber-950/30 p-3 text-amber-300">Bu takvim için bir marka seçin. Logo, renk, font ve fotoğraflar seçtiğiniz markanın Marka Kiti'nden gelir.</div>}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
        <div className="text-sm font-semibold text-white">{plan.calendar.title}</div>
        <div className="mt-1 text-zinc-400">{plan.calendar.rhythm}. Üretilen tasarımlar katmanlı PSD + PNG olarak çıktı klasörüne yazılır.</div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button onClick={() => run()} className="rounded-lg bg-indigo-600 px-3 py-2 font-semibold text-white hover:bg-indigo-500 cursor-pointer">Tüm ayı üret</button>
          <button onClick={() => run(undefined, false, true)} className="rounded-lg bg-emerald-700 px-3 py-2 text-white hover:bg-emerald-600 cursor-pointer">Fotoğrafları / onayları uygula</button>
          <button onClick={() => run(undefined, true)} className="rounded-lg bg-zinc-800 px-3 py-2 text-zinc-200 hover:bg-zinc-700 cursor-pointer">Yalnızca eksikleri üret</button>
          <span className="text-zinc-400">{done}/{total} hazır · Marka klasöründe {plan.photoCount} fotoğraf</span>
        </div>
        {job && (
          <div className="mt-3">
            <div className="h-1.5 rounded bg-zinc-800"><div className="h-1.5 rounded bg-emerald-500" style={{ width: `${job.total ? (job.done / job.total) * 100 : 0}%` }} /></div>
            <div className="mt-1 text-zinc-400">{job.done}/{job.total} · {job.state === 'running' ? 'üretiliyor' : job.state === 'done' ? 'bitti' : 'durdu'}{job.results.filter(r => !r.ok).length ? ` · ${job.results.filter(r => !r.ok).length} hata` : ''}</div>
          </div>
        )}
      </div>

      <TextCalendar notify={notify} brandId={cals.find(c => c.id === calId)?.brandId || ''} brands={brands} onSaved={id => loadList(id)} editId={calId} onEdited={load} />

      <PromptMaker notify={notify} seed={seed} brandId={plan.vaultInfo?.brandId} />

      {plan.vaultInfo && (
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 text-zinc-300 space-y-1">
          <div className="font-semibold text-zinc-200">Kullanılan marka klasörü: {plan.vaultInfo.brandName}</div>
          {plan.vaultInfo.logos.length ? plan.vaultInfo.logos.map(l => (
            <div key={l.name} className="text-emerald-400">Logo: {l.name} — {KIND[l.kind] || l.kind}{l.role ? ` · ${l.role}` : ''}{l.boxed ? ' · arka planı saydam değil, kutu gibi görünebilir' : ''}</div>
          )) : <div className="text-amber-400">Logo bulunamadı — .png olarak Marka Kiti → Logo klasörüne yükleyin</div>}
          <div className={plan.vaultInfo.photos.length ? 'text-emerald-400' : 'text-amber-400'}>Fotoğraf: {plan.vaultInfo.photos.length ? plan.vaultInfo.photos.map(p => `${p.name}${p.size ? ` (${p.orientation === 'landscape' ? 'yatay' : p.orientation === 'portrait' ? 'dikey' : 'kare'} ${p.size})` : ''}`).join(', ') : 'bulunamadı'}</div>
          {plan.vaultInfo.photos.some(p => p.subject) && <div className="text-zinc-400">İçerik etiketleri: {plan.vaultInfo.photos.filter(p => p.subject).map(p => `${p.name} → ${p.subject}`).join(', ')}</div>}
          {plan.vaultInfo.photos.length > 0 && <button onClick={async () => { const r = await (await fetch(`/api/brands/${plan.vaultInfo!.brandId}/photos/tag`, { method: 'POST' })).json(); notify(r.ok ? `${r.tagged} fotoğraf etiketlendi${r.remaining ? `, ${r.remaining} kaldı (tekrar basın)` : ''}${r.failures?.length ? ' · ' + r.failures[0] : ''}` : r.error); load(); }} className="text-indigo-400 hover:underline cursor-pointer">Fotoğrafları yapay zekâ ile etiketle</button>}
          <div className="text-zinc-400">Ana renk: {plan.vaultInfo.primary || 'kitte yok (markanın kayıtlı rengi kullanılır)'}</div>
        </div>
      )}

      {plan.readiness && (
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
          <div className="mb-2 font-semibold text-zinc-200">Marka Kiti hazırlığı: {plan.readiness.score}/{plan.readiness.total} <span className="font-normal text-zinc-500">(Müşteri & Marka Merkezi &gt; Marka Kiti)</span></div>
          {plan.readiness.items.map(i => <div key={i.key} className={i.ok ? 'text-emerald-400' : 'text-amber-400'}>{i.ok ? '✓' : '○'} {i.label}{i.ok ? '' : ` — ${i.hint}`}</div>)}
        </div>
      )}

      <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
        <div className="mb-2 font-semibold text-zinc-200">Taslak kalemler ({[...new Set(plan.jobs.filter(j => j.draft.length).map(j => j.id))].length})</div>
        <div className="mb-3 text-zinc-400">Bu kalemler bilgi beklerken de taslak olarak üretilir. Bilgiyi girip "Fotoğrafları / onayları uygula"ya basınca yenilenir (↻ = yenilenecek).</div>
        <div className="flex flex-wrap items-center gap-3">
          <input value={price} onChange={e => setPrice(e.target.value)} placeholder="Kampanya fiyatı (örn. 499 TL)" className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-zinc-100 outline-none" />
          <label className="flex items-center gap-1.5 text-zinc-300"><input type="checkbox" checked={campaign} onChange={e => setCampaign(e.target.checked)} /> Kampanya onaylı</label>
          <label className="flex items-center gap-1.5 text-zinc-300"><input type="checkbox" checked={permit} onChange={e => setPermit(e.target.checked)} /> Sponsorluk görseli izni var</label>
        </div>
      </div>

      <div className="grid gap-2 md:grid-cols-2">
        {[...byDate.entries()].map(([date, jobs]) => (
          <div key={date} className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-3">
            <div className="flex items-center justify-between"><span className="font-semibold text-zinc-100">{date}</span><span className="text-zinc-500">{plan.calendar.pillars[jobs[0].pillar]}</span></div>
            <div className="mt-1 text-zinc-300">{jobs[0].copy.title}</div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-300">{jobs[0].recipe}</span>
              {jobs.map(j => <span key={j.format} className={`rounded px-1.5 py-0.5 ${j.done ? 'bg-emerald-900/50 text-emerald-300' : 'bg-zinc-800 text-zinc-400'}`}>{j.format}{j.done ? (j.stale ? ' ↻' : ' ✓') : ''}</span>)}
              {jobs[0].heroName && <span className="text-zinc-500">foto: {jobs[0].heroName}</span>}
              {!jobs[0].brief && <button onClick={() => { setSeed(jobs[0].copy.title); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="text-zinc-400 hover:underline cursor-pointer">görsel prompt'u</button>}
              {jobs[0].caption && <button onClick={() => { navigator.clipboard?.writeText(jobs[0].caption!); notify('Açıklama kopyalandı.'); }} className="text-zinc-400 hover:underline cursor-pointer">açıklama</button>}
              <button onClick={() => run([jobs[0].id])} className="ml-auto text-indigo-400 hover:underline cursor-pointer">üret</button>
            </div>
            {jobs.map(j => j.brief && (
              <details key={j.format + 'b'} className="mt-2 rounded-lg bg-zinc-950/60 p-2">
                <summary className="cursor-pointer text-indigo-300">Sahne brief'i ({j.format}, {j.brief.aspect}){j.ai ? ' · görsel yüklendi' : ''}</summary>
                <div className="mt-2 space-y-2 text-zinc-300">
                  <div className="whitespace-pre-wrap rounded bg-zinc-900 p-2 text-[11px]">{j.brief.prompt}</div>
                  <button onClick={() => { navigator.clipboard?.writeText(j.brief!.prompt); notify('Brief kopyalandı.'); }} className="text-indigo-400 hover:underline cursor-pointer">Brief'i kopyala</button>
                  <div className="text-zinc-400">{j.brief.sourceHint}</div>
                  <ul className="list-disc pl-4 text-zinc-400">{j.brief.checklist.map(c => <li key={c}>{c}</li>)}</ul>
                  <div className="text-amber-300">{j.brief.saveAs}</div>
                  <div className="text-zinc-500">{j.brief.labelNote}</div>
                </div>
              </details>
            ))}
            {jobs.some(j => j.warnings.length > 0) && <div className="mt-1 text-amber-400">{jobs[0].warnings[0]}</div>}
          </div>
        ))}
      </div>
    </div>
  );
}

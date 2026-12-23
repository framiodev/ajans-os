import { useState } from 'react';
import { Sparkles, Search, CheckCircle2, Palette, Type, Users, Compass, ExternalLink, Plus } from 'lucide-react';

interface ResearchResult {
  mode: string;
  name: string;
  sector: string;
  summary: string;
  targetAudience: string;
  tone: string;
  colors: { primary: string; secondary: string; accent: string };
  fonts: { heading: string; body: string; rationale: string; matchedInstalled: string[] };
  forbiddenWords: string[];
  contentPillars: { name: string; description: string; ratio: number }[];
  competitorInsights: { name: string; strength: string; visualStyle: string }[];
  designConcepts: { title: string; style: string; recipeId: string; mood: string; hook: string }[];
  guidelinesMd: string;
  sources: { title: string; url: string }[];
}

interface Props {
  onBrandCreated: (brandId: string) => void;
  onSelectConcept: (concept: { recipeId: string; title: string; hook: string }) => void;
}

export default function BrandResearchPanel({ onBrandCreated, onSelectConcept }: Props) {
  const [name, setName] = useState('');
  const [sector, setSector] = useState('');
  const [website, setWebsite] = useState('');
  const [refs, setRefs] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ResearchResult | null>(null);

  async function runResearch() {
    if (!name.trim()) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/brands/research', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          sector: sector.trim(),
          website: website.trim(),
          referenceAccounts: refs.split(/[,\n]+/).map(s => s.trim()).filter(Boolean)
        })
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || 'Araştırma başarısız');
      setResult(data.research);
    } catch (e: any) {
      setError(e.message || 'Bir hata oluştu');
    } finally {
      setLoading(false);
    }
  }

  async function createBrandFromResearch() {
    if (!result) return;
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/brands', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: result.name,
          sector: result.sector,
          tone: result.tone,
          primary_color: result.colors.primary,
          secondary_color: result.colors.secondary,
          accent_color: result.colors.accent,
          font_family: result.fonts.heading,
          website: website.trim(),
          brand_guidelines_md: result.guidelinesMd
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Marka kaydedilemedi');
      onBrandCreated(data.id);
    } catch (e: any) {
      setError(e.message || 'Marka oluşturulamadı');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 text-xs font-medium mb-2">
            <Sparkles className="w-3.5 h-3.5" /> Ajans Strateji & Marka Araştırmacısı
          </div>
          <h2 className="text-2xl font-semibold tracking-tight text-white">Markayı Söyle, Ajans Araştırsın</h2>
          <p className="text-sm text-zinc-400 mt-1">
            Marka adını ve varsa referans hesapları yaz; yapay zekâ sektörü, rakipleri, uygun fontları, renk paletini ve kreatif konseptleri çıkarsın.
          </p>
        </div>
      </div>

      <div className="studio-card rounded-2xl p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">Marka Adı *</label>
            <input
              value={name}
              onChange={e => setName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && runResearch()}
              placeholder="ör. Kale Seyahat, Luma Coffee..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">Sektör (opsiyonel)</label>
            <input
              value={sector}
              onChange={e => setSector(e.target.value)}
              placeholder="ör. Şehirlerarası Ulaşım, Specialty Kahve"
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">Web Sitesi (opsiyonel)</label>
            <input
              value={website}
              onChange={e => setWebsite(e.target.value)}
              placeholder="https://..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        <div className="flex flex-col md:flex-row gap-3 items-end">
          <div className="flex-1 w-full">
            <label className="block text-xs text-zinc-400 mb-1.5">Referans / Rakip Hesaplar (virgülle ayırın)</label>
            <input
              value={refs}
              onChange={e => setRefs(e.target.value)}
              placeholder="ör. @varanturizm, @thy, @bluebottlecoffee"
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <button
            onClick={runResearch}
            disabled={loading || !name.trim()}
            className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center gap-2 transition cursor-pointer shrink-0"
          >
            <Search className="w-4 h-4" />
            {loading ? 'Araştırılıyor...' : 'Markayı Araştır'}
          </button>
        </div>

        {error && <div className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-2">{error}</div>}
      </div>

      {result && (
        <div className="space-y-5">
          <div className="studio-card rounded-2xl p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-indigo-500/30">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-semibold text-white">{result.name}</h3>
                <span className="text-xs px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300">{result.sector}</span>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                  {result.mode === 'offline' ? 'Çevrimdışı Taslak' : result.mode === 'gemini_search' ? 'Gemini Web Araştırması' : 'Claude Web Araştırması'}
                </span>
              </div>
              <p className="text-sm text-zinc-300 leading-relaxed">{result.summary}</p>
            </div>
            <button
              onClick={createBrandFromResearch}
              disabled={saving}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium inline-flex items-center gap-2 shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {saving ? 'Kaydediliyor...' : 'Marka Olarak Kaydet'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="studio-card rounded-2xl p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-400 uppercase tracking-wider">
                <Palette className="w-3.5 h-3.5 text-indigo-400" /> Renk Paleti
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(['primary', 'secondary', 'accent'] as const).map(k => (
                  <div key={k} className="rounded-xl p-2 bg-zinc-950 border border-zinc-800 text-center">
                    <div className="h-10 rounded-lg mb-1.5 border border-white/10" style={{ backgroundColor: result.colors[k] }} />
                    <div className="text-[11px] font-mono text-zinc-300">{result.colors[k]}</div>
                    <div className="text-[10px] text-zinc-500 capitalize">{k}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="studio-card rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-400 uppercase tracking-wider">
                <Type className="w-3.5 h-3.5 text-indigo-400" /> Tipografi Önerisi
              </div>
              <div className="text-sm text-white">
                <div><span className="text-zinc-500">Başlık:</span> <span className="font-semibold">{result.fonts.heading}</span></div>
                <div><span className="text-zinc-500">Gövde:</span> <span className="font-medium">{result.fonts.body}</span></div>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">{result.fonts.rationale}</p>
              {result.fonts.matchedInstalled?.length > 0 && (
                <div className="text-[11px] text-emerald-400 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Photoshop'ta yüklü: {result.fonts.matchedInstalled.join(', ')}
                </div>
              )}
            </div>

            <div className="studio-card rounded-2xl p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-400 uppercase tracking-wider">
                <Users className="w-3.5 h-3.5 text-indigo-400" /> Kitle & Ses Tonu
              </div>
              <div className="text-xs text-zinc-300"><span className="text-zinc-500">Hedef:</span> {result.targetAudience}</div>
              <div className="text-xs text-zinc-300"><span className="text-zinc-500">Ton:</span> {result.tone}</div>
              {result.forbiddenWords.length > 0 && (
                <div className="pt-1 flex flex-wrap gap-1">
                  {result.forbiddenWords.map(w => (
                    <span key={w} className="text-[10px] px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-300 border border-rose-500/20">✕ {w}</span>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="studio-card rounded-2xl p-4 space-y-3">
              <div className="text-xs font-medium text-zinc-400 uppercase tracking-wider">Kreatif Tasarım Konseptleri</div>
              <div className="space-y-2.5">
                {result.designConcepts.map((c, i) => (
                  <div key={i} className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800 flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-sm font-medium text-white">{c.title}</div>
                      <div className="text-xs text-zinc-400">{c.style} · <span className="text-indigo-300">{c.mood}</span></div>
                      <div className="text-xs text-zinc-300 italic">“{c.hook}”</div>
                    </div>
                    <button
                      onClick={() => onSelectConcept({ recipeId: c.recipeId, title: c.title, hook: c.hook })}
                      className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-indigo-600 text-xs text-white transition shrink-0 cursor-pointer"
                    >
                      Stüdyo'da Aç
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="studio-card rounded-2xl p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-400 uppercase tracking-wider">
                <Compass className="w-3.5 h-3.5 text-indigo-400" /> Referans & Rakip Analizi
              </div>
              <div className="space-y-2.5">
                {result.competitorInsights.map((c, i) => (
                  <div key={i} className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800 space-y-1">
                    <div className="text-sm font-medium text-white">{c.name}</div>
                    <div className="text-xs text-zinc-400"><span className="text-zinc-500">Güçlü Yön:</span> {c.strength}</div>
                    <div className="text-xs text-zinc-300"><span className="text-zinc-500">Görsel Dil:</span> {c.visualStyle}</div>
                  </div>
                ))}
              </div>
              {result.sources?.length > 0 && (
                <div className="pt-2 border-t border-zinc-800/80 flex flex-wrap gap-2">
                  {result.sources.map((s, i) => (
                    <a key={i} href={s.url} target="_blank" rel="noreferrer" className="text-[11px] text-indigo-400 hover:underline inline-flex items-center gap-1">
                      <ExternalLink className="w-3 h-3" /> {s.title || 'Kaynak'}
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

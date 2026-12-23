import { useEffect, useState } from 'react';
import { Upload, Sparkles, Trash2, Wand2, Eye } from 'lucide-react';

export interface ReferenceItem {
  id: string;
  brand_id: string;
  account_handle: string;
  style_name: string;
  base_recipe_id: string;
  image_path: string;
  notes: string;
  analysis: {
    mode?: string;
    styleName: string;
    mood: string;
    baseRecipeId: string;
    palette: { bg: string; surface: string; text: string; accent: string };
    typography: { headingWeight: string; alignment: string; suggestedFont: string };
    effects: { vignette: boolean; grain: boolean; gradientOverlay: boolean; glassCard: boolean; dropShadow: boolean; colorGrade: string };
    layoutNotes: string;
    doList: string[];
    dontList: string[];
  } | null;
}

interface Props {
  brandId: string;
  brandName: string;
  onApplyToStudio: (ref: ReferenceItem) => void;
}

export default function ReferenceStudioPanel({ brandId, brandName, onApplyToStudio }: Props) {
  const [items, setItems] = useState<ReferenceItem[]>([]);
  const [accountHandle, setAccountHandle] = useState('');
  const [notes, setNotes] = useState('');
  const [previewDataUrl, setPreviewDataUrl] = useState('');
  const [imageBase64, setImageBase64] = useState('');
  const [mimeType, setMimeType] = useState('image/png');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function loadRefs() {
    if (!brandId) return;
    const res = await fetch(`/api/brands/${brandId}/references`);
    if (res.ok) setItems(await res.json());
  }

  useEffect(() => { loadRefs(); }, [brandId]);

  function onFileChange(file: File | undefined) {
    if (!file) return;
    setMimeType(file.type || 'image/png');
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result || '');
      setPreviewDataUrl(url);
      setImageBase64(url.includes(',') ? url.split(',')[1] : url);
    };
    reader.readAsDataURL(file);
  }

  async function analyze() {
    if (!brandId || !imageBase64) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/brands/${brandId}/references/analyze`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ imageBase64, mimeType, accountHandle: accountHandle.trim(), notes: notes.trim() })
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || 'Analiz başarısız');
      setAccountHandle('');
      setNotes('');
      setPreviewDataUrl('');
      setImageBase64('');
      await loadRefs();
    } catch (e: any) {
      setError(e.message || 'Hata oluştu');
    } finally {
      setLoading(false);
    }
  }

  async function remove(refId: string) {
    await fetch(`/api/brands/${brandId}/references/${refId}`, { method: 'DELETE' });
    setItems(prev => prev.filter(x => x.id !== refId));
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div>
        <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs font-medium mb-2">
          <Eye className="w-3.5 h-3.5" /> Referans & Görsel Dil Stüdyosu
        </div>
        <h2 className="text-2xl font-semibold tracking-tight text-white">Referans Tasarımdan Otomatik Tarif Çıkar</h2>
        <p className="text-sm text-zinc-400 mt-1">
          Beğendiğin bir reklam, rakip hesap gönderisi veya moodboard görseli yükle. Yapay zekâ tipografi, renk tonlaması ve efektleri çözümleyip <span className="text-zinc-200">{brandName || 'markan'}</span> için Photoshop tarifine dönüştürsün.
        </p>
      </div>

      <div className="studio-card rounded-2xl p-5 grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
        <label className="md:col-span-4 border-2 border-dashed border-zinc-800 hover:border-indigo-500/60 rounded-xl p-4 flex flex-col items-center justify-center text-center cursor-pointer min-h-[170px] bg-zinc-950/60 transition">
          <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={e => onFileChange(e.target.files?.[0])} />
          {previewDataUrl ? (
            <img src={previewDataUrl} alt="Referans" className="max-h-40 rounded-lg object-contain" />
          ) : (
            <>
              <Upload className="w-7 h-7 text-zinc-500 mb-2" />
              <span className="text-xs font-medium text-zinc-300">Referans görsel seç veya bırak</span>
              <span className="text-[11px] text-zinc-500 mt-0.5">PNG, JPG veya WebP</span>
            </>
          )}
        </label>

        <div className="md:col-span-8 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Kaynak Hesap / Marka (opsiyonel)</label>
              <input
                value={accountHandle}
                onChange={e => setAccountHandle(e.target.value)}
                placeholder="ör. @varanturizm veya Behance"
                className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Sanat Yönetmeni Notu</label>
              <input
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="ör. Başlık ağırlığı ve koyu sinematik tonu çok iyi"
                className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          {error && <div className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-2">{error}</div>}

          <button
            onClick={analyze}
            disabled={loading || !imageBase64 || !brandId}
            className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center gap-2 cursor-pointer transition"
          >
            <Sparkles className="w-4 h-4" />
            {loading ? 'Görsel Dil Çözümleniyor...' : 'Stili Analiz Et & Kaydet'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {items.map(item => (
          <div key={item.id} className="studio-card rounded-2xl p-4 flex gap-4">
            {item.image_path ? (
              <img
                src={`/api/asset-file?path=${encodeURIComponent(item.image_path)}`}
                alt={item.style_name}
                className="w-28 h-36 object-cover rounded-xl border border-zinc-800 shrink-0 bg-zinc-950"
              />
            ) : (
              <div className="w-28 h-36 rounded-xl bg-zinc-900 border border-zinc-800 shrink-0" />
            )}
            <div className="flex-1 min-w-0 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-white truncate">{item.style_name}</h4>
                  <div className="text-[11px] text-zinc-400">
                    {item.account_handle && <span className="text-indigo-300 mr-2">{item.account_handle}</span>}
                    Tarif: <span className="font-mono text-zinc-300">{item.base_recipe_id}</span>
                  </div>
                </div>
                <button onClick={() => remove(item.id)} className="text-zinc-500 hover:text-rose-400 p-1 cursor-pointer">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              {item.analysis && (
                <>
                  <p className="text-xs text-zinc-300 line-clamp-2">{item.analysis.layoutNotes}</p>
                  <div className="flex items-center gap-1.5">
                    {Object.values(item.analysis.palette).map((c, idx) => (
                      <span key={idx} className="w-4 h-4 rounded-full border border-white/20" style={{ backgroundColor: c }} title={c} />
                    ))}
                    <span className="text-[11px] text-zinc-400 ml-1">
                      {item.analysis.typography.suggestedFont} · {item.analysis.effects.colorGrade}
                    </span>
                  </div>
                </>
              )}

              <div className="pt-1">
                <button
                  onClick={() => onApplyToStudio(item)}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600/90 hover:bg-indigo-500 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Wand2 className="w-3.5 h-3.5" /> Bu Stille Stüdyo'da Üret
                </button>
              </div>
            </div>
          </div>
        ))}
        {items.length === 0 && (
          <div className="md:col-span-2 text-center py-10 text-sm text-zinc-500 studio-card rounded-2xl">
            Bu marka için henüz analiz edilmiş referans yok. Yukarıdan bir tasarım yükleyerek başlayın.
          </div>
        )}
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Globe, Copy, Power, Check } from 'lucide-react';

interface TunnelState {
  status: 'stopped' | 'starting' | 'running' | 'error';
  url: string;
  mcpUrl: string;
  error: string;
  token?: string;
}

export default function RemoteTunnelCard({ notify }: { notify: (msg: string) => void }) {
  const [tunnel, setTunnel] = useState<TunnelState>({ status: 'stopped', url: '', mcpUrl: '', error: '' });
  const [copied, setCopied] = useState('');

  async function refresh() {
    try {
      const res = await fetch('/api/tunnel/status');
      if (res.ok) setTunnel(await res.json());
    } catch {}
  }

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 2500);
    return () => clearInterval(t);
  }, []);

  async function toggle() {
    const endpoint = tunnel.status === 'running' || tunnel.status === 'starting' ? '/api/tunnel/stop' : '/api/tunnel/start';
    const res = await fetch(endpoint, { method: 'POST' });
    if (res.ok) {
      const data = await res.json();
      setTunnel(data);
      notify(endpoint.endsWith('start') ? 'Uzaktan erişim tüneli başlatılıyor...' : 'Uzaktan erişim tüneli kapatıldı.');
    }
  }

  function copyText(val: string, label: string) {
    navigator.clipboard?.writeText(val);
    setCopied(label);
    notify(`${label} kopyalandı.`);
    setTimeout(() => setCopied(''), 2000);
  }

  const active = tunnel.status === 'running' || tunnel.status === 'starting';

  return (
    <div className="p-4 rounded-xl bg-zinc-950 border border-white/[0.08] space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Globe className="w-4 h-4 text-indigo-400" />
          <span className="font-semibold text-white">Uzaktan Erişim (Antigravity MCP Tüneli)</span>
        </div>
        <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
          tunnel.status === 'running' ? 'bg-emerald-500/15 text-emerald-300' :
          tunnel.status === 'starting' ? 'bg-amber-500/15 text-amber-300' :
          tunnel.status === 'error' ? 'bg-rose-500/15 text-rose-300' :
          'bg-zinc-800 text-zinc-400'
        }`}>
          {tunnel.status === 'running' ? 'Aktif' : tunnel.status === 'starting' ? 'Başlatılıyor...' : tunnel.status === 'error' ? 'Hata' : 'Kapalı'}
        </span>
      </div>

      <p className="text-[11px] text-zinc-400 leading-relaxed">
        Terminal açmadan tek tıkla güvenli Cloudflare tüneli başlatın. Başka bir cihazdan veya uzaktan Antigravity MCP üzerinden Photoshop'unuza erişebilirsiniz.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={async () => {
            const res = await fetch('/api/mcp/install-antigravity', { method: 'POST' });
            const d = await res.json();
            if (d.ok) notify('Antigravity MCP kuruldu! Yeni bir yerel sohbet açın.');
            else notify(`Kurulum hatası: ${d.error}`);
          }}
          className="px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition bg-emerald-600 hover:bg-emerald-500 text-white"
        >
          Antigravity'ye Tek Tıkla Kur
        </button>
        <button
          onClick={toggle}
          className={`px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition ${
            active ? 'bg-rose-600 hover:bg-rose-500 text-white' : 'bg-indigo-600 hover:bg-indigo-500 text-white'
          }`}
        >
          <Power className="w-3.5 h-3.5" />
          {active ? 'Tüneli Durdur' : 'Uzaktan Erişimi Başlat'}
        </button>
      </div>

      {tunnel.error && (
        <div className="text-[11px] text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-2">
          {tunnel.error}
        </div>
      )}

      {tunnel.mcpUrl && (
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-zinc-900 border border-white/[0.08]">
            <div className="truncate">
              <div className="text-[10px] text-zinc-500">MCP URL</div>
              <div className="font-mono text-[11px] text-emerald-300 truncate">{tunnel.mcpUrl}</div>
            </div>
            <button onClick={() => copyText(tunnel.mcpUrl, 'MCP URL')} className="p-1.5 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-200 cursor-pointer shrink-0">
              {copied === 'MCP URL' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
          {tunnel.token && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-zinc-900 border border-white/[0.08]">
              <div className="truncate">
                <div className="text-[10px] text-zinc-500">Authorization Header</div>
                <div className="font-mono text-[11px] text-zinc-300 truncate">Bearer {tunnel.token}</div>
              </div>
              <button onClick={() => copyText(`Bearer ${tunnel.token}`, 'Bearer Token')} className="p-1.5 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-200 cursor-pointer shrink-0">
                {copied === 'Bearer Token' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

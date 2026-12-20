// AjansOS MCP sunucusu (stdio). Çalışan AjansOS uygulamasına 127.0.0.1 üzerinden bağlanır;
// uygulamanın köprüsünü ve işlem şemalarını kullanır. Serbest JSX/batchPlay aracı YOKTUR.
// Kullanım: node backend/mcp/mcpServer.mjs   (AjansOS uygulaması açık olmalı)
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const BASE = `http://127.0.0.1:${process.env.AJANSOS_PORT || 4010}`;
let token = null;

async function api(path, body) {
  if (!token) {
    const info = await fetch(`${BASE}/api/ps/info`).then(r => r.json());
    token = info.token;
  }
  const r = await fetch(`${BASE}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-ajans-token': token }, body: JSON.stringify(body || {}) });
  const j = await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
  if (!j.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}

// Katman ağacı özeti: her işlemden sonra istemci durumu görsün.
export function summarize(snapshot) {
  if (!snapshot) return 'Belge yok.';
  const layers = snapshot.layers || snapshot.tree || [];
  const lines = [];
  const walk = (ls, d) => { for (const l of ls || []) { lines.push(`${'  '.repeat(d)}- ${l.name}${l.kind ? ` [${l.kind}]` : ''}${l.bounds ? ` ${JSON.stringify(l.bounds)}` : ''}`); if (l.layers) walk(l.layers, d + 1); } };
  walk(layers, 0);
  return `${snapshot.name || 'belge'} ${snapshot.width || '?'}x${snapshot.height || '?'}\n${lines.join('\n') || '(katman yok)'}`;
}

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const text = out => ({ content: [{ type: 'text', text: out }] });
const fail = e => ({ isError: true, content: [{ type: 'text', text: String(e.message || e) }] });

async function run(ops) {
  try {
    const j = await api('/api/mcp/ops', { ops });
    return text(`Tamam.${j.warnings?.length ? `\nUyarılar: ${j.warnings.join('; ')}` : ''}\n${summarize(j.snapshot)}`);
  } catch (e) { return fail(e); }
}

export function buildServer() {
  const server = new McpServer({ name: 'ajans-os', version: '0.1.0' });

  server.registerTool('doc_state', { description: 'Photoshop bağlantısı ve açık belgenin katman ağacı özeti.' }, async () => {
    try { const j = await api('/api/mcp/state'); return text(`Photoshop: ${j.status?.connected ? 'bağlı' : 'bağlı değil'}\n${summarize(j.snapshot)}`); } catch (e) { return fail(e); }
  });
  server.registerTool('doc_create', { description: 'Yeni boş belge oluşturur.', inputSchema: { name: z.string().max(100), width: z.number().int().min(16).max(8000), height: z.number().int().min(16).max(8000), background: color.optional() } },
    ({ name, width, height, background }) => run([{ op: 'doc.create', args: { name, width, height, resolution: 72 } }, ...(background ? [{ op: 'layer.solid', args: { name: 'BG_Base', color: background } }] : [])]));
  server.registerTool('doc_open', { description: 'Mevcut bir PSD dosyasını açar (yol, yalnızca izinli klasörlerde olmalı).', inputSchema: { path: z.string().regex(/\.psd$/i) } },
    ({ path }) => run([{ op: 'doc.open', args: { path } }]));
  server.registerTool('doc_save', { description: 'Belgeyi PSD olarak kaydeder, isteğe bağlı PNG dışa aktarır.', inputSchema: { psdPath: z.string().regex(/\.psd$/i), pngPath: z.string().regex(/\.png$/i).optional() } },
    args => run([{ op: 'doc.save', args }]));
  server.registerTool('text_add', { description: 'Metin katmanı ekler.', inputSchema: { name: z.string().max(120), contents: z.string().max(600), x: z.number(), y: z.number(), size: z.number().min(4).max(800), color, bold: z.boolean().optional(), align: z.enum(['left', 'center', 'right']).optional(), maxWidth: z.number().optional() } },
    ({ bold, ...a }) => run([{ op: 'layer.text', args: { ...a, ...(bold ? { weight: 'bold' } : {}) } }]));
  server.registerTool('text_set', { description: 'Mevcut metin katmanının içeriğini değiştirir.', inputSchema: { name: z.string().max(120), contents: z.string().max(600) } },
    args => run([{ op: 'layer.setText', args }]));
  server.registerTool('shape_rect', { description: 'Dikdörtgen/yuvarlak köşeli şekil ekler.', inputSchema: { name: z.string().max(120), x: z.number(), y: z.number(), w: z.number(), h: z.number(), color, radius: z.number().optional(), opacity: z.number().min(0).max(100).optional() } },
    args => run([{ op: 'shape.rect', args }]));
  server.registerTool('shape_ellipse', { description: 'Elips/daire ekler.', inputSchema: { name: z.string().max(120), x: z.number(), y: z.number(), w: z.number(), h: z.number(), color, opacity: z.number().min(0).max(100).optional() } },
    args => run([{ op: 'shape.ellipse', args }]));
  server.registerTool('layer_rename', { description: 'Katmanı yeniden adlandırır.', inputSchema: { from: z.string().max(120), to: z.string().max(120) } },
    args => run([{ op: 'layer.rename', args }]));
  return server;
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('mcpServer.mjs')) {
  await buildServer().connect(new StdioServerTransport());
}

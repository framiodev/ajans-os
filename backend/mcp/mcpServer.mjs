// AjansOS MCP sunucusu (stdio). Çalışan AjansOS uygulamasına 127.0.0.1 üzerinden bağlanır;
// uygulamanın köprüsünü ve işlem şemalarını kullanır. Serbest JSX/batchPlay aracı YOKTUR.
// Kullanım: node backend/mcp/mcpServer.mjs   (AjansOS uygulaması açık olmalı)
import http from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const PORTS = process.env.AJANSOS_PORT ? [Number(process.env.AJANSOS_PORT)] : [4190, 4010];
let activePort = null;
let token = process.env.AJANSOS_TOKEN || null;

function httpJson(port, reqPath, { method = 'GET', headers = {}, body = null, timeoutMs = 60000 } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body !== null ? JSON.stringify(body) : null;
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path: reqPath,
      method,
      headers: {
        ...headers,
        ...(payload !== null ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {})
      },
      timeout: timeoutMs
    }, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try { resolve({ status: res.statusCode || 0, json: JSON.parse(data) }); }
        catch { resolve({ status: res.statusCode || 0, json: { ok: false, error: `HTTP ${res.statusCode}` } }); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('ETIMEDOUT')));
    req.on('error', reject);
    if (payload !== null) req.write(payload);
    req.end();
  });
}

async function ensureConnection() {
  if (activePort && token) return;
  const errs = [];
  for (const p of PORTS) {
    try {
      const { status, json } = await httpJson(p, '/api/ps/info', { timeoutMs: 4000 });
      if (json?.token) { activePort = p; token = json.token; return; }
      errs.push(`127.0.0.1:${p} HTTP ${status}`);
    } catch (e) {
      errs.push(`127.0.0.1:${p} ${e.code || e.message}`);
    }
  }
  throw new Error(`AjansOS uygulaması erişilemedi (${errs.join('; ')}).`);
}

async function api(reqPath, body, method = 'POST') {
  await ensureConnection();
  const { status, json } = await httpJson(activePort, reqPath, {
    method,
    headers: { 'x-ajans-token': token },
    body: method === 'GET' ? null : (body || {})
  });
  if (method !== 'GET' && json.ok === false) throw new Error(json.error || `HTTP ${status}`);
  return json;
}

// Katman ağacı özeti: her işlemden sonra istemci durumu görsün.
export function summarize(snapshot) {
  if (!snapshot) return 'Belge yok.';
  const doc = snapshot.doc || snapshot;
  const layers = snapshot.layers || snapshot.tree || [];
  const lines = [];
  const walk = (ls, d) => { for (const l of ls || []) { lines.push(`${'  '.repeat(d)}- ${l.name}${l.kind ? ` [${l.kind}]` : ''}${l.bounds ? ` ${JSON.stringify(l.bounds)}` : ''}`); if (l.layers) walk(l.layers, d + 1); } };
  walk(layers, 0);
  return `${doc.name || 'belge'} ${doc.width || '?'}x${doc.height || '?'}\n${lines.join('\n') || '(katman yok)'}`;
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
  const server = new McpServer({ name: 'ajans-os', version: '0.4.0' });

  server.registerTool('doc_state', { description: 'Photoshop bağlantısı ve açık belgenin katman ağacı özeti.' }, async () => {
    try { const j = await api('/api/mcp/state'); return text(`Photoshop: ${j.status?.connected ? 'bağlı' : 'bağlı değil'}\n${summarize(j.snapshot)}`); } catch (e) { return fail(e); }
  });
  server.registerTool('doc_create', { description: 'Yeni boş belge oluşturur.', inputSchema: { name: z.string().max(100), width: z.number().int().min(16).max(8000), height: z.number().int().min(16).max(8000), background: color.optional() } },
    ({ name, width, height, background }) => run([{ op: 'doc.create', args: { name, width, height, resolution: 72 } }, ...(background ? [{ op: 'layer.solid', args: { name: 'BG_Base', color: background } }] : [])]));
  server.registerTool('doc_open', { description: 'Mevcut bir PSD dosyasını açar (yol, yalnızca izinli klasörlerde olmalı).', inputSchema: { path: z.string().regex(/\.psd$/i) } },
    ({ path }) => run([{ op: 'doc.open', args: { path } }]));
  server.registerTool('doc_save', { description: 'Belgeyi PSD olarak kaydeder, isteğe bağlı PNG dışa aktarır.', inputSchema: { psdPath: z.string().regex(/\.psd$/i), pngPath: z.string().regex(/\.png$/i).optional() } },
    args => run([{ op: 'doc.save', args }]));
  server.registerTool('text_add', {
    description: 'Metin katmanı ekler (font, ağırlık, harf/satır aralığı destekli).',
    inputSchema: {
      name: z.string().max(120), contents: z.string().max(600), x: z.number(), y: z.number(),
      size: z.number().min(4).max(800), color,
      font: z.string().max(120).optional(),
      weight: z.enum(['light', 'regular', 'medium', 'semibold', 'bold', 'extrabold', 'black']).optional(),
      bold: z.boolean().optional(),
      tracking: z.number().min(-200).max(1000).optional(),
      leading: z.number().min(4).max(2000).optional(),
      align: z.enum(['left', 'center', 'right']).optional(),
      maxWidth: z.number().optional()
    }
  }, ({ bold, weight, ...a }) => run([{ op: 'layer.text', args: { ...a, ...(weight ? { weight } : bold ? { weight: 'bold' } : {}) } }]));
  server.registerTool('text_set', { description: 'Mevcut metin katmanının içeriğini değiştirir.', inputSchema: { name: z.string().max(120), contents: z.string().max(600) } },
    args => run([{ op: 'layer.setText', args }]));
  server.registerTool('shape_rect', {
    description: 'Dikdörtgen/yuvarlak köşeli şekil ekler (opsiyonel kenarlık/stroke destekli).',
    inputSchema: {
      name: z.string().max(120), x: z.number(), y: z.number(), w: z.number(), h: z.number(), color,
      radius: z.number().optional(), opacity: z.number().min(0).max(100).optional(),
      strokeColor: color.optional(), strokeWidth: z.number().min(0.5).max(64).optional()
    }
  }, ({ strokeColor, strokeWidth, ...a }) => run([{ op: 'shape.rect', args: { ...a, ...(strokeColor ? { stroke: { color: strokeColor, width: strokeWidth || 2 } } : {}) } }]));
  server.registerTool('shape_ellipse', { description: 'Elips/daire ekler.', inputSchema: { name: z.string().max(120), x: z.number(), y: z.number(), w: z.number(), h: z.number(), color, opacity: z.number().min(0).max(100).optional() } },
    args => run([{ op: 'shape.ellipse', args }]));
  server.registerTool('layer_rename', { description: 'Katmanı yeniden adlandırır.', inputSchema: { from: z.string().max(120), to: z.string().max(120) } },
    args => run([{ op: 'layer.rename', args }]));
  server.registerTool('layer_delete', { description: 'Belirtilen katmanı belgeden siler.', inputSchema: { name: z.string().max(120) } },
    args => run([{ op: 'layer.delete', args }]));
  server.registerTool('layer_reorder', { description: 'Katmanın z-order sırasını değiştirir (front=en üste, back=en alta, forward=bir üste, backward=bir alta).', inputSchema: { name: z.string().max(120), position: z.enum(['front', 'back', 'forward', 'backward']) } },
    args => run([{ op: 'layer.reorder', args }]));
  server.registerTool('mask_subject', { description: 'Katmandaki ana konuyu (ör. otobüs/ürün) otomatik seçip arka planını maskeler (dekupe).', inputSchema: { name: z.string().max(120) } },
    args => run([{ op: 'mask.subject', args }]));
  server.registerTool('layer_image', { description: 'Görseli belirtilen kutuya cover olarak yerleştirir.', inputSchema: { name: z.string().max(120), path: z.string().max(500), x: z.number(), y: z.number(), w: z.number(), h: z.number() } },
    args => run([{ op: 'layer.image', args }]));
  server.registerTool('shape_gradient', { description: 'Kanvası kaplayan sinematik gradyan/scrim katmanı ekler.', inputSchema: { name: z.string().max(120), color, angle: z.number().min(-360).max(360).optional(), opacityStart: z.number().min(0).max(100).optional(), opacityEnd: z.number().min(0).max(100).optional() } },
    args => run([{ op: 'shape.gradient', args }]));
  server.registerTool('layer_shadow', { description: 'Katmana yumuşak gölge (dropShadow) ekler.', inputSchema: { name: z.string().max(120), color: color.optional(), opacity: z.number().min(0).max(100).optional(), blur: z.number().min(0).max(250).optional(), distance: z.number().min(0).max(250).optional(), angle: z.number().min(-360).max(360).optional() } },
    args => run([{ op: 'layer.shadow', args }]));
  server.registerTool('layer_blend', { description: 'Katman karışım modunu (blend mode) ve opaklığını ayarlar.', inputSchema: { name: z.string().max(120), mode: z.enum(['normal', 'multiply', 'screen', 'overlay', 'softLight', 'hardLight', 'colorDodge', 'colorBurn', 'luminosity', 'color', 'darken', 'lighten']).optional(), opacity: z.number().min(0).max(100).optional(), fillOpacity: z.number().min(0).max(100).optional() } },
    args => run([{ op: 'layer.blend', args }]));
  server.registerTool('layer_style', { description: 'Katmana kontur (stroke), dış ışıma (outerGlow) veya renk kaplama ekler.', inputSchema: { name: z.string().max(120), stroke: z.object({ color, size: z.number().min(0.5).max(64), opacity: z.number().min(0).max(100).optional() }).optional(), outerGlow: z.object({ color, size: z.number().min(1).max(250), opacity: z.number().min(0).max(100).optional() }).optional(), colorOverlay: z.object({ color, opacity: z.number().min(0).max(100).optional() }).optional() } },
    args => run([{ op: 'layer.style', args }]));
  server.registerTool('layer_adjust', { description: 'Tahribatsız renk tonlama (Adjustment Layer) ekler.', inputSchema: { name: z.string().max(120), kind: z.enum(['brightnessContrast', 'hueSaturation', 'colorBalance']), brightness: z.number().optional(), contrast: z.number().optional(), hue: z.number().optional(), saturation: z.number().optional(), lightness: z.number().optional(), red: z.number().optional(), green: z.number().optional(), blue: z.number().optional() } },
    args => run([{ op: 'layer.adjust', args }]));
  server.registerTool('layer_filter', { description: 'Katmana Gaussian Blur veya Film Grain (addNoise) uygular.', inputSchema: { name: z.string().max(120), kind: z.enum(['gaussianBlur', 'addNoise']), radius: z.number().min(0.1).max(250).optional(), amount: z.number().min(0.1).max(100).optional() } },
    args => run([{ op: 'layer.filter', args }]));
  server.registerTool('layer_clip', { description: 'Katmanı bir altındaki katmana kırpma maskesi (clipping mask) yapar.', inputSchema: { name: z.string().max(120) } },
    args => run([{ op: 'layer.clip', args }]));
  server.registerTool('layer_transform', { description: 'Katmanı döndürür, ölçekler veya taşır.', inputSchema: { name: z.string().max(120), angle: z.number().optional(), scaleX: z.number().optional(), scaleY: z.number().optional(), dx: z.number().optional(), dy: z.number().optional() } },
    args => run([{ op: 'layer.transform', args }]));
  server.registerTool('group_create', { description: 'Belirtilen katmanları bir grupta toplar.', inputSchema: { name: z.string().max(120), layers: z.array(z.string().max(120)).max(50), skipMissing: z.boolean().optional() } },
    args => run([{ op: 'group.create', args }]));
  server.registerTool('brands_list', { description: 'AjansOS içindeki tüm markaları (renkler, font, ton, gerçek klasör ve logo/fotoğraf yolları) listeler.' }, async () => {
    try {
      const list = await api('/api/brands', null, 'GET');
      const enriched = await Promise.all((Array.isArray(list) ? list : []).map(async (b) => {
        try {
          const v = await api(`/api/brands/${encodeURIComponent(b.id)}/vault`, null, 'GET');
          return {
            ...b,
            assets_dir: b.assets_dir || v.dir || '',
            logos: (v.assets?.logo || []).map(f => f.fullPath || f.path || f.name),
            photos: (v.assets?.photos || []).map(f => f.fullPath || f.path || f.name)
          };
        } catch { return b; }
      }));
      return text(JSON.stringify(enriched, null, 2));
    } catch (e) { return fail(e); }
  });
  server.registerTool('fonts_list', { description: 'Photoshop\'ta yüklü fontları listeler (opsiyonel aile filtresi ile).', inputSchema: { family: z.string().max(120).optional() } }, async ({ family }) => {
    try { const q = family ? `?family=${encodeURIComponent(family)}` : ''; const j = await api(`/api/ps/fonts${q}`, null, 'GET'); return text(JSON.stringify(j.fonts || j, null, 2)); } catch (e) { return fail(e); }
  });
  server.registerTool('recipe_generate', {
    description: 'Seçilen marka, metin, tarif ve Photoshop Pro efektleriyle tek seferde katmanlı PSD + PNG üretir ve hijyen denetimini döner.',
    inputSchema: {
      brand_id: z.string().max(120),
      format: z.enum(['post', 'story', 'square', 'linkedin']).optional(),
      recipe: z.string().max(60).optional(),
      heroImagePath: z.string().max(500).optional(),
      copy: z.object({ eyebrow: z.string().optional(), title: z.string(), desc: z.string().optional(), cta: z.string().optional() }),
      proEffects: z.object({ colorGrade: z.enum(['cinematic', 'warm', 'cool', 'high-contrast', 'none']).optional(), vignette: z.boolean().optional(), glowAccent: z.boolean().optional() }).optional()
    }
  }, async (args) => {
    try {
      const j = await api('/api/ps/generate', { ...args, autoQa: false });
      const failed = (j.lint?.checks || []).filter(c => !c.ok).map(c => `  - ${c.label}${c.detail ? ` (${c.detail})` : ''}`);
      return text([
        `PSD üretildi: ${j.psdPath}`,
        `PNG: ${j.pngPath || 'yok'}`,
        `Tarif: ${j.recipe?.name || ''}`,
        `Hijyen: ${j.lint?.ok ? 'GEÇTİ' : 'HATALI'}`,
        ...(failed.length ? ['Başarısız Hijyen Kontrolleri:', ...failed] : []),
        summarize({ doc: { name: j.recipe?.name }, layers: j.layers })
      ].join('\n'));
    } catch (e) { return fail(e); }
  });
  return server;
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('mcpServer.mjs')) {
  await buildServer().connect(new StdioServerTransport());
}

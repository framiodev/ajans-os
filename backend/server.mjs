import http from 'node:http';
import { spawn } from 'node:child_process';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db } from './db.mjs';
import { generateStrategyAndCalendar } from './services/aiProvider.mjs';
import { buildCalendarCsv, buildProposalHtml } from './services/exporter.mjs';
import { generatePostPsd, generateProEditorialJsx, revisePhotoshopLayer } from '../mcp-servers/adobe-mcp/photoshopBridge.mjs';
import { generateVectorPostAi } from '../mcp-servers/adobe-mcp/illustratorBridge.mjs';
import { localOnly, validatedPath, isSecretKey, maskSecret } from './security.mjs';
import { evaluateDesign } from './services/visionQa.mjs';
import { bridge } from './services/ps/bridge.mjs';
import { attachWebSocket } from './services/ps/wsServer.mjs';
import { lintSnapshot } from './services/ps/lint.mjs';
import { buildOps, listRecipes } from './services/ps/recipes.mjs';
import { parseRevision, pickLayer } from './services/ps/revise.mjs';
import { selfTestOps, SELFTEST_NOTES } from './services/ps/selftest.mjs';
import * as vault from './services/brandVault.mjs';
import { analyzePhoto, analyzeLogo } from './services/imageInsights.mjs';
import { safeFormat, safeSegment } from './security.mjs';
import { buildFreeBrief } from './services/sceneBrief.mjs';
import { planJobs, needsRefresh, normalizeCalendar } from './services/calendar.mjs';
import { createCalendarStore } from './services/calendarStore.mjs';
import { buildEditPrompt, generateWithGemini, saveGenerated, canGenerateImages, ANGLE_OPTIONS, LIGHT_OPTIONS } from './services/sceneEdit.mjs';
import { planFromText, applyEdits } from './services/calendarPlanner.mjs';
import { aiStatus, researchCalendar, tagPhoto, directScene } from './services/aiPlanner.mjs';
import { researchBrand } from './services/brandResearch.mjs';
import { analyzeReference, compareWithReference } from './services/referenceAnalyzer.mjs';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { buildServer as buildMcpServer } from './mcp/mcpServer.mjs';
import { getTunnelStatus, startTunnel, stopTunnel } from './services/tunnel.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.AJANSOS_DATA_DIR || path.resolve(__dirname, '../storage');
const OUTPUT_DIR = path.join(DATA_DIR, 'outputs');
const FRONTEND_DIST = path.resolve(__dirname, '../frontend/dist');

const app = express();
const PORT = process.env.PORT || 4010;

app.use((req, res, next) => (req.path === '/mcp' ? next() : localOnly(req, res, next)));
app.use(express.json({ limit: '15mb' }));

const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

function allowedImageRoots() {
  const roots = [OUTPUT_DIR, path.join(DATA_DIR, 'brands')];
  for (const r of db.prepare('SELECT assets_dir FROM brands').all()) if (r.assets_dir) roots.push(r.assets_dir);
  return roots;
}


// Health & Status
app.get('/api/health', (_req, res) => {
  let version = 'bilinmiyor';
  try {
    version = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../package.json'), 'utf8')).version || version;
  } catch {}
  const row = db.prepare('SELECT COUNT(*) AS n FROM brands').get();
  res.json({ ok: true, app: 'FramioMedia AjansOS Backend', version, database: { ok: true, brands: row.n } });
});

// Brands CRUD
app.get('/api/brands', (_req, res) => {
  const rows = db.prepare('SELECT * FROM brands ORDER BY created_at ASC').all();
  res.json(rows);
});

app.post('/api/brands', (req, res) => {
  const { name, sector, tone, primary_color, secondary_color, accent_color, font_family, website } = req.body;
  if (!name || !sector) return res.status(400).json({ error: 'name ve sector zorunludur' });
  const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + crypto.randomBytes(2).toString('hex');
  db.prepare(`
    INSERT INTO brands (id, name, sector, tone, primary_color, secondary_color, accent_color, font_family, website)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    name,
    sector,
    tone || 'Profesyonel, modern',
    primary_color || '#0F172A',
    secondary_color || '#1E293B',
    accent_color || '#38BDF8',
    font_family || 'Inter',
    website || ''
  );
  const created = db.prepare('SELECT * FROM brands WHERE id = ?').get(id);
  res.status(201).json(created);
});

app.put('/api/brands/:id', (req, res) => {
  const { brand_guidelines_md, assets_dir, tone, primary_color, secondary_color, accent_color } = req.body || {};
  const existing = db.prepare('SELECT * FROM brands WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Marka bulunamadi' });

  db.prepare(`
    UPDATE brands
    SET brand_guidelines_md = ?, assets_dir = ?, tone = ?, primary_color = ?, secondary_color = ?, accent_color = ?
    WHERE id = ?
  `).run(
    brand_guidelines_md ?? existing.brand_guidelines_md ?? '',
    assets_dir ?? existing.assets_dir ?? '',
    tone ?? existing.tone,
    primary_color ?? existing.primary_color,
    secondary_color ?? existing.secondary_color,
    accent_color ?? existing.accent_color,
    req.params.id
  );

  // Also persist real .md file under storage/brands/<id>.md
  const brandsDir = path.join(DATA_DIR, 'brands');
  fs.mkdirSync(brandsDir, { recursive: true });
  fs.writeFileSync(path.join(brandsDir, `${req.params.id}.md`), brand_guidelines_md ?? existing.brand_guidelines_md ?? '', 'utf8');

  const updated = db.prepare('SELECT * FROM brands WHERE id = ?').get(req.params.id);
  res.json(updated);
});

app.get('/api/brands/:id/assets', (req, res) => {
  const brand = db.prepare('SELECT * FROM brands WHERE id = ?').get(req.params.id);
  if (!brand || !brand.assets_dir || !fs.existsSync(brand.assets_dir)) {
    return res.json({ dir: brand?.assets_dir || '', files: [] });
  }
  const exts = new Set(['.jpg', '.jpeg', '.png', '.webp']);
  const files = fs
    .readdirSync(brand.assets_dir)
    .filter(f => exts.has(path.extname(f).toLowerCase()))
    .map(f => ({ name: f, fullPath: path.join(brand.assets_dir, f) }));
  res.json({ dir: brand.assets_dir, files });
});

// ---- Marka klasörü (Brand Vault) ----
const firstBrandId = () => db.prepare('SELECT id FROM brands ORDER BY created_at ASC LIMIT 1').get()?.id || '';
const brandRow = id => db.prepare('SELECT * FROM brands WHERE id = ?').get(id);
function brandVaultDir(brand) {
  const dir = vault.vaultDir(DATA_DIR, brand.id);
  vault.ensureVault(dir);
  return dir;
}
// Marka satırı + marka kiti (renk/font) + logo sürümleri; üretim hattı bunu kullanır.
function brandWithKit(row) {
  const dir = brandVaultDir(row);
  const kit = vault.readKit(dir);
  return {
    ...row,
    primary_color: kit.colors.primary || row.primary_color,
    secondary_color: kit.colors.secondary || row.secondary_color,
    accent_color: kit.colors.accent || row.accent_color,
    fontHeading: kit.fontHeading, fontBody: kit.fontBody,
    forbidden: kit.forbidden,
    logos: vault.resolveLogos(dir, kit)
  };
}
app.get('/api/brands/:id/vault', (req, res) => {
  const brand = brandRow(req.params.id);
  if (!brand) return res.status(404).json({ error: 'Marka bulunamadi' });
  const dir = brandVaultDir(brand);
  const kit = vault.readKit(dir);
  const { assets, warnings } = vault.vaultReport(dir, kit, brand);
  res.json({ dir, kit, assets, warnings, readiness: vault.kitReadiness(kit, assets, brand), folders: Object.keys(vault.FOLDERS) });
});
app.put('/api/brands/:id/kit', (req, res) => {
  const brand = brandRow(req.params.id);
  if (!brand) return res.status(404).json({ error: 'Marka bulunamadi' });
  res.json({ ok: true, kit: vault.writeKit(brandVaultDir(brand), req.body || {}) });
});
app.post('/api/brands/:id/assets/:folder', express.raw({ type: () => true, limit: '31mb' }), (req, res) => {
  const brand = brandRow(req.params.id);
  if (!brand) return res.status(404).json({ error: 'Marka bulunamadi' });
  try {
    const saved = vault.saveAsset(brandVaultDir(brand), req.params.folder, req.query.name, Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0));
    res.json({ ok: true, ...saved });
  } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});
app.delete('/api/brands/:id/assets/:folder/:name', (req, res) => {
  const brand = brandRow(req.params.id);
  if (!brand) return res.status(404).json({ error: 'Marka bulunamadi' });
  try { vault.removeAsset(brandVaultDir(brand), req.params.folder, req.params.name); res.json({ ok: true }); }
  catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});
app.post('/api/brands/:id/open-folder', (req, res) => {
  const brand = brandRow(req.params.id);
  if (!brand) return res.status(404).json({ error: 'Marka bulunamadi' });
  const dir = brandVaultDir(brand);
  try {
    const cmd = process.platform === 'win32' ? 'explorer' : process.platform === 'darwin' ? 'open' : 'xdg-open';
    spawn(cmd, [dir], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
    res.json({ ok: true, dir });
  } catch (e) { res.json({ ok: false, dir, error: e.message }); }
});

app.get('/api/asset-file', (req, res) => {
  const filePath = validatedPath(req.query.path, allowedImageRoots(), IMAGE_EXTS);
  if (!filePath) return res.status(404).send('Not found');
  res.sendFile(filePath);
});

app.get('/api/outputs', (_req, res) => {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const files = fs.readdirSync(OUTPUT_DIR).map(name => {
    const fullPath = path.join(OUTPUT_DIR, name);
    const st = fs.statSync(fullPath);
    return { name, fullPath, size: st.size, mtime: st.mtime };
  }).sort((a, b) => new Date(b.mtime) - new Date(a.mtime));
  res.json(files);
});

app.delete('/api/outputs/:filename', (req, res) => {
  const target = path.join(OUTPUT_DIR, path.basename(req.params.filename));
  if (fs.existsSync(target)) fs.unlinkSync(target);
  res.json({ deleted: true });
});

app.post('/api/adobe/photoshop/pro-jsx', async (req, res) => {
  try {
    const { brand_id, copy, format, heroImagePath } = req.body || {};
    const brand = db.prepare('SELECT * FROM brands WHERE id = ?').get(brand_id || firstBrandId());
    if (!brand) return res.status(404).json({ error: 'Marka bulunamadi' });
    const hero = heroImagePath ? validatedPath(heroImagePath, allowedImageRoots(), IMAGE_EXTS) : '';
    if (heroImagePath && !hero) return res.status(400).json({ ok: false, error: 'Gecersiz gorsel yolu' });
    const result = await generateProEditorialJsx({ brand, copy: copy || {}, format: format || 'post', heroImagePath: hero || '', outputDir: OUTPUT_DIR });
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.delete('/api/brands/:id', (req, res) => {
  db.prepare('DELETE FROM brands WHERE id = ?').run(req.params.id);
  db.prepare('DELETE FROM strategy_items WHERE brand_id = ?').run(req.params.id);
  res.json({ deleted: true });
});

// Settings
app.get('/api/settings', (_req, res) => {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const obj = {};
  for (const r of rows) obj[r.key] = isSecretKey(r.key) ? maskSecret(r.value) : r.value;
  res.json(obj);
});

app.post('/api/settings', (req, res) => {
  const stmt = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  for (const [k, v] of Object.entries(req.body || {})) {
    if (isSecretKey(k) && String(v ?? '').startsWith('••••')) continue; // maskelenmiş değer geri gönderildi, değiştirme
    stmt.run(k, String(v ?? ''));
  }
  res.json({ saved: true });
});

// Recipes (Design Memory)
app.get('/api/recipes', (_req, res) => {
  const rows = db.prepare('SELECT * FROM recipes ORDER BY created_at DESC').all();
  res.json(rows);
});

app.post('/api/recipes', (req, res) => {
  const { title, source_url, source_type } = req.body;
  if (!title) return res.status(400).json({ error: 'title zorunludur' });
  const id = 'rec-' + crypto.randomBytes(3).toString('hex');
  db.prepare(`
    INSERT INTO recipes (id, title, source_url, source_type, steps_count, steps_json)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, title, source_url || '', source_type || 'youtube', 10, JSON.stringify(['Analiz', 'Grid', 'Tipografi', 'MCP Export']));
  const created = db.prepare('SELECT * FROM recipes WHERE id = ?').get(id);
  res.status(201).json(created);
});

// Campaigns
app.get('/api/campaigns', (_req, res) => {
  const rows = db.prepare('SELECT * FROM campaigns ORDER BY created_at DESC').all();
  res.json(rows);
});

app.post('/api/campaigns', (req, res) => {
  const { brand_id, title, brief } = req.body;
  const id = 'cmp-' + crypto.randomBytes(3).toString('hex');
  db.prepare(`
    INSERT INTO campaigns (id, brand_id, title, brief, status, qa_score)
    VALUES (?, ?, ?, ?, 'draft', NULL)
  `).run(id, brand_id || firstBrandId(), title || 'Yeni Kampanya', brief || '');
  const created = db.prepare('SELECT * FROM campaigns WHERE id = ?').get(id);
  res.status(201).json(created);
});

// Strategy Generation (Claude / Gemini / Offline Fallback)
app.post('/api/strategy/generate', async (req, res) => {
  const { brand_id, brief } = req.body || {};
  const brand = db.prepare('SELECT * FROM brands WHERE id = ?').get(brand_id || firstBrandId());
  if (!brand) return res.status(404).json({ error: 'Marka bulunamadi' });

  const result = await generateStrategyAndCalendar({ brand, brief });

  db.prepare('DELETE FROM strategy_items WHERE brand_id = ?').run(brand.id);
  const ins = db.prepare(`
    INSERT INTO strategy_items (id, brand_id, day, format, topic, eyebrow, title, desc, cta, goal, summary)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const it of result.items) {
    ins.run(
      'st-' + crypto.randomBytes(3).toString('hex'),
      brand.id,
      Number(it.day) || 1,
      it.format || 'Post 4:5',
      it.topic || '',
      it.eyebrow || '',
      it.title || '',
      it.desc || '',
      it.cta || '',
      it.goal || '',
      result.summary || ''
    );
  }

  const saved = db.prepare('SELECT * FROM strategy_items WHERE brand_id = ? ORDER BY day ASC').all(brand.id);
  res.json({ mode: result.mode, summary: result.summary, items: saved, failures: result.failures || [] });
});

app.get('/api/strategy/:brandId', (req, res) => {
  const items = db.prepare('SELECT * FROM strategy_items WHERE brand_id = ? ORDER BY day ASC').all(req.params.brandId);
  res.json({ summary: items[0]?.summary || '', items });
});

app.get('/api/export/calendar/:brandId', (req, res) => {
  const brand = db.prepare('SELECT * FROM brands WHERE id = ?').get(req.params.brandId);
  if (!brand) return res.status(404).send('Marka bulunamadi');
  const items = db.prepare('SELECT * FROM strategy_items WHERE brand_id = ? ORDER BY day ASC').all(brand.id);
  const csv = buildCalendarCsv(brand, items);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${brand.id}_30_Gunluk_Strateji.csv"`);
  res.send(csv);
});

app.get('/api/export/proposal/:brandId', (req, res) => {
  const brand = db.prepare('SELECT * FROM brands WHERE id = ?').get(req.params.brandId);
  if (!brand) return res.status(404).send('Marka bulunamadi');
  const items = db.prepare('SELECT * FROM strategy_items WHERE brand_id = ? ORDER BY day ASC').all(brand.id);
  const html = buildProposalHtml(brand, items[0]?.summary || '', items);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(html);
});

// Adobe Photoshop & Illustrator MCP + Firefly Endpoints
app.post('/api/adobe/photoshop/create', async (req, res) => {
  try {
    const { brand_id, copy, format } = req.body || {};
    const brand = db.prepare('SELECT * FROM brands WHERE id = ?').get(brand_id || firstBrandId());
    if (!brand) return res.status(404).json({ error: 'Marka bulunamadi' });
    const result = await generatePostPsd({ brand, copy: copy || {}, format: format || 'post', outputDir: OUTPUT_DIR });
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/adobe/photoshop/revise', async (req, res) => {
  try {
    const { psdPath, instruction } = req.body || {};
    if (!psdPath) {
      return res.json({ ok: true, simulated: true, message: `Revize kaydedildi (Önce PSD üretin): "${instruction}"` });
    }
    const safePsd = validatedPath(psdPath, [OUTPUT_DIR], new Set(['.psd']));
    if (!safePsd) return res.status(400).json({ ok: false, error: 'Gecersiz PSD yolu (yalnizca cikti klasoru)' });
    const result = await revisePhotoshopLayer({ psdPath: safePsd, instruction: String(instruction || '').slice(0, 500) });
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/adobe/illustrator/create', async (req, res) => {
  try {
    const { brand_id, copy, format } = req.body || {};
    const brand = db.prepare('SELECT * FROM brands WHERE id = ?').get(brand_id || firstBrandId());
    if (!brand) return res.status(404).json({ error: 'Marka bulunamadi' });
    const result = await generateVectorPostAi({ brand, copy: copy || {}, format: format || 'post', outputDir: OUTPUT_DIR });
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

function devUpdateState() {
  const pkgPath = path.resolve(__dirname, '../package.json');
  const current = JSON.parse(fs.readFileSync(pkgPath, 'utf8')).version;
  return { status: 'dev', current, latest: null, percent: 0, error: null, checkedAt: null };
}

app.get('/api/system/update-status', (_req, res) => {
  try {
    res.json(global.ajansUpdater ? global.ajansUpdater.getState() : devUpdateState());
  } catch (err) {
    res.status(500).json({ status: 'error', error: err.message });
  }
});

app.get('/api/system/check-update', async (_req, res) => {
  try {
    res.json(global.ajansUpdater ? await global.ajansUpdater.check() : devUpdateState());
  } catch (err) {
    res.status(500).json({ status: 'error', error: err.message });
  }
});

app.post('/api/system/install-update', (_req, res) => {
  if (!global.ajansUpdater) return res.status(400).json({ ok: false, message: 'Güncelleme yalnızca kurulu uygulamada çalışır.' });
  res.json(global.ajansUpdater.install());
});

// Vision QA & Design Memory Endpoints (Faz 4)
app.post('/api/qa/evaluate', async (req, res) => {
  try {
    const { brand_id, pngPath, psdPath, copy } = req.body || {};
    const brand = db.prepare('SELECT * FROM brands WHERE id = ?').get(brand_id || firstBrandId());
    if (!brand) return res.status(404).json({ error: 'Marka bulunamadi' });
    const safePng = pngPath ? validatedPath(pngPath, [OUTPUT_DIR], new Set(['.png'])) : null;
    if (pngPath && !safePng) return res.status(400).json({ ok: false, error: 'Gecersiz PNG yolu (yalnizca cikti klasoru)' });
    const safePsd = psdPath ? validatedPath(psdPath, [OUTPUT_DIR], new Set(['.psd'])) : null;
    const qa = await evaluateDesign({ pngPath: safePng, brand, copy });
    let autoFixed = false;
    if (!qa.passed && safePsd && qa.autoFixInstruction) {
      await revisePhotoshopLayer({ psdPath: safePsd, instruction: qa.autoFixInstruction });
      autoFixed = true;
    }
    res.json({ ok: true, autoFixed, ...qa });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ---- Faz 1: Marka Araştırmacı & Referans Stil Analizi ----
app.post('/api/brands/research', async (req, res) => {
  try {
    const { name, sector, website, referenceAccounts } = req.body || {};
    let installedFonts = [];
    if (bridge.status().connected) {
      try {
        const f = await bridge.request('fonts.list', {});
        installedFonts = Array.isArray(f?.fonts) ? f.fonts : [];
      } catch {}
    }
    const result = await researchBrand({ name, sector, website, referenceAccounts, installedFonts });
    res.json({ ok: true, research: result });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.get('/api/brands/:id/references', (req, res) => {
  const rows = db.prepare('SELECT * FROM brand_references WHERE brand_id = ? ORDER BY created_at DESC').all(req.params.id);
  res.json(rows.map(r => ({
    ...r,
    analysis: (() => { try { return JSON.parse(r.analysis_json); } catch { return null; } })()
  })));
});

app.post('/api/brands/:id/references/analyze', async (req, res) => {
  try {
    const brand = db.prepare('SELECT * FROM brands WHERE id = ?').get(req.params.id);
    if (!brand) return res.status(404).json({ ok: false, error: 'Marka bulunamadı' });
    const { imageBase64, mimeType, imagePath, accountHandle, notes } = req.body || {};
    let savedPath = '';
    if (imageBase64) {
      const refDir = path.join(DATA_DIR, 'brands', safeSegment(brand.id), 'references');
      fs.mkdirSync(refDir, { recursive: true });
      const ext = mimeType === 'image/jpeg' ? '.jpg' : mimeType === 'image/webp' ? '.webp' : '.png';
      const fname = `ref-${Date.now()}${ext}`;
      savedPath = path.join(refDir, fname);
      fs.writeFileSync(savedPath, Buffer.from(imageBase64, 'base64'));
    } else if (imagePath) {
      const safe = validatedPath(imagePath, allowedImageRoots(), IMAGE_EXTS);
      if (!safe) return res.status(400).json({ ok: false, error: 'Geçersiz referans görsel yolu' });
      savedPath = safe;
    }
    const analysis = await analyzeReference({ imagePath: savedPath || undefined, imageBase64, mimeType, brand, notes, accountHandle });
    const id = `ref-${crypto.randomBytes(6).toString('hex')}`;
    db.prepare(`
      INSERT INTO brand_references (id, brand_id, account_handle, style_name, base_recipe_id, analysis_json, image_path, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, brand.id, String(accountHandle || '').slice(0, 80), analysis.styleName, analysis.baseRecipeId, JSON.stringify(analysis), savedPath, String(notes || '').slice(0, 300));
    res.json({ ok: true, id, image_path: savedPath, analysis });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.delete('/api/brands/:id/references/:refId', (req, res) => {
  db.prepare('DELETE FROM brand_references WHERE id = ? AND brand_id = ?').run(req.params.refId, req.params.id);
  res.json({ ok: true });
});

app.post('/api/qa/compare', async (req, res) => {
  try {
    const { brand_id, outputPngPath, referenceId, referenceBase64 } = req.body || {};
    const brand = db.prepare('SELECT * FROM brands WHERE id = ?').get(brand_id || firstBrandId());
    if (!brand) return res.status(404).json({ ok: false, error: 'Marka bulunamadı' });
    const safeOut = validatedPath(outputPngPath, [OUTPUT_DIR], new Set(['.png']));
    if (!safeOut) return res.status(400).json({ ok: false, error: 'Geçersiz çıktı PNG yolu' });
    let refPath = '';
    if (referenceId) {
      const refRow = db.prepare('SELECT image_path FROM brand_references WHERE id = ?').get(referenceId);
      if (refRow?.image_path) refPath = validatedPath(refRow.image_path, allowedImageRoots(), IMAGE_EXTS) || '';
    }
    if (!refPath && !referenceBase64) return res.status(400).json({ ok: false, error: 'Referans görseli bulunamadı' });
    const cmp = await compareWithReference({ outputPngPath: safeOut, referencePngPath: refPath || undefined, referenceBase64, brand });
    res.json({ ok: true, ...cmp });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});


// ---- Photoshop UXP köprüsü ----
function getBridgeToken() {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'ps_bridge_token'").get();
  if (row && row.value) return row.value;
  const t = crypto.randomBytes(16).toString('hex');
  db.prepare("INSERT INTO settings (key, value) VALUES ('ps_bridge_token', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(t);
  return t;
}
const BRIDGE_TOKEN = getBridgeToken();

const MIN_PLUGIN = '0.3.0';
const semverLt = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); } return false; };
app.get('/api/ps/status', (_req, res) => {
  const st = bridge.status();
  res.json({ ...st, minPlugin: MIN_PLUGIN, pluginOutdated: !!(st.connected && st.plugin && semverLt(st.plugin, MIN_PLUGIN)) });
});
app.get('/api/ps/info', (_req, res) => res.json({ token: BRIDGE_TOKEN, port: Number(PORT) }));

async function snapshotAndLint(format) {
  const snapshot = await bridge.request('doc.snapshot', {});
  return { snapshot, lint: lintSnapshot(snapshot, { format }) };
}

app.post('/api/ps/snapshot', async (req, res) => {
  try {
    res.json({ ok: true, ...(await snapshotAndLint(safeFormat(req.body?.format))) });
  } catch (err) {
    res.status(502).json({ ok: false, error: err.message });
  }
});

// MCP köprüsü: stdio MCP sunucusu (backend/mcp/mcpServer.mjs) buraya çağrı yapar. Yalnızca loopback + belirteç.
const MCP_OPS = new Set([
  'doc.create', 'doc.open', 'doc.save', 'layer.solid', 'layer.text', 'layer.image',
  'shape.rect', 'shape.ellipse', 'shape.behindText', 'shape.gradient', 'shape.arrow',
  'layer.shadow', 'mask.subject', 'layer.setText', 'layer.setTextSize', 'layer.rename',
  'layer.blend', 'layer.style', 'layer.adjust', 'layer.filter', 'layer.clip', 'layer.transform',
  'layer.delete', 'layer.reorder',
  'group.create'
]);
const MCP_LOG = path.join(DATA_DIR, 'mcp-log.jsonl');
app.post('/api/mcp/ops', async (req, res) => {
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host || '');
  if (!local || req.headers['x-ajans-token'] !== BRIDGE_TOKEN) return res.status(403).json({ ok: false, error: 'Yetkisiz' });
  const ops = Array.isArray(req.body?.ops) ? req.body.ops : [];
  if (!ops.length || ops.length > 40 || ops.some(o => !o || !MCP_OPS.has(o.op))) return res.status(400).json({ ok: false, error: 'Gecersiz veya izinsiz islem' });
  const log = rec => { try { fs.appendFileSync(MCP_LOG, JSON.stringify({ at: new Date().toISOString(), ...rec }) + '\n'); } catch { /* günlük yazılamadı */ } };
  try {
    const results = await bridge.runOps(ops, { timeoutMs: 60000 });
    let snapshot = null;
    try { snapshot = await bridge.request('doc.snapshot', {}); } catch { /* belge yok olabilir */ }
    log({ ops: ops.map(o => o.op), ok: true });
    res.json({ ok: true, results, warnings: results.warnings || [], snapshot });
  } catch (err) {
    log({ ops: ops.map(o => o.op), ok: false, error: err.message });
    res.status(502).json({ ok: false, error: err.message });
  }
});
app.post('/api/mcp/state', async (req, res) => {
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host || '');
  if (!local || req.headers['x-ajans-token'] !== BRIDGE_TOKEN) return res.status(403).json({ ok: false, error: 'Yetkisiz' });
  try { res.json({ ok: true, status: bridge.status(), snapshot: await bridge.request('doc.snapshot', {}) }); }
  catch (err) { res.status(502).json({ ok: false, error: err.message }); }
});

// Uzaktan erişilebilir (Streamable HTTP) MCP uç noktası — Cloudflare Tunnel / Tailscale Funnel ile güvenli kullanım
app.post('/mcp', async (req, res) => {
  const auth = String(req.headers.authorization || '');
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const tok = bearer || String(req.headers['x-ajans-token'] || '');
  if (!tok || tok !== BRIDGE_TOKEN) return res.status(401).json({ ok: false, error: 'Geçersiz veya eksik Bearer token' });
  try {
    const mcp = buildMcpServer();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    await mcp.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    if (!res.headersSent) res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/tunnel/status', (_req, res) => res.json({ ok: true, ...getTunnelStatus(), token: BRIDGE_TOKEN }));
app.post('/api/tunnel/start', (_req, res) => res.json({ ok: true, ...startTunnel(PORT), token: BRIDGE_TOKEN }));
app.post('/api/tunnel/stop', (_req, res) => res.json({ ok: true, ...stopTunnel(), token: BRIDGE_TOKEN }));

// Tek tıkla Antigravity Desktop mcp_config.json dosyasına ajans-os MCP sunucusunu ekler
app.post('/api/mcp/install-antigravity', (_req, res) => {
  try {
    const home = process.env.USERPROFILE || process.env.HOME || '';
    if (!home) return res.status(500).json({ ok: false, error: 'Kullanıcı ana klasörü bulunamadı.' });
    const mcpScript = path.resolve(__dirname, 'mcp', 'mcpServer.mjs');
    const targets = [
      path.join(home, '.gemini', 'config', 'mcp_config.json'),
      path.join(home, '.gemini', 'antigravity', 'mcp_config.json')
    ];
    const written = [];
    for (const file of targets) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      let cfg = {};
      if (fs.existsSync(file)) {
        try { cfg = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { cfg = {}; }
      }
      if (!cfg.mcpServers || typeof cfg.mcpServers !== 'object') cfg.mcpServers = {};
      cfg.mcpServers['ajans-os'] = {
        command: 'node',
        args: [mcpScript],
        env: { AJANSOS_PORT: String(PORT), AJANSOS_TOKEN: BRIDGE_TOKEN }
      };
      fs.writeFileSync(file, JSON.stringify(cfg, null, 2), 'utf8');
      written.push(file);
    }
    res.json({ ok: true, written, mcpScript });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/recipes', (_req, res) => res.json(listRecipes()));

// Photoshop'ta kurulu yazı tipi ailesi ve stilleri (marka fontunun ağırlıkları var mı?)
app.get('/api/ps/fonts', async (req, res) => {
  try {
    const family = typeof req.query.family === 'string' ? req.query.family.slice(0, 120) : undefined;
    res.json({ ok: true, ...(await bridge.request('fonts.list', family ? { family } : {})) });
  } catch (err) {
    res.status(502).json({ ok: false, error: err.message });
  }
});

// Photoshop yetenek testi: yeni işlemlerin PS sürümünde çalışıp çalışmadığını tek tuşla raporlar.
app.post('/api/ps/selftest', async (_req, res) => {
  try {
    const ops = selfTestOps({ dir: path.join(OUTPUT_DIR, 'selftest') });
    const report = await bridge.runOpsReport(ops, { timeoutMs: 60000 });
    res.json({ ok: true, passed: report.filter(r => r.ok).length, total: report.length, report: report.map(r => ({ ...r, label: SELFTEST_NOTES[r.op] || r.op })), pluginVersion: bridge.status().plugin || null });
  } catch (err) {
    res.status(502).json({ ok: false, error: err.message });
  }
});

async function generateOne({ brand_id, copy, format, recipe, heroImagePath, base, proEffects, autoQa }) {
  const brandRaw = db.prepare('SELECT * FROM brands WHERE id = ?').get(brand_id || firstBrandId());
  if (!brandRaw) { const e = new Error('Marka bulunamadi'); e.status = 404; throw e; }
  const brand = brandWithKit(brandRaw);
  const fmt = safeFormat(format);
  let hero;
  if (heroImagePath) {
    hero = validatedPath(heroImagePath, allowedImageRoots(), IMAGE_EXTS);
    if (!hero) { const e = new Error('Gecersiz gorsel yolu (yalnizca cikti ve marka varlik klasorleri)'); e.status = 400; throw e; }
  }
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const name = safeSegment(base, '') || `${safeSegment(brand.id, 'brand')}_${fmt}_${Date.now()}`;
  const psdPath = path.join(OUTPUT_DIR, `${name}.psd`);
  const pngPath = path.join(OUTPUT_DIR, `${name}.png`);
  const ops = buildOps({ brand, copy: copy || {}, format: fmt, recipeId: typeof recipe === 'string' ? recipe : undefined, psdPath, pngPath, heroImagePath: hero, proEffects });
  const results = await bridge.runOps(ops, { timeoutMs: 60000 });
  const { snapshot, lint } = await snapshotAndLint(fmt);
  let qa = null;
  if (autoQa !== false) {
    try { qa = await evaluateDesign({ pngPath: fs.existsSync(pngPath) ? pngPath : null, brand, copy: copy || {} }); } catch {}
  }
  return { ok: true, psdPath, pngPath, recipe: ops.recipe, scale: ops.scale, notes: ops.notes || [], warnings: results.warnings || [], lint, qa, layers: snapshot.layers };
}

app.post('/api/ps/generate', async (req, res) => {
  try {
    const { brand_id, copy, format, recipe, heroImagePath, proEffects, autoQa } = req.body || {};
    res.json(await generateOne({ brand_id, copy, format, recipe, heroImagePath, proEffects, autoQa }));
  } catch (err) {
    res.status(err.status || 502).json({ ok: false, error: err.message, step: err.step ?? null });
  }
});

// ---- İçerik takvimi ----
// Serbest metinden Firefly prompt'u (tasarımda eksik görsel için)
app.post('/api/prompts/scene', async (req, res) => {
  const { description, format, recipe, withVehicle, brand_id, angle, light, motion } = req.body || {};
  const row = brand_id ? brandRow(String(brand_id)) : null;
  const kit = row ? vault.readKit(brandVaultDir(row)) : {};
  const brief = buildFreeBrief({ description, format: safeFormat(format), recipe: typeof recipe === 'string' ? recipe : undefined, withVehicle: !!withVehicle, kit, brand: row || {}, angle, light, motion });
  if (!brief) return res.status(400).json({ ok: false, error: 'Ne istediğinizi yazın.' });
  let aiNote = '';
  try {
    const d = await directScene({ description, format: safeFormat(format), zone: brief.textZone, withVehicle: !!withVehicle, kit });
    if (d) {
      const tail = `Composition: leave the ${brief.textZone} calm, simple and uncluttered for overlaid text. No text, no watermark, no license plate, no extra logos.`;
      brief.prompt = `Photorealistic vertical photograph, ${brief.aspect}. ${d.prompt} ${tail}`;
      brief.note = 'Prompt, yapay zekâ sahne yönetmeni tarafından yazıldı.' + (d.notes.length ? ' ' + d.notes.join(' ') : '');
      brief.byAi = true;
    }
  } catch (e) { aiNote = ` (Yapay zekâ yönetmeni çalışmadı: ${String(e.message).slice(0, 80)}; çevrimdışı sürüm kullanıldı.)`; }
  if (aiNote) brief.note += aiNote;
  res.json({ ok: true, brief });
});

const calendars = createCalendarStore(DATA_DIR);
const knownRecipeIds = () => listRecipes().map(r => r.id);

const calJobs = new Map();
const manifestPath = base => path.join(OUTPUT_DIR, `${base}.json`);
const readManifest = base => { try { return JSON.parse(fs.readFileSync(manifestPath(base), 'utf8')); } catch { return null; } };

app.get('/api/calendars', (_req, res) => res.json(calendars.list()));
app.get('/api/ai/status', (_req, res) => res.json({ ...aiStatus(), imageEdit: canGenerateImages(), angles: ANGLE_OPTIONS, lights: LIGHT_OPTIONS }));
app.get('/api/brands/:id/photo-names', (req, res) => {
  const row = brandRow(req.params.id);
  if (!row) return res.status(404).json({ ok: false, error: 'Marka bulunamadi' });
  res.json({ ok: true, photos: vault.scan(brandVaultDir(row)).photos.map(p => p.name) });
});
// Referans fotoğrafı koruyup açı/ışık/ortamı değiştirerek yeni görsel üretir; sonucu markanın Üretilen klasörüne kaydeder.
app.post('/api/brands/:id/scene/generate', async (req, res) => {
  try {
    const row = brandRow(req.params.id);
    if (!row) return res.status(404).json({ ok: false, error: 'Marka bulunamadi' });
    const { photo, description, angle, light, motion, format, recipe, itemId } = req.body || {};
    const dir = brandVaultDir(row);
    const ref = vault.scan(dir).photos.find(p => p.name === photo);
    if (!ref) return res.status(400).json({ ok: false, error: 'Referans fotoğrafı seçin (Marka Merkezi > Fotoğraflar).' });
    const fmt = safeFormat(format);
    const prompt = buildEditPrompt({ description: String(description || '').slice(0, 400), angle, light, motion, format: fmt, recipe: typeof recipe === 'string' ? recipe : undefined });
    const r = await generateWithGemini({ imagePath: ref.fullPath, prompt, format: fmt });
    const saved = saveGenerated(dir, { itemId, format: fmt, buffer: r.buffer, mime: r.mime });
    res.json({ ok: true, name: saved.name, mime: r.mime, image: `data:${r.mime};base64,${r.buffer.toString('base64')}`, prompt, note: r.text.slice(0, 200), labelNote: 'Bu görsel yapay zekâ ile üretildi; paylaşırken yapay zekâ etiketini kullanın.' });
  } catch (err) { res.status(err.status || 500).json({ ok: false, error: err.message }); }
});

// Taslak: mode "text" (yazıdan, API'siz) ya da "ai" (araştıran yapay zekâ). Kaydetmez; kullanıcı onaylayınca POST /api/calendars ile kaydedilir.
app.post('/api/calendars/draft', async (req, res) => {
  try {
    const { mode, brief, month, brandId } = req.body || {};
    const row = brandId ? brandRow(String(brandId)) : null;
    if (!row) return res.status(400).json({ ok: false, error: 'Önce bir marka seçin.' });
    const dir = brandVaultDir(row), kit = vault.readKit(dir), recipeIds = knownRecipeIds();
    if (mode === 'ai') {
      const sc = vault.scan(dir), photos = vault.withTags(dir, sc.photos);
      const photoSummary = photos.length ? [`${photos.length} fotoğraf`, ...photos.filter(p => p.tagInfo).slice(0, 10).map(p => p.tagInfo.subject)] : [];
      const r = await researchCalendar({ brand: row, kit, brief: String(brief || ''), month: /^\d{4}-\d{2}$/.test(month || '') ? month : '', recipes: listRecipes(), photoSummary, brandId: row.id, knownRecipes: recipeIds });
      return res.json({ ok: true, mode: 'ai', calendar: r.calendar, warnings: r.warnings, research: r.research, provider: r.provider, model: r.model });
    }
    const p = planFromText(String(brief || ''), { month: /^\d{4}-\d{2}$/.test(month || '') ? month : '', brandId: row.id, kit });
    res.json({ ok: true, mode: 'text', calendar: normalizeCalendar(p.calendar, recipeIds), warnings: p.warnings });
  } catch (err) { res.status(err.status || 500).json({ ok: false, error: err.message }); }
});

// Yazıyla düzenleme: id verilirse kayıtlı takvim güncellenir, calendar verilirse yalnızca taslak döner.
app.post('/api/calendars/edit', (req, res) => {
  try {
    const { id, calendar, commands } = req.body || {};
    const base = id ? calendars.get(String(id)) : calendar ? normalizeCalendar(calendar, knownRecipeIds()) : null;
    if (!base) return res.status(404).json({ ok: false, error: 'Takvim bulunamadi' });
    const r = applyEdits(base, String(commands || ''), knownRecipeIds());
    if (id && r.applied.length) calendars.save({ ...r.calendar, brandId: base.brandId });
    res.json({ ok: true, calendar: r.calendar, applied: r.applied, errors: r.errors });
  } catch (err) { res.status(err.status || 500).json({ ok: false, error: err.message }); }
});

// Fotoğraf içeriği etiketleme (anahtar gerekir). Her çağrıda en fazla 6 yeni fotoğraf.
app.post('/api/brands/:id/photos/tag', async (req, res) => {
  const row = brandRow(req.params.id);
  if (!row) return res.status(404).json({ ok: false, error: 'Marka bulunamadi' });
  const st = aiStatus();
  if (!st.claude && !st.gemini) return res.status(400).json({ ok: false, error: 'Yapay zekâ anahtarı yok. Ayarlar bölümünden Claude ya da Gemini anahtarı girin.' });
  const dir = brandVaultDir(row);
  const todo = vault.withTags(dir, vault.scan(dir).photos).filter(p => !p.tagInfo);
  let tagged = 0; const failures = [];
  for (const p of todo.slice(0, 6)) {
    try {
      const r = await tagPhoto(p.fullPath);
      if (r.ok) { vault.setTag(dir, p, r.tags); tagged++; } else failures.push(`${p.name}: ${r.reason}`);
    } catch (e) { failures.push(`${p.name}: ${e.message}`); }
  }
  res.json({ ok: true, tagged, remaining: Math.max(0, todo.length - tagged - failures.length), failures });
});

app.post('/api/calendars', (req, res) => {
  try {
    const cal = normalizeCalendar(req.body?.calendar ?? req.body, knownRecipeIds());
    const brandId = String(req.body?.brandId || cal.brandId || '');
    if (brandId && !brandRow(brandId)) return res.status(400).json({ ok: false, error: 'Marka bulunamadi' });
    cal.brandId = brandId;
    res.json({ ok: true, calendar: { id: cal.id, title: cal.title, brandId: cal.brandId, items: cal.items.length }, saved: !!calendars.save(cal) });
  } catch (err) { res.status(err.status || 500).json({ ok: false, error: err.message }); }
});

app.put('/api/calendars/:id', (req, res) => {
  const cal = calendars.get(req.params.id);
  if (!cal) return res.status(404).json({ ok: false, error: 'Takvim bulunamadi' });
  const brandId = String(req.body?.brandId || '');
  if (brandId && !brandRow(brandId)) return res.status(400).json({ ok: false, error: 'Marka bulunamadi' });
  calendars.save({ ...cal, brandId });
  res.json({ ok: true });
});

app.delete('/api/calendars/:id', (req, res) => res.json({ ok: calendars.remove(req.params.id) }));

app.get('/api/calendars/:id', (req, res) => {
  const cal = calendars.get(req.params.id);
  if (!cal) return res.status(404).json({ ok: false, error: 'Takvim bulunamadi' });
  const row = cal.brandId ? brandRow(cal.brandId) : null;
  const dir = row ? brandVaultDir(row) : null;
  const scanned = dir ? vault.scan(dir) : { photos: [], generated: [], logo: [] };
  const photos = dir ? vault.withTags(dir, scanned.photos) : [];
  const kit = dir ? vault.readKit(dir) : {};
  const readiness = row ? vault.kitReadiness(kit, scanned, row) : null;
  const { jobs, skipped } = planJobs(cal, { photos, generated: scanned.generated, kit });
  const done = new Set(fs.existsSync(OUTPUT_DIR) ? fs.readdirSync(OUTPUT_DIR).filter(f => f.endsWith('.psd')).map(f => f.slice(0, -4)) : []);
  const logos = dir ? vault.resolveLogos(dir, kit) : {};
  const sum = a => { const i = analyzePhoto(a.fullPath); return { name: a.name, orientation: i?.orientation || '', size: i ? `${i.w}×${i.h}` : '', brightness: i?.brightness ?? null }; };
  res.json({
    ok: true, calendar: cal, brandReady: !!row, readiness,
    vaultInfo: row ? {
      brandId: row.id, brandName: row.name, primary: kit.colors?.primary || row.primary_color || '',
      logos: scanned.logo.map(a => { const i = analyzeLogo(a.fullPath); return { name: a.name, kind: i?.kind || 'unknown', boxed: !!i?.boxed, role: logos.onDark?.path === a.fullPath && logos.onLight?.path === a.fullPath ? 'her iki zemin' : logos.onDark?.path === a.fullPath ? 'koyu zeminde' : logos.onLight?.path === a.fullPath ? 'açık zeminde' : '' }; }),
      photos: photos.map(a => ({ ...sum(a), subject: a.tagInfo?.subject || '' }))
    } : null,
    photoCount: photos.length, skipped,
    jobs: jobs.map(j => ({ ...j, heroImagePath: undefined, done: done.has(j.base), stale: done.has(j.base) && needsRefresh(j, readManifest(j.base)) }))
  });
});

app.post('/api/calendars/:id/run', (req, res) => {
  const cal = calendars.get(req.params.id);
  if (!cal) return res.status(404).json({ ok: false, error: 'Takvim bulunamadi' });
  if (!cal.brandId || !brandRow(cal.brandId)) return res.status(400).json({ ok: false, error: 'Takvim için bir marka seçin.' });
  if (![...calJobs.values()].every(j => j.state !== 'running')) return res.status(409).json({ ok: false, error: 'Calisan bir takvim uretimi var' });
  const { itemIds, formats, provided, onlyMissing, refresh } = req.body || {};
  const row = brandRow(cal.brandId);
  const scanned = vault.scan(brandVaultDir(row));
  const photos = vault.withTags(brandVaultDir(row), scanned.photos);
  const { jobs, skipped } = planJobs(cal, { photos, generated: scanned.generated, kit: vault.readKit(brandVaultDir(row)), provided: provided || {}, itemIds: Array.isArray(itemIds) ? itemIds : undefined, formats: Array.isArray(formats) ? formats : undefined });
  const have = new Set(fs.existsSync(OUTPUT_DIR) ? fs.readdirSync(OUTPUT_DIR).filter(f => f.endsWith('.psd')).map(f => f.slice(0, -4)) : []);
  const todo = refresh ? jobs.filter(j => !have.has(j.base) || needsRefresh(j, readManifest(j.base))) : onlyMissing ? jobs.filter(j => !have.has(j.base)) : jobs;
  const jobId = crypto.randomBytes(4).toString('hex');
  const job = { id: jobId, state: 'running', total: todo.length, done: 0, results: [], skipped };
  calJobs.set(jobId, job);
  res.status(202).json({ ok: true, jobId, total: todo.length, skipped });
  (async () => {
    for (const j of todo) {
      try {
        const r = await generateOne({ brand_id: row.id, copy: j.copy, format: j.format, recipe: j.recipe, heroImagePath: j.heroImagePath, base: j.base });
        fs.writeFileSync(manifestPath(j.base), JSON.stringify({ recipe: j.recipe, heroPath: j.heroImagePath || '', ai: j.ai, draft: j.draft, at: new Date().toISOString() }));
        job.results.push({ id: j.id, format: j.format, ok: true, draft: j.draft, psdPath: r.psdPath, pngPath: r.pngPath, lintOk: r.lint.ok, failed: r.lint.criticalFailed || [], warnings: [...j.warnings, ...r.warnings] });
      } catch (err) {
        job.results.push({ id: j.id, format: j.format, ok: false, error: err.message });
        if (/baglan|connect|timeout|plugin/i.test(err.message)) { job.state = 'error'; job.error = err.message; break; }
      }
      job.done++;
    }
    if (job.state === 'running') job.state = 'done';
  })();
});

app.get('/api/calendars/jobs/:jobId', (req, res) => {
  const job = calJobs.get(req.params.jobId);
  if (!job) return res.status(404).json({ ok: false, error: 'Is bulunamadi' });
  res.json({ ok: true, ...job });
});

app.post('/api/ps/revise', async (req, res) => {
  try {
    const { instruction, psdPath, format } = req.body || {};
    const fmt = safeFormat(format);
    const safePsd = psdPath ? validatedPath(psdPath, [OUTPUT_DIR], new Set(['.psd'])) : null;
    if (psdPath && !safePsd) return res.status(400).json({ ok: false, error: 'Gecersiz PSD yolu (yalnizca cikti klasoru)' });
    const rev = parseRevision(instruction);
    if (rev.delta === null) return res.status(400).json({ ok: false, error: 'Revize anlaşılamadı: "büyüt" veya "küçült" belirtin (örn. "başlığı 8 punto büyüt").' });
    const { snapshot } = await snapshotAndLint(fmt);
    const layer = pickLayer(snapshot, rev.kind);
    if (!layer || !layer.text) return res.status(404).json({ ok: false, error: `Hedef metin katmanı bulunamadı (${rev.kind}). Katmanlar: ${snapshot.layers.map(l => l.name).join(', ')}` });
    const target = Math.max(8, Math.round(layer.text.size + rev.delta));
    const change = await bridge.request('layer.setTextSize', { name: layer.name, size: target });
    if (safePsd) await bridge.request('doc.save', { psdPath: safePsd, pngPath: safePsd.replace(/\.psd$/i, '.png') }, { timeoutMs: 60000 });
    const after = await snapshotAndLint(fmt);
    res.json({ ok: true, layer: layer.name, sizeBefore: change.before, sizeAfter: change.after, lint: after.lint, layers: after.snapshot.layers, pngPath: safePsd ? safePsd.replace(/\.psd$/i, '.png') : null });
  } catch (err) {
    res.status(502).json({ ok: false, error: err.message });
  }
});

if (fs.existsSync(FRONTEND_DIST)) {
  app.use(express.static(FRONTEND_DIST));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(FRONTEND_DIST, 'index.html'));
  });
}

function verifyBridgeUpgrade(req, url) {
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host || '') && url.searchParams.get('token') === BRIDGE_TOKEN;
}

// UXP 'localhost' adresini IPv4 veya IPv6'ya çözebilir; ikisini de yalnızca yerel arayüzde dinle.
// serverReady: IPv4 dinleyici hazır olunca çözülür, port dolu/yasaklıysa gerçek hata ile reddedilir
// (Electron bunu kullanıcıya açıkça gösterir).
export const serverReady = new Promise((resolve, reject) => {
  for (const host of ['127.0.0.1', '::1']) {
    const server = http.createServer(app);
    attachWebSocket(server, { path: '/ps', verify: verifyBridgeUpgrade, onConnection: c => bridge.attach(c) });
    server.on('error', err => {
      if (host === '127.0.0.1') reject(err);
      else console.warn(`IPv6 dinleyici açılamadı (${err.code || err.message}); IPv4 ile devam ediliyor.`);
    });
    server.listen(PORT, host, () => {
      if (host === '127.0.0.1') {
        console.log(`AjansOS Backend calisiyor: http://127.0.0.1:${PORT}`);
        resolve();
      }
    });
  }
});

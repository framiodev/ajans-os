import test from 'node:test';
import assert from 'node:assert/strict';
import { validateResearch, researchBrand } from '../services/brandResearch.mjs';
import { validateReferenceAnalysis } from '../services/referenceAnalyzer.mjs';
import { OPS } from '../services/ps/bridge.mjs';
import { buildOps } from '../services/ps/recipes.mjs';

test('validateResearch: renkleri, font eşleşmesini ve rehber markdownunu doğrular', () => {
  const res = validateResearch({
    sector: 'Kahve',
    summary: 'Üçüncü nesil kahve markası.',
    colors: { primary: '#123456', secondary: 'bozuk', accent: '#ff0055' },
    fonts: { heading: 'Montserrat', body: 'Inter', rationale: 'Modern' },
    contentPillars: [{ name: 'Kavurma', description: 'Taze çekirdek', ratio: 40 }]
  }, { name: 'Luma', installedFonts: [{ family: 'Montserrat' }] });

  assert.equal(res.colors.primary, '#123456');
  assert.equal(res.colors.secondary, '#1F2937');
  assert.equal(res.colors.accent, '#FF0055');
  assert.deepEqual(res.fonts.matchedInstalled, ['Montserrat']);
  assert.ok(res.guidelinesMd.includes('# Luma'));
});

test('researchBrand: anahtar yokken çevrimdışı taslak döner', async () => {
  const res = await researchBrand({ name: 'TestMarka', sector: 'Teknoloji', referenceAccounts: ['@apple'] });
  assert.equal(res.mode, 'offline');
  assert.equal(res.name, 'TestMarka');
  assert.ok(res.designConcepts.length >= 3);
  assert.equal(res.competitorInsights[0].name, '@apple');
});

test('validateReferenceAnalysis: palet, efektler ve geçerli temel tarifi doğrular', () => {
  const out = validateReferenceAnalysis({
    styleName: 'Sinematik Koyu',
    baseRecipeId: 'bilinmeyen-tarif',
    palette: { bg: '#0A0A0A', surface: '#111111', text: '#FFFFFF', accent: '#E11D48' },
    effects: { colorGrade: 'cinematic', vignette: true, grain: true }
  });
  assert.equal(out.baseRecipeId, 'editorial-dark');
  assert.equal(out.effects.colorGrade, 'cinematic');
  assert.equal(out.effects.vignette, true);
});

test('Photoshop Pro OPS şemaları: blend, style, adjust, filter, clip, transform', () => {
  assert.equal(OPS['layer.blend']({ name: 'FX_Vignette', mode: 'multiply', opacity: 65 }), true);
  assert.equal(OPS['layer.blend']({ name: 'FX_Vignette', mode: 'invalidMode' }), false);
  assert.equal(OPS['layer.style']({ name: 'CTA_Button', outerGlow: { color: '#E11D48', size: 22, opacity: 45 } }), true);
  assert.equal(OPS['layer.adjust']({ name: 'Grade_Contrast', kind: 'brightnessContrast', brightness: -4, contrast: 14 }), true);
  assert.equal(OPS['layer.filter']({ name: 'BG_Base', kind: 'gaussianBlur', radius: 12 }), true);
  assert.equal(OPS['layer.clip']({ name: 'Hero_Photo' }), true);
  assert.equal(OPS['layer.transform']({ name: 'Badge', angle: -5, scaleX: 110 }), true);
});

test('buildOps: proEffects verildiğinde sinematik tonlama ve vinyet adımlarını doc.save öncesine ekler', () => {
  const ops = buildOps({
    brand: { id: 'b1', name: 'Test', primary_color: '#111827', secondary_color: '#1F2937', accent_color: '#E11D48', font_family: 'Montserrat' },
    copy: { title: 'Başlık', desc: 'Açıklama', cta: 'İncele' },
    format: 'post',
    psdPath: '/tmp/out.psd',
    pngPath: '/tmp/out.png',
    proEffects: { colorGrade: 'cinematic', vignette: true, glowAccent: true }
  });
  const opNames = ops.map(o => o.op);
  assert.ok(opNames.includes('layer.adjust'));
  assert.ok(opNames.includes('layer.blend'));
  assert.ok(opNames.includes('layer.style'));
  assert.equal(opNames[opNames.length - 1], 'doc.save');
  for (const step of ops) {
    assert.equal(OPS[step.op](step.args), true, `Şema geçmedi: ${step.op}`);
  }
});

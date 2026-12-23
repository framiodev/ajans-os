import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as v from '../services/brandVault.mjs';
import { makeTestPng } from '../services/ps/selftest.mjs';
import { writePng, logoFn } from './helpers/png.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'vault-'));

test('klasör yapısı oluşur; kit doğrulanır ve diske yazılır', () => {
  const root = tmp(); const dir = v.vaultDir(root, 'marka-x');
  v.ensureVault(dir);
  for (const f of Object.keys(v.FOLDERS)) assert.ok(fs.statSync(path.join(dir, f)).isDirectory());
  const kit = v.writeKit(dir, { colors: { primary: '#0b2545', accent: 'kırmızı', secondary: '#E63946' }, fontHeading: 'Montserrat', fontBody: '../etc', forbidden: ['ucuz', ' '], tone: 'Güvenilir' });
  assert.equal(kit.colors.primary, '#0B2545');
  assert.equal(kit.colors.accent, undefined);
  assert.equal(kit.fontBody, '');
  assert.deepEqual(kit.forbidden, ['ucuz']);
  assert.deepEqual(v.readKit(dir), kit);
});

test('yükleme: tür ve boyut denetimi, güvenli ad; yol kaçışı engellenir', () => {
  const dir = v.ensureVault(path.join(tmp(), 'b'));
  const ok = v.saveAsset(dir, 'photos', '../../kotu/foto 1.jpg', Buffer.from([1, 2, 3]));
  assert.ok(ok.fullPath.startsWith(path.join(dir, 'photos')));
  assert.equal(path.basename(ok.fullPath), 'foto 1.jpg');
  assert.throws(() => v.saveAsset(dir, 'photos', 'x.exe', Buffer.from([1])));
  assert.throws(() => v.saveAsset(dir, 'logo', 'x.jpg', Buffer.from([1])), /desteklenmeyen/);
  assert.throws(() => v.saveAsset(dir, 'nope', 'x.png', Buffer.from([1])));
  assert.throws(() => v.saveAsset(dir, 'photos', 'x.png', Buffer.alloc(v.MAX_ASSET_BYTES + 1)), /büyük/);
  assert.equal(v.scan(dir).photos.length, 1);
  v.removeAsset(dir, 'photos', 'foto 1.jpg');
  assert.equal(v.scan(dir).photos.length, 0);
  assert.throws(() => v.removeAsset(dir, 'photos', '../../x'));
});

test('logo çözümü: ad değil görüntü belirler (açık logo koyu zemine, koyu/renkli logo açık zemine)', () => {
  const dir = v.ensureVault(path.join(tmp(), 'b'));
  writePng(path.join(dir, 'logo', 'a.png'), 120, 40, logoFn([245, 245, 245], 120, 40));
  writePng(path.join(dir, 'logo', 'b.png'), 120, 40, logoFn([200, 16, 46], 120, 40));
  const logos = v.resolveLogos(dir, v.readKit(dir));
  assert.match(logos.onDark.path, /a\.png$/);
  assert.match(logos.onLight.path, /b\.png$/);
  assert.deepEqual(logos.onDark.size, { w: 120, h: 40 });
  // tek logo her iki zemine de verilir
  const one = v.ensureVault(path.join(tmp(), 'c'));
  writePng(path.join(one, 'logo', 'x.png'), 60, 20, logoFn([10, 10, 10], 60, 20));
  const l1 = v.resolveLogos(one, v.readKit(one));
  assert.ok(l1.onDark && l1.onLight);
  const rep = v.vaultReport(dir, v.readKit(dir), { font_family: '', primary_color: '' });
  assert.ok(rep.warnings.some(w => /fotoğraf/i.test(w)));
  assert.ok(!rep.warnings.some(w => /^Logo yok/.test(w)));
});

test('geçersiz marka kimliği reddedilir', () => {
  assert.throws(() => v.vaultDir('/tmp', '../../'), /Geçersiz/);
});

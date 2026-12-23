// Takvim deposu: takvimler kullanıcı verisidir, veri klasöründe JSON olarak durur.
import fs from 'node:fs';
import path from 'node:path';
import { safeSegment } from '../security.mjs';

export function createCalendarStore(dataDir) {
  const dir = path.join(dataDir, 'calendars');
  const file = id => path.join(dir, `${safeSegment(id, '')}.json`);
  const read = id => { try { return JSON.parse(fs.readFileSync(file(id), 'utf8')); } catch { return null; } };
  return {
    list() {
      try {
        return fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => read(f.slice(0, -5))).filter(Boolean)
          .map(c => ({ id: c.id, title: c.title, month: c.month, brandId: c.brandId, items: c.items.length }))
          .sort((a, b) => String(b.month).localeCompare(String(a.month)));
      } catch { return []; }
    },
    get: id => (safeSegment(id, '') ? read(id) : null),
    save(cal) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file(cal.id), JSON.stringify(cal, null, 2), 'utf8'); return cal; },
    remove(id) { try { fs.unlinkSync(file(id)); return true; } catch { return false; } }
  };
}

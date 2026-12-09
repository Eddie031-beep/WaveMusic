import { writeFileSync, unlinkSync, existsSync } from 'node:fs';
import { db, init, upsertTrack } from './db.js';

init();
const CLEAN = process.argv.includes('--clean');
const SR = 22050;

function tone(seconds, freq) {
  const n = Math.floor(SR * seconds);
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const env = Math.min(1, i / 3000, (n - i) / 3000);
    const v = Math.sin(2 * Math.PI * freq * i / SR) * 7000 * env;
    b.writeInt16LE(Math.round(v), 44 + i * 2);
  }
  return b;
}

const SEED = [
  ['Sonder', 'Kaia Lune', 'Ambient', 220, 11, ['noche', 'calma']],
  ['Low Tide', 'Mareo', 'Ambient', 196, 9, ['mar', 'calma']],
  ['Bruma', 'Costa Norte', 'Ambient', 262, 10, ['niebla']],
  ['Neon Rain', 'Vela', 'Synthwave', 330, 8, ['noche', 'retro']],
  ['Vidrio', 'Alba Ruiz', 'Synthwave', 294, 9, ['retro']],
  ['Bakelite', 'Estudio K', 'Jazz', 349, 12, ['piano', 'noche']],
  ['Hielo', 'Norte Sur', 'Jazz', 311, 10, ['piano']],
  ['Alambre', 'Taller 9', 'Electronic', 392, 8, ['ritmo']],
  ['Cinta Roja', 'Taller 9', 'Electronic', 415, 9, ['ritmo']],
  ['Prado', 'Luz de Enero', 'Folk', 247, 10, ['acustico']],
  ['Silo', 'Luz de Enero', 'Folk', 233, 11, ['acustico']],
  ['Cauce', 'Aurelio M.', 'Classical', 175, 12, ['cuerdas']]
];

const purge = () => {
  for (const t of db.prepare('SELECT id, file FROM tracks WHERE id LIKE ?').all('demo-%')) {
    if (existsSync('./media/' + t.file)) unlinkSync('./media/' + t.file);
    db.prepare('DELETE FROM tracks WHERE id = ?').run(t.id);
    db.prepare('DELETE FROM track_tags WHERE track_id = ?').run(t.id);
  }
};

purge();
if (CLEAN) { console.log('Catalogo de prueba borrado.'); process.exit(0); }

SEED.forEach(([title, artist, genre, freq, secs, tags], i) => {
  const file = 'demo-' + (i + 1) + '.wav';
  writeFileSync('./media/' + file, tone(secs, freq));
  upsertTrack({
    id: 'demo-' + (i + 1), title, artist, genre, file,
    duration: secs, license: 'CC0',
    attributionURL: 'https://example.org/cc0', tags
  });
});

console.log(SEED.length + ' pistas creadas. Total: ' +
  db.prepare('SELECT count(*) c FROM tracks').get().c);
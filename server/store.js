import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const TMP_FILE = path.join(DATA_DIR, 'db.json.tmp');

const defaults = () => ({
  version: 1,
  settings: {
    theme: 'dark',
    name: '',
    sound: true,
    lastLevel: 4
  },
  puzzles: {},
  openings: {},
  learn: {},
  plan: {},
  games: [],
  rating: { start: 500, value: 500, goal: 1200, history: [] },
  activity: {},
  meta: { created: Date.now() }
});

function read() {
  try {
    const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    const base = defaults();
    return {
      ...base,
      ...parsed,
      settings: { ...base.settings, ...(parsed.settings || {}) },
      puzzles: parsed.puzzles || {},
      openings: parsed.openings || {},
      learn: parsed.learn || {},
      plan: parsed.plan || {},
      games: parsed.games || [],
      rating: { ...base.rating, ...(parsed.rating || {}) },
      activity: parsed.activity || {},
      meta: { ...base.meta, ...(parsed.meta || {}) }
    };
  } catch {
    return defaults();
  }
}

fs.mkdirSync(DATA_DIR, { recursive: true });

export const store = {
  state: read(),
  save() {
    try {
      fs.writeFileSync(TMP_FILE, JSON.stringify(this.state));
      fs.renameSync(TMP_FILE, DB_FILE);
    } catch (err) {
      console.error('[store] could not write db:', err.message);
    }
  }
};

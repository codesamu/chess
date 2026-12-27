import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './store.js';

const CONTENT_DIR = path.join(ROOT, 'content');
const read = (name) => JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, name), 'utf8'));

const content = {
  openings: read('openings.json'),
  library: read('library.json'),
  traps: read('traps.json'),
  tactics: read('tactics.json'),
  plan: read('plan.json')
};

// Opening courses in display order: london (White), caro (Black).
export const COURSES = ['london', 'caro'];

// Every opening guide: the two original courses plus the modern guides from library.json.
export const openingGuides = (op = content.openings, lib = content.library) => [
  ...COURSES.map((k) => ({ id: k, ...op[k] })),
  ...(lib?.openings || [])
];
export const counterGuides = (lib = content.library) => lib?.counters || [];
export const trapGuides = (tr = content.traps) => tr?.traps || [];
export const allGuides = (op = content.openings, lib = content.library, tr = content.traps) => [
  ...openingGuides(op, lib),
  ...counterGuides(lib),
  ...trapGuides(tr)
];
export const allLines = (op = content.openings, lib = content.library, tr = content.traps) =>
  allGuides(op, lib, tr).flatMap((g) => g.lines || []);
export const findLine = (id) => allLines().find((l) => l.id === id) || null;
export const findPuzzle = (id) => content.tactics.puzzles.find((p) => p.id === id) || null;
export const planItemIds = () => {
  const ids = new Set();
  for (const phase of content.plan.phases) for (const item of phase.items) ids.add(item.id);
  return ids;
};

export default content;

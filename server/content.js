import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './store.js';

const CONTENT_DIR = path.join(ROOT, 'content');
const read = (name) => JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, name), 'utf8'));

const content = {
  openings: read('openings.json'),
  tactics: read('tactics.json'),
  plan: read('plan.json')
};

// Opening courses in display order: london (White), caro (Black).
export const COURSES = ['london', 'caro'];
export const allLines = (op = content.openings) => COURSES.flatMap((k) => op[k]?.lines || []);
export const findLine = (id) => allLines().find((l) => l.id === id) || null;
export const findPuzzle = (id) => content.tactics.puzzles.find((p) => p.id === id) || null;
export const planItemIds = () => {
  const ids = new Set();
  for (const phase of content.plan.phases) for (const item of phase.items) ids.add(item.id);
  return ids;
};

export default content;

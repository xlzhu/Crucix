// Wipe the generated state under runs/.
//
// Stop the server first: the translation cache and the delta memory are also held in
// memory, and a running instance writes both back on its next save — deleting the
// files under a live process only makes them reappear a few minutes later.
//
// `runs/cache` holds translations.json (the persistent translation cache, see
// lib/translate/cache.mjs). It was missing from this list, so `npm run clean` did not
// actually clear what the docs promised it cleared.

import { rm, access } from 'fs/promises';
import { join } from 'path';

const targets = [
  'runs/latest.json',
  'runs/memory',
  'runs/cache',
];

for (const target of targets) {
  const full = join(process.cwd(), target);
  try {
    await access(full);
    await rm(full, { recursive: true });
    console.log(`removed: ${target}`);
  } catch {
    // not found — skip silently
  }
}

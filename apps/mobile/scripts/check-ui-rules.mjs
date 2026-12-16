// Mel, 2026-10-11 — « vérifie tous les onglets existants et prochains pour
// que l'on puisse modifier l'ordre des cartes »: every tab of app/(tabs)/
// must put its cards in an ArrangeableStack (or Regard's DragList), itself
// or in a component it imports (two levels down). Run by `pnpm lint`.
// (The keyboard rule — TextField, PasswordField, KeyboardModal — is in
// eslint.config.js.)
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tabs = path.join(root, 'app', '(tabs)');
const ARRANGE = /\b(ArrangeableStack|DragList)\b/;

function resolveImport(from, spec) {
  const base = path.resolve(path.dirname(from), spec);
  return ['.tsx', '.ts', '/index.tsx', '/index.ts'].map((ext) => base + ext).find((file) => existsSync(file));
}

function arranges(file, depth) {
  const text = readFileSync(file, 'utf-8');
  if (ARRANGE.test(text.replace(/import[^;]*;/g, '').replace(/\/\/.*$/gm, ''))) return true;
  if (depth === 0) return false;
  for (const [, spec] of text.matchAll(/from '(\.[^']+)'/g)) {
    const target = resolveImport(file, spec);
    if (target && !target.includes(`${path.sep}ui${path.sep}`) && arranges(target, depth - 1)) return true;
  }
  return false;
}

const missing = readdirSync(tabs)
  .filter((name) => name.endsWith('.tsx') && !name.startsWith('_'))
  .filter((name) => !arranges(path.join(tabs, name), 2));

if (missing.length > 0) {
  console.error(
    `Tabs whose cards can't be reordered (use ArrangeableStack, src/components/ui/ArrangeableStack.tsx): ${missing.join(', ')}`,
  );
  process.exit(1);
}
console.log('UI rules: every tab arranges its cards.');

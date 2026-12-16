import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
const ROOT = process.argv[2];
const files = [];
(function walk(d){ for (const f of readdirSync(d)) { const p=join(d,f); if (f==='__tests__'||f==='node_modules') continue; if (statSync(p).isDirectory()) walk(p); else if (/\.tsx?$/.test(f)) files.push(relative(ROOT,p)); } })(join(ROOT,'src')); (function walk(d){ for (const f of readdirSync(d)) { const p=join(d,f); if (statSync(p).isDirectory()) walk(p); else if (/\.tsx?$/.test(f)) files.push(relative(ROOT,p)); } })(join(ROOT,'app'));
const RULES = JSON.parse(readFileSync(process.argv[3],'utf8'));
const feat = (f) => { for (const [name, pats] of Object.entries(RULES)) for (const p of pats) if (new RegExp(p).test(f)) return name; return '?'; };
const res = (from, spec) => { if (!spec.startsWith('.')) return null; const base = resolve(ROOT, dirname(from), spec); for (const c of [base+'.ts',base+'.tsx',join(base,'index.ts'),join(base,'index.tsx')]) if (existsSync(c)) return relative(ROOT,c); return null; };
const edges = {}; const unknown = new Set(); const size = {};
for (const f of files) { const a = feat(f); size[a]=(size[a]??0)+1; if (a==='?') unknown.add(f);
  const src = readFileSync(join(ROOT,f),'utf8');
  for (const m of src.matchAll(/(?:import|export)[^'"]*?from\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g)) { const t = res(f, m[1]??m[2]); if (!t) continue; const b = feat(t); if (b===a) continue; const k=`${a} -> ${b}`; (edges[k] ??= new Set()).add(`${f} => ${t}`); } }
console.log('TAILLE', JSON.stringify(size));
console.log('NON CLASSÉS', [...unknown].join(' '));
for (const [k,v] of Object.entries(edges).sort((x,y)=>y[1].size-x[1].size)) console.log(v.size, k);
if (process.argv[4]) for (const [k,v] of Object.entries(edges)) if (k.startsWith(process.argv[4]+' ->')||k.endsWith('-> '+process.argv[4])) for (const e of v) console.log('  ', k, ':', e);

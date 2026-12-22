/**
 * Tranches e2e de ci.yml : chaque recette (node apps/web/e2e/<recette>.mjs) est dans une tranche et une seule, cette
 * tranche est dans la matrice du job e2e-shard, chaque tranche de la matrice a au moins une recette, et le job agrégé
 * `e2e` (contrôle requis) attend toute la matrice. Lecture du texte du workflow, sans dépendance.
 *
 *   node scripts/ci/tranches-e2e.mjs [.github/workflows/ci.yml]
 */
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

function bloc(lignes, nom) {
  const debut = lignes.findIndex((l) => l === `  ${nom}:`);
  if (debut === -1) return null;
  let fin = debut + 1;
  while (fin < lignes.length && !/^ {2}[a-z]/.test(lignes[fin])) fin++;
  return lignes.slice(debut, fin);
}

export function controlerTranchesE2e(texte) {
  const erreurs = [];
  const lignes = texte.split('\n');
  const shard = bloc(lignes, 'e2e-shard');
  const agrege = bloc(lignes, 'e2e');
  if (!shard) return { erreurs: ['job e2e-shard introuvable'], recettes: new Map(), tranches: [] };
  const m = shard.join('\n').match(/^ {8}shard: \[([^\]]+)\]/m);
  const tranches = m ? m[1].split(',').map((s) => s.trim()) : [];
  if (tranches.length === 0) erreurs.push('matrice e2e-shard sans tranches');
  if (new Set(tranches).size !== tranches.length) erreurs.push(`tranche répétée dans la matrice : ${tranches.join(', ')}`);
  // Étapes : condition `if` et recettes lancées.
  const etapes = [];
  let cur = null;
  for (const l of shard) {
    if (/^ {6}- /.test(l)) { cur = { si: null, recettes: [] }; etapes.push(cur); }
    if (!cur) continue;
    const si = l.match(/^ {6}(?:- | {2})if: (.*)$/);
    if (si) cur.si = si[1].trim();
    for (const r of l.matchAll(/node apps\/web\/e2e\/([a-z0-9-]+)\.mjs/g)) cur.recettes.push(r[1]);
  }
  const recettes = new Map();
  for (const e of etapes) {
    if (e.recettes.length === 0) continue;
    const t = e.si && e.si.match(/^\$\{\{ (?:always\(\) && )?matrix\.shard == '([a-z0-9-]+)' \}\}$/);
    if (!t) { erreurs.push(`${e.recettes.join(', ')} : condition de tranche absente ou non reconnue (${e.si ?? 'aucune'})`); continue; }
    if (!tranches.includes(t[1])) erreurs.push(`${e.recettes.join(', ')} : tranche « ${t[1]} » absente de la matrice`);
    for (const r of e.recettes) {
      const s = recettes.get(r) ?? new Set();
      s.add(t[1]);
      recettes.set(r, s);
    }
  }
  for (const [r, s] of recettes) if (s.size > 1) erreurs.push(`${r} : dans plusieurs tranches (${[...s].join(', ')})`);
  for (const t of tranches) if (![...recettes.values()].some((s) => s.has(t))) erreurs.push(`tranche « ${t} » sans recette`);
  if (!agrege) erreurs.push('job agrégé e2e introuvable');
  else {
    const corps = agrege.join('\n');
    if (!/^ {4}needs: (?:e2e-shard|\[[^\]]*\be2e-shard\b[^\]]*\])$/m.test(corps)) erreurs.push("le job e2e n'attend pas e2e-shard");
    if (!/needs\.e2e-shard\.result/.test(corps)) erreurs.push('le job e2e ne vérifie pas le résultat de e2e-shard');
  }
  return { erreurs, recettes, tranches };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const fichier = process.argv[2] ?? '.github/workflows/ci.yml';
  const { erreurs, recettes, tranches } = controlerTranchesE2e(fs.readFileSync(fichier, 'utf8'));
  if (erreurs.length) { for (const e of erreurs) console.error(`✗ ${e}`); process.exit(1); }
  const parTranche = tranches.map((t) => `${t} ${[...recettes.values()].filter((s) => s.has(t)).length}`);
  console.log(`✓ ${recettes.size} recettes e2e, chacune dans une tranche et une seule ; tranches requises par e2e : ${parTranche.join(', ')}`);
}

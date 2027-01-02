#!/usr/bin/env node
/**
 * Porte R (GWS-395, 25.12.2026) : aucune recette e2e n'est oubliée. Chaque fichier apps/web/e2e/*.mjs|*.mts (hors
 * aides lib-*) doit être joué par la CI, c'est-à-dire :
 *   1. cité dans un workflow (.github/workflows/*.yml) ;
 *   2. ou cité par un script lui-même cité dans un workflow (ex. scripts/validation/studio-v1-functional.py) ;
 *   3. ou importé (import statique ./x.mjs), directement ou de proche en proche, par une recette jouée ;
 *   4. ou inscrit dans scripts/ci/recettes-hors-ci.json avec son motif (outil de mesure, capture, recette manuelle).
 * Un titre d'étape ou un commentaire ne compte pas : seul ce qui s'exécute joue une recette.
 * Une inscription périmée (recette jouée, ou fichier disparu) est aussi une erreur : la liste ne grossit pas en silence.
 *
 *   node scripts/ci/recettes-orphelines.mjs        → code 1 et la liste si une recette n'est ni jouée ni inscrite
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const RACINE_DEFAUT = fileURLToPath(new URL("../../", import.meta.url));

/** Ce qui s'exécute : sans les lignes de commentaire, les fins de ligne commentées, ni les titres (« name: ») d'un
 * workflow. Citer une recette dans un titre ou un commentaire ne la joue pas. */
export function texteExecute(texte, chemin) {
  const js = /\.(mjs|js)$/.test(chemin);
  const sansBlocs = js ? texte.replace(/\/\*[\s\S]*?\*\//g, "") : texte;
  return sansBlocs.split("\n").map((l) => (js ? l.replace(/(^|\s)\/\/.*$/, "$1") : l.replace(/(^|\s)#.*$/, "$1")))
    .filter((l) => !(/\.ya?ml$/.test(chemin) && /^\s*(?:-\s+)?name\s*:/.test(l))).join("\n");
}

export function controlerRecettes(racine = RACINE_DEFAUT) {
  const lire = (c) => readFileSync(join(racine, c), "utf8");
  const dossier = "apps/web/e2e";
  const recettes = readdirSync(join(racine, dossier)).filter((f) => /\.(mjs|mts)$/.test(f) && !f.startsWith("lib-") && !f.includes(".tmp."));
  const workflows = readdirSync(join(racine, ".github/workflows")).filter((f) => /\.ya?ml$/.test(f)).map((f) => texteExecute(lire(`.github/workflows/${f}`), f)).join("\n");
  // Scripts cités par un workflow (scripts/…, deploy/…) : ce qu'ils citent est joué aussi.
  const scripts = [...new Set([...workflows.matchAll(/\b((?:scripts|deploy)\/[\w./-]+\.(?:py|sh|mjs|js))\b/g)].map((m) => m[1]))]
    .filter((c) => existsSync(join(racine, c)));
  const textesJoues = [workflows, ...scripts.map((c) => texteExecute(lire(c), c))].join("\n");
  const joues = new Set(recettes.filter((f) => textesJoues.includes(`${dossier}/${f}`)));
  // Fermeture par import statique.
  const pile = [...joues];
  while (pile.length) {
    const f = pile.pop();
    for (const m of texteExecute(lire(`${dossier}/${f}`), f).matchAll(/(?:from|import)\s*\(?\s*["']\.\/([\w.-]+\.(?:mjs|mts))["']/g)) {
      if (recettes.includes(m[1]) && !joues.has(m[1])) { joues.add(m[1]); pile.push(m[1]); }
    }
  }
  const cheminListe = "scripts/ci/recettes-hors-ci.json";
  const inscrites = existsSync(join(racine, cheminListe)) ? JSON.parse(lire(cheminListe)) : {};
  const erreurs = [];
  for (const f of recettes) {
    if (!joues.has(f) && !(f in inscrites)) erreurs.push(`${dossier}/${f} : jouée par aucun workflow et absente de ${cheminListe}`);
  }
  for (const [f, motif] of Object.entries(inscrites)) {
    if (!recettes.includes(f)) erreurs.push(`${cheminListe} : ${f} n'existe plus`);
    else if (joues.has(f)) erreurs.push(`${cheminListe} : ${f} est jouée par la CI, inscription à retirer`);
    if (typeof motif !== "string" || motif.trim().length < 10) erreurs.push(`${cheminListe} : ${f} sans motif`);
  }
  return { erreurs, joues: [...joues].sort(), inscrites: Object.keys(inscrites).sort(), recettes: recettes.length };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { erreurs, joues, inscrites, recettes } = controlerRecettes();
  console.log(`${recettes} recette(s) : ${joues.length} jouée(s) par la CI, ${inscrites.length} inscrite(s) hors CI`);
  for (const e of erreurs) console.error(`✗ ${e}`);
  process.exit(erreurs.length ? 1 : 0);
}

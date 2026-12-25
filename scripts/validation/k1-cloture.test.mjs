// Garde de la fiche de clôture K1 (docs/workstreams/moteur-3d/K1-CLOTURE.md) : contrat GeoData → Atelier / Planche.
// Rend visibles l'arrivée d'un producteur (K1-M1) et d'un hôte consommateur (K1-M2) : chacun doit mettre la fiche à jour.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const FORMAT = "packages/geodata-model/src/contrats.ts";
const CONTRAT = "apps/web/src/lib/contrats-projet/contrat-geodata-k1.ts";
const DOSSIER = "apps/web/src/lib/contrats-projet/";
const FICHE = "docs/workstreams/moteur-3d/K1-CLOTURE.md";
/** Un seul producteur et un seul hôte raccordés : en ajouter un demande de le décrire dans la fiche. */
const PRODUCTEURS = ["apps/api/src/lib/geodata/terrain/raccord-k1.ts"];
const HOTES = [`${DOSSIER}lecture-k1.ts`];
const TEMOIN = "apps/web/e2e/a10-terrain-rendu-temoin.ts";

function fichiers(dossier) {
  const sortie = [];
  const parcourir = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.name === "node_modules" || e.name === "dist" || e.name.startsWith(".")) continue;
      const p = join(d, e.name);
      if (e.isDirectory()) parcourir(p);
      else if (/\.(ts|tsx|mts|mjs|js)$/.test(e.name)) sortie.push(relative(racine, p).split(sep).join("/"));
    }
  };
  parcourir(join(racine, dossier));
  return sortie;
}
const sources = [...fichiers("apps"), ...fichiers("packages")];
const lire = (f) => readFileSync(join(racine, f), "utf8");
const estTest = (f) => /\.test(-utils)?\.[a-z]+$/.test(f) || f.startsWith("apps/web/e2e/");

test("un seul format K1, défini par le modèle GeoData et repris par le contrat", () => {
  assert.match(lire(FORMAT), /export const FORMAT_K1 = "geodata-vers-atelier-planche\/1" as const;/);
  assert.match(lire(CONTRAT), /export \{ FORMAT_K1 \};/);
  assert.match(lire(CONTRAT), /import \{ FORMAT_K1,[^}]*\} from "@parcours\/geodata-model";/);
  const ailleurs = sources.filter((f) => f !== FORMAT && lire(f).includes("geodata-vers-atelier-planche/"));
  assert.deepEqual(ailleurs, [], "format K1 écrit en dur hors de sa définition");
});

test("une aide d'essai (.test-utils) n'est importée que par des essais", () => {
  const importeurs = sources.filter((f) => /from ["'][^"']+\.test-utils(\.js)?["']/.test(lire(f)));
  assert.deepEqual(importeurs.filter((f) => !estTest(f)), []);
});

test("K1-M1 : le seul producteur du produit est celui de K1-CLOTURE.md", () => {
  const producteurs = sources.filter((f) => !estTest(f) && f !== CONTRAT && /format:\s*FORMAT_K1/.test(lire(f)));
  assert.deepEqual(producteurs, PRODUCTEURS);
  for (const f of PRODUCTEURS) assert.ok(lire(FICHE).includes(f), `${f} absent de la fiche`);
});

test("contrat importé seulement dans lib/contrats-projet, les tests et le témoin", () => {
  const importeurs = sources.filter((f) => /contrat-geodata-k1["']/.test(lire(f)));
  const hors = importeurs.filter((f) => !f.startsWith(DOSSIER) && !estTest(f));
  assert.deepEqual(hors, [], "un hôte lit K1 sans passer par terrain-scene-a10");
});

test("K1-M2 : le seul appelant de preparerTerrainSceneA10 est celui de K1-CLOTURE.md, et il compare le site avant de poser", () => {
  const appelants = sources.filter((f) => f !== `${DOSSIER}terrain-scene-a10.ts` && f !== TEMOIN && !estTest(f)
    && /preparerTerrainSceneA10\s*\(/.test(lire(f)));
  assert.deepEqual(appelants, HOTES);
  for (const f of HOTES) {
    assert.ok(lire(FICHE).includes(f), `${f} absent de la fiche`);
    const s = lire(f);
    assert.ok(s.indexOf("if (autreSite) return autreSite;") > 0 && s.indexOf("if (autreSite) return autreSite;") < s.indexOf("preparerTerrainSceneA10(hote"), "relief posé sans comparer le site");
  }
});

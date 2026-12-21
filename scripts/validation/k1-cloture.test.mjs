// Garde de la fiche de clôture K1 (docs/workstreams/moteur-3d/K1-CLOTURE.md) : contrat GeoData → Atelier / Planche.
// Rend visibles l'arrivée d'un producteur (K1-M1) et d'un hôte consommateur (K1-M2) : chacun doit mettre la fiche à jour.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CONTRAT = "apps/web/src/lib/contrats-projet/contrat-geodata-k1.ts";
const PRODUCTEUR_G25 = "apps/api/src/lib/geodata/enveloppe-site-k1.ts";
const ACCES_GEODATA = "apps/api/src/lib/geodata/acces.ts";
const ROUTE_SITES = "apps/api/src/routes/geodata/sites.ts";
const DOSSIER = "apps/web/src/lib/contrats-projet/";
const LECTURE_TERRAIN = `${DOSSIER}lecture-terrain-k1.ts`;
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
const estTest = (f) => /\.test\.[a-z]+$/.test(f) || f.startsWith("apps/web/e2e/");

test("un seul format K1, défini par le contrat", () => {
  assert.match(lire(CONTRAT), /export const FORMAT_K1 = "geodata-vers-atelier-planche\/1" as const;/);
  const ailleurs = sources.filter((f) => f !== CONTRAT && lire(f).includes("geodata-vers-atelier-planche/"));
  assert.deepEqual(ailleurs, [], "format K1 écrit en dur hors du contrat");
});

test("K1-M1 : une route GeoData et un assembleur K1 dans la frontière neutre", () => {
  assert.match(lire(ROUTE_SITES), /sitesRouter\.post\("\/sites\/:id\/enveloppe"/);
  assert.match(lire(ROUTE_SITES), /produireEnveloppeSiteK1\(req\.user!\.id, req\.params\.id, req\.body\)/);
  assert.match(lire(PRODUCTEUR_G25), /constituerEnveloppeSite\(reconstruite\)/);
  assert.match(lire(ACCES_GEODATA), /client\.query\(lectureRepetable \? "BEGIN ISOLATION LEVEL REPEATABLE READ, READ ONLY" : "BEGIN"\)/);
  assert.match(lire(PRODUCTEUR_G25), /}, \{ lectureRepetable: true \}\)/);
  assert.doesNotMatch(lire(PRODUCTEUR_G25), /SET TRANSACTION/);
  assert.match(lire(CONTRAT), /export function constituerContratK1\(/);
  const assembleurs = sources.filter((f) => !estTest(f) && /constituerContratK1\s*\(/.test(lire(f)));
  assert.deepEqual(assembleurs.sort(), [CONTRAT, LECTURE_TERRAIN].sort(), "assembler K1 reste dans la frontière neutre");
  const producteurs = sources.filter((f) => !estTest(f) && f !== CONTRAT && /format:\s*FORMAT_K1/.test(lire(f)));
  assert.deepEqual(producteurs, []);
});

test("contrat importé seulement dans lib/contrats-projet, les tests et le témoin", () => {
  const importeurs = sources.filter((f) => /contrat-geodata-k1["']/.test(lire(f)));
  const hors = importeurs.filter((f) => !f.startsWith(DOSSIER) && !estTest(f));
  assert.deepEqual(hors, [], "un hôte lit K1 sans passer par terrain-scene-a10");
});

test("K1-M2b : seul le raccord neutre appelle preparerTerrainSceneA10", () => {
  const appelants = sources.filter((f) => f !== `${DOSSIER}terrain-scene-a10.ts` && f !== TEMOIN && !estTest(f)
    && /preparerTerrainSceneA10\s*\(/.test(lire(f)));
  assert.deepEqual(appelants, [LECTURE_TERRAIN]);
});

test("K1-M2c : l'appel du raccord par un hôte doit mettre à jour K1-CLOTURE.md", () => {
  const hotes = sources.filter((f) => f !== LECTURE_TERRAIN && !estTest(f) && /lecture-terrain-k1["']/.test(lire(f)));
  assert.deepEqual(hotes, []);
});

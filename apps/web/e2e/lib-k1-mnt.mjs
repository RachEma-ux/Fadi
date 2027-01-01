/**
 * MNT entièrement synthétique, réservé aux bases jetables. Le volume terrain et
 * DATABASE_URL sont ceux de l'API de recette. Aucun fichier du dépôt à importer.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { request } from "playwright";
import { register } from "tsx/esm/api";
import { inscrireAvecContexte } from "./lib-inscription.mjs";

const local = new Set(["localhost", "127.0.0.1", "[::1]"]);
const api = fileURLToPath(new URL("../../api/", import.meta.url));
function publication(email, retirer = false) {
  execFileSync("npm", ["run", "geodata:role", "--", "--email", email, "--role",
    "responsable-publication", ...(retirer ? ["--retirer"] : [])], { cwd: api });
}

// Coins en EPSG:2056. Les deux anneaux valides encadrent quatre colonnes NoData.
function anneau(x, y, largeur, hauteur) {
  return [[x, y], [x + largeur, y], [x + largeur, y - hauteur], [x, y - hauteur], [x, y]];
}

async function preparerVersion(auteur, reglage) {
  const { pool } = await import("../../api/src/db/client.ts");
  try {
    const { StockageTerrain } = await import("../../api/src/lib/geodata/terrain/stockage.ts");
    const { ficheSynthetique, ecrireFixture, ETIQUETTE_TEST } = await import("../../api/src/lib/geodata/terrain/fixtures-synthetiques.ts");
    const { validerDeclarationTerrain } = await import("@parcours/geodata-model");
    const { importerTerrain } = await import("../../api/src/lib/geodata/terrain/import.ts");
    const { traiterVersion, deciderRevue } = await import("../../api/src/lib/geodata/terrain/traitement.ts");
    const { transformer } = await import("../../api/src/lib/geodata/terrain/services.ts");
    const volume = new StockageTerrain(process.env.GEODATA_TERRAIN_DIR);
    await volume.preparer();
    const cle = "test-k1-" + randomUUID();
    const nom = cle + ".tif";
    const pas = 10, cote = 140, rayon = 500, nodata = -9999;
    const ouest = 2661800, nord = 1211200, taille = cote * pas;
    const centre = [ouest + taille / 2, nord - taille / 2];
    assert.ok(taille / 2 >= rayon);
    const surfaces = [anneau(ouest, nord, 96 * pas, taille),
      anneau(ouest + 100 * pas, nord, (cote - 100) * pas, taille)];
    ecrireFixture(volume.cheminDepot(nom), reglage?.relief ?? {
      largeur: cote, hauteur: cote, pas, origine: [ouest, nord], nodata,
      valeur(colonne) {
        const x = ouest + (colonne + 0.5) * pas;
        return surfaces.some(r => x > r[0][0] && x < r[1][0]) ? colonne - cote / 2 : nodata;
      },
    });
    const fiche = validerDeclarationTerrain(ficheSynthetique({
      cle, synthetique: true, etiquette: ETIQUETTE_TEST, fichier: { nom, format: "GeoTIFF" },
      pasNatif: { valeur: pas, unite: "m" }, nodata, ...reglage?.fiche,
    }));
    if (!fiche.ok) throw new Error(fiche.erreurs.join(", "));
    const db = await pool.connect();
    try {
      const { versionId: id, etat } = await importerTerrain(db, volume, fiche.declaration,
        { deposePar: auteur, quotaOctets: 1024 ** 3 });
      assert.equal(etat, "traitement");
      await traiterVersion(db, volume, id, auteur);
      await deciderRevue(db, id, "accepte", ETIQUETTE_TEST, auteur);
      const [[lon, lat]] = await transformer(db, [reglage?.centre ?? centre], reglage?.relief.epsg ?? 2056, 4326);
      return { lieu: { lon, lat, id }, etiquette: fiche.declaration.etiquette };
    } finally { db.release(); }
  } finally { if (!reglage?.suite) await pool.end(); }
}

/** `reglage` remplace le relief par défaut : fixture, centre dans son repère et champs de la fiche ; `suite` : un autre relief suivra. */
export async function preparerMntK1(base, reglage) {
  assert.equal(process.env.FADI_RECETTE_JETABLE, "oui");
  assert.notEqual(process.env.NODE_ENV, "production");
  const cible = new URL(process.env.DATABASE_URL);
  assert.ok(local.has(new URL(base).hostname) && local.has(cible.hostname), "Serveurs de recette locaux requis");
  assert.match(cible.pathname, /^\/(?:fadi_e2e|[a-z0-9_]+_jetable)$/, "Base de recette jetable requise");
  assert.ok(isAbsolute(process.env.GEODATA_TERRAIN_DIR ?? ""), "Volume terrain partagé absolu requis");
  delete process.env.K1_LIEU;
  const client = await request.newContext({ baseURL: base, extraHTTPHeaders: { origin: base } });
  try {
    const email = "mnt-" + randomUUID() + "@example.test";
    const compte = await inscrireAvecContexte(client, base, { email, password: randomUUID() + "Aa1!" });
    assert.equal(compte.status, 201);
    assert.ok(compte.body.id);
    publication(email);
    try {
      // Les étapes amont sont les services de l'API utilisés par la commande terrain.
      // La publication passe obligatoirement par la route et sa garde de rôle.
      const desinscrire = register();
      const { lieu, etiquette } = await preparerVersion(compte.body.id, reglage).finally(desinscrire);
      const racine = "/geodata/api/terrain";
      const r = await client.post(racine + "/versions/" + lieu.id + "/publier", { data: { motif: "Données synthétiques — test seulement" } });
      assert.equal(r.status(), 200);
      assert.equal((await r.json()).publiee, lieu.id);
      const catalogue = await client.get(racine + "/jeux?produit=MNT");
      assert.equal(catalogue.status(), 200);
      const source = (await catalogue.json()).jeux.find(j => j.versionId === lieu.id);
      assert.equal(source?.etiquette, etiquette);
      assert.equal(source.acces, "local");
      assert.match(source.empreinte, /^[a-f0-9]{64}$/);
      if (!reglage) assert.equal(source.couverture.coordinates.length, 2);
      process.env.K1_LIEU = JSON.stringify(lieu);
      console.log("MNT K1 publié par API", etiquette, lieu.id);
    } finally { publication(email, true); }
  } finally { await client.dispose(); }
}

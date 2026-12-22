/**
 * B4 sur la base PostGIS migrée et attestée par le job API : lectures SQL des statistiques d'un territoire, tables
 * GeoData masquées par des tables temporaires aux données fictives. Version en vigueur de chaque niveau, densité, part,
 * contrôle des totaux, contour incomplet et évolution.
 */
import assert from "node:assert/strict";
import { afterAll, describe, it } from "vitest";
import { pool } from "../db/client.js";
import { statistiquesFiche } from "../lib/geodata/statistiques-fiche.js";

afterAll(async () => { await pool.end(); });

const DROITS = '{"consultation":"autorise","calcul":"autorise","stockage":"autorise"}';
const CONTROLES = '{"ok":true,"empreinte":{"calculee":"h"},"tableau":{"fichier":"t.csv","empreinte":"ht"}}';

describe("GeoData — statistiques de la fiche d'un territoire (B4)", () => {
  it("lit la version en vigueur, puis densité, part, contrôle et évolution", async () => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
      await client.query("SET LOCAL search_path TO pg_temp, public");
      await client.query(`
        CREATE TEMP TABLE geodata_sources(id text, cle text, espace_id text) ON COMMIT DROP;
        CREATE TEMP TABLE geodata_prix_sources(fiche_geodata text, statut text, licence text,
          empreinte_registre text, revue_le date, revue_avant date) ON COMMIT DROP;
        CREATE TEMP TABLE geodata_versions(id text PRIMARY KEY, source_id text, espace_id text, empreinte text, licence text, attribution text,
          droits jsonb, controles jsonb, etat text, qualification text, synthetique boolean, publiee_le timestamptz) ON COMMIT DROP;
        CREATE TEMP TABLE geodata_couches(id text, version_id text) ON COMMIT DROP;
        CREATE TEMP TABLE geodata_indicateurs(id text PRIMARY KEY, couche_id text, titre text, unite text, periode text, nature text, methode text,
          denominateur text, description text, famille text, modalite text, milieu text, sexe text) ON COMMIT DROP;
        CREATE TEMP TABLE geodata_objets(couche_id text, code text, proprietes jsonb, geom geometry) ON COMMIT DROP;
        CREATE TEMP TABLE geodata_valeurs(indicateur_id text, code text, valeur double precision, motif_absence text) ON COMMIT DROP;
        CREATE TEMP TABLE geodata_fichiers(chemin text, role text, empreinte text, retire_le timestamptz) ON COMMIT DROP;
        INSERT INTO geodata_fichiers VALUES ('d.geojson','donnees','h',NULL), ('t.csv','donnees','ht',NULL);
        INSERT INTO geodata_sources VALUES ('pays','hcp-rgph2024-royaume',NULL), ('reg','hcp-rgph2024-population-regions',NULL),
          ('pro','hcp-rgph2024-population-provinces',NULL), ('com','hcp-rgph2024-population-communes',NULL);
      `);
      const publier = async (source: string, version: string, le: string, periode: string, valeurs: [string, number | null, string?][]) => {
        await client.query("INSERT INTO geodata_versions VALUES ($1,$2,NULL,'h','CC BY 4.0','Recette',$3,$4,'publiee','qualifiee',false,$5)", [version, source, DROITS, CONTROLES, le]);
        await client.query("INSERT INTO geodata_couches VALUES ($1,$2)", [`c-${version}`, version]);
        await client.query("INSERT INTO geodata_indicateurs VALUES ($1,$2,'Population légale','personnes',$3,'source','m',NULL,'','Population légale',NULL,'ensemble','ensemble')", [`i-${version}`, `c-${version}`, periode]);
        for (const [i, [code, valeur, proprietes]] of valeurs.entries()) {
          await client.query("INSERT INTO geodata_objets VALUES ($1,$2,$3,ST_MakeEnvelope($4::float8,0,$4::float8+1,1,4326))", [`c-${version}`, code, proprietes ?? "{}", i]);
          await client.query("INSERT INTO geodata_valeurs VALUES ($1,$2,$3,$4)", [`i-${version}`, code, valeur, valeur === null ? "non-publiee" : null]);
        }
      };
      await publier("pays", "p", "2024-12-01", "RGPH 2024", [["MA", 4_000_000]]);
      await publier("reg", "r-ancienne", "2024-11-01", "RGPH 2024", [["01", 1], ["02", 2]]);
      await publier("reg", "r", "2024-12-01", "RGPH 2024", [["01", 1_000_000], ["02", 3_000_000, '{"contour_complet":false}']]);
      await publier("pro", "o", "2024-12-01", "RGPH 2024", [["01.1", 1_000_000], ["02.1", 3_000_000]]);
      await publier("com", "m", "2024-12-01", "RGPH 2024", [["01.1.1", 1_000_000], ["02.1.1", 2_500_000], ["02.1.2", null]]);

      const couche = { id: "c-r", versionId: "r", sourceId: "reg", privee: false, attribution: "Recette", licence: "CC BY 4.0" };
      const s = await statistiquesFiche(client, "aucun-espace", couche, "01");
      assert.ok(s);
      // Un degré carré à l'équateur : environ 12 300 km².
      assert.ok(s.densite.mesure.valeur! > 80 && s.densite.mesure.valeur! < 83);
      assert.equal(s.part.mesure.valeur, 25);
      assert.deepEqual(s.evolution, { mesure: { valeur: null, motifAbsence: "non-evaluee" }, raison: "un-seul-recensement", depuis: null });
      assert.deepEqual(s.controle?.niveaux.map((n) => [n.niveau, n.etat, n.population, n.ecart, n.sansValeur]), [
        ["regions", "concordant", 4_000_000, 0, 0], ["provinces", "concordant", 4_000_000, 0, 0], ["communes", "incomplet", 3_500_000, 500_000, 1],
      ]);
      assert.deepEqual(s.sources, [{ attribution: "Recette", periode: "RGPH 2024", licences: ["CC BY 4.0"] }]);

      const partielle = await statistiquesFiche(client, "aucun-espace", couche, "02");
      assert.equal(partielle?.densite.raison, "contour-incomplet");
      assert.equal(partielle?.part.mesure.valeur, 75);
      assert.equal(await statistiquesFiche(client, "aucun-espace", couche, "99"), null);

      await publier("reg", "r-2014", "2015-01-01", "RGPH 2014", [["01", 800_000]]);
      const suivie = await statistiquesFiche(client, "aucun-espace", couche, "01");
      assert.deepEqual(suivie?.evolution, { mesure: { valeur: 25, motifAbsence: null }, raison: null, depuis: "RGPH 2014" });

      // Dernière version non admissible au calcul : aucun repli sur une version plus ancienne.
      await client.query("UPDATE geodata_versions SET droits = droits || '{\"calcul\":\"refuse\"}' WHERE id = 'p'");
      const sansPays = await statistiquesFiche(client, "aucun-espace", couche, "01");
      assert.equal(sansPays?.part.raison, "sans-total");
      assert.equal(sansPays?.controle, null);
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });
});

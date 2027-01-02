/**
 * ASP-L10/J3 et ASP-L10-R sur la base PostGIS migrée et attestée par le job API DB-3 : lecture des contraintes
 * documentaires dans un instantané (tables GeoData masquées par des tables temporaires synthétiques), portée spatiale
 * par recouvrement de surface, propriétés exposées seulement, fin de validité masquée rendue indéterminée avec motif,
 * fin absente ou nulle sans borne, droits de consultation et de calcul, version, révision et qualification.
 */
import assert from "node:assert/strict";
import { afterAll, describe, it } from "vitest";
import { pool } from "../db/client.js";
import { lireClauseVariante } from "../lib/geodata/clause-variante.js";
import { lireConstat } from "../lib/geodata/contraintes-documentaires.js";
import { lireContraintesDansInstantane } from "./geodata/contraintes-site.js";

afterAll(async () => { await pool.end(); });

describe("GeoData — contraintes documentaires de site (ASP-L10/J3, ASP-L10-R)", () => {
  it("portée, qualification, droits, version, révision et fin de validité masquée", async () => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
      await client.query("SET LOCAL search_path TO pg_temp, public");
      await client.query(`
        CREATE TEMP TABLE geodata_espaces(id text, proprietaire_id text, type text, etat text) ON COMMIT DROP;
        CREATE TEMP TABLE geodata_zones(id text, espace_id text, nature text, etat text, crs text,
          geom geometry, revision integer) ON COMMIT DROP;
        CREATE TEMP TABLE geodata_couches(id text, version_id text, titre text, proprietes_exposees jsonb) ON COMMIT DROP;
        CREATE TEMP TABLE geodata_versions(id text, source_id text, espace_id text, libelle text, periode text,
          droits jsonb, etat text, motif_retrait text, publiee_le timestamptz,
          qualification text, synthetique boolean, licence text, attribution text, controles jsonb DEFAULT '{}'::jsonb, fichier_nom text,
          empreinte text DEFAULT 'empreinte-version') ON COMMIT DROP;
        CREATE TEMP TABLE geodata_sources(id text, cle text, espace_id text, producteur text, couverture text) ON COMMIT DROP;
        CREATE TEMP TABLE geodata_prix_sources(fiche_geodata text, statut text, licence text,
          empreinte_registre text, revue_le date, revue_avant date) ON COMMIT DROP;
        CREATE TEMP TABLE geodata_objets(couche_id text, code text, proprietes jsonb, geom geometry) ON COMMIT DROP;

        INSERT INTO geodata_espaces VALUES
          ('e-propre', 'compte-recette', 'personnel', 'actif'),
          ('e-autre', 'autre-compte', 'personnel', 'actif');
        INSERT INTO geodata_zones VALUES
          ('zone', 'e-propre', 'zone', 'active', 'EPSG:4326', ST_MakeEnvelope(0,0,5,5,4326), 7);
        INSERT INTO geodata_sources VALUES ('source', 'source-clause', NULL, 'Producteur de recette', 'Fictive');
        INSERT INTO geodata_versions VALUES
          ('v1','source',NULL,'v1',NULL,'{"consultation":"autorise","calcul":"autorise"}',
            'publiee',NULL,'2024-01-01T00:00:00Z','qualifiee',false,'licence-test','Attribution de recette'),
          ('v2','source',NULL,'v2',NULL,'{"consultation":"autorise","calcul":"autorise"}',
            'publiee',NULL,'2024-03-01T00:00:00Z','qualifiee',false,'licence-test','Attribution de recette');
        INSERT INTO geodata_couches VALUES
          ('c','v1','Couche de recette','["studio05_nature","document","repere_document","constat","juridiction",
            "debut_validite","fin_validite","non_compensable","scenario_source"]'),
          ('c2','v2','Version suivante','["studio05_nature"]');
        INSERT INTO geodata_objets VALUES
          ('c','interieur','{"studio05_nature":"clause","document":"D1","repere_document":"R1",
            "constat":"Clause de recette","juridiction":"Périmètre de recette","debut_validite":"2024-02-29",
            "fin_validite":"2024-10-01","non_compensable":true,"attribut_prive":"non exposé"}',
            ST_MakeEnvelope(1,1,2,2,4326)),
          ('c','hors','{"studio05_nature":"clause"}',ST_MakeEnvelope(6,6,7,7,4326)),
          ('c','bord','{"studio05_nature":"clause"}',ST_MakeEnvelope(5,0,6,1,4326)),
          ('c','ponctuel','{"studio05_nature":"clause"}',ST_SetSRID(ST_MakePoint(2,2),4326)),
          ('c','eau','{"studio05_nature":"eau","document":"D2","repere_document":"R2",
            "constat":"Observation de recette","juridiction":"Périmètre de recette","debut_validite":"2024-01-01",
            "scenario_source":"Scénario de recette"}',ST_MakeEnvelope(1,1,2,2,4326));
      `);

      const demande = { zone: "zone", revision: 7, couche: "c", version: "v1", date: "2024-06-01", famille: "regles" } as const;
      const lire = (variantes: Partial<Parameters<typeof lireContraintesDansInstantane>[2]> = {},
                    compte = "compte-recette") =>
        lireContraintesDansInstantane(client, compte, { ...demande, ...variantes });

      const clauses = await lire();
      assert.ok(clauses);
      assert.equal(clauses.version, "v1");
      assert.deepEqual(clauses.objets.map(({ code }) => code), ["interieur"]);
      const [clause] = clauses.objets;
      assert.ok(clause);
      const fiche = clause.p;
      assert.ok(fiche);
      assert.equal(Object.hasOwn(fiche, "attribut_prive"), false);
      assert.equal(lireConstat(fiche, "regles", demande.date)?.nonCompensable, true);

      const dateApresFin = "2024-10-02";

      // Une clause devant une variante (STU-297) : contact prouvé, absence prouvée, contact indistinct, validité, contenu.
      const devant = (code: string, extra: object = {}) => lireClauseVariante(client, "e-propre",
        { variante: { id: "zone", revision: 7 }, couche: "c", version: "v1", code, date: demande.date, ...extra });
      const lue = await devant("interieur");
      assert.ok(typeof lue === "object");
      assert.deepEqual([lue.contact, lue.enVigueur, lue.remplacee, lue.version], ["touche", true, true, { empreinte: "empreinte-version", qualification: "qualifiee" }]);
      assert.equal(lue.empreinte, clause.empreinte);
      const contact = async (code: string) => { const c = await devant(code); return typeof c === "object" ? c.contact : c; };
      assert.deepEqual([await contact("hors"), await contact("bord"), await contact("absente")], ["sans-contact", "indistinct", "definition_introuvable"]);
      const expiree = await devant("interieur", { date: dateApresFin });
      assert.equal(typeof expiree === "object" && expiree.enVigueur, false);
      const autreRevision = await devant("interieur", { variante: { id: "zone", revision: 6 } });
      assert.equal(typeof autreRevision === "object" && autreRevision.contact, "non-mesurable");
      assert.equal(await devant("interieur", { version: "v2" }), "droit_indisponible");
      await client.query("SAVEPOINT clause");
      await client.query("UPDATE pg_temp.geodata_versions SET etat = 'retiree' WHERE id = 'v2'");
      await client.query("UPDATE pg_temp.geodata_objets SET geom = ST_Translate(geom, 0.1, 0) WHERE code = 'interieur'");
      const deplacee = await devant("interieur");
      assert.ok(typeof deplacee === "object");
      assert.deepEqual([deplacee.remplacee, deplacee.empreinte === clause.empreinte], [false, false]);
      await client.query("ROLLBACK TO SAVEPOINT clause");
      const finVisible = (await lire({ date: dateApresFin }))?.objets[0]?.p;
      assert.ok(finVisible);
      const finDocumentee = finVisible.fin_validite;
      assert.equal(finDocumentee, "2024-10-01");
      assert.equal(lireConstat(finVisible, "regles", dateApresFin), null);

      await client.query("UPDATE pg_temp.geodata_couches SET proprietes_exposees = proprietes_exposees - 'fin_validite' WHERE id = $1", ["c"]);
      const finMasquee = await lire({ date: dateApresFin });
      assert.deepEqual(finMasquee?.objets, [{ code: "interieur", p: null, motif: "fin_validite_masquee", empreinte: null }]);
      assert.equal(clause.motif, null);

      await client.query("UPDATE pg_temp.geodata_objets SET proprietes = proprietes - 'fin_validite' WHERE couche_id = $1 AND code = $2", ["c", "interieur"]);
      const finAbsente = (await lire({ date: dateApresFin }))?.objets[0]?.p;
      assert.ok(finAbsente);
      assert.equal(Object.hasOwn(finAbsente, "fin_validite"), false);
      assert.equal(lireConstat(finAbsente, "regles", dateApresFin)?.fin, null);

      await client.query("UPDATE pg_temp.geodata_objets SET proprietes = jsonb_set(proprietes, '{fin_validite}', 'null'::jsonb) WHERE couche_id = $1 AND code = $2", ["c", "interieur"]);
      const finNulle = (await lire({ date: dateApresFin }))?.objets[0]?.p;
      assert.ok(finNulle);
      assert.deepEqual(finNulle, finAbsente);

      await client.query("UPDATE pg_temp.geodata_objets SET proprietes = jsonb_set(proprietes, '{fin_validite}', to_jsonb($1::text)) WHERE couche_id = $2 AND code = $3", [finDocumentee, "c", "interieur"]);
      await client.query("UPDATE pg_temp.geodata_couches SET proprietes_exposees = proprietes_exposees || jsonb_build_array($1::text) WHERE id = $2", ["fin_validite", "c"]);

      // L'objet historique court reste admissible. À la limite, seule la preuve de l'objet tranche.
      await client.query("UPDATE pg_temp.geodata_objets SET proprietes = jsonb_set(proprietes, '{constat}', to_jsonb($1::text)) WHERE code = $2", ["a".repeat(2000), "interieur"]);
      const historique = (await lire())?.objets;
      assert.deepEqual(historique, [{ code: "interieur", p: null, motif: "integrite_non_prouvee", empreinte: null }]);
      for (const preuve of ["champ_documentaire_perdu", "texte_documentaire_tronque", "intact"]) {
        await client.query("UPDATE pg_temp.geodata_versions SET controles = $1 WHERE id = $2", [
          { integriteDocumentaire: { interieur: preuve, eau: "intact" } }, "v1",
        ]);
        const temoin = (await lire())?.objets[0];
        if (preuve === "intact") {
          assert.equal(temoin?.p?.constat, "a".repeat(2000));
          assert.equal(temoin.motif, null);
        } else assert.deepEqual(temoin, { code: "interieur", p: null, motif: preuve, empreinte: null });
      }

      const risque = await lire({ famille: "eau-risques" });
      assert.ok(risque);
      assert.deepEqual(risque.objets.map(({ code }) => code), ["eau"]);
      const [eau] = risque.objets;
      assert.ok(eau?.p);
      assert.equal(lireConstat(eau.p, "eau-risques", demande.date)?.scenario, "Scénario de recette");

      assert.equal(await lire({}, "autre-compte"), null);
      assert.equal(await lire({ version: "v2" }), null);
      const ancienneRevision = await lire({ revision: 6 });
      assert.equal(ancienneRevision?.revision, 7);
      assert.deepEqual(ancienneRevision?.objets, []);

      await client.query("UPDATE pg_temp.geodata_couches SET proprietes_exposees = proprietes_exposees - 'repere_document' WHERE id = $1", ["c"]);
      const sansRepere = await lire();
      assert.ok(sansRepere);
      const [incomplet] = sansRepere.objets;
      assert.ok(incomplet?.p);
      assert.equal(lireConstat(incomplet.p, "regles", demande.date), null);

      const droits = { consultation: "autorise", calcul: "autorise" };
      for (const usage of ["consultation", "calcul"] as const) {
        await client.query("UPDATE pg_temp.geodata_versions SET droits = $1 WHERE id = $2", [{ ...droits, [usage]: "refuse" }, "v1"]);
        assert.equal(await lire(), null);
      }
      await client.query("UPDATE pg_temp.geodata_versions SET droits = $1 WHERE id = $2", [droits, "v1"]);
      await client.query("UPDATE pg_temp.geodata_versions SET synthetique = true WHERE id = $1", ["v1"]);
      assert.equal(await lire(), null);
      await client.query("UPDATE pg_temp.geodata_versions SET synthetique = false, qualification = 'provisoire' WHERE id = $1", ["v1"]);
      assert.equal(await lire(), null);
      await client.query("UPDATE pg_temp.geodata_versions SET qualification = 'qualifiee', etat = 'retiree' WHERE id = $1", ["v1"]);
      assert.equal(await lire(), null);
      await client.query("UPDATE pg_temp.geodata_versions SET etat = 'publiee' WHERE id = $1", ["v1"]);

      await client.query(`
        INSERT INTO pg_temp.geodata_prix_sources VALUES
          ('source-clause','active','licence-test','revue-test',CURRENT_DATE - 10,CURRENT_DATE - 2)
      `);
      assert.equal(await lire(), null);

    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
      client.release();
    }
  });
});

/** GDE-b D3 (T03) sur la base PostGIS créée, migrée et attestée par le job API DB-3. */
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { DROITS_IMPORT_PERSONNEL } from "@parcours/geodata-model";
import { pool } from "../db/client.js";
import { contexte, scenariosDiagrammes } from "./geodata-diagrammes.scenarios.js";

afterAll(async () => { await pool.end(); });

describe("GeoData — instantanés de diagramme (GDE-b D3)", () => {
  for (const { nom, executer } of scenariosDiagrammes) {
    it(nom, () => executer(pool));
  }

  it("409 couche seule : la zone et la révision de carte n’ont pas changé", () =>
    contexte(pool, async (appel, { auteur, espace, zoneId, saisie, carte }) => {
      // Source privée distincte, éditions a à d monocouches et e multicalque. Le nettoyage de l'espace
      // emporte les cinq versions sans réécrire le contenu d'une version publiée.
      const sourceId = randomUUID();
      await pool.query(`INSERT INTO geodata_sources(id,cle,espace_id,titre,producteur,theme,couverture)
        VALUES ($1,$1,$2,'T03','T03','T03','T03')`, [sourceId, espace]);
      const publier = async (edition: "a" | "b" | "c" | "d" | "e", ancienneteJours: number, droits = DROITS_IMPORT_PERSONNEL) => {
        const versionId = randomUUID(), coucheId = randomUUID();
        const titre = "T03 " + edition;
        await pool.query(`INSERT INTO geodata_versions
          (id,source_id,espace_id,libelle,empreinte,licence,attribution,droits,crs_source,etat,qualification,synthetique,preparee_le)
          VALUES ($1,$2,$3,$4,$5,'T03','T03',$6,'CRS84','preparation','qualifiee',true,now() - $7::int * interval '1 day')`,
          [versionId, sourceId, espace, titre, edition.repeat(64), droits, ancienneteJours]);
        const couches = [{ id: coucheId, titre }];
        if (edition === "e") couches.push({ id: randomUUID(), titre: titre + " bis" });
        for (const couche of couches) {
          await pool.query(`INSERT INTO geodata_couches(id,version_id,titre,type_geometrie,nombre_objets)
            VALUES ($1,$2,$3,'point',1)`, [couche.id, versionId, couche.titre]);
          await pool.query("INSERT INTO geodata_objets(couche_id,code,geom) VALUES ($1,'T03',ST_Point(0,0,4326))", [couche.id]);
        }
        const publication = await pool.query(`UPDATE geodata_versions
          SET etat='publiee', publiee_le=preparee_le + interval '1 hour'
          WHERE id=$1 AND etat='preparation'`, [versionId]);
        expect(publication.rowCount).toBe(1);
        return { coucheId, versionId };
      };
      const retirer = async (versionId: string) => {
        const retrait = await pool.query(`UPDATE geodata_versions
          SET etat='retiree', retiree_le=now(), motif_retrait='T03'
          WHERE id=$1 AND etat='publiee'`, [versionId]);
        expect(retrait.rowCount).toBe(1);
      };

      const origine = await publier("a", 5);
      const composition = { ...carte, couches: [{ ...carte.couches[0]!, ...origine }] };
      const initial = await appel("", { ...saisie, carte: composition });
      expect(initial.status).toBe(200);
      const chemin = `/${initial.id}/1`;
      expect((await appel(chemin)).status).toBe(200);

      // L'édition b reste publiée mais ne peut pas servir au diagramme.
      await publier("b", 4, { ...DROITS_IMPORT_PERSONNEL, tuiles: "refuse" });
      expect(await appel(chemin)).toEqual(initial);
      const nouvelle = await publier("c", 3);
      const derive = {
        status: 409, error: "actualisation_requise", cause: "couche",
        revisionZone: 1, message: "Une nouvelle édition de la source est disponible.",
      };
      expect(await appel(chemin)).toEqual(derive);
      // Une édition plus récente mais interdite ne doit pas masquer l'édition c.
      await publier("d", 2, { ...DROITS_IMPORT_PERSONNEL, stockage: "refuse" });
      expect(await appel(chemin)).toEqual(derive);
      expect(await appel(`/${initial.id}/publier`, { attendue: 1 })).toEqual(derive);
      const revisions = await pool.query(`SELECT id,revision,etat FROM geodata_diagrammes
        WHERE espace_id=$1 AND auteur_id=$2`, [espace, auteur]);
      expect(revisions.rows).toEqual([{ id: initial.id, revision: 1, etat: "brouillon" }]);
      const indisponible = { status: 404, error: "indisponible", message: "Diagramme indisponible." };
      expect(await appel(chemin, undefined, true)).toEqual(indisponible);
      expect((await pool.query("SELECT revision FROM geodata_zones WHERE id=$1", [zoneId])).rows).toEqual([{ revision: 1 }]);

      await retirer(nouvelle.versionId);
      const relue = await appel(chemin);
      expect(relue.status).toBe(200);
      expect(relue).toEqual(initial);

      // Les deux couches de e ont des identifiants et titres distincts de l'original.
      // Le signal porte sur la source, sans choisir de couche de remplacement.
      const multicalque = await publier("e", 1);
      expect(await appel(chemin)).toEqual(derive);
      expect(await appel(chemin, undefined, true)).toEqual(indisponible);
      await retirer(multicalque.versionId);
      expect(await appel(chemin)).toEqual(initial);
      await retirer(origine.versionId);
      expect(await appel(chemin)).toEqual(indisponible);
    }, true));
});

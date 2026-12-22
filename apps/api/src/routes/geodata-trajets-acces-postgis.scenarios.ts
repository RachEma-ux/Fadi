/**
 * ASP-L08 (relecture, P2) : les requêtes de la route `POST /geodata/api/studio05/mobilite` jouées sur PostGIS réel.
 * Distance directe géodésique, nœud de départ le plus proche du site parmi les extrémités des arcs du mode, arcs et
 * durées, puis plus court chemin. Jeux strictement synthétiques, dans une transaction annulée en fin de témoin.
 */
import assert from "node:assert/strict";
import type { Pool, PoolClient } from "pg";
import { DROITS_IMPORT_PERSONNEL } from "@parcours/geodata-model";
import { calculerTrajet, limiteArcs, SQL_ARCS, SQL_EQUIPEMENT, SQL_NOEUD_DEPART } from "../lib/geodata/trajets-acces.js";

type Scenario = { nom: string; executer: (pool: Pool) => Promise<void> };
export const scenariosTrajets: Scenario[] = [];

function temoin(nom: string, verifier: (db: PoolClient) => Promise<void>) {
  scenariosTrajets.push({ nom, async executer(pool) {
    const db = await pool.connect();
    try {
      await db.query("BEGIN");
      await db.query(`INSERT INTO geodata_sources(id,cle,titre,producteur,theme,couverture)
        VALUES ('l08source','l08source','L08','L08','L08','L08')`);
      await db.query(`INSERT INTO geodata_versions(id,source_id,libelle,empreinte,licence,attribution,droits,crs_source,etat,qualification)
        VALUES ('l08version','l08source','L08',repeat('b',64),'L08','L08',$1,'CRS84','preparation','qualifiee')`, [DROITS_IMPORT_PERSONNEL]);
      await db.query(`INSERT INTO geodata_couches(id,version_id,titre,type_geometrie,nombre_objets) VALUES
        ('l08equip','l08version','Équipements','point',1), ('l08reseau','l08version','Réseau','ligne',4)`);
      // Équipement à 0,001° au nord de (6.6, 46.5) ; réseau A → B → C pour la marche, A → C direct pour le vélo.
      await db.query(`INSERT INTO geodata_objets(couche_id,code,nom,proprietes,geom) VALUES
        ('l08equip','E1','École','{"categorie":"école","portee_service":"primaire","noeud_acces":"C","couche_reseau":"l08reseau"}',
          ST_SetSRID(ST_MakePoint(6.6,46.501),4326)),
        ('l08reseau','AB','AB','{"noeud_depart":"A","noeud_arrivee":"B","mode":"marche","duree_s":60}',
          ST_GeomFromText('LINESTRING(6.6 46.5,6.601 46.5)',4326)),
        ('l08reseau','BC','BC','{"noeud_depart":"B","noeud_arrivee":"C","mode":"marche","duree_s":90}',
          ST_GeomFromText('LINESTRING(6.601 46.5,6.601 46.501)',4326)),
        ('l08reseau','AC','AC','{"noeud_depart":"A","noeud_arrivee":"C","mode":"velo","duree_s":40}',
          ST_GeomFromText('LINESTRING(6.6 46.5,6.601 46.501)',4326)),
        ('l08reseau','PT','PT','{"noeud_depart":"Z","noeud_arrivee":"Z","mode":"marche"}',
          ST_SetSRID(ST_MakePoint(6.6,46.5),4326))`);
      await verifier(db);
    } finally {
      await db.query("ROLLBACK").catch(() => undefined);
      db.release(true);
    }
  } });
}

const proche = (a: number, b: number, tolerance: number, quoi: string) => assert.ok(Math.abs(a - b) <= tolerance, `${quoi} : ${a} au lieu de ${b} ± ${tolerance}`);

temoin("distance directe géodésique, et rien sans départ direct", async db => {
  const { rows: [e] } = await db.query(SQL_EQUIPEMENT, ["l08equip", "E1", 6.6, 46.5]);
  proche(Number(e.distance), 111.2, 0.5, "distance directe (m)");
  assert.equal(e.proprietes.categorie, "école");
  const { rows: [sans] } = await db.query(SQL_EQUIPEMENT, ["l08equip", "E1", null, null]);
  assert.equal(sans.distance, null);
  assert.equal((await db.query(SQL_EQUIPEMENT, ["l08reseau", "AB", 6.6, 46.5])).rows.length, 0);
});

temoin("nœud de départ : le plus proche du site parmi les extrémités des arcs du mode, présence du nœud demandé", async db => {
  // Site tout près de A : A est le seul départ admis pour la marche ; B existe mais n'est pas le plus proche.
  const site = [6.60001, 46.50001];
  let { rows: [n] } = await db.query(SQL_NOEUD_DEPART, ["l08reseau", "marche", ...site, "A"]);
  assert.deepEqual([n.noeud, n.depart_present], ["A", true]);
  ({ rows: [n] } = await db.query(SQL_NOEUD_DEPART, ["l08reseau", "marche", ...site, "B"]));
  assert.deepEqual([n.noeud, n.depart_present], ["A", true]);
  ({ rows: [n] } = await db.query(SQL_NOEUD_DEPART, ["l08reseau", "marche", ...site, "X"]));
  assert.deepEqual([n.noeud, n.depart_present], ["A", false]);
  // Site près de C : C (extrémité d'arrivée) est le plus proche ; le point « PT » (non linéaire) n'est jamais un nœud.
  ({ rows: [n] } = await db.query(SQL_NOEUD_DEPART, ["l08reseau", "marche", 6.60101, 46.50101, "Z"]));
  assert.deepEqual([n.noeud, n.depart_present], ["C", false]);
  // Mode sans arc : aucune ligne.
  assert.equal((await db.query(SQL_NOEUD_DEPART, ["l08reseau", "voiture", ...site, "A"])).rows.length, 0);
});

temoin("arcs du mode, longueurs géodésiques et durées, puis plus court chemin", async db => {
  const { rows: arcs } = await db.query(SQL_ARCS, ["l08reseau", "marche", limiteArcs + 1]);
  assert.equal(arcs.length, 3);
  const ab = arcs.find(a => a.noeud_depart === "A")!;
  proche(Number(ab.metres), 76.7, 0.5, "longueur AB (m)");
  assert.equal(ab.duree_s, 60);
  assert.equal(arcs.find(a => a.noeud_depart === "Z")!.metres, null);
  const enMetres = arcs.filter(a => a.metres !== null).map(a => ({ ...a, metres: Number(a.metres) }));
  const t = calculerTrajet(enMetres, "A", "C", "marche", "temps-reseau");
  assert.deepEqual(t, { ...t, valeur: 150, unite: "s" });
  const d = calculerTrajet(enMetres, "A", "C", "marche", "distance-reseau") as { valeur: number };
  proche(d.valeur, 76.7 + 111.2, 1, "distance réseau A → C (m)");
  assert.equal((await db.query(SQL_ARCS, ["l08reseau", "marche", 2])).rows.length, 2);
});

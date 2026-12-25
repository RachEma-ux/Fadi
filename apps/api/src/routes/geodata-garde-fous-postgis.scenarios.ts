/**
 * E35 · garde-fous de la base et des limites, sur une vraie base PostGIS. Données strictement synthétiques. Les refus SQL
 * sont vérifiés dans des blocs DO : la garde DB-3 masque le texte des erreurs.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import express from "express";
import type { Pool, PoolClient } from "pg";
import { DROITS_IMPORT_PERSONNEL } from "@parcours/geodata-model";
import * as schema from "../db/schema.js";
import { projects } from "../db/schema.js";
import { anonymiseAccountIn } from "../lib/account-jobs.js";
import type { Tx } from "../lib/admin-eligibility.js";
import { purgerEtudesStudio05 } from "../lib/studio05-purge.js";
import { purgerEtudesStudio06 } from "../lib/studio06-purge.js";
import { espacePersonnel } from "../lib/geodata/acces.js";
import { recoitUnContour } from "../lib/geodata/corps-contour.js";
import { UNITES_RENDUES_MAX } from "../lib/geodata/superficie-zone.js";
import { adminRouter } from "./geodata/admin.js";
import { decoupageGdeRouter } from "./geodata/decoupage-gde.js";
import { etudesRouter } from "./geodata/etudes.js";

type Scenario = { nom: string; executer: (pool: Pool) => Promise<void> };

/** Tout est annulé à la fin : une version publiée ne s'efface pas. */
async function annule(pool: Pool, verifier: (db: PoolClient) => Promise<void>) {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    await verifier(db);
    await db.query("ROLLBACK");
  } finally { db.release(true); }
}

/** Une version de chaque sorte avec tout son contenu : `pub` publiée, `prep` en préparation, `priv` publiée d'un espace privé. */
async function versions(db: PoolClient) {
  await db.query(`INSERT INTO users(id,email,password_hash) VALUES ('e35u','e35@example.invalid','inactif');
    INSERT INTO geodata_espaces(id,proprietaire_id) VALUES ('e35esp','e35u');
    INSERT INTO geodata_sources(id,cle,titre,producteur,theme,couverture) VALUES ('e35src','e35src','E35','E35','E35','E35');
    INSERT INTO geodata_versions(id,source_id,espace_id,libelle,empreinte,licence,attribution,droits,crs_source)
      SELECT 'e35-'||k,'e35src',CASE k WHEN 'priv' THEN 'e35esp' END,'E35',md5(k)||md5(k),'E35','E35','{}','CRS84' FROM unnest(ARRAY['pub','prep','priv']) k;
    INSERT INTO geodata_couches(id,version_id,titre,type_geometrie) SELECT 'c-'||k,'e35-'||k,'E35','mixte' FROM unnest(ARRAY['pub','prep','priv']) k;
    INSERT INTO geodata_objets(couche_id,code,geom) SELECT 'c-'||k,n::text,ST_Point(n,1,4326) FROM unnest(ARRAY['pub','prep','priv']) k, generate_series(1,3) n;
    INSERT INTO geodata_indicateurs(id,couche_id,titre,unite,nature,methode) SELECT 'i-'||k,'c-'||k,'E35','u','source','E35' FROM unnest(ARRAY['pub','prep','priv']) k;
    INSERT INTO geodata_valeurs(indicateur_id,code,valeur) SELECT 'i-'||k,n::text,n FROM unnest(ARRAY['pub','prep','priv']) k, generate_series(1,3) n;
    INSERT INTO geodata_rasters(couche_id,largeur,hauteur,ouest,sud,est,nord,valeurs,description) SELECT 'c-'||k,1,1,0,0,1,1,'\\x00','{}' FROM unnest(ARRAY['pub','prep','priv']) k;
    INSERT INTO geodata_douars(version_id,code,commune) SELECT 'e35-'||k,'d','c' FROM unnest(ARRAY['pub','prep','priv']) k;
    INSERT INTO geodata_concepts(version_id,langue,ordre,titre,texte,source) SELECT 'e35-'||k,'fr',0,'E35','E35','E35' FROM unnest(ARRAY['pub','prep','priv']) k;
    INSERT INTO geodata_tableaux_bord(version_id,pays,zone_code,zone_nom,definition) SELECT 'e35-'||k,'ZZ','z','Z','{}' FROM unnest(ARRAY['pub','prep','priv']) k;
    INSERT INTO geodata_prix_agregats_publies(version_id,ordre,editeur,ville,niveau_geo,libelle_geo,etat_rattachement,type_bien,type_bien_original,transaction,nombre_annonces,unite,unite_m2,periode_debut,periode_fin,periode)
      SELECT 'e35-'||k,1,'E35','V','ville','V','non-rattache','autre','autre','vente',0,'u','u','2026-01-01','2026-01-02','2026' FROM unnest(ARRAY['pub','prep','priv']) k;
    UPDATE geodata_versions SET etat='publiee', publiee_le=now() WHERE id IN ('e35-pub','e35-priv')`);
}

const TABLES = [
  ["geodata_valeurs", "indicateur_id", "i-"], ["geodata_objets", "couche_id", "c-"], ["geodata_rasters", "couche_id", "c-"],
  ["geodata_indicateurs", "couche_id", "c-"], ["geodata_couches", "version_id", "e35-"], ["geodata_douars", "version_id", "e35-"],
  ["geodata_concepts", "version_id", "e35-"], ["geodata_tableaux_bord", "version_id", "e35-"], ["geodata_prix_agregats_publies", "version_id", "e35-"],
] as const;

/** L'instruction doit être refusée par la garde, et par elle seule. */
const refusee = (instruction: string) => `DO $t$ BEGIN
  BEGIN
    ${instruction};
    RAISE EXCEPTION 'e35_accepte';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'geodata_contenu_fige' THEN RAISE EXCEPTION 'Refus attendu, obtenu : %', SQLERRM; END IF;
  END;
END $t$`;

async function lignes(db: PoolClient, sorte: string) {
  const { rows: [r] } = await db.query(`SELECT ${TABLES.map(([t, col, p]) => `(SELECT count(*) FROM ${t} WHERE ${col}='${p}${sorte}')`).join("+")} AS n`);
  return Number(r.n);
}

/** Serveur local, identité injectée ; le compte et ses données partent à la fin. */
async function avecCompte(pool: Pool, verifier: (appel: (methode: string, chemin: string, corps?: unknown) => Promise<{ status: number; corps: any }>, compte: string, espace: string) => Promise<void>) {
  const id = randomUUID();
  await pool.query("INSERT INTO users(id,email,password_hash) VALUES ($1,$2,'inactif')", [id, `${id}@example.invalid`]);
  const serveur = express().use((req, _res, next) => { (req as unknown as { user: { id: string } }).user = { id }; next(); })
    .use((req, res, next) => recoitUnContour(req.path) ? next() : express.json()(req, res, next)) // comme app.ts
    .use("/geodata/api", etudesRouter, decoupageGdeRouter, adminRouter).listen(0, "127.0.0.1");
  try {
    await once(serveur, "listening");
    const base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}/geodata/api`;
    const espace = (await espacePersonnel(id)).id;
    await verifier(async (method, chemin, corps) => {
      const r = await fetch(base + chemin, { method, ...(corps === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) }) });
      return { status: r.status, corps: await r.json() };
    }, id, espace);
  } finally {
    serveur.close();
    await pool.query("DELETE FROM users WHERE id=$1", [id]);
  }
}

/** Contour de `n` positions autour d'un point, avec toutes leurs décimales : plus de 256 ko à 10 000. */
function contour(n: number, z = false) {
  const a = Array.from({ length: n - 1 }, (_, i) => {
    const t = 2 * Math.PI * i / (n - 1);
    return [-7 + Math.cos(t) / 30, 33 + Math.sin(t) / 30, ...(z ? [100.123456789] : [])];
  });
  return { type: "Polygon", coordinates: [[...a, a[0]!]] };
}

export const scenariosGardeFous: Scenario[] = [
  { nom: "GWS-343 : le contenu publié ne s'efface ni ne change de version, commun ou privé, publié ou retiré", executer: pool => annule(pool, async db => {
    await versions(db);
    const avant = await lignes(db, "pub");
    assert.equal(avant, 13);
    for (const sorte of ["pub", "priv"]) for (const [table, col, p] of TABLES) {
      await db.query(refusee(`DELETE FROM ${table} WHERE ${col}='${p}${sorte}'`));
      await db.query(refusee(`UPDATE ${table} SET ${col}='${p}prep' WHERE ${col}='${p}${sorte}'`));
    }
    // Un seul objet, ou un lot qui mêle préparation et publié : refusé en entier.
    await db.query(refusee("DELETE FROM geodata_objets WHERE couche_id='c-pub' AND code='2'"));
    await db.query(refusee("DELETE FROM geodata_objets WHERE couche_id IN ('c-pub','c-prep')"));
    assert.deepEqual([await lignes(db, "pub"), await lignes(db, "priv"), await lignes(db, "prep")], [avant, avant, avant]);
    await db.query("UPDATE geodata_versions SET etat='retiree', motif_retrait='Essai' WHERE id='e35-pub'");
    await db.query(refusee("DELETE FROM geodata_valeurs WHERE indicateur_id='i-pub'"));
    // Une suppression sans ligne n'est pas un refus.
    await db.query("DELETE FROM geodata_objets WHERE couche_id='c-absente'");
  }) },
  { nom: "GWS-343 : une version en préparation s'efface, par morceaux ou d'un bloc ; une version privée part avec le compte", executer: pool => annule(pool, async db => {
    await versions(db);
    await db.query("DELETE FROM geodata_valeurs WHERE indicateur_id='i-prep' AND code='1'");
    await db.query("DELETE FROM geodata_objets WHERE couche_id='c-prep' AND code='1'");
    assert.equal(await lignes(db, "prep"), 11);
    await db.query("DELETE FROM geodata_couches WHERE id='c-prep'");
    assert.equal(await lignes(db, "prep"), 4);
    await db.query("DELETE FROM geodata_versions WHERE id='e35-prep'");
    assert.equal(await lignes(db, "prep"), 0);
    await db.query("DELETE FROM users WHERE id='e35u'");
    assert.deepEqual([await lignes(db, "priv"), await lignes(db, "pub")], [0, 13]);
  }) },
  { nom: "GWS-343 : supprimer un projet ou un compte passe, par les chemins de l'application, et le contenu commun publié reste entier", executer: pool => annule(pool, async db => {
    await versions(db);
    await db.query(`INSERT INTO projects(id,owner_id,code,name) VALUES ('e35p1','e35u','P.1','E35'),('e35p2','e35u','P.2','E35');
      INSERT INTO geodata_sources(id,cle,titre,producteur,theme,couverture) VALUES ('e35src2','e35src2','E35','E35','E35','E35');
      INSERT INTO geodata_versions(id,source_id,libelle,empreinte,licence,attribution,droits,crs_source,preparee_par,publiee_par)
        VALUES ('e35-signee','e35src2','E35',repeat('b',64),'E35','E35','{}','CRS84','e35u','e35u');
      INSERT INTO geodata_couches(id,version_id,titre,type_geometrie) VALUES ('c-signee','e35-signee','E35','mixte');
      INSERT INTO geodata_objets(couche_id,code,geom) VALUES ('c-signee','1',ST_Point(1,1,4326));
      UPDATE geodata_versions SET etat='publiee', publiee_le=now() WHERE id='e35-signee'`);
    const tx = drizzle(db, { schema }) as unknown as Tx;
    const signee = async () => (await db.query("SELECT v.preparee_par, v.publiee_par, count(o.*)::int AS objets FROM geodata_versions v JOIN geodata_couches c ON c.version_id=v.id JOIN geodata_objets o ON o.couche_id=c.id WHERE v.id='e35-signee' GROUP BY 1,2")).rows[0];
    // Projet : les mêmes gestes que DELETE /projects/:projectId.
    await tx.delete(projects).where(eq(projects.id, "e35p1"));
    await purgerEtudesStudio05(tx, ["e35p1"]);
    await purgerEtudesStudio06(tx, ["e35p1"]);
    assert.deepEqual([await lignes(db, "pub"), await lignes(db, "priv"), (await signee()).objets], [13, 13, 1]);
    // Compte : la suppression demandée puis exécutée. L'application garde une ligne anonyme ; effacer la ligne d'un compte
    // qui a publié une version commune est refusé depuis INV-07 (geodata_version_immuable), sans rapport avec cette garde.
    await db.query("UPDATE users SET deletion_requested_at=now()-interval '31 days' WHERE id='e35u'");
    assert.equal(await anonymiseAccountIn(tx, "e35u"), true);
    assert.equal((await db.query("SELECT count(*)::int AS n FROM projects WHERE owner_id='e35u'")).rows[0].n, 0);
    assert.deepEqual(await signee(), { preparee_par: "e35u", publiee_par: "e35u", objets: 1 });
    assert.deepEqual([await lignes(db, "pub"), await lignes(db, "priv")], [13, 13]);
  }) },
  { nom: "G1-028 : au-delà de 5 000 unités, la superposition les compte toutes et la liste rendue dit son plafond", executer: pool => avecCompte(pool, async (appel, _compte, espace) => {
    const [source, version, couche] = [randomUUID(), randomUUID(), randomUUID()];
    try {
      await pool.query("INSERT INTO geodata_sources(id,cle,espace_id,titre,producteur,theme,couverture) VALUES ($1,$1,$2,'E35','E35','E35','E35')", [source, espace]);
      await pool.query(`INSERT INTO geodata_versions(id,source_id,espace_id,libelle,empreinte,licence,attribution,droits,crs_source)
        VALUES ($1,$2,$3,'E35',repeat('a',64),'E35','E35',$4,'CRS84')`, [version, source, espace, DROITS_IMPORT_PERSONNEL]);
      await pool.query("INSERT INTO geodata_couches(id,version_id,titre,type_geometrie,nombre_objets) VALUES ($1,$2,'E35','polygone',$3)", [couche, version, UNITES_RENDUES_MAX + 1]);
      // 5 000 carrés disjoints (100 x 50) ; le 5 001e recouvre exactement le premier.
      await pool.query(`INSERT INTO geodata_objets(couche_id,code,geom)
        SELECT $1, lpad(n::text,5,'0'), ST_MakeEnvelope(-7+x*0.001,33+y*0.001,-7+x*0.001+0.0005,33+y*0.001+0.0005,4326)
        FROM (SELECT n, (n%$2::int)%100 AS x, (n%$2::int)/100 AS y FROM generate_series(0,$2::int) n) g`, [couche, UNITES_RENDUES_MAX]);
      await pool.query("UPDATE geodata_versions SET etat='publiee', publiee_le=now() WHERE id=$1", [version]);
      const zone = await appel("POST", "/zones", { nature: "zone", nom: "E35", geometrie: { type: "Polygon", coordinates: [[[-7.01, 32.99], [-6.88, 32.99], [-6.88, 33.07], [-7.01, 33.07], [-7.01, 32.99]]] } });
      assert.equal(zone.status, 201, JSON.stringify(zone.corps));
      const a = await appel("POST", "/analyses", { zoneId: zone.corps.id, coucheId: couche });
      assert.equal(a.status, 201, JSON.stringify(a.corps).slice(0, 300));
      const r = a.corps.resultat;
      assert.deepEqual([r.unitesIntersectees, r.unites.length], [UNITES_RENDUES_MAX + 1, UNITES_RENDUES_MAX]);
      const { rows: [seul] } = await pool.query("SELECT ST_Area(geom::geography) AS aire FROM geodata_objets WHERE couche_id=$1 AND code='00000'", [couche]);
      // La superposition vaut une unité : celle du double, qu'elle figure ou non dans la liste rendue.
      assert.ok(Math.abs(r.aireSuperposeeM2 - seul.aire) < seul.aire * 1e-3, `${r.aireSuperposeeM2} pour ${seul.aire}`);
    } finally {
      await pool.query("DELETE FROM geodata_espaces WHERE id=$1", [espace]);
      await pool.query("DELETE FROM geodata_sources WHERE id=$1", [source]);
    }
  }) },
  { nom: "X-164 : un contour de 10 000 points est enregistré entier par les deux routes, un de plus est refusé", executer: pool => avecCompte(pool, async appel => {
    const plein = contour(10_000);
    assert.ok(JSON.stringify(plein).length > 256 * 1024);
    const sommets = async (id: string) => Number((await pool.query("SELECT ST_NPoints(geom) AS n FROM geodata_zones WHERE id=$1", [id])).rows[0].n);
    const libre = await appel("POST", "/zones", { nature: "zone", nom: "Libre", geometrie: plein });
    assert.equal(libre.status, 201, JSON.stringify(libre.corps).slice(0, 300));
    assert.equal(await sommets(libre.corps.id), 10_000);
    const revue = await appel("PUT", `/zones/${libre.corps.id}`, { revisionAttendue: 1, geometrie: plein });
    assert.equal(revue.status, 200);
    const decoupe = await appel("POST", "/decoupages/zones", { nom: "Découpe", forme: plein });
    assert.equal(decoupe.status, 201, JSON.stringify(decoupe.corps).slice(0, 300));
    assert.equal(await sommets(decoupe.corps.zoneId), 10_000);
    assert.equal((await appel("POST", "/zones", { nature: "zone", nom: "Trop", geometrie: contour(10_001) })).status, 400);
    assert.equal((await appel("POST", "/decoupages/zones", { nom: "Trop", forme: contour(10_001) })).status, 422);
  }) },
  { nom: "X-272 : l'emprise figée se relit telle que déclarée, pour l'administration seulement", executer: pool => avecCompte(pool, async (appel, compte) => {
    const [source, version] = [randomUUID(), randomUUID()];
    await pool.query("INSERT INTO geodata_sources(id,cle,titre,producteur,theme,couverture) VALUES ($1,$1,'E35','E35','E35','E35')", [source]);
    try {
      // Préparation gardée jusqu'au bout : une version commune publiée resterait dans la base d'essai.
      await pool.query(`INSERT INTO geodata_versions(id,source_id,libelle,empreinte,licence,attribution,droits,crs_source) VALUES ($1,$2,'E35',repeat('a',64),'E35','E35','{}','CRS84')`, [version, source]);
      const chemin = `/admin/versions/${version}/emprise`;
      assert.equal((await appel("GET", chemin)).status, 403);
      await pool.query("INSERT INTO geodata_roles(user_id,role) VALUES ($1,'responsable-publication')", [compte]);
      assert.equal((await appel("GET", chemin)).status, 404, "non déclarée");
      const g = contour(200);
      await pool.query("UPDATE geodata_versions SET emprise_couverte=ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON($2::text),4326)), emprise_couverte_base='Notice, page 4' WHERE id=$1", [version, JSON.stringify(g)]);
      const lue = await appel("GET", chemin);
      assert.deepEqual([lue.status, lue.corps.base, lue.corps.sommets, lue.corps.geometrie.type], [200, "Notice, page 4", 200, "MultiPolygon"]);
      // Relue telle que déclarée, à l'arrondi du quinzième chiffre près.
      const ecart = Math.max(...(lue.corps.geometrie.coordinates[0][0] as number[][]).flatMap((p, i) => p.map((v, k) => Math.abs(v - g.coordinates[0]![i]![k]!))));
      assert.ok(ecart < 1e-13, String(ecart));
    } finally {
      await pool.query("DELETE FROM geodata_versions WHERE id=$1", [version]);
      await pool.query("DELETE FROM geodata_sources WHERE id=$1", [source]);
    }
  }) },
];

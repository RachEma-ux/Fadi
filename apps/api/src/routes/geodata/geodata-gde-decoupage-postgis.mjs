// T02-R : node --import tsx --test apps/api/src/routes/geodata/geodata-gde-decoupage-postgis.mjs
// Uniquement sur une base locale jetable migrée, avec le rôle de recette habilité à SET ROLE fadi_app.
// Toutes les écritures de chaque témoin sont annulées.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { COMPOSITION_INITIALE, DROITS_IMPORT_PERSONNEL } from "@parcours/geodata-model";
import { intersecter } from "../../lib/geodata/intersection-gde.ts";
import { projectionLocale } from "../../lib/geodata/perimetre-gde.ts";
import { decouperGDE, spatialGDE, METHODE_GDE } from "../../lib/geodata/decoupage-gde.ts";

const url = new URL(process.env.DATABASE_URL);
assert.ok(process.env.FADI_RECETTE_JETABLE === "oui" && url.hostname === "127.0.0.1"
  && url.pathname === "/gde_l02_synthetique" && !url.search);
const { pool } = await import("../../db/client.ts");
const { etatsDeVersions } = await import("./cartes.ts");
after(() => pool.end());
const projection = projectionLocale(0,45);
const ref = { coucheId: "t02sol", versionId: "t02version" };
const carte = { ...COMPOSITION_INITIALE, couches: [
  { ...ref, visible: true, opacite: 1, filtre: null, style: { mode: "categories" } },
] };
const d = {
  format: "geospatial-diagram/1", id: "t02", revision: 1, gabarit: { id: "plan", version: "1" },
  demande: { format: "geospatial-diagram-reference/1", methode: METHODE_GDE,
    zone: { zoneId: "t02zone", revision: 1, crsSource: "OGC:CRS84" },
    composition: { carteId: "t02carte", revision: 1 } },
  sources: [{ ...ref, empreinte: "a".repeat(64), analytique: true, spatial: spatialGDE("CRS84") }],
  decoupage: { mode: "zone", tolerance: 0, unite: "m" }, disponibilite: { etat: "disponible" }, resultats: [],
  presentation: { carte, legende: [], masque: null, projection: "orthographique", espacementM: 0, annotations: [] },
};

function temoin(nom, verifier) {
  test(nom, async () => {
    const db = await pool.connect();
    try {
      await db.query("BEGIN");
      await db.query(`INSERT INTO users(id,email,password_hash) VALUES ('t02auteur','t02@example.invalid','inactif');
        INSERT INTO geodata_espaces(id,proprietaire_id) VALUES ('t02espace','t02auteur');
        INSERT INTO geodata_sources(id,cle,titre,producteur,theme,couverture)
          VALUES ('t02source','t02source','T02','T02','T02','T02');
        INSERT INTO geodata_zones(id,espace_id,nature,nom,provenance,geom)
          VALUES ('t02zone','t02espace','zone','T02','dessin',ST_MakeEnvelope(-0.0005,44.9995,0.0005,45.0005,4326))`);
      await db.query(`INSERT INTO geodata_versions(id,source_id,libelle,empreinte,licence,attribution,droits,crs_source,etat,qualification)
        VALUES ('t02version','t02source','T02',repeat('a',64),'T02','T02',$1,'CRS84','preparation','qualifiee')`, [DROITS_IMPORT_PERSONNEL]);
      await db.query(`INSERT INTO geodata_couches(id,version_id,titre,type_geometrie,nombre_objets)
        VALUES ('t02sol','t02version','T02','mixte',2)`);
      await db.query(`INSERT INTO geodata_cartes(id,espace_id,proprietaire_id,nom,composition)
        VALUES ('t02carte','t02espace','t02auteur','T02',$1)`, [carte]);
      await db.query("SET LOCAL ROLE fadi_app");
      const hote = { espaceId: "t02espace", cloisonId: "t02auteur", versionsPubliees: async ids => {
        const etats = await etatsDeVersions("t02espace",ids,db);
        return ids.every(id => etats.get(id)?.etat === "publiee");
      } };
      const calcul = reference => decouperGDE(db,hote,reference ? { ...d, resultats: [reference] } : d,
        !!reference,() => false);
      await verifier(db,calcul);
    } finally {
      await db.query("ROLLBACK");
      db.release();
    }
  });
}

async function charger(db, wkts) {

  await db.query(`INSERT INTO geodata_objets(couche_id,code,geom)
    SELECT 't02sol',n::text,ST_GeomFromText(wkt,4326) FROM unnest($1::text[]) WITH ORDINALITY f(wkt,n)`,[wkts]);
  await db.query("UPDATE geodata_couches SET nombre_objets=$1 WHERE id='t02sol'",[wkts.length]);
  await db.query("UPDATE geodata_versions SET etat='publiee', publiee_le=now() WHERE id='t02version'");
}

for (const surface of [true,false]) {
  temoin(surface ? "aire P et P+Q" : "longueur A et A+B", async db => {
    const [a,b] = surface ? [
      "POLYGON((-1 44.994,1 44.994,1 44.997,-1 44.997,-1 44.994))",
      "POLYGON((1.2 45,1.3 45,1.3 45.01,1.2 45.01,1.2 45))",
    ] : ["LINESTRING(-4 44.93,4 44.93)","LINESTRING(1 45,1.01 45)"];
    const { rows: [z] } = await db.query(`SELECT CASE WHEN $1 THEN ST_Transform(geom,$2::text)
      ELSE ST_MakeEnvelope(-500,-500,500,500,0) END AS g FROM geodata_zones WHERE id='t02zone'`,[surface,projection]);
    // Oracle PROJ + GEOS sans présélection ni passage par la requête du service.
    const { rows: [oracle] } = await db.query(`SELECT ST_Area(g) aire, ST_Length(g) longueur,
      ST_AsText(ST_Collect(ST_GeomFromText($1),ST_GeomFromText($4))) groupe
      FROM (SELECT ST_Intersection(ST_Transform(ST_GeomFromText($1,4326),$2::text),$3::geometry) g) p`,[a,projection,z.g,b]);
    const attendu = surface ? oracle.aire : oracle.longueur;
    assert.ok(Math.abs(attendu - (surface ? 8762.39 : 1000)) < 0.01);
    const mesures = [];
    for (const lot of [[a],[a,b],[oracle.groupe],[b]]) {
      await db.query("SAVEPOINT variante");
      await charger(db,lot);
      const r = await intersecter(db,z.g,projection,["t02sol"]);
      await db.query("ROLLBACK TO variante");
      mesures.push(surface ? r.aireCouverteM2 : r.objets.reduce((s,o) => s + o.longueurM,0));
    }
    assert.deepEqual(mesures.map(x => x.toFixed(4)),[attendu,attendu,attendu,0].map(x => x.toFixed(4)));
  });
}

const mixte = ["POINT(0 45)","LINESTRING(-0.001 45,0.001 45)"];
temoin("mixte sans polygone, y compris à la relecture", async (db,calcul) => {
  await charger(db,mixte);
  const premier = await calcul();
  for (const r of [premier,await calcul(premier.reference)]) {
    assert.equal(r.resultat.aireCouverteM2,null);
    assert.equal(r.resultat.motifAire,"non évaluée");
  }
});
temoin("surface réellement hors zone, aire évaluée nulle", async (db,calcul) => {
  await charger(db,[mixte[0],"POLYGON((1 45,1 46,2 46,2 45,1 45))"]);
  assert.equal((await calcul()).resultat.aireCouverteM2,0);
});
// Présélection (recette P.118, couche nationale) : un objet hors de la fenêtre (zone élargie de 5°), même non conforme
// au domaine de la projection, n'est pas lu ; l'objet proche est découpé comme s'il était seul.
temoin("objet lointain hors fenêtre ignoré, objet proche découpé", async (db,calcul) => {
  const proche = "POLYGON((-1 44.994,1 44.994,1 44.997,-1 44.997,-1 44.994))";
  await db.query("SAVEPOINT seul");
  await charger(db,[proche]);
  const seul = (await calcul()).resultat;
  await db.query("ROLLBACK TO seul");
  await charger(db,[proche,"POLYGON((20 45,24 45,24 52,20 52,20 45))","POLYGON((-17 21,-10 21,-10 30,-17 30,-17 21))"]);
  const avecLointains = (await calcul()).resultat;
  assert.ok(Math.abs(seul.aireCouverteM2 - 8762.39) < 0.01);
  assert.equal(avecLointains.aireCouverteM2,seul.aireCouverteM2);
  assert.deepEqual(avecLointains.objets.map(o => o.code),["1"]);
});
temoin("objet proche hors du domaine de la projection : lot refusé", async (db,calcul) => {
  await charger(db,["POLYGON((-1 44.994,1 44.994,1 44.997,-1 44.997,-1 44.994))","POLYGON((-2 44,9 44,9 46,-2 46,-2 44))"]);
  await assert.rejects(calcul(),/geometrie/);
});
temoin("DELETE direct interdit à fadi_app", async (db,calcul) => {
  await charger(db,mixte);
  await calcul();
  await assert.rejects(db.query("DELETE FROM geodata_decoupages WHERE espace_id='t02espace'"), /immuable|permission denied/);
});
for (const cible of ["espace","compte"]) temoin("cascade " + cible, async (db,calcul) => {
  await charger(db,mixte);
  await calcul();
  await db.query(cible === "compte" ? "DELETE FROM users WHERE id='t02auteur'" :
    "DELETE FROM geodata_espaces WHERE id='t02espace'");
  assert.equal((await db.query("SELECT id FROM geodata_decoupages WHERE espace_id='t02espace'")).rowCount,0);
});
for (const relire of [false,true]) temoin("registre prix même actif exclu en " + (relire ? "relecture" : "calcul"), async (db,calcul) => {
  await charger(db,mixte);
  const precedent = relire ? await calcul() : null;
  await db.query(`INSERT INTO geodata_prix_sources(cle,titre,couche,produit,statut,editeur,licence,fiche_geodata,revue_le,revue_avant,empreinte_registre)
    VALUES ('t02prix','T02','officielle','agregat-publie','active','T02','T02','t02source',current_date-1,current_date+2,repeat('f',64))`);
  await assert.rejects(calcul(precedent?.reference),/indisponible/);
});

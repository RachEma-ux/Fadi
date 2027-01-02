/** L02-R. Jeux strictement synthétiques, une transaction annulée par témoin. */
import type { Pool, PoolClient } from "pg";
import type { ResultatAnalytiqueDiagramme } from "@parcours/geodata-model";
import { etatsDeVersions } from "./geodata/cartes.js";
import assert from "node:assert/strict";
import { COMPOSITION_INITIALE, DROITS_IMPORT_PERSONNEL } from "@parcours/geodata-model";
import { intersecter } from "../lib/geodata/intersection-gde.js";
import { sqlIntersection } from "../lib/geodata/intersection-sql.js";
import { projectionLocale } from "../lib/geodata/perimetre-gde.js";
import { decouperGDE, spatialGDE, METHODE_GDE } from "../lib/geodata/decoupage-gde.js";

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

type Calcul = (reference?: ResultatAnalytiqueDiagramme) => ReturnType<typeof decouperGDE>;
type Scenario = { nom: string; executer: (pool: Pool) => Promise<void> };
export const scenariosDecoupage: Scenario[] = [];

function temoin(nom: string, verifier: (db: PoolClient, calcul: Calcul) => Promise<void>) {
  scenariosDecoupage.push({ nom, async executer(pool) {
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
      const hote: Parameters<typeof decouperGDE>[1] = { espaceId: "t02espace", cloisonId: "t02auteur", versionsPubliees: async ids => {
        const etats = await etatsDeVersions("t02espace",ids,db);
        return ids.every(id => etats.get(id)?.etat === "publiee");
      } };
      const calcul: Calcul = reference => decouperGDE(db,hote,reference ? { ...d, resultats: [reference] } : d,
        !!reference,() => false);
      await verifier(db,calcul);
      await db.query("ROLLBACK");
    } finally {
      // Le pool DB-3 détruit la connexion à la libération, même après une erreur SQL.
      db.release(true);
    }
  } });
}

async function charger(db: PoolClient, wkts: string[]) {
  await db.query(`INSERT INTO geodata_objets(couche_id,code,geom)
    SELECT 't02sol',n::text,ST_GeomFromText(wkt,4326) FROM unnest($1::text[]) WITH ORDINALITY f(wkt,n)`,[wkts]);
  await db.query("UPDATE geodata_couches SET nombre_objets=(SELECT count(*) FROM geodata_objets WHERE couche_id='t02sol') WHERE id='t02sol'");
  await db.query("UPDATE geodata_versions SET etat='publiee', publiee_le=now() WHERE id='t02version'");
}

for (const surface of [true,false]) {
  temoin(surface ? "aire P et P+Q" : "longueur A et A+B", async db => {
    const [a,b]: [string,string] = surface ? [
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
    const mesures: number[] = [];
    for (const lot of [[a],[a,b],[oracle.groupe],[b]]) {
      await db.query("SAVEPOINT variante");
      await charger(db,lot);
      const r = await intersecter(db,z.g,projection,["t02sol"]);
      await db.query("ROLLBACK TO variante");
      if (surface) {
        assert.equal(typeof r.aireCouverteM2, "number");
        mesures.push(Number(r.aireCouverteM2));
      } else {
        mesures.push(r.objets.reduce<number>((total, objet) => {
          assert.ok(objet && typeof objet === "object" && "longueurM" in objet && typeof objet.longueurM === "number");
          return total + objet.longueurM;
        },0));
      }
    }
    assert.deepEqual(mesures.map(x => x.toFixed(4)),[attendu,attendu,attendu,0].map(x => x.toFixed(4)));
  });
}

// GEOS 3.9.0 rendait vide une ligne parfaitement droite dans le périmètre (voir intersection-sql.ts). Passant par le centre du repère
// local, une voie nord-sud (ou est-ouest symétrique) le devient. Attendu : la ligne projetée entière, sans découpe.
for (const [sens, voie] of [
  ["nord-sud","LINESTRING(0 44.9997,0 45.0003)"],
  ["est-ouest","LINESTRING(-0.0003 45,0.0003 45)"],
  ["nord-sud en deux parties","MULTILINESTRING((0 44.9997,0 44.9999),(0 45.0001,0 45.0003))"],
] as const) {
  temoin(`voie ${sens} dans le périmètre : longueur entière`, async (db,calcul) => {
    const { rows: [o] } = await db.query(`SELECT ST_Length(g) AS longueur, ST_Length(${sqlIntersection("w","ST_MakeEnvelope(-1,44,1,46,4326)")}) AS degres, ST_Length(w) AS entiere
      FROM (SELECT ST_Transform(w,$2::text) AS g, w FROM (SELECT ST_GeomFromText($1,4326) AS w) v) p`,[voie,projection]);
    assert.ok(o.longueur > 20 && Math.abs(o.degres - o.entiere) < 1e-12);
    await charger(db,[voie]);
    const objets = (await calcul()).resultat.objets as { longueurM?: number }[];
    assert.equal(objets.length,1);
    assert.ok(Math.abs(Number(objets[0]!.longueurM) - o.longueur) < 1e-6,`${objets[0]!.longueurM} m au lieu de ${o.longueur} m`);
  });
}

const mixte: [string,string] = ["POINT(0 45)","LINESTRING(-0.001 45,0.001 45)"];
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
  assert.deepEqual(avecLointains.objets.map((o: { code: string }) => o.code),["1"]);
});
temoin("segment de plus de 10° hors fenêtre : compté, jamais écarté en silence (F7R-015)", async (db,calcul) => {
  const proche = "POLYGON((-1 44.994,1 44.994,1 44.997,-1 44.997,-1 44.994))";
  await db.query("SAVEPOINT seul");
  await charger(db,[proche,"POLYGON((20 45,24 45,24 52,20 52,20 45))","LINESTRING(-30 20,-25 20,-20 20,-15 20,-10 20)"]);
  // Objet lointain, ou étendu mais à segments courts : rien à annoncer, le résultat garde sa forme et son empreinte.
  assert.equal("objetsNonExamines" in (await calcul()).resultat,false);
  await db.query("ROLLBACK TO seul");
  await charger(db,[proche,"LINESTRING(-60 30,60 30)","POLYGON((-60 10,60 10,60 5,-60 5,-60 10))"]);
  const premier = await calcul();
  assert.equal(premier.resultat.objetsNonExamines,2);
  assert.deepEqual(premier.resultat.objets.map((o: { code: string }) => o.code),["1"]);
  assert.equal((await calcul(premier.reference)).resultat.objetsNonExamines,2);
});
temoin("objet proche hors du domaine de la projection : lot refusé", async (db,calcul) => {
  await charger(db,["POLYGON((-1 44.994,1 44.994,1 44.997,-1 44.997,-1 44.994))","POLYGON((-2 44,9 44,9 46,-2 46,-2 44))"]);
  await assert.rejects(calcul(),/geometrie/);
});
temoin("DELETE direct refusé par la garde de la migration 0075", async (db,calcul) => {
  await charger(db,mixte);
  await calcul();
  // DB-3 neutralise les erreurs SQL. Identifier précisément le refus dans la sous-transaction,
  // sans changer le rôle attesté, puis vérifier que la ligne existe toujours.
  await db.query(`DO $$
    BEGIN
      DELETE FROM geodata_decoupages WHERE espace_id='t02espace';
      RAISE EXCEPTION 'DELETE direct accepté';
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM <> 'Découpage immuable, suppression directe interdite' THEN RAISE; END IF;
    END $$`);
  assert.equal((await db.query("SELECT id FROM geodata_decoupages WHERE espace_id='t02espace'")).rowCount,1);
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

temoin("petite zone sur une couche dépassant le budget national", async (db,calcul) => {
  // Les points éloignés ne doivent ni épuiser le budget local ni sortir la zone du domaine LAEA.
  await db.query(`INSERT INTO geodata_objets(couche_id,code,geom)
    SELECT 't02sol','loin-' || n, ST_SetSRID(ST_Point(10 + n/100000.0,45),4326)
    FROM generate_series(1,20000) n`);
  await charger(db,["POINT(0 45)"]);
  const { resultat } = await calcul();
  assert.equal(resultat.objets.length,1);
  assert.equal(resultat.objets[0].code,"1");
  assert.equal(resultat.aireCouverteM2,null);
});

temoin("20 000 lignes lointaines près de l'antipode, écartées avant la reprojection", async (db,calcul) => {
  // L'antipode du centre LAEA (0°, 45°) est (180°, -45°) : sans préfiltre 4326, chaque ligne serait reprojetée.
  await db.query(`INSERT INTO geodata_objets(couche_id,code,geom)
    SELECT 't02sol','antipode-' || n, ST_SetSRID(ST_MakeLine(ST_Point(179 + n/100000.0,-45),
      ST_Point(179 + n/100000.0,-44.99)),4326)
    FROM generate_series(1,20000) n`);
  await charger(db,["POINT(0 45)"]);
  const { resultat } = await calcul();
  assert.equal(resultat.objets.length,1);
  assert.equal(resultat.objets[0].code,"1");
});

temoin("plus de 20 000 candidats locaux, refus sans troncature", async (db,calcul) => {
  await db.query(`INSERT INTO geodata_objets(couche_id,code,geom)
    SELECT 't02sol','proche-' || n, ST_SetSRID(ST_Point(n/100000000.0,45),4326)
    FROM generate_series(1,20000) n`);
  await charger(db,["POINT(0 45)"]);
  await assert.rejects(calcul(), { message: "budget" });
});

temoin("couche publiée vide, motif spécifique", async (db,calcul) => {
  await charger(db,[]);
  await assert.rejects(calcul(), { message: "couche_vide" });
  assert.equal((await db.query("SELECT id FROM geodata_decoupages WHERE espace_id='t02espace'")).rowCount,0);
});

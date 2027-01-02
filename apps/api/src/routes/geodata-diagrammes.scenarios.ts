/**
 * GDE-b D3 (T03) : instantanés privés de diagramme. API réelle sur un port local éphémère, identité injectée à la
 * frontière d'authentification ; jeux strictement synthétiques, nettoyés en fin de témoin (la table est immuable,
 * la suppression de l'auteur emporte ses révisions en cascade).
 */
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import express from "express";
import type { Pool } from "pg";
import {
  COMPOSITION_INITIALE, DROITS_IMPORT_PERSONNEL, FORMAT_DIAGRAMME, type Composition, type CoucheComposee, type DefinitionDiagramme, validerGeoJSON,
} from "@parcours/geodata-model";
import { METHODE_GDE, spatialGDE } from "../lib/geodata/decoupage-gde.js";
import { ecrireVersion } from "../lib/geodata/versions.js";
import { decoupageGdeRouter } from "./geodata/decoupage-gde.js";
import { ReferenceDiagrammeEtudeSchema, type CarteRecit } from "@parcours/domain-model";
import { confirmerRecit05, diagrammesCitesLisibles } from "../lib/studio05-recit-relecture.js";
import { diagrammesRouter, MAX_PUBLIES } from "./geodata/diagrammes.js";
import { empreinteDiagramme } from "../lib/geodata/reference-diagramme.js";
import { fondDiagrammeRouter, OBJETS_MAX_FOND } from "./geodata/fond-diagramme.js";
import { objetsEmpriseRouter, OBJETS_MAX_EMPRISE } from "./geodata/objets-emprise.js";

type Scenario = { nom: string; executer: (pool: Pool) => Promise<void> };

/**
 * DB-3 masque toute erreur SQL en QUERY_FAILED : le refus précis (déclencheur d'immuabilité, CHECK nommé) est vérifié
 * en base, dans un bloc DO qui échoue si l'écriture passe ou si le refus n'est pas celui attendu. L'identifiant du
 * diagramme passe par un réglage de session posé sur la même connexion, jamais par interpolation.
 */
async function temoinEnBase(pool: Pool, id: string, bloc: string) {
  const client = await pool.connect();
  try {
    await client.query("SELECT set_config('fadi.temoin_diagramme', $1, false)", [id]);
    await client.query(bloc);
  } finally {
    client.release();
  }
}
const IMMUABLE_MISE_A_JOUR = `DO $$ BEGIN
  BEGIN
    UPDATE geodata_diagrammes SET nom = 'X' WHERE id = current_setting('fadi.temoin_diagramme');
    RAISE EXCEPTION 'Mise à jour d''un diagramme publié acceptée';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%immuable%' THEN RAISE; END IF;
  END;
END $$;`;
const IMMUABLE_SUPPRESSION = `DO $$ BEGIN
  BEGIN
    DELETE FROM geodata_diagrammes WHERE id = current_setting('fadi.temoin_diagramme');
    RAISE EXCEPTION 'Suppression d''un diagramme publié acceptée';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%immuable%' THEN RAISE; END IF;
  END;
END $$;`;
const TROISIEME_TRACE = `DO $$ DECLARE contrainte text; BEGIN
  BEGIN
    INSERT INTO geodata_diagrammes (espace_id,auteur_id,id,revision,zone_id,nom,etat,definition,traces,feuille)
    SELECT espace_id, auteur_id, 't03-brut', 1, zone_id, 'T03', 'brouillon',
           jsonb_set(jsonb_set(definition, '{id}', '"t03-brut"'), '{revision}', '1'),
           traces || jsonb_build_array(traces->0), NULL
      FROM geodata_diagrammes WHERE id = current_setting('fadi.temoin_diagramme') AND revision = 1;
    RAISE EXCEPTION 'Troisième trace acceptée';
  EXCEPTION WHEN check_violation THEN
    GET STACKED DIAGNOSTICS contrainte = CONSTRAINT_NAME;
    IF contrainte IS DISTINCT FROM 'geodata_diagrammes_check' THEN RAISE; END IF;
  END;
END $$;`;
const FEUILLE_NON_OBJET = `DO $$ DECLARE contrainte text; BEGIN
  BEGIN
    INSERT INTO geodata_diagrammes (espace_id,auteur_id,id,revision,zone_id,nom,etat,definition,traces,feuille)
    SELECT espace_id, auteur_id, 't03-brut', 1, zone_id, 'T03', 'brouillon',
           jsonb_set(jsonb_set(definition, '{id}', '"t03-brut"'), '{revision}', '1'),
           traces, jsonb_build_array(feuille)
      FROM geodata_diagrammes WHERE id = current_setting('fadi.temoin_diagramme') AND revision = 1;
    RAISE EXCEPTION 'Feuille non objet acceptée';
  EXCEPTION WHEN check_violation THEN
    GET STACKED DIAGNOSTICS contrainte = CONSTRAINT_NAME;
    IF contrainte IS DISTINCT FROM 'geodata_diagrammes_feuille_check' THEN RAISE; END IF;
  END;
END $$;`;
type Reponse = { status: number } & Record<string, any>;
const EMPREINTE_SOURCE = "a".repeat(64);
const EMPREINTE_PIECE = createHash("sha256").update("L08").digest("hex");

export async function contexte(pool: Pool, verifier: (appel: (chemin?: string, corps?: unknown, autre?: boolean, cle?: string) => Promise<Reponse>,
  jeu: { auteur: string; espace: string; zoneId: string; saisie: Record<string, any>; carte: Composition; versionId: string; piece: string }) => Promise<void>,
  avecSuperposition = false, avecReperes: boolean | "piece" = false) {
  // Pièce justificative citée par la seule déclaration « mesure » (GDE-L08).
  const piece = `donnees/temoin-l08-${randomUUID()}.txt`;
  const a = randomUUID(), b = randomUUID(), zoneId = randomUUID(), espace = randomUUID();
  const serveur = express().use(express.json()).use((req, _res, next) => {
    (req as unknown as { user: { id: string } }).user = { id: req.get("X-Temoin") === "b" ? b : a }; next();
  }).use(fondDiagrammeRouter).use(objetsEmpriseRouter).use(diagrammesRouter).use(decoupageGdeRouter).listen(0, "127.0.0.1");
  await once(serveur, "listening");
  const port = (serveur.address() as AddressInfo).port;
  const appel = async (chemin = "", corps?: unknown, autre = false, cle?: string): Promise<Reponse> => {
    const route = chemin === "/decoupages" || chemin.startsWith("/couches/") ? chemin : "/diagrammes" + chemin;
    const r = await fetch(`http://127.0.0.1:${port}${route}`, {
      method: corps ? "POST" : "GET", headers: { "Content-Type": "application/json", "X-Temoin": autre ? "b" : "a", ...(cle ? { "Idempotency-Key": cle } : {}) },
      ...(corps ? { body: JSON.stringify(corps) } : {}),
    });
    return { status: r.status, ...(await r.json() as Record<string, unknown>) };
  };
  const source = randomUUID(), versionId = randomUUID();
  const objets = avecSuperposition ? [
    { code: "T03 A", wkt: "POLYGON((0.001 0.001,0.005 0.001,0.005 0.005,0.001 0.005,0.001 0.001))" },
    { code: "T03 B", wkt: "POLYGON((0.003 0.003,0.007 0.003,0.007 0.007,0.003 0.007,0.003 0.003))" },
  ] : [{ code: "T03", wkt: "POINT(0 0)" }];
  const typeGeometrie = avecSuperposition ? "polygone" : "point";
  const espaceSource = avecSuperposition ? espace : null;
  try {
    for (const id of [a, b]) await pool.query("INSERT INTO users(id,email,password_hash) VALUES ($1,$2,'inactif')", [id, `${id}@example.invalid`]);
    await pool.query("INSERT INTO geodata_espaces(id,proprietaire_id) VALUES ($1,$2)", [espace, a]);
    await pool.query(`INSERT INTO geodata_zones(id,espace_id,nature,nom,provenance,geom)
      VALUES ($1,$2,'zone','T03','dessin',ST_MakeEnvelope(0,0,0.01,0.01,4326))`, [zoneId, espace]);
    await pool.query(`INSERT INTO geodata_sources(id,cle,espace_id,titre,producteur,theme,couverture)
      VALUES ($1,$1,$2,'T03','T03','T03','T03')`, [source, espaceSource]);
    await pool.query(`INSERT INTO geodata_versions(id,source_id,espace_id,libelle,empreinte,licence,attribution,droits,crs_source,etat,qualification)
      VALUES ($1,$2,$3,'T03',$4,'T03','T03',$5,'CRS84','preparation','qualifiee')`,
      [versionId, source, espaceSource, EMPREINTE_SOURCE, DROITS_IMPORT_PERSONNEL]);
    const couches: CoucheComposee[] = [];
    for (const { code, wkt } of objets) {
      const coucheId = randomUUID();
      await pool.query(`INSERT INTO geodata_couches(id,version_id,titre,type_geometrie,nombre_objets)
        VALUES ($1,$2,$3,$4,1)`, [coucheId, versionId, code, typeGeometrie]);
      await pool.query("INSERT INTO geodata_objets(couche_id,code,geom) VALUES ($1,$2,ST_GeomFromText($3,4326))", [coucheId, code, wkt]);
      couches.push({ coucheId, versionId, style: { mode: "categories" }, visible: false, opacite: 1, filtre: null });
    }
    if (avecReperes) {
      const coucheId = couches[0]!.coucheId;
      const declarations: Record<string, unknown> = {};
      for (const [statut,valeur] of [["mesure",0],["estime",5],["calcule",12],["absent",null]] as const) {
        const indicateur=randomUUID();
        declarations[indicateur]={statut,versionMethode:"v1",...(avecReperes==="piece"&&statut==="mesure"?{piece:"releve"}:{})};
        await pool.query(`INSERT INTO geodata_indicateurs(id,couche_id,titre,unite,nature,methode)
          VALUES($1,$2,$3,'m',$4,'T08 synthétique uniquement')`,[indicateur,coucheId,statut,statut==="calcule"?"calcule":"source"]);
        await pool.query("INSERT INTO geodata_valeurs(indicateur_id,code,valeur,motif_absence) VALUES($1,'T03',$2,$3)",
          [indicateur,valeur,valeur===null?"non-evaluee":null]);
      }
      // Trier ce dernier indicateur après les trois témoins initiaux.
      const dernier="zz-"+randomUUID();
      declarations[dernier]={statut:"mesure",versionMethode:"v1"};
      await pool.query(`INSERT INTO geodata_indicateurs(id,couche_id,titre,unite,nature,methode)
        VALUES($1,$2,'Longue série','m','source','T08 synthétique uniquement')`,[dernier,coucheId]);
      await pool.query(`INSERT INTO geodata_objets(couche_id,code,geom)
        SELECT $1,'T08-'||n,ST_Point(0,0,4326) FROM generate_series(100,200) n`,[coucheId]);
      await pool.query(`INSERT INTO geodata_valeurs(indicateur_id,code,valeur)
        SELECT $1,'T08-'||n,n FROM generate_series(100,200) n`,[dernier]);
      // Ancienne ligne non canonique, distincte de T08-100. Ne pas la proposer sous ce code.
      await pool.query("INSERT INTO geodata_objets(couche_id,code,geom) VALUES ($1,' T08-100 ',ST_Point(0,0,4326))",[coucheId]);
      await pool.query("INSERT INTO geodata_valeurs(indicateur_id,code,valeur) VALUES($1,' T08-100 ',201)",[dernier]);
      await pool.query("UPDATE geodata_couches SET nombre_objets=103 WHERE id=$1",[coucheId]);
      await pool.query("UPDATE geodata_versions SET controles=$2,synthetique=true WHERE id=$1",[versionId,{ok:true,annotations:declarations,
        ...(avecReperes==="piece"?{archives:{releve:{fichier:piece,empreinte:EMPREINTE_PIECE}}}:{})}]);
      if(avecReperes==="piece")await pool.query(`INSERT INTO geodata_fichiers(chemin,role,type_media,taille,empreinte,contenu)
        VALUES($1,'donnees','text/plain',3,$2,convert_to('L08','UTF8'))`,[piece,EMPREINTE_PIECE]);
    }
    await pool.query("UPDATE geodata_versions SET etat='publiee',publiee_le=now() WHERE id=$1", [versionId]);
    const carte = { ...COMPOSITION_INITIALE, couches };
    const saisie = { zoneId, revisionZone: 1, nom: "Témoin synthétique", mode: "cercle", carte,
      traces: ["contour", "sommets"].map(type => ({ type, visible: true, opacite: 1 })) };
    await verifier(appel, { auteur: a, espace, zoneId, saisie, carte, versionId, piece });
  } finally {
    serveur.close();
    await pool.query("DELETE FROM geodata_fichiers WHERE chemin=$1", [piece]);
    await pool.query("DELETE FROM users WHERE id=ANY($1::text[])", [[a, b]]);
  }
}

export const scenariosDiagrammes: Scenario[] = [
  { nom: "validation, espace privé et zone actualisée (409 actualisation_requise)", executer: pool => contexte(pool, async (appel, { zoneId, saisie, carte }) => {
    assert.equal((await appel("", { ...saisie, droits: {} })).status, 400);
    const perimee = await appel("", { ...saisie, revisionZone: 2 });
    assert.equal(perimee.status, 409);
    assert.equal(perimee.error, "actualisation_requise");
    assert.equal(perimee.cause, "zone");
    assert.equal(perimee.revisionZone, 1);
    const terrains = await appel(`/terrains?zoneId=${zoneId}&revisionZone=2`);
    assert.equal(terrains.status, 409);
    assert.equal(terrains.error, "actualisation_requise");
    assert.equal(terrains.cause, "zone");
    assert.equal(terrains.revisionZone, 1);
    assert.equal((await appel("", { ...saisie, carte: { ...carte, couches: [{ ...carte.couches[0], versionId: "version-inconnue" }] } })).status, 404);
    assert.equal((await appel("", { ...saisie, traces: [saisie.traces[0], saisie.traces[0]] })).status, 400);
    assert.equal((await appel("", saisie, true)).status, 404);
  }) },
  { nom: "demande renvoyée après une réponse perdue : même révision, jamais un doublon ni un conflit avec soi", executer: pool => contexte(pool, async (appel, { zoneId, saisie }) => {
    const cle = randomUUID(), suite = randomUUID();
    const lire = async (demande: string, autre = false) => appel(`?zoneId=${zoneId}&demande=${demande}`, undefined, autre);
    assert.equal((await lire(cle)).demande, null);
    const creees = await Promise.all([appel("", saisie, false, cle), appel("", saisie, false, cle)]);
    assert.deepEqual(creees.map(r => [r.status, r.revision]), [[200, 1], [200, 1]], JSON.stringify(creees));
    const id = creees[0]!.id as string;
    assert.equal(creees[1]!.id, id);
    assert.equal((await lire(cle)).demande, id);
    assert.equal((await lire("illisible !")).status, 400);
    // Même clé, contenu différent : jamais rendu comme une réussite.
    assert.equal((await appel("", { ...saisie, nom: "Autre" }, false, cle)).error, "conflit");
    const revision2 = { ...saisie, nom: "Suite", mode: "rectangle", precedent: { id, revision: 1 } };
    assert.equal((await appel("", revision2, false, suite)).revision, 2);
    assert.equal((await appel("", revision2, false, suite)).revision, 2);
    // Sans clé, ou avec un autre contenu, la révision 2 reste celle d'une autre écriture.
    assert.equal((await appel("", revision2)).error, "conflit");
    assert.equal((await appel("", { ...revision2, mode: "polygone" }, false, randomUUID())).error, "conflit");
    for (let essai = 0; essai < 2; essai += 1) {
      const p = await appel(`/${id}/publier`, { attendue: 2 });
      assert.deepEqual([p.status, p.etat, p.revision], [200, "publie", 3]);
    }
    assert.equal((await appel("", revision2, false, suite)).error, "conflit");
    assert.equal((await appel(`?zoneId=${zoneId}`)).revisions.length, 3);
  }) },
  { nom: "course 409 conflit, relecture, publication figée (publie_fige) et immuabilité", executer: pool => contexte(pool, async (appel, { zoneId, saisie, versionId }) => {
    const initial = await appel("", saisie);
    assert.equal(initial.status, 200, JSON.stringify(initial));
    const id = initial.id as string;
    assert.equal((await appel(`/${id}/1`, undefined, true)).status, 404);
    const modifier = (mode: string) => appel("", { ...saisie, mode, precedent: { id, revision: 1 } });
    const ecritures = await Promise.all([modifier("polygone"), modifier("rectangle")]);
    assert.deepEqual(ecritures.map(e => e.status).sort(), [200, 409]);
    const perdante = ecritures.find(e => e.status === 409)!;
    assert.equal(perdante.error, "conflit");
    assert.equal(perdante.revisionCourante, 2);
    assert.equal((await appel(`/${id}/1`)).mode, "cercle");
    assert.equal((await appel(`/${id}/publier`, { attendue: 1 })).status, 409);
    const publication = await appel(`/${id}/publier`, { attendue: 2 });
    assert.equal(publication.etat, "publie");
    assert.equal(publication.revision, 3);
    const figee = await appel("", { ...saisie, precedent: { id, revision: 3 } });
    assert.equal(figee.status, 409);
    assert.equal(figee.error, "publie_fige");
    const republier = await appel(`/${id}/publier`, { attendue: 3 });
    assert.equal(republier.status, 409);
    assert.equal(republier.error, "publie_fige");
    assert.equal((await appel(`?zoneId=${zoneId}`)).revisions.length, 3);
    const copie = await appel("", { ...saisie, nom: "Copie" });
    assert.notEqual(copie.id, id);
    assert.equal(copie.revision, 1);
    assert.equal((await appel(`/${id}/3`)).etat, "publie");
    await temoinEnBase(pool, id, IMMUABLE_MISE_A_JOUR);
    await temoinEnBase(pool, id, IMMUABLE_SUPPRESSION);
    await pool.query("UPDATE geodata_zones SET revision=revision+1 WHERE id=$1", [zoneId]);
    const derive = await appel(`/${id}/3`);
    assert.equal(derive.status, 409);
    assert.equal(derive.error, "actualisation_requise");
    assert.equal(derive.cause, "zone");
    assert.equal(derive.revisionZone, 2);
    assert.equal((await appel(`/${id}/3`, undefined, true)).status, 404);
    await pool.query("UPDATE geodata_versions SET etat='retiree',motif_retrait='T03' WHERE id=$1", [versionId]);
    const refuse = await appel(`/${id}/3`);
    assert.equal(refuse.status, 404);
    assert.equal(refuse.carte, undefined);
  }) },
  { nom: "feuille de plan dans sa colonne : deux traces exactement, gabarits refusés sans preuve", executer: pool => contexte(pool, async (appel, { zoneId, saisie, carte, versionId }) => {
    const feuille = { gabarit: "situation", version: "1", orientation: "portrait", legende: "dessous", terrain: null };
    const plan = { ...saisie, carte: { ...carte, couches: [{ ...carte.couches[0], visible: true }] }, feuille };
    for (const [demande,motif] of [
      [{ ...saisie, feuille }, "couches"],
      [{ ...plan, feuille: { ...feuille, gabarit: "superposition" } }, "couches"],
      [{ ...plan, feuille: { ...feuille, gabarit: "topographie", terrain: { versionId: "absente", equidistance: 5 } } }, "terrain"],
    ] as const) {
      const refus = await appel("", demande);
      assert.equal(refus.status, 422);
      assert.equal(refus.error, "feuille_indisponible");
      assert.equal(refus.motif, motif);
      assert.equal((await appel("", demande, true)).status, 404);
    }
    assert.equal((await appel(`?zoneId=${zoneId}`)).revisions.length, 0);
    const page = await appel("", plan);
    assert.equal(page.status, 200, JSON.stringify(page));
    assert.deepEqual((await appel(`/${page.id}/1`)).feuille, feuille);
    const { rows: [ligne] } = await pool.query("SELECT traces,feuille FROM geodata_diagrammes WHERE id=$1", [page.id]);
    assert.equal(ligne.traces.length, 2);
    assert.deepEqual(ligne.feuille, feuille);
    const sansPage = await appel("", saisie);
    const { rows: [nue] } = await pool.query("SELECT feuille FROM geodata_diagrammes WHERE id=$1", [sansPage.id]);
    assert.equal(nue.feuille, null);
    assert.deepEqual((await appel(`/${page.id}/publier`, { attendue: 1 })).feuille, feuille);
    // La base refuse seule une troisième trace et une feuille qui n'est pas un objet.
    await temoinEnBase(pool, page.id, TROISIEME_TRACE);
    await temoinEnBase(pool, page.id, FEUILLE_NON_OBJET);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM geodata_diagrammes WHERE id='t03-brut'")).rows[0].n, 0);
    await pool.query("UPDATE geodata_versions SET etat='retiree',motif_retrait='T03' WHERE id=$1", [versionId]);
    assert.equal((await appel(`/${page.id}/2`)).status, 404);
  }) },
  { nom: "preuve L02 : carte révisée et recalculée, zone révisée, empreinte altérée et espace privé", executer: pool => contexte(pool, async (appel, { auteur, espace, zoneId, saisie, carte }) => {
    const composition: Composition = {
      ...carte,
      couches: carte.couches.map(c => ({ ...c, visible: true })),
    };
    const feuille = { gabarit: "superposition", version: "1", orientation: "portrait", legende: "dessous", terrain: null };
    const demande = { ...saisie, carte: composition, feuille };
    const calculerPreuve = async (origine: DefinitionDiagramme["demande"]["composition"]) => {
      const definition: DefinitionDiagramme = {
        format: FORMAT_DIAGRAMME, id: randomUUID(), revision: 1, gabarit: { id: "superposition", version: "1" },
        demande: { format: "geospatial-diagram-reference/1", methode: METHODE_GDE,
          zone: { zoneId, revision: 1, crsSource: "OGC:CRS84" }, composition: origine },
        sources: composition.couches.map(({ coucheId, versionId }) => ({
          coucheId, versionId, empreinte: EMPREINTE_SOURCE, analytique: true, spatial: spatialGDE("CRS84"),
        })),
        decoupage: { mode: "zone", tolerance: 0, unite: "m" }, disponibilite: { etat: "disponible" }, resultats: [],
        presentation: { carte: composition, legende: [], masque: null, projection: "orthographique", espacementM: 0, annotations: [],
          timeline: [{ id: "chapitre-1", titre: "Démonstration 1", instantMs: 0, couches: composition.couches.map(c => c.coucheId) }],
          vue: { type: "deux-points", azimutDeg: 235, hauteurOeilM: 1.6, zoom: 1, cadre: [0, 0] } },
      };
      const calcul = await appel("/decoupages", definition);
      assert.equal(calcul.status, 200, JSON.stringify(calcul));
      const reference: DefinitionDiagramme["resultats"][number] = calcul.reference;
      assert.ok(reference?.id);
      return { definition: { ...definition, resultats: [reference] }, reference };
    };
    const preparerPreuve = async () => {
      const carteId = randomUUID();
      await pool.query(`INSERT INTO geodata_cartes(id,espace_id,proprietaire_id,nom,composition)
        VALUES($1,$2,$3,'T03 superposition',$4)`, [carteId, espace, auteur, composition]);
      return { carteId, ...await calculerPreuve({ carteId, revision: 1 }) };
    };
    const publier = async (definition: DefinitionDiagramme) => {
      const brouillon = await appel("", { ...demande, definition });
      assert.equal(brouillon.status, 200, JSON.stringify(brouillon));
      const publie = await appel(`/${brouillon.id}/publier`, { attendue: 1 });
      assert.equal(publie.status, 200, JSON.stringify(publie));
      assert.equal(publie.etat, "publie");
      assert.equal(publie.revision, 2);
      const chemin = `/${brouillon.id}/2`;
      const relue = await appel(chemin);
      assert.equal(relue.status, 200, JSON.stringify(relue));
      assert.deepEqual(relue.definition.demande, definition.demande);
      assert.deepEqual(relue.definition.resultats, definition.resultats);
      // GDE-L13 : le récit enregistré avec le diagramme reste celui de l'auteur, du brouillon à la publication.
      assert.deepEqual(relue.definition.presentation.timeline, definition.presentation.timeline);
      assert.deepEqual(relue.definition.presentation.vue, definition.presentation.vue);
      return chemin;
    };

    const preuveComposition = await preparerPreuve();
    const empreinteOriginale = preuveComposition.reference.empreinte;
    const empreinteAlteree = (empreinteOriginale.startsWith("0") ? "1" : "0") + empreinteOriginale.slice(1);
    const definitionAlteree = { ...preuveComposition.definition, resultats: [{ ...preuveComposition.reference, empreinte: empreinteAlteree }] };
    const alteree = await appel("", { ...demande, definition: definitionAlteree });
    assert.equal(alteree.status, 422);
    assert.equal(alteree.error, "resultat_indisponible");
    assert.equal(alteree.motif, "preuve_alteree");
    assert.deepEqual((await appel(`?zoneId=${zoneId}`)).revisions, []);

    const cheminComposition = await publier(preuveComposition.definition);
    const preuveZone = await preparerPreuve();
    const cheminZone = await publier(preuveZone.definition);
    const prive = { status: 404, error: "indisponible", message: "Diagramme indisponible." };
    const carteModifiee = await pool.query<{ revision: number }>("UPDATE geodata_cartes SET revision=revision+1 WHERE id=$1 RETURNING revision", [preuveComposition.carteId]);
    assert.deepEqual(carteModifiee.rows, [{ revision: 2 }]);
    assert.deepEqual((await pool.query("SELECT revision FROM geodata_zones WHERE id=$1", [zoneId])).rows, [{ revision: 1 }]);
    const compositionPerimee = { status: 409, error: "actualisation_requise", cause: "composition",
      revisionZone: 1, message: "La carte d'origine a changé : relancez le calcul" };
    assert.deepEqual(await appel(cheminComposition), compositionPerimee);
    assert.deepEqual(await appel(cheminComposition, undefined, true), prive);
    assert.equal((await appel(cheminZone)).status, 200);

    const renvoi = { ...demande, definition: preuveComposition.definition };
    assert.deepEqual(await appel("", renvoi), compositionPerimee);
    const origineActualisee = { carteId: preuveComposition.carteId, revision: carteModifiee.rows[0]!.revision };
    const preuveRecalculee = await calculerPreuve(origineActualisee);
    assert.notEqual(preuveRecalculee.reference.id, preuveComposition.reference.id);
    assert.deepEqual(preuveRecalculee.definition.demande.zone, preuveComposition.definition.demande.zone);
    const cheminRecalcule = await publier(preuveRecalculee.definition);
    assert.notEqual(cheminRecalcule, cheminComposition);
    const relue = await appel(cheminRecalcule);
    assert.equal(relue.status, 200);
    assert.deepEqual(relue.definition.demande.composition, origineActualisee);
    assert.deepEqual(await appel(cheminComposition), compositionPerimee);

    const zoneModifiee = await pool.query("UPDATE geodata_zones SET revision=revision+1 WHERE id=$1 RETURNING revision", [zoneId]);
    assert.deepEqual(zoneModifiee.rows, [{ revision: 2 }]);
    assert.deepEqual((await pool.query("SELECT revision FROM geodata_cartes WHERE id=$1", [preuveZone.carteId])).rows, [{ revision: 1 }]);
    const zonePerimee = await appel(cheminZone);
    assert.equal(zonePerimee.status, 409);
    assert.equal(zonePerimee.error, "actualisation_requise");
    assert.equal(zonePerimee.cause, "zone");
    assert.equal(zonePerimee.message, "La zone a changé : relisez-la avant d'enregistrer.");
    assert.equal(zonePerimee.revisionZone, 2);
    assert.deepEqual(await appel(cheminZone, undefined, true), prive);
  }, true) },
  { nom: "PLA-517 : composition rouverte avec la zone de l'époque, forme gardée seulement si un diagramme la cite", executer: pool => contexte(pool, async (appel, { zoneId, saisie, carte, versionId }) => {
    const forme = async () => (await pool.query("SELECT revision_debut,revision_fin FROM geodata_zones_formes WHERE zone_id=$1 ORDER BY revision_debut", [zoneId])).rows;
    const changer = (taille: number) => pool.query("UPDATE geodata_zones SET revision=revision+1,geom=ST_MakeEnvelope(0,0,$2::float8,$2::float8,4326) WHERE id=$1", [zoneId, taille]);
    const est = (r: { [cle: string]: any }) => Math.max(...(r["zone"].geometrie.coordinates[0] as number[][]).map(p => p[0]!));
    // Forme de la révision 1, jamais citée : rien n'est gardé.
    await changer(0.02);
    assert.deepEqual(await forme(), []);
    const cree = await appel("", { ...saisie, revisionZone: 2 });
    assert.equal(cree.status, 200, JSON.stringify(cree));
    const chemin = `/${cree.id}/1/epoque`;
    // Zone renommée : même forme, encore lue dans la zone.
    await pool.query("UPDATE geodata_zones SET revision=revision+1,nom='T03 renommée' WHERE id=$1", [zoneId]);
    assert.equal((await appel(`/${cree.id}/1`)).status, 409);
    const renommee = await appel(chemin);
    assert.deepEqual([renommee.status, renommee.etat, renommee.zone.revision, est(renommee)], [200, "disponible", 2, 0.02]);
    assert.deepEqual(await forme(), []);
    // Forme changée deux fois : seule celle que le diagramme cite est gardée.
    await changer(0.03);
    await changer(0.04);
    assert.deepEqual(await forme(), [{ revision_debut: 2, revision_fin: 3 }]);
    const epoque = await appel(chemin);
    assert.deepEqual([epoque.etat, epoque.zone.revision, est(epoque), epoque.revision, epoque.nonRepris], ["disponible", 2, 0.02, 1, false]);
    assert.deepEqual(epoque.carte, cree.carte);
    // Le fond du plan suit la même forme ; une forme non gardée reste introuvable.
    const fond = (revision: number, autre = false) => appel(`/fond?zone=${zoneId}&revision=${revision}&couches=${carte.couches[0]!.coucheId}:${versionId}`, undefined, autre);
    assert.equal((await fond(2)).status, 200);
    assert.equal((await fond(4)).status, 404);
    assert.equal((await fond(2, true)).status, 404);
    // Un autre compte n'apprend rien, pas même que la forme est gardée : même réponse qu'une révision inconnue.
    assert.deepEqual(await appel(chemin, undefined, true), await appel(`/${randomUUID()}/1/epoque`));
    // Forme remplacée avant la migration : dite non conservée, jamais remplacée par la forme courante.
    await pool.query("DELETE FROM geodata_zones_formes WHERE zone_id=$1", [zoneId]);
    assert.deepEqual(await appel(chemin), { status: 200, etat: "non_conservee", revisionZone: 2 });
    // Zone archivée : l'époque se ferme avec elle.
    await pool.query("UPDATE geodata_zones SET etat='archivee' WHERE id=$1", [zoneId]);
    assert.equal((await appel(chemin)).status, 404);
  }) },
  { nom: "GDE-L04b : fond du repli SVG, mêmes contrôles que les tuiles, objets de la fenêtre, refus par calque non révélés", executer: pool => contexte(pool, async (appel, { zoneId, carte, versionId }) => {
    const coucheId = carte.couches[0]!.coucheId as string;
    const fond = (couches: string, revision = 1, autre = false, filtres?: unknown) =>
      appel(`/fond?zone=${zoneId}&revision=${revision}&couches=${encodeURIComponent(couches)}${filtres === undefined ? "" : `&filtres=${encodeURIComponent(JSON.stringify(filtres))}`}`, undefined, autre);
    const lu = await fond(`${coucheId}:${versionId}`);
    assert.equal(lu.status, 200, JSON.stringify(lu));
    assert.deepEqual(lu.zone, { id: zoneId, revision: 1 });
    assert.equal(lu.calques.length, 1);
    assert.equal(lu.calques[0].etat, "dessine");
    assert.deepEqual(lu.calques[0].objets, [{ code: "T03", geometrie: { type: "Point", coordinates: [0, 0] } }]);
    // Fenêtre du plan : le carré entier autour de la zone (0..0,01°), plus large que la zone.
    assert.ok(lu.vue[0] < 0 && lu.vue[2] > 0.01 && lu.vue[1] < 0 && lu.vue[3] > 0.01, JSON.stringify(lu.vue));
    // Demandes invalides ; zone d'une autre révision ou d'un autre espace : 400 et 404 (la zone n'est pas révélée).
    assert.equal((await appel(`/fond?zone=${zoneId}&revision=1`)).status, 400);
    assert.equal((await fond(`${coucheId}:${versionId},${coucheId}:${versionId}`)).status, 400);
    assert.equal((await fond(`${coucheId}:${versionId}`, 2)).status, 404);
    assert.equal((await fond(`${coucheId}:${versionId}`, 1, true)).status, 404);
    // Filtres : un au plus par calque demandé, forme de la composition, propriété de la route des codes.
    assert.equal((await fond(`${coucheId}:${versionId}`, 1, false, [{ coucheId: "autre", propriete: "code", operateur: "egal", valeur: "T03" }])).status, 400);
    assert.equal((await fond(`${coucheId}:${versionId}`, 1, false, [{ coucheId, propriete: "code", operateur: "egal", valeur: "T03", plus: 1 }])).status, 400);
    assert.equal((await fond(`${coucheId}:${versionId}`, 1, false, [{ coucheId, propriete: "secrete", operateur: "egal", valeur: "x" }])).status, 400);
    const ecarte = await fond(`${coucheId}:${versionId}`, 1, false, [{ coucheId, propriete: "code", operateur: "egal", valeur: "autre" }]);
    assert.deepEqual(ecarte.calques, [{ coucheId, versionId, etat: "dessine", objets: [] }]);

    // P2-1 : le filtre est appliqué avant la borne. 5 001 objets dans la fenêtre : « volume » sans filtre,
    // dessiné avec le filtre qui n'en retient qu'un.
    const nouvelle = async (cle: string, droits: Record<string, unknown>) => {
      const s0 = randomUUID(), v0 = randomUUID(), c0 = randomUUID();
      await pool.query(`INSERT INTO geodata_sources(id,cle,titre,producteur,theme,couverture) VALUES ($1,$1,$2,$2,$2,$2)`, [s0, cle]);
      await pool.query(`INSERT INTO geodata_versions(id,source_id,libelle,empreinte,licence,attribution,droits,crs_source,etat,qualification)
        VALUES ($1,$2,$3,repeat('b',64),$3,$3,$4,'CRS84','preparation','qualifiee')`, [v0, s0, cle, droits]);
      await pool.query(`INSERT INTO geodata_couches(id,version_id,titre,type_geometrie,nombre_objets) VALUES ($1,$2,$3,'point',1)`, [c0, v0, cle]);
      return { version: v0, couche: c0, publier: () => pool.query("UPDATE geodata_versions SET etat='publiee',publiee_le=now() WHERE id=$1", [v0]) };
    };
    const grand = await nouvelle("L04b-volume", DROITS_IMPORT_PERSONNEL);
    await pool.query(`INSERT INTO geodata_objets(couche_id,code,geom)
      SELECT $1, 'G' || lpad(i::text, 5, '0'), ST_Point(0.005 + i * 1e-7, 0.005, 4326) FROM generate_series(1, ${OBJETS_MAX_FOND + 1}) AS i`, [grand.couche]);
    await grand.publier();
    const sansFiltre = await fond(`${grand.couche}:${grand.version}`);
    assert.deepEqual(sansFiltre.calques, [{ coucheId: grand.couche, versionId: grand.version, etat: "volume" }]);
    const filtre = await fond(`${grand.couche}:${grand.version}`, 1, false, [{ coucheId: grand.couche, propriete: "code", operateur: "egal", valeur: "g00042" }]);
    assert.equal(filtre.status, 200, JSON.stringify(filtre));
    assert.equal(filtre.calques[0].etat, "dessine");
    assert.deepEqual(filtre.calques[0].objets.map((o: { code: string }) => o.code), ["G00042"]);

    // P2-2 : un calque refusé (droit « tuiles » refusé, version non attendue, couche inconnue) est déclaré « refuse »
    // à sa place, sans motif ni trace de son existence, et les autres calques restent servis.
    const refusee = await nouvelle("L04b-refus", { ...DROITS_IMPORT_PERSONNEL, tuiles: "refuse" });
    await pool.query("INSERT INTO geodata_objets(couche_id,code,geom) VALUES ($1,'L04b',ST_Point(0.005,0.005,4326))", [refusee.couche]);
    await refusee.publier();
    // Jeux synthétiques laissés dans la base jetable, comme celui du contexte (version publiée immuable).
    const inconnue = randomUUID();
    const melange = await fond(`${coucheId}:${versionId},${refusee.couche}:${refusee.version},${coucheId.slice(0, 8)}-x:${inconnue},${grand.couche}:autre-version`);
    assert.equal(melange.status, 200, JSON.stringify(melange));
    assert.deepEqual(melange.calques, [
      { coucheId, versionId, etat: "dessine", objets: [{ code: "T03", geometrie: { type: "Point", coordinates: [0, 0] } }] },
      { coucheId: refusee.couche, versionId: refusee.version, etat: "refuse" },
      { coucheId: `${coucheId.slice(0, 8)}-x`, versionId: inconnue, etat: "refuse" },
      { coucheId: grand.couche, versionId: "autre-version", etat: "refuse" },
    ]);
    assert.equal(JSON.stringify(melange).includes("tuiles"), false);
    // Un filtre sur un calque refusé n'est pas examiné : même réponse, quelle que soit sa propriété.
    const filtreRefuse = await fond(`${refusee.couche}:${refusee.version}`, 1, false, [{ coucheId: refusee.couche, propriete: "secrete", operateur: "egal", valeur: "x" }]);
    assert.deepEqual(filtreRefuse.calques, [{ coucheId: refusee.couche, versionId: refusee.version, etat: "refuse" }]);
  }) },
  { nom: "F09.9 : objets exacts d'une couche dans une emprise, consultation + export, hors prix, refus non révélés, borne sans troncature", executer: pool => contexte(pool, async (appel, { carte, versionId }) => {
    const coucheId = carte.couches[0]!.coucheId as string;
    const lire = (couche: string, version: string, bbox: string, autre = false) =>
      appel(`/couches/${encodeURIComponent(couche)}/objets-emprise?version=${encodeURIComponent(version)}&bbox=${encodeURIComponent(bbox)}`, undefined, autre);
    const lu = await lire(coucheId, versionId, "-0.001,-0.001,0.001,0.001");
    assert.equal(lu.status, 200, JSON.stringify(lu));
    assert.deepEqual(lu.objets, [{ code: "T03", nom: null, geometrie: { type: "Point", coordinates: [0, 0] }, proprietes: {} }]);
    assert.deepEqual([lu.coucheId, lu.versionId, lu.licence, lu.attribution, lu.source], [coucheId, versionId, "T03", "T03", "T03"]);
    // Hors de l'emprise : aucun objet, rien d'inventé.
    assert.deepEqual((await lire(coucheId, versionId, "0.002,0.002,0.003,0.003")).objets, []);
    // Emprise invalide, inversée ou au-delà de la borne : 400.
    for (const b of ["0,0,0", "0.003,0,0.001,0.001", "0,0,0.05,0.001", "a,b,c,d", "0,0,0.001,"]) assert.equal((await lire(coucheId, versionId, b)).status, 400, b);
    // Géométrie exacte : une ligne garde ses sommets (ni découpe, ni simplification), même au-delà de l'emprise, écrits
    // à sept décimales comme le contrat le déclare (0.00012346 rendu 0.0001235 ; 0.00012345 donnerait 0.0001234 en
    // flottant, sans arrondi au plus proche garanti : valeur de témoin non ambiguë).
    // La clé de fiche de la source vaut l'identifiant, sauf si le témoin en donne une (source inscrite au registre des prix).
    const nouvelle = async (cle: string, droits: Record<string, unknown>, type = "ligne", cleFiche?: string) => {
      const s0 = randomUUID(), v0 = randomUUID(), c0 = randomUUID();
      await pool.query(`INSERT INTO geodata_sources(id,cle,titre,producteur,theme,couverture) VALUES ($1,$3,$2,$2,$2,$2)`, [s0, cle, cleFiche ?? s0]);
      await pool.query(`INSERT INTO geodata_versions(id,source_id,libelle,empreinte,licence,attribution,droits,crs_source,etat,qualification)
        VALUES ($1,$2,$3,repeat('c',64),'ODbL 1.0','© OpenStreetMap contributors',$4,'CRS84','preparation','qualifiee')`, [v0, s0, cle, droits]);
      await pool.query(`INSERT INTO geodata_couches(id,version_id,titre,type_geometrie,nombre_objets) VALUES ($1,$2,$3,$4,1)`, [c0, v0, cle, type]);
      return { version: v0, couche: c0, publier: () => pool.query("UPDATE geodata_versions SET etat='publiee',publiee_le=now() WHERE id=$1", [v0]) };
    };
    const voirie = await nouvelle("F09-9-voirie", DROITS_IMPORT_PERSONNEL);
    await pool.query(`INSERT INTO geodata_objets(couche_id,code,nom,geom) VALUES ($1,'way/1','Rue témoin',
      ST_GeomFromText('LINESTRING(-0.0123456 0.0001,0.00012346 0.0002,0.0100001 0.0003)',4326))`, [voirie.couche]);
    await voirie.publier();
    const ligne = await lire(voirie.couche, voirie.version, "-0.001,-0.001,0.001,0.001");
    assert.equal(ligne.status, 200, JSON.stringify(ligne));
    assert.deepEqual(ligne.objets, [{ code: "way/1", nom: "Rue témoin", geometrie: { type: "LineString", coordinates: [[-0.0123456, 0.0001], [0.0001235, 0.0002], [0.0100001, 0.0003]] }, proprietes: {} }]);
    assert.deepEqual([ligne.licence, ligne.attribution], ["ODbL 1.0", "© OpenStreetMap contributors"]);
    // Bâti : seules les propriétés exposées par la couche sont rendues, telles que la source les écrit (rien converti).
    const bati = await nouvelle("F09-9-bati", DROITS_IMPORT_PERSONNEL, "polygone");
    await pool.query(`UPDATE geodata_couches SET proprietes_exposees = '["code","height","building:levels"]'::jsonb WHERE id = $1`, [bati.couche]);
    await pool.query(`INSERT INTO geodata_objets(couche_id,code,proprietes,geom) VALUES ($1,'way/2',
      '{"height":"12.5","building:levels":"4","building":"yes","addr:street":"Rue témoin"}'::jsonb,
      ST_GeomFromText('POLYGON((0 0,0.0001 0,0.0001 0.0001,0 0.0001,0 0))',4326))`, [bati.couche]);
    await bati.publier();
    const batiLu = await lire(bati.couche, bati.version, "-0.001,-0.001,0.001,0.001");
    assert.equal(batiLu.status, 200, JSON.stringify(batiLu));
    assert.deepEqual(batiLu.objets.map((o: { proprietes: unknown }) => o.proprietes), [{ height: "12.5", "building:levels": "4" }]);
    // Refus non révélés : autre version, couche inconnue, droit « export » ou « consultation » refusé → même 404.
    const sansExport = await nouvelle("F09-9-sans-export", { ...DROITS_IMPORT_PERSONNEL, export: "refuse" });
    await sansExport.publier();
    const sansConsultation = await nouvelle("F09-9-sans-consultation", { ...DROITS_IMPORT_PERSONNEL, consultation: "refuse" });
    await sansConsultation.publier();
    // Source commune inscrite au registre des prix : lue seulement avec « prix-exporter » (compte d'essai sans rôle).
    const clePrix = `f09-9-prix-${randomUUID()}`;
    const prix = await nouvelle("F09-9-prix", DROITS_IMPORT_PERSONNEL, "ligne", clePrix);
    await prix.publier();
    await pool.query(`INSERT INTO geodata_prix_sources(cle,titre,couche,produit,statut,editeur,fiche_geodata,
        licence,empreinte_registre,revue_le,revue_avant)
      VALUES ($1,'Témoin F09.9','officielle','agregat-publie','active','Témoin F09.9',$1,'Témoin F09.9',repeat('d',64),
        (statement_timestamp() AT TIME ZONE 'Europe/Zurich')::date - 1,(statement_timestamp() AT TIME ZONE 'Europe/Zurich')::date + 30)`, [clePrix]);
    const refus = [
      await lire(voirie.couche, "autre-version", "-0.001,-0.001,0.001,0.001"),
      await lire(randomUUID(), voirie.version, "-0.001,-0.001,0.001,0.001"),
      await lire(sansExport.couche, sansExport.version, "-0.001,-0.001,0.001,0.001"),
      await lire(sansConsultation.couche, sansConsultation.version, "-0.001,-0.001,0.001,0.001"),
      await lire(prix.couche, prix.version, "-0.001,-0.001,0.001,0.001"),
    ];
    await pool.query("DELETE FROM geodata_prix_sources WHERE cle = $1", [clePrix]);
    assert.deepEqual(refus.map((r) => r.status), [404, 404, 404, 404, 404]);
    assert.equal(new Set(refus.map((r) => JSON.stringify(r))).size, 1);
    // Au-delà de la borne : 413, aucun objet servi (jamais tronqué en silence).
    const grand = await nouvelle("F09-9-volume", DROITS_IMPORT_PERSONNEL, "point");
    await pool.query(`INSERT INTO geodata_objets(couche_id,code,geom)
      SELECT $1, 'G' || lpad(i::text, 5, '0'), ST_Point(i * 1e-7, 0, 4326) FROM generate_series(1, $2::int) AS i`, [grand.couche, OBJETS_MAX_EMPRISE + 1]);
    await grand.publier();
    const trop = await lire(grand.couche, grand.version, "-0.001,-0.001,0.001,0.001");
    assert.equal(trop.status, 413);
    assert.equal(trop.objets, undefined);
  }) },
  { nom: "T08 — preuves, zéro, ancre, refus, relecture et retrait", executer: pool => contexte(pool, async (appel, { zoneId, saisie, carte, versionId }) => {
    const coucheId=carte.couches[0]!.coucheId;
    const demandePreuves={zoneId,revisionZone:1,carte:carte};
    assert.equal((await appel("/reperes",demandePreuves,true)).status,404);
    const catalogue=await appel("/reperes",demandePreuves);
    assert.equal(catalogue.status,200,JSON.stringify(catalogue));
    assert.equal(catalogue.options.length,100); // illustratif et 99 propositions conformes sur 100 lignes
    assert.ok(!catalogue.options.some((o:any)=>o.preuve.code==="T08-200"));
    // X-172 : la coupe est dite, la recherche (titre ou code, sans joker) atteint la suite.
    assert.deepEqual(catalogue.suite,[coucheId]);
    const trouve=await appel("/reperes",{...demandePreuves,recherche:"t08-200"});
    assert.deepEqual(trouve.options.filter((o:any)=>o.preuve.code).map((o:any)=>o.preuve.code),["T08-200"]);
    assert.deepEqual(trouve.suite,[]);
    assert.deepEqual((await appel("/reperes",{...demandePreuves,recherche:"T08%"})).options.filter((o:any)=>o.preuve.code),[]);
    assert.deepEqual((await appel("/reperes",{...demandePreuves,recherche:"LONGUE"})).suite,[coucheId]);
    assert.equal((await appel("/reperes",{...demandePreuves,recherche:"x".repeat(121)})).status,400);
    const serie=catalogue.options.find((o:any)=>o.preuve.code==="T08-100").preuve;
    assert.equal(serie.valeur,100);
    assert.equal(catalogue.options.filter((o:any)=>o.preuve.code==="T08-100").length,1);
    const cible={coucheId,indicateurId:serie.indicateurId,code:"T08-200"};
    const ambigue={...cible,code:" T08-200 "};
    assert.equal((await appel("/reperes",{...demandePreuves,references:[ambigue]})).status,400);
    const rappel=await appel("/reperes",{...demandePreuves,references:[cible]});
    const derniere=rappel.options.find((o:any)=>o.preuve.code===cible.code);
    assert.deepEqual(derniere.preuve,{...serie,code:cible.code,valeur:200});
    const selection=catalogue.options.filter((o:any)=>o.preuve.titre!=="Longue série");
    assert.deepEqual(selection.map((o: any)=>o.preuve.statut).sort(),["calcule","estime","illustratif","mesure"]);
    const annotations=[...selection,derniere].map(({preuve}: {preuve: any})=>({
      id:randomUUID(),coucheId,texte:preuve.titre??"T08",position:preuve.position??catalogue.ancre,
      repere:{format:"repere/1",crs:"OGC:CRS84",versionId,couleur:"#123456",trait:"continu",taille:20,epaisseur:2,angle:0,preuve}
    }));
    const mesure=annotations.find((a: any)=>a.repere.preuve.statut==="mesure");
    assert.ok(mesure);
    assert.equal(mesure.repere.preuve.valeur,0);
    const note=await appel("",{...saisie,annotations});
    assert.equal(note.status,200,JSON.stringify(note));
    assert.deepEqual((await appel("/"+note.id+"/1")).annotations,annotations);
    assert.deepEqual((await appel("/"+note.id+"/publier",{attendue:1})).annotations,annotations);
    const faux=structuredClone(mesure);
    faux.repere.preuve.valeur=7;
    assert.equal((await appel("",{...saisie,annotations:[faux]})).status,404);
    faux.repere.preuve=null;faux.position=[45,45];
    assert.equal((await appel("",{...saisie,annotations:[faux]})).status,404);
    await pool.query("UPDATE geodata_versions SET etat='retiree',motif_retrait='T08' WHERE id=$1", [versionId]);
    assert.equal((await appel("/"+note.id+"/2")).status,404);
  }, false, true) },
  { nom: "L08 — pièce justificative retirée : sa preuve n'est plus proposée, relue, publiée, exportée ni citée ; les autres restent", executer: pool => contexte(pool, async (appel, { auteur, zoneId, saisie, carte, versionId, piece }) => {
    const coucheId=carte.couches[0]!.coucheId;
    const demande={zoneId,revisionZone:1,carte};
    const lire=async(references?:unknown[])=>{
      const r=await appel("/reperes",{...demande,...(references?{references}:{})});
      assert.equal(r.status,200,JSON.stringify(r));
      return r.options as any[];
    };
    const statuts=(options:any[])=>options.filter(o=>o.preuve.titre!=="Longue série").map(o=>o.preuve.statut).sort();
    const avant=await lire();
    assert.deepEqual(statuts(avant),["calcule","estime","illustratif","mesure"]);
    const option=(statut:string)=>avant.find(o=>o.preuve.statut===statut&&o.preuve.titre!=="Longue série");
    const annotation=(statut:string)=>({id:randomUUID(),coucheId,texte:statut,position:option(statut).preuve.position??[0.005,0.005],
      repere:{format:"repere/1",crs:"OGC:CRS84",versionId,couleur:"#123456",trait:"continu",taille:20,epaisseur:2,angle:0,preuve:option(statut).preuve}});
    const publier=async(...lesquels:string[])=>{
      const r=await appel("",{...saisie,annotations:lesquels.map(annotation)});
      assert.equal(r.status,200,JSON.stringify(r));
      assert.equal((await appel(`/${r.id}/publier`,{attendue:1})).status,200);
      return r.id as string;
    };
    const touche=await publier("mesure","estime"),voisin=await publier("estime","calcule");
    const brouillon=await appel("",{...saisie,annotations:[annotation("mesure")]});
    assert.equal(brouillon.status,200,JSON.stringify(brouillon));
    const {publies}=await appel(`/publies?zoneId=${zoneId}`);
    const citer=(id:string)=>[{format:"studio05-recit/2",id:"c-"+randomUUID(),titre:"",legende:"",mode:"Territorial / SIG",vue:"Plan 2D",
      reference:{genre:"diagramme",diagramme:ReferenceDiagrammeEtudeSchema.parse(publies.find((x:any)=>x.reference.id===id).reference)}}] as CarteRecit[];
    const figer=async(id:string)=>{
      const c=await pool.connect();
      try{await c.query("BEGIN");return (await confirmerRecit05(c,auteur,randomUUID(),citer(id))).map(r=>r.motif);}
      finally{await c.query("ROLLBACK");c.release();}
    };
    const etat=async(id:string)=>[(await appel(`/${id}/2`)).status,await diagrammesCitesLisibles(pool,auteur,citer(id)),await figer(id)];
    const reference={coucheId,indicateurId:option("mesure").preuve.indicateurId,code:option("mesure").preuve.code};
    const intacts=async()=>{
      assert.deepEqual(await etat(touche),[200,true,[]]);
      assert.deepEqual(statuts(await lire([reference])),["calcule","estime","illustratif","mesure"]);
    };
    const refuses=async()=>{
      assert.deepEqual(statuts(await lire()),["calcule","estime","illustratif"]);
      assert.deepEqual(statuts(await lire([reference])),["calcule","estime","illustratif"]);
      assert.equal((await appel("",{...saisie,annotations:[annotation("mesure")]})).status,404);
      assert.equal((await appel(`/${brouillon.id}/1`)).status,404);
      assert.equal((await appel(`/${brouillon.id}/publier`,{attendue:1})).status,404);
      assert.deepEqual(await etat(touche),[404,false,["indisponible"]]);
      // Un autre repère de la même version, sans cette pièce, reste disponible partout.
      assert.deepEqual(await etat(voisin),[200,true,[]]);
      assert.equal((await appel("",{...saisie,annotations:[annotation("estime"),annotation("illustratif")]})).status,200);
    };
    await intacts();
    // La version reste publiée, ses droits et la zone ne changent pas : seule la pièce est retirée.
    await pool.query("UPDATE geodata_fichiers SET retire_le=now() WHERE chemin=$1",[piece]);
    await refuses();
    await pool.query("UPDATE geodata_fichiers SET retire_le=NULL WHERE chemin=$1",[piece]);
    await intacts();
    // D'autres octets au même chemin ne sont pas la pièce déclarée.
    await pool.query("UPDATE geodata_fichiers SET empreinte=$2 WHERE chemin=$1",[piece,"b".repeat(64)]);
    await refuses();
    await pool.query("UPDATE geodata_fichiers SET empreinte=$2 WHERE chemin=$1",[piece,EMPREINTE_PIECE]);
    // Le gel retient la pièce jusqu'à la fin de sa transaction ; la simple lecture ne la retient pas.
    const gel=await pool.connect();
    try{
      await gel.query("BEGIN");
      assert.deepEqual(await confirmerRecit05(gel,auteur,randomUUID(),citer(touche)),[]);
      const libres=async()=>(await pool.query("SELECT chemin FROM geodata_fichiers WHERE chemin=$1 FOR UPDATE SKIP LOCKED",[piece])).rowCount;
      assert.equal(await libres(),0);
      await gel.query("ROLLBACK");
      await gel.query("BEGIN");
      assert.equal(await diagrammesCitesLisibles(gel,auteur,citer(touche)),true);
      assert.equal(await libres(),1);
    }finally{await gel.query("ROLLBACK");gel.release();}
  }, false, "piece") },
  { nom: "X-171 — la fiche de source déclare le statut, le chargement l'inscrit, la vue le propose", executer: pool => contexte(pool, async (appel, { zoneId, carte }) => {
    const cle="x171-"+randomUUID();
    const lu=validerGeoJSON({type:"FeatureCollection",features:[{type:"Feature",properties:{code:"P1",h:12.5,n:3},geometry:{type:"Point",coordinates:[0.004,0.004]}}]});
    assert.ok(lu.ok);
    const client=await pool.connect();
    const indicateur=(titre:string,propriete:string,suite:object={})=>({propriete,titre,unite:"m",periode:null,denominateur:null,description:"",motifSiAbsente:"non-evaluee" as const,...suite});
    const ecrire=(indicateurs:any[])=>ecrireVersion(client,{
      source:{cle,titre:"Relevé synthétique",producteur:"T",theme:"T",couverture:"T",description:""},espaceId:null,
      version:{libelle:"v1",empreinte:createHash("sha256").update(cle).digest("hex"),fichierNom:"t.geojson",fichierTaille:1,urlSource:null,recupereLe:null,periode:null,
        licence:"T",attribution:"T",droits:DROITS_IMPORT_PERSONNEL,crsSource:"CRS84",precision:null,transformations:[],controles:{ok:true},synthetique:true},
      couche:{titre:"Points",description:"",niveau:"T",champCode:"code",champNom:null,proprietesExposees:[],styleDefaut:{mode:"simple",couleur:"#123456"}},
      objets:lu.objets,indicateurs,superficie:false,preparePar:null});
    let e:Awaited<ReturnType<typeof ecrireVersion>>;
    try{
      await client.query("BEGIN");
      await assert.rejects(()=>ecrire([indicateur("Faux","h",{annotation:{statut:"calcule",versionMethode:"v1"}})]),/Statut de l'indicateur/);
      assert.equal((await client.query("SELECT 1 FROM geodata_sources WHERE cle=$1",[cle])).rows.length,0);
      e=await ecrire([indicateur("Sans statut","n"),indicateur("Hauteur","h",{annotation:{statut:"mesure",versionMethode:"releve-1"}})]);
      await client.query("UPDATE geodata_versions SET etat='publiee',publiee_le=clock_timestamp() WHERE id=$1",[e.versionId]);
      await client.query("COMMIT");
    }catch(err){await client.query("ROLLBACK");throw err;}
    finally{client.release();}
    const {rows:[v]}=await pool.query("SELECT controles FROM geodata_versions WHERE id=$1",[e.versionId]);
    assert.deepEqual(v.controles,{ok:true,annotations:{[e.indicateurs[1]!]:{statut:"mesure",versionMethode:"releve-1"}}});
    const r=await appel("/reperes",{zoneId,revisionZone:1,carte:{...carte,couches:[{coucheId:e.coucheId,versionId:e.versionId,visible:true,opacite:1,filtre:null,style:{mode:"simple",couleur:"#123456"}}]}});
    assert.equal(r.status,200,JSON.stringify(r));
    assert.deepEqual(r.options.map((o:any)=>[o.preuve.statut,o.preuve.titre,o.preuve.valeur]),[["illustratif",undefined,undefined],["mesure","Hauteur",12.5]]);
  }) },
  { nom: "référence d'étude GDE-L12b-0 : publiée relue, brouillon, empreinte, zone, autre auteur, preuve illisible, feuille, droit retiré", executer: pool => contexte(pool, async (appel, { auteur, espace, zoneId, saisie, carte, versionId }) => {
    const brouillon = await appel("", saisie);
    assert.equal(brouillon.status, 200, JSON.stringify(brouillon));
    const id = brouillon.id as string;
    assert.deepEqual((await appel(`/publies?zoneId=${zoneId}`)).publies, []);
    const { rows: [ligne] } = await pool.query("SELECT definition FROM geodata_diagrammes WHERE id=$1 AND revision=1", [id]);
    const refBrouillon = { format: FORMAT_DIAGRAMME, id, revision: 1, zone: { id: zoneId, revision: 1 }, empreinte: empreinteDiagramme(ligne.definition) };
    const relire = (ref: unknown, autre = false) => appel("/relecture", ref, autre);
    assert.deepEqual(await relire(refBrouillon), { status: 200, etat: "indisponible", motif: "non_publie" });

    assert.equal((await appel(`/${id}/publier`, { attendue: 1 })).status, 200);
    const { publies } = await appel(`/publies?zoneId=${zoneId}`);
    assert.equal(publies.length, 1);
    assert.equal(publies[0].nom, saisie.nom);
    // Le contrat Studio (domain-model) accepte telle quelle la référence produite par GeoData.
    const ref = ReferenceDiagrammeEtudeSchema.parse(publies[0].reference);
    assert.deepEqual([ref.id, ref.revision, ref.zone], [id, 2, { id: zoneId, revision: 1 }]);
    const lue = await relire(ref);
    assert.equal(lue.status, 200, JSON.stringify(lue));
    assert.equal(lue.etat, "disponible");
    assert.deepEqual(lue.reference, ref);
    assert.deepEqual([lue.diagramme.id, lue.diagramme.revision, lue.diagramme.etat], [id, 2, "publie"]);
    // L'empreinte est stable d'une lecture à l'autre (jsonb réordonne les clés, la forme canonique non).
    assert.deepEqual((await appel(`/publies?zoneId=${zoneId}`)).publies[0].reference, ref);

    // D1 : un autre compte ne lit rien et n'apprend pas l'existence de la révision.
    assert.deepEqual(await relire(ref, true), { status: 200, etat: "indisponible", motif: "absent" });
    assert.equal((await appel(`/publies?zoneId=${zoneId}`, undefined, true)).status, 404);
    assert.equal((await relire({ ...ref, empreinte: "0".repeat(64) })).motif, "empreinte_divergente");
    assert.equal((await relire({ ...ref, zone: { id: zoneId, revision: 2 } })).motif, "zone_divergente");
    assert.equal((await relire({ ...ref, revision: 9 })).motif, "absent");
    for (const invalide of [{ ...ref, projet: "p" }, { ...ref, empreinte: "x" }, { ...ref, format: "geospatial-diagram-reference/1" }])
      assert.equal((await relire(invalide)).status, 400);

    // Migration 0183 : un renommage (révision sans contour changé) ne retire rien ; un contour changé, si.
    await pool.query("UPDATE geodata_zones SET revision=revision+1, nom='Zone renommée' WHERE id=$1", [zoneId]);
    assert.equal((await relire(ref)).etat, "disponible", "renommée : toujours lisible");
    await pool.query("UPDATE geodata_zones SET revision=revision+1, geom=ST_Translate(geom,0.0001,0) WHERE id=$1", [zoneId]);
    assert.equal((await relire(ref)).motif, "actualisation_requise");
    await pool.query("UPDATE geodata_zones SET revision=revision-2, geom=ST_Translate(geom,-0.0001,0) WHERE id=$1", [zoneId]);
    assert.equal((await relire(ref)).etat, "disponible");

    // Suite P3 de #879 : une révision publiée dont la définition ne se relit plus est « preuve_alteree », sans contenu.
    const illisible = randomUUID();
    await pool.query(`INSERT INTO geodata_diagrammes(espace_id,auteur_id,id,revision,zone_id,nom,etat,definition,traces)
      VALUES ($1,$2,$3,1,$4,'Illisible','publie',$5,'[{"type":"contour","visible":true,"opacite":1},{"type":"sommets","visible":true,"opacite":1}]'::jsonb)`,
      [espace, auteur, illisible, zoneId, JSON.stringify({ id: illisible, revision: 1, format: FORMAT_DIAGRAMME, demande: { zone: { zoneId } } })]);
    const refIllisible = { ...ref, id: illisible, revision: 1 };
    assert.deepEqual(await relire(refIllisible), { status: 200, etat: "indisponible", motif: "preuve_alteree" });
    assert.deepEqual(await relire(refIllisible, true), { status: 200, etat: "indisponible", motif: "absent" });
    // La liste ne l'omet plus en silence : elle la compte, sans nom ni identifiant.
    const avecIllisible = await appel(`/publies?zoneId=${zoneId}`);
    assert.deepEqual(avecIllisible.publies, [publies[0]]);
    assert.equal(avecIllisible.suite, false);
    assert.deepEqual(avecIllisible.indisponibles, { nombre: 1, motif: "preuve_alteree" });
    assert.equal(JSON.stringify(avecIllisible).includes(illisible), false);
    assert.equal(JSON.stringify(avecIllisible).includes("Illisible"), false);

    // Une page de plan publiée dont le repère de zone devient indisponible est relue « feuille_indisponible ».
    const feuille = { gabarit: "situation", version: "1", orientation: "portrait", legende: "dessous", terrain: null };
    const page = await appel("", { ...saisie, nom: "Page", carte: { ...carte, couches: [{ ...carte.couches[0], visible: true }] }, feuille });
    assert.equal(page.status, 200, JSON.stringify(page));
    assert.equal((await appel(`/${page.id}/publier`, { attendue: 1 })).status, 200);
    const refPage = (await appel(`/publies?zoneId=${zoneId}`)).publies.find((x: any) => x.reference.id === page.id)?.reference;
    assert.ok(refPage);
    assert.equal((await relire(refPage)).etat, "disponible");
    await pool.query("UPDATE geodata_zones SET geometrie_reparee=true WHERE id=$1", [zoneId]);
    const sansRepere = await relire(refPage);
    assert.deepEqual([sansRepere.status, sansRepere.etat, sansRepere.motif, sansRepere.diagramme], [200, "indisponible", "feuille_indisponible", undefined]);
    await pool.query("UPDATE geodata_zones SET geometrie_reparee=false WHERE id=$1", [zoneId]);
    assert.equal((await relire(refPage)).etat, "disponible");

    await pool.query("UPDATE geodata_versions SET etat='retiree',motif_retrait='T03' WHERE id=$1", [versionId]);
    const retiree = await relire(ref);
    assert.deepEqual([retiree.status, retiree.etat, retiree.motif, retiree.diagramme], [200, "indisponible", "indisponible", undefined]);

    // Au-delà de MAX_PUBLIES révisions publiées, la liste bornée le dit (`suite`) au lieu de tronquer en silence.
    await pool.query(`INSERT INTO geodata_diagrammes(espace_id,auteur_id,id,revision,zone_id,nom,etat,definition,traces)
      SELECT $1,$2,'masse-'||g,1,$3,'Masse','publie',
        jsonb_build_object('id','masse-'||g,'revision',1,'format',$4::text,'demande',jsonb_build_object('zone',jsonb_build_object('zoneId',$3::text))),
        '[{"type":"contour","visible":true,"opacite":1},{"type":"sommets","visible":true,"opacite":1}]'::jsonb
        FROM generate_series(1,$5::int) g`, [espace, auteur, zoneId, FORMAT_DIAGRAMME, MAX_PUBLIES]);
    const bornee = await appel(`/publies?zoneId=${zoneId}`);
    assert.equal(bornee.suite, true);
    assert.deepEqual([bornee.publies.length, bornee.indisponibles], [0, { nombre: MAX_PUBLIES, motif: "preuve_alteree" }]);
  }) },
  { nom: "GDE-L12c : diagramme cité par une publication Studio 05, revérifié pour son auteur sans calcul (QA-28)", executer: pool => contexte(pool, async (appel, { auteur, zoneId, saisie, versionId }) => {
    const brouillon = await appel("", saisie);
    assert.equal(brouillon.status, 200, JSON.stringify(brouillon));
    assert.equal((await appel(`/${brouillon.id}/publier`, { attendue: 1 })).status, 200);
    const ref = ReferenceDiagrammeEtudeSchema.parse((await appel(`/publies?zoneId=${zoneId}`)).publies[0].reference);
    const carte = (reference: unknown) => ({ format: "studio05-recit/2", id: "c-" + randomUUID(), titre: "", legende: "",
      mode: "Territorial / SIG", vue: "Plan 2D", reference }) as CarteRecit;
    const cite = (r: typeof ref) => [carte({ genre: "diagramme", diagramme: r })];
    const lisible = (cartes: CarteRecit[], compte = auteur) => diagrammesCitesLisibles(pool, compte, cartes);
    assert.equal(await lisible(cite(ref)), true);
    // Sans diagramme cité : lisible sans requête, même pour un compte sans espace GeoData.
    assert.equal(await lisible([carte({ genre: "situation", zone: { id: zoneId, revision: 1 } })], randomUUID()), true);
    // Autre auteur, autre empreinte, autre révision de zone, révision absente : plus lisible.
    assert.equal(await lisible(cite(ref), randomUUID()), false);
    assert.equal(await lisible(cite({ ...ref, empreinte: "0".repeat(64) })), false);
    assert.equal(await lisible(cite({ ...ref, zone: { ...ref.zone, revision: 2 } })), false);
    assert.equal(await lisible(cite({ ...ref, revision: 9 })), false);
    // R1-063 : la zone est renommée, sa forme ne change pas (la révision monte) : la citation reste lisible.
    await pool.query("UPDATE geodata_zones SET nom='Zone renommée',revision=revision+1 WHERE id=$1", [zoneId]);
    assert.equal(await lisible(cite(ref)), true);
    // Une révision que la zone n'a pas encore atteinte n'est jamais admise.
    assert.equal(await lisible(cite({ ...ref, zone: { ...ref.zone, revision: 3 } })), false);
    // Sa forme change : plus lisible, même après un nouveau renommage ; elle revient : lisible de nouveau.
    const bouger = (dx: number, pas: number) => pool.query("UPDATE geodata_zones SET geom=ST_Translate(geom,$2,0),revision=revision+$3 WHERE id=$1", [zoneId, dx, pas]);
    const { rows: [avant] } = await pool.query("SELECT geom::text AS g FROM geodata_zones WHERE id=$1", [zoneId]);
    await bouger(0.001, 1);
    assert.equal(await lisible(cite(ref)), false);
    await pool.query("UPDATE geodata_zones SET nom='Encore renommée',revision=revision+1 WHERE id=$1", [zoneId]);
    assert.equal(await lisible(cite(ref)), false);
    await pool.query("UPDATE geodata_zones SET geom=$2::geometry,revision=1 WHERE id=$1", [zoneId, avant!.g]);
    assert.equal(await lisible(cite(ref)), true);
    // Archivée : plus lisible.
    await pool.query("UPDATE geodata_zones SET etat='archivee' WHERE id=$1", [zoneId]);
    assert.equal(await lisible(cite(ref)), false);
    await pool.query("UPDATE geodata_zones SET etat='active' WHERE id=$1", [zoneId]);
    assert.equal(await lisible(cite(ref)), true);
    // La version de la couche est retirée : la source n'est plus lisible, sans calcul.
    await pool.query("UPDATE geodata_versions SET etat='retiree',motif_retrait='T03' WHERE id=$1", [versionId]);
    assert.equal(await lisible(cite(ref)), false);
  }) },
];

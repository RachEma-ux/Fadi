/**
 * GDE-L04 (T07) : gabarits de plan, preuve du calcul L02 relue par le serveur, topographie et COG du terrain.
 * API réelle sur un port local éphémère, identité injectée à la frontière d'authentification ; jeux strictement
 * synthétiques. Les versions publiées et le terrain synthétique restent dans la base jetable (immuables) ; les comptes
 * de témoin et leurs diagrammes sont retirés en fin de témoin. Le terrain exige GDAL (installé dans le job DB-3).
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { channel } from "node:diagnostics_channel";
import { once } from "node:events";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rename, rm, stat, truncate, utimes, writeFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import express from "express";
import { fromFile } from "geotiff";
import type { Pool } from "pg";
import { COMPOSITION_INITIALE, DROITS_IMPORT_PERSONNEL, lireDroits, projeterLaea, validerDeclarationTerrain, verifierUsage } from "@parcours/geodata-model";
import { lireConteneurGlb } from "@parcours/sandbox-planche-model";
import { transaction, VERSION_CONSULTABLE } from "../lib/geodata/acces.js";
import { decouperGDE, METHODE_GDE, spatialGDE } from "../lib/geodata/decoupage-gde.js";
import { projectionLocale } from "../lib/geodata/perimetre-gde.js";
import { ecrireFixture, ETIQUETTE_TEST, ficheSynthetique } from "../lib/geodata/terrain/fixtures-synthetiques.js";
import { importerTerrain } from "../lib/geodata/terrain/import.js";
import { controlerQualite, deciderRevue, traiterVersion } from "../lib/geodata/terrain/traitement.js";
import { publierVersion, sourcePubliee } from "../lib/geodata/terrain/services.js";
import { empreinteFichier, StockageTerrain } from "../lib/geodata/terrain/stockage.js";
import { etatsDeVersions } from "./geodata/cartes.js";
import { CalculCogRequis, controlerCog, preparerCog } from "./geodata/cog-diagramme.js";
import { diagrammesRouter, transactionDiagramme } from "./geodata/diagrammes.js";
import { exportsDiagrammeRouter } from "./geodata/exports-diagramme.js";
import { terrainRouter } from "./geodata/terrain.js";

type Scenario = { nom: string; executer: (pool: Pool) => Promise<void> };
type Reponse = { status: number } & Record<string, any>;
export type Appel = (chemin?: string, corps?: unknown, autre?: boolean) => Promise<Reponse>;
export type Jeu = {
  a: string; espace: string; zoneId: string; versionId: string; coucheId: string; autre: string; port: number;
  carte: Record<string, any>; plan: Record<string, any>; superposition: Record<string, any>; feuille: Record<string, any>;
  /** Superposition à trois couches analytiques (deux restent visibles) et couche de substitution (L09-R3). */
  analytique: Record<string, any>; troisieme: string; remplacement: string;
};

export async function contexte(pool: Pool, verifier: (appel: Appel, jeu: Jeu) => Promise<void>, droits: Record<string, string> = DROITS_IMPORT_PERSONNEL) {
  const a = randomUUID(), b = randomUUID(), zoneId = randomUUID(), espace = randomUUID();
  const serveur = express().use(express.json()).use((req, _res, next) => {
    (req as unknown as { user: { id: string } }).user = { id: req.get("X-Temoin") === "b" ? b : a }; next();
  }).use(exportsDiagrammeRouter).use(diagrammesRouter).use(terrainRouter).listen(0, "127.0.0.1");
  await once(serveur, "listening");
  const port = (serveur.address() as AddressInfo).port;
  const appel: Appel = async (chemin = "", corps, autre = false) => {
    const r = await fetch(`http://127.0.0.1:${port}/diagrammes${chemin}`, {
      method: corps ? "POST" : "GET", headers: { "Content-Type": "application/json", "X-Temoin": autre ? "b" : "a" },
      ...(corps ? { body: JSON.stringify(corps) } : {}),
    });
    return { status: r.status, ...(await r.json() as Record<string, unknown>) };
  };
  try {
    for (const id of [a, b]) await pool.query("INSERT INTO users(id,email,password_hash) VALUES ($1,$2,'inactif')", [id, `${id}@example.invalid`]);
    await pool.query("INSERT INTO geodata_espaces(id,proprietaire_id) VALUES ($1,$2)", [espace, a]);
    await pool.query(`INSERT INTO geodata_zones(id,espace_id,nature,nom,provenance,geom)
      VALUES ($1,$2,'zone','T03','dessin',ST_MakeEnvelope(0,0,0.01,0.01,4326))`, [zoneId, espace]);
    const coucheId = randomUUID(), versionId = randomUUID(), source = randomUUID(), autre = randomUUID();
    await pool.query(`INSERT INTO geodata_sources(id,cle,titre,producteur,theme,couverture)
      VALUES ($1,$1,'T03','T03','T03','T03')`, [source]);
    await pool.query(`INSERT INTO geodata_versions(id,source_id,libelle,empreinte,licence,attribution,droits,crs_source,etat,qualification)
      VALUES ($1,$2,'T03',repeat('a',64),'T03','T03',$3,'CRS84','preparation','qualifiee')`, [versionId, source, droits]);
    await pool.query(`INSERT INTO geodata_couches(id,version_id,titre,type_geometrie,nombre_objets)
      VALUES ($1,$2,'T03','polygone',1),($3,$2,'T03 B','polygone',1)`, [coucheId, versionId, autre]);
    await pool.query(`INSERT INTO geodata_objets(couche_id,code,geom) VALUES
      ($1,'T03',ST_MakeEnvelope(0.001,0.001,0.005,0.005,4326)),($2,'T03 B',ST_MakeEnvelope(0.003,0.003,0.007,0.007,4326))`, [coucheId, autre]);
    // Trois couches analytiques pour garder deux couches visibles, plus un témoin de substitution.
    const troisieme = randomUUID(), remplacement = randomUUID();
    for (const id of [troisieme, remplacement]) {
      await pool.query(`INSERT INTO geodata_couches(id,version_id,titre,type_geometrie,nombre_objets)
        VALUES ($1,$2,'T07 témoin','polygone',1)`, [id, versionId]);
      await pool.query("INSERT INTO geodata_objets(couche_id,code,geom) VALUES ($1,'T07',ST_MakeEnvelope(0.002,0.002,0.006,0.006,4326))", [id]);
    }
    await pool.query("UPDATE geodata_versions SET etat='publiee',publiee_le=now() WHERE id=$1", [versionId]);
    const carte = { ...COMPOSITION_INITIALE, couches: [{ coucheId, versionId, style: { mode: "categories" }, visible: false, opacite: 1, filtre: null }] };
    const saisie = { zoneId, revisionZone: 1, nom: "Témoin synthétique", mode: "cercle", carte,
      traces: ["contour", "sommets"].map(type => ({ type, visible: true, opacite: 1 })) };
    const feuille = { gabarit: "situation", version: "1", orientation: "portrait", legende: "dessous", terrain: null };
    const plan = { ...saisie, carte: { ...carte, couches: [{ ...carte.couches[0], visible: true }] }, feuille };
    const superposition = { ...plan, feuille: { ...feuille, gabarit: "superposition" },
      carte: { ...carte, couches: [...plan.carte.couches, { ...plan.carte.couches[0], coucheId: autre }] } };
    const analytique = { ...superposition, carte: { ...carte, couches: [
      ...superposition.carte.couches, { ...plan.carte.couches[0], coucheId: troisieme },
    ] } };
    await verifier(appel, { a, espace, zoneId, versionId, coucheId, autre, port, carte, plan, superposition, feuille,
      analytique, troisieme, remplacement });
  } finally {
    serveur.close();
    await pool.query("DELETE FROM geodata_cartes WHERE proprietaire_id=ANY($1::text[])", [[a, b]]);
    await pool.query("DELETE FROM users WHERE id=ANY($1::text[])", [[a, b]]);
  }
}

/** Calcul L02 réel de la Superposition (deux couches), tel que l'interface l'applique avant l'enregistrement. */
export async function definitionSuperposition(pool: Pool, j: Jeu) {
  const carteId = randomUUID();
  await pool.query(`INSERT INTO geodata_cartes(id,espace_id,proprietaire_id,nom,composition)
    VALUES($1,$2,$3,'T07',$4)`, [carteId, j.espace, j.a, j.analytique.carte]);
  const definition: Record<string, any> = {
    format: "geospatial-diagram/1", id: randomUUID(), revision: 1, gabarit: { id: "superposition", version: "1" },
    demande: { format: "geospatial-diagram-reference/1", methode: METHODE_GDE,
      zone: { zoneId: j.zoneId, revision: 1, crsSource: "OGC:CRS84" }, composition: { carteId, revision: 1 } },
    sources: [j.coucheId, j.autre, j.troisieme].map(coucheId => ({ coucheId, versionId: j.versionId, empreinte: "a".repeat(64),
      analytique: true, spatial: spatialGDE("CRS84") })),
    decoupage: { mode: "zone", tolerance: 0, unite: "m" }, disponibilite: { etat: "disponible" }, resultats: [],
    presentation: { carte: j.analytique.carte, legende: [], masque: null, projection: "orthographique", espacementM: 0, annotations: [] },
  };
  const { reference } = await transaction(db => decouperGDE(db, {
    espaceId: j.espace, cloisonId: j.a,
    versionsPubliees: async ids => {
      const etats = await etatsDeVersions(j.espace, ids, db);
      return ids.every(id => etats.get(id)?.etat === "publiee");
    },
  }, definition as never, false, () => false));
  definition["resultats"] = [reference];
  return { carteId, definition, reference };
}

export const scenariosGabarits: Scenario[] = [
  { nom: "T11 — GLB du résultat L02 épinglé, pose graphique et refus de remise après retrait", executer: pool => contexte(pool, async (appel, j) => {
    const { definition, reference } = await definitionSuperposition(pool, j);
    const plan = await appel("", { ...j.analytique, definition });
    assert.equal(plan.status, 200, JSON.stringify(plan));
    const chemin = `/${plan.id}/1`;
    const lecture = await appel(chemin + "/axonometrie");
    assert.equal(lecture.status, 200);
    assert.equal(lecture.etat, "disponible", JSON.stringify(lecture));
    assert.equal((await appel(chemin + "/axonometrie", undefined, true)).status, 404);
    assert.deepEqual(lecture.geometries.couches.map((c: Record<string, any>) => c.repere.axes), Array.from({ length: 3 }, () => ["E", "N", "Z"]));
    // STU-064 : le centre transmis pose un repère au même endroit que la projection de PostGIS, au dixième de millimètre.
    const point: [number, number] = [lecture.geometries.centre[0] + 0.003, lecture.geometries.centre[1] - 0.002];
    const { rows: [attendu] } = await pool.query("SELECT ST_X(p) AS x,ST_Y(p) AS y FROM ST_Transform(ST_SetSRID(ST_MakePoint($1,$2),4326),$3::text) p",
      [...point, projectionLocale(lecture.geometries.centre[0], lecture.geometries.centre[1])]);
    projeterLaea(point, lecture.geometries.centre).forEach((v, i) => assert(Math.abs(v - [attendu.x, attendu.y][i]) < 1e-4));
    assert(lecture.geometries.couches.every((c: Record<string, any>) =>
      c.elevation.mode === "planimetrique" && c.resultatLocal.empreinte === reference.empreinte));

    const assembled = await appel(chemin + "/exports", { format: "glb", espacementM: 0 });
    const eclate = await appel(chemin + "/exports", { format: "glb", espacementM: 1.25 });
    for (const recu of [assembled, eclate]) {
      assert.equal(recu.status, 201);
      assert.equal(recu.etat, "autorise", JSON.stringify(recu));
      assert.match(recu.nomFichier, /\.glb$/);
    }
    const fichier = (recu: Reponse, autre = false) => fetch(
      `http://127.0.0.1:${j.port}${String(recu.fichier).replace("/geodata/api", "")}`,
      { headers: { "X-Temoin": autre ? "b" : "a" } },
    );
    assert.equal((await fichier(eclate, true)).status, 404);
    const octets = async (recu: Reponse) => {
      const r = await fichier(recu);
      assert.equal(r.status, 200);
      assert.equal(r.headers.get("content-type"), "model/gltf-binary");
      return new Uint8Array(await r.arrayBuffer());
    };
    const initial = lireConteneurGlb(await octets(assembled));
    const pose = lireConteneurGlb(await octets(eclate));
    assert.deepEqual(initial.bin, pose.bin);
    const calques = (pose.json as { nodes: {
      translation?: number[]; extras: { coucheId?: string; rang?: number; altitude?: { etat: string } };
    }[] }).nodes.filter(n => n.extras.rang !== undefined);
    assert.deepEqual(calques.map(n => n.extras.coucheId), [j.coucheId, j.autre, j.troisieme]);
    assert.deepEqual(calques.map(n => n.translation?.[2]), [0, 1.25, 2.5]);
    assert(calques.every(n => n.extras.altitude?.etat === "non évaluée"));

    // Instantané synthétique dont la référence ne correspond plus au calcul L02.
    // Les descripteurs valides et toutes les protections d'immuabilité restent en place.
    const incomplet = structuredClone(plan.definition);
    incomplet.id = randomUUID();
    incomplet.resultats[0].empreinte = "0".repeat(64);
    await pool.query(`INSERT INTO geodata_diagrammes
      (espace_id,auteur_id,id,revision,zone_id,nom,etat,definition,traces,feuille)
      SELECT espace_id,auteur_id,$1,revision,zone_id,nom,etat,$2,traces,feuille
      FROM geodata_diagrammes WHERE espace_id=$3 AND auteur_id=$4 AND id=$5 AND revision=1`,
    [incomplet.id, incomplet, j.espace, j.a, plan.id]);
    const cheminIncomplet = `/${incomplet.id}/1`;
    for (const [suffixe, corps] of [["/axonometrie", undefined], ["/exports", { format: "glb", espacementM: 0 }],
      ["/exports", { format: "svg" }], ["/exports", { format: "pdf" }], ["/exports", { format: "dxf" }]] as const) {
      const refus = await appel(cheminIncomplet + suffixe, corps);
      assert.deepEqual([refus.status, refus.error, refus.motif], [422, "resultat_indisponible", "preuve_alteree"]);
    }
    const ticket = randomUUID();
    const tickets = await pool.query("SELECT id FROM geodata_exports_diagramme WHERE diagramme_id=$1", [incomplet.id]);
    assert.equal(tickets.rowCount, 0);
    await pool.query(`INSERT INTO geodata_exports_diagramme
      (id,espace_id,demandeur_id,diagramme_id,diagramme_revision,format,etat,empreinte,cree_le,expire_le,espacement_m)
      VALUES ($1,$2,$3,$4,1,'glb','autorise',$5,now(),now()+interval '1 day',0)`,
    [ticket, j.espace, j.a, incomplet.id, "a".repeat(64)]);
    const preuveAlteree = await appel(`/exports/${ticket}/fichier`);
    assert.deepEqual([preuveAlteree.status, preuveAlteree.error, preuveAlteree.motif], [409, "relancer", "preuve_alteree"]);

    const nouvelleEdition = randomUUID();
    await pool.query(`INSERT INTO geodata_versions
      (id,source_id,libelle,empreinte,licence,attribution,droits,crs_source,etat,qualification)
      SELECT $1,source_id,'T11 seconde édition',$2,licence,attribution,droits,crs_source,'preparation',qualification
      FROM geodata_versions WHERE id=$3`, [nouvelleEdition, "b".repeat(64), j.versionId]);
    const nouveauCalque = randomUUID();
    await pool.query(`INSERT INTO geodata_couches(id,version_id,titre,type_geometrie,nombre_objets)
      VALUES ($1,$2,'T11 seconde édition','polygone',1)`, [nouveauCalque, nouvelleEdition]);
    await pool.query("INSERT INTO geodata_objets(couche_id,code,geom) VALUES ($1,'T11',ST_MakeEnvelope(0.001,0.001,0.005,0.005,4326))",
      [nouveauCalque]);
    await pool.query(`UPDATE geodata_versions n SET etat='publiee', publiee_le=greatest(n.preparee_le,v.publiee_le)+interval '1 second'
      FROM geodata_versions v WHERE n.id=$1 AND v.id=$2`, [nouvelleEdition, j.versionId]);
    const edition = await appel(chemin + "/axonometrie");
    assert.deepEqual([edition.status, edition.error, edition.cause], [409, "actualisation_requise", "couche"]);
    const editionRemise = await fichier(eclate);
    assert.equal(editionRemise.status, 409);
    assert.equal((await editionRemise.json() as { error: string }).error, "relancer");
    await pool.query("UPDATE geodata_versions SET etat='retiree',retiree_le=now(),motif_retrait='T11 retrait' WHERE id=$1", [nouvelleEdition]);
    assert.deepEqual(lireConteneurGlb(await octets(eclate)), pose);

    await pool.query("UPDATE geodata_versions SET etat='retiree', retiree_le=now(), motif_retrait='T11 retrait' WHERE id=$1", [j.versionId]);
    const retire = await fichier(eclate);
    assert.equal(retire.status, 409);
    assert.equal((await retire.json() as { error: string }).error, "relancer");
  }) },
  // Relecture E-27 (P2-1) : le GLB d'un calque dont le droit d'export est refusé n'est jamais produit, ni à la demande
  // (verdict « refuse », motif du calque, aucun fichier) ni à la remise d'un ticket autorisé (409 « relancer » avec le
  // refus recalculé). Rouge si la branche GLB passe avant la boucle des droits.
  { nom: "T11-b — GLB refusé par le droit d'export du calque, à la demande et à la remise", executer: pool => contexte(pool, async (appel, j) => {
    const { definition } = await definitionSuperposition(pool, j);
    const plan = await appel("", { ...j.analytique, definition });
    assert.equal(plan.status, 200, JSON.stringify(plan));
    const chemin = `/${plan.id}/1`;
    const motif = verifierUsage(lireDroits({ ...DROITS_IMPORT_PERSONNEL, export: "refuse" }), "export");
    assert.equal(motif.ok, false);
    const visibles = (j.analytique.carte.couches as { coucheId: string; visible: boolean }[]).filter(k => k.visible).map(k => k.coucheId);
    const refus = await appel(chemin + "/exports", { format: "glb", espacementM: 0 });
    assert.equal(refus.status, 201, JSON.stringify(refus));
    assert.equal(refus.etat, "refuse");
    assert.equal(refus.fichier, null);
    assert.deepEqual(refus.refus.map((x: { coucheId: string }) => x.coucheId).sort(), [...visibles].sort());
    assert(refus.refus.every((x: { motif: string }) => !motif.ok && x.motif === motif.motif), JSON.stringify(refus.refus));
    const enBase = await pool.query("SELECT format, etat, empreinte FROM geodata_exports_diagramme WHERE id = $1", [refus.id]);
    assert.deepEqual(enBase.rows, [{ format: "glb", etat: "refuse", empreinte: null }]);
    assert.equal((await appel(`/exports/${refus.id}/fichier`)).status, 404, "un verdict refusé n'a pas de fichier");
    // Ticket autorisé forgé (empreinte quelconque) : la remise recalcule les droits et refuse.
    const ticket = randomUUID();
    await pool.query(`INSERT INTO geodata_exports_diagramme
      (id,espace_id,demandeur_id,diagramme_id,diagramme_revision,format,etat,empreinte,cree_le,expire_le,espacement_m)
      VALUES ($1,$2,$3,$4,1,'glb','autorise',$5,now(),now()+interval '1 day',0)`, [ticket, j.espace, j.a, plan.id, "a".repeat(64)]);
    const remise = await appel(`/exports/${ticket}/fichier`);
    assert.deepEqual([remise.status, remise.error], [409, "relancer"], JSON.stringify(remise));
    assert.deepEqual(remise.refus.map((x: { coucheId: string }) => x.coucheId).sort(), [...visibles].sort());
  }, { ...DROITS_IMPORT_PERSONNEL, export: "refuse" }) },
  { nom: "T07 — Superposition enregistrée, publiée et relue ; zone polaire refusée « repere » sans persistance", executer: pool => contexte(pool, async (appel, j) => {
    const duo = await appel("", j.superposition);
    assert.equal(duo.status, 200, JSON.stringify(duo));
    assert.deepEqual((await appel(`/${duo.id}/publier`, { attendue: 1 })).feuille, j.superposition.feuille);
    assert.deepEqual((await appel(`/${duo.id}/2`)).feuille, j.superposition.feuille);
    const pole = randomUUID();
    await pool.query(`INSERT INTO geodata_zones(id,espace_id,nature,nom,provenance,geom)
      VALUES ($1,$2,'zone','T03 polaire','dessin',ST_MakeEnvelope(0,86,1,87,4326))`, [pole, j.espace]);
    const invalide = await appel("", { ...j.plan, zoneId: pole });
    assert.equal(invalide.status, 422);
    assert.equal(invalide.motif, "repere");
    assert.equal((await appel(`?zoneId=${pole}`)).revisions.length, 0);
  }) },

  { nom: "R3 — relirePreuve : preuve L02 relue à l'écriture et à la lecture, preuve_alteree, brouillon analytique sans definition, dérive en 409", executer: pool => contexte(pool, async (appel, j) => {
    const { carteId, definition, reference } = await definitionSuperposition(pool, j);
    const v = await appel("", { ...j.analytique, definition });
    assert.equal(v.status, 200, JSON.stringify(v));
    const lu = await appel(`/${v.id}/1`);
    const publie = await appel(`/${v.id}/publier`, { attendue: 1 });
    for (const lecture of [v, lu, publie, await appel(`/${v.id}/2`)]) {
      assert.deepEqual(lecture.definition.demande, definition["demande"]);
      assert.deepEqual(lecture.definition.resultats, [reference]);
    }
    // L09-R3 : une modification de présentation (masquage, opacité nulle ou partielle, style) conserve le calcul.
    const modifier = (patch: Record<string, unknown>) => ({ ...j.analytique, definition, carte: { ...j.analytique.carte,
      couches: j.analytique.carte.couches.map((k: Record<string, unknown>) => k["coucheId"] === j.troisieme ? { ...k, ...patch } : k) } });
    for (const patch of [{ visible: false }, { opacite: 0 }, { opacite: 0.5 }, { style: { mode: "simple", couleur: "#115588" } }]) {
      const saisie = modifier(patch);
      const premier = await appel("", { ...j.analytique, definition });
      assert.equal(premier.status, 200, JSON.stringify(premier));
      const suivant = await appel("", { ...saisie, definition: premier.definition, precedent: { id: premier.id, revision: 1 } });
      assert.equal(suivant.revision, 2, JSON.stringify(suivant));
      for (const lecture of [suivant, await appel(`/${premier.id}/2`)]) {
        assert.deepEqual(lecture.definition.demande, definition["demande"]);
        assert.deepEqual(lecture.definition.resultats, [reference]);
        assert.deepEqual(lecture.definition.sources, definition["sources"]);
        assert.deepEqual(lecture.carte, saisie.carte);
      }
    }
    // Même version et mêmes droits, mais couche différente, y compris masquée : 422 preuve_alteree.
    assert.equal((await appel("", modifier({ coucheId: j.remplacement, visible: false }))).motif, "preuve_alteree");
    // Même si la carte et les sources modifiées concordent, le résultat L02 ne leur appartient pas.
    const substitution = structuredClone(modifier({ coucheId: j.remplacement, visible: false }));
    substitution.definition["presentation"].carte = substitution.carte;
    substitution.definition["sources"].find((x: { coucheId: string }) => x.coucheId === j.troisieme).coucheId = j.remplacement;
    const refusSubstitution = await appel("", substitution);
    assert.equal(refusSubstitution.status, 422, JSON.stringify(refusSubstitution));
    assert.equal(refusSubstitution.motif, "preuve_alteree");
    // Preuve réellement altérée : 422 preuve_alteree, rien n'est enregistré.
    for (const muter of [
      (d: any) => { d.resultats[0].empreinte = "0".repeat(64); },
      (d: any) => { d.resultats[0].empreinteEntrees = "0".repeat(64); },
      (d: any) => { d.resultats[0].version = "2"; },
      (d: any) => { d.demande.methode.version = "autre"; },
      (d: any) => { d.resultats = []; },
    ]) {
      const faux = structuredClone(definition);
      muter(faux);
      const refus = await appel("", { ...j.analytique, definition: faux });
      assert.equal(refus.status, 422, JSON.stringify(refus));
      assert.equal(refus.error, "resultat_indisponible");
      assert.equal(refus.motif, "preuve_alteree");
    }
    // Brouillon d'un diagramme analytique sans sa definition : la preuve serait perdue, refus 422 preuve_alteree.
    const brouillon = await appel("", { ...j.analytique, definition: { ...definition, id: randomUUID() } });
    assert.equal(brouillon.status, 200, JSON.stringify(brouillon));
    const sansDefinition = await appel("", { ...j.analytique, precedent: { id: brouillon.id, revision: 1 } });
    assert.equal(sansDefinition.status, 422, JSON.stringify(sansDefinition));
    assert.equal(sansDefinition.motif, "preuve_alteree");
    // L09-R4 : changer de zone un brouillon analytique donne le même refus motivé qu'à la création, sans écriture ;
    // une zone privée d'un autre espace ou inconnue reste en 404 sans motif.
    const zoneB = randomUUID(), zonePrivee = randomUUID(), espaceB = randomUUID(), tiers = randomUUID();
    await pool.query("INSERT INTO users(id,email,password_hash) VALUES ($1,$2,'inactif')", [tiers, `${tiers}@example.invalid`]);
    await pool.query("INSERT INTO geodata_espaces(id,proprietaire_id) VALUES ($1,$2)", [espaceB, tiers]);
    for (const [id, proprietaire] of [[zoneB, j.espace], [zonePrivee, espaceB]]) {
      await pool.query(`INSERT INTO geodata_zones(id,espace_id,nature,nom,provenance,geom)
        VALUES ($1,$2,'zone','T07 autre zone','dessin',ST_MakeEnvelope(0,0,0.02,0.02,4326))`, [id, proprietaire]);
    }
    const precedentB = { id: brouillon.id, revision: 1 };
    const autreZone = { ...j.analytique, definition: brouillon.definition, zoneId: zoneB, revisionZone: 1 };
    const refusZone = await appel("", autreZone);
    assert.deepEqual([refusZone.status, refusZone.error, refusZone.motif], [422, "resultat_indisponible", "preuve_alteree"]);
    const revisionZone = await appel("", { ...autreZone, precedent: precedentB });
    assert.deepEqual([revisionZone.status, revisionZone.error, revisionZone.motif], [422, "resultat_indisponible", "preuve_alteree"]);
    for (const id of [zonePrivee, randomUUID()]) {
      const prive = await appel("", { ...autreZone, precedent: precedentB, zoneId: id });
      assert.equal(prive.status, 404, JSON.stringify(prive));
      assert.equal(prive.error, "indisponible");
      assert.equal(prive.motif, undefined);
    }
    const lignes = await pool.query("SELECT zone_id,revision FROM geodata_diagrammes WHERE id=$1 OR zone_id=$2", [brouillon.id, zoneB]);
    assert.deepEqual(lignes.rows, [{ zone_id: j.zoneId, revision: 1 }]);
    const reprise = await appel("", { ...j.analytique, definition: brouillon.definition, precedent: precedentB });
    assert.equal(reprise.revision, 2, JSON.stringify(reprise));
    // Dérive de la composition d'origine : même réponse que la réouverture, 409 actualisation_requise.
    await pool.query("UPDATE geodata_cartes SET revision=revision+1 WHERE id=$1", [carteId]);
    const derive = await appel(`/${v.id}/2`);
    assert.equal(derive.status, 409, JSON.stringify(derive));
    const verifierComposition = (r: Record<string, any>) => {
      assert.equal(r.status, 409, JSON.stringify(r));
      assert.equal(r.error, "actualisation_requise");
      assert.equal(r.cause, "composition");
      assert.equal(r.revisionZone, 1);
      assert.equal(r.message, "La carte d'origine a changé : relancez le calcul");
    };
    verifierComposition(derive);
    assert.equal((await appel(`/${v.id}/2`, undefined, true)).status, 404);
    verifierComposition(await appel("", { ...j.analytique, definition }));
    // Dérive de la zone : 409 actualisation_requise avec la révision courante.
    await pool.query("UPDATE geodata_cartes SET revision=revision-1 WHERE id=$1", [carteId]);
    await pool.query("UPDATE geodata_zones SET revision=revision+1 WHERE id=$1", [j.zoneId]);
    const zone = await appel(`/${v.id}/2`);
    assert.equal(zone.error, "actualisation_requise");
    assert.equal(zone.cause, "zone");
    assert.equal(zone.revisionZone, 2);
  }) },

  { nom: "preuves() suit VERSION_CONSULTABLE et exige en plus consultation, stockage et tuiles déclarés par la version, hors registre des prix", executer: pool => contexte(pool, async (appel, j) => {
    const autreEspace = randomUUID(), autreProprietaire = randomUUID();
    await pool.query("INSERT INTO users(id,email,password_hash) VALUES ($1,$2,'inactif')", [autreProprietaire, `${autreProprietaire}@example.invalid`]);
    try {
      await pool.query("INSERT INTO geodata_espaces(id,proprietaire_id) VALUES ($1,$2)", [autreEspace, autreProprietaire]);
      type Cas = { versionId: string; coucheId: string; usages: Record<string, string>; prix: boolean };
      const cas: Cas[] = [];
      const plans: { espaceId: string | null; usages: Record<string, string>; qualification: string; etat: string; prix: boolean }[] = [];
      for (const espaceId of [null, j.espace, autreEspace]) for (const consultation of ["autorise", "refuse"])
        for (const qualification of ["qualifiee", "provisoire"]) for (const etat of ["publiee", "retiree"])
          plans.push({ espaceId, usages: { consultation }, qualification, etat, prix: false });
      // Stockage ou tuiles refusés, dans l'espace privé (cas minimal) et en source commune : consultable, mais refusé.
      for (const espaceId of [j.espace, null]) for (const usage of ["stockage", "tuiles"])
        plans.push({ espaceId, usages: { [usage]: "refuse" }, qualification: "qualifiee", etat: "publiee", prix: false });
      // Source commune inscrite au registre des prix : consultable, toujours exclue du diagramme.
      plans.push({ espaceId: null, usages: {}, qualification: "qualifiee", etat: "publiee", prix: true });
      for (const { espaceId, usages, qualification, etat, prix } of plans) {
          const source = "vc-" + randomUUID(), versionId = randomUUID(), coucheId = randomUUID();
          await pool.query(`INSERT INTO geodata_sources(id,cle,titre,producteur,theme,couverture,espace_id)
            VALUES ($1,$1,'VC','VC','VC','VC',$2)`, [source, espaceId]);
          await pool.query(`INSERT INTO geodata_versions(id,source_id,libelle,empreinte,licence,attribution,droits,crs_source,etat,qualification,
              qualification_motif,qualification_decision,espace_id)
            VALUES ($1,$2,'VC',repeat('c',64),'VC','VC',$3,'CRS84','preparation',$4,$5,$6,$7)`,
            [versionId, source, { ...DROITS_IMPORT_PERSONNEL, ...usages }, qualification,
              qualification === "provisoire" ? "Témoin synthétique VC" : null, qualification === "provisoire" ? "D-GD-54" : null, espaceId]);
          await pool.query(`INSERT INTO geodata_couches(id,version_id,titre,type_geometrie,nombre_objets) VALUES ($1,$2,'VC','polygone',1)`, [coucheId, versionId]);
          await pool.query("INSERT INTO geodata_objets(couche_id,code,geom) VALUES ($1,'VC',ST_MakeEnvelope(0.001,0.001,0.002,0.002,4326))", [coucheId]);
          await pool.query("UPDATE geodata_versions SET etat='publiee',publiee_le=now() WHERE id=$1", [versionId]);
          if (etat === "retiree") await pool.query("UPDATE geodata_versions SET etat='retiree',motif_retrait='Témoin VC' WHERE id=$1", [versionId]);
          // Source de prix active et revue (VERSION_SOURCE_PRIX_AUTORISEE l'admet) : seul le diagramme l'écarte.
          if (prix) await pool.query(`INSERT INTO geodata_prix_sources(cle,titre,couche,produit,statut,editeur,fiche_geodata,
              licence,empreinte_registre,revue_le,revue_avant)
            VALUES ($1,'Témoin VC','officielle','agregat-publie','active','Témoin VC',$1,'Témoin VC',repeat('d',64),
              (statement_timestamp() AT TIME ZONE 'Europe/Zurich')::date - 1,(statement_timestamp() AT TIME ZONE 'Europe/Zurich')::date + 30)`, [source]);
          cas.push({ versionId, coucheId, usages: { ...DROITS_IMPORT_PERSONNEL, ...usages }, prix });
        }
      const avant = process.env["GEODATA_SOURCES_PROVISOIRES"];
      try {
        for (const provisoires of ["oui", ""]) {
          process.env["GEODATA_SOURCES_PROVISOIRES"] = provisoires;
          const { rows } = await pool.query(`SELECT v.id FROM geodata_versions v WHERE v.id=ANY($2::text[]) AND ${VERSION_CONSULTABLE("v", "$1")}`,
            [j.espace, cas.map(c => c.versionId)]);
          const consultables = new Set(rows.map(r => r.id as string));
          assert.ok(consultables.size > 0 && consultables.size < cas.length);
          for (const c of cas) {
            const carte = { ...j.carte, couches: [{ ...j.carte.couches[0], coucheId: c.coucheId, versionId: c.versionId, visible: true }] };
            const r = await appel("", { ...j.plan, carte, feuille: undefined });
            // Même ensemble que VERSION_CONSULTABLE ; en plus, le diagramme exige les droits de consultation, de stockage
            // et de tuiles déclarés par la version elle-même (droitsCouchePlan), y compris pour une version privée de
            // l'espace, et exclut toute source commune inscrite au registre des prix.
            const attendu = consultables.has(c.versionId) && !c.prix &&
              ["consultation", "stockage", "tuiles"].every(u => c.usages[u] === "autorise");
            if (c.prix || c.usages["stockage"] === "refuse" || c.usages["tuiles"] === "refuse") {
              assert.ok(consultables.has(c.versionId), `écart non exercé : ${JSON.stringify(c)}`);
            }
            assert.equal(r.status, attendu ? 200 : 404, `${provisoires || "non"} ${JSON.stringify(c)} ${JSON.stringify(r)}`);
          }
        }
      } finally {
        if (avant === undefined) delete process.env["GEODATA_SOURCES_PROVISOIRES"];
        else process.env["GEODATA_SOURCES_PROVISOIRES"] = avant;
      }
    } finally {
      await pool.query("DELETE FROM geodata_prix_sources WHERE titre='Témoin VC'");
      await pool.query("DELETE FROM users WHERE id=$1", [autreProprietaire]);
    }
  }) },

  { nom: "T07 — topographie sur terrain T03 synthétique (GDAL), COG altéré, absent, tronqué à 16 blocs, restauration et retrait", executer: pool => contexte(pool, async (appel, j) => {
    const racine = await mkdtemp(join(tmpdir(), "gde-t07-"));
    const avant = process.env["GEODATA_TERRAIN_DIR"];
    process.env["GEODATA_TERRAIN_DIR"] = racine;
    const db = await pool.connect();
    try {
      const stockage = new StockageTerrain(racine);
      await stockage.preparer();
      const cle = "t03-" + randomUUID(), nom = cle + ".tif", zoneT = randomUUID();
      const x = 2662500, y = 1210500, pas = 0.25;
      ecrireFixture(stockage.cheminDepot(nom), { largeur: 80, hauteur: 80, origine: [x, y], pas, valeur: c => 500 + c / 2 });
      const declaration = validerDeclarationTerrain(ficheSynthetique({ cle, fichier: { nom, format: "GeoTIFF" } }));
      assert.ok(declaration.ok);
      // Publieur dédié, laissé dans la base jetable avec le terrain : le journal du terrain est en ajout seul.
      const publieur = randomUUID();
      await db.query("INSERT INTO users(id,email,password_hash) VALUES ($1,$2,'inactif')", [publieur, `${publieur}@example.invalid`]);
      await db.query("INSERT INTO geodata_roles (user_id,role) VALUES ($1,'responsable-publication')", [publieur]);
      type Fiche = Parameters<typeof importerTerrain>[2];
      const publierTemoin = async (fiche: Fiche, base: number) => {
        const { versionId } = await importerTerrain(db, stockage, fiche, { deposePar: null, quotaOctets: 1e10 });
        await traiterVersion(db, stockage, versionId);
        const points = Array.from({ length: 10 }, (_, i) => ({ id: String(i), classe: "test", incertitude: null,
          x: x + (i + 1.5) * pas, y: y - 4 * pas, z: base + (i + 1) / 2 }));
        const q = await controlerQualite(db, stockage, versionId, { points, methode: "Plan incliné synthétique T03",
          cibles: { rmsez: 0.1, p95: 0.2, classe: null }, par: publieur });
        assert.equal(q.etat, "conforme");
        await deciderRevue(db, versionId, "accepte", ETIQUETTE_TEST, publieur);
        await publierVersion(db, versionId, publieur, ETIQUETTE_TEST);
        return versionId;
      };
      const terrain = await publierTemoin(declaration.declaration, 500);
      // Second terrain candidat : la liste ne calcule aucune empreinte, seul le choix validé le fait.
      const autreCle = "t03-" + randomUUID(), autreNom = autreCle + ".tif";
      ecrireFixture(stockage.cheminDepot(autreNom), { largeur: 80, hauteur: 80, origine: [x, y], pas, valeur: c => 600 + c / 2 });
      const autreFiche = validerDeclarationTerrain(ficheSynthetique({ cle: autreCle, fichier: { nom: autreNom, format: "GeoTIFF" } }));
      assert.ok(autreFiche.ok);
      const autreTerrain = await publierTemoin(autreFiche.declaration, 600);
      // Le calcul d'empreinte COG débute hors transaction : au signal du calcul, aucune autre session ouverte avant
      // lui ne tient encore de verrou sur les tables du terrain (la transaction de portée est annulée avant). Le pool
      // gardé DB-3 n'expose aucun compteur de clients : le relevé est lu en base (pg_stat_activity, pg_locks).
      const releves: Promise<[string, number | string]>[] = [];
      const surCalcul = (m: unknown) => {
        const versionId = (m as { versionId: string }).versionId, signal = new Date();
        releves.push(pool.query(`SELECT count(DISTINCT a.pid)::int AS n FROM pg_stat_activity a
            JOIN pg_locks l ON l.pid = a.pid JOIN pg_class c ON c.oid = l.relation
            WHERE a.datname = current_database() AND a.pid <> pg_backend_pid() AND a.xact_start < $1
              AND c.relname IN ('geodata_terrain_versions', 'geodata_terrain_fichiers')`, [signal])
          .then(r => [versionId, r.rows[0].n as number] as [string, number], e => [versionId, String(e?.code ?? e)] as [string, string]));
      };
      const calculs = () => Promise.all(releves);
      channel("geodata.diagramme.calcul-cog").subscribe(surCalcul);
      try {
      await db.query(`INSERT INTO geodata_zones(id,espace_id,nature,nom,provenance,geom)
        VALUES ($1,$2,'zone','T03 terrain','dessin',ST_Transform(ST_MakeEnvelope($3,$4,$5,$6,2056),4326))`,
        [zoneT, j.espace, x + 4, y - 16, x + 16, y - 4]);
      const chemin = `/terrains?zoneId=${zoneT}&revisionZone=1`;
      const jeux = await appel(chemin);
      assert.ok(jeux.jeux?.some((e: { versionId: string }) => e.versionId === autreTerrain), JSON.stringify(jeux));
      assert.deepEqual(await calculs(), []);
      const t = jeux.jeux?.find((e: { versionId: string }) => e.versionId === terrain);
      assert.ok(t, JSON.stringify(jeux));
      assert.equal(t.etiquette, ETIQUETTE_TEST);
      const topo = { ...j.feuille, gabarit: "topographie", terrain: { versionId: terrain, equidistance: t.equidistance } };
      const demande = { ...j.plan, zoneId: zoneT, feuille: topo };
      const brouillon = await appel("", demande);
      assert.equal(brouillon.status, 200, JSON.stringify(brouillon));
      const ref = `/${brouillon.id}`;
      assert.deepEqual((await appel(`${ref}/publier`, { attendue: 1 })).feuille, topo);
      assert.deepEqual((await appel(`${ref}/2`)).feuille, topo);
      // Les tuiles d'altitude et de courbes du même terrain sont servies.
      const { rows: [centre] } = await db.query("SELECT ST_X(ST_Centroid(geom)) AS lon,ST_Y(ST_Centroid(geom)) AS lat FROM geodata_zones WHERE id=$1", [zoneT]);
      const tuile = (z: number) => {
        const n = 2 ** z, lat = centre.lat * Math.PI / 180;
        return [z, Math.floor((centre.lon + 180) / 360 * n), Math.floor((1 - Math.asinh(Math.tan(lat)) / Math.PI) * n / 2)].join("/");
      };
      const service = `http://127.0.0.1:${j.port}/terrain/`;
      const altitude = await fetch(`${service}tuiles/${terrain}/altitude/${tuile(20)}.png`);
      assert.equal(altitude.status, 200);
      // pngjs (dépendance de qrcode, sans types) : au moins un pixel non transparent dans la tuile servie.
      const { PNG } = await import("pngjs");
      const image = PNG.sync.read(Buffer.from(await altitude.arrayBuffer()));
      assert.ok(image.data.some((octet, i) => i % 4 === 3 && octet > 0));
      const courbes = await fetch(`${service}courbes/${terrain}/${tuile(16)}.pbf?equidistance=${t.equidistance}`);
      assert.equal(courbes.status, 200);
      assert.ok((await courbes.arrayBuffer()).byteLength > 0);
      // La feuille s'exporte avec ses courbes et les crédits du terrain, sous le droit d'export de ce terrain.
      const plansTopo = await Promise.all(["svg", "pdf", "dxf"].map(async (format) => {
        const recuTopo = await appel(`${ref}/2/exports`, { format, ...(format === "svg" ? { langue: "en" } : {}) });
        assert.equal(recuTopo.etat, "autorise", JSON.stringify(recuTopo));
        const fichier = await fetch(`http://127.0.0.1:${j.port}${String(recuTopo.fichier).replace("/geodata/api", "")}`);
        assert.equal(fichier.status, 200);
        return Buffer.from(await fichier.arrayBuffer()).toString("latin1");
      }));
      assert.match(plansTopo[0]!, /<g id="terrain-(courbes|maitresses)"[^>]*><title>[^<]+<\/title><path /);
      assert.ok(plansTopo[0]!.includes(terrain) && plansTopo[0]!.includes("Elevation tint not included") && !plansTopo[0]!.split("</metadata>")[1]!.includes("Teinte d&apos;altitude"));
      assert.match(plansTopo[1]!, /^%PDF-1\.4/);
      assert.ok(plansTopo[1]!.includes("Teinte d'altitude non incluse") && !plansTopo[1]!.includes("Elevation tint"));
      assert.match(plansTopo[2]!, /\nTERRAIN_(COURBES|MAITRESSES)\n/);
      // X-191 : chaque courbe du DXF est à l'altitude enregistrée ; unités et référence des altitudes sont écrites.
      const altitudes = new Set((await db.query("SELECT DISTINCT altitude FROM geodata_terrain_courbes WHERE terrain_version_id = $1 AND equidistance = $2", [terrain, t.equidistance])).rows.map((r) => Number(r.altitude)));
      const cotes = [...plansTopo[2]!.matchAll(/\n0\nVERTEX\n8\nTERRAIN_(?:COURBES|MAITRESSES)\n10\n[^\n]+\n20\n[^\n]+\n30\n([^\n]+)\n/g)].map((m) => Number(m[1]));
      assert.ok(cotes.length > 0 && cotes.every((c) => altitudes.has(c)), JSON.stringify([...new Set(cotes)]));
      assert.ok(plansTopo[0]!.includes("Lengths and elevations in metres") && plansTopo[0]!.includes("Elevation reference: "));
      // Un calque seul de la même feuille part sans le terrain : autorisé, sans courbe ni crédit du terrain.
      const seul = await appel(`${ref}/2/exports`, { format: "svg", calque: j.coucheId });
      assert.equal(seul.etat, "autorise", JSON.stringify(seul));
      const feuilleSeule = await (await fetch(`http://127.0.0.1:${j.port}${String(seul.fichier).replace("/geodata/api", "")}`)).text();
      assert.ok(feuilleSeule.includes(`data-couche="${j.coucheId}"`) && !feuilleSeule.includes("terrain-"));
      // Terrain dense hors du cadre : une courbe de plus de 400 000 points n'en montre que deux ici, l'export reste autorisé.
      await db.query(`INSERT INTO geodata_terrain_courbes (terrain_version_id, equidistance, altitude, maitresse, geom)
        SELECT $1, $2, 9999, false, ST_Collect(ST_BoundingDiagonal(geom),
          ST_MakeLine(ARRAY(SELECT ST_SetSRID(ST_MakePoint(ST_X(ST_Centroid(geom)) + 1 + n * 1e-6, ST_Y(ST_Centroid(geom)) + 1), 4326) FROM generate_series(1, 400001) AS n)))
        FROM geodata_zones WHERE id = $3`, [terrain, t.equidistance, zoneT]);
      const dense = await appel(`${ref}/2/exports`, { format: "dxf" });
      assert.equal(dense.etat, "autorise", JSON.stringify(dense.refus));
      const double = await appel("", demande);
      assert.equal(double.status, 200);
      // COG altéré d'un octet : empreinte refusée à la lecture et à la publication, terrain retiré de la liste.
      const cleCog = (await sourcePubliee(db, terrain)).altitude;
      assert.ok(cleCog);
      const cog = stockage.chemin(cleCog);
      assert.deepEqual(await calculs(), [[terrain, 0]]);
      const original = await readFile(cog);
      // Cache borné par chemin, taille, mtime, périphérique, inode et ctime : un fichier réécrit à taille
      // et mtime égaux change de ctime et repasse par le calcul.
      const date = new Date(Math.floor(Date.now() / 1000) * 1000 - 10000);
      await utimes(cog, date, date);
      assert.deepEqual((await appel(`${ref}/2`)).feuille, topo);
      assert.deepEqual(await calculs(), [[terrain, 0], [terrain, 0]]);
      const avantAlteration = await stat(cog, { bigint: true });
      const degrade = Buffer.from(original);
      degrade[degrade.length - 1]! ^= 1;
      await writeFile(cog, degrade);
      await utimes(cog, date, date);
      const apresAlteration = await stat(cog, { bigint: true });
      assert.equal(apresAlteration.size, avantAlteration.size);
      assert.equal(apresAlteration.mtimeNs, avantAlteration.mtimeNs);
      assert.notEqual(apresAlteration.ctimeNs, avantAlteration.ctimeNs);
      assert.equal((await appel(`${ref}/2`)).motif, "empreinte");
      assert.equal((await appel(`/${double.id}/publier`, { attendue: 1 })).motif, "empreinte");
      assert.ok(!(await appel(chemin)).jeux.some((e: { versionId: string }) => e.versionId === terrain));
      assert.deepEqual(await calculs(), [[terrain, 0], [terrain, 0], [terrain, 0]]);
      // COG absent : feuille indisponible ; une correction vers une feuille sans terrain reste possible.
      await writeFile(cog, original);
      // Ancien reçu encore valide au moment de la perte du fichier (GDE-L04-R5).
      const recu = randomUUID();
      await db.query(`INSERT INTO geodata_exports_diagramme
        (id,espace_id,demandeur_id,diagramme_id,diagramme_revision,format,etat,empreinte,cree_le,expire_le)
        VALUES ($1,$2,$3,$4,2,'svg','autorise',repeat('a',64),now(),now()+interval '1 hour')`,
        [recu, j.espace, j.a, brouillon.id]);
      await rename(cog, cog + ".absent");
      const remise = await appel(`/exports/${recu}/fichier`);
      assert.equal(remise.status, 409, JSON.stringify(remise));
      assert.equal(remise.error, "relancer");
      const exportPerdu = await appel(`${ref}/2/exports`, { format: "svg" });
      assert.equal(exportPerdu.status, 409, JSON.stringify(exportPerdu));
      assert.equal(exportPerdu.error, "indisponible");
      assert.equal((await appel(`/exports/${recu}/fichier`, undefined, true)).status, 404);
      assert.ok(!(await appel(chemin)).jeux.some((e: { versionId: string }) => e.versionId === terrain));
      assert.equal((await appel(`${ref}/2`)).status, 422);
      const aCorriger = { ...demande, precedent: { id: double.id, revision: 1 } };
      assert.equal((await appel("", aCorriger)).motif, "terrain");
      const situation = { ...aCorriger, feuille: j.feuille };
      assert.equal((await appel("", situation, true)).status, 404);
      const corrige = await appel("", situation);
      assert.equal(corrige.id, double.id);
      assert.equal(corrige.revision, 2);
      assert.deepEqual((await appel(`/${double.id}/2`)).feuille, j.feuille);
      assert.equal((await appel("", situation)).error, "conflit");
      assert.equal((await appel(`/${double.id}/1`)).status, 422);
      // Restauration partielle : COG de 16 blocs, premier bloc lisible, centre perdu ; l'empreinte intégrale refuse.
      execFileSync("gdal_translate", ["-q", "-of", "COG", "-co", "BLOCKSIZE=128", "-co", "COMPRESS=DEFLATE",
        "-outsize", "400", "400", cog + ".absent", cog]);
      const taille = 12026;
      const utile = (await stat(cog)).size;
      assert.ok(utile <= taille, String(utile));
      await truncate(cog, taille);
      const { empreinte } = await empreinteFichier(cog);
      // Référence modifiée entre la lecture hors verrou et la reprise : la seconde transaction refuse une autre
      // version, même si elle désigne le même COG avec le même SHA-256, et un autre SHA-256.
      const portee = { espaceId: j.espace, auteur: j.a };
      const refCog = { id: terrain, cle_stockage: cleCog, taille: String(taille), empreinte };
      assert.equal(await transactionDiagramme(portee, (_, p) =>
        controlerCog(stockage, p.cog ? { ...refCog, id: autreTerrain } : refCog, false, p.cog)), "empreinte");
      await utimes(cog, date, date);
      assert.equal(await transactionDiagramme(portee, (_, p) =>
        controlerCog(stockage, p.cog ? { ...refCog, empreinte: "0".repeat(64) } : refCog, false, p.cog)), "empreinte");
      const verifier = (hash: string | null) => transactionDiagramme(portee, (_, p) =>
        controlerCog(stockage, { id: terrain, cle_stockage: cleCog, taille: String(taille), empreinte: hash as string }, false, p.cog))
        .catch((e: { motif?: string }) => { if (e.motif === "empreinte") return e.motif; throw e; });
      assert.equal(await verifier(empreinte), true);
      assert.equal(await verifier(null), "empreinte");
      assert.equal(await verifier("0".repeat(64)), "empreinte");
      // Même fichier immobile, référence corrigée après un échec à froid (GDE-L04-R5).
      await utimes(cog, new Date(), new Date());
      assert.equal(await verifier("0".repeat(64)), "empreinte");
      assert.equal(await verifier(empreinte), true);
      // Résultat évincé entre la préparation et la reprise, sans retenir de client SQL.
      const copie = await readFile(cog);
      const preparerCopie = async (i: number) => {
        const cle = `derives/r5-${i}.tif`;
        await writeFile(stockage.chemin(cle), copie);
        try { await controlerCog(stockage, { ...refCog, cle_stockage: cle }, false); }
        catch (e) {
          if (!(e instanceof CalculCogRequis)) throw e;
          await preparerCog(e.controle);
          return e.controle;
        }
        assert.fail("Le témoin doit être froid");
      };
      const reprise = await preparerCopie(0);
      for (let i = 1; i <= 128; i++) await preparerCopie(i);
      await assert.rejects(controlerCog(stockage, reprise, false), CalculCogRequis);
      assert.equal(await controlerCog(stockage, reprise, false, reprise), true);
      const complet = await fromFile(cog);
      try {
        const raster = await complet.getImage();
        const dir = raster.getFileDirectory() as unknown as { loadValueIndexed(nom: string, i: number): Promise<unknown> };
        assert.equal(Math.ceil(raster.getWidth() / raster.getTileWidth()) * Math.ceil(raster.getHeight() / raster.getTileHeight()), 16);
        const fin = Number(await dir.loadValueIndexed("TileOffsets", 0)) + Number(await dir.loadValueIndexed("TileByteCounts", 0));
        const milieu = Number(await dir.loadValueIndexed("TileOffsets", 5));
        assert.ok(fin < milieu && fin !== (await stat(cog + ".absent")).size);
        const intact = await readFile(cog);
        const corrompu = Buffer.from(intact);
        corrompu[milieu]! ^= 255;
        await writeFile(cog, corrompu);
        assert.equal((await stat(cog)).size, taille);
        const altere = await fromFile(cog);
        try {
          const image = await altere.getImage();
          assert.equal(((await image.readRasters({ window: [0, 0, 1, 1] }))[0] as ArrayLike<number>).length, 1);
          await assert.rejects(image.readRasters({ window: [200, 200, 201, 201] }));
        } finally { await altere.close(); }
        assert.equal(await verifier(empreinte), "empreinte");
        await writeFile(cog, intact);
        await truncate(cog, fin);
      } finally { await complet.close(); }
      assert.ok(!(await appel(chemin)).jeux.some((e: { versionId: string }) => e.versionId === terrain));
      assert.equal((await appel(`${ref}/2`)).status, 422);
      assert.equal((await appel("", demande)).status, 422);
      assert.equal((await appel(`/${double.id}/publier`, { attendue: 1 })).status, 409);
      assert.equal((await db.query("SELECT id FROM geodata_diagrammes WHERE id=$1", [double.id])).rowCount, 2);
      // Restauration intégrale, puis retrait du terrain : la feuille redevient indisponible.
      await rename(cog + ".absent", cog);
      assert.deepEqual((await appel(`${ref}/2`)).feuille, topo);
      await db.query("UPDATE geodata_terrain_versions SET etat='retire',etat_le=now() WHERE id=$1", [terrain]);
      assert.equal((await appel(`${ref}/2`)).status, 422);
      assert.equal((await appel(`${ref}/2`, undefined, true)).status, 404);
      } finally { channel("geodata.diagramme.calcul-cog").unsubscribe(surCalcul); }
    } finally {
      db.release();
      if (avant === undefined) delete process.env["GEODATA_TERRAIN_DIR"];
      else process.env["GEODATA_TERRAIN_DIR"] = avant;
      await rm(racine, { recursive: true, force: true });
    }
  }) },
];

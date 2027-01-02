import { createHash } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import {
  schemaAnnotationPlan, schemaCodeRepere, schemaPreuveRepere, type AnnotationPlan, type PreuveRepere,
  schemaFeuillePlan, composerPlan, diagrammeZone, motifsPlan, type MotifGabaritPlan, CADRES_DIAGRAMME, FORMAT_DIAGRAMME, lireDefinitionDiagramme, rouvrirDiagramme,
  validerComposition, crsDiagramme, type Composition, type ContexteDiagramme, type LectureAxonometrieTransmise, type SourceDiagramme,
} from "@parcours/geodata-model";
import { declarationsOpposables } from "../../lib/geodata/pieces-reperes.js";
import { erreur, espacePersonnel, transaction, type Executeur } from "../../lib/geodata/acces.js";
import { sourcesProvisoiresAdmises } from "../../lib/geodata/provisoires.js";
import { equidistanceExigeeSource, metadonnees, sourcesPubliees, terrainActive } from "../../lib/geodata/terrain/services.js";
import { CalculCogRequis, controlerCog, preparerCog, type ControleCog } from "./cog-diagramme.js";
import { decouperGDE, spatialGDE } from "../../lib/geodata/decoupage-gde.js";
import { debitParCompte } from "../../lib/geodata/debit-compte.js";
import { centreLocal, RefusDecoupage } from "../../lib/geodata/perimetre-gde.js";
import { etatsDeVersions } from "./cartes.js";
import { canonique, type DefinitionDiagramme } from "@parcours/geodata-model";
import { StockageTerrain } from "../../lib/geodata/terrain/stockage.js";
import { droitsCouchePlan } from "../../lib/geodata/controle-couche-plan.js";
import { idDeDemande } from "../../lib/ids.js";
import { referenceDe, referenceDiagramme, type MotifRelecture, type ReferenceDiagramme } from "../../lib/geodata/reference-diagramme.js";
import { memeContour } from "../../lib/geodata/zone-contour.js";
import { calculerTriangulations, CalculTriangulationRequis, lireGeometriesQualifiees, type IssueCalque, type ResultatGeometriqueRelu } from "../../lib/geodata/lecture-axonometrie.js";
import { SQL_FORME_ZONE } from "../../lib/geodata/forme-zone.js";
import { attributionAvecMentions } from "../../lib/geodata/mentions-licence.js";

export const diagrammesRouter = Router();
/** Contour de la forme de la zone ; `SQL_FORME_ZONE` est un texte fixe, les valeurs sont liées. */
const sqlContourForme = () => `SELECT ST_AsGeoJSON(geom,7)::json AS geometrie FROM (${SQL_FORME_ZONE}) AS forme`;
const identifiant = z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/);
const revision = z.int().positive();
const traces = z.array(z.strictObject({
  type: z.enum(["sommets", "contour"]), visible: z.boolean(), opacite: z.number().min(0).max(1),
})).length(2).refine(t => t[0]?.type !== t[1]?.type);
const entree = z.strictObject({
  nom: z.string().trim().min(1).max(120), zoneId: identifiant, revisionZone: revision,
  carte: z.unknown(), mode: z.enum(CADRES_DIAGRAMME), traces,
  feuille: schemaFeuillePlan.optional(), definition:z.unknown().optional(),
  annotations:z.array(schemaAnnotationPlan).max(100).optional(),
  precedent: z.strictObject({ id: identifiant, revision }).optional(),
});
type Saisie = z.infer<typeof entree>;
export type Portee = { espaceId: string; auteur: string; cog?: ControleCog; triangulations?: ReadonlyMap<string, IssueCalque> };
// Un refus nommé : conflit de révision, zone, couche ou composition actualisée depuis la saisie, publication figée.
// Tout autre refus reste « indisponible » (404), l'existence d'un objet privé n'est pas révélée.
export type Motif =
  | { code: "conflit"; revisionCourante: number }
  | { code: "actualisation_requise"; cause: "zone" | "couche" | "composition"; revisionZone: number }
  | { code: "publie_fige"; revision: number };
export class FeuilleIndisponible extends Error {
  constructor(readonly motif:MotifGabaritPlan){ super(motifsPlan[motif]); }
}
export class Refus extends Error {
  constructor(readonly motif?: Motif) { super(); }
}
function exiger(v: unknown): asserts v { if (!v) throw new Refus(); }

// Toute source y compris masquée est vérifiée dans la transaction. Pas de droits dans la requête.
async function preuves(db: Executeur, espace: string, carte: Composition) {
  const { rows } = await db.query(`SELECT c.id,c.version_id,c.proprietes_exposees,c.type_geometrie,
    v.qualification,v.droits,v.crs_source,v.empreinte,v.attribution,v.licence,
    ARRAY(SELECT i.id FROM geodata_indicateurs i WHERE i.couche_id=c.id) AS indicateurs
    FROM geodata_couches c JOIN geodata_versions v ON c.version_id=v.id
    JOIN geodata_sources s ON s.id=v.source_id
    WHERE c.id=ANY($2::text[]) AND v.etat='publiee'
      AND (v.espace_id=$1 OR (v.espace_id IS NULL AND v.droits->>'consultation'='autorise'
        AND ($3::boolean OR v.qualification='qualifiee')))
      -- Le diagramme exclut toutes les sources communes du registre des prix, même actives.
      AND NOT EXISTS (SELECT 1 FROM geodata_prix_sources p WHERE s.espace_id IS NULL AND p.fiche_geodata=s.cle)
    ORDER BY c.id FOR SHARE OF c,v,s`, [espace, carte.couches.map(c => c.coucheId), sourcesProvisoiresAdmises()]);
  return carte.couches.map(k => {
    const r = rows.find(x => x.id === k.coucheId && x.version_id === k.versionId);
    exiger(r && r.attribution?.trim() && r.licence?.trim());
    const droits = droitsCouchePlan(k, {
      droits: r.droits, type_geometrie: r.type_geometrie,
      proprietes_exposees: r.proprietes_exposees, indicateurs: r.indicateurs,
    });
    exiger(droits);
    // Chaîne de l'import (« EPSG:4326 (GeoTIFF) » pour un raster…) ramenée au code du contrat ; inconnu = refusé.
    const crs = crsDiagramme(r.crs_source);
    exiger(crs);
    const source: SourceDiagramme = {
      coucheId: k.coucheId, versionId: k.versionId, empreinte: r.empreinte, analytique: false,
      spatial: { crsSource: crs, unite: crs === "EPSG:3857" ? "m" : "deg",
        vertical: { etat: "sans objet" }, repereLocal: { etat: "sans objet" } },
    };
    return { coucheId: k.coucheId, versionId: k.versionId, source, droits, qualification:r.qualification,
      licence: r.licence as string, attribution: attributionAvecMentions(r.attribution as string) };
  });
}

/** Même décision L04 pour la liste et pour l'enregistrement. Seul un refus
 * métier devient une indisponibilité. Les erreurs SQL restent des erreurs. */
export async function preuvesPourCatalogue(db: Executeur, espace: string, carte: Composition) {
  try { return await preuves(db, espace, carte); }
  catch (e) {
    if (e instanceof Refus) return null;
    throw e;
  }
}

// À froid, la première transaction établit la portée et la référence sans écrire.
// Après rollback, on calcule hors transaction et on relit sous verrou la même
// version, la fiche du fichier et ses attributs. Une seule reprise est permise.
export async function transactionDiagramme<T>(p: Portee, action: (db: Executeur, portee: Portee) => Promise<T>) {
  let portee = p;
  for (;;) {
    try {
      return await transaction(db => action(db, portee));
    } catch (e) {
      // Un calcul long ne se fait jamais dans la transaction : elle est fermée (aucune connexion retenue), le calcul
      // tourne, puis la lecture est rejouée avec son issue. Même un échec doit repasser par le contrôle des droits et
      // la gestion des refus du lecteur (notamment à la remise d'un export) ; une seule reprise par calcul.
      if (e instanceof CalculCogRequis && !portee.cog) {
        // Si le calcul échoue, l'absence de résultat à la reprise vaut refus.
        await preparerCog(e.controle).catch(() => undefined);
        portee = { ...portee, cog: e.controle };
      } else if (e instanceof CalculTriangulationRequis && !portee.triangulations) {
        // GDE-L11 (relecture E-27 de e0905982, P2) : triangulation hors transaction, demandes identiques regroupées.
        portee = { ...portee, triangulations: await calculerTriangulations(e.besoins) };
      } else throw e;
    }
  }
}

// Une couverture ne prouve ni la présence de courbes ni la disponibilité du COG.
async function terrains(db: Executeur, p: Portee, zoneId: string, versionDemandee?:string) {
  if (!terrainActive()) return [];
  const stockage=StockageTerrain.depuisEnvironnement();
  if(!stockage)return [];
  const { rows } = await db.query(`SELECT v.id,f.cle_stockage,f.empreinte,f.taille::text AS taille FROM geodata_terrain_versions v
    JOIN geodata_terrain_fichiers f ON f.terrain_version_id=v.id AND f.role='derive' AND f.nature='altitude'
    WHERE v.etat='publie' AND ($3::text IS NULL OR v.id=$3) AND EXISTS (
      SELECT 1 FROM geodata_terrain_couvertures t JOIN geodata_zones z ON z.id=$1 AND z.espace_id=$2
      WHERE t.terrain_version_id=v.id AND NOT z.geometrie_reparee AND ST_Covers(t.geom,z.geom))
    ORDER BY v.id FOR SHARE OF v,f`, [zoneId,p.espaceId,versionDemandee ?? null]);
  const jeux = [];
  for (const s of await sourcesPubliees(db)) {
    if (versionDemandee !== undefined && s.id !== versionDemandee) continue;
    const fichier=rows.find(r=>r.id===s.id && r.cle_stockage===s.altitude);
    if (!fichier || !s.altitude || s.distant || s.qualite.etat!=="conforme" ||
        s.referenceVerticale.statut!=="declaree" || !s.referenceVerticale.libelle.trim() ||
        !Number.isFinite(s.pas) || s.pas<=0 || !s.attribution.trim() || !s.licence.nom.trim() ||
        s.droits.tuiles!=="autorise" || s.droits.stockage!=="autorise") continue;
    const controle=await controlerCog(stockage,fichier,versionDemandee===undefined,p.cog);
    if(controle==="empreinte" && s.id===versionDemandee)throw new FeuilleIndisponible("empreinte");
    if(controle!==true)continue;
    const minimum = equidistanceExigeeSource(s);
    const intervals = await db.query(`SELECT DISTINCT c.equidistance FROM geodata_terrain_courbes c
      JOIN geodata_zones z ON z.id=$1 AND z.espace_id=$2
      WHERE c.terrain_version_id=$3 AND c.equidistance BETWEEN $4 AND 10000
      AND ST_Intersects(c.geom,z.geom) ORDER BY 1`,[zoneId,p.espaceId,s.id,minimum]);
    for (const r of intervals.rows) jeux.push({...metadonnees(s),equidistance:r.equidistance as number});
  }
  return jeux;
}

async function verifierFeuille(db:Executeur,p:Portee,zone:Awaited<ReturnType<typeof zoneCourante>>,
  carte:Composition,couches:Awaited<ReturnType<typeof preuves>>,feuille:Saisie["feuille"]) {
  if (feuille) {
    const t = feuille.terrain;
    const relief=!!t && (await terrains(db,p,zone.zoneId,t.versionId)).some(x=>x.versionId===t.versionId && x.equidistance===t.equidistance);
    const {rows:[z]}=await db.query("SELECT geometrie_reparee,ST_AsGeoJSON(geom,7)::json AS geometrie FROM geodata_zones WHERE id=$1 AND espace_id=$2",[zone.zoneId,p.espaceId]);
    const visibles=couches.filter((_,i)=>carte.couches[i]?.visible)
      .map(c=>({coucheId:c.coucheId,versionId:c.versionId,qualification:c.qualification,empreinte:c.source.empreinte,crs:c.source.spatial.crsSource}));
    const plan=z?.geometrie_reparee===false && diagrammeZone({id:zone.zoneId,revision:zone.revision,geometrie:z.geometrie});
    const repere=!!plan && Number.isFinite(plan.barreMetres) && plan.barreMetres>0;
    if (t&&!relief) throw new FeuilleIndisponible("terrain");
    const resultat=composerPlan(feuille.gabarit,repere,visibles,relief,feuille.version);
    if(!resultat.ok)throw new FeuilleIndisponible(resultat.motif);
  }
}

export const MESSAGE_PREUVE_ALTEREE = "Preuve de calcul altérée ou incohérente.";
export class PreuveInvalide extends Error {
  constructor(readonly motif:"preuve_alteree") { super(motif); }
}

// L02 relit le calcul immuable dans la portée de l'auteur, sans le recalculer.
// Les droits, la composition et le gabarit de la feuille restent contrôlés par L04.
async function relirePreuve(db:Executeur,p:Portee,d:DefinitionDiagramme,
  couches:Awaited<ReturnType<typeof preuves>>,zone:DefinitionDiagramme["demande"]["zone"]) {
  if (!d.resultats.length) {
    if (d.sources.some(s=>s.analytique) || d.decoupage.mode!=="aucun") throw new PreuveInvalide("preuve_alteree");
    return { couches, resultats: [], resultatLocal: undefined };
  }
  const ref=d.resultats[0]!;
  if (d.gabarit.id!=="superposition" || d.gabarit.version!=="1" || d.resultats.length!==1 ||
      !d.sources.every(s=>s.analytique) || d.demande.zone.zoneId!==zone.zoneId ||
      // Un filtre change les objets du calcul. Le rendu des couches ne change pas la preuve.
      d.presentation.carte.couches.some(c=>c.filtre!==null))
    throw new PreuveInvalide("preuve_alteree");
  // Dérive de la zone ou de la composition : même réponse que la réouverture (409 actualisation_requise) ;
  // 422 preuve_alteree reste réservé à une preuve réellement altérée.
  if (d.demande.zone.revision!==zone.revision) throw new Refus({ code:"actualisation_requise", cause:"zone", revisionZone:zone.revision });
  const origine=d.demande.composition;
  const {rows:[carte]}=await db.query(`SELECT revision FROM geodata_cartes
    WHERE id=$1 AND espace_id=$2 AND proprietaire_id=$3 AND etat='active' FOR SHARE`,
    [origine.carteId,p.espaceId,p.auteur]);
  exiger(carte);
  if (carte.revision!==origine.revision) throw new Refus({ code:"actualisation_requise", cause:"composition", revisionZone:zone.revision });
  try {
    const {reference,resultat}=await decouperGDE(db,{
      espaceId:p.espaceId,cloisonId:p.auteur,
      versionsPubliees:async ids=>{
        const etats=await etatsDeVersions(p.espaceId,ids,db);
        return ids.every(id=>etats.get(id)?.etat==="publiee");
      },
    },d,true,()=>false);
    if(canonique(reference)!==canonique(ref) || !Number.isFinite(resultat.aireCouverteM2) ||
      !resultat.uniteAire || !couches.every(c=>resultat.objets.some((o:{coucheId:string})=>o.coucheId===c.coucheId)))
      throw new PreuveInvalide("preuve_alteree");
    return {
      couches:couches.map(c=>({...c,source:{...c.source,analytique:true,spatial:spatialGDE(c.source.spatial.crsSource)}})),
      resultats:[reference],
      resultatLocal: { reference, objets: resultat.objets } satisfies ResultatGeometriqueRelu,
    };
  } catch(e) {
    if(e instanceof RefusDecoupage)throw new PreuveInvalide("preuve_alteree");
    throw e;
  }
}

// Appel seulement après verrouillage de la zone et vérification des couches par preuves().
// Les statuts ne sont jamais déduits du titre ni d'une unité. Le couple
// indicateur/code identifie le résultat immuable dans la version publiée.
const clePreuve = z.strictObject({ coucheId:identifiant, indicateurId:identifiant, code:schemaCodeRepere });
type ClePreuve = z.infer<typeof clePreuve>;
const PAGE_REPERES = 100;
async function catalogueReperes(db:Executeur,p:Portee,zoneId:string,carte:Composition, demandes?:ClePreuve[], recherche?:string, verrou=false) {
  const {rows:[zone]}=await db.query(`SELECT ST_X(pt) AS x,ST_Y(pt) AS y FROM
    (SELECT ST_PointOnSurface(geom) AS pt FROM geodata_zones WHERE id=$1 AND espace_id=$2
      AND NOT geometrie_reparee AND ST_YMax(geom)<85 AND ST_YMin(geom)>-85 AND ST_XMax(geom)-ST_XMin(geom)<180) z`,
    [zoneId,p.espaceId]);
  exiger(zone);
  const options:{coucheId:string;versionId:string;preuve:PreuveRepere}[]=[];
  // Couches dont la liste est coupée : l'interface le dit et la recherche atteint la suite.
  const suite:string[]=[];
  const {rows}=await db.query(`SELECT c.id,c.version_id,s.titre,v.qualification
    FROM geodata_couches c JOIN geodata_versions v ON v.id=c.version_id
    JOIN geodata_sources s ON s.id=v.source_id WHERE c.id=ANY($1::text[]) ORDER BY c.id`,
    [carte.couches.map(k=>k.coucheId)]);
  // Une preuve dont la pièce justificative est retirée n'est ni proposée ni relue ; les autres restent.
  const opposables=await declarationsOpposables(db,rows.map(c=>c.version_id as string),verrou);
  for (const c of rows) {
    const k=carte.couches.find(x=>x.coucheId===c.id && x.versionId===c.version_id);
    exiger(k);
    if(c.qualification!=="qualifiee")continue;
    const proposer=(valeur:unknown)=>{
      const lu=schemaPreuveRepere.safeParse(valeur);
      if(lu.success)options.push({coucheId:k.coucheId,versionId:k.versionId,preuve:lu.data});
    };
    proposer({statut:"illustratif",source:c.titre});
    const declarations=opposables.get(c.version_id);
    if(!declarations||k.filtre)continue;
    // Pour la validation, interroger uniquement les couples demandés sur cette
    // couche. Une liste vide ne doit jamais basculer sur la première page.
    const cibles=demandes?.filter(d=>d.coucheId===k.coucheId);
    if(cibles && !cibles.length)continue;
    const candidats=await db.query(`SELECT i.id,i.titre,i.unite,i.methode,i.nature,v.code,v.valeur,
      ST_X(o.geom) AS x,ST_Y(o.geom) AS y
      FROM geodata_indicateurs i JOIN geodata_valeurs v ON v.indicateur_id=i.id
      JOIN geodata_objets o ON o.couche_id=i.couche_id AND o.code=v.code
      JOIN geodata_zones z ON z.id=$2 AND z.espace_id=$3
      WHERE i.couche_id=$1 AND v.valeur IS NOT NULL AND v.motif_absence IS NULL
        AND NOT o.geometrie_reparee AND GeometryType(o.geom)='POINT' AND ST_Covers(z.geom,o.geom)
        AND i.id=ANY($4::text[])
        AND ($5::text[] IS NULL OR (i.id,v.code) IN (SELECT * FROM unnest($5::text[],$6::text[])))
        AND ($8::text IS NULL OR strpos(lower(i.titre),lower($8::text))>0 OR strpos(lower(v.code),lower($8::text))>0)
      ORDER BY i.id,v.code LIMIT $7`,[k.coucheId,zoneId,p.espaceId,[...declarations.keys()],
        cibles?.map(d=>d.indicateurId)??null,cibles?.map(d=>d.code)??null,cibles ? null : PAGE_REPERES+1,recherche??null]);
    if(!cibles && candidats.rows.length>PAGE_REPERES)suite.push(k.coucheId);
    for(const r of cibles ? candidats.rows : candidats.rows.slice(0,PAGE_REPERES)){
      const attestation=declarations.get(r.id);
      if(!attestation ||
        (r.nature==="calcule")!==(attestation.statut==="calcule"))continue;
      proposer({statut:attestation.statut,versionMethode:attestation.versionMethode,
        indicateurId:r.id,code:r.code,titre:r.titre,unite:r.unite,valeur:r.valeur,
        source:c.titre,methode:r.methode,position:[r.x,r.y]});
    }
  }
  return {ancre:[zone.x,zone.y],options,suite};
}

async function verifierReperes(db:Executeur,p:Portee,zoneId:string,carte:Composition,annotations:AnnotationPlan[],verrou=false){
  if(!annotations.length)return;
  const cibles=annotations.flatMap(({coucheId,repere:{preuve}})=>preuve && preuve.statut!=="illustratif"
    ? [{coucheId,indicateurId:preuve.indicateurId,code:preuve.code}] : []);
  const {options}=await catalogueReperes(db,p,zoneId,carte,cibles,undefined,verrou);
  const {rows:[r]}=await db.query(`SELECT bool_and(ST_Covers(z.geom,ST_SetSRID(ST_MakePoint(x,y),4326))) AS ok
    FROM geodata_zones z CROSS JOIN unnest($3::float8[],$4::float8[]) AS a(x,y)
    WHERE z.id=$1 AND z.espace_id=$2`,[zoneId,p.espaceId,annotations.map(a=>a.position[0]),annotations.map(a=>a.position[1])]);
  exiger(r?.ok);
  for (const a of annotations) {
    const {preuve,versionId}=a.repere;
    exiger(carte.couches.some(k=>k.coucheId===a.coucheId&&k.versionId===versionId));
    if(preuve)exiger(options.some(o=>o.coucheId===a.coucheId&&o.versionId===versionId&&canonique(o.preuve)===canonique(preuve)));
  }
}

// Pour corriger une feuille, contrôler la portée et les droits du précédent.
// Son ancien rendu peut être indisponible. Seul le nouveau contenu sera rendu.
async function precedent(db:Executeur,p:Portee,id:string){
  const {rows:[r]}=await db.query(`SELECT id,revision,etat,zone_id AS "zoneId",definition
    FROM geodata_diagrammes WHERE espace_id=$1 AND auteur_id=$2 AND id=$3
    ORDER BY revision DESC LIMIT 1 FOR SHARE`,[p.espaceId,p.auteur,id]);
  exiger(r);
  const def=lireDefinitionDiagramme(r.definition);
  exiger(def && def.id===id && def.revision===r.revision && def.demande.zone.zoneId===r.zoneId);
  await zoneCourante(db,p,r.zoneId);
  await preuves(db,p.espaceId,def.presentation.carte);
  return {zoneId:r.zoneId,revision:r.revision,etat:r.etat,analytique:def.resultats.length>0};
}

// Comme cartes.etatsDeVersions, comparer les éditions de la même source.
// Une édition peut regrouper plusieurs couches sans correspondance univoque.
// La projection ne sert qu'au contrôle de dérive du modèle, jamais au rendu
// ni à la réécriture des couples couche/version dont les droits ont été vérifiés.
async function compositionCourante(db: Executeur, espace: string, carte: Composition): Promise<Composition> {
  if (!carte.couches.length) return carte;
  const { rows } = await db.query<{ origine: string; courante: string; crs_source: string }>(
    `SELECT v.id AS origine, n.id AS courante, n.crs_source
     FROM geodata_versions v JOIN geodata_versions n ON n.source_id=v.source_id
     WHERE v.id=ANY($2::text[]) AND n.etat='publiee'
       AND n.publiee_le>coalesce(v.publiee_le,v.preparee_le)
       AND n.id ~ '^[A-Za-z0-9_-]{1,64}$'
       AND (n.espace_id=$1 OR (n.espace_id IS NULL AND ($3::boolean OR n.qualification='qualifiee')))
       AND n.droits->>'consultation'='autorise' AND n.droits->>'stockage'='autorise'
       AND n.droits->>'tuiles'='autorise' AND btrim(n.licence)<>'' AND btrim(n.attribution)<>''
     ORDER BY v.id,n.publiee_le DESC,n.id FOR SHARE OF n`,
    [espace, carte.couches.map(c => c.versionId), sourcesProvisoiresAdmises()]);
  // Un repère inconnu ne doit pas masquer une édition admissible intermédiaire.
  const versions = new Map<string, string>();
  for (const r of rows) {
    if (!versions.has(r.origine) && crsDiagramme(r.crs_source)) versions.set(r.origine, r.courante);
  }
  if (!versions.size) return carte;
  return { ...carte, couches: carte.couches.map(c => ({ ...c, versionId: versions.get(c.versionId) ?? c.versionId })) };
}

/** Chemin commun à la réouverture et aux producteurs d'aperçu et de fichiers. */
export async function chargerAvecContexte(db: Executeur, p: Portee, id: string, numero?: number, citee?: { contour: true }) {
  const { rows: [r] } = await db.query(`SELECT id,revision,nom,etat,zone_id AS "zoneId",cree_le AS "creeLe",definition,traces,feuille FROM geodata_diagrammes
    WHERE espace_id=$1 AND auteur_id=$2 AND id=$3 AND ($4::int IS NULL OR revision=$4)
    ORDER BY revision DESC LIMIT 1`, [p.espaceId,p.auteur,id,numero ?? null]);
  exiger(r);
  const vecteurs = traces.safeParse(r.traces);
  exiger(vecteurs.success);
  const page = schemaFeuillePlan.optional().safeParse(r.feuille ?? undefined);
  exiger(page.success);
  const feuille = page.data;
  const def = lireDefinitionDiagramme(r.definition);
  exiger(def && def.id === id && def.revision === r.revision && def.demande.zone.zoneId === r.zoneId);
  // Relecture d'une référence citée (Studio 05, migration 0183) : la zone vaut à la révision citée si son contour n'a
  // pas changé depuis ; l'éditeur et l'export gardent la révision courante.
  const zone = await zoneCourante(db,p,r.zoneId,citee ? def.demande.zone.revision : undefined);
  const couches = await preuves(db,p.espaceId,def.presentation.carte);
  exiger(def.gabarit.id===(feuille?.gabarit??"libre") && def.gabarit.version==="1");
  await verifierFeuille(db,p,zone,def.presentation.carte,couches,feuille);
  const { resultatLocal, ...preuve } = await relirePreuve(db,p,def,couches,zone);
  const annotations=def.presentation.annotations.filter((a):a is AnnotationPlan=>"repere" in a);
  exiger(annotations.length===def.presentation.annotations.length);
  await verifierReperes(db,p,r.zoneId,def.presentation.carte,annotations);
  const portee = { espaceId:p.espaceId, cloisonId:p.auteur };
  const contexte: ContexteDiagramme = {
    portee, usage:"consultation", verdict:{ portee, usage:"consultation", diagrammeId:id,
      revision:r.revision, reference:"lecture-gde" },
    demande:{ ...def.demande, zone }, gabarit:def.gabarit,
    composition:await compositionCourante(db,p.espaceId,def.presentation.carte),
    ...preuve, empreinteEntrees: s => createHash("sha256").update(s).digest("hex"),
  };
  const lu = rouvrirDiagramme(def, contexte);
  // Le modèle ne propose une actualisation qu'après contrôle des droits et des preuves.
  if (lu.etat === "indisponible" && lu.actualisationVolontaire) {
    const cause = zone.revision !== def.demande.zone.revision ? "zone" : "couche";
    throw new Refus({ code:"actualisation_requise", cause, revisionZone:zone.revision });
  }
  exiger(lu.etat === "disponible");
  const diagramme = { id, revision:def.revision, etat:r.etat, nom:r.nom, zoneId:r.zoneId, revisionZone:zone.revision,
    ...(def.resultats.length?{definition:def}:{}),...(annotations.length?{annotations}:{}),carte:def.presentation.carte, traces:vecteurs.data, ...(feuille?{feuille}:{}), mode:def.presentation.masque, creeLe:r.creeLe };
  return { diagramme, definition: lu.definition, contexte, empreinteEntrees: lu.empreinteEntrees, resultatLocal };
}

export async function charger(db: Executeur, p: Portee, id: string, numero?: number, citee?: { contour: true }) {
  return (await chargerAvecContexte(db, p, id, numero, citee)).diagramme;
}

// La zone a été modifiée depuis la saisie : l'interface doit relire la zone avant d'enregistrer.
async function zoneAttendue(db: Executeur, p: Portee, zoneId: string, attendue: number) {
  const zone = await zoneCourante(db,p,zoneId);
  if (zone.revision !== attendue) throw new Refus({ code:"actualisation_requise", cause:"zone", revisionZone:zone.revision });
  return zone;
}

async function zoneCourante(db: Executeur, p: Portee, zoneId: string, citee?: number) {
  const { rows:[z] } = await db.query(`SELECT revision,revision_geometrie FROM geodata_zones WHERE id=$1 AND espace_id=$2
    AND nature='zone' AND etat='active' AND crs='EPSG:4326' FOR SHARE`, [zoneId,p.espaceId]);
  exiger(z);
  const revision = citee !== undefined && memeContour(z, citee) ? citee : z.revision as number;
  return { zoneId, revision, crsSource:"OGC:CRS84" as const };
}

// Une composition autonome est identifiée par le couple diagramme/révision.
// Aucune écriture dans la carte d'origine ni dans l'étude.
async function ajouter(db: Executeur,p: Portee,s: Saisie,publier=false,cle?: string) {
  const zone = await zoneAttendue(db,p,s.zoneId,s.revisionZone);
  const validation = validerComposition(s.carte);
  exiger(validation.ok);
  const carte = validation.composition;
  const couches = await preuves(db,p.espaceId,carte);
  await verifierFeuille(db,p,zone,carte,couches,s.feuille);
  await verifierReperes(db,p,s.zoneId,carte,s.annotations??[],true);
  const id = s.precedent?.id ?? idDuDiagramme(p,cle);
  const numero = (s.precedent?.revision ?? 0) + 1;
  const appliquee=lireDefinitionDiagramme(s.definition);
  if(s.definition!==undefined && (!appliquee || !appliquee.resultats.length ||
      appliquee.gabarit.id!==s.feuille?.gabarit || appliquee.gabarit.version!==s.feuille.version ||
      canonique(appliquee.demande.zone)!==canonique(zone)))
    throw new PreuveInvalide("preuve_alteree");
  const definition = lireDefinitionDiagramme({
    format: FORMAT_DIAGRAMME, id, revision:numero, gabarit:{ id:s.feuille?.gabarit??"libre", version:"1" },
    demande:{ format:"geospatial-diagram-reference/1", zone, composition:{ carteId:id,revision:numero },
      methode:{id:"plan-2d",version:"1"} },
    sources:couches.map(c=>c.source), decoupage:{mode:"aucun"}, disponibilite:{etat:"disponible"},
    resultats:[],
    ...(appliquee ? {demande:appliquee.demande,sources:appliquee.sources,
      decoupage:appliquee.decoupage,resultats:appliquee.resultats} : {}),
    presentation:{carte,legende:[],masque:s.mode,projection:"mercator",espacementM:0,annotations:s.annotations??[],
      // Récit enregistré avec le diagramme (GDE-L13) : ses calques sont contrôlés par le contrat, il n'entre dans aucun calcul.
      ...(appliquee?.presentation.timeline ? {timeline:appliquee.presentation.timeline} : {}),
      // Point de vue 3D enregistré avec le diagramme (GEO-100) : présentation seulement.
      ...(appliquee?.presentation.vue ? {vue:appliquee.presentation.vue} : {})},
  });
  if(appliquee && !definition)throw new PreuveInvalide("preuve_alteree");
  exiger(definition);
  if(appliquee)await relirePreuve(db,p,definition,couches,zone);
  const ins = await db.query(`INSERT INTO geodata_diagrammes
    (espace_id,auteur_id,id,revision,zone_id,nom,etat,definition,traces,feuille)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10::jsonb) ON CONFLICT DO NOTHING`,
    [p.espaceId,p.auteur,id,numero,s.zoneId,s.nom,publier?"publie":"brouillon",JSON.stringify(definition),
      JSON.stringify(s.traces),s.feuille?JSON.stringify(s.feuille):null]);
  // Demande renvoyée après une réponse perdue : sa propre révision est rendue. Un contenu différent reste un conflit.
  if (!ins.rowCount && cle && await dejaEnregistree(db,p,{id,numero,nom:s.nom,definition,traces:s.traces,feuille:s.feuille})) return charger(db,p,id,numero);
  if (!ins.rowCount) throw new Refus({ code:"conflit", revisionCourante:(await precedent(db,p,id)).revision });
  return charger(db,p,id,numero);
}

/** Sans clé de demande lisible, l'identifiant est neuf ; la même demande du même auteur rend toujours le même. */
const idDuDiagramme=(p: Portee,cle: string|undefined)=>idDeDemande("gdd",JSON.stringify([p.espaceId,p.auteur]),cle);
const cleDemande=(req: Request)=>{const c=req.get("idempotency-key");return c&&/^[A-Za-z0-9_-]{8,100}$/.test(c)?c:undefined;};
async function dejaEnregistree(db: Executeur,p: Portee,d: {id:string;numero:number;nom:string;definition:unknown;traces:unknown;feuille:unknown}) {
  const {rows:[r]}=await db.query(`SELECT nom,etat,definition,traces,feuille FROM geodata_diagrammes
    WHERE espace_id=$1 AND auteur_id=$2 AND id=$3 AND revision=$4`,[p.espaceId,p.auteur,d.id,d.numero]);
  const contenu=(nom: unknown,...x: unknown[])=>canonique([nom,JSON.parse(JSON.stringify(x.map(v=>v??null)))]);
  return !!r && r.etat==="brouillon" && contenu(r.nom,r.definition,r.traces,r.feuille)===contenu(d.nom,d.definition,d.traces,d.feuille);
}

/** Champs fautifs d'une demande (F5-013) : leur nom seulement, jamais la valeur reçue. */
const champsInvalides=(e: z.ZodError)=>[...new Set(e.issues.flatMap(i=>i.code==="unrecognized_keys"&&!i.path.length?i.keys:i.path.length?[String(i.path[0])]:[]))];
const MESSAGES_INVALIDES: Readonly<Record<string,string>>={
  nom:"Diagramme invalide : le nom compte de 1 à 120 caractères.",
  zoneId:"Diagramme invalide : la zone est illisible.", revisionZone:"Diagramme invalide : la révision de la zone est illisible.",
  mode:"Diagramme invalide : le cadre est inconnu.", traces:"Diagramme invalide : les tracés sont illisibles.",
  feuille:"Diagramme invalide : la feuille est illisible.", annotations:"Diagramme invalide : une annotation est illisible.",
  precedent:"Diagramme invalide : la révision précédente est illisible.", attendue:"Diagramme invalide : la révision à publier est illisible.",
};
const messageInvalide=(e: z.ZodError)=>{const [c]=champsInvalides(e);return (c!==undefined&&Object.hasOwn(MESSAGES_INVALIDES,c)&&MESSAGES_INVALIDES[c])||"Diagramme invalide.";};

async function traiter(req: Request,res: Response,action:(db: Executeur,p: Portee)=>Promise<unknown>) {
  const auteur=req.user!.id;
  const espace=await espacePersonnel(auteur);
  try {
    const resultat=await transactionDiagramme({espaceId:espace.id,auteur},action);
    res.json(resultat);
  } catch(e) {
    if (e instanceof z.ZodError) return erreur(res,400,"invalid_input",messageInvalide(e),{champs:champsInvalides(e)});
    if(e instanceof PreuveInvalide) return erreur(res,422,"resultat_indisponible",MESSAGE_PREUVE_ALTEREE,{motif:e.motif});
    if (e instanceof FeuilleIndisponible) return erreur(res,422,"feuille_indisponible",e.message,{motif:e.motif});
    if (!(e instanceof Refus)) throw e;
    const m=e.motif;
    if (!m) return erreur(res,404,"indisponible","Diagramme indisponible.");
    if (m.code==="conflit") return erreur(res,409,m.code,"Une autre révision a été enregistrée.",{revisionCourante:m.revisionCourante});
    if (m.code==="actualisation_requise") {
      const messages = {
        zone: "La zone a changé : relisez-la avant d'enregistrer.",
        couche: "Une nouvelle édition de la source est disponible.",
        composition: "La carte d'origine a changé : relancez le calcul",
      };
      return erreur(res,409,m.code,messages[m.cause],{cause:m.cause,revisionZone:m.revisionZone});
    }
    erreur(res,409,m.code,"Publication figée : enregistrez un nouveau brouillon.",{revision:m.revision});
  }
}

diagrammesRouter.get("/diagrammes",(req,res)=>traiter(req,res,async(db,p)=>{
  const zoneId=identifiant.parse(req.query.zoneId);
  await zoneCourante(db,p,zoneId);
  const {rows}=await db.query(`SELECT id,revision,nom,etat,zone_id AS "zoneId",cree_le AS "creeLe",definition#>>'{demande,zone,revision}' AS "revisionZone"
    FROM geodata_diagrammes WHERE espace_id=$1 AND auteur_id=$2 AND zone_id=$3 ORDER BY cree_le DESC,revision DESC`,
    [p.espaceId,p.auteur,zoneId]);
  // `demande` : la création portant cette clé a-t-elle abouti ? (réponse perdue, relue par l'écran avant de réessayer)
  if(req.query.demande===undefined)return { revisions:rows };
  const cree=idDuDiagramme(p,z.string().regex(/^[A-Za-z0-9_-]{8,100}$/).parse(req.query.demande));
  return { revisions:rows, demande:rows.some(r=>r.id===cree)?cree:null };
}));
diagrammesRouter.post("/diagrammes/reperes",(req,res)=>traiter(req,res,async(db,p)=>{
  const s=entree.pick({zoneId:true,revisionZone:true,carte:true}).extend({references:z.array(clePreuve).max(100).optional(),
    recherche:z.string().trim().max(120).optional()}).parse(req.body);
  await zoneAttendue(db,p,s.zoneId,s.revisionZone);
  const v=validerComposition(s.carte);
  exiger(v.ok);
  await preuves(db,p.espaceId,v.composition);
  const liste=await catalogueReperes(db,p,s.zoneId,v.composition,undefined,s.recherche||undefined);
  // Rouvrir un repère hors page sans confondre pagination et retrait de preuve.
  if(s.references?.length){
    const {options}=await catalogueReperes(db,p,s.zoneId,v.composition,s.references);
    const connus=new Set(liste.options.map(o=>canonique(o)));
    liste.options.push(...options.filter(o=>!connus.has(canonique(o))));
  }
  return liste;
}));
diagrammesRouter.get("/diagrammes/terrains",(req,res)=>traiter(req,res,async(db,p)=>{
  const zone = await zoneAttendue(db,p,identifiant.parse(req.query.zoneId),revision.parse(Number(req.query.revisionZone)));
  return { jeux:await terrains(db,p,zone.zoneId) };
}));
diagrammesRouter.get("/diagrammes/:id/:numero",(req,res)=>traiter(req,res,(db,p)=>
  charger(db,p,identifiant.parse(req.params.id),revision.parse(Number(req.params.numero)))));
/**
 * PLA-517 : composition enregistrée, avec la zone telle qu'elle était. Lecture seule, réservée à l'auteur dans son espace ;
 * la zone doit rester active et chaque source, même masquée, lisible avec les droits d'aujourd'hui. Aucune preuve, aucun
 * repère ni aucune feuille n'est relu : ils sont seulement signalés comme non repris.
 */
export type LectureEpoque = { etat: "non_conservee"; revisionZone: number } | {
  etat: "disponible"; id: string; revision: number; nom: string; creeLe: unknown; carte: Composition; traces: z.infer<typeof traces>;
  mode: DefinitionDiagramme["presentation"]["masque"]; nonRepris: boolean;
  zone: { id: string; nature: "zone"; nom: string; revision: number; geometrie: unknown };
};
diagrammesRouter.get("/diagrammes/:id/:numero/epoque",(req,res)=>traiter(req,res,async(db,p):Promise<LectureEpoque>=>{
  const id=identifiant.parse(req.params.id), numero=revision.parse(Number(req.params.numero));
  const {rows:[r]}=await db.query(`SELECT d.revision,d.nom,d.cree_le AS "creeLe",d.definition,d.traces,d.feuille IS NOT NULL AS feuille,
      d.zone_id AS "zoneId",z.nom AS "nomZone"
    FROM geodata_diagrammes d JOIN geodata_zones z ON z.id=d.zone_id AND z.espace_id=d.espace_id
    WHERE d.espace_id=$1 AND d.auteur_id=$2 AND d.id=$3 AND d.revision=$4`,[p.espaceId,p.auteur,id,numero]);
  exiger(r);
  const def=lireDefinitionDiagramme(r.definition), lues=traces.safeParse(r.traces);
  exiger(def && def.id===id && def.revision===numero && def.demande.zone.zoneId===r.zoneId && lues.success);
  await zoneCourante(db,p,r.zoneId);
  await preuves(db,p.espaceId,def.presentation.carte);
  const revisionZone=def.demande.zone.revision;
  const {rows:[forme]}=await db.query(sqlContourForme(),[r.zoneId,p.espaceId,revisionZone]);
  if(!forme)return {etat:"non_conservee",revisionZone};
  return {etat:"disponible",id,revision:numero,nom:r.nom,creeLe:r.creeLe,carte:def.presentation.carte,traces:lues.data,mode:def.presentation.masque,
    nonRepris:r.feuille || def.presentation.annotations.length>0,
    zone:{id:r.zoneId,nature:"zone",nom:r.nomZone,revision:revisionZone,geometrie:forme.geometrie}};
}));
// Une ouverture de la vue 3D = une lecture ; tourner, zoomer ou écarter les calques n'en demande aucune.
// Vingt ouvertures par minute sont déjà un usage soutenu : la limite en laisse passer le triple.
const debitAxonometrie = debitParCompte("gde-axonometrie", "GEODATA_AXONOMETRIE_RATE_LIMIT", 60,
  "Trop d'ouvertures de la vue 3D : réessayez dans une minute.");
diagrammesRouter.get("/diagrammes/:id/:numero/axonometrie",debitAxonometrie,(req,res)=>traiter(req,res,async(db,p):Promise<LectureAxonometrieTransmise>=>{
  const { diagramme, definition, contexte, resultatLocal, empreinteEntrees } = await chargerAvecContexte(
    db,p,identifiant.parse(req.params.id),revision.parse(Number(req.params.numero)));
  const lu = await lireGeometriesQualifiees(db, definition, contexte, resultatLocal, diagramme.nom, p.triangulations);
  if (lu.etat !== "disponible") return lu;
  const { empreinteEntrees: _empreinte, ...contexteTransmis } = contexte;
  const centre = await centreLocal(db, p.espaceId, diagramme.zoneId);
  return { etat: "disponible", definition, contexte: contexteTransmis, empreinteEntrees, geometries: { ...lu.geometries, centre } };
}));
diagrammesRouter.post("/diagrammes",(req,res)=>traiter(req,res,async(db,p)=>{
  const saisie=entree.parse(req.body), cle=cleDemande(req);
  if (saisie.precedent) {
    const actuel=await precedent(db,p,saisie.precedent.id);
    if (actuel.zoneId!==saisie.zoneId) {
      exiger(actuel.analytique);
      // Ne signaler la rupture de preuve qu’après contrôle de l’accès à la zone cible.
      await zoneAttendue(db,p,saisie.zoneId,saisie.revisionZone);
      throw new PreuveInvalide("preuve_alteree");
    }
    // Demande renvoyée : si la révision suivante est la sienne, l'insertion la retrouve ; sinon c'est un conflit.
    const renvoyee=!!cle && actuel.etat==="brouillon" && actuel.revision===saisie.precedent.revision+1;
    if (actuel.revision!==saisie.precedent.revision && !renvoyee) throw new Refus({ code:"conflit", revisionCourante:actuel.revision });
    if (actuel.etat!=="brouillon") throw new Refus({ code:"publie_fige", revision:actuel.revision });
    if(actuel.analytique && saisie.definition===undefined)throw new PreuveInvalide("preuve_alteree");
  }
  return ajouter(db,p,saisie,false,cle);
}));
diagrammesRouter.post("/diagrammes/:id/publier",(req,res)=>traiter(req,res,async(db,p)=>{
  const {attendue}=z.strictObject({attendue:revision}).parse(req.body);
  const actuel=await charger(db,p,identifiant.parse(req.params.id));
  // Réponse perdue à la publication : la révision suivante, publiée, est celle que cette demande a figée.
  if(actuel.etat==="publie" && actuel.revision===attendue+1) return actuel;
  if(actuel.revision!==attendue) throw new Refus({ code:"conflit", revisionCourante:actuel.revision });
  if(actuel.etat!=="brouillon") throw new Refus({ code:"publie_fige", revision:actuel.revision });
  return ajouter(db,p,{...actuel,mode:actuel.mode ?? "rectangle",precedent:{id:actuel.id,revision:attendue}},true);
}));

// GDE-L12b-0 : un module consommateur (Studio 05) désigne une révision publiée sans copie.
// GeoData relit tout à chaque ouverture ; la lecture reste privée à l'auteur (D1).
// La liste est bornée avant validation : `suite` dit qu'au-delà des MAX_PUBLIES plus récentes, d'autres révisions
// publiées existent. Une révision dont la définition ne se relit plus n'est jamais listée ni silencieusement omise :
// `indisponibles` la compte avec son motif, sans nom, identifiant ni contenu.
export const MAX_PUBLIES = 200;
export type IndisponiblesPublies = { nombre: number; motif: "preuve_alteree" } | null;
diagrammesRouter.get("/diagrammes/publies",(req,res)=>traiter(req,res,async(db,p)=>{
  const zoneId=identifiant.parse(req.query.zoneId);
  await zoneCourante(db,p,zoneId);
  const {rows}=await db.query(`SELECT id,revision,nom,cree_le AS "creeLe",definition FROM geodata_diagrammes
    WHERE espace_id=$1 AND auteur_id=$2 AND zone_id=$3 AND etat='publie'
    ORDER BY cree_le DESC,id,revision DESC LIMIT $4`,[p.espaceId,p.auteur,zoneId,MAX_PUBLIES+1]);
  const publies: { nom: string; creeLe: unknown; reference: NonNullable<ReturnType<typeof referenceDe>> }[] = [];
  let illisibles = 0;
  for (const r of rows.slice(0, MAX_PUBLIES)) {
    const reference = referenceDe(r.definition, r.id, r.revision);
    if (reference) publies.push({ nom: r.nom as string, creeLe: r.creeLe, reference });
    else illisibles++;
  }
  const indisponibles: IndisponiblesPublies = illisibles ? { nombre: illisibles, motif: "preuve_alteree" } : null;
  return { publies, suite: rows.length > MAX_PUBLIES, indisponibles };
}));

export async function relireReference(db: Executeur, p: Portee, ref: ReferenceDiagramme) {
  const indisponible = (motif: MotifRelecture) => ({ etat: "indisponible" as const, motif });
  const { rows: [r] } = await db.query(`SELECT etat,definition FROM geodata_diagrammes
    WHERE espace_id=$1 AND auteur_id=$2 AND id=$3 AND revision=$4`, [p.espaceId, p.auteur, ref.id, ref.revision]);
  if (!r) return indisponible("absent");
  if (r.etat !== "publie") return indisponible("non_publie");
  const lue = referenceDe(r.definition, ref.id, ref.revision);
  if (!lue) return indisponible("preuve_alteree");
  if (lue.empreinte !== ref.empreinte) return indisponible("empreinte_divergente");
  if (lue.zone.id !== ref.zone.id || lue.zone.revision !== ref.zone.revision) return indisponible("zone_divergente");
  try {
    // Même chemin que la réouverture : zone courante, droits des couches, feuille, preuve L02 et repères.
    return { etat: "disponible" as const, reference: lue, diagramme: await charger(db, p, ref.id, ref.revision, { contour: true }) };
  } catch (e) {
    if (e instanceof Refus) return indisponible(e.motif?.code === "actualisation_requise" ? "actualisation_requise" : "indisponible");
    if (e instanceof PreuveInvalide) return indisponible("preuve_alteree");
    if (e instanceof FeuilleIndisponible) return indisponible("feuille_indisponible");
    throw e;
  }
}
diagrammesRouter.post("/diagrammes/relecture",(req,res)=>traiter(req,res,(db,p)=>
  relireReference(db,p,referenceDiagramme.parse(req.body))));

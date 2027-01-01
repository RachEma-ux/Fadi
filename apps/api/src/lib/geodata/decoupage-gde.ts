import { createHash } from "node:crypto";
import {
  canonique, lireDefinitionDiagramme, lireDroits, resoudreDiagrammeCE01, rouvrirDiagramme, verifierUsage,
  type ContexteDiagramme, type DefinitionDiagramme, type PorteeDiagramme, type ResultatAnalytiqueDiagramme,
  type SourceDiagramme,
} from "@parcours/geodata-model";
import type { Executeur } from "./acces.js";
import { BUDGET_GDE, intersecter } from "./intersection-gde.js";
import { exiger, perimetre } from "./perimetre-gde.js";
import { contourDeRevisionSql } from "./zone-contour.js";

export const METHODE_GDE = { id: "gde-intersection-laea", version: "2" } as const;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const crs84 = new Set(["OGC:CRS84", "CRS84", "WGS 84 (CRS84)", "WGS 84 (CRS84, RFC 7946)"]);

/** Les données de référence 2D sont stockées en longitude/latitude. L'origine du plan local
 * vaut (0,0,0) par définition de la transformation, sans créer une altitude au sol. */
export function spatialGDE(crs: string): SourceDiagramme["spatial"] {
  exiger(crs84.has(crs) || crs === "EPSG:4326", "crs");
  return { crsSource: crs === "EPSG:4326" ? crs : "OGC:CRS84", unite: "deg",
    ...(crs === "EPSG:4326" ? { transformationZone: { id: "axes-rfc7946", version: "1" } } : {}),
    vertical: { etat: "sans objet" }, repereLocal: { id: "laea-zone", origine: [0,0,0],
      axes: ["E","N","Z"], unite: "m", transformation: { id: "laea-wgs84-zone", version: "1" } } };
}

export function lireCalculGDE(entree: unknown, relire: boolean) {
  const d = lireDefinitionDiagramme(entree);
  exiger(d && d.demande.methode.id === METHODE_GDE.id && d.demande.methode.version === METHODE_GDE.version &&
    d.disponibilite.etat === "disponible" && d.decoupage.mode === "zone" && d.decoupage.unite === "m" &&
    d.sources.some(s => s.analytique) && d.resultats.length === (relire ? 1 : 0), "definition");
  return { d, toleranceM: d.decoupage.tolerance };
}

interface HoteGDE extends PorteeDiagramme {
  versionsPubliees: (ids: string[]) => Promise<boolean>;
}

async function resoudre(db: Executeur, portee: HoteGDE, d: DefinitionDiagramme, preuves: readonly ResultatAnalytiqueDiagramme[]) {
  const { espaceId, cloisonId } = portee;
  const { zone, composition } = d.demande;
  const { rows: [carte] } = await db.query(`SELECT c.composition FROM geodata_cartes c
    JOIN geodata_espaces e ON e.id=c.espace_id JOIN geodata_zones z ON z.espace_id=e.id
    WHERE e.id=$1 AND e.type='personnel' AND e.etat='actif' AND e.proprietaire_id=$2 AND c.id=$3 AND c.revision=$4
      AND c.etat='active' AND z.id=$5 AND ${contourDeRevisionSql("z","$6")} AND z.etat='active' AND z.nature='zone'
    FOR SHARE OF c,e,z`, [espaceId,cloisonId,composition.carteId,composition.revision,zone.zoneId,zone.revision]);
  exiger(carte);
  const versions = d.sources.map(s => s.versionId);
  exiger(await portee.versionsPubliees(versions));
  const { rows } = await db.query(`SELECT c.id, c.type_geometrie, c.nombre_objets, v.id AS version_id, v.source_id, v.empreinte,
      v.droits, v.licence, v.attribution, v.crs_source FROM geodata_couches c
    JOIN geodata_versions v ON v.id=c.version_id
    JOIN geodata_sources s ON s.id=v.source_id
    WHERE c.id=ANY($2::text[]) AND v.id=ANY($3::text[]) AND v.etat='publiee'
      AND (v.espace_id IS NULL OR v.espace_id=$1)
      -- Registre révocable indépendamment des versions. Exclu du calcul et de la relecture.
      AND NOT EXISTS (SELECT 1 FROM geodata_prix_sources p WHERE s.espace_id IS NULL AND p.fiche_geodata=s.cle)
    ORDER BY c.id FOR SHARE OF c,v,s`, [espaceId,d.sources.map(s => s.coucheId),versions]);
  exiger(rows.length === d.sources.length);
  const couches = rows.map(r => {
    const droits = lireDroits(r.droits);
    const analytique = d.sources.some(s => s.coucheId === r.id && s.analytique);
    // Des géométries de référence découpées sont restituées. Ce service n'est pas une voie d'export.
    if (analytique) {
      exiger(verifierUsage(droits,"stockage").ok && verifierUsage(droits,"telechargement").ok);
      exiger(r.nombre_objets !== 0, "couche_vide");
      exiger(r.nombre_objets > 0 && ["point","ligne","polygone","mixte"].includes(r.type_geometrie));
    }
    const ref = { coucheId: r.id as string, versionId: r.version_id as string };
    const source: SourceDiagramme = { ...ref, empreinte: r.empreinte, analytique, spatial: spatialGDE(r.crs_source) };
    return { ...ref, source, sourceId: r.source_id as string, type: r.type_geometrie as string, droits, attribution: r.attribution as string, licence: r.licence as string };
  });
  const acces = { espaceId, cloisonId };
  const ce = await resoudreDiagrammeCE01(d.demande,acces,"calcul",{
    peutLire: async p => p.espaceId === espaceId && p.cloisonId === cloisonId,
    methode: ref => ref.id === METHODE_GDE.id && ref.version === METHODE_GDE.version,
    zone: async () => zone, composition: async () => ({ ref: composition, contenu: carte.composition }),
    couche: async (_,ref) => couches.find(c => c.coucheId === ref.coucheId && c.versionId === ref.versionId) ?? null,
  });
  exiger(ce.genre === "pret");
  const contexte: ContexteDiagramme = { portee: acces, usage: "calcul",
    verdict: { portee: acces, usage: "calcul", diagrammeId: d.id, revision: d.revision, reference: "gde-l02" },
    demande: d.demande, gabarit: d.gabarit, composition: carte.composition, couches, resultats: preuves, empreinteEntrees: sha };
  const resolution = rouvrirDiagramme(d, contexte);
  exiger(resolution.etat === "disponible");
  const sources = couches.filter(c => c.source.analytique).map(c => ({
    sourceId: c.sourceId, type: c.type, ...c.source, licence: c.licence, attribution: c.attribution,
  })).sort((a,b) => a.coucheId < b.coucheId ? -1 : 1);
  return { sources, empreinteEntrees: resolution.empreinteEntrees };
}

/** Appel exclusivement dans la transaction de l'hôte. Aucun rendu, aucun calcul à la relecture. */
export async function decouperGDE(db: Executeur, portee: HoteGDE, entree: unknown, relire: boolean, annule: () => boolean) {
  const debut = performance.now();
  const verifier = () => {
    exiger(!annule(), "annule");
    exiger(performance.now()-debut < BUDGET_GDE.dureeMs, "budget");
  };
  const { d, toleranceM } = lireCalculGDE(entree,relire);
  const { espaceId, cloisonId } = portee;
  const { zone, composition } = d.demande;
  const ref = d.resultats[0];
  verifier();
  if (ref) {
    exiger(ref.version === String(zone.revision) && ref.id === sha(canonique([espaceId,cloisonId,ref.empreinteEntrees,ref.empreinte])));
    const { rows: [r] } = await db.query(`SELECT resultat, reference FROM geodata_decoupages
      WHERE espace_id=$1 AND auteur_id=$2 AND id=$3 AND revision=$4`, [espaceId,cloisonId,ref.id,ref.version]);
    exiger(r && canonique(ref) === canonique(r.reference));
    const { sources } = await resoudre(db,portee,d,[r.reference]);
    exiger(sha(canonique(r.resultat)) === ref.empreinte &&
      canonique(r.resultat.sources) === canonique(sources) &&
      canonique(r.resultat.composition) === canonique(composition));
    verifier();
    return { reference: ref, resultat: r.resultat };
  }
  const { sources, empreinteEntrees } = await resoudre(db,portee,d,[]);
  verifier();
  const { geom, projection, cercle } = await perimetre(db,espaceId,zone.zoneId,zone.revision,toleranceM);
  const calcul = await intersecter(db,geom,projection,sources.map(s => s.coucheId));
  verifier();
  const resultat = { zone, composition, sources, methode: METHODE_GDE, projection, cercle, toleranceM,
    uniteAire: "m²", uniteLongueur: "m", ...calcul };
  const contenu = canonique(resultat);
  exiger(Buffer.byteLength(contenu) <= BUDGET_GDE.octets, "budget");
  const empreinte = sha(contenu);
  const reference: ResultatAnalytiqueDiagramme = {
    id: sha(canonique([espaceId,cloisonId,empreinteEntrees,empreinte])), version: String(zone.revision),
    empreinte, empreinteEntrees, artefacts: [],
  };
  // G5-006 : un registre des prix importé entre ce contrôle et la fin de la transaction ne bloque pas le calcul. Son
  // import n'attend pas un calcul de 30 s, et le résultat vaut celui d'un calcul fini juste avant l'import. Il ne sert
  // plus ensuite : chaque relecture refait `resoudre`, qui exclut la source (témoin « registre prix même actif »).
  const courant = await resoudre(db,portee,d,[]);
  exiger(canonique(courant) === canonique({ sources, empreinteEntrees }));
  verifier();
  await db.query(`INSERT INTO geodata_decoupages(espace_id,auteur_id,id,revision,reference,resultat)
    VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb)
    ON CONFLICT (espace_id,auteur_id,id,revision) DO NOTHING`,
    [espaceId,cloisonId,reference.id,reference.version,JSON.stringify(reference),contenu]);
  verifier();
  return { reference, resultat };
}

import { isDeepStrictEqual } from "node:util";
import { espacementMetrique, lireDroits, validerQualification, type DroitsVersion, type PointGeographique } from "@parcours/geodata-model";
import { empreinteAttendue, type EmpreintesFiche } from "./empreinte-fiche.js";
import { profilTerrain, ServiceRefuse, type Executeur } from "./terrain/services.js";
import type { StockageTerrain } from "./terrain/stockage.js";

type Point = PointGeographique;
type Controle = { reference: string; point: Point; cible: { repere: "local"; x: number; y: number } };
const paire = (p: Point): [number, number] => [p.lon, p.lat];

/** Copie privée, y compris les tableaux et sous-objets. Aucun gel des objets de l’appelant. */
function figer<T>(valeur: T): T {
  if (valeur && typeof valeur === "object" && !Object.isFrozen(valeur)) {
    Object.freeze(valeur);
    for (const v of Object.values(valeur)) figer(v);
  }
  return valeur;
}

interface Edition { versionId: string; empreinte: string }

export interface DemandePlacement {
  /** Sommet explicite de la géométrie de référence, jamais un centroïde supposé. */
  objet: Edition & {
    source: string; fiche: string; code: string; ancre: Point;
    theme: "bati" | "routes" | "vegetation" | "modeles-importes";
  };
  terrain: Edition & { finProfil: Point; pas: number };
  repere: {
    origine: Point; nord: number; zero: number | null; systemeVertical: string;
    axes: "lon-lat"; unite: "m"; emprise: { sudOuest: Point; nordEst: Point };
    toleranceM: number; controles: readonly Controle[];
    releve: {
      chemin: string; empreinte: string;
      /** Fiche officielle à la racine, distincte du fichier de mesures. */
      fiche: { chemin: string; empreinte: string };
    };
  };
}

const bloquer = (motif: string) => ({ etat: "blocage qualifié", valeur: null, motif } as const);
const texte = (s: string) => typeof s === "string" && s.trim().length > 0;
const sha = (s: string) => typeof s === "string" && /^[a-f0-9]{64}$/.test(s);
const usages = ["consultation", "stockage", "calcul", "commercial"] as const;
function permis(...declarations: unknown[]) {
  const droits = declarations.map(lireDroits);
  return usages.every(usage => droits.every(d => d[usage] === "autorise"));
}

function controler({ objet, terrain, repere: r }: DemandePlacement) {
  if (!r || r.axes !== "lon-lat" || r.unite !== "m" || !texte(r.systemeVertical) || !Number.isFinite(r.zero)
    || !Number.isFinite(r.nord) || r.nord < 0 || r.nord >= 360 || !Number.isFinite(r.toleranceM) || r.toleranceM < 0
    || !r.releve || !texte(r.releve.chemin) || !sha(r.releve.empreinte)) return null;
  const geo = (p: Point) => p?.repere === "geographic" && Number.isFinite(p.lon) && Number.isFinite(p.lat);
  if (!r.emprise || !geo(r.emprise.sudOuest) || !geo(r.emprise.nordEst)) return null;
  const { lon: o, lat: s } = r.emprise.sudOuest;
  const { lon: e, lat: n } = r.emprise.nordEst;
  const dedans = (p: Point) => geo(p) && p.lon >= o && p.lon <= e && p.lat >= s && p.lat <= n;
  if (o < -180 || e > 180 || s <= -90 || n >= 90 || o >= e || s >= n || e - o >= 180
    || !dedans(r.origine) || !dedans(objet.ancre) || !dedans(terrain.finProfil)
    || (objet.ancre.lon === terrain.finProfil.lon && objet.ancre.lat === terrain.finProfil.lat)
    || !Array.isArray(r.controles) || r.controles.length < 2) return null;
  // Plan tangent WGS 84 de l’origine, tourné du nord vrai comme dans le repère A10.
  const angle = r.nord * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const projeter = ({ lon, lat }: Point) => {
    const { pasX: est, pasY: nord } = espacementMetrique(r.origine.lat, lon - r.origine.lon, lat - r.origine.lat);
    return { x: est * cos + nord * sin, y: -est * sin + nord * cos };
  };
  const distincts = new Set<string>();
  const references = new Set<string>();
  const cibles = new Set<string>();
  let ecartMax = 0;
  for (const c of r.controles) {
    if (!c || !dedans(c.point) || !texte(c.reference) || c.cible?.repere !== "local"
      || !Number.isFinite(c.cible.x) || !Number.isFinite(c.cible.y)) return null;
    references.add(c.reference.trim());
    distincts.add(paire(c.point).join(","));
    cibles.add([c.cible.x, c.cible.y].join(","));
    const p = projeter(c.point);
    ecartMax = Math.max(ecartMax, Math.hypot(p.x - c.cible.x, p.y - c.cible.y));
  }
  if (references.size !== r.controles.length || distincts.size < 2 || cibles.size < 2 || !(ecartMax <= r.toleranceM)) return null;
  return { repere: "local" as const, ...projeter(objet.ancre), ecartMax, projeter };
}

type FicheArchivee = EmpreintesFiche & { version: { qualification?: unknown; droits?: unknown } };

function ficheQualifiee(fiche: FicheArchivee, empreinte: string) {
  const q = validerQualification(fiche.version.qualification);
  return q.ok && q.qualification.etat === "qualifiee" && empreinteAttendue(fiche) === empreinte;
}

type LignePreuve = {
  edition_mesure: string; pieces: FicheArchivee; fiche_mesure: FicheArchivee; empreinte_mesure: string;
  fichier: string; archive: string; licence: string; attribution: string; droits: DroitsVersion;
  droits_releve: unknown; droits_mesure: unknown;
};

export const SQL_PREUVE = `
    SELECT fiche AS pieces, mesure.id AS edition_mesure, d.chemin AS fichier, d.empreinte AS archive, v.licence, v.attribution, v.droits,
      fiche_mesure, mesure.empreinte AS empreinte_mesure, releve->'droits' AS droits_releve, mesure.droits AS droits_mesure
    FROM geodata_sources s JOIN geodata_versions v ON v.source_id = s.id
    JOIN geodata_couches c ON c.version_id = v.id JOIN geodata_objets g ON g.couche_id = c.id
    JOIN geodata_fichiers f ON f.source_cle = s.cle AND f.role = 'fiche' AND f.empreinte = $4
    JOIN geodata_fichiers d ON d.source_cle = s.cle AND d.role = 'donnees'
      AND d.empreinte = v.controles->'empreinte'->>'calculee'
    JOIN geodata_fichiers t ON t.chemin = $9 AND t.empreinte = $10 AND t.role = 'reference'
      AND t.retire_le IS NULL AND encode(sha256(t.contenu),'hex') = t.empreinte
    JOIN geodata_terrain_versions mnt ON mnt.id = $12
    JOIN geodata_sources origine ON origine.cle = t.source_cle AND origine.espace_id IS NULL
      AND origine.cle <> s.cle AND origine.cle <> mnt.cle AND origine.cle ~ '[^[:space:]]'
    JOIN geodata_versions mesure ON mesure.source_id = origine.id AND mesure.espace_id IS NULL
      AND mesure.etat = 'publiee' AND mesure.retiree_le IS NULL AND NOT mesure.synthetique
      AND mesure.qualification = 'qualifiee' AND mesure.controles->>'ok' = 'true'
      AND mesure.controles->'empreinte'->>'conforme' = 'true'
      AND mesure.controles->'empreinte'->>'calculee' = t.empreinte
    JOIN geodata_fichiers fm ON fm.source_cle = origine.cle AND fm.role = 'fiche'
      AND fm.chemin = $13 AND fm.chemin = origine.cle || '.json' AND fm.chemin !~ '/'
      AND fm.retire_le IS NULL AND fm.empreinte = $14 AND encode(sha256(fm.contenu),'hex') = fm.empreinte
      -- L’unicité à la racine ne dépend ni de l’édition ni des métadonnées de l’autre fiche.
      AND NOT EXISTS (
        SELECT 1 FROM geodata_fichiers autre
        WHERE autre.source_cle = origine.cle AND autre.role = 'fiche' AND autre.retire_le IS NULL
          AND autre.chemin !~ '/' AND autre.chemin <> fm.chemin
      )
    CROSS JOIN LATERAL (SELECT convert_from(fm.contenu, 'UTF8')::jsonb AS fiche_mesure) m
    CROSS JOIN LATERAL (SELECT convert_from(f.contenu, 'UTF8')::jsonb AS fiche) q
    CROSS JOIN LATERAL (SELECT convert_from(t.contenu, 'UTF8')::jsonb AS releve) a
    WHERE releve->>'nature' = 'releve-independant' AND releve->>'unite' = 'm'
      AND fiche_mesure->>'cle' = origine.cle AND fiche_mesure->>'producteur' = origine.producteur
      AND fiche_mesure->>'theme' = origine.theme AND fiche_mesure->'version'->'synthetique' = 'false'::jsonb
      AND fiche_mesure->'version'->>'fichier' = t.chemin AND fiche_mesure->'version'->>'empreinte' = t.empreinte
      AND fiche_mesure->'version'->>'libelle' = mesure.libelle
      AND fiche_mesure->'version'->>'licence' = mesure.licence AND mesure.licence ~ '[^[:space:]]'
      AND fiche_mesure->'version'->>'attribution' = mesure.attribution AND mesure.attribution ~ '[^[:space:]]'
      AND releve->'controles' = $11::jsonb AND releve->'qualification'->>'etat' = 'qualifiee'
      AND jsonb_typeof(releve->'producteur') = 'string' AND releve->>'cle' = origine.cle AND releve->>'producteur' = origine.producteur
      AND jsonb_typeof(releve->'methode') = 'string' AND releve->>'methode' ~ '[^[:space:]]'
      AND fiche->>'producteur' = s.producteur AND origine.producteur ~ '[^[:space:]]' AND s.producteur ~ '[^[:space:]]'
      AND mnt.declaration->>'producteur' ~ '[^[:space:]]'
      AND lower(regexp_replace(origine.producteur, '[[:space:]]+', '', 'g')) NOT IN (
        lower(regexp_replace(s.producteur, '[[:space:]]+', '', 'g')),
        lower(regexp_replace(mnt.declaration->>'producteur', '[[:space:]]+', '', 'g')))
      AND s.cle = $1 AND v.id = $2 AND v.empreinte = $3 AND s.theme = $5 AND g.code = $6
      AND s.espace_id IS NULL AND v.espace_id IS NULL AND v.etat = 'publiee' AND NOT v.synthetique
      AND v.qualification = 'qualifiee' AND v.controles->>'ok' = 'true' AND v.retiree_le IS NULL
      AND f.retire_le IS NULL AND d.retire_le IS NULL AND encode(sha256(f.contenu),'hex') = f.empreinte
      AND encode(sha256(d.contenu),'hex') = d.empreinte AND fiche->>'cle' = s.cle AND fiche->>'theme' = s.theme
      AND fiche->'version'->>'synthetique' = 'false' AND v.controles->'empreinte'->>'conforme' = 'true'
      AND f.chemin !~ '/' AND d.chemin LIKE 'donnees/%'
      AND fiche->'version'->>'fichier' = d.chemin AND fiche->'version'->>'empreinte' = d.empreinte
      AND fiche->'version'->>'licence' = v.licence
      AND fiche->'version'->>'attribution' = v.attribution AND fiche->'version'->>'libelle' = v.libelle
      AND EXISTS (SELECT 1 FROM ST_DumpPoints(g.geom) p WHERE ST_X(p.geom) = $7 AND ST_Y(p.geom) = $8)
    LIMIT 2`;

export function parametresPreuve(o: DemandePlacement["objet"], r: DemandePlacement["repere"], terrainId: string) {
  return [o.source, o.versionId, o.empreinte, o.fiche, o.theme, o.code, ...paire(o.ancre),
      r.releve.chemin, r.releve.empreinte, JSON.stringify(r.controles), terrainId,
      r.releve.fiche.chemin, r.releve.fiche.empreinte];
}

/** Relire les deux fiches : la qualification peut changer sans modifier les données publiées. */
async function preuveObjet(ex: Executeur, o: DemandePlacement["objet"], r: DemandePlacement["repere"], terrainId: string) {
  // Le rôle « reference » décrit un dossier. Seule une édition qualifiée du même
  // contenu rattache ces mesures à un producteur distinct de l’objet et du MNT.
  const params = parametresPreuve(o, r, terrainId);
  const { rows } = await ex.query<LignePreuve>(SQL_PREUVE, params);
  if (rows.length !== 1 || !rows[0]) return null;
  const { edition_mesure: _edition, pieces, fiche_mesure, empreinte_mesure, droits_releve, droits_mesure, ...preuve } = rows[0];
  if (!ficheQualifiee(fiche_mesure, empreinte_mesure)) {
    return bloquer("Placement non évalué : fiche officielle du relevé non qualifiée ou édition divergente.");
  }
  return ficheQualifiee(pieces, o.empreinte) && texte(preuve.licence) && texte(preuve.attribution)
    && permis(pieces.version.droits, preuve.droits, droits_releve, droits_mesure, fiche_mesure.version.droits) ? { preuve, ligne: rows[0] } : null;
}

/** Placement d'une ancre, sans extrusion, translation verticale corrective ni repli sur un autre terrain. */
export async function placerAvecProfil(ex: Executeur, stockage: StockageTerrain | null, entree?: DemandePlacement | null) {
  if (!entree) return bloquer("Demande de placement absente.");
  let demande: DemandePlacement;
  try { demande = figer(structuredClone(entree)); }
  catch { return bloquer("Demande de placement illisible."); }
  const { objet, terrain, repere } = demande;
  if (!objet || !terrain || !texte(objet.source) || !texte(objet.code) || !texte(objet.versionId)
    || !["bati", "routes", "vegetation", "modeles-importes"].includes(objet.theme)
    || !sha(objet.empreinte) || !sha(objet.fiche) || !texte(terrain.versionId) || !sha(terrain.empreinte)) {
    return bloquer("Source, fiche ou édition non identifiée.");
  }
  const fiche = repere?.releve?.fiche;
  if (!fiche || !texte(fiche.chemin) || fiche.chemin.includes("/") || !sha(fiche.empreinte)) {
    return bloquer("Placement non évalué : chemin ou empreinte de la fiche officielle du relevé absent ou invalide.");
  }
  const controle = controler(demande);
  if (!controle || repere.zero === null) return bloquer("Repère, emprise ou relevé de contrôle non validés.");
  try {
    const { projeter, ...position } = controle;
    const preuve = await preuveObjet(ex, objet, repere, terrain.versionId);
    if (!preuve) return bloquer("Placement non évalué : fiche officielle du relevé absente, ambiguë ou divergente, ou preuves de placement insuffisantes.");
    if ("motif" in preuve) return preuve;
    const lecture = await profilTerrain(ex, stockage, [paire(objet.ancre), paire(terrain.finProfil)], terrain.pas, "MNT",
      { versionId: terrain.versionId, empreinte: terrain.empreinte });
    const { recu, sources } = lecture;
    const source = sources[0];
    if (!recu || recu.versionId !== terrain.versionId || recu.empreinte !== terrain.empreinte
      || !permis(recu.droits) || sources.length !== 1 || source?.versionId !== terrain.versionId) {
      return bloquer("Reçu terrain ou droits non vérifiés.");
    }
    const ref = source.referenceVerticale;
    if (ref.statut !== "declaree" || (ref.code ?? ref.libelle) !== repere.systemeVertical) {
      return bloquer("Référence verticale absente ou différente.");
    }
    const p = lecture.profil.points[0];
    if (!p || !Number.isFinite(p.altitude) || p.chainage !== 0 || p.source !== recu.versionId || p.altitude === null || !Number.isFinite(p.altitude - repere.zero)) {
      return bloquer("Aucune altitude attestée à l’ancre.");
    }
    const confirmation = await preuveObjet(ex, objet, repere, terrain.versionId);
    if (!confirmation) return bloquer("Placement non évalué : preuve de l’objet ou du relevé perdue pendant la lecture.");
    if ("motif" in confirmation) return confirmation;
    if (!isDeepStrictEqual(preuve.ligne, confirmation.ligne)) return bloquer("Preuves modifiées pendant la lecture.");
    const points = lecture.profil.points.map(({ altitude, chainage }, i) => {
      const coord = lecture.lonLat?.[i];
      return { altitude, chainage, position: coord && projeter({ repere: "geographic", lon: coord[0], lat: coord[1] }) };
    });
    return { points, ligne: preuve.ligne, etat: "évalué", valeur: { ...position, z: p.altitude - repere.zero, altitude: p.altitude, interpolee: p.interpolee },
      objet: { ...objet, ...preuve.preuve }, terrain: { ...recu, source }, repere } as const;
  } catch (e) {
    return bloquer(e instanceof ServiceRefuse ? e.message : "Impossible de vérifier les archives ou le terrain.");
  }
}

/** La restitution G10 exclut le profil et les pièces internes de vérification. */
export async function placerContexte(ex: Executeur, stockage: StockageTerrain | null, entree?: DemandePlacement | null) {
  const resultat = await placerAvecProfil(ex, stockage, entree);
  if (!resultat.valeur) return resultat;
  const { etat, valeur, objet, terrain, repere } = resultat;
  return { etat, valeur, objet, terrain, repere };
}

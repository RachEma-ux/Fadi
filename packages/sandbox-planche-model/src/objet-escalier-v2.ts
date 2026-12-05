import { escalierIntact, niveauFini, type Escalier } from "./escaliers.js";
/** Objet natif d'étude distinct de l'Escalier droit et de tout groupe historique. */
import type { ParametresGardeEtudeV2, RiveGardeEscalierV2 } from "./escaliers-garde-corps-v2.js";
import { construireGeometrieEscalierV2, type ImplantationEscalierV2, type ResultatGeometrieEscalierV2 } from "./escaliers-geometrie-v2.js";
import { concevoirEscalierV2, type ParametresTypologieEscalierV2 } from "./escaliers-typologies-v2.js";
import { modifierAnnotations, type Id, type Modele } from "./geometrie-libre.js";
import { signatureGroupe } from "./murs.js";

export interface ObjetEscalierV2 {
  readonly version: 1;
  readonly id: Id;
  readonly occurrence: Id;
  readonly signature: string;
  readonly pose: ImplantationEscalierV2;
  readonly parametres: ParametresTypologieEscalierV2;
  readonly gardeEtude?: GardeEtudeEscalierV2;
}
export interface GardeEtudeEscalierV2 {
  readonly version: 1;
  readonly occurrence: Id;
  /** Absente dans les poses de préversion : la topologie ne peut alors pas être attestée. */
  readonly signatureTopologique?: string;
  readonly rive: RiveGardeEscalierV2;
  readonly parametres: ParametresGardeEtudeV2;
}

const objet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const identifiant = (v: unknown): v is Id => typeof v === "string" && v.length > 0 && v.length <= 128;
const borne = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 1e6;
const champs = (o: Record<string, unknown>, noms: readonly string[]) => Object.keys(o).every(k => noms.includes(k));
const champsCommun = ["type", "hauteurM", "contremarches", "gironM", "largeurM", "epaisseurM", "materiau", "contexte", "gardeCorps"];

function estPoseV2(p: unknown): p is ImplantationEscalierV2 {
  return objet(p) && champs(p, ["xM", "yM", "angleRad", "depart", "arrivee"]) && borne(p.xM) && borne(p.yM) && borne(p.angleRad)
    && identifiant(p.depart) && identifiant(p.arrivee) && p.depart !== p.arrivee;
}

export function estParametresObjetEscalierV2(p: unknown): p is ParametresTypologieEscalierV2 {
  if (!objet(p)) return false;
  const garde = p.gardeCorps;
  if (garde !== undefined && (!objet(garde) || !champs(garde, ["cote", "hauteurM"]))) return false;
  const radiaux = ["rayonInterieurM", "sens", "fouleeM"];
  const extras = p.type === "courbe" ? radiaux : p.type === "helicoidal" ? [...radiaux, "degagementEntreToursM"]
    : p.type === "divergent" ? ["contremarchesAvantPalier", "profondeurPalierM"] : null;
  return extras !== null && champs(p, [...champsCommun, ...extras])
    && [p.hauteurM, p.contremarches, p.gironM, p.largeurM, p.epaisseurM].every(borne)
    && (p.type === "divergent" ? [p.contremarchesAvantPalier, p.profondeurPalierM].every(borne)
      : borne(p.rayonInterieurM) && (p.fouleeM===undefined||borne(p.fouleeM)) && (p.type !== "helicoidal" || borne(p.degagementEntreToursM)))
    && concevoirEscalierV2(p as ParametresTypologieEscalierV2).ok;
}

function estGardeEtude(g: unknown, p: ParametresTypologieEscalierV2): g is GardeEtudeEscalierV2 {
  if (!objet(g) || !champs(g, ["version", "occurrence", "signatureTopologique", "rive", "parametres"]) || g.version !== 1 || !identifiant(g.occurrence)) return false;
  if (g.signatureTopologique !== undefined && (typeof g.signatureTopologique !== "string"
    || !g.signatureTopologique.startsWith("faces-v1:") || g.signatureTopologique.length > 200_000)) return false;
  const r = g.rive, m = g.parametres;
  if (!objet(r) || !objet(m) || !champs(m, ["hauteurM", "retraitM", "sectionM"])) return false;
  if (!(r.volee === "palier-arriere"
    ? p.type === "divergent" && champs(r, ["volee"])
    : champs(r, ["volee", "cote"]) && (r.cote === "gauche" || r.cote === "droite")
      && (r.volee === "principale" || (p.type === "divergent" && (r.volee === "gauche" || r.volee === "droite"))))) return false;
  const { hauteurM, retraitM, sectionM } = m;
  return borne(hauteurM) && borne(retraitM) && borne(sectionM) && sectionM > 1e-6
    && hauteurM > sectionM && hauteurM <= 10 && retraitM > sectionM/Math.sqrt(2) && retraitM < p.largeurM/2;
}

export function estObjetEscalierV2(id: Id, v: unknown): v is ObjetEscalierV2 {
  return objet(v) && champs(v, ["id", "version", "occurrence", "signature", "pose", "parametres", "gardeEtude"])
    && identifiant(v.id) && v.id === id && v.version === 1 && identifiant(v.occurrence)
    && typeof v.signature === "string" && v.signature.length > 0 && v.signature.length <= 200_000
    && estPoseV2(v.pose) && estParametresObjetEscalierV2(v.parametres)
    && (v.gardeEtude === undefined || (estGardeEtude(v.gardeEtude, v.parametres) && v.gardeEtude.occurrence !== v.occurrence));
}

type ResultatObjetV2 = Extract<ResultatGeometrieEscalierV2, { ok: false }>
  | { readonly ok: true; readonly modele: Modele; readonly id: Id; readonly occurrence: Id };

/** Usage réservé au contrôleur officiel après accord; pas de registre générique des extensions. */
export function poserObjetEscalierV2(m: Modele, parametres: ParametresTypologieEscalierV2, pose: ImplantationEscalierV2): ResultatObjetV2 {
  if (!estPoseV2(pose)) return { ok: false, erreur: "implantation" };
  if (!estParametresObjetEscalierV2(parametres)) return { ok: false, erreur: "conception" };
  const geo = construireGeometrieEscalierV2(m, parametres, pose);
  if (!geo.ok) return geo;
  const signature = signatureGroupe(geo.modele, geo.occurrence);
  if (!signature) return { ok: false, erreur: "construction" };
  let id!: Id;
  const r = modifierAnnotations(geo.modele, (an, nouvelId) => {
    id = nouvelId("e");
    an.escaliersV2[id] = { id, version: 1, occurrence: geo.occurrence, signature,
      pose: { ...pose }, parametres: structuredClone(parametres) };
  });
  return { ok: true, modele: r.modele, id, occurrence: geo.occurrence };
}

/**
 * Topologie de la seule occurrence de garde E11. Les rotations du début d'un contour et l'ordre des faces/trous
 * n'ont pas d'effet; les cycles orientés, incidences de sommets et multiplicités sont conservés.
 */
export function signatureTopologiqueGardeEtude(m: Modele, escalier: Id, garde: Id): string | null {
  const parent = m.racine.occurrences[escalier];
  const rail = parent && m.definitions[parent.definition]?.contenu.occurrences[garde];
  const contenu = rail && m.definitions[rail.definition]?.contenu;
  if (!contenu) return null;
  const faces = Object.values(contenu.faces);
  if (!faces.length) return null;
  const cycle = (ids: readonly Id[]): string | null => {
    if (ids.length < 3 || new Set(ids).size !== ids.length || ids.some(id => !Object.hasOwn(contenu.sommets, id))) return null;
    const debut = ids.reduce((min, id, i) => id < ids[min]! ? i : min, 0);
    return JSON.stringify([...ids.slice(debut), ...ids.slice(0, debut)]);
  };
  const contours = [];
  for (const face of faces) {
    const externe = cycle(face.exterieur), trous = face.trous.map(cycle);
    if (externe === null || trous.some(trou => trou === null)) return null;
    contours.push(JSON.stringify([externe, trous.sort()]));
  }
  return `faces-v1:${JSON.stringify(contours.sort())}`;
}

/** Sélection racine seulement; les marches et les axes ne sont pas des objets Escalier. */
export function ouvrirObjetEscalierV2(m: Modele, occurrence: Id): Readonly<{
  objet: ObjetEscalierV2; geometrie: "intacte" | "modifiee"; gardeEtude: "absent" | "pose-etude" | "modifiee"; supports: "non-evalues"; tremie: "non-proposee";
}> | null {
  if (!m.racine.occurrences[occurrence]) return null;
  const objets = Object.values(m.annotations?.escaliersV2 ?? {}).filter(x => x.occurrence === occurrence);
  if (objets.length !== 1 || Object.values(m.annotations?.escaliers ?? {}).some(x => x.occurrence === occurrence)) return null;
  const objet = objets[0]!;
  const occ = m.racine.occurrences[occurrence]!;
  const z0 = niveauFini(m.annotations?.niveaux?.[objet.pose.depart]);
  const z1 = niveauFini(m.annotations?.niveaux?.[objet.pose.arrivee]);
  const gardeLue = objet.gardeEtude?.occurrence;
  const signatureGarde = objet.gardeEtude?.signatureTopologique;
  const gardeValide = gardeLue === undefined || (signatureGarde !== undefined
    && signatureTopologiqueGardeEtude(m, occurrence, gardeLue) === signatureGarde);
  const intact = gardeValide && z0 !== null && z1 !== null && occ.niveau === objet.pose.depart
    && Math.abs((occ.transformation[11] ?? NaN) - z0) <= 1e-6
    && Math.abs((z1 - z0) - objet.parametres.hauteurM) <= 1e-6
    && signatureGroupe(m, occurrence) === objet.signature;
  return { objet, geometrie: intact ? "intacte" : "modifiee",
    gardeEtude: gardeLue === undefined ? "absent" : intact ? "pose-etude" : "modifiee", supports: "non-evalues", tremie: "non-proposee" };
}


/** Point de lecture unique pour les consommateurs : aucune reclassification des groupes SDK et aucun fallback ambigu. */
export function lireEscalierNatifParOccurrence(m: Modele, occurrence: Id):
  | { readonly genre: "droit"; readonly objet: Escalier; readonly geometrie: "intacte" | "modifiee" }
  | ({ readonly genre: "v2-etude" } & NonNullable<ReturnType<typeof ouvrirObjetEscalierV2>>)
  | null {
  if (!m.racine.occurrences[occurrence]) return null;
  const droits = Object.values(m.annotations?.escaliers ?? {}).filter(x => x.occurrence === occurrence);
  const v2 = Object.values(m.annotations?.escaliersV2 ?? {}).filter(x => x.occurrence === occurrence);
  if (droits.length + v2.length !== 1) return null;
  const droit = droits[0];
  if (droit) return { genre: "droit", objet: droit, geometrie: escalierIntact(m, droit) ? "intacte" : "modifiee" };
  const etude = ouvrirObjetEscalierV2(m, occurrence);
  return etude ? { genre: "v2-etude", ...etude } : null;
}

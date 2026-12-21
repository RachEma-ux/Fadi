/** Relecture de l’identité, du niveau et du corps d’un objet écrit par la Planche. */
import { guidIfc } from "./echanges-ifc.js";
import type { Id } from "./geometrie-libre.js";
import {
  type EntiteIfcStep, type FichierStep, candidatGlobalIdStep, dependDeDefinitionRepetee, enumDe, identiteAmbigue, lireStep, nombreDe, refDe, refsDe, texteDe,
} from "./ifc-step.js";
import {
  creerLecteurAgregationEtage, type DemandeAgregationEtageIfc, type ResultatAgregationEtageIfc,
} from "./lecture-agregation-etage-ifc.js";

export type { DemandeAgregationEtageIfc, ResultatAgregationEtageIfc } from "./lecture-agregation-etage-ifc.js";

export interface DemandeQualificationIfc {
  readonly occurrenceId: Id;
  readonly globalId: string;
  readonly classe: string;
  readonly niveau: { readonly id: Id; readonly altitude: number } | null;
}

export interface ObjetIfcQualificationRelu {
  readonly globalId: string;
  readonly classe: string;
  readonly etage: string | null;
  readonly positions: readonly number[];
  readonly triangles: readonly number[];
}

export type MotifLectureQualificationIfc =
  | "definition-step-dupliquee"
  | "niveau-non-resolu"
  | "lien-ifc-non-concordant"
  | "unite-ifc-non-concordante"
  | "corps-ifc-non-concordant";

interface IdentiteIfcRelue {
  readonly ok: true;
  readonly occurrenceId: Id;
  readonly globalId: string;
  readonly niveauId: Id;
}

interface RefusLectureIfc {
  readonly ok: false;
  readonly occurrenceId: Id;
  readonly globalId: string | null;
  readonly niveauId: Id | null;
  readonly motif: MotifLectureQualificationIfc;
}

export type ResultatIdentiteQualificationIfc = IdentiteIfcRelue | RefusLectureIfc;
export type ResultatLectureQualificationIfc = (IdentiteIfcRelue & { readonly corps: ObjetIfcQualificationRelu }) | RefusLectureIfc;

export type RelireQualificationIfc = (contenu: string) => { readonly objets: readonly ObjetIfcQualificationRelu[] };

const DECIMALES_COORDONNEE_IFC = 6;
export const PAS_COORDONNEE_IFC = 10 ** -DECIMALES_COORDONNEE_IFC;

/** Coordonnée enregistrée par l’écrivain Planche. */
export function coordonneeIfcPlanche(n: number): number {
  return Math.abs(n) < 0.5 * PAS_COORDONNEE_IFC ? 0 : Number(n.toFixed(DECIMALES_COORDONNEE_IFC));
}

function indexerStep(contenu: string) {
  let fichier: FichierStep;
  try {
    fichier = lireStep(contenu);
  } catch {
    return null;
  }
  const parGuid = new Map<string, EntiteIfcStep | null>();
  const contenances = new Map<number, (number | null)[]>();
  for (const entite of fichier.entites.values()) {
    const guid = candidatGlobalIdStep(entite);
    if (guid !== null) parGuid.set(guid, parGuid.has(guid) ? null : entite);
    if (entite.type !== "IFCRELCONTAINEDINSPATIALSTRUCTURE") continue;
    const parent = refDe(entite.args[5]);
    for (const enfant of refsDe(entite.args[4])) {
      const parents = contenances.get(enfant);
      if (parents) parents.push(parent);
      else contenances.set(enfant, [parent]);
    }
  }
  return { fichier, parGuid, contenances };
}

function verifierMetre(fichier: FichierStep): boolean | "definition-step-dupliquee" {
  const projets: EntiteIfcStep[] = [];
  const assignations: EntiteIfcStep[] = [];
  for (const entite of fichier.entites.values()) {
    if (entite.type === "IFCPROJECT") projets.push(entite);
    if (entite.type === "IFCUNITASSIGNMENT") assignations.push(entite);
  }
  // Comme pour les niveaux : un projet exclu laisse l'unité sans attestation, même si un autre projet reste lisible.
  if (fichier.ambiguites?.projetExclu
    || projets.some(projet => identiteAmbigue(fichier, projet) || dependDeDefinitionRepetee(fichier, projet.args[8]))) {
    return "definition-step-dupliquee";
  }
  const assignation = assignations[0];
  if (projets.length !== 1 || assignations.length !== 1 || !assignation
    || refDe(projets[0]?.args[8]) !== assignation.id) return false;
  const longueurs = refsDe(assignation.args[0]).map((id) => fichier.entites.get(id))
    .filter((unite) => enumDe(unite?.args[1]) === "LENGTHUNIT");
  const longueur = longueurs[0];
  return longueurs.length === 1 && longueur?.type === "IFCSIUNIT"
    && longueur.args[2] === null && enumDe(longueur.args[3]) === "METRE";
}

/**
 * Remonte les agrégations depuis l'étage (étage → bâtiment → site → projet). Le projet qui porte l'unité doit être
 * l'ancêtre de l'étage ; une agrégation exclue sur le chemin rend le rattachement ambigu.
 */
function rattachementAuProjet(fichier: FichierStep, etageId: number): boolean | "definition-step-dupliquee" {
  const parents = new Map<number, number[]>();
  for (const e of fichier.entites.values()) {
    if (e.type !== "IFCRELAGGREGATES") continue;
    const parent = refDe(e.args[4]);
    for (const enfant of refsDe(e.args[5])) {
      const liste = parents.get(enfant) ?? [];
      liste.push(parent ?? -1);
      parents.set(enfant, liste);
    }
  }
  const vus = new Set<number>();
  for (let courant = etageId; !vus.has(courant); ) {
    vus.add(courant);
    if (fichier.ambiguites?.agregations.has(courant)) return "definition-step-dupliquee";
    const entite = fichier.entites.get(courant);
    if (entite?.type === "IFCPROJECT") return true;
    const liste = parents.get(courant);
    if (liste?.length !== 1 || liste[0]! < 0) return false;
    courant = liste[0]!;
  }
  return false;
}

function corpsDePlanche(fichier: FichierStep, objet: EntiteIfcStep): boolean {
  const lire = (ref: number | null) => ref === null ? undefined : fichier.entites.get(ref);
  const definition = lire(refDe(objet.args[6]));
  const representations = refsDe(definition?.args[2]);
  const representation = representations.length === 1 ? lire(representations[0]!) : undefined;
  const corps = refsDe(representation?.args[3]);
  if (definition?.type !== "IFCPRODUCTDEFINITIONSHAPE" || representation?.type !== "IFCSHAPEREPRESENTATION"
    || texteDe(representation.args[1]) !== "Body" || corps.length !== 1) return false;

  const item = lire(corps[0]!);
  const representationType = texteDe(representation.args[2]);
  if (fichier.schema === "IFC2X3") {
    return representationType === "SurfaceModel" && item?.type === "IFCSHELLBASEDSURFACEMODEL";
  }
  return (fichier.schema === "IFC4" || fichier.schema === "IFC4X3_ADD2")
    && representationType === "Tessellation" && item?.type === "IFCTRIANGULATEDFACESET";
}

function maillageLisible(objet: ObjetIfcQualificationRelu): boolean {
  const sommets = objet.positions.length / 3;
  if (!Number.isInteger(sommets) || sommets < 3 || objet.triangles.length < 3 || objet.triangles.length % 3 !== 0) return false;
  for (const coordonnee of objet.positions) if (!Number.isFinite(coordonnee)) return false;
  for (const indice of objet.triangles) if (!Number.isInteger(indice) || indice < 0 || indice >= sommets) return false;
  return true;
}

type ResolutionIfc = RefusLectureIfc | {
  readonly ok: true;
  readonly identite: IdentiteIfcRelue;
  readonly fichier: FichierStep;
  readonly objet: EntiteIfcStep;
  readonly niveauGlobalId: string;
  readonly etageId: number;
};

/** Indexe le STEP une fois et diffère la relecture géométrique jusqu’à la première demande valide. */
export function creerLecteurQualificationIfc(contenu: string, relire: RelireQualificationIfc) {
  const step = indexerStep(contenu);
  let metresValides: ReturnType<typeof verifierMetre> | undefined;
  let objetsRelus: Map<string, ObjetIfcQualificationRelu | null> | undefined;
  let lireAgregat: ReturnType<typeof creerLecteurAgregationEtage> | undefined;

  function resoudre(demande: DemandeQualificationIfc): ResolutionIfc {
    const { occurrenceId, globalId, classe, niveau } = demande;
    const niveauId = niveau?.id ?? null;
    if (step?.fichier.ambiguites?.globalIds.has(globalId)) {
      return { ok: false, occurrenceId, globalId: null, niveauId, motif: "definition-step-dupliquee" };
    }
    const objet = step?.parGuid.get(globalId);
    const objetConcordant = objet?.type === classe.toUpperCase() ? objet : null;
    const etat = { occurrenceId, globalId: objetConcordant ? globalId : null, niveauId };
    if (!niveau || !Number.isFinite(niveau.altitude)) {
      return { ...etat, ok: false, motif: "niveau-non-resolu" };
    }

    const niveauGlobalId = guidIfc(`niveau|${niveau.id}`);
    const etage = step?.parGuid.get(niveauGlobalId);
    const parents = objetConcordant ? step?.contenances.get(objetConcordant.id) : undefined;
    if (step && (step.fichier.ambiguites?.globalIds.has(niveauGlobalId)
      || (objetConcordant && step.fichier.ambiguites?.contenances.has(objetConcordant.id))
      || parents?.some(id => id !== null && step.fichier.definitionsRepetees?.has(id)))) {
      return { ...etat, ok: false, motif: "definition-step-dupliquee" };
    }
    if (!step || !objetConcordant || etage?.type !== "IFCBUILDINGSTOREY"
      || parents?.length !== 1 || parents[0] !== etage.id
      || nombreDe(etage.args[9]) !== coordonneeIfcPlanche(niveau.altitude)) {
      return { ...etat, ok: false, motif: "lien-ifc-non-concordant" };
    }

    return {
      ok: true,
      identite: { ok: true, occurrenceId, globalId, niveauId: niveau.id },
      fichier: step.fichier,
      objet: objetConcordant,
      niveauGlobalId,
      etageId: etage.id,
    };
  }

  function lireIdentite(demande: DemandeQualificationIfc): ResultatIdentiteQualificationIfc {
    const resolution = resoudre(demande);
    return resolution.ok ? resolution.identite : resolution;
  }

  function indexerCorpsRelus(): Map<string, ObjetIfcQualificationRelu | null> {
    const index = new Map<string, ObjetIfcQualificationRelu | null>();
    try {
      for (const objet of relire(contenu).objets) {
        index.set(objet.globalId, index.has(objet.globalId) ? null : objet);
      }
    } catch {
      index.clear();
    }
    return index;
  }

  function lire(demande: DemandeQualificationIfc): ResultatLectureQualificationIfc {
    const resolution = resoudre(demande);
    if (!resolution.ok) return resolution;

    const { identite, fichier, objet, niveauGlobalId, etageId } = resolution;
    metresValides ??= verifierMetre(fichier);
    const rattache = rattachementAuProjet(fichier, etageId);
    if (metresValides === "definition-step-dupliquee" || rattache === "definition-step-dupliquee"
      || dependDeDefinitionRepetee(fichier, objet.args[5], objet.args[6])) {
      return { ...identite, ok: false, motif: "definition-step-dupliquee" };
    }
    if (!rattache) return { ...identite, ok: false, motif: "lien-ifc-non-concordant" };
    if (!metresValides) return { ...identite, ok: false, motif: "unite-ifc-non-concordante" };
    if (!corpsDePlanche(fichier, objet)) return { ...identite, ok: false, motif: "corps-ifc-non-concordant" };

    objetsRelus ??= indexerCorpsRelus();
    const corps = objetsRelus.get(identite.globalId);
    if (!corps || corps.classe.toUpperCase() !== objet.type || corps.etage !== niveauGlobalId || !maillageLisible(corps)) {
      return { ...identite, ok: false, motif: "corps-ifc-non-concordant" };
    }
    return { ...identite, corps };
  }

  /** Relit l’agrégation d’un IfcSpace sans consulter le corps géométrique. */
  function lireAgregationEtage(demande: DemandeAgregationEtageIfc): ResultatAgregationEtageIfc {
    lireAgregat ??= creerLecteurAgregationEtage(
      contenu,
      step?.fichier ?? null,
      () => step !== null && (metresValides ??= verifierMetre(step.fichier)) === true,
    );
    return lireAgregat(demande);
  }

  return { lireIdentite, lire, lireAgregationEtage };
}

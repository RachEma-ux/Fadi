/** Lecture de la décomposition spatiale des IfcSpace dans le STEP, sans création de local. */
import { type EntiteIfcStep, type FichierStep, apresSeparateursStep, candidatGlobalIdStep, dependDeDefinitionRepetee, identiteAmbigue, listeDe, nombreDe, refDe, refsDe } from "./ifc-step.js";
import { type PlacementAgregationIfc, lirePlacementAgregationIfc } from "./placement-agregation-ifc.js";

export type DemandeAgregationEtageIfc =
  | { readonly referenceStep: number }
  | { readonly globalId: string };

interface IdentiteAgregationIfc {
  readonly referenceStep: number;
  readonly globalId: string;
}

export type MotifAgregationEtageIfc =
  | "step-invalide"
  | "definition-step-dupliquee"
  | "espace-non-concordant"
  | "globalid-duplique"
  | "agregation-absente"
  | "agregation-ambigue"
  | "contenance-directe-concurrente"
  | "parent-non-etage"
  | "reference-pendante"
  | "cycle-agregation"
  | "hierarchie-non-concordante";

export type ResultatAgregationEtageIfc =
  | {
      readonly ok: true;
      readonly espace: IdentiteAgregationIfc;
      readonly relation: IdentiteAgregationIfc;
      readonly etage: IdentiteAgregationIfc;
      readonly metreDeclare: boolean;
      /** Valeur brute de IfcBuildingStorey.Elevation, dans l'unité de longueur du STEP. */
      readonly elevation: number | null;
      readonly placement: PlacementAgregationIfc;
    }
  | { readonly ok: false; readonly motif: MotifAgregationEtageIfc };

const refus = (motif: MotifAgregationEtageIfc) => ({ ok: false, motif } as const);

export function verifierDefinitions(contenu: string, fichier: FichierStep): MotifAgregationEtageIfc | null {
  // Contrôle indépendant de la section et de ses numéros, avec les mêmes séparateurs que lireStep.
  const definitions = new Set<number>();
  let data = false;
  let fin = false;
  for (const jeton of contenu.matchAll(/'(?:[^']|'')*'|"[^"]*"|\/\*[\s\S]*?\*\/|\b(DATA|ENDSEC)\b|#(\d+)/gi)) {
    const section = jeton[1]?.toUpperCase();
    const numero = jeton[2];
    if (!section && !numero) continue;
    const suivant = contenu[apresSeparateursStep(contenu, jeton.index + jeton[0].length)];
    if (section === "DATA" && suivant === ";") {
      if (data) return "step-invalide";
      data = true;
    } else if (section === "ENDSEC" && suivant === ";" && data) {
      fin = true;
    } else if (data && !fin && numero && suivant === "=") {
      const reference = Number(numero);
      if (!Number.isSafeInteger(reference) || reference < 1) return "step-invalide";
      if (fichier.definitionsRepetees?.has(reference)) continue;
      if (definitions.has(reference) || !fichier.entites.has(reference)) return "step-invalide";
      definitions.add(reference);
    }
  }
  return data && fin && definitions.size === fichier.entites.size ? null : "step-invalide";
}

function globalIdDe(entite: EntiteIfcStep): string | null {
  const globalId = candidatGlobalIdStep(entite);
  return globalId && /^[0-9A-Za-z_$]{22}$/.test(globalId) ? globalId : null;
}

interface LienAgregation {
  readonly relation: EntiteIfcStep;
  readonly parent: number | null;
  readonly referencePendante: boolean;
}

function indexerAgregations(fichier: FichierStep) {
  const parGuid = new Map<string, EntiteIfcStep | null>();
  const parEnfant = new Map<number, LienAgregation[]>();
  const contenus = new Set<number>();
  for (const entite of fichier.entites.values()) {
    const globalId = globalIdDe(entite);
    if (globalId !== null) parGuid.set(globalId, parGuid.has(globalId) ? null : entite);
    if (entite.type === "IFCRELCONTAINEDINSPATIALSTRUCTURE") {
      for (const enfant of refsDe(entite.args[4])) contenus.add(enfant);
    }
    if (entite.type !== "IFCRELAGGREGATES") continue;
    const enfants = refsDe(entite.args[5]);
    const parent = refDe(entite.args[4]);
    const lien: LienAgregation = {
      relation: entite,
      parent,
      referencePendante: enfants.length !== listeDe(entite.args[5]).length
        // Un frère exclu existe, mais lui seul ne peut pas servir de point de départ.
        || enfants.some(enfant => !fichier.entites.has(enfant) && !fichier.definitionsRepetees?.has(enfant)),
    };
    // Une mention répétée dans une même relation compte comme deux liens.
    for (const enfant of enfants) {
      const precedents = parEnfant.get(enfant);
      if (precedents) precedents.push(lien);
      else parEnfant.set(enfant, [lien]);
    }
  }
  return { parGuid, parEnfant, contenus };
}

type IndexAgregations = ReturnType<typeof indexerAgregations>;

function remonterAgregations(espace: EntiteIfcStep, fichier: FichierStep, index: IndexAgregations) {
  const visites = new Set<number>([espace.id]);
  const chaine: { relation: EntiteIfcStep; parent: EntiteIfcStep }[] = [];
  let courant = espace;
  for (;;) {
    if (identiteAmbigue(fichier, courant) || fichier.ambiguites?.agregations.has(courant.id) || fichier.ambiguites?.contenances.has(courant.id)
      || dependDeDefinitionRepetee(fichier, courant.type === "IFCPROJECT" ? courant.args[8] : courant.args[5])) {
      return refus("definition-step-dupliquee");
    }
    const liens = index.parEnfant.get(courant.id);
    if (!liens?.length) return { ok: true, chaine } as const;
    if (liens.length !== 1) return refus("agregation-ambigue");
    if (index.contenus.has(courant.id)) return refus("contenance-directe-concurrente");
    const lien = liens[0]!;
    if (lien.parent !== null && fichier.definitionsRepetees?.has(lien.parent)) return refus("definition-step-dupliquee");
    const parent = lien.parent === null ? undefined : fichier.entites.get(lien.parent);
    if (!parent || lien.referencePendante) return refus("reference-pendante");
    if (visites.has(parent.id)) return refus("cycle-agregation");
    visites.add(parent.id);
    chaine.push({ relation: lien.relation, parent });
    courant = parent;
  }
}

function identiteUnique(entite: EntiteIfcStep, index: IndexAgregations) {
  const globalId = globalIdDe(entite);
  if (globalId === null) return refus("hierarchie-non-concordante");
  if (index.parGuid.get(globalId) === null) return refus("definition-step-dupliquee");
  return { ok: true, identite: { referenceStep: entite.id, globalId } } as const;
}

/** Index partagé par les demandes de ce fichier exact. Le contrôle des produits directs reste séparé. */
export function creerLecteurAgregationEtage(
  contenu: string,
  fichier: FichierStep | null,
  metreDeclare: () => boolean,
): (demande: DemandeAgregationEtageIfc) => ResultatAgregationEtageIfc {
  if (!fichier) return () => refus("step-invalide");
  const motifStep = verifierDefinitions(contenu, fichier);
  if (motifStep) return () => refus(motifStep);
  const index = indexerAgregations(fichier);

  return (demande): ResultatAgregationEtageIfc => {
    if ("referenceStep" in demande ? fichier.definitionsRepetees?.has(demande.referenceStep)
      : fichier.ambiguites?.globalIds.has(demande.globalId)) return refus("definition-step-dupliquee");
    const espace = "referenceStep" in demande
      ? fichier.entites.get(demande.referenceStep)
      : index.parGuid.get(demande.globalId);
    if (espace === null) return refus("definition-step-dupliquee");
    if (espace?.type !== "IFCSPACE" || globalIdDe(espace) === null) return refus("espace-non-concordant");
    const identiteEspace = identiteUnique(espace, index);
    if (!identiteEspace.ok) return identiteEspace;

    const remontee = remonterAgregations(espace, fichier, index);
    if (!remontee.ok) return remontee;
    const [lienEtage, lienBatiment, lienSite, lienProjet] = remontee.chaine;
    if (!lienEtage) return refus("agregation-absente");
    if (lienEtage.parent.type !== "IFCBUILDINGSTOREY") return refus("parent-non-etage");
    if (remontee.chaine.length !== 4 || lienBatiment?.parent.type !== "IFCBUILDING"
      || lienSite?.parent.type !== "IFCSITE" || lienProjet?.parent.type !== "IFCPROJECT") {
      return refus("hierarchie-non-concordante");
    }
    for (const { relation, parent } of remontee.chaine) {
      const identiteRelation = identiteUnique(relation, index);
      if (!identiteRelation.ok) return identiteRelation;
      const identiteParent = identiteUnique(parent, index);
      if (!identiteParent.ok) return identiteParent;
    }

    const { relation, parent: etage } = lienEtage;
    const site = lienSite.parent, batiment = lienBatiment.parent;
    const elevation = nombreDe(etage.args[9]);
    return {
      ok: true,
      espace: identiteEspace.identite,
      relation: { referenceStep: relation.id, globalId: globalIdDe(relation)! },
      etage: { referenceStep: etage.id, globalId: globalIdDe(etage)! },
      metreDeclare: metreDeclare(),
      elevation: typeof elevation === "number" && Number.isFinite(elevation) ? elevation : null,
      placement: lirePlacementAgregationIfc(fichier, [site, batiment, etage, espace]),
    };
  };
}

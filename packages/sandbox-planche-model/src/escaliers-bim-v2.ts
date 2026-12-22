/** Contrat local Escaliers BIM / Planche. Aucune dépendance UI, aucune écriture sur la Planche ni règle réglementaire. */
import { annotationsDe } from "./annotations.js";
import { dalleIntacte, dallesDuModele, modifierDalle, type Dalle } from "./dalles.js";
import { EXPOSITIONS_ESCALIER_DROIT, USAGES_ESCALIER_DROIT, type lireContexteEscalierDroit, dalleDArrivee, empreinteEscalier, escalierDeOccurrence, escalierIntact, tremiePercee } from "./escaliers.js";
import { modeleVide, volume, type Id, type Modele } from "./geometrie-libre.js";
import { exporterIfcStructure, lireIfcStructure, relireIfcStructure, rubriqueBim, type ExportIfcStructure, type OptionsExportIfcStructure } from "./ifc-structure.js";
import type { Vec3 } from "./vecteur.js";
import { empreinteForme, memeContour, previsualiserTremiesEscalier } from "./escaliers-tremies.js";
import { ouvrirObjetEscalierV2 } from "./objet-escalier-v2.js";
import type { AdaptateurPlans } from "./outils/machine.js";

export const FORMAT_ESCALIER_BIM_V2 = "fadi-escalier/2" as const;
/** Plafond de lecture et d’écriture : un document valide au plus grand (tracé de 512 points, textes au plafond) y tient. */
export const MAX_OCTETS_ESCALIER_BIM = 64 * 1024;
export const TYPES_ESCALIER_BIM = ["droit", "palier", "l", "u", "balance", "courbe", "helicoidal"] as const;
/** Formes à marches rayonnantes (F07.4) : seules à porter le bloc `radial`, qui leur est obligatoire. */
export const TYPES_ESCALIER_BIM_RADIAUX = ["courbe", "helicoidal"] as const;
/** Même plafond que le tracé enregistré dans l’objet natif courbe (objet-escalier-v2) : aucun objet valide n’est écarté. */
export const MAX_POINTS_TRACE_ESCALIER_BIM = 512;
/** Contremarches : 40 pour les formes de l’extension, 150 pour les formes radiales natives (borne du calcul v2). */
export const MAX_CONTREMARCHES_ESCALIER_BIM = 40;
export const MAX_CONTREMARCHES_ESCALIER_BIM_RADIAL = 150;
export type TypeEscalierBim = (typeof TYPES_ESCALIER_BIM)[number];

export const FORMAT_CONTEXTE_DROIT_BIM = "fadi-escalier-contexte-export/1" as const;
export type ContexteDroitBim = Readonly<ReturnType<typeof lireContexteEscalierDroit>> & { readonly format: typeof FORMAT_CONTEXTE_DROIT_BIM };

export interface EscalierBimV2 {
  readonly format: typeof FORMAT_ESCALIER_BIM_V2;
  /** Identifiant logique stable ; indépendant d’un identifiant éphémère d’occurrence. */
  readonly id: string;
  readonly parametres: {
    readonly type: TypeEscalierBim;
    readonly H: number;
    readonly n: number;
    readonly g: number;
    readonly w: number;
    readonly portee: string;
  };
  readonly implantation: { readonly origine: readonly [number, number, number]; readonly orientationDeg: number };
  /**
   * Courbe et hélicoïdal seulement, valeurs déclarées par le concepteur (m), jamais déduites. Courbe : un rayon
   * intérieur, ou l'instantané d'un tracé (repère local) avec sa foulée, jamais les deux. Hélicoïdal : rayon et
   * dégagement entre tours déclarés. Une foulée absente avec un rayon reste absente (non évaluée).
   */
  readonly radial?: RadialEscalierBim;
  /** Empreinte émise par le fournisseur de vraie géométrie ; absente avant validation. */
  readonly etatGeometrie?: { readonly empreinte: string };
  readonly materiau?: string;
  readonly contexte?: string;
  /** Déclarations référencées et niveaux du droit natif ; null distingue une donnée non évaluée. */
  readonly contexteDroit?: ContexteDroitBim;
}

export interface RadialEscalierBim {
  readonly sens: "gauche" | "droite";
  readonly rayonInterieurM?: number;
  readonly fouleeM?: number;
  readonly degagementEntreToursM?: number;
  readonly traceM?: readonly (readonly [number, number])[];
}

type RefusJson = "trop-grand" | "json" | "format" | "forme" | "identifiant" | "parametres" | "implantation" | "geometrie" | "declarations";
type EchecJson = { readonly ok: false; readonly erreur: RefusJson };
type Validation = EchecJson | { readonly ok: true; readonly document: EscalierBimV2 };
type Objet = Readonly<Record<string, unknown>>;

const refus = (erreur: RefusJson): EchecJson => ({ ok: false, erreur });
const objet = (v: unknown): v is Objet => typeof v === "object" && v !== null && !Array.isArray(v) &&
  [Object.prototype, null].includes(Object.getPrototypeOf(v));
const seulement = (v: Objet, champs: readonly string[]) => Object.keys(v).every((k) => champs.includes(k));
const fini = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const positif = (v: unknown): v is number => fini(v) && v > 0;
const naturel = (v: unknown): v is number => fini(v) && v >= 0;
const texte = (v: unknown, max: number, vide = false): v is string =>
  typeof v === "string" && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v) && (vide || v.trim() !== "");
const typeEscalier = (v: unknown): v is TypeEscalierBim => typeof v === "string" && TYPES_ESCALIER_BIM.some((t) => t === v);
const estRadial = (t: TypeEscalierBim) => TYPES_ESCALIER_BIM_RADIAUX.some((x) => x === t);

/** Bloc radial strict : clés fermées, nombres finis positifs, foulée dans la largeur, combinaisons de la forme seulement. */
function lireRadial(v: unknown, type: TypeEscalierBim, w: number): RadialEscalierBim | null {
  if (!objet(v) || !seulement(v, ["sens", "rayonInterieurM", "fouleeM", "degagementEntreToursM", "traceM"])) return null;
  if (v.sens !== "gauche" && v.sens !== "droite") return null;
  const option = (x: unknown) => x === undefined || positif(x);
  if (!option(v.rayonInterieurM) || !option(v.fouleeM) || !option(v.degagementEntreToursM)) return null;
  if (positif(v.fouleeM) && v.fouleeM > w) return null;
  let trace: [number, number][] | undefined;
  if (v.traceM !== undefined) {
    if (!Array.isArray(v.traceM) || v.traceM.length < 2 || v.traceM.length > MAX_POINTS_TRACE_ESCALIER_BIM) return null;
    trace = [];
    for (const q of v.traceM as unknown[]) {
      if (!Array.isArray(q) || q.length !== 2 || !fini(q[0]) || !fini(q[1])) return null;
      trace.push([q[0], q[1]]);
    }
  }
  if (type === "courbe") {
    // Rayon ou tracé, jamais les deux ; le tracé exige sa foulée déclarée ; pas de dégagement entre tours.
    if (v.degagementEntreToursM !== undefined || (trace ? v.rayonInterieurM !== undefined || v.fouleeM === undefined : v.rayonInterieurM === undefined)) return null;
  } else if (trace || v.rayonInterieurM === undefined || v.degagementEntreToursM === undefined) return null;
  return {
    sens: v.sens,
    ...(positif(v.rayonInterieurM) ? { rayonInterieurM: v.rayonInterieurM } : {}),
    ...(positif(v.fouleeM) ? { fouleeM: v.fouleeM } : {}),
    ...(positif(v.degagementEntreToursM) ? { degagementEntreToursM: v.degagementEntreToursM } : {}),
    ...(trace ? { traceM: trace } : {}),
  };
}

function estContexteDroitBim(v: unknown): v is ContexteDroitBim {
  const id = (x: unknown): x is string => texte(x, 128) && x === x.trim();
  const nom = (x: unknown) => x === null || texte(x, 256, true);
  const niveau = (x: unknown): x is ContexteDroitBim["depart"] => objet(x)
    && seulement(x, ["id", "nom", "solFiniM"]) && id(x.id) && nom(x.nom) && (x.solFiniM === null || fini(x.solFiniM));
  return objet(v) && seulement(v, ["format", "depart", "arrivee", "materiau", "usage", "exposition"])
    && v.format === FORMAT_CONTEXTE_DROIT_BIM && niveau(v.depart) && niveau(v.arrivee) && v.depart.id !== v.arrivee.id
    && (v.materiau === null || (objet(v.materiau) && seulement(v.materiau, ["id", "nom"])
      && typeof v.materiau.id === "string" && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(v.materiau.id) && nom(v.materiau.nom)))
    && (v.usage === null || USAGES_ESCALIER_DROIT.some(x => x === v.usage))
    && (v.exposition === null || EXPOSITIONS_ESCALIER_DROIT.some(x => x === v.exposition));
}

export function validerEscalierBimV2(v: unknown): Validation {
  if (!objet(v)) return refus("forme");
  if (v.format !== FORMAT_ESCALIER_BIM_V2) return refus("format");
  if (!seulement(v, ["format", "id", "parametres", "implantation", "radial", "etatGeometrie", "materiau", "contexte", "contexteDroit"])) return refus("forme");
  if (!texte(v.id, 128) || v.id !== v.id.trim()) return refus("identifiant");
  const p = v.parametres;
  // Les bornes de discrétisation sont celles de l’extension Planche, pas des normes de construction.
  if (!objet(p) || !seulement(p, ["type", "H", "n", "g", "w", "portee"]) || !typeEscalier(p.type) ||
      !positif(p.H) || !positif(p.g) || !positif(p.w) || !fini(p.n) || !Number.isInteger(p.n) ||
      p.n < (p.type === "droit" || estRadial(p.type) ? 2 : 6)
      || p.n > (estRadial(p.type) ? MAX_CONTREMARCHES_ESCALIER_BIM_RADIAL : MAX_CONTREMARCHES_ESCALIER_BIM)
      || !texte(p.portee, 60, true)) return refus("parametres");
  const i = v.implantation;
  if (!objet(i) || !seulement(i, ["origine", "orientationDeg"]) || !Array.isArray(i.origine) || i.origine.length !== 3 ||
      !fini(i.origine[0]) || !fini(i.origine[1]) || !fini(i.origine[2]) || !fini(i.orientationDeg)) return refus("implantation");
  const radial = v.radial === undefined ? undefined : lireRadial(v.radial, p.type, p.w);
  if (estRadial(p.type) ? !radial : v.radial !== undefined) return refus("parametres");
  const e = v.etatGeometrie;
  if (e !== undefined && (!objet(e) || !seulement(e, ["empreinte"]) || !texte(e.empreinte, 256))) return refus("geometrie");
  if ((v.materiau !== undefined && !texte(v.materiau, 128)) || (v.contexte !== undefined && !texte(v.contexte, 128))) return refus("declarations");
  const cd = v.contexteDroit;
  if (cd !== undefined && (p.type !== "droit" || !estContexteDroitBim(cd))) return refus("declarations");
  return {
    ok: true,
    document: {
      format: FORMAT_ESCALIER_BIM_V2,
      id: v.id,
      parametres: { type: p.type, H: p.H, n: p.n, g: p.g, w: p.w, portee: p.portee },
      implantation: { origine: [i.origine[0], i.origine[1], i.origine[2]], orientationDeg: i.orientationDeg },
      ...(radial ? { radial } : {}),
      ...(objet(e) && texte(e.empreinte, 256) ? { etatGeometrie: { empreinte: e.empreinte } } : {}),
      ...(typeof v.materiau === "string" ? { materiau: v.materiau } : {}),
      ...(typeof v.contexte === "string" ? { contexte: v.contexte } : {}),
      ...(cd ? { contexteDroit: { format: cd.format, depart: { ...cd.depart }, arrivee: { ...cd.arrivee },
        materiau: cd.materiau ? { ...cd.materiau } : null, usage: cd.usage, exposition: cd.exposition } } : {}),
    },
  };
}

export function lireEscalierBimV2(json: string): Validation {
  if (json.length > MAX_OCTETS_ESCALIER_BIM || new TextEncoder().encode(json).byteLength > MAX_OCTETS_ESCALIER_BIM) return refus("trop-grand");
  let v: unknown;
  try { v = JSON.parse(json); } catch { return refus("json"); }
  return validerEscalierBimV2(v);
}

export function ecrireEscalierBimV2(v: unknown): EchecJson | { readonly ok: true; readonly contenu: string } {
  const r = validerEscalierBimV2(v);
  if (!r.ok) return r;
  // Jamais de fichier que le lecteur du même contrat refuserait : l’écriture applique le plafond de la lecture.
  const contenu = JSON.stringify(r.document, null, 2) + "\n";
  return new TextEncoder().encode(contenu).byteLength > MAX_OCTETS_ESCALIER_BIM ? refus("trop-grand") : { ok: true, contenu };
}

export type UniteQuantiteEscalier = "m" | "m²" | "m³" | "u";
export type RaisonNonEvaluee = "non-declaree" | "geometrie-absente" | "geometrie-perimee" | "mesure-absente" | "pas-de-regles" | "tolerance-absente";
export type QuantiteEscalierBim =
  | { readonly etat: "declaree"; readonly valeur: number; readonly unite: UniteQuantiteEscalier; readonly source: "parametres" }
  | { readonly etat: "calculee"; readonly valeur: number; readonly unite: UniteQuantiteEscalier; readonly source: "parametres" }
  | { readonly etat: "mesuree"; readonly valeur: number; readonly unite: UniteQuantiteEscalier; readonly source: "geometrie" }
  | { readonly etat: "non-evaluee"; readonly raison: RaisonNonEvaluee; readonly unite: UniteQuantiteEscalier };

/** Données mesurées effectivement, rattachées à la même empreinte que les solides validés. Jamais lues du JSON utilisateur. */
export interface MesuresEscalierBimV2 {
  readonly empreinte: string;
  readonly hauteurM?: number;
  readonly gironM?: number;
  readonly largeurM?: number;
  readonly longueurFouleeM?: number;
  readonly aireMarcheM2?: number;
  readonly volumeM3?: number;
  readonly echappeeMinM?: number;
}
const declaree = (valeur: number, unite: UniteQuantiteEscalier): QuantiteEscalierBim => ({ etat: "declaree", valeur, unite, source: "parametres" });
const calculee = (valeur: number, unite: UniteQuantiteEscalier): QuantiteEscalierBim => ({ etat: "calculee", valeur, unite, source: "parametres" });
function mesurer(descriptionBim: EscalierBimV2, mesures: MesuresEscalierBimV2 | undefined, cle: Exclude<keyof MesuresEscalierBimV2, "empreinte">, unite: UniteQuantiteEscalier): QuantiteEscalierBim {
  const attendu = descriptionBim.etatGeometrie?.empreinte;
  if (!attendu || !mesures) return { etat: "non-evaluee", raison: "geometrie-absente", unite };
  if (attendu !== mesures.empreinte) return { etat: "non-evaluee", raison: "geometrie-perimee", unite };
  const v = mesures[cle];
  return fini(v) && (cle === "echappeeMinM" ? v >= 0 : v > 0)
    ? { etat: "mesuree", valeur: v, unite, source: "geometrie" }
    : { etat: "non-evaluee", raison: "mesure-absente", unite };
}

/** Les paramètres, mesures et calculs restent dans des champs différents ; pas de remplacement silencieux. */
export function quantifierEscalierBimV2(descriptionBim: EscalierBimV2, mesures?: MesuresEscalierBimV2) {
  const { H, n, g, w } = descriptionBim.parametres;
  return {
    hauteurDeclaree: declaree(H, "m"),
    contremarchesDeclarees: declaree(n, "u"),
    hauteurMoyenneCalculee: calculee(H / n, "m"),
    gironDeclare: declaree(g, "m"),
    largeurDeclaree: declaree(w, "m"),
    hauteurMesuree: mesurer(descriptionBim, mesures, "hauteurM", "m"),
    gironMesure: mesurer(descriptionBim, mesures, "gironM", "m"),
    largeurMesuree: mesurer(descriptionBim, mesures, "largeurM", "m"),
    longueurFouleeMesuree: mesurer(descriptionBim, mesures, "longueurFouleeM", "m"),
    aireMarcheMesuree: mesurer(descriptionBim, mesures, "aireMarcheM2", "m²"),
    volumeMesure: mesurer(descriptionBim, mesures, "volumeM3", "m³"),
    echappeeMinMesuree: mesurer(descriptionBim, mesures, "echappeeMinM", "m"),
    ...(descriptionBim.radial ? { radial: quantifierRadial(descriptionBim.radial) } : {}),
  };
}

/** Valeurs radiales déclarées ; une valeur absente du document reste non évaluée, jamais une valeur par défaut. */
function quantifierRadial(r: RadialEscalierBim) {
  const decl = (x: number | undefined): QuantiteEscalierBim => x === undefined ? { etat: "non-evaluee", raison: "non-declaree", unite: "m" } : declaree(x, "m");
  return {
    sens: r.sens,
    rayonInterieurDeclare: decl(r.rayonInterieurM),
    fouleeDeclaree: decl(r.fouleeM),
    degagementEntreToursDeclare: decl(r.degagementEntreToursM),
    pointsTraceDeclares: r.traceM ? declaree(r.traceM.length, "u") : { etat: "non-evaluee", raison: "non-declaree", unite: "u" } as QuantiteEscalierBim,
  };
}

type ControleDimension =
  | { readonly etat: "coherent" | "ecart"; readonly ecartM: number; readonly toleranceM: number }
  | { readonly etat: "non-evaluee"; readonly raison: RaisonNonEvaluee };
type TolerancesEscalierBim = Readonly<Partial<Record<"hauteurM" | "gironM" | "largeurM", number>>>;
function comparer(declaration: number, mesure: QuantiteEscalierBim, toleranceM: number | undefined): ControleDimension {
  if (mesure.etat !== "mesuree") return { etat: "non-evaluee", raison: mesure.etat === "non-evaluee" ? mesure.raison : "mesure-absente" };
  if (!naturel(toleranceM)) return { etat: "non-evaluee", raison: "tolerance-absente" };
  const ecartM = Math.abs(mesure.valeur - declaration);
  return { etat: ecartM <= toleranceM + 1e-9 ? "coherent" : "ecart", ecartM, toleranceM };
}

/** Rien n’est déduit des matériaux, du contexte, de la seule trémie ou de valeurs réglementaires implicites. */
export function controlerEscalierBimV2(descriptionBim: EscalierBimV2, mesures?: MesuresEscalierBimV2, tolerances: TolerancesEscalierBim = {}) {
  const q = quantifierEscalierBimV2(descriptionBim, mesures);
  return {
    hauteur: comparer(descriptionBim.parametres.H, q.hauteurMesuree, tolerances.hauteurM),
    giron: comparer(descriptionBim.parametres.g, q.gironMesure, tolerances.gironM),
    largeur: comparer(descriptionBim.parametres.w, q.largeurMesuree, tolerances.largeurM),
    echappeeMesuree: q.echappeeMinMesuree,
    reglementaire: { etat: "non-evaluee", raison: "pas-de-regles" } as const,
  };
}

/** Mesure native (volume étanche), jamais H × L × largeur. N’attribue pas un volume au matériau déclaré. */
export function mesurerVolumeEscalierNatif(m: Modele, occurrence: Id): number | null {
  const e = escalierDeOccurrence(m, occurrence);
  return e && escalierIntact(m, e) ? volume(m, occurrence) : null;
}

type MotifNatif = "escalier-non-natif" | "geometrie-modifiee";
export type PropositionTremieEscalierBim =
  | { readonly etat: "indisponible"; readonly raison: MotifNatif | "dalle-absente" | "dalle-modifiee" | "tremie-invalide" | "ouverture-independante" }
  /** Revue de A sur #890 : le percement transactionnel (LOD-1) refuse ; son motif est gardé tel quel. */
  | { readonly etat: "indisponible"; readonly raison: "tremie-refusee"; readonly motif: string }
  | { readonly etat: "deja-percee"; readonly dalle: Id }
  | { readonly etat: "a-confirmer"; readonly dalle: Id; readonly escalier: Id; readonly contour: readonly Vec3[] };

/** Aperçu seul. Seul le geste « Percer » de la Planche peut décider d’appliquer une trémie. */
/**
 * Revue de A sur #890 (P2, trémies) : une trémie au même contour n'est « déjà percée » que si elle est liée à cet
 * escalier ; une ouverture indépendante au même contour est signalée, jamais reprise. Le percement proposé est rejoué
 * par la préparation transactionnelle LOD-1 (cotes et repères de la dalle protégés) : un refus est montré avec son motif.
 */
function verdictTremie(m: Modele, occurrence: Id, d: Dalle, contour: readonly Vec3[], escalier: Id, identique: (t: readonly Vec3[]) => boolean,
  plans?: Pick<AdaptateurPlans, "union">): PropositionTremieEscalierBim {
  const i = d.tremies.findIndex(identique);
  if (i >= 0) return d.escaliersTremies?.[i] === occurrence ? { etat: "deja-percee", dalle: d.id } : { etat: "indisponible", raison: "ouverture-independante" };
  const r = previsualiserTremiesEscalier(m, { occurrence, cibles: [{ dalle: d.id, action: "percer", trace: "declare", contour }] }, plans);
  if (!r.ok) return { etat: "indisponible", raison: "tremie-refusee", motif: r.motif };
  return { etat: "a-confirmer", dalle: d.id, escalier, contour };
}

export function proposerTremieEscalierBim(m: Modele, occurrence: Id): PropositionTremieEscalierBim {
  const e = escalierDeOccurrence(m, occurrence);
  if (!e) return { etat: "indisponible", raison: "escalier-non-natif" };
  if (!escalierIntact(m, e)) return { etat: "indisponible", raison: "geometrie-modifiee" };
  const d = dalleDArrivee(m, e);
  if (!d) return { etat: "indisponible", raison: "dalle-absente" };
  if (!dalleIntacte(m, d)) return { etat: "indisponible", raison: "dalle-modifiee" };
  const contour = empreinteEscalier(e, d.contour[0]!.z);
  const emp = empreinteEscalier(e, 0);
  const identique = (t: readonly Vec3[]) => tremiePercee({ ...d, tremies: [t] }, e) && t.length === emp.length;
  if (!d.tremies.some(identique)) {
    // Rejoue le validateur natif sur modèle immuable ; écarte le résultat plutôt que de le poser.
    if (!modifierDalle(m, d.id, { tremies: [...d.tremies, contour] }).ok) return { etat: "indisponible", raison: "tremie-invalide" };
  }
  return verdictTremie(m, occurrence, d, contour, e.id, identique);
}

/** Parcours F07.4 : union native des contours de marches attestés, jamais une boîte englobante. */
export function proposerTremieFormeEscalier(m: Modele, occurrence: Id, plans: Pick<AdaptateurPlans,"union">): PropositionTremieEscalierBim {
  const lu=ouvrirObjetEscalierV2(m,occurrence);
  const cible=m.racine.occurrences[occurrence];
  if(!lu||lu.objet.version!==2||!cible)return {etat:"indisponible",raison:"escalier-non-natif"};
  if(lu.geometrie!=="intacte"||cible.masquee)return {etat:"indisponible",raison:"geometrie-modifiee"};
  const dalles=dallesDuModele(m).filter(d=>m.racine.occurrences[d.occurrence]?.niveau===lu.objet.pose.arrivee);
  if(dalles.length!==1)return {etat:"indisponible",raison:dalles.length?"tremie-invalide":"dalle-absente"};
  const d=dalles[0]!;
  if(!dalleIntacte(m,d))return {etat:"indisponible",raison:"dalle-modifiee"};
  try{
    const contour = empreinteForme(lu.objet.parametres,cible.transformation,plans,d.contour[0]!.z);
    if (!contour) return {etat:"indisponible",raison:"tremie-invalide"};
    const identique = (t: readonly Vec3[]) => memeContour(t,contour);
    if(!d.tremies.some(identique)&&!modifierDalle(m,d.id,{tremies:[...d.tremies,contour]}).ok)return {etat:"indisponible",raison:"tremie-invalide"};
    return verdictTremie(m,occurrence,d,contour,lu.objet.id,identique,plans);
  }catch{return {etat:"indisponible",raison:"tremie-invalide"};}
}

type ExportEscalierBim =
  | { readonly ok: false; readonly raison: MotifNatif | "ifc-non-verifie" }
  | { readonly ok: true; readonly export: ExportIfcStructure; readonly preuve: { readonly classe: "IfcStair"; readonly globalId: string; readonly triangles: number } };

/**
 * Export structuré NATIF, sans ajout d’entité IFC à la main, limité à un escalier annoté et intact. L’extension
 * générique ne dispose pas de cette capacité. Le modèle source est inchangé ; aucun autre objet ou géoréférencement
 * n’entre dans l’échange isolé. La relecture doit rendre exactement un IfcStair doté de géométrie.
 */
export function exporterEscalierBimIfcNatif(m: Modele, occurrence: Id, options: Pick<OptionsExportIfcStructure, "schema" | "nom" | "maintenant">): ExportEscalierBim {
  const e = escalierDeOccurrence(m, occurrence);
  const o = m.racine.occurrences[occurrence];
  const bim = rubriqueBim(m, occurrence);
  if (!e || !o || bim?.origine !== "escalier" || bim.classe !== "IfcStair") return { ok: false, raison: "escalier-non-natif" };
  const d = m.definitions[o.definition];
  if (!d || !escalierIntact(m, e) || Object.keys(d.contenu.occurrences).length) return { ok: false, raison: "geometrie-modifiee" };
  const modele = modeleVide();
  const niveaux = Object.fromEntries(Object.entries(m.annotations?.niveaux ?? {}).filter(([id]) => id === e.depart || id === e.arrivee));
  const isolat: Modele = {
    ...modele,
    racine: { ...modele.racine, occurrences: { [occurrence]: o } },
    definitions: { [o.definition]: d },
    annotations: { ...annotationsDe(undefined), escaliers: { [e.id]: e }, niveaux },
  };
  try {
    const resultat = exporterIfcStructure(isolat, { ...options, georef: false, reference: null });
    const relu = lireIfcStructure(resultat.contenu);
    const stair = relu.objets[0];
    if (!stair || relu.objets.length !== 1 || stair.classe !== "IfcStair" || stair.globalId !== bim.globalId ||
      !stair.triangles.length || !relireIfcStructure(resultat, options.schema, resultat.contenu).identique) return { ok: false, raison: "ifc-non-verifie" };
    return { ok: true, export: resultat, preuve: { classe: "IfcStair", globalId: stair.globalId, triangles: stair.triangles.length / 3 } };
  } catch { return { ok: false, raison: "ifc-non-verifie" }; }
}

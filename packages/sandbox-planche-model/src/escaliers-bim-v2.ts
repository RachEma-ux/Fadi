/** Contrat local Escaliers BIM / Planche. Aucune dépendance UI, aucune écriture sur la Planche ni règle réglementaire. */
import { annotationsDe } from "./annotations.js";
import { dalleIntacte, dallesDuModele, modifierDalle } from "./dalles.js";
import { EXPOSITIONS_ESCALIER_DROIT, USAGES_ESCALIER_DROIT, type lireContexteEscalierDroit, dalleDArrivee, empreinteEscalier, escalierDeOccurrence, escalierIntact, tremiePercee } from "./escaliers.js";
import { appliquer, modeleVide, volume, type Id, type Modele } from "./geometrie-libre.js";
import { exporterIfcStructure, lireIfcStructure, relireIfcStructure, rubriqueBim, type ExportIfcStructure, type OptionsExportIfcStructure } from "./ifc-structure.js";
import { v3, type Vec3 } from "./vecteur.js";
import { concevoirEscalierV2 } from "./escaliers-typologies-v2.js";
import { ouvrirObjetEscalierV2 } from "./objet-escalier-v2.js";
import type { AdaptateurPlans, PointPlan } from "./outils/machine.js";

export const FORMAT_ESCALIER_BIM_V2 = "fadi-escalier/2" as const;
export const MAX_OCTETS_ESCALIER_BIM = 16 * 1024;
export const TYPES_ESCALIER_BIM = ["droit", "palier", "l", "u", "balance"] as const;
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
  /** Empreinte émise par le fournisseur de vraie géométrie ; absente avant validation. */
  readonly etatGeometrie?: { readonly empreinte: string };
  readonly materiau?: string;
  readonly contexte?: string;
  /** Déclarations référencées et niveaux du droit natif ; null distingue une donnée non évaluée. */
  readonly contexteDroit?: ContexteDroitBim;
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
  if (!seulement(v, ["format", "id", "parametres", "implantation", "etatGeometrie", "materiau", "contexte", "contexteDroit"])) return refus("forme");
  if (!texte(v.id, 128) || v.id !== v.id.trim()) return refus("identifiant");
  const p = v.parametres;
  // Les bornes de discrétisation sont celles de l’extension Planche, pas des normes de construction.
  if (!objet(p) || !seulement(p, ["type", "H", "n", "g", "w", "portee"]) || !typeEscalier(p.type) ||
      !positif(p.H) || !positif(p.g) || !positif(p.w) || !fini(p.n) || !Number.isInteger(p.n) ||
      p.n < (p.type === "droit" ? 2 : 6) || p.n > 40 || !texte(p.portee, 60, true)) return refus("parametres");
  const i = v.implantation;
  if (!objet(i) || !seulement(i, ["origine", "orientationDeg"]) || !Array.isArray(i.origine) || i.origine.length !== 3 ||
      !fini(i.origine[0]) || !fini(i.origine[1]) || !fini(i.origine[2]) || !fini(i.orientationDeg)) return refus("implantation");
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
  return r.ok ? { ok: true, contenu: JSON.stringify(r.document, null, 2) + "\n" } : r;
}

export type UniteQuantiteEscalier = "m" | "m²" | "m³" | "u";
export type RaisonNonEvaluee = "geometrie-absente" | "geometrie-perimee" | "mesure-absente" | "pas-de-regles" | "tolerance-absente";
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
  | { readonly etat: "indisponible"; readonly raison: MotifNatif | "dalle-absente" | "dalle-modifiee" | "tremie-invalide" }
  | { readonly etat: "deja-percee"; readonly dalle: Id }
  | { readonly etat: "a-confirmer"; readonly dalle: Id; readonly escalier: Id; readonly contour: readonly Vec3[] };

/** Aperçu seul. Seul le geste « Percer » de la Planche peut décider d’appliquer une trémie. */
export function proposerTremieEscalierBim(m: Modele, occurrence: Id): PropositionTremieEscalierBim {
  const e = escalierDeOccurrence(m, occurrence);
  if (!e) return { etat: "indisponible", raison: "escalier-non-natif" };
  if (!escalierIntact(m, e)) return { etat: "indisponible", raison: "geometrie-modifiee" };
  const d = dalleDArrivee(m, e);
  if (!d) return { etat: "indisponible", raison: "dalle-absente" };
  if (!dalleIntacte(m, d)) return { etat: "indisponible", raison: "dalle-modifiee" };
  if (tremiePercee(d, e)) return { etat: "deja-percee", dalle: d.id };
  const contour = empreinteEscalier(e, d.contour[0]!.z);
  // Rejoue le validateur natif sur modèle immuable ; écarte le résultat plutôt que de le poser.
  if (!modifierDalle(m, d.id, { tremies: [...d.tremies, contour] }).ok) return { etat: "indisponible", raison: "tremie-invalide" };
  return { etat: "a-confirmer", dalle: d.id, escalier: e.id, contour };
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
  const plan=concevoirEscalierV2(lu.objet.parametres);
  if(!plan.ok)return {etat:"indisponible",raison:"tremie-invalide"};
  try{
    const formes=plan.conception.surfaces.map(s=>({trous:[],exterieur:s.contourM.map(([x,y])=>{
      const p=appliquer(cible.transformation,v3(x,y,0));
      return [p.x,p.y] as PointPlan;
    })}));
    // Recentrage de précision uniquement ; aucun décalage n'est laissé dans le modèle.
    const [x0,y0]=formes[0]!.exterieur[0]!;
    const unions=plans.union(formes.map(f=>({...f,exterieur:f.exterieur.map(([x,y])=>[x-x0,y-y0] as PointPlan)})));
    if(unions.length!==1||unions[0]!.trous.length||unions[0]!.exterieur.length<3)return {etat:"indisponible",raison:"tremie-invalide"};
    const contour=unions[0]!.exterieur.map(([x,y])=>v3(x+x0,y+y0,d.contour[0]!.z));
    const proche=(a:Vec3,b:Vec3)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)<1e-6;
    const meme=(r:readonly Vec3[])=> r.length===contour.length&&r.some((p,k)=>proche(p,contour[0]!)
      && [1,-1].some(s=>contour.every((q,i)=>proche(q,r[(k+s*i+r.length)%r.length]!))));
    if(d.tremies.some(meme))return {etat:"deja-percee",dalle:d.id};
    if(!modifierDalle(m,d.id,{tremies:[...d.tremies,contour]}).ok)return {etat:"indisponible",raison:"tremie-invalide"};
    return {etat:"a-confirmer",dalle:d.id,escalier:lu.objet.id,contour};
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

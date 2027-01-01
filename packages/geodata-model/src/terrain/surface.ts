/**
 * Surface de terrain lue pour le mode 3D (SRC-4e, contrat surfacique v1.0) : demande, reçu et contrôle du reçu.
 *
 * Le reçu porte les cellules natives du dérivé d'altitude, ou une cellule sur `facteur`, sans moyenne ni interpolation. Une
 * cellule sans valeur reste `null`, jamais zéro. Couleur, éclairage et caméra n'y entrent pas : les changer ne relit rien.
 */
import type { DroitsVersion } from "../droits.js";
import { jsonCanonique, sha256Hex } from "../prix/hachage.js";
import { espacementMetrique } from "./analyse.js";
import type { ReferenceVerticale } from "./catalogue.js";

export const FORMAT_SURFACE_TERRAIN = "geodata.surface-terrain/1";
const VERSION_ALGORITHME = "1";
/** Points remis au navigateur, au plus : le plafond du relief de la Planche (SD-7), dont un essai contrôle l'égalité. */
export const PLAFOND_POINTS_SURFACE = 40_000;

export type EmpriseWgs84 = readonly [ouest: number, sud: number, est: number, nord: number];

export interface DemandeSurface {
  readonly versionId: string;
  /** SHA-256 du dérivé d'altitude relié. */
  readonly empreinte: string;
  readonly produit: "MNT" | "MNS";
  readonly emprise: EmpriseWgs84;
  /** Une cellule lue sur `facteur` dans chaque direction. */
  readonly facteur: number;
}

export interface RecuSurface {
  readonly format: typeof FORMAT_SURFACE_TERRAIN;
  readonly versionId: string;
  readonly empreinte: string;
  readonly produit: "MNT" | "MNS";
  readonly droits: DroitsVersion;
  /** Repère natif du dérivé lu ; `geographique` : ses axes sont en degrés. */
  readonly srid: number;
  readonly geographique: boolean;
  readonly referenceVerticale: ReferenceVerticale;
  readonly unite: "m";
  readonly grille: {
    readonly largeur: number;
    readonly hauteur: number;
    /** Coin nord-ouest de la première cellule lue, repère natif. */
    readonly origine: readonly [x: number, y: number];
    /** Pas natifs, positifs, dans l'unité du repère natif : x croît vers l'est, y décroît vers le sud. */
    readonly pas: readonly [x: number, y: number];
    readonly facteur: number;
  };
  /** Rang par rang, du nord au sud puis d'ouest en est. */
  readonly valeurs: readonly (number | null)[];
  readonly couverture: { readonly valides: number; readonly lues: number };
  readonly pas: { readonly metres: number; readonly declare: { readonly valeur: number; readonly unite: string } };
  readonly precision: { readonly declareeM: number | null; readonly mesureeM: number | null };
  readonly provenance: {
    readonly titre: string; readonly attribution: string; readonly licence: string; readonly date: string | null;
    readonly doi: string | null; readonly publieeLe: string; readonly etiquette: string | null;
  };
  readonly cle: string;
}

const objet = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const fini = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const entierPositif = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) >= 1;

/** Demande reçue : champs connus seulement, rien de complété. */
export function lireDemandeSurface(x: unknown): { readonly ok: true; readonly valeur: DemandeSurface } | { readonly ok: false; readonly motif: string } {
  const non = (motif: string) => ({ ok: false, motif } as const);
  if (!objet(x) || Object.keys(x).some((k) => !["versionId", "empreinte", "produit", "emprise", "facteur"].includes(k))) return non("Demande de surface invalide.");
  const { versionId, empreinte, produit, emprise, facteur } = x;
  if (typeof versionId !== "string" || !versionId.trim() || typeof empreinte !== "string" || !/^[0-9a-f]{64}$/.test(empreinte)) {
    return non("Version et empreinte SHA-256 du dérivé altitude requises ensemble.");
  }
  if (produit !== "MNT" && produit !== "MNS") return non("Produit MNT ou MNS attendu (jamais l'un pour l'autre).");
  if (!entierPositif(facteur)) return non("Facteur entier d'au moins 1 attendu.");
  if (!Array.isArray(emprise) || emprise.length !== 4 || !emprise.every(fini)) return non("Emprise [ouest, sud, est, nord] en WGS 84 attendue.");
  const [ouest, sud, est, nord] = emprise as [number, number, number, number];
  if (ouest < -180 || est > 180 || sud < -90 || nord > 90 || ouest >= est || sud >= nord) return non("Emprise [ouest, sud, est, nord] en WGS 84 attendue.");
  return { ok: true, valeur: { versionId, empreinte, produit, emprise: [ouest, sud, est, nord], facteur } };
}

/** Clé de calcul (CE-01) : les seules entrées qui changent la surface. */
export function cleSurface(d: DemandeSurface, srid: number, droits: DroitsVersion): string {
  return sha256Hex(jsonCanonique({
    methode: FORMAT_SURFACE_TERRAIN, versionAlgorithme: VERSION_ALGORITHME,
    parametres: { emprise: [...d.emprise], facteur: d.facteur, produit: d.produit },
    references: [{ id: d.versionId, revision: d.empreinte }], crs: `EPSG:${srid}`, unite: "m", porteeDroits: droits,
  }));
}

/** Plus petit facteur qui tient le plafond de points pour une fenêtre native. */
export function facteurMinimal(largeur: number, hauteur: number, plafond: number = PLAFOND_POINTS_SURFACE): number {
  let f = Math.max(1, Math.floor(Math.sqrt((largeur * hauteur) / plafond)));
  while (Math.ceil(largeur / f) * Math.ceil(hauteur / f) > plafond) f++;
  return f;
}

export type RefusRecuSurface = "format" | "version" | "droits" | "grille" | "plafond" | "valeurs";

/** Contrôle du reçu par l'hôte, sans réseau : rien n'est dessiné d'un reçu qui ne répond pas exactement à la demande. */
export function verifierRecuSurface(x: unknown, d: DemandeSurface): { readonly ok: true; readonly recu: RecuSurface } | { readonly ok: false; readonly motif: RefusRecuSurface } {
  const non = (motif: RefusRecuSurface) => ({ ok: false, motif } as const);
  if (!objet(x) || x["format"] !== FORMAT_SURFACE_TERRAIN || x["unite"] !== "m") return non("format");
  if (x["versionId"] !== d.versionId || x["empreinte"] !== d.empreinte || x["produit"] !== d.produit) return non("version");
  const droits = x["droits"];
  if (!objet(droits) || droits["consultation"] !== "autorise" || droits["calcul"] !== "autorise") return non("droits");
  const { grille: g, valeurs, couverture: c, srid } = x;
  if (!entierPositif(srid) || typeof x["geographique"] !== "boolean" || !objet(g) || !entierPositif(g["largeur"]) || !entierPositif(g["hauteur"]) || g["facteur"] !== d.facteur
    || !Array.isArray(g["origine"]) || g["origine"].length !== 2 || !g["origine"].every(fini)
    || !Array.isArray(g["pas"]) || g["pas"].length !== 2 || !g["pas"].every((p) => fini(p) && p > 0)) return non("grille");
  const points = g["largeur"] * g["hauteur"];
  if (points > PLAFOND_POINTS_SURFACE) return non("plafond");
  if (!Array.isArray(valeurs) || valeurs.length !== points || !objet(c) || c["lues"] !== points) return non("valeurs");
  let valides = 0;
  for (const v of valeurs) { if (v === null) continue; if (!fini(v)) return non("valeurs"); valides++; }
  if (!valides || c["valides"] !== valides) return non("valeurs");
  if (x["cle"] !== cleSurface(d, srid, droits as unknown as DroitsVersion)) return non("version");
  if (!objet(x["referenceVerticale"]) || !objet(x["pas"]) || !objet(x["precision"]) || !objet(x["provenance"])) return non("format");
  return { ok: true, recu: x as unknown as RecuSurface };
}

export interface PointSurface { readonly x: number; readonly y: number; readonly z: number }

/**
 * Conversion native → locale, nommée (CS-5.2) : mètres, x vers l'est, y vers le nord, origine au centre de la grille lue. Un
 * repère projeté garde ses propres mètres ; un repère géographique est mis à l'échelle à la latitude du centre. L'altitude est
 * celle du reçu, dans sa référence verticale publiée, sans exagération.
 */
export function grilleLocaleSurface(r: RecuSurface): (PointSurface | null)[][] {
  const { largeur, hauteur, origine, pas, facteur } = r.grille;
  const latitude = origine[1] - (pas[1] * facteur * hauteur) / 2;
  const metre = r.geographique ? espacementMetrique(latitude, 1, 1) : { pasX: 1, pasY: 1 };
  const dx = pas[0] * facteur * metre.pasX, dy = pas[1] * facteur * metre.pasY;
  return Array.from({ length: hauteur }, (_, l) => Array.from({ length: largeur }, (_, c) => {
    const z = r.valeurs[l * largeur + c];
    return z === null || z === undefined ? null : { x: (c - (largeur - 1) / 2) * dx, y: ((hauteur - 1) / 2 - l) * dy, z };
  }));
}

/** Pourquoi un lien enregistré n'ouvre plus rien. */
export const MOTIFS_LIEN_FERME = [
  "lien-retire", "couche-retiree", "couche-droit", "relief-retire", "relief-remplace", "relief-indisponible", "relief-droit", "relief-fichier",
] as const;
export type MotifLienFerme = (typeof MOTIFS_LIEN_FERME)[number];

/** Relief relié à une donnée retenue, évalué à la lecture. L'absence de lien est `null`, distincte d'un lien fermé. */
export type LienRelief =
  | { readonly etat: "ouvert"; readonly versionId: string; readonly empreinte: string; readonly produit: "MNT" | "MNS"; readonly titre: string; readonly emprise: EmpriseWgs84 }
  | { readonly etat: "ferme"; readonly motif: MotifLienFerme; readonly motifRetrait: string | null; /** `null` : le relief ne se consulte plus, son titre non plus. */ readonly titre: string | null };

/** État courant des deux versions d'un lien, tel que la base le rend. */
export interface EtatLienRelief {
  readonly retire: boolean;
  readonly couche: { readonly publiee: boolean; readonly consultable: boolean };
  readonly relief: { readonly etat: string; readonly droits: DroitsVersion; readonly distant: boolean; readonly empreinteCourante: string | null };
  readonly empreinteLiee: string;
}

/** Le premier motif qui ferme le lien, ou `null` : aucun geste n'est requis pour qu'il se ferme. */
export function motifLienFerme(l: EtatLienRelief): MotifLienFerme | null {
  if (l.retire) return "lien-retire";
  if (!l.couche.publiee) return "couche-retiree";
  if (!l.couche.consultable) return "couche-droit";
  if (l.relief.etat === "retire") return "relief-retire";
  if (l.relief.etat === "remplace") return "relief-remplace";
  if (l.relief.etat !== "publie") return "relief-indisponible";
  if (l.relief.droits.consultation !== "autorise" || l.relief.droits.calcul !== "autorise") return "relief-droit";
  return l.relief.distant || l.relief.empreinteCourante !== l.empreinteLiee ? "relief-fichier" : null;
}

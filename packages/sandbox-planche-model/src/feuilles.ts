import { estFenetreAtelierBois, projectionAtelierBois, TITRES_ATELIER_BOIS, VUES_ATELIER_BOIS } from "./atelier-bois-projection.js";
/**
 * Feuilles de dessin de la Planche (cas 4 du catalogue des extensions, étape 6 : D7-F11-013, D7-F11-012, D7-F11-011). Pur :
 * ni React, ni DOM.
 *
 * - Feuille (`annotations.feuilles`, préfixe « k ») : format A0 à A4 calculé selon ISO 216 (A0 d'un mètre carré au
 *   rapport √2, chaque format moitié du précédent, arrondi au millimètre inférieur), sens, cadre ISO 5457 (20 mm de
 *   reliure à gauche, 10 mm ailleurs), cartouche saisi (un champ vide reste vide), fenêtres de vue.
 * - Fenêtre de vue : plan vectoriel d'une scène (ou de la vue de dessus) à une échelle de la série, posé au millimètre.
 * - Composition en primitives (mm, y vers le bas), rendue en SVG (aperçu) et en PDF vectoriel multipage à l'échelle
 *   exacte : 1 mm de la feuille = 1 mm du PDF ; relecture du fichier émis pour contrôler ses formats.
 */
import { composerReperesChantier, type RepereChantierCompose } from "./chantier-feuille-rendu.js";
import { estChantierFeuille } from "./chantier-feuille.js";
import { estFacadePlacee, projeterFacadePlacee, titreFacadePlacee } from "./facades-communes.js";
import { cadrerSerieFacades } from "./cadrage-facades.js";
import { surfacesMetreesParBalise } from "./metres.js";
import { versionsTerrainDocumentaire } from "./site-documentaire.js";
import { soleilDocumentaire } from "./soleil-documentaire.js";
import { revetementsDocumentaires } from "./revetements-documentaires.js";
import { reservationsDocumentaires } from "./reservations-documentaires.js";
import { estGabaritDocumentaire, type RoleDocumentaire } from "./gabarits-documentaires.js";
import type { InstantaneRevision } from "./revision-feuille.js";
import { sha256Hex } from "./empreinte.js";
import { texteCanonique } from "./versions-l7.js";
import type { FamilleHachure, Feuille, FenetreVue, MotifHachure, PlanDeCoupe, Scene } from "./annotations.js";
import { type Id, type Modele, type StatutTravaux, modifierAnnotations } from "./geometrie-libre.js";
import type { ZeroProjet } from "./altitude-zero.js";
import { dessinerCote } from "./cotes.js";
import { type ClasseTrait, type P2, type PlanProjete, type VueProjection, planDeCoupeActif, projeterPlan, repereVue } from "./plan-vectoriel.js";
import { dot } from "./vecteur.js";
import { DETAIL_OMIS_DEFAUT, NATURES_VUE, type DetailVue, type NatureVue, baliseCacheeALEchelle, estCoupeVue, estDetailOmis, estDetailVue, estPlanEtageVue, lignesGabarit, omettreDetails, planDeCoupeEtage, projeterCoupe, projeterPlanEtage, rognerAuCadre, verifierCoupe, verifierPlanEtage, vueDeCoupe, estAxoVue, estPerspectiveVue, projeterAxonometrie, projeterCoupePerspective, verifierPerspective } from "./vues-derivees.js";
import { chaine, estElevationVue, projeterElevation, texteMillimetres, verifierElevation } from "./elevations.js";
import type { FormatCote } from "./annotations.js";
import { HAUTEURS_ISO_3098, TEXTES_DEFAUT, echelleGraphiquePapier, echelleValide, hauteurIso3098, libelleEchelle, ligneDeLEchelle, texteGraduation } from "./echelles.js";
import { directionNord } from "./emplacement.js";
import { type CoteDessinee, LIBELLES_HAUTEUR_TN, type LibellesHauteurTN, chaineNiveaux, dessinerControles, dessinerCoteFeuille, estChainesNiveaux, estControles, estCotesFeuille, hauteurDepuisTN } from "./cotes-feuille.js";
import { type AnnotationsVue, LIBELLES_D4B, annotationsDeVue, estEscaliersInverses } from "./annotations-vues.js";
import { LIBELLES_D4C, type LibellesD4c, type NotePosee, type SurfaceFenetre, type SymbolePose, estFleches, estNotesPosees, estPointsCoordonnes, estSurfacesFenetre, estSymbolesPoses, estTableauPoints, legendeNotes, lignesPoints, numeroPointSuivant, pointDeBaseDe, taillePapierSymbole, traitsSymbole } from "./reperage-feuille.js";
import { symbolesGabarit } from "./balises-l4.js";
import { type HabillageVue, type LigneProfil, estProfilVue, estToitureVue, projeterProfil, projeterToiture, verifierProfil, verifierToiture } from "./vues-profils-toiture.js";
import { type PoliceTrueType, sousEnsembleTrueType } from "./police-pdf.js";
import { estListeHabillagesFeuille, type HabillageFeuille } from "./habillage-feuille.js";
import { donneesFicheObjet, estVueFicheObjet, projeterVueFicheObjet, sourceVueFicheObjetDisponible, type GenreVueFicheObjet } from "./fiche-objet-geometrie.js";
import { DEMI_TEINTE, PERMIS_DEFAUT, calqueDeLaBalise, type Rvb, estDemiTeinte, estRemplacementsFenetre, estSortieFeuille, grisDeNoir, ligneDeLaCouleur, rendreBalise, rvbDe, tracerCroquis } from "./sorties.js";
import { CREDIT_A_DEMANDER, mentionsTerrainSite } from "./origine-objets.js";
import { replierMention } from "./terrain-site.js";

/** Épaisseurs des traits (mm papier) : convention graphique du dessin, pas une donnée de projet. */
export const EPAISSEURS_TRAITS: Readonly<Record<ClasseTrait, number>> = { coupe: 0.5, vu: 0.18, cache: 0.13 };
/** Série d'origine des échelles (dénominateurs) ; la série complète est ECHELLES_NORMALISEES (`echelles.ts`). */
export const ECHELLES_SERIE: readonly number[] = [1, 5, 10, 20, 50, 100, 200, 500];
export const FORMATS_A: readonly (0 | 1 | 2 | 3 | 4)[] = [0, 1, 2, 3, 4];
/** Cadre ISO 5457 : bande de reliure à gauche, marge ailleurs (mm). */
export const CADRE = { reliure: 20, marge: 10 } as const;
/** (C2, D1b) Longueur de la mire de contrôle d'impression (mm papier). */
export const MIRE_MM = 100;
/** Cartouche : trois rangs de 9 mm sur 180 mm, en bas à droite dans le cadre. */
export const CARTOUCHE = { largeur: 180, rang: 9 } as const;
const NUMERO_MAX = 20;
const NOM_MAX = 80;
const INDICE_MAX = 10;
const CHAMP_MAX = 80;
/** Fenêtres de vue par feuille au plus (même borne que la relecture `estFeuille`). */
export const FENETRES_MAX = 32;
/** Lignes de hachure d'une famille au plus dans une poche du PDF ; au-delà l'export est refusé, jamais tronqué. */
export const LIGNES_HACHURE_MAX = 4000;

/** Dimensions d'un format A (mm) : petit côté × grand côté. */
export function formatA(rang: number): { readonly court: number; readonly long: number } {
  let long = Math.round(1000 * 2 ** 0.25);
  let court = Math.round(1000 * 2 ** -0.25);
  for (let i = 0; i < rang; i++) [long, court] = [court, Math.floor(long / 2)];
  return { court, long };
}
/** (C2, D1d) Formats allongés permis (ISO 5457) : rang du format A et facteurs. */
export const ALLONGES: Readonly<Record<number, readonly (3 | 4 | 5)[]>> = { 2: [3, 4], 3: [3, 4], 4: [3, 4, 5] };
/** (C2, D1d) Largeurs de rouleau (mm) ; longueur calculée, bornée. */
export const ROULEAUX: readonly (420 | 594 | 841 | 914)[] = [420, 594, 841, 914];
/** Longueur de rouleau au plus (mm) : la page PDF est limitée à 14 400 pt (5 080 mm). */
export const ROULEAU_LONGUEUR_MAX = 5000;

/**
 * Dimensions d'une feuille (mm). Allongé : petit côté = grand côté du format A, grand côté = facteur × son petit côté.
 * Rouleau : petit côté = largeur du rouleau, grand côté = `longueur` (calculée par `longueurRouleau`), sinon √2 × largeur.
 */
export function dimensionsFeuille(f: Pick<Feuille, "format" | "sens"> & Partial<Pick<Feuille, "allonge" | "rouleau">>, longueur?: number): { readonly largeur: number; readonly hauteur: number } {
  const a = formatA(f.format);
  const d = f.rouleau ? { court: f.rouleau, long: Math.max(f.rouleau, Math.round(longueur ?? f.rouleau * Math.SQRT2)) } : f.allonge ? { court: a.long, long: f.allonge * a.court } : a;
  return f.sens === "paysage" ? { largeur: d.long, hauteur: d.court } : { largeur: d.court, hauteur: d.long };
}

/**
 * (C2, D1d) Longueur d'un rouleau (mm) : le dessin le plus éloigné (fenêtres, avec 25 mm pour le titre et les
 * symboles) plus la marge du cadre, arrondie aux 10 mm supérieurs ; au moins la place du cartouche et la largeur.
 */
export function longueurRouleau(m: Modele, f: Feuille): number {
  if (!f.rouleau) return 0;
  let fin = 0;
  for (const w of f.fenetres) {
    if (w.elevation) {
      fin = Math.max(fin, f.sens === "paysage" ? w.x + 60 : w.y + 31);
      continue;
    }
    // Un détail lié se résout par sa fenêtre source : les fenêtres de la feuille sont fournies.
    const c = projectionFenetre(m, w, { fenetres: f.fenetres }).plan.cadre;
    const k = 1000 / w.echelle;
    const lw = c ? (c.max.x - c.min.x) * k : 0;
    const hw = c ? (c.max.y - c.min.y) * k : 0;
    fin = Math.max(fin, f.sens === "paysage" ? w.x + Math.max(lw, 60) : w.y + hw + 25);
  }
  const minimum = f.sens === "paysage" ? CADRE.reliure + CARTOUCHE.largeur + CADRE.marge : 2 * CADRE.marge + 3 * CARTOUCHE.rang + 20;
  return Math.min(ROULEAU_LONGUEUR_MAX, Math.max(f.rouleau, minimum, Math.ceil((fin + CADRE.marge + (f.sens === "paysage" ? 0 : 3 * CARTOUCHE.rang + 15)) / 10) * 10));
}

/** (C2, D1d) Zones de la feuille (mm papier) : dessin, texte (colonne au-dessus du cartouche) et cartouche. */
export interface ZonesFeuille {
  readonly dessin: { readonly x: number; readonly y: number; readonly largeur: number; readonly hauteur: number };
  readonly texte: { readonly x: number; readonly y: number; readonly largeur: number; readonly hauteur: number };
  readonly cartouche: { readonly x: number; readonly y: number; readonly largeur: number; readonly hauteur: number };
}
function zonesDe(cadre: { x: number; y: number; largeur: number; hauteur: number }): ZonesFeuille {
  const hc = 3 * CARTOUCHE.rang;
  const xt = cadre.x + cadre.largeur - CARTOUCHE.largeur;
  return {
    dessin: { x: cadre.x, y: cadre.y, largeur: xt - cadre.x, hauteur: cadre.hauteur },
    texte: { x: xt, y: cadre.y, largeur: CARTOUCHE.largeur, hauteur: cadre.hauteur - hc - 10 },
    cartouche: { x: xt, y: cadre.y + cadre.hauteur - hc, largeur: CARTOUCHE.largeur, hauteur: hc },
  };
}

/**
 * (C2, D1d) Repères ISO 5457 posés dans la marge : centrage (0,7 mm, du bord du papier à 5 mm dans le cadre), grille de
 * repérage (cases égales de 25 à 75 mm, en nombre pair : chiffres en haut et en bas, lettres à gauche et à droite) et
 * marques de pliage au format A4 (bord bas et bord haut, depuis la droite : 190 mm puis 210 mm ; pli horizontal à 297 mm).
 */
function poserReperes(prims: PrimitiveFeuille[], largeur: number, hauteur: number, cadre: { x: number; y: number; largeur: number; hauteur: number }): void {
  const xm = cadre.x + cadre.largeur / 2;
  const ym = cadre.y + cadre.hauteur / 2;
  for (const [a, b] of [
    [{ x: xm, y: 0 }, { x: xm, y: cadre.y + 5 }],
    [{ x: xm, y: hauteur }, { x: xm, y: cadre.y + cadre.hauteur - 5 }],
    [{ x: 0, y: ym }, { x: cadre.x + 5, y: ym }],
    [{ x: largeur, y: ym }, { x: cadre.x + cadre.largeur - 5, y: ym }],
  ] as const)
    prims.push({ genre: "trait", a, b, epaisseur: 0.7 });
  const cases = (l: number) => Math.max(2, 2 * Math.round(l / 100));
  const nx = cases(cadre.largeur);
  const ny = cases(cadre.hauteur);
  for (let i = 0; i <= nx; i++) {
    const x = cadre.x + (i * cadre.largeur) / nx;
    if (i > 0 && i < nx) for (const [y1, y2] of [[cadre.y - 5, cadre.y], [cadre.y + cadre.hauteur, cadre.y + cadre.hauteur + 5]] as const) prims.push({ genre: "trait", a: { x, y: y1 }, b: { x, y: y2 }, epaisseur: 0.35 });
    if (i < nx) {
      const xc = x + cadre.largeur / nx / 2;
      prims.push({ genre: "texte", x: xc, y: cadre.y - 1.5, taille: 2.5, texte: String(i + 1), ancre: "milieu" });
      prims.push({ genre: "texte", x: xc, y: cadre.y + cadre.hauteur + 4.2, taille: 2.5, texte: String(i + 1), ancre: "milieu" });
    }
  }
  for (let j = 0; j <= ny; j++) {
    const y = cadre.y + (j * cadre.hauteur) / ny;
    if (j > 0 && j < ny) for (const [x1, x2] of [[cadre.x - 5, cadre.x], [cadre.x + cadre.largeur, cadre.x + cadre.largeur + 5]] as const) prims.push({ genre: "trait", a: { x: x1, y }, b: { x: x2, y }, epaisseur: 0.35 });
    if (j < ny) {
      const yc = y + cadre.hauteur / ny / 2 + 0.9;
      const lettre = String.fromCharCode(65 + (j % 26));
      prims.push({ genre: "texte", x: cadre.x - 2.5, y: yc, taille: 2.5, texte: lettre, ancre: "milieu" });
      prims.push({ genre: "texte", x: cadre.x + cadre.largeur + 2.5, y: yc, taille: 2.5, texte: lettre, ancre: "milieu" });
    }
  }
  // Pliage A4 : seulement au-delà du format A4.
  if (largeur > 297 + 1 || hauteur > 297 + 1) {
    for (let x = largeur - 190; x > CADRE.reliure + 1; x -= 210)
      for (const [y1, y2] of [[0, 4], [hauteur - 4, hauteur]] as const) prims.push({ genre: "trait", a: { x, y: y1 }, b: { x, y: y2 }, epaisseur: 0.25 });
    for (let y = hauteur - 297; y > 1; y -= 297)
      for (const [x1, x2] of [[0, 4], [largeur - 4, largeur]] as const) prims.push({ genre: "trait", a: { x: x1, y }, b: { x: x2, y }, epaisseur: 0.25 });
  }
}

// ————————————————————————————————————————————————————————————— Validation et édition

export type ErreurFeuille = "numero" | "nom" | "indice" | "cartouche" | "format" | "echelle" | "scene" | "coupe" | "position" | "absent" | "limite" | "elevation" | "textes" | "symboles" | "mire" | "sortie" | "demi-teinte" | "lien" | "lien-echelle" | "remplacements" | "allonge" | "rouleau" | "reperes" | "nature" | "niveau" | "dessus" | "detail" | "plans" | "terrain" | "detail-source" | "perspective" | "chemin" | "descentes" | "cotes" | "controles" | "points" | "point-de-base" | "note" | "surface" | "symbole" | "symbole-incomplet" | "fleche";

const texteBorne = (v: unknown, max: number, vide = true): v is string => typeof v === "string" && v.length <= max && (vide || v.trim().length > 0);
const fini = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function estFenetre(v: unknown): v is FenetreVue {
  if (typeof v !== "object" || v === null) return false;
  const w = v as Record<string, unknown>;
  return typeof w["id"] === "string" && /^v[0-9]+$/.test(w["id"]) && (w["scene"] === null || typeof w["scene"] === "string") && echelleValide(w["echelle"]) && (w["coupe"] === null || typeof w["coupe"] === "string") && fini(w["x"]) && fini(w["y"]) && (w["elevation"] === undefined || estElevationVue(w["elevation"])) && (w["symboles"] === undefined || typeof w["symboles"] === "boolean") && (w["demiTeinte"] === undefined || estDemiTeinte(w["demiTeinte"])) && (w["remplacements"] === undefined || estRemplacementsFenetre(w["remplacements"])) && (w["lien"] === undefined || (typeof w["lien"] === "string" && /^v[0-9]+$/.test(w["lien"]) && w["lien"] !== w["id"])) && natureValide(w) && cotesD4aValides(w) && ficheValide(w);
}
function ficheValide(w: { readonly ficheObjet?: unknown; readonly scene?: unknown; readonly coupe?: unknown; readonly elevation?: unknown; readonly nature?: unknown }): boolean {
  return w.ficheObjet === undefined || (estVueFicheObjet(w.ficheObjet) && w.scene === null &&
    w.coupe === "aucune" && w.elevation === undefined && w.nature === undefined);
}
/** (C2, D4a) Réglages de cotation : chaîne des niveaux et hauteur depuis le TN seulement sur une coupe. */
function cotesD4aValides(w: Record<string, unknown>): boolean {
  if (w["atelierBois"] !== undefined && (!estFenetreAtelierBois(w["atelierBois"]) || w["nature"] !== undefined || w["elevation"] !== undefined || w["scene"] !== null || w["coupe"] !== "aucune")) return false;
  if (w["cotesModele"] !== undefined && w["cotesModele"] !== false) return false;
  if (w["cotesFeuille"] !== undefined && !estCotesFeuille(w["cotesFeuille"])) return false;
  if (w["chainesNiveaux"] !== undefined && (!estChainesNiveaux(w["chainesNiveaux"]) || w["nature"] !== "coupe")) return false;
  if (w["hauteurTN"] !== undefined && (w["hauteurTN"] !== true || w["nature"] !== "coupe")) return false;
  // (C2, D4b) Annotations dérivées : interrupteurs et escaliers inversés.
  if (w["reperesCoupe"] !== undefined && w["reperesCoupe"] !== false) return false;
  for (const k of ["etiquettesBaies", "escaliersPlan", "filesTrame"]) if (w[k] !== undefined && w[k] !== true) return false;
  if (w["escaliersInverses"] !== undefined && !estEscaliersInverses(w["escaliersInverses"])) return false;
  // (C2, D4c) Repérage : points coordonnés, carroyage, notes posées, surfaces.
  if (w["pointsCoordonnes"] !== undefined && !estPointsCoordonnes(w["pointsCoordonnes"])) return false;
  if (w["carroyage"] !== undefined && w["carroyage"] !== true) return false;
  if (w["notes"] !== undefined && !estNotesPosees(w["notes"])) return false;
  if (w["surfaces"] !== undefined && !estSurfacesFenetre(w["surfaces"])) return false;
  return true;
}
/** (C2, D3a, D3b) Nature et ses réglages : chaque nature porte les siens, et seulement les siens. */
const REGLAGE_NATURE: Readonly<Record<NatureVue, "etage" | "coupeVue" | "detail" | "axo" | "perspective" | "profil" | "toiture" | "facade">> = { "plan-etage": "etage", coupe: "coupeVue", detail: "detail", axonometrie: "axo", perspective: "perspective", profil: "profil", toiture: "toiture", facade: "facade" };
const VALIDE_REGLAGE = { etage: estPlanEtageVue, coupeVue: estCoupeVue, detail: estDetailVue, axo: estAxoVue, perspective: estPerspectiveVue, profil: estProfilVue, toiture: estToitureVue, facade: estFacadePlacee } as const;
function natureValide(w: Record<string, unknown>): boolean {
  const n = w["nature"];
  if (n !== undefined && !NATURES_VUE.includes(n as NatureVue)) return false;
  if (w["detailOmis"] !== undefined && !estDetailOmis(w["detailOmis"])) return false;
  const attendu = n === undefined ? null : REGLAGE_NATURE[n as NatureVue];
  for (const k of ["etage", "coupeVue", "detail", "axo", "perspective", "profil", "toiture", "facade"] as const) {
    if (k === attendu) {
      if (!VALIDE_REGLAGE[k](w[k])) return false;
    } else if (w[k] !== undefined) return false;
  }
  if (n === "facade" && (w["scene"] !== null || w["coupe"] !== "aucune")) return false;
  return n === undefined || w["elevation"] === undefined;
}
/** (C2, D3b) Détails liés : source sur la même feuille, de nature coupe ou plan d'étage ; repères distincts. */
function detailsValides(fenetres: readonly FenetreVue[]): boolean {
  const reperes = new Set<number>();
  return fenetres.every((w) => {
    if (!w.detail) return true;
    const s = fenetres.find((x) => x.id === w.detail!.source);
    if (!s || (s.nature !== "coupe" && s.nature !== "plan-etage") || reperes.has(w.detail.repere)) return false;
    reperes.add(w.detail.repere);
    return true;
  });
}
/** (C2, D1d) Liens réciproques entre fenêtres existantes de même échelle. */
function liensValides(fenetres: readonly FenetreVue[]): boolean {
  return fenetres.every((w) => {
    if (w.lien === undefined) return true;
    const o = fenetres.find((x) => x.id === w.lien);
    return !!o && o.lien === w.id && Math.abs(o.echelle - w.echelle) < 1e-9;
  });
}

/** Feuille reçue (document, delta) : jamais crue sur parole. */
export function estFeuille(id: Id, v: unknown): v is Feuille {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const w = v as Record<string, unknown>;
  const c = w["cartouche"] as Record<string, unknown> | undefined;
  return (
    w["id"] === id &&
    /^k[0-9a-z]+$/.test(id) &&
    texteBorne(w["numero"], NUMERO_MAX, false) &&
    texteBorne(w["nom"], NOM_MAX) &&
    texteBorne(w["indice"], INDICE_MAX) &&
    FORMATS_A.includes(w["format"] as 0) &&
    (w["sens"] === "paysage" || w["sens"] === "portrait") &&
    typeof c === "object" &&
    c !== null &&
    texteBorne(c["projet"], CHAMP_MAX) &&
    texteBorne(c["phase"], CHAMP_MAX) &&
    texteBorne(c["date"], CHAMP_MAX) &&
    Array.isArray(w["fenetres"]) &&
    w["fenetres"].length <= FENETRES_MAX &&
    w["fenetres"].every(estFenetre) &&
    new Set((w["fenetres"] as FenetreVue[]).map((f) => f.id)).size === w["fenetres"].length &&
    liensValides(w["fenetres"] as FenetreVue[]) &&
    detailsValides(w["fenetres"] as FenetreVue[]) &&
    (w["textes"] === undefined || textesValides(w["textes"])) &&
    (w["habillages"] === undefined || estListeHabillagesFeuille(w["habillages"])) &&
    (w["mire"] === undefined || typeof w["mire"] === "boolean") &&
    (w["sortie"] === undefined || estSortieFeuille(w["sortie"])) &&
    (w["allonge"] === undefined || (ALLONGES[w["format"] as number] ?? []).includes(w["allonge"] as 3)) &&
    (w["rouleau"] === undefined || (ROULEAUX.includes(w["rouleau"] as 420) && w["allonge"] === undefined)) &&
    (w["reperes"] === undefined || typeof w["reperes"] === "boolean") &&
    (w["controles"] === undefined || estControles(w["controles"])) &&
    (w["gabaritDocumentaire"] === undefined || estGabaritDocumentaire(w["gabaritDocumentaire"])) &&
    (w["chantier"] === undefined || estChantierFeuille(w["chantier"])) &&
    reperageFeuilleValide(w)
  );
}

/** Les symboles papier historiques conservent leur comportement même si leur fenêtre d'échelle a disparu. */
function ancragesValides(symboles: Feuille["symboles"], fenetres: readonly FenetreVue[]): boolean {
  return (symboles ?? []).every(({ ancrageDetail: a }) =>
    !a || a.orphelin || fenetres.some((w) => w.id === a.fenetre && w.nature === "detail" && !!w.detail));
}

function orphelinerSymboles(f: Feuille, retirees: ReadonlySet<string>): Feuille {
  if (!f.symboles?.some((s) => s.ancrageDetail && retirees.has(s.ancrageDetail.fenetre))) return f;
  return { ...f, symboles: f.symboles.map((s) => {
    const a = s.ancrageDetail;
    return a && retirees.has(a.fenetre) && !a.orphelin ? { ...s, ancrageDetail: { ...a, orphelin: true } } : s;
  }) };
}

/** (C2, D4c) Tableau des points, symboles, flèches ; numéros de points uniques sur toute la feuille. */
function reperageFeuilleValide(w: Record<string, unknown>): boolean {
  if (w["tableauPoints"] !== undefined && !estTableauPoints(w["tableauPoints"])) return false;
  if (w["symboles"] !== undefined && !estSymbolesPoses(w["symboles"])) return false;
  if (w["fleches"] !== undefined && !estFleches(w["fleches"])) return false;
  if (!ancragesValides(w["symboles"] as Feuille["symboles"], w["fenetres"] as FenetreVue[])) return false;
  const numeros = (w["fenetres"] as FenetreVue[]).flatMap((f) => (f.pointsCoordonnes ?? []).map((p) => p.numero));
  return new Set(numeros).size === numeros.length;
}

/** Hauteurs des textes d'une feuille : deux valeurs de la série ISO 3098. */
function textesValides(v: unknown): v is NonNullable<Feuille["textes"]> {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const t = v as Record<string, unknown>;
  return hauteurIso3098(t["titres"]) && hauteurIso3098(t["cotes"]) && Object.keys(t).length === 2;
}

export type ResultatFeuille = { readonly ok: true; readonly modele: Modele; readonly id: Id } | { readonly ok: false; readonly erreur: ErreurFeuille };

/** Numéro proposé pour une nouvelle feuille : « 1 », « 2 »… le premier libre (l'utilisateur le renomme). */
export function numeroFeuilleSuivant(m: Modele): string {
  const pris = new Set(Object.values(m.annotations?.feuilles ?? {}).map((f) => f.numero));
  let n = 1;
  while (pris.has(String(n))) n++;
  return String(n);
}

function verifierFeuille(f: Omit<Feuille, "id" | "fenetres">): ErreurFeuille | null {
  if (!texteBorne(f.numero, NUMERO_MAX, false)) return "numero";
  if (!texteBorne(f.nom, NOM_MAX)) return "nom";
  if (f.chantier !== undefined && !estChantierFeuille(f.chantier)) return "lien";
  if (f.gabaritDocumentaire !== undefined && !estGabaritDocumentaire(f.gabaritDocumentaire)) return "lien";
  if (!texteBorne(f.indice, INDICE_MAX)) return "indice";
  if (!FORMATS_A.includes(f.format) || (f.sens !== "paysage" && f.sens !== "portrait")) return "format";
  if (![f.cartouche.projet, f.cartouche.phase, f.cartouche.date].every((x) => texteBorne(x, CHAMP_MAX))) return "cartouche";
  if (f.textes !== undefined && !textesValides(f.textes)) return "textes";
  if (f.habillages !== undefined && !estListeHabillagesFeuille(f.habillages)) return "position";
  if (f.mire !== undefined && typeof f.mire !== "boolean") return "mire";
  if (f.sortie !== undefined && !estSortieFeuille(f.sortie)) return "sortie";
  if (f.allonge !== undefined && !(ALLONGES[f.format] ?? []).includes(f.allonge)) return "allonge";
  if (f.rouleau !== undefined && (!ROULEAUX.includes(f.rouleau) || f.allonge !== undefined)) return "rouleau";
  if (f.reperes !== undefined && typeof f.reperes !== "boolean") return "reperes";
  if (f.controles !== undefined && !estControles(f.controles)) return "controles";
  if (f.tableauPoints !== undefined && !estTableauPoints(f.tableauPoints)) return "points";
  if (f.symboles !== undefined && !estSymbolesPoses(f.symboles)) return "symbole";
  if (f.fleches !== undefined && !estFleches(f.fleches)) return "fleche";
  return null;
}

/** Crée une feuille A3 paysage sans fenêtre (un pas). */
export function creerFeuille(m: Modele, v: { readonly numero: string; readonly nom: string; readonly cartouche?: Partial<Feuille["cartouche"]> }): ResultatFeuille {
  const f = { numero: v.numero.trim(), nom: v.nom.trim(), indice: "", format: 3 as const, sens: "paysage" as const, cartouche: { projet: v.cartouche?.projet?.trim() ?? "", phase: v.cartouche?.phase?.trim() ?? "", date: v.cartouche?.date?.trim() ?? "" } };
  const e = verifierFeuille(f);
  if (e) return { ok: false, erreur: e };
  let id = "" as Id;
  const modele = modifierAnnotations(m, (a, nouvel) => {
    id = nouvel("k");
    a.feuilles[id] = { ...f, id, fenetres: [] };
  }).modele;
  return { ok: true, modele, id };
}

/** Modifie les champs d'une feuille (numéro, nom, indice, format, sens, cartouche) en un pas. */
/** Champs modifiables d'une feuille ; `undefined` retire l'allonge ou le rouleau (retour au format A). */
export type ModificationFeuille = Partial<Omit<Feuille, "id" | "fenetres" | "allonge" | "rouleau" | "tableauPoints" | "symboles" | "fleches">> & { readonly allonge?: Feuille["allonge"] | undefined; readonly rouleau?: Feuille["rouleau"] | undefined; readonly tableauPoints?: Feuille["tableauPoints"] | undefined; readonly symboles?: Feuille["symboles"] | undefined; readonly fleches?: Feuille["fleches"] | undefined };
/** Les éléments papier ne sont ni recadrés ni redimensionnés lorsqu'un format plus petit est choisi. */
export function habillageDansCadre(m: Modele, f: Feuille, h: HabillageFeuille): boolean {
  const { largeur, hauteur } = dimensionsFeuille(f, f.rouleau ? longueurRouleau(m, f) : undefined);
  const points = h.genre === "texte" ? [
    { x: h.point.x, y: h.point.y - h.hauteur },
    { x: h.point.x + largeurTexteFeuille(h.texte, h.hauteur), y: h.point.y },
  ] : h.points;
  const margeTrait = h.genre === "texte" ? 0 : h.plume / 2;
  return points.every(p => p.x >= CADRE.reliure + margeTrait && p.x <= largeur - CADRE.marge - margeTrait &&
    p.y >= CADRE.marge + margeTrait && p.y <= hauteur - CADRE.marge - margeTrait);
}

export function modifierFeuille(m: Modele, id: Id, v: ModificationFeuille): ResultatFeuille {
  const f = m.annotations?.feuilles?.[id];
  if (!f) return { ok: false, erreur: "absent" };
  const suivante = { ...f, ...v, ...(v.numero !== undefined ? { numero: v.numero.trim() } : {}), cartouche: { ...f.cartouche, ...(v.cartouche ?? {}) } };
  // (C2, D1d) Revenir à un format A retire l'allonge et le rouleau : une clé valant `undefined` n'est pas gardée.
  if (suivante.allonge === undefined) delete suivante.allonge;
  if (suivante.rouleau === undefined) delete suivante.rouleau;
  if (suivante.tableauPoints === undefined) delete suivante.tableauPoints;
  if (suivante.symboles === undefined) delete suivante.symboles;
  if (suivante.fleches === undefined) delete suivante.fleches;
  const e = verifierFeuille(suivante as Feuille);
  if (e) return { ok: false, erreur: e };
  if (!ancragesValides(suivante.symboles, suivante.fenetres)) return { ok: false, erreur: "symbole" };
  const dimensionsChangees = suivante.format !== f.format || suivante.sens !== f.sens ||
    suivante.allonge !== f.allonge || suivante.rouleau !== f.rouleau;
  if ((dimensionsChangees || v.habillages !== undefined) &&
    suivante.habillages?.some(h => !habillageDansCadre(m, suivante as Feuille, h))) return { ok: false, erreur: "position" };
  return { ok: true, modele: modifierAnnotations(m, (a) => void (a.feuilles[id] = suivante as Feuille)).modele, id };
}

export function supprimerFeuille(m: Modele, id: Id): ResultatFeuille {
  if (!m.annotations?.feuilles?.[id]) return { ok: false, erreur: "absent" };
  return { ok: true, modele: modifierAnnotations(m, (a) => void delete a.feuilles[id]).modele, id };
}

function verifierFenetre(m: Modele, f: Omit<FenetreVue, "id">): ErreurFeuille | null {
  if (!ficheValide(f) || (f.ficheObjet && !sourceVueFicheObjetDisponible(m, f.ficheObjet))) return "scene";
  if (!echelleValide(f.echelle)) return "echelle";
  if (f.symboles !== undefined && typeof f.symboles !== "boolean") return "symboles";
  if (f.scene !== null && !m.annotations?.scenes?.[f.scene]) return "scene";
  if (f.coupe !== null && f.coupe !== "aucune" && !m.annotations?.plansDeCoupe[f.coupe]) return "coupe";
  if (!fini(f.x) || !fini(f.y) || Math.abs(f.x) > 5000 || Math.abs(f.y) > 5000) return "position";
  if (f.elevation !== undefined && (!estElevationVue(f.elevation) || verifierElevation(m, f.elevation))) return "elevation";
  if (f.demiTeinte !== undefined && (!estDemiTeinte(f.demiTeinte) || f.demiTeinte.some((b) => !m.annotations?.balises[b]))) return "demi-teinte";
  if (f.remplacements !== undefined) {
    const r = f.remplacements;
    if (!estRemplacementsFenetre(r) || [...(r.cachees ?? []), ...(r.plumes ?? []).map((x) => x.balise)].some((b) => !m.annotations?.balises[b])) return "remplacements";
  }
  if (f.detailOmis !== undefined && !estDetailOmis(f.detailOmis)) return "detail";
  if (!natureValide(f as unknown as Record<string, unknown>)) return f.nature === "plan-etage" && f.etage === undefined ? "niveau" : f.nature === "coupe" && f.coupeVue === undefined ? "plans" : "nature";
  if (f.etage) {
    const e = verifierPlanEtage(m, f.etage);
    if (e) return e;
  }
  if (f.coupeVue) {
    const e = verifierCoupe(m, f.coupeVue);
    if (e) return e;
  }
  if (f.perspective) {
    const e = verifierPerspective(m, f.perspective);
    if (e) return e === "scene" ? "perspective" : e;
  }
  if (f.profil && verifierProfil(m, f.profil)) return "chemin";
  if (f.toiture && verifierToiture(m, f.toiture)) return "descentes";
  if (!cotesD4aValides(f as unknown as Record<string, unknown>)) return "cotes";
  return null;
}

/** F08.8 : quatre fenêtres du même ouvrage et de la même échelle, en une opération. */
export function creerPlanAtelierBois(m:Modele,occurrence:Id,echelle:number,nom="Plan d’atelier bois"):ResultatFeuille{
  if (!echelleValide(echelle) || !projectionAtelierBois(m,{occurrence,vue:"face"},echelle)) return {ok:false,erreur:"absent"};
  const numero="BOIS-"+String(Object.keys(m.annotations?.feuilles??{}).length+1);
  const f=creerFeuille(m,{numero,nom});
  if(!f.ok)return f;
  const largeur=190,hauteur=232;
  let modele=f.modele;
  for(const [i,vue] of VUES_ATELIER_BOIS.entries()){
    const v=projectionAtelierBois(m,{occurrence,vue},echelle);
    const c=v?.plan.cadre;
    if(!c || (c.max.x-c.min.x)*1000/echelle>largeur/2-15 || (c.max.y-c.min.y)*1000/echelle>hauteur/2-20)
      return {ok:false,erreur:"echelle"};
    const place=ajouterFenetre(modele,f.id,{scene:null,coupe:"aucune",echelle,x:15+(i%2)*largeur/2,y:15+Math.floor(i/2)*hauteur/2,atelierBois:{occurrence,vue}});
    if(!place.ok)return place;
    modele=place.modele;
  }
  return {ok:true,modele,id:f.id};
}

/** Ajoute une fenêtre de vue à une feuille (un pas) ; son identifiant est local à la feuille. */
export function ajouterFenetre(m: Modele, feuille: Id, v: Omit<FenetreVue, "id">): ResultatFeuille {
  const f = m.annotations?.feuilles?.[feuille];
  if (!f) return { ok: false, erreur: "absent" };
  if (f.fenetres.length >= FENETRES_MAX) return { ok: false, erreur: "limite" };
  if ("lien" in v) return { ok: false, erreur: "lien" };
  const e = verifierFenetre(m, v);
  if (e) return { ok: false, erreur: e };
  const idsDeVues = [...f.fenetres.map(x => x.id), ...Object.values(f.gabaritDocumentaire?.liens ?? {}),
    ...(f.chantier?.epingles ?? []).map(x=>x.fenetre), ...(f.chantier?.remarques ?? []).map(x=>x.fenetre)];
  const n = Math.max(0, ...idsDeVues.map(x => Number(x.slice(1)))) + 1;
  const id = `v${n}`;
  const fenetres = [...f.fenetres, { ...v, id }];
  if (!detailsValides(fenetres)) return { ok: false, erreur: "detail-source" };
  return { ok: true, modele: modifierAnnotations(m, (a) => void (a.feuilles[feuille] = { ...f, fenetres })).modele, id };
}

/**
 * (C2, D3b, D7-F11-060) Extraire un détail : une fenêtre « Détail » liée à une fenêtre de coupe ou de plan d'étage, cadrée
 * sur `cadre` (m, repère de la vue source), à l'échelle choisie (1:5 par défaut), posée en `position` (mm papier). Le
 * repère suit le plus grand de la feuille. Un pas.
 */
export function extraireDetail(m: Modele, feuille: Id, source: string, cadre: DetailVue["cadre"], position: { readonly x: number; readonly y: number }, echelle = 5): ResultatFeuille {
  const f = m.annotations?.feuilles?.[feuille];
  const s = f?.fenetres.find((w) => w.id === source);
  if (!f || !s) return { ok: false, erreur: "absent" };
  if (s.nature !== "coupe" && s.nature !== "plan-etage") return { ok: false, erreur: "detail-source" };
  const repere = Math.max(0, ...f.fenetres.map((w) => w.detail?.repere ?? 0)) + 1;
  const norme = { min: { x: Math.min(cadre.min.x, cadre.max.x), y: Math.min(cadre.min.y, cadre.max.y) }, max: { x: Math.max(cadre.min.x, cadre.max.x), y: Math.max(cadre.min.y, cadre.max.y) } };
  const detail: DetailVue = { source, cadre: norme, repere };
  if (!estDetailVue(detail)) return { ok: false, erreur: "detail" };
  return ajouterFenetre(m, feuille, { scene: null, echelle, coupe: null, x: position.x, y: position.y, nature: "detail", detail });
}

/** (C2, D3a, D3b) Modification d'une fenêtre : `undefined` retire la nature, ses réglages ou le seuil de détail. */
export type ModificationFenetre = Partial<Omit<FenetreVue, "id" | "nature" | "etage" | "detailOmis" | "coupeVue" | "detail" | "axo" | "perspective" | "profil" | "toiture" | "cotesModele" | "cotesFeuille" | "chainesNiveaux" | "hauteurTN" | "reperesCoupe" | "etiquettesBaies" | "escaliersPlan" | "escaliersInverses" | "filesTrame" | "pointsCoordonnes" | "carroyage" | "notes" | "surfaces">> & { readonly pointsCoordonnes?: FenetreVue["pointsCoordonnes"] | undefined; readonly carroyage?: FenetreVue["carroyage"] | undefined; readonly notes?: FenetreVue["notes"] | undefined; readonly surfaces?: FenetreVue["surfaces"] | undefined; readonly nature?: FenetreVue["nature"] | undefined; readonly etage?: FenetreVue["etage"] | undefined; readonly detailOmis?: FenetreVue["detailOmis"] | undefined; readonly coupeVue?: FenetreVue["coupeVue"] | undefined; readonly detail?: FenetreVue["detail"] | undefined; readonly axo?: FenetreVue["axo"] | undefined; readonly perspective?: FenetreVue["perspective"] | undefined; readonly profil?: FenetreVue["profil"] | undefined; readonly toiture?: FenetreVue["toiture"] | undefined; readonly cotesModele?: FenetreVue["cotesModele"] | undefined; readonly cotesFeuille?: FenetreVue["cotesFeuille"] | undefined; readonly chainesNiveaux?: FenetreVue["chainesNiveaux"] | undefined; readonly hauteurTN?: FenetreVue["hauteurTN"] | undefined; readonly reperesCoupe?: FenetreVue["reperesCoupe"] | undefined; readonly etiquettesBaies?: FenetreVue["etiquettesBaies"] | undefined; readonly escaliersPlan?: FenetreVue["escaliersPlan"] | undefined; readonly escaliersInverses?: FenetreVue["escaliersInverses"] | undefined; readonly filesTrame?: FenetreVue["filesTrame"] | undefined };
export function modifierFenetre(m: Modele, feuille: Id, fenetre: string, v: ModificationFenetre): ResultatFeuille {
  const f = m.annotations?.feuilles?.[feuille];
  const x = f?.fenetres.find((w) => w.id === fenetre);
  if (!f || !x) return { ok: false, erreur: "absent" };
  if ("lien" in v) return { ok: false, erreur: "lien" };
  if (x.nature === "facade" && v.echelle !== undefined && v.echelle !== x.echelle) return { ok: false, erreur: "echelle" };
  const suivante = { ...x, ...v } as FenetreVue;
  // (C2, D4a) Chaîne des niveaux et hauteur depuis le TN n'existent que sur une coupe : changer de nature les retire.
  if (suivante.nature !== "coupe") {
    delete (suivante as { chainesNiveaux?: unknown }).chainesNiveaux;
    delete (suivante as { hauteurTN?: unknown }).hauteurTN;
  }
  // (C2, D3a) Revenir à la scène retire les réglages du plan d'étage ; une clé valant `undefined` n'est pas gardée.
  for (const k of ["nature", "etage", "detailOmis", "coupeVue", "detail", "axo", "perspective", "profil", "toiture", "cotesModele", "cotesFeuille", "chainesNiveaux", "hauteurTN", "reperesCoupe", "etiquettesBaies", "escaliersPlan", "escaliersInverses", "filesTrame", "pointsCoordonnes", "carroyage", "notes", "surfaces"] as const) if (suivante[k] === undefined) delete (suivante as { -readonly [K in keyof FenetreVue]?: FenetreVue[K] })[k];
  const e = verifierFenetre(m, suivante);
  if (e) return { ok: false, erreur: e };
  // (C2, D1d) Fenêtres liées : même échelle exigée ; un déplacement déplace l'autre du même écart (un seul pas).
  const lie = x.lien ? f.fenetres.find((w) => w.id === x.lien) : undefined;
  if (lie && Math.abs(suivante.echelle - x.echelle) > 1e-9) return { ok: false, erreur: "lien-echelle" };
  const dx = suivante.x - x.x;
  const dy = suivante.y - x.y;
  const autre = lie && (dx || dy) ? { ...lie, x: lie.x + dx, y: lie.y + dy } : lie;
  if (autre && autre !== lie && verifierFenetre(m, autre)) return { ok: false, erreur: "position" };
  const fenetres = f.fenetres.map((w) => (w.id === fenetre ? suivante : autre && w.id === autre.id ? autre : w));
  // (C2, D3b) Une fenêtre dont un détail est tiré garde une nature de coupe ou de plan d'étage.
  if (!detailsValides(fenetres)) return { ok: false, erreur: "detail-source" };
  const detailRemplace = x.detail && (!suivante.detail || suivante.detail.source !== x.detail.source || suivante.detail.repere !== x.detail.repere);
  const avecSymboles = detailRemplace ? orphelinerSymboles(f, new Set([fenetre])) : f;
  return { ok: true, modele: modifierAnnotations(m, (a) => void (a.feuilles[feuille] = { ...avecSymboles, fenetres })).modele, id: fenetre };
}

/**
 * (C2, D1d) Lie deux fenêtres de même échelle (un pas) : la seconde est alignée sur la première le long de l'axe
 * horizontal du dessin (un même point du modèle tombe à la même abscisse papier). Échelles différentes : refusé avec le
 * motif ; élévation développée : refusée (pas d'axe commun).
 */
export function lierFenetres(m: Modele, feuille: Id, a: string, b: string): ResultatFeuille {
  const f = m.annotations?.feuilles?.[feuille];
  const wa = f?.fenetres.find((w) => w.id === a);
  const wb = f?.fenetres.find((w) => w.id === b);
  if (!f || !wa || !wb || a === b) return { ok: false, erreur: "absent" };
  if (Math.abs(wa.echelle - wb.echelle) > 1e-9) return { ok: false, erreur: "lien-echelle" };
  if (wa.elevation || wb.elevation) return { ok: false, erreur: "lien" };
  const ca = projectionFenetre(m, wa).plan.cadre;
  const cb = projectionFenetre(m, wb).plan.cadre;
  const k = 1000 / wa.echelle;
  const x = ca && cb ? wa.x + (cb.min.x - ca.min.x) * k : wb.x;
  const nb = { ...wb, x, lien: a };
  if (verifierFenetre(m, nb)) return { ok: false, erreur: "position" };
  const sans = (w: FenetreVue): FenetreVue => {
    if (w.lien !== a && w.lien !== b) return w;
    const { lien: _l, ...r } = w;
    return r;
  };
  return {
    ok: true,
    modele: modifierAnnotations(m, (an) => void (an.feuilles[feuille] = { ...f, fenetres: f.fenetres.map((w) => (w.id === a ? { ...sans(wa), lien: b } : w.id === b ? { ...sans(nb), lien: a } : sans(w))) })).modele,
    id: b,
  };
}

/** (C2, D1d) « Revenir à la scène » : efface les remplacements d'une fenêtre (un pas). */
export function effacerRemplacements(m: Modele, feuille: Id, fenetre: string): ResultatFeuille {
  const f = m.annotations?.feuilles?.[feuille];
  const w0 = f?.fenetres.find((w) => w.id === fenetre);
  if (!f || !w0?.remplacements) return { ok: false, erreur: "absent" };
  const { remplacements: _r, ...sans } = w0;
  return { ok: true, modele: modifierAnnotations(m, (a) => void (a.feuilles[feuille] = { ...f, fenetres: f.fenetres.map((w) => (w.id === fenetre ? sans : w)) })).modele, id: fenetre };
}

/** (C2, D1d) Rompt le lien d'une fenêtre (un pas) ; les deux fenêtres restent où elles sont. */
export function delierFenetre(m: Modele, feuille: Id, fenetre: string): ResultatFeuille {
  const f = m.annotations?.feuilles?.[feuille];
  const w0 = f?.fenetres.find((w) => w.id === fenetre);
  if (!f || !w0?.lien) return { ok: false, erreur: "absent" };
  const autre = w0.lien;
  const sans = (w: FenetreVue): FenetreVue => {
    if (w.id !== fenetre && w.id !== autre) return w;
    const { lien: _l, ...r } = w;
    return r;
  };
  return { ok: true, modele: modifierAnnotations(m, (a) => void (a.feuilles[feuille] = { ...f, fenetres: f.fenetres.map(sans) })).modele, id: fenetre };
}

export function supprimerFenetre(m: Modele, feuille: Id, fenetre: string): ResultatFeuille {
  const f = m.annotations?.feuilles?.[feuille];
  if (!f || !f.fenetres.some((w) => w.id === fenetre)) return { ok: false, erreur: "absent" };
  // (C2, D1d) La fenêtre liée perd son lien. (C2, D3b) Les détails tirés de la fenêtre partent avec elle.
  // Toute fenêtre restante liée à l'une des fenêtres retirées (la source ou un de ses détails) perd son lien.
  const retirees = new Set(f.fenetres.filter((w) => w.id === fenetre || w.detail?.source === fenetre).map((w) => w.id));
  const restantes = f.fenetres.filter((w) => !retirees.has(w.id)).map((w) => {
    if (w.lien === undefined || !retirees.has(w.lien)) return w;
    const { lien: _l, ...r } = w;
    return r;
  });
  return { ok: true, modele: modifierAnnotations(m, (a) => void (a.feuilles[feuille] = { ...orphelinerSymboles(f, retirees), fenetres: restantes })).modele, id: fenetre };
}

/** Nom de fichier d'une feuille selon un motif ({numero}, {nom}, {indice}, {projet}, {phase}) ; caractères sûrs seulement. */
export function nomFichierFeuille(motif: string, f: Feuille, extension: "pdf" | "dxf" | "svg" | "html" = "pdf"): string {
  const valeurs: Record<string, string> = { numero: f.numero, nom: f.nom, indice: f.indice, projet: f.cartouche.projet, phase: f.cartouche.phase };
  const brut = motif.replace(/\{(numero|nom|indice|projet|phase)\}/g, (_t, k: string) => valeurs[k] ?? "");
  const sur = brut.replace(/[^\p{L}\p{N}_.-]+/gu, "_").replace(/_+/g, "_").replace(/^[_.-]+|[_.-]+$/g, "").slice(0, 120);
  return `${sur || "feuille"}.${extension}`;
}

// ————————————————————————————————————————————————————————————— Composition

/** (C2, D2a) Champs communs : balise de l'objet tracé et calque de sortie (affecté par `composerFeuille`). */
interface ChampsCalque {
  readonly balise?: Id;
  readonly calque?: string;
}
export type PrimitiveFeuille = ChampsCalque &
  (
    | { readonly genre: "trait"; readonly a: P2; readonly b: P2; readonly epaisseur: number; readonly tirets?: readonly number[]; readonly classe?: ClasseTrait | "cote"; readonly statut?: StatutTravaux; readonly couleur?: Rvb; readonly trace?: readonly P2[]; readonly sourceDxf?: import("./plan-vectoriel.js").SourceTraitDxf & { readonly vue: string } }
    | { readonly genre: "cadre"; readonly x: number; readonly y: number; readonly largeur: number; readonly hauteur: number; readonly epaisseur: number }
    | { readonly genre: "poche"; readonly boucles: readonly (readonly P2[])[]; readonly motif: MotifHachure | null; readonly statut?: StatutTravaux; readonly noir?: true; /** Couleur du tracé du motif ; absente = noir. */ readonly couleur?: Rvb }
    | { readonly genre: "texte"; readonly x: number; readonly y: number; readonly taille: number; readonly texte: string; readonly gras?: boolean; readonly gris?: boolean; readonly ancre?: "debut" | "fin" | "milieu"; readonly cote?: boolean; /** (C2, D4b) Police de l'application ; absente = sans empattement. */ readonly police?: import("./annotations.js").PoliceTexte }
  );
/** (C2, D2a) Calque de sortie : une balise, le dessin sans balise, les cotes sans balise, l'habillage (cadre, cartouche, titres). */
export interface CalqueFeuille {
  readonly id: string;
  readonly nom: string;
  /** (C2, D2c) Nom donné par la table des calques de l'agence (repris par le DXF) ; absent = nom de la balise. */
  readonly table?: true;
}

export interface FenetreComposee {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly largeur: number;
  readonly hauteur: number;
  readonly echelle: number;
  readonly titre: string;
  /** La fenêtre sort du cadre de la feuille. */
  readonly depasse: boolean;
  readonly vide: boolean;
  readonly perimee?: true;
  /** Cadre géométrique mesurable (mm papier), à l’exclusion des titres et des vues sans échelle vraie. */
  readonly roleDocumentaireVerifie?: RoleDocumentaire;
  readonly axeFacade?: readonly [number, number];
  readonly versionsSite?: readonly string[];
  readonly mesurePapier?: { readonly largeur: number; readonly hauteur: number };
  /**
   * (C2, D1a) Symboles demandés : nord vrai posé, absent (Emplacement non saisi : rien n'est posé, l'interface le dit)
   * ou sans objet (vue qui n'est pas un plan). Absent = symboles non demandés.
   */
  readonly nord?: "pose" | "absent" | "sans-objet";
  /**
   * (C2, D3a) Plan d'étage : passage du papier au modèle (m, plan XY), pour dessiner une zone sur l'aperçu :
   * x = x0 + (xPapier - fenêtre.x) / k, y = y1 - (yPapier - fenêtre.y) / k.
   */
  readonly repere?: { readonly x0: number; readonly y1: number; readonly k: number };
  /** (C2, D4a) Passage papier → vue (m) pour toute vue plane : x = x0 + (xPapier − fenêtre.x) / k, y = y1 − (yPapier − fenêtre.y) / k. */
  readonly vue?: { readonly x0: number; readonly y1: number; readonly k: number };
  /** (C2, D4a) Cotes du modèle reprises et non reprises (vue en raccourci), cotes posées dans la fenêtre et orphelines. */
  readonly cotes?: { readonly reprises: number; readonly nonReprises: readonly Id[]; readonly feuille: number; readonly orphelines: number };
  /** (C2, D4a) Sommets du modèle projetés (mm papier) : points d'accroche de la cotation dans la fenêtre. */
  readonly sommets?: readonly { readonly id: Id; readonly x: number; readonly y: number }[];
  /** (C2, D4b) Flèches de montée des escaliers (mm papier) : les toucher inverse le sens dans la fenêtre. */
  readonly escaliers?: readonly { readonly id: Id; readonly x: number; readonly y: number; readonly inverse: boolean }[];
}
const SOMMETS_COMPOSES_MAX = 2000;

export interface CompositionFeuille {
  readonly largeur: number;
  readonly hauteur: number;
  readonly revision?: InstantaneRevision;
  readonly primitives: readonly PrimitiveFeuille[];
  readonly fenetres: readonly FenetreComposee[];
  readonly echelles: readonly number[];
  /** (C2, D1b) Mire de contrôle de l'impression (mm papier), ou `null` si la feuille n'en porte pas. */
  readonly mire?: { readonly x: number; readonly y: number; readonly longueur: number } | null;
  /** (C2, D2a) Calques de sortie dans l'ordre (dessin, balises par nom, cotes, habillage) ; absent = un seul calque. */
  readonly calques?: readonly CalqueFeuille[];
  /** (C2, D1d) Zones de la feuille quand ses repères sont posés ; absent = non montrées. */
  readonly zones?: ZonesFeuille;
  /** (C2, D3a, D7-F11-003) Contours coupés non fermés (mm papier), par fenêtre : signalés, jamais pochés. */
  readonly ouvertes?: readonly { readonly fenetre: string; readonly points: readonly P2[] }[];
  /** (C2, D3a, D7-S-003) Bords des zones à hauteur locale (mm papier), par fenêtre : aperçu seulement. */
  readonly zonesCoupe?: readonly { readonly fenetre: string; readonly points: readonly P2[] }[];
  readonly reperesChantier?: readonly RepereChantierCompose[];
}
export const CALQUE_DESSIN = "dessin";
export const CALQUE_COTES = "cotes";
export const CALQUE_HABILLAGE = "habillage";
const LIBELLES_CALQUES = { dessin: "Dessin sans balise", cotes: "Cotes", habillage: "Cadre, cartouche et titres" };
/** Libellés du cartouche et titre de la vue de dessus : fournis par l'interface (bilingue). */
export interface LibellesFeuille {
  readonly ficheObjet?: Partial<Record<GenreVueFicheObjet | "reference" | "designation" | "dimensions" | "nonRenseigne", string>>;
  readonly vuePerimee?: string;
  /** Phrase neutre d'un invité, dans la langue de l'interface. */
  readonly creditADemander?: string;
  readonly attestationsTerrain?: ReadonlyMap<string, string>;
  readonly documentaire?: { readonly metreSource?: string; readonly sansSol?: string; readonly materiauNonRenseigne?: string; readonly soleilLegal?: string; readonly soleilSolaire?: string };
  readonly projet: string;
  readonly phase: string;
  readonly titre: string;
  readonly date: string;
  readonly numero: string;
  readonly indice: string;
  readonly echelles: string;
  readonly vueDessus: string;
  readonly facadesPlacees?: Partial<Record<import("./facades-communes.js").FacadeId, string>>;
  /** (C2, D1a) Titre d'échelle généré sous chaque vue ; `{e}` devient « 1:100 ». Absent = « {e} ». */
  readonly echelle?: string;
  /** (C2, D2a) Noms des calques hors balise ; absent = français. */
  readonly calques?: Partial<typeof LIBELLES_CALQUES>;
  /** (C2, D1b) Libellé de la mire ; absent = « 100 mm ». */
  readonly mire?: string;
  /** Séparateur décimal des cotes (langue de l'interface) ; « , » par défaut. */
  readonly separateur?: "." | ",";
  /** ±0,00 du projet, rangé hors du modèle : lu par les cotes d'altitude, le tableau des points et les profils. */
  readonly zero?: ZeroProjet;
  /** (D5-F6-032) Élévations développées : textes de la vue (référence des hauteurs, objet sans numéro, vue vide). */
  readonly elevation?: LibellesElevation;
  /** (C2, D3b) Titres des vues dérivées et libellés du gabarit ; absent = français. */
  readonly vues?: Partial<typeof LIBELLES_D3B>;
  /** (C2, D3d) Libellés des profils et du plan de toiture ; absent = français. */
  readonly profils?: Partial<typeof LIBELLES_D3D>;
  /** (C2, D4a) Libellés de la hauteur depuis le TN ; absent = français. */
  readonly hauteurTN?: Partial<LibellesHauteurTN>;
  /** (C2, D4b) Libellés des annotations dérivées (étiquette de baie, allège). */
  readonly annotations?: Partial<typeof LIBELLES_D4B>;
  /** (C2, D4c) Libellés du repérage (système non déclaré, article non lié, tableau, légende, aire). */
  readonly reperage?: Partial<LibellesD4c>;
}
/** (C2, D3b) Libellés des vues dérivées (français, langue source). `{repere}` et `{fenetre}` sont remplacés. */
export const LIBELLES_D3B = {
  coupe: "Coupe",
  detail: "Détail {repere}, lié à {fenetre}",
  gabarit: { hauteur: "Hauteur limite", prospect: "Prospect", retrait: "Retrait" } as Readonly<Record<"hauteur" | "prospect" | "retrait", string>>,
  nonEvaluee: "non évaluée",
  /** (C2, D3c) Titres des axonométries ; `{angle}`, `{rapport}` remplacés. */
  axo: { cavaliere: "Axonométrie cavalière {angle}°, rapport {rapport}", planometrique: "Axonométrie planométrique {angle}°/{autre}°", isometrique: "Axonométrie isométrique", dimetrique: "Axonométrie dimétrique 7°/42°" } as Readonly<Record<"cavaliere" | "planometrique" | "isometrique" | "dimetrique", string>>,
  /** Ce sur quoi l'échelle se lit, ajouté à la ligne d'échelle. */
  axes: { cavaliere: "sur x et z", planometrique: "sur le plan", isometrique: "sur les axes", dimetrique: "sur y et z" } as Readonly<Record<"cavaliere" | "planometrique" | "isometrique" | "dimetrique", string>>,
  verticalesReduites: ", verticales 2/3",
  perspective: "Coupe perspective",
};
/** (C2, D3d) Libellés des profils et du plan de toiture (français, langue source). */
export const LIBELLES_D3D = {
  titreProfil: "Profil en long",
  titreTravers: "Profil en long et profils en travers",
  titreToiture: "Plan de toiture",
  point: "P{n}",
  travers: "T{n} · {s} m",
  pourcent: "{v} %",
  degres: "{v}°",
  faitage: "faîtage",
  noue: "noue",
  aretier: "arêtier",
  egout: "égout",
  descente: "EP",
  colPoint: "Point",
  colDistance: "Distance (m)",
  colZ: "z relatif (m)",
  altitude: "Altitude (m)",
  nonEvaluee: "non évaluée",
};
function titreAxo(a: import("./vues-derivees.js").AxoVue, ld: typeof LIBELLES_D3B, sep: "." | ","): string {
  const t = ld.axo[a.genre].replace("{angle}", String(a.angle ?? "")).replace("{autre}", String(90 - (a.angle ?? 0))).replace("{rapport}", nombreTexte(a.rapport ?? 1, sep));
  return a.genre === "planometrique" && a.reduites ? t + ld.verticalesReduites : t;
}
const nombreTexte = (v: number, sep: "." | ","): string => String(Math.round(v * 100) / 100).replace(".", sep);
export interface LibellesElevation {
  /** Référence des hauteurs ; `{niveau}` est remplacé par le nom du niveau. */
  readonly fini: string;
  readonly brut: string;
  readonly pied: string;
  readonly sansNumero: string;
  readonly introuvable: string;
}
const LIBELLES_ELEVATION: LibellesElevation = { fini: "± 0 = sol fini {niveau}", brut: "± 0 = niveau brut {niveau} (sol fini non évalué)", pied: "± 0 = pied du mur (sans niveau)", sansNumero: "sans n°", introuvable: "élévation introuvable (mur effacé ou plus raccordé)" };

const DESSUS: VueProjection = { direction: { x: 0, y: 0, z: -1 }, haut: { x: 0, y: 1, z: 0 } };
const TIRETS_CACHE = [EPAISSEURS_TRAITS.cache * 8, EPAISSEURS_TRAITS.cache * 6];

const LIBELLES_FICHE_OBJET = { face: "Face", dessus: "Dessus", coupe: "Coupe", isometrique: "Isométrique",
  reference: "Référence", designation: "Désignation", dimensions: "Dimensions mesurées (X × Y × Z)", nonRenseigne: "Non renseigné" } as const;
/** Cote projetée dans le repère d'une vue (m) : polylignes (attaches, ligne de cote, extrémités) et texte. */
export interface CoteProjetee {
  readonly lignes: readonly (readonly P2[])[];
  readonly etiquette: P2;
  readonly texte: string;
  readonly balise?: Id;
  /** (C2, D4b, D7-F11-186) Style de la cote du modèle (police, hauteur sur le papier, alignement). */
  readonly style?: import("./annotations.js").StyleTexte;
}

/**
 * Projection d'une fenêtre de vue : scène (ou vue de dessus), plan de coupe de la fenêtre et cotes du modèle, en mètres.
 * Une cote est reprise si elle n'est pas retirée par le plan de coupe et ne se réduit pas à un point dans la vue ; ses
 * extrémités mesurent `extremite` mm sur le papier à l'échelle donnée.
 */
export function projectionFenetre(m: Modele, w: FenetreVue, o: { readonly separateur?: "." | ","; readonly zero?: ZeroProjet; readonly precision?: number; readonly format?: FormatCote; readonly sourcesDxf?: boolean; readonly fenetres?: readonly FenetreVue[]; readonly controles?: Feuille["controles"]; readonly libellesTN?: LibellesHauteurTN } = {}): { readonly scene: Scene | undefined; readonly plan: PlanProjete; readonly cotes: readonly CoteProjetee[]; readonly habillage?: HabillageVue; readonly tableau?: readonly LigneProfil[]; /** (C2, D4a) Cotes du modèle non reprises (vue en raccourci). */ readonly nonReprises?: readonly Id[]; readonly reprises?: number; /** (C2, D4a) Projection d'un point du modèle dans le repère de la vue (vues planes seulement). */ readonly versVue?: (p: { x: number; y: number; z: number }) => P2; /** (C2, D4b) Annotations dérivées (repères, baies, escaliers, files). */ readonly annotations?: AnnotationsVue } {
  if(w.atelierBois){
    const a=projectionAtelierBois(m,w.atelierBois,w.echelle,o.separateur);
    return a ? {scene:undefined,plan:a.plan,cotes:a.cotes} : {scene:undefined,plan:{traits:[],poches:[],cadre:null},cotes:[]};
  }
  if (w.ficheObjet) {
    const r = projeterVueFicheObjet(m, w.ficheObjet, w.echelle, o.format, o.precision, o.separateur);
    return r.ok ? { scene: undefined, plan: r.plan, cotes: r.cotes }
      : { scene: undefined, plan: { traits: [], poches: [], cadre: null }, cotes: [] };
  }
  // (C2, D3b, D7-F11-060) Détail lié : la projection de sa source (même coupe, même modèle), rognée à son cadre.
  if (w.nature === "facade" && w.facade) return { scene: undefined, plan: projeterFacadePlacee(m, w.facade), cotes: [] };
  if (w.nature === "detail" && w.detail) {
    const d = w.detail;
    const src = o.fenetres?.find((x) => x.id === d.source);
    if (!src || src.nature === "detail") return { scene: undefined, plan: { traits: [], poches: [], cadre: null }, cotes: [] };
    const r = projectionFenetre(m, src, o);
    const dedans = (q: P2) => q.x >= d.cadre.min.x - 1e-9 && q.x <= d.cadre.max.x + 1e-9 && q.y >= d.cadre.min.y - 1e-9 && q.y <= d.cadre.max.y + 1e-9;
    return { scene: r.scene, plan: rognerAuCadre(r.plan, d.cadre), cotes: r.cotes.filter((ct) => ct.lignes.flat().every(dedans)) };
  }
  // (C2, D3a) Plan d'étage : vue de dessus coupée à la hauteur du niveau (scène et plan de coupe ignorés).
  // (C2, D3c) Axonométrie et coupe perspective : dessin transformé, sans cotes (elles restent au plan et à la coupe).
  if (w.nature === "axonometrie" && w.axo) return { scene: undefined, plan: projeterAxonometrie(m, w.axo), cotes: [] };
  // (C2, D3d) Profil en long et plan de toiture : dessin et habillage (repères, pentes, arêtes nommées), tableau du profil.
  if (w.nature === "profil" && w.profil) {
    const r = projeterProfil(m, w.profil, o.zero);
    return { scene: undefined, plan: r.plan, cotes: [], habillage: r.habillage, tableau: r.tableau };
  }
  if (w.nature === "toiture" && w.toiture) {
    const r = projeterToiture(m, w.toiture);
    return { scene: undefined, plan: r.plan, cotes: [], habillage: r.habillage };
  }
  if (w.nature === "perspective" && w.perspective) return { scene: m.annotations?.scenes?.[w.perspective.scene], plan: projeterCoupePerspective(m, w.perspective), cotes: [] };
  const etage = w.nature === "plan-etage" && w.etage ? w.etage : null;
  // (C2, D3b) Coupe : on regarde le côté gardé du premier plan ; à décrochement, les plans se suivent.
  const coupeV = w.nature === "coupe" && w.coupeVue ? w.coupeVue : null;
  const { scene, vue } = etage ? { scene: undefined, vue: DESSUS } : coupeV ? { scene: undefined, vue: vueDeCoupe(m, coupeV) ?? DESSUS } : vueDeLaFenetre(m, w);
  const plan: PlanDeCoupe | null = etage ? planDeCoupeEtage(m, etage) : coupeV ? (m.annotations?.plansDeCoupe[coupeV.plans[0]!] ?? null) : w.coupe === "aucune" ? null : w.coupe === null ? planDeCoupeActif(m) : (m.annotations?.plansDeCoupe[w.coupe] ?? null);
  const R = repereVue(vue);
  const pr = (p: { x: number; y: number; z: number }): P2 => ({ x: dot(p, R.x), y: dot(p, R.y) });
  const garde = (p: { x: number; y: number; z: number }) => !plan || dot(plan.normale, { x: p.x - plan.origine.x, y: p.y - plan.origine.y, z: p.z - plan.origine.z }) * (plan.inverse ? -1 : 1) <= 1e-9;
  // Pas « écran » choisi pour que les extrémités fassent environ 2 mm papier (8 pas) à l'échelle de la fenêtre.
  const pas = (0.25 * w.echelle) / 1000;
  const cotes: CoteProjetee[] = [];
  const nonReprises: string[] = [];
  const precision = o.precision ?? 2;
  const sep = o.separateur ?? ",";
  // (C2, D4a, D7-F11-154) Cotes du modèle reprises si le réglage le permet, et seulement parallèles au plan de la vue :
  // une cote vue en raccourci est listée, jamais redessinée faussée.
  for (const c of w.cotesModele === false ? [] : Object.values(m.annotations?.cotes ?? {})) {
    const d = dessinerCote(m, c, pas, precision, sep, o.format, o.zero);
    if (!d || d.orpheline) continue;
    const pts = d.lignes.flat();
    if (!pts.every(garde)) continue;
    const p2 = pts.map(pr);
    const xs = p2.map((p) => p.x);
    const ys = p2.map((p) => p.y);
    if (Math.max(...xs) - Math.min(...xs) < 1e-6 && Math.max(...ys) - Math.min(...ys) < 1e-6) continue;
    const mesures = c.genre === "lineaire" || c.genre === "pente" ? [c.a, c.b] : pts;
    const prof = mesures.map((q) => dot(q, R.z));
    const etendue = Math.max(...pts.map((q) => Math.hypot(...[R.x, R.y].map((ax) => dot(q, ax) - dot(pts[0]!, ax)))), 1e-9);
    if (Math.max(...prof) - Math.min(...prof) > 1e-3 * Math.max(etendue, 1)) {
      nonReprises.push(c.id);
      continue;
    }
    const style = { ...(c.police ? { police: c.police } : {}), ...(c.hauteurTexte ? { hauteurTexte: c.hauteurTexte } : {}), ...(c.alignement ? { alignement: c.alignement } : {}) };
    cotes.push({ lignes: d.lignes.map((l) => l.map(pr)), etiquette: pr(d.etiquette), texte: d.texte, ...(c.balise ? { balise: c.balise } : {}), ...(Object.keys(style).length ? { style } : {}) });
  }
  const reprises = cotes.length;
  const dessin = etage ? projeterPlanEtage(m, etage) : coupeV ? projeterCoupe(m, coupeV) : projeterPlan(m, vue, { plan, ...(o.sourcesDxf ? { sourcesDxf:true } : {}) });
  // (C2, D4a) Cotes de la feuille : posées dans la fenêtre, chaînes des niveaux, hauteur depuis le TN, cotes de contrôle.
  const ajout = (d: CoteDessinee | null) => void (d && cotes.push({ lignes: d.lignes, etiquette: d.etiquette, texte: d.texte }));
  for (const cf of w.cotesFeuille ?? []) ajout(dessinerCoteFeuille(m, cf, pr, pas, precision, sep));
  if (coupeV) {
    for (const x of w.chainesNiveaux ?? []) for (const d of chaineNiveaux(m, dessin, x, pas, precision, sep)) ajout(d);
    if (w.hauteurTN) for (const d of hauteurDepuisTN(m, dessin, coupeV.tn, pas, precision, sep, o.libellesTN ?? LIBELLES_HAUTEUR_TN)) ajout(d);
  }
  // Direction normalisée : une scène enregistrée donne cible - position, dont la longueur dépend de la distance de la caméra.
  const lv = Math.hypot(vue.direction.x, vue.direction.y, vue.direction.z);
  const dessus = !coupeV && lv > 0 && Math.abs(-vue.direction.z / lv - 1) < 1e-6;
  if (dessus && o.controles?.length) for (const d of dessinerControles(m, { controles: o.controles } as Feuille, pr, pas, precision, sep)) ajout(d);
  // (C2, D4b) Annotations dérivées des vues en plan et des coupes, selon les réglages de la fenêtre.
  const annotations = annotationsDeVue({ m, w, pr, cadre: dessin.cadre, enPlan: dessus, coupe: coupeV, sep });
  const avecAnnotations = annotations.traits.length || annotations.textes.length || annotations.cercles.length || annotations.poches.length;
  return { scene, plan: dessin, cotes, nonReprises, reprises, versVue: pr, ...(avecAnnotations ? { annotations } : {}) };
}

/** Scène et direction de vue d'une fenêtre (vue de dessus sans scène). */
function vueDeLaFenetre(m: Modele, w: FenetreVue): { readonly scene: Scene | undefined; readonly vue: VueProjection } {
  const scene = w.scene ? m.annotations?.scenes?.[w.scene] : undefined;
  return { scene, vue: scene ? { direction: { x: scene.cible.x - scene.position.x, y: scene.cible.y - scene.position.y, z: scene.cible.z - scene.position.z } } : DESSUS };
}

/**
 * (C2, D1a) Nord vrai d'une fenêtre sur le papier (vecteur unitaire, y vers le bas) : seulement pour une vue en plan
 * (vue de dessus ou scène qui regarde à la verticale) et si l'Emplacement est saisi.
 */
export function nordSurLePapier(m: Modele, w: FenetreVue): { readonly etat: "pose"; readonly direction: P2 } | { readonly etat: "absent" | "sans-objet" } {
  if (w.elevation) return { etat: "sans-objet" };
  const { vue } = vueDeLaFenetre(m, w);
  const d = vue.direction;
  const l = Math.hypot(d.x, d.y, d.z);
  if (!(l > 0) || Math.abs(d.z) / l < 0.999) return { etat: "sans-objet" };
  const e = m.annotations?.reglages?.emplacement;
  if (!e) return { etat: "absent" };
  const R = repereVue(vue);
  const n = directionNord(e.nord);
  const x = dot(n, R.x);
  const y = -dot(n, R.y);
  const k = Math.hypot(x, y);
  return k > 1e-9 ? { etat: "pose", direction: { x: x / k, y: y / k } } : { etat: "sans-objet" };
}

/** Hauteur papier occupée par les symboles d'une fenêtre (mm), depuis le haut de l'échelle graphique. */
const HAUTEUR_SYMBOLES = 12;

/**
 * (C2, D1a) Titre d'une vue sous son cadre : « 1 — Nom » en gras à la hauteur des titres, « ÉCHELLE 1:100 » dessous à la
 * hauteur ISO 3098 inférieure, puis les symboles demandés. Renvoie l'ordonnée papier du bas de l'ensemble.
 */
/** Pose le titre (et les symboles) sous la fenêtre, au calque d'habillage ; rend le bas du bloc et le bord droit des symboles (mm papier). */
function poserTitre(prims: PrimitiveFeuille[], w: FenetreVue, titre: string, hw: number, st: Pick<StyleFenetre, "textes" | "titreEchelle" | "sep">, nord: P2 | null): { readonly bas: number; readonly droite: number } {
  const debut = prims.length;
  const fin = poserTitreBrut(prims, w, titre, hw, st, nord);
  for (let i = debut; i < prims.length; i++) prims[i] = { ...prims[i]!, calque: CALQUE_HABILLAGE };
  return fin;
}
function poserTitreBrut(prims: PrimitiveFeuille[], w: FenetreVue, titre: string, hw: number, st: Pick<StyleFenetre, "textes" | "titreEchelle" | "sep">, nord: P2 | null): { readonly bas: number; readonly droite: number } {
  const h = st.textes.titres;
  const he = [...HAUTEURS_ISO_3098].reverse().find((x) => x < h - 1e-9) ?? h;
  const yt = w.y + hw + 1.5 + h;
  const ye = yt + 1.2 + he;
  prims.push({ genre: "texte", x: w.x, y: yt, taille: h, texte: titre, gras: true });
  const te = st.titreEchelle(w.echelle);
  if (!te) return { bas: yt + 1, droite: w.x };
  prims.push({ genre: "texte", x: w.x, y: ye, taille: he, texte: te });
  if (!w.symboles) return { bas: ye + 1, droite: w.x };
  const droite = poserSymboles(prims, w.x, ye + 3, w.echelle, st.sep, nord);
  return { bas: ye + 3 + HAUTEUR_SYMBOLES, droite };
}

/**
 * (C2, D1a) Échelle graphique (barre graduée, segments alternés pleins) et flèche du nord vrai, à taille papier, posées
 * à partir de (x, y) sous le titre d'une fenêtre. Rend leur bord droit (mm papier), libellés compris.
 */
function poserSymboles(prims: PrimitiveFeuille[], x: number, y: number, echelle: number, sep: "." | ",", nord: P2 | null): number {
  const g = echelleGraphiquePapier(echelle);
  const h = 1.5;
  const X = (v: number) => x + (v * 1000) / echelle;
  for (let i = 1; i < g.graduations.length; i++) {
    const [a, b] = [X(g.graduations[i - 1]!), X(g.graduations[i]!)];
    if (i % 2 === 1) prims.push({ genre: "poche", boucles: [[{ x: a, y }, { x: b, y }, { x: b, y: y + h }, { x: a, y: y + h }]], motif: null });
  }
  prims.push({ genre: "cadre", x, y, largeur: g.papier, hauteur: h, epaisseur: 0.18 });
  g.graduations.forEach((v, i) => {
    prims.push({ genre: "trait", a: { x: X(v), y }, b: { x: X(v), y: y + h }, epaisseur: 0.18 });
    prims.push({ genre: "texte", x: X(v), y: y + h + 2.6, taille: 1.8, texte: texteGraduation(v, sep, i === g.graduations.length - 1), ancre: "milieu" });
  });
  const derniere = texteGraduation(g.graduations[g.graduations.length - 1]!, sep, true);
  const droiteBarre = x + g.papier + largeurTexte(derniere, 1.8) / 2;
  if (!nord) return droiteBarre;
  // Flèche de 8 mm centrée, pointe vers le nord vrai, « N » au-delà de la pointe.
  const c = { x: x + g.papier + 14, y: y + 5 };
  const pointe = { x: c.x + nord.x * 4, y: c.y + nord.y * 4 };
  const queue = { x: c.x - nord.x * 4, y: c.y - nord.y * 4 };
  prims.push({ genre: "trait", a: queue, b: pointe, epaisseur: 0.35 });
  const tourne = (a: number): P2 => ({ x: -(nord.x * Math.cos(a) - nord.y * Math.sin(a)) * 2, y: -(nord.x * Math.sin(a) + nord.y * Math.cos(a)) * 2 });
  for (const a of [0.4, -0.4]) {
    const t = tourne(a);
    prims.push({ genre: "trait", a: pointe, b: { x: pointe.x + t.x, y: pointe.y + t.y }, epaisseur: 0.35 });
  }
  prims.push({ genre: "texte", x: c.x + nord.x * 6.5, y: c.y + nord.y * 6.5 + 0.9, taille: 2.5, texte: "N", gras: true, ancre: "milieu" });
  // Flèche (rayon 4 mm, ailes 2 mm) et « N » (à 6,5 mm du centre, demi-largeur ≤ 1,5 mm).
  return Math.max(droiteBarre, c.x + 8);
}

/**
 * (C2, D4a) Sommets projetés distincts sur le papier (au centième de mm) : deux sommets superposés dans la vue (dessus et
 * dessous d'une arête verticale vue de dessus) n'offrent qu'une accroche, la première rencontrée ; bornés à SOMMETS_COMPOSES_MAX.
 */
function sommetsDistincts(l: readonly { readonly id: Id; readonly x: number; readonly y: number }[]): { id: Id; x: number; y: number }[] {
  const vus = new Set<string>();
  const r: { id: Id; x: number; y: number }[] = [];
  for (const p of l) {
    const cle = `${Math.round(p.x * 100)},${Math.round(p.y * 100)}`;
    if (vus.has(cle)) continue;
    vus.add(cle);
    r.push(p);
    if (r.length >= SOMMETS_COMPOSES_MAX) break;
  }
  return r;
}

/** (C2, D5) Une référence explicite perdue ne doit pas produire silencieusement une autre vue. */
export function vuePerimee(m: Modele, w: FenetreVue, fenetres: readonly FenetreVue[]): boolean {
  if(w.atelierBois)return !m.racine.occurrences[w.atelierBois.occurrence];
  if (w.ficheObjet) return !sourceVueFicheObjetDisponible(m, w.ficheObjet);
  if (w.nature === "facade" && w.facade) return projeterFacadePlacee(m, w.facade).cadre === null;
  if (w.nature === "detail" && w.detail) {
    const src = fenetres.find((x) => x.id === w.detail?.source);
    return !src || (src.nature !== "coupe" && src.nature !== "plan-etage") || vuePerimee(m, src, fenetres);
  }
  if (w.nature === "plan-etage" && w.etage) return verifierPlanEtage(m, w.etage) !== null;
  if (w.nature === "coupe" && w.coupeVue) return verifierCoupe(m, w.coupeVue) !== null;
  if (w.nature === "perspective" && w.perspective) return verifierPerspective(m, w.perspective) !== null;
  if (w.nature === "axonometrie" || w.nature === "profil" || w.nature === "toiture" || w.elevation) return false;
  return (w.scene !== null && !m.annotations?.scenes?.[w.scene]) ||
    (w.coupe !== null && w.coupe !== "aucune" && !m.annotations?.plansDeCoupe?.[w.coupe]);
}

/** Compose une feuille : cadre, fenêtres de vue (plan vectoriel à l'échelle), titres des vues, cartouche. */
export function composerFeuille(m: Modele, f: Feuille, l: LibellesFeuille, capturerRevision = false, sourcesDxf = false): CompositionFeuille {
  const { largeur, hauteur } = dimensionsFeuille(f, f.rouleau ? longueurRouleau(m, f) : undefined);
  const prims: PrimitiveFeuille[] = [];
  const cadre = { x: CADRE.reliure, y: CADRE.marge, largeur: largeur - CADRE.reliure - CADRE.marge, hauteur: hauteur - 2 * CADRE.marge };
  prims.push({ genre: "cadre", ...cadre, epaisseur: 0.7 });
  const fenetres: FenetreComposee[] = [];
  const reperesChantier: RepereChantierCompose[] = [];
  const plagesRevision: { id: string; debut: number; fin: number }[] = [];
  const ouvertes: { fenetre: string; points: P2[] }[] = [];
  const zonesCoupe: { fenetre: string; points: P2[] }[] = [];
  const motifs = m.annotations?.motifs ?? {};
  const materiaux = m.annotations?.materiaux ?? {};
  // (C2, D2b) Style de sortie : « Plan de permis » prend sa plume de coupé et ses hauteurs de texte ; rien d'autre ne change.
  const style = f.sortie?.style ?? "ecran";
  const permis = style === "permis" ? (f.sortie?.permis ?? PERMIS_DEFAUT) : null;
  const textes = permis ? { titres: permis.titres, cotes: permis.cotes } : (f.textes ?? TEXTES_DEFAUT);
  const plagesFenetres: { readonly debut: number; readonly fin: number; readonly demi: ReadonlySet<string>; readonly plumes?: ReadonlyMap<string, number> }[] = [];
  const sep = l.separateur ?? ",";
  const titreEchelle = (e: number) => (l.echelle ?? "{e}").replace("{e}", libelleEchelle(e));
  const perimees = new Set(f.fenetres.filter((w) => vuePerimee(m, w, f.fenetres)).map((w) => w.id));
  const vuesFacade = new Map<Id, ReturnType<typeof projectionFenetre>>();
  if (f.gabaritDocumentaire?.type === "pc5") {
    const vues = Object.values(f.gabaritDocumentaire.liens).flatMap(id => {
      const w = f.fenetres.find(v => v.id === id);
      if (!w || perimees.has(w.id) || w.elevation || w.nature || w.coupe !== "aucune") return [];
      const ligne = ligneDeLEchelle(m, w.echelle);
      const p = projectionFenetre(m, w, { fenetres: f.fenetres, separateur: sep, ...(l.zero ? { zero: l.zero } : {}), ...(ligne ? {format: ligne.format, precision: ligne.precision} : {}) });
      return p.plan.cadre ? [{id, p, cadre: p.plan.cadre}] : [];
    });
    const cadres = cadrerSerieFacades(vues.map(v => v.cadre));
    if (cadres) for (const [i,v] of vues.entries()) vuesFacade.set(v.id, { ...v.p, plan: { ...v.p.plan, cadre: cadres[i]! } });
  }
  f.fenetres.forEach((w, i) => {
    if (perimees.has(w.id)) {
      const titre = l.vuePerimee ?? "Vue périmée : source indisponible";
      const pose = poserTitreBrut(prims, w, `${i + 1} — ${titre}`, 0, { textes, titreEchelle: () => "", sep }, null);
      const largeur = largeurTexte(`${i + 1} — ${titre}`, textes.titres);
      const hauteur = Math.max(0, pose.bas - w.y);
      const depasse = w.x < cadre.x || w.y < cadre.y || w.x + largeur > cadre.x + cadre.largeur || pose.bas > cadre.y + cadre.hauteur;
      fenetres.push({ id: w.id, x: w.x, y: w.y, largeur, hauteur, echelle: w.echelle, titre, depasse, vide: true, perimee: true });
      return;
    }
    // (C2, D1a) Table des échelles du gabarit d'agence : plumes, unité et précision des cotes de cette échelle.
    const ligne = ligneDeLEchelle(m, w.echelle);
    const plumes = permis ? { ...(ligne?.plumes ?? EPAISSEURS_TRAITS), coupe: permis.coupe } : (ligne?.plumes ?? EPAISSEURS_TRAITS);
    const debut = prims.length;
    const rp = w.remplacements;
    if (w.demiTeinte?.length || rp?.plumes?.length) plagesFenetres.push({ debut, fin: -1, demi: new Set(w.demiTeinte ?? []), ...(rp?.plumes?.length ? { plumes: new Map(rp.plumes.map((x) => [x.balise, x.plume])) } : {}) });
    const clore = () => {
      if (capturerRevision) plagesRevision.push({ id: w.id, debut, fin: prims.length });
      const d = plagesFenetres[plagesFenetres.length - 1];
      if (d && d.debut === debut && d.fin === -1) plagesFenetres[plagesFenetres.length - 1] = { ...d, fin: prims.length };
    };
    if (w.elevation) {
      fenetres.push(composerElevation(m, w, i, prims, cadre, l.elevation ?? LIBELLES_ELEVATION, { plumes, textes, titreEchelle, sep }));
      clore();
      return;
    }
    const brut = vuesFacade.get(w.id) ?? projectionFenetre(m, w, { ...(sourcesDxf ? { sourcesDxf:true } : {}), fenetres: f.fenetres, ...(f.controles?.length ? { controles: f.controles } : {}), libellesTN: { ...LIBELLES_HAUTEUR_TN, ...(l.hauteurTN ?? {}) }, ...(l.separateur ? { separateur: l.separateur } : {}), ...(l.zero ? { zero: l.zero } : {}), ...(ligne ? { format: ligne.format, precision: ligne.precision } : {}) });
    const k = 1000 / w.echelle;
    // (C2, D3a, D7-F11-065) Selon l'échelle : balises cachées au-delà de leur échelle, détail omis sous le seuil papier.
    const cachee = (b: Id | undefined) => baliseCacheeALEchelle(m, b, w.echelle);
    const seuil = w.detailOmis ?? (w.nature === "plan-etage" ? DETAIL_OMIS_DEFAUT : 0);
    const p: PlanProjete = { ...brut.plan, traits: omettreDetails(brut.plan.traits.filter((t) => !cachee(t.balise)), k, seuil), poches: brut.plan.poches.filter((po) => !cachee(po.balise)) };
    const { scene } = brut;
    const cotes = brut.cotes.filter((ct) => !cachee(ct.balise));
    // (C2, D3b) Le gabarit de la coupe agrandit la fenêtre : ses lignes restent dedans.
    const gabaritCoupe = w.coupeVue?.gabarit?.length && p.cadre ? lignesGabarit(w.coupeVue, m, p.cadre) : [];
    const ptsGabarit = gabaritCoupe.flatMap((g) => [g.a, g.b]);
    const c0 = p.cadre ?? { min: { x: 0, y: 0 }, max: { x: 0, y: 0 } };
    const c = ptsGabarit.length ? { min: { x: Math.min(c0.min.x, ...ptsGabarit.map((q) => q.x)), y: Math.min(c0.min.y, ...ptsGabarit.map((q) => q.y)) }, max: { x: Math.max(c0.max.x, ...ptsGabarit.map((q) => q.x)), y: Math.max(c0.max.y, ...ptsGabarit.map((q) => q.y)) } } : c0;
    const X = (q: P2): P2 => ({ x: w.x + (q.x - c.min.x) * k, y: w.y + (c.max.y - q.y) * k });
    // (C2, D3c) Coupe perspective : la tranche est en aplat (noir ou gris), jamais hachurée.
    const aplat = w.nature === "perspective" ? w.perspective?.aplat : undefined;
    for (const po of p.poches) {
      const motif = po.materiau && !aplat ? materiaux[po.materiau]?.motif : undefined;
      prims.push({ genre: "poche", boucles: po.boucles.map((b) => b.map(X)), motif: motif ? (motifs[motif] ?? null) : null, ...(aplat === "noir" ? { noir: true } : {}), ...(po.statut ? { statut: po.statut } : {}), ...(po.balise ? { balise: po.balise } : {}) });
    }
    for (const cl of ["vu", "cache", "coupe"] as const)
      for (const t of p.traits) if (t.classe === cl) prims.push({ genre: "trait", a: X(t.a), b: X(t.b), epaisseur: plumes[cl], classe: cl, ...(cl === "cache" ? { tirets: ligne ? [plumes.cache * 8, plumes.cache * 6] : TIRETS_CACHE } : {}), ...(t.statut ? { statut: t.statut } : {}), ...(t.balise ? { balise: t.balise } : {}), ...(t.sourceDxf ? { sourceDxf: { ...t.sourceDxf, vue: w.id } } : {}) });
    for (const ct of cotes) {
      const bc = ct.balise ? { balise: ct.balise } : {};
      for (const li of ct.lignes) for (let j = 1; j < li.length; j++) prims.push({ genre: "trait", a: X(li[j - 1]!), b: X(li[j]!), epaisseur: 0.18, classe: "cote", ...bc });
      const e = X(ct.etiquette);
      // (C2, D4b) Style de la cote : hauteur sur le papier, alignement sur l'étiquette, police de l'application.
      const st = ct.style;
      const ancre = st?.alignement === "gauche" ? "debut" : st?.alignement === "droite" ? "fin" : "milieu";
      prims.push({ genre: "texte", x: e.x, y: e.y - 0.8, taille: st?.hauteurTexte ?? textes.cotes, texte: ct.texte, ancre, cote: true, ...(st?.police ? { police: st.police } : {}), ...bc });
    }
    // (C2, D1d) Remplacements de la fenêtre : balises cachées, poché de la vue ; la scène source reste inchangée.
    if (rp?.cachees?.length || rp?.poche) {
      const cachees = new Set(rp.cachees ?? []);
      const garde = prims.splice(debut).filter((q) => !(q.balise && cachees.has(q.balise)) && !(q.genre === "poche" && rp.poche === "aucun"));
      for (const q of garde) prims.push(q.genre === "poche" && rp.poche === "gris" ? { ...q, motif: null } : q);
    }
    let lw = (c.max.x - c.min.x) * k;
    const hauteurDessin = (c.max.y - c.min.y) * k;
    let hw = hauteurDessin;
    // (C2, D3d) Habillage de la vue (repères, flèches, arêtes nommées, descentes) et tableau du profil sous le dessin.
    const ld3 = { ...LIBELLES_D3D, ...(l.profils ?? {}) };
    const hab = brut.habillage;
    if (hab) {
      for (const h of hab.traits) prims.push({ genre: "trait", a: X(h.a), b: X(h.b), epaisseur: h.epais ? plumes.coupe : 0.18, classe: "vu" });
      for (const ce of hab.cercles ?? []) {
        const q = X(ce.c);
        const r = Math.max(ce.r * k, 1);
        for (let j = 0; j < 24; j++) {
          const t0 = (j / 24) * 2 * Math.PI;
          const t1 = ((j + 1) / 24) * 2 * Math.PI;
          prims.push({ genre: "trait", a: { x: q.x + r * Math.cos(t0), y: q.y + r * Math.sin(t0) }, b: { x: q.x + r * Math.cos(t1), y: q.y + r * Math.sin(t1) }, epaisseur: 0.25, classe: "vu" });
        }
      }
      for (const tx of hab.textes) {
        let q = X(tx.p);
        let texte = (ld3 as Record<string, string>)[tx.cle] ?? tx.cle;
        for (const [kk, vv] of Object.entries(tx.valeurs ?? {})) texte = texte.replace(`{${kk}}`, vv.replace(".", sep));
        let ancre: "debut" | "fin" | "milieu" | undefined = tx.ancre;
        if (tx.cote) {
          // Écart fixé sur papier (1,2 mm) dans la direction donnée ; ancrage et ligne de base choisis pour ne pas
          // recouvrir le trait ou la flèche.
          const r = X({ x: tx.p.x + tx.cote.x, y: tx.p.y + tx.cote.y });
          const lu = Math.hypot(r.x - q.x, r.y - q.y) || 1;
          const u = { x: (r.x - q.x) / lu, y: (r.y - q.y) / lu };
          q = { x: q.x + u.x * 1.2, y: q.y + u.y * 1.2 + (u.y > 0.3 ? textes.cotes * 0.8 : u.y >= -0.3 ? textes.cotes * 0.35 : 0) };
          ancre = u.x > 0.3 ? "debut" : u.x < -0.3 ? "fin" : "milieu";
        }
        prims.push({ genre: "texte", x: q.x, y: q.y, taille: textes.cotes, texte, ...(ancre ? { ancre } : {}) });
        // Une étiquette posée sous le dessin repousse le titre de la fenêtre.
        hw = Math.max(hw, q.y - w.y + 1);
      }
    }
    if (brut.tableau?.length) {
      const rang = textes.cotes + 2;
      const y0 = w.y + hw + 3;
      const cols = [0, 14, 44, 70];
      const ref = w.profil?.reference ? `${ld3.altitude} (${w.profil.reference})` : ld3.altitude;
      const entete = [ld3.colPoint, ld3.colDistance, ld3.colZ, ref];
      entete.forEach((e, j) => prims.push({ genre: "texte", x: w.x + cols[j]!, y: y0 + textes.cotes, taille: textes.cotes, texte: e, gras: true }));
      brut.tableau.forEach((li, r) => {
        const y = y0 + (r + 2) * rang - 2;
        const val = [ld3.point.replace("{n}", String(li.point)), nombreTexte(li.distance, sep), nombreTexte(li.z, sep), li.altitude === null ? ld3.nonEvaluee : nombreTexte(li.altitude, sep)];
        val.forEach((v, j) => prims.push({ genre: "texte", x: w.x + cols[j]!, y, taille: textes.cotes, texte: v }));
      });
      hw += 3 + (brut.tableau.length + 1) * rang + 2;
    }
    // (C2, D4b) Annotations dérivées : repères de coupe, étiquettes de baies, escaliers, files de trame.
    const an = brut.annotations;
    const escaliersComposes: { id: Id; x: number; y: number; inverse: boolean }[] = [];
    if (an) {
      const ld4 = { ...LIBELLES_D4C, ...(l.reperage ?? {}), ...LIBELLES_D4B, ...(l.annotations ?? {}) };
      // (C2, D4c) Surfaces de la fenêtre : poché au motif du document (aplat gris sans motif).
      for (const po of an.poches) prims.push({ genre: "poche", boucles: [po.boucle.map(X)], motif: po.motif ? (motifs[po.motif] ?? null) : null });
      for (const t of an.traits) prims.push({ genre: "trait", a: X(t.a), b: X(t.b), epaisseur: t.epais ? plumes.coupe : 0.18, classe: "vu", ...(t.tirets ? { tirets: [...t.tirets] } : {}) });
      for (const ce of an.cercles) {
        const q = X(ce.c);
        const r = Math.max(ce.r * k, 0.3);
        for (let j = 0; j < 24; j++) {
          const t0 = (j / 24) * 2 * Math.PI;
          const t1 = ((j + 1) / 24) * 2 * Math.PI;
          prims.push({ genre: "trait", a: { x: q.x + r * Math.cos(t0), y: q.y + r * Math.sin(t0) }, b: { x: q.x + r * Math.cos(t1), y: q.y + r * Math.sin(t1) }, epaisseur: 0.25, classe: "vu" });
        }
      }
      for (const tx of an.textes) {
        let texte = (ld4 as Record<string, string>)[tx.cle] ?? tx.cle;
        for (const [kk, vv] of Object.entries(tx.valeurs ?? {})) texte = texte.replace(`{${kk}}`, vv);
        const q = X(tx.p);
        prims.push({ genre: "texte", x: q.x, y: q.y, taille: Math.max(1.4, textes.cotes * (tx.taille ?? 1)), texte, ...(tx.ancre ? { ancre: tx.ancre } : {}) });
      }
      for (const e of an.escaliers) escaliersComposes.push({ id: e.id, ...X(e.p), inverse: e.inverse });
    }
    let roleDocumentaireVerifie: RoleDocumentaire | undefined;
    if (f.gabaritDocumentaire?.liens.reservations === w.id && p.cadre) {
      const reservations = reservationsDocumentaires(m, w, p.cadre);
      // Pas de troncature silencieuse d’une série impraticable sur ce gabarit.
      if (reservations.length > 0 && reservations.length <= 100) {
        for (const r of reservations) {
          for (let j = 0; j < r.contour.length; j++) prims.push({ genre: "trait", a: X(r.contour[j]!),
            b: X(r.contour[(j + 1) % r.contour.length]!), epaisseur: 0.35, tirets: [2, 1] });
          const pt = X(r.milieu);
          const dim = r.dimensions ? ` · ${nombreTexte(r.dimensions.x, sep)} × ${nombreTexte(r.dimensions.y, sep)} m` : " · ?";
          prims.push({ genre: "texte", x: pt.x, y: pt.y, taille: 2.5, ancre: "milieu", texte: r.repere + dim });
        }
        if (reservations.every(r => !!r.dimensions)) roleDocumentaireVerifie = "reservations";
      }
    }
    if (f.gabaritDocumentaire?.liens.cloisonnement === w.id && p.cadre) {
      const locaux = revetementsDocumentaires(m, w, p.cadre);
      if (locaux.length > 0 && locaux.length <= 100) {
        for (const r of locaux) {
          const pt = X(r.point);
          const inconnu = l.documentaire?.materiauNonRenseigne ?? "fini non renseigné";
          const texte = r.sol.genre === "pose" ? `${r.sol.matiere?.nom || inconnu} · ${nombreTexte(r.sol.epaisseur * 1000, sep)} mm`
            : r.sol.genre === "sans-sol" ? l.documentaire?.sansSol ?? "sans revêtement" : inconnu;
          prims.push({ genre: "texte", x: pt.x, y: pt.y, taille: 2.5, ancre: "milieu", texte: `${r.repere} · ${texte}` });
        }
        roleDocumentaireVerifie = "cloisonnement";
      }
    }
    let versionsSite: readonly string[] | undefined;
    if (f.gabaritDocumentaire?.liens.site === w.id) {
      const attendues = f.gabaritDocumentaire.versionsSite;
      const presentes = versionsTerrainDocumentaire(m, w);
      if (attendues && presentes && presentes.occurrence === f.gabaritDocumentaire.terrainOccurrence &&
          presentes.versions.length === attendues.length && presentes.versions.every(x => attendues.includes(x))) {
        versionsSite = presentes.versions;
        // Le PDF émis emploie les libellés autorisés côté serveur, pas des attributions injectées dans le modèle.
        if (versionsSite.every(id => l.attestationsTerrain?.has(id))) {
          let ligne = 0;
          for (const id of versionsSite) {
            const attribution = l.attestationsTerrain!.get(id)!;
            const lignes = [`GeoData · [${id}]`, ...((attribution.match(/.{1,60}(?:\s|$)|.{1,60}/gu) ?? []).map(x => x.trim()))];
            for (const texte of lignes) {
              prims.push({genre: "texte", x: w.x, y: w.y + hauteurDessin + 5 + ligne++ * 4, taille: 2.5, texte});
              lw = Math.max(lw, texte.length * 1.5);
            }
          }
          roleDocumentaireVerifie = "site";
        }
      }
    }
    if (f.gabaritDocumentaire?.liens.ensoleillement === w.id) {
      const tags = new Set(prims.slice(debut).flatMap(t => t.genre === "trait" && t.balise ? [t.balise] : []));
      const d = soleilDocumentaire(m, w, tags);
      if (d) {
        const n2 = (n: number) => String(n).padStart(2, "0");
        const minutes = Math.round(d.heure * 60);
        const hhmm = `${n2(Math.floor(minutes / 60))}:${n2(minutes % 60)}`;
        const temps = d.decalageMinutes === null ? l.documentaire?.soleilSolaire ?? "heure solaire"
          : `${l.documentaire?.soleilLegal ?? "heure légale"} UTC${d.decalageMinutes >= 0 ? "+" : "−"}${n2(Math.floor(Math.abs(d.decalageMinutes) / 60))}:${n2(Math.abs(d.decalageMinutes) % 60)}`;
        const s = `F17 · ${d.annee}-${n2(d.mois)}-${n2(d.jour)} · ${hhmm} · ${temps} · N ${nombreTexte(d.nord, sep)}°`;
        prims.push({genre: "texte", x: w.x, y: w.y + hauteurDessin + 5, taille: 2.5, texte: s});
        lw = Math.max(lw, s.length * 1.5);
        roleDocumentaireVerifie = "ensoleillement";
      }
    }
    if (f.gabaritDocumentaire?.liens.metre === w.id) {
      const dessins = prims.slice(debut).filter((t): t is Extract<PrimitiveFeuille, {genre: "trait"}> => t.genre === "trait" && t.classe !== "cote");
      const ids = new Set(dessins.flatMap(t => t.balise && m.annotations?.balises[t.balise] ? [t.balise] : []));
      const surfaces = surfacesMetreesParBalise(m, ids);
      if (ids.size > 0 && surfaces) {
        const etiquette = (t: string, i: number) => {
          const y = w.y + hauteurDessin + 5 + i * 4;
          prims.push({ genre: "texte", x: w.x + 8, y, taille: 2.5, texte: t });
          lw = Math.max(lw, 8 + t.length * 1.5);
          return y;
        };
        etiquette(l.documentaire?.metreSource ?? "Surfaces du modèle par balise (m²) · volume non évalué ici", 0);
        for (const [i, id] of [...ids].sort().entries()) {
          const b = m.annotations!.balises[id]!;
          const a = surfaces.get(id);
          const y = etiquette(`${b.nom} · ${a === undefined ? "—" : nombreTexte(a, sep) + " m²"}`, i + 1);
          // La légende réemploie la même balise (couleur et traitement papier) que les traits de la vue.
          prims.push({ genre: "trait", a: {x: w.x, y}, b: {x: w.x + 5, y}, epaisseur: 0.4, balise: id });
        }
        if (surfaces.size > 0) roleDocumentaireVerifie = "metre";
      }
    }
    const niveau = w.nature === "plan-etage" && w.etage ? m.annotations?.niveaux?.[w.etage.niveau] : undefined;
    const ld = { ...LIBELLES_D3B, ...(l.vues ?? {}) };
    const nomsPlans = w.coupeVue?.plans.map((id) => m.annotations?.plansDeCoupe[id]?.nom ?? "").filter(Boolean).join(" + ");
    const source = w.detail ? f.fenetres.findIndex((x) => x.id === w.detail!.source) + 1 : 0;
    const axo = w.nature === "axonometrie" && w.axo ? w.axo : undefined;
    const persp = w.nature === "perspective" && w.perspective ? w.perspective : undefined;
    const fiche = w.ficheObjet;
    const libellesFiche = { ...LIBELLES_FICHE_OBJET, ...l.ficheObjet };
    const titre = w.atelierBois ? TITRES_ATELIER_BOIS[w.atelierBois.vue] : w.nature === "facade" && w.facade ? titreFacadePlacee(w.facade, l.facadesPlacees) : fiche ? (fiche.genre === "coupe" ? `${libellesFiche.coupe} · ${m.annotations?.plansDeCoupe[fiche.plan]?.nom ?? ""}` : libellesFiche[fiche.genre]) : w.nature === "profil" && w.profil ? (w.profil.travers ? ld3.titreTravers : ld3.titreProfil) : w.nature === "toiture" ? ld3.titreToiture : axo ? titreAxo(axo, ld, sep) : persp ? `${ld.perspective} · ${m.annotations?.plansDeCoupe[persp.plan]?.nom ?? ""}` : niveau ? niveau.nom : w.coupeVue ? nomsPlans || ld.coupe : w.detail ? ld.detail.replace("{repere}", String(w.detail.repere)).replace("{fenetre}", String(source)) : scene ? scene.nom : l.vueDessus;
    // (C2, D3b, D7-F11-232) Gabarit de la coupe de rue : chaque ligne avec sa source, sinon « non évaluée » et en tirets.
    {
      for (const g of gabaritCoupe) {
        const a = X(g.a);
        const b = X(g.b);
        prims.push({ genre: "trait", a, b, epaisseur: 0.25, classe: "vu", ...(g.evaluee ? {} : { tirets: [2, 1.2] }) });
        const valeur = g.genre === "prospect" ? `H/L ${nombreTexte(g.ligne.valeur, sep)}` : `${nombreTexte(g.ligne.valeur, sep)} m`;
        const texteG = `${ld.gabarit[g.genre]} ${valeur} · ${g.evaluee ? g.ligne.source : ld.nonEvaluee}`;
        // Étiquette au début d'une ligne horizontale (dans la fenêtre), en haut d'une ligne montante.
        const haut = Math.abs(a.y - b.y) < 1e-9 ? a : a.y < b.y ? a : b;
        prims.push({ genre: "texte", x: haut.x + 1, y: haut.y - 1, taille: Math.max(textes.cotes * 0.8, HAUTEURS_ISO_3098[0]!), texte: texteG });
      }
    }
    // (C2, D3b, D7-F11-060) Repères des détails tirés de cette fenêtre : cadre tireté et cercle « repère / feuille ».
    for (const d of f.fenetres) {
      if (d.detail?.source !== w.id || w.reperesCoupe === false) continue;
      const q0 = X(d.detail.cadre.min);
      const q1 = X(d.detail.cadre.max);
      const x0 = Math.min(q0.x, q1.x);
      const y0 = Math.min(q0.y, q1.y);
      const x1 = Math.max(q0.x, q1.x);
      const y1 = Math.max(q0.y, q1.y);
      for (const [a, b] of [[{ x: x0, y: y0 }, { x: x1, y: y0 }], [{ x: x1, y: y0 }, { x: x1, y: y1 }], [{ x: x1, y: y1 }, { x: x0, y: y1 }], [{ x: x0, y: y1 }, { x: x0, y: y0 }]] as const) prims.push({ genre: "trait", a, b, epaisseur: 0.25, classe: "vu", tirets: [1.5, 1] });
      const cx = x1 + 4;
      const cy = y0 - 4;
      const r = 3.5;
      for (let j = 0; j < 24; j++) {
        const t0 = (j / 24) * 2 * Math.PI;
        const t1 = ((j + 1) / 24) * 2 * Math.PI;
        prims.push({ genre: "trait", a: { x: cx + r * Math.cos(t0), y: cy + r * Math.sin(t0) }, b: { x: cx + r * Math.cos(t1), y: cy + r * Math.sin(t1) }, epaisseur: 0.25, classe: "vu" });
      }
      prims.push({ genre: "trait", a: { x: cx - r, y: cy }, b: { x: cx + r, y: cy }, epaisseur: 0.18, classe: "vu" });
      prims.push({ genre: "texte", x: cx, y: cy - 0.8, taille: 2.5, texte: String(d.detail.repere), ancre: "milieu" });
      prims.push({ genre: "texte", x: cx, y: cy + 2.6, taille: 1.8, texte: f.numero, ancre: "milieu" });
    }
    for (const o of p.ouvertes ?? []) ouvertes.push({ fenetre: w.id, points: o.map(X) });
    // (C2, D3a, D7-S-003) Bord des zones à hauteur locale : montré à l'aperçu seulement (repère de dessus = plan XY).
    if (niveau) for (const z of w.etage?.zones ?? []) zonesCoupe.push({ fenetre: w.id, points: z.contour.map(X) });
    const nord = w.symboles ? nordSurLePapier(m, w) : null;
    // (C2, D4a) Cotes de la fenêtre pour l'interface : comptes et sommets projetés (mm papier) où poser une cote.
    const vv = brut.versVue;
    const cotesComposees: Partial<FenetreComposee> = vv
      ? {
          vue: { x0: c.min.x, y1: c.max.y, k },
          cotes: { reprises: brut.reprises ?? 0, nonReprises: brut.nonReprises ?? [], feuille: (w.cotesFeuille ?? []).length, orphelines: (w.cotesFeuille ?? []).filter((cf) => !m.racine.sommets[cf.a] || !m.racine.sommets[cf.b]).length },
          sommets: sommetsDistincts(Object.values(m.racine.sommets).map((so) => ({ id: so.id, ...X(vv(so.position)) }))),
        }
      : {};
    // (C2, D3c) Axonométrie : échelle sur ses axes ; coupe perspective : pas d'échelle, faute de sens.
    const titreEchelleW = fiche?.genre === "isometrique" ? () => "" : axo ? (e: number) => `${titreEchelle(e)} ${ld.axes[axo.genre]}` : persp ? () => "" : titreEchelle;
    // (C2, D4a) Un texte de la vue posé sous le dessin (cote de contrôle, cote de la feuille) repousse aussi le titre.
    for (let j = debut; j < prims.length; j++) {
      const q = prims[j]!;
      if (q.genre === "texte") hw = Math.max(hw, q.y - w.y + 1);
    }
    if (brut.versVue && p.cadre && p.traits.length > 0) {
      // Les traits passés sont ceux que la fenêtre émet : balises cachées par ses remplacements retirées.
      const marques = composerReperesChantier(m,f,w,brut.versVue,p.cadre,X,p.traits.filter((t)=>!(t.balise && rp?.cachees?.includes(t.balise))));
      for (const rep of marques) {
        const pt=rep.point;
        reperesChantier.push(rep);
        if (!pt) continue;
        // Le repère n'étend pas la géométrie mesurable ; pin vectoriel et identifiant, aucun contenu photo dans le SVG/PDF.
        prims.push({genre:"trait",a:{x:pt.x-1.2,y:pt.y},b:{x:pt.x+1.2,y:pt.y},epaisseur:.3});
        prims.push({genre:"trait",a:{x:pt.x,y:pt.y-1.2},b:{x:pt.x,y:pt.y+1.2},epaisseur:.3});
        prims.push({genre:"texte",x:pt.x,y:pt.y-w.y<4?pt.y+4:pt.y-2,taille:2.4,
          ancre:pt.x-w.x>lw/2?"fin":"debut",texte:rep.precedent});
      }
    }
    const fin = poserTitre(prims, w, `${i + 1} — ${titre}`, hw, { textes, titreEchelle: titreEchelleW, sep }, nord?.etat === "pose" && !axo && !persp ? nord.direction : null);
    const depasse = w.x < cadre.x || w.y < cadre.y || Math.max(w.x + lw, fin.droite) > cadre.x + cadre.largeur || fin.bas > cadre.y + cadre.hauteur;
    let axeFacade: FenetreComposee["axeFacade"];
    if (f.gabaritDocumentaire?.type === "pc5" && scene?.projection === "parallele" && w.coupe === "aucune" && !w.nature) {
      const x = scene.position.x - scene.cible.x, y = scene.position.y - scene.cible.y;
      const h = Math.hypot(x, y);
      if ((vuesFacade.size > 0 || Object.values(f.gabaritDocumentaire.liens).length < 4) && h > 1e-6 && Math.abs(scene.position.z - scene.cible.z) <= h * 1e-4) axeFacade = [x / h, y / h];
    }
    fenetres.push({ id: w.id, x: w.x, y: w.y, largeur: lw, hauteur: hw, echelle: w.echelle, titre, depasse, vide: fiche ? p.traits.length + p.poches.length === 0 : p.traits.length === 0, ...(axeFacade ? { axeFacade } : {}), ...(versionsSite ? { versionsSite } : {}), ...(roleDocumentaireVerifie ? { roleDocumentaireVerifie } : {}), ...((vv || w.nature === "detail" || (fiche && fiche.genre !== "isometrique")) && !axo && !persp && p.traits.length && lw > 0 && hauteurDessin > 0 ? { mesurePapier: { largeur: lw, hauteur: hauteurDessin } } : {}), ...(nord ? { nord: nord.etat } : {}), ...(niveau || w.nature === "coupe" || (!fiche && !w.elevation && w.nature === undefined && !w.scene) ? { repere: { x0: c.min.x, y1: c.max.y, k } } : {}), ...cotesComposees, ...(escaliersComposes.length ? { escaliers: escaliersComposes } : {}) });
    clore();
  });
  // (C2, D2b) Couleurs, table de plumes, demi-teinte et croquis : seulement les traits du dessin, jamais l'habillage.
  // (C2, D4c) Tableau des points, légende des notes, symboles du gabarit et flèches de principe : habillage de la feuille.
  const debutReperage = prims.length;
  for (const h of f.habillages ?? []) {
    if (h.genre === "texte") {
      prims.push({ genre: "texte", x: h.point.x, y: h.point.y, taille: h.hauteur, texte: h.texte, calque: CALQUE_HABILLAGE });
    } else {
      for (let i = 1; i < h.points.length; i++) prims.push({ genre: "trait", a: h.points[i-1]!, b: h.points[i]!, epaisseur: h.plume, calque: CALQUE_HABILLAGE });
    }
  }
  reperageFeuille(m, f, prims, { ...LIBELLES_D4C, ...(l.reperage ?? {}) }, sep, textes.cotes, cadre, perimees, l.zero);
  rendreSortie(m, prims, f.sortie?.couleurs ?? "noir-blanc", style === "croquis", plagesFenetres);
  const echelles = [...new Set(f.fenetres.filter((w) => w.nature !== "perspective" && !perimees.has(w.id)).map((w) => w.echelle))].sort((a, b) => a - b);
  const debutCartouche = prims.length;
  const revision: InstantaneRevision | null = capturerRevision
    ? { feuille: f.id, largeur, hauteur, marques: plagesRevision.flatMap((p) => {
      const w = fenetres.find((w) => w.id === p.id);
      return w ? [{ id: p.id, cadre: [w.x, w.y, w.x + w.largeur, w.y + w.hauteur] as const,
        signature: sha256Hex(texteCanonique(prims.slice(p.debut, p.fin))) }] : [];
    }) } : null;
  // Les éléments hors vue sont différenciés sans attribuer le changement à un objet BIM non identifié.
  const instantane = revision && debutReperage < debutCartouche
    ? { ...revision, marques: [...revision.marques, { id: "reperage-feuille", cadre: [cadre.x, cadre.y, cadre.x + cadre.largeur, cadre.y + cadre.hauteur] as const,
        signature: sha256Hex(texteCanonique(prims.slice(debutReperage, debutCartouche))) }] }
    : revision;
  // Cartouche : trois rangs de 9 mm ; libellé au-dessus de la valeur, un champ vide reste vide.
  const R = CARTOUCHE.rang;
  const x0 = cadre.x + cadre.largeur - CARTOUCHE.largeur;
  const y0 = cadre.y + cadre.hauteur - 3 * R;
  prims.push({ genre: "cadre", x: x0, y: y0, largeur: CARTOUCHE.largeur, hauteur: 3 * R, epaisseur: 0.5 });
  for (const yy of [y0 + R, y0 + 2 * R]) prims.push({ genre: "trait", a: { x: x0, y: yy }, b: { x: x0 + CARTOUCHE.largeur, y: yy }, epaisseur: 0.25 });
  prims.push({ genre: "trait", a: { x: x0 + 110, y: y0 }, b: { x: x0 + 110, y: y0 + 3 * R }, epaisseur: 0.25 });
  prims.push({ genre: "trait", a: { x: x0 + 145, y: y0 + 2 * R }, b: { x: x0 + 145, y: y0 + 3 * R }, epaisseur: 0.25 });
  const champ = (x: number, rang: number, libelle: string, valeur: string, gras = false) => {
    prims.push({ genre: "texte", x: x + 1.5, y: y0 + rang * R + 3, taille: 2, texte: libelle, gris: true });
    if (valeur) prims.push({ genre: "texte", x: x + 1.5, y: y0 + rang * R + 7.4, taille: gras ? 3.5 : 3, texte: valeur, gras });
  };
  champ(x0, 0, l.projet, f.cartouche.projet, true);
  champ(x0 + 110, 0, l.phase, f.cartouche.phase);
  champ(x0, 1, l.titre, f.nom, true);
  champ(x0 + 110, 1, l.echelles, echelles.map(libelleEchelle).join(" · "));
  champ(x0, 2, l.date, f.cartouche.date);
  champ(x0 + 110, 2, l.numero, f.numero, true);
  champ(x0 + 145, 2, l.indice, f.indice, true);
  // Cartouche d'objet à côté du projet : les références sont déclarées, les dimensions viennent du repère de l'objet.
  const occurrenceFiche = f.fenetres.find(w => w.ficheObjet)?.ficheObjet?.occurrence;
  if (occurrenceFiche) {
    const lib = { ...LIBELLES_FICHE_OBJET, ...l.ficheObjet };
    const a = donneesFicheObjet(m, occurrenceFiche);
    const x = cadre.x;
    const largeur = x0 - x - 4;
    if (largeur > 35) {
      prims.push({ genre: "cadre", x, y: y0, largeur, hauteur: 3 * R, epaisseur: 0.5 });
      const cadrer = (texte: string) => {
        let coupe = texte;
        while (coupe.length > 1 && largeurTexte(coupe + "…", 3) > largeur - 4) coupe = coupe.slice(0, -1);
        return coupe.length < texte.length ? coupe + "…" : texte;
      };
      champ(x, 0, lib.reference, cadrer((a.ok ? a.donnees.reference : null) ?? lib.nonRenseigne));
      champ(x, 1, lib.designation, cadrer((a.ok ? a.donnees.designation : null) ?? lib.nonRenseigne));
      const mm = new Intl.NumberFormat(sep === "," ? "fr" : "en", { maximumFractionDigits: 1, useGrouping: false });
      champ(x, 2, lib.dimensions, a.ok ? cadrer(a.donnees.dimensions.map(v => mm.format(v * 1000)).join(" × ") + " mm") : lib.nonRenseigne);
    }
  }
  // (C2, D1b) Mire de 100 mm au-dessus du cartouche : à vérifier au réglet sur le papier imprimé.
  let mire: CompositionFeuille["mire"] = null;
  if (f.mire !== false) {
    const ym = y0 - 5;
    mire = { x: x0, y: ym, longueur: MIRE_MM };
    prims.push({ genre: "trait", a: { x: x0, y: ym }, b: { x: x0 + MIRE_MM, y: ym }, epaisseur: 0.25 });
    for (let k = 0; k <= MIRE_MM; k += 10) prims.push({ genre: "trait", a: { x: x0 + k, y: ym - (k % 50 === 0 ? 2.5 : 1.5) }, b: { x: x0 + k, y: ym }, epaisseur: k % 50 === 0 ? 0.25 : 0.18 });
    prims.push({ genre: "texte", x: x0 + MIRE_MM + 2, y: ym + 0.8, taille: 2, texte: l.mire ?? "100 mm", gris: true });
  }
  // Crédits du relief : au bas de la feuille, à gauche du cartouche, ou au-dessus de lui quand il prend toute la largeur.
  if (fenetres.length && !fenetres.some((w) => w.roleDocumentaireVerifie === "site")) {
    const libre = x0 - cadre.x - 6, aGauche = libre >= 60;
    const lignes = mentionsTerrainSite(m).flatMap((t) => replierMention(t === CREDIT_A_DEMANDER ? (l.creditADemander ?? t) : t, Math.floor(aGauche ? libre : CARTOUCHE.largeur)));
    const bas = aGauche ? cadre.y + cadre.hauteur - 2.5 : y0 - 10;
    lignes.forEach((texte, i) => prims.push({ genre: "texte", x: aGauche ? cadre.x + 3 : x0, y: bas - (lignes.length - 1 - i) * 2.6, taille: 1.8, texte, gris: true }));
  }
  // (C2, D1d) Zones et repères ISO 5457 ; une fenêtre qui entre dans la zone de texte sort de la zone de dessin.
  const zones = f.reperes ? zonesDe(cadre) : null;
  if (zones) {
    poserReperes(prims, largeur, hauteur, cadre);
    const d = zones.dessin;
    for (let i = 0; i < fenetres.length; i++) {
      const w = fenetres[i]!;
      if (!w.depasse && w.x + Math.max(w.largeur, 0) > d.x + d.largeur && w.y < zones.texte.y + zones.texte.hauteur + zones.cartouche.hauteur) fenetres[i] = { ...w, depasse: true };
    }
  }
  // (C2, D2a) Calques de sortie : cadre, cartouche, mire et titres en habillage ; le reste par balise, sinon dessin ou cotes.
  for (let i = debutCartouche; i < prims.length; i++) prims[i] = { ...prims[i]!, calque: CALQUE_HABILLAGE };
  prims[0] = { ...prims[0]!, calque: CALQUE_HABILLAGE };
  const balises = m.annotations?.balises ?? {};
  const avecCalque = prims.map((p) => (p.calque ? p : { ...p, calque: p.balise && balises[p.balise] ? `balise:${p.balise}` : (p.genre === "trait" && p.classe === "cote") || (p.genre === "texte" && p.cote) ? CALQUE_COTES : CALQUE_DESSIN }));
  const noms = { ...LIBELLES_CALQUES, ...(l.calques ?? {}) };
  const utilises = new Set(avecCalque.map((p) => p.calque!));
  const parBalise = [...utilises]
    .filter((c) => c.startsWith("balise:"))
    .map((c): CalqueFeuille => {
      const nom = balises[c.slice(7)]!.nom;
      const table = calqueDeLaBalise(m, nom);
      return table ? { id: c, nom: table, table: true } : { id: c, nom };
    })
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  const calques: CalqueFeuille[] = [
    ...(utilises.has(CALQUE_DESSIN) ? [{ id: CALQUE_DESSIN, nom: noms.dessin }] : []),
    ...parBalise,
    ...(utilises.has(CALQUE_COTES) ? [{ id: CALQUE_COTES, nom: noms.cotes }] : []),
    { id: CALQUE_HABILLAGE, nom: noms.habillage },
  ];
  // Une vue projetée mais hors papier ne peut pas valider une réserve pour l'annexe.
  const enPapier = reperesChantier.map(r => fenetres.some(w=>w.id===r.fenetre&&!w.depasse) ? r : {...r,point:null});
  return { largeur, hauteur, primitives: avecCalque, fenetres, echelles, ...(enPapier.length?{reperesChantier:enPapier}:{}), mire, calques, ...(instantane ? { revision: instantane } : {}), ...(zones ? { zones } : {}), ...(ouvertes.length ? { ouvertes } : {}), ...(zonesCoupe.length ? { zonesCoupe } : {}) };
}

/** Couleurs par défaut des statuts des travaux, à l'écran et dans une feuille réglée sur « couleur ». */
export const COULEURS_STATUT_TRAVAUX: Readonly<Record<StatutTravaux, string>> = { existant: "#1f1f1f", "a-demolir": "#e0a800", projete: "#d32f2f" };

/**
 * Applique couleurs, plumes de l'agence, demi-teinte (par fenêtre) et tremblé du croquis aux traits composés. En mode
 * « couleur », le statut des travaux donne la couleur (la plume de la balise reste) ; la demi-teinte l'emporte sur lui.
 */
function rendreSortie(m: Modele, prims: PrimitiveFeuille[], mode: "couleur" | "gris" | "noir-blanc", croquis: boolean, plages: readonly { readonly debut: number; readonly fin: number; readonly demi: ReadonlySet<string>; readonly plumes?: ReadonlyMap<string, number> }[]): void {
  const balises = m.annotations?.balises ?? {};
  const gris = grisDeNoir(DEMI_TEINTE.gris);
  const demi = new Set<number>();
  // (C2, D1d) Plume imposée par les remplacements de la fenêtre : elle l'emporte sur la table de plumes.
  const plumeFenetre = new Map<number, number>();
  for (const pl of plages)
    for (let i = pl.debut; i < pl.fin; i++) {
      const p = prims[i]!;
      if (p.genre === "trait" && p.balise && pl.demi.has(p.balise)) demi.add(i);
      if (p.genre === "trait" && p.balise && p.classe !== "cote" && pl.plumes?.has(p.balise)) plumeFenetre.set(i, pl.plumes.get(p.balise)!);
    }
  const demiPoche = (balise: Id | undefined, i: number): boolean => balise !== undefined && plages.some((pl) => i >= pl.debut && i < pl.fin && pl.demi.has(balise));
  for (let i = 0; i < prims.length; i++) {
    const p = prims[i]!;
    if (p.genre === "poche" && p.motif && p.statut && mode === "couleur" && !demiPoche(p.balise, i)) prims[i] = { ...p, couleur: rvbDe(COULEURS_STATUT_TRAVAUX[p.statut])! };
    if (p.genre !== "trait") continue;
    let q = p;
    const b = q.balise ? balises[q.balise] : undefined;
    // Demi-teinte : gris 40 % et trait fin, quelles que soient les couleurs de sortie.
    if (demi.has(i)) q = { ...q, couleur: gris, epaisseur: DEMI_TEINTE.epaisseur };
    else if (b) {
      const r = rendreBalise(b.couleur, mode, ligneDeLaCouleur(m, b.couleur));
      q = { ...q, ...(r.couleur ? { couleur: r.couleur } : {}), ...(r.plume !== null && q.classe !== "cote" ? { epaisseur: r.plume } : {}) };
    }
    if (!demi.has(i) && q.statut && q.classe !== "cote" && mode === "couleur") q = { ...q, couleur: rvbDe(COULEURS_STATUT_TRAVAUX[q.statut])! };
    if (!demi.has(i) && plumeFenetre.has(i)) q = { ...q, epaisseur: plumeFenetre.get(i)! };
    // Croquis : traits du dessin tremblés (vu, coupé, caché) ; cotes et symboles restent droits, la mesure reste exacte.
    if (croquis && (q.classe === "vu" || q.classe === "coupe" || q.classe === "cache")) q = { ...q, trace: tracerCroquis(q.a, q.b) };
    prims[i] = q;
  }
}

/**
 * (D5-F6-032) Élévation développée posée dans une fenêtre : nus des murs (trait fort), plis en trait mixte, sol de
 * référence, objets vus (trait fin, numéro cerclé ; sans numéro : tirets et « sans n° »), cotes en chaîne au millimètre
 * sous le dessin (chaîne, par mur, totale) et cotes de hauteur à gauche ; tout est recalculé du modèle.
 */
interface StyleFenetre {
  readonly plumes: Readonly<Record<ClasseTrait, number>>;
  readonly textes: { readonly titres: number; readonly cotes: number };
  readonly titreEchelle: (e: number) => string;
  readonly sep: "." | ",";
}

function composerElevation(m: Modele, w: FenetreVue, i: number, prims: PrimitiveFeuille[], cadre: { x: number; y: number; largeur: number; hauteur: number }, l: LibellesElevation, st: StyleFenetre): FenetreComposee {
  const e = w.elevation!;
  const p = projeterElevation(m, e);
  const k = 1000 / w.echelle;
  if (!p) {
    prims.push({ genre: "texte", x: w.x, y: w.y + 4, taille: 3, texte: `${i + 1} — ${e.nom} : ${l.introuvable}`, gras: true });
    return { id: w.id, x: w.x, y: w.y, largeur: 60, hauteur: 6, echelle: w.echelle, titre: e.nom, depasse: false, vide: true };
  }
  const haut = Math.max(...p.pans.map((q) => q.haut), 0);
  const bas = Math.min(...p.pans.map((q) => q.bas), 0);
  // Origine papier : marge à gauche pour les cotes de hauteur ; y papier vers le bas.
  const MARGE_G = 14;
  const X = (x: number) => w.x + MARGE_G + x * k;
  const Y = (z: number) => w.y + (haut - z) * k;
  const trait = (a: P2, b: P2, epaisseur: number, tirets?: readonly number[], classe: ClasseTrait | "cote" = "vu") => prims.push({ genre: "trait", a, b, epaisseur, classe, ...(tirets ? { tirets } : {}) });
  for (const q of p.pans) {
    const pts: P2[] = [{ x: X(q.x0), y: Y(q.bas) }, { x: X(q.x1), y: Y(q.bas) }, { x: X(q.x1), y: Y(q.haut) }, { x: X(q.x0), y: Y(q.haut) }];
    for (let j = 0; j < 4; j++) trait(pts[j]!, pts[(j + 1) % 4]!, st.plumes.coupe, undefined, "coupe");
  }
  for (const x of p.plis) trait({ x: X(x), y: Y(haut) - 4 }, { x: X(x), y: Y(bas) + 4 }, 0.25, [7, 1.5, 1, 1.5]);
  // Sol de référence, dépassant de part et d'autre.
  trait({ x: X(0) - 4, y: Y(0) }, { x: X(p.longueur) + 4, y: Y(0) }, 0.35);
  const reference = (p.reference.genre === "fini" ? l.fini : p.reference.genre === "brut" ? l.brut : l.pied).replace("{niveau}", p.reference.niveau ?? "");
  prims.push({ genre: "texte", x: X(p.longueur) + 5, y: Y(0) + 1, taille: 2.5, texte: reference });
  for (const o of p.objets) {
    const pts: P2[] = [{ x: X(o.x0), y: Y(o.bas) }, { x: X(o.x1), y: Y(o.bas) }, { x: X(o.x1), y: Y(o.haut) }, { x: X(o.x0), y: Y(o.haut) }];
    for (let j = 0; j < 4; j++) trait(pts[j]!, pts[(j + 1) % 4]!, st.plumes.vu * 1.5, o.numero ? undefined : [1.5, 1]);
    prims.push({ genre: "texte", x: (X(o.x0) + X(o.x1)) / 2, y: (Y(o.bas) + Y(o.haut)) / 2 + 1, taille: 2.5, texte: o.numero ?? l.sansNumero, ancre: "milieu", gras: o.numero !== null });
  }
  // Cotes en chaîne sous le dessin : 8 mm, 16 mm et 24 mm sous le sol (ou le pied le plus bas).
  const yBas = Y(bas);
  const coteH = (x0: number, x1: number, y: number) => {
    trait({ x: X(x0), y }, { x: X(x1), y }, 0.18, undefined, "cote");
    for (const x of [x0, x1]) {
      trait({ x: X(x), y: y - 1.5 }, { x: X(x), y: y + 1.5 }, 0.18, undefined, "cote");
      trait({ x: X(x) - 0.8, y: y + 0.8 }, { x: X(x) + 0.8, y: y - 0.8 }, 0.35, undefined, "cote");
    }
    prims.push({ genre: "texte", x: (X(x0) + X(x1)) / 2, y: y - 0.8, taille: st.textes.cotes, texte: texteMillimetres(x1 - x0), ancre: "milieu", cote: true });
  };
  const bornes = chaine([0, p.longueur, ...p.plis, ...p.objets.flatMap((o) => [o.x0, o.x1])]);
  for (let j = 1; j < bornes.length; j++) coteH(bornes[j - 1]!, bornes[j]!, yBas + 8);
  let rang = 16;
  // Cote par pan (un pan par tronçon droit : un mur en L tracé d'un seul tenant en a deux), puis cote totale.
  if (p.pans.length > 1) {
    for (const q of p.pans) coteH(q.x0, q.x1, yBas + rang);
    rang += 8;
  }
  coteH(0, p.longueur, yBas + rang);
  // Cotes de hauteur à gauche, depuis la référence.
  const hauteurs = chaine([0, bas, haut, ...p.pans.flatMap((q) => [q.bas, q.haut]), ...p.objets.flatMap((o) => [o.bas, o.haut])]);
  const xv = X(0) - 7;
  for (let j = 1; j < hauteurs.length; j++) {
    const [z0, z1] = [hauteurs[j - 1]!, hauteurs[j]!];
    trait({ x: xv, y: Y(z0) }, { x: xv, y: Y(z1) }, 0.18, undefined, "cote");
    for (const z of [z0, z1]) {
      trait({ x: xv - 1.5, y: Y(z) }, { x: xv + 1.5, y: Y(z) }, 0.18, undefined, "cote");
      trait({ x: xv - 0.8, y: Y(z) + 0.8 }, { x: xv + 0.8, y: Y(z) - 0.8 }, 0.35, undefined, "cote");
    }
    prims.push({ genre: "texte", x: xv - 1, y: (Y(z0) + Y(z1)) / 2 + 0.9, taille: st.textes.cotes, texte: texteMillimetres(z1 - z0), ancre: "fin", cote: true });
  }
  const lw = MARGE_G + p.longueur * k + 40;
  const hw = (haut - bas) * k + rang + 4;
  // (C2, D1a) Une élévation reçoit l'échelle graphique ; le nord est sans objet.
  const fin = poserTitre(prims, w, `${i + 1} — ${e.nom}`, hw, st, null);
  const depasse = w.x < cadre.x || w.y < cadre.y || Math.max(w.x + lw, fin.droite) > cadre.x + cadre.largeur || fin.bas > cadre.y + cadre.hauteur;
  return { id: w.id, x: w.x, y: w.y, largeur: lw, hauteur: hw, echelle: w.echelle, titre: e.nom, depasse, vide: p.pans.length === 0, ...(w.symboles ? { nord: "sans-objet" as const } : {}) };
}

// ————————————————————————————————————————————————————————————— SVG (aperçu)

const n3 = (v: number): string => String(Math.round(v * 1000) / 1000);
const echapperXml = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const APLAT = "rgb(217,217,217)";
const rgbSvg = (c: Rvb): string => `rgb(${c.map((v) => Math.round(v * 255)).join(",")})`;

/** Aperçu SVG de la feuille, en millimètres. `surligne` : fenêtre encadrée en bleu. */
export function svgFeuille(c: CompositionFeuille, o: { readonly surligne?: string | null; readonly calques?: boolean; readonly zone?: { readonly x: number; readonly y: number; readonly largeur: number; readonly hauteur: number } | null; readonly zones?: boolean; readonly ouvertes?: boolean; readonly zonesCoupe?: boolean } = {}): string {
  const defs: string[] = [];
  const corps: string[] = [];
  const vus = new Set<string>();
  // (C2, D2a) Export : une suite de primitives du même calque forme un groupe nommé (calque Inkscape), ordre gardé.
  const noms = new Map((c.calques ?? []).map((k) => [k.id, k.nom]));
  let calque: string | undefined;
  let groupes = 0;
  for (const p of c.primitives) {
    if (o.calques && p.calque !== calque) {
      if (calque !== undefined) corps.push("</g>");
      calque = p.calque;
      if (calque !== undefined) corps.push(`<g id="calque-${++groupes}" data-calque="${echapperXml(calque)}" inkscape:groupmode="layer" inkscape:label="${echapperXml(noms.get(calque) ?? calque)}">`);
    }
    if (p.genre === "cadre") corps.push(`<rect x="${n3(p.x)}" y="${n3(p.y)}" width="${n3(p.largeur)}" height="${n3(p.hauteur)}" fill="none" stroke="rgb(0,0,0)" stroke-width="${n3(p.epaisseur)}"/>`);
    else if (p.genre === "trait") {
      const trait = `stroke="${p.couleur ? rgbSvg(p.couleur) : "rgb(0,0,0)"}" stroke-width="${n3(p.epaisseur)}" stroke-linecap="round"${p.tirets ? ` stroke-dasharray="${p.tirets.map(n3).join(" ")}"` : ""}`;
      if (p.trace) corps.push(`<polyline points="${p.trace.map((q) => `${n3(q.x)},${n3(q.y)}`).join(" ")}" fill="none" stroke-linejoin="round" ${trait}/>`);
      else corps.push(`<line x1="${n3(p.a.x)}" y1="${n3(p.a.y)}" x2="${n3(p.b.x)}" y2="${n3(p.b.y)}" ${trait}/>`);
    }
    else if (p.genre === "texte") corps.push(`<text x="${n3(p.x)}" y="${n3(p.y)}" font-family="${p.police === "serif" ? "Times, 'Times New Roman', serif" : p.police === "mono" ? "Courier, 'Courier New', monospace" : "Helvetica, Arial, sans-serif"}" font-size="${n3(p.taille)}"${p.gras ? ' font-weight="700"' : ""}${p.gris ? ' fill="rgb(110,110,110)"' : ""}${p.ancre === "fin" ? ' text-anchor="end"' : p.ancre === "milieu" ? ' text-anchor="middle"' : ""}>${echapperXml(p.texte)}</text>`);
    else {
      const d = p.boucles.map((b) => `M${b.map((q) => `${n3(q.x)} ${n3(q.y)}`).join(" L")} Z`).join(" ");
      corps.push(`<path d="${d}" fill="${p.motif ? "rgb(255,255,255)" : p.noir ? "rgb(0,0,0)" : APLAT}" fill-rule="evenodd"/>`);
      if (p.motif) {
        const encre = p.couleur ? rgbSvg(p.couleur) : "rgb(0,0,0)";
        const motif = p.couleur ? `${p.motif.id}-${encre.replace(/[^0-9]+/g, "_").slice(1, -1)}` : p.motif.id;
        if (!vus.has(motif)) {
          vus.add(motif);
          p.motif.familles.forEach((f, i) => {
            // Comme svgPlan : tuile d'une période de tirets, décalage dx d'une ligne à la suivante rendu par un cisaillement.
            const traits = f.tirets.map((t) => Math.max(Math.abs(t), 0.05));
            const periode = traits.length ? traits.reduce((a, b) => a + b, 0) * (traits.length % 2 ? 2 : 1) : 1000;
            const cisaillement = f.dx !== 0 ? ` skewX(${n3((Math.atan2(f.dx, f.dy) * 180) / Math.PI)})` : "";
            defs.push(`<pattern id="${motif}-${i}" patternUnits="userSpaceOnUse" width="${n3(periode)}" height="${n3(Math.abs(f.dy))}" patternTransform="rotate(${n3(-f.angle)}) translate(${n3(f.x0)} ${n3(f.y0)})${cisaillement}"><line x1="0" y1="0" x2="${n3(periode)}" y2="0" stroke="${encre}" stroke-width="0.13"${traits.length ? ` stroke-dasharray="${traits.map(n3).join(" ")}"` : ""}/></pattern>`);
          });
        }
        p.motif.familles.forEach((_f, i) => corps.push(`<path d="${d}" fill="url(#${motif}-${i})" fill-rule="evenodd"/>`));
      }
    }
  }
  if (o.calques && calque !== undefined) corps.push("</g>");
  // (C2, D1d) Zones de la feuille (aperçu seulement) : dessin en bleu, texte en ocre, tiretés.
  if (o.zones && c.zones)
    for (const [z, couleur, nom] of [[c.zones.dessin, "rgb(26,95,214)", "dessin"], [c.zones.texte, "rgb(138,75,18)", "texte"]] as const)
      corps.push(`<rect data-zone-feuille="${nom}" x="${n3(z.x + 1.5)}" y="${n3(z.y + 1.5)}" width="${n3(z.largeur - 3)}" height="${n3(z.hauteur - 3)}" fill="none" stroke="${couleur}" stroke-width="0.35" stroke-dasharray="2 1.5"/>`);
  if (o.zonesCoupe)
    for (const [i, z] of (c.zonesCoupe ?? []).entries())
      corps.push(`<polygon data-zone-coupe="${i}" points="${z.points.map((q) => `${n3(q.x)},${n3(q.y)}`).join(" ")}" fill="none" stroke="rgb(26,95,214)" stroke-width="0.3" stroke-dasharray="1.5 1"/>`);
  // (C2, D3a) Sections ouvertes (aperçu seulement) : tracées en rouge, cercle tireté à chaque bout ; jamais comblées.
  if (o.ouvertes)
    for (const [i, ov] of (c.ouvertes ?? []).entries()) {
      const pts = ov.points;
      corps.push(`<g data-section-ouverte="${i}" fill="none" stroke="rgb(179,38,30)"><polyline points="${pts.map((q) => `${n3(q.x)},${n3(q.y)}`).join(" ")}" stroke-width="0.6"/>${[pts[0]!, pts[pts.length - 1]!].map((q) => `<circle cx="${n3(q.x)}" cy="${n3(q.y)}" r="2" stroke-width="0.3" stroke-dasharray="0.8 0.6"/>`).join("")}</g>`);
    }
  const s = c.fenetres.find((w) => w.id === o.surligne);
  // (C2, D2c) Défaut de lisibilité montré : zone encadrée en rouge (aperçu seulement).
  if (o.zone) corps.push(`<rect data-zone-defaut="" x="${n3(o.zone.x - 1.5)}" y="${n3(o.zone.y - 1.5)}" width="${n3(o.zone.largeur + 3)}" height="${n3(o.zone.hauteur + 3)}" fill="none" stroke="rgb(179,38,30)" stroke-width="0.8"/>`);
  if (s) corps.push(`<rect x="${n3(s.x - 2)}" y="${n3(s.y - 2)}" width="${n3(Math.max(s.largeur, 30) + 4)}" height="${n3(s.hauteur + 4)}" fill="none" stroke="rgb(26,95,214)" stroke-width="0.8" stroke-dasharray="3 2"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg"${o.calques ? ' xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"' : ""} width="${n3(c.largeur)}mm" height="${n3(c.hauteur)}mm" viewBox="0 0 ${n3(c.largeur)} ${n3(c.hauteur)}"><rect width="${n3(c.largeur)}" height="${n3(c.hauteur)}" fill="rgb(255,255,255)"/>${defs.length ? `<defs>${defs.join("")}</defs>` : ""}${corps.join("")}</svg>`;
}

// ————————————————————————————————————————————————————————————— PDF vectoriel

const MM = 72 / 25.4;
const n4 = (v: number): string => (Math.round(v * 10000) / 10000).toString();
/** Caractères hors Latin-1 rendus en WinAnsi (police standard) ; le reste devient « ? ». */
const WINANSI: Record<string, number> = { "€": 0x80, "‚": 0x82, "„": 0x84, "…": 0x85, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "œ": 0x9c, "Œ": 0x8c, " ": 0xa0, " ": 0x20 };
function chainePdf(t: string): string {
  let r = "(";
  for (const ch of t) {
    const code = WINANSI[ch] ?? (ch.codePointAt(0)! < 256 && !(ch.codePointAt(0)! >= 0x80 && ch.codePointAt(0)! < 0xa0) ? ch.codePointAt(0)! : 0x3f);
    if (code === 0x28 || code === 0x29 || code === 0x5c) r += `\\${String.fromCharCode(code)}`;
    else if (code < 0x20 || code > 0x7e) r += `\\${code.toString(8).padStart(3, "0")}`;
    else r += String.fromCharCode(code);
  }
  return `${r})`;
}
/** Chaîne de métadonnées (dictionnaire Info) : UTF-16BE en hexadécimal, lisible quel que soit l'alphabet. */
function texteUnicode(t: string): string {
  let h = "<FEFF";
  for (let i = 0; i < t.length; i++) h += t.charCodeAt(i).toString(16).toUpperCase().padStart(4, "0");
  return `${h}>`;
}
/** Largeur approchée d'un texte en Helvetica (chasse moyenne ; chiffres et deux-points exacts) pour l'alignement à droite. */
/** (C2, D2c) Largeur approchée d'un texte de la feuille (mm), comme l'écrit le PDF en Helvetica. */
export const largeurTexteFeuille = (t: string, taille: number): number => largeurTexte(t, taille);
function largeurTexte(t: string, taille: number): number {
  let u = 0;
  for (const ch of t) u += /[0-9]/.test(ch) ? 0.556 : ch === ":" || ch === " " || ch === "." ? 0.278 : 0.56;
  return u * taille;
}

/** Repère d'une famille sur le papier et rangs de ses lignes qui traversent les boucles. */
function rangsHachure(boucles: readonly (readonly P2[])[], f: FamilleHachure) {
  const pts = boucles.flat();
  const a = (f.angle * Math.PI) / 180;
  // Repère du papier : y vers le bas, l'angle compte dans le sens trigonométrique vu sur la feuille.
  const u = { x: Math.cos(a), y: -Math.sin(a) };
  const nrm = { x: -u.y, y: u.x };
  const pas = Math.abs(f.dy);
  const proj = pts.map((p) => p.x * nrm.x + p.y * nrm.y);
  const long = pts.map((p) => p.x * u.x + p.y * u.y);
  const o0 = f.x0 * nrm.x + f.y0 * nrm.y;
  return { u, nrm, pas, long, o0, debut: Math.floor((Math.min(...proj) - o0) / pas), fin: Math.ceil((Math.max(...proj) - o0) / pas) };
}

/**
 * Poches dont une famille de hachure demanderait plus de LIGNES_HACHURE_MAX lignes au PDF : l'export est alors refusé
 * (le PDF ne tronque ni n'omet jamais une hachure). Renvoie le nombre de familles en excès.
 */
/** (C2, D2c) Emprise (mm papier) de chaque poche dont une famille de hachures dépasse LIGNES_HACHURE_MAX lignes. */
export function pochesTropDenses(c: CompositionFeuille): { readonly x: number; readonly y: number; readonly largeur: number; readonly hauteur: number }[] {
  const zones: { x: number; y: number; largeur: number; hauteur: number }[] = [];
  for (const p of c.primitives)
    if (p.genre === "poche" && p.motif && p.motif.familles.some((f) => {
      const r = rangsHachure(p.boucles, f);
      return r.fin - r.debut > LIGNES_HACHURE_MAX;
    })) {
      const pts = p.boucles.flat();
      const x = Math.min(...pts.map((q) => q.x));
      const y = Math.min(...pts.map((q) => q.y));
      zones.push({ x, y, largeur: Math.max(...pts.map((q) => q.x)) - x, hauteur: Math.max(...pts.map((q) => q.y)) - y });
    }
  return zones;
}

export function hachuresTropDenses(pages: readonly CompositionFeuille[]): number {
  let n = 0;
  for (const c of pages)
    for (const p of c.primitives)
      if (p.genre === "poche" && p.motif)
        for (const f of p.motif.familles) {
          const r = rangsHachure(p.boucles, f);
          if (r.fin - r.debut > LIGNES_HACHURE_MAX) n++;
        }
  return n;
}

function hachures(boucles: readonly (readonly P2[])[], f: FamilleHachure): string {
  const { u, nrm, pas, long, o0, debut, fin } = rangsHachure(boucles, f);
  if (fin - debut > LIGNES_HACHURE_MAX) throw new Error("hachure trop dense : contrôler avec hachuresTropDenses avant l'export");
  const l0 = Math.min(...long) - 1;
  const l1 = Math.max(...long) + 1;
  const traits = f.tirets.map((t) => Math.max(Math.abs(t), 0.05));
  const periode = traits.reduce((x, y) => x + y, 0) * (traits.length % 2 ? 2 : 1);
  // Origine longitudinale de la famille (x0, y0) et glissement de k·dx de la ligne de rang k, comme dans le .pat :
  // la phase des tirets de chaque ligne part de là, pas du bord de la poche.
  const l00 = f.x0 * u.x + f.y0 * u.y;
  let s = `0.13 w${traits.length ? "" : " [] 0 d"}\n`;
  for (let i = debut; i <= fin; i++) {
    const o = o0 + i * pas;
    const A = { x: nrm.x * o + u.x * l0, y: nrm.y * o + u.y * l0 };
    const B = { x: nrm.x * o + u.x * l1, y: nrm.y * o + u.y * l1 };
    const phase = traits.length ? (((l0 - (l00 + i * f.dx)) % periode) + periode) % periode : 0;
    s += `${traits.length ? `[${traits.map(n4).join(" ")}] ${n4(phase)} d ` : ""}${n4(A.x)} ${n4(A.y)} m ${n4(B.x)} ${n4(B.y)} l S\n`;
  }
  return s;
}

/** (C2, D2a) Polices incorporées au PDF : normale et grasse (fichiers TrueType chargés par l'interface). */
export interface PolicesPdf {
  readonly normale: PoliceTrueType;
  readonly grasse: PoliceTrueType;
}
/** (C2, D2a) Caractère absent de la police remplacé par un équivalent typographique (signalé au rapport). */
export const SUBSTITUTIONS_POLICE: Readonly<Record<string, string>> = { "⌀": "Ø" };

interface ContextePdf {
  readonly polices?: PolicesPdf;
  /** Glyphes employés et leur texte Unicode, par police (0 normale, 1 grasse). */
  readonly glyphes: readonly [Map<number, string>, Map<number, string>];
  /** Numéro d'OCG (1…) par calque. */
  readonly ocg: ReadonlyMap<string, number>;
}

/** Glyphes d'un texte dans une police, avec substitution ; glyphe 0 si le caractère reste absent. */
function glyphesTexte(police: PoliceTrueType, texte: string): { readonly gid: number; readonly texte: string }[] {
  return [...texte].map((ch) => {
    const g = police.glyphe(ch.codePointAt(0)!);
    if (g || !SUBSTITUTIONS_POLICE[ch]) return { gid: g, texte: ch };
    return { gid: police.glyphe(SUBSTITUTIONS_POLICE[ch]!.codePointAt(0)!), texte: ch };
  });
}

/**
 * (C2, D2a) Rapport de police d'un jeu de feuilles : caractères remplacés (⌀ par Ø) et caractères absents (dessinés en
 * glyphe vide). Sans polices incorporées : caractères hors WinAnsi (rendus « ? » par Helvetica).
 */
export function rapportPolicePdf(pages: readonly CompositionFeuille[], polices?: PolicesPdf): { readonly remplaces: readonly string[]; readonly absents: readonly string[] } {
  const remplaces = new Set<string>();
  const absents = new Set<string>();
  for (const c of pages)
    for (const p of c.primitives) {
      if (p.genre !== "texte") continue;
      for (const ch of p.texte) {
        if (!ch.trim()) continue;
        if (!polices) {
          const code = ch.codePointAt(0)!;
          if (!(WINANSI[ch] !== undefined || (code < 256 && !(code >= 0x80 && code < 0xa0)))) absents.add(ch);
          continue;
        }
        const police = p.gras ? polices.grasse : polices.normale;
        if (police.glyphe(ch.codePointAt(0)!)) continue;
        const sub = SUBSTITUTIONS_POLICE[ch];
        if (sub && police.glyphe(sub.codePointAt(0)!)) remplaces.add(ch);
        else absents.add(ch);
      }
    }
  return { remplaces: [...remplaces], absents: [...absents] };
}

function contenuPage(c: CompositionFeuille, ctx: ContextePdf): string {
  // Unité : le millimètre, y vers le bas (1 mm = 72 / 25,4 pt).
  let s = `q ${n4(MM)} 0 0 ${n4(-MM)} 0 ${n4(c.hauteur * MM)} cm 1 J 1 j 0 G 0 g\n`;
  let calque: string | undefined;
  for (const p of c.primitives) {
    // (C2, D2a) Contenu marqué par calque optionnel (OCG) : une séquence par suite de primitives du même calque.
    if (ctx.ocg.size && p.calque !== calque) {
      if (calque !== undefined) s += "EMC\n";
      calque = p.calque;
      if (calque !== undefined) s += `/OC /oc${ctx.ocg.get(calque)} BDC\n`;
    }
    if (p.genre === "cadre") s += `${n4(p.epaisseur)} w [] 0 d ${n4(p.x)} ${n4(p.y)} ${n4(p.largeur)} ${n4(p.hauteur)} re S\n`;
    else if (p.genre === "trait") {
      const chemin = p.trace ? p.trace.map((q, i) => `${n4(q.x)} ${n4(q.y)} ${i ? "l" : "m"}`).join(" ") : `${n4(p.a.x)} ${n4(p.a.y)} m ${n4(p.b.x)} ${n4(p.b.y)} l`;
      s += `${p.couleur ? `${p.couleur.map(n4).join(" ")} RG ` : ""}${n4(p.epaisseur)} w ${p.tirets ? `[${p.tirets.map(n4).join(" ")}] 0 d` : "[] 0 d"} ${chemin} S${p.couleur ? " 0 G" : ""}\n`;
    }
    else if (p.genre === "texte") {
      let largeur: number;
      let chaine: string;
      if (ctx.polices) {
        const police = p.gras ? ctx.polices.grasse : ctx.polices.normale;
        const gl = glyphesTexte(police, p.texte);
        const vus = ctx.glyphes[p.gras ? 1 : 0];
        for (const g of gl) if (!vus.has(g.gid)) vus.set(g.gid, g.texte);
        largeur = (gl.reduce((t, g) => t + police.chasse(g.gid), 0) / police.unitesParEm) * p.taille;
        chaine = `<${gl.map((g) => g.gid.toString(16).toUpperCase().padStart(4, "0")).join("")}>`;
      } else {
        largeur = largeurTexte(p.texte, p.taille);
        chaine = chainePdf(p.texte);
      }
      const x = p.ancre === "fin" ? p.x - largeur : p.ancre === "milieu" ? p.x - largeur / 2 : p.x;
      s += `${p.gris ? "0.43 g " : ""}BT /${p.gras ? "F2" : "F1"} ${n4(p.taille)} Tf 1 0 0 -1 ${n4(x)} ${n4(p.y)} Tm ${chaine} Tj ET${p.gris ? " 0 g" : ""}\n`;
    } else {
      const chemin = p.boucles.map((b) => `${b.map((q, i) => `${n4(q.x)} ${n4(q.y)} ${i ? "l" : "m"}`).join(" ")} h`).join(" ");
      s += p.motif ? `1 g ${chemin} f* 0 g\n` : p.noir ? `0 g ${chemin} f*\n` : `0.851 g ${chemin} f* 0 g\n`;
      if (p.motif) {
        s += `q ${chemin} W* n\n${p.couleur ? `${p.couleur.map(n4).join(" ")} RG\n` : ""}`;
        for (const f of p.motif.familles) s += hachures(p.boucles, f);
        s += "Q\n";
      }
    }
  }
  if (ctx.ocg.size && calque !== undefined) s += "EMC\n";
  return `${s}Q\n`;
}

/** Objets PDF d'une police incorporée (CIDFontType2, Identity-H) à partir du numéro `n` : police descendante, descripteur, fichier, ToUnicode. */
function objetsPolice(police: PoliceTrueType, glyphes: ReadonlyMap<number, string>, n: number, etiquette: string): { readonly type0: string; readonly objets: readonly string[] } {
  const nom = `${etiquette}+${police.nom}`;
  const k = 1000 / police.unitesParEm;
  const ids = [...glyphes.keys()].sort((a, b) => a - b);
  const w = ids.map((g) => `${g} [${Math.round(police.chasse(g) * k)}]`).join(" ");
  const fichier = sousEnsembleTrueType(police, ids);
  let binaire = "";
  for (let i = 0; i < fichier.length; i++) binaire += String.fromCharCode(fichier[i]!);
  const utf16 = (t: string) => {
    let h = "";
    for (let i = 0; i < t.length; i++) h += t.charCodeAt(i).toString(16).toUpperCase().padStart(4, "0");
    return h;
  };
  const lignes = ids.filter((g) => g !== 0).map((g) => `<${g.toString(16).toUpperCase().padStart(4, "0")}> <${utf16(glyphes.get(g)!)}>`);
  let blocs = "";
  for (let i = 0; i < lignes.length; i += 100) {
    const b = lignes.slice(i, i + 100);
    blocs += `${b.length} beginbfchar\n${b.join("\n")}\nendbfchar\n`;
  }
  const cmap = `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${blocs}endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n`;
  const b = police.cadre.map((v) => Math.round(v * k)).join(" ");
  const drapeaux = 32 + (police.angleItalique !== 0 ? 64 : 0);
  return {
    type0: `<< /Type /Font /Subtype /Type0 /BaseFont /${nom} /Encoding /Identity-H /DescendantFonts [${n} 0 R] /ToUnicode ${n + 3} 0 R >>`,
    objets: [
      `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${nom} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${n + 1} 0 R /DW ${Math.round(police.chasse(0) * k)} /W [${w}] /CIDToGIDMap /Identity >>`,
      `<< /Type /FontDescriptor /FontName /${nom} /Flags ${drapeaux} /FontBBox [${b}] /ItalicAngle ${n4(police.angleItalique)} /Ascent ${Math.round(police.ascendante * k)} /Descent ${Math.round(police.descendante * k)} /CapHeight ${Math.round(police.hauteurCapitales * k)} /StemV ${police.graisse >= 600 ? 120 : 80} /FontFile2 ${n + 2} 0 R >>`,
      `<< /Length ${binaire.length} /Length1 ${binaire.length} >>\nstream\n${binaire}\nendstream`,
      `<< /Length ${cmap.length} >>\nstream\n${cmap}endstream`,
    ],
  };
}

/**
 * (C2, D1b) Fenêtres déclarées au PDF (ISO 32000, Viewport et Measure) : chaque fenêtre non vide est un viewport dont
 * l'unité de mesure est le mètre réel à son échelle, pour qu'un lecteur PDF mesure en mètres. Vide si aucune.
 */
function viewportsPdf(c: CompositionFeuille): string {
  const vps = c.fenetres.filter((w) => !w.vide).map((w) => {
    const bbox = [w.x * MM, (c.hauteur - w.y - w.hauteur) * MM, (w.x + Math.max(w.largeur, 1)) * MM, (c.hauteur - w.y) * MM].map(n4).join(" ");
    // 1 pt du PDF = 25,4 / 72 mm papier = (25,4 / 72) × échelle / 1000 m réels.
    const facteur = ((25.4 / 72) * w.echelle) / 1000;
    const nom = libelleEchelle(w.echelle);
    return `<< /Type /Viewport /BBox [${bbox}] /Name ${chainePdf(`${w.titre} ${nom}`)} /Measure << /Type /Measure /Subtype /RL /R ${chainePdf(nom)} /X [<< /Type /NumberFormat /U (m) /C ${n6(facteur)} /D 100 >>] /D [<< /Type /NumberFormat /U (m) /C 1 /D 100 >>] /A [<< /Type /NumberFormat /U (m\\262) /C 1 /D 100 >>] >> >>`;
  });
  return vps.length ? ` /VP [${vps.join(" ")}]` : "";
}
const n6 = (v: number): string => (Math.round(v * 1e8) / 1e8).toString();

/**
 * PDF vectoriel (1.6) : une page par feuille, à sa taille exacte. (C2, D2a) Avec `polices`, textes en police TrueType
 * incorporée en sous-ensemble (Identity-H, ToUnicode) ; sans, Helvetica standard. Un calque optionnel (OCG) par calque
 * de sortie des feuilles (balises, dessin, cotes, habillage), nommé comme lui.
 */
export function pdfFeuilles(pages: readonly CompositionFeuille[], titre: string, o: { readonly polices?: PolicesPdf } = {}): Uint8Array {
  // Calques : ordre de première apparition, nom du premier rencontré.
  const calques = new Map<string, string>();
  for (const c of pages) for (const k of c.calques ?? []) if (!calques.has(k.id)) calques.set(k.id, k.nom);
  const ocg = new Map([...calques.keys()].map((id, i) => [id, i + 1] as const));
  const ctx: ContextePdf = { ...(o.polices ? { polices: o.polices } : {}), glyphes: [new Map([[0, ""]]), new Map([[0, ""]])], ocg };
  const contenus = pages.map((c) => contenuPage(c, ctx));
  // Numéros : 1 catalogue, 2 pages, 3 et 4 polices, 5 infos, puis page / contenu par feuille, puis polices
  // incorporées (4 objets chacune), puis OCG.
  const apresPages = 6 + 2 * pages.length;
  const premierOcg = apresPages + (o.polices ? 8 : 0);
  const refOcg = [...ocg.values()].map((i) => `${premierOcg + i - 1} 0 R`).join(" ");
  const objets: string[] = [];
  const ajouter = (corps: string) => objets.push(corps);
  // (C2, D1b) Impression sans mise à l'échelle par le lecteur (PDF 1.6, ViewerPreferences).
  ajouter(`<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >>${ocg.size ? ` /OCProperties << /OCGs [${refOcg}] /D << /Order [${refOcg}] /ON [${refOcg}] >> >>` : ""} >>`);
  const kids = pages.map((_p, i) => `${6 + 2 * i} 0 R`).join(" ");
  ajouter(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  const incorporees = o.polices ? [objetsPolice(o.polices.normale, ctx.glyphes[0], apresPages, "FADIAA"), objetsPolice(o.polices.grasse, ctx.glyphes[1], apresPages + 4, "FADIAB")] : null;
  ajouter(incorporees ? incorporees[0]!.type0 : "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  ajouter(incorporees ? incorporees[1]!.type0 : "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  ajouter(`<< /Title ${texteUnicode(titre)} /Producer (Fadi) >>`);
  pages.forEach((c, i) => {
    const contenu = contenus[i]!;
    const vp = viewportsPdf(c);
    const proprietes = (c.calques ?? []).map((k) => `/oc${ocg.get(k.id)} ${premierOcg + ocg.get(k.id)! - 1} 0 R`).join(" ");
    ajouter(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n4(c.largeur * MM)} ${n4(c.hauteur * MM)}]${vp} /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${proprietes ? ` /Properties << ${proprietes} >>` : ""} >> /Contents ${7 + 2 * i} 0 R >>`);
    ajouter(`<< /Length ${contenu.length} >>\nstream\n${contenu}endstream`);
  });
  for (const p of incorporees ?? []) for (const x of p.objets) ajouter(x);
  for (const [, nom] of calques) ajouter(`<< /Type /OCG /Name ${texteUnicode(nom)} >>`);
  let sortie = "%PDF-1.6\n%âãÏÓ\n";
  const positions: number[] = [];
  objets.forEach((x, i) => {
    positions.push(sortie.length);
    sortie += `${i + 1} 0 obj\n${x}\nendobj\n`;
  });
  const xref = sortie.length;
  sortie += `xref\n0 ${objets.length + 1}\n0000000000 65535 f \n${positions.map((p) => `${String(p).padStart(10, "0")} 00000 n \n`).join("")}`;
  sortie += `trailer\n<< /Size ${objets.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const octets = new Uint8Array(sortie.length);
  for (let i = 0; i < sortie.length; i++) octets[i] = sortie.charCodeAt(i) & 0xff;
  return octets;
}

/** Relecture d'un PDF émis : formats des pages en millimètres (contrôle de l'échelle exacte), ou `null` si illisible. */
export function relirePdf(octets: Uint8Array): { readonly pages: readonly { readonly largeur: number; readonly hauteur: number }[]; readonly echelles: readonly string[]; readonly sansAjustement: boolean } | null {
  let t = "";
  for (let i = 0; i < octets.length; i++) t += String.fromCharCode(octets[i]!);
  if (!t.startsWith("%PDF-") || !t.trimEnd().endsWith("%%EOF")) return null;
  const pages = [...t.matchAll(/\/MediaBox \[0 0 ([0-9.]+) ([0-9.]+)\]/g)].map((x) => ({ largeur: Math.round((Number(x[1]) / MM) * 100) / 100, hauteur: Math.round((Number(x[2]) / MM) * 100) / 100 }));
  // (C2, D1b) Échelles déclarées par les fenêtres (Measure /R) et impression sans ajustement.
  const echelles = [...t.matchAll(/\/Subtype \/RL \/R \(([0-9]+:[0-9]+)\)/g)].map((x) => x[1]!);
  return pages.length ? { pages, echelles, sansAjustement: t.includes("/PrintScaling /None") } : null;
}

/**
 * (C2, D4a, D7-F11-179) Pose une cote dans une fenêtre entre deux sommets du modèle (un pas). Le décalage par défaut
 * vaut 8 mm sur le papier, à gauche du sens a → b.
 */
export function poserCoteFeuille(m: Modele, feuille: Id, fenetre: string, a: Id, b: Id, decalage?: number): ResultatFeuille {
  const w = m.annotations?.feuilles?.[feuille]?.fenetres.find((x) => x.id === fenetre);
  if (!w) return { ok: false, erreur: "absent" };
  if (!m.racine.sommets[a] || !m.racine.sommets[b] || a === b) return { ok: false, erreur: "cotes" };
  const n = Math.max(0, ...(w.cotesFeuille ?? []).map((c) => Number(c.id.slice(1)))) + 1;
  const r = modifierFenetre(m, feuille, fenetre, { cotesFeuille: [...(w.cotesFeuille ?? []), { id: `c${n}`, a, b, decalage: decalage ?? (8 * w.echelle) / 1000 }] });
  return r.ok ? { ...r, id: `c${n}` } : r;
}

/** (C2, D4a) Retire les cotes posées dans une fenêtre (toutes, ou seulement les orphelines) en un pas. */
export function retirerCotesFeuille(m: Modele, feuille: Id, fenetre: string, seulementOrphelines = false): ResultatFeuille {
  const w = m.annotations?.feuilles?.[feuille]?.fenetres.find((x) => x.id === fenetre);
  if (!w?.cotesFeuille?.length) return { ok: false, erreur: "absent" };
  const garde = seulementOrphelines ? w.cotesFeuille.filter((c) => m.racine.sommets[c.a] && m.racine.sommets[c.b]) : [];
  return modifierFenetre(m, feuille, fenetre, { cotesFeuille: garde.length ? garde : undefined });
}

/** (C2, D4a, D7-R-015) Ajoute une chaîne des niveaux à la verticale x (m, repère de la vue) d'une coupe (un pas). */
export function ajouterChaineNiveaux(m: Modele, feuille: Id, fenetre: string, x: number): ResultatFeuille {
  const w = m.annotations?.feuilles?.[feuille]?.fenetres.find((v) => v.id === fenetre);
  if (!w) return { ok: false, erreur: "absent" };
  if (w.nature !== "coupe") return { ok: false, erreur: "cotes" };
  return modifierFenetre(m, feuille, fenetre, { chainesNiveaux: [...(w.chainesNiveaux ?? []), Math.round(x * 1000) / 1000] });
}

/** (C2, D4b, D7-F11-190) Inverse le sens d'un escalier dans une fenêtre (un pas) : flèche de descente, numéros retournés. */
export function inverserEscalier(m: Modele, feuille: Id, fenetre: string, escalier: Id): ResultatFeuille {
  const w = m.annotations?.feuilles?.[feuille]?.fenetres.find((v) => v.id === fenetre);
  if (!w) return { ok: false, erreur: "absent" };
  if (!m.annotations?.escaliers?.[escalier]) return { ok: false, erreur: "absent" };
  const l = w.escaliersInverses ?? [];
  const suivante = l.includes(escalier) ? l.filter((x) => x !== escalier) : [...l, escalier];
  return modifierFenetre(m, feuille, fenetre, { escaliersInverses: suivante.length ? suivante : undefined });
}

/** (C2, D4a, D7-F11-145) Ajoute une cote de contrôle entre deux sommets (un pas) ; formule et source à saisir. */
export function ajouterControle(m: Modele, feuille: Id, a: Id, b: Id, nom: string): ResultatFeuille {
  const f = m.annotations?.feuilles?.[feuille];
  if (!f) return { ok: false, erreur: "absent" };
  if (!m.racine.sommets[a] || !m.racine.sommets[b] || a === b) return { ok: false, erreur: "controles" };
  const n = Math.max(0, ...(f.controles ?? []).map((c) => Number(c.id.slice(1)))) + 1;
  const r = modifierFeuille(m, feuille, { controles: [...(f.controles ?? []), { id: `q${n}`, nom: nom.slice(0, 80), a, b, formule: "", source: "" }] });
  return r.ok ? { ...r, id: `q${n}` } : r;
}

/** (C2, D4a) Modifie le nom, la formule ou la source d'une cote de contrôle (un pas). */
export function modifierControle(m: Modele, feuille: Id, id: string, v: Partial<Pick<import("./cotes-feuille.js").CoteControle, "nom" | "formule" | "source">>): ResultatFeuille {
  const f = m.annotations?.feuilles?.[feuille];
  if (!f?.controles?.some((c) => c.id === id)) return { ok: false, erreur: "absent" };
  return modifierFeuille(m, feuille, { controles: f.controles.map((c) => (c.id === id ? { ...c, ...v } : c)) });
}

/** (C2, D4a) Retire une cote de contrôle (un pas). */
export function retirerControle(m: Modele, feuille: Id, id: string): ResultatFeuille {
  const f = m.annotations?.feuilles?.[feuille];
  if (!f?.controles?.some((c) => c.id === id)) return { ok: false, erreur: "absent" };
  const reste = f.controles.filter((c) => c.id !== id);
  return modifierFeuille(m, feuille, { controles: reste });
}

// ————————————————————————————————————————————————————————————— (C2, D4c) Repérage sur la feuille

/** Repère du détail : exactement le rectangle choisi lors de l'extraction, même si le dessin y est vide. */
function cadreSymboleDetail(f: Feuille, id: string) {
  const w = f.fenetres.find((x) => x.id === id);
  if (!w || w.nature !== "detail" || !w.detail || !echelleValide(w.echelle)) return null;
  const src = f.fenetres.find((x) => x.id === w.detail?.source);
  if (!src || (src.nature !== "coupe" && src.nature !== "plan-etage")) return null;
  return { w, cadre: w.detail.cadre, k: 1000 / w.echelle };
}

function pointDetailDepuisPapier(f: Feuille, id: string, p: P2): P2 | null {
  const r = cadreSymboleDetail(f, id);
  if (!r || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
  const q = { x: r.cadre.min.x + (p.x - r.w.x) / r.k, y: r.cadre.max.y - (p.y - r.w.y) / r.k };
  return pointDansDetail(r.cadre, q) ? q : null;
}

function pointDansDetail(cadre: DetailVue["cadre"], p: P2): boolean {
  const e = 1e-9;
  return p.x >= cadre.min.x - e && p.x <= cadre.max.x + e && p.y >= cadre.min.y - e && p.y <= cadre.max.y + e;
}

/** Centre en mm papier, ou null pour un lien orphelin / un détail recadré en dehors du point. */
export function centreSymboleFeuille(f: Feuille, s: SymbolePose): P2 | null {
  const a = s.ancrageDetail;
  if (!a) return { x: s.x, y: s.y };
  if (a.orphelin) return null;
  const r = cadreSymboleDetail(f, a.fenetre);
  if (!r || !pointDansDetail(r.cadre, a.point)) return null;
  return { x: r.w.x + (a.point.x - r.cadre.min.x) * r.k, y: r.w.y + (r.cadre.max.y - a.point.y) * r.k };
}

/** Tableau des points, légende des notes (au-dessus du cartouche), symboles du gabarit, flèches de principe. */
function reperageFeuille(m: Modele, f: Feuille, prims: PrimitiveFeuille[], l: LibellesD4c, sep: "." | ",", taille: number, cadre: { readonly x: number; readonly y: number; readonly largeur: number; readonly hauteur: number }, perimees: ReadonlySet<string>, zero?: ZeroProjet): void {
  const rang = taille * 1.8;
  if (f.tableauPoints) {
    const t = lignesPoints(m, f, f.tableauPoints.systeme, sep, l, zero);
    if (t) {
      const { x, y } = f.tableauPoints;
      const cols = [0, 14, 44, 74];
      prims.push({ genre: "texte", x, y: y + taille, taille, texte: l.points, gras: true });
      prims.push({ genre: "texte", x, y: y + taille + rang, taille: taille * 0.85, texte: t.origine, gris: true });
      t.entete.forEach((e, j) => prims.push({ genre: "texte", x: x + cols[j]!, y: y + taille + 2 * rang, taille, texte: e, gras: true }));
      t.lignes.forEach((li, i) => li.forEach((v, j) => prims.push({ genre: "texte", x: x + cols[j]!, y: y + taille + (3 + i) * rang, taille, texte: v })));
      prims.push({ genre: "cadre", x: x - 1.5, y: y - 1.5, largeur: 104, hauteur: (3 + t.lignes.length) * rang + 3, epaisseur: 0.18 });
    }
  }
  const legende = legendeNotes(m, f, l);
  if (legende.length) {
    const lignes: { texte: string; gras?: boolean }[] = [{ texte: l.notes, gras: true }];
    for (const lot of legende) {
      lignes.push({ texte: lot.lot, gras: true });
      for (const n of lot.notes) lignes.push({ texte: `${n.code}  ${n.texte} (${n.article})` });
    }
    const x0 = cadre.x + cadre.largeur - CARTOUCHE.largeur;
    // Au-dessus de la mire de contrôle (5 à 7,5 mm sous elle) quand la feuille la porte.
    const y0 = cadre.y + cadre.hauteur - 3 * CARTOUCHE.rang - (f.mire !== false ? 12 : 3) - lignes.length * rang;
    lignes.forEach((li, i) => prims.push({ genre: "texte", x: x0 + 2, y: y0 + (i + 1) * rang - 0.5, taille, texte: li.texte, ...(li.gras ? { gras: true } : {}) }));
  }
  const bib = f.symboles?.length ? symbolesGabarit(m) : [];
  for (const sp of f.symboles ?? []) {
    if (sp.ancrageDetail && perimees.has(sp.ancrageDetail.fenetre)) continue;
    const def = bib.find((x) => x.nom === sp.nom);
    if (!def) continue;
    const centre = centreSymboleFeuille(f, sp);
    if (!centre) continue;
    const t = taillePapierSymbole(f, sp);
    const c = Math.cos((sp.rotation * Math.PI) / 180);
    const sn = Math.sin((sp.rotation * Math.PI) / 180);
    const P = (q: P2): P2 => ({ x: centre.x + (q.x * c - q.y * sn) * t, y: centre.y + (q.x * sn + q.y * c) * t });
    for (const [a, b] of traitsSymbole(def.svg).traits) prims.push({ genre: "trait", a: P(a), b: P(b), epaisseur: 0.25 });
  }
  for (const fl of f.fleches ?? []) {
    for (let i = 1; i < fl.points.length; i++) prims.push({ genre: "trait", a: fl.points[i - 1]!, b: fl.points[i]!, epaisseur: 0.35 });
    const b = fl.points[fl.points.length - 1]!;
    const a = fl.points[fl.points.length - 2]!;
    const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const u = { x: (b.x - a.x) / d, y: (b.y - a.y) / d };
    for (const s of [1, -1]) prims.push({ genre: "trait", a: b, b: { x: b.x - u.x * 3 + s * u.y * 1.2, y: b.y - u.y * 3 - s * u.x * 1.2 }, epaisseur: 0.35 });
  }
}

const idSuivant = (prefixe: string, ids: readonly string[]): string => `${prefixe}${Math.max(0, ...ids.map((x) => Number(x.slice(1)) || 0)) + 1}`;

/** (212) Pose un point coordonné dans la fenêtre (numéro suivant de la feuille), un pas. */
export function poserPointCoordonne(m: Modele, feuille: Id, fenetre: string, p: { readonly x: number; readonly y: number; readonly z: number }, sommet?: Id): ResultatFeuille & { readonly numero?: number } {
  const f = m.annotations?.feuilles?.[feuille];
  const w = f?.fenetres.find((x) => x.id === fenetre);
  if (!f || !w) return { ok: false, erreur: "absent" };
  const numero = numeroPointSuivant(f);
  const point = sommet === undefined ? p : m.racine.sommets[sommet]?.position;
  if (!point) return { ok: false, erreur: "points" };
  const r = modifierFenetre(m, feuille, fenetre, { pointsCoordonnes: [...(w.pointsCoordonnes ?? []), { numero, p: { x: point.x, y: point.y, z: point.z }, ...(sommet !== undefined ? { sommet } : {}) }] });
  return r.ok ? { ...r, numero } : r;
}

/** (212) Retire un point coordonné de la feuille (les autres gardent leur numéro), un pas. */
export function retirerPointCoordonne(m: Modele, feuille: Id, numero: number): ResultatFeuille {
  const f = m.annotations?.feuilles?.[feuille];
  const w = f?.fenetres.find((x) => x.pointsCoordonnes?.some((p) => p.numero === numero));
  if (!f || !w) return { ok: false, erreur: "absent" };
  const reste = w.pointsCoordonnes!.filter((p) => p.numero !== numero);
  return modifierFenetre(m, feuille, w.id, { pointsCoordonnes: reste.length ? reste : undefined });
}

/** (212) Pose, déplace ou retire (`null`) le tableau des points ; projeté refusé sans point de base déclaré. */
export function poserTableauPoints(m: Modele, feuille: Id, t: { readonly x: number; readonly y: number; readonly systeme: "local" | "projete" } | null): ResultatFeuille {
  if (t && t.systeme === "projete" && !pointDeBaseDe(m)) return { ok: false, erreur: "point-de-base" };
  return modifierFeuille(m, feuille, { tableauPoints: t ? { x: t.x, y: t.y, systeme: t.systeme } : undefined });
}

/** (R-003) Crée ou modifie une note du projet (code unique, texte, lot ; article, matière et type facultatifs), un pas. */
export function definirNote(m: Modele, v: { readonly code: string; readonly texte: string; readonly lot: string; readonly article?: string; readonly materiau?: Id; readonly typeMur?: Id }, id?: Id): ResultatFeuille {
  const code = v.code.trim();
  const note = { code, texte: v.texte.trim(), lot: v.lot.trim(), ...(v.article?.trim() ? { article: v.article.trim() } : {}), ...(v.materiau ? { materiau: v.materiau } : {}), ...(v.typeMur ? { typeMur: v.typeMur } : {}) };
  const notes = m.annotations?.notes ?? {};
  if (id && !notes[id]) return { ok: false, erreur: "absent" };
  if (Object.values(notes).some((n) => n.code === code && n.id !== id)) return { ok: false, erreur: "note" };
  let nouvel = id ?? ("" as Id);
  const modele = modifierAnnotations(m, (a, ident) => {
    if (!nouvel) nouvel = ident("nt");
    a.notes[nouvel] = { id: nouvel, ...note };
  }).modele;
  const lue = modele.annotations?.notes?.[nouvel];
  if (!lue || !(code && note.texte && note.lot) || code.length > 16 || note.texte.length > 400 || note.lot.length > 60 || (note.article?.length ?? 0) > 120) return { ok: false, erreur: "note" };
  return { ok: true, modele, id: nouvel };
}

/** (R-003) Retire une note du projet et ses bulles sur toutes les feuilles, un pas. */
export function retirerNote(m: Modele, id: Id): ResultatFeuille {
  if (!m.annotations?.notes?.[id]) return { ok: false, erreur: "absent" };
  const modele = modifierAnnotations(m, (a) => {
    delete a.notes[id];
    for (const [k, f] of Object.entries(a.feuilles)) {
      if (!f.fenetres.some((w) => w.notes?.some((n) => n.note === id))) continue;
      a.feuilles[k] = {
        ...f,
        fenetres: f.fenetres.map((w) => {
          if (!w.notes?.some((n) => n.note === id)) return w;
          const reste = w.notes.filter((n) => n.note !== id);
          const { notes: _n, ...r } = w;
          return reste.length ? { ...r, notes: reste } : r;
        }),
      };
    }
  }).modele;
  return { ok: true, modele, id };
}

/** (R-003) Pose la bulle d'une note dans la fenêtre, reliée au point visé (décalage en mm papier), un pas. */
export function poserNote(m: Modele, feuille: Id, fenetre: string, note: Id, p: { readonly x: number; readonly y: number; readonly z: number }, decalage: P2 = { x: 10, y: 10 }): ResultatFeuille {
  const w = m.annotations?.feuilles?.[feuille]?.fenetres.find((x) => x.id === fenetre);
  if (!w) return { ok: false, erreur: "absent" };
  if (!m.annotations?.notes?.[note]) return { ok: false, erreur: "note" };
  const id = idSuivant("n", (w.notes ?? []).map((n) => n.id));
  const r = modifierFenetre(m, feuille, fenetre, { notes: [...(w.notes ?? []), { id, note, p: { x: p.x, y: p.y, z: p.z }, decalage: { x: decalage.x, y: decalage.y } } satisfies NotePosee] });
  return r.ok ? { ...r, id } : r;
}

/** (R-003) Retire une bulle de note de la fenêtre, un pas. */
export function retirerNotePosee(m: Modele, feuille: Id, fenetre: string, id: string): ResultatFeuille {
  const w = m.annotations?.feuilles?.[feuille]?.fenetres.find((x) => x.id === fenetre);
  if (!w?.notes?.some((n) => n.id === id)) return { ok: false, erreur: "absent" };
  const reste = w.notes.filter((n) => n.id !== id);
  return modifierFenetre(m, feuille, fenetre, { notes: reste.length ? reste : undefined });
}

/** (100) Ajoute une surface hachurée à la fenêtre (contour dans le repère de la vue, motif du document, légende), un pas. */
export function ajouterSurface(m: Modele, feuille: Id, fenetre: string, contour: readonly P2[], legende: string, motif?: Id): ResultatFeuille {
  const w = m.annotations?.feuilles?.[feuille]?.fenetres.find((x) => x.id === fenetre);
  if (!w) return { ok: false, erreur: "absent" };
  if (motif && !m.annotations?.motifs?.[motif]) return { ok: false, erreur: "surface" };
  const id = idSuivant("s", (w.surfaces ?? []).map((x) => x.id));
  const s: SurfaceFenetre = { id, contour: contour.map((q) => ({ x: q.x, y: q.y })), legende: legende.trim(), ...(motif ? { motif } : {}) };
  if (!estSurfacesFenetre([s])) return { ok: false, erreur: "surface" };
  const r = modifierFenetre(m, feuille, fenetre, { surfaces: [...(w.surfaces ?? []), s] });
  return r.ok ? { ...r, id } : r;
}

/** (100) Modifie la légende ou le motif d'une surface (`motif: null` = aplat), ou la retire (`null`), un pas. */
export function modifierSurface(m: Modele, feuille: Id, fenetre: string, id: string, v: { readonly legende?: string; readonly motif?: Id | null } | null): ResultatFeuille {
  const w = m.annotations?.feuilles?.[feuille]?.fenetres.find((x) => x.id === fenetre);
  const s = w?.surfaces?.find((x) => x.id === id);
  if (!w || !s) return { ok: false, erreur: "absent" };
  if (v === null) {
    const reste = w.surfaces!.filter((x) => x.id !== id);
    return modifierFenetre(m, feuille, fenetre, { surfaces: reste.length ? reste : undefined });
  }
  if (v.motif && !m.annotations?.motifs?.[v.motif]) return { ok: false, erreur: "surface" };
  const { motif: _m, ...base } = s;
  const suivante: SurfaceFenetre = { ...base, ...(v.legende !== undefined ? { legende: v.legende.trim() } : {}), ...(v.motif === null ? {} : v.motif ? { motif: v.motif } : s.motif ? { motif: s.motif } : {}) };
  if (!estSurfacesFenetre([suivante])) return { ok: false, erreur: "surface" };
  return modifierFenetre(m, feuille, fenetre, { surfaces: w.surfaces!.map((x) => (x.id === id ? suivante : x)) });
}

/** (159) Pose un symbole du gabarit sur la feuille ; taille mm papier, ou mètres réels à l'échelle de la fenêtre. */
export function poserSymbole(m: Modele, feuille: Id, v: Omit<SymbolePose, "id" | "ancrageDetail">): ResultatFeuille {
  return poserSymboleInterne(m, feuille, v);
}

/** (C2, D5a) Pose depuis un clic papier dans le détail explicite. L'échelle réelle, si demandée, suit ce détail. */
export function poserSymboleLieDetail(m: Modele, feuille: Id, fenetre: string, v: Omit<SymbolePose, "id" | "ancrageDetail" | "fenetre">, tailleReelle = false): ResultatFeuille {
  const f = m.annotations?.feuilles?.[feuille];
  if (!f) return { ok: false, erreur: "absent" };
  const point = pointDetailDepuisPapier(f, fenetre, v);
  if (!point) return { ok: false, erreur: "symbole" };
  return poserSymboleInterne(m, feuille, { ...v, ...(tailleReelle ? { fenetre } : {}), ancrageDetail: { fenetre, point } });
}

function poserSymboleInterne(m: Modele, feuille: Id, v: Omit<SymbolePose, "id">): ResultatFeuille {
  const f = m.annotations?.feuilles?.[feuille];
  if (!f) return { ok: false, erreur: "absent" };
  const def = symbolesGabarit(m).find((x) => x.nom === v.nom);
  if (!def) return { ok: false, erreur: "symbole" };
  // Rien d'omis en silence : un symbole dont le SVG porte des éléments non lus (courbes, texte…) n'est pas posé.
  if (traitsSymbole(def.svg).ignores > 0) return { ok: false, erreur: "symbole-incomplet" };
  if (v.fenetre && !f.fenetres.some((w) => w.id === v.fenetre)) return { ok: false, erreur: "symbole" };
  const id = idSuivant("y", (f.symboles ?? []).map((x) => x.id));
  const r = modifierFeuille(m, feuille, { symboles: [...(f.symboles ?? []), { id, ...v, rotation: ((v.rotation % 360) + 360) % 360 }] });
  return r.ok ? { ...r, id } : r;
}

/** (159) Déplace ou tourne un symbole posé, ou le retire (`null`), un pas. */
export function modifierSymbole(m: Modele, feuille: Id, id: string, v: Partial<Pick<SymbolePose, "x" | "y" | "rotation" | "taille">> | null): ResultatFeuille {
  const f = m.annotations?.feuilles?.[feuille];
  const s = f?.symboles?.find((x) => x.id === id);
  if (!f || !s) return { ok: false, erreur: "absent" };
  if (v === null) {
    const reste = f.symboles!.filter((x) => x.id !== id);
    return modifierFeuille(m, feuille, { symboles: reste.length ? reste : undefined });
  }
  const a = s.ancrageDetail;
  const suivant = { ...s, ...v, rotation: ((((v.rotation ?? s.rotation) % 360) + 360) % 360) };
  if (a && (v.x !== undefined || v.y !== undefined)) {
    const centre = centreSymboleFeuille(f, s);
    if (!centre) return { ok: false, erreur: "symbole" };
    const point = pointDetailDepuisPapier(f, a.fenetre, { x: v.x ?? centre.x, y: v.y ?? centre.y });
    if (!point) return { ok: false, erreur: "symbole" };
    return modifierFeuille(m, feuille, { symboles: f.symboles!.map((x) => x.id === id ? { ...suivant, ancrageDetail: { ...a, point } } : x) });
  }
  return modifierFeuille(m, feuille, { symboles: f.symboles!.map((x) => (x.id === id ? suivant : x)) });
}

/** (159) Ajoute une flèche de principe (polyligne en mm papier, deux points au moins), un pas. */
export function ajouterFleche(m: Modele, feuille: Id, points: readonly P2[]): ResultatFeuille {
  const f = m.annotations?.feuilles?.[feuille];
  if (!f) return { ok: false, erreur: "absent" };
  if (points.length < 2) return { ok: false, erreur: "fleche" };
  const id = idSuivant("a", (f.fleches ?? []).map((x) => x.id));
  const r = modifierFeuille(m, feuille, { fleches: [...(f.fleches ?? []), { id, points: points.map((q) => ({ x: q.x, y: q.y })) }] });
  return r.ok ? { ...r, id } : r;
}

/** (159) Retire une flèche de principe, un pas. */
export function retirerFleche(m: Modele, feuille: Id, id: string): ResultatFeuille {
  const f = m.annotations?.feuilles?.[feuille];
  if (!f?.fleches?.some((x) => x.id === id)) return { ok: false, erreur: "absent" };
  const reste = f.fleches.filter((x) => x.id !== id);
  return modifierFeuille(m, feuille, { fleches: reste.length ? reste : undefined });
}

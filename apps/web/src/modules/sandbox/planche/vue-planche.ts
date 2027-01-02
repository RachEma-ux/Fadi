import type { JeuxVoisinsAffiches } from "./jeux-voisins-vue";
import { COULEURS_STATUT_TRAVAUX, appliquerEtatScene, mentionsTerrainSite, optiqueRedressee, type OptiqueRedressee, PENTE_VERTICALES_DROITES, replierMention } from "@parcours/sandbox-planche-model";
import { creditAffiche } from "./credits-hors-fichier";
import { cleFaceMetre, cleOccurrenceMetre } from "@parcours/sandbox-planche-model";
import type { FacesApercuEscalier } from "./escaliers-droit-confirmation-hote";
import type { HoteVisitePlanche } from "./visite-immersive";
import { apparenceProfilPlanche, type ProfilRendu } from "../../../lib/moteur-3d/profils";
import { LecteurScene3D } from "../../../lib/moteur-3d/lecteur-scene";
/**
 * Vue three.js (WebGL2, R14) du mode Planche (cahier-planche §3.6, lot 2). Pur DOM / three.js, sans React : elle
 * dessine le maillage libre (faces recto blanches / verso bleu-gris, arêtes noires), la sélection en trame de points bleus, l'aperçu
 * de l'outil, le marqueur d'inférence et son infobulle, les axes (pleins côté positif, pointillés côté négatif) et un
 * sol neutre ; elle traduit le pointeur en `EvenementOutil` (rayon caméra → curseur, tolérance d'accrochage de 10 px
 * convertie en mètres à la profondeur visée). La navigation suit les réglages D-157 (`navigation.ts`) : molette ou
 * trackpad, bouton du milieu = orbite (Maj = panoramique), deux doigts = pincement + orbite ou panoramique, et les
 * outils Orbite, Panoramique et Zoom au bouton gauche. Rendu à la demande ; rien n'est écrit dans le modèle (R10).
 */
import { coteAffichee, sommetsDeLaCote, creerIndexAffiche, type IndexAffiche, creerOccultation, matiereCache, rangerEtiquettes, type Occultation, TEINTE_APERCU_EXTENSION, type ZeroProjet, type PlanDeCoupe, type StyleTexte, coinsFond, pointDuFond,  baliseMasquee, controlerCotes, dessinerCote, versPlan, directionNord, echelleGraphique, empriseNiveaux, niveauxTries, sectionsDeCoupe, type AnalyseEtages, type EtatEtagesEclates, analyserEtages, groupeDeLObjet, groupeDeLaCote, groupeDuTexte, modeleEtagesEclates, auPole, positionSoleil, dateDuRang, tableauLocauxGarde, texteAltitude, mursDuModele, traceBaieEclatee } from "@parcours/sandbox-planche-model";
import * as THREE from "three";
import { besoinPixels, cleImageTexture, colorisNeutre, coordonneesCalees, filtreCssColoris, matricesColoris, pointLePlusProcheDesFaces, repereVue, type CadrageFacadeCommune, type Coloris, type TextureMatiere } from "@parcours/sandbox-planche-model";
import { type ObjetTournant, type PointDeVue, angleFaceCamera, definitionsFaceCamera, objetFaceCamera, rotationSurPlace, COULEURS, COULEUR_MATERIAU_DEFAUT, aretesDernierResultat, aretesMasquees, STATUTS_TRAVAUX, type StatutTravaux, baseDuPlan, boiteOccurrence, cheminOccurrence, contexte, geometrieVisible, newell, type EvenementOutil, type FaceVisible, type GeometrieVisible, type Inference, type Id,
  type Modele, type Presque, type Rayon, type Repere, type Scene, type Vec3, type VueOutil } from "@parcours/sandbox-planche-model";
import type { ReglagesNavigation } from "../etat-ui";
import { t } from "../messages";
import { CalqueRelief } from "../../../lib/moteur-3d/calque-relief";
import type { TuileTerrainMaillee } from "../../../lib/moteur-3d/terrain-multiechelle";
import { libererZonesLointaines, OCTETS_ZONES_MAX, ordonnerZones, reunirTraits, zonerEnfants } from "../../../lib/moteur-3d/niveaux-de-detail";
import { borneSensibilite, facteurPan, interpreterMolette } from "../../../lib/moteur-3d/navigation";
import { vider as viderRessources } from "../../../lib/moteur-3d/ressources-gpu";
import { creerMoteurWebGl2 } from "../../../lib/moteur-3d/webgl2";
import { COULEUR_RECTO, COULEUR_TRAME_SELECTION, SHADER_TRAME_FRAGMENT, SHADER_TRAME_VERTEX, TRAME_SELECTION, intensiteLumiere } from "./apparence-faces";
import type { OutilCamera } from "./outils-planche";
import { type Boite, type Marges, PROCHE_MINIMAL, cadrageSerre, planProche, pointsOuvrages, zoneLibre } from "./cadrage-ouvrages";
import { echellePoche, materiauFamillePoche, motifPoche } from "./poche-coupe";
import { type PileReperes, type RepereNiveau, type ZoneReperes, REPLI_MIN, choisirPile, placerReperes } from "./reperes-niveaux";
import { type PreferencesTriade, type SegmentTriade, TAILLE_TRIADE, TRIADE_DEFAUT, placerTriade, placerTriadeAncree, placerTriadeSansColonne, segmentsTriade } from "./triade";
import { DUREE_TRANSITION_MS, type PoseCamera, memePose, poseIntermediaire, progressionTransition } from "./transition-camera";

/** Réserves de la triade (px) : menu ☰ en haut, rail d'outils à gauche, colonne à droite, pied en bas. */
const RESERVES_TRIADE = { haut: 56, bas: 104, gauche: 72, droite: 72 };
const COULEURS_TRIADE: Readonly<Record<"x" | "y" | "z", string>> = { x: "#c62828", y: "#2e7d32", z: "#1565c0" };

/** Rayon d'accrochage à l'écran (px), converti en mètres à la profondeur visée (choix Fadi, cahier-planche §5.1). */
export const TOLERANCE_PX = 10;
/** (Cas 2, lot 1) Loupe d'accrochage au doigt : diamètre (px CSS) et grossissement. */
/** (F12, lot 5c) Attente après le dernier rendu avant de réévaluer la résolution des textures servies (fin d'un geste). */
const DELAI_RESOLUTION_MS = 250;

/** (F12, lot 5c) Texture d'une matière gardée par la vue, avec ce qu'il faut pour réévaluer sa résolution. */
interface GroupeTexture {
  readonly t: TextureMatiere;
  readonly faces: readonly FaceVisible[];
}
interface EntreeTextureMatiere {
  readonly texture: THREE.Texture;
  chargee: boolean;
  cle: string | null;
  demandee: string | null;
  /** (F12, lot 6) Copie de la Planche déjà demandée (longueur et fin du data URI) : une réduction, Annuler ou « Revenir à
   *  l'original » la remplacent sous la même empreinte, et la vue doit la recharger. */
  copie: string | null;
  readonly enAttente: Set<THREE.MeshLambertMaterial>;
  /** Lots dessinés avec cette image (un par taille et par coloris) : la résolution couvre le plus grand besoin de tous. */
  groupes: readonly GroupeTexture[];
  besoin: number | null;
  charger: (url: string, cle: string) => void;
}

/**
 * (F12, lot 7b) Coloris appliqué à la texture dans le nuanceur : l'image partagée reste la même (une seule texture par
 * empreinte), chaque matériau porte ses réglages. Même chaîne que les filtres CSS des vignettes (`hue-rotate`,
 * `saturate`, `brightness`, en sRGB, bornée à chaque étape) : vue et vignettes montrent le même coloris.
 */
function colorerTexture(materiau: THREE.MeshLambertMaterial, c: Coloris): void {
  const m = matricesColoris(c);
  const mat3 = (x: readonly number[]) => new THREE.Matrix3().set(x[0]!, x[1]!, x[2]!, x[3]!, x[4]!, x[5]!, x[6]!, x[7]!, x[8]!);
  const teinte = mat3(m.teinte), saturation = mat3(m.saturation);
  materiau.customProgramCacheKey = () => "planche-coloris";
  materiau.onBeforeCompile = (shader) => {
    shader.uniforms["colorisTeinte"] = { value: teinte };
    shader.uniforms["colorisSaturation"] = { value: saturation };
    shader.uniforms["colorisLuminosite"] = { value: m.luminosite };
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", "uniform mat3 colorisTeinte;\nuniform mat3 colorisSaturation;\nuniform float colorisLuminosite;\nvoid main() {")
      .replace(
        "#include <map_fragment>",
        [
          "#ifdef USE_MAP",
          "  vec4 sampledDiffuseColor = texture2D( map, vMapUv );",
          "  vec3 colorisS = clamp( sRGBTransferOETF( sampledDiffuseColor ).rgb, 0.0, 1.0 );",
          "  colorisS = clamp( colorisTeinte * colorisS, 0.0, 1.0 );",
          "  colorisS = clamp( colorisSaturation * colorisS, 0.0, 1.0 );",
          "  colorisS = clamp( colorisS * colorisLuminosite, 0.0, 1.0 );",
          "  sampledDiffuseColor.rgb = sRGBTransferEOTF( vec4( colorisS, 1.0 ) ).rgb;",
          "  diffuseColor *= sampledDiffuseColor;",
          "#endif",
        ].join("\n"),
      );
  };
}

/** Vignettes de la liste des scènes : internes, trop petites pour porter les crédits du relief. */
const LARGEUR_VIGNETTE_MAX = 320;
const TAILLE_LOUPE = 120;
const LOUPE_FACTEUR = 3;
/** Au doigt, le point touché est masqué par le doigt et moins précis : rayon d'accrochage plus large (SketchUp web mobile). */
export const TOLERANCE_TACTILE_PX = 22;
/** Déplacement minimal (px) pour qu'un appui devienne un glisser. */
const SEUIL_GLISSER_PX = 4;
/** Double-clic : délai et écart maximaux entre deux clics. */
const DOUBLE_MS = 400;
const DOUBLE_PX = 6;
/** Champ de vision initial : valeur relevée du champ Mesures de l'outil Zoom (« 35.00 deg. »). */
export const CHAMP_DE_VISION_INITIAL = 35;

/** Couleurs d'affichage (choix Fadi d'après SketchUp : recto blanc — `apparence-faces.ts` —, verso bleu-gris). */
const COULEUR_FIL_PANNEAU = "#c2410c";
const COULEUR_CHANT_PANNEAU = "#7c3aed";
const COULEUR_VERSO = "#a7b4c6";
const COULEUR_ARETE = "#000000";
/** Objets O-2 : géométrie hors du contexte ouvert (délavée) et boîte pointillée de l'objet ouvert. */
const COULEUR_HORS_CONTEXTE = "#c3c9c5";
const COULEUR_ARETE_HORS_CONTEXTE = "#a9b2ac";
const COULEUR_CONTEXTE = "#5b6b63";
/** (F04, lot 1) Dernier résultat d'un volume composé ouvert : pointillé gris estompé (maquette f04-lot1b). */
const COULEUR_DERNIER_RESULTAT = "#9aa5b5";
const COULEUR_SELECTION = "#1a5fd6";
/** Plans de niveau (cas 4, niveaux d'étage) : même bleu que les étiquettes de niveau. */
const COULEUR_NIVEAU = "#1a5fd6";
/** Repères de niveau : calme attendu après le dernier mouvement avant de changer le côté ou le repli de la pile. */
const DELAI_PILE_NIVEAUX_MS = 200;
/** (F17, lot 5) Objets du projet sur la carte de l'ombre sur les voisins : l'ocre des courses solaires de mars. */
const COULEUR_PROJET_ANALYSE = "#b54708";
/** Faces hors enveloppe (cas 4, étape 7c), toujours avec une hachure. */
const COULEUR_HORS_ENVELOPPE = "#d6336c";
const COULEUR_SURVOL = "#5b8fe8";
/** (Cas 4, lot C4, étape 7f) Points mesurés choisis pour ajuster un plan (maquette validée). */
const COULEUR_POINT_CHOISI = "#e8a33d";
const boiteDe = (a: { x: number; y: number }, b: { x: number; y: number }) => ({ xmin: Math.min(a.x, b.x), ymin: Math.min(a.y, b.y), xmax: Math.max(a.x, b.x), ymax: Math.max(a.y, b.y) });
const COULEUR_FOND = "#f4f6f8";
const COULEUR_SOL = "#e4e3de";
/** Part de la couleur du sol perdue à l'ombre. */
const PART_OMBRE_SOL = 0.45;
/** Matière du sol qui reçoit les ombres : opaque, coupée par les plans de coupe comme l'autre, sans dessin de plus. */
function materiauSolOmbre(couleur: string): THREE.ShadowMaterial {
  const m = new THREE.ShadowMaterial({ color: couleur, opacity: PART_OMBRE_SOL, transparent: false, depthWrite: false });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\n#include <clipping_planes_pars_vertex>").replace("#include <project_vertex>", "#include <project_vertex>\n#include <clipping_planes_vertex>");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\n#include <clipping_planes_pars_fragment>").replace("#include <logdepthbuf_fragment>", "#include <clipping_planes_fragment>\n#include <logdepthbuf_fragment>")
      .replace("vec4( color, opacity * ( 1.0 - getShadowMask() ) )", "vec4( color * ( 1.0 - opacity * ( 1.0 - getShadowMask() ) ), 1.0 )");
  };
  return m;
}
/** Trajectoire du plan de vol (cas 4, lot C2, étape P1 ; maquette `c2-p1a-plan-de-vol.png`) : l'or du jeton `--gold`. */
const COULEUR_PLAN_DE_VOL = "#b3872f";
/** Aperçu noir hors inférence ; couleur de l'axe ou de la direction quand une inférence linéaire est active (§5.1). */
const INFERENCES_LINEAIRES = new Set(["axe-x", "axe-y", "axe-z", "parallele", "perpendiculaire", "perpendiculaire-face", "prolonger", "tangente"]);

/** Caméra d'une scène ; `verticales` : verticales droites, ou leur part (0 à 1) pendant un vol. */
export type VueDeScene = Pick<Scene, "position" | "cible" | "champDeVision" | "projection"> & { readonly verticales?: boolean | number };

export interface RappelsVuePlanche {
  /** Événement pointeur destiné à l'outil actif. */
  evenement(ev: EvenementOutil): void;
  /** Geste d'outil interrompu (pointeur retiré, second doigt) : rien n'est appliqué, l'outil revient d'avant l'appui. */
  abandon(ev: EvenementOutil & { readonly genre: "relache" }): void;
  /** Outil de caméra actif : le glisser gauche oriente la caméra au lieu d'aller à l'outil. */
  outilCamera(): OutilCamera | null;
  /** Réglages de navigation courants (D-157). */
  navigation(): ReglagesNavigation;
  /** Largeurs couvertes par les panneaux à gauche et à droite de la vue (px) : les repères de niveau les évitent. */
  /** (PL1-221) Le regard devient trop incliné pour des verticales droites, ou cesse de l'être. */
  regardTropIncline?(incline: boolean): void;
  margesLibres?(): { readonly gauche: number; readonly droite: number };
  /** « N niveaux » : texte du bouton, et son nom complet une fois la pile fermée ou ouverte. */
  texteNiveaux?(n: number, haut: string, bas: string, ouvert: boolean): { readonly texte: string; readonly nom: string };
  /** Premier pointeur tactile rencontré (affichage de la barre de modificateurs). */
  tactile?(): void;
  /** Fin d'un outil de caméra temporaire (Zoom fenêtre, Positionner la caméra) : l'interface choisit l'outil suivant. */
  finOutilCamera?(id: OutilCamera): void;
  /** Hauteur d'œil demandée (m) pour Positionner la caméra. */
  hauteurOeil?(): number;
  /** Clic droit (menu contextuel, §5.8) : position écran et rayon de visée. */
  menuContextuel?(p: Point2, rayon: Rayon, tolerance: number): void;
  /** Occurrence en cours d'édition (§5.6) : les objets verrouillés sélectionnés y sont cherchés. */
  dans?(): string | undefined;
  /** Isolement (Objets O-5) : contexte et entités isolés ; rien d'autre n'est rendu ni accroché. */
  isolement?(): { readonly chemin: readonly string[]; readonly ids: readonly string[] } | null;
  /** (Cas 4, lot C1, étape 5) Objets propres à la variante active : cernés de pointillés. */
  propresVariante?(): readonly string[];
  /** (Cas 4, lot C1, étape 1a) Étage isolé par le sélecteur d'étage : les objets des autres niveaux ne sont pas rendus. */
  etage?(): string | null;
  /** (Cas 4, lot C1, étape 1a) Coupe horizontale de l'étage choisi (réglage de la vue) ; elle prime sur les plans du modèle. */
  coupeEtage?(): PlanDeCoupe | null;
  /** Étages éclatés : étage touché dans le dessin (`null` = à côté). */
  prendreEtage?(groupe: string | null): void;
  /** Chemin complet du contexte ouvert (Objets O-2) : distingue les occurrences d'un même composant. */
  chemin?(): readonly string[];
  /** (Cas 2, lot 1) L'outil actif montre une loupe d'accrochage au doigt (Cotation, Texte). */
  loupe?(): boolean;
  /** (Cas 4, lot C4, étape 7f) Boîte de découpe du nuage réglée par ses poignées (relâchement). */
  boiteNuage?(b: { xmin: number; ymin: number; xmax: number; ymax: number }): void;
  /**
   * (F12, lot 5c) Image d'une texture servie par le serveur : adresse du dérivé qui couvre `besoin` pixels pour une
   * répétition du motif (ou de l'original), et sa clé ; `null` si aucune n'est lisible (la couleur de la matière reste).
   */
  resoudreTexture?(empreinte: string, besoin: number): Promise<{ readonly cle: string; readonly url: string } | null>;
}

/** Les buffers du relevé sont en sRGB 16 bits ; les attributs de sommet de Three attendent du linéaire. */
function couleursLineairesNuage(rgb:Uint16Array):Float32Array {
  return Float32Array.from(rgb, v => {
    const s=v/65535;
    return s<=.04045?s/12.92:((s+.055)/1.055)**2.4;
  });
}

/** (Cas 4, lot C4, étape 7f) Nuage posé : points (m), tranche, points choisis, boîte et poignées. */
export interface NuageVue {
  readonly cle: string;
  readonly points: Float32Array;
  readonly tranche: Float32Array;
  readonly couleurs?: Uint16Array;
  readonly couleursTranche?: Uint16Array;
  readonly polygone?: readonly Vec3[];
  readonly fermerPolygone?: boolean;
  readonly choisis: readonly Vec3[];
  readonly altitude: number;
  readonly boite: { readonly xmin: number; readonly ymin: number; readonly xmax: number; readonly ymax: number };
  /** Boîte et poignées affichées (panneau ouvert). */
  readonly poignees: boolean;
}

/** Options d'affichage (panneaux Styles, Affichage, Ombres — état de vue, R10). */
export interface OptionsAffichage {
  readonly aretes: boolean;
  readonly aretesArriere: boolean;
  readonly rayonsX: boolean;
  readonly modeFace: "ombre" | "monochrome" | "filaire" | "lignes-cachees";
  readonly couleurParBalise: boolean;
  readonly ombres: boolean;
  readonly ombresSol: boolean;
  readonly guides: boolean;
  readonly axes: boolean;
  /** Contour en tirets de chaque niveau ; ses étiquettes ne suivent pas ce réglage. */
  readonly plansNiveaux: boolean;
  readonly plansDeCoupe: boolean;
  readonly objetsMasques: boolean;
  readonly geometrieMasquee: boolean;
  /** Objets O-5 : dans un groupe ou composant ouvert, le reste du modèle n'est pas rendu (au lieu d'être délavé). */
  readonly masquerReste: boolean;
  /** Objets O-5 : dans un composant ouvert, ses autres occurrences ne sont pas rendues. */
  readonly masquerSemblables: boolean;
  readonly sol: boolean;
  /** Heure (0–24) et jour de l'année (1–365) du soleil ; latitude en degrés (parcelle, sinon 46 par défaut déclaré). */
  readonly heure: number;
  readonly jour: number;
  readonly latitude: number;
  /** (Cas 2, lot 5) Année du soleil, longitude de l'Emplacement et décalage du fuseau (minutes) : heure légale si les deux sont connus. */
  readonly annee: number;
  readonly longitude: number | null;
  readonly decalage: number | null;
  readonly heureLegaleIndisponible?: boolean;
  /** (Extension « Emplacement ») Nord vrai, en degrés depuis l'axe vert dans le sens horaire ; flèche du nord affichée. */
  readonly nord: number;
  readonly flecheNord: boolean;
  /**
   * (Cas 4, lot C4, étape 5) État montré : `tout`, `existant` (existant + à démolir) ou `projete` (existant + projeté) ;
   * les objets sans statut sont toujours montrés.
   */
  readonly etatTravaux: "tout" | "existant" | "projete";
  /** Couleurs des arêtes par statut des travaux (convention SIA 400 par défaut, réglables). */
  readonly couleursStatut: Readonly<Record<StatutTravaux, string>>;
}
/** Existant noir, à démolir jaune, projeté rouge : la table des feuilles, dans le modèle. */
export const COULEURS_STATUT_DEFAUT: Readonly<Record<StatutTravaux, string>> = COULEURS_STATUT_TRAVAUX;
export const OPTIONS_AFFICHAGE_DEFAUT: OptionsAffichage = { etatTravaux: "tout", couleursStatut: COULEURS_STATUT_DEFAUT, aretes: true, aretesArriere: false, rayonsX: false, modeFace: "ombre", couleurParBalise: false, ombres: false, ombresSol: true, guides: true, axes: true, plansNiveaux: true, plansDeCoupe: true, objetsMasques: false, geometrieMasquee: false, masquerReste: false, masquerSemblables: false, sol: true, heure: 13.5, jour: 312, latitude: 46, annee: new Date().getFullYear(), longitude: null, decalage: null, heureLegaleIndisponible: false, nord: 0, flecheNord: false };

/** Vues standard (panneau Scènes) : direction de la caméra vers la cible, « sud » = −y du quadrillage (D-017). */
export type VueStandard = "dessus" | "sud" | "est" | "nord" | "ouest" | "dessous" | "iso";

/** Étiquette de texte posée sur un point monde (ou fixée en pixels). */
interface Etiquette {
  readonly el: HTMLDivElement;
  readonly point?: Vec3;
  readonly ecran?: Point2;
  /** Étages éclatés : groupe que l'étiquette suit pendant un glisser. */
  readonly groupe?: string | undefined;
  /** Étiquette liée à un composant : jugée avant chaque rendu ; cachée, elle s'efface avec son trait de rappel. Choisie, elle reste derrière une face. */
  readonly jugement?: { readonly point: Vec3; readonly boite: { readonly min: Vec3; readonly max: Vec3 } | null; readonly trait: THREE.Object3D | null; readonly choisie: boolean };
  cachee?: boolean;
}

/** Repère d'un niveau : son étiquette, sa taille (mesurée une fois) et les quatre coins de son plan. */
interface EtiquetteNiveau {
  readonly el: HTMLDivElement;
  readonly nom: string;
  readonly texte: string;
  readonly coins: readonly Vec3[];
}

/** Étages éclatés : réglage affiché et groupe pris (`null` = aucun). */
export interface VueEtagesEclates {
  readonly etat: EtatEtagesEclates;
  readonly pris: string | null;
}
interface EnveloppeEtage { readonly contour: readonly Vec3[]; readonly min: number; readonly max: number }
/** Directions de l'enveloppe en plan d'un étage : assez pour épouser un bâtiment tourné, sans relever chaque mur. */
const DIRECTIONS_ENVELOPPE = Array.from({ length: 24 }, (_, i) => ({ x: Math.cos((i * Math.PI) / 12), y: Math.sin((i * Math.PI) / 12) }));
const COULEUR_ETAGE_PRIS = "#1a5fd6";
/** Voile des ouvrages sur plusieurs étages : ils laissent voir les étages qu'ils couvrent. */
const OPACITE_VOILE = 0.1;
/**
 * Groupe de chaque face et de chaque origine d'arête, posé le temps de construire une vue éclatée : les constructeurs de
 * géométrie notent alors les plages de sommets de chaque groupe, pour qu'un étage se déplace sans rien recalculer.
 */
let groupesSuivis: Map<object, string | null> | null = null;
/** Objet « Toujours face à la caméra », et l'angle auquel ce qui le porte a été construit. */
interface Pivot { readonly objet: ObjetTournant; readonly angle: number }
/** Même principe pour les objets face à la caméra : chacun tourne avec la vue sans reconstruire sa géométrie. */
let pivotsSuivis: Map<object, Pivot> | null = null;
interface PlageGroupe { readonly groupe: string | null; readonly pivot: Pivot | null; readonly debut: number; nombre: number }
function noterPlage(plages: PlageGroupe[], cle: object, nombre: number): void {
  const groupe = groupesSuivis?.get(cle) ?? null;
  const pivot = pivotsSuivis?.get(cle) ?? null;
  const d = plages[plages.length - 1];
  if (d && d.groupe === groupe && d.pivot === pivot) d.nombre += nombre;
  else plages.push({ groupe, pivot, debut: d ? d.debut + d.nombre : 0, nombre });
}
/** Écart d'angle (rad) au-delà duquel un objet face à la caméra est reconstruit, la vue au repos. */
const ECART_FACE_CAMERA = 1e-3;
const DELAI_FACE_CAMERA_MS = 120;

/** Étiquette d'un local : affichée seulement si son sol est affiché et visible (22 décembre 2026) ; texte court = numéro. */
interface EtiquetteLocal extends Etiquette {
  readonly point: Vec3;
  readonly local: string;
  readonly face: string;
  readonly niveau: string | null;
  readonly surface: number;
  readonly entier: string;
  readonly court: string;
}

/** Revêtement posé sur le sol d'un local (m) : il ne cache pas l'étiquette de ce sol. */
const REVETEMENT_DE_SOL_MAX = 0.1;
/** Vue au repos avant de ranger ce qui cache les étiquettes (ms). */
const DELAI_OCCULTATION_MS = 150;

/** Hauteur d'œil par défaut relevée (« Height Offset ~ 1,68 m »). */
export const HAUTEUR_OEIL_DEFAUT = 1.68;
const METRES_PAR_PIXEL_MARCHE = 0.0015;

type Point2 = { x: number; y: number };
type Geste =
  | { genre: "outil"; id: number; depart: Point2; dernier: Point2; glisse: boolean; debut?: number }
  | { genre: "fenetre"; id: number; depart: Point2; dernier: Point2 }
  | { genre: "positionner"; id: number; depart: Point2; dernier: Point2; glisse: boolean }
  | { genre: "regarder"; id: number; dernier: Point2 }
  | { genre: "marcher"; id: number; depart: Point2; dernier: Point2 }
  | { genre: "orbite" | "pan" | "zoom"; id: number; dernier: Point2 }
  | { genre: "deux"; distance: number; centre: Point2 }
  /** (Cas 4, lot C4, étape 7f) Poignée de la boîte de découpe d'un nuage : le coin opposé reste fixe. */
  | { genre: "poignee"; id: number; dernier: Point2; oppose: { x: number; y: number } };

const v3 = (p: Vec3) => new THREE.Vector3(p.x, p.y, p.z);
const versVec3 = (v: THREE.Vector3): Vec3 => ({ x: v.x, y: v.y, z: v.z });

/** Triangulation d'une face plane trouée, triangles orientés selon la normale de la face. */
export function trianglesFace(f: FaceVisible): Vec3[] {
  if (f.exterieur.length < 3) return [];
  const { u, w } = baseDuPlan(f.normale);
  const p2 = (p: Vec3) => new THREE.Vector2(p.x * u.x + p.y * u.y + p.z * u.z, p.x * w.x + p.y * w.y + p.z * w.z);
  const tous = [...f.exterieur, ...f.trous.flat()];
  const indices = THREE.ShapeUtils.triangulateShape(f.exterieur.map(p2), f.trous.map((t) => t.map(p2)));
  const sortie: Vec3[] = [];
  for (const [i, j, k] of indices) {
    const a = i === undefined ? undefined : tous[i];
    const b = j === undefined ? undefined : tous[j];
    const c = k === undefined ? undefined : tous[k];
    if (!a || !b || !c) continue;
    const ab = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
    const ac = { x: c.x - a.x, y: c.y - a.y, z: c.z - a.z };
    const n = f.normale;
    const sens = (ab.y * ac.z - ab.z * ac.y) * n.x + (ab.z * ac.x - ab.x * ac.z) * n.y + (ab.x * ac.y - ab.y * ac.x) * n.z;
    if (sens >= 0) sortie.push(a, b, c);
    else sortie.push(a, c, b);
  }
  return sortie;
}

/** Normale d'un point de `trianglesFace` : celle de son sommet sur une surface lisse, sinon celle de la face. */
function normaleAuPoint(f: FaceVisible): (p: Vec3) => Vec3 {
  if (!f.normales) return () => f.normale;
  const l = f.normales, parPoint = new Map([...f.exterieur, ...f.trous.flat()].map((p, i) => [p, l[i] ?? f.normale]));
  return (p) => parPoint.get(p) ?? f.normale;
}

function geometrieFaces(faces: readonly FaceVisible[], couleurDe?: (f: FaceVisible) => string): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const c = new THREE.Color();
  const plages: PlageGroupe[] = [];
  for (const f of faces) {
    if (couleurDe) c.set(couleurDe(f));
    const tri = trianglesFace(f);
    if (groupesSuivis || pivotsSuivis) noterPlage(plages, f, tri.length);
    const normale = normaleAuPoint(f);
    for (const p of tri) {
      const n = normale(p);
      pos.push(p.x, p.y, p.z);
      nor.push(n.x, n.y, n.z);
      if (couleurDe) col.push(c.r, c.g, c.b);
    }
  }
  const g = new THREE.BufferGeometry();
  if (plages.length) g.userData["plages"] = plages;
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  if (couleurDe) g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/**
 * (F12, lot 5a ; validation 111) Géométrie des faces d'une même texture, coordonnées de texture à l'échelle : plaquage
 * plan de chaque face (départ au premier sommet, motif le long de la première arête), une unité = la taille réelle du
 * motif. Une face dégénérée garde des coordonnées nulles.
 */
export function geometrieFacesTexturees(faces: readonly FaceVisible[], t: Pick<TextureMatiere, "largeur" | "hauteur">): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const plages: PlageGroupe[] = [];
  for (const f of faces) {
    const tri = trianglesFace(f);
    if (groupesSuivis || pivotsSuivis) noterPlage(plages, f, tri.length);
    // (F12, lot 5b) Calage de la face (plan, boîte, cylindre), sinon plaquage par défaut.
    const c = coordonneesCalees(f.exterieur, f.normale, t, f.calage, tri) ?? tri.flatMap(() => [0, 0]);
    const normale = normaleAuPoint(f);
    for (const p of tri) {
      const n = normale(p);
      pos.push(p.x, p.y, p.z);
      nor.push(n.x, n.y, n.z);
    }
    uv.push(...c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  if (plages.length) g.userData["plages"] = plages;
  return g;
}

/** Rectangle d'un plan de coupe : contour, quatre languettes aux coins, petite flèche du côté coupé. */
function rectanglePlan(origine: Vec3, u: Vec3, w: Vec3, demiU: number, demiW: number, couleur: string, normale: THREE.Vector3, pas: number): THREE.Object3D[] {
  const O = v3(origine);
  const U = v3(u);
  const W = v3(w);
  const coin = (su: number, sw: number): THREE.Vector3 => O.clone().add(U.clone().multiplyScalar(su * demiU)).add(W.clone().multiplyScalar(sw * demiW));
  const mat = new THREE.LineBasicMaterial({ color: couleur, depthTest: false });
  const r: THREE.Object3D[] = [new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([coin(-1, -1), coin(1, -1), coin(1, 1), coin(-1, 1)]), mat)];
  const l = Math.min(demiU, demiW) * 0.25;
  for (const [su, sw] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    const c = coin(su, sw);
    const a = c.clone().add(U.clone().multiplyScalar(-su * l));
    const b = c.clone().add(W.clone().multiplyScalar(-sw * l));
    r.push(new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, c, b]), new THREE.LineBasicMaterial({ color: couleur, depthTest: false })));
  }
  const fl = pas * 25;
  r.push(new THREE.Line(new THREE.BufferGeometry().setFromPoints([O, O.clone().add(normale.clone().normalize().multiplyScalar(fl))]), mat));
  return r;
}

function geometrieSegments(segments: readonly (readonly [Vec3, Vec3])[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const plages: PlageGroupe[] = [];
  for (const [a, b] of segments) {
    if (groupesSuivis || pivotsSuivis) noterPlage(plages, a, 2);
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  if (plages.length) g.userData["plages"] = plages;
  return g;
}

/** (F12, lot 5b) Poignées de « Caler la texture » : rouge déplace, verte tourne, bleue étire (couleurs des axes). */
const COULEURS_POIGNEES_CALAGE = { deplacer: "#d62828", tourner: "#2a9d3c", etirer: "#2f6fed" } as const;
/** (Cas 2, lot 7) Couleurs du surlignage des différences : celles des états « conforme », « à reprendre », « refusé ». */
const COULEUR_DIFF_AJOUTE = "#2f6f4f";
const COULEUR_DIFF_MODIFIE = "#b54708";
const COULEUR_DIFF_SUPPRIME = "#a1260d";
/** (F06, lot 3) Surlignage du diagnostic de solide, une couleur par motif (maquette f06-lot3a). */
const COULEURS_SOLIDE = { bords: "#c62828", proches: "#e67e00", multiples: "#7b1fa2", isolees: "#555555", retournees: "#1565c0" } as const;
export type MotifSurlignageSolide = keyof typeof COULEURS_SOLIDE;

/** Matière pâlie d'un étage qui n'est pas pris (étages éclatés) : même dessin, éclairci. */
function palir(m: THREE.Material): THREE.Material {
  const c = m.clone();
  if (c instanceof THREE.MeshLambertMaterial) c.emissive.set("#ffffff"), (c.emissiveIntensity = 0.38);
  else if (c instanceof THREE.LineBasicMaterial) c.color.lerp(new THREE.Color("#ffffff"), 0.55);
  return c;
}

function boiteEn(b: THREE.Box3): THREE.BoxGeometry {
  const [t, c] = [b.getSize(new THREE.Vector3()), b.getCenter(new THREE.Vector3())];
  return new THREE.BoxGeometry(t.x || 1e-3, t.y || 1e-3, t.z || 1e-3).translate(c.x, c.y, c.z);
}

function vider(groupe: THREE.Group): void {
  // Les matériaux de la vue empruntent leurs textures aux caches de la Planche.
  viderRessources(groupe, { descendants: false, textures: false });
}

/** Le segment [a, b] (écran) touche-t-il le rectangle ? (sélection croisée) */
function segmentTouche(a: Point2, b: Point2, r: { x0: number; y0: number; x1: number; y1: number }): boolean {
  const dedans = (p: Point2) => p.x >= r.x0 && p.x <= r.x1 && p.y >= r.y0 && p.y <= r.y1;
  if (dedans(a) || dedans(b)) return true;
  const coins: Point2[] = [
    { x: r.x0, y: r.y0 },
    { x: r.x1, y: r.y0 },
    { x: r.x1, y: r.y1 },
    { x: r.x0, y: r.y1 },
  ];
  const cote = (p: Point2, q: Point2, s: Point2) => Math.sign((q.x - p.x) * (s.y - p.y) - (q.y - p.y) * (s.x - p.x));
  for (let i = 0; i < 4; i++) {
    const c = coins[i]!;
    const d = coins[(i + 1) % 4]!;
    if (cote(a, b, c) !== cote(a, b, d) && cote(c, d, a) !== cote(c, d, b)) return true;
  }
  return false;
}

export class VuePlanche {
  private readonly canvas: HTMLCanvasElement;
  private readonly surcouche: HTMLDivElement;
  private readonly marqueur: HTMLDivElement;
  /** Cas 2, lot 8 (n° 29) : échelle graphique de la vue orthographique exacte, recalculée à chaque image. */
  private readonly echelleDom: HTMLDivElement;
  private echelleActive = false;
  /** (Cas 2, lot 1) Loupe d'accrochage au doigt : agrandit la zone sous le doigt, au-dessus de lui. */
  private readonly loupeCanvas: HTMLCanvasElement;
  private loupeEn: Point2 | null = null;
  private readonly infobulle: HTMLDivElement;
  private readonly cadre: HTMLDivElement;
  private readonly contourSvg: SVGSVGElement;
  private readonly contourLigne: SVGPolylineElement;
  private readonly contourDepart: SVGRectElement;
  private readonly moteur: THREE.WebGLRenderer;
  private lecteurVisite: LecteurScene3D<THREE.WebGLRenderer> | null = null;
  private readonly scene = new THREE.Scene();
  private readonly relief = new CalqueRelief(this.scene);
  private readonly camera = new THREE.PerspectiveCamera(CHAMP_DE_VISION_INITIAL, 1, PROCHE_MINIMAL, 20000);
  /**
   * Cas 2, lot 8 (n° 12) : projection parallèle exacte. La caméra perspective reste le pilote (orbite, zoom, scènes,
   * échelle nominale) ; en projection parallèle, l'image, la visée et la projection à l'écran passent par cette caméra
   * orthographique, recalée à chaque usage sur la perspective (même position, même orientation, même demi-hauteur au plan
   * de la cible) : les parallèles restent parallèles, sans approximation.
   */
  private readonly cameraOrtho = new THREE.OrthographicCamera(-1, 1, 1, -1, PROCHE_MINIMAL, 20000);
  private boiteDessin: { readonly geometrie: unknown; readonly boite: Boite | null } | null = null;
  private readonly cible = new THREE.Vector3(0, 0, 0);
  private readonly groupeModele = new THREE.Group();
  private readonly groupeSelection = new THREE.Group();
  private readonly groupeNomenclature = new THREE.Group();
  private facesMetres = new Set<string>();
  private occurrencesMetres = new Set<string>();
  private inventaireVisible: { faces: ReadonlySet<string>; occurrences: ReadonlySet<string> } | null = null;

  private readonly groupeApercu = new THREE.Group();
  private readonly groupeAnnotations = new THREE.Group();
  /** Poché de la matière coupée (cas 4, étape 5), posé sur le plan de coupe actif. */
  private readonly groupeCoupe = new THREE.Group();
  private denominateurPoche = echellePoche();
  /** (Cas 2, lot 7, n° 48) Différences entre deux états : ajoutés, modifiés, supprimés (en pointillé). */
  private readonly groupeDifferences = new THREE.Group();
  /** (Cas 4, suite C1, point 5b) Propositions de murs relevées sur un plan scanné. */
  private readonly groupePropositions = new THREE.Group();
  private readonly groupeConge = new THREE.Group();
  private readonly groupeMetreClasse = new THREE.Group();
  private metreClasseActifs = "";
  private metreClasse: ReadonlyMap<string, { readonly chemin: readonly Id[]; readonly couleur?: string; readonly actif?: boolean; readonly exact?: boolean }> = new Map();
  private readonly groupeBoucleFaces = new THREE.Group();
  private readonly groupeJeuxVoisins = new THREE.Group();
  private jeuxVoisins: JeuxVoisinsAffiches | null = null;
  /** (F12, lot 4) Aperçu du calepinage : contours des éléments, départ et axe du motif. */
  private readonly groupeCalepinage = new THREE.Group();
  /** (F12, lot 5b) Poignées et cadre du motif de « Caler la texture ». */
  private readonly groupeCalage = new THREE.Group();
  /** (F21, lot 1) Symboles des appareils électriques posés et aperçu de la trame de luminaires. */
  private readonly groupeReseaux = new THREE.Group();
  private etiquettesReseaux: Etiquette[] = [];
  private readonly groupeSolide = new THREE.Group();
  /** (Cas 4, lot C3, étape 1) Emprise du terrain du site à charger, en tirets bleus. */
  private readonly groupeTerrain = new THREE.Group();
  /** Contrôle de l'enveloppe (cas 4, étape 7c) : faces hors enveloppe hachurées et colorées, point le plus défavorable. */
  private readonly groupeEnveloppe = new THREE.Group();
  /** Références verrouillées (cas 4, lot C4, étape 3) : maquettes reçues dessinées d'un bloc, jamais fusionnées au dessin. */
  private readonly groupeReferences = new THREE.Group();
  /** (Cas 4, lot C4, étape 7f) Nuage de points : géométrie gardée tant que la clé ne change pas. */
  private readonly groupeNuage = new THREE.Group();
  private geometrieNuage: { cle: string; geometrie: THREE.BufferGeometry } | null = null;
  private nuage: NuageVue | null = null;
  private geometriesReferences = new Map<string, { cle: string; geometrie: THREE.BufferGeometry }>();
  private etiquettesEnveloppe: Etiquette[] = [];
  /** (F17, lot 2) Diagramme solaire 3D : affichage seul autour du point de base, jamais une donnée du dessin. */
  private readonly groupeDiagrammeSolaire = new THREE.Group();
  private etiquettesDiagrammeSolaire: Etiquette[] = [];
  /** F17, socle 0 et lot 3 : grille d'analyse (points bleus) ou carte des heures (carrés colorés), poignée du pas. */
  private readonly groupeAnalyse = new THREE.Group();
  private etiquettesAnalyse: Etiquette[] = [];
  /** (F17, lot 7) Zones thermiques (sols à la couleur de la zone) et parois du local choisi (tirets : proposée ; plein : confirmée). */
  private readonly groupeZonesThermiques = new THREE.Group();
  private marquesParois: Etiquette[] = [];
  /** (D4-F5-027) Marques des jonctions de murs non résolues. */
  private marquesJonctions: Etiquette[] = [];
  private marquesControle: Etiquette[] = [];
  /** Dessiner à plusieurs (cas 4, lot C1, étape 6) : tracés en cours des autres participants, et leurs curseurs nommés. */
  private readonly groupeParticipants = new THREE.Group();
  /** (F19, lot 4) Objets réservés en session : cadre à la couleur du participant et étiquette. */
  private readonly groupeReservations = new THREE.Group();
  private etiquettesReservations: Etiquette[] = [];
  /** F08, lot 0 : repères du panneau sélectionné (fil en tirets orange, chants en violet). */
  private readonly groupePanneau = new THREE.Group();
  private curseursParticipants: Etiquette[] = [];
  private readonly groupePlanDeVol = new THREE.Group();
  private stationsVol: Etiquette[] = [];
  /** (F07, lot 2 : D4-F5-008) Baie montrée depuis le tableau des menuiseries : contour du trou et repère, en bleu. */
  private readonly groupeApercuEscalier = new THREE.Group();
  private facesApercuEscalier: FacesApercuEscalier | null = null;
  private readonly groupeBaieMontree = new THREE.Group();
  private marqueBaie: Etiquette[] = [];
  private marquesContourC24: Etiquette[] = [];
  private readonly texturesHachure = new Map<string, THREE.Texture>();
  private groupeAxes: THREE.Group;
  private readonly etiquettesDom: HTMLDivElement;
  private readonly triadeSvg: SVGSVGElement;
  private triade: { prefs: PreferencesTriade; libelle: string } = { prefs: TRIADE_DEFAUT, libelle: "" };
  private ancreTriade: { x: number; bas: number } | null = null;
  private etiquettesFixes: Etiquette[] = [];
  private etiquettesLocaux: EtiquetteLocal[] = [];
  /** Tailles à l'écran des textes d'étiquettes de locaux (px), mesurées une fois par texte. */
  private readonly taillesLocaux = new Map<string, { l: number; h: number }>();
  /**
   * Triangles opaques dessinés, rangés pour juger les étiquettes. Après un changement du modèle ou des options, ils sont
   * périmés : le jugement garde les anciens, et le rangement attend la fin du geste et une vue au repos.
   */
  private occultation: Occultation = creerOccultation([]);
  private occultationPerimee = true;
  private minuterieOccultation = 0;
  private occultationsCalculees = 0;
  /** Rangements remis à plus tard parce qu'un geste était tenu (lu par la recette). */
  private occultationsReportees = 0;
  /** Entités affichées, gardées tant que la géométrie affichée ne change pas. */
  private indexAffiche: IndexAffiche | null = null;
  /** Local choisi au panneau Locaux : son étiquette reste, même derrière une face. */
  private localChoisi: string | null = null;
  /** Faces de la racine affichées (celles que couvre un calepinage comprises) : les sols dont l'étiquette peut paraître. */
  private solsAffiches: ReadonlySet<string> = new Set();
  /** Repères de niveau, du plus haut au plus bas, et leur pile (`reperes-niveaux.ts`). */
  private etiquettesNiveaux: EtiquetteNiveau[] = [];
  private readonly taillesNiveaux = new Map<string, { readonly l: number; readonly h: number }>();
  private pileNiveaux: PileReperes | null = null;
  private zoneNiveaux: { readonly gauche: number; readonly droite: number } = { gauche: 0, droite: 0 };
  /** Caméra au moment où « N niveaux » a été ouvert ; `null` = pile fermée. Bouger la vue la referme. */
  private niveauxOuverts: THREE.Matrix4 | null = null;
  private minuterieNiveaux = 0;
  private readonly traitsNiveaux: SVGSVGElement;
  private readonly boutonNiveaux: HTMLButtonElement;
  private etiquettesApercu: Etiquette[] = [];
  /** Pastilles annelées (SketchUp web) : point de départ du tracé et sommet de référence de l'inférence. */
  private pastilles: { el: HTMLDivElement; point: Vec3 }[] = [];
  /** Dernier type de pointeur : au doigt, l'accrochage est plus large. */
  private tactile = false;
  /** Modèle affiché : le modèle reçu, ou son dérivé pendant des étages éclatés. */
  private modele: Modele | null = null;
  /** Modèle reçu de la Planche, jamais modifié ni décalé : seule source des valeurs écrites. */
  private modeleSource: Modele | null = null;
  private eclate: VueEtagesEclates | null = null;
  private analyseEclate: { readonly modele: Modele; readonly analyse: AnalyseEtages } | null = null;
  /** Contour en plan (enveloppe convexe) et altitudes de chaque groupe affiché, sans les ouvrages en voile. */
  private boitesEclate = new Map<string, EnveloppeEtage>();
  private glisseEclate: ReadonlyMap<string, Vec3> = new Map();
  /** Place de chaque groupe dans le modèle affiché, hors glisser en cours. */
  private decalagesEclate: ReadonlyMap<string, Vec3> = new Map();
  /** Réglages à remettre après un export rassemblé. */
  private eclatSuspendu: { vue: VueEtagesEclates | null } | null = null;
  private readonly groupeTraceEclate = new THREE.Group();
  private geometrieComplete: GeometrieVisible | null = null;
  /** Objets affichés face à la caméra, dernière surcouche reçue (refaite quand ils se posent) et attente du repos. */
  private pivots: Pivot[] = [];
  private surcouche3D: [VueOutil | null, readonly string[]] = [null, []];
  private minuterieFaceCamera = 0;
  private appuiEclate: Point2 | null = null;
  private ecouteurRendu: (() => void) | null = null;
  private cleSelection = "";
  private readonly sol: THREE.Mesh;
  private readonly solNu = new THREE.MeshBasicMaterial({ color: COULEUR_SOL, depthWrite: false });
  private readonly solOmbre = materiauSolOmbre(COULEUR_SOL);
  /** Sous l'horizon, aucune ombre ne se porte au sol. */
  private soleilLeve = false;
  private readonly soleil: THREE.DirectionalLight;
  private options: OptionsAffichage = OPTIONS_AFFICHAGE_DEFAUT;
  private apparenceProfil: ReturnType<typeof apparenceProfilPlanche> = null;
  private profilSuspendu = false;
  /** (Cas 2, lot 1) Précision d'affichage (préférence de l'appareil) et séparateur décimal des cotes. */
  private precisionCotes = 2;
  private separateurCotes: "." | "," = ",";
  private zeroCotes: ZeroProjet | undefined;
  /** Échelle (m par pixel) à laquelle les annotations ont été construites : extrémités et cotes courtes en dépendent. */
  private pasAnnotations = 0;
  private visiteActive = false;
  private projectionParallele = false;
  private fovPerspective = CHAMP_DE_VISION_INITIAL;
  private readonly lanceur = new THREE.Raycaster();
  private readonly demiAxes: { ligne: THREE.Line; direction: THREE.Vector3 }[] = [];
  private facesRecto: THREE.Mesh | null = null;
  private facesVerso: THREE.Mesh | null = null;
  /** (F12, lot 5a) Faces texturées, un maillage par texture (recto) et un verso commun ; visées comme les autres faces. */
  private facesTexturees: THREE.Mesh[] = [];
  /**
   * Textures des matières, gardées par empreinte d'une mise à jour à l'autre : l'image chargée (copie de la Planche ou
   * source servie, `cle`), la source demandée et les matériaux qui attendent l'image (F12, lot 5c).
   */
  private texturesMatieres = new Map<string, EntreeTextureMatiere>();
  /** (F12, lot 5c) Réévaluation de la résolution des textures servies après un mouvement de caméra (attente de fin de geste). */
  private minuterieResolution = 0;
  /** Trajet en cours vers une scène rappelée (`transition-camera.ts`) ; la caméra de travail est déjà à l'arrivée. */
  private transition: { readonly depart: PoseCamera; affichee: PoseCamera; debut: number | null } | null = null;
  private imagesTransition = 0;
  private geometrie: GeometrieVisible = { aretes: [], faces: [], centres: [] };
  private largeur = 1;
  private hauteur = 1;
  private demande = 0;
  private inference: Inference | null = null;
  private presque: Presque | null = null;
  private dernierEcran: Point2 | null = null;
  private pointeurs = new Map<number, Point2>();
  private geste: Geste | null = null;
  private dernierClic: { t: number; p: Point2; nombre: 1 | 2 | 3 } | null = null;
  private readonly observateur: ResizeObserver | null;

  constructor(private readonly hote: HTMLElement, private readonly rappels: RappelsVuePlanche) {
    this.canvas = document.createElement("canvas");
    this.canvas.className = "planche-canevas";
    this.canvas.setAttribute("aria-hidden", "true");
    this.surcouche = document.createElement("div");
    this.surcouche.className = "planche-surcouche";
    this.surcouche.setAttribute("aria-hidden", "true");
    this.marqueur = document.createElement("div");
    this.marqueur.className = "planche-marqueur";
    this.echelleDom = document.createElement("div");
    this.echelleDom.className = "planche-l8-echelle";
    this.echelleDom.setAttribute("data-planche-echelle-graphique", "");
    this.echelleDom.style.display = "none";
    this.infobulle = document.createElement("div");
    this.infobulle.className = "planche-infobulle";
    this.cadre = document.createElement("div");
    this.cadre.className = "planche-cadre";
    const SVG = "http://www.w3.org/2000/svg";
    this.contourSvg = document.createElementNS(SVG, "svg");
    this.contourSvg.setAttribute("class", "planche-contour");
    this.contourLigne = document.createElementNS(SVG, "polyline");
    this.contourDepart = document.createElementNS(SVG, "rect");
    this.contourDepart.setAttribute("width", "8");
    this.contourDepart.setAttribute("height", "8");
    this.contourSvg.append(this.contourLigne, this.contourDepart);
    this.etiquettesDom = document.createElement("div");
    this.etiquettesDom.className = "planche-etiquettes";
    this.traitsNiveaux = document.createElementNS(SVG, "svg");
    this.traitsNiveaux.setAttribute("class", "planche-niveaux-traits");
    this.traitsNiveaux.append(document.createElementNS(SVG, "path"), document.createElementNS(SVG, "path"));
    this.etiquettesDom.append(this.traitsNiveaux);
    this.boutonNiveaux = document.createElement("button");
    this.boutonNiveaux.type = "button";
    this.boutonNiveaux.className = "planche-etiquette planche-niveaux-pile";
    this.boutonNiveaux.hidden = true;
    this.boutonNiveaux.addEventListener("click", () => this.ouvrirNiveaux(this.niveauxOuverts === null));
    this.boutonNiveaux.addEventListener("keydown", (e) => {
      // Hors de la surcouche, muette pour un lecteur d'écran : le clavier du bouton ne commande pas la Planche.
      if (e.key === "Escape" && this.niveauxOuverts) this.ouvrirNiveaux(false);
      else if (e.key !== "Enter" && e.key !== " ") return;
      e.stopPropagation();
    });
    // Chantier Axes (AX-3) : triade d'orientation, étiquetée (X, Y, Z), sans capter le pointeur ; hors de l'image exportée
    // sauf sur option.
    this.triadeSvg = document.createElementNS(SVG, "svg");
    this.triadeSvg.setAttribute("class", "planche-triade");
    this.triadeSvg.setAttribute("width", String(TAILLE_TRIADE));
    this.triadeSvg.setAttribute("height", String(TAILLE_TRIADE));
    this.triadeSvg.setAttribute("viewBox", `${-TAILLE_TRIADE / 2} ${-TAILLE_TRIADE / 2} ${TAILLE_TRIADE} ${TAILLE_TRIADE}`);
    this.triadeSvg.setAttribute("data-planche-triade", "");
    this.loupeCanvas = document.createElement("canvas");
    this.loupeCanvas.className = "planche-loupe";
    this.loupeCanvas.width = TAILLE_LOUPE;
    this.loupeCanvas.height = TAILLE_LOUPE;
    this.loupeCanvas.setAttribute("data-planche-loupe", "");
    // Posée dans la surcouche seulement pendant qu'elle sert (un seul canevas dans la vue le reste du temps).
    this.surcouche.append(this.contourSvg, this.marqueur, this.infobulle, this.cadre, this.etiquettesDom, this.triadeSvg, this.echelleDom);
    // WebGL2 (three.js ≥ r163 n'a plus de repli WebGL1) : une erreur ici est remontée à l'interface.
    this.moteur = creerMoteurWebGl2(this.canvas, { antialias: true });
    ordonnerZones(this.moteur);
    hote.append(this.canvas, this.surcouche, this.boutonNiveaux);
    this.moteur.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));

    this.scene.background = new THREE.Color(COULEUR_FOND);
    this.scene.add(new THREE.HemisphereLight("#ffffff", "#9aa0a8", 3.4));
    this.soleil = new THREE.DirectionalLight("#ffffff", 1.2);
    this.soleil.position.set(-30, -50, 80);
    this.soleil.castShadow = false;
    this.soleil.shadow.mapSize.set(2048, 2048);
    this.soleil.shadow.camera.near = 1;
    this.soleil.shadow.camera.far = 400;
    this.soleil.shadow.camera.left = this.soleil.shadow.camera.bottom = -60;
    this.soleil.shadow.camera.right = this.soleil.shadow.camera.top = 60;
    this.scene.add(this.soleil, this.soleil.target);
    // Lumière verticale : seules les faces tournées vers le haut la reçoivent, elles sortent blanches ; les faces latérales gardent leur ombrage.
    const lumiereDessus = new THREE.DirectionalLight("#ffffff", 1.2);
    lumiereDessus.position.set(0, 0, 1);
    this.scene.add(lumiereDessus);
    this.moteur.shadowMap.enabled = false;
    this.moteur.shadowMap.type = THREE.PCFSoftShadowMap;
    // Sol neutre : sous les faces posées à z = 0 (dessiné d'abord, sans écrire la profondeur).
    this.sol = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), this.solNu);
    this.sol.renderOrder = -1;
    this.groupeAxes = this.axes();
    this.scene.add(this.groupeTraceEclate);
    this.scene.add(this.sol, this.groupeAxes, this.groupeModele, this.groupeAnnotations, this.groupeCoupe, this.groupeEnveloppe, this.groupeDiagrammeSolaire, this.groupeAnalyse, this.groupeZonesThermiques, this.groupeReferences, this.groupeNuage, this.groupeDifferences, this.groupePropositions, this.groupeConge, this.groupeMetreClasse, this.groupeCalepinage, this.groupeCalage, this.groupeReseaux, this.groupeSolide, this.groupeTerrain, this.groupeSelection, this.groupeApercu, this.groupeApercuEscalier, this.groupeBaieMontree, this.groupeParticipants, this.groupeReservations, this.groupePlanDeVol, this.groupePanneau, this.groupeBoucleFaces, this.groupeJeuxVoisins, this.groupeNomenclature);

    this.camera.up.set(0, 0, 1);
    this.camera.position.set(9, -12, 7);
    this.camera.lookAt(this.cible);

    this.canvas.addEventListener("pointerdown", this.surAppui);
    this.canvas.addEventListener("pointermove", this.surMouvement);
    this.canvas.addEventListener("pointerup", this.surRelache);
    this.canvas.addEventListener("pointercancel", this.surAnnulation);
    this.canvas.addEventListener("lostpointercapture", this.surPerte);
    this.canvas.addEventListener("pointerleave", this.surSortie);
    this.canvas.addEventListener("wheel", this.surMolette, { passive: false });
    this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    this.observateur = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => this.redimensionner()) : null;
    this.observateur?.observe(hote);
    this.redimensionner();
  }

  /** Image PNG de la vue (menu principal, lot 7) : rendu puis lecture immédiate du tampon. */
  /**
   * Image PNG de la vue. La triade d'orientation est une aide à l'édition : absente de l'image, sauf si la préférence
   * « inclure dans l'image exportée » est cochée (chantier Axes, AX-3) — elle est alors dessinée au même endroit.
   */
  capture(): Promise<Blob | null> {
    const { prefs } = this.triade;
    // Rendu synchrone juste avant la lecture : le tampon WebGL (sans preserveDrawingBuffer) est vidé après chaque image
    // présentée ; un rendu différé à l'image suivante donnait une image entièrement transparente.
    this.camera.updateMatrixWorld();
    this.peindre();
    const avecTriade = prefs.visible && prefs.export;
    if (!avecTriade && !(this.modeleSource && mentionsTerrainSite(this.modeleSource).length)) return new Promise((resolve) => this.canvas.toBlob((b) => resolve(b), "image/png"));
    const c = document.createElement("canvas");
    c.width = this.canvas.width;
    c.height = this.canvas.height;
    const g = c.getContext("2d");
    if (!g) return new Promise((resolve) => this.canvas.toBlob((b) => resolve(b), "image/png"));
    g.drawImage(this.canvas, 0, 0);
    if (!avecTriade) {
      this.ecrireMentionsRelief(g);
      return new Promise((resolve) => c.toBlob((b) => resolve(b), "image/png"));
    }
    const k = this.canvas.width / this.largeur;
    const p = placerTriade(prefs.coin, this.largeur, this.hauteur, RESERVES_TRIADE);
    g.save();
    g.scale(k, k);
    g.translate(p.x + TAILLE_TRIADE / 2, p.y + TAILLE_TRIADE / 2);
    g.font = "bold 12px sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (const s of this.segmentsTriade()) {
      g.strokeStyle = g.fillStyle = COULEURS_TRIADE[s.axe];
      g.lineWidth = 1.5;
      g.setLineDash([2, 3]);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(s.negatif.x, s.negatif.y);
      g.stroke();
      g.setLineDash([]);
      g.lineWidth = 2.5;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(s.fin.x, s.fin.y);
      g.stroke();
      g.fillText(s.axe.toUpperCase(), s.etiquette.x, s.etiquette.y);
    }
    g.restore();
    this.ecrireMentionsRelief(g);
    return new Promise((resolve) => c.toBlob((b) => resolve(b), "image/png"));
  }

  /** Crédits du relief en haut de l'image (le bas peut recevoir la date et l'heure) ; pas sur une vignette de la liste. */
  private ecrireMentionsRelief(g: CanvasRenderingContext2D): void {
    const { width: largeur } = g.canvas;
    const mentions = this.modeleSource ? mentionsTerrainSite(this.modeleSource) : [];
    if (!mentions.length || largeur <= LARGEUR_VIGNETTE_MAX) return;
    const taille = Math.max(9, Math.round(largeur * 0.007));
    g.save();
    g.font = `400 ${taille}px system-ui, sans-serif`;
    const signes = Math.max(20, Math.floor((largeur - 2 * taille) / (g.measureText("n").width || taille / 2)));
    const lignes = mentions.flatMap((c) => replierMention(creditAffiche(c), signes));
    g.fillStyle = "rgba(255,255,255,.85)";
    g.fillRect(0, 0, largeur, (lignes.length * 1.35 + 0.6) * taille);
    g.fillStyle = "#173b43";
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    lignes.forEach((t, i) => g.fillText(t, taille, (1.3 + i * 1.35) * taille, largeur - 2 * taille));
    g.restore();
  }

  /**
   * Cas 2, lot 6 (n° 53) : cadre de l'image à `largeur` × `hauteur` pixels — même proportion, centré et inscrit dans la
   * vue (pixels CSS de la vue). C'est exactement la partie de la vue écrite par `captureDefinition`.
   */
  cadreImage(largeur: number, hauteur: number): { readonly x: number; readonly y: number; readonly l: number; readonly h: number } {
    const k = Math.min(this.largeur / largeur, this.hauteur / hauteur);
    const l = largeur * k;
    const h = hauteur * k;
    return { x: (this.largeur - l) / 2, y: (this.hauteur - h) / 2, l, h };
  }

  /**
   * Image de la vue à une définition choisie (n° 53) : le cadre est rendu par décalage de vue (`setViewOffset`) dans une
   * cible hors écran de `largeur` × `hauteur` pixels, puis relu ; fond transparent en option (alpha gardé), sinon PNG opaque. La vue à
   * l'écran n'est pas touchée. `null` si le navigateur refuse une cible de cette taille.
   */
  /** Taille de la vue à l'écran (pixels CSS) : image « à la taille de la vue » (F17, série d'images). */
  tailleVue(): { largeur: number; hauteur: number } {
    return { largeur: Math.round(this.largeur), hauteur: Math.round(this.hauteur) };
  }

  /** Capture une scène de la liste sans la rappeler dans l'historique ni changer la vue après la lecture GPU. */
  capturerImageScene(scene: Scene, modele: Modele, largeur: number, hauteur: number, transparent: boolean, decalage: number|null|string): Promise<Blob|null> {
    const camera=this.etatCamera(), options=this.lireOptions(), far=this.camera.far, poche=this.denominateurPoche;
    // Une scène se photographie rassemblée : l'éclatement est un état de la vue courante, jamais d'une scène.
    const avant=this.modeleSource, eclate=this.eclate, glisse=this.glisseEclate;
    this.eclate=null;
    const reprendreProfil=this.suspendreProfilRendu(), trajet=this.transition;
    try {
      this.appliquerScene(scene);
      this.poserEchellePoche(scene.projection==="parallele"?scene.echelle:undefined);
      if(scene.projection==="parallele"&&scene.echelle)this.poserEchelleNominale(scene.echelle);
      const style=scene.etat?.style as OptionsAffichage["modeFace"]|undefined;
      this.poserOptions({...(scene.ombres!==undefined?{ombres:scene.ombres}:{}),
        ...(scene.soleil?{jour:scene.soleil.jour,heure:scene.soleil.heure,annee:scene.soleil.annee??options.annee,
          // Un motif (table absente, heure sautée ou répétée) : aucun soleil placé, donc aucune ombre.
          decalage:typeof decalage==="number"?decalage:null,heureLegaleIndisponible:typeof decalage==="string"}:{}),
        ...(style?{modeFace:style}:{})});
      this.majModele(scene.etat?appliquerEtatScene(modele,scene.etat):modele);
      // captureDefinition rend la toile lue immédiatement ; seul l'encodage du Blob est asynchrone.
      return this.captureDefinition(largeur,hauteur,transparent);
    } finally {
      this.eclate=eclate;
      reprendreProfil();
      this.appliquerScene(camera);
      this.transition=trajet;
      this.camera.far=far;
      this.camera.updateProjectionMatrix();
      this.poserEchellePoche(poche);
      this.poserOptions({...options,heureLegaleIndisponible:options.heureLegaleIndisponible??false});
      if(avant)this.majModele(avant);
      // Un étage en cours de glisser reste sous le doigt.
      if(eclate&&glisse.size)this.glisserEtages(glisse);
    }
  }

  /** Capture orthographique dans le cadre papier F10.5, sans déplacer la caméra de l’éditeur.
   * Les aides et annotations ne sont pas des façades. La scène native est rendue puis ses états sont restitués
   * avant même d’encoder le PNG. Cette méthode ne choisit ni n'invente les passes métier.
   */
  async capturerFacadeOrthographique(axe: Vec3, cadre: CadrageFacadeCommune, boite: { min: Vec3; max: Vec3 }): Promise<Blob | null> {
    if (![axe.x, axe.y, axe.z, cadre.largeur, cadre.hauteur, cadre.centreX, cadre.centreY,
      boite.min.x, boite.min.y, boite.min.z, boite.max.x, boite.max.y, boite.max.z].every(Number.isFinite) ||
      Math.hypot(axe.x, axe.y) < 1e-9 || Math.abs(axe.z) > 1e-9 || cadre.largeur <= 0 || cadre.hauteur <= 0) return null;
    // Façade d'une feuille : dessinée sur le modèle réel, jamais sur les étages éclatés de l'écran.
    const eclate = this.eclate;
    if (eclate && this.modeleSource) {
      this.eclate = null;
      this.majModele(this.modeleSource);
      try {
        return await this.capturerFacadeOrthographique(axe, cadre, boite);
      } finally {
        this.eclate = eclate;
        this.majModele(this.modeleSource);
      }
    }
    const max = Math.min(this.moteur.capabilities.maxTextureSize, 1600);
    const pixelsParMetre = max / Math.max(cadre.largeur, cadre.hauteur);
    const largeur = Math.max(1, Math.round(cadre.largeur * pixelsParMetre));
    const hauteur = Math.max(1, Math.round(cadre.hauteur * pixelsParMetre));
    const repere = repereVue({ direction: axe, haut: { x: 0, y: 0, z: 1 } });
    const centre = v3(boite.min).add(v3(boite.max)).multiplyScalar(0.5);
    const profondeur = v3(boite.max).sub(v3(boite.min)).length();
    if (!Number.isFinite(profondeur)) return null;
    const cible = v3(repere.x).multiplyScalar(cadre.centreX).addScaledVector(v3(repere.y), cadre.centreY)
      .addScaledVector(v3(repere.z), centre.dot(v3(repere.z)));
    const d = Math.max(1, profondeur * 2);
    const camera = new THREE.OrthographicCamera(-cadre.largeur / 2, cadre.largeur / 2, cadre.hauteur / 2, -cadre.hauteur / 2, 0.01, 3 * d);
    camera.up.set(0, 0, 1);
    camera.position.copy(cible).addScaledVector(v3(repere.z), -d);
    camera.lookAt(cible);
    camera.updateMatrixWorld();
    const cibleRendu = new THREE.WebGLRenderTarget(largeur, hauteur);
    cibleRendu.texture.colorSpace = THREE.SRGBColorSpace;
    const ancienneCible = this.moteur.getRenderTarget();
    const rognages = this.moteur.clippingPlanes;
    const fond = this.scene.background;
    const couleur = this.moteur.getClearColor(new THREE.Color());
    const alpha = this.moteur.getClearAlpha();
    const lum = this.soleil.position.clone();
    const cibleLum = this.soleil.target.position.clone();
    const visibilite = this.scene.children.map((o) => [o, o.visible] as const);
    const px = new Uint8Array(largeur * hauteur * 4);
    try {
      this.moteur.clippingPlanes = [];
      this.scene.background = null;
      for (const [o] of visibilite) if (!(o instanceof THREE.Light) && o !== this.groupeModele) o.visible = false;
      if (!this.options.ombres) {
        this.soleil.position.copy(camera.position);
        this.soleil.target.position.copy(cible);
        this.soleil.target.updateMatrixWorld();
      }
      this.moteur.setRenderTarget(cibleRendu);
      this.moteur.setClearColor(0x000000, 0);
      this.moteur.clear();
      this.peindre(camera);
      this.moteur.readRenderTargetPixels(cibleRendu, 0, 0, largeur, hauteur, px);
    } catch { return null; }
    finally {
      for (const [o, visible] of visibilite) o.visible = visible;
      this.soleil.position.copy(lum);
      this.soleil.target.position.copy(cibleLum);
      this.soleil.target.updateMatrixWorld();
      this.scene.background = fond;
      this.moteur.clippingPlanes = rognages;
      this.moteur.setRenderTarget(ancienneCible);
      this.moteur.setClearColor(couleur, alpha);
      cibleRendu.dispose();
    }
    const c = document.createElement("canvas");
    c.width = largeur;
    c.height = hauteur;
    const g = c.getContext("2d");
    if (!g) return null;
    const image = g.createImageData(largeur, hauteur);
    const ligne = largeur * 4;
    for (let y = 0; y < hauteur; y++) image.data.set(px.subarray((hauteur - 1 - y) * ligne, (hauteur - y) * ligne), y * ligne);
    g.putImageData(image, 0, 0);
    return new Promise((resolve) => c.toBlob((b) => resolve(b), "image/png"));
  }

  async captureDefinition(largeur: number, hauteur: number, transparent: boolean): Promise<Blob | null> {
    const max = this.moteur.capabilities.maxTextureSize;
    if (!(largeur > 0 && hauteur > 0) || largeur > max || hauteur > max) return null;
    const cadre = this.cadreImage(largeur, hauteur);
    const cible = new THREE.WebGLRenderTarget(largeur, hauteur);
    cible.texture.colorSpace = THREE.SRGBColorSpace;
    const fond = this.scene.background;
    const couleur = this.moteur.getClearColor(new THREE.Color());
    const alpha = this.moteur.getClearAlpha();
    const px = new Uint8Array(largeur * hauteur * 4);
    try {
      if (transparent) this.scene.background = null;
      this.camera.setViewOffset(this.largeur, this.hauteur, cadre.x, cadre.y, cadre.l, cadre.h);
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld();
      this.eclairerDepuisCamera();
      this.moteur.setRenderTarget(cible);
      this.moteur.setClearColor(0x000000, 0);
      this.moteur.clear();
      this.peindre();
      this.moteur.readRenderTargetPixels(cible, 0, 0, largeur, hauteur, px);
    } catch {
      return null;
    } finally {
      this.scene.background = fond;
      this.camera.clearViewOffset();
      this.camera.updateProjectionMatrix();
      this.moteur.setRenderTarget(null);
      this.moteur.setClearColor(couleur, alpha);
      cible.dispose();
      this.rendre();
    }
    const c = document.createElement("canvas");
    c.width = largeur;
    c.height = hauteur;
    // Fond opaque : toile sans canal alpha, l'image est écrite en PNG sans transparence.
    const g = c.getContext("2d", { alpha: transparent });
    if (!g) return null;
    // WebGL lit de bas en haut : les lignes sont retournées.
    const image = g.createImageData(largeur, hauteur);
    const ligne = largeur * 4;
    for (let y = 0; y < hauteur; y++) image.data.set(px.subarray((hauteur - 1 - y) * ligne, (hauteur - y) * ligne), y * ligne);
    if (!transparent) for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255;
    g.putImageData(image, 0, 0);
    this.ecrireMentionsRelief(g);
    return new Promise((resolve) => c.toBlob((b) => resolve(b), "image/png"));
  }

  /**
   * (Cas 2, lot 7, n° 48) Surligne les différences entre deux états : arêtes des objets ajoutés (vert) et modifiés (ocre)
   * de l'état affiché, arêtes des objets supprimés (rouge, pointillé) de l'état de départ. `null` efface le surlignage.
   */
  poserDifferences(d: { readonly ajoutes: readonly (readonly [Vec3, Vec3])[]; readonly modifies: readonly (readonly [Vec3, Vec3])[]; readonly supprimes: readonly (readonly [Vec3, Vec3])[] } | null): void {
    vider(this.groupeDifferences);
    if (d) {
      const lignes = (segs: readonly (readonly [Vec3, Vec3])[], couleur: string, pointille: boolean) => {
        if (!segs.length) return;
        const geo = new THREE.BufferGeometry().setFromPoints(segs.flatMap(([a, b]) => [new THREE.Vector3(a.x, a.y, a.z), new THREE.Vector3(b.x, b.y, b.z)]));
        const l = new THREE.LineSegments(geo, pointille ? new THREE.LineDashedMaterial({ color: couleur, dashSize: 0.15, gapSize: 0.1, depthTest: false }) : new THREE.LineBasicMaterial({ color: couleur, depthTest: false }));
        if (pointille) l.computeLineDistances();
        l.renderOrder = 4;
        l.name = couleur;
        this.groupeDifferences.add(l);
      };
      lignes(d.ajoutes, COULEUR_DIFF_AJOUTE, false);
      lignes(d.modifies, COULEUR_DIFF_MODIFIE, false);
      lignes(d.supprimes, COULEUR_DIFF_SUPPRIME, true);
    }
    this.rendre();
  }

  /**
   * (Cas 4, lot C1, suite point 5b : D4-F23-036) Propositions de murs relevées sur un plan scanné, dessinées par leur
   * contour sur le fond : acceptées (vert), en cours (orange, baies en pointillé), à venir (gris pointillé). `null` efface.
   */
  poserPropositionsMurs(d: { readonly acceptees: readonly (readonly Vec3[])[]; readonly courante: readonly (readonly Vec3[])[]; readonly baies: readonly (readonly Vec3[])[]; readonly aVenir: readonly (readonly Vec3[])[] } | null): void {
    vider(this.groupePropositions);
    if (d) {
      const contours = (liste: readonly (readonly Vec3[])[], couleur: string, pointille: boolean, nom: string) => {
        if (!liste.length) return;
        const pts = liste.flatMap((c) => c.flatMap((a, i) => {
          const b = c[(i + 1) % c.length]!;
          return [new THREE.Vector3(a.x, a.y, a.z), new THREE.Vector3(b.x, b.y, b.z)];
        }));
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        const l = new THREE.LineSegments(geo, pointille ? new THREE.LineDashedMaterial({ color: couleur, dashSize: 0.1, gapSize: 0.08, depthTest: false }) : new THREE.LineBasicMaterial({ color: couleur, depthTest: false }));
        if (pointille) l.computeLineDistances();
        l.renderOrder = 4;
        l.name = nom;
        this.groupePropositions.add(l);
      };
      contours(d.aVenir, "#8a8a8a", true, "a-venir");
      contours(d.acceptees, COULEUR_DIFF_AJOUTE, false, "acceptees");
      contours(d.courante, "#e8590c", false, "courante");
      contours(d.baies, "#e8590c", true, "baies");
    }
    this.rendre();
  }

  private textureImageVariation: { canvas: HTMLCanvasElement; texture: THREE.CanvasTexture } | null = null;

  /** F11.7 : projections et volume déplacé temporaires ; l’overlay n’entre pas dans le picking. */
  poserJeuxVoisins(affiche: JeuxVoisinsAffiches | null): void {
    this.jeuxVoisins = affiche;
    vider(this.groupeJeuxVoisins);
    if (affiche) {
      const dessiner = (segs: readonly {a: Vec3;b: Vec3}[], futur:boolean) => {
        if(!segs.length)return;
        const pts = segs.flatMap(({a,b})=>[new THREE.Vector3(a.x,a.y,a.z),new THREE.Vector3(b.x,b.y,b.z)]);
        const g = new THREE.BufferGeometry().setFromPoints(pts);
        const m = futur ? new THREE.LineDashedMaterial({color:COULEUR_DIFF_AJOUTE,depthTest:false,dashSize:.12,gapSize:.08})
          : new THREE.LineBasicMaterial({color:COULEUR_DIFF_MODIFIE,depthTest:false});
        const l = new THREE.LineSegments(g,m);
        if(futur)l.computeLineDistances();
        l.renderOrder=6;
        this.groupeJeuxVoisins.add(l);
      };
      dessiner(affiche.mesures,false);
      dessiner(affiche.cadre,true);
    }
    this.rendre();
  }

  private placerJeuxVoisins():void {
    const j = this.jeuxVoisins;
    if(!j)return;
    const labelPositions: {x:number;y:number}[] = [];
    for (const m of j.mesures) {
      const el = j.racine.querySelector<HTMLElement>(`[data-planche-jeu-direction="${m.direction}"]`);
      if(!el)continue;
      const p=this.versEcran(m.a);
      const q=this.versEcran(m.b)??p;
      if(!p||!q){el.style.visibility="hidden";continue;}
      const d=this.versEcran({x:m.a.x+m.sens.x,y:m.a.y+m.sens.y,z:m.a.z+m.sens.z});
      const dx=d?d.x-p.x:0, dy=d?d.y-p.y:0, L=Math.hypot(dx,dy);
      const s=m.direction[1]==="+"?1:-1;
      const extra=Math.max(25,Math.min(56,56-Math.hypot(q.x-p.x,q.y-p.y)/2));
      let x=(p.x+q.x)/2+extra*(L>1?dx/L:m.direction[0]==="x"?s:0);
      let y=(p.y+q.y)/2+extra*(L>1?dy/L:m.direction[0]==="x"?0:-s);
      const borneX=(v:number)=>Math.max(57,Math.min(this.largeur-57,v));
      const borneY=(v:number)=>Math.max(18,Math.min(this.hauteur-18,v));
      x=borneX(x);y=borneY(y);
      for(let k=1;k<=6&&labelPositions.some(a=>Math.abs(a.x-x)<106&&Math.abs(a.y-y)<25);k++) y=borneY(y+(y>this.hauteur/2?-1:1)*28);
      labelPositions.push({x,y});
      Object.assign(el.style,{left:`${x}px`,top:`${y}px`,visibility:"visible"});
    }
  }

  /** F05.6 : contour projeté sans modifier la sélection ni l'historique. */
  poserApercuBoucle(contours: readonly (readonly Vec3[])[]): void {
    vider(this.groupeBoucleFaces);
    if (contours.length) {
      const points = contours.flatMap(c => c.flatMap((a, i) => {
        const b = c[(i + 1) % c.length]!;
        return [new THREE.Vector3(a.x,a.y,a.z),new THREE.Vector3(b.x,b.y,b.z)];
      }));
      const vue = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points),
        new THREE.LineBasicMaterial({ color: COULEUR_DIFF_AJOUTE, depthTest: false }));
      vue.renderOrder = 5;
      this.groupeBoucleFaces.add(vue);
    }
    this.rendre();
  }

  /**
   * (Cas 4, lot C1, suite point 6) Aperçu du congé ou du chanfrein : lignes ouvertes en bleu (nouvelles arêtes), en rouge
   * les arêtes ou angles refusés. `null` efface.
   */
  poserApercuConge(d: { readonly bleu: readonly (readonly Vec3[])[]; readonly rouge: readonly (readonly Vec3[])[]; readonly image?: { readonly canvas: HTMLCanvasElement; readonly coins: readonly Vec3[] } } | null): void {
    vider(this.groupeConge);
    const image = d?.image;
    if (this.textureImageVariation?.canvas !== image?.canvas) {
      this.textureImageVariation?.texture.dispose();
      this.textureImageVariation = null;
    }
    if (image?.coins.length === 4) {
      if (!this.textureImageVariation) {
        const texture = new THREE.CanvasTexture(image.canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        this.textureImageVariation = { canvas: image.canvas, texture };
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(image.coins.flatMap((p) => [p.x, p.y, p.z]), 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
      geo.setIndex([0, 1, 2, 0, 2, 3]);
      const plan = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        map: this.textureImageVariation.texture, side: THREE.DoubleSide, transparent: true, opacity: 0.52,
        depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      }));
      plan.name = "image-loi";
      plan.renderOrder = 3;
      this.groupeConge.add(plan);
    }
    if (d) {
      const lignes = (liste: readonly (readonly Vec3[])[], couleur: string, nom: string) => {
        const pts = liste.flatMap((c) => c.slice(1).flatMap((b, i) => {
          const a = c[i]!;
          return [new THREE.Vector3(a.x, a.y, a.z), new THREE.Vector3(b.x, b.y, b.z)];
        }));
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        const l = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: couleur, depthTest: false }));
        l.renderOrder = 4;
        l.name = nom;
        l.userData["polylignes"] = liste.length;
        this.groupeConge.add(l);
      };
      lignes(d.bleu, "#2f6fed", "bleu");
      lignes(d.rouge, "#d6336c", "rouge");
    }
    this.rendre();
  }

  /**
   * (F12, lot 4 ; maquette `f12-lot4a-apercu.png`) Aperçu du calepinage, rien n'est dans le modèle : contours des
   * éléments en bleu, point de départ en jaune, axe du motif en pointillé (repère monde). `null` efface.
   */
  poserApercuCalepinage(d: { readonly contours: readonly (readonly Vec3[])[]; readonly depart: Vec3; readonly axe: readonly [Vec3, Vec3] } | null): void {
    vider(this.groupeCalepinage);
    if (d) {
      const v = (p: Vec3) => new THREE.Vector3(p.x, p.y, p.z);
      const pts = d.contours.flatMap((c) => c.flatMap((a, i) => [v(a), v(c[(i + 1) % c.length]!)]));
      const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: "#2f6fed", depthTest: false }));
      l.renderOrder = 4;
      l.name = "elements";
      l.userData["polylignes"] = d.contours.length;
      const axe = new THREE.Line(new THREE.BufferGeometry().setFromPoints(d.axe.map(v)), new THREE.LineDashedMaterial({ color: "#1f1f1f", dashSize: 0.08, gapSize: 0.06, depthTest: false }));
      axe.computeLineDistances();
      axe.renderOrder = 5;
      axe.name = "axe";
      const depart = new THREE.Points(new THREE.BufferGeometry().setFromPoints([v(d.depart)]), new THREE.PointsMaterial({ color: "#f2c200", size: 12, sizeAttenuation: false, depthTest: false }));
      depart.renderOrder = 6;
      depart.name = "depart";
      this.groupeCalepinage.add(l, axe, depart);
    }
    this.rendre();
  }

  /**
   * (F12, lot 5b ; maquette f12-lot5c-caler.png) Poignées de « Caler la texture » (rouge déplace, verte tourne, bleue
   * étire la taille du motif) et cadre pointillé d'un motif, en coordonnées monde. `null` efface.
   */
  poserApercuCalage(d: { readonly deplacer: Vec3; readonly tourner: Vec3; readonly etirer: Vec3; readonly cadre: readonly Vec3[] } | null): void {
    vider(this.groupeCalage);
    if (d) {
      const v = (p: Vec3) => new THREE.Vector3(p.x, p.y, p.z);
      const cadre = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(d.cadre.map(v)), new THREE.LineDashedMaterial({ color: "#1f1f1f", dashSize: 0.05, gapSize: 0.04, depthTest: false }));
      cadre.computeLineDistances();
      cadre.renderOrder = 5;
      cadre.name = "cadre";
      this.groupeCalage.add(cadre);
      for (const [nom, p, couleur] of [["deplacer", d.deplacer, COULEURS_POIGNEES_CALAGE.deplacer], ["tourner", d.tourner, COULEURS_POIGNEES_CALAGE.tourner], ["etirer", d.etirer, COULEURS_POIGNEES_CALAGE.etirer]] as const) {
        const pt = new THREE.Points(new THREE.BufferGeometry().setFromPoints([v(p)]), new THREE.PointsMaterial({ color: couleur, size: 14, sizeAttenuation: false, depthTest: false }));
        pt.renderOrder = 6;
        pt.name = nom;
        this.groupeCalage.add(pt);
      }
    }
    this.rendre();
  }

  /** Poignées de calage montrées (recette) : leurs noms, vide sans barre. */
  poigneesCalageAffichees(): readonly string[] {
    return this.groupeCalage.children.filter((x) => x instanceof THREE.Points).map((x) => x.name);
  }

  /** Nombre de contours d'éléments de l'aperçu du calepinage (recette) ; `null` sans aperçu. */
  apercuCalepinageAffiche(): number | null {
    const l = this.groupeCalepinage.children.find((x) => x.name === "elements");
    return l ? Number(l.userData["polylignes"] ?? 0) : null;
  }

  /**
   * (F21, lot 1 ; maquettes `f21-lot1a-poser-appareil.png`, `f21-lot1b-trame-luminaires.png`) Symboles des appareils
   * posés (trait sombre, repère à côté) et aperçu de la trame de luminaires (bleu, rien n'est posé). Les symboles sont
   * dérivés du modèle par `symboleAppareil` ; la vue ne calcule rien. `null` efface.
   */
  poserReseaux(d: { readonly appareils: readonly { readonly id: string; readonly repere: string; readonly lignes: readonly (readonly Vec3[])[]; readonly point: Vec3 }[]; readonly trame: readonly (readonly Vec3[])[]; /** (Lot 2) Chemins des câbles posés : le câble choisi en bleu, les autres en gris. */ readonly cables?: readonly { readonly chemin: readonly Vec3[]; readonly choisi: boolean }[] } | null): void {
    vider(this.groupeReseaux);
    for (const e of this.etiquettesReseaux) e.el.remove();
    this.etiquettesReseaux = [];
    if (d) {
      const lignes = (liste: readonly (readonly Vec3[])[], couleur: string, nom: string, profondeur: boolean) => {
        const pts = liste.flatMap((c) => c.slice(1).flatMap((b, i) => {
          const a = c[i]!;
          return [new THREE.Vector3(a.x, a.y, a.z), new THREE.Vector3(b.x, b.y, b.z)];
        }));
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        const l = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: couleur, depthTest: profondeur }));
        l.renderOrder = 4;
        l.name = nom;
        l.userData["polylignes"] = liste.length;
        this.groupeReseaux.add(l);
      };
      lignes(d.appareils.flatMap((a) => a.lignes), "#1f1f1f", "appareils", true);
      lignes(d.trame, "#2f6fed", "trame", false);
      const cables = d.cables ?? [];
      if (cables.some((c) => !c.choisi)) lignes(cables.filter((c) => !c.choisi).map((c) => c.chemin), "#7c8b86", "cables", true);
      if (cables.some((c) => c.choisi)) lignes(cables.filter((c) => c.choisi).map((c) => c.chemin), "#2f6fed", "cable-choisi", false);
      for (const a of d.appareils) {
        const el = document.createElement("div");
        el.className = "planche-etiquette planche-reseaux-repere";
        el.dataset["plancheReseauxRepere"] = a.id;
        el.textContent = a.repere;
        this.etiquettesDom.append(el);
        this.etiquettesReseaux.push({ el, point: a.point });
      }
    }
    this.placerEtiquettes();
    this.rendre();
  }

  /** Nombre de polylignes dessinées pour les réseaux : « appareils », « trame », « cables » et « cable-choisi » (recette). */
  reseauxAffiches(): Readonly<Record<string, number>> {
    const r: Record<string, number> = {};
    for (const x of this.groupeReseaux.children) r[x.name] = Number(x.userData["polylignes"] ?? 0);
    return r;
  }

  /** Nombre de lignes de l'aperçu du congé, par couleur (recette). */
  apercuCongeAffiche(): Readonly<Record<string, number>> {
    const r: Record<string, number> = {};
    for (const x of this.groupeConge.children) r[x.name] = Number(x.userData["polylignes"] ?? 0);
    return r;
  }

  /** Nombre de contours de propositions dessinés par genre (recette). */
  propositionsMursAffichees(): Readonly<Record<string, number>> {
    const r: Record<string, number> = {};
    for (const x of this.groupePropositions.children) r[x.name] = ((x as THREE.LineSegments).geometry.getAttribute("position")?.count ?? 0) / 8;
    return r;
  }

  /** Nombre de segments surlignés par genre (recette). */
  differencesAffichees(): { readonly ajoutes: number; readonly modifies: number; readonly supprimes: number } {
    const n = (c: string) => {
      const l = this.groupeDifferences.children.find((x) => x.name === c) as THREE.LineSegments | undefined;
      return l ? (l.geometry.getAttribute("position")?.count ?? 0) / 2 : 0;
    };
    return { ajoutes: n(COULEUR_DIFF_AJOUTE), modifies: n(COULEUR_DIFF_MODIFIE), supprimes: n(COULEUR_DIFF_SUPPRIME) };
  }

  /** (F06, lot 3) Surligne les arêtes en défaut d'un solide par motif (repère monde) ; `null` efface le surlignage. */
  poserDefautsSolide(d: Partial<Record<MotifSurlignageSolide, readonly (readonly [Vec3, Vec3])[]>> | null): void {
    vider(this.groupeSolide);
    if (d) {
      for (const motif of Object.keys(COULEURS_SOLIDE) as MotifSurlignageSolide[]) {
        const segs = d[motif];
        if (!segs?.length) continue;
        const geo = new THREE.BufferGeometry().setFromPoints(segs.flatMap(([a, b]) => [new THREE.Vector3(a.x, a.y, a.z), new THREE.Vector3(b.x, b.y, b.z)]));
        const pointille = motif === "isolees";
        const couleur = COULEURS_SOLIDE[motif];
        const l = new THREE.LineSegments(geo, pointille ? new THREE.LineDashedMaterial({ color: couleur, dashSize: 0.08, gapSize: 0.06, depthTest: false }) : new THREE.LineBasicMaterial({ color: couleur, depthTest: false }));
        if (pointille) l.computeLineDistances();
        l.renderOrder = 4;
        l.name = motif;
        this.groupeSolide.add(l);
      }
    }
    this.rendre();
  }

  /** Nombre de segments surlignés par motif du diagnostic de solide (recette). */
  defautsSolideAffiches(): Record<MotifSurlignageSolide, number> {
    const n = (c: string) => {
      const l = this.groupeSolide.children.find((x) => x.name === c) as THREE.LineSegments | undefined;
      return l ? (l.geometry.getAttribute("position")?.count ?? 0) / 2 : 0;
    };
    return { bords: n("bords"), proches: n("proches"), multiples: n("multiples"), isolees: n("isolees"), retournees: n("retournees") };
  }

  /** Faces exactes du seul objet proposé ; groupe transitoire hors du picking et du modèle. */
  poserApercuEscalier(faces: FacesApercuEscalier | null): void {
    if (faces === this.facesApercuEscalier) return;
    this.facesApercuEscalier = faces;
    vider(this.groupeApercuEscalier);
    if (faces?.length) {
      const polygones: FaceVisible[] = faces.map(({ exterieur, trous }, i) => ({
        id: `apercu-escalier-${i}`, exterieur, trous, normale: normaleNewell(exterieur),
      }));
      this.groupeApercuEscalier.add(this.maillageApercu(polygones));
    }
    this.rendre();
  }

  apercuEscalierAffiche(): number {
    const mesh = this.groupeApercuEscalier.children[0] as THREE.Mesh | undefined;
    return (mesh?.geometry.getAttribute("position")?.count ?? 0);
  }

  private maillageApercu(faces: readonly FaceVisible[]): THREE.Mesh {
    return new THREE.Mesh(geometrieFaces(faces), new THREE.MeshBasicMaterial({ color: "#7d98c4", transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false }));
  }

  detruire(): void {
    this.textureImageVariation?.texture.dispose();
    this.textureImageVariation = null;
    window.clearTimeout(this.minuterieResolution);
    window.clearTimeout(this.minuterieOccultation);
    window.clearTimeout(this.minuterieNiveaux);
    window.clearTimeout(this.minuterieFaceCamera);
    this.observateur?.disconnect();
    cancelAnimationFrame(this.demande);
    vider(this.groupeModele);
    vider(this.groupeSelection);
    this.jeuxVoisins = null;
    vider(this.groupeJeuxVoisins);
    vider(this.groupeBoucleFaces);
    vider(this.groupeMetreClasse);
    vider(this.groupeNomenclature);
    vider(this.groupeApercu);
    vider(this.groupeApercuEscalier);
    this.facesApercuEscalier = null;
    this.viderPoche();
    this.relief.liberer();
    this.libererLecteurVisite();
    this.moteur.dispose();
    this.canvas.remove();
    this.surcouche.remove();
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Dessin

  /** (Extension « Emplacement ») Flèche du nord vrai, posée à l'origine sur le sol : fût, pointe et lettre N. */
  private flecheNord: THREE.LineSegments | null = null;
  private majFlecheNord(): void {
    if (this.flecheNord) {
      this.scene.remove(this.flecheNord);
      this.flecheNord.geometry.dispose();
      this.flecheNord = null;
    }
    if (!this.options.flecheNord) return;
    const n = directionNord(this.options.nord);
    const e = { x: n.y, y: -n.x };
    const p = (le: number, la: number) => new THREE.Vector3(n.x * le + e.x * la, n.y * le + e.y * la, 0.01);
    // Segments : fût 0 → 5 m, pointe, puis la lettre N au-delà de la pointe.
    const pts = [p(0, 0), p(5, 0), p(5, 0), p(4.2, 0.4), p(5, 0), p(4.2, -0.4), p(5.5, -0.3), p(6.4, -0.3), p(6.4, -0.3), p(5.5, 0.3), p(5.5, 0.3), p(6.4, 0.3)];
    this.flecheNord = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: "#d9480f", depthTest: false }));
    this.flecheNord.frustumCulled = false;
    this.flecheNord.renderOrder = 5;
    this.scene.add(this.flecheNord);
  }

  private axes(): THREE.Group {
    const g = new THREE.Group();
    const axes: [Vec3, string][] = [
      [{ x: 1, y: 0, z: 0 }, COULEURS["axe-x"]],
      [{ x: 0, y: 1, z: 0 }, COULEURS["axe-y"]],
      [{ x: 0, y: 0, z: 1 }, COULEURS["axe-z"]],
    ];
    for (const [d, couleur] of axes) {
      for (const signe of [1, -1]) {
        const ligne = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), v3(d).multiplyScalar(signe)]), signe > 0 ? new THREE.LineBasicMaterial({ color: couleur }) : new THREE.LineDashedMaterial({ color: couleur, dashSize: 0.4, gapSize: 0.3 }));
        ligne.frustumCulled = false;
        this.demiAxes.push({ ligne, direction: v3(d).multiplyScalar(signe) });
        g.add(ligne);
      }
    }
    return g;
  }

  /**
   * Demi-axes bornés à la partie située devant la caméra : un segment qui passe derrière l'œil n'est pas dessiné par
   * tous les moteurs (relevé sous SwiftShader) ; les pointillés gardent un pas d'environ 8 px à l'origine.
   */
  private ajusterAxes(): void {
    const L = 1000;
    const avant = new THREE.Vector3();
    const rendue = this.cameraRendue() as THREE.PerspectiveCamera | THREE.OrthographicCamera;
    rendue.getWorldDirection(avant);
    // Plan avant proche de l'œil : 40 cm au moins ; de loin, juste après lui.
    const marge = Math.max(PROCHE_MINIMAL * 20, this.camera.near * 2);
    const profondeur0 = new THREE.Vector3().sub(this.camera.position).dot(avant);
    const pas = this.metresParPixel(new THREE.Vector3());
    for (const { ligne, direction } of this.demiAxes) {
      const k = direction.dot(avant);
      let t = profondeur0 <= marge ? 0 : k < 0 ? Math.min(L, (profondeur0 - marge) / -k) : L;
      if (!(t > 0)) t = 0;
      const pos = ligne.geometry.attributes["position"] as THREE.BufferAttribute;
      pos.setXYZ(1, direction.x * t, direction.y * t, direction.z * t);
      pos.needsUpdate = true;
      ligne.visible = t > 0;
      const m = ligne.material;
      if (m instanceof THREE.LineDashedMaterial) {
        m.dashSize = pas * 8;
        m.gapSize = pas * 5;
        ligne.computeLineDistances();
      }
    }
  }

  /**
   * (Cas 4, lot C3, étape 1) Emprise du terrain du site à charger : rectangle en tirets bleus centré sur l'origine (là où est
   * l'Emplacement), avec ses quatre coins. `null` efface.
   */
  poserEmpriseTerrain(e: { readonly largeur: number; readonly profondeur: number } | null): void {
    vider(this.groupeTerrain);
    if (e) {
      const x = e.largeur / 2;
      const y = e.profondeur / 2;
      const coins = [new THREE.Vector3(-x, -y, 0), new THREE.Vector3(x, -y, 0), new THREE.Vector3(x, y, 0), new THREE.Vector3(-x, y, 0)];
      const geo = new THREE.BufferGeometry().setFromPoints([...coins, coins[0]!]);
      const l = new THREE.Line(geo, new THREE.LineDashedMaterial({ color: "#2f6fd6", dashSize: Math.max(e.largeur, e.profondeur) / 60, gapSize: Math.max(e.largeur, e.profondeur) / 120, depthTest: false }));
      l.computeLineDistances();
      l.renderOrder = 4;
      l.name = "emprise";
      l.userData["largeur"] = e.largeur;
      l.userData["profondeur"] = e.profondeur;
      this.groupeTerrain.add(l);
      const pts = new THREE.Points(new THREE.BufferGeometry().setFromPoints(coins), new THREE.PointsMaterial({ color: "#2f6fd6", size: 8, sizeAttenuation: false, depthTest: false }));
      pts.renderOrder = 4;
      this.groupeTerrain.add(pts);
    }
    this.rendre();
  }

  poserRelief(tuiles: readonly TuileTerrainMaillee[] | null): void {
    if (this.relief.poser(tuiles)) this.rendre();
  }

  /** Emprise affichée (recette) : dimensions, ou `null`. */
  empriseTerrainAffichee(): { readonly largeur: number; readonly profondeur: number } | null {
    const l = this.groupeTerrain.children.find((x) => x.name === "emprise");
    return l ? { largeur: Number(l.userData["largeur"]), profondeur: Number(l.userData["profondeur"]) } : null;
  }

  /** Altitude (z le plus bas, m) de chaque face rendue : identité de la face par niveau (recette, revue #760). */
  altitudesFacesRendues(): number[] {
    return this.geometrie.faces.map((f) => Math.min(...f.exterieur.map((p) => p.z)));
  }

  /** Nombre de faces de la géométrie rendue (instrumentation de recette, Objets O-5). */
  facesRendues(): number {
    return this.geometrie.faces.length;
  }

  /** Arêtes rendues par statut des travaux (instrumentation de recette, lot C4, étape 5). */
  aretesParStatut(): Readonly<Record<string, number>> {
    const n: Record<string, number> = {};
    for (const o of this.groupeModele.children) {
      const st = o.userData["statut"] as string | undefined;
      if (st && o instanceof THREE.LineSegments) n[st] = (n[st] ?? 0) + (o.geometry.attributes["position"]?.count ?? 0) / 2;
    }
    return n;
  }

  /** Couleurs et surbrillance locales au panneau : un chemin complet désigne une seule instance. */
  poserMetreClasse(marques: readonly { readonly chemin: readonly Id[]; readonly couleur?: string; readonly actif?: boolean; readonly exact?: boolean }[],
    marges: { gauche: number; droite: number; haut: number; bas: number }): void {
    if (!this.metreClasse.size && !marques.length) return;
    this.metreClasse = new Map(marques.map(m => [JSON.stringify(m.chemin), m]));
    if (this.modeleSource) this.majModele(this.modeleSource);
    const actifs = JSON.stringify(marques.filter(m => m.actif).map(m => m.chemin));
    if (actifs !== this.metreClasseActifs && actifs !== "[]" && this.geometrie) {
      const boite = new THREE.Box3();
      for (const a of this.geometrie.aretes) {
        if (!a.horsContexte && this.marqueMetreClasse(a.cheminOccurrence)?.actif) {
          boite.expandByPoint(v3(a.a)); boite.expandByPoint(v3(a.b));
        }
      }
      for (const f of this.geometrie.faces) {
        if (!f.horsContexte && this.marqueMetreClasse(f.cheminOccurrence)?.actif) {
          for (const pt of f.exterieur) boite.expandByPoint(v3(pt));
        }
      }
      if (!boite.isEmpty()) this.cadrer(boite, marges);
    }
    this.metreClasseActifs = actifs;
  }

  private marqueMetreClasse(chemin: readonly Id[] | undefined) {
    if (!chemin?.length) return undefined;
    for (let i = chemin.length; i > 0; i--) {
      const marque = this.metreClasse.get(JSON.stringify(chemin.slice(0, i)));
      if (marque && (!marque.exact || i === chemin.length)) return marque;
    }
    return undefined;
  }

  /** Caméra de la vue, telle que la lisent les composants face à la caméra (affichage et visée). */
  pointDeVue(camera: THREE.Camera = this.projectionParallele ? this.cameraOrtho : this.camera): PointDeVue {
    // L'orthographique est recalée sur la perspective à chaque rendu : la perspective dit toujours où l'on est.
    const c = camera === this.cameraOrtho ? this.camera : camera;
    const base = (x: number, y: number, z: number): Vec3 => versVec3(new THREE.Vector3(x, y, z).applyQuaternion(c.quaternion));
    const parallele = camera instanceof THREE.OrthographicCamera;
    const ouvert = this.visiteActive || this.rappels.dans?.() === undefined ? undefined : this.rappels.chemin?.() ?? (this.modele ? cheminOccurrence(this.modele, this.rappels.dans()!) : undefined);
    return { ...(parallele ? {} : { position: versVec3(c.position) }), direction: base(0, 0, -1), haut: base(0, 1, 0), ...(ouvert?.length ? { ouvert } : {}) };
  }

  /** Note l'objet face à la caméra de chaque face et de chaque arête, le temps de construire la vue. */
  private suivrePivots(m: Modele, vue: PointDeVue): void {
    this.pivots = [];
    pivotsSuivis = null;
    if (!definitionsFaceCamera(m).size) return;
    const suivis = new Map<object, Pivot>();
    const parChemin = new Map<string, Pivot | null>();
    const noter = (cle: object, chemin: readonly Id[] | undefined): void => {
      if (!chemin?.length) return;
      const k = chemin.join("/");
      let p = parChemin.get(k);
      if (p === undefined) {
        const objet = objetFaceCamera(m, chemin, vue.ouvert);
        const ko = objet?.chemin.join("/");
        p = objet ? parChemin.get(`>${ko}`) ?? { objet, angle: angleFaceCamera(objet, vue) } : null;
        if (p && !parChemin.has(`>${ko}`)) {
          parChemin.set(`>${ko}`, p);
          this.pivots.push(p);
        }
        parChemin.set(k, p);
      }
      if (p) suivis.set(cle, p);
    };
    for (const f of this.geometrie.faces) noter(f, f.cheminOccurrence);
    for (const a of this.geometrie.aretes) noter(a.a, a.cheminOccurrence);
    if (suivis.size) pivotsSuivis = suivis;
  }

  /** Tourne vers `camera` ce qui la regarde toujours, autour de la verticale de chaque objet. */
  private tournerVersCamera(camera: THREE.Camera): void {
    if (!this.pivots.length) return;
    const vue = this.pointDeVue(camera);
    const angles = new Map<ObjetTournant, number>();
    for (const g of [this.groupeModele, this.groupeSelection])
      for (const o of g.children) {
        const p = o.userData["pivot"] as Pivot | null | undefined;
        if (!p) continue;
        if (!angles.has(p.objet)) angles.set(p.objet, angleFaceCamera(p.objet, vue));
        const a = angles.get(p.objet)! - p.angle;
        const R = rotationSurPlace(p.objet.centre, a);
        const glisse = this.glisseEclate.get((o.userData["groupe"] as string | null | undefined) ?? "");
        o.rotation.z = a;
        o.position.set(R[3]! + (glisse?.x ?? 0), R[7]! + (glisse?.y ?? 0), glisse?.z ?? 0);
      }
  }

  private peindre(camera: THREE.Camera = this.cameraRendue()): void {
    this.tournerVersCamera(camera);
    this.moteur.render(this.scene, camera);
  }

  /** La vue au repos, ce qui se vise, s'entoure ou se surligne est refait à l'angle affiché. */
  private planifierFaceCamera(): void {
    window.clearTimeout(this.minuterieFaceCamera);
    if (!this.pivots.length || !this.modeleSource) return;
    const vue = this.pointDeVue();
    const ecart = (p: Pivot): number => Math.abs(Math.sin((angleFaceCamera(p.objet, vue) - p.angle) / 2));
    if (!this.pivots.some((p) => ecart(p) > ECART_FACE_CAMERA / 2)) return;
    this.minuterieFaceCamera = window.setTimeout(() => {
      if (this.estManipulee() || this.glisseEclate.size) return this.planifierFaceCamera();
      if (this.modeleSource && !this.suivreAuRepos()) this.majModele(this.modeleSource);
      this.majSurcouche(...this.surcouche3D);
    }, DELAI_FACE_CAMERA_MS);
  }

  /**
   * Les objets dessinés sont déjà tournés : seules les coordonnées sont relues, sans refaire le dessin (0,5 s sur un
   * immeuble). `false` : étages éclatés, coupe ou repères de métré suivent la géométrie, tout se refait.
   */
  private suivreAuRepos(): boolean {
    if (!this.modele || this.eclate || this.moteur.clippingPlanes.length || this.groupeMetreClasse.children.length || this.groupeNomenclature.children.length) return false;
    const vue = this.pointDeVue();
    this.geometrie = this.geometrieVueDe(this.modele, vue);
    this.geometrieComplete = this.geometrie;
    this.suivrePivots(this.modele, vue);
    pivotsSuivis = null;
    this.inventaireVisible = null;
    this.occultationPerimee = true;
    this.indexAffiche = null;
    this.majAnnotations(this.modele, this.cleSelection ? this.cleSelection.split("|") : []);
    this.rendre();
    return true;
  }

  private geometrieVueDe(modele: Modele, vue: PointDeVue): GeometrieVisible {
    const dans = this.visiteActive ? undefined : this.rappels.dans?.();
    const chemin = dans !== undefined ? (this.rappels.chemin?.() ?? cheminOccurrence(modele, dans)) : [];
    const o = this.optionsDessinees();
    const etage = this.visiteActive ? null : this.rappels.etage?.() ?? null;
    return geometrieVisible(modele, { chemin, avecCheminsOccurrences: true, isole: this.visiteActive ? null : this.rappels.isolement?.() ?? null, masquerReste: !this.visiteActive && o.masquerReste, masquerSemblables: !this.visiteActive && o.masquerSemblables, ...(o.etatTravaux !== "tout" ? { etat: o.etatTravaux } : {}), ...(etage ? { etage } : {}), camera: vue });
  }

  /** Remplace la géométrie affichée par celle du modèle (aplatie : racine et occurrences). */
  majModele(recu: Modele): void {
    vider(this.groupeModele);
    groupesSuivis = pivotsSuivis = null;
    this.modeleSource = recu;
    const eclate = this.visiteActive ? null : this.eclate;
    const analyse = eclate ? this.analyserEclate(recu) : null;
    const ecarte = eclate && analyse ? modeleEtagesEclates(recu, analyse, eclate.etat) : null;
    const modele = ecarte?.modele ?? recu;
    this.decalagesEclate = ecarte?.decalages ?? new Map();
    this.glisseEclate = new Map();
    this.modele = modele;
    // Objets O-2 (D-203) : contexte d'édition ouvert → le reste du modèle est délavé, l'objet ouvert entouré de pointillés.
    const dans = this.visiteActive ? undefined : this.rappels.dans?.();
    const chemin = dans !== undefined ? (this.rappels.chemin?.() ?? cheminOccurrence(modele, dans)) : [];
    const o = this.optionsDessinees();
    const vue = this.pointDeVue();
    this.geometrie = this.geometrieVueDe(modele, vue);
    this.geometrieComplete = this.geometrie;
    const voile = eclate?.etat.traversants === "avec" ? analyse?.traversants : undefined;
    const enVoile = (x: { readonly cheminOccurrence?: readonly string[] }): boolean => voile !== undefined && x.cheminOccurrence !== undefined && voile.has(x.cheminOccurrence[0] ?? "");
    if (eclate && analyse) this.grouperEclate(recu, analyse, eclate, enVoile);
    this.suivrePivots(modele, vue);
    this.inventaireVisible = null;
    this.occultationPerimee = true;
    this.indexAffiche = null;
    this.solsAffiches = new Set([...this.geometrie.faces.filter((f) => !f.cheminOccurrence?.length).map((f) => f.id), ...(this.geometrie.couvertes ?? [])]);
    this.majSurlignageNomenclature();
    const materiaux = modele.annotations?.materiaux ?? {};
    const balises = modele.annotations?.balises ?? {};
    const marquesFaces = new Map<FaceVisible, ReturnType<VuePlanche["marqueMetreClasse"]>>();
    const marque = (f: FaceVisible) => {
      if (!this.metreClasse.size) return undefined;
      if (!marquesFaces.has(f)) marquesFaces.set(f, this.marqueMetreClasse(f.cheminOccurrence));
      return marquesFaces.get(f);
    };
    const couleurDe = (f: FaceVisible): string => {
      const couleur = marque(f)?.couleur;
      if (couleur) return couleur;
      if (enVoile(f)) return COULEUR_ETAGE_PRIS;
      if (o.modeFace === "monochrome" || o.modeFace === "lignes-cachees") return COULEUR_RECTO;
      if (o.couleurParBalise) return f.balise ? balises[f.balise]?.couleur ?? COULEUR_RECTO : COULEUR_RECTO;
      return f.materiau ? materiaux[f.materiau]?.couleur ?? COULEUR_MATERIAU_DEFAUT : COULEUR_RECTO;
    };
    // (Protocole 1.6) Une matière translucide (`opacite` < 1, posée par une extension : gabarit, servitude) se rend à part,
    // sans écrire la profondeur ; en monochrome, par balise ou en rayons X, toutes les faces restent ensemble.
    const opaciteDe = (f: FaceVisible): number => {
      if (enVoile(f)) return OPACITE_VOILE;
      if (marque(f)?.couleur || o.rayonsX || o.modeFace === "monochrome" || o.modeFace === "lignes-cachees" || o.couleurParBalise || !f.materiau) return 1;
      const a = materiaux[f.materiau]?.opacite;
      return typeof a === "number" && a > 0 && a < 1 ? a : 1;
    };
    const dansContexte = this.geometrie.faces.filter((f) => !f.horsContexte);
    const translucides = new Map<number, FaceVisible[]>();
    for (const f of dansContexte) {
      const a = opaciteDe(f);
      if (a < 1) translucides.set(a, [...(translucides.get(a) ?? []), f]);
    }
    // (F12, lot 5a) Faces dont la matière porte une texture (et son image) : regroupées par texture, dessinées à l'échelle.
    // Seulement dans le rendu en couleurs de matière, opaque ; sinon, et pour toutes les autres faces, le rendu ne change pas.
    const textures = modele.annotations?.textures ?? {};
    // (F12, lot 5c) Une texture sans copie dans la Planche est servie par le serveur (`resoudreTexture`).
    const servies = !!this.rappels.resoudreTexture;
    // (F12, lot 7b) Le coloris d'une matière (réglages sur l'image partagée) suit sa texture jusqu'au rendu.
    const textureDe = (f: FaceVisible): { t: TextureMatiere; image: string | null; couleur: string; coloris: Coloris | null } | null => {
      if (marque(f)?.couleur || o.rayonsX || o.modeFace !== "ombre" || o.couleurParBalise || !f.materiau) return null;
      const mat = materiaux[f.materiau];
      const t = mat?.texture;
      const image = t ? textures[cleImageTexture(t.empreinte)]?.image ?? null : null;
      const coloris = mat?.coloris && !colorisNeutre(mat.coloris) ? mat.coloris : null;
      return t && (image || servies) ? { t, image, couleur: couleurDe(f), coloris } : null;
    };
    const parTexture = new Map<string, { t: TextureMatiere; image: string | null; couleur: string; coloris: Coloris | null; faces: FaceVisible[] }>();
    const texturees = new Set<FaceVisible>();
    for (const f of dansContexte) {
      if (opaciteDe(f) !== 1) continue;
      const x = textureDe(f);
      if (!x) continue;
      const cle = `${x.t.empreinte}:${x.t.largeur}:${x.t.hauteur}:${x.coloris ? filtreCssColoris(x.coloris) : ""}`;
      const lot = parTexture.get(cle) ?? { ...x, faces: [] };
      lot.faces.push(f);
      parTexture.set(cle, lot);
      texturees.add(f);
    }
    const employees = new Set([...parTexture.values()].map((x) => x.t.empreinte));
    for (const x of this.texturesMatieres.values()) x.enAttente.clear();
    for (const [e, tx] of this.texturesMatieres) {
      if (!employees.has(e)) {
        tx.texture.dispose();
        this.texturesMatieres.delete(e);
      }
    }
    const g = geometrieFaces(translucides.size || texturees.size ? dansContexte.filter((f) => opaciteDe(f) === 1 && !texturees.has(f)) : dansContexte, couleurDe);
    const transparent = o.rayonsX;
    const base = { vertexColors: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, transparent, opacity: transparent ? 0.45 : 1, depthWrite: !transparent };
    const recto = o.modeFace === "lignes-cachees" ? new THREE.MeshBasicMaterial({ color: "#ffffff", side: THREE.FrontSide, ...base }) : new THREE.MeshLambertMaterial({ color: "#ffffff", side: THREE.FrontSide, ...base });
    const verso = new THREE.MeshLambertMaterial({ color: o.modeFace === "lignes-cachees" ? "#ffffff" : COULEUR_VERSO, side: THREE.BackSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, transparent, opacity: transparent ? 0.45 : 1, depthWrite: !transparent });
    this.facesRecto = new THREE.Mesh(g, recto);
    this.facesVerso = new THREE.Mesh(g, verso);
    this.facesRecto.castShadow = this.facesRecto.receiveShadow = o.ombres;
    this.facesVerso.receiveShadow = o.ombres;
    const segments = this.geometrie.aretes.filter((a) => !a.adoucie && !a.horsContexte && !a.statut && !enVoile(a)).map((a) => [a.a, a.b] as const);
    // Statut des travaux : arêtes à la couleur de leur statut, celles à démolir en tirets ; toujours tracées, même sans « Arêtes ».
    const statuees = this.geometrie.aretes.filter((a) => !a.adoucie && !a.horsContexte && a.statut);
    if (o.modeFace !== "filaire") this.groupeModele.add(this.facesRecto, this.facesVerso);
    this.facesTexturees = [];
    if (o.modeFace !== "filaire" && texturees.size) {
      // Revue de Dot (#736) : une image partagée par plusieurs lots (tailles, coloris) est résolue une fois, pour tous.
      const groupes = new Map<string, GroupeTexture[]>();
      for (const lot of parTexture.values()) groupes.set(lot.t.empreinte, [...(groupes.get(lot.t.empreinte) ?? []), { t: lot.t, faces: lot.faces }]);
      const resolues = new Map<string, ReturnType<VuePlanche["textureMatiere"]>>();
      for (const lot of parTexture.values()) {
        const tx = resolues.get(lot.t.empreinte) ?? this.textureMatiere(lot.t, lot.image, groupes.get(lot.t.empreinte) ?? []);
        resolues.set(lot.t.empreinte, tx);
        // Tant que l'image n'est pas arrivée, la face garde la couleur de sa matière ; l'image la remplace à l'arrivée.
        const materiau = new THREE.MeshLambertMaterial({ color: tx.chargee ? "#ffffff" : lot.couleur, map: tx.chargee ? tx.texture : null, side: THREE.FrontSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
        if (!tx.chargee) tx.enAttente.add(materiau);
        if (lot.coloris) colorerTexture(materiau, lot.coloris);
        const m = new THREE.Mesh(geometrieFacesTexturees(lot.faces, lot.t), materiau);
        if (lot.coloris) m.userData["coloris"] = filtreCssColoris(lot.coloris);
        m.castShadow = m.receiveShadow = o.ombres;
        m.userData["texture"] = lot.t.empreinte;
        m.userData["faces"] = lot.faces.length;
        this.facesTexturees.push(m);
        this.groupeModele.add(m);
      }
      const dos = new THREE.Mesh(geometrieFaces([...texturees]), new THREE.MeshLambertMaterial({ color: COULEUR_VERSO, side: THREE.BackSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
      dos.receiveShadow = o.ombres;
      this.facesTexturees.push(dos);
      this.groupeModele.add(dos);
    }
    if (o.modeFace !== "filaire")
      for (const [a, fs] of translucides) {
        const voile = new THREE.Mesh(geometrieFaces(fs, couleurDe), new THREE.MeshLambertMaterial({ color: "#ffffff", vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: a, depthWrite: false }));
        voile.renderOrder = 1;
        voile.userData["opacite"] = a;
        this.groupeModele.add(voile);
      }
    const delavees = this.geometrie.faces.filter((f) => f.horsContexte);
    if (delavees.length) {
      // Hors contexte : faces grises translucides, arêtes claires — visibles pour se repérer, jamais confondues avec l'objet ouvert.
      if (o.modeFace !== "filaire") this.groupeModele.add(new THREE.Mesh(geometrieFaces(delavees), new THREE.MeshBasicMaterial({ color: COULEUR_HORS_CONTEXTE, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false })));
      const horsSegments = this.geometrie.aretes.filter((a) => !a.adoucie && a.horsContexte).map((a) => [a.a, a.b] as const);
      if (horsSegments.length) this.groupeModele.add(new THREE.LineSegments(geometrieSegments(horsSegments), new THREE.LineBasicMaterial({ color: COULEUR_ARETE_HORS_CONTEXTE, transparent: true, opacity: 0.6 })));
    }
    if (dans !== undefined) {
      const b = boiteOccurrence(modele, dans, chemin);
      if (b) {
        const pointilles = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(b.max.x - b.min.x || 1e-3, b.max.y - b.min.y || 1e-3, b.max.z - b.min.z || 1e-3)), new THREE.LineDashedMaterial({ color: COULEUR_CONTEXTE, dashSize: 0.1, gapSize: 0.07, depthTest: false }));
        pointilles.position.set((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2);
        pointilles.computeLineDistances();
        pointilles.renderOrder = 3;
        this.groupeModele.add(pointilles);
      }
      // F04, lot 1 (maquette f04-lot1b) : volume composé ouvert, dernier résultat en pointillé gris estompé.
      const fantome = aretesDernierResultat(modele, chemin);
      if (fantome.length) {
        const l = new THREE.LineSegments(geometrieSegments(fantome), new THREE.LineDashedMaterial({ color: COULEUR_DERNIER_RESULTAT, dashSize: 0.06, gapSize: 0.06, transparent: true, opacity: 0.7 }));
        l.computeLineDistances();
        l.userData["dernierResultat"] = true;
        this.groupeModele.add(l);
      }
    }
    // Cas 4, lot C1, étape 5 : les objets propres à la variante active sont cernés (maquette c1-etape-5a).
    for (const id of this.rappels.propresVariante?.() ?? []) {
      const b = boiteOccurrence(modele, id);
      if (!b) continue;
      const cerne = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(b.max.x - b.min.x || 1e-3, b.max.y - b.min.y || 1e-3, b.max.z - b.min.z || 1e-3)), new THREE.LineDashedMaterial({ color: COULEUR_POINT_CHOISI, dashSize: 0.1, gapSize: 0.07, depthTest: false }));
      cerne.position.set((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2);
      cerne.computeLineDistances();
      cerne.renderOrder = 3;
      cerne.userData["variante"] = id;
      this.groupeModele.add(cerne);
    }
    if (o.aretes || o.modeFace === "filaire" || o.modeFace === "lignes-cachees") this.groupeModele.add(new THREE.LineSegments(geometrieSegments(segments), new THREE.LineBasicMaterial({ color: COULEUR_ARETE })));
    for (const statut of STATUTS_TRAVAUX) {
      const lot = statuees.filter((a) => a.statut === statut).map((a) => [a.a, a.b] as const);
      if (!lot.length) continue;
      const couleur = o.couleursStatut[statut];
      const l = new THREE.LineSegments(geometrieSegments(lot), statut === "a-demolir" ? new THREE.LineDashedMaterial({ color: couleur, dashSize: 0.15, gapSize: 0.1 }) : new THREE.LineBasicMaterial({ color: couleur }));
      if (statut === "a-demolir") l.computeLineDistances();
      l.userData["statut"] = statut;
      this.groupeModele.add(l);
    }
    if (o.aretesArriere && o.modeFace !== "filaire") {
      // Arêtes arrière (K) : les arêtes cachées par les faces, en pointillé léger (tracées sans test de profondeur sous les pleines).
      const arriere = new THREE.LineSegments(geometrieSegments(segments), new THREE.LineDashedMaterial({ color: "#6a6a6a", dashSize: 0.12, gapSize: 0.08, depthTest: false, transparent: true, opacity: 0.6 }));
      arriere.computeLineDistances();
      arriere.renderOrder = -2;
      this.groupeModele.add(arriere);
    }
    // Isolement (O-5) : seule la sélection est montrée — la surcouche des entités masquées se tait.
    if ((o.objetsMasques || o.geometrieMasquee) && !this.rappels.isolement?.()) {
      const masquees = aretesMasquees(modele, { objets: o.objetsMasques, geometrie: o.geometrieMasquee });
      if (masquees.length) {
        const l = new THREE.LineSegments(geometrieSegments(masquees.map((s) => [s.a, s.b] as const)), new THREE.LineDashedMaterial({ color: "#8a8a8a", dashSize: 0.15, gapSize: 0.1 }));
        l.computeLineDistances();
        this.groupeModele.add(l);
      }
    }
    if (voile?.size) {
      const l = new THREE.LineSegments(geometrieSegments(this.geometrie.aretes.filter((a) => !a.adoucie && enVoile(a)).map((a) => [a.a, a.b] as const)), new THREE.LineBasicMaterial({ color: COULEUR_ETAGE_PRIS, transparent: true, opacity: 0.55 }));
      l.userData["voile"] = true;
      this.groupeModele.add(l);
    }
    if (eclate || pivotsSuivis) this.separerGroupes(eclate?.pris ?? null);
    // PLA-302 : faces et arêtes par zones. `facesRecto` et `facesVerso` gardent le maillage entier (visée, occultation).
    else zonerEnfants(this.groupeModele, (x) => Object.keys(x.userData).length > 0);
    groupesSuivis = pivotsSuivis = null;
    this.tracerEtagePris();
    vider(this.groupeMetreClasse);
    if (this.metreClasse.size) {
      const lots = new Map<string, (readonly [Vec3, Vec3])[]>();
      for (const a of this.geometrie.aretes) {
        const m = this.marqueMetreClasse(a.cheminOccurrence);
        const couleur = m?.actif ? "#b97816" : m?.couleur;
        if (!couleur || a.horsContexte) continue;
        const l = lots.get(couleur) ?? [];
        l.push([a.a, a.b]);
        lots.set(couleur, l);
      }
      for (const [couleur, l] of lots) {
        const surbrillance = new THREE.LineSegments(geometrieSegments(l), new THREE.LineBasicMaterial({ color: couleur, depthWrite: false }));
        surbrillance.renderOrder = 6;
        this.groupeMetreClasse.add(surbrillance);
      }
    }
    this.sol.visible = o.sol;
    this.majSol();
    this.groupeAxes.visible = o.axes && !this.visiteActive;
    this.majAxes(modele);
    this.majAnnotations(modele, this.cleSelection ? this.cleSelection.split("|") : []);
    this.majCoupe(modele);
    // Une opération peut changer ce qui est choisi : son trait bleu et ses poignées suivent la géométrie qui vient d'arriver.
    if ((this.surcouche3D[0]?.selection ?? this.surcouche3D[1]).length) this.majSurcouche(...this.surcouche3D);
    this.rendre();
  }

  // ————————————————————————————————————————————————————————————— Étages éclatés (affichage seulement)

  /** Montre les étages éclatés (ou rassemble tout avec `null`) ; le modèle reçu n'est jamais modifié. */
  poserEtagesEclates(vue: VueEtagesEclates | null): void {
    if (this.eclatSuspendu) {
      this.eclatSuspendu.vue = vue;
      return;
    }
    this.eclate = vue;
    if (this.modeleSource) this.majModele(this.modeleSource);
  }

  /** Rassemble le temps d'un export qui suit le modèle ; la fonction rendue remet la vue, avec ses derniers réglages. */
  suspendreEtagesEclates(): () => void {
    const suspendu = { vue: this.eclate };
    if (suspendu.vue) this.poserEtagesEclates(null);
    this.eclatSuspendu = suspendu;
    return () => {
      this.eclatSuspendu = null;
      if (suspendu.vue) this.poserEtagesEclates(suspendu.vue);
    };
  }

  private analyserEclate(m: Modele): AnalyseEtages {
    if (this.analyseEclate?.modele !== m) this.analyseEclate = { modele: m, analyse: analyserEtages(m) };
    return this.analyseEclate.analyse;
  }

  /** Range faces et arêtes par groupe, sans les ouvrages masqués, et relève l'emprise de chaque groupe. */
  private grouperEclate(m: Modele, a: AnalyseEtages, v: VueEtagesEclates, enVoile: (x: FaceVisible) => boolean): void {
    const suivis = new Map<object, string | null>();
    const groupeDe = (chemin: readonly string[] | undefined, sommet: string | undefined): string | null =>
      chemin?.[0] !== undefined ? groupeDeLObjet(a, v.etat, chemin[0]) : ((sommet && a.sommets.get(sommet)) || null);
    const vu = (x: { readonly cheminOccurrence?: readonly string[] }): boolean => v.etat.traversants !== "masques" || !a.traversants.has(x.cheminOccurrence?.[0] ?? "");
    const parGroupe = <T extends { readonly cheminOccurrence?: readonly string[] }>(liste: readonly T[], cle: (x: T) => object, groupe: (x: T) => string | null): T[] => {
      const lots = new Map<string | null, T[]>();
      for (const x of liste) {
        if (!vu(x)) continue;
        const g = groupe(x);
        suivis.set(cle(x), g);
        const lot = lots.get(g);
        if (lot) lot.push(x);
        else lots.set(g, [x]);
      }
      return [...lots.values()].flat();
    };
    const faces = parGroupe(this.geometrie.faces, (f) => f, (f) => groupeDe(f.cheminOccurrence, m.racine.faces[f.id]?.exterieur[0]));
    const aretes = parGroupe(this.geometrie.aretes, (x) => x.a, (x) => groupeDe(x.cheminOccurrence, m.racine.aretes[x.id]?.a));
    this.geometrie = { ...this.geometrie, faces, aretes };
    groupesSuivis = suivis;
    const points = new Map<string, Vec3[]>();
    for (const f of faces) {
      const g = suivis.get(f);
      if (!g || enVoile(f)) continue;
      const lot = points.get(g);
      if (lot) lot.push(...f.exterieur);
      else points.set(g, [...f.exterieur]);
    }
    this.boitesEclate = new Map([...points].map(([g, pts]) => {
      let [min, max] = [Infinity, -Infinity];
      for (const p of pts) { min = Math.min(min, p.z); max = Math.max(max, p.z); }
      const contour = DIRECTIONS_ENVELOPPE.map((d) => pts.reduce((a, b) => (b.x * d.x + b.y * d.y > a.x * d.x + a.y * d.y ? b : a))).map((p) => ({ x: p.x, y: p.y, z: min }));
      return [g, { contour, min, max }] as const;
    }));
  }

  /**
   * Un maillage par groupe et par objet face à la caméra, sur les mêmes tampons de sommets : il se déplace ou tourne sans
   * reconstruire la géométrie. Quand un étage est pris, les autres pâlissent.
   */
  private separerGroupes(pris: string | null): void {
    for (const o of [...this.groupeModele.children] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]) {
      const plages = o.geometry?.userData["plages"] as PlageGroupe[] | undefined;
      if (!plages) continue;
      this.groupeModele.remove(o);
      for (const { groupe, pivot, debut, nombre } of plages) {
        const g = new THREE.BufferGeometry();
        for (const [nom, attribut] of Object.entries(o.geometry.attributes)) g.setAttribute(nom, attribut);
        g.setDrawRange(debut, nombre);
        const c = o.clone(false);
        c.geometry = g;
        c.frustumCulled = false;
        c.userData = { ...o.userData, groupe, pivot };
        if (pris !== null && groupe !== pris) c.material = palir(o.material);
        this.groupeModele.add(c);
      }
    }
  }

  /** Étage pris : contour à sa place affichée, trace en tirets de sa place d'avant le déplacement. */
  private tracerEtagePris(): void {
    vider(this.groupeTraceEclate);
    const pris = this.visiteActive ? null : this.eclate?.pris;
    const b = pris ? this.boitesEclate.get(pris) : undefined;
    if (!this.eclate || !pris || !b) return;
    const d = this.eclate.etat.deplacements[pris] ?? { x: 0, y: 0, z: 0 };
    const cadre = (e: Vec3): THREE.Vector3[] => [...b.contour, b.contour[0]!].map((p) => new THREE.Vector3(p.x - e.x, p.y - e.y, p.z - e.z));
    const ligne = (pts: THREE.Vector3[], tirets: boolean): THREE.Line => {
      const pas = this.metresParPixel(this.cible);
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), tirets ? new THREE.LineDashedMaterial({ color: COULEUR_ETAGE_PRIS, dashSize: 7 * pas, gapSize: 5 * pas, depthTest: false }) : new THREE.LineBasicMaterial({ color: COULEUR_ETAGE_PRIS, depthTest: false }));
      if (tirets) l.computeLineDistances();
      l.frustumCulled = false;
      l.renderOrder = 7;
      return l;
    };
    const actuel = ligne(cadre({ x: 0, y: 0, z: 0 }), false);
    actuel.userData["groupe"] = pris;
    this.groupeTraceEclate.add(actuel, ligne(cadre(d), true));
  }

  /** Pendant un glisser : décalage provisoire de chaque groupe, par rapport à la dernière vue construite. */
  glisserEtages(decalages: ReadonlyMap<string, Vec3>): void {
    this.glisseEclate = decalages;
    for (const g of [this.groupeModele, this.groupeAnnotations, this.groupeTraceEclate])
      for (const o of g.children) {
        const groupe = o.userData["groupe"] as string | null | undefined;
        if (!groupe) continue;
        const d = decalages.get(groupe);
        o.position.set(d?.x ?? 0, d?.y ?? 0, d?.z ?? 0);
      }
    this.rendre();
  }

  /** Points repères d'un groupe affiché : centre et contour de son plancher, glisser compris. */
  reperesEtage(groupe: string): { readonly centre: Vec3; readonly coins: readonly Vec3[] } | null {
    const b = this.boitesEclate.get(groupe);
    if (!b) return null;
    const d = this.glisseEclate.get(groupe) ?? { x: 0, y: 0, z: 0 };
    const coins = b.contour.map((p) => ({ x: p.x + d.x, y: p.y + d.y, z: p.z + d.z }));
    const [xs, ys] = [coins.map((p) => p.x), coins.map((p) => p.y)];
    return { centre: { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, z: (b.min + b.max) / 2 + d.z }, coins };
  }

  /** Cadre les étages écartés dans la partie libre de la vue ; ce qui n'a pas d'étage (terrain, abords) ne compte pas. */
  cadrerEtages(marges: { gauche: number; droite: number; haut: number; bas: number }): void {
    const pts = [...this.boitesEclate.values()].flatMap((b) => b.contour.flatMap((p) => [p, { ...p, z: b.max }]));
    if (!pts.length) return;
    const borne = (f: (...v: number[]) => number): Vec3 => ({ x: f(...pts.map((p) => p.x)), y: f(...pts.map((p) => p.y)), z: f(...pts.map((p) => p.z)) });
    this.cadrer({ min: borne(Math.min), max: borne(Math.max) }, marges);
    const etendue = (): { x0: number; x1: number; y0: number; y1: number } => {
      this.camera.updateMatrixWorld();
      const e = pts.flatMap((p) => this.versEcran(p) ?? []);
      return { x0: Math.min(...e.map((q) => q.x)), x1: Math.max(...e.map((q) => q.x)), y0: Math.min(...e.map((q) => q.y)), y1: Math.max(...e.map((q) => q.y)) };
    };
    const a = etendue();
    const [l, h] = [this.largeur - marges.gauche - marges.droite, this.hauteur - marges.haut - marges.bas];
    if (!(l > 40 && h > 40) || !Number.isFinite(a.x0)) return;
    this.zoomer(0.92 * Math.min(l / (a.x1 - a.x0), h / (a.y1 - a.y0)));
    const b = etendue();
    this.panoramique(marges.gauche + l / 2 - (b.x0 + b.x1) / 2, marges.haut + h / 2 - (b.y0 + b.y1) / 2);
    this.rendre();
  }

  /**
   * Déplacement (m) d'un point tenu de `de` à `a` (écran) : à plat dans son plan horizontal, ou en hauteur sur sa
   * verticale. Vue de côté (à plat) ou de dessus (en hauteur), le plan face à la caméra prend le relais.
   */
  deplacementTenu(axe: "plat" | "hauteur", point: Vec3, de: Point2, a: Point2): Vec3 {
    const vue = v3(this.rayon({ x: this.largeur / 2, y: this.hauteur / 2 }).direction);
    const horizontale = new THREE.Vector3(vue.x, vue.y, 0);
    const nul = { x: 0, y: 0, z: 0 };
    if (axe === "hauteur" && horizontale.length() < 0.15) return { ...nul, z: (de.y - a.y) * this.metresParPixel(v3(point)) };
    const n = axe === "plat" && Math.abs(vue.z) > 0.15 ? new THREE.Vector3(0, 0, 1) : horizontale.normalize();
    const touche = (p: Point2): THREE.Vector3 | null => {
      const r = this.rayon(p);
      const k = v3(r.direction).dot(n);
      if (Math.abs(k) < 1e-6) return null;
      const t = v3(point).sub(v3(r.origine)).dot(n) / k;
      return t > 0 ? v3(r.origine).add(v3(r.direction).multiplyScalar(t)) : null;
    };
    const [p, q] = [touche(de), touche(a)];
    if (!p || !q) return nul;
    return axe === "plat" ? { x: q.x - p.x, y: q.y - p.y, z: 0 } : { x: 0, y: 0, z: q.z - p.z };
  }

  /** Mètres par pixel à la profondeur d'un point (poignée d'écart, aimant à la place d'origine). */
  echelleEn(point: Vec3): number {
    return this.metresParPixel(v3(point));
  }

  /** Étage sous le pointeur : la face la plus proche, sans les ouvrages en voile. */
  private etageSous(ecran: Point2): string | null {
    const r = this.rayon(ecran);
    const rayon = new THREE.Ray(v3(r.origine), v3(r.direction));
    const a = this.modeleSource && this.analyserEclate(this.modeleSource);
    const v = this.eclate;
    if (!a || !v || !this.modeleSource) return null;
    let proche = Infinity;
    let groupe: string | null = null;
    const p = new THREE.Vector3();
    for (const f of this.geometrie.faces) {
      const o = f.cheminOccurrence?.[0];
      if (o !== undefined && v.etat.traversants === "avec" && a.traversants.has(o)) continue;
      const g = o !== undefined ? groupeDeLObjet(a, v.etat, o) : (a.sommets.get(this.modeleSource.racine.faces[f.id]?.exterieur[0] ?? "") ?? null);
      // Pendant un glisser (étage ou écart), l'étage est visé là où il est dessiné.
      const glisse = this.glisseEclate.get(g ?? "");
      const vise = glisse ? new THREE.Ray(rayon.origin.clone().sub(v3(glisse)), rayon.direction) : rayon;
      const tri = trianglesFace(f);
      for (let i = 0; i + 2 < tri.length; i += 3) {
        if (!vise.intersectTriangle(v3(tri[i]!), v3(tri[i + 1]!), v3(tri[i + 2]!), false, p)) continue;
        const d = p.distanceTo(vise.origin);
        if (d >= proche) continue;
        proche = d;
        groupe = g;
      }
    }
    return groupe;
  }

  /** Appelé après chaque rendu : pastilles et poignées des étages suivent la caméra. */
  ecouterRendu(f: (() => void) | null): void {
    this.ecouteurRendu = f;
  }

  /** Repère de travail affiché (chantier Axes, AX-D3) : tenu par la Planche, hors du document ; `null` = repère du modèle. */
  private repereTravail: Repere | null = null;

  /** Aperçu d'un repère (origine de composant, AX-4) : trois axes étiquetés en pointillé épais ; `null` l'efface. */
  private groupeApercuRepere: THREE.Group | null = null;
  poserApercuRepere(r: { origine: Vec3; x: Vec3; y: Vec3; z: Vec3 } | null): void {
    if (this.groupeApercuRepere) {
      vider(this.groupeApercuRepere);
      this.scene.remove(this.groupeApercuRepere);
      this.groupeApercuRepere = null;
    }
    if (r) {
      const g = new THREE.Group();
      const l = this.metresParPixel(this.cible) * 70;
      for (const [axe, couleur] of [["x", COULEURS_TRIADE.x], ["y", COULEURS_TRIADE.y], ["z", COULEURS_TRIADE.z]] as const) {
        const d = r[axe];
        const fin = { x: r.origine.x + d.x * l, y: r.origine.y + d.y * l, z: r.origine.z + d.z * l };
        const ligne = new THREE.Line(new THREE.BufferGeometry().setFromPoints([v3(r.origine), v3(fin)]), new THREE.LineBasicMaterial({ color: couleur, depthTest: false }));
        ligne.renderOrder = 10;
        g.add(ligne);
      }
      g.userData["apercuRepere"] = r;
      this.scene.add(g);
      this.groupeApercuRepere = g;
    }
    this.rendre();
  }

  /** Pose le repère de travail affiché par les axes de dessin ; la géométrie n'est pas touchée. */
  poserRepereTravail(r: Repere | null): void {
    this.repereTravail = r;
    this.majAxes();
    this.majTriade();
    this.rendre();
  }

  /** Axes de dessin au repère de travail (outil Axes) : origine et orientation du repère, ou repère du modèle. */
  private majAxes(_modele?: Modele): void {
    const r = this.repereTravail;
    const o = r?.origine ?? { x: 0, y: 0, z: 0 };
    const x = r?.x ?? { x: 1, y: 0, z: 0 };
    const y = r?.y ?? { x: 0, y: 1, z: 0 };
    const z = r?.z ?? { x: 0, y: 0, z: 1 };
    this.groupeAxes.matrixAutoUpdate = false;
    this.groupeAxes.matrix.makeBasis(v3(x), v3(y), v3(z)).setPosition(v3(o));
    this.groupeAxes.matrixWorldNeedsUpdate = true;
  }

  /**
   * Plan de coupe rendu : une seule coupe à la fois (§4.32), le DERNIER plan actif (ordre de création) ; le côté de la
   * normale est caché, Inverser retourne le sens. Les autres plans actifs restent visibles sans couper.
   */
  private majCoupe(modele: Modele): void {
    const actifs = Object.values(modele.annotations?.plansDeCoupe ?? {}).filter((p) => p.actif);
    const voulu = this.visiteActive ? undefined : this.rappels.coupeEtage?.() ?? actifs[actifs.length - 1];
    // Étages éclatés : une coupe horizontale ou inclinée trancherait des étages hors de leur altitude ; elle attend.
    const p = voulu && this.eclate && Math.abs(voulu.normale.z) > 1e-6 ? undefined : voulu;
    this.viderPoche();
    if (!p) {
      this.moteur.clippingPlanes = [];
      return;
    }
    const n = v3(p.normale).multiplyScalar(p.inverse ? 1 : -1);
    const plans = [new THREE.Plane(n, -n.dot(v3(p.origine)))];
    // Cas 2, lot 4 (n° 59) : profondeur vue limitée au-delà de la coupe (même règle que `gardeParCoupe`).
    if (p.profondeur !== undefined) plans.push(new THREE.Plane(n.clone().negate(), n.dot(v3(p.origine)) + p.profondeur));
    this.moteur.clippingPlanes = plans;
    this.majPoche(modele, p);
  }

  /** L'aplat et ses hachures partagent la même géométrie, libérée une seule fois. */
  private viderPoche(): void {
    const geos = new Set<THREE.BufferGeometry>();
    for (const enfant of this.groupeCoupe.children) {
      const mesh = enfant as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
      geos.add(mesh.geometry);
      mesh.material.dispose();
    }
    this.groupeCoupe.clear();
    for (const g of geos) g.dispose();
  }

  /** Échelle nominale mémorisée de la scène (F10 lot 2), jamais son zoom instantané. */
  poserEchellePoche(n?: number): void {
    const e = echellePoche(n);
    if (e === this.denominateurPoche) return;
    this.denominateurPoche = e;
    if (this.modele) this.majCoupe(this.modele);
    this.rendre();
  }

  /**
   * Poché en direct : un aplat gris sans motif de matière, sinon toutes ses familles à l'échelle nominale.
   * Un décalage de 1 mm du côté conservé conserve l'effet des plans de rognage.
   */
  private majPoche(modele: Modele, p: NonNullable<Modele["annotations"]>["plansDeCoupe"][string]): void {
    const o = v3(p.origine);
    const u = v3(p.u);
    const w = v3(p.w);
    const decale = v3(p.normale).multiplyScalar(p.inverse ? 0.001 : -0.001);
    const vers2 = (q: Vec3) => new THREE.Vector2(v3(q).sub(o).dot(u), v3(q).sub(o).dot(w));
    const dans = (pt: THREE.Vector2, b: THREE.Vector2[]) => {
      let r = false;
      for (let i = 0, j = b.length - 1; i < b.length; j = i++) {
        const a = b[i]!;
        const c = b[j]!;
        if (a.y > pt.y !== c.y > pt.y && pt.x < ((c.x - a.x) * (pt.y - a.y)) / (c.y - a.y) + a.x) r = !r;
      }
      return r;
    };
    for (const s of sectionsDeCoupe(modele, p, this.options.etatTravaux !== "tout" ? this.options.etatTravaux : undefined, this.rappels.etage?.() ?? null)) {
      const boucles = s.boucles.map((b) => b.map(vers2));
      // Pair-impair : une boucle contenue dans un nombre impair d'autres est un trou de la plus petite qui la contient.
      const profondeur = boucles.map((b, i) => boucles.filter((c, j) => j !== i && dans(b[0]!, c)).length);
      const aire = (b: THREE.Vector2[]) => Math.abs(THREE.ShapeUtils.area(b));
      const motif = motifPoche(modele, s.materiau);
      boucles.forEach((exterieur, i) => {
        if (profondeur[i]! % 2 === 1) return;
        const trous = boucles.filter((b, j) => profondeur[j] === profondeur[i]! + 1 && dans(b[0]!, exterieur) && aire(b) < aire(exterieur));
        const tous = [exterieur, ...trous];
        const triangles = THREE.ShapeUtils.triangulateShape(exterieur, trous);
        const plats = tous.flat();
        const positions: number[] = [];
        const uvs: number[] = [];
        for (const t of triangles)
          for (const k of t) {
            const q = plats[k]!;
            const m3 = o.clone().addScaledVector(u, q.x).addScaledVector(w, q.y).add(decale);
            positions.push(m3.x, m3.y, m3.z);
            uvs.push(q.x, q.y);
          }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
        g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
        const materiau = new THREE.MeshBasicMaterial({ color: motif ? 0xffffff : 0xd9d9d9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
        const mesh = new THREE.Mesh(g, materiau);
        mesh.renderOrder = 1;
        this.groupeCoupe.add(mesh);
        for (const f of motif?.familles ?? []) {
          const trame = new THREE.Mesh(g, materiauFamillePoche(f, this.denominateurPoche));
          trame.renderOrder = 2;
          this.groupeCoupe.add(trame);
        }
      });
    }
  }

  /**
   * Références verrouillées (cas 4, lot C4, étape 3) : chaque maquette reçue (triangles dans l'unité du fichier, 9 nombres
   * par triangle) est posée par son placement (échelle, rotation autour de la verticale, translation), en gris translucide,
   * sans écrire la profondeur ni être visée par les outils. Les points hors tolérance du récolement sont marqués en rouge.
   * La géométrie est gardée tant que le fichier (clé) ne change pas.
   */
  poserReferences(liste: readonly { readonly id: string; readonly cle: string; readonly positions: Float32Array; readonly echelle: number; readonly placement: { readonly x: number; readonly y: number; readonly z: number; readonly rotation: number }; readonly visible: boolean; readonly opacite: number }[], horsTolerance: readonly Vec3[]): void {
    for (const enfant of [...this.groupeReferences.children]) {
      this.groupeReferences.remove(enfant);
      const m = (enfant as THREE.Mesh).material as THREE.Material | undefined;
      m?.dispose();
      if (enfant instanceof THREE.Points) enfant.geometry.dispose();
    }
    for (const [id, g] of [...this.geometriesReferences]) {
      const r = liste.find((x) => x.id === id);
      if (!r || r.cle !== g.cle) {
        g.geometrie.dispose();
        this.geometriesReferences.delete(id);
      }
    }
    for (const r of liste) {
      let g = this.geometriesReferences.get(r.id)?.geometrie;
      if (!g) {
        g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(r.positions, 3));
        g.computeVertexNormals();
        g.computeBoundingSphere();
        this.geometriesReferences.set(r.id, { cle: r.cle, geometrie: g });
      }
      if (!r.visible) continue;
      const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: COULEUR_HORS_CONTEXTE, side: THREE.DoubleSide, transparent: true, opacity: r.opacite, depthWrite: false }));
      mesh.position.set(r.placement.x, r.placement.y, r.placement.z);
      mesh.rotation.set(0, 0, r.placement.rotation);
      mesh.scale.setScalar(r.echelle);
      mesh.renderOrder = 1;
      mesh.userData["reference"] = r.id;
      this.groupeReferences.add(mesh);
    }
    if (horsTolerance.length > 0) {
      const points = new THREE.Points(new THREE.BufferGeometry().setFromPoints(horsTolerance.map(v3)), new THREE.PointsMaterial({ color: "#b3261e", size: 12, sizeAttenuation: false, depthTest: false }));
      points.renderOrder = 4;
      points.name = "hors-tolerance";
      this.groupeReferences.add(points);
    }
    this.rendre();
  }

  /**
   * Nuage de points (cas 4, lot C4, étape 7f) : tout le nuage affiché en gris clair, la tranche en sombre, les points
   * choisis en orange ; panneau ouvert, la boîte de découpe en pointillé bleu à l'altitude de la tranche, avec ses quatre
   * poignées (glisser une poignée règle la boîte, le coin opposé reste fixe). `null` efface. Rien n'est visé par les
   * outils : l'accrochage aux points mesurés passe par le contexte des outils.
   */
  /** Recette (#771) : identifiants des références dessinées dans la vue. */
  referencesDessinees(): string[] {
    return this.groupeReferences.children.flatMap((e) => (typeof e.userData["reference"] === "string" ? [e.userData["reference"] as string] : []));
  }

  /** Recette (#771) : un nuage de points est-il posé dans la vue ? */
  nuageDessine(): boolean {
    return this.nuage !== null;
  }

  poserNuage(n: NuageVue | null): void {
    this.nuage = n;
    this.dessinerNuage(n?.boite ?? null);
  }

  private dessinerNuage(boite: NuageVue["boite"] | null): void {
    for (const enfant of [...this.groupeNuage.children]) {
      this.groupeNuage.remove(enfant);
      const o = enfant as THREE.Points;
      if (o.geometry !== this.geometrieNuage?.geometrie) o.geometry?.dispose();
      (o.material as THREE.Material | undefined)?.dispose();
    }
    const n = this.nuage;
    if (!n) {
      this.geometrieNuage?.geometrie.dispose();
      this.geometrieNuage = null;
      this.rendre();
      return;
    }
    if (this.geometrieNuage?.cle !== n.cle) {
      this.geometrieNuage?.geometrie.dispose();
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(n.points, 3));
      if(n.couleurs?.length===n.points.length)g.setAttribute("color",new THREE.BufferAttribute(couleursLineairesNuage(n.couleurs),3));
      g.computeBoundingSphere();
      this.geometrieNuage = { cle: n.cle, geometrie: g };
    }
    const avecCouleurs = this.geometrieNuage.geometrie.hasAttribute("color");
    const tous = new THREE.Points(this.geometrieNuage.geometrie, new THREE.PointsMaterial({ color: avecCouleurs ? "#ffffff" : COULEUR_HORS_CONTEXTE, vertexColors: avecCouleurs, size: 2, sizeAttenuation: false, transparent: true, opacity: 0.55, depthWrite: false }));
    tous.renderOrder = 1;
    tous.name = "nuage";
    this.groupeNuage.add(tous);
    if (n.tranche.length >= 3) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(n.tranche, 3));
      const trancheEnCouleurs=n.couleursTranche?.length===n.tranche.length;
      if(trancheEnCouleurs)g.setAttribute("color",new THREE.BufferAttribute(couleursLineairesNuage(n.couleursTranche!),3));
      const tranche = new THREE.Points(g, new THREE.PointsMaterial({ color: trancheEnCouleurs ? "#ffffff" : COULEUR_CONTEXTE, vertexColors: trancheEnCouleurs, size: 3, sizeAttenuation: false, depthTest: false }));
      tranche.renderOrder = 3;
      tranche.name = "nuage-tranche";
      this.groupeNuage.add(tranche);
    }
    if (n.choisis.length > 0) {
      const choisis = new THREE.Points(new THREE.BufferGeometry().setFromPoints(n.choisis.map(v3)), new THREE.PointsMaterial({ color: COULEUR_POINT_CHOISI, size: 8, sizeAttenuation: false, depthTest: false }));
      choisis.renderOrder = 4;
      choisis.name = "nuage-choisis";
      this.groupeNuage.add(choisis);
    }
    if (n.poignees && boite) {
      const z = n.altitude;
      const coins = [new THREE.Vector3(boite.xmin, boite.ymin, z), new THREE.Vector3(boite.xmax, boite.ymin, z), new THREE.Vector3(boite.xmax, boite.ymax, z), new THREE.Vector3(boite.xmin, boite.ymax, z)];
      const cadre = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(coins), new THREE.LineDashedMaterial({ color: COULEUR_SELECTION, dashSize: 0.12, gapSize: 0.08, depthTest: false }));
      cadre.computeLineDistances();
      cadre.renderOrder = 4;
      cadre.name = "nuage-boite";
      this.groupeNuage.add(cadre);
      const poignees = new THREE.Points(new THREE.BufferGeometry().setFromPoints(coins), new THREE.PointsMaterial({ color: COULEUR_SELECTION, size: 10, sizeAttenuation: false, depthTest: false }));
      poignees.renderOrder = 5;
      poignees.name = "nuage-poignees";
      this.groupeNuage.add(poignees);
    }
    if(n.polygone && n.polygone.length>=2){
      const geo=new THREE.BufferGeometry().setFromPoints(n.polygone.map(v3));
      const mat=new THREE.LineDashedMaterial({color:COULEUR_SELECTION,dashSize:.12,gapSize:.08,depthTest:false});
      const ligne=n.fermerPolygone?new THREE.LineLoop(geo,mat):new THREE.Line(geo,mat);
      ligne.computeLineDistances();ligne.name="nuage-polygone";ligne.renderOrder=4;
      this.groupeNuage.add(ligne);
    }
    this.rendre();
  }

  /** Recette : nombre d'attributs RGB effectivement utilisés dans la vue native. */
  couleursNuageAffichees():{nuage:number;tranche:number}{
    const compter=(nom:string)=>(this.groupeNuage.getObjectByName(nom) as THREE.Points|undefined)?.geometry.getAttribute("color")?.count??0;
    return {nuage:compter("nuage"),tranche:compter("nuage-tranche")};
  }

  /** Recette : coins de la boîte du nuage à l'écran (px), ou `null` sans poignées. */
  poigneesNuageEcran(): Point2[] | null {
    const n = this.nuage;
    if (!n?.poignees) return null;
    const b = n.boite;
    const r = [[b.xmin, b.ymin], [b.xmax, b.ymin], [b.xmax, b.ymax], [b.xmin, b.ymax]].map(([x, y]) => this.versEcran({ x: x!, y: y!, z: n.altitude }));
    return r.every((p): p is Point2 => p !== null) ? r : null;
  }

  /** Point du plan horizontal z = altitude sous le curseur, ou `null` (rayon parallèle ou derrière). */
  private surPlanHorizontal(ecran: Point2, z: number): { x: number; y: number } | null {
    const r = this.rayon(ecran);
    if (Math.abs(r.direction.z) < 1e-9) return null;
    const t = (z - r.origine.z) / r.direction.z;
    return t > 0 ? { x: r.origine.x + r.direction.x * t, y: r.origine.y + r.direction.y * t } : null;
  }

  /**
   * Contrôle de l'enveloppe (cas 4, étape 7c) : les triangles hors enveloppe (monde, 9 nombres chacun) sont couverts d'une
   * hachure colorée — hachure ET couleur, jamais la couleur seule — ; le point le plus défavorable reçoit un anneau et
   * une étiquette ; chaque seuil de hauteur saisi est tracé en pointillé à son altitude autour du projet. `null` efface.
   */
  poserControleEnveloppe(c: { readonly hors: readonly number[]; readonly point: Vec3 | null; readonly texte: string; readonly seuils: readonly { readonly z: number; readonly texte: string }[]; readonly emprise: { min: Vec3; max: Vec3 } | null } | null): void {
    vider(this.groupeEnveloppe);
    for (const e of this.etiquettesEnveloppe) e.el.remove();
    this.etiquettesEnveloppe = [];
    if (c) {
      const etiquette = (texte: string, point: Vec3, classe: string): void => {
        const el = document.createElement("div");
        el.className = `planche-etiquette ${classe}`;
        el.textContent = texte;
        this.etiquettesDom.append(el);
        this.etiquettesEnveloppe.push({ el, point });
      };
      if (c.hors.length >= 9) {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute([...c.hors], 3));
        // Coordonnées de hachure : projection sur un plan oblique (pas de 0,25 m), lisible quelle que soit l'orientation.
        const uvs: number[] = [];
        for (let i = 0; i < c.hors.length; i += 3) {
          const x = c.hors[i]!;
          const y = c.hors[i + 1]!;
          const z = c.hors[i + 2]!;
          uvs.push(0, (x + y + z) / 0.25);
        }
        g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
        const hachure = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: COULEUR_HORS_ENVELOPPE, map: this.textureHachure(), side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
        hachure.renderOrder = 2;
        hachure.name = "hors-enveloppe";
        this.groupeEnveloppe.add(hachure);
      }
      if (c.point) {
        const anneau = new THREE.Points(new THREE.BufferGeometry().setFromPoints([v3(c.point)]), new THREE.PointsMaterial({ color: COULEUR_HORS_ENVELOPPE, size: 14, sizeAttenuation: false, depthTest: false }));
        anneau.renderOrder = 3;
        this.groupeEnveloppe.add(anneau);
        etiquette(c.texte, c.point, "planche-etiquette-enveloppe");
      }
      if (c.emprise) {
        const { min, max } = c.emprise;
        const pas = this.metresParPixel(this.cible);
        for (const s of c.seuils) {
          const pts = [v3({ x: min.x, y: min.y, z: s.z }), v3({ x: max.x, y: min.y, z: s.z }), v3({ x: max.x, y: max.y, z: s.z }), v3({ x: min.x, y: max.y, z: s.z }), v3({ x: min.x, y: min.y, z: s.z })];
          const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: COULEUR_NIVEAU, dashSize: pas * 8, gapSize: pas * 5 }));
          l.computeLineDistances();
          l.frustumCulled = false;
          this.groupeEnveloppe.add(l);
          etiquette(s.texte, { x: max.x, y: min.y, z: s.z }, "planche-etiquette-seuil");
        }
      }
    }
    this.rendre();
  }

  /**
   * Diagramme solaire 3D (F17, lot 2) : courses (la journée choisie en pointillé), lignes des heures et cercle d'horizon
   * en pointillé fin, points cardinaux, soleil du moment relié au centre, poignée bleue du rayon. Les textes sont
   * traduits par l'interface. `null` efface. Affichage seul : rien n'entre dans le modèle.
   */
  poserDiagrammeSolaire(d: {
    readonly centre: Vec3;
    readonly horizon: readonly Vec3[];
    readonly courses: readonly { readonly points: readonly Vec3[]; readonly couleur: string; readonly pointille: boolean; readonly texte: string }[];
    readonly heures: readonly { readonly points: readonly Vec3[]; readonly texte: string; readonly etiquette: Vec3 }[];
    readonly cardinaux: readonly { readonly texte: string; readonly point: Vec3 }[];
    readonly soleil: { readonly point: Vec3; readonly texte: string } | null;
    readonly poignee: { readonly point: Vec3; readonly texte: string };
  } | null): void {
    vider(this.groupeDiagrammeSolaire);
    for (const e of this.etiquettesDiagrammeSolaire) e.el.remove();
    this.etiquettesDiagrammeSolaire = [];
    if (d) {
      const etiquette = (texte: string, point: Vec3, classe: string, couleur?: string): void => {
        const el = document.createElement("div");
        el.className = `planche-etiquette ${classe}`;
        el.textContent = texte;
        if (couleur) el.style.color = couleur;
        this.etiquettesDom.append(el);
        this.etiquettesDiagrammeSolaire.push({ el, point });
      };
      const pas = this.metresParPixel(v3(d.centre));
      const ligne = (pts: readonly Vec3[], couleur: string, pointille: boolean, largeur = 1): void => {
        if (pts.length < 2) return;
        const g = new THREE.BufferGeometry().setFromPoints(pts.map(v3));
        const l = new THREE.Line(g, pointille ? new THREE.LineDashedMaterial({ color: couleur, dashSize: pas * 7, gapSize: pas * 5, linewidth: largeur }) : new THREE.LineBasicMaterial({ color: couleur, linewidth: largeur }));
        if (pointille) l.computeLineDistances();
        l.frustumCulled = false;
        this.groupeDiagrammeSolaire.add(l);
      };
      ligne(d.horizon, "#8a8f8c", false);
      for (const h of d.heures) {
        ligne(h.points, "#8a8f8c", true);
        etiquette(h.texte, h.etiquette, "planche-etiquette-diagramme-heure");
      }
      for (const c of d.courses) {
        ligne(c.points, c.couleur, c.pointille, 2);
        const haut = c.points.reduce<Vec3 | null>((a, b) => (!a || b.z > a.z ? b : a), null);
        if (haut) etiquette(c.texte, haut, "planche-etiquette-diagramme-course", c.couleur);
      }
      for (const k of d.cardinaux) etiquette(k.texte, k.point, "planche-etiquette-diagramme-cardinal");
      if (d.soleil) {
        ligne([d.centre, d.soleil.point], "#e0a800", true);
        const s = new THREE.Points(new THREE.BufferGeometry().setFromPoints([v3(d.soleil.point)]), new THREE.PointsMaterial({ color: "#f5c518", size: 18, sizeAttenuation: false, depthTest: false }));
        s.renderOrder = 3;
        this.groupeDiagrammeSolaire.add(s);
        etiquette(d.soleil.texte, d.soleil.point, "planche-etiquette-diagramme-soleil");
      }
      const p = new THREE.Points(new THREE.BufferGeometry().setFromPoints([v3(d.poignee.point)]), new THREE.PointsMaterial({ color: COULEUR_NIVEAU, size: 14, sizeAttenuation: false, depthTest: false }));
      p.renderOrder = 3;
      p.name = "poignee-diagramme-solaire";
      this.groupeDiagrammeSolaire.add(p);
      etiquette(d.poignee.texte, d.poignee.point, "planche-etiquette-diagramme-rayon");
    }
    this.rendre();
  }

  /**
   * Grille d'analyse et carte des heures d'ensoleillement (F17, socle 0 et lot 3). `grille` : un point bleu par point de
   * la grille ; `carte` : un carré par point, de l'aire qu'il représente, posé sur sa face, à la couleur de sa classe.
   * Poignée bleue du pas de la grille. `null` efface. Affichage seul : rien n'entre dans le modèle.
   */
  poserAnalyseSolaire(d: {
    readonly mode: "grille" | "carte";
    readonly points: readonly { readonly position: Vec3; readonly normale: Vec3; readonly cote: number; readonly couleur?: string }[];
    readonly poignee: { readonly point: Vec3; readonly texte: string } | null;
    /** (F17, lot 5) Objets du projet, dessinés en arêtes ocre tiretées par-dessus la carte (affichage seul). */
    readonly contours?: readonly { readonly positions: readonly number[]; readonly triangles: readonly number[] }[];
  } | null): void {
    vider(this.groupeAnalyse);
    for (const e of this.etiquettesAnalyse) e.el.remove();
    this.etiquettesAnalyse = [];
    if (d && d.points.length > 0) {
      if (d.mode === "grille") {
        const g = new THREE.BufferGeometry().setFromPoints(d.points.map((q) => v3(q.position)));
        const p = new THREE.Points(g, new THREE.PointsMaterial({ color: COULEUR_NIVEAU, size: 6, sizeAttenuation: false, depthTest: true }));
        p.renderOrder = 2;
        p.name = "grille-analyse";
        this.groupeAnalyse.add(p);
      } else {
        const positions: number[] = [];
        const couleurs: number[] = [];
        const c = new THREE.Color();
        for (const q of d.points) {
          const n = new THREE.Vector3(q.normale.x, q.normale.y, q.normale.z).normalize();
          const u = Math.abs(n.z) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1).cross(n).normalize();
          const w = new THREE.Vector3().crossVectors(n, u).normalize();
          const h = q.cote / 2;
          const o = v3(q.position).addScaledVector(n, 0.01);
          const coins = [[-h, -h], [h, -h], [h, h], [-h, h]].map(([a, b]) => o.clone().addScaledVector(u, a!).addScaledVector(w, b!));
          for (const k of [0, 1, 2, 0, 2, 3]) positions.push(coins[k]!.x, coins[k]!.y, coins[k]!.z);
          c.set(q.couleur ?? COULEUR_NIVEAU);
          for (let k = 0; k < 6; k++) couleurs.push(c.r, c.g, c.b);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
        g.setAttribute("color", new THREE.Float32BufferAttribute(couleurs, 3));
        const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.92, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
        m.renderOrder = 2;
        m.name = "carte-analyse";
        this.groupeAnalyse.add(m);
      }
    }
    for (const c of d?.contours ?? []) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute([...c.positions], 3));
      g.setIndex([...c.triangles]);
      const l = new THREE.LineSegments(new THREE.EdgesGeometry(g, 20), new THREE.LineDashedMaterial({ color: COULEUR_PROJET_ANALYSE, dashSize: 0.6, gapSize: 0.4, depthTest: false }));
      g.dispose();
      l.computeLineDistances();
      l.renderOrder = 3;
      l.name = "projet-analyse";
      this.groupeAnalyse.add(l);
    }
    if (d?.poignee) {
      const p = new THREE.Points(new THREE.BufferGeometry().setFromPoints([v3(d.poignee.point)]), new THREE.PointsMaterial({ color: COULEUR_NIVEAU, size: 14, sizeAttenuation: false, depthTest: false }));
      p.renderOrder = 3;
      p.name = "poignee-pas-grille";
      this.groupeAnalyse.add(p);
      const el = document.createElement("div");
      el.className = "planche-etiquette planche-etiquette-diagramme-rayon";
      el.textContent = d.poignee.texte;
      this.etiquettesDom.append(el);
      this.etiquettesAnalyse.push({ el, point: d.poignee.point });
    }
    this.rendre();
  }

  /**
   * Zones thermiques et parois typées (F17, lot 7 ; maquettes f17-lot7a et f17-lot7b). `zones` : sol de chaque local zoné,
   * teinté à la couleur de sa zone ; `parois` : pied de chaque paroi verticale du local choisi, à la couleur de son genre,
   * en tirets si elle est proposée, en trait plein si elle est confirmée, avec sa lettre (jamais la couleur seule). Toucher
   * la lettre choisit la paroi. `null` efface. Affichage seul : rien n'entre dans le modèle.
   */
  poserZonesThermiques(d: {
    readonly zones: readonly { readonly contour: readonly Vec3[]; readonly couleur: string }[];
    readonly parois: readonly { readonly cle: string; readonly a: Vec3; readonly b: Vec3; readonly couleur: string; readonly lettre: string; readonly confirmee: boolean; readonly libelle: string; readonly genre: string; readonly choisie: boolean }[];
    readonly onChoisir: (cle: string) => void;
  } | null): void {
    vider(this.groupeZonesThermiques);
    for (const e of this.marquesParois) e.el.remove();
    this.marquesParois = [];
    if (d) {
      for (const z of d.zones) {
        if (z.contour.length < 3) continue;
        const forme = new THREE.Shape(z.contour.map((q) => new THREE.Vector2(q.x, q.y)));
        const g = new THREE.ShapeGeometry(forme);
        g.translate(0, 0, (z.contour[0]?.z ?? 0) + 0.005);
        const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: z.couleur, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
        m.renderOrder = 2;
        m.name = "zone-thermique";
        this.groupeZonesThermiques.add(m);
      }
      const pas = this.metresParPixel(this.cible);
      for (const p of d.parois) {
        const pts = [v3({ ...p.a, z: p.a.z + 0.02 }), v3({ ...p.b, z: p.b.z + 0.02 })];
        const mat = p.confirmee ? new THREE.LineBasicMaterial({ color: p.couleur, linewidth: 3 }) : new THREE.LineDashedMaterial({ color: p.couleur, dashSize: pas * 14, gapSize: pas * 8 });
        const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat);
        if (!p.confirmee) l.computeLineDistances();
        l.frustumCulled = false;
        l.renderOrder = 3;
        l.name = p.confirmee ? "paroi-confirmee" : "paroi-proposee";
        this.groupeZonesThermiques.add(l);
        const el = document.createElement("div");
        el.className = `planche-marque-controle${p.choisie ? " planche-marque-controle-courant" : ""}`;
        el.textContent = p.lettre;
        el.style.background = "rgba(255, 255, 255, 1)";
        el.style.color = p.couleur;
        el.style.borderColor = p.couleur;
        el.style.cursor = "pointer";
        el.title = p.libelle;
        el.setAttribute("role", "button");
        el.setAttribute("aria-label", p.libelle);
        el.dataset["plancheParoi"] = p.cle;
        el.dataset["genre"] = p.genre;
        el.dataset["etat"] = p.confirmee ? "confirmee" : "proposee";
        el.addEventListener("pointerdown", (e) => {
          e.stopPropagation();
          d.onChoisir(p.cle);
        });
        this.etiquettesDom.append(el);
        this.marquesParois.push({ el, point: { x: (p.a.x + p.b.x) / 2, y: (p.a.y + p.b.y) / 2, z: (p.a.z + p.b.z) / 2 + 0.02 } });
      }
    }
    this.rendre();
  }

  /** Texture d'une hachure : une ligne noire par période, répétée. */
  private textureHachure(): THREE.Texture {
    const deja = this.texturesHachure.get("ligne");
    if (deja) return deja;
    const c = document.createElement("canvas");
    c.width = 4;
    c.height = 16;
    const x = c.getContext("2d");
    if (x) {
      x.fillStyle = "rgb(255,255,255)";
      x.fillRect(0, 0, 4, 16);
      x.fillStyle = "rgb(0,0,0)";
      x.fillRect(0, 0, 4, 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.NearestFilter;
    this.texturesHachure.set("ligne", tex);
    return tex;
  }

  /** Guides, cotes, textes, plans de coupe (lot 4) ; les annotations sélectionnées sont en couleur de sélection / orange. */
  /** Textures des fonds calés (cas 4, lot C4, étape 1), gardées d'une mise à jour à l'autre tant que l'image ne change pas. */
  private texturesFonds = new Map<string, { cle: string; texture: THREE.Texture }>();

  /**
   * (F12, lot 5a) Texture d'une matière par son empreinte : répétée, en couleurs sRGB, gardée d'une mise à jour à l'autre.
   * (Lot 5c) L'image vient de la copie de la Planche quand elle y est, et du serveur sinon ou en mieux : le dérivé qui
   * couvre les pixels utiles à l'écran pour la face la plus proche (réévalué à chaque mise à jour du modèle).
   */
  private textureMatiere(t: TextureMatiere, image: string | null, groupes: readonly GroupeTexture[]): { texture: THREE.Texture; chargee: boolean; enAttente: Set<THREE.MeshLambertMaterial> } {
    let x = this.texturesMatieres.get(t.empreinte);
    if (!x) {
      const texture = new THREE.Texture();
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = 4;
      x = { texture, chargee: false, cle: null, demandee: null, copie: null, enAttente: new Set(), groupes, besoin: null, charger: () => undefined };
      this.texturesMatieres.set(t.empreinte, x);
    }
    const entree = x;
    entree.groupes = groupes;
    const poser = (img: HTMLImageElement, cle: string) => {
      if (this.texturesMatieres.get(t.empreinte) !== entree) return;
      entree.texture.image = img;
      entree.texture.needsUpdate = true;
      entree.chargee = true;
      entree.cle = cle;
      for (const m of entree.enAttente) {
        m.color.set("#ffffff");
        m.map = entree.texture;
        m.needsUpdate = true;
      }
      entree.enAttente.clear();
      this.rendre();
    };
    const charger = (url: string, cle: string) => {
      entree.demandee = cle;
      new THREE.ImageLoader().load(url, (img) => {
        if (entree.demandee === cle) poser(img, cle);
      }, undefined, () => {
        if (entree.demandee === cle) entree.demandee = entree.cle;
      });
    };
    entree.charger = charger;
    // La copie de la Planche se (re)charge quand elle change, tant qu'aucune image du serveur ne l'a remplacée (en ligne,
    // le dérivé ou l'original servis restent préférés, lot 5c).
    const copie = image ? `${image.length}:${image.slice(-48)}` : null;
    if (image && copie !== entree.copie && (entree.cle === null || entree.cle === "planche")) {
      entree.copie = copie;
      charger(image, "planche");
    } else if (image && !entree.chargee && entree.demandee === null) charger(image, "planche");
    entree.besoin = null;
    this.resoudreResolution(entree);
    return entree;
  }

  /**
   * (F12, lot 5c) Demande au serveur l'image qui couvre les pixels utiles à l'écran pour la face texturée la plus proche ;
   * rien n'est redemandé tant que ce besoin ne change pas. Appelée à chaque mise à jour du modèle et après chaque
   * mouvement de caméra (un rapprochement remplace un petit dérivé par un plus grand).
   */
  private resoudreResolution(entree: EntreeTextureMatiere): void {
    const resoudre = this.rappels.resoudreTexture;
    if (!resoudre) return;
    const t = entree.groupes[0]?.t;
    if (!t) return;
    const besoin = Math.max(0, ...entree.groupes.map((g) => besoinPixels(Math.max(g.t.largeur, g.t.hauteur), this.pixelsParMetreFaces(g.faces), this.moteur.getPixelRatio())));
    if (besoin === entree.besoin) return;
    entree.besoin = besoin;
    void resoudre(t.empreinte, besoin).then((s) => {
      // Une réponse arrivée après un nouveau besoin est périmée : seule celle du besoin courant est posée.
      if (!s || this.texturesMatieres.get(t.empreinte) !== entree || entree.besoin !== besoin) return;
      if (s.cle === entree.cle || s.cle === entree.demandee) return;
      // Une image du serveur ne remplace la copie de la Planche que si c'est un dérivé ou l'original (pas la bibliothèque).
      if (entree.cle === "planche" && s.cle === "bibliotheque") return;
      entree.charger(s.url, s.cle);
    });
  }

  /** (F12, lot 5c) Après un rendu, réévalue la résolution des textures servies une fois la caméra immobile. */
  private planifierResolution(): void {
    if (!this.rappels.resoudreTexture || this.texturesMatieres.size === 0) return;
    window.clearTimeout(this.minuterieResolution);
    this.minuterieResolution = window.setTimeout(() => {
      for (const x of this.texturesMatieres.values()) this.resoudreResolution(x);
    }, DELAI_RESOLUTION_MS);
  }

  /** (F12, lot 5c) Pixels d'écran par mètre au point de ces faces le plus proche de la caméra (sommet, bord ou intérieur). */
  private pixelsParMetreFaces(faces: readonly FaceVisible[]): number {
    const c = this.camera.position;
    const proche = pointLePlusProcheDesFaces(faces, { x: c.x, y: c.y, z: c.z });
    return proche ? 1 / this.metresParPixel(proche) : 0;
  }

  /** (F12, lot 5c) Source chargée de chaque texture (recette) : empreinte → « planche », « original », « 1k.webp »… */
  sourcesTextures(): Record<string, string | null> {
    const r: Record<string, string | null> = {};
    for (const [e, x] of this.texturesMatieres) r[e] = x.cle;
    return r;
  }

  /** (F12, lot 6) Largeur en pixels de l'image chargée pour chaque texture (recette : la copie réduite est bien dessinée). */
  largeursTextures(): Record<string, number | null> {
    const r: Record<string, number | null> = {};
    for (const [e, x] of this.texturesMatieres) r[e] = x.chargee ? ((x.texture.image as { width?: number } | null)?.width ?? null) : null;
    return r;
  }

  /** (F12, lot 7b) Coloris dessinés (recette) : « empreinte|filtre » de chaque lot de faces texturées colorées. */
  colorisAffiches(): string[] {
    return this.facesTexturees.filter((m) => m.userData["coloris"]).map((m) => `${m.userData["texture"] as string}|${m.userData["coloris"] as string}`);
  }

  /** (F12, lot 5a) Faces texturées dessinées (recette : contrôle du rendu) : empreinte → nombre de faces. */
  facesTextureesAffichees(): Record<string, number> {
    const n: Record<string, number> = {};
    for (const m of this.facesTexturees) {
      const e = m.userData["texture"] as string | undefined;
      if (e) n[e] = (n[e] ?? 0) + ((m.userData["faces"] as number | undefined) ?? 0);
    }
    return n;
  }

  private textureFond(id: string, image: string): THREE.Texture {
    const cle = `${image.length}:${image.slice(-48)}`;
    const deja = this.texturesFonds.get(id);
    if (deja && deja.cle === cle) return deja.texture;
    deja?.texture.dispose();
    const texture = new THREE.TextureLoader().load(image, () => this.rendre());
    texture.colorSpace = THREE.SRGBColorSpace;
    this.texturesFonds.set(id, { cle, texture });
    return texture;
  }

  private majAnnotations(modele: Modele, selection: readonly string[]): void {
    this.etiquettesARejuger();
    vider(this.groupeAnnotations);
    for (const e of this.etiquettesFixes) e.el.remove();
    this.etiquettesFixes = [];
    for (const e of this.etiquettesLocaux) e.el.remove();
    this.etiquettesLocaux = [];
    for (const e of this.etiquettesNiveaux) e.el.remove();
    const niveauxAvant = this.etiquettesNiveaux;
    this.etiquettesNiveaux = [];
    const a = modele.annotations;
    if (!a) return;
    const sel = new Set(selection);
    const pas = this.metresParPixel(this.cible);
    const tirets = (couleur: string, pts: Vec3[], taille = 8): THREE.Line => {
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map(v3)), new THREE.LineDashedMaterial({ color: couleur, dashSize: pas * taille, gapSize: pas * (taille * 0.6) }));
      l.computeLineDistances();
      l.frustumCulled = false;
      return l;
    };
    const plein = (couleur: string, pts: Vec3[]): THREE.Line => new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map(v3)), new THREE.LineBasicMaterial({ color: couleur }));
    const eclate = this.visiteActive ? null : this.eclate;
    const etages = eclate && this.modeleSource ? this.analyserEclate(this.modeleSource) : null;
    /** Étages éclatés : les tracés ajoutés depuis `debut` suivent leur groupe pendant un glisser. */
    const suivre = (debut: number, groupe: string | null | undefined): void => {
      if (groupe) for (const o of this.groupeAnnotations.children.slice(debut)) o.userData["groupe"] = groupe;
    };
    /** Traits montrés ou cachés avec leur étiquette : ils restent dessinés un par un. */
    const traitsSuivis = new Set<THREE.Object3D>();
    // Choisie seule, une annotation reste lisible derrière une face ; dans une sélection multiple (Tout sélectionner), non.
    const seule = sel.size === 1;
    const etiquette = (texte: string, point: Vec3, classe: string, jugement?: Etiquette["jugement"], groupe?: string): void => {
      const el = document.createElement("div");
      el.className = `planche-etiquette ${classe}`;
      el.textContent = texte;
      this.etiquettesDom.append(el);
      this.etiquettesFixes.push({ el, point, groupe, ...(jugement ? { jugement } : {}) });
    };
    // Une cote ou un texte dont le composant n'est pas affiché ne l'est pas non plus.
    const affiche = Object.keys(a.cotes).length || Object.keys(a.textes).length ? (this.indexAffiche ??= creerIndexAffiche(modele, this.geometrie)) : null;
    const cs = (id: string, defaut: string): string => (sel.has(id) ? COULEUR_SELECTION : defaut);
    // (C2, D4b) Police, hauteur (relative aux 2,5 mm par défaut) et alignement d'un texte ou d'une cote, sur l'étiquette.
    const styler = (st: StyleTexte): void => {
      const el = this.etiquettesFixes[this.etiquettesFixes.length - 1]?.el;
      if (!el) return;
      if (st.police) el.style.fontFamily = st.police === "serif" ? "serif" : st.police === "mono" ? "monospace" : "sans-serif";
      if (st.hauteurTexte) el.style.fontSize = `${st.hauteurTexte / 2.5}em`;
      if (st.alignement) el.style.textAlign = st.alignement === "gauche" ? "left" : st.alignement === "droite" ? "right" : "center";
      if (st.police) el.dataset["plancheStylePolice"] = st.police;
    };
    for (const g of Object.values(a.guides)) {
      if (!this.options.guides) break;
      const c = cs(g.id, "#222222");
      if (g.genre === "ligne") {
        const L = 1000;
        const d = v3(g.direction);
        this.groupeAnnotations.add(tirets(c, [{ x: g.origine.x - d.x * L, y: g.origine.y - d.y * L, z: g.origine.z - d.z * L }, { x: g.origine.x + d.x * L, y: g.origine.y + d.y * L, z: g.origine.z + d.z * L }]));
        if (g.nom) etiquette(g.nom, g.origine, "planche-etiquette-file");
      } else if (g.genre === "segment") {
        this.groupeAnnotations.add(tirets(c, [g.origine, g.fin]));
        // (C2, D4b) Une file de trame nommée porte son nom à son origine.
        if (g.nom) etiquette(g.nom, g.origine, "planche-etiquette-file");
      }
      else {
        const r = pas * 5;
        const o = g.origine;
        this.groupeAnnotations.add(plein(c, [{ x: o.x - r, y: o.y, z: o.z }, { x: o.x + r, y: o.y, z: o.z }]), plein(c, [{ x: o.x, y: o.y - r, z: o.z }, { x: o.x, y: o.y + r, z: o.z }]), plein(c, [{ x: o.x, y: o.y, z: o.z - r }, { x: o.x, y: o.y, z: o.z + r }]));
      }
    }
    // Cas 4, lot C1, étape 2 (D4-F5-038) : battants (traits pleins) et arcs d'ouverture (tirets) des baies, au niveau fini ;
    // dérivés des baies, hors de la géométrie du mur. Mur masqué, ou hors de l'étage isolé : rien.
    const etageVu = this.visiteActive ? null : this.rappels.etage?.() ?? null;
    const reel = eclate && this.modeleSource ? this.modeleSource : modele;
    // La visite se fait à hauteur d'œil : une convention de plan tracée dans l'air n'y a pas de sens.
    for (const w of this.visiteActive ? [] : mursDuModele(reel)) {
      const o = reel.racine.occurrences[w.occurrence];
      if (!w.baies?.length || !o || o.masquee || (etageVu && o.niveau !== etageVu)) continue;
      if (eclate?.etat.traversants === "masques" && etages?.traversants.has(w.occurrence)) continue;
      const groupe = etages ? groupeDeLObjet(etages, eclate!.etat, w.occurrence) : null;
      const c = cs(w.occurrence, "#222222");
      const debut = this.groupeAnnotations.children.length;
      for (const b of w.baies) {
        const tr = traceBaieEclatee(reel, w, b, this.decalagesEclate.get(groupe ?? ""));
        if (!tr) continue;
        for (const [p, q] of tr.battants) this.groupeAnnotations.add(plein(c, [p, q]));
        for (const arc of tr.arcs) this.groupeAnnotations.add(tirets(c, [...arc], 4));
      }
      suivre(debut, groupe);
    }
    // Cas 2, lot 1 (cotation) : géométrie des cotes calculée par le modèle (style, extrémités, format, cote trop courte,
    // orpheline) ; le total d'une chaîne dont la somme affichée diffère est marqué en rouge.
    this.pasAnnotations = pas;
    // Étages éclatés : valeurs et contrôles se lisent sur le modèle reçu ; seule la place du dessin vient du dérivé.
    const controle = Object.keys(a.cotes).length ? controlerCotes(reel, this.precisionCotes) : null;
    const alertes = new Set(controle?.chaines.map((x) => x.total) ?? []);
    for (const c of Object.values(a.cotes)) {
      // Cas 2, lot 4 : une cote ou un texte d'une balise masquée n'est pas dessiné.
      if (baliseMasquee(modele, c.balise)) continue;
      const cotes = sommetsDeLaCote(modele, c);
      if (!coteAffichee(affiche!, c.chemin, cotes)) continue;
      const d = dessinerCote(modele, c, pas, this.precisionCotes, this.separateurCotes, undefined, this.zeroCotes);
      if (!d) continue;
      const vraie = reel.annotations?.cotes[c.id];
      const lue = reel === modele || !vraie ? d : dessinerCote(reel, vraie, pas, this.precisionCotes, this.separateurCotes, undefined, this.zeroCotes) ?? d;
      const groupe = etages ? groupeDeLaCote(etages, eclate!.etat, c.id) ?? undefined : undefined;
      const debut = this.groupeAnnotations.children.length;
      const couleur = cs(c.id, d.orpheline ? "#b3261e" : "#333333");
      for (const l of d.lignes) this.groupeAnnotations.add(d.orpheline ? tirets(couleur, [...l], 5) : plein(couleur, [...l]));
      suivre(debut, groupe);
      const texte = lue.texte;
      etiquette(texte, d.etiquette, `planche-etiquette-cote${d.orpheline ? " est-orpheline" : ""}${alertes.has(c.id) ? " est-alerte" : ""}${sel.has(c.id) ? " est-selectionne" : ""}`, { point: d.etiquette, boite: null, trait: null, choisie: seule && sel.has(c.id) }, groupe);
      const el = this.etiquettesFixes[this.etiquettesFixes.length - 1]?.el;
      if (el) {
        el.dataset["planchePlein"] = lue.plein;
        el.dataset["plancheCote"] = c.id;
      }
      styler(c);
    }
    for (const t of Object.values(a.textes)) {
      if (baliseMasquee(modele, t.balise)) continue;
      if (t.genre === "repere") {
        if (t.entite && !affiche!.entite(t.chemin, t.entite)) continue;
        const trait = plein(cs(t.id, "#333333"), [t.ancre, t.position]);
        this.groupeAnnotations.add(trait);
        if (t.entite) traitsSuivis.add(trait);
        const groupe = etages ? groupeDuTexte(reel, etages, eclate!.etat, t) : null;
        suivre(this.groupeAnnotations.children.length - 1, groupe);
        // Texte libre, sans composant : toujours montré.
        etiquette(t.texte, t.position, `planche-etiquette-texte${sel.has(t.id) ? " est-selectionne" : ""}`, t.entite ? { point: t.ancre, boite: boiteOccurrence(modele, t.entite, t.chemin?.length ? [...t.chemin, t.entite] : undefined), trait, choisie: seule && sel.has(t.id) } : undefined, groupe ?? undefined);
        styler(t);
      } else {
        const el = document.createElement("div");
        el.className = `planche-etiquette planche-etiquette-texte planche-etiquette-ecran${sel.has(t.id) ? " est-selectionne" : ""}`;
        el.textContent = t.texte;
        this.etiquettesDom.append(el);
        this.etiquettesFixes.push({ el, ecran: t.ecran });
        styler(t);
      }
    }
    // Niveaux d'étage (cas 4) : plan de chaque niveau en pointillé autour du dessin, nom et altitude à son coin.
    // Étages éclatés : les pastilles des étages les remplacent (leur plan ne serait plus à l'altitude écrite).
    const niveaux = eclate || this.visiteActive ? [] : niveauxTries(modele);
    if (niveaux.length > 0) {
      const e = empriseNiveaux(modele);
      for (const n of niveaux) {
        const z = n.altitude;
        const coins = [{ x: e.min.x, y: e.min.y, z }, { x: e.max.x, y: e.min.y, z }, { x: e.max.x, y: e.max.y, z }, { x: e.min.x, y: e.max.y, z }];
        if (this.options.plansNiveaux) this.groupeAnnotations.add(tirets(COULEUR_NIVEAU, [...coins, coins[0]!], 7));
        const el = document.createElement("div");
        el.className = "planche-etiquette planche-etiquette-niveau";
        const texte = `${n.nom}  ${texteAltitude(n.altitude)}`;
        el.textContent = texte;
        this.etiquettesDom.append(el);
        this.etiquettesNiveaux.push({ el, nom: n.nom, texte, coins });
      }
      // Autres niveaux (autre Planche, niveau ajouté) : la pile est choisie à neuf dès la prochaine image.
      if (niveauxAvant.length !== niveaux.length || niveauxAvant.some((x, i) => x.texte !== this.etiquettesNiveaux[i]!.texte)) {
        this.pileNiveaux = null;
        this.niveauxOuverts = null;
      }
    }
    // Locaux (cas 4, étape 3) : étiquette liée au centre de la face de sol (numéro, nom, surface), recalculée avec elle.
    for (const l of tableauLocauxGarde(modele).lignes) {
      if (l.centre === null || l.surface === null) continue;
      // Étage pris : seuls ses libellés s'affichent.
      const groupe = etages?.locaux.get(l.local.id);
      if (eclate && eclate.pris !== null && groupe !== eclate.pris) continue;
      const el = document.createElement("div");
      el.className = "planche-etiquette planche-etiquette-local";
      el.style.display = "none";
      el.dataset["plancheEtiquetteLocal"] = l.local.id;
      const entier = `${l.local.numero} · ${l.local.nom}\n${l.surface.toFixed(2).replace(".", ",")} m²`;
      el.textContent = entier;
      this.etiquettesDom.append(el);
      this.etiquettesLocaux.push({ el, point: { ...l.centre, z: l.centre.z + 0.01 }, local: l.local.id, face: l.local.face, niveau: l.niveau?.id ?? null, surface: l.surface, entier, court: l.local.numero, groupe });
    }
    // Au-dessus des libellés de locaux : vue de loin, un libellé couvrirait la pile.
    this.etiquettesDom.append(...this.etiquettesNiveaux.map((e) => e.el));
    // Fonds calés (cas 4, lot C4, étape 1) : image à plat à son altitude, sous le dessin ; points de calage en lettres.
    const fonds = Object.values(a.fonds ?? {});
    for (const id of [...this.texturesFonds.keys()]) if (!fonds.some((f) => f.id === id)) { this.texturesFonds.get(id)!.texture.dispose(); this.texturesFonds.delete(id); }
    for (const [i, f] of fonds.entries()) {
      // Fond redressé (étape 7c) : dans son plan vertical ; sinon à plat, juste sous son altitude.
      const [hg, hd, bd, bg] = coinsFond(f).map((q) => (f.vertical ? pointDuFond(f, q) : { x: q.x, y: q.y, z: f.altitude - 0.002 }));
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute([bg!.x, bg!.y, bg!.z, bd!.x, bd!.y, bd!.z, hd!.x, hd!.y, hd!.z, hg!.x, hg!.y, hg!.z], 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      const mat = new THREE.MeshBasicMaterial({ map: this.textureFond(f.id, f.image), transparent: true, opacity: f.opacite, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 });
      const mesh = new THREE.Mesh(g, mat);
      // Fonds superposés : le dernier de la liste est dessiné au-dessus, comme l'outil Calage le vise (fondVise).
      mesh.renderOrder = -2 + (i + 1) / (fonds.length + 1);
      mesh.userData["fond"] = f.id;
      this.groupeAnnotations.add(mesh);
      for (const p of f.points) {
        etiquette(p.id, pointDuFond(f, versPlan(f.pose, p.pixel)), "planche-etiquette-calage");
        const el = this.etiquettesFixes[this.etiquettesFixes.length - 1]!.el;
        el.dataset["calage"] = `${f.id}:${p.id}`;
      }
    }
    // Réserves de chantier (cas 4, étape 7b) : épingle numérotée (ouverte / levée), le numéro toujours écrit.
    for (const r of Object.values(a.reserves ?? {})) {
      etiquette(String(r.numero), r.point, `planche-etiquette-reserve est-${r.statut}${sel.has(r.id) ? " est-selectionne" : ""}`);
      const el = this.etiquettesFixes[this.etiquettesFixes.length - 1]!.el;
      el.dataset["reserve"] = r.id;
      el.dataset["statut"] = r.statut;
    }
    for (const p of Object.values(a.plansDeCoupe)) {
      if (!this.options.plansDeCoupe) break;
      if (baliseMasquee(modele, p.balise)) continue;
      const couleur = sel.has(p.id) ? "#e8891c" : "#8a8a8a";
      this.groupeAnnotations.add(...rectanglePlan(p.origine, p.u, p.w, p.demiU, p.demiW, couleur, p.inverse ? v3(p.normale).multiplyScalar(-1) : v3(p.normale), pas));
    }
    reunirTraits(this.groupeAnnotations, traitsSuivis);
  }

  /**
   * Raccord des murs (cas 4, lot C1, étape 7 : D4-F5-027) : une marque par jonction non résolue, posée à son lieu, avec
   * son motif au survol (nœud : rouge ; couches incompatibles : orange). Vide : aucune marque.
   */
  poserMarquesJonctions(marques: readonly { readonly point: Vec3; readonly genre: "noeud" | "couches"; readonly motif: string }[]): void {
    for (const e of this.marquesJonctions) e.el.remove();
    this.marquesJonctions = [];
    for (const q of marques) {
      const el = document.createElement("div");
      el.className = `planche-marque-jonction planche-marque-jonction-${q.genre}`;
      el.textContent = "!";
      el.title = q.motif;
      el.setAttribute("role", "img");
      el.setAttribute("aria-label", q.motif);
      el.dataset["plancheMarqueJonction"] = q.genre;
      this.etiquettesDom.append(el);
      this.marquesJonctions.push({ el, point: q.point });
    }
    this.rendre();
  }

  /**
   * Contrôle de la maquette bâtiment (cas 4, suite C1, point 1 : D4-F5-039) : une marque numérotée par point, comme
   * dans le panneau (rouge : la maquette, orange : le niveau), motif au survol ; le point courant est souligné.
   */
  poserMarquesControle(marques: readonly { readonly point: Vec3; readonly numero: number; readonly gravite: "maquette" | "niveau"; readonly courant: boolean; readonly motif: string }[]): void {
    for (const e of this.marquesControle) e.el.remove();
    this.marquesControle = [];
    for (const q of marques) {
      const el = document.createElement("div");
      el.className = `planche-marque-controle planche-marque-controle-${q.gravite}${q.courant ? " planche-marque-controle-courant" : ""}`;
      el.textContent = String(q.numero);
      el.title = q.motif;
      el.setAttribute("role", "img");
      el.setAttribute("aria-label", `${q.numero} · ${q.motif}`);
      el.dataset["plancheMarqueControle"] = q.gravite;
      el.dataset["numero"] = String(q.numero);
      this.etiquettesDom.append(el);
      this.marquesControle.push({ el, point: q.point });
    }
    this.rendre();
  }

  /**
   * F19, lot 4 (maquettes `f19-lot4a-reserve-chez-un-autre.png`, `f19-lot4b-hote.png`) : chaque objet réservé en session
   * encadré à la couleur de son participant, avec « Réservé par … · depuis … » ; le sien en pointillé. Liste vide : rien.
   */
  poserReservations(liste: readonly { readonly objet: string; readonly couleur: string; readonly texte: string; readonly mien: boolean }[]): void {
    vider(this.groupeReservations);
    for (const e of this.etiquettesReservations) e.el.remove();
    this.etiquettesReservations = [];
    for (const q of liste) {
      const b = this.modele ? boiteOccurrence(this.modele, q.objet) : null;
      if (!b) continue;
      const boite = new THREE.Box3(new THREE.Vector3(b.min.x, b.min.y, b.min.z), new THREE.Vector3(b.max.x, b.max.y, b.max.z));
      const aide = new THREE.Box3Helper(boite, new THREE.Color(q.couleur));
      if (q.mien) {
        aide.material = new THREE.LineDashedMaterial({ color: new THREE.Color(q.couleur), dashSize: 0.2, gapSize: 0.12, depthTest: false });
        aide.computeLineDistances();
      } else (aide.material as THREE.LineBasicMaterial).depthTest = false;
      aide.renderOrder = 4;
      aide.name = `reservation:${q.objet}`;
      this.groupeReservations.add(aide);
      const el = document.createElement("div");
      el.className = "planche-reservation-etiquette";
      el.style.setProperty("--planche-participant", q.couleur);
      el.dataset["plancheReservation"] = q.objet;
      el.dataset["plancheReservationMienne"] = q.mien ? "oui" : "non";
      el.textContent = q.texte;
      this.etiquettesDom.append(el);
      this.etiquettesReservations.push({ el, point: { x: b.min.x, y: b.max.y, z: b.max.z } });
    }
    this.rendre();
  }

  /**
   * Dessiner à plusieurs (cas 4, lot C1, étape 6, D1-F19-034 ; maquette `c1-etape-6a-a-plusieurs.png`) : le curseur de
   * chaque autre participant, nommé et coloré, avec l'inférence qu'il vise et ce qu'il tape dans Mesures ; son tracé en
   * cours en tirets à sa couleur, son volume en cours en transparence. Liste vide : rien.
   */
  poserParticipants(liste: readonly { readonly userId: string; readonly nom: string; readonly couleur: string; readonly point: Vec3 | null; readonly inference: string | null; readonly saisie: string | null; readonly trace: { readonly genre: "trait" | "volume"; readonly points: readonly Vec3[] } | null }[]): void {
    vider(this.groupeParticipants);
    for (const e of this.curseursParticipants) e.el.remove();
    this.curseursParticipants = [];
    const v = (p: Vec3) => new THREE.Vector3(p.x, p.y, p.z);
    for (const q of liste) {
      const t = q.trace;
      if (t && t.points.length >= 2) {
        const pts = t.genre === "volume" ? [...t.points, t.points[0]!] : [...t.points];
        const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map(v)), new THREE.LineDashedMaterial({ color: new THREE.Color(q.couleur), dashSize: 0.15, gapSize: 0.1, depthTest: false }));
        l.computeLineDistances();
        l.renderOrder = 5;
        l.name = `participant:${q.userId}`;
        this.groupeParticipants.add(l);
        if (t.genre === "volume" && t.points.length >= 3) {
          const position: number[] = [];
          for (let i = 1; i + 1 < t.points.length; i++) for (const p of [t.points[0]!, t.points[i]!, t.points[i + 1]!]) position.push(p.x, p.y, p.z);
          const g = new THREE.BufferGeometry();
          g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
          const f = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(q.couleur), transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false, depthTest: false }));
          f.renderOrder = 5;
          this.groupeParticipants.add(f);
        }
      }
      if (!q.point) continue;
      const el = document.createElement("div");
      el.className = "planche-curseur-participant";
      el.style.setProperty("--planche-participant", q.couleur);
      el.dataset["plancheParticipant"] = q.userId;
      const fleche = document.createElement("span");
      fleche.className = "planche-curseur-participant-fleche";
      fleche.setAttribute("aria-hidden", "true");
      const nom = document.createElement("span");
      nom.className = "planche-curseur-participant-nom";
      nom.textContent = q.nom;
      el.append(fleche, nom);
      if (q.inference) {
        const i = document.createElement("span");
        i.className = "planche-curseur-participant-inference";
        i.dataset["plancheParticipantInference"] = "";
        i.textContent = q.inference;
        el.append(i);
      }
      if (q.saisie) {
        const s = document.createElement("span");
        s.className = "planche-curseur-participant-saisie";
        s.dataset["plancheParticipantSaisie"] = "";
        s.textContent = q.saisie;
        el.append(s);
      }
      this.etiquettesDom.append(el);
      this.curseursParticipants.push({ el, point: q.point });
    }
    this.rendre();
  }

  /**
   * F08, lot 0 (maquette `f08-lot0b-info-entite.png`) : sur le panneau sélectionné seul, le sens du fil en tirets orange
   * au milieu de la face du dessus et chaque chant posé en violet. `null` : rien.
   */
  poserReperesPanneau(r: { readonly fil: readonly [Vec3, Vec3]; readonly chants: readonly { readonly cote: string; readonly face: readonly Vec3[] }[] } | null): void {
    vider(this.groupePanneau);
    if (r) {
      const v = (p: Vec3) => new THREE.Vector3(p.x, p.y, p.z);
      const longueur = r.fil[0] && r.fil[1] ? v(r.fil[0]).distanceTo(v(r.fil[1])) : 1;
      const fil = new THREE.Line(new THREE.BufferGeometry().setFromPoints(r.fil.map(v)), new THREE.LineDashedMaterial({ color: COULEUR_FIL_PANNEAU, dashSize: longueur / 14, gapSize: longueur / 22, depthTest: false }));
      fil.computeLineDistances();
      fil.renderOrder = 6;
      fil.name = "panneau:fil";
      this.groupePanneau.add(fil);
      for (const c of r.chants) {
        if (c.face.length < 3) continue;
        const position: number[] = [];
        for (let i = 1; i + 1 < c.face.length; i++) for (const p of [c.face[0]!, c.face[i]!, c.face[i + 1]!]) position.push(p.x, p.y, p.z);
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
        const f = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: COULEUR_CHANT_PANNEAU, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, depthTest: false }));
        f.renderOrder = 6;
        f.name = `panneau:chant:${c.cote}`;
        this.groupePanneau.add(f);
      }
    }
    this.rendre();
  }

  /** Repères du panneau affichés (recette) : fil présent, côtés des chants marqués. */
  reperesPanneauAffiches(): { readonly fil: boolean; readonly chants: readonly string[] } {
    const noms = this.groupePanneau.children.map((c) => c.name);
    return { fil: noms.includes("panneau:fil"), chants: noms.filter((n) => n.startsWith("panneau:chant:")).map((n) => n.slice("panneau:chant:".length)) };
  }

  /**
   * Plan de vol (cas 4, lot C2, volet P, étape 1 ; maquette `c2-p1a-plan-de-vol.png`) : trajectoire dorée, une station
   * numérotée par plan et, pour le plan courant, la pointe de sa visée. On glisse une station pour déplacer la caméra
   * (dans son plan horizontal), sa pointe pour changer la visée ; `surGlisser` est appelé au lâcher. `null` : rien.
   */
  poserPlanDeVol(
    d: {
      readonly trajectoire: readonly Vec3[];
      readonly stations: readonly { readonly position: Vec3; readonly cible: Vec3; readonly titre: string; readonly courant: boolean }[];
      readonly aide: string;
      readonly surChoisir: (i: number) => void;
      readonly surGlisser: (i: number, genre: "station" | "visee", p: Vec3) => void;
    } | null,
  ): void {
    vider(this.groupePlanDeVol);
    for (const e of this.stationsVol) e.el.remove();
    this.stationsVol = [];
    if (!d) return this.rendre();
    const v = (p: Vec3) => new THREE.Vector3(p.x, p.y, p.z);
    if (d.trajectoire.length >= 2) {
      // Tube plutôt qu'un trait : WebGL trace les lignes à 1 pixel ; la maquette montre un ruban lisible.
      const courbe = new THREE.CatmullRomCurve3(d.trajectoire.map(v));
      const l = new THREE.Mesh(new THREE.TubeGeometry(courbe, Math.max(32, d.trajectoire.length * 2), 0.06, 6, false), new THREE.MeshBasicMaterial({ color: COULEUR_PLAN_DE_VOL, depthTest: false, transparent: true, opacity: 0.9 }));
      l.renderOrder = 6;
      l.name = "plan-de-vol";
      this.groupePlanDeVol.add(l);
    }
    d.stations.forEach((s, i) => {
      if (s.courant) {
        const visee = new THREE.Line(new THREE.BufferGeometry().setFromPoints([v(s.position), v(s.cible)]), new THREE.LineDashedMaterial({ color: COULEUR_PLAN_DE_VOL, dashSize: 0.2, gapSize: 0.12, depthTest: false }));
        visee.computeLineDistances();
        visee.renderOrder = 6;
        this.groupePlanDeVol.add(visee);
      }
      const station = this.poignee(`${i + 1}`, s.titre + (s.courant ? ` · ${d.aide}` : ""), s.courant ? "planche-station-vol planche-station-vol-courante" : "planche-station-vol", s.position, i, "station", d);
      station.dataset["plancheStationVol"] = String(i + 1);
      if (s.courant) {
        const pointe = this.poignee("", s.titre, "planche-visee-vol", s.cible, i, "visee", d);
        pointe.dataset["plancheViseeVol"] = String(i + 1);
      }
    });
    this.rendre();
  }

  /** Poignée HTML d'une station ou d'une visée : un clic choisit le plan, un glisser le déplace (plan horizontal du point). */
  private poignee(texte: string, titre: string, classe: string, point: Vec3, i: number, genre: "station" | "visee", d: { readonly surChoisir: (i: number) => void; readonly surGlisser: (i: number, genre: "station" | "visee", p: Vec3) => void }): HTMLDivElement {
    const el = document.createElement("div");
    el.className = classe;
    el.textContent = texte;
    el.title = titre;
    el.setAttribute("role", "button");
    el.setAttribute("aria-label", titre);
    // Titre déjà dans la langue de l'écran, avec le nom saisi de la vue : jamais retraduit.
    el.setAttribute("translate", "no");
    this.etiquettesDom.append(el);
    const entree: { el: HTMLDivElement; point: Vec3 } = { el, point };
    this.stationsVol.push(entree);
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      el.setPointerCapture(e.pointerId);
      const cadre = this.canvas.getBoundingClientRect();
      let bouge = false;
      const surPlan = (ev: PointerEvent): Vec3 | null => {
        const r = this.rayon({ x: ev.clientX - cadre.left, y: ev.clientY - cadre.top });
        if (Math.abs(r.direction.z) < 1e-6) return null;
        const k = (point.z - r.origine.z) / r.direction.z;
        if (!(k > 0)) return null;
        return { x: r.origine.x + r.direction.x * k, y: r.origine.y + r.direction.y * k, z: point.z };
      };
      const deplacer = (ev: PointerEvent) => {
        const p = surPlan(ev);
        if (!p) return;
        bouge = true;
        entree.point = p;
        this.placerEtiquettes();
      };
      const lacher = (ev: PointerEvent) => {
        el.removeEventListener("pointermove", deplacer);
        el.removeEventListener("pointerup", lacher);
        el.removeEventListener("pointercancel", lacher);
        el.removeEventListener("lostpointercapture", lacher);
        if (bouge && ev.type === "pointerup") d.surGlisser(i, genre, entree.point);
        else d.surChoisir(i);
      };
      el.addEventListener("pointermove", deplacer);
      el.addEventListener("pointerup", lacher);
      el.addEventListener("pointercancel", lacher);
      el.addEventListener("lostpointercapture", lacher);
    });
    return el;
  }

  /**
   * Vignettes du story-board : la vue rendue depuis chaque caméra, réduite (image JPEG en `data:`), puis la caméra de
   * travail est rendue telle quelle. Synchrone : chaque image est lue juste après son rendu.
   */
  vignettes(cameras: readonly { readonly position: Vec3; readonly cible: Vec3; readonly champDeVision: number; readonly verticales?: boolean }[], largeur = 128, hauteur = 80): string[] {
    const avant = this.etatCamera();
    const trajet = this.transition;
    const toile = document.createElement("canvas");
    toile.width = largeur;
    toile.height = hauteur;
    const ctx = toile.getContext("2d");
    const sortie: string[] = [];
    const masque = this.groupePlanDeVol.visible;
    this.groupePlanDeVol.visible = false;
    try {
      for (const c of cameras) {
        this.appliquerScene({ ...c, projection: "perspective" });
        this.camera.updateMatrixWorld();
        this.eclairerDepuisCamera();
        this.peindre();
        if (!ctx) {
          sortie.push("");
          continue;
        }
        const src = this.moteur.domElement;
        const ratio = largeur / hauteur;
        const sw = Math.min(src.width, src.height * ratio);
        const sh = sw / ratio;
        ctx.drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, 0, 0, largeur, hauteur);
        sortie.push(toile.toDataURL("image/jpeg", 0.8));
      }
    } finally {
      this.groupePlanDeVol.visible = masque;
      this.appliquerScene(avant);
      this.transition = trajet;
    }
    return sortie;
  }

  /** Stations du plan de vol posées dans la vue (recette). */
  stationsPlanDeVol(): number {
    return this.stationsVol.filter((e) => e.el.dataset["plancheStationVol"]).length;
  }

  /** Curseurs (texte affiché) et tracés des autres participants (recette). */
  participantsAffiches(): { readonly curseurs: readonly string[]; readonly traces: number } {
    return { curseurs: this.curseursParticipants.map((e) => e.el.textContent ?? ""), traces: this.groupeParticipants.children.filter((c) => c instanceof THREE.Line).length };
  }

  /**
   * (F07, lot 2 : D4-F5-008) Montre une baie choisie dans le tableau des menuiseries : contour de son trou (et ses
   * diagonales) à la couleur de la sélection, repère posé au centre ; `null` efface. Rien n'entre dans le modèle.
   */
  poserBaieMontree(b: { readonly trou: readonly Vec3[]; readonly repere: string } | null): void {
    for (const o of [...this.groupeBaieMontree.children]) {
      this.groupeBaieMontree.remove(o);
      if (o instanceof THREE.Line) o.geometry.dispose();
    }
    for (const e of this.marqueBaie) e.el.remove();
    this.marqueBaie = [];
    if (b && b.trou.length === 4) {
      const materiau = new THREE.LineBasicMaterial({ color: COULEUR_SELECTION, depthTest: false });
      const [a, c, d, e] = b.trou as [Vec3, Vec3, Vec3, Vec3];
      this.groupeBaieMontree.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(b.trou.map(v3)), materiau));
      this.groupeBaieMontree.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([v3(a), v3(d), v3(c), v3(e)]), materiau));
      const centre = { x: (a.x + c.x + d.x + e.x) / 4, y: (a.y + c.y + d.y + e.y) / 4, z: (a.z + c.z + d.z + e.z) / 4 };
      const el = document.createElement("div");
      el.className = "planche-marque-baie";
      el.textContent = b.repere;
      el.dataset["plancheBaieMontree"] = b.repere;
      this.etiquettesDom.append(el);
      this.marqueBaie.push({ el, point: centre });
    }
    this.rendre();
  }

  poserMarquesContourC24(points: readonly { readonly point: Vec3; readonly titre: string }[]): void {
    for (const x of this.marquesContourC24) x.el.remove();
    this.marquesContourC24 = points.map(({point,titre}) => {
      const el=document.createElement("div");
      el.className="planche-marque-baie";
      el.dataset["plancheContourOuvert"]=titre;
      el.textContent=titre;
      el.setAttribute("aria-hidden","true");
      el.style.pointerEvents="none";
      this.etiquettesDom.append(el);
      return {el,point};
    });
    this.rendre();
  }

  private ajouterPastille(point: Vec3, variante?: "gras", couleur?: string): void {
    if (this.pastilles.some((q) => Math.hypot(q.point.x - point.x, q.point.y - point.y, q.point.z - point.z) < 1e-9)) return;
    const el = document.createElement("div");
    el.className = variante ? `planche-point-reference planche-point-reference-${variante}` : "planche-point-reference";
    if (couleur) el.style.color = couleur;
    this.surcouche.append(el);
    this.pastilles.push({ el, point });
  }

  /** Projection des étiquettes (appelée à chaque rendu). */
  private placerEtiquettes(): void {
    for (const q of this.pastilles) {
      const p = this.versEcran(q.point);
      if (!p) q.el.style.display = "none";
      else Object.assign(q.el.style, { display: "block", left: `${p.x}px`, top: `${p.y}px` });
    }
    for (const e of [...this.etiquettesFixes, ...this.etiquettesApercu, ...this.etiquettesEnveloppe, ...this.etiquettesDiagrammeSolaire, ...this.etiquettesAnalyse, ...this.marquesParois, ...this.marquesJonctions, ...this.marqueBaie, ...this.marquesContourC24, ...this.marquesControle, ...this.curseursParticipants, ...this.etiquettesReservations, ...this.etiquettesReseaux, ...this.stationsVol]) {
      const glisse = e.groupe ? this.glisseEclate.get(e.groupe) : undefined;
      const point = e.point && glisse ? { x: e.point.x + glisse.x, y: e.point.y + glisse.y, z: e.point.z + glisse.z } : e.point;
      const p = e.cachee ? null : point ? this.versEcran(point) : e.ecran ?? null;
      if (!p || p.x < -200 || p.y < -200 || p.x > this.largeur + 200 || p.y > this.hauteur + 200) {
        e.el.style.display = "none";
        continue;
      }
      Object.assign(e.el.style, { display: "block", left: `${p.x}px`, top: `${p.y}px` });
    }
    this.placerEtiquettesLocaux();
    this.placerNiveaux();
    this.ecouteurRendu?.();
  }

  /** Coins à l'écran des niveaux qui se voient : ni derrière la caméra, ni hors de la vue, ni entièrement coupés. */
  private niveauxVisibles(): { readonly e: EtiquetteNiveau; readonly repere: RepereNiveau }[] {
    for (const e of this.etiquettesNiveaux) if (!this.taillesNiveaux.has(e.texte)) this.taillesNiveaux.set(e.texte, { l: e.el.offsetWidth, h: e.el.offsetHeight });
    const garde = this.gardeCoupe();
    return this.etiquettesNiveaux.flatMap((e) => {
      if (!e.coins.some(garde)) return [];
      const taille = this.taillesNiveaux.get(e.texte)!;
      const coins = e.coins.map((c) => this.versEcran(c));
      const vu = [coins[0], coins[this.pileNiveaux?.coin ?? 0]].some((c) => c && c.x > -taille.l && c.x < this.largeur && c.y > 0 && c.y < this.hauteur + taille.h);
      return vu ? [{ e, repere: { coins, ...taille } }] : [];
    });
  }

  private zoneReperes(): ZoneReperes {
    return { largeur: this.largeur, hauteur: this.hauteur, gauche: this.zoneNiveaux.gauche + 8, droite: this.zoneNiveaux.droite + 8 };
  }

  /** Repères de niveau : écartés quand ils se gênent. À chaque image la pile suit ; son côté et son repli attendent la fin du geste. */
  private placerNiveaux(): void {
    window.clearTimeout(this.minuterieNiveaux);
    if (this.etiquettesNiveaux.length === 0) {
      this.traitsNiveaux.style.display = "none";
      this.boutonNiveaux.hidden = true;
      return;
    }
    if (this.niveauxOuverts && !this.niveauxOuverts.equals(this.camera.matrixWorld)) this.niveauxOuverts = null;
    if (!this.pileNiveaux) this.choisirPileNiveaux();
    this.dessinerNiveaux();
    this.planifierPileNiveaux();
  }

  private planifierPileNiveaux(): void {
    this.minuterieNiveaux = window.setTimeout(() => {
      if (this.estManipulee()) return this.planifierPileNiveaux();
      const avant = this.pileNiveaux;
      this.choisirPileNiveaux();
      const apres = this.pileNiveaux!;
      if (!avant || avant.cote !== apres.cote || avant.coin !== apres.coin || avant.inverse !== apres.inverse || avant.replie !== apres.replie) this.dessinerNiveaux();
      this.etiquettesDom.dataset["planchePileNiveaux"] = `${apres.cote}${apres.replie ? " replie" : ""}`;
    }, DELAI_PILE_NIVEAUX_MS);
    delete this.etiquettesDom.dataset["planchePileNiveaux"];
  }

  private choisirPileNiveaux(): void {
    this.zoneNiveaux = this.rappels.margesLibres?.() ?? this.zoneNiveaux;
    this.pileNiveaux = choisirPile(this.niveauxVisibles().map((v) => v.repere), this.zoneReperes(), this.pileNiveaux);
  }

  private ouvrirNiveaux(ouvert: boolean): void {
    this.niveauxOuverts = ouvert ? this.camera.matrixWorld.clone() : null;
    this.dessinerNiveaux();
  }

  private dessinerNiveaux(): void {
    const vus = this.niveauxVisibles();
    const pile = this.pileNiveaux!;
    const ouvert = this.niveauxOuverts !== null;
    const bouton = this.boutonNiveaux;
    const repliable = pile.replie && vus.length >= REPLI_MIN;
    if (repliable) {
      const { texte, nom } = this.rappels.texteNiveaux?.(vus.length - 2, vus[0]!.e.nom, vus.at(-1)!.e.nom, ouvert) ?? { texte: String(vus.length - 2), nom: "" };
      if (bouton.textContent !== texte) bouton.textContent = texte;
      if (bouton.getAttribute("aria-label") !== nom) bouton.setAttribute("aria-label", nom);
      bouton.setAttribute("aria-expanded", String(ouvert));
    }
    bouton.hidden = !repliable;
    if (repliable && !this.taillesNiveaux.has(bouton.textContent!)) this.taillesNiveaux.set(bouton.textContent!, { l: bouton.offsetWidth, h: bouton.offsetHeight });
    const { places, force } = placerReperes(vus.map((v) => v.repere), pile, this.zoneReperes(), this.taillesNiveaux.get(bouton.textContent ?? "") ?? { l: 0, h: 0 }, ouvert);
    const montres = new Set<HTMLElement>();
    const poser = (el: HTMLElement, x: number, y: number) => {
      el.style.transform = `translate(${x}px, ${y}px)`;
      montres.add(el);
    };
    let [lignes, points] = ["", ""];
    for (const { rang, x, y, trait } of places) {
      poser(rang === null ? bouton : vus[rang]!.e.el, x, y);
      if (!trait) continue;
      lignes += `M${trait.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("L")}`;
      const c = trait.at(-1)!;
      points += `M${(c.x - 3).toFixed(1)} ${c.y.toFixed(1)}a3 3 0 1 0 6 0a3 3 0 1 0 -6 0`;
    }
    for (const { el } of this.etiquettesNiveaux) el.style.display = montres.has(el) ? "block" : "none";
    // Pile ouverte : le bouton attend sous le dernier repère, visible seulement au clavier, pour la refermer.
    const dernier = places.at(-1);
    if (repliable && ouvert && dernier) poser(bouton, dernier.x, dernier.y + (this.taillesNiveaux.get(bouton.textContent!)?.h ?? 0) + 3);
    this.traitsNiveaux.style.display = lignes && this.options.plansNiveaux ? "" : "none";
    this.traitsNiveaux.style.opacity = String(force);
    this.traitsNiveaux.children[0]!.setAttribute("d", lignes);
    this.traitsNiveaux.children[1]!.setAttribute("d", points);
  }

  /** Local choisi au panneau Locaux ; `null` : aucun. */
  poserLocalChoisi(id: string | null): void {
    if (this.localChoisi === id) return;
    this.localChoisi = id;
    this.etiquettesARejuger();
    this.rendre();
  }

  /** Modèle, sélection ou local choisi changé : les étiquettes à l'écran datent d'avant, jusqu'au prochain rendu à jour. */
  private etiquettesARejuger(): void {
    this.etiquettesDom.dataset["plancheEtiquettes"] = "en-attente";
  }

  /** Rend observable qu'un rendu a jugé les étiquettes sur la géométrie et la sélection courantes. */
  private signalerEtiquettesJugees(): void {
    if (this.etiquettesDom.dataset["plancheEtiquettes"] === "a-jour" || (this.occultationPerimee && this.etiquettesAJuger())) return;
    this.etiquettesDom.dataset["plancheEtiquettesSelection"] = this.cleSelection;
    this.etiquettesDom.dataset["plancheEtiquettes"] = "a-jour";
  }

  private etiquettesAJuger(): boolean {
    return this.etiquettesLocaux.length > 0 || this.etiquettesFixes.some((e) => e.jugement);
  }

  /**
   * Range ce qui cache dans l'image : les faces dessinées, sauf en rayons X, en filaire, et les matières plus claires que
   * denses (vitrage). Jamais pendant un geste : chaque rendu repousse le calcul, un geste en cours aussi.
   */
  private planifierOccultation(): void {
    window.clearTimeout(this.minuterieOccultation);
    if (!this.occultationPerimee || !this.etiquettesAJuger()) return;
    this.minuterieOccultation = window.setTimeout(() => {
      if (this.geste) {
        this.etiquettesDom.dataset["plancheOccultationsReportees"] = String(++this.occultationsReportees);
        return this.planifierOccultation();
      }
      this.rangerOccultation();
      this.rendre();
    }, DELAI_OCCULTATION_MS);
  }

  private rangerOccultation(): void {
    const o = this.optionsDessinees();
    const caches = o.modeFace === "filaire" || o.rayonsX ? [] : [this.facesRecto, ...this.facesTexturees, ...this.groupeModele.children.filter((x): x is THREE.Mesh => x instanceof THREE.Mesh && matiereCache((x.userData["opacite"] as number | undefined) ?? 0))];
    // Vue éclatée : les groupes d'un même maillage partagent leurs sommets, rangés une seule fois.
    this.occultation = creerOccultation([...new Set(caches.flatMap((m) => (m ? [m.geometry.getAttribute("position").array] : [])))]);
    this.occultationPerimee = false;
    this.etiquettesDom.dataset["plancheOccultations"] = String(++this.occultationsCalculees);
  }

  /** Partie du modèle gardée par la coupe : ce qui est coupé ne cache rien et ne porte plus d'étiquette. */
  private gardeCoupe(): (p: Vec3) => boolean {
    const plans = this.moteur.clippingPlanes;
    return (p) => plans.every((c) => c.distanceToPoint(v3(p)) >= 0);
  }

  /**
   * Cotes et textes à repère (22 décembre 2026) : le texte se voit quand son trait se voit. Une cote est jugée à la place de
   * son texte, un texte à repère à son ancre ; l'objet commenté ne cache jamais sa propre étiquette. Choisie, l'annotation reste
   * derrière une face, pas du côté coupé. Avant le rendu.
   */
  private jugerEtiquettes(): void {
    // Premier affichage : rangé tout de suite, sans quoi les cotes clignoteraient le temps du délai.
    if (this.occultationsCalculees === 0 && !this.geste && this.etiquettesAJuger()) this.rangerOccultation();
    const garde = this.gardeCoupe();
    for (const e of this.etiquettesFixes) {
      const j = e.jugement;
      if (!j) continue;
      const p = garde(j.point) ? this.versEcran(j.point) : null;
      const b = j.boite;
      const propre = (q: Vec3): boolean => b !== null && q.x >= b.min.x - 1e-3 && q.x <= b.max.x + 1e-3 && q.y >= b.min.y - 1e-3 && q.y <= b.max.y + 1e-3 && q.z >= b.min.z - 1e-3 && q.z <= b.max.z + 1e-3;
      e.cachee = !p || (!j.choisie && (this.occultationsCalculees === 0 || this.occultation.masque(this.rayon(p).origine, j.point, (q) => garde(q) && !propre(q))));
      if (j.trait) j.trait.visible = !e.cachee;
    }
  }

  /**
   * Étiquettes des locaux : seulement si le sol du local est affiché (ni masqué, ni hors de l'étage ou de l'isolement, ni
   * coupé) et si son centre se voit depuis la caméra, ou si le local est choisi (panneau Locaux, sol sélectionné seul) ; celles qui se chevauchent passent au numéro seul, puis s'effacent.
   */
  private placerEtiquettesLocaux(): void {
    if (!this.etiquettesLocaux.length) return;
    // Un étage est pris : ses poignées occupent la place des libellés, qui reviennent quand on le lâche.
    if (this.eclate?.pris) {
      for (const e of this.etiquettesLocaux) e.el.style.display = "none";
      return;
    }
    // Premier rangement encore à faire : rien n'est jugé visible, aucune étiquette ne traverse une toiture un instant.
    const jugeable = this.occultationsCalculees > 0;
    const selection = new Set(this.cleSelection ? this.cleSelection.split("|") : []);
    const etage = this.visiteActive ? null : this.rappels.etage?.() ?? null;
    const garde = this.gardeCoupe();
    const vues: { e: EtiquetteLocal; p: Point2; choisie: boolean }[] = [];
    for (const e of this.etiquettesLocaux) {
      // Étage qui glisse : l'étiquette suit, jugée à la place où l'étage a été dessiné.
      const g = e.groupe ? this.glisseEclate.get(e.groupe) : undefined;
      const rang = this.solsAffiches.has(e.face) && !(etage && e.niveau && e.niveau !== etage) && garde(e.point) ? this.versEcran(e.point) : null;
      const p = rang && g ? this.versEcran({ x: e.point.x + g.x, y: e.point.y + g.y, z: e.point.z + g.z }) : rang;
      const dansVue = p && p.x >= -200 && p.y >= -200 && p.x <= this.largeur + 200 && p.y <= this.hauteur + 200;
      const sol = e.point.z;
      const choisie = e.local === this.localChoisi || (selection.size === 1 && selection.has(e.face));
      if (dansVue && (choisie || (jugeable && !this.occultation.masque(this.rayon(rang!).origine, e.point, (q) => garde(q) && !(q.z >= sol && q.z <= sol + REVETEMENT_DE_SOL_MAX))))) vues.push({ e, p, choisie });
      else e.el.style.display = "none";
    }
    this.mesurerEtiquettesLocaux(vues.map((v) => v.e));
    const formes = rangerEtiquettes(vues.map(({ e, p, choisie }) => ({ ...p, priorite: choisie ? Infinity : e.surface, entier: this.taillesLocaux.get(e.entier)!, court: this.taillesLocaux.get(e.court)! })));
    for (const [i, { e, p }] of vues.entries()) {
      const forme = formes[i]!;
      if (forme === "aucune") {
        e.el.style.display = "none";
        continue;
      }
      const texte = forme === "entier" ? e.entier : e.court;
      if (e.el.textContent !== texte) e.el.textContent = texte;
      Object.assign(e.el.style, { display: "block", left: `${p.x}px`, top: `${p.y}px` });
    }
  }

  /** Mesure les textes jamais mesurés, en une seule mise en page. */
  private mesurerEtiquettesLocaux(etiquettes: readonly EtiquetteLocal[]): void {
    const essais = [...new Set(etiquettes.flatMap((e) => [e.entier, e.court]))].filter((x) => !this.taillesLocaux.has(x)).map((texte) => {
      const el = document.createElement("div");
      el.className = "planche-etiquette planche-etiquette-local";
      el.style.visibility = "hidden";
      el.textContent = texte;
      this.etiquettesDom.append(el);
      return { texte, el };
    });
    for (const { texte, el } of essais) this.taillesLocaux.set(texte, { l: el.offsetWidth, h: el.offsetHeight });
    for (const { el } of essais) el.remove();
  }

  /** Emprise (monde) de la géométrie visible, ou null si la Planche est vide. */
  emprise(): { min: Vec3; max: Vec3 } | null {
    const pts: Vec3[] = [];
    for (const a of this.geometrie.aretes) pts.push(a.a, a.b);
    for (const f of this.geometrie.faces) pts.push(...f.exterieur);
    if (pts.length === 0) return null;
    const min = { x: Infinity, y: Infinity, z: Infinity };
    const max = { x: -Infinity, y: -Infinity, z: -Infinity };
    for (const p of pts) {
      min.x = Math.min(min.x, p.x);
      min.y = Math.min(min.y, p.y);
      min.z = Math.min(min.z, p.z);
      max.x = Math.max(max.x, p.x);
      max.y = Math.max(max.y, p.y);
      max.z = Math.max(max.z, p.z);
    }
    return { min, max };
  }

  /** Témoin de la géométrie affichée, y compris isolement, variantes et niveaux. */
  lireInventaireVisible(): { faces: ReadonlySet<string>; occurrences: ReadonlySet<string> } {
    if (this.inventaireVisible) return this.inventaireVisible;
    const faces = new Set<string>();
    const occurrences = new Set<string>();
    const entrer = (ch: readonly string[] = []) => {
      for (let i = 1; i <= ch.length; i++) occurrences.add(cleOccurrenceMetre(ch.slice(0, i)));
    };
    // Les ouvrages masqués par la vue éclatée restent dans l'inventaire : aucun métré ne dépend de l'éclatement.
    const g = this.geometrieComplete ?? this.geometrie;
    for (const f of g.faces) { faces.add(cleFaceMetre(f.id, f.cheminOccurrence ?? [])); entrer(f.cheminOccurrence); }
    for (const a of g.aretes) entrer(a.cheminOccurrence);
    return this.inventaireVisible = { faces, occurrences };
  }

  surlignerNomenclature(faces: readonly string[] = [], occurrences: readonly string[] = []): void {
    this.facesMetres = new Set(faces); this.occurrencesMetres = new Set(occurrences);
    this.majSurlignageNomenclature();
    this.rendre();
  }

  private majSurlignageNomenclature(): void {
    vider(this.groupeNomenclature);
    if (!this.facesMetres.size && !this.occurrencesMetres.size) return;
    const de = (ch: readonly string[] = []) => {
      for (let i = ch.length; i > 0; i--) if (this.occurrencesMetres.has(cleOccurrenceMetre(ch.slice(0, i)))) return true;
      return false;
    };
    const faces = this.geometrie.faces.filter((f) => de(f.cheminOccurrence) || this.facesMetres.has(cleFaceMetre(f.id, f.cheminOccurrence ?? [])));
    const aretes = this.occurrencesMetres.size ? this.geometrie.aretes.filter((a) => de(a.cheminOccurrence)) : [];
    if (faces.length) this.groupeNomenclature.add(new THREE.Mesh(geometrieFaces(faces), new THREE.MeshBasicMaterial({
      color: "#b45309", transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    })));
    if (aretes.length) this.groupeNomenclature.add(new THREE.LineSegments(geometrieSegments(aretes.map((a) => [a.a, a.b] as const)),
      new THREE.LineBasicMaterial({ color: "#b45309" })));
  }

  /** Surcouches de l'outil : sélection et survol, aperçu, inférence, cadre de sélection. */
  majSurcouche(vue: VueOutil | null, selection: readonly string[]): void {
    this.surcouche3D = [vue, selection];
    vider(this.groupeSelection);
    vider(this.groupeApercu);
    for (const e of this.etiquettesApercu) e.el.remove();
    this.etiquettesApercu = [];
    for (const q of this.pastilles) q.el.remove();
    this.pastilles = [];
    const cle = [...(vue?.selection ?? selection)].join("|");
    if (cle !== this.cleSelection && this.modele) {
      this.cleSelection = cle;
      this.majAnnotations(this.modele, cle ? cle.split("|") : []);
    }
    const choisis = new Set(vue?.selection ?? selection);
    const survoles = new Set((vue?.survol ?? []).filter((id) => !choisis.has(id)));
    for (const [ids, couleur, opacite] of [
      [choisis, COULEUR_SELECTION, 0.35],
      [survoles, COULEUR_SURVOL, 0.18],
    ] as const) {
      if (ids.size === 0) continue;
      const faces = this.geometrie.faces.filter((f) => ids.has(f.id));
      const aretes = this.geometrie.aretes.filter((a) => ids.has(a.id));
      // Face sélectionnée (SketchUp) : sa couleur reste visible sous une trame de points bleus fixée à l'écran ;
      // une face survolée garde le voile bleu léger.
      if (faces.length) this.groupeSelection.add(new THREE.Mesh(geometrieFaces(faces), ids === choisis ? this.materiauTrame() : new THREE.MeshBasicMaterial({ color: couleur, transparent: true, opacity: opacite, side: THREE.DoubleSide, depthWrite: false })));
      if (aretes.length) this.groupeSelection.add(new THREE.LineSegments(geometrieSegments(aretes.map((a) => [a.a, a.b] as const)), new THREE.LineBasicMaterial({ color: couleur, depthTest: false })));
    }
    // Objets sélectionnés : boîte englobante (bleue ; rouge si l'objet est verrouillé, §5.6).
    if (this.modele) {
      const c = contexte(this.modele, this.rappels.dans?.());
      for (const id of choisis) {
        const occ = c.occurrences[id];
        if (!occ) continue;
        const b = boiteOccurrence(this.modele, id);
        if (!b) continue;
        const boite = new THREE.Box3(v3(b.min), v3(b.max));
        const couleur = new THREE.Color(occ.verrouille ? "#d0342c" : COULEUR_SELECTION);
        const ici = this.pivots.length ? this.pointDeVue().ouvert ?? [] : [];
        const tournant = this.pivots.length ? objetFaceCamera(this.modele, [...ici, id], ici) : null;
        // Face à la caméra : la boîte réelle de l'objet tourne avec lui, une boîte d'axes fixes grossirait à chaque pas.
        const aide = tournant ? new THREE.LineSegments(new THREE.EdgesGeometry(boiteEn(boite)), new THREE.LineBasicMaterial({ color: couleur })) : new THREE.Box3Helper(boite, couleur);
        if (tournant) aide.userData["pivot"] = { objet: tournant, angle: 0 } satisfies Pivot;
        (aide.material as THREE.LineBasicMaterial).depthTest = false;
        this.groupeSelection.add(aide);
      }
    }
    this.inference = vue?.inference && vue.inference.type !== "aucune" ? vue.inference : null;
    // (Cas 2, lot 2, n° 17) Presque accroché : signalé près du point, jamais corrigé.
    this.presque = vue?.inference?.presque ?? null;
    if (vue) {
      const lineaire = vue.inference && INFERENCES_LINEAIRES.has(vue.inference.type);
      const direction = lineaire ? vue.inference!.direction : undefined;
      const directionUnitaire = direction ? v3(direction).normalize() : null;
      // Une ligne d'aperçu prend la couleur de l'inférence seulement si elle est elle-même parallèle à la direction
      // inférée (la ligne en cours de tracé l'est par construction ; une arête dont on glisse une extrémité, non).
      const parallele = (l: readonly Vec3[]): boolean => {
        if (!directionUnitaire) return !!lineaire;
        const a = l[0] as Vec3;
        const b = l[l.length - 1] as Vec3;
        const u = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z);
        const n = u.length();
        if (n < 1e-9) return false;
        return Math.abs(u.dot(directionUnitaire)) / n > 0.9999;
      };
      // Une extrusion produit un montant par sommet. Soumettre les traits consécutifs de même
      // couleur en un lot, dans l'ordre d'origine ; les pointillés gardent leur propre métrique.
      let couleurLot: string | null = null;
      let segments: [Vec3, Vec3][] = [];
      const poserLot = () => {
        if (!segments.length || couleurLot === null) return;
        this.groupeApercu.add(new THREE.LineSegments(geometrieSegments(segments), new THREE.LineBasicMaterial({ color: couleurLot, depthTest: false })));
        segments = [];
      };
      for (const l of vue.apercu.lignes) {
        if (l.length < 2) continue;
        const couleur = vue.apercu.teinte ?? ((l.length === 2 ? parallele(l) : !!lineaire) ? vue.inference!.couleur : "#000000");
        if (couleur !== couleurLot) { poserLot(); couleurLot = couleur; }
        for (let i = 1; i < l.length; i++) segments.push([l[i - 1]!, l[i]!]);
      }
      poserLot();
      // Trajet en pointillé (Sélection : de la position d'origine de l'extrémité glissée au curseur).
      for (const l of vue.apercu.pointilles ?? []) {
        if (l.length < 2) continue;
        const fin = l[l.length - 1] as Vec3;
        const ligne = new THREE.Line(new THREE.BufferGeometry().setFromPoints(l.map(v3)), new THREE.LineDashedMaterial({ color: vue.apercu.teinte ?? "#5b7468", dashSize: this.metresParPixel(fin) * 6, gapSize: this.metresParPixel(fin) * 4, depthTest: false }));
        ligne.computeLineDistances();
        this.groupeApercu.add(ligne);
      }
      // Poignées d'extrémité (Sélection) : carrés pleins, taille écran constante, toujours visibles.
      if (vue.apercu.points && vue.apercu.points.length) {
        const poignees = new THREE.Points(new THREE.BufferGeometry().setFromPoints(vue.apercu.points.map(v3)), new THREE.PointsMaterial({ color: vue.apercu.teinte ?? COULEUR_SELECTION, size: 10, sizeAttenuation: false, depthTest: false }));
        poignees.renderOrder = 10;
        this.groupeApercu.add(poignees);
      }
      if (vue.apercu.faces.length) {
        // Lot 10a (EX-PREV-02) : les trous de l'aperçu sont rendus (une face trouée tirée montre ses trous).
        const trous = vue.apercu.trous ?? [];
        const faces: FaceVisible[] = vue.apercu.faces
          .map((f, i) => ({ id: `apercu-${i}`, exterieur: f, trous: (trous[i] ?? []).filter((b) => b.length >= 3), normale: normaleNewell(f) }))
          .filter((f) => f.exterieur.length >= 3);
        this.groupeApercu.add(this.maillageApercu(faces));
      }
      // Ligne d'inférence pointillée (depuis le point de départ ou un point de référence).
      const inf = this.inference;
      if (inf?.origineLigne) {
        // Pointillé persistant : prolongé de 60 px au-delà du curseur et en deçà de son origine, pour rester visible même quand
        // le segment en cours prend la couleur de l'axe et le recouvre. Couleur de l'axe (ou magenta) ; noir sinon.
        const couleurPointille = INFERENCES_LINEAIRES.has(inf.type) ? inf.couleur : "#000000";
        const mpp = this.metresParPixel(inf.point);
        const dir = inf.direction ? v3(inf.direction).normalize() : v3(inf.point).sub(v3(inf.origineLigne)).normalize();
        const marge = dir.clone().multiplyScalar(mpp * 60);
        const debut = v3(inf.origineLigne).sub(marge);
        const fin = v3(inf.point).add(marge);
        const ligne = new THREE.Line(new THREE.BufferGeometry().setFromPoints([debut, fin]), new THREE.LineDashedMaterial({ color: couleurPointille, dashSize: mpp * 2, gapSize: mpp * 4, depthTest: false }));
        ligne.computeLineDistances();
        ligne.renderOrder = 9;
        this.groupeApercu.add(ligne);
        this.ajouterPastille(inf.origineLigne);
      }
      // Même longueur : un trait de repère au milieu de l'arête de référence et du segment en cours.
      if (vue.egaliteLongueur) {
        for (const [a, b] of [vue.egaliteLongueur.a, vue.egaliteLongueur.b]) {
          const A = v3(a);
          const B = v3(b);
          const M = A.clone().add(B).multiplyScalar(0.5);
          const u = B.clone().sub(A).normalize();
          const vers = this.camera.position.clone().sub(M).normalize();
          const n = new THREE.Vector3().crossVectors(u, vers).normalize().multiplyScalar(this.metresParPixel(M) * 13);
          const tic = new THREE.Line(new THREE.BufferGeometry().setFromPoints([M.clone().sub(n), M.clone().add(n)]), new THREE.LineBasicMaterial({ color: "#ff8c00", depthTest: false }));
          tic.renderOrder = 11;
          this.groupeApercu.add(tic);
        }
      }
      const trace = vue.apercu.lignes.find((l) => l.length === 2);
      if (trace && vue.inference) this.ajouterPastille(trace[0] as Vec3);
      // Angle droit (Ligne perpendiculaire à une arête) : petit carré à l'intersection, taille écran constante.
      if (vue.angleDroit && vue.inference) {
        const { sommet, u, v } = vue.angleDroit;
        const k = this.metresParPixel(sommet) * 12;
        const S = v3(sommet);
        const U = v3(u).multiplyScalar(k);
        const V = v3(v).multiplyScalar(k);
        const carre = new THREE.Line(new THREE.BufferGeometry().setFromPoints([S.clone().add(U), S.clone().add(U).add(V), S.clone().add(V)]), new THREE.LineBasicMaterial({ color: vue.inference.couleur, depthTest: false }));
        carre.renderOrder = 10;
        this.groupeApercu.add(carre);
        // Point d'intersection en gras : se repère d'un coup d'œil sur la ligne rose.
        this.ajouterPastille(sommet, "gras", vue.inference.couleur);
      }
      // Sommets de référence (déjà posés ou survolés) : anneaux noirs, comme SketchUp.
      for (const q of vue.references ?? []) this.ajouterPastille(q);
      for (const e of vue.apercu.etiquettes ?? []) {
        const el = document.createElement("div");
        const extension = vue.apercu.teinte === TEINTE_APERCU_EXTENSION;
        el.className = `planche-etiquette planche-etiquette-apercu${extension ? " planche-etiquette-extension" : ""}`;
        // (F10, lot 1) Teinte propre d'un outil du cœur (boîte hors-tout du Mètre en bleu, arête en rouge) : cadre plein.
        if (vue.apercu.teinte && !extension) Object.assign(el.style, { color: vue.apercu.teinte, border: `1px solid ${vue.apercu.teinte}`, borderRadius: "5px", padding: "0.1rem 0.45rem", background: "#ffffff", opacity: "1", fontWeight: "700" });
        el.textContent = e.texte;
        this.etiquettesDom.append(el);
        this.etiquettesApercu.push({ el, point: e.point });
      }
      if (vue.apercu.plan) {
        const p = vue.apercu.plan;
        this.groupeApercu.add(...rectanglePlan(p.origine, p.u, p.w, p.demiU, p.demiW, p.couleur, v3(p.normale), this.metresParPixel(p.origine)));
      }
      if (vue.apercu.rapporteur) {
        const r = vue.apercu.rapporteur;
        const rayon = this.metresParPixel(r.centre) * 70;
        const n = v3(r.normale).normalize();
        const u = v3(r.depart).normalize();
        const w = new THREE.Vector3().crossVectors(n, u);
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i <= 72; i++) {
          const a = (i / 72) * Math.PI * 2;
          pts.push(v3(r.centre).add(u.clone().multiplyScalar(rayon * Math.cos(a))).add(w.clone().multiplyScalar(rayon * Math.sin(a))));
        }
        this.groupeApercu.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: r.couleur, depthTest: false })));
        for (let i = 0; i < 24; i++) {
          const a = (i / 24) * Math.PI * 2;
          const k = i % 6 === 0 ? 0.8 : 0.9;
          const p1 = v3(r.centre).add(u.clone().multiplyScalar(rayon * k * Math.cos(a))).add(w.clone().multiplyScalar(rayon * k * Math.sin(a)));
          const p2 = v3(r.centre).add(u.clone().multiplyScalar(rayon * Math.cos(a))).add(w.clone().multiplyScalar(rayon * Math.sin(a)));
          this.groupeApercu.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([p1, p2]), new THREE.LineBasicMaterial({ color: r.couleur, depthTest: false })));
        }
      }
      this.majCadre(vue.apercu.cadre ?? null);
      this.majContour(vue.apercu.contour ?? null);
    } else {
      this.majCadre(null);
      this.majContour(null);
    }
    this.majInfobulle();
    this.rendre();
  }

  private majCadre(c: VueOutil["apercu"]["cadre"] | null): void {
    if (!c) {
      this.cadre.style.display = "none";
      return;
    }
    const x0 = Math.min(c.de.x, c.a.x);
    const y0 = Math.min(c.de.y, c.a.y);
    Object.assign(this.cadre.style, { display: "block", left: `${x0}px`, top: `${y0}px`, width: `${Math.abs(c.a.x - c.de.x)}px`, height: `${Math.abs(c.a.y - c.de.y)}px` });
    this.cadre.dataset["genre"] = c.genre;
  }

  /** Contour du Lasso (écran) : trait plein en fenêtre, pointillé en croisée ; carré rouge au premier point (relevé). */
  private majContour(c: VueOutil["apercu"]["contour"] | null): void {
    const premier = c?.points[0];
    if (!c || !premier) {
      this.contourSvg.style.display = "none";
      return;
    }
    this.contourSvg.style.display = "block";
    this.contourSvg.dataset["genre"] = c.genre;
    this.contourLigne.setAttribute("points", c.points.map((p) => `${p.x},${p.y}`).join(" "));
    this.contourDepart.setAttribute("x", String(premier.x - 4));
    this.contourDepart.setAttribute("y", String(premier.y - 4));
  }

  private majInfobulle(): void {
    const plein = !this.tactile && this.dernierEcran ? this.valeurPleineSous(this.dernierEcran) : null;
    if (plein && this.dernierEcran) {
      this.infobulle.textContent = plein;
      Object.assign(this.infobulle.style, { display: "block", left: `${this.dernierEcran.x + 16}px`, top: `${this.dernierEcran.y + 18}px` });
      return;
    }
    const inf = this.inference;
    const presque = this.presque;
    if (presque && this.dernierEcran) {
      const ecart = presque.genre === "angle-droit" ? `${presque.ecart.toFixed(1).replace(".", ",")}°` : `${Math.round(presque.ecart * 1000)} mm`;
      this.infobulle.textContent = t(`planche.presque.${presque.genre}`, { ecart });
      this.infobulle.dataset["presque"] = presque.genre;
      Object.assign(this.infobulle.style, { display: "block", left: `${this.dernierEcran.x + 16}px`, top: `${this.dernierEcran.y + 18}px` });
      return;
    }
    delete this.infobulle.dataset["presque"];
    if (!inf || !inf.libelle.fr || !this.dernierEcran) {
      this.infobulle.style.display = "none";
      return;
    }
    this.infobulle.textContent = inf.libelle.fr;
    Object.assign(this.infobulle.style, { display: "block", left: `${this.dernierEcran.x + 16}px`, top: `${this.dernierEcran.y + 18}px` });
  }

  private placerMarqueur(): void {
    const inf = this.inference;
    const e = inf ? this.versEcran(inf.point) : null;
    if (!inf || !e) {
      this.marqueur.style.display = "none";
      return;
    }
    this.marqueur.dataset["type"] = inf.type;
    Object.assign(this.marqueur.style, { display: "block", left: `${e.x}px`, top: `${e.y}px`, color: inf.couleur });
  }

  rendre(): void {
    if (this.demande) return;
    this.demande = requestAnimationFrame((maintenant) => {
      this.demande = 0;
      this.dessinerImage(maintenant, () => {
        this.camera.updateMatrixWorld();
        this.ajusterProche();
        this.ajusterAxes();
        this.eclairerDepuisCamera();
        this.jugerEtiquettes();
        if (this.lecteurVisite) {
          this.tournerVersCamera(this.cameraRendue());
          this.lecteurVisite.rendreImage();
        } else this.peindre();
        libererZonesLointaines(this.moteur, OCTETS_ZONES_MAX.ordinateur);
        this.dessinerLoupe();
        this.placerMarqueur();
        this.placerEtiquettes();
        this.signalerEtiquettesJugees();
        this.placerJeuxVoisins();
        this.majTriade();
        if (!this.transition) this.recalerCotes();
        this.placerEchelle();
        this.planifierResolution();
        this.planifierOccultation();
        this.planifierFaceCamera();
      });
      this.signalerRegard();
    });
  }

  private signalerRegard(): void {
    const incline = this.regardTropIncline();
    if (incline === this.inclineeSignalee) return;
    this.inclineeSignalee = incline;
    this.rappels.regardTropIncline?.(incline);
  }

  /** Affiche ou masque l'échelle graphique (n° 29) ; elle n'a de sens qu'en projection parallèle exacte. */
  poserEchelleGraphique(active: boolean): void {
    this.echelleActive = active;
    this.rendre();
  }

  get echelleGraphiqueActive(): boolean {
    return this.echelleActive;
  }

  private placerEchelle(): void {
    const ppm = this.pixelsParMetre();
    const e = this.echelleActive && ppm !== null ? echelleGraphique(ppm) : null;
    if (!e) {
      this.echelleDom.style.display = "none";
      return;
    }
    const sep = (x: number) => String(Math.round(x * 1000) / 1000).replace(".", ",");
    this.echelleDom.style.display = "block";
    this.echelleDom.dataset["longueur"] = String(e.longueur);
    this.echelleDom.dataset["denominateur"] = String(Math.round(e.denominateur));
    const barre = document.createElement("div");
    barre.className = "planche-l8-echelle-barre";
    barre.style.width = `${e.pixels}px`;
    // Graduations 0, L/4, L/2, L : trois cases alternées, la dernière deux fois plus longue.
    [25, 25, 50].forEach((part, i) => {
      const s = document.createElement("span");
      s.className = i % 2 === 0 ? "planche-l8-echelle-plein" : "planche-l8-echelle-vide";
      s.style.width = `${part}%`;
      barre.append(s);
    });
    const graduations = document.createElement("div");
    graduations.className = "planche-l8-echelle-graduations";
    graduations.style.width = `${e.pixels}px`;
    for (const g of e.graduations) {
      const s = document.createElement("span");
      s.style.left = `${(g / e.longueur) * 100}%`;
      s.textContent = g === e.longueur ? `${sep(g)} m` : sep(g);
      graduations.append(s);
    }
    const nominale = document.createElement("small");
    nominale.textContent = t("planche.l8.echelle.nominale", { n: String(Math.round(e.denominateur)) });
    this.echelleDom.replaceChildren(barre, graduations, nominale);
  }

  /**
   * Loupe d'accrochage (cas 2, lot 1, D2-F2-017) : copie agrandie (×LOUPE_FACTEUR) de l'image juste rendue autour du
   * doigt, posée au-dessus de lui pour qu'il ne la cache pas, avec la mire au centre. Lue dans le même tour que le rendu
   * (le tampon WebGL n'est pas conservé ensuite).
   */
  private dessinerLoupe(): void {
    const p = this.loupeEn;
    if (!p) {
      this.loupeCanvas.remove();
      return;
    }
    if (!this.loupeCanvas.isConnected) this.surcouche.append(this.loupeCanvas);
    const ctx = this.loupeCanvas.getContext("2d");
    if (!ctx) return;
    const ratio = this.canvas.width / Math.max(1, this.canvas.clientWidth);
    const cote = (TAILLE_LOUPE / LOUPE_FACTEUR) * ratio;
    ctx.clearRect(0, 0, TAILLE_LOUPE, TAILLE_LOUPE);
    ctx.save();
    ctx.beginPath();
    ctx.arc(TAILLE_LOUPE / 2, TAILLE_LOUPE / 2, TAILLE_LOUPE / 2 - 1, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(this.canvas, p.x * ratio - cote / 2, p.y * ratio - cote / 2, cote, cote, 0, 0, TAILLE_LOUPE, TAILLE_LOUPE);
    ctx.restore();
    const c = TAILLE_LOUPE / 2;
    ctx.strokeStyle = "rgba(0, 0, 0, 0.75)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(c - 10, c);
    ctx.lineTo(c + 10, c);
    ctx.moveTo(c, c - 10);
    ctx.lineTo(c, c + 10);
    ctx.stroke();
    const haut = p.y - TAILLE_LOUPE - 40 < 0 ? p.y + 40 : p.y - TAILLE_LOUPE - 40;
    Object.assign(this.loupeCanvas.style, { left: `${p.x - TAILLE_LOUPE / 2}px`, top: `${haut}px` });
  }

  private majLoupe(p: Point2 | null): void {
    this.loupeEn = p && this.rappels.loupe?.() ? p : null;
    if (!this.loupeEn) this.loupeCanvas.remove();
    this.rendre();
  }

  /** Après un zoom, les extrémités et le choix « cote trop courte » suivent la nouvelle échelle (cas 2, lot 1). */
  private recalerCotes(): void {
    const m = this.modele;
    if (!m || !m.annotations || Object.keys(m.annotations.cotes).length === 0 || this.pasAnnotations <= 0) return;
    const pas = this.metresParPixel(this.cible);
    if (Math.abs(pas / this.pasAnnotations - 1) < 0.2) return;
    this.majAnnotations(m, this.cleSelection ? this.cleSelection.split("|") : []);
    this.rendre();
  }

  /** ±0,00 du projet (hors du modèle) : les cotes d'altitude posées à la main le lisent. */
  majZeroCotes(zero: ZeroProjet): void {
    const z = this.zeroCotes;
    if (z && z.altitude === zero.altitude && z.systemeVertical === zero.systemeVertical && z.statut === zero.statut) return;
    this.zeroCotes = zero;
    if (this.modele) {
      this.majAnnotations(this.modele, this.cleSelection ? this.cleSelection.split("|") : []);
      this.rendre();
    }
  }

  /** (Cas 2, lot 1) Précision d'affichage et séparateur des valeurs de cote. */
  majFormatCotes(precision: number, separateur: "." | ","): void {
    if (precision === this.precisionCotes && separateur === this.separateurCotes) return;
    this.precisionCotes = precision;
    this.separateurCotes = separateur;
    if (this.modele) {
      this.majAnnotations(this.modele, this.cleSelection ? this.cleSelection.split("|") : []);
      this.rendre();
    }
  }

  /** Valeur pleine d'une cote sous le pointeur (survol de son étiquette), sinon null. */
  private valeurPleineSous(p: Point2): string | null {
    const r = this.etiquettesDom.getBoundingClientRect();
    for (const e of this.etiquettesFixes) {
      const plein = e.el.dataset["planchePlein"];
      if (!plein || e.el.style.display === "none") continue;
      const b = e.el.getBoundingClientRect();
      const x = p.x + r.left;
      const y = p.y + r.top;
      if (x >= b.left && x <= b.right && y >= b.top && y <= b.bottom) return plein;
    }
    return null;
  }

  /**
   * Ancre de la triade dans le coin haut droit (24 novembre 2026, demande du maître d'ouvrage) : centrée sur l'axe vertical
   * des boutons de la colonne de droite (`x`, px dans la vue) et posée juste au-dessus de la colonne (`bas` : haut de la
   * colonne). `null` : place par défaut (réserves fixes).
   */
  ancrerTriade(ancre: { x: number; bas: number } | null): void {
    const a = this.ancreTriade;
    if (a === ancre || (a && ancre && Math.abs(a.x - ancre.x) < 0.5 && Math.abs(a.bas - ancre.bas) < 0.5)) return;
    this.ancreTriade = ancre;
    this.majTriade();
  }

  /** Préférences de la triade d'orientation et sa légende (repère représenté), données par la Planche. */
  poserTriade(prefs: PreferencesTriade, libelle: string): void {
    this.triade = { prefs, libelle };
    this.majTriade();
  }

  /** Segments courants de la triade (repère de travail ou du modèle, vu par la caméra). */
  private segmentsTriade(): SegmentTriade[] {
    const r = this.triade.prefs.represente === "modele" ? null : this.repereTravail;
    // Verticales droites : la caméra du rendu regarde à l'horizontale, X et Y s'y confondraient ; le regard, lui, garde sa pente.
    const inverse = this.camera.quaternion.clone().invert();
    const axes = r ?? { x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 }, z: { x: 0, y: 0, z: 1 } };
    return segmentsTriade(axes, (d) => {
      const v = new THREE.Vector3(d.x, d.y, d.z).applyQuaternion(inverse);
      return { x: v.x, y: v.y, z: v.z };
    });
  }

  /** Place occupée par la triade (px, zone de la vue) ; `null` si elle est masquée. */
  boiteTriade(): { x: number; y: number; taille: number } | null {
    const s = this.triadeSvg;
    return this.triade.prefs.visible ? { x: parseFloat(s.style.left) || 0, y: parseFloat(s.style.top) || 0, taille: Number(s.getAttribute("width")) } : null;
  }

  private majTriade(): void {
    const { prefs, libelle } = this.triade;
    const svg = this.triadeSvg;
    svg.style.display = prefs.visible ? "" : "none";
    if (!prefs.visible) return;
    const ancree = prefs.coin !== "haut-droite" ? null : this.ancreTriade ? placerTriadeAncree(this.ancreTriade, this.largeur) : this.largeur <= 760 ? placerTriadeSansColonne(this.largeur) : null;
    const p = ancree ?? placerTriade(prefs.coin, this.largeur, this.hauteur, RESERVES_TRIADE);
    // Même dessin (viewBox inchangée), simplement réduit quand la triade est ancrée près du bord.
    svg.setAttribute("width", String(ancree?.taille ?? TAILLE_TRIADE));
    svg.setAttribute("height", String(ancree?.taille ?? TAILLE_TRIADE));
    svg.style.left = `${p.x}px`;
    svg.style.top = `${p.y}px`;
    svg.setAttribute("data-represente", prefs.represente);
    const NS = "http://www.w3.org/2000/svg";
    const enfants: SVGElement[] = [];
    const titre = document.createElementNS(NS, "title");
    titre.textContent = libelle;
    enfants.push(titre);
    const fond = document.createElementNS(NS, "circle");
    fond.setAttribute("r", String(TAILLE_TRIADE / 2 - 1));
    fond.setAttribute("class", "planche-triade-fond");
    enfants.push(fond);
    for (const s of this.segmentsTriade()) {
      const neg = document.createElementNS(NS, "line");
      neg.setAttribute("x1", "0");
      neg.setAttribute("y1", "0");
      neg.setAttribute("x2", s.negatif.x.toFixed(1));
      neg.setAttribute("y2", s.negatif.y.toFixed(1));
      neg.setAttribute("stroke", COULEURS_TRIADE[s.axe]);
      neg.setAttribute("stroke-dasharray", "2 3");
      neg.setAttribute("stroke-width", "1.5");
      const pos = document.createElementNS(NS, "line");
      pos.setAttribute("x1", "0");
      pos.setAttribute("y1", "0");
      pos.setAttribute("x2", s.fin.x.toFixed(1));
      pos.setAttribute("y2", s.fin.y.toFixed(1));
      pos.setAttribute("stroke", COULEURS_TRIADE[s.axe]);
      pos.setAttribute("stroke-width", "2.5");
      pos.setAttribute("stroke-linecap", "round");
      const lettre = document.createElementNS(NS, "text");
      lettre.setAttribute("x", s.etiquette.x.toFixed(1));
      lettre.setAttribute("y", s.etiquette.y.toFixed(1));
      lettre.setAttribute("class", "planche-triade-lettre");
      lettre.setAttribute("fill", COULEURS_TRIADE[s.axe]);
      lettre.setAttribute("data-axe", s.axe);
      lettre.textContent = s.axe.toUpperCase();
      enfants.push(neg, pos, lettre);
    }
    svg.replaceChildren(...enfants);
  }

  private redimensionner(): void {
    const r = this.hote.getBoundingClientRect();
    this.largeur = Math.max(1, Math.round(r.width));
    this.hauteur = Math.max(1, Math.round(r.height));
    this.moteur.setSize(this.largeur, this.hauteur, false);
    this.camera.aspect = this.largeur / this.hauteur;
    this.camera.updateProjectionMatrix();
    this.rendre();
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Projection, rayon, tolérance, cadre

  /** Position écran (px, relative au canevas) d'un point, ou `null` s'il est derrière la caméra. */
  versEcran(p: Vec3): Point2 | null {
    const v = v3(p).project(this.cameraRendue());
    if (v.z < -1 || v.z > 1) return null;
    return { x: ((v.x + 1) / 2) * this.largeur, y: ((1 - v.y) / 2) * this.hauteur };
  }

  /** Rayon caméra → curseur (repère local du projet, mètres). */
  rayon(ecran: Point2): Rayon {
    this.lanceur.setFromCamera(new THREE.Vector2((ecran.x / this.largeur) * 2 - 1, -(ecran.y / this.hauteur) * 2 + 1), this.cameraRendue());
    return { origine: versVec3(this.lanceur.ray.origin), direction: versVec3(this.lanceur.ray.direction.clone().normalize()) };
  }

  private maillagesFaces(): THREE.Mesh[] {
    return [this.facesRecto, this.facesVerso, ...this.facesTexturees].filter((m): m is THREE.Mesh => m !== null);
  }

  /** Rien ne cache le point depuis la caméra ; ce qui est à moins de `porteur` mètres de lui ne compte pas. */
  private degage(p: Vec3, porteur: number): boolean {
    const vers = v3(p).sub(this.camera.position);
    const distance = vers.length() - porteur;
    if (distance <= 0) return true;
    this.lanceur.set(this.camera.position, vers.normalize());
    this.lanceur.far = distance;
    const libre = this.lanceur.intersectObjects(this.maillagesFaces(), false).length === 0;
    this.lanceur.far = Infinity;
    return libre;
  }

  /** Point visé sous le curseur : faces du modèle, sinon sol (z = 0), sinon la cible de la caméra. */
  private pointVise(ecran: Point2): THREE.Vector3 {
    const r = this.rayon(ecran);
    const touche = this.lanceur.intersectObjects(this.maillagesFaces(), false)[0];
    if (touche) return touche.point;
    if (Math.abs(r.direction.z) > 1e-6) {
      const t = -r.origine.z / r.direction.z;
      if (t > 0 && t < 5000) return v3(r.origine).add(v3(r.direction).multiplyScalar(t));
    }
    return this.cible.clone();
  }

  /** Demi-hauteur (m) de la vue au plan de la cible : la mesure commune à la perspective très fermée et à l'orthographique. */
  private demiHauteurParallele(): number {
    const avant = this.camera.getWorldDirection(new THREE.Vector3());
    const d = Math.max(0.01, this.cible.clone().sub(this.camera.position).dot(avant));
    return d * Math.tan((this.camera.fov * Math.PI) / 360);
  }

  /** Plan avant de la caméra réglé sur la distance au dessin : sans cela, vus de loin, les traits passent à travers les dalles. */
  private ajusterProche(): void {
    if (this.boiteDessin?.geometrie !== this.geometrie) this.boiteDessin = { geometrie: this.geometrie, boite: this.emprise() };
    const proche = planProche(this.camera.position, this.boiteDessin.boite);
    if (this.camera.near === proche) return;
    this.camera.near = proche;
    this.camera.updateProjectionMatrix();
  }

  private readonly cameraDroite = new THREE.PerspectiveCamera();
  /** (PL1-221) Part des verticales droites : 0 = perspective ordinaire, 1 = droites, entre les deux pendant un trajet. */
  private partVerticales = 0;
  private inclineeSignalee = false;

  get verticalesDroites(): boolean {
    return this.partVerticales > 0;
  }

  set verticalesDroites(v: boolean) {
    if (v) this.projection = "perspective";
    this.partVerticales = v ? 1 : 0;
    this.rendre();
  }

  private optique(): OptiqueRedressee | null {
    return this.partVerticales > 0 && !this.projectionParallele ? optiqueRedressee({ position: this.camera.position, cible: this.cible, champDeVision: this.camera.fov }, this.partVerticales) : null;
  }

  /** Le regard est trop incliné : les verticales ne peuvent plus être droites. */
  regardTropIncline(): boolean {
    if (!this.verticalesDroites || this.projectionParallele) return false;
    const v = this.cible.clone().sub(this.camera.position);
    return (Math.atan2(Math.abs(v.z), Math.hypot(v.x, v.y)) * 180) / Math.PI > PENTE_VERTICALES_DROITES + 1e-6;
  }

  /** Caméra à verticales droites : même œil, regard redressé, image décalée ; la cible garde sa place et sa taille. */
  private cameraRedressee(o: OptiqueRedressee): THREE.PerspectiveCamera {
    const c = this.camera;
    const r = this.cameraDroite;
    r.fov = o.champ;
    r.aspect = c.aspect;
    r.near = Math.max(PROCHE_MINIMAL, c.near * o.cosinus);
    r.far = c.far;
    r.up.set(0, 0, 1);
    r.position.copy(c.position);
    r.lookAt(c.position.x + o.avant.x, c.position.y + o.avant.y, c.position.z + o.avant.z);
    const vue = c.view?.enabled ? c.view : { fullWidth: this.largeur, fullHeight: this.hauteur, offsetX: 0, offsetY: 0, width: this.largeur, height: this.hauteur };
    r.setViewOffset(vue.fullWidth, vue.fullHeight, vue.offsetX, vue.offsetY - (o.decalage / (2 * Math.tan((o.champ * Math.PI) / 360))) * vue.fullHeight, vue.width, vue.height);
    r.updateMatrixWorld();
    return r;
  }

  /** Caméra du rendu et de la visée : la perspective, ou en projection parallèle l'orthographique recalée sur elle. */
  private cameraRendue(): THREE.Camera {
    this.ajusterProche();
    if (!this.projectionParallele) {
      const o = this.optique();
      return o ? this.cameraRedressee(o) : this.camera;
    }
    const c = this.camera;
    const o = this.cameraOrtho;
    const demi = this.demiHauteurParallele();
    o.top = demi;
    o.bottom = -demi;
    o.left = -demi * c.aspect;
    o.right = demi * c.aspect;
    o.near = PROCHE_MINIMAL;
    o.far = c.far;
    c.updateMatrixWorld();
    o.position.copy(c.position);
    o.quaternion.copy(c.quaternion);
    o.up.copy(c.up);
    const vue = c.view;
    if (vue?.enabled) o.setViewOffset(vue.fullWidth, vue.fullHeight, vue.offsetX, vue.offsetY, vue.width, vue.height);
    else o.clearViewOffset();
    o.updateProjectionMatrix();
    o.updateMatrixWorld();
    return o;
  }

  /** Recette : genre de la caméra qui rend l'image (« OrthographicCamera » en projection parallèle exacte). */
  cameraRendueType(): string {
    return this.cameraRendue().type;
  }

  /** Recette : modèle affiché (le modèle d'affichage dérivé pendant une axonométrie éclatée). */
  modeleAffiche(): Modele | null {
    return this.modele ?? null;
  }

  /** Pixels par mètre à l'écran en projection parallèle (échelle graphique, n° 29) ; `null` en perspective. */
  pixelsParMetre(): number | null {
    return this.projectionParallele ? this.hauteur / (2 * this.demiHauteurParallele()) : null;
  }

  private metresParPixel(p: Vec3 | THREE.Vector3): number {
    // Projection parallèle exacte : la même valeur partout, quelle que soit la profondeur du point.
    if (this.projectionParallele) return (2 * this.demiHauteurParallele()) / this.hauteur;
    const o = this.optique();
    if (o) {
      const c = this.camera.position;
      const profondeur = Math.max(0.01, (p.x - c.x) * o.avant.x + (p.y - c.y) * o.avant.y + (p.z - c.z) * o.avant.z);
      return (2 * profondeur * Math.tan((o.champ * Math.PI) / 360)) / this.hauteur;
    }
    const d = Math.max(0.01, this.camera.position.distanceTo(new THREE.Vector3(p.x, p.y, p.z)));
    return (2 * d * Math.tan((this.camera.fov * Math.PI) / 360)) / this.hauteur;
  }

  /** Tolérance d'accrochage : TOLERANCE_PX convertis en mètres à la profondeur visée sous le curseur. */
  tolerance(ecran: Point2): number {
    return (this.tactile ? TOLERANCE_TACTILE_PX : TOLERANCE_PX) * this.metresParPixel(this.pointVise(ecran));
  }

  /** Entités dont la projection écran est dans le cadre (fenêtre) ou le touche (croisée). */
  entitesDansCadre(de: Point2, a: Point2, genre: "fenetre" | "croisee"): string[] {
    const r = { x0: Math.min(de.x, a.x), y0: Math.min(de.y, a.y), x1: Math.max(de.x, a.x), y1: Math.max(de.y, a.y) };
    const dedans = (p: Point2 | null) => !!p && p.x >= r.x0 && p.x <= r.x1 && p.y >= r.y0 && p.y <= r.y1;
    const ids: string[] = [];
    const contour = (pts: readonly Vec3[]): boolean => {
      const e = pts.map((p) => this.versEcran(p));
      if (genre === "fenetre") return e.every(dedans);
      for (let i = 0; i < e.length; i++) {
        const p = e[i];
        const q = e[(i + 1) % e.length];
        if (p && q && segmentTouche(p, q, r)) return true;
      }
      return false;
    };
    for (const ar of this.geometrie.aretes) {
      const pa = this.versEcran(ar.a);
      const pb = this.versEcran(ar.b);
      if (genre === "fenetre" ? dedans(pa) && dedans(pb) : !!pa && !!pb && segmentTouche(pa, pb, r)) ids.push(ar.id);
    }
    for (const f of this.geometrie.faces) if (contour(f.exterieur)) ids.push(f.id);
    return ids;
  }

  /** Entités dont la projection écran est dans un contour polygonal (fenêtre) ou le touche (croisée) : Lasso. */
  entitesDansContour(contour: readonly Point2[], genre: "fenetre" | "croisee"): string[] {
    if (contour.length < 3) return [];
    const dedans = (p: Point2 | null): boolean => {
      if (!p) return false;
      let c = false;
      for (let i = 0, j = contour.length - 1; i < contour.length; j = i++) {
        const a = contour[i]!;
        const b = contour[j]!;
        if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
      }
      return c;
    };
    const croise = (p: Point2, q: Point2): boolean => {
      if (dedans(p) || dedans(q)) return true;
      const cote = (a: Point2, b: Point2, c: Point2) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
      for (let i = 0; i < contour.length; i++) {
        const c = contour[i]!;
        const d = contour[(i + 1) % contour.length]!;
        if (cote(p, q, c) !== cote(p, q, d) && cote(c, d, p) !== cote(c, d, q)) return true;
      }
      return false;
    };
    const retenu = (pts: readonly Vec3[], ferme: boolean): boolean => {
      const e = pts.map((p) => this.versEcran(p));
      if (genre === "fenetre") return e.every(dedans);
      const n = ferme ? e.length : e.length - 1;
      for (let i = 0; i < n; i++) {
        const p = e[i];
        const q = e[(i + 1) % e.length];
        if (p && q && croise(p, q)) return true;
      }
      return false;
    };
    const ids: string[] = [];
    for (const ar of this.geometrie.aretes) if (retenu([ar.a, ar.b], false)) ids.push(ar.id);
    for (const f of this.geometrie.faces) if (retenu(f.exterieur, true)) ids.push(f.id);
    return ids;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Caméra

  get champDeVision(): number {
    return this.projectionParallele ? this.fovPerspective : this.camera.fov;
  }

  set champDeVision(degres: number) {
    const fov = Math.min(120, Math.max(1, degres));
    // En projection parallèle (émulée par une caméra à 1°), le champ réglé est celui de la perspective de retour.
    if (this.projectionParallele) {
      this.fovPerspective = fov;
      return;
    }
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
    this.rendre();
  }

  /**
   * Vertical de l'image selon la visée : +Z, ou +Y (le nord en haut) quand la vue est à l'aplomb. Sans lui, la vue
   * « Dessus » laissait son vertical aux scènes rappelées et à l'orbite ensuite, qui apparaissaient penchées.
   */
  private redresser(): void {
    const v = this.camera.position.clone().sub(this.cible);
    const aplomb = Math.hypot(v.x, v.y) < 1e-4 * v.length();
    this.camera.up.set(0, aplomb ? 1 : 0, aplomb ? 0 : 1);
  }

  /** Orbite autour de la cible (axe vertical Z), en pixels d'écran. */
  orbiter(dxPx: number, dyPx: number): void {
    const off = new THREE.Vector3().subVectors(this.camera.position, this.cible);
    const l = off.length();
    if (l < 1e-9) return;
    // À l'aplomb, l'azimut se lit sur le haut de l'image : l'orbite part de la vue affichée, sans la faire pivoter.
    const haut = this.camera.up.clone().multiplyScalar(off.z > 0 ? -1 : 1);
    const azimut = Math.hypot(off.x, off.y) < 1e-4 * l && Math.hypot(haut.x, haut.y) > 0.5 ? Math.atan2(haut.y, haut.x) : Math.atan2(off.y, off.x);
    const theta = azimut - (2 * Math.PI * dxPx) / this.hauteur;
    const phi = Math.min(Math.PI - 0.01, Math.max(0.01, Math.acos(Math.max(-1, Math.min(1, off.z / l))) - (2 * Math.PI * dyPx) / this.hauteur));
    this.camera.position.set(this.cible.x + l * Math.sin(phi) * Math.cos(theta), this.cible.y + l * Math.sin(phi) * Math.sin(theta), this.cible.z + l * Math.cos(phi));
    this.camera.up.set(0, 0, 1);
    this.camera.lookAt(this.cible);
    this.rendre();
  }

  /** Panoramique (pixels d'écran ; positif = le dessin suit le geste vers la droite et le bas). */
  panoramique(dxPx: number, dyPx: number): void {
    const parPixel = this.metresParPixel(this.cible);
    this.camera.updateMatrixWorld();
    const rendue = this.cameraRendue().matrixWorld;
    const droite = new THREE.Vector3().setFromMatrixColumn(rendue, 0);
    const haut = new THREE.Vector3().setFromMatrixColumn(rendue, 1);
    const v = droite.multiplyScalar(-dxPx * parPixel).add(haut.multiplyScalar(dyPx * parPixel));
    this.camera.position.add(v);
    this.cible.add(v);
    this.camera.lookAt(this.cible);
    this.rendre();
  }

  /** Zoom ancré sur le point visé (facteur > 1 : rapprocher). */
  /** Zoom étendu : cadre l'emprise dans la zone libre du canevas (marges en px : rail à gauche, panneaux à droite). */
  cadrer(boite: { min: Vec3; max: Vec3 }, marges: { gauche: number; droite: number; haut: number; bas: number } = { gauche: 0, droite: 0, haut: 0, bas: 0 }): void {
    if (this.optique()) {
      const coins = [boite.min.x, boite.max.x].flatMap((x) => [boite.min.y, boite.max.y].flatMap((y) => [boite.min.z, boite.max.z].map((z) => ({ x, y, z }))));
      return this.cadrerPoints(coins, marges);
    }
    const centre = new THREE.Vector3((boite.min.x + boite.max.x) / 2, (boite.min.y + boite.max.y) / 2, (boite.min.z + boite.max.z) / 2);
    const rayon = Math.max(0.5, new THREE.Vector3(boite.max.x - boite.min.x, boite.max.y - boite.min.y, boite.max.z - boite.min.z).length() / 2);
    const libreL = Math.max(50, this.largeur - marges.gauche - marges.droite);
    const libreH = Math.max(50, this.hauteur - marges.haut - marges.bas);
    const fovV = (this.camera.fov * Math.PI) / 180;
    const fovH = 2 * Math.atan(Math.tan(fovV / 2) * this.camera.aspect);
    const fovLibreV = 2 * Math.atan(Math.tan(fovV / 2) * (libreH / this.hauteur));
    const fovLibreH = 2 * Math.atan(Math.tan(fovH / 2) * (libreL / this.largeur));
    const d = rayon / Math.sin(Math.min(fovLibreV, fovLibreH) / 2);
    const dir = new THREE.Vector3().subVectors(this.camera.position, this.cible).normalize();
    if (dir.lengthSq() < 1e-9) dir.set(0.6, -0.7, 0.4).normalize();
    this.cible.copy(centre);
    this.camera.position.copy(centre.clone().add(dir.multiplyScalar(d)));
    this.camera.lookAt(this.cible);
    this.camera.updateMatrixWorld();
    this.panoramique((marges.gauche - marges.droite) / 2, (marges.haut - marges.bas) / 2);
    this.rendre();
  }

  /** Points des ouvrages dessinés (ce qui a de la hauteur) ; vide si le dessin est entièrement à plat. */
  pointsOuvrages(): Vec3[] {
    return pointsOuvrages(this.geometrie.aretes);
  }

  /** Cadre au plus serré des points dans la zone libre, sans tourner la caméra ; un vingtième de la zone reste libre de chaque côté. */
  cadrerPoints(points: readonly Vec3[], marges: Marges): void {
    if (!this.cible.distanceToSquared(this.camera.position)) return;
    this.camera.updateMatrixWorld();
    const [droite, haut, arriere] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const o = this.optique();
    this.cameraRendue().matrixWorld.extractBasis(droite, haut, arriere);
    const avant = arriere.negate();
    const regard = this.cible.clone().sub(this.camera.position).normalize();
    const tv = Math.tan(((o?.champ ?? this.camera.fov) * Math.PI) / 360);
    const decalage = o?.decalage ?? 0;
    const th = tv * this.camera.aspect;
    const [l, h] = [Math.max(1, this.largeur), Math.max(1, this.hauteur)];
    const [gl, dl] = zoneLibre(marges.gauche, marges.droite, l);
    const [hl, bl] = zoneLibre(marges.haut, marges.bas, h);
    const vue = cadrageSerre(points, { droite, haut, avant }, { gauche: gl * th, droite: dl * th, haut: hl * tv + decalage, bas: bl * tv - decalage });
    if (!vue) return;
    this.camera.position.set(vue.oeil.x, vue.oeil.y, vue.oeil.z);
    this.cible.copy(this.camera.position).addScaledVector(o ? regard : avant, vue.profondeur / (o?.cosinus ?? 1));
    this.camera.lookAt(this.cible);
    this.camera.updateMatrixWorld();
    this.rendre();
  }

  /** Tous les points sont dans la vue, hors `marges`, et occupent au moins la moitié de la zone libre dans un sens. */
  pointsCadres(points: readonly Vec3[], marges: Marges): boolean {
    const ecran = points.map((p) => this.versEcran(p));
    if (ecran.some((c) => c === null)) return false;
    let [g, d, h, b] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const c of ecran) [g, d, h, b] = [Math.min(g, c!.x), Math.max(d, c!.x), Math.min(h, c!.y), Math.max(b, c!.y)];
    const [x1, y1] = [this.largeur - marges.droite, this.hauteur - marges.bas];
    return g >= marges.gauche && h >= marges.haut && d <= x1 && b <= y1 && Math.max((d - g) / (x1 - marges.gauche), (b - h) / (y1 - marges.haut)) >= 0.5;
  }

  /** Tout le dessin tient dans la vue, hors `marges`, à une taille lisible (un dixième de la vue au moins). */
  estCadre(boite: { min: Vec3; max: Vec3 }, marges = { gauche: 0, droite: 0, haut: 0, bas: 0 }): boolean {
    const coins = [boite.min.x, boite.max.x].flatMap((x) => [boite.min.y, boite.max.y].flatMap((y) => [boite.min.z, boite.max.z].map((z) => this.versEcran({ x, y, z }))));
    if (coins.some((c) => c === null)) return false;
    const xs = coins.map((c) => c!.x);
    const ys = coins.map((c) => c!.y);
    const [g, d, h, b] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    return g >= marges.gauche && h >= marges.haut && d <= this.largeur - marges.droite && b <= this.hauteur - marges.bas
      && Math.max((d - g) / this.largeur, (b - h) / this.hauteur) >= 0.1;
  }

  /** Zoom fenêtre : la zone écran [de, a] remplit la vue. */
  zoomFenetre(de: Point2, a: Point2): void {
    const cx = (de.x + a.x) / 2;
    const cy = (de.y + a.y) / 2;
    const lx = Math.max(8, Math.abs(a.x - de.x));
    const ly = Math.max(8, Math.abs(a.y - de.y));
    const p = this.pointVise({ x: cx, y: cy });
    // En projection parallèle, la vue se déplace sans tourner : un plan ou une façade reste d'aplomb.
    if (this.projectionParallele) this.camera.position.add(p.clone().sub(this.cible));
    this.cible.copy(p);
    this.camera.lookAt(this.cible);
    this.zoomer(Math.min(this.largeur / lx, this.hauteur / ly));
    this.rendre();
  }

  /** Positionner la caméra : œil au-dessus du point, à `hauteur`, regard horizontal dans la direction courante (ou vers `vers`). */
  positionnerCamera(point: Vec3, hauteur: number, vers?: Vec3): void {
    const oeil = new THREE.Vector3(point.x, point.y, point.z + hauteur);
    let dir: THREE.Vector3;
    if (vers) dir = new THREE.Vector3(vers.x - point.x, vers.y - point.y, 0);
    else dir = new THREE.Vector3().subVectors(this.cible, this.camera.position).setZ(0);
    if (dir.lengthSq() < 1e-9) dir.set(0, 1, 0);
    dir.normalize();
    this.camera.position.copy(oeil);
    this.cible.copy(oeil.clone().add(dir.multiplyScalar(10)));
    this.redresser();
    this.camera.lookAt(this.cible);
    this.rendre();
  }

  /** Regarder autour : la caméra pivote sur place (lacet autour de la verticale, tangage borné). */
  regarder(dxPx: number, dyPx: number): void {
    const dir = new THREE.Vector3().subVectors(this.cible, this.camera.position);
    const l = dir.length() || 10;
    const yaw = Math.atan2(dir.y, dir.x) - dxPx * 0.004;
    const pitch = Math.max(-1.4, Math.min(1.4, Math.asin(Math.max(-1, Math.min(1, dir.z / l))) + dyPx * 0.004));
    const nd = new THREE.Vector3(Math.cos(pitch) * Math.cos(yaw), Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch)).multiplyScalar(l);
    this.cible.copy(this.camera.position.clone().add(nd));
    this.redresser();
    this.camera.lookAt(this.cible);
    this.rendre();
  }

  private directionMarche(): THREE.Vector3 {
    const avant = new THREE.Vector3().subVectors(this.cible, this.camera.position).setZ(0);
    if (avant.lengthSq() < 1e-9) avant.set(0, 1, 0);
    return avant.normalize();
  }

  /** Marcher : haut / bas = avancer / reculer, gauche / droite = tourner ; Maj = monter / descendre et latéral ; Ctrl = courir. */
  marcher(dxPx: number, dyPx: number, options: { courir?: boolean; vertical?: boolean }): void {
    const vitesse = (options.courir ? 3 : 1) * METRES_PAR_PIXEL_MARCHE;
    const avant = this.directionMarche();
    const droite = new THREE.Vector3(avant.y, -avant.x, 0);
    const d = new THREE.Vector3();
    if (options.vertical) d.add(new THREE.Vector3(0, 0, -dyPx * vitesse)).add(droite.multiplyScalar(dxPx * vitesse));
    else {
      d.add(avant.clone().multiplyScalar(-dyPx * vitesse));
      this.regarder(dxPx * 0.25, 0);
    }
    this.camera.position.add(d);
    this.cible.add(d);
    this.camera.lookAt(this.cible);
    this.rendre();
  }

  private libererLecteurVisite(): void {
    this.lecteurVisite?.liberer();
    this.lecteurVisite = null;
  }

  /** Hôte temporaire de la visite sur la vue existante, avec restitution de l'état brut de la caméra. */
  ouvrirHoteVisite(zone: HTMLElement, hauteurOeil: number): HoteVisitePlanche {
    const camera = this.camera.clone();
    const cible = this.cible.clone();
    const projectionParallele = this.projectionParallele;
    const partVerticales = this.partVerticales;
    const fovPerspective = this.fovPerspective;
    const etatTravaux = this.options.etatTravaux === "tout" ? undefined : this.options.etatTravaux;
    return {
      zone,
      hauteurOeil,
      etatTravaux,
      placer: ({ sol, hauteurOeil: hauteur, direction }) => {
        if (!this.visiteActive) {
          this.visiteActive = true;
          this.projection = "perspective";
          this.camera.up.set(0, 0, 1);
          if (this.modeleSource) this.majModele(this.modeleSource);
        }
        const visee = direction.x === 0 && direction.y === 0 ? this.directionMarche() : v3(direction);
        this.camera.position.set(sol.x, sol.y, sol.z + hauteur);
        this.cible.copy(this.camera.position).add(visee);
        this.camera.lookAt(this.cible);
        this.rendre();
      },
      ouvrirLecteur: () => {
        this.lecteurVisite ??= new LecteurScene3D(this.canvas, { champDeVisionDeg: this.camera.fov }, {
          scene: this.scene, perspective: this.camera, moteur: this.moteur,
        });
      },
      regarder: (dx, dy) => this.regarder(dx, dy),
      direction: () => this.cible.clone().sub(this.camera.position),
      // La vue ne se dessine qu'à l'image suivante : la place d'un point suit la caméra dès qu'elle tourne.
      versEcran: (p) => {
        this.camera.updateMatrixWorld();
        return this.versEcran(p);
      },
      degage: (p, porteur) => this.degage(p, porteur),
      rayon: (ecran) => this.rayon(ecran),
      champ: () => this.camera.fov,
      deplacement: (pixels) => this.directionMarche().multiplyScalar(pixels * METRES_PAR_PIXEL_MARCHE),
      restaurer: () => {
        this.libererLecteurVisite();
        if (!this.visiteActive) return;
        this.visiteActive = false;
        const aspect = this.camera.aspect;
        this.camera.copy(camera, false);
        this.camera.aspect = aspect;
        this.camera.updateProjectionMatrix();
        this.cible.copy(cible);
        this.projectionParallele = projectionParallele;
        this.partVerticales = partVerticales;
        this.fovPerspective = fovPerspective;
        if (this.modeleSource) this.majModele(this.modeleSource);
        else this.rendre();
      },
    };
  }

  /** Hauteur d'œil (m) : altitude de la caméra. */
  /** Position de la caméra et champ de vision (instrumentation de la recette). */
  /** Plan de découpe avant de la caméra de la vue (mètres) : l'export vectoriel de la vue courante coupe au même endroit. */
  distanceProche(): number {
    return (this.cameraRendue() as THREE.PerspectiveCamera | THREE.OrthographicCamera).near;
  }

  /** Vecteur haut de la caméra de la vue (+Z, ou +Y après Dessus / Dessous) : l'export vectoriel garde la même orientation. */
  hautCamera(): Vec3 {
    return { x: this.camera.up.x, y: this.camera.up.y, z: this.camera.up.z };
  }

  etatCamera(): { position: Vec3; cible: Vec3; champDeVision: number; projection: "perspective" | "parallele"; verticales?: true } {
    // En projection parallèle (émulée par une caméra éloignée à champ de 1°), la position rendue est celle de la caméra
    // en perspective équivalente : les scènes enregistrent des positions à l'échelle du modèle et se rappellent exactement.
    let p: { x: number; y: number; z: number } = this.camera.position;
    if (this.projectionParallele) {
      const direction = this.camera.position.clone().sub(this.cible);
      const demiHauteur = direction.length() * Math.tan((1 * Math.PI) / 360);
      const d = demiHauteur / Math.tan((this.fovPerspective * Math.PI) / 360);
      p = this.cible.clone().add(direction.normalize().multiplyScalar(d));
    }
    return { position: { x: p.x, y: p.y, z: p.z }, cible: { x: this.cible.x, y: this.cible.y, z: this.cible.z }, champDeVision: this.projectionParallele ? this.fovPerspective : this.champDeVision, projection: this.projectionParallele ? "parallele" : "perspective", ...(this.verticalesDroites && !this.projectionParallele ? { verticales: true as const } : {}) };
  }

  /** Applique un profil de rendu : l'affichage change, jamais les options de la vue, la caméra ni la sélection. Dit si le modèle est redessiné. */
  poserProfilRendu(profil: ProfilRendu, analyseQualifiee: boolean): boolean {
    const apparence = apparenceProfilPlanche(profil, analyseQualifiee);
    if (this.apparenceProfil === apparence) return false;
    this.apparenceProfil = apparence;
    if (this.modeleSource) this.majModele(this.modeleSource);
    return true;
  }

  /** Une image de document (façade, scène) garde son propre style : le profil reprend au rappel rendu, au dessin suivant. */
  suspendreProfilRendu(): () => void {
    const avant = this.profilSuspendu;
    this.profilSuspendu = true;
    return () => void (this.profilSuspendu = avant);
  }

  /** Options telles que dessinées : celles de la vue, avec l'apparence du profil de rendu quand il y en a un. */
  private optionsDessinees(): OptionsAffichage {
    return this.apparenceProfil && !this.profilSuspendu ? { ...this.options, ...this.apparenceProfil } : this.options;
  }

  /** Options d'affichage (Styles, Affichage, Ombres) : état de vue, jamais une donnée. */
  majOptions(options: Partial<OptionsAffichage>): void {
    this.poserOptions(options);
    if (this.modeleSource) this.majModele(this.modeleSource);
    else this.rendre();
  }

  /** Soleil déplacé, ombres déjà montrées : rien du modèle n'est refait (rejeu d'une journée). */
  deplacerSoleil(instant: Pick<OptionsAffichage, "annee" | "jour" | "heure" | "decalage">): void {
    this.poserOptions(instant);
    this.rendre();
  }

  /** Pose les options sans redessiner le modèle : une capture enchaîne options et modèle, et ne le dessine qu'une fois. */
  private poserOptions(options: Partial<OptionsAffichage>): void {
    this.options = { ...this.options, ...options };
    const ombresSolaires = this.options.ombres && !this.sansSoleil;
    this.moteur.shadowMap.enabled = ombresSolaires;
    this.soleil.castShadow = ombresSolaires;
    this.majSoleil();
    this.majSol();
    this.majFlecheNord();
  }

  lireOptions(): OptionsAffichage {
    return this.options;
  }

  /** Position du soleil d'après l'heure, le jour de l'année et la latitude (calcul commun, NOAA). */
  private majSoleil(): void {
    // Calcul pur de `core-geometry` (`positionSoleil`) : azimut depuis le nord vrai vers l'est, nord vrai tourné de `nord` depuis l'axe vert.
    // Cas 2, lot 5 : algorithme de référence (NOAA), à l'heure légale quand le fuseau et la longitude sont déclarés.
    const o = this.options;
    if (this.sansSoleil) {
      this.soleil.intensity = intensiteLumiere(false);
      return;
    }
    const annee = Number.isFinite(o.annee) ? o.annee : new Date().getFullYear();
    const s = positionSoleil({ annee, ...dateDuRang(annee, o.jour), heure: o.heure, decalageMinutes: o.decalage ?? null, latitude: o.latitude, longitude: o.longitude ?? null, nord: o.nord }).direction;
    this.soleilLeve = s.z > 0;
    const d = 120;
    this.soleil.position.set(s.x * d, s.y * d, Math.max(0.05, s.z) * d);
    this.soleil.target.position.set(0, 0, 0);
    this.soleil.intensity = intensiteLumiere(this.options.ombres);
  }

  /** Sol éclairé : la couleur unie. Sol qui reçoit les ombres : la même, assombrie là seulement ; un seul dessin dans les deux cas. */
  private majSol(): void {
    const recoit = this.options.ombres && this.options.ombresSol && !this.sansSoleil && this.soleilLeve;
    this.sol.receiveShadow = recoit;
    this.sol.material = recoit ? this.solOmbre : this.solNu;
  }

  /** Aucun soleil à placer : heure légale non évaluée, ou pôle (azimut non défini). */
  private get sansSoleil(): boolean {
    return this.options.heureLegaleIndisponible === true || auPole(this.options.latitude);
  }

  /**
   * Sans ombres, la lumière part de la caméra vers la cible (SketchUp sans « soleil pour l'ombrage ») : la face tournée
   * vers soi est blanche, quel que soit le point de vue. Avec ombres, le soleil calculé (`majSoleil`) reste en place.
   */
  private eclairerDepuisCamera(): void {
    if (this.options.ombres && !this.sansSoleil) return;
    this.soleil.position.copy(this.camera.position);
    this.soleil.target.position.copy(this.cible);
    this.soleil.target.updateMatrixWorld();
  }

  /** Matériau de la trame de sélection (`apparence-faces.ts`), dimensionné au ratio de pixels du moteur. */
  private materiauTrame(): THREE.ShaderMaterial {
    const ratio = this.moteur.getPixelRatio();
    return new THREE.ShaderMaterial({
      uniforms: { couleur: { value: new THREE.Color(COULEUR_TRAME_SELECTION) }, pas: { value: TRAME_SELECTION.pas * ratio }, rayon: { value: TRAME_SELECTION.rayon * ratio } },
      vertexShader: SHADER_TRAME_VERTEX,
      fragmentShader: SHADER_TRAME_FRAGMENT,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
  }

  /** Projection : la perspective très fermée (1°) pilote la vue parallèle ; elle est rendue exacte par `cameraRendue` (lot 8). */
  get projection(): "perspective" | "parallele" {
    return this.projectionParallele ? "parallele" : "perspective";
  }

  set projection(p: "perspective" | "parallele") {
    this.partVerticales = 0;
    if ((p === "parallele") === this.projectionParallele) return;
    const direction = this.camera.position.clone().sub(this.cible);
    const distance = direction.length();
    if (p === "parallele") {
      this.fovPerspective = this.camera.fov;
      const demiHauteur = distance * Math.tan((this.camera.fov * Math.PI) / 360);
      this.camera.fov = 1;
      const d2 = demiHauteur / Math.tan((1 * Math.PI) / 360);
      this.camera.position.copy(this.cible).add(direction.normalize().multiplyScalar(d2));
      this.camera.far = Math.max(20000, d2 * 4);
      this.projectionParallele = true;
    } else {
      const demiHauteur = distance * Math.tan((1 * Math.PI) / 360);
      this.camera.fov = this.fovPerspective;
      const d2 = demiHauteur / Math.tan((this.camera.fov * Math.PI) / 360);
      this.camera.position.copy(this.cible).add(direction.normalize().multiplyScalar(d2));
      this.camera.far = 20000;
      this.projectionParallele = false;
    }
    this.camera.lookAt(this.cible);
    this.camera.updateProjectionMatrix();
    this.rendre();
  }

  /** Applique une scène enregistrée (position, cible, champ de vision, projection). */
  appliquerScene(s: VueDeScene): void {
    this.transition = null;
    this.projection = "perspective";
    this.cible.set(s.cible.x, s.cible.y, s.cible.z);
    this.camera.position.set(s.position.x, s.position.y, s.position.z);
    this.camera.fov = Math.min(120, Math.max(1, s.champDeVision));
    this.redresser();
    this.camera.lookAt(this.cible);
    this.camera.updateProjectionMatrix();
    if (s.projection === "parallele") this.projection = "parallele";
    else this.partVerticales = Number(s.verticales ?? 0);
    this.rendre();
  }

  /**
   * Rappelle une scène en glissant jusqu'à elle (FAB-232). La caméra de travail est posée tout de suite : ce qui
   * l'enregistre, la vise ou la capture lit déjà la scène. Sans trajet si la personne demande moins d'animations.
   */
  allerScene(s: VueDeScene): void {
    const depart = this.transition?.affichee ?? this.poseCamera();
    this.appliquerScene(s);
    if (this.lecteurVisite || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    this.transition = { depart, affichee: depart, debut: null };
  }

  /** L'image rejoint tout de suite la caméra de travail : la personne prend la main. */
  private finirTransition(): void {
    if (!this.transition) return;
    this.transition = null;
    this.rendre();
  }

  private poseCamera(): PoseCamera {
    return { position: this.camera.position.clone(), cible: this.cible.clone(), orientation: this.camera.quaternion.clone(), champ: this.camera.fov, parallele: this.projectionParallele, verticales: this.partVerticales };
  }

  private poserPose(p: PoseCamera, lointain: number): void {
    this.camera.position.copy(p.position);
    this.camera.quaternion.copy(p.orientation);
    this.cible.copy(p.cible);
    this.camera.fov = p.champ;
    this.camera.far = lointain;
    this.projectionParallele = p.parallele;
    this.partVerticales = p.verticales;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  /**
   * Dessine une image : pendant un trajet, depuis la pose du moment, puis la caméra de travail est rendue telle quelle.
   * L'arrivée est relue à chaque image (l'échelle nominale d'une scène est posée après sa caméra).
   */
  private dessinerImage(maintenant: number, dessiner: () => void): void {
    const tr = this.transition;
    if (!tr) return dessiner();
    const arrivee = this.poseCamera();
    // Le trajet commence à sa première image, pas pendant que le modèle de la scène se prépare.
    tr.debut ??= maintenant;
    const k = (maintenant - tr.debut) / DUREE_TRANSITION_MS;
    if (k >= 1 || memePose(tr.depart, arrivee)) {
      this.transition = null;
      return dessiner();
    }
    const lointain = this.camera.far;
    tr.affichee = poseIntermediaire(tr.depart, arrivee, progressionTransition(k));
    this.poserPose(tr.affichee, Math.max(lointain, tr.affichee.position.distanceTo(tr.affichee.cible) * 4));
    this.imagesTransition++;
    try {
      dessiner();
    } finally {
      this.poserPose(arrivee, lointain);
    }
    this.rendre();
  }

  /** Recette : pose montrée pendant un trajet (`null` au repos) et nombre d'images de trajet dessinées. */
  etatTransition(): { readonly affichee: { readonly position: Vec3; readonly cible: Vec3 } | null; readonly images: number } {
    const p = this.transition?.affichee;
    return { affichee: p ? { position: versVec3(p.position), cible: versVec3(p.cible) } : null, images: this.imagesTransition };
  }

  /**
   * Cas 2, lot 4 (n° 43) : échelle nominale 1:n en projection parallèle — la hauteur de la vue à l'écran (pixels CSS à
   * 96 ppp) vaut la hauteur du modèle divisée par n. Sans effet en perspective.
   */
  poserEchelleNominale(echelle: number): void {
    if (!this.projectionParallele || !(echelle > 0)) return;
    const hauteurPx = this.moteur.domElement.clientHeight || this.moteur.domElement.height;
    const demiHauteur = ((hauteurPx / 2) * (25.4 / 96) * echelle) / 1000;
    const direction = this.camera.position.clone().sub(this.cible).normalize();
    const d = demiHauteur / Math.tan((this.camera.fov * Math.PI) / 360);
    this.camera.position.copy(this.cible).add(direction.multiplyScalar(d));
    this.camera.far = Math.max(20000, d * 4);
    this.camera.updateProjectionMatrix();
    this.rendre();
  }

  /** Nombre de plans de rognage posés par la coupe active (instrumentation). */
  plansRognage(): number {
    return this.moteur.clippingPlanes.length;
  }

  /** Échelle nominale rendue (dénominateur), en projection parallèle ; `null` en perspective (instrumentation). */
  echelleRendue(): number | null {
    if (!this.projectionParallele) return null;
    const hauteurPx = this.moteur.domElement.clientHeight || this.moteur.domElement.height;
    const demiHauteur = this.camera.position.distanceTo(this.cible) * Math.tan((this.camera.fov * Math.PI) / 360);
    return (demiHauteur * 1000) / ((hauteurPx / 2) * (25.4 / 96));
  }

  /** Vue standard autour de la cible courante, à la même distance (sud = −y, D-017). */
  vueStandard(nom: VueStandard): void {
    // Plan et élévations en projection parallèle (dessin d'architecte) ; « Iso » rend la perspective.
    this.projection = nom === "iso" ? "perspective" : "parallele";
    const d = Math.max(1, this.camera.position.distanceTo(this.cible));
    const dir: Record<VueStandard, [number, number, number]> = { dessus: [0, 0, 1], dessous: [0, 0, -1], sud: [0, -1, 0], nord: [0, 1, 0], est: [1, 0, 0], ouest: [-1, 0, 0], iso: [1, -1, 0.8] };
    const v = new THREE.Vector3(...dir[nom]).normalize().multiplyScalar(d);
    this.camera.position.copy(this.cible).add(v);
    this.redresser();
    this.camera.lookAt(this.cible);
    this.camera.updateProjectionMatrix();
    this.rendre();
  }

  get hauteurOeil(): number {
    return this.camera.position.z;
  }
  set hauteurOeil(z: number) {
    const dz = z - this.camera.position.z;
    this.camera.position.z = z;
    this.cible.z += dz;
    this.camera.lookAt(this.cible);
    this.rendre();
  }

  zoomer(facteur: number, ecran?: Point2): void {
    if (!(facteur > 0) || !Number.isFinite(facteur)) return;
    const p = ecran ? this.pointVise(ecran) : this.cible.clone();
    const pos = p.clone().add(this.camera.position.clone().sub(p).divideScalar(facteur));
    if (pos.distanceTo(p) < 0.05) return;
    this.camera.position.copy(pos);
    this.cible.copy(p.clone().add(this.cible.clone().sub(p).divideScalar(facteur)));
    this.camera.lookAt(this.cible);
    this.rendre();
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Pointeur

  private ecran(e: PointerEvent | WheelEvent): Point2 {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  /**
   * Protocole d'événements (comme le DOM) : appui au bouton enfoncé, glisser à chaque mouvement bouton tenu (les
   * machines appliquent leur propre seuil), relâché, puis clic — après un vrai glisser, la machine ignore ce clic.
   * Le clic porte `double` / `triple` quand il suit un ou deux clics rapprochés (temps et position).
   */
  private emettre(genre: "survol" | "clic" | "appui" | "glisser" | "relache", p: Point2, nombre: 1 | 2 | 3 = 1, toucherDepuis?: number): void {
    const rayon = this.rayon(p);
    const tolerance = this.tolerance(p);
    const ecran = { x: p.x, y: p.y };
    if (genre === "survol") this.rappels.evenement({ genre, rayon, tolerance, ecran });
    else if (genre === "clic") this.rappels.evenement({ genre, rayon, tolerance, ecran, ...(nombre === 2 ? { double: true } : nombre === 3 ? { triple: true } : {}) });
    else if (genre === "glisser") this.rappels.evenement({ genre, rayon, tolerance, ecran, ...(toucherDepuis !== undefined ? { toucherDepuis } : {}) });
    else this.rappels.evenement({ genre, rayon, tolerance, ecran });
  }

  /** Le geste d'outil en cours est abandonné là où il était. */
  private abandonner(p: Point2): void {
    this.rappels.abandon({ genre: "relache", rayon: this.rayon(p), tolerance: this.tolerance(p), ecran: { x: p.x, y: p.y } });
  }

  private surAppui = (e: PointerEvent): void => {
    // Pendant un trajet, la personne ne voyait pas encore ce qu'elle viserait : l'appui termine le trajet, sans rien poser.
    const trajet = this.transition !== null;
    this.finirTransition();
    const p = this.ecran(e);
    this.tactile = e.pointerType === "touch";
    if (e.pointerType === "touch") this.rappels.tactile?.();
    this.hote.focus({ preventScroll: true });
    if (this.niveauxOuverts) this.ouvrirNiveaux(false);
    this.canvas.setPointerCapture?.(e.pointerId);
    this.pointeurs.set(e.pointerId, p);
    if (this.pointeurs.size === 2) {
      // Deux doigts : navigation ; l'appui d'outil en cours est abandonné.
      if (this.geste?.genre === "outil") this.abandonner(this.geste.dernier);
      const [a, b] = [...this.pointeurs.values()] as [Point2, Point2];
      this.geste = { genre: "deux", distance: Math.hypot(b.x - a.x, b.y - a.y), centre: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
      return;
    }
    if (this.pointeurs.size > 2) return;
    if (e.button === 1) {
      e.preventDefault();
      this.geste = { genre: e.shiftKey ? "pan" : "orbite", id: e.pointerId, dernier: p };
      return;
    }
    if (e.button === 2) {
      e.preventDefault();
      if (trajet) return;
      this.rappels.menuContextuel?.(p, this.rayon(p), this.tolerance(p));
      return;
    }
    if (e.button !== 0) return;
    const camera = this.rappels.outilCamera();
    if (trajet && (!camera || camera === "zoom-fenetre" || camera === "positionner-camera")) return;
    // (Cas 4, lot C4, étape 7f) Poignée de la boîte du nuage sous le pointeur : elle se glisse, l'outil ne reçoit rien.
    const coins = this.poigneesNuageEcran();
    if (coins && this.nuage) {
      const rayonPx = e.pointerType === "touch" ? TOLERANCE_TACTILE_PX : TOLERANCE_PX;
      const i = coins.findIndex((c) => Math.hypot(c.x - p.x, c.y - p.y) <= rayonPx);
      if (i >= 0) {
        const b = this.nuage.boite;
        const oppose = [{ x: b.xmax, y: b.ymax }, { x: b.xmin, y: b.ymax }, { x: b.xmin, y: b.ymin }, { x: b.xmax, y: b.ymin }][i]!;
        this.geste = { genre: "poignee", id: e.pointerId, dernier: p, oppose };
        return;
      }
    }
    if (camera) {
      this.appuiEclate = this.eclate && !this.visiteActive && camera === "orbite" ? p : null;
      if (camera === "zoom-fenetre") this.geste = { genre: "fenetre", id: e.pointerId, depart: p, dernier: p };
      else if (camera === "positionner-camera") this.geste = { genre: "positionner", id: e.pointerId, depart: p, dernier: p, glisse: false };
      else if (camera === "regarder-autour") this.geste = { genre: "regarder", id: e.pointerId, dernier: p };
      else if (camera === "marcher") this.geste = { genre: "marcher", id: e.pointerId, depart: p, dernier: p };
      else if (camera === "zoom-etendu") return;
      else this.geste = { genre: camera === "panoramique" || (camera === "orbite" && e.shiftKey) ? "pan" : camera === "zoom" ? "zoom" : "orbite", id: e.pointerId, dernier: p };
      return;
    }
    // Au toucher, pas de survol : le point touché est d'abord survolé (inférence), puis appuyé.
    if (e.pointerType === "touch") {
      this.dernierEcran = p;
      this.emettre("survol", p);
    }
    this.geste = { genre: "outil", id: e.pointerId, depart: p, dernier: p, glisse: false, ...(e.pointerType === "touch" ? { debut: performance.now() } : {}) };
    this.emettre("appui", p);
    if (e.pointerType === "touch") this.majLoupe(p);
  };

  private surMouvement = (e: PointerEvent): void => {
    const p = this.ecran(e);
    this.dernierEcran = p;
    if (this.pointeurs.has(e.pointerId)) this.pointeurs.set(e.pointerId, p);
    const g = this.geste;
    const nav = this.rappels.navigation();
    if (g?.genre === "deux") {
      const [a, b] = [...this.pointeurs.values()] as [Point2, Point2];
      if (!a || !b) return;
      const distance = Math.hypot(b.x - a.x, b.y - a.y);
      const centre = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (g.distance > 1 && distance > 1) this.zoomer(Math.pow(distance / g.distance, borneSensibilite(nav.sensibiliteZoom) * (nav.inverserZoom ? -1 : 1)), centre);
      const dx = centre.x - g.centre.x;
      const dy = centre.y - g.centre.y;
      if (nav.deuxDoigts === "orbite") this.orbiter(dx * borneSensibilite(nav.sensibiliteOrbite) * (nav.inverserOrbite ? -1 : 1), dy * borneSensibilite(nav.sensibiliteOrbite) * (nav.inverserOrbite ? -1 : 1));
      else this.panoramique(dx * facteurPan(nav), dy * facteurPan(nav));
      this.geste = { genre: "deux", distance, centre };
      return;
    }
    if (g?.genre === "poignee") {
      if (g.id !== e.pointerId || !this.nuage) return;
      g.dernier = p;
      const q = this.surPlanHorizontal(p, this.nuage.altitude);
      if (q) this.dessinerNuage(boiteDe(g.oppose, q));
      return;
    }
    if (g && g.genre !== "outil") {
      if (g.id !== e.pointerId) return;
      const dx = p.x - g.dernier.x;
      const dy = p.y - g.dernier.y;
      g.dernier = p;
      if (g.genre === "fenetre") {
        this.majCadre({ de: g.depart, a: p, genre: "fenetre" });
        return;
      }
      if (g.genre === "positionner") {
        if (Math.hypot(p.x - g.depart.x, p.y - g.depart.y) >= SEUIL_GLISSER_PX) g.glisse = true;
        return;
      }
      if (g.genre === "regarder") {
        this.regarder(dx, dy);
        return;
      }
      if (g.genre === "marcher") {
        this.marcher((p.x - g.depart.x) * 0.2, (p.y - g.depart.y) * 0.2, { courir: e.ctrlKey, vertical: e.shiftKey });
        return;
      }
      if (g.genre === "orbite") {
        const s = borneSensibilite(nav.sensibiliteOrbite) * (nav.inverserOrbite ? -1 : 1);
        this.orbiter(dx * s, dy * s);
      } else if (g.genre === "pan") this.panoramique(dx * facteurPan(nav), dy * facteurPan(nav));
      else this.zoomer(Math.exp(-dy * 0.01 * borneSensibilite(nav.sensibiliteZoom) * (nav.inverserZoom ? -1 : 1)));
      return;
    }
    if (g?.genre === "outil") {
      if (g.id !== e.pointerId) return;
      g.dernier = p;
      if (!g.glisse && Math.hypot(p.x - g.depart.x, p.y - g.depart.y) >= SEUIL_GLISSER_PX) g.glisse = true;
      // Au doigt, le glisser tient lieu de survol : l'aperçu (ligne, rectangle, inférence) suit le doigt, et le
      // relâcher pose le point là où le doigt s'arrête — appuyer-glisser-lâcher, sans touche ni saisie.
      if (e.pointerType === "touch") {
        this.emettre("survol", p);
        this.majLoupe(p);
      }
      this.emettre("glisser", p, 1, g.debut === undefined ? undefined : performance.now() - g.debut);
      this.majInfobulle();
      return;
    }
    if (e.pointerType !== "touch") {
      this.emettre("survol", p);
      this.majInfobulle();
    }
  };

  private surRelache = (e: PointerEvent): void => {
    const p = this.ecran(e);
    this.pointeurs.delete(e.pointerId);
    const g = this.geste;
    if (g?.genre === "deux") {
      if (this.pointeurs.size === 0) this.geste = null;
      return;
    }
    if (g?.genre === "poignee" && g.id === e.pointerId) {
      this.geste = null;
      const q = this.nuage ? this.surPlanHorizontal(p, this.nuage.altitude) : null;
      const b = q ? boiteDe(g.oppose, q) : null;
      // Une boîte réduite à un trait (moins d'un centimètre) n'est pas retenue : la boîte précédente revient.
      if (b && b.xmax - b.xmin >= 0.01 && b.ymax - b.ymin >= 0.01) this.rappels.boiteNuage?.(b);
      else this.dessinerNuage(this.nuage?.boite ?? null);
      return;
    }
    if (g?.genre === "outil" && g.id === e.pointerId) {
      this.geste = null;
      if (this.loupeEn) this.majLoupe(null);
      this.emettre("relache", p);
      const maintenant = performance.now();
      const d = this.dernierClic;
      const proche = !g.glisse && !!d && maintenant - d.t < DOUBLE_MS && Math.hypot(p.x - d.p.x, p.y - d.p.y) < DOUBLE_PX;
      const nombre = (proche ? Math.min(3, d!.nombre + 1) : 1) as 1 | 2 | 3;
      this.dernierClic = g.glisse || nombre === 3 ? null : { t: maintenant, p, nombre };
      this.emettre("clic", p, nombre);
      this.majInfobulle();
      return;
    }
    if (g && g.genre !== "outil" && g.id === e.pointerId) {
      this.geste = null;
      // Étages éclatés : un toucher sans glisser prend l'étage visé (ou lâche celui qui est pris).
      const appui = this.appuiEclate;
      this.appuiEclate = null;
      if (appui && g.genre === "orbite" && Math.hypot(p.x - appui.x, p.y - appui.y) < SEUIL_GLISSER_PX) this.rappels.prendreEtage?.(this.etageSous(p));
      if (g.genre === "fenetre") {
        this.majCadre(null);
        if (Math.hypot(p.x - g.depart.x, p.y - g.depart.y) >= SEUIL_GLISSER_PX) this.zoomFenetre(g.depart, p);
        this.rappels.finOutilCamera?.("zoom-fenetre");
      } else if (g.genre === "positionner") {
        const h = this.rappels.hauteurOeil?.() ?? HAUTEUR_OEIL_DEFAUT;
        const A = versVec3(this.pointVise(g.depart));
        if (g.glisse) this.positionnerCamera(A, h, versVec3(this.pointVise(p)));
        else this.positionnerCamera(A, h);
        this.rappels.finOutilCamera?.("positionner-camera");
      }
    }
  };

  private surAnnulation = (e: PointerEvent): void => {
    this.pointeurs.delete(e.pointerId);
    if (this.loupeEn) this.majLoupe(null);
    const g = this.geste;
    if (g?.genre === "outil") this.abandonner(g.dernier);
    // Rien n'est appliqué : le cadre du zoom disparaît, la boîte du nuage revient, aucun étage n'est pris.
    if (g?.genre === "fenetre") this.majCadre(null);
    if (g?.genre === "poignee") this.dessinerNuage(this.nuage?.boite ?? null);
    this.appuiEclate = null;
    if (this.pointeurs.size === 0 || (g && "id" in g && g.id === e.pointerId)) this.geste = null;
  };

  /**
   * Le navigateur a retiré le pointeur en plein geste (R2-064). Après un relâcher normal, l'événement arrive aussi, mais
   * le pointeur n'est plus suivi : rien à terminer.
   */
  private surPerte = (e: PointerEvent): void => {
    if (this.pointeurs.has(e.pointerId)) this.surAnnulation(e);
  };

  private surSortie = (): void => {
    if (this.geste) return;
    this.dernierEcran = null;
    this.infobulle.style.display = "none";
  };

  /** La personne tourne, déplace ou zoome la vue en ce moment : un travail de fond attend. */
  estManipulee(): boolean {
    return this.pointeurs.size > 0 || performance.now() - this.derniereMolette < 300;
  }

  private derniereMolette = -Infinity;

  private surMolette = (e: WheelEvent): void => {
    e.preventDefault();
    this.finirTransition();
    this.derniereMolette = performance.now();
    const g = interpreterMolette(e, this.rappels.navigation(), true);
    if (g.type === "zoom") this.zoomer(g.facteur, this.ecran(e));
    else if (g.type === "pan") this.panoramique(g.dx, g.dy);
    else this.orbiter(g.dx, g.dy);
  };
}

/** Normale unitaire d'un contour d'aperçu (Newell) ; +Z pour un contour dégénéré. */
function normaleNewell(pts: readonly Vec3[]): Vec3 {
  const n = newell(pts);
  const l = Math.hypot(n.x, n.y, n.z);
  return l < 1e-12 ? { x: 0, y: 0, z: 1 } : { x: n.x / l, y: n.y / l, z: n.z / l };
}

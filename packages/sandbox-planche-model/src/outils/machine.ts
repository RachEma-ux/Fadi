/**
 * Contrat des machines d'états PURES des outils de la Planche (lot 2, fiches PL-02-xx).
 * Le rendu (apps/web) ne fait que traduire les événements du pointeur / clavier en `EvenementOutil`,
 * appeler `traiter`, puis afficher `vue(etat)` ; toute la logique de l'outil est ici, testable sans DOM.
 *
 * Règles communes (cahier-planche §5) :
 * - le point reçu est un rayon caméra → curseur ; la machine fait elle-même l'inférence (`inferer`) avec son
 *   point de départ et ses verrous ;
 * - une saisie au champ Mesures s'applique à l'étape en cours, ou corrige la dernière opération terminée
 *   (un seul pas d'annulation) ;
 * - Ctrl et Alt sont des bascules à l'appui ; Maj agit tant qu'elle est maintenue ;
 * - Échap annule l'opération en cours (sinon : sans effet, l'interface gère le retour à l'outil précédent).
 */
import type { TraceOperation } from "../operations-rejouables.js";
import type { CoucheMur } from "../annotations.js";
import type { PlanDeTravail } from "../reperes.js";
import type { OptionsAccrochage } from "../inference.js";
import type { Modele } from "../geometrie-libre.js";
import type { Maillage } from "../maillage.js";
import type { Repere } from "../annotations.js";
import type { Inference, ModeAlt, Verrou } from "../inference.js";
import type { SectionCourante } from "../profiles.js";
import type { ContexteSaisie } from "../saisie-vcb.js";
import type { Vec3 } from "../vecteur.js";

export interface Rayon {
  readonly origine: Vec3;
  readonly direction: Vec3;
  /** Projection parallèle : toutes les lignes de vue ont cette direction. Absent : elles partent toutes de l'origine. */
  readonly parallele?: true;
}

export type Touche =
  | "Maj"
  | "Ctrl"
  | "Alt"
  | "FlecheHaut"
  | "FlecheBas"
  | "FlecheGauche"
  | "FlecheDroite"
  | "CtrlPlus"
  | "CtrlMoins"
  | "Entree"
  | "Suppr"
  /** (Cas 2, lot 5, n° 55 et 70) Tab : ce qu'attend le champ Mesures (distance, altitude ±0,00, altitude NGF). */
  | "Tab";

export type EvenementOutil =
  /** Déplacement du pointeur ; `tolerance` = rayon d'accrochage en mètres à la profondeur visée. */
  | {
      readonly genre: "survol";
      readonly rayon: Rayon;
      readonly tolerance: number;
      /** (Ajout lot 2, optionnel) Position écran du pointeur, en pixels : élastique du Lasso. */
      readonly ecran?: { x: number; y: number };
    }
  | {
      readonly genre: "clic";
      readonly rayon: Rayon;
      readonly tolerance: number;
      readonly double?: boolean;
      /** (Ajout lot 2, optionnel) Troisième clic rapproché (`MouseEvent.detail === 3`) : Sélection « tout le connecté ». */
      readonly triple?: boolean;
      /** (Ajout lot 2, optionnel) Position écran du clic, en pixels : sommets du contour du Lasso. */
      readonly ecran?: { x: number; y: number };
    }
  /** Début / fin d'un glisser (sélection fenêtre, gomme glissée, main levée). */
  | { readonly genre: "appui"; readonly rayon: Rayon; readonly tolerance: number; readonly ecran: { x: number; y: number } }
  | {
      readonly genre: "glisser";
      readonly rayon: Rayon;
      readonly tolerance: number;
      readonly ecran: { x: number; y: number };
      /** (F03, lot 1, optionnel) Au doigt : millisecondes écoulées depuis l'appui (« toucher, garder, glisser »). */
      readonly toucherDepuis?: number;
    }
  | { readonly genre: "relache"; readonly rayon: Rayon; readonly tolerance: number; readonly ecran: { x: number; y: number } }
  | { readonly genre: "touche"; readonly touche: Touche; readonly etat: "enfoncee" | "relachee" }
  /** Texte validé (Entrée) dans le champ Mesures. */
  | { readonly genre: "saisie"; readonly texte: string }
  | { readonly genre: "echap" };

/** Ce que le rendu affiche ; jamais une donnée de projet (R10). */
/**
 * (Lot Planche 8) Option d'outil : un mode exclusif, choisi indifféremment par une touche, un bouton de la barre d'options
 * ou un bouton au toucher — un seul chemin, `MachineOutil.configurer`. Les libellés viennent du catalogue de messages de
 * l'interface (clé dérivée de l'outil, de l'option et de la valeur), le modèle n'en porte aucun.
 */
export interface OptionOutil {
  readonly id: string;
  readonly valeur: string;
  readonly valeurs: readonly { readonly id: string; readonly disponible: boolean; readonly raccourci?: string }[];
  /**
   * (F02, lot 4) Réglage saisi plutôt que choisi (Dépouille) : un champ dans la barre d'options, `valeur` est son texte,
   * la saisie validée passe par `configurer(id, texte)` ; `valeurs` est alors vide.
   */
  readonly champ?: { readonly unite: string; readonly disponible: boolean };
}

export interface VueOutil {
  /** Consigne de la barre d'état (français, fidèle au relevé). */
  readonly consigne: string;
  /** Libellé et valeur courante du champ Mesures (`null` = champ inactif pour cette étape). */
  readonly mesures: { readonly libelle: string; readonly valeur: string; readonly saisie: ContexteSaisie; /** (F02, lot 1b) Aide affichée après le champ (« Tab : hauteur »). */ readonly aide?: string } | null;
  /** Inférence courante (point, couleur, infobulle). */
  readonly inference: Inference | null;
  /** (Ajout, optionnel) Symbole d'angle droit : sommet et deux directions unitaires (Ligne perpendiculaire à une arête). */
  readonly angleDroit?: { readonly sommet: Vec3; readonly u: Vec3; readonly v: Vec3 };
  /** (Ajout, optionnel) Même longueur : les deux segments égaux (arête de référence, segment en cours), à repérer d'un trait. */
  readonly egaliteLongueur?: { readonly a: readonly [Vec3, Vec3]; readonly b: readonly [Vec3, Vec3] };
  /** (Ajout, optionnel) Sommets de référence marqués d'un anneau noir (chaîne en cours, points survolés). */
  readonly references?: readonly Vec3[];
  /** Aperçu provisoire : segments (polylignes) et faces à dessiner en surimpression. */
  readonly apercu: {
    readonly lignes: readonly (readonly Vec3[])[];
    readonly faces: readonly (readonly Vec3[])[];
    /** (Lot 10a, EX-PREV-02) Trous de chaque face d'aperçu, au même rang que `faces` (absent = aucun trou). */
    readonly trous?: readonly (readonly (readonly Vec3[])[])[];
    /** Rectangle de sélection à l'écran (pixels) et son genre : fenêtre (gauche → droite) ou croisée. */
    readonly cadre?: { readonly de: { x: number; y: number }; readonly a: { x: number; y: number }; readonly genre: "fenetre" | "croisee" };
    /** (Ajout lot 2, optionnel) Contour du Lasso à l'écran (pixels), curseur compris ; carré rouge au premier point. */
    readonly contour?: { readonly points: readonly { x: number; y: number }[]; readonly genre: "fenetre" | "croisee" };
    /** (Ajout, optionnel) Poignées (monde) : petits carrés aux extrémités d'une arête sélectionnée, à glisser. */
    readonly points?: readonly Vec3[];
    /** (Ajout, optionnel) Lignes en pointillé (monde) : trajet d'un point glissé, de sa position d'origine au curseur. */
    readonly pointilles?: readonly (readonly Vec3[])[];
    /** (Extensions, lot 6) Teinte de l'aperçu d'un outil d'extension : lignes, pointillés, points et étiquettes. */
    readonly teinte?: string;
    /** (Lot 4) Étiquettes de texte à afficher près d'un point monde (longueur du Mètre, angle du Rapporteur…). */
    readonly etiquettes?: readonly { readonly point: Vec3; readonly texte: string }[];
    /** (Lot 4) Plan de coupe en aperçu : rectangle à languettes sur la face survolée (origine, normale, demi-tailles). */
    readonly plan?: { readonly origine: Vec3; readonly normale: Vec3; readonly u: Vec3; readonly w: Vec3; readonly demiU: number; readonly demiW: number; readonly couleur: string };
    /** (Lot 4) Rapporteur en aperçu : centre, normale, rayon, direction de départ, angle balayé (rad). */
    readonly rapporteur?: { readonly centre: Vec3; readonly normale: Vec3; readonly rayon: number; readonly depart: Vec3; readonly angle: number; readonly couleur: string };
  };
  /** (F07, lot 3, ajout optionnel) Rampe en cours de tracé : tronçons et paliers jusqu'au curseur, pour le profil en long. */
  readonly rampe?: { readonly calcul: import("../rampes.js").CalculRampe; readonly pente: number };
  /** (F07, lots 8a–8b) Aperçu natif de toiture ou de lucarne, sans écriture. */
  readonly toiture?: {
    readonly mode: "toiture" | "modifier" | "lucarne";
    readonly cible: string | null;
    readonly altitudeEgout: number | null;
    readonly altitudeFaitage: number | null;
    readonly pans: number;
    readonly murs: number;
    readonly panPointe: number | null;
    readonly centrePointe: { readonly x: number; readonly y: number } | null;
    readonly pret: boolean;
    readonly refus: import("../toitures.js").ErreurToiture | "parametres" | "mur-ambigu" | null;
    /** Mur verrouillé qui refuse la toiture (refus « mur-verrouille »). */
    readonly murRefuse?: string;
  };
  /** Ids sélectionnés / survolés, à surligner. */
  readonly selection: readonly string[];
  readonly survol: readonly string[];
  /** Message d'erreur transitoire (saisie refusée…), annoncé par `aria-live`. */
  readonly erreur: string | null;
  /** (Cas 2, lot 2) Note d'information de l'outil (ex. ressaut d'un chanfrein comparé au maximum saisi). */
  readonly note?: string;
  /** (Cas 2, lot 2) Mètre : dernière mesure (décomposée par le panneau Mètre · Mesure) et dernier guide créé. */
  readonly metre?: { readonly derniere: { readonly a: Vec3; readonly b: Vec3 } | null; readonly guide: { readonly id: string; readonly pas: Vec3 } | null };
  /** (Lot Planche 8) Options de l'outil actif, affichées en boutons (barre d'options, toucher). */
  readonly options?: readonly OptionOutil[];
  /** (F02, lot 1a) Lecture de l'outil « Lire la pente » (panneau de droite) : survolée ou épinglée. */
  readonly pente?: {
    readonly genre: import("../modification-f02.js").GenreLecture;
    /** Pente en % (null : verticale) ; plage pour une face gauche. */
    readonly pente: number | null;
    readonly angle: number;
    readonly gauche: { readonly min: number; readonly max: number } | null;
    readonly epinglee: boolean;
  } | null;
  /** (F02, lot 2) État de « Étirer » (panneau de droite) : mode, plans ou fenêtre ou cible, aperçu. */
  readonly etirer?: {
    readonly mode: import("./etirer.js").ModeEtirer;
    readonly axe: import("../etirer-f02.js").AxeCible;
    /** Zone entre les plans (m) ; null tant que les deux plans ne sont pas posés. */
    readonly zone: number | null;
    /** Allongement affiché dans le champ du panneau (texte). */
    readonly allongement: string;
    readonly etires: number;
    readonly deplaces: number;
    readonly fixes: number;
    readonly longueurAvant: number | null;
    readonly longueurApres: number | null;
    readonly pliees: number;
    readonly objetsDeplaces: number;
    readonly objetsEtires: number;
    readonly murs: readonly { readonly id: string; readonly avant: number; readonly apres: number }[];
    readonly baiesDeplacees: number;
    readonly baiesGardees: number;
    readonly facteurs: Readonly<Record<import("../etirer-f02.js").AxeCible, number>> | null;
    readonly avant: Readonly<Record<import("../etirer-f02.js").AxeCible, number>> | null;
    readonly apres: Readonly<Record<import("../etirer-f02.js").AxeCible, number>> | null;
    readonly verrous: readonly import("../etirer-f02.js").AxeCible[];
    readonly composantPartage: boolean;
    readonly pret: boolean;
  };
  /** (F02, lot 3) État de « Copier le long d'un chemin » (panneau de droite) : répartition, valeur, orientation, aperçu. */
  readonly copierChemin?: {
    readonly repartition: import("../copier-chemin-f02.js").RepartitionChemin;
    readonly valeur: string;
    readonly orientation: import("../copier-chemin-f02.js").OrientationChemin;
    readonly cheminChoisi: boolean;
    readonly longueur: number | null;
    readonly aretes: number;
    readonly ferme: boolean;
    readonly copies: number | null;
    readonly entraxe: number | null;
    readonly reste: number | null;
    readonly baseCliquee: boolean;
    readonly pret: boolean;
  };
  /** (F02, lot 1c) État de « Rendre coplanaire » (panneau de droite) : plan visé, altitude saisie, aperçu. */
  /** (F16, lot 3) Pinceau de propriétés : ce que porte l'objet modèle prélevé (`null` : pas encore prélevé). */
  readonly pinceau?: { readonly modele: import("../pinceau-proprietes.js").ResumeModelePinceau | null; readonly options: import("../pinceau-proprietes.js").OptionsPinceau };
  /** (F02, lot 5) Panneau « Projeter sur une face ». */
  readonly projeterFace?: {
    readonly direction: import("../projeter-face-f02.js").DirectionProjection;
    readonly resultat: import("../projeter-face-f02.js").ResultatProjection;
    readonly faceChoisie: boolean;
    readonly aire: number | null;
    readonly pente: number | null;
    readonly projetees: number | null;
    readonly coupees: number | null;
    readonly distance: number | null;
    readonly pret: boolean;
  };
  /** (F02, lot 5) Panneau « Déformer ». */
  readonly deformer?: {
    readonly mode: import("../deformer-f02.js").ModeDeformer;
    readonly profil: import("../deformer-f02.js").ProfilEffiler;
    readonly axe: import("../deformer-f02.js").AxeDeformer | null;
    readonly axeParDefaut: boolean;
    readonly glissement: import("../deformer-f02.js").AxeDeformer | null;
    readonly valeur: string;
    readonly valeurLue: number | null;
    readonly tranches: string;
    readonly tranchesEffectives: number;
    readonly pointFixeClique: boolean;
    readonly sommets: number | null;
    readonly pliees: number;
    readonly composantPartage: boolean;
    readonly pret: boolean;
  };
  /** (F02, lot 6) Panneau « Plier ». */
  readonly plier?: {
    readonly mode: import("../plier-f02.js").ModePlier;
    readonly valeur: string;
    readonly charniere: import("../deformer-f02.js").AxeDeformer | null;
    readonly charniereParDefaut: boolean;
    readonly longueurAxe: import("../deformer-f02.js").AxeDeformer | null;
    readonly longueur: number | null;
    readonly segments: string;
    readonly pointFixeClique: boolean;
    readonly angle: number | null;
    readonly rayon: number | null;
    readonly courbeChoisie: boolean;
    readonly courbe: number | null;
    readonly courbeAretes: number;
    readonly courbeFermee: boolean;
    readonly sommets: number | null;
    /** Faces longues redécoupées en segments ; `null` sans coupe. */
    readonly longues: number | null;
    readonly pret: boolean;
  };
  readonly coplanaire?: {
    readonly mode: import("../modification-f02.js").ModePlan;
    readonly altitude: string;
    readonly faceDesignee: boolean;
    readonly sommets: number;
    readonly deplaces: number;
    /** Plus grand déplacement (m). */
    readonly maximum: number;
    readonly pliees: number;
    readonly composantPartage: boolean;
    readonly pret: boolean;
  };
}

/** Contexte partagé fourni par le rendu à chaque événement. */
export interface ContexteOutil {
  /** (DC-0) Dessin partagé en session : une copie étirée ne change pas la définition qu'un autre peut retrouver en annulant. */
  readonly enSession?: boolean;
  /** (DC-1) « Celle-ci seulement » : un clic de l'outil Interagir ne change que la copie visée. */
  readonly copieSeule?: boolean;
  /** (Cas 2, lot 5) Altitude NGF du ±0,00 du projet ; `null` ou absent = non déclarée (altitudes NGF non évaluées). */
  readonly referenceNGF?: number | null;
  /** (Cas 2, lot 8, n° 100) Altitudes saisies au panneau « Soustraire et garder » : bornes z d'une boîte tracée à plat. */
  readonly altitudesBoite?: { readonly zmin: number; readonly zmax: number } | null;
  /**
   * (Cas 2, lot 8, n° 61, 79) Pose d'un composant d'agence en cours : fichier et valeurs saisis au panneau « Composants
   * dynamiques », face visée (baie d'un mur plein) ; les points sont cliqués dans la vue.
   */
  readonly poseComposant?: { readonly pose: import("../composants-l8.js").Pose; readonly face?: string } | null;
  readonly modele: Modele;
  /** Sélection courante (ids d'entités ou d'occurrences), tenue par l'interface. */
  readonly selection: readonly string[];
  /** Locale du champ Mesures. */
  readonly separateurDecimal: "." | ",";
  /** Sélection de cadre : l'interface fournit les ids dont la projection écran est dans / touche le cadre. */
  readonly entitesDansCadre?: (de: { x: number; y: number }, a: { x: number; y: number }, genre: "fenetre" | "croisee") => readonly string[];
  /** Comparaison neutre des distances pour le clic : la Planche garde tolérance, masques, priorité face/arête et chemin. */
  readonly distanceDevance?: (distance: number, meilleure: number, marge?: number) => boolean;
  /** (F02, lot 2) Projection écran (pixels) d'un point monde, `null` hors champ : fenêtre de l'outil Étirer. */
  readonly projeterEcran?: (p: Vec3) => { x: number; y: number } | null;
  /** (Ajout lot 2, optionnel) Même chose pour un contour polygonal quelconque (Lasso). */
  readonly entitesDansContour?: (contour: readonly { x: number; y: number }[], genre: "fenetre" | "croisee") => readonly string[];
  /** (Ajout lot 2, optionnel) Occurrence (groupe / composant) en cours d'édition ; absent = racine (§5.6). */
  readonly dans?: string;
  /**
   * (Objets O-2) Chemin complet du contexte ouvert (racine → `dans` compris). Dans un composant à plusieurs occurrences,
   * un objet imbriqué a le même identifiant sous chacune : seul le chemin dit laquelle est ouverte (repère, visée).
   * Absent : retrouvé depuis `dans` (première occurrence).
   */
  readonly chemin?: readonly string[];
  /**
   * (Cas 4, C4 étape 5) État des travaux affiché (« existant » ou « projete ») ; absent = tout. Ce que l'état masque n'est
   * ni visé, ni sélectionné, ni accroché.
   */
  readonly etatTravaux?: "existant" | "projete";
  /** (Cas 4, lot C1, étape 1a) Étage isolé par le sélecteur d'étage : les objets des autres niveaux ne sont pas accrochés. */
  readonly etage?: string;
  /** (Lot 5) Matière courante du pot de peinture (id dans `annotations.materiaux`) ; absent = matière par défaut. */
  readonly materiauCourant?: string;
  /** F08.3 : cotes explicites et matière qualifiée par la vue native, sans valeur de repli. */
  readonly parametresCaisson?: import("./caisson.js").ParametresOutilCaisson;
  readonly parametresAgencement?: import("./agencement-bois.js").ParametresOutilAgencement;
  readonly parametresCharpente?: import("../charpente-bois.js").ParametresCharpente;
  readonly parametresAssemblageBois?: import("./assemblage-bois.js").ParametresOutilAssemblageBois;
  readonly parametresPercagesBois?: import("./percages-bois.js").ParametresOutilPercagesBois;
  /** (Cas 4, lot C4) Fond choisi dans le panneau Fonds calés : visé en priorité là où des fonds se superposent. */
  readonly fondCourant?: string;
  /** (Lot 5) Balise choisie dans le panneau Balises ; absent = aucune. */
  readonly baliseCourante?: string;
  /** (Lot 4) Repère de saisie courant (Axes) ; absent = repère du modèle. */
  readonly repere?: Repere;
  /**
   * (Chantier Axes, AX-1) Plan de travail du contexte de travail : plan de dessin hors face survolée (au lieu du sol du
   * monde) et, s'il est verrouillé, contrainte des saisies des outils éligibles (`OUTILS_PLAN_VERROUILLABLE`). Absent =
   * plan XY du repère de saisie.
   */
  readonly planDeTravail?: PlanDeTravail;
  /** (Lot 6) Moteur booléen injecté par l'interface (manifold-3d) ; absent = outils de solides indisponibles. */
  readonly booleens?: AdaptateurBooleens;
  /**
   * (F04, lot 1) Case « Garder les volumes modifiables » cochée dans la vue (Union, Soustraction, Intersection) : le
   * résultat est un volume composé qui garde ses volumes sources. Absent ou faux = booléen ordinaire.
   */
  readonly volumesModifiables?: boolean;
  /** (Lot 4) Hauteur d'œil courante (m) pour les outils caméra, lue par la vue. */
  readonly hauteurOeil?: number;
  /** Lecteur (droit `read`, C25) : mesure sans rien créer (CA-MET-4). */
  readonly lecture?: boolean;
  /** (Lot L12) Section choisie pour les outils Profilé (catalogue sourcé, dimensions saisies ou face) ; absent = aucune. */
  readonly sectionCourante?: SectionCourante;
  /** (Cas 4, étape 4) Épaisseur et hauteur du mur, saisies dans la barre d'options de l'outil Mur ; absent = saisie invalide. */
  readonly parametresMur?: { readonly epaisseur: number; readonly hauteur: number; readonly couches?: readonly CoucheMur[]; readonly type?: string };
  /** (Cas 4, lot C1, étape 2) Genre, largeur, hauteur, allège et vantaux de la baie, saisis dans la barre de l'outil Baie ; absent = saisie invalide. */
  /** (Cas 4, lot C1, étape 4a) Épaisseur, usage et décalage du dessus de la dalle, saisis dans la barre de l'outil Dalle ; absent = saisie invalide. */
  readonly parametresDalle?: { readonly epaisseur: number; readonly usage: import("../dalles.js").UsageDalle | null; readonly decalage: number };
  /** (Cas 4, lot C1, étape 4b) Type, pente, épaisseur et décalage de base de l'outil Toiture (barre d'options). */
  /** (Cas 4, lot C1, étape 4c) Niveaux, largeur, contremarches et paillasse de l'outil Escalier (barre d'options). */
  readonly parametresEscalier?: import("../escaliers.js").ParametresEscalier;
  /** (Famille F07, lot 1) Façon de suivre, valeurs et niveau de l'outil Garde-corps (barre d'options) ; absent = saisie invalide. */
  readonly parametresGardeCorps?: import("./garde-corps.js").ParametresOutilGardeCorps;
  /** (Famille F07, lot 3, point 94) Valeurs de la barre d'options de l'outil Rampe. */
  readonly parametresRampe?: import("./rampe.js").ParametresOutilRampe;
  /** (Famille F07, lot 5, point 99) Valeurs saisies dans la barre de l'outil Menuiserie (contrôlées selon le genre de la baie visée). */
  readonly parametresMenuiserie?: import("../menuiseries-generees.js").ParametresMenuiserie;
  /** (Famille F07, lot 6) Sol et plinthe saisis dans la barre de l'outil Sol et plinthes. */
  readonly parametresSolPlinthes?: import("../sols-plinthes.js").ParametresSolPlinthes;
  /** (Famille F07, lot 7, point 110) Barre de l'outil Profil le long d'un chemin. */
  readonly parametresProfilChemin?: import("./profil-chemin.js").ParametresOutilProfilChemin;
  readonly parametresToiture?: import("../toitures.js").ParametresToiture;
  /** L'interface demande une validation explicite après l'aperçu même pour une toiture plate. */
  readonly apercuToitureExplicite?: boolean;
  readonly ajusterMurContourToiture?: boolean;
  readonly parametresLucarne?: {
    readonly type: import("../toitures.js").SaisieLucarne["type"];
    readonly largeur: number;
    readonly profondeur: number;
    readonly hauteur: number;
    readonly pan: number | null;
    readonly centre: { readonly x: number; readonly y: number } | null;
    readonly centreInvalide: boolean;
  };
  /** (Famille F21, lot 1) Appareil à poser (panneau Réseaux électriques) ; absent = rien de choisi. */
  readonly parametresAppareil?: import("./appareil-electrique.js").ParametresOutilAppareil;
  /** (Famille F21, lot 2) Circuit du câble à tracer (panneau Réseaux électriques) ; absent = aucun circuit choisi. */
  readonly parametresCable?: import("./tracer-cables.js").ParametresOutilCable;
  /** (F21, lot 4) Paramètres de l'outil « Panneaux solaires » fournis par le panneau Réseaux électriques. */
  readonly parametresSolaire?: import("./panneaux-solaires.js").ParametresOutilSolaire;
  readonly parametresBaie?: { readonly genre: import("../annotations.js").GenreBaie; readonly largeur: number; readonly hauteur: number; readonly allege: number; readonly vantaux: 1 | 2 };
  /** (Cas 4, étape 7b) Date du jour « AAAA-MM-JJ » (outil Réserve) ; absent = aucune réserve posée. */
  readonly aujourdhui?: string;
  /** (Cas 2, lot 2) Réglages d'accrochage du panneau « Accrochage » (genre forcé, genres coupés, presque, pas). */
  readonly accrochage?: OptionsAccrochage;
  /** (Cas 4, lot C4, étape 7f) Points mesurés accrochables d'un nuage (tranche affichée, 3 nombres par point, m). */
  readonly pointsMesures?: Float32Array;
}

/** Moteur booléen de maillages (lot 6, MO-4) : synchrone une fois chargé ; les maillages sont en coordonnées monde. */
export interface AdaptateurBooleens {
  union(a: Maillage, b: Maillage): Maillage;
  difference(a: Maillage, b: Maillage): Maillage;
  intersection(a: Maillage, b: Maillage): Maillage;
  /** (Cas 2, lot 8, n° 15) Aire de l'union de contours plans (x, y), règle de remplissage positive. */
  aireUnion?(contours: readonly (readonly (readonly [number, number])[])[]): number;
  /** (Protocole 1.4) Opérations planes du même moteur ; absentes = moteur sans opérations planes. */
  readonly plans?: AdaptateurPlans;
}

/** Point du plan horizontal (x, y), en mètres, coordonnées monde. */
export type PointPlan = readonly [number, number];
/** Polygone du plan : contour extérieur (sens trigonométrique) et trous (sens horaire). */
export interface PolygonePlan {
  readonly exterieur: readonly PointPlan[];
  readonly trous: readonly (readonly PointPlan[])[];
}

/**
 * (Protocole 1.4) Opérations planes : coupe horizontale de solides à une hauteur, projection au sol, union de
 * polygones. Le résultat est toujours l'union (aucun recouvrement compté deux fois) ; « booléen de maillage », jamais
 * exact au sens B-Rep.
 */
export interface AdaptateurPlans {
  coupe(solides: readonly Maillage[], hauteur: number): PolygonePlan[];
  projection(solides: readonly Maillage[]): PolygonePlan[];
  union(polygones: readonly PolygonePlan[]): PolygonePlan[];
}

export interface Transition<E> {
  readonly etat: E;
  /** Nouveau modèle si l'opération a été validée (sinon inchangé). */
  readonly modele?: Modele;
  /** Nouvelle sélection si l'outil la change. */
  readonly selection?: readonly string[];
  /** `true` si ce pas remplace le précédent dans l'historique (correction au champ Mesures). */
  readonly remplaceDernier?: boolean;
  /** Libellé de l'opération pour l'historique (« Ligne », « Rectangle »…). */
  readonly operation?: string;
  /** F20.1 : descriptif du geste validé, null si ce geste ne peut pas être décrit sans ses cibles. */
  readonly operationRejouable?: TraceOperation;
  /** (Ajout lot 2, optionnel) Nouveau contexte d'édition : id d'occurrence, ou `null` = retour à la racine. */
  readonly dans?: string | null;
  /** (Objets O-2) Chemin complet du nouveau contexte (racine → `dans`), quand `dans` est donné. */
  readonly chemin?: readonly string[];
  /** (Ajout lot 3, optionnel) Outil à activer après cette transition (Diviser rend la main à Sélection). */
  readonly outil?: string;
  /**
   * (Chantier Axes, AX-1) Nouveau repère de travail posé par l'outil Axes : l'interface le pousse dans le contexte de
   * travail (personnel, hors historique de géométrie, AX-D3) ; le modèle n'est pas modifié.
   */
  readonly repereTravail?: Repere;
  /** (Lot 4) `true` : revenir à l'outil précédent (Axes, outils temporaires). */
  readonly outilPrecedent?: boolean;
  /** (Lot 5) Nouvelle matière courante du pot de peinture (Prélever) ; `null` = matière par défaut. */
  readonly materiauCourant?: string | null;
  /** (Lot 5) Nouvelle balise courante (Alt = prélever). */
  readonly baliseCourante?: string | null;
  /** (Lot 4) Texte à faire saisir par l'interface (outil Texte) : l'interface renvoie le résultat par `saisie`. */
  readonly editerTexte?: { readonly id: string; readonly texte: string };
  /** (Cas 2, lot 5, n° 110) Point d'observation cliqué (monde) : l'interface trace la course solaire et les masques. */
  readonly pointObserve?: Vec3;
  /** (F17, lot 2) Rayon du diagramme solaire 3D réglé par la poignée, un clic ou une saisie (m). */
  readonly rayonDiagrammeSolaire?: number;
  /** (F17, socle 0) Rayon visé pour régler le pas de la grille d'analyse par la poignée : l'interface le coupe par la face. */
  readonly rayonPasGrille?: Rayon;
  /** (F17, socle 0) Pas de la grille d'analyse tapé dans Mesures (m). */
  readonly pasGrille?: number;
  /** (F06, lot 1) Point désigné (monde) pour une valeur d'un panneau : la cote d'aplatissement du fond DAO. */
  readonly pointDesigne?: Vec3;
}

/** (Lot Planche 9, EX-CMD-04) Touche de modification enfoncée puis relâchée seule (sans autre touche ni geste). */
export type ModificateurSeul = "Maj" | "Ctrl" | "Alt";

export interface MachineOutil<E> {
  readonly id: string;
  initial(): E;
  traiter(etat: E, ev: EvenementOutil, ctx: ContexteOutil): Transition<E>;
  vue(etat: E, ctx: ContexteOutil): VueOutil;
  /** (Lot Planche 8, facultatif) Choisit la valeur d'une option déclarée dans `VueOutil.options`. */
  configurer?(etat: E, option: string, valeur: string, ctx: ContexteOutil): Transition<E>;
  /**
   * (Lot Planche 9, facultatif) Bascule déclenchée par une touche de modification frappée seule : appui puis relâchement
   * sans qu'aucune autre touche, aucun geste du pointeur ni aucune commande ne s'en soit servi (EX-CMD-04). Les outils
   * qui l'implémentent ne lisent plus l'appui de cette touche ; les autres gardent leurs modificateurs maintenus.
   */
  modificateurSeul?(etat: E, touche: ModificateurSeul, ctx: ContexteOutil): Transition<E>;
}

export type { Inference, ModeAlt, Verrou };

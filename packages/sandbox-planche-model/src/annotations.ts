/**
 * Annotations et attributs de la Planche (lots 4 à 6) — types purs, rangés dans `Modele.annotations` :
 * guides du Mètre et du Rapporteur, cotes, textes, plans de coupe, matières d'apparence (C15), balises (P-9 : une
 * balise correspond à un calque de l'Atelier ; la correspondance est faite à la persistance, lot 7) et repère de
 * saisie des Axes (R5 : jamais le repère des coordonnées stockées). Les identifiants sortent du même compteur que la
 * géométrie (`prochainId`), préfixés : `g` guide, `c` cote, `t` texte, `p` plan de coupe, `m` matière, `b` balise.
 *
 * Les opérations sont dans `geometrie-libre.ts` (`modifierAnnotations`, `peindreFaces`, `peindreOccurrences`,
 * `baliserOccurrences`, `redimensionner`) : elles passent par le chantier `Travail`, donc par un pas d'annulation.
 */
import type { Reserve } from "./reserves.js";
import type { ParcoursVisite } from "./parcours-visite.js";
import type { Dalle } from "./dalles.js";
import type { Toiture } from "./toitures.js";
import type { ProfilMurSousToiture } from "./murs-sous-toiture.js";
import type { AppareilElectrique, CableElectrique, Circuit } from "./reseaux-electriques.js";
import type { ObjetEscalierV2 } from "./objet-escalier-v2.js";
import type { Escalier } from "./escaliers.js";
import type { GardeCorps } from "./garde-corps.js";
import type { MenuiserieGeneree } from "./menuiseries-generees.js";
import type { SolPlinthes } from "./sols-plinthes.js";
import type { Rampe } from "./rampes.js";
import type { Variante } from "./variantes.js";
import type { TypeMur } from "./types-murs.js";
import type { Fond, OriginalFond } from "./fonds.js";
import type { ImageTexture, TextureMatiere } from "./textures.js";
import type { ParametresMatiere } from "./matieres-parametriques.js";
import type { Coloris } from "./coloris.js";
import type { SurfaceMatiere } from "./surface-matiere.js";
import type { Reference } from "./references.js";
import type { ReglagesEnveloppe } from "./enveloppe.js";
import type { PlanDeVol } from "./plan-de-vol.js";
import type { ReglagesPresentation } from "./presentation.js";
import type { Emplacement } from "./emplacement.js";
import type { PointDeBase } from "./point-de-base.js";
import type { PointControlePosition } from "./controle-position.js";
import type { RepereEnregistre } from "./reperes.js";
import type { Id } from "./geometrie-libre.js";
import type { Vec3 } from "./vecteur.js";

export type Guide =
  /** Ligne de guide infinie (depuis une arête) : point et direction unitaire. */
  | { readonly id: Id; readonly genre: "ligne"; readonly origine: Vec3; readonly direction: Vec3; /** (C2, D4b, D7-F11-197) Nom de file de trame (lettre ou chiffre saisi) ; absent = simple guide. */ readonly nom?: string }
  /** Guide fini (depuis un point) : segment. */
  | { readonly id: Id; readonly genre: "segment"; readonly origine: Vec3; readonly fin: Vec3; readonly nom?: string }
  /** Point de guide. */
  | { readonly id: Id; readonly genre: "point"; readonly origine: Vec3 };

/**
 * (Cas 2, lot 1 « Cotation ») Champs communs à toutes les cotes : texte forcé (remplace la valeur affichée, la valeur
 * mesurée reste lisible dans l'Info entité), style de cote nommé (`ReglagesPlanche.stylesCote`), chemin du contexte
 * ouvert à la création (association aux sommets d'un groupe ou d'un composant ouvert ; absent = racine).
 */
/**
 * (C2, D4b, D7-F11-186) Style d'un texte ou d'une cote : police de l'application (aucune police téléchargée), hauteur
 * sur le papier (mm, série ISO 3098) et alignement. Absent = style par défaut.
 */
export type PoliceTexte = "sans" | "serif" | "mono";
export type AlignementTexte = "gauche" | "centre" | "droite";
export interface StyleTexte {
  readonly police?: PoliceTexte;
  readonly hauteurTexte?: number;
  readonly alignement?: AlignementTexte;
}

export interface ChampsCote extends StyleTexte {
  readonly texteForce?: string;
  readonly style?: Id;
  readonly chemin?: readonly Id[];
  /** (Protocole 1.3, cas 2 lot 4) Balise de l'annotation (balise courante ou réservée aux cotes à la création) : la balise cachée, l'annotation l'est aussi ; absent = toujours montrée. */
  readonly balise?: Id;
}

/** Direction mesurée d'une cote linéaire : vraie longueur, composante horizontale, dénivelé, ou selon un axe du repère. */
export type DirectionCote = "alignee" | "horizontale" | "verticale" | "axe-x" | "axe-y" | "axe-z";

/** (PL1-192) Rayon (« R 1,20 ») ou diamètre (« ⌀ 2,40 ») d'une courbe. */
export type MesureCourbe = "rayon" | "diametre";

/** Plage gardée d'une cote (saisie par l'utilisateur, jamais fournie par la Planche) : bornes en mètres, au moins une. */
export interface PlageCote {
  readonly min?: number;
  readonly max?: number;
}

export type Cote =
  /** Cote linéaire entre deux points ; `sommets` = association aux sommets (la valeur suit leur déplacement). */
  | (ChampsCote & {
      readonly id: Id;
      readonly genre: "lineaire";
      readonly a: Vec3;
      readonly b: Vec3;
      readonly sommets?: readonly [Id, Id];
      /** Point par lequel passe la ligne de cote (décalage par rapport au segment mesuré). */
      readonly position: Vec3;
      /** (Cas 2, lot 1) Direction mesurée ; absent = alignée. */
      readonly direction?: DirectionCote;
      /** (Cas 2, lot 1) Plage gardée : une opération qui sort la cote de sa plage est signalée, jamais corrigée. */
      readonly plage?: PlageCote;
    })
  /** Cote de diamètre ou de rayon d'une courbe (cercle, polygone, arc). */
  | (ChampsCote & {
      readonly id: Id;
      readonly genre: "diametre";
      readonly courbe: Id;
      readonly centre: Vec3;
      readonly rayon: number;
      readonly normale: Vec3;
      readonly position: Vec3;
      /**
       * (PL1-192) Grandeur affichée. Présente, la cote suit sa courbe et se mesure sur elle ; absente (cote posée avant
       * PL1-192), elle garde le diamètre enregistré.
       */
      readonly mesure?: MesureCourbe;
    })
  /** (Cas 2, lot 1) Cote de niveau : altitude d'un point rapportée au ±0,00 du projet (z = 0) ou à l'altitude NGF déclarée. */
  | (ChampsCote & {
      readonly id: Id;
      readonly genre: "niveau";
      readonly point: Vec3;
      readonly sommet?: Id;
      readonly reference: "projet" | "ngf";
      readonly position: Vec3;
      /**
       * (Cas 4, C3, recette F09) Altitude du ±0,00 dans laquelle la cote a été posée (terrain GeoData) : elle l'emporte
       * sur le ±0,00 du projet, pour qu'une cote d'altitude lise le même zéro que le terrain qu'elle cote.
       * Posée par les seules commandes du terrain, elle dit aussi d'où vient la cote (`estCoteDuTerrain`).
       */
      readonly altitudeZero?: number;
      /** (Cas 4, C3, recette F09) Système vertical déclaré (point de base), affiché après la valeur. */
      readonly systeme?: string;
    })
  /** (Cas 2, lot 1) Cote de pente entre deux points : dénivelé / distance horizontale en %, flèche dans le sens de la descente. */
  | (ChampsCote & {
      readonly id: Id;
      readonly genre: "pente";
      readonly a: Vec3;
      readonly b: Vec3;
      readonly sommets?: readonly [Id, Id];
      readonly position: Vec3;
    })
  /** (Cas 2, lot 1) Cote angulaire (Rapporteur) : sommet de l'angle et un point sur chacun des deux côtés. */
  | (ChampsCote & {
      readonly id: Id;
      readonly genre: "angulaire";
      readonly centre: Vec3;
      readonly a: Vec3;
      readonly b: Vec3;
      readonly normale: Vec3;
      readonly position: Vec3;
    });

export type TexteAnnotation =
  /** Texte avec repère : ancre sur une entité (ou un point), position du texte, ligne de rappel entre les deux. */
  | (StyleTexte & {
      readonly id: Id;
      readonly genre: "repere";
      readonly ancre: Vec3;
      readonly entite?: Id;
      /** (Cas 2, lot 1) Chemin du contexte de l'entité (racine si absent) : l'ancre suit l'entité quand elle bouge. */
      readonly chemin?: readonly Id[];
      readonly position: Vec3;
      readonly texte: string;
      readonly etiquettePiece?: boolean;
      /** (Protocole 1.3, cas 2 lot 4) Balise du texte : la balise cachée, le texte l'est aussi ; absent = toujours montré. */
      readonly balise?: Id;
    })
  /** Texte écran : fixé en pixels, ne suit pas la caméra. */
  | (StyleTexte & { readonly id: Id; readonly genre: "ecran"; readonly ecran: { readonly x: number; readonly y: number }; readonly texte: string; readonly balise?: Id });

export interface PlanDeCoupe {
  readonly id: Id;
  readonly origine: Vec3;
  /** Normale unitaire : la partie du modèle du côté de la normale est coupée (cachée) quand la coupe est active. */
  readonly normale: Vec3;
  /** Axes unitaires du rectangle dessiné et ses demi-tailles (épouse la face d'origine). */
  readonly u: Vec3;
  readonly w: Vec3;
  readonly demiU: number;
  readonly demiW: number;
  readonly actif: boolean;
  readonly inverse: boolean;
  readonly nom: string;
  /** (Cas 2, lot 4) Profondeur vue au-delà de la coupe (m) : plus loin, rien n'est dessiné ; absente = sans limite. */
  readonly profondeur?: number;
  /** (Cas 2, lot 4) Balise du plan de coupe. */
  readonly balise?: Id;
}

/** Matière d'apparence : nom et couleur unie (`#rrggbb`), jamais une donnée de projet (C15, P-8). */
export interface Materiau {
  readonly id: Id;
  readonly nom: string;
  readonly couleur: string;
  /** (Cas 4, étape 5) Motif de hachure de la matière coupée (`annotations.motifs`) ; absent = aplat gris. */
  readonly motif?: Id;
  /** (Protocole 1.6) Opacité de rendu, de 0,05 à 1 exclu (gabarits, servitudes en volumes) ; absente = opaque. */
  readonly opacite?: number;
  /** (F08, lot 0) Matière-panneau : épaisseur (m) et source, saisies par l'utilisateur ; absentes = non déclarées. */
  readonly epaisseur?: number;
  readonly source?: string;
  /** (F12, lot 2) Provenance : matière copiée depuis la bibliothèque de matières (identifiant, version) ; absente = créée dans la Planche. */
  readonly bibliotheque?: { readonly id: string; readonly version: number };
  /** (F08, lot 1) Format brut de la matière (m), saisi par l'utilisateur ; absent = non évalué. */
  readonly format?: { readonly longueur: number; readonly largeur: number };
  /** (F12, lot 3) Référence de nuancier (teinte d'un nuancier chargé par l'administrateur) ; absente = aucune. */
  readonly nuancier?: ReferenceNuancier;
  /** (F12, lot 5a) Texture : image (gardée sous son empreinte dans `annotations.textures`) et taille réelle du motif. */
  readonly texture?: TextureMatiere;
  /** (F12, lot 7a) Matière paramétrique : paramètres saisis dont sont tirées sa texture et sa hachure ; absents = aucune. */
  readonly parametrique?: ParametresMatiere;
  /** (F12, lot 7b) Coloris : réglages appliqués au rendu de la texture partagée avec la matière d'origine ; absent = aucun. */
  readonly coloris?: Coloris;
  /** (FAB-176) Rugosité et relief, employés par la seule présentation ; absents = non évalués, rendu mat. */
  readonly surface?: SurfaceMatiere;
  /** (FAB-176) Jour de lecture à la source (AAAA-MM-JJ), repris de la bibliothèque. */
  readonly lueLe?: string;
}

/** (F12, lot 3) Référence d'une teinte de nuancier : la note, pas la couleur (la couleur reste celle de la matière). */
export interface ReferenceNuancier {
  readonly nuancier: string;
  readonly code: string;
  readonly nom: string;
  readonly source: string;
}

export interface Balise {
  readonly id: Id;
  readonly nom: string;
  readonly couleur: string;
  readonly visible: boolean;
  /** (Cas 2, lot 2) Balise exclue de l'accrochage : ses objets restent affichés, rien ne s'y accroche. */
  readonly horsAccrochage?: boolean;
  /** (Cas 2, lot 4) Verrouillée : ce qu'elle porte n'est ni sélectionnable ni modifiable (fond de plan protégé). */
  readonly verrouillee?: boolean;
  /** (Cas 2, lot 4) Épaisseur de trait en mm papier, saisie ou reprise du gabarit ; absente = épaisseur de la sortie. */
  readonly epaisseur?: number;
  /** (Cas 2, lot 4) Type de trait des sorties ; absent = continu. */
  readonly trait?: import("./balises-l4.js").TraitBalise;
  /** (Cas 2, lot 4) Phase : existant, à démolir ou projeté (vues d'état) ; absente = hors phase. */
  readonly phase?: import("./balises-l4.js").PhaseBalise;
  /** (C2, D3a, D7-F11-065) Dénominateur de la plus petite échelle où la balise est dessinée (100 : cachée à 1:200) ; absente = toujours. */
  readonly echelleMax?: number;
}

/** Repère de saisie (outil Axes) : origine et axes unitaires rouge / vert / bleu dans le repère stocké. */
export interface Repere {
  readonly origine: Vec3;
  readonly x: Vec3;
  readonly y: Vec3;
  readonly z: Vec3;
}

/** Scène (panneau §6.8) : caméra enregistrée par commande, comme une vue 3D (D-053). */
export interface Scene {
  readonly id: Id;
  readonly nom: string;
  readonly position: Vec3;
  readonly cible: Vec3;
  readonly champDeVision: number;
  readonly projection: "perspective" | "parallele";
  /** (PL1-221) Perspective à verticales droites ; absent = perspective ordinaire. Sans objet en projection parallèle. */
  readonly verticales?: true;
  /** Ombres affichées dans la scène (sinon option d'affichage, R10). */
  readonly ombres?: boolean;
  /**
   * (Chantier Axes, AX-3) Repère de travail rappelé par la scène, sur option explicite : instantané (jamais modifié
   * ensuite), identifiant et révision du repère enregistré d'origine s'il y en avait un, plan et verrou. Absent : la
   * scène ne rappelle que la caméra (scènes antérieures inchangées).
   */
  readonly repere?: CaptureRepere;
  /** (Cas 2, lot 4) État de la vue mémorisé : balises visibles, plans actifs, objets masqués, style ; absent = caméra seule. */
  readonly etat?: Partial<import("./balises-l4.js").EtatScene>;
  /** (Cas 2, lot 4) Échelle nominale (dénominateur, 100 pour 1:100) d'une scène en projection parallèle. */
  readonly echelle?: number;
  /** (Cas 2, lot 4) Date et heure du soleil rappelées par la scène (heure locale du projet, saisie). */
  readonly soleil?: import("./balises-l4.js").SoleilScene;
  /** (F14, lot 1) Rang dans son conteneur de la liste « Mes scènes » ; absent = après les scènes rangées, ordre de création. */
  readonly ordre?: number;
  /** (F14, lot 1) Dossier de scènes (`reglages.dossiersScenes`) ; absent = premier niveau. */
  readonly dossier?: Id;
}

/**
 * Correspondance source → modèle consignée à l'import (chantier Axes, AX-5 ; concept § 9) : format, nom du fichier,
 * mètres par unité du fichier. Seule cette correspondance explicite permet un export « en coordonnées d'origine » ;
 * aucune correspondance géographique n'est déduite.
 */
export interface CorrespondanceImport {
  readonly id: Id;
  readonly format: "obj" | "stl" | "ifc" | "gltf" | "glb" | "ply" | "3mf" | "dae" | "3ds" | "fbx";
  readonly fichier: string;
  readonly metresParUnite: number;
  /** Import IFC : chaque objet porte son origine (`donnees.ifc.origine`) ; absent pour un import antérieur au 22 décembre 2026. */
  readonly origines?: true;
}

/** Capture de repère d'une scène (chantier Axes, AX-3). */
export interface CaptureRepere {
  readonly instantane: Repere;
  readonly id?: Id;
  readonly revision?: number;
  readonly plan: "xy" | "xz" | "yz";
  readonly verrou: boolean;
}

/** Réglages de la Planche (panneau Info modèle §6.11) : données de la Planche ; la précision d'affichage reste une préférence (R10). */
export interface ReglagesPlanche {
  readonly accrochageLongueur: number | null;
  readonly accrochageAngle: number | null;
  readonly extremitesTexte: "aucune" | "barre" | "fleche-ouverte" | "fleche-fermee" | "point";
  readonly alignerTexte: "ecran" | "epingle";
  readonly extremitesCote: "aucune" | "barre" | "fleche-ouverte" | "fleche-fermee" | "point";
  readonly alignerCote: "dessus" | "centre" | "exterieur" | "ecran";
  /** (Cas 2, lot 1) Format des valeurs de cote ; absent = mètres. */
  readonly formatCote?: FormatCote;
  /** (Cas 2, lot 1) Style appliqué aux cotes sans style propre ; absent = réglages ci-dessus. */
  readonly styleCote?: Id;
  /** (Cas 2, lot 1) Styles de cote nommés ; absent = aucun. */
  readonly stylesCote?: Readonly<Record<Id, StyleCote>>;
  /** (Extension « Emplacement ») Position saisie de la Planche et nord vrai ; absent = non renseigné. */
  readonly emplacement?: Emplacement;
  /** (Protocole des extensions, lot 5) Données attachées au projet par les extensions : `{ <extension> : { <clé> : valeur } }`. */
  readonly donneesExtensions?: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  /** (Cas 4, étape 2) Point de base du projet : coordonnées projetées déclarées de l'origine ; absent = non déclaré. */
  readonly pointDeBase?: PointDeBase;
  /** (D20) Points de contrôle entre la parcelle et le bâtiment, saisis ; absent = écart non évalué. */
  readonly pointsControle?: readonly PointControlePosition[];
  /** (Cas 2, lot 2) Unité d'affichage et de saisie des longueurs ; absent = mètres. Les valeurs stockées restent en mètres. */
  readonly uniteSaisie?: UniteSaisie;
  /** (Cas 2, lot 2) Paramètres nommés du projet (valeurs saisies par l'utilisateur, en mètres). */
  readonly parametres?: Readonly<Record<Id, ParametreProjet>>;
  /** (Cas 2, lot 2) Ressaut maximal à signaler, saisi par l'utilisateur avec sa source ; absent = « non évalué ». */
  readonly ressautMax?: { readonly valeur: number; readonly source: string };
  /** (Cas 2, lot 3) Tolérances du relevé du Contrôle, saisies dans le panneau ; absent = tolérances d'origine. */
  readonly controle?: import("./controle-l3.js").ReglagesControle;
  /** (Cas 2, lot 3) Fichier de règles des pièces du permis, sourcé, archivé tel quel ; absent = complétude non évaluée. */
  readonly reglesPieces?: import("./controle-l3.js").ReglesPieces;
  /** (Cas 2, lot 4) Balises réservées par genre : chaque cote, texte ou plan de coupe créé reçoit la sienne. */
  readonly balisesReservees?: import("./balises-l4.js").BalisesReservees;
  /** (Cas 2, lot 4) Gabarit d'agence appliqué à la création de la Planche : fichier archivé tel quel. */
  readonly gabarit?: import("./balises-l4.js").GabaritApplique;
  /** (Cas 2, lot 7) Statut et indice de révision de la Planche, saisis ; repris par chaque jalon. Absent = non renseigné. */
  readonly revision?: import("./versions-l7.js").Revision;
  /** (Cas 2, lot 7) Fiche d'identité du projet, saisie une fois, reprise dans les pièces émises ; champ absent = non renseigné. */
  readonly ficheProjet?: import("./versions-l7.js").FicheProjet;
  /** (F14, lot 1) Dossiers de la liste « Mes scènes » (un seul niveau), avec leur rang ; absent = aucun. */
  readonly dossiersScenes?: readonly import("./scenes-liste.js").DossierScenes[];
  /** (C2, D1a) Table des échelles du gabarit d'agence (unité de cote, précision, plumes par échelle) ; absent = aucune. */
  readonly echellesAgence?: readonly import("./echelles.js").LigneEchelle[];
  /** (C2, D2b) Table de plumes de l'agence : couleur de balise vers plume et gris ; absente = aucune (rien n'est fourni par Fadi). */
  readonly plumesAgence?: readonly import("./sorties.js").LignePlume[];
  /** (C2, D2c) Table des calques de l'agence : balise (par son nom) vers nom de calque de sortie ; absente = noms des balises. */
  readonly calquesAgence?: import("./sorties.js").TableCalques;
}
/** (Cas 2, lot 2) Unité d'affichage et de saisie. */
export type UniteSaisie = "m" | "cm" | "mm" | "pieds-pouces";
/** (Cas 2, lot 2) Paramètre nommé du projet (épaisseur de mur, hauteur sous plafond, module…), valeur en mètres. */
export interface ParametreProjet {
  readonly id: Id;
  readonly nom: string;
  readonly valeur: number;
}
/** Format des valeurs de cote : mètres, mètres avec le millimètre en exposant (à la française), centimètres sans unité. */
export type FormatCote = "metres" | "metres-mm" | "centimetres";

/** (Cas 2, lot 1) Style de cote nommé : extrémités, alignement du texte et format, appliqués cote par cote. */
export interface StyleCote {
  readonly id: Id;
  readonly nom: string;
  readonly extremites: ReglagesPlanche["extremitesCote"];
  readonly aligner: ReglagesPlanche["alignerCote"];
  readonly format: FormatCote;
}

export const REGLAGES_DEFAUT: ReglagesPlanche = { accrochageLongueur: 0.01, accrochageAngle: 15, extremitesTexte: "fleche-fermee", alignerTexte: "epingle", extremitesCote: "barre", alignerCote: "centre" };

/**
 * Lien d'une surface étendue depuis des arêtes (Pousser/Tirer d'arêtes, écart Fadi D-196) : quand les arêtes sources
 * bougent, la surface est recalculée ; si la surface elle-même est modifiée (sommets créés déplacés ou effacés,
 * géométrie étrangère rattachée), le lien est rompu et la surface devient de la géométrie libre ordinaire.
 */
export interface Extrusion {
  readonly id: Id;
  readonly genre: "balayage" | "couronne";
  /** Arêtes sources (contexte racine). */
  readonly sources: readonly Id[];
  /** Balayage : déplacement ; couronne : `distance` (> 0 vers l'extérieur). */
  readonly vecteur?: Vec3;
  readonly distance?: number;
  readonly symetrique: boolean;
  /** Positions des sommets sources et des sommets créés au dernier calcul. */
  readonly sommetsSources: Readonly<Record<Id, Vec3>>;
  readonly sommetsCrees: Readonly<Record<Id, Vec3>>;
  /** Nombre de faces touchant un sommet créé au dernier calcul (une face effacée ou découpée rompt le lien). */
  readonly faces: number;
}

/**
 * (Lot L11) Lien d'une pièce de profilé (occurrence de la racine) à son arête source : la pièce suit l'arête tant
 * qu'elle n'est pas modifiée elle-même. Indexé par l'identifiant de l'occurrence ; l'arête n'est jamais portée par la
 * définition, partagée entre copies.
 */
export interface LienPiece {
  /** Identifiant de l'occurrence (pièce). */
  readonly id: Id;
  readonly arete: Id;
  /** Sommets de l'arête dans le sens de la pièce (A → B) et leurs positions au dernier calcul. */
  readonly a: Id;
  readonly b: Id;
  readonly posA: Vec3;
  readonly posB: Vec3;
  /** Arêtes voisines coupées en onglet au début / à la fin, et la position de leur autre sommet au dernier calcul. */
  readonly ongletDebut?: { readonly arete: Id; readonly sommet: Id; readonly pos: Vec3 };
  readonly ongletFin?: { readonly arete: Id; readonly sommet: Id; readonly pos: Vec3 };
  /** Instantané de la pièce au dernier calcul : toute modification de la pièce elle-même rompt le lien. */
  readonly definition: Id;
  readonly transformation: readonly number[];
  readonly empreinte: string;
  /** Normale de la boucle (repère des pièces posées sur une boucle), sinon absente (« haut » = Z). */
  readonly haut?: Vec3;
}

/**
 * (Cas 4 du catalogue, étape 1 : niveaux d'étage, D4-F5-001) Niveau d'étage nommé : altitude relative au ±0,00 du
 * dessin (z = 0, en mètres) et hauteur d'étage déclarée. Les objets de la racine qui portent ce niveau
 * (`Occurrence.niveau`) suivent son altitude. Opérations dans `niveaux.ts`.
 */
export interface Niveau {
  readonly id: Id;
  readonly nom: string;
  readonly altitude: number;
  readonly hauteur: number;
  /**
   * (Cas 4, lot C1, étape 1a, D4-F5-002) Hauteur de plan (m, au-dessus du niveau) où le sélecteur d'étage pose la coupe
   * horizontale ; absente = `HAUTEUR_PLAN_DEFAUT` (convention de dessin, `niveaux.ts`).
   */
  readonly coupe?: number;
  /**
   * (Cas 4, lot C1, étape 1b, D4-F5-041) Épaisseur de sol fini (m, ≥ 0) saisie au niveau : le niveau fini est l'altitude
   * brute plus cette épaisseur ; absente = niveau fini « non évalué ».
   */
  readonly solFini?: number;
  /**
   * (Cas 4, lot C1, étape 1c, D4-F5-117) Étage lié : ses objets sont des copies de ceux de l'étage `source` (une
   * modification de la source passe aux copies) ; `exceptions` = objets de la source dont la copie a été modifiée ou
   * effacée sur cet étage et n'est plus suivie.
   */
  readonly lien?: { readonly source: Id; readonly exceptions?: readonly Id[] };
  /**
   * (Cas 4, lot C1, étape 1c, D4-F23-046) Altitude variable : arase relevée d'un niveau existant, par zone (points mesurés,
   * altitudes relatives au ±0,00), et altitude du niveau neuf plan qui s'y raccorde. Absente = niveau plan.
   */
  readonly arase?: AraseRelevee;
  /**
   * (LOD-0, Q15) Étage IFC d'origine d'un niveau importé : `globalId` de l'IfcBuildingStorey source, réutilisé à
   * l'export (identité gardée par ID, jamais par nom ni par altitude). `hauteur` dit d'où vient la hauteur importée :
   * « deduite » (écart jusqu'à l'étage suivant, un IfcBuildingStorey ne porte pas de hauteur) ou « non-evaluee »
   * (dernier étage : la hauteur du document est une valeur de dessin, sans source). Absent = niveau créé dans la
   * Planche ; `hauteur` absente = hauteur déclarée ou modifiée dans la Planche.
   */
  readonly ifc?: { readonly globalId: string; readonly hauteur?: "deduite" | "non-evaluee" };
}

/** Zone d'arase relevée : nom, source du relevé (texte libre, ex. « relevé du 12.11 »), points mesurés. */
export interface ZoneArase {
  readonly id: Id;
  readonly nom: string;
  readonly source?: string;
  readonly points: readonly { readonly x: number; readonly y: number; readonly z: number }[];
}

/** Arase relevée d'un niveau existant et raccord au niveau neuf (altitude relative au ±0,00 ; absente = non saisie). */
export interface AraseRelevee {
  readonly zones: readonly ZoneArase[];
  readonly raccord?: number;
}

/** Provenance vérifiée à l'import. Les libellés STEP restent distincts des champs éditables. */
export interface SourceLocalIfc {
  /** Absent sur les anciens sols en racine. Boucles brutes avant retrait des répétitions. */
  readonly support?: {
    readonly occurrence: Id;
    readonly definition: Id;
    /** Ces trois preuves restent chez l'hôte d'une session (`partage-session.ts`), sauf l'empreinte d'un sol inchangé. */
    readonly fichier?: string;
    readonly empreinte?: string;
    readonly brutes?: readonly (readonly Vec3[])[];
  };
  readonly classe: "IFCSPACE";
  readonly reference: number;
  readonly globalId: string;
  readonly etageGlobalId: string;
  readonly referenceEtage: number;
  readonly referenceRelation: number;
  readonly coteSource: number | null;
  readonly coteImportee: number | null;
  readonly niveauId: Id;
  readonly name: string | null;
  readonly longName: string | null;
  readonly code: string | null;
  readonly numero: string | null;
  readonly aireDeclaree: number | null;
  readonly aireNette: number | null;
  readonly hauteur: number | null;
}

/**
 * (Cas 4 du catalogue, étape 3 : locaux, D9-F10-016) Local (pièce) : numéro, nom, usage, appuyé sur une face de sol de
 * la racine ou du groupe IFC identifié par `ifc.support` (`face`). Surface, périmètre, niveau et hauteur sous plafond mesurée sont **calculés** depuis la géométrie
 * (`locaux.ts`), jamais stockés ; seule une hauteur sous plafond **déclarée** peut l'être.
 */
export interface Local {
  /** Seule cette variante admet nom ou numéro vide (absence explicite à la source). */
  readonly ifc?: SourceLocalIfc;
  readonly id: Id;
  readonly numero: string;
  readonly nom: string;
  readonly usage?: string;
  readonly face: Id;
  /** Hauteur sous plafond déclarée (m) ; absente = mesurée si possible, sinon non évaluée. */
  readonly hauteur?: number;
  /** (Cas 4, lot C1, étape 1b, D4-F5-041) Épaisseur de faux plafond déclarée (m, ≥ 0) ; absente = hauteur libre non évaluée. */
  readonly fauxPlafond?: number;
}

/**
 * (Cas 4 du catalogue, étape 4 : murs à épaisseur, D4-F5-003) Mur : axe (polyligne horizontale), épaisseur, hauteur,
 * côté de référence ; sa géométrie est le groupe `occurrence`, dont `signature` relève les sommets à la pose (un groupe
 * modifié à la main n'est jamais régénéré). Opérations dans `murs.ts`.
 */
export interface Mur {
  readonly id: Id;
  readonly axe: readonly Vec3[];
  readonly ferme: boolean;
  readonly epaisseur: number;
  readonly hauteur: number;
  readonly reference: "axe" | "interieur" | "exterieur";
  readonly occurrence: Id;
  readonly signature: string;
  /** (Cas 4, lot C1, étape 2 : D4-F5-006, D4-F5-038) Baies hébergées, percées dans le mur à chaque construction. */
  readonly baies?: readonly BaieMur[];
  /**
   * (Cas 4, lot C1, étape 7 : D4-F5-027) Couches du mur, de gauche à droite dans le sens du tracé ; leur somme est
   * l'épaisseur. Absentes : le mur n'a que son épaisseur. Aucune couche n'est fournie par Fadi.
   */
  readonly couches?: readonly CoucheMur[];
  /** (Cas 4, suite C1, point 2 : D4-F5-004) Type de mur (`annotations.typesMurs`) dont le mur reprend les couches. */
  readonly type?: Id;
  /** Sous-face maîtresse du pignon, enregistrée pour toute régénération native des couches et des baies. */
  readonly profilToiture?: ProfilMurSousToiture;
}

/**
 * (D4-F5-027) Couche d'un mur : nom facultatif saisi et épaisseur (m). (F12, lot 1d) Matière facultative de la couche
 * (`annotations.materiaux`) : les faces de la couche la prennent (recto) à la construction du mur.
 */
export interface CoucheMur {
  readonly nom: string | null;
  readonly epaisseur: number;
  readonly materiau?: Id;
}

/** Genre d'une baie (D4-F5-038) : il décide de sa représentation en plan (battant et arc, vantaux, trou seul). */
export type GenreBaie = "fenetre" | "porte" | "porte-fenetre" | "ouverture";

/**
 * (Cas 4, lot C1, étape 2 : D4-F5-006, D4-F5-038) Baie hébergée par un mur : distance du début de l'axe au bord de la baie,
 * largeur, hauteur et allège (depuis le niveau fini du niveau du mur, sinon depuis le pied du mur), vantaux, main et côté
 * de poussée (gauche ou droite de l'axe, dans le sens du tracé). Aucune dimension n'est fournie par Fadi.
 */
export interface BaieMur {
  readonly id: Id;
  readonly genre: GenreBaie;
  readonly distance: number;
  readonly largeur: number;
  readonly hauteur: number;
  readonly allege: number;
  readonly vantaux: 1 | 2;
  readonly main: "gauche" | "droite";
  readonly cote: "gauche" | "droite";
  /** (C2, D4b, D7-F11-195) Repère de menuiserie saisi (« F1 », « P2 » …) ; absent = « ? » sur l'étiquette. */
  readonly repere?: string;
  /** (Famille F07, lot 5) Menuiserie générée liée à la baie (`annotations.menuiseriesGenerees`) ; elle suit la baie. */
  readonly menuiserie?: Id;
}

/**
 * (Cas 4 du catalogue, étape 5 : D7-S-001) Famille de lignes d'un motif de hachure, en mm papier : angle (degrés), point
 * de départ, décalage entre lignes (dx le long, dy perpendiculaire) et tirets (positif trait, négatif blanc ; vide = trait
 * continu) — la forme des fichiers .pat. Aucun motif n'est fourni par Fadi : chacun est saisi ou importé.
 */
export interface FamilleHachure {
  readonly angle: number;
  readonly x0: number;
  readonly y0: number;
  readonly dx: number;
  readonly dy: number;
  readonly tirets: readonly number[];
}
/**
 * (Cas 4 du catalogue, étape 6 : D7-F11-013) Fenêtre de vue d'une feuille : le plan vectoriel d'une scène (ou de la vue de
 * dessus), à une échelle de la série, posé sur la feuille par son coin haut gauche (mm, depuis le coin haut gauche).
 * Identifiant local à la feuille (« v1 », « v2 »…).
 */
export interface FenetreVue {
  /** F08.8 : projection d’un caisson vivant, sans changer les scènes de la Planche. */
  readonly atelierBois?: import("./atelier-bois-projection.js").FenetreAtelierBois;
  /** F10.C2.1 : occurrence native isolée et rôle documentaire, sans copier sa géométrie. */
  readonly ficheObjet?: import("./fiche-objet-geometrie.js").VueFicheObjet;
  readonly facade?: import("./facades-communes.js").FacadePlacee;
  readonly id: string;
  /** Scène de la Planche ; `null` = vue de dessus. */
  readonly scene: Id | null;
  /** Dénominateur de l'échelle (50 pour 1:50). */
  readonly echelle: number;
  /** Plan de coupe : identifiant, « aucune », ou `null` = le plan actif. */
  readonly coupe: Id | "aucune" | null;
  readonly x: number;
  readonly y: number;
  /**
   * (Cas 4, lot C1, étape 8 : D5-F6-032) Élévation développée : la fenêtre ne montre pas une scène mais les murs choisis,
   * déroulés côte à côte (scène et coupe ignorées).
   */
  readonly elevation?: ElevationVue;
  /** (C2, D1a) Échelle graphique et nord vrai posés sous la vue, à taille papier ; absent = non. */
  readonly symboles?: boolean;
  /** (C2, D2b) Balises en demi-teinte (fond de plan : gris 40 %, trait fin) dans cette fenêtre ; absent = aucune. */
  readonly demiTeinte?: readonly Id[];
  /**
   * (C2, D1d) Fenêtre liée de la même feuille (lien réciproque, même échelle exigée) : alignées sur l'axe horizontal du
   * modèle à la pose du lien, déplacer l'une déplace l'autre ; absent = libre.
   */
  readonly lien?: string;
  /**
   * (C2, D1d) Remplacements propres à la fenêtre : balises cachées, plume par balise, poché de la vue. La scène source
   * reste inchangée ; absent = la fenêtre montre la scène telle quelle.
   */
  readonly remplacements?: RemplacementsFenetre;
  /** (C2, D3a) Nature de la vue ; absente = scène (ou vue de dessus). */
  readonly nature?: import("./vues-derivees.js").NatureVue;
  /** (C2, D3a) Réglages du plan d'étage (nature « plan-etage ») : niveau, hauteur de coupe, éléments hauts, zones. */
  readonly etage?: import("./vues-derivees.js").PlanEtageVue;
  /** (C2, D3a) Détail omis sous ce seuil (mm papier) ; absent = rien d'omis (plan d'étage : 0,2 mm). */
  readonly detailOmis?: number;
  /** (C2, D3b) Réglages de la coupe (nature « coupe ») : plans, profondeur, terrain, gabarit. */
  readonly coupeVue?: import("./vues-derivees.js").CoupeVue;
  /** (C2, D3b) Détail lié (nature « detail ») : fenêtre source, cadre, repère. */
  readonly detail?: import("./vues-derivees.js").DetailVue;
  /** (C2, D3c) Axonométrie (nature « axonometrie ») : genre, angle, rapport, verticales. */
  readonly axo?: import("./vues-derivees.js").AxoVue;
  /** (C2, D3c) Coupe perspective pochée (nature « perspective ») : scène en perspective, plan de coupe, aplat. */
  readonly perspective?: import("./vues-derivees.js").PerspectiveVue;
  /** (C2, D3d) Profil en long (nature « profil ») : chemin, profils en travers, référence altimétrique saisie. */
  readonly profil?: import("./vues-profils-toiture.js").ProfilVue;
  /** (C2, D3d) Plan de toiture (nature « toiture ») : unité de pente, balise des descentes. */
  readonly toiture?: import("./vues-profils-toiture.js").ToitureVue;
  /** (C2, D4a, D7-F11-154) `false` = cotes du modèle non reprises ; absent = reprises (parallèles au plan de la vue). */
  readonly cotesModele?: false;
  /** (C2, D4a, D7-F11-179) Cotes posées dans la fenêtre (sommets du modèle) ; elles n'existent que sur la feuille. */
  readonly cotesFeuille?: readonly import("./cotes-feuille.js").CoteFeuille[];
  /** (C2, D4a, D7-R-015) Chaînes des niveaux d'une coupe : abscisses (m, repère de la vue) des verticales choisies. */
  readonly chainesNiveaux?: readonly number[];
  /** (C2, D4a, D7-F11-074) Hauteur de la construction depuis le terrain naturel, sur une coupe. */
  readonly hauteurTN?: true;
  /** (C2, D4b, D7-F11-047) Repères des coupes du jeu sur cette vue en plan ; absent = montrés, `false` = masqués. */
  readonly reperesCoupe?: false;
  /** (C2, D4b, D7-F11-195) Étiquettes des baies (repère, largeur × hauteur, allège). */
  readonly etiquettesBaies?: true;
  /** (C2, D4b, D7-F11-190) Escaliers en plan : foulée, flèche numérotée, coupe oblique, partie haute en tirets. */
  readonly escaliersPlan?: true;
  /** (C2, D4b) Escaliers dont le sens est inversé dans cette fenêtre (flèche de descente). */
  readonly escaliersInverses?: readonly Id[];
  /** (C2, D4b, D7-F11-197) Files de trame : guides nommés, bulles au bord du dessin. */
  readonly filesTrame?: true;
  /** (C2, D4c, D7-F11-212) Points coordonnés posés dans la fenêtre (P1, P2… uniques sur la feuille). */
  readonly pointsCoordonnes?: readonly import("./reperage-feuille.js").PointCoordonne[];
  /** (C2, D4c, D7-F11-110) Carroyage de la vue de dessus, lu du point de base déclaré. */
  readonly carroyage?: true;
  /** (C2, D4c, D7-R-003) Notes du projet posées dans la fenêtre (bulles reliées). */
  readonly notes?: readonly import("./reperage-feuille.js").NotePosee[];
  /** (C2, D4c, D7-F11-100) Surfaces hachurées de la fenêtre (contour, motif, légende, aire calculée). */
  readonly surfaces?: readonly import("./reperage-feuille.js").SurfaceFenetre[];
}
/** (C2, D1d) Remplacements d'une fenêtre de feuille. */
export interface RemplacementsFenetre {
  /** Balises cachées dans cette fenêtre (traits et cotes). */
  readonly cachees?: readonly Id[];
  /** Plume (mm papier) imposée aux traits d'une balise dans cette fenêtre. */
  readonly plumes?: readonly { readonly balise: Id; readonly plume: number }[];
  /** Poché des coupes de la vue : aplat gris (sans hachure) ou aucun ; absent = matières de la scène. */
  readonly poche?: "gris" | "aucun";
}
/** (D5-F6-032) Élévation développée d'un à trois murs raccordés, vue d'un côté ; objets jusqu'à `profondeur` (m) du nu. */
export interface ElevationVue {
  /** Nom saisi (« E1 »), titre de la vue. */
  readonly nom: string;
  /** Murs dans l'ordre du déroulé, raccordés bout à bout. */
  readonly murs: readonly Id[];
  /** Côté vu, par rapport au sens du tracé (du premier mur vers le dernier). */
  readonly cote: "gauche" | "droite";
  /** Objets montrés : ceux dont le dos est à cette distance au plus du nu du mur (m). */
  readonly profondeur: number;
}
/**
 * (Cas 4, étape 6 : D7-F11-013, D7-F11-012) Feuille de dessin : format ISO 216 (A0 à A4), sens, cartouche saisi (un champ
 * vide reste vide), fenêtres de vue. Préfixe « k ».
 */
export interface Feuille {
  /** F10.C2.2 : dessins indépendants des vues, dans le repère papier de la feuille. */
  readonly habillages?: readonly import("./habillage-feuille.js").HabillageFeuille[];
  readonly id: Id;
  readonly numero: string;
  readonly nom: string;
  readonly indice: string;
  /** Rang du format A (0 = A0 … 4 = A4). */
  readonly format: 0 | 1 | 2 | 3 | 4;
  readonly sens: "paysage" | "portrait";
  readonly cartouche: { readonly projet: string; readonly phase: string; readonly date: string };
  readonly fenetres: readonly FenetreVue[];
  /** (C2 D7) Rôles documentaires, liés aux fenêtres natives locales à cette feuille. */
  readonly chantier?: import("./chantier-feuille.js").ChantierFeuille;
  readonly gabaritDocumentaire?: import("./gabarits-documentaires.js").GabaritDocumentaire;
  /** (C2, D1a) Hauteurs des textes (mm papier, série ISO 3098) ; absent = 3,5 mm (titres) et 2,5 mm (cotes). */
  readonly textes?: { readonly titres: number; readonly cotes: number };
  /** (C2, D1b) Mire de 100 mm au-dessus du cartouche ; absent = posée, `false` = retirée. */
  readonly mire?: boolean;
  /** (C2, D2b) Style et couleurs de sortie ; absent = écran, noir et blanc (sortie d'origine). */
  readonly sortie?: import("./sorties.js").SortieFeuille;
  /**
   * (C2, D1d) Format allongé ISO 5457 : le grand côté du format A devient le petit, multiplié par ce facteur
   * (A3×3 = 420 × 891 mm) ; combinaisons permises : A4×3 à ×5, A3×3 et ×4, A2×3 et ×4. Absent = format A simple.
   */
  readonly allonge?: 3 | 4 | 5;
  /** (C2, D1d) Rouleau de cette largeur (mm) : la longueur est calculée d'après les fenêtres ; absent = feuille coupée. */
  readonly rouleau?: 420 | 594 | 841 | 914;
  /** (C2, D1d) Zones (dessin, texte, cartouche) et repères ISO 5457 (centrage, repérage, pliage A4) ; absent = non. */
  readonly reperes?: boolean;
  /** (C2, D4a, D7-F11-145) Cotes de contrôle (plan de masse) : formule et source saisies, aucune règle fournie. */
  readonly controles?: readonly import("./cotes-feuille.js").CoteControle[];
  /** (C2, D4c, D7-F11-212) Tableau des points coordonnés posé sur la feuille ; absent = non posé. */
  readonly tableauPoints?: import("./reperage-feuille.js").TableauPoints;
  /** (C2, D4c, D7-F11-159) Symboles 2D du gabarit posés sur la feuille. */
  readonly symboles?: readonly import("./reperage-feuille.js").SymbolePose[];
  /** (C2, D4c, D7-F11-159) Flèches de principe (polylignes, mm papier). */
  readonly fleches?: readonly import("./reperage-feuille.js").FlechePrincipe[];
}

export interface MotifHachure {
  readonly id: Id;
  readonly nom: string;
  readonly familles: readonly FamilleHachure[];
  /** Origine : saisi dans le panneau, ou importé d'un fichier .pat (nom du fichier). */
  readonly source: { readonly genre: "saisie" } | { readonly genre: "pat"; readonly fichier: string } | { readonly genre: "parametrique" };
}

export interface Annotations {
  readonly guides: Readonly<Record<Id, Guide>>;
  readonly cotes: Readonly<Record<Id, Cote>>;
  readonly textes: Readonly<Record<Id, TexteAnnotation>>;
  readonly plansDeCoupe: Readonly<Record<Id, PlanDeCoupe>>;
  readonly materiaux: Readonly<Record<Id, Materiau>>;
  readonly balises: Readonly<Record<Id, Balise>>;
  /**
   * Ancien repère de saisie unique (outil Axes avant AX-1) : lu une seule fois comme contexte de travail initial
   * (AX-D4), jamais réécrit. Le contexte de travail est désormais personnel, hors du document (AX-D3).
   */
  readonly repere?: Repere;
  /** (Chantier Axes) Repères enregistrés, nommés et révisés ; absent = aucun. */
  readonly reperes?: Readonly<Record<Id, RepereEnregistre>>;
  /** (Chantier Axes, AX-5) Correspondances consignées à l'import (unité source) ; absent = aucun import consigné. */
  readonly correspondances?: Readonly<Record<Id, CorrespondanceImport>>;
  /** Scènes enregistrées (lot 5). */
  readonly scenes?: Readonly<Record<Id, Scene>>;
  /** Réglages de la Planche (lot 5) ; absent = `REGLAGES_DEFAUT`. */
  readonly reglages?: ReglagesPlanche;
  /** Surfaces liées à leurs arêtes sources (D-196) ; absent = aucune. */
  readonly extrusions?: Readonly<Record<Id, Extrusion>>;
  /** (Lot L11) Pièces de profilé liées à leur arête source ; absent = aucune. */
  readonly pieces?: Readonly<Record<Id, LienPiece>>;
  /** (Cas 4, niveaux d'étage) Niveaux d'étage nommés ; absent = aucun. */
  readonly niveaux?: Readonly<Record<Id, Niveau>>;
  /** (Cas 4, étape 3) Locaux (pièces) appuyés sur une face de sol de la racine ; absent = aucun. */
  readonly locaux?: Readonly<Record<Id, Local>>;
  /** (Cas 4, étape 4) Murs à épaisseur : tracé d'axe et paramètres, géométrie dans un groupe de la racine. */
  readonly murs?: Readonly<Record<Id, Mur>>;
  /** (Cas 4, lot C1, étape 4a, D4-F5-053) Dalles reprises de l'Atelier ; opérations dans `dalles.ts`. */
  readonly dalles?: Readonly<Record<Id, Dalle>>;
  /** (Cas 4, lot C1, étape 4b, D4-F5-053) Toitures reprises de l'Atelier ; opérations dans `toitures.ts`. */
  readonly toitures?: Readonly<Record<Id, Toiture>>;
  /** (Cas 4, lot C1, étape 4c, D4-F5-053) Escaliers droits repris de l'Atelier ; opérations dans `escaliers.ts`. */
  readonly escaliers?: Readonly<Record<Id, Escalier>>;
  readonly escaliersV2?: Readonly<Record<Id, ObjetEscalierV2>>;
  /** (Famille F07, lot 1, point 45) Garde-corps le long d'un chemin ; opérations dans `garde-corps.ts`. */
  readonly gardeCorps?: Readonly<Record<Id, GardeCorps>>;
  /** (Famille F07, lot 3, point 94) Rampes par tronçons ; opérations dans `rampes.ts`. */
  readonly rampes?: Readonly<Record<Id, Rampe>>;
  /** (Famille F07, lot 5) Menuiseries générées depuis les baies ; opérations dans `menuiseries-generees.ts`. */
  readonly menuiseriesGenerees?: Readonly<Record<Id, MenuiserieGeneree>>;
  /** (Famille F07, lot 6, point 108) Sol et plinthes générés depuis les locaux ; opérations dans `sols-plinthes.ts`. */
  readonly solsPlinthes?: Readonly<Record<Id, SolPlinthes>>;
  /** (Cas 4, lot C1, étape 5, D3-F3-027) Variantes nommées de toute la Planche ; opérations dans `variantes.ts`. */
  readonly variantes?: Readonly<Record<Id, Variante>>;
  /** (Cas 4, suite C1, point 2 : D4-F5-004) Types de murs en couches de la Planche ; opérations dans `types-murs.ts`. */
  readonly typesMurs?: Readonly<Record<Id, TypeMur>>;
  readonly motifs?: Readonly<Record<Id, MotifHachure>>;
  /** (C2, D4c, D7-R-003) Table des notes du projet (code, texte, lot, article du descriptif) ; absent = aucune. */
  readonly notes?: Readonly<Record<Id, import("./reperage-feuille.js").NoteProjet>>;
  readonly feuilles?: Readonly<Record<Id, Feuille>>;
  /** (Cas 4, étape 7b) Réserves de chantier épinglées ; absent = aucune. */
  readonly reserves?: Readonly<Record<Id, Reserve>>;
  /** (Cas 4, lot C4, étape 1) Fonds calés (images posées à plat) ; absent = aucun. */
  readonly fonds?: Readonly<Record<Id, Fond>>;
  /** Originaux utilisés comme lois par image, archivés avec le dessin, jamais affichés comme fonds. */
  readonly imagesVariation?: Readonly<Record<Id, OriginalFond>>;
  /** (F12, lot 5a) Images des textures de matières, une par empreinte (`tx-<empreinte>`). */
  readonly textures?: Readonly<Record<Id, ImageTexture>>;
  /** (Cas 4, lot C4, étape 3) Références verrouillées (maquettes reçues, non fusionnées) ; absent = aucune. */
  readonly references?: Readonly<Record<Id, Reference>>;
  /** (F21, lot 0) Circuits électriques, appareils posés, câbles tracés ; opérations dans `reseaux-electriques.ts`. */
  readonly circuits?: Readonly<Record<Id, Circuit>>;
  readonly appareils?: Readonly<Record<Id, AppareilElectrique>>;
  readonly cables?: Readonly<Record<Id, CableElectrique>>;
  /** (Cas 4, étape 7c) Enveloppe désignée, contrôle actif, règles de hauteur saisies ; absent = aucune. */
  readonly enveloppe?: ReglagesEnveloppe;
  /** (Cas 4, lot C2, volet P, étape 1) Plan de vol accepté de la présentation 3D ; absent = aucun. */
  readonly planDeVol?: PlanDeVol;
  /** (A16b) Parcours privé et ordonné de la visite, au sein de la Planche. */
  readonly parcoursVisite?: ParcoursVisite;
  /** Sols, montées et noms d'une visite, dérivés par le serveur ; dans la copie d'un lien de consultation seulement. */
  readonly visiteClient?: import("./visite-client.js").VisiteClient;
  /** Points d'intérêt et textes que l'auteur montre, dérivés de même ; dans la copie d'un lien de consultation seulement. */
  readonly pointsClient?: readonly import("./points-visite.js").PointClient[];
  /** (Lot 7b) Points d'intérêt et textes de visite ; absent = aucun ; opérations dans `points-visite.ts`. */
  readonly pointsVisite?: Readonly<Record<Id, import("./points-visite.js").PointVisite>>;
  /** (Cas 4, lot C2, volet P, étape 4) Ambiance et sons par plan de la présentation ; absent = réglages par défaut. */
  readonly presentation?: ReglagesPresentation;
  /** (F16, lot 5) Ensemble d'exigences BIM choisi, copié de la base ; absent = aucun. */
  readonly exigencesBim?: import("./exigences-bim.js").EnsembleExigences;
  /** (F17, lot 7) Zones thermiques, confirmations des parois et conductivités saisies ; absent = aucune zone. */
  readonly schemasParametriques?: import("./schema-parametrique.js").SchemasParametriques;
  readonly zonesThermiques?: import("./zones-thermiques.js").DonneesZonesThermiques;
  readonly classementMetre?: import("./metre-classe.js").ClassementMetre;
}

export const ANNOTATIONS_VIDES: Annotations = Object.freeze({
  guides: {},
  cotes: {},
  textes: {},
  plansDeCoupe: {},
  materiaux: {},
  balises: {},
});

/** Version mutable, utilisée par le chantier. */
export interface AnnotationsMutables {
  guides: Record<Id, Guide>;
  cotes: Record<Id, Cote>;
  textes: Record<Id, TexteAnnotation>;
  plansDeCoupe: Record<Id, PlanDeCoupe>;
  materiaux: Record<Id, Materiau>;
  balises: Record<Id, Balise>;
  repere?: Repere;
  reperes: Record<Id, RepereEnregistre>;
  correspondances: Record<Id, CorrespondanceImport>;
  scenes: Record<Id, Scene>;
  reglages?: ReglagesPlanche;
  extrusions: Record<Id, Extrusion>;
  pieces: Record<Id, LienPiece>;
  niveaux: Record<Id, Niveau>;
  locaux: Record<Id, Local>;
  murs: Record<Id, Mur>;
  dalles: Record<Id, Dalle>;
  toitures: Record<Id, Toiture>;
  escaliers: Record<Id, Escalier>;
  escaliersV2: Record<Id, ObjetEscalierV2>;
  gardeCorps: Record<Id, GardeCorps>;
  rampes: Record<Id, Rampe>;
  menuiseriesGenerees: Record<Id, MenuiserieGeneree>;
  solsPlinthes: Record<Id, SolPlinthes>;
  variantes: Record<Id, Variante>;
  typesMurs: Record<Id, TypeMur>;
  motifs: Record<Id, MotifHachure>;
  notes: Record<Id, import("./reperage-feuille.js").NoteProjet>;
  feuilles: Record<Id, Feuille>;
  reserves: Record<Id, Reserve>;
  pointsVisite: Record<Id, import("./points-visite.js").PointVisite>;
  circuits: Record<Id, Circuit>;
  appareils: Record<Id, AppareilElectrique>;
  cables: Record<Id, CableElectrique>;
  fonds: Record<Id, Fond>;
  imagesVariation: Record<Id, OriginalFond>;
  textures: Record<Id, ImageTexture>;
  references: Record<Id, Reference>;
  enveloppe?: ReglagesEnveloppe;
  planDeVol?: PlanDeVol;
  parcoursVisite?: ParcoursVisite;
  presentation?: ReglagesPresentation;
  exigencesBim?: import("./exigences-bim.js").EnsembleExigences;
  schemasParametriques?: import("./schema-parametrique.js").SchemasParametriques;
  zonesThermiques?: import("./zones-thermiques.js").DonneesZonesThermiques;
  classementMetre?: import("./metre-classe.js").ClassementMetre;
}

export const annotationsDe = (a: Annotations | undefined): Annotations => a ?? ANNOTATIONS_VIDES;

/** Genre d'annotation d'après le préfixe de l'identifiant (ou null pour une entité géométrique). */
export function genreAnnotation(id: Id): "guide" | "cote" | "texte" | "plan" | "materiau" | "balise" | "scene" | null {
  switch (id.charAt(0)) {
    case "v":
      return "scene";
    case "g":
      return "guide";
    case "c":
      return "cote";
    case "t":
      return "texte";
    case "p":
      return "plan";
    case "m":
      return "materiau";
    case "b":
      return "balise";
    default:
      return null;
  }
}

export const COULEUR_MATERIAU_DEFAUT = "#ffffff";
export const NOM_MATERIAU_DEFAUT = "Matière par défaut";

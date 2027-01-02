/**
 * Contrat du moteur cartographique de GeoData (D-GD-03), sans aucun import du moteur : la page et ses panneaux ne
 * connaissent que ce contrat ; l'implantation MapLibre (`moteur-maplibre.ts`) est chargée à la demande. La carte n'est
 * jamais le seul accès à l'information : recherche, table et fiches fonctionnent sans elle (repli sans WebGL, GEO 11).
 */
import type { BandesAltitude, Composition, PeintureCalque, RangAdministratif, ValeurIndicateur } from "@parcours/geodata-model";
import type { Fond } from "../client";

/** État d'affichage d'une couche dans la vue (P3-4). */
export type EtatCouche = "chargement" | "vide" | "ok";

/** Outils de la carte ; `altitude` (un clic) et `profil` (une ligne) interrogent le terrain haute résolution (TER-05). */
export type OutilCarte = "navigation" | "distance" | "surface" | "zone" | "annotation" | "altitude" | "profil";

/**
 * Affichage du terrain haute résolution (TER-05) : couches d'image d'une version publiée (altitude, pente, ombrage) avec
 * leur opacité, courbes de niveau à une équidistance admise, contours des couvertures disponibles, point interrogé et
 * ligne du profil. `plage` : légende adaptative (portée explicite) ; null = légende verrouillée sur la version.
 */
export interface AffichageTerrain {
  readonly versionId: string | null;
  readonly altitude: { readonly visible: boolean; readonly opacite: number; readonly plage: readonly [number, number] | null; /** Bandes choisies (GEO-055) ; elles remplacent le dégradé et sa plage. */ readonly bandes?: BandesAltitude | null };
  readonly pente: { readonly visible: boolean; readonly opacite: number };
  /** Orientation du terrain (GEO-242) ; `penteMin` = seuil choisi, null = aucun seuil. */
  readonly orientation: { readonly visible: boolean; readonly opacite: number; readonly penteMin: number | null };
  readonly ombrage: { readonly visible: boolean; readonly opacite: number };
  /** Hauteur au-dessus du sol, MNS moins MNT (GEO-245) ; null tant que deux jeux comparables ne sont pas affichés. */
  readonly hauteur?: { readonly mnt: string; readonly mns: string; readonly opacite: number; readonly zoomMinimal: number; readonly attribution: string } | null;
  readonly courbes: { readonly visible: boolean; readonly equidistance: number | null; readonly opacite?: number };
  readonly couvertures: { readonly type: "FeatureCollection"; readonly features: readonly unknown[] } | null;
  readonly repere: readonly [number, number] | null;
  readonly profil: readonly (readonly [number, number])[] | null;
  readonly attribution: string | null;
  /**
   * Fond mondial lu à la demande (TER-09) : sous ces zooms, ses tuiles et ses courbes ne sont pas demandées (rien n'est lu) ;
   * null pour une version locale.
   */
  readonly zoomMinimal?: number | null;
  readonly zoomMinimalCourbes?: number | null;
  /** Bulle de l'altitude au point, à l'endroit touché (« 221 m », « indisponible »…), ou null. */
  readonly bulle?: { readonly lon: number; readonly lat: number; readonly texte: string } | null;
}

/** Tuiles du terrain en cours de chargement, ou refusées (« indisponible », « chargement » trop long) après nouveaux essais. */
export interface EtatTuilesTerrain { readonly chargement: boolean; readonly indisponibles: number }

export interface ObjetDesigne { readonly coucheId: string; readonly code: string }

export interface DonneesAffichage {
  /** Valeurs par indicateur (code → valeur), pour les styles thématiques. */
  readonly valeurs: ReadonlyMap<string, ReadonlyMap<string, ValeurIndicateur>>;
  /** Couleur de chaque unité (code → couleur) des couches au style « une couleur par entité ». */
  readonly categories: ReadonlyMap<string, ReadonlyMap<string, string>>;
  /** Coloration selon l'indicateur actif (D-GD-55) : par couche, couleur de chaque code ; prime sur le style de la couche. */
  readonly couleursIndicateur?: ReadonlyMap<string, ReadonlyMap<string, string>>;
  /** Rang administratif des couches de limites (1 région, 2 province, 3 commune ; D-GD-16) : ordre et épaisseur des contours. */
  readonly rangs: ReadonlyMap<string, RangAdministratif>;
  /** Couches raster de la composition (tuiles d'image, D-GD-13). */
  readonly rasters: ReadonlySet<string>;
  /** Codes retenus par le filtre d'une couche ; absent = pas de filtre. */
  readonly filtres: ReadonlyMap<string, readonly string[]>;
  readonly selection: ObjetDesigne | null;
  /** Valeur abrégée (code → texte) de l'indicateur actif, par couche où il est affiché (D-GD-32) ; absente = aucun texte. */
  readonly valeursAffichees: ReadonlyMap<string, ReadonlyMap<string, string>>;
  /** Zones et annotations de l'espace, en GeoJSON WGS 84. */
  readonly zones: { readonly type: "FeatureCollection"; readonly features: readonly unknown[] };
  /** Attributions des couches affichées (toujours visibles sur la carte). */
  readonly attributions: readonly string[];
  /**
   * Colorgram CG-E : peintures des calques natifs issues du style appliqué (`renduColorgram2D`) ; un calque déjà peint
   * qui n'y figure plus retrouve sa couleur native. Absent : apparence native.
   */
  readonly colorgram?: readonly PeintureCalque[];
  /** Seule zone d’étude autorisée pour le rôle studyBoundary ; aucune par défaut. */
  readonly zoneColorgram?: string | null;
}

export interface EvenementsMoteur {
  /**
   * Caméra posée (fin d'un déplacement). `parPersonne` : le déplacement vient d'un geste de la personne (souris,
   * toucher, clavier de la carte), pas d'un cadrage demandé par l'application (X-263).
   */
  surDeplacement(camera: Composition["camera"], parPersonne?: boolean): void;
  /**
   * Emprise visible changée sans que la caméra le dise (D-GD-40) : carte prête (`load`) ou canevas redimensionné
   * (fenêtre, rotation, plein écran). La synthèse de la vue s'y relit.
   */
  surEmprise?(): void;
  /**
   * Clic en navigation : objets touchés (toutes les couches, la plus haute d'abord ; vide = aucun), point cliqué et rang du
   * clic dans sa série (1 = premier, 2 = second clic rapide au même endroit… ; D-GD-34). Aucun retard : chaque clic est
   * transmis tout de suite, le double-clic ne zoome jamais.
   */
  surClic(objets: readonly ObjetDesigne[], point: { lon: number; lat: number }, nbClics: number): void;
  /** Tracé en cours : sommets [lon, lat] (mesures en direct). */
  surTrace(outil: OutilCarte, sommets: readonly [number, number][]): void;
  /** Tracé terminé (double-clic, Entrée ou « Terminer »). */
  surTraceTermine(outil: OutilCarte, sommets: readonly [number, number][]): void;
  /** Panne du rendu (perte du contexte WebGL) : la carte ne dessine plus jusqu'à `surRestauration`. */
  surErreur(message: string): void;
  /** Contexte WebGL restauré (P2) : la page repose l'état sur la carte (couches, outil, terrain…). */
  surRestauration?(): void;
  /** Tuiles d'une couche refusées (403 / 404) : avis non bloquant sur cette couche, la carte reste utilisable (P2). */
  surRefusTuiles?(sourceId: string, statut: number): void;
  /** Tuiles du fond refusées (clé absente, invalide, quota) : avis non bloquant, la carte reste utilisable. */
  surErreurFond?(message: string): void;
  /**
   * État d'affichage de chaque couche visible (P3-4) : `chargement` tant que ses tuiles arrivent, `vide` si aucun de ses
   * objets n'est dessiné dans la vue, `ok` sinon ; `nombres` : objets distincts dessinés dans la vue (une grappe compte ses
   * points). Signalé seulement quand il change.
   */
  surEtatsCouches?(etats: ReadonlyMap<string, EtatCouche>, nombres: ReadonlyMap<string, number>): void;
  /** Tuiles du terrain (TER-09) : chargement en cours, tuiles indisponibles ; signalé seulement quand il change. */
  surEtatTerrain?(e: EtatTuilesTerrain): void;
}

export interface MoteurCarte {
  appliquer(composition: Composition, fond: Fond, donnees: DonneesAffichage): void;
  /** Centre (et, pour une carte rouverte, zoom et orientation enregistrés) ou emprise (zoom au plus 13, sauf `zoomMax`).
   *  `horsBarres` : l'emprise est cadrée à gauche des barres d'outils posées sur la carte.
   *  `masqueBas` : hauteur de carte couverte par un volet, en pixels ; l'emprise se place au-dessus. */
  allerA(cible: { emprise: readonly [number, number, number, number]; zoomMax?: number; horsBarres?: boolean; masqueBas?: number } | { lon: number; lat: number; zoom?: number; cap?: number; inclinaison?: number; projection?: "globe" }): void;
  /** Zoom d'un cran (barre d'outils verticale). */
  zoomer(delta: 1 | -1): void;
  /** Inclinaison en degrés et carte sur le globe (GEO-128) : le centre, le zoom et le cap ne bougent pas. */
  poser(pose: { inclinaison?: number; globe?: boolean }): void;
  /**
   * Petite image JPEG des couches de la composition (GEO-128), sans fond de fournisseur, terrain, site privé ni signe de
   * travail ; `null` si le rendu n'est pas prêt.
   */
  miniature(): string | null;
  /** Copie de la toile avec le seul relief en altitude (GEO-055), après l'accord d'export du serveur. */
  imageTerrain(): HTMLCanvasElement | null;
  /** Nord en haut, vue de dessus. */
  orienterNord(): void;
  /** Recalcule la taille du canevas (plein écran, panneau replié). */
  redimensionner(): void;
  definirOutil(outil: OutilCarte): void;
  terminerTrace(): void;
  annulerTrace(): void;
  /** GWS-473 : mesure terminée saisie au clavier (distance, surface), dessinée comme une mesure tracée au clic. */
  montrerMesure?(outil: OutilCarte, sommets: readonly (readonly [number, number])[]): void;
  /** Voie clavier (P7) : ajoute un sommet au tracé, au centre de la carte par défaut (Espace) ; rend le nombre de sommets. */
  ajouterSommet(point?: readonly [number, number]): number;
  /** Voie clavier (P7) : retire le dernier sommet (Retour arrière) ; rend le nombre de sommets restants. */
  retirerSommet(): number;
  /** Toutes les tuiles visibles sont-elles chargées (export sans trou) ? Attend au plus `delaiMs`. */
  attendreChargement(delaiMs: number): Promise<boolean>;
  /** Taille de la carte à l'écran, en pixels CSS. */
  taille(): { readonly largeur: number; readonly hauteur: number };
  /**
   * Redessine la carte à une autre taille et densité, au même centre et au même zoom, le temps de `f` (image de taille
   * choisie, GEO-105) ; l'écran garde pendant ce temps l'image précédente, puis la carte reprend sa taille.
   */
  avecTaille<T>(taille: { readonly largeur: number; readonly hauteur: number }, densite: number, f: () => Promise<T>): Promise<T>;
  /** Image de la carte telle qu'affichée (canevas WebGL). */
  canevas(): HTMLCanvasElement;
  /** Emprise de la vue (ouest, sud, est, nord, WGS 84) pour la lecture de l'emprise (D-GD-40) ; null tant que la carte n'est pas prête. */
  emprise(): readonly [number, number, number, number] | null;
  /** Échelle approximative au centre : mètres par pixel. */
  metresParPixel(): number;
  /**
   * Mini-carte de situation (lot G, D-GD-27) dans `conteneur` (null : retirée) : contours de la couche `coucheId`
   * (null : fond seul), emprise de la vue courante en rectangle ; un clic y recentre la carte.
   */
  afficherMiniCarte(conteneur: HTMLElement | null, coucheId: string | null): void;
  /**
   * Carte d'arrivée (P1, E-01) : contours des unités de la couche `coucheId` (niveau le plus global du découpage en base),
   * calque hors composition, jamais enregistré ni exporté ; null : retiré. Une tuile refusée ne bloque pas la carte.
   */
  afficherAccueil(coucheId: string | null): void;
  /**
   * Signes du lieu lu par l'analyse de site (P13, carto C3) : repère du point et cercle du rayon des services ; calque hors
   * composition (jamais enregistré), masqué à l'export comme le contour territorial.
   */
  afficherSite(site: { lon: number; lat: number; rayonM: number } | null): void;
  /** Aperçu de mesure ponctuelle : jamais sauvegardé, ni diffusé avec une carte exportée. */
  afficherTampon?(anneau: readonly (readonly [number, number])[] | null): void;
  /**
   * T12-3 · bornage du jeu de contexte en préparation (anneau fermé WGS 84, repère geographic) : calque hors composition,
   * jamais enregistré, masqué à l'export et à l'impression comme les tracés de mesure ; null : retiré. `habillage` (maquette
   * v2) : étiquette « Bornage · côté … » posée à l'angle nord-ouest (élément de page, hors de l'image exportée) et zones
   * OpenStreetMap non lues du bornage, hachurées.
   */
  afficherBornage?(anneau: readonly (readonly [number, number])[] | null, habillage?: HabillageBornage): void;
  /**
   * Site de projet privé (SU-3) : contour (GeoJSON WGS 84, repère geographic) et cercles des périmètres définis ; calque
   * hors composition (jamais enregistré), masqué à l'export et à l'impression ; null : retiré.
   */
  afficherSitePrive(site: { contour: unknown; visee?: unknown; perimetres: readonly { echelle: string; anneau: readonly (readonly [number, number])[] }[] } | null): void;
  /**
   * Champ environnemental (SU-6c) : coins NO, NE, SE, SO en WGS 84 (repère geographic, jamais converti ici) et image RGBA
   * des valeurs, ou image null (niveau E0 : emprise seule, schéma) ; calque hors composition, masqué à l'export ; null :
   * retiré.
   */
  afficherChamp(champ: { coins: readonly (readonly [number, number])[]; image: { largeur: number; hauteur: number; rgba: Uint8ClampedArray } | null } | null): void;
  /** Contour de l'unité choisie dans la barre territoriale (lot H), en GeoJSON WGS 84 ; null : retiré. */
  afficherTerritoire(contour: unknown | null): void;
  /**
   * Emprises des versions publiées concernées par la sous-famille ouverte dans la matrice de disponibilité (SU-4), en
   * GeoJSON WGS 84 ; calque hors composition (jamais enregistré), masqué à l'export comme le contour territorial ; null ou
   * liste vide : retirées.
   */
  definirGlobe(actif: boolean): void;
  tournerGlobe(finDuPas?: (images: number, dureeMs: number) => void): void;
  afficherPays(contours: readonly { code: string; geometrie: unknown }[], selection: string | null): void;
  afficherEmprises(emprises: readonly unknown[] | null): void;
  /**
   * GEO-OSM : voirie (par classe ; « non-evaluee » en tireté, jamais en desserte) et bâti lus à l'emprise, bloc lu en
   * trait, mailles non évaluées grisées et hachurées. `null` retire tout. GWS-556 : végétation (surfaces) et eau
   * (surfaces, cours, cours intermittents ou couverts en tirets). Un bâtiment qui porte `hauteurM` est aussi dessiné en
   * volume dans la vue 3D.
   */
  afficherContexteOsm(c: { readonly voirie: unknown | null; readonly bati: unknown | null; readonly vegetation: unknown | null; readonly eau: unknown | null; readonly blocs: readonly unknown[]; readonly nonEvaluees: readonly unknown[] } | null): void;
  /** E34 : vue inclinée où le bâti de hauteur connue est dessiné en volume ; `false` : retour à plat. */
  vue3D(active: boolean): void;
  /** Entité sélectionnée par clic sans couche chargée (D-GD-34) : contour et mise en évidence, ou rien. */
  afficherEntite(contour: unknown | null): void;
  /** Terrain haute résolution (TER-05) ; null : tout retiré. */
  afficherTerrain(t: AffichageTerrain | null): void;
  /** Masque (ou rétablit) le contour territorial et le terrain (TER-05, hors carte enregistrée) le temps d'une capture ; `sitePrive` : site privé actif, zones de même étendue masquées et cadrage arrondi ; `altitude` : le calque d'altitude reste affiché, pour son image. Résolu une fois la carte redessinée. */
  masquerTerritoire(masque: boolean, sitePrive?: { readonly zonesMasquees: readonly string[] } | null, altitude?: boolean): Promise<void>;
  /** Image de la mini-carte (impression), ou null si elle n'est pas affichée. */
  canevasMiniCarte(): HTMLCanvasElement | null;
  detruire(): void;
}

/** WebGL est-il disponible ? Sinon la page reste utilisable sans carte (recherche, table, fiches). */
export function webglDisponible(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}

/** T12-3 r1 · habillage du bornage d'un jeu de contexte sur la carte. */
export interface HabillageBornage {
  readonly etiquette: string;
  /** Emprises [ouest, sud, est, nord] des mailles OpenStreetMap non lues du bornage. */
  readonly zonesNonLues: readonly (readonly [number, number, number, number])[];
  /** GEO-479 : autres anneaux du contour d'une zone (trous, parties), tracés comme le premier. */
  readonly anneaux?: readonly (readonly (readonly [number, number])[])[];
  /** Angle de l'étiquette ; sans lui, le quatrième sommet de l'anneau (angle nord-ouest d'un carré). */
  readonly coin?: readonly [number, number];
}

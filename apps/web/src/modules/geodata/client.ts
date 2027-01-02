/**
 * Client minimal de GeoData : le SEUL fichier du module qui appelle le serveur, et seulement sous `/geodata/api` (test
 * d'indépendance). Le client d'API général de Fadi n'est jamais importé : aucune notion de projet, aucun contexte de projet.
 */
import { verifierRecuProfil, versionDuProfil, type RecuProfilTerrain, ecrireBandes, type BandesAltitude, type StyleEnregistre } from "@parcours/geodata-model";
import type { EmpriseFeuille, FormatFeuilleCarte, LigneImage, Orientation, Papier } from "@parcours/geodata-model";
import type { DemandeContexte, DemandeSurface, RecuContexte, LienRelief, AbsenceRelief, ReponseVisibilite, CarteDeCollection, CoucheOsm, ContextePoint, Composition, EmplacementGeoData, DescriptionRaster, DroitsVersion, FiltreCouche, EtatQualite, FormeZone, NiveauTerrain, ProduitTerrain, ReferenceVerticale, Milieu, MotifAbsence, PaysTerritorial, Qualification, RapportImport, Sexe, SitePrive, StyleCouche, UniteTerritoriale, MatriceDisponibilite } from "@parcours/geodata-model";

import type { DomaineCorrespondance, LigneCorrespondance } from "@parcours/geodata-model";
import type { MoodParameters, PaletteV1, SessionColorgram, StyleApplique } from "@parcours/geodata-model";
import type { capacitesRendu, ChampRegulier, LegendeChamp, NiveauScientifique, PeriodePas, RecitAnalytique, RecitEvalue, ResultatAnalytique } from "@parcours/geodata-model";
import type { JeuxPopulationRecus, PointPopulationRecu, RecherchePopulationRecue, ResultatAnalyse } from "@parcours/geodata-model";
import type { FiltresSelectionSource, ReferenceObjetBloc, ReferenceSelectionSource, RevisionBloc } from "@parcours/geodata-model";
import {
  entreesCanoniquesDiagramme, lireDefinitionDiagramme, type FormatExportDiagramme,
  type LectureAxonometrie, type LectureAxonometrieTransmise, type RefusGeometrieDiagramme,
} from "@parcours/geodata-model";
import type { DefinitionDiagramme } from "@parcours/geodata-model";
import type { ResultatDecoupage } from "./etat/decoupage-zone";
import type { FormeCercle } from "./etat/zone-cercle";
export const RACINE_API = "/geodata/api";

/** Erreur d'un appel : `statut` HTTP (0 = réseau indisponible), code métier et corps reçu. */
export class ErreurGeoData extends Error {
  constructor(readonly statut: number, readonly code: string, message: string, readonly corps: Record<string, unknown> = {}) {
    super(message);
  }
}

/** Seul appel réseau du module (test d'indépendance) : JSON par défaut, `Accept` remplaçable pour un fichier. */
async function requete(chemin: string, init: RequestInit = {}): Promise<Response> {
  try {
    return await fetch(`${RACINE_API}${chemin}`, { credentials: "include", ...init, headers: { Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}), ...(init.headers ?? {}) } });
  } catch {
    throw new ErreurGeoData(0, "reseau", "Réseau indisponible : vos modifications locales sont conservées dans cette page.");
  }
}
async function refus(r: Response): Promise<ErreurGeoData> {
  const corps = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  return new ErreurGeoData(r.status, typeof corps["error"] === "string" ? corps["error"] : "erreur", typeof corps["message"] === "string" ? corps["message"] : `Réponse ${r.status}`, corps);
}

export async function appeler<T>(chemin: string, init: RequestInit = {}): Promise<T> {
  const r = await requete(chemin, init);
  if (r.status === 204) return undefined as T;
  if (!r.ok) throw await refus(r);
  return (await r.json().catch(() => ({}))) as T;
}

/** Fichier binaire servi sous `/geodata/api` (export de diagramme, GDE-L05) : refus rendus comme `appeler`. */
export async function appelerFichier(chemin: string): Promise<Blob> {
  const relatif = chemin.startsWith(RACINE_API + "/") ? chemin.slice(RACINE_API.length) : chemin;
  const r = await requete(relatif, { headers: { Accept: "*/*" } });
  if (!r.ok) throw await refus(r);
  return r.blob();
}
const envoyer = <T,>(chemin: string, methode: string, corps?: unknown) => appeler<T>(chemin, { method: methode, ...(corps === undefined ? {} : { body: JSON.stringify(corps) }) });
/** Lecture à une position : elle part dans le corps, jamais dans l'adresse (journaux d'accès). */
const lireAPosition = <T,>(chemin: string, corps: unknown, signal?: AbortSignal) => appeler<T>(chemin, { method: "POST", body: JSON.stringify(corps), ...(signal ? { signal } : {}) });
/** Création : `cle` identifie la demande ; la même demande renvoyée rend l'objet déjà créé au lieu d'un second. */
const creer = <T,>(chemin: string, corps: unknown, cle: string) => appeler<T>(chemin, { method: "POST", body: JSON.stringify(corps), headers: { "Idempotency-Key": cle } });

/** Emplacement enregistré (« Emplacements Projets ») : format de l'Emplacement de la Planche, révision pour modifier. */
export interface EmplacementRecu extends EmplacementGeoData { id: string; revision: number; creeLe: string; modifieLe: string }
/** Site privé (SU-3) tel que l'API le rend : géométrie WGS 84 taguée, portée privée, périmètres déclarés. */
export interface SitePriveRecu extends SitePrive { id: string; actif: boolean; revision: number; creeLe: string; modifieLe: string }
/** Place d'un site par rapport aux zones d'étude de l'espace : une information, jamais un refus. */
export type PlaceSiteRecue =
  | { etat: "sans-zone" } | { etat: "dedans"; zone: { id: string; nom: string } }
  | { etat: "partiel"; zone: { id: string; nom: string }; partHors: number; autresZones: boolean } | { etat: "hors"; zone: { id: string; nom: string }; distanceM: number };
/** Corps envoyé pour un site : la géométrie retenue seulement, jamais un fichier. */
export type CorpsSitePrive = Pick<SitePrive, "nom" | "origine" | "geometrie" | "perimetres">;

/** Réponse de `GET /diagrammes/fond` (GDE-L04b) : un calque sans tracé dit pourquoi (raster, trop d'objets, refusé). */
export interface FondDiagrammeRecu {
  zone: { id: string; revision: number };
  vue: [number, number, number, number];
  calques: ({ coucheId: string; versionId: string; etat: "dessine"; objets: { code: string; geometrie: { type: string; coordinates?: unknown } }[] }
    | { coucheId: string; versionId: string; etat: "raster" | "volume" | "refuse" })[];
}

export interface Fond { id: string; libelle: string; type: "neutre" | "raster"; tuiles: string[] | null; attribution: string; export: boolean; zoomMax: number | null }
export interface EspaceRecu { espace: { id: string; type: string; creeLe: string }; roles: string[]; capacites: string[]; fonds: Fond[]; geocodage: { externe: boolean; message: string } }

export interface IndicateurRecu {
  id: string; titre: string; unite: string; periode: string | null; nature: "source" | "calcule"; methode: string; denominateur: string | null; description: string; absentes: number; total: number;
  /** Dimensions (D-GD-17, lot A2) : null pour un indicateur sans famille. */
  theme: string | null; famille: string | null; modalite: string | null; milieu: Milieu | null; sexe: Sexe | null;
}
export interface VersionRecue {
  id: string; libelle: string; empreinte: string; urlSource: string | null; recupereLe: string | null; periode: string | null; licence: string; attribution: string;
  droits: DroitsVersion; crsSource: string; precision: string | null; transformations: string[]; synthetique: boolean; etat: string; publieeLe: string | null; privee: boolean;
  /** Qualification de la source (D-GD-54) : « provisoire » signalée partout où la couche paraît. */
  qualification?: Qualification;
  source: { id: string; titre: string; producteur: string; theme: string; couverture: string; description: string };
}
export interface CoucheRecue {
  /** Rattachements natifs de la fiche, fournis par le catalogue même sans territoire sélectionné. */
  familles?: string[];
  id: string; titre: string; description: string; typeGeometrie: "polygone" | "ligne" | "point" | "mixte" | "raster"; niveau: string | null; proprietesExposees: string[];
  styleDefaut: StyleCouche; nombreObjets: number; emprise: { type: "Polygon"; coordinates: number[][][] } | null; indicateurs: IndicateurRecu[]; version: VersionRecue;
  /** Couche raster (D-GD-13) : grandeur, unité et symbologie ; null pour une couche d'objets. */
  raster: DescriptionRaster | null;
  /** Niveau administratif de la couche (D-GD-42), lu dans la table des niveaux en base ; null hors découpage. */
  niveauAdministratif?: NiveauCoucheRecu | null;
  /** Source du registre des prix : reprendre ses objets exige aussi le droit d'exporter les prix. */
  sourcePrix?: boolean;
}
/** Niveau d'une couche de limites : rang (1 = le plus global) et noms, lus en base. */
export interface NiveauCoucheRecu { readonly pays: string; readonly code: string; readonly rang: number; readonly singulier: string; readonly pluriel: string }
/** Découpage administratif d'un pays (D-GD-42) : niveaux et liens parent → enfant, lus en base. */
export interface DecoupageRecu {
  readonly pays: string;
  readonly niveaux: readonly { code: string; rang: number; singulier: string; pluriel: string; fiche: string | null; coucheId: string | null }[];
  readonly entites: readonly { code: string; parent: string | null; niveau: string }[];
}
export type ResultatRecherche =
  | { type: "coordonnees"; libelle: string; point: { lon: number; lat: number }; provenance: string }
  | { type: "unite"; code: string; libelle: string; niveau: string | null; coucheId: string; coucheTitre: string; emprise: { coordinates: number[][][] }; centre: { coordinates: [number, number] }; provenance: string };
export type ProximiteCouche =
  | { coucheId: string; accessible: false }
  | {
    coucheId: string; accessible: true; titre: string; nombre: number; plusProche: { code: string; nom: string; distanceM: number } | null;
    /** P8 (champs additifs) : version comptée ; couverture du rayon jamais déduite (« non-evaluee »), couverture déclarée. */
    version?: VersionRecue; couverture?: { etat: "non-evaluee"; declaree: string | null };
  };
/** `version` (P8, additif) : version publiée de la couche dont la valeur est lue. */
export interface ValeurRasterRecue { lon: number; lat: number; valeur: number | null;
  /** Motif d'une valeur absente (champ additif) : hors de l'emprise de la grille, ou cellule sans donnée. */
  motif?: "hors-emprise" | "sans-donnee" | "calcul-interdit" | null; classe: string | null; unite: string | null; grandeur: string; version?: VersionRecue }
export interface ValeurRecue { valeur: number | null; motifAbsence: MotifAbsence | null }
export interface LigneTable { code: string; nom: string | null; niveau: string | null; geometrieReparee: boolean; proprietes: Record<string, unknown>; valeurs: Record<string, ValeurRecue> }
export interface FicheRecue {
  code: string; nom: string | null; niveau: string | null; geometrieReparee: boolean; emprise: { coordinates: number[][][] }; centre: { coordinates: [number, number] };
  proprietes: Record<string, unknown>; indicateurs: (IndicateurRecu & ValeurRecue)[]; couche: CoucheRecue;
  /** Douars d'une commune rurale (lot E) ; vide ailleurs. */
  douars?: DouarRecu[];
  /** Prix immobiliers publiés par un tiers et rattachés à l'objet (lot P7) ; null ou absent ailleurs. */
  prixPublies?: PrixPubliesRecus | null;
}

// ——— Prix immobiliers (Concept Prix v1.1, lot P7) : tout est lu en base par l'API, rien n'est embarqué (D-GD-29). ———

/** Édition d'un agrégat publié par un tiers (ex. baromètre d'un agrégateur) : éditeur, période, attribution, licence. */
export interface EditionPrixRecue {
  versionId: string; coucheId: string | null; editeur: string; libelle: string;
  /** Période déclarée : texte, ou bornes AAAA-MM-JJ. */
  periode: string | { debut: string; fin: string } | null;
  attribution: string; licence: string; sourceUrl: string | null; publieeLe: string | null;
}
/** Montant tel que publié : valeur numérique, abréviation de l'éditeur (≈) et texte d'origine. */
export interface MontantPublieRecu { valeur: number | null; approximatif?: boolean; texte?: string | null }
export interface LignePrixRecue {
  versionId: string; niveauGeo: "ville" | "quartier-commercial"; libelleGeo: string; codeRattache: string | null; etatRattachement: string | null;
  typeBien: string; transaction: "vente" | "location"; nombreAnnonces: number | null;
  prixMedian: MontantPublieRecu | null; prixM2: MontantPublieRecu | null; unite: string; uniteM2: string;
  /** Tendance sur 90 jours en pour cent, telle que publiée ; null = non publiée (jamais 0). */
  tendance90j: number | null;
}
export interface PrixPubliesRecus { editions: EditionPrixRecue[]; lignes: LignePrixRecue[]; nonRattaches: LignePrixRecue[] }
/** Source du registre des prix (dossier de qualification) : statut, motif de blocage et prochaine action. */
export interface SourcePrixRecue {
  cle: string; titre: string; couche: "officielle" | "annonces"; produit: string; statut: string; editeur: string | null; url: string | null; licence: string | null;
  motif: string | null; prochaineAction: string | null; derivee: boolean; ficheGeodata: string | null; revueLe: string | null; revueAvant: string | null;
}
export interface ProduitPrixRecu { produit: string; etat: string; motif: string | null; versionIds?: string[]; instantaneId?: string | null }
export interface CouchePrixRecue { couche: "officielle" | "annonces"; etat: string; motifs: string[]; produits: ProduitPrixRecu[] }
export interface CellulePrixRecue {
  cohorte: string | Record<string, unknown>; etat: string; mediane: number | null; q1: number | null; q3: number | null;
  nombres: { brutes: number | null; eligibles: number | null; distinctes: number | null };
  exclusions: number | Record<string, number> | null; contributionSources: Record<string, number> | string | null;
  premiereObservation: string | null; derniereObservation: string | null;
}
export interface CellulesPrixRecues { instantane: { id: string; empreinte: string; methode: string; publieLe: string } | null; etat: string; motif?: string | null; cellules: CellulePrixRecue[] }
export interface ComparaisonPrixRecue {
  comparable: boolean; dimensionsIncompatibles?: string[]; ecartPourcent?: number | null; position?: "en-dessous" | "dans" | "au-dessus" | null; libelle?: string | null;
  /** Motif codé d'une comparaison refusée (`aucune-reference-officielle`, `aucune-valeur-marche`, `dimensions-incompatibles`). */
  motif?: string | null;
  /** Couche en cause quand une des deux valeurs manque : son état et son motif codé (ex. couche officielle non autorisée). */
  coucheEnCause?: { couche: "officielle" | "annonces"; etat: string; motif: string | null; detail: string | null } | null;
}
/** Douar du RGPH 2024 : nom et fraction tels que publiés (en arabe) ; secret = pourcentages supprimés par le HCP. */
export interface DouarRecu {
  code: string; fraction: string; nom: string; type: "groupé" | "éclaté" | "dispersé" | null; menages: number | null; population: number | null; secret: boolean;
  pourcentages: { masculin: number | null; feminin: number | null; moins15: number | null; de15a59: number | null; plus60: number | null };
  /** Compléments (D-GD-43) : colonne → valeur publiée ; null = version importée sans compléments. */
  complements?: Record<string, number | null> | null;
}
export type Disponibilite = { etat: "disponible"; versionPlusRecente: string | null } | { etat: "retiree" | "inaccessible"; motif: string };
/** Collection qui référence une carte (une carte peut être dans plusieurs collections, D-GD-36). */
export interface CollectionDeCarte { id: string; nom: string }
export interface CarteRecue { id: string; nom: string; revision: number; etat: "active" | "archivee"; collections: CollectionDeCarte[]; creeLe: string; modifieLe: string; composition: Composition; disponibilite: Record<string, Disponibilite> }
export interface ResumeCarte { id: string; nom: string; revision: number; etat: string; modifieLe: string; couches: number; /** Une miniature est gardée avec la vue. */ miniature?: boolean }
/** Miniature d'une vue : la révision dans l'adresse évite de montrer celle d'avant. */
export const adresseMiniature = (id: string, revision: number) => `${RACINE_API}/cartes/${encodeURIComponent(id)}/miniature?r=${revision}`;
/** Style gardé (GEO-050) ; `mien` faux : partagé par un autre compte, jamais nommé. */
export interface StyleRecu { id: string; nom: string; style: StyleEnregistre; revision: number; modifieLe: string; mien: boolean; partageLe: string | null; /** Partage retiré par un administrateur : dit à l'auteur seul. */ retireLe?: string }
export interface StylesRecus { miens: StyleRecu[]; partages: StyleRecu[]; limite: number; partagesCoupes?: boolean; moderation?: boolean }
export interface CollectionRecue { id: string; nom: string; description: string; etat: string; modifieLe: string; cartes: number }
/** Collection ouverte (D-GD-36) : titre (`nom`), description et cartes référencées dans leur ordre. */
export interface CollectionDetail { id: string; nom: string; description: string; etat: string; revision: number; creeLe: string; modifieLe: string; cartes: CarteDeCollection[] }
/** Version vue par l'administration GeoData : son nombre de couches et l'emprise couverte déclarée, `null` si elle ne l'est pas. */
export interface VersionAdministree extends VersionRecue { couches: number; /** Ouest, sud, est, nord de ses couches, en degrés. */ etendue: [number, number, number, number] | null; empriseCouverte: { base: string; aireM2: number; declareeLe: string } | null }
export interface ZoneRecue { id: string; nature: "zone" | "annotation"; nom: string; texte: string; provenance: string; provenanceDetail?: string | null; revision: number; geometrieReparee: boolean; geometrie: { type: string; coordinates: unknown }; /** Forme déclarée ; absente ou `null` : zone dessinée ou importée. */ forme?: FormeZone | null; aireM2: number | null; avertissement: string; creeLe: string }
export interface AnalyseRecue {
  id: string; zoneId: string; zoneRevision: number; coucheId: string; versionId: string; methode: string; versionMethode: string; creeLe: string; aRecalculer: boolean; motifsRecalcul: string[];
  resultat: { aireZoneM2: number; unitesIntersectees: number; /** `null` : non évaluée, voir `motifCouverture`. */ aireHorsCouvertureM2: number | null; motifCouverture?: "delai"; /** Absente d'une analyse faite avant la méthode 2. */ aireSuperposeeM2?: number | null; methode: string; limites: string; couche: { id: string; titre: string }; version: { id: string; libelle: string; attribution: string };
    unites: { code: string; nom: string | null; aireIntersectionM2: number; aireUniteM2: number; partDeLaZone: number | null; partDeLUnite: number | null }[] };
}
export interface ImportRecu { id: string; requestId: string; etat: "valide" | "rejete" | "confirme" | "annule" | "expire"; nomFichier: string; taille: number; rapport: RapportImport; versionId: string | null; coucheId?: string | null; expireLe: string }
export interface DemandeContour {
  zoneId: string; revision: number; cadre: "rectangle"; coucheId: string; objetCode: string;
}
export type VerdictContour = ExportRecu & {
  planSvg: { contenu: string; nomFichier: string; mediaType: string } | null;
};
export interface ExportRecu { /** Site privé actif pendant l'export : absent du fichier, avec les zones de même étendue. */ sitePrive?: { zonesMasquees: string[] }; id: string; carteId: string; etat: "autorise" | "refuse"; carteRevision: number; refus: { coucheId: string | null; titre: string; titreInterface?: true; motif: string }[]; attributions: string[]; sources: { titre: string; version: string; licence: string; attribution: string; periode: string | null }[]; fiche: string | null; expireLe: string }

/** Carte entière sur une feuille (GEO-107, GEO-108) : fichier produit par le serveur, échelle relue dans le fichier. */
export interface DemandeFeuille {
  format: FormatFeuilleCarte; papier: Papier; orientation: Orientation; echelle: number; langue: "fr" | "en"; vue: EmpriseFeuille;
  indicateurs: Record<string, string>; codes: Record<string, readonly string[]>; etiquettes: boolean; colorgram: boolean;
}
export interface FeuilleRecue { contenu: string; nomFichier: string; mediaType: string; echelle: number; largeurMm: number; hauteurMm: number; ecart: number; lignesImages: LigneImage[] }
export type VerdictFeuille = ExportRecu & { feuille: FeuilleRecue | null };

export interface CategorieRecue { readonly id: string; readonly libelle: string; readonly ordre: number; readonly themes: readonly string[] }
export interface RangementRecu { readonly categories: readonly CategorieRecue[]; readonly affectations: Readonly<Record<string, string>>; readonly modifiable: boolean }

/** Unité du découpage contenant un point cliqué (D-GD-34). */
export interface UniteAuPoint { readonly pays: string; readonly code: string; readonly nom: string; readonly rang: number; readonly versionId: string; readonly coucheId: string }

/** Unité du découpage territorial (lot H) : ancêtres, emprise, contour tel qu'en base, attribution. */
export interface UniteTerritorialeRecue extends UniteTerritoriale {
  readonly pays: string;
  /** Version de référence et couche qui portent l'unité (fiche d'objet, D-GD-34). */
  readonly versionId: string;
  readonly coucheId: string;
  readonly ancetres: readonly { code: string; nom: string; rang: number }[];
  readonly enfants: number;
  readonly contour: unknown;
  readonly attribution: string;
}

/** Tableau de bord RGPH 2024 (D-GD-37) : définition des blocs en base et zone nationale. */
export interface TableauDeBordRecu { pays: string; versionId: string; attribution: string; zone: { code: string; nom: string; coucheId: string }; definition: unknown; concepts: Record<string, number> }
export interface ConceptsRecus { langue: "fr" | "ar"; source: string | null; concepts: { titre: string; texte: string }[] }

// ——— Terrain haute résolution (plan v1.0, lot TER-05) ———
/** Métadonnées obligatoires de tout résultat du terrain (source, version, pas, référence verticale, qualité, étiquette). */
export interface SourceTerrainRecue {
  empreinte?: string | null;
  versionId: string; cle: string; titre: string; produit: ProduitTerrain; niveau: NiveauTerrain; etiquette: string | null;
  pas: { metres: number; declare: { valeur: number; unite: string } }; referenceVerticale: ReferenceVerticale; unite: "m";
  /** Repère natif : celui des fichiers GeoTIFF et DXF exportés. */
  repere?: { crs: string; unite: "degre" | "metre" };
  qualite: { etat: EtatQualite; rmsez: number | null; p95: number | null; n: number };
  precisionDeclaree: { texte: string; verticaleM: number | null; source: string } | null;
  date: string | null; publieeLe: string; attribution: string; licence: { nom: string; url: string | null };
  /** DOI de la version (null s'il n'y en a pas) ; accès : jeu du volume (« local ») ou fond mondial lu à la demande (TER-09). */
  doi?: string | null;
  acces?: "local" | "a-la-demande";
}
/**
 * Comparaison de deux jeux : MNT puis MNS → hauteur (GEO-245) ; même produit → écart, jeu comparé moins jeu de départ
 * (GWS-421). Jamais une valeur sans les deux altitudes et la même référence verticale.
 */
export type HauteurRecue = { lon: number; lat: number } & ({ comparable: false } | { comparable: true; mode?: "hauteur"; mnt: number | null; mns: number | null; hauteur: number | null } | { comparable: true; mode: "ecart"; depart: number | null; compare: number | null; ecart: number | null });
export type BilanHauteursRecu = { comparable: false }
  | { comparable: true; mode?: "hauteur"; pas: number; motif?: "zone-trop-grande"; grille?: { colonnes: number; lignes: number }; bilan: { cellules: number; comparees: number; sousLeSol: number; max: number | null } | null }
  | { comparable: true; mode: "ecart"; pas: number; motif?: "zone-trop-grande"; grille?: { colonnes: number; lignes: number }; bilan: { cellules: number; comparees: number; moyenne: number | null; min: number | null; max: number | null } | null };
export interface JeuTerrainRecu extends SourceTerrainRecue {
  couverture: { type: string; coordinates: unknown } | null;
  droits: DroitsVersion;
  /** Plage d'altitude de la version (légende verrouillée) ; null = non évaluée. */
  plageAltitude: [number, number] | null;
  courbes: { equidistanceMinimale: number; calculees: number[] };
  /** Fond mondial lu à la demande (TER-09) : zooms minimaux, couverture déclarée (lacunes « indisponibles ») ; null sinon. */
  fondMondial?: { zoomMinimal: number; zoomMinimalCourbes: number; couverture: "declaree" } | null;
}
/** Export d'un relief préparé par le serveur (GWS-409), visible de son seul demandeur. */
export type FormatExportTerrain = "geotiff" | "courbes-geojson" | "courbes-dxf";
export interface ExportTerrainRecu {
  id: string; etat: "en_attente" | "pret" | "echec" | "expire"; format: FormatExportTerrain; titre: string; emprise: [number, number, number, number];
  equidistance: number | null; nomFichier: string | null; taille: number | null; motif: string | null; creeLe: string; expireLe: string;
}
export type AltitudeRecue =
  | { disponible: true; lon: number; lat: number; altitude: number; echantillonnage: string; /** Versant au point : azimut nul = pente nulle ; absent = non évalué. */ orientation?: { azimut: number | null; pente: number } | null; source: SourceTerrainRecue }
  | { disponible: false; lon: number; lat: number; altitude: null; motif: string; etat?: "hors-couverture" | "indisponible" | "chargement"; absence?: AbsenceRelief };
export interface ProfilRecu {
  recu?: RecuProfilTerrain;
  points: { chainage: number; lon: number; lat: number; altitude: number | null; source: string | null; interpolee: boolean; /** Cause d'une altitude nulle (O50). */ absence?: AbsenceRelief }[];
  transitions: { chainage: number; de: string | null; vers: string | null }[];
  lacunes: { debut: number; fin: number }[];
  sources: SourceTerrainRecue[];
  referencesEcartees: string[];
  chainage: string;
}
export type StatistiquesTerrainRecues =
  | { statistiques: { cellulesZone: number; cellulesValides: number; min: number | null; max: number | null; moyenne: number | null; ecartType: number | null }; surfaceZoneM2: number; surfaceValideM2: number; couvertureValide: number; source: SourceTerrainRecue }
  | { indisponible: true; motif: string };

/** Registre universel des sources (SU-1) : lu en base par l'API ; documentaire, aucune source activée. */
export interface SourceRegistreRecue {
  id: string; producteur: string; jeu_ou_service: string; territoire_declare: string; url_documentaire: string | null;
  niveau_preuve: string; preuve: string; acces: string; formats: string; licence_indicative: string;
  limites: string; statut: string; verification_connecteur: string; couverture_effective: string; stockage_effectif: string;
  droits: Record<string, string>; politique_candidate: string[]; autorisation_exploitation: false; taxonomie: string[];
}
export interface RegistreSourcesRecu {
  schema: string; date: string | null; statut: string | null; taxonomieReference: string | null; empreinte: string; chargeLe: string;
  niveauxPreuve: { code: string; libelle: string }[];
  domaines: { code: string; nom: string }[];
  familles: { code: string; domaine: string; nom: string }[];
  sousFamilles: {
    code: string; famille: string; nom: string;
    exemples?: string | null; limite_specifique?: string | null; qualification?: string | null;
    disponibilite?: string | null; action?: string | null;
    pistes?: { source_id: string; ordre: number }[];
  }[];
  total: number; sources: SourceRegistreRecue[];
}
export interface FournisseursRecus {
  modifiable: boolean;
  categories: { id: string; libelle: string; fournisseurs: {
    id: string; libelle: string; actif: boolean; revision: number;
    types: { id: string; libelle: string; selectionne: boolean; references: { id: string; producteur: string; titre: string }[]; jeux: { source: string; type: string; fiche: string; motifs: string[] }[] }[];
  }[] }[];
}
export interface ProjectionsSourceRecues {
  regroupements: { revision?: string; registreRevision: string } | null;
  references?: { id: string; natures: { code: string | null; provenance: string }[] }[];
  metier?: {
    statut: string | null;
    domaines: { code: string; nom: string; rattachements: { sousFamille: string; famille: string; regle: string; etat: string }[] }[];
  };
  natures?: { code: string | null; libelle: string | null }[];
  referentiels?: { nom: string; referentiel: string; sousFamilles: string[] }[];
}
export interface FiltresRegistreEnvoyes { domaine?: string; famille?: string; sousFamille?: string; niveauPreuve?: string; texte?: string }
export interface DiagnosticSourceRecu {
  source: string; execution: false; planEvalue: false;
  conditions: { autorisationExploitation: boolean; verificationConnecteur: string; couvertureEffective: string; stockageEffectif: string; qualite: string; versionQualifiee: null; droits: Record<string, string> };
  evaluations: { modalite: string; portee: string; aLaDemande: boolean; admissible: boolean; droitsRequis: string[]; motifs: string[]; libelles: string[] }[];
}
/** Plan d'acquisition (SU-5) : décidé par le serveur ; motifs en code (libellés calculés par le modèle). */
export interface PlanAcquisitionRecu {
  id: string; source: string; /** Nom écrit dans la fiche ; null : non évalué. */ titre?: string | null; cible: { type: string; fiche: string }; versionVisee: string | null; activation: string | null;
  modalite: string; aLaDemande: boolean; portee: string; usage: string; budget: { octets: number; requetes: number }; dureeCacheSecondes: number | null;
  etat: string; /** Raison de l'échec, d'une liste fermée ; null hors échec, absente d'un serveur antérieur. */ raisonEchec?: string | null; motifs: string[]; libelles: string[]; evalueLe: string | null; creeLe: string; autoriseLe: string | null; annuleLe: string | null;
}
export interface DemandePlanEnvoyee {
  pays?: string;
  unite?: { code: string; rang: number | null };
  source: string; cible: { type: string; fiche: string }; modalite: string; aLaDemande: boolean; portee?: string; usage?: string;
  budget: { octets: number; requetes: number }; dureeCacheSecondes?: number | null;
}
/** Matrice de disponibilité (SU-4) : calculée par le serveur à partir de la base ; `matrice: null` sans registre en base. */
export interface DisponibiliteRecue {
  matrice: MatriceDisponibilite | null;
  correspondances?: { empreinte: string; date: string | null; nonRattachees: { fiche: string; motif: string }[]; chargeLe: string } | null;
  /** Emprise (GeoJSON WGS 84) de chaque version publiée rattachée, par identifiant de version. */
  emprises?: Record<string, unknown>;
}
const parametresRegistre = (f: FiltresRegistreEnvoyes): string => {
  const p = new URLSearchParams();
  if (f.domaine) p.set("domaine", f.domaine);
  if (f.famille) p.set("famille", f.famille);
  if (f.sousFamille) p.set("sous-famille", f.sousFamille);
  if (f.niveauPreuve) p.set("niveau-preuve", f.niveauPreuve);
  if (f.texte?.trim()) p.set("texte", f.texte.trim());
  const q = p.toString();
  return q ? `?${q}` : "";
};
/** Instantané PR-S1 : les données sont à la racine de la réponse, à côté du couple de révisions. */
export interface RevisionRegroupements {
  revision: string;
  registreRevision: string;
  chargeLe: string;
}
export type ReponseRegroupements<T> =
  | { regroupements: null; motif: "regroupements_non_charges" }
  | ({ regroupements: RevisionRegroupements } & T);

export interface NatureRegroupee {
  code: string | null;
  libelle: string | null;
  qualification: string | null;
  rang: number | null;
  references: number;
  principales: number;
}
export interface DomaineMetierRegroupe {
  code: string;
  nom: string;
  rang: number;
  rattachements: { sousFamille: string; famille: string; regle: string; etat: string }[];
}
export type MetierRegroupe =
  | { statut: string; domaines: DomaineMetierRegroupe[] }
  | { statut: null; domaines: []; motif: "matrice_metier_non_disponible" };
export interface ReferentielLogiqueRegroupe {
  nom: string;
  referentiel: string;
  rang: number;
  sousFamilles: string[];
  pistes: { sourceId: string; rang: number; libelle: string }[];
}
export interface SelectionSourceRecue {
  references: (ReferenceSelectionSource & {
    jeuOuService: string;
    niveauPreuve: string;
    liensMetier: { sousFamille: string; domaine: string; statut: string; regle: string; etat: string }[];
  })[];
  compteurs: { references: number; fournisseurs: null; libellesProducteursDeclares: number; sousFamilles: number; produits: number | null };
  motifs: readonly "opposabilite_non_attestee"[];
  metier: { statut: string } | { statut: null; motif: "matrice_metier_non_disponible" };
  pairesRecouvrement: number;
  territoireFiltre: { libelle: string; portee: "déclaré" } | null;
}
export type FiltresSourceEnvoyes = Partial<FiltresSelectionSource>;

export type BlocRecu = RevisionBloc & { readonly emprise: readonly [number, number, number, number] };
export interface ReponseBlocs {
  quartier: ReferenceObjetBloc | null;
  blocs: BlocRecu[];
  motif: "quartier_parent_absent" | "quartier_parent_non_qualifie" | "source_retiree" | "blocs_non_definis" | null;
}

function parametresSelectionSource(filtres: FiltresSourceEnvoyes): string {
  const p = new URLSearchParams();
  for (const champ of ["familles", "natures", "fournisseurs"] as const) {
    // Les paramètres sont répétés ; la virgule d'un libellé producteur fait partie de sa valeur.
    for (const valeur of filtres[champ] ?? []) p.append(champ, valeur);
  }
  if (filtres.territoire?.trim()) p.set("territoire", filtres.territoire.trim());
  const q = p.toString();
  return q ? `?${q}` : "";
}

/** Donnée retenue de l'onglet Source (SRC-5b) : référence versionnée réévaluée par le serveur à chaque lecture. */
export type ReferenceRetenueSource =
  | { type: "source"; sourceId: string }
  | { type: "couche"; coucheId: string; versionId: string };
export type EtatRetenueSource = "consultable" | "instruction" | "indisponible" | "obsolete" | "revoquee";
export type MotifRetenueSource = "source_documentaire" | "source_retiree" | "reference_introuvable" | "version_retiree" | "consultation_refusee" | "version_plus_recente";
export interface RetenueSourceRecue {
  cle: string; reference: ReferenceRetenueSource; etat: EtatRetenueSource; motif: MotifRetenueSource | null; motifRetrait: string | null;
  titre: string | null; fournisseur: string | null; version: string | null; territoire: string | null; periode: string | null;
  droits: DroitsVersion | null; limites: string | null;
  /** Relief relié (SRC-173), évalué par le serveur ; absent ou `null` : aucun lien. */
  relief?: LienRelief | null;
}
export interface RetenuesSourceRecues { revision: number; retenues: RetenueSourceRecue[] }

export const api = {
  naturesSource: (signal?: AbortSignal) => appeler<ReponseRegroupements<{ natures: NatureRegroupee[] }>>("/registre/natures", signal ? { signal } : {}),
  metierSource: (signal?: AbortSignal) => appeler<ReponseRegroupements<MetierRegroupe>>("/registre/metier", signal ? { signal } : {}),
  referentielsSource: (signal?: AbortSignal) => appeler<ReponseRegroupements<{ referentiels: ReferentielLogiqueRegroupe[] }>>("/registre/referentiels", signal ? { signal } : {}),
  selectionSource: (filtres: FiltresSourceEnvoyes = {}, signal?: AbortSignal) =>
    appeler<ReponseRegroupements<SelectionSourceRecue>>(`/registre/selection${parametresSelectionSource(filtres)}`, signal ? { signal } : {}),
  /** D-GD-60 : lecture des Blocs du quartier dans la version explicitement sélectionnée. */
  blocs: (quartier: ReferenceObjetBloc) => {
    const { coucheId, code, versionId } = quartier;
    return appeler<ReponseBlocs>(`/source/blocs?${new URLSearchParams({ coucheId, code, versionId })}`);
  },
  /** Registre universel des sources (SU-1) : filtres appliqués par le serveur ; `registre: null` s'il n'est pas en base. */
  fournisseurs: (pays: string | null, code: string | null, rang: number | null) => {
    const params = new URLSearchParams();
    if (pays) params.set("pays", pays);
    if (code) params.set("code", code);
    if (rang !== null) params.set("rang", String(rang));
    return appeler<FournisseursRecus>(`/fournisseurs${params.size ? "?" + params.toString() : ""}`);
  },
  reglerFournisseur: (id: string, preference: { actif: boolean; types: string[]; revision: number }) =>
    envoyer<{ preference: { actif: boolean; types: string[]; revision: number } }>(`/fournisseurs/${encodeURIComponent(id)}/preference`, "PUT", preference),
  projectionsSource: () => appeler<ProjectionsSourceRecues>("/registre/projections"),
  retenuesSource: () => appeler<RetenuesSourceRecues>("/source/retenues"),
  ecrireRetenuesSource: (revision: number, selection: readonly ReferenceRetenueSource[]) =>
    envoyer<RetenuesSourceRecues>("/source/retenues", "PUT", { revision, selection }),
  registreSources: (f: FiltresRegistreEnvoyes = {}) => appeler<{ registre: RegistreSourcesRecu | null }>(`/registre-sources${parametresRegistre(f)}`),
  /** Diagnostic d'acquisition d'une source (conditions réelles en base) : aucune exécution. */
  diagnosticSource: (id: string) => appeler<DiagnosticSourceRecu>(`/registre-sources/${encodeURIComponent(id)}/diagnostic`),
  /** Plans d'acquisition d'une source (SU-5) et ce que ce compte peut faire ; le serveur contrôle chaque action. */
  plansAcquisition: (source: string) => appeler<{ plans: PlanAcquisitionRecu[]; capacites: { preparer: boolean; autoriser: boolean } }>(`/acquisitions?source=${encodeURIComponent(source)}`),
  creerPlanAcquisition: (corps: DemandePlanEnvoyee) => envoyer<{ plan: PlanAcquisitionRecu; stockage: string; droitsRequis: string[] }>("/acquisitions", "POST", corps),
  agirPlanAcquisition: (id: string, action: "evaluer" | "autoriser" | "lancer" | "reprendre" | "annuler") => envoyer<{ plan: PlanAcquisitionRecu; execution: string | null }>(`/acquisitions/${encodeURIComponent(id)}/${action}`, "POST", {}),
  /** Matrice de disponibilité (SU-4) d'un pays ou d'une unité du découpage en base. */
  /** Tables de correspondance lues en base (CPT-328/329) ; `lignes` vide : table non chargée. */
  correspondances: (domaine: DomaineCorrespondance) =>
    appeler<{ domaine: DomaineCorrespondance; lignes: LigneCorrespondance[] }>(`/correspondances?domaine=${encodeURIComponent(domaine)}`),
  disponibilite: (pays: string, code: string | null, rang: number | null) => {
    const p = new URLSearchParams({ pays });
    if (code) p.set("code", code);
    if (code && rang) p.set("rang", String(rang));
    return appeler<DisponibiliteRecue>(`/disponibilite?${p.toString()}`);
  },
  /** Découpage territorial en base (lot H, D-GD-28) : pays chargés, unités d'un niveau, une unité. */
  contoursPays: () => appeler<{ pays: { code: string; geometrie: unknown; attributions: string[]; centre: [number, number] }[] }>("/territoires/contours-pays"),
  paysAuPoint: (lon: number, lat: number) => envoyer<{ pays: string | null }>("/territoires/point", "POST", { lon, lat }),
  territoires: () => appeler<{ pays: PaysTerritorial[] }>("/territoires"),
  /** Niveaux et liens parent → enfant du découpage en base (D-GD-42) : aucune hiérarchie n'est écrite dans l'interface. */
  decoupage: (pays: string) => appeler<DecoupageRecu>(`/territoires/${encodeURIComponent(pays)}/decoupage`),
  unitesTerritoriales: (pays: string, parent: string | null) => appeler<{ unites: UniteTerritoriale[] }>(`/territoires/${encodeURIComponent(pays)}/unites${parent ? `?parent=${encodeURIComponent(parent)}` : ""}`),
  uniteTerritoriale: (pays: string, code: string, rang?: number) => appeler<UniteTerritorialeRecue>(`/territoires/${encodeURIComponent(pays)}/unites/${encodeURIComponent(code)}${rang ? `?rang=${rang}` : ""}`),
  /** Unité retrouvée par la version de la couche d'une entité : le pays est celui de cette version, jamais le pays affiché. */
  /** Unités du pays courant contenant un point, de la plus élémentaire à la plus globale (clics sur carte vierge, D-GD-34). */
  unitesAuPoint: (pays: string, lon: number, lat: number, signal?: AbortSignal) => lireAPosition<{ unites: UniteAuPoint[] }>(`/territoires/${encodeURIComponent(pays)}/point`, { lon: lon.toFixed(6), lat: lat.toFixed(6) }, signal),
  uniteTerritorialeDeVersion: (versionId: string, code: string, rang?: number) => appeler<UniteTerritorialeRecue>(`/territoires/version/${encodeURIComponent(versionId)}/unites/${encodeURIComponent(code)}${rang ? `?rang=${rang}` : ""}`),
  // Usage déclaré : les fonds dont l'adresse porte un jeton navigateur ne sont rendus qu'avec lui (revue de A, P1).
  espace: () => appeler<EspaceRecu>("/espace?usage=fond"),
  /** Population (PLA-130) : jeux publiés avec leur source, ou refusés avec leur motif. */
  population: () => appeler<JeuxPopulationRecus>("/demographie"),
  populationAuPoint: (lon: number, lat: number) => lireAPosition<PointPopulationRecu>("/demographie/point", { lon, lat }),
  populationParNom: (nom: string) => appeler<RecherchePopulationRecue>(`/demographie/unites?q=${encodeURIComponent(nom)}`),
  tableauDeBord: (pays: string | null) => appeler<TableauDeBordRecu>(`/tableau-de-bord${pays ? `?pays=${encodeURIComponent(pays)}` : ""}`),
  concepts: (pays: string | null, langue: "fr" | "ar") => appeler<ConceptsRecus>(`/tableau-de-bord/concepts?langue=${langue}${pays ? `&pays=${encodeURIComponent(pays)}` : ""}`),
  catalogue: async (q = "", version?: string) => {
    const parametres = new URLSearchParams();
    if (q) parametres.set("q", q);
    if (version) parametres.set("version", version);
    // Lecture d'une version : une même couche reçue deux fois à l'identique n'est gardée qu'une fois ; deux lectures
    // différentes du même couple sont gardées toutes deux, pour que le contrôle de cohérence de l'appelant les refuse
    // dans les deux ordres (jamais la dernière qui gagne).
    const couches = new Map<string, CoucheRecue[]>();
    let suivant: number | null = 0;
    do {
      if (suivant) parametres.set("debut", String(suivant));
      const page: { couches: CoucheRecue[]; suivant?: number | null } =
        await appeler(`/catalogue${parametres.size ? `?${parametres}` : ""}`);
      for (const couche of page.couches) {
        // GEO-OSM : les couches OpenStreetMap lues à l'emprise ont leur rubrique (Contexte OpenStreetMap) ; elles ne sont
        // pas des versions importées (ni empreinte ni nombre d'objets) et ne passent pas par la liste du catalogue.
        if ((couche as { osmEmprise?: unknown }).osmEmprise) continue;
        const deja = version ? couches.get(couche.id) ?? [] : [];
        if (!deja.some((d) => d.version?.id === couche.version?.id && JSON.stringify(d) === JSON.stringify(couche))) couches.set(couche.id, [...deja, couche]);
      }
      suivant = page.suivant ?? null;
    } while (suivant !== null);
    return { couches: [...couches.values()].flat() };
  },
  couche: (id: string) => appeler<CoucheRecue>(`/couches/${encodeURIComponent(id)}`),
  rechercher: (q: string) => appeler<{ resultats: ResultatRecherche[]; avertissement?: { code: string; message: string } }>(`/recherche?q=${encodeURIComponent(q)}`),
  table: (id: string, p: { page: number; taille: number; tri: "nom" | "code"; ordre: "asc" | "desc"; propriete?: string; operateur?: "egal" | "contient"; valeur?: string; zone?: string | null }) => {
    const q = new URLSearchParams({ page: String(p.page), taille: String(p.taille), tri: p.tri, ordre: p.ordre, ...(p.propriete && p.valeur ? { propriete: p.propriete, operateur: p.operateur ?? "contient", valeur: p.valeur } : {}), ...(p.zone ? { zone: p.zone } : {}) });
    return appeler<{ page: number; taille: number; total: number; lignes: LigneTable[] }>(`/couches/${encodeURIComponent(id)}/table?${q}`);
  },
  codesFiltres: (id: string, f: { propriete: string; operateur: "egal" | "contient"; valeur: string }) => appeler<{ codes: string[] }>(`/couches/${encodeURIComponent(id)}/codes?${new URLSearchParams(f)}`),
  /** Lecture de l'emprise (D-GD-40) : codes des objets qui recoupent la vue et nombre total d'objets de la couche. */
  vue: (id: string, emprise: readonly [number, number, number, number], signal?: AbortSignal) =>
    appeler<{ total: number; codes: string[]; tronque: boolean }>(`/couches/${encodeURIComponent(id)}/vue?bbox=${emprise.map((v) => v.toFixed(6)).join(",")}`, signal ? { signal } : {}),
  /** Codes des objets qui recoupent une zone d'étude de l'espace (D-GD-41). */
  codesZone: (id: string, zoneId: string) => appeler<{ total: number; codes: string[]; tronque: boolean }>(`/couches/${encodeURIComponent(id)}/vue?zone=${encodeURIComponent(zoneId)}`),
  /** Proximité des équipements (D-GD-49) : objets des couches demandées à moins de `rayon` m de l'objet. */
  proximite: (coucheId: string, code: string, rayon: number, couches: readonly string[], signal?: AbortSignal) =>
    appeler<{ rayon: number; couches: ProximiteCouche[] }>(`/couches/${encodeURIComponent(coucheId)}/objets/${encodeURIComponent(code)}/proximite?rayon=${rayon}&couches=${couches.map(encodeURIComponent).join(",")}`, signal ? { signal } : {}),
  fiche: (coucheId: string, code: string, signal?: AbortSignal) => appeler<FicheRecue>(`/couches/${encodeURIComponent(coucheId)}/objets/${encodeURIComponent(code)}`, { cache: "no-store", ...(signal ? { signal } : {}) }),
  /** Proximité d'un point libre (P12, analyse de site) : la coordonnée n'est jamais journalisée par le serveur. */
  proximitePoint: (lon: number, lat: number, rayon: number, couches: readonly string[], signal?: AbortSignal) =>
    lireAPosition<{ rayon: number; couches: ProximiteCouche[] }>("/proximite", { lon: lon.toFixed(6), lat: lat.toFixed(6), rayon, couches: couches.join(",") }, signal),
  valeurRaster: (coucheId: string, lon: number, lat: number, signal?: AbortSignal) => lireAPosition<ValeurRasterRecue>(`/raster/${encodeURIComponent(coucheId)}/valeur`, { lon, lat }, signal),
  categories: (coucheId: string) => appeler<{ categories: { code: string; nom: string | null; rang: number }[] }>(`/couches/${encodeURIComponent(coucheId)}/categories`),
  // Catégories du catalogue (D-GD-14) : lecture pour tous, gestion réservée au gestionnaire de données.
  rangement: () => appeler<RangementRecu>("/categories"),
  creerCategorie: (libelle: string) => envoyer<CategorieRecue>("/categories", "POST", { libelle }),
  renommerCategorie: (id: string, libelle: string) => envoyer<CategorieRecue>(`/categories/${encodeURIComponent(id)}`, "PATCH", { libelle }),
  ordonnerCategories: (ids: string[]) => envoyer<{ ids: string[] }>("/categories-ordre", "PUT", { ids }),
  supprimerCategorie: (id: string) => envoyer<null>(`/categories/${encodeURIComponent(id)}`, "DELETE"),
  rangerSource: (categorieId: string, sourceId: string) => envoyer<{ sourceId: string; categorieId: string }>(`/categories/${encodeURIComponent(categorieId)}/sources/${encodeURIComponent(sourceId)}`, "PUT", {}),
  libererSource: (sourceId: string) => envoyer<null>(`/categories-sources/${encodeURIComponent(sourceId)}`, "DELETE"),
  valeurs: (indicateurId: string) => appeler<{ valeurs: ({ code: string } & ValeurRecue)[] }>(`/indicateurs/${encodeURIComponent(indicateurId)}/valeurs`),
  cartes: (etat: "active" | "archivee" = "active") => appeler<{ cartes: ResumeCarte[] }>(`/cartes?etat=${etat}`),
  carte: (id: string) => appeler<CarteRecue>(`/cartes/${encodeURIComponent(id)}`),
  creerCarte: (nom: string, composition: Composition, collectionId: string | null, palette?: PaletteV1, miniature?: string | null) =>
    envoyer<CarteRecue>("/cartes", "POST", { nom, composition, collectionId, ...(miniature ? { miniature } : {}), ...(palette ? { colorgram: { palette } } : {}) }),
  reviserCarte: (id: string, corps: { revisionAttendue: number; nom?: string; composition?: Composition; miniature?: string }) => envoyer<CarteRecue>(`/cartes/${encodeURIComponent(id)}`, "PUT", corps),
  styles: (q: string, tri: "recents" | "nom") => appeler<StylesRecus>(`/styles?${new URLSearchParams({ q, tri })}`),
  style: (id: string) => appeler<StyleRecu>(`/styles/${encodeURIComponent(id)}`),
  creerStyle: (nom: string, style: StyleEnregistre) => envoyer<StyleRecu>("/styles", "POST", { nom, style }),
  modifierStyle: (id: string, corps: { revisionAttendue: number; nom?: string; partage?: boolean }) => envoyer<StyleRecu>(`/styles/${encodeURIComponent(id)}`, "PATCH", corps),
  retirerPartageStyle: (id: string) => envoyer<undefined>(`/styles/${encodeURIComponent(id)}/partage`, "DELETE"),
  supprimerStyle: (id: string) => envoyer<undefined>(`/styles/${encodeURIComponent(id)}`, "DELETE"),
  autoriserImageTerrain: (versionId: string) => envoyer<{ versionId: string; titre: string; attribution: string }>(`/terrain/versions/${encodeURIComponent(versionId)}/image`, "POST", {}),
  dupliquerCarte: (id: string, corps: { nom?: string; composition?: Composition }, cle: string) => creer<CarteRecue>(`/cartes/${encodeURIComponent(id)}/dupliquer`, corps, cle),
  archiverCarte: (id: string, restaurer = false) => envoyer<CarteRecue>(`/cartes/${encodeURIComponent(id)}/${restaurer ? "restaurer" : "archiver"}`, "POST", {}),
  collections: () => appeler<{ collections: CollectionRecue[] }>("/collections"),
  collection: (id: string) => appeler<CollectionDetail>(`/collections/${encodeURIComponent(id)}`),
  creerCollection: (corps: { nom: string; description?: string; cartes?: string[] }, cle: string) => creer<CollectionDetail>("/collections", corps, cle),
  enregistrerCollection: (id: string, corps: { revisionAttendue: number; nom?: string; description?: string; cartes?: string[] }) => envoyer<CollectionDetail>(`/collections/${encodeURIComponent(id)}`, "PUT", corps),
  supprimerCollection: (id: string) => envoyer<void>(`/collections/${encodeURIComponent(id)}`, "DELETE"),
  emplacements: () => appeler<{ emplacements: EmplacementRecu[] }>("/emplacements"),
  creerEmplacement: (e: EmplacementGeoData, cle: string) => creer<EmplacementRecu>("/emplacements", e, cle),
  modifierEmplacement: (id: string, revisionAttendue: number, e: EmplacementGeoData) => envoyer<EmplacementRecu>(`/emplacements/${encodeURIComponent(id)}`, "PUT", { ...e, revisionAttendue }),
  supprimerEmplacement: (id: string) => envoyer<void>(`/emplacements/${encodeURIComponent(id)}`, "DELETE"),
  // Sites privés (SU-3) : la géométrie retenue dans le navigateur seulement (le fichier KML / KMZ ne quitte jamais l'appareil).
  sites: () => appeler<{ sites: SitePriveRecu[]; garde: { actif: boolean; motif: string } }>("/sites"),
  /** A05 : place de chaque site par rapport aux zones d'étude, par identifiant de site. */
  sitesZones: () => appeler<{ places: Record<string, PlaceSiteRecue> }>("/sites-zones"),
  creerSite: (s: CorpsSitePrive) => envoyer<SitePriveRecu>("/sites", "POST", s),
  modifierSite: (id: string, revisionAttendue: number, s: CorpsSitePrive) => envoyer<SitePriveRecu>(`/sites/${encodeURIComponent(id)}`, "PUT", { ...s, revisionAttendue }),
  activerSite: (id: string) => envoyer<SitePriveRecu>(`/sites/${encodeURIComponent(id)}/activer`, "POST", {}),
  desactiverSites: () => envoyer<{ desactives: number }>("/sites-desactiver", "POST", {}),
  supprimerSite: (id: string) => envoyer<void>(`/sites/${encodeURIComponent(id)}`, "DELETE"),
  versionsPubliees: () => appeler<{ total: number; versions: VersionAdministree[] }>("/admin/versions?etat=publiee"),
  declarerEmprise: (versionId: string, empriseCouverte: { geometrie: unknown; base: string }) => envoyer<{ id: string }>(`/admin/versions/${encodeURIComponent(versionId)}/emprise-couverte`, "POST", { empriseCouverte }),
  verdictPublication: (id: string) => appeler<{ etat: string; blocages: { code: string; message: string }[]; etendue: import("./publication-couche-ops").Etendue | null }>(`/admin/versions/${encodeURIComponent(id)}/verdict`),
  publierVersion: (id: string, empreinte: string, motif: string, empriseCouverte: { geometrie: unknown; base: string } | null) =>
    envoyer<{ id: string; etat: string }>(`/admin/versions/${encodeURIComponent(id)}/publier`, "POST", { empreinte, motif, ...(empriseCouverte ? { empriseCouverte } : {}) }),
  /** `tronque` : des zones plus anciennes existent au-delà de `limite` et ne sont pas rendues. */
  zones: () => appeler<{ zones: ZoneRecue[]; limite?: number; tronque?: boolean }>("/zones"),
  /** GDE-L04b : objets des calques visibles, découpés à la fenêtre du plan, pour le repli SVG sans WebGL. */
  /** Le filtre de chaque calque est appliqué par le serveur avant sa borne d'objets (comme l'export). */
  fondDiagramme: (zoneId: string, revision: number, couches: readonly { coucheId: string; versionId: string; filtre: FiltreCouche | null }[]) => {
    const filtres = couches.flatMap(c => c.filtre ? [{ coucheId: c.coucheId, ...c.filtre }] : []);
    return appeler<FondDiagrammeRecu>(`/diagrammes/fond?zone=${encodeURIComponent(zoneId)}&revision=${revision}&couches=${encodeURIComponent(couches.map(c => `${c.coucheId}:${c.versionId}`).join(","))}`
      + (filtres.length ? `&filtres=${encodeURIComponent(JSON.stringify(filtres))}` : ""));
  },
  creerZone: (corps: { nature: "zone" | "annotation"; nom: string; texte?: string; provenance: "dessin" | "import" | "coordonnees" } & ({ geometrie: unknown } | { forme: FormeZone }), cle: string) => creer<ZoneRecue>("/zones", corps, cle),
  /** GDE-L02 : cercle déclaré par son centre et son rayon. Sans clé de reprise : après une réponse perdue, relire la liste. */
  creerZoneCercle: (nom: string, forme: FormeCercle) => envoyer<{ zoneId: string; revision: number }>("/decoupages/zones", "POST", { nom, forme }),
  /** GDE-L02 : même demande, même référence ; le serveur ne garde jamais deux fois le même résultat. */
  decouper: (demande: DefinitionDiagramme) => envoyer<{ reference: DefinitionDiagramme["resultats"][number]; resultat: ResultatDecoupage }>("/decoupages", "POST", demande),
  archiverZone: (id: string) => envoyer<{ id: string }>(`/zones/${encodeURIComponent(id)}/archiver`, "POST", {}),
  analyses: () => appeler<{ analyses: AnalyseRecue[] }>("/analyses"),
  analyser: (zoneId: string, coucheId: string) => envoyer<AnalyseRecue>("/analyses", "POST", { zoneId, coucheId }),
  imports: () => appeler<{ imports: ImportRecu[] }>("/imports"),
  deposer: (requestId: string, nomFichier: string, contenu: string) => envoyer<ImportRecu>("/imports", "POST", { requestId, nomFichier, contenu }),
  confirmerImport: (id: string, titre: string) => envoyer<ImportRecu>(`/imports/${encodeURIComponent(id)}/confirmer`, "POST", { titre }),
  annulerImport: (id: string) => envoyer<ImportRecu>(`/imports/${encodeURIComponent(id)}/annuler`, "POST", {}),
  exporterContour: (carteId: string, revisionAttendue: number, planSvg: DemandeContour) =>
    envoyer<VerdictContour>("/exports", "POST", { carteId, revisionAttendue, analyseIds: [], planSvg }),
  exporter: (carteId: string, revisionAttendue: number, analyseIds: string[], zoneFiltre: string | null = null) => envoyer<ExportRecu>("/exports", "POST", { carteId, revisionAttendue, analyseIds, ...(zoneFiltre ? { zoneFiltre } : {}) }),
  exporterFeuille: (carteId: string, revisionAttendue: number, analyseIds: string[], feuille: DemandeFeuille, zoneFiltre: string | null = null) =>
    envoyer<VerdictFeuille>("/exports", "POST", { carteId, revisionAttendue, analyseIds, feuille, ...(zoneFiltre ? { zoneFiltre } : {}) }),
  // Prix immobiliers (lot P7) : registre des sources, état des deux couches, agrégats publiés, instantané, comparaison.
  prixSources: () => appeler<{ sources: SourcePrixRecue[]; dossier: string | null }>("/prix/sources"),
  prixCouches: () => appeler<{ couches: CouchePrixRecue[]; capacites: string[] }>("/prix/couches"),
  prixAgregats: (code: string, signal?: AbortSignal) => appeler<{ editions: EditionPrixRecue[]; lignes: LignePrixRecue[] }>(`/prix/agregats-publies?code=${encodeURIComponent(code)}`, signal ? { signal } : {}),
  prixCellules: () => appeler<CellulesPrixRecues>("/prix/cellules"),
  prixComparaison: (code: string, type: string, transaction: string, signal?: AbortSignal) =>
    appeler<ComparaisonPrixRecue>(`/prix/comparaison?${new URLSearchParams({ code, type, transaction })}`, signal ? { signal } : {}),
  // Terrain haute résolution (TER-05) : catalogue par emprise, altitude au point, profil, statistiques (portée de légende).
  terrainJeux: (produit: ProduitTerrain, emprise: readonly [number, number, number, number] | null, signal?: AbortSignal) =>
    lireAPosition<{ jeux: JeuTerrainRecu[] }>("/terrain/jeux", { produit, ...(emprise ? { ouest: emprise[0].toFixed(6), sud: emprise[1].toFixed(6), est: emprise[2].toFixed(6), nord: emprise[3].toFixed(6) } : {}) }, signal),
  /** B3 : la position part dans le corps, jamais dans l'adresse (journaux d'accès). Vaut pour toute lecture à un point. */
  contextePoint: (lon: number, lat: number, signal?: AbortSignal) => lireAPosition<ContextePoint>("/contexte-point", { lon: Number(lon.toFixed(6)), lat: Number(lat.toFixed(6)) }, signal),
  terrainPoint: (lon: number, lat: number, produit: ProduitTerrain, signal?: AbortSignal) => lireAPosition<AltitudeRecue>("/terrain/point", { lon: lon.toFixed(7), lat: lat.toFixed(7), produit }, signal),
  terrainVisibilite: (reference: { lon: number; lat: number; versionId: string }, signal: AbortSignal) =>
    appeler<ReponseVisibilite>("/terrain/visibilite", { method: "POST", signal, body: JSON.stringify(reference) }),
  /** Profil d'une version imposée avec son empreinte : le reçu doit les confirmer. */
  terrainProfilVersion: async (ligne: readonly (readonly [number, number])[], pas: number, produit: ProduitTerrain, version: { versionId: string; empreinte: string }, signal: AbortSignal) => {
    const lecture = await appeler<ProfilRecu>("/terrain/profil", { method: "POST", signal, cache: "no-store", body: JSON.stringify({ ligne, pas, produit, ...version }) });
    verifierRecuProfil(lecture, version, produit);
    return lecture;
  },
  /** Contexte posé sur un MNT (PLA-110) : le serveur relit lui-même les relevés archivés. */
  terrainContexte: (demande: DemandeContexte, signal: AbortSignal) =>
    appeler<RecuContexte>("/terrain/contexte", { method: "POST", signal, cache: "no-store", body: JSON.stringify(demande) }),
  /** Surface du relief relié (SRC-4e) : une version, une empreinte, un produit, une emprise et un facteur imposés. */
  terrainSurface: (demande: DemandeSurface, signal: AbortSignal) =>
    appeler<unknown>("/terrain/surface", { method: "POST", signal, cache: "no-store", body: JSON.stringify(demande) }),
  terrainProfil: async (ligne: readonly (readonly [number, number])[], pas: number, produit: ProduitTerrain, jeu: JeuTerrainRecu | null, signal: AbortSignal) => {
    // La consultation exploratoire distante ou multi-source reste distincte du reçu local.
    const version = jeu && (jeu.empreinte || jeu.acces === "local") ? versionDuProfil(jeu) : null;
    const lecture = await appeler<ProfilRecu>("/terrain/profil", { method: "POST", signal, cache: "no-store",
      body: JSON.stringify({ ligne, pas, produit, ...version }) });
    if (version) verifierRecuProfil(lecture, version, produit);
    return lecture;
  },
  documentK1: (parametres: unknown) => envoyer<{ contrat: unknown }>("/terrain/k1", "POST", parametres),
  /** Plage d'altitude de la vue (légende adaptée à la vue, couleur seulement, lue sur un aperçu). */
  terrainHauteur: (mnt: string, mns: string, lon: number, lat: number, signal?: AbortSignal) => lireAPosition<HauteurRecue>(`/terrain/comparaison/${encodeURIComponent(mnt)}/${encodeURIComponent(mns)}/point`, { lon: lon.toFixed(7), lat: lat.toFixed(7) }, signal),
  terrainHauteurs: (mnt: string, mns: string, e: readonly [number, number, number, number], signal?: AbortSignal) =>
    appeler<BilanHauteursRecu>(`/terrain/comparaison/${encodeURIComponent(mnt)}/${encodeURIComponent(mns)}?${new URLSearchParams({ ouest: e[0].toFixed(7), sud: e[1].toFixed(7), est: e[2].toFixed(7), nord: e[3].toFixed(7) })}`, signal ? { signal } : {}),
  terrainExports: () => appeler<{ exports: ExportTerrainRecu[] }>("/terrain/exports"),
  demanderExportTerrain: (corps: { versionId: string; format: FormatExportTerrain; emprise: readonly [number, number, number, number]; equidistance?: number }) => envoyer<{ id: string }>("/terrain/exports", "POST", corps),
  terrainExportFichier: (id: string) => appelerFichier(`/terrain/exports/${encodeURIComponent(id)}/fichier`),
  terrainPlage: (versionId: string, e: readonly [number, number, number, number], signal?: AbortSignal) =>
    appeler<{ plage: [number, number] | null; portee: "vue" }>(`/terrain/plage?${new URLSearchParams({ versionId, ouest: e[0].toFixed(6), sud: e[1].toFixed(6), est: e[2].toFixed(6), nord: e[3].toFixed(6) })}`, signal ? { signal } : {}),
  terrainStatistiques: (zone: { type: "Polygon"; coordinates: [number, number][][] }, produit: ProduitTerrain, versionId: string, signal?: AbortSignal) =>
    appeler<StatistiquesTerrainRecues>("/terrain/statistiques", { method: "POST", body: JSON.stringify({ zone, produit, versionId }), ...(signal ? { signal } : {}) }),
};

/** Adresse du téléchargement CSV d'une édition d'agrégat publié (attribution incluse par le serveur). */
export const adresseExportPrix = (versionId: string) => `${RACINE_API}/prix/export?format=csv&versionId=${encodeURIComponent(versionId)}`;

/** Adresse des tuiles d'une couche, absolue (le moteur cartographique les demande depuis un Worker) ; points regroupés en grappes (D-GD-40). */
export const adresseTuiles = (coucheId: string, regrouper = false) => `${window.location.origin}${RACINE_API}/tuiles/${encodeURIComponent(coucheId)}/{z}/{x}/{y}${regrouper ? "?regrouper=1" : ""}`;

/** Adresse des points d'étiquette d'une couche (lot C, D-GD-24), lus seulement quand ses libellés sont affichés. */
export const adresseEtiquettes = (coucheId: string) => `${window.location.origin}${RACINE_API}/etiquettes/${encodeURIComponent(coucheId)}/{z}/{x}/{y}`;

/** Glyphes des libellés, hébergés avec l'application (écriture latine, Noto Sans, OFL) : aucune police tierce. */
export const adresseGlyphes = () => `${window.location.origin}/geodata/glyphes/{fontstack}/{range}.pbf`;

/** Adresse des tuiles d'image d'une couche raster (D-GD-13). */
export const adresseRaster = (coucheId: string) => `${window.location.origin}${RACINE_API}/raster/${encodeURIComponent(coucheId)}/{z}/{x}/{y}.png`;

/** Tuiles d'image du terrain ; `plage` = légende adaptative (portée explicite), sinon verrouillée ; `penteMin` = seuil choisi pour l'orientation. */
export const adresseTuilesTerrain = (versionId: string, style: "altitude" | "pente" | "orientation" | "ombrage", plage: readonly [number, number] | null = null, penteMin: number | null = null, bandes: BandesAltitude | null = null) =>
  `${window.location.origin}${RACINE_API}/terrain/tuiles/${encodeURIComponent(versionId)}/${style}/{z}/{x}/{y}${bandes ? `?bandes=${ecrireBandes(bandes)}` : plage ? `?min=${plage[0].toFixed(2)}&max=${plage[1].toFixed(2)}` : style === "orientation" && penteMin !== null ? `?pente-min=${penteMin}` : ""}`;

/** Tuiles de la hauteur au-dessus du sol (GEO-245). */
export const adresseTuilesHauteur = (mnt: string, mns: string) => `${window.location.origin}${RACINE_API}/terrain/comparaison/${encodeURIComponent(mnt)}/${encodeURIComponent(mns)}/tuiles/{z}/{x}/{y}`;

/** Courbes de niveau en tuiles vectorielles (couche « courbes ») à l'équidistance demandée (jamais sous le seuil, TER-D17). */
export const adresseCourbes = (versionId: string, equidistance: number) => `${window.location.origin}${RACINE_API}/terrain/courbes/${encodeURIComponent(versionId)}/{z}/{x}/{y}?equidistance=${equidistance}`;

// ---------------------------------------------------------------------------------------------------------------------
// Colorgram (CG-C, #692) : persistance de la présentation. Trois actions distinctes : « Appliquer » écrit le brouillon
// (`ecrireBrouillon`, session dont l'appliqué a changé) ; « Enregistrer la carte » = `enregistrerStyleCarte` (révision de
// la carte) ; « Enregistrer la palette » = `creerPalette`. Conflit de révision : `ErreurGeoData` statut 409, code
// `revision_conflict`, corps avec `revisionCourante` et l'état courant (`brouillon`, `palette` ou `carte`) — garder le
// brouillon local, proposer de recharger ou d'enregistrer une copie. Aucune donnée embarquée : catalogue lu en base.
// ---------------------------------------------------------------------------------------------------------------------

/** Paramètres d'une ambiance, lus en base (chargés par la chaîne d'import). */
export interface AmbianceColorgramRecue extends MoodParameters { id: string }
/** Palette originale de démonstration, lue en base ; `publieeLe` réelle ou null (aucun score public). */
export interface PaletteDemoRecue { id: string; nom: string; publieeLe: string | null; palette: PaletteV1 }
export interface CatalogueColorgramRecu {
  ambiances: AmbianceColorgramRecue[];
  palettes: PaletteDemoRecue[];
  /** « vide » : l'interface dit « aucune palette de démonstration en base » / génération indisponible, sans repli. */
  etats: { ambiances: "chargees" | "vide"; palettes: "chargees" | "vide" };
  fichiers: { chemin: string; empreinte: string; archiveLe: string }[];
}
/** Brouillon de session d'un compte pour une carte (identifiant enregistré ou temporaire). */
export interface BrouillonColorgramRecu { carte: string; revision: number; session: SessionColorgram; creeLe: string; modifieLe: string }
export interface ResumeBrouillonColorgram { carte: string; revision: number; modifieLe: string }
/** Palette privée nommée du compte. */
export interface PaletteColorgramRecue { id: string; nom: string; revision: number; palette: PaletteV1; creeLe: string; modifieLe: string }
export type GenreFavoriColorgram = "demonstration" | "personnelle";
export interface FavoriColorgramRecu { genre: GenreFavoriColorgram; paletteId: string; creeLe: string }
/** Style enregistré avec une carte : palette appliquée et style résolu par le serveur ; null = défauts natifs. */
export interface StyleCarteColorgram { schemaVersion: 1; palette: PaletteV1; style: StyleApplique }
export type CarteAvecStyleColorgram = CarteRecue & { colorgram: StyleCarteColorgram | null };

/** GEO-OSM : état d'une maille lue à l'emprise (lue, en cache, non évaluée et son motif). */
export interface MailleOsmRecue {
  maille: string; etat: "lue" | "non-evaluee"; motif: string | null; cache: boolean; baseOsm: string | null; lueLe: string | null;
  nbObjets: number; ecartes: number; perimee: boolean;
}
/** GEO-OSM : lecture d'un bloc de 3 × 3 mailles d'une couche OpenStreetMap à l'emprise. */
export interface LectureOsmRecue {
  couche: CoucheOsm; coucheId: string; bloc: [number, number, number, number]; mailles: MailleOsmRecue[];
  sitePriveActif: boolean; fournisseurConfigure: boolean; budget: { faites: number; parJour: number | null };
  /** Réglage du fournisseur : un refus (hôte hors fiche, adresse IP…) est rendu avec son motif, jamais pris pour une absence. */
  fournisseur?: { etat: "absent" | "refuse" | "configure"; motif: string | null };
  /** Fiche de connecteur lue pour l'appel (règle du 22.12.2026) : sans fiche valide, aucune lecture et aucune attribution. */
  fiche: { etat: "valide" | "usage-non-couvert" | "absente" | "invalide"; cle: string | null; empreinte: string | null; mention: string | null; motif: string | null };
  attribution: string | null; liens: { copyright: string; correction: string } | null;
  objets: { type: "FeatureCollection"; features: { type: "Feature"; id: string; geometry: unknown; properties: Record<string, string | number> }[] };
}
/** X-228 : analyses du territoire, forme commune geodata.analyse/1 (calculs et droits côté serveur). */
export interface EditionAnalyseRecue { version: string; libelle: string; periode: string | null }
export type DemandeStatistiqueEnvoyee =
  | { operation: "surface-m2"; zone: { versionId: string; coucheId: string; code: string } }
  | { operation: "densite-km2"; zone: { versionId: string; coucheId: string; code: string; indicateurId: string } };
export const apiAnalyses = {
  statistique: (d: DemandeStatistiqueEnvoyee, signal?: AbortSignal) =>
    appeler<ResultatAnalyse>("/analyses-territoire/statistiques", { method: "POST", body: JSON.stringify(d), ...(signal ? { signal } : {}) }),
  /** L'objet est désigné par son code ; le serveur lit son point intérieur. */
  environnement: (d: { zone: { versionId: string; coucheId: string; code: string }; version?: string }, signal?: AbortSignal) =>
    appeler<ResultatAnalyse>("/analyses-territoire/environnement", { method: "POST", body: JSON.stringify(d), ...(signal ? { signal } : {}) }),
  lire: (analyse: "climat" | "vent" | "mobilite" | "barometre", params: Record<string, string>, signal?: AbortSignal) => {
    const q = new URLSearchParams(params).toString();
    return appeler<ResultatAnalyse>(`/analyses-territoire/${analyse}${q ? `?${q}` : ""}`, signal ? { signal } : {});
  },
  editions: (analyse: "climat" | "environnement" | "barometre", signal?: AbortSignal) =>
    appeler<{ editions: EditionAnalyseRecue[] }>(`/analyses-territoire/${analyse}/editions`, signal ? { signal } : {}),
};

export const apiOsm = {
  /** Lit le bloc de la vue : `bloc` = geste explicite « Lire par emprise anonymisée » (site privé actif). */
  mailles: (couche: CoucheOsm, vue: readonly [number, number, number, number], mode: "vue" | "bloc", signal?: AbortSignal) =>
    appeler<LectureOsmRecue>(`/osm/${couche}/mailles?${new URLSearchParams({ bbox: vue.map((v) => v.toFixed(7)).join(","), mode })}`, signal ? { signal } : {}),
};

export const apiColorgram = {
  catalogue: () => appeler<CatalogueColorgramRecu>("/colorgram/catalogue"),
  brouillons: () => appeler<{ brouillons: ResumeBrouillonColorgram[]; limite: number }>("/colorgram/brouillons"),
  /** Brouillon du compte pour la carte ; `ErreurGeoData` 404 s'il n'existe pas encore. */
  brouillon: (carte: string) => appeler<BrouillonColorgramRecu>(`/colorgram/brouillons/${encodeURIComponent(carte)}`),
  /** `revisionAttendue` null crée le brouillon ; sinon remplacement si la révision est inchangée (409 sinon). */
  ecrireBrouillon: (carte: string, revisionAttendue: number | null, session: SessionColorgram) =>
    envoyer<BrouillonColorgramRecu>(`/colorgram/brouillons/${encodeURIComponent(carte)}`, "PUT", { revisionAttendue, session }),
  supprimerBrouillon: (carte: string) => envoyer<undefined>(`/colorgram/brouillons/${encodeURIComponent(carte)}`, "DELETE"),
  palettes: () => appeler<{ palettes: PaletteColorgramRecue[]; limite: number }>("/colorgram/palettes"),
  creerPalette: (nom: string, palette: PaletteV1) => envoyer<PaletteColorgramRecue>("/colorgram/palettes", "POST", { nom, palette }),
  modifierPalette: (id: string, corps: { revisionAttendue: number; nom?: string; palette?: PaletteV1 }) =>
    envoyer<PaletteColorgramRecue>(`/colorgram/palettes/${encodeURIComponent(id)}`, "PATCH", corps),
  supprimerPalette: (id: string) => envoyer<undefined>(`/colorgram/palettes/${encodeURIComponent(id)}`, "DELETE"),
  favoris: () => appeler<{ favoris: FavoriColorgramRecu[]; limite: number }>("/colorgram/favoris"),
  ajouterFavori: (genre: GenreFavoriColorgram, paletteId: string) =>
    envoyer<undefined>(`/colorgram/favoris/${genre}/${encodeURIComponent(paletteId)}`, "PUT"),
  retirerFavori: (genre: GenreFavoriColorgram, paletteId: string) =>
    envoyer<undefined>(`/colorgram/favoris/${genre}/${encodeURIComponent(paletteId)}`, "DELETE"),
  /** « Enregistrer la carte » avec son style appliqué (palette ; le serveur résout le style) ou null (défauts natifs). */
  enregistrerStyleCarte: (carteId: string, revisionAttendue: number, palette: PaletteV1 | null, styleRevision?: string) =>
    envoyer<CarteAvecStyleColorgram>(`/cartes/${encodeURIComponent(carteId)}`, "PUT", {
      revisionAttendue, colorgram: palette === null ? null : { palette, ...(styleRevision === undefined ? {} : { styleRevision }) },
    }),
  /** Lecture d'une carte avec son style (null pour une ancienne carte : défauts natifs). */
  carteAvecStyle: (carteId: string) => appeler<CarteAvecStyleColorgram>(`/cartes/${encodeURIComponent(carteId)}`),
};

/* SU-6c (#687) : champs environnementaux et récits analytiques (lecture seule, chargés par la chaîne d'import). */
export type CapacitesRenduRecues = ReturnType<typeof capacitesRendu>;
/** Résumé d'une couche de champ courante et qualifiée (sans grilles). */
export interface ResumeChampRecu {
  id: string; revision: string; sorte: "scalaire" | "vectoriel"; unite: string; crs: string; niveau: NiveauScientifique;
  capacites: CapacitesRenduRecues; instants: string[]; chargeLe: string; courante: boolean;
  nature: ResultatAnalytique["nature"];
  /** Ce que vaut un nœud ; null : la couche ne le dit pas, la version citée répond à sa place. */
  grandeur: string | null;
  /** Série que la règle du modèle laisse animer (`animationSerie`). */
  animation: boolean;
  /** Ce que dit chaque version publiée citée : titre, période, crédit (E57). */
  origines: OrigineChampRecue[];
}
export interface OrigineChampRecue {
  versionId: string; titre: string; grandeur: string; palette: string | null; periode: string | null; producteur: string;
  attribution: string; licence: string; version: string; precision: string | null;
}
/** Grille telle que servie : `values` null quand le niveau ne permet aucune valeur (E0). */
export type GrilleServie = Omit<ChampRegulier, "values"> & { values: readonly (number | null)[] | null };
export type PasServi = { instant: string; periode?: PeriodePas; grille: GrilleServie } | { instant: string; u: GrilleServie; v: GrilleServie };
export interface CoucheServie { id: string; revision: string; sorte: "scalaire" | "vectoriel"; unite: string; repere: { crs: string; axes: string }; pas: PasServi[]; resultat: ResultatAnalytique }
export interface ChampRecu extends ResumeChampRecu { /** Échelle commune à tous les pas ; null : aucune valeur ou niveau illustratif. */ legende: LegendeChamp | null; couche: CoucheServie }
/** Valeur en un point : `valeur` null = non évaluée (jamais zéro) ; motif dit pourquoi. */
export interface EchantillonRecu {
  id: string; revision: string; niveau: NiveauScientifique; mention: CapacitesRenduRecues["mention"]; crs: string; unite: string; x: number; y: number; instant: string;
  valeur: number | { u: number; v: number; vitesse: number } | null; motif?: "niveau-illustratif" | "non-evaluee";
}
export interface ResumeRecitRecu { id: string; revision: string; titre: string; niveau: NiveauScientifique }
export interface RecitRecu { recit: RecitAnalytique; courant: boolean; evaluation: RecitEvalue }

export const apiChamps = {
  champs: () => appeler<{ champs: ResumeChampRecu[] }>("/champs"),
  /** Couche courante (ou `revision`) ; 409 `champ_non_qualifie` si une version citée n'est plus qualifiée. */
  champ: (id: string, revision?: string) => appeler<ChampRecu>(`/champs/${encodeURIComponent(id)}${revision ? `?revision=${encodeURIComponent(revision)}` : ""}`),
  /** x, y dans le repère de la couche (aucune conversion implicite). */
  echantillon: (id: string, revision: string, x: number, y: number, instant: string) =>
    envoyer<EchantillonRecu>(`/champs/${encodeURIComponent(id)}/echantillon`, "POST", { revision, x, y, instant }),
  recits: () => appeler<{ recits: ResumeRecitRecu[] }>("/recits"),
  recit: (id: string) => appeler<RecitRecu>(`/recits/${encodeURIComponent(id)}`),
};

/* Récits enregistrés par compte (GWS-521) : visibles du compte seul, une révision figée par enregistrement. */
export interface ResumeMonRecitRecu { id: string; revision: number; titre: string; etapes: number; niveau: NiveauScientifique; modifieLe: string }
export interface MonRecitRecu extends RecitRecu { revision: number; revisionCourante: number; creeLe: string; modifieLe: string }
export type ContenuRecit = Pick<RecitAnalytique, "titre" | "etapes">;
export const apiMesRecits = {
  liste: () => appeler<{ recits: ResumeMonRecitRecu[] }>("/mes-recits"),
  /** Révision courante, ou l'une des révisions gardées. */
  lire: (id: string, revision?: number) => appeler<MonRecitRecu>(`/mes-recits/${encodeURIComponent(id)}${revision === undefined ? "" : `?revision=${revision}`}`),
  creer: (contenu: ContenuRecit, cle: string) => creer<MonRecitRecu>("/mes-recits", contenu, cle),
  /** 409 `revision_conflict` si le récit a été enregistré ailleurs entre-temps. */
  modifier: (id: string, revisionAttendue: number, contenu: ContenuRecit) => envoyer<MonRecitRecu>(`/mes-recits/${encodeURIComponent(id)}`, "PUT", { ...contenu, revisionAttendue }),
  supprimer: (id: string) => envoyer<void>(`/mes-recits/${encodeURIComponent(id)}`, "DELETE"),
};

/** GDE-L05 : verdict d'export d'une révision enregistrée de diagramme (SVG, PDF, DXF). */
/** `titreInterface` : le titre est un texte de Fadi (traduit), pas le nom d'une couche. */
export interface RefusExportDiagramme { coucheId: string | null; titre: string; titreInterface?: true; motif: string }
export interface ExportDiagrammeRecu {
  id: string; etat: "autorise" | "refuse"; format: FormatExportDiagramme; calque: string | null; diagrammeId: string; revision: number;
  refus: RefusExportDiagramme[]; attributions: string[];
  sources: { coucheId: string; titre: string; licence: string; attribution: string }[];
  fichier: string | null; nomFichier: string | null; expireLe: string;
}
export type ExportDiagrammeGlbRecu = Omit<ExportDiagrammeRecu, "format" | "calque"> & {
  format: "glb"; calque: null; espacementM: number;
};
export const apiExportsDiagramme = {
  /** 409 `indisponible` (révision périmée), 400 (calque non visible) : `ErreurGeoData`. */
  demander: (id: string, revision: number, format: FormatExportDiagramme, calque: string | null) =>
    envoyer<ExportDiagrammeRecu>(`/diagrammes/${encodeURIComponent(id)}/${revision}/exports`, "POST",
      { format, ...(calque === null ? {} : { calque }), ...(document.documentElement.lang.startsWith("en") ? { langue: "en" } : {}) }),
  demanderGlb: (id: string, revision: number, espacementM: number) =>
    envoyer<ExportDiagrammeGlbRecu>(`/diagrammes/${encodeURIComponent(id)}/${revision}/exports`, "POST", { format: "glb", espacementM }),
  /** Remise : le serveur relit la révision et régénère le fichier ; 409 `relancer`, 410 `export_expire`. */
  fichier: (chemin: string) => appelerFichier(chemin),
};

/** Lecture de la géométrie d'une seule révision, après ouverture de son aperçu. */
export type LectureAxonometrieRecue =
  | { etat: "disponible"; lecture: LectureAxonometrie }
  | { etat: "indisponible"; refus: readonly RefusGeometrieDiagramme[] };

export async function lireAxonometrieDiagramme(id: string, revision: number, signal: AbortSignal): Promise<LectureAxonometrieRecue> {
  const lecture = await appeler<LectureAxonometrieTransmise>(`/diagrammes/${encodeURIComponent(id)}/${revision}/axonometrie`, { signal });
  if (lecture?.etat === "indisponible") return { etat: "indisponible", refus: Array.isArray(lecture.refus) ? lecture.refus : [] };
  if (lecture?.etat !== "disponible") return { etat: "indisponible", refus: [] };
  const { contexte, geometries, empreinteEntrees } = lecture;
  const definition = lireDefinitionDiagramme(lecture.definition);
  if (!definition || definition.id !== id || definition.revision !== revision || !contexte?.demande?.zone ||
      !Array.isArray(contexte.couches) || contexte.couches.some(c => !c?.source) || !Array.isArray(geometries?.couches) ||
      typeof empreinteEntrees !== "string" || !/^[0-9a-f]{64}$/.test(empreinteEntrees)) return { etat: "indisponible", refus: [] };
  const entree = entreesCanoniquesDiagramme(definition);
  return { etat: "disponible", lecture: {
    definition, geometries, contexte: { ...contexte, empreinteEntrees: valeur => valeur === entree ? empreinteEntrees : "" },
  } };
}
export function lireCatalogueThematique(definition: import("@parcours/geodata-model").DefinitionDiagramme | null,
  selection?: import("@parcours/geodata-model").SelectionCatalogue, signal?: AbortSignal) {
  return appeler<import("@parcours/geodata-model").CatalogueThematiqueLu>("/catalogue-thematique", { method: "POST", body: JSON.stringify({ definition, selection }), ...(signal && { signal }) });
}

/** Version figée de la synthèse d'une zone, telle que l'API la rend. */
export interface SyntheseRecue { version: number; revisionZone: number; creeLe: string; contenu: unknown }
export interface SynthesesRecues {
  courante: SyntheseRecue | null; versions: Omit<SyntheseRecue, "contenu">[];
  catalogue: import("@parcours/geodata-model").ValeurCatalogue[];
  /** Rubriques lues, mais tirées de plusieurs sources : elles ne servent pas de critère. */
  plusieursSources: { analyse: string; rubrique: string }[];
}
export const lireSyntheses = (zoneId: string, revision: number, version?: number) =>
  appeler<SynthesesRecues>("/syntheses?" + new URLSearchParams({ zoneId, revision: String(revision), ...(version === undefined ? {} : { version: String(version) }) }));
export const enregistrerSynthese = (corps: { zoneId: string; revision: number; base: number | null; contenu: import("@parcours/geodata-model").Synthese }, cle: string) =>
  creer<SyntheseRecue>("/syntheses", corps, cle);
export interface ReseauChoisissable { readonly id: string; readonly nom: string; readonly modes: readonly string[]; readonly durees: boolean }
export interface DemandeReseau {
  readonly analyse: "isochrones" | "accessibilité"; readonly zoneId: string; readonly revision: number;
  readonly reseau: string; readonly mode: string; readonly minutes: number; readonly vitesseKmh: number | null;
}
/** Réseaux publiés qui touchent la zone, puis calcul demandé sur l'un d'eux. */
export const lireReseauxZone = (zone: { zoneId: string; revision: number }) =>
  envoyer<{ reseaux: ReseauChoisissable[] }>("/catalogue-thematique/reseaux", "POST", zone);
export const calculerSurReseau = (demande: DemandeReseau) =>
  envoyer<import("@parcours/geodata-model").ResultatAnalyse>("/catalogue-thematique/reseau", "POST", demande);

/** T12 : jeu de contexte tel que rendu par l'API (centre `null` si le jeu est posé sous un site privé d'un autre compte). */
export type JeuContexteRecu = Omit<import("@parcours/geodata-model").JeuContexte, "centre"> & {
  id: string; revision: number; sitePrive: boolean; modifieLe: string; centre: import("@parcours/geodata-model").CentreContexte | null;
  /** « site-supprime » : le site dont venait le centre a été supprimé ; le jeu doit être recentré. */
  motifCentre: string | null;
  /** T12-7 : nom gardé à l'enregistrement, pour les seules couches vraiment retirées du catalogue (champ de lecture). */
  couchesRetirees?: { coucheId: string; titreEnregistre: string }[];
  /** GEO-479 : contour copié de la zone qui borne le jeu, son nom et son état (champ de lecture) ; `null` pour un carré. */
  zone?: ZoneJeuRecue | null;
};
export interface ZoneJeuRecue { readonly nom: string | null; readonly etat: "a-jour" | "changee" | "absente"; readonly contour: { readonly type: string; readonly coordinates: unknown } }
/** Zone d'un compte : une zone active, ou le contour gardé par un jeu enregistré ; seul l'identifiant part. */
export type ZoneCompte = { readonly zone: string } | { readonly jeu: string } | null;
export interface ResumeJeuContexteRecu { id: string; nom: string; gabaritId: string | null; origineCentre: string; coteM: number; revision: number; modifieLe: string; couches: number }
/** Attribution et liens de la fiche de source OSM rendus avec un nombre tiré d'OSM (null sans fiche valide). */
export interface AttributionFicheRecue { readonly attribution: string; readonly liens: { copyright: string; correction: string } }

export interface EtatJeuContexteRecu {
  id: string; revision: number; emprise: [number, number, number, number] | null;
  couches: { coucheId: string; versionId: string; etat: import("@parcours/geodata-model").EtatCoucheJeu }[];
  resume: { pretes: number; depassement: number; nonEvaluees: number };
}
/** T12 : saisie d'un jeu envoyée à l'API (validée par le modèle, puis par le serveur). */
export type CorpsJeuContexte = import("@parcours/geodata-model").JeuContexte;
export const apiContexte = {
  /**
   * Entrées brutes du catalogue, couches OpenStreetMap lues à l'emprise comprises : le modèle (`coucheCandidate`) décide
   * seul lesquelles peuvent entrer dans un jeu.
   */
  entrees: async (): Promise<unknown[]> => {
    const entrees: unknown[] = [];
    let suivant: number | null = 0;
    do {
      const page: { couches: unknown[]; suivant?: number | null } = await appeler(`/catalogue${suivant ? `?debut=${suivant}` : ""}`);
      entrees.push(...page.couches);
      suivant = page.suivant ?? null;
    } while (suivant !== null);
    return entrees;
  },
  /** Compte des objets d'une couche dans l'emprise, arrêté à la limite plus un ; jamais d'objet rendu. */
  compte: (coucheId: string, versionId: string, emprise: readonly [number, number, number, number],
    filtre: { propriete: string; valeurs: readonly string[] } | null, signal?: AbortSignal, zone: ZoneCompte = null) => {
    const q = new URLSearchParams({ version: versionId, bbox: emprise.map((v) => v.toFixed(7)).join(","), ...(zone ?? {}) });
    // Une valeur par paramètre `valeurs` répété : une valeur réelle peut contenir une virgule.
    if (filtre) { q.set("propriete", filtre.propriete); for (const v of filtre.valeurs) q.append("valeurs", v); }
    return appeler<import("@parcours/geodata-model").CompteObjets & { attributionOsm?: AttributionFicheRecue | null }>(`/couches/${encodeURIComponent(coucheId)}/objets-emprise/compte?${q}`, signal ? { signal } : {});
  },
  /** `utilisations` (nombre de jeux par gabarit, absent = aucun) n'est rendu qu'à l'administrateur GeoData. */
  gabarits: () => appeler<{ gabarits: import("@parcours/geodata-model").GabaritContexte[]; administrateur: boolean; utilisations?: Record<string, number> }>("/contexte/gabarits"),
  creerGabarit: (corps: import("@parcours/geodata-model").GabaritContexteSaisi) =>
    envoyer<import("@parcours/geodata-model").GabaritContexte>("/contexte/gabarits", "POST", corps),
  /** Saisie complète, révision attendue (409 sinon) ; `etat` archive ou réactive. */
  enregistrerGabarit: (id: string, corps: import("@parcours/geodata-model").GabaritContexteSaisi & { revisionAttendue: number; etat?: "actif" | "archive" }) =>
    envoyer<import("@parcours/geodata-model").GabaritContexte>(`/contexte/gabarits/${encodeURIComponent(id)}`, "PUT", corps),
  jeux: () => appeler<{ jeux: ResumeJeuContexteRecu[] }>("/contexte/jeux"),
  jeu: (id: string) => appeler<JeuContexteRecu>(`/contexte/jeux/${encodeURIComponent(id)}`),
  etatJeu: (id: string) => appeler<EtatJeuContexteRecu>(`/contexte/jeux/${encodeURIComponent(id)}/etat`),
  creerJeu: (corps: CorpsJeuContexte) => envoyer<JeuContexteRecu>("/contexte/jeux", "POST", corps),
  enregistrerJeu: (id: string, corps: CorpsJeuContexte & { revisionAttendue: number; reprendreContour?: boolean }) =>
    envoyer<JeuContexteRecu>(`/contexte/jeux/${encodeURIComponent(id)}`, "PUT", corps),
  supprimerJeu: (id: string) => envoyer<undefined>(`/contexte/jeux/${encodeURIComponent(id)}`, "DELETE"),
};

/** Administration des versions communes (B7-1) : le serveur contrôle le rôle, l'état et le motif de chaque geste. */
export const apiAdministration = {
  couches: () => appeler<{ total: number; versions: import("./administration-versions-ops").VersionCoucheRecue[] }>("/admin/versions"),
  reliefs: () => appeler<{ total: number; reliefs: import("./administration-versions-ops").ReliefRecu[] }>("/terrain/administration/versions"),
  agirVersion: (famille: "couche" | "relief", id: string, geste: "publier" | "retirer", motif: string) =>
    envoyer<unknown>(`${famille === "couche" ? "/admin" : "/terrain"}/versions/${encodeURIComponent(id)}/${geste}`, "POST", { motif }),
  /** SRC-173 : relier une couche publiée à un relief publié, ou retirer ce lien. */
  relierRelief: (id: string, terrainVersionId: string, motif: string) =>
    envoyer<{ remplace: string | null }>(`/admin/versions/${encodeURIComponent(id)}/relief`, "PUT", { terrainVersionId, motif }),
  delierRelief: (id: string, motif: string) => envoyer<unknown>(`/admin/versions/${encodeURIComponent(id)}/relief`, "DELETE", { motif }),
  copie: () => appeler<import("./administration-copie-ops").EtatCopieRecu>("/terrain/administration/copie"),
  roles: () => appeler<{ roles: import("./administration-roles-ops").AttributionRecue[] }>("/admin/roles"),
  /** Compte désigné par son adresse exacte ; aucune recherche de compte n'existe. */
  donnerRole: (email: string, role: string, motif: string) => envoyer<{ resultat: "donne" | "deja" }>("/admin/roles", "POST", { email, role, motif }),
  sources: () => appeler<{ sources: import("./administration-sources-ops").SourceAdministreeRecue[]; fiches: import("./administration-sources-ops").FicheActivableRecue[] }>("/admin/sources"),
  activerSource: (id: string, corps: { cible: { type: string; fiche: string }; couverturePreuve: string; qualitePreuve: string | null; motif: string }) =>
    envoyer<unknown>(`/registre-sources/${encodeURIComponent(id)}/activation`, "POST", corps),
  couperSource: (id: string, motif: string) => envoyer<unknown>(`/registre-sources/${encodeURIComponent(id)}/activation`, "DELETE", { motif }),
  retirerRole: (userId: string, role: string, motif: string) => envoyer<unknown>(`/admin/roles/${encodeURIComponent(userId)}/${encodeURIComponent(role)}`, "DELETE", { motif }),
};

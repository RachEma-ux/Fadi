/**
 * Page GeoData (`/geodata`, 9ᵉ module, ADR-GEODATA-01/02) : la carte EST la page d'entrée — aucun tableau de bord, aucun
 * sélecteur de projet. Organisation inspirée de Kharita (recherche, Catalogue / Couches / Légende, fonds, fiche, table),
 * identité de Fadi. Le bandeau général de Fadi reste au-dessus ; aucune navigation de projet ici.
 *
 * Moteur MapLibre chargé à la demande ; sans WebGL (ou contexte perdu), la recherche, la table, les fiches, les cartes et
 * les études restent utilisables (GEO 11). Enregistrement explicite avec révision attendue ; conflit → recharger ou
 * enregistrer sa version comme copie (GEO 13). Téléphone : un seul panneau ouvert à la fois (GEO 12).
 *
 * Disposition (comme Kharita) : la carte occupe tout l'espace ; barre d'outils verticale à gauche ; bouton « Données »
 * qui ouvre en surimpression le catalogue rangé par catégorie (Catalogue / Couches / Légende) ; menu hamburger en haut à
 * droite (Données, Mes cartes, Études, Importer, Exporter).
 */
import { MESSAGES_EXPORT_CARTE as messagesExport } from "./panneaux/export-carte/messages";
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type ComponentProps, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { canonique, cheminOnglet, ongletDeChemin, ONGLETS_GEODATA, type OngletGeoData, type PaysTerritorial, type CleIndicateur, cleIndicateur, indicateurPourCle, unionIndicateurs, niveauxDeSelection, niveauxDuPoint, rangPourClics, ancetresDe, DELAI_CLICS_MS, combinerFiltres, COMPOSITION_INITIALE, couleurCategorie, filtresNiveaux, type CoucheNiveau, type EtapeNiveau, type Parents, type RangAdministratif, lireValeur, valeursEtiquettes, lireAdresseVue, ecrireAdresseVue, sansPosition, type Camera, type EtatAdresse, syntheseCouche, fondBascule, regrouperCatalogue, type Composition, type FiltreCouche, type StyleCouche, type ValeurIndicateur, type EntreeLegende, legendeLue, type LegendeLue, type ClassificationLue, assemblerLectureSite, constituerReferenceSite, type Reponse, contoursPerimetres, geojsonSite, accord } from "@parcours/geodata-model";
import { calculs } from "./calculs";
import { api, ErreurGeoData, type DecoupageRecu, type IndicateurRecu, type CarteRecue, type RangementRecu, type Fond, type CoucheRecue, type EspaceRecu, type FicheRecue, type ResultatRecherche, type ExportRecu } from "./client";
import { colorationIndicateur, basculerTheme, etatTheme, sansColorationThematique, ajouterCouche, basculerRegroupement, basculerTousRegroupements, regroupementsTousActifs, basculerEtiquettes, basculerToutesEtiquettes, basculerVisibilite, etiquettesToutesAffichees, definirFiltre, definirOpacite, definirStyle, deplacerCouche, etatDepuis, LIBELLES_ENREGISTREMENT, retirerCouche, type Categorie, type EtatEnregistrement, appliquerStyleGarde, definirDessin } from "./composition-ops";
import { webglDisponible, type AffichageTerrain, type EtatCouche, type MoteurCarte, type ObjetDesigne, type OutilCarte } from "./carte/moteur";
import { FicheValeur, LegendeIndicateur, PanneauCatalogue, PanneauCouches, PanneauLegende, TableAttributs } from "./panneaux/consultation";
import { ChevronPli } from "./panneaux/ChevronPli";
import { LegendeOsm, RubriqueContexteOsm } from "./panneaux/ContexteOsm";
import { apresEchecOsm, batiEnVolume, constatOsm, delaiReprise, doitLire, ROLES_OSM, rolesOsmPresents, signesOsm, ETAT_OSM_INITIAL, polygonesNonEvalues, type EtatCoucheOsm } from "./contexte-osm-ops";
import { apiOsm } from "./client";
import { type ReglageClasses, blocAnonymise, COUCHES_OSM, type CoucheOsm } from "@parcours/geodata-model";
import { Etudes, Export, Import, MesCartes, mesureDuTrace, mesureTerminee } from "./panneaux/travail";
import { surveillerCadenceGlobe } from "./etat/cadence-globe";
import { verdictImageValable } from "./etat/qualification-sorties";
import { reprendreCadrage } from "./etat/vues-enregistrees";
import { type VueCouche, cleLectureVue, couchesARelire, vuesAvecReponse, vuesEnLecture } from "./synthese-vue-ops";
import { legendesEffectives } from "./etat/legende-effective";
import { ColorgramPanel, LIBELLES_ROLES_COLORGRAM } from "./panneaux/colorgram/Colorgram";
import { colorgramExporte } from "./panneaux/colorgram/colorgram-hote";
import { useColorgram, type HoteColorgram } from "./panneaux/colorgram/useColorgram";
import type { PaletteV1 } from "@parcours/geodata-model";
import { couleursPeintes2D, renduColorgram2D, renduColorgram3D, rolesIndisponibles2D, type Role, type RolesPresents2D } from "@parcours/geodata-model";
import { BarreOutilsCarte } from "./panneaux/BarreOutilsCarte";
import { BarreRecherche, type ChoixFond } from "./panneaux/BarreRecherche";
import { PanneauCollection, useCollection, type ModeCollection } from "./panneaux/collection";
import { BarreTerritoriale } from "./panneaux/BarreTerritoriale";
import { AVIS_IMPRESSION_BLOQUEE, FicheObjet, imprimerFiche, refusImpressionFiche } from "./panneaux/FicheTerritoriale";
import { GestionDonnees, rangementDepuis } from "./panneaux/donnees";
import { MiseADisposition, type BrouillonJeu, type LegendeBornage } from "./panneaux/MiseADisposition";
import { AdministrationRoles } from "./panneaux/AdministrationRoles";
import { AdministrationCopie } from "./panneaux/AdministrationCopie";
import { AdministrationSources } from "./panneaux/AdministrationSources";
import { AdministrationVersions } from "./panneaux/AdministrationVersions";
import { EmpriseCouverte } from "./panneaux/EmpriseCouverte";
import { GabaritsContexte } from "./panneaux/GabaritsContexte";
import { TableauDeBord, type ZoneCarte } from "./panneaux/TableauDeBord";
import { SourcePanel, type PresentationCarteSource } from "./panneaux/SourcePanel";
import type { LigneTracee } from "./panneaux/source/ModeProfil";
import { compositionModeCarte } from "./panneaux/source/ModeCarte";
import { contexte as textesContexte } from "./panneaux/source/messages";
import { ContexteTerritorial } from "./panneaux/source/ContexteTerritorial";
import { empriseValide, siteConfirme } from "./panneaux/source/contexte-territorial";
import type { SitePriveRecu, UniteTerritorialeRecue } from "./client";
import { SyntheseVue, type LigneSynthese } from "./panneaux/SyntheseVue";
import { PastillesThemes, type PastilleTheme } from "./panneaux/PastillesThemes";
import { BoutonSites, siteDeLAdresse } from "./panneaux/BoutonSites";
import { BarreBas } from "./panneaux/BarreBas";
import { AVIS_DOSSIER_BLOQUE, dossierPret, imprimerDossier } from "./panneaux/DossierCollection";
import { PoigneeFeuille } from "./panneaux/PoigneeFeuille";
import { PARTS_FEUILLE, type CranFeuille } from "./etat/feuille-ops";
import { droitsRelief, versionsParCouche } from "./versions-lues";
import { LIBELLE_EMPLACEMENTS, PanneauEmplacements } from "./panneaux/Emplacements";
import { LIBELLE_SITE_PRIVE, PanneauSitePrive, type AffichageSitePrive } from "./panneaux/SitePrive";
import { cadrageInitialRenonce, empriseAjoutCouche, empriseCadrageInitial, hauteurMasquee, ZOOM_CADRAGE_SITE, type VueInitiale } from "./site-prive-ops";
import { ChampCarte, useChampCarte } from "./panneaux/ChampCarte";
import { LIBELLE_CHAMPS, PanneauChamps } from "./panneaux/Champs";
import type { AffichageChamp } from "./champs-ops";
import { legendeAltitude } from "./panneaux/BandesAltitude";
import { PoseCarte } from "./panneaux/PoseCarte";
import { BoutonTerrain, PanneauTerrain, useTerrain } from "./panneaux/Terrain";
import { ConsigneAccueil } from "./panneaux/ConsigneAccueil";
import { commandeDeTouche, type CommandeClavier } from "./raccourcis";
import { useOutilsZones } from "./etat/useOutilsZones";
import { useSelectionFiche } from "./etat/useSelectionFiche";
import { definirClassement, pasDesPresentes, retenirPas, type PasClassement } from "./classement-ops";
import { decisionPremierClic } from "./etat/selection-ops";
import { outilQuiEnregistre, outilTerrain, voletDeOutil, zoneARetablir } from "./etat/outils-ops";
import type { DemandeDecoupage } from "./panneaux/DecoupageZone";
import type { TamponCarte } from "./etat/selection-mesures";
import { sectionDeAdresse, type SectionEtudes } from "./etat/sections-etudes";
import { focaliserSaisie } from "./panneaux/SaisieCoordonnees";
import { VoletSite, type EtatSite } from "./panneaux/VoletSite";
import type { TraceSaisi } from "./etat/outils-ops";
import { usePanneaux } from "./etat/usePanneaux";
import { AideRaccourcis } from "./panneaux/AideRaccourcis";
import { changementDePageEnAttente, garderVuePage, lireVuePage, numeroPageCourante, pageGardee } from "./vue-session";
import { CopierAdresse } from "./panneaux/CopierAdresse";
import { basculerOnglet, basculerVolet, carteSeule, cibleEchap, ouvrirOnglet as ouvrirOngletPur, type EtatPanneaux, type OngletPanneau, type VoletPage } from "./etat/panneaux-ops";
import { etatInitial, generationMoteur, messageMoteur, noterRefus, oublierAvis, transitionMoteur, type AvisCouches } from "./carte/etat-moteur";
import { carteVide, consigneVisible, niveauAccueil } from "./etat/accueil-ops";
import { chargerFondsNavigateur, fondNeuf, fondsServeurAbsolus, lireFondsNavigateur, sansCleNonServis } from "./fonds-navigateur";
import { langueNombres } from "./nombres-affiches";
import { cadrerPng, composerPng, ouvrirFenetreImpression, taillePng, telecharger } from "./export-png";
import { ajouterLignesImages } from "./lignes-images";
import type { CadreImage, TailleImage } from "./taille-image";
import type { ChoixExport, ExportFait, PreparationExport } from "./panneaux/ExportCarte";
import { useUnSeulEnvoi } from "../../lib/use-saisie-gardee";
import type { DiagrammeOuvert } from "./etat/diagramme-adresse";
// Styles du diagramme lus avant ceux de la page : l'éditeur, chargé à son ouverture (PRJ-286), garde l'ordre des règles.
import "./panneaux/diagramme-etude.css";
import "./geodata.css";

type Onglet = OngletPanneau;
type Volet = VoletPage;

const CLE_DERNIERE_CARTE = "geodata.derniere-carte";
const lireLocal = (k: string) => { try { return window.localStorage.getItem(k); } catch { return null; } };
const ecrireLocal = (k: string, v: string | null) => { try { if (v === null) window.localStorage.removeItem(k); else window.localStorage.setItem(k, v); } catch { /* stockage indisponible : simple confort perdu */ } };
/** Rayon de lecture des équipements de l'analyse de site (P13), le défaut de la proximité (D-GD-49). */
const RAYON_SITE_M = 500;
const ZONES_VIDES = { type: "FeatureCollection" as const, features: [] };
const AVIS_EXPORT_SOURCE = "Revenez à l’onglet Cartes pour exporter ou imprimer : la vue Source n’est pas la vue enregistrée de la carte.";
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const estTelephone = () => typeof window !== "undefined" && window.matchMedia("(max-width: 700px)").matches;
const empriseDe = (coords: number[][][] | undefined): [number, number, number, number] | null => {
  const ps = coords?.[0];
  if (!ps?.length) return null;
  const xs = ps.map((p) => p[0]!), ys = ps.map((p) => p[1]!);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
function empriseGeometrie(g: { type: string; coordinates: unknown }): [number, number, number, number] | null {
  const pts: number[][] = [];
  const parcourir = (x: unknown) => { if (Array.isArray(x) && typeof x[0] === "number") pts.push(x as number[]); else if (Array.isArray(x)) x.forEach(parcourir); };
  parcourir(g.coordinates);
  if (!pts.length) return null;
  const xs = pts.map((p) => p[0]!), ys = pts.map((p) => p[1]!);
  return [Math.min(...xs) - 0.001, Math.min(...ys) - 0.001, Math.max(...xs) + 0.001, Math.max(...ys) + 0.001];
}

/** Recherche par coordonnées : assez près pour voir une parcelle (F9-011) ; une carte déjà plus proche ne recule pas. */
const ZOOM_POINT = 17;

const ID_COLORGRAM = "gd-colorgram";

/** Affichage du terrain quand le panneau Terrain n'a rien ouvert : aucun relief dessiné, seule la ligne du profil de Source. */
const TERRAIN_SANS_RELIEF: AffichageTerrain = {
  versionId: null, altitude: { visible: false, opacite: 1, plage: null }, pente: { visible: false, opacite: 1 }, orientation: { visible: false, opacite: 1, penteMin: null },
  ombrage: { visible: false, opacite: 1 }, courbes: { visible: false, equidistance: null }, couvertures: null, repere: null, profil: null, attribution: null,
};

/** Codes de filtre qu'une demande peut porter : au-delà, la feuille est refusée avant l'envoi. */
const CODES_FEUILLE_MAX = 10_000;
export function PageGeoData({ colorgram: colorgramInjecte, partage }: {
  /** Hôte injecté (tests) ; sinon le panneau est branché sur la persistance CG-C (`useColorgram`, lot CG-B). */
  colorgram?: HoteColorgram;
  /** Contenu du volet « Partager » pour un contenu enregistré, fourni par l'application : GeoData ne sait pas avec qui. */
  partage?: (contenu: { readonly genre: "carte" | "jeu" | "collection"; readonly id: string; readonly nom: string }) => ReactNode;
} = {}) {
  const [colorgramOuvert, setColorgramOuvert] = useState(false);
  const roueColorgram = useRef<HTMLButtonElement>(null);
  const originePalette = useRef<string | null>(null);
  function fermerColorgram() {
    setColorgramOuvert(false);
    const id = originePalette.current;
    originePalette.current = null;
    if (id) montrerCouche(id, "palette");
    else roueColorgram.current?.focus();
  }
  const racine = useRef<HTMLDivElement>(null);
  // Onglets de GeoData (D-GD-37) : une adresse par onglet (/geodata, /geodata/chiffres-cles…) ; la carte reste montée
  // derrière les autres onglets : couches, sélection, indicateur actif et zoom sont conservés au retour.
  const ongletPage: OngletGeoData = ongletDeChemin(useLocation().pathname);
  // Panneaux, volets, menus et annonces (P4 : domaine extrait dans `etat/usePanneaux.ts`, comportement inchangé).
  const {
    bordVisite, onglet, setOnglet, panneauOuvert, setPanneauOuvert, consigneEcartee, setConsigneEcartee, volet, setVolet,
    panneauMini, setPanneauMini, placementOutils, setPlacementOutils, annonce, setAnnonce, menuOuvert, setMenuOuvert,
    menuCartes, setMenuCartes, pastillesOuvertes, setPastillesOuvertes, aideRaccourcis, setAideRaccourcis,
  } = usePanneaux(ongletPage === "cartes");
  // T12-3 r1 : légende du bornage du jeu de contexte en préparation (onglet « Mettre à disposition »).
  const [legendeBornage, setLegendeBornage] = useState<LegendeBornage | null>(null);
  // Écran de « Administration GeoData » ouvert depuis ☰, un seul à la fois : gabarits (T12-4), versions (B7-1), rôles (B7-2), sources (B7-3), emprise (LIV-004).
  const [administration, setAdministration] = useState<"gabarits" | "versions" | "roles" | "sources" | "copie" | "emprise" | null>(null);
  const conteneurCarte = useRef<HTMLDivElement>(null);
  const moteur = useRef<MoteurCarte | null>(null);
  // Composition courante lue par le moteur à sa création (chargé de façon asynchrone, après une éventuelle réouverture).
  const compositionCourante = useRef<Composition>(COMPOSITION_INITIALE);
  /** Caméra demandée avant que le moteur existe ; il naît avec elle, même si la page n'a pas encore été rendue. */
  const cameraAttendue = useRef<Camera | null>(null);
  const [hauteurHaut, setHauteurHaut] = useState(62);
  const [espace, setEspace] = useState<EspaceRecu | null>(null);
  // Analyse de site (P13) : dernière lecture du volet « Site ».
  const [site, setSite] = useState<EtatSite | null>(null);
  const [erreurEspace, setErreurEspace] = useState<string | null>(null);
  const [catalogue, setCatalogue] = useState<CoucheRecue[] | null>(null);
  const [erreurCatalogue, setErreurCatalogue] = useState<string | null>(null);
  const [couchesConnues, setCouchesConnues] = useState<Map<string, CoucheRecue>>(new Map());
  // Indicateur actif du catalogue (D-GD-31) : une clé commune à toutes les couches qui le portent ; couches où il est masqué.
  const [indicateurActif, setIndicateurActif] = useState<CleIndicateur | null>(null);
  const [indicateursMasques, setIndicateursMasques] = useState<ReadonlySet<string>>(new Set());
  /** Couches dont la coloration selon l'indicateur actif est coupée (D-GD-55 ; cochée par défaut). */
  const [colorationsCoupees, setColorationsCoupees] = useState<ReadonlySet<string>>(new Set());
  const [composition, setComposition] = useState<Composition>(COMPOSITION_INITIALE);
  const [carte, setCarte] = useState<CarteRecue | null>(null);
  // Colorgram branché (CG-B, #692) : brouillon, palettes privées, favoris et style de la carte sous révision.
  const localeEnregistreeSous = useRef<string | null>(null);
  const colorgramHote = useColorgram({
    carte, ouvert: colorgramOuvert, localeEnregistreeSous,
    onCarte: useCallback((c) => setCarte((x) => (x && x.id === c.id ? { ...c, composition: sansColorationThematique(c.composition) } : x)), []),
  });
  const colorgram = colorgramInjecte ?? colorgramHote;
  const copieConflit = useUnSeulEnvoi("geodata.copie-conflit");
  const [etatForce, setEtatForce] = useState<EtatEnregistrement | null>(null);
  const [valeurs, setValeurs] = useState<Map<string, Map<string, ValeurIndicateur>>>(new Map());
  const [filtres, setFiltres] = useState<Map<string, string[]>>(new Map());
  /** Images d'un dossier de collection en cours (X-427) : chaque carte se montre telle qu'elle est enregistrée. */
  const [priseImages, setPriseImages] = useState(false);
  const [categories, setCategories] = useState<Map<string, Categorie[]>>(new Map());
  // Sélection, fiche, valeur au point et table (P11 : domaine D4 extrait, `etat/useSelectionFiche.ts`).
  const { valeurPoint, setValeurPoint, selection, setSelection, entite, setEntite, entiteContour, setEntiteContour, fiche, setFiche,
    ficheEtat, setFicheEtat, coucheTable, setCoucheTable } = useSelectionFiche();
  // Catalogue fermé à chaque ouverture de la page (P1, décision D1 de la feuille de route) : la carte d'arrivée reste
  // dégagée ; le bouton « Données » ou la consigne l'ouvrent.
  // Consigne d'arrivée écartée pour la session : première fiche, premier outil, première recherche ou fermeture (P1).
  // Outils, tracé et zones d'étude (P6 : domaine D6 extrait, `etat/useOutilsZones.ts`).
  const { outil, setOutil, trace, setTrace, tracePret, setTracePret, zones, zonesLues, zonesLimite, zonesEchec, zoneFiltre, setZoneFiltre, derniereZone,
    codesZone, setCodesZone, analysesIds, chargerZones, zoneActive } = useOutilsZones();
  // GEO-479 : jeu de contexte en préparation pendant le dessin de sa zone ; au téléphone, le panneau se rouvre à la zone enregistrée.
  const brouillonJeu = useRef<BrouillonJeu | null>(null);
  // Terrain haute résolution (TER-05) : état gardé par la page, les couches restent affichées panneau fermé.
  const terrain = useTerrain(() => moteur.current?.emprise() ?? null);
  const terrainRef = useRef(terrain);
  // Site de projet (SU-3) : garde de confidentialité (un site privé actif), site montré sur la carte, dessin du contour.
  const [siteSource, setSiteSource] = useState<SitePriveRecu | null>(null);
  // Premier affichage de la Carte avec un site privé actif (T10) : cadrage unique sur son emprise.
  const [cranFeuille, setCranFeuille] = useState<CranFeuille>("moitie");
  const [copieAdresse, setCopieAdresse] = useState(false);
  const [vueInitiale, setVueInitiale] = useState<VueInitiale>("attente");
  // Un site demandé par l'adresse décide de la vue : le site privé actif ne la reprend pas ensuite.
  const cadrageInitialFait = useRef(siteDeLAdresse() !== null);
  // X-263 : un geste de la personne sur la carte (déplacer, zoomer, tourner) garde sa vue contre tout cadrage automatique.
  const deplaceeParPersonne = useRef(false);
  /**
   * Déplacement demandé par la personne (résultat de recherche, position, « Centrer », niveau territorial, vue reprise) :
   * fait par programme, sans événement d'origine, il garde la vue choisie comme un geste à la souris.
   */
  const allerParPersonne = useCallback((cible: Parameters<MoteurCarte["allerA"]>[0]) => { deplaceeParPersonne.current = true; moteur.current?.allerA(cible); }, []);
  const lectureSite = useRef(0);
  const [siteCadre, setSiteCadre] = useState<SitePriveRecu | null>(null);
  const [apercuPrive, setApercuPrive] = useState(false);
  const [sitePriveActif, setSitePriveActif] = useState(false);
  const [affichageSitePrive, setAffichageSitePrive] = useState<AffichageSitePrive | null>(null);
  const [dessinSite, setDessinSite] = useState(false);
  const [tampon, setTampon] = useState<TamponCarte | null>(null);
  /** A04 : zone en cours de saisie, montrée comme le tampon et avant lui. */
  const [apercuZone, setApercuZone] = useState<Parameters<NonNullable<ComponentProps<typeof Etudes>["onApercuZone"]>>[0]>(null);
  const [traceSite, setTraceSite] = useState<[number, number][] | null>(null);
  const dessinSiteRef = useRef(false);
  dessinSiteRef.current = dessinSite;
  const finirTraceRef = useRef<(o: OutilCarte, s: readonly [number, number][], provenance: "dessin" | "coordonnees") => void>(() => undefined);
  terrainRef.current = terrain;
  // État du moteur (P2) : chargement, prêt, sans WebGL, échec de démarrage, contexte perdu — jamais une tuile refusée.
  const [etatMoteur, envoyerMoteur] = useReducer(transitionMoteur, undefined, () => etatInitial(webglDisponible()));
  const webgl = etatMoteur.cas !== "sans-webgl";
  /** Message de l'alerte de la carte ; null = carte disponible (prête ou en chargement), outils et raccourcis actifs. */
  const erreurCarte = messageMoteur(etatMoteur);
  /** Change à la création du moteur et à la restauration du contexte : les effets qui posent l'état sur la carte en dépendent. */
  const generation = generationMoteur(etatMoteur);
  // Couches dont les tuiles sont refusées (P2) : avis non bloquant par couche.
  const [avisCouches, setAvisCouches] = useState<AvisCouches>(new Map());
  const [recherche, setRecherche] = useState("");
  const [resultats, setResultats] = useState<ResultatRecherche[] | null>(null);
  const [avisRecherche, setAvisRecherche] = useState<string | null>(null);
  // Recherche de la carte : barre flottante ouverte par la loupe de sa mini-barre (Alt+R) ; le texte saisi est gardé fermé.
  // Panneaux de la mini-barre (D-GD-38) : recherche (loupe), fil de navigation administrative (≡) et fonds — un seul
  // ouvert à la fois ; en ouvrir un referme l'autre sans perdre son état (texte de recherche, fil à jour). État de la page :
  // conservé quand on change d'onglet (la carte reste montée).
  const rechercheOuverte = panneauMini === "recherche";
  const basculerPanneauMini = (q: "recherche" | "navigation" | "fonds", ouvert: boolean) => setPanneauMini((a) => (ouvert ? q : a === q ? null : a));
  const basculerRecherche = (ouverte: boolean) => { basculerPanneauMini("recherche", ouverte); if (!ouverte) { setResultats(null); setAvisRecherche(null); } };
  // Menu ☰ : rubrique « Cartes » dépliée (Mes cartes, Collection, Fournisseurs) ; panneau Collection et son mode ;
  // « Enregistrer sous » de Mes cartes (D-GD-36).
  const [modeCollection, setModeCollection] = useState<ModeCollection>("ouverte");
  const [enregistrerSousCarte, setEnregistrerSousCarte] = useState(false);
  const collection = useCollection();
  // Menu ☰ borné à l'écran : sa hauteur maximale suit la place restante sous son haut (téléphone, rubrique dépliée).
  const listeMenu = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    const m = listeMenu.current;
    if (m) m.style.maxHeight = `${Math.max(160, window.innerHeight - m.getBoundingClientRect().top - 8)}px`;
  }, [menuOuvert, menuCartes]);
  const [rangement, setRangement] = useState<RangementRecu | null>(null);
  // Fonds des fournisseurs réglés dans Paramètres (D-GD-15), relus au retour sur la page ou après un réglage d'un autre onglet.
  // LIV-018 : clé MapTiler remise par l'accès contrôlé (plateforme d'abord, clé personnelle en repli), jamais lue ici.
  const [fondsNav, setFondsNav] = useState(() => lireFondsNavigateur());
  const fondsNavRef = useRef(fondsNav);
  fondsNavRef.current = fondsNav;
  // Première lecture des fonds : une nouvelle carte l'attend (comme les fonds de la plateforme) pour garder son fond par défaut.
  const premiersFondsNav = useRef<Promise<unknown> | null>(null);
  // Dernière clé remise à cette page (mémoire seulement) : gardée si l'identité ne peut pas être vérifiée un instant.
  const cleFondRef = useRef("");
  const [avisFond, setAvisFond] = useState<string | null>(null);
  useEffect(() => {
    let lecture = 0;
    const relire = () => {
      const n = ++lecture;
      const p = chargerFondsNavigateur(cleFondRef.current).then(({ fonds: f, cle }) => { if (n === lecture) { cleFondRef.current = cle; fondsNavRef.current = f; setFondsNav(f); } }, () => {});
      premiersFondsNav.current ??= p;
    };
    relire();
    window.addEventListener("storage", relire);
    window.addEventListener("focus", relire);
    return () => { lecture++; window.removeEventListener("storage", relire); window.removeEventListener("focus", relire); };
  }, []);
  /** Composition d'une nouvelle carte : fond du fournisseur par défaut quand il est utilisable, sinon fond neutre. */
  // T11-4 : le fond par défaut servi par Fadi passe avant la clé personnelle (lu par référence : l'espace arrive après).
  const fondsServeurRef = useRef<readonly Fond[]>([]);
  fondsServeurRef.current = espace?.fonds ?? [];
  const compositionNeuve = (camera = COMPOSITION_INITIALE.camera): Composition => ({ ...COMPOSITION_INITIALE, camera, fond: fondNeuf(fondsNavRef.current, fondsServeurRef.current) ?? COMPOSITION_INITIALE.fond });
  const [erreurRangement, setErreurRangement] = useState<string | null>(null);
  // Chemin dans le découpage territorial lu en base (lot H) : pays → niveau 1 → … (aucun référentiel dans le code).
  const [chemin, setChemin] = useState<EtapeNiveau[]>([]);
  // Découpage territorial en base (lot H, D-GD-28) : pays chargés, pays courant (confort local), contour de l'unité choisie.
  const [paysListe, setPaysListe] = useState<PaysTerritorial[] | null>(null);
  const [erreurTerritoires, setErreurTerritoires] = useState<string | null>(null);
  const [paysCourant, setPaysCourant] = useState<string | null>(null);
  // Découpage administratif du pays courant (D-GD-42) : niveaux et liens parent → enfant lus en base, jamais dans le code.
  const [decoupageRecu, setDecoupageRecu] = useState<DecoupageRecu | null>(null);
  useEffect(() => {
    if (!paysCourant) return;
    let vivant = true;
    api.decoupage(paysCourant).then((d) => { if (vivant) setDecoupageRecu(d); }).catch(() => { if (vivant) setDecoupageRecu(null); });
    return () => { vivant = false; };
  }, [paysCourant]);
  const decoupage = useMemo(() => {
    const niveaux = decoupageRecu?.niveaux ?? [];
    const rangDuNiveau = new Map(niveaux.map((n) => [n.code, n.rang]));
    const entites = decoupageRecu?.entites ?? [];
    const enfants = new Map<string, string[]>();
    for (const e of entites) if (e.parent) (enfants.get(e.parent) ?? enfants.set(e.parent, []).get(e.parent)!).push(e.code);
    return { niveaux, parents: new Map(entites.map((e) => [e.code, e.parent])) as Parents, rang: new Map(entites.map((e) => [e.code, rangDuNiveau.get(e.niveau) ?? 0])), enfants };
  }, [decoupageRecu]);
  const [contourTerritoire, setContourTerritoire] = useState<UniteTerritorialeRecue | null>(null);
  const [unitesNiveaux, setUnitesNiveaux] = useState<Map<string, { code: string; nom: string | null }[]>>(new Map());
  const [pleinEcran, setPleinEcran] = useState(false);
  // Mini-carte de situation (lot G) : confort mémorisé dans ce navigateur seulement.
  const [miniCarte, setMiniCarte] = useState(() => lireLocal("geodata.mini-carte") === "1");
  // Synthèse de la vue (D-GD-40) : ouverte ou fermée, mémorisée dans ce navigateur ; objets lus en base par couche.
  const [syntheseOuverte, setSyntheseOuverte] = useState(() => lireLocal("geodata.synthese") === "1");
  // Emprise changée sans changement de caméra (carte prête, redimensionnement) : relance la lecture de la vue.
  const [versionEmprise, setVersionEmprise] = useState(0);
  // GEO-OSM : contexte OpenStreetMap lu à l'emprise (voirie, bâti, végétation et eau), par bloc de 3 × 3 mailles.
  const [osm, setOsm] = useState<Readonly<Record<CoucheOsm, EtatCoucheOsm>>>({ voirie: ETAT_OSM_INITIAL, bati: ETAT_OSM_INITIAL, vegetation: ETAT_OSM_INITIAL, eau: ETAT_OSM_INITIAL });
  /** E34 : vue 3D de la carte (affichage seulement, jamais enregistrée avec la carte). */
  const [vue3D, setVue3D] = useState(false);
  const batiVolume = useMemo(() => batiEnVolume(osm.bati.active ? osm.bati.lecture?.objets ?? null : null), [osm.bati]);
  // État d'affichage de chaque couche visible (P3-4) : chargement, aucun objet dans la vue, ou affichée.
  const [etatsCouches, setEtatsCouches] = useState<ReadonlyMap<string, EtatCouche>>(new Map());
  const [nombresVus, setNombresVus] = useState<ReadonlyMap<string, number>>(new Map());
  // Pastilles de thème (D-GD-48) : bande repliable, état mémorisé dans ce navigateur (simple confort).
  const [vues, setVues] = useState<Map<string, VueCouche>>(new Map());
  const conteneurMini = useRef<HTMLDivElement>(null);

  // Plein écran de toute la page GeoData (carte, barre, panneaux) ; le canevas suit la nouvelle taille.
  useEffect(() => {
    const suivre = () => { setPleinEcran(document.fullscreenElement === racine.current); setTimeout(() => moteur.current?.redimensionner(), 50); };
    document.addEventListener("fullscreenchange", suivre);
    return () => document.removeEventListener("fullscreenchange", suivre);
  }, []);

  // Hauteur disponible sous le bandeau général de Fadi (pleine largeur, petites marges).
  useLayoutEffect(() => {
    const mesurer = () => { const t = racine.current?.getBoundingClientRect().top ?? 62; setHauteurHaut(Math.max(0, Math.round(t + window.scrollY))); };
    mesurer();
    window.addEventListener("resize", mesurer);
    return () => window.removeEventListener("resize", mesurer);
  }, []);

  const connaitre = useCallback((cs: CoucheRecue[]) => setCouchesConnues((m) => { const n = new Map(m); for (const c of cs) n.set(c.id, c); return n; }), []);
  const revisionCatalogue = useRef(0);
  const chargerCatalogue = useCallback(() => {
    const revision = ++revisionCatalogue.current;
    setErreurCatalogue(null);
    setCatalogue(null);
    api.catalogue().then((r) => {
      if (revision !== revisionCatalogue.current) return;
      setCatalogue(r.couches);
      connaitre(r.couches);
    }).catch((e) => { if (revision === revisionCatalogue.current) setErreurCatalogue(message(e)); });
  }, [connaitre]);
  const chargerRangement = useCallback(async () => {
    try { setRangement(await api.rangement()); setErreurRangement(null); } catch (e) { setErreurRangement(message(e)); }
  }, []);
  const rangementCatalogue = useMemo(() => rangementDepuis(rangement), [rangement]);
  // Thèmes des pastilles (D-GD-48) : catégories gérées du catalogue, couches d'objets ; sans les limites administratives.
  // Sans catégories lues en base (D-GD-29, BD-8.7) : aucune pastille, jamais de repli sur des catégories embarquées.
  const themes = useMemo(() => (rangementCatalogue ? regrouperCatalogue(catalogue ?? [], "vecteurs", new Set<string>(), rangementCatalogue) : [])
    .map((g) => ({ cle: g.categorie.cle, libelle: g.categorie.libelle, couches: g.couches.filter((c) => !c.niveauAdministratif) }))
    .filter((g) => g.couches.length > 0), [catalogue, rangementCatalogue]);

  const relireSite = useCallback(() => {
    const demande = ++lectureSite.current;
    setSiteSource(null);
    api.sites().then(r => {
      if (demande !== lectureSite.current) return;
      const actif = siteConfirme(r);
      setSitePriveActif(r.garde.actif);
      setSiteSource(actif);
      setAffichageSitePrive(actif ? { geometrie: actif.geometrie, perimetres: actif.perimetres } : null);
    }).catch(() => { if (demande === lectureSite.current) setAffichageSitePrive(null); });
  }, []);
  useEffect(() => {
    const espaceLu = api.espace().then((e) => { fondsServeurRef.current = e.fonds; setEspace(e); }, (e) => setErreurEspace(message(e)));
    // Site privé actif (SU-3) : montré sur la carte et signalé dès l'ouverture de la page.
    relireSite();
    chargerCatalogue();
    void chargerRangement();
    chargerZones();
    // Adresse d'une vue (D-GD-40) : elle prime sur la dernière carte ouverte dans ce navigateur. Sa caméra éventuelle quitte
    // aussitôt l'adresse pour la session de l'onglet (D-GD-61) ; sans caméra, la session rend celle de cette page.
    const adresse = lireVueArrivee();
    if (adresse) { setVueInitiale("adresse"); void ouvrirAdresse(adresse); }
    else {
      const derniere = lireLocal(CLE_DERNIERE_CARTE);
      // Le cadrage sur le site actif attend la caméra de la dernière carte, pour passer après elle.
      if (derniere) void ouvrirCarte(derniere, true).finally(() => setVueInitiale("libre"));
      // T11-4 : la nouvelle carte attend les fonds de la plateforme, qui passent avant la clé personnelle.
      else void Promise.all([espaceLu, premiersFondsNav.current]).then(() => {
        setComposition((c) => (c === COMPOSITION_INITIALE ? compositionNeuve() : c));
        setVueInitiale("libre");
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const valeursDe = useCallback(async (indicateurId: string): Promise<ValeurIndicateur[]> => {
    const connu = valeurs.get(indicateurId);
    if (connu) return [...connu.values()];
    const r = await api.valeurs(indicateurId);
    const m = new Map(r.valeurs.map((v) => [v.code, lireValeur(v.valeur, v.motifAbsence)]));
    setValeurs((x) => new Map(x).set(indicateurId, m));
    return [...m.values()];
  }, [valeurs]);

  // Indicateur actif (D-GD-31, D-GD-32) : sur chaque couche chargée, l'indicateur qui porte la clé active (null si elle ne le porte pas).
  const indicateursParCouche = useMemo(() => {
    const m = new Map<string, IndicateurRecu>();
    if (!indicateurActif || priseImages) return m;
    for (const k of composition.couches) {
      const c = couchesConnues.get(k.coucheId) ?? catalogue?.find((x) => x.id === k.coucheId);
      const i = c ? indicateurPourCle(c.indicateurs, indicateurActif) : null;
      if (i) m.set(k.coucheId, i);
    }
    return m;
  }, [composition, indicateurActif, couchesConnues, catalogue, priseImages]);
  // Valeurs de l'indicateur actif (chargées une fois par indicateur, mémorisées par identifiant : une réponse tardive ne nuit pas).
  useEffect(() => {
    for (const i of indicateursParCouche.values()) if (!valeurs.has(i.id)) void valeursDe(i.id).catch(() => undefined);
  }, [indicateursParCouche, valeurs, valeursDe]);
  // Une couleur par entité : rangs de couleur de chaque couche concernée (chargés une fois par couche, contenu figé).
  useEffect(() => {
    for (const k of composition.couches) {
      if (k.style.mode !== "categories" || categories.has(k.coucheId)) continue;
      const id = k.coucheId;
      api.categories(id).then((r) => setCategories((m) => new Map(m).set(id, r.categories))).catch(() => undefined);
    }
  }, [composition, categories]);
  const couleursCategories = useMemo(() => new Map([...categories].map(([id, cs]) => [id, new Map(cs.map((c) => [c.code, couleurCategorie(c.rang)]))])), [categories]);
  // Filtres : codes retenus par couche (filtre appliqué à la carte comme à la table).
  useEffect(() => {
    for (const k of composition.couches) {
      if (!k.filtre) { if (filtres.has(k.coucheId)) setFiltres((f) => { const n = new Map(f); n.delete(k.coucheId); return n; }); continue; }
      api.codesFiltres(k.coucheId, k.filtre).then((r) => setFiltres((f) => new Map(f).set(k.coucheId, r.codes))).catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(composition.couches.map((k) => [k.coucheId, k.filtre]))]);
  // Métadonnées des couches d'une carte ouverte qui ne seraient plus au catalogue (retirées : référence conservée).
  useEffect(() => {
    for (const k of composition.couches) if (!couchesConnues.has(k.coucheId) && carte?.disponibilite[k.coucheId]?.etat === "disponible") api.couche(k.coucheId).then((c) => connaitre([c])).catch(() => undefined);
  }, [composition, couchesConnues, carte, connaitre]);

  const fondsDisponibles = useMemo<Fond[]>(() => [...fondsServeurAbsolus(espace?.fonds ?? [], window.location.origin), ...fondsNav.fonds.map((f) => ({ ...f, tuiles: [...f.tuiles] }))], [espace, fondsNav]);
  const fondTrouve = fondsDisponibles.find((f) => f.id === composition.fond);
  const fond = useMemo(() => fondTrouve ?? espace?.fonds[0] ?? { id: "neutre", libelle: "Fond neutre", type: "neutre" as const, tuiles: null, attribution: "", export: true, zoomMax: null }, [fondTrouve, espace]);
  // Colorgram CG-E : le style appliqué peint les calques natifs de la carte ; les rôles sans rendu sont dits au panneau.
  const fondColorgram = fond.type === "raster" ? "image" : "neutre";
  /** GWS-557 : palette, fond et zone du dernier rendu, relus par l'export après ses attentes. */
  const colorgramExportRef = useRef<{ applique: PaletteV1; fond: "neutre" | "image"; presents: RolesPresents2D } | null>(null);
  const sessionColorgram = colorgram?.session;
  /** Rôles dont la carte montre au moins un objet : seuls ceux-là sont peints, légendés et dits appliqués. */
  const zoneAffichee = !!zoneActive;
  const rolesPresents = useMemo<RolesPresents2D>(() => new Set<Role>([...(zoneAffichee ? ["studyBoundary" as const] : []), ...rolesOsmPresents(osm)]), [zoneAffichee, osm]);
  /** Carte à plat et volumes 3D lisent le même style appliqué ; la légende reprend les couleurs réellement peintes. */
  const peinturesColorgram = useMemo(() => {
    if (!sessionColorgram) return [];
    const applique = sessionColorgram.applied as PaletteV1;
    const volumes = renduColorgram3D(applique, { groupes: { buildings: vue3D && batiVolume.volumes > 0 ? ["gd-osm-bati-3d"] : [] } }).materiaux;
    return [...renduColorgram2D(applique, fondColorgram, rolesPresents).peintures, ...volumes.map((m) => ({ calque: m.groupe, propriete: "fill-extrusion-color", valeur: m.couleur }))];
  }, [sessionColorgram, fondColorgram, rolesPresents, vue3D, batiVolume.volumes]);
  const couleursLegende = useMemo(() => (sessionColorgram ? couleursPeintes2D(sessionColorgram.applied as PaletteV1, fondColorgram, rolesPresents) : {}), [sessionColorgram, fondColorgram, rolesPresents]);
  const signesLegende = useMemo(() => signesOsm(osm), [osm]);
  const rolesNonLus = useMemo(() => Object.fromEntries(COUCHES_OSM.filter((c) => constatOsm(osm[c]) === "non-lu").map((c) => [ROLES_OSM[c], "NOT_READ" as const])), [osm]);
  const colorgramAffiche = useMemo(() => (colorgram ? { ...colorgram, unavailable: { ...rolesIndisponibles2D(fondColorgram, rolesPresents), ...rolesNonLus, ...colorgram.unavailable } } : undefined), [colorgram, fondColorgram, rolesPresents, rolesNonLus]);
  /** Choix de fonds : une seule liste, pour le sélecteur « Fond » de la barre et la liste « Fond de carte » de la mini-barre. */
  const choixFonds = useMemo<ChoixFond[]>(() => [
    ...(espace ? fondsDisponibles : [fond]).map((f) => ({ valeur: f.id, cle: f.id, libelle: f.libelle, desactive: false })),
    ...(!fondTrouve && composition.fond !== fond.id ? [{ valeur: composition.fond, cle: `indisponible:${composition.fond}`, libelle: "Fond enregistré indisponible dans ce navigateur", desactive: true }] : []),
    ...sansCleNonServis(fondsNav, espace?.fonds ?? []).map((f) => ({ valeur: "", cle: `sans-cle:${f.fournisseurId}`, libelle: `${f.nom} — clé absente (Paramètres)`, desactive: true })),
  ], [espace, fondsDisponibles, fond, fondTrouve, composition.fond, fondsNav]);
  const choisirFond = (id: string) => setComposition((c) => ({ ...c, fond: id }));
  /** Plan / Satellite (D-GD-46) : bascule entre l'imagerie et le plan du fournisseur réglé (Alt+S). */
  const planSatellite = useMemo(() => fondBascule(composition.fond, fondsDisponibles), [composition.fond, fondsDisponibles]);
  const basculerPlanSatellite = () => {
    if (!planSatellite) return setAnnonce("Vue satellite indisponible : réglez la clé MapTiler dans Paramètres.");
    choisirFond(planSatellite.cible);
    setAnnonce(planSatellite.versSatellite ? "Vue satellite" : "Vue plan");
  };
  useEffect(() => setAvisFond(null), [fond.id]);
  const disponibilite = carte?.disponibilite ?? {};
  // Mode Carte de Source (SRC-5b) : les versions retenues consultables s'ajoutent à la composition de RENDU seulement ;
  // la composition native (enregistrée) ne change pas et les retrouve sans elles en quittant Source.
  const [presentationSource, setPresentationSource] = useState<PresentationCarteSource | null>(null);
  const [ligneProfilSource, setLigneProfilSource] = useState<LigneTracee | null>(null);
  useEffect(() => { if (presentationSource) connaitre([...presentationSource.couches]); }, [presentationSource, connaitre]);
  const compositionAffichee = useMemo(() => {
    const native = { ...composition, couches: composition.couches.filter((k) => !disponibilite[k.coucheId] || disponibilite[k.coucheId]!.etat === "disponible") };
    return ongletPage === "source" && presentationSource ? compositionModeCarte(native, presentationSource.retenues, presentationSource.couches) : native;
  }, [composition, disponibilite, ongletPage, presentationSource]);
  // Avis de tuiles refusées (P2) : oubliés quand leur couche quitte la carte ou est masquée.
  useEffect(() => { setAvisCouches((a) => oublierAvis(a, new Set(compositionAffichee.couches.filter((k) => k.visible).map((k) => k.coucheId)))); }, [compositionAffichee]);
  // Carte d'arrivée (P1, E-01, Q1) : carte vide → contour du niveau le plus global du découpage lu en base, avec sa source.
  const etatArrivee = { ongletCartes: ongletPage === "cartes", carteOuverte: !!carte, couchesVisibles: compositionAffichee.couches.filter((k) => k.visible).length };
  const vide = carteVide(etatArrivee);
  const niveauArrivee = useMemo(() => niveauAccueil(decoupageRecu?.niveaux), [decoupageRecu]);
  const coucheArrivee = vide && webgl ? niveauArrivee?.coucheId ?? null : null;
  const metaArrivee = coucheArrivee ? couchesConnues.get(coucheArrivee) ?? catalogue?.find((c) => c.id === coucheArrivee) ?? null : null;
  useEffect(() => {
    // Couche du contour absente du catalogue (non listée) : ses métadonnées sont lues une fois, pour l'attribution.
    if (coucheArrivee && catalogue && !metaArrivee) api.couche(coucheArrivee).then((c) => connaitre([c])).catch(() => undefined);
  }, [coucheArrivee, catalogue, metaArrivee, connaitre]);
  const consigne = consigneVisible({ ...etatArrivee, webgl, ecartee: consigneEcartee });
  const attributions = useMemo(() => [...new Set([...compositionAffichee.couches.filter((k) => k.visible).map((k) => couchesConnues.get(k.coucheId)?.version.attribution), contourTerritoire?.attribution, metaArrivee?.version.attribution].filter((x): x is string => !!x))], [compositionAffichee, couchesConnues, contourTerritoire, metaArrivee]);
  // Couches raster (D-GD-13) connues ; référence lue par le moteur (créé une fois) au moment d'un clic.
  const rasters = useMemo(() => new Set([...couchesConnues.values()].filter((c) => c.typeGeometrie === "raster").map((c) => c.id)), [couchesConnues]);
  // Rang administratif des couches de limites (D-GD-16, D-GD-42) : celui de leur niveau dans la table des niveaux en base.
  const rangs = useMemo(() => new Map([...couchesConnues.values()].flatMap((c) => (c.niveauAdministratif ? [[c.id, c.niveauAdministratif.rang] as const] : []))), [couchesConnues]);
  // Codes et noms des couches de limites de la composition (lus une fois par couche ; contenu d'une version figé).
  useEffect(() => {
    for (const k of composition.couches) {
      const id = k.coucheId;
      // Couche indisponible (retirée, inaccessible) : jamais demandée ; un échec reste consigné (liste vide), sans relance.
      if (!rangs.has(id) || unitesNiveaux.has(id) || (disponibilite[id] && disponibilite[id]!.etat !== "disponible")) continue;
      const connues = categories.get(id);
      if (connues) { setUnitesNiveaux((m) => new Map(m).set(id, connues)); continue; }
      setUnitesNiveaux((m) => new Map(m).set(id, []));
      api.categories(id).then((r) => setUnitesNiveaux((m) => new Map(m).set(id, r.categories))).catch(() => undefined);
    }
  }, [composition, rangs, unitesNiveaux, categories, disponibilite]);
  const couchesNiveau = useMemo<CoucheNiveau[]>(() => composition.couches.flatMap((k) => {
    const rang = rangs.get(k.coucheId), u = unitesNiveaux.get(k.coucheId);
    return rang && u?.length ? [{ coucheId: k.coucheId, rang, codes: u.map((x) => x.code) }] : [];
  }), [composition, rangs, unitesNiveaux]);
  // Découpage territorial : lu une fois en base ; pays courant = celui mémorisé s'il est chargé, sinon le premier.
  useEffect(() => {
    api.territoires().then((r) => {
      setPaysListe(r.pays);
      const memo = lireLocal("geodata.pays");
      setPaysCourant(r.pays.find((x) => x.code === memo)?.code ?? r.pays[0]?.code ?? null);
    }).catch((e: unknown) => setErreurTerritoires(`Découpage territorial indisponible (${message(e)}).`));
  }, []);
  // Libellés (lot C, D-GD-24) : couches vectorielles admises (le nom de l'entité, indépendant de l'indicateur).
  const vectorielles = useMemo(() => new Set(composition.couches.map((k) => k.coucheId).filter((id) => !rasters.has(id))), [composition, rasters]);
  // Regroupement des points (D-GD-40) : couches de points ou mixtes de la composition.
  const couchesPoints = useMemo(() => new Set(composition.couches.map((k) => k.coucheId).filter((id) => { const t = couchesConnues.get(id)?.typeGeometrie; return t === "point" || t === "mixte"; })), [composition, couchesConnues]);
  // Valeurs affichées (D-GD-32) : la valeur abrégée de l'indicateur actif, par couche où « Afficher l'indicateur » est coché.
  const valeursAffichees = useMemo(() => {
    const m = new Map<string, Map<string, string>>();
    for (const k of compositionAffichee.couches) {
      const i = indicateursParCouche.get(k.coucheId);
      if (!i || indicateursMasques.has(k.coucheId)) continue;
      const vs = valeurs.get(i.id);
      if (vs) m.set(k.coucheId, valeursEtiquettes(vs, i.unite, langueNombres()));
    }
    return m;
  }, [compositionAffichee, indicateursParCouche, indicateursMasques, valeurs]);
  // Coloration selon l'indicateur actif (D-GD-55) : classes des valeurs lues en base, par couche visible qui le porte.
  const colorations = useMemo(() => {
    const m = new Map<string, { indicateur: IndicateurRecu; couleurs: Map<string, string>; entrees: EntreeLegende[]; classification: ClassificationLue; classeDe: Map<string, number | "absente"> }>();
    for (const k of compositionAffichee.couches) {
      const i = indicateursParCouche.get(k.coucheId);
      const vs = i ? valeurs.get(i.id) : undefined;
      if (!i || !vs || !k.visible || colorationsCoupees.has(k.coucheId)) continue;
      const c = colorationIndicateur(vs, i.unite, i.id, k.classement, langueNombres());
      if (c) m.set(k.coucheId, { indicateur: i, ...c });
    }
    return m;
  }, [compositionAffichee, indicateursParCouche, colorationsCoupees, valeurs]);
  // Légende lue (P9, L1-L5) : période, classification nommée, absences par motif, source, lieu sélectionné ; calculée à
  // part pour qu'une sélection ne recolore pas la carte.
  const legendesLues = useMemo(() => {
    const m = new Map<string, { indicateur: IndicateurRecu; entrees: readonly EntreeLegende[]; lue: LegendeLue | null }>();
    for (const [id, c] of colorations) {
      const version = couchesConnues.get(id)?.version;
      const vs = valeurs.get(c.indicateur.id);
      const lue = version && vs ? legendeLue({ indicateur: c.indicateur, version, valeurs: vs, entrees: c.entrees, classification: c.classification, classeDe: c.classeDe, selection: selection?.coucheId === id ? selection.code : null }) : null;
      m.set(id, { indicateur: c.indicateur, entrees: c.entrees, lue });
    }
    return m;
  }, [colorations, couchesConnues, valeurs, selection]);
  const legendesCarte = useMemo(
    () => legendesEffectives(compositionAffichee, legendesLues, categories, couchesConnues),
    [compositionAffichee, legendesLues, categories, couchesConnues],
  );
  const couleursIndicateur = useMemo(() => new Map([...colorations].map(([id, c]) => [id, c.couleurs])), [colorations]);
  // Chemin venu du découpage en base (étapes sans coucheId) : il ne s'applique qu'aux couches dont la version forme ce
  // découpage — jamais à une couche d'un autre pays ou d'une autre source aux codes semblables. Chemin lu dans les couches
  // (repli, étapes avec coucheId) : comme au lot B.
  const couchesDuChemin = useMemo(() => {
    if (!chemin.length || chemin.some((e) => e.coucheId)) return couchesNiveau;
    const versions = new Set(paysListe?.find((x) => x.code === paysCourant)?.versions ?? []);
    return couchesNiveau.filter((c) => versions.has(couchesConnues.get(c.coucheId)?.version.id ?? ""));
  }, [chemin, couchesNiveau, paysListe, paysCourant, couchesConnues]);
  // Zone archivée ou inconnue (adresse d'un autre espace) : le filtre est retiré une fois les zones lues.
  useEffect(() => { if (zoneFiltre && zonesLues && !zoneActive) { setZoneFiltre(null); setAnnonce(zonesLimite === null ? "Zone d'étude introuvable : filtre de zone retiré." : "Zone d'étude hors de la liste, limitée aux plus récentes : filtre de zone retiré."); } }, [zoneFiltre, zonesLues, zonesLimite, zoneActive]);
  // Filtre de zone : aussi les couches vectorielles que seule la présentation Carte de Source affiche (jamais écrites
  // dans la composition native) ; une couche sans entrée de filtre serait montrée sans restriction.
  const vectoriellesAffichees = useMemo(() => new Set([...vectorielles, ...compositionAffichee.couches.map((k) => k.coucheId).filter((id) => !rasters.has(id))]), [vectorielles, compositionAffichee, rasters]);
  const cleCouchesVectorielles = [...vectoriellesAffichees].sort().join(",");
  useEffect(() => {
    if (!zoneActive) { setCodesZone(null); return; }
    const zone = zoneActive.id;
    setCodesZone((c) => (c?.zone === zone ? c : { zone, couches: new Map() }));
    for (const id of vectoriellesAffichees) {
      api.codesZone(id, zone)
        .then((r) => setCodesZone((c) => (c?.zone === zone ? { zone, couches: new Map(c.couches).set(id, { codes: r.codes, tronque: r.tronque }) } : c)))
        .catch((e: unknown) => setCodesZone((c) => (c?.zone === zone ? { zone, couches: new Map(c.couches).set(id, { erreur: message(e) }) } : c)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoneActive?.id, cleCouchesVectorielles]);
  const filtresAffiches = useMemo(() => {
    if (priseImages) return filtres;
    const base = combinerFiltres(filtres, filtresNiveaux(chemin, couchesDuChemin, decoupage.parents));
    if (!zoneActive) return base;
    // Une couche dont les codes de la zone ne sont pas (encore) connus — calcul en cours ou échec — ne montre aucun objet :
    // jamais d'objet hors zone présenté comme filtré. La puce dit le calcul en cours ou l'échec.
    const parZone = new Map<string, string[]>();
    for (const id of vectoriellesAffichees) {
      const v = codesZone?.zone === zoneActive.id ? codesZone.couches.get(id) : undefined;
      parZone.set(id, v && "codes" in v ? v.codes : []);
    }
    return combinerFiltres(base, parZone);
  }, [filtres, chemin, couchesDuChemin, decoupage, zoneActive, codesZone, vectoriellesAffichees, priseImages]);
  const etatsZone = zoneActive ? [...vectoriellesAffichees].map((id) => (codesZone?.zone === zoneActive.id ? codesZone.couches.get(id) : undefined)) : [];
  const zonePartielle = etatsZone.some((v) => !!v && "codes" in v && v.tronque);
  const zoneEnCalcul = etatsZone.some((v) => !v);
  const zoneEchecs = etatsZone.filter((v) => !!v && "erreur" in v).length;
  const filtrerZone = (id: string | null) => {
    if (id) derniereZone.current = id;
    setZoneFiltre(id);
    const z = zones.find((x) => x.id === id);
    setAnnonce(id ? `Filtre de zone d'étude : ${z?.nom ?? id}` : "Filtre de zone d'étude retiré");
  };
  /** Alt+Z : retire le filtre de zone, ou rétablit la dernière zone filtrée (sinon la zone d'étude la plus récente). */
  // Découpage analytique (Alt+Y) : la zone du filtre, sinon celle qu'Alt+Z rétablirait ; le volet Études montre le résultat.
  const [decoupageDemande, setDecoupageDemande] = useState<DemandeDecoupage | null>(null);
  const decouperZone = () => {
    const cible = zoneActive ?? zoneARetablir(zones, derniereZone.current);
    if (!cible) return setAnnonce("Aucune zone d'étude : tracez-en une avec « Tracer une zone d'étude ».");
    setDecoupageDemande({ zoneId: cible.id });
    afficherVolet("etudes");
  };
  const basculerFiltreZone = () => {
    if (zoneFiltre) return filtrerZone(null);
    const cible = zoneARetablir(zones, derniereZone.current);
    if (!cible) return setAnnonce("Aucune zone d'étude : tracez-en une avec « Tracer une zone d'étude ».");
    filtrerZone(cible.id);
  };
  // Synthèse de la vue (D-GD-40) : couches d'objets visibles ; à chaque arrêt de la carte, objets de la vue lus en base
  // (une requête par couche, la réponse d'une vue dépassée est ignorée). Rien n'est demandé quand la synthèse est fermée.
  const couchesSynthese = useMemo(() => compositionAffichee.couches.filter((k) => k.visible && vectorielles.has(k.coucheId)), [compositionAffichee, vectorielles]);
  const cleCouchesSynthese = couchesSynthese.map((k) => `${k.coucheId}@${k.versionId}`).join(",");
  const vuesRef = useRef(vues);
  vuesRef.current = vues;
  useEffect(() => {
    if (!syntheseOuverte || etatMoteur.cas !== "pret") return;
    const minuterie = window.setTimeout(() => {
      const emprise = moteur.current?.emprise();
      if (!emprise) return;
      // C02-184 : seule une couche dont la clé de lecture a changé est relue ; les autres gardent leur état « ok ».
      const cle = (k: { versionId: string }) => cleLectureVue(emprise, k.versionId, generation);
      const relire = couchesARelire(vuesRef.current, couchesSynthese, cle);
      setVues((m) => vuesEnLecture(m, couchesSynthese, new Map(relire.map((k) => [k.coucheId, cle(k)]))));
      for (const k of relire) {
        const c = cle(k);
        void calculs.lancer(`vue.${k.coucheId}`, (signal) => api.vue(k.coucheId, emprise, signal), { classe: "fond" }).issue.then((i) => {
          if (i.etat === "ecartee") return;
          const lue = i.etat === "ok" ? { cle: c, etat: "ok" as const, codes: i.valeur.codes, total: i.valeur.total, tronque: i.valeur.tronque }
            : { cle: c, etat: "erreur" as const, codes: [], total: 0, tronque: false, erreur: message(i.erreur) };
          setVues((m) => vuesAvecReponse(m, k.coucheId, lue) as Map<string, VueCouche>);
        });
      }
    }, 250);
    return () => window.clearTimeout(minuterie);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syntheseOuverte, etatMoteur.cas, generation, composition.camera, cleCouchesSynthese, versionEmprise]);
  // Terrain (TER-09, « comme une carte normale ») : le jeu affiché suit le centre de la vue (levé local sur son emprise,
  // sinon fond mondial), tant qu'aucun jeu n'a été choisi à la main.
  useEffect(() => { terrainRef.current.suivreVue(moteur.current?.emprise() ?? null, composition.camera.zoom); }, [composition.camera, versionEmprise]);
  // GEO-OSM : lecture du bloc de la vue (cache, puis fournisseur ; site privé actif : cache seul, ou geste explicite).
  // Vue inclinée (3D) : l'emprise s'étire vers l'horizon ; le bloc reste celui du centre de la carte.
  const vueOsm = useCallback((): readonly [number, number, number, number] | null => {
    const { lon, lat } = composition.camera;
    return vue3D ? [lon - 1e-4, lat - 1e-4, lon + 1e-4, lat + 1e-4] : moteur.current?.emprise() ?? null;
  }, [composition.camera, vue3D]);
  // Le retour du réseau peut précéder le rejet. Comparer avec le départ de cette demande.
  const [reconnexionsOsm, setReconnexionsOsm] = useState(0);
  useEffect(() => {
    const relancer = () => setReconnexionsOsm((n) => n + 1);
    window.addEventListener("online", relancer);
    return () => window.removeEventListener("online", relancer);
  }, []);
  const lecturesOsm = useRef(new Set<CoucheOsm>());
  const lireOsm = useCallback((couche: CoucheOsm, mode: "vue" | "bloc", blocAttendu?: string) => {
    const vue = vueOsm();
    if (!vue || lecturesOsm.current.has(couche)) return;
    const bloc = blocAnonymise(vue).emprise;
    if (blocAttendu !== undefined && bloc.join(",") !== blocAttendu) return;
    lecturesOsm.current.add(couche);
    setOsm((o) => ({ ...o, [couche]: { ...o[couche], chargement: true, erreur: null } }));
    void calculs.lancer(`osm.${couche}`, (signal) => apiOsm.mailles(couche, vue, mode, signal), { classe: "fond" }).issue.then((i) => {
      lecturesOsm.current.delete(couche);
      if (i.etat === "ecartee") return;
      setOsm((o) => ({ ...o, [couche]: i.etat === "ok" ? { ...o[couche], lecture: i.valeur, chargement: false, erreur: null, echec: null }
        : apresEchecOsm(o[couche], message(i.erreur), bloc, mode, reconnexionsOsm) }));
    });
  }, [vueOsm, reconnexionsOsm]);
  useEffect(() => {
    const vue = vueOsm();
    if (!vue) return;
    const bloc = blocAnonymise(vue).emprise;
    for (const c of COUCHES_OSM) if (doitLire(c, osm[c], composition.camera.zoom, bloc)) lireOsm(c, "vue");
  }, [composition.camera, versionEmprise, osm, lireOsm, vueOsm, sitePriveActif]);
  // Lecture en échec : reprise à délai croissant, puis arrêt ; « Réessayer » repart de zéro.
  const repriseOsmRef = useRef({ lireOsm, osm, zoom: composition.camera.zoom, reconnexionsOsm });
  useLayoutEffect(() => {
    repriseOsmRef.current = { lireOsm, osm, zoom: composition.camera.zoom, reconnexionsOsm };
  }, [lireOsm, osm, composition.camera.zoom, reconnexionsOsm]);
  useEffect(() => {
    const reprises = COUCHES_OSM.flatMap((c) => {
      const echec = osm[c].echec;
      const delai = delaiReprise(c, osm[c], composition.camera.zoom, reconnexionsOsm);
      if (delai === null || !echec) return [];
      return [setTimeout(() => {
        const courant = repriseOsmRef.current;
        if (courant.osm[c].echec === echec && delaiReprise(c, courant.osm[c], courant.zoom, courant.reconnexionsOsm) !== null) {
          courant.lireOsm(c, "vue", echec.bloc);
        }
      }, delai)];
    });
    return () => reprises.forEach(clearTimeout);
  }, [osm, composition.camera.zoom, reconnexionsOsm]);
  const reessayerOsm = (c: CoucheOsm) => {
    const mode = osm[c].echec?.mode ?? "vue";
    setOsm((o) => ({ ...o, [c]: { ...o[c], echec: null } }));
    lireOsm(c, mode);
  };
  useEffect(() => {
    const actives = COUCHES_OSM.filter((c) => osm[c].active && osm[c].lecture);
    moteur.current?.afficherContexteOsm(actives.length === 0 ? null : {
      voirie: osm.voirie.active ? osm.voirie.lecture?.objets ?? null : null,
      bati: batiVolume.objets,
      vegetation: osm.vegetation.active ? osm.vegetation.lecture?.objets ?? null : null,
      eau: osm.eau.active ? osm.eau.lecture?.objets ?? null : null,
      blocs: actives.map((c) => { const [o, s, e, n] = osm[c].lecture!.bloc; return { type: "Polygon", coordinates: [[[o, s], [e, s], [e, n], [o, n], [o, s]]] }; }),
      nonEvaluees: actives.flatMap((c) => polygonesNonEvalues(osm[c].lecture)),
    });
  }, [osm, batiVolume, generation]);
  useEffect(() => { moteur.current?.vue3D(vue3D); }, [vue3D, generation]);
  const basculerVue3D = () => setVue3D((v) => !v);
  const basculerOsm = (c: CoucheOsm) => {
    if (osm[c].active) calculs.annuler(`osm.${c}`);
    setOsm((o) => ({ ...o, [c]: o[c].active ? ETAT_OSM_INITIAL : { ...o[c], active: true } }));
  };
  const lignesSynthese = useMemo<LigneSynthese[]>(() => couchesSynthese.map((k) => {
    const titre = couchesConnues.get(k.coucheId)?.titre ?? k.coucheId;
    const v = vues.get(k.coucheId);
    if (!v || v.etat !== "ok") return { coucheId: k.coucheId, titre, etat: v?.etat ?? "chargement", ...(v?.erreur ? { erreur: v.erreur } : {}) };
    const i = indicateursParCouche.get(k.coucheId) ?? null;
    const retenus = filtresAffiches.get(k.coucheId);
    const valeursI = i ? valeurs.get(i.id) : undefined;
    return {
      coucheId: k.coucheId, titre, etat: "ok", tronque: v.tronque,
      synthese: syntheseCouche({ codes: v.codes, total: v.total, retenus: retenus ? new Set(retenus) : null, valeurs: i ? valeursI ?? new Map() : null }),
      indicateur: i ? { titre: i.titre, unite: i.unite, periode: i.periode } : null,
    };
  }), [couchesSynthese, couchesConnues, vues, indicateursParCouche, filtresAffiches, valeurs]);
  const rastersCourants = useRef<{ rasters: Set<string>; couches: Map<string, CoucheRecue> }>({ rasters, couches: couchesConnues });
  rastersCourants.current = { rasters, couches: couchesConnues };
  /**
   * Sélection par nombre de clics (D-GD-34, D-GD-42) : 1 clic → le niveau le plus élémentaire de l'endroit, chaque clic
   * rapide suivant → le niveau au-dessus, en suivant les niveaux réels du lieu (liens parent → enfant en base : leur
   * nombre varie d'un endroit à l'autre). Couches de limites visibles : seuls leurs niveaux comptent, l'entité du premier
   * clic est la plus fine touchée, ses parents viennent des liens en base (`ancetres`), jamais d'un test géométrique. Carte vierge (aucune couche de limites) : les unités du découpage en base
   * qui contiennent le point, affichées seules (contour et mise en évidence), sans ajouter de couche. Un clic hors de
   * toute entité efface la sélection. Les clics d'un outil actif ne passent jamais ici (moteur).
   */
  interface SerieSelection { niveaux: RangAdministratif[]; unites: Map<number, { code: string; nom: string; coucheId: string; pays: string | null; enCouche: boolean }>; attendu: number; jeton: number }
  const serie = useRef<SerieSelection | null>(null);
  const jetons = useRef(0);
  // Téléphone : la fiche recouvre la carte ; elle n'est ouverte qu'une fois la série de clics terminée, pour que les clics
  // suivants atteignent encore la carte. La sélection (mise en évidence) reste immédiate.
  const ficheDifferee = useRef<number | null>(null);
  const annulerFicheDifferee = () => { if (ficheDifferee.current !== null) { window.clearTimeout(ficheDifferee.current); ficheDifferee.current = null; } };
  const contexteClic = useRef({ rangs, paysListe, paysCourant });
  contexteClic.current = { rangs, paysListe, paysCourant };
  const effacerSelection = () => { annulerFicheDifferee(); serie.current = null; setSelection(null); setEntite(null); setEntiteContour(null); };
  const appliquerNiveau = (s: SerieSelection, rang: RangAdministratif) => {
    const u = s.unites.get(rang);
    if (!u) return;
    setEntite({ rang, code: u.code, nom: u.nom, coucheId: u.coucheId });
    setAnnonce(`Sélection : ${u.nom || u.code}`);
    if (u.enCouche) { setSelection({ coucheId: u.coucheId, code: u.code }); setEntiteContour(null); }
    else {
      setSelection(null);
      if (u.pays) api.uniteTerritoriale(u.pays, u.code, rang).then((r) => { if (serie.current === s && s.unites.get(rangPourClics(s.niveaux, s.attendu) ?? rang) === u) setEntiteContour(r.contour); }).catch(() => undefined);
    }
    annulerFicheDifferee();
    if (estTelephone()) ficheDifferee.current = window.setTimeout(() => { ficheDifferee.current = null; if (serie.current === s) void ouvrirFiche(u.coucheId, u.code); }, DELAI_CLICS_MS + 50);
    else void ouvrirFiche(u.coucheId, u.code);
  };
  const globeSourceActif = ongletPage === "source" && !sitePriveActif;
  const sourceActive = useRef(false);
  const cameraPrivee = useRef(false);
  const navigationTerritoriale = useRef(0);
  const commandeRotation = useRef<HTMLButtonElement>(null);
  const repriseExplicite = useRef(false);
  const [mouvementReduit, setMouvementReduit] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [rotationSource, setRotationSource] = useState<"auto" | "reprise" | false>("auto");
  const [cameraGlobe, setCameraGlobe] = useState<Composition["camera"] | null>(null);
  const restitutionCamera = useRef(false);
  const cliquerGlobe = (lon: number, lat: number) => {
    const jeton = ++navigationTerritoriale.current;
    const paysInitial = contexteClic.current.paysCourant;
    void api.paysAuPoint(((lon + 180) % 360 + 360) % 360 - 180, lat).then(({ pays }) => {
      if (sourceActive.current && jeton === navigationTerritoriale.current && contexteClic.current.paysCourant === paysInitial && pays) changerPays(pays);
    }).catch(() => {
      if (sourceActive.current && jeton === navigationTerritoriale.current) setAnnonce("Impossible de sélectionner le pays sur le globe.");
    });
  };
  /** Champ environnemental posé sur la carte : reçoit le point touché (null : aucun champ lisible). */
  const champTouche = useRef<((p: { lon: number; lat: number }) => void) | null>(null);
  const clicCarte = (objets: readonly ObjetDesigne[], p: { lon: number; lat: number }, nbClics: number) => {
    if (sourceActive.current) {
      if (nbClics === 1) cliquerGlobe(p.lon, p.lat);
      return;
    }
    const { rangs: rangsConnus, paysListe: pays, paysCourant: paysClic } = contexteClic.current;
    const composition = compositionCourante.current;
    const { rasters: rs, couches } = rastersCourants.current;
    const visibles = composition.couches.filter((k) => k.visible);
    const admin = visibles.flatMap((k) => { const r = rangsConnus.get(k.coucheId); return r ? [{ k, rang: r }] : []; });
    if (nbClics > 1) {
      // Clic suivant d'une série : le niveau au-dessus, dès que ses parents sont connus (sinon à leur arrivée).
      const s = serie.current;
      if (!s) return;
      s.attendu = nbClics;
      const rang = rangPourClics(s.niveaux, nbClics);
      if (rang && s.unites.has(rang)) appliquerNiveau(s, rang);
      return;
    }
    // Premier clic : toute fiche différée d'une série précédente est abandonnée.
    annulerFicheDifferee();
    // Décision du premier clic (P11, `etat/selection-ops.ts`) : objet simple, entité administrative, raster, unités au point.
    const decision = decisionPremierClic({
      objets, administratives: admin.map((a) => ({ coucheId: a.k.coucheId, rang: a.rang })),
      rastersVisibles: composition.couches.filter((k) => k.visible && rs.has(k.coucheId)).map((k) => k.coucheId),
      pays: paysClic, rangsDuPays: (pays ?? []).filter((x) => x.code === paysClic).flatMap((x) => x.niveaux.map((n) => n.rang)),
    });
    // Champ posé sur la carte : sa valeur se lit au point touché ; sur une carte sans autre objet, rien d'autre ne s'ouvre.
    champTouche.current?.(p);
    if (champTouche.current && decision.cas !== "objet" && decision.cas !== "administratif") return;
    // Un objet d'une couche qui n'est pas une limite administrative (point d'intérêt, ligne…) garde la sélection simple.
    if (decision.cas === "objet") { const autre = decision.objet; serie.current = null; setEntite(null); setEntiteContour(null); setSelection(autre); void ouvrirFiche(autre.coucheId, autre.code); return; }
    const jeton = ++jetons.current;
    if (decision.cas === "effacer") { effacerSelection(); return; }
    if (decision.cas === "administratif") {
      // Entité la plus fine touchée parmi les couches chargées (un arrondissement s'il y en a un à cet endroit, sinon la commune…).
      const { objet: o, rang: rang0 } = decision;
      const charges = admin.map((a) => a.rang);
      // Niveaux provisoires (ceux chargés, à partir de l'entité touchée), précisés par ses ancêtres en base dès leur arrivée.
      const niveaux = niveauxDeSelection(charges.filter((r) => r <= rang0), []);
      const s: SerieSelection = { niveaux, unites: new Map([[rang0, { code: o.code, nom: "", coucheId: o.coucheId, pays: null, enCouche: true }]]), attendu: 1, jeton };
      serie.current = s;
      appliquerNiveau(s, rang0);
      if (niveaux.length < 2) return;
      const versionId = composition.couches.find((k) => k.coucheId === o.coucheId)?.versionId;
      if (!versionId) return;
      api.uniteTerritorialeDeVersion(versionId, o.code, rang0).then((u) => {
        if (serie.current !== s) return;
        s.unites.set(rang0, { ...s.unites.get(rang0)!, nom: u.nom });
        for (const a of u.ancetres) {
          const couche = admin.find((x) => x.rang === a.rang);
          if (couche) s.unites.set(a.rang, { code: a.code, nom: a.nom, coucheId: couche.k.coucheId, pays: null, enCouche: true });
        }
        s.niveaux = niveauxDuPoint([rang0, ...u.ancetres.map((a) => a.rang)], charges);
        const rang = rangPourClics(s.niveaux, s.attendu);
        if (s.attendu > 1 && rang && rang !== rang0) appliquerNiveau(s, rang);
      }).catch(() => undefined);
      return;
    }
    // Aucune couche de limites : une couche raster visible garde la lecture de sa valeur au point (D-GD-13).
    if (decision.cas === "raster") { effacerSelection(); void ouvrirValeur(decision.coucheId, couches.get(decision.coucheId)?.titre ?? decision.coucheId, p); return; }
    // Carte vierge : les unités du pays courant (barre territoriale) qui contiennent le point ; hors du pays, aucune sélection.
    const s: SerieSelection = { niveaux: [], unites: new Map(), attendu: 1, jeton };
    serie.current = s;
    api.unitesAuPoint(decision.pays, p.lon, p.lat).then((r) => {
      if (serie.current !== s) return;
      // Niveaux réels de l'endroit (D-GD-42) : toutes les unités en base qui contiennent le point, de la plus fine à la plus globale.
      const us = r.unites;
      if (!us.length) { effacerSelection(); return; }
      s.niveaux = niveauxDuPoint(us.map((u) => u.rang), []);
      for (const u of us) if (!s.unites.has(u.rang)) s.unites.set(u.rang, { code: u.code, nom: u.nom, coucheId: u.coucheId, pays: u.pays, enCouche: false });
      const rang = rangPourClics(s.niveaux, s.attendu);
      if (rang) appliquerNiveau(s, rang);
    }).catch(() => { if (serie.current === s) effacerSelection(); });
  };
  const clicRef = useRef(clicCarte);
  clicRef.current = clicCarte;
  const zonesGeo = useMemo(() => ({ type: "FeatureCollection" as const, features: zones.map((z) => ({ type: "Feature", properties: { id: z.id, nom: z.nom }, geometry: z.geometrie })) }), [zones]);

  // Moteur : créé une fois, à la demande (import dynamique).
  useEffect(() => {
    if (!webgl || !conteneurCarte.current) return;
    let detruit = false;
    import("./carte/moteur-maplibre").then(({ creerMoteur }) => {
      if (detruit || !conteneurCarte.current) return;
      try {
        const camera = cameraAttendue.current ?? compositionCourante.current.camera;
        cameraAttendue.current = null;
        moteur.current = creerMoteur(conteneurCarte.current, { ...compositionCourante.current, camera }, {
          surEmprise: () => setVersionEmprise((n) => n + 1),
          surEtatsCouches: (e, n) => { setEtatsCouches(new Map(e)); setNombresVus(new Map(n)); },
          // Terrain (TER-09) : tuiles en chargement ou indisponibles, dites dans le panneau Terrain.
          surEtatTerrain: (e) => terrainRef.current.setTuiles(e),
          surDeplacement: (camera, parPersonne) => {
            if (parPersonne) deplaceeParPersonne.current = true;
            if (restitutionCamera.current) return;
            if (sourceActive.current || cameraPrivee.current) {
              setCameraGlobe(camera);
              return;
            }
            setComposition((c) => (canonique(c.camera) === canonique(camera) ? c : { ...c, camera }));
          },
          surClic: (objets, p, nbClics) => clicRef.current(objets, p, nbClics),
          surTrace: (o, s) => setTrace({ outil: o, sommets: [...s] }),
          surTraceTermine: (o, s) => finirTraceRef.current(o, s, "dessin"),
          // Seule cause signalée par surErreur : la perte du contexte WebGL ; sa restauration rend la carte (P2).
          surErreur: () => envoyerMoteur({ type: "contexte-perdu" }),
          surRestauration: () => envoyerMoteur({ type: "contexte-restaure" }),
          surRefusTuiles: (source, statut) => setAvisCouches((a) => noterRefus(a, source, statut)),
          surErreurFond: (m) => setAvisFond(m),
        });
        envoyerMoteur({ type: "cree" });
      } catch (e) {
        envoyerMoteur({ type: "echec-creation", detail: message(e) });
      }
    }).catch(() => envoyerMoteur({ type: "echec-import" }));
    // Une animation de chargement ne reste jamais affichée indéfiniment.
    const garde = setTimeout(() => envoyerMoteur({ type: "delai-depasse" }), 15_000);
    return () => { detruit = true; clearTimeout(garde); moteur.current?.detruire(); moteur.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webgl]);

  useEffect(() => {
    moteur.current?.appliquer(compositionAffichee, fond, { valeurs, categories: couleursCategories, rangs, rasters, filtres: filtresAffiches, selection: priseImages ? null : selection, zones: priseImages ? ZONES_VIDES : zonesGeo, attributions, valeursAffichees, couleursIndicateur, colorgram: peinturesColorgram, zoneColorgram: priseImages ? null : zoneActive?.id ?? null });
  }, [compositionAffichee, fond, valeurs, couleursCategories, rangs, rasters, filtresAffiches, selection, zonesGeo, attributions, valeursAffichees, couleursIndicateur, peinturesColorgram, zoneActive?.id, generation, priseImages]);
  useEffect(() => { moteur.current?.definirOutil(outil); setTrace(null); setTracePret(null); }, [outil, generation]);
  // Ligne du profil ouvert dans Source (C05-220) : montrée sur la carte de cet onglet, à la place d'une ligne de Terrain.
  // Un profil tracé arrête le globe et cadre sa ligne : au zoom du globe, elle serait invisible.
  const montrerLigneProfil = useCallback((ligne: LigneTracee | null) => {
    setLigneProfilSource(ligne);
    const emprise = ligne && empriseDe([ligne.map(([lon, lat]) => [lon, lat])]);
    if (!emprise) return;
    setRotationSource(false);
    moteur.current?.allerA({ emprise, zoomMax: 16, horsBarres: true });
  }, []);
  const affichageTerrain = useMemo(() => ongletPage === "source" && ligneProfilSource ? { ...(terrain.affichage ?? TERRAIN_SANS_RELIEF), profil: ligneProfilSource } : terrain.affichage,
    [ongletPage, ligneProfilSource, terrain.affichage]);
  useEffect(() => { moteur.current?.afficherTerrain(affichageTerrain); }, [affichageTerrain, generation]);

  compositionCourante.current = composition;
  // La page a rendu la composition demandée : elle fait foi, et un cadrage choisi ensuite n'est pas remplacé à la naissance du moteur.
  useLayoutEffect(() => { cameraAttendue.current = null; }, [composition]);
  const carteCourante = useRef(carte);
  carteCourante.current = carte;
  const etat: EtatEnregistrement = etatForce ?? etatDepuis(composition, carte?.composition ?? null);
  // État de la carte dans l'adresse (D-GD-40) : carte ouverte, couches et indicateur actif, réécrits sans ajouter
  // d'entrée à l'historique ; seulement sur l'onglet de la carte, une fois la page initialisée (le fragment d'arrivée
  // est lu d'abord). La caméra n'y entre jamais (D-GD-61) : elle reste dans la session de l'onglet.
  // GDE-L12d : diagramme publié arrivé par l'adresse directe (lu à l'ouverture, gardé dans l'adresse tant qu'il est ouvert).
  const [diagrammeAdresse, setDiagrammeAdresse] = useState<DiagrammeOuvert | null>(null);
  // R1-064 : adresse de diagramme ouverte puis fermée ; gardée dans la page (le volet Études peut être démonté).
  const [diagrammeConsomme, setDiagrammeConsomme] = useState<string | null>(null);
  const zoneDiagrammeIllisible = !!diagrammeAdresse && zonesLues && !zones.some((z) => z.id === diagrammeAdresse.zoneId && z.nature === "zone");
  const adresseLue = useRef(false);
  /** Page d'historique dont la vue est à l'écran : rien n'est écrit sur une autre avant que son `popstate` soit traité. */
  const pageAffichee = useRef<string | null>(null);
  useEffect(() => {
    if (ongletPage !== "cartes") return;
    if (!adresseLue.current) { adresseLue.current = true; if (window.location.hash && composition === COMPOSITION_INITIALE) return; }
    // « Précédent » ou « Suivant » en cours : la page retrouvée garde son adresse et sa caméra jusqu'à son `popstate`.
    if (changementDePageEnAttente(pageAffichee.current)) return;
    const fragment = ecrireAdresseVue(etatAdresse(null));
    const adresse = `${window.location.pathname}${window.location.search}${fragment && `#${fragment}`}`;
    // Tant que l'adresse d'arrivée s'ouvre, la caméra gardée n'est pas remplacée par celle du départ.
    garderVuePage(adresse, composition === COMPOSITION_INITIALE ? null : { carteId: carte?.id ?? null, camera: composition.camera });
    pageAffichee.current = numeroPageCourante();
  }, [ongletPage, composition, carte?.id, indicateurActif, zoneFiltre, diagrammeAdresse, zoneDiagrammeIllisible]);

  /** Ce que l'adresse dit de la vue ; `camera` seulement pour une adresse copiée « avec la position ». */
  function etatAdresse(camera: Camera | null): EtatAdresse {
    return {
      camera, carteId: carte?.id ?? null, indicateur: indicateurActif, zoneId: zoneFiltre,
      couches: carte ? [] : composition.couches.map((k) => ({ coucheId: k.coucheId, versionId: k.versionId, visible: k.visible, regrouper: !!k.regrouper })),
      // GDE-L12d r1 : diagramme arrivé par l'adresse, gardé tant que sa zone filtre la carte (page rechargée).
      // Relecture E-27 (P2-2) : zone illisible pour ce lecteur (filtre retiré), l'avis reste affiché ; l'adresse garde
      // zone, diagramme et retour, sans position, pour qu'un rechargement redise l'avis et rende le retour.
      ...(diagrammeAdresse && zoneFiltre === diagrammeAdresse.zoneId ? { diagramme: diagrammeAdresse }
        : diagrammeAdresse && !zoneFiltre && zoneDiagrammeIllisible ? { diagramme: diagrammeAdresse, zoneId: diagrammeAdresse.zoneId } : {}),
    };
  }

  /** Vue à ouvrir : adresse d'arrivée, complétée par la caméra gardée pour cette page ; une vue libre sans couche n'a que la caméra. */
  function lireVueArrivee(): EtatAdresse | null {
    const adresse = lireAdresseVue(window.location.hash);
    if (adresse?.camera) {
      const fragment = sansPosition(window.location.hash);
      garderVuePage(`${window.location.pathname}${window.location.search}${fragment && `#${fragment}`}`, { carteId: adresse.carteId, camera: adresse.camera });
      pageAffichee.current = numeroPageCourante();
      return adresse;
    }
    // Un diagramme s'ouvre sans position, y compris celle de la session.
    if (adresse?.diagramme) return adresse;
    const camera = lireVuePage(adresse?.carteId ?? null);
    if (adresse) return { ...adresse, camera };
    return camera ? { camera, carteId: null, couches: [], indicateur: null } : null;
  }
  // Un ancien lien avec position collé dans l'onglet déjà ouvert : la page n'est pas rechargée, seul le fragment change. Fadi
  // n'écrit jamais `v` dans l'adresse : un fragment qui la porte vient toujours d'un lien.
  const ouvrirLienColle = useRef(() => {});
  ouvrirLienColle.current = () => {
    if (!lireAdresseVue(window.location.hash)?.camera) return;
    const vue = lireVueArrivee();
    if (vue) void ouvrirAdresse(vue);
  };
  useEffect(() => {
    const lire = () => ouvrirLienColle.current();
    window.addEventListener("hashchange", lire);
    return () => window.removeEventListener("hashchange", lire);
  }, []);
  // « Précédent » ou « Suivant » entre deux vues de la même page : elle n'est pas rechargée non plus. Les deux adresses peuvent
  // être identiques, seule la caméra gardée change ; la composition en cours n'est remplacée que si l'adresse en décrit une
  // autre. Le retour depuis un autre onglet de GeoData ne touche à rien : la carte y est restée ouverte.
  const revenirAVue = useRef(() => {});
  revenirAVue.current = () => {
    // La page retrouvée devient celle de l'écran, même quand la vue n'en change pas (retour depuis un autre onglet).
    pageAffichee.current = numeroPageCourante();
    if (ongletPage !== "cartes" || ongletDeChemin(window.location.pathname) !== "cartes" || !pageGardee()) return;
    const vue = lireVueArrivee();
    if (!vue) return;
    const memeVue = sansPosition(window.location.hash) === ecrireAdresseVue(etatAdresse(null));
    if (!memeVue) void ouvrirAdresse(vue);
    else if (vue.camera) placerCamera(vue.camera);
  };
  useEffect(() => {
    const lire = () => revenirAVue.current();
    window.addEventListener("popstate", lire);
    return () => window.removeEventListener("popstate", lire);
  }, []);

  async function ouvrirValeur(coucheId: string, titre: string, p: { lon: number; lat: number }) {
    setVolet("valeur");
    setValeurPoint({ titre, etat: "chargement" });
    try { setValeurPoint({ titre, etat: "ok", recue: await api.valeurRaster(coucheId, Number(p.lon.toFixed(6)), Number(p.lat.toFixed(6))) }); }
    catch (e) { setValeurPoint({ titre, etat: "erreur", erreur: message(e) }); }
  }

  const demandeFiche = useRef(0);
  async function ouvrirFiche(coucheId: string, code: string) {
    setVolet("fiche");
    setConsigneEcartee(true);
    if (estTelephone()) setPanneauOuvert(false);
    setFicheEtat({ chargement: true, erreur: null });
    const demande = ++demandeFiche.current;
    try {
      const lue = await api.fiche(coucheId, code);
      if (demande !== demandeFiche.current) return;
      setFiche(lue);
      setFicheEtat({ chargement: false, erreur: null, lecture: new Date().toISOString() });
    } catch (e) {
      if (demande !== demandeFiche.current) return;
      setFiche(null);
      setFicheEtat({ chargement: false, erreur: message(e) });
    }
  }

  async function ouvrirCarte(id: string, silencieux = false) {
    try {
      const recue = await api.carte(id);
      // Une carte enregistrée avant D-GD-32 peut porter une coloration thématique : elle n'est plus rendue (couleur unie).
      const c = { ...recue, composition: sansColorationThematique(recue.composition) };
      setCarte(c); setComposition(c.composition); setEtatForce(null);
      ecrireLocal(CLE_DERNIERE_CARTE, c.id);
      montrerCamera(c.composition.camera);
      setAnnonce(`Carte « ${c.nom} » ouverte.`);
    } catch (e) {
      if (silencieux && e instanceof ErreurGeoData && e.statut === 404) ecrireLocal(CLE_DERNIERE_CARTE, null);
      else if (!silencieux) setAnnonce(message(e));
    }
  }

  /** Le moteur se charge à part : une carte peut être reçue avant lui, sa caméra l'attend alors. */
  function montrerCamera(camera: Camera) {
    if (moteur.current) moteur.current.allerA(camera);
    else cameraAttendue.current = camera;
  }

  function placerCamera(camera: Camera) {
    setComposition((c) => ({ ...c, camera }));
    montrerCamera(camera);
  }

  /**
   * Vue rouverte depuis son adresse (D-GD-40) : carte enregistrée (ses couches et styles font foi, la caméra du lien
   * s'applique), sinon couches du lien avec leur version figée et le style par défaut de la couche ; caméra et indicateur
   * actif. Une couche refusée par le serveur (privée d'un autre espace, retirée) est écartée et signalée.
   */
  async function ouvrirAdresse(a: NonNullable<ReturnType<typeof lireAdresseVue>>) {
    const camera = a.camera;
    // GDE-L12d : diagramme publié de l'adresse, ouvert dans Études ; la zone filtre la carte comme `z`.
    if (a.diagramme && a.zoneId) { setDiagrammeAdresse({ ...a.diagramme, zoneId: a.zoneId });
      panneaux((e) => e.volet === "etudes" ? e : basculerVolet(e, "etudes", estTelephone())); }
    const placer = () => { if (camera) placerCamera(camera); };
    // La zone et l'indicateur de la vue quittée ne restent pas quand l'adresse n'en porte pas.
    setIndicateurActif(a.indicateur ?? null);
    if (a.zoneId) derniereZone.current = a.zoneId;
    setZoneFiltre(a.zoneId ?? null);
    if (a.carteId) { await ouvrirCarte(a.carteId); placer(); return; }
    let c = compositionNeuve(camera ?? undefined);
    const recues = await Promise.all(a.couches.map((k) => api.couche(k.coucheId).catch(() => null)));
    const refusees = a.couches.filter((_, i) => !recues[i]).length;
    recues.forEach((r, i) => {
      const k = a.couches[i]!;
      if (!r) return;
      connaitre([r]);
      c = ajouterCouche(c, r.id, k.versionId, r.styleDefaut);
      if (!k.visible) c = basculerVisibilite(c, r.id);
      if (k.regrouper) c = basculerRegroupement(c, r.id);
    });
    setCarte(null); setComposition(c); setEtatForce(null);
    placer();
    setAnnonce(refusees ? `Vue ouverte depuis son adresse ; ${accord(refusees, "couche inaccessible écartée", "couches inaccessibles écartées")}.` : "Vue ouverte depuis son adresse.");
  }

  /** Enregistrer impossible (enregistrement en cours, ou rien à enregistrer) : même condition partout (barre, mini-barre, menu). */
  const enregistrementImpossible = etat.etat === "enregistrement" || etat.etat === "enregistree";
  /** Nouvelle carte : composition neuve (caméra gardée), plus de carte ouverte ; même fonction pour Mes cartes et le menu. */
  function nouvelleCarte() { setCarte(null); setComposition(compositionNeuve(composition.camera)); setEtatForce(null); ecrireLocal(CLE_DERNIERE_CARTE, null); }

  /** Miniature de la carte affichée (GEO-128) ; le globe de Source n'est pas cette carte : aucune image. */
  function miniatureCourante(): { miniature?: string } {
    const image = globeSourceActif || etatMoteur.cas !== "pret" ? null : moteur.current?.miniature() ?? null;
    return image ? { miniature: image } : {};
  }

  async function enregistrer() {
    // Carte jamais enregistrée : la saisie du titre s'ouvre et referme le panneau de la mini-barre ouvert.
    if (!carte) { setPanneauMini(null); setResultats(null); setAvisRecherche(null); setVolet("cartes"); if (estTelephone()) setPanneauOuvert(false); return; }
    setEtatForce({ etat: "enregistrement" });
    try {
      const c = await api.reviserCarte(carte.id, { revisionAttendue: carte.revision, composition, ...miniatureCourante() });
      setCarte(c); setComposition(c.composition); setEtatForce(null);
      setAnnonce("Carte enregistrée.");
    } catch (e) {
      if (e instanceof ErreurGeoData && e.code === "revision_conflict") setEtatForce({ etat: "conflit", revisionCourante: Number(e.corps["revisionCourante"]) });
      else setEtatForce({ etat: "erreur", message: message(e) });
    }
  }

  async function lancerRecherche() {
    const q = recherche.trim();
    if (q.length < 2) return;
    setConsigneEcartee(true);
    setAvisRecherche(null);
    try {
      const r = await api.rechercher(q);
      setResultats(r.resultats);
      if (r.avertissement) setAvisRecherche(r.avertissement.message);
      else if (!r.resultats.length) setAvisRecherche("Aucun résultat dans les couches consultables. Pour des coordonnées, écrivez « lon -7.6 lat 33.5 ».");
    } catch (e) { setAvisRecherche(message(e)); setResultats([]); }
  }

  function choisirResultat(r: ResultatRecherche) {
    setResultats(null);
    if (r.type === "coordonnees") { allerParPersonne({ lon: r.point.lon, lat: r.point.lat, zoom: Math.max(composition.camera.zoom, ZOOM_POINT) }); setAnnonce(`Carte centrée sur ${r.libelle}.`); return; }
    const e = empriseDe(r.emprise.coordinates);
    if (e) allerParPersonne({ emprise: e });
    const c = couchesConnues.get(r.coucheId);
    if (c && !composition.couches.some((k) => k.coucheId === c.id)) setComposition((x) => ajouterCouche(x, c.id, c.version.id, c.styleDefaut));
    setSelection({ coucheId: r.coucheId, code: r.code });
    void ouvrirFiche(r.coucheId, r.code);
    // Téléphone : la barre de recherche couvrirait la fiche ; le texte saisi est gardé.
    if (estTelephone()) basculerRecherche(false);
  }

  /**
   * Barre territoriale (lot H) : une unité du découpage en base devient le niveau courant — chemin = ses ancêtres puis
   * elle, carte cadrée sur son emprise, contour tracé ; les couches à codes du même découpage sont filtrées (lot B).
   */
  async function allerUnite(code: string, rang?: number, versionId?: string): Promise<boolean> {
    if (!versionId && !paysCourant) return false;
    const navigation = ++navigationTerritoriale.current;
    try {
      // Depuis une fiche, l'unité est retrouvée par la version de sa couche : son pays peut différer du pays affiché.
      const u = versionId ? await api.uniteTerritorialeDeVersion(versionId, code, rang) : await api.uniteTerritoriale(paysCourant!, code, rang);
      if (navigation !== navigationTerritoriale.current) return true;
      if (u.pays !== paysCourant) { setPaysCourant(u.pays); ecrireLocal("geodata.pays", u.pays); }
      setChemin([...u.ancetres, u].map((e) => ({ coucheId: "", rang: e.rang, code: e.code, nom: e.nom })));
      setContourTerritoire(u);
      allerParPersonne({ emprise: u.emprise as [number, number, number, number] });
      setAnnonce(`Niveau : ${u.nom}`);
      return true;
    } catch (e) {
      if (navigation !== navigationTerritoriale.current) return true;
      setAnnonce(message(e));
      return false;
    }
  }
  /** Retour au pays entier : chemin vide, contour retiré, carte cadrée sur l'ensemble du premier niveau. */
  async function allerAuPays() {
    const navigation = ++navigationTerritoriale.current;
    setChemin([]);
    setContourTerritoire(null);
    const p = paysListe?.find((x) => x.code === paysCourant);
    setAnnonce(`Niveau : ${p?.nom ?? ""}`);
    if (!paysCourant) return;
    try {
      const { unites } = await api.unitesTerritoriales(paysCourant, null);
      if (navigation !== navigationTerritoriale.current || !unites.length) return;
      const e = unites.reduce<[number, number, number, number]>((m, u) => [Math.min(m[0], u.emprise[0]), Math.min(m[1], u.emprise[1]), Math.max(m[2], u.emprise[2]), Math.max(m[3], u.emprise[3])], [...unites[0]!.emprise] as [number, number, number, number]);
      allerParPersonne({ emprise: e });
    } catch { /* cadrage seulement */ }
  }
  /**
   * Remonter à une longueur de chemin donnée. Une étape venue du découpage en base est rejouée par la base (contour,
   * emprise) ; une étape lue dans les couches (repli du lot B), ou une base qui ne répond plus, ramène au chemin tronqué,
   * cadré sur l'emprise de l'entité : « Retour » a toujours un effet.
   */
  async function remonterA(longueur: number) {
    if (longueur <= 0) { await allerAuPays(); return; }
    const cible = chemin[longueur - 1]!;
    if (!cible.coucheId && (await allerUnite(cible.code, cible.rang))) return;
    setChemin(chemin.slice(0, longueur));
    setContourTerritoire(null);
    setAnnonce(`Niveau : ${cible.nom}`);
    if (cible.coucheId) {
      try { const f = await api.fiche(cible.coucheId, cible.code); const em = empriseDe(f.emprise.coordinates); if (em) allerParPersonne({ emprise: em }); } catch { /* cadrage seulement */ }
    }
  }
  /** Choix dans la barre : `index` = niveau (0 = premier) ; code null = revenir au niveau au-dessus de ce rang. */
  function choisirTerritoire(index: number, code: string | null, rang?: number) {
    if (code) { void allerUnite(code, rang); return; }
    void remonterA(index);
  }
  function changerPays(code: string) {
    navigationTerritoriale.current++;
    if (sourceActive.current) effacerSelection();
    setPaysCourant(code);
    ecrireLocal("geodata.pays", code);
    setChemin([]);
    setContourTerritoire(null);
  }
  /** Rang (en base) des enfants directs d'une entité dans le découpage ; null si elle n'en a pas. */
  const rangEnfants = (code: string): RangAdministratif | null => {
    const rs = (decoupage.enfants.get(code) ?? []).map((c) => decoupage.rang.get(c) ?? 0).filter((r) => r > 0);
    return rs.length ? Math.min(...rs) : null;
  };
  const paysDe = (c: CoucheRecue) => c.niveauAdministratif?.pays ?? null;
  /** Couche du niveau des enfants (rang lu en base) : dans la composition, sinon au catalogue (ajoutée alors à la carte). */
  function coucheEnfant(f: FicheRecue): { id: string; aAjouter: CoucheRecue | null } | null {
    const r = rangEnfants(f.code);
    if (r === null) return null;
    const dans = composition.couches.find((k) => { const c = couchesConnues.get(k.coucheId); return rangs.get(k.coucheId) === r && !!c && paysDe(c) === paysDe(f.couche); });
    if (dans) return { id: dans.coucheId, aAjouter: null };
    const c = catalogue?.find((x) => x.typeGeometrie !== "raster" && x.niveauAdministratif?.rang === r && paysDe(x) === paysDe(f.couche));
    return c ? { id: c.id, aAjouter: c } : null;
  }
  /** Subdivisions d'une entité pour sa fiche : couche du niveau de ses enfants, nom du niveau et propriété du parent. */
  const subdivisionsDe = (f: FicheRecue) => {
    const r = rangEnfants(f.code);
    const n = decoupage.niveaux.find((x) => x.rang === r);
    const parent = f.couche.niveauAdministratif;
    const c = r === null ? null : catalogue?.find((x) => x.typeGeometrie !== "raster" && x.niveauAdministratif?.rang === r && paysDe(x) === paysDe(f.couche));
    return c && n && parent ? { couche: c, niveau: n.pluriel, propriete: parent.code, codes: decoupage.enfants.get(f.code) ?? [] } : null;
  };
  const rangDe = (f: FicheRecue | null) => (f ? rangs.get(f.couche.id) ?? f.couche.niveauAdministratif?.rang ?? null : null);
  /** Nom (pluriel) du niveau des enfants de l'entité, lu dans le découpage en base — jamais dans le code. */
  const nomNiveauEnfant = (f: FicheRecue): string | null => {
    const n = decoupage.niveaux.find((x) => x.rang === rangEnfants(f.code))?.pluriel;
    return n ? n.charAt(0).toLowerCase() + n.slice(1) : null;
  };
  const descentePossible = (f: FicheRecue | null): RangAdministratif | null => {
    const r = rangDe(f);
    return f && r && rangEnfants(f.code) !== null && coucheEnfant(f) ? r : null;
  };
  /** Chemin complet jusqu'à une entité : ses ancêtres viennent des liens en base, rangés dans les couches de la carte. */
  function cheminVers(e: EtapeNiveau): EtapeNiveau[] {
    const etapes = [e];
    for (const code of ancetresDe(e.code, decoupage.parents)) {
      const rang = decoupage.rang.get(code);
      const couche = couchesNiveau.find((c) => c.rang === rang);
      if (!couche || !rang) continue;
      etapes.unshift({ coucheId: couche.coucheId, rang, code, nom: unitesNiveaux.get(couche.coucheId)?.find((u) => u.code === code)?.nom ?? code });
    }
    return etapes;
  }
  function descendre(f: FicheRecue) {
    const r = descentePossible(f);
    if (!r) return;
    const enfant = coucheEnfant(f)!;
    if (enfant.aAjouter) { const c = enfant.aAjouter; connaitre([c]); setComposition((x) => ajouterCouche(x, c.id, c.version.id, c.styleDefaut)); }
    if (!composition.couches.some((k) => k.coucheId === f.couche.id)) setComposition((x) => ajouterCouche(x, f.couche.id, f.couche.version.id, f.couche.styleDefaut));
    // L'entité est cherchée dans le découpage en base (barre territoriale) ; à défaut, le chemin se lit des couches.
    void allerUnite(f.code, r, f.couche.version.id).then((trouvee) => {
      if (trouvee) return;
      const e: EtapeNiveau = { coucheId: f.couche.id, rang: r, code: f.code, nom: f.nom ?? f.code };
      setChemin(cheminVers(e));
      const em = empriseDe(f.emprise.coordinates);
      if (em) allerParPersonne({ emprise: em });
      setAnnonce(`Niveau : ${e.nom}`);
    });
  }
  const remonter = () => { if (chemin.length) void remonterA(chemin.length - 1); };
  // Raccourcis de la navigation par niveaux, sur toute la page (le focus peut être sur le corps après un clic) :
  // Alt+↑ remonte, Alt+↓ descend dans l'entité de la fiche ouverte ; jamais pendant une saisie.
  const raccourcisNiveaux = useRef<(e: globalThis.KeyboardEvent) => void>(() => undefined);
  raccourcisNiveaux.current = (e) => {
    // Table unique des raccourcis (P3, `raccourcis.ts`) : la commande d'une touche dépend du contexte, jamais d'une cascade.
    const cible = e.target as HTMLElement | null;
    const commande = commandeDeTouche(e, {
      saisie: !!cible?.closest("input, select, textarea, [contenteditable='true']"),
      dansRecherche: !!cible?.closest("[data-gd-recherche-flottante]"),
      carteDisponible: !erreurCarte,
      ficheOuverte: volet === "fiche" && !!fiche, dossierPret: volet === "collection" && dossierPret(),
      niveauChoisi: chemin.length > 0,
      descentePossible: volet === "fiche" && !!fiche && !!descentePossible(fiche),
      diagrammeOuvert: !!document.querySelector("dialog.gd-diagramme[open]"),
    });
    if (!commande || (commande === "colorgram" && !colorgram)) return;
    e.preventDefault();
    const actions: Record<CommandeClavier, () => void> = {
      "imprimer-fiche": () => { if (volet === "collection") { if (!imprimerDossier()) setAnnonce(AVIS_DOSSIER_BLOQUE); return; } const refus = refusImpressionFiche(fiche!); if (refus) setAnnonce(refus); else if (!imprimerFiche()) setAnnonce(AVIS_IMPRESSION_BLOQUEE); },
      "mini-carte": basculerMiniCarte,
      imprimer: imprimerCarte,
      recherche: () => basculerRecherche(!rechercheOuverte),
      libelles: basculerLibelles,
      synthese: basculerSynthese,
      regrouper: basculerRegroupements,
      lien: () => setCopieAdresse((v) => !v),
      "carte-seule": afficherCarteSeule,
      couches: basculerCouches,
      enregistrer: () => { if (!enregistrementImpossible) void enregistrer(); },
      pastilles: basculerPastilles,
      "plan-satellite": basculerPlanSatellite,
      zone: basculerFiltreZone,
      emplacements: basculerEmplacements,
      terrain: basculerTerrain,
      // Sans carte (P7) : l'outil s'ouvre avec sa saisie de coordonnées, qui reçoit le focus.
      altitude: () => { if (erreurCarte) { choisirOutil("altitude"); focaliserSaisie(); } else basculerOutilTerrain("altitude"); },
      profil: () => { if (erreurCarte) { choisirOutil("profil"); focaliserSaisie(); } else basculerOutilTerrain("profil"); },
      remonter,
      descendre: () => descendre(fiche!),
      "aide-raccourcis": () => setAideRaccourcis(true),
      site: basculerSite,
      colorgram: basculerColorgram,
      "vue-3d": basculerVue3D,
      "site-prive": basculerSitePrive,
      champs: basculerChamps,
      decouper: decouperZone,
      // GDE-L05 : même effet que le bouton Exporter du diagramme ouvert, inactif tant que la révision n'est pas enregistrée.
      "exporter-diagramme": () => {
        const bouton = document.querySelector<HTMLButtonElement>("dialog.gd-diagramme[open] [data-gd-exporter-diagramme]");
        if (bouton && !bouton.disabled) bouton.click();
        else setAnnonce("Enregistrez le diagramme avant de l'exporter.");
      },
    };
    actions[commande]();
  };
  useEffect(() => {
    const ecouter = (e: globalThis.KeyboardEvent) => raccourcisNiveaux.current(e);
    window.addEventListener("keydown", ecouter);
    return () => window.removeEventListener("keydown", ecouter);
  }, []);

  // Une coloration choisie à la main l'emporte : la coloration selon l'indicateur de cette couche est coupée (D-GD-55).
  /** Style ouvert par un lien (GEO-051) : `?style=<identifiant>`, relu avec les droits du lecteur ; retiré de l'adresse à la fermeture. */
  const [styleLien, setStyleLien] = useState<string | null>(() => new URLSearchParams(window.location.search).get("style"));
  // Le style du lien se lit dans les Couches : l'onglet s'ouvre une fois, à l'arrivée.
  useEffect(() => { if (styleLien) ouvrirOnglet("couches"); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  const fermerLienStyle = () => {
    const p = new URLSearchParams(window.location.search);
    p.delete("style");
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${p.size ? `?${p}` : ""}${window.location.hash}`);
    setStyleLien(null);
  };
  const changerStyle = (id: string, s: StyleCouche) => { setComposition((c) => definirStyle(c, id, s)); setColorationsCoupees((m) => new Set(m).add(id)); };
  /** Réunion des indicateurs des couches vectorielles du catalogue (rubrique « Indicateurs », D-GD-31). */
  const indicateursCatalogue = useMemo(() => unionIndicateurs((catalogue ?? []).filter((c) => c.typeGeometrie !== "raster")), [catalogue]);
  /**
   * Choix d'un indicateur dans la rubrique du catalogue (D-GD-31, D-GD-32) : il devient actif sur toutes les couches chargées
   * qui le portent, valeurs affichées (case « Afficher l'indicateur » cochée) ; la coloration des couches ne change jamais.
   */
  const choisirIndicateur = (i: IndicateurRecu) => {
    setIndicateurActif(cleIndicateur(i));
    setIndicateursMasques(new Set());
    setAnnonce(`Indicateur « ${i.titre} » actif : ses valeurs s'affichent sur les couches qui le portent.`);
  };
  /** Case « Afficher l'indicateur » d'une couche : décochée, les valeurs sont masquées, l'indicateur reste mémorisé. */
  const afficherIndicateur = (id: string, afficher: boolean) => setIndicateursMasques((m) => { const n = new Set(m); if (afficher) n.delete(id); else n.add(id); return n; });
  /** Case « Colorer selon l'indicateur » d'une couche (D-GD-55). */
  /** Classes et couleurs d'une couche (D-GD-62) ; chaque réglage se ramène par « Annuler le dernier réglage ». */
  const [pasClassement, setPasClassement] = useState<ReadonlyMap<string, readonly PasClassement[]>>(new Map());
  useEffect(() => setPasClassement(new Map()), [carte?.id]);
  const reglerClasses = (id: string, r: ReglageClasses | undefined, geste?: string) => {
    const avant = composition.couches.find((k) => k.coucheId === id)?.classement;
    setPasClassement((m) => new Map(m).set(id, retenirPas(m.get(id) ?? [], avant, geste)));
    setComposition((c) => definirClassement(c, id, r));
  };
  const annulerClasses = (id: string) => {
    const pas = pasClassement.get(id) ?? [];
    const dernier = pas.at(-1);
    if (!dernier) return;
    setPasClassement((m) => new Map(m).set(id, pas.slice(0, -1)));
    setComposition((c) => definirClassement(c, id, dernier.avant));
  };
  const classements = useMemo(() => new Map([...colorations].map(([id, c]) => [id, [...(valeurs.get(c.indicateur.id)?.values() ?? [])]])), [colorations, valeurs]);
  const colorerIndicateur = (id: string, colorer: boolean) => setColorationsCoupees((m) => { const n = new Set(m); if (colorer) n.delete(id); else n.add(id); return n; });
  // Une couche retirée (ou une nouvelle carte) oublie son masquage : rechargée, elle repart avec la case cochée.
  useEffect(() => {
    const presentes = new Set(composition.couches.map((k) => k.coucheId));
    if ([...indicateursMasques].some((id) => !presentes.has(id))) setIndicateursMasques(new Set([...indicateursMasques].filter((id) => presentes.has(id))));
    setPasClassement((m) => pasDesPresentes(m, presentes));
  }, [composition, indicateursMasques]);
  /** Applique une transition pure des panneaux (P4, `etat/panneaux-ops.ts`). */
  const panneaux = (f: (e: EtatPanneaux) => EtatPanneaux) => { const e = f({ onglet, panneauOuvert, volet }); setOnglet(e.onglet); setPanneauOuvert(e.panneauOuvert); setVolet(e.volet); };
  const ouvrirVolet = (v: Volet) => panneaux((e) => basculerVolet(e, v, estTelephone()));
  const ouvrirOnglet = (o: Onglet) => panneaux((e) => ouvrirOngletPur(e, o, estTelephone()));
  // Bouton « Données » (sur la carte et dans le menu) : ouvre le catalogue rangé par catégorie, ou referme le panneau.
  const basculerDonnees = () => panneaux((e) => basculerOnglet(e, "catalogue", estTelephone()));
  const basculerLibelles = () => {
    const avant = etiquettesToutesAffichees(composition, vectorielles);
    if (!composition.couches.some((k) => k.visible && vectorielles.has(k.coucheId))) return;
    setComposition((c) => basculerToutesEtiquettes(c, vectorielles));
    setAnnonce(avant ? "Libellés masqués" : "Libellés affichés");
  };
  /** Barre du bas (D-GD-52) : carte seule (panneaux et recherche fermés), panneau Couches ouvert ou refermé. */
  const afficherCarteSeule = () => { panneaux(carteSeule); basculerRecherche(false); setColorgramOuvert(false); };
  function montrerCouche(id: string, cible: "legende" | "couches" | "palette") {
    const ongletCible = cible === "legende" ? "legende" : "couches";
    ouvrirOnglet(ongletCible);
    requestAnimationFrame(() => {
      const cle = CSS.escape(id);
      const selecteur = cible === "legende" ? `[data-gd-legende-couche="${cle}"]`
        : cible === "palette" ? `[data-gd-couche-active="${cle}"] [data-gd-ouvrir-palette]`
        : `[data-gd-voir-legende="${cle}"]`;
      const element = racine.current?.querySelector<HTMLElement>(selecteur);
      (element ?? racine.current?.querySelector<HTMLElement>(`#gd-onglet-${ongletCible}`))?.focus();
    });
  }
  function basculerColorgram() {
    if (colorgramOuvert) {
      fermerColorgram();
      return;
    }
    // Un seul volet à la fois : le site en cours de dessin se ferme par sa propre voie, qui abandonne le tracé.
    if (volet === "site-prive") basculerSitePrive(); else setVolet(null);
    if (estTelephone()) afficherCarteSeule();
    setColorgramOuvert(true);
  }
  const basculerCouches = () => panneaux((e) => basculerOnglet(e, "couches", estTelephone()));
  const basculerLegende = () => panneaux((e) => basculerOnglet(e, "legende", estTelephone()));
  /** Tracé terminé, dessiné sur la carte ou saisi au clavier (P7) : mêmes suites, aucune écriture hors zone et annotation. */
  const finirTrace = (o: OutilCarte, s: readonly [number, number][], provenance: "dessin" | "coordonnees") => {
    // Outils du terrain (TER-05) : le résultat s'affiche dans le panneau Terrain, aucun tracé n'est gardé ici.
    if (outilTerrain(o)) { setTrace(null); terrainRef.current.surTrace(o, s); return; }
    // Contour du site (SU-3) : il va au volet « Site de projet », jamais aux zones d'étude.
    if (dessinSiteRef.current && o === "zone") { setTrace(null); setTraceSite([...s]); setDessinSite(false); setOutil("navigation"); return; }
    setTrace({ outil: o, sommets: [...s], provenance, termine: true }); if (outilQuiEnregistre(o)) setTracePret({ outil: o, sommets: [...s], provenance });
  };
  finirTraceRef.current = finirTrace;
  /** Tracé saisi au clavier : le tracé en cours sur la carte est abandonné, puis le tracé saisi suit le chemin commun. */
  const tracerParCoordonnees = (t: TraceSaisi) => { moteur.current?.annulerTrace(); finirTrace(t.outil, t.sommets, "coordonnees"); moteur.current?.montrerMesure?.(t.outil, t.sommets); };
  useEffect(() => {
    const b = brouillonJeu.current;
    if (!b || !zones.some((z) => z.nature === "zone" && !b.zonesConnues.includes(z.id))) return;
    setOnglet("disposition"); setPanneauOuvert(true);
    if (estTelephone()) setVolet(null);
  }, [zones]);
  const choisirOutil = (o: OutilCarte) => { setOutil(o); const v = voletDeOutil(o); if (v) { setConsigneEcartee(true); setVolet(v); if (estTelephone()) setPanneauOuvert(false); } };
  /** Panneau Terrain (TER-05, Alt+H) ; altitude au point (Alt+O) et profil (Alt+U) : outils de la carte, panneau ouvert. */
  const basculerTerrain = () => { if (volet === "terrain") { setVolet(null); if (outilTerrain(outil)) setOutil("navigation"); } else afficherVolet("terrain"); };
  /** « Emplacements Projets » (Alt+J) : volet des emplacements à ouvrir dans la Planche. */
  // Analyse de site (P13, UX-6) : « Que sait-on d'ici ? » — lieu = fiche ouverte, sinon centre de la carte, sinon
  // coordonnées saisies dans le volet. Cinq lectures au plus, toutes en base ; rien n'est écrit, rien n'est estimé.
  const lireSite = (lieu: { lon: number; lat: number; libelle: string }) => {
    setSite({ etat: "chargement", lieu });
    void calculs.lancer("site", (signal) => lectureDuSite(lieu, signal)).issue.then((i) => {
      if (i.etat === "ecartee") return;
      if (i.etat === "erreur") {
        setSite(null);
        setAnnonce(message(i.erreur));
        return;
      }
      setSite({ etat: "ok", lieu, lecture: i.valeur });
      setAnnonce("Lecture du site terminée.");
    });
  };
  const lectureDuSite = async (lieu: { lon: number; lat: number; libelle: string }, signal: AbortSignal) => {
    const rep = <T,>(x: Promise<T>): Promise<Reponse<T>> => x.then((valeur) => ({ ok: true as const, valeur }), (e: unknown) => ({ ok: false as const, erreur: message(e) }));
    const points = composition.couches.filter((k) => k.visible && couchesPoints.has(k.coucheId)).map((k) => k.coucheId).slice(0, 20);
    const unitesP = paysCourant ? rep(api.unitesAuPoint(paysCourant, lieu.lon, lieu.lat, signal).then((r) => r.unites.map((u) => ({ code: u.code, nom: u.nom, rang: u.rang, coucheId: u.coucheId, versionId: u.versionId })))) : Promise.resolve(null);
    const servicesP = points.length ? rep(api.proximitePoint(lieu.lon, lieu.lat, RAYON_SITE_M, points, signal).then((r) => r.couches.map((c) => (c.accessible && c.version ? { ...c, version: c.version } : { coucheId: c.coucheId, accessible: false as const, titre: couchesConnues.get(c.coucheId)?.titre ?? c.coucheId })))) : Promise.resolve({ ok: true as const, valeur: [] });
    // Grilles affichées (I3 / I6) : valeur au point, chacune rattachée à sa version ; une couche refusée n'est jamais 0.
    const grillesAffichees = composition.couches.filter((k) => k.visible && rasters.has(k.coucheId)).map((k) => k.coucheId).slice(0, 10);
    const grillesP = grillesAffichees.length ? rep(Promise.all(grillesAffichees.map((id) => api.valeurRaster(id, Number(lieu.lon.toFixed(6)), Number(lieu.lat.toFixed(6)), signal).then(
      (v) => (v.version ? { coucheId: id, accessible: true as const, titre: couchesConnues.get(id)?.titre ?? id, grandeur: v.grandeur, unite: v.unite, valeur: v.valeur, motif: v.motif ?? null, classe: v.classe, version: v.version } : { coucheId: id, accessible: false as const, titre: couchesConnues.get(id)?.titre ?? id }),
      (e: unknown) => { if (e instanceof ErreurGeoData && (e.statut === 404 || e.statut === 403)) return { coucheId: id, accessible: false as const, titre: couchesConnues.get(id)?.titre ?? id }; throw e; })))) : Promise.resolve({ ok: true as const, valeur: [] });
    const terrainP = rep(api.terrainPoint(lieu.lon, lieu.lat, "MNT", signal).then(async (t) => (t.disponible ? { disponible: true as const, altitude: t.altitude, produit: "MNT", source: { versionId: t.source.versionId, titre: t.source.titre, attribution: t.source.attribution, licence: t.source.licence.nom, date: t.source.date, ...(await droitsRelief(t.source.versionId, lieu)) } } : { disponible: false as const, motif: t.motif, ...(t.absence && { absence: t.absence }) })));
    const unites = await unitesP;
    const fine = unites?.ok ? [...unites.valeur].sort((a, b) => b.rang - a.rang)[0] : undefined;
    const [fiche, prix, services, terrainLu, grilles] = await Promise.all([
      fine ? rep(api.fiche(fine.coucheId, fine.code, signal).then((f) => ({ indicateurs: f.indicateurs.map((i) => ({ titre: i.titre, unite: i.unite || null, periode: i.periode, valeur: lireValeur(i.valeur, i.motifAbsence) })), version: f.couche.version }))) : Promise.resolve(null),
      // Prix : une route absente (module non activé) vaut « aucune source de prix publiée », jamais une valeur. Les
      // territoires qui contiennent le lieu sont lus du plus fin au plus global : la première édition trouvée garde son
      // périmètre réel (une édition de la commune n'est jamais attribuée à l'arrondissement).
      fine && unites?.ok ? (async () => {
        for (const u of [...unites.valeur].sort((a, b) => b.rang - a.rang)) {
          const r = await api.prixAgregats(u.code, signal);
          if (r.editions.length) return { ok: true as const, valeur: r.editions.map((x) => ({ versionId: x.versionId, coucheId: x.coucheId, libelle: x.libelle, editeur: x.editeur, periode: typeof x.periode === "string" ? x.periode : x.periode ? `${x.periode.debut} – ${x.periode.fin}` : null, attribution: x.attribution, licence: x.licence, perimetre: { code: u.code, nom: u.nom } })) };
        }
        return { ok: true as const, valeur: [] };
      })().catch((e: unknown) => (e instanceof ErreurGeoData && e.statut === 404 ? { ok: true as const, valeur: [] } : { ok: false as const, erreur: message(e) })) : Promise.resolve(null),
      servicesP, terrainP, grillesP,
    ]);
    // Droits des versions de territoires et de prix (GWS-475) : lus par leur couche ; une couche refusée reste « non lue ».
    const versions = await versionsParCouche([...(unites?.ok ? unites.valeur : []), ...(prix?.ok ? prix.valeur : [])]);
    return assemblerLectureSite({ versions, entree: { nature: "point", repere: "geographic", crs: "EPSG:4326", point: { lon: lieu.lon, lat: lieu.lat }, rayonM: RAYON_SITE_M }, maintenant: new Date(), unites, fiche, services, prix, grilles, terrain: terrainLu });
  };
  const lieuParDefaut = (): { lon: number; lat: number; libelle: string } | null => {
    if (volet === "fiche" && fiche) return { lon: fiche.centre.coordinates[0], lat: fiche.centre.coordinates[1], libelle: fiche.nom ?? fiche.code };
    if (!erreurCarte) return { lon: composition.camera.lon, lat: composition.camera.lat, libelle: "Centre de la carte" };
    return null;
  };
  const basculerSite = () => {
    if (volet === "site") { setVolet(null); return; }
    setConsigneEcartee(true);
    const lieu = lieuParDefaut();
    afficherVolet("site");
    if (lieu) lireSite(lieu);
  };
  /** Référence du site (P14) : renvoi aux versions lues, aucune valeur ; copiée dans le presse-papiers. */
  const copierReferenceSite = async (): Promise<string> => {
    if (site?.etat !== "ok") return "Aucune lecture à référencer.";
    const ref = constituerReferenceSite(site.lecture, espace?.capacites ?? [], new Date());
    // Dernière référence constituée, lisible par la recette (aucune donnée envoyée).
    (window as unknown as { __referenceSite?: unknown }).__referenceSite = ref;
    try { await navigator.clipboard.writeText(JSON.stringify(ref, null, 2)); } catch { return "Copie refusée par le navigateur."; }
    return `Référence du site copiée : ${accord(ref.lectures.length, "lecture")}, ${accord(ref.exclusions.length, "exclusion")}.`;
  };
  /** « Site de projet » (Alt+B, SU-3) : site de l'étude, import KML / KMZ privé, périmètres déclarés. */
  const basculerSitePrive = () => { if (volet === "site-prive") { setVolet(null); if (dessinSite) { moteur.current?.annulerTrace(); setDessinSite(false); setOutil("navigation"); } } else { setConsigneEcartee(true); afficherVolet("site-prive"); } };
  // Quitter le volet du site (Fermer, autre volet) met fin au dessin du site : les zones d'étude suivantes ne sont plus captées.
  useEffect(() => { if (volet !== "site-prive" && dessinSiteRef.current) { moteur.current?.annulerTrace(); setTrace(null); setDessinSite(false); setOutil("navigation"); } }, [volet]);
  const dessinerSite = () => { setTraceSite(null); setTrace(null); setTracePret(null); setDessinSite(true); setOutil("zone"); };
  const annulerDessinSite = () => { moteur.current?.annulerTrace(); setTrace(null); setDessinSite(false); setOutil("navigation"); };
  // Chaque ouverture du volet a ses propres rappels. Une réponse après fermeture
  // ne doit pas invalider la relecture du site actif par la page.
  const sessionVolet = useMemo(() => ({ ouverte: false, garde: null as boolean | null }), [volet]);
  useLayoutEffect(() => {
    if (volet !== "site-prive") return;
    sessionVolet.ouverte = true;
    lectureSite.current++;
    setSiteSource(null);
    return () => { sessionVolet.ouverte = false; setApercuPrive(false); };
  }, [sessionVolet, volet]);
  const surGardeSite = useCallback((actif: boolean) => {
    if (!sessionVolet.ouverte) return;
    // Activation explicite dans le volet sur fond neutre (parcours SU-7).
    setApercuPrive(sessionVolet.garde === false && actif && compositionCourante.current.fond === "neutre");
    sessionVolet.garde = actif;
    lectureSite.current++;
    setSiteSource(null);
    setSitePriveActif(actif);
  }, [sessionVolet]);
  const surAffichageSite = useCallback((a: AffichageSitePrive | null) => {
    if (sessionVolet.ouverte) setAffichageSitePrive(a);
  }, [sessionVolet]);
  /** « Champs et récits » (SU-6c, Alt+F) : couches de champ qualifiées et lecteur de récit. */
  const basculerChamps = () => { if (volet === "champs") setVolet(null); else afficherVolet("champs"); };
  const surAffichageChamp = useCallback((a: AffichageChamp | null) => moteur.current?.afficherChamp(a), []);
  const champCarte = useChampCarte(surAffichageChamp, (sessionColorgram?.applied as PaletteV1 | undefined) ?? null);
  champTouche.current = champCarte.lisible ? champCarte.setPoint : null;
  const surVueRecit = useCallback((v: { centre: readonly [number, number]; zoom: number; cap?: number }) => allerParPersonne({ lon: v.centre[0], lat: v.centre[1], zoom: v.zoom, ...(v.cap === undefined ? {} : { cap: v.cap }) }), [allerParPersonne]);
  const basculerEmplacements = () => { if (volet === "emplacements") setVolet(null); else afficherVolet("emplacements"); };
  const basculerOutilTerrain = (o: "altitude" | "profil") => choisirOutil(outil === o ? "navigation" : o);
  const localiser = () => {
    if (!navigator.geolocation) return setAnnonce("Localisation indisponible dans ce navigateur.");
    navigator.geolocation.getCurrentPosition((pos) => allerParPersonne({ lon: pos.coords.longitude, lat: pos.coords.latitude, zoom: 13 }), () => setAnnonce("Localisation refusée ou indisponible."), { timeout: 10_000 });
  };
  const basculerPleinEcran = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else if (racine.current?.requestFullscreen) racine.current.requestFullscreen().catch(() => setAnnonce("Le plein écran est refusé par ce navigateur."));
    else setAnnonce("Le plein écran est indisponible dans ce navigateur.");
  };
  const LIBELLES_VOLETS: Record<"donnees" | "cartes" | "etudes" | "import" | "export", string> = { donnees: "Données", cartes: "Mes cartes", etudes: "Études", import: "Importer", export: "Exporter" };
  /** Section d'Études à ouvrir par un lien, jusqu'à ce que le volet l'ait ouverte. */
  const [demandeEtudes, setDemandeEtudes] = useState<SectionEtudes | null>(null);
  const ouvrirEtudes = (section: SectionEtudes) => { setDemandeEtudes(section); afficherVolet("etudes"); };
  useEffect(() => { const section = sectionDeAdresse(window.location.search); if (section) ouvrirEtudes(section); }, []);
  /** Ouvre un volet (sans bascule) ; sur téléphone, un seul panneau à la fois. */
  const afficherVolet = (v: Volet) => { setColorgramOuvert(false); setVolet(v); if (estTelephone()) setPanneauOuvert(false); };
  const ouvrirCollection = (m: ModeCollection) => { setModeCollection(m); afficherVolet("collection"); };
  const enregistrerCollection = async () => { try { await collection.enregistrer(); setAnnonce("Collection enregistrée."); } catch (e) { setAnnonce(message(e)); } };
  /**
   * Rubrique « Cartes » du menu ☰ (D-GD-36) : chaque entrée appelle une fonction existante ; une entrée sans fonction
   * existante est affichée désactivée, « bientôt » (aucun comportement inventé).
   */
  const administrateurGeoData = espace?.capacites.includes("gerer-gabarits-contexte") ?? false;
  const gereRoles = espace?.capacites.includes("gerer-roles") ?? false;
  const activeSources = espace?.capacites.includes("autoriser-acquisition") ?? false;
  const responsablePublication = espace?.capacites.includes("publier-version") ?? false;
  const MENU_CARTES: { cle: string; titre: string; entrees: { cle: string; libelle: string; action?: () => void; desactive?: boolean; volet?: string }[] }[] = [
    { cle: "mes-cartes", titre: "Mes cartes", entrees: [
      { cle: "nouveau", libelle: "Nouveau", action: () => { nouvelleCarte(); setAnnonce("Nouvelle carte."); } },
      { cle: "ouvrir", libelle: "Ouvrir", action: () => { setEnregistrerSousCarte(false); afficherVolet("cartes"); }, volet: "cartes" },
      { cle: "partager", libelle: "Partager", desactive: !carte, volet: "partage", ...(partage ? { action: () => afficherVolet("partage") } : {}) },
      { cle: "enregistrer", libelle: "Enregistrer", action: () => void enregistrer(), desactive: enregistrementImpossible },
      { cle: "enregistrer-sous", libelle: "Enregistrer sous", action: () => { setEnregistrerSousCarte(!!carte); afficherVolet("cartes"); } },
    ] },
    { cle: "collection", titre: "Collection", entrees: [
      { cle: "nouveau", libelle: "Nouveau", action: () => ouvrirCollection("nouveau") },
      { cle: "ouvrir", libelle: "Ouvrir", action: () => ouvrirCollection("ouvrir") },
      { cle: "enregistrer", libelle: "Enregistrer", action: () => void enregistrerCollection(), desactive: !collection.ouverte || collection.enCours },
      { cle: "enregistrer-sous", libelle: "Enregistrer sous", action: () => ouvrirCollection("enregistrer-sous"), desactive: !collection.ouverte || collection.enCours },
      { cle: "dossier", libelle: "Exporter ou imprimer", action: () => ouvrirCollection("dossier"), desactive: !collection.ouverte || collection.enCours },
      { cle: "partager", libelle: "Partager", desactive: !collection.ouverte, volet: "partage-collection", ...(partage ? { action: () => afficherVolet("partage-collection") } : {}) },
    ] },
    { cle: "fournisseurs", titre: "Fournisseurs", entrees: [
      { cle: "nouveau", libelle: "Nouveau (ajouter un fournisseur)", action: () => window.location.assign("/parametres#settings-fournisseurs-ajouter") },
      { cle: "gerer", libelle: "Gérer", action: () => window.location.assign("/parametres#settings-fournisseurs") },
    ] },
    // T12-4 : écran de l'administrateur GeoData (capacité lue du serveur ; le serveur refuse l'écriture aux autres).
    // Chaque compte n'y voit que les écrans de ses rôles.
    ...(administrateurGeoData || gereRoles || responsablePublication || activeSources ? [{ cle: "administration", titre: "Administration GeoData", entrees: [
      ...(administrateurGeoData ? [{ cle: "gabarits", libelle: "Gabarits de contexte", action: () => setAdministration("gabarits") }] : []),
      ...(gereRoles ? [{ cle: "roles", libelle: "Rôles GeoData", action: () => setAdministration("roles") }] : []),
      ...(responsablePublication ? [{ cle: "versions", libelle: "Publication des versions", action: () => setAdministration("versions") }] : []),
      ...(responsablePublication ? [{ cle: "emprise", libelle: "Emprise couverte", action: () => setAdministration("emprise") }] : []),
      ...(activeSources ? [{ cle: "sources", libelle: "Sources d'acquisition", action: () => setAdministration("sources") }] : []),
      ...(responsablePublication ? [{ cle: "copie", libelle: "Copie du terrain", action: () => setAdministration("copie") }] : []),
    ] }] : []),
  ];
  const coucheDeTable = coucheTable ? couchesConnues.get(coucheTable) : undefined;
  const couchesPolygones = composition.couches.map((k) => couchesConnues.get(k.coucheId)).filter((c): c is CoucheRecue => !!c && c.typeGeometrie === "polygone");

  /** Image autorisée de la carte (export et impression : même verdict du serveur, D-GD-07). */
  colorgramExportRef.current = colorgram ? { applique: colorgram.session.applied as PaletteV1, fond: fondColorgram,
    // Le contexte OpenStreetMap n'entre pas dans l'image (`masquerTerritoire`) : ses rôles n'y sont pas légendés.
    presents: new Set<Role>(zoneAffichee && !priseImages ? ["studyBoundary"] : []) } : null;
  const imageAutorisee = async (analyseIds: string[], taille: TailleImage | null = null) => {
    // Le globe de Source n'est pas la vue enregistrée de la carte : aucune image sous son nom (revue Codex de #790).
    if (globeSourceActif) throw new Error(AVIS_EXPORT_SOURCE);
    if (!carte) throw new Error("Enregistrez la carte avant de l’exporter.");
    const r = await api.exporter(carte.id, carte.revision, analyseIds, zoneActive?.id ?? null);
    if (r.etat !== "autorise") return { r, png: null };
    function verifierImage() {
      if (!carte || !verdictImageValable(carte, carteCourante.current, compositionCourante.current, r, Date.now())) {
        throw new Error("La carte a changé ou l’autorisation a expiré. Relancez l’export.");
      }
    }
    verifierImage();
    // Moteur absent, ou présent mais sans rendu (contexte perdu, P2) : aucune image tentée.
    if (!moteur.current || etatMoteur.cas !== "pret") throw new Error("Export autorisé, mais la carte n'est pas affichée (WebGL indisponible) : seule la fiche de sources est produite.");
    // Le contour de la barre territoriale est une aide de navigation, hors de la carte enregistrée : il n'entre ni dans
    // l'image ni dans ses attributions (l'export n'autorise que les couches de la carte).
    const m = moteur.current;
    await m.masquerTerritoire(true, r.sitePrive ?? null);
    try {
      const resultat = await composer(m, r, taille);
      verifierImage();
      return resultat;
    } finally {
      await m.masquerTerritoire(false);
    }
  };
  /** Légende portée par l'image, une entrée par couche visible ; interrompt l'export si l'une est indisponible. */
  const legendesExport = () => legendesCarte.map((k) => {
    const c = couchesConnues.get(k.coucheId);
    // Valeurs de l'indicateur actif affichées sur la couche (D-GD-32) : la légende exportée nomme ce que sont ces nombres.
    const i = valeursAffichees.has(k.coucheId) ? indicateursParCouche.get(k.coucheId) : undefined;
    const titre = `${c?.titre ?? k.coucheId}${i ? ` — valeurs affichées : ${i.titre} (${i.unite})${i.periode ? `, ${i.periode}` : ""}` : ""}`;
    // Couche colorée selon l'indicateur actif (D-GD-55) : la légende exportée décrit ces classes, pas le style enregistré.
    if (k.mode === "indicateur") {
      const { indicateur } = k.coloration;
      return { titre: `${c?.titre ?? k.coucheId} — ${indicateur.titre}${indicateur.unite ? ` (${indicateur.unite})` : ""}`, entrees: k.entrees };
    }
    if (k.mode === "simple") return { titre, entrees: null, couleur: k.couleur, opacite: k.opacite, ...(k.dessin ? { dessin: k.dessin } : {}) };
    if (k.mode === "version-indisponible" || (k.mode === "categories" && !k.entrees) || (k.mode === "raster" && !k.raster)) {
      throw new Error(messagesExport.legendeIndisponible);
    }
    if (k.mode === "categories") return { titre, entrees: k.entrees, sansEffectif: true };
    if (k.mode === "raster" && k.raster) return { titre: `${c?.titre ?? k.coucheId} — ${k.raster.grandeur}${k.raster.unite ? ` (${k.raster.unite})` : ""}`, entrees: k.entrees, sansEffectif: true };
    // Ancien style thématique (avant D-GD-32) : plus rendu, la couche est en couleur unie par défaut.
    return { titre, entrees: null, couleur: "#2b8cbe" };
  });
  const composer = async (m: MoteurCarte, r: ExportRecu, taille: TailleImage | null) => {
    const legendes = legendesExport();
    const listes = colorgram?.listesPourExport ? await colorgram.listesPourExport() : { privees: colorgram?.personal ?? null, demonstrations: colorgram?.catalog ?? null };
    const dessiner = async (cadre: CadreImage | null) => {
      const complet = await m.attendreChargement(10_000);
      if (!complet) throw new Error(messagesExport.tuilesIncompletes);
      // Palette, fond et zone relus après les attentes : la légende décrit la carte telle qu'elle est prise.
      const cg = colorgramExportRef.current;
      const palette = cg ? colorgramExporte(cg.applique, cg.fond, LIBELLES_ROLES_COLORGRAM, listes.privees, listes.demonstrations, cg.presents) : null;
      return composerPng({ carte: m.canevas(), titre: carte!.nom, date: new Date(), metresParPixel: m.metresParPixel(), legendes, attributions: r.attributions, revision: r.carteRevision, miniCarte: miniCarte ? m.canevasMiniCarte() : null,
        colorgram: palette, ...(cadre ? { cadre } : {}) });
    };
    const cg = colorgramExportRef.current;
    const cadre = taille && cadrerPng(taille, m.taille(), { legendes, attributions: r.attributions, colorgram: cg ? colorgramExporte(cg.applique, cg.fond, LIBELLES_ROLES_COLORGRAM, listes.privees, listes.demonstrations, cg.presents) : null });
    if (!cadre) return { r, png: await dessiner(null) };
    if ("hauteurMin" in cadre) throw new Error(messagesExport.hauteurMinimale(cadre.hauteurMin));
    return { r, png: await m.avecTaille(cadre.conteneur, cadre.densite, () => dessiner(cadre)) };
  };
  /** Image de l'altitude (GEO-055) : le serveur juge le droit d'export du relief affiché, la légende dit les bandes de la toile prise. */
  const imageAltitude = async () => {
    const versionId = terrain.jeu?.versionId, m = moteur.current;
    if (!versionId || !m || etatMoteur.cas !== "pret" || globeSourceActif) throw new Error("L'altitude n'est pas affichée sur la carte.");
    const accord = await api.autoriserImageTerrain(versionId);
    // Site privé actif : même cadrage arrondi que l'export de la carte (SU-3 C7).
    const arrondir = sitePriveActif;
    if (arrondir) await m.masquerTerritoire(true, { zonesMasquees: [] }, true);
    const prendre = async () => {
      if (!(await m.attendreChargement(10_000))) throw new Error("Le relief n'est pas entièrement chargé : réessayez.");
      const courant = terrainRef.current;
      if (courant.jeu?.versionId !== versionId || !courant.affichage?.altitude.visible) throw new Error("Le relief a changé : relancez l'image.");
      const toile = m.imageTerrain();
      if (!toile) throw new Error("Capture de la carte refusée par le navigateur.");
      return await composerPng({ carte: toile, ratio: toile.width / Math.max(1, m.canevas().clientWidth), titre: accord.titre, date: new Date(), metresParPixel: m.metresParPixel(), revision: null, attributions: [accord.attribution],
        legendes: [{ titre: `Altitude (m), choix d'affichage, opacité ${Math.round(courant.altitude.opacite * 100)} %`, entrees: legendeAltitude(courant.bandes, courant.portee.plage), sansEffectif: true }] });
    };
    let png: Blob;
    try { png = await prendre(); } finally { if (arrondir) await m.masquerTerritoire(false); }
    telecharger(png, "geodata-altitude.png");
    setAnnonce("Image de l'altitude téléchargée.");
  };
  // Images d'un dossier de collection (X-427) : même verdict et même image que l'export, carte après carte.
  const legendesPretes = legendesCarte.every((k) => k.mode !== "version-indisponible" && !((k.mode === "categories" || k.mode === "raster") && !k.entrees) && !(k.mode === "raster" && !k.raster));
  const vuePrise = useRef({ carteId: null as string | null, prete: false, prendre: imageAutorisee });
  vuePrise.current = { carteId: carte?.id ?? null, prendre: imageAutorisee,
    prete: priseImages && legendesPretes && composition.couches.every((k) => !k.visible || (couchesConnues.has(k.coucheId) && (!k.filtre || filtres.has(k.coucheId)))) };
  const motifImagesImpossibles = globeSourceActif ? AVIS_EXPORT_SOURCE
    : etatMoteur.cas !== "pret" ? "La carte n'est pas affichée (WebGL indisponible) : aucune image possible."
      : etat.etat !== "enregistree" && composition.couches.length > 0 ? "Enregistrez d'abord la carte ouverte : ses changements seraient perdus." : null;
  const prendreImages = async (demandes: readonly { id: string; revision: number | null }[], suivi: { renonce(): boolean; image(id: string, r: { png: Blob } | { motif: string }): void }) => {
    if (motifImagesImpossibles) throw new Error(motifImagesImpossibles);
    const avant = { carte, composition, filtres };
    let posee: string | null = carte?.id ?? null, remplacee = false;
    const montrer = (c: CarteRecue | null, k: Composition) => {
      posee = c?.id ?? null;
      setCarte(c); setComposition(k); setEtatForce(null);
      moteur.current?.allerA({ lon: k.camera.lon, lat: k.camera.lat, zoom: k.camera.zoom, cap: k.camera.cap });
    };
    const attendre = async (id: string) => {
      const fin = Date.now() + 15_000;
      for (let vue = false; ;) {
        await new Promise((suite) => setTimeout(suite, 100));
        if (suivi.renonce()) throw new Error("Prise arrêtée.");
        const v = vuePrise.current;
        if (v.carteId === id && v.prete) return;
        if (vue && v.carteId !== id) { remplacee = true; throw new Error("Une autre carte a été ouverte."); }
        vue ||= v.carteId === id;
        if (Date.now() > fin) throw new Error("Une couche de la carte n'a pas été lue à temps.");
      }
    };
    // Même format paysage sur tous les appareils (`gd-moteur-prise`), pris en compte par le moteur avant la première carte.
    const ajuster = async () => { await new Promise((suite) => setTimeout(suite, 60)); moteur.current?.redimensionner(); };
    setPriseImages(true);
    try {
      await ajuster();
      for (const d of demandes) {
        if (remplacee || suivi.renonce()) break;
        try {
          const recue = await api.carte(d.id);
          if (recue.revision !== d.revision) throw new Error("La carte a changé depuis la préparation du dossier.");
          const k = sansColorationThematique(recue.composition);
          // Filtres enregistrés lus avant d'afficher la carte : jamais une image d'objets qu'elle écarte.
          const codes = await Promise.all(k.couches.flatMap((c) => (c.filtre ? [api.codesFiltres(c.coucheId, c.filtre).then((x) => [c.coucheId, x.codes] as const)] : [])));
          if (suivi.renonce()) break;
          setFiltres(new Map(codes));
          montrer({ ...recue, composition: k }, k);
          await attendre(d.id);
          const { r, png } = await vuePrise.current.prendre([]);
          suivi.image(d.id, png ? { png } : { motif: r.refus.map((x) => `${x.titre} — ${x.motif}`).join(" ; ") || "Export non autorisé." });
        } catch (e) { suivi.image(d.id, { motif: message(e) }); }
      }
    } finally {
      setPriseImages(false);
      await ajuster();
      // La carte d'avant revient, sauf si la personne en a ouvert une autre entre-temps.
      if (!remplacee && (carteCourante.current?.id ?? null) === posee) { setFiltres(avant.filtres); montrer(avant.carte, avant.composition); }
    }
  };
  const exporter = async (analyseIds: string[], choix: ChoixExport): Promise<ExportFait> => {
    if (choix.format === "png") {
      const { r, png } = await imageAutorisee(analyseIds, choix.taille);
      if (!png) return { recu: r, image: null, feuille: null };
      telecharger(png, `geodata-${carte!.nom.replace(/[^\p{L}\p{N}_-]+/gu, "-").slice(0, 60)}-r${r.carteRevision}.png`);
      return { recu: r, image: await taillePng(png), feuille: null };
    }
    if (globeSourceActif) throw new Error(AVIS_EXPORT_SOURCE);
    if (!carte) throw new Error("Enregistrez la carte avant de l’exporter.");
    const r = await api.exporterFeuille(carte.id, carte.revision, analyseIds, { ...choix, langue: langueNombres(), ...contenuFeuille(), etiquettes: etiquettesFeuille, colorgram: colorgramFeuille }, zoneActive?.id ?? null);
    if (r.feuille) {
      const verifierFeuille = () => {
        if (!verdictImageValable(carte, carteCourante.current, compositionCourante.current, r, Date.now())) throw new Error("La carte a changé ou l’autorisation a expiré. Relancez l’export.");
      };
      verifierFeuille();
      const octets = Uint8Array.from(atob(r.feuille.contenu), (c) => c.charCodeAt(0));
      const fichier = await ajouterLignesImages(octets, r.feuille.lignesImages);
      verifierFeuille();
      telecharger(new Blob([fichier], { type: r.feuille.mediaType }), r.feuille.nomFichier);
    }
    return { recu: r, image: null, feuille: r.feuille };
  };
  /** Ce que l'écran seul connaît d'une feuille : indicateur qui colore chaque couche et codes montrés par les filtres. */
  const contenuFeuille = () => {
    const vectoriellesVues = composition.couches.filter((k) => k.visible && !rasters.has(k.coucheId)).map((k) => k.coucheId);
    return {
      indicateurs: Object.fromEntries(vectoriellesVues.flatMap((id) => { const c = colorations.get(id); return c ? [[id, c.indicateur.id]] : []; })),
      codes: Object.fromEntries(vectoriellesVues.flatMap((id) => { const l = filtresAffiches.get(id); return l ? [[id, l]] : []; })),
    };
  };
  const etiquettesFeuille = valeursAffichees.size > 0 || composition.couches.some((k) => k.visible && k.etiquettes);
  const colorgramFeuille = peinturesColorgram.length > 0;
  const preparationExport = (): PreparationExport => {
    const m = etatMoteur.cas === "pret" ? moteur.current : null;
    const canevas = m?.canevas();
    const codes = Object.values(contenuFeuille().codes).reduce((n, l) => n + l.length, 0);
    return {
      vue: m?.emprise() ?? null,
      tailleVue: canevas ? { largeur: canevas.width, hauteur: canevas.height } : null,
      hauteurMin: (taille) => {
        if (!m) return null;
        try {
          const cg = colorgramExportRef.current;
          const cadre = cadrerPng(taille, m.taille(), {
            legendes: legendesExport(),
            attributions: [...new Set([...(fondTrouve?.attribution ? [fondTrouve.attribution] : []), ...composition.couches.filter((k) => k.visible).flatMap((k) => couchesConnues.get(k.coucheId)?.version.attribution ?? [])])],
            colorgram: cg ? colorgramExporte(cg.applique, cg.fond, LIBELLES_ROLES_COLORGRAM, colorgram?.personal ?? null, colorgram?.catalog ?? null, cg.presents) : null,
          });
          return "hauteurMin" in cadre ? cadre.hauteurMin : null;
        } catch { return null; } // Légende indisponible : l'export le dit lui-même.
      },
      matricielles: composition.couches.filter((k) => k.visible && rasters.has(k.coucheId)).map((k) => couchesConnues.get(k.coucheId)?.titre ?? k.coucheId),
      empechement: !m ? messagesExport.carteNonAffichee
        : zoneActive && (zoneEnCalcul || zoneEchecs > 0) ? messagesExport.filtreEnCours
        : codes > CODES_FEUILLE_MAX ? messagesExport.tropObjetsFiltres : null,
      etiquettes: etiquettesFeuille, colorgram: colorgramFeuille, sitePrive: sitePriveActif,
    };
  };
  /**
   * Impression directe (lot G, D-GD-27) : carte enregistrée seulement (on imprime exactement ce qui est enregistré), même
   * autorisation que l'export ; titre, légende, échelle, attributions et mini-carte si elle est affichée.
   */
  const imprimerCarte = () => {
    if (!carte || etat.etat !== "enregistree") { setAnnonce("Enregistrez la carte pour l'imprimer : l'impression suit les mêmes droits que l'export."); return; }
    if (globeSourceActif) { setAnnonce(AVIS_EXPORT_SOURCE); return; }
    const fenetre = ouvrirFenetreImpression(carte.nom);
    if (!fenetre) { setAnnonce(AVIS_IMPRESSION_BLOQUEE); return; }
    setAnnonce("Impression de la carte en préparation.");
    void imageAutorisee([]).then(({ r, png }) => {
      if (png) { fenetre.poser(png); if (r.sitePrive) setAnnonce(messagesExport.siteMasque); }
      else fenetre.erreur(`Impression refusée : ${r.refus.map((x) => `${x.titre} — ${x.motif}`).join(" ; ") || "export non autorisé."}`);
    }).catch((e: unknown) => fenetre.erreur(message(e)));
  };
  const pastilles = useMemo<PastilleTheme[]>(() => themes.map((t) => {
    const etat = etatTheme(composition, t.couches);
    const vus = t.couches.filter((c) => nombresVus.has(c.id));
    return { cle: t.cle, libelle: t.libelle, etat, couches: t.couches.length, objets: vus.length ? vus.reduce((s, c) => s + (nombresVus.get(c.id) ?? 0), 0) : null };
  }), [themes, composition, nombresVus]);
  const basculerPastilles = () => setPastillesOuvertes((v) => { setAnnonce(v ? "Thèmes repliés" : "Thèmes affichés"); return !v; });
  const basculerThemeCarte = (cle: string) => {
    const t = themes.find((x) => x.cle === cle);
    if (!t) return;
    const avant = etatTheme(composition, t.couches);
    const r = basculerTheme(composition, t.couches.map((c) => ({ id: c.id, versionId: c.version.id, style: c.styleDefaut })));
    connaitre(t.couches);
    setComposition(r.composition);
    // Thème affiché sans indicateur actif (D-GD-55) : son indicateur principal (valeur de la source, premier dans l'ordre
    // déclaré) devient actif, pour que la carte montre ses valeurs (prix au m² sur chaque quartier, par exemple).
    const principal = avant !== "affiche" && !indicateurActif ? t.couches.flatMap((c) => c.indicateurs).find((i) => i.nature !== "calcule") : undefined;
    if (principal) { setIndicateurActif(cleIndicateur(principal)); setIndicateursMasques(new Set()); }
    setAnnonce(avant === "affiche" ? `Thème « ${t.libelle} » masqué` : r.omises ? `Thème « ${t.libelle} » affiché ; ${accord(r.omises, "couche non ajoutée", "couches non ajoutées")} : 20 couches au plus par carte.` : `Thème « ${t.libelle} » affiché`);
  };
  const basculerSynthese = () => setSyntheseOuverte((v) => { ecrireLocal("geodata.synthese", v ? null : "1"); setAnnonce(v ? "Synthèse de la vue fermée" : "Synthèse de la vue ouverte"); return !v; });
  const basculerRegroupements = () => {
    if (!composition.couches.some((k) => k.visible && couchesPoints.has(k.coucheId))) return;
    const avant = regroupementsTousActifs(composition, couchesPoints);
    setComposition((c) => basculerTousRegroupements(c, couchesPoints));
    setAnnonce(avant ? "Chaque point est affiché seul" : "Points regroupés");
  };
  /** Adresse à copier (D-GD-40, D-GD-61) : la position n'y entre que si elle est choisie. */
  const adresseACopier = (avecPosition: boolean) => {
    const fragment = ecrireAdresseVue(etatAdresse(avecPosition ? composition.camera : null));
    return `${window.location.origin}${window.location.pathname}${window.location.search}${fragment && `#${fragment}`}`;
  };
  const basculerMiniCarte = () => setMiniCarte((v) => { ecrireLocal("geodata.mini-carte", v ? null : "1"); setAnnonce(v ? "Mini-carte masquée" : "Mini-carte affichée"); return !v; });
  // Couche des contours de la mini-carte : la limite administrative la plus haute (région) visible, sinon la première
  // couche vectorielle visible ; sans couche, le fond seul.
  const coucheSituation = useMemo(() => {
    const vecteurs = compositionAffichee.couches.filter((k) => k.visible && !rasters.has(k.coucheId));
    const parRang = vecteurs.filter((k) => rangs.has(k.coucheId)).sort((a, b) => rangs.get(a.coucheId)! - rangs.get(b.coucheId)!);
    return (parRang[0] ?? vecteurs[0])?.coucheId ?? null;
  }, [compositionAffichee, rasters, rangs]);
  useEffect(() => { moteur.current?.afficherTerritoire(contourTerritoire?.contour ?? null); }, [contourTerritoire, generation]);
  // Emprises des versions publiées de la sous-famille ouverte dans la matrice de disponibilité (SU-4) : onglet Source seulement.
  const [contoursSource, setContoursSource] = useState<Awaited<ReturnType<typeof api.contoursPays>>["pays"]>([]);
  useEffect(() => {
    if (!globeSourceActif) return;
    let vivant = true;
    api.contoursPays().then(({ pays }) => { if (vivant) setContoursSource(pays); })
      .catch(() => { if (vivant) setContoursSource([]); });
    return () => { vivant = false; };
  }, [globeSourceActif]);
  useEffect(() => {
    moteur.current?.afficherPays(globeSourceActif ? contoursSource : [], paysCourant);
  }, [contoursSource, generation, globeSourceActif, paysCourant]);
  useLayoutEffect(() => {
    const carte = moteur.current;
    if (!globeSourceActif || !carte) return;
    sourceActive.current = true;
    carte.definirGlobe(true);
    return () => {
      sourceActive.current = false;
      setCameraGlobe(null);
      navigationTerritoriale.current++;
      if (moteur.current !== carte) return;
      restitutionCamera.current = true;
      try {
        carte.definirGlobe(false);
        carte.redimensionner();
        // Caméra de la composition courante, pas celle relevée à l'entrée : une autre carte a pu être ouverte depuis
        // Source, et le globe ne modifie jamais la composition (revue Codex de #799).
        carte.allerA(compositionCourante.current.camera);
      } finally {
        restitutionCamera.current = false;
      }
    };
  }, [globeSourceActif, generation]);
  const centrePaysSource = contoursSource.find((p) => p.code === paysCourant)?.centre;
  const recentrerGlobe = useCallback(() => {
    if (centrePaysSource) moteur.current?.allerA({ lon: centrePaysSource[0], lat: centrePaysSource[1], zoom: 1.5, cap: 0 });
  }, [centrePaysSource]);
  useEffect(() => {
    if (globeSourceActif) recentrerGlobe();
  }, [globeSourceActif, recentrerGlobe, generation]);
  useEffect(() => {
    if (!globeSourceActif) return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const synchroniser = () => setMouvementReduit(media.matches);
    synchroniser();
    media.addEventListener("change", synchroniser);
    return () => media.removeEventListener("change", synchroniser);
  }, [globeSourceActif]);
  useEffect(() => {
    if (!globeSourceActif || !rotationSource || mouvementReduit || etatMoteur.cas !== "pret") return;
    const dansSource = (cible: EventTarget | null) => cible instanceof Element
      && !!(conteneurCarte.current?.parentElement?.contains(cible) || cible.closest("[data-gd-source-panel]"));
    // Un bouton qui se désactive ou disparaît perd le focus sans que la personne ait quitté l'écran : seul un nouveau focus
    // ou un appui ailleurs dit qu'elle est partie, et laisse le globe tourner de nouveau.
    let travail = dansSource(document.activeElement);
    const cadence = surveillerCadenceGlobe(() => setRotationSource((etat) => etat === "auto" ? false : etat));
    document.addEventListener("visibilitychange", cadence.interrompre);
    // Un appui sur un texte donne le focus au cadre qui contient la carte et le panneau : il ne dit rien de plus que l'appui.
    const noter = (e: Event) => {
      if (e.type === "focusin" && e.target instanceof Element && e.target.contains(conteneurCarte.current)) return;
      travail = dansSource(e.target);
      if (travail) cadence.interrompre();
    };
    document.addEventListener("focusin", noter);
    document.addEventListener("pointerdown", noter, true);
    const rotation = window.setInterval(() => {
      const repriseAuClavier = document.activeElement === commandeRotation.current && repriseExplicite.current;
      if (document.hidden || !conteneurCarte.current || (travail && !repriseAuClavier)) return;
      // La reprise choisie dure au-delà du focus du bouton, jusqu’à la prochaine pause.
      moteur.current?.tournerGlobe(rotationSource === "auto" ? cadence.debutPas() : undefined);
    }, 1000);
    return () => {
      window.clearInterval(rotation);
      cadence.interrompre();
      document.removeEventListener("visibilitychange", cadence.interrompre);
      document.removeEventListener("focusin", noter);
      document.removeEventListener("pointerdown", noter, true);
    };
  }, [globeSourceActif, rotationSource, mouvementReduit, etatMoteur.cas]);
  const [empriseSource, setEmpriseSource] = useState<readonly unknown[] | null>(null);
  useEffect(() => { moteur.current?.afficherEmprises(ongletPage === "source" ? empriseSource : null); }, [empriseSource, ongletPage, generation]);
  useEffect(() => { moteur.current?.afficherAccueil(coucheArrivee); }, [coucheArrivee, generation]);
  // Signes du lieu lu (P13) : seulement volet « Site » ouvert ; jamais enregistrés ni exportés.
  useEffect(() => {
    moteur.current?.afficherTampon?.(volet === "etudes" ? apercuZone?.coordinates[0] ?? tampon?.anneau ?? null : null);
    if (volet !== "etudes" && tampon) setTampon(null);
  }, [volet, tampon, apercuZone, generation]);
  useEffect(() => { moteur.current?.afficherSite(volet === "site" && site ? { lon: site.lieu.lon, lat: site.lieu.lat, rayonM: RAYON_SITE_M } : null); }, [volet, site, generation]);
  useEffect(() => { moteur.current?.afficherEntite(entiteContour); }, [entiteContour, generation]);
  // Volet « Site de projet » refermé : la carte revient au site actif (une édition non enregistrée n'y reste pas).
  const voletPrecedent = useRef(volet);
  useEffect(() => {
    if (voletPrecedent.current === "site-prive" && volet !== "site-prive") {
      relireSite();
    }
    voletPrecedent.current = volet;
  }, [volet, relireSite]);

  // Un fond de repli ne prouve pas le choix du fond neutre. appliquer() enlève le raster
  // avant cet effet lorsque le moteur est chargé (emprise non nulle).
  const neutreSource = ongletPage === "source" && composition.fond === "neutre" && fondTrouve?.type === "neutre";
  const [neutrePose, setNeutrePose] = useState<number | null>(null);
  useEffect(() => {
    setNeutrePose(neutreSource && etatMoteur.cas === "pret" && moteur.current?.emprise() ? generation : null);
  }, [neutreSource, etatMoteur.cas, generation, versionEmprise]);
  const neutreApplique = neutreSource && etatMoteur.cas === "pret" && neutrePose === generation;
  const isolerCamera = neutreSource && (sitePriveActif || volet === "site-prive");
  useEffect(() => {
    if (fondTrouve?.type !== "neutre") setApercuPrive(false);
  }, [fondTrouve]);
  useLayoutEffect(() => {
    const m = moteur.current;
    if (!isolerCamera || !m) return;
    cameraPrivee.current = true;
    return () => {
      // Rétablir la caméra publique avant de réinstaller un fond externe ou de réécrire l'adresse.
      if (moteur.current === m) m.allerA(compositionCourante.current.camera);
      cameraPrivee.current = false;
      setCameraGlobe(null);
    };
  }, [isolerCamera, generation]);
  useEffect(() => {
    const choisi = volet === "site-prive" && apercuPrive ? affichageSitePrive : siteCadre === siteSource ? siteSource : null;
    const a = ongletPage === "source" ? (neutreApplique ? choisi : null) : affichageSitePrive;
    const contour = a?.geometrie ?? null, visee = a && "visee" in a ? a.visee : undefined;
    moteur.current?.afficherSitePrive(a && (contour || visee) ? {
      contour: contour && geojsonSite(contour), visee: visee && geojsonSite(visee),
      perimetres: contour ? contoursPerimetres({ geometrie: contour, perimetres: a.perimetres }).map((c) => ({ echelle: c.echelle, anneau: c.anneau })) : [],
    } : null);
  }, [affichageSitePrive, generation, ongletPage, neutreApplique, siteSource, siteCadre, volet, apercuPrive]);
  useEffect(() => {
    // Recette geodata-source-contexte : un site activé depuis Source ne recadre pas la Carte au retour.
    if (cadrageInitialRenonce(ongletPage)) { cadrageInitialFait.current = true; return; }
    const e = empriseCadrageInitial({ dejaCadre: cadrageInitialFait.current, vue: vueInitiale, onglet: ongletPage, moteurPret: etatMoteur.cas === "pret", site: siteSource, deplaceeParPersonne: deplaceeParPersonne.current });
    if (deplaceeParPersonne.current && siteSource) { cadrageInitialFait.current = true; return; }
    if (!e || !moteur.current) return;
    cadrageInitialFait.current = true;
    moteur.current.allerA({ emprise: e, zoomMax: ZOOM_CADRAGE_SITE });
  }, [vueInitiale, ongletPage, etatMoteur.cas, siteSource, generation]);
  useEffect(() => { moteur.current?.afficherMiniCarte(miniCarte ? conteneurMini.current : null, coucheSituation); }, [miniCarte, coucheSituation, generation]);

  // Voie clavier du tracé (P7, UX-3), carte active : Espace ajoute un sommet au centre, Retour arrière retire le dernier.
  // Le gestionnaire clavier de MapLibre ne traite ni l'un ni l'autre ; Alt, Ctrl et Méta restent aux raccourcis.
  const voieClavier = (e: KeyboardEvent<HTMLDivElement>) => {
    if (outil === "navigation" || e.altKey || e.ctrlKey || e.metaKey || !(e.target as HTMLElement).classList.contains("maplibregl-canvas")) return;
    if (e.key !== " " && e.key !== "Backspace") return;
    e.preventDefault();
    const m = moteur.current; if (!m) return;
    const n = e.key === " " ? m.ajouterSommet() : m.retirerSommet();
    setAnnonce(e.key === " " ? (outil === "annotation" || outil === "altitude" ? "Point placé au centre de la carte." : `Sommet ajouté au centre de la carte : ${n}.`) : `Dernier sommet retiré : ${n}.`);
  };
  const clavier = (e: KeyboardEvent<HTMLDivElement>) => {
    voieClavier(e);
    // GDE-L12d r1 : Échap dans un dialogue (rendu en portail, mais son événement remonte ici) ne ferme que ce dialogue ;
    // le volet reste ouvert (à 390 px, le volet Études d'un diagramme ouvert par son adresse).
    if (e.key === "Escape" && !(e.target instanceof Element && e.target.closest("dialog"))) {
      // Ordre de fermeture par Échap (P4, `cibleEchap`) : tracé, menu, résultats, panneau de la mini-barre, volet (téléphone).
      const cible = cibleEchap({ traceEnCours: outil !== "navigation" && !!trace, menuOuvert, resultats: !!resultats, panneauMini: !!panneauMini, volet: !!volet, telephone: estTelephone() });
      if (cible === "trace") { moteur.current?.annulerTrace(); setTrace(null); if (dessinSite) { setDessinSite(false); setOutil("navigation"); } e.stopPropagation(); }
      else if (cible === "menu") setMenuOuvert(false);
      else if (cible === "resultats") setResultats(null);
      else if (cible === "panneau-mini") setPanneauMini(null);
      else if (colorgramOuvert) fermerColorgram();
      else if (cible === "volet") setVolet(null);
    }
    if (e.key === "Enter" && outil !== "navigation" && outil !== "annotation" && outil !== "altitude" && (e.target as HTMLElement).classList.contains("maplibregl-canvas")) moteur.current?.terminerTrace();
  };

  // Zone des onglets du tableau de bord : l'entité sélectionnée sur la carte, sinon le niveau courant de la barre
  // territoriale, sinon rien (zone nationale de la définition en base).
  const dernierNiveau = chemin[chemin.length - 1];
  const zoomCarte = (globeSourceActif || isolerCamera ? cameraGlobe?.zoom : null) ?? composition.camera.zoom;
  const zoneCarte = useMemo<ZoneCarte | null>(() => (entite ? { pays: paysCourant, rang: entite.rang, code: entite.code, nom: entite.nom, coucheId: entite.coucheId ?? null }
    : dernierNiveau ? { pays: paysCourant, rang: dernierNiveau.rang, code: dernierNiveau.code, nom: dernierNiveau.nom, coucheId: dernierNiveau.coucheId || null } : null), [entite, dernierNiveau, paysCourant]);

  const reference = selection ?? entite;
  const ficheSource = !ficheEtat.chargement && fiche && reference?.coucheId === fiche.couche.id && reference.code === fiche.code ? fiche : null;
  const uniteSource = contourTerritoire && zoneCarte && contourTerritoire.pays === zoneCarte.pays &&
    contourTerritoire.code === zoneCarte.code && contourTerritoire.rang === zoneCarte.rang &&
    (!zoneCarte.coucheId || contourTerritoire.coucheId === zoneCarte.coucheId) ? contourTerritoire : null;
  const ficheUnite = zoneCarte && ficheSource && zoneCarte.coucheId === ficheSource.couche.id && zoneCarte.code === ficheSource.code ? ficheSource : null;

  // Fiche d'information : un seul élément, rendu à l'identique dans le panneau latéral et dans l'onglet « Fiche d'information ».
  const zoneRapport = selection ?? entite;
  const versionRapport = fiche ? (catalogue?.find(c => c.id === fiche.couche.id) ?? couchesConnues.get(fiche.couche.id))?.version : null;
  const ficheCourante = !!fiche && zoneRapport?.code === fiche.code && zoneRapport.coucheId === fiche.couche.id
    && (!versionRapport || (versionRapport.id === fiche.couche.version.id && versionRapport.empreinte === fiche.couche.version.empreinte));
  const ficheObjet = <FicheObjet lecture={ficheEtat.lecture} courante={ficheCourante} indicateurActif={indicateurActif} proximite={composition.couches.filter((k) => k.visible && couchesPoints.has(k.coucheId)).map((k) => ({ id: k.coucheId, titre: couchesConnues.get(k.coucheId)?.titre ?? k.coucheId }))} subdivisions={fiche ? subdivisionsDe(fiche) : null} onFiche={(id, code) => { setSelection({ coucheId: id, code }); void ouvrirFiche(id, code); }} descendre={(() => { const r = descentePossible(fiche); if (!r || !fiche) return null; const n = nomNiveauEnfant(fiche); return { libelle: n ? `Voir ses ${n}` : "Voir le niveau inférieur", onDescendre: () => descendre(fiche) }; })()} fiche={fiche} chargement={ficheEtat.chargement} erreur={ficheEtat.erreur} onFermer={() => { setVolet(null); effacerSelection(); }} onCentrer={(f) => { const e = empriseDe(f.emprise.coordinates); if (e) allerParPersonne({ emprise: e }); }} />;

  return (
    <div ref={racine} className="geodata-page" style={{ height: `calc(100dvh - ${hauteurHaut}px)` }} onKeyDown={clavier} data-geodata-page data-gd-valeurs-affichees={[...valeursAffichees.keys()].join(" ")} data-gd-selection={entite ? `${entite.rang}:${entite.code}` : ""} data-gd-onglet-actif={ongletPage} data-gd-etats-couches={[...etatsCouches].map(([k, v]) => `${k}:${v}`).join(" ")}>
      <p className="sr-only" role="status" aria-live="polite">{annonce}</p>
      <header className="gd-barre" aria-label="Barre de GeoData">
        {/* Barre d'onglets (D-GD-37) : Fond et Enregistrer vivent dans la mini-barre de la carte, Fournisseurs et
            Enregistrer dans ☰ › Cartes ; l'état d'enregistrement est la pastille de l'icône Enregistrer. ☰ à droite. */}
        <nav className="gd-barre-onglets" aria-label="Onglets de GeoData" data-gd-barre-onglets>
          {ONGLETS_GEODATA.map((o) => (
            <Link key={o.cle} to={cheminOnglet(o.cle)} className="gd-onglet-page" aria-current={ongletPage === o.cle ? "page" : undefined} data-gd-onglet-page={o.cle}>{o.libelle}</Link>
          ))}
        </nav>
        <div className="gd-menu">
          <button type="button" className="gd-hamburger" aria-label="Menu GeoData" title="Menu GeoData" aria-expanded={menuOuvert} aria-controls="gd-menu-liste" onClick={() => setMenuOuvert(!menuOuvert)} data-gd-menu>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" focusable="false"><path d={menuOuvert ? "M6 6l12 12M18 6 6 18" : "M4 7h16M4 12h16M4 17h16"} /></svg>
          </button>
          {menuOuvert && (
            <ul ref={listeMenu} id="gd-menu-liste" className="gd-menu-liste" aria-label="Espaces de travail GeoData">
              {(["donnees"] as const).map((v) => <li key={v}><button type="button" aria-pressed={volet === v} onClick={() => { setMenuOuvert(false); ouvrirVolet(v); }} data-gd-volet={v}>{LIBELLES_VOLETS[v]}</button></li>)}
              <li className="gd-menu-groupe">
                <button type="button" aria-expanded={menuCartes} aria-controls="gd-menu-cartes" onClick={() => setMenuCartes(!menuCartes)} data-gd-menu-cartes><span>Cartes</span><ChevronPli ouvert={menuCartes} /></button>
                {menuCartes && (
                  <div id="gd-menu-cartes" className="gd-sous-menu">
                    {MENU_CARTES.map((g) => (
                      <section key={g.cle} aria-labelledby={`gd-menu-${g.cle}`} data-gd-menu-groupe={g.cle}>
                        <h3 id={`gd-menu-${g.cle}`} className="gd-sous-menu-titre">{g.titre}</h3>
                        <ul>
                          {g.entrees.map((e) => (
                            <li key={e.cle}>
                              <button type="button" disabled={!e.action || e.desactive} onClick={() => { setMenuOuvert(false); e.action?.(); }} data-gd-menu-entree={`${g.cle}:${e.cle}`} {...(e.volet ? { "data-gd-volet": e.volet } : {})}>
                                {e.libelle}{!e.action && <span className="gd-bientot">{" — bientôt"}</span>}
                              </button>
                            </li>
                          ))}
                        </ul>
                      </section>
                    ))}
                  </div>
                )}
              </li>
              {(["etudes", "import", "export"] as const).map((v) => <li key={v}><button type="button" aria-pressed={volet === v} onClick={() => { setMenuOuvert(false); ouvrirVolet(v); }} data-gd-volet={v}>{LIBELLES_VOLETS[v]}</button></li>)}
            </ul>
          )}
        </div>
      </header>
      {etat.etat === "conflit" && (
        <div role="alert" className="gd-bandeau gd-alerte" data-gd-conflit>
          <p>{`La carte a été modifiée ailleurs (révision ${etat.revisionCourante}). Votre version n'est pas perdue :`}</p>
          <button type="button" onClick={() => carte && void ouvrirCarte(carte.id)}>Recharger la version enregistrée</button>
          <button type="button" disabled={copieConflit.enCours} onClick={async () => { if (!carte) return; try { const corps = { nom: `${carte.nom.slice(0, 100)} (ma version)`, composition }; const c = await copieConflit.lancer({ id: carte.id, ...corps }, (cle) => api.dupliquerCarte(carte.id, corps, cle)); if (!c) return; setCarte(c); setComposition(c.composition); setEtatForce(null); ecrireLocal(CLE_DERNIERE_CARTE, c.id); setAnnonce("Votre version est enregistrée comme une nouvelle carte."); } catch (e) { setEtatForce({ etat: "erreur", message: message(e) }); } }} data-gd-copie-conflit>Enregistrer ma version comme copie</button>
        </div>
      )}
      {etat.etat === "erreur" && <div role="alert" className="gd-bandeau gd-alerte"><p>{etat.message}</p><button type="button" onClick={() => void enregistrer()}>Réessayer</button></div>}
      {erreurEspace && <div role="alert" className="gd-bandeau gd-alerte"><p>{erreurEspace}</p></div>}
      <div className="gd-corps">
        {administration === "gabarits" && administrateurGeoData && <GabaritsContexte onFermer={() => setAdministration(null)} />}
        {administration === "roles" && gereRoles && <AdministrationRoles onFermer={() => setAdministration(null)} />}
        {administration === "sources" && activeSources && <AdministrationSources onFermer={() => setAdministration(null)} />}
        {administration === "copie" && responsablePublication && <AdministrationCopie onFermer={() => setAdministration(null)} />}
        {administration === "versions" && responsablePublication && <AdministrationVersions zones={zones} onChange={chargerCatalogue}
          onOuvrirZones={() => { setAdministration(null); ouvrirEtudes("zones"); }} onFermer={() => setAdministration(null)} />}
        {administration === "emprise" && responsablePublication && <EmpriseCouverte onFermer={() => setAdministration(null)} />}
        {bordVisite && <TableauDeBord onglet={ongletPage === "cartes" || ongletPage === "fiche" || ongletPage === "source" ? "chiffres-cles" : ongletPage} visible={ongletPage !== "cartes" && ongletPage !== "fiche" && ongletPage !== "source"} paysCourant={paysCourant} paysPret={paysListe !== null || erreurTerritoires !== null} zoneCarte={zoneCarte} zoneEtude={zoneActive?.nom ?? null} />}
        {ongletPage === "fiche" && (
          <div className="gd-tableau-bord gd-onglet-fiche" data-gd-onglet-fiche>
            <div className="gd-ligne-titre"><h2>Fiche d'information</h2></div>
            {ficheObjet}
          </div>
        )}
        {panneauOuvert && <aside className="gd-panneau gd-ouvert" aria-label="Catalogue, couches et légende" data-gd-panneau>
          <div className="gd-onglets">
            <div role="tablist" aria-label="Panneau GeoData" className="gd-liste-onglets">
              {(["catalogue", "couches", "legende", "disposition"] as const).map((o) => <button key={o} type="button" role="tab" id={`gd-onglet-${o}`} aria-selected={onglet === o} aria-controls="gd-panneau-contenu" onClick={() => ouvrirOnglet(o)} data-gd-onglet={o}>{({ catalogue: "Catalogue", couches: `Couches (${composition.couches.length})`, legende: "Légende", disposition: "Mettre à disposition" })[o]}</button>)}
            </div>
            <button type="button" className="gd-replier" onClick={() => setPanneauOuvert(false)} data-gd-fermer-panneau>Fermer</button>
          </div>
          <div id="gd-panneau-contenu" role="tabpanel" aria-labelledby={`gd-onglet-${onglet}`} className="gd-contenu">
              {onglet === "catalogue" && <PanneauCatalogue contexteOsm={<RubriqueContexteOsm etats={osm} zoom={composition.camera.zoom} sitePriveActif={sitePriveActif} onBasculer={basculerOsm} onLireBloc={(c) => lireOsm(c, "bloc")} onReessayer={reessayerOsm} />} rangement={rangementCatalogue} couches={catalogue} erreur={erreurCatalogue} composition={composition} onRecharger={chargerCatalogue} indicateurs={{ liste: indicateursCatalogue, actif: indicateurActif, onChoix: choisirIndicateur }} niveaux={decoupage.niveaux} onAjouter={(c) => { setComposition((x) => ajouterCouche(x, c.id, c.version.id, c.styleDefaut)); setAnnonce(`Couche « ${c.titre} » ajoutée.`); const e = empriseAjoutCouche({ emprise: empriseDe(c.emprise?.coordinates), premiereCouche: !composition.couches.length, siteActif: sitePriveActif, vueTenue: deplaceeParPersonne.current || vueInitiale === "adresse" }); if (e) allerParPersonne({ emprise: e }); }} />}
              {onglet === "couches" && <PanneauCouches
                palette={sessionColorgram?.applied.colors ?? []}
                onPalette={id => { originePalette.current = id; if (!colorgramOuvert) basculerColorgram(); }}
                onLegende={id => montrerCouche(id, "legende")} rangement={rangementCatalogue} composition={composition} couches={couchesConnues} disponibilite={disponibilite} etats={etatsCouches} refusees={avisCouches} nombres={nombresVus} indicateurs={indicateursParCouche} masques={indicateursMasques} onAfficherIndicateur={afficherIndicateur} colorationsCoupees={colorationsCoupees} onColorerIndicateur={colorerIndicateur}
                classements={classements} pasClassement={pasClassement} onClassement={reglerClasses} onAnnulerClassement={annulerClasses}
                onVisibilite={(id) => setComposition((c) => basculerVisibilite(c, id))} onOpacite={(id, o) => setComposition((c) => definirOpacite(c, id, o))}
                onEtiquettes={(id) => setComposition((c) => basculerEtiquettes(c, id))} onRegrouper={(id) => setComposition((c) => basculerRegroupement(c, id))}
                onDeplacer={(id, s) => setComposition((c) => deplacerCouche(c, id, s))} onRetirer={(id) => setComposition((c) => retirerCouche(c, id))} onStyle={changerStyle} onAnnonce={setAnnonce}
                onDessin={(id, d) => setComposition((c) => definirDessin(c, id, d))} styleLien={styleLien} onFermerLien={fermerLienStyle}
                onStyleGarde={(id, s) => { setComposition((c) => appliquerStyleGarde(c, id, s)); setColorationsCoupees((m) => new Set(m).add(id)); }} onTable={setCoucheTable} />}
              {onglet === "legende" && <PanneauLegende legendes={legendesCarte} couches={couchesConnues} onRetour={id => montrerCouche(id, "couches")} />}
              {onglet === "disposition" && <MiseADisposition partage={partage} site={siteSource?.geometrie ?? null} vue={{ lon: composition.camera.lon, lat: composition.camera.lat }}
                sitePriveActif={sitePriveActif} zones={zones} brouillon={brouillonJeu} onDessinerZone={() => choisirOutil("zone")} onBornage={(anneau, habillage, legende) => { moteur.current?.afficherBornage?.(anneau, habillage); setLegendeBornage(anneau ? legende ?? null : null); }} />}
          </div>
        </aside>}
        <main className="gd-carte" aria-label="Carte" inert={priseImages} data-gd-zoom={zoomCarte.toFixed(2)}>
          <div ref={conteneurCarte} className={priseImages ? "gd-moteur gd-moteur-prise" : "gd-moteur"} data-gd-moteur data-gd-etat-moteur={etatMoteur.cas}
            onPointerDown={globeSourceActif ? () => setRotationSource(false) : undefined}
            onWheel={globeSourceActif ? () => setRotationSource(false) : undefined} />
          {globeSourceActif && etatMoteur.cas === "pret" && !!contoursSource.length && <p className="gd-attribution-source" translate="no">
            {[...new Set(contoursSource.flatMap((p) => p.attributions))].filter(Boolean).join(" · ")}
          </p>}
          {globeSourceActif && etatMoteur.cas === "pret" && <div className="gd-commandes-globe">
            <button type="button" className="gd-rotation-source"
              ref={commandeRotation} disabled={mouvementReduit} onBlur={() => { repriseExplicite.current = false; }}
              onClick={() => { repriseExplicite.current = !rotationSource; setRotationSource(rotationSource ? false : "reprise"); }}>
              {mouvementReduit ? "Rotation désactivée (mouvement réduit)" : rotationSource ? "Mettre le globe en pause" : "Reprendre la rotation du globe"}
            </button>
            <button type="button" disabled={!centrePaysSource} onClick={() => { setRotationSource(false); recentrerGlobe(); }}>Recentrer sur le pays</button>
          </div>}
          <button type="button" className="gd-bouton-donnees" aria-pressed={panneauOuvert && onglet === "catalogue"} onClick={basculerDonnees} data-gd-donnees>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M12 3 3 8l9 5 9-5-9-5ZM3 12l9 5 9-5M3 16l9 5 9-5" /></svg>
            <span>Données</span>
          </button>
          <BoutonTerrain ouvert={volet === "terrain"} onBasculer={basculerTerrain} />
          <BarreRecherche outils={placementOutils} ouverte={rechercheOuverte} onBasculer={basculerRecherche} texte={recherche} onTexte={setRecherche} onLancer={() => void lancerRecherche()}
            resultats={resultats} avis={avisRecherche} onChoisir={choisirResultat} onFermerResultats={() => { setResultats(null); setAvisRecherche(null); }}
            enregistrement={{ libelle: "Enregistrer", desactive: enregistrementImpossible, onEnregistrer: () => void enregistrer(), etat: etat.etat, etatLibelle: LIBELLES_ENREGISTREMENT[etat.etat], carteNom: carte?.nom ?? null }}
           
            emplacements={{ ouvert: volet === "emplacements", onBasculer: basculerEmplacements }}
            sitePrive={{ ouvert: volet === "site-prive", actif: sitePriveActif, onBasculer: basculerSitePrive }}
            champs={{ ouvert: volet === "champs", onBasculer: basculerChamps }}
            fonds={{ choix: choixFonds, actif: composition.fond, onChoisir: choisirFond, ouverts: panneauMini === "fonds", onBasculer: (o) => basculerPanneauMini("fonds", o) }}
            navigation={{ ouverte: panneauMini === "navigation", onBasculer: (o) => basculerPanneauMini("navigation", o),
              contenu: <BarreTerritoriale pays={paysListe} erreur={erreurTerritoires} paysCourant={paysCourant} chemin={chemin} onPays={changerPays} onChoisir={choisirTerritoire} onRetour={remonter} /> }} />
          {miniCarte && !erreurCarte && <div ref={conteneurMini} className={`gd-mini-carte${panneauOuvert ? " gd-mini-decalee" : ""}`} title="Carte de situation : touchez pour recentrer la carte" aria-label="Carte de situation" role="img" data-gd-mini-carte />}
          {syntheseOuverte && !erreurCarte && <SyntheseVue lignes={lignesSynthese} zoom={composition.camera.zoom} zone={zoneActive?.nom ?? null} decalee={panneauOuvert} haute={miniCarte} onFermer={basculerSynthese} />}
          {!erreurCarte && <PastillesThemes pastilles={pastilles} ouverte={pastillesOuvertes} decalee={panneauOuvert} onBasculer={basculerPastilles} onTheme={basculerThemeCarte}
            apres={<BoutonSites sitePrive={() => (sitePriveActif ? siteSource : null)} centre={() => { const e = moteur.current?.emprise(); return e ? { lon: (e[0] + e[2]) / 2, lat: (e[1] + e[3]) / 2 } : null; }} allerA={(c) => allerParPersonne(c)} onAnnonce={setAnnonce} pret={vueInitiale !== "attente" && etatMoteur.cas === "pret"} />} />}
          {/* Au clavier : la recherche et les thèmes, à gauche, viennent avant la longue colonne d'outils (GWS-474). */}
          <BarreOutilsCarte outil={outil} pleinEcran={pleinEcran} legendeOuverte={panneauOuvert && onglet === "legende"} carteDisponible={!erreurCarte}
            etiquettes={composition.couches.some((k) => k.visible && vectorielles.has(k.coucheId)) ? etiquettesToutesAffichees(composition, vectorielles) : null} onEtiquettes={basculerLibelles}
            miniCarte={miniCarte} onMiniCarte={basculerMiniCarte} onImprimer={imprimerCarte}
            synthese={syntheseOuverte} onSynthese={basculerSynthese} vue3D={vue3D} onVue3D={basculerVue3D} onCopierLien={() => setCopieAdresse((v) => !v)}
            regroupement={composition.couches.some((k) => k.visible && couchesPoints.has(k.coucheId)) ? regroupementsTousActifs(composition, couchesPoints) : null} onRegroupement={basculerRegroupements}
            site={volet === "site"} onSite={basculerSite}
            colorgram={colorgram ? {
              colors: colorgram.session.draft.colors, expanded: colorgramOuvert, controls: ID_COLORGRAM,
              label: "Colorgram", buttonRef: roueColorgram,
              onClick: basculerColorgram,
            } : undefined}
            onZoom={(d) => { deplaceeParPersonne.current = true; moteur.current?.zoomer(d); }} onNord={() => { deplaceeParPersonne.current = true; moteur.current?.orienterNord(); }} onPosition={localiser} onPleinEcran={basculerPleinEcran} onOutil={choisirOutil} onLegende={basculerLegende}
            onPlacement={(r) => setPlacementOutils((a) => (a && a.droite === r.droite && a.haut === r.haut && a.largeur === r.largeur && a.hauteur === r.hauteur ? a : r))} />
          {sitePriveActif && <div className="gd-puce-site-prive" role="status" title="Aucune requête du serveur vers un fournisseur externe tant que le site reste actif. Les tuiles du fond de carte révèlent la zone affichée." data-gd-puce-site-prive>
            <span>Site privé actif</span>{fond.type !== "neutre" && <span> — fond de carte externe</span>}
          </div>}
          {zoneActive && <div className="gd-puce-zone" role="status" data-gd-puce-zone={zoneActive.id}>
            <span>Zone d'étude :</span> <span translate="no">{zoneActive.nom}</span>{zonePartielle && <span> (partiel)</span>}
            {zoneEnCalcul && <span data-gd-zone-calcul> (calcul…)</span>}
            {zoneEchecs > 0 && <span className="gd-alerte" data-gd-zone-echec><span>— filtre impossible, objets masqués pour</span> <span>{accord(zoneEchecs, "couche")}</span></span>}
            <button type="button" onClick={() => filtrerZone(null)} aria-label="Retirer le filtre de zone (Alt+Z)" title="Retirer le filtre de zone (Alt+Z)" aria-keyshortcuts="Alt+Z" data-gd-retirer-zone>×</button>
          </div>}
          {!erreurCarte && <LegendeOsm bornage={onglet === "disposition" ? legendeBornage : null} voirie={osm.voirie.active} bati={osm.bati.active} vegetation={osm.vegetation.active} eau={osm.eau.active}
            constats={{ voirie: constatOsm(osm.voirie), bati: constatOsm(osm.bati), vegetation: constatOsm(osm.vegetation), eau: constatOsm(osm.eau) }}
            couleurs={couleursLegende} signes={signesLegende} vue3D={vue3D ? { volumes: batiVolume.volumes, aPlat: batiVolume.aPlat } : null} nonEvaluees={COUCHES_OSM.some((c) => osm[c].active && osm[c].lecture?.mailles.some((m) => m.etat === "non-evaluee"))}
            attribution={COUCHES_OSM.map((c) => osm[c].lecture?.attribution).find(Boolean) ?? null}
            liens={COUCHES_OSM.map((c) => osm[c].lecture?.liens).find(Boolean) ?? null} />}
          {!erreurCarte && colorations.size > 0 && <LegendeIndicateur colorations={legendesLues} couches={couchesConnues} decalee={panneauOuvert} />}
          {!erreurCarte && ongletPage === "cartes" && volet !== "champs" && <ChampCarte etat={champCarte} decalee={panneauOuvert} couverte={panneauOuvert || !!volet} />}
          {!erreurCarte && <p className="gd-zoom-affiche" aria-label={`Zoom ${zoomCarte.toFixed(1)}`} data-gd-zoom-affiche><span>Zoom</span> <span>{zoomCarte.toFixed(1).replace(".", ",")}</span></p>}
          {consigne && !champCarte.ouvert && <ConsigneAccueil contour={coucheArrivee && niveauArrivee ? { niveau: niveauArrivee.pluriel, pays: paysListe?.find((x) => x.code === paysCourant)?.nom ?? paysCourant ?? "" } : null}
            decalee={panneauOuvert} onFermer={() => setConsigneEcartee(true)}
            onCatalogue={() => { setConsigneEcartee(true); ouvrirOnglet("catalogue"); }} onChercher={() => { setConsigneEcartee(true); basculerRecherche(true); }} />}
          {copieAdresse && <CopierAdresse carteEnregistree={!!carte} adresse={adresseACopier} onFermer={() => setCopieAdresse(false)} />}
          {aideRaccourcis && <AideRaccourcis onFermer={() => setAideRaccourcis(false)} />}
          {etatMoteur.cas === "chargement" && etatMoteur.animation && <p role="status" className="gd-sur-carte">Chargement de la carte…</p>}
          {avisCouches.size > 0 && <div role="status" className="gd-sur-carte gd-alerte gd-avis-couches" data-gd-avis-couches={[...avisCouches.keys()].join(" ")}>
            <p>Une couche n'est plus accessible : ses tuiles sont refusées par le serveur.</p>
            <ul>{[...avisCouches.keys()].map((id) => <li key={id} translate="no">{couchesConnues.get(id)?.titre ?? id}</li>)}</ul>
            <div className="gd-actions"><button type="button" onClick={() => setAvisCouches(new Map())} data-gd-fermer-avis-couches>Fermer</button></div>
          </div>}
          {avisFond && <div role="status" className="gd-sur-carte gd-alerte" data-gd-avis-fond><p>{avisFond}</p><div className="gd-actions"><button type="button" onClick={() => setComposition((c) => ({ ...c, fond: "neutre" }))}>Fond neutre</button><button type="button" onClick={() => setAvisFond(null)}>Fermer</button></div></div>}
          {erreurCarte && <div role="alert" className="gd-sur-carte gd-alerte" data-gd-erreur-carte><p>{erreurCarte}</p></div>}
          {trace && outil !== "navigation" && <p className="gd-sur-carte gd-mesure-carte" role="status" data-gd-bulle-mesure>{mesureTerminee(trace) ? <><span>{mesureDuTrace(trace)}</span>. <span>Un nouveau clic commence une autre mesure.</span></> : trace.sommets.length < 2 ? "Cliquez sur la carte pour commencer." : (outil === "distance" || outil === "surface" || outil === "zone") ? "Tracé en cours — détails dans Études." : outil === "profil" ? "Double-clic ou Entrée pour tracer le profil." : ""}</p>}
        </main>
        {colorgram && colorgramOuvert && !erreurCarte && <ColorgramPanel {...colorgramAffiche!} id={ID_COLORGRAM} onClose={fermerColorgram} />}
        {/* Onglet Source (SU-1) : carte conservée à gauche, registre lu en base à droite. */}
        {ongletPage === "source" && <SourcePanel zoneEtude={zoneActive}
          contexte={<ContexteTerritorial
            unite={zoneCarte ? { nom: zoneCarte.nom, code: zoneCarte.code, coucheId: uniteSource?.coucheId ?? zoneCarte.coucheId,
              versionId: uniteSource?.versionId ?? ficheUnite?.couche.version.id ?? null,
              emprise: empriseValide(uniteSource?.emprise ?? empriseDe(ficheUnite?.emprise.coordinates)) } : null}
            fiche={ficheSource} empriseFiche={empriseValide(empriseDe(ficheSource?.emprise.coordinates))}
            zone={zoneActive} site={siteSource} onSiteVisible={setSiteCadre} fond={fondTrouve?.type ?? null}
            neutreDisponible={fondsDisponibles.some(f => f.id === "neutre" && f.type === "neutre")}
            neutreApplique={neutreApplique} onFondNeutre={() => choisirFond("neutre")}
            onNavigation={() => basculerPanneauMini("navigation", true)}
            onCadrer={emprise => { setRotationSource(false); allerParPersonne({ emprise }); }} />}
          couches={catalogue} erreurCatalogue={erreurCatalogue} territoire={zoneCarte?.nom ?? paysListe?.find((p) => p.code === paysCourant)?.nom ?? paysCourant ?? null} zone={paysCourant ? { pays: zoneCarte?.pays ?? paysCourant, code: zoneCarte?.code ?? null, rang: zoneCarte?.rang ?? null } : null} onEmprises={setEmpriseSource} onRechargerCatalogue={chargerCatalogue}
          carteDisponible={etatMoteur.cas === "pret"} couchesNatives={composition.couches} onPresentationCarte={setPresentationSource} onLigneProfil={montrerLigneProfil} reglerFournisseurs={espace?.capacites.includes("regler-fournisseurs") ?? false} onCentrer={(c) => { const e = empriseDe(c.emprise?.coordinates); if (e) { setRotationSource(false); setEmpriseSource([c.emprise]); allerParPersonne({ emprise: e }); } }} />}
        <BarreBas carteSeule={!panneauOuvert && !volet && !colorgramOuvert} rechercheOuverte={rechercheOuverte} couchesOuvertes={panneauOuvert && onglet === "couches"}
          enregistrementImpossible={enregistrementImpossible} enregistrementLibelle="Enregistrer"
          onCarte={afficherCarteSeule} onChercher={() => basculerRecherche(!rechercheOuverte)} onCouches={basculerCouches} onEnregistrer={() => void enregistrer()} />
        {volet && (
          <aside className={`gd-volet gd-ouvert${volet === "fiche" ? " gd-feuille" : ""}`} style={volet === "fiche" ? { "--gd-feuille": PARTS_FEUILLE[cranFeuille] } as CSSProperties : undefined} aria-label={({ fiche: "Fiche d'information", valeur: "Valeur au point", donnees: "Données", cartes: "Mes cartes", partage: "Partager la carte", "partage-collection": "Partager la collection", collection: "Collection", etudes: "Études", import: "Importer", export: "Exporter", terrain: "Terrain", emplacements: LIBELLE_EMPLACEMENTS, site: "Que sait-on d'ici ?", "site-prive": LIBELLE_SITE_PRIVE, champs: LIBELLE_CHAMPS })[volet]} data-gd-volet-ouvert={volet}>
            {volet === "fiche" && <PoigneeFeuille cran={cranFeuille} onCran={setCranFeuille} />}
            <div className="gd-ligne-titre"><h2>{({ fiche: "Fiche d'information", valeur: "Valeur au point", donnees: "Données : catégories et couches", cartes: "Mes cartes", partage: "Partager la carte", "partage-collection": "Partager la collection", collection: "Collection", etudes: "Études", import: "Importer des données", export: "Exporter", terrain: "Terrain haute résolution", emplacements: LIBELLE_EMPLACEMENTS, site: "Que sait-on d'ici ?", "site-prive": LIBELLE_SITE_PRIVE, champs: LIBELLE_CHAMPS })[volet]}</h2><button type="button" onClick={() => setVolet(null)}>Fermer</button></div>
            {volet === "valeur" && valeurPoint && <FicheValeur {...valeurPoint} onFermer={() => { setVolet(null); setValeurPoint(null); }} />}
            {volet === "fiche" && ficheObjet}
            {volet === "donnees" && <GestionDonnees rangement={rangement} erreur={erreurRangement} couches={catalogue} onChange={chargerRangement} />}
            {volet === "cartes" && <MesCartes pose={!erreurCarte && !globeSourceActif && <PoseCarte camera={composition.camera} onPoser={(x) => moteur.current?.poser(x)} />} carte={carte} nouvelle={!carte} enregistrerSous={enregistrerSousCarte} onFinEnregistrerSous={() => setEnregistrerSousCarte(false)} onOuvrir={(id) => void ouvrirCarte(id)} onCarteModifiee={(c) => { setCarte(c); setEtatForce(null); }}
              onNouvelle={nouvelleCarte}
              proteger={etat.etat !== "enregistree"}
              onReprendre={camera => {
                setComposition(active => reprendreCadrage(active, camera));
                allerParPersonne(camera);
                setAnnonce("Cadrage repris. Les couches et le fond sont conservés.");
                if (estTelephone()) setVolet(null);
              }}
              onEnregistrerSous={async (nom, collectionId, vue) => {
                const c = await api.creerCarte(nom, composition, collectionId, vue ? sessionColorgram?.applied : undefined, miniatureCourante().miniature);
                localeEnregistreeSous.current = carte ? null : c.id; setCarte(c); setComposition(c.composition); setEtatForce(null); ecrireLocal(CLE_DERNIERE_CARTE, c.id); setAnnonce(`Carte « ${c.nom} » enregistrée.`); if (collectionId) await collection.rafraichir(collectionId).catch(() => undefined); }} />}
            {volet === "partage" && (carte && partage ? partage({ genre: "carte", id: carte.id, nom: carte.nom }) : <p role="status">Enregistrez la carte avant de la partager.</p>)}
            {volet === "partage-collection" && (collection.ouverte && partage ? partage({ genre: "collection", id: collection.ouverte.id, nom: collection.ouverte.nom }) : <p role="status">Ouvrez une collection avant de la partager.</p>)}
            {volet === "collection" && <PanneauCollection etat={collection} mode={modeCollection} onMode={setModeCollection} carte={carte} onOuvrirCarte={(id) => void ouvrirCarte(id)} images={{ enCours: priseImages, motif: priseImages ? null : motifImagesImpossibles, prendre: prendreImages }} onAnnonce={setAnnonce} />}
            {volet === "etudes" && <Etudes composition={composition} outil={outil} trace={trace} tracePret={tracePret} couchesPolygones={couchesPolygones} zones={zones} onOutil={setOutil} zoneFiltre={zoneFiltre} onFiltrerZone={filtrerZone}
              onTerminer={() => moteur.current?.terminerTrace()} onAnnulerTrace={() => { moteur.current?.annulerTrace(); setTrace(null); setTracePret(null); }} onZonesChangees={chargerZones} onTraceCoordonnees={tracerParCoordonnees} tampon={tampon} onTampon={setTampon} onApercuZone={setApercuZone}
              decoupage={{ carte, enregistree: etat.etat === "enregistree", couches: couchesConnues, demande: decoupageDemande,
                onDemandeLue: () => setDecoupageDemande(null), onCouchesLues: connaitre, onEnregistrer: () => { if (!enregistrementImpossible) void enregistrer(); } }}
              diagrammeAdresse={diagrammeAdresse} zonesLues={zonesLues} zonesLimite={zonesLimite} zonesEchec={zonesEchec} onRelireZones={chargerZones} diagrammeConsomme={diagrammeConsomme} onDiagrammeConsomme={setDiagrammeConsomme} demande={demandeEtudes} onDemandeSuivie={() => setDemandeEtudes(null)}
              centreCarte={erreurCarte ? null : { repere: "geographic", lon: composition.camera.lon, lat: composition.camera.lat }}
              onCentrer={(g) => { const e = empriseGeometrie(g); if (e) allerParPersonne({ emprise: e }); }} />}
            {volet === "import" && <Import onCoucheImportee={async (id) => { const c = await api.couche(id); connaitre([c]); chargerCatalogue(); setComposition((x) => ajouterCouche(x, c.id, c.version.id, c.styleDefaut)); const e = empriseDe(c.emprise?.coordinates); if (e) allerParPersonne({ emprise: e }); }} />}
            {volet === "terrain" && <PanneauTerrain onImageAltitude={imageAltitude} t={terrain} outil={outil} onOutil={choisirOutil} onCentrer={(e) => allerParPersonne({ emprise: e })}
              vue={versionEmprise >= 0 ? moteur.current?.emprise() ?? null : null} zoneEtude={zoneActive ? { nom: zoneActive.nom, geometrie: zoneActive.geometrie } : null} zoom={composition.camera.zoom} onTraceCoordonnees={tracerParCoordonnees} />}
            {volet === "emplacements" && <PanneauEmplacements centre={() => (erreurCarte ? null : { lon: composition.camera.lon, lat: composition.camera.lat })}
              onCentrer={(c) => allerParPersonne({ lon: c.lon, lat: c.lat, zoom: Math.max(composition.camera.zoom, 15) })} onAnnonce={setAnnonce} />}
            {volet === "site-prive" && <PanneauSitePrive zones={zones} trace={traceSite} dessinEnCours={dessinSite} onDessiner={dessinerSite} onAnnulerDessin={annulerDessinSite}
              fondExterne={ongletPage === "source" ? !neutreApplique : fond.type !== "neutre"} onFondNeutre={() => choisirFond("neutre")}
              onCentrer={e => {
                if (ongletPage === "source") {
                  if (!neutreApplique || sessionVolet.garde === null) { setAnnonce(textesContexte.attendre); return; }
                  setApercuPrive(true);
                  setRotationSource(false);
                }
                allerParPersonne({ emprise: e, zoomMax: ZOOM_CADRAGE_SITE,
                  masqueBas: hauteurMasquee(conteneurCarte.current?.getBoundingClientRect(), document.querySelector("[data-gd-volet-ouvert]")?.getBoundingClientRect()) });
              }}
              onAffichage={surAffichageSite} onGarde={surGardeSite} onAnnonce={setAnnonce} />}
            {volet === "champs" && <PanneauChamps carte={champCarte} onVue={surVueRecit}
              vue={() => (etatMoteur.cas === "pret" ? { ...compositionCourante.current.camera } : null)} />}
            {volet === "site" && <VoletSite capacites={espace?.capacites ?? []} site={site} rayonM={RAYON_SITE_M} onLire={lireSite} onCopierReference={copierReferenceSite} />}
            {volet === "export" && <Export key={`${carte?.id}:${carte?.revision}:${etat.etat}`}
              composition={composition} zone={zoneActive} carte={carte} fond={fondTrouve} couches={couchesConnues} enregistree={etat.etat === "enregistree"} analyses={analysesIds} preparation={preparationExport()} onExporter={exporter} />}
          </aside>
        )}
      </div>
      {coucheDeTable && ongletPage === "cartes" && <div className="gd-tiroir"><TableAttributs couche={coucheDeTable} zone={zoneActive ? { id: zoneActive.id, nom: zoneActive.nom } : null} filtreActif={composition.couches.find((k) => k.coucheId === coucheDeTable.id)?.filtre ?? null}
        onFiltre={(f: FiltreCouche | null) => setComposition((c) => definirFiltre(c, coucheDeTable.id, f))} onFermer={() => setCoucheTable(null)}
        onSelection={(code) => { setSelection({ coucheId: coucheDeTable.id, code }); void ouvrirFiche(coucheDeTable.id, code).then(() => undefined); }} /></div>}
    </div>
  );
}

export default PageGeoData;

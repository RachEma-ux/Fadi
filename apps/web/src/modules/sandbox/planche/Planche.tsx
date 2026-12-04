/**
 * Mode « Planche » de l'Atelier (cahier-planche MO-1, §3, lot 2) : géométrie libre façon SketchUp pour le Web, en
 * disposition Canevas (D-156) — dessin plein écran, barre d'outils verticale à gauche (outils « barre » du catalogue,
 * outil récent, grille « … »), colonne de panneaux à droite (Instructeur), barre du bas (barre d'état `aria-live`,
 * champ Mesures). Toute la logique des outils est dans les machines d'états pures de `@parcours/sandbox-planche-model` :
 * cette interface ne fait que traduire pointeur et clavier en `EvenementOutil`, appeler `traiter`, puis afficher
 * `vue()`. Brouillon LOCAL (C6) : aucun envoi au serveur, aucune commande ; annuler / rétablir local.
 */
import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  EXTRUSION_TEXTE_3D,
  HAUTEUR_TEXTE_3D,
  IDENTITE,
  adoucirAretes,
  adoucirLisser,
  afficherTout,
  appliquerDeltaPlanche,
  analyserSaisie,
  saisieDuProjet,
  appliquer as appliquerMatrice,
  baliserOccurrences,
  boiteOccurrence,
  cibleDans,
  configurerTexte3D,
  lireAlignementTexte3D,
  lireAxesMesure,
  contexte as contexteDe,
  famillesNumerotation,
  lirePrefixes,
  nomsNumerotes,
  numeroterEnSerie,
  ordreDeLecture,
  piloterCote,
  nouvellesSortiesDePlage,
  type Cote,
  type DirectionCote,
  cheminOccurrence,
  detacherLiens,
  liensDesFaces,
  copier,
  differencePlanche,
  diviserCourbes,
  eclater,
  effacerEntites,
  etendreSelection,
  exporterObj,
  exporterStl,
  aretesCollees,
  donneesIfcDe,
  empreinteCourte,
  enveloppeNatif,
  importerIfc,
  inverserMatrice,
  lireEchelleColle,
  lireIfcComplet,
  lireTraceColle,
  METRES_PAR_UNITE_COLLE,
  REPERE_DU_MODELE,
  objetsNonAffiches,
  ouvrirEnveloppeNatif,
  nomGroupeFichier,
  poserTracesGroupes,
  preparerExport,
  rapportExport,
  rapportImportMaillages,
  sommetsColles,
  texteCoordonnee,
  texteRapport,
  EXTENSION_NATIF,
  type BrancheEtage,
  type LectureColle,
  type RapportEchange,
  type UniteColle,
  genreAnnotation,
  grouper,
  grouperVide,
  deplacerVersContexte,
  intersecterAvecModele,
  inverserFaces,
  machineParId,
  masquerEntites,
  matriceChemin,
  modeleVide,
  modifierAnnotations,
  modifierMatiere,
  remplacerMatiere,
  supprimerMatiere,
  elementsDeMatiere,
  modifierDefinition,
  modifierPlanDeCoupe,
  nombreOccurrences,
  normalize,
  add as ajouterV,
  cross as vectoriel,
  scale as echelleV,
  opererSolides,
  orienterFaces,
  outilParId,
  OUTILS,
  barreGaucheSandbox,
  basculerExtension,
  BORNES_EXTENSION,
  normaliserRaccourci,
  ErreurL8,
  ErreurComposant,
  lireExtrusion,
  changerHauteurExtrusion,
  lireEpaisseurs,
  lireCouches,
  epaisseurTotale,
  creerCouches,
  prolongerArete,
  soustraireEnGardant,
  ecreterParEnveloppe,
  objetsEntreAltitudes,
  lireAltitudes,
  empreintesEnPlan,
  aireProjetee,
  longueurCourbes,
  modeleEclate,
  lireFichierComposant,
  poserComposant,
  composantDe,
  regenererComposant,
  remplacerOccurrences,
  definitionDepuisFichier,
  suivreOuvertures,
  ID_CALER,
  ID_BOITE,
  ID_MIROIR,
  ID_POSER_BAIE,
  ID_POSER_GARDE_CORPS,
  IDS_POINTAGE_L8,
  ID_COURSE_SOLAIRE,
  ID_DIAGRAMME_SOLAIRE,
  ID_ALTITUDE_TERRAIN,
  PLAFOND_POINTS_TERRAIN_SITE,
  altitudeTerrainSite,
  construireTerrainSite,
  controlerReferences,
  depuisDessin,
  planTerrainSite,
  poserGrilleCotesTerrain,
  poserTerrainSite,
  referenceVerticaleDe,
  terrainSiteDe,
  type ParametresTerrainSite,
  type SourceTerrainLue,
  ID_COTE_FOND_DAO,
  genreBaie,
  type Pose,
  type ParEclatement,
  choixEffectif,
  cleCommandeExtension,
  clesMasquees,
  idBarreExtension,
  imageIcone,
  nomAppelPanneau,
  BORNES_OUTIL,
  MACHINE_OUTIL_EXTENSION,
  avecDescription,
  cleOutilExtension,
  raccourcisAffiches,
  lireCleOutilExtension,
  lireDescriptionOutil,
  nomAppelOutil,
  type CurseurOutil,
  type EtatOutilExtension,
  type EvenementOutilExtension,
  nomAppelCommande,
  destinatairesEvenement,
  resumerChangement,
  type CauseEvenement,
  type EvenementExtension,
  type AccesPlanche,
  type FichierLu,
  type EntreeDeclaree,
  type PaquetExtension,
  type ValeursSaisie,
  contenuExtension,
  entreeDeCle,
  extensionActive,
  extensionDeCle,
  EXTENSIONS_SANDBOX,
  entreeOutil,
  entreePanneau,
  entreesSandbox,
  entreeSandbox,
  type Pictogramme as DescriptionPictogramme,
  peindreFacesCote,
  peindreOccurrences,
  normaliserTexte,
  rechercherOutil,
  rendreUnique,
  renommerOccurrence,
  sub,
  verrouillerOccurrences,
  viser,
  viserAnnotation,
  type AdaptateurBooleens,
  type MetadonneesDefinition,
  type ReglagesPlanche,
  type Scene,
  type Vec3,
  type ContexteOutil,
  type EtatTexte3D,
  type EvenementOutil,
  type Modele,
  type Outil,
  type ParametresTexte3D,
  type Touche,
  type Transition,
  type VueOutil,
  FRAPPE_SEULE_VIDE,
  appuiFrappe,
  consommerFrappe,
  oublierFrappe,
  relacheFrappe,
  type EtatFrappeSeule,
  type ModificateurSeul,
  type SectionCourante,
  csvDebit,
  effacerEtiquettesPieces,
  CHOIX_NETTOYAGE_DEFAUT,
  type Emplacement,
  type PointDeBase,
  nordDepuisArete,
  annotationsDe,
  REGLAGES_DEFAUT,
  matriceMonde,
  type ComposantDynamique,
  definirDynamique,
  definirParametre,
  definirParametreGroupe,
  redessinerDynamique,
  redessinerLecteursDuProjet,
  type ChoixNettoyage,
  controlerModele,
  releverDefauts,
  compterDefauts,
  batimentPresent,
  releverBatiment,
  compterBatiment,
  idsDeRubrique,
  graviteBatiment,
  type PointBatiment,
  type RubriqueBatiment,
  corrigerDefaut,
  indiceDefaut,
  reglagesControle,
  changerReglagesControle,
  preparerFondDao,
  pointsFondDao,
  souderEcartFondDao,
  diagnostiquerSolide,
  reparerSolide,
  ReparationRefusee,
  MOTIFS_REPARATION,
  type MotifReparation,
  type DiagnosticSolide,
  segmentsDiagnostic,
  objetsLourds,
  type OrdreLourds,
  type PointFondDao,
  coteDuPoint,
  fusionnerVolumes,
  lireReglesPieces,
  poserReglesPieces,
  evaluerPieces,
  controlerSite,
  type OptionsFondDao,
  type ReglagesControle,
  type EtatSite,
  nettoyerModele,
  objetsNonSolides,
  rienANettoyer,
  listeDebit,
  numeroterPieces,
  etiquettesDebit,
  poserEtiquettesPieces,
  reperesRenumerotes,
  trierDebit,
  type LigneDebit,
  axesDesPieces,
  separerDiagnostic,
  changerSectionPiece,
  tournerPieceAxe,
  CLES_PERSONNALISABLES,
  MAX_NOM_REGROUPEMENT,
  MAX_REGROUPEMENTS,
  idRegroupement,
  changerLongueurArete,
  changerUnite,
  exclureDeLAccrochage,
  formaterLongueurUnite,
  placerSommet,
  poserParametre,
  remettreAEchelleImport,
  repartir,
  repeterGuide,
  supprimerParametre,
  type GenreAccrochage,
  type UniteSaisie,
  type OperationDeclaree,
  BORNES_PLANCHE_SERVEUR,
  type LigneEchelle,
  type LignePlume,
  type TableCalques,
  libelleEchelle,
  rapportPolicePdf,
  type CompositionFeuille,
  controlerLisibilite,
  htmlHorsLigne,
  htmlImpression,
  controlesImpression,
  proposerEchelleFormat,
  positionDansLaZone,
  type PropositionEchelleFormat,
  lierFenetres,
  extraireDetail,
  poserCoteFeuille,
  poserPointCoordonne,
  retirerPointCoordonne,
  poserTableauPoints,
  csvPoints,
  definirNote,
  retirerNote,
  poserNote,
  retirerNotePosee,
  ajouterSurface,
  modifierSurface,
  poserSymbole,
  modifierSymbole,
  ajouterFleche,
  retirerFleche,
  noteProposee,
  symbolesGabarit,
  pointDeBaseDe,
  LIBELLES_D4C,
  retirerCotesFeuille,
  ajouterChaineNiveaux,
  ajouterControle,
  modifierControle,
  retirerControle,
  inverserEscalier,
  delierFenetre,
  effacerRemplacements,
  type DefautLisibilite,
  type PolicesPdf,
  reglerTableEchelles,
  reglerTablePlumes,
  reglerTableCalques,
  reglagesDe,
  styleEffectif,
} from "@parcours/sandbox-planche-model";
import { chargerPolicesPdf } from "./polices-pdf";
import { etatUi, useEtatUi } from "../etat-ui";
import { FilArianePlanche } from "../fil-ariane-planche";
import { MenuPlanche, ECHELLE_UNITE, nomAffiche, type ActionsMenuPlanche, type ExtensionsMenu, type FormatEchange, type FormatsExtension, type UniteFichier } from "./menu-planche";
import {
  type ContexteTravail,
  type HistoriqueContextes,
  contexteDepuisDocument,
  CONTEXTE_MODELE,
  contextePrecedent,
  contexteTemporaire,
  contexteDuModele,
  ajouterNiveau,
  lireSaisieNiveau,
  modifierNiveau,
  niveauSuivant,
  niveauxTries,
  tableauLocaux,
  metre as metreDe,
  csvMetre,
  texteCopieMetre,
  aireMetree,
  ajouterMotifs,
  associerMotif,
  familleSimple,
  lirePat,
  modifierMotif,
  planDeCoupeActif,
  coupeDeLEtage,
  hauteurDePlan,
  lireHauteurDePlan,
  lireSolFini,
  modifierSolFini,
  modifierHauteurDePlan,
  projeterPlan,
  supprimerMotif,
  svgPlan,
  type ResultatMotif,
  ajouterFenetre,
  composerFeuille,
  creerFeuille,
  modifierFenetre,
  type ModificationFenetre,
  modifierFeuille,
  nomFichierFeuille,
  numeroFeuilleSuivant,
  pdfFeuilles,
  dxfFeuille,
  dxfVue,
  relireDxf,
  lireIfcStructure,
  importerIfcStructure,
  exporterIfcStructure,
  ifczip,
  relireIfcStructure,
  poserProprieteIfc,
  retirerProprieteIfc,
  type GenreProprieteIfc,
  controlerAvantEmissionIfc,
  classerObjetIfc,
  classesAExporter,
  type ConstatIfc,
  type LectureIfcStructure,
  type SchemaIfc,
  compterStatuts,
  statuerOccurrences,
  type StatutTravaux,
  hachuresTropDenses,
  relirePdf,
  supprimerFenetre,
  supprimerFeuille,
  type Feuille,
  type LibellesFeuille,
  type ResultatFeuille,
  poserMurs,
  chainesDAretes,
  COUCHES_MUR_MAX,
  modifierCouchesMur,
  jonctionsNonResolues,
  suivreMursDeplacesAvecOccurrences,
  coteInterieur,
  projeterElevation,
  verifierElevation,
  svgFeuille,
  PROFONDEUR_ELEVATION_DEFAUT,
  creerTypeMur,
  typeDepuisMur,
  modifierTypeMur,
  dupliquerTypeMur,
  supprimerTypeMur,
  remplacerTypeMurs,
  typesMursTries,
  scinderMur,
  cibleReductionMaillage,
  appliquerReductionMaillage,
  type ResultatApercuReduction,
  apercuVolumeBatiment,
  poserPropositionScan,
  anglesConge2D,
  apercuConge2D,
  appliquerConge2D,
  pointsConge2D,
  apercuConge3D,
  appliquerConge3D,
  chaineAretes,
  fondPourScan,
  axePropositionScan,
  type PropositionScan,
  type ImageGrise,
  creerBatimentDepuisVolume,
  lireVolume,
  joindreMurs,
  longueurAxe as longueurAxeMur,
  lignesMenuiseries,
  traceBaie,
  csvMenuiseries,
  type LigneMenuiserie,
  mursDuType,
  epaisseurType,
  couchesDuMur,
  type CoucheMur,
  type ErreurTypeMur,
  type ElevationVue,
  bilanCircuits,
  creerCircuit,
  modifierCircuit,
  nomCircuitSuivant,
  supprimerCircuit,
  lireNombreSaisi,
  type JonctionMur,
  type ReferenceMur,
  type GenreBaie,
  type SaisieBaie,
  modifierBaie,
  repererBaie,
  nommerGuide,
  styliserTextes,
  type ChangementStyle,
  retirerBaie,
  modifierDalle,
  retirerTremie,
  modifierToiture,
  modifierEscalier,
  gardeCorpsDeOccurrence,
  gardeCorpsAgence,
  modifierGardeCorps,
  repereGardeCorps,
  calculGardeCorps,
  lireChemin,
  erreurParametresGardeCorps,
  type ParametresOutilGardeCorps,
  rampeDeOccurrence,
  modifierRampe,
  repereRampe,
  lireRampe,
  erreurParametresRampe,
  type ParametresOutilRampe,
  resegmenterCourbe,
  escalierIntact,
  dalleDArrivee,
  empreinteEscalier,
  type TypeToiture,
  type SourceContourToiture,
  type UsageDalle,
  type SourceContourDalle,
  localDeLaFace,
  numeroSuivant,
  creerLocal,
  modifierLocal,
  supprimerLocal,
  lireSaisieLocal,
  lireFauxPlafond,
  modifierFauxPlafond,
  type SaisieLocal,
  type ErreurLocal,
  rattacherAuNiveau,
  rattacherNouveauxObjets,
  synchroniserEtagesLies,
  repeterEtage,
  retablirException,
  detacherEtage,
  etatLien,
  nomsProposes,
  lireSaisieRepetition,
  type EtatLien,
  type ErreurRepetition,
  type ErreurArase,
  lirePointsMesures,
  marquerAretesMesurees,
  lireRaccord,
  poserZoneArase,
  modifierRaccord,
  repereDuNiveau,
  supprimerNiveau,
  texteAltitude,
  type ErreurNiveau,
  deplacerOrigine,
  pivoterRepere,
  type BaseAxe,
  type NomAxe,
  type PlanRepere,
  historiqueInitial as historiqueContextes,
  planDuContexte,
  pousserContexte,
  repereDepuisFace,
  repereDuContexte,
  ID_RESERVE,
  ID_CALAGE,
  calerFond,
  choisirMethode,
  fondsDe,
  importerFond,
  resolutionDeclaree,
  saisirResolution,
  appliquerFiche,
  ENTREE_DEUX_TEMPS,
  FAMILLES_DEUX_TEMPS,
  RUBRIQUES_DEUX_TEMPS,
  troisTemps,
  type FamilleDeuxTemps,
  afficherReference,
  echelleDeLaBarre,
  echellesDuTexte,
  estEchellePdf,
  insererPagePdf,
  estPageVectorielle,
  lirePdfRecuAsync,
  deplierSiZip,
  poseImagePdf,
  type PointPdf,
  ajouterReference,
  controlerRecolement,
  deplacerReference,
  lireMaillages,
  maillagesReference,
  formatDuFichier,
  estFormatRefuse,
  lireScene,
  resumerScene,
  maillagesDeScene,
  poserScene,
  ANGLE_VIF_ALLEGEMENT,
  type BilanAllegement,
  type OptionsAllegement,
  type SceneConstruite,
  type AxeHaut,
  type FormatFabricant,
  lireKml,
  homographie,
  rectangleReference,
  residusRedressement,
  cadreRedresse,
  redresserPixels,
  type VerticalFond,
  type PixelFond,
  IMAGE_FOND_MAX,
  ecrireVisionneuse,
  trianglesVisionneuse,
  maquetteVisionneuseNonVide,
  ecrireLot,
  apercuManifeste,
  nomSortie,
  nomArchive,
  noterLot,
  enregistrerJeu,
  dateSuisse,
  empreinteLot,
  type SortieLot,
  ErreurNuagePoints,
  ajusterPlan,
  empriseNuage,
  estNuage,
  formatNuageDuNom,
  lireNuagePoints,
  nuageDansProjet,
  placementNuageDefaut,
  trancheNuage,
  type BoiteNuage,
  type NuagePointsLu,
  type FichierLot,
  versionVisionneuse,
  empreinteAbregee,
  empreintePlanche as empreinteDeLaPlanche,
  lireKmz,
  pointsKml,
  poserKml,
  type LectureKml,
  type LectureScene,
  positionsReference,
  rechargerReference,
  referencesDe,
  reglerOpaciteReference,
  reglerTolerance,
  sommetsDuDessin,
  supprimerReference,
  trianglesAuProjet,
  verrouillerReference,
  ErreurImport,
  type ResultatRecolement,
  type ResultatReference,
  secondTemps,
  calageImageDuFond,
  comparerFiche,
  ecrireCalageImage,
  ecrireFicheCalage,
  ficheDuProjet,
  lireCalageImage,
  lireFicheCalage,
  normaliserSysteme,
  poseDepuisCalageImage,
  systemeDuPrj,
  EXTENSIONS_CALAGE_IMAGE,
  FICHE_MAX,
  type CalageImage,
  type FicheCalage,
  type GeoFond,
  type PoseFond,
  reglerOpacite,
  saisirCible,
  saisirLongueur,
  supprimerFond,
  supprimerPointCalage,
  verrouillerFond,
  type ResultatFond,
  type OriginalFond,
  filtrerReserves,
  leverReserve,
  lotsDesReserves,
  modifierReserve,
  reservesDe,
  supprimerReserve,
  type ResultatReserve,
  type StatutReserve,
  ajouterRegleHauteur,
  REGLES_HAUTEUR_MAX,
  basculerControle,
  definirEnveloppe,
  enveloppeDe,
  modifierRegleHauteur,
  supprimerRegleHauteur,
  type LigneControle,
  type ResultatControleEnveloppe,
  type ResultatReglages,
} from "@parcours/sandbox-planche-model";
import { contexteMemorise, memoriserContexte } from "./contexte-travail";
import { BarreReperes, libellePlan } from "./BarreReperes";
import { PanneauReperes } from "./PanneauReperes";
import { PanneauOrigineComposant } from "./PanneauOrigineComposant";
import { type OptionsOrigine, changerOrigineLot, detacherRepereLie, enregistrerRepereLie, mettreAJourDepuisSource, modeleAExporter } from "@parcours/sandbox-planche-model";
import {
  captureDuContexte,
  contexteDeScene,
  contexteEnregistre,
  dupliquerRepere,
  enregistrerRepere,
  etatRepereActif,
  mettreAJourRepere,
  renommerRepere,
  reperesEnregistres,
  supprimerRepere,
} from "@parcours/sandbox-planche-model";
import { COMMANDES_REPERES, type IdCommandeRepere, disponibiliteRepere, nomRepereActif, planSuivant, verrouApplicable } from "./commandes-reperes";
import { courseSolaire, dateDuRang, lireAltitude, type ResultatCourseSolaire } from "@parcours/sandbox-planche-model";
import { DATES_ETUDE_DEFAUT, type DateEtude, MAX_SCENES_ETUDE, RAYON_DIAGRAMME_DEFAUT, RAYON_DIAGRAMME_MAX, RAYON_DIAGRAMME_MIN, diagrammeSolaire3D, ecrireZip, planEtudeSolaire, poserDiagrammeSolaire, texteHeureEtude } from "@parcours/sandbox-planche-model";
import { CaseJourneeChoisie, SectionDiagrammeSolaire, SectionEtudeSolaire, SectionPeriodesMasquees, SectionSerieImages, nomDateCompleteF17, nomDateF17, nomSceneEtude, nombreF17, couleurCourse } from "./panneaux-f17";
import { decoderTir, type LectureTrame, type ProfilTelemetre } from "@parcours/sandbox-planche-model";
import { typesDeLaSelection } from "@parcours/sandbox-planche-model";
import { DialogueFiltre } from "./dialogue-filtre";
import { creerDossierScenes, decalerDansListe, deplacerDansListe, dupliquerScene, feuillesCitantScene, nomCopieScene, nomNouveauDossier, renommerDossierScenes, renommerScene, supprimerDossierScenes, type CibleListe } from "@parcours/sandbox-planche-model";
import { DialogueSupprimerScene, type ActionsListeScenes, type EditionListe } from "./liste-scenes";
import { decalageLegal, fuseauxDuNavigateur } from "./fuseaux";
import { PanneauTerrain, type SaisieTerrain } from "./panneau-terrain";
import { ErreurTerrainGeoData, lireAltitudeGeoData, lireRangs } from "./terrain-geodata";
import { DiagrammeCourseSolaire, EtiquetteVise, RappelSysteme, SectionSystemes, SectionZeroProjet } from "./panneaux-l5";
import { compter as compterContexte, exporterGltf, exporterIfc, maillagesPlanche, nonEtanchesDe, omisExport, poserImport } from "@parcours/sandbox-planche-model";
import { activerVariante, apercuRetenir, comparerVariantes, creerVariante, nomSuivant, recopierDansVariante, renommerVariante, retenirVariante, suivreVariante, supprimerVariante, varianteActive, varianteDe, variantesDuModele, type ColonneComparatif } from "@parcours/sandbox-planche-model";
import { type EtatImport, lancerImport, noterPose } from "./import-hors-fil";
import { ajouterEntree, chargerJournal, dernieresEntrees, enregistrerJournal, supprimerJournal, type EntreeJournal } from "./journal-planche";
import { avecCourante, avecInfo, avecNouvelle, chargerIndex, enVariante, enregistrerIndex, indexInitial, nouvelId, planche as plancheDe, sansPlanche, supprimerDocument, variantesDe, type IndexPlanches, type InfoPlanche } from "./registre-planches";
import { ChoixPeripherique } from "../panneaux/Navigation";
import { CATALOGUE, LANGUE_INTERFACE, type CleMessage, t } from "../messages";
import { AvisExtensions, CadrePanneauExtension, DialogueFichierExtension, DialogueSaisieExtension, IconeExtension, ajouterAvis, clePanneauExtension, retirerFichier, retirerSaisie, texteFiche, useExtensionsAjoutees, type AvisAffiche, type FichierDemande, type ReponseActionPanneau, type SaisieOuverte } from "./extensions-installees";
import { creerHoteExtension, type HoteExtension, type IssueAppelExtension } from "./hote-extensions";
import { ChoixLangue } from "../../../components/ChoixLangue";
import { annuler, enregistrer, historiqueInitial, operationAAnnuler, operationARetablir, retablir, type Historique, type Pas } from "./historique";
import { chargerBrouillon, chargerSuiviServeur, enregistrerBrouillon, enregistrerSuiviServeur, lireBrouillon, serialiserBrouillon, type SuiviServeur } from "./brouillon";
import { envoyerPlanche, lirePlancheServeur, listerPlanchesServeur, retirerPlancheServeur, type PlancheServeur } from "./planches-client";
import { choixOuverture, reunirPlanches, type ListePlanches } from "./planches-du-compte";
import { empreinteDessin } from "./empreinte-dessin";
import { dateHeureServeur } from "./informations-planche";
import { creerSynchroServeur, type EtatServeur } from "./synchro-serveur";
import { BandeauRefusServeur, DialogueConflitServeur, nomCopieNavigateur } from "./serveur-planche";
import { creerSauvegardeBrouillon, type EtatSauvegarde } from "./sauvegarde-brouillon";
import { OUTILS_BOOLEENS, OUTILS_CAMERA_TEMPORAIRES, afficherRaccourci, commenceSaisie, disponibilite, estOutilCamera, estRecherche, libelleOutil, lotPrevu, nomOutil, outilDuClavier, outilsDeBarre, pictoOutil, raccourciClavier, raccourciOutil, sectionsGrille, titreOutil, toucheEtat, type OutilCamera } from "./outils-planche";
import { HAUTEUR_OEIL_DEFAUT, OPTIONS_AFFICHAGE_DEFAUT, VuePlanche, type OptionsAffichage, type VueStandard } from "./vue-planche";
import { DialogueComposant, DialogueDeplacer, MenuContextuel, NavigateurPlanche, PanneauAdoucir, PanneauAffichage, PanneauComposants, PanneauInfoEntite, type ChangementPanneauSaisi, PanneauInfoModele, PanneauOmbres, PanneauScenes, PanneauStyles, type EntreeMenu, type ParametresComposant } from "./panneaux-objets";
import { type ActionBarre, BarreActions } from "../panneaux/BarreActions";
import { ActionsBandeau, BoutonBandeau } from "../panneaux/ActionsBandeau";
import { MenusBandeau, type EntreeMenuBandeau, type MenuBandeau } from "../panneaux/MenusBandeau";
import { tailleFenetreDetachee } from "./taille-fenetre-detachee";
import { largeurVueEcranLarge } from "./ecran-large";
import { COMMANDES_DEUX_TEMPS, OUTILS_TROIS_TEMPS, commandeDuClavier, commandeDuSecondTemps, commandeDuTroisiemeTemps, commandesDeLaFamille, estEntreeDeuxTemps, familleDeLaPorte, famillesAvec, rechercherCommandes, routeeParLeRegistre, touchesApresEntree, type EntreeRegistre } from "./registre-commandes";
import { useNavigationBarre } from "../navigation-barre";
import { IconeSandbox, Pictogramme } from "../pictogrammes/Pictogramme";
import { curseurOutil } from "../pictogrammes/curseur";
import { usePreferencesSandbox } from "../preferences/usePreferencesSandbox";
import { PanneauPersonnaliser } from "../preferences/PanneauPersonnaliser";
import { COMMANDES_CONTROLE, disponibiliteControle, type IdCommandeControle, COMMANDES_RESERVES, disponibiliteReserve, type IdCommandeReserve, COMMANDES_ENVELOPPE, disponibiliteEnveloppe, type IdCommandeEnveloppe, COMMANDES_CONSULTATION, disponibiliteConsultation, type IdCommandeConsultation, COMMANDES_FONDS, disponibiliteFond, type IdCommandeFond, COMMANDES_REFERENCES, disponibiliteReference, type IdCommandeReference, COMMANDES_PDF, disponibilitePdf, type IdCommandePdf, COMMANDES_DXF, disponibiliteDxf, type IdCommandeDxf, COMMANDES_TRAVAUX, disponibiliteTravaux, type IdCommandeTravaux, COMMANDES_IFC, disponibiliteIfc, type IdCommandeIfc, COMMANDES_FABRICANT, disponibiliteFabricant, type IdCommandeFabricant, COMMANDES_KML, disponibiliteKml, type IdCommandeKml, COMMANDES_REDRESSEMENT, disponibiliteRedressement, type IdCommandeRedressement, COMMANDES_SOLEIL, type IdCommandeSoleil, COMMANDES_TERRAIN, disponibiliteTerrain, type IdCommandeTerrain, COMMANDES_VISIONNEUSE, disponibiliteVisionneuse, type IdCommandeVisionneuse, COMMANDES_LOT, disponibiliteLot, type IdCommandeLot, COMMANDES_NUAGE, disponibiliteNuage, type IdCommandeNuage, COMMANDES_TELEMETRE, COMMANDES_PLAN_DE_VOL, disponibilitePlanDeVol, type IdCommandePlanDeVol, COMMANDES_SCENE_PRESENTATION, disponibiliteScenePresentation, type IdCommandeScenePresentation, COMMANDES_LECTEUR, disponibiliteLecteur, COMMANDES_PUBLICATION, disponibilitePublication, type IdCommandePublication, COMMANDES_BIBLIOTHEQUE, COMMANDES_ELEVATIONS, COMMANDES_TYPES_MURS, COMMANDES_MENUISERIES, COMMANDES_EDITION_MUR, disponibiliteEditionMur, type IdCommandeEditionMur, COMMANDES_SESSION_DESSIN, COMMANDES_RESEAUX, disponibiliteSoleil, COMMANDES_REPETER, COMMANDES_MATIERES, type IdCommandeMatiere, COMMANDES_AGENTS, COMMANDES_HISTORIQUE, COMMANDES_RESERVATION, COMMANDES_REDUCTION_MAILLAGE, disponibiliteReductionMaillage, COMMANDES_VOLUME_BATIMENT, disponibiliteVolumeBatiment, COMMANDES_MURS_SCAN, disponibiliteMursScan, COMMANDES_CONGE, disponibiliteConge, COMMANDES_DYNAMIQUE, disponibiliteDynamique, type IdCommandeDynamique, COMMANDES_EMPLACEMENT, disponibiliteEmplacement, type IdCommandeEmplacement, COMMANDES_SCRIPTS, disponibiliteScripts, type IdCommandeScripts, COMMANDES_NUMEROTATION, disponibiliteNumerotation, type IdCommandeNumerotation, COMMANDES_NIVEAUX, disponibiliteNiveau, type IdCommandeNiveau, COMMANDES_LOCAUX, disponibiliteLocal, type IdCommandeLocal, COMMANDES_MUR, disponibiliteMur, type IdCommandeMur, COMMANDES_PLAN, disponibilitePlan, type IdCommandePlan, COMMANDES_FEUILLES, disponibiliteFeuille, type IdCommandeFeuille, COMMANDES_ACCROCHAGE, GENRE_FORCE, disponibiliteAccrochage, type IdCommandeAccrochage, disponibiliteDebit, type IdCommandeDebit, COMMANDES_PIECE, COMMANDES_BARRE_PIECE, disponibilitePiece, occurrenceSeuleSelectionnee, type IdCommandePiece, COMMANDES_CONTEXTE, COMMANDES_DEBIT, COMMANDES_NAVIGATEUR, COMMANDES_OBJETS, COMMANDES_VUE, COMMANDE_DETACHER_LIEN, COMMANDE_FINALISER_VOLUME, PAS_ZOOM, ciblesDeplacement, disponibiliteNavigateur, disponibiliteObjet, disponibiliteVue, type IdCommandeVue, filAriane, liensRompus, type EtatSelectionObjets, type IdCommandeContexte, type IdCommandeNavigateur, type IdCommandeObjet } from "./commandes-objets";
import { BarreOutilsFlottante, type BoutonBarre } from "./BarreOutilsFlottante";
import { barreDeLOutil, barresLivrees, barresPersonnelles, entreesDe, extensionDeLaCommande, groupeDeCommande, idBarreGroupe, nomDeCopie, normaliserBarres, type BarreNommee } from "./barres-nommees";
import { SECTIONS } from "./barres-outils";
import { PanneauProfiles, type ChoixSection } from "./panneau-profiles";
import { REGLAGES_DEBIT_DEFAUT, type ReglagesDebit } from "./reglages-debit";
import type { PanneauDebit as TypePanneauDebit } from "./panneau-debit";
import type { PanneauControle as TypePanneauControle, VueControle } from "./panneau-controle";
import { motifResteSolide } from "./motif-solide";
import type { PanneauDynamique as TypePanneauDynamique } from "./panneau-dynamique";
import type { PanneauEmplacement as TypePanneauEmplacement } from "./panneau-emplacement";
import type { PanneauScripts as TypePanneauScripts } from "./panneau-scripts";
import { differe } from "./chargement-differe";
import { SectionPointDeBase } from "./panneau-point-de-base";
import { PanneauLocaux } from "./panneau-locaux";
import { PanneauMetres, type PorteePanneauMetres } from "./panneau-metres";
import { PanneauFeuilles, nomFormatFeuille } from "./panneau-feuilles";
import type { ActionsReperage, DonneesReperage, EtatReperage } from "./reperage-feuille-ui";
import { lireEtalonnage } from "./echelle-vraie-vue";
import { PanneauReserves, reduirePhoto } from "./panneau-reserves";
import { PanneauEnveloppe } from "./panneau-enveloppe";
import { PanneauConsultations } from "./panneau-consultations";
import { PanneauFonds, reduireFond } from "./panneau-fonds";
import { ECHELLES_UNITE, PanneauReferences, type UniteReference } from "./panneau-references";
import { PanneauFeuillesDxf, PanneauStatutTravaux, type ContenuDxf } from "./panneau-dxf";
import { PanneauIfcStructure, PanneauImportIfc, type FormatFichierIfc } from "./panneau-ifc";
import { PanneauFabricant, type ResumeFabricant } from "./panneau-fabricant";
import { PanneauKml, type ResumeKml } from "./panneau-kml";
import { PanneauRedressement, type ResumeResidus, type SaisieRedressement } from "./panneau-redressement";
import { PanneauVisionneuse } from "./panneau-visionneuse";
import { BandeauLecturePlanDeVol, FrisePlanDeVol, PanneauPlanDeVol } from "./panneau-plan-de-vol";
import { PanneauScenePresentation } from "./panneau-scene-presentation";
import { type AmbianceLecteur, LecteurPresentation } from "./lecteur-presentation";
import { PanneauPublication, type SortiePublication } from "./panneau-publication";
import { type PresentationPubliee, ErreurPresentation, adressePresentation, lireLecteurHorsLigne, listerPresentations, presentationActive, publierPresentation, revoquerPresentation, versBase64 } from "./presentations-client";
import { FORMAT_PUBLICATION, ambiancePubliee, controlerPublication, htmlPresentationHorsLigne, resumePublication, tailleHorsLigne, type PublicationPresentation } from "@parcours/sandbox-planche-model";
import { type DepotSon, SectionsAmbiance } from "./panneau-ambiance";
import { cleDuPlan, deposerSon, interrupteurAmbiance, positionSoleil, reglagesPresentationDe, reglerAmbiance, retirerSon, typeSonDuNom } from "@parcours/sandbox-planche-model";
import { compresserScene as compresserSceneMeshopt } from "./scene-compression";
import { BUDGET_TRIANGLES_ALLEGEE, ECART_ALLEGEE, type ScenePresentation, glbDeScene, preparerScenePresentation, versionLecteur, LARGEUR_TELEPHONE } from "@parcours/sandbox-planche-model";
import { AVERTISSEMENT_SCENES, type PropositionPlanDeVol, accepterPlanDeVol, amortir, boiteDuDessin, cameraALaProgression, deplacerStation, instantsDesStations, mesurerLocal as mesurerLocalVol, plagesDuPlan, planDeVolDe, portesDuModele, progressionVoisine, proposerPlanDeVol, reglerSeparation, trajectoire as trajectoirePlanDeVol, viserStation } from "@parcours/sandbox-planche-model";
import { ApercuManifeste, PanneauLotEchange } from "./panneau-lot-echange";
import { BulleNuage, PanneauNuage } from "./panneau-nuage";
import { ETAT_TELEMETRE_INITIAL, PanneauTelemetre, PastilleTelemetre, type EtatTelemetre } from "./panneau-telemetre";
import { ajouterServiceTelemetre, enregistrerProfilTelemetre, lireProfilsTelemetre, lireServicesTelemetre, oublierProfilTelemetre } from "./telemetre-client";
import { associerTelemetre, type CanalTelemetre, type LiaisonTelemetre } from "./telemetre-bluetooth";
import { PanneauBibliotheque, texteMetres, texteSaisieMetres, type EtatBibliotheque } from "./panneau-bibliotheque";
import { BarreGardeCorps, type ChampGardeCorps, type SaisieGardeCorpsBarre } from "./barre-garde-corps";
import { PanneauGardeCorps } from "./panneau-garde-corps";
import { BarreRampe, type ChampRampe, type SaisieRampeBarre } from "./barre-rampe";
import { PanneauRampe, ProfilRampe } from "./panneau-rampe";
import { PanneauElevations } from "./panneau-elevations";
import { PanneauMateriaux, type EditionMatiere } from "./panneau-materiaux";
import { PanneauTypesMurs } from "./panneau-types-murs";
import { PanneauMenuiseries } from "./panneau-menuiseries";
import { PanneauJoindreMurs, PanneauScinderMur } from "./panneau-scinder-joindre";
import { PanneauReseaux, type OngletReseaux, type SaisieCircuit } from "./panneau-reseaux";
import { DialogueExporterGabarit, SectionDecoupe } from "./fabrication-planche";
import { COMMANDES_FABRICATION, disponibiliteFabrication, type IdCommandeFabrication } from "./commandes-objets";
import { CLASSES_DECOUPE, ECART_GABARIT_DEFAUT, ErreurFabrication, aretesOuvertesGabarit, classerContour, contourDe, dxfGabarit, estGabarit, mettreAPlat, nomFichierGabarit, svgGabarit, type ClasseDecoupe, type FormatGabarit, type OptionsExportGabarit, type Contexte } from "@parcours/sandbox-planche-model";
import { BandeauSessionDessin, PanneauSessionDessin, type EtatPanneauSession, type SessionInvitee } from "./panneau-session-dessin";
import { BoutonAgents, PanneauAgents } from "./panneau-agents";
import { PanneauPropositions } from "./panneau-propositions";
import { creerSessionPropositionsLocales, type EtatPropositionLocale } from "./propositions-locales";
import { ApiSessionsDessin, CanalDessin, SuiviSession, couleursParticipants, lireDessinDeDepart, lireReservations, type ReservationVue, nouvelIdRequete, operationAAnnulerSession, operationARetablirSession, type CurseurDistant, type MessageCanalDessin, type OperationSession, type ProjetDessin, type Refus as RefusSession, type SessionEnCours, type TraceDistant } from "./session-dessin";
import { LIBELLES as LIBELLES_INFERENCE, type TypeInference } from "@parcours/sandbox-planche-model";
import { PanneauReduireMaillage } from "./panneau-reduire-maillage";
import { PanneauVolumeBatiment, type SaisieVolumeBatiment } from "./panneau-volume-batiment";
import { PanneauConge, type SaisieConge } from "./panneau-conge";
import { PanneauMursScan, type EtatPropositionScan } from "./panneau-murs-scan";
import { calculerMursScan, imageGriseDuFond, type IssueScan } from "./murs-scan-hors-fil";
import { calculerReduction, revisionContenu, type IssueReduction } from "./reduction-hors-fil";
import { type ModificationFeuille, poseDeElement } from "@parcours/sandbox-planche-model";
import { declarerEnPanneau, definirMatierePanneau, modifierPanneau, reperesPanneau, type ChangementPanneau } from "@parcours/sandbox-planche-model";
import { chantsParMatiere, csvDebitPanneaux, etiquettesPanneaux, lignesExportables, listeDebitPanneaux, reperesPanneauxRenumerotes, totauxParMatiere, trierDebitPanneaux, type LignePanneau } from "@parcours/sandbox-planche-model";
import { lireBibliothequeElements, type ElementLu } from "./bibliotheque-client";
import { ErreurProjection, lireSystemesConnus, projeterVersSysteme, type SystemesConnus } from "./projections-client";
import { PanneauPdfRecu, fichierImagePdf, type EtatPdf } from "./panneau-pdf-recu";
import { ErreurFichierReference, archiverFichierReference, lireFichierReference } from "./references-client";
import { ErreurArchiveFond, archiverOriginalFond, archiverPieceCalage } from "./fonds-client";
import { ErreurConsultation, adresseLien, creerLien, lienActif, listerLiens, revoquerLien, type LienConsultation } from "./consultations-client";
import { type ControleurEnveloppe, creerControleurEnveloppe } from "./controle-enveloppe";
import { type ApercuPlan, type OptionsPlan, PanneauPlanVectoriel, type SaisieMotif, type SourcePlan, TRAITS_PLAN } from "./panneau-plan-vectoriel";
import { BarreMur } from "./barre-mur";
import { BarreBaie, type SaisieBaieBarre } from "./barre-baie";
import { BarrePinceau } from "./barre-pinceau";
import { BarreDalle, type SaisieDalleBarre } from "./barre-dalle";
import { PanneauCopierChemin, PanneauDeformer, PanneauEtirer, PanneauLirePente, PanneauPlier, PanneauProjeterFace, PanneauRendreCoplanaire } from "./panneau-modification-f02";
import { BarreToiture, type SaisieToitureBarre } from "./barre-toiture";
import { BarreEscalier, type SaisieEscalierBarre } from "./barre-escalier";
import { PanneauNiveaux, type SaisieArase, type SaisieNiveau, type SaisieRepetition } from "./panneau-niveaux";
import { SelecteurEtage } from "./selecteur-etage";
import { ComparerVariantes, PanneauVariantes, SelecteurVariante, csvComparatif, type ApercuRetenir } from "./variantes-planche";
import { emplacementDepuisSite, ORDRE_ARTICLES, useSitesProjet, type ArticleSites } from "../../../lib/sites/menu-sites";
import { ErreurEmplacementsGeoData, lireEmplacementGeoDataParId, listerEmplacementsGeoData, PARAMETRE_EMPLACEMENT_GEODATA, type EmplacementGeoDataLu } from "./emplacements-geodata";
import { PanneauNumerotation, REGLAGES_NUMEROTATION_DEFAUT, type ReglagesNumerotation } from "./panneau-numerotation";
import { PanneauAccrochage, PanneauMetreMesure, REGLAGES_METRE_DEFAUT, type ReglagesMetre, SectionParametres, SectionRemiseEchelle, SectionUnites, lireNombre, resultatRepartition } from "./panneau-accrochage";
import { scriptExemple, SCRIPT_NOUVEAU, type IssueAffichee, type ScriptEdite } from "./scripts-edites";
import { lancerScript, type ExecutionScript } from "./scripts-execution";
import { LOCALE } from "../../../lib/i18n";
import { sectionDepuisFace, sectionSaisie } from "./sections-planche";
import { BoutonOutils, titreOperation, type CommandeListe, type FamilleExtension, type LigneBarre } from "./BoutonOutils";
import { avancerCaptureEscalier, captureEscalierInitiale, type EtatCaptureEscalier, type ImplantationEscalier } from "./capture-escalier-natif";
import { ACTION_MODIFIER_DROIT_NATIF, modifierEscalierDroitDepuisCarte, ACTION_ESCALIER_DROIT_NATIF, ACTION_POSER_ETUDE_ESCALIER, ACTION_LIRE_ETUDE_ESCALIER, poserEscalierDroitDepuisCarte, poserEtudeEscalierDepuisCarte, lireEtudeEscalierDepuisCarte } from "./escaliers-droit-raccord-hote";
import { CarteEscalierBimHote } from "./carte-escalier-bim-hote";
import { traduireReponseEscalierPourCarte } from "./escaliers-v2-i18n";
import { prouverCarteEscalierActive } from "./escaliers-v2-bim-hote";
import type { CibleBimEscalier } from "./escaliers-v2-bim-actions";
import { lireEscalierNatifParOccurrence, proposerTremieEscalierBim } from "@parcours/sandbox-planche-model";
import { archiverFichierExtension, basculerExtensionAjouteeServeur, listerFichiersArchives, lireFichierArchive, lirePreuveEscaliersOfficiels } from "../preferences/client";
import { annoncerChangementExtensions } from "../preferences/annonce-extensions";
import {
  EXTENSION_GABARIT,
  NOMS_PHASES,
  VUES_ETAT,
  ajouterScenes,
  appliquerEtatScene,
  appliquerVueEtat,
  baliserNouveautes,
  capturerEtatScene,
  classerSelection,
  compterSelection,
  creerBalisesPhase,
  decalerPlan,
  gabaritDeLaPlanche,
  limiterProfondeur,
  lireGabarit,
  modeleDepuisGabarit,
  modifierBalise,
  modifierScene,
  placerPlan,
  sceneFaceCoupe,
  scenesTypes,
  vueEtatCourante,
  type ChangementBalise,
} from "@parcours/sandbox-planche-model";
import { COMMANDES_MODELISATION, disponibiliteModelisation, type IdCommandeModelisation } from "./commandes-objets";
import { PanneauComposantsAgence, PanneauExtrusion, PanneauSoustraire, PanneauVuesMesures, RACCOURCI_PANNEAU_L8, useSaisiesL8, type FichierAgence } from "./panneaux-l8";
import { COMMANDES_BALISE, COMMANDES_ECHANGE, COMMANDES_GABARIT, COMMANDES_SCENE, COMMANDES_VERSION, disponibiliteBalise, disponibiliteEchange, disponibiliteGabarit, disponibiliteScene, disponibiliteVersion, type IdCommandeBalise, type IdCommandeEchange, type IdCommandeGabarit, type IdCommandeScene, type IdCommandeVersion } from "./commandes-objets";
import {
  changementObjet,
  comparerModeles,
  nomObjet,
  objetsReserves,
  retablirObjet,
  extraireObjets,
  planchesReferencees,
  type Reference,
  declarerDestinataire,
  empreinteModele,
  ficheDe,
  lignesFiche,
  noterEmission,
  poserFiche,
  poserJalon,
  poserRevision,
  registreVide,
  revisionDe,
  segmentsDifferences,
  statutsProposes,
  texteRevision,
  type Comparaison,
  type FicheProjet,
  type Jalon,
  type RegistreVersions,
  type Revision,
} from "@parcours/sandbox-planche-model";
import { PanneauBrouillon, PanneauComparer, PanneauFicheProjet, PanneauVersions, RACCOURCI_PANNEAU_L7, type ChoixComparaison, type VarianteAffichee } from "./panneaux-l7";
import { chargerJalon, chargerRegistre, enregistrerContenuJalon, enregistrerRegistre, supprimerVersions } from "./versions-stockage";
import { historiqueObjet, type LigneHistorique } from "./historique-objet";
import { SectionHistoriqueObjet, dateHistorique } from "./section-historique-objet";
import { creerSuiviVersionsCompte, type SuiviVersionsCompte } from "./versions-compte";
import { PanneauBalises, PanneauGabarit, SectionPlanCoupe, SectionScenesL4, type GabaritDisponible } from "./panneaux-l4";
import { PanneauCollerTrace, PanneauExportEchange, PanneauImportEchange, PanneauNatifImage, type EcritExport, type PoserSur } from "./panneaux-l6";
import { barresRendues, basculerBarre, reinitialiserDisposition } from "./barres-outils-disposition";
import { chargerBooleens } from "./booleens-manifold";
import { cheminVolumeOuvert, fermerVolume, finaliserVolume, MOTIF_RETOUCHE_VOLUME, OUTILS_VOLUME_MODIFIABLE, ouvrirVolume, sourcesAffichees, volumeDe } from "@parcours/sandbox-planche-model";
import { EncartVolumeOuvert, OptionVolumesModifiables, RecoursRetoucheVolume } from "./volume-compose-ui";
import "../sandbox.css";

/**
 * Instrumentation de la recette (lecture seule) : modèle du brouillon, outil actif, projection écran. Posée sur
 * `window.fadiPlanche` sans déclaration globale : la Planche de l'Atelier en déclare une avec son propre modèle
 * (`@parcours/planche-model`), que celui du Sandbox ne recouvre plus depuis les repères enregistrés (chantier Axes).
 */
interface CrochetRecette {
      modele: () => Modele;
      outil: () => string;
      etatOutil: () => unknown;
      selection: () => readonly string[];
      pas: () => number;
      versEcran: (p: { x: number; y: number; z: number }) => { x: number; y: number } | null;
      /** (Cas 4, lot C3, étape 1) Emprise du terrain dessinée dans la vue, ou `null`. */
      empriseTerrain: () => { largeur: number; profondeur: number } | null;
      poigneesNuage: () => { x: number; y: number }[] | null;
      /** Lots 4 à 6 : matière et balise courantes, hauteur d'œil, moteur booléen chargé, emprise et caméra. */
      materiau: () => string | null;
      balise: () => string | null;
      echelleRendue: () => number | null;
      plansRognage: () => number;
      /** Lot C1, étape 1a : altitude de la coupe de l'étage isolé (m) ; `null` sans étage isolé. */
      coupeEtage: () => number | null;
      hauteurOeil: () => number;
      booleens: () => "absent" | "chargement" | "ok" | "echec";
      emprise: () => { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } } | null;
      camera: () => { position: { x: number; y: number; z: number }; champDeVision: number };
      /** Lot 5 (objets) : contexte d'édition, panneau ouvert, options d'affichage, menu contextuel ouvert, presse-papiers. */
      dans: () => string | undefined;
      panneau: () => string | null;
      options: () => OptionsAffichage;
      menu: () => readonly string[] | null;
      /** Objets O-5 : nombre de faces rendues par la vue (isolement, masquer le reste). */
      facesRendues: () => number;
      /** Cas 4, lot C4, étape 5 : arêtes rendues par statut des travaux. */
      aretesParStatut: () => Readonly<Record<string, number>>;
      pressePapiers: () => number;
      /** Chantier Axes (AX-1) : contexte de travail courant (repère, plan, verrou) et nombre de contextes précédents. */
      contexteTravail: () => { contexte: ContexteTravail; precedents: number };
      differences: () => { readonly ajoutes: number; readonly modifies: number; readonly supprimes: number } | null;
      propositionsMurs: () => Readonly<Record<string, number>> | null;
      apercuEscalier: () => number;
      apercuConge: () => Readonly<Record<string, number>> | null;
      /** (F06, lot 3) Segments surlignés par motif du diagnostic de solide (recette). */
      defautsSolide: () => Readonly<Record<string, number>> | null;
      consultation: () => string | null;
      /** Cas 2, lot 8 : choisir des entités (recette), projection rendue (caméra) et modèle affiché par la vue. */
      choisir: (ids: readonly string[]) => void;
      projectionRendue: () => string | null;
      modeleAffiche: () => Modele | null;
      /** Cas 4, lot C1, étape 6 : curseurs nommés et tracés des autres participants dessinés, dernière opération. */
      participants: () => { readonly curseurs: readonly string[]; readonly traces: number };
      reperesPanneau: () => { readonly fil: boolean; readonly chants: readonly string[] };
      derniereOperation: () => string | null;
}
/** Lot C1, étape 1a : commande « Étage » (sélecteur d'étage posé dans la vue). */
const COMMANDE_ETAGE = COMMANDES_NIVEAUX.find((c) => c.id === "etage")!;
const COMMANDE_VARIANTES = COMMANDES_NIVEAUX.find((c) => c.id === "variantes")!;
const fenetreRecette = (): { fadiPlanche?: CrochetRecette } => window as unknown as { fadiPlanche?: CrochetRecette };

export interface PropsPlanche {
  /** Lecture seule (jamais en Sandbox : la Planche y est entièrement à soi). */
  readOnly?: boolean;
}

/** Locale française du champ Mesures : virgule décimale, point-virgule de liste (proposition P-3, cahier §5.3). */
const SEPARATEUR_DECIMAL = "," as const;
/** Date du jour « AAAA-MM-JJ », heure locale de l'appareil (réserves de chantier). */
const dateDuJour = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
/** Pictogramme de repli d'une commande d'extension installée (son icône est une image du paquet). */
const PICTO_EXTENSION_INSTALLEE: DescriptionPictogramme = { source: "tabler", nom: "puzzle", teinte: "objets" };
/** Téléchargement d'un fichier produit dans la page (IFC de la Planche, PNG de la vue). */
/** Cas 2, lot 6 : date et heure locales du rapport d'échange (« 27.11.2026 19:40 »). */
function horodatage(d = new Date()): string {
  const n = (x: number) => String(x).padStart(2, "0");
  return `${n(d.getDate())}.${n(d.getMonth() + 1)}.${d.getFullYear()} ${n(d.getHours())}:${n(d.getMinutes())}`;
}

/** Cas 2, lot 7 (n° 109) : fiche du projet et révision reprises dans le rapport d'une pièce émise (document produit, non traduit). */
function pieceEmise(m: Modele): { readonly projet: readonly (readonly [string, string])[]; readonly revision: string | null } {
  return { projet: lignesFiche(ficheDe(m)), revision: texteRevision(revisionDe(m)) };
}

/** (Cas 4, C4 étape 5) État des travaux affiché, pour le contexte d'outil ; « tout » n'en pose aucun. */
export const etatTravauxOutil = (e: "tout" | "existant" | "projete" | undefined): { etatTravaux?: "existant" | "projete" } => (e && e !== "tout" ? { etatTravaux: e } : {});

function telechargerFichier(blob: Blob, nom: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nom;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
/**
 * F22, lot 1 : contour d'un gabarit de découpe visé par un clic droit — face (son contour extérieur) ou arête, posée
 * directement dans un gabarit du contexte ouvert (ou dans le gabarit ouvert lui-même).
 */
function contourFabrication(m: Modele, el: { readonly genre: "face" | "arete"; readonly id: string; readonly chemin: readonly string[] }, dans: string | undefined): { readonly definition: string; readonly cle: string; readonly classe: ClasseDecoupe } | null {
  const parent = el.chemin[el.chemin.length - 1];
  if (parent === undefined) return null;
  const k = dans === undefined ? 0 : el.chemin.indexOf(dans) + 1;
  if (dans !== undefined && k === 0) return null;
  // Élément posé dans l'objet juste sous le contexte ouvert, ou dans le contexte ouvert.
  if (el.chemin.length !== k + 1 && !(dans !== undefined && parent === dans && el.chemin.length === k)) return null;
  const chercher = (c: Contexte): string | undefined => c.occurrences[parent]?.definition;
  let definition = chercher(m.racine);
  if (!definition) for (const d of Object.values(m.definitions)) if ((definition = chercher(d.contenu))) break;
  if (!definition || !estGabarit(m, definition)) return null;
  const x = contourDe(m, definition, { genre: el.genre, id: el.id });
  return x ? { definition, cle: x.cle, classe: x.classe } : null;
}
/** F22, lot 1 : saisie attendue au champ Mesures après « Mettre à plat » (écart) ou le choix « Poche » (profondeur). */
type AttenteFabrication =
  | { readonly genre: "ecart"; readonly avant: Modele; readonly apres: Modele; readonly selection: readonly string[]; readonly dans: string | undefined; readonly chemin: readonly string[]; readonly ecart: number }
  | { readonly genre: "profondeur"; readonly definition: string; readonly cle: string; readonly apres: Modele };
type CibleGabarit = { readonly definition: string; readonly nom: string; readonly occurrence: string; readonly chemin: readonly string[] };
type Panneau = "metres" | "personnaliser" | "instructeur" | "materiaux" | "balises" | "info-entite" | "composants" | "styles" | "ombres" | "scenes" | "affichage" | "adoucir" | "info-modele" | "navigateur" | "debit" | "reperes" | "controle" | "dynamique" | "emplacement" | "scripts" | "niveaux" | "locaux" | "numerotation" | "plan-vectoriel" | "feuilles" | "reserves" | "enveloppe" | "consultations" | "fonds" | "references" | "pdf-recu" | "accrochage" | "metre-mesure" | "feuilles-dxf" | "statut-travaux" | "gabarit" | "echange-import" | "echange-export" | "natif-image" | "coller-trace" | "versions-jalons" | "comparer" | "brouillon" | "fiche-projet" | "extrusion" | "composants-agence" | "soustraire" | "vues-mesures" | "ifc-structure" | "import-ifc" | "import-fabricant" | "import-kml" | "redressement" | "visionneuse" | "lot-echange" | "nuage" | "telemetre" | "variantes" | "bibliotheque" | "elevations" | "types-murs" | "menuiseries" | "scinder-mur" | "joindre-murs" | "session-dessin" | "plan-de-vol" | "scene-presentation" | "agents" | "propositions" | "reduire-maillage" | "volume-batiment" | "murs-scan" | "conge" | "publication" | "terrain-site" | "garde-corps" | "rampe" | "reseaux-electriques";
/**
 * Colonne de droite (lot 4, comme le plateau de SketchUp) : chaque panneau à un clic, dans l'ordre du registre, Info
 * modèle en bas (emplacement « colonne-bas ») ; la sous-liste « Objets et vue » a disparu.
 */
const COLONNE: readonly { readonly id: Panneau; readonly picto: DescriptionPictogramme; readonly bas: boolean }[] = entreesSandbox("panneau").filter((e) => e.emplacement === "colonne" || e.emplacement === "colonne-bas").map((e) => ({
  id: e.id as Panneau,
  picto: e.pictogramme,
  bas: e.emplacement === "colonne-bas",
}));
/** Pictogramme d'un panneau, lu au registre. */
const pictoPanneau = (id: Panneau): DescriptionPictogramme => entreePanneau(id).pictogramme;
/** Panneaux au cadre commun (titre, fermer) ; Instructeur, Matériaux et Balises ont le leur. */
const PANNEAUX_COMMUNS: ReadonlySet<string> = new Set([...entreesSandbox("panneau").map((p) => p.id).filter((id) => id !== "instructeur" && id !== "materiaux" && id !== "balises" && id !== "agents" && id !== "propositions"), "accrochage", "metre-mesure", "gabarit", "echange-import", "echange-export", "natif-image", "coller-trace", "versions-jalons", "comparer", "brouillon", "fiche-projet", "extrusion", "composants-agence", "soustraire", "vues-mesures"]);
/** Panneaux du cas 4 du catalogue : leur en-tête montre leur icône et le raccourci qui les ouvre (maquettes des étapes). */
const PANNEAUX_EN_TETE_COMPLETE: ReadonlySet<string> = new Set(["niveaux", "locaux", "metres", "plan-vectoriel", "feuilles", "reserves", "enveloppe", "consultations", "fonds", "references", "pdf-recu", "feuilles-dxf", "statut-travaux", "ifc-structure", "import-ifc", "import-fabricant", "import-kml", "redressement", "visionneuse", "lot-echange", "nuage", "telemetre", "variantes", "bibliotheque", "elevations", "menuiseries", "types-murs", "scinder-mur", "joindre-murs", "session-dessin", "plan-de-vol", "scene-presentation", "reduire-maillage", "volume-batiment", "murs-scan", "conge", "publication", "terrain-site", "reseaux-electriques"]);
/** Commande qui ouvre un panneau quand elle ne porte pas son nom (Fichier ▸ Partager un lien → Liens de consultation). */
const COMMANDE_DU_PANNEAU: Readonly<Record<string, string>> = { consultations: "partager-lien", publication: "publier-presentation" };
/** Précision d'affichage (Info modèle) : préférence de l'appareil (R10), jamais une donnée de la Planche. */
/** Longueurs en mètres d'un texte d'outil (« 2.40 m », « ~ 1,5 m ») réécrites dans l'unité du projet ; mètres : inchangé. */
export function convertirLongueursAffichees(texte: string, unite: UniteSaisie | undefined, sep: "." | ","): string {
  if (!unite || unite === "m") return texte;
  return texte.replace(/(-?\d+(?:[.,]\d+)?) m(?![²³\w])/g, (_, n: string) => formaterLongueurUnite(Number(n.replace(",", ".")), unite, sep, 3));
}
const CLE_PRECISION = "fadi.sandbox.planche.precision";
function lirePrecision(): number {
  try {
    // Aucune préférence enregistrée : 2 décimales (Number(null) vaudrait 0 et effacerait les centimètres).
    const brut = window.localStorage.getItem(CLE_PRECISION);
    const v = brut === null || brut.trim() === "" ? Number.NaN : Number(brut);
    return Number.isInteger(v) && v >= 0 && v <= 6 ? v : 2;
  } catch {
    return 2;
  }
}

type TexteMesures = { texte: string; statut: "frappe" | "valide" } | null;

/** Champ de saisie, dans la page comme dans la fenêtre détachée (autre document : `instanceof` n'y vaut rien). */
function champSaisie(cible: EventTarget | null): boolean {
  const el = cible as HTMLElement | null;
  if (!el || typeof el.tagName !== "string") return false;
  return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable === true;
}

/**
 * Élément DOM sans `instanceof` : la Planche détachée vit dans une autre fenêtre (Document Picture-in-Picture), dont les
 * nœuds ne sont pas des `Element` de la page (autre « realm ») — `instanceof Element` y serait toujours faux.
 */
function commeElement(x: EventTarget | null): Element | null {
  return x !== null && typeof (x as Element).closest === "function" ? (x as Element) : null;
}

const virgule = (n: number, d = 2) => n.toFixed(d).replace(".", ",");


/**
 * Lot C1, étape 7 (D4-F5-027) : un mur suivi après un déplacement change d'occurrence ; les cibles retenues par l'outil
 * actif (`entites`, `rotation.entites`) suivent la correspondance, le reste de l'état est inchangé.
 */
function remplacerCibles(etat: unknown, r: Readonly<Record<string, string>>): unknown {
  if (!etat || typeof etat !== "object") return etat;
  const e = etat as { entites?: unknown; rotation?: { entites?: unknown } | null };
  const suivre = (ids: unknown) => (Array.isArray(ids) && ids.some((id) => typeof id === "string" && r[id]) ? ids.map((id) => (typeof id === "string" ? (r[id] ?? id) : id)) : ids);
  const entites = suivre(e.entites);
  const rotation = e.rotation && typeof e.rotation === "object" ? suivre(e.rotation.entites) : undefined;
  if (entites === e.entites && (!e.rotation || rotation === e.rotation.entites)) return etat;
  return { ...e, ...(entites !== e.entites ? { entites } : {}), ...(e.rotation && rotation !== e.rotation.entites ? { rotation: { ...e.rotation, entites: rotation } } : {}) };
}

export function Planche({ readOnly: lectureProp = false }: PropsPlanche) {
  // Cas 2, lot 7 (n° 86) : consultation seule — la Planche courante, ou un jalon figé dont le modèle remplace un moment
  // l'historique (`retour` le rend à la sortie). Lecture seule : aucun outil de modification, aucun enregistrement.
  const [consultation, setConsultation] = useState<{ readonly jalon: Jalon | null; readonly retour: Historique | null } | null>(null);
  const consultationRef = useRef(consultation);
  consultationRef.current = consultation;
  // Cas 2, lot 8 (n° 19) : axonométrie éclatée — un modèle d'affichage dérivé (le modèle ne bouge pas) ; lecture seule.
  const [eclatement, setEclatement] = useState<{ readonly par: ParEclatement; readonly ecart: number } | null>(null);
  // Dessiner à plusieurs (cas 4, lot C1, étape 6) : session suivie ; lecture seule sans le droit de dessiner ou hors
  // connexion (rien n'est fusionné en silence au retour du réseau).
  const [sessionUi, setSessionUi] = useState<SessionEnCours | null>(null);
  const lectureSession = sessionUi !== null && (sessionUi.droit !== "dessine" || sessionUi.canal !== "connecte");
  const readOnly = lectureProp || consultation !== null || eclatement !== null || lectureSession;
  const ui = useEtatUi();
  const navigationRef = useRef(ui.navigation);
  navigationRef.current = ui.navigation;

  // --- État de l'outil et du brouillon (refs = source de vérité synchrone ; états = rendu).
  const histRef = useRef<Historique>(historiqueInitial(modeleVide()));
  // Lot 7 : Planche ouverte (définition « planche » du projet) ; null = brouillon local (projet sans Planche).
  const readOnlyRef = useRef(readOnly);
  readOnlyRef.current = readOnly;
  const [hist, setHist] = useState(histRef.current);
  // Chantier Axes (AX-1, AX-D3) : contexte de travail personnel — repère, plan, verrou — et son historique de session
  // (« Repère précédent »), hors de l'historique de géométrie ; mémorisé par Planche dans ce navigateur.
  const histContexteRef = useRef<HistoriqueContextes>(historiqueContextes());
  const [histContexte, setHistContexte] = useState(histContexteRef.current);
  const poserContextes = useCallback((h: HistoriqueContextes) => {
    histContexteRef.current = h;
    setHistContexte(h);
    memoriserContexte(indexRef.current.courante, h.courant);
  }, []);
  const changerContexte = useCallback((c: ContexteTravail) => poserContextes(pousserContexte(histContexteRef.current, c)), [poserContextes]);
  useEffect(() => vueRef.current?.poserRepereTravail(histContexte.courant.repere), [histContexte]);
  // Chantier Axes (AX-3) : triade d'orientation (préférence de l'appareil) et sa légende.
  const triadeUi = useEtatUi().triade;
  useEffect(() => {
    vueRef.current?.poserTriade(triadeUi, t("planche.reperes.triade", { repere: t(triadeUi.represente === "modele" ? "planche.reperes.affichage.represente.modele" : "planche.reperes.affichage.represente.travail") }));
  }, [triadeUi, histContexte]);
  const outilRef = useRef(OUTIL_INITIAL());
  const precedentRef = useRef(outilRef.current);
  const [outilId, setOutilId] = useState(outilRef.current);
  const etatMachineRef = useRef<unknown>(machineParId(outilRef.current)?.initial() ?? null);
  // Contexte d'édition (groupe / composant ouvert, §5.6) : état d'interface, jamais une donnée (R10).
  const dansRef = useRef<string | undefined>(undefined);
  const congeClavierRef = useRef<(e: KeyboardEvent) => boolean>(() => false);
  const [dans, setDans] = useState<string | undefined>(undefined);
  // Objets O-2 (revue) : chemin complet du contexte ouvert (racine → dans) ; dans un composant à plusieurs occurrences,
  // l'identifiant d'un objet imbriqué ne dit pas sous laquelle on l'a ouvert.
  const cheminRef = useRef<readonly string[]>([]);
  const [chemin, setChemin] = useState<readonly string[]>([]);
  const selectionRef = useRef<readonly string[]>([]);
  const [vue, setVue] = useState<VueOutil>(() => vueParDefaut(outilRef.current, 35, HAUTEUR_OEIL_DEFAUT));
  const texteRef = useRef<TexteMesures>(null);
  /** Dessiner à plusieurs : opération faite ici (envoyée à la session), annuler / rétablir en session, vue de l'outil. */
  const operationSessionRef = useRef<(avant: Modele, apres: Modele, libelle: string) => void>(() => {});
  const annulerSessionRef = useRef<(retablir: boolean) => boolean>(() => false);
  const vueOutilSessionRef = useRef<(v: VueOutil) => void>(() => {});
  // Cas 4, lot C1, étape 3 : dernier tir du télémètre posé dans Mesures, en attente de validation.
  const tirTelemetreRef = useRef<{ texte: string; metres: number } | null>(null);
  const [texte, setTexteEtat] = useState<TexteMesures>(null);
  // Cas 2, lot 7 (n° 38) : « Poser un jalon » attend son nom dans Mesures (réglage interactif, pas de champ ajouté).
  const [attenteNomJalon, setAttenteNomJalonEtat] = useState(false);
  const attenteNomJalonRef = useRef(false);
  const setAttenteNomJalon = useCallback((v: boolean) => {
    attenteNomJalonRef.current = v;
    setAttenteNomJalonEtat(v);
  }, []);
  const poserUnJalonRef = useRef<(nom: string) => void>(() => undefined);
  // (F19, lot 3) « Extraire en Planche liée » attend le nom de la nouvelle Planche dans Mesures (comme un jalon).
  const [attenteNomExtrait, setAttenteNomExtraitEtat] = useState(false);
  const attenteNomExtraitRef = useRef(false);
  const setAttenteNomExtrait = useCallback((v: boolean) => {
    attenteNomExtraitRef.current = v;
    setAttenteNomExtraitEtat(v);
  }, []);
  const extraireRef = useRef<(nom: string) => Promise<void>>(async () => undefined);
  const demanderNomExtraitRef = useRef<() => void>(() => undefined);
  // F22 Fabrication, lot 1 : après « Mettre à plat », Mesures règle l'écart entre pièces ; une poche attend sa profondeur.
  const [attenteFab, setAttenteFabEtat] = useState<AttenteFabrication | null>(null);
  const attenteFabRef = useRef<AttenteFabrication | null>(null);
  const setAttenteFab = useCallback((v: AttenteFabrication | null) => {
    attenteFabRef.current = v;
    setAttenteFabEtat(v);
  }, []);
  /** Saisie de Mesures pour la Fabrication : `true` si elle l'a prise (écart, profondeur de poche). */
  const validerFabRef = useRef<(saisie: string) => boolean>(() => false);
  const choisirClasseRef = useRef<(definition: string, cle: string, classe: ClasseDecoupe) => void>(() => undefined);
  const [exportGabarit, setExportGabarit] = useState<CibleGabarit | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // Cas 4, étape 7a : import hors du fil principal (progression, Annuler / Échap).
  const [importCours, setImportCours] = useState<(EtatImport & { readonly fichier: string; readonly octets: number }) | null>(null);
  const annulerImportRef = useRef<(() => void) | null>(null);
  const surReservePoseeRef = useRef<(id: string) => void>(() => {});
  const surPointCalagePoseRef = useRef<(fond: string, point: string) => void>(() => {});
  const surPointObserveRef = useRef<(point: Vec3) => void>(() => {});
  // F06, lot 1 : point désigné pour la cote d'aplatissement du fond DAO.
  const surPointDesigneRef = useRef<(point: Vec3) => void>(() => {});
  /** F17, lot 2 : rayon du diagramme solaire 3D réglé par la poignée, un clic ou Mesures. */
  const surRayonDiagrammeRef = useRef<(rayon: number) => void>(() => {});
  const importActif = importCours !== null;
  useEffect(() => {
    if (!importActif) return;
    // Échap annule l'import où que soit le focus (menu, champ, vue).
    const surTouche = (e: KeyboardEvent): void => {
      if (e.key !== "Escape" || !annulerImportRef.current) return;
      e.preventDefault();
      e.stopPropagation();
      annulerImportRef.current();
    };
    window.addEventListener("keydown", surTouche, true);
    return () => window.removeEventListener("keydown", surTouche, true);
  }, [importActif]);
  const [grille, setGrille] = useState(false);
  const grilleRef = useRef(false);
  grilleRef.current = grille;
  const [recherche, setRecherche] = useState(false);
  const rechercheRef = useRef(false);
  rechercheRef.current = recherche;
  // Panneaux exclusifs, fermés à l'ouverture (comme le Canevas, D-156) : le dessin reste dégagé.
  const [panneau, setPanneauEtat] = useState<Panneau | null>(null);
  const panneauRef = useRef<Panneau | null>(null);
  const [propositionsLocales] = useState(creerSessionPropositionsLocales);
  /** Panneau d'une extension installée (lot 4) : exclusif des panneaux de la Planche, dans la même colonne. */
  const [panneauExtension, setPanneauExtensionEtat] = useState<{ readonly extension: string; readonly panneau: string } | null>(null);
  const panneauExtensionRef = useRef<{ readonly extension: string; readonly panneau: string } | null>(null);
  const setPanneau = useCallback((p: Panneau | null) => {
    if (p !== "propositions") propositionsLocales.fermer();
    panneauRef.current = p;
    setPanneauEtat(p);
    if (p !== null) {
      panneauExtensionRef.current = null;
      setPanneauExtensionEtat(null);
    }
  }, [propositionsLocales]);
  const setPanneauExtension = useCallback((x: { readonly extension: string; readonly panneau: string } | null) => {
    if (x !== null) {
      propositionsLocales.fermer();
      panneauRef.current = null;
      setPanneauEtat(null);
    }
    panneauExtensionRef.current = x;
    setPanneauExtensionEtat(x);
  }, [propositionsLocales]);
  /** Ce que l'extension envoie à la page de son panneau ouvert. */
  const canalPanneauRef = useRef<((donnees: unknown) => void) | null>(null);
  const brancherPanneau = useCallback((recevoir: (donnees: unknown) => void) => {
    canalPanneauRef.current = recevoir;
    return () => {
      if (canalPanneauRef.current === recevoir) canalPanneauRef.current = null;
    };
  }, []);
  // Lot 5 (objets, §5.8 / §6) : options d'affichage de la vue (R10 : jamais écrites dans la Planche), menu contextuel,
  // boîte « Créer un composant », presse-papiers (ids + contexte), dernières entités masquées (« Réafficher ▸ Dernier »).
  const [options, setOptionsEtat] = useState<OptionsAffichage>(OPTIONS_AFFICHAGE_DEFAUT);
  const [menu, setMenuEtat] = useState<{ x: number; y: number; entrees: EntreeMenu[] } | null>(null);
  const menuRef = useRef<{ x: number; y: number; entrees: EntreeMenu[] } | null>(null);
  const setMenu = useCallback((m: { x: number; y: number; entrees: EntreeMenu[] } | null) => {
    menuRef.current = m;
    setMenuEtat(m);
  }, []);
  const [dialogueComposant, setDialogueComposant] = useState(false);
  // Objets O-4 : « Déplacer vers un groupe… » (objets à ranger et contexte d'où ils partent) et renommage au Navigateur.
  const [dialogueDeplacer, setDialogueDeplacer] = useState<{ ids: readonly string[]; dans: string | undefined } | null>(null);
  const [renommage, setRenommage] = useState<readonly string[] | null>(null);
  // Objets O-5 : isolement de la vue (contexte et entités isolés) ; jamais écrit dans le modèle, levé par la même commande.
  // Lot C1, étape 1a : étage isolé par le sélecteur d'étage (réglage de la vue, jamais écrit au modèle).
  const etageRef = useRef<string | null>(null);
  const [etageChoisi, setEtageChoisiEtat] = useState<string | null>(null);
  const [selecteurEtage, setSelecteurEtage] = useState(false);
  // F05, lot 1 (point 37) : encadré « Filtrer la sélection ».
  const [filtreOuvert, setFiltreOuvert] = useState(false);
  const filtreOuvertRef = useRef(filtreOuvert);
  filtreOuvertRef.current = filtreOuvert;
  /** Ferme le sélecteur d'étage s'il est ouvert (Échap dans le dessin) ; `true` s'il l'était. Réassigné à chaque rendu. */
  const fermerSelecteurEtageRef = useRef<(() => boolean) | null>(null);
  const [isolement, setIsolementEtat] = useState<{ chemin: readonly string[]; ids: readonly string[] } | null>(null);
  const isolementRef = useRef<{ chemin: readonly string[]; ids: readonly string[] } | null>(null);
  const pressePapiers = useRef<{ ids: readonly string[]; dans: string | undefined; source: Modele } | null>(null);
  const derniersMasques = useRef<{ ids: readonly string[]; dans: string | undefined } | null>(null);
  const [precision, setPrecision] = useState(() => lirePrecision());
  /** (Protocole 1.3) Précision lue par les extensions à chaque appel (`unites.lire`). */
  const precisionRef = useRef(precision);
  precisionRef.current = precision;
  const [camera, setCamera] = useState<{ projection: "perspective" | "parallele"; champDeVision: number }>({ projection: "perspective", champDeVision: 35 });
  // Cas 2, lot 4 : scène rappelée, pas et échelle de la coupe, gabarits d'agence du compte (lus en base à l'ouverture du
  // panneau « Nouvelle Planche »), gabarit choisi. État d'interface.
  const [sceneActive, setSceneActive] = useState<string | null>(null);
  // F14, lot 1 : renommage dans la liste « Mes scènes » et avertissement avant de supprimer une scène citée par une feuille.
  const [editionScenes, setEditionScenes] = useState<EditionListe>(null);
  const [suppressionScene, setSuppressionScene] = useState<string | null>(null);
  const [pasCoupe, setPasCoupe] = useState(0.1);
  const [echelleCoupe, setEchelleCoupe] = useState<number | null>(null);
  const [gabarits, setGabarits] = useState<readonly GabaritDisponible[]>([]);
  const [gabaritChoisi, setGabaritChoisi] = useState("");
  const [noteGabarit, setNoteGabarit] = useState<string | null>(null);
  const fichierGabaritRef = useRef<HTMLInputElement | null>(null);
  // Cas 2, lot 6 : échanges (rapport du dernier import, export préparé, fichier natif et image, collage d'un tracé).
  const [rapportImport, setRapportImport] = useState<{ readonly rapport: RapportEchange; readonly arbre: readonly BrancheEtage[] } | null>(null);
  const [archiveImport, setArchiveImport] = useState<string | null>(null);
  const [formatExport, setFormatExport] = useState<FormatEchange | "glb">("ifc");
  const [inclureMasques, setInclureMasques] = useState(false);
  const [balisesIncluses, setBalisesIncluses] = useState<ReadonlySet<string>>(new Set());
  const [dernierNatif, setDernierNatif] = useState<{ readonly date: string; readonly empreinte: string } | null>(null);
  const [reimportNatif, setReimportNatif] = useState<"conforme" | "refuse" | null>(null);
  const [noteNatif, setNoteNatif] = useState<string | null>(null);
  const [tailleImage, setTailleImage] = useState({ largeur: 3840, hauteur: 2160 });
  const [imageTransparente, setImageTransparente] = useState(true);
  const fichierNatifRef = useRef<HTMLInputElement | null>(null);
  const [colle, setColle] = useState<LectureColle | null>(null);
  const [uniteColle, setUniteColle] = useState<UniteColle | "">("");
  const [echelleColle, setEchelleColle] = useState("1:1");
  const [poserColle, setPoserColle] = useState<PoserSur>("travail");
  // F15, lot 1 : fichier SVG ouvert (nom avec extension ; `null` : contenu collé) et case « Garder les groupes du fichier ».
  const [fichierColle, setFichierColle] = useState<string | null>(null);
  /** F15, lot 1 : le fichier SVG ouvert, archivé tel quel en base avant la pose (D-GD-29). */
  const fichierSvgRef = useRef<File | null>(null);
  const [garderGroupesColle, setGarderGroupesColle] = useState(true);
  const importSvgRef = useRef<HTMLInputElement | null>(null);
  const attenteCollerRef = useRef(0);
  const ouvrirCollageRef = useRef<(l: LectureColle, fichier?: string | null) => void>(() => {});
  // Lot 5 : matière et balise courantes (panneaux Matériaux / Balises) ; `null` = matière par défaut / aucune balise.
  const materiauRef = useRef<string | null>(null);
  const [materiau, setMateriauEtat] = useState<string | null>(null);
  const baliseRef = useRef<string | null>(null);
  const fondCourantRef = useRef<string | null>(null);
  /** (Cas 4, lot C4, étape 7f) Points mesurés accrochables : tranche du nuage posé, quand l'accrochage est coché. */
  const pointsMesuresRef = useRef<Float32Array | null>(null);
  const boiteNuageRef = useRef<(b: BoiteNuage) => void>(() => {});
  /** (Cas 4, lot C4, étape 7f) Clic de l'outil Sélection sur un point mesuré, panneau du nuage ouvert : le choisit. */
  const choisirPointNuageRef = useRef<(ev: EvenementOutil) => boolean>(() => false);
  const choisirCoupeRef = useRef<(ev: EvenementOutil) => boolean>(() => false);
  const captureEscalierRef = useRef<{
    cle: number; z: readonly [number, number]; etat: EtatCaptureEscalier;
    courant: () => boolean; finir: (points: ImplantationEscalier | null) => void;
  } | null>(null);
  const executerEditionMurRef = useRef<(id: "scinder-mur" | "joindre-murs") => void>(() => {});
  const [balise, setBaliseEtat] = useState<string | null>(null);
  // Lot L12 : section des outils Profilé (catalogue sourcé du projet, dimensions saisies ou face), passée aux machines.
  const sectionRef = useRef<SectionCourante | null>(null);
  // Cas 4, étape 4 : épaisseur et hauteur de l'outil Mur (barre d'options), relues par la machine dans son contexte.
  const murRef = useRef<{ epaisseur: number; hauteur: number } | null>({ epaisseur: 0.2, hauteur: 2.5 });
  const baieRef = useRef<{ genre: GenreBaie; largeur: number; hauteur: number; allege: number; vantaux: 1 | 2 } | null>({ genre: "fenetre", largeur: 1.2, hauteur: 1.35, allege: 0.95, vantaux: 2 });
  // Cas 4, lot C1, étape 4a : épaisseur, usage et décalage du dessus de l'outil Dalle (barre d'options).
  const dalleRef = useRef<{ epaisseur: number; usage: UsageDalle; decalage: number } | null>({ epaisseur: 0.22, usage: "plancher", decalage: 0 });
  // Cas 4, lot C1, étape 4b : type, pente, épaisseur et base de l'outil Toiture (barre d'options).
  // Cas 4, lot C1, étape 4c : niveaux, largeur, contremarches et paillasse de l'outil Escalier (barre d'options).
  const escalierRef = useRef<{ depart: string; arrivee: string; largeur: number; contremarches: number; paillasse: number } | null>(null);
  // Famille F07, lot 1 : façon de suivre, valeurs et niveau de l'outil Garde-corps (barre d'options).
  const gardeCorpsRef = useRef<ParametresOutilGardeCorps | null>(null);
  // Double-clic sur un garde-corps : son panneau s'ouvre (au lieu d'entrer dans le groupe).
  const ouvrirGardeCorpsRef = useRef<(id: string, occurrence: string) => void>(() => {});
  // Famille F07, lot 3 : niveaux et valeurs de l'outil Rampe ; double-clic sur une rampe : son panneau s'ouvre.
  const rampeRef = useRef<ParametresOutilRampe | null>(null);
  const ouvrirRampeRef = useRef<(id: string, occurrence: string) => void>(() => {});
  const toitureRef = useRef<{ type: TypeToiture; pente: number | null; epaisseur: number; decalage: number } | null>({ type: "deux-pans", pente: 35, epaisseur: 0.3, decalage: 0 });
  /** Pente saisie dans la barre de la Toiture, gardée même quand la barre est sur « Plate » (passage d'une plate en pente). */
  const penteBarreToitureRef = useRef<number | null>(35);
  // Cas 2, lot 8 (n° 100) : altitudes saisies qui bornent la boîte 3D de sélection.
  const altitudesBoiteRef = useRef<{ zmin: number; zmax: number } | null>(null);
  /** Pose en cours d'un composant d'agence, lue par les outils de pointage (baie dans un mur plein, garde-corps). */
  const poseComposantRef = useRef<{ readonly pose: Pose; readonly face?: string } | null>(null);
  const [choixSection, setChoixSection] = useState<ChoixSection>({ mode: "saisie", dimensions: { forme: "rectangle", largeur: "", hauteur: "", epaisseur: "", epaisseurAile: "", segments: "" } });
  const [angleRotation, setAngleRotation] = useState("90");
  const [erreurFace, setErreurFace] = useState<string | null>(null);
  // Lot L14 : réglages de la liste de débit (portée, renumérotation, masse volumique déclarée avec sa source, tri).
  const [reglagesDebit, setReglagesDebit] = useState<ReglagesDebit>(REGLAGES_DEBIT_DEFAUT);
  const [noteDebit, setNoteDebit] = useState<string | null>(null);
  // Extension « Contrôle et nettoyage » : ce que le nettoyage retire (choix de la séance) et le dernier résultat.
  const [choixNettoyage, setChoixNettoyage] = useState<ChoixNettoyage>(CHOIX_NETTOYAGE_DEFAUT);
  const [noteControle, setNoteControle] = useState<string | null>(null);
  // Cas 2, lot 3 : vue du panneau Contrôle, défaut courant, options du fond DAO.
  const [vueControle, setVueControle] = useState<VueControle>("releve");
  // F06, lot 3 : réparations cochées (toutes par défaut) et surlignage du diagnostic (« Aperçu »).
  const [motifsSolide, setMotifsSolide] = useState<ReadonlySet<MotifReparation>>(() => new Set(MOTIFS_REPARATION));
  const [surlignerSolide, setSurlignerSolide] = useState(true);
  // F06, lot 4 : objets les plus lourds (ordre du classement, ligne choisie).
  const [ordreLourds, setOrdreLourds] = useState<OrdreLourds>("total");
  const [choisiLourd, setChoisiLourd] = useState<string | null>(null);
  const [indiceControle, setIndiceControle] = useState(-1);
  // Cas 4, suite C1, point 1 (D4-F5-039) : point courant du parcours de la maquette bâtiment (−1 : aucun).
  const [indiceBatiment, setIndiceBatiment] = useState(-1);
  // F06, lot 2 : point parcouru parmi ce qui empêche une face dans le fond DAO (-1 : aucun).
  const [indiceFondDao, setIndiceFondDao] = useState(-1);
  const [optionsFondDao, setOptionsFondDao] = useState<OptionsFondDao>({ aplatir: true, souder: 0.005, faces: true });
  // Le panneau rouvert (colonne) montre le relevé ; la vue choisie par une commande ne survit pas à sa fermeture.
  useEffect(() => {
    if (panneau !== "controle") setVueControle("releve");
  }, [panneau]);
  // Lot 6 : moteur booléen (manifold-3d) chargé à la demande, au premier choix d'un outil de solides.
  const booleensRef = useRef<AdaptateurBooleens | null>(null);
  const [booleens, setBooleens] = useState<"absent" | "chargement" | "ok" | "echec">("absent");
  const booleensEtatRef = useRef(booleens);
  booleensEtatRef.current = booleens;
  // F04, lot 1 : case « Garder les volumes modifiables » (dans la vue, décochée par défaut ; état d'interface, hors modèle).
  const volumesModifiablesRef = useRef(false);
  const [volumesModifiables, setVolumesModifiables] = useState(false);
  // F04, lot 1 : changement de contexte qui entre dans un volume composé (l'ouvre) ou en sort (le recalcule), posé plus bas.
  const volumesContexteRef = useRef<(avant: readonly string[], apres: readonly string[], poser: () => void) => void>((_a, _b, poser) => poser());
  // Lot 4 : hauteur d'œil (Positionner la caméra, Regarder autour, Marcher), réglable au champ Mesures.
  const hauteurOeilRef = useRef(HAUTEUR_OEIL_DEFAUT);
  const [, setHauteurOeilEtat] = useState(HAUTEUR_OEIL_DEFAUT);
  // Lot 4 : texte d'annotation en cours de saisie (outil Texte) : l'interface tient le champ, la machine reçoit `saisie`.
  const [edition, setEdition] = useState<{ id: string; texte: string } | null>(null);
  const editionRef = useRef<HTMLTextAreaElement | null>(null);
  const validerEditionRef = useRef<() => void>(() => undefined);
  const [tactile, setTactile] = useState(false);
  // Téléphone (≤ 760 px) : annuler / rétablir vivent dans le volet bas, l'aide dans la barre du haut.
  const [etroit, setEtroit] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 760px)").matches);
  const etroitRef = useRef(etroit);
  etroitRef.current = etroit;
  // Écran étroit : seuls les groupes utilisables pour la cible courante (sinon trois rangées au téléphone). Les boutons du
  // tracé des courbes libres (F03, « ↶ Point », « Fermer », « Terminer ») et ceux de « Modifier la courbe » (F03 lot 2,
  // « Angle / lisse », « Retirer le point », « Terminer ») ne s'affichent qu'au téléphone.
  const optionsAffichees = (vue.options ?? []).filter((o) => (etroit ? (o.valeurs.some((v) => v.disponible) || o.champ?.disponible === true) : o.id !== "trace" && o.id !== "edition"));
  // Écran tactile dès l'ouverture (un pointeur grossier, même secondaire, ou des points de contact) : les boutons zoom + / −
  // sont visibles sans attendre un premier toucher, y compris sur un portable à écran tactile piloté à la souris.
  const [pointeurGrossier] = useState(() => typeof window !== "undefined" && (window.matchMedia("(any-pointer: coarse)").matches || (navigator.maxTouchPoints ?? 0) > 0));
  const [majVerrouillee, setMajVerrouillee] = useState(false);
  // Barres d'opérations flottantes (D-198) : haut de la barre rangée en bas au téléphone (la barre d'actions s'en écarte).
  const [hautDocquee, setHautDocquee] = useState<number | null>(null);
  const afficherBarre = useCallback((id: string, afficher: boolean) => etatUi.set((u) => ({ barresOutils: basculerBarre(normaliserBarres(u.barresOutils), id, afficher) })), []);
  // Barres nommées (25 novembre 2026) : un état mémorisé avant cette date retenait des identifiants d'outil ; il est
  // ramené une fois aux identifiants de barre (la barre de l'objet de chaque outil, sans doublon).
  useEffect(() => {
    const e = etatUi.get().barresOutils;
    const n = normaliserBarres(e);
    if (n !== e) etatUi.set({ barresOutils: n });
  }, []);
  /** Barre personnelle ouverte dans « Personnaliser » par « Modifier », « Dupliquer » ou « Nouvelle barre… ». */
  const [barreEditee, setBarreEditee] = useState<{ groupe: string | null; jeton: number }>({ groupe: null, jeton: 0 });
  const [webgl, setWebgl] = useState<"ok" | "indisponible">("ok");
  // Volet bas (téléphone) : replié, la consigne tient sur une ligne ; déployé, consigne complète et flèches.
  const [volet, setVolet] = useState(false);
  // Rail d'outils replié par défaut (pictogrammes seuls, libellés en info-bulle) ; « » » affiche les libellés.
  const [outilsReplies, setOutilsReplies] = useState(true);
  // Téléphone : icônes seules au départ (les étiquettes recouvraient le dessin) ; « « » les affiche.
  const [colonneRepliee, setColonneRepliee] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 760px)").matches);
  const colonneRef = useRef<HTMLElement | null>(null);
  // Lot 5 : préférences d'outils du compte (profil, barre gauche, favoris, regroupements), copie locale hors connexion.
  const prefsSandbox = usePreferencesSandbox();
  // F20, lot 0 : chaque outil choisi (sauf Sélection, position de repos) et chaque commande lancée vient en tête des
  // récentes du compte ; une référence, pour les rappels mémorisés (choisirOutil).
  const noterRecenteRef = useRef(prefsSandbox.noterRecente);
  noterRecenteRef.current = prefsSandbox.noterRecente;
  // Barre gauche affichée (profil) : un outil choisi hors d'elle devient l'« outil récent » sous la barre.
  // Catalogue de la plateforme (25 novembre 2026) : ce qui est actif pour le compte = son choix dans ce que la
  // plateforme propose (extension retirée : jamais active ; rien de choisi : réglage d'origine de la plateforme). Le
  // choix enregistré (`prefsSandbox.preferences.extensions`) reste celui du compte.
  const extensionsEffectives = useMemo(() => choixEffectif(prefsSandbox.preferences.extensions, prefsSandbox.catalogue), [prefsSandbox.preferences.extensions, prefsSandbox.catalogue]);
  const prefsEffectives = useMemo(() => ({ ...prefsSandbox.preferences, extensions: extensionsEffectives }), [prefsSandbox.preferences, extensionsEffectives]);
  const idsBarreRef = useRef<readonly string[]>(barreGaucheSandbox(prefsEffectives));
  idsBarreRef.current = barreGaucheSandbox(prefsEffectives);
  // Extensions (25 novembre 2026) : les entrées d'une extension désactivée quittent barres, listes, colonne et clavier ;
  // le dessin n'est jamais touché.
  const masquees = useMemo(() => clesMasquees(extensionsEffectives), [extensionsEffectives]);
  const masqueesRef = useRef(masquees);
  masqueesRef.current = masquees;
  const outilsOfferts = useMemo(() => (masquees.size === 0 ? OUTILS : OUTILS.filter((o) => !masquees.has(`outil:${o.id}`))), [masquees]);
  // Règle 3 de la proposition du 25 novembre 2026 : le panneau d'une extension active est préchargé, celui d'une
  // extension désactivée n'est jamais demandé.
  useEffect(() => {
    for (const p of PANNEAUX_DIFFERES) if (!masquees.has(`panneau:${p.panneau}`)) p.precharger();
  }, [masquees]);
  // Plan détaché : fenêtre séparée (Document Picture-in-Picture, bureau) ou plein écran (repli, téléphone).
  const [detache, setDetache] = useState<"non" | "fenetre" | "plein-ecran">("non");
  const fenetreRef = useRef<Window | null>(null);
  const emplacementRef = useRef<HTMLDivElement | null>(null);
  // Porte de la Planche : nœud stable où React rend TOUTE la Planche (dessin, barre d'outils, panneaux, pied). Le
  // détachement déplace ce nœud dans la fenêtre séparée ; React y a posé ses écouteurs (portail), donc chaque bouton
  // continue de répondre là-bas, sans remontage (même canvas, même brouillon, même historique).
  const [porte] = useState(() => {
    const d = document.createElement("div");
    d.className = "planche-porte";
    d.setAttribute("data-planche-porte", "");
    return d;
  });
  const stylesObserveur = useRef<MutationObserver | null>(null);
  // Téléphone détaché : largeur de mise en page imposée (balise viewport) et Planche posée sur toute la page, avec les
  // valeurs d'avant à rétablir.
  const vueLargeRef = useRef<{ meta: HTMLMetaElement; avant: string; style: string; racine: HTMLElement; maj: () => void } | null>(null);
  const clavierRef = useRef<{ touche: (e: KeyboardEvent) => void; relache: (e: KeyboardEvent) => void; perte: () => void; pointeur: () => void } | null>(null);
  const [brouillonCharge, setBrouillonCharge] = useState(false);
  const [etatSauvegarde, setEtatSauvegarde] = useState<EtatSauvegarde>("chargement");
  // Planches nommées de ce navigateur (menu de la Planche) : l'index dit laquelle est ouverte ; l'enregistrement
  // automatique écrit toujours dans la Planche courante et met sa date à jour.
  const [indexPlanches, setIndexPlanches] = useState<IndexPlanches>(() => indexInitial());
  // Nom de la Planche ouverte (26 novembre 2026, maquette validée) : dans le fil d'Ariane de la page tant que la Planche
  // y est rattachée, le bandeau ne portant alors que « Planche » ; détachée (fenêtre ou plein écran), le nom revient
  // dans le bandeau. Sans fil d'Ariane fourni par la page, le nom reste dans le bandeau.
  const signalerNomFil = useContext(FilArianePlanche);
  const nomCourant = nomAffiche(plancheDe(indexPlanches));
  const nomDansFil = signalerNomFil !== null && detache === "non";
  useEffect(() => {
    signalerNomFil?.(nomDansFil ? nomCourant : null);
  }, [signalerNomFil, nomDansFil, nomCourant]);
  useEffect(() => () => signalerNomFil?.(null), [signalerNomFil]);
  const indexRef = useRef<IndexPlanches>(indexPlanches);
  /** Le prochain chargement remplace le dessin et l'historique (changement de Planche), au lieu de reprendre le brouillon. */
  const remplacerRef = useRef(false);
  /** Cas 2, lot 7 : modèle du brouillon à appliquer à l'original dès qu'il est rechargé. */
  const appliquerApresRef = useRef<Modele | null>(null);
  /** Cas 2, lot 7 (n° 62) : note chaque fichier émis ou partagé au registre de la Planche (posé plus bas). */
  const noterEmissionRef = useRef<(format: string, fichier: string, genre: "emission" | "partage") => void>(() => undefined);
  /** Journal des modifications de la Planche courante (page Informations) ; écrit avec le dessin. */
  const journalRef = useRef<EntreeJournal[]>([]);
  const [chargeId, setChargeId] = useState(0);
  /** Avance à la fin de chaque chargement de dessin (annonce « projet.ouvert » aux extensions). */
  const [dessinCharge, setDessinCharge] = useState(0);
  const [sauvegarde] = useState(() =>
    creerSauvegardeBrouillon(setEtatSauvegarde, async (modele) => {
      const id = indexRef.current.courante;
      await enregistrerBrouillon(modele, id);
      envoyerServeurRef.current(id, modele);
      void enregistrerJournal(id, journalRef.current).catch(() => undefined);
      const idx = avecInfo(indexRef.current, id, { modifieA: new Date().toISOString() });
      indexRef.current = idx;
      setIndexPlanches(idx);
      // Date de modification : informative ; son échec n'invalide pas l'enregistrement du dessin.
      void enregistrerIndex(idx).catch(() => undefined);
    }),
  );
  const [essaiSauvegarde, setEssaiSauvegarde] = useState(0);
  // --- Lot 7 (écart 7 de l'audit des extensions, option A du 29.11.2026) : chaque Planche écrite dans ce navigateur part
  // aussi sur le serveur, dans le compte, avec sa version ; le serveur relit le dessin et les opérations d'extension
  // déclarées avec les règles de ce navigateur. État par Planche ; la courante est affichée (Informations, dialogue de
  // conflit, bandeau de refus).
  const [etatsServeur, setEtatsServeur] = useState<Readonly<Record<string, EtatServeur>>>({});
  const etatServeur: EtatServeur = etatsServeur[indexPlanches.courante] ?? { genre: "inconnu" };
  const suiviRef = useRef<{ suivi: SuiviServeur | null; ecriture: Promise<void> }>({ suivi: null, ecriture: Promise.resolve() });
  const lireSuivi = async (): Promise<SuiviServeur> => (suiviRef.current.suivi ??= await chargerSuiviServeur().catch(() => ({ versions: {}, envois: {} })));
  const ecrireSuivi = async (change: (s: SuiviServeur) => SuiviServeur) => {
    suiviRef.current.suivi = change(await lireSuivi());
    const ecrit = suiviRef.current.suivi;
    suiviRef.current.ecriture = suiviRef.current.ecriture.then(() => enregistrerSuiviServeur(ecrit)).catch(() => undefined);
    await suiviRef.current.ecriture;
  };
  /** Opérations d'extension par pas d'historique ; pas déjà acceptés par le serveur, par Planche. */
  const originesPas = useRef(new WeakMap<Pas, readonly OperationDeclaree[]>());
  const pasAcceptes = useRef(new WeakMap<Pas, Set<string>>());
  const synchroRef = useRef<ReturnType<typeof creerSynchroServeur> | null>(null);
  /** (F19, jalons sur le compte) Envoi et relecture des jalons, du registre et des informations de chaque Planche. */
  const versionsCompteRef = useRef<SuiviVersionsCompte | null>(null);
  const [synchro] = useState(() => {
    const s = creerSynchroServeur({
      envoyer: envoyerPlanche,
      lireVersions: async () => (await lireSuivi()).versions,
      ecrireVersions: (versions) => ecrireSuivi((x) => ({ ...x, versions })),
      annoncer: (id, e) => {
        // Retirée du serveur ailleurs : la copie de ce navigateur y repart comme une nouvelle Planche (rien n'est perdu).
        if (e.genre === "conflit" && e.serveur === null) return void synchroRef.current?.resoudre(id, { genre: "garderLaMienne", version: 0 });
        if (e.genre === "enregistre") void ecrireSuivi((x) => ({ ...x, envois: { ...x.envois, [id]: new Date().toISOString() } }));
        setEtatsServeur((x) => ({ ...x, [id]: e }));
      },
      // F19, lot 1 : empreinte du nom et du dessin acceptés, pour reconnaître à l'ouverture une copie restée telle quelle ici.
      envoye: (id, nom, modele) => {
        void empreinteDessin(modele, nom).then((e) => ecrireSuivi((x) => ({ ...x, empreintes: { ...(x.empreintes ?? {}), [id]: e } })));
        // F19, jalons sur le compte : la Planche est sur le serveur, ses jalons et informations la suivent.
        versionsCompteRef.current?.signaler(id);
      },
    });
    synchroRef.current = s;
    return s;
  });
  /** Envoie au serveur le dessin `modele` que la Planche `id` vient d'écrire ici, avec les opérations d'extension qu'il contient. */
  const envoyerServeurRef = useRef<(id: string, modele: Modele) => void>(() => undefined);
  envoyerServeurRef.current = (id, modele) => {
    if (readOnly) return;
    const h = histRef.current;
    const ops: OperationDeclaree[] = [];
    const pas: Pas[] = [];
    for (const x of [...h.passe, h.present]) {
      const o = originesPas.current.get(x);
      if (o && !pasAcceptes.current.get(x)?.has(id)) { ops.push(...o); pas.push(x); }
    }
    const accepte = () => { for (const x of pas) pasAcceptes.current.set(x, new Set([...(pasAcceptes.current.get(x) ?? []), id])); };
    void synchro.enregistre(id, nomAffiche(plancheDe(indexRef.current, id)).slice(0, BORNES_PLANCHE_SERVEUR.nom), modele, ops.slice(-BORNES_PLANCHE_SERVEUR.operations), accepte);
  };
  const [essaiLecture, setEssaiLecture] = useState(0);

  const hoteRef = useRef<HTMLDivElement | null>(null);
  const racineRef = useRef<HTMLDivElement | null>(null);
  const piedRef = useRef<HTMLDivElement | null>(null);
  const voletRef = useRef<HTMLDivElement | null>(null);
  const vueRef = useRef<VuePlanche | null>(null);
  const champMesures = useRef<HTMLInputElement | null>(null);
  const grilleDom = useRef<HTMLDivElement | null>(null);
  // Lot 9 (EX-CMD-04) : frappe seule d'un modificateur en attente ; envoi par référence (écouteurs posés une fois).
  const frappeRef = useRef<EtatFrappeSeule>(FRAPPE_SEULE_VIDE);
  // Lot 9 (EX-CMD-06) : barres de la Planche au clavier — une halte de tabulation chacune, flèches entre les boutons.
  const railRef = useRef<HTMLDivElement | null>(null);
  const modificateursRef = useRef<HTMLDivElement | null>(null);
  const coupeRef = useRef<HTMLDivElement | null>(null);
  const optionsRef = useRef<HTMLDivElement | null>(null);
  const naviguerRail = useNavigationBarre(railRef, "vertical");
  const naviguerModificateurs = useNavigationBarre(modificateursRef);
  const naviguerCoupe = useNavigationBarre(coupeRef);
  const naviguerOptions = useNavigationBarre(optionsRef);
  const envoyerSeuleRef = useRef<(t: ModificateurSeul) => void>(() => {});
  const touchesTenues = useRef(new Set<Touche>());

  const setTexte = useCallback((v: TexteMesures) => {
    texteRef.current = v;
    setTexteEtat(v);
  }, []);
  // La sélection est tenue par l'interface (ContexteOutil.selection) ; son affichage passe par `rafraichir`.
  /** Extensions (protocole, lot 7) : annonces du dessin et de la sélection, branchées plus bas, une fois les hôtes connus. */
  const signalerModeleRef = useRef<(avant: Historique, apres: Historique) => void>(() => {});
  const signalerSelectionRef = useRef<() => void>(() => {});
  /** Lot C1, étape 7 : occurrences des murs reconstruits par le dernier suivi (ancienne → nouvelle). */
  const mursRemplacesRef = useRef<Readonly<Record<string, string>>>({});
  const setSelection = useCallback((s0: readonly string[]) => {
    const r = mursRemplacesRef.current;
    const s = s0.some((id) => r[id]) ? s0.map((id) => r[id] ?? id) : s0;
    const avant = selectionRef.current;
    selectionRef.current = s;
    if (avant !== s && (avant.length !== s.length || avant.some((id, i) => id !== s[i]))) signalerSelectionRef.current();
  }, []);
  const setMateriau = useCallback((id: string | null) => {
    materiauRef.current = id;
    setMateriauEtat(id);
  }, []);
  const setBalise = useCallback((id: string | null) => {
    baliseRef.current = id;
    setBaliseEtat(id);
  }, []);
  const setHauteurOeil = useCallback((h: number) => {
    hauteurOeilRef.current = h;
    setHauteurOeilEtat(h);
    if (vueRef.current) vueRef.current.hauteurOeil = h;
  }, []);

  // Cas 2, lot 2 : accrochage — genre forcé pour le prochain point (Alt + 1 à 6, effacé après le clic) et seuil du
  // « presque accroché » (mm), réglages de l'interface ; le pas de longueur vient de l'Info modèle.
  const [forceAccrochage, setForceAccrochageEtat] = useState<GenreAccrochage | null>(null);
  const forceAccrochageRef = useRef<GenreAccrochage | null>(null);
  const setForceAccrochage = useCallback((g: GenreAccrochage | null) => {
    forceAccrochageRef.current = g;
    setForceAccrochageEtat(g);
  }, []);
  const [presqueMm, setPresqueMmEtat] = useState(10);
  const presqueMmRef = useRef(10);
  const setPresqueMm = useCallback((v: number) => {
    presqueMmRef.current = v;
    setPresqueMmEtat(v);
  }, []);

  const contexte = useCallback(
    (): ContexteOutil => ({
      modele: histRef.current.present.modele,
      // (Cas 4, C4 étape 5) Ce que l'état des travaux masque dans la vue n'est ni visé, ni sélectionné, ni accroché.
      ...etatTravauxOutil(vueRef.current?.lireOptions().etatTravaux),
      // (Lot C1, étape 1a) Les objets des autres étages ne sont ni visés ni accrochés.
      ...(etageRef.current ? { etage: etageRef.current } : {}),
      selection: selectionRef.current,
      separateurDecimal: SEPARATEUR_DECIMAL,
      entitesDansCadre: (de, a, genre) => vueRef.current?.entitesDansCadre(de, a, genre) ?? [],
      // (F02, lot 2) Étirer par fenêtre : un sommet est pris si sa projection tombe dans la fenêtre tracée.
      projeterEcran: (p) => vueRef.current?.versEcran(p) ?? null,
      entitesDansContour: (contour, genre) => vueRef.current?.entitesDansContour(contour, genre) ?? [],
      ...(dansRef.current !== undefined ? { dans: dansRef.current, chemin: cheminRef.current } : {}),
      ...(materiauRef.current ? { materiauCourant: materiauRef.current } : {}),
      ...(baliseRef.current ? { baliseCourante: baliseRef.current } : {}),
      ...(fondCourantRef.current ? { fondCourant: fondCourantRef.current } : {}),
      ...(pointsMesuresRef.current ? { pointsMesures: pointsMesuresRef.current } : {}),
      ...(sectionRef.current ? { sectionCourante: sectionRef.current } : {}),
      ...(murRef.current ? { parametresMur: murRef.current } : {}),
      ...(baieRef.current ? { parametresBaie: baieRef.current } : {}),
      ...(dalleRef.current ? { parametresDalle: dalleRef.current } : {}),
      ...(toitureRef.current ? { parametresToiture: toitureRef.current } : {}),
      ...(escalierRef.current ? { parametresEscalier: escalierRef.current } : {}),
      ...(gardeCorpsRef.current ? { parametresGardeCorps: gardeCorpsRef.current } : {}),
      ...(rampeRef.current ? { parametresRampe: rampeRef.current } : {}),
      altitudesBoite: altitudesBoiteRef.current,
      poseComposant: poseComposantRef.current,
      aujourdhui: dateDuJour(),
      ...(histContexteRef.current.courant.repere ? { repere: histContexteRef.current.courant.repere } : {}),
      planDeTravail: planDuContexte(histContexteRef.current.courant),
      ...(booleensRef.current ? { booleens: booleensRef.current } : {}),
      ...(volumesModifiablesRef.current ? { volumesModifiables: true } : {}),
      hauteurOeil: hauteurOeilRef.current,
      // Cas 2, lot 5 : altitude NGF du ±0,00 (Tab dans Mesures de Déplacer et Pousser-tirer).
      referenceNGF: plancheDe(indexRef.current).altitudeRef ?? null,
      lecture: readOnly,
      accrochage: {
        ...(forceAccrochageRef.current ? { force: forceAccrochageRef.current } : {}),
        presque: presqueMmRef.current / 1000,
        pasLongueur: histRef.current.present.modele.annotations?.reglages?.accrochageLongueur ?? null,
      },
    }),
    [readOnly],
  );

  /** Recalcule la vue de l'outil actif (machine, sinon catalogue) et met les surcouches à jour. */
  const rafraichir = useCallback(() => {
    const m = machineParId(outilRef.current);
    let v: VueOutil;
    try {
      v = m ? m.vue(etatMachineRef.current, contexte()) : vueParDefaut(outilRef.current, vueRef.current?.champDeVision ?? 35, hauteurOeilRef.current);
    } catch (err) {
      v = { ...vueParDefaut(outilRef.current, 35, hauteurOeilRef.current), erreur: `Erreur de l'outil : ${err instanceof Error ? err.message : String(err)}` };
    }
    setVue(v);
    vueRef.current?.majSurcouche(m ? v : null, selectionRef.current);
    // F08, lot 0 (maquette f08-lot0b) : panneau sélectionné seul, sens du fil en tirets et chants posés marqués.
    try {
      const sel = selectionRef.current;
      vueRef.current?.poserReperesPanneau(sel.length === 1 ? reperesPanneau(histRef.current.present.modele, sel[0]!) : null);
    } catch {
      vueRef.current?.poserReperesPanneau(null);
    }
    vueOutilSessionRef.current(v);
  }, [contexte]);

  /**
   * Pose le contexte d'édition. F04, lot 1 : entrer dans un volume composé l'ouvre, en sortir le recalcule (un pas
   * d'historique chacun) ; `restaurer` (annulation, rétablissement, chargement) ne touche pas au modèle et revient sur le
   * volume composé resté ouvert dans le modèle restauré, s'il y en a un.
   */
  const poserDans = useCallback((id: string | undefined, ch?: readonly string[], o: { readonly restaurer?: boolean } = {}) => {
    const m = histRef.current.present.modele;
    let d = id;
    let c = id === undefined ? [] : ch && ch[ch.length - 1] === id ? [...ch] : cheminOccurrence(m, id);
    const ouvert = o.restaurer ? cheminVolumeOuvert(m) : null;
    if (ouvert) {
      d = ouvert[ouvert.length - 1];
      c = ouvert;
    }
    const poser = (): void => {
      dansRef.current = d;
      cheminRef.current = c;
      setDans(d);
      setChemin(c);
    };
    if (o.restaurer) return poser();
    volumesContexteRef.current(cheminRef.current, c, poser);
  }, []);
  // Objets O-2 : ouvrir ou fermer un contexte redessine le modèle (reste délavé, boîte pointillée de l'objet ouvert).
  useEffect(() => {
    vueRef.current?.majModele(histRef.current.present.modele);
  }, [dans]);

  /** Niveaux d'étage (cas 4) : niveau de travail, auquel les objets créés à la racine sont rattachés. État d'interface. */
  const niveauTravailRef = useRef<string | null>(null);
  const revisionEscaliersRef = useRef(0);
  const poseEscalierHoteEnCours = useRef(false);
  const poserHistorique = useCallback((h0: Historique, _options: { libelle?: string; envoyer?: boolean; distant?: boolean; auteur?: string; sansJournal?: boolean } = {}) => {
    const avantHist = histRef.current;
    // Niveau de travail : une opération nouvelle (ni annulation ni rétablissement, ni chargement) rattache les objets
    // qu'elle crée à la racine au niveau de travail, dans le même pas d'historique.
    let h = h0;
    // Dessiner à plusieurs : le dessin enregistré par la session (`distant`) est posé tel quel, sans aucun suivi local.
    if (!_options.distant) {
    const niveau = niveauTravailRef.current;
    if (niveau && h0.present.operation !== null && h0.futur.length === 0 && h0.present !== avantHist.futur[0] && h0.present.modele !== avantHist.present.modele) {
      const rattache = rattacherNouveauxObjets(avantHist.present.modele, h0.present.modele, niveau);
      if (rattache !== h0.present.modele) h = { ...h0, present: { ...h0.present, modele: rattache } };
    }
    // Lot C1, étape 7 (D4-F5-027) : un mur déplacé ou tourné dans le plan reprend son axe ; ses jonctions et celles de ses
    // voisins sont recalculées, dans le même pas d'historique (avant le suivi des étages liés, qui recopie le résultat).
    if (h.present.operation !== null && h.futur.length === 0 && h.present !== avantHist.futur[0] && h.present.modele !== avantHist.present.modele) {
      try {
        const suivi = suivreMursDeplacesAvecOccurrences(h.present.modele);
        if (suivi.modele !== h.present.modele) {
          h = { ...h, present: { ...h.present, modele: suivi.modele } };
          // La sélection et les cibles retenues par l'outil suivent les occurrences des murs reconstruits.
          const r = suivi.occurrences;
          mursRemplacesRef.current = r;
          if (Object.keys(r).length) {
            setSelection(selectionRef.current);
            etatMachineRef.current = remplacerCibles(etatMachineRef.current, r);
          }
        }
      } catch {
        // Un mur qui ne peut pas suivre reste tel quel (modifié à la main) : jamais de perte de l'opération.
      }
    }
    // Lot C1, étape 1c (D4-F5-117) : les copies des étages liés suivent leur source, dans le même pas d'historique ; une
    // copie modifiée ou effacée par l'opération devient une exception locale.
    if (h.present.operation !== null && h.futur.length === 0 && h.present !== avantHist.futur[0] && h.present.modele !== avantHist.present.modele) {
      const suivi = synchroniserEtagesLies(avantHist.present.modele, h.present.modele);
      if (suivi !== h.present.modele) h = { ...h, present: { ...h.present, modele: suivi } };
    }
    // Cas 2, lot 4 (n° 74, n° 63) : la balise courante et les balises réservées sont posées sur ce que l'opération crée.
    if (h.present.operation !== null && h.futur.length === 0 && h.present !== avantHist.futur[0] && h.present.modele !== avantHist.present.modele) {
      const balise = baliserNouveautes(avantHist.present.modele, h.present.modele, baliseRef.current, dansRef.current);
      if (balise !== h.present.modele) h = { ...h, present: { ...h.present, modele: balise } };
    }
    // Cas 2, lot 8 (n° 25) : une ouverture découpée suit son composant (déplacé, remplacé, régénéré, copié ou effacé),
    // dans le même pas d'historique.
    if (h.present.operation !== null && h.futur.length === 0 && h.present !== avantHist.futur[0] && h.present.modele !== avantHist.present.modele) {
      try {
        const suivi = suivreOuvertures(avantHist.present.modele, h.present.modele);
        if (suivi !== h.present.modele) h = { ...h, present: { ...h.present, modele: suivi } };
      } catch {
        // Une ouverture qui ne peut pas suivre reste telle quelle : jamais de perte de l'opération.
      }
    }
    // Cas 4, lot C1, étape 5 (D3-F3-027) : ce que l'opération crée va dans la variante active ; un objet de la base
    // qu'elle efface y est masqué, jamais effacé de la base ; dans le même pas d'historique.
    if (h.present.operation !== null && h.futur.length === 0 && h.present !== avantHist.futur[0] && h.present.modele !== avantHist.present.modele) {
      const suivi = suivreVariante(avantHist.present.modele, h.present.modele);
      if (suivi !== h.present.modele) h = { ...h, present: { ...h.present, modele: suivi } };
    }
    }
    const changeModele = h.present.modele !== avantHist.present.modele;
    histRef.current = h;
    revisionEscaliersRef.current++;
    setHist(h);
    if (changeModele) {
      vueRef.current?.majModele(h.present.modele);
      // Journal : opération faite, annulée ou rétablie (jamais le chargement du dessin, qui n'a pas d'opération).
      const description = _options.libelle ?? h.present.operation;
      if (description && !_options.sansJournal) journalRef.current = ajouterEntree(journalRef.current, { a: new Date().toISOString(), auteur: _options.auteur ?? t("planche.sb.auteur"), description });
      signalerModeleRef.current(avantHist, h);
      // Dessiner à plusieurs : une opération nouvelle faite ici part à la session (jamais un annuler / rétablir local,
      // redirigé en session, ni un chargement).
      if (!_options.distant && h.present.operation !== null && h.futur.length === 0 && h.present !== avantHist.futur[0]) operationSessionRef.current(avantHist.present.modele, h.present.modele, h.present.operation);
    }
  }, [setSelection]);

  /** Envoie un événement à la machine de l'outil actif ; renvoie `true` si l'état, le modèle ou la sélection a changé. */
  const envoyer = useCallback(
    (ev: EvenementOutil): boolean => {
      // Lot 9 (EX-CMD-04) : un geste du pointeur pendant qu'un modificateur est tenu s'en sert — pas de frappe seule.
      if (ev.genre === "clic" || ev.genre === "appui" || ev.genre === "glisser" || ev.genre === "relache") frappeRef.current = consommerFrappe(frappeRef.current);
      const m = machineParId(outilRef.current);
      if (!m) return false;
      const ctx = contexte();
      const avant = etatMachineRef.current;
      let tr;
      try {
        tr = m.traiter(avant, ev, ctx);
      } catch (err) {
        setMessage(`Erreur de l'outil : ${err instanceof Error ? err.message : String(err)}`);
        return false;
      }
      etatMachineRef.current = tr.etat;
      // Cas 2, lot 2 (n° 111) : le genre forcé ne vaut que pour le prochain point.
      if (ev.genre === "clic" && forceAccrochageRef.current) setForceAccrochage(null);
      if (m === MACHINE_OUTIL_EXTENSION) {
        // L'événement préparé par la machine part vers l'extension ; sa description reviendra plus tard.
        const emis = (tr.etat as EtatOutilExtension).emis;
        if (emis && emis !== (avant as EtatOutilExtension | null)?.emis) transmettreOutilRef.current(outilRef.current, emis.nom, emis.donnees);
      }
      let change = tr.etat !== avant;
      if (tr.modele && tr.modele !== ctx.modele && !readOnly) {
        // Cas 4, lot C1, étape 3 : la saisie validée telle que le tir l'a remplie donne aux arêtes créées la provenance
        // « mesurée au télémètre », dans le même pas d'annulation.
        const tir = tirTelemetreRef.current;
        const modele = ev.genre === "saisie" && tir && ev.texte === tir.texte ? marquerAretesMesurees(ctx.modele, tr.modele, tir.metres) : tr.modele;
        if (ev.genre === "saisie") tirTelemetreRef.current = null;
        poserHistorique(enregistrer(histRef.current, modele, tr.operation ?? libelleOutil(outilRef.current), tr.remplaceDernier === true));
        change = true;
      }
      if (tr.selection) {
        setSelection(tr.selection);
        change = true;
      }
      // Cas 4, étape 7b : la réserve épinglée s'ouvre dans le panneau Réserves.
      const posee = (tr.etat as { posee?: string | null } | null)?.posee;
      if (outilRef.current === ID_RESERVE && posee && posee !== (avant as { posee?: string | null } | null)?.posee) surReservePoseeRef.current(posee);
      // Cas 4, lot C4, étape 1 : le point de calage posé ouvre le panneau Fonds calés sur son fond.
      const pose = (tr.etat as { pose?: { fond: string; point: string } | null } | null)?.pose;
      if (outilRef.current === ID_CALAGE && pose && pose !== (avant as { pose?: unknown } | null)?.pose) surPointCalagePoseRef.current(pose.fond, pose.point);
      // Cas 2, lot 5 (n° 110) : le point d'observation cliqué ouvre la course solaire.
      if (tr.pointObserve) surPointObserveRef.current(tr.pointObserve);
      if (tr.rayonDiagrammeSolaire !== undefined) surRayonDiagrammeRef.current(tr.rayonDiagrammeSolaire);
      if (tr.pointDesigne) surPointDesigneRef.current(tr.pointDesigne);
      // Famille F07, lot 1 : un double-clic sur un garde-corps de la racine ouvre son panneau au lieu d'entrer dans le groupe
      // (« Modifier le groupe », au menu contextuel, l'ouvre toujours pour l'éditer à la main).
      const gcOuvert = tr.dans && ctx.dans === undefined && ev.genre === "clic" && ev.double ? gardeCorpsDeOccurrence(ctx.modele, tr.dans) : null;
      // Famille F07, lot 3 : de même, un double-clic sur une rampe ouvre son panneau.
      const rampeOuverteClic = !gcOuvert && tr.dans && ctx.dans === undefined && ev.genre === "clic" && ev.double ? rampeDeOccurrence(ctx.modele, tr.dans) : null;
      if (gcOuvert) {
        ouvrirGardeCorpsRef.current(gcOuvert.id, gcOuvert.occurrence);
        change = true;
      } else if (rampeOuverteClic) {
        ouvrirRampeRef.current(rampeOuverteClic.id, rampeOuverteClic.occurrence);
        change = true;
      } else if (tr.dans !== undefined) {
        poserDans(tr.dans ?? undefined, tr.chemin);
        change = true;
      }
      if (tr.materiauCourant !== undefined) {
        setMateriau(tr.materiauCourant);
        change = true;
      }
      if (tr.baliseCourante !== undefined) {
        setBalise(tr.baliseCourante);
        change = true;
      }
      if (tr.editerTexte) {
        setEdition({ id: tr.editerTexte.id, texte: tr.editerTexte.texte });
        change = true;
      }
      // Chantier Axes (AX-1) : l'outil Axes pose le repère de travail, sans pas d'historique de géométrie (AX-D3).
      if (tr.repereTravail) {
        changerContexte(contexteTemporaire(histContexteRef.current.courant, tr.repereTravail));
        change = true;
      }
      // Un survol ou le simple relâchement d'une touche (Ctrl après Ctrl + Z) n'efface pas le message en cours.
      if (ev.genre !== "survol" && !(ev.genre === "touche" && ev.etat === "relachee")) setMessage(null);
      rafraichir();
      // Outil demandé par la machine (Diviser rend la main à Sélection) : appliqué après la transition.
      if (tr.outil !== undefined && tr.outil !== outilRef.current) {
        demandeOutilRef.current(tr.outil);
        change = true;
      } else if (tr.outilPrecedent) {
        // Axes et outils temporaires : retour à l'outil précédent (Sélection à défaut).
        retourOutilRef.current();
        change = true;
      }
      return change;
    },
    [contexte, poserHistorique, poserDans, rafraichir, readOnly, setSelection, setMateriau, setBalise, changerContexte, setForceAccrochage],
  );

  /**
   * Lot Planche 8 : choix d'une option de l'outil actif (bouton de la barre d'options, au doigt comme à la souris) — le
   * même chemin `configurer` que les touches Ctrl / Alt / ↓ traitées par la machine. Aucun pas d'historique.
   */
  /**
   * Lot 10a (EX-STATE-03, A-11) : remet l'outil à zéro quand le modèle change sous lui (annuler, rétablir, mise à jour
   * venue du serveur) et dit si une opération était en cours — son aperçu, périmé, ne peut plus être validé.
   */
  const abandonnerOperation = useCallback((): boolean => {
    const m = machineParId(outilRef.current);
    const avant = etatMachineRef.current as { etape?: unknown } | null;
    const initial = m?.initial() as { etape?: unknown } | undefined;
    etatMachineRef.current = initial ?? null;
    return typeof avant?.etape === "number" && avant.etape !== initial?.etape;
  }, []);
  /**
   * Lot 9 (EX-CMD-04) : touche de modification frappée seule — même chemin que les boutons d'options pour les outils qui
   * la déclarent (Pousser/Tirer) ; aucun pas d'historique, la vue annonce le mode ou le refus.
   */
  const envoyerSeule = useCallback(
    (touche: ModificateurSeul) => {
      const m = machineParId(outilRef.current);
      if (!m?.modificateurSeul) return;
      etatMachineRef.current = m.modificateurSeul(etatMachineRef.current, touche, contexte()).etat;
      setMessage(null);
      rafraichir();
    },
    [contexte, rafraichir],
  );
  envoyerSeuleRef.current = envoyerSeule;
  const configurerOutil = useCallback(
    (option: string, valeur: string) => {
      const m = machineParId(outilRef.current);
      if (!m?.configurer) return;
      const ctx = contexte();
      const tr = m.configurer(etatMachineRef.current, option, valeur, ctx);
      etatMachineRef.current = tr.etat;
      // F03, lot 1 : une option peut créer (boutons « Fermer » et « Terminer » du tracé des courbes libres) : un pas.
      if (tr.modele && tr.modele !== ctx.modele && !readOnly) poserHistorique(enregistrer(histRef.current, tr.modele, tr.operation ?? libelleOutil(outilRef.current), tr.remplaceDernier === true));
      if (tr.selection) setSelection(tr.selection);
      if (outilRef.current === "texte-3d" && option === "alignement") etatUi.set((u) => ({ parametresOutil: { ...u.parametresOutil, alignementTexte3D: lireAlignementTexte3D(valeur) } }));
      // (F10, lot 1) Axes de la boîte hors-tout du Mètre : préférence mémorisée par appareil.
      if (outilRef.current === "metre" && option === "axes") etatUi.set((u) => ({ parametresOutil: { ...u.parametresOutil, axesMesureMetre: lireAxesMesure(valeur) } }));
      rafraichir();
      hoteRef.current?.focus({ preventScroll: true });
    },
    [contexte, poserHistorique, rafraichir, readOnly, setSelection],
  );

  /** Applique une transition produite hors machine (barre du plan de coupe, panneaux) : un pas d'historique. */
  const appliquer = useCallback(
    (tr: Transition<unknown>, operation: string) => {
      if (tr.modele && tr.modele !== histRef.current.present.modele && !readOnly) poserHistorique(enregistrer(histRef.current, tr.modele, tr.operation ?? operation, tr.remplaceDernier === true));
      if (tr.selection) setSelection(tr.selection);
      setMessage(null);
      rafraichir();
    },
    [poserHistorique, rafraichir, readOnly, setSelection],
  );


  // Outils des extensions installées (lot 6) : déclarés plus bas, une fois les extensions et leurs hôtes connus.
  const outilExtensionDeclareRef = useRef<(cle: string) => boolean>(() => false);
  /** Changement d'outil : prévient l'outil d'extension quitté (désactivation, pause) et celui qui arrive (activation, reprise). */
  const passerOutilExtensionRef = useRef<(avant: string, apres: string, etatQuitte?: unknown) => void>(() => undefined);
  const transmettreOutilRef = useRef<(cle: string, nom: EvenementOutilExtension, donnees: Readonly<Record<string, unknown>>) => void>(() => undefined);
  /** Outil d'extension mis en pause par un outil de caméra : son état est gardé pour la reprise. */
  const outilEnPauseRef = useRef<{ readonly cle: string; readonly etat: unknown } | null>(null);
  const demandeOutilRef = useRef<(id: string, options?: { garderPrecedent?: boolean }) => void>(() => undefined);
  const retourOutilRef = useRef<() => void>(() => undefined);
  const choisirOutil = useCallback(
    (id: string, options: { garderPrecedent?: boolean } = {}) => {
      frappeRef.current = consommerFrappe(frappeRef.current);
      setAttenteNomJalon(false);
      // Outil d'une extension installée (lot 6) : il n'est pas au catalogue, sa machine fait le lien avec l'extension.
      if (lireCleOutilExtension(id)) {
        if (!outilExtensionDeclareRef.current(id)) return;
        // Rechoisir l'outil déjà actif ne change rien : son état ici et celui de l'extension restent accordés.
        if (id === outilRef.current) return;
        setGrille(false);
        setEdition(null);
        const avant = outilRef.current;
        if (id !== avant && !options.garderPrecedent) precedentRef.current = avant;
        const reprise = outilEnPauseRef.current?.cle === id ? outilEnPauseRef.current.etat : null;
        if (attenteFabRef.current) setAttenteFab(null);
        outilRef.current = id;
        etatMachineRef.current = reprise ?? machineParId(id)?.initial() ?? null;
        setOutilId(id);
        setTexte(null);
        setMessage(null);
        passerOutilExtensionRef.current(avant, id);
        rafraichir();
        return;
      }
      // Cas 2, lot 8 : outils de pointage (Caler par deux points, Boîte 3D), lancés par leur commande, hors catalogue.
      if (IDS_POINTAGE_L8.includes(id) || id === ID_COURSE_SOLAIRE || id === ID_DIAGRAMME_SOLAIRE || id === ID_COTE_FOND_DAO || id === ID_ALTITUDE_TERRAIN) {
        if (readOnly && id !== ID_BOITE && id !== ID_COURSE_SOLAIRE && id !== ID_ALTITUDE_TERRAIN && id !== ID_DIAGRAMME_SOLAIRE) return;
        setGrille(false);
        setEdition(null);
        if (id !== outilRef.current && !options.garderPrecedent) precedentRef.current = outilRef.current;
        if (attenteFabRef.current) setAttenteFab(null);
        outilRef.current = id;
        etatMachineRef.current = machineParId(id)?.initial() ?? null;
        setOutilId(id);
        setTexte(null);
        setMessage(null);
        rafraichir();
        return;
      }
      const o = outilParId(id);
      if (!o) return;
      // Outil d'une extension désactivée (raccourci clavier, favori ancien) : il dit où l'activer, rien d'autre ne change.
      const extension = masqueesRef.current.has(`outil:${id}`) ? extensionDeCle(`outil:${id}`) : undefined;
      if (extension) {
        setMessage(t("extensions.inactive", { nom: nomOutil(o), extension: t(`extension.${extension.id}` as "extension.bois") }));
        return;
      }
      const raison = disponibilite(o, { lecture: readOnly });
      if (raison) {
        setMessage(raison);
        return;
      }
      setGrille(false);
      setEdition(null);
      // Zoom étendu (§4.30) : action immédiate, l'outil actif ne change pas.
      if (id === "zoom-etendu") {
        const v = vueRef.current;
        const boite = v?.emprise();
        if (v && boite) v.cadrer(boite, margesVue(racineRef.current));
        setMessage(boite ? null : t("planche.zoom-etendu.vide"));
        noterRecenteRef.current(`outil:${id}`);
        rafraichir();
        return;
      }
      // Lot 6 : le moteur booléen (manifold-3d) est chargé au premier outil qui le demande, jamais à l'ouverture (MO-4).
      if (OUTILS_BOOLEENS.has(id) && !booleensRef.current) {
        setBooleens("chargement");
        void chargerBooleens().then(
          (b) => {
            booleensRef.current = b;
            setBooleens("ok");
            rafraichir();
          },
          (err: unknown) => {
            setBooleens("echec");
            setMessage(t("planche.solides.echec", { motif: err instanceof Error ? err.message : String(err) }));
          },
        );
      }
      if (id !== outilRef.current && !options.garderPrecedent) precedentRef.current = outilRef.current;
      const etatQuitte = etatMachineRef.current;
      const quitte = outilRef.current;
      if (attenteFabRef.current) setAttenteFab(null);
      outilRef.current = id;
      etatMachineRef.current = machineParId(id)?.initial() ?? null;
      passerOutilExtensionRef.current(quitte, id, etatQuitte);
      // Revue de #129 : l'alignement du Texte 3D survit à la réactivation (préférence d'interface, pas d'état d'outil).
      if (id === "texte-3d") {
        const m = machineParId(id);
        const alignement = lireAlignementTexte3D(etatUi.get().parametresOutil["alignementTexte3D"]);
        if (m?.configurer && etatMachineRef.current) etatMachineRef.current = m.configurer(etatMachineRef.current, "alignement", alignement, contexte()).etat;
      }
      // (F10, lot 1) Les axes de la boîte hors-tout du Mètre survivent à la réactivation (préférence de l'appareil).
      if (id === "metre") {
        const m = machineParId(id);
        const axes = lireAxesMesure(etatUi.get().parametresOutil["axesMesureMetre"]);
        if (m?.configurer && etatMachineRef.current) etatMachineRef.current = m.configurer(etatMachineRef.current, "axes", axes, contexte()).etat;
      }
      setOutilId(id);
      setTexte(null);
      setMessage(null);
      // Chantier Axes (AX-2) : Placer les axes montre la barre « Axes et repères » (repère courant et aperçu distincts).
      if (id === "axes" && !etatUi.get().barreReperes.visible) etatUi.set((u) => ({ barreReperes: { ...u.barreReperes, visible: true } }));
      if (id !== "selection") noterRecenteRef.current(`outil:${id}`);
      rafraichir();
    },
    [readOnly, rafraichir, setAttenteFab, setTexte],
  );

  demandeOutilRef.current = choisirOutil;
  /** Retour à l'outil précédent s'il est disponible, sinon Sélection. */
  const retourOutil = useCallback(() => {
    const precedent = precedentRef.current;
    // Retour à l'outil d'extension mis en pause par un outil de caméra.
    if (precedent !== outilRef.current && lireCleOutilExtension(precedent) && outilExtensionDeclareRef.current(precedent)) return choisirOutil(precedent);
    const o = outilParId(precedent);
    if (precedent !== outilRef.current && o && !disponibilite(o, { lecture: readOnly }) && !OUTILS_CAMERA_TEMPORAIRES.has(precedent)) choisirOutil(precedent);
    else choisirOutil("selection");
  }, [choisirOutil, readOnly]);
  retourOutilRef.current = retourOutil;

  const annulerPas = useCallback(() => {
    if (consultationRef.current) return setMessage(t("planche.lecture.message"));
    if (annulerSessionRef.current(false)) return;
    const op = operationAAnnuler(histRef.current);
    const h = annuler(histRef.current);
    if (!h) {
      setMessage(t("planche.rien.annuler"));
      return;
    }
    poserHistorique(h, { libelle: t("planche.annule", { operation: op ?? "" }) });
    const perime = abandonnerOperation();
    setSelection([]);
    poserDans(undefined, undefined, { restaurer: true });
    setMessage(`${t("planche.annule", { operation: op ?? "" })}${perime ? ` ${t("planche.apercu.perime")}` : ""}`);
    rafraichir();
  }, [poserDans, poserHistorique, rafraichir, setSelection]);

  const retablirPas = useCallback(() => {
    if (consultationRef.current) return setMessage(t("planche.lecture.message"));
    if (annulerSessionRef.current(true)) return;
    const op = operationARetablir(histRef.current);
    const h = retablir(histRef.current);
    if (!h) {
      setMessage(t("planche.rien.retablir"));
      return;
    }
    poserHistorique(h, { libelle: t("planche.retabli", { operation: op ?? "" }) });
    const perime = abandonnerOperation();
    setSelection([]);
    poserDans(undefined, undefined, { restaurer: true });
    setMessage(`${t("planche.retabli", { operation: op ?? "" })}${perime ? ` ${t("planche.apercu.perime")}` : ""}`);
    rafraichir();
  }, [poserDans, poserHistorique, rafraichir, setSelection]);

  /** Ctrl + G : la sélection devient un groupe (un pas) ; l'ouverture d'un groupe reste le double-clic de Sélection. */
  const grouperSelection = useCallback(() => {
    if (readOnly) return false;
    const sel = selectionRef.current.filter((id) => genreAnnotation(id) === null);
    // Objets O-1 (D-203) : Control, appuyé avant G, est aussi parvenu à l'outil (Pousser/Tirer : « Nouvelle face ») ;
    // la machine est remise à zéro que le groupement réussisse ou non (le registre du lot 9 lira les modificateurs au relâchement).
    etatMachineRef.current = machineParId(outilRef.current)?.initial() ?? null;
    if (sel.length === 0) {
      setMessage(t("planche.groupe.vide"));
      rafraichir();
      return false;
    }
    try {
      const m = histRef.current.present.modele;
      const n = Object.keys(m.definitions).length + 1;
      // Objets O-6 : origine du groupe au coin de sa boîte englobante (axes parallèles à ceux du contexte).
      const r = grouper(m, sel, { nom: `Groupe ${n}`, origine: "coin", ...(dansRef.current !== undefined ? { dans: dansRef.current } : {}) });
      poserHistorique(enregistrer(histRef.current, r.modele, t("planche.groupe.operation"), false));
      setSelection([r.occurrence]);
      const rompus = liensRompus(m, r.modele);
      setMessage(rompus > 0 ? `${t("planche.groupe.cree")} ${t("planche.objets.liens-rompus", { nombre: String(rompus) })}` : t("planche.groupe.cree"));
      rafraichir();
      return true;
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err));
      return false;
    }
  }, [poserHistorique, rafraichir, readOnly, setSelection]);

  /** Options d'affichage (Styles, Ombres, Affichage, touche K) : la vue d'abord, l'état ensuite ; rien dans le modèle (R10). */
  const majOptions = useCallback((o: Partial<OptionsAffichage>) => {
    vueRef.current?.majOptions(o);
    setOptionsEtat((prev) => ({ ...prev, ...o }));
  }, []);

  /** Opération sur les objets hors machine (menu contextuel, panneaux) : un pas d'historique, machine réinitialisée. */
  const operer = useCallback(
    (nom: string, fn: (m: Modele, dans: string | undefined) => { modele: Modele; selection?: readonly string[]; message?: string | null } | null) => {
      if (readOnly) return false;
      try {
        const r = fn(histRef.current.present.modele, dansRef.current);
        if (!r) return false;
        const change = r.modele !== histRef.current.present.modele;
        if (change) poserHistorique(enregistrer(histRef.current, r.modele, nom, false));
        if (r.selection) setSelection(r.selection);
        etatMachineRef.current = machineParId(outilRef.current)?.initial() ?? null;
        setMessage(r.message ?? null);
        rafraichir();
        return change;
      } catch (err) {
        setMessage(err instanceof Error ? err.message : String(err));
        return false;
      }
    },
    [poserHistorique, rafraichir, readOnly, setSelection],
  );
  const o = useCallback(() => (dansRef.current !== undefined ? { dans: dansRef.current } : {}), []);
  // Objets O-3 : le clavier (Alt + Maj + U / D / C) lit la même disponibilité que la barre et le menu, posée au rendu.
  const etatSelectionObjetsRef = useRef<() => EtatSelectionObjets>(() => ({ lecture: true, entites: 0, objets: 0, verrouilles: false }));
  const executerObjetRef = useRef<(id: IdCommandeObjet) => void>(() => {});
  const executerNavigateurRef = useRef<(id: IdCommandeNavigateur) => void>(() => {});
  const executerVueRef = useRef<(id: IdCommandeVue) => void>(() => {});
  const executerCommandeRef = useRef<(c: EntreeRegistre) => void>(() => {});
  // F20, lot 0 : Répéter la dernière commande (assignée au rendu, après la liste des commandes).
  const repeterRef = useRef<() => void>(() => {});
  const commandeExtensionDuClavierRef = useRef<(e: KeyboardEvent) => CommandeListe | null>(() => null);
  /** Protocole 1.8 : commandes d'extensions installées rangées dans le menu par familles (raccourci en trois temps). */
  const commandesExtTroisTempsRef = useRef<readonly CommandeListe[]>([]);
  /** Chantier Axes (AX-4) : ouverture de l'édition d'origine du composant (menu contextuel, barre, Maj + F4). */
  const ouvrirOrigineRef = useRef<() => void>(() => {});
  /** (F19, lot 2) Ouvre Info entité sur « Historique de cet objet » (commande Maj+L, H et clic droit). */
  const ouvrirHistoriqueRef = useRef<() => void>(() => {});
  /** (F19, lot 4) « Réserver » / « Libérer » (commande Maj+L, V, clic droit, panneau Balises). */
  const reserverRef = useRef<() => void>(() => {});
  /** (F19, lot 4) Réservations de la session, lues par le menu contextuel (posé plus bas). */
  const reservationsRef = useRef<{ readonly liste: readonly { readonly genre: string; readonly cible: string; readonly auteurId: string }[]; readonly moi: string | null; readonly enSession: boolean }>({ liste: [], moi: null, enSession: false });
  const etatVueRef = useRef<() => { entites: number; isole: boolean; dansObjet: boolean }>(() => ({ entites: 0, isole: false, dansObjet: false }));
  const selectionDe = useCallback((genre: "faces" | "aretes" | "occurrences", m = histRef.current.present.modele) => {
    const c = contexteDe(m, dansRef.current);
    return selectionRef.current.filter((id) => c[genre][id]);
  }, []);

  const effacerSelection = useCallback(() => operer(t("planche.menu.effacer"), (m) => ({ modele: effacerEntites(m, selectionRef.current, o()).modele, selection: [] })), [operer, o]);
  const masquerSelection = useCallback(
    () =>
      operer(t("planche.menu.masquer"), (m, dans) => {
        const ids = selectionRef.current.filter((id) => genreAnnotation(id) === null);
        derniersMasques.current = { ids, dans };
        return { modele: masquerEntites(m, ids, o()).modele, selection: [] };
      }),
    [operer, o],
  );
  const reafficher = useCallback(
    (quoi: "tout" | "selection" | "dernier") =>
      operer(t("planche.affichage.reafficher"), (m) => {
        const r =
          quoi === "tout"
            ? afficherTout(m)
            : quoi === "selection"
              ? masquerEntites(m, selectionRef.current, o(), false)
              : derniersMasques.current
                ? masquerEntites(m, derniersMasques.current.ids, derniersMasques.current.dans !== undefined ? { dans: derniersMasques.current.dans } : {}, false)
                : null;
        if (!r || r.rapport.modifies.length === 0) return { modele: m, message: t("planche.affichage.rien-masque") };
        if (quoi === "dernier") derniersMasques.current = null;
        return { modele: r.modele, message: t("planche.affichage.reaffiche", { nombre: String(r.rapport.modifies.length) }) };
      }),
    [operer, o],
  );
  const verrouillerSelection = useCallback((verrou: boolean) => operer(t(verrou ? "planche.menu.verrouiller" : "planche.menu.deverrouiller"), (m) => ({ modele: verrouillerOccurrences(m, selectionDe("occurrences", m), verrou, o()).modele })), [operer, o, selectionDe]);
  // F04, lot 1 (maquette f04-lot1b) : entrer dans un volume composé l'ouvre (sources modifiables), en sortir — Fermer le
  // volume, Échap, clic hors du volume, fil d'Ariane — le recalcule ; un pas d'historique, message dans la barre d'état.
  // Le moteur booléen est chargé à l'entrée, à défaut à la sortie (le contexte change une fois le recalcul fait). Un refus
  // (géométrie libre restée dans le volume, boucle) laisse le volume ouvert et le contexte inchangé.
  volumesContexteRef.current = (avant, apres, poser) => {
    const m0 = histRef.current.present.modele;
    let k = 0;
    while (k < avant.length && k < apres.length && avant[k] === apres[k]) k++;
    const sorties = avant.slice(k).reverse().filter((x) => volumeDe(m0, x)?.volume.ouvert === true);
    const entrees = apres.slice(k).filter((x) => volumeDe(m0, x)?.volume.ouvert === false);
    if ((!sorties.length && !entrees.length) || readOnly || consultationRef.current) return poser();
    const annoncer = (texte: string): void => {
      // Après le `setMessage(null)` de l'appelant (ouvrir, fermer, aller au contexte) : le message de l'opération reste.
      queueMicrotask(() => setMessage(texte));
    };
    const faire = (moteur: AdaptateurBooleens | null): void => {
      let m = histRef.current.present.modele;
      let echec: string | undefined;
      try {
        for (const x of sorties) {
          if (!moteur) return;
          const r = fermerVolume(m, moteur, x);
          m = r.modele;
          if (!r.ok) echec = r.motif;
        }
        for (const x of entrees) m = ouvrirVolume(m, x);
      } catch (err) {
        annoncer(err instanceof Error ? err.message : String(err));
        rafraichir();
        return;
      }
      poser();
      poserHistorique(enregistrer(histRef.current, m, t(sorties.length ? "planche.volume.fermer" : "planche.volume.ouvrir"), false));
      // À l'entrée, la barre d'état dit en permanence « Volume composé ouvert… » (contexte) ; à la sortie, le recalcul.
      if (echec || sorties.length) annoncer(echec ? t("planche.volume.echec", { motif: echec }) : t("planche.volume.recalcule"));
      rafraichir();
    };
    const charger = (suite: ((b: AdaptateurBooleens) => void) | null): void => {
      setBooleens("chargement");
      void chargerBooleens().then(
        (b) => {
          booleensRef.current = b;
          setBooleens("ok");
          if (suite) suite(b);
          else rafraichir();
        },
        (err: unknown) => {
          setBooleens("echec");
          setMessage(t("planche.solides.echec", { motif: err instanceof Error ? err.message : String(err) }));
        },
      );
    };
    if (!sorties.length) {
      faire(booleensRef.current);
      if (!booleensRef.current && booleensEtatRef.current !== "chargement") charger(null);
      return;
    }
    if (booleensRef.current) return faire(booleensRef.current);
    charger(faire);
  };
  /** F04, lot 1 (maquette f04-lot1c) : volume composé fermé visé par une retouche refusée (sélection, sinon seul du contexte). */
  const volumeRefuse = (): string | null => {
    const m = histRef.current.present.modele;
    // Un volume verrouillé n'offre aucun recours (Ouvrir et Finaliser respectent le verrou).
    const occurrences = contexteDe(m, dansRef.current).occurrences;
    const ferme = (id: string): boolean => volumeDe(m, id)?.volume.ouvert === false && occurrences[id]?.verrouille !== true;
    const choisi = selectionRef.current.find(ferme);
    if (choisi) return choisi;
    const ici = Object.keys(occurrences).filter(ferme);
    return ici.length === 1 ? ici[0]! : null;
  };
  const ouvrirOccurrence = useCallback(
    (id: string) => {
      const ici = contexteDe(histRef.current.present.modele, dansRef.current).occurrences[id];
      poserDans(id, ici ? [...cheminRef.current, id] : undefined);
      setSelection([]);
      etatMachineRef.current = machineParId(outilRef.current)?.initial() ?? null;
      setMessage(null);
      rafraichir();
    },
    [poserDans, rafraichir, setSelection],
  );
  /** Objets O-2 : Fermer (un niveau) et Fermer tout (racine), avec n'importe quel outil ; la machine repart de zéro. */
  const fermerContexte = useCallback(
    (id: IdCommandeContexte) => {
      if (dansRef.current === undefined) return;
      const ch = cheminRef.current;
      poserDans(id === "fermer-tout" || ch.length < 2 ? undefined : ch[ch.length - 2], ch.slice(0, -1));
      setSelection([]);
      etatMachineRef.current = machineParId(outilRef.current)?.initial() ?? null;
      setMessage(null);
      rafraichir();
    },
    [poserDans, rafraichir, setSelection],
  );
  const allerAuContexte = useCallback(
    (id: string | undefined) => {
      poserDans(id, id === undefined ? [] : cheminRef.current.slice(0, cheminRef.current.indexOf(id) + 1));
      setSelection([]);
      etatMachineRef.current = machineParId(outilRef.current)?.initial() ?? null;
      rafraichir();
    },
    [poserDans, rafraichir, setSelection],
  );
  const detacherLienSelection = useCallback(
    () =>
      operer(t("planche.lien.detacher"), (m) => {
        const liens = liensDesFaces(m, selectionDe("faces", m));
        if (liens.length === 0) return null;
        return { modele: detacherLiens(m, liens).modele, message: t("planche.lien.detache") };
      }),
    [operer, selectionDe],
  );
  const eclaterSelection = useCallback(
    () =>
      operer(t("planche.menu.eclater"), (m) => {
        const occs = selectionDe("occurrences", m);
        if (occs.length === 0) return { modele: m, message: t("planche.eclater.objet") };
        let courant = m;
        const crees: string[] = [];
        // Objets O-3 : éclater dans le contexte réellement ouvert, et annoncer ce qui a été transmis.
        const total = { faces: 0, objets: 0, balises: 0, perdue: false };
        for (const id of occs) {
          const r = eclater(courant, id, o());
          courant = r.modele;
          crees.push(...r.rapport.crees);
          total.faces += r.extra.materiauFaces;
          total.objets += r.extra.materiauObjets;
          total.balises += r.extra.baliseObjets;
          total.perdue ||= r.extra.baliseNonPortee;
        }
        const transferts = total.faces + total.objets + total.balises > 0 ? t("planche.eclater.transferts", { faces: String(total.faces), objets: String(total.objets), balises: String(total.balises) }) : "";
        const message = [transferts, total.perdue ? t("planche.eclater.balise-perdue") : ""].filter(Boolean).join(" ");
        return { modele: courant, selection: crees, message: message || null };
      }),
    [operer, o, selectionDe],
  );
  const rendreUniqueSelection = useCallback(
    () =>
      operer(t("planche.menu.rendre-unique"), (m) => {
        const c = contexteDe(m, dansRef.current);
        const occs = selectionDe("occurrences", m);
        if (occs.every((id) => nombreOccurrences(m, c.occurrences[id]!.definition) <= 1)) return { modele: m, message: t("planche.unique.deja") };
        let courant = m;
        for (const id of occs) courant = rendreUnique(courant, id).modele;
        // Objets O-3 : le nom « #k » de la copie est annoncé.
        const c2 = contexteDe(courant, dansRef.current);
        const noms = occs.map((id) => courant.definitions[c2.occurrences[id]!.definition]?.nom).filter((n) => n !== undefined);
        return { modele: courant, message: noms.length ? t("planche.unique.fait", { nom: noms.join(", ") }) : null };
      }),
    [operer, selectionDe],
  );
  const creerComposant = useCallback(
    (p: ParametresComposant) => {
      setDialogueComposant(false);
      operer(t("planche.menu.composant"), (m) => {
        const sel = selectionRef.current.filter((id) => genreAnnotation(id) === null);
        if (sel.length === 0) return { modele: m, message: t("planche.composant.vide") };
        const { nom, ...meta } = p;
        const r = grouper(m, sel, { genre: "composant", nom, ...meta, ...o() });
        const rompus = liensRompus(m, r.modele);
        return { modele: r.modele, selection: [r.occurrence], message: rompus > 0 ? `${t("planche.composant.cree")} ${t("planche.objets.liens-rompus", { nombre: String(rompus) })}` : t("planche.composant.cree") };
      });
      hoteRef.current?.focus({ preventScroll: true });
    },
    [operer, o],
  );
  /** Objets O-5 : Isoler / Quitter l'isolement — la vue seule change, l'état de masquage du modèle est intact. */
  const basculerIsolement = useCallback(() => {
    const m = histRef.current.present.modele;
    let suivant: { chemin: readonly string[]; ids: readonly string[] } | null = null;
    if (!isolementRef.current) {
      const ids = selectionRef.current.filter((id) => genreAnnotation(id) === null);
      if (ids.length === 0) return;
      suivant = { chemin: [...cheminRef.current], ids };
    }
    isolementRef.current = suivant;
    setIsolementEtat(suivant);
    vueRef.current?.majModele(m);
    setMessage(t(suivant ? "planche.isolement.fait" : "planche.isolement.fin"));
    rafraichir();
  }, [rafraichir]);
  const basculerMasquerReste = useCallback(() => {
    majOptions({ masquerReste: !(vueRef.current?.lireOptions().masquerReste ?? false) });
  }, [majOptions]);
  /** Objets O-4 : nouveau groupe vide, ouvert aussitôt pour y dessiner (écart Fadi déclaré). */
  const creerGroupeVide = useCallback(() => {
    if (readOnly) return;
    try {
      const m = histRef.current.present.modele;
      const r = grouperVide(m, { nom: `Groupe ${Object.keys(m.definitions).length + 1}`, ...o() });
      poserHistorique(enregistrer(histRef.current, r.modele, t("planche.menu.groupe-vide"), false));
      poserDans(r.occurrence, [...cheminRef.current, r.occurrence]);
      setSelection([]);
      etatMachineRef.current = machineParId(outilRef.current)?.initial() ?? null;
      setMessage(t("planche.groupe-vide.cree"));
      rafraichir();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err));
    }
  }, [o, poserDans, poserHistorique, rafraichir, readOnly, setSelection]);
  /** Objets O-4 : ranger des objets dans un autre groupe (ou à la racine), sans qu'ils bougent à l'écran. */
  const deplacerObjets = useCallback(
    (ids: readonly string[], de: string | undefined, vers: string | undefined) =>
      operer(t("planche.menu.deplacer-vers"), (m) => {
        const r = deplacerVersContexte(m, ids, vers, de !== undefined ? { dans: de } : {});
        const nomCible = vers === undefined ? t("planche.contexte.racine") : nomOccurrence(r.modele, vers);
        const message = r.extra.composantPartage > 1 ? t("planche.deplacer.partage", { nom: nomCible, nombre: String(r.extra.composantPartage) }) : t("planche.deplacer.fait", { nom: nomCible });
        return { modele: r.modele, selection: [], message };
      }),
    [operer],
  );
  const ouvrirDeplacer = useCallback(() => {
    const m = histRef.current.present.modele;
    const c = contexteDe(m, dansRef.current);
    const ids = selectionRef.current.filter((id) => c.occurrences[id]);
    if (ids.length === 0 || readOnly) return;
    setDialogueDeplacer({ ids, dans: dansRef.current });
  }, [readOnly]);
  const ouvrirRenommage = useCallback(() => {
    const c = contexteDe(histRef.current.present.modele, dansRef.current);
    const ids = selectionRef.current.filter((id) => c.occurrences[id]);
    if (ids.length !== 1 || readOnly) return;
    setPanneau("navigateur");
    // Revue O-4 : la ligne visée par son chemin complet (contexte ouvert + objet), pas par son seul identifiant.
    setRenommage([...cheminRef.current, ids[0]!]);
  }, [readOnly]);
  const ouvrirDialogueComposant = useCallback(() => {
    if (readOnly) return false;
    if (selectionRef.current.filter((id) => genreAnnotation(id) === null).length === 0) {
      setMessage(t("planche.composant.vide"));
      return false;
    }
    setDialogueComposant(true);
    return true;
  }, [readOnly]);
  const intersecterSelection = useCallback(
    () =>
      operer(t("planche.menu.intersection"), (m) => {
        const r = intersecterAvecModele(m, selectionRef.current, o());
        return { modele: r.modele, message: r.extra > 0 ? t("planche.intersection.resultat", { nombre: String(r.extra) }) : t("planche.intersection.aucune") };
      }),
    [operer, o],
  );
  const inverserSelection = useCallback(() => operer(t("planche.menu.inverser-faces"), (m) => ({ modele: inverserFaces(m, selectionDe("faces", m), o()).modele })), [operer, o, selectionDe]);
  const orienterSelection = useCallback(
    () =>
      operer(t("planche.menu.orienter-faces"), (m) => {
        const faces = selectionDe("faces", m);
        if (faces.length === 0) return null;
        const r = orienterFaces(m, faces[0]!, o());
        return { modele: r.modele, message: t("planche.orienter.resultat", { nombre: String(r.extra) }) };
      }),
    [operer, o, selectionDe],
  );
  const adoucirSelection = useCallback((adoucie: boolean) => operer(t(adoucie ? "planche.menu.adoucir" : "planche.menu.durcir"), (m) => ({ modele: adoucirAretes(m, selectionRef.current, adoucie, o()).modele })), [operer, o]);
  const adoucirLisserSelection = useCallback(
    (angle: number, coplanaires: boolean) =>
      operer(t("planche.menu.adoucir-lisser"), (m) => {
        const r = adoucirLisser(m, selectionRef.current, angle, coplanaires, o());
        return { modele: r.modele, message: t("planche.adoucir.resultat", { nombre: String(r.extra) }) };
      }),
    [operer, o],
  );
  /** Objets O-3 : Diviser en segments (Explode Curve) — les courbes touchées par la sélection redeviennent des segments. */
  const diviserCourbeSelection = useCallback(
    () =>
      operer(t("planche.menu.diviser-courbe"), (m) => {
        const aretes = selectionDe("aretes", m);
        if (aretes.length === 0) return null;
        const r = diviserCourbes(m, aretes, o());
        return { modele: r.modele, message: t("planche.courbe.divisee", { nombre: String(r.extra) }) };
      }),
    [operer, o, selectionDe],
  );
  const coqueSelection = useCallback(
    () =>
      operer(t("planche.menu.coque"), (m) => {
        const occs = selectionDe("occurrences", m);
        if (occs.length !== 2) return { modele: m, message: t("planche.coque.deux") };
        const r = opererSolides(contexte(), "enveloppe-exterieure", occs[0]!, occs[1]!);
        return { modele: r.modele, selection: r.crees };
      }),
    [operer, contexte, selectionDe],
  );
  const etendre = useCallback(
    (mode: Parameters<typeof etendreSelection>[2]) => {
      const ids = etendreSelection(histRef.current.present.modele, selectionRef.current, mode, dansRef.current);
      setSelection(ids);
      setMessage(mode === "tout" ? t("planche.selection.tout", { nombre: String(ids.length) }) : null);
      rafraichir();
    },
    [rafraichir, setSelection],
  );
  /** Points monde de la sélection (sommets des arêtes et faces, boîtes des objets) : Zoom sur la sélection. */
  const boiteSelection = useCallback((): { min: Vec3; max: Vec3 } | null => {
    const m = histRef.current.present.modele;
    const c = contexteDe(m, dansRef.current);
    const M = dansRef.current ? matriceChemin(m, cheminRef.current) ?? IDENTITE : IDENTITE;
    const pts: Vec3[] = [];
    const sommet = (id: string) => {
      const sm = c.sommets[id];
      if (sm) pts.push(appliquerMatrice(M, sm.position));
    };
    for (const id of selectionRef.current) {
      const a = c.aretes[id];
      const f = c.faces[id];
      if (a) {
        sommet(a.a);
        sommet(a.b);
      } else if (f) {
        for (const sid of f.exterieur) sommet(sid);
      } else if (c.occurrences[id]) {
        const b = boiteOccurrence(m, id);
        if (b) pts.push(b.min, b.max);
      }
    }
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
  }, []);
  const zoomSelection = useCallback(() => {
    const b = boiteSelection();
    if (b) vueRef.current?.cadrer(b, margesVue(racineRef.current));
  }, [boiteSelection]);
  /** Face de la sélection en coordonnées monde : centre et normale (Aligner la vue, Aligner les axes). */
  const faceMonde = useCallback((): { centre: Vec3; normale: Vec3; u: Vec3 } | null => {
    const m = histRef.current.present.modele;
    const c = contexteDe(m, dansRef.current);
    const id = selectionRef.current.find((x) => c.faces[x]);
    if (!id) return null;
    const f = c.faces[id]!;
    const M = dansRef.current ? matriceChemin(m, cheminRef.current) ?? IDENTITE : IDENTITE;
    const pts: Vec3[] = [];
    for (const sid of f.exterieur) {
      const sm = c.sommets[sid];
      if (sm) pts.push(appliquerMatrice(M, sm.position));
    }
    if (pts.length < 2) return null;
    const centre = pts.reduce((acc, p) => ({ x: acc.x + p.x / pts.length, y: acc.y + p.y / pts.length, z: acc.z + p.z / pts.length }), { x: 0, y: 0, z: 0 });
    const origine = appliquerMatrice(M, { x: 0, y: 0, z: 0 });
    const normale = normalize(sub(appliquerMatrice(M, f.normale), origine));
    const u = normalize(sub(pts[1]!, pts[0]!));
    return { centre, normale, u };
  }, []);
  const alignerVue = useCallback(() => {
    const f = faceMonde();
    if (!f) {
      setMessage(t("planche.aligner-vue.face"));
      return;
    }
    const v = vueRef.current;
    if (!v) return;
    const etat = v.etatCamera();
    const d = Math.max(3, Math.hypot(etat.position.x - etat.cible.x, etat.position.y - etat.cible.y, etat.position.z - etat.cible.z));
    v.appliquerScene({ position: { x: f.centre.x + f.normale.x * d, y: f.centre.y + f.normale.y * d, z: f.centre.z + f.normale.z * d }, cible: f.centre, champDeVision: etat.champDeVision, projection: etat.projection });
  }, [faceMonde]);
  // Chantier Axes (AX-1) : aligner sur la face = repère de travail (instantané, AX-D7), contrôlé — jamais de pas de
  // géométrie ni de repli silencieux.
  const alignerAxes = useCallback(() => {
    const f = faceMonde();
    if (!f) {
      setMessage(t("planche.aligner-axes.face"));
      return;
    }
    const r = repereDepuisFace(f.centre, f.normale, f.u);
    if (!r.ok) {
      setMessage(r.message);
      return;
    }
    changerContexte(contexteTemporaire(histContexteRef.current.courant, r.repere));
  }, [faceMonde, changerContexte]);
  const aireDe = useCallback(
    (quoi: "selection" | "balise" | "materiau") => {
      // Famille F11 (point 41) : même calcul que le panneau Métrés — coordonnées du monde, groupes et composants
      // imbriqués compris, échelle comprise ; matière et balise cherchées dans tout le modèle.
      const r = aireMetree(histRef.current.present.modele, quoi, selectionRef.current, cheminRef.current);
      if (!r || r.nombre === 0) {
        setMessage(t("planche.aire.aucune"));
        return;
      }
      setMessage(t("planche.aire.resultat", { valeur: `${r.aire.toFixed(precision).replace(".", SEPARATEUR_DECIMAL)} m²`, nombre: String(r.nombre) }));
    },
    [precision],
  );
  const copierSelection = useCallback(
    (couper: boolean) => {
      const ids = selectionRef.current.filter((id) => genreAnnotation(id) === null);
      if (ids.length === 0) {
        setMessage(t("planche.presse-papiers.vide"));
        return;
      }
      // Le modèle d'avant l'effacement est gardé : un Ctrl + X puis Ctrl + V recolle bien la géométrie coupée.
      pressePapiers.current = { ids, dans: dansRef.current, source: histRef.current.present.modele };
      if (couper) effacerSelection();
      else setMessage(t("planche.presse-papiers.copie", { nombre: String(ids.length) }));
    },
    [effacerSelection],
  );
  const collerSelection = useCallback(
    () =>
      operer(t("planche.presse-papiers.colle"), (m, dans) => {
        const pp = pressePapiers.current;
        if (!pp || pp.dans !== dans) return { modele: m, message: t("planche.presse-papiers.vide") };
        const c = contexteDe(m, dans);
        const presentes = pp.ids.every((id) => c.sommets[id] || c.aretes[id] || c.faces[id] || c.courbes[id] || c.occurrences[id]);
        if (presentes) {
          const r = copier(m, pp.ids, { x: 1, y: 0, z: 0 }, { copies: 1 }, o());
          return { modele: r.modele, selection: r.rapport.crees, message: t("planche.presse-papiers.colle") };
        }
        // Entités coupées (ou effacées depuis) : copiées dans l'instantané d'origine avec des identifiants frais pour les
        // deux modèles, puis la différence (les seules créations) est reportée dans le modèle courant.
        const source: Modele = { ...pp.source, prochainId: Math.max(pp.source.prochainId, m.prochainId) };
        const r = copier(source, pp.ids, { x: 1, y: 0, z: 0 }, { copies: 1 }, o());
        const delta = differencePlanche(source, r.modele);
        if (!delta) return { modele: m, message: t("planche.presse-papiers.vide") };
        const defs: Record<string, (typeof m.definitions)[string]> = {};
        for (const id of r.rapport.crees) {
          const occ = contexteDe(r.modele, dans).occurrences[id];
          if (occ && !m.definitions[occ.definition] && r.modele.definitions[occ.definition]) defs[occ.definition] = r.modele.definitions[occ.definition]!;
        }
        const colle = appliquerDeltaPlanche(m, { ...delta, definitions: { ...(delta.definitions ?? {}), ...defs } });
        return { modele: colle, selection: r.rapport.crees, message: t("planche.presse-papiers.colle") };
      }),
    [operer, o],
  );

  /** Clic droit dans le dessin (§5.8) : l'entité visée rejoint la sélection si elle n'y est pas ; menu de Sélection. */
  const ouvrirMenuContextuel = useCallback(
    (p: { x: number; y: number }, rayon: Parameters<typeof viser>[1], tolerance: number) => {
      const m = histRef.current.present.modele;
      const dans = dansRef.current;
      const annotation = viserAnnotation(m, rayon, tolerance, p);
      const el = annotation ? null : viser(m, rayon, tolerance);
      const cible = el ? cibleDans(el, dans) : null;
      const vise = annotation ?? cible?.id ?? null;
      if (vise && !selectionRef.current.includes(vise)) {
        setSelection([vise]);
        rafraichir();
      }
      const sel = vise ? (selectionRef.current.includes(vise) ? selectionRef.current : [vise]) : selectionRef.current;
      const c = contexteDe(m, dans);
      const faces = sel.filter((id) => c.faces[id]);
      const aretes = sel.filter((id) => c.aretes[id]);
      const occs = sel.filter((id) => c.occurrences[id]);
      const geometrie = faces.length + aretes.length + occs.length > 0;
      const verrouille = occs.length > 0 && occs.every((id) => c.occurrences[id]!.verrouille);
      const unObjet = occs.length === 1 ? c.occurrences[occs[0]!]! : null;
      const def = unObjet ? m.definitions[unObjet.definition] : undefined;
      const adoucies = aretes.length > 0 && aretes.every((id) => c.aretes[id]!.adoucie);
      const rect = hoteRef.current?.getBoundingClientRect();
      const x = p.x + (rect?.left ?? 0);
      const y = p.y + (rect?.top ?? 0);
      const entrees: EntreeMenu[] = [];
      if (sel.length === 0) {
        entrees.push({ id: "rien", libelle: t("planche.menu.rien"), grise: true });
        entrees.push({ id: "coller", libelle: t("planche.menu.coller"), grise: !pressePapiers.current || readOnly, action: collerSelection });
        entrees.push({ id: "afficher-tout", libelle: t("planche.menu.afficher"), grise: readOnly, action: () => reafficher("tout") });
        entrees.push({ id: "groupe-vide", libelle: t("planche.menu.groupe-vide"), separateurAvant: true, grise: readOnly, action: creerGroupeVide });
        setMenu({ x, y, entrees });
        return;
      }
      entrees.push({ id: "info", libelle: t("planche.menu.info"), action: () => setPanneau("info-entite") });
      // F19, lot 2 : historique d'un groupe ou d'un composant de la racine.
      entrees.push({ id: "historique-objet", libelle: t("planche.historique.commande"), grise: dans !== undefined || sel.length !== 1 || occs.length !== 1, action: () => ouvrirHistoriqueRef.current() });
      // F19, lot 3 : groupes ou composants de la racine vers une nouvelle Planche, remplacés ici par sa référence.
      // F19, lot 4 : réserver (ou libérer) le groupe ou composant, en session de dessin.
      {
        const rs = reservationsRef.current;
        const mienne = occs.length === 1 && rs.liste.some((x) => x.genre === "objet" && x.cible === occs[0] && x.auteurId === rs.moi);
        entrees.push({ id: "reserver-objet", libelle: t(mienne ? "planche.reservation.liberer" : "planche.reservation.commande"), grise: !rs.enSession || dans !== undefined || sel.length !== 1 || occs.length !== 1, action: () => reserverRef.current() });
      }
      entrees.push({ id: "extraire-planche-liee", libelle: t("planche.references.extraire-planche-liee"), grise: readOnly || dans !== undefined || occs.length === 0 || occs.length !== sel.length, action: () => demanderNomExtraitRef.current() });
      entrees.push({ id: "effacer", libelle: t("planche.menu.effacer"), grise: readOnly || verrouille, action: effacerSelection });
      if (geometrie) {
        entrees.push({ id: "masquer", libelle: t("planche.menu.masquer"), grise: readOnly, action: masquerSelection });
        if (occs.length > 0) entrees.push({ id: verrouille ? "deverrouiller" : "verrouiller", libelle: t(verrouille ? "planche.menu.deverrouiller" : "planche.menu.verrouiller"), grise: readOnly, action: () => verrouillerSelection(!verrouille) });
        entrees.push({
          id: "selectionner",
          libelle: t("planche.menu.selectionner"),
          separateurAvant: true,
          sous: [
            { id: "sel-aretes", libelle: t("planche.menu.sel.aretes"), grise: faces.length === 0, action: () => etendre("aretes-bordantes") },
            { id: "sel-faces", libelle: t("planche.menu.sel.faces"), grise: aretes.length === 0 && faces.length === 0, action: () => etendre("faces-connectees") },
            { id: "sel-tout", libelle: t("planche.menu.sel.tout"), action: () => etendre("tout-connecte") },
            { id: "sel-balise", libelle: t("planche.menu.sel.balise"), grise: occs.length === 0, action: () => etendre("meme-balise") },
            { id: "sel-materiau", libelle: t("planche.menu.sel.materiau"), action: () => etendre("meme-materiau") },
            { id: "sel-deselectionner", libelle: t("planche.menu.sel.deselectionner"), grise: faces.length === 0, action: () => etendre("deselectionner-faces") },
            { id: "sel-inverser", libelle: t("planche.menu.sel.inverser"), action: () => etendre("inverser") },
            // F05, lot 1 (point 37) : Filtrer la sélection…, offert dès que la sélection mêle deux types.
            { id: "sel-filtrer", libelle: t("planche.menu.sel.filtrer"), grise: typesDeLaSelection(m, sel, dans) < 2, action: () => executerObjetRef.current("filtrer-selection") },
          ],
        });
        entrees.push({
          id: "aire",
          libelle: t("planche.menu.aire"),
          grise: faces.length === 0,
          sous: [
            { id: "aire-selection", libelle: t("planche.menu.aire.selection"), action: () => aireDe("selection") },
            { id: "aire-balise", libelle: t("planche.menu.aire.balise"), action: () => aireDe("balise") },
            { id: "aire-materiau", libelle: t("planche.menu.aire.materiau"), action: () => aireDe("materiau") },
          ],
        });
        entrees.push({ id: "composant", libelle: t("planche.menu.composant"), separateurAvant: true, grise: readOnly, action: () => executerObjetRef.current("composant") });
        entrees.push({ id: "groupe", libelle: t("planche.menu.groupe"), grise: readOnly, action: () => executerObjetRef.current("groupe") });
        entrees.push({ id: "intersection", libelle: t("planche.menu.intersection"), grise: readOnly || (faces.length === 0 && occs.length === 0), sous: [{ id: "intersection-modele", libelle: t("planche.menu.intersection.modele"), action: intersecterSelection }] });
        // Objets O-2 (EX-UI-06) : surface liée à ses arêtes sources (racine seulement) → « Détacher le lien ».
        if (dans === undefined && faces.length > 0 && liensDesFaces(m, faces).length > 0) entrees.push({ id: "detacher-lien", libelle: t("planche.lien.detacher"), separateurAvant: true, grise: readOnly, action: detacherLienSelection });
        if (faces.length > 0) {
          entrees.push({ id: "aligner-vue", libelle: t("planche.menu.aligner-vue"), separateurAvant: true, action: alignerVue });
          entrees.push({ id: "aligner-repere", libelle: t("planche.menu.aligner-axes"), grise: false, action: alignerAxes });
          entrees.push({ id: "inverser-faces", libelle: t("planche.menu.inverser-faces"), grise: readOnly, action: inverserSelection });
          entrees.push({ id: "orienter-faces", libelle: t("planche.menu.orienter-faces"), grise: readOnly, action: orienterSelection });
          entrees.push({ id: "texture-unique", libelle: t("planche.menu.texture-unique"), grise: true });
        }
        if (aretes.length > 0) {
          entrees.push({ id: adoucies ? "durcir" : "adoucir", libelle: t(adoucies ? "planche.menu.durcir" : "planche.menu.adoucir"), separateurAvant: true, grise: readOnly, action: () => adoucirSelection(!adoucies) });
          // Lot 6 : « Diviser » lance l'outil Diviser sur l'arête choisie (nombre de segments), comme SketchUp.
          entrees.push({ id: "diviser", libelle: t("planche.menu.diviser"), grise: readOnly, action: () => choisirOutil("diviser") });
          if (aretes.some((id) => c.aretes[id]?.courbe)) entrees.push({ id: "diviser-courbe", libelle: t("planche.menu.diviser-courbe"), grise: readOnly, action: () => executerObjetRef.current("diviser-courbe") });
        }
        if (occs.length > 0) {
          const composant = def?.genre === "composant";
          entrees.push({ id: "modifier", libelle: t(composant ? "planche.menu.modifier-composant" : "planche.menu.modifier-groupe"), separateurAvant: true, grise: !unObjet || verrouille, action: () => unObjet && ouvrirOccurrence(unObjet.id) });
          entrees.push({ id: "eclater", libelle: t("planche.menu.eclater"), grise: readOnly || verrouille, action: () => executerObjetRef.current("eclater") });
          entrees.push({ id: "renommer", libelle: t("planche.menu.renommer"), grise: readOnly || !unObjet, action: ouvrirRenommage });
          entrees.push({ id: "deplacer-vers", libelle: t("planche.menu.deplacer-vers"), grise: readOnly || verrouille || faces.length + aretes.length > 0, action: ouvrirDeplacer });
          entrees.push({ id: "rendre-unique", libelle: t("planche.menu.rendre-unique"), grise: readOnly || !def || nombreOccurrences(m, def.id) <= 1, action: () => executerObjetRef.current("rendre-unique") });
          entrees.push({ id: "coque", libelle: t("planche.menu.coque"), grise: readOnly || occs.length !== 2 || booleensEtatRef.current !== "ok", action: coqueSelection });
          entrees.push({ id: "adoucir-lisser", libelle: t("planche.menu.adoucir-lisser"), grise: readOnly, action: () => setPanneau("adoucir") });
          entrees.push({ id: "reinitialiser-echelle", libelle: t("planche.menu.reinitialiser-echelle"), grise: true });
          entrees.push({ id: "reinitialiser-inclinaison", libelle: t("planche.menu.reinitialiser-inclinaison"), grise: true });
          // Chantier Axes (AX-4) : « Changer les axes » ouvre l'édition d'origine et d'axes du composant (Maj + F4).
          entrees.push({ id: "origine-composant", libelle: t("planche.menu.changer-axes"), grise: readOnly, action: () => ouvrirOrigineRef.current() });
        }
        // Objets O-1 : Éclater reste visible, grisé, quand la sélection ne contient aucun objet (comme SketchUp).
        if (occs.length === 0) entrees.push({ id: "eclater", libelle: t("planche.menu.eclater"), separateurAvant: true, grise: true });
        // F22 Fabrication, lot 1 : clic droit sur un contour d'un gabarit de découpe → sa classe.
        const fab = el && !masqueesRef.current.has("commande:mettre-a-plat") ? contourFabrication(m, el, dans) : null;
        if (fab) {
          entrees.push({
            id: "classe-decoupe",
            libelle: t("planche.fabrication.menu.classe"),
            separateurAvant: true,
            grise: readOnly,
            sous: CLASSES_DECOUPE.map((k) => ({ id: `classe-decoupe-${k}`, libelle: t(`planche.fabrication.classe.${k}`), grise: fab.classe === k, action: () => choisirClasseRef.current(fab.definition, fab.cle, k) })),
          });
        }
        entrees.push({ id: "zoom-selection", libelle: t("planche.menu.zoom-selection"), separateurAvant: true, action: zoomSelection });
      }
      setMenu({ x, y, entrees });
    },
    [
      adoucirSelection,
      aireDe,
      alignerAxes,
      alignerVue,
      collerSelection,
      coqueSelection,
      choisirOutil,
      diviserCourbeSelection,
      creerGroupeVide,
      ouvrirRenommage,
      ouvrirDeplacer,
      eclaterSelection,
      detacherLienSelection,
      effacerSelection,
      etendre,
      grouperSelection,
      intersecterSelection,
      inverserSelection,
      masquerSelection,
      orienterSelection,
      ouvrirDialogueComposant,
      ouvrirOccurrence,
      rafraichir,
      readOnly,
      reafficher,
      rendreUniqueSelection,
      setMenu,
      setPanneau,
      setSelection,
      verrouillerSelection,
      zoomSelection,
    ],
  );
  const fermerMenu = useCallback(() => {
    setMenu(null);
    hoteRef.current?.focus({ preventScroll: true });
  }, [setMenu]);
  const menuRappel = useRef(ouvrirMenuContextuel);
  menuRappel.current = ouvrirMenuContextuel;

  /** Chantier Axes (AX-3) : capture du contexte de travail pour une scène, seulement si l'option est cochée. */
  const captureScene = (): { repere?: ReturnType<typeof captureDuContexte> } => {
    if (!etatUi.get().rappelerRepereScene) return {};
    const c = histContexteRef.current.courant;
    return { repere: captureDuContexte(c, repereDuContexte(c)) };
  };
  /**
   * Cas 2, lot 4 (n° 11, n° 108) : état de la vue mémorisé avec la scène (balises visibles, plans actifs, objets masqués,
   * style des faces) et date et heure du soleil de la vue.
   */
  const captureEtatL4 = (m: Modele): Pick<Scene, "etat" | "soleil"> => {
    const o = vueRef.current?.lireOptions();
    return { etat: capturerEtatScene(m, o?.modeFace), ...(o ? { soleil: { jour: o.jour, heure: o.heure, annee: o.annee } } : {}) };
  };
  /** Scènes (§6.8) : caméra enregistrée dans la Planche (annotation « v »), un pas chacune. */
  const ajouterScene = useCallback(
    () =>
      operer(t("planche.scenes.ajouter"), (m) => {
        const v = vueRef.current;
        if (!v) return null;
        const cam = v.etatCamera();
        const r = modifierAnnotations(m, (a, id) => {
          const i = id("v");
          a.scenes[i] = { id: i, nom: t("planche.scenes.nom", { numero: String(Object.keys(a.scenes).length + 1) }), position: cam.position, cible: cam.cible, champDeVision: cam.champDeVision, projection: cam.projection, ombres: vueRef.current?.lireOptions().ombres ?? false, ...captureScene(), ...captureEtatL4(m) };
          return i;
        });
        return { modele: r.modele, selection: [r.extra] };
      }),
    [operer],
  );
  const mettreAJourScene = useCallback(
    (id: string) =>
      operer(t("planche.scenes.mettre-a-jour"), (m) => {
        const v = vueRef.current;
        const s = m.annotations?.scenes?.[id];
        if (!v || !s) return null;
        const cam = v.etatCamera();
        // Chantier Axes (AX-3) : la capture de repère suit l'option ; décochée, la scène ne rappelle plus que la caméra.
        const { repere: _ancien, ...sansRepere } = s;
        return { modele: modifierAnnotations(m, (a) => void (a.scenes[id] = { ...sansRepere, position: cam.position, cible: cam.cible, champDeVision: cam.champDeVision, projection: cam.projection, ombres: v.lireOptions().ombres, ...captureScene(), ...captureEtatL4(m) })).modele };
      }),
    [operer],
  );
  const supprimerScene = useCallback((id: string) => operer(t("planche.scenes.supprimer"), (m) => ({ modele: modifierAnnotations(m, (a) => void delete a.scenes[id]).modele, selection: selectionRef.current.filter((x) => x !== id) })), [operer]);
  /** F14, lot 1 : opérations de la liste « Mes scènes » (un pas chacune) ; un refus du modèle s'affiche en message. */
  const resultatListe = (r: { ok: true; modele: Modele } | { ok: false; erreur: string } | null, m: Modele) => (r === null ? null : r.ok ? { modele: r.modele } : { modele: m, message: r.erreur });
  const actionsListeScenes: ActionsListeScenes = {
    appliquer: (sc) => appliquerScene(sc),
    renommer: (c: CibleListe, nom: string) => operer(t(c.genre === "scene" ? "planche.scenes.renommer" : "planche.scenes.dossier.renommer"), (m) => resultatListe(c.genre === "scene" ? renommerScene(m, c.id, nom) : renommerDossierScenes(m, c.id, nom), m)),
    dupliquer: (id) => operer(t("planche.scenes.dupliquer"), (m) => {
      const sc = m.annotations?.scenes?.[id];
      if (!sc) return null;
      const r = dupliquerScene(m, id, nomCopieScene(m, sc.nom));
      if (r.ok) window.setTimeout(() => setEditionScenes({ genre: "scene", id: r.id }), 0);
      return resultatListe(r, m);
    }),
    supprimer: (id) => {
      if (feuillesCitantScene(histRef.current.present.modele, id).length) setSuppressionScene(id);
      else supprimerScene(id);
    },
    creerDossier: () => operer(t("planche.scenes.dossier.nouveau"), (m) => {
      const r = creerDossierScenes(m, nomNouveauDossier(m, t("planche.scenes.dossier.nom-defaut")));
      if (r.ok) window.setTimeout(() => setEditionScenes({ genre: "dossier", id: r.id }), 0);
      return resultatListe(r, m);
    }),
    supprimerDossier: (id) => operer(t("planche.scenes.dossier.supprimer"), (m) => resultatListe(supprimerDossierScenes(m, id), m)),
    deplacer: (c, dossier, index) => operer(t("planche.scenes.deplacer"), (m) => resultatListe(deplacerDansListe(m, c, dossier, index), m)),
    decaler: (c, sens) => operer(t(sens < 0 ? "planche.scenes.monter" : "planche.scenes.descendre"), (m) => resultatListe(decalerDansListe(m, c, sens), m)),
  };
  const appliquerScene = useCallback(
    (s: Scene) => {
      const v = vueRef.current;
      if (!v) return;
      v.appliquerScene(s);
      v.poserEchellePoche(s.projection === "parallele" ? s.echelle : undefined);
      // Cas 2, lot 4 : échelle nominale (n° 43) en projection parallèle, soleil (n° 108), état mémorisé (n° 11).
      if (s.projection === "parallele" && s.echelle) v.poserEchelleNominale(s.echelle);
      const style = s.etat?.style as OptionsAffichage["modeFace"] | undefined;
      majOptions({ ...(s.ombres !== undefined ? { ombres: s.ombres } : {}), ...(s.soleil ? { jour: s.soleil.jour, heure: s.soleil.heure, ...(s.soleil.annee !== undefined ? { annee: s.soleil.annee } : {}) } : {}), ...(style ? { modeFace: style } : {}) });
      setSceneActive(s.id);
      if (s.etat) {
        const m0 = histRef.current.present.modele;
        const cle = (e: { balisesVisibles: readonly string[]; plansActifs: readonly string[]; masques: readonly string[] }) => JSON.stringify([[...e.balisesVisibles].sort(), [...e.plansActifs].sort(), [...e.masques].sort()]);
        const m1 = cle(capturerEtatScene(m0)) === cle(s.etat) ? m0 : appliquerEtatScene(m0, s.etat);
        if (m1 !== m0 && !readOnly) poserHistorique(enregistrer(histRef.current, m1, t("planche.scene.rappel", { nom: s.nom })));
      }
      // Chantier Axes (AX-3, AX14) : une scène qui capture un repère le rappelle ; sinon le contexte reste tel quel.
      if (s.repere) {
        const r = contexteDeScene(histContexteRef.current.courant, s.repere, histRef.current.present.modele);
        if (!r) setMessage(t("planche.scenes.repere-invalide"));
        else {
          changerContexte(r.contexte);
          if (r.perime) setMessage(t("planche.scenes.repere-perime"));
        }
      }
      setCamera({ projection: s.projection, champDeVision: s.champDeVision });
      setSelection([s.id]);
      rafraichir();
    },
    [majOptions, rafraichir, setSelection, changerContexte, readOnly, poserHistorique],
  );
  const vueStandard = useCallback((nom: VueStandard) => {
    vueRef.current?.vueStandard(nom);
    if (vueRef.current) setCamera({ projection: vueRef.current.projection, champDeVision: vueRef.current.champDeVision });
  }, []);
  const poserProjection = useCallback((p: "perspective" | "parallele") => {
    if (vueRef.current) vueRef.current.projection = p;
    setCamera((c) => ({ ...c, projection: p }));
  }, []);
  const poserChampDeVision = useCallback(
    (deg: number) => {
      if (vueRef.current) vueRef.current.champDeVision = deg;
      setCamera((c) => ({ ...c, champDeVision: deg }));
      rafraichir();
    },
    [rafraichir],
  );
  const poserPrecision = useCallback((d: number) => {
    setPrecision(d);
    try {
      window.localStorage.setItem(CLE_PRECISION, String(d));
    } catch {
      /* stockage indisponible : la préférence ne survit pas à la session */
    }
  }, []);
  const poserReglages = useCallback((r: ReglagesPlanche) => operer(t("planche.infomodele.enregistre"), (m) => ({ modele: modifierAnnotations(m, (a) => void (a.reglages = { ...r, ...(a.reglages?.emplacement && !r.emplacement ? { emplacement: a.reglages.emplacement } : {}), ...(a.reglages?.pointDeBase && !r.pointDeBase ? { pointDeBase: a.reglages.pointDeBase } : {}) })).modele, message: t("planche.infomodele.enregistre") })), [operer]);
  /** Cas 2, lot 1 : applique un style nommé à toutes les cotes du modèle (absent = chaque cote suit le style par défaut). */
  const appliquerStyleCotes = useCallback(
    (style: string | null) =>
      operer(t("planche.infomodele.style-cote.appliquer-court"), (m) => ({
        modele: modifierAnnotations(m, (a) => {
          for (const [id, c] of Object.entries(a.cotes)) {
            const { style: _s, ...reste } = c;
            a.cotes[id] = (style ? { ...reste, style } : reste) as Cote;
          }
        }).modele,
      })),
    [operer],
  );
  const actionsInfo = useMemo(
    () => ({
      renommerOccurrence: (id: string, nom: string) => operer(t("planche.info.nom"), (m) => ({ modele: renommerOccurrence(m, id, nom, o()).modele })),
      // (F16, lot 1) Classe IFC choisie (liste fermée) et type, posés sur la définition, en un pas ; refus : rien ne change.
      classerIfc: (id: string, classe: string, type: string) =>
        operer(t("planche.ifc.classer-objet-ifc"), (m) => {
          const r = classerObjetIfc(m, id, classe, type);
          return r.ok ? { modele: r.modele } : null;
        }),
      // (F16, lot 2) Propriétés IFC sur la définition, un pas par ajout ou retrait ; refus : rien ne change.
      proprieteIfc: (id: string, saisie: { jeu: string; nom: string; valeur: string; genre: GenreProprieteIfc }) =>
        operer(t("planche.bim.ajouter-propriete"), (m) => {
          const r = poserProprieteIfc(m, id, saisie);
          return r.ok ? { modele: r.modele } : null;
        }),
      retirerProprieteIfc: (id: string, jeu: string, nom: string) =>
        operer(t("planche.bim.retirer-propriete"), (m) => {
          const r = retirerProprieteIfc(m, id, jeu, nom);
          return r.ok ? { modele: r.modele } : null;
        }),
      modifierDefinition: (def: string, meta: MetadonneesDefinition & { nom?: string }) => operer(t("planche.composants.modifier"), (m) => ({ modele: modifierDefinition(m, def, meta).modele })),
      verrouiller: (id: string, verrou: boolean) => operer(t(verrou ? "planche.menu.verrouiller" : "planche.menu.deverrouiller"), (m) => ({ modele: verrouillerOccurrences(m, [id], verrou, o()).modele })),
      masquer: (ids: string[], masquee: boolean) => operer(t(masquee ? "planche.menu.masquer" : "planche.menu.afficher"), (m, dans) => {
        if (masquee) derniersMasques.current = { ids, dans };
        return { modele: masquerEntites(m, ids, o(), masquee).modele, ...(masquee ? { selection: [] as string[] } : {}) };
      }),
      materiauFace: (id: string, cote: "recto" | "verso", materiau: string | null) => operer(t("planche.info.materiau"), (m) => ({ modele: peindreFacesCote(m, [id], cote, materiau, o()).modele })),
      materiauObjet: (id: string, materiau: string | null) => operer(t("planche.info.materiau"), (m) => ({ modele: peindreOccurrences(m, [id], materiau, o()).modele })),
      balise: (id: string, balise: string | null) => operer(t("planche.info.balise"), (m) => ({ modele: baliserOccurrences(m, [id], balise, o()).modele })),
      niveau: (id: string, niveau: string | null) =>
        operer(t("planche.info.niveau"), (m) => {
          const r = rattacherAuNiveau(m, [id], niveau);
          return "erreur" in r ? null : { modele: r.modele };
        }),
      // Cas 4, suite C1, point 3 (D4-F5-073) : « Scinder… » ouvre le panneau Scinder le mur sur le mur affiché.
      murScinder: () => executerEditionMurRef.current("scinder-mur"),
      // Cas 4, suite C1, point 2 (D4-F5-123) : type d'un ou plusieurs murs remplacé, en un pas ; tout ou rien.
      murType: (murs: readonly string[], type: string) => {
        const m0 = histRef.current.present.modele;
        const r = remplacerTypeMurs(m0, murs, type);
        if (!r.ok) {
          setMessage(t(`planche.types-murs.erreur.${r.erreur}`));
          return false;
        }
        const nom = r.modele.annotations?.typesMurs?.[type]?.nom ?? "";
        operer(t("planche.types-murs.remplacer.operation"), () => ({ modele: r.modele, message: t("planche.types-murs.remplace", { nombre: String(murs.length), type: nom }) }));
        return true;
      },
      // Cas 4, lot C1, étape 7 (D4-F5-027) : couches d'un mur changées dans Info entité, reconstruit avec ses voisins.
      murCouches: (mur: string, texte: string) =>
        operer(t("planche.mur.couches.modifier"), (m) => {
          const couches = texte.trim() === "" ? null : lireCouches(texte);
          if (texte.trim() !== "" && couches === null) {
            setMessage(t("planche.mur.motif.couches"));
            return null;
          }
          const r = modifierCouchesMur(m, mur, couches);
          if (!r.ok) {
            setMessage(t(`planche.mur.erreur.${r.erreur}`));
            return null;
          }
          const occ = r.modele.annotations?.murs?.[mur]?.occurrence;
          return { modele: r.modele, ...(occ ? { selection: [occ] } : {}) };
        }),
      baie: (mur: string, baie: string, changement: Partial<SaisieBaie> | null) =>
        operer(t(changement ? "planche.baie.modifier" : "planche.baie.retirer.operation"), (m) => {
          // (C2, D4b) Le repère de menuiserie seul ne reperce rien : saisi, ou retiré s'il est vide.
          const r = changement && Object.keys(changement).length === 1 && "repere" in changement ? repererBaie(m, mur, baie, changement.repere ?? "") : changement ? modifierBaie(m, mur, baie, changement) : retirerBaie(m, mur, baie);
          if (!r.ok) {
            setMessage(t(`planche.baie.erreur.${r.erreur}`));
            return null;
          }
          const occ = r.modele.annotations?.murs?.[mur]?.occurrence;
          return { modele: r.modele, ...(occ ? { selection: [occ] } : {}) };
        }),
      // F08, lot 0 (maquette f08-lot0b) : cotes (mm), sens du fil, chants d'un panneau ; un pas d'historique par changement.
      panneau: (definition: string, changement: ChangementPanneauSaisi) =>
        operer(t("planche.panneau.modifier"), (m) => {
          const mm = (texte: string): number | null => {
            const v = lireNombreSaisi(texte);
            return v === null ? null : v / 1000;
          };
          let ch: ChangementPanneau;
          if (changement.genre === "cotes") {
            const v = mm(changement.valeur);
            if (v === null || v <= 0) {
              setMessage(t("planche.panneau.erreur.cotes"));
              return null;
            }
            ch = { genre: "cotes", [changement.cote]: v };
          } else if (changement.genre === "chant") {
            const texte = changement.epaisseur.trim();
            const v = texte === "" ? null : mm(texte);
            if (texte !== "" && (v === null || v <= 0)) {
              setMessage(t("planche.panneau.erreur.chant"));
              return null;
            }
            ch = { genre: "chant", cote: changement.cote, chant: v === null ? null : { epaisseur: v, ...(changement.matiere?.trim() ? { matiere: changement.matiere.trim() } : {}) } };
          } else ch = changement;
          const r = modifierPanneau(m, definition, ch);
          if (!r.ok) {
            setMessage(t(`planche.panneau.erreur.${r.erreur}` as CleMessage));
            return null;
          }
          return { modele: r.modele };
        }),
      // F08, lot 0 : épaisseur (mm) et source déclarées sur la matière d'un panneau ; vides, elles sont effacées.
      matierePanneau: (materiau: string, valeurs: { readonly epaisseur?: string; readonly source?: string }) =>
        operer(t("planche.panneau.matiere.modifier"), (m) => {
          let epaisseur: number | null | undefined;
          if (valeurs.epaisseur !== undefined) {
            const texte = valeurs.epaisseur.trim();
            const v = texte === "" ? null : lireNombreSaisi(texte);
            if (texte !== "" && (v === null || v <= 0)) {
              setMessage(t("planche.panneau.erreur.cotes"));
              return null;
            }
            epaisseur = v === null ? null : v / 1000;
          }
          const r = definirMatierePanneau(m, materiau, { ...(epaisseur !== undefined ? { epaisseur } : {}), ...(valeurs.source !== undefined ? { source: valeurs.source } : {}) });
          if (!r.ok) {
            setMessage(t(`planche.panneau.erreur.${r.erreur}` as CleMessage));
            return null;
          }
          return { modele: r.modele };
        }),
      // Cas 4, lot C1, étape 4a : épaisseur, usage ou trémie retirée d'une dalle, reconstruite en un pas.
      dalle: (dalle: string, changement: { readonly epaisseur?: string; readonly usage?: UsageDalle | null; readonly retirerTremie?: number }) =>
        operer(t(changement.retirerTremie !== undefined ? "planche.dalle.retirer-tremie.operation" : "planche.dalle.modifier"), (m) => {
          let r;
          if (changement.retirerTremie !== undefined) r = retirerTremie(m, dalle, changement.retirerTremie);
          else if (changement.epaisseur !== undefined) {
            const e = lireNombreSaisi(changement.epaisseur);
            if (e === null || e <= 0) {
              setMessage(t("planche.dalle.erreur.epaisseur"));
              return null;
            }
            r = modifierDalle(m, dalle, { epaisseur: e });
          } else if (changement.usage !== undefined) r = modifierDalle(m, dalle, { usage: changement.usage });
          else return null;
          if (!r.ok) {
            setMessage(t(`planche.dalle.erreur.${r.erreur}`));
            return null;
          }
          const occ = r.modele.annotations?.dalles?.[dalle]?.occurrence;
          return { modele: r.modele, ...(occ ? { selection: [occ] } : {}) };
        }),
      // F03, lot 0 : segments d'une courbe libre, retracée en un pas (face recréée si elle est fermée) ; refus motivés du modèle.
      segmentsCourbe: (courbe: string, texte: string) =>
        operer(t("planche.courbe-libre.segments"), (m) => {
          const n = /^\d+$/.test(texte) ? Number(texte) : Number.NaN;
          const r = resegmenterCourbe(m, courbe, n, o());
          const k = r.courbe ? contexteDe(r.modele, dansRef.current).courbes[r.courbe] : undefined;
          return { modele: r.modele, ...(k ? { selection: [...k.aretes] } : {}) };
        }),
      // Cas 4, lot C1, étape 4c : contremarches, largeur ou paillasse d'un escalier, modifié sous la même occurrence en un pas ; trémie percée sur accord.
      escalier: (escalier: string, changement: { readonly largeur?: string; readonly contremarches?: string; readonly paillasse?: string; readonly percer?: true; readonly signatureAttendue?: string }) =>
        operer(t(changement.percer ? "planche.escalier.percer.operation" : "planche.escalier.modifier"), (m, dans) => {
          const e = m.annotations?.escaliers?.[escalier];
          if (!e) return null;
          if (changement.percer) {
            // Un escalier modifié à la main (déplacé, tourné…) n'est plus à la place de son annotation : pas de trémie.
            if (!escalierIntact(m, e)) {
              setMessage(t("planche.escalier.erreur.construction"));
              return null;
            }
            const d = dalleDArrivee(m, e);
            if (!d) return null;
            const z = d.contour[0]?.z ?? 0;
            const r = modifierDalle(m, d.id, { tremies: [...d.tremies, empreinteEscalier(e, z)] });
            if (!r.ok) {
              setMessage(t(`planche.dalle.erreur.${r.erreur}`));
              return null;
            }
            return { modele: r.modele, selection: [e.occurrence] };
          }
          if (dans !== undefined || selectionRef.current.length !== 1 || selectionRef.current[0] !== e.occurrence || changement.signatureAttendue !== e.signature) return null;
          const lire = (v: string | undefined) => (v === undefined ? undefined : lireNombreSaisi(v));
          const largeur = lire(changement.largeur);
          const contremarches = lire(changement.contremarches);
          const paillasse = lire(changement.paillasse);
          if (largeur === null || paillasse === null || contremarches === null) {
            setMessage(t(`planche.escalier.erreur.${largeur === null ? "largeur" : paillasse === null ? "paillasse" : "contremarches"}`));
            return null;
          }
          const r = modifierEscalier(m, escalier, { ...(largeur !== undefined ? { largeur } : {}), ...(contremarches !== undefined ? { contremarches } : {}), ...(paillasse !== undefined ? { paillasse } : {}) }, changement.signatureAttendue);
          if (!r.ok) {
            setMessage(t(`planche.escalier.erreur.${r.erreur}`));
            return null;
          }
          const occ = r.modele.annotations?.escaliers?.[escalier]?.occurrence;
          return { modele: r.modele, ...(occ ? { selection: [occ] } : {}) };
        }),
      // Cas 4, lot C1, étape 4b : type, pente ou épaisseur d'une toiture, reconstruite en un pas.
      toiture: (toiture: string, changement: { readonly type?: TypeToiture; readonly pente?: string; readonly epaisseur?: string }) =>
        operer(t("planche.toiture.modifier"), (m) => {
          const lire = (v: string | undefined) => (v === undefined ? undefined : lireNombreSaisi(v));
          const pente = lire(changement.pente);
          const epaisseur = lire(changement.epaisseur);
          if (pente === null) {
            setMessage(t("planche.toiture.erreur.pente"));
            return null;
          }
          if (epaisseur === null) {
            setMessage(t("planche.toiture.erreur.epaisseur"));
            return null;
          }
          const actuelle = m.annotations?.toitures?.[toiture];
          // Une toiture plate passée en pente reprend la pente de la barre d'options.
          const penteType = changement.type && changement.type !== "plate" && actuelle?.pente === null ? penteBarreToitureRef.current : undefined;
          const r = modifierToiture(m, toiture, {
            ...(changement.type ? { type: changement.type } : {}),
            ...(changement.type === "plate" ? { pente: null } : pente !== undefined ? { pente } : penteType !== undefined ? { pente: penteType } : {}),
            ...(epaisseur !== undefined ? { epaisseur } : {}),
          });
          if (!r.ok) {
            setMessage(t(`planche.toiture.erreur.${r.erreur}`));
            return null;
          }
          const occ = r.modele.annotations?.toitures?.[toiture]?.occurrence;
          return { modele: r.modele, ...(occ ? { selection: [occ] } : {}) };
        }),
      // (C2, D4b) Nom de file de trame d'un guide ; style des textes et cotes choisis, en un pas.
      nommerGuide: (id: string, nom: string) =>
        operer(t("planche.info.file.operation"), (m) => {
          const r = nommerGuide(m, id, nom);
          if (!r.ok) {
            setMessage(t(`planche.guide.erreur.${r.erreur}`));
            return null;
          }
          return { modele: r.modele };
        }),
      styliserTextes: (ids: readonly string[], c: ChangementStyle) =>
        operer(t("planche.info.style-texte.operation"), (m) => {
          const r = styliserTextes(m, ids, c);
          return r.ok ? { modele: r.modele } : null;
        }),
      renommerPlan: (id: string, nom: string) => operer(t("planche.info.nom"), () => ({ modele: modifierPlanDeCoupe(contexte(), id, { nom }).modele ?? histRef.current.present.modele })),
      // Cas 2, lot 1 : texte forcé, style, direction, plage gardée d'une cote ; cote pilotante ; cotes orphelines.
      modifierCote: (id: string, patch: { texteForce?: string | null; style?: string | null; direction?: DirectionCote; plage?: { min?: number; max?: number } | null }) =>
        operer(t("planche.info.cote"), (m) => ({
          modele: modifierAnnotations(m, (a) => {
            const c = a.cotes[id];
            if (!c) return;
            const n: Record<string, unknown> = { ...c };
            for (const [k, v] of Object.entries(patch)) {
              if (v === null || v === undefined || (k === "direction" && v === "alignee")) delete n[k];
              else n[k] = v;
            }
            if (c.genre !== "lineaire") {
              delete n.direction;
              delete n.plage;
            }
            a.cotes[id] = n as unknown as Cote;
          }).modele,
        })),
      piloterCote: (id: string, valeur: number) => operer(t("planche.cote.pilote"), (m) => ({ modele: piloterCote(m, id, valeur).modele })),
      // Cas 2, lot 2 : longueur d'une arête, coordonnées d'un sommet (racine), objet ou balise exclu de l'accrochage.
      longueurArete: (id: string, longueur: number) => operer(t("planche.info.longueur"), (m) => ({ modele: changerLongueurArete(m, id, longueur).modele })),
      placerSommet: (id: string, position: Vec3) => operer(t("planche.arete.sommets"), (m) => ({ modele: placerSommet(m, id, position).modele })),
      exclureAccrochage: (id: string, exclu: boolean) => operer(t("planche.accrochage.titre"), (m) => ({ modele: exclureDeLAccrochage(m, [id], exclu, o()).modele })),
      exclureBalise: (id: string, exclue: boolean) =>
        operer(t("planche.accrochage.titre"), (m) => ({
          modele: modifierAnnotations(m, (a) => {
            const b = a.balises[id];
            if (!b) return;
            const { horsAccrochage: _h, ...reste } = b;
            a.balises[id] = exclue ? { ...reste, horsAccrochage: true } : reste;
          }).modele,
        })),
      selectionnerCotes: (ids: readonly string[]) => setSelection(ids),
    }),
    [contexte, o, operer, setSelection],
  );

  // Cas 2, lot 1 : une opération qui sort une cote de sa plage gardée est signalée, jamais corrigée.
  const modelePrecedentPlage = useRef<Modele | null>(null);
  useEffect(() => {
    const avant = modelePrecedentPlage.current;
    const apres = hist.present.modele;
    modelePrecedentPlage.current = apres;
    if (!avant || avant === apres) return;
    const hors = nouvellesSortiesDePlage(avant, apres);
    if (hors.length > 0) setMessage(t("planche.cote.sortie-plage", { nombre: String(hors.length) }));
  }, [hist.present.modele]);

  /** Fin de la saisie d'un texte (Entrée, bouton, clic dans le dessin) : le texte tapé remplace la proposition, zone fermée. */
  const validerEdition = useCallback(() => {
    const texte = editionRef.current?.value;
    setEdition(null);
    if (texte !== undefined) envoyer({ genre: "saisie", texte });
    hoteRef.current?.focus({ preventScroll: true });
  }, [envoyer]);
  validerEditionRef.current = validerEdition;

  const envoyerTouche = useCallback(
    (touche: Touche, etat: "enfoncee" | "relachee") => {
      if (etat === "enfoncee") touchesTenues.current.add(touche);
      else touchesTenues.current.delete(touche);
      envoyer({ genre: "touche", touche, etat });
    },
    [envoyer],
  );

  /**
   * Échap (décision P-5, comportement relevé C23) : annule l'opération en cours et GARDE l'outil ; sans opération en
   * cours, un outil de dessin ou de modification reste actif, Sélection vide la sélection, et seuls les outils de caméra
   * (Orbite, Panoramique, Zoom) rendent l'outil précédent. D-156 reste inchangé pour Plan / 3D.
   */
  const echap = useCallback(() => {
    frappeRef.current = consommerFrappe(frappeRef.current);
    if (grilleRef.current) {
      setGrille(false);
      return;
    }
    setTexte(null);
    if (edition) {
      // Échap pendant la saisie d'un texte : le texte proposé reste (§4.26).
      setEdition(null);
      envoyer({ genre: "echap" });
      hoteRef.current?.focus({ preventScroll: true });
      return;
    }
    const m = machineParId(outilRef.current);
    let enCours = false;
    if (m) {
      const avant = JSON.stringify(etatMachineRef.current);
      const dansAvant = dansRef.current;
      const change = envoyer({ genre: "echap" });
      // « En cours » : l'état de l'outil a changé, ou l'on sort d'un groupe ; une sélection vidée ne compte pas.
      enCours = change && (JSON.stringify(etatMachineRef.current) !== avant || dansRef.current !== dansAvant);
    }
    if (enCours) return;
    // Lot C1, étape 1a : sans opération en cours, Échap dans le dessin ferme le sélecteur d'étage et rend tous les étages.
    if (fermerSelecteurEtageRef.current?.()) return;
    if (estOutilCamera(outilRef.current)) {
      retourOutil();
      return;
    }
    // Texte 3D : Échap sur la boîte de dialogue rend l'outil précédent (CA-T3D-3).
    if (outilRef.current === "texte-3d" && (etatMachineRef.current as EtatTexte3D | null)?.boite) {
      retourOutil();
      return;
    }
    // Outil de dessin, de modification ou Sélection : l'outil reste actif ; la sélection est vidée.
    setSelection([]);
    rafraichir();
  }, [edition, envoyer, rafraichir, retourOutil, setSelection, setTexte]);

  /** Entrée : valide la saisie du champ Mesures (ou transmet Entrée à l'outil quand le champ est vide). */
  const valider = useCallback(() => {
    // Une saisie déjà validée n'est pas renvoyée : Entrée seule va à l'outil (confirmation du Mètre, fin de chaîne).
    const saisie = texteRef.current?.statut === "frappe" ? texteRef.current.texte.trim() : "";
    if (attenteNomJalonRef.current) {
      if (!saisie) return setMessage(t("planche.version.jalon-taper-nom"));
      setAttenteNomJalon(false);
      setTexte(null);
      poserUnJalonRef.current(saisie);
      return;
    }
    if (attenteNomExtraitRef.current) {
      if (!saisie) return setMessage(t("planche.references.planche.extraire.taper-nom"));
      setAttenteNomExtrait(false);
      setTexte(null);
      void extraireRef.current(saisie);
      return;
    }
    if (validerFabRef.current(saisie)) return;
    if (!saisie) {
      envoyerTouche("Entree", "enfoncee");
      envoyerTouche("Entree", "relachee");
      return;
    }
    if (outilRef.current === "positionner-camera" || outilRef.current === "regarder-autour" || outilRef.current === "marcher") {
      const r = analyserSaisie(saisie, { attendu: "longueur", separateurDecimal: SEPARATEUR_DECIMAL });
      if (r.genre === "longueur" && r.valeur > 0) {
        setHauteurOeil(r.valeur);
        setMessage(t("planche.camera.hauteur", { valeur: virgule(r.valeur) }));
        setTexte({ texte: saisie, statut: "valide" });
        rafraichir();
      } else setMessage(r.genre === "erreur" ? r.message : t("planche.saisie.refusee", { texte: saisie }));
      return;
    }
    if (outilRef.current === "zoom") {
      const r = analyserSaisie(saisie, { attendu: "champ-vision", separateurDecimal: SEPARATEUR_DECIMAL });
      if (r.genre === "champ-vision" && vueRef.current) {
        vueRef.current.champDeVision = r.degres;
        setMessage(t("planche.camera.fov", { valeur: virgule(vueRef.current.champDeVision) }));
        setTexte({ texte: saisie, statut: "valide" });
        rafraichir();
      } else setMessage(r.genre === "erreur" ? r.message : t("planche.saisie.refusee", { texte: saisie }));
      return;
    }
    const m = machineParId(outilRef.current);
    if (!m || !vue.mesures) {
      setMessage(t("planche.saisie.inactive"));
      return;
    }
    envoyer({ genre: "saisie", texte: saisie });
    setTexte({ texte: saisie, statut: "valide" });
  }, [envoyer, envoyerTouche, rafraichir, setHauteurOeil, setTexte, setAttenteNomJalon, vue.mesures]);
  const validerRef = useRef(valider);
  validerRef.current = valider;

  // --- Hauteur réelle du pied (barre de modificateurs + barre d'état) : la barre d'outils et les panneaux s'arrêtent au-dessus,
  // sans jamais passer sous lui ni le recouvrir (téléphone : la barre d'état tient sur plusieurs lignes).
  useEffect(() => {
    const racine = racineRef.current;
    const pied = piedRef.current;
    if (!racine || !pied) return;
    const volet = voletRef.current;
    const mesurer = () => {
      racine.style.setProperty("--pied-h", `${Math.ceil(pied.getBoundingClientRect().height)}px`);
      // Téléphone : le volet entier (outils + pied) ; au bureau il n'a pas de boîte (`display: contents`) → 0.
      racine.style.setProperty("--volet-h", `${Math.ceil(volet?.getBoundingClientRect().height ?? 0)}px`);
    };
    mesurer();
    if (typeof ResizeObserver === "undefined") return;
    const o = new ResizeObserver(mesurer);
    o.observe(pied);
    if (volet) o.observe(volet);
    return () => o.disconnect();
  }, []);

  useEffect(() => {
    // Largeur de la fenêtre qui porte la Planche (page, ou fenêtre détachée redimensionnée) : barre d'actions du bandeau
    // ou barre flottante selon ELLE, jamais selon la page restée derrière.
    const hote = racineRef.current?.ownerDocument.defaultView ?? window;
    const mq = hote.matchMedia("(max-width: 760px)");
    // En passant au format téléphone (rotation, fenêtre rétrécie), la colonne se replie aussi en icônes.
    const maj = () => {
      setEtroit(mq.matches);
      if (mq.matches) setColonneRepliee(true);
    };
    if (mq.matches !== etroitRef.current) maj();
    mq.addEventListener("change", maj);
    return () => {
      mq.removeEventListener("change", maj);
    };
  }, [detache]);

  // --- Vue three.js : créée une fois, détruite au démontage.
  useEffect(() => {
    const hote = hoteRef.current;
    if (!hote) return;
    let v: VuePlanche;
    try {
      v = new VuePlanche(hote, {
        evenement: (ev) => {
          const capture = captureEscalierRef.current;
          if (capture) {
            if (!capture.courant()) capture.finir(null);
            else {
              const avance = avancerCaptureEscalier(capture.etat, ev, capture.z);
              capture.etat = avance.etat;
              if (avance.points) capture.finir(avance.points);
            }
            return; // Aucun appui, survol, relâchement ni clic de capture n'atteint l'outil actif.
          }
          if (ev.genre === "survol" && texteRef.current?.statut === "valide") setTexte(null);
          // Saisie de texte ouverte (§4.31) : un clic dans le dessin valide le texte tapé et ferme la zone ; ce clic ne va pas
          // à l'outil (il « termine », il ne commence pas une autre annotation).
          if (editionRef.current && (ev.genre === "clic" || ev.genre === "appui")) {
            if (ev.genre === "clic") validerEditionRef.current();
            return;
          }
          if (choisirPointNuageRef.current(ev)) return;
          if (choisirCoupeRef.current(ev)) return;
          envoyer(ev);
        },
        // La capture a son propre clic de dessin ; elle ne change pas l'identité de l'outil choisi.
        outilCamera: () => (!captureEscalierRef.current && estOutilCamera(outilRef.current) ? (outilRef.current as OutilCamera) : null),
        loupe: () => outilRef.current === "cotation" || outilRef.current === "texte" || outilRef.current === "courbe-bezier" || outilRef.current === "courbe-points" || outilRef.current === "modifier-courbe",
        navigation: () => navigationRef.current,
        tactile: () => setTactile(true),
        // Outils de caméra temporaires (§4.34) : Zoom fenêtre rend l'outil précédent, Positionner la caméra enchaîne
        // sur Regarder autour (l'outil précédent reste celui d'avant Positionner).
        finOutilCamera: (id) => {
          if (id === "positionner-camera") demandeOutilRef.current("regarder-autour", { garderPrecedent: true });
          else retourOutilRef.current();
        },
        hauteurOeil: () => hauteurOeilRef.current,
        menuContextuel: (p, rayon, tolerance) => menuRappel.current(p, rayon, tolerance),
        dans: () => dansRef.current,
        isolement: () => isolementRef.current,
        etage: () => etageRef.current,
        coupeEtage: () => (etageRef.current ? coupeDeLEtage(histRef.current.present.modele, etageRef.current) : null),
        propresVariante: () => {
          const m = histRef.current.present.modele;
          return varianteActive(m)?.propres.filter((id) => m.racine.occurrences[id]) ?? [];
        },
        chemin: () => cheminRef.current,
        boiteNuage: (b) => boiteNuageRef.current(b),
      });
    } catch {
      setWebgl("indisponible");
      return;
    }
    vueRef.current = v;
    v.poserRepereTravail(histContexteRef.current.courant.repere);
    v.poserTriade(etatUi.get().triade, t("planche.reperes.triade", { repere: t(etatUi.get().triade.represente === "modele" ? "planche.reperes.affichage.represente.modele" : "planche.reperes.affichage.represente.travail") }));
    v.majModele(histRef.current.present.modele);
    rafraichir();
    fenetreRecette().fadiPlanche = {
      modele: () => histRef.current.present.modele,
      outil: () => outilRef.current,
      etatOutil: () => etatMachineRef.current,
      selection: () => selectionRef.current,
      pas: () => histRef.current.passe.length,
      versEcran: (p) => vueRef.current?.versEcran(p) ?? null,
      empriseTerrain: () => vueRef.current?.empriseTerrainAffichee() ?? null,
      /** (Cas 4, lot C4, étape 7f) Coins de la boîte du nuage à l'écran (px), panneau ouvert. */
      poigneesNuage: () => vueRef.current?.poigneesNuageEcran() ?? null,
      materiau: () => materiauRef.current,
      balise: () => baliseRef.current,
      // Cas 2, lot 4 : échelle nominale rendue et plans de rognage de la vue (recette).
      echelleRendue: () => vueRef.current?.echelleRendue() ?? null,
      plansRognage: () => vueRef.current?.plansRognage() ?? 0,
      coupeEtage: () => (etageRef.current ? (coupeDeLEtage(histRef.current.present.modele, etageRef.current)?.origine.z ?? null) : null),
      hauteurOeil: () => hauteurOeilRef.current,
      booleens: () => (booleensRef.current ? "ok" : booleensEtatRef.current),
      emprise: () => vueRef.current?.emprise() ?? null,
      camera: () => vueRef.current?.etatCamera() ?? { position: { x: 0, y: 0, z: 0 }, champDeVision: 35 },
      dans: () => dansRef.current,
      panneau: () => panneauRef.current,
      options: () => vueRef.current?.lireOptions() ?? OPTIONS_AFFICHAGE_DEFAUT,
      menu: () => menuRef.current?.entrees.map((e) => e.id) ?? null,
      pressePapiers: () => pressePapiers.current?.ids.length ?? 0,
      facesRendues: () => vueRef.current?.facesRendues() ?? 0,
      aretesParStatut: () => vueRef.current?.aretesParStatut() ?? {},
      contexteTravail: () => ({ contexte: histContexteRef.current.courant, precedents: histContexteRef.current.precedents.length }),
      // Cas 2, lot 7 : traits de différence surlignés et consultation en cours (recette).
      differences: () => vueRef.current?.differencesAffichees() ?? null,
      propositionsMurs: () => vueRef.current?.propositionsMursAffichees() ?? null,
      apercuEscalier: () => vueRef.current?.apercuEscalierAffiche() ?? 0,
      apercuConge: () => vueRef.current?.apercuCongeAffiche() ?? null,
      defautsSolide: () => vueRef.current?.defautsSolideAffiches() ?? null,
      consultation: () => (consultationRef.current ? (consultationRef.current.jalon?.id ?? "courante") : null),
      choisir: (ids) => {
        setSelection(ids);
        rafraichir();
      },
      projectionRendue: () => vueRef.current?.cameraRendueType() ?? null,
      modeleAffiche: () => vueRef.current?.modeleAffiche() ?? null,
      participants: () => vueRef.current?.participantsAffiches() ?? { curseurs: [], traces: 0 },
      reperesPanneau: () => vueRef.current?.reperesPanneauAffiches() ?? { fil: false, chants: [] },
      derniereOperation: () => histRef.current.present.operation,
    };
    return () => {
      v.detruire();
      vueRef.current = null;
      delete fenetreRecette().fadiPlanche;
    };
  }, [envoyer, rafraichir, setTexte]);
  // Cas 2, lot 1 : format des cotes dans la vue (précision de l'Info modèle, séparateur décimal de la Planche), déclaré après la
  // création de la vue pour que la précision enregistrée s'applique dès l'ouverture.
  useEffect(() => {
    vueRef.current?.majFormatCotes(precision, SEPARATEUR_DECIMAL);
    rafraichir();
  }, [precision, rafraichir, envoyer, setTexte]);

  // --- Brouillon propre à Sandbox : lu à l'ouverture (s'il n'y a encore rien de dessiné), enregistré après chaque pas.
  useEffect(() => {
    let annule = false;
    setBrouillonCharge(false);
    void (async () => {
      try {
        const idx = await chargerIndex();
        if (annule) return;
        indexRef.current = idx;
        setIndexPlanches(idx);
        const m = await chargerBrouillon(idx.courante);
        const journal = await chargerJournal(idx.courante);
        if (annule) return;
        journalRef.current = journal;
        if (remplacerRef.current) {
          // Changement de Planche : le dessin, l'historique, la sélection et l'objet ouvert sont ceux de la nouvelle Planche.
          remplacerRef.current = false;
          poserDans(undefined, undefined, { restaurer: true });
          setSelection([]);
          consultationRef.current = null;
          setConsultation(null);
          poserHistorique(historiqueInitial(m ?? modeleVide()), { envoyer: false });
          poserDans(undefined, undefined, { restaurer: true });
          // Cas 2, lot 7 (n° 73) : brouillon appliqué à l'original, en un seul pas d'historique (annulable).
          const applique = appliquerApresRef.current;
          appliquerApresRef.current = null;
          if (applique) poserHistorique(enregistrer(histRef.current, applique, t("planche.brouillon.operation"), false));
        } else if (m && !consultationRef.current && histRef.current.passe.length === 0 && histRef.current.futur.length === 0) {
          poserHistorique(historiqueInitial(m), { envoyer: false });
          poserDans(undefined, undefined, { restaurer: true });
        }
        // Contexte de travail de cette Planche : celui de ce navigateur, sinon l'ancien repère du document (AX-D4).
        poserContextes(historiqueContextes(contexteMemorise(idx.courante) ?? contexteDepuisDocument(histRef.current.present.modele.annotations?.repere)));
        setBrouillonCharge(true);
        setDessinCharge((n) => n + 1);
        rafraichir();
      } catch {
        if (!annule) setEtatSauvegarde("erreur");
      }
    })();
    return () => {
      annule = true;
    };
  }, [poserHistorique, rafraichir, essaiLecture, chargeId, poserDans, setSelection, poserContextes]);
  useEffect(() => {
    if (!brouillonCharge || readOnly) return;
    const ticket = sauvegarde.modifier();
    const minuterie = window.setTimeout(() => void sauvegarde.sauver(hist.present.modele, ticket), 300);
    return () => { window.clearTimeout(minuterie); sauvegarde.invalider(); };
  }, [hist.present.modele, readOnly, brouillonCharge, sauvegarde, essaiSauvegarde]);
  useEffect(() => {
    if (readOnly || etatSauvegarde === "enregistre" || etatSauvegarde === "chargement") return;
    const prevenir = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", prevenir);
    return () => window.removeEventListener("beforeunload", prevenir);
  }, [etatSauvegarde, readOnly]);
  // Lot 7 : première ouverture après la mise en service, puis chaque ouverture — les Planches de ce navigateur jamais
  // envoyées, ou modifiées ici depuis leur dernier envoi accepté (hors ligne), partent sur le serveur ; la courante part
  // avec son propre enregistrement. Un même dessin renvoyé ne change pas la version du serveur.
  const premiereSynchro = useRef(false);
  useEffect(() => {
    if (!brouillonCharge || readOnly || premiereSynchro.current) return;
    premiereSynchro.current = true;
    void (async () => {
      const suivi = await lireSuivi();
      for (const p of indexRef.current.planches) {
        if (p.id === indexRef.current.courante) continue;
        const envoi = suivi.envois[p.id];
        if ((suivi.versions[p.id] ?? 0) > 0 && envoi !== undefined && envoi >= p.modifieA) continue;
        const m = await chargerBrouillon(p.id).catch(() => null);
        if (m) void synchro.enregistre(p.id, nomAffiche(p).slice(0, BORNES_PLANCHE_SERVEUR.nom), m);
      }
    })();
  }, [brouillonCharge, readOnly, synchro]);
  // Hors ligne : l'envoi reprend au retour de la connexion, et toutes les 30 s tant qu'il est en attente (serveur injoignable).
  const enAttenteServeur = Object.values(etatsServeur).some((e) => e.genre === "attente");
  useEffect(() => {
    const reprendre = () => void synchro.reprendre();
    window.addEventListener("online", reprendre);
    const minuterie = enAttenteServeur ? window.setInterval(reprendre, 30_000) : undefined;
    return () => { window.removeEventListener("online", reprendre); if (minuterie !== undefined) window.clearInterval(minuterie); };
  }, [synchro, enAttenteServeur]);
  // Dialogue de conflit : les trois choix de la maquette validée. Rien n'est perdu ; la version du serveur est relue avant.
  const [conflitOccupe, setConflitOccupe] = useState(false);
  const [conflitEchec, setConflitEchec] = useState(false);
  const resoudreConflit = async (choix: "deux" | "mienne" | "serveur") => {
    const id = indexRef.current.courante;
    const e = etatsServeur[id];
    if (e?.genre !== "conflit" || !e.serveur) return;
    setConflitOccupe(true);
    setConflitEchec(false);
    try {
      if (choix === "mienne") {
        await synchro.resoudre(id, { genre: "garderLaMienne", version: e.serveur.version });
        return;
      }
      const s = await lirePlancheServeur(id);
      if (!s) return void setConflitEchec(true);
      sauvegarde.invalider();
      let idx = indexRef.current;
      if (choix === "deux") {
        // La vôtre devient une Planche de ce navigateur (nouvel identifiant, envoyée comme nouvelle) ; celle du serveur s'ouvre.
        const info = plancheDe(idx, id);
        const maintenant = new Date().toISOString();
        const copie = { id: nouvelId(idx), nom: nomCopieNavigateur(nomAffiche(info)).slice(0, BORNES_PLANCHE_SERVEUR.nom), altitudeRef: info.altitudeRef, creeA: maintenant, modifieA: maintenant };
        const local = consultationRef.current?.retour?.present.modele ?? histRef.current.present.modele;
        idx = avecCourante(avecNouvelle(idx, copie), id);
        await enregistrerBrouillon(local, copie.id);
        await enregistrerJournal(copie.id, journalRef.current).catch(() => undefined);
        void synchro.enregistre(copie.id, copie.nom, local);
      }
      await enregistrerBrouillon(s.modele, id);
      await synchro.resoudre(id, { genre: "adopter", version: s.version });
      // F19, lot 1 : la version adoptée est connue telle quelle (une version plus récente pourra ensuite être prise).
      const empreinte = await empreinteDessin(s.modele, s.nom);
      await ecrireSuivi((x) => ({ ...x, empreintes: { ...(x.empreintes ?? {}), [id]: empreinte } }));
      setEtatsServeur((x) => ({ ...x, [id]: { genre: "enregistre", version: s.version, modifieLe: s.modifieLe } }));
      idx = avecInfo(idx, id, { nom: s.nom, modifieA: new Date().toISOString() });
      indexRef.current = idx;
      setIndexPlanches(idx);
      await enregistrerIndex(idx);
      // La version du serveur s'ouvre : dessin et historique remplacés (comme un changement de Planche).
      remplacerRef.current = true;
      setChargeId((n) => n + 1);
    } catch (err) {
      if (err instanceof RangeError) setMessage(t("planche.sb.max", { n: String(BORNES_PLANCHE_SERVEUR.planches) }));
      else setConflitEchec(true);
    } finally {
      setConflitOccupe(false);
    }
  };
  /** (F19, lot 1) Dernière liste réunie lue pour « Ouvrir une Planche » (versions plus récentes sur le serveur). */
  const listeCompteRef = useRef<ListePlanches | null>(null);
  const actionsMenu = useMemo<ActionsMenuPlanche>(() => {
    const courante = () => plancheDe(indexRef.current);
    const poserIndex = async (idx: IndexPlanches) => {
      indexRef.current = idx;
      setIndexPlanches(idx);
      await enregistrerIndex(idx);
    };
    const motif = (e: unknown) => (e instanceof Error ? e.message : String(e));
    const echec = (e: unknown) => setMessage(t("planche.sb.echec", { motif: motif(e) }));
    const nomFichier = () => (nomAffiche(courante()).replace(/[^\p{L}\p{N}_.-]+/gu, "_").replace(/^_+|_+$/g, "") || "planche");
    /** Cas 2, lot 6 : le fichier importé et son rapport sont archivés tels quels en base (D-GD-29). */
    /** Fichier importé rangé tel quel en base (octets d'origine pour un STL, binaire ou ASCII), puis son rapport. */
    const archiverEchange = async (nom: string, contenu: string | Uint8Array, rapport: RapportEchange) => {
      const a = typeof contenu === "string" ? await archiverFichierExtension("planche-echange", { nom, texte: contenu }) : await archiverFichierExtension("planche-echange", { nom, texte: "" }, contenu);
      const b = a.ok ? await archiverFichierExtension("planche-echange", { nom: `${nom}.rapport.txt`, texte: texteRapport(rapport) }) : a;
      if (a.ok && b.ok) setArchiveImport(t("planche.echange.archive.ok", { empreinte: empreinteCourte(a.archive.empreinte) }));
      else setArchiveImport(t("planche.echange.archive.refus", { motif: t(`planche.pieces.motif.${(!a.ok ? a : b as { motif: string }).motif}` as "planche.pieces.motif.reseau") }));
    };
    /** Écrit la Planche courante sans attendre l'enregistrement automatique. */
    const ecrireCourante = async () => {
      sauvegarde.invalider();
      const id = indexRef.current.courante;
      // Consultation d'un jalon : c'est l'état courant mis de côté qui est écrit, jamais le jalon affiché.
      const modele = consultationRef.current?.retour?.present.modele ?? histRef.current.present.modele;
      await enregistrerBrouillon(modele, id);
      envoyerServeurRef.current(id, modele);
      await enregistrerJournal(id, journalRef.current).catch(() => undefined);
      await poserIndex(avecInfo(indexRef.current, id, { modifieA: new Date().toISOString() }));
    };
    const noter = (description: string) => {
      journalRef.current = ajouterEntree(journalRef.current, { a: new Date().toISOString(), auteur: t("planche.sb.auteur"), description });
    };
    /** Ouvre la Planche `idx.courante` : l'ancienne a déjà été écrite, le dessin est relu. */
    const basculerVers = async (idx: IndexPlanches) => {
      sauvegarde.invalider();
      remplacerRef.current = true;
      await poserIndex(idx);
      setChargeId((n) => n + 1);
    };
    /** (F19, lot 1) La version `s` du serveur devient la version connue de `id`, écrite ici avec son empreinte. */
    const adopterServeur = async (id: string, s: { readonly nom: string; readonly version: number; readonly modifieLe: string; readonly modele: Modele }) => {
      await enregistrerBrouillon(s.modele, id);
      await synchro.resoudre(id, { genre: "adopter", version: s.version });
      const e = await empreinteDessin(s.modele, s.nom);
      await ecrireSuivi((x) => ({ ...x, empreintes: { ...(x.empreintes ?? {}), [id]: e } }));
      setEtatsServeur((x) => ({ ...x, [id]: { genre: "enregistre", version: s.version, modifieLe: s.modifieLe } }));
    };
    const quand = (iso: string) => dateHeureServeur(iso) ?? { date: "—", heure: "—" };
    return {
      ouvrir: async (id) => {
        try {
          // F19, lot 1 : le serveur a une version plus récente (enregistrée ailleurs) : prise si rien n'a changé ici,
          // sinon le conflit déjà validé s'ouvre. Rien n'est remplacé en silence. Vaut aussi pour la Planche déjà
          // ouverte (revue Codex de #630) : son dessin à l'écran est d'abord écrit, puis comparé.
          const plusRecente = listeCompteRef.current?.locales.some((p) => p.info.id === id && p.plusRecente !== null) ?? false;
          const dejaOuverte = id === indexRef.current.courante;
          if (dejaOuverte && !plusRecente) return;
          await ecrireCourante();
          if (plusRecente) {
            const [s, local, suivi, connue] = await Promise.all([lirePlancheServeur(id), chargerBrouillon(id), lireSuivi(), synchro.version(id)]);
            if (s && local) {
              // Le nom compte aussi (revue Codex de #630) : un renommage non envoyé ouvre le conflit, il n'est jamais perdu.
              const nomLocal = nomAffiche(plancheDe(indexRef.current, id)).slice(0, BORNES_PLANCHE_SERVEUR.nom);
              const choix = choixOuverture({ versionConnue: connue, versionServeur: s.version, empreinteLocale: await empreinteDessin(local, nomLocal), empreinteEnvoyee: suivi.empreintes?.[id] ?? null });
              if (choix === "serveur") {
                await adopterServeur(id, s);
                journalRef.current = ajouterEntree(await chargerJournal(id).catch(() => []), { a: new Date().toISOString(), auteur: t("planche.sb.auteur"), description: t("planche.sb.journal.du-serveur", { version: String(s.version) }) });
                await enregistrerJournal(id, journalRef.current).catch(() => undefined);
                const idx = avecInfo(avecCourante(indexRef.current, id), id, { nom: s.nom, modifieA: new Date().toISOString() });
                await basculerVers(idx);
                return setMessage(t("planche.sb.ouverte-serveur", { nom: nomAffiche(plancheDe(idx)), version: String(s.version), ...quand(s.modifieLe) }));
              }
              if (choix === "conflit") {
                const idx = avecCourante(indexRef.current, id);
                await basculerVers(idx);
                setMessage(t("planche.sb.ouverte", { nom: nomAffiche(plancheDe(idx)) }));
                // Le dessin d'ici part sur sa version connue : le serveur répond « conflit », le dialogue à trois choix s'ouvre.
                return void synchro.enregistre(id, nomAffiche(plancheDe(idx)).slice(0, BORNES_PLANCHE_SERVEUR.nom), local);
              }
            }
          }
          if (dejaOuverte) return;
          const idx = avecCourante(indexRef.current, id);
          await basculerVers(idx);
          setMessage(t("planche.sb.ouverte", { nom: nomAffiche(plancheDe(idx)) }));
        } catch (e) {
          echec(e);
        }
      },
      listerCompte: async () => {
        const l = reunirPlanches(indexRef.current.planches, await listerPlanchesServeur(), (await lireSuivi()).versions);
        listeCompteRef.current = l;
        return l;
      },
      ouvrirDuCompte: async (id) => {
        try {
          // Déjà dans ce navigateur (liste périmée) : rien n'est copié, la Planche d'ici est montrée.
          if (indexRef.current.planches.some((p) => p.id === id)) return void (await ecrireCourante(), await basculerVers(avecCourante(indexRef.current, id)));
          const s = await lirePlancheServeur(id);
          if (!s) return setMessage(t("planche.sb.ouvrir-compte.echec"));
          await ecrireCourante();
          const maintenant = new Date().toISOString();
          // F19, jalons sur le compte : niveau de référence, origine de variante et jalons reviennent avec le dessin.
          const v = await versionsCompteRef.current?.tirer(id).catch(() => null);
          const infos = v?.infos ?? null;
          const idx = avecNouvelle(indexRef.current, { id, nom: s.nom, altitudeRef: infos?.altitudeRef ?? null, creeA: maintenant, modifieA: maintenant, ...(infos?.origine ? { origine: infos.origine } : {}), ...(infos?.brouillonDe ? { brouillonDe: infos.brouillonDe } : {}) });
          await adopterServeur(id, s);
          await enregistrerJournal(id, ajouterEntree([], { a: maintenant, auteur: t("planche.sb.auteur"), description: t("planche.sb.journal.du-compte", { version: String(s.version) }) })).catch(() => undefined);
          await basculerVers(idx);
          setMessage(t("planche.sb.ouverte-compte", { nom: nomAffiche(plancheDe(idx)), version: String(s.version), ...quand(s.modifieLe) }));
        } catch (e) {
          if (e instanceof RangeError) setMessage(t("planche.sb.max", { n: String(BORNES_PLANCHE_SERVEUR.planches) }));
          else echec(e);
        }
      },
      creer: async (nom, altitude, modele) => {
        try {
          await ecrireCourante();
          const maintenant = new Date().toISOString();
          const idx = avecNouvelle(indexRef.current, { id: nouvelId(indexRef.current), nom, altitudeRef: altitude, creeA: maintenant, modifieA: maintenant });
          await enregistrerBrouillon(modele ?? modeleVide(), idx.courante);
          await enregistrerJournal(idx.courante, ajouterEntree([], { a: maintenant, auteur: t("planche.sb.auteur"), description: t("planche.sb.journal.creee") })).catch(() => undefined);
          await basculerVers(idx);
          setMessage(t("planche.sb.creee", { nom }));
        } catch (e) {
          if (e instanceof RangeError) setMessage(t("planche.sb.max", { n: "50" }));
          else echec(e);
        }
      },
      enregistrer: async () => {
        try {
          noter(t("planche.sb.journal.enregistree"));
          await ecrireCourante();
          setEtatSauvegarde("enregistre");
          setMessage(t("planche.sb.enregistree", { nom: nomAffiche(courante()) }));
        } catch (e) {
          setEtatSauvegarde("erreur");
          echec(e);
        }
      },
      enregistrerSous: async (nom) => {
        try {
          await ecrireCourante();
          const maintenant = new Date().toISOString();
          const idx = avecNouvelle(indexRef.current, { id: nouvelId(indexRef.current), nom, altitudeRef: courante().altitudeRef, creeA: maintenant, modifieA: maintenant });
          await enregistrerBrouillon(histRef.current.present.modele, idx.courante);
          // Chantier Axes (revue Codex de #298) : la copie garde le contexte de travail affiché — il est personnel et
          // hors du document, donc mémorisé sous l'identifiant de la nouvelle Planche.
          memoriserContexte(idx.courante, histContexteRef.current.courant);
          // Le journal de la copie reprend celui de l'original, puis note la copie.
          journalRef.current = ajouterEntree(journalRef.current, { a: maintenant, auteur: t("planche.sb.auteur"), description: t("planche.sb.journal.copiee", { nom }) });
          await enregistrerJournal(idx.courante, journalRef.current).catch(() => undefined);
          // Copie : le dessin et son historique restent à l'écran, l'enregistrement suit désormais la nouvelle Planche.
          await poserIndex(idx);
          // Lot 7 (revue Codex de #568) : la copie part aussi sur le serveur, comme une nouvelle Planche.
          envoyerServeurRef.current(idx.courante, histRef.current.present.modele);
          setMessage(t("planche.sb.copiee", { nom }));
        } catch (e) {
          if (e instanceof RangeError) setMessage(t("planche.sb.max", { n: "50" }));
          else echec(e);
        }
      },
      renommer: async (nom, altitude) => {
        try {
          noter(t("planche.sb.journal.renommee", { nom }));
          await enregistrerJournal(indexRef.current.courante, journalRef.current).catch(() => undefined);
          await poserIndex(avecInfo(indexRef.current, indexRef.current.courante, { nom, altitudeRef: altitude, modifieA: new Date().toISOString() }));
          versionsCompteRef.current?.signaler(indexRef.current.courante);
          // Le nouveau nom part aussi sur le serveur.
          envoyerServeurRef.current(indexRef.current.courante, consultationRef.current?.retour?.present.modele ?? histRef.current.present.modele);
          setMessage(t("planche.sb.renommee", { nom }));
        } catch (e) {
          echec(e);
        }
      },
      supprimer: async () => {
        try {
          const id = indexRef.current.courante;
          const nom = nomAffiche(courante());
          sauvegarde.invalider();
          await supprimerDocument(id);
          await supprimerJournal(id).catch(() => undefined);
          await supprimerVersions(id);
          // Lot 7 : retirée aussi du serveur, à la version connue (une version plus récente ailleurs y reste).
          const versionServeur = await synchro.oublierPlanche(id);
          if (versionServeur > 0) void retirerPlancheServeur(id, versionServeur);
          setEtatsServeur((x) => { const { [id]: _retire, ...reste } = x; return reste; });
          await basculerVers(sansPlanche(indexRef.current, id));
          setMessage(t("planche.sb.supprimee", { nom }));
        } catch (e) {
          echec(e);
        }
      },
      partager: async () => {
        try {
          const nom = nomFichier();
          const r = exporterIfc(histRef.current.present.modele, nomAffiche(courante()));
          const fichier = new File([r.contenu], `${nom}.ifc`, { type: "application/x-step" });
          if (typeof navigator.canShare === "function" && navigator.canShare({ files: [fichier] })) {
            try {
              await navigator.share({ files: [fichier], title: nomAffiche(courante()) });
              noterEmissionRef.current("IFC", fichier.name, "partage");
              setMessage(t("planche.sb.partage.ok"));
            } catch (e) {
              if (!(e instanceof DOMException && e.name === "AbortError")) throw e;
            }
          } else {
            telechargerFichier(fichier, fichier.name);
            noterEmissionRef.current("IFC", fichier.name, "emission");
            setMessage(t("planche.sb.partage.fichier"));
          }
        } catch (e) {
          echec(e);
        }
      },
      // Cas 2, lot 6 (n° 90, 95, 6) : Fichier > Exporter ouvre le panneau « Exporter » (ce qui sera écrit, objets non
      // affichés, rapport prévu) ; le téléchargement part de son bouton, avec le rapport joint.
      exporter: async (format) => {
        setFormatExport(format);
        setPanneau("echange-export");
        setMessage(t("planche.echange.export.consigne", { format: format.toUpperCase() }));
      },
      liensConsultation: async () => setPanneau("consultations"),
      importerFond: async () => {
        setPanneau("fonds");
        importFondRef.current?.click();
      },
      // F15, lot 1 : Planche > Importer > Importer un fichier SVG… (même chemin que Ctrl+Maj+Espace, Maj+I, S).
      importerSvg: async () => executerEchange("importer-svg"),
      importer: async (format: FormatEchange, fichier: File, unite: UniteFichier) => {
        if (annulerImportRef.current) return;
        try {
          const date = horodatage();
          if (format === "ifc") {
            // Cas 2, lot 6 (n° 2, 22, 91) : lecture complète, objets posés à leur place, rangés par étage et par classe.
            const texte = await fichier.text();
            const lu = lireIfcComplet(texte);
            if (lu.objets.length === 0) throw new ErreurImport("vide", "Aucun objet avec une représentation dans ce fichier IFC.");
            const r = importerIfc(histRef.current.present.modele, lu, fichier.name, date);
            if (r.occurrence !== null) {
              poserHistorique(enregistrer(histRef.current, r.modele, t("planche.sb.import.operation", { format: "IFC" }), false));
              rafraichir();
            }
            const total = r.rapport.lignes[0]!;
            setRapportImport({ rapport: r.rapport, arbre: r.arbre });
            setArchiveImport(null);
            setPanneau("echange-import");
            setMessage(t("planche.echange.import.ok", { format: "IFC", objets: String((total.ecrits ?? 0) + (total.approches ?? 0)) }));
            void archiverEchange(fichier.name, texte, r.rapport);
            return;
          }
          const donnees = format === "stl" ? new Uint8Array(await fichier.arrayBuffer()) : await fichier.text();
          const enCours = lancerImport({ format, donnees, echelle: ECHELLE_UNITE[unite], nom: fichier.name.replace(/\.[^.]+$/, "") }, (e) => setImportCours({ ...e, fichier: fichier.name, octets: fichier.size }));
          annulerImportRef.current = enCours.annuler;
          const issue = await enCours.issue;
          annulerImportRef.current = null;
          setImportCours(null);
          if (issue.genre === "annule") {
            setMessage(t("planche.import.annule"));
            return;
          }
          if (issue.genre === "trop-gros") {
            setMessage(t("planche.import.tropGros", { triangles: issue.triangles.toLocaleString(LOCALE), borne: issue.borne.toLocaleString(LOCALE) }));
            return;
          }
          if (issue.genre === "erreur") {
            setMessage(t("planche.sb.import.erreur", { motif: issue.message }));
            return;
          }
          if (issue.genre === "fini-scene") return;
          const t0 = performance.now();
          const r = poserImport(histRef.current.present.modele, issue.contenus, issue.ignores, issue.echelle, { format, fichier: fichier.name });
          noterPose(performance.now() - t0);
          poserHistorique(enregistrer(histRef.current, r.modele, t("planche.sb.import.operation", { format: format.toUpperCase() }), false));
          rafraichir();
          const echelle = issue.echelle;
          const u = echelle === 1 ? "m" : echelle === 0.01 ? "cm" : echelle === 0.001 ? "mm" : `×${echelle}`;
          setMessage(`${t("planche.sb.import.ok", { format: format.toUpperCase(), objets: String(r.objets), triangles: String(r.triangles), unite: u })}${r.ignores > 0 ? ` ${t("planche.sb.import.ignores", { n: String(r.ignores) })}` : ""}`);
          // Cas 2, lot 6 (n° 6) : rapport chiffré de l'import OBJ / STL aussi, archivé avec le fichier tel quel.
          const rapport = rapportImportMaillages(format, fichier.name, r, date);
          setRapportImport({ rapport, arbre: [] });
          setArchiveImport(null);
          setPanneau("echange-import");
          void archiverEchange(fichier.name, donnees, rapport);
        } catch (e) {
          annulerImportRef.current = null;
          setImportCours(null);
          setMessage(t("planche.sb.import.erreur", { motif: e instanceof Error ? e.message : String(e) }));
        }
      },
      telechargerPng: async () => {
        const blob = await vueRef.current?.capture();
        if (blob) {
          telechargerFichier(blob, `${nomFichier()}.png`);
          noterEmissionRef.current("PNG", `${nomFichier()}.png`, "emission");
        }
      },
      informations: () => {
        const m = histRef.current.present.modele;
        const racine = compterContexte(m.racine);
        const faces = Object.values(m.definitions).reduce((n, d) => n + compterContexte(d.contenu).faces, racine.faces);
        const aretes = Object.values(m.definitions).reduce((n, d) => n + compterContexte(d.contenu).aretes, racine.aretes);
        const omis = omisExport(m);
        return {
          octets: new TextEncoder().encode(serialiserBrouillon(m)).length,
          objets: racine.occurrences,
          faces,
          aretes,
          annotations: omis.annotations,
          aretesLibres: omis.aretesLibres,
          nonEtanches: nonEtanchesDe(maillagesPlanche(m)),
          pasAnnulables: histRef.current.passe.length,
          chronologie: dernieresEntrees(journalRef.current),
        };
      },
    };
  }, [poserHistorique, rafraichir, sauvegarde]);

  // Raccourcis en deux temps : encadré ouvert après la touche d'entrée, refermé à la touche suivante ou après 5 s.
  const [deuxTemps, setDeuxTemps] = useState(false);
  const deuxTempsRef = useRef(false);
  // Menu par familles (28 novembre 2026, maquette c4-deux-temps-familles.png) : famille ouverte par sa porte (Maj + lettre),
  // ou recherche par nom (champ de l'encadré, Tab ou clic) ; ni l'une ni l'autre ne se referme d'elle-même.
  const [familleDT, setFamilleDT] = useState<FamilleDeuxTemps | null>(null);
  const familleDTRef = useRef<FamilleDeuxTemps | null>(null);
  const [rechercheDT, setRechercheDT] = useState<string | null>(null);
  const [choixDT, setChoixDT] = useState(0);
  // F20, lot 0 : récentes de l'encadré à l'ouverture (au plus 4), choisies aux flèches puis lancées par Entrée.
  const [choixRecenteDT, setChoixRecenteDT] = useState<number | null>(null);
  const choixRecenteDTRef = useRef<number | null>(null);
  choixRecenteDTRef.current = choixRecenteDT;
  const recentesDTRef = useRef<readonly { readonly lancer: () => void }[]>([]);
  const focusAvantDT = useRef<HTMLElement | null>(null);
  const minuteurDeuxTemps = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finirDeuxTempsRef = useRef(() => {});
  const ouvrirDeuxTempsRef = useRef(() => {});
  const arreterMinuteurDT = () => {
    if (minuteurDeuxTemps.current) clearTimeout(minuteurDeuxTemps.current);
    minuteurDeuxTemps.current = null;
  };
  finirDeuxTempsRef.current = () => {
    deuxTempsRef.current = false;
    familleDTRef.current = null;
    arreterMinuteurDT();
    setDeuxTemps(false);
    setFamilleDT(null);
    // Le focus quitte le champ de recherche : il revient où il était à l'ouverture.
    if (rechercheDT !== null && focusAvantDT.current?.isConnected) focusAvantDT.current.focus();
    setRechercheDT(null);
    setChoixDT(0);
    setChoixRecenteDT(null);
  };
  ouvrirDeuxTempsRef.current = () => {
    deuxTempsRef.current = true;
    familleDTRef.current = null;
    // Fenêtre détachée : le focus se lit dans le document qui porte la Planche (autre royaume, pas d'instanceof).
    const actifDT = (racineRef.current?.ownerDocument ?? document).activeElement;
    focusAvantDT.current = actifDT && typeof (actifDT as HTMLElement).focus === "function" ? (actifDT as HTMLElement) : null;
    arreterMinuteurDT();
    minuteurDeuxTemps.current = setTimeout(() => finirDeuxTempsRef.current(), 5000);
    setDeuxTemps(true);
    setFamilleDT(null);
    setRechercheDT(null);
    setChoixDT(0);
    setChoixRecenteDT(null);
  };
  const ouvrirFamilleDT = (f: FamilleDeuxTemps | null) => {
    familleDTRef.current = f;
    setFamilleDT(f);
    setRechercheDT(null);
    setChoixDT(0);
    arreterMinuteurDT();
  };
  const ouvrirRechercheDT = () => {
    arreterMinuteurDT();
    setRechercheDT((r) => r ?? "");
    setChoixDT(0);
  };
  const ouvrirFamilleDTRef = useRef(ouvrirFamilleDT);
  ouvrirFamilleDTRef.current = ouvrirFamilleDT;
  const ouvrirRechercheDTRef = useRef(ouvrirRechercheDT);
  ouvrirRechercheDTRef.current = ouvrirRechercheDT;
  useEffect(() => () => void (minuteurDeuxTemps.current && clearTimeout(minuteurDeuxTemps.current)), []);

  // --- Clavier (fenêtre) : touches d'état, annuler / rétablir, Échap, Entrée, frappe au champ Mesures, raccourcis.
  useEffect(() => {
    const surTouche = (e: KeyboardEvent) => {
      if (captureEscalierRef.current) {
        if (e.key === "Escape") {
          e.preventDefault();
          captureEscalierRef.current.finir(null);
        }
        return;
      }
      // Le dialogue suspend les raccourcis même si le focus revient à la fenêtre qui a détaché la Planche.
      if (filtreOuvertRef.current) return;
      // Lot 9 (EX-CMD-04) : toute touche passe par le suivi des frappes seules, même dans un champ (elle consomme alors).
      const modif = toucheEtat(e.key);
      frappeRef.current = appuiFrappe(frappeRef.current, modif === "Maj" || modif === "Ctrl" || modif === "Alt" ? modif : e.key || "?", e.repeat);
      const cible = e.target;
      const dansMesures = cible === champMesures.current;
      // C19 : jamais de capture quand le focus est dans un autre champ (recherche, réglages…).
      if ((champSaisie(cible) && !dansMesures) || rechercheRef.current) return;
      const mod = e.ctrlKey || e.metaKey;
      const cle = e.key.toLowerCase();
      // F02, lot 1b : dans Ligne, Tab fait passer le second champ de « pente ; … » de la hauteur à la longueur.
      // Cas 2, lot 5 (n° 55 et 70) : dans Déplacer et Pousser-tirer, Tab fait défiler ce qu'attend Mesures (distance,
      // altitude ±0,00, altitude NGF), depuis la vue ou depuis Mesures. Maj + Tab garde la navigation au clavier.
      if (e.key === "Tab" && !mod && !e.altKey && !e.shiftKey && (outilRef.current === "deplacer" || outilRef.current === "pousser-tirer" || outilRef.current === "ligne") && (dansMesures || cible === hoteRef.current)) {
        e.preventDefault();
        envoyerTouche("Tab", "enfoncee");
        envoyerTouche("Tab", "relachee");
        return;
      }
      if (mod && !e.altKey && cle === "z") {
        e.preventDefault();
        if (e.shiftKey) retablirPas();
        else annulerPas();
        return;
      }
      if (mod && !e.altKey && cle === "y") {
        e.preventDefault();
        retablirPas();
        return;
      }
      // Lot 9 (EX-CMD-01) : registre unique — Ctrl + G (Grouper), Ctrl + Maj + G (Éclater), Alt + Maj + lettre (objets,
      // Navigateur, vue, lien) et F2, une seule résolution (touche physique sous Alt pour macOS), la disponibilité de la
      // famille fait foi (un objet verrouillé n'est pas éclaté).
      // Raccourcis en deux temps (décision du 27 novembre 2026) : la touche d'entrée ouvre l'encadré des secondes
      // touches ; la touche suivante exécute la commande (Échap, ou une touche sans commande, annule).
      if (deuxTempsRef.current && !dansMesures) {
        if (modif === "Maj" || modif === "Ctrl" || modif === "Alt" || e.key === "Meta") return;
        e.preventDefault();
        // Menu par familles : Tab ouvre la recherche ; une porte ouvre sa famille ; Retour arrière revient aux familles ;
        // dans une famille, la touche suivante exécute sa commande.
        if (e.key === "Tab") {
          ouvrirRechercheDTRef.current();
          return;
        }
        const famille = familleDTRef.current;
        // F20, lot 0 : à l'ouverture, les flèches parcourent les récentes (sans lettre à elles) et Entrée lance la choisie.
        const recentesDT = recentesDTRef.current;
        if (!famille && (e.key === "ArrowDown" || e.key === "ArrowUp") && recentesDT.length > 0) {
          arreterMinuteurDT();
          const i = choixRecenteDTRef.current;
          setChoixRecenteDT(i === null ? (e.key === "ArrowDown" ? 0 : recentesDT.length - 1) : (i + (e.key === "ArrowDown" ? 1 : recentesDT.length - 1)) % recentesDT.length);
          return;
        }
        if (!famille && e.key === "Enter" && choixRecenteDTRef.current !== null) {
          const r = recentesDT[choixRecenteDTRef.current];
          finirDeuxTempsRef.current();
          r?.lancer();
          return;
        }
        if (famille) {
          if (e.key === "Backspace") {
            ouvrirFamilleDTRef.current(null);
            return;
          }
          finirDeuxTempsRef.current();
          const troisieme = e.key === "Escape" ? null : commandeDuTroisiemeTemps(famille, e);
          if (troisieme) executerCommandeRef.current(troisieme);
          // Protocole 1.8 : sinon, la commande d'une extension installée rangée dans cette famille.
          const deLExtension = troisieme || e.key === "Escape" ? null : commandeDuTroisiemeTemps(famille, e, commandesExtTroisTempsRef.current);
          if (deLExtension && !deLExtension.motif) deLExtension.executer();
          // Lot C1, étape 2 : un outil rangé dans la famille (Baie).
          const outil = troisieme || deLExtension || e.key === "Escape" ? null : commandeDuTroisiemeTemps(famille, e, OUTILS_TROIS_TEMPS);
          if (outil) choisirOutil(outil.id);
          return;
        }
        const porte = e.key === "Escape" ? null : familleDeLaPorte(e, famillesAvec(commandesExtTroisTempsRef.current));
        if (porte) {
          ouvrirFamilleDTRef.current(porte);
          return;
        }
        finirDeuxTempsRef.current();
        if (e.key === "Escape") return;
        const seconde = commandeDuSecondTemps(e) ?? commandeDuSecondTemps({ key: e.key, code: e.code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: e.shiftKey });
        if (seconde) executerCommandeRef.current(seconde);
        return;
      }
      if (estEntreeDeuxTemps(e) && !dansMesures) {
        e.preventDefault();
        ouvrirDeuxTempsRef.current();
        return;
      }
      const commande = commandeDuClavier(e);
      if (commande && routeeParLeRegistre(commande) && !dansMesures) {
        e.preventDefault();
        executerCommandeRef.current(commande);
        return;
      }
      // Protocole des extensions, lot 3 : raccourci d'une commande d'extension installée, après ceux de la Planche.
      const commandeExtension = dansMesures ? null : commandeExtensionDuClavierRef.current(e);
      if (commandeExtension) {
        e.preventDefault();
        if (!commandeExtension.motif) commandeExtension.executer();
        return;
      }
      // Lot 5 (objets) : G composant, K arêtes arrière, Ctrl + A tout, Ctrl + Maj + I inverser, Ctrl + C / X / V presse-papiers.
      if (!mod && !e.altKey && !e.shiftKey && cle === "g" && !dansMesures && !texteRef.current) {
        e.preventDefault();
        ouvrirDialogueComposant();
        return;
      }
      if (!mod && !e.altKey && !e.shiftKey && cle === "k" && !dansMesures && !texteRef.current) {
        e.preventDefault();
        majOptions({ aretesArriere: !(vueRef.current?.lireOptions().aretesArriere ?? false) });
        return;
      }
      if (mod && !e.altKey && !dansMesures && cle === "a") {
        e.preventDefault();
        etendre("tout");
        return;
      }
      if (mod && !e.altKey && e.shiftKey && !dansMesures && cle === "i") {
        e.preventDefault();
        etendre("inverser");
        return;
      }
      if (mod && !e.altKey && !e.shiftKey && !dansMesures && (cle === "c" || cle === "x" || cle === "v")) {
        if (cle === "v") {
          // Cas 2, lot 6 (n° 112) : l'événement « paste » qui suit lit le presse-papiers du système (tracé SVG, DXF ou
          // sommets) ; s'il n'en apporte pas, la copie interne est collée comme avant.
          window.clearTimeout(attenteCollerRef.current);
          attenteCollerRef.current = window.setTimeout(() => {
            attenteCollerRef.current = 0;
            collerSelection();
          }, 120);
          return;
        }
        e.preventDefault();
        copierSelection(cle === "x");
        return;
      }
      // Congé et chanfrein : + / − règlent les segments dans la vue, Entrée applique, Échap annule.
      if (congeClavierRef.current(e)) {
        e.preventDefault();
        return;
      }
      const etat = toucheEtat(e.key);
      if (etat) {
        if (etat.startsWith("Fleche") || etat === "Alt") e.preventDefault();
        if (!e.repeat) envoyerTouche(etat, "enfoncee");
        return;
      }
      if (mod && (e.key === "+" || e.key === "=" || e.key === "-")) {
        e.preventDefault();
        const t2: Touche = e.key === "-" ? "CtrlMoins" : "CtrlPlus";
        envoyerTouche(t2, "enfoncee");
        envoyerTouche(t2, "relachee");
        return;
      }
      if (estRecherche(e)) {
        e.preventDefault();
        setRecherche(true);
        return;
      }
      // Objets O-2 : Maj + Échap ferme le groupe ouvert, Maj + Origine revient à la racine (avec n'importe quel outil).
      if (e.key === "Escape" && e.shiftKey && dansRef.current !== undefined) {
        e.preventDefault();
        fermerContexte("fermer");
        return;
      }
      if (e.key === "Home" && e.shiftKey && !mod && dansRef.current !== undefined && !dansMesures) {
        e.preventDefault();
        fermerContexte("fermer-tout");
        return;
      }
      if (e.key === "Escape" && panneauRef.current === "propositions") {
        e.preventDefault();
        setPanneau(null);
        return;
      }
      if (e.key === "Escape" && annulerImportRef.current) {
        e.preventDefault();
        annulerImportRef.current();
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        echap();
        return;
      }
      // Entrée ou Espace sur un bouton, un lien ou une liste : l'élément garde son action (clavier, D-161).
      if ((e.key === "Enter" || e.key === " ") && commeElement(cible)?.closest("button, a[href], summary, select") && !texteRef.current) return;
      if (e.key === "Enter") {
        e.preventDefault();
        validerRef.current();
        return;
      }
      const enFrappe = texteRef.current?.statut === "frappe" && texteRef.current.texte !== "";
      if (e.key === "Backspace" && !dansMesures && enFrappe) {
        e.preventDefault();
        const reste = texteRef.current!.texte.slice(0, -1);
        setTexte(reste ? { texte: reste, statut: "frappe" } : null);
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && !dansMesures) {
        e.preventDefault();
        envoyerTouche("Suppr", "enfoncee");
        envoyerTouche("Suppr", "relachee");
        return;
      }
      if (dansMesures) return; // le champ reçoit sa frappe lui-même
      if (!mod && !e.altKey && e.key.length === 1 && (enFrappe || commenceSaisie(e.key))) {
        e.preventDefault();
        setTexte({ texte: (enFrappe ? texteRef.current!.texte : "") + e.key, statut: "frappe" });
        return;
      }
      const o = outilDuClavier(e);
      if (o) {
        e.preventDefault();
        choisirOutil(o.id);
      }
    };
    const surRelache = (e: KeyboardEvent) => {
      const etat = toucheEtat(e.key);
      if (etat && touchesTenues.current.has(etat)) envoyerTouche(etat, "relachee");
      const r = relacheFrappe(frappeRef.current, etat ?? e.key);
      frappeRef.current = r.etat;
      // Jamais dans un champ (Mesures, recherche, dialogue) ni pendant une frappe de valeur : le texte garde ses touches.
      // Ni depuis une barre (A-08 : Maj + flèches sur la poignée déplace la barre, ses flèches ne passent pas ici).
      // (`closest` plutôt qu'`instanceof Element` : la fenêtre du plan détaché a ses propres constructeurs.)
      const el = e.target as { closest?: (s: string) => unknown } | null;
      const dansBarre = typeof el?.closest === "function" && el.closest('[role="toolbar"]') !== null;
      if (r.seule && !filtreOuvertRef.current && !dansBarre && !champSaisie(e.target) && !rechercheRef.current && texteRef.current?.statut !== "frappe") envoyerSeuleRef.current(r.seule);
    };
    // §5.5 (choix Fadi) : à la perte du focus, les touches tenues sont relâchées (un Ctrl « collé » bloquerait tout).
    const surPerte = () => {
      frappeRef.current = oublierFrappe();
      for (const touche of [...touchesTenues.current]) envoyerTouche(touche, "relachee");
      setMajVerrouillee(false);
    };
    // Les mêmes écouteurs servent la fenêtre du plan détaché (elle partage l'état : même brouillon, même historique).
    // Revue #120 : tout geste du pointeur, où qu'il tombe (bouton, panneau, barre), consomme la frappe en attente.
    const surPointeur = () => {
      frappeRef.current = consommerFrappe(frappeRef.current);
    };
    clavierRef.current = { touche: surTouche, relache: surRelache, perte: surPerte, pointeur: surPointeur };
    /** Cas 2, lot 6 (n° 112) : un tracé collé depuis une autre application ouvre « Coller un tracé ». */
    const surColler = (e: ClipboardEvent) => {
      if (filtreOuvertRef.current || champSaisie(e.target) || rechercheRef.current) return;
      const donnees = e.clipboardData;
      const texte = donnees ? donnees.getData("text/plain") || donnees.getData("image/svg+xml") : "";
      const l = texte ? lireTraceColle(texte) : null;
      if (!l) return;
      e.preventDefault();
      window.clearTimeout(attenteCollerRef.current);
      attenteCollerRef.current = 0;
      ouvrirCollageRef.current(l);
    };
    const fenetres = [window, ...(fenetreRef.current ? [fenetreRef.current] : [])];
    for (const w of fenetres) {
      w.addEventListener("paste", surColler);
      w.addEventListener("keydown", surTouche);
      w.addEventListener("keyup", surRelache);
      w.addEventListener("blur", surPerte);
      w.addEventListener("pointerdown", surPointeur, true);
    }
    return () => {
      for (const w of fenetres) {
        w.removeEventListener("paste", surColler);
        w.removeEventListener("keydown", surTouche);
        w.removeEventListener("keyup", surRelache);
        w.removeEventListener("blur", surPerte);
        w.removeEventListener("pointerdown", surPointeur, true);
      }
    };
  }, [annulerPas, retablirPas, envoyerTouche, echap, choisirOutil, setTexte, grouperSelection, eclaterSelection, fermerContexte, ouvrirDialogueComposant, majOptions, etendre, collerSelection, copierSelection]);

  // --- Planche détachable : la porte (toute la Planche — dessin, barre d'outils, panneaux, barre d'état, Mesures) est
  // DÉPLACÉE dans une fenêtre Document Picture-in-Picture — même contexte JavaScript, donc même brouillon et même
  // historique, sans synchronisation ; la page garde une carte « Rattacher ». Sans cette API (Firefox, Safari,
  // téléphone), « Détacher » passe la Planche en plein écran.
  useLayoutEffect(() => {
    const emplacement = emplacementRef.current;
    if (emplacement && !fenetreRef.current && porte.parentNode !== emplacement) emplacement.appendChild(porte);
    return () => porte.remove();
  }, [porte]);

  // Téléphone détaché : rétablit la balise viewport et la place de la Planche ; vrai si ce mode était actif.
  const restaurerVue = useCallback(() => {
    const v = vueLargeRef.current;
    if (!v) return false;
    vueLargeRef.current = null;
    window.removeEventListener("resize", v.maj);
    v.meta.setAttribute("content", v.avant);
    v.racine.setAttribute("style", v.style);
    if (!v.style) v.racine.removeAttribute("style");
    return true;
  }, []);

  const rattacher = useCallback(() => {
    const w = fenetreRef.current;
    if (w) {
      fenetreRef.current = null;
      stylesObserveur.current?.disconnect();
      stylesObserveur.current = null;
      const hote = hoteRef.current;
      const emplacement = emplacementRef.current;
      if (emplacement && porte.parentNode !== emplacement) emplacement.appendChild(porte);
      const c = clavierRef.current;
      if (c) {
        w.removeEventListener("keydown", c.touche);
        w.removeEventListener("keyup", c.relache);
        w.removeEventListener("blur", c.perte);
        w.removeEventListener("pointerdown", c.pointeur, true);
      }
      try {
        w.close();
      } catch {
        // déjà fermée par le navigateur
      }
      setDetache("non");
      setMessage(t("planche.rattache"));
      hote?.focus({ preventScroll: true });
      return;
    }
    if (restaurerVue()) {
      setDetache("non");
      setMessage(t("planche.rattache"));
      hoteRef.current?.focus({ preventScroll: true });
      return;
    }
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  }, [porte, restaurerVue]);

  // Pose la porte dans un autre document (fenêtre séparée ou cadre du téléphone) : mêmes feuilles de style, mêmes attributs
  // de document, même chaîne de classes ancêtres, mêmes écouteurs du clavier.
  const installerPorte = useCallback((w: Window) => {
    const copierFeuille = (feuille: CSSStyleSheet) => {
      try {
        const style = w.document.createElement("style");
        style.textContent = Array.from(feuille.cssRules)
          .map((r) => r.cssText)
          .join("\n");
        w.document.head.appendChild(style);
      } catch {
        if (feuille.href) {
          const lien = w.document.createElement("link");
          lien.rel = "stylesheet";
          lien.href = feuille.href;
          w.document.head.appendChild(lien);
        }
      }
    };
    for (const feuille of Array.from(document.styleSheets)) copierFeuille(feuille);
    // Feuilles chargées plus tard (panneaux chargés à la demande) : recopiées dès leur arrivée.
    const observeur = new MutationObserver((mutations) => {
      for (const m of mutations)
        for (const n of Array.from(m.addedNodes)) {
          if (n instanceof HTMLStyleElement && n.sheet) copierFeuille(n.sheet);
          else if (n instanceof HTMLLinkElement && n.rel === "stylesheet") {
            const lien = w.document.createElement("link");
            lien.rel = "stylesheet";
            lien.href = n.href;
            w.document.head.appendChild(lien);
          }
        }
    });
    observeur.observe(document.head, { childList: true });
    stylesObserveur.current = observeur;
    const base = w.document.createElement("style");
    base.textContent = "html,body{margin:0;height:100%;overflow:hidden;background:#f4f6f8}.planche-chaine{display:contents!important}.planche-porte>.planche{height:100vh}";
    w.document.head.appendChild(base);
    // Mêmes attributs de document (langue, thème) et même chaîne de classes ancêtres que dans la page : les
    // variables et règles de l'Atelier (`.atelier-n …`) s'appliquent à l'identique ; chaque maillon est transparent.
    for (const a of Array.from(document.documentElement.attributes)) w.document.documentElement.setAttribute(a.name, a.value);
    w.document.body.className = document.body.className;
    w.document.title = `Fadi · ${t("mode.planche")}`;
    let parent: HTMLElement = w.document.body;
    const ancetres: string[] = [];
    for (let n = emplacementRef.current?.parentElement ?? null; n && n !== document.body; n = n.parentElement) ancetres.unshift(n.className);
    for (const classe of ancetres) {
      const maillon = w.document.createElement("div");
      maillon.className = `${classe} planche-chaine`.trim();
      parent.appendChild(maillon);
      parent = maillon;
    }
    parent.appendChild(porte);
    const c = clavierRef.current;
    if (c) {
      w.addEventListener("keydown", c.touche);
      w.addEventListener("keyup", c.relache);
      w.addEventListener("blur", c.perte);
      w.addEventListener("pointerdown", c.pointeur, true);
    }
  }, [porte]);

  // Téléphone (aucune fenêtre séparée) : la Planche couvre tout l'écran du navigateur avec la mise en page large, comme la
  // « version ordinateur » — la balise viewport impose une largeur de mise en page (au moins 980 px, plus en position
  // couchée : ecran-large.ts) que le navigateur réduit à l'écran ; les règles « écran large » s'appliquent (bandeau,
  // colonne et libellés, bande du bas) et rien ne déborde. Pas de plein écran du navigateur : il rétablirait la largeur
  // de l'appareil (donc la mise en page téléphone). « Quitter » rétablit la balise et la Planche dans la page.
  const detacherEcranLarge = useCallback((racine: HTMLElement): boolean => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    if (!meta) return false;
    const avant = meta.getAttribute("content") ?? "width=device-width, initial-scale=1.0";
    const maj = () => {
      const l = Math.max(1, window.screen?.width ?? 0);
      const h = Math.max(1, window.screen?.height ?? 0);
      const couche = window.matchMedia("(orientation: landscape)").matches;
      const contenu = `width=${largeurVueEcranLarge({ largeur: couche ? Math.max(l, h) : Math.min(l, h), hauteur: couche ? Math.min(l, h) : Math.max(l, h) })}`;
      if (meta.getAttribute("content") !== contenu) meta.setAttribute("content", contenu);
    };
    vueLargeRef.current = { meta, avant, style: racine.getAttribute("style") ?? "", racine, maj };
    maj();
    window.addEventListener("resize", maj);
    // Styles en ligne : la même Planche sert le Sandbox et l'Atelier (feuilles différentes).
    racine.style.cssText += ";position:fixed;inset:0;z-index:2147483000;width:auto;height:auto;margin:0;border-radius:0";
    setColonneRepliee(false);
    setDetache("plein-ecran");
    setMessage(null);
    return true;
  }, []);

  const detacher = useCallback(async () => {
    const hote = hoteRef.current;
    const racine = racineRef.current;
    if (!hote || !racine) return;
    const dpip = (window as Window & { documentPictureInPicture?: { requestWindow: (options: { width: number; height: number }) => Promise<Window> } }).documentPictureInPicture;
    // Téléphone (écran étroit, ou écran tactile sans survol : debout comme couché, « version ordinateur » comprise) :
    // plein écran en mise en page large réduite à l'écran. Ailleurs : fenêtre séparée, sinon plein écran simple.
    const telephone = window.matchMedia("(max-width: 760px)").matches || window.matchMedia("(hover: none) and (pointer: coarse)").matches;
    if (telephone && detacherEcranLarge(racine)) return;
    if (dpip && window.matchMedia("(min-width: 761px)").matches) {
      try {
        const w = await dpip.requestWindow(tailleFenetreDetachee(window.screen));
        installerPorte(w);
        w.addEventListener("pagehide", () => {
          if (fenetreRef.current === w) rattacher();
        });
        fenetreRef.current = w;
        setDetache("fenetre");
        setMessage(null);
        hote.focus({ preventScroll: true });
        return;
      } catch {
        // fenêtre refusée (geste requis, politique) : plein écran ci-dessous
      }
    }
    try {
      await racine.requestFullscreen();
    } catch {
      setMessage(t("planche.detacher.impossible"));
    }
  }, [rattacher, installerPorte, detacherEcranLarge]);

  useEffect(() => {
    const maj = () => {
      if (vueLargeRef.current) return;
      setDetache(document.fullscreenElement === racineRef.current ? "plein-ecran" : fenetreRef.current ? "fenetre" : "non");
    };
    document.addEventListener("fullscreenchange", maj);
    return () => {
      document.removeEventListener("fullscreenchange", maj);
      stylesObserveur.current?.disconnect();
      const w = fenetreRef.current;
      fenetreRef.current = null;
      restaurerVue();
      try {
        w?.close();
      } catch {
        // déjà fermée
      }
    };
  }, [restaurerVue]);

  // Grille « … » fermée au clic extérieur.
  useEffect(() => {
    if (!grille) return;
    const surClic = (e: PointerEvent) => {
      const c = e.target as Node | null;
      if (grilleDom.current && c && !grilleDom.current.contains(c) && !commeElement(c)?.closest("[data-planche-plus]")) setGrille(false);
    };
    // Fenêtre où vit la Planche (page ou fenêtre détachée).
    const w = racineRef.current?.ownerDocument.defaultView ?? window;
    w.addEventListener("pointerdown", surClic);
    return () => w.removeEventListener("pointerdown", surClic);
  }, [grille, detache]);

  // Lot L12 : section courante des outils Profilé (dimensions saisies ou face ; aucun catalogue en Sandbox).
  const { section: sectionCourante, erreur: erreurSection } = useMemo((): { section: SectionCourante | null; erreur: string | null } => {
    try {
      if (choixSection.mode === "face") return { section: choixSection.section, erreur: erreurFace };
      if (choixSection.mode === "saisie") return { section: sectionSaisie(choixSection.dimensions), erreur: null };
      return { section: null, erreur: null };
    } catch (err) {
      return { section: null, erreur: err instanceof Error ? err.message : String(err) };
    }
  }, [choixSection, erreurFace]);
  useEffect(() => {
    sectionRef.current = sectionCourante;
    rafraichir();
  }, [sectionCourante, rafraichir]);
  const sectionDeLaFace = useCallback(() => {
    const m = histRef.current.present.modele;
    const c = contexteDe(m, dansRef.current);
    const face = selectionRef.current.find((id) => c.faces[id]);
    try {
      if (!face) throw new Error(t("planche.profiles.face.aucune"));
      setErreurFace(null);
      setChoixSection({ mode: "face", section: sectionDepuisFace(m, face, dansRef.current) });
    } catch (err) {
      setErreurFace(err instanceof Error ? err.message : String(err));
      setChoixSection({ mode: "face", section: null });
    }
  }, []);
  const lignesDebit = useMemo((): LigneDebit[] => {
    const m = hist.present.modele;
    const rho = Number(reglagesDebit.masseVolumique.replace(",", "."));
    const masseVolumique = Number.isFinite(rho) && rho > 0 && reglagesDebit.sourceMasse.trim() ? { valeur: rho, source: reglagesDebit.sourceMasse.trim() } : null;
    // Portée « sélection » : les objets de la racine choisis ; dans un objet ouvert, l'objet de la racine qui le contient.
    const racine = dans === undefined ? (vue.selection ?? []).filter((id) => m.racine.occurrences[id]) : cheminRef.current.slice(0, 1);
    const l = listeDebit(m, { portee: reglagesDebit.portee, selection: racine, masseVolumique });
    return reglagesDebit.tri ? trierDebit(l, reglagesDebit.tri.colonne, reglagesDebit.tri.sens) : l;
  }, [hist.present.modele, reglagesDebit, dans, vue.selection]);
  // F08, lot 1 (validation 92) : onglet Panneaux de la Liste de débit, même portée que les profilés.
  const lignesPanneaux = useMemo((): LignePanneau[] => {
    const m = hist.present.modele;
    const racine = dans === undefined ? (vue.selection ?? []).filter((id) => m.racine.occurrences[id]) : cheminRef.current.slice(0, 1);
    const l = listeDebitPanneaux(m, { portee: reglagesDebit.portee, selection: racine });
    return reglagesDebit.triPanneaux ? trierDebitPanneaux(m, l, reglagesDebit.triPanneaux.colonne, reglagesDebit.triPanneaux.sens) : l;
  }, [hist.present.modele, reglagesDebit.portee, reglagesDebit.triPanneaux, dans, vue.selection]);
  const ongletPanneaux = reglagesDebit.onglet === "panneaux";
  const donneesDebitPanneaux = useMemo(() => {
    const m = hist.present.modele;
    const mats = m.annotations?.materiaux ?? {};
    return {
      lignes: lignesPanneaux,
      totaux: totauxParMatiere(m, lignesPanneaux),
      chants: chantsParMatiere(lignesPanneaux),
      nomMatiere: (id: string) => mats[id]?.nom ?? id,
      // Format brut « longueur × largeur » en mm (vide = effacé, « non évalué ») ou source, saisis dans les totaux.
      onMatiere: (id: string, valeurs: { readonly format?: string; readonly source?: string }) =>
        operer(t("planche.panneau.matiere.modifier"), (mm) => {
          let format: { longueur: number; largeur: number } | null | undefined;
          if (valeurs.format !== undefined) {
            const texte = valeurs.format.trim();
            const parts = texte === "" ? [] : texte.split(/\s*[×xX*]\s*/);
            const v = parts.map((x) => lireNombreSaisi(x));
            if (texte !== "" && (v.length !== 2 || v.some((x) => x === null || !(x > 0)))) {
              setNoteDebit(t("planche.debit.panneaux.erreur.format"));
              return null;
            }
            format = texte === "" ? null : { longueur: v[0]! / 1000, largeur: v[1]! / 1000 };
          }
          const r = definirMatierePanneau(mm, id, { ...(format !== undefined ? { format } : {}), ...(valeurs.source !== undefined ? { source: valeurs.source } : {}) });
          if (!r.ok) {
            setNoteDebit(t(`planche.panneau.erreur.${r.erreur}` as CleMessage));
            return null;
          }
          setNoteDebit(null);
          return { modele: r.modele };
        }),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hist.present.modele, lignesPanneaux]);
  const etiquettesPosees = useMemo(() => Object.values(hist.present.modele.annotations?.textes ?? {}).filter((x) => x.genre === "repere" && x.etiquettePiece).length, [hist.present.modele]);
  const disponibiliteCommandeDebit = (id: IdCommandeDebit) => disponibiliteDebit(id, { lignes: ongletPanneaux ? lignesPanneaux.length : lignesDebit.length, etiquettes: etiquettesPosees, lecture: readOnly });
  /** Lot L14 : un clic sur une ligne sélectionne exactement ses occurrences du contexte ouvert (aucune extension). */
  const selectionnerLigneDebit = (l: { readonly chemins: readonly (readonly string[])[] }) => {
    const chemin = cheminRef.current;
    const ids: string[] = [];
    let ailleurs = 0;
    for (const c of l.chemins) {
      const dedans = c.length === chemin.length + 1 && chemin.every((id, i) => c[i] === id);
      if (dedans) ids.push(c[c.length - 1]!);
      else ailleurs++;
    }
    setSelection(ids);
    setNoteDebit(ailleurs > 0 ? t("planche.debit.note.ailleurs", { nombre: String(ailleurs) }) : null);
    rafraichir();
  };
  const executerDebit = (id: IdCommandeDebit) => {
    if (!disponibiliteCommandeDebit(id).disponible) return;
    if (id === "liste-debit") {
      setPanneau("debit");
      return;
    }
    if (id === "exporter-debit" && ongletPanneaux) {
      // F08, lot 1 : gabarit générique d'un service de découpe (maquette f08-lot1b).
      telechargerFichier(new Blob([csvDebitPanneaux(hist.present.modele, lignesPanneaux)], { type: "text/csv;charset=utf-8" }), "debit-panneaux.csv");
      const exportees = lignesExportables(lignesPanneaux);
      const ecartees = lignesPanneaux.length - exportees.length;
      setNoteDebit(t("planche.debit.panneaux.note.exporte", { lignes: String(exportees.length), pieces: String(exportees.reduce((s, l) => s + l.nombre, 0)) }) + (ecartees > 0 ? ` ${t("planche.debit.panneaux.note.ecartees", { nombre: String(ecartees) })}` : ""));
      return;
    }
    if (id === "exporter-debit") {
      telechargerFichier(new Blob([csvDebit(lignesDebit)], { type: "text/csv;charset=utf-8" }), `${"planche"}-debit.csv`);
      setNoteDebit(t("planche.debit.note.exporte", { lignes: String(lignesDebit.length) }));
      return;
    }
    if (id === "renumeroter") {
      const depart = Number.parseInt(reglagesDebit.depart, 10);
      if (!Number.isInteger(depart) || depart < 0) {
        setNoteDebit(t("planche.debit.note.depart"));
        return;
      }
      const reperes = ongletPanneaux ? reperesPanneauxRenumerotes(lignesPanneaux, reglagesDebit.prefixe.trim(), depart) : reperesRenumerotes(lignesDebit, reglagesDebit.prefixe.trim(), depart);
      const n = ongletPanneaux ? lignesPanneaux.length : lignesDebit.length;
      operer(t("planche.debit.renumeroter"), (m) => ({ modele: numeroterPieces(m, reperes).modele, message: t("planche.debit.note.renumerote", { lignes: String(n) }) }));
      return;
    }
    if (id === "etiquettes") {
      operer(t("planche.debit.etiquettes"), (m) => {
        // Revue de #128 : une étiquette par pièce physique, retrouvée par son chemin (instances d'un même composant).
        const etiquettes = ongletPanneaux ? etiquettesPanneaux(m, lignesPanneaux) : etiquettesDebit(m, lignesDebit);
        return { modele: poserEtiquettesPieces(m, etiquettes).modele, message: t("planche.debit.note.etiquettes", { nombre: String(etiquettes.length) }) };
      });
      return;
    }
    operer(t("planche.debit.effacer-etiquettes"), (m) => ({ modele: effacerEtiquettesPieces(m).modele }));
  };
  /** Extension « Contrôle et nettoyage » : relevé de la Planche entière (calculé panneau ouvert, ou à la demande). */
  const rapportControle = useMemo(() => (panneau === "controle" ? controlerModele(hist.present.modele) : null), [panneau, hist.present.modele]);
  // Panneau fermé : le relevé n'est calculé que si l'extension est active, et une fois par modèle (pas à chaque rendu).
  const controleOffert = !masquees.has("commande:nettoyer");
  const rapportNettoyage = useMemo(() => rapportControle ?? (controleOffert ? controlerModele(hist.present.modele) : null), [rapportControle, controleOffert, hist.present.modele]);
  // Cas 2, lot 3 : défauts de la racine, relevés panneau ouvert (ou à la demande d'un parcours).
  const defautsControle = useMemo(() => (panneau === "controle" ? releverDefauts(hist.present.modele) : []), [panneau, hist.present.modele]);
  const compteControle = useMemo(() => compterDefauts(defautsControle), [defautsControle]);
  const defautCourant = indiceControle >= 0 ? defautsControle[indiceControle] : undefined;
  // Cas 4, suite C1, point 1 (D4-F5-039) : maquette bâtiment, relevée panneau ouvert ; masquée sans objet du bâtiment.
  const pointsBatiment = useMemo<readonly PointBatiment[] | null>(() => (panneau === "controle" && batimentPresent(hist.present.modele) ? releverBatiment(hist.present.modele) : null), [panneau, hist.present.modele]);
  const compteBatiment = useMemo(() => (pointsBatiment ? compterBatiment(pointsBatiment) : null), [pointsBatiment]);
  const decrirePointBatiment = (p: PointBatiment): string => {
    const m = hist.present.modele;
    const motif = t(`planche.controle.batiment.motif.${p.motif}`, { valeur: (Math.round(p.valeur * 100) / 100).toFixed(2).replace(".", SEPARATEUR_DECIMAL), baie: p.baie ?? "", cote: p.cote ?? "" });
    const objet = p.ids[0] !== undefined ? m.racine.occurrences[p.ids[0]]?.nom : undefined;
    return objet ? `${motif} · ${objet}` : motif;
  };
  /** Cadre la vue sur un point du bâtiment et sélectionne ce qui le porte ; rien n'est modifié. */
  const montrerPointBatiment = (i: number) => {
    const liste = pointsBatiment ?? [];
    const p = liste[i];
    setIndiceBatiment(p ? i : -1);
    if (!p) return;
    setSelection([...p.ids]);
    const r = 1.5;
    vueRef.current?.cadrer({ min: { x: p.position.x - r, y: p.position.y - r, z: p.position.z - r }, max: { x: p.position.x + r, y: p.position.y + r, z: p.position.z + r } }, margesVue(racineRef.current));
    setNoteControle(null);
    setMessage(t("planche.controle.batiment.note.point", { n: String(i + 1), total: String(liste.length), description: decrirePointBatiment(p) }));
    rafraichir();
  };
  const selectionnerRubriqueBatiment = (r: RubriqueBatiment) => {
    const ids = idsDeRubrique(pointsBatiment ?? [], r);
    if (!ids.length) return;
    setSelection(ids);
    rafraichir();
  };
  // Le relevé change (dessin modifié) : le point courant garde sa place s'il existe encore.
  useEffect(() => {
    setIndiceBatiment((i) => (pointsBatiment && i < pointsBatiment.length ? i : -1));
  }, [pointsBatiment]);
  // Points du bâtiment numérotés sur le dessin, panneau ouvert sur le relevé : rouge (maquette) ou orange (niveau).
  useEffect(() => {
    const points = panneau === "controle" && vueControle === "releve" ? (pointsBatiment ?? []) : [];
    if (points.length || !(panneau === "controle" && vueControle === "fond-dao"))
      vueRef.current?.poserMarquesControle(points.map((p, i) => ({ point: p.position, numero: i + 1, gravite: graviteBatiment(p.rubrique), courant: i === indiceBatiment, motif: decrirePointBatiment(p) })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pointsBatiment, panneau, vueControle, indiceBatiment]);
  const objetsSelectionnes = dans === undefined ? (vue.selection ?? []).filter((id) => hist.present.modele.racine.occurrences[id]) : [];
  const cibleFondDao: string | undefined = dans ?? (objetsSelectionnes.length === 1 ? objetsSelectionnes[0] : undefined);
  // F06, lot 1 : arêtes choisies dans l'import ouvert (la préparation ne touche qu'elles) et total de ses arêtes.
  const aretesImport = cibleFondDao !== undefined ? contexteDe(hist.present.modele, cibleFondDao).aretes : null;
  const aretesChoisiesDao = useMemo(() => (dans !== undefined && aretesImport ? (vue.selection ?? []).filter((id) => aretesImport[id] !== undefined) : []), [dans, aretesImport, vue.selection]);
  const optionsDao = useMemo<OptionsFondDao>(() => (aretesChoisiesDao.length ? { ...optionsFondDao, aretes: aretesChoisiesDao } : optionsFondDao), [optionsFondDao, aretesChoisiesDao]);
  const apercuFondDao = useMemo(() => {
    if (panneau !== "controle" || vueControle !== "fond-dao" || cibleFondDao === undefined) return null;
    try {
      return preparerFondDao(hist.present.modele, optionsDao, cibleFondDao).bilan;
    } catch {
      return null;
    }
  }, [panneau, vueControle, cibleFondDao, optionsDao, hist.present.modele]);
  // F06, lot 2 (point 65) : bouts ouverts et écarts de l'import préparé, relevés panneau ouvert sur le fond DAO.
  const pointsDao = useMemo<readonly PointFondDao[]>(() => {
    if (panneau !== "controle" || vueControle !== "fond-dao" || cibleFondDao === undefined) return [];
    try {
      return pointsFondDao(hist.present.modele, optionsDao, cibleFondDao, dans !== undefined ? cheminRef.current : [cibleFondDao]);
    } catch {
      return [];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panneau, vueControle, cibleFondDao, optionsDao, hist.present.modele, dans]);
  const parcoursFondDao = panneau === "controle" && vueControle === "fond-dao";
  const pointDaoCourant = parcoursFondDao && indiceFondDao >= 0 ? pointsDao[indiceFondDao] : undefined;
  const longueurCourte = (v: number) => (v < 0.05 ? `${String(Math.round(v * 1e4) / 10).replace(".", SEPARATEUR_DECIMAL)} mm` : `${String(Math.round(v * 1e3) / 10).replace(".", SEPARATEUR_DECIMAL)} cm`);
  const decrirePointDao = (q: PointFondDao, i: number) =>
    q.genre === "ecart" ? t("planche.fond-dao.point.ecart", { n: String(i + 1), total: String(pointsDao.length), valeur: longueurCourte(q.valeur) }) : t("planche.fond-dao.point.bout-ouvert", { n: String(i + 1), total: String(pointsDao.length) });
  /** Cadre la vue sur un point du fond DAO ; la sélection (l'import) ne change pas, rien n'est modifié. */
  const montrerPointDao = (i: number) => {
    const q = pointsDao[i];
    setIndiceFondDao(q ? i : -1);
    if (!q) return;
    const r = 0.6;
    vueRef.current?.cadrer({ min: { x: q.position.x - r, y: q.position.y - r, z: q.position.z - r }, max: { x: q.position.x + r, y: q.position.y + r, z: q.position.z + r } }, margesVue(racineRef.current));
    setNoteControle(null);
    setMessage(decrirePointDao(q, i));
    rafraichir();
  };
  // Le relevé change (import préparé, options) : le point courant garde sa place s'il existe encore.
  useEffect(() => {
    setIndiceFondDao((i) => (i < pointsDao.length ? i : -1));
  }, [pointsDao]);
  // Points du fond DAO marqués sur l'import, panneau ouvert sur le fond DAO : rouge (bout ouvert), orange (écart).
  useEffect(() => {
    if (!parcoursFondDao) return;
    vueRef.current?.poserMarquesControle(pointsDao.map((q, i) => ({ point: q.position, numero: i + 1, gravite: q.genre === "ecart" ? "niveau" : "maquette", courant: i === indiceFondDao, motif: decrirePointDao(q, i) })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pointsDao, parcoursFondDao, indiceFondDao]);
  surPointDesigneRef.current = (point) => {
    try {
      const cote = Math.round(coteDuPoint(histRef.current.present.modele, point, cibleFondDao, dans !== undefined ? cheminRef.current : cibleFondDao !== undefined ? [cibleFondDao] : undefined) * 1e4) / 1e4;
      setOptionsFondDao((o) => ({ ...o, aplatir: true, cote }));
      setNoteControle(t("planche.fond-dao.cote.relevee", { cote: String(cote).replace(".", SEPARATEUR_DECIMAL) }));
    } catch (e) {
      setNoteControle(e instanceof Error ? e.message : String(e));
    }
  };
  const apercuVolumes = useMemo(() => {
    if (panneau !== "controle" || vueControle !== "fond-dao") return null;
    if (objetsSelectionnes.length < 2) return { selectionnes: objetsSelectionnes.length, interieures: 0, cloisons: 0 };
    try {
      const r = fusionnerVolumes(hist.present.modele, objetsSelectionnes);
      return { selectionnes: objetsSelectionnes.length, interieures: r.faces, cloisons: r.aretes };
    } catch {
      return { selectionnes: objetsSelectionnes.length, interieures: 0, cloisons: 0 };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panneau, vueControle, objetsSelectionnes.join("|"), hist.present.modele]);
  // F06, lot 3 (point 67) : diagnostic du groupe ou composant seul sélectionné à la racine, et réparation annoncée.
  const vueSolide = panneau === "controle" && vueControle === "solide";
  const cibleSolide = dans === undefined && objetsSelectionnes.length === 1 ? objetsSelectionnes[0] : undefined;
  const diagnosticSolide = useMemo(() => (vueSolide && cibleSolide !== undefined ? diagnostiquerSolide(hist.present.modele, cibleSolide) : undefined), [vueSolide, cibleSolide, hist.present.modele]);
  const resteSolide = useMemo<DiagnosticSolide | null | undefined>(() => {
    if (!vueSolide || cibleSolide === undefined) return undefined;
    try {
      reparerSolide(hist.present.modele, cibleSolide, motifsSolide);
      return null;
    } catch (e) {
      return e instanceof ReparationRefusee ? e.reste : diagnosticSolide;
    }
  }, [vueSolide, cibleSolide, motifsSolide, hist.present.modele, diagnosticSolide]);
  useEffect(() => {
    const v = vueRef.current;
    if (!v) return;
    if (!vueSolide || !surlignerSolide || cibleSolide === undefined || !diagnosticSolide) {
      v.poserDefautsSolide(null);
      return;
    }
    const segs = segmentsDiagnostic(hist.present.modele, cibleSolide, diagnosticSolide);
    const M = matriceMonde(hist.present.modele, cibleSolide);
    const monde = (l: [Vec3, Vec3][]) => (M ? l.map(([a, b]) => [appliquerMatrice(M, a), appliquerMatrice(M, b)] as [Vec3, Vec3]) : l);
    v.poserDefautsSolide({ bords: monde(segs.bords), proches: monde(segs.proches), multiples: monde(segs.multiples), isolees: monde(segs.isolees), retournees: monde(segs.retournees) });
  }, [vueSolide, surlignerSolide, cibleSolide, diagnosticSolide, hist.present.modele]);
  const classementLourds = useMemo(() => (panneau === "controle" && vueControle === "releve" ? objetsLourds(hist.present.modele, ordreLourds) : null), [panneau, vueControle, hist.present.modele, ordreLourds]);
  /** Un toucher sur une ligne : toutes les occurrences posées à la racine sélectionnées et cadrées. */
  const choisirLourd = (definition: string) => {
    const o = classementLourds?.objets.find((x) => x.definition === definition);
    if (!o) return;
    setChoisiLourd(definition);
    if (dans !== undefined || o.racine.length === 0) {
      setNoteControle(t("planche.lourds.imbrique", { nom: o.nom }));
      return;
    }
    const m = histRef.current.present.modele;
    const boites = o.racine.map((id) => boiteOccurrence(m, id)).filter((b): b is NonNullable<typeof b> => b !== null);
    setSelection([...o.racine]);
    if (boites.length) {
      const min = { x: Math.min(...boites.map((b) => b.min.x)), y: Math.min(...boites.map((b) => b.min.y)), z: Math.min(...boites.map((b) => b.min.z)) };
      const max = { x: Math.max(...boites.map((b) => b.max.x)), y: Math.max(...boites.map((b) => b.max.y)), z: Math.max(...boites.map((b) => b.max.z)) };
      vueRef.current?.cadrer({ min, max }, margesVue(racineRef.current));
    }
    const message = t("planche.lourds.choisi", { nom: o.nom, n: String(o.racine.length) });
    setNoteControle(message);
    setMessage(message);
    rafraichir();
  };
  /** « Réduire le maillage » sur la ligne choisie : sa première occurrence de la racine sélectionnée, panneau du cas 4. */
  const reduireLourd = (): (() => void) | null => {
    const o = choisiLourd ? classementLourds?.objets.find((x) => x.definition === choisiLourd) : undefined;
    const occ = dans === undefined ? o?.racine[0] : undefined;
    if (!o || occ === undefined || readOnly) return null;
    return () => {
      setSelection([occ]);
      setPanneau("reduire-maillage");
      setMessage(t("planche.reduire-maillage.intro"));
      rafraichir();
    };
  };
  const nomObjetSolide = (id: string) => {
    const m = hist.present.modele;
    const occ = m.racine.occurrences[id];
    if (!occ) return t("planche.controle.objet");
    const def = m.definitions[occ.definition];
    const nom = occ.nom || def?.nom || t("planche.controle.objet");
    if (def?.genre !== "composant") return t("planche.solide.objet.groupe", { nom });
    const n = Object.values(m.racine.occurrences).filter((x) => x.definition === occ.definition).length;
    return n > 1 ? t("planche.solide.objet.occurrences", { nom, n: String(n) }) : t("planche.solide.objet.composant", { nom });
  };
  const disponibiliteCommandeControle = (id: IdCommandeControle) =>
    disponibiliteControle(id, {
      aNettoyer: id === "nettoyer" && rapportNettoyage !== null && !rienANettoyer(rapportNettoyage, choixNettoyage),
      dansObjet: dans !== undefined,
      lecture: readOnly,
      // Panneau fermé : le relevé est fait à la demande du parcours.
      defauts: parcoursFondDao ? pointsDao.length : panneau === "controle" ? defautsControle.length : 1,
      corrigeable: parcoursFondDao ? pointDaoCourant?.genre === "ecart" : dans === undefined && defautCourant?.correction !== undefined,
      objetsSelectionnes: objetsSelectionnes.length,
    });
  /** Cadre la vue sur un défaut et sélectionne ce qui le porte. */
  const montrerDefaut = (i: number, liste = defautsControle) => {
    const d = liste[i];
    setIndiceControle(i);
    if (!d) return;
    setSelection([...d.ids]);
    const r = 0.6;
    vueRef.current?.cadrer({ min: { x: d.position.x - r, y: d.position.y - r, z: d.position.z - r }, max: { x: d.position.x + r, y: d.position.y + r, z: d.position.z + r } }, margesVue(racineRef.current));
    setNoteControle(null);
    rafraichir();
  };
  const changerSeuilsControle = (r: Partial<ReglagesControle>) => operer(t("planche.controle.seuils"), (m) => ({ modele: changerReglagesControle(m, r).modele }));
  const executerControle = (id: IdCommandeControle) => {
    if (!disponibiliteCommandeControle(id).disponible) return;
    if (id === "controler") {
      setNoteControle(null);
      setVueControle("releve");
      setPanneau("controle");
      const m = histRef.current.present.modele;
      if (batimentPresent(m)) setMessage(t("planche.controle.batiment.note.releve", { batiment: String(releverBatiment(m).length), dessin: String(releverDefauts(m).length) }));
      return;
    }
    if ((id === "defaut-suivant" || id === "defaut-precedent") && parcoursFondDao) {
      montrerPointDao(indiceDefaut(pointsDao.length, indiceFondDao, id === "defaut-suivant" ? 1 : -1));
      return;
    }
    if (id === "corriger-defaut" && parcoursFondDao) {
      const q = pointDaoCourant;
      if (!q || q.genre !== "ecart") return;
      const cible = cibleFondDao;
      const faces = optionsDao.faces;
      operer(t("planche.fond-dao.souder-ecart"), (m) => {
        const r = souderEcartFondDao(m, q, { faces }, cible);
        const message = t("planche.fond-dao.note.ecart");
        setNoteControle(message);
        return { modele: r.modele, message };
      });
      // Le relevé change : le point suivant prend la même place dans la liste.
      setIndiceFondDao((i) => Math.min(i, Math.max(-1, pointsDao.length - 2)));
      return;
    }
    if (id === "defaut-suivant" || id === "defaut-precedent") {
      setVueControle("releve");
      setPanneau("controle");
      const liste = panneau === "controle" ? defautsControle : releverDefauts(histRef.current.present.modele);
      const i = indiceDefaut(liste.length, indiceControle, id === "defaut-suivant" ? 1 : -1);
      if (i < 0) setNoteControle(t("planche.controle.aucun-defaut"));
      montrerDefaut(i, liste);
      return;
    }
    if (id === "corriger-defaut") {
      const d = defautCourant;
      if (!d) return;
      operer(t("planche.controle.corriger-defaut"), (m) => {
        const r = corrigerDefaut(m, d);
        const message = t("planche.controle.note.corrige");
        setNoteControle(message);
        return { modele: r.modele, selection: [], message };
      });
      // Le relevé change : le défaut suivant prend la même place dans la liste.
      setIndiceControle((i) => Math.min(i, Math.max(-1, defautsControle.length - 2)));
      return;
    }
    if (id === "objets-lourds") {
      setNoteControle(null);
      setVueControle("releve");
      setPanneau("controle");
      // La section se montre une fois le panneau rendu.
      requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector("[data-planche-lourds]")?.scrollIntoView({ block: "nearest" })));
      return;
    }
    if (id === "reparer-solide") {
      if (panneau !== "controle" || vueControle !== "solide") {
        setNoteControle(null);
        setVueControle("solide");
        setPanneau("controle");
        return;
      }
      const cible = cibleSolide;
      if (cible === undefined) return;
      const motifs = motifsSolide;
      operer(t("planche.controle.reparer-solide"), (m) => {
        try {
          const r = reparerSolide(m, cible, motifs);
          const b = r.bilan;
          const message = t("planche.solide.note", { soudures: String(b.soudures), trous: String(b.trous), interieures: String(b.interieures), isolees: String(b.isolees), retournees: String(b.retournees) });
          setNoteControle(message);
          return { modele: r.modele, message };
        } catch (e) {
          if (!(e instanceof ReparationRefusee)) throw e;
          const message = t("planche.solide.refus", { motif: motifResteSolide(e.reste) });
          setNoteControle(message);
          return { modele: m, message };
        }
      });
      return;
    }
    if (id === "pieces-permis") {
      setNoteControle(null);
      setVueControle("pieces");
      setPanneau("controle");
      return;
    }
    // F06, lot 1 : la cote d'aplatissement se relève d'un clic dans la vue (outil de pointage), panneau ouvert.
    if (id === "designer-cote-fond-dao") {
      if (panneau !== "controle" || vueControle !== "fond-dao") {
        setVueControle("fond-dao");
        setPanneau("controle");
      }
      choisirOutil(ID_COTE_FOND_DAO);
      return;
    }
    if (id === "preparer-fond-dao" || id === "fusionner-volumes") {
      if (panneau !== "controle" || vueControle !== "fond-dao") {
        setNoteControle(null);
        setVueControle("fond-dao");
        setPanneau("controle");
        return;
      }
      if (id === "preparer-fond-dao") {
        const cible = cibleFondDao;
        operer(t("planche.controle.preparer-fond-dao"), (m) => {
          const r = preparerFondDao(m, optionsDao, cible);
          const message = t("planche.fond-dao.note", { aplatis: String(r.bilan.aplatis), soudures: String(r.bilan.soudures), faces: String(r.bilan.faces) });
          setNoteControle(message);
          return { modele: r.modele, message };
        });
        return;
      }
      const objets = objetsSelectionnes;
      operer(t("planche.controle.fusionner-volumes"), (m) => {
        const r = fusionnerVolumes(m, objets);
        const message = t("planche.volumes.note", { faces: String(r.faces) });
        setNoteControle(message);
        return { modele: r.modele, selection: [r.occurrence], message };
      });
      return;
    }
    operer(t("planche.controle.nettoyer"), (m) => {
      const n = nettoyerModele(m, choixNettoyage);
      const total = Object.values(n.retires).reduce((a, b) => a + b, 0);
      const message = t("planche.controle.note.nettoye", { total: String(total) });
      setNoteControle(message);
      return { modele: n.modele, selection: [], message };
    });
  };
  const selectionnerNonSolides = () => {
    const ids = objetsNonSolides(histRef.current.present.modele);
    setSelection(ids);
    setNoteControle(t("planche.controle.note.selection", { nombre: String(ids.length) }));
    rafraichir();
  };
  /** Extension « Emplacement » : position saisie de la Planche (réglage enregistré avec elle) ; les ombres la suivent. */
  const emplacement: Emplacement | null = annotationsDe(hist.present.modele.annotations).reglages?.emplacement ?? null;
  // L'emplacement ne pilote les ombres que si son extension est active ; la réactiver réapplique latitude et nord.
  const emplacementActif = emplacement && !masquees.has("panneau:emplacement") ? emplacement : null;
  const [noteEmplacement, setNoteEmplacement] = useState<string | null>(null);
  // --- Terrain du site depuis GeoData (cas 4, lot C3, étape 1 : D6-F8-040, D6-S-005, D6-S-009 ; point 50) ---------------
  // Réglages et lecture : état d'interface ; le terrain posé (un pas) garde sa source sur son groupe verrouillé.
  const [saisieTerrain, setSaisieTerrain] = useState<SaisieTerrain>({ largeur: "120,00", profondeur: "80,00", pas: "2,00", produit: "MNT", pasCotes: "8,00" });
  const [sourceTerrainCentre, setSourceTerrainCentre] = useState<SourceTerrainLue | null>(null);
  const [progressionTerrain, setProgressionTerrain] = useState<{ n: number; total: number } | null>(null);
  const [erreurTerrain, setErreurTerrain] = useState<string | null>(null);
  const [noteTerrain, setNoteTerrain] = useState<string | null>(null);
  const nombreSaisi = (s: string) => Number(s.trim().replace(",", "."));
  const parametresTerrain = (): ParametresTerrainSite => ({ largeur: nombreSaisi(saisieTerrain.largeur), profondeur: nombreSaisi(saisieTerrain.profondeur), pas: nombreSaisi(saisieTerrain.pas), produit: saisieTerrain.produit });
  const planTerrain = planTerrainSite(emplacement, parametresTerrain());
  const terrainCharge = terrainSiteDe(hist.present.modele);
  const zeroTerrain = (): number | null => plancheDe(indexRef.current).altitudeRef ?? null;
  const systemeVerticalTerrain = annotationsDe(hist.present.modele.annotations).reglages?.pointDeBase?.systemeVertical ?? null;
  const separateurTerrain = LANGUE_INTERFACE === "en" ? "." : ",";
  const motTerrain = (x: number, d = 2) => x.toFixed(d).replace(".", separateurTerrain);
  const messageErreurTerrain = (e: unknown): string => {
    if (e instanceof ErreurTerrainGeoData) return t(e.code === "trop-grand" ? "planche.terrain.erreur.serveur-trop-grand" : `planche.terrain.erreur.${e.code}`);
    return t("planche.terrain.erreur.serveur");
  };
  /** Un MNS couvre-t-il le centre de l'emprise ? (pour dire « aucun MNT ici ; MNS disponible », recette F09). */
  const mnsAuCentre = async (): Promise<boolean> => {
    if (!emplacement) return false;
    try {
      const r = await lireAltitudeGeoData(emplacement.longitude, emplacement.latitude, "MNS");
      return r.source !== null;
    } catch {
      return false;
    }
  };
  const [mnsSeulCentre, setMnsSeulCentre] = useState(false);
  // Source au centre de l'emprise, lue à l'ouverture du panneau (et quand le produit change) pour la montrer avant le chargement.
  useEffect(() => {
    if (panneau !== "terrain-site" || !emplacement) return;
    let vivant = true;
    setMnsSeulCentre(false);
    lireAltitudeGeoData(emplacement.longitude, emplacement.latitude, saisieTerrain.produit)
      .then(async (r) => {
        if (!vivant) return;
        setSourceTerrainCentre(r.source);
        if (!r.source && saisieTerrain.produit === "MNT") {
          const mns = await mnsAuCentre();
          if (vivant) setMnsSeulCentre(mns);
        }
      })
      .catch(() => vivant && setSourceTerrainCentre(null));
    return () => {
      vivant = false;
    };
  }, [panneau, emplacement?.latitude, emplacement?.longitude, saisieTerrain.produit]); // eslint-disable-line react-hooks/exhaustive-deps
  // Emprise dessinée dans la vue tant que le panneau est ouvert.
  useEffect(() => {
    const v = vueRef.current;
    if (!v) return;
    const p = parametresTerrain();
    v.poserEmpriseTerrain(panneau === "terrain-site" && planTerrain.ok ? { largeur: p.largeur, profondeur: p.profondeur } : null);
  }, [panneau, saisieTerrain.largeur, saisieTerrain.profondeur, saisieTerrain.pas, planTerrain.ok]); // eslint-disable-line react-hooks/exhaustive-deps
  const chargerTerrain = async () => {
    if (readOnly || progressionTerrain) return;
    const p = parametresTerrain();
    const plan = planTerrainSite(emplacement, p);
    if (!plan.ok) return setErreurTerrain(t(`planche.terrain.erreur.${plan.erreur}`, { n: String(plan.points ?? 0), max: String(PLAFOND_POINTS_TERRAIN_SITE) }));
    const zero = zeroTerrain();
    if (zero === null) return setErreurTerrain(t("planche.terrain.erreur.zero"));
    if (!systemeVerticalTerrain?.trim()) return setErreurTerrain(t("planche.terrain.erreur.vertical-absent"));
    setErreurTerrain(null);
    setNoteTerrain(null);
    setProgressionTerrain({ n: 0, total: plan.lignes.length });
    // La réponse appartient à la Planche qui l'a demandée : si une autre est ouverte entre-temps, rien n'y est posé.
    const demandeur = indexRef.current.courante;
    let lu: Awaited<ReturnType<typeof lireRangs>>;
    try {
      lu = await lireRangs(plan.lignes, p.pas, p.produit, (n) => setProgressionTerrain({ n, total: plan.lignes.length }));
    } catch (e) {
      setProgressionTerrain(null);
      if (indexRef.current.courante !== demandeur) return;
      return setErreurTerrain(messageErreurTerrain(e));
    }
    setProgressionTerrain(null);
    if (indexRef.current.courante !== demandeur) return;
    const refus = controlerReferences(lu.sources, systemeVerticalTerrain);
    if (refus) {
      const ref = lu.sources.map(referenceVerticaleDe).find((x) => x) ?? t("planche.terrain.non-declare");
      return setErreurTerrain(t(`planche.terrain.erreur.${refus}`, { ref, systeme: systemeVerticalTerrain }));
    }
    const e = emplacement!;
    const c = construireTerrainSite(e, lu.rangs, zero, p.pas);
    if (!c.ok) {
      // Recette F09 : sur un lieu couvert seulement par un MNS, « GeoData ne couvre pas ce lieu » serait inexact.
      if (c.erreur === "vide" && p.produit === "MNT" && (await mnsAuCentre())) return setErreurTerrain(t("planche.terrain.erreur.vide-mns"));
      return setErreurTerrain(t(`planche.terrain.erreur.${c.erreur}`));
    }
    const nom = t(`planche.terrain.nom.${p.produit}`);
    const info = { produit: p.produit, largeur: p.largeur, profondeur: p.profondeur, pas: p.pas, zero, systemeVertical: (systemeVerticalTerrain ?? "").trim(), referenceVerticale: lu.sources.map(referenceVerticaleDe).filter((x): x is string => !!x).join(", "), sources: lu.sources, points: c.points, lacunes: c.lacunes, triangles: c.faces.length, charge: new Date().toISOString() };
    const message = t("planche.terrain.statut.charge", { nom, triangles: String(c.faces.length), lacunes: String(c.lacunes) });
    operer(t("planche.terrain.titre"), (m) => {
      const r = poserTerrainSite(m, c.faces, info, nom);
      return { modele: r.modele, selection: [], message };
    });
    setNoteTerrain(message);
  };
  const poserGrilleTerrain = () => {
    if (readOnly) return;
    const pas = nombreSaisi(saisieTerrain.pasCotes);
    const r = poserGrilleCotesTerrain(histRef.current.present.modele, pas);
    if (!r.ok) return setErreurTerrain(t(r.erreur === "terrain" ? "planche.terrain.erreur.terrain" : r.erreur === "trop-grand" ? "planche.terrain.erreur.trop-grand" : "planche.terrain.erreur.reglage", { n: "", max: String(PLAFOND_POINTS_TERRAIN_SITE / 10) }));
    // Un point non coté tombe dans une lacune seulement si le terrain en a ; sinon il est hors du terrain chargé.
    const lacunesTerrain = terrainSiteDe(histRef.current.present.modele)?.info.lacunes ?? 0;
    const message = t("planche.terrain.statut.grille", { pas: motTerrain(pas), n: String(r.cotes), omises: r.omises ? t(lacunesTerrain > 0 ? "planche.terrain.statut.omises" : "planche.terrain.statut.hors", { n: String(r.omises) }) : "" });
    setErreurTerrain(null);
    setNoteTerrain(message);
    operer(t("planche.terrain.grille.nom"), () => ({ modele: r.modele, message }));
  };
  /** Altitude au point cliqué : sur le terrain chargé, sinon demandée à GeoData ; cote de niveau NGF posée en un pas. */
  const altitudeAuPointClique = async (point: Vec3) => {
    const m = histRef.current.present.modele;
    const zero = zeroTerrain();
    const a = altitudeTerrainSite(m, point.x, point.y);
    let z: number | null = a?.z ?? null;
    let source = a ? t("planche.terrain.altitude.terrain", { version: a.info.sources.map((s) => s.titre ?? s.versionId).join(", "), ref: a.info.referenceVerticale }) : "";
    const demandeur = indexRef.current.courante;
    if (z === null && emplacement && zero !== null) {
      try {
        const [lon, lat] = depuisDessin(emplacement, point.x, point.y);
        const r = await lireAltitudeGeoData(lon, lat, terrainCharge?.info.produit ?? saisieTerrain.produit);
        if (indexRef.current.courante !== demandeur) return;
        if (r.altitude !== null && r.source && !controlerReferences([r.source], systemeVerticalTerrain)) {
          z = r.altitude - zero;
          source = t("planche.terrain.altitude.geodata", { version: r.source.titre ?? r.source.versionId, ref: referenceVerticaleDe(r.source) ?? "" });
        }
      } catch {
        // GeoData injoignable : l'altitude reste non évaluée, dite ci-dessous.
      }
    }
    // Lue sur le terrain chargé : le zéro et le système vertical sont ceux du chargement (aucune conversion depuis) ;
    // lue dans GeoData au point : ceux du moment, contrôlés ci-dessus.
    const zeroCote = a ? a.info.zero : zero;
    if (z === null || zeroCote === null) {
      setNoteTerrain(null);
      return setErreurTerrain(t("planche.terrain.altitude.hors"));
    }
    if (readOnly) return;
    const p = { x: point.x, y: point.y, z };
    const systeme = (a ? (a.info.systemeVertical ?? systemeVerticalTerrain) : systemeVerticalTerrain)?.trim() ?? "";
    const message = t("planche.terrain.altitude.posee", { ngf: motTerrain(zeroCote + z), systeme, source });
    setErreurTerrain(null);
    setNoteTerrain(message);
    operer(t("planche.terrain.altitude.nom"), (mm) => {
      const r = modifierAnnotations(mm, (an, id) => {
        const cid = id("c");
        an.cotes[cid] = { id: cid, genre: "niveau", point: p, reference: "ngf", altitudeZero: zeroCote, ...(systeme ? { systeme } : {}), position: { x: p.x + 1, y: p.y + 1, z: p.z } };
      });
      return { modele: r.modele, message };
    });
  };
  const executerTerrain = (id: IdCommandeTerrain) => {
    const d = disponibiliteTerrain(id, { terrain: !!terrainSiteDe(histRef.current.present.modele), lecture: readOnly });
    if (id === "terrain-site") {
      if (panneau === "terrain-site") return setPanneau(null);
      setErreurTerrain(null);
      setNoteTerrain(null);
      setPanneau("terrain-site");
      const p = parametresTerrain();
      setMessage(t("planche.terrain.statut.apercu", { l: motTerrain(p.largeur), p: motTerrain(p.profondeur), pas: motTerrain(p.pas) }));
      return;
    }
    setPanneau("terrain-site");
    if (!d.disponible) return setErreurTerrain(t(d.motif ?? "planche.terrain.motif.terrain"));
    if (id === "altitude-terrain") {
      if (outilRef.current === ID_ALTITUDE_TERRAIN) return choisirOutil("selection");
      setErreurTerrain(null);
      choisirOutil(ID_ALTITUDE_TERRAIN);
      return;
    }
    poserGrilleTerrain();
  };
  // Ctrl+molette dans la vue : pas de la grille (×1,25 ou ÷1,25), tant que le panneau est ouvert.
  useEffect(() => {
    const h = hoteRef.current;
    if (!h || panneau !== "terrain-site") return;
    const molette = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      e.stopPropagation();
      setSaisieTerrain((s) => {
        const pas = nombreSaisi(s.pas);
        if (!(pas > 0)) return s;
        const nouveau = Math.max(0.05, e.deltaY < 0 ? pas / 1.25 : pas * 1.25);
        return { ...s, pas: nouveau.toFixed(2).replace(".", separateurTerrain) };
      });
    };
    h.addEventListener("wheel", molette, { capture: true, passive: false });
    return () => h.removeEventListener("wheel", molette, { capture: true });
  }, [panneau]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    majOptions(emplacementActif ? { latitude: emplacementActif.latitude, nord: emplacementActif.nord } : { nord: 0 });
  }, [emplacementActif?.latitude, emplacementActif?.nord, emplacementActif === null, majOptions]);
  const poserEmplacement = (e: Emplacement | null, message: string) =>
    operer(t("planche.emplacement.ouvrir"), (m) => {
      setNoteEmplacement(message);
      return {
        modele: modifierAnnotations(m, (a) => {
          const { emplacement: _ancien, ...reste } = a.reglages ?? REGLAGES_DEFAUT;
          a.reglages = e ? { ...reste, emplacement: e } : reste;
        }).modele,
        message,
      };
    });
  // Cas 2, lot 5 (n° 92 et 105) : heure légale des ombres. Le fuseau de l'Emplacement donne le décalage à la date choisie
  // (heure d'été comprise) ; sans fuseau ou sans Emplacement, les ombres restent à l'heure solaire.
  const fuseaux = useMemo(() => fuseauxDuNavigateur(), []);
  const fuseauActif = emplacementActif?.fuseau ?? null;
  useEffect(() => {
    const { mois, jour } = dateDuRang(options.annee, options.jour);
    majOptions({ longitude: emplacementActif ? emplacementActif.longitude : null, decalage: fuseauActif ? decalageLegal(fuseauActif, options.annee, mois, jour, options.heure) : null });
  }, [emplacementActif?.longitude, emplacementActif === null, fuseauActif, options.annee, options.jour, options.heure, majOptions]);
  const poserFuseau = (fuseau: string | null) => {
    if (!emplacement) return;
    const { fuseau: _ancien, ...reste } = emplacement;
    nordSaisiRef.current = true;
    poserEmplacement(fuseau ? { ...reste, fuseau } : reste, t("planche.emplacement.note.enregistre"));
  };
  // Écart 5 (maquette validée le 28 novembre 2026) : le nord vrai modifié dans Ombres est celui de l'Emplacement.
  const poserNord = (nord: number) => {
    if (!emplacement) return;
    nordSaisiRef.current = true;
    poserEmplacement({ ...emplacement, nord }, t("planche.emplacement.note.enregistre"));
  };
  // Cas 2, lot 5 (n° 110) : course solaire depuis le point cliqué, masques formés par les objets de la Planche.
  // Famille F17, lots 1 et 2 (point 34, 29 novembre 2026) : étude solaire, série d'images, diagramme solaire 3D.
  const executerSoleil = (id: IdCommandeSoleil) => {
    if (id === "course-solaire") {
      setPanneau("ombres");
      choisirOutil(ID_COURSE_SOLAIRE);
      return;
    }
    const d = disponibiliteSoleil(id, etatSoleil());
    if (!d.disponible) {
      if (d.motif) setMessage(t(d.motif));
      return;
    }
    if (id === "etude-solaire") {
      setPanneau("ombres");
      creerEtudeSolaire();
    } else if (id === "exporter-serie-soleil") {
      setPanneau("scenes");
      void exporterSerieSoleil();
    } else if (id === "diagramme-solaire-3d") {
      setPanneau("ombres");
      setDiagrammeAffiche(true);
      choisirOutil(ID_DIAGRAMME_SOLAIRE);
    } else poserDiagramme();
  };
  const [courseSolaireCalc, setCourseSolaireCalc] = useState<ResultatCourseSolaire | null>(null);
  const [courseJournee, setCourseJournee] = useState(true);
  const dernierPointObserve = useRef<Vec3 | null>(null);
  surPointObserveRef.current = (point) => {
    // Cas 4, lot C3, étape 1 : l'outil Altitude au point reçoit aussi le point cliqué.
    if (outilRef.current === ID_ALTITUDE_TERRAIN) return void altitudeAuPointClique(point);
    dernierPointObserve.current = point;
    const o = vueRef.current?.lireOptions() ?? options;
    const fuseau = emplacementActif?.fuseau ?? null;
    setCourseSolaireCalc(
      courseSolaire({
        point,
        maillages: maillagesPlanche(histRef.current.present.modele),
        annee: o.annee,
        latitude: o.latitude,
        longitude: emplacementActif ? emplacementActif.longitude : null,
        nord: o.nord,
        decalage: fuseau ? (mois, jour) => decalageLegal(fuseau, o.annee, mois, jour, 12) : null,
        journee: courseJournee ? dateDuRang(o.annee, o.jour) : null,
      }),
    );
  };
  // La course ouverte suit la case « Ajouter la date des Ombres » et la date des Ombres.
  useEffect(() => {
    if (courseSolaireCalc && dernierPointObserve.current) surPointObserveRef.current(dernierPointObserve.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseJournee, options.jour, options.annee]);

  // — Étude solaire (lot 1) : dates et heures, puis une scène par date et par heure depuis la vue courante, en un pas.
  const [etude, setEtude] = useState<{ dates: readonly DateEtude[]; de: number; a: number; pas: number }>({ dates: DATES_ETUDE_DEFAUT, de: 9, a: 17, pas: 2 });
  const [noteEtude, setNoteEtude] = useState<string | null>(null);
  const planEtude = planEtudeSolaire({ ...etude, annee: options.annee });
  const refusEtude = (r: { refus: "dates" | "heures" | "pas" | "trop" }) => t(`planche.f17.refus.${r.refus}`, { max: String(MAX_SCENES_ETUDE) });
  const creerEtudeSolaire = () => {
    const o = vueRef.current?.lireOptions() ?? options;
    const plan = planEtudeSolaire({ ...etude, annee: o.annee });
    if (!plan.ok) {
      setNoteEtude(refusEtude(plan));
      return;
    }
    operer(t("planche.f17.etude-solaire"), (m) => {
      const v = vueRef.current;
      if (!v) return null;
      const cam = v.etatCamera();
      // Une scène déjà présente du même nom est gardée, pas remplacée.
      const existants = new Set(Object.values(m.annotations?.scenes ?? {}).map((s) => s.nom));
      const nouvelles = plan.entrees.filter((e) => !existants.has(nomSceneEtude(e.mois, e.jour, e.heure)));
      const gardees = plan.entrees.length - nouvelles.length;
      if (nouvelles.length === 0) {
        const note = t("planche.f17.etude.toutes-gardees", { g: String(gardees) });
        setNoteEtude(note);
        setMessage(note);
        return null;
      }
      const etat = capturerEtatScene(m, o.modeFace);
      const r = ajouterScenes(
        m,
        nouvelles.map((e) => ({ nom: nomSceneEtude(e.mois, e.jour, e.heure), position: cam.position, cible: cam.cible, champDeVision: cam.champDeVision, projection: cam.projection, ombres: true, etat, soleil: { jour: e.rang, heure: e.heure, annee: o.annee } })),
      );
      const note = t("planche.f17.etude.creees", { n: String(nouvelles.length), g: String(gardees) });
      setNoteEtude(note);
      return { modele: r.modele, message: note };
    });
  };

  // — Série d'images (lot 1) : scènes cochées (toutes par défaut), une image PNG par scène dans un seul .zip.
  const [scenesExclues, setScenesExclues] = useState<ReadonlySet<string>>(() => new Set());
  const scenesCochees = Object.values(hist.present.modele.annotations?.scenes ?? {}).filter((s) => !scenesExclues.has(s.id));
  const etatSoleil = () => ({ lecture: readOnly, scenesCochees: scenesCochees.length, emplacement: !!emplacementActif });
  /** Pied d'image : date et heure (légale avec fuseau et décalage, sinon solaire), lieu, position, nord, soleil. */
  const piedImage = (o: OptionsAffichage): [string, string] => {
    const { annee, jour, heure } = o;
    const { mois, jour: j } = dateDuRang(annee, jour);
    const fuseau = fuseauActif;
    const decalage = o.decalage ?? null;
    const date = nomDateCompleteF17(annee, mois, j);
    const h = texteHeureEtude(heure);
    const signe = (m: number) => `${m < 0 ? "−" : "+"}${Math.floor(Math.abs(m) / 60)}${Math.abs(m) % 60 ? `:${String(Math.abs(m) % 60).padStart(2, "0")}` : ""}`;
    const l1 = fuseau && decalage !== null ? t("planche.f17.pied.legale", { date, heure: h, fuseau, decalage: signe(decalage) }) : t("planche.f17.pied.solaire", { date, heure: h });
    const sol = positionSoleil({ annee, mois, jour: j, heure, decalageMinutes: decalage, latitude: o.latitude, longitude: o.longitude ?? null });
    const lieu = emplacementActif?.lieu?.trim() || t("planche.f17.pied.lieu-inconnu");
    const position = emplacementActif
      ? `${nombreF17(Math.abs(emplacementActif.latitude), 2)}° ${emplacementActif.latitude >= 0 ? "N" : "S"}, ${nombreF17(Math.abs(emplacementActif.longitude), 2)}° ${emplacementActif.longitude >= 0 ? "E" : (LANGUE_INTERFACE === "en" ? "W" : "O")}`
      : t("planche.f17.pied.position-inconnue");
    const nord = nombreF17(o.nord, o.nord % 1 === 0 ? 0 : 1);
    const l2 = sol.hauteur > 0 ? t("planche.f17.pied.lieu", { lieu, position, nord, azimut: nombreF17(sol.azimut, 0), hauteur: nombreF17(sol.hauteur, 0) }) : t("planche.f17.pied.nuit", { lieu, position, nord });
    return [l1, l2];
  };
  const avecPied = async (image: Blob, lignes: [string, string]): Promise<Blob | null> => {
    const bmp = await createImageBitmap(image);
    const echelle = Math.max(1, bmp.width / 1200);
    const bande = Math.round(64 * echelle);
    const c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height + bande;
    const g = c.getContext("2d");
    if (!g) return null;
    g.drawImage(bmp, 0, 0);
    g.fillStyle = "#1f2a26";
    g.fillRect(0, bmp.height, c.width, bande);
    g.fillStyle = "#ffffff";
    g.font = `600 ${Math.round(17 * echelle)}px system-ui, sans-serif`;
    g.fillText(lignes[0], Math.round(20 * echelle), bmp.height + Math.round(26 * echelle));
    g.font = `400 ${Math.round(15 * echelle)}px system-ui, sans-serif`;
    g.fillStyle = "#d8e0dc";
    g.fillText(lignes[1], Math.round(20 * echelle), bmp.height + Math.round(50 * echelle));
    return new Promise((resolve) => c.toBlob((b) => resolve(b), "image/png"));
  };
  const nomImageScene = (nom: string) => `${nom.replace(/,\s*/g, "_").replace(/:/g, "h").replace(/[^\p{L}\p{N}_.-]+/gu, "-").replace(/^-+|-+$/g, "") || "scene"}.png`;
  const exporterSerieSoleil = async () => {
    const v = vueRef.current;
    if (!v || scenesCochees.length === 0) return;
    const cam = v.etatCamera();
    const o0 = v.lireOptions();
    const entrees: { nom: string; donnees: Uint8Array }[] = [];
    const pris = new Set<string>();
    let echec: string | null = null;
    try {
      for (const s of scenesCochees) {
        const annee = s.soleil?.annee ?? o0.annee;
        const heure = s.soleil?.heure ?? o0.heure;
        const rang = s.soleil?.jour ?? o0.jour;
        const { mois, jour } = dateDuRang(annee, rang);
        const decalage = fuseauActif ? decalageLegal(fuseauActif, annee, mois, jour, heure) : null;
        v.appliquerScene(s);
        // Ne pas attendre l’effet React du panneau Ombres : le rendu hors écran est synchrone.
        v.majOptions({ annee, jour: rang, heure, decalage, longitude: emplacementActif?.longitude ?? null, ombres: s.ombres ?? o0.ombres });
        const pied = piedImage(v.lireOptions());
        // La lecture de la toile affichée peut être vide après le rendu.
        const { largeur, hauteur } = v.tailleVue();
        const brute = await v.captureDefinition(largeur, hauteur, false);
        const image = brute ? await avecPied(brute, pied) : null;
        if (!image) {
          echec = s.nom;
          break;
        }
        // Deux scènes du même nom : la seconde reçoit un numéro, aucune image n'en écrase une autre.
        let nom = nomImageScene(s.nom);
        for (let k = 2; pris.has(nom); k++) nom = nomImageScene(`${s.nom}-${k}`);
        pris.add(nom);
        entrees.push({ nom, donnees: new Uint8Array(await image.arrayBuffer()) });
      }
    } finally {
      // La vue revient à la caméra et au soleil d'avant : le modèle n'est pas modifié.
      v.appliquerScene(cam);
      v.majOptions(o0);
    }
    if (echec !== null) {
      setMessage(t("planche.f17.serie.echec", { nom: echec }));
      return;
    }
    const fichier = `${nomFichierPlanche()}-etude-solaire.zip`;
    telechargerFichier(new Blob([ecrireZip(entrees, new Date()) as BlobPart], { type: "application/zip" }), fichier);
    setMessage(t("planche.f17.serie.exportee", { n: String(entrees.length), fichier }));
  };

  // — Diagramme solaire 3D (lot 2) : affichage seul autour du point de base ; rayon par la poignée ou Mesures.
  const [diagrammeAffiche, setDiagrammeAffiche] = useState(false);
  const [rayonDiagramme, setRayonDiagramme] = useState(RAYON_DIAGRAMME_DEFAUT);
  surRayonDiagrammeRef.current = (r) => setRayonDiagramme(Math.min(RAYON_DIAGRAMME_MAX, Math.max(RAYON_DIAGRAMME_MIN, r)));
  const diagramme = (() => {
    const fuseau = emplacementActif?.fuseau ?? null;
    return diagrammeSolaire3D({
      rayon: rayonDiagramme,
      annee: options.annee,
      latitude: options.latitude,
      longitude: emplacementActif ? emplacementActif.longitude : null,
      nord: options.nord,
      decalage: fuseau ? (mois, jour) => decalageLegal(fuseau, options.annee, mois, jour, 12) : null,
      moment: { jour: options.jour, heure: options.heure },
      journeeChoisie: courseJournee,
    });
  })();
  const journeeDiagramme = diagramme.courses.find((c) => c.choisie) ?? null;
  const cleDiagramme = diagrammeAffiche ? JSON.stringify([rayonDiagramme, options.annee, options.jour, options.heure, options.latitude, options.nord, emplacementActif?.longitude ?? null, emplacementActif?.fuseau ?? null, courseJournee, LANGUE_INTERFACE]) : null;
  useEffect(() => {
    const v = vueRef.current;
    if (!v) return;
    if (!cleDiagramme) {
      v.poserDiagrammeSolaire(null);
      return;
    }
    const d = diagramme;
    const n = 96;
    const horizon = Array.from({ length: n + 1 }, (_, i) => ({ x: d.centre.x + d.rayon * Math.cos((2 * Math.PI * i) / n), y: d.centre.y + d.rayon * Math.sin((2 * Math.PI * i) / n), z: d.centre.z }));
    const { mois, jour } = dateDuRang(options.annee, options.jour);
    const cardinal = { N: "N", E: "E", S: "S", O: LANGUE_INTERFACE === "en" ? "W" : "O" } as const;
    const est = d.cardinaux.find((c) => c.nom === "E")?.point ?? { x: d.centre.x + d.rayon, y: d.centre.y, z: d.centre.z };
    v.poserDiagrammeSolaire({
      centre: d.centre,
      horizon,
      courses: d.courses.map((c) => ({ points: c.points, couleur: couleurCourse(c), pointille: !!c.choisie, texte: c.choisie ? t("planche.f17.diagramme.choisie", { date: nomDateF17(c.mois, c.jour) }) : nomDateF17(c.mois, c.jour) })),
      heures: d.heures.map((h) => ({ points: h.points, etiquette: h.etiquette, texte: `${h.heure} h` })),
      cardinaux: d.cardinaux.map((c) => ({ texte: cardinal[c.nom], point: c.point })),
      soleil: d.soleil ? { point: d.soleil, texte: t("planche.f17.diagramme.soleil", { date: nomDateF17(mois, jour), heure: texteHeureEtude(options.heure) }) } : null,
      poignee: { point: est, texte: t("planche.f17.diagramme.rayon", { r: nombreF17(d.rayon, d.rayon % 1 === 0 ? 0 : 2) }) },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleDiagramme]);
  /** Bouton d'une commande du soleil (panneaux Ombres et Scènes) : libellé court et raccourci, motif au survol si refusée. */
  const boutonSoleil = (id: IdCommandeSoleil, actif: boolean, principal = false) => {
    const c = COMMANDES_SOLEIL.find((x) => x.id === id)!;
    const d = disponibiliteSoleil(id, etatSoleil());
    return (
      <button key={id} type="button" className={principal ? "est-principal" : undefined} aria-pressed={actif} disabled={!d.disponible} title={d.disponible ? `${t(c.libelle)} (${afficherRaccourci(c.raccourci)})` : t(d.motif ?? "planche.debit.motif.lecture")} aria-label={t(c.libelle)} onClick={() => executerSoleil(id)} data-planche-commande={id}>
        <Pictogramme picto={c.picto} /> {t(c.court)} <span className="planche-f17-raccourci">{afficherRaccourci(c.raccourci)}</span>
      </button>
    );
  };
  // L'outil du rayon rendu (Échap, autre outil) : le diagramme reste affiché tant que la case est cochée.
  const poserDiagramme = () => {
    operer(t("planche.f17.poser-diagramme-solaire"), (m) => {
      const r = poserDiagrammeSolaire(m, diagramme);
      return { modele: r.modele, selection: [r.occurrence], message: t("planche.f17.diagramme.pose") };
    });
  };
  // Point de base du projet (cas 4 du catalogue, étape 2) : coordonnées projetées déclarées de l'origine, un pas d'historique.
  const pointDeBase = annotationsDe(hist.present.modele.annotations).reglages?.pointDeBase ?? null;
  const [notePointDeBase, setNotePointDeBase] = useState<string | null>(null);
  const poserPointDeBase = (p: PointDeBase | null) => {
    const message = t(p ? "planche.point-de-base.note.enregistre" : "planche.point-de-base.note.retire");
    operer(t("planche.point-de-base.ouvrir"), (m) => {
      setNotePointDeBase(message);
      return {
        modele: modifierAnnotations(m, (a) => {
          const { pointDeBase: _ancien, ...reste } = a.reglages ?? REGLAGES_DEFAUT;
          a.reglages = p ? { ...reste, pointDeBase: p } : reste;
        }).modele,
        message,
      };
    });
  };
  // Menu « Sites » (27 novembre 2026) : site de projet de la base dédiée, rattaché à la Planche courante. Sauvegarder y
  // écrit l'Emplacement (position, nord, altitude, lieu, source « Emplacement de la Planche ») ; Ouvrir et Importer posent
  // la position du site comme Emplacement (un pas d'historique : Annuler le retire) et activent l'extension au besoin.
  const SOURCE_EMPLACEMENT = "Emplacement de la Planche";
  // Nord non évalué : un site sans nord ouvert dans la Planche lui laisse 0° pour ses ombres, mais ce 0° n'est pas une
  // déclaration. Tant que la personne n'a pas enregistré l'Emplacement elle-même, Sauvegarder n'écrit pas un nord de 0°
  // dans un site qui n'en a pas : il y reste « non évalué » (réouverture de la Planche comprise).
  const nordSaisiRef = useRef(false);
  const nordSuppose = (nord: number) => !nordSaisiRef.current && nord === 0 && (sitesProjetRef.current?.site?.observations.nord ?? null) === null;
  const sitesProjetRef = useRef<{ site: { observations: { nord: unknown } } | null } | null>(null);
  const sitesProjet = useSitesProjet({
    lien: readOnly ? null : { genre: "planche", cible: indexPlanches.courante },
    etatModule: () => {
      if (!emplacement) return {};
      // Cas 2, lot 5 (n° 5) : le ±0,00 NGF unique d'abord ; à défaut, l'altitude reçue avec l'emplacement.
      const altitudeZero = plancheDe(indexRef.current).altitudeRef ?? emplacement.altitude;
      return {
        observations: {
          geographic: { longitude: emplacement.longitude, latitude: emplacement.latitude, source: SOURCE_EMPLACEMENT },
          ...(nordSuppose(emplacement.nord) ? {} : { nord: { valeur: emplacement.nord, source: SOURCE_EMPLACEMENT } }),
          ...(altitudeZero != null ? { altitudeReference: { valeur: altitudeZero, source: SOURCE_EMPLACEMENT } } : {}),
        },
        ...(emplacement.lieu ? { lieu: emplacement.lieu } : {}),
      };
    },
    onOuvert: (site) => {
      const e = emplacementDepuisSite(site, site.position);
      if (!e) {
        setMessage(t("planche.sites.note.sans-position", { nom: site.fiche.nom }));
        return;
      }
      const { nordEvalue, lieu, ...reste } = e;
      if (readOnly) return;
      if (!nordEvalue) nordSaisiRef.current = false;
      poserEmplacement({ ...reste, ...(lieu ? { lieu } : {}) }, t(nordEvalue ? "planche.sites.note.ouvert" : "planche.sites.note.nord-non-evalue", { nom: site.fiche.nom }));
      if (masquees.has("panneau:emplacement")) prefsSandbox.modifier({ ...prefsSandbox.preferences, extensions: basculerExtension(prefsSandbox.preferences.extensions, "emplacement", true) });
      setPanneau("emplacement");
    },
  });
  sitesProjetRef.current = sitesProjet;
  // Cas 2, lot 3 : pièces du permis et site avant émission (le site rattaché est lu dans la base dédiée par le menu Sites).
  const siteRattache = sitesProjet.site;
  const etatSite: EtatSite | null = useMemo(
    () => (siteRattache ? { rattache: true, parcelle: siteRattache.parcelle !== null, nord: siteRattache.observations.nord !== undefined, altitude: siteRattache.observations.altitudeReference !== undefined } : null),
    [siteRattache],
  );
  const reglesPieces = annotationsDe(hist.present.modele.annotations).reglages?.reglesPieces ?? null;
  const bilanPieces = useMemo(() => (panneau === "controle" && vueControle === "pieces" ? evaluerPieces(hist.present.modele, etatSite) : null), [panneau, vueControle, hist.present.modele, etatSite]);
  const lignesSite = useMemo(() => (panneau === "controle" && vueControle === "pieces" ? controlerSite(hist.present.modele, etatSite) : []), [panneau, vueControle, hist.present.modele, etatSite]);
  const chargerReglesPieces = (f: File) => {
    void f.text().then((texte) => {
      const lu = lireReglesPieces(texte, f.name);
      if ("erreur" in lu) {
        setNoteControle(lu.erreur);
        return;
      }
      // Interface ≠ base de données (D-GD-29) : le fichier est archivé tel quel en base (extension « Contrôle et nettoyage »)
      // avant d'être posé avec le modèle ; un refus d'archivage est montré, le fichier reste lisible.
      void archiverFichierExtension("controle", { nom: f.name, texte }).then((issue) => {
        const regles = issue.ok ? { ...lu.regles, archive: issue.archive } : { ...lu.regles, refusArchive: issue.motif };
        operer(t("planche.pieces.charger"), (m) => {
          const message = issue.ok ? t("planche.pieces.note.charge", { nom: f.name }) : t("planche.pieces.note.charge-sans-base", { nom: f.name, motif: t(`planche.pieces.motif.${issue.motif}` as "planche.pieces.motif.impossible") });
          setNoteControle(message);
          return { modele: poserReglesPieces(m, regles).modele, message };
        });
      });
    });
  };
  const localiserManqueSite = () => {
    const manque = lignesSite.find((l) => l.etat !== "present");
    if (!manque) {
      setNoteControle(t("planche.pieces.note.complet"));
      return;
    }
    if (manque.ligne === "nord" || manque.ligne === "altitude") {
      if (masquees.has("panneau:emplacement")) prefsSandbox.modifier({ ...prefsSandbox.preferences, extensions: basculerExtension(prefsSandbox.preferences.extensions, "emplacement", true) });
      setPanneau("emplacement");
      return;
    }
    setNoteControle(t(`planche.pieces.note.manque.${manque.ligne}` as "planche.pieces.note.manque.rattache"));
  };
  useEffect(() => {
    if (sitesProjet.note) setMessage(sitesProjet.note.texte);
  }, [sitesProjet.note]);
  // « Emplacements Projets » (27 novembre 2026) : emplacements enregistrés dans GeoData, lus à la demande, posés comme
  // Emplacement de la Planche (un pas d'historique : Annuler le retire).
  const [geodataListe, setGeodataListe] = useState<readonly EmplacementGeoDataLu[] | null>(null);
  const [geodataChargement, setGeodataChargement] = useState(false);
  const [geodataErreur, setGeodataErreur] = useState<string | null>(null);
  const chargerEmplacementsGeoData = () => {
    setGeodataChargement(true);
    setGeodataErreur(null);
    listerEmplacementsGeoData()
      .then(setGeodataListe, () => setGeodataErreur(t("planche.emplacement.geodata.erreur")))
      .finally(() => setGeodataChargement(false));
  };
  const appliquerEmplacementGeoData = (g: EmplacementGeoDataLu) => {
    poserEmplacement(g.emplacement, t("planche.emplacement.note.geodata", { lieu: g.emplacement.lieu ?? `${g.emplacement.latitude} ; ${g.emplacement.longitude}` }));
    // Cas 2, lot 5 (n° 5) : un seul ±0,00. L'altitude reçue avec l'emplacement le déclare s'il ne l'est pas encore ;
    // un ±0,00 déjà déclaré n'est jamais remplacé en silence.
    if (g.emplacement.altitude !== undefined && plancheDe(indexRef.current).altitudeRef == null) poserReferenceNiveaux(String(g.emplacement.altitude));
  };
  const appliquerGeoDataRef = useRef(appliquerEmplacementGeoData);
  appliquerGeoDataRef.current = appliquerEmplacementGeoData;
  // Adresse `/sandbox?emplacement-geodata=<id>` (bouton « Ouvrir dans Planche » de GeoData) : une fois le brouillon chargé,
  // l'emplacement est lu, posé et le panneau Emplacement s'ouvre ; le paramètre est retiré de l'adresse.
  const geodataAOuvrir = useRef(typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get(PARAMETRE_EMPLACEMENT_GEODATA));
  useEffect(() => {
    const id = geodataAOuvrir.current;
    if (!brouillonCharge || readOnly || !id) return;
    geodataAOuvrir.current = null;
    const adresse = new URL(window.location.href);
    adresse.searchParams.delete(PARAMETRE_EMPLACEMENT_GEODATA);
    window.history.replaceState(window.history.state, "", `${adresse.pathname}${adresse.search}${adresse.hash}`);
    setNoteEmplacement(null);
    setGeodataErreur(null);
    setOuvrirEmplacementGeoData(true);
    lireEmplacementGeoDataParId(id).then(
      (g) => appliquerGeoDataRef.current(g),
      (e: unknown) => setGeodataErreur(t(e instanceof ErreurEmplacementsGeoData && e.statut === 404 ? "planche.emplacement.geodata.introuvable" : "planche.emplacement.geodata.erreur")),
    );
  }, [brouillonCharge, readOnly]);
  // Ouverture depuis GeoData : l'extension « Emplacement » est activée si elle ne l'est pas (choix explicite de la personne,
  // réversible dans Personnaliser), une fois les préférences du compte lues, puis son panneau s'ouvre.
  const [ouvrirEmplacementGeoData, setOuvrirEmplacementGeoData] = useState(false);
  useEffect(() => {
    if (!ouvrirEmplacementGeoData || prefsSandbox.etat === "chargement") return;
    setOuvrirEmplacementGeoData(false);
    if (masquees.has("panneau:emplacement")) prefsSandbox.modifier({ ...prefsSandbox.preferences, extensions: basculerExtension(prefsSandbox.preferences.extensions, "emplacement", true) });
    setPanneau("emplacement");
  }, [ouvrirEmplacementGeoData, prefsSandbox, masquees]);
  /** Arête sélectionnée seule et non verticale : l'angle du nord qu'elle donnerait, sinon `null`. */
  const nordDeLaSelection = (): number | null => {
    const sel = vue.selection ?? selectionRef.current;
    if (sel.length !== 1) return null;
    const c = contexteDe(hist.present.modele, dans);
    const a = c.aretes[sel[0]!];
    const p = a ? c.sommets[a.a]?.position : undefined;
    const q = a ? c.sommets[a.b]?.position : undefined;
    if (!p || !q) return null;
    const M = dans !== undefined ? matriceMonde(hist.present.modele, dans) : null;
    return nordDepuisArete(M ? appliquerMatrice(M, p) : p, M ? appliquerMatrice(M, q) : q, emplacement?.nord ?? 0);
  };
  const disponibiliteCommandeEmplacement = (id: IdCommandeEmplacement) => disponibiliteEmplacement(id, { arete: id === "nord-arete" && nordDeLaSelection() !== null, position: emplacement !== null, lecture: readOnly });
  const executerEmplacement = (id: IdCommandeEmplacement) => {
    if (!disponibiliteCommandeEmplacement(id).disponible) return;
    if (id === "emplacement") {
      setNoteEmplacement(null);
      setPanneau("emplacement");
    } else if (id === "afficher-nord") majOptions({ flecheNord: !options.flecheNord });
    else if (id === "point-de-base") {
      setNotePointDeBase(null);
      setPanneau("emplacement");
      // La section est en bas du panneau : elle est amenée à la vue et son premier champ reçoit le focus.
      window.setTimeout(() => {
        const champ = document.querySelector<HTMLInputElement>("[data-planche-point-de-base-champ='e']");
        champ?.scrollIntoView({ block: "nearest" });
        champ?.focus();
      }, 0);
    }
    else {
      const nord = nordDeLaSelection();
      if (nord === null) return;
      // Aucune coordonnée n'est inventée : le nord ne s'enregistre que sur une position déjà saisie.
      if (!emplacement) return;
      poserEmplacement({ ...emplacement, nord }, t("planche.emplacement.note.nord", { angle: nord.toLocaleString(LOCALE, { maximumFractionDigits: 1 }) }));
      majOptions({ flecheNord: true });
    }
  };
  /**
   * Niveaux d'étage (cas 4 du catalogue, étape 1) : niveaux du document, niveau choisi dans le panneau, niveau de
   * travail (plan de travail à son altitude, nouveaux objets rattachés : `niveauTravailRef`, lu par `poserHistorique`).
   * Le niveau de référence est celui de la Planche (index des Planches) : l'altitude NGF du ±0,00.
   */
  const niveaux = niveauxTries(hist.present.modele);
  const objetsParNiveau: Record<string, number> = {};
  for (const occ of Object.values(hist.present.modele.racine.occurrences)) if (occ.niveau) objetsParNiveau[occ.niveau] = (objetsParNiveau[occ.niveau] ?? 0) + 1;
  const [niveauChoisiEtat, setNiveauChoisi] = useState<string | null>(null);
  const niveauChoisi = niveaux.some((n) => n.id === niveauChoisiEtat) ? niveauChoisiEtat : (niveaux[0]?.id ?? null);
  const [niveauTravail, setNiveauTravailEtat] = useState<string | null>(null);
  const niveauTravailValide = niveaux.some((n) => n.id === niveauTravail) ? niveauTravail : null;
  niveauTravailRef.current = niveauTravailValide;
  // Le niveau de travail appartient à la Planche ouverte : changer de Planche l'abandonne (les identifiants de niveau
  // sont propres à chaque document).
  useEffect(() => {
    setNiveauTravailEtat(null);
    niveauTravailRef.current = null;
  }, [indexPlanches.courante]);
  // Le plan de travail suit l'altitude du niveau de travail, quelle qu'en soit la cause : modification, Annuler, Rétablir.
  const niveauDeTravail = niveaux.find((n) => n.id === niveauTravailValide) ?? null;
  const altitudeSuivieRef = useRef<{ id: string; altitude: number } | null>(null);
  useEffect(() => {
    const n = niveauDeTravail;
    const avant = altitudeSuivieRef.current;
    altitudeSuivieRef.current = n ? { id: n.id, altitude: n.altitude } : null;
    if (!n || !avant || avant.id !== n.id || avant.altitude === n.altitude) return;
    changerContexte({ ...contexteTemporaire(histContexteRef.current.courant, repereDuNiveau(n)), plan: "xy" });
  }, [niveauDeTravail?.id, niveauDeTravail?.altitude]); // eslint-disable-line react-hooks/exhaustive-deps
  const [erreurNiveau, setErreurNiveau] = useState<ErreurNiveau | "reference" | null>(null);
  const [noteNiveau, setNoteNiveau] = useState<string | null>(null);
  // Lot C1, étape 5 (D3-F3-027) : variantes nommées de toute la Planche, lues du modèle ; aperçu de « Retenir » avant
  // accord ; comparatif base / variantes (mêmes fonctions que les tableaux).
  const variantes = useMemo(() => variantesDuModele(hist.present.modele), [hist.present.modele]);
  const varianteCourante = variantes.find((v) => v.active) ?? null;
  const [erreurVariante, setErreurVariante] = useState<string | null>(null);
  const [apercuVariante, setApercuVariante] = useState<ApercuRetenir | null>(null);
  const [comparatifVariantes, setComparatifVariantes] = useState<readonly ColonneComparatif[] | null>(null);
  const propresParVariante = useMemo(() => Object.fromEntries(variantes.map((v) => [v.id, v.propres.filter((id) => hist.present.modele.racine.occurrences[id]).length])), [variantes, hist.present.modele]);
  const operationVariante = (nom: string, r: { readonly ok: true; readonly modele: Modele } | { readonly ok: false; readonly erreur: string }) => {
    if (!r.ok) return setErreurVariante(t(`planche.variantes.erreur.${r.erreur}` as "planche.variantes.erreur.nom"));
    setErreurVariante(null);
    setApercuVariante(null);
    setComparatifVariantes(null);
    operer(nom, () => ({ modele: r.modele }));
  };
  const choisirVariante = (id: string | null) => {
    if (id === (varianteCourante?.id ?? null)) return;
    setSelection([]);
    operationVariante(t("planche.variantes.operation.activer"), activerVariante(histRef.current.present.modele, id));
  };
  const referenceNiveaux = plancheDe(indexPlanches).altitudeRef;
  const nomNiveau = (id: string): string => niveaux.find((n) => n.id === id)?.nom ?? "";
  const ajouterUnNiveau = (saisie: SaisieNiveau | null) => {
    const v = saisie ? lireSaisieNiveau(saisie) : null;
    if (v && "erreur" in v) return setErreurNiveau(v.erreur);
    const valeurs = v ? v.valeurs : niveauSuivant(hist.present.modele);
    if (!valeurs) return setErreurNiveau("hauteur");
    const r = ajouterNiveau(hist.present.modele, valeurs);
    if (!r.ok) return setErreurNiveau(r.erreur);
    setErreurNiveau(null);
    setNoteNiveau(t("planche.niveaux.note.ajoute", { nom: valeurs.nom }));
    operer(t("planche.niveaux.ajouter"), () => ({ modele: r.modele }));
    setNiveauChoisi(r.id);
  };
  const modifierUnNiveau = (id: string, saisie: SaisieNiveau) => {
    const v = lireSaisieNiveau(saisie);
    if ("erreur" in v) return setErreurNiveau(v.erreur);
    const r = modifierNiveau(hist.present.modele, id, v.valeurs);
    if (!r.ok) return setErreurNiveau(r.erreur);
    setErreurNiveau(null);
    setNoteNiveau(t("planche.niveaux.note.modifie", { nom: v.valeurs.nom }));
    operer(t("planche.niveaux.ouvrir"), () => ({ modele: r.modele }));
  };
  const supprimerUnNiveau = (id: string) => {
    const nom = nomNiveau(id);
    const nombre = objetsParNiveau[id] ?? 0;
    const r = supprimerNiveau(hist.present.modele, id);
    if (!r.ok) return setErreurNiveau(r.erreur);
    setErreurNiveau(null);
    setNoteNiveau(t("planche.niveaux.note.supprime", { nom, nombre: String(nombre) }));
    if (id === niveauTravailValide) {
      setNiveauTravailEtat(null);
      niveauTravailRef.current = null;
      changerContexte(contexteDuModele());
    }
    operer(t("planche.niveaux.supprimer"), () => ({ modele: r.modele }));
  };
  const poserReferenceNiveaux = (texte: string) => {
    const brut = texte.trim().replace(/\s/g, "").replace(",", ".");
    const valeur = brut === "" ? null : Number(brut);
    if (valeur !== null && !Number.isFinite(valeur)) return setErreurNiveau("reference");
    setErreurNiveau(null);
    const idx = avecInfo(indexRef.current, indexRef.current.courante, { altitudeRef: valeur, modifieA: new Date().toISOString() });
    indexRef.current = idx;
    setIndexPlanches(idx);
    void enregistrerIndex(idx).catch(() => undefined);
    versionsCompteRef.current?.signaler(idx.courante);
    setNoteNiveau(t("planche.niveaux.note.reference"));
  };
  // Cas 2, lot 5 (n° 5) : le ±0,00 NGF unique se modifie en place dans l'Emplacement ; c'est la référence des Niveaux.
  const [erreurZero, setErreurZero] = useState(false);
  const poserZero = (texte: string) => {
    if (readOnly) return;
    const valeur = texte.trim() === "" ? null : lireAltitude(texte);
    if (texte.trim() !== "" && valeur === null) return setErreurZero(true);
    setErreurZero(false);
    poserReferenceNiveaux(valeur === null ? "" : String(valeur));
  };
  // Cas 2, lot 5 (n° 92) : systèmes connus (liste fermée lue par l'API) à l'ouverture de l'Emplacement.
  const [systemesConnus, setSystemesConnus] = useState<SystemesConnus | null>(null);
  useEffect(() => {
    if (panneau !== "emplacement" || systemesConnus !== null) return;
    let vivant = true;
    void lireSystemesConnus().then((r) => {
      if (vivant) setSystemesConnus(r);
    });
    return () => {
      vivant = false;
    };
  }, [panneau, systemesConnus]);
  const poserSysteme = (code: string) => {
    if (!pointDeBase || !code || code === pointDeBase.systeme) return;
    poserPointDeBase({ ...pointDeBase, systeme: code });
  };
  /**
   * Locaux (cas 4 du catalogue, étape 3) : pièces appuyées sur une face de sol de la racine ; mesures recalculées depuis
   * la géométrie à chaque rendu (elles suivent les parois). Créer prend la face choisie seule.
   */
  const tableLocaux = tableauLocaux(hist.present.modele);
  const [localChoisiEtat, setLocalChoisi] = useState<string | null>(null);
  const localChoisi = tableLocaux.lignes.some((l) => l.local.id === localChoisiEtat) ? localChoisiEtat : (tableLocaux.lignes[0]?.local.id ?? null);
  const [erreurLocal, setErreurLocal] = useState<ErreurLocal | null>(null);
  const [noteLocal, setNoteLocal] = useState<string | null>(null);
  /**
   * Métrés (famille F11, lots 0 et 1, point 41) : métré de la sélection (contexte ouvert) ou de tout le modèle, recalculé
   * à chaque rendu par le modèle (coordonnées du monde, imbrications et échelle comprises).
   */
  const [porteeMetres, setPorteeMetres] = useState<PorteePanneauMetres>("selection");
  const [noteMetres, setNoteMetres] = useState<string | null>(null);
  // Cliquer une ligne choisit ses objets : la portée « Sélection » garde alors l'ensemble mesuré, sans se réduire à la ligne.
  const metresMesuresRef = useRef<readonly string[]>([]);
  const metresLigneRef = useRef<readonly string[] | null>(null);
  const memes = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
  if (!(metresLigneRef.current && memes(metresLigneRef.current, selectionRef.current))) {
    metresLigneRef.current = null;
    metresMesuresRef.current = selectionRef.current;
  }
  const metreCourant = panneau === "metres" ? metreDe(hist.present.modele, porteeMetres === "tout" ? { portee: "tout" } : { portee: "selection", ids: metresMesuresRef.current, chemin: cheminRef.current }) : null;
  const executerMetres = () => {
    if (panneau === "metres") return setPanneau(null);
    setNoteMetres(null);
    setPanneau("metres");
  };
  const libellesCsvMetres = () => ({
    entetes: [t("planche.metres.csv.objet"), t("planche.metres.csv.genre"), t("planche.metres.csv.nombre"), t("planche.metres.csv.aretes"), t("planche.metres.csv.faces"), t("planche.metres.csv.volume")] as const,
    genre: { groupe: t("planche.metres.genre.groupe"), composant: t("planche.metres.genre.composant"), geometrie: t("planche.metres.genre.geometrie") },
    geometrie: t("planche.metres.geometrie"),
    total: t("planche.metres.total"),
    nonEvalue: t("planche.metres.non-evalue"),
  });
  const copierMetres = () => {
    if (!metreCourant) return;
    const texte = texteCopieMetre(metreCourant, { nombre: t("planche.metres.copie.objets"), aretes: t("planche.metres.colonne.aretes"), faces: t("planche.metres.colonne.faces"), volume: t("planche.metres.colonne.volume"), encombrement: t("planche.metres.encombrement"), nonEvalue: t("planche.metres.non-evalue"),
      volumePartiel: (evalues, nombre, exclus) => t("planche.metres.motif.partiel", {
        evalues: String(evalues), nombre: String(nombre), noms: exclus.map((nom) => nom || t("planche.metres.geometrie")).join(", "),
      }),
    });
    if (!navigator.clipboard) return setNoteMetres(t("planche.metres.copie-impossible"));
    void navigator.clipboard.writeText(texte).then(
      () => setNoteMetres(t("planche.metres.copie")),
      () => setNoteMetres(t("planche.metres.copie-impossible")),
    );
  };
  const csvMetres = () => {
    if (!metreCourant) return;
    telechargerFichier(new Blob([csvMetre(metreCourant, libellesCsvMetres())], { type: "text/csv;charset=utf-8" }), t("planche.metres.csv.fichier"));
  };
  const faceDeLocal = (): { face: string | null; etat: "aucune" | "horizontale" | "inclinee" | "prise" } => {
    const faces = selectionRef.current.filter((x) => hist.present.modele.racine.faces[x]);
    if (faces.length !== 1) return { face: null, etat: "aucune" };
    const f = hist.present.modele.racine.faces[faces[0]!]!;
    if (Math.abs(f.normale.z) < 1 - 1e-6) return { face: f.id, etat: "inclinee" };
    return { face: f.id, etat: localDeLaFace(hist.present.modele, f.id) ? "prise" : "horizontale" };
  };
  const disponibiliteCommandeLocal = (id: IdCommandeLocal) => disponibiliteLocal(id, { face: faceDeLocal().etat, dansObjet: dans !== undefined, lecture: readOnly, choisi: localChoisi !== null });
  const executerLocal = (id: IdCommandeLocal) => {
    if (id === "locaux") {
      setPanneau("locaux");
      return;
    }
    if (!disponibiliteCommandeLocal(id).disponible) return;
    if (id === "supprimer-local") return localChoisi ? supprimerUnLocal(localChoisi) : undefined;
    const { face } = faceDeLocal();
    if (!face) return;
    const numero = numeroSuivant(hist.present.modele);
    const r = creerLocal(hist.present.modele, face, { numero, nom: t("planche.locaux.nom-defaut", { numero }) });
    if (!r.ok) return setErreurLocal(r.erreur);
    setErreurLocal(null);
    setLocalChoisi(r.id);
    setPanneau("locaux");
    const message = t("planche.locaux.note.cree", { numero });
    setNoteLocal(message);
    operer(t("planche.locaux.creer"), () => ({ modele: r.modele, message }));
  };
  const modifierUnLocal = (id: string, saisie: SaisieLocal) => {
    const v = lireSaisieLocal(saisie);
    if ("erreur" in v) return setErreurLocal(v.erreur);
    const r = modifierLocal(hist.present.modele, id, v.valeurs);
    if (!r.ok) return setErreurLocal(r.erreur);
    setErreurLocal(null);
    setNoteLocal(null);
    operer(t("planche.locaux.ouvrir"), () => ({ modele: r.modele }));
  };
  // Lot C1, étape 1b (D4-F5-041) : épaisseur de faux plafond saisie dans le tableau des locaux.
  const poserFauxPlafond = (id: string, texte: string) => {
    const v = lireFauxPlafond(texte);
    if ("erreur" in v) return setErreurLocal(v.erreur);
    const r = modifierFauxPlafond(hist.present.modele, id, v.fauxPlafond);
    if (!r.ok) return setErreurLocal(r.erreur);
    setErreurLocal(null);
    if (r.modele !== hist.present.modele) operer(t("planche.locaux.colonne.faux-plafond"), () => ({ modele: r.modele }));
  };
  const supprimerUnLocal = (id: string) => {
    const numero = hist.present.modele.annotations?.locaux?.[id]?.numero ?? "";
    const r = supprimerLocal(hist.present.modele, id);
    if (!r.ok) return setErreurLocal(r.erreur);
    setErreurLocal(null);
    const message = t("planche.locaux.note.supprime", { numero });
    setNoteLocal(message);
    operer(t("planche.locaux.supprimer"), () => ({ modele: r.modele, message }));
  };
  /**
   * Plan vectoriel (cas 4 du catalogue, étape 5) : projection de la vue en dessin 2D (lignes cachées, coupe pochée),
   * recalculée à l'ouverture, à chaque réglage et à chaque changement du modèle ; Rafraîchir reprend la caméra courante.
   * Motifs de hachure : saisis ou lus d'un fichier .pat, jamais fournis.
   */
  const [optionsPlan, setOptionsPlan] = useState<OptionsPlan>({ source: "courante", echelle: 50, coupe: null, cachees: "pointille" });
  const [apercuPlan, setApercuPlan] = useState<ApercuPlan | null>(null);
  const [motifChoisiEtat, setMotifChoisi] = useState<string | null>(null);
  const [erreurPlan, setErreurPlan] = useState<string | null>(null);
  const [notePlan, setNotePlan] = useState<string | null>(null);
  const [tourPlan, setTourPlan] = useState(0);
  const titreMotifsRef = useRef<HTMLHeadingElement | null>(null);
  const importMotifRef = useRef<HTMLInputElement | null>(null);
  const motifsPlan = Object.values(hist.present.modele.annotations?.motifs ?? {});
  const motifChoisi = motifsPlan.some((x) => x.id === motifChoisiEtat) ? motifChoisiEtat : (motifsPlan[0]?.id ?? null);
  const calculerPlan = (o: OptionsPlan = optionsPlan): ApercuPlan => {
    const m = hist.present.modele;
    const DIRECTIONS: Record<Exclude<SourcePlan, "courante">, { direction: Vec3; haut?: Vec3 }> = {
      dessus: { direction: { x: 0, y: 0, z: -1 }, haut: { x: 0, y: 1, z: 0 } },
      avant: { direction: { x: 0, y: 1, z: 0 } },
      droite: { direction: { x: -1, y: 0, z: 0 } },
      arriere: { direction: { x: 0, y: -1, z: 0 } },
      gauche: { direction: { x: 1, y: 0, z: 0 } },
    };
    const cam = vueRef.current?.etatCamera();
    const vueP = o.source === "courante" ? (cam ? { direction: { x: cam.cible.x - cam.position.x, y: cam.cible.y - cam.position.y, z: cam.cible.z - cam.position.z } } : DIRECTIONS.dessus) : DIRECTIONS[o.source];
    const plan = o.coupe === "aucune" ? null : o.coupe === null ? planDeCoupeActif(m) : (m.annotations?.plansDeCoupe[o.coupe] ?? planDeCoupeActif(m));
    const projete = projeterPlan(m, vueP, { plan });
    const svg = svgPlan(projete, m, { echelle: o.echelle, traits: TRAITS_PLAN, cachees: o.cachees });
    const classes = new Set(projete.traits.filter((x) => x.classe !== "cache" || o.cachees === "pointille").map((x) => x.classe)).size;
    const utilises = new Set(projete.poches.map((x) => (x.materiau ? m.annotations?.materiaux[x.materiau]?.motif : undefined)).filter((x) => x !== undefined)).size;
    return { svg, classes, motifs: utilises, vide: projete.traits.length === 0 };
  };
  useEffect(() => {
    if (panneau !== "plan-vectoriel") return;
    const minuterie = window.setTimeout(() => setApercuPlan(calculerPlan()), 120);
    return () => window.clearTimeout(minuterie);
  }, [panneau, optionsPlan, hist.present.modele, tourPlan]); // eslint-disable-line react-hooks/exhaustive-deps
  const disponibiliteCommandePlan = (id: IdCommandePlan) => disponibilitePlan(id, { dessin: !(apercuPlan?.vide ?? false), motifChoisi: motifChoisi !== null, lecture: readOnly });
  const operationMotif = (r: ResultatMotif, libelle: string, message: string | null) => {
    if (!r.ok) return setErreurPlan(t(`planche.plan.erreur.${r.erreur === "fichier" ? "absent" : r.erreur}`));
    setErreurPlan(null);
    setNotePlan(message);
    operer(libelle, () => ({ modele: r.modele, ...(message ? { message } : {}) }));
    return r;
  };
  const executerPlan = (id: IdCommandePlan) => {
    if (id === "plan-vectoriel") return setPanneau("plan-vectoriel");
    if (!disponibiliteCommandePlan(id).disponible) return;
    if (id === "rafraichir-plan") {
      setPanneau("plan-vectoriel");
      return setTourPlan((n) => n + 1);
    }
    if (id === "motifs-hachure") {
      setPanneau("plan-vectoriel");
      window.setTimeout(() => titreMotifsRef.current?.focus(), 0);
      return;
    }
    if (id === "exporter-plan-svg") {
      const a = calculerPlan();
      setApercuPlan(a);
      if (a.vide) return;
      const fichier = `${nomCourant.replace(/[^\p{L}\p{N}_.-]+/gu, "_").replace(/^_+|_+$/g, "") || "planche"}-1-${optionsPlan.echelle}.svg`;
      telechargerFichier(new Blob([a.svg], { type: "image/svg+xml;charset=utf-8" }), fichier);
      noterEmissionRef.current("SVG", fichier, "emission");
      setNotePlan(t("planche.plan.note.exporte", { fichier }));
      return;
    }
    setPanneau("plan-vectoriel");
    if (id === "importer-motif") return importMotifRef.current?.click();
    if (id === "nouveau-motif") {
      const nom = t("planche.plan.motif.nom-defaut", { numero: String(motifsPlan.length + 1) });
      const r = operationMotif(ajouterMotifs(hist.present.modele, [{ nom, familles: [familleSimple(45, 2)], source: { genre: "saisie" } }]), t("planche.plan.nouveau-motif"), t("planche.plan.note.cree", { nom }));
      if (r) setMotifChoisi(r.ids[0] ?? null);
      return;
    }
    if (id === "supprimer-motif" && motifChoisi) {
      const nom = hist.present.modele.annotations?.motifs?.[motifChoisi]?.nom ?? "";
      operationMotif(supprimerMotif(hist.present.modele, motifChoisi), t("planche.plan.supprimer-motif"), t("planche.plan.note.supprime", { nom }));
    }
  };
  const importerMotifs = async (f: File) => {
    const texte = await f.text();
    const lu = lirePat(texte);
    if (!lu.ok) return setErreurPlan(t("planche.plan.erreur.fichier", { ligne: String(lu.ligne) }));
    const r = operationMotif(ajouterMotifs(hist.present.modele, lu.motifs.map((x) => ({ nom: x.nom, familles: x.familles, source: { genre: "pat" as const, fichier: f.name.slice(0, 200) } }))), t("planche.plan.importer-motif"), t("planche.plan.note.importe", { nombre: String(lu.motifs.length), fichier: f.name }));
    if (r) setMotifChoisi(r.ids[0] ?? null);
  };
  const modifierUnMotif = (id: string, v: SaisieMotif) => {
    const angle = lireNombreSaisi(v.angle);
    const pas = lireNombreSaisi(v.pas);
    if (angle === null) return setErreurPlan(t("planche.plan.erreur.angle"));
    if (pas === null) return setErreurPlan(t("planche.plan.erreur.pas"));
    operationMotif(modifierMotif(hist.present.modele, id, { nom: v.nom, angle, pas }), t("planche.plan.motifs-hachure"), null);
  };
  const associerUnMotif = (materiau: string, motif: string | null) => operationMotif(associerMotif(hist.present.modele, materiau, motif), t("planche.plan.motifs-hachure"), null);
  /**
   * Feuilles (cas 4 du catalogue, étape 6) : feuilles ISO, fenêtres de vue (plan vectoriel d'une scène à une échelle de la
   * série), PDF vectoriel à l'échelle relu avant téléchargement. Cochage du jeu et motif des noms : préférences de la
   * session, pas des données du projet.
   */
  const feuillesListe = Object.values(hist.present.modele.annotations?.feuilles ?? {}).sort((a, b) => a.numero.localeCompare(b.numero, "fr", { numeric: true }));
  const [feuilleChoisieEtat, setFeuilleChoisie] = useState<string | null>(null);
  const feuilleChoisie = feuillesListe.find((f) => f.id === feuilleChoisieEtat) ?? feuillesListe[0] ?? null;
  const [fenetreChoisieEtat, setFenetreChoisie] = useState<string | null>(null);
  const fenetreChoisie = feuilleChoisie?.fenetres.some((w) => w.id === fenetreChoisieEtat) ? fenetreChoisieEtat : null;
  const [decochees, setDecochees] = useState<ReadonlySet<string>>(new Set());
  const cocheesFeuilles = new Set(feuillesListe.filter((f) => !decochees.has(f.id)).map((f) => f.id));
  const [motifNomsFeuilles, setMotifNomsFeuilles] = useState("{numero}-{nom}-{indice}");
  const [erreurFeuille, setErreurFeuille] = useState<string | null>(null);
  const [noteFeuille, setNoteFeuille] = useState<string | null>(null);
  const libellesFeuille = (): LibellesFeuille => ({ projet: t("planche.feuilles.cartouche.projet"), phase: t("planche.feuilles.cartouche.phase"), titre: t("planche.feuilles.cartouche.titre"), date: t("planche.feuilles.cartouche.date"), numero: t("planche.feuilles.cartouche.numero"), indice: t("planche.feuilles.cartouche.indice"), echelles: t("planche.feuilles.cartouche.echelles"), vueDessus: t("planche.feuilles.scene.dessus"), echelle: t("planche.feuilles.echelle"), mire: t("planche.feuilles.mire"), calques: { dessin: t("planche.feuilles.calque.dessin"), cotes: t("planche.feuilles.calque.cotes"), habillage: t("planche.feuilles.calque.habillage") }, separateur: LANGUE_INTERFACE === "en" ? "." : ",", elevation: { fini: t("planche.elevations.sol.fini"), brut: t("planche.elevations.sol.brut"), pied: t("planche.elevations.sol.pied"), sansNumero: t("planche.elevations.sans-numero"), introuvable: t("planche.elevations.introuvable") }, vues: { coupe: t("planche.feuilles.nature.coupe"), detail: t("planche.feuilles.detail.lie"), gabarit: { hauteur: t("planche.feuilles.coupe.gabarit.hauteur"), prospect: t("planche.feuilles.coupe.gabarit.prospect"), retrait: t("planche.feuilles.coupe.gabarit.retrait") }, nonEvaluee: t("planche.feuilles.coupe.non-evaluee"), axo: { cavaliere: t("planche.feuilles.axo.titre.cavaliere"), planometrique: t("planche.feuilles.axo.titre.planometrique"), isometrique: t("planche.feuilles.axo.titre.isometrique"), dimetrique: t("planche.feuilles.axo.titre.dimetrique") }, axes: { cavaliere: t("planche.feuilles.axo.axes.cavaliere"), planometrique: t("planche.feuilles.axo.axes.planometrique"), isometrique: t("planche.feuilles.axo.axes.isometrique"), dimetrique: t("planche.feuilles.axo.axes.dimetrique") }, verticalesReduites: t("planche.feuilles.axo.verticales-reduites"), perspective: t("planche.feuilles.nature.perspective") }, profils: { titreProfil: t("planche.feuilles.profil.titre"), titreTravers: t("planche.feuilles.profil.titre-travers"), titreToiture: t("planche.feuilles.toiture.titre"), point: t("planche.feuilles.profil.point"), travers: t("planche.feuilles.profil.station"), pourcent: t("planche.feuilles.toiture.pourcent-valeur"), degres: t("planche.feuilles.toiture.degres-valeur"), faitage: t("planche.feuilles.toiture.faitage"), noue: t("planche.feuilles.toiture.noue"), aretier: t("planche.feuilles.toiture.aretier"), egout: t("planche.feuilles.toiture.egout"), descente: t("planche.feuilles.toiture.descente"), colPoint: t("planche.feuilles.profil.col-point"), colDistance: t("planche.feuilles.profil.col-distance"), colZ: t("planche.feuilles.profil.col-z"), altitude: t("planche.feuilles.profil.col-altitude"), nonEvaluee: t("planche.feuilles.coupe.non-evaluee") }, hauteurTN: { egout: t("planche.feuilles.hauteur-tn.egout"), faitage: t("planche.feuilles.hauteur-tn.faitage"), regle: t("planche.feuilles.hauteur-tn.regle"), nonEvaluee: t("planche.feuilles.hauteur-tn.non-evaluee") }, annotations: { baie: t("planche.feuilles.annotations.libelle.baie"), allege: t("planche.feuilles.annotations.libelle.allege"), sansRepere: t("planche.feuilles.annotations.libelle.sans-repere") }, reperage: { systemeNonDeclare: t("planche.feuilles.reperage.systeme-non-declare"), articleNonLie: t("planche.feuilles.reperage.article-non-lie"), notes: t("planche.feuilles.reperage.libelle.notes"), points: t("planche.feuilles.reperage.libelle.points"), local: t("planche.feuilles.reperage.libelle.local"), projete: t("planche.feuilles.reperage.libelle.projete"), nonEvaluee: t("planche.feuilles.coupe.non-evaluee"), aire: t("planche.feuilles.reperage.libelle.aire") } });
  const compositionFeuille = useMemo(
    () => (panneau === "feuilles" && feuilleChoisie ? composerFeuille(hist.present.modele, feuilleChoisie, libellesFeuille()) : null),
    [panneau, feuilleChoisie, hist.present.modele], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const disponibiliteCommandeFeuille = (id: IdCommandeFeuille) => {
    const w = feuilleChoisie?.fenetres.find((x) => x.id === fenetreChoisie);
    const liable = !!w && (!!w.lien || (!w.elevation && !!feuilleChoisie?.fenetres.some((x) => x.id !== w.id && !x.elevation && Math.abs(x.echelle - w.echelle) < 1e-9)));
    const derivable = w?.nature === "coupe" || w?.nature === "plan-etage";
    const arete = selectionRef.current.length === 1 && !!hist.present.modele.racine.aretes[selectionRef.current[0]!];
    return disponibiliteFeuille(id, { feuille: feuilleChoisie !== null, fenetre: fenetreChoisie !== null, cochees: cocheesFeuilles.size, lecture: readOnly, liable, derivable, coupe: w?.nature === "coupe", arete });
  };
  const operationFeuille = (r: ResultatFeuille, libelle: string, message: string | null): ResultatFeuille | null => {
    if (!r.ok) {
      setErreurFeuille(t(`planche.feuilles.erreur.${r.erreur}`));
      return null;
    }
    setErreurFeuille(null);
    setNoteFeuille(message);
    operer(libelle, () => ({ modele: r.modele, ...(message ? { message } : {}) }));
    return r;
  };
  // (C2, D2c) Lisibilité avant émission : défauts signalés, rien n'est corrigé ; « Émettre quand même » reprend l'émission.
  const [lisibilite, setLisibilite] = useState<{ readonly defauts: readonly DefautLisibilite[]; readonly feuilles: readonly string[]; readonly reprendre: (() => void) | null } | null>(null);
  const [defautMontre, setDefautMontre] = useState<number | null>(null);
  const controlerAvant = (feuilles: readonly Feuille[], pages: readonly CompositionFeuille[], polices: PolicesPdf | null, reprendre: (() => void) | null): boolean => {
    const defauts = controlerLisibilite(pages, polices ? { polices } : {});
    setDefautMontre(null);
    if (!defauts.length) {
      setLisibilite(null);
      return true;
    }
    setLisibilite({ defauts, feuilles: feuilles.map((f) => f.id), reprendre });
    setErreurFeuille(null);
    setNoteFeuille(t("planche.feuilles.lisibilite.note", { nombre: String(defauts.length) }));
    return false;
  };
  const controlerUneFeuille = async () => {
    if (!feuilleChoisie) return;
    const pages = [composerFeuille(hist.present.modele, feuilleChoisie, libellesFeuille())];
    if (controlerAvant([feuilleChoisie], pages, await chargerPolicesPdf(), null)) setNoteFeuille(t("planche.feuilles.lisibilite.aucun"));
  };
  const emettreFeuilleTexte = async (format: "svg" | "html", f: Feuille, forcer = false) => {
    const c = composerFeuille(hist.present.modele, f, libellesFeuille());
    if (!forcer && !controlerAvant([f], [c], await chargerPolicesPdf(), () => void emettreFeuilleTexte(format, f, true))) return;
    setLisibilite(null);
    const fichier = nomFichierFeuille(motifNomsFeuilles, f, format);
    const titre = [f.numero, f.nom].filter((x) => x.trim()).join(" ");
    const texte =
      format === "svg"
        ? `<?xml version="1.0" encoding="UTF-8"?>\n${svgFeuille(c, { calques: true })}`
        : htmlHorsLigne(c, titre, { langue: LANGUE_INTERFACE === "en" ? "en" : "fr", calques: t("planche.feuilles.hors-ligne.calques"), zoomPlus: t("planche.feuilles.hors-ligne.zoom-plus"), zoomMoins: t("planche.feuilles.hors-ligne.zoom-moins"), zoomAjuste: t("planche.feuilles.hors-ligne.zoom-ajuste"), recherche: t("planche.feuilles.hors-ligne.recherche"), resultats: t("planche.feuilles.hors-ligne.resultats"), note: t("planche.feuilles.hors-ligne.note") });
    setErreurFeuille(null);
    telechargerFichier(new Blob([texte], { type: format === "svg" ? "image/svg+xml" : "text/html" }), fichier);
    setNoteFeuille(t(format === "svg" ? "planche.feuilles.note.svg" : "planche.feuilles.note.html", { fichier, calques: String(c.calques?.length ?? 0) }));
  };
  /**
   * (C2, D1b) Imprimer à l'échelle : le dialogue montre les contrôles avant l'envoi ; « Imprimer » passe la lisibilité
   * puis envoie une page d'impression (`@page` à la taille de la feuille, SVG en mm, sans ajustement) au dialogue
   * d'impression du navigateur, par une fenêtre d'impression dédiée.
   */
  const [impressionOuverte, setImpressionOuverte] = useState<string | null>(null);
  // (C2, D1c) Échelle vraie : la feuille choisie à sa taille papier, étalonnage de l'appareil (hors de la Planche).
  const [echelleVraie, setEchelleVraie] = useState(false);
  // (C2, D1d) Couples échelle et format proposés pour une fenêtre (rien n'est appliqué sans choix).
  // (C2, D3b) « Extraire un détail » : fenêtre source dont on cadre le détail sur l'aperçu (deux coins).
  const [cadrageDetail, setCadrageDetail] = useState<string | null>(null);
  const cadrerDetail = (cadre: { readonly min: { readonly x: number; readonly y: number }; readonly max: { readonly x: number; readonly y: number } }) => {
    const source = cadrageDetail;
    setCadrageDetail(null);
    if (!feuilleChoisie || !source) return;
    const wc = compositionFeuille?.fenetres.find((x) => x.id === source);
    // À droite de la source ; sous elle si le détail (au 1:5) n'y tient pas sur la feuille.
    const largeurDetail = (Math.abs(cadre.max.x - cadre.min.x) * 1000) / 5;
    const aDroite = wc && compositionFeuille ? wc.x + wc.largeur + 15 + largeurDetail <= compositionFeuille.largeur - 10 : true;
    const position = wc ? (aDroite ? { x: Math.round(wc.x + wc.largeur + 15), y: Math.round(wc.y) } : { x: Math.round(wc.x), y: Math.round(wc.y + wc.hauteur + 15) }) : { x: 30, y: 20 };
    const r = operationFeuille(extraireDetail(hist.present.modele, feuilleChoisie.id, source, cadre, position), t("planche.feuilles.extraire-detail"), t("planche.feuilles.note.detail-extrait"));
    if (r?.ok) setFenetreChoisie(r.id);
  };
  // (C2, D4a) Cotation sur l'aperçu : cote entre deux sommets, ou verticale d'une chaîne des niveaux.
  const [cotation, setCotation] = useState<{ readonly fenetre: string; readonly mode: "cote" | "niveaux" } | null>(null);
  // Une cote en cours appartient à sa feuille : changer de feuille l'annule (les identifiants de fenêtre se répètent d'une feuille à l'autre).
  useEffect(() => setCotation(null), [feuilleChoisie?.id]);
  const poserCoteSurApercu = (a: string, b: string) => {
    if (!feuilleChoisie || !cotation) return;
    operationFeuille(poserCoteFeuille(hist.present.modele, feuilleChoisie.id, cotation.fenetre, a, b), t("planche.feuilles.coter-fenetre"), t("planche.feuilles.note.cote-posee"));
  };
  const poserChaineSurApercu = (x: number) => {
    if (!feuilleChoisie || !cotation) return;
    const fenetre = cotation.fenetre;
    setCotation(null);
    operationFeuille(ajouterChaineNiveaux(hist.present.modele, feuilleChoisie.id, fenetre, x), t("planche.feuilles.coter-niveaux"), t("planche.feuilles.note.chaine-posee"));
  };
  // (C2, D4c) Repérage sur la feuille : mode en cours (points, notes, surface, symbole, flèche, tableau des points).
  const [reperage, setReperage] = useState<EtatReperage | null>(null);
  // Comme la cote en cours : le repérage en cours appartient à sa feuille.
  useEffect(() => setReperage(null), [feuilleChoisie?.id]);
  const opF = (r: ResultatFeuille, cle: CleMessage, note: CleMessage | null = null) => operationFeuille(r, t(cle), note ? t(note) : null);
  const actionsReperage: ActionsReperage = {
    changerMode: (e) => {
      setReperage(e);
      if (!e) setNoteFeuille(null);
    },
    poserPoint: (fen, p) => {
      if (!feuilleChoisie) return;
      const r = poserPointCoordonne(hist.present.modele, feuilleChoisie.id, fen, p);
      operationFeuille(r, t("planche.feuilles.points-coordonnes"), r.ok && r.numero ? t("planche.feuilles.note.point-pose", { n: String(r.numero) }) : null);
    },
    retirerPoint: (n) => feuilleChoisie && void opF(retirerPointCoordonne(hist.present.modele, feuilleChoisie.id, n), "planche.feuilles.points-coordonnes"),
    poserTableau: (x, y, systeme) => feuilleChoisie && void opF(poserTableauPoints(hist.present.modele, feuilleChoisie.id, { x, y, systeme }), "planche.feuilles.points-coordonnes", "planche.feuilles.note.tableau-pose"),
    retirerTableau: () => feuilleChoisie && void opF(poserTableauPoints(hist.present.modele, feuilleChoisie.id, null), "planche.feuilles.points-coordonnes"),
    exporterCsv: (systeme) => {
      if (!feuilleChoisie) return;
      const csv = csvPoints(hist.present.modele, feuilleChoisie, systeme, LANGUE_INTERFACE === "en" ? "." : ",", { ...LIBELLES_D4C, ...libellesFeuille().reperage });
      if (csv === null) return setErreurFeuille(t("planche.feuilles.erreur.point-de-base"));
      telechargerFichier(new Blob([csv], { type: "text/csv;charset=utf-8" }), `${feuilleChoisie.numero || "feuille"}-points.csv`);
      setNoteFeuille(t("planche.feuilles.note.csv"));
    },
    definirNote: (v, id) => void opF(definirNote(hist.present.modele, v, id), "planche.feuilles.noter-objet"),
    retirerNote: (id) => void opF(retirerNote(hist.present.modele, id), "planche.feuilles.noter-objet"),
    poserNote: (fen, note, p) => feuilleChoisie && void opF(poserNote(hist.present.modele, feuilleChoisie.id, fen, note, p), "planche.feuilles.noter-objet", "planche.feuilles.note.note-posee"),
    retirerNotePosee: (fen, id) => feuilleChoisie && void opF(retirerNotePosee(hist.present.modele, feuilleChoisie.id, fen, id), "planche.feuilles.noter-objet"),
    ajouterSurface: (fen, contour, legende, motif) => feuilleChoisie && void opF(ajouterSurface(hist.present.modele, feuilleChoisie.id, fen, contour, legende, motif), "planche.feuilles.surface-hachuree", "planche.feuilles.note.surface"),
    modifierSurface: (fen, id, v) => feuilleChoisie && void opF(modifierSurface(hist.present.modele, feuilleChoisie.id, fen, id, v), "planche.feuilles.surface-hachuree"),
    poserSymbole: (v) => feuilleChoisie && void opF(poserSymbole(hist.present.modele, feuilleChoisie.id, v), "planche.feuilles.poser-symbole", "planche.feuilles.note.symbole"),
    modifierSymbole: (id, v) => feuilleChoisie && void opF(modifierSymbole(hist.present.modele, feuilleChoisie.id, id, v), "planche.feuilles.poser-symbole"),
    ajouterFleche: (points) => feuilleChoisie && void opF(ajouterFleche(hist.present.modele, feuilleChoisie.id, points), "planche.feuilles.poser-symbole", "planche.feuilles.note.fleche"),
    retirerFleche: (id) => feuilleChoisie && void opF(retirerFleche(hist.present.modele, feuilleChoisie.id, id), "planche.feuilles.poser-symbole"),
  };
  const donneesReperage = useMemo((): DonneesReperage => {
    const m = hist.present.modele;
    const occ = (selectionRef.current as readonly string[]).find((x) => !!m.racine.occurrences[x]);
    const proposee = occ ? noteProposee(m, occ) : null;
    return {
      notes: Object.values(m.annotations?.notes ?? {}).sort((a, b) => a.code.localeCompare(b.code, "fr", { numeric: true })),
      noteProposee: proposee?.id ?? null,
      symboles: symbolesGabarit(m),
      motifs: Object.values(m.annotations?.motifs ?? {}).sort((a, b) => a.nom.localeCompare(b.nom, "fr")),
      systeme: pointDeBaseDe(m)?.systeme ?? null,
    };
  }, [hist.present.modele, reperage?.mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const [propositions, setPropositions] = useState<{ readonly fenetre: string; readonly couples: readonly PropositionEchelleFormat[] } | null>(null);
  const appliquerProposition = (p: PropositionEchelleFormat) => {
    if (!feuilleChoisie || !propositions) return;
    // Format A simple : l'allonge et le rouleau sont retirés ; la fenêtre est ramenée dans la zone de dessin du format.
    const f1 = modifierFeuille(hist.present.modele, feuilleChoisie.id, { format: p.format, allonge: undefined, rouleau: undefined });
    const wc = compositionFeuille?.fenetres.find((x) => x.id === propositions.fenetre);
    const k = wc ? wc.echelle / p.echelle : 1;
    const pos = wc ? positionDansLaZone({ format: p.format, sens: feuilleChoisie.sens }, wc.x, wc.y, wc.largeur * k, wc.hauteur * k) : null;
    const r = f1.ok ? modifierFenetre(f1.modele, feuilleChoisie.id, propositions.fenetre, { echelle: p.echelle, ...(pos && (pos.x !== wc!.x || pos.y !== wc!.y) ? pos : {}) }) : f1;
    if (operationFeuille(r, t("planche.feuilles.proposer-echelle-format"), t("planche.feuilles.note.proposition-appliquee", { echelle: libelleEchelle(p.echelle), format: String(p.format) }))) setPropositions(null);
  };
  const controlesImpressionOuverte = impressionOuverte && compositionFeuille && feuilleChoisie?.id === impressionOuverte ? controlesImpression([compositionFeuille]) : null;
  const imprimerFeuille = async (f: Feuille, forcer = false) => {
    const c = composerFeuille(hist.present.modele, f, libellesFeuille());
    if (!forcer && !controlerAvant([f], [c], await chargerPolicesPdf(), () => void imprimerFeuille(f, true))) return;
    setLisibilite(null);
    setImpressionOuverte(null);
    const titre = [f.numero, f.nom].filter((x) => x.trim()).join(" ");
    const html = htmlImpression([c], titre, LANGUE_INTERFACE === "en" ? "en" : "fr");
    // Fenêtre d'impression dédiée (aucune iframe, ARC-10), comme la fiche GeoData : la page est écrite, imprimée, refermée.
    const fenetre = window.open("", "_blank", "width=1200,height=900");
    if (!fenetre) return setErreurFeuille(t("planche.feuilles.erreur.impression-bloquee"));
    fenetre.document.open();
    fenetre.document.write(html);
    fenetre.document.close();
    fenetre.focus();
    fenetre.print();
    fenetre.close();
    setErreurFeuille(null);
    setNoteFeuille(t(c.mire ? "planche.feuilles.note.impression" : "planche.feuilles.note.impression-sans-mire", { numero: f.numero, format: nomFormatFeuille(f) }));
  };
  const emettrePdf = async (feuilles: readonly Feuille[], fichier: string, forcer = false) => {
    const pages = feuilles.map((f) => composerFeuille(hist.present.modele, f, libellesFeuille()));
    // Une hachure trop dense n'est jamais omise du PDF : l'export est refusé.
    const denses = hachuresTropDenses(pages);
    if (denses) return setErreurFeuille(t("planche.feuilles.erreur.densite", { familles: String(denses) }));
    // (C2, D2a) Police libre incorporée, chargée à la première émission ; à défaut, Helvetica et la note le dit.
    const polices = await chargerPolicesPdf();
    if (!forcer && !controlerAvant(feuilles, pages, polices, () => void emettrePdf(feuilles, fichier, true))) return;
    setLisibilite(null);
    const octets = pdfFeuilles(pages, fichier.replace(/\.pdf$/, ""), polices ? { polices } : {});
    const police = rapportPolicePdf(pages, polices ?? undefined);
    // Contrôle de l'échelle exacte : le fichier émis est relu, ses formats comparés aux feuilles.
    const relu = relirePdf(octets);
    // (C2, D1b) Les fenêtres non vides doivent être déclarées (Viewport, Measure) et l'impression sans ajustement.
    const declarees = pages.reduce((n, p) => n + p.fenetres.filter((w) => !w.vide).length, 0);
    if (!relu || relu.pages.length !== pages.length || relu.pages.some((p, i) => Math.abs(p.largeur - pages[i]!.largeur) > 0.05 || Math.abs(p.hauteur - pages[i]!.hauteur) > 0.05) || relu.echelles.length !== declarees || !relu.sansAjustement) return setErreurFeuille(t("planche.feuilles.erreur.pdf"));
    setErreurFeuille(null);
    telechargerFichier(new Blob([octets as BlobPart], { type: "application/pdf" }), fichier);
    const mire = pages.some((p) => p.mire);
    setNoteFeuille(t("planche.feuilles.note.pdf", { pages: String(relu.pages.length), formats: [...new Set(relu.pages.map((p) => `${p.largeur} × ${p.hauteur} mm`))].join(", ") }) + (relu.echelles.length ? ` ${t("planche.feuilles.note.pdf-mesurable", { echelles: [...new Set(relu.echelles)].join(", ") })}` : "") + (mire ? ` ${t("planche.feuilles.note.pdf-mire")}` : "") + ` ${polices ? t("planche.feuilles.note.pdf-police") : t("planche.feuilles.note.pdf-sans-police")}` + (police.remplaces.length ? ` ${t("planche.feuilles.note.pdf-remplaces", { caracteres: police.remplaces.join(" ") })}` : "") + (police.absents.length ? ` ${t("planche.feuilles.note.pdf-absents", { caracteres: police.absents.join(" ") })}` : ""));
  };
  /**
   * Feuilles en DXF (cas 4, lot C4, étape 5) : un fichier DXF R2000 par feuille cochée (feuille entière en millimètres
   * papier) ou par vue (en mètres, à l'échelle réelle) ; chaque fichier émis est relu avant d'être téléchargé.
   */
  const [decocheesDxf, setDecocheesDxf] = useState<ReadonlySet<string>>(new Set());
  const cocheesDxf = new Set(feuillesListe.filter((f) => !decocheesDxf.has(f.id)).map((f) => f.id));
  const [contenuDxf, setContenuDxf] = useState<ContenuDxf>("feuille");
  const [erreurDxf, setErreurDxf] = useState<string | null>(null);
  const [noteDxf, setNoteDxf] = useState<string | null>(null);
  const disponibiliteCommandeDxf = (id: IdCommandeDxf) => disponibiliteDxf(id, { cochees: cocheesDxf.size });
  const executerDxf = (id: IdCommandeDxf) => {
    setPanneau("feuilles-dxf");
    if (id === "feuilles-dxf" || !disponibiliteCommandeDxf(id).disponible) return;
    const m = hist.present.modele;
    const fichiers: { nom: string; texte: string }[] = [];
    let vides = 0;
    for (const f of feuillesListe.filter((x) => cocheesDxf.has(x.id))) {
      const base = nomFichierFeuille(motifNomsFeuilles, f, "dxf").replace(/\.dxf$/, "");
      if (contenuDxf === "feuille") fichiers.push({ nom: `${base}.dxf`, texte: dxfFeuille(composerFeuille(m, f, libellesFeuille())) });
      else
        f.fenetres.forEach((w, i) => {
          const texte = dxfVue(m, f, w.id, { separateur: LANGUE_INTERFACE === "en" ? "." : "," });
          if (texte === null) vides++;
          else fichiers.push({ nom: `${base}-v${i + 1}.dxf`, texte });
        });
    }
    if (fichiers.length === 0) return setErreurDxf(t("planche.dxf.erreur.vide"));
    // Contrôle : chaque fichier est relu (version R2000, calques déclarés) avant d'être téléchargé.
    if (fichiers.some((x) => relireDxf(x.texte)?.version !== "AC1015")) return setErreurDxf(t("planche.dxf.erreur.relecture"));
    setErreurDxf(null);
    for (const x of fichiers) telechargerFichier(new Blob([x.texte], { type: "application/dxf" }), x.nom);
    setNoteDxf(t(vides ? "planche.dxf.note.vides" : "planche.dxf.note.ecrits", { nombre: String(fichiers.length), noms: fichiers.map((x) => x.nom).join(", "), vides: String(vides) }));
  };
  /**
   * Réserves de chantier (cas 4 du catalogue, étape 7b) : panneau hors colonne, outil Réserve, fiche saisie, levée datée.
   */
  /**
   * Fonds calés (cas 4 du catalogue, lot C4, étape 1) : panneau hors colonne, outil Calage, import d'une image, calage
   * sur deux points de longueur connue ou sur des paires de points, verrouillage.
   */
  const fondsListe = fondsDe(hist.present.modele);
  const [fondChoisiEtat, setFondChoisi] = useState<string | null>(null);
  const fondChoisi = fondsListe.find((f) => f.id === fondChoisiEtat) ?? fondsListe[0] ?? null;
  fondCourantRef.current = fondChoisi?.id ?? null;
  const [pointChoisiEtat, setPointChoisi] = useState<string | null>(null);
  const pointChoisi = fondChoisi?.points.some((p) => p.id === pointChoisiEtat) ? pointChoisiEtat : null;
  const [erreurFond, setErreurFond] = useState<string | null>(null);
  const [noteFond, setNoteFond] = useState<string | null>(null);
  const importFondRef = useRef<HTMLInputElement | null>(null);
  surPointCalagePoseRef.current = (fond, point) => {
    setFondChoisi(fond);
    setPointChoisi(point);
    setErreurFond(null);
    setNoteFond(null);
    setPanneau("fonds");
  };
  const disponibiliteCommandeFond = (id: IdCommandeFond) => disponibiliteFond(id, { fond: fondChoisi !== null, verrouille: fondChoisi?.verrouille ?? false, point: pointChoisi !== null, lecture: readOnly, cale: fondChoisi?.cale ?? false, pointDeBase: (hist.present.modele.annotations?.reglages?.pointDeBase ?? null) !== null, fiche: ficheRecue !== null, orthophoto: orthoAttente !== null });
  const operationFond = (r: ResultatFond, libelle: string, message: string | null): void => {
    if (!r.ok) return setErreurFond(t(`planche.fonds.erreur.${r.erreur}`));
    setErreurFond(null);
    setNoteFond(message);
    operer(libelle, () => ({ modele: r.modele, ...(message ? { message } : {}) }));
  };
  /** `calage` : orthophoto posée d'après son fichier de calage d'image, dans le système déclaré (déjà comparé au projet). */
  const importerUnFond = async (f: File, calage?: { readonly k: CalageImage; readonly fichier: string; readonly systeme: string; readonly pieces: readonly { readonly role: "calage" | "prj"; readonly fichier: File }[] }, pdf?: { readonly pose: (largeurPx: number, hauteurPx: number) => PoseFond | null; readonly message: string; readonly altitude: number }) => {
    // La Planche visée est retenue avant le décodage ; le fond se pose ensuite sur le modèle courant.
    const planche = indexRef.current.courante;
    let image: Awaited<ReturnType<typeof reduireFond>>;
    try {
      image = await reduireFond(f);
    } catch {
      return setErreurFond(t("planche.fonds.erreur.image"));
    }
    if (indexRef.current.courante !== planche) return;
    // Orthophoto : pose calculée avant l'archivage (un fichier de calage refusé n'archive rien).
    let pose: { pose: PoseFond; geo: GeoFond } | undefined;
    if (calage) {
      const r = poseDepuisCalageImage(calage.k, histRef.current.present.modele.annotations?.reglages?.pointDeBase ?? null, image.largeur / image.largeurOriginal);
      if ("erreur" in r) return setErreurFond(t(`planche.fonds.erreur.calage-${r.erreur}`));
      pose = { pose: r.pose, geo: { fichier: calage.fichier.slice(0, 200), systeme: calage.systeme, coefficients: [calage.k.a, calage.k.d, calage.k.b, calage.k.e, calage.k.c, calage.k.f] } };
    }
    // Page scannée d'un PDF reçu (lot C4, étape 4) : posée à l'échelle de la page, calée (non verrouillée).
    const posePdf = pdf ? pdf.pose(image.largeur, image.hauteur) : null;
    if (pdf && !posePdf) return setErreurFond(t("planche.pdf.erreur.cisaillement"));
    // L'original est archivé tel quel en base avant la pose (décision du 27 novembre 2026) : sans archive, pas de fond.
    setNoteFond(t("planche.fonds.note.archivage"));
    let original: OriginalFond;
    try {
      original = { ...(await archiverOriginalFond(f)), largeurPx: image.largeurOriginal, hauteurPx: image.hauteurOriginal };
      // Fichiers de calage (world file, .prj) archivés tels quels eux aussi (D-GD-29) : leurs références vont au fond.
      if (pose && calage && calage.pieces.length) {
        const archives = [];
        for (const p of calage.pieces) archives.push(await archiverPieceCalage(p.fichier, p.role));
        pose = { ...pose, geo: { ...pose.geo, archives } };
      }
    } catch (e) {
      setNoteFond(null);
      return setErreurFond(t(`planche.fonds.erreur.archive-${e instanceof ErreurArchiveFond ? e.code : "serveur"}`));
    }
    // (F10, lot 1) Résolution déclarée par le fichier d'origine (PNG pHYs, JPEG JFIF), lue telle quelle ; rien n'est deviné.
    let pppLu: number | null = null;
    try {
      pppLu = resolutionDeclaree(new Uint8Array(await f.slice(0, 256 * 1024).arrayBuffer()));
    } catch {
      pppLu = null;
    }
    if (indexRef.current.courante !== planche) return;
    const n = niveauxTries(hist.present.modele).find((x) => x.id === niveauChoisi);
    let pose2: string | null = null;
    let erreur: string | null = null;
    const message = pdf ? pdf.message : calage ? t("planche.fonds.note.ortho-posee", { nom: f.name, calage: calage.fichier, systeme: calage.systeme }) : t("planche.fonds.note.importe", { nom: f.name });
    operer(t(pdf ? "planche.pdf.poser-fond-pdf" : calage ? "planche.fonds.importer-orthophoto" : "planche.fonds.importer-fond"), (m) => {
      const r = importerFond(m, { nom: f.name, image: image.image, largeurPx: image.largeur, hauteurPx: image.hauteur, altitude: pdf ? pdf.altitude : (n?.altitude ?? 0), original, pppLu, ...(pose ?? {}), ...(posePdf ? { pose: posePdf } : {}) });
      if (!r.ok) {
        erreur = r.erreur;
        return null;
      }
      pose2 = r.id;
      return { modele: r.modele, message };
    });
    if (erreur) return setErreurFond(t(`planche.fonds.erreur.${erreur}`));
    setErreurFond(null);
    setNoteFond(message);
    if (pose2) {
      setFondChoisi(pose2);
      setPointChoisi(null);
    }
    setPanneau("fonds");
  };
  // Fiche de calage (lot C4, étape 2) : fiche du projet, fiche reçue comparée, orthophoto en attente de son système.
  const [auteurFiche, setAuteurFiche] = useState("");
  const [dateFiche, setDateFiche] = useState(dateDuJour);
  const [ficheRecue, setFicheRecue] = useState<{ nom: string; fiche: FicheCalage } | null>(null);
  const [orthoAttente, setOrthoAttente] = useState<{ fichier: File; k: CalageImage; calage: string; nomPrj: string | null; pieces: readonly { readonly role: "calage" | "prj"; readonly fichier: File }[] } | null>(null);
  const [systemeOrtho, setSystemeOrtho] = useState("");
  const importFicheRef = useRef<HTMLInputElement | null>(null);
  const importOrthoRef = useRef<HTMLInputElement | null>(null);
  const ficheProjet = ficheDuProjet(hist.present.modele, referenceNiveaux, auteurFiche, /^\d{4}-\d{2}-\d{2}$/.test(dateFiche) ? dateFiche : dateDuJour());
  const nomFichierSur = (s: string): string => s.normalize("NFC").replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/^-+|-+$/g, "") || "planche";
  const lireFiche = async (f: File) => {
    setNoteFond(null);
    if (f.size > FICHE_MAX * 4) return setErreurFond(t("planche.fonds.erreur.fiche-taille"));
    let texte: string;
    try {
      texte = await f.text();
    } catch {
      return setErreurFond(t("planche.fonds.erreur.fiche-lecture"));
    }
    const r = lireFicheCalage(texte);
    if ("erreur" in r) return setErreurFond(t(`planche.fonds.erreur.fiche-${r.erreur}`, { ligne: String(r.ligne) }));
    setErreurFond(null);
    setFicheRecue({ nom: f.name, fiche: r.fiche });
    setNoteFond(t("planche.fonds.note.fiche-recue", { nom: f.name }));
    setPanneau("fonds");
  };
  const lireOrthophoto = async (fichiers: readonly File[]) => {
    setNoteFond(null);
    setOrthoAttente(null);
    const extension = (f: File) => f.name.toLowerCase().split(".").pop() ?? "";
    const image = fichiers.find((f) => f.type === "image/png" || f.type === "image/jpeg");
    const monde = fichiers.find((f) => (EXTENSIONS_CALAGE_IMAGE as readonly string[]).includes(extension(f)));
    const prj = fichiers.find((f) => extension(f) === "prj");
    if (!image) return setErreurFond(t("planche.fonds.erreur.ortho-image"));
    if (!monde) return setErreurFond(t("planche.fonds.erreur.ortho-calage"));
    let k: CalageImage | null = null;
    let wkt: string | null = null;
    try {
      k = monde.size <= 4096 ? lireCalageImage(await monde.text()) : null;
      wkt = prj && prj.size <= 65536 ? await prj.text() : null;
    } catch {
      k = null;
    }
    if (!k) return setErreurFond(t("planche.fonds.erreur.ortho-calage-illisible"));
    const systeme = wkt ? systemeDuPrj(wkt) : null;
    const projet = histRef.current.present.modele.annotations?.reglages?.pointDeBase?.systeme ?? null;
    if (!projet) return setErreurFond(t("planche.fonds.erreur.calage-point-de-base"));
    if (systeme?.code) {
      if (normaliserSysteme(systeme.code) !== normaliserSysteme(projet)) return setErreurFond(t("planche.fonds.erreur.ortho-systeme", { fichier: systeme.code, projet }));
      return importerUnFond(image, { k, fichier: monde.name, systeme: systeme.code, pieces: [{ role: "calage", fichier: monde }, ...(prj ? [{ role: "prj" as const, fichier: prj }] : [])] });
    }
    // Sans .prj lisible : le système est demandé, jamais supposé.
    setErreurFond(null);
    setSystemeOrtho("");
    setOrthoAttente({ fichier: image, k, calage: monde.name, nomPrj: systeme?.nom ?? (prj ? prj.name : null), pieces: [{ role: "calage", fichier: monde }, ...(prj ? [{ role: "prj" as const, fichier: prj }] : [])] });
    setPanneau("fonds");
  };
  const executerFond = (id: IdCommandeFond) => {
    if (id === "fonds") return setPanneau("fonds");
    if (!disponibiliteCommandeFond(id).disponible) return;
    setPanneau("fonds");
    if (id === "importer-fond") return importFondRef.current?.click();
    if (id === "importer-fiche") return importFicheRef.current?.click();
    if (id === "importer-orthophoto") return importOrthoRef.current?.click();
    if (id === "exporter-fiche") {
      const fichier = `fiche-calage-${nomFichierSur(plancheDe(indexRef.current).nom)}.txt`;
      telechargerFichier(new Blob([ecrireFicheCalage(ficheProjet)], { type: "text/plain;charset=utf-8" }), fichier);
      setErreurFond(null);
      return setNoteFond(t("planche.fonds.note.fiche-exportee", { fichier }));
    }
    if (id === "ignorer-fiche") {
      setFicheRecue(null);
      setErreurFond(null);
      return setNoteFond(t("planche.fonds.note.fiche-ignoree"));
    }
    if (id === "appliquer-fiche" && ficheRecue) {
      const r = appliquerFiche(hist.present.modele, ficheRecue.fiche);
      if (!r.ok) return setErreurFond(t(`planche.fonds.erreur.${r.erreur}`));
      const message = t("planche.fonds.note.fiche-appliquee", { pdb: t(r.pointDeBase ? "planche.fonds.note.pdb-repris" : "planche.fonds.note.pdb-inchange"), niveaux: String(r.niveauxAjoutes) });
      operer(t("planche.fonds.appliquer-fiche"), () => ({ modele: r.modele, message }));
      setFicheRecue(null);
      setErreurFond(null);
      return setNoteFond(message);
    }
    if (id === "poser-orthophoto" && orthoAttente) {
      const saisi = systemeOrtho.trim();
      if (saisi === "") return setErreurFond(t("planche.fonds.erreur.ortho-systeme-vide"));
      const projet = hist.present.modele.annotations?.reglages?.pointDeBase?.systeme ?? "";
      if (normaliserSysteme(saisi) !== normaliserSysteme(projet)) return setErreurFond(t("planche.fonds.erreur.ortho-systeme", { fichier: saisi, projet }));
      const o = orthoAttente;
      setOrthoAttente(null);
      // Système retenu sous l'écriture du projet (comparaison sans casse ni espaces).
      return void importerUnFond(o.fichier, { k: o.k, fichier: o.calage, systeme: projet, pieces: o.pieces });
    }
    if (id === "exporter-calage-fond" && fondChoisi) {
      const k = calageImageDuFond(fondChoisi, hist.present.modele.annotations?.reglages?.pointDeBase ?? null, fondChoisi.original?.largeurPx);
      if (!k) return setErreurFond(t("planche.fonds.erreur.calage-export"));
      const base = (fondChoisi.nom || "fond").replace(/\.[^.]*$/, "");
      const fichier = `${nomFichierSur(base)}.${fondChoisi.original?.type === "image/png" ? "pgw" : "jgw"}`;
      telechargerFichier(new Blob([ecrireCalageImage(k)], { type: "text/plain" }), fichier);
      setErreurFond(null);
      return setNoteFond(t("planche.fonds.note.calage-exporte", { fichier }));
    }
    if (!fondChoisi) return;
    const m = hist.present.modele;
    if (id === "caler-fond") return operationFond(calerFond(m, fondChoisi.id), t("planche.fonds.caler-fond"), t("planche.fonds.note.cale", { nom: fondChoisi.nom }));
    if (id === "verrouiller-fond") return operationFond(verrouillerFond(m, fondChoisi.id, !fondChoisi.verrouille), t(fondChoisi.verrouille ? "planche.fonds.deverrouiller" : "planche.fonds.verrouiller-fond"), t(fondChoisi.verrouille ? "planche.fonds.note.deverrouille" : "planche.fonds.note.verrouille"));
    if (id === "supprimer-point-calage" && pointChoisi) {
      operationFond(supprimerPointCalage(m, fondChoisi.id, pointChoisi), t("planche.fonds.supprimer-point-calage"), t("planche.fonds.note.point-supprime", { point: pointChoisi }));
      return setPointChoisi(null);
    }
    if (id === "supprimer-fond") {
      operationFond(supprimerFond(m, fondChoisi.id), t("planche.fonds.supprimer-fond"), t("planche.fonds.note.supprime", { nom: fondChoisi.nom }));
      setFondChoisi(null);
    }
  };
  // Références verrouillées (lot C4, étape 3) : fiche dans le dessin, fichier archivé en base et relu à l'ouverture.
  const referencesListe = referencesDe(hist.present.modele);
  const [referenceChoisieEtat, setReferenceChoisie] = useState<string | null>(null);
  const referenceChoisie = referencesListe.find((r) => r.id === referenceChoisieEtat) ?? referencesListe[0] ?? null;
  const [erreurReference, setErreurReference] = useState<string | null>(null);
  const [noteReference, setNoteReference] = useState<string | null>(null);
  const [uniteReference, setUniteReference] = useState<UniteReference>("m");
  /** Triangles relus de chaque fichier (unité du fichier), par empreinte ; « lecture » / « introuvable » sinon. */
  // Clé du cache : empreinte et axe vertical choisi, les positions relues portant déjà la conversion d'axe (un même
  // fichier posé deux fois avec deux axes garde ses deux orientations).
  const cleFichierReference = (r: { readonly fichier: { readonly empreinte: string }; readonly axe?: string | undefined }) => `${r.fichier.empreinte}|${r.axe ?? "z"}`;
  const [fichiersReferences, setFichiersReferences] = useState<Readonly<Record<string, { readonly positions: Float32Array } | "lecture" | "introuvable">>>({});
  /** (Cas 4, lot C4, étape 7f) Nuages relus du fichier archivé, par empreinte. */
  const [fichiersNuages, setFichiersNuages] = useState<Readonly<Record<string, NuagePointsLu | "lecture" | "introuvable">>>({});
  const [recolementBrut, setRecolement] = useState<{ reference: string; tolerance: number | null; resultat: ResultatRecolement; points: Vec3[]; modele: unknown } | null>(null);
  // Le résultat ne vaut que pour le modèle contrôlé : placement, tolérance, version ou dessin modifiés le rendent périmé.
  const recolement = recolementBrut && recolementBrut.modele === hist.present.modele ? recolementBrut : null;
  const importReferenceRef = useRef<HTMLInputElement | null>(null);
  const modeImportReference = useRef<"charger" | "recharger">("charger");
  // (F19, lot 3) Planches du compte (fiches du serveur) : version la plus récente de chaque source, et source absente
  // (supprimée, ou serveur injoignable) : la référence reste listée, « introuvable », et n'est pas affichée.
  const [planchesCompte, setPlanchesCompte] = useState<readonly PlancheServeur[] | null | undefined>(undefined);
  const sourceAbsente = (r: Reference): boolean => r.source !== undefined && (planchesCompte === null || (planchesCompte !== undefined && !planchesCompte.some((p) => p.id === r.source!.planche)));
  const etatsReferences = Object.fromEntries(referencesListe.map((r) => {
    if (sourceAbsente(r)) return [r.id, "introuvable"] as const;
    if (r.source && planchesCompte === undefined) return [r.id, "lecture"] as const;
    const f = estNuage(r) ? fichiersNuages[r.fichier.empreinte] : fichiersReferences[cleFichierReference(r)];
    return [r.id, f === undefined || f === "lecture" ? "lecture" : f === "introuvable" ? "introuvable" : "chargee"] as const;
  }));
  /** (F19, lot 3) Objets à extraire : groupes ou composants de la racine choisis (hors édition d'un groupe). */
  const objetsAExtraire = (sel: readonly string[] = vue.selection ?? selectionRef.current): string[] => {
    if (dansRef.current !== undefined) return [];
    const m = hist.present.modele;
    const occs = sel.filter((id) => m.racine.occurrences[id]);
    return occs.length > 0 && occs.length === sel.length ? occs : [];
  };
  const disponibiliteCommandeReference = (id: IdCommandeReference) => disponibiliteReference(id, { reference: referenceChoisie !== null, chargee: referenceChoisie !== null && etatsReferences[referenceChoisie.id] === "chargee", lecture: readOnly, objets: objetsAExtraire().length > 0 });
  const operationReference = (r: ResultatReference, libelle: string, message: string | null): void => {
    if (!r.ok) return setErreurReference(t(`planche.references.erreur.${r.erreur}`));
    setErreurReference(null);
    setNoteReference(message);
    operer(libelle, () => ({ modele: r.modele, ...(message ? { message } : {}) }));
  };
  // Relecture des fichiers absents (ouverture d'un dessin, annulation d'une suppression) : une fois par empreinte.
  const enLecture = useRef(new Set<string>());
  useEffect(() => {
    for (const r of referencesListe) {
      if (estNuage(r)) continue;
      const cle = cleFichierReference(r);
      if (fichiersReferences[cle] !== undefined || enLecture.current.has(cle)) continue;
      enLecture.current.add(cle);
      void (async () => {
        let etat: { positions: Float32Array } | "introuvable";
        try {
          const octets = new Uint8Array(await lireFichierReference(r.fichier.id));
          etat = { positions: positionsReference(maillagesReference(r.format === "planche" ? "stl" : (r.format as Exclude<typeof r.format, "las" | "xyz" | "pts" | "planche">), await deplierSiZip(octets), r.axe ?? "z").maillages).positions };
        } catch {
          etat = "introuvable";
        }
        enLecture.current.delete(cle);
        setFichiersReferences((a) => ({ ...a, [cle]: etat }));
      })();
    }
  });
  // Vue mise à jour seulement quand les références, leurs fichiers relus, le récolement ou la vue elle-même changent.
  const dernierePoseReferences = useRef<{ vue: unknown; refs: unknown; fichiers: unknown; recolement: unknown; cle: string } | null>(null);
  useEffect(() => {
    const v = vueRef.current;
    if (!v) return;
    const cle = JSON.stringify(referencesListe.map((r) => [r.id, cleFichierReference(r), r.echelle, r.placement, r.visible, r.opacite, etatsReferences[r.id]]));
    const d = dernierePoseReferences.current;
    if (d && d.vue === v && d.cle === cle && d.fichiers === fichiersReferences && d.recolement === recolement) return;
    dernierePoseReferences.current = { vue: v, refs: null, fichiers: fichiersReferences, recolement, cle };
    const liste = referencesListe.flatMap((r) => {
      const f = fichiersReferences[cleFichierReference(r)];
      return f && typeof f === "object" && etatsReferences[r.id] === "chargee" ? [{ id: r.id, cle: cleFichierReference(r), positions: f.positions, echelle: r.echelle, placement: r.placement, visible: r.visible, opacite: r.opacite }] : [];
    });
    v.poserReferences(liste, recolement?.points ?? []);
  });
  const formatDuNom = (nom: string): "obj" | "stl" | "ifc" | null => {
    const e = nom.toLowerCase().split(".").pop();
    return e === "obj" || e === "stl" || e === "ifc" ? e : null;
  };
  const chargerFichierReference = async (f: File) => {
    const mode = modeImportReference.current;
    setNoteReference(null);
    if (formatNuageDuNom(f.name)) return chargerNuage(f, mode);
    const format = formatDuNom(f.name);
    if (!format) return setErreurReference(t("planche.references.erreur.format"));
    const planche = indexRef.current.courante;
    let octets: Uint8Array;
    let lu: ReturnType<typeof lireMaillages>;
    try {
      octets = new Uint8Array(await f.arrayBuffer());
      lu = lireMaillages(format, octets);
    } catch (e) {
      return setErreurReference(t(e instanceof ErreurImport && e.code === "unite" ? "planche.references.erreur.unite" : "planche.references.erreur.lecture"));
    }
    const { positions, triangles } = positionsReference(lu.maillages);
    if (triangles === 0) return setErreurReference(t("planche.references.erreur.lecture"));
    const echelle = lu.echelleFichier ?? ECHELLES_UNITE[uniteReference];
    setNoteReference(t("planche.references.note.archivage"));
    let fichier: Awaited<ReturnType<typeof archiverFichierReference>>;
    try {
      fichier = await archiverFichierReference(f, format);
    } catch (e) {
      setNoteReference(null);
      return setErreurReference(t(`planche.references.erreur.archive-${e instanceof ErreurFichierReference ? e.code : "serveur"}`));
    }
    if (indexRef.current.courante !== planche) return;
    setFichiersReferences((a) => ({ ...a, [cleFichierReference({ fichier })]: { positions } }));
    const m = histRef.current.present.modele;
    if (mode === "recharger" && referenceChoisie) {
      const r = rechargerReference(m, referenceChoisie.id, { nom: f.name, format, fichier, echelle, triangles, date: dateDuJour() });
      setRecolement(null);
      return operationReference(r, t("planche.references.recharger-reference"), r.ok ? t("planche.references.note.rechargee", { version: String(referenceChoisie.version + 1), triangles: triangles.toLocaleString(LOCALE) }) : null);
    }
    const r = ajouterReference(m, { nom: f.name, format, fichier, echelle, triangles, date: dateDuJour() });
    operationReference(r, t("planche.references.charger-reference"), t("planche.references.note.chargee", { nom: f.name, triangles: triangles.toLocaleString(LOCALE) }));
    if (r.ok) setReferenceChoisie(r.id);
    setPanneau("references");
  };
  const executerReference = (id: IdCommandeReference) => {
    if (id === "references") return setPanneau("references");
    if (!disponibiliteCommandeReference(id).disponible) return;
    setPanneau("references");
    if (id === "reference-planche") return ouvrirChoixPlanche();
    if (id === "extraire-planche-liee") return demanderNomExtrait();
    if (id === "recharger-reference" && referenceChoisie?.source) return void rechargerPlancheReference(referenceChoisie);
    if (id === "charger-reference" || id === "recharger-reference") {
      modeImportReference.current = id === "charger-reference" ? "charger" : "recharger";
      return importReferenceRef.current?.click();
    }
    if (!referenceChoisie) return;
    const m = hist.present.modele;
    if (id === "verrouiller-reference") return operationReference(verrouillerReference(m, referenceChoisie.id, !referenceChoisie.verrouille), t(referenceChoisie.verrouille ? "planche.references.deverrouiller" : "planche.references.verrouiller-reference"), t(referenceChoisie.verrouille ? "planche.references.note.deverrouillee" : "planche.references.note.verrouillee"));
    if (id === "afficher-reference") return operationReference(afficherReference(m, referenceChoisie.id, !referenceChoisie.visible), t(referenceChoisie.visible ? "planche.references.afficher-reference" : "planche.references.montrer"), t(referenceChoisie.visible ? "planche.references.note.masquee" : "planche.references.note.affichee"));
    if (id === "supprimer-reference") {
      operationReference(supprimerReference(m, referenceChoisie.id), t("planche.references.supprimer-reference"), t("planche.references.note.supprimee", { nom: referenceChoisie.nom }));
      setRecolement(null);
      return setReferenceChoisie(null);
    }
    if (id === "controler-recolement") {
      if (estNuage(referenceChoisie)) return setErreurReference(t("planche.nuage.recolement"));
      const f = fichiersReferences[cleFichierReference(referenceChoisie)];
      if (!f || typeof f !== "object") return;
      const points = sommetsDuDessin(m);
      const resultat = controlerRecolement(points, trianglesAuProjet(referenceChoisie, f.positions), referenceChoisie.tolerance);
      setErreurReference(null);
      setNoteReference(null);
      setRecolement({ reference: referenceChoisie.id, tolerance: referenceChoisie.tolerance, resultat, modele: m, points: (resultat.horsTolerance ?? []).map((x) => ({ x: points[x.point]![0], y: points[x.point]![1], z: points[x.point]![2] })) });
    }
  };
  // ——— F19, lot 3 (point 74) : une Planche du compte en référence liée ; « Extraire en Planche liée ».
  // Le serveur ne garde que la dernière version d'une Planche : la version prise est archivée comme un fichier de
  // référence (maillage STL), relu à l'ouverture comme les autres ; la fiche garde la Planche source et sa version.
  const relirePlanchesCompte = useCallback(async (): Promise<readonly PlancheServeur[] | null> => {
    const l = await listerPlanchesServeur();
    setPlanchesCompte(l);
    return l;
  }, []);
  const clePlanchesReferencees = planchesReferencees(hist.present.modele).join("|");
  useEffect(() => {
    if (clePlanchesReferencees || panneau === "references") void relirePlanchesCompte();
  }, [clePlanchesReferencees, panneau, indexPlanches.courante, relirePlanchesCompte]);
  /** Choix de la Planche : `null` fermé ; sinon en lecture, illisible, ou les Planches du compte (refusées comprises). */
  const [choixPlanche, setChoixPlanche] = useState<null | "lecture" | "erreur" | readonly { readonly fiche: PlancheServeur; readonly refusee: boolean }[]>(null);
  /** Une Planche qui prend, directement ou par ses références, la Planche ouverte : la prendre ferait une boucle. */
  const mene = async (depart: string, cible: string): Promise<boolean> => {
    const vues = new Set<string>();
    let file = [depart];
    for (let profondeur = 0; file.length && profondeur < 8; profondeur++) {
      const suivante: string[] = [];
      for (const id of file) {
        if (id === cible) return true;
        if (vues.has(id)) continue;
        vues.add(id);
        const p = await lirePlancheServeur(id);
        if (p) suivante.push(...planchesReferencees(p.modele));
      }
      file = suivante;
    }
    return false;
  };
  const ouvrirChoixPlanche = () => {
    if (choixPlanche !== null) return setChoixPlanche(null);
    const courante = indexRef.current.courante;
    setErreurReference(null);
    setChoixPlanche("lecture");
    void (async () => {
      const l = await relirePlanchesCompte();
      if (!l) return setChoixPlanche("erreur");
      const autres = l.filter((p) => p.id !== courante);
      const refus = await Promise.all(autres.map((p) => mene(p.id, courante)));
      if (indexRef.current.courante !== courante) return;
      setChoixPlanche(autres.map((fiche, i) => ({ fiche, refusee: refus[i]! })));
    })();
  };
  /** Maillage d'une version de Planche archivé comme fichier de référence ; `null` (message posé) si vide ou refusé. */
  const archiverPlanche = async (nom: string, modele: Modele): Promise<{ fichier: Awaited<ReturnType<typeof archiverFichierReference>>; triangles: number; positions: Float32Array } | null> => {
    const stl = exporterStl(modele, nom);
    if (stl.triangles === 0) {
      setErreurReference(t("planche.references.planche.erreur-vide"));
      return null;
    }
    const octets = new TextEncoder().encode(stl.contenu);
    try {
      const fichier = await archiverFichierReference(new File([octets], `${nom}.stl`, { type: "model/stl" }), "stl");
      return { fichier, triangles: stl.triangles, positions: positionsReference(maillagesReference("stl", octets).maillages).positions };
    } catch (e) {
      setErreurReference(t(`planche.references.erreur.archive-${e instanceof ErreurFichierReference ? e.code : "serveur"}`));
      return null;
    }
  };
  const prendrePlanche = async (id: string) => {
    setChoixPlanche(null);
    setErreurReference(null);
    const courante = indexRef.current.courante;
    if (await mene(id, courante)) return setErreurReference(t("planche.references.planche.refusee-note"));
    const p = await lirePlancheServeur(id);
    if (!p) return setErreurReference(t("planche.references.planche.erreur-source"));
    setNoteReference(t("planche.references.note.archivage"));
    const a = await archiverPlanche(p.nom, p.modele);
    setNoteReference(null);
    if (!a || indexRef.current.courante !== courante) return;
    setFichiersReferences((x) => ({ ...x, [cleFichierReference({ fichier: a.fichier })]: { positions: a.positions } }));
    const r = ajouterReference(histRef.current.present.modele, { nom: p.nom, format: "planche", fichier: a.fichier, echelle: 1, triangles: a.triangles, date: dateDuJour(), source: { planche: p.id, version: p.version, modifieLe: p.modifieLe } });
    operationReference(r, t("planche.references.reference-planche"), t("planche.references.planche.note-prise", { nom: p.nom, version: String(p.version), triangles: a.triangles.toLocaleString(LOCALE) }));
    if (r.ok) setReferenceChoisie(r.id);
  };
  const rechargerPlancheReference = async (ref: Reference) => {
    if (!ref.source || readOnly) return;
    setErreurReference(null);
    const courante = indexRef.current.courante;
    const p = await lirePlancheServeur(ref.source.planche);
    void relirePlanchesCompte();
    if (!p) return setErreurReference(t("planche.references.planche.erreur-source"));
    if (p.version <= ref.source.version) return setNoteReference(t("planche.references.planche.a-jour"));
    const a = await archiverPlanche(p.nom, p.modele);
    if (!a || indexRef.current.courante !== courante) return;
    setFichiersReferences((x) => ({ ...x, [cleFichierReference({ fichier: a.fichier })]: { positions: a.positions } }));
    setRecolement(null);
    const r = rechargerReference(histRef.current.present.modele, ref.id, { nom: p.nom, format: "planche", fichier: a.fichier, echelle: 1, triangles: a.triangles, date: dateDuJour(), source: { planche: p.id, version: p.version, modifieLe: p.modifieLe } });
    operationReference(r, t("planche.references.recharger-reference"), r.ok ? t("planche.references.planche.note-rechargee", { version: String(p.version) }) : null);
  };
  /** Objets à extraire, retenus quand le nom est demandé dans Mesures. */
  const extractionRef = useRef<readonly string[]>([]);
  const demanderNomExtrait = () => {
    const ids = objetsAExtraire(selectionRef.current);
    if (!ids.length || readOnly) return;
    extractionRef.current = ids;
    setAttenteNomExtrait(true);
    setTexte({ texte: t("planche.references.planche.extraire.propose", { nom: nomCourant }), statut: "frappe" });
    setMessage(t("planche.references.planche.extraire.taper-nom"));
    requestAnimationFrame(() => champMesures.current?.select());
  };
  demanderNomExtraitRef.current = demanderNomExtrait;
  extraireRef.current = async (nom: string) => {
    const ids = extractionRef.current;
    const m = histRef.current.present.modele;
    const courante = indexRef.current.courante;
    const ex = extraireObjets(m, ids);
    if (!ex) return setMessage(t("planche.references.planche.motif-extraire"));
    const nomPlanche = nom.slice(0, BORNES_PLANCHE_SERVEUR.nom);
    setMessage(t("planche.references.planche.extraire.en-cours"));
    const id = nouvelId(indexRef.current);
    const issue = await envoyerPlanche(id, nomPlanche, ex.extrait, 0, []);
    if (issue.genre !== "enregistre") return setMessage(t(issue.genre === "limite" ? "planche.references.planche.extraire.limite" : issue.genre === "refus" ? "planche.references.planche.extraire.refus" : "planche.references.planche.extraire.hors-ligne"));
    void relirePlanchesCompte();
    const a = await archiverPlanche(nomPlanche, ex.extrait);
    if (!a) return setMessage(t("planche.references.planche.extraire.change", { nom: nomPlanche }));
    if (histRef.current.present.modele !== m || indexRef.current.courante !== courante) return setMessage(t("planche.references.planche.extraire.change", { nom: nomPlanche }));
    setFichiersReferences((x) => ({ ...x, [cleFichierReference({ fichier: a.fichier })]: { positions: a.positions } }));
    const r = ajouterReference(ex.reste, { nom: nomPlanche, format: "planche", fichier: a.fichier, echelle: 1, triangles: a.triangles, date: dateDuJour(), source: { planche: id, version: issue.version, modifieLe: issue.modifieLe, extraite: true } });
    if (!r.ok) return setMessage(t(`planche.references.erreur.${r.erreur}`));
    const note = t(ids.length === 1 ? "planche.references.planche.extraire.note-un" : "planche.references.planche.extraire.note", { nombre: String(ids.length), nom: nomPlanche, version: String(issue.version) });
    operer(t("planche.references.extraire-planche-liee"), () => ({ modele: r.modele, selection: [], message: note }));
    setReferenceChoisie(r.id);
  };
  // PDF reçu (lot C4, étape 4) : PDF lu dans le navigateur, original archivé en base, échelle confirmée avant insertion.
  const [pdfRecu, setPdfRecu] = useState<EtatPdf | null>(null);
  const [pagePdf, setPagePdf] = useState(0);
  const [modePdf, setModePdf] = useState<"mesure" | "barre" | null>(null);
  const [pointsPdf, setPointsPdf] = useState<readonly PointPdf[]>([]);
  const [longueurBarrePdf, setLongueurBarrePdf] = useState("");
  const [echellePdf, setEchellePdf] = useState("");
  const [echelleConfirmee, setEchelleConfirmee] = useState<number | null>(null);
  const [niveauPdfEtat, setNiveauPdf] = useState<string | null>(null);
  const niveauPdf = niveaux.some((n) => n.id === niveauPdfEtat) ? niveauPdfEtat : niveauChoisi;
  const [originePdf, setOriginePdf] = useState({ x: "0", y: "0" });
  const [erreurPdf, setErreurPdf] = useState<string | null>(null);
  const [notePdf, setNotePdf] = useState<string | null>(null);
  const importPdfRef = useRef<HTMLInputElement | null>(null);
  const pageCourantePdf = pdfRecu?.pages[pagePdf] ?? null;
  const propositionPdf = pageCourantePdf ? (echellesDuTexte(pageCourantePdf.textes)[0] ?? null) : null;
  const papierBarre = modePdf === "barre" && pointsPdf.length === 2 ? Math.hypot(pointsPdf[1]!.x - pointsPdf[0]!.x, pointsPdf[1]!.y - pointsPdf[0]!.y) : null;
  const echelleBarrePdf = papierBarre !== null ? echelleDeLaBarre(papierBarre, Number(longueurBarrePdf.trim().replace(",", "."))) : null;
  const echelleSaisiePdf = (() => {
    const v = echellePdf.trim().replace(",", ".");
    return v === "" ? null : Number(v);
  })();
  const disponibiliteCommandePdf = (id: IdCommandePdf) =>
    disponibilitePdf(id, {
      page: pageCourantePdf !== null,
      vectorielle: pageCourantePdf !== null && estPageVectorielle(pageCourantePdf),
      image: pageCourantePdf !== null && pageCourantePdf.images.length > 0,
      proposee: echelleSaisiePdf !== null || echelleBarrePdf !== null || propositionPdf !== null,
      confirmee: echelleConfirmee !== null,
      lecture: readOnly,
    });
  const changerPagePdf = (i: number) => {
    setPagePdf(i);
    setPointsPdf([]);
    setModePdf(null);
    setEchelleConfirmee(null);
    setEchellePdf("");
    setErreurPdf(null);
  };
  const lireFichierPdf = async (f: File) => {
    setErreurPdf(null);
    setNotePdf(null);
    const octets = new Uint8Array(await f.arrayBuffer());
    const lu = await lirePdfRecuAsync(octets);
    if (!lu.ok) return setErreurPdf(t(`planche.pdf.erreur.${lu.erreur}`));
    setPdfRecu({ nom: f.name, fichier: null, pages: lu.pages });
    changerPagePdf(0);
    setPanneau("pdf-recu");
    // L'original est archivé tel quel en base ; sans archive, la page reste consultable mais n'est pas insérée.
    setNotePdf(t("planche.pdf.note.archivage"));
    try {
      const fichier = await archiverFichierReference(f, "pdf");
      setPdfRecu((a) => (a && a.nom === f.name ? { ...a, fichier: { id: fichier.id, empreinte: fichier.empreinte } } : a));
      setNotePdf(t("planche.pdf.note.lu", { nom: f.name, pages: String(lu.pages.length) }));
    } catch (e) {
      setNotePdf(null);
      setErreurPdf(t(`planche.references.erreur.archive-${e instanceof ErreurFichierReference ? e.code : "serveur"}`));
    }
  };
  const executerPdf = (id: IdCommandePdf) => {
    if (id === "pdf-recu") return setPanneau("pdf-recu");
    if (!disponibiliteCommandePdf(id).disponible) return;
    setPanneau("pdf-recu");
    if (id === "ouvrir-pdf") return importPdfRef.current?.click();
    if (id === "mesurer-pdf" || id === "barre-echelle-pdf") {
      const m = id === "mesurer-pdf" ? "mesure" : "barre";
      setPointsPdf([]);
      return setModePdf(modePdf === m ? null : m);
    }
    const page = pageCourantePdf;
    if (!page) return;
    if (id === "confirmer-echelle-pdf") {
      // Priorité : l'échelle tapée, puis la barre pointée, puis l'échelle écrite dans la page.
      const e = echelleSaisiePdf ?? echelleBarrePdf ?? propositionPdf?.echelle ?? null;
      if (!estEchellePdf(e)) return setErreurPdf(t("planche.pdf.erreur.echelle"));
      setErreurPdf(null);
      setEchelleConfirmee(e);
      setEchellePdf(String(Math.round(e * 1000) / 1000));
      return setNotePdf(t("planche.pdf.echelle.confirmee", { echelle: String(Math.round(e * 1000) / 1000) }));
    }
    if (echelleConfirmee === null) return;
    const x = Number(originePdf.x.trim().replace(",", "."));
    const y = Number(originePdf.y.trim().replace(",", "."));
    if (!Number.isFinite(x) || !Number.isFinite(y) || originePdf.x.trim() === "" || originePdf.y.trim() === "") return setErreurPdf(t("planche.pdf.erreur.position"));
    const altitude = niveaux.find((n) => n.id === niveauPdf)?.altitude ?? 0;
    const echelleTexte = String(Math.round(echelleConfirmee * 1000) / 1000);
    // Le PDF d'origine doit être archivé tel quel avant toute pose, tracé inséré comme page posée en fond.
    if (!pdfRecu?.fichier) return setErreurPdf(t("planche.references.erreur.archive-serveur"));
    if (id === "inserer-pdf") {
      const nom = t("planche.pdf.groupe", { nom: pdfRecu.nom, numero: String(page.numero) });
      const description = t("planche.pdf.description", { nom: pdfRecu.nom, numero: String(page.numero), echelle: echelleTexte, id: pdfRecu.fichier.id, empreinte: pdfRecu.fichier.empreinte });
      let erreur: string | null = null;
      let compte = { traits: 0, arcs: 0, courbes: 0 };
      const message = t("planche.pdf.note.inseree", { numero: String(page.numero), echelle: echelleTexte, traits: page.traits.length.toLocaleString(LOCALE), arcs: page.arcs.length.toLocaleString(LOCALE), nom });
      operer(t("planche.pdf.inserer-pdf"), (m) => {
        const r = insererPagePdf(m, page, { echelle: echelleConfirmee, x, y, altitude, nom, description });
        if (!r.ok) {
          erreur = r.erreur;
          return null;
        }
        compte = { traits: r.traits, arcs: r.arcs, courbes: r.courbes };
        return { modele: r.modele, message };
      });
      if (erreur) return setErreurPdf(t(`planche.pdf.erreur.${erreur}`));
      setErreurPdf(null);
      return setNotePdf(compte.traits + compte.arcs + compte.courbes > 0 ? message : null);
    }
    // Poser en fond : la plus grande image de la page, posée à l'échelle de la page.
    const img = [...page.images].sort((a, b) => b.largeurPx * b.hauteurPx - a.largeurPx * a.hauteurPx)[0];
    if (!img) return;
    const essai = poseImagePdf(img, echelleConfirmee, x, y);
    if ("erreur" in essai) return setErreurPdf(t(`planche.pdf.erreur.${essai.erreur}`));
    void (async () => {
      let fichier: File;
      try {
        fichier = await fichierImagePdf(img, `${(pdfRecu?.nom ?? "plan.pdf").replace(/\.pdf$/i, "")}-p${page.numero}`);
      } catch {
        return setErreurPdf(t("planche.pdf.erreur.image"));
      }
      setErreurPdf(null);
      await importerUnFond(fichier, undefined, {
        pose: (l, h) => {
          const r = poseImagePdf({ ...img, largeurPx: l, hauteurPx: h }, echelleConfirmee, x, y);
          return "pose" in r ? r.pose : null;
        },
        message: t("planche.pdf.note.fond", { numero: String(page.numero), echelle: echelleTexte }),
        altitude,
      });
    })();
  };
  const reservesListe = reservesDe(hist.present.modele);
  const [reserveChoisieEtat, setReserveChoisie] = useState<string | null>(null);
  const reserveChoisie = reservesListe.find((r) => r.id === reserveChoisieEtat) ?? null;
  const [filtreReserves, setFiltreReserves] = useState<{ lot: string | null; statut: StatutReserve | null }>({ lot: null, statut: null });
  const [erreurReserve, setErreurReserve] = useState<string | null>(null);
  const [noteReserve, setNoteReserve] = useState<string | null>(null);
  surReservePoseeRef.current = (id) => {
    setReserveChoisie(id);
    setErreurReserve(null);
    setNoteReserve(null);
    setPanneau("reserves");
  };
  const disponibiliteCommandeReserve = (id: IdCommandeReserve) => disponibiliteReserve(id, { reserve: reserveChoisie !== null, lecture: readOnly });
  const operationReserve = (r: ResultatReserve, libelle: string, message: string | null): void => {
    if (!r.ok) return setErreurReserve(t(`planche.reserves.erreur.${r.erreur}`));
    setErreurReserve(null);
    setNoteReserve(message);
    operer(libelle, () => ({ modele: r.modele, ...(message ? { message } : {}) }));
  };
  const executerReserve = (id: IdCommandeReserve) => {
    if (id === "reserves") return setPanneau("reserves");
    if (!disponibiliteCommandeReserve(id).disponible || !reserveChoisie) return;
    setPanneau("reserves");
    const m = hist.present.modele;
    if (id === "lever-reserve") {
      const levee = reserveChoisie.statut === "ouverte";
      return operationReserve(leverReserve(m, reserveChoisie.id, dateDuJour()), t(levee ? "planche.reserves.lever-reserve" : "planche.reserves.rouvrir"), t(levee ? "planche.reserves.note.levee" : "planche.reserves.note.rouverte", { numero: String(reserveChoisie.numero) }));
    }
    if (id === "supprimer-reserve") {
      operationReserve(supprimerReserve(m, reserveChoisie.id), t("planche.reserves.supprimer-reserve"), t("planche.reserves.note.supprimee", { numero: String(reserveChoisie.numero) }));
      setReserveChoisie(null);
    }
  };
  const modifierUneReserve = (v: Parameters<typeof modifierReserve>[2]) => reserveChoisie && operationReserve(modifierReserve(hist.present.modele, reserveChoisie.id, v), t("planche.reserves.fiche"), null);
  const joindrePhoto = async (f: File) => {
    // La réserve et la Planche visées sont retenues avant le décodage ; la photo s'applique ensuite au modèle courant
    // (dans `operer`), jamais à un instantané : une modification faite pendant le décodage n'est pas perdue.
    const cible = reserveChoisie?.id;
    const planche = indexRef.current.courante;
    if (!cible) return;
    let photo: Awaited<ReturnType<typeof reduirePhoto>>;
    try {
      photo = await reduirePhoto(f);
    } catch {
      return setErreurReserve(t("planche.reserves.erreur.photo"));
    }
    if (indexRef.current.courante !== planche) return;
    let erreur: string | null = null;
    operer(t("planche.reserves.fiche"), (m) => {
      const r = modifierReserve(m, cible, { photo });
      if (!r.ok) {
        erreur = r.erreur;
        return null;
      }
      return { modele: r.modele };
    });
    setErreurReserve(erreur ? t(`planche.reserves.erreur.${erreur}`) : null);
  };
  /**
   * Contrôle de l'enveloppe (cas 4 du catalogue, étape 7c) : panneau hors colonne ; le calcul tourne dans un travailleur,
   * relancé à la fin de chaque opération (après un court délai) tant que le contrôle est actif ; rien n'est modifié.
   */
  const enveloppe = enveloppeDe(hist.present.modele);
  const [regleChoisieEtat, setRegleChoisie] = useState<string | null>(null);
  const regleChoisie = enveloppe.regles.find((r) => r.id === regleChoisieEtat) ?? null;
  const [controleEnveloppe, setControleEnveloppe] = useState<{ resultat: ResultatControleEnveloppe | null; calcul: boolean }>({ resultat: null, calcul: false });
  const [erreurEnveloppe, setErreurEnveloppe] = useState<string | null>(null);
  const [noteEnveloppe, setNoteEnveloppe] = useState<string | null>(null);
  const controleurEnveloppeRef = useRef<ControleurEnveloppe | null>(null);
  useEffect(() => {
    if (!enveloppe.controle) {
      controleurEnveloppeRef.current?.arreter();
      setControleEnveloppe({ resultat: null, calcul: false });
      return;
    }
    const c = (controleurEnveloppeRef.current ??= creerControleurEnveloppe((resultat, err) => {
      setControleEnveloppe({ resultat, calcul: false });
      if (err) setErreurEnveloppe(err);
    }));
    setControleEnveloppe((x) => ({ ...x, calcul: true }));
    const m = hist.present.modele;
    const minuterie = window.setTimeout(() => c.demander(m), 150);
    return () => window.clearTimeout(minuterie);
  }, [hist.present.modele, enveloppe.controle]);
  useEffect(() => () => controleurEnveloppeRef.current?.arreter(), []);
  useEffect(() => {
    const r = controleEnveloppe.resultat;
    const v = vueRef.current;
    if (!v) return;
    if (!r || !enveloppe.controle) return v.poserControleEnveloppe(null);
    const contenu = r.lignes.find((l) => l.genre === "contenu");
    const m = hist.present.modele;
    const env = enveloppe.objet ? m.racine.occurrences[enveloppe.objet] : undefined;
    v.poserControleEnveloppe({
      hors: r.hors,
      point: contenu?.etat === "ecart" ? contenu.point : null,
      texte: contenu?.valeur ? t("planche.enveloppe.hors", { valeur: `${contenu.valeur.toLocaleString(LOCALE, { maximumFractionDigits: 2, minimumFractionDigits: 2 })} m` }) : "",
      seuils: enveloppe.regles.filter((x) => x.seuil !== null).map((x) => ({ z: x.seuil as number, texte: t("planche.enveloppe.seuil-vue", { libelle: x.libelle }) })),
      emprise: (env ? boiteOccurrence(m, env.id) : null) ?? v.emprise(),
    });
  }, [controleEnveloppe.resultat]); // eslint-disable-line react-hooks/exhaustive-deps
  const objetEnveloppe = (): string | null => {
    const s = selectionRef.current;
    return s.length === 1 && hist.present.modele.racine.occurrences[s[0]!] ? s[0]! : null;
  };
  const nomObjetEnveloppe = (id: string | null): string | null => {
    const o = id ? hist.present.modele.racine.occurrences[id] : undefined;
    return o ? (o.nom ?? hist.present.modele.definitions[o.definition]?.nom ?? id) : null;
  };
  const disponibiliteCommandeEnveloppe = (id: IdCommandeEnveloppe) => disponibiliteEnveloppe(id, { objet: objetEnveloppe() !== null, regle: regleChoisie !== null, lecture: readOnly, plein: enveloppeDe(hist.present.modele).regles.length >= REGLES_HAUTEUR_MAX });
  const operationEnveloppe = (r: ResultatReglages, libelle: string, message: string | null): boolean => {
    if (!r.ok) {
      setErreurEnveloppe(t(`planche.enveloppe.erreur.${r.erreur}`));
      return false;
    }
    setErreurEnveloppe(null);
    setNoteEnveloppe(message);
    operer(libelle, () => ({ modele: r.modele, ...(message ? { message } : {}) }));
    return true;
  };
  const executerEnveloppe = (id: IdCommandeEnveloppe) => {
    if (id === "enveloppe") return setPanneau("enveloppe");
    if (!disponibiliteCommandeEnveloppe(id).disponible) return;
    setPanneau("enveloppe");
    const m = hist.present.modele;
    if (id === "definir-enveloppe") {
      const objet = objetEnveloppe();
      operationEnveloppe(definirEnveloppe(m, objet), t("planche.enveloppe.definir-enveloppe"), t("planche.enveloppe.note.definie", { nom: nomObjetEnveloppe(objet) ?? "" }));
    } else if (id === "controler-enveloppe") {
      operationEnveloppe(basculerControle(m), t("planche.enveloppe.controler-enveloppe"), t(enveloppe.controle ? "planche.enveloppe.note.inactif" : "planche.enveloppe.note.actif"));
    } else if (id === "ajouter-regle-hauteur") {
      const r = ajouterRegleHauteur(m, t("planche.enveloppe.regle-nouvelle"));
      if (operationEnveloppe(r, t("planche.enveloppe.ajouter-regle-hauteur"), null) && r.id) setRegleChoisie(r.id);
    } else if (id === "supprimer-regle-hauteur" && regleChoisie) {
      operationEnveloppe(supprimerRegleHauteur(m, regleChoisie.id), t("planche.enveloppe.supprimer-regle-hauteur"), t("planche.enveloppe.note.supprimee", { libelle: regleChoisie.libelle }));
      setRegleChoisie(null);
    }
  };
  const cadrerLigneEnveloppe = (l: LigneControle) => {
    const p = l.point;
    if (!p) return;
    const d = 1.5;
    vueRef.current?.cadrer({ min: { x: p.x - d, y: p.y - d, z: p.z - d }, max: { x: p.x + d, y: p.y + d, z: p.z + d } }, margesVue(racineRef.current));
  };
  /**
   * Liens de consultation (cas 4 du catalogue, étape 7d) : copie figée de la Planche, lue sans compte par son lien ;
   * le dessin n'est jamais modifié par le lien. Liste relue à l'ouverture du panneau.
   */
  const [liensConsultation, setLiensConsultation] = useState<readonly LienConsultation[]>([]);
  const [liensCharges, setLiensCharges] = useState(false);
  const [lienChoisiEtat, setLienChoisi] = useState<string | null>(null);
  const lienChoisi = liensConsultation.find((l) => l.jeton === lienChoisiEtat) ?? null;
  const [echeanceLien, setEcheanceLien] = useState("");
  const [mesureLien, setMesureLien] = useState(true);
  const [envoiLien, setEnvoiLien] = useState(false);
  const [erreurLien, setErreurLien] = useState<string | null>(null);
  const [noteLien, setNoteLien] = useState<string | null>(null);
  const messageErreurLien = (e: unknown): string => {
    const code = e instanceof ErreurConsultation ? e.code : "";
    return t(code === "unauthorized" || (e instanceof ErreurConsultation && e.statut === 401) ? "planche.consultation.erreur.compte" : code === "reseau" ? "planche.consultation.erreur.reseau" : e instanceof ErreurConsultation && e.statut === 413 ? "planche.consultation.erreur.taille" : code === "limite" ? "planche.consultation.erreur.limite" : "planche.consultation.erreur.serveur");
  };
  useEffect(() => {
    if (panneau !== "consultations") return;
    let annule = false;
    listerLiens()
      .then((l) => { if (!annule) { setLiensConsultation(l); setLiensCharges(true); } })
      .catch((e) => { if (!annule) { setErreurLien(messageErreurLien(e)); setLiensCharges(true); } });
    return () => { annule = true; };
  }, [panneau]); // eslint-disable-line react-hooks/exhaustive-deps
  const disponibiliteCommandeConsultation = (id: IdCommandeConsultation) => disponibiliteConsultation(id, { lien: lienChoisi !== null, actif: lienChoisi !== null && lienActif(lienChoisi, dateDuJour()), occupe: envoiLien });
  const executerConsultation = (id: IdCommandeConsultation) => {
    if (id === "partager-lien") return setPanneau("consultations");
    if (!disponibiliteCommandeConsultation(id).disponible) return;
    setPanneau("consultations");
    if (id === "creer-lien") {
      setEnvoiLien(true);
      setErreurLien(null);
      void creerLien({ nom: nomCourant, modele: hist.present.modele, echeance: echeanceLien || null, mesure: mesureLien })
        .then((l) => {
          setLiensConsultation((x) => [l, ...x]);
          setLienChoisi(l.jeton);
          setNoteLien(t("planche.consultation.note.cree"));
        })
        .catch((e) => setErreurLien(messageErreurLien(e)))
        .finally(() => setEnvoiLien(false));
    } else if (id === "copier-lien" && lienChoisi) {
      const adresse = adresseLien(lienChoisi.jeton, window.location.origin);
      if (!navigator.clipboard) setNoteLien(adresse);
      else void navigator.clipboard.writeText(adresse).then(
        () => setNoteLien(t("planche.consultation.note.copie", { adresse })),
        () => setNoteLien(adresse),
      );
    } else if (id === "revoquer-lien" && lienChoisi) {
      setEnvoiLien(true);
      setErreurLien(null);
      void revoquerLien(lienChoisi.jeton)
        .then((l) => {
          setLiensConsultation((x) => x.map((y) => (y.jeton === l.jeton ? l : y)));
          setNoteLien(t("planche.consultation.note.revoque"));
        })
        .catch((e) => setErreurLien(messageErreurLien(e)))
        .finally(() => setEnvoiLien(false));
    }
  };
  const executerFeuille = (id: IdCommandeFeuille) => {
    if (id === "feuilles") {
      setEchelleVraie(false);
      return setPanneau("feuilles");
    }
    if (!disponibiliteCommandeFeuille(id).disponible) return;
    setPanneau("feuilles");
    const m = hist.present.modele;
    if (id === "nouvelle-feuille") {
      const numero = numeroFeuilleSuivant(m);
      const r = operationFeuille(creerFeuille(m, { numero, nom: t("planche.feuilles.nom-defaut", { numero }) }), t("planche.feuilles.nouvelle-feuille"), t("planche.feuilles.note.creee", { numero }));
      if (r?.ok) {
        setFeuilleChoisie(r.id);
        setFenetreChoisie(null);
      }
      return;
    }
    if (!feuilleChoisie) return;
    if (id === "supprimer-feuille") return void operationFeuille(supprimerFeuille(m, feuilleChoisie.id), t("planche.feuilles.supprimer-feuille"), t("planche.feuilles.note.supprimee", { numero: feuilleChoisie.numero }));
    if (id === "ajouter-fenetre") {
      const n = feuilleChoisie.fenetres.length;
      const r = operationFeuille(ajouterFenetre(m, feuilleChoisie.id, { scene: null, echelle: 50, coupe: null, x: 30 + 10 * n, y: 20 + 10 * n }), t("planche.feuilles.ajouter-fenetre"), null);
      if (r?.ok) setFenetreChoisie(r.id);
      return;
    }
    if (id === "supprimer-fenetre") return void (fenetreChoisie && operationFeuille(supprimerFenetre(m, feuilleChoisie.id, fenetreChoisie), t("planche.feuilles.supprimer-fenetre"), null));
    if (id === "exporter-feuille-svg") return void emettreFeuilleTexte("svg", feuilleChoisie);
    if (id === "exporter-feuille-html") return void emettreFeuilleTexte("html", feuilleChoisie);
    if (id === "controler-lisibilite") return void controlerUneFeuille();
    if (id === "imprimer-feuille") {
      setLisibilite(null);
      return setImpressionOuverte(feuilleChoisie.id);
    }
    if (id === "proposer-echelle-format") {
      if (!fenetreChoisie || !compositionFeuille) return;
      const couples = proposerEchelleFormat(compositionFeuille, fenetreChoisie, feuilleChoisie.sens);
      setPropositions({ fenetre: fenetreChoisie, couples });
      setErreurFeuille(null);
      return setNoteFeuille(couples.length ? t("planche.feuilles.note.propositions", { nombre: String(couples.length) }) : t("planche.feuilles.propositions-aucune"));
    }
    // (C2, D3d) Profil en long : le chemin est la sélection (arêtes du modèle, une seule chaîne).
    if (id === "profil-en-long") {
      const chemin = selectionRef.current.filter((x) => !!m.racine.aretes[x]);
      const n = feuilleChoisie.fenetres.length;
      setErreurFeuille(null);
      const r = operationFeuille(ajouterFenetre(m, feuilleChoisie.id, { scene: null, echelle: 100, coupe: null, x: 30 + 10 * n, y: 20 + 10 * n, nature: "profil", profil: { chemin } }), t("planche.feuilles.profil-en-long"), t("planche.feuilles.note.profil"));
      if (r?.ok) setFenetreChoisie(r.id);
      return;
    }
    // (C2, D4a) Coter dans la fenêtre, coter les niveaux (sur l'aperçu), cote de contrôle sur l'arête sélectionnée.
    if (id === "coter-fenetre" || id === "coter-niveaux") {
      if (!fenetreChoisie) return;
      setErreurFeuille(null);
      setReperage(null);
      setCotation({ fenetre: fenetreChoisie, mode: id === "coter-fenetre" ? "cote" : "niveaux" });
      return setNoteFeuille(t(id === "coter-fenetre" ? "planche.feuilles.note.coter-fenetre" : "planche.feuilles.note.coter-niveaux"));
    }
    // (C2, D4c) Repérage : un mode sur l'aperçu, terminé par « Terminer » ; la cotation en cours est quittée.
    if (id === "points-coordonnes" || id === "noter-objet" || id === "surface-hachuree" || id === "poser-symbole") {
      const mode = id === "points-coordonnes" ? "point" : id === "noter-objet" ? "note" : id === "surface-hachuree" ? "surface" : "symbole";
      if (mode !== "symbole" && !fenetreChoisie) return;
      setErreurFeuille(null);
      setCotation(null);
      setReperage({ mode, fenetre: fenetreChoisie });
      return setNoteFeuille(t(`planche.feuilles.note.${id}`));
    }
    if (id === "cote-controle") {
      const ar = m.racine.aretes[selectionRef.current[0] ?? ""];
      if (!ar) return;
      setErreurFeuille(null);
      return void operationFeuille(ajouterControle(m, feuilleChoisie.id, ar.a, ar.b, t("planche.feuilles.controles.nom-defaut", { n: String((feuilleChoisie.controles?.length ?? 0) + 1) })), t("planche.feuilles.cote-controle"), t("planche.feuilles.note.controle"));
    }
    if (id === "extraire-detail") {
      if (!fenetreChoisie) return;
      setErreurFeuille(null);
      setCadrageDetail(fenetreChoisie);
      return setNoteFeuille(t("planche.feuilles.note.cadrer-detail"));
    }
    if (id === "lier-fenetres") {
      if (!fenetreChoisie) return;
      const w = feuilleChoisie.fenetres.find((x) => x.id === fenetreChoisie);
      if (!w) return;
      if (w.lien) return void operationFeuille(delierFenetre(m, feuilleChoisie.id, w.id), t("planche.feuilles.lier-fenetres"), t("planche.feuilles.note.deliees"));
      const autre = feuilleChoisie.fenetres.find((x) => x.id !== w.id && !x.elevation && Math.abs(x.echelle - w.echelle) < 1e-9);
      if (!autre) return setErreurFeuille(t("planche.feuilles.motif.lier"));
      const rang = (id: string) => String(feuilleChoisie.fenetres.findIndex((x) => x.id === id) + 1);
      // La fenêtre choisie s'aligne sur l'autre, qui reste en place.
      return void operationFeuille(lierFenetres(m, feuilleChoisie.id, autre.id, w.id), t("planche.feuilles.lier-fenetres"), t("planche.feuilles.note.liees", { a: rang(autre.id), b: rang(w.id) }));
    }
    if (id === "echelle-vraie") {
      setImpressionOuverte(null);
      setEchelleVraie(true);
      return setNoteFeuille(t(lireEtalonnage() ? "planche.feuilles.note.echelle-vraie" : "planche.feuilles.note.echelle-vraie-sans", { numero: feuilleChoisie.numero }));
    }
    if (id === "exporter-feuille-pdf") return void emettrePdf([feuilleChoisie], nomFichierFeuille(motifNomsFeuilles, feuilleChoisie));
    if (id === "exporter-jeu-pdf") {
      const jeu = feuillesListe.filter((f) => cocheesFeuilles.has(f.id));
      const premier = nomFichierFeuille(motifNomsFeuilles, jeu[0]!).replace(/\.pdf$/, "");
      void emettrePdf(jeu, `${premier}${jeu.length > 1 ? `-${jeu.length}` : ""}.pdf`);
    }
  };
  const modifierUneFeuille = (v: ModificationFeuille) => feuilleChoisie && operationFeuille(modifierFeuille(hist.present.modele, feuilleChoisie.id, v), t("planche.feuilles.feuilles"), null);
  // (C2, D1a) Table des échelles du gabarit d'agence : un pas par réglage.
  const reglerUneTableEchelles = (lignes: readonly LigneEchelle[]) => {
    const r = reglerTableEchelles(hist.present.modele, lignes);
    if (!r.ok) return setErreurFeuille(t(`planche.feuilles.table.erreur.${r.erreur}`));
    setErreurFeuille(null);
    operer(t("planche.feuilles.table.titre"), () => ({ modele: r.modele }));
  };
  const reglerUneTableCalques = (table: TableCalques) => {
    const r = reglerTableCalques(hist.present.modele, table);
    if (!r.ok) return setErreurFeuille(t(`planche.feuilles.calques.erreur.${r.erreur}`));
    setErreurFeuille(null);
    operer(t("planche.feuilles.calques.titre"), () => ({ modele: r.modele }));
  };
  const reglerUneTablePlumes = (lignes: readonly LignePlume[]) => {
    const r = reglerTablePlumes(hist.present.modele, lignes);
    if (!r.ok) return setErreurFeuille(t(`planche.feuilles.plumes.erreur.${r.erreur}`));
    setErreurFeuille(null);
    operer(t("planche.feuilles.plumes.titre"), () => ({ modele: r.modele }));
  };
  const modifierUneFenetre = (v: ModificationFenetre | { position: string }) => {
    if (!feuilleChoisie || !fenetreChoisie) return;
    let patch: ModificationFenetre;
    if ("position" in v) {
      const morceaux = v.position.split(";").map((x) => lireNombreSaisi(x));
      if (morceaux.length !== 2 || morceaux.some((x) => x === null)) return setErreurFeuille(t("planche.feuilles.erreur.position"));
      patch = { x: morceaux[0]!, y: morceaux[1]! };
    } else patch = v;
    operationFeuille(modifierFenetre(hist.present.modele, feuilleChoisie.id, fenetreChoisie, patch), t("planche.feuilles.feuilles"), null);
  };
  /**
   * Murs à épaisseur (cas 4 du catalogue, étape 4) : épaisseur et hauteur saisies dans la barre d'options de l'outil Mur
   * (valeurs de départ de l'outil, jamais une donnée du projet) ; « Murs depuis les arêtes » pose un mur par chaîne
   * d'arêtes horizontales choisies, en un pas. Jonctions non raccordées signalées, jamais corrigées.
   */
  const [saisieMur, setSaisieMur] = useState({ epaisseur: "0,20", hauteur: "2,50", couches: "", type: "" });
  const [noteMur, setNoteMur] = useState<string | null>(null);
  // Lot C1, étape 7 (D4-F5-027) : couches saisies (nom facultatif et épaisseur) ; saisies, l'épaisseur est leur somme.
  // (Suite C1, point 2) Type choisi dans la barre : ses couches sont relues dans la Planche à chaque rendu (un type changé
  // dans son panneau change aussi les murs posés ensuite) ; le champ Couches en est le reflet.
  const typeChoisiMur = saisieMur.type ? hist.present.modele.annotations?.typesMurs?.[saisieMur.type] : undefined;
  const texteCouchesType = (ty: { readonly couches: readonly CoucheMur[] }) => ty.couches.map((c) => `${c.nom ? `${c.nom} ` : ""}${texteSaisieMetres(c.epaisseur, SEPARATEUR_DECIMAL)}`).join(" ; ");
  const couchesMur = typeChoisiMur ? typeChoisiMur.couches.map((c) => ({ ...c })) : saisieMur.couches.trim() === "" ? null : lireCouches(saisieMur.couches);
  const couchesMurInvalides = !typeChoisiMur && saisieMur.couches.trim() !== "" && couchesMur === null;
  useEffect(() => {
    if (typeChoisiMur && saisieMur.couches !== texteCouchesType(typeChoisiMur)) setSaisieMur((x) => ({ ...x, couches: texteCouchesType(typeChoisiMur) }));
  }, [typeChoisiMur]); // eslint-disable-line react-hooks/exhaustive-deps
  const sommeCouchesMur = couchesMur ? couchesMur.reduce((t, c) => t + c.epaisseur, 0) : null;
  const parametresMur = (() => {
    if (couchesMurInvalides || (couchesMur && couchesMur.length > COUCHES_MUR_MAX)) return null;
    const e = sommeCouchesMur ?? lireNombreSaisi(saisieMur.epaisseur);
    const h = lireNombreSaisi(saisieMur.hauteur);
    // (Suite C1, point 2) Type choisi dans la barre : le mur posé porte le type et ses couches courantes.
    const type = typeChoisiMur ? typeChoisiMur.id : null;
    return e !== null && e > 0 && h !== null && h > 0 ? { epaisseur: e, hauteur: h, ...(couchesMur ? { couches: couchesMur } : {}), ...(type && couchesMur ? { type } : {}) } : null;
  })();
  useEffect(() => {
    murRef.current = parametresMur;
    rafraichir();
  }, [parametresMur?.epaisseur, parametresMur?.hauteur, parametresMur?.type, saisieMur.couches, typeChoisiMur, rafraichir]); // eslint-disable-line react-hooks/exhaustive-deps
  /**
   * Baies hébergées (cas 4, lot C1, étape 2) : genre, largeur, hauteur, allège et vantaux saisis dans la barre d'options de
   * l'outil Baie (valeurs de départ de l'outil, jamais une donnée du projet).
   */
  const [saisieBaie, setSaisieBaie] = useState<SaisieBaieBarre>({ genre: "fenetre", largeur: "1,20", hauteur: "1,35", allege: "0,95", vantaux: 2 });
  const parametresBaie = (() => {
    const l = lireNombreSaisi(saisieBaie.largeur);
    const h = lireNombreSaisi(saisieBaie.hauteur);
    const a = lireNombreSaisi(saisieBaie.allege);
    return l !== null && l > 0 && h !== null && h > 0 && a !== null && a >= 0 ? { genre: saisieBaie.genre, largeur: l, hauteur: h, allege: a, vantaux: saisieBaie.vantaux } : null;
  })();
  useEffect(() => {
    baieRef.current = parametresBaie;
    rafraichir();
  }, [parametresBaie?.genre, parametresBaie?.largeur, parametresBaie?.hauteur, parametresBaie?.allege, parametresBaie?.vantaux, rafraichir]); // eslint-disable-line react-hooks/exhaustive-deps
  /**
   * Dalles (cas 4, lot C1, étape 4a) : épaisseur, usage et décalage du dessus saisis dans la barre d'options de l'outil
   * Dalle (valeurs de départ de l'outil, jamais une donnée du projet).
   */
  const [saisieDalle, setSaisieDalle] = useState<SaisieDalleBarre>({ epaisseur: "0,22", usage: "plancher", decalage: "0,00" });
  const parametresDalle = (() => {
    const e = lireNombreSaisi(saisieDalle.epaisseur);
    const d = lireNombreSaisi(saisieDalle.decalage);
    return e !== null && e > 0 && d !== null ? { epaisseur: e, usage: saisieDalle.usage, decalage: d } : null;
  })();
  useEffect(() => {
    dalleRef.current = parametresDalle;
    rafraichir();
  }, [parametresDalle?.epaisseur, parametresDalle?.usage, parametresDalle?.decalage, rafraichir]); // eslint-disable-line react-hooks/exhaustive-deps
  /**
   * Toitures (cas 4, lot C1, étape 4b) : type, pente, épaisseur et base saisis dans la barre d'options de l'outil Toiture
   * (valeurs de départ de l'outil, jamais une donnée du projet).
   */
  /**
   * Escaliers (cas 4, lot C1, étape 4c) : niveaux, largeur, contremarches et paillasse saisis dans la barre d'options de
   * l'outil Escalier (valeurs de départ de l'outil, jamais une donnée du projet). Sans choix : départ = niveau de travail
   * (ou le plus bas), arrivée = le niveau suivant.
   */
  const [saisieEscalier, setSaisieEscalier] = useState<SaisieEscalierBarre>({ depart: null, arrivee: null, largeur: "1,00", marches: "16", paillasse: "0,18" });
  const departEscalier = niveaux.some((n) => n.id === saisieEscalier.depart) ? saisieEscalier.depart : (niveauTravailValide ?? niveaux[0]?.id ?? null);
  // Arrivée par défaut : le niveau le plus bas au-dessus du départ (l'ordre d'affichage des niveaux n'y joue pas).
  const altitudeDepart = niveaux.find((n) => n.id === departEscalier)?.altitude;
  const arriveeEscalier = niveaux.some((n) => n.id === saisieEscalier.arrivee)
    ? saisieEscalier.arrivee
    : altitudeDepart === undefined
      ? null
      : ([...niveaux].filter((n) => n.altitude > altitudeDepart).sort((x, y) => x.altitude - y.altitude)[0]?.id ?? null);
  const parametresEscalier = (() => {
    const l = lireNombreSaisi(saisieEscalier.largeur);
    const c = lireNombreSaisi(saisieEscalier.marches);
    const p = lireNombreSaisi(saisieEscalier.paillasse);
    return departEscalier && arriveeEscalier && departEscalier !== arriveeEscalier && l !== null && l > 0 && c !== null && Number.isInteger(c) && c >= 2 && p !== null && p > 0 ? { depart: departEscalier, arrivee: arriveeEscalier, largeur: l, contremarches: c, paillasse: p } : null;
  })();
  useEffect(() => {
    escalierRef.current = parametresEscalier;
    rafraichir();
  }, [parametresEscalier?.depart, parametresEscalier?.arrivee, parametresEscalier?.largeur, parametresEscalier?.contremarches, parametresEscalier?.paillasse, rafraichir]); // eslint-disable-line react-hooks/exhaustive-deps
  /**
   * Garde-corps (famille F07, lot 1, point 45) : façon de suivre et valeurs saisies dans la barre d'options (vides au départ :
   * Fadi ne fournit aucune hauteur ni aucun vide) ; « Modifier le chemin » d'un garde-corps rouvert met son identifiant
   * dans `remplace` le temps du tracé.
   */
  const [saisieGardeCorps, setSaisieGardeCorps] = useState<SaisieGardeCorpsBarre>({ suivre: "rive", hauteur: "", pas: "", barreau: "", vide: "", mainCourante: "", agence: null });
  const [gardeCorpsRemplace, setGardeCorpsRemplace] = useState<string | null>(null);
  const parametresGardeCorps = ((): ParametresOutilGardeCorps | null => {
    const [hauteur, pas, barreau, vide, mainCourante] = (["hauteur", "pas", "barreau", "vide", "mainCourante"] as const).map((c) => lireNombreSaisi(saisieGardeCorps[c]));
    if (hauteur == null || pas == null || barreau == null || vide == null || mainCourante == null) return null;
    const valeurs = { hauteur, pas, barreau, vide, mainCourante };
    if (erreurParametresGardeCorps(valeurs) !== null) return null;
    return { valeurs, suivre: saisieGardeCorps.suivre, niveau: niveauTravailValide, ...(gardeCorpsRemplace ? { remplace: gardeCorpsRemplace } : {}) };
  })();
  const cleGardeCorps = parametresGardeCorps ? JSON.stringify(parametresGardeCorps) : "";
  useEffect(() => {
    gardeCorpsRef.current = parametresGardeCorps;
    rafraichir();
  }, [cleGardeCorps, rafraichir]); // eslint-disable-line react-hooks/exhaustive-deps
  // « Modifier le chemin » ne vaut que pendant l'outil Garde-corps.
  useEffect(() => {
    if (outilId !== "garde-corps") setGardeCorpsRemplace(null);
  }, [outilId]);
  const ecrireMetres = (v: number) => texteMetres(v, LANGUE_INTERFACE === "en" ? "." : ",");
  // Panneau d'un garde-corps rouvert (double-clic) : chaque valeur modifiée le régénère en un pas.
  const [gardeCorpsOuvert, setGardeCorpsOuvert] = useState<string | null>(null);
  ouvrirGardeCorpsRef.current = (id, occurrence) => {
    setSelection([occurrence]);
    setGardeCorpsOuvert(id);
    setPanneau("garde-corps");
    setMessage(t("planche.garde-corps.ouvert", { repere: repereGardeCorps(histRef.current.present.modele, id) }));
  };
  const regenererGardeCorps = (id: string, nom: string, changement: Partial<Record<ChampGardeCorps, number>>) =>
    operer(nom, (m) => {
      const r = modifierGardeCorps(m, id, changement);
      if (!r.ok) return { modele: m, message: t(`planche.garde-corps.erreur.${r.erreur}`) };
      const g = r.modele.annotations!.gardeCorps![id]!;
      const lu = lireChemin(r.modele, g.chemin);
      const k = lu ? calculGardeCorps(lu, g) : null;
      return { modele: r.modele, selection: [g.occurrence], message: t("planche.garde-corps.modifie.ok", { repere: repereGardeCorps(r.modele, id), poteaux: String(k?.poteaux.length ?? 0), barreaux: String(k?.barreaux.length ?? 0) }) };
    });
  const modifierValeurGardeCorps = (id: string, champ: ChampGardeCorps, texte: string) => {
    const v = lireNombreSaisi(texte);
    if (v === null || !(v > 0)) return setMessage(t("planche.garde-corps.erreur.nombre"));
    regenererGardeCorps(id, t("planche.garde-corps.modifier"), { [champ]: v });
  };
  const modifierCheminGardeCorps = (id: string) => {
    const g = histRef.current.present.modele.annotations?.gardeCorps?.[id];
    if (!g) return;
    setSaisieGardeCorps({ suivre: g.chemin.genre, hauteur: ecrireMetres(g.hauteur), pas: ecrireMetres(g.pas), barreau: ecrireMetres(g.barreau), vide: ecrireMetres(g.vide), mainCourante: ecrireMetres(g.mainCourante), agence: null });
    setGardeCorpsRemplace(id);
    demandeOutilRef.current("garde-corps");
    setMessage(t("planche.garde-corps.chemin.reprendre", { repere: repereGardeCorps(histRef.current.present.modele, id) }));
  };
  /**
   * Rampe (famille F07, lot 3, point 94) : niveaux, largeur, pente, palier, épaisseur et garde-corps saisis dans la barre
   * d'options (valeurs de départ de l'outil, jamais une donnée du projet ; sans choix : départ = niveau de travail, arrivée
   * = le niveau suivant). « Modifier le chemin » d'une rampe rouverte met son identifiant dans `remplace` le temps du tracé.
   */
  const [saisieRampe, setSaisieRampe] = useState<SaisieRampeBarre>({ depart: null, arrivee: null, largeur: "", pente: "", palier: "", epaisseur: "", gardeCorps: "aucun" });
  const [rampeRemplace, setRampeRemplace] = useState<string | null>(null);
  const departRampe = niveaux.some((n) => n.id === saisieRampe.depart) ? saisieRampe.depart : (niveauTravailValide ?? niveaux[0]?.id ?? null);
  const altitudeDepartRampe = niveaux.find((n) => n.id === departRampe)?.altitude;
  const arriveeRampe = niveaux.some((n) => n.id === saisieRampe.arrivee)
    ? saisieRampe.arrivee
    : altitudeDepartRampe === undefined
      ? null
      : ([...niveaux].filter((n) => n.altitude > altitudeDepartRampe).sort((x, y) => x.altitude - y.altitude)[0]?.id ?? null);
  const parametresRampe = ((): ParametresOutilRampe | null => {
    const [largeur, pente, palier, epaisseur] = (["largeur", "pente", "palier", "epaisseur"] as const).map((c) => lireNombreSaisi(saisieRampe[c]));
    if (!departRampe || !arriveeRampe || departRampe === arriveeRampe || largeur == null || pente == null || palier == null || epaisseur == null) return null;
    const valeurs = { depart: departRampe, arrivee: arriveeRampe, largeur, pente: pente / 100, palier, epaisseur };
    if (erreurParametresRampe(valeurs) !== null) return null;
    const cotes = saisieRampe.gardeCorps === "aucun" ? [] : saisieRampe.gardeCorps === "deux" ? (["gauche", "droite"] as const) : [saisieRampe.gardeCorps];
    return { valeurs, ...(rampeRemplace ? { remplace: rampeRemplace } : {}), ...(cotes.length > 0 ? { gardeCorps: { cotes, valeurs: parametresGardeCorps?.valeurs ?? null } } : {}) };
  })();
  const cleRampe = parametresRampe ? JSON.stringify(parametresRampe) : "";
  useEffect(() => {
    rampeRef.current = parametresRampe;
    rafraichir();
  }, [cleRampe, rafraichir]); // eslint-disable-line react-hooks/exhaustive-deps
  // « Modifier le chemin » ne vaut que pendant l'outil Rampe.
  useEffect(() => {
    if (outilId !== "rampe") setRampeRemplace(null);
  }, [outilId]);
  // Panneau d'une rampe rouverte (double-clic) : chaque valeur modifiée la régénère en un pas.
  const [rampeOuverte, setRampeOuverte] = useState<string | null>(null);
  ouvrirRampeRef.current = (id, occurrence) => {
    setSelection([occurrence]);
    setRampeOuverte(id);
    setPanneau("rampe");
    setMessage(t("planche.rampe.ouverte", { repere: repereRampe(histRef.current.present.modele, id) }));
  };
  const regenererRampe = (id: string, nom: string, changement: Partial<Record<ChampRampe, number>> & { depart?: string; arrivee?: string }) =>
    operer(nom, (m) => {
      const r = modifierRampe(m, id, changement);
      if (!r.ok) return { modele: m, message: t(`planche.rampe.erreur.${r.erreur}`) };
      const g = r.modele.annotations!.rampes![id]!;
      const k = lireRampe(r.modele, g);
      return { modele: r.modele, selection: [g.occurrence], message: t("planche.rampe.modifiee.ok", { repere: repereRampe(r.modele, id), troncons: String(k ? k.morceaux.filter((x) => x.genre === "troncon").length : 0), longueur: ecrireMetres(k?.longueurPlan ?? 0) }) };
    });
  const modifierValeurRampe = (id: string, champ: ChampRampe, texte: string) => {
    const v = lireNombreSaisi(texte.replace("%", "").trim());
    if (v === null || !(v > 0)) return setMessage(t("planche.rampe.erreur.nombre"));
    regenererRampe(id, t("planche.rampe.modifier"), { [champ]: champ === "pente" ? v / 100 : v });
  };
  const modifierCheminRampe = (id: string) => {
    const r = histRef.current.present.modele.annotations?.rampes?.[id];
    if (!r) return;
    setSaisieRampe({ depart: r.depart, arrivee: r.arrivee, largeur: ecrireMetres(r.largeur), pente: ecrireMetres(r.pente * 100), palier: ecrireMetres(r.palier), epaisseur: ecrireMetres(r.epaisseur), gardeCorps: "aucun" });
    setRampeRemplace(id);
    demandeOutilRef.current("rampe");
    setMessage(t("planche.rampe.chemin.reprendre", { repere: repereRampe(histRef.current.present.modele, id) }));
  };
  // « Garde-corps sur une rive… » : l'outil Garde-corps, façon de suivre « Rive de rampe ».
  const gardeCorpsSurRampe = (id: string) => {
    setSaisieGardeCorps((s) => ({ ...s, suivre: "rampe" }));
    setGardeCorpsRemplace(null);
    demandeOutilRef.current("garde-corps");
    setMessage(t("planche.rampe.garde-corps.choisir", { repere: repereRampe(histRef.current.present.modele, id) }));
  };
  const [saisieToiture, setSaisieToiture] = useState<SaisieToitureBarre>({ type: "deux-pans", pente: "35", epaisseur: "0,30", base: "0,00" });
  const parametresToiture = (() => {
    const p = lireNombreSaisi(saisieToiture.pente);
    const e = lireNombreSaisi(saisieToiture.epaisseur);
    const b = lireNombreSaisi(saisieToiture.base);
    const pente = saisieToiture.type === "plate" ? null : p;
    if (saisieToiture.type !== "plate" && (pente === null || pente <= 0 || pente >= 89)) return null;
    return e !== null && e > 0 && b !== null ? { type: saisieToiture.type, pente, epaisseur: e, decalage: b } : null;
  })();
  useEffect(() => {
    toitureRef.current = parametresToiture;
    const pb = lireNombreSaisi(saisieToiture.pente);
    penteBarreToitureRef.current = pb !== null && pb > 0 && pb < 89 ? pb : null;
    rafraichir();
  }, [parametresToiture?.type, parametresToiture?.pente, parametresToiture?.epaisseur, parametresToiture?.decalage, saisieToiture.pente, rafraichir]); // eslint-disable-line react-hooks/exhaustive-deps
  const aretesDeMur = (): string[] => {
    const c = hist.present.modele.racine;
    return selectionRef.current.filter((x) => c.aretes[x] && Math.abs(c.sommets[c.aretes[x]!.a]!.position.z - c.sommets[c.aretes[x]!.b]!.position.z) < 1e-6);
  };
  // Lot C1, étape 7 (D4-F5-027) : jonctions de murs non résolues marquées sur le dessin, motif au survol.
  useEffect(() => {
    try {
      vueRef.current?.poserMarquesJonctions(
        jonctionsNonResolues(hist.present.modele).map((j) => ({ point: { x: j.lieu.x, y: j.lieu.y, z: j.z }, genre: j.lieu.jonction === "noeud" ? "noeud" : "couches", motif: t(`planche.mur.marque.${j.lieu.jonction === "noeud" ? "noeud" : "couches"}`) })),
      );
    } catch {
      vueRef.current?.poserMarquesJonctions([]);
    }
  }, [hist.present.modele]);
  const referenceMur = (): ReferenceMur => (outilRef.current === "mur" ? ((etatMachineRef.current as { reference?: ReferenceMur } | null)?.reference ?? "axe") : "axe");
  const disponibiliteCommandeMur = (id: IdCommandeMur) => disponibiliteMur(id, { aretes: aretesDeMur().length, parametres: parametresMur !== null, dansObjet: dans !== undefined, lecture: readOnly });
  const noteJonctions = (n: number, j: readonly JonctionMur[]): string =>
    [t("planche.mur.note.poses", { nombre: String(n) }), ...(["croix", "noeud", "couches", "voisin-modifie"] as const).filter((k) => j.includes(k)).map((k) => t(`planche.mur.note.${k}`))].join(" ");
  const executerMur = (id: IdCommandeMur) => {
    if (!disponibiliteCommandeMur(id).disponible || !parametresMur) return;
    const reference = referenceMur();
    const traces = chainesDAretes(hist.present.modele, aretesDeMur());
    const r = poserMurs(hist.present.modele, traces, { ...parametresMur, reference });
    if (!r.ok) return setNoteMur(t(`planche.mur.erreur.${r.erreur}`));
    const message = noteJonctions(r.ids.length, r.jonctions);
    setNoteMur(message);
    const occ = r.ids.map((w) => r.modele.annotations?.murs?.[w]?.occurrence).filter((x): x is string => !!x);
    operer(t("planche.mur.depuis-aretes"), () => ({ modele: r.modele, selection: occ, message }));
    if (outilRef.current === "mur") configurerOutil("reference", reference);
  };
  /**
   * Lot C1, étape 1a : choisir un étage l'isole, en fait le niveau de travail (plan de travail à son altitude) et pose la
   * coupe horizontale à sa hauteur de plan ; `null` (« Tous les étages ») lève l'isolement et le niveau de travail.
   */
  const choisirEtage = (id: string | null, silencieux = false) => {
    const n = id ? niveaux.find((x) => x.id === id) : undefined;
    etageRef.current = n ? n.id : null;
    setEtageChoisiEtat(etageRef.current);
    if (n) {
      setNiveauChoisi(n.id);
      setNiveauTravailEtat(n.id);
      niveauTravailRef.current = n.id;
      changerContexte({ ...contexteTemporaire(histContexte.courant, repereDuNiveau(n)), plan: "xy" });
      setMessage(t("planche.etage.note", { nom: n.nom, coupe: texteAltitude(hauteurDePlan(n), SEPARATEUR_DECIMAL).replace(/^\+/, ""), altitude: texteAltitude(n.altitude + hauteurDePlan(n), SEPARATEUR_DECIMAL) }));
    } else {
      if (niveauTravailRef.current !== null) {
        setNiveauTravailEtat(null);
        niveauTravailRef.current = null;
        changerContexte(contexteDuModele());
      }
      if (!silencieux) setMessage(t("planche.etage.note.fin"));
    }
    vueRef.current?.majModele(histRef.current.present.modele);
    rafraichir();
  };
  /** Hauteur de plan saisie (sélecteur d'étage ou colonne Coupe du panneau Niveaux) : un pas d'annulation. */
  const poserCoupeNiveau = (id: string, texte: string) => {
    const v = lireHauteurDePlan(texte);
    if ("erreur" in v) return setErreurNiveau(v.erreur);
    const r = modifierHauteurDePlan(hist.present.modele, id, v.coupe);
    if (!r.ok) return setErreurNiveau(r.erreur);
    setErreurNiveau(null);
    if (r.modele !== hist.present.modele) operer(t("planche.niveaux.colonne.coupe"), () => ({ modele: r.modele }));
  };
  // Lot C1, étape 1c (D4-F5-117) : formulaire « Répéter l'étage » (état d'interface) et liens des étages.
  const [repetition, setRepetition] = useState<SaisieRepetition | null>(null);
  const [erreurRepetition, setErreurRepetition] = useState<ErreurRepetition | null>(null);
  const liensNiveaux = useMemo(() => Object.fromEntries(niveaux.map((n) => [n.id, etatLien(hist.present.modele, n.id)])) as Record<string, EtatLien>, [niveaux, hist.present.modele]);
  // Lot C1, étape 1c, deuxième partie (D4-F23-046) : formulaire « Altitude variable » (état d'interface).
  const [arase, setArase] = useState<SaisieArase | null>(null);
  const [erreurArase, setErreurArase] = useState<ErreurArase | null>(null);
  const saisieDeZone = (niveau: string, zone: string | null, raccord: number | undefined): SaisieArase => {
    const z = hist.present.modele.annotations?.niveaux?.[niveau]?.arase?.zones.find((x) => x.id === zone) ?? null;
    const txt = (v: number) => String(v).replace(".", SEPARATEUR_DECIMAL);
    return { niveau, zone: z?.id ?? null, nom: z?.nom ?? "", source: z?.source ?? "", points: z ? z.points.map((p) => `${txt(p.x)} ; ${txt(p.y)} ; ${txt(p.z)}`).join("\n") : "", raccord: raccord === undefined ? "" : (Number(raccord.toFixed(2)) === raccord ? raccord.toFixed(2) : String(raccord)).replace(".", SEPARATEUR_DECIMAL) };
  };
  // Le formulaire suit le modèle (Annuler, Rétablir, enregistrement) : un champ inchangé ne réécrit jamais une valeur annulée.
  useEffect(() => {
    setArase((a) => {
      if (!a) return a;
      const n = hist.present.modele.annotations?.niveaux?.[a.niveau];
      if (!n) return null;
      const zone = n.arase?.zones.some((z) => z.id === a.zone) ? a.zone : null;
      const f = saisieDeZone(a.niveau, zone, n.arase?.raccord);
      // Nouvelle zone pas encore enregistrée : la saisie en cours reste.
      return zone === null && a.zone === null ? { ...a, raccord: f.raccord } : f;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seul le modèle présent déclenche la resynchronisation
  }, [hist.present.modele]);
  const enregistrerZone = () => {
    if (!arase) return;
    const n = hist.present.modele.annotations?.niveaux?.[arase.niveau];
    if (!n) return;
    const avant = saisieDeZone(arase.niveau, arase.zone, n.arase?.raccord);
    // Rien de changé, ou nouvelle zone encore sans nom : on n'écrit rien.
    if (arase.nom === avant.nom && arase.source === avant.source && arase.points === avant.points) return;
    if (arase.zone === null && arase.nom.trim() === "") return;
    const pts = lirePointsMesures(arase.points);
    if ("erreur" in pts) return setErreurArase(pts.erreur);
    const r = poserZoneArase(hist.present.modele, arase.niveau, { nom: arase.nom, source: arase.source, points: pts.points }, arase.zone ?? undefined);
    if (!r.ok) return setErreurArase(r.erreur);
    setErreurArase(null);
    setArase({ ...arase, zone: r.id });
    operer(t("planche.arase.ouvrir"), () => ({ modele: r.modele }));
  };
  const enregistrerRaccord = () => {
    if (!arase) return;
    const v = lireRaccord(arase.raccord);
    if ("erreur" in v) return setErreurArase(v.erreur);
    const r = modifierRaccord(hist.present.modele, arase.niveau, v.raccord);
    if (!r.ok) return setErreurArase(r.erreur);
    setErreurArase(null);
    if (r.modele !== hist.present.modele) operer(t("planche.arase.champ.raccord"), () => ({ modele: r.modele }));
  };
  const changerRepetition = (f: SaisieRepetition) => {
    // Le nombre de fois change : les noms proposés suivent.
    const fois = Number(f.fois.trim().replace(/\s*fois$/i, ""));
    const noms = repetition && f.fois !== repetition.fois && Number.isInteger(fois) && fois > 0 ? nomsProposes(hist.present.modele, f.source, fois).join(", ") : f.noms;
    setRepetition({ ...f, noms });
  };
  const appliquerRepetition = () => {
    if (!repetition) return;
    const v = lireSaisieRepetition(repetition);
    if ("erreur" in v) return setErreurRepetition(v.erreur);
    const r = repeterEtage(hist.present.modele, repetition.source, v.valeurs);
    if (!r.ok) return setErreurRepetition(r.erreur);
    setErreurRepetition(null);
    setRepetition(null);
    const source = hist.present.modele.annotations?.niveaux?.[repetition.source]?.nom ?? "";
    const message = t("planche.etages.note.repete", { nombre: String(r.ids.length), nom: source });
    setNoteNiveau(message);
    operer(t("planche.etages.repeter"), () => ({ modele: r.modele, message }));
  };
  // Lot C1, étape 1b (D4-F5-041) : épaisseur de sol fini saisie dans le tableau des niveaux.
  const poserSolFini = (id: string, texte: string) => {
    const v = lireSolFini(texte);
    if ("erreur" in v) return setErreurNiveau(v.erreur);
    const r = modifierSolFini(hist.present.modele, id, v.solFini);
    if (!r.ok) return setErreurNiveau(r.erreur);
    setErreurNiveau(null);
    if (r.modele !== hist.present.modele) operer(t("planche.niveaux.colonne.sol-fini"), () => ({ modele: r.modele }));
  };
  fermerSelecteurEtageRef.current = () => {
    if (!selecteurEtage) return false;
    setSelecteurEtage(false);
    if (etageRef.current !== null) choisirEtage(null);
    return true;
  };
  // Un étage isolé qui disparaît (suppression, Annuler) : tous les étages reviennent.
  useEffect(() => {
    if (etageRef.current !== null && !niveaux.some((n) => n.id === etageRef.current)) choisirEtage(null, true);
  });
  const disponibiliteCommandeNiveau = (id: IdCommandeNiveau) => {
    const s = etatSelectionObjets();
    const mv = hist.present.modele;
    const objetsBase = selectionRef.current.filter((x) => mv.racine.occurrences[x] && varianteDe(mv, x) === null).length;
    return disponibiliteNiveau(id, { choisi: niveauChoisi !== null, objets: s.objets, dansObjet: dans !== undefined, lecture: readOnly, niveaux: niveaux.length, varianteActive: varianteActive(mv) !== null, objetsBase, variantes: variantesDuModele(mv).length, ...(() => {
      const l = niveauChoisi ? liensNiveaux[niveauChoisi] : undefined;
      return l?.genre === "lie" ? { lie: true, exceptions: l.exceptions.length } : { lie: false, exceptions: 0 };
    })() });
  };
  const executerNiveau = (id: IdCommandeNiveau) => {
    if (!disponibiliteCommandeNiveau(id).disponible) return;
    if (id === "etage") {
      // La commande ouvre le sélecteur ; la relancer le ferme et rend tous les étages.
      if (selecteurEtage) {
        setSelecteurEtage(false);
        if (etageRef.current !== null) choisirEtage(null);
      } else setSelecteurEtage(true);
      return;
    }
    if (id === "niveaux") {
      setPanneau("niveaux");
      return;
    }
    // Lot C1, étape 5 : le panneau des variantes (la commande le ferme s'il est ouvert) ; la recopie des objets de la
    // base choisis dans la variante active, un pas d'annulation.
    if (id === "variantes") {
      setErreurVariante(null);
      setPanneau(panneau === "variantes" ? null : "variantes");
      return;
    }
    if (id === "nouvelle-variante") {
      setPanneau("variantes");
      return operationVariante(t("planche.variantes.operation.creer"), creerVariante(histRef.current.present.modele, nomSuivant(histRef.current.present.modele)));
    }
    if (id === "comparer-variantes") return setComparatifVariantes(comparerVariantes(histRef.current.present.modele));
    if (id === "supprimer-variante" || id === "retenir-variante") {
      const v = varianteActive(histRef.current.present.modele);
      if (!v) return setErreurVariante(t("planche.variantes.erreur.base"));
      setPanneau("variantes");
      if (id === "supprimer-variante") return operationVariante(t("planche.variantes.operation.supprimer"), supprimerVariante(histRef.current.present.modele, v.id));
      // Retenir : l'aperçu d'abord ; la base ne change qu'après « Retenir » dans l'aperçu.
      const a = apercuRetenir(histRef.current.present.modele, v.id);
      if (!a) return setErreurVariante(t("planche.variantes.erreur.absente"));
      setErreurVariante(null);
      setApercuVariante({ id: v.id, nom: v.nom, ...a });
      return;
    }
    if (id === "recopier-variante") {
      const mv = hist.present.modele;
      const r = recopierDansVariante(mv, selectionRef.current.filter((x) => mv.racine.occurrences[x] && varianteDe(mv, x) === null));
      if (!r.ok) return setErreurVariante(t(`planche.variantes.erreur.${r.erreur}`));
      setErreurVariante(null);
      operer(t("planche.variantes.operation.recopier"), () => ({ modele: r.modele, ...(r.copies ? { selection: r.copies } : {}) }));
      return;
    }
    if (id === "ajouter-niveau") {
      if (niveaux.length === 0) setPanneau("niveaux");
      else ajouterUnNiveau(null);
      return;
    }
    const n = niveaux.find((x) => x.id === niveauChoisi);
    if (!n) return;
    if (id === "supprimer-niveau") return supprimerUnNiveau(n.id);
    // Lot C1, étape 1c : la commande ouvre (ou ferme) le formulaire de répétition, appliqué par Entrée.
    if (id === "repeter-etage") {
      setErreurRepetition(null);
      setPanneau("niveaux");
      setRepetition((f) => (f && f.source === n.id ? null : { source: n.id, fois: "1", hauteur: n.hauteur.toFixed(2).replace(".", SEPARATEUR_DECIMAL), noms: nomsProposes(hist.present.modele, n.id, 1).join(", ") }));
      return;
    }
    // Lot C1, étape 1c, deuxième partie : la commande ouvre (ou ferme) le formulaire de l'arase du niveau choisi.
    if (id === "altitude-variable") {
      setErreurArase(null);
      setPanneau("niveaux");
      setArase((f) => (f && f.niveau === n.id ? null : saisieDeZone(n.id, n.arase?.zones[0]?.id ?? null, n.arase?.raccord)));
      return;
    }
    if (id === "retablir-exceptions") {
      const lien = etatLien(hist.present.modele, n.id);
      if (lien.genre !== "lie") return;
      let modele = hist.present.modele;
      for (const o of lien.exceptions) {
        const r = retablirException(modele, n.id, o);
        if (r.ok) modele = r.modele;
      }
      const message = t("planche.etages.note.retablies", { nombre: String(lien.exceptions.length), nom: n.nom });
      setNoteNiveau(message);
      operer(t("planche.etages.retablir"), () => ({ modele, message }));
      return;
    }
    if (id === "detacher-etage") {
      const r = detacherEtage(hist.present.modele, n.id);
      if (!r.ok) return setErreurRepetition(r.erreur);
      const message = t("planche.etages.note.detache", { nom: n.nom });
      setNoteNiveau(message);
      operer(t("planche.etages.detacher"), () => ({ modele: r.modele, message }));
      return;
    }
    if (id === "travailler-niveau") {
      if (niveauTravailValide === n.id) {
        setNiveauTravailEtat(null);
        niveauTravailRef.current = null;
        changerContexte(contexteDuModele());
        setNoteNiveau(t("planche.niveaux.note.travail.fin"));
      } else {
        setNiveauTravailEtat(n.id);
        niveauTravailRef.current = n.id;
        changerContexte({ ...contexteTemporaire(histContexte.courant, repereDuNiveau(n)), plan: "xy" });
        setNoteNiveau(t("planche.niveaux.note.travail", { nom: n.nom, altitude: texteAltitude(n.altitude, SEPARATEUR_DECIMAL) }));
      }
      return;
    }
    const objets = selectionRef.current.filter((x) => hist.present.modele.racine.occurrences[x]);
    const r = rattacherAuNiveau(hist.present.modele, objets, n.id);
    if ("erreur" in r) return setErreurNiveau(r.erreur);
    setErreurNiveau(null);
    setNoteNiveau(t("planche.niveaux.note.rattache", { nombre: String(r.nombre), nom: n.nom }));
    operer(t("planche.niveaux.rattacher"), () => ({ modele: r.modele }));
  };
  /**
   * Extension « Scripts » : le script affiché (gardé quand le panneau se ferme), l'exécution en cours et sa dernière
   * issue. Le script tourne dans un Web Worker sur une copie du modèle ; son résultat n'est appliqué que si le dessin
   * n'a pas changé entre-temps, en un seul pas d'historique.
   */
  const [scriptEdite, setScriptEdite] = useState<ScriptEdite>(() => scriptExemple("rangee-poteaux") ?? SCRIPT_NOUVEAU);
  const [issueScript, setIssueScript] = useState<IssueAffichee | null>(null);
  const executionScript = useRef<ExecutionScript | null>(null);
  const [scriptEnCours, setScriptEnCours] = useState(false);
  useEffect(() => () => executionScript.current?.arreter(), []);
  const disponibiliteCommandeScripts = (id: IdCommandeScripts) => disponibiliteScripts(id, { vide: scriptEdite.code.trim().length === 0, enCours: scriptEnCours });
  const executerScripts = (id: IdCommandeScripts) => {
    if (!disponibiliteCommandeScripts(id).disponible) return;
    setPanneau("scripts");
    if (id === "scripts") return;
    const depart = histRef.current.present.modele;
    const dansDepart = dansRef.current;
    const x = lancerScript({ code: scriptEdite.code, modele: depart, selection: [...selectionRef.current], ...(dansDepart !== undefined ? { dans: dansDepart } : {}) });
    executionScript.current = x;
    setScriptEnCours(true);
    setIssueScript({ etat: "encours", journal: [], erreur: null });
    void x.issue.then((i) => {
      if (executionScript.current !== x) return;
      executionScript.current = null;
      setScriptEnCours(false);
      if (i.genre !== "fini") return setIssueScript({ etat: i.genre, journal: [], erreur: null });
      const fin = (etat: IssueAffichee["etat"]) => setIssueScript({ etat, journal: i.journal, erreur: i.erreur });
      if (i.erreur) return fin("erreur");
      if (!i.modele) return fin("inchange");
      if (readOnly) return fin("lecture");
      if (histRef.current.present.modele !== depart || dansRef.current !== dansDepart) return fin("perime");
      const modele = i.modele;
      operer(t("planche.scripts.executer"), () => ({ modele, selection: i.crees, message: t("planche.scripts.issue.modifie") }));
      fin("modifie");
    });
  };

  // ——— Numérotation en série (cas 2 du catalogue, lot 1) : familles de la sélection, aperçu, une seule opération.
  const [reglagesNumerotation, setReglagesNumerotation] = useState<ReglagesNumerotation>(REGLAGES_NUMEROTATION_DEFAUT);
  const [noteNumerotation, setNoteNumerotation] = useState<string | null>(null);
  const selectionNumerotee = vue.selection ?? selectionRef.current;
  const optionsLecture = dans !== undefined ? { dans, chemin } : {};
  const famillesNumerotees = useMemo(
    () => (panneau === "numerotation" || selectionNumerotee.length > 0 ? famillesNumerotation(hist.present.modele, selectionNumerotee, optionsLecture) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [panneau, hist.present.modele, selectionNumerotee, dans, chemin],
  );
  const optionsNumerotation = () => ({
    prefixes: lirePrefixes(reglagesNumerotation.prefixes),
    depart: reglagesNumerotation.depart,
    parNiveau: reglagesNumerotation.parNiveau,
    ...optionsLecture,
  });
  const apercuNumerotation = useMemo((): readonly { avant: string; apres: string }[] | string => {
    if (panneau !== "numerotation") return [];
    const m = hist.present.modele;
    try {
      const noms = nomsNumerotes(m, selectionNumerotee, optionsNumerotation());
      const c = contexteDe(m, dans);
      return Object.entries(noms).map(([id, apres]) => {
        const occ = c.occurrences[id];
        return { avant: occ?.nom ?? m.definitions[occ?.definition ?? ""]?.nom ?? id, apres };
      });
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panneau, hist.present.modele, selectionNumerotee, reglagesNumerotation, dans, chemin]);
  const niveauxNumerotation = useMemo(
    () => (panneau === "numerotation" ? ordreDeLecture(hist.present.modele, famillesNumerotees.flatMap((f) => f.ids), optionsLecture).length : 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [panneau, hist.present.modele, famillesNumerotees],
  );
  const disponibiliteCommandeNumerotation = (id: IdCommandeNumerotation) =>
    disponibiliteNumerotation(id, { objets: famillesNumerotees.reduce((n, f) => n + f.ids.length, 0), lecture: readOnly });
  const executerNumerotation = (id: IdCommandeNumerotation) => {
    if (!disponibiliteCommandeNumerotation(id).disponible) return;
    setPanneau("numerotation");
    if (id === "numerotation") return;
    const ids = famillesNumerotees.flatMap((f) => f.ids);
    try {
      nomsNumerotes(histRef.current.present.modele, ids, optionsNumerotation());
    } catch (e) {
      setNoteNumerotation(e instanceof Error ? e.message : String(e));
      return;
    }
    setNoteNumerotation(t("planche.numeroter.note", { objets: String(ids.length) }));
    operer(t("planche.numeroter.serie"), (m) => ({ modele: numeroterEnSerie(m, ids, optionsNumerotation()).modele, selection: ids }));
  };

  /**
   * Cas 2 du catalogue, lot 2 « Accrochage et saisie » : panneaux « Accrochage » et « Mètre · Mesure » (contextuels,
   * ouverts par leur commande), genre forcé, guide en réseau, répartition, remise à l'échelle d'un import.
   */
  const [metreMemo, setMetreMemo] = useState<NonNullable<VueOutil["metre"]>>({ derniere: null, guide: null });
  useEffect(() => {
    if (vue.metre && (vue.metre.derniere !== metreMemo.derniere || vue.metre.guide !== metreMemo.guide)) setMetreMemo(vue.metre);
  }, [vue.metre]);
  const [reglagesMetre, setReglagesMetre] = useState<ReglagesMetre>(REGLAGES_METRE_DEFAUT);
  const [noteMetre, setNoteMetre] = useState<string | null>(null);
  const [echelleMesuree, setEchelleMesuree] = useState("");
  const [echelleReelle, setEchelleReelle] = useState("");
  const [noteEchelle, setNoteEchelle] = useState<string | null>(null);
  const uniteProjet: UniteSaisie | undefined = hist.present.modele.annotations?.reglages?.uniteSaisie;
  const longueurMesure = metreMemo.derniere ? Math.hypot(metreMemo.derniere.b.x - metreMemo.derniere.a.x, metreMemo.derniere.b.y - metreMemo.derniere.a.y, metreMemo.derniere.b.z - metreMemo.derniere.a.z) : null;
  /** Objet de la racine choisi seul (remise à l'échelle d'un import). */
  const objetSeul = (): string | null => {
    const sel = selectionRef.current;
    return dans === undefined && sel.length === 1 && hist.present.modele.racine.occurrences[sel[0]!] ? sel[0]! : null;
  };
  const distancesEchelle = () => ({ mesuree: lireNombre(echelleMesuree) ?? longueurMesure, reelle: lireNombre(echelleReelle) });
  const disponibiliteCommandeAccrochage = (id: IdCommandeAccrochage) => {
    const d = distancesEchelle();
    return disponibiliteAccrochage(id, {
      lecture: readOnly,
      guide: metreMemo.guide !== null && hist.present.modele.annotations?.guides[metreMemo.guide.id] !== undefined,
      mesure: metreMemo.derniere !== null,
      selection: selectionRef.current.length,
      echelle: objetSeul() !== null && d.mesuree !== null && d.mesuree > 0 && d.reelle !== null && d.reelle > 0,
    });
  };
  // Info modèle : unité (contrôle d'écart nul exigé), paramètres du projet — chacun un pas d'historique.
  const changerUniteProjet = (u: UniteSaisie) =>
    operer(t("planche.unites.affichage"), (m) => {
      const r = changerUnite(m, u);
      return { modele: r.modele, message: t("planche.unites.note", { unite: t(`planche.unites.${u}`), valeurs: r.controle.valeurs.toLocaleString("fr-CH") }) };
    });
  /**
   * (F18, lot 1, maquette 1c) Un paramètre du projet change, est renommé ou supprimé : les composants dynamiques qui le
   * lisent (« Projet!nom ») sont redessinés dans le même pas ; l'avis les nomme, et nomme ceux restés en erreur.
   */
  const [avisParametre, setAvisParametre] = useState<string | null>(null);
  const avisLecteurs = (nom: string, changement: string, r: ReturnType<typeof redessinerLecteursDuProjet>, m: Modele): string | null => {
    // `redessines` : tous les lecteurs du paramètre ; `enErreur` : ceux d'entre eux restés en erreur.
    const n = r.redessines.length;
    if (n === 0) return null;
    const nomDe = (d: string) => m.definitions[d]?.nom ?? d;
    const noms = r.redessines.map(nomDe).join(", ");
    const erreurs = r.enErreur.length ? t("planche.parametres.avis.erreurs", { noms: r.enErreur.map(nomDe).join(", ") }) : t("planche.parametres.avis.sans-erreur");
    return t(n === 1 ? "planche.parametres.avis-un" : "planche.parametres.avis", { nom, changement, n: String(n), noms, erreurs });
  };
  const poserParametreProjet = (p: { id?: string; nom: string; valeur: number }) =>
    operer(t("planche.parametres.titre"), (m) => {
      const avant = p.id ? m.annotations?.reglages?.parametres?.[p.id] : undefined;
      const pose = poserParametre(m, p).modele;
      const noms = avant && avant.nom !== p.nom ? [avant.nom, p.nom] : [p.nom];
      const r = redessinerLecteursDuProjet(pose, noms);
      const f = (v: number) => formaterLongueurUnite(v, uniteProjet, SEPARATEUR_DECIMAL);
      const changement = avant && avant.nom !== p.nom ? t("planche.parametres.avis.renomme", { nouveau: p.nom }) : avant ? t("planche.parametres.avis.change", { avant: f(avant.valeur), apres: f(p.valeur) }) : f(p.valeur);
      setAvisParametre(avisLecteurs(avant?.nom ?? p.nom, changement, r, r.modele));
      return { modele: r.modele };
    });
  const supprimerParametreProjet = (id: string) =>
    operer(t("planche.parametres.supprimer"), (m) => {
      const avant = m.annotations?.reglages?.parametres?.[id];
      const sans = supprimerParametre(m, id).modele;
      if (!avant) return { modele: sans };
      const r = redessinerLecteursDuProjet(sans, [avant.nom]);
      setAvisParametre(avisLecteurs(avant.nom, t("planche.parametres.avis.supprime"), r, r.modele));
      return { modele: r.modele };
    });
  const executerAccrochage = (id: IdCommandeAccrochage) => {
    if (!disponibiliteCommandeAccrochage(id).disponible) return;
    const genre = GENRE_FORCE[id];
    if (genre) {
      setForceAccrochage(forceAccrochageRef.current === genre ? null : genre);
      setMessage(t("planche.accrochage.force", { genre: t(`planche.accrochage.court.${id}` as "planche.accrochage.court.forcer-sommet") }));
      rafraichir();
      return;
    }
    if (id === "accrochage") return setPanneau("accrochage");
    if (id === "metre-mesure") return setPanneau("metre-mesure");
    if (id === "guide-reseau") {
      const g = metreMemo.guide!;
      const pas0 = Math.hypot(g.pas.x, g.pas.y, g.pas.z);
      const entraxe = lireNombre(reglagesMetre.entraxe) ?? pas0;
      const nombre = Number(reglagesMetre.nombre);
      if (!(entraxe > 0) || !Number.isInteger(nombre) || nombre < 1 || pas0 <= 0) return setNoteMetre(t("planche.metre.reseau.invalide"));
      const pas = { x: (g.pas.x / pas0) * entraxe, y: (g.pas.y / pas0) * entraxe, z: (g.pas.z / pas0) * entraxe };
      setNoteMetre(t("planche.metre.reseau.note", { nombre: String(nombre) }));
      return operer(t("planche.accrochage.guide-reseau"), (m) => ({ modele: repeterGuide(m, g.id, pas, { copies: nombre }).modele }));
    }
    if (id === "repartir") {
      const b = metreMemo.derniere!;
      const res = resultatRepartition(b, reglagesMetre);
      if (typeof res === "string") return setNoteMetre(res);
      const ids = [...selectionRef.current];
      setNoteMetre(t("planche.metre.repartir.note", { elements: String(res.elements) }));
      return operer(t("planche.accrochage.repartir"), (m, d) => ({ modele: repartir(m, ids, b.a, b.b, reglagesMetre.regle, lireNombre(reglagesMetre.valeur)!, 0, d !== undefined ? { dans: d } : {}).modele }));
    }
    // Remise à l'échelle d'un seul import : autour du premier point mesuré, sinon de l'origine de l'objet.
    const occ = objetSeul()!;
    const d = distancesEchelle();
    const T = hist.present.modele.racine.occurrences[occ]!.transformation;
    const origine = metreMemo.derniere?.a ?? { x: T[12] ?? 0, y: T[13] ?? 0, z: T[14] ?? 0 };
    operer(t("planche.accrochage.remettre-echelle"), (m) => {
      const r = remettreAEchelleImport(m, occ, d.mesuree!, d.reelle!, origine);
      setNoteEchelle(t("planche.echelle.note", { facteur: r.facteur.toFixed(5).replace(".", SEPARATEUR_DECIMAL) }));
      return { modele: r.modele };
    });
  };

  // ——— Cas 2, lot 4 : balises, scènes et plans de coupe, gabarit d'agence (maquettes lot4-1 à lot4-4).
  const planChoisi = (): string | null => {
    const sel = selectionRef.current;
    return sel.length === 1 && hist.present.modele.annotations?.plansDeCoupe[sel[0]!] ? sel[0]! : null;
  };
  const disponibiliteCommandeBalise = (id: IdCommandeBalise) =>
    disponibiliteBalise(id, {
      lecture: readOnly,
      courante: balise !== null && hist.present.modele.annotations?.balises[balise] !== undefined,
      selection: selectionRef.current.length,
      phases: Object.values(hist.present.modele.annotations?.balises ?? {}).some((b) => b.phase !== undefined),
    });
  const disponibiliteCommandeScene = (id: IdCommandeScene) => disponibiliteScene(id, { lecture: readOnly, typesGabarit: hist.present.modele.annotations?.reglages?.gabarit?.scenesTypes.length ?? 0, plan: planChoisi() !== null, active: !!(sceneActive && hist.present.modele.annotations?.scenes?.[sceneActive]) });
  const disponibiliteCommandeGabarit = (id: IdCommandeGabarit) => disponibiliteGabarit(id, { balises: Object.keys(hist.present.modele.annotations?.balises ?? {}).length, choisi: gabaritChoisi !== "" });
  const modifierBaliseL4 = (id: string, v: ChangementBalise): boolean => {
    try {
      const r = modifierBalise(histRef.current.present.modele, id, v);
      operer(t("planche.balise.modifier"), () => ({ modele: r.modele }));
      return true;
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err));
      return false;
    }
  };
  const classerSelectionL4 = (b: string | null) => {
    const ids = [...selectionRef.current];
    operer(t("planche.balise.classer-selection"), (m, d) => {
      const r = classerSelection(m, ids, b, d);
      const nom = b ? m.annotations?.balises[b]?.nom ?? "" : t("planche.info.sans-balise");
      return { modele: r.modele, message: t("planche.balise.classee", { nombre: String(r.extra), nom }) };
    });
  };
  const executerBalise = (id: IdCommandeBalise) => {
    if (!disponibiliteCommandeBalise(id).disponible) return;
    if (id === "classer-selection") {
      setPanneau("balises");
      return classerSelectionL4(baliseRef.current);
    }
    if (id === "verrouiller-balise") {
      const b = histRef.current.present.modele.annotations?.balises[baliseRef.current!];
      if (!b) return;
      // Verrouiller retire de la sélection ce que porte la balise (revue de #507) : plus rien ne la vise ni ne la modifie.
      const garder = (m: Modele, d: string | undefined) => {
        const c = contexteDe(m, d);
        const a = m.annotations;
        return selectionRef.current.filter((id) => ((c.faces[id] ?? c.aretes[id] ?? c.occurrences[id] ?? a?.cotes[id] ?? a?.textes[id] ?? a?.plansDeCoupe[id]) as { balise?: string } | undefined)?.balise !== b.id);
      };
      return operer(t(b.verrouillee ? "planche.balise.deverrouiller" : "planche.balise.verrouiller-balise"), (m, d) => ({ modele: modifierBalise(m, b.id, { verrouillee: !b.verrouillee }).modele, ...(b.verrouillee ? {} : { selection: garder(m, d) }), message: t(b.verrouillee ? "planche.balise.note.deverrouillee" : "planche.balise.note.verrouillee", { nom: b.nom }) }));
    }
    if (id === "balises-phase") {
      // Couleurs de départ des balises de phase, modifiables ensuite ; une balise de phase existante garde la sienne.
      return operer(t("planche.balise.balises-phase"), (m) => ({ modele: creerBalisesPhase(m, { existant: "#333333", demolir: "#8f6a1f", projete: "#b3261e" }).modele, message: t("planche.balise.note.phases", { noms: Object.values(NOMS_PHASES).join(", ") }) }));
    }
    // Vue d'état : tout, puis existant, puis projeté (n° 116).
    const actuelle = vueEtatCourante(histRef.current.present.modele);
    const suivante = VUES_ETAT[(VUES_ETAT.indexOf(actuelle ?? "projet") + 1) % VUES_ETAT.length]!;
    operer(t("planche.balise.vue-etat"), (m) => ({ modele: appliquerVueEtat(m, suivante).modele, message: t("planche.balise.note.vue-etat", { vue: t(`planche.balise.vue.${suivante}` as CleMessage) }) }));
  };
  const modifierSceneL4 = (id: string, v0: { echelle?: number | null; soleil?: { jour: number; heure: number; annee?: number } | null }): boolean => {
    try {
      // Cas 2, lot 5 : la date tapée dans Scènes garde l'année mémorisée de la scène (sinon l'année affichée).
      const anneeScene = annotationsDe(histRef.current.present.modele.annotations).scenes?.[id]?.soleil?.annee ?? vueRef.current?.lireOptions().annee;
      const v = v0.soleil && v0.soleil.annee === undefined && anneeScene !== undefined ? { ...v0, soleil: { ...v0.soleil, annee: anneeScene } } : v0;
      const r = modifierScene(histRef.current.present.modele, id, v);
      operer(t("planche.scene.modifier"), () => ({ modele: r.modele }));
      if (v.soleil) majOptions({ jour: v.soleil.jour, heure: v.soleil.heure, ...(v.soleil.annee !== undefined ? { annee: v.soleil.annee } : {}) });
      return true;
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err));
      return false;
    }
  };
  const creerScenesTypes = (genres: readonly string[] | null) =>
    operer(t("planche.scene.scenes-types"), (m) => {
      const types = (m.annotations?.reglages?.gabarit?.scenesTypes ?? []).filter((x) => genres === null || genres.includes(x.genre));
      const scenes = scenesTypes(m, types);
      if (!scenes.length) return { modele: m, message: t("planche.scene.note.aucune") };
      const r = ajouterScenes(m, scenes);
      return { modele: r.modele, message: t("planche.scene.note.creees", { nombre: String(r.extra.length) }) };
    });
  const executerScene = (id: IdCommandeScene) => {
    if (!disponibiliteCommandeScene(id).disponible) return;
    if (id === "scenes-types") {
      setPanneau("scenes");
      return creerScenesTypes(null);
    }
    // F14, lot 1 : la liste « Mes scènes » s'ouvre ; renommer met le nom de la scène active en saisie dans sa ligne.
    if (id === "renommer-scene" || id === "dupliquer-scene" || id === "dossier-scenes") {
      setPanneau("scenes");
      if (id === "dossier-scenes") return actionsListeScenes.creerDossier();
      if (!sceneActive) return;
      if (id === "dupliquer-scene") return actionsListeScenes.dupliquer(sceneActive);
      return setEditionScenes({ genre: "scene", id: sceneActive });
    }
    const plan = planChoisi()!;
    if (id === "avancer-coupe" || id === "reculer-coupe") return operer(t(`planche.scene.${id}`), (m) => ({ modele: decalerPlan(m, plan, id === "avancer-coupe" ? pasCoupe : -pasCoupe).modele }));
    operer(t("planche.scene.scene-face-coupe"), (m) => {
      const r = ajouterScenes(m, [sceneFaceCoupe(m, plan, echelleCoupe, vueRef.current?.lireOptions().modeFace)]);
      const sc = r.modele.annotations?.scenes?.[r.extra[0]!];
      if (sc) window.setTimeout(() => appliquerScene(sc), 0);
      return { modele: r.modele, message: t("planche.scene.note.face-coupe", { nom: sc?.nom ?? "" }) };
    });
  };
  const actionPlan = (fn: (m: Modele) => Modele, libelle: string): boolean => {
    try {
      const m1 = fn(histRef.current.present.modele);
      operer(libelle, () => ({ modele: m1 }));
      return true;
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err));
      return false;
    }
  };
  const chargerGabarits = useCallback(async () => {
    const liste = await listerFichiersArchives("planche-gabarit");
    const lus: GabaritDisponible[] = [];
    for (const a of liste) {
      const texte = await lireFichierArchive(a.id);
      const g = texte !== null ? lireGabarit(texte) : null;
      if (g?.ok) lus.push({ id: a.id, nomFichier: a.nom, gabarit: g.gabarit, texte: texte!, archive: { id: a.id, empreinte: a.empreinte, ajouteLe: a.ajouteLe } });
    }
    setGabarits((avant) => [...lus, ...avant.filter((x) => x.id.startsWith("local:") && !lus.some((l) => l.nomFichier === x.nomFichier))]);
  }, []);
  useEffect(() => {
    if (panneau === "gabarit") void chargerGabarits();
  }, [panneau, chargerGabarits]);
  const importerGabarit = (f: File) => {
    void f.text().then((texte) => {
      const lu = lireGabarit(texte);
      if (!lu.ok) return setNoteGabarit(lu.erreur);
      // Interface ≠ base de données (D-GD-29) : le gabarit est rangé tel quel en base pour le compte avant d'être proposé.
      void archiverFichierExtension("planche-gabarit", { nom: f.name, texte }).then((issue) => {
        const id = issue.ok ? issue.archive.id : `local:${f.name}`;
        const g: GabaritDisponible = { id, nomFichier: f.name, gabarit: lu.gabarit, texte, ...(issue.ok ? { archive: issue.archive } : { refusArchive: issue.motif }) };
        setGabarits((avant) => [...avant.filter((x) => x.id !== id), g]);
        setGabaritChoisi(id);
        setNoteGabarit(issue.ok ? t("planche.gabarit.note.importe", { nom: lu.gabarit.nom }) : t("planche.gabarit.note.importe-sans-base", { nom: lu.gabarit.nom, motif: t(`planche.pieces.motif.${issue.motif}` as "planche.pieces.motif.impossible") }));
      });
    });
  };
  // ——— Cas 2, lot 6 : échanges (export préparé, fichier natif et image, collage d'un tracé).
  const nomFichierPlanche = () => nomCourant.replace(/[^\p{L}\p{N}_.-]+/gu, "_").replace(/^_+|_+$/g, "") || "planche";
  const exportPrepare = useMemo(() => {
    if (panneau !== "echange-export") return null;
    const m = hist.present.modele;
    const nonAffiches = objetsNonAffiches(m);
    const choix = ui.coordonneesExport;
    const c = modeleAExporter(m, choix, formatExport, histContexte.courant.repere, referenceNiveaux);
    if (!c.ok) return { nonAffiches, motif: c.motif, ecrit: null, gltf: null, prevu: null, contenu: null, fichier: "" } as const;
    const p = preparerExport(c.modele, { masques: inclureMasques, balises: [...balisesIncluses] });
    const nom = nomFichierPlanche();
    const o = c.repere?.origine;
    const pb = m.annotations?.reglages?.pointDeBase;
    const coordonnees =
      choix === "travail" && o
        ? t("planche.export.coordonnees.travail", { origine: `(${o.x.toFixed(3)} ; ${o.y.toFixed(3)} ; ${o.z.toFixed(3)})` })
        : choix === "source"
          ? t("planche.export.coordonnees.source", { unite: c.unite })
          : choix === "projete"
            ? t("planche.export.coordonnees.projete", { systeme: [pb?.systeme, pb?.systemeVertical].filter(Boolean).join(" / ") })
            : t("planche.export.coordonnees.modele");
    // F15, lot 4b : glTF binaire (octets) ; les autres formats sont du texte.
    const g = formatExport === "glb" ? exporterGltf(p.modele, nom) : null;
    const r = g ?? (formatExport === "ifc" ? exporterIfc(p.modele, nomCourant) : formatExport === "obj" ? exporterObj(p.modele, nom, choix === "modele" ? undefined : `unités : ${c.unite}, ${coordonnees}`) : exporterStl(p.modele, nom));
    const contenu: string | Uint8Array = g ? g.octets : (r as { contenu: string }).contenu;
    const fabricant = COMMANDES_FABRICANT.find((x) => x.id === "import-fabricant");
    const commandeGltf = COMMANDES_ECHANGE.find((x) => x.id === "exporter-gltf");
    const gltf = g ? { groupes: g.groupes, composants: g.composants, matieres: g.matieres, versoOmis: g.versoOmis, fabricants: fabricant ? afficherRaccourci(fabricant.raccourci) : "", commande: commandeGltf ? afficherRaccourci(commandeGltf.raccourci) : "" } : null;
    const unite = c.unite === "m" || c.unite === "cm" || c.unite === "mm" ? t(`planche.echange.unite.${c.unite}`) : c.unite;
    const ecrit: EcritExport =
      choix === "projete" && pb
        ? { unite, repere: [pb.systeme, pb.systemeVertical].filter(Boolean).join(" / ") || t("planche.echange.repere.non-declare"), origine: `${texteCoordonnee(pb.e)} ; ${texteCoordonnee(pb.n)} ; ${texteCoordonnee(referenceNiveaux ?? 0)}` }
        : choix === "travail" && o
          ? { unite, repere: t("planche.echange.repere.travail"), origine: `${texteCoordonnee(o.x)} ; ${texteCoordonnee(o.y)} ; ${texteCoordonnee(o.z)}` }
          : { unite, repere: t(choix === "source" ? "planche.echange.repere.source" : "planche.echange.repere.modele"), origine: null };
    const fichier = `${nom}.${formatExport}`;
    const repereRapport = ecrit.origine ? `${ecrit.repere} (origine ${ecrit.origine})` : ecrit.repere;
    return { nonAffiches, motif: null, ecrit, gltf, prevu: rapportExport(formatExport, fichier, r, p.omis, horodatage(), { unite: ecrit.unite, repere: g ? `${repereRapport}, tourné Y vers le haut (glTF)` : repereRapport }, pieceEmise(m)), contenu, fichier } as const;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panneau, hist.present.modele, formatExport, ui.coordonneesExport, inclureMasques, balisesIncluses, histContexte, referenceNiveaux, nomCourant]);
  const exporterEchange = () => {
    const x = exportPrepare;
    if (!x || !x.contenu || !x.prevu || !x.ecrit) return;
    const base = x.fichier.replace(/\.[^.]+$/, "");
    telechargerFichier(typeof x.contenu === "string" ? new Blob([x.contenu], { type: "text/plain;charset=utf-8" }) : new Blob([x.contenu as Uint8Array<ArrayBuffer>], { type: "model/gltf-binary" }), x.fichier);
    telechargerFichier(new Blob([texteRapport(x.prevu)], { type: "text/plain;charset=utf-8" }), `${base}.rapport.txt`);
    noterEmissionRef.current(formatExport.toUpperCase(), x.fichier, "emission");
    const l = x.prevu.lignes[0]!;
    const verso = x.gltf && x.gltf.versoOmis > 0 ? ` ${t("planche.echange.gltf.verso", { n: String(x.gltf.versoOmis) })}` : "";
    setMessage(t("planche.echange.export.ok", { format: formatExport.toUpperCase(), objets: String(l.ecrits ?? 0), omis: String(l.omis ?? 0), unite: x.ecrit.unite, repere: x.ecrit.origine ? `${x.ecrit.repere} (${x.ecrit.origine})` : x.ecrit.repere, fichier: `${base}.rapport.txt` }) + verso);
  };
  const exporterNatif = () => {
    const e = enveloppeNatif(serialiserBrouillon(histRef.current.present.modele), nomCourant, new Date());
    const fichier = `${nomFichierPlanche()}${EXTENSION_NATIF}`;
    telechargerFichier(new Blob([e.contenu], { type: "application/json;charset=utf-8" }), fichier);
    noterEmissionRef.current(EXTENSION_NATIF, fichier, "emission");
    setDernierNatif({ date: horodatage(), empreinte: e.empreinte });
    setReimportNatif(null);
    const note = t("planche.echange.natif.exporte", { fichier, empreinte: empreinteCourte(e.empreinte) });
    setNoteNatif(note);
    setMessage(note);
  };
  const importerNatif = async (f: File) => {
    const r = ouvrirEnveloppeNatif(await f.text());
    const m = r.ok ? lireBrouillon(r.texteModele) : null;
    if (!r.ok || !m) {
      const note = t(`planche.echange.natif.refus.${r.ok ? "illisible" : r.motif}`);
      setReimportNatif("refuse");
      setNoteNatif(note);
      setMessage(note);
      return;
    }
    // La Planche courante n'est jamais écrasée : le réimport ouvre une nouvelle Planche.
    await actionsMenu.creer(r.nom || f.name.replace(/\.planche$/i, ""), referenceNiveaux ?? null, m);
    const note = t("planche.echange.natif.ouverte");
    setReimportNatif("conforme");
    setNoteNatif(note);
    setMessage(note);
  };
  const exporterImage = async () => {
    const { largeur, hauteur } = tailleImage;
    const blob = await vueRef.current?.captureDefinition(largeur, hauteur, imageTransparente);
    if (!blob) {
      setNoteNatif(t("planche.echange.image.echec", { largeur: String(largeur), hauteur: String(hauteur) }));
      return;
    }
    telechargerFichier(blob, `${nomFichierPlanche()}-${largeur}x${hauteur}.png`);
    noterEmissionRef.current("PNG", `${nomFichierPlanche()}-${largeur}x${hauteur}.png`, "emission");
    const note = t("planche.echange.image.ok", { largeur: String(largeur), hauteur: String(hauteur), fond: imageTransparente ? t("planche.echange.image.fond") : "" });
    setNoteNatif(note);
    setMessage(note);
  };
  const executerEchange = (id: IdCommandeEchange) => {
    if (id === "natif-image") setPanneau(panneauRef.current === "natif-image" ? null : "natif-image");
    // F15, lot 4b : Ctrl+Maj+Espace, Maj+I, B = Planche > Exporter > glTF (.glb).
    else if (id === "exporter-gltf") void actionsMenu.exporter("glb");
    // F15, lot 1 : ouvrir un fichier SVG (Ctrl+Maj+Espace, Maj+I, S) ; le panneau suit le choix du fichier.
    else if (id === "importer-svg" && !readOnly) {
      const champ = importSvgRef.current;
      if (!champ) return;
      champ.value = "";
      champ.click();
    }
  };
  ouvrirCollageRef.current = (l: LectureColle, fichier: string | null = null) => {
    if (readOnly) return;
    setColle(l);
    setFichierColle(fichier);
    setGarderGroupesColle(true);
    setUniteColle(l.unite ?? "");
    setEchelleColle("1:1");
    setPanneau("coller-trace");
    setMessage(t(fichier !== null ? "planche.echange.svg.consigne" : "planche.echange.coller.consigne"));
  };
  /** F15, lot 1 : fichier SVG choisi (menu Planche > Importer ou Ctrl+Maj+Espace, Maj+I, S) : lu, puis le panneau. */
  const importerSvg = async (f: File) => {
    if (readOnly) return;
    const l = lireTraceColle(await f.text());
    if (!l || l.type !== "svg") return setMessage(t("planche.echange.svg.illisible", { fichier: f.name }));
    ouvrirCollageRef.current(l, f.name);
    fichierSvgRef.current = f;
  };
  /** Édition > Coller : la copie interne d'abord ; sinon le presse-papiers du système, s'il contient un tracé. */
  const collerDepuisMenu = () => {
    if (pressePapiers.current) return collerSelection();
    void (async () => {
      try {
        const l = lireTraceColle(await navigator.clipboard.readText());
        if (l) return ouvrirCollageRef.current(l);
      } catch {
        // Lecture refusée par le navigateur : rien n'est collé.
      }
      setMessage(t("planche.presse-papiers.vide"));
    })();
  };
  const echelleColleLue = lireEchelleColle(echelleColle);
  const collerTrace = async () => {
    const l = colle;
    if (!l || uniteColle === "" || echelleColleLue === null) return;
    // Un fichier SVG ouvert est d'abord rangé tel quel en base ; sans archive, rien n'est posé.
    const svg = fichierColle !== null ? fichierSvgRef.current : null;
    if (svg) {
      try {
        await archiverFichierReference(svg, "svg");
      } catch (e) {
        return setMessage(t(`planche.references.erreur.archive-${e instanceof ErreurFichierReference ? e.code : "serveur"}`));
      }
    }
    const unite = uniteColle;
    const sol = poserColle === "sol";
    operer(t(fichierColle !== null ? "planche.echange.svg.operation" : "planche.echange.coller.operation"), (m, d) => {
      const monde = sol ? REPERE_DU_MODELE : (histContexteRef.current.courant.repere ?? REPERE_DU_MODELE);
      // Dans un groupe ouvert, le plan (monde) est ramené aux coordonnées du groupe.
      const M = d !== undefined ? matriceMonde(m, d) : null;
      const I = M ? inverserMatrice(M) : null;
      const vers = (p: { x: number; y: number; z: number }, translation: boolean) => {
        if (!I) return p;
        const g = (k: number) => I[k] ?? 0;
        const w = translation ? 1 : 0;
        return { x: g(0) * p.x + g(1) * p.y + g(2) * p.z + g(3) * w, y: g(4) * p.x + g(5) * p.y + g(6) * p.z + g(7) * w, z: g(8) * p.x + g(9) * p.y + g(10) * p.z + g(11) * w };
      };
      const repere = { origine: vers(monde.origine, true), x: vers(monde.x, false), y: vers(monde.y, false), z: vers(monde.z, false) };
      // F15, lot 1 : groupes du SVG gardés au choix ; un fichier ouvert va dans un groupe nommé d'après lui.
      const r = poserTracesGroupes(m, l, { metresParUnite: METRES_PAR_UNITE_COLLE[unite], echelle: echelleColleLue, repere, garderGroupes: garderGroupesColle, ...(fichierColle !== null ? { nomFichier: nomGroupeFichier(fichierColle) } : {}), ...(d !== undefined ? { dans: d } : {}) });
      const plan = t(sol ? "planche.echange.coller.plan.sol" : "planche.echange.coller.plan.travail");
      const base = fichierColle !== null
        ? t("planche.echange.svg.ok", { fichier: nomGroupeFichier(fichierColle), traces: String(l.traces.length), groupes: String(r.groupes), sommets: String(sommetsColles(l)), plan })
        : t("planche.echange.coller.ok", { traces: String(l.traces.length), type: t(`planche.echange.coller.type.${l.type}`), sommets: String(sommetsColles(l)), aretes: String(aretesCollees(l)), plan });
      return {
        modele: r.modele,
        selection: [...r.crees],
        message: l.remplissages ? t("planche.echange.svg.remplissages", { message: base, n: String(l.remplissages) }) : base,
      };
    });
    setPanneau(null);
    setColle(null);
    setFichierColle(null);
    fichierSvgRef.current = null;
  };
  const objetIfcChoisi = (() => {
    if (panneau !== "echange-import") return null;
    const m = hist.present.modele;
    const c = contexteDe(m, dans);
    for (const id of selectionRef.current) {
      const occ = c.occurrences[id];
      const d = donneesIfcDe(m, occ);
      if (occ && d) return { nom: occ.nom ?? m.definitions[occ.definition]?.nom ?? id, donnees: d };
    }
    return null;
  })();
  const cadreImage = panneau === "natif-image" ? (vueRef.current?.cadreImage(tailleImage.largeur, tailleImage.hauteur) ?? null) : null;

  const executerGabarit = (id: IdCommandeGabarit) => {
    if (!disponibiliteCommandeGabarit(id).disponible) return;
    if (id === "gabarit") return setPanneau("gabarit");
    if (id === "importer-gabarit") {
      setPanneau("gabarit");
      return fichierGabaritRef.current?.click();
    }
    if (id === "enregistrer-gabarit") {
      try {
        const nom = nomAffiche(plancheDe(indexRef.current));
        const g = gabaritDeLaPlanche(histRef.current.present.modele, nom, t("planche.gabarit.source-planche", { nom }));
        const texte = JSON.stringify(g, null, 2);
        const fichier = `${nom.replace(/[^\p{L}\p{N}_.-]+/gu, "_").replace(/^_+|_+$/g, "") || "gabarit"}${EXTENSION_GABARIT}`;
        telechargerFichier(new Blob([texte], { type: "application/json;charset=utf-8" }), fichier);
        void archiverFichierExtension("planche-gabarit", { nom: fichier, texte }).then((issue) => {
          const ident = issue.ok ? issue.archive.id : `local:${fichier}`;
          setGabarits((avant) => [...avant.filter((x) => x.id !== ident), { id: ident, nomFichier: fichier, gabarit: g, texte, ...(issue.ok ? { archive: issue.archive } : { refusArchive: issue.motif }) }]);
          setNoteGabarit(issue.ok ? t("planche.gabarit.note.enregistre", { nom: fichier }) : t("planche.gabarit.note.enregistre-sans-base", { nom: fichier, motif: t(`planche.pieces.motif.${issue.motif}` as "planche.pieces.motif.impossible") }));
        });
      } catch (err) {
        setNoteGabarit(err instanceof Error ? err.message : String(err));
      }
      return;
    }
    // Créer la Planche : depuis le gabarit choisi, sinon une Planche vide.
    const g = gabarits.find((x) => x.id === gabaritChoisi);
    const nom = g ? `${g.gabarit.nom} ${indexRef.current.planches.length + 1}` : `${t("planche.gabarit.vide")} ${indexRef.current.planches.length + 1}`;
    const modele = g ? modeleDepuisGabarit(g.gabarit, { nom: g.nomFichier, texte: g.texte }, { ...(g.archive ? { archive: g.archive } : {}), ...(g.refusArchive ? { refusArchive: g.refusArchive } : {}) }) : undefined;
    void actionsMenu.creer(nom, null, modele).then(() => setPanneau(null));
  };

  // ——— Cas 2, lot 7 : versions et jalons, registre des émissions, consultation seule, comparaison, brouillon, fiche.
  const plancheCourante = indexPlanches.courante;
  const infoCourante = plancheDe(indexPlanches);
  const [registre, setRegistre] = useState<RegistreVersions>(() => registreVide());
  const registreRef = useRef(registre);
  if (!versionsCompteRef.current)
    versionsCompteRef.current = creerSuiviVersionsCompte({
      info: (id) => indexRef.current.planches.find((p) => p.id === id),
      registreChange: (id, r) => {
        if (id !== indexRef.current.courante) return;
        registreRef.current = r;
        setRegistre(r);
      },
    });
  registreRef.current = registre;
  const [jalonChoisi, setJalonChoisi] = useState<string | null>(null);
  useEffect(() => {
    let annule = false;
    const lu = (r: RegistreVersions) => {
      if (annule) return;
      registreRef.current = r;
      setRegistre(r);
      setJalonChoisi(null);
    };
    // F19, jalons sur le compte : une fois le registre d'ici affiché, les jalons posés sur un autre appareil le rejoignent.
    chargerRegistre(plancheCourante)
      .then(lu, () => lu(registreVide()))
      .then(() => (annule ? undefined : versionsCompteRef.current?.tirer(plancheCourante)))
      .catch(() => undefined);
    return () => {
      annule = true;
    };
  }, [plancheCourante]);
  /** Registre de la Planche courante : à l'écran et dans ce navigateur. */
  const poserRegistre = (r: RegistreVersions) => {
    registreRef.current = r;
    setRegistre(r);
    const id = indexRef.current.courante;
    enregistrerRegistre(id, r).then(
      () => versionsCompteRef.current?.signaler(id),
      (e: unknown) => setMessage(t("planche.sb.echec", { motif: e instanceof Error ? e.message : String(e) })),
    );
  };
  const idVersion = (prefixe: string) => `${prefixe}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  // n° 62 : chaque fichier émis ou partagé est noté ; la pièce est le jalon dont l'empreinte est celle du modèle émis,
  // sinon « état courant » ; le destinataire n'est jamais deviné (déclaré ensuite, sinon « non renseigné »).
  noterEmissionRef.current = (format, fichier, genre) => {
    const m = histRef.current.present.modele;
    const empreinte = empreinteModele(m);
    const r = registreRef.current;
    const jalon = r.jalons.find((j) => j.empreinte === empreinte) ?? null;
    poserRegistre(noterEmission(r, { id: idVersion("e"), date: new Date().toISOString(), jalon: jalon?.nom ?? null, indice: revisionDe(m)?.indice ?? "", format, fichier, genre }));
  };

  /** Changements de Planche propres au lot 7 (variante, brouillon) : mêmes écritures que le menu Fichier. */
  const actionsVersions = useMemo(() => {
    const poserIndex = async (idx: IndexPlanches) => {
      indexRef.current = idx;
      setIndexPlanches(idx);
      await enregistrerIndex(idx);
    };
    const basculerVers = async (idx: IndexPlanches) => {
      sauvegarde.invalider();
      remplacerRef.current = true;
      await poserIndex(idx);
      setChargeId((n) => n + 1);
    };
    const ecrire = async () => {
      sauvegarde.invalider();
      const id = indexRef.current.courante;
      const modele = consultationRef.current?.retour?.present.modele ?? histRef.current.present.modele;
      await enregistrerBrouillon(modele, id);
      envoyerServeurRef.current(id, modele);
      await enregistrerJournal(id, journalRef.current).catch(() => undefined);
      await poserIndex(avecInfo(indexRef.current, id, { modifieA: new Date().toISOString() }));
    };
    const nouvelle = async (nom: string, modele: Modele, extra: Partial<Pick<InfoPlanche, "origine" | "brouillonDe">>) => {
      await ecrire();
      const maintenant = new Date().toISOString();
      const idx = avecNouvelle(indexRef.current, { id: nouvelId(indexRef.current), nom, altitudeRef: plancheDe(indexRef.current).altitudeRef, creeA: maintenant, modifieA: maintenant, ...extra });
      await enregistrerBrouillon(modele, idx.courante);
      memoriserContexte(idx.courante, histContexteRef.current.courant);
      await enregistrerJournal(idx.courante, ajouterEntree([], { a: maintenant, auteur: t("planche.sb.auteur"), description: t("planche.sb.journal.creee") })).catch(() => undefined);
      await basculerVers(idx);
    };
    const retirer = async (id: string) => {
      await supprimerDocument(id);
      await supprimerJournal(id).catch(() => undefined);
      await supprimerVersions(id);
    };
    const echec = (e: unknown) => setMessage(e instanceof RangeError ? t("planche.sb.max", { n: "50" }) : t("planche.sb.echec", { motif: e instanceof Error ? e.message : String(e) }));
    /** Brouillon ouvert et son original (encore présent), sinon `null`. */
    const brouillonOuvert = () => {
      const b = plancheDe(indexRef.current);
      const orig = b.brouillonDe;
      return orig && indexRef.current.planches.some((p) => p.id === orig) ? { b, orig, nom: nomAffiche(plancheDe(indexRef.current, orig)) } : null;
    };
    return {
      ecrire,
      deriver: async (jalon: Jalon) => {
        try {
          const planche = indexRef.current.courante;
          const m = await chargerJalon(planche, jalon);
          if (!m) return setMessage(t("planche.version.jalon-refuse", { nom: jalon.nom }));
          const nomPlanche = nomAffiche(plancheDe(indexRef.current));
          const nom = t("planche.version.variante-nom", { nom: nomPlanche });
          await nouvelle(nom, m, { origine: { planche, nomPlanche, jalon: jalon.id, nomJalon: jalon.nom } });
          setMessage(t("planche.version.variante-creee", { nom, jalon: jalon.nom }));
        } catch (e) {
          echec(e);
        }
      },
      essayer: async () => {
        try {
          const info = plancheDe(indexRef.current);
          const nomPlanche = nomAffiche(info);
          await nouvelle(t("planche.brouillon.nom", { nom: nomPlanche }), histRef.current.present.modele, { brouillonDe: info.id });
          setMessage(t("planche.brouillon.ouvert", { nom: nomPlanche }));
        } catch (e) {
          echec(e);
        }
      },
      appliquer: async () => {
        const o = brouillonOuvert();
        if (!o) return;
        try {
          sauvegarde.invalider();
          appliquerApresRef.current = histRef.current.present.modele;
          await retirer(o.b.id);
          await basculerVers(avecCourante(sansPlanche(indexRef.current, o.b.id), o.orig));
          setMessage(t("planche.brouillon.applique", { nom: o.nom }));
        } catch (e) {
          appliquerApresRef.current = null;
          echec(e);
        }
      },
      garder: async () => {
        const o = brouillonOuvert();
        if (!o) return;
        try {
          const nom = t("planche.version.variante-nom", { nom: o.nom });
          await ecrire();
          await poserIndex(enVariante(indexRef.current, o.b.id, nom, { planche: o.orig, nomPlanche: o.nom }));
          setMessage(t("planche.brouillon.garde", { nom }));
        } catch (e) {
          echec(e);
        }
      },
      abandonner: async () => {
        const o = brouillonOuvert();
        if (!o) return;
        try {
          sauvegarde.invalider();
          await retirer(o.b.id);
          await basculerVers(avecCourante(sansPlanche(indexRef.current, o.b.id), o.orig));
          setMessage(t("planche.brouillon.abandonne", { nom: o.nom }));
        } catch (e) {
          echec(e);
        }
      },
    };
  }, [sauvegarde]);

  // n° 86 : consultation seule, de la Planche courante ou d'un jalon (son contenu relu contre son empreinte).
  const entrerConsultation = async (jalon: Jalon | null) => {
    if (lectureProp) return;
    if (!jalon) {
      if (consultationRef.current) return;
      // L'état courant est écrit d'abord (revue de #514) : rien de ce qui était en cours n'est perdu en consultation.
      try {
        await actionsVersions.ecrire();
      } catch (e) {
        setMessage(t("planche.sb.echec", { motif: e instanceof Error ? e.message : String(e) }));
        return;
      }
      const c = { jalon: null, retour: null };
      consultationRef.current = c;
      setConsultation(c);
      setMessage(t("planche.lecture.message"));
      return;
    }
    const m = await chargerJalon(indexRef.current.courante, jalon);
    if (!m) return setMessage(t("planche.version.jalon-refuse", { nom: jalon.nom }));
    // L'état courant est écrit avant d'être mis de côté : rien de ce qui était en cours n'est perdu.
    if (!consultationRef.current) {
      try {
        await actionsVersions.ecrire();
      } catch (e) {
        setMessage(t("planche.sb.echec", { motif: e instanceof Error ? e.message : String(e) }));
        return;
      }
    }
    const c = { jalon, retour: consultationRef.current?.retour ?? histRef.current };
    consultationRef.current = c;
    setConsultation(c);
    etatMachineRef.current = machineParId(outilRef.current)?.initial() ?? null;
    poserDans(undefined, undefined, { restaurer: true });
    setSelection([]);
    poserHistorique(historiqueInitial(m), { envoyer: false });
    poserDans(undefined, undefined, { restaurer: true });
    rafraichir();
    setMessage(t("planche.lecture.message"));
  };
  const quitterConsultation = () => {
    const c = consultationRef.current;
    if (!c) return;
    consultationRef.current = null;
    setConsultation(null);
    if (c.retour) {
      etatMachineRef.current = machineParId(outilRef.current)?.initial() ?? null;
      poserDans(undefined, undefined, { restaurer: true });
      setSelection([]);
      poserHistorique(c.retour, { envoyer: false });
      poserDans(undefined, undefined, { restaurer: true });
      rafraichir();
    }
    setMessage(t("planche.lecture.fin"));
  };

  const poserUnJalon = (nom: string) => {
    if (readOnly) return setMessage(t("planche.lecture.message"));
    if (!nom.trim()) return setMessage(t("planche.version.jalon-nom-requis"));
    const planche = indexRef.current.courante;
    try {
      const r = poserJalon(registreRef.current, histRef.current.present.modele, { nom, date: new Date().toISOString(), id: idVersion("j") });
      enregistrerContenuJalon(planche, r.jalon.id, r.contenu).then(
        () => {
          if (indexRef.current.courante !== planche) return;
          poserRegistre(r.registre);
          setJalonChoisi(r.jalon.id);
          setMessage(t("planche.version.jalon-pose", { nom: r.jalon.nom, indice: r.jalon.indice ? t("planche.version.jalon-indice", { indice: r.jalon.indice }) : "", empreinte: empreinteCourte(r.jalon.empreinte) }));
        },
        (e: unknown) => setMessage(t("planche.sb.echec", { motif: e instanceof Error ? e.message : String(e) })),
      );
    } catch (e) {
      setMessage(e instanceof RangeError ? t("planche.version.jalon-nom-requis") : String(e));
    }
  };
  poserUnJalonRef.current = poserUnJalon;
  /** « Poser un jalon » (bouton ou Ctrl+Maj+Espace, Maj+J) : le nom se tape ensuite dans Mesures, Entrée pose le jalon. */
  const demanderNomJalon = () => {
    if (readOnly) return setMessage(t("planche.lecture.message"));
    setPanneau("versions-jalons");
    setTexte(null);
    setAttenteNomJalon(true);
    setMessage(t("planche.version.jalon-taper-nom"));
    champMesures.current?.focus();
  };
  const poserUneRevision = (r: Revision) => operer(t("planche.version.operation-revision"), (m) => ({ modele: poserRevision(m, r).modele }));
  const poserUneFiche = (f: FicheProjet) => operer(t("planche.fiche.operation"), (m) => ({ modele: poserFiche(m, f).modele }));
  const gabaritApplique = hist.present.modele.annotations?.reglages?.gabarit;
  const statutsVersion = useMemo(() => {
    const lu = gabaritApplique ? lireGabarit(gabaritApplique.texte) : null;
    return statutsProposes(lu?.ok ? lu.gabarit.statuts : undefined, registre);
  }, [gabaritApplique, registre]);
  const varianteAffichee = (p: InfoPlanche): VarianteAffichee => ({ id: p.id, nom: nomAffiche(p), jalon: p.origine?.jalon ?? null, creeA: p.creeA });
  const originalBrouillon = infoCourante.brouillonDe ? (indexPlanches.planches.find((p) => p.id === infoCourante.brouillonDe) ?? null) : null;
  const brouillonEnCours = indexPlanches.planches.find((p) => p.brouillonDe === plancheCourante) ?? null;
  const origineCourante = infoCourante.origine ?? null;

  // n° 73 : changements du brouillon par rapport à l'original (relu dans ce navigateur).
  const [modeleOriginal, setModeleOriginal] = useState<Modele | null>(null);
  const idOriginal = originalBrouillon?.id ?? null;
  useEffect(() => {
    setModeleOriginal(null);
    if (!idOriginal) return;
    let annule = false;
    chargerBrouillon(idOriginal).then(
      (m) => !annule && setModeleOriginal(m ?? modeleVide()),
      () => undefined,
    );
    return () => {
      annule = true;
    };
  }, [idOriginal, chargeId]);
  const changementsBrouillon = useMemo(() => (modeleOriginal && panneau === "brouillon" ? comparerModeles(modeleOriginal, hist.present.modele) : null), [modeleOriginal, panneau, hist.present.modele]);

  // n° 33, 41, 48 : comparaison de deux états, surlignée dans la vue 3D.
  const [comparerDepuis, setComparerDepuis] = useState("");
  const [comparerVers, setComparerVers] = useState("courant");
  const [surlignerDifferences, setSurlignerDifferences] = useState(true);
  const [comparaison, setComparaison] = useState<{ readonly c: Comparaison; readonly a: Modele; readonly b: Modele } | null>(null);
  const [refusComparaison, setRefusComparaison] = useState<string | null>(null);
  const choixComparaison: ChoixComparaison[] = [
    { id: "courant", libelle: t("planche.comparer.courant") },
    ...registre.jalons.map((j) => ({ id: `j:${j.id}`, libelle: `${j.nom}${j.indice ? ` (${j.indice})` : ""}` })),
    ...(originalBrouillon ? [{ id: `p:${originalBrouillon.id}`, libelle: t("planche.comparer.original", { nom: nomAffiche(originalBrouillon) }) }] : []),
    ...(brouillonEnCours ? [{ id: `p:${brouillonEnCours.id}`, libelle: t("planche.comparer.brouillon") }] : []),
  ];
  const defautDepuis = registre.jalons[0] ? `j:${registre.jalons[0].id}` : originalBrouillon ? `p:${originalBrouillon.id}` : "courant";
  const depuisEffectif = choixComparaison.some((c) => c.id === comparerDepuis) ? comparerDepuis : defautDepuis;
  const versEffectif = choixComparaison.some((c) => c.id === comparerVers) ? comparerVers : "courant";
  const libelleChoix = (id: string) => choixComparaison.find((c) => c.id === id)?.libelle ?? id;
  useEffect(() => {
    if (panneau !== "comparer") {
      setComparaison(null);
      setRefusComparaison(null);
      return;
    }
    let annule = false;
    const lire = async (id: string): Promise<Modele | string> => {
      if (id === "courant") return consultationRef.current?.retour?.present.modele ?? histRef.current.present.modele;
      if (id.startsWith("j:")) {
        const j = registreRef.current.jalons.find((x) => `j:${x.id}` === id);
        if (!j) return id;
        return (await chargerJalon(indexRef.current.courante, j)) ?? t("planche.version.jalon-refuse", { nom: j.nom });
      }
      return (await chargerBrouillon(id.slice(2)).catch(() => null)) ?? modeleVide();
    };
    const minuterie = window.setTimeout(() => {
      void (async () => {
        const a = await lire(depuisEffectif);
        const b = await lire(versEffectif);
        if (annule) return;
        if (typeof a === "string" || typeof b === "string") {
          setComparaison(null);
          setRefusComparaison(typeof a === "string" ? a : (b as string));
          return;
        }
        const c = comparerModeles(a, b);
        setRefusComparaison(null);
        setComparaison({ c, a, b });
        setMessage(t("planche.comparer.message", { depuis: libelleChoix(depuisEffectif), vers: libelleChoix(versEffectif), ajoutes: String(c.ajoutes.length), supprimes: String(c.supprimes.length), modifies: String(c.modifies.length) }));
      })();
    }, 120);
    return () => {
      annule = true;
      window.clearTimeout(minuterie);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panneau, depuisEffectif, versEffectif, hist.present.modele, registre]);
  useEffect(() => {
    const v = vueRef.current;
    if (!v) return;
    v.poserDifferences(panneau === "comparer" && comparaison && surlignerDifferences ? segmentsDifferences(comparaison.a, comparaison.b, comparaison.c) : null);
    rafraichir();
  }, [panneau, comparaison, surlignerDifferences, rafraichir]);

  const disponibiliteCommandeVersion = (id: IdCommandeVersion) => disponibiliteVersion(id, { lecture: readOnly, brouillon: originalBrouillon !== null });
  const executerVersion = (id: IdCommandeVersion) => {
    const d = disponibiliteCommandeVersion(id);
    if (!d.disponible) return setMessage(t(d.motif ?? "planche.lecture.message"));
    const basculer = (p: Panneau) => setPanneau(panneauRef.current === p ? null : p);
    if (id === "versions") return basculer("versions-jalons");
    if (id === "poser-jalon") return demanderNomJalon();
    // Consultation : du jalon choisi quand « Versions et jalons » est ouvert, sinon de la Planche courante ; de nouveau : sortie.
    if (id === "consultation") {
      if (consultationRef.current) return quitterConsultation();
      const jalon = panneauRef.current === "versions-jalons" ? (registreRef.current.jalons.find((j) => j.id === jalonChoisi) ?? registreRef.current.jalons[0] ?? null) : null;
      return void entrerConsultation(jalon);
    }
    if (id === "comparer") return basculer("comparer");
    if (id === "brouillon") return basculer("brouillon");
    if (id === "appliquer-brouillon") return void actionsVersions.appliquer();
    if (id === "garder-brouillon") return void actionsVersions.garder();
    if (id === "abandonner-brouillon") return void actionsVersions.abandonner();
    basculer("fiche-projet");
  };
  const raccourciConsultation = COMMANDES_VERSION.find((c) => c.id === "consultation")!.raccourci;

  /**
   * Cas 2, lot 8 : outils de modélisation et composants d'agence (maquettes lot8-1 à lot8-4 acceptées le 27 novembre).
   * Chaque commande ouvre son panneau ; les valeurs sont saisies (aucune valeur par défaut) ; chaque modification est un
   * pas d'historique ; le moteur booléen est chargé à la demande, comme pour les outils de solides.
   */
  const [saisiesL8, poserSaisiesL8] = useSaisiesL8();
  const [noteL8, setNoteL8] = useState<string | null>(null);
  const [fichiersAgence, setFichiersAgence] = useState<readonly FichierAgence[]>([]);
  const [aireL8, setAireL8] = useState<{ readonly union: string; readonly somme: string } | null>(null);
  const [echelleL8, setEchelleL8] = useState(false);
  const fichierComposantRef = useRef<HTMLInputElement | null>(null);
  const nbL8 = (x: number, d = 3) => (Number.isInteger(x) ? String(x) : String(Math.round(x * 10 ** d) / 10 ** d)).replace(".", SEPARATEUR_DECIMAL);
  // Préréglage « Mur » (n° 35) : les couches saisies donnent l'épaisseur de l'outil Mur du cas 4 (somme des couches) ;
  // l'axe se trace dans la vue (accroché au tracé existant), le nu de référence se règle à l'outil (Ctrl).
  useEffect(() => {
    const e = lireEpaisseurs(saisiesL8.epaisseurs);
    if (e) setSaisieMur((m) => ({ ...m, epaisseur: nbL8(epaisseurTotale(e)) }));
  }, [saisiesL8.epaisseurs]); // eslint-disable-line react-hooks/exhaustive-deps
  const messageL8 = (err: unknown): string =>
    err instanceof ErreurL8 ? t(`planche.l8.erreur.${err.cle}` as CleMessage, err.args) : err instanceof ErreurComposant ? t(`planche.composant.erreur.${err.cle}` as CleMessage, err.args) : err instanceof Error ? err.message : String(err);
  const echecL8 = (err: unknown) => {
    const m = messageL8(err);
    setNoteL8(m);
    setMessage(m);
  };
  const PANNEAU_L8: Readonly<Record<IdCommandeModelisation, Panneau>> = {
    "extrusion-hauteur": "extrusion",
    "creer-couches": "extrusion",
    "prolonger-arete": "extrusion",
    "composants-agence": "composants-agence",
    "ajuster-baie": "composants-agence",
    "remplacer-occurrences": "composants-agence",
    "soustraire-garder": "soustraire",
    "caler-deux-points": "soustraire",
    "selection-altitudes": "soustraire",
    "selection-boite": "soustraire",
    "miroir-lisible": "soustraire",
    "ecreter-enveloppe": "soustraire",
    "vue-ortho": "vues-mesures",
    "eclater-axonometrie": "vues-mesures",
    "echelle-graphique": "vues-mesures",
    "aire-projetee": "vues-mesures",
  };
  /** Sélection lue au moment de la commande : faces, arêtes et objets du contexte ouvert, dans l'ordre du choix. */
  const selectionL8 = () => {
    const m = histRef.current.present.modele;
    const c = contexteDe(m, dansRef.current);
    const ids = selectionRef.current.filter((id) => genreAnnotation(id) === null);
    // `tous` garde aussi les annotations choisies (cotes, textes) : le miroir lisible les retourne avec la géométrie.
    return { m, ids, tous: [...selectionRef.current], faces: ids.filter((id) => c.faces[id]), aretes: ids.filter((id) => c.aretes[id]), objets: ids.filter((id) => c.occurrences[id]) };
  };
  const disponibiliteCommandeModelisation = (id: IdCommandeModelisation) => {
    const s = selectionL8();
    return disponibiliteModelisation(id, { lecture: readOnly, faces: s.faces.length, aretes: s.aretes.length, objets: s.objets.length, selection: id === "miroir-lisible" ? s.tous.length : s.ids.length, panneau: panneau === PANNEAU_L8[id] });
  };
  /** Une modification du lot 8 : calculée d'abord (l'erreur reste dans le panneau), puis posée en un pas. */
  const faireL8 = (nom: string, fn: (m: Modele) => { readonly modele: Modele; readonly selection?: readonly string[]; readonly note: string }) => {
    if (readOnly) return setNoteL8(t("planche.lecture.message"));
    try {
      const r = fn(histRef.current.present.modele);
      operer(nom, () => ({ modele: r.modele, ...(r.selection ? { selection: r.selection } : {}), message: r.note }));
      setNoteL8(r.note);
    } catch (err) {
      echecL8(err);
    }
  };
  const avecBooleens = (fn: (b: AdaptateurBooleens) => void) => {
    if (booleensRef.current) return fn(booleensRef.current);
    setBooleens("chargement");
    setNoteL8(t("planche.l8.chargement"));
    void chargerBooleens().then(
      (b) => {
        booleensRef.current = b;
        setBooleens("ok");
        fn(b);
      },
      (err: unknown) => {
        setBooleens("echec");
        setNoteL8(t("planche.solides.echec", { motif: err instanceof Error ? err.message : String(err) }));
      },
    );
  };
  const longueurL8 = (texte: string, cle: string): number => {
    const x = lireNombreSaisi(texte);
    if (x === null || !(x > 0)) throw new ErreurL8(cle as "hauteur-invalide");
    return x;
  };
  /** Valeurs saisies du composant (champs vides ignorés : la baie les donne) ; une valeur illisible est refusée. */
  const valeursComposantL8 = (): Record<string, number> => {
    const v: Record<string, number> = {};
    for (const [k, texte] of Object.entries(saisiesL8.valeurs)) {
      if (!texte.trim()) continue;
      const x = lireNombreSaisi(texte);
      // L'allège peut valoir 0 (baie à ras du sol) ; les autres valeurs sont strictement positives.
      if (x === null || !(k === "allege" ? x >= 0 : x > 0)) throw new ErreurComposant("valeur", { nom: t(`planche.l8.composant.${k}` as CleMessage) });
      v[k] = x;
    }
    return v;
  };
  // Lecture de l'extrusion (n° 39) : la face choisie seule, panneau ouvert.
  const lectureExtrusionL8 = useMemo(() => {
    if (panneau !== "extrusion") return null;
    const c = contexteDe(hist.present.modele, dans);
    const faces = selectionRef.current.filter((id) => c.faces[id]);
    if (faces.length !== 1) return null;
    const l = lireExtrusion(hist.present.modele, faces[0]!, dans !== undefined ? { dans } : {});
    return l.ok ? { hauteur: `${nbL8(l.hauteur)} m` } : { motif: t(`planche.l8.erreur.${l.motif}` as CleMessage) };
  }, [panneau, hist.present.modele, vue, dans]); // eslint-disable-line react-hooks/exhaustive-deps
  const appliquerHauteurL8 = () => {
    if (!saisiesL8.hauteur.trim()) return;
    const s = selectionL8();
    if (s.faces.length !== 1) return setNoteL8(t("planche.l8.motif.face"));
    faireL8(t("planche.modelisation.extrusion-hauteur"), (m) => {
      const h = longueurL8(saisiesL8.hauteur, "hauteur-invalide");
      return { modele: changerHauteurExtrusion(m, s.faces[0]!, h, o()).modele, note: t("planche.l8.note.hauteur", { hauteur: nbL8(h) }) };
    });
  };
  // Composant d'agence choisi dans le dessin (n° 32) : ses valeurs remplissent les champs, pour les modifier.
  const composantChoisiL8 = useMemo(() => {
    if (panneau !== "composants-agence") return null;
    const c = contexteDe(hist.present.modele, dans);
    const objets = selectionRef.current.filter((id) => c.occurrences[id]);
    if (objets.length !== 1) return null;
    const x = composantDe(hist.present.modele, objets[0]!);
    const occ = hist.present.modele.racine.occurrences[objets[0]!] ?? c.occurrences[objets[0]!];
    return x && occ ? { id: objets[0]!, nom: hist.present.modele.definitions[occ.definition]?.nom ?? x.fichier.nom, genre: x.meta.genre, valeurs: x.meta.valeurs } : null;
  }, [panneau, hist.present.modele, vue, dans]);
  const idChoisiL8 = composantChoisiL8?.id ?? null;
  useEffect(() => {
    if (!composantChoisiL8) return;
    poserSaisiesL8({ valeurs: Object.fromEntries(Object.entries(composantChoisiL8.valeurs).map(([k, v]) => [k, nbL8(v, 4)])) });
  }, [idChoisiL8]); // eslint-disable-line react-hooks/exhaustive-deps
  // Longueur vraie des courbes choisies (n° 114), au panneau « Vue orthographique ».
  const courbesL8 = useMemo(() => {
    if (panneau !== "vues-mesures") return null;
    const c = contexteDe(hist.present.modele, dans);
    const aretes = selectionRef.current.filter((id) => c.aretes[id]);
    if (!aretes.length) return null;
    const l = longueurCourbes(hist.present.modele, aretes, dans !== undefined ? { dans } : {});
    return l.aretesCourbes > 0 ? { facettes: `${nbL8(l.facettes)} m`, courbe: `${nbL8(l.courbe)} m`, ecart: `${nbL8(l.ecart)} m` } : null;
  }, [panneau, hist.present.modele, vue, dans]); // eslint-disable-line react-hooks/exhaustive-deps
  // Fichiers de composants d'agence : archivés en base pour le compte (D-GD-29), lus à l'ouverture du panneau.
  const chargerComposantsAgence = useCallback(async () => {
    const liste = await listerFichiersArchives("planche-composant");
    const lus: FichierAgence[] = [];
    for (const a of liste) {
      const texte = await lireFichierArchive(a.id);
      const l = texte !== null ? lireFichierComposant(texte) : null;
      if (l?.ok) lus.push({ id: a.id, nom: a.nom, fichier: l.fichier, texte: texte! });
    }
    setFichiersAgence(lus);
    if (lus.length) poserSaisiesL8({ composant: lus[0]!.id });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (panneau === "composants-agence") void chargerComposantsAgence();
  }, [panneau, chargerComposantsAgence]);
  const importerComposantAgence = (f: File) => {
    void f.text().then((texte) => {
      const l = lireFichierComposant(texte);
      if (!l.ok) return setNoteL8(t("planche.l8.note.import-refuse", { nom: f.name, motif: t(`planche.composant.erreur.${l.erreur}` as CleMessage, { nom: "" }) }));
      // D-GD-29 : un fichier n'est proposé qu'une fois archivé tel quel en base ; sans archive, l'import est refusé.
      void archiverFichierExtension("planche-composant", { nom: f.name, texte }).then((issue) => {
        if (!issue.ok) return setNoteL8(t("planche.l8.note.import-non-archive", { nom: f.name, motif: t(`planche.pieces.motif.${issue.motif}` as "planche.pieces.motif.impossible") }));
        const id = issue.archive.id;
        setFichiersAgence((avant) => [...avant.filter((x) => x.id !== id), { id, nom: f.name, fichier: l.fichier, texte }]);
        poserSaisiesL8({ composant: id, valeurs: {} });
        setNoteL8(t("planche.l8.note.importe", { nom: f.name, composant: l.fichier.nom }));
      });
    });
  };
  // Axonométrie éclatée (n° 19) : le modèle d'affichage est dérivé à chaque changement ; le modèle ne bouge pas.
  const modeleEclateL8 = useMemo(() => (eclatement ? modeleEclate(hist.present.modele, eclatement.par, eclatement.ecart) : null), [eclatement, hist.present.modele]);
  useEffect(() => {
    if (modeleEclateL8) vueRef.current?.majModele(modeleEclateL8.modele);
  }, [modeleEclateL8]);
  const quitterEclatement = () => {
    setEclatement(null);
    vueRef.current?.majModele(histRef.current.present.modele);
    setNoteL8(t("planche.l8.note.eclatee-fin"));
  };

  const executerModelisation = (id: IdCommandeModelisation) => {
    const d = disponibiliteCommandeModelisation(id);
    const cible = PANNEAU_L8[id];
    // Les commandes de panneau ouvrent (ou ferment) leur panneau ; les autres l'ouvrent puis s'exécutent.
    if (id === "extrusion-hauteur" || id === "composants-agence") {
      setNoteL8(null);
      return setPanneau(panneauRef.current === cible ? null : cible);
    }
    const dejaOuvert = panneauRef.current === cible;
    if (!dejaOuvert) setPanneau(cible);
    if (id === "soustraire-garder" && !dejaOuvert) return setNoteL8(t("planche.l8.note.soustraire-consigne"));
    if (!d.disponible) return setNoteL8(t(d.motif ?? "planche.lecture.message"));
    const s = selectionL8();
    const sep = SEPARATEUR_DECIMAL;
    void sep;
    switch (id) {
      case "creer-couches":
        return faireL8(t("planche.modelisation.creer-couches"), (m) => {
          // Couches saisies en une ligne, nom facultatif devant chaque épaisseur (« enduit 0,015 ; maçonnerie 0,175 »).
          const couches = lireCouches(saisiesL8.epaisseurs);
          if (!couches) throw new ErreurL8("epaisseurs-invalides");
          const r = creerCouches(m, s.faces[0]!, couches, saisiesL8.sens, o());
          return { modele: r.modele, selection: r.occurrences, note: t("planche.l8.note.couches", { nombre: String(r.occurrences.length), total: nbL8(epaisseurTotale(couches.map((c) => c.epaisseur))) }) };
        });
      case "prolonger-arete":
        return faireL8(t("planche.modelisation.prolonger-arete"), (m) => {
          const [a, limite] = [s.ids[0]!, s.ids[1]!];
          if (!s.aretes.includes(a)) throw new ErreurL8("arete-inconnue");
          const l = s.faces.includes(limite) ? { face: limite } : s.aretes.includes(limite) ? { arete: limite } : null;
          if (!l) throw new ErreurL8("limite-inconnue");
          return { modele: prolongerArete(m, a, l, o()).modele, selection: [a], note: t("planche.l8.note.prolongee") };
        });
      case "ajuster-baie": {
        // Réglage par interaction : une baie dans un mur plein se place d'un clic sur le mur, un garde-corps sans arête
        // choisie se pointe par ses deux extrémités ; le panneau garde les valeurs saisies.
        const f = fichiersAgence.find((x) => x.id === saisiesL8.composant);
        const posee = s.objets.length === 1 && composantDe(s.m, s.objets[0]!);
        if (f && !posee) {
          let valeurs: Record<string, number>;
          try {
            valeurs = valeursComposantL8();
          } catch (err) {
            return echecL8(err);
          }
          const pose = { fichier: f.fichier, texte: f.texte, nomFichier: f.nom, archive: f.id, valeurs, decouper: saisiesL8.decouper };
          if (f.fichier.genre === "garde-corps" && s.aretes.length === 0) {
            poseComposantRef.current = { pose };
            setNoteL8(t("planche.l8.note.garde-corps-pointer"));
            return choisirOutil(ID_POSER_GARDE_CORPS);
          }
          if (f.fichier.genre !== "garde-corps" && s.faces[0] && genreBaie(s.m, s.faces[0], dansRef.current) === "saisie") {
            poseComposantRef.current = { pose, face: s.faces[0] };
            setNoteL8(t("planche.l8.note.baie-pointer"));
            return choisirOutil(ID_POSER_BAIE);
          }
        }
        return faireL8(t("planche.modelisation.ajuster-baie"), (m) => {
          const valeurs = valeursComposantL8();
          if (s.objets.length === 1 && composantDe(m, s.objets[0]!)) {
            return { modele: regenererComposant(m, s.objets[0]!, valeurs), selection: [s.objets[0]!], note: t("planche.l8.note.ajuste") };
          }
          const f = fichiersAgence.find((x) => x.id === saisiesL8.composant);
          if (!f) throw new Error(t("planche.l8.composant.choisir"));
          const r = poserComposant(m, { fichier: f.fichier, texte: f.texte, nomFichier: f.nom, archive: f.id, valeurs, decouper: saisiesL8.decouper }, { ...(s.faces[0] ? { face: s.faces[0] } : { arete: s.aretes[0]! }), ...(dansRef.current !== undefined ? { dans: dansRef.current } : {}) });
          return { modele: r.modele, selection: [r.occurrence], note: t("planche.l8.note.pose", { nom: f.fichier.nom, baie: t(`planche.l8.baie.${r.baie}` as CleMessage) }) };
        });
      }
      case "remplacer-occurrences":
        return faireL8(t("planche.modelisation.remplacer-occurrences"), (m) => {
          const f = fichiersAgence.find((x) => x.id === saisiesL8.composant);
          if (!f) throw new Error(t("planche.l8.composant.choisir"));
          const valeurs = { ...(composantDe(m, s.objets[0]!)?.meta.valeurs ?? {}), ...valeursComposantL8() };
          const dd = definitionDepuisFichier(m, { fichier: f.fichier, texte: f.texte, nomFichier: f.nom, archive: f.id, valeurs });
          const r = remplacerOccurrences(dd.modele, s.objets, dd.definition);
          return { modele: r.modele, selection: s.objets, note: t("planche.l8.note.remplaces", { nombre: String(r.remplaces), nom: f.fichier.nom }) };
        });
      case "soustraire-garder":
        return avecBooleens((b) =>
          faireL8(t("planche.modelisation.soustraire-garder"), (m) => {
            const r = soustraireEnGardant(b, m, s.objets[0]!, s.objets[1]!, { garder: saisiesL8.garder, nom: saisiesL8.nom, ...(saisiesL8.balise ? { balise: saisiesL8.balise } : {}) });
            const note = r.garde ? t("planche.l8.note.soustrait-garde", { volume: nbL8(r.volumeRetire), nom: saisiesL8.nom.trim() }) : t("planche.l8.note.soustrait", { volume: nbL8(r.volumeRetire) });
            return { modele: r.modele, selection: [r.reste, ...(r.garde ? [r.garde] : [])], note };
          }),
        );
      case "caler-deux-points":
        setNoteL8(t("planche.l8.note.caler"));
        return choisirOutil(ID_CALER);
      case "selection-altitudes": {
        const a = lireAltitudes(saisiesL8.altitudes);
        if (!a) return echecL8(new ErreurL8("altitudes-invalides"));
        const ids = objetsEntreAltitudes(histRef.current.present.modele, a.zmin, a.zmax);
        setSelection(ids);
        return setNoteL8(t("planche.l8.note.altitudes", { nombre: String(ids.length), min: nbL8(a.zmin), max: nbL8(a.zmax) }));
      }
      case "selection-boite":
        altitudesBoiteRef.current = saisiesL8.altitudes.trim() ? lireAltitudes(saisiesL8.altitudes) : null;
        if (saisiesL8.altitudes.trim() && !altitudesBoiteRef.current) return echecL8(new ErreurL8("altitudes-invalides"));
        setNoteL8(t(altitudesBoiteRef.current ? "planche.l8.note.boite-altitudes" : "planche.l8.note.boite"));
        return choisirOutil(ID_BOITE);
      case "miroir-lisible":
        // L'axe du miroir se pointe dans la vue (deux points), au lieu d'une liste d'axes.
        setNoteL8(t("planche.l8.note.miroir"));
        return choisirOutil(ID_MIROIR);
      case "ecreter-enveloppe":
        return avecBooleens((b) =>
          faireL8(t("planche.modelisation.ecreter-enveloppe"), (m) => {
            const enveloppe = s.objets[s.objets.length - 1]!;
            const r = ecreterParEnveloppe(b, m, s.objets.slice(0, -1), enveloppe);
            return { modele: r.modele, selection: r.crees, note: t("planche.l8.note.ecrete", { total: nbL8(r.retireTotal), detail: r.parts.map((p) => `${p.nom} : ${nbL8(p.retire)} m³`).join(" ; ") }) };
          }),
        );
      case "vue-ortho": {
        const p = camera.projection === "parallele" ? "perspective" : "parallele";
        poserProjection(p);
        return setNoteL8(t(p === "parallele" ? "planche.l8.note.ortho" : "planche.l8.note.perspective"));
      }
      case "eclater-axonometrie": {
        if (eclatement) return quitterEclatement();
        const e = lireNombreSaisi(saisiesL8.ecart);
        if (e === null || !(e > 0)) return echecL8(new ErreurL8("ecart-invalide"));
        const r = modeleEclate(histRef.current.present.modele, saisiesL8.par, e);
        vueStandard("iso");
        poserProjection("parallele");
        setEclatement({ par: saisiesL8.par, ecart: e });
        return setNoteL8(t("planche.l8.note.eclatee", { groupes: String(r.groupes.length), ecart: nbL8(e) }));
      }
      case "echelle-graphique": {
        const active = !echelleL8;
        setEchelleL8(active);
        vueRef.current?.poserEchelleGraphique(active);
        if (active && camera.projection !== "parallele") poserProjection("parallele");
        return setNoteL8(active ? t("planche.l8.note.echelle") : null);
      }
      case "aire-projetee":
        return avecBooleens((b) => {
          try {
            const r = aireProjetee(b.aireUnion!, empreintesEnPlan(histRef.current.present.modele, s.ids));
            setAireL8({ union: `${nbL8(r.union, 2)} m²`, somme: `${nbL8(r.somme, 2)} m²` });
            setNoteL8(t("planche.l8.note.aire", { elements: String(r.elements) }));
          } catch (err) {
            echecL8(err);
          }
        });
    }
  };

  /**
   * Extensions installées sur la plateforme (protocole des extensions 1.0, lot 3). Chaque extension a son hôte
   * (`creerHoteExtension`), créé à sa première commande : son code tourne dans un Web Worker isolé et ne touche le
   * dessin que par les services de la Planche — une opération est appliquée d'un bloc, en un seul pas d'historique.
   * Une commande à la fois par extension ; un avis dit ce qui s'est passé quand elle échoue ou ne répond plus.
   */
  const extensionsAjoutees = useExtensionsAjoutees();
  const paquetsInstalles = extensionsAjoutees.installees;
  const [avisExtensions, setAvisExtensions] = useState<readonly AvisAffiche[]>([]);
  // File des fenêtres de saisie : deux extensions peuvent en demander une en même temps ; la première demandée est
  // affichée, les suivantes attendent leur tour (leur commande reste suspendue, jamais oubliée).
  const [saisiesExtensions, setSaisiesExtensions] = useState<readonly SaisieOuverte[]>([]);
  // Rien n’entre dans l’historique ou dans le modèle de rendu : seul le dialogue natif de tête possède l’aperçu.
  useLayoutEffect(() => {
    const capture = captureEscalierRef.current;
    if (capture && (saisiesExtensions[0]?.cle !== capture.cle || !capture.courant())) capture.finir(null);
    const apercu = saisiesExtensions[0]?.apercuEscalier;
    vueRef.current?.poserApercuEscalier(apercu?.courant() ? apercu.faces : null);
  });
  const [fichiersExtensions, setFichiersExtensions] = useState<readonly FichierDemande[]>([]);
  const [extensionsEnCours, setExtensionsEnCours] = useState<ReadonlySet<string>>(() => new Set());
  const extensionsEnCoursRef = useRef<Set<string>>(new Set());
  const hotesExtensions = useRef(new Map<string, { readonly paquet: PaquetExtension; readonly hote: HoteExtension }>());
  /** Opérations appliquées au dessin par chaque extension : sert à dire, après un échec, si quelque chose a été gardé. */
  const applicationsExtensions = useRef(new Map<string, number>());
  const cleExtensions = useRef(0);
  const plancheMontee = useRef(true);
  useEffect(() => {
    plancheMontee.current = true;
    const hotes = hotesExtensions.current;
    return () => {
      plancheMontee.current = false;
      captureEscalierRef.current?.finir(null);
      for (const { hote } of hotes.values()) hote.arreter();
      hotes.clear();
    };
  }, []);
  // Une extension désactivée (page Extensions, autre onglet, recherche) s'arrête tout de suite : son hôte est éteint et
  // retiré, ce qui annule sa minuterie et ses appels en attente — elle ne peut plus toucher le dessin ni ouvrir de fenêtre.
  useEffect(() => {
    const actives = new Set(paquetsInstalles.map((p) => p.fiche.id));
    const hotes = hotesExtensions.current;
    for (const [id, { hote }] of hotes) {
      if (actives.has(id)) continue;
      hote.arreter();
      hotes.delete(id);
    }
  }, [paquetsInstalles]);
  const poserAvisExtension = (extension: string, texte: string, genre: AvisAffiche["genre"]) => setAvisExtensions((liste) => ajouterAvis(liste, { cle: ++cleExtensions.current, extension, texte, genre }));
  // ——— Événements adressés aux extensions (lot 7) : dessin, sélection, projet.
  const paquetsRef = useRef(paquetsInstalles);
  paquetsRef.current = paquetsInstalles;
  /** Extension à l'origine du changement en cours d'application, et son rang dans la chaîne de réactions. */
  const causeChangementRef = useRef<CauseEvenement | null>(null);
  /** Cause du dernier changement du dessin : l'enregistrement qu'il déclenche est annoncé avec elle (pas de boucle). */
  const causeDernierChangementRef = useRef<CauseEvenement | null>(null);
  /** Vrai pendant une annulation ou un rétablissement. */
  const gesteFigeRef = useRef(false);
  const emettreEvenementRef = useRef<(nom: EvenementExtension, donnees: unknown, cause?: CauseEvenement, fige?: boolean) => void>(() => {});
  signalerModeleRef.current = (avant, apres) => {
    // Chargement d'un dessin (historique neuf) : annoncé par « projet.ouvert », pas comme un changement.
    if (apres.passe.length === 0 && apres.futur.length === 0 && apres.present.operation === null) return;
    const cause = causeChangementRef.current;
    const origine = cause ? "extension" : apres.futur.length > avant.futur.length ? "annulation" : avant.futur[0] === apres.present && apres.passe.length > avant.passe.length ? "retablissement" : "utilisateur";
    causeDernierChangementRef.current = cause;
    const fige = origine === "annulation" || origine === "retablissement";
    if (fige) {
      // La sélection vidée par le même geste est annoncée avec la même réserve.
      gesteFigeRef.current = true;
      window.setTimeout(() => (gesteFigeRef.current = false), 0);
    }
    const changement = resumerChangement(avant.present.modele, apres.present.modele, origine);
    // Après une annulation ou un rétablissement, une réaction ne modifie pas le dessin : elle déferait le geste.
    if (changement) emettreEvenementRef.current("modele.change", changement, cause ?? { rebond: 0 }, fige);
  };
  const selectionAnnoncee = useRef<readonly string[]>([]);
  const causeSelectionRef = useRef<CauseEvenement | null>(null);
  signalerSelectionRef.current = () => {
    // Plusieurs changements dans le même geste : un seul événement, avec la sélection finale.
    const cause = causeSelectionRef.current ?? causeChangementRef.current;
    const fige = gesteFigeRef.current;
    window.setTimeout(() => {
      const s = selectionRef.current;
      const a = selectionAnnoncee.current;
      if (!plancheMontee.current || (a.length === s.length && a.every((id, i) => id === s[i]))) return;
      selectionAnnoncee.current = s;
      surSelectionElevationRef.current(s);
      emettreEvenementRef.current("selection.change", { selection: [...s] }, cause ?? { rebond: 0 }, fige);
    }, 0);
  };
  /** Ce que la Planche prête à une extension : lu à chaque appel, pour suivre le dessin, la sélection et le contexte courants. */
  const accesExtensionRef = useRef<(id: string) => AccesPlanche>(() => ({ modele: () => histRef.current.present.modele, selection: () => [], dans: () => undefined, appliquer: () => false, selectionner: () => {} }));
  accesExtensionRef.current = (id) => ({
    modele: () => histRef.current.present.modele,
    selection: () => selectionRef.current,
    dans: () => dansRef.current,
    separateur: () => (LANGUE_INTERFACE === "en" ? "." : ","),
    decimales: () => precisionRef.current,
    booleens: () => booleensRef.current,
    referenceNGF: () => plancheDe(indexRef.current).altitudeRef,
    appliquer: (travail, nom, _crees, contexteAppel) => {
      if (readOnly) return false;
      const marque = contexteAppel?.marque as { rebond?: unknown; fige?: unknown } | undefined;
      // Réaction à une annulation ou à un rétablissement, ou tant qu'il reste un pas à rétablir : elle déferait le geste.
      if (contexteAppel?.discrete === true && (marque?.fige === true || histRef.current.futur.length > 0)) return false;
      causeChangementRef.current = { extension: id, rebond: typeof marque?.rebond === "number" ? marque.rebond : 0 };
      // Opération discrète (réaction à un événement) : rattachée au pas d'annulation de l'utilisateur, qui garde son nom.
      const h0 = histRef.current;
      const discrete = contexteAppel?.discrete === true && h0.passe.length > 0;
      poserHistorique(enregistrer(h0, travail, discrete ? (h0.present.operation ?? nom) : nom, discrete));
      // Lot 7 : l'opération est déclarée au serveur avec le dessin qui la contient (plus déclarée une fois annulée).
      if (histRef.current.present !== h0.present) originesPas.current.set(histRef.current.present, [...(discrete ? (originesPas.current.get(h0.present) ?? []) : []), { extension: id, nom }]);
      causeChangementRef.current = null;
      applicationsExtensions.current.set(id, (applicationsExtensions.current.get(id) ?? 0) + 1);
      etatMachineRef.current = machineParId(outilRef.current)?.initial() ?? null;
      rafraichir();
      return true;
    },
    selectionner: (ids, contexteAppel) => {
      const marque = contexteAppel?.marque as { rebond?: unknown } | undefined;
      causeSelectionRef.current = { extension: id, rebond: typeof marque?.rebond === "number" ? marque.rebond : 0 };
      setSelection(ids);
      causeSelectionRef.current = null;
      rafraichir();
    },
  });
  /** Ouvre une fenêtre de fichier pour une extension ; `fermer` la retire si l'appel prend fin avant la réponse. */
  const fenetreFichier = <T,>(creer: (cle: number, repondre: (v: T) => void) => FichierDemande) => {
    const cle = ++cleExtensions.current;
    let close = false;
    const retirer = () => setFichiersExtensions((file) => retirerFichier(file, cle));
    const reponse = new Promise<T>((resolve) => {
      const fenetre = creer(cle, (v) => {
        if (close) return;
        close = true;
        retirer();
        resolve(v);
      });
      setFichiersExtensions((file) => [...file, fenetre]);
    });
    return {
      reponse,
      fermer: () => {
        close = true;
        if (plancheMontee.current) retirer();
      },
    };
  };
  const hoteExtension = (p: PaquetExtension): HoteExtension => {
    const id = p.fiche.id;
    const connu = hotesExtensions.current.get(id);
    if (connu?.paquet === p) return connu.hote;
    connu?.hote.arreter();
    const nom = texteFiche(p.fiche.nom);
    const acces = (): AccesPlanche => accesExtensionRef.current(id);
    const hote = creerHoteExtension(p, {
      acces: { modele: () => acces().modele(), selection: () => acces().selection(), dans: () => acces().dans(), appliquer: (...a) => acces().appliquer(...a), selectionner: (...a) => acces().selectionner(...a), separateur: () => acces().separateur?.() ?? ",", decimales: () => acces().decimales?.() ?? 2, booleens: () => acces().booleens?.() ?? null, referenceNGF: () => acces().referenceNGF?.() ?? null },
      // (Protocole 1.4) Le moteur des opérations planes est chargé à la première demande `geometrie.*`, jamais à l'ouverture.
      chargerGeometrie: () =>
        booleensRef.current
          ? Promise.resolve()
          : chargerBooleens().then((b) => {
              booleensRef.current = b;
              setBooleens("ok");
            }),
      surEcheance: (i) => plancheMontee.current && signalerArretReaction(nom, i),
      libelleEcheance: t("extensions.installee.reaction", { extension: nom }),
      surAvis: (a) => plancheMontee.current && poserAvisExtension(nom, a.texte, a.genre),
      panneau: {
        // Données remises à la page du panneau s'il est ouvert ; sinon l'extension apprend qu'elles sont perdues.
        envoyer: (panneauId, donnees) => {
          const ouvert = panneauExtensionRef.current;
          if (!plancheMontee.current || !canalPanneauRef.current || ouvert?.extension !== id || ouvert.panneau !== panneauId) return false;
          canalPanneauRef.current(donnees);
          return true;
        },
        ouvrir: (panneauId) => {
          if (!plancheMontee.current) return false;
          setPanneauExtension({ extension: id, panneau: panneauId });
          return true;
        },
      },
      fichiers: {
        ouvrir: (demande) => fenetreFichier<(FichierLu & { readonly octets?: Uint8Array }) | null>((cle, repondre) => ({ cle, extension: nom, sorte: "ouvrir", demande, repondre })),
        enregistrer: (demande) =>
          fenetreFichier<boolean>(
            (cle, repondre) => ({
              cle,
              extension: nom,
              sorte: "enregistrer",
              demande,
              repondre: (accepte) => {
                // Le fichier part dans les téléchargements de l'utilisateur, au moment où il l'accepte.
                if (accepte) telechargerFichier(new Blob([demande.texte], { type: "text/plain;charset=utf-8" }), demande.nom);
                repondre(accepte);
              },
            }),
          ),        // (Protocole 1.2) Fichier de données ouvert avec « archiver » : rangé tel quel en base, au nom du compte.
        archiver: (fichier, octets) => archiverFichierExtension(id, fichier, octets),
      },
      saisir: (demande) => {
        const cle = ++cleExtensions.current;
        let close = false;
        const retirer = () => setSaisiesExtensions((file) => retirerSaisie(file, cle));
        const reponse = new Promise<ValeursSaisie | null>((resolve) => {
          const saisie: SaisieOuverte = {
            cle,
            extension: nom,
            demande,
            repondre: (valeurs) => {
              if (close) return;
              close = true;
              retirer();
              resolve(valeurs);
            },
          };
          setSaisiesExtensions((file) => [...file, saisie]);
        });
        return {
          reponse,
          fermer: () => {
            close = true;
            if (plancheMontee.current) retirer();
          },
        };
      },
    });
    hotesExtensions.current.set(id, { paquet: p, hote });
    return hote;
  };
  /** Une réaction (événement, minuterie) arrêtée d'office ou en panne est dite à l'utilisateur ; une erreur ordinaire reste au journal de l'extension. */
  const signalerArretReaction = (nom: string, i: IssueAppelExtension) => {
    if (i.genre === "delai") poserAvisExtension(nom, t("extensions.avis.reaction.delai", { secondes: String(Math.round(BORNES_EXTENSION.delaiEvenementMs / 1000)) }), "arret");
    else if (i.genre === "panne") poserAvisExtension(nom, t("extensions.avis.panne"), "arret");
  };
  emettreEvenementRef.current = (evenement, donnees, cause = { rebond: 0 }, fige = false) => {
    for (const p of destinatairesEvenement(paquetsRef.current, evenement, cause)) {
      const nom = texteFiche(p.fiche.nom);
      void hoteExtension(p)
        .appeler("evenement", evenement, donnees, t("extensions.installee.reaction", { extension: nom }), { rebond: cause.rebond + 1, fige })
        .then((i) => plancheMontee.current && signalerArretReaction(nom, i));
    }
  };
  // « projet.ouvert » : à chaque dessin chargé, une fois les extensions connues ; « projet.enregistre » : après chaque
  // enregistrement du dessin.
  const ouvertureAnnoncee = useRef(0);
  useEffect(() => {
    // `dessinCharge` avance à la fin de chaque chargement : jamais avant que le nouveau dessin soit en place, et une
    // seule annonce par dessin chargé, même si la liste des extensions arrive après.
    if (dessinCharge === 0 || paquetsInstalles.length === 0 || ouvertureAnnoncee.current === dessinCharge) return;
    ouvertureAnnoncee.current = dessinCharge;
    causeDernierChangementRef.current = null;
    emettreEvenementRef.current("projet.ouvert", { nom: nomAffiche(plancheDe(indexRef.current)) });
  }, [dessinCharge, paquetsInstalles]);
  const sauvegardeVue = useRef<EtatSauvegarde>(etatSauvegarde);
  useEffect(() => {
    const avant = sauvegardeVue.current;
    sauvegardeVue.current = etatSauvegarde;
    if (etatSauvegarde === "enregistre" && (avant === "enregistrement" || avant === "attente")) emettreEvenementRef.current("projet.enregistre", null, causeDernierChangementRef.current ?? { rebond: 0 });
  }, [etatSauvegarde]);
  const lancerCommandeExtensionRef = useRef<(p: PaquetExtension, c: EntreeDeclaree) => void>(() => undefined);
  const lancerCommandeExtension = (p: PaquetExtension, c: EntreeDeclaree) => {
    const id = p.fiche.id;
    if (extensionsEnCoursRef.current.has(id)) return;
    const marquer = (enCours: boolean) => {
      if (enCours) extensionsEnCoursRef.current.add(id);
      else extensionsEnCoursRef.current.delete(id);
      if (plancheMontee.current) setExtensionsEnCours(new Set(extensionsEnCoursRef.current));
    };
    marquer(true);
    const nom = texteFiche(p.fiche.nom);
    const commande = texteFiche(c.libelle);
    const appliqueesAvant = applicationsExtensions.current.get(id) ?? 0;
    void hoteExtension(p)
      .appeler("demande", nomAppelCommande(c.id), { langue: LANGUE_INTERFACE }, t("extensions.installee.operation", { extension: nom, commande }))
      .then((i) => {
        marquer(false);
        if (!plancheMontee.current || i.genre === "fini" || i.genre === "arrete") return;
        // Un échec n'applique jamais une opération à moitié ; ce que la commande avait validé avant reste, et se défait.
        const suite = t((applicationsExtensions.current.get(id) ?? 0) === appliqueesAvant ? "extensions.avis.intact" : "extensions.avis.partiel");
        const phrase = (x: string) => `${x.trim().replace(/[.!?…]+$/, "")}.`;
        let texte: string;
        if (i.genre === "delai") texte = t("extensions.avis.delai", { secondes: String(Math.round(BORNES_EXTENSION.delaiCommandeMs / 1000)) });
        else if (i.genre === "panne") texte = t("extensions.avis.panne");
        else if (i.genre === "demarrage") texte = i.erreur.genre === "import" ? t("extensions.avis.demarrage.import") : phrase(t("extensions.avis.demarrage", { detail: i.erreur.texte }));
        else if (i.nom === "operation_refusee") texte = t(readOnly ? "extensions.avis.lecture" : "extensions.avis.refusee", { commande });
        else texte = phrase(t("extensions.avis.erreur", { commande, detail: i.detail || i.nom }));
        poserAvisExtension(nom, `${texte} ${suite}`, "arret");
      });
  };
  // ——— Outils interactifs des extensions (lot 6).
  const outilExtensionDe = (cle: string) => {
    const lu = lireCleOutilExtension(cle);
    const paquet = lu ? paquetsRef.current.find((x) => x.fiche.id === lu.extension) : undefined;
    const declare = paquet?.fiche.outils.find((x) => x.id === lu!.outil);
    return paquet && declare ? { paquet, declare } : null;
  };
  outilExtensionDeclareRef.current = (cle) => outilExtensionDe(cle) !== null;
  /**
   * Déplacements : un seul en vol par outil, on ne garde que le dernier — la file ne peut pas enfler. Un autre événement
   * (clic, saisie…) fait d'abord partir le déplacement gardé, pour que l'extension reçoive tout dans l'ordre.
   */
  const deplacementOutilRef = useRef<{ enVol: number; suivant: Readonly<Record<string, unknown>> | null }>({ enVol: 0, suivant: null });
  transmettreOutilRef.current = (cle, nom, donnees) => {
    const x = outilExtensionDe(cle);
    if (!x) return;
    const file = deplacementOutilRef.current;
    if (nom === "deplacement") {
      if (file.enVol > 0) return void (file.suivant = donnees);
      file.enVol++;
    } else if (file.suivant) {
      const garde = file.suivant;
      file.suivant = null;
      const enVol = file.enVol;
      file.enVol = 0;
      transmettreOutilRef.current(cle, "deplacement", garde);
      file.enVol += enVol;
    }
    const extension = texteFiche(x.paquet.fiche.nom);
    const outilNom = texteFiche(x.declare.libelle);
    void hoteExtension(x.paquet)
      .appeler("demande", nomAppelOutil(x.declare.id, nom), { ...donnees, langue: LANGUE_INTERFACE }, t("extensions.installee.operation", { extension, commande: outilNom }), undefined, BORNES_OUTIL.delaiMs)
      .then((i) => {
        if (nom === "deplacement") {
          file.enVol = Math.max(0, file.enVol - 1);
          if (file.enVol === 0) {
            const suivant = file.suivant;
            file.suivant = null;
            if (suivant && outilRef.current === cle) transmettreOutilRef.current(cle, "deplacement", suivant);
          }
        }
        if (!plancheMontee.current || outilRef.current !== cle) return;
        // Un événement que l'outil ne traite pas est simplement sans effet.
        if (i.genre === "arrete" || (i.genre === "erreur" && i.nom === "demande_inconnue")) return;
        if (i.genre === "fini") {
          const lu = lireDescriptionOutil(i.resultat);
          if (lu.ok) {
            etatMachineRef.current = avecDescription(etatMachineRef.current as EtatOutilExtension, lu.description);
            return rafraichir();
          }
          poserAvisExtension(extension, t("extensions.outil.avis.description", { outil: outilNom, detail: lu.detail }), "arret");
        } else if (i.genre === "delai") poserAvisExtension(extension, t("extensions.outil.avis.delai", { outil: outilNom }), "arret");
        else if (i.genre === "panne") poserAvisExtension(extension, t("extensions.avis.panne"), "arret");
        else if (i.genre === "demarrage") poserAvisExtension(extension, i.erreur.genre === "import" ? t("extensions.avis.demarrage.import") : t("extensions.avis.demarrage", { detail: i.erreur.texte }), "arret");
        else if (i.nom === "operation_refusee") poserAvisExtension(extension, t(readOnly ? "extensions.avis.lecture" : "extensions.avis.refusee", { commande: outilNom }), "arret");
        else poserAvisExtension(extension, t("extensions.avis.erreur", { commande: outilNom, detail: i.detail || i.nom }), "arret");
        // L'outil qui échoue rend la main : la Planche revient à Sélection, un seul avis le dit.
        demandeOutilRef.current("selection");
      });
  };
  passerOutilExtensionRef.current = (avant, apres, etatQuitte) => {
    if (avant === apres) return;
    revisionEscaliersRef.current++;
    const pause = outilEnPauseRef.current;
    if (lireCleOutilExtension(avant)) {
      // Un outil de caméra ne fait que suspendre l'outil : son état est gardé pour la reprise.
      if (estOutilCamera(apres)) {
        outilEnPauseRef.current = { cle: avant, etat: etatQuitte ?? null };
        transmettreOutilRef.current(avant, "pause", {});
      } else {
        outilEnPauseRef.current = null;
        transmettreOutilRef.current(avant, "desactivation", {});
      }
    } else if (pause && pause.cle !== apres && !estOutilCamera(apres)) {
      outilEnPauseRef.current = null;
      transmettreOutilRef.current(pause.cle, "desactivation", {});
    }
    if (lireCleOutilExtension(apres)) {
      const reprise = pause?.cle === apres;
      if (reprise) outilEnPauseRef.current = null;
      transmettreOutilRef.current(apres, reprise ? "reprise" : "activation", {});
    }
  };
  /** Outil d'extension actif : son nom en tête de la barre d'état, son curseur. */
  const outilExtensionActif = (() => {
    const x = outilExtensionDe(outilId);
    if (!x) return null;
    const d = (etatMachineRef.current as EtatOutilExtension | null)?.description;
    return { nom: texteFiche(x.declare.libelle), curseur: CURSEURS_CSS[d?.curseur ?? x.declare.curseur ?? "croix"] };
  })();
  // L'extension de l'outil actif n'est plus installée : la Planche revient à Sélection.
  useEffect(() => {
    if (lireCleOutilExtension(outilId) && !paquetsInstalles.some((p) => p.fiche.outils.some((o) => cleOutilExtension(p.fiche.id, o.id) === outilId))) demandeOutilRef.current("selection");
  }, [outilId, paquetsInstalles]);
  /** Action nommée appelée par la page d'un panneau : une demande adressée à l'extension, comme une commande. */
  const appelerPanneauExtension = (p: PaquetExtension, panneauId: string, titre: string, action: string, donnees: unknown): Promise<ReponseActionPanneau> => {
    if (action === "regenerer-escalier" && p.fiche.id === "escaliers" && panneauId === "escaliers" && selectionRef.current.length === 1
      && lireEscalierNatifParOccurrence(histRef.current.present.modele, selectionRef.current[0]!))
      return traduireReponseEscalierPourCarte({ ok:false, erreur:"action_refusee", detail:"Utilisez la modification de l’escalier natif." }, LANGUE_INTERFACE);
    if (action === ACTION_ESCALIER_DROIT_NATIF || action === ACTION_POSER_ETUDE_ESCALIER || action === ACTION_LIRE_ETUDE_ESCALIER || action === ACTION_MODIFIER_DROIT_NATIF) {
      const ouvert = panneauExtensionRef.current;
      const canal = p.fiche.panneaux.find((panneau) => panneau.id === panneauId);
      if (p.fiche.id !== "escaliers" || panneauId !== "escaliers" || !canal || ouvert?.extension !== p.fiche.id || ouvert.panneau !== panneauId) return Promise.resolve({ ok: false, erreur: "action_refusee", detail: "" });
      const lire = () => ({
        planche: indexRef.current,
        revision: revisionEscaliersRef.current,
        canalActif: plancheMontee.current
          && paquetsRef.current.includes(p) && panneauExtensionRef.current?.extension === p.fiche.id
          && panneauExtensionRef.current.panneau === panneauId ? canal : null,
        modele: histRef.current.present.modele, lectureSeule: readOnlyRef.current, racine: dansRef.current === undefined,
      });
      if (action === ACTION_LIRE_ETUDE_ESCALIER) return lireEtudeEscalierDepuisCarte({
        paquet: p, langue: LANGUE_INTERFACE, lire, lirePreuve: lirePreuveEscaliersOfficiels, selection: () => selectionRef.current,
        panneauActif: () => plancheMontee.current && paquetsRef.current.includes(p) && panneauExtensionRef.current?.extension === p.fiche.id
          && panneauExtensionRef.current.panneau === panneauId,
      });
      if (poseEscalierHoteEnCours.current) return Promise.resolve({ ok: false, erreur: "action_en_cours", detail: "" });
      poseEscalierHoteEnCours.current = true;
      const cadreOrigine = racineRef.current?.querySelector<HTMLIFrameElement>("[data-planche-panneau-cadre]");
      const etude = action === ACTION_POSER_ETUDE_ESCALIER;
      const edition = action === ACTION_MODIFIER_DROIT_NATIF;
      return (edition ? modifierEscalierDroitDepuisCarte : etude ? poserEtudeEscalierDepuisCarte : poserEscalierDroitDepuisCarte)({
        paquet: p, canalOfficiel: canal, donnees, lire, lirePreuve: lirePreuveEscaliersOfficiels, langue: LANGUE_INTERFACE, selection: () => selectionRef.current,
        dialoguer: (demande, recapitulatifEscalier, apercuEscalier) => new Promise<ValeursSaisie | null>((resolve) => {
          const cle = ++cleExtensions.current;
          const captureEscalier: SaisieOuverte["captureEscalier"] = etude || edition || recapitulatifEscalier ? undefined : {
            choisir: (depart, arrivee) => new Promise((resolve) => {
              const avant = lire();
              const altitude = (id: string) => {
                const n = avant.modele.annotations?.niveaux?.[id];
                return n?.solFini === undefined ? NaN : n.altitude + n.solFini;
              };
              const z = [altitude(depart), altitude(arrivee)] as const;
              if (captureEscalierRef.current || !avant.canalActif || avant.lectureSeule || !avant.racine
                || !z.every(Number.isFinite) || z[1] <= z[0]) return resolve(null);
              const courant = () => {
                const maintenant = lire();
                return maintenant.planche === avant.planche && maintenant.revision === avant.revision
                  && maintenant.modele === avant.modele && maintenant.canalActif === canal && !maintenant.lectureSeule && maintenant.racine;
              };
              captureEscalierRef.current = { cle, z, etat: captureEscalierInitiale, courant, finir: (points) => {
                if (captureEscalierRef.current?.cle !== cle) return;
                captureEscalierRef.current = null;
                resolve(points);
              } };
            }),
            annuler: () => { if (captureEscalierRef.current?.cle === cle) captureEscalierRef.current.finir(null); },
          };
          const saisie: SaisieOuverte = { cle, extension: texteFiche(p.fiche.nom), demande, captureEscalier, ...(recapitulatifEscalier ? { recapitulatifEscalier, apercuEscalier } : {}), repondre: (v) => {
            captureEscalier?.annuler();
            if (apercuEscalier) vueRef.current?.poserApercuEscalier(null);
            setSaisiesExtensions((file) => retirerSaisie(file, cle));
            if (apercuEscalier || v === null) cadreOrigine?.ownerDocument.defaultView?.requestAnimationFrame(() => {
              if (cadreOrigine.isConnected && !racineRef.current?.querySelector("[role=dialog][aria-modal=true]")) cadreOrigine.focus({ preventScroll: true });
            });
            resolve(v);
          } };
          setSaisiesExtensions((file) => [...file, saisie]);
        }),
        appliquerSiCourant: (attendu, modele, occurrence) => operer(
          edition ? t("planche.escalier.modifier") : etude ? (LANGUE_INTERFACE === "en" ? "Place a native stair study" : "Implanter une étude d’escalier native")
            : (LANGUE_INTERFACE === "en" ? "Place a native straight stair" : "Implanter un escalier droit natif"),
          () => {
            const courant = lire();
            return courant.planche === attendu.planche && courant.revision === attendu.revision && courant.modele === attendu.modele
              && courant.canalActif === canal && !courant.lectureSeule && courant.racine
              && (!edition || (selectionRef.current.length === 1 && selectionRef.current[0] === occurrence))
              ? { modele, selection: [occurrence] } : null;
          },
        ),
      }).finally(() => { poseEscalierHoteEnCours.current = false; });
    }
    const nomAppel = nomAppelPanneau(panneauId, action);
    if (nomAppel === null) return Promise.resolve({ ok: false, erreur: "argument_invalide", detail: "action" });
    const nom = texteFiche(p.fiche.nom);
    return hoteExtension(p)
      .appeler("demande", nomAppel, donnees, t("extensions.panneau.operation", { extension: nom, panneau: titre }))
      .then((i): ReponseActionPanneau => {
        if (i.genre === "fini") return { ok: true, resultat: i.resultat };
        if (plancheMontee.current) {
          // L'extension arrêtée d'office ou en panne est dite à l'utilisateur ; une erreur ordinaire revient à la page.
          if (i.genre === "delai") poserAvisExtension(nom, `${t("extensions.avis.delai", { secondes: String(Math.round(BORNES_EXTENSION.delaiCommandeMs / 1000)) })} ${t("extensions.avis.intact")}`, "arret");
          else if (i.genre === "panne") poserAvisExtension(nom, t("extensions.avis.panne"), "arret");
        }
        return i.genre === "erreur" ? { ok: false, erreur: i.nom, detail: i.detail } : { ok: false, erreur: i.genre, detail: "" };
      });
  };
  lancerCommandeExtensionRef.current = lancerCommandeExtension;
  /** Panneaux des extensions installées, à la suite de ceux de la Planche dans la colonne. */
  const panneauxInstalles = paquetsInstalles.flatMap((p) => p.fiche.panneaux.map((x) => ({ paquet: p, id: x.id, cle: clePanneauExtension(p.fiche.id, x.id), titre: texteFiche(x.titre), image: imageIcone(p, x.icone) })));
  const panneauExtensionOuvert = panneauExtension ? (panneauxInstalles.find((x) => x.paquet.fiche.id === panneauExtension.extension && x.id === panneauExtension.panneau) ?? null) : null;
  // Carte BIM dans le seul panneau Escaliers. Elle ne reçoit aucun message ni donnée du Worker.
  const rendreCarteEscalierBim = () => {
    const p = panneauExtensionOuvert?.paquet;
    if (!p || p.fiche.id !== "escaliers" || panneauExtensionOuvert.id !== "escaliers") return null;
    const lire = (): CibleBimEscalier | null => {
      const ouvert = panneauExtensionRef.current;
      const [occurrence] = selectionRef.current;
      const modele = histRef.current.present.modele;
      if (!plancheMontee.current || !paquetsRef.current.includes(p) || ouvert?.extension !== "escaliers" || ouvert.panneau !== "escaliers"
        || dansRef.current !== undefined || selectionRef.current.length !== 1 || !occurrence || modele.racine.occurrences[occurrence]?.masquee) return null;
      const natif = lireEscalierNatifParOccurrence(modele, occurrence);
      if (!natif) return null;
      return { planche: indexRef.current.courante, occurrence, modele, revision: revisionEscaliersRef.current, lecture: readOnlyRef.current,
        objetV2Identifie: natif.genre === "v2-etude" };
    };
    const cible = lire();
    if (!cible) return null;
    const correspond = (c: CibleBimEscalier | null) => c !== null && c.planche === cible.planche && c.occurrence === cible.occurrence
      && c.modele === cible.modele && c.revision === cible.revision;
    const dialoguer = (titre: string, libelle: string) => new Promise<boolean>((resolve) => {
      const cle = ++cleExtensions.current;
      const saisie: SaisieOuverte = { cle, extension: texteFiche(p.fiche.nom), demande: {
        titre, champs: [{ genre: "case", id: "confirme", libelle, valeur: false }],
      }, repondre: (v) => { setSaisiesExtensions((file) => retirerSaisie(file, cle)); resolve(v?.confirme === true); } };
      setSaisiesExtensions((file) => [...file, saisie]);
    });
    const preuveToujoursActive = async () => correspond(lire()) && await prouverCarteEscalierActive(p, lirePreuveEscaliersOfficiels) && correspond(lire());
    return <CarteEscalierBimHote key={`${cible.planche}:${cible.occurrence}:${cible.revision}`} paquet={p} cible={cible}
      lireCible={lire} lirePreuve={lirePreuveEscaliersOfficiels} langue={LANGUE_INTERFACE} services={{
        ...(webgl === "ok" && vueRef.current ? { cadrerDansVueNative: () => {
          const boite = boiteSelection();
          if (!boite || !vueRef.current) return false;
          vueStandard("iso");
          vueRef.current.cadrer(boite, margesVue(racineRef.current));
          return true;
        } } : {}),
        demanderConfirmationPercement: async ({ dalle }) => await dialoguer("Confirmer le percement de la trémie",
          `Percer la dalle d’arrivée (${dalle}).`) && await preuveToujoursActive(),
        percerTremieNativement: (c, p0) => operer(t("planche.escalier.percer.operation"), (m) => {
          if (m !== c.modele || !correspond(lire()) || readOnlyRef.current) return null;
          const valid = proposerTremieEscalierBim(m, c.occurrence);
          if (valid.etat !== "a-confirmer" || valid.dalle !== p0.dalle || valid.escalier !== p0.escalier) return null;
          const d = m.annotations?.dalles?.[valid.dalle];
          if (!d) return null;
          const r = modifierDalle(m, d.id, { tremies: [...d.tremies, valid.contour] });
          return r.ok ? { modele: r.modele, selection: [c.occurrence] } : null;
        }),
        enregistrerFichierConfirme: async ({ nom, contenu }) => {
          if (!await dialoguer("Confirmer le téléchargement local",
            `Télécharger ${nom} uniquement sur cet appareil.`) || !await preuveToujoursActive()) return false;
          telechargerFichier(new Blob([contenu], { type: nom.endsWith(".json") ? "application/json" : "application/octet-stream" }), nom);
          return true;
        },
      }} />;
  };
  /** Familles des extensions installées (liste « Outils ») : une par extension qui déclare des commandes. */
  const famillesInstallees: FamilleExtension[] = paquetsInstalles
    .filter((p) => p.fiche.commandes.length + p.fiche.outils.length > 0)
    .map((p) => ({
      id: p.fiche.id,
      nom: texteFiche(p.fiche.nom),
      barre: idBarreExtension(p.fiche.id),
      commandes: p.fiche.commandes.map((c): CommandeListe => {
        const image = imageIcone(p, c.icone);
        return {
          id: cleCommandeExtension(p.fiche.id, c.id),
          picto: PICTO_EXTENSION_INSTALLEE,
          ...(image ? { image } : {}),
          nom: texteFiche(c.libelle),
          ...raccourcisAffiches(c),
          motif: extensionsEnCours.has(p.fiche.id) ? t("extensions.installee.encours") : null,
          executer: () => lancerCommandeExtension(p, c),
        };
      }).concat(
        // Outils interactifs (lot 6) : dans la même famille, ils s'activent comme un outil de la Planche.
        p.fiche.outils.map((o): CommandeListe => {
          const image = imageIcone(p, o.icone);
          return { id: cleOutilExtension(p.fiche.id, o.id), picto: PICTO_EXTENSION_INSTALLEE, ...(image ? { image } : {}), nom: texteFiche(o.libelle), ...raccourcisAffiches(o), motif: null, executer: () => choisirOutil(cleOutilExtension(p.fiche.id, o.id)) };
        }),
      ),
    }));
  const commandesInstallees = famillesInstallees.flatMap((f) => f.commandes);
  /**
   * Recherche d'outil (écart 2, maquette validée le 28 novembre 2026) : commandes et outils de toutes les extensions
   * ajoutées que la plateforme propose, activées ou non ; une ligne désactivée s'active d'un clic puis se lance.
   */
  const entreesRechercheAjoutees = useMemo((): readonly EntreeRechercheAjoutee[] => extensionsAjoutees.catalogue.flatMap((f) => {
    const extension = { id: f.id, nom: texteFiche(f.nom), active: paquetsInstalles.some((p) => p.fiche.id === f.id) };
    return f.entrees.map((e) => ({ cle: e.genre === "commande" ? cleCommandeExtension(f.id, e.id) : cleOutilExtension(f.id, e.id), libelle: texteFiche(e.libelle), extension }));
  }), [extensionsAjoutees.catalogue, paquetsInstalles]);
  /**
   * Écart 3 (maquette validée le 28 novembre 2026) : « Échanges DXF » active, ses commandes d'export et d'import
   * figurent dans le menu ☰ à côté d'IFC, OBJ et STL ; désactivée, le menu redevient IFC, OBJ, STL.
   */
  const formatsDxf = useMemo((): FormatsExtension | null => {
    const p = paquetsInstalles.find((x) => x.fiche.id === "echanges-dxf");
    if (!p) return null;
    const entree = (id: string, libelle: string) => {
      const c = p.fiche.commandes.find((x) => x.id === id);
      return c ? [{ cle: `dxf-${id}`, libelle, executer: () => lancerCommandeExtensionRef.current(p, c) }] : [];
    };
    return { exporter: [...entree("exporter", t("planche.sb.dxf.exporter")), ...entree("figure-fond", t("planche.sb.dxf.figure-fond"))], importer: entree("importer", t("planche.sb.dxf.importer")) };
  }, [paquetsInstalles]);
  /** Outil ou commande à lancer dès que l'extension activée depuis la recherche est en place. */
  const apresActivationRef = useRef<{ genre: "outil"; id: string } | { genre: "ajoutee"; cle: string } | null>(null);
  const desactiveeDe = useCallback((id: string) => {
    const x = masquees.has(`outil:${id}`) ? extensionDeCle(`outil:${id}`) : undefined;
    return x ? { id: x.id, nom: t(`extension.${x.id}` as "extension.bois") } : null;
  }, [masquees]);
  const activerDepuisRecherche = (l: Parameters<Parameters<typeof RechercheOutil>[0]["onActiver"]>[0]) => {
    if (l.genre === "outil") {
      const x = desactiveeDe(l.outil.id);
      if (!x) return choisirOutil(l.outil.id);
      apresActivationRef.current = { genre: "outil", id: l.outil.id };
      extensionsMenu.basculer(x.id, true);
      return;
    }
    apresActivationRef.current = { genre: "ajoutee", cle: l.entree.cle };
    basculerExtensionAjouteeServeur(l.entree.extension.id, true).then(
      () => {
        annoncerChangementExtensions();
        return extensionsAjoutees.recharger();
      },
      () => {
        apresActivationRef.current = null;
        if (plancheMontee.current) setMessage(t("extensions.recherche.echec"));
      },
    );
  };
  // L'extension livrée activée retire son outil des clés masquées : il est lancé à ce moment-là.
  useEffect(() => {
    const a = apresActivationRef.current;
    if (a?.genre === "outil" && !masquees.has(`outil:${a.id}`)) {
      apresActivationRef.current = null;
      choisirOutil(a.id);
    }
  }, [masquees, choisirOutil]);
  // L'extension ajoutée activée est relue avec son code : sa commande (ou son outil) est lancée une fois là.
  useEffect(() => {
    const a = apresActivationRef.current;
    if (a?.genre !== "ajoutee") return;
    const c = commandesInstallees.find((x) => x.id === a.cle);
    if (!c) return;
    apresActivationRef.current = null;
    c.executer();
  });
  const commandesExtTroisTemps = commandesInstallees.filter((c) => troisTemps(c.raccourci) !== null);
  commandesExtTroisTempsRef.current = commandesExtTroisTemps;
  /** Raccourci d'une commande d'extension : résolu après ceux de la Planche (refusés à l'import s'ils se recouvrent). */
  commandeExtensionDuClavierRef.current = (e) => {
    const r = raccourciClavier(e);
    return (r && commandesInstallees.find((c) => normaliserRaccourci(c.raccourci) === r || (c.raccourciSecond !== undefined && normaliserRaccourci(c.raccourciSecond) === r))) || null;
  };

  /** Extension « Composants dynamiques » : définition du composant sélectionné seul dans le contexte ouvert, ou `null`. */
  const composantSelectionne = (): string | null => {
    const sel = vue.selection ?? selectionRef.current;
    if (sel.length !== 1) return null;
    const m = hist.present.modele;
    const occ = contexteDe(m, dans).occurrences[sel[0]!];
    const d = occ ? m.definitions[occ.definition] : undefined;
    return d?.genre === "composant" ? d.id : null;
  };
  /** (F18, lot 1) Plusieurs composants dynamiques sélectionnés dans le contexte ouvert : leurs définitions distinctes. */
  const groupeSelectionne = (): { definitions: string[]; composants: number } | null => {
    const sel = vue.selection ?? selectionRef.current;
    if (sel.length < 2) return null;
    const m = hist.present.modele;
    const c = contexteDe(m, dans);
    const defs = sel.map((id) => c.occurrences[id]?.definition).filter((d): d is string => d !== undefined && m.definitions[d]?.genre === "composant" && m.definitions[d]?.dynamique !== undefined);
    return defs.length >= 2 ? { definitions: [...new Set(defs)], composants: defs.length } : null;
  };
  const definitionDynamique = panneau === "dynamique" ? composantSelectionne() : null;
  const groupeDynamique = panneau === "dynamique" ? groupeSelectionne() : null;
  const cleGroupeDynamique = groupeDynamique?.definitions.join(" ") ?? "";
  const erreursDynamique = useMemo(() => {
    const m = hist.present.modele;
    if (cleGroupeDynamique) return cleGroupeDynamique.split(" ").flatMap((d) => redessinerDynamique(m, d).erreurs.map((e) => ({ ...e, ou: `${m.definitions[d]?.nom ?? d} · ${e.ou}` })));
    return definitionDynamique ? redessinerDynamique(m, definitionDynamique).erreurs : [];
  }, [definitionDynamique, cleGroupeDynamique, hist.present.modele]);
  const disponibiliteCommandeDynamique = (id: IdCommandeDynamique) => {
    const d = id === "redessiner-composant" ? composantSelectionne() : null;
    const groupe = id === "redessiner-composant" && d === null && groupeSelectionne() !== null;
    return disponibiliteDynamique(id, { dynamique: groupe || (d !== null && hist.present.modele.definitions[d]?.dynamique !== undefined), lecture: readOnly });
  };
  const executerDynamique = (id: IdCommandeDynamique) => {
    if (!disponibiliteCommandeDynamique(id).disponible) return;
    if (id === "composant-dynamique") {
      setPanneau("dynamique");
      return;
    }
    const d = composantSelectionne();
    if (d) operer(t("planche.dynamique.redessiner"), (m) => ({ modele: redessinerDynamique(m, d).modele, message: t("planche.dynamique.note.redessine") }));
    const g = d === null ? groupeSelectionne() : null;
    if (g) operer(t("planche.dynamique.redessiner"), (m) => ({ modele: g.definitions.reduce((x, def) => redessinerDynamique(x, def).modele, m), message: t("planche.dynamique.note.redessine") }));
  };
  /** (F18, lot 1, maquette 1b) Une option commune changée pour tous les composants sélectionnés, en un seul pas. */
  const choisirOptionGroupe = (definitions: readonly string[], nom: string, valeur: string) =>
    operer(t("planche.dynamique.groupe.options"), (m) => ({ modele: definirParametreGroupe(m, definitions, nom, valeur).modele }));
  const definirComposantDynamique = (dyn: ComposantDynamique | null) => {
    const d = composantSelectionne();
    if (d) operer(t("planche.dynamique.ouvrir"), (m) => ({ modele: definirDynamique(m, d, dyn).modele }));
  };
  const choisirOptionDynamique = (nom: string, valeur: string) => {
    const d = composantSelectionne();
    if (d) operer(t("planche.dynamique.options"), (m) => ({ modele: definirParametre(m, d, nom, valeur).modele }));
  };
  /** Lot L17 : pièce de profilé sélectionnée seule dans le contexte ouvert (bloc d'édition sous l'Info entité). */
  const pieceSelectionnee = (): string | null => {
    const sel = selectionRef.current;
    if (sel.length !== 1) return null;
    return axesDesPieces(hist.present.modele, dans !== undefined ? { dans } : {}).some((p) => p.occurrence === sel[0]) ? sel[0]! : null;
  };
  /** F08, lot 0 : un seul objet (groupe ou composant) sélectionné dans le contexte ouvert, candidat à « Déclarer en panneau ». */
  const objetSeulSelectionne = () => occurrenceSeuleSelectionnee(hist.present.modele, selectionRef.current, dans);
  const disponibiliteCommandePiece = (id: IdCommandePiece) => disponibilitePiece(id, { piece: pieceSelectionnee() !== null, section: sectionCourante !== null, lecture: readOnly, objet: objetSeulSelectionne() !== null });
  const executerPiece = (id: IdCommandePiece) => {
    if (id === "declarer-panneau") {
      const objet = objetSeulSelectionne();
      if (!objet || !disponibiliteCommandePiece(id).disponible) {
        setMessage(t("planche.panneau.motif.selection"));
        return;
      }
      operer(t("planche.panneau.declarer"), (m) => {
        const r = declarerEnPanneau(m, [objet]);
        if (!r.ok) {
          setMessage(t(`planche.panneau.erreur.${r.erreur}` as CleMessage));
          return null;
        }
        const p = r.modele.definitions[r.definition]?.panneau;
        const mm = (x: number) => (x * 1000).toFixed(1).replace(".", SEPARATEUR_DECIMAL);
        return { modele: r.modele, selection: [objet], message: p ? t("planche.panneau.declare", { cotes: `${mm(p.longueur)} × ${mm(p.largeur)} × ${mm(p.epaisseur)}` }) : null };
      });
      return;
    }
    const piece = pieceSelectionnee();
    if (!piece || !disponibiliteCommandePiece(id).disponible) return;
    if (id === "piece-section") {
      const s = sectionCourante!;
      operer(t("planche.piece.section"), (m, d) => ({ modele: changerSectionPiece(m, piece, s.section, s.source, s.designation, d !== undefined ? { dans: d } : {}).modele, selection: [piece], message: t("planche.piece.applique", { designation: s.designation }) }));
      return;
    }
    const angle = Number(angleRotation.replace(",", "."));
    if (!Number.isFinite(angle) || angle === 0) {
      setMessage(t("planche.piece.angle-invalide"));
      return;
    }
    operer(t("planche.piece.rotation"), (m, d) => ({ modele: tournerPieceAxe(m, piece, angle, d !== undefined ? { dans: d } : {}).modele, selection: [piece], message: t("planche.piece.tournee", { angle: String(angle) }) }));
  };
  const outil = outilParId(outilId);
  const etatTexte3D = outilId === "texte-3d" ? (etatMachineRef.current as EtatTexte3D | null) : null;
  // Plan de coupe sélectionné seul (§4.28) : barre Inverser / Coupe active / Effacer.
  const planSelectionne = useMemo(() => {
    const sel = vue.selection.length ? vue.selection : selectionRef.current;
    const id = sel.find((x) => genreAnnotation(x) === "plan");
    return id ? hist.present.modele.annotations?.plansDeCoupe[id] ?? null : null;
  }, [vue.selection, hist.present.modele]);
  const idsBarre = useMemo(() => barreGaucheSandbox(prefsEffectives), [prefsEffectives]);
  const barre = useMemo(() => outilsDeBarre(idsBarre), [idsBarre]);
  const sections = useMemo(() => sectionsGrille(outilsOfferts, undefined, idsBarre), [outilsOfferts, idsBarre]);
  const raisonDe = (o: Outil) => disponibilite(o, { lecture: readOnly });
  const volumeOuvertIci = dans !== undefined && volumeDe(hist.present.modele, dans)?.volume.ouvert === true;
  /** F04, lot 1 (maquette f04-lot1c) : Finaliser — le volume devient un groupe ordinaire (son résultat), un pas. */
  const finaliserVolumeChoisi = (id: string): void =>
    void operer(t("planche.volume.finaliser.operation"), (m) => ({ modele: finaliserVolume(m, id), selection: [id], message: t("planche.volume.finalise") }));
  /** Finaliser au clavier ou par « Outils ▾ » : le volume composé fermé (et non verrouillé) de la sélection. */
  const volumeAFinaliser = (): string | null => {
    const m = histRef.current.present.modele;
    const occurrences = contexteDe(m, dansRef.current).occurrences;
    return selectionRef.current.find((id) => volumeDe(m, id)?.volume.ouvert === false && occurrences[id]?.verrouille !== true) ?? null;
  };
  const finaliserVolumeSelection = (): void => {
    const id = volumeAFinaliser();
    if (readOnly || !id) return setMessage(t("planche.volume.finaliser.motif"));
    finaliserVolumeChoisi(id);
  };
  const etatBarre = OUTILS_BOOLEENS.has(outilId) && booleens === "chargement" ? t("planche.solides.chargement") : vue.erreur ?? vue.note ?? message;
  const refusVolume = etatBarre?.includes(MOTIF_RETOUCHE_VOLUME) ?? false;
  // Cas 2, lot 2 (n° 21) : les longueurs proposées par l'outil (« 2.40 m ») s'affichent dans l'unité du projet ; une
  // saisie tapée reste telle quelle. Les valeurs stockées ne changent jamais (mètres).
  const attenteFabActive = attenteFab?.apres === hist.present.modele ? attenteFab : null;
  const valeurMesures = texte?.texte ?? (attenteFabActive?.genre === "ecart" ? `${String(Math.round(attenteFabActive.ecart * 1e4) / 10).replace(".", SEPARATEUR_DECIMAL)} mm` : vue.mesures?.valeur !== undefined ? convertirLongueursAffichees(vue.mesures.valeur, uniteProjet, SEPARATEUR_DECIMAL) : "");

  const boutonOutil = (o: Outil, dansGrille = false) => {
    const raison = raisonDe(o);
    const actif = outilId === o.id;
    return (
      <button
        key={o.id}
        type="button"
        className={`outil${actif ? " est-actif" : ""}${raison ? " est-indisponible" : ""}`}
        aria-pressed={actif}
        aria-disabled={raison ? true : undefined}
        title={titreOutil(o, raison)}
        aria-label={titreOutil(o, raison)}
        data-planche-outil={o.id}
        data-raccourci={o.raccourci ?? undefined}
        onClick={() => choisirOutil(o.id)}
      >
        <Pictogramme picto={pictoOutil(o.id)} actif={actif} className="outil-picto" />
        <span className="outil-libelle" aria-hidden="true">{o.libelle}</span>
        {raison && dansGrille && <span className="outil-lot" aria-hidden="true">{t("planche.prevu.court", { lot: lotPrevu(o) })}</span>}
      </button>
    );
  };

  // Un outil récent que le profil a mis dans la barre gauche n'est pas répété sous le séparateur. F20, lot 0 : c'est le
  // plus récent des outils des récentes du compte qui n'est pas dans la barre (même liste que le groupe « Récentes »).
  const recentOutil = (() => {
    const cle = prefsSandbox.preferences.recentes.find((k) => k.startsWith("outil:") && k !== "outil:selection" && !idsBarre.includes(k.slice(6)) && !masquees.has(k));
    return cle ? outilParId(cle.slice(6)) ?? null : null;
  })();

  /** Touches d'état à l'écran (tactile) : un appui = enfoncée puis relâchée. */
  const boutonsTouches = (touches: [Touche, string, string][]) =>
    touches.map(([touche, libelle, aide]) => (
      <button
        key={touche}
        type="button"
        title={aide}
        aria-label={aide}
        data-planche-mod={touche}
        onClick={() => {
          envoyerTouche(touche, "enfoncee");
          envoyerTouche(touche, "relachee");
          // Lot 9 : le bouton Ctrl / Alt au toucher vaut une frappe seule (bascule de Pousser/Tirer).
          if (touche === "Ctrl" || touche === "Alt") envoyerSeule(touche);
        }}
      >
        {libelle}
      </button>
    ));

  /** Aide « ? » : barre d'état (ordinateur) ou rangée de saisie du volet (téléphone). */
  const aideBouton = <button type="button" className="lien" onClick={() => setPanneau(panneau === "instructeur" ? null : "instructeur")} title={t("bas.aide")} aria-label={t("bas.aide")}><Pictogramme picto={pictoPanneau("instructeur")} /></button>;
  /** Langue et périphérique : barre d'état (ordinateur) ou barre du haut (téléphone). */
  const choix = (
    <>
      <ChoixLangue className="canevas-langue" />
      <ChoixPeripherique ui={ui} />
    </>
  );
  /**
   * Ordinateur : langue et périphérique en icônes (globe, souris) à gauche de la barre d'état, comme SketchUp ; la liste
   * native reste dessous, transparente, et s'ouvre au clic (clavier et lecteur d'écran inchangés).
   */
  const canevasBas = (
    <span className="canevas-bas">
      <span className="planche-choix-icone" title={t("bas.langue")} data-planche-choix="langue">
        <IconeSandbox nom="langue" />
        <ChoixLangue className="canevas-langue" />
      </span>
      <span className="planche-choix-icone" title={t("bas.peripherique")} data-planche-choix="peripherique">
        <IconeSandbox nom="peripherique" />
        <ChoixPeripherique ui={ui} />
      </span>
    </span>
  );
  /** Flèches de direction : touches modificatrices (ordinateur tactile) ou panneau Instructeur (téléphone). */
  // Tirage d'arête (D-197) : au téléphone, les flèches (verrou d'axe, ↓ = allonger) entrent dans la barre de modificateurs
  // au lieu du seul panneau Instructeur, pour que le geste se fasse au doigt sans détour.
  const etatTirage = etatMachineRef.current as { readonly etape?: number; readonly aretes?: readonly unknown[] } | null;
  const flechesAuToucher = outilId === "pousser-tirer" && etatTirage?.etape === 2 && (etatTirage.aretes?.length ?? 0) > 0;
  const boutonsFleches = () =>
    boutonsTouches([
      ["FlecheGauche", "←", t("planche.mod.gauche")],
      ["FlecheHaut", "↑", t("planche.mod.haut")],
      ["FlecheDroite", "→", t("planche.mod.droite")],
      ["FlecheBas", "↓", t("planche.mod.bas")],
    ]);
  const fleches = (
    <span className="planche-fleches" role="group" aria-label={t("planche.mod.fleches")}>
      {boutonsFleches()}
    </span>
  );

  /** Objets O-2 : une surface liée à ses arêtes sources est sélectionnée (à la racine, seul endroit des liens). */
  const lienSelectionne = () => !readOnly && dans === undefined && liensDesFaces(hist.present.modele, selectionRef.current).length > 0;
  /** Objets O-1 (D-203) : état de la sélection pour la disponibilité commune au menu, à la barre et au clavier. */
  const etatSelectionObjets = (): EtatSelectionObjets => {
    const m = hist.present.modele;
    const c = contexteDe(m, dans);
    const entites = selectionRef.current.filter((id) => genreAnnotation(id) === null);
    const objets = entites.filter((id) => c.occurrences[id]);
    const aretes = entites.filter((id) => c.aretes[id]);
    return {
      lecture: readOnly,
      entites: entites.length,
      objets: objets.length,
      verrouilles: objets.length > 0 && objets.every((id) => c.occurrences[id]!.verrouille),
      partages: objets.filter((id) => nombreOccurrences(m, c.occurrences[id]!.definition) > 1).length,
      aretes: aretes.length,
      courbes: new Set(aretes.map((id) => c.aretes[id]!.courbe).filter(Boolean)).size,
      types: typesDeLaSelection(m, selectionRef.current, dans),
    };
  };
  const executerObjet = (id: IdCommandeObjet) => {
    if (masqueesRef.current.has(`commande:${id}`) || !disponibiliteObjet(id, etatSelectionObjets()).disponible) return;
    if (id === "filtrer-selection") {
      setFiltreOuvert(true);
      noterRecenteRef.current("commande:filtrer-selection");
      return;
    }
    const execute = id === "groupe" ? grouperSelection()
      : id === "composant" ? ouvrirDialogueComposant()
      : id === "eclater" ? eclaterSelection()
      : id === "rendre-unique" ? rendreUniqueSelection()
      : diviserCourbeSelection();
    if (execute) noterRecenteRef.current(`commande:${id}`);
  };
  const executerNavigateur = (id: IdCommandeNavigateur) => (id === "groupe-vide" ? creerGroupeVide() : id === "deplacer-vers" ? ouvrirDeplacer() : ouvrirRenommage());
  /** Commandes du Navigateur avec leur disponibilité : barre du Navigateur et « Outils ▾ ». */
  const commandesNavigateur = () =>
    COMMANDES_NAVIGATEUR.map((c) => {
      const d = disponibiliteNavigateur(c.id, etatSelectionObjets());
      return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.objets.motif.vide"), executer: () => executerNavigateur(c.id) };
    });
  executerNavigateurRef.current = executerNavigateur;
  const etatVue = () => ({ entites: etatSelectionObjets().entites, isole: isolement !== null, dansObjet: dans !== undefined });
  const executerVue = (id: IdCommandeVue) => (id === "zoom-plus" || id === "zoom-moins" ? vueRef.current?.zoomer(PAS_ZOOM[id]) : id === "isoler" ? basculerIsolement() : basculerMasquerReste());
  const commandesVue = () =>
    COMMANDES_VUE.map((c) => {
      const d = disponibiliteVue(c.id, etatVue());
      const nom = c.id === "isoler" && isolement ? t("planche.menu.quitter-isolement") : t(c.libelle);
      return { id: c.id, picto: c.picto, nom, raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.objets.motif.vide"), executer: () => executerVue(c.id) };
    });
  executerVueRef.current = executerVue;
  // ——— Chantier Axes (AX-2) : barre « Axes et repères ». Le contexte de travail change ; le document jamais (AX-D3).
  const [demandeListeReperes, setDemandeListeReperes] = useState(0);
  const [demandeInspecteurReperes, setDemandeInspecteurReperes] = useState(0);
  const afficherBarreReperes = (visible: boolean) => etatUi.set((u) => ({ barreReperes: { ...u.barreReperes, visible } }));
  const occurrencesSelectionnees = () => {
    const c = contexteDe(hist.present.modele, dans);
    return selectionRef.current.filter((id) => c.occurrences[id] !== undefined);
  };
  /**
   * Statut des travaux (cas 4, lot C4, étape 5) : Existant, À démolir, Projeté posés sur les objets choisis (un second clic
   * sur le statut commun le retire) ; filtre d'affichage et couleurs de la vue (options d'affichage, hors document).
   */
  const [noteTravaux, setNoteTravaux] = useState<string | null>(null);
  const statutsSelection = () => {
    const c = contexteDe(hist.present.modele, dans);
    return occurrencesSelectionnees().map((id) => c.occurrences[id]?.statut ?? null);
  };
  const statutCommunSelection = (): StatutTravaux | null => {
    const l = statutsSelection();
    return l.length > 0 && l.every((x) => x === l[0]) ? (l[0] ?? null) : null;
  };
  const disponibiliteCommandeTravaux = (id: IdCommandeTravaux) => disponibiliteTravaux(id, { objets: occurrencesSelectionnees().length, lecture: readOnly });
  // IFC structuré (cas 4, lot C4, étape 6) : export par classes, géoréférencé, contrôlé, relu ; import des étages et de la trame.
  const [schemaIfc, setSchemaIfc] = useState<SchemaIfc>("IFC4");
  const [formatIfc, setFormatIfc] = useState<FormatFichierIfc>("ifc");
  const [georefIfc, setGeorefIfc] = useState(true);
  const [constatsIfc, setConstatsIfc] = useState<readonly ConstatIfc[] | null>(null);
  const [erreurIfc, setErreurIfc] = useState<string | null>(null);
  const [noteIfc, setNoteIfc] = useState<string | null>(null);
  const [luIfc, setLuIfc] = useState<{ readonly nom: string; readonly lecture: LectureIfcStructure; readonly fichier: File } | null>(null);
  const [choixImportIfc, setChoixImportIfc] = useState({ niveaux: true, trame: true, georef: false });
  const [erreurImportIfc, setErreurImportIfc] = useState<string | null>(null);
  const [noteImportIfc, setNoteImportIfc] = useState<string | null>(null);
  const importIfcRef = useRef<HTMLInputElement | null>(null);
  const referenceIfc = plancheDe(indexPlanches).altitudeRef;
  const pointDeBaseIfc = hist.present.modele.annotations?.reglages?.pointDeBase ?? null;
  const georefIfcTexte = !pointDeBaseIfc
    ? { possible: false, texte: t("planche.ifc.georef.sans-point") }
    : referenceIfc === null
      ? { possible: false, texte: t("planche.ifc.georef.sans-reference") }
      : { possible: true, texte: t("planche.ifc.georef.valeurs", { systeme: pointDeBaseIfc.systeme, e: texteCoordonnee(pointDeBaseIfc.e, SEPARATEUR_DECIMAL), n: texteCoordonnee(pointDeBaseIfc.n, SEPARATEUR_DECIMAL), h: texteCoordonnee(referenceIfc, SEPARATEUR_DECIMAL), rotation: String(pointDeBaseIfc.rotation).replace(".", SEPARATEUR_DECIMAL) }) };
  const controlerIfc = () => controlerAvantEmissionIfc(histRef.current.present.modele, { schema: schemaIfc, georef: georefIfc && georefIfcTexte.possible, reference: referenceIfc });
  const disponibiliteCommandeIfc = (id: IdCommandeIfc) => disponibiliteIfc(id, { bloquant: id === "exporter-ifc" && controlerIfc().some((c) => c.niveau === "bloquant"), lu: luIfc !== null, lecture: readOnly, objets: objetsSelectionnes.length });
  const executerIfc = async (id: IdCommandeIfc) => {
    // (F16, lot 1) Classer l'objet : Info entité s'ouvre sur la rubrique BIM (liste des classes, ou classe fixe montrée).
    if (id === "classer-objet-ifc") {
      if (!disponibiliteCommandeIfc(id).disponible) return;
      setPanneau("info-entite");
      requestAnimationFrame(() => {
        const r = document.querySelector<HTMLElement>("[data-planche-info-bim]");
        r?.scrollIntoView({ block: "nearest" });
        document.querySelector<HTMLSelectElement>("[data-planche-info-bim-choix]")?.focus();
      });
      return;
    }
    if (id === "import-ifc") return setPanneau("import-ifc");
    if (id === "importer-ifc") {
      setPanneau("import-ifc");
      if (!luIfc) return importIfcRef.current?.click();
      if (!disponibiliteCommandeIfc(id).disponible) return;
      void lancerImportIfc();
      return;
    }
    setPanneau("ifc-structure");
    if (id === "ifc-structure") return;
    const constats = controlerIfc();
    setConstatsIfc(constats);
    if (id === "controler-ifc" || constats.some((c) => c.niveau === "bloquant")) return;
    const maintenant = new Date();
    const x = exporterIfcStructure(histRef.current.present.modele, { schema: schemaIfc, georef: georefIfc && georefIfcTexte.possible, nom: nomAffiche(plancheDe(indexPlanches)) || "planche", maintenant, reference: referenceIfc });
    const donnees = formatIfc === "ifczip" ? await ifczip(x, maintenant) : x.contenu;
    // Relu avant tout téléchargement : étages, objets, triangles, GlobalId et géoréférencement comparés.
    const r = relireIfcStructure(x, schemaIfc, typeof donnees === "string" ? donnees : await deplierSiZip(donnees));
    if (!r.identique) {
      setNoteIfc(null);
      return setErreurIfc(t("planche.ifc.erreur.relecture", { ecarts: r.ecarts.map((e) => `${e.cle} ${e.attendu} / ${e.lu}`).join(", ") }));
    }
    setErreurIfc(null);
    const nom = formatIfc === "ifczip" ? x.nomFichier.replace(/\.ifc$/, ".ifczip") : x.nomFichier;
    telechargerFichier(new Blob([typeof donnees === "string" ? donnees : new Uint8Array(donnees)], { type: formatIfc === "ifczip" ? "application/zip" : "application/x-step" }), nom);
    // (F16, lot 0) Les baies comptent parmi les objets relus ; la part d'objets génériques est dite.
    const ecrits = x.objets + x.baies;
    const generiques = x.generiques > 0 ? ` ${t("planche.ifc.relu.generiques", { nombre: String(x.generiques), pourcent: String(Math.round((100 * x.generiques) / ecrits)) })}` : "";
    setNoteIfc(`${t("planche.ifc.relu", { etages: String(r.etages), objets: String(r.objets + r.baies), triangles: r.triangles.toLocaleString(LOCALE), globalIds: String(ecrits), georef: x.georef ? t("planche.ifc.relu.georef") : "", proprietes: r.jeuxProprietes > 0 ? t("planche.ifc.relu.proprietes", { nombre: String(r.jeuxProprietes) }) : "" })}${generiques} ${t("planche.ifc.note.ecrit", { nom })}`);
  };
  const lireFichierIfc = async (f: File) => {
    setErreurImportIfc(null);
    setNoteImportIfc(null);
    setPanneau("import-ifc");
    try {
      const lecture = lireIfcStructure(await deplierSiZip(new Uint8Array(await f.arrayBuffer())));
      if (lecture.objets.length === 0) {
        setLuIfc(null);
        return setErreurImportIfc(t("planche.ifc.import.vide"));
      }
      setLuIfc({ nom: f.name, lecture, fichier: f });
      setChoixImportIfc({ niveaux: lecture.etages.length > 0, trame: lecture.axes.length > 0, georef: false });
    } catch (e) {
      setLuIfc(null);
      setErreurImportIfc(t("planche.ifc.import.erreur", { motif: e instanceof Error ? e.message : String(e) }));
    }
  };
  const lancerImportIfc = async () => {
    if (!luIfc || readOnly) return;
    // Le fichier reçu est archivé tel quel en base avant toute pose (D-GD-29).
    const zip = /\.ifczip$/i.test(luIfc.nom);
    try {
      await archiverFichierReference(luIfc.fichier, zip ? "ifczip" : "ifc");
    } catch (e) {
      return setErreurImportIfc(t(`planche.references.erreur.archive-${e instanceof ErreurFichierReference ? e.code : "serveur"}`));
    }
    const l = luIfc.lecture;
    const choix = { ...choixImportIfc, georef: choixImportIfc.georef && !histRef.current.present.modele.annotations?.reglages?.pointDeBase };
    let resultat: ReturnType<typeof importerIfcStructure> | null = null;
    operer(t("planche.ifc.import.nom"), (m) => {
      resultat = importerIfcStructure(m, l, choix, luIfc.nom);
      const message = t("planche.ifc.import.note", { objets: String(resultat.objets), niveaux: String(resultat.niveaux), axes: String(resultat.axes), georef: resultat.pointDeBase ? t("planche.ifc.import.note-georef") : "" });
      return { modele: resultat.modele, message };
    });
    const r = resultat as ReturnType<typeof importerIfcStructure> | null;
    if (r) setNoteImportIfc(t("planche.ifc.import.note", { objets: String(r.objets), niveaux: String(r.niveaux), axes: String(r.axes), georef: r.pointDeBase ? t("planche.ifc.import.note-georef") : "" }));
    setErreurImportIfc(null);
  };
  const resumeImportIfc = luIfc
    ? {
        nom: luIfc.nom,
        schema: luIfc.lecture.schema ?? "",
        objets: luIfc.lecture.objets.length,
        etages: luIfc.lecture.etages.map((e) => ({ nom: e.nom, altitude: texteAltitude(e.altitude, SEPARATEUR_DECIMAL) })),
        axes: luIfc.lecture.axes.map((a) => a.etiquette).filter(Boolean),
        georef: luIfc.lecture.georef ? t("planche.ifc.import.georef-detail", { systeme: luIfc.lecture.georef.systeme, e: texteCoordonnee(luIfc.lecture.georef.e, SEPARATEUR_DECIMAL), n: texteCoordonnee(luIfc.lecture.georef.n, SEPARATEUR_DECIMAL) }) : null,
        nonLus: Object.keys(luIfc.lecture.nonLus).length > 0 ? t("planche.ifc.import.non-lus", { nombre: String(Object.values(luIfc.lecture.nonLus).reduce((a, b) => a + b, 0)), classes: Object.keys(luIfc.lecture.nonLus).join(", ") }) : null,
        partiels: Object.keys(luIfc.lecture.partiels).length > 0 ? t("planche.ifc.import.partiels", { nombre: String(Object.values(luIfc.lecture.partiels).reduce((a, b) => a + b, 0)), classes: Object.keys(luIfc.lecture.partiels).join(", ") }) : null,
        classes: luIfc.lecture.objets.reduce<Record<string, number>>((acc, o) => ({ ...acc, [o.classe]: (acc[o.classe] ?? 0) + 1 }), {}),
      }
    : null;
  // Formats des fabricants et relevé au capteur (cas 4, lot C4, étape 7a) : glTF, GLB, 3MF, COLLADA, 3DS, PLY lus sans
  // bibliothèque ; unité et axe vertical confirmés ; pose en objets (hors fil) ou en référence contrôlée.
  const [luFabricant, setLuFabricant] = useState<{ readonly nom: string; readonly format: FormatFabricant; readonly lecture: LectureScene; readonly fichier: File; readonly octets: Uint8Array } | null>(null);
  const [uniteFabricant, setUniteFabricant] = useState(1);
  const [axeFabricant, setAxeFabricant] = useState<AxeHaut>("z");
  const [erreurFabricant, setErreurFabricant] = useState<string | null>(null);
  const [noteFabricant, setNoteFabricant] = useState<string | null>(null);
  const [progressionFabricant, setProgressionFabricant] = useState<string | null>(null);
  const importFabricantRef = useRef<HTMLInputElement | null>(null);
  // F15, lot 2 (point 46) : alléger à l'import ; aperçu calculé hors du fil principal, repris tel quel à l'import.
  const [allegerCoche, setAllegerCoche] = useState(false);
  const [allegerPart, setAllegerPart] = useState(25);
  const [allegerEcart, setAllegerEcart] = useState("5");
  const [apercuAllegement, setApercuAllegement] = useState<{ readonly cle: string; readonly scene: SceneConstruite; readonly bilan: BilanAllegement } | null>(null);
  const allegerMm = lireNombreSaisi(allegerEcart);
  const optionsAllegement: OptionsAllegement | null = allegerCoche && allegerMm !== null && allegerMm > 0 ? { part: allegerPart / 100, ecartMax: allegerMm / 1000, angleVif: ANGLE_VIF_ALLEGEMENT } : null;
  // Chaque choix de fichier compte : un fichier révisé de même nom et de même taille ne reprend pas l'aperçu du précédent.
  const [choixFabricant, setChoixFabricant] = useState(0);
  const cleAllegement = luFabricant && optionsAllegement ? `${choixFabricant}|${luFabricant.nom}|${luFabricant.octets.byteLength}|${uniteFabricant}|${axeFabricant}|${optionsAllegement.part}|${optionsAllegement.ecartMax}` : null;
  useEffect(() => {
    if (!cleAllegement || !luFabricant || !optionsAllegement || apercuAllegement?.cle === cleAllegement) return;
    let arrete = false;
    let enCours: { annuler(): void } | null = null;
    const minuterie = setTimeout(() => {
      const c = lancerImport({ genre: "scene", format: luFabricant.format, donnees: luFabricant.octets, echelle: uniteFabricant, axe: axeFabricant, alleger: optionsAllegement }, () => {});
      enCours = c;
      void c.issue.then((issue) => {
        if (!arrete && issue.genre === "fini-scene" && issue.bilan) setApercuAllegement({ cle: cleAllegement, scene: issue.scene, bilan: issue.bilan });
      });
    }, 250);
    return () => {
      arrete = true;
      clearTimeout(minuterie);
      enCours?.annuler();
    };
  }, [cleAllegement]); // eslint-disable-line react-hooks/exhaustive-deps
  const textesAllegement = (b: BilanAllegement, max: number) => ({
    triangles: t("planche.fabricant.alleger.triangles.valeur", { avant: b.trianglesAvant.toLocaleString(LOCALE), apres: b.trianglesApres.toLocaleString(LOCALE) }),
    ecart: t("planche.fabricant.alleger.ecart-mesure.valeur", { ecart: (b.ecart * 1000).toLocaleString(LOCALE, { maximumFractionDigits: b.ecart < 0.001 ? 3 : 1 }), max: max.toLocaleString(LOCALE, { maximumFractionDigits: 3 }) }),
    vives: t("planche.fabricant.alleger.vives.gardes"),
  });
  const disponibiliteCommandeFabricant = (id: IdCommandeFabricant) => disponibiliteFabricant(id, { lu: luFabricant !== null, lecture: readOnly });
  const lireFichierFabricant = async (f: File) => {
    setErreurFabricant(null);
    setNoteFabricant(null);
    setPanneau("import-fabricant");
    setChoixFabricant((n) => n + 1);
    const octets = new Uint8Array(await f.arrayBuffer());
    const format = formatDuFichier(f.name, octets);
    if (format === null || estFormatRefuse(format)) {
      setLuFabricant(null);
      return setErreurFabricant(t(`planche.fabricant.refus.${format ?? "inconnu"}` as CleMessage));
    }
    try {
      const lecture = lireScene(format, await deplierSiZip(octets));
      setLuFabricant({ nom: f.name, format, lecture, fichier: f, octets });
      setUniteFabricant(lecture.uniteFichier ?? 1);
      setAxeFabricant(lecture.axeFichier ?? "z");
    } catch (e) {
      setLuFabricant(null);
      setErreurFabricant(t("planche.fabricant.erreur", { motif: e instanceof Error ? e.message : String(e) }));
    }
  };
  /** Le fichier reçu est archivé tel quel en base avant toute pose (D-GD-29). */
  const archiverFabricant = async (): Promise<Awaited<ReturnType<typeof archiverFichierReference>> | null> => {
    if (!luFabricant) return null;
    try {
      return await archiverFichierReference(luFabricant.fichier, luFabricant.format);
    } catch (e) {
      setErreurFabricant(t(`planche.references.erreur.archive-${e instanceof ErreurFichierReference ? e.code : "serveur"}`));
      return null;
    }
  };
  const importerFabricant = async () => {
    const lu = luFabricant;
    if (!lu || readOnly || annulerImportRef.current) return;
    if (!(await archiverFabricant())) return;
    const echelle = uniteFabricant;
    // F15, lot 2 : l'aperçu de l'allègement déjà calculé pour ces réglages est posé tel quel.
    const pret = optionsAllegement && apercuAllegement && apercuAllegement.cle === cleAllegement ? apercuAllegement : null;
    const enCours = pret
      ? { issue: Promise.resolve({ genre: "fini-scene" as const, scene: pret.scene, echelle, triangles: pret.bilan.trianglesAvant, bilan: pret.bilan }), annuler: () => {} }
      : lancerImport({ genre: "scene", format: lu.format, donnees: lu.octets, echelle, axe: axeFabricant, ...(optionsAllegement ? { alleger: optionsAllegement } : {}) }, (e) => setProgressionFabricant(e.phase === "insertion" && e.total > 0 ? t("planche.fabricant.progression", { fait: e.fait.toLocaleString(LOCALE), total: e.total.toLocaleString(LOCALE) }) : null));
    annulerImportRef.current = enCours.annuler;
    const issue = await enCours.issue;
    annulerImportRef.current = null;
    setProgressionFabricant(null);
    if (issue.genre === "annule") return setNoteFabricant(t("planche.fabricant.annule"));
    if (issue.genre === "trop-gros") return setErreurFabricant(t("planche.fabricant.trop-gros", { triangles: issue.triangles.toLocaleString(LOCALE), borne: issue.borne.toLocaleString(LOCALE) }));
    if (issue.genre === "erreur") return setErreurFabricant(t("planche.fabricant.erreur", { motif: issue.message }));
    if (issue.genre !== "fini-scene") return;
    const t0 = performance.now();
    const r = poserScene(histRef.current.present.modele, issue.scene, echelle, { format: lu.format, fichier: lu.nom });
    noterPose(performance.now() - t0);
    poserHistorique(enregistrer(histRef.current, r.modele, t("planche.fabricant.import.nom", { format: lu.format.toUpperCase() }), false));
    rafraichir();
    setErreurFabricant(null);
    const b = issue.bilan;
    const note = [
      t("planche.fabricant.note.importe", { objets: String(r.occurrences.length), triangles: r.triangles.toLocaleString(LOCALE), composants: String(r.composants), matieres: String(r.matieresCreees) }),
      ...(b ? [t("planche.fabricant.note.allege", { avant: b.trianglesAvant.toLocaleString(LOCALE), apres: b.trianglesApres.toLocaleString(LOCALE), ecart: (b.ecart * 1000).toLocaleString(LOCALE, { maximumFractionDigits: b.ecart < 0.001 ? 3 : 1 }) })] : []),
      ...(b && b.limites > 0 ? [t("planche.fabricant.alleger.limite", { n: String(b.limites) })] : []),
      ...(b && b.gardes > 0 ? [t("planche.fabricant.alleger.gardes", { n: String(b.gardes) })] : []),
    ].join(" ");
    setNoteFabricant(note);
    setMessage(note);
  };
  const poserReleve = async () => {
    const lu = luFabricant;
    if (!lu || readOnly) return;
    const planche = indexRef.current.courante;
    const { positions, triangles } = positionsReference(maillagesDeScene(lu.lecture, axeFabricant));
    if (triangles === 0) return setErreurFabricant(t("planche.references.erreur.lecture"));
    const fichier = await archiverFabricant();
    if (!fichier || indexRef.current.courante !== planche) return;
    setFichiersReferences((a) => ({ ...a, [cleFichierReference({ fichier, axe: axeFabricant })]: { positions } }));
    const r = ajouterReference(histRef.current.present.modele, { nom: lu.nom, format: lu.format, fichier, echelle: uniteFabricant, triangles, date: dateDuJour(), axe: axeFabricant });
    const note = t("planche.fabricant.note.reference", { nom: lu.nom, triangles: triangles.toLocaleString(LOCALE) });
    operationReference(r, t("planche.fabricant.poser-releve"), r.ok ? note : null);
    if (r.ok) {
      setReferenceChoisie(r.id);
      setErreurFabricant(null);
      setNoteFabricant(note);
    }
  };
  const executerFabricant = (id: IdCommandeFabricant) => {
    setPanneau("import-fabricant");
    if (id === "import-fabricant" || id === "releve-capteur") return luFabricant ? undefined : importFabricantRef.current?.click();
    if (!luFabricant) return importFabricantRef.current?.click();
    if (!disponibiliteCommandeFabricant(id).disponible) return;
    void (id === "importer-fabricant" ? importerFabricant() : poserReleve());
  };
  const resumeFabricant = useMemo((): ResumeFabricant | null => {
    if (!luFabricant) return null;
    const r = resumerScene(luFabricant.lecture, uniteFabricant, axeFabricant);
    const n = (x: number) => x.toLocaleString(LOCALE, { maximumFractionDigits: 3 });
    return { nom: luFabricant.nom, format: luFabricant.format.toUpperCase(), objets: r.objets, triangles: r.triangles, matieres: r.matieres, repetes: r.repetes, dimensions: `${n(r.dimensions[0])} × ${n(r.dimensions[1])} × ${n(r.dimensions[2])} m`, uniteLue: luFabricant.lecture.uniteFichier !== null, axeLu: luFabricant.lecture.axeFichier !== null, omis: r.omis.map((o) => t(`planche.fabricant.omis.${o}` as CleMessage)) };
  }, [luFabricant, uniteFabricant, axeFabricant]);
  // KML / KMZ (cas 4, lot C4, étape 7b) : lu sans bibliothèque, projeté par l'API dans le système du point de base
  // (définition connue de Fadi ou .prj fourni), posé à plat en un seul pas.
  const [luKml, setLuKml] = useState<{ readonly nom: string; readonly format: "kml" | "kmz"; readonly lecture: LectureKml; readonly fichier: File } | null>(null);
  const [prjKml, setPrjKml] = useState<{ readonly nom: string; readonly wkt: string; readonly fichier: File; readonly systeme: string } | null>(null);
  const [erreurKml, setErreurKml] = useState<string | null>(null);
  const [noteKml, setNoteKml] = useState<string | null>(null);
  const importKmlRef = useRef<HTMLInputElement | null>(null);
  const importPrjKmlRef = useRef<HTMLInputElement | null>(null);
  const systemeKml = hist.present.modele.annotations?.reglages?.pointDeBase?.systeme ?? null;
  const disponibiliteCommandeKml = (id: IdCommandeKml) => disponibiliteKml(id, { lu: luKml !== null, pointDeBase: systemeKml !== null, lecture: readOnly });
  const lireFichierKml = async (f: File) => {
    setErreurKml(null);
    setNoteKml(null);
    setPanneau("import-kml");
    const kmz = f.name.toLowerCase().endsWith(".kmz");
    try {
      const lecture = kmz ? lireKmz(await deplierSiZip(new Uint8Array(await f.arrayBuffer()))) : lireKml(await f.text());
      setLuKml({ nom: f.name, format: kmz ? "kmz" : "kml", lecture, fichier: f });
    } catch (e) {
      setLuKml(null);
      setErreurKml(t("planche.kml.erreur", { motif: e instanceof Error ? e.message : String(e) }));
    }
  };
  const lirePrjKml = async (f: File) => {
    setPanneau("import-kml");
    setNoteKml(null);
    const wkt = f.size <= 65536 ? await f.text().catch(() => "") : "";
    const s = wkt ? systemeDuPrj(wkt) : null;
    if (!s) return setErreurKml(t("planche.kml.erreur.prj"));
    const projet = histRef.current.present.modele.annotations?.reglages?.pointDeBase?.systeme ?? "";
    // Un .prj qui porte un code d'autorité doit décrire le système du point de base ; sans code (ESRI), son nom est affiché.
    if (s.code && normaliserSysteme(s.code) !== normaliserSysteme(projet)) return setErreurKml(t("planche.kml.erreur.prj-different", { lu: s.code, systeme: projet }));
    setPrjKml({ nom: f.name, wkt, fichier: f, systeme: projet });
    setErreurKml(null);
    setNoteKml(t("planche.kml.note.prj", { nom: f.name, systeme: s.code ?? s.nom ?? "" }));
  };
  const importerKml = async () => {
    const lu = luKml;
    const pdb = histRef.current.present.modele.annotations?.reglages?.pointDeBase ?? null;
    if (!lu || !pdb || readOnly) return;
    const points = pointsKml(lu.lecture);
    if (points.length === 0) return setErreurKml(t("planche.kml.erreur.demande"));
    // La définition fournie n'a été contrôlée que pour le système du point de base au moment de sa lecture : si ce système a
    // changé depuis, elle est écartée plutôt que d'interpréter les coordonnées dans un autre repère.
    if (prjKml && normaliserSysteme(prjKml.systeme) !== normaliserSysteme(pdb.systeme)) {
      setPrjKml(null);
      return setErreurKml(t("planche.kml.erreur.prj-perime", { nom: prjKml.nom }));
    }
    try {
      await archiverFichierReference(lu.fichier, lu.format);
      if (prjKml) await archiverFichierReference(prjKml.fichier, "prj");
    } catch (e) {
      return setErreurKml(t(`planche.references.erreur.archive-${e instanceof ErreurFichierReference ? e.code : "serveur"}`));
    }
    let projetes: Awaited<ReturnType<typeof projeterVersSysteme>>;
    try {
      projetes = await projeterVersSysteme(pdb.systeme, prjKml?.wkt ?? null, points);
    } catch (e) {
      return setErreurKml(t(`planche.kml.erreur.${e instanceof ErreurProjection ? e.code : "serveur"}` as CleMessage, { systeme: pdb.systeme }));
    }
    let r: ReturnType<typeof poserKml> | null = null;
    try {
      r = poserKml(histRef.current.present.modele, lu.lecture, projetes.points, pdb);
    } catch (e) {
      return setErreurKml(t("planche.kml.erreur", { motif: e instanceof Error ? e.message : String(e) }));
    }
    const fait = r;
    const note = t("planche.kml.note.importe", { polygones: String(fait.polygones), lignes: String(fait.lignes), points: String(fait.points), source: t(`planche.kml.source.${projetes.source}`), ignores: fait.ignores > 0 ? t("planche.kml.note.ignores", { nombre: String(fait.ignores) }) : "" });
    operer(t("planche.kml.nom"), () => ({ modele: fait.modele, selection: fait.groupes, message: note }));
    setErreurKml(null);
    setNoteKml(note);
  };
  const executerKml = (id: IdCommandeKml) => {
    setPanneau("import-kml");
    if (id === "import-kml") return luKml ? undefined : importKmlRef.current?.click();
    if (!disponibiliteCommandeKml(id).disponible) return;
    if (id === "definition-systeme") return importPrjKmlRef.current?.click();
    void importerKml();
  };
  const resumeKml = useMemo((): ResumeKml | null => {
    if (!luKml) return null;
    const compte = (g: string) => luKml.lecture.elements.filter((e) => e.genre === g).length;
    return { nom: luKml.nom, polygones: compte("polygone"), lignes: compte("ligne"), points: compte("point"), omis: luKml.lecture.omis.map((o) => t(`planche.kml.omis.${o}` as CleMessage)) };
  }, [luKml]);
  // Redressement d'une photo sur quatre points (cas 4, lot C4, étape 7c) : coins pointés dans le panneau, homographie
  // vers le rectangle saisi, photo rééchantillonnée et posée en fond dans un plan vertical, en un pas.
  const [photoRedr, setPhotoRedr] = useState<{ readonly nom: string; readonly image: string; readonly largeur: number; readonly hauteur: number; readonly largeurOriginal: number; readonly hauteurOriginal: number; readonly fichier: File } | null>(null);
  const [pointsRedr, setPointsRedr] = useState<readonly PixelFond[]>([]);
  const [saisieRedr, setSaisieRedr] = useState<SaisieRedressement>({ largeur: "", hauteur: "", x: "0", y: "0", altitude: "0", azimut: "0", controles: [] });
  const [erreurRedr, setErreurRedr] = useState<string | null>(null);
  const [noteRedr, setNoteRedr] = useState<string | null>(null);
  const importRedrRef = useRef<HTMLInputElement | null>(null);
  const dimensionsRedr = (() => {
    const l = lireNombreSaisi(saisieRedr.largeur);
    const h = lireNombreSaisi(saisieRedr.hauteur);
    return l !== null && h !== null && l > 0 && h > 0 ? { largeur: l, hauteur: h } : null;
  })();
  const disponibiliteCommandeRedr = (id: IdCommandeRedressement) => disponibiliteRedressement(id, { photo: photoRedr !== null, points: pointsRedr.length, dimensions: dimensionsRedr !== null, lecture: readOnly });
  const homographieRedr = useMemo(() => (dimensionsRedr && pointsRedr.length >= 4 ? homographie(pointsRedr.slice(0, 4), rectangleReference(dimensionsRedr.largeur, dimensionsRedr.hauteur)) : null), [pointsRedr, dimensionsRedr?.largeur, dimensionsRedr?.hauteur]);
  const controlesRedr = pointsRedr.slice(4).flatMap((pixel, i) => {
    const c = saisieRedr.controles[i];
    const s = c ? lireNombreSaisi(c.s) : null;
    const tt = c ? lireNombreSaisi(c.t) : null;
    return s !== null && tt !== null ? [{ id: "EFGHIJKL"[i]!, pixel, cible: { x: s, y: tt } }] : [];
  });
  const residusRedr = homographieRedr && dimensionsRedr ? residusRedressement(homographieRedr, controlesRedr, dimensionsRedr.largeur, dimensionsRedr.hauteur) : null;
  const metres = (v: number) => v.toLocaleString(LOCALE, { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  const resumeResidusRedr: ResumeResidus | null = residusRedr
    ? {
        moyen: residusRedr.moyen === null ? null : t("planche.redressement.residus.moyen", { moyen: metres(residusRedr.moyen), seuil: metres(residusRedr.seuil) }),
        points: residusRedr.points.map((d, i) => (d === null ? t("planche.redressement.residus.fuite", { id: controlesRedr[i]!.id }) : t("planche.redressement.residus.point", { id: controlesRedr[i]!.id, ecart: metres(d) }))),
        nonPlane: residusRedr.nonPlane,
      }
    : null;
  const lirePhotoRedr = async (f: File) => {
    setPanneau("redressement");
    setErreurRedr(null);
    setNoteRedr(null);
    try {
      const r = await reduireFond(f, 2048);
      setPhotoRedr({ nom: f.name, ...r, fichier: f });
      setPointsRedr([]);
      setSaisieRedr((s) => ({ ...s, controles: [] }));
    } catch {
      setPhotoRedr(null);
      setErreurRedr(t("planche.redressement.erreur.image"));
    }
  };
  const poserRedressee = async () => {
    const photo = photoRedr;
    const dims = dimensionsRedr;
    if (!photo || !dims || readOnly) return;
    const h = homographieRedr;
    if (!h) return setErreurRedr(t("planche.redressement.erreur.degenere"));
    const x = lireNombreSaisi(saisieRedr.x), y = lireNombreSaisi(saisieRedr.y), z = lireNombreSaisi(saisieRedr.altitude), az = lireNombreSaisi(saisieRedr.azimut);
    if (x === null || y === null || z === null || az === null) return setErreurRedr(t("planche.redressement.erreur.saisie"));
    // La pose vise la Planche ouverte au départ : si une autre est ouverte pendant le décodage ou l'archivage, rien n'est posé.
    const planche = indexRef.current.courante;
    // Rééchantillonnage dans le navigateur (canvas), le calcul restant dans le modèle.
    let image: string;
    let cadre: ReturnType<typeof cadreRedresse>;
    try {
      const el = new Image();
      await new Promise<void>((ok, ko) => {
        el.onload = () => ok();
        el.onerror = () => ko(new Error("image"));
        el.src = photo.image;
      });
      const c = document.createElement("canvas");
      c.width = photo.largeur;
      c.height = photo.hauteur;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(el, 0, 0);
      const src = ctx.getImageData(0, 0, photo.largeur, photo.hauteur).data;
      cadre = cadreRedresse(h, photo.largeur, photo.hauteur, dims.largeur, dims.hauteur, 2048);
      const px = redresserPixels(src, photo.largeur, photo.hauteur, h, cadre);
      if (!px) return setErreurRedr(t("planche.redressement.erreur.degenere"));
      const sortie = document.createElement("canvas");
      sortie.width = cadre.largeurPx;
      sortie.height = cadre.hauteurPx;
      sortie.getContext("2d")!.putImageData(new ImageData(px as Uint8ClampedArray<ArrayBuffer>, cadre.largeurPx, cadre.hauteurPx), 0, 0);
      image = sortie.toDataURL("image/png");
      if (image.length > IMAGE_FOND_MAX) image = sortie.toDataURL("image/jpeg", 0.85);
    } catch {
      return setErreurRedr(t("planche.redressement.erreur.image"));
    }
    // La photo d'origine est archivée telle quelle en base avant la pose (D-GD-29).
    let original: OriginalFond;
    try {
      original = { ...(await archiverOriginalFond(photo.fichier)), largeurPx: photo.largeurOriginal, hauteurPx: photo.hauteurOriginal };
    } catch (e) {
      return setErreurRedr(t(`planche.fonds.erreur.archive-${e instanceof ErreurArchiveFond ? e.code : "serveur"}`));
    }
    if (indexRef.current.courante !== planche) return;
    const f = photo.largeurOriginal / photo.largeur;
    const vertical: VerticalFond = {
      x,
      y,
      azimut: (az * Math.PI) / 180,
      redressement: { points: pointsRedr.slice(0, 4).map((p) => ({ u: p.u * f, v: p.v * f })), largeur: dims.largeur, hauteur: dims.hauteur, controles: controlesRedr.length, residu: residusRedr?.moyen ?? null },
    };
    const note = t("planche.redressement.note", { largeur: dims.largeur.toLocaleString(LOCALE), hauteur: dims.hauteur.toLocaleString(LOCALE), px: String(cadre.largeurPx) });
    let refus: string | null = null;
    operer(t("planche.redressement.nom"), (m) => {
      const r = importerFond(m, { nom: photo.nom, image, largeurPx: cadre.largeurPx, hauteurPx: cadre.hauteurPx, altitude: z, original, pose: { echelle: cadre.echelle, rotation: 0, x: cadre.sMin, y: cadre.tMax }, vertical });
      if (!r.ok) {
        refus = r.erreur;
        return null;
      }
      return { modele: r.modele, message: note };
    });
    if (refus) return setErreurRedr(t(`planche.fonds.erreur.${refus}` as CleMessage));
    setErreurRedr(null);
    setNoteRedr(note);
  };
  // Plan de vol de la présentation 3D (cas 4, lot C2, volet P, étape 1 ; maquettes c2-p1a et c2-p1b, accord du
  // 29.11.2026). Le brouillon vit ici ; seul « Accepter » l'écrit dans la Planche (un pas d'annulation).
  const [brouillonVol, setBrouillonVol] = useState<PropositionPlanDeVol | null>(null);
  const [entreeVol, setEntreeVol] = useState("");
  const [courantVol, setCourantVol] = useState<number | null>(null);
  const [vignettesVol, setVignettesVol] = useState<readonly string[]>([]);
  const [lectureVol, setLectureVol] = useState<{ readonly pause: boolean } | null>(null);
  const [progressionVol, setProgressionVol] = useState<number | null>(null);
  const viseeVolRef = useRef(0);
  const pauseVolRef = useRef(false);
  const cameraTravailVolRef = useRef<ReturnType<VuePlanche["etatCamera"]> | null>(null);
  const planVol = brouillonVol?.plan ?? null;
  const accepteVol = planDeVolDe(hist.present.modele);
  const proposerVol = (cle: string) => {
    const [mur, baie] = cle.split("|");
    return proposerPlanDeVol(histRef.current.present.modele, mur && baie ? { entree: { mur, baie } } : {});
  };
  const initialiserVol = (): PropositionPlanDeVol => {
    const m = histRef.current.present.modele;
    const accepte = planDeVolDe(m);
    const premiere = accepte?.plans.find((p) => p.nature === "entree")?.entree;
    const cle = premiere ? `${premiere.mur}|${premiere.baie}` : entreeVol;
    const proposition = proposerVol(cle);
    const b = accepte ? { plan: accepte, sautes: proposition.sautes.filter((s) => !(s.nature === "entree" && premiere)) } : proposition;
    setEntreeVol(cle);
    setBrouillonVol(b);
    setCourantVol(null);
    return b;
  };
  const libellesVol = useMemo(() => {
    if (!planVol) return [];
    const m = hist.present.modele;
    const a = m.annotations;
    const portes = portesDuModele(m);
    const deux = (x: number) => x.toLocaleString(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const plages = plagesDuPlan(planVol);
    return planVol.plans.map((p, i) => {
      const plage = `${deux(plages[i]!.debut)}–${deux(plages[i]!.fin)}`;
      if (p.nature === "local") {
        const l = p.ref ? a?.locaux?.[p.ref] : undefined;
        if (!l) return { titre: t("planche.vol.titre.local-absent"), detail: t("planche.vol.detail.absent"), plage };
        const me = mesurerLocalVol(m, l);
        const surface = me.surface === null ? t("planche.vol.detail.non-evaluee") : t("planche.vol.detail.surface", { n: me.surface.toLocaleString(LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) });
        return { titre: l.nom, detail: t("planche.vol.detail.local", { niveau: me.niveau?.nom ?? t("planche.vol.detail.sans-niveau"), numero: l.numero, surface }), plage };
      }
      if (p.nature === "niveau") {
        const n = p.ref ? a?.niveaux?.[p.ref] : undefined;
        return n ? { titre: t("planche.vol.titre.niveau", { niveau: n.nom }), detail: t("planche.vol.detail.niveau"), plage } : { titre: t("planche.vol.titre.niveau-absent"), detail: t("planche.vol.detail.absent"), plage };
      }
      if (p.nature === "entree") {
        const porte = portes.find((x) => x.mur.id === p.entree?.mur && x.baie.id === p.entree?.baie);
        return { titre: t("planche.vol.titre.entree"), detail: porte ? t("planche.vol.detail.entree", { largeur: deux(porte.baie.largeur) }) : t("planche.vol.detail.absent"), plage };
      }
      return { titre: t(`planche.vol.titre.${p.nature}`), detail: t(`planche.vol.detail.${p.nature}`), plage };
    });
  }, [planVol, hist.present.modele]);
  const portesVol = useMemo(() => {
    if (panneau !== "plan-de-vol") return null;
    const portes = portesDuModele(hist.present.modele);
    if (portes.length < 2) return null;
    return portes.map((p, i) => ({ cle: `${p.mur.id}|${p.baie.id}`, libelle: t("planche.vol.entree.porte", { n: String(i + 1), largeur: p.baie.largeur.toLocaleString(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }) }));
  }, [panneau, hist.present.modele]);
  const sautesVol = useMemo(() => {
    if (!brouillonVol) return "";
    if (brouillonVol.sautes.length === 0) return t("planche.vol.sautes.aucun");
    const locaux = hist.present.modele.annotations?.locaux ?? {};
    const liste = brouillonVol.sautes.map((s) => {
      const l = s.ref ? locaux[s.ref] : undefined;
      return t(`planche.vol.saute.${s.motif}`, { nom: l?.nom ?? "", numero: l?.numero ?? "" });
    });
    return t("planche.vol.sautes", { liste: liste.join(" ; ") });
  }, [brouillonVol, hist.present.modele]);
  const accepteEgalVol = accepteVol !== null && planVol !== null && JSON.stringify(accepteVol) === JSON.stringify(planVol);
  const disponibiliteCommandeVol = (id: IdCommandePlanDeVol) =>
    disponibilitePlanDeVol(id, { plans: planVol ? planVol.plans.length : accepteVol ? accepteVol.plans.length : boiteDuDessin(hist.present.modele) ? 1 : 0, lecture: readOnly });
  const arreterLectureVol = useCallback(() => {
    setLectureVol(null);
    setProgressionVol(null);
    const cam = cameraTravailVolRef.current;
    cameraTravailVolRef.current = null;
    if (cam) vueRef.current?.appliquerScene(cam);
    if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => undefined);
    setMessage(t("planche.vol.message.edition"));
  }, []);
  const lireVol = (b: PropositionPlanDeVol) => {
    const v = vueRef.current;
    if (!v || b.plan.plans.length === 0) return;
    if (!cameraTravailVolRef.current) cameraTravailVolRef.current = v.etatCamera();
    viseeVolRef.current = 0;
    pauseVolRef.current = false;
    setProgressionVol(0);
    setLectureVol({ pause: false });
    setMessage(t("planche.vol.message.lecture"));
  };
  const executerVol = (id: IdCommandePlanDeVol) => {
    setPanneau("plan-de-vol");
    const b = brouillonVol ?? initialiserVol();
    if (id === "plan-de-vol") {
      setMessage(t("planche.vol.message.edition"));
      return;
    }
    if (!disponibilitePlanDeVol(id, { plans: b.plan.plans.length, lecture: readOnly }).disponible) return;
    if (id === "recalculer-plan-de-vol") {
      if (lectureVol) arreterLectureVol();
      setBrouillonVol(proposerVol(entreeVol));
      setCourantVol(null);
      setMessage(t("planche.vol.message.recalcule"));
    } else if (id === "lire-plan-de-vol") lireVol(b);
    else if (id === "accepter-plan-de-vol") {
      const n = b.plan.plans.length;
      operer(t("planche.vol.accepter-plan-de-vol"), (m) => ({ modele: accepterPlanDeVol(m, b.plan), message: t("planche.vol.message.accepte", { n: String(n) }) }));
    }
  };
  // Panneau fermé : le brouillon et l'aperçu s'arrêtent ; la vue de travail reprend sa caméra.
  useEffect(() => {
    if (panneau === "plan-de-vol") return;
    if (cameraTravailVolRef.current) arreterLectureVol();
    setBrouillonVol(null);
    setVignettesVol([]);
    setCourantVol(null);
  }, [panneau, arreterLectureVol]);
  // Trajectoire et stations dans la vue (édition seulement).
  useEffect(() => {
    const v = vueRef.current;
    if (!v) return;
    if (panneau !== "plan-de-vol" || !planVol || lectureVol || planVol.plans.length === 0) {
      v.poserPlanDeVol(null);
      return;
    }
    v.poserPlanDeVol({
      trajectoire: trajectoirePlanDeVol(planVol),
      stations: planVol.plans.map((p, i) => ({ position: p.position, cible: p.cible, courant: i === courantVol, titre: t("planche.vol.station", { n: String(i + 1), titre: libellesVol[i]?.titre ?? "" }) })),
      aide: t("planche.vol.station.aide"),
      surChoisir: (i) => setCourantVol(i),
      surGlisser: (i, genre, p) => {
        setBrouillonVol((b) => (b ? { ...b, plan: genre === "station" ? deplacerStation(b.plan, i, p) : viserStation(b.plan, i, p) } : b));
        setCourantVol(i);
      },
    });
  }, [panneau, planVol, lectureVol, courantVol, libellesVol]);
  // Vignettes du story-board : recalculées quand le brouillon change (hors lecture), après le rendu courant.
  useEffect(() => {
    if (panneau !== "plan-de-vol" || !planVol || lectureVol) return;
    const minuterie = window.setTimeout(() => {
      const v = vueRef.current;
      if (!v) return;
      setVignettesVol(v.vignettes(planVol.plans.map((p) => ({ position: p.position, cible: p.cible, champDeVision: planVol.champDeVision }))));
    }, 250);
    return () => window.clearTimeout(minuterie);
  }, [panneau, planVol, lectureVol]);
  // Aperçu : progression lissée vers la visée ; lecture automatique (4 s par unité de durée) sauf en pause ; molette,
  // doigt, flèches et boutons déplacent la visée ; Échap arrête.
  const enLectureVol = lectureVol !== null;
  useEffect(() => {
    if (!enLectureVol || !planVol) return;
    const v = vueRef.current;
    const hote = hoteRef.current;
    if (!v || !hote) return;
    const total = planVol.plans.reduce((s, p) => s + p.duree, 0) * 4;
    let courante = 0;
    let derniere = performance.now();
    let dernierPlan = -1;
    let id = 0;
    const pas = (maintenant: number) => {
      const dt = Math.min(0.1, (maintenant - derniere) / 1000);
      derniere = maintenant;
      if (!pauseVolRef.current) {
        viseeVolRef.current = Math.min(1, viseeVolRef.current + dt / Math.max(total, 1));
        if (viseeVolRef.current >= 1) {
          pauseVolRef.current = true;
          setLectureVol({ pause: true });
        }
      }
      const suivante = amortir(courante, viseeVolRef.current, dt);
      if (Math.abs(suivante - courante) > 1e-5 || dernierPlan < 0) {
        courante = suivante;
        const cam = cameraALaProgression(planVol, courante);
        if (cam) {
          v.appliquerScene({ position: cam.position, cible: cam.cible, champDeVision: planVol.champDeVision, projection: "perspective" });
          if (cam.plan !== dernierPlan) {
            dernierPlan = cam.plan;
            setCourantVol(cam.plan);
          }
        }
        setProgressionVol(courante);
      }
      id = requestAnimationFrame(pas);
    };
    id = requestAnimationFrame(pas);
    const viser = (t2: number) => {
      viseeVolRef.current = Math.min(1, Math.max(0, t2));
      pauseVolRef.current = true;
      setLectureVol({ pause: true });
    };
    const surMolette = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      viser(viseeVolRef.current + e.deltaY * 0.0004);
    };
    let doigt: number | null = null;
    const surAppui = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest("button, [data-planche-frise-vol], [data-planche-bandeau-vol]")) return;
      e.preventDefault();
      e.stopPropagation();
      doigt = e.clientY;
    };
    const surGlisse = (e: PointerEvent) => {
      if (doigt === null) return;
      e.preventDefault();
      e.stopPropagation();
      viser(viseeVolRef.current + (doigt - e.clientY) * 0.0015);
      doigt = e.clientY;
    };
    const surLache = () => void (doigt = null);
    const surTouche = (e: KeyboardEvent) => {
      const cle = e.key;
      if (cle === "Escape") arreterLectureVol();
      else if (cle === "ArrowRight" || cle === "ArrowDown" || cle === "PageDown") viser(progressionVoisine(planVol, viseeVolRef.current, 1));
      else if (cle === "ArrowLeft" || cle === "ArrowUp" || cle === "PageUp") viser(progressionVoisine(planVol, viseeVolRef.current, -1));
      else if (cle === " ") {
        pauseVolRef.current = !pauseVolRef.current;
        setLectureVol({ pause: pauseVolRef.current });
      } else if (cle === "f" || cle === "F") {
        void hote.closest<HTMLElement>(".planche-vue-cadre")?.requestFullscreen?.().catch(() => undefined);
      } else return;
      e.preventDefault();
      e.stopPropagation();
    };
    hote.addEventListener("wheel", surMolette, { capture: true, passive: false });
    hote.addEventListener("pointerdown", surAppui, true);
    // Planche détachée : clavier et glisser arrivent aussi dans la fenêtre qui l'héberge (rebranché au détachement).
    const fenetres = [window, ...(fenetreRef.current ? [fenetreRef.current] : [])];
    for (const w of fenetres) {
      w.addEventListener("pointermove", surGlisse, true);
      w.addEventListener("pointerup", surLache, true);
      w.addEventListener("keydown", surTouche, true);
    }
    return () => {
      cancelAnimationFrame(id);
      hote.removeEventListener("wheel", surMolette, true);
      hote.removeEventListener("pointerdown", surAppui, true);
      for (const w of fenetres) {
        w.removeEventListener("pointermove", surGlisse, true);
        w.removeEventListener("pointerup", surLache, true);
        w.removeEventListener("keydown", surTouche, true);
      }
    };
  }, [enLectureVol, planVol, arreterLectureVol, detache]);
  // Scène de présentation (cas 4, lot C2, volet P, étape 2) : préparée à la demande (Maj+M, G), jamais à l'ouverture ;
  // l'encodeur meshopt est chargé à la première préparation compressée. Le modèle change : la scène préparée tombe.
  const [scenePres, setScenePres] = useState<{ scene: ScenePresentation; tailles: { complete: number; allegee: number }; modele: unknown } | null>(null);
  const [compresserScene, setCompresserScene] = useState(true);
  const [calculScene, setCalculScene] = useState(false);
  const [erreurScene, setErreurScene] = useState<string | null>(null);
  const jetonSceneRef = useRef(0);
  const scenePresValide = scenePres && scenePres.modele === hist.present.modele ? scenePres : null;
  const disponibiliteCommandeScenePres = (id: IdCommandeScenePresentation) => disponibiliteScenePresentation(id, { vide: !boiteDuDessin(hist.present.modele), preparee: scenePresValide !== null && !calculScene });
  const preparerScene = async (compresser: boolean) => {
    const m = hist.present.modele;
    const jeton = ++jetonSceneRef.current;
    setCalculScene(true);
    setErreurScene(null);
    try {
      const scene = preparerScenePresentation(m, { nom: nomCourant || "Planche" });
      const taille = async (s: ScenePresentation["complete"]) => (compresser ? (await compresserSceneMeshopt(s)).byteLength : glbDeScene(s).byteLength);
      const tailles = { complete: await taille(scene.complete), allegee: await taille(scene.allegee) };
      if (jeton !== jetonSceneRef.current) return;
      setScenePres({ scene, tailles, modele: m });
      const r = scene.rapport;
      setMessage(t("planche.presentation.message.prete", { complete: r.trianglesComplete.toLocaleString(LOCALE), allegee: r.trianglesAllegee.toLocaleString(LOCALE) }));
    } catch (e) {
      if (jeton !== jetonSceneRef.current) return;
      setErreurScene(t("planche.presentation.message.erreur", { erreur: e instanceof Error ? e.message : String(e) }));
    } finally {
      if (jeton === jetonSceneRef.current) setCalculScene(false);
    }
  };
  const executerScenePres = (id: IdCommandeScenePresentation) => {
    setPanneau("scene-presentation");
    if (!disponibiliteCommandeScenePres(id).disponible) return;
    if (id === "scene-presentation") return void preparerScene(compresserScene);
    if (!scenePresValide) return;
    // Blender ne lit pas EXT_meshopt_compression : le .glb téléchargé est la version complète, non compressée.
    const fichier = `${nomFichierPlanche()}-presentation.glb`;
    telechargerFichier(new Blob([glbDeScene(scenePresValide.scene.complete) as Uint8Array<ArrayBuffer>], { type: "model/gltf-binary" }), fichier);
    setMessage(t("planche.presentation.message.telechargee", { fichier }));
  };
  // Lecteur de présentation (étape 3) : plein écran sur la scène préparée (préparée d'abord si besoin) ; la version à
  // charger est compressée à la demande ; Échap rend la Planche.
  const [lecteurPres, setLecteurPres] = useState<{ charger: (v: "complete" | "allegee") => Promise<Uint8Array>; version: "complete" | "allegee"; telephone: boolean; ambiance: AmbianceLecteur } | null>(null);
  const disponibiliteCommandeLecteur = () => disponibiliteLecteur({ vide: !boiteDuDessin(hist.present.modele), planAccepte: (planDeVolDe(hist.present.modele)?.plans.length ?? 0) > 0 });
  /** Soleil de la vue (date, heure et lieu de l'affichage) : direction vers le soleil ; `null` sans vue. */
  const soleilDeLaVue = (): { x: number; y: number; z: number } | null => {
    const o = vueRef.current?.lireOptions();
    if (!o) return null;
    const annee = Number.isFinite(o.annee) ? o.annee : new Date().getFullYear();
    const d = positionSoleil({ annee, ...dateDuRang(annee, o.jour), heure: o.heure, decalageMinutes: o.decalage ?? null, latitude: o.latitude, longitude: o.longitude ?? null, nord: o.nord }).direction;
    return d ? { x: d.x, y: d.y, z: d.z } : null;
  };
  const executerLecteur = () => {
    if (!disponibiliteCommandeLecteur().disponible) return;
    const scene = scenePresValide?.scene ?? preparerScenePresentation(hist.present.modele, { nom: nomCourant || "Planche" });
    const charger = (v: "complete" | "allegee") => compresserSceneMeshopt(v === "allegee" ? scene.allegee : scene.complete);
    const tactile = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
    const telephone = window.innerWidth < LARGEUR_TELEPHONE;
    const version = versionLecteur({ largeur: window.innerWidth, tactile });
    // Ambiance (étape 4) : interrupteurs de la Planche, soleil de la vue (date, heure et lieu de l'affichage), sons par plan.
    const r = reglagesPresentationDe(hist.present.modele);
    const soleilVue = soleilDeLaVue();
    const ambiance: AmbianceLecteur = {
      environnement: interrupteurAmbiance(r, "environnement"),
      halo: interrupteurAmbiance(r, "halo"),
      etalonnage: interrupteurAmbiance(r, "etalonnage"),
      etiquettes: interrupteurAmbiance(r, "etiquettes"),
      son: interrupteurAmbiance(r, "son"),
      soleil: soleilVue,
      sons: Object.fromEntries(Object.entries(r.sons ?? {}).map(([k, x]) => [k, x.donnees])),
    };
    setLecteurPres({ charger, version, telephone, ambiance });
    setMessage(t("planche.lecteur.message.ouvert", { n: String(scene.rapport.cameras), version: t(version === "complete" ? "planche.lecteur.version.complete" : "planche.lecteur.version.allegee") }));
    void document.documentElement.requestFullscreen?.().catch(() => undefined);
  };
  // Publier la présentation (étape 5, point 61) : copie figée (scènes compressées, ambiance, sons, soleil), lien réservé
  // aux organisations du propriétaire ou fichier .html hors ligne. Rien n'est écrit dans la Planche.
  const [sortiePub, setSortiePub] = useState<SortiePublication>("lien");
  const [nomPub, setNomPub] = useState<string | null>(null);
  const [echeancePub, setEcheancePub] = useState("");
  const [publiees, setPubliees] = useState<readonly PresentationPubliee[]>([]);
  const [organisationsPub, setOrganisationsPub] = useState<number | null>(null);
  const [choisiePub, setChoisiePub] = useState<string | null>(null);
  const [calculPub, setCalculPub] = useState(false);
  const [erreurPub, setErreurPub] = useState<string | null>(null);
  const [lecteurHorsLigne, setLecteurHorsLigne] = useState<{ script: string; feuille: string } | null>(null);
  const aujourdhuiPub = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" });
  const rafraichirPubliees = () =>
    listerPresentations()
      .then((r) => {
        setPubliees(r.presentations);
        setOrganisationsPub(r.organisations);
        setChoisiePub((c) => (c && r.presentations.some((p) => p.jeton === c && presentationActive(p, aujourdhuiPub)) ? c : (r.presentations.find((p) => presentationActive(p, aujourdhuiPub))?.jeton ?? null)));
      })
      .catch(() => {
        setPubliees([]);
        setOrganisationsPub(null);
      });
  const chargerLecteurHorsLigne = async () => {
    if (lecteurHorsLigne) return lecteurHorsLigne;
    const l = await lireLecteurHorsLigne();
    setLecteurHorsLigne(l);
    return l;
  };
  useEffect(() => {
    if (panneau !== "publication") return;
    void rafraichirPubliees();
    void chargerLecteurHorsLigne().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panneau]);
  const resumePub = useMemo(() => {
    if (panneau !== "publication") return null;
    const m = hist.present.modele;
    const r = reglagesPresentationDe(m);
    const ambiance = ambiancePubliee(r.ambiance);
    const proposition = proposerPlanDeVol(m);
    return { ...resumePublication({ plans: planDeVolDe(m)?.plans.length ?? 0, sautes: proposition.sautes.length, ambiance, sons: r.sons ?? {} }), sonsCoupes: !ambiance.son && Object.keys(r.sons ?? {}).length > 0, soleil: soleilDeLaVue() !== null };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panneau, hist.present.modele]);
  const scenePub = scenePresValide && scenePresValide.tailles ? { complete: scenePresValide.scene.rapport.trianglesComplete, allegee: scenePresValide.scene.rapport.trianglesAllegee, octets: scenePresValide.tailles.complete + scenePresValide.tailles.allegee } : null;
  const disponibiliteCommandePub = (id: IdCommandePublication) =>
    disponibilitePublication(id, { vide: !boiteDuDessin(hist.present.modele), planAccepte: (planDeVolDe(hist.present.modele)?.plans.length ?? 0) > 0, occupe: calculPub, choisie: choisiePub !== null && publiees.some((p) => p.jeton === choisiePub && presentationActive(p, aujourdhuiPub)) });
  /** Publication figée : les deux scènes compressées (meshopt), l'ambiance, les sons (si l'interrupteur Son est allumé), le soleil. */
  const construirePublication = async (): Promise<PublicationPresentation> => {
    const m = hist.present.modele;
    const scene = scenePresValide?.scene ?? preparerScenePresentation(m, { nom: nomCourant || "Planche" });
    const [complete, allegee] = await Promise.all([compresserSceneMeshopt(scene.complete), compresserSceneMeshopt(scene.allegee)]);
    const r = reglagesPresentationDe(m);
    const ambiance = ambiancePubliee(r.ambiance);
    return { format: FORMAT_PUBLICATION, nom: (nomPub ?? nomCourant).trim() || "Planche", scenes: { complete: versBase64(complete), allegee: versBase64(allegee) }, ambiance, sons: ambiance.son ? (r.sons ?? {}) : {}, soleil: ambiance.environnement ? soleilDeLaVue() : null };
  };
  const copierLienPub = (jeton: string) => {
    const adresse = adressePresentation(jeton, window.location.origin);
    void navigator.clipboard?.writeText(adresse).catch(() => undefined);
    return adresse;
  };
  const executerPub = (id: IdCommandePublication, jeton?: string) => {
    setPanneau("publication");
    if (id === "publier-presentation") return;
    const d = disponibiliteCommandePub(id);
    const cible = jeton ?? choisiePub;
    if (!d.disponible && !(jeton && id !== "envoyer-publication")) return;
    if (id === "copier-lien-presentation" && cible) {
      copierLienPub(cible);
      return setMessage(t("planche.publication.message.copie"));
    }
    if (id === "revoquer-presentation" && cible) {
      setCalculPub(true);
      void revoquerPresentation(cible)
        .then(() => {
          setMessage(t("planche.publication.message.revoquee"));
          return rafraichirPubliees();
        })
        .catch((e: unknown) => setErreurPub(t("planche.publication.erreur.autre", { code: e instanceof ErreurPresentation ? e.code : "?" })))
        .finally(() => setCalculPub(false));
      return;
    }
    if (id !== "envoyer-publication") return;
    setCalculPub(true);
    setErreurPub(null);
    void (async () => {
      try {
        const p = await construirePublication();
        if (sortiePub === "fichier") {
          const l = await chargerLecteurHorsLigne().catch(() => null);
          if (!l) return setErreurPub(t("planche.publication.erreur.lecteur"));
          // Même contrôle que le lecteur à l'ouverture : un fichier qu'il refuserait n'est pas livré.
          const motif = controlerPublication(p);
          if (motif) return setErreurPub(motif === "taille" ? t("planche.publication.erreur.trop_grand") : t("planche.publication.erreur.autre", { code: motif }));
          const fichier = `${nomFichierPlanche()}-presentation.html`;
          telechargerFichier(new Blob([htmlPresentationHorsLigne({ publication: p, script: l.script, feuille: l.feuille, langue: LANGUE_INTERFACE })], { type: "text/html" }), fichier);
          return setMessage(t("planche.publication.message.fichier", { fichier }));
        }
        const publiee = await publierPresentation(p, echeancePub || null);
        copierLienPub(publiee.jeton);
        setChoisiePub(publiee.jeton);
        setMessage(t("planche.publication.message.publiee"));
        await rafraichirPubliees();
      } catch (e) {
        const code = e instanceof ErreurPresentation ? e.code : "autre";
        setErreurPub(code === "connexion" || e instanceof ErreurPresentation && e.statut === 401 ? t("planche.publication.erreur.connexion") : code === "limite" || code === "trop_grand" || code === "reseau" ? t(`planche.publication.erreur.${code}`) : t("planche.publication.erreur.autre", { code }));
      } finally {
        setCalculPub(false);
      }
    })();
  };
  const tailleFichierPub = scenePub && lecteurHorsLigne && resumePub ? tailleHorsLigne({ scenes: { complete: "", allegee: "" }, sons: {} }, lecteurHorsLigne.script.length + lecteurHorsLigne.feuille.length) + Math.ceil(((scenePub.octets + (resumePub.sonsCoupes ? 0 : resumePub.octetsSons)) * 4) / 3) : null;
  // Ambiance et sons par plan (étape 4) : réglages de la Planche, un pas d'annulation chacun.
  const [refusSon, setRefusSon] = useState<string | null>(null);
  const plansAmbiance = useMemo(() => {
    if (panneau !== "scene-presentation") return [];
    const m = hist.present.modele;
    const locaux = m.annotations?.locaux ?? {};
    const niveaux = m.annotations?.niveaux ?? {};
    return (planDeVolDe(m)?.plans ?? []).map((p) => ({
      cle: cleDuPlan(p),
      titre:
        p.nature === "local"
          ? (p.ref && locaux[p.ref]?.nom) || t("planche.vol.titre.local-absent")
          : p.nature === "niveau"
            ? p.ref && niveaux[p.ref]
              ? t("planche.vol.titre.niveau", { niveau: niveaux[p.ref]!.nom })
              : t("planche.vol.titre.niveau-absent")
            : t(`planche.vol.titre.${p.nature}`),
    }));
  }, [panneau, hist.present.modele]);
  const deposerSonPlan = (cle: string, d: DepotSon) => {
    const type = typeSonDuNom(d.fichier.name);
    if (!type) return setRefusSon(t("planche.ambiance.refus.type"));
    const lecteurFichier = new FileReader();
    lecteurFichier.onload = () => {
      const brut = String(lecteurFichier.result ?? "");
      const son = { nom: d.fichier.name, type, donnees: `data:${type};base64,${brut.slice(brut.indexOf(",") + 1)}`, taille: d.fichier.size, origine: d.origine, ...(d.origine === "bibliotheque" ? { source: d.source.trim(), licence: d.licence.trim() } : {}) };
      const r = deposerSon(hist.present.modele, cle, son);
      if (!r.ok) return setRefusSon(t(`planche.ambiance.refus.${r.motif}`));
      setRefusSon(null);
      operer(t("planche.ambiance.operation.son"), (m) => {
        const x = deposerSon(m, cle, son);
        return { modele: x.ok ? x.modele : m, message: t("planche.ambiance.message.depose", { nom: son.nom }) };
      });
    };
    lecteurFichier.readAsDataURL(d.fichier);
  };
  const quitterLecteur = useCallback(() => {
    setLecteurPres(null);
    if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => undefined);
    setMessage(t("planche.lecteur.message.ferme"));
    requestAnimationFrame(() => hoteRef.current?.focus({ preventScroll: true }));
  }, []);
  const allerAuPlanVol = (i: number) => {
    if (!planVol) return;
    if (!lectureVol) return setCourantVol(i);
    viseeVolRef.current = instantsDesStations(planVol)[i] ?? 0;
    pauseVolRef.current = true;
    setLectureVol({ pause: true });
  };
  const sautVol = (sens: 1 | -1) => {
    if (!planVol) return;
    viseeVolRef.current = progressionVoisine(planVol, viseeVolRef.current, sens);
    pauseVolRef.current = true;
    setLectureVol({ pause: true });
  };
  const basculerPauseVol = () => {
    if (viseeVolRef.current >= 1 && pauseVolRef.current) viseeVolRef.current = 0;
    pauseVolRef.current = !pauseVolRef.current;
    setLectureVol({ pause: pauseVolRef.current });
  };
  // Visionneuse hors ligne (cas 4, lot C4, étape 7d) : un seul fichier HTML, consultable sans réseau ; la taille
  // affichée est celle du fichier que l'export écrirait maintenant.
  const [balisesVis, setBalisesVis] = useState(true);
  const [scenesExcluesVis, setScenesExcluesVis] = useState<ReadonlySet<string>>(() => new Set());
  const [noteVis, setNoteVis] = useState<string | null>(null);
  const scenesVis = useMemo(() => Object.values(hist.present.modele.annotations?.scenes ?? {}).map((s) => ({ id: s.id, nom: s.nom })), [hist.present.modele]);
  const optionsVis = (maintenant: Date) => ({ nom: nomCourant, balises: balisesVis, scenes: scenesVis.filter((s) => !scenesExcluesVis.has(s.id)).map((s) => s.id), maintenant });
  const trianglesVis = useMemo(() => (panneau === "visionneuse" ? trianglesVisionneuse(hist.present.modele) : 0), [panneau, hist.present.modele]);
  const resumeVis = useMemo(() => {
    if (panneau !== "visionneuse") return null;
    const m = hist.present.modele;
    const r = ecrireVisionneuse(m, optionsVis(new Date()));
    const mo = r.octets / 1e6;
    return {
      triangles: t("planche.visionneuse.triangles", { nombre: trianglesVis.toLocaleString(LOCALE) }),
      version: versionVisionneuse(new Date()),
      empreinte: empreinteAbregee(empreinteDeLaPlanche(m)),
      taille: t("planche.visionneuse.taille.valeur", { taille: mo >= 1 ? t("planche.visionneuse.taille.mo", { n: mo.toLocaleString(LOCALE, { maximumFractionDigits: 1 }) }) : t("planche.visionneuse.taille.ko", { n: Math.max(1, Math.round(r.octets / 1000)).toLocaleString(LOCALE) }) }),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panneau, hist.present.modele, balisesVis, scenesExcluesVis, nomCourant, trianglesVis]);
  // Disponibilité lue à chaque rendu (liste des commandes) : test rapide mémorisé par identité du modèle, sans triangulation.
  const nonVideVis = useMemo(() => maquetteVisionneuseNonVide(hist.present.modele), [hist.present.modele]);
  const disponibiliteCommandeVis = (id: IdCommandeVisionneuse) => disponibiliteVisionneuse(id, { nonVide: nonVideVis });
  const executerVis = (id: IdCommandeVisionneuse) => {
    setPanneau("visionneuse");
    if (id === "visionneuse" || !disponibiliteCommandeVis(id).disponible) return;
    setNoteVis(null);
    void (async () => {
      try {
        const maintenant = new Date();
        const r = ecrireVisionneuse(histRef.current.present.modele, optionsVis(maintenant));
        const jour = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit" }).format(maintenant);
        const fichier = new File([r.html], `${nomFichierPlanche()}-visionneuse-${jour}.html`, { type: "text/html" });
        const valeurs = { fichier: fichier.name, triangles: r.triangles.toLocaleString(LOCALE), vues: String(r.vues) };
        // Téléphone ou tablette : la feuille de partage ; ailleurs, le téléchargement (maquette validée).
        const tactile = (racineRef.current?.ownerDocument.defaultView ?? window).matchMedia("(pointer: coarse)").matches;
        if (tactile && typeof navigator.canShare === "function" && navigator.canShare({ files: [fichier] })) {
          try {
            await navigator.share({ files: [fichier], title: nomCourant });
            noterEmissionRef.current("HTML", fichier.name, "partage");
            setNoteVis(t("planche.visionneuse.note.partage", valeurs));
          } catch (e) {
            if (!(e instanceof DOMException && e.name === "AbortError")) throw e;
          }
          return;
        }
        telechargerFichier(fichier, fichier.name);
        noterEmissionRef.current("HTML", fichier.name, "emission");
        setNoteVis(t("planche.visionneuse.note", valeurs));
      } catch (e) {
        setNoteVis(e instanceof Error ? e.message : String(e));
      }
    })();
  };
  // Lot d'échange daté (cas 4, lot C4, étape 7e) : sorties produites ensemble, archive ZIP datée avec un rapport par
  // sortie et un manifeste d'empreintes ; jeux et lots notés au registre de la Planche. Une sortie impossible arrête tout.
  const [jeuLot, setJeuLot] = useState("");
  const [nomJeuLot, setNomJeuLot] = useState("");
  const [sortiesLot, setSortiesLot] = useState<ReadonlySet<SortieLot>>(() => new Set<SortieLot>(["ifc", "dxf", "pdf", "csv"]));
  const [destinataireLot, setDestinataireLot] = useState("");
  const [erreurLot, setErreurLot] = useState<string | null>(null);
  const [noteLot, setNoteLot] = useState<string | null>(null);
  const [emissionLot, setEmissionLot] = useState(false);
  const jeuxLot = registre.jeux ?? [];
  const choisirJeuLot = (id: string) => {
    setJeuLot(id);
    const j = jeuxLot.find((x) => x.id === id);
    if (j) {
      setNomJeuLot(j.nom);
      setSortiesLot(new Set(j.sorties));
    } else setNomJeuLot("");
  };
  const disponibiliteCommandeLot = (id: IdCommandeLot) => disponibiliteLot(id, { jeu: nomJeuLot.trim() !== "", sorties: sortiesLot.size, enCours: emissionLot });
  /** Nom d'une sortie DXF : la feuille, sans accents ni espaces, en minuscules (« Étage » → « etage.dxf »). */
  const suffixeFeuille = (f: Feuille) => `${(f.nom || f.numero).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || f.numero}.dxf`;
  const ordreSorties: readonly SortieLot[] = ["ifc", "dxf", "pdf", "csv", "png"];
  // Chaque sortie DXF porte sa feuille : la retrouver par son nom confondrait « rez » et « haut-rez » (revue de #533).
  const nomsSortiesLot = (): { sortie: SortieLot; nom: string; feuille?: Feuille }[] =>
    ordreSorties.filter((x) => sortiesLot.has(x)).flatMap((x): { sortie: SortieLot; nom: string; feuille?: Feuille }[] => {
      const jeu = nomJeuLot || t("planche.lot.jeu");
      if (x === "ifc") return [{ sortie: x, nom: nomSortie(nomCourant, jeu, "modele.ifc") }];
      if (x === "dxf") return feuillesListe.map((f) => ({ sortie: x, nom: nomSortie(nomCourant, jeu, suffixeFeuille(f)), feuille: f }));
      if (x === "pdf") return [{ sortie: x, nom: nomSortie(nomCourant, jeu, "feuilles.pdf") }];
      if (x === "csv") return [{ sortie: x, nom: nomSortie(nomCourant, jeu, "debit.csv") }];
      return [{ sortie: x, nom: nomSortie(nomCourant, jeu, "vue.png") }];
    });
  const optionsLot = (date: Date) => ({ jeu: nomJeuLot, planche: nomCourant, empreinteModele: empreinteModele(hist.present.modele), destinataire: destinataireLot, date });
  const apercuLot = useMemo(() => (panneau === "lot-echange" ? { texte: apercuManifeste(nomsSortiesLot().map((x) => ({ nom: x.nom, empreinte: null })), optionsLot(new Date())), archive: nomArchive(nomCourant, nomJeuLot || t("planche.lot.jeu"), new Date()) } : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [panneau, hist.present.modele, nomJeuLot, sortiesLot, destinataireLot, nomCourant, feuillesListe.length]);
  const detailsLot: Partial<Record<SortieLot, string>> = {
    ifc: t("planche.lot.detail.ifc", { schema: schemaIfc, georef: t(georefIfc && georefIfcTexte.possible ? "planche.lot.detail.georef" : "planche.lot.detail.sans-georef") }),
    dxf: feuillesListe.length ? t("planche.lot.detail.feuilles", { noms: feuillesListe.map((f) => f.nom || f.numero).join(", ") }) : t("planche.lot.detail.aucune-feuille"),
    pdf: feuillesListe.length ? t("planche.lot.detail.pages", { nombre: String(feuillesListe.length) }) : t("planche.lot.detail.aucune-feuille"),
  };
  const registreLot = (registre.lots ?? []).map((l) => {
    const d = dateSuisse(new Date(l.date));
    return { id: l.id, date: `${d.jour} ${d.heure}`, jeu: l.jeu, destinataire: l.destinataire ?? t("planche.lot.registre.non-renseigne"), manifeste: empreinteLot(l.manifeste) };
  });
  const emettreLot = async () => {
    const m = histRef.current.present.modele;
    const date = new Date();
    const fichiers: FichierLot[] = [];
    const texte = (x: string) => new TextEncoder().encode(x);
    const refuser = (motif: string) => {
      setNoteLot(null);
      setErreurLot(motif);
    };
    // DXF et PDF exigent des feuilles : une sortie cochée sans feuille arrête l'émission.
    for (const s of ["dxf", "pdf"] as const) if (sortiesLot.has(s) && feuillesListe.length === 0) return refuser(t("planche.lot.erreur.feuilles", { sortie: t(`planche.lot.sortie.${s}`) }));
    for (const x of nomsSortiesLot()) {
      if (x.sortie === "ifc") {
        const bloquant = controlerIfc().find((c) => c.niveau === "bloquant");
        if (bloquant) return refuser(t("planche.lot.erreur.ifc", { motif: t(`planche.ifc.controle.${bloquant.cle}` as CleMessage, { nombre: String(bloquant.nombre ?? 0), noms: bloquant.noms ?? "" }) }));
        const ifc = exporterIfcStructure(m, { schema: schemaIfc, georef: georefIfc && georefIfcTexte.possible, nom: nomCourant || "planche", maintenant: date, reference: referenceIfc });
        if (!relireIfcStructure(ifc, schemaIfc, ifc.contenu).identique) return refuser(t("planche.lot.erreur.ifc-relecture"));
        fichiers.push({ sortie: "ifc", nom: x.nom, donnees: texte(ifc.contenu), details: `${schemaIfc}, ${ifc.georef ? "géoréférencé" : "non géoréférencé"}, ${ifc.objets} objets` });
      } else if (x.sortie === "dxf") {
        const f = x.feuille;
        if (!f) continue;
        fichiers.push({ sortie: "dxf", nom: x.nom, donnees: texte(dxfFeuille(composerFeuille(m, f, libellesFeuille()))), details: `feuille ${f.numero} « ${f.nom} », DXF R2000 en millimètres papier` });
      } else if (x.sortie === "pdf") {
        const pages = feuillesListe.map((f) => composerFeuille(m, f, libellesFeuille()));
        const denses = hachuresTropDenses(pages);
        if (denses) return refuser(t("planche.lot.erreur.densite", { familles: String(denses) }));
        const octets = pdfFeuilles(pages, x.nom.replace(/\.pdf$/, ""));
        if (relirePdf(octets)?.pages.length !== pages.length) return refuser(t("planche.feuilles.erreur.pdf"));
        fichiers.push({ sortie: "pdf", nom: x.nom, donnees: octets, details: `${pages.length} feuilles` });
      } else if (x.sortie === "csv") {
        const lignes = listeDebit(m, { portee: "tout" });
        if (!lignes.length) return refuser(t("planche.lot.erreur.debit"));
        fichiers.push({ sortie: "csv", nom: x.nom, donnees: texte(csvDebit(lignes)), details: `${lignes.length} lignes de débit` });
      } else {
        const blob = await vueRef.current?.capture();
        if (!blob) return refuser(t("planche.lot.erreur.png"));
        fichiers.push({ sortie: "png", nom: x.nom, donnees: new Uint8Array(await blob.arrayBuffer()), details: "image de la vue courante" });
      }
    }
    const r = ecrireLot(fichiers, optionsLot(date));
    if (!r.ok) return refuser(t(`planche.lot.erreur.${r.erreur}`));
    telechargerFichier(new Blob([r.lot.octets as BlobPart], { type: "application/zip" }), r.lot.archive);
    const idJeu = jeuLot || idVersion("j");
    let reg = enregistrerJeu(registreRef.current, { id: idJeu, nom: nomJeuLot, sorties: [...sortiesLot] });
    reg = noterLot(reg, { id: idVersion("l"), date: date.toISOString(), jeu: nomJeuLot, destinataire: destinataireLot || null, archive: r.lot.archive, manifeste: r.lot.empreinteManifeste, fichiers: r.lot.fichiers });
    poserRegistre(reg);
    noterEmissionRef.current("ZIP", r.lot.archive, "emission");
    setJeuLot(reg.jeux?.find((j) => j.nom === nomJeuLot.replace(/\s+/g, " ").trim())?.id ?? idJeu);
    setErreurLot(null);
    setNoteLot(t("planche.lot.note", { jeu: nomJeuLot.trim(), archive: r.lot.archive, fichiers: String(r.lot.fichiers), manifeste: empreinteLot(r.lot.empreinteManifeste) }));
  };
  const executerLot = (id: IdCommandeLot) => {
    setPanneau("lot-echange");
    if (id === "lot-echange" || !disponibiliteCommandeLot(id).disponible) return;
    setEmissionLot(true);
    void emettreLot()
      .catch((e: unknown) => setErreurLot(e instanceof Error ? e.message : String(e)))
      .finally(() => setEmissionLot(false));
  };
  // Nuage de points (cas 4, lot C4, étape 7f) : relevé posé en référence verrouillée (fichier archivé tel quel, relu à
  // l'ouverture). Tranche, boîte de découpe et points choisis sont des réglages de la vue : ils ne vont pas au dessin.
  const nuagesListe = referencesListe.filter(estNuage);
  const nuageCourant = (referenceChoisie && estNuage(referenceChoisie) ? referenceChoisie : nuagesListe[nuagesListe.length - 1]) ?? null;
  const luNuage = nuageCourant ? fichiersNuages[nuageCourant.fichier.empreinte] : undefined;
  const [altitudeNuage, setAltitudeNuage] = useState("1100");
  const [epaisseurNuage, setEpaisseurNuage] = useState("40");
  const [boitesNuages, setBoitesNuages] = useState<Readonly<Record<string, BoiteNuage>>>({});
  const [accrocherNuage, setAccrocherNuage] = useState(true);
  const [choisisNuage, setChoisisNuage] = useState<readonly Vec3[]>([]);
  const [resultatNuage, setResultatNuage] = useState<string | null>(null);
  const [erreurNuage, setErreurNuage] = useState<string | null>(null);
  const liaisonTelemetreRef = useRef<LiaisonTelemetre | null>(null);
  const [etatTelemetre, setEtatTelemetre] = useState<EtatTelemetre>(ETAT_TELEMETRE_INITIAL);
  // Profil en usage (reconnu à la connexion, appris ou saisi ensuite) : lu par chaque trame reçue.
  const profilTelemetreRef = useRef<ProfilTelemetre | null>(null);
  const numeroTrameRef = useRef(0);
  const [messageTelemetre, setMessageTelemetre] = useState<string | null>(null);
  // Une association peut aboutir après la fermeture de la Planche (revue de #556) : la liaison est alors coupée aussitôt.
  const plancheMonteeRef = useRef(true);
  useEffect(() => {
    plancheMonteeRef.current = true;
    return () => {
      plancheMonteeRef.current = false;
      liaisonTelemetreRef.current?.deconnecter();
      liaisonTelemetreRef.current = null;
    };
  }, []);
  // Les points choisis et le plan ajusté appartiennent à un nuage dans une pose : changer de nuage, d'échelle ou de
  // placement les retire (revue de #536) ; la tranche (altitude, épaisseur) les garde.
  const contexteNuage = nuageCourant ? `${nuageCourant.id}|${nuageCourant.echelle}|${JSON.stringify(nuageCourant.placement)}` : null;
  useEffect(() => {
    setChoisisNuage([]);
    setResultatNuage(null);
  }, [contexteNuage]);
  const millimetres = (v: string): number | null => {
    const n = Number(v.replace(/[\s\u00a0\u202f']/g, "").replace(",", "."));
    return Number.isFinite(n) ? n / 1000 : null;
  };
  // Relecture des nuages absents : une fois par empreinte.
  const nuagesEnLecture = useRef(new Set<string>());
  useEffect(() => {
    for (const r of nuagesListe) {
      const cle = r.fichier.empreinte;
      if (fichiersNuages[cle] !== undefined || nuagesEnLecture.current.has(cle)) continue;
      nuagesEnLecture.current.add(cle);
      void (async () => {
        let etat: NuagePointsLu | "introuvable";
        try {
          etat = lireNuagePoints(`releve.${r.format}`, new Uint8Array(await lireFichierReference(r.fichier.id)));
        } catch {
          etat = "introuvable";
        }
        nuagesEnLecture.current.delete(cle);
        setFichiersNuages((a) => ({ ...a, [cle]: etat }));
      })();
    }
  });
  const mondeNuage = useMemo(() => (nuageCourant && luNuage && typeof luNuage === "object" ? nuageDansProjet(luNuage, nuageCourant.echelle, nuageCourant.placement) : null), [luNuage, nuageCourant?.echelle, nuageCourant?.placement]);
  const empriseDuNuage = useMemo(() => (mondeNuage ? empriseNuage(mondeNuage) : null), [mondeNuage]);
  const boiteNuage = nuageCourant ? (boitesNuages[nuageCourant.id] ?? empriseDuNuage?.boite ?? null) : null;
  const altitudeM = millimetres(altitudeNuage);
  const epaisseurM = millimetres(epaisseurNuage);
  const trancheCourante = useMemo(() => (mondeNuage && altitudeM !== null && epaisseurM !== null && epaisseurM > 0 ? trancheNuage(mondeNuage, altitudeM, epaisseurM, boiteNuage) : new Float32Array(0)), [mondeNuage, altitudeM, epaisseurM, boiteNuage]);
  const nuageVisible = !!nuageCourant?.visible && !!mondeNuage;
  pointsMesuresRef.current = nuageVisible && accrocherNuage && trancheCourante.length >= 3 ? trancheCourante : null;
  boiteNuageRef.current = (b) => {
    if (!nuageCourant) return;
    setBoitesNuages((a) => ({ ...a, [nuageCourant.id]: b }));
    setResultatNuage(null);
  };
  // Choix d'un point mesuré : outil Sélection, panneau ouvert ; le point le plus proche du rayon, dans la tolérance.
  choisirPointNuageRef.current = (ev) => {
    if (ev.genre !== "clic" || panneauRef.current !== "nuage" || outilRef.current !== "selection" || trancheCourante.length < 3) return false;
    let meilleur: { p: Vec3; d: number } | null = null;
    const o = ev.rayon.origine;
    const u = ev.rayon.direction;
    const lu = Math.hypot(u.x, u.y, u.z) || 1;
    for (let i = 0; i + 2 < trancheCourante.length; i += 3) {
      const p = { x: trancheCourante[i]!, y: trancheCourante[i + 1]!, z: trancheCourante[i + 2]! };
      const w = { x: p.x - o.x, y: p.y - o.y, z: p.z - o.z };
      const t0 = (w.x * u.x + w.y * u.y + w.z * u.z) / lu;
      if (t0 < 0) continue;
      const d = Math.sqrt(Math.max(0, w.x * w.x + w.y * w.y + w.z * w.z - t0 * t0));
      if (d <= ev.tolerance && (!meilleur || d < meilleur.d)) meilleur = { p, d };
    }
    if (!meilleur) return false;
    const m = meilleur.p;
    setChoisisNuage((a) => (a.some((q) => q.x === m.x && q.y === m.y && q.z === m.z) ? a.filter((q) => q.x !== m.x || q.y !== m.y || q.z !== m.z) : [...a, m]));
    setResultatNuage(null);
    setErreurNuage(null);
    return true;
  };
  // Vue : nuage, tranche, points choisis ; boîte et poignées panneau ouvert.
  useEffect(() => {
    const v = vueRef.current;
    if (!v) return;
    if (!nuageVisible || !mondeNuage || !boiteNuage || altitudeM === null || !nuageCourant) return v.poserNuage(null);
    v.poserNuage({ cle: `${nuageCourant.fichier.empreinte}|${nuageCourant.echelle}|${JSON.stringify(nuageCourant.placement)}`, points: mondeNuage, tranche: trancheCourante, choisis: choisisNuage, altitude: altitudeM, boite: boiteNuage, poignees: panneau === "nuage" });
  }, [nuageVisible, mondeNuage, trancheCourante, choisisNuage, altitudeM, boiteNuage, panneau, nuageCourant]);
  const chargerNuage = async (f: File, mode: "charger" | "recharger") => {
    setErreurNuage(null);
    setErreurReference(null);
    const planche = indexRef.current.courante;
    const refuser = (texte: string) => {
      setErreurNuage(texte);
      setErreurReference(texte);
    };
    let lu: NuagePointsLu;
    try {
      lu = lireNuagePoints(f.name, new Uint8Array(await f.arrayBuffer()));
    } catch (e) {
      return refuser(t(`planche.nuage.erreur.${e instanceof ErreurNuagePoints ? e.code : "illisible"}` as CleMessage));
    }
    const format = lu.format;
    setNoteReference(t("planche.references.note.archivage"));
    let fichier: Awaited<ReturnType<typeof archiverFichierReference>>;
    try {
      fichier = await archiverFichierReference(f, format);
    } catch (e) {
      setNoteReference(null);
      return refuser(t(`planche.references.erreur.archive-${e instanceof ErreurFichierReference ? e.code : "serveur"}`));
    }
    if (indexRef.current.courante !== planche) return;
    setFichiersNuages((a) => ({ ...a, [fichier.empreinte]: lu }));
    const echelle = ECHELLES_UNITE[uniteReference];
    const m = histRef.current.present.modele;
    const message = t("planche.nuage.note.pose", { nom: f.name, total: lu.nombre.toLocaleString(LOCALE), affiches: (lu.points.length / 3).toLocaleString(LOCALE) });
    setChoisisNuage([]);
    setResultatNuage(null);
    if (mode === "recharger" && referenceChoisie) {
      const r = rechargerReference(m, referenceChoisie.id, { nom: f.name, format, fichier, echelle, triangles: 0, date: dateDuJour(), nuage: { points: lu.nombre } });
      if (!r.ok) setErreurNuage(t(`planche.references.erreur.${r.erreur}`));
      return operationReference(r, t("planche.references.recharger-reference"), r.ok ? message : null);
    }
    const placement = placementNuageDefaut(lu, echelle);
    const r = ajouterReference(m, { nom: f.name, format, fichier, echelle, triangles: 0, date: dateDuJour(), placement, nuage: { points: lu.nombre } });
    if (!r.ok) setErreurNuage(t(`planche.references.erreur.${r.erreur}`));
    operationReference(r, t("planche.references.charger-reference"), r.ok ? message : null);
    if (r.ok) setReferenceChoisie(r.id);
    setPanneau("nuage");
    // Le relevé posé est montré vu de dessus, cadré à côté du panneau (comme la tranche de la maquette).
    const e = r.ok ? empriseNuage(nuageDansProjet(lu, echelle, placement)) : null;
    if (e) {
      requestAnimationFrame(() => {
        vueRef.current?.vueStandard("dessus");
        vueRef.current?.cadrer({ min: { x: e.boite.xmin, y: e.boite.ymin, z: e.zmin }, max: { x: e.boite.xmax, y: e.boite.ymax, z: e.zmax } }, margesVue(racineRef.current));
      });
    }
  };
  const disponibiliteCommandeNuage = (id: IdCommandeNuage) => disponibiliteNuage(id, { nuage: nuageCourant !== null, choisis: choisisNuage.length });
  // --- Bibliothèque d'éléments (écart 8 de l'audit des extensions, 28.11.2026) -------------------------------------------
  // Les éléments sont lus en base à chaque ouverture du panneau ; « Poser » remplit l'outil Mur ou Baie et le choisit.
  // L'élément reste nommé dans la barre de l'outil tant que ses valeurs n'ont pas été changées à la main.
  const [etatBibliotheque, setEtatBibliotheque] = useState<EtatBibliotheque>({ genre: "chargement" });
  const [elementPose, setElementPose] = useState<{ readonly outil: "mur" | "baie"; readonly nom: string; readonly version: number; readonly cle: string } | null>(null);
  const executerBibliotheque = () => {
    setPanneau("bibliotheque");
    setEtatBibliotheque({ genre: "chargement" });
    void lireBibliothequeElements().then((l) => setEtatBibliotheque(l === null ? { genre: "erreur" } : { genre: "lu", elements: l }));
  };
  // --- Réseaux électriques (famille F21, lot 0 ; point 42 du 29.11.2026) -------------------------------------------------
  // « Nomenclature électrique » (Maj+B, Maj+O) ouvre le panneau ; les circuits se créent, se renomment et se suppriment
  // en un pas chacun. Les appareils et les câbles arrivent aux lots 1 et 2 (onglets déjà présents, vides).
  const [reseauOnglet, setReseauOnglet] = useState<OngletReseaux>("circuits");
  const [reseauChoisi, setReseauChoisi] = useState<string | null>(null);
  const [reseauErreur, setReseauErreur] = useState<string | null>(null);
  const executerReseaux = () => {
    if (panneau === "reseaux-electriques") return setPanneau(null);
    setPanneau("reseaux-electriques");
    setReseauErreur(null);
    setMessage(t("planche.reseaux.statut", { nombre: String(Object.keys(hist.present.modele.annotations?.circuits ?? {}).length) }));
  };
  const nouveauCircuit = () => {
    const m = hist.present.modele;
    const r = creerCircuit(m, { nom: nomCircuitSuivant(m), tableau: "", cable: null });
    if (!r.ok) return setReseauErreur(t(`planche.reseaux.erreur.${r.erreur}`));
    setReseauErreur(null);
    setReseauChoisi(r.id);
    const note = t("planche.reseaux.cree", { nom: r.modele.annotations!.circuits![r.id]!.nom });
    operer(note, () => ({ modele: r.modele, message: note }));
  };
  const modifierCircuitUi = (id: string, v: SaisieCircuit): boolean => {
    const r = modifierCircuit(hist.present.modele, id, { nom: v.nom, tableau: v.tableau, cable: v.cable.trim() ? v.cable : null });
    if (!r.ok) {
      setReseauErreur(t(`planche.reseaux.erreur.${r.erreur}`));
      return false;
    }
    setReseauErreur(null);
    const nom = r.modele.annotations!.circuits![id]!.nom;
    operer(t("planche.reseaux.renommer"), () => ({ modele: r.modele, message: nom }));
    return true;
  };
  const supprimerCircuitUi = (id: string) => {
    const nom = hist.present.modele.annotations?.circuits?.[id]?.nom ?? id;
    const r = supprimerCircuit(hist.present.modele, id);
    if (!r.ok) return setReseauErreur(t(`planche.reseaux.erreur.${r.erreur}`));
    setReseauErreur(null);
    setReseauChoisi(null);
    const note = t("planche.reseaux.supprime", { nom });
    operer(note, () => ({ modele: r.modele, message: note }));
  };
  // --- Élévations développées cotées (cas 4, lot C1, étape 8 : D5-F6-032) -------------------------------------------------
  // Panneau ouvert : chaque clic sur un mur l'ajoute à la liste s'il est raccordé au dernier (trois au plus). Les réglages
  // sont un état d'interface ; « Poser sur une feuille » ajoute la vue (un pas d'annulation), recalculée à chaque rendu.
  const [elevMurs, setElevMurs] = useState<readonly string[]>([]);
  const [elevNom, setElevNom] = useState("E1");
  const [elevCote, setElevCote] = useState<"interieur" | "exterieur">("interieur");
  const [elevProfondeur, setElevProfondeur] = useState(texteSaisieMetres(PROFONDEUR_ELEVATION_DEFAUT, LANGUE_INTERFACE === "en" ? "." : ","));
  const [elevEchelle, setElevEchelle] = useState(20);
  const [elevFeuille, setElevFeuille] = useState("");
  const [elevErreur, setElevErreur] = useState<string | null>(null);
  const [elevNote, setElevNote] = useState<string | null>(null);
  const [elevApercu, setElevApercu] = useState(false);
  const elevMursRef = useRef(elevMurs);
  elevMursRef.current = elevMurs;
  const nomElevationSuivant = (m: Modele) => {
    const pris = new Set(Object.values(m.annotations?.feuilles ?? {}).flatMap((f) => f.fenetres.map((w) => w.elevation?.nom)).filter((x): x is string => !!x));
    let n = 1;
    while (pris.has(`E${n}`)) n++;
    return `E${n}`;
  };
  // ——— F22 Fabrication, lots 0 et 1 : mettre à plat en gabarit de découpe, classes des contours, export SVG / DXF.
  /** Gabarit choisi : l'objet choisi seul, ou le gabarit ouvert. */
  const gabaritDecoupeChoisi = (): CibleGabarit | null => {
    const m = hist.present.modele;
    if (dans !== undefined) {
      // Le gabarit ouvert : son occurrence vit dans le contexte parent du chemin.
      const occ = contexteDe(m, cheminRef.current.length > 1 ? cheminRef.current[cheminRef.current.length - 2] : undefined).occurrences[dans];
      if (occ && estGabarit(m, occ.definition)) return { definition: occ.definition, nom: m.definitions[occ.definition]!.nom, occurrence: dans, chemin: [...cheminRef.current] };
    }
    const c = contexteDe(m, dans);
    const occs = selectionRef.current.filter((id) => c.occurrences[id]);
    const o = occs.length === 1 ? c.occurrences[occs[0]!]! : null;
    return o && estGabarit(m, o.definition) ? { definition: o.definition, nom: m.definitions[o.definition]!.nom, occurrence: o.id, chemin: [...cheminRef.current, o.id] } : null;
  };
  const etatFabrication = () => {
    const c = contexteDe(hist.present.modele, dans);
    return { lecture: readOnly, entites: selectionRef.current.filter((id) => c.faces[id] || c.occurrences[id]).length, gabarit: gabaritDecoupeChoisi() !== null };
  };
  const motifFabrication = (e: unknown): string => (e instanceof ErreurFabrication ? t(`planche.fabrication.motif.${e.motif}` as "planche.fabrication.motif.rien", { nombre: "" }) : e instanceof Error ? e.message : String(e));
  /** Pose (ou repose, écart changé au champ Mesures) le gabarit : un pas d'historique ; on revient à la racine où il est posé. */
  const poserGabarit = (avant: Modele, selection: readonly string[], dansF: string | undefined, chemin: readonly string[], ecart: number, remplacer: boolean): boolean => {
    try {
      const r = mettreAPlat(avant, selection, { ...(dansF !== undefined ? { dans: dansF, chemin } : {}), ecart });
      poserHistorique(enregistrer(histRef.current, r.modele, t("planche.fabrication.operation"), remplacer));
      if (dansRef.current !== undefined) poserDans(undefined);
      setSelection([r.occurrence]);
      setAttenteFab({ genre: "ecart", avant, apres: r.modele, selection, dans: dansF, chemin, ecart });
      setMessage(remplacer ? t("planche.fabrication.ecart-change", { valeur: String(Math.round(ecart * 1e4) / 10).replace(".", SEPARATEUR_DECIMAL) }) : t("planche.fabrication.pose", { nombre: String(r.pieces) }));
      if (!remplacer) setPanneau("info-entite");
      rafraichir();
      return true;
    } catch (e) {
      setMessage(motifFabrication(e));
      return false;
    }
  };
  const choisirClasse = (definition: string, cle: string, classe: ClasseDecoupe, profondeur?: number) => {
    if (classe === "poche" && profondeur === undefined) {
      setAttenteFab({ genre: "profondeur", definition, cle, apres: histRef.current.present.modele });
      setTexte(null);
      setMessage(t("planche.fabrication.profondeur-taper"));
      champMesures.current?.focus();
      return;
    }
    operer(t("planche.fabrication.operation-classe"), (m) => ({ modele: classerContour(m, definition, cle, classe, profondeur).modele, message: t("planche.fabrication.classe-changee", { classe: t(`planche.fabrication.classe.${classe === "poche" ? "poche-court" : classe}` as "planche.fabrication.classe.gravure") }) }));
  };
  choisirClasseRef.current = choisirClasse;
  validerFabRef.current = (saisie: string) => {
    const af = attenteFabRef.current;
    if (!af) return false;
    if (histRef.current.present.modele !== af.apres) {
      setAttenteFab(null);
      return false;
    }
    if (!saisie) {
      if (af.genre === "profondeur") setMessage(t("planche.fabrication.profondeur-taper"));
      return af.genre === "profondeur";
    }
    const r = analyserSaisie(saisie, { ...saisieDuProjet(histRef.current.present.modele), attendu: "longueur", separateurDecimal: SEPARATEUR_DECIMAL });
    if (af.genre === "profondeur") {
      if (r.genre !== "longueur" || !(r.valeur > 0)) {
        setMessage(t("planche.fabrication.motif.profondeur"));
        return true;
      }
      setAttenteFab(null);
      setTexte(null);
      choisirClasse(af.definition, af.cle, "poche", r.valeur);
      return true;
    }
    if (r.genre !== "longueur" || r.valeur < 0) {
      setMessage(t("planche.fabrication.ecart-refuse"));
      return true;
    }
    if (poserGabarit(af.avant, af.selection, af.dans, af.chemin, r.valeur, true)) setTexte(null);
    return true;
  };
  const executerFabrication = (id: IdCommandeFabrication) => {
    const d = disponibiliteFabrication(id, etatFabrication());
    if (!d.disponible) return setMessage(t(d.motif ?? "planche.fabrication.motif.rien"));
    if (id === "mettre-a-plat") {
      poserGabarit(histRef.current.present.modele, [...selectionRef.current], dansRef.current, [...cheminRef.current], ECART_GABARIT_DEFAUT, false);
      return;
    }
    setExportGabarit(gabaritDecoupeChoisi());
  };
  const exporterGabarit = (format: FormatGabarit, options: OptionsExportGabarit) => {
    const g = exportGabarit;
    if (!g) return;
    const m = hist.present.modele;
    try {
      const texteFichier = format === "svg" ? svgGabarit(m, g.definition, options, g.chemin) : dxfGabarit(m, g.definition, g.chemin);
      const fichier = nomFichierGabarit(g.nom, format);
      telechargerFichier(new Blob([texteFichier], { type: format === "svg" ? "image/svg+xml" : "application/dxf" }), fichier);
      setExportGabarit(null);
      setMessage(t("planche.fabrication.export.fait", { fichier }));
    } catch (e) {
      setExportGabarit(null);
      if (e instanceof ErreurFabrication && e.motif === "ouvert") {
        // Les arêtes du contour ouvert sont choisies dans le gabarit ouvert.
        const aretes = aretesOuvertesGabarit(m, g.definition);
        poserDans(g.occurrence, g.chemin);
        setSelection(aretes);
        setMessage(t("planche.fabrication.motif.ouvert", { nombre: String(aretes.length) }));
        rafraichir();
        return;
      }
      setMessage(motifFabrication(e));
    }
  };
  const executerElevations = () => {
    if (panneau === "elevations") return setPanneau(null);
    setPanneau("elevations");
    setElevErreur(null);
    setElevNote(null);
    setElevNom(nomElevationSuivant(hist.present.modele));
    setMessage(t("planche.elevations.statut", { nombre: String(elevMursRef.current.length) }));
  };
  /** Élévation décrite par le panneau (côté intérieur ou extérieur traduit en côté du tracé) ; `null` si un réglage est illisible. */
  const elevationCourante = (m: Modele): ElevationVue | null => {
    const profondeur = lireNombreSaisi(elevProfondeur);
    if (profondeur === null || elevMurs.length === 0) return null;
    const interieur = coteInterieur(m, elevMurs);
    const cote = elevCote === "interieur" ? interieur : interieur === "gauche" ? "droite" : "gauche";
    return { nom: elevNom.trim(), murs: elevMurs, cote, profondeur };
  };
  const projectionElevation = (() => {
    if (panneau !== "elevations") return null;
    const e = elevationCourante(hist.present.modele);
    return e && !verifierElevation(hist.present.modele, e) ? projeterElevation(hist.present.modele, e) : null;
  })();
  const erreurElevationReglages = (() => {
    if (panneau !== "elevations" || elevMurs.length === 0) return null;
    const p = lireNombreSaisi(elevProfondeur);
    if (p === null) return t("planche.elevations.erreur.profondeur");
    const e = elevationCourante(hist.present.modele);
    const r = e ? verifierElevation(hist.present.modele, e) : null;
    return r ? t(`planche.elevations.erreur.${r}`) : null;
  })();
  /** Clic dans le dessin, panneau ouvert : le mur cliqué rejoint la liste s'il prolonge le déroulé. */
  const surSelectionElevationRef = useRef<(s: readonly string[]) => void>(() => {});
  surSelectionElevationRef.current = (s) => {
    if (panneau !== "elevations" || s.length !== 1) return;
    const m = histRef.current.present.modele;
    const mur = Object.values(m.annotations?.murs ?? {}).find((w) => w.occurrence === s[0]);
    if (!mur) return;
    const liste = elevMursRef.current;
    if (liste.includes(mur.id)) return;
    if (liste.length >= 3) return setElevErreur(t("planche.elevations.erreur.murs"));
    const suivante = [...liste, mur.id];
    const r = verifierElevation(m, { nom: "E", murs: suivante, cote: "gauche", profondeur: 0 });
    if (r) return setElevErreur(t(`planche.elevations.erreur.${r}`));
    setElevErreur(null);
    setElevMurs(suivante);
    setMessage(t("planche.elevations.statut", { nombre: String(suivante.length) }));
  };
  const poserElevation = () => {
    const m = hist.present.modele;
    const e = elevationCourante(m);
    if (!e) return setElevErreur(t("planche.elevations.erreur.profondeur"));
    const r0 = verifierElevation(m, e);
    if (r0) return setElevErreur(t(`planche.elevations.erreur.${r0}`));
    let modele = m;
    let feuille = elevFeuille && m.annotations?.feuilles?.[elevFeuille] ? elevFeuille : "";
    if (!feuille) {
      const numero = numeroFeuilleSuivant(m);
      const c = creerFeuille(m, { numero, nom: e.nom });
      if (!c.ok) return setElevErreur(t(`planche.feuilles.erreur.${c.erreur}`));
      modele = c.modele;
      feuille = c.id;
    }
    const f = modele.annotations!.feuilles![feuille]!;
    const n = f.fenetres.length;
    const r = ajouterFenetre(modele, feuille, { scene: null, echelle: elevEchelle, coupe: "aucune", x: 40 + 10 * n, y: 30 + 10 * n, elevation: e });
    if (!r.ok) return setElevErreur(t(`planche.feuilles.erreur.${r.erreur}`));
    setElevErreur(null);
    const note = t("planche.elevations.posee", { nom: e.nom, numero: f.numero });
    setElevNote(note);
    setElevFeuille(feuille);
    operer(t("planche.elevations.operation"), () => ({ modele: r.modele, message: note }));
    setElevNom(nomElevationSuivant(r.modele));
  };
  const apercuElevation = (() => {
    if (!elevApercu || !projectionElevation) return null;
    const m = hist.present.modele;
    const e = elevationCourante(m);
    if (!e) return null;
    const c = creerFeuille(m, { numero: "0", nom: e.nom });
    if (!c.ok) return null;
    const r = ajouterFenetre(c.modele, c.id, { scene: null, echelle: elevEchelle, coupe: "aucune", x: 40, y: 30, elevation: e });
    if (!r.ok) return null;
    return svgFeuille(composerFeuille(r.modele, r.modele.annotations!.feuilles![c.id]!, libellesFeuille()));
  })();
  // --- Types de murs en couches (cas 4, lot C1, suite point 2 : D4-F5-004, D4-F5-123) --------------------------------------
  // Les types vivent dans la Planche (annotations) ; chaque geste est un pas d'annulation. Erreur et note : état d'interface.
  const [typesMursErreur, setTypesMursErreur] = useState<string | null>(null);
  const [typesMursNote, setTypesMursNote] = useState<string | null>(null);
  const executerTypesMurs = () => {
    if (panneau === "types-murs") return setPanneau(null);
    setPanneau("types-murs");
    setTypesMursErreur(null);
    setTypesMursNote(null);
    setMessage(t("planche.types-murs.statut", { nombre: String(typesMursTries(hist.present.modele).length) }));
  };
  /** Applique un résultat du modèle des types : erreur nommée, ou un pas d'annulation et une note. */
  const gesteTypeMur = (nom: string, r: { ok: true; modele: Modele; id: string } | { ok: false; erreur: ErreurTypeMur; murs?: readonly string[] }, note: string): string | null => {
    if (!r.ok) {
      setTypesMursErreur(t(`planche.types-murs.erreur.${r.erreur}`));
      return null;
    }
    setTypesMursErreur(null);
    setTypesMursNote(note);
    operer(nom, () => ({ modele: r.modele, message: note }));
    return r.id;
  };
  const murSeulSelectionne = (() => {
    const m = hist.present.modele;
    const s = vue.selection ?? [];
    if (s.length !== 1) return null;
    const w = Object.values(m.annotations?.murs ?? {}).find((x) => x.occurrence === s[0]);
    if (!w) return null;
    return { id: w.id, nom: m.racine.occurrences[w.occurrence]?.nom?.trim() || t("planche.elevations.mur") + " " + w.id, couches: couchesDuMur(w) };
  })();
  const listeTypesMurs = typesMursTries(hist.present.modele).map((x) => ({ id: x.id, nom: x.nom, epaisseur: epaisseurType(x), couches: x.couches, murs: mursDuType(hist.present.modele, x.id).length }));
  const creerTypeMurUi = (nom: string, couches: readonly CoucheMur[], depuisMur: string | null) => {
    const m = hist.present.modele;
    return gesteTypeMur(t("planche.types-murs.creer.operation"), depuisMur ? typeDepuisMur(m, depuisMur, nom, couches) : creerTypeMur(m, nom, couches), t("planche.types-murs.cree", { type: nom.trim() }));
  };
  const modifierTypeMurUi = (id: string, changement: { readonly nom?: string; readonly couches?: readonly CoucheMur[] }) => {
    const r = modifierTypeMur(hist.present.modele, id, changement);
    if (!r.ok) return gesteTypeMur("", r, "") !== null;
    const nom = r.modele.annotations?.typesMurs?.[id]?.nom ?? "";
    const note = r.nonReconstruits.length
      ? t("planche.types-murs.applique.partiel", { type: nom, nombre: String(r.reconstruits.length), murs: r.nonReconstruits.join(", ") })
      : t("planche.types-murs.applique", { type: nom, nombre: String(r.reconstruits.length) });
    return gesteTypeMur(t("planche.types-murs.modifier.operation"), r, note) !== null;
  };
  const dupliquerTypeMurUi = (id: string) => {
    const r = dupliquerTypeMur(hist.present.modele, id);
    return gesteTypeMur(t("planche.types-murs.dupliquer.operation"), r, r.ok ? t("planche.types-murs.cree", { type: r.modele.annotations?.typesMurs?.[r.id]?.nom ?? "" }) : "");
  };
  const supprimerTypeMurUi = (id: string) => {
    const nom = hist.present.modele.annotations?.typesMurs?.[id]?.nom ?? "";
    return gesteTypeMur(t("planche.types-murs.supprimer.operation"), supprimerTypeMur(hist.present.modele, id), t("planche.types-murs.supprime", { type: nom })) !== null;
  };
  // --- Scinder et joindre des murs (cas 4, lot C1, suite point 3 : D4-F5-073) ----------------------------------------------
  // L'aperçu rejoue l'opération sur le modèle courant sans rien enregistrer ; Scinder et Joindre font un seul pas.
  const [scinderDistance, setScinderDistance] = useState("");
  const nomDuMur = (m: Modele, id: string): string => {
    const w = m.annotations?.murs?.[id];
    return (w && m.racine.occurrences[w.occurrence]?.nom?.trim()) || t("planche.elevations.mur") + " " + id;
  };
  const texteCotes = (n: number) => (n === 0 ? t("planche.cotes-a-reparer.aucune") : n === 1 ? t("planche.cotes-a-reparer.une") : t("planche.cotes-a-reparer.plusieurs", { nombre: String(n) }));
  /** Murs sélectionnés, dans l'ordre du choix, et nombre d'autres entités choisies. */
  const mursChoisis = (() => {
    const m = hist.present.modele;
    const s = vue.selection ?? [];
    const murs = s.map((id) => Object.values(m.annotations?.murs ?? {}).find((w) => w.occurrence === id)?.id).filter((x): x is string => !!x);
    return { murs, autres: s.length - murs.length };
  })();
  const disponibiliteCommandeEditionMur = (id: IdCommandeEditionMur) => disponibiliteEditionMur(id, { murs: mursChoisis.murs.length, autres: mursChoisis.autres, lecture: readOnly });
  const murAScinder = panneau === "scinder-mur" && mursChoisis.murs.length === 1 && mursChoisis.autres === 0 ? mursChoisis.murs[0]! : null;
  const resultatScinder = useMemo(() => {
    if (!murAScinder) return null;
    const d = lireNombreSaisi(scinderDistance);
    if (d === null) return { ok: false as const, erreur: "distance" as const };
    return scinderMur(hist.present.modele, murAScinder, d);
  }, [murAScinder, scinderDistance, hist.present.modele]);
  const erreurScinder = (() => {
    if (!resultatScinder || resultatScinder.ok || !murAScinder) return null;
    if (scinderDistance.trim() === "") return null;
    if (resultatScinder.erreur === "baie") {
      const b = hist.present.modele.annotations?.murs?.[murAScinder]?.baies?.find((x) => x.id === resultatScinder.baie);
      const m = (x: number) => (Math.round(x * 100) / 100).toFixed(2).replace(".", SEPARATEUR_DECIMAL);
      return t("planche.scinder-mur.erreur.baie", { baie: resultatScinder.baie ?? "", de: b ? m(b.distance) : "", a: b ? m(b.distance + b.largeur) : "" });
    }
    return t(`planche.scinder-mur.erreur.${resultatScinder.erreur}`);
  })();
  const apercuScinder = (() => {
    if (!resultatScinder?.ok || !murAScinder) return null;
    const m = resultatScinder.modele;
    const nom = nomDuMur(hist.present.modele, murAScinder);
    const moitie = (id: string, cle: "premiere" | "seconde") => {
      const w = m.annotations!.murs![id]!;
      return { nom: t(`planche.scinder-mur.${cle}`, { mur: nom }), longueur: longueurAxeMur(w), baies: (w.baies ?? []).map((b) => b.id) };
    };
    return { a: moitie(resultatScinder.murs[0], "premiere"), b: moitie(resultatScinder.murs[1], "seconde"), cotes: resultatScinder.cotes.length };
  })();
  const executerEditionMur = (id: IdCommandeEditionMur) => {
    if (panneau === id) return setPanneau(null);
    setPanneau(id);
    if (id === "scinder-mur") {
      // Distance de départ : le milieu du mur (une valeur de dessin, jamais une donnée du projet).
      const w = mursChoisis.murs.length === 1 ? hist.present.modele.annotations?.murs?.[mursChoisis.murs[0]!] : undefined;
      setScinderDistance(w ? texteSaisieMetres(Math.round((longueurAxeMur(w) / 2) * 100) / 100, SEPARATEUR_DECIMAL) : "");
    }
    const d = disponibiliteCommandeEditionMur(id);
    setMessage(d.disponible ? t(`planche.${id}.intro`) : t(d.motif ?? "planche.scinder-mur.motif.selection"));
  };
  executerEditionMurRef.current = (id) => {
    if (panneau !== id) executerEditionMur(id);
  };
  const validerScinder = () => {
    const r = resultatScinder;
    if (!r?.ok || !murAScinder || !apercuScinder) return;
    const nom = nomDuMur(hist.present.modele, murAScinder);
    const d = lireNombreSaisi(scinderDistance) ?? 0;
    const sans = t("planche.scinder-mur.sans-baie");
    const message = t("planche.scinder-mur.fait", {
      mur: nom,
      distance: (Math.round(d * 100) / 100).toFixed(2).replace(".", SEPARATEUR_DECIMAL),
      a: apercuScinder.a.nom.replace(/ \(.*\)$/, ""),
      b: apercuScinder.b.nom,
      baiesA: apercuScinder.a.baies.join(", ") || sans,
      baiesB: apercuScinder.b.baies.join(", ") || sans,
      cotes: texteCotes(r.cotes.length),
    });
    const occ = r.murs.map((x) => r.modele.annotations!.murs![x]!.occurrence);
    operer(t("planche.scinder-mur.operation"), () => ({ modele: r.modele, selection: occ, message }));
    setPanneau(null);
  };
  /** Clic dans le dessin, panneau Scinder ouvert : le point visé, projeté sur l'axe du mur, donne la distance. */
  choisirCoupeRef.current = (ev) => {
    if (ev.genre !== "clic" || panneauRef.current !== "scinder-mur" || !murAScinder) return false;
    const w = hist.present.modele.annotations?.murs?.[murAScinder];
    if (!w) return false;
    const z = w.axe[0]!.z;
    const o = ev.rayon.origine;
    const u = ev.rayon.direction;
    if (Math.abs(u.z) < 1e-9) return false;
    const k = (z - o.z) / u.z;
    if (k < 0) return false;
    const p = { x: o.x + u.x * k, y: o.y + u.y * k };
    let meilleur: { d: number; s: number } | null = null;
    let cumul = 0;
    for (let i = 0; i + 1 < w.axe.length; i++) {
      const a = w.axe[i]!, b = w.axe[i + 1]!;
      const L = Math.hypot(b.x - a.x, b.y - a.y);
      const tt = L === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (L * L)));
      const d = Math.hypot(p.x - (a.x + (b.x - a.x) * tt), p.y - (a.y + (b.y - a.y) * tt));
      if (!meilleur || d < meilleur.d) meilleur = { d, s: cumul + tt * L };
      cumul += L;
    }
    // Le point doit tomber sur le mur (à une épaisseur de l'axe au plus).
    if (!meilleur || meilleur.d > w.epaisseur) return false;
    setScinderDistance(texteSaisieMetres(Math.round(meilleur.s * 100) / 100, SEPARATEUR_DECIMAL));
    return true;
  };
  const resultatJoindre = useMemo(() => {
    if (panneau !== "joindre-murs" || mursChoisis.murs.length !== 2 || mursChoisis.autres !== 0) return null;
    return joindreMurs(hist.present.modele, mursChoisis.murs[0]!, mursChoisis.murs[1]!);
  }, [panneau, mursChoisis.murs.join("|"), mursChoisis.autres, hist.present.modele]); // eslint-disable-line react-hooks/exhaustive-deps
  const apercuJoindre = (() => {
    const r = resultatJoindre;
    if (!r?.ok) return null;
    const avant = hist.present.modele.annotations!.murs![r.mur]!;
    const apres = r.modele.annotations!.murs![r.mur]!;
    return { genre: r.genre, longueur: Math.abs(longueurAxeMur(apres) - longueurAxeMur(avant)), cotes: r.cotes.length };
  })();
  const erreurJoindre = resultatJoindre && !resultatJoindre.ok ? t(`planche.joindre-murs.erreur.${resultatJoindre.erreur}`, { baie: resultatJoindre.baie ?? "" }) : null;
  const validerJoindre = () => {
    const r = resultatJoindre;
    if (!r?.ok || !apercuJoindre) return;
    const m0 = hist.present.modele;
    const a = nomDuMur(m0, mursChoisis.murs[0]!);
    const b = nomDuMur(m0, mursChoisis.murs[1]!);
    const message = t(`planche.joindre-murs.fait.${r.genre}`, { a, b, longueur: (Math.round(apercuJoindre.longueur * 100) / 100).toFixed(2).replace(".", SEPARATEUR_DECIMAL), cotes: texteCotes(r.cotes.length) });
    operer(t("planche.joindre-murs.operation"), () => ({ modele: r.modele, selection: [r.modele.annotations!.murs![r.mur]!.occurrence], message }));
    setPanneau(null);
  };
  // --- Murs depuis un plan scanné (cas 4, lot C1, suite point 5b : D4-F23-036 ; maquette c1-suite-5b-scan.png) -------
  const [scanReglages, setScanReglages] = useState({ epaisseurMin: "0,08", epaisseurMax: "0,50", longueur: "0,50" });
  const [imageScan, setImageScan] = useState<{ cle: string; image: ImageGrise | null } | null>(null);
  const [issueScan, setIssueScan] = useState<{ cle: string; issue: IssueScan | null } | null>(null);
  /** Décisions sur les propositions du scan ; un « accepté » retient le mur posé, pour suivre Annuler / Rétablir (relecture #620). */
  const [decisionsScan, setDecisionsScan] = useState<{ cle: string; decisions: Readonly<Record<string, "accepte" | "rejete">>; murs: Readonly<Record<string, string>>; curseur: string | null } | null>(null);
  const fondScan = panneau === "murs-scan" ? fondChoisi : null;
  const fondScanLu = fondScan ? fondPourScan(hist.present.modele, fondScan.id) : null;
  const cleImageScan = fondScan && fondScanLu && !("erreur" in fondScanLu) ? `${fondScan.id}|${fondScan.image.length}|${fondScan.largeurPx}|${fondScan.hauteurPx}` : null;
  useEffect(() => {
    if (!cleImageScan || !fondScan || imageScan?.cle === cleImageScan) return;
    let vivant = true;
    void imageGriseDuFond(fondScan.image, fondScan.largeurPx, fondScan.hauteurPx).then((image) => {
      if (vivant) setImageScan({ cle: cleImageScan, image });
    });
    return () => {
      vivant = false;
    };
  }, [cleImageScan]); // eslint-disable-line react-hooks/exhaustive-deps
  const reglagesScan = (() => {
    const a = lireNombreSaisi(scanReglages.epaisseurMin);
    const b = lireNombreSaisi(scanReglages.epaisseurMax);
    const l = lireNombreSaisi(scanReglages.longueur);
    return { epaisseurMin: a ?? NaN, epaisseurMax: b ?? NaN, longueurMin: l ?? NaN };
  })();
  const imageScanPrete = imageScan && imageScan.cle === cleImageScan ? imageScan.image : null;
  const echelleScan = fondScanLu && !("erreur" in fondScanLu) ? fondScanLu.pose.echelle : null;
  const cleScan = imageScanPrete && echelleScan ? `${cleImageScan}|${echelleScan}|${reglagesScan.epaisseurMin}|${reglagesScan.epaisseurMax}|${reglagesScan.longueurMin}` : null;
  useEffect(() => {
    if (!cleScan || !imageScanPrete || !echelleScan) return;
    const calcul = calculerMursScan(imageScanPrete, echelleScan, reglagesScan);
    setIssueScan({ cle: cleScan, issue: null });
    void calcul.issue.then((issue) => {
      if (issue) setIssueScan({ cle: cleScan, issue });
    });
    return () => calcul.annuler();
  }, [cleScan]); // eslint-disable-line react-hooks/exhaustive-deps
  const issueScanCourante = issueScan && issueScan.cle === cleScan ? issueScan.issue : null;
  const propositionsScan: readonly PropositionScan[] | null = issueScanCourante?.genre === "fini" && issueScanCourante.resultat.ok ? issueScanCourante.resultat.propositions : null;
  const decisionsCourantes = (() => {
    const d = decisionsScan && decisionsScan.cle === cleScan ? decisionsScan : { cle: cleScan ?? "", decisions: {}, murs: {}, curseur: null };
    // Un « accepté » dont le mur n'est plus au modèle (Annuler) redevient en attente ; Rétablir le rend de nouveau accepté.
    const mursPoses = hist.present.modele.annotations?.murs ?? {};
    const decisions: Record<string, "accepte" | "rejete"> = {};
    for (const [id, g] of Object.entries(d.decisions)) if (g === "rejete" || (d.murs[id] !== undefined && mursPoses[d.murs[id]!] !== undefined)) decisions[id] = g;
    return { ...d, decisions };
  })();
  /** Proposition en cours : celle du curseur si elle attend, sinon la première qui attend. */
  const propositionCourante = (() => {
    if (!propositionsScan) return null;
    const attend = (p: PropositionScan) => !decisionsCourantes.decisions[p.id];
    const c = propositionsScan.find((p) => p.id === decisionsCourantes.curseur);
    return c && attend(c) ? c : (propositionsScan.find(attend) ?? null);
  })();
  const etatScan = (p: PropositionScan): EtatPropositionScan => decisionsCourantes.decisions[p.id] ?? (p === propositionCourante ? "en-cours" : "a-venir");
  const erreurScan = (() => {
    if (!fondScan) return null;
    if (fondScanLu && "erreur" in fondScanLu) return t(`planche.murs-scan.erreur.${fondScanLu.erreur}`);
    if (imageScan && imageScan.cle === cleImageScan && !imageScan.image) return t("planche.murs-scan.erreur.image");
    if (issueScanCourante?.genre === "trop-long") return t("planche.murs-scan.erreur.trop-long");
    if (issueScanCourante?.genre === "erreur") return t("planche.murs-scan.erreur.calcul", { message: issueScanCourante.message });
    if (issueScanCourante?.genre === "fini" && !issueScanCourante.resultat.ok) return t(`planche.murs-scan.erreur.${issueScanCourante.resultat.erreur}`);
    return null;
  })();
  const numeroScan = (p: PropositionScan) => Number(p.id.slice(1));
  const texteScan = (x: number, d = 2) => x.toFixed(d).replace(".", SEPARATEUR_DECIMAL);
  const suiteScan = (decisions: Readonly<Record<string, "accepte" | "rejete">>, apres: PropositionScan): PropositionScan | null => {
    if (!propositionsScan) return null;
    const i = propositionsScan.indexOf(apres);
    const ordre = [...propositionsScan.slice(i + 1), ...propositionsScan.slice(0, i + 1)];
    return ordre.find((p) => !decisions[p.id]) ?? null;
  };
  const texteSuite = (p: PropositionScan | null) => (p ? t(p.baies.length ? "planche.murs-scan.suivant-baies" : "planche.murs-scan.suivant", { n: String(numeroScan(p)) }) : t("planche.murs-scan.fini"));
  const deciderScan = (genre: "accepte" | "rejete") => {
    const p = propositionCourante;
    if (!p || !cleScan || !fondScan || readOnly) return;
    if (genre === "accepte") {
      if (!parametresMur) return setMessage(t("planche.mur.erreur.hauteur"));
      const baie = parametresBaie ?? { hauteur: 0, allege: 0, vantaux: 1 as const };
      const r = poserPropositionScan(hist.present.modele, fondScan.id, p, { hauteur: parametresMur.hauteur, baie: { hauteur: baie.hauteur, allege: baie.allege, vantaux: baie.vantaux }, niveau: niveauTravail });
      if (!r.ok) {
        const cle = `planche.${r.erreur === "baie" ? "baie" : "mur"}.erreur.${r.detail ?? ""}`;
        const motif = r.detail ? (cle in CATALOGUE.fr ? t(cle as CleMessage) : r.detail) : "";
        return setMessage(r.erreur === "mur" || r.erreur === "baie" ? t(`planche.murs-scan.erreur.${r.erreur}`, { motif }) : t(`planche.murs-scan.erreur.${r.erreur}`));
      }
      const decisions = { ...decisionsCourantes.decisions, [p.id]: genre };
      const suivante = suiteScan(decisions, p);
      const message = `${t("planche.murs-scan.accepte", { n: String(numeroScan(p)), e: texteScan(p.epaisseur), l: texteScan(p.longueur), ecart: String(Math.round(p.ecart * 1000)) })} · ${texteSuite(suivante)}.`;
      operer(t("planche.murs-scan.operation"), () => ({ modele: r.modele, message }));
      setDecisionsScan({ cle: cleScan, decisions, murs: { ...decisionsCourantes.murs, [p.id]: r.mur }, curseur: suivante?.id ?? null });
      return;
    }
    const decisions = { ...decisionsCourantes.decisions, [p.id]: genre };
    const suivante = suiteScan(decisions, p);
    setDecisionsScan({ cle: cleScan, decisions, murs: decisionsCourantes.murs, curseur: suivante?.id ?? null });
    setMessage(`${t("planche.murs-scan.rejete", { n: String(numeroScan(p)) })} · ${texteSuite(suivante)}.`);
  };
  const passerScan = () => {
    const p = propositionCourante;
    if (!p || !cleScan) return;
    const suivante = suiteScan({ ...decisionsCourantes.decisions, [p.id]: "rejete" }, p) ?? p;
    setDecisionsScan({ cle: cleScan, decisions: decisionsCourantes.decisions, murs: decisionsCourantes.murs, curseur: suivante.id });
    setMessage(texteSuite(suivante));
  };
  const executerMursScan = () => {
    if (panneau === "murs-scan") return setPanneau(null);
    setPanneau("murs-scan");
    const d = disponibiliteMursScan({ fond: fondChoisi !== null, lecture: readOnly });
    setMessage(d.disponible ? t("planche.murs-scan.intro") : t(d.motif ?? "planche.murs-scan.motif.fond"));
  };
  // Propositions dessinées sur le fond : contour de chaque mur, baies de la proposition en cours.
  useEffect(() => {
    const v = vueRef.current;
    if (!v) return;
    if (panneau !== "murs-scan" || !propositionsScan || !fondScanLu || "erreur" in fondScanLu) return v.poserPropositionsMurs(null);
    const f = fondScanLu;
    const z = f.altitude + 0.005;
    const rectangle = (a: { x: number; y: number }, b: { x: number; y: number }, e: number, d0: number, d1: number): Vec3[] => {
      const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const ux = (b.x - a.x) / L;
      const uy = (b.y - a.y) / L;
      const nx = -uy * (e / 2);
      const ny = ux * (e / 2);
      const p = (d: number, s: number) => ({ x: a.x + ux * d + nx * s, y: a.y + uy * d + ny * s, z });
      return [p(d0, -1), p(d1, -1), p(d1, 1), p(d0, 1)];
    };
    const acceptees: Vec3[][] = [];
    const courante: Vec3[][] = [];
    const baies: Vec3[][] = [];
    const aVenir: Vec3[][] = [];
    for (const p of propositionsScan) {
      const [a, b] = axePropositionScan(f, p);
      const L = Math.hypot(b.x - a.x, b.y - a.y);
      const r = rectangle(a, b, p.epaisseur, 0, L);
      const e = etatScan(p);
      if (e === "accepte") acceptees.push(r);
      else if (e === "en-cours") {
        courante.push(r);
        for (const x of p.baies) baies.push(rectangle(a, b, p.epaisseur * 1.4, x.distance, x.distance + x.largeur));
      } else if (e === "a-venir") aVenir.push(r);
    }
    v.poserPropositionsMurs({ acceptees, courante, baies, aVenir });
  }); // eslint-disable-line react-hooks/exhaustive-deps
  // --- Congé et chanfrein (cas 4, lot C1, suite point 6 : D2-F1-001, D1-F2-035 ; point 43 validé le 29.11.2026) --------
  const [saisieConge, setSaisieConge] = useState<SaisieConge>({ genre: "conge", rayon: "0,12", d1: "0,10", d2: "0,10", segments: 6, coins: "arrondi" });
  const selectionConge = vue.selection ?? [];
  /** 3D : arêtes d'un volume ; 2D : une face plane ou deux arêtes concourantes hors volume. */
  const modeConge = ((): "aucun" | "3d" | "2d" => {
    if (panneau !== "conge" || !selectionConge.length) return "aucun";
    const m = hist.present.modele;
    const c = contexteDe(m, dans);
    if (selectionConge.length === 1 && c.faces[selectionConge[0]!]) return "2d";
    if (!selectionConge.every((id) => c.aretes[id])) return "aucun";
    if (selectionConge.length === 2) {
      const a = anglesConge2D(m, selectionConge, dans);
      if (!("erreur" in a) && !a.lies[0]) return "2d";
    }
    return "3d";
  })();
  const parametresConge = (() => {
    const r = lireNombreSaisi(saisieConge.rayon);
    const d1 = lireNombreSaisi(saisieConge.d1);
    const d2 = lireNombreSaisi(saisieConge.d2);
    return { genre: saisieConge.genre, rayon: r ?? NaN, d1: d1 ?? NaN, d2: d2 ?? NaN, segments: saisieConge.segments, coins: saisieConge.coins };
  })();
  const apercuC3 = useMemo(
    () => (modeConge === "3d" ? apercuConge3D(hist.present.modele, selectionConge, parametresConge, dans) : null),
    [modeConge, hist.present.modele, selectionConge, saisieConge, dans], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const apercuC2 = useMemo(
    () => (modeConge === "2d" ? apercuConge2D(hist.present.modele, selectionConge, parametresConge, dans) : null),
    [modeConge, hist.present.modele, selectionConge, saisieConge, dans], // eslint-disable-line react-hooks/exhaustive-deps
  );
  /** Angles 2D nommés A, B, C… dans l'ordre de la boucle. */
  const anglesC2 = (() => {
    if (modeConge !== "2d") return null;
    if (apercuC2?.ok) return apercuC2.angles;
    const a = anglesConge2D(hist.present.modele, selectionConge, dans);
    return "erreur" in a ? null : a.angles.map((x, i) => ({ ...x, recul: [0, 0] as const, etat: a.lies[i] ? ("lie" as const) : ("plat" as const) }));
  })();
  const nomAngle = (i: number) => (i < 26 ? String.fromCharCode(65 + i) : `A${i - 25}`);
  const nbConge = (x: number) => (Math.round(x * 100) / 100).toFixed(2).replace(".", SEPARATEUR_DECIMAL);
  const erreurConge = ((): string | null => {
    if (modeConge === "3d" && apercuC3 && !apercuC3.ok) {
      if (apercuC3.erreur !== "refuse") return t(`planche.conge.erreur.${apercuC3.erreur}`);
      const refusees = (apercuC3.aretes ?? []).filter((a) => a.etat !== "ok");
      const motifs = [...new Set(refusees.map((a) => a.etat))].map((e) => t(`planche.conge.motif.${e}` as CleMessage)).join(" ; ");
      return t("planche.conge.erreur.refuse", { n: String(refusees.length), motifs });
    }
    if (modeConge === "2d" && apercuC2) {
      if (!apercuC2.ok) return t(`planche.conge.erreur.${apercuC2.erreur}`);
      const i = apercuC2.angles.findIndex((a) => a.etat === "ne-tient-pas");
      if (i >= 0) {
        const a = apercuC2.angles[i]!;
        const k = a.recul[0] > a.cotes[0] - 1e-9 || a.recul[1] <= a.cotes[1] - 1e-9 ? 0 : 1;
        return t("planche.conge.refus.2d", { angle: nomAngle(i), recul: nbConge(a.recul[k]!), cote: nbConge(a.cotes[k]!) });
      }
    }
    return null;
  })();
  const possibleConge = !readOnly && ((modeConge === "3d" && !!apercuC3?.ok) || (modeConge === "2d" && !!apercuC2?.ok));
  const texteApercuConge = ((): string | null => {
    if (modeConge === "3d" && apercuC3?.ok) {
      const n = String(apercuC3.aretes.length);
      return saisieConge.genre === "conge"
        ? t("planche.conge.apercu.conge", { r: nbConge(parametresConge.rayon), n, s: String(saisieConge.segments), raccord: t(`planche.conge.apercu.raccord.${saisieConge.coins}`) })
        : t("planche.conge.apercu.chanfrein", { d1: nbConge(parametresConge.d1), d2: nbConge(parametresConge.d2), n });
    }
    if (modeConge === "2d" && apercuC2?.ok) return t("planche.conge.apercu.2d", { genre: t(`planche.conge.genre.${saisieConge.genre}`).toLowerCase(), n: String(apercuC2.angles.filter((a) => a.etat === "ok").length), total: String(apercuC2.angles.length) });
    return null;
  })();
  useEffect(() => {
    if (panneau !== "conge") return;
    setMessage(erreurConge ?? texteApercuConge ?? t("planche.conge.aucun"));
  }, [panneau, erreurConge, texteApercuConge]); // eslint-disable-line react-hooks/exhaustive-deps
  // Aperçu dans la vue : nouvelles arêtes en bleu, refus en rouge (repère du contexte ouvert).
  useEffect(() => {
    const v = vueRef.current;
    if (!v) return;
    if (panneau !== "conge" || modeConge === "aucun") return v.poserApercuConge(null);
    const m = hist.present.modele;
    const M = dans ? matriceChemin(m, chemin) ?? IDENTITE : IDENTITE;
    const w = (l: readonly Vec3[]) => l.map((q) => appliquerMatrice(M, q));
    const bleu: Vec3[][] = [];
    const rouge: Vec3[][] = [];
    if (modeConge === "3d" && apercuC3) {
      if (apercuC3.ok) for (const f of apercuC3.faces.slice(apercuC3.faces.length - apercuC3.nouvellesFaces)) bleu.push(w([...f.boucles[0]!, f.boucles[0]![0]!]));
      else for (const a of apercuC3.aretes ?? []) if (a.etat !== "ok") rouge.push(w([a.a, a.b]));
    }
    if (modeConge === "2d" && apercuC2?.ok) {
      for (const a of apercuC2.angles) {
        if (a.etat === "ok") bleu.push(w(pointsConge2D(a, parametresConge).points));
        else if (a.etat === "ne-tient-pas") {
          // Cercle rouge autour du sommet refusé, dans le plan de l'angle.
          const u = normalize(sub(a.a, a.sommet));
          const n = normalize(vectoriel(u, sub(a.b, a.sommet)));
          const z = vectoriel(n, u);
          const r = Math.min(0.2, 0.25 * Math.min(a.cotes[0], a.cotes[1]));
          rouge.push(w(Array.from({ length: 25 }, (_, k) => ajouterV(a.sommet, ajouterV(echelleV(u, r * Math.cos((2 * Math.PI * k) / 24)), echelleV(z, r * Math.sin((2 * Math.PI * k) / 24)))))));
        }
      }
    }
    v.poserApercuConge({ bleu, rouge });
  }, [panneau, modeConge, apercuC3, apercuC2, dans, chemin]); // eslint-disable-line react-hooks/exhaustive-deps
  const executerConge = () => {
    if (panneau === "conge") return setPanneau(null);
    setPanneau("conge");
    const d = disponibiliteConge({ entites: vue.selection?.length ?? 0, lecture: readOnly });
    setMessage(d.disponible ? null : t(d.motif ?? "planche.conge.motif.selection"));
  };
  const appliquerConge = () => {
    if (!possibleConge) return;
    const sel = [...selectionConge];
    const p = parametresConge;
    const genre = t(`planche.conge.genre.${p.genre}`);
    if (modeConge === "3d") {
      operer(t("planche.conge.operation"), (m, d) => {
        const r = appliquerConge3D(m, sel, p, d);
        if (!r.ok) return { modele: m, message: t(`planche.conge.erreur.${r.erreur}`) };
        return { modele: r.modele, selection: [], message: t("planche.conge.fait.3d", { genre, n: String(r.apercu.aretes.length), f: String(r.apercu.nouvellesFaces) }) };
      });
    } else {
      operer(t("planche.conge.operation"), (m, d) => {
        const r = appliquerConge2D(m, sel, p, d);
        if (!r.ok) return { modele: m, message: t(`planche.conge.erreur.${r.erreur}`) };
        return { modele: r.modele, selection: [], message: t("planche.conge.fait.2d", { genre, n: String(r.faits) }) };
      });
    }
    setPanneau(null);
  };
  const changerSegmentsConge = (pas: number) => setSaisieConge((x) => ({ ...x, segments: Math.max(1, Math.min(999, x.segments + pas)) }));
  congeClavierRef.current = (e: KeyboardEvent) => {
    if (panneau !== "conge" || e.ctrlKey || e.metaKey || e.altKey) return false;
    if (e.key === "+" || e.key === "=") changerSegmentsConge(1);
    else if (e.key === "-" || e.key === "−") changerSegmentsConge(-1);
    else if (e.key === "Enter" && possibleConge) appliquerConge();
    else if (e.key === "Escape") setPanneau(null);
    else return false;
    return true;
  };
  // Ctrl + molette dans la vue : segments.
  useEffect(() => {
    const h = hoteRef.current;
    if (!h || panneau !== "conge") return;
    const molette = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      e.stopPropagation();
      changerSegmentsConge(e.deltaY < 0 ? 1 : -1);
    };
    h.addEventListener("wheel", molette, { capture: true, passive: false });
    return () => h.removeEventListener("wheel", molette, { capture: true });
  }, [panneau]); // eslint-disable-line react-hooks/exhaustive-deps
  // --- Volume vers bâtiment (cas 4, lot C1, suite point 5a : D4-F5-023 ; maquette c1-suite-5a-volume.png) -----------
  const [saisieVolume, setSaisieVolume] = useState<SaisieVolumeBatiment>({ hauteur: "2,80", murs: "0,20", cote: "interieur", dalles: "0,20", nom: "R", altitude: "0,00" });
  /** Objet seul choisi à la racine (les niveaux sont ceux du dessin entier). */
  const objetVolume = (() => {
    const s = vue.selection ?? [];
    return s.length === 1 && hist.present.modele.racine.occurrences[s[0]!] ? s[0]! : null;
  })();
  const parametresVolume = (() => {
    const h = lireNombreSaisi(saisieVolume.hauteur);
    const w = lireNombreSaisi(saisieVolume.murs);
    const d = lireNombreSaisi(saisieVolume.dalles);
    const z = lireNombreSaisi(saisieVolume.altitude);
    return { hauteurEtage: h ?? NaN, epaisseurMurs: w ?? NaN, coteMurs: saisieVolume.cote, epaisseurDalles: d ?? NaN, premierNom: saisieVolume.nom, premiereAltitude: z ?? NaN };
  })();
  const volumeLu = useMemo(() => (panneau === "volume-batiment" && objetVolume ? lireVolume(hist.present.modele, objetVolume) : null), [panneau, objetVolume, hist.present.modele]);
  const apercuVolume = useMemo(
    () => (panneau === "volume-batiment" && objetVolume ? apercuVolumeBatiment(hist.present.modele, objetVolume, parametresVolume) : null),
    [panneau, objetVolume, hist.present.modele, saisieVolume], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const executerVolumeBatiment = () => {
    if (panneau === "volume-batiment") return setPanneau(null);
    setPanneau("volume-batiment");
    const d = disponibiliteVolumeBatiment({ objets: objetVolume ? 1 : 0, autres: (vue.selection?.length ?? 0) - (objetVolume ? 1 : 0), lecture: readOnly });
    // L'altitude du premier niveau part du pied du volume.
    const v = objetVolume ? lireVolume(hist.present.modele, objetVolume) : null;
    if (v && !("erreur" in v)) setSaisieVolume((s) => ({ ...s, altitude: (Math.round(v.bas * 100) / 100).toFixed(2).replace(".", SEPARATEUR_DECIMAL) }));
    setMessage(d.disponible ? t("planche.volume-batiment.intro") : t(d.motif ?? "planche.volume-batiment.motif.selection"));
  };
  const creerVolumeBatiment = () => {
    if (!objetVolume || !apercuVolume?.ok) return;
    const occ = objetVolume;
    const p = parametresVolume;
    operer(t("planche.volume-batiment.operation"), (m) => {
      const r = creerBatimentDepuisVolume(m, occ, p);
      if (!r.ok) return { modele: m, message: t(`planche.volume-batiment.erreur.${r.erreur}`) };
      const surface = r.etages.reduce((a, e) => a + e.surface, 0);
      const message = t("planche.volume-batiment.fait", { niveaux: String(r.niveaux.length), de: r.etages[0]!.nom, a: r.etages[r.etages.length - 1]!.nom, dalles: String(r.dalles.length), murs: String(r.murs.length), surface: (Math.round(surface * 10) / 10).toFixed(1).replace(".", SEPARATEUR_DECIMAL) });
      return { modele: r.modele, selection: [], message };
    });
    setPanneau(null);
  };
  // --- Dessiner à plusieurs (cas 4, lot C1, étape 6, D1-F19-034 ; option 11a) -------------------------------------------
  // Session ouverte sur la Planche et rattachée à un projet ; membres du projet seuls. Chaque opération terminée part au
  // serveur (`SuiviSession`), qui l'enregistre dans l'ordre d'arrivée ; le dessin enregistré devient celui de tous, un
  // pas d'historique au nom de son auteur. Annuler / Rétablir ne touchent que ses propres opérations. Curseur, inférence,
  // saisie de Mesures et tracé en cours passent par le canal (`CanalDessin`), jamais enregistrés.
  const apiSession = useMemo(() => new ApiSessionsDessin(), []);
  const suiviSessionRef = useRef<SuiviSession | null>(null);
  const canalSessionRef = useRef<CanalDessin | null>(null);
  const sessionUiRef = useRef(sessionUi);
  sessionUiRef.current = sessionUi;
  const etatPropositionLocale = (): EtatPropositionLocale => ({
    planche: indexRef.current.courante,
    revision: histRef.current,
    modele: histRef.current.present.modele,
    dans: dansRef.current,
    portee: selectionRef.current,
    // Un geste F23 ne rejoint pas une session distante. La consultation seule accepte l’aperçu.
    lecture: readOnly || sessionUiRef.current !== null,
  });
  const [etatHorsSession, setEtatHorsSession] = useState<EtatPanneauSession>({ genre: "chargement" });
  const [sesProjet, setSesProjet] = useState("");
  const [sesInvite, setSesInvite] = useState("");
  const [sesErreur, setSesErreur] = useState<string | null>(null);
  const [sesNote, setSesNote] = useState<string | null>(null);
  const [sesOccupe, setSesOccupe] = useState(false);
  const [distants, setDistants] = useState<Readonly<Record<string, { readonly curseur?: CurseurDistant; readonly trace?: TraceDistant }>>>({});
  const couleursSession = useMemo(() => couleursParticipants(sessionUi?.participants ?? [], sessionUi?.moi ?? null), [sessionUi?.participants, sessionUi?.moi]);
  /** (F19, lot 4) Réservations de la session en cours. */
  const [reservationsSession, setReservationsSession] = useState<readonly ReservationVue[]>([]);

  // ——— F19, lot 2 (point 73) : historique d'un objet, section d'Info entité ; rétablir cet objet seul.
  /** Groupe ou composant de la racine seul choisi, sinon `null`. */
  const objetHistorique = (() => {
    const sel = vue.selection ?? selectionRef.current;
    if (dans !== undefined || sel.length !== 1) return null;
    return hist.present.modele.racine.occurrences[sel[0]!] ? sel[0]! : null;
  })();
  const historiqueOuvert = panneau === "info-entite" && objetHistorique !== null;
  /** Contenus des jalons de la Planche courante, lus à l'ouverture de la section (un jalon illisible est laissé de côté). */
  const [jalonsHistorique, setJalonsHistorique] = useState<{ readonly planche: string; readonly registre: RegistreVersions; readonly jalons: readonly { readonly id: string; readonly nom: string; readonly date: string; readonly modele: Modele }[] } | null>(null);
  useEffect(() => {
    if (!historiqueOuvert || (jalonsHistorique?.planche === plancheCourante && jalonsHistorique.registre === registre)) return;
    let annule = false;
    void Promise.all(registre.jalons.map(async (j) => ({ id: j.id, nom: j.nom, date: j.date, modele: await chargerJalon(plancheCourante, j).catch(() => null) }))).then((l) => {
      if (!annule) setJalonsHistorique({ planche: plancheCourante, registre, jalons: l.filter((x): x is typeof x & { modele: Modele } => x.modele !== null) });
    });
    return () => {
      annule = true;
    };
  }, [historiqueOuvert, plancheCourante, registre, jalonsHistorique]);
  const chargementHistorique = historiqueOuvert && (jalonsHistorique?.planche !== plancheCourante || jalonsHistorique.registre !== registre);
  const historique = useMemo(() => {
    if (!historiqueOuvert || !objetHistorique) return null;
    const suivi = sessionUi ? suiviSessionRef.current : null;
    return historiqueObjet(objetHistorique, {
      present: hist.present.modele,
      seance: [...hist.passe, hist.present],
      session: suivi ? { etats: suivi.etats, operations: suivi.operations, moi: sessionUi?.moi ?? null } : null,
      jalons: chargementHistorique ? [] : (jalonsHistorique?.jalons ?? []),
    });
  }, [historiqueOuvert, objetHistorique, hist, sessionUi, chargementHistorique, jalonsHistorique]);
  /** Rétablissement envoyé en session : son libellé, pour un refus qui dit qui a changé l'objet entre-temps. */
  const retablissementRef = useRef<{ readonly libelle: string; readonly objet: string; readonly nom: string } | null>(null);
  const retablirHistorique = (l: LigneHistorique) => {
    const id = objetHistorique;
    if (!id) return;
    const nom = nomObjet(hist.present.modele, id) ?? id;
    const libelle = t("planche.historique.operation", { nom });
    const etat = l.source === "jalon" ? t("planche.historique.jalon", { nom: l.operation }) : [`${l.source === "seance" || l.moi ? t("planche.historique.vous") : l.auteur} · ${l.operation}`, l.quand ? dateHistorique(l.quand) : null].filter(Boolean).join(", ");
    retablissementRef.current = sessionUi ? { libelle, objet: id, nom } : null;
    operer(libelle, (m) => {
      const r = retablirObjet(l.etat, m, id);
      return r ? { modele: r, selection: [id], message: t("planche.historique.retabli", { nom, etat }) } : null;
    });
  };
  ouvrirHistoriqueRef.current = () => {
    setPanneau("info-entite");
    requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector("[data-planche-historique-objet]")?.scrollIntoView({ block: "nearest" })));
  };
  const majSession = (f: (s: SessionEnCours) => SessionEnCours) => setSessionUi((s) => (s ? f(s) : s));
  const motifRefus = (r: RefusSession) => (r.genre === "hors-ligne" ? t("planche.session.hors-ligne") : r.message || r.code);

  /** Le dessin enregistré par la session devient le dessin affiché (un pas, au nom de chaque auteur dans le journal). */
  const poserDessinSession = (modele: Modele, nouvelles: readonly OperationSession[]) => {
    const moi = sessionUiRef.current?.moi;
    for (const o of nouvelles) {
      if (o.auteurId === moi) continue;
      journalRef.current = ajouterEntree(journalRef.current, { a: new Date().toISOString(), auteur: o.auteur || o.auteurId, description: o.libelle });
    }
    if (!differencePlanche(histRef.current.present.modele, modele)) return;
    const autres = nouvelles.filter((o) => o.auteurId !== moi);
    const derniere = autres[autres.length - 1] ?? nouvelles[nouvelles.length - 1];
    const libelle = derniere ? t("planche.session.journal", { auteur: derniere.auteur || derniere.auteurId, operation: derniere.libelle }) : t("planche.session.titre");
    poserHistorique(enregistrer(histRef.current, modele, libelle, false), { distant: true, sansJournal: true });
    rafraichir();
  };

  /** Quitte la session ici (la Planche reste dans ce navigateur) ; `message` dit pourquoi. */
  const sortirSession = (message: string | null) => {
    suiviSessionRef.current?.arreter();
    suiviSessionRef.current = null;
    canalSessionRef.current?.quitter();
    canalSessionRef.current = null;
    setSessionUi(null);
    setDistants({});
    setReservationsSession([]);
    vueRef.current?.poserParticipants([]);
    if (message) {
      setMessage(message);
      setSesNote(message);
    }
  };

  const recevoirCanal = (m: MessageCanalDessin) => {
    const s = sessionUiRef.current;
    if (!s) return;
    if (m.type === "bienvenue") return majSession((x) => ({ ...x, moi: m.userId }));
    if (m.type === "etat" || m.type === "participants") {
      const moi = s.moi;
      if (moi && !m.participants.some((p) => p.userId === moi)) return sortirSession(t("planche.session.retire"));
      const mien = moi ? m.participants.find((p) => p.userId === moi) : undefined;
      majSession((x) => ({ ...x, participants: m.participants, droit: mien?.droit ?? x.droit }));
      // Les curseurs de ceux qui sont partis s'effacent.
      const presents = new Set(m.participants.filter((p) => p.connecte).map((p) => p.userId));
      setDistants((d) => Object.fromEntries(Object.entries(d).filter(([u]) => presents.has(u))));
      if (m.type === "etat") {
        // Retour de la connexion : ce qui a été manqué est relu, ce qui attendait repart.
        void suiviSessionRef.current?.reprendre().then(() => {
          const sv = suiviSessionRef.current;
          if (sv && !sv.enAttente) poserDessinSession(sv.dessin, []);
        });
        setMessage(t("planche.session.statut", { nombre: String(presents.size) }));
      }
      return;
    }
    if (m.type === "operation") return suiviSessionRef.current?.annonce(m.seq);
    if (m.type === "session-close") return sortirSession(t("planche.session.close"));
    if (m.type === "reservations") return void relireReservations();
    if (m.type === "curseur") return setDistants((d) => ({ ...d, [m.de]: { ...d[m.de], curseur: { point: m.point, ...(m.inference ? { inference: m.inference } : {}), ...(m.saisie ? { saisie: m.saisie } : {}), ...(m.outil ? { outil: m.outil } : {}) } } }));
    if (m.type === "trace") return setDistants((d) => ({ ...d, [m.de]: { ...d[m.de], trace: { genre: m.genre, points: m.points } } }));
    if (m.type === "curseur-masque") return setDistants((d) => ({ ...d, [m.de]: { ...d[m.de], curseur: undefined } }));
    if (m.type === "trace-masque") return setDistants((d) => ({ ...d, [m.de]: { ...d[m.de], trace: undefined } }));
  };
  const recevoirCanalRef = useRef(recevoirCanal);
  recevoirCanalRef.current = recevoirCanal;

  // ——— F19, lot 4 (point 79) : réserver un groupe, un composant ou une balise en session ; cadre, refus, liste.
  const heureReservation = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  };
  const nomReservation = (r: Pick<ReservationVue, "genre" | "cible">, m: Modele = histRef.current.present.modele): string =>
    r.genre === "balise" ? t("planche.reservation.balise", { nom: m.annotations?.balises[r.cible]?.nom ?? r.cible }) : (nomObjet(m, r.cible) ?? r.cible);
  const relireReservations = async () => {
    const s = sessionUiRef.current;
    const sv = suiviSessionRef.current;
    if (!s || !sv) return;
    const r = await apiSession.lire(s.projet.id, s.session.id, sv.seq);
    if (r.genre === "ok" && sessionUiRef.current?.session.id === s.session.id) setReservationsSession(lireReservations(r.valeur.reservations));
  };
  /** Cible de « Réserver » : le groupe ou composant de la racine seul choisi, sinon la balise courante du panneau Balises. */
  const cibleReservation = (): { genre: "objet" | "balise"; cible: string } | null => {
    const sel = selectionRef.current;
    const m = histRef.current.present.modele;
    if (dansRef.current === undefined && sel.length === 1 && m.racine.occurrences[sel[0]!]) return { genre: "objet", cible: sel[0]! };
    if (panneauRef.current === "balises" && baliseRef.current && m.annotations?.balises[baliseRef.current]) return { genre: "balise", cible: baliseRef.current };
    return null;
  };
  const motifReservation = (): string | null => {
    if (!sessionUi) return t("planche.reservation.motif.session");
    if (sessionUi.droit !== "dessine") return t("planche.session.lecture");
    return cibleReservation() ? null : t("planche.reservation.motif.objet");
  };
  const reserver = async (cible: { genre: "objet" | "balise"; cible: string } | null = cibleReservation()) => {
    const s = sessionUiRef.current;
    if (!s) return setMessage(t("planche.reservation.motif.session"));
    if (!cible) return setMessage(t("planche.reservation.motif.objet"));
    const nom = nomReservation(cible);
    const mienne = reservationsSession.find((x) => x.genre === cible.genre && x.cible === cible.cible);
    if (mienne && mienne.auteurId === s.moi) {
      const r = await apiSession.liberer(s.projet.id, s.session.id, cible.genre, cible.cible);
      if (r.genre !== "ok") return setMessage(motifRefus(r));
      setReservationsSession(lireReservations(r.valeur.reservations));
      return setMessage(t("planche.reservation.liberee", { nom }));
    }
    const r = await apiSession.reserver(s.projet.id, s.session.id, cible.genre, cible.cible);
    if (r.genre === "refus" && r.code === "deja_reservee" && r.reservation) return setMessage(t("planche.reservation.deja", { nom, auteur: r.reservation.auteur || r.reservation.auteurId, heure: heureReservation(r.reservation.depuis) }));
    if (r.genre !== "ok") return setMessage(motifRefus(r));
    setReservationsSession(lireReservations(r.valeur.reservations));
    setMessage(t("planche.reservation.reservee", { nom }));
  };
  const liberer = async (x: ReservationVue) => {
    const s = sessionUiRef.current;
    if (!s) return;
    const r = await apiSession.liberer(s.projet.id, s.session.id, x.genre, x.cible);
    if (r.genre !== "ok") return setSesErreur(motifRefus(r));
    setSesErreur(null);
    setReservationsSession(lireReservations(r.valeur.reservations));
    setSesNote(t(x.auteurId === s.moi ? "planche.reservation.liberee" : "planche.reservation.retiree", { nom: nomReservation(x), auteur: x.auteur || x.auteurId }));
  };
  reserverRef.current = () => void reserver();
  reservationsRef.current = { liste: reservationsSession, moi: sessionUi?.moi ?? null, enSession: sessionUi !== null && sessionUi.droit === "dessine" };
  // Cadre de chaque objet réservé, à la couleur de son participant ; le sien en pointillé.
  useEffect(() => {
    const v = vueRef.current;
    if (!v) return;
    const moi = sessionUi?.moi ?? null;
    const objets = objetsReserves(hist.present.modele, reservationsSession);
    v.poserReservations([...objets].map(([objet, r]) => {
      const mien = r.auteurId === moi;
      return { objet, mien, couleur: mien ? "#1b4d42" : (couleursSession.get(r.auteurId) ?? "#1d4ed8"), texte: mien ? t("planche.reservation.cadre.vous", { heure: heureReservation(r.depuis) }) : t("planche.reservation.cadre", { auteur: (r as ReservationVue).auteur || r.auteurId, heure: heureReservation(r.depuis) }) };
    }));
  }, [reservationsSession, hist.present.modele, sessionUi?.moi, couleursSession]);

  /** Entre dans une session : dessin enregistré relu, canal ouvert. `nouvellePlanche` : le dessin s'ouvre dans une Planche à part. */
  const entrerSession = async (projet: ProjetDessin, sessionId: string, nouvellePlanche: boolean) => {
    const r = await apiSession.lire(projet.id, sessionId);
    if (r.genre !== "ok") return setSesErreur(motifRefus(r));
    const base = lireDessinDeDepart(r.valeur.modeleBase);
    if (!base) return setSesErreur(t("planche.session.hors-ligne"));
    const suivi = new SuiviSession(apiSession, projet.id, sessionId, base, r.valeur.operations, {
      dessin: (modele, nouvelles) => { if (suiviSessionRef.current === suivi) poserDessinSession(modele, nouvelles); },
      refus: (x, libelle) => {
        if (suiviSessionRef.current !== suivi) return;
        const message = x.genre === "refus" && x.code === "reservee" && x.reservation ? t("planche.reservation.refus", { nom: nomReservation(x.reservation, suivi.dessin), auteur: x.reservation.auteur || x.reservation.auteurId, heure: heureReservation(x.reservation.depuis), operation: libelle }) : x.genre === "refus" && (x.code === "conflit" || x.code === "illisible") ? t("planche.session.refus.conflit", { operation: libelle }) : x.genre === "refus" && x.code === "lecture_seule" ? t("planche.session.lecture") : t("planche.session.refus.autre", { operation: libelle, motif: motifRefus(x) });
        setMessage(message);
        poserDessinSession(suivi.dessin, []);
        // F19, lot 2 : un rétablissement refusé dit qui a changé l'objet entre-temps (opérations relues).
        const ret = retablissementRef.current;
        if (ret && libelle === ret.libelle && x.genre === "refus" && (x.code === "conflit" || x.code === "illisible")) {
          retablissementRef.current = null;
          void suivi.relire().then(() => {
            if (suiviSessionRef.current !== suivi) return;
            for (let k = suivi.operations.length - 1; k >= 0; k--) {
              const op = suivi.operations[k]!;
              const a = suivi.etats[op.seq - 1];
              const b = suivi.etats[op.seq];
              const c = a && b ? changementObjet(a, b, ret.objet) : null;
              if (c && (c === "ajoute" || c.length > 0)) {
                setMessage(t("planche.historique.refus", { auteur: op.auteur, nom: ret.nom, operation: op.libelle, heure: op.creeLe ? dateHistorique(op.creeLe) : "—" }));
                break;
              }
            }
            poserDessinSession(suivi.dessin, []);
          });
        }
        if (x.genre === "refus" && x.code === "session_close") sortirSession(t("planche.session.close"));
        if (x.genre === "refus" && x.code === "reservee") void relireReservations();
      },
      etat: () => {},
    });
    if (nouvellePlanche) await actionsMenu.creer(t("planche.session.planche", { nom: r.valeur.session.nom }), null, suivi.dessin);
    suiviSessionRef.current?.arreter();
    suiviSessionRef.current = suivi;
    const plancheLocale = indexRef.current.courante;
    setSessionUi({ projet, session: r.valeur.session, participants: r.valeur.participants.map((p) => ({ ...p, connecte: !!p.connecte })), moi: null, droit: r.valeur.droit, canal: "connexion", membres: null, plancheLocale });
    setReservationsSession(lireReservations(r.valeur.reservations));
    canalSessionRef.current?.quitter();
    const canal = new CanalDessin((m) => recevoirCanalRef.current(m), (e) => {
      if (canalSessionRef.current !== canal) return;
      if (e === "ferme") return sortirSession(t("planche.session.retire"));
      majSession((x) => ({ ...x, canal: e }));
      if (e === "reconnexion") setMessage(t("planche.session.hors-connexion"));
    });
    canalSessionRef.current = canal;
    canal.rejoindre(sessionId);
    if (r.valeur.session.hoteId !== undefined) void chargerMembresSession(projet.id);
    if (!nouvellePlanche) poserDessinSession(suivi.dessin, []);
    return true;
  };
  const chargerMembresSession = async (projet: string) => {
    const r = await apiSession.membres(projet);
    majSession((x) => (x.projet.id === projet ? { ...x, membres: r.genre === "ok" ? r.valeur : [] } : x));
  };

  /** Hors session : projets où l'on peut ouvrir une session, sessions où l'on est invité. */
  const chargerHorsSession = async () => {
    setEtatHorsSession({ genre: "chargement" });
    const p = await apiSession.projets();
    if (p.genre !== "ok") {
      setSesErreur(motifRefus(p));
      return setEtatHorsSession({ genre: "hors-session", projets: [], invitations: [] });
    }
    const invitations: SessionInvitee[] = [];
    for (const projet of p.valeur) {
      const r = await apiSession.sessions(projet.id);
      if (r.genre !== "ok") continue;
      if (!r.valeur.actif) return setEtatHorsSession({ genre: "inactif" });
      for (const session of r.valeur.sessions) invitations.push({ projet, session });
    }
    setEtatHorsSession({ genre: "hors-session", projets: p.valeur, invitations });
    if (!sesProjet) setSesProjet(p.valeur.find((x) => x.ecrit)?.id ?? "");
  };
  // Famille F12, lot 1 : matières du modèle (porte Maj+M). Remplacer et Sélectionner agissent sur la matière choisie
  // pour la Peinture ; sans matière choisie, le panneau s'ouvre et le dit.
  const [matDemande, setMatDemande] = useState<EditionMatiere | null>(null);
  const apercuMatDepartRef = useRef<readonly string[] | null>(null);
  const selectionnerMatiere = (id: string) => {
    apercuMatDepartRef.current = null;
    const ids = elementsDeMatiere(histRef.current.present.modele, id, dansRef.current);
    setSelection(ids);
    const nom = histRef.current.present.modele.annotations?.materiaux[id]?.nom ?? id;
    setMessage(t("planche.matieres.selectionnes", { n: String(ids.length), nom }));
    rafraichir();
  };
  const executerMatiere = (id: IdCommandeMatiere) => {
    if (id === "materiaux") return setPanneau(panneau === "materiaux" ? null : "materiaux");
    if (id === "remplacer-materiau" && readOnly) return;
    const courant = materiauRef.current;
    if (!courant || !histRef.current.present.modele.annotations?.materiaux[courant]) {
      setPanneau("materiaux");
      return setMessage(t("planche.matieres.aucune-choisie"));
    }
    if (id === "selectionner-materiau") return selectionnerMatiere(courant);
    setPanneau("materiaux");
    setMatDemande({ genre: "remplacer", id: courant });
  };
  const executerSession = () => {
    if (panneau === "session-dessin") return setPanneau(null);
    setPanneau("session-dessin");
    setSesErreur(null);
    setSesNote(null);
    if (!sessionUiRef.current) void chargerHorsSession();
    else void chargerMembresSession(sessionUiRef.current.projet.id);
  };
  const ouvrirSession = async () => {
    const projet = etatHorsSession.genre === "hors-session" ? etatHorsSession.projets.find((x) => x.id === sesProjet) : undefined;
    if (!projet || sesOccupe) return;
    setSesOccupe(true);
    setSesErreur(null);
    try {
      const nom = nomAffiche(plancheDe(indexRef.current));
      const r = await apiSession.ouvrir(projet.id, { plancheId: indexRef.current.courante, nom: nom.slice(0, 120), modele: histRef.current.present.modele, requestId: nouvelIdRequete("ouvrir") });
      if (r.genre !== "ok") return setSesErreur(motifRefus(r));
      if (await entrerSession(projet, r.valeur.session.id, false)) {
        const note = t("planche.session.ouverte", { nom: r.valeur.session.nom });
        setSesNote(note);
        setMessage(note);
      }
    } finally {
      setSesOccupe(false);
    }
  };
  const rejoindreSession = async (x: SessionInvitee) => {
    if (sesOccupe) return;
    setSesOccupe(true);
    setSesErreur(null);
    try {
      if (await entrerSession(x.projet, x.session.id, true)) {
        const note = t("planche.session.rejointe", { nom: x.session.nom, planche: t("planche.session.planche", { nom: x.session.nom }) });
        setSesNote(note);
        setMessage(note);
      }
    } finally {
      setSesOccupe(false);
    }
  };
  /** Geste de l'hôte sur la liste des participants ; la liste revient aussi par le canal. */
  const geste = async (f: () => Promise<{ genre: string } & ({ genre: "ok"; valeur: unknown } | RefusSession)>) => {
    if (sesOccupe) return;
    setSesOccupe(true);
    setSesErreur(null);
    try {
      const r = await f();
      if (r.genre !== "ok") return setSesErreur(motifRefus(r as RefusSession));
      const participants = (r as { valeur?: { participants?: SessionEnCours["participants"] } }).valeur?.participants;
      if (participants) majSession((s) => ({ ...s, participants: participants.map((p) => ({ ...p, connecte: s.participants.find((q) => q.userId === p.userId)?.connecte ?? false })) }));
    } finally {
      setSesOccupe(false);
    }
  };
  const inviterSession = async () => {
    const s = sessionUiRef.current;
    if (!s || !sesInvite) return;
    await geste(() => apiSession.inviter(s.projet.id, s.session.id, sesInvite));
    setSesInvite("");
    setSesNote(t("planche.session.invite"));
  };
  const arreterSession = async () => {
    const s = sessionUiRef.current;
    if (!s || sesOccupe) return;
    setSesOccupe(true);
    try {
      const r = await apiSession.clore(s.projet.id, s.session.id);
      if (r.genre !== "ok") return setSesErreur(motifRefus(r));
      sortirSession(t("planche.session.close"));
      void chargerHorsSession();
    } finally {
      setSesOccupe(false);
    }
  };
  const quitterSessionUi = async () => {
    const s = sessionUiRef.current;
    if (!s) return;
    if (s.moi && s.moi !== s.session.hoteId) await apiSession.retirer(s.projet.id, s.session.id, s.moi);
    sortirSession(t("planche.session.quittee"));
    void chargerHorsSession();
  };
  // Une autre Planche ouverte ici : la session est quittée (la Planche de la session reste dans ce navigateur).
  useEffect(() => {
    const s = sessionUiRef.current;
    if (s && indexPlanches.courante !== s.plancheLocale) sortirSession(t("planche.session.quittee"));
  }, [indexPlanches.courante]); // eslint-disable-line react-hooks/exhaustive-deps
  // Départ de la page : canal fermé.
  useEffect(() => () => { suiviSessionRef.current?.arreter(); canalSessionRef.current?.quitter(); }, []);

  // Opération faite ici : part à la session (droit de dessiner et connexion vérifiés par la lecture seule de la Planche).
  operationSessionRef.current = (avant, apres, libelle) => {
    const s = sessionUiRef.current;
    if (!s || s.droit !== "dessine") return;
    suiviSessionRef.current?.operer(libelle, avant, apres);
  };
  // Annuler / Rétablir en session : ses propres opérations seulement, une fois enregistrées.
  annulerSessionRef.current = (retablir) => {
    const s = sessionUiRef.current;
    const suivi = suiviSessionRef.current;
    if (!s || !suivi) return false;
    if (lectureSession) { setMessage(s.droit !== "dessine" ? t("planche.session.lecture") : t("planche.session.hors-connexion")); return true; }
    if (!s.moi || suivi.enAttente) { setMessage(t("planche.session.attente")); return true; }
    const o = retablir ? operationARetablirSession(suivi.operations, s.moi) : operationAAnnulerSession(suivi.operations, s.moi);
    if (!o) { setMessage(t(retablir ? "planche.session.retablir.rien" : "planche.session.annuler.rien")); return true; }
    const origine = retablir ? suivi.operations.find((x) => x.seq === o.annule)?.libelle ?? o.libelle : o.libelle;
    const libelle = t(retablir ? "planche.session.operation.retablie" : "planche.session.operation.annulee", { operation: origine });
    if (!suivi.annuler(o, libelle)) { setMessage(t("planche.session.attente")); return true; }
    abandonnerOperation();
    setMessage(libelle);
    return true;
  };
  // Vue de l'outil : curseur, inférence visée, saisie de Mesures et tracé en cours partent par le canal.
  vueOutilSessionRef.current = (v) => {
    const canal = canalSessionRef.current;
    const s = sessionUiRef.current;
    if (!canal || !s) return;
    const inf = v.inference;
    if (!inf) canal.poserCurseur(null);
    else canal.poserCurseur({ point: inf.point, ...(inf.type !== "aucune" ? { inference: inf.type } : {}), ...(texteRef.current?.statut === "frappe" && texteRef.current.texte ? { saisie: texteRef.current.texte } : {}), outil: outilRef.current });
    if (s.droit !== "dessine") return canal.poserTrace(null);
    const face = v.apercu.faces.find((f) => f.length >= 3);
    const ligne = v.apercu.lignes.find((l) => l.length >= 2);
    canal.poserTrace(face ? { genre: "volume", points: face } : ligne ? { genre: "trait", points: ligne } : null);
  };
  // Curseurs et tracés des autres, dessinés dans la vue.
  useEffect(() => {
    const s = sessionUi;
    if (!s) return vueRef.current?.poserParticipants([]);
    const langue = LANGUE_INTERFACE === "en" ? "en" : "fr";
    vueRef.current?.poserParticipants(
      s.participants
        .filter((p) => p.userId !== s.moi && p.connecte && distants[p.userId])
        .map((p) => {
          const d = distants[p.userId]!;
          const lib = d.curseur?.inference ? LIBELLES_INFERENCE[d.curseur.inference as TypeInference] : undefined;
          return {
            userId: p.userId,
            nom: p.nom,
            couleur: couleursSession.get(p.userId) ?? "rgb(71, 85, 105)",
            point: d.curseur?.point ?? null,
            inference: lib ? lib[langue] : d.curseur?.inference ?? null,
            saisie: d.curseur?.saisie ? t("planche.session.mesures", { valeur: d.curseur.saisie }) : null,
            trace: d.trace ?? null,
          };
        }),
    );
  }, [sessionUi, distants, couleursSession]);
  // --- Réduire le maillage (cas 4, lot C1, suite point 4 : D3-F15b-001 ; « Ok » de Roch sur 18a et 18c) -------------
  const [reduirePart, setReduirePart] = useState("20");
  const [reduireEcart, setReduireEcart] = useState("5");
  const [reduireAngle, setReduireAngle] = useState("30");
  const [issueReduction, setIssueReduction] = useState<{ cle: string; issue: IssueReduction | null } | null>(null);
  /** Objet seul choisi dans le contexte ouvert (groupe ou composant). */
  const objetAReduire = (() => {
    const s = vue.selection ?? [];
    if (s.length !== 1) return null;
    let c: ReturnType<typeof contexteDe>;
    try {
      c = contexteDe(hist.present.modele, dans);
    } catch {
      return null;
    }
    return c.occurrences[s[0]!] ? s[0]! : null;
  })();
  const optionsReduction = (() => {
    const part = lireNombreSaisi(reduirePart);
    const ecart = lireNombreSaisi(reduireEcart);
    const angle = lireNombreSaisi(reduireAngle);
    return part === null || ecart === null || angle === null ? null : { part: part / 100, ecartMax: ecart / 1000, angleVif: angle };
  })();
  const cibleReduction = useMemo(() => {
    if (panneau !== "reduire-maillage" || !objetAReduire) return null;
    return cibleReductionMaillage(hist.present.modele, objetAReduire, optionsReduction ?? { part: -1, ecartMax: 0, angleVif: 0 }, dans);
  }, [panneau, objetAReduire, hist.present.modele, dans, optionsReduction?.part, optionsReduction?.ecartMax, optionsReduction?.angleVif]); // eslint-disable-line react-hooks/exhaustive-deps
  // La clé suit le contenu lui-même (le modèle est immuable : toute modification du contenu en change l'identité), pas
  // seulement les identifiants : une modification à plusieurs sans nouvel identifiant relance le calcul et rend l'aperçu
  // précédent inapplicable.
  const cleReduction = cibleReduction?.ok && optionsReduction ? `${objetAReduire}|${optionsReduction.part}|${optionsReduction.ecartMax}|${optionsReduction.angleVif}|${revisionContenu(cibleReduction.contenu)}|${cibleReduction.echelle}` : null;
  useEffect(() => {
    if (!cleReduction || !cibleReduction?.ok || !optionsReduction) return;
    const calcul = calculerReduction(cibleReduction.contenu, cibleReduction.nom, optionsReduction, cibleReduction.occurrences, cibleReduction.echelle);
    setIssueReduction({ cle: cleReduction, issue: null });
    void calcul.issue.then((issue) => {
      if (issue) setIssueReduction({ cle: cleReduction, issue });
    });
    return () => calcul.annuler();
  }, [cleReduction]); // eslint-disable-line react-hooks/exhaustive-deps
  const issueCourante = issueReduction && issueReduction.cle === cleReduction ? issueReduction.issue : null;
  const resultatReduction: ResultatApercuReduction | null = cibleReduction && !cibleReduction.ok ? cibleReduction : issueCourante?.genre === "fini" ? issueCourante.resultat : null;
  const apercuReduction = resultatReduction ? (resultatReduction.ok ? resultatReduction : (resultatReduction.apercu ?? null)) : null;
  const mmTexte = (x: number) => (Math.round(x * 10) / 10).toFixed(1).replace(".", SEPARATEUR_DECIMAL);
  const erreurReduction = (() => {
    if (!objetAReduire) return null;
    if (!optionsReduction) return t("planche.reduire-maillage.erreur.reglage");
    if (issueCourante?.genre === "trop-long") return t("planche.reduire-maillage.erreur.trop-long");
    if (issueCourante?.genre === "erreur") return t("planche.reduire-maillage.erreur.calcul", { message: issueCourante.message });
    if (!resultatReduction || resultatReduction.ok) return null;
    if (resultatReduction.erreur === "ecart") return t("planche.reduire-maillage.erreur.ecart", { ecart: mmTexte((resultatReduction.apercu?.ecart ?? 0) * 1000), max: mmTexte(optionsReduction.ecartMax * 1000) });
    return t(`planche.reduire-maillage.erreur.${resultatReduction.erreur}`);
  })();
  // Refus d'écart (18c) dit aussi dans la barre d'état, comme dans la maquette 4b.
  const refusEcartTexte = resultatReduction && !resultatReduction.ok && resultatReduction.erreur === "ecart" && optionsReduction ? t("planche.reduire-maillage.refus.ecart", { ecart: mmTexte((resultatReduction.apercu?.ecart ?? 0) * 1000), max: mmTexte(optionsReduction.ecartMax * 1000) }) : null;
  useEffect(() => {
    if (panneau === "reduire-maillage" && refusEcartTexte) setMessage(refusEcartTexte);
  }, [refusEcartTexte]); // eslint-disable-line react-hooks/exhaustive-deps
  const executerReductionMaillage = () => {
    if (panneau === "reduire-maillage") return setPanneau(null);
    setPanneau("reduire-maillage");
    const d = disponibiliteReductionMaillage({ objets: objetAReduire ? 1 : 0, autres: (vue.selection?.length ?? 0) - (objetAReduire ? 1 : 0), lecture: readOnly });
    setMessage(d.disponible ? t("planche.reduire-maillage.intro") : t(d.motif ?? "planche.reduire-maillage.motif.selection"));
  };
  const validerReduction = () => {
    const r = resultatReduction;
    if (!r?.ok || !objetAReduire || !optionsReduction) return;
    const occ = objetAReduire;
    const nom = cibleReduction?.ok ? cibleReduction.nom : "";
    const message = t("planche.reduire-maillage.fait", { nom, avant: String(r.facesAvant), apres: String(r.facesApres), part: String(Math.round(optionsReduction.part * 100)), ecart: mmTexte(r.ecart * 1000), vives: String(r.aretesVivesGardees) });
    operer(t("planche.reduire-maillage.operation"), (m, d) => ({ modele: appliquerReductionMaillage(m, occ, r, optionsReduction.angleVif, d), selection: [occ], message }));
    setPanneau(null);
  };
  // --- Tableau des menuiseries (famille F07, lot 2 : D4-F5-008, point 25) ------------------------------------------------
  // Lecture seule du modèle : une ligne par baie des murs. La baie montrée est un état de la vue, hors historique.
  const [baieMontree, setBaieMontree] = useState<{ readonly mur: string; readonly repere: string } | null>(null);
  const lignesMenuiseriesUi = panneau === "menuiseries" ? lignesMenuiseries(hist.present.modele) : [];
  const executerMenuiseries = () => {
    if (panneau === "menuiseries") return setPanneau(null);
    setPanneau("menuiseries");
    setBaieMontree(null);
    setMessage(t("planche.menuiseries.statut", { nombre: String(lignesMenuiseries(hist.present.modele).length) }));
  };
  const montrerBaie = (l: LigneMenuiserie | null) => {
    setBaieMontree(l ? { mur: l.mur, repere: l.repere } : null);
    const n = String(lignesMenuiseries(hist.present.modele).length);
    setMessage(l ? t("planche.menuiseries.statut.montree", { nombre: n, repere: l.repere }) : t("planche.menuiseries.statut", { nombre: n }));
  };
  const selectionnerMursHotes = (lignes: readonly LigneMenuiserie[]) => {
    if (cheminRef.current.length > 0) return setMessage(t("planche.menuiseries.selection.ailleurs"));
    const occurrences = [...new Set(lignes.map((l) => l.occurrence))];
    setSelection(occurrences);
    rafraichir();
    setMessage(t("planche.menuiseries.selection", { nombre: String(occurrences.length) }));
  };
  const exporterMenuiseries = (lignes: readonly LigneMenuiserie[]) => {
    const csv = csvMenuiseries(lignes, {
      entetes: (["repere", "niveau", "genre", "largeur", "hauteur", "allege", "vantaux", "main", "poussee", "mur", "type", "epaisseur"] as const).map((c) => t(`planche.menuiseries.csv.${c}`)),
      genre: { fenetre: t("planche.menuiseries.genre.fenetre"), porte: t("planche.menuiseries.genre.porte"), "porte-fenetre": t("planche.menuiseries.genre.porte-fenetre"), ouverture: t("planche.menuiseries.genre.ouverture") },
      cote: { gauche: t("planche.menuiseries.cote.gauche"), droite: t("planche.menuiseries.cote.droite") },
    });
    telechargerFichier(new Blob([csv], { type: "text/csv;charset=utf-8" }), `${t("planche.menuiseries.fichier")}.csv`);
    setMessage(t("planche.menuiseries.exporte", { nombre: String(lignes.length) }));
  };
  // Baie montrée dans la vue : contour de son trou, recalculé quand le modèle change ; effacée hors du panneau ou si la
  // baie n'existe plus.
  useEffect(() => {
    const m = hist.present.modele;
    const w = baieMontree && panneau === "menuiseries" ? m.annotations?.murs?.[baieMontree.mur] : undefined;
    const b = w?.baies?.find((x) => x.id === baieMontree?.repere);
    const tr = w && b ? traceBaie(m, w, b) : null;
    vueRef.current?.poserBaieMontree(tr && b ? { trou: tr.trou, repere: b.id } : null);
  }, [baieMontree, panneau, hist.present.modele]);
  const cleMur = (m: { epaisseur: string; hauteur: string }, reference: string) => `${m.epaisseur}|${m.hauteur}|${reference}`;
  const cleBaie = (b: SaisieBaieBarre) => `${b.genre}|${b.largeur}|${b.hauteur}|${b.allege}|${b.vantaux}`;
  const poserElement = (e: ElementLu) => {
    if (readOnly) return;
    const pose = poseDeElement(e);
    const m = (x: number) => texteSaisieMetres(x, SEPARATEUR_DECIMAL);
    if (pose.outil === "mur") {
      const saisie = { epaisseur: m(pose.epaisseur), hauteur: m(pose.hauteur), couches: "", type: "" };
      setSaisieMur(saisie);
      choisirOutil("mur");
      configurerOutil("reference", pose.reference);
      setElementPose({ outil: "mur", nom: e.nom, version: e.version, cle: cleMur(saisie, pose.reference) });
    } else {
      const saisie: SaisieBaieBarre = { genre: pose.genre, largeur: m(pose.largeur), hauteur: m(pose.hauteur), allege: m(pose.allege), vantaux: pose.vantaux };
      setSaisieBaie(saisie);
      choisirOutil("baie");
      setElementPose({ outil: "baie", nom: e.nom, version: e.version, cle: cleBaie(saisie) });
    }
    setMessage(t("planche.bibliotheque.pret", { nom: e.nom }));
  };
  /** Mention de l'élément dans la barre de l'outil : seulement si les valeurs sont encore celles de l'élément. */
  const mentionElement = (outil: "mur" | "baie"): string | null => {
    if (!elementPose || elementPose.outil !== outil || outilId !== outil) return null;
    const cle = outil === "mur" ? cleMur(saisieMur, referenceMur()) : cleBaie(saisieBaie);
    return cle === elementPose.cle ? `${elementPose.nom} · v${elementPose.version}` : null;
  };
  // --- Télémètre laser (cas 4, lot C1, étape 3 : D1-F19-028) ---------------------------------------------------------
  const executerTelemetre = () => {
    setPanneau("telemetre");
    if (liaisonTelemetreRef.current) {
      liaisonTelemetreRef.current.deconnecter();
      return;
    }
    setMessageTelemetre(null);
    void (async () => {
      const [profils, services] = await Promise.all([lireProfilsTelemetre(), lireServicesTelemetre()]);
      if (!plancheMonteeRef.current) return;
      if (profils === null) return setMessageTelemetre(t("planche.telemetre.erreur.lecture"));
      const r = await associerTelemetre(
        profils,
        services,
        (canal, trame) => {
          const profil = profilTelemetreRef.current;
          if (!profil || profil.service !== canal.service || profil.caracteristique !== canal.caracteristique) {
            // Appareil sans profil (ou autre caractéristique) : la trame sert à l'apprentissage, jamais à Mesures.
            const numero = ++numeroTrameRef.current;
            setEtatTelemetre((e) => ({ ...e, trame: { canal, octets: trame.slice(), numero } }));
            return;
          }
          // La trame sert aussi à vérifier un format saisi pendant que le profil est en usage (revue de #563).
          const numero = ++numeroTrameRef.current;
          setEtatTelemetre((e) => ({ ...e, trame: { canal, octets: trame.slice(), numero } }));
          const tir = decoderTir(profil, trame);
          if (!tir.ok) return setMessageTelemetre(t(`planche.telemetre.erreur.${tir.motif}`));
          // Valeur montrée au millimètre ; la longueur relevée est celle que Mesures transmet.
          const valeur = `${virgule(tir.metres, 3)} m`;
          tirTelemetreRef.current = { texte: valeur, metres: Number(tir.metres.toFixed(3)) };
          setTexte({ texte: valeur, statut: "frappe" });
          setEtatTelemetre((e) => ({ ...e, dernierTir: valeur }));
          setMessageTelemetre(null);
          setMessage(t("planche.telemetre.tir-recu", { valeur }));
        },
        () => {
          liaisonTelemetreRef.current = null;
          profilTelemetreRef.current = null;
          tirTelemetreRef.current = null;
          setEtatTelemetre(ETAT_TELEMETRE_INITIAL);
          setMessage(t("planche.telemetre.fin"));
        },
      );
      if (!plancheMonteeRef.current) {
        if (r.ok) r.liaison.deconnecter();
        return;
      }
      if (!r.ok) return setMessageTelemetre(t(`planche.telemetre.erreur.${r.erreur}`));
      liaisonTelemetreRef.current = r.liaison;
      profilTelemetreRef.current = r.liaison.profil;
      numeroTrameRef.current = 0;
      const appareil = r.liaison.appareil || t("planche.telemetre.sans-nom");
      setEtatTelemetre({ ...ETAT_TELEMETRE_INITIAL, connecte: true, appareil, profil: r.liaison.profil, canaux: r.liaison.canaux });
      setMessage(t(r.liaison.profil ? "planche.telemetre.associe" : "planche.telemetre.associe-inconnu", { appareil }));
    })();
  };
  // Profil appris sur deux tirs ou saisi depuis la notice : rangé en base (la source est écrite par le serveur), puis en
  // usage aussitôt. Appareil sans nom : le profil ne pourrait pas le reconnaître ensuite, il sert à cette connexion.
  const enregistrerTelemetre = (lecture: LectureTrame, canal: CanalTelemetre, origine: "appris" | "saisi") => {
    const liaison = liaisonTelemetreRef.current;
    if (!liaison) return;
    void (async () => {
      const profil = liaison.nom
        ? await enregistrerProfilTelemetre({ nom: liaison.nom, service: canal.service, caracteristique: canal.caracteristique, lecture, origine })
        : { id: "", fabricant: "", modele: "", prefixeNom: "", ...canal, ...lecture, source: t("planche.telemetre.profil-local") };
      if (!plancheMonteeRef.current || liaisonTelemetreRef.current !== liaison) return;
      if (!profil) return setMessageTelemetre(t("planche.telemetre.erreur.enregistrement"));
      profilTelemetreRef.current = profil;
      setMessageTelemetre(null);
      setEtatTelemetre((e) => ({ ...e, profil, canaux: e.canaux, trame: null }));
      setMessage(t("planche.telemetre.profil-enregistre"));
    })();
  };
  const oublierTelemetre = () => {
    const profil = profilTelemetreRef.current;
    if (!profil) return;
    void (async () => {
      const ok = profil.id ? await oublierProfilTelemetre(profil.id) : true;
      if (!plancheMonteeRef.current) return;
      if (!ok) return setMessageTelemetre(t("planche.telemetre.erreur.oubli"));
      liaisonTelemetreRef.current?.deconnecter();
      setMessage(t("planche.telemetre.profil-oublie"));
    })();
  };
  const ajouterServiceTelemetreUi = (service: string) => {
    void (async () => {
      const ok = await ajouterServiceTelemetre(service);
      if (!plancheMonteeRef.current) return;
      setMessageTelemetre(t(ok ? "planche.telemetre.service-ajoute" : "planche.telemetre.erreur.service"));
    })();
  };
  const executerNuage = (id: IdCommandeNuage) => {
    setPanneau("nuage");
    if (id === "nuage" || !disponibiliteCommandeNuage(id).disponible) return;
    const r = ajusterPlan(choisisNuage);
    if (!r.ok) {
      setResultatNuage(null);
      return setErreurNuage(t(`planche.nuage.erreur.${r.erreur}`));
    }
    setErreurNuage(null);
    setResultatNuage(t("planche.nuage.resultat", { n: String(r.points), moyen: String(Math.round(r.ecartMoyen * 1000)), max: String(Math.round(r.ecartMax * 1000)) }));
  };
  const ficheNuage = nuageCourant
    ? {
        fichier: t("planche.nuage.fichier.valeur", { nom: nuageCourant.nom }),
        points: t("planche.nuage.points.valeur", { total: nuageCourant.nuage.points.toLocaleString(LOCALE), affiches: (luNuage && typeof luNuage === "object" ? luNuage.points.length / 3 : 0).toLocaleString(LOCALE) }),
        unite: t("planche.nuage.unite.valeur", { unite: t(`planche.nuage.unite.${(Object.entries(ECHELLES_UNITE).find(([, e]) => Math.abs(e - nuageCourant.echelle) < 1e-12)?.[0] ?? "m") as UniteReference}`) }),
      }
    : null;
  const texteBoiteNuage = boiteNuage ? t("planche.nuage.boite", { l: (boiteNuage.xmax - boiteNuage.xmin).toLocaleString(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), h: (boiteNuage.ymax - boiteNuage.ymin).toLocaleString(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), n: (trancheCourante.length / 3).toLocaleString(LOCALE) }) : null;
  const executerRedr = (id: IdCommandeRedressement) => {
    setPanneau("redressement");
    if (id === "redresser-photo") return photoRedr ? undefined : importRedrRef.current?.click();
    if (!disponibiliteCommandeRedr(id).disponible) return;
    if (id === "effacer-points-redressement") {
      setPointsRedr([]);
      return setSaisieRedr((s) => ({ ...s, controles: [] }));
    }
    void poserRedressee();
  };
  const executerTravaux = (id: IdCommandeTravaux) => {
    setPanneau("statut-travaux");
    if (id === "statut-travaux" || !disponibiliteCommandeTravaux(id).disponible) return;
    const statut: StatutTravaux = id === "statut-existant" ? "existant" : id === "statut-a-demolir" ? "a-demolir" : "projete";
    const ids = occurrencesSelectionnees();
    const retirer = statutCommunSelection() === statut;
    const libelle = t(`planche.travaux.${id}`);
    const message = t(retirer ? "planche.travaux.note.retire" : "planche.travaux.note.pose", { nombre: String(ids.length), statut: t(`planche.travaux.court.${id}`) });
    setNoteTravaux(message);
    operer(libelle, (m) => ({ modele: statuerOccurrences(m, ids, retirer ? null : statut, o()).modele, message }));
  };
  const etatReperes = () => ({ contexte: histContexte.courant, precedents: histContexte.precedents.length, face: faceMonde() !== null, objet: occurrencesSelectionnees().length > 0, lecture: readOnly });
  const [origineOuverte, setOrigineOuverte] = useState(false);
  /** Revue Codex de #303 : chemin complet de chaque objet sélectionné (l'instance ouverte, pas la première rencontrée). */
  const cheminsSelection = (): Record<string, string[]> => Object.fromEntries(occurrencesSelectionnees().map((id) => [id, [...cheminRef.current, id]]));
  ouvrirOrigineRef.current = () => {
    setPanneau(null);
    setOrigineOuverte(true);
  };
  const apercuOrigine = useCallback((r: { origine: Vec3; x: Vec3; y: Vec3; z: Vec3 } | null) => vueRef.current?.poserApercuRepere(r), []);
  const appliquerOrigine = (opts: OptionsOrigine) => {
    const { resultat } = changerOrigineLot(histRef.current.present.modele, occurrencesSelectionnees(), opts, cheminsSelection());
    if (!resultat.ok) {
      setMessage(resultat.motif);
      return;
    }
    appliquer({ etat: null, modele: resultat.modele }, t("planche.origine.operation"));
    setMessage(t("planche.origine.fait", { touchees: String(resultat.apercus.reduce((n, a) => n + a.touchees, 0)) }));
    setOrigineOuverte(false);
  };
  const vueNormaleAuPlan = () => {
    const v = vueRef.current;
    if (!v) return;
    const pl = planDuContexte(histContexteRef.current.courant);
    const etat = v.etatCamera();
    const d = Math.max(3, Math.hypot(etat.position.x - etat.cible.x, etat.position.y - etat.cible.y, etat.position.z - etat.cible.z));
    // Cible ramenée sur le plan (la vue reste sur ce que l'on regardait) ; la caméra seule bouge (§ 4.2).
    const k = (etat.cible.x - pl.origine.x) * pl.normale.x + (etat.cible.y - pl.origine.y) * pl.normale.y + (etat.cible.z - pl.origine.z) * pl.normale.z;
    const cible = { x: etat.cible.x - pl.normale.x * k, y: etat.cible.y - pl.normale.y * k, z: etat.cible.z - pl.normale.z * k };
    v.appliquerScene({ position: { x: cible.x + pl.normale.x * d, y: cible.y + pl.normale.y * d, z: cible.z + pl.normale.z * d }, cible, champDeVision: etat.champDeVision, projection: etat.projection });
    setMessage(t("planche.reperes.vue-normale.fait"));
  };
  const executerRepere = (id: IdCommandeRepere) => {
    const d = disponibiliteRepere(id, etatReperes());
    if (!d.disponible) {
      setMessage(t(d.motif ?? "planche.reperes.motif.face"));
      return;
    }
    const courant = histContexteRef.current.courant;
    if (id === "choisir-repere") {
      afficherBarreReperes(true);
      setDemandeListeReperes((n) => n + 1);
    } else if (id === "aligner-repere") alignerAxes();
    else if (id === "pivoter-repere") {
      afficherBarreReperes(true);
      setDemandeInspecteurReperes((n) => n + 1);
    } else if (id === "plan-de-travail") changerContexte({ ...courant, plan: planSuivant(courant.plan) });
    else if (id === "verrouiller-plan") changerContexte({ ...courant, verrou: !courant.verrou });
    else if (id === "vue-normale-plan") vueNormaleAuPlan();
    else if (id === "repere-precedent") {
      const h = contextePrecedent(histContexteRef.current);
      if (h) poserContextes(h);
    } else if (id === "repere-modele") changerContexte(CONTEXTE_MODELE);
    else if (id === "affichage-axes") majOptions({ axes: !(vueRef.current?.lireOptions().axes ?? true) });
    else if (id === "enregistrer-repere") {
      setPanneau("reperes");
      setDemandeEnregistrerRepere((n) => n + 1);
    } else if (id === "gerer-reperes") setPanneau("reperes");
    else if (id === "origine-composant") ouvrirOrigineRef.current();
    rafraichir();
  };
  // ——— Chantier Axes (AX-3) : repères enregistrés — mutations du document (un pas d'historique chacune).
  const [demandeEnregistrerRepere, setDemandeEnregistrerRepere] = useState(0);
  const muterReperes = (r: { ok: true; modele: typeof hist.present.modele; id: string } | { ok: false; erreur: string }, operation: CleMessage): string | null => {
    if (!r.ok) return r.erreur;
    if (readOnly) return null;
    appliquer({ etat: null, modele: r.modele }, t(operation));
    return null;
  };
  const activerRepereEnregistre = (id: string) => {
    const r = histRef.current.present.modele.annotations?.reperes?.[id];
    if (r) changerContexte(contexteEnregistre(histContexteRef.current.courant, r));
  };
  const enregistrerRepereNouveau = (nom: string): string | null => {
    const c = histContexteRef.current.courant;
    const r = enregistrerRepere(histRef.current.present.modele, nom, repereDuContexte(c));
    const e = muterReperes(r, "planche.reperes.operation.enregistrer");
    if (!e && r.ok) activerRepereEnregistre(r.id);
    return e;
  };
  const enregistrerModificationsRepere = (): string | null => {
    const c = histContexteRef.current.courant;
    if (c.source.genre !== "temporaire" || !c.source.depuis) return null;
    const r = mettreAJourRepere(histRef.current.present.modele, c.source.depuis.id, repereDuContexte(c));
    const e = muterReperes(r, "planche.reperes.operation.maj");
    if (!e && r.ok) activerRepereEnregistre(r.id);
    return e;
  };
  const etatRepere = etatRepereActif(histContexte.courant, hist.present.modele);
  const nomActifRepere = nomRepereActif(histContexte.courant, hist.present.modele.annotations?.reperes ?? {}, t);
  const origineReperes = (o: Vec3): string | null => {
    const courant = histContexteRef.current.courant;
    const r = deplacerOrigine(repereDuContexte(courant), o);
    if (!r.ok) return r.message;
    changerContexte(contexteTemporaire(courant, r.repere));
    return null;
  };
  const pivoterReperes = (axe: NomAxe, base: BaseAxe, degres: number): string | null => {
    const courant = histContexteRef.current.courant;
    const r = pivoterRepere(repereDuContexte(courant), axe, base, (degres * Math.PI) / 180);
    if (!r.ok) return r.message;
    changerContexte(contexteTemporaire(courant, r.repere));
    return null;
  };
  /** Ligne d'état du contexte de travail (§ 4.1) : décrit l'état réel, mise à jour avant la saisie suivante. */
  const ligneReperes = t("planche.reperes.etat", {
    repere: `${nomActifRepere}${etatRepere === "modifie" ? ` (${t("planche.reperes.modifie")})` : ""}`,
    plan: libellePlan(histContexte.courant),
    portee: t(histContexte.courant.source.genre === "modele" ? "planche.reperes.portee.modele" : "planche.reperes.portee.travail"),
    unite: "m",
  });
  const verrouInapplicable = histContexte.courant.verrou && !verrouApplicable(outilId) ? t("planche.reperes.verrou.inapplicable", { outil: libelleOutil(outilId) }) : null;

  /** Lot 9 : exécution d'une entrée du registre au clavier, après la disponibilité de sa famille (mêmes motifs qu'ailleurs). */
  executerCommandeRef.current = (c: EntreeRegistre) => {
    if (masqueesRef.current.has(`commande:${c.id}`)) return;
    // Le clavier et les menus emploient la même disponibilité et la même exécution que la liste Outils.
    // Les commandes historiques sans entrée dans cette liste gardent leur comportement, sans polluer les récentes.
    const commande = commandesListe.find(({ id }) => id === c.id);
    if (commande) {
      // Un raccourci refusé explique le motif sans exécuter ni enregistrer la commande.
      if (commande.motif) setMessage(commande.motif);
      else commande.executer();
      return;
    }
    const s = etatSelectionObjets();
    if (c.famille === "repere") {
      executerRepere(c.id as IdCommandeRepere);
      return;
    }
    if (c.famille === "objet") {
      const id = c.id as IdCommandeObjet;
      if (disponibiliteObjet(id, s).disponible) executerObjet(id);
    } else if (c.famille === "navigateur") {
      const id = c.id as IdCommandeNavigateur;
      if (disponibiliteNavigateur(id, s).disponible) executerNavigateur(id);
    } else if (c.famille === "vue") {
      const id = c.id as IdCommandeVue;
      if (disponibiliteVue(id, etatVue()).disponible) executerVue(id);
    } else if (c.famille === "debit") executerDebit(c.id as IdCommandeDebit);
    else if (c.famille === "piece") executerPiece(c.id as IdCommandePiece);
    else if (c.famille === "controle") executerControle(c.id as IdCommandeControle);
    else if (c.famille === "dynamique") executerDynamique(c.id as IdCommandeDynamique);
    else if (c.famille === "emplacement" && COMMANDES_SOLEIL.some((x) => x.id === c.id)) executerSoleil(c.id as IdCommandeSoleil);
    else if (c.famille === "emplacement" && (c.id === "terrain-site" || c.id === "altitude-terrain" || c.id === "grille-cotes-terrain")) executerTerrain(c.id);
    else if (c.famille === "emplacement") executerEmplacement(c.id as IdCommandeEmplacement);
    else if (c.famille === "scripts") executerScripts(c.id as IdCommandeScripts);
    else if (c.famille === "numerotation") executerNumerotation(c.id as IdCommandeNumerotation);
    else if (c.famille === "niveau") executerNiveau(c.id as IdCommandeNiveau);
    else if (c.famille === "local") executerLocal(c.id as IdCommandeLocal);
    else if (c.famille === "plan") executerPlan(c.id as IdCommandePlan);
    else if (c.famille === "feuille") executerFeuille(c.id as IdCommandeFeuille);
    else if (c.famille === "reserve") executerReserve(c.id as IdCommandeReserve);
    else if (c.famille === "enveloppe") executerEnveloppe(c.id as IdCommandeEnveloppe);
    else if (c.famille === "consultation") executerConsultation(c.id as IdCommandeConsultation);
    else if (c.famille === "fond") executerFond(c.id as IdCommandeFond);
    else if (c.famille === "reference") executerReference(c.id as IdCommandeReference);
    else if (c.famille === "pdf") executerPdf(c.id as IdCommandePdf);
    else if (c.famille === "dxf") executerDxf(c.id as IdCommandeDxf);
    else if (c.famille === "travaux") executerTravaux(c.id as IdCommandeTravaux);
    else if (c.famille === "ifc") void executerIfc(c.id as IdCommandeIfc);
    else if (c.famille === "fabricant") executerFabricant(c.id as IdCommandeFabricant);
    else if (c.famille === "kml") executerKml(c.id as IdCommandeKml);
    else if (c.famille === "redressement") executerRedr(c.id as IdCommandeRedressement);
    else if (c.famille === "visionneuse") executerVis(c.id as IdCommandeVisionneuse);
    else if (c.famille === "lot") executerLot(c.id as IdCommandeLot);
    else if (c.famille === "nuage") executerNuage(c.id as IdCommandeNuage);
    else if (c.famille === "telemetre") executerTelemetre();
    else if (c.famille === "plan-de-vol") executerVol(c.id as IdCommandePlanDeVol);
    else if (c.famille === "scene-presentation") executerScenePres(c.id as IdCommandeScenePresentation);
    else if (c.famille === "lecteur") executerLecteur();
    else if (c.famille === "publication") executerPub(c.id as IdCommandePublication);
    else if (c.famille === "bibliotheque") executerBibliotheque();
    else if (c.famille === "elevation") executerElevations();
    else if (c.famille === "type-mur") executerTypesMurs();
    else if (c.famille === "edition-mur") executerEditionMur(c.id as IdCommandeEditionMur);
    else if (c.famille === "fabrication") executerFabrication(c.id as IdCommandeFabrication);
    else if (c.famille === "session") executerSession();
    else if (c.famille === "matiere") executerMatiere(c.id as IdCommandeMatiere);
    else if (c.famille === "reseau") executerReseaux();
    else if (c.famille === "agent" && (c.id === "agents" || c.id === "propositions")) {
      setPanneau(panneauRef.current === c.id ? null : c.id);
    }
    else if (c.famille === "historique") ouvrirHistoriqueRef.current();
    else if (c.famille === "reservation") reserverRef.current();
    else if (c.famille === "reduction-maillage") executerReductionMaillage();
    else if (c.famille === "volume-batiment") executerVolumeBatiment();
    else if (c.famille === "murs-scan") executerMursScan();
    else if (c.famille === "conge") executerConge();
    else if (c.famille === "menuiserie") executerMenuiseries();
    else if (c.famille === "metre") executerMetres();
    else if (c.famille === "mur") executerMur(c.id as IdCommandeMur);
    else if (c.famille === "accrochage") executerAccrochage(c.id as IdCommandeAccrochage);
    else if (c.famille === "balise") executerBalise(c.id as IdCommandeBalise);
    else if (c.famille === "scene") executerScene(c.id as IdCommandeScene);
    else if (c.famille === "gabarit") executerGabarit(c.id as IdCommandeGabarit);
    else if (c.famille === "echange") executerEchange(c.id as IdCommandeEchange);
    else if (c.famille === "version") executerVersion(c.id as IdCommandeVersion);
    else if (c.famille === "modelisation") executerModelisation(c.id as IdCommandeModelisation);
    else if (c.famille === "lien") detacherLienSelection();
    else if (c.famille === "volume-compose") finaliserVolumeSelection();
    else if (dans !== undefined) fermerContexte(c.id as IdCommandeContexte);
  };
  etatVueRef.current = etatVue;
  etatSelectionObjetsRef.current = etatSelectionObjets;
  executerObjetRef.current = executerObjet;

  /** Commandes livrées (« Outils ▾ », favoris et regroupements de la grille) : disponibilité et exécution de leur famille. */
  const commandesListe = [
        ...COMMANDES_OBJETS.map((c) => {
          const d = disponibiliteObjet(c.id, etatSelectionObjets());
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.objets.motif.vide"), executer: () => executerObjet(c.id) };
        }),
        // Objets O-2 : Fermer / Fermer tout, grisés hors d'un groupe ou d'un composant.
        ...COMMANDES_CONTEXTE.map((c) => ({ id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: dans === undefined ? t("planche.contexte.motif") : null, executer: () => fermerContexte(c.id) })),
        // Objets O-2 : Détacher le lien (EX-UI-06), grisé sans surface liée sélectionnée.
        { id: COMMANDE_DETACHER_LIEN.id, picto: COMMANDE_DETACHER_LIEN.picto, nom: t(COMMANDE_DETACHER_LIEN.libelle), raccourci: COMMANDE_DETACHER_LIEN.raccourci, motif: lienSelectionne() ? null : t("planche.lien.motif"), executer: detacherLienSelection },
        // F04, lot 1 : Finaliser le volume composé, grisé sans volume composé fermé (et non verrouillé) sélectionné.
        { id: COMMANDE_FINALISER_VOLUME.id, picto: COMMANDE_FINALISER_VOLUME.picto, nom: t(COMMANDE_FINALISER_VOLUME.libelle), raccourci: COMMANDE_FINALISER_VOLUME.raccourci, motif: readOnly ? t("planche.objets.motif.lecture") : volumeAFinaliser() ? null : t("planche.volume.finaliser.motif"), executer: finaliserVolumeSelection },
        // Objets O-4 : Nouveau groupe vide, Déplacer vers un groupe…, Renommer.
        ...commandesNavigateur(),
        // Objets O-5 : Isoler, Masquer le reste du modèle.
        ...commandesVue(),
        // Lot L17 (revue de #130) : les commandes de la pièce, mêmes disponibilités et exécution que le bloc de la pièce.
        ...COMMANDES_PIECE.map((c) => {
          const d = disponibiliteCommandePiece(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.piece.motif.piece"), executer: () => executerPiece(c.id) };
        }),
        // Lot L14 (revue de #128) : les cinq commandes de débit, mêmes disponibilités et exécution que le panneau.
        ...COMMANDES_DEBIT.map((c) => {
          const d = disponibiliteCommandeDebit(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.debit.motif.vide"), executer: () => executerDebit(c.id) };
        }),
        // Extension « Contrôle et nettoyage » : mêmes disponibilités et exécution que la barre de son panneau.
        ...COMMANDES_CONTROLE.map((c) => {
          const d = disponibiliteCommandeControle(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.controle.motif.rien"), executer: () => executerControle(c.id) };
        }),
        // Extension « Composants dynamiques » : mêmes disponibilités et exécution que la barre de son panneau.
        ...COMMANDES_DYNAMIQUE.map((c) => {
          const d = disponibiliteCommandeDynamique(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.dynamique.motif.selection"), executer: () => executerDynamique(c.id) };
        }),
        // Extension « Emplacement » : mêmes disponibilités et exécution que la barre de son panneau.
        ...COMMANDES_EMPLACEMENT.map((c) => {
          const d = disponibiliteCommandeEmplacement(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.emplacement.motif.arete"), executer: () => executerEmplacement(c.id) };
        }),
        // Extension « Scripts » : mêmes disponibilités et exécution que la barre de son panneau.
        ...COMMANDES_SCRIPTS.map((c) => {
          const d = disponibiliteCommandeScripts(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.scripts.motif.vide"), executer: () => executerScripts(c.id) };
        }),
        // Cas 2, lot 1 : numérotation en série, mêmes disponibilités et exécution que la barre de son panneau.
        ...COMMANDES_NUMEROTATION.map((c) => {
          const d = disponibiliteCommandeNumerotation(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.numeroter.motif.selection"), executer: () => executerNumerotation(c.id) };
        }),
        // Niveaux d'étage (cas 4) : mêmes disponibilités et exécution que la barre du panneau Niveaux.
        ...COMMANDES_NIVEAUX.map((c) => {
          const d = disponibiliteCommandeNiveau(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.niveaux.motif.choisi"), executer: () => executerNiveau(c.id) };
        }),
        ...COMMANDES_FEUILLES.map((c) => {
          const d = disponibiliteCommandeFeuille(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.feuilles.motif.feuille"), executer: () => executerFeuille(c.id) };
        }),
        ...COMMANDES_RESERVES.map((c) => {
          const d = disponibiliteCommandeReserve(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.reserves.motif.reserve"), executer: () => executerReserve(c.id) };
        }),
        ...COMMANDES_FONDS.map((c) => {
          const d = disponibiliteCommandeFond(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.fonds.motif.fond"), executer: () => executerFond(c.id) };
        }),
        ...COMMANDES_REFERENCES.map((c) => {
          const d = disponibiliteCommandeReference(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.references.motif.reference"), executer: () => executerReference(c.id) };
        }),
        ...COMMANDES_PDF.map((c) => {
          const d = disponibiliteCommandePdf(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.pdf.motif.page"), executer: () => executerPdf(c.id) };
        }),
        ...COMMANDES_DXF.map((c) => {
          const d = disponibiliteCommandeDxf(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.dxf.motif.cochees"), executer: () => executerDxf(c.id) };
        }),
        ...COMMANDES_TRAVAUX.map((c) => {
          const d = disponibiliteCommandeTravaux(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.travaux.motif.objets"), executer: () => executerTravaux(c.id) };
        }),
        ...COMMANDES_IFC.map((c) => {
          const d = disponibiliteCommandeIfc(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.ifc.motif.fichier"), executer: () => executerIfc(c.id) };
        }),
        ...COMMANDES_FABRICANT.map((c) => {
          const d = disponibiliteCommandeFabricant(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.fabricant.motif.fichier"), executer: () => executerFabricant(c.id) };
        }),
        ...COMMANDES_KML.map((c) => {
          const d = disponibiliteCommandeKml(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.kml.motif.fichier"), executer: () => executerKml(c.id) };
        }),
        ...COMMANDES_SOLEIL.map((c) => {
          const d = disponibiliteSoleil(c.id, etatSoleil());
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.debit.motif.lecture"), executer: () => executerSoleil(c.id) };
        }),
        ...COMMANDES_TERRAIN.map((c) => {
          const d = disponibiliteTerrain(c.id, { terrain: !!terrainCharge, lecture: readOnly });
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.terrain.motif.terrain"), executer: () => executerTerrain(c.id) };
        }),
        ...COMMANDES_LOT.map((c) => {
          const d = disponibiliteCommandeLot(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.lot.motif.jeu"), executer: () => executerLot(c.id) };
        }),
        ...COMMANDES_NUAGE.map((c) => {
          const d = disponibiliteCommandeNuage(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.nuage.motif.aucun"), executer: () => executerNuage(c.id) };
        }),
        ...COMMANDES_TELEMETRE.map((c) => ({ id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: null, executer: () => executerTelemetre() })),
        ...COMMANDES_PLAN_DE_VOL.map((c) => {
          const d = disponibiliteCommandeVol(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.vol.motif.vide"), executer: () => executerVol(c.id) };
        }),
        ...COMMANDES_LECTEUR.map((c) => {
          const d = disponibiliteCommandeLecteur();
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.lecteur.motif.vide"), executer: () => executerLecteur() };
        }),
        ...COMMANDES_PUBLICATION.map((c) => {
          const d = disponibiliteCommandePub(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.publication.motif.vide"), executer: () => executerPub(c.id) };
        }),
        ...COMMANDES_SCENE_PRESENTATION.map((c) => {
          const d = disponibiliteCommandeScenePres(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.presentation.motif.vide"), executer: () => executerScenePres(c.id) };
        }),
        ...COMMANDES_BIBLIOTHEQUE.map((c) => ({ id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: null, executer: () => executerBibliotheque() })),
        ...COMMANDES_ELEVATIONS.map((c) => ({ id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: null, executer: () => executerElevations() })),
        ...COMMANDES_TYPES_MURS.map((c) => ({ id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: null, executer: () => executerTypesMurs() })),
        ...COMMANDES_EDITION_MUR.map((c) => {
          const d = disponibiliteCommandeEditionMur(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.scinder-mur.motif.selection"), executer: () => executerEditionMur(c.id) };
        }),
        ...COMMANDES_FABRICATION.map((c) => {
          const d = disponibiliteFabrication(c.id, etatFabrication());
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.fabrication.motif.rien"), executer: () => executerFabrication(c.id) };
        }),
        ...COMMANDES_SESSION_DESSIN.map((c) => ({ id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: null, executer: () => executerSession() })),
        ...COMMANDES_MATIERES.map((c) => ({ id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: readOnly && c.id === "remplacer-materiau" ? t("planche.debit.motif.lecture") : null, executer: () => executerMatiere(c.id) })),
        ...COMMANDES_RESEAUX.map((c) => ({ id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: null, executer: () => executerReseaux() })),
        ...COMMANDES_AGENTS.map((c) => ({ id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: null, executer: () => setPanneau(panneau === c.id ? null : c.id) })),
        ...COMMANDES_HISTORIQUE.map((c) => ({ id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: objetHistorique ? null : t("planche.historique.motif"), executer: () => ouvrirHistoriqueRef.current() })),
        ...COMMANDES_RESERVATION.map((c) => ({ id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: motifReservation(), executer: () => reserverRef.current() })),
        ...COMMANDES_REDUCTION_MAILLAGE.map((c) => {
          const d = disponibiliteReductionMaillage({ objets: objetAReduire ? 1 : 0, autres: (vue.selection?.length ?? 0) - (objetAReduire ? 1 : 0), lecture: readOnly });
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.reduire-maillage.motif.selection"), executer: () => executerReductionMaillage() };
        }),
        ...COMMANDES_VOLUME_BATIMENT.map((c) => {
          const d = disponibiliteVolumeBatiment({ objets: objetVolume ? 1 : 0, autres: (vue.selection?.length ?? 0) - (objetVolume ? 1 : 0), lecture: readOnly });
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.volume-batiment.motif.selection"), executer: () => executerVolumeBatiment() };
        }),
        ...COMMANDES_CONGE.map((c) => {
          const d = disponibiliteConge({ entites: vue.selection?.length ?? 0, lecture: readOnly });
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.conge.motif.selection"), executer: () => executerConge() };
        }),
        ...COMMANDES_MURS_SCAN.map((c) => {
          const d = disponibiliteMursScan({ fond: fondChoisi !== null, lecture: readOnly });
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.murs-scan.motif.fond"), executer: () => executerMursScan() };
        }),
        ...COMMANDES_MENUISERIES.map((c) => ({ id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: null, executer: () => executerMenuiseries() })),
        // F20, lot 0 : Répéter la dernière commande, toujours disponible (sans récente, la barre d'état le dit).
        ...COMMANDES_REPETER.map((c) => ({ id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: null, executer: () => repeterRef.current() })),
        ...COMMANDES_VISIONNEUSE.map((c) => {
          const d = disponibiliteCommandeVis(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.visionneuse.motif.vide"), executer: () => executerVis(c.id) };
        }),
        ...COMMANDES_REDRESSEMENT.map((c) => {
          const d = disponibiliteCommandeRedr(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.redressement.motif.photo"), executer: () => executerRedr(c.id) };
        }),
        ...COMMANDES_CONSULTATION.map((c) => {
          const d = disponibiliteCommandeConsultation(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.consultation.motif.lien"), executer: () => executerConsultation(c.id) };
        }),
        ...COMMANDES_ENVELOPPE.map((c) => {
          const d = disponibiliteCommandeEnveloppe(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.enveloppe.motif.objet"), executer: () => executerEnveloppe(c.id) };
        }),
        ...COMMANDES_PLAN.map((c) => {
          const d = disponibiliteCommandePlan(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.plan.motif.vide"), executer: () => executerPlan(c.id) };
        }),
        ...COMMANDES_LOCAUX.map((c) => {
          const d = disponibiliteCommandeLocal(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.locaux.motif.face"), executer: () => executerLocal(c.id) };
        }),
        ...COMMANDES_MUR.map((c) => {
          const d = disponibiliteCommandeMur(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.mur.motif.aretes"), executer: () => executerMur(c.id) };
        }),
        // Cas 2, lot 2 : accrochage et saisie, mêmes disponibilités et exécution que les barres de leurs panneaux.
        ...COMMANDES_ACCROCHAGE.map((c) => {
          const d = disponibiliteCommandeAccrochage(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.accrochage.motif.mesure"), executer: () => executerAccrochage(c.id) };
        }),
        // Cas 2, lot 4 : balises, scènes et plans de coupe, gabarit d'agence.
        ...COMMANDES_BALISE.map((c) => {
          const d = disponibiliteCommandeBalise(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.balise.motif.courante"), executer: () => executerBalise(c.id) };
        }),
        ...COMMANDES_SCENE.map((c) => {
          const d = disponibiliteCommandeScene(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.scene.motif.plan"), executer: () => executerScene(c.id) };
        }),
        ...COMMANDES_GABARIT.map((c) => {
          const d = disponibiliteCommandeGabarit(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.gabarit.motif.choix"), executer: () => executerGabarit(c.id) };
        }),
        // Cas 2, lot 6 : panneau « Fichier natif et image ».
        ...COMMANDES_ECHANGE.map((c) => ({ id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: null, executer: () => executerEchange(c.id) })),
        // Cas 2, lot 7 : versions, jalons, comparaison, brouillon, fiche du projet.
        ...COMMANDES_VERSION.map((c) => {
          const d = disponibiliteCommandeVersion(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.debit.motif.lecture"), executer: () => executerVersion(c.id) };
        }),
        // Cas 2, lot 8 : outils de modélisation et composants d'agence.
        ...COMMANDES_MODELISATION.map((c) => {
          const d = disponibiliteCommandeModelisation(c.id);
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.debit.motif.lecture"), executer: () => executerModelisation(c.id) };
        }),
        // Chantier Axes (AX-2) : les commandes de la barre « Axes et repères », mêmes disponibilités et exécution.
        ...COMMANDES_REPERES.map((c) => {
          const d = disponibiliteRepere(c.id, etatReperes());
          return { id: c.id, picto: c.picto, nom: t(c.libelle), raccourci: c.raccourci, motif: d.disponible ? null : t(d.motif ?? "planche.reperes.motif.face"), executer: () => executerRepere(c.id) };
        }),
  ]
    .filter((c) => !masquees.has(`commande:${c.id}`))
    .map((c) => {
      const extension = extensionDeLaCommande(c.id);
      // F20, lot 0 : une commande lancée par la liste, une barre ou la grille vient en tête des récentes.
      const executer = () => {
        if (c.motif) return;
        c.executer();
        // Les commandes d'objet notent leur résultat réel dans le chemin partagé avec les actions contextuelles.
        if (c.id !== "repeter-commande" && !COMMANDES_OBJETS.some(({ id }) => id === c.id)) {
          noterRecenteRef.current(`commande:${c.id}`);
        }
      };
      return { ...c, executer, groupe: groupeDeCommande(c.id), ...(extension ? { extension } : {}) };
    });

  /**
   * F20, lot 0 (point 38) : Répéter la dernière commande — la plus récente des récentes du compte. Une commande
   * indisponible n'est pas lancée (son motif s'affiche) ; un outil est repris comme d'un clic. La barre d'état dit ce
   * qui a été répété (posé avant la commande, qui peut écrire son propre message ensuite).
   */
  repeterRef.current = () => {
    const cle = prefsSandbox.preferences.recentes.find((k) => k !== "commande:repeter-commande");
    if (!cle) {
      setMessage(t("planche.repeter.rien"));
      return;
    }
    if (cle.startsWith("outil:")) {
      const o = outilParId(cle.slice(6));
      if (!o) return;
      choisirOutil(o.id);
      if (outilRef.current === o.id) setMessage(t("planche.repeter.fait", { nom: nomOutil(o) }));
      return;
    }
    const c = commandesListe.find((x) => `commande:${x.id}` === cle);
    if (!c) return;
    if (c.motif) {
      setMessage(c.motif);
      return;
    }
    setMessage(t("planche.repeter.fait", { nom: c.nom }));
    c.executer();
  };

  // ——— Barres d'outils nommées (25 novembre 2026, `barres-nommees.ts`) : livrées et personnelles, chacune une fois.
  const regroupements = prefsSandbox.preferences.regroupements;
  const barresNommees: BarreNommee[] = [
    ...barresLivrees(masquees),
    // Une barre par extension installée, à son nom : ses commandes, dans l'ordre de sa fiche.
    ...famillesInstallees.map((f): BarreNommee => ({ id: f.barre, origine: "extension", nom: f.nom, sections: [{ cle: "commandes", entrees: f.commandes.map((c) => c.id) }] })),
    ...barresPersonnelles(regroupements, masquees),
  ];
  const nomBarre = (b: BarreNommee) => b.nom ?? (b.nomCle ? t(b.nomCle) : b.id);
  const etatBarres = normaliserBarres(ui.barresOutils);
  /** Bouton d'une entrée de barre : outil du catalogue offert ou commande livrée ; une entrée inconnue n'est pas rendue. */
  const boutonDeBarre = (cle: string): BoutonBarre | null => {
    if (cle.startsWith("outil:")) {
      const o = outilsOfferts.find((x) => x.id === cle.slice(6));
      if (!o) return null;
      const r = raisonDe(o);
      return { cle, picto: pictoOutil(o.id), titre: titreOperation(o, r), actif: o.id === outilId, indisponible: r !== null, executer: () => choisirOutil(o.id) };
    }
    const c: CommandeListe | undefined = cle.startsWith("commande:") ? commandesListe.find((x) => x.id === cle.slice(9)) : cle.startsWith("extension:") ? commandesInstallees.find((x) => x.id === cle) : undefined;
    if (!c) return null;
    return { cle, picto: c.picto, ...(c.image ? { image: c.image } : {}), titre: c.motif ? `${c.nom} — ${c.motif}` : `${c.nom} (${afficherRaccourci(c.raccourci)})`, actif: false, indisponible: c.motif !== null, executer: () => { if (!c.motif) c.executer(); } };
  };
  /** Barres flottantes : affichées par leur interrupteur de la liste « Outils » ; au téléphone, la dernière seulement, rangée en bas. */
  // Seules les barres qui existent encore et portent au moins un bouton sont montées : une barre supprimée dont
  // l'identifiant est resté dans l'état ne prend pas la place de la dernière barre au téléphone, et une barre vide est
  // montée (donc placée) au moment où elle reçoit sa première entrée.
  const barresMontables = new Set(barresNommees.filter((b) => entreesDe(b).some((c) => boutonDeBarre(c) !== null)).map((b) => b.id));
  const barresOutils = barresRendues({ ...etatBarres, visibles: etatBarres.visibles.filter((id) => barresMontables.has(id)) }, etroit)
    .map((id) => barresNommees.find((b) => b.id === id))
    .filter((b): b is BarreNommee => b !== undefined)
    .map((b, rang) => (
      <BarreOutilsFlottante
        key={b.id}
        id={b.id}
        nom={nomBarre(b)}
        sections={b.sections.map((x) => {
          const section = x.section ? SECTIONS.find((y) => y.cle === x.section) : undefined;
          return { cle: x.cle, ...(section ? { numero: section.numero, libelle: t(section.message) } : {}), boutons: x.entrees.map(boutonDeBarre).filter((y): y is BoutonBarre => y !== null) };
        })}
        rang={rang}
        telephone={etroit}
        onFermer={() => afficherBarre(b.id, false)}
        reference={racineRef}
        fenetreCle={detache}
        onDocquee={setHautDocquee}
      />
    ));
  /** Lignes de la section « Barres d'outils » : nom, aperçu des icônes, interrupteur. */
  const lignesBarres: LigneBarre[] = barresNommees.map((b) => ({
    id: b.id,
    nom: nomBarre(b),
    origine: b.origine,
    ...(b.groupe ? { groupe: b.groupe } : {}),
    affichee: etatBarres.visibles.includes(b.id),
    apercu: entreesDe(b)
      .map(boutonDeBarre)
      .filter((x): x is BoutonBarre => x !== null)
      .map((x) => ({ cle: x.cle, picto: x.picto, nom: x.titre, ...(x.image ? { image: x.image } : {}) })),
  }));
  const etiquetteOutil = (id: string) => {
    const b = barresNommees.find((x) => x.id === barreDeLOutil(id));
    return b ? { id: b.id, nom: nomBarre(b) } : null;
  };
  const ouvrirBarreEditee = (groupe: string | null) => {
    setBarreEditee((e) => ({ groupe, jeton: e.jeton + 1 }));
    setPanneau("personnaliser");
  };
  /** « Dupliquer » : la barre livrée devient une barre personnelle (regroupement du compte), affichée et ouverte à la modification. */
  const dupliquerBarre = (id: string) => {
    const b = barresNommees.find((x) => x.id === id);
    if (!b || regroupements.length >= MAX_REGROUPEMENTS) return;
    const nom = nomDeCopie(nomBarre(b), regroupements.map((g) => g.nom), MAX_NOM_REGROUPEMENT);
    const groupe = idRegroupement(nom, regroupements.map((g) => g.id));
    const entrees = [...new Set(entreesDe(b))].filter((c) => CLES_PERSONNALISABLES.includes(c));
    prefsSandbox.modifier({ ...prefsSandbox.preferences, regroupements: [...regroupements, { id: groupe, nom, entrees }] });
    afficherBarre(idBarreGroupe(groupe), true);
    ouvrirBarreEditee(groupe);
  };
  /**
   * Fenêtre « Extensions » du menu ☰ : une carte par extension livrée, pictogramme repris de l'une de ses entrées ; la
   * bascule s'applique tout de suite et rejoint les préférences du compte.
   */
  // Une extension vient d'être désactivée : son panneau ouvert se ferme et son outil actif rend la main à Sélectionner.
  useEffect(() => {
    if (masquees.size === 0) return;
    if (panneau && masquees.has(`panneau:${panneau}`)) setPanneau(null);
    if (masquees.has(`outil:${outilId}`)) demandeOutilRef.current("selection");
  }, [masquees, panneau, outilId, setPanneau]);
  const pluriel = (n: number, un: "extensions.contenu.outil" | "extensions.contenu.commande" | "extensions.contenu.panneau", plusieurs: "extensions.contenu.outils" | "extensions.contenu.commandes" | "extensions.contenu.panneaux") =>
    n === 0 ? null : n === 1 ? t(un) : t(plusieurs, { n: String(n) });
  const extensionsMenu: ExtensionsMenu = {
    // Une extension retirée par la plateforme n'est plus proposée : elle quitte la fenêtre.
    liste: EXTENSIONS_SANDBOX.filter((x) => prefsSandbox.catalogue.find((f) => f.id === x.id)?.etat !== "retiree").map((x) => {
      const n = contenuExtension(x);
      return {
        id: x.id,
        nom: t(`extension.${x.id}` as "extension.bois"),
        description: t(`extension.${x.id}.description` as "extension.bois.description"),
        picto: entreeDeCle(x.pictogramme)!.pictogramme,
        contenu: [pluriel(n.outil, "extensions.contenu.outil", "extensions.contenu.outils"), pluriel(n.commande, "extensions.contenu.commande", "extensions.contenu.commandes"), pluriel(n.panneau, "extensions.contenu.panneau", "extensions.contenu.panneaux")].filter(Boolean).join(" · "),
        active: extensionActive(x.id, extensionsEffectives),
      };
    }),
    basculer: (id, active) => prefsSandbox.modifier({ ...prefsSandbox.preferences, extensions: basculerExtension(prefsSandbox.preferences.extensions, id, active) }),
    enAttente: prefsSandbox.etat === "copie" || prefsSandbox.etat === "defaut",
  };

  /** Même liste « Outils », deux déclencheurs indépendants : le bouton de la barre du haut et la loupe de la barre verticale. */
  const listeOutils = (variante: "outils" | "loupe") => (
    <BoutonOutils
      variante={variante}
      catalogue={outilsOfferts}
      commandes={commandesListe}
      recentes={prefsSandbox.preferences.recentes}
      famillesExtensions={famillesInstallees}
      outilId={outilId}
      raison={raisonDe}
      onChoisir={choisirOutil}
      barres={lignesBarres}
      etiquette={etiquetteOutil}
      onAfficherBarre={afficherBarre}
      extensions={extensionsMenu.liste.map((x) => ({ id: x.id, nom: x.nom, picto: x.picto, active: x.active }))}
      onBasculerExtension={extensionsMenu.basculer}
      onReinitialiser={() => etatUi.set((u) => ({ barresOutils: reinitialiserDisposition(normaliserBarres(u.barresOutils)) }))}
      reinitialisable={Object.keys(etatBarres.positions).length > 0}
      onNouvelleBarre={() => ouvrirBarreEditee(null)}
      onDupliquerBarre={regroupements.length < MAX_REGROUPEMENTS ? dupliquerBarre : undefined}
      onModifierBarre={ouvrirBarreEditee}
    />
  );

  /**
   * Commandes de la barre d'actions (D-195). À l'ordinateur, le centre du bandeau d'en-tête ne porte que ce qui sert quel
   * que soit l'outil (26 novembre 2026, maquette validée par le maître d'ouvrage) : Annuler · Rétablir | Cadrer · Zoom ;
   * les commandes de groupe (Grouper, Composant, Éclater, Unique, Diviser, Isoler) restent dans la barre « Groupe » de la
   * liste Outils, au clic droit et au clavier. « Détacher » à droite du bandeau. Au téléphone, la barre flottante est
   * inchangée (Cadrer, zoom − / +, commandes de groupe, Détacher).
   */
  const libelleDetacher = detache === "non" ? t("planche.detacher") : detache === "fenetre" ? t("planche.rattacher") : t("planche.plein-ecran.quitter");
  const actionCadrer: ActionBarre = { id: "cadrer", picto: entreeOutil("zoom-etendu").pictogramme, libelle: t("actions.cadrer"), texte: t("actions.cadrer"), titre: `${t("actions.cadrer")} (${afficherRaccourci(raccourciOutil(outilParId("zoom-etendu")!)!)})`, onClick: () => choisirOutil("zoom-etendu"), attributs: { "data-planche-cadrer": "" } };
  // Bandeau (26 novembre 2026) : Annuler / Rétablir du brouillon (Ctrl Z / Ctrl Y), grisés quand il n'y a rien à faire ;
  // l'infobulle nomme l'opération ; l'outil Zoom (Z) à côté de Cadrer, enfoncé quand il est l'outil courant.
  const opAnnuler = operationAAnnuler(histRef.current);
  const opRetablir = operationARetablir(histRef.current);
  const actionRepeter = commandesListe.filter((c) => c.id === "repeter-commande").map((c): ActionBarre => ({
    id: c.id,
    picto: c.picto,
    libelle: c.nom,
    texte: t("planche.repeter.court"),
    titre: `${c.nom} (${afficherRaccourci(c.raccourci)})`,
    onClick: c.executer,
    attributs: { "data-planche-commande": c.id },
  }));
  const groupeHistorique: ActionBarre[] = [
    { id: "annuler", picto: "annuler" as const, libelle: t("planche.annuler"), texte: t("planche.annuler"), titre: opAnnuler ? t("planche.annuler.titre", { operation: opAnnuler }) : `${t("planche.annuler")} — ${t("planche.rien.annuler")}`, onClick: annulerPas, disabled: readOnly || opAnnuler === null, attributs: { "data-planche-annuler": "" } },
    { id: "retablir", picto: "retablir" as const, libelle: t("planche.retablir"), texte: t("planche.retablir"), titre: opRetablir ? t("planche.retablir.titre", { operation: opRetablir }) : `${t("planche.retablir")} — ${t("planche.rien.retablir")}`, onClick: retablirPas, disabled: readOnly || opRetablir === null, attributs: { "data-planche-retablir": "" } },
    ...actionRepeter,
  ];
  const actionZoom: ActionBarre[] = ((o) =>
    o ? [{ id: "zoom", picto: pictoOutil(o.id), libelle: nomOutil(o), texte: nomOutil(o), titre: `${nomOutil(o)} (${afficherRaccourci(raccourciOutil(o)!)})`, onClick: () => choisirOutil(o.id), pressed: outilId === o.id, attributs: { "data-planche-action-outil": o.id } }] : [])(outilParId("zoom"));
  const zoomPas: ActionBarre[] = [
    ...(tactile || etroit || pointeurGrossier
      ? (["zoom-moins", "zoom-plus"] as const)
          .map((id) => COMMANDES_VUE.find((c) => c.id === id)!)
          .map((c) => ({ id: c.id, picto: c.picto, libelle: t(c.libelle), titre: `${t(c.libelle)} (${afficherRaccourci(c.raccourci)})`, onClick: () => commandesListe.find(({ id }) => id === c.id)?.executer(), attributs: { "data-planche-zoom": c.id === "zoom-plus" ? "plus" : "moins" } }))
      : []),
  ];
  // Maquette validée : Cadrer · Zoom seulement ; zoom − / + restent dans la barre flottante du téléphone.
  const groupeVue: ActionBarre[] = [actionCadrer, ...actionZoom];
  const commandeObjet = (c: (typeof COMMANDES_OBJETS)[number]): ActionBarre[] => {
    const d = disponibiliteObjet(c.id, etatSelectionObjets());
    // Commandes d'arête (O-3) : présentes dans la barre seulement quand elles s'appliquent.
    if (c.contextuelle && !d.disponible) return [];
    const nom = t(c.libelle);
    return [{
      id: c.id,
      picto: c.picto,
      libelle: nom,
      // Nom visible sous l'icône (règle d'or : bouton nommé au toucher, pas seulement un pictogramme).
      texte: t(c.court),
      titre: d.disponible ? `${nom} (${afficherRaccourci(c.raccourci)})` : `${nom} — ${t(d.motif ?? "planche.objets.motif.vide")}`,
      onClick: () => executerObjet(c.id),
      disabled: !d.disponible,
      attributs: { "data-planche-commande": c.id },
    }];
  };
  const actionDiviser: ActionBarre[] = [
    // Lot 6 : arête sélectionnée → l'outil Diviser (Maj+D), qui remplace la commande en double du même nom.
    ...(((o) => {
      if (!o || (etatSelectionObjets().aretes ?? 0) === 0) return [];
      const raison = raisonDe(o);
      const nom = nomOutil(o);
      const titre = raison ? `${nom} — ${raison}` : `${nom} (${afficherRaccourci(raccourciOutil(o)!)})`;
      return [{ id: "diviser", picto: pictoOutil(o.id), libelle: nom, texte: t("planche.objets.court.diviser"), titre, onClick: () => choisirOutil(o.id), disabled: raison !== null, attributs: { "data-planche-action-outil": o.id } }];
    })(outilParId("diviser"))),
  ];
  const actionIsoler: ActionBarre[] = [
    // Objets O-5 : Isoler, présent avec une sélection ou pendant l'isolement (enfoncé), qui le lève.
    ...commandesListe
      .filter((c) => c.id === "isoler" && c.motif === null)
      .map((c) => ({
        id: c.id,
        picto: c.picto,
        libelle: c.nom,
        texte: t("planche.objets.court.isoler"),
        titre: `${c.nom} (${afficherRaccourci(c.raccourci)})`,
        onClick: c.executer,
        pressed: isolement !== null,
        attributs: { "data-planche-commande": c.id },
      })),
  ];
  const actionDetacher: ActionBarre = {
    id: "detacher",
    picto: detache === "non" ? "detacher" : "rattacher",
    libelle: libelleDetacher,
    titre: detache === "non" ? t("planche.detacher.aide") : libelleDetacher,
    texte: detache === "non" ? t("planche.detacher.court") : detache === "fenetre" ? t("planche.rattacher.court") : t("planche.plein-ecran.quitter.court"),
    onClick: () => (detache === "non" ? void detacher() : rattacher()),
    attributs: { "data-planche-detacher": "" },
  };
  // Droite du bandeau : « Détacher » dans la page ; ✕ « Fermer et rattacher » dans la fenêtre détachée (plus de
  // « Rattacher ») ; « Quitter le plein écran » quand la Planche a été mise en plein écran faute de fenêtre.
  const actionBandeauDroite: ActionBarre =
    detache === "fenetre"
      ? { id: "fermer-rattacher", picto: "fermer" as const, libelle: t("planche.fermer-rattacher"), titre: t("planche.fermer-rattacher"), onClick: rattacher, attributs: { "data-planche-detacher": "", "data-planche-fermer-rattacher": "" } }
      : actionDetacher;
  /**
   * Menus du bandeau (26 novembre 2026, ordinateur) : Édition, Affichage, Caméra, Fenêtres. Chaque entrée appelle une
   * fonction que la Planche offre déjà (raccourci, clic droit, panneaux Styles / Affichage / Scènes, colonne) ; rien de
   * nouveau n'est écrit dans la Planche par Affichage et Caméra (R10).
   */
  const nbSelection = selectionRef.current.length;
  const occsSelection = selectionDe("occurrences").length;
  const cmd = (id: string, libelle: string, onClick: () => void, extra: { raccourci?: string; disabled?: boolean; coche?: boolean } = {}): EntreeMenuBandeau => ({ genre: "commande", id, libelle, onClick, ...extra });
  const caseAffichage = (id: string, libelle: string, cle: "aretes" | "aretesArriere" | "rayonsX" | "sol" | "axes" | "guides" | "plansDeCoupe" | "couleurParBalise" | "objetsMasques"): EntreeMenuBandeau => ({ genre: "case", id, libelle, coche: options[cle], onClick: () => majOptions({ [cle]: !options[cle] }) });
  const scenesModele = Object.values(hist.present.modele.annotations?.scenes ?? {});
  const outilZoomEtendu = outilParId("zoom-etendu");
  const menusBandeau: readonly MenuBandeau[] = [
    {
      id: "edition",
      libelle: t("planche.menus.edition"),
      entrees: [
        cmd("annuler", t("planche.annuler"), annulerPas, { raccourci: afficherRaccourci("Ctrl+Z"), disabled: readOnly || opAnnuler === null }),
        cmd("retablir", t("planche.retablir"), retablirPas, { raccourci: afficherRaccourci("Ctrl+Y"), disabled: readOnly || opRetablir === null }),
        { genre: "separateur" },
        cmd("couper", t("planche.menus.couper"), () => copierSelection(true), { raccourci: afficherRaccourci("Ctrl+X"), disabled: readOnly || nbSelection === 0 }),
        cmd("copier", t("planche.menus.copier"), () => copierSelection(false), { raccourci: afficherRaccourci("Ctrl+C"), disabled: nbSelection === 0 }),
        cmd("coller", t("planche.menu.coller"), collerDepuisMenu, { raccourci: afficherRaccourci("Ctrl+V"), disabled: readOnly }),
        { genre: "separateur" },
        cmd("tout-selectionner", t("planche.menus.tout-selectionner"), () => etendre("tout"), { raccourci: afficherRaccourci("Ctrl+A") }),
        cmd("inverser-selection", t("planche.menu.sel.inverser"), () => etendre("inverser"), { raccourci: afficherRaccourci("Ctrl+Maj+I") }),
        cmd("meme-balise", t("planche.menu.sel.balise"), () => etendre("meme-balise"), { disabled: occsSelection === 0 }),
        cmd("meme-materiau", t("planche.menu.sel.materiau"), () => etendre("meme-materiau"), { disabled: nbSelection === 0 }),
        { genre: "separateur" },
        cmd("effacer", t("planche.menu.effacer"), effacerSelection, { disabled: readOnly || nbSelection === 0 }),
        cmd("masquer", t("planche.menu.masquer"), masquerSelection, { disabled: readOnly || nbSelection === 0 }),
        cmd("verrouiller", t("planche.menu.verrouiller"), () => verrouillerSelection(true), { disabled: readOnly || occsSelection === 0 }),
        cmd("deverrouiller", t("planche.menu.deverrouiller"), () => verrouillerSelection(false), { disabled: readOnly || occsSelection === 0 }),
      ],
    },
    {
      id: "affichage",
      libelle: t("planche.menus.affichage"),
      entrees: [
        { genre: "titre", libelle: t("planche.styles.mode") },
        ...(["ombre", "monochrome", "filaire", "lignes-cachees"] as const).map((m): EntreeMenuBandeau => ({ genre: "radio", id: `mode-${m}`, libelle: t(`planche.styles.mode.${m}`), coche: options.modeFace === m, onClick: () => majOptions({ modeFace: m }) })),
        { genre: "separateur" },
        caseAffichage("aretes", t("planche.styles.aretes"), "aretes"),
        caseAffichage("aretes-arriere", t("planche.styles.aretes-arriere"), "aretesArriere"),
        caseAffichage("rayons-x", t("planche.styles.rayons-x"), "rayonsX"),
        caseAffichage("sol", t("planche.styles.sol"), "sol"),
        { genre: "separateur" },
        caseAffichage("axes", t("planche.affichage.axes"), "axes"),
        caseAffichage("guides", t("planche.affichage.guides"), "guides"),
        caseAffichage("plans", t("planche.affichage.plans"), "plansDeCoupe"),
        caseAffichage("couleur-balise", t("planche.affichage.couleur-balise"), "couleurParBalise"),
        caseAffichage("objets-masques", t("planche.affichage.objets-masques"), "objetsMasques"),
        { genre: "separateur" },
        cmd("reafficher-tout", t("planche.menus.reafficher-tout"), () => reafficher("tout"), { disabled: readOnly }),
        cmd("plus-affichage", t("planche.menus.plus-options"), () => setPanneau("affichage")),
      ],
    },
    {
      id: "camera",
      libelle: t("planche.menus.camera"),
      entrees: [
        { genre: "titre", libelle: t("planche.scenes.vues") },
        ...(["dessus", "sud", "est", "nord", "ouest", "dessous", "iso"] as const).map((v) => cmd(`vue-${v}`, t(`planche.scenes.vue.${v}`), () => vueStandard(v))),
        { genre: "separateur" },
        { genre: "radio", id: "perspective", libelle: t("planche.scenes.perspective"), coche: camera.projection === "perspective", onClick: () => poserProjection("perspective") },
        { genre: "radio", id: "parallele", libelle: t("planche.scenes.parallele"), coche: camera.projection === "parallele", onClick: () => poserProjection("parallele") },
        cmd("champ", `${t("planche.scenes.champ")}…`, () => setPanneau("scenes")),
        { genre: "separateur" },
        cmd("zoom-selection", t("planche.menu.zoom-selection"), zoomSelection, { disabled: nbSelection === 0 }),
        ...(outilZoomEtendu ? [cmd("zoom-etendu", nomOutil(outilZoomEtendu), () => choisirOutil("zoom-etendu"), { raccourci: afficherRaccourci(raccourciOutil(outilZoomEtendu)!) })] : []),
        ...(scenesModele.length > 0 ? [{ genre: "separateur" } as const, { genre: "titre", libelle: t("planche.scenes.mes") } as const, ...scenesModele.map((sc) => cmd(`scene-${sc.id}`, sc.nom, () => appliquerScene(sc)))] : []),
      ],
    },
    {
      id: "fenetres",
      libelle: t("planche.menus.fenetres"),
      entrees: [
        ...COLONNE.filter(({ id }) => !masquees.has(`panneau:${id}`)).map(({ id }) => cmd(`panneau-${id}`, t(`panneau.${id}` as "panneau.info-entite"), () => setPanneau(panneau === id ? null : id), { coche: panneau === id })),
        ...(panneauxInstalles.length > 0
          ? [{ genre: "titre", libelle: t("planche.menus.extensions") } as const, ...panneauxInstalles.map((x) => cmd(`panneau-${x.cle}`, x.titre, () => setPanneauExtension(panneauExtensionOuvert?.cle === x.cle ? null : { extension: x.paquet.fiche.id, panneau: x.id }), { coche: panneauExtensionOuvert?.cle === x.cle }))]
          : []),
      ],
    },
    {
      id: "sites",
      libelle: t("planche.menus.sites"),
      entrees: ORDRE_ARTICLES.map((a): EntreeMenuBandeau =>
        a === "separateur" ? { genre: "separateur" } : cmd(`sites-${a}`, t(`planche.sites.${a}` as "planche.sites.nouveau"), sitesProjet.actions[a as ArticleSites], { disabled: !sitesProjet.disponible[a as ArticleSites] || sitesProjet.occupe || (readOnly && a !== "exporter") }),
      ),
    },
  ];
  const barreActions = etroit ? (
    <BarreActions
      // Téléphone : même barre flottante, même ordre qu'avant.
      // F05, lot 1 (maquette validée) : Filtrer vient après Isoler.
      autres={[...actionRepeter, actionCadrer, ...zoomPas, ...actionDiviser, ...COMMANDES_OBJETS.filter((c) => c.id !== "filtrer-selection").flatMap(commandeObjet), ...actionIsoler, ...COMMANDES_OBJETS.filter((c) => c.id === "filtrer-selection").flatMap(commandeObjet), actionDetacher]}
      reference={racineRef}
      reserve={{ bas: ".planche-volet, [data-planche-pied], [data-barre-outils-docquee], [data-planche-bouton-agents]", droite: ".planche-colonne", gauche: ".planche-outils, .planche-recherche-carte, [data-planche-menu-principal]" }}
      fenetreCle={`${detache}|${hautDocquee ?? ""}`}
    />
  ) : null;

  const carteDetache =
    detache === "fenetre" ? (
      <div className="planche-detache-fond" data-planche-detache-fond>
        <div className="planche-detache" role="status" data-planche-detache-carte>
          <h3>{t("planche.detache.titre")}</h3>
          <p>{t("planche.detache.texte")}</p>
          <div className="barre-groupe">
            <button type="button" className="planche-detache-afficher" onClick={() => fenetreRef.current?.focus()}>
              {t("planche.detache.afficher")}
            </button>
            <button type="button" onClick={rattacher} data-planche-rattacher>
              {t("planche.rattacher")}
            </button>
          </div>
          <p className="inspecteur-aide">{t("planche.detache.aide")}</p>
        </div>
      </div>
    ) : null;

  // Écran tactile : l'équivalent du survol de la colonne — un toucher sur elle (ou sur le chevron) fait paraître le chevron
  // pendant DUREE_COLONNE_TOUCHEE ms, puis il disparaît ; chaque nouveau toucher relance le délai.
  const [colonneTouchee, setColonneTouchee] = useState(false);
  const colonneToucheeMinuterie = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toucherColonne = useCallback((e: { pointerType: string }) => {
    if (e.pointerType !== "touch" && e.pointerType !== "pen") return;
    if (colonneToucheeMinuterie.current) clearTimeout(colonneToucheeMinuterie.current);
    setColonneTouchee(true);
    colonneToucheeMinuterie.current = setTimeout(() => setColonneTouchee(false), DUREE_COLONNE_TOUCHEE);
  }, []);
  useEffect(() => () => {
    if (colonneToucheeMinuterie.current) clearTimeout(colonneToucheeMinuterie.current);
  }, []);

  // Chevron de la colonne : centré sur sa hauteur et collé à son bord gauche, recalculé quand elle change de taille.
  useLayoutEffect(() => {
    const n = colonneRef.current;
    const r = racineRef.current;
    if (!n || !r) return;
    const placer = () => {
      const a = n.getBoundingClientRect();
      // Mesuré depuis la zone « vue » (sous le bandeau d'en-tête), qui est le bloc conteneur du chevron.
      const b = (r.querySelector("[data-planche-cadre]") ?? r).getBoundingClientRect();
      r.style.setProperty("--colonne-bascule-droite", `${Math.round(b.right - a.left)}px`);
      r.style.setProperty("--colonne-bascule-haut", `${Math.round(a.top - b.top + a.height / 2)}px`);
      // Triade d'orientation : sur l'axe vertical des boutons de la colonne, juste au-dessus d'elle (coin haut droit).
      const picto = n.querySelector("[data-planche-panneau-icone] .canevas-picto")?.getBoundingClientRect();
      const vue = hoteRef.current?.getBoundingClientRect();
      vueRef.current?.ancrerTriade(picto && vue && picto.width > 0 ? { x: picto.left + picto.width / 2 - vue.left, bas: a.top - vue.top } : null);
    };
    placer();
    const Observateur = (n.ownerDocument.defaultView as (Window & typeof globalThis) | null)?.ResizeObserver ?? globalThis.ResizeObserver;
    const obs = Observateur ? new Observateur(placer) : null;
    obs?.observe(n);
    obs?.observe(r);
    return () => obs?.disconnect();
  }, [colonneRepliee, detache]);

  // La Planche est rendue dans sa porte (portail) : dans la page, la porte est posée dans `emplacement` ; détachée,
  // elle vit dans la fenêtre séparée et la carte d'état prend sa place ici.
  const planche = (
    <div ref={racineRef} className={`planche${tactile ? " planche-tactile" : ""}${volet ? " volet-ouvert" : ""}${outilsReplies ? " outils-replies" : ""}${colonneRepliee ? " colonne-repliee" : ""}${colonneTouchee ? " colonne-touchee" : ""}${detache !== "non" ? " est-detache" : ""}${dans !== undefined ? " dans-contexte" : ""}${isolement ? " est-isole" : ""}`} data-planche data-outil-actif={outilId} data-planche-detache={detache}>
      <div className="planche-vue-cadre" data-planche-cadre>
        <div
          ref={hoteRef}
          className="planche-vue"
          tabIndex={0}
          role="application"
          aria-label={t("planche.vue")}
          aria-roledescription="zone de dessin"
          // Lot 4 : curseur propre à l'outil actif (pictogramme et croix au point actif).
          style={{ cursor: outilExtensionActif ? outilExtensionActif.curseur : lireCleOutilExtension(outilId) || IDS_POINTAGE_L8.includes(outilId) || outilId === ID_COURSE_SOLAIRE || outilId === ID_DIAGRAMME_SOLAIRE || outilId === ID_ALTITUDE_TERRAIN || outilId === ID_COTE_FOND_DAO ? "crosshair" : curseurOutil(outilId, pictoOutil(outilId)) }}
          data-planche-vue
          data-planche-curseur={outilId}
        >
          {webgl === "indisponible" && <p className="planche-webgl" role="alert">{t("planche.webgl")}</p>}
          {sessionUi && <BandeauSessionDessin participants={sessionUi.participants} moi={sessionUi.moi ?? ""} couleurs={couleursSession} canal={sessionUi.canal} lecture={lectureSession} onOuvrir={() => setPanneau("session-dessin")} />}
          {selecteurEtage && niveaux.length > 0 && (
            <SelecteurEtage
              niveaux={niveaux}
              choisi={etageChoisi}
              picto={COMMANDE_ETAGE.picto}
              raccourci={COMMANDE_ETAGE.raccourci}
              lecture={readOnly}
              erreurCoupe={erreurNiveau === "coupe"}
              onChoisir={(id) => choisirEtage(id)}
              onCoupe={poserCoupeNiveau}
              onFermer={() => {
                setSelecteurEtage(false);
                if (etageRef.current !== null) choisirEtage(null);
                hoteRef.current?.focus();
              }}
            />
          )}
          {(OUTILS_VOLUME_MODIFIABLE as readonly string[]).includes(outilId) && (
            <OptionVolumesModifiables
              coche={volumesModifiables}
              lecture={readOnly}
              onBasculer={(coche) => {
                volumesModifiablesRef.current = coche;
                setVolumesModifiables(coche);
                rafraichir();
              }}
            />
          )}
          {dans !== undefined && volumeDe(hist.present.modele, dans)?.volume.ouvert && <EncartVolumeOuvert sources={sourcesAffichees(hist.present.modele, dans)} />}
          {outilId === "rampe" && <ProfilRampe modele={hist.present.modele} calcul={vue.rampe?.calcul ?? null} pente={vue.rampe?.pente ?? 0} arrivee={arriveeRampe} ecrire={ecrireMetres} />}
          {variantes.length > 0 && <SelecteurVariante variantes={variantes} active={varianteCourante?.id ?? null} picto={COMMANDE_VARIANTES.picto} lecture={readOnly} onChoisir={choisirVariante} />}
          {comparatifVariantes && (
            <ComparerVariantes
              colonnes={comparatifVariantes}
              picto={COMMANDE_VARIANTES.picto}
              onExporter={() => telechargerFichier(new Blob([csvComparatif(comparatifVariantes)], { type: "text/csv;charset=utf-8" }), t("planche.variantes.comparer.fichier"))}
              onFermer={() => {
                setComparatifVariantes(null);
                hoteRef.current?.focus();
              }}
            />
          )}
          {panneau === "plan-de-vol" && planVol && planVol.plans.length > 0 && (
            <FrisePlanDeVol
              plages={plagesDuPlan(planVol)}
              titres={libellesVol.map((l) => l.titre)}
              courant={courantVol}
              progression={progressionVol}
              onChoisir={allerAuPlanVol}
              onSeparation={(i, x) => setBrouillonVol((b) => (b ? { ...b, plan: reglerSeparation(b.plan, i, x) } : b))}
              modifiable={lectureVol === null}
            />
          )}
          {panneau === "plan-de-vol" && planVol && lectureVol && courantVol !== null && (
            <BandeauLecturePlanDeVol i={courantVol} n={planVol.plans.length} titre={libellesVol[courantVol]?.titre ?? ""} enPause={lectureVol.pause} onPrecedent={() => sautVol(-1)} onPause={basculerPauseVol} onSuivant={() => sautVol(1)} />
          )}
          {cadreImage && (
            <div className="planche-cadre-image" style={{ left: cadreImage.x, top: cadreImage.y, width: cadreImage.l, height: cadreImage.h }} aria-hidden="true" data-planche-cadre-image>
              <span>{t("planche.echange.image.cadre", { largeur: String(tailleImage.largeur), hauteur: String(tailleImage.hauteur) })}{imageTransparente ? t("planche.echange.image.fond") : ""}</span>
            </div>
          )}
        </div>
        <AvisExtensions avis={avisExtensions} onFermer={(cle) => setAvisExtensions((liste) => liste.filter((a) => a.cle !== cle))} />
        {/* Cas 2, lot 5 (n° 18 et 110) : altitude du point visé ; course solaire depuis le point cliqué. */}
        {vue.inference && <EtiquetteVise z={vue.inference.point.z} reference={referenceNiveaux} />}
        {outilId === ID_ALTITUDE_TERRAIN && vue.inference && (() => {
          // Cas 4, lot C3, étape 1 : altitude du terrain chargé sous le curseur, avec sa source.
          const a = altitudeTerrainSite(hist.present.modele, vue.inference.point.x, vue.inference.point.y);
          // Le zéro et le système vertical lus sont ceux du terrain chargé (une seule source pour le même zéro).
          const zero = a ? a.info.zero : referenceNiveaux;
          const systeme = a?.info.systemeVertical ?? systemeVerticalTerrain ?? "";
          // Au-dessus du point visé (maquette c3-etape-1b), dans le repère de la vue.
          const ecranVise = vueRef.current?.versEcran(vue.inference.point) ?? null;
          return (
            <p className="planche-terrain-lecture" aria-live="off" style={ecranVise ? { left: ecranVise.x, top: ecranVise.y } : undefined} data-planche-terrain-lecture={a ? a.z : "hors"}>
              {a && zero != null ? (
                <>
                  <b>{t("planche.terrain.altitude.etiquette", { produit: t(`planche.terrain.altitude.produit.${a.info.produit}`), ngf: motTerrain(zero + a.z), systeme, rel: (a.z >= 0 ? "+" : "") + motTerrain(a.z) })}</b>
                  <br />
                  <span>{t("planche.terrain.altitude.terrain", { version: a.info.sources.map((x) => x.titre ?? x.versionId).join(", "), ref: a.info.referenceVerticale })}</span>
                </>
              ) : (
                t("planche.terrain.altitude.consigne")
              )}
            </p>
          );
        })()}
        {courseSolaireCalc && <DiagrammeCourseSolaire resultat={courseSolaireCalc} reference={referenceNiveaux} onFermer={() => setCourseSolaireCalc(null)} />}
        {consultation ? (
          <div className="planche-bandeau-version planche-bandeau-consultation" role="status" data-planche-consultation={consultation.jalon?.id ?? "courante"}>
            {t("planche.lecture.bandeau", { quoi: consultation.jalon ? t("planche.lecture.jalon", { nom: consultation.jalon.nom, indice: consultation.jalon.indice ? ` (${consultation.jalon.indice})` : "" }) : `« ${nomCourant} »` })} · {afficherRaccourci(raccourciConsultation)}
          </div>
        ) : (
          originalBrouillon && (
            <div className="planche-bandeau-version planche-bandeau-brouillon" role="status" data-planche-brouillon-bandeau>
              {t("planche.brouillon.bandeau", { nom: nomAffiche(originalBrouillon) })}
            </div>
          )
        )}
        {deuxTemps && (() => {
          // Menu par familles (maquette c4-deux-temps-familles.png) : familles en tête, commandes actuelles ensuite ; une
          // famille ouverte montre ses commandes ; la recherche filtre par nom et Entrée lance la commande choisie.
          const nomFamille = (f: FamilleDeuxTemps) => t(`planche.deux-temps.famille.${f}` as CleMessage);
          const porteDe = (f: FamilleDeuxTemps) => FAMILLES_DEUX_TEMPS.find((x) => x.id === f)!.porte;
          // Protocole 1.8 : les commandes des extensions installées rangées dans une famille s'y listent après celles de
          // la Planche, et la recherche les trouve aussi ; une commande indisponible (motif) ne se lance pas.
          type EntreeMenu = { readonly id: string; readonly raccourci: string; readonly nom: string; readonly lancer: () => void; readonly aussi?: string };
          const duRegistre = (c: EntreeRegistre): EntreeMenu => ({ id: c.id, raccourci: c.raccourci, nom: t(c.libelle), lancer: () => executerCommandeRef.current(c) });
          const deLExtension = (c: CommandeListe): EntreeMenu => ({ id: c.id, raccourci: c.raccourci, nom: c.nom, lancer: () => void (!c.motif && c.executer()), ...(c.raccourciSecond !== undefined ? { aussi: c.raccourciSecond } : {}) });
          const duCatalogue = (o: { readonly id: string; readonly raccourci: string }): EntreeMenu => ({ id: `outil:${o.id}`, raccourci: o.raccourci, nom: nomOutil(outilParId(o.id)!), lancer: () => choisirOutil(o.id) });
          const nomDe = (c: EntreeMenu) => c.nom;
          const resultats = rechercheDT === null ? [] : [...rechercherCommandes(rechercheDT, (c) => t(c.libelle), familleDT).map(duRegistre), ...rechercherCommandes(rechercheDT, nomDe, familleDT, OUTILS_TROIS_TEMPS.map(duCatalogue)), ...rechercherCommandes(rechercheDT, nomDe, familleDT, commandesExtTroisTemps.map(deLExtension))];
          const choisi = Math.min(choixDT, Math.max(0, resultats.length - 1));
          const lancer = (c: EntreeMenu) => {
            finirDeuxTempsRef.current();
            c.lancer();
          };
          const famillesMenu = famillesAvec(commandesExtTroisTemps);
          // F20, lot 0 (maquette f20-lot0-c) : les 4 plus récentes en tête, sans touche propre ; raccourci rappelé en gris.
          const recentesDT = prefsSandbox.preferences.recentes.flatMap((cle): { cle: string; nom: string; raccourci: string | null; lancer: () => void }[] => {
            if (cle === "commande:repeter-commande") return [];
            if (cle.startsWith("outil:")) {
              const o = outilsOfferts.find((x) => x.id === cle.slice(6));
              return o ? [{ cle, nom: nomOutil(o), raccourci: raccourciOutil(o), lancer: () => choisirOutil(o.id) }] : [];
            }
            const c = commandesListe.find((x) => `commande:${x.id}` === cle);
            return c ? [{ cle, nom: c.nom, raccourci: c.raccourci, lancer: () => (c.motif ? setMessage(c.motif) : c.executer()) }] : [];
          }).slice(0, 4);
          recentesDTRef.current = !familleDT && rechercheDT === null ? recentesDT : [];
          // Porte Collaboration : « Répéter la dernière commande (Pousser/Tirer) », nom de ce qui serait répété.
          const nomARepeter = (() => {
            const cle = prefsSandbox.preferences.recentes.find((k) => k !== "commande:repeter-commande");
            if (!cle) return null;
            if (cle.startsWith("outil:")) {
              const o = outilParId(cle.slice(6));
              return o ? nomOutil(o) : null;
            }
            return commandesListe.find((x) => `commande:${x.id}` === cle)?.nom ?? null;
          })();
          return (
            <div className="planche-deux-temps" role="status" aria-live="polite" data-planche-deux-temps data-planche-deux-temps-famille={familleDT ?? undefined}>
              <p>
                <b>{afficherRaccourci(familleDT ? `${ENTREE_DEUX_TEMPS}, ${porteDe(familleDT)}` : ENTREE_DEUX_TEMPS)}…</b>{" "}
                {rechercheDT !== null ? t("planche.deux-temps.recherche") : familleDT ? t("planche.deux-temps.famille-puis", { famille: nomFamille(familleDT) }) : t("planche.deux-temps.puis-ou-nom")}
              </p>
              <input
                type="search"
                className="planche-deux-temps-recherche"
                data-planche-deux-temps-recherche
                aria-label={familleDT ? t("planche.deux-temps.chercher-dans", { famille: nomFamille(familleDT) }) : t("planche.deux-temps.chercher")}
                placeholder={familleDT ? t("planche.deux-temps.chercher-dans", { famille: nomFamille(familleDT) }) : t("planche.deux-temps.chercher")}
                value={rechercheDT ?? ""}
                ref={(el) => {
                  if (el && rechercheDT !== null && document.activeElement !== el) el.focus();
                }}
                onFocus={() => ouvrirRechercheDT()}
                onChange={(e) => {
                  setRechercheDT(e.target.value);
                  setChoixDT(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.preventDefault();
                    finirDeuxTempsRef.current();
                  } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                    e.preventDefault();
                    if (resultats.length) setChoixDT((choisi + (e.key === "ArrowDown" ? 1 : resultats.length - 1)) % resultats.length);
                  } else if (e.key === "Enter") {
                    e.preventDefault();
                    const c = resultats[choisi];
                    if (c) lancer(c);
                  }
                }}
              />
              {rechercheDT !== null && rechercheDT.trim() !== "" ? (
                <ul className="planche-deux-temps-une" data-planche-deux-temps-resultats>
                  {resultats.length === 0 && <li>{t("planche.deux-temps.aucune")}</li>}
                  {resultats.map((c, i) => {
                    const f = troisTemps(c.raccourci)?.famille;
                    return (
                      <li key={c.id} className={i === choisi ? "est-choisi" : undefined} data-planche-deux-temps-resultat={c.id} aria-selected={i === choisi} onPointerDown={(e) => { e.preventDefault(); lancer(c); }}>
                        <kbd>{afficherRaccourci(touchesApresEntree(c))}</kbd> {c.nom}
                        {f && <small> · {nomFamille(f)}</small>}
                      </li>
                    );
                  })}
                </ul>
              ) : familleDT ? (() => {
                // F14 lot 0 (maquette f14-lot0-b) : une famille partagée (Maj+M « Matières et rendu ») range ses commandes par
                // rubrique, chacune sous son titre, d'après la famille de commande ; une rubrique vide ne s'affiche pas.
                const ligne = (c: EntreeMenu) => (
                  <li key={c.id} data-planche-deux-temps-commande={c.id}>
                    <kbd>{afficherRaccourci(troisTemps(c.raccourci)!.touche)}</kbd> {c.nom}
                    {c.id === "repeter-commande" && nomARepeter && <small className="planche-deux-temps-rappel"> ({nomARepeter})</small>}
                    {c.aussi && <small className="planche-deux-temps-aussi" data-planche-deux-temps-aussi> · {t("planche.deux-temps.aussi", { raccourci: afficherRaccourci(c.aussi) })}</small>}
                  </li>
                );
                const registre = commandesDeLaFamille(familleDT).filter((c) => !masquees.has(`commande:${c.id}`));
                const autres = [...commandesDeLaFamille(familleDT, OUTILS_TROIS_TEMPS).map(duCatalogue), ...commandesDeLaFamille(familleDT, commandesExtTroisTemps).map(deLExtension)];
                const rubriques = RUBRIQUES_DEUX_TEMPS[familleDT];
                if (!rubriques) return <ul className="planche-deux-temps-une">{[...registre.map(duRegistre), ...autres].map(ligne)}</ul>;
                const rangees = new Set(rubriques.map((r) => r.famille));
                const horsRubrique = registre.filter((c) => !rangees.has(c.famille));
                return (
                  <>
                    {rubriques.map((r) => {
                      const dedans = registre.filter((c) => c.famille === r.famille);
                      return dedans.length === 0 ? null : (
                        <div key={r.famille} data-planche-deux-temps-rubrique={r.famille}>
                          <div className="planche-deux-temps-titre">{t(`planche.deux-temps.rubrique.${r.libelle}` as CleMessage)}</div>
                          <ul className="planche-deux-temps-une">{dedans.map(duRegistre).map(ligne)}</ul>
                        </div>
                      );
                    })}
                    {horsRubrique.length + autres.length > 0 && <ul className="planche-deux-temps-une">{[...horsRubrique.map(duRegistre), ...autres].map(ligne)}</ul>}
                  </>
                );
              })() : (
                <>
                  {recentesDT.length > 0 && (
                    <>
                      <div className="planche-deux-temps-titre">{t("planche.deux-temps.recentes")}</div>
                      <ul className="planche-deux-temps-une" data-planche-deux-temps-recentes>
                        {recentesDT.map((r, i) => (
                          <li key={r.cle} className={i === choixRecenteDT ? "est-choisi" : undefined} aria-selected={i === choixRecenteDT} data-planche-deux-temps-recente={r.cle} onPointerDown={(e) => { e.preventDefault(); finirDeuxTempsRef.current(); r.lancer(); }}>
                            {r.nom}
                            {r.raccourci && <small className="planche-deux-temps-rappel"> · {afficherRaccourci(r.raccourci)}</small>}
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  {famillesMenu.length > 0 && (
                    <>
                      <div className="planche-deux-temps-titre">{t("planche.deux-temps.familles")}</div>
                      <ul>
                        {famillesMenu.map((f) => (
                          <li key={f.id} className="planche-deux-temps-porte" data-planche-deux-temps-porte={f.id}>
                            <kbd>{afficherRaccourci(f.porte)}</kbd> {nomFamille(f.id)} <small>›</small>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  <div className="planche-deux-temps-titre">{t("planche.deux-temps.commandes")}</div>
                  <ul>
                    {COMMANDES_DEUX_TEMPS.map((c) => (
                      <li key={c.id} data-planche-deux-temps-commande={c.id}>
                        <kbd>{afficherRaccourci(secondTemps(c.raccourci) ?? "")}</kbd> {t(c.libelle)}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <p className="planche-deux-temps-pied">
                {rechercheDT !== null ? t("planche.deux-temps.pied-recherche") : familleDT ? t("planche.deux-temps.pied-famille") : t("planche.deux-temps.pied")}
              </p>
            </div>
          );
        })()}
      </div>

      {/* Bandeau d'en-tête (24 novembre 2026, à la manière de l'UI Shell de Carbon, sans logo ni marque) : 48 px sombres en
          haut de la Planche, le menu dans le carré gauche, puis « Planche » et le nom de la Planche ouverte ; même bandeau dans
          la page et en fenêtre détachée. Au téléphone, le bandeau s'efface (display: contents) et le menu reste une carte
          flottante déplaçable (appui de 2 s), comme avant. L'état d'enregistrement reste annoncé aux lecteurs d'écran ;
          seule une erreur d'enregistrement s'affiche. */}
      <div className="planche-bandeau" role="group" aria-label={t("planche.bandeau")} data-planche-bandeau>
        <MenuPlanche planches={indexPlanches.planches} courante={plancheDe(indexPlanches)} etat={etatSauvegarde} serveur={etatServeur} actions={actionsMenu} extensions={extensionsMenu} formatsDxf={formatsDxf} deplacable={etroit} />
        <p className="planche-bandeau-nom" data-planche-bandeau-nom>
          <span className="planche-bandeau-prefixe" translate="no">{t("planche.bandeau.prefixe")}</span>{!nomDansFil && <> <span>{nomCourant}</span></>}
        </p>
        {!etroit && <MenusBandeau menus={menusBandeau} />}
        {!etroit && <ActionsBandeau groupes={[groupeHistorique, groupeVue]} />}
        {!etroit && (
          <div className="planche-bandeau-droite" data-planche-bandeau-droite>
            <BoutonBandeau a={actionBandeauDroite} />
          </div>
        )}
      </div>
      <p className="sr-only" role="status" aria-live="polite" data-planche-brouillon data-sauvegarde={etatSauvegarde}>
        {t(`planche.sauvegarde.${etatSauvegarde}`)}
      </p>
      {etatSauvegarde !== "erreur" && etatServeur.genre === "refus" && <BandeauRefusServeur refus={etatServeur} />}
      {etatServeur.genre === "conflit" && etatServeur.serveur && (
        <DialogueConflitServeur
          nom={nomCourant}
          conflit={{ ...etatServeur, serveur: etatServeur.serveur }}
          occupe={conflitOccupe}
          echec={conflitEchec}
          onDeux={() => void resoudreConflit("deux")}
          onMienne={() => void resoudreConflit("mienne")}
          onServeur={() => void resoudreConflit("serveur")}
        />
      )}
      {etatSauvegarde === "erreur" && (
        <p className="planche-sauvegarde-erreur" role="alert" data-planche-sauvegarde-erreur>
          <span>{t("planche.sauvegarde.erreur")}</span>
          <button type="button" onClick={() => (brouillonCharge ? setEssaiSauvegarde((n) => n + 1) : setEssaiLecture((n) => n + 1))}>{t("planche.sauvegarde.reessayer")}</button>
        </p>
      )}
      {barresOutils}
      {origineOuverte && (
        <PanneauOrigineComposant
          modele={hist.present.modele}
          occurrences={occurrencesSelectionnees()}
          chemins={cheminsSelection()}
          contexte={histContexte.courant}
          lecture={readOnly}
          separateurDecimal={SEPARATEUR_DECIMAL}
          onApercu={apercuOrigine}
          onAppliquer={appliquerOrigine}
          onFermer={() => setOrigineOuverte(false)}
        />
      )}
      {ui.barreReperes.visible && (
        <BarreReperes
          contexte={histContexte.courant}
          precedents={histContexte.precedents.length}
          face={faceMonde() !== null}
          outilId={outilId}
          telephone={etroit}
          separateurDecimal={SEPARATEUR_DECIMAL}
          reference={racineRef}
          fenetreCle={detache}
          demandeListe={demandeListeReperes}
          demandeInspecteur={demandeInspecteurReperes}
          enregistres={reperesEnregistres(hist.present.modele)}
          nomActif={nomActifRepere}
          modifie={etatRepere === "modifie"}
          onActiverEnregistre={activerRepereEnregistre}
          onCommande={executerRepere}
          onPlacer={() => choisirOutil("axes")}
          onOrigine={origineReperes}
          onPivoter={pivoterReperes}
          onPlan={(pl: PlanRepere) => changerContexte({ ...histContexteRef.current.courant, plan: pl })}
          onVerrou={(v: boolean) => changerContexte({ ...histContexteRef.current.courant, verrou: v })}
          onFermer={() => afficherBarreReperes(false)}
        />
      )}
      {barreActions}
      {/* Agents (F23, lot 1 ; point 47) : bouton du coin bas droit de la vue, à gauche de la colonne, au-dessus de la barre
          d'état ; la boîte s'ancre au-dessus de lui (au téléphone, en plein écran). Hors du volet : au téléphone, le
          volet est la barre du bas, mesurée pour placer le reste. */}
      {panneau === "propositions" && (
        <PanneauPropositions key={indexPlanches.courante} picto={COMMANDES_AGENTS[1].picto} lecture={readOnly || sessionUi !== null}
          lire={(texte) => panneauRef.current === "propositions" && indexRef.current.courante === indexPlanches.courante
            ? propositionsLocales.lire(texte, etatPropositionLocale())
            : { ok: false, raison: "perimee" }}
          appliquer={(apercu) => propositionsLocales.appliquer(apercu, etatPropositionLocale(), (modele) =>
            operer(t("planche.propositions.operation"), () => ({ modele })))}
          fermer={() => setPanneau(null)} />
      )}
      <BoutonAgents picto={COMMANDES_AGENTS[0]!.picto} ouvert={panneau === "agents"} onBasculer={() => setPanneau(panneau === "agents" ? null : "agents")} />
      {panneau === "agents" && (
        <PanneauAgents plancheId={indexPlanches.courante} nomPlanche={nomCourant} picto={COMMANDES_AGENTS[0]!.picto} origine={typeof location === "undefined" ? "" : location.origin} onFermer={() => setPanneau(null)} />
      )}

      {/* Volet : au bureau, `display: contents` (barre d'outils à gauche, pied en bas, comme avant) ; au téléphone,
          un seul volet bas dans le flux — outils en rangée, consigne, touches, Mesures — rien ne recouvre le dessin. */}
      <div className="planche-volet" ref={voletRef} data-planche-volet>
      <div className="planche-poignee" aria-hidden="true">
        <span />
      </div>
      <div className="planche-recherche-carte">
        {listeOutils("loupe")}
      </div>
      <div ref={railRef} onKeyDown={naviguerRail} className="planche-outils" role="toolbar" aria-label={t("planche.outils")} aria-orientation="vertical" data-planche-outils-replies={outilsReplies}>
        <button type="button" className="outil outil-fixe-haut planche-outils-bascule" aria-expanded={!outilsReplies} onClick={() => setOutilsReplies(!outilsReplies)} title={outilsReplies ? t("planche.outils.deplier") : t("planche.outils.replier")} aria-label={outilsReplies ? t("planche.outils.deplier") : t("planche.outils.replier")} data-planche-outils-bascule>
          <IconeSandbox nom={outilsReplies ? "deplier" : "replier"} className="outil-picto" />
          <span className="outil-libelle" aria-hidden="true">{t("planche.outils.replier")}</span>
        </button>
        {barre.map((o) => boutonOutil(o))}
        {recentOutil && (
          <>
            <span className="planche-separateur" role="separator" />
            {boutonOutil(recentOutil)}
          </>
        )}
        <button type="button" className="outil outil-fixe-bas" aria-expanded={grille} aria-controls={grille ? "planche-grille" : undefined} onClick={() => setGrille(!grille)} title={t("planche.plus")} aria-label={t("planche.plus")} data-planche-plus>
          <IconeSandbox nom="plusOutils" className="outil-picto" />
          <span className="outil-libelle" aria-hidden="true">{t("planche.plus")}</span>
        </button>
      </div>

      {grille && (
        <div className="planche-grille" id="planche-grille" role="dialog" aria-label={t("planche.grille")} ref={grilleDom} data-planche-grille>
          {/* Favoris et regroupements avant les familles ; une ligne de séparation entre sections (comme SketchUp). */}
          {[
            { cle: "favoris", libelle: t("planche.grille.favoris"), entrees: prefsSandbox.preferences.favoris },
            ...prefsSandbox.preferences.regroupements.map((g) => ({ cle: `groupe-${g.id}`, libelle: g.nom, entrees: g.entrees })),
          ]
            .filter((x) => x.entrees.length > 0)
            .map((x) => (
              <section key={x.cle} aria-label={x.libelle} data-planche-grille-section={x.cle}>
                <h4 className="sr-only">{x.libelle}</h4>
                <div className="planche-grille-tuiles">
                  {x.entrees.map((cle) => {
                    if (masquees.has(cle)) return null;
                    const e = entreeDeCle(cle);
                    if (e?.nature === "outil") {
                      const o = outilParId(e.id);
                      return o ? <span key={cle} style={{ display: "contents" }}>{boutonOutil(o, true)}</span> : null;
                    }
                    const c = e?.nature === "commande" ? commandesListe.find((x) => x.id === e.id) : undefined;
                    if (!c) return null;
                    return (
                      <button key={cle} type="button" className={`outil${c.motif ? " est-indisponible" : ""}`} aria-disabled={c.motif ? true : undefined} title={c.motif ? `${c.nom} — ${c.motif}` : `${c.nom} (${afficherRaccourci(c.raccourci)})`} aria-label={c.nom} onClick={() => { if (!c.motif) { setGrille(false); c.executer(); } }} data-planche-commande={c.id}>
                        <Pictogramme picto={c.picto} className="outil-picto" />
                        <span className="outil-libelle" aria-hidden="true">{c.nom}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
          {sections.map((s) => (
            <section key={s.libelle} aria-label={s.libelle}>
              <h4 className="sr-only">{s.libelle}</h4>
              <div className="planche-grille-tuiles">{s.outils.map((o) => boutonOutil(o, true))}</div>
            </section>
          ))}
          <div className="planche-grille-pied">
            <button type="button" className="planche-grille-modifier" onClick={() => { setGrille(false); setPanneau("personnaliser"); }} title={t("planche.grille.modifier.aide")} data-planche-grille-modifier>
              {t("planche.grille.modifier")}
            </button>
          </div>
        </div>
      )}

      <nav ref={colonneRef} className="planche-colonne" aria-label={t("canevas.panneaux")} onPointerDown={toucherColonne}>
        {COLONNE.map(({ id, picto, bas }) => (
          // Extensions : le panneau d'une extension désactivée n'est pas offert.
          masquees.has(`panneau:${id}`) ? null : <button key={id} type="button" className={`canevas-icone${bas ? " planche-colonne-bas" : ""}`} aria-pressed={panneau === id} onClick={() => setPanneau(panneau === id ? null : id)} title={t(`panneau.${id}` as "panneau.info-entite")} data-planche-panneau-icone={id}>
            <Pictogramme className="canevas-picto" picto={picto} />
            <span className="canevas-etiquette">{t(`panneau.${id}` as "panneau.info-entite")}</span>
          </button>
        ))}
        {panneauxInstalles.map((x) => (
          <button key={x.cle} type="button" className="canevas-icone planche-colonne-bas" aria-pressed={panneauExtensionOuvert?.cle === x.cle} onClick={() => setPanneauExtension(panneauExtensionOuvert?.cle === x.cle ? null : { extension: x.paquet.fiche.id, panneau: x.id })} title={x.titre} data-planche-panneau-icone={x.cle}>
            {x.image ? <IconeExtension image={x.image} className="canevas-picto" /> : <Pictogramme className="canevas-picto" picto={PICTO_EXTENSION_INSTALLEE} />}
            <span className="canevas-etiquette">{x.titre}</span>
          </button>
        ))}
      </nav>
      {/* Chevron plier / déplier (comme SketchUp) : à mi-hauteur, au bord gauche de la colonne ; avec une souris, il apparaît
          au survol de la colonne ou du chevron et au clavier (focus) ; sur écran tactile (pas de survol), un toucher sur la
          colonne ou sur lui le fait paraître environ 3 s (`colonne-touchee`). */}
      <button type="button" className="planche-colonne-bascule" onPointerDown={toucherColonne} aria-expanded={!colonneRepliee} onClick={() => setColonneRepliee(!colonneRepliee)} title={colonneRepliee ? t("planche.colonne.deplier") : t("planche.colonne.replier")} aria-label={colonneRepliee ? t("planche.colonne.deplier") : t("planche.colonne.replier")} data-planche-colonne-bascule>
        <IconeSandbox nom={colonneRepliee ? "replier" : "deplier"} />
      </button>
      {/* Famille F02 (lots 0 à 6) : panneau de l'outil actif, quand aucun autre panneau n'est ouvert. */}
      {!panneau && outilId === "lire-pente" && <PanneauLirePente vue={vue} sep={SEPARATEUR_DECIMAL} />}
      {!panneau && outilId === "rendre-coplanaire" && (
        <PanneauRendreCoplanaire
          vue={vue}
          configurer={configurerOutil}
          appliquer={() => {
            envoyerTouche("Entree", "enfoncee");
            envoyerTouche("Entree", "relachee");
          }}
          lecture={readOnly}
        />
      )}
      {!panneau && outilId === "etirer" && (
        <PanneauEtirer
          vue={vue}
          sep={SEPARATEUR_DECIMAL}
          configurer={configurerOutil}
          appliquer={() => {
            envoyerTouche("Entree", "enfoncee");
            envoyerTouche("Entree", "relachee");
          }}
          lecture={readOnly}
        />
      )}
      {!panneau && outilId === "copier-chemin" && (
        <PanneauCopierChemin
          vue={vue}
          sep={SEPARATEUR_DECIMAL}
          configurer={configurerOutil}
          appliquer={() => {
            envoyerTouche("Entree", "enfoncee");
            envoyerTouche("Entree", "relachee");
          }}
          lecture={readOnly}
        />
      )}
      {!panneau && outilId === "projeter-face" && (
        <PanneauProjeterFace
          vue={vue}
          sep={SEPARATEUR_DECIMAL}
          configurer={configurerOutil}
          appliquer={() => {
            envoyerTouche("Entree", "enfoncee");
            envoyerTouche("Entree", "relachee");
          }}
          lecture={readOnly}
        />
      )}
      {!panneau && outilId === "deformer" && (
        <PanneauDeformer
          vue={vue}
          sep={SEPARATEUR_DECIMAL}
          configurer={configurerOutil}
          appliquer={() => {
            envoyerTouche("Entree", "enfoncee");
            envoyerTouche("Entree", "relachee");
          }}
          lecture={readOnly}
        />
      )}
      {!panneau && outilId === "plier" && (
        <PanneauPlier
          vue={vue}
          sep={SEPARATEUR_DECIMAL}
          configurer={configurerOutil}
          appliquer={() => {
            envoyerTouche("Entree", "enfoncee");
            envoyerTouche("Entree", "relachee");
          }}
          lecture={readOnly}
        />
      )}
      {panneau === "personnaliser" && (
        <section className="planche-panneau" aria-label={t("panneau.personnaliser")} data-planche-panneau="personnaliser">
          <header className="canevas-panneau-tete">
            <h3>{t("panneau.personnaliser")}</h3>
            <button type="button" className="canevas-fermer" onClick={() => setPanneau(null)} aria-label={t("panneau.fermer", { titre: t("panneau.personnaliser") })}><IconeSandbox nom="fermer" /></button>
          </header>
          <div className="canevas-panneau-corps">
            <PanneauPersonnaliser
              key={barreEditee.jeton}
              groupeInitial={barreEditee.groupe}
              preferences={prefsSandbox.preferences}
              extensionsEffectives={extensionsEffectives}
              etat={prefsSandbox.etat}
              outils={outilsOfferts}
              commandes={commandesListe.filter((c) => CLES_PERSONNALISABLES.includes(`commande:${c.id}`)).map((c) => ({ id: c.id, picto: c.picto, nom: c.nom }))}
              modifier={prefsSandbox.modifier}
              reinitialiser={prefsSandbox.reinitialiser}
            />
          </div>
        </section>
      )}
      {panneau === "materiaux" && (
        <section className="planche-panneau" aria-label={t("panneau.materiaux")} data-planche-panneau="materiaux">
          <header className="canevas-panneau-tete">
            <h3>{t("panneau.materiaux")} <small className="planche-matieres-raccourci" data-planche-matieres-raccourci>(<kbd>{afficherRaccourci("Ctrl+Maj+Espace, Maj+M, M")}</kbd>)</small></h3>
            <button type="button" className="canevas-fermer" onClick={() => setPanneau(null)} aria-label={t("panneau.fermer", { titre: t("panneau.materiaux") })}><IconeSandbox nom="fermer" /></button>
          </header>
          <div className="canevas-panneau-corps">
            <PanneauMateriaux
              modele={hist.present.modele}
              courant={materiau}
              lecture={readOnly}
              selection={apercuMatDepartRef.current ?? selectionRef.current}
              dans={dansRef.current}
              chemin={cheminRef.current}
              demande={matDemande}
              onSelectionner={selectionnerMatiere}
              onApercu={(ids) => {
                if (ids === null) {
                  const depart = apercuMatDepartRef.current;
                  if (depart === null) return;
                  apercuMatDepartRef.current = null;
                  setSelection(depart);
                } else {
                  apercuMatDepartRef.current ??= selectionRef.current;
                  setSelection(ids);
                }
                rafraichir();
              }}
              onModifier={(id, champs) => {
                const r = modifierMatiere(histRef.current.present.modele, id, champs);
                if (!r.ok) return r.erreur;
                appliquer({ etat: null, modele: r.modele }, t("planche.matieres.op.modifier"));
                return null;
              }}
              onSupprimer={(id, report) => {
                const r = supprimerMatiere(histRef.current.present.modele, id, report);
                if (!r.ok) return r.erreur;
                appliquer({ etat: null, modele: r.modele }, t("planche.matieres.op.supprimer"));
                if (materiauRef.current === id) setMateriau(report);
                return null;
              }}
              onRemplacer={(de, vers, portee) => {
                const depart = apercuMatDepartRef.current;
                const r = remplacerMatiere(histRef.current.present.modele, de, vers, portee);
                if (!r.ok) return r.erreur;
                apercuMatDepartRef.current = null;
                appliquer({ etat: null, modele: r.modele, ...(depart ? { selection: depart } : {}) }, t("planche.matieres.op.remplacer"));
                const nom = (x: string | null) => (x === null ? t("planche.materiau.defaut") : r.modele.annotations?.materiaux[x]?.nom ?? x);
                setMessage(t("planche.matieres.remplacee", { de: nom(de), vers: nom(vers), n: String(r.bilan.rectos + r.bilan.versos + r.bilan.objets) }));
                return null;
              }}
              onChoisir={(id) => {
                setMateriau(id);
                if (!readOnly) choisirOutil("peinture");
              }}
              onCreer={(nom, couleur) => {
                const r = modifierAnnotations(histRef.current.present.modele, (a, id) => {
                  const k = id("m");
                  a.materiaux[k] = { id: k, nom, couleur };
                  return k;
                });
                appliquer({ etat: null, modele: r.modele }, t("planche.materiau.nouveau"));
                setMateriau(r.extra);
              }}
            />
          </div>
        </section>
      )}
      {panneau === "balises" && (
        <section className="planche-panneau" aria-label={t("panneau.balises")} data-planche-panneau="balises">
          <header className="canevas-panneau-tete">
            <h3>{t("panneau.balises")}</h3>
            <button type="button" className="canevas-fermer" onClick={() => setPanneau(null)} aria-label={t("panneau.fermer", { titre: t("panneau.balises") })}><IconeSandbox nom="fermer" /></button>
          </header>
          <div className="canevas-panneau-corps">
            <PanneauBalises
              modele={hist.present.modele}
              courante={balise}
              lecture={readOnly}
              separateur={SEPARATEUR_DECIMAL}
              compte={compterSelection(hist.present.modele, vue.selection ?? selectionRef.current, dans)}
              onCourante={(id) => {
                setBalise(id);
                const b = id ? histRef.current.present.modele.annotations?.balises[id] : undefined;
                setMessage(b ? t("planche.balise.note.courante", { nom: b.nom }) : t("planche.balise.note.sans-courante"));
              }}
              onModifier={modifierBaliseL4}
              onClasser={classerSelectionL4}
              executer={executerBalise}
              disponibilite={disponibiliteCommandeBalise}
              onChoisir={(id) => {
                setBalise(id);
                if (!readOnly) choisirOutil("balise");
              }}
              onVisible={(id, visible) => {
                const b = histRef.current.present.modele.annotations?.balises[id];
                if (!b) return;
                const r = modifierAnnotations(histRef.current.present.modele, (a) => {
                  a.balises[id] = { ...b, visible };
                });
                appliquer({ etat: null, modele: r.modele }, t("planche.balise.visible"));
              }}
              onCreer={(nom, couleur) => {
                const r = modifierAnnotations(histRef.current.present.modele, (a, id) => {
                  const k = id("b");
                  a.balises[k] = { id: k, nom, couleur, visible: true };
                  return k;
                });
                appliquer({ etat: null, modele: r.modele }, t("planche.balise.nouvelle"));
                setBalise(r.extra);
              }}
            />
            {sessionUi && balise && hist.present.modele.annotations?.balises[balise] && (() => {
              // F19, lot 4 : réserver la balise courante en session (Ctrl+Maj+Espace, Maj+L, V).
              const c = COMMANDES_RESERVATION[0]!;
              const r = reservationsSession.find((x) => x.genre === "balise" && x.cible === balise);
              const mienne = r !== undefined && r.auteurId === sessionUi.moi;
              const nom = hist.present.modele.annotations!.balises[balise]!.nom;
              return (
                <div className="planche-balise-reservation" data-planche-balise-reservation={balise}>
                  {r && !mienne ? (
                    <p className="inspecteur-aide">{t("planche.reservation.cadre", { auteur: r.auteur || r.auteurId, heure: heureReservation(r.depuis) })}</p>
                  ) : (
                    <button type="button" disabled={sessionUi.droit !== "dessine"} title={`${t(c.libelle)} (${afficherRaccourci(c.raccourci)})`} onClick={() => void reserver({ genre: "balise", cible: balise })} data-planche-commande="reserver-objet">
                      <Pictogramme picto={c.picto} /> {t(mienne ? "planche.reservation.liberer-balise" : "planche.reservation.reserver-balise", { nom })} <kbd>{afficherRaccourci(c.raccourci)}</kbd>
                    </button>
                  )}
                </div>
              );
            })()}
          </div>
        </section>
      )}

      {panneauExtensionOuvert && (
        <section
          className="planche-panneau"
          aria-label={panneauExtensionOuvert.titre}
          data-planche-panneau={panneauExtensionOuvert.cle}
          style={panneauExtensionOuvert.paquet.fiche.id === "escaliers" && saisiesExtensions[0]?.apercuEscalier?.courant()
            ? { visibility: "hidden" } : undefined}
        >
          <header className="canevas-panneau-tete planche-panneau-extension-tete">
            <h3 className="planche-panneau-extension-titre"><span>{panneauExtensionOuvert.titre}</span><span className="planche-outils-pastille-extension" data-planche-panneau-pastille>{t("extensions.panneau.pastille")}</span></h3>
            <button type="button" className="canevas-fermer" onClick={() => setPanneauExtension(null)} aria-label={t("panneau.fermer", { titre: panneauExtensionOuvert.titre })}><IconeSandbox nom="fermer" /></button>
          </header>
          <div className="canevas-panneau-corps">
            {rendreCarteEscalierBim()}
            <CadrePanneauExtension
              key={panneauExtensionOuvert.cle}
              paquet={panneauExtensionOuvert.paquet}
              panneau={panneauExtensionOuvert.id}
              titre={panneauExtensionOuvert.titre}
              appeler={(action, donnees) => appelerPanneauExtension(panneauExtensionOuvert.paquet, panneauExtensionOuvert.id, panneauExtensionOuvert.titre, action, donnees)}
              brancher={brancherPanneau}
            />
          </div>
        </section>
      )}

      {/* F15, lot 1 : fichier SVG (menu Planche > Importer, Ctrl+Maj+Espace, Maj+I, S), monté hors du panneau. */}
      <input
        ref={importSvgRef}
        type="file"
        accept=".svg,image/svg+xml"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void importerSvg(f);
        }}
        data-planche-svg-fichier
      />
      {/* Image d'un fond : montée hors du panneau pour que « Importer un fond » (Fichier, Ctrl+Alt+Maj+F3) l'ouvre partout. */}
      <input
        ref={importFondRef}
        type="file"
        accept="image/png,image/jpeg"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void importerUnFond(f);
        }}
        data-planche-fond-fichier
      />
      {/* Fiche de calage reçue (Ctrl+Alt+Maj+F9) et orthophoto avec son fichier de calage (Ctrl+Alt+Maj+F10) : montés hors du panneau. */}
      <input
        ref={importFicheRef}
        type="file"
        accept=".txt,text/plain"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void lireFiche(f);
        }}
        data-planche-fiche-fichier
      />
      <input
        ref={importOrthoRef}
        type="file"
        multiple
        accept={["image/png", "image/jpeg", ...EXTENSIONS_CALAGE_IMAGE.map((x) => `.${x}`), ".prj"].join(",")}
        hidden
        onChange={(e) => {
          const f = [...(e.target.files ?? [])];
          e.target.value = "";
          if (f.length > 0) void lireOrthophoto(f);
        }}
        data-planche-orthophoto-fichier
      />
      {/* Fichier d'une référence (Ctrl+Maj+Espace, C ou Maj+C) : monté hors du panneau. */}
      <input
        ref={importReferenceRef}
        type="file"
        accept=".obj,.stl,.ifc,.las,.laz,.xyz,.pts,.ply,.e57"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void chargerFichierReference(f);
        }}
        data-planche-reference-fichier
      />
      {/* Import IFC structuré (Ctrl+Maj+Espace, O) : monté hors du panneau. */}
      <input
        ref={importIfcRef}
        type="file"
        accept=".ifc,.ifczip"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void lireFichierIfc(f);
        }}
        data-planche-import-ifc-entree
      />
      {/* Formats des fabricants (Ctrl+Maj+Espace, N ou U) : monté hors du panneau. */}
      <input
        ref={importFabricantRef}
        type="file"
        accept=".glb,.gltf,.3mf,.dae,.3ds,.ply,.fbx,.3dm,.usd,.usda,.usdc,.usdz"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void lireFichierFabricant(f);
        }}
        data-planche-import-fabricant-entree
      />
      {/* KML / KMZ (Ctrl+Maj+Espace, W) et définition du système (Y) : montés hors du panneau. */}
      <input
        ref={importKmlRef}
        type="file"
        accept=".kml,.kmz"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void lireFichierKml(f);
        }}
        data-planche-import-kml-entree
      />
      <input
        ref={importPrjKmlRef}
        type="file"
        accept=".prj"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void lirePrjKml(f);
        }}
        data-planche-import-kml-prj-entree
      />
      {/* Redressement d'une photo (Ctrl+Maj+Espace, Z) : monté hors du panneau. */}
      <input
        ref={importRedrRef}
        type="file"
        accept="image/png,image/jpeg"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void lirePhotoRedr(f);
        }}
        data-planche-redressement-entree
      />
      {/* PDF reçu (Ctrl+Maj+Espace, Maj+P) : monté hors du panneau. */}
      <input
        ref={importPdfRef}
        type="file"
        accept=".pdf,application/pdf"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void lireFichierPdf(f);
        }}
        data-planche-pdf-fichier-entree
      />
      {/* Fichier .pat : monté hors du panneau pour que « Importer » (Ctrl+F11, menu Outils) ouvre le sélecteur même panneau fermé. */}
      <input
        ref={importMotifRef}
        type="file"
        accept=".pat,text/plain"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void importerMotifs(f);
        }}
        data-planche-motif-fichier
      />
      <input
        ref={fichierComposantRef}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) importerComposantAgence(f);
        }}
        data-planche-composant-fichier
      />
      <input
        ref={fichierGabaritRef}
        type="file"
        accept={`${EXTENSION_GABARIT},.json,application/json`}
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) importerGabarit(f);
        }}
        data-planche-gabarit-fichier
      />
      <input
        ref={fichierNatifRef}
        type="file"
        accept={`${EXTENSION_NATIF},application/json`}
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void importerNatif(f);
        }}
        data-planche-natif-fichier
      />
      {panneau === "lot-echange" && apercuLot && <ApercuManifeste texte={apercuLot.texte} archive={apercuLot.archive} />}
      {panneau === "nuage" && nuageVisible && <BulleNuage />}
      {panneau && PANNEAUX_COMMUNS.has(panneau) && (
        <section className="planche-panneau" aria-label={t(`panneau.${panneau}` as "panneau.info-entite")} data-planche-panneau={panneau}>
          <header className="canevas-panneau-tete">
            <h3>
              {PANNEAUX_EN_TETE_COMPLETE.has(panneau) && <Pictogramme picto={pictoPanneau(panneau)} />}
              {panneau === "echange-import" && rapportImport ? t("planche.echange.titre-import", { format: rapportImport.rapport.format.toUpperCase() }) : panneau === "coller-trace" && fichierColle !== null ? t("planche.echange.svg.titre") : t(`panneau.${panneau}` as "panneau.info-entite")}
              {panneau === "controle" && vueControle !== "releve" ? ` · ${t(`planche.controle.vue.${vueControle}`)}` : ""}
              {panneau === "info-entite" && planChoisi() ? ` · ${t("planche.info.plan")}` : ""}
              {panneau === "telemetre" && etatTelemetre.connecte && !etatTelemetre.profil ? ` · ${t("planche.telemetre.titre-inconnu")}` : ""}
              {RACCOURCI_PANNEAU_L7[panneau] && <small className="planche-versions-raccourci"> {afficherRaccourci(RACCOURCI_PANNEAU_L7[panneau]!)}</small>}
              {RACCOURCI_PANNEAU_L8[panneau] && <small className="planche-versions-raccourci"> {afficherRaccourci(RACCOURCI_PANNEAU_L8[panneau]!)}</small>}
            </h3>
            {PANNEAUX_EN_TETE_COMPLETE.has(panneau) && entreeSandbox("commande", COMMANDE_DU_PANNEAU[panneau] ?? panneau)?.raccourci && <span className="planche-panneau-raccourci" data-planche-panneau-raccourci>{afficherRaccourci(entreeSandbox("commande", COMMANDE_DU_PANNEAU[panneau] ?? panneau)!.raccourci!)}</span>}
            <button type="button" className="canevas-fermer" onClick={() => setPanneau(null)} aria-label={t("panneau.fermer", { titre: t(`panneau.${panneau}` as "panneau.info-entite") })}><IconeSandbox nom="fermer" /></button>
          </header>
          <div className="canevas-panneau-corps">
            {panneau === "debit" && (
              <PanneauDebit lignes={lignesDebit} panneaux={donneesDebitPanneaux} reglages={reglagesDebit} onReglages={setReglagesDebit} onLigne={selectionnerLigneDebit} executer={executerDebit} disponibilite={disponibiliteCommandeDebit} lecture={readOnly} note={noteDebit} />
            )}
            {panneau === "emplacement" && (
              <PanneauEmplacement emplacement={emplacement} lecture={readOnly} flecheNord={options.flecheNord} onEnregistrer={(e) => { nordSaisiRef.current = true; poserEmplacement(e, t(e ? "planche.emplacement.note.enregistre" : "planche.emplacement.note.retire")); }} executer={executerEmplacement} disponibilite={disponibiliteCommandeEmplacement} note={noteEmplacement}
                geodata={{ liste: geodataListe, chargement: geodataChargement, erreur: geodataErreur, onCharger: chargerEmplacementsGeoData, onAppliquer: appliquerEmplacementGeoData }}
                zero={<SectionZeroProjet reference={referenceNiveaux} lecture={readOnly} erreur={erreurZero} onReference={poserZero} />}
                systemes={<SectionSystemes point={pointDeBase} systemes={systemesConnus} lecture={readOnly} onSysteme={poserSysteme} />} />
            )}
            {panneau === "emplacement" && <SectionPointDeBase point={pointDeBase} reference={referenceNiveaux} lecture={readOnly} onEnregistrer={poserPointDeBase} note={notePointDeBase} />}
            {panneau === "niveaux" && (
              <PanneauNiveaux
                niveaux={niveaux}
                objets={objetsParNiveau}
                choisi={niveauChoisi}
                travail={niveauTravailValide}
                reference={referenceNiveaux}
                lecture={readOnly}
                onChoisir={(id) => { setNiveauChoisi(id); setErreurNiveau(null); }}
                onModifier={modifierUnNiveau}
                onAjouter={ajouterUnNiveau}
                onReference={poserReferenceNiveaux}
                onCoupe={poserCoupeNiveau}
                onSolFini={poserSolFini}
                liens={liensNiveaux}
                repetition={repetition}
                onRepetition={changerRepetition}
                onAppliquerRepetition={appliquerRepetition}
                erreurRepetition={erreurRepetition}
                arase={arase}
                onArase={setArase}
                onEnregistrerZone={enregistrerZone}
                onRaccord={enregistrerRaccord}
                erreurArase={erreurArase}
                executer={executerNiveau}
                disponibilite={disponibiliteCommandeNiveau}
                erreur={erreurNiveau}
                note={noteNiveau}
              />
            )}
            {panneau === "feuilles-dxf" && (
              <PanneauFeuillesDxf
                feuilles={feuillesListe}
                cochees={cocheesDxf}
                onCocher={(id, coche) => setDecocheesDxf((a) => { const n = new Set(a); if (coche) n.delete(id); else n.add(id); return n; })}
                contenu={contenuDxf}
                onContenu={setContenuDxf}
                executer={executerDxf}
                disponibilite={disponibiliteCommandeDxf}
                erreur={erreurDxf}
                note={noteDxf}
              />
            )}
            {panneau === "ifc-structure" && (
              <PanneauIfcStructure
                schema={schemaIfc}
                onSchema={(x) => {
                  setSchemaIfc(x);
                  setConstatsIfc(null);
                }}
                format={formatIfc}
                onFormat={setFormatIfc}
                georef={georefIfc}
                onGeoref={(g) => {
                  setGeorefIfc(g);
                  setConstatsIfc(null);
                }}
                georefTexte={georefIfcTexte}
                classes={classesAExporter(hist.present.modele)}
                constats={constatsIfc}
                executer={executerIfc}
                disponibilite={disponibiliteCommandeIfc}
                erreur={erreurIfc}
                note={noteIfc}
              />
            )}
            {panneau === "import-ifc" && (
              <PanneauImportIfc
                lu={resumeImportIfc}
                choix={choixImportIfc}
                onChoix={setChoixImportIfc}
                pointDeBaseExistant={pointDeBaseIfc !== null}
                executer={executerIfc}
                disponibilite={disponibiliteCommandeIfc}
                onChoisirFichier={() => importIfcRef.current?.click()}
                erreur={erreurImportIfc}
                note={noteImportIfc}
              />
            )}
            {panneau === "import-fabricant" && (
              <PanneauFabricant
                lu={resumeFabricant}
                unite={uniteFabricant}
                onUnite={setUniteFabricant}
                axe={axeFabricant}
                onAxe={setAxeFabricant}
                executer={executerFabricant}
                disponibilite={disponibiliteCommandeFabricant}
                onChoisirFichier={() => importFabricantRef.current?.click()}
                erreur={erreurFabricant}
                note={noteFabricant}
                progression={progressionFabricant}
                alleger={{
                  coche: allegerCoche,
                  part: allegerPart,
                  ecart: allegerEcart,
                  ecartValide: allegerMm !== null && allegerMm > 0,
                  bilan: apercuAllegement && apercuAllegement.cle === cleAllegement && allegerMm !== null ? textesAllegement(apercuAllegement.bilan, allegerMm) : null,
                  calcul: cleAllegement !== null && apercuAllegement?.cle !== cleAllegement,
                  reduire: afficherRaccourci(COMMANDES_REDUCTION_MAILLAGE[0]!.raccourci),
                }}
                onAlleger={(x) => {
                  if (x.coche !== undefined) setAllegerCoche(x.coche);
                  if (x.part !== undefined) setAllegerPart(x.part);
                  if (x.ecart !== undefined) setAllegerEcart(x.ecart);
                }}
              />
            )}
            {panneau === "import-kml" && (
              <PanneauKml
                lu={resumeKml}
                systeme={systemeKml}
                prj={prjKml?.nom ?? null}
                executer={executerKml}
                disponibilite={disponibiliteCommandeKml}
                onChoisirFichier={() => importKmlRef.current?.click()}
                erreur={erreurKml}
                note={noteKml}
              />
            )}
            {panneau === "variantes" && (
              <PanneauVariantes
                variantes={variantes}
                active={varianteCourante?.id ?? null}
                propres={propresParVariante}
                lecture={readOnly}
                apercu={apercuVariante}
                erreur={erreurVariante}
                executer={executerNiveau}
                disponibilite={disponibiliteCommandeNiveau}
                onChoisir={choisirVariante}
                onRenommer={(id, nom) => operationVariante(t("planche.variantes.operation.renommer"), renommerVariante(histRef.current.present.modele, id, nom))}
                onConfirmerRetenir={() => {
                  if (apercuVariante) operationVariante(t("planche.variantes.operation.retenir"), retenirVariante(histRef.current.present.modele, apercuVariante.id));
                }}
                onAnnulerRetenir={() => setApercuVariante(null)}
              />
            )}
            {panneau === "telemetre" && <PanneauTelemetre etat={etatTelemetre} message={messageTelemetre} onEnregistrer={enregistrerTelemetre} onOublier={oublierTelemetre} onAjouterService={ajouterServiceTelemetreUi} onAnnuler={() => liaisonTelemetreRef.current?.deconnecter()} />}
            {panneau === "bibliotheque" && <PanneauBibliotheque etat={etatBibliotheque} lecture={readOnly} onPoser={poserElement} />}
            {panneau === "reseaux-electriques" && (
              <PanneauReseaux
                lignes={bilanCircuits(hist.present.modele)}
                appareils={Object.values(hist.present.modele.annotations?.appareils ?? {})}
                onglet={reseauOnglet}
                choisi={reseauChoisi && hist.present.modele.annotations?.circuits?.[reseauChoisi] ? reseauChoisi : null}
                erreur={reseauErreur}
                lecture={readOnly}
                separateur={LANGUE_INTERFACE === "en" ? "." : ","}
                onOnglet={setReseauOnglet}
                onChoisir={setReseauChoisi}
                onNouveau={nouveauCircuit}
                onModifier={modifierCircuitUi}
                onSupprimer={supprimerCircuitUi}
              />
            )}
            {panneau === "garde-corps" &&
              (() => {
                const g = gardeCorpsOuvert ? hist.present.modele.annotations?.gardeCorps?.[gardeCorpsOuvert] : undefined;
                if (!g || !hist.present.modele.racine.occurrences[g.occurrence]) return <p className="inspecteur-aide" data-planche-garde-corps-absent>{t("planche.garde-corps.erreur.absent")}</p>;
                return (
                  <PanneauGardeCorps
                    modele={hist.present.modele}
                    gardeCorps={g}
                    lecture={readOnly}
                    ecrire={ecrireMetres}
                    onModifier={(c, x) => modifierValeurGardeCorps(g.id, c, x)}
                    onRegenerer={() => regenererGardeCorps(g.id, t("planche.garde-corps.regenerer.operation"), {})}
                    onModifierChemin={() => modifierCheminGardeCorps(g.id)}
                  />
                );
              })()}
            {panneau === "rampe" &&
              (() => {
                const r = rampeOuverte ? hist.present.modele.annotations?.rampes?.[rampeOuverte] : undefined;
                if (!r || !hist.present.modele.racine.occurrences[r.occurrence]) return <p className="inspecteur-aide" data-planche-rampe-absente>{t("planche.rampe.erreur.absent")}</p>;
                return (
                  <PanneauRampe
                    modele={hist.present.modele}
                    rampe={r}
                    niveaux={niveaux}
                    lecture={readOnly}
                    ecrire={ecrireMetres}
                    onModifier={(c, x) => modifierValeurRampe(r.id, c, x)}
                    onNiveau={(c, id) => regenererRampe(r.id, t("planche.rampe.modifier"), { [c]: id })}
                    onRegenerer={() => regenererRampe(r.id, t("planche.rampe.regenerer.operation"), {})}
                    onModifierChemin={() => modifierCheminRampe(r.id)}
                    onGardeCorps={() => gardeCorpsSurRampe(r.id)}
                  />
                );
              })()}
            {panneau === "terrain-site" && (
              <PanneauTerrain
                saisie={saisieTerrain}
                centre={emplacement ? { latitude: emplacement.latitude, longitude: emplacement.longitude } : null}
                plan={planTerrain.ok ? { nx: planTerrain.nx, ny: planTerrain.ny, triangles: planTerrain.triangles } : null}
                zero={referenceNiveaux ?? null}
                systemeVertical={systemeVerticalTerrain}
                mnsSeul={!terrainCharge && saisieTerrain.produit === "MNT" && mnsSeulCentre}
                source={terrainCharge?.info.sources[0] ?? sourceTerrainCentre}
                charge={terrainCharge?.info ?? null}
                progression={progressionTerrain}
                erreur={erreurTerrain}
                note={noteTerrain}
                lecture={readOnly}
                altitudeActive={outilId === ID_ALTITUDE_TERRAIN}
                raccourcis={{ altitude: entreeSandbox("commande", "altitude-terrain")?.raccourci ?? "", grille: entreeSandbox("commande", "grille-cotes-terrain")?.raccourci ?? "" }}
                separateur={separateurTerrain}
                onSaisie={setSaisieTerrain}
                onCharger={() => void chargerTerrain()}
                onAnnuler={() => setPanneau(null)}
                onModifierEmplacement={() => executerEmplacement("emplacement")}
                onAltitude={() => executerTerrain("altitude-terrain")}
                onGrille={() => executerTerrain("grille-cotes-terrain")}
              />
            )}
            {panneau === "scinder-mur" && (
              <PanneauScinderMur
                mur={murAScinder ? { nom: nomDuMur(hist.present.modele, murAScinder), longueur: longueurAxeMur(hist.present.modele.annotations!.murs![murAScinder]!) } : null}
                distance={scinderDistance}
                apercu={apercuScinder}
                erreur={erreurScinder}
                lecture={readOnly}
                separateur={LANGUE_INTERFACE === "en" ? "." : ","}
                onDistance={setScinderDistance}
                onScinder={validerScinder}
                onAnnuler={() => setPanneau(null)}
              />
            )}
            {panneau === "murs-scan" && (
              <PanneauMursScan
                fond={fondChoisi ? fondChoisi.nom : null}
                epaisseurMin={scanReglages.epaisseurMin}
                epaisseurMax={scanReglages.epaisseurMax}
                longueur={scanReglages.longueur}
                lignes={propositionsScan ? propositionsScan.map((p) => ({ id: p.id, numero: numeroScan(p), epaisseur: p.epaisseur, longueur: p.longueur, ecartMm: p.ecart * 1000, baies: p.baies, etat: etatScan(p) })) : null}
                calcul={!erreurScan && !!fondScan && !issueScanCourante}
                erreur={erreurScan}
                lecture={readOnly}
                separateur={LANGUE_INTERFACE === "en" ? "." : ","}
                onReglage={(cle, valeur) => setScanReglages((r) => ({ ...r, [cle]: valeur }))}
                onAccepter={() => deciderScan("accepte")}
                onRejeter={() => deciderScan("rejete")}
                onSuivante={passerScan}
                onFermer={() => setPanneau(null)}
              />
            )}
            {panneau === "conge" && (
              <PanneauConge
                mode={modeConge}
                saisie={saisieConge}
                resume3d={
                  modeConge === "3d"
                    ? (() => {
                        const a = apercuC3;
                        const aretes = a?.ok ? a.aretes : (a && !a.ok ? a.aretes : null) ?? [];
                        return {
                          choisies: selectionConge.length,
                          chaine: chaineAretes(hist.present.modele, selectionConge, dans),
                          coinsDeux: a?.ok ? a.coins - a.coinsTrois : 0,
                          coinsTrois: a?.ok ? a.coinsTrois : 0,
                          rentrantes: aretes.filter((x) => x.rentrante).length,
                          trouees: aretes.filter((x) => x.faceTrouee).length,
                          nouvelles: a?.ok ? a.nouvellesFaces : null,
                          bandes: a?.ok ? a.aretes.length : 0,
                          coinsFaces: a?.ok ? a.nouvellesFaces - a.facettesBandes : 0,
                        };
                      })()
                    : null
                }
                angles2d={anglesC2 ? anglesC2.map((x, i) => ({ nom: nomAngle(i), ouverture: x.ouverture, cotes: x.cotes, etat: x.etat })) : null}
                erreur={erreurConge}
                possible={possibleConge}
                lecture={readOnly}
                separateur={LANGUE_INTERFACE === "en" ? "." : ","}
                onSaisie={setSaisieConge}
                onAppliquer={appliquerConge}
                onAnnuler={() => setPanneau(null)}
              />
            )}
            {panneau === "volume-batiment" && (
              <PanneauVolumeBatiment
                volume={!!objetVolume}
                saisie={saisieVolume}
                hauteurVolume={volumeLu && !("erreur" in volumeLu) ? volumeLu.haut - volumeLu.bas : null}
                etages={apercuVolume?.ok ? apercuVolume.etages : null}
                erreur={apercuVolume && !apercuVolume.ok ? t(`planche.volume-batiment.erreur.${apercuVolume.erreur}`) : null}
                lecture={readOnly}
                separateur={LANGUE_INTERFACE === "en" ? "." : ","}
                onSaisie={setSaisieVolume}
                onCreer={creerVolumeBatiment}
                onAnnuler={() => setPanneau(null)}
              />
            )}
            {panneau === "reduire-maillage" && (
              <PanneauReduireMaillage
                objet={objetAReduire && cibleReduction?.ok ? { nom: cibleReduction.nom, genre: hist.present.modele.definitions[contexteDe(hist.present.modele, dans).occurrences[objetAReduire]!.definition]?.genre ?? "groupe", occurrences: cibleReduction.occurrences } : objetAReduire && cibleReduction && !cibleReduction.ok ? { nom: "", genre: "groupe", occurrences: 1 } : null}
                part={reduirePart}
                ecartMax={reduireEcart}
                angle={reduireAngle}
                apercu={apercuReduction ? { facesAvant: apercuReduction.facesAvant, facesApres: apercuReduction.facesApres, ecartMm: apercuReduction.ecart * 1000, vives: apercuReduction.aretesVives, vivesGardees: apercuReduction.aretesVivesGardees, matieres: (apercuReduction.matieres ?? []).map((id) => (id === "" ? t("planche.reduire-maillage.matiere-defaut") : (hist.present.modele.annotations?.materiaux[id]?.nom ?? id))), frontieres: apercuReduction.frontieres ?? null } : cibleReduction?.ok ? { facesAvant: Object.keys(cibleReduction.contenu.faces).length, facesApres: null, ecartMm: null, vives: null, vivesGardees: null } : null}
                calcul={!!cleReduction && !issueCourante}
                refusEcart={!!resultatReduction && !resultatReduction.ok && resultatReduction.erreur === "ecart"}
                erreur={erreurReduction}
                lecture={readOnly}
                possible={!!resultatReduction?.ok}
                separateur={LANGUE_INTERFACE === "en" ? "." : ","}
                onPart={setReduirePart}
                onEcartMax={setReduireEcart}
                onAngle={setReduireAngle}
                onReduire={validerReduction}
                onAnnuler={() => setPanneau(null)}
              />
            )}
            {panneau === "joindre-murs" && (
              <PanneauJoindreMurs
                murs={mursChoisis.murs.length === 2 && mursChoisis.autres === 0 ? { a: nomDuMur(hist.present.modele, mursChoisis.murs[0]!), b: nomDuMur(hist.present.modele, mursChoisis.murs[1]!) } : null}
                apercu={apercuJoindre}
                erreur={erreurJoindre}
                lecture={readOnly}
                separateur={LANGUE_INTERFACE === "en" ? "." : ","}
                onJoindre={validerJoindre}
                onAnnuler={() => setPanneau(null)}
              />
            )}
            {panneau === "menuiseries" && (
              <PanneauMenuiseries
                lignes={lignesMenuiseriesUi}
                niveaux={niveauxTries(hist.present.modele).map((n) => ({ id: n.id, nom: n.nom }))}
                separateur={LANGUE_INTERFACE === "en" ? "." : ","}
                montree={baieMontree?.repere ?? null}
                onMontrer={montrerBaie}
                onSelectionner={selectionnerMursHotes}
                onExporter={exporterMenuiseries}
              />
            )}
            {panneau === "types-murs" && (
              <PanneauTypesMurs
                types={listeTypesMurs}
                mur={murSeulSelectionne}
                lecture={readOnly}
                separateur={LANGUE_INTERFACE === "en" ? "." : ","}
                erreur={typesMursErreur}
                note={typesMursNote}
                onCreer={creerTypeMurUi}
                onModifier={modifierTypeMurUi}
                onDupliquer={dupliquerTypeMurUi}
                onSupprimer={supprimerTypeMurUi}
              />
            )}
            {panneau === "elevations" && (
              <PanneauElevations
                murs={elevMurs.map((id) => {
                  const w = hist.present.modele.annotations?.murs?.[id];
                  const o = w ? hist.present.modele.racine.occurrences[w.occurrence] : undefined;
                  return { id, nom: o?.nom?.trim() || t("planche.elevations.mur") + " " + id, longueur: null };
                })}
                nom={elevNom}
                cote={elevCote}
                profondeur={elevProfondeur}
                echelle={elevEchelle}
                feuilles={feuillesListe}
                feuille={elevFeuille}
                projection={projectionElevation}
                erreur={elevErreur ?? erreurElevationReglages}
                note={elevNote}
                apercu={apercuElevation}
                lecture={readOnly}
                separateur={LANGUE_INTERFACE === "en" ? "." : ","}
                onNom={setElevNom}
                onCote={setElevCote}
                onProfondeur={setElevProfondeur}
                onEchelle={setElevEchelle}
                onFeuille={setElevFeuille}
                onRetirer={(id) => { setElevMurs(elevMurs.filter((x) => x !== id)); setElevErreur(null); }}
                onVider={() => { setElevMurs([]); setElevErreur(null); setElevApercu(false); }}
                onPoser={poserElevation}
                onApercu={() => setElevApercu(!elevApercu)}
              />
            )}
            {panneau === "session-dessin" && (
              <PanneauSessionDessin
                etat={sessionUi ? { genre: "en-session", projet: sessionUi.projet, session: sessionUi.session, participants: sessionUi.participants, moi: sessionUi.moi ?? "", membres: sessionUi.membres, canal: sessionUi.canal } : etatHorsSession}
                couleurs={couleursSession}
                projetChoisi={sesProjet}
                inviteChoisi={sesInvite}
                erreur={sesErreur}
                note={sesNote}
                occupe={sesOccupe}
                onProjet={setSesProjet}
                onOuvrir={() => void ouvrirSession()}
                onRejoindre={(x) => void rejoindreSession(x)}
                onInvite={setSesInvite}
                onInviter={() => void inviterSession()}
                onDroit={(u, d) => void geste(() => apiSession.changerDroit(sessionUi!.projet.id, sessionUi!.session.id, u, d))}
                onRetirer={(u) => void geste(() => apiSession.retirer(sessionUi!.projet.id, sessionUi!.session.id, u))}
                onArreter={() => void arreterSession()}
                onQuitter={() => void quitterSessionUi()}
                reservations={sessionUi ? reservationsSession.map((x) => ({ ...x, nom: nomReservation(x), heure: heureReservation(x.depuis) })) : []}
                onLiberer={(x) => void liberer(x)}
              />
            )}
            {panneau === "nuage" && (
              <PanneauNuage
                fiche={ficheNuage}
                etat={luNuage === undefined || luNuage === "lecture" ? "lecture" : luNuage === "introuvable" ? "introuvable" : "pret"}
                altitude={altitudeNuage}
                onAltitude={(v) => { setAltitudeNuage(v); setResultatNuage(null); }}
                epaisseur={epaisseurNuage}
                onEpaisseur={(v) => { setEpaisseurNuage(v); setResultatNuage(null); }}
                boite={texteBoiteNuage}
                accrocher={accrocherNuage}
                onAccrocher={setAccrocherNuage}
                choisis={choisisNuage.length}
                resultat={resultatNuage}
                erreur={erreurNuage}
                executer={executerNuage}
                disponibilite={disponibiliteCommandeNuage}
                charger={(() => {
                  const c = COMMANDES_REFERENCES.find((x) => x.id === "charger-reference")!;
                  const d = disponibiliteCommandeReference("charger-reference");
                  return (
                    <button type="button" disabled={!d.disponible} title={`${t(c.libelle)} (${afficherRaccourci(c.raccourci)})${d.motif ? ` — ${t(d.motif)}` : ""}`} aria-label={t(c.libelle)} onClick={() => { modeImportReference.current = "charger"; importReferenceRef.current?.click(); }} data-planche-commande="charger-reference">
                      <Pictogramme picto={c.picto} /> {t(c.court)} <kbd>{afficherRaccourci(c.raccourci)}</kbd>
                    </button>
                  );
                })()}
              />
            )}
            {panneau === "lot-echange" && (
              <PanneauLotEchange
                jeux={jeuxLot}
                jeuChoisi={jeuLot}
                onJeuChoisi={choisirJeuLot}
                nomJeu={nomJeuLot}
                onNomJeu={setNomJeuLot}
                sorties={sortiesLot}
                onSortie={(x, v) => setSortiesLot((e) => { const n = new Set(e); if (v) n.add(x); else n.delete(x); return n; })}
                details={detailsLot}
                destinataire={destinataireLot}
                onDestinataire={setDestinataireLot}
                registre={registreLot}
                executer={executerLot}
                disponibilite={disponibiliteCommandeLot}
                erreur={erreurLot}
                note={noteLot}
              />
            )}
            {panneau === "plan-de-vol" && brouillonVol && (
              <PanneauPlanDeVol
                lignes={libellesVol.map((l, i) => ({ ...l, vignette: vignettesVol[i] ?? null }))}
                courant={courantVol}
                onChoisir={allerAuPlanVol}
                sautes={sautesVol}
                avertissement={brouillonVol.plan.plans.length > AVERTISSEMENT_SCENES ? t("planche.vol.avertissement", { n: String(brouillonVol.plan.plans.length) }) : null}
                portes={portesVol}
                entree={entreeVol}
                onEntree={(cle) => {
                  setEntreeVol(cle);
                  setBrouillonVol(proposerVol(cle));
                  setCourantVol(null);
                }}
                accepte={accepteEgalVol}
                lecture={lectureVol !== null}
                onArreter={arreterLectureVol}
                onPleinEcran={() => void hoteRef.current?.closest<HTMLElement>(".planche-vue-cadre")?.requestFullscreen?.().catch(() => undefined)}
                executer={executerVol}
                disponibilite={disponibiliteCommandeVol}
              />
            )}
            {panneau === "scene-presentation" && (
              <PanneauScenePresentation
                rapport={scenePresValide?.scene.rapport ?? null}
                tailles={scenePresValide?.tailles ?? null}
                budget={BUDGET_TRIANGLES_ALLEGEE}
                ecart={ECART_ALLEGEE}
                compresser={compresserScene}
                onCompresser={(v) => {
                  setCompresserScene(v);
                  if (scenePresValide) void preparerScene(v);
                }}
                calcul={calculScene}
                erreur={erreurScene}
                executer={executerScenePres}
                disponibilite={disponibiliteCommandeScenePres}
                lecture={{ picto: COMMANDES_LECTEUR[0]!.picto, libelle: t("planche.lecteur.lire-presentation"), motif: disponibiliteCommandeLecteur().disponible ? null : t(disponibiliteCommandeLecteur().motif ?? "planche.lecteur.motif.vide"), onLire: executerLecteur }}
              >
                <SectionsAmbiance
                  reglages={reglagesPresentationDe(hist.present.modele)}
                  plans={plansAmbiance}
                  lecture={readOnly}
                  onAmbiance={(k, v) => operer(t("planche.ambiance.operation.interrupteur"), (m) => ({ modele: reglerAmbiance(m, k, v) }))}
                  onDeposer={deposerSonPlan}
                  onRetirer={(cle) => operer(t("planche.ambiance.operation.son"), (m) => ({ modele: retirerSon(m, cle), message: t("planche.ambiance.message.retire") }))}
                  refus={refusSon}
                />
              </PanneauScenePresentation>
            )}
            {panneau === "publication" && resumePub && (
              <PanneauPublication
                resume={resumePub}
                scene={scenePub}
                tailleFichier={tailleFichierPub}
                sortie={sortiePub}
                onSortie={setSortiePub}
                nom={nomPub ?? nomCourant}
                onNom={setNomPub}
                echeance={echeancePub}
                onEcheance={setEcheancePub}
                organisations={organisationsPub}
                publiees={publiees}
                aujourdhui={aujourdhuiPub}
                choisie={choisiePub}
                onChoisir={setChoisiePub}
                calcul={calculPub}
                erreur={erreurPub}
                apercu={{ picto: COMMANDES_LECTEUR[0]!.picto, raccourci: COMMANDES_LECTEUR[0]!.raccourci, motif: disponibiliteCommandeLecteur().disponible ? null : t(disponibiliteCommandeLecteur().motif ?? "planche.lecteur.motif.vide"), onLire: executerLecteur }}
                executer={executerPub}
                disponibilite={disponibiliteCommandePub}
              />
            )}
            {panneau === "visionneuse" && resumeVis && (
              <PanneauVisionneuse
                resume={resumeVis}
                balises={balisesVis}
                onBalises={setBalisesVis}
                scenes={scenesVis}
                choisies={new Set(scenesVis.filter((x) => !scenesExcluesVis.has(x.id)).map((x) => x.id))}
                onScene={(id, v) => setScenesExcluesVis((e) => { const n = new Set(e); if (v) n.delete(id); else n.add(id); return n; })}
                executer={executerVis}
                disponibilite={disponibiliteCommandeVis}
                note={noteVis}
              />
            )}
            {panneau === "redressement" && (
              <PanneauRedressement
                photo={photoRedr}
                points={pointsRedr}
                onPointer={(p) => setPointsRedr((l) => [...l, p])}
                saisie={saisieRedr}
                onSaisie={setSaisieRedr}
                residus={resumeResidusRedr}
                executer={executerRedr}
                disponibilite={disponibiliteCommandeRedr}
                onChoisirFichier={() => importRedrRef.current?.click()}
                erreur={erreurRedr}
                note={noteRedr}
                lecture={readOnly}
              />
            )}
            {panneau === "statut-travaux" && (
              <PanneauStatutTravaux
                objets={occurrencesSelectionnees().length}
                statutCommun={statutCommunSelection()}
                compte={compterStatuts(hist.present.modele)}
                etat={options.etatTravaux}
                onEtat={(etatTravaux) => majOptions({ etatTravaux })}
                couleurs={options.couleursStatut}
                onCouleur={(st, couleur) => majOptions({ couleursStatut: { ...options.couleursStatut, [st]: couleur } })}
                executer={executerTravaux}
                disponibilite={disponibiliteCommandeTravaux}
                note={noteTravaux}
              />
            )}
            {panneau === "pdf-recu" && (
              <PanneauPdfRecu
                pdf={pdfRecu}
                choisie={pagePdf}
                onChoisir={changerPagePdf}
                mode={modePdf}
                points={pointsPdf}
                onPoint={(p) => setPointsPdf((a) => (a.length >= 2 ? [p] : [...a, p]))}
                proposition={propositionPdf}
                echelleBarre={echelleBarrePdf}
                longueurBarre={longueurBarrePdf}
                onLongueurBarre={setLongueurBarrePdf}
                echelle={echellePdf}
                onEchelle={(v) => { setEchellePdf(v); setEchelleConfirmee(null); }}
                confirmee={echelleConfirmee}
                niveaux={niveaux}
                niveau={niveauPdf}
                onNiveau={setNiveauPdf}
                origine={originePdf}
                onOrigine={setOriginePdf}
                lecture={readOnly}
                executer={executerPdf}
                disponibilite={disponibiliteCommandePdf}
                erreur={erreurPdf}
                note={notePdf}
              />
            )}
            {panneau === "references" && (
              <PanneauReferences
                references={referencesListe}
                choisie={referenceChoisie}
                etats={etatsReferences}
                lecture={readOnly}
                unite={uniteReference}
                recolement={recolement}
                onChoisir={(id) => { setReferenceChoisie(id); setErreurReference(null); setNoteReference(null); }}
                onUnite={setUniteReference}
                onPlacement={(p) => referenceChoisie && operationReference(deplacerReference(hist.present.modele, referenceChoisie.id, p), t("planche.references.placement"), null)}
                onOpacite={(v) => referenceChoisie && operationReference(reglerOpaciteReference(hist.present.modele, referenceChoisie.id, v), t("planche.references.opacite"), null)}
                onTolerance={(v) => referenceChoisie && operationReference(reglerTolerance(hist.present.modele, referenceChoisie.id, v), t("planche.references.tolerance"), null)}
                executer={executerReference}
                disponibilite={disponibiliteCommandeReference}
                erreur={erreurReference}
                note={noteReference}
                planchesCompte={planchesCompte ?? null}
                choixPlanche={choixPlanche}
                onPrendrePlanche={(id) => void prendrePlanche(id)}
                onRechargerPlanche={(id) => {
                  const r = referencesListe.find((x) => x.id === id);
                  if (r) void rechargerPlancheReference(r);
                }}
              />
            )}
            {panneau === "fonds" && (
              <PanneauFonds
                fonds={fondsListe}
                choisi={fondChoisi}
                point={pointChoisi}
                lecture={readOnly}
                onChoisir={(id) => { setFondChoisi(id); setPointChoisi(null); setErreurFond(null); setNoteFond(null); }}
                onChoisirPoint={setPointChoisi}
                onMethode={(v) => fondChoisi && operationFond(choisirMethode(hist.present.modele, fondChoisi.id, v), t("planche.fonds.methode"), null)}
                onLongueur={(v) => fondChoisi && operationFond(saisirLongueur(hist.present.modele, fondChoisi.id, v), t("planche.fonds.longueur"), null)}
                onResolution={(v) => fondChoisi && operationFond(saisirResolution(hist.present.modele, fondChoisi.id, v), t("planche.fonds.resolution"), null)}
                onCible={(p, v) => fondChoisi && operationFond(saisirCible(hist.present.modele, fondChoisi.id, p, v), t("planche.fonds.position-de", { point: p }), null)}
                onOpacite={(v) => fondChoisi && operationFond(reglerOpacite(hist.present.modele, fondChoisi.id, v), t("planche.fonds.opacite"), null)}
                executer={executerFond}
                disponibilite={disponibiliteCommandeFond}
                erreur={erreurFond}
                note={noteFond}
                fiche={ficheProjet}
                auteur={auteurFiche}
                date={dateFiche}
                onAuteur={setAuteurFiche}
                onDate={setDateFiche}
                recue={ficheRecue ? { ...ficheRecue, comparaison: comparerFiche(hist.present.modele, referenceNiveaux, ficheRecue.fiche) } : null}
                orthophoto={orthoAttente ? { image: orthoAttente.fichier.name, calage: orthoAttente.calage, nomPrj: orthoAttente.nomPrj } : null}
                systemeOrthophoto={systemeOrtho}
                onSystemeOrthophoto={setSystemeOrtho}
              />
            )}
            {panneau === "consultations" && (
              <PanneauConsultations
                liens={liensConsultation}
                charge={liensCharges}
                choisi={lienChoisi}
                echeance={echeanceLien}
                mesure={mesureLien}
                aujourdhui={dateDuJour()}
                origine={window.location.origin}
                onEcheance={setEcheanceLien}
                onMesure={setMesureLien}
                onChoisir={(j) => { setLienChoisi(j); setErreurLien(null); setNoteLien(null); }}
                executer={executerConsultation}
                disponibilite={disponibiliteCommandeConsultation}
                erreur={erreurLien}
                note={noteLien}
              />
            )}
            {panneau === "enveloppe" && (
              <PanneauEnveloppe
                reglages={enveloppe}
                resultat={controleEnveloppe.resultat}
                calcul={controleEnveloppe.calcul}
                nomEnveloppe={nomObjetEnveloppe(enveloppe.objet)}
                choisie={regleChoisie}
                lecture={readOnly}
                onChoisir={(id) => { setRegleChoisie(id); setErreurEnveloppe(null); setNoteEnveloppe(null); }}
                onCadrer={cadrerLigneEnveloppe}
                onModifier={(v) => regleChoisie && operationEnveloppe(modifierRegleHauteur(hist.present.modele, regleChoisie.id, v), t("planche.enveloppe.fiche"), null)}
                executer={executerEnveloppe}
                disponibilite={disponibiliteCommandeEnveloppe}
                erreur={erreurEnveloppe}
                note={noteEnveloppe}
              />
            )}
            {panneau === "reserves" && (
              <PanneauReserves
                reserves={filtrerReserves(reservesListe, filtreReserves)}
                total={reservesListe.length}
                lots={lotsDesReserves(hist.present.modele)}
                filtre={filtreReserves}
                choisie={reserveChoisie}
                aujourdhui={dateDuJour()}
                nomObjet={(id) => { const o = hist.present.modele.racine.occurrences[id]; return o ? (o.nom ?? hist.present.modele.definitions[o.definition]?.nom ?? id) : null; }}
                lecture={readOnly}
                onFiltre={setFiltreReserves}
                onChoisir={(id) => { setReserveChoisie(id); setErreurReserve(null); setNoteReserve(null); }}
                onModifier={modifierUneReserve}
                onPhoto={(f) => void joindrePhoto(f)}
                executer={executerReserve}
                disponibilite={disponibiliteCommandeReserve}
                erreur={erreurReserve}
                note={noteReserve}
              />
            )}
            {panneau === "feuilles" && (
              <PanneauFeuilles
                feuilles={feuillesListe}
                choisie={feuilleChoisie}
                composition={compositionFeuille}
                fenetre={fenetreChoisie}
                cochees={cocheesFeuilles}
                scenes={Object.values(hist.present.modele.annotations?.scenes ?? {})}
                modele={hist.present.modele}
                altitudeEmplacement={hist.present.modele.annotations?.reglages?.emplacement?.altitude !== undefined}
                plans={Object.values(hist.present.modele.annotations?.plansDeCoupe ?? {})}
                motifNoms={motifNomsFeuilles}
                lecture={readOnly}
                onChoisir={(id) => { setFeuilleChoisie(id); setFenetreChoisie(null); setErreurFeuille(null); }}
                onCocher={(id, coche) => setDecochees((d) => { const n = new Set(d); if (coche) n.delete(id); else n.add(id); return n; })}
                onChoisirFenetre={setFenetreChoisie}
                onModifierFeuille={modifierUneFeuille}
                onModifierFenetre={modifierUneFenetre}
                onMotifNoms={setMotifNomsFeuilles}
                tableEchelles={hist.present.modele.annotations?.reglages?.echellesAgence ?? []}
                onTableEchelles={reglerUneTableEchelles}
                tablePlumes={hist.present.modele.annotations?.reglages?.plumesAgence ?? []}
                onTablePlumes={reglerUneTablePlumes}
                balises={Object.values(hist.present.modele.annotations?.balises ?? {}).sort((a, b) => a.nom.localeCompare(b.nom, "fr"))}
                tableCalques={hist.present.modele.annotations?.reglages?.calquesAgence ?? { lignes: [] }}
                onTableCalques={reglerUneTableCalques}
                lisibilite={lisibilite ? { defauts: lisibilite.defauts.map((d) => ({ ...d, feuille: lisibilite.feuilles[d.page] ?? "" })), peutEmettre: lisibilite.reprendre !== null } : null}
                defautMontre={defautMontre}
                onAllerDefaut={(i) => {
                  const d = lisibilite?.defauts[i];
                  if (!d) return;
                  setDefautMontre(i);
                  setFeuilleChoisie(lisibilite!.feuilles[d.page] ?? null);
                }}
                onEmettreQuandMeme={() => lisibilite?.reprendre?.()}
                onRevenirCorriger={() => { setLisibilite(null); setDefautMontre(null); }}
                impression={controlesImpressionOuverte}
                onImprimer={() => feuilleChoisie && void imprimerFeuille(feuilleChoisie)}
                onImpressionPdf={() => {
                  if (!feuilleChoisie) return;
                  setImpressionOuverte(null);
                  void emettrePdf([feuilleChoisie], nomFichierFeuille(motifNomsFeuilles, feuilleChoisie));
                }}
                onAnnulerImpression={() => setImpressionOuverte(null)}
                echelleVraie={echelleVraie}
                propositions={propositions}
                onAppliquerProposition={appliquerProposition}
                niveaux={niveaux}
                cadrageDetail={cadrageDetail}
                onCadrerDetail={cadrerDetail}
                onAnnulerCadrage={() => { setCadrageDetail(null); setNoteFeuille(null); }}
                cotation={cotation}
                onPoserCote={poserCoteSurApercu}
                onPoserChaine={poserChaineSurApercu}
                onTerminerCotation={() => { setCotation(null); setNoteFeuille(null); }}
                onRetirerCotes={(orphelines) => feuilleChoisie && fenetreChoisie && void operationFeuille(retirerCotesFeuille(hist.present.modele, feuilleChoisie.id, fenetreChoisie, orphelines), t("planche.feuilles.cotes.retirer"), null)}
                onModifierControle={(id, v) => feuilleChoisie && void operationFeuille(modifierControle(hist.present.modele, feuilleChoisie.id, id, v), t("planche.feuilles.cote-controle"), null)}
                onRetirerControle={(id) => feuilleChoisie && void operationFeuille(retirerControle(hist.present.modele, feuilleChoisie.id, id), t("planche.feuilles.controles.retirer"), null)}
                reperage={reperage}
                donneesReperage={donneesReperage}
                actionsReperage={actionsReperage}
                onInverserEscalier={(fen, e) => feuilleChoisie && void operationFeuille(inverserEscalier(hist.present.modele, feuilleChoisie.id, fen, e), t("planche.feuilles.annotations.inverser"), null)}
                onEchelleMaxBalise={(id, echelle) => void modifierBaliseL4(id, { echelleMax: echelle })}
                onEffacerRemplacements={() => feuilleChoisie && fenetreChoisie && void operationFeuille(effacerRemplacements(hist.present.modele, feuilleChoisie.id, fenetreChoisie), t("planche.feuilles.remplacements.revenir"), t("planche.feuilles.note.remplacements-effaces"))}
                onQuitterEchelleVraie={() => { setEchelleVraie(false); setNoteFeuille(null); }}
                formatCote={styleEffectif(reglagesDe(hist.present.modele)).format}
                executer={executerFeuille}
                disponibilite={disponibiliteCommandeFeuille}
                erreur={erreurFeuille}
                note={noteFeuille}
              />
            )}
            {panneau === "plan-vectoriel" && (
              <>
                <PanneauPlanVectoriel
                  options={optionsPlan}
                  plans={Object.values(hist.present.modele.annotations?.plansDeCoupe ?? {})}
                  apercu={apercuPlan}
                  motifs={motifsPlan}
                  matieres={Object.values(hist.present.modele.annotations?.materiaux ?? {})}
                  choisi={motifChoisi}
                  lecture={readOnly}
                  onOptions={setOptionsPlan}
                  onChoisir={(id) => { setMotifChoisi(id); setErreurPlan(null); }}
                  onModifierMotif={modifierUnMotif}
                  onAssocier={associerUnMotif}
                  executer={executerPlan}
                  disponibilite={disponibiliteCommandePlan}
                  refMotifs={titreMotifsRef}
                  erreur={erreurPlan}
                  note={notePlan}
                  suite={(() => {
                    const c = COMMANDES_FEUILLES[0]!;
                    return (
                      <button type="button" title={`${t(c.libelle)} (${afficherRaccourci(c.raccourci)})`} aria-label={t(c.libelle)} onClick={() => executerFeuille("feuilles")} data-planche-commande="feuilles">
                        <Pictogramme picto={c.picto} /> {t(c.court)}
                      </button>
                    );
                  })()}
                />
              </>
            )}
            {panneau === "metres" && metreCourant && (
              <PanneauMetres
                metre={metreCourant}
                portee={porteeMetres}
                nombreChoisis={metresMesuresRef.current.length}
                onPortee={(p) => { setPorteeMetres(p); setNoteMetres(null); }}
                onChoisirLigne={(ids) => { if (ids.length > 0) { metresLigneRef.current = ids; setSelection(ids); rafraichir(); } }}
                onCopier={copierMetres}
                onCsv={csvMetres}
                note={noteMetres}
              />
            )}
            {panneau === "locaux" && (
              <PanneauLocaux
                lignes={tableLocaux.lignes}
                total={tableLocaux.total}
                evalues={tableLocaux.evalues}
                choisi={localChoisi}
                lecture={readOnly}
                onChoisir={(id) => { setLocalChoisi(id); setErreurLocal(null); }}
                onModifier={modifierUnLocal}
                onFauxPlafond={poserFauxPlafond}
                executer={executerLocal}
                disponibilite={disponibiliteCommandeLocal}
                erreur={erreurLocal}
                note={noteLocal}
              />
            )}
            {panneau === "scripts" && (
              <PanneauScripts
                scripts={prefsSandbox.preferences.scripts}
                edite={scriptEdite}
                onEdite={setScriptEdite}
                onScripts={(scripts) => prefsSandbox.modifier({ ...prefsSandbox.preferences, scripts })}
                enAttente={prefsSandbox.etat === "copie" || prefsSandbox.etat === "defaut"}
                enCours={scriptEnCours}
                issue={issueScript}
                executer={executerScripts}
                disponibilite={disponibiliteCommandeScripts}
                onArreter={() => executionScript.current?.arreter()}
              />
            )}
            {panneau === "dynamique" && (
              <PanneauDynamique modele={hist.present.modele} definition={definitionDynamique} erreurs={erreursDynamique} lecture={readOnly} onDefinir={definirComposantDynamique} onOption={choisirOptionDynamique} executer={executerDynamique} disponibilite={disponibiliteCommandeDynamique} affichage={{ unite: uniteProjet, separateur: SEPARATEUR_DECIMAL }} groupe={groupeDynamique} onOptionGroupe={choisirOptionGroupe} />
            )}
            {panneau === "echange-import" && <PanneauImportEchange rapport={rapportImport?.rapport ?? null} arbre={rapportImport?.arbre ?? []} objet={objetIfcChoisi} separateur={SEPARATEUR_DECIMAL} archive={archiveImport} />}
            {panneau === "echange-export" && exportPrepare && (
              <PanneauExportEchange
                modele={hist.present.modele}
                format={formatExport}
                onFormat={setFormatExport}
                coordonnees={ui.coordonneesExport}
                onCoordonnees={(c) => etatUi.set({ coordonneesExport: c })}
                reference={referenceNiveaux ?? null}
                ecrit={exportPrepare.ecrit}
                motif={exportPrepare.motif}
                nonAffiches={exportPrepare.nonAffiches}
                inclureMasques={inclureMasques}
                onInclureMasques={setInclureMasques}
                balisesIncluses={balisesIncluses}
                onBaliseIncluse={(id, v) => setBalisesIncluses((avant) => (v ? new Set([...avant, id]) : new Set([...avant].filter((x) => x !== id))))}
                prevu={exportPrepare.prevu}
                gltf={exportPrepare.gltf}
                onExporter={exporterEchange}
                onAnnuler={() => setPanneau(null)}
              />
            )}
            {panneau === "natif-image" && (
              <PanneauNatifImage
                dernierExport={dernierNatif}
                reimport={reimportNatif}
                onExporterNatif={exporterNatif}
                onImporterNatif={() => fichierNatifRef.current?.click()}
                largeur={tailleImage.largeur}
                hauteur={tailleImage.hauteur}
                onTaille={(largeur, hauteur) => setTailleImage({ largeur, hauteur })}
                transparent={imageTransparente}
                onTransparent={setImageTransparente}
                onExporterImage={() => void exporterImage()}
                note={noteNatif}
                disponibilite={disponibiliteEchange}
              />
            )}
            {panneau === "coller-trace" && (
              <PanneauCollerTrace
                lecture={colle}
                unite={uniteColle}
                onUnite={setUniteColle}
                echelle={echelleColle}
                onEchelle={setEchelleColle}
                poserSur={poserColle}
                onPoserSur={setPoserColle}
                onColler={() => void collerTrace()}
                onAnnuler={() => { setPanneau(null); setColle(null); setFichierColle(null); }}
                echelleValide={echelleColleLue !== null}
                fichier={fichierColle}
                garderGroupes={garderGroupesColle}
                onGarderGroupes={setGarderGroupesColle}
              />
            )}
            {panneau === "gabarit" && <PanneauGabarit gabarits={gabarits} choisi={gabaritChoisi} onChoisir={setGabaritChoisi} separateur={SEPARATEUR_DECIMAL} note={noteGabarit} executer={executerGabarit} disponibilite={disponibiliteCommandeGabarit} />}
            {panneau === "extrusion" && <PanneauExtrusion s={saisiesL8} poser={poserSaisiesL8} lecture={readOnly} extrusion={lectureExtrusionL8} onHauteur={appliquerHauteurL8} executer={executerModelisation} disponibilite={disponibiliteCommandeModelisation} note={noteL8} />}
            {panneau === "composants-agence" && <PanneauComposantsAgence s={saisiesL8} poser={poserSaisiesL8} lecture={readOnly} fichiers={fichiersAgence} choisi={composantChoisiL8} onValeurs={() => executerModelisation("ajuster-baie")} onImporter={() => fichierComposantRef.current?.click()} onDeposer={importerComposantAgence} executer={executerModelisation} disponibilite={disponibiliteCommandeModelisation} note={noteL8} />}
            {panneau === "soustraire" && <PanneauSoustraire s={saisiesL8} poser={poserSaisiesL8} balises={Object.entries(hist.present.modele.annotations?.balises ?? {}).map(([id, b]) => ({ id, nom: b.nom }))} executer={executerModelisation} disponibilite={disponibiliteCommandeModelisation} note={noteL8} />}
            {panneau === "vues-mesures" && <PanneauVuesMesures s={saisiesL8} poser={poserSaisiesL8} exacte={camera.projection === "parallele"} onProjection={(x) => poserProjection(x ? "parallele" : "perspective")} eclatee={eclatement !== null} echelle={echelleL8} aire={aireL8} courbes={courbesL8} executer={executerModelisation} disponibilite={disponibiliteCommandeModelisation} note={noteL8} />}
            {panneau === "versions-jalons" && (
              <PanneauVersions
                revision={revisionDe(hist.present.modele)}
                statuts={statutsVersion}
                onRevision={poserUneRevision}
                lecture={readOnly}
                jalons={registre.jalons}
                choisi={jalonChoisi}
                onChoisir={setJalonChoisi}
                onPoserJalon={demanderNomJalon}
                onDeriver={(j) => void actionsVersions.deriver(j)}
                variantes={variantesDe(indexPlanches, plancheCourante).map(varianteAffichee)}
                emissions={registre.emissions}
                onDestinataire={(id, d) => poserRegistre(declarerDestinataire(registreRef.current, id, d))}
                origine={origineCourante ? (origineCourante.nomJalon ? t("planche.version.origine-jalon", { planche: origineCourante.nomPlanche, jalon: origineCourante.nomJalon }) : t("planche.version.origine", { planche: origineCourante.nomPlanche })) : null}
                onOuvrirOrigine={origineCourante && indexPlanches.planches.some((p) => p.id === origineCourante.planche) ? () => void actionsMenu.ouvrir(origineCourante.planche) : null}
                disponibilite={disponibiliteCommandeVersion}
              />
            )}
            {panneau === "comparer" && (
              <PanneauComparer
                choix={choixComparaison}
                depuis={depuisEffectif}
                vers={versEffectif}
                onDepuis={setComparerDepuis}
                onVers={setComparerVers}
                comparaison={comparaison?.c ?? null}
                refus={refusComparaison}
                surligner={surlignerDifferences}
                onSurligner={setSurlignerDifferences}
              />
            )}
            {panneau === "brouillon" && (
              <PanneauBrouillon
                brouillon={
                  originalBrouillon
                    ? { original: nomAffiche(originalBrouillon), commence: infoCourante.creeA, ajoutes: changementsBrouillon?.ajoutes.length ?? 0, modifies: changementsBrouillon?.modifies.length ?? 0, supprimes: changementsBrouillon?.supprimes.length ?? 0 }
                    : null
                }
                nomPlanche={nomCourant}
                lecture={readOnly}
                onEssayer={() => void actionsVersions.essayer()}
                onAppliquer={() => void actionsVersions.appliquer()}
                onGarder={() => void actionsVersions.garder()}
                onAbandonner={() => void actionsVersions.abandonner()}
                variantes={variantesDe(indexPlanches, originalBrouillon?.id ?? plancheCourante).map(varianteAffichee)}
                nomJalon={(id) => registre.jalons.find((j) => j.id === id)?.nom ?? id}
                onOuvrir={(id) => void actionsMenu.ouvrir(id)}
                disponibilite={disponibiliteCommandeVersion}
              />
            )}
            {panneau === "fiche-projet" && <PanneauFicheProjet fiche={ficheDe(hist.present.modele)} lecture={readOnly} onFiche={poserUneFiche} />}
            {panneau === "accrochage" && <PanneauAccrochage force={forceAccrochage} presqueMm={presqueMm} onPresque={setPresqueMm} executer={executerAccrochage} disponibilite={disponibiliteCommandeAccrochage} />}
            {panneau === "metre-mesure" && (
              <PanneauMetreMesure
                derniere={metreMemo.derniere}
                zeroNgf={referenceNiveaux}
                unite={uniteProjet}
                separateur={SEPARATEUR_DECIMAL}
                guidePas={metreMemo.guide ? Math.hypot(metreMemo.guide.pas.x, metreMemo.guide.pas.y, metreMemo.guide.pas.z) : null}
                reglages={reglagesMetre}
                onReglages={setReglagesMetre}
                executer={executerAccrochage}
                disponibilite={disponibiliteCommandeAccrochage}
                note={noteMetre}
              />
            )}
            {panneau === "numerotation" && (
              <PanneauNumerotation familles={famillesNumerotees} niveaux={niveauxNumerotation} apercu={apercuNumerotation} reglages={reglagesNumerotation} onReglages={setReglagesNumerotation} executer={executerNumerotation} disponibilite={disponibiliteCommandeNumerotation} lecture={readOnly} note={noteNumerotation} />
            )}
            {panneau === "controle" && rapportControle && (
              <PanneauControle
                rapport={rapportControle}
                choix={choixNettoyage}
                onChoix={setChoixNettoyage}
                executer={executerControle}
                disponibilite={disponibiliteCommandeControle}
                onSelectionnerOuverts={dans === undefined ? selectionnerNonSolides : null}
                lecture={readOnly}
                note={noteControle}
                vue={vueControle}
                separateur={SEPARATEUR_DECIMAL}
                defauts={defautsControle}
                compte={compteControle}
                reglages={reglagesControle(hist.present.modele)}
                onReglages={changerSeuilsControle}
                indice={indiceControle}
                nomObjet={(id) => hist.present.modele.racine.occurrences[id]?.nom ?? t("planche.controle.objet")}
                onIgnorer={() => montrerDefaut(indiceDefaut(defautsControle.length, indiceControle, 1))}
                onSelectionnerDefaut={defautCourant ? () => montrerDefaut(indiceControle) : undefined}
                optionsFondDao={optionsFondDao}
                onOptionsFondDao={setOptionsFondDao}
                apercuFondDao={apercuFondDao}
                pointsFondDao={pointsDao}
                lourds={classementLourds ? { classement: classementLourds, ordre: ordreLourds, onOrdre: setOrdreLourds, choisi: choisiLourd, onChoisir: choisirLourd, onReduire: reduireLourd() } : null}
                solide={vueSolide ? { objet: cibleSolide !== undefined ? nomObjetSolide(cibleSolide) : undefined, diagnostic: diagnosticSolide, motifs: motifsSolide, onMotifs: setMotifsSolide, reste: resteSolide, tolerance: reglagesControle(hist.present.modele).confondus, surligner: surlignerSolide, onSurligner: setSurlignerSolide } : null}
                indiceFondDao={indiceFondDao}
                aretesFondDao={aretesImport ? { choisies: aretesChoisiesDao.length, total: Object.keys(aretesImport).length } : null}
                volumes={apercuVolumes}
                regles={reglesPieces}
                pieces={bilanPieces}
                site={lignesSite}
                onChargerRegles={chargerReglesPieces}
                onRetirerRegles={() => operer(t("planche.pieces.retirer"), (m) => ({ modele: poserReglesPieces(m, null).modele }))}
                onOuvrirEmplacement={() => {
                  if (masquees.has("panneau:emplacement")) prefsSandbox.modifier({ ...prefsSandbox.preferences, extensions: basculerExtension(prefsSandbox.preferences.extensions, "emplacement", true) });
                  setPanneau("emplacement");
                }}
                onLocaliserManque={localiserManqueSite}
                batiment={
                  pointsBatiment && compteBatiment
                    ? { points: pointsBatiment, compte: compteBatiment, indice: indiceBatiment, onParcourir: montrerPointBatiment, onSelectionnerRubrique: selectionnerRubriqueBatiment, onSelectionnerPoint: () => montrerPointBatiment(indiceBatiment), decrire: decrirePointBatiment }
                    : null
                }
              />
            )}
            {panneau === "info-entite" && <PanneauInfoEntite modele={hist.present.modele} selection={vue.selection ?? selectionRef.current} dans={dans} lecture={readOnly} separateur={SEPARATEUR_DECIMAL} precision={precision} actions={actionsInfo} referenceNiveaux={plancheDe(indexPlanches).altitudeRef}
              decoupe={(occ) => {
                const m = hist.present.modele;
                const o = contexteDe(m, dans).occurrences[occ];
                return o && estGabarit(m, o.definition) && !masquees.has("commande:exporter-gabarit") ? <SectionDecoupe modele={m} definition={o.definition} separateur={SEPARATEUR_DECIMAL} onExporter={() => setExportGabarit({ definition: o.definition, nom: m.definitions[o.definition]!.nom, occurrence: occ, chemin: [...cheminRef.current, occ] })} /> : null;
              }}
              coupe={(planId) => {
                const plan = hist.present.modele.annotations?.plansDeCoupe[planId];
                return plan ? (
                  <SectionPlanCoupe
                    modele={hist.present.modele}
                    plan={plan}
                    lecture={readOnly}
                    separateur={SEPARATEUR_DECIMAL}
                    pas={pasCoupe}
                    onPas={setPasCoupe}
                    echelle={echelleCoupe}
                    onEchelle={setEchelleCoupe}
                    onPlacer={(d) => actionPlan((m) => placerPlan(m, planId, d).modele, t("planche.coupe.distance"))}
                    onDecaler={(d) => actionPlan((m) => decalerPlan(m, planId, d).modele, t("planche.coupe.deplacer"))}
                    onProfondeur={(x) => actionPlan((m) => limiterProfondeur(m, planId, x).modele, t("planche.coupe.profondeur"))}
                    executer={executerScene}
                    disponibilite={disponibiliteCommandeScene}
                  />
                ) : null;
              }}
              echelle={<SectionRemiseEchelle mesureeDefaut={longueurMesure} separateur={SEPARATEUR_DECIMAL} mesuree={echelleMesuree} reelle={echelleReelle} onMesuree={setEchelleMesuree} onReelle={setEchelleReelle} executer={executerAccrochage} disponibilite={disponibiliteCommandeAccrochage} note={noteEchelle} />} />}
            {panneau === "info-entite" && historique && objetHistorique && (
              <SectionHistoriqueObjet nom={nomObjet(hist.present.modele, objetHistorique) ?? objetHistorique} historique={historique} chargement={chargementHistorique} session={sessionUi?.session.nom ?? null} couleurs={couleursSession} lecture={readOnly || sessionUi?.droit === "lecture"} onRetablir={retablirHistorique} />
            )}
            {panneau === "composants" && (
              <PanneauComposants
                modele={hist.present.modele}
                lecture={readOnly}
                onModifier={actionsInfo.modifierDefinition}
                onSelectionner={(def) => {
                  const m = histRef.current.present.modele;
                  const c = contexteDe(m, dansRef.current);
                  setSelection(Object.values(c.occurrences).filter((occ) => occ.definition === def && !occ.masquee).map((occ) => occ.id));
                  rafraichir();
                }}
              />
            )}
            {panneau === "styles" && <PanneauStyles options={options} onOptions={majOptions} />}
            {panneau === "ombres" && (
              <PanneauOmbres
                options={options}
                onOptions={majOptions}
                latitudeParcelle={emplacementActif ? emplacementActif.latitude : null}
                emplacement={emplacementActif}
                lecture={readOnly}
                fuseaux={fuseaux}
                onFuseau={poserFuseau}
                {...(masquees.has("panneau:emplacement") ? {} : { onNord: poserNord })}
                courseSolaire={
                  <>
                    <div className="planche-debit-barre" role="toolbar" aria-label={t("planche.l5.course.section")} data-planche-ombres-course>
                      <CaseJourneeChoisie coche={courseJournee} {...dateDuRang(options.annee, options.jour)} onCoche={setCourseJournee} />
                      {boutonSoleil("course-solaire", outilId === ID_COURSE_SOLAIRE)}
                      <p className="inspecteur-aide">{t("planche.l5.course.masques-note")}</p>
                    </div>
                    {courseSolaireCalc && <SectionPeriodesMasquees resultat={courseSolaireCalc} />}
                    <SectionEtudeSolaire
                      dates={etude.dates}
                      de={etude.de}
                      a={etude.a}
                      pas={etude.pas}
                      legale={!!emplacementActif?.fuseau}
                      nombre={planEtude.ok ? planEtude.entrees.length : null}
                      refus={noteEtude ?? (planEtude.ok ? null : refusEtude(planEtude))}
                      commande={boutonSoleil("etude-solaire", false, true)}
                      onDates={(dates) => {
                        setNoteEtude(null);
                        setEtude({ ...etude, dates });
                      }}
                      onHeures={(h) => {
                        setNoteEtude(null);
                        setEtude({ ...etude, ...h });
                      }}
                    />
                    <SectionDiagrammeSolaire
                      affiche={diagrammeAffiche}
                      lecture={readOnly}
                      journee={journeeDiagramme ? { mois: journeeDiagramme.mois, jour: journeeDiagramme.jour } : null}
                      nord={options.nord}
                      emplacement={!!emplacementActif}
                      onAfficher={(v) => {
                        setDiagrammeAffiche(v);
                        if (!v && outilRef.current === ID_DIAGRAMME_SOLAIRE) choisirOutil("selection");
                      }}
                      commandes={
                        <>
                          {boutonSoleil("diagramme-solaire-3d", outilId === ID_DIAGRAMME_SOLAIRE, true)}
                          {boutonSoleil("poser-diagramme-solaire", false)}
                        </>
                      }
                    />
                  </>
                }
              />
            )}
            {panneau === "affichage" && (
              <PanneauAffichage
                options={options}
                onOptions={majOptions}
                onReafficher={reafficher}
                onSupprimerGuides={() => operer(t("planche.affichage.supprimer-guides"), (m) => ({ modele: modifierAnnotations(m, (a) => void (a.guides = {})).modele, selection: selectionRef.current.filter((id) => genreAnnotation(id) !== "guide") }))}
                lecture={readOnly}
              />
            )}
            {panneau === "scenes" && (
              <SectionScenesL4
                modele={hist.present.modele}
                active={sceneActive}
                lecture={readOnly}
                onAppliquer={appliquerScene}
                onMettreAJour={mettreAJourScene}
                onModifier={modifierSceneL4}
                onScenesTypes={(genres) => creerScenesTypes(genres)}
                executer={executerScene}
                disponibilite={disponibiliteCommandeScene}
              />
            )}
            {panneau === "scenes" && (
              <PanneauScenes
                exclues={scenesExclues}
                onCocher={(id, coche) => {
                  const e = new Set(scenesExclues);
                  if (coche) e.delete(id);
                  else e.add(id);
                  setScenesExclues(e);
                }}
                serie={<SectionSerieImages cochees={scenesCochees.length} commande={boutonSoleil("exporter-serie-soleil", false, true)} />}
                modele={hist.present.modele} lecture={readOnly} projection={camera.projection} champDeVision={camera.champDeVision} onAjouter={ajouterScene} onMettreAJour={mettreAJourScene} active={sceneActive} edition={editionScenes} onEdition={setEditionScenes} actions={actionsListeScenes} onVueStandard={vueStandard} onProjection={poserProjection} onChampDeVision={poserChampDeVision} rappelerRepere={ui.rappelerRepereScene} onRappelerRepere={(v) => etatUi.set({ rappelerRepereScene: v })} />
            )}
            {panneau === "reperes" && (
              <PanneauReperes
                modele={hist.present.modele}
                contexte={histContexte.courant}
                etat={etatRepere}
                nomActif={nomActifRepere}
                lecture={readOnly}
                demandeEnregistrer={demandeEnregistrerRepere}
                axesVisibles={options.axes}
                triade={ui.triade}
                onActiver={activerRepereEnregistre}
                onEnregistrerNouveau={enregistrerRepereNouveau}
                onEnregistrerModifications={enregistrerModificationsRepere}
                onRenommer={(id, nom) => muterReperes(renommerRepere(histRef.current.present.modele, id, nom), "planche.reperes.operation.renommer")}
                onDupliquer={(id, nom) => muterReperes(dupliquerRepere(histRef.current.present.modele, id, nom), "planche.reperes.operation.dupliquer")}
                onSupprimer={(id, detacher) => muterReperes(supprimerRepere(histRef.current.present.modele, id, detacher ? "detacher" : "refuser"), "planche.reperes.operation.supprimer")}
                onAxes={(v) => majOptions({ axes: v })}
                onTriade={(triade) => etatUi.set({ triade })}
                faceLiable={dans === undefined ? (selectionRef.current.find((id) => hist.present.modele.racine.faces[id] !== undefined) ?? null) : null}
                onEnregistrerLie={(nom) => {
                  const face = selectionRef.current.find((id) => histRef.current.present.modele.racine.faces[id] !== undefined);
                  const r = enregistrerRepereLie(histRef.current.present.modele, nom, face ?? "");
                  const e = muterReperes(r, "planche.reperes.operation.lier");
                  if (!e && r.ok) activerRepereEnregistre(r.id);
                  return e;
                }}
                onMajSource={(id) => {
                  const r = mettreAJourDepuisSource(histRef.current.present.modele, id);
                  const e = muterReperes(r, "planche.reperes.operation.maj-source");
                  const c = histContexteRef.current.courant;
                  if (!e && r.ok && c.source.genre === "enregistre" && c.source.id === id) activerRepereEnregistre(id);
                  return e;
                }}
                onDetacherLien={(id) => muterReperes(detacherRepereLie(histRef.current.present.modele, id), "planche.reperes.operation.detacher")}
                coordonneesExport={ui.coordonneesExport}
                referenceAltitude={referenceNiveaux}
                onCoordonneesExport={(c) => etatUi.set({ coordonneesExport: c })}
              />
            )}
            {panneau === "adoucir" && <PanneauAdoucir selection={vue.selection ?? selectionRef.current} lecture={readOnly} onAppliquer={adoucirLisserSelection} />}
            {panneau === "info-modele" && (
              <PanneauInfoModele
                modele={hist.present.modele}
                lecture={readOnly}
                precision={precision}
                onPrecision={poserPrecision}
                onReglages={poserReglages}
                onAppliquerStyle={appliquerStyleCotes}
                unites={<SectionUnites modele={hist.present.modele} lecture={readOnly} onUnite={changerUniteProjet} />}
                parametres={<SectionParametres modele={hist.present.modele} lecture={readOnly} separateur={SEPARATEUR_DECIMAL} onParametre={poserParametreProjet} onSupprimerParametre={supprimerParametreProjet} avis={avisParametre} />}
                rappelSysteme={<RappelSysteme point={pointDeBase} reference={referenceNiveaux} />}
              />
            )}
            {panneau === "navigateur" && (
              <NavigateurPlanche
                modele={hist.present.modele}
                selection={vue.selection ?? selectionRef.current}
                dans={dans}
                lecture={readOnly}
                onSelectionner={(id, d, ch) => {
                  if (d !== dansRef.current || (ch ?? []).join("/") !== cheminRef.current.join("/")) poserDans(d, ch);
                  setSelection([id]);
                  rafraichir();
                }}
                onEntrer={(id, ch) => {
                  poserDans(id, ch);
                  setSelection([]);
                  rafraichir();
                }}
                onCibler={(id) => {
                  const b = boiteOccurrence(histRef.current.present.modele, id);
                  if (b) vueRef.current?.cadrer(b, margesVue(racineRef.current));
                }}
                onMasquer={(id, d, masquee) => operer(t(masquee ? "planche.menu.masquer" : "planche.menu.afficher"), (m) => ({ modele: masquerEntites(m, [id], d !== undefined ? { dans: d } : {}, masquee).modele }))}
                onSupprimer={(id, d) => operer(t("planche.menu.effacer"), (m) => ({ modele: effacerEntites(m, [id], d !== undefined ? { dans: d } : {}).modele, selection: selectionRef.current.filter((x) => x !== id) }))}
                commandes={commandesNavigateur()}
                renommage={renommage}
                onRenommer={(id, d, nom) => operer(t("planche.menu.renommer"), (m) => ({ modele: renommerOccurrence(m, id, nom, d !== undefined ? { dans: d } : {}).modele }))}
                onFinRenommage={() => setRenommage(null)}
                onDeplacer={(id, de, vers) => deplacerObjets([id], de, vers)}
              />
            )}
          </div>
        </section>
      )}
      {menu && <MenuContextuel x={menu.x} y={menu.y} entrees={menu.entrees} onFermer={fermerMenu} />}
      {filtreOuvert && (
        <DialogueFiltre
          fenetreCle={detache}
          modele={hist.present.modele}
          selection={vue.selection ?? selectionRef.current}
          dans={dans}
          onSelection={(ids) => {
            setSelection([...ids]);
            rafraichir();
          }}
          onFermer={() => setFiltreOuvert(false)}
        />
      )}
      {suppressionScene && hist.present.modele.annotations?.scenes?.[suppressionScene] && (
        <DialogueSupprimerScene
          nom={hist.present.modele.annotations.scenes[suppressionScene]!.nom}
          feuilles={feuillesCitantScene(hist.present.modele, suppressionScene)}
          onAnnuler={() => setSuppressionScene(null)}
          onSupprimer={() => {
            const id = suppressionScene;
            setSuppressionScene(null);
            supprimerScene(id);
          }}
        />
      )}
      {exportGabarit && hist.present.modele.definitions[exportGabarit.definition] && <DialogueExporterGabarit modele={hist.present.modele} definition={exportGabarit.definition} chemin={exportGabarit.chemin} nom={exportGabarit.nom} separateur={SEPARATEUR_DECIMAL} onExporter={exporterGabarit} onAnnuler={() => setExportGabarit(null)} />}
      {dialogueDeplacer && (
        <DialogueDeplacer
          cibles={ciblesDeplacement(hist.present.modele, dialogueDeplacer.ids, dialogueDeplacer.dans, (id) => nomOccurrence(hist.present.modele, id), t("planche.contexte.racine"))}
          onChoisir={(vers) => {
            const d = dialogueDeplacer;
            setDialogueDeplacer(null);
            deplacerObjets(d.ids, d.dans, vers);
          }}
          onAnnuler={() => setDialogueDeplacer(null)}
        />
      )}
      {saisiesExtensions[0] && <DialogueSaisieExtension key={saisiesExtensions[0].cle} saisie={saisiesExtensions[0]} />}
      {!saisiesExtensions[0] && fichiersExtensions[0] && <DialogueFichierExtension key={fichiersExtensions[0].cle} fichier={fichiersExtensions[0]} />}
      {dialogueComposant && <DialogueComposant nomDefaut={`${t("planche.composant.defaut")} ${Object.values(hist.present.modele.definitions).filter((d) => d.genre === "composant").length + 1}`} onCreer={creerComposant} onAnnuler={() => setDialogueComposant(false)} />}
      {planSelectionne && (
        <div ref={coupeRef} onKeyDown={naviguerCoupe} className="planche-coupe-barre" role="toolbar" aria-label={t("planche.coupe.selectionne")} data-planche-coupe>
          <span>{t("planche.coupe.selectionne")}</span>
          <button type="button" onClick={() => appliquer(modifierPlanDeCoupe(contexte(), planSelectionne.id, { inverse: !planSelectionne.inverse }), t("planche.coupe.inverser"))} data-planche-coupe-inverser>
            {t("planche.coupe.inverser")}
          </button>
          <button type="button" aria-pressed={planSelectionne.actif} onClick={() => appliquer(modifierPlanDeCoupe(contexte(), planSelectionne.id, { actif: !planSelectionne.actif }), t("planche.coupe.active"))} data-planche-coupe-active>
            {t("planche.coupe.active")}
          </button>
          <button
            type="button"
            onClick={() => {
              const r = effacerEntites(histRef.current.present.modele, [planSelectionne.id]);
              appliquer({ etat: null, modele: r.modele, selection: [] }, t("planche.coupe.effacer"));
            }}
            data-planche-coupe-effacer
          >
            {t("planche.coupe.effacer")}
          </button>
        </div>
      )}
      {edition && (
        <form
          className="planche-texte-edition"
          data-planche-texte-edition
          onSubmit={(e) => {
            e.preventDefault();
            validerEdition();
          }}
        >
          <label htmlFor="planche-texte-edition">{t("planche.texte.aide")}</label>
          <textarea
            id="planche-texte-edition"
            ref={editionRef}
            defaultValue={edition.texte}
            rows={2}
            autoFocus
            onFocus={(e) => e.currentTarget.select()}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                echap();
              } else if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
          />
          <button type="submit" className="planche-ok">{t("planche.texte.valider")}</button>
        </form>
      )}
      {outilId === "texte-3d" && etatTexte3D?.boite && (
        <DialogueTexte3D
          etat={etatTexte3D}
          onOk={(p) => {
            const e = configurerTexte3D(etatTexte3D, p);
            etatMachineRef.current = e;
            rafraichir();
            if (!e.boite) hoteRef.current?.focus({ preventScroll: true });
          }}
          onAnnuler={retourOutil}
        />
      )}
      {panneau === "instructeur" && (
        <section className="planche-panneau" aria-label={t("panneau.instructeur")} data-planche-panneau="instructeur">
          <header className="canevas-panneau-tete">
            <h3>{t("panneau.instructeur")}</h3>
            <button type="button" className="canevas-fermer" onClick={() => setPanneau(null)} aria-label={t("panneau.fermer", { titre: t("panneau.instructeur") })}><IconeSandbox nom="fermer" /></button>
          </header>
          <div className="canevas-panneau-corps">
            {etroit && (
              <div className="planche-panneau-consigne" data-planche-panneau-consigne>
                <p>
                  {dans && <span className="planche-contexte">{volumeOuvertIci ? t("planche.volume.etat-ouvert") : t("planche.edition", { nom: nomOccurrence(hist.present.modele, dans) })} | </span>}
                  {vue.consigne}
                </p>
                {etatBarre && <p className="planche-message">{etatBarre}</p>}
                {fleches}
              </div>
            )}
            <InstructeurPlanche outil={outil} raison={outil ? raisonDe(outil) : null} />
          </div>
        </section>
      )}

      <div className="planche-pied" ref={piedRef} data-planche-pied>
      {dans !== undefined && (
        <nav className="planche-fil" aria-label={t("planche.contexte.fil")} data-planche-fil>
          <ol>
            {filAriane(chemin, (id) => nomOccurrence(hist.present.modele, id), t("planche.contexte.racine")).map((etape, i, tout) => (
              <li key={etape.id ?? "racine"}>
                {i === tout.length - 1 ? (
                  <span aria-current="page" data-planche-fil-etape={etape.id ?? "racine"}>
                    {etape.nom}
                    {volumeOuvertIci && <> {t("planche.volume.ouvert")}</>}
                  </span>
                ) : (
                  <button type="button" onClick={() => allerAuContexte(etape.id)} data-planche-fil-etape={etape.id ?? "racine"}>{etape.nom}</button>
                )}
              </li>
            ))}
          </ol>
          {volumeOuvertIci && (
            <button type="button" className="planche-volume-fermer" onClick={() => fermerContexte("fermer")} data-planche-volume-fermer>
              {t("planche.volume.fermer")}
            </button>
          )}
          {COMMANDES_CONTEXTE.map((c) => (
            <button key={c.id} type="button" className="planche-fil-commande" title={`${t(c.libelle)} (${afficherRaccourci(c.raccourci)})`} aria-label={t(c.libelle)} onClick={() => fermerContexte(c.id)} data-planche-commande={c.id}>
              <Pictogramme picto={c.picto} />
            </button>
          ))}
          {COMMANDES_VUE.filter((c) => c.id === "masquer-reste").map((c) => (
            <button key={c.id} type="button" className="planche-fil-commande" aria-pressed={options.masquerReste} title={`${t(c.libelle)} (${afficherRaccourci(c.raccourci)})`} aria-label={t(c.libelle)} onClick={basculerMasquerReste} data-planche-commande={c.id}>
              <Pictogramme picto={c.picto} />
            </button>
          ))}
        </nav>
      )}
      {isolement && (
        <div className="planche-fil planche-isolement" role="status" data-planche-isolement>
          <span>{t("planche.isolement.etat", { nombre: String(isolement.ids.length) })}</span>
          <button type="button" className="planche-fil-commande" title={`${t("planche.menu.quitter-isolement")} (${afficherRaccourci(COMMANDES_VUE[0]!.raccourci)})`} aria-label={t("planche.menu.quitter-isolement")} onClick={basculerIsolement} data-planche-isolement-quitter>
            <Pictogramme picto={COMMANDES_VUE[0]!.picto} />
          </button>
        </div>
      )}
      <footer className="planche-bas">
        {/* Pied façon SketchUp : aide, langue et périphérique à gauche, puis la consigne, puis Mesures à droite. */}
        {!etroit && <span className="planche-bas-aide">{aideBouton}</span>}
        {!etroit && canevasBas}
        <p className="planche-etat" aria-live="polite" aria-label={t("planche.etat")} data-planche-etat>
          {dans && <span className="planche-contexte" data-planche-contexte>{volumeOuvertIci ? t("planche.volume.etat-ouvert") : t("planche.edition", { nom: nomOccurrence(hist.present.modele, dans) })} | </span>}
          {/* F04, lot 1 (maquette f04-lot1c) : un refus de retouche d'un volume composé occupe seul la barre, avec ses recours. */}
          {!refusVolume && <span className="planche-consigne">
            {outilExtensionActif && <strong className="planche-consigne-outil-extension" data-planche-outil-extension={outilId}>{outilExtensionActif.nom}</strong>}
            {outilExtensionActif && vue.consigne ? " — " : ""}
            {vue.consigne}
          </span>}
          {panneau === "feuilles" && feuilleChoisie && <span className="planche-plan-etat" data-planche-feuilles-etat>{vue.consigne ? " | " : ""}{t("planche.feuilles.etat", { numero: feuilleChoisie.numero, format: `A${feuilleChoisie.format}`, sens: t(`planche.feuilles.sens.${feuilleChoisie.sens}`), nombre: String(feuilleChoisie.fenetres.length), echelles: compositionFeuille?.echelles.length ? ` (${compositionFeuille.echelles.map(libelleEchelle).join(", ")})` : "" })}</span>}
          {panneau === "plan-vectoriel" && apercuPlan && <span className="planche-plan-etat" data-planche-plan-etat>{vue.consigne ? " | " : ""}{t("planche.plan.etat", { echelle: String(optionsPlan.echelle), traits: String(apercuPlan.classes), motifs: String(apercuPlan.motifs) })}</span>}
          {verrouInapplicable && <span className="planche-reperes-avertissement" data-reperes-verrou-inapplicable> | {verrouInapplicable}</span>}
          {dans === undefined && liensDesFaces(hist.present.modele, selectionRef.current).length > 0 && <span className="planche-lien" data-planche-lien> | {t("planche.lien.lie")}</span>}
          {etatBarre && (() => {
            // Lot L19 (EX-ERR-01) : un refus codé montre son message, puis son recours traduit ; le code reste lisible.
            const d = separerDiagnostic(etatBarre);
            return (
              <span className="planche-message" data-planche-message {...(d.code ? { "data-diagnostic": d.code } : {})}>
                {refusVolume && !dans ? "" : " | "}
                <span>{d.message}</span>
                {d.code && <span className="planche-diagnostic"> — {t(`planche.diag.${d.code}` as CleMessage)} ({d.code})</span>}
              </span>
            );
          })()}
        </p>
        {/* F04, lot 1 (maquette f04-lot1c) : recours d'une retouche refusée, hors du texte de la barre (qui se tronque). */}
        {refusVolume && (() => {
          const id = volumeRefuse();
          return id ? <RecoursRetoucheVolume lecture={readOnly} onOuvrir={() => ouvrirOccurrence(id)} onFinaliser={() => finaliserVolumeChoisi(id)} /> : null;
        })()}
        {/* Chantier Axes (AX-2) : le contexte de travail n'est plus affiché dans le pied (maître d'ouvrage, 24 novembre 2026,
            pied façon SketchUp) ; il reste annoncé au lecteur d'écran, et la barre « Axes et repères » s'ouvre par l'outil
            Axes (Maj + Y) ou Alt + Maj + 1. */}
        <span className="planche-annonce-reperes" aria-live="polite" data-reperes-etat>{ligneReperes}</span>
        {lienSelectionne() && (
          <button type="button" className="planche-lien-detacher" title={`${t(COMMANDE_DETACHER_LIEN.libelle)} (${afficherRaccourci(COMMANDE_DETACHER_LIEN.raccourci)})`} aria-label={t(COMMANDE_DETACHER_LIEN.libelle)} onClick={detacherLienSelection} data-planche-commande={COMMANDE_DETACHER_LIEN.id}>
            <Pictogramme picto={COMMANDE_DETACHER_LIEN.picto} /> {t(COMMANDE_DETACHER_LIEN.court)}
          </button>
        )}
        <button type="button" className="planche-volet-bascule" aria-expanded={volet} onClick={() => setVolet(!volet)} title={volet ? t("planche.volet.moins.aide") : t("planche.volet.plus.aide")} data-planche-volet-bascule>
          {volet ? t("planche.volet.moins") : t("planche.volet.plus")}
        </button>
      </footer>

      {(outilId === "profile" || outilId === "profiles-aretes") && (
        <PanneauProfiles
          choix={choixSection}
          onChoix={(c) => {
            setErreurFace(null);
            setChoixSection(c);
          }}
          section={sectionCourante}
          erreur={erreurSection}
          onFace={sectionDeLaFace}
          lecture={readOnly}
          {...(outilId === "profiles-aretes" ? { onPoser: () => void envoyer({ genre: "saisie", texte: "" }) } : {})}
        />
      )}
      {outilId !== "profile" && outilId !== "profiles-aretes" && pieceSelectionnee() !== null && (
        <div className="planche-piece-edition" role="group" aria-label={t("planche.piece.titre")} data-planche-piece-edition>
          <div className="planche-piece-commandes" role="toolbar" aria-label={t("planche.piece.titre")}>
            <span className="planche-piece-titre">{t("planche.piece.titre")}</span>
            {COMMANDES_BARRE_PIECE.map((c) => {
              const d = disponibiliteCommandePiece(c.id);
              const nom = t(c.libelle);
              return (
                <button key={c.id} type="button" disabled={!d.disponible} title={d.disponible ? `${nom} (${afficherRaccourci(c.raccourci)})` : `${nom} — ${t(d.motif ?? "planche.piece.motif.piece")}`} aria-label={nom} onClick={() => executerPiece(c.id)} data-planche-commande={c.id}>
                  <Pictogramme picto={c.picto} /> {t(c.court)}
                </button>
              );
            })}
            <label className="planche-piece-angle">
              <span>{t("planche.piece.angle")}</span>
              <input inputMode="decimal" value={angleRotation} disabled={readOnly} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => setAngleRotation(e.target.value)} data-planche-piece-angle />
            </label>
          </div>
          <PanneauProfiles
              choix={choixSection}
            onChoix={(c) => {
              setErreurFace(null);
              setChoixSection(c);
            }}
            section={sectionCourante}
            erreur={erreurSection}
            onFace={sectionDeLaFace}
            lecture={readOnly}
          />
        </div>
      )}
      {outilId === "mur" && (
        <BarreMur
          saisie={saisieMur}
          // Couches changées à la main : le mur à poser quitte le type choisi.
          onSaisie={(x) => setSaisieMur({ ...x, type: x.couches === saisieMur.couches ? x.type : "" })}
          types={typesMursTries(hist.present.modele).map((x) => ({ id: x.id, nom: x.nom }))}
          onType={(id) => {
            const ty = id ? hist.present.modele.annotations?.typesMurs?.[id] : undefined;
            const texte = ty ? ty.couches.map((c) => `${c.nom ? `${c.nom} ` : ""}${texteSaisieMetres(c.epaisseur, SEPARATEUR_DECIMAL)}`).join(" ; ") : saisieMur.couches;
            setSaisieMur({ ...saisieMur, couches: texte, type: ty ? ty.id : "" });
          }}
          valide={parametresMur !== null}
          somme={sommeCouchesMur}
          couchesInvalides={couchesMurInvalides || (couchesMur !== null && couchesMur.length > COUCHES_MUR_MAX)}
          reference={referenceMur()}
          onReference={(v) => configurerOutil("reference", v)}
          lecture={readOnly}
          disponibilite={disponibiliteCommandeMur}
          executer={executerMur}
          note={noteMur}
          mention={mentionElement("mur")}
        />
      )}
      {/* (F16, lot 3) Pinceau de propriétés : barre dans la vue, cases de ce qui est recopié. */}
      {outilId === "pinceau-proprietes" && vue.pinceau && <BarrePinceau modele={vue.pinceau.modele} options={vue.pinceau.options} lecture={readOnly} onOption={(c, coche) => configurerOutil(c, coche ? "oui" : "non")} />}
      {outilId === "baie" && <BarreBaie saisie={saisieBaie} onSaisie={setSaisieBaie} valide={parametresBaie !== null} lecture={readOnly} mention={mentionElement("baie")} />}
      {outilId === "dalle" && (
        <BarreDalle
          saisie={saisieDalle}
          onSaisie={setSaisieDalle}
          contour={(vue.options?.find((o) => o.id === "contour")?.valeur as SourceContourDalle | undefined) ?? "trace"}
          onContour={(c) => configurerOutil("contour", c)}
          valide={parametresDalle !== null}
          lecture={readOnly}
        />
      )}
      {outilId === "toiture" && (
        <BarreToiture
          saisie={saisieToiture}
          onSaisie={setSaisieToiture}
          contour={(vue.options?.find((o) => o.id === "contour")?.valeur as SourceContourToiture | undefined) ?? "trace"}
          onContour={(c) => configurerOutil("contour", c)}
          valide={parametresToiture !== null}
          lecture={readOnly}
        />
      )}
      {outilId === "garde-corps" && (
        <BarreGardeCorps saisie={saisieGardeCorps} onSaisie={setSaisieGardeCorps} agences={gardeCorpsAgence(hist.present.modele)} valide={parametresGardeCorps !== null} lecture={readOnly} ecrire={ecrireMetres} />
      )}
      {outilId === "rampe" && (
        <BarreRampe saisie={{ ...saisieRampe, depart: departRampe, arrivee: arriveeRampe }} onSaisie={setSaisieRampe} niveaux={niveaux} valide={parametresRampe !== null} lecture={readOnly} />
      )}
      {outilId === "escalier" && (
        <BarreEscalier
          saisie={{ ...saisieEscalier, depart: departEscalier, arrivee: arriveeEscalier }}
          onSaisie={setSaisieEscalier}
          niveaux={niveaux}
          valide={parametresEscalier !== null}
          lecture={readOnly}
        />
      )}
      {outilId !== "mur" && outilId !== "baie" && outilId !== "dalle" && outilId !== "toiture" && outilId !== "escalier" && outilId !== "garde-corps" && outilId !== "rampe" && optionsAffichees.length > 0 && (
        <div ref={optionsRef} onKeyDown={naviguerOptions} className="planche-options-outil" role="toolbar" aria-label={t("planche.options")} data-planche-options>
          {optionsAffichees.map((o) => (
            <span key={o.id} className="planche-option" role="group" aria-label={libelleOption(outilId, o.id)} data-planche-option={o.id}>
              {/* F03 (maquette f03-lot1c-telephone.png) : les boutons du tracé s'affichent seuls, sans nom de groupe. */}
              {o.id !== "trace" && o.id !== "edition" && <span className="planche-option-nom" aria-hidden="true">{libelleOption(outilId, o.id)}</span>}
              {/* F02, lot 4 : réglage saisi (Dépouille) — validé par Entrée ou en quittant le champ, sans raccourci. */}
              {o.champ && <ChampOption key={`${o.id}:${o.valeur}`} valeur={o.valeur} unite={o.champ.unite} disponible={o.champ.disponible} libelle={libelleOption(outilId, o.id)} id={o.id} valider={(texte) => configurerOutil(o.id, texte)} />}
              {o.valeurs.map((v) => {
                const nom = libelleOption(outilId, o.id, v.id);
                const titre = v.disponible ? (v.raccourci ? `${nom} (${afficherRaccourci(v.raccourci)})` : nom) : t("planche.option.indisponible", { option: nom });
                return (
                  <button
                    key={v.id}
                    type="button"
                    aria-pressed={o.valeur === v.id}
                    disabled={!v.disponible}
                    title={titre}
                    data-planche-option-valeur={`${o.id}:${v.id}`}
                    onClick={() => configurerOutil(o.id, v.id)}
                  >
                    {o.id === "trace" && v.id === "retirer" && <IconeSandbox nom="retirerPoint" />}
                    {nom}
                  </button>
                );
              })}
            </span>
          ))}
        </div>
      )}
      <div className="planche-saisie">
      {etroit && <span className="canevas-bas">{aideBouton}{choix}</span>}
      <div ref={modificateursRef} onKeyDown={naviguerModificateurs} className="planche-modificateurs" role="toolbar" aria-label={t("planche.modificateurs")} data-planche-modificateurs>
        <button
          type="button"
          aria-pressed={majVerrouillee}
          title={t("planche.mod.maj.aide")}
          data-planche-mod="Maj"
          onPointerDown={(e) => {
            e.currentTarget.dataset["appui"] = String(performance.now());
            if (!majVerrouillee) envoyerTouche("Maj", "enfoncee");
          }}
          onPointerUp={(e) => {
            const debut = Number(e.currentTarget.dataset["appui"] ?? 0);
            if (majVerrouillee) {
              setMajVerrouillee(false);
              envoyerTouche("Maj", "relachee");
            } else if (performance.now() - debut >= 500) setMajVerrouillee(true);
            else {
              envoyerTouche("Maj", "relachee");
              // Lot 9 : un appui bref sur Maj au toucher vaut une frappe seule (Surface ouverte dans Pousser/Tirer).
              envoyerSeule("Maj");
            }
          }}
          onKeyDown={(e) => {
            // Au clavier, le bouton bascule le verrouillage de Maj.
            if (e.key !== "Enter" && e.key !== " ") return;
            e.preventDefault();
            e.stopPropagation();
            const v = !majVerrouillee;
            setMajVerrouillee(v);
            envoyerTouche("Maj", v ? "enfoncee" : "relachee");
          }}
        >
          {t("planche.mod.maj")}
        </button>
        {boutonsTouches([
          ["Ctrl", t("planche.mod.ctrl"), t("planche.mod.ctrl")],
          ["Alt", t("planche.mod.alt"), t("planche.mod.alt")],
        ])}
        {!etroit ? fleches : flechesAuToucher && <span className="planche-fleches au-toucher" role="group" aria-label={t("planche.mod.fleches")}>{boutonsFleches()}</span>}
      </div>

        {tactile && outilId === "cotation" && vue.mesures && (
          // Cas 2, lot 1 (maquette lot1-3) : pavé numérique au toucher, qui écrit dans le champ Mesures sans clavier système.
          <div className="planche-pave" role="group" aria-label={t("planche.pave")} data-planche-pave>
            {["7", "8", "9", "effacer", "4", "5", "6", ";", "1", "2", "3", "m", "0", ",", "±", "OK"].map((k) => (
              <button
                key={k}
                type="button"
                className={k === "OK" ? "planche-pave-ok" : undefined}
                aria-label={k === "effacer" ? t("planche.pave.effacer") : k === "±" ? t("planche.pave.signe") : k}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => {
                  if (k === "OK") return valider();
                  const actuel = texteRef.current?.statut === "frappe" ? texteRef.current.texte : "";
                  const suivant = k === "effacer" ? actuel.slice(0, -1) : k === "±" ? (actuel.startsWith("-") ? actuel.slice(1) : `-${actuel}`) : actuel + k;
                  setTexte(suivant ? { texte: suivant, statut: "frappe" } : null);
                }}
                data-planche-pave-touche={k}
              >
                {k === "effacer" ? <IconeSandbox nom="effacerSaisie" /> : k}
              </button>
            ))}
          </div>
        )}
        <form
          className="planche-mesures"
          onSubmit={(e) => {
            e.preventDefault();
            valider();
          }}
        >
          <label htmlFor="planche-mesures">{attenteNomJalon ? t("planche.version.nom-jalon") : attenteNomExtrait ? t("planche.references.planche.extraire.nom") : attenteFabActive ? t(attenteFabActive.genre === "ecart" ? "planche.fabrication.ecart" : "planche.fabrication.profondeur") : (vue.mesures?.libelle ?? t("planche.mesures"))}</label>
          <input
            id="planche-mesures"
            ref={champMesures}
            inputMode={attenteNomJalon || attenteNomExtrait ? "text" : "decimal"}
            autoComplete="off"
            spellCheck={false}
            value={valeurMesures}
            title={t("planche.mesures.aide")}
            aria-describedby="planche-mesures-aide"
            data-planche-mesures
            data-planche-mesures-jalon={attenteNomJalon || undefined}
            data-planche-mesures-extrait={attenteNomExtrait || undefined}
            onClick={() => {
              // Cas 4, lot C1, étape 3 : un toucher sur Mesures valide le tir du télémètre qui l'a rempli.
              if (tirTelemetreRef.current && texteRef.current?.statut === "frappe" && texteRef.current.texte === tirTelemetreRef.current.texte) valider();
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape" && attenteFabRef.current?.genre === "profondeur") {
                setAttenteFab(null);
                setTexte(null);
                setMessage(t("planche.fabrication.profondeur-abandon"));
              }
              if (e.key === "Escape" && attenteNomJalonRef.current) {
                setAttenteNomJalon(false);
                setTexte(null);
                setMessage(t("planche.version.jalon-abandon"));
              }
              if (e.key === "Escape" && attenteNomExtraitRef.current) {
                setAttenteNomExtrait(false);
                setTexte(null);
                setMessage(t("planche.references.planche.extraire.abandon"));
              }
            }}
            onChange={(e) => setTexte(e.target.value ? { texte: e.target.value, statut: "frappe" } : null)}
          />
          {tirTelemetreRef.current && texte?.texte === tirTelemetreRef.current.texte && texte.statut === "frappe" && <small className="planche-mesures-source" data-planche-mesures-telemetre>{t("planche.telemetre.source")}</small>}
          {vue.mesures?.aide && <small className="planche-mesures-aide-tab" data-planche-mesures-aide-tab>{vue.mesures.aide}</small>}
          <span id="planche-mesures-aide" className="sr-only">{t("planche.mesures.aide")}</span>
          <button type="submit" className="planche-ok">OK</button>
          {etatTelemetre.connecte && <PastilleTelemetre onOuvrir={() => setPanneau("telemetre")} />}
        </form>
      </div>
      </div>
      </div>

      {importCours && (
        <div className="planche-import-cours" role="dialog" aria-modal="false" aria-label={t("planche.import.titre")} data-planche-import-cours data-phase={importCours.phase}>
          <h3>
            <IconeSandbox nom="menuImporter" />
            {t("planche.import.titre")}
            <small>{t("planche.import.echap")}</small>
          </h3>
          <p className="planche-import-aide">{t("planche.import.aide", { fichier: importCours.fichier })}</p>
          <div>{importCours.phase === "etalonnage" ? t("planche.import.etalonnage") : t("planche.import.lecture", { mo: (importCours.octets / 1e6).toLocaleString(LOCALE, { maximumFractionDigits: 1 }), etat: importCours.phase === "lecture" ? t("planche.import.enCours") : t("planche.import.terminee") })}</div>
          <div className="planche-import-barre"><i style={{ width: importCours.phase === "lecture" || importCours.phase === "etalonnage" ? "30%" : "100%" }} className={importCours.phase === "insertion" ? undefined : "planche-import-indetermine"} /></div>
          {importCours.phase === "insertion" && (
            <>
              <div data-planche-import-insertion>{t("planche.import.insertion", { fait: importCours.fait.toLocaleString(LOCALE), total: importCours.total.toLocaleString(LOCALE), pc: String(importCours.total > 0 ? Math.floor((importCours.fait / importCours.total) * 100) : 0) })}</div>
              <div className="planche-import-barre"><i style={{ width: `${importCours.total > 0 ? (importCours.fait / importCours.total) * 100 : 0}%` }} /></div>
            </>
          )}
          <button type="button" className="planche-import-annuler" data-planche-import-annuler onClick={() => annulerImportRef.current?.()}>
            <IconeSandbox nom="fermer" />
            {t("planche.import.annuler")}
          </button>
          {importCours.borne !== null && importCours.debit && (
            <p className="planche-import-note" data-planche-import-borne={importCours.borne}>
              {t("planche.import.borne", { borne: importCours.borne.toLocaleString(LOCALE), debit: importCours.debit.trianglesParSeconde.toLocaleString(LOCALE), date: new Date(importCours.debit.mesure).toLocaleDateString(LOCALE), budget: "20" })}
            </p>
          )}
        </div>
      )}
      {recherche && (
        <RechercheOutil
          lecture={readOnly}
          onFermer={() => {
            setRecherche(false);
            requestAnimationFrame(() => hoteRef.current?.focus({ preventScroll: true }));
          }}
          onChoisir={(id) => {
            setRecherche(false);
            choisirOutil(id);
            requestAnimationFrame(() => hoteRef.current?.focus({ preventScroll: true }));
          }}
          desactiveeDe={desactiveeDe}
          ajoutees={entreesRechercheAjoutees}
          onChoisirAjoutee={(e) => {
            setRecherche(false);
            commandesInstallees.find((c) => c.id === e.cle)?.executer();
            requestAnimationFrame(() => hoteRef.current?.focus({ preventScroll: true }));
          }}
          onActiver={(l) => {
            setRecherche(false);
            activerDepuisRecherche(l);
            requestAnimationFrame(() => hoteRef.current?.focus({ preventScroll: true }));
          }}
        />
      )}
      {sitesProjet.fenetres}
      {lecteurPres && <LecteurPresentation ambiance={lecteurPres.ambiance} charger={lecteurPres.charger} versionInitiale={lecteurPres.version} telephone={lecteurPres.telephone} onQuitter={quitterLecteur} onVersion={() => setMessage(t("planche.lecteur.message.allegee"))} />}
    </div>
  );

  return (
    <>
      <div ref={emplacementRef} className="planche-emplacement" data-planche-emplacement />
      {carteDetache}
      {createPortal(planche, porte)}
    </>
  );
}

/** Panneaux des extensions livrées, chargés à leur première ouverture (règle 3 de la proposition du 25 novembre 2026). */
const PanneauDebit = differe<Parameters<typeof TypePanneauDebit>[0]>(() => import("./panneau-debit").then((m) => m.PanneauDebit));
const PanneauControle = differe<Parameters<typeof TypePanneauControle>[0]>(() => import("./panneau-controle").then((m) => m.PanneauControle));
const PanneauDynamique = differe<Parameters<typeof TypePanneauDynamique>[0]>(() => import("./panneau-dynamique").then((m) => m.PanneauDynamique));
const PanneauEmplacement = differe<Parameters<typeof TypePanneauEmplacement>[0]>(() => import("./panneau-emplacement").then((m) => m.PanneauEmplacement));
const PanneauScripts = differe<Parameters<typeof TypePanneauScripts>[0]>(() => import("./panneau-scripts").then((m) => m.PanneauScripts));
/** Panneau préchargé par extension livrée : son code n'est demandé que si l'extension est active. */
const PANNEAUX_DIFFERES: readonly { readonly panneau: string; readonly precharger: () => void }[] = [
  { panneau: "debit", precharger: PanneauDebit.precharger },
  { panneau: "controle", precharger: PanneauControle.precharger },
  { panneau: "dynamique", precharger: PanneauDynamique.precharger },
  { panneau: "emplacement", precharger: PanneauEmplacement.precharger },
  { panneau: "scripts", precharger: PanneauScripts.precharger },
];

/** Outil de départ : Sélection si sa machine est livrée, sinon Orbite (navigation toujours disponible). */
const OUTIL_INITIAL = (): string => (machineParId("selection") ? "selection" : "orbite");

/** Nom de la définition d'une occurrence (groupe / composant), cherchée à la racine et dans les définitions. */
function nomOccurrence(m: Modele, id: string): string {
  const contextes = [m.racine, ...Object.values(m.definitions).map((d) => d.contenu)];
  for (const c of contextes) {
    const o = c.occurrences[id];
    if (o) return o.nom ?? m.definitions[o.definition]?.nom ?? id;
  }
  return id;
}

/** Curseurs qu'un outil d'extension peut demander (liste fermée du protocole) et leur valeur CSS. */
const CURSEURS_CSS: Readonly<Record<CurseurOutil, string>> = { croix: "crosshair", fleche: "default", main: "pointer", cible: "cell" };

/** Vue d'un outil sans machine d'états (caméra) : consigne et champ Mesures relevés dans le catalogue. */
function vueParDefaut(id: string, champDeVision: number, hauteurOeil: number): VueOutil {
  const o = outilParId(id);
  const etape = o?.etapes[0];
  const mesures =
    id === "zoom" && etape?.libelleMesures
      ? { libelle: etape.libelleMesures, valeur: `${virgule(champDeVision)}°`, saisie: { attendu: "champ-vision" as const, separateurDecimal: SEPARATEUR_DECIMAL } }
      : (id === "positionner-camera" || id === "regarder-autour" || id === "marcher") && etape?.libelleMesures
        ? { libelle: id === "positionner-camera" ? t("planche.camera.decalage") : t("planche.camera.oeil"), valeur: `${virgule(hauteurOeil)} m`, saisie: { attendu: "longueur" as const, separateurDecimal: SEPARATEUR_DECIMAL } }
        : null;
  return { consigne: etape?.consigne ?? o?.libelle ?? "", mesures, inference: null, apercu: { lignes: [], faces: [] }, selection: [], survol: [], erreur: null };
}

/** Libellé d'une option d'outil (ou d'une de ses valeurs) au catalogue de messages ; repli sur l'identifiant. */
/** F02, lot 4 : champ d'un réglage saisi dans la barre d'options (Dépouille, en degrés). */
function ChampOption({ id, valeur, unite, disponible, libelle, valider }: { id: string; valeur: string; unite: string; disponible: boolean; libelle: string; valider: (texte: string) => void }) {
  const [texte, setTexte] = useState(valeur);
  const envoyer = () => {
    if (texte.trim() !== valeur) valider(texte);
  };
  return (
    <span className="planche-option-champ">
      <input
        type="text"
        inputMode="decimal"
        size={4}
        value={texte}
        disabled={!disponible}
        aria-label={libelle}
        data-planche-option-champ={id}
        onChange={(e) => setTexte(e.target.value)}
        onBlur={envoyer}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") {
            e.preventDefault();
            envoyer();
          } else if (e.key === "Escape") setTexte(valeur);
        }}
      />
      <span aria-hidden="true">{unite}</span>
    </span>
  );
}

function libelleOption(outil: string, option: string, valeur?: string): string {
  const cle = `planche.option.${outil}.${option}${valeur ? `.${valeur}` : ""}`;
  return cle in CATALOGUE.fr ? t(cle as CleMessage) : (valeur ?? option);
}

const STATUTS: Record<Outil["statutReleve"], CleMessage> = { observe: "planche.instructeur.statut.observe", instructor: "planche.instructeur.statut.instructor", "non-verifie": "planche.instructeur.statut.non-verifie", fadi: "planche.instructeur.statut.fadi" };
const MODES: Record<string, string> = { bascule: "bascule", maintenu: "maintenu", appui: "à chaque appui" };

/** Instructeur (§6.3) : l'outil actif expliqué depuis le catalogue — étapes, touches modificatrices, suite. */
function InstructeurPlanche({ outil, raison }: { outil: Outil | null; raison: string | null }) {
  if (!outil) return <p className="inspecteur-aide">{t("planche.instructeur.aucun")}</p>;
  const etapes = outil.etapes.filter((e) => e.consigne);
  return (
    <div className="instructeur" data-instructeur={outil.id}>
      <p className="instructeur-outil">
        <Pictogramme picto={pictoOutil(outil.id)} className="canevas-picto" /> <strong>{outil.libelle}</strong>
        {outil.raccourci && <kbd>{outil.raccourci}</kbd>}
      </p>
      {raison && <p className="planche-instructeur-lot" role="note">{raison}</p>}
      {etapes.length > 0 && (
        <>
          <h4>{t("planche.instructeur.etapes")}</h4>
          <ol>
            {etapes.map((e, i) => (
              <li key={i}>
                {e.condition && <em>{e.condition} : </em>}
                {e.consigne}
              </li>
            ))}
          </ol>
        </>
      )}
      {outil.modificateurs.length > 0 && (
        <>
          <h4>{t("planche.instructeur.modificateurs")}</h4>
          <ul>
            {outil.modificateurs.map((m, i) => (
              <li key={i}>
                <kbd>{m.touche}</kbd>
                {m.mode ? ` (${MODES[m.mode] ?? m.mode})` : ""} : {m.effet}{" "}
                <span className="inspecteur-statut" data-statut-modificateur={m.statutReleve}>({t("planche.instructeur.statut-modificateur", { statut: t(STATUTS[m.statutReleve]) })})</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {outil.apresFin && (
        <>
          <h4>{t("planche.instructeur.apres")}</h4>
          <p>{outil.apresFin}</p>
        </>
      )}
      <p className="inspecteur-aide">{t("planche.instructeur.echap")}</p>
      <p className="inspecteur-aide">{t("planche.instructeur.releve", { statut: t(STATUTS[outil.statutReleve]) })}</p>
    </div>
  );
}

/**
 * Entrée d'une extension ajoutée dans la recherche d'outil (écart 2, maquette validée le 28 novembre 2026) : commande
 * ou outil nommé par sa fiche ; `extension` dit à quelle extension il appartient et si elle est active.
 */
export interface EntreeRechercheAjoutee {
  readonly cle: string;
  readonly libelle: string;
  readonly extension: { readonly id: string; readonly nom: string; readonly active: boolean };
}
/** Une ligne de la recherche : outil de la Planche (éventuellement d'une extension livrée désactivée) ou entrée ajoutée. */
type LigneRecherche =
  | { readonly genre: "outil"; readonly cle: string; readonly outil: Outil; readonly desactivee: { readonly id: string; readonly nom: string } | null }
  | { readonly genre: "ajoutee"; readonly cle: string; readonly entree: EntreeRechercheAjoutee };

/**
 * Recherche d'outil (Maj + S depuis le lot 6, §4.35) : libellé français ou nom de référence, insensible aux accents.
 * Écart 2 (28 novembre 2026) : elle trouve aussi les commandes et outils des extensions ajoutées ; une ligne d'une
 * extension désactivée porte « Extension · désactivée » et « Activer l'extension », qui l'active et lance l'outil
 * (Entrée ou un clic sur la ligne font de même).
 */
function RechercheOutil({ lecture, onFermer, onChoisir, desactiveeDe, ajoutees, onChoisirAjoutee, onActiver }: {
  lecture: boolean;
  onFermer: () => void;
  onChoisir: (id: string) => void;
  /** Extension livrée désactivée qui porte cet outil, ou `null`. */
  desactiveeDe: (id: string) => { id: string; nom: string } | null;
  ajoutees: readonly EntreeRechercheAjoutee[];
  onChoisirAjoutee: (e: EntreeRechercheAjoutee) => void;
  /** Active l'extension de la ligne, puis lance son outil ou sa commande. */
  onActiver: (ligne: LigneRecherche) => void;
}) {
  const [q, setQ] = useState("");
  const [rang, setRang] = useState(0);
  const resultats = useMemo((): LigneRecherche[] => {
    const outils = rechercherOutil(q).map((o): LigneRecherche => ({ genre: "outil", cle: o.id, outil: o, desactivee: desactiveeDe(o.id) }));
    const mots = normaliserTexte(q).split(" ").filter(Boolean);
    const autres = mots.length === 0 ? [] : ajoutees.filter((e) => {
      const tout = normaliserTexte(`${e.libelle} ${e.extension.nom}`);
      return mots.every((m) => tout.includes(m));
    }).map((e): LigneRecherche => ({ genre: "ajoutee", cle: e.cle, entree: e }));
    return [...outils, ...autres].slice(0, 12);
  }, [q, desactiveeDe, ajoutees]);
  const champ = useRef<HTMLInputElement | null>(null);
  useEffect(() => champ.current?.focus(), []);
  const desactiveeDeLigne = (l: LigneRecherche) => (l.genre === "outil" ? l.desactivee : l.entree.extension.active ? null : l.entree.extension);
  const choisir = (l: LigneRecherche | undefined) => {
    if (!l) return;
    if (desactiveeDeLigne(l)) onActiver(l);
    else if (l.genre === "outil") onChoisir(l.outil.id);
    else onChoisirAjoutee(l.entree);
  };
  return (
    <div className="planche-recherche-fond" onPointerDown={(e) => e.target === e.currentTarget && onFermer()}>
      <div className="planche-recherche" role="dialog" aria-modal="true" aria-label={t("planche.recherche.titre")} data-planche-recherche-dialogue>
        <label htmlFor="planche-recherche-champ" className="sr-only">{t("planche.recherche.champ")}</label>
        <input
          id="planche-recherche-champ"
          ref={champ}
          value={q}
          placeholder={t("planche.recherche.champ")}
          autoComplete="off"
          role="combobox"
          aria-expanded={resultats.length > 0}
          aria-controls="planche-recherche-liste"
          aria-activedescendant={resultats[rang] ? `planche-recherche-${resultats[rang]!.cle}` : undefined}
          onChange={(e) => {
            setQ(e.target.value);
            setRang(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              onFermer();
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              setRang((r) => Math.min(resultats.length - 1, r + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setRang((r) => Math.max(0, r - 1));
            } else if (e.key === "Enter") {
              e.preventDefault();
              choisir(resultats[rang]);
            }
          }}
        />
        <ul id="planche-recherche-liste" role="listbox" aria-label={t("planche.rechercher")}>
          {q && resultats.length === 0 && <li className="inspecteur-aide">{t("planche.recherche.vide")}</li>}
          {resultats.map((l, i) => {
            const raison = l.genre === "outil" ? disponibilite(l.outil, { lecture }) : null;
            const desactivee = desactiveeDeLigne(l);
            return (
              <li
                key={l.cle}
                id={`planche-recherche-${l.cle}`}
                role="option"
                aria-selected={i === rang}
                aria-disabled={raison ? true : undefined}
                className={i === rang ? "est-actif" : undefined}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => choisir(l)}
                title={l.genre === "outil" ? titreOutil(l.outil, raison) : l.entree.libelle}
                data-planche-recherche-ligne={l.cle}
                {...(desactivee ? { "data-planche-recherche-desactivee": desactivee.id } : {})}
              >
                {l.genre === "outil" ? <Pictogramme picto={pictoOutil(l.outil.id)} className="outil-picto" /> : <Pictogramme picto={PICTO_EXTENSION_INSTALLEE} className="outil-picto" />}{" "}
                <span className="planche-recherche-libelle">{l.genre === "outil" ? l.outil.libelle : l.entree.libelle}</span>
                {l.genre === "outil" && raccourciOutil(l.outil) && <kbd>{afficherRaccourci(raccourciOutil(l.outil)!)}</kbd>}
                {raison && l.genre === "outil" && <span className="outil-lot">{t("planche.prevu.court", { lot: lotPrevu(l.outil) })}</span>}
                {desactivee && (
                  <>
                    <span className="outil-lot planche-recherche-extension">{t("extensions.recherche.desactivee", { extension: desactivee.nom })}</span>
                    <button type="button" className="button-primary planche-recherche-activer" onClick={(e) => { e.stopPropagation(); onActiver(l); }} data-planche-recherche-activer={desactivee.id}>
                      {t("extensions.recherche.activer")}
                    </button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
        <button type="button" className="planche-recherche-fermer" onClick={onFermer}>{t("planche.fermer")}</button>
      </div>
    </div>
  );
}

/** Écran tactile : durée (ms) pendant laquelle un toucher sur la colonne de droite affiche son chevron. */
const DUREE_COLONNE_TOUCHEE = 3000;

/** Marges (px) occupées par la barre d'outils et la colonne de droite : Zoom étendu cadre la zone restante. */
function margesVue(racine: HTMLElement | null): { gauche: number; droite: number; haut: number; bas: number } {
  if (!racine) return { gauche: 0, droite: 0, haut: 0, bas: 0 };
  const r = racine.getBoundingClientRect();
  const boite = (sel: string) => racine.querySelector(sel)?.getBoundingClientRect() ?? null;
  const outils = boite(".planche-outils");
  const colonne = boite(".planche-colonne");
  const panneau = boite(".planche-panneau");
  const haut = boite(".planche-haut");
  const pied = boite(".planche-pied");
  const etroit = (racine.ownerDocument.defaultView ?? window).matchMedia("(max-width: 760px)").matches;
  return {
    gauche: etroit || !outils ? 0 : Math.max(0, outils.right - r.left),
    droite: etroit ? 0 : Math.max(colonne ? r.right - colonne.left : 0, panneau ? r.right - panneau.left : 0),
    haut: haut ? Math.max(0, haut.bottom - r.top) : 0,
    bas: pied ? Math.max(0, r.bottom - pied.top) : 0,
  };
}

/** Boîte Texte 3D (§4.14, P-7 : police géométrique intégrée) : texte, hauteur, plein, extrusion ; OK place au curseur. */
function DialogueTexte3D({ etat, onOk, onAnnuler }: { etat: EtatTexte3D; onOk: (p: ParametresTexte3D) => void; onAnnuler: () => void }) {
  const [texte, setTexteLocal] = useState(etat.texte);
  const [hauteur, setHauteur] = useState(virgule(etat.hauteur || HAUTEUR_TEXTE_3D));
  const [plein, setPlein] = useState(etat.plein);
  const [extrusion, setExtrusion] = useState(virgule(etat.extrusion ?? EXTRUSION_TEXTE_3D));
  const champ = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => champ.current?.focus(), []);
  const nombre = (v: string) => Number(v.replace(",", ".").trim());
  return (
    <div className="planche-recherche-fond" onPointerDown={(e) => e.target === e.currentTarget && onAnnuler()}>
      <form
        className="planche-recherche planche-texte3d"
        role="dialog"
        aria-modal="true"
        aria-label={t("planche.texte3d.titre")}
        data-planche-texte3d
        onSubmit={(e) => {
          e.preventDefault();
          onOk({ texte, hauteur: nombre(hauteur), plein, extrusion: nombre(extrusion) });
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onAnnuler();
          }
        }}
      >
        <h3>{t("planche.texte3d.titre")}</h3>
        <label htmlFor="planche-texte3d-texte" className="sr-only">{t("planche.texte3d.texte")}</label>
        <textarea id="planche-texte3d-texte" ref={champ} value={texte} placeholder={t("planche.texte3d.texte")} rows={2} onChange={(e) => setTexteLocal(e.target.value)} data-planche-texte3d-texte />
        <div className="planche-texte3d-champs">
          <label>
            {t("planche.texte3d.hauteur")}
            <input inputMode="decimal" value={hauteur} onChange={(e) => setHauteur(e.target.value)} data-planche-texte3d-hauteur />
          </label>
          <label>
            <input type="checkbox" checked={plein} onChange={(e) => setPlein(e.target.checked)} data-planche-texte3d-plein /> {t("planche.texte3d.plein")}
          </label>
          <label>
            {t("planche.texte3d.extrusion")}
            <input inputMode="decimal" value={extrusion} onChange={(e) => setExtrusion(e.target.value)} data-planche-texte3d-extrusion />
          </label>
        </div>
        <p className="inspecteur-aide">{t("planche.texte3d.police")}</p>
        {etat.erreur && <p className="planche-message" role="alert">{etat.erreur}</p>}
        <div className="barre-groupe">
          <button type="submit" data-planche-texte3d-ok>{t("planche.texte3d.ok")}</button>
          <button type="button" onClick={onAnnuler} data-planche-texte3d-annuler>{t("planche.texte3d.annuler")}</button>
        </div>
      </form>
    </div>
  );
}

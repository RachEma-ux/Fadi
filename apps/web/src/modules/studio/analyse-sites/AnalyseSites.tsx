import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  avecContextesGeoData,
  selectionDuContexteStudio05,
  type ContexteGeoDataStudio05,
  type RevisionEtude,
  type SelectionContexteStudio05,
  type CarteRecit,
  type RoleReferenceStudio05,
  type SectionDossierStudio05,
  type EntreeRecit,
  type ReferenceDiagrammeEtude,
} from "@parcours/domain-model";
import { useAuth } from "../../../lib/auth-context";
import { auBesoin } from "../../../lib/au-besoin";
import { Icon } from "../../../components/Icon";
import { globeInitial } from "./etat-globe";
import { MESSAGES_GLOBE as MGlobe } from "./messages-globe";
import { RenvoiFamille } from "./RenvoiFamille";
import { lireRevisionExportable, PersistanceEtude, type EtatPersistance, type VersionLiee } from "./PersistanceEtude";
import { remplir } from "./messages-recit";
import type { EnregistrementEtude } from "./CriteresEtPoids";
import { intentionDeSaisie, revisionDesMesures, saisieModifiee, saisieValide, type SaisieCriteres } from "./saisie-criteres";
import { useApercuVariantes } from "./apercu-variantes";
import { useComparaisonRevision } from "./comparaison-client";
import { refusDeLEtude, type RefusSignales } from "./demande-courante";
import { controlerVariantes, mesuresDe, useSourcesVariantes, zoneEtudeDe } from "./variantes-client";
import { MESSAGES_PERSISTANCE as M, MESSAGES_PRESENTER as P } from "./messages";
import {
  couleursInitialesPresentation, creerPalettePresentation, paletteAAppliquer, paletteDeLEtude, type CouleursPresentation, type PaletteEtude,
} from "./palette-presentation";
import {
  cadrageEnregistre, cadrageRepris, cadrageRetrouve, cadragesACopier, COPIE_CADRAGE, declarerCadrage, lireCopieCadrages, memeCadrage, rendreCadrages, type FormulaireCadrage,
} from "../../../lib/cadrage-studio05";
import { CopieSurAppareil } from "../../../lib/saisie-sur-appareil";
import { cadrageGarde, poidsBrouillonHistorique, travailGarde, sansReprise, type ContexteEtude } from "./travail-garde";
import { adresseAnalyse, onglets, PARAMETRE_ETUDE, type Onglet } from "./navigation";
import { familles, modes, vues } from "./choix";
import { PanneauReferences } from "./PanneauReferences";
import { SiteRepris } from "./SiteRepris";
import { SAISIE_OMBRES_VIDE, lireOmbres, saisieDepuisOmbres, type SaisieOmbres } from "./ombres";
import { MOTIFS_VUE } from "./messages-ombres";
import { motifVueFamille, type VueEtude } from "./vues-resultat";
import { ContexteConserve, ContexteRepris } from "./ContexteRepris";
import { useContexteRevision } from "./EstimationEtude";
import { relireImpression, type RelectureImpression } from "./relecture-impression";
import { MESSAGES_RECIT } from "./messages-recit";
import { MESSAGES_TERRAIN } from "./messages-terrain";
import { ReferencesTechniques } from "./ReferencesTechniques";
import { SectionPliee } from "./SectionPliee";
import { LANGUE } from "../../../lib/i18n";
import { LimiteEmprise } from "./LimiteEmprise";
import { limiteAEnregistrer, type SaisieLimite } from "./limite-emprise";
import { RecitDossier } from "./RecitDossier";
import { AideEtude, BarreOutilsEtude, CahierUi, EtatEtude, RaccourcisGuides, type AvancementEtude, type OutilEtude } from "./aide-etude";
import { IllustrationsEtude, SceneFamille } from "./illustrations-etude";
import type { PlancheUi, VoletPresenter } from "./planches-ui";
import { CartesRoles, comptesParRole, EchangesEtude } from "./roles-donnees";
import { SectionsDossier, SectionsRetirees } from "./sections-dossier";
import { IconeAnalyse } from "../etudes/IconeAnalyse";
import { enregistrerMesureEtude, relireRecit, vueCouranteRecit, type MesureRecit } from "./recit-raccord";
import { vueApresChoix, zoneRetenue } from "./diagramme-etude-client";

import {
  configurationTravailEtude,
  declarationQualifiee,
  lireBrouillonEtude,
  lireImportEtude,
  referenceSitePourBrouillon,
  siteCouvert,
  type BrouillonEtude,
  type ImportEtude,
  type ReferenceSiteEtude,
  type ReferencesEtude,
} from "./references-etude";
import "./styles";

// Chaque onglet et chaque famille arrive à sa première ouverture (PRJ-286).
const ColorgramEtude = auBesoin(() => import("./ColorgramEtude").then((m) => m.ColorgramEtude));
const LivrerEtude = auBesoin(() => import("./LivrerEtude").then((m) => m.LivrerEtude));
const ComparerEtude = auBesoin(() => import("./ComparerEtude").then((m) => m.ComparerEtude));
const PresenterEtude = auBesoin(() => import("./PresenterEtude").then((m) => m.PresenterEtude));
const RatiosSpatiaux = auBesoin(() => import("./RatiosSpatiaux").then((m) => m.default));
const TerrainEtContexte = auBesoin(() => import("./TerrainEtContexte").then((m) => m.TerrainEtContexte));
const ContextesGeoData = auBesoin(() => import("./ContextesGeoData").then((m) => m.ContextesGeoData));
const SoleilSite = auBesoin(() => import("./SoleilSite").then((m) => m.SoleilSite));
const MobiliteServices = auBesoin(() => import("./MobiliteServices").then((m) => m.MobiliteServices));
const ChampEnvironnement = auBesoin(() => import("./ChampEnvironnement").then((m) => m.ChampEnvironnement));
const ContraintesSite = auBesoin(() => import("./ContraintesSite").then((m) => m.ContraintesSite));
const SituationEtude = auBesoin(() => import("./SituationEtude").then((m) => m.SituationEtude));
const RecitEtude = auBesoin(() => import("./RecitEtude").then((m) => m.RecitEtude));
const Globe = auBesoin(() => import("./Globe").then((m) => m.default));

const initial = {
  nom: "",
  question: "",
  territoire: "",
  phase: "Opportunité",
  scenario: "A",
};
function nouvelleSessionPalette(couleurs: CouleursPresentation, revision: number) {
  return creerPalettePresentation("studio05-brouillon", String(revision), couleurs, {
    id: "ouverture",
    at: new Date().toISOString(),
    action: P.colorgram,
  });
}

function exporter(nom: string, objet: unknown) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(objet, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = nom;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Résumé des références retenues par l'étude, accordé : « Aucune référence retenue » plutôt que « 0 ». */
function referencesRetenues(n: number): string {
  return n === 0 ? "Aucune référence retenue" : n === 1 ? "1 référence retenue" : `${n.toLocaleString("fr-FR")} références retenues`;
}

function SelecteurFamille({
  famille,
  choisir,
}: {
  famille: number;
  choisir: (index: number) => void;
}) {
  // Règle du 22.12.2026 : la liste des familles est une section pliée par défaut, son résumé dit la famille courante.
  // Sur écran étroit, choisir une famille la replie (la scène redevient visible) ; Échap la replie aussi.
  const liste = useRef<HTMLDetailsElement>(null);
  function fermerFamilles() {
    const d = liste.current;
    if (!d?.open) return;
    d.open = false;
    d.querySelector("summary")?.focus();
  }
  return (
    <aside
      className="as-familles"
      onKeyDown={(e) => {
        if (e.key === "Escape") fermerFamilles();
      }}
    >
      <details ref={liste} className="as-section-pliee" data-analyser-section="familles">
        <summary>
          <Icon name="chevron-right" size={16} />
          <span className="as-section-titre">Familles d’analyse</span>
          <span className="as-section-ligne as-section-ligne-entiere">{String(famille + 1).padStart(2, "0")} · {familles[famille]}</span>
        </summary>
        <div id="as-liste-familles" className="as-section-corps">
          {familles.map((f, i) => (
            <button
              key={f}
              aria-pressed={i === famille}
              onClick={() => {
                choisir(i);
                if (window.matchMedia("(max-width: 850px)").matches) fermerFamilles();
              }}
            >
              {String(i + 1).padStart(2, "0")} · {f}
            </button>
          ))}
        </div>
      </details>
    </aside>
  );
}

export default function AnalyseSites({ onglet, retourAnalyseEconomique }: {
  onglet: Onglet;
  retourAnalyseEconomique?: ReactNode;
}) {
  const { user } = useAuth();
  return <EtudeRetrouvee key={user?.id} compte={user?.id} onglet={onglet} retourAnalyseEconomique={retourAnalyseEconomique} />;
}

/** Page rechargée : la copie du cadrage est lue avant le premier affichage ; celui d'une étude enregistrée se rouvre avec elle. */
function EtudeRetrouvee({ compte, onglet, retourAnalyseEconomique }: {
  compte: string | undefined;
  onglet: Onglet;
  retourAnalyseEconomique?: ReactNode;
}) {
  const naviguer = useNavigate();
  const { search } = useLocation();
  const [copie, setCopie] = useState<CopieSurAppareil | null>(() => travailGarde(compte).etat().saisie?.copie ?? null);
  const [pret, setPret] = useState(() => compte === undefined || !travailGarde(compte).propre());
  useEffect(() => {
    if (pret || compte === undefined) return;
    let quitte = false;
    void lireCopieCadrages(compte).then(lue => {
      if (quitte) return;
      if (lue) rendreCadrages(lue.cadrages);
      // La dernière étude écrite se rouvre, sauf si l'adresse en nomme une ; les autres attendent d'être rouvertes.
      const derniere = lue?.cadrages.at(-1)?.etude ?? null;
      if (derniere !== null && !new URLSearchParams(search).has(PARAMETRE_ETUDE)) {
        naviguer(adresseAnalyse("cadrer") + "&" + new URLSearchParams({ [PARAMETRE_ETUDE]: derniere }), { replace: true });
      }
      setCopie(new CopieSurAppareil(compte, COPIE_CADRAGE, lue && { jeton: lue.jeton, valeur: lue.cadrages }));
      setPret(true);
    });
    return () => { quitte = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- une seule lecture, à l'ouverture de l'écran
  }, []);
  if (!pret) return <section className="analyse-sites" aria-busy="true" />;
  return <EtudeAutonome compte={compte} copie={copie} onglet={onglet} retourAnalyseEconomique={retourAnalyseEconomique} />;
}

function EtudeAutonome({ compte, copie, onglet, retourAnalyseEconomique }: {
  compte: string | undefined;
  copie: CopieSurAppareil | null;
  onglet: Onglet;
  retourAnalyseEconomique?: ReactNode;
}) {
  const garde = travailGarde(compte);
  // Studio 05 quitté sans enregistrer : tout le travail revient.
  const [repris] = useState(() => garde.etat().saisie);
  // Textes retrouvés (session expirée, page rechargée) : une étude jamais enregistrée reprend son formulaire tel quel.
  const [cadre, setCadre] = useState(repris?.cadre ?? initial),
    [form, setForm] = useState(() => repris?.formulaire ?? cadrageRetrouve(null)?.formulaire ?? initial);
  const [formEnregistre, setFormEnregistre] = useState<FormulaireCadrage>(repris?.formulaireEnregistre ?? initial);
  const [revision, setRevision] = useState(repris?.revision ?? 0),
    [familleChoisie, setFamille] = useState(repris?.famille);
  const famille = familleChoisie ?? 8;
  const [mode, setMode] = useState<string>(repris?.mode ?? "Environnemental"),
    [vue, setVue] = useState<string>(repris?.vue ?? "Perspective");
  const motifVue = motifVueFamille(famille, vue as VueEtude);
  const [liaisons, setLiaisons] = useState<ReferencesEtude>(repris?.liaisons ?? { references: [], sources: [] });
  const [reprise, setReprise] = useState<BrouillonEtude | null>(repris?.reprise ?? null);
  const [globe, setGlobe] = useState<BrouillonEtude["globe"]>(repris?.globe);
  // Territoire porté du globe à Cadrer : annoncé tant que le champ le garde et qu'il n'est pas enregistré.
  const [territoireRepris, setTerritoireRepris] = useState<string | null>(null);
  const naviguer = useNavigate();
  const [referenceSite, setReferenceSite] = useState<ReferenceSiteEtude | undefined>(repris?.referenceSite);
  const [jeuxRetenus, setJeuxRetenus] = useState<ContexteGeoDataStudio05[]>(repris?.jeuxRetenus ?? []);
  const [saisieOmbres, setSaisieOmbres] = useState<SaisieOmbres>(repris?.saisieOmbres ?? SAISIE_OMBRES_VIDE);
  const lectureOmbres = useMemo(() => lireOmbres(saisieOmbres), [saisieOmbres]);
  const ombresACompleter = lectureOmbres.etat === "refusee" ? saisieOmbres : null;
  const [contexte, setContexte] = useState<ContexteEtude>(repris?.contexte ?? { selection: null, lu: null, modifie: false, indisponible: false });
  const [recit, setRecit] = useState<EntreeRecit[]>(repris?.recit ?? []);
  // E44 : fenêtres communes, rôle de la prochaine référence, schéma plié ou non, sections retirées du dossier.
  const [fenetre, setFenetre] = useState<OutilEtude | "raccourcis" | "echanges" | null>(null);
  const [roleChoisi, setRoleChoisi] = useState<RoleReferenceStudio05 | null>(null);
  const [schemaOuvert, setSchemaOuvert] = useState(true);
  const [sectionsRetirees, setSectionsRetirees] = useState<SectionDossierStudio05[]>(repris?.sectionsRetirees ?? []);
  const [volet, setVolet] = useState<{ nom: VoletPresenter; cle: number }>({ nom: "modes", cle: 0 });
  const [cible, setCible] = useState<"import" | "etudes" | null>(null);
  // GDE-L12b : diagramme GeoData publié choisi dans Présenter › Vues, gardé avec l'étude ; absent sans choix.
  const [diagramme, setDiagramme] = useState<ReferenceDiagrammeEtude | undefined>(repris?.diagramme);
  // GDE-L12b-r2 : vue de l'auteur avant que le diagramme ne la porte sur Plan 2D, rendue au retrait.
  const vueAvantDiagramme = useRef<string | null>(repris?.vueAvantDiagramme ?? null);
  // Le lecteur du Récit montre le mode et la vue de chaque carte, puis rétablit ceux de l'étude à la fermeture.
  const vueAvantRecit = useRef<{ mode: string; vue: string } | null>(null);
  const [couleurs, setCouleurs] = useState<CouleursPresentation>(repris?.couleurs ?? couleursInitialesPresentation);
  // L16-5.3 : la palette est rattachée à l'étude où elle a été choisie ; une autre étude repart de ses couleurs.
  const [paletteRetenue, setPaletteRetenue] = useState<PaletteEtude>(() => repris?.palette ?? ({
    etude: undefined, session: nouvelleSessionPalette(couleursInitialesPresentation, 0),
  }));
  const [importation, setImportation] = useState<ImportEtude | null>(null),
    [erreur, setErreur] = useState("");
  const [clePersistance, setClePersistance] = useState(0);
  const lectureImport = useRef(0);
  const champImport = useRef<HTMLInputElement>(null);
  const [versionLiee, setVersionLiee] = useState<VersionLiee | null>(repris?.versionLiee ?? null);
  const idEtude = versionLiee?.id;
  // ASP-L15d : la dernière mesure enregistrée dans Analyser devient la vue courante du Récit ;
  // une mesure n'est relue que dans l'étude enregistrée qui la porte.
  const [derniereMesure, setDerniereMesure] = useState<MesureRecit | null>(null);
  const relireRecitEtude = useMemo(() => relireRecit(undefined, { etude: idEtude }), [idEtude]);
  useEffect(() => { if (famille !== 5) setDerniereMesure(null); }, [famille]);
  useEffect(() => { setDerniereMesure(null); }, [idEtude]);
  const lectureComparaison = useComparaisonRevision(versionLiee, onglet === "comparer");
  const contexteRevision = useContexteRevision(versionLiee, (contexte.selection !== null || contexte.indisponible)
    && (onglet === "livrer" || (onglet === "analyser" && famille === 1)));
  // Un contexte en cours de changement n'est plus celui de la révision lue.
  const revisionLue = contexte.modifie ? null : contexteRevision;
  const estimation = revisionLue?.estimation ?? null;
  const apercuVariantes = useApercuVariantes(versionLiee,
    lectureComparaison.etat === "scellee" && lectureComparaison.sceau.intention.variantes.length > 0);
  const [saisieCriteres, setSaisieCriteres] = useState<SaisieCriteres | null>(repris?.saisieCriteres ?? null);
  const [saisieLimite, setSaisieLimite] = useState<SaisieLimite | null>(repris?.saisieLimite ?? null);
  // La limite appartient à l'étude enregistrée où elle s'écrit : une autre étude n'en hérite pas.
  const limiteModifiee = useMemo(() => saisieLimite && saisieLimite.etude === idEtude
    ? { saisie: saisieLimite, limite: limiteAEnregistrer(saisieLimite, LANGUE) } : null, [saisieLimite, idEtude]);
  const { lecture: lectureSources, relire: relireSources } = useSourcesVariantes(onglet === "comparer" && idEtude !== undefined);
  const sourcesVariantes = lectureSources.etat === "prete" ? lectureSources.sources : null;
  const zoneEtude = useMemo(() => contexte.indisponible ? null : zoneEtudeDe(contexte.selection), [contexte]);
  // Refus rattachés à l'étude qui les a rendus : un refus tardif d'une étude quittée ne s'affiche jamais sur l'étude courante.
  const [refusSignales, setRefusSignales] = useState<RefusSignales | null>(null);
  useEffect(() => { setRefusSignales(null); }, [idEtude]);
  const mesuresRefusees = useMemo(() => refusDeLEtude(refusSignales, idEtude), [refusSignales, idEtude]);
  const criteresAEnregistrer = useMemo(() => {
    if (!saisieCriteres || !saisieModifiee(saisieCriteres)) return null;
    const valide = saisieValide(saisieCriteres)
      && controlerVariantes(saisieCriteres.variantes, sourcesVariantes?.zones ?? null, mesuresRefusees, zoneEtude,
        revisionDesMesures(saisieCriteres) !== "1").every(e => e === null);
    return { saisie: saisieCriteres, intention: valide ? intentionDeSaisie(saisieCriteres) : undefined };
  }, [saisieCriteres, sourcesVariantes, mesuresRefusees, zoneEtude]);
  const sceauLu = lectureComparaison.etat === "scellee" ? lectureComparaison.sceau : null;
  const intentionCourante = criteresAEnregistrer ? criteresAEnregistrer.intention : sceauLu?.intention;
  const mesures = useMemo(() => mesuresDe(intentionCourante, zoneEtude, sourcesVariantes),
    [intentionCourante, zoneEtude, sourcesVariantes]);
  // Seule une preuve absente se relance ; un refus déjà motivé attend un changement.
  const mesuresManquantes = !criteresAEnregistrer && !contexte.modifie && mesures.some(({ critereId, contrainteId, entrees }) =>
    sceauLu?.evaluation.variantes.some(({ scenario, criteres, contraintes }) => scenario.id === entrees.variante.id
      && [...criteres.filter(c => c.critereId === critereId), ...contraintes.filter(c => c.contrainteId === contrainteId)]
        .some(c => c.etat === "non_evaluee" && c.motif === "resultat_introuvable"))
    && !mesuresRefusees.some(refus => refus.code !== null && refus.critereId === critereId && refus.contrainteId === contrainteId
      && refus.entrees.variante.id === entrees.variante.id));
  const [enregistrement, setEnregistrement] = useState<EnregistrementEtude>({
    message: null, occupe: false, bloque: false, ancienne: false, revision: repris?.persistance?.etude?.revision ?? null, modifiee: repris !== null, fondModifie: repris !== null,
  });
  const commandeEnregistrer = useRef<(() => void) | null>(null);
  // La commande lit la saisie affichée : elle part une fois celle-ci en place.
  const [saisieAEnregistrer, setSaisieAEnregistrer] = useState<SaisieCriteres | null>(null);
  useEffect(() => {
    if (!saisieAEnregistrer) return;
    setSaisieAEnregistrer(null);
    if (saisieAEnregistrer === saisieCriteres) commandeEnregistrer.current?.();
  }, [saisieAEnregistrer, saisieCriteres]);
  const [limiteEnvoyee, setLimiteEnvoyee] = useState<SaisieLimite | null>(null);
  useEffect(() => {
    if (!limiteEnvoyee) return;
    setLimiteEnvoyee(null);
    if (limiteEnvoyee === saisieLimite) commandeEnregistrer.current?.();
  }, [limiteEnvoyee, saisieLimite]);
  const [exportEnCours, definirExportEnCours] = useState(false);
  const [erreurExport, setErreurExport] = useState("");
  const [impression, setImpression] = useState<Awaited<ReturnType<typeof lireRevisionExportable>> & { relecture: RelectureImpression } | null>(null);
  const requeteExport = useRef<AbortController | null>(null);
  const presenterRecit = useCallback((carte: CarteRecit | null) => {
    if (carte) {
      vueAvantRecit.current ??= { mode, vue };
      setMode(carte.mode);
      setVue(carte.vue);
    } else if (vueAvantRecit.current) {
      setMode(vueAvantRecit.current.mode);
      setVue(vueAvantRecit.current.vue);
      vueAvantRecit.current = null;
    }
  }, [mode, vue]);
  const persistance = useRef<EtatPersistance | null>(null);
  // Repris d'un fichier : son auteur peut être un autre compte, rien n'en est mis de côté tant que l'étude n'est pas enregistrée ici.
  const texteImporte = useRef(repris?.importe ?? false);
  // Pas de retrait : le travail gardé reste à mettre de côté si la session expire une fois l'écran quitté.
  useLayoutEffect(() => { cadrageRepris(null); declarerCadrage(compte, () => cadrageGarde(compte)); }, [compte]);
  const brouillon: BrouillonEtude = avecContextesGeoData({
    ...reprise,
    schema: "studio05-brouillon/1",
    cadre,
    revision,
    references: liaisons.references,
    poids: reprise?.poids ?? poidsBrouillonHistorique,
    contraintes: reprise?.contraintes ?? true,
    mode,
    vue,
    couleurs,
    recit,
    formulaire: form,
    famille: familleChoisie,
    globe,
    referenceSite,
    ...(diagramme ? { diagramme } : {}),
    ...(sectionsRetirees.length ? { sectionsRetirees } : {}),
    ...(lectureOmbres.etat === "lue" ? { ombres: lectureOmbres.ombres } : {}),
  }, jeuxRetenus);
  const dossier = impression?.configuration ?? brouillon;
  const sourcesDossier = impression?.sources ?? liaisons.sources;
  const contexteImpression = impression?.configuration.schema === "studio05-brouillon/2"
    ? impression.configuration.contexteSite : undefined;
  const contexteDossier = impression ? contexteImpression : contexte.lu ?? revisionLue?.contexte ?? null;
  // Le choix à l'écran vaut pour l'aperçu et l'impression : la révision enregistrée garde ses sections.
  const retirees = new Set(sectionsRetirees);
  const declarationsLiees = new Map(dossier.references
    .filter(declaration => declarationQualifiee(declaration, sourcesDossier))
    .map(declaration => [declaration.id, declaration]));

  const sessionOuverte = useMemo(() => nouvelleSessionPalette(couleurs, revision),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une session neuve par étude ou révision ouverte, pas à chaque couleur appliquée
    [idEtude, paletteRetenue]);
  const palette = paletteDeLEtude(paletteRetenue, idEtude, () => sessionOuverte);
  const setPalette = (session: PaletteEtude["session"]) => setPaletteRetenue({ etude: idEtude, session });

  useLayoutEffect(() => {
    const autreContenu = enregistrement.fondModifie || criteresAEnregistrer !== null || limiteModifiee !== null || ombresACompleter !== null || paletteAAppliquer(palette, couleurs);
    const cadrageModifie = !memeCadrage(form, formEnregistre);
    const aGarder = cadrageModifie || autreContenu || (versionLiee ? enregistrement.modifiee : !memeCadrage(cadre, initial));
    const travail = aGarder ? {
      cadre, formulaire: form, formulaireEnregistre: formEnregistre, revision, famille: familleChoisie,
      // Le Récit montre un temps le mode et la vue de ses cartes : ceux de l'étude sont gardés.
      mode: vueAvantRecit.current?.mode ?? mode, vue: vueAvantRecit.current?.vue ?? vue, vueAvantDiagramme: vueAvantDiagramme.current,
      liaisons, reprise, globe, referenceSite, jeuxRetenus, contexte, recit, diagramme, sectionsRetirees, couleurs, palette: paletteRetenue,
      versionLiee, saisieCriteres, saisieLimite, saisieOmbres, importe: texteImporte.current, persistance: persistance.current, copie,
    } : null;
    garde.taper(travail);
    if (!copie) return;
    const copiable = cadrageModifie && !texteImporte.current && !versionLiee?.historique;
    // Le cadrage d'une autre étude reste sur l'appareil tant qu'elle n'est pas rouverte.
    const valeur = cadragesACopier(copiable ? { etude: idEtude ?? null, formulaire: form, base: formEnregistre } : null);
    const perdu = autreContenu || (cadrageModifie && !copiable);
    const noter = () => { if (travail && !perdu) garde.noterCopie(travail); };
    if (copie.porte(valeur)) { noter(); return; }
    void copie.ecrire(valeur).then(ecrite => {
      if ((ecrite || valeur === null) && garde.etat().saisie === travail) noter();
    });
  });

  useLayoutEffect(() => {
    definirExportEnCours(false);
    setErreurExport("");
    setImpression(null);
    return () => {
      requeteExport.current?.abort();
      requeteExport.current = null;
    };
  }, [onglet, versionLiee]);

  useEffect(() => {
    if (onglet !== "livrer" || !impression) return;
    const terminer = () => setImpression(null);
    window.addEventListener("afterprint", terminer, { once: true });
    window.print();
    return () => window.removeEventListener("afterprint", terminer);
  }, [onglet, impression]);

  function exporterBrouillon() {
    const liees = new Set([...liaisons.sources, ...(versionLiee?.sources ?? [])].map(source => source.id));
    // T12-5b : les jeux de contexte GeoData retenus sont privés à leur propriétaire : jamais dans un fichier exporté.
    const { contexteSite: _contexte, contextesGeoData: _jeux, ...documentLocal } = brouillon;
    exporter("studio-05-brouillon.json", {
      ...documentLocal,
      references: brouillon.references.filter(reference => !liees.has(reference.id)),
      referenceSite: referenceSitePourBrouillon(brouillon.referenceSite),
      statut: M.brouillonNonExporte,
    });
  }

  async function transmettreRevision(action: "exporter" | "imprimer") {
    if (!versionLiee || requeteExport.current) return;
    const controleur = new AbortController();
    requeteExport.current = controleur;
    definirExportEnCours(true);
    setErreurExport("");
    try {
      // STU-674 : les références du récit se relisent à l'instant de l'impression ; sans cette relecture, rien ne s'imprime.
      const relecture = action === "imprimer"
        ? await relireImpression(versionLiee, controleur.signal).catch(() => null) : undefined;
      if (controleur.signal.aborted) return;
      if (relecture === null) { setErreurExport(MESSAGES_RECIT.dossierNonRelu); return; }
      const revision = await lireRevisionExportable(versionLiee, controleur.signal);
      if (controleur.signal.aborted) return;
      if (relecture) {
        setImpression({ ...revision, relecture });
      } else {
        exporter("studio-05-revision-" + revision.revision + ".json", revision);
      }
    } catch {
      if (!controleur.signal.aborted) setErreurExport(M.erreurExport);
    } finally {
      if (requeteExport.current === controleur) {
        requeteExport.current = null;
        definirExportEnCours(false);
      }
    }
  }

  function lierEtude(version: VersionLiee, formulaire: FormulaireCadrage, ouverture: boolean): string | null {
    if (!ouverture) for (const id of new Set([versionLiee?.id ?? null, version.id])) cadrageEnregistre(id);
    // Une autre étude (ou une révision passée) s'ouvre : le texte pas encore enregistré de celle-ci l'attendra.
    else if ((version.historique || version.id !== versionLiee?.id) && !texteImporte.current && !versionLiee?.historique && !memeCadrage(form, formEnregistre)) {
      rendreCadrages([{ etude: versionLiee?.id ?? null, formulaire: form, base: formEnregistre }]);
    }
    texteImporte.current = false;
    setVersionLiee(version);
    setFormEnregistre(formulaire);
    // Une révision de l'historique se consulte telle quelle : le texte retrouvé attend l'étude courante.
    const retrouve = ouverture && !version.historique ? cadrageRetrouve(version.id) : null;
    if (!retrouve) return null;
    cadrageRepris(version.id);
    setForm({ ...retrouve.formulaire });
    return memeCadrage(retrouve.base, formulaire) || memeCadrage(retrouve.formulaire, formulaire) ? null : M.cadrageAutre;
  }

  function modifierContexte(selection: SelectionContexteStudio05 | null) {
    // « Reprendre l'estimation » ne vaut que pour ce geste : un autre changement du contexte ne l'emporte pas.
    setContexte({ selection: sansReprise(selection), lu: null, modifie: true, indisponible: false });
  }

  function reprendreEstimation() {
    setContexte(actuel => actuel.selection
      ? { selection: { ...actuel.selection, reprendreEstimation: true }, lu: null, modifie: true, indisponible: false } : actuel);
  }

  function confirmerContexte(selection: SelectionContexteStudio05 | null) {
    // La reprise de l'estimation est faite : elle ne s'annonce plus, et le prochain enregistrement ne la redemande pas.
    setContexte(actuel => actuel.selection === selection && actuel.modifie ? { ...actuel, selection: sansReprise(selection), modifie: false } : actuel);
  }

  function appliquerImport(c: BrouillonEtude, sources?: RevisionEtude[], contexteIndisponible = false, nomsContexte?: Readonly<Record<string, string>>) {
    lectureImport.current++;
    setSaisieCriteres(null);
    setSaisieLimite(null);
    const references = sources ? c.references : c.references.map(({ qualification: _qualification, ...ref }) => ref);
    const contexteLu = sources && c.schema === "studio05-brouillon/2" ? c.contexteSite ?? null : null;
    setContexte({
      selection: contexteLu ? selectionDuContexteStudio05(contexteLu) : null,
      lu: contexteLu, modifie: false, indisponible: contexteIndisponible,
      ...(contexteLu && nomsContexte ? { noms: nomsContexte } : {}),
    });
    // Le diagramme et les sections retirées vivent dans leur propre état : rendus, ils ne reviennent pas par la reprise.
    const {
      comparaison: _comparaison, schemaBrouillon: _schemaBrouillon, limiteEmprise: _limite, diagramme: diagrammeLu, sectionsRetirees: sectionsLues, ombres: ombresLues, ...travail
    } = configurationTravailEtude(c) as BrouillonEtude & { comparaison?: unknown; schemaBrouillon?: unknown };
    setReprise({ ...travail, references });
    setDiagramme(diagrammeLu);
    // La vue importée est celle de l'étude : un retrait ultérieur la garde.
    vueAvantDiagramme.current = null;
    setCadre(c.cadre);
    setForm(c.formulaire ?? c.cadre);
    setFamille(c.famille);
    setGlobe(c.globe);
    setReferenceSite(c.referenceSite);
    setJeuxRetenus(c.contextesGeoData ?? []);
    setSaisieOmbres(saisieDepuisOmbres(ombresLues, LANGUE === "en" ? "." : ","));
    setRevision(c.revision);
    setLiaisons({ references, sources: sources ?? [] });
    setMode(c.mode);
    setVue(c.vue);
    setCouleurs(c.couleurs);
    // Rattachée au brouillon courant : l'étude liée ensuite (ou le brouillon sans étude) repart de c.couleurs.
    setPaletteRetenue({ etude: undefined, session: nouvelleSessionPalette(c.couleurs, c.revision) });
    setRecit(c.recit);
    setSectionsRetirees(sectionsLues ?? []);
    setImportation(null);
  }

  const comptes = comptesParRole(liaisons, jeuxRetenus.length);
  const avancement: AvancementEtude = {
    nommee: !!cadre.nom, sources: liaisons.sources.length + jeuxRetenus.length, zone: !!contexte.selection?.zones.length,
    cartes: recit.length, enregistree: versionLiee !== null,
  };
  function choisirFamille(i: number) {
    setFamille(i);
    if (i === 0 || i === 2) setVue("Plan 2D");
    if (i === 8) setVue("Perspective");
  }
  function ouvrirFamille(i: number) {
    choisirFamille(i);
    setFenetre(null);
    naviguer(adresseAnalyse("analyser"));
  }
  function ouvrirPlanche(p: PlancheUi) {
    if (p.famille !== undefined) choisirFamille(p.famille);
    if (p.volet) { const nom = p.volet; setVolet(v => ({ nom, cle: v.cle + 1 })); }
    setFenetre(p.raccourcis ? "raccourcis" : null);
    naviguer(adresseAnalyse(p.onglet));
  }
  function allerCadrer(but: "import" | "etudes") {
    setFenetre(null);
    setCible(but);
    naviguer(adresseAnalyse("cadrer"));
  }
  function reinitialiser() {
    appliquerImport({
      schema: "studio05-brouillon/1", cadre: initial, revision: 0, references: [], poids: poidsBrouillonHistorique, contraintes: true,
      mode: "Environnemental", vue: "Perspective", couleurs: couleursInitialesPresentation, recit: [],
    });
    setReprise(null);
    setRoleChoisi(null);
    setFormEnregistre(initial);
    texteImporte.current = false;
    setVersionLiee(null);
    setClePersistance(cle => cle + 1);
    setFenetre(null);
    naviguer(adresseAnalyse("cadrer"));
  }
  // Import et études vivent dans Cadrer : le menu y conduit et pose le focus sur la commande.
  useEffect(() => {
    if (!cible || onglet !== "cadrer") return;
    setCible(null);
    const page = document.querySelector(".analyse-sites .as-page");
    if (cible === "import") page?.querySelector<HTMLElement>("input[type=file]")?.focus();
    else {
      const etudes = page?.querySelector<HTMLDetailsElement>("[data-etudes-section]");
      if (etudes) { etudes.open = true; etudes.querySelector("summary")?.focus(); etudes.scrollIntoView({ block: "nearest" }); }
    }
  }, [cible, onglet]);

  const choix = (
    titre: string,
    valeur: string,
    liste: readonly string[],
    setter: (s: string) => void,
  ) => (
    <label>
      {titre}
      <select aria-label={titre} value={valeur} onChange={(e) => setter(e.target.value)}>
        {liste.map((v) => (
          <option key={v} value={v}>
            {v}
          </option>
        ))}
      </select>
    </label>
  );
  const presentation = (
    <>
      {choix("Mode", mode, modes, setMode)}
      {choix("Vue", vue, vues, setVue)}
    </>
  );
  return (
    <section className="analyse-sites">
      <header>
        <Link to={adresseAnalyse("analyser")} className="as-brand">
          FADI
        </Link>
        <span>Studio 05</span>
        <Link to={adresseAnalyse("cadrer")}>
          {cadre.nom || "Analyse de sites de projets"}
        </Link>
        <Link to="/studio/console" translate="no">Console</Link>
      </header>
      <nav aria-label="Onglets de l’étude" onFocus={event => {
        // Un onglet à demi caché, atteint au clavier, vient en entier. Rien ne bouge sous la souris ni le doigt.
        if (event.target.matches(":focus-visible")) event.target.scrollIntoView?.({ block: "nearest", inline: "nearest" });
      }} onKeyDown={event => {
        if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
        const links = Array.from(event.currentTarget.querySelectorAll("a"));
        const active = links.findIndex(link => link === event.target);
        if (active < 0) return;
        const destinations: Record<string, number> = {
          ArrowRight: (active + 1) % links.length,
          ArrowLeft: (active - 1 + links.length) % links.length,
          Home: 0,
          End: links.length - 1,
        };
        const next = destinations[event.key];
        if (next === undefined) return;
        event.preventDefault();
        links[next]?.focus();
        links[next]?.click();
      }}>
        {Object.entries(onglets).map(([id, label], i) => (
          <Link
            key={id}
            aria-current={id === onglet ? "page" : undefined}
            to={adresseAnalyse(id as Onglet)}
          >
            <small>0{i}</small>
            <span data-contexte="étape">{label}</span>
          </Link>
        ))}
      </nav>
      <div className="as-context">
        {cadre.territoire || "Territoire à définir"} · {cadre.phase}
        <span data-etat-etude="">
          {enregistrement.revision === null ? <span>{M.etudeNonEnregistree}</span> : <>
            <span>{remplir(enregistrement.ancienne ? M.revisionAncienne : M.revisionEnregistree, String(enregistrement.revision))}</span>
            {enregistrement.modifiee && <> · <span>{M.modificationsNonEnregistrees}</span></>}
          </>}
        </span>
        <BarreOutilsEtude ouvrir={setFenetre} />
      </div>
      {fenetre === "aide" && <AideEtude avancement={avancement} fermer={() => setFenetre(null)} />}
      {fenetre === "cahier" && <CahierUi fermer={() => setFenetre(null)} ouvrir={ouvrirPlanche} />}
      {fenetre === "illustrations" && <IllustrationsEtude fermer={() => setFenetre(null)} ouvrirFamille={ouvrirFamille} />}
      {fenetre === "raccourcis" && <RaccourcisGuides avancement={avancement} fermer={() => setFenetre(null)} ouvrirFamille={ouvrirFamille} />}
      {fenetre === "echanges" && (
        <EchangesEtude comptes={comptes} sites={contexte.selection !== null || referenceSite !== undefined} enregistree={versionLiee !== null} fermer={() => setFenetre(null)} />
      )}
      {fenetre === "etat" && (
        <EtatEtude revision={versionLiee?.revision ?? null} enregistree={!enregistrement.modifiee && !enregistrement.ancienne} historique={enregistrement.ancienne}
          fermer={() => setFenetre(null)} exporter={exporterBrouillon} importer={() => allerCadrer("import")}
          ouvrirEtudes={() => allerCadrer("etudes")} reinitialiser={reinitialiser} />
      )}
      <div className="as-page" data-onglet={onglet}>
        {onglet === "globe-map" && (
          <Globe
            etat={globe ?? globeInitial}
            modifier={changement => setGlobe(g => ({ ...(g ?? globeInitial), ...changement }))}
            territoire={form.territoire}
            reprendre={(territoire) => {
              setForm(f => ({ ...f, territoire }));
              setTerritoireRepris(territoire);
              naviguer(adresseAnalyse("cadrer"));
            }}
          />
        )}
        {onglet === "cadrer" && (
          <>
            <h1>Une étude, un contexte clair.</h1>
            <div className="as-grid">
              <SectionPliee titre={M.contexteUsages} entier data-cadrer-section="contexte"
                resume={!referenceSite ? M.resumeSiteAbsent
                  : siteCouvert(referenceSite, liaisons.sources) ? M.resumeSiteRepris : M.resumeSiteAQualifier}>
                {referenceSite ? (
                  <>
                    <SiteRepris reference={referenceSite} />
                    {!siteCouvert(referenceSite, liaisons.sources) && <p>{M.referenceSiteAQualifier}</p>}
                  </>
                ) : [
                  "Parcelle juridique",
                  "Zone d’étude",
                  "Contexte",
                  "Zone de comparaison",
                ].map((t) => (
                  <article key={t}>
                    <strong>{t}</strong>
                    <p>Géométrie à référencer</p>
                  </article>
                ))}
              </SectionPliee>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!form.nom.trim()) return;
                  setCadre({ ...form, nom: form.nom.trim() });
                  setRevision((r) => r + 1);
                }}
              >
                <h2>Cadrage de l’étude</h2>
                {/* La question de l'étude est le travail de l'étape : le formulaire reste ouvert ; l'import se plie. */}
                <SectionPliee titre={M.importerConfiguration} entier data-cadrer-section="import"
                  ouvrirSi={importation !== null || erreur !== ""}
                  resume={erreur ? M.resumeImportErreur : importation ? M.resumeImportLu : M.resumeImportAucun}>
                {/* Le bouton est celui de l'application, traduit : celui du navigateur suit la langue du navigateur. */}
                <button type="button" className="as-choisir-fichier" onClick={() => champImport.current?.click()}>
                  <Icon name="upload" size={16} />{M.choisirFichier}
                </button>
                <input
                  ref={champImport}
                  type="file"
                  hidden
                  aria-label={M.importerConfiguration}
                  accept=".json,application/json"
                  onChange={async (e) => {
                    const generation = ++lectureImport.current;
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    setImportation(null);
                    setErreur("");
                    if (!file) return;
                    try {
                      if (file.size > 2_000_000)
                        throw Error("Fichier trop volumineux.");
                      const document = lireImportEtude(JSON.parse(await file.text()));
                      if (document.type === "site") {
                        lireBrouillonEtude({ ...brouillon, referenceSite: document.reference });
                      }
                      if (generation === lectureImport.current) setImportation(document);
                    } catch {
                      if (generation === lectureImport.current) {
                        setErreur(M.configurationInvalide);
                      }
                    }
                  }}
                />
                {erreur && <p role="alert">{erreur}</p>}
                {importation && (
                  <article>
                    {importation.type === "brouillon" ? (
                      <>
                        <p>Remplacer le brouillon par cette configuration ?</p>
                        <strong>{importation.configuration.cadre.nom}</strong>
                        <button type="button" onClick={() => {
                          texteImporte.current = true;
                          setFormEnregistre(initial);
                          appliquerImport(importation.configuration);
                          setVersionLiee(null);
                          setClePersistance(cle => cle + 1);
                        }}>Remplacer le brouillon</button>
                      </>
                    ) : (
                      <>
                        <p><code>{importation.reference.format}</code></p>
                        <button type="button" onClick={() => {
                          try {
                            const repris = lireBrouillonEtude({ ...brouillon, referenceSite: importation.reference });
                            setReferenceSite(repris.referenceSite);
                          } catch {
                            setErreur(M.configurationInvalide);
                          }
                          setImportation(null);
                        }}>{M.reprendreSite}</button>
                      </>
                    )}
                    <button type="button" data-contexte="formulaire" onClick={() => setImportation(null)}>Annuler</button>
                  </article>
                )}
                </SectionPliee>
                <label>
                  Nom de l’étude
                  <input
                    required
                    pattern=".*\S.*"
                    maxLength={150}
                    value={form.nom}
                    onChange={(e) => setForm({ ...form, nom: e.target.value })}
                  />
                </label>
                <label>
                  Question
                  <textarea
                    maxLength={1500}
                    value={form.question}
                    onChange={(e) =>
                      setForm({ ...form, question: e.target.value })
                    }
                  />
                </label>
                <label>
                  Territoire
                  <input
                    maxLength={150}
                    value={form.territoire}
                    onChange={(e) =>
                      setForm({ ...form, territoire: e.target.value })
                    }
                  />
                </label>
                {territoireRepris !== null && territoireRepris === form.territoire && cadre.territoire !== form.territoire && (
                  <p role="status" className="as-territoire-repris"><Icon name="circle-check" size={16} />{MGlobe.repris}</p>
                )}
                {choix(
                  "Phase",
                  form.phase,
                  ["Opportunité", "Faisabilité", "Conception", "Évaluation"],
                  (phase) => setForm({ ...form, phase }),
                )}
                {choix("Scénario", form.scenario, ["A", "B", "C"], (scenario) =>
                  setForm({ ...form, scenario }),
                )}
                <button className="as-primary">Enregistrer le cadrage</button>{" "}
                <Link to={adresseAnalyse("donnees")} className="as-lien-suite"><span>Données</span><Icon name="arrow-right" size={16} /></Link>
              </form>
            </div>
          </>
        )}
        {onglet === "donnees" && (
          <>
            <h1>{M.titreDonnees}</h1>
            <CartesRoles comptes={comptes} choisi={roleChoisi} choisir={setRoleChoisi} voirEchanges={() => setFenetre("echanges")} />
            <PanneauReferences etat={liaisons} referenceSite={referenceSite} modifier={setLiaisons} role={roleChoisi} />
            <ContextesGeoData retenus={jeuxRetenus} modifierRetenus={setJeuxRetenus} />
          </>
        )}
        {onglet === "analyser" && (
          <div className="as-analysis">
            <SelecteurFamille
              famille={famille}
              choisir={choisirFamille}
            />
            <section>
              <small>03 / ANALYSER</small>
              <h1>{familles[famille]}</h1>
              <div className="as-controls">{presentation}</div>
              <SceneFamille key={"schema-" + famille} rang={famille} ouverte={schemaOuvert} basculer={setSchemaOuvert} />
              {motifVue && <p role="status" className="as-scene-motif">{MOTIFS_VUE[motifVue]}</p>}
              {famille === 0 && (
                <SituationEtude selection={contexte.selection} contexteIndisponible={contexte.indisponible} vue={vue} />
              )}
              {famille >= 1 && famille <= 4 && (
                <TerrainEtContexte
                  famille={famille}
                  selectionContexte={contexte.selection}
                  contexteIndisponible={contexte.indisponible}
                  modifierContexte={modifierContexte}
                  estimation={estimation}
                  reprendreEstimation={versionLiee?.historique ? undefined : reprendreEstimation}
                />
              )}
              {famille === 5 && (
                <RatiosSpatiaux
                  selectionContexte={contexte.selection}
                  contexteIndisponible={contexte.indisponible}
                  liaisons={liaisons}
                  etude={versionLiee ? { id: versionLiee.id, revision: versionLiee.revision } : null}
                  mode={mode}
                  vue={vue}
                  recit={recit}
                  modifierRecit={setRecit}
                  surMesure={setDerniereMesure}
                  enregistrerMesure={enregistrerMesureEtude(mode, vue)}
                />
              )}
              {famille === 10 && <ChampEnvironnement />}
              {famille === 12 && (
                <LimiteEmprise version={versionLiee} saisie={limiteModifiee?.saisie ?? null} modifier={setSaisieLimite}
                  enregistrer={saisie => { setSaisieLimite(saisie); setLimiteEnvoyee(saisie); }} enregistrement={enregistrement} />
              )}
              {(famille === 11 || famille === 12) && (
                <ContraintesSite
                  key={famille}
                  famille={famille === 11 ? "eau-risques" : "regles"}
                  selection={contexte.selection}
                  contexteIndisponible={contexte.indisponible}
                />
              )}
              {(famille === 6 || famille === 7) && (
                <MobiliteServices key={famille} selectionContexte={contexte.selection} offreSeule={famille === 7} />
              )}
              {(famille === 8 || famille === 9) && (
                <SoleilSite key={famille} selectionContexte={contexte.selection} exposition={famille === 9} vue={vue as VueEtude} ombres={saisieOmbres} modifierOmbres={setSaisieOmbres} />
              )}
              {famille > 12 && <RenvoiFamille famille={famille} />}
            </section>
            <aside className="as-parametres">
              <button type="button" aria-haspopup="dialog" onClick={() => setFenetre("raccourcis")} data-raccourcis-guides=""><IconeAnalyse nom="bolt" />Raccourcis guidés</button>
              <SectionPliee titre="Paramètres" entier data-analyser-section="parametres" resume={referencesRetenues(liaisons.sources.length)}>
                <p>{referencesRetenues(liaisons.sources.length)}</p>
                <Link to={adresseAnalyse("donnees")}>Examiner les sources</Link>
              </SectionPliee>
            </aside>
          </div>
        )}
        {onglet === "comparer" && (
          <ComparerEtude
            lecture={lectureComparaison}
            apercu={apercuVariantes}
            historique={versionLiee?.historique}
            revisionLue={versionLiee && versionLiee.revision !== revision ? versionLiee.revision : undefined}
            saisie={saisieCriteres}
            modifierCriteres={setSaisieCriteres}
            enregistrement={enregistrement}
            enregistrer={() => commandeEnregistrer.current?.()}
            enregistrerSaisie={saisie => { setSaisieCriteres(saisie); setSaisieAEnregistrer(saisie); }}
            zoneEtude={zoneEtude}
            sources={lectureSources}
            relireSources={relireSources}
            refus={mesuresRefusees}
            mesuresManquantes={mesuresManquantes}
            adresseCadrer={adresseAnalyse("cadrer")}
          />
        )}
        {onglet === "presenter" && (
          <PresenterEtude
            key={"presenter-" + volet.cle}
            voletInitial={volet.nom}
            mode={mode}
            vue={vue}
            colorgram={(
              <ColorgramEtude
                key={idEtude ?? ""}
                couleurs={couleurs}
                modifierCouleurs={setCouleurs}
                session={palette}
                modifierSession={setPalette}
              />
            )}
            recit={(
              <RecitEtude
                recit={recit}
                modifier={setRecit}
                vueCourante={vueCouranteRecit(contexte.selection, contexte.indisponible, mode, vue, derniereMesure, diagramme)}
                relire={relireRecitEtude}
                presenter={presenterRecit}
              />
            )}
            diagramme={{
              zone: zoneRetenue(contexte.selection, contexte.indisponible),
              choisi: diagramme,
              choisir: reference => {
                const suite = vueApresChoix({ vue, avant: vueAvantDiagramme.current }, reference);
                vueAvantDiagramme.current = suite.avant;
                setDiagramme(reference);
                setVue(suite.vue);
              },
            }}
          />
        )}
        {onglet === "livrer" && (
          <>
            <h1>Un dossier que l’on peut relire.</h1>
            {/* ASP-L14e : rattachement, publication figée et remise ; le dossier de travail reste l'aperçu par défaut. */}
            <LivrerEtude etude={versionLiee} apercu={<>
            <div className="as-tools">
              <button type="button" onClick={exporterBrouillon}>
                {M.exporterBrouillon}
              </button>
              {versionLiee && (
                <>
                  <span>{M.revision} {versionLiee.revision}</span>
                  <button type="button" disabled={exportEnCours} onClick={() => void transmettreRevision("exporter")}>
                    {M.exporterRevision}
                  </button>
                  <button type="button" disabled={exportEnCours || impression !== null} onClick={() => void transmettreRevision("imprimer")}>
                    {M.imprimer}
                  </button>
                </>
              )}
            </div>
            <SectionsDossier retirees={sectionsRetirees} modifier={setSectionsRetirees} />
            {erreurExport && <p role="alert">{erreurExport}</p>}
            {impression === null && <p>{M.brouillonNonExporte}</p>}
            <article className="as-paper" data-impression-revision={impression ? "" : undefined}>
              <small>STUDIO 05</small>
              <h2>{dossier.cadre.nom ? <span translate="no">{dossier.cadre.nom}</span> : M.sansTitre}</h2>
              <p translate="no">{dossier.cadre.question}</p>
              <p>
                <span translate="no">{dossier.cadre.territoire}</span> / {dossier.cadre.phase}
              </p>
              {!retirees.has("contexte") && dossier.referenceSite && (
                siteCouvert(dossier.referenceSite, sourcesDossier)
                  ? <SiteRepris reference={dossier.referenceSite} />
                  : <p>{M.referenceSiteAQualifier}</p>
              )}
              {!retirees.has("contexte") && contexteDossier && <ContexteRepris contexte={contexteDossier} impression={impression !== null} noms={impression ? undefined : contexte.noms}
                estimation={impression ? impression.relecture.estimation ?? null : estimation}
                reprendre={versionLiee?.historique ? undefined : reprendreEstimation} />}
              {!retirees.has("contexte") && !contexteDossier && !impression && estimation && <ContexteConserve estimation={estimation} />}
              {!retirees.has("contexte") && !impression && contexte.selection?.reprendreEstimation && <p role="status">{MESSAGES_TERRAIN.estimationReprise}</p>}
              {!retirees.has("sources") && <>
              <h3>{M.sourcesRetenues}</h3>
              {sourcesDossier.length === 0 && <p>{M.aucuneSourceRetenue}</p>}
              {sourcesDossier.length > 0 && <ul aria-label={M.sourcesRetenues}>
                {sourcesDossier.map(source => {
                  const declaration = declarationsLiees.get(source.id);
                  return (
                    <li key={source.id}>
                      {declaration?.titre ? <span translate="no">{declaration.titre}</span> : <span>{M.sourceSansTitre}</span>}{" "}
                      {declaration?.qualification?.etat === "provisoire" && <span>{M.sourceProvisoire}</span>}
                    </li>
                  );
                })}
              </ul>}
              {/* Visa du 22.12.2026 : aucun identifiant technique à l'écran hors de cette section pliée. */}
              <ReferencesTechniques titre={M.referencesTechniques} libelle={M.referencesSources} data-references-sources="" impression={impression !== null}
                lignes={sourcesDossier.map(source => ({ cle: source.id, texte: `${source.id} / ${source.revision}` }))} />
              </>}
              {!retirees.has("recit") && <RecitDossier recit={dossier.recit} relecture={impression?.relecture ?? null} />}
              <SectionsRetirees retirees={[...retirees]} />
              <h3>Limites</h3>
              <p>Aucun calcul qualifié pour cette étude.</p>
            </article>
            </>} />
          </>
        )}
        {retourAnalyseEconomique}
        <PersistanceEtude
          key={clePersistance}
          visible={onglet === "cadrer"}
          configuration={brouillon}
          sources={liaisons.sources}
          selectionContexte={contexte.selection}
          contexteModifie={contexte.modifie}
          contexteIndisponible={contexte.indisponible}
          lier={lierEtude}
          restaurer={appliquerImport}
          confirmerContexte={confirmerContexte}
          criteres={criteresAEnregistrer}
          mesures={mesures}
          signalerRefus={setRefusSignales}
          confirmerCriteres={enregistree => setSaisieCriteres(actuelle => actuelle === enregistree ? null : actuelle)}
          limite={limiteModifiee}
          ombresACompleter={ombresACompleter}
          confirmerLimite={enregistree => setSaisieLimite(actuelle => actuelle === enregistree ? null : actuelle)}
          signaler={setEnregistrement}
          repris={clePersistance === 0 ? repris?.persistance ?? null : null}
          etat={persistance}
          commande={commandeEnregistrer}
        />
      </div>
    </section>
  );
}

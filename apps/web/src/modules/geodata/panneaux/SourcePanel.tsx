/**
 * Onglet Source (programme « Source universelle », SU-1 ; repris de la PR #688) : registre universel des sources, lu en
 * base par l'API (D-GD-29 : aucune source, aucune taxonomie ni légende dans ce code). La carte reste à gauche ; le
 * catalogue est à droite (en colonne sous la carte sur téléphone). Les filtres sont appliqués par le serveur. Le
 * diagnostic dit pourquoi une acquisition serait bloquée ; rien n'est exécuté. Plans d'acquisition (SU-5) : `PlansAcquisition`.
 * Quatre blocs (SRC-1abc, PR-S2) : 1 Source (axes croisés Familles · Nature · Fournisseurs du registre versionné),
 * 2 Qualification (vues Données, registre, couches publiées et fournisseurs de #799, guide, retour de fiche),
 * 3 Données retenues et 4 Présentation. La sélection par axes restreint les références lues sans remplacer les filtres.
 * SRC-5b : le bloc 3 lit et écrit la sélection versionnée de l'espace par l'API (`/source/retenues`) ; le bloc 4 présente
 * les seules versions retenues consultables (Carte sur le canevas hôte, Tableau natif). Retenir, retirer ou changer de
 * mode ne publie rien et ne lance aucune acquisition.
 */
import { SommairePliable, SommaireSimple } from "./SommairePliable";
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CoucheComposee } from "@parcours/geodata-model";
import { LIBELLES_MODALITES, LIBELLES_USAGES, USAGES, estModalite, libelleMotif, type MotifBlocage, accord } from "@parcours/geodata-model";
import { api, ErreurGeoData, type CoucheRecue, type ZoneRecue, type DiagnosticSourceRecu, type ProjectionsSourceRecues, type RegistreSourcesRecu } from "../client";
import { FournisseursSource } from "./FournisseursSource";
import { GuideSource } from "./GuideSource";
import { PlansAcquisition } from "./PlansAcquisition";
import { Disponibilite, useDisponibilite, type ZoneDisponibilite } from "./Disponibilite";
import { PopulationSource } from "./PopulationSource";
import { QualificationSource } from "./source/QualificationSource";
import { BlocSource, type ChoixAxe } from "./source/BlocSource";
import { FILTRES_AXES_VIDES, rangNatureSelectionnee, type FiltresAxesSource } from "./source/filtres-source";
import { useInstantaneSource } from "./source/use-instantane-source";
import { enrichissementsFiche } from "./source/instantane-source";
import { BlocRetenues } from "./source/BlocRetenues";
import { BlocPresentation, type EtatModePresentationSource, type ModePresentationSource } from "./source/BlocPresentation";
import { BoutonRetenir } from "./source/BoutonRetenir";
import { AvisTableauIndisponible, ModeTableau } from "./source/ModeTableau";
import { ModeDiagramme, preparerDiagrammesSource, useLecturesModesSource } from "./source/ModeDiagramme";
import { ModeSerie, preparerSeriesSource } from "./source/ModeSerie";
import { motifsModesNatifs, presentationNative, profilSource } from "./source/messages";
import type { EtatModeNatif } from "./source/modes-natifs";
import { modesPresentationSource } from "./source/modes-presentation";
import { cleCoucheRetenue, couchesRetenuesPourPresentation, type ReferenceCoucheRetenue } from "./source/presentation-retenues";
import { couchesEnContoursSeuls, couchesRetenuesRenduesCarte } from "./source/ModeCarte";
import { couchesRetenuesLisibles, croiserDroitsRetenues, ligneRetenue, MOTIFS_RETENUE, sourcesRetenues, versionsRetenues } from "./source/retenues-source";
import { ModeProfil, ReliefsEcartes, type LigneTracee } from "./source/ModeProfil";
import { motifSansRelief, useReliefsProfil } from "./source/reliefs-profil";
import { ModeTroisD } from "./source/ModeTroisD";
import { liensDesRetenues, surfacesSource } from "./source/surfaces-source";
import { useRetenuesSource } from "./source/use-retenues-source";
import "./source/source-panel.css";

const normaliser = (x: string) => x.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const lienHttps = (x: string | null) => { try { return x && new URL(x).protocol === "https:" ? x : null; } catch { return null; } };
const etatDroit = (e: string | undefined) => (e === "autorise" ? "autorisé" : e === "refuse" ? "refusé" : "non qualifié");

type VueSource = "registre" | "publie" | "fournisseurs" | "population";
/** Vue secondaire du bloc Qualification : section pliée, montée seulement quand elle est ouverte. */
function SectionVue({ vue, ouverte, basculer, titre, resume, children }: { vue: VueSource; ouverte: VueSource | "disponibilite"; basculer: (vue: VueSource) => void; titre: string; resume: ReactNode; children: ReactNode }) {
  return <details open={vue === ouverte} data-gd-source-vue={vue}>
    <SommairePliable titre={titre} resume={resume} attributs={{ onClick: (e) => { e.preventDefault(); basculer(vue); }, ...{ "data-gd-source-mode": vue } }} />
    {vue === ouverte && children}
  </details>;
}

type EtatDiagnostic = { etat: "chargement" } | { etat: "erreur" } | { etat: "pret"; d: DiagnosticSourceRecu };
type ModeAvecChoix = "tableau" | "diagramme" | "serie";

const cleReferenceCouche = ({ coucheId, versionId }: ReferenceCoucheRetenue) => cleCoucheRetenue(coucheId, versionId);
const cleCouche = ({ id, version }: CoucheRecue) => cleCoucheRetenue(id, version.id);
const refusCatalogue = (erreur: unknown) => erreur instanceof ErreurGeoData && [403, 404, 410].includes(erreur.statut);

function couplesInaccessibles(references: readonly ReferenceCoucheRetenue[], couches: readonly CoucheRecue[]) {
  const accessibles = new Set(couchesRetenuesPourPresentation(references, couches, "tableau").map(cleCouche));
  return references.map(cleReferenceCouche).filter((cle) => !accessibles.has(cle));
}

/** Présentation des retenues sur le canevas hôte (mode Carte) : références et couches relues, ou rien. */
export interface PresentationCarteSource {
  readonly retenues: readonly ReferenceCoucheRetenue[];
  readonly couches: readonly CoucheRecue[];
}

export function SourcePanel({ zoneEtude, contexte, couches, erreurCatalogue, territoire, zone, onEmprises, onRechargerCatalogue, onCentrer, carteDisponible = false, couchesNatives = [], onPresentationCarte, onLigneProfil, reglerFournisseurs = false }: {
  zoneEtude?: ZoneRecue | null;
  contexte?: ReactNode;
  couches: CoucheRecue[] | null; erreurCatalogue: string | null; territoire: string | null;
  /** Territoire de la matrice de disponibilité (SU-4) : pays courant, unité choisie s'il y en a une. */
  zone: ZoneDisponibilite | null; onEmprises: (emprises: readonly unknown[] | null) => void;
  onRechargerCatalogue: () => void; onCentrer: (c: CoucheRecue) => void;
  /** Le canevas hôte peut afficher des couches (moteur prêt). */
  carteDisponible?: boolean;
  /** Couches de la composition native du canevas : une version retenue que la carte ne rendrait pas grise le mode Carte. */
  couchesNatives?: readonly Pick<CoucheComposee, "coucheId" | "versionId" | "visible">[];
  onPresentationCarte?: (p: PresentationCarteSource | null) => void;
  /** Le compte peut régler les fournisseurs de son espace (capacité « regler-fournisseurs »). */
  reglerFournisseurs?: boolean;
  /** Ligne du profil ouvert, montrée sur la carte de Source. */
  onLigneProfil?: (ligne: LigneTracee | null) => void;
}) {
  // Bloc 3 : sélection versionnée lue et écrite par l'API, réévaluée à chaque lecture.
  const selection = useRetenuesSource();
  const listeRetenues = useMemo(() => selection.lecture.etat === "pret" ? selection.lecture.retenues : [], [selection.lecture]);
  const selectionPrete = selection.lecture.etat === "pret" && !selection.ecriture && !selection.relectureEnCours;
  const refsCouches = useMemo(() => couchesRetenuesLisibles(listeRetenues), [listeRetenues]);
  const versionsRet = useMemo(() => versionsRetenues(listeRetenues), [listeRetenues]);
  const versionsRetenuesCourantes = useRef<ReadonlySet<string> | null>(null);
  useLayoutEffect(() => {
    versionsRetenuesCourantes.current = versionsRet;
    return () => { versionsRetenuesCourantes.current = null; };
  }, [versionsRet]);
  // Un retrait constaté reste valable tant que le panneau est ouvert, même si une réponse concurrente revient plus tard.
  const [couplesRetires, setCouplesRetires] = useState<ReadonlySet<string>>(() => new Set());
  const invaliderCouples = useCallback((cles: readonly string[]) => {
    const courantes = versionsRetenuesCourantes.current;
    if (!courantes) return;
    const retenues = cles.filter((cle) => courantes.has(cle));
    if (retenues.length === 0) return;
    setCouplesRetires((precedents) => retenues.some((cle) => !precedents.has(cle)) ? new Set([...precedents, ...retenues]) : precedents);
  }, []);
  const signalerRetraitCouche = useCallback((reference: ReferenceCoucheRetenue) => {
    invaliderCouples([cleReferenceCouche(reference)]);
  }, [invaliderCouples]);
  useEffect(() => {
    invaliderCouples(listeRetenues.flatMap(({ reference, motif }) => reference.type === "couche" &&
      (motif === "version_retiree" || motif === "consultation_refusee" || motif === "reference_introuvable")
      ? [cleReferenceCouche(reference)] : []));
  }, [listeRetenues, invaliderCouples]);
  const lignesRetenues = listeRetenues.map((retenue) => {
    const ligne = ligneRetenue(retenue);
    if (retenue.reference.type !== "couche" || !couplesRetires.has(cleReferenceCouche(retenue.reference)) ||
      (ligne.etat !== "consultable" && ligne.etat !== "obsolete")) return ligne;
    return { ...ligne, etat: "indisponible" as const, motif: MOTIFS_RETENUE.reference_introuvable, ficheAccessible: false, droits: null };
  });
  const sourcesRet = useMemo(() => sourcesRetenues(listeRetenues), [listeRetenues]);
  // Relecture rattachée à la révision de la sélection : une nouvelle révision invalide aussitôt la projection, et les
  // droits courants de la sélection sont croisés avec la version relue (refus prioritaire).
  const revisionSelection = selection.lecture.etat === "pret" ? selection.lecture.revision : null;
  const [relues, setRelues] = useState<{ revision: number | null; couches: CoucheRecue[] }>({ revision: null, couches: [] });
  const couchesRetenuesRelues = useMemo(() => relues.revision !== null && relues.revision === revisionSelection
    ? croiserDroitsRetenues(relues.couches.filter((c) => !couplesRetires.has(cleCouche(c))), listeRetenues)
    : [], [relues, revisionSelection, listeRetenues, couplesRetires]);
  // Échec de relecture d'une version retenue : signalé, avec une relecture (jamais confondu avec « aucune présentation »).
  const [relectureEchouee, setRelectureEchouee] = useState(false);
  const [relectureRetenues, relireRetenues] = useState(0);
  const cleVersionsRetenues = JSON.stringify(refsCouches);
  useEffect(() => {
    let vivant = true;
    const aRelire = refsCouches.filter((r) => !couplesRetires.has(cleReferenceCouche(r)));
    const versions = [...new Set(aRelire.map((r) => r.versionId))];
    setRelectureEchouee(false);
    const revision = revisionSelection;
    setRelues({ revision: null, couches: [] });
    if (!versions.length) { setRelues({ revision, couches: [] }); return; }
    let echec = false;
    // Chaque version retenue est relue explicitement, dans la portée du compte (jamais la plus récente à sa place).
    Promise.all(versions.map(async (version) => {
      const references = aRelire.filter((r) => r.versionId === version);
      try {
        const { couches } = await api.catalogue("", version);
        if (vivant) invaliderCouples(couplesInaccessibles(references, couches));
        return couches;
      } catch (erreur) {
        if (refusCatalogue(erreur)) {
          if (vivant) invaliderCouples(references.map(cleReferenceCouche));
        } else echec = true;
        return [];
      }
    }))
      .then((lots) => {
        if (!vivant) return;
        const voulues = new Set(aRelire.map(cleReferenceCouche));
        setRelues({ revision, couches: lots.flat().filter((c) => voulues.has(cleCouche(c))) });
        setRelectureEchouee(echec);
      });
    return () => { vivant = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- la clé sérialise les références. Un retrait filtre déjà la présentation, sans redéclencher le catalogue.
  }, [cleVersionsRetenues, revisionSelection, relectureRetenues, invaliderCouples]);
  // Bloc 4 : un seul mode actif, et seulement s'il reste disponible pour les retenues relues.
  // Sélection mixte : les retenues que la carte ne rendra pas sont signalées, jamais omises en silence.
  const omisesCarte = refsCouches.length - couchesRetenuesRenduesCarte(couchesNatives ?? [], refsCouches, couchesRetenuesRelues).length;
  const enContours = couchesEnContoursSeuls(couchesNatives ?? [], refsCouches, couchesRetenuesRelues).length;
  const liens = useMemo(() => liensDesRetenues(listeRetenues), [listeRetenues]);
  const modesExistants = modesPresentationSource(refsCouches, couchesRetenuesRelues, carteDisponible, couchesNatives, {
    etatSelection: selection.relectureEnCours ? "chargement" : selection.lecture.etat,
    revisionSelection,
    revisionRelue: relues.revision,
    ecriture: selection.ecriture,
    echecCatalogue: relectureEchouee,
  }, liens);
  const couchesConsultables = useMemo(() => couchesRetenuesPourPresentation(refsCouches, couchesRetenuesRelues, "tableau"),
    [refsCouches, couchesRetenuesRelues]);
  const surfaces = useMemo(() => surfacesSource(couchesConsultables, liens), [couchesConsultables, liens]);
  const lecturesNatives = useLecturesModesSource(couchesConsultables, zone?.code ?? null, zone?.rang ?? null, zone?.pays ?? null, signalerRetraitCouche);
  const diagrammes = preparerDiagrammesSource(lecturesNatives.lectures);
  // Une retenue devenue indisponible bloque la série entière, sans déclencher de lecture supplémentaire.
  const refsSerie = listeRetenues.flatMap(({ reference }) => reference.type === "couche" ? [reference] : []);
  const series = preparerSeriesSource(refsSerie, couchesConsultables, lecturesNatives.lectures, zone?.code ?? null);
  const presenterMode = (etat: EtatModeNatif, aide: string, exigeToutesLesLectures = false): EtatModePresentationSource => {
    if (couchesConsultables.length === 0) return { disponible: false, motif: motifsModesNatifs["aucune-retenue-consultable"] };
    if (lecturesNatives.chargement) return { disponible: false, motif: presentationNative.chargement };
    if (lecturesNatives.territoireNonConfirme) return { disponible: false, motif: presentationNative.territoireNonConfirme };
    if ((exigeToutesLesLectures && relectureEchouee) || (lecturesNatives.erreur && (exigeToutesLesLectures || !etat.disponible))) {
      return { disponible: false, motif: presentationNative.erreur };
    }
    return etat.disponible ? { disponible: true, aide } : { disponible: false, motif: motifsModesNatifs[etat.motif] };
  };
  const profil = useReliefsProfil(surfaces, zoneEtude ?? null);
  const etatProfil: EtatModePresentationSource = profil.lecture.etat === "chargement" ? { disponible: false, motif: profilSource.chargement }
    : profil.lecture.etat === "erreur" ? { disponible: false, motif: profilSource.erreurReliefs }
    : profil.lecture.reliefs.admis.length ? { disponible: true, aide: profilSource.aide }
    : { disponible: false, motif: motifSansRelief(profil.lecture.reliefs, !!zoneEtude) };
  const modesPresentation = {
    ...modesExistants,
    diagramme: presenterMode(diagrammes.etat, presentationNative.comparer),
    serie: presenterMode(series.etat, presentationNative.lirePeriodes, true),
    // Relief relié à une donnée retenue (SRC-166) ou relief publié qui couvre la zone d'étude (C05-220).
    profil: etatProfil,
  };
  const [modeChoisi, choisirMode] = useState<ModePresentationSource | null>(null);
  const territoireChoix = JSON.stringify(zone ? [zone.pays, zone.rang, zone.code] : [territoire]);
  const couplesChoix = selection.lecture.etat === "pret" ? JSON.stringify([...versionsRet].sort()) : null;
  const [choixPresentation, setChoixPresentation] = useState<{
    territoire: string;
    couples: string | null;
    choix: Partial<Record<ModeAvecChoix, string | null>>;
  }>({ territoire: territoireChoix, couples: couplesChoix, choix: {} });
  // Une relecture ne change pas les choix. Un autre territoire ou ensemble de couples les réinitialise.
  const contexteChoixStable = choixPresentation.territoire === territoireChoix &&
    (couplesChoix === null || choixPresentation.couples === couplesChoix);
  const choixCourants = contexteChoixStable ? choixPresentation.choix : null;
  if (!contexteChoixStable) {
    setChoixPresentation({ territoire: territoireChoix, couples: couplesChoix, choix: {} });
  }
  const choisirDansMode = (mode: ModeAvecChoix, cle: string | null) => {
    setChoixPresentation((precedent) => ({
      ...precedent,
      choix: { ...precedent.choix, [mode]: cle },
    }));
  };
  const modeActif = modeChoisi && modesPresentation[modeChoisi].disponible ? modeChoisi : null;
  const presentationCarte = useMemo(() => modeActif === "carte" ? { retenues: refsCouches, couches: couchesRetenuesRelues } : null,
    [modeActif, refsCouches, couchesRetenuesRelues]);
  useEffect(() => { onPresentationCarte?.(presentationCarte); }, [presentationCarte, onPresentationCarte]);
  // En quittant Source, les couches projetées quittent la composition de rendu.
  useEffect(() => () => onPresentationCarte?.(null), [onPresentationCarte]);
  const [registre, setRegistre] = useState<RegistreSourcesRecu | null>(null);
  const [etat, setEtat] = useState<"chargement" | "pret" | "erreur">("chargement");
  const [reessai, setReessai] = useState(0);
  const [mode, setMode] = useState<VueSource | "disponibilite">("disponibilite");
  const [guideOuvert, setGuideOuvert] = useState(false);
  const boutonGuide = useRef<HTMLButtonElement>(null);
  const fermetureGuide = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (guideOuvert) fermetureGuide.current?.focus();
  }, [guideOuvert]);
  function fermerGuide() {
    setGuideOuvert(false);
    boutonGuide.current?.focus({ preventScroll: true });
  }
  useEffect(() => { if (mode === "publie") onRechargerCatalogue(); }, [mode, onRechargerCatalogue]);
  const lecture = useDisponibilite(zone);
  const matrice = lecture.etat.etat === "pret" ? lecture.etat.r.matrice : null;
  const couverture = matrice
    ? (matrice.totaux.publie + matrice.totaux.verifie > 0 ? "Présente" : lecture.etat.etat === "pret" && lecture.etat.r.correspondances ? "Aucune couverture vérifiée" : "Inconnue")
    : lecture.etat.etat === "erreur" ? "Erreur de chargement" : lecture.etat.etat === "chargement" ? "Chargement…" : "Inconnue";
  const [qPublie, setQPublie] = useState("");
  const [publication, setPublication] = useState<string | null>(null);
  const [detailPublication, setDetailPublication] = useState<{ version: string; couches: CoucheRecue[] | null } | null>(null);
  const ciblePublication = mode === "publie" ? publication : null;
  useEffect(() => {
    if (!ciblePublication) return;
    let actif = true;
    const references = refsCouches.filter((r) => r.versionId === ciblePublication);
    setDetailPublication(null);
    api.catalogue("", ciblePublication).then(({ couches }) => {
      // Le retrait suit le couple encore retenu. Seule la mise à jour de la fiche dépend de son activité.
      invaliderCouples(couplesInaccessibles(references, couches));
      if (actif) setDetailPublication({ version: ciblePublication, couches: couches.filter((c) => c.version.id === ciblePublication) });
    }).catch((erreur) => {
      const retiree = refusCatalogue(erreur);
      if (retiree) invaliderCouples(references.map(cleReferenceCouche));
      if (actif) setDetailPublication({ version: ciblePublication, couches: retiree ? [] : null });
    });
    return () => { actif = false; };
  }, [ciblePublication, reessai, refsCouches, invaliderCouples]);
  const detail = detailPublication?.version === ciblePublication ? detailPublication : null;
  const couchesFiche = detail?.couches?.filter((c) => !couplesRetires.has(cleCouche(c)));
  const [source, setSource] = useState<string | null>(null);
  const [famillePubliee, setFamillePubliee] = useState("");
  const [q, setQ] = useState(""), [texte, setTexte] = useState("");
  const [domaine, setDomaine] = useState(""), [famille, setFamille] = useState(""), [sous, setSous] = useState(""), [preuve, setPreuve] = useState("");
  const [tentativeProjections, setTentativeProjections] = useState(0);
  const [projectionsRecues, setProjections] = useState<ProjectionsSourceRecues | "erreur" | null>(null);
  useEffect(() => {
    let vivant = true;
    setProjections(null);
    api.projectionsSource().then((r) => { if (vivant) setProjections(r); })
      .catch(() => { if (vivant) setProjections("erreur"); });
    return () => { vivant = false; };
  }, [reessai, tentativeProjections]);
  const projectionsLues = projectionsRecues && projectionsRecues !== "erreur" &&
    projectionsRecues.regroupements?.registreRevision === registre?.empreinte ? projectionsRecues : null;
  const cibleRegistre = mode === "registre" ? source : null;
  const [referencesCible, setReferencesCible] = useState<{ id: string; source: RegistreSourcesRecu["sources"][number] | null; empreinte: string | null; erreur: boolean } | null>(null);
  useEffect(() => {
    if (!cibleRegistre) return;
    let vivant = true;
    setReferencesCible(null);
    api.registreSources().then(({ registre }) => {
      if (vivant) setReferencesCible({ id: cibleRegistre, erreur: false, empreinte: registre?.empreinte ?? null, source: registre?.sources.find((s) => s.id === cibleRegistre) ?? null });
    }).catch(() => { if (vivant) setReferencesCible({ id: cibleRegistre, erreur: true, empreinte: null, source: null }); });
    return () => { vivant = false; };
  }, [cibleRegistre, reessai]);
  const referenceCible = referencesCible?.id === cibleRegistre ? referencesCible : null;
  const [regroupement, setRegroupement] = useState<"domaine" | "famille" | "nature">("domaine");
  const [nature, setNature] = useState("");
  const [diagnostics, setDiagnostics] = useState<Record<string, EtatDiagnostic>>({});
  // Axes croisés (bloc 1). Le registre natif, non filtré, porte l'empreinte comparée à la génération des regroupements ;
  // la liste filtrée par le serveur reste celle du bloc 2.
  const [filtresAxes, modifierAxes] = useState<FiltresAxesSource>(FILTRES_AXES_VIDES);
  const [registreNatif, setRegistreNatif] = useState<RegistreSourcesRecu | null | "erreur">(null);
  useEffect(() => {
    let vivant = true;
    setRegistreNatif(null);
    api.registreSources().then((r) => { if (vivant) setRegistreNatif(r.registre); })
      .catch(() => { if (vivant) setRegistreNatif("erreur"); });
    return () => { vivant = false; };
  }, [reessai]);
  const natif = registreNatif && registreNatif !== "erreur" ? registreNatif : null;
  const instantane = useInstantaneSource(filtresAxes, reessai);
  const registreDivergent = instantane.etat === "pret" && !!natif && instantane.generation.registreRevision !== natif.empreinte;
  const courant = instantane.etat === "pret" && !registreDivergent ? instantane : null;
  const axesLus = courant?.axes ?? (instantane.etat === "chargement" ? instantane.axes : undefined);
  const modeNatif = registreDivergent || instantane.etat === "non-charge" || instantane.etat === "erreur" || instantane.etat === "revisions-divergentes";
  // Révisions croisées : le registre filtré (bloc 2) n'est joint aux choix des axes que s'il porte l'empreinte du
  // registre natif ; les projections doivent aussi venir de la génération de la sélection lue.
  const registreDecale = etat === "pret" && !!registre && !!natif && registre.empreinte !== natif.empreinte;
  const projections = projectionsLues && !registreDecale && (!courant || !projectionsLues.regroupements?.revision ||
    projectionsLues.regroupements.revision === courant.generation.revision) ? projectionsLues : null;
  const axesActifs = !!(filtresAxes.familles.length || filtresAxes.natures.length || filtresAxes.fournisseurs.length);
  const correspondances = useMemo(() => new Map((courant?.selection.references ?? []).map((ref) => [ref.id, ref])), [courant]);
  const retenuParAxes = (s: RegistreSourcesRecu["sources"][number]) => {
    if (!axesActifs) return true;
    if (courant) return correspondances.has(s.id);
    if (!modeNatif || filtresAxes.natures.length) return false;
    if (filtresAxes.familles.length && !s.taxonomie.some((code) => filtresAxes.familles.some((f) => code === f || code.startsWith(f + ".") || (f.length === 1 && code.startsWith(f))))) return false;
    return !filtresAxes.fournisseurs.length || filtresAxes.fournisseurs.includes(s.producteur);
  };
  const recharger = () => setReessai((n) => n + 1);

  // Recherche envoyée au serveur après une courte pause de saisie.
  useEffect(() => { const t = setTimeout(() => setTexte(q.trim().slice(0, 120)), 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => {
    let vivant = true;
    setEtat("chargement");
    api.registreSources({ domaine, famille, sousFamille: sous, niveauPreuve: preuve, texte })
      .then((r) => { if (vivant) { setRegistre(r.registre); setEtat("pret"); } })
      .catch(() => { if (vivant) setEtat("erreur"); });
    return () => { vivant = false; };
  }, [reessai, domaine, famille, sous, preuve, texte]);

  // Un diagnostic n'est rattaché qu'à la révision du registre et à l'essai qui l'ont produit.
  const cleDiagnostic = (id: string) => [reessai, natif?.empreinte ?? "", id].join(":");
  const verifier = (id: string) => {
    const cle = cleDiagnostic(id);
    setDiagnostics((d) => ({ ...d, [cle]: { etat: "chargement" } }));
    api.diagnosticSource(id)
      .then((r) => setDiagnostics((d) => ({ ...d, [cle]: { etat: "pret", d: r } })))
      .catch(() => setDiagnostics((d) => ({ ...d, [cle]: { etat: "erreur" } })));
  };

  const preuves = new Map((registre?.niveauxPreuve ?? []).map((n) => [n.code, n.libelle]));
  const familles = (registre?.familles ?? []).filter((f) => !domaine || f.domaine === domaine);
  const codesFamilles = new Set(familles.map((f) => f.code));
  const sousFamilles = (registre?.sousFamilles ?? []).filter((s) => codesFamilles.has(s.famille) && (!famille || s.famille === famille));
  const codesCatalogue = useMemo(() => [...new Set(couches?.flatMap((c) => c.familles ?? []))].sort(), [couches]);
  // Axes croisés : restriction obligatoire, distincte de l'ensemble issu de la recherche (que la recherche de
  // taxonomie peut élargir dans Disponibilité).
  const restrictionAxes = useMemo(() => axesActifs ? new Set((natif?.sources ?? []).filter(retenuParAxes).map((s) => s.id)) : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- retenuParAxes dépend des valeurs listées.
    [natif, axesActifs, courant, modeNatif, filtresAxes]);
  const sourcesFiltrees = useMemo(() => {
    if (registreDecale) return new Set<string>();
    if (restrictionAxes) return new Set([...restrictionAxes]
      .filter((id) => !(preuve || texte) || etat !== "pret" || registre?.sources.some((r) => r.id === id)));
    return (preuve || texte) && etat === "pret" ? new Set(registre?.sources.map((s) => s.id) ?? []) : null;
  }, [preuve, texte, etat, registre, restrictionAxes, registreDecale]);
  // Choix des axes : taxonomie et libellés producteurs du registre natif, natures de la génération courante.
  const choixFamilles: ChoixAxe[] = (natif?.domaines ?? []).flatMap((d) => [
    { code: d.code, libelle: d.code + " — " + d.nom, pastille: d.code + " " + d.nom, externe: true, profondeur: 0 },
    ...(natif?.familles ?? []).filter((f) => f.domaine === d.code).flatMap((f) => {
      const enfants = (natif?.sousFamilles ?? []).filter((x) => x.famille === f.code);
      return [
        { code: f.code, libelle: f.code + " — " + f.nom, pastille: f.code + " " + f.nom, externe: true, profondeur: 1, detail: <>{enfants.length} <span>{enfants.length === 1 ? "sous-famille" : "sous-familles"}</span></> },
        ...enfants.map((x) => ({ code: x.code, libelle: x.code + " — " + x.nom, pastille: x.code + " " + x.nom, externe: true, profondeur: 2 })),
      ];
    }),
  ]);
  // Domaines métier de la génération lue ; un domaine choisi vaut ses sous-familles rattachées.
  const domainesMetier = axesLus?.metier.regroupements ? axesLus.metier.domaines : [];
  const choixMetier: ChoixAxe[] = domainesMetier.map((d) => ({ code: d.code, libelle: d.nom + " (" + d.code + ")", pastille: d.nom, externe: true,
    detail: <>{d.rattachements.length} <span>{d.rattachements.length === 1 ? "sous-famille" : "sous-familles"}</span></> }));
  const famillesDepliees = filtresAxes.familles.flatMap((code) => domainesMetier.find((d) => d.code === code)?.rattachements.map((r) => r.sousFamille) ?? [code]);
  const choixNatures: ChoixAxe[] = axesLus?.natures.regroupements ? axesLus.natures.natures.map((n) => ({
    code: n.code ?? "inconnue", libelle: n.libelle ?? "Nature inconnue",
    pastille: n.code && n.libelle ? n.code + " " + n.libelle : undefined,
    detail: <>{n.references} <span>références, dont</span> {n.principales} <span>au premier rang</span></>,
    externe: !!n.libelle,
  })) : [];
  const choixFournisseurs: ChoixAxe[] = [...new Set((natif?.sources ?? []).map((x) => x.producteur))]
    .sort((a, b) => a.localeCompare(b, "fr")).map((libelle) => ({ code: libelle, libelle, externe: true }));
  const compteurs = courant?.selection.compteurs;
  // Les résultats Données restent montés pendant la consultation d’une fiche liée.
  const boutonOrigine = useRef<HTMLElement | null>(null);
  const zoneDonnees = useRef<HTMLDivElement>(null);
  const boutonRetour = useRef<HTMLButtonElement>(null);
  const focusDemande = useRef<"fiche" | "resultat" | null>(null);
  useLayoutEffect(() => {
    if (focusDemande.current === "fiche") boutonRetour.current?.focus();
    if (focusDemande.current === "resultat") {
      const cible = boutonOrigine.current;
      (cible?.isConnected && cible.getClientRects().length ? cible : zoneDonnees.current)?.focus();
      boutonOrigine.current = null;
    }
    focusDemande.current = null;
  }, [mode]);
  const revenirAuxResultats = () => {
    setSource(null);
    setPublication(null);
    focusDemande.current = "resultat";
    setMode("disponibilite");
  };
  // Une seule vue ouverte à la fois ; la refermer rend toutes les données (la sous-famille ne se règle que dans le registre).
  const basculerVue = (vue: VueSource) => {
    setSource(null); setPublication(null); setSous("");
    setMode(vue === mode ? "disponibilite" : vue);
  };
  const ouvrir = (type: "registre" | "publication", id: string) => {
    const actif = document.activeElement;
    boutonOrigine.current = actif instanceof HTMLButtonElement && actif.closest("[data-gd-dispo-fiche]") ? actif : null;
    focusDemande.current = "fiche";
    if (type === "publication") {
      setSource(null);
      setPublication(id);
      setMode("publie");
    } else {
      setPublication(null);
      setSource(id);
      setMode("registre");
    }
  };
  const recherchePublication = normaliser(qPublie.trim());
  const couchesFiltrees = publication ? couchesFiche ?? [] : (couches ?? []).filter((c) => {
    if (couplesRetires.has(cleCouche(c))) return false;
    const texte = [c.titre, c.version.source.producteur, c.version.source.titre].join(" ");
    const familleConforme = famillePubliee === "sans-rattachement"
      ? c.familles?.length === 0 : !famillePubliee || c.familles?.includes(famillePubliee);
    return familleConforme && normaliser(texte).includes(recherchePublication);
  });
  const filtresActifs = !!(domaine || famille || sous || preuve || texte || axesActifs);
  const sourcesRegistre = registreDecale ? [] : (registre?.sources ?? []).filter(retenuParAxes);
  if (axesActifs && courant && filtresAxes.natures.length) {
    const rangs = new Map(sourcesRegistre.map(({ id }) => [id, rangNatureSelectionnee(correspondances.get(id)?.natures ?? [], filtresAxes.natures)]));
    sourcesRegistre.sort((a, b) => (rangs.get(a.id) ?? 0) - (rangs.get(b.id) ?? 0)); // Égalité : ordre natif conservé.
  }
  const attenteAxes = axesActifs && !courant && !modeNatif;

  return <aside className="gd-source-panel" aria-label="Source" data-gd-source-panel onKeyDownCapture={(e) => {
    if (guideOuvert && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fermerGuide(); }
  }}>
    <div className="gd-source-guide-entete">
      <h2>Source</h2>
      <button type="button" ref={boutonGuide} aria-haspopup="dialog" aria-expanded={guideOuvert}
        onClick={() => guideOuvert ? fermerGuide() : setGuideOuvert(true)}>Guide utilisateur</button>
    </div>
    {contexte}
    <dl className="gd-source-synthese">
      <div><dt>Territoire</dt><dd translate={territoire ? "no" : undefined}>{territoire ?? "Aucun territoire sélectionné"}</dd></div>
      <div><dt>Source</dt><dd>{etat === "erreur" ? "Erreur de chargement" : etat === "chargement" ? "Chargement…" : registre?.total ?? "Inconnue"}</dd></div>
      <div><dt>Couverture vérifiée</dt><dd>{couverture}</dd></div>
    </dl>
    <section className="gd-source-bloc" aria-labelledby="gd-source-bloc-1" data-gd-source-bloc="source">
      <h3 id="gd-source-bloc-1" className="gd-source-bloc-titre"><span>1 · Source — sélection croisée</span><span>OU dans un axe, ET entre les axes</span></h3>
      <BlocSource choix={{ familles: choixFamilles, natures: choixNatures, fournisseurs: choixFournisseurs }} domainesMetier={choixMetier}
        filtres={filtresAxes} modifier={modifierAxes} pret={!!axesLus?.natures.regroupements}
        lecturesFamilles={<>
        {courant?.axes.metier.regroupements && courant.axes.metier.domaines.length > 0 && <details>
          <SommaireSimple>Rattachements métier</SommaireSimple>
          <ul>{courant.axes.metier.domaines.map((d) => <li key={d.code}>
            <span translate="no">{d.code} — {d.nom}</span>
            <ul>{d.rattachements.map((r) => <li key={[r.sousFamille, r.famille, r.regle].join(":")} translate="no">{r.sousFamille} · {r.famille} · {r.regle} · {r.etat}</li>)}</ul>
          </li>)}</ul>
        </details>}
        {courant?.axes.referentiels.regroupements && courant.axes.referentiels.referentiels.length > 0 && <details>
          <SommaireSimple>Référentiels logiques</SommaireSimple>
          <ul>{courant.axes.referentiels.referentiels.map((ref) => <li key={ref.referentiel}>
            <span translate="no">{ref.nom} · {ref.sousFamilles.join(", ")}</span>
            <ul>{ref.pistes.map((piste) => <li key={piste.sourceId + ":" + piste.rang} translate="no">{piste.rang} · {piste.libelle}</li>)}</ul>
          </li>)}</ul>
        </details>}
        </>} />
      {instantane.etat === "chargement" && <p role="status">Chargement de la sélection…</p>}
      {instantane.etat === "non-charge" && <p role="status">Regroupements non chargés. Seul le registre natif est consultable.</p>}
      {(registreDivergent || instantane.etat === "revisions-divergentes") && <p role="alert">Les révisions de la sélection divergent. Le registre natif reste consultable. <button type="button" onClick={recharger}>Réessayer</button></p>}
      {instantane.etat === "erreur" && <p role="alert">Impossible de lire la sélection. <button type="button" onClick={recharger}>Réessayer</button></p>}
      {registreNatif === "erreur" && <p role="alert" data-gd-source-natif-erreur>Impossible de lire le registre natif. Les familles et les fournisseurs ne sont pas évalués. <button type="button" onClick={recharger}>Réessayer</button></p>}
      {registreDecale && <p role="alert" data-gd-source-registre-decale>Le registre a changé entre deux lectures. Aucun résultat n’est rapproché. <button type="button" onClick={recharger}>Relire</button></p>}
      {!courant && modeNatif && filtresAxes.natures.length > 0 && <p>Effacez le filtre de nature pour consulter le registre natif.</p>}
      {!courant && modeNatif && filtresAxes.familles.some((code) => /^M[0-9]{2}$/.test(code)) && <p>Retirez le filtre par domaine métier pour consulter le registre natif.</p>}
      {compteurs && <p role="status" className="gd-source-synthese-selection" data-gd-source-selection-compteurs>
        {compteurs.references} <span>{compteurs.references === 1 ? "référence" : "références"}</span> · {compteurs.libellesProducteursDeclares} <span>{compteurs.libellesProducteursDeclares === 1 ? "fournisseur" : "fournisseurs"}</span> · {compteurs.sousFamilles} <span>{compteurs.sousFamilles === 1 ? "sous-famille" : "sous-familles"}</span> — <span>résultats non qualifiés</span>
      </p>}
      {courant?.selection.motifs.includes("opposabilite_non_attestee") && <p>Opposabilité non attestée.</p>}
      {courant?.selection.metier.statut === null && <p>Matrice métier non disponible. La taxonomie du registre reste consultable.</p>}
    </section>
    <section className="gd-source-bloc" aria-labelledby="gd-source-bloc-2" data-gd-source-bloc="qualification">
    <h3 id="gd-source-bloc-2" className="gd-source-bloc-titre"><span>2 · Qualification des fournisseurs et des données</span></h3>
    <p>Le territoire déclaré ne prouve pas la couverture locale.</p>
    {guideOuvert && <div className="gd-source-guide-support"><GuideSource key={mode}
      contexte={mode} fermeture={fermetureGuide} onFermer={fermerGuide} /></div>}
    <div className="gd-source-filtres" data-gd-filtres-donnees>
      <label>Que cherchez-vous ?<input type="search" value={q} maxLength={120} onChange={(e) => setQ(e.target.value)} data-gd-source-recherche /></label>
      <div className="gd-source-regroupements" role="group" aria-label="Regrouper par">
        <span>Regrouper par</span>
        <button type="button" aria-pressed={regroupement === "domaine"} onClick={() => setRegroupement("domaine")}>Domaine et famille</button>
        <button type="button" aria-pressed={regroupement === "famille"} onClick={() => setRegroupement("famille")}>Famille de données</button>
        <button type="button" aria-pressed={regroupement === "nature"} onClick={() => setRegroupement("nature")}>Nature de la source</button>
      </div>
      {registre && <>
        <label>Domaine<select value={domaine} onChange={(e) => { setDomaine(e.target.value); setFamille(""); setSous(""); }} data-gd-source-domaine><option value="">Tous les domaines</option>{registre.domaines.map((d) => <option key={d.code} value={d.code} translate="no">{d.code} — {d.nom}</option>)}</select></label>
        <label>Famille<select value={famille} onChange={(e) => { setFamille(e.target.value); setSous(""); }}><option value="">Toutes les familles</option>{familles.map((f) => <option key={f.code} value={f.code} translate="no">{f.code} — {f.nom}</option>)}</select></label>

        <label>Nature<select value={nature} onChange={(e) => setNature(e.target.value)} disabled={!projections}>
          <option value="">Toutes les natures</option>
          {projections?.natures?.map((n) => <option key={n.code ?? "inconnue"} value={n.code ?? "inconnue"}>{n.libelle ?? "Nature inconnue"}</option>)}
        </select></label>
        <label>Preuve<select value={preuve} onChange={(e) => setPreuve(e.target.value)} data-gd-source-preuve><option value="">Toutes les preuves</option>{registre.niveauxPreuve.map((n) => <option key={n.code} value={n.code} translate="no">{n.code} — {n.libelle}</option>)}</select></label>
      </>}
    </div>
    <div data-gd-source-donnees tabIndex={-1} ref={zoneDonnees}>
      <QualificationSource
        key={JSON.stringify([registre?.empreinte, filtresAxes, domaine, famille, sous, preuve, texte, nature, zone, reessai])}
        etat={attenteAxes ? "chargement" : etat} registre={registre} natif={registreNatif}
        generation={courant?.generation} sources={sourcesRegistre} projections={projectionsLues} matrice={matrice} zone={zone}
        familles={famillesDepliees} domaine={domaine} famille={famille} sous={sous} nature={nature}
        sourcesRetenues={sourcesRet} onRetenirSource={selectionPrete ? (id) => selection.retenir({ type: "source", sourceId: id }) : undefined}
        onReessayer={recharger} onOuvrirPublication={(version) => {
          const origine = document.activeElement;
          ouvrir("publication", version);
          if (origine instanceof HTMLButtonElement) boutonOrigine.current = origine;
        }} />
      <Disponibilite lecture={lecture} onEmprises={onEmprises} visible
        domaine={domaine} famille={famille} sous="" sources={sourcesFiltrees} restriction={restrictionAxes} rechercheTaxonomie={preuve ? "" : texte} projections={projections}
        relancerProjections={() => setTentativeProjections((n) => n + 1)}
        erreurProjections={projectionsRecues === "erreur"} regroupement={regroupement} nature={nature} onOuvrir={ouvrir} />
    </div>
    <div className="gd-source-vues" role="group" aria-label="Autres vues de la qualification">
    <SectionVue vue="registre" ouverte={mode} basculer={basculerVue} titre="Registre des sources"
      resume={registre ? <>{registre.total} <span>{registre.total === 1 ? "Référence" : "Références"}</span></> : etat === "erreur" ? "Erreur de chargement" : "Non chargé"}>
      {registre && <div className="gd-source-filtres"><label>Sous-famille<select value={sous} onChange={(e) => setSous(e.target.value)}><option value="">Toutes les sous-familles</option>{sousFamilles.map((s) => <option key={s.code} value={s.code} translate="no">{s.code} — {s.nom}</option>)}</select></label></div>}
      {source && <button ref={boutonRetour} type="button" onClick={revenirAuxResultats}>Revenir aux résultats</button>}
      {source && !referenceCible && <p role="status">Chargement du registre…</p>}
      {source && referenceCible?.erreur && etat !== "erreur" && <div role="alert"><p>Impossible de lire le registre.</p><button type="button" onClick={() => setReessai((n) => n + 1)}>Réessayer</button></div>}
      {source && referenceCible && !referenceCible.erreur && !referenceCible.source && <p role="status">Référence indisponible.</p>}
      <p>Le registre n’active aucun connecteur.</p>
      {etat === "chargement" && <p role="status">Chargement du registre…</p>}
      {etat === "erreur" && <div role="alert"><p>Impossible de lire le registre.</p><button type="button" onClick={() => setReessai((n) => n + 1)}>Réessayer</button></div>}
      {etat === "pret" && !registre && <div className="gd-source-vide" data-gd-source-vide>
        <p><strong>Registre absent de la base</strong></p>
        <p>Le registre universel des sources n’est pas encore chargé en base. Il y arrive par la chaîne d’import ; l’interface n’en garde aucune copie.</p>
      </div>}
      {etat === "pret" && registre && <>
        {!source && attenteAxes && <p role="status">Chargement de la sélection…</p>}
        {!source && !attenteAxes && <p role="status" data-gd-source-compte><strong>{sourcesRegistre.length} / {registre.total}</strong> <span>{registre.total === 1 ? "Référence" : "Références"}</span></p>}
        {!source && !attenteAxes && !sourcesRegistre.length && <p>{filtresActifs ? "Aucune source ne correspond aux filtres." : "Aucune source dans le registre."}</p>}
        {(source ? referenceCible?.source ? [referenceCible.source] : [] : attenteAxes ? [] : sourcesRegistre).map((s) => {
          const diag = diagnostics[cleDiagnostic(s.id)];
          // Une fiche relue sur une autre révision du registre que la sélection ne reçoit pas ses enrichissements.
          const jointure = source ? enrichissementsFiche(referenceCible?.source ? referenceCible : null, natif, correspondances.get(s.id))
            : { decalee: false, enrichissement: correspondances.get(s.id) };
          const ref = jointure.enrichissement;
          return <details key={s.id} open={s.id === source || undefined} data-gd-source-id={s.id}><SommaireSimple><span translate="no">{s.producteur} — {s.jeu_ou_service}</span></SommaireSimple>
            <p>Source documentaire, sans autorisation d’exploitation.</p>
            {jointure.decalee && <div role="alert" data-gd-source-fiche-decalee><p>Le registre a changé depuis la sélection : natures et liens métier masqués.</p>
              <button type="button" onClick={recharger}>Relire</button></div>}
            <BoutonRetenir retenue={sourcesRet.has(s.id)} onRetenir={selectionPrete ? () => selection.retenir({ type: "source", sourceId: s.id }) : undefined} />
            <button type="button" onClick={() => verifier(s.id)} data-gd-source-diagnostic>Diagnostiquer les conditions d’acquisition</button>
            {diag?.etat === "chargement" && <p role="status">Diagnostic en cours…</p>}
            {diag?.etat === "erreur" && <p role="alert">Diagnostic indisponible.</p>}
            {diag?.etat === "pret" && <div role="status" className="gd-source-diagnostic" data-gd-source-diagnostic-resultat>
              <p><strong>Diagnostic d’acquisition</strong> — <span>aucune exécution</span></p>
              {diag.d.evaluations.map((e) => <div key={`${e.modalite}-${e.portee}`}>
                <p><strong>{estModalite(e.modalite) ? LIBELLES_MODALITES[e.modalite] : e.modalite}</strong> : <span>{e.admissible ? "admissible" : "bloquée"}</span></p>
                {!!e.motifs.length && <ul>{e.motifs.map((m) => <li key={m}>{libelleMotif(m as MotifBlocage, LIBELLES_USAGES)}</li>)}</ul>}
              </div>)}
              <p>Budget et durée de cache : évalués seulement avec un plan d’acquisition.</p>
            </div>}
            {!!ref?.natures.length && <div><strong>Natures documentaires</strong><ul>{ref.natures.map((n) =>
              <li key={String(n.code) + ":" + n.rang}><span translate="no">{n.code ?? "—"}</span> · {n.rang === 1 ? "Principale" : "Secondaire"} · <span translate="no">{n.provenance}</span></li>
            )}</ul></div>}
            {!!ref?.liensMetier.length && <div><strong>Liens métier</strong><ul>{ref.liensMetier.map((lien) =>
              <li key={[lien.sousFamille, lien.domaine, lien.regle].join(":")} translate="no">{lien.sousFamille} · {lien.domaine} · {lien.regle} · {lien.statut} · {lien.etat}</li>
            )}</ul></div>}
            <PlansAcquisition source={s.id} zone={zone} />
            <dl>
              <dt>Identifiant</dt><dd translate="no">{s.id}</dd>
              <dt>Niveau de preuve</dt><dd translate="no">{s.niveau_preuve} — {preuves.get(s.niveau_preuve) ?? s.niveau_preuve}</dd>
              <dt>Territoire déclaré</dt><dd translate="no">{s.territoire_declare}</dd>
              <dt>Preuve documentaire</dt><dd translate="no">{s.preuve}</dd>
              <dt>Accès documentaire</dt><dd translate="no">{s.acces}</dd>
              <dt>Formats</dt><dd translate="no">{s.formats}</dd>
              <dt>Licence indicative</dt><dd translate="no">{s.licence_indicative}</dd>
              <dt>Couverture effective</dt><dd translate="no">{s.couverture_effective}</dd>
              <dt>Vérification du connecteur</dt><dd translate="no">{s.verification_connecteur}</dd>
              <dt>Stockage effectif</dt><dd translate="no">{s.stockage_effectif}</dd>
              <dt>Politique candidate</dt><dd translate="no">{s.politique_candidate.join(", ")}</dd>
              <dt>Droits par usage</dt><dd><ul className="gd-droits">{USAGES.map((u) => <li key={u} data-droit={s.droits[u] ?? "inconnu"}>{LIBELLES_USAGES[u]} : {etatDroit(s.droits[u])}</li>)}</ul></dd>
              <dt>Limites</dt><dd translate="no">{s.limites}</dd>
              <dt>Sous-famille</dt><dd translate="no">{s.taxonomie.join(", ")}</dd>
            </dl>
            {lienHttps(s.url_documentaire) && <a href={lienHttps(s.url_documentaire)!} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Voir la documentation</a>}
          </details>;
        })}
      </>}
    </SectionVue>
    <SectionVue vue="publie" ouverte={mode} basculer={basculerVue} titre="Couches publiées"
      resume={erreurCatalogue ? "Catalogue indisponible" : couches ? <>{couches.length} <span>{couches.length === 1 ? "couche" : "couches"}</span></> : "Chargement du catalogue…"}>
      <div className="gd-source-filtres"><label>Rechercher une source<input type="search" value={qPublie} maxLength={120} onChange={(e) => setQPublie(e.target.value)} data-gd-source-recherche-publiees /></label></div>
      {publication && <button ref={boutonRetour} type="button" onClick={revenirAuxResultats}>Revenir aux résultats</button>}
      <label>Famille<select aria-label="Famille" value={famillePubliee} onChange={(e) => setFamillePubliee(e.target.value)}>
        <option value="">Toutes les familles</option>
        <option value="sans-rattachement">Sans rattachement</option>
        {codesCatalogue.map((code) => {
          const famille = registre?.familles.find((f) => f.code === code);
          return <option key={code} value={code} translate="no">{famille ? `${code} — ${famille.nom}` : code}</option>;
        })}
      </select></label>
      {erreurCatalogue && <div role="alert"><p>Catalogue indisponible</p><p>{erreurCatalogue}</p><button type="button" onClick={onRechargerCatalogue}>Réessayer</button></div>}
      {!publication && !erreurCatalogue && !couches && <p>Chargement du catalogue…</p>}
      {!publication && !erreurCatalogue && couches && !couches.length && <p>Aucune couche publiée accessible.</p>}
      {!publication && !erreurCatalogue && couches?.length && !couchesFiltrees.length ? <p>Aucune couche publiée ne correspond aux filtres.</p> : null}
      {!erreurCatalogue && publication && !detail && <p>Chargement du catalogue…</p>}
      {!erreurCatalogue && publication && detail?.couches === null && <div role="alert"><p>Catalogue indisponible</p><button type="button" onClick={() => setReessai((n) => n + 1)}>Réessayer</button></div>}
      {!erreurCatalogue && publication && couchesFiche?.length === 0 &&
        <p role="status">Version publiée retirée ou inaccessible.</p>}
      {!erreurCatalogue && couchesFiltrees.map((c) => <details key={c.id} data-gd-couche-publiee={c.id} open={c.version.id === publication || undefined}>
        <SommaireSimple><span translate="no">{c.titre}</span></SommaireSimple>
        <dl>
          <dt>Producteur</dt><dd translate="no">{c.version.source.producteur}</dd>
          <dt>Version de données</dt><dd translate="no">{c.version.libelle}</dd>
          <dt>Identifiant de version</dt><dd translate="no">{c.version.id}</dd>
          <dt>Source</dt><dd translate="no">{c.version.source.titre} ({c.version.source.id})</dd>
          <dt>Attribution</dt><dd translate="no">{c.version.attribution}</dd>
          <dt>Licence</dt><dd translate="no">{c.version.licence}</dd>
          <dt>Territoire déclaré</dt><dd translate="no">{c.version.source.couverture}</dd>
          <dt>Identifiant de couche</dt><dd translate="no">{c.id}</dd>
          <dt>Famille</dt><dd>{c.familles?.length ? <span translate="no">{c.familles.join(", ")}</span> : c.familles ? "Sans rattachement" : "Inconnue"}</dd>
          <dt>Emprise de la version</dt><dd>{c.emprise ? "Disponible" : "Inconnue"}</dd>
          <dt>Droits par usage</dt><dd><ul className="gd-droits">{USAGES.map((u) =>
            <li key={u} data-droit={c.version.droits[u]}>{LIBELLES_USAGES[u]} : {etatDroit(c.version.droits[u])}</li>
          )}</ul></dd>
        </dl>
        <button type="button" disabled={!c.emprise} onClick={() => onCentrer(c)}>Centrer sur l’emprise</button>
        <BoutonRetenir retenue={versionsRet.has(JSON.stringify([c.id, c.version.id]))}
          onRetenir={selectionPrete ? () => selection.retenir({ type: "couche", coucheId: c.id, versionId: c.version.id }) : undefined} />
      </details>)}
    </SectionVue>
    <SectionVue vue="fournisseurs" ouverte={mode} basculer={basculerVue} titre={reglerFournisseurs ? "Réglages des fournisseurs" : "Fournisseurs"}
      resume={reglerFournisseurs ? "Activer un fournisseur et ses types de données" : "Liste en lecture seule"}>
      <FournisseursSource key={JSON.stringify(zone)} pays={zone?.pays ?? null} code={zone?.code ?? null} rang={zone?.rang ?? null} />
    </SectionVue>
    <SectionVue vue="population" ouverte={mode} basculer={basculerVue} titre="Population" resume="Recensement, estimations et leurs sources">
      <PopulationSource />
    </SectionVue>
    </div>
    </section>
    <div className="gd-source-bloc" data-gd-source-bloc="retenues">
      {selection.lecture.etat === "chargement" && <p role="status">Chargement des données retenues…</p>}
      {selection.lecture.etat === "erreur" && <div role="alert"><p>Impossible de lire les données retenues.</p>
        <button type="button" onClick={selection.relire}>Réessayer</button></div>}
      {selection.lecture.etat === "pret" && <BlocRetenues retenues={lignesRetenues} occupe={!selectionPrete}
        onRetirer={selection.retirer} onRetrouverFiche={(cle) => {
          const r = listeRetenues.find((x) => x.cle === cle)?.reference;
          if (r?.type === "source") ouvrir("registre", r.sourceId);
          else if (r?.type === "couche") ouvrir("publication", r.versionId);
        }} />}
      {selection.avis === "conflit" && selection.relectureEnCours && <p role="status" data-gd-source-retenues-relecture-en-cours>La sélection a changé ailleurs. Relecture en cours.</p>}
      {selection.avis === "conflit" && !selection.relectureEnCours && selection.lecture.etat === "pret" && <p role="alert" data-gd-source-retenues-avis>La sélection a changé ailleurs. Elle a été relue : refaites votre choix.</p>}
      {selection.avis === "refusee" && <p role="alert" data-gd-source-retenues-avis>Cette donnée ne peut pas être retenue : elle n’est plus consultable.</p>}
      {selection.avis === "erreur" && <p role="alert" data-gd-source-retenues-avis>La sélection n’a pas été enregistrée. Réessayez.</p>}
    </div>
    <div className="gd-source-bloc" data-gd-source-bloc="presentation">
      {relectureEchouee && <p role="alert" data-gd-source-retenues-relecture>Les données retenues n’ont pas pu être relues. <button type="button" onClick={() => relireRetenues((n) => n + 1)}>Relire</button></p>}
      {lecturesNatives.erreur && <p role="alert">{presentationNative.erreur} <button type="button" onClick={lecturesNatives.relire}>{presentationNative.relire}</button></p>}
      {profil.lecture.etat === "erreur" && !profil.relecture && <p role="alert" data-gd-source-profil-liste><span>{profilSource.erreurReliefs}</span>{" "}<button type="button" onClick={profil.relire}>{profilSource.relire}</button></p>}
      <BlocPresentation modeActif={modeActif} modes={modesPresentation} choisirMode={choisirMode}
        note="Seules les données retenues consultables sont présentées.">
        {modeActif === "carte" && <p role="status" data-gd-source-presentation-carte>{omisesCarte === 0
          ? "Les données retenues sont affichées sur la carte de Source."
          : `Les données retenues affichables sont sur la carte de Source. ${accord(omisesCarte, "donnée retenue non affichée", "données retenues non affichées")} : couche masquée, autre version sur la carte ou rendu en carte impossible.`}</p>}
        {modeActif === "carte" && enContours > 0 && <p role="status" data-gd-source-contours-seuls={enContours}>{enContours === 1
          ? "1 donnée retenue est affichée en contours seuls : son remplissage est à 0 %."
          : `${enContours} données retenues sont affichées en contours seuls : leur remplissage est à 0 %.`}</p>}
        {modeActif === "tableau" && <ModeTableau retenues={refsCouches} couchesRelues={couchesRetenuesRelues}
          couplesRetires={couplesRetires} onIndisponible={signalerRetraitCouche}
          selection={choixCourants?.tableau ?? null} onSelection={(cle) => choisirDansMode("tableau", cle)} />}
        {modeActif === "diagramme" && <ModeDiagramme key={territoireChoix} zoneEtude={zoneEtude} diagrammes={diagrammes.diagrammes}
          selection={choixCourants?.diagramme ?? null} onSelection={(cle) => choisirDansMode("diagramme", cle)} />}
        {modeActif === "serie" && <ModeSerie series={series.series}
          selection={choixCourants?.serie ?? null} onSelection={(cle) => choisirDansMode("serie", cle)} />}
        {modeActif === "profil" && <ModeProfil etat={profil} zone={zoneEtude ?? null} onLigne={onLigneProfil} />}
        {modeActif === "3d" && <ModeTroisD surfaces={surfaces} />}
      </BlocPresentation>
      {!etatProfil.disponible && profil.lecture.etat === "pret" && <ReliefsEcartes ecartes={profil.lecture.reliefs.ecartes} />}
      {modeChoisi === "tableau" && !modeActif && refsCouches.some((r) => couplesRetires.has(cleReferenceCouche(r))) && <AvisTableauIndisponible />}
    </div>
  </aside>;
}

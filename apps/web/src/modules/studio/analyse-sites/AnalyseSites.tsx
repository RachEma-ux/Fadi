import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  avecContextesGeoData,
  selectionDuContexteStudio05,
  type ContexteGeoDataStudio05,
  type ContexteSiteStudio05,
  type RevisionEtude,
  type SelectionContexteStudio05,
  type CarteRecit,
  type RoleReferenceStudio05,
  type SectionDossierStudio05,
  type EntreeRecit,
  type ReferenceDiagrammeEtude,
} from "@parcours/domain-model";
import { useAuth } from "../../../lib/auth-context";
import { ColorgramEtude } from "./ColorgramEtude";
import Globe from "./Globe";
import { LivrerEtude } from "./LivrerEtude";
import { lireRevisionExportable, PersistanceEtude, type VersionLiee } from "./PersistanceEtude";
import { ComparerEtude } from "./ComparerEtude";
import type { EnregistrementEtude } from "./CriteresEtPoids";
import { intentionDeSaisie, saisieModifiee, saisieValide, type SaisieCriteres } from "./saisie-criteres";
import { useApercuVariantes } from "./apercu-variantes";
import { useComparaisonRevision } from "./comparaison-client";
import { controlerVariantes, mesuresDe, useSourcesVariantes, zoneEtudeDe, type MesureRefusee } from "./variantes-client";
import { MESSAGES_PERSISTANCE as M, MESSAGES_PRESENTER as P } from "./messages";
import { couleursInitialesPresentation, creerPalettePresentation, type CouleursPresentation } from "./palette-presentation";
import { PresenterEtude } from "./PresenterEtude";
import { adresseAnalyse, onglets, type Onglet } from "./navigation";
import { familles, modes, vues } from "./choix";
import { PanneauReferences } from "./PanneauReferences";
import RatiosSpatiaux from "./RatiosSpatiaux";
import { SiteRepris } from "./SiteRepris";
import { TerrainEtContexte } from "./TerrainEtContexte";
import { ContextesGeoData } from "./ContextesGeoData";
import { SoleilSite } from "./SoleilSite";
import { MobiliteServices } from "./MobiliteServices";
import { ContexteRepris } from "./ContexteRepris";
import { ChampEnvironnement } from "./ChampEnvironnement";
import { ContraintesSite } from "./ContraintesSite";
import { SituationEtude } from "./SituationEtude";
import { RecitEtude } from "./RecitEtude";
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
import "./analyse-sites.css";

const initial = {
  nom: "",
  question: "",
  territoire: "",
  phase: "Opportunité",
  scenario: "A",
};
// Les anciens formats /1 et /2 exigent encore ces champs. Ils ne déclarent aucun paramètre ASP-L12.
const poidsBrouillonHistorique = [35, 30, 20, 15];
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

function SelecteurFamille({
  famille,
  choisir,
}: {
  famille: number;
  choisir: (index: number) => void;
}) {
  const [famillesOuvertes, setFamillesOuvertes] = useState(false);
  const boutonFamilles = useRef<HTMLButtonElement>(null);
  function fermerFamilles() {
    setFamillesOuvertes(false);
    if (boutonFamilles.current?.getClientRects().length)
      boutonFamilles.current.focus();
  }
  return (
    <aside
      className="as-familles"
      onKeyDown={(e) => {
        if (e.key === "Escape" && famillesOuvertes) fermerFamilles();
      }}
    >
      <button
        ref={boutonFamilles}
        className="as-familles-bascule"
        aria-expanded={famillesOuvertes}
        aria-controls="as-liste-familles"
        onClick={() => setFamillesOuvertes((v) => !v)}
      >
        Familles d’analyse{" "}
        <IconeAnalyse nom="chevron-down" />
      </button>
      <div id="as-liste-familles" data-ouvert={famillesOuvertes}>
        <h2>Familles d’analyse</h2>
        {familles.map((f, i) => (
          <button
            key={f}
            aria-pressed={i === famille}
            onClick={() => {
              choisir(i);
              fermerFamilles();
            }}
          >
            {String(i + 1).padStart(2, "0")} · {f}
          </button>
        ))}
      </div>
    </aside>
  );
}

export default function AnalyseSites({ onglet, retourAnalyseEconomique }: {
  onglet: Onglet;
  retourAnalyseEconomique?: ReactNode;
}) {
  const { user } = useAuth();
  return <EtudeAutonome key={user?.id} onglet={onglet} retourAnalyseEconomique={retourAnalyseEconomique} />;
}

function EtudeAutonome({ onglet, retourAnalyseEconomique }: {
  onglet: Onglet;
  retourAnalyseEconomique?: ReactNode;
}) {
  const [cadre, setCadre] = useState(initial),
    [form, setForm] = useState(initial);
  const [revision, setRevision] = useState(0),
    [familleChoisie, setFamille] = useState<number>();
  const famille = familleChoisie ?? 8;
  const [mode, setMode] = useState<string>("Environnemental"),
    [vue, setVue] = useState<string>("Perspective");
  const [liaisons, setLiaisons] = useState<ReferencesEtude>({ references: [], sources: [] });
  const [reprise, setReprise] = useState<BrouillonEtude | null>(null);
  const [globe, setGlobe] = useState<BrouillonEtude["globe"]>();
  const [referenceSite, setReferenceSite] = useState<ReferenceSiteEtude>();
  const [jeuxRetenus, setJeuxRetenus] = useState<ContexteGeoDataStudio05[]>([]);
  const [contexte, setContexte] = useState<{
    selection: SelectionContexteStudio05 | null;
    lu: ContexteSiteStudio05 | null;
    modifie: boolean;
    indisponible: boolean;
  }>({ selection: null, lu: null, modifie: false, indisponible: false });
  const [recit, setRecit] = useState<EntreeRecit[]>([]);
  // E44 : fenêtres communes, rôle de la prochaine référence, schéma plié ou non, sections retirées du dossier.
  const naviguer = useNavigate();
  const [fenetre, setFenetre] = useState<OutilEtude | "raccourcis" | "echanges" | null>(null);
  const [roleChoisi, setRoleChoisi] = useState<RoleReferenceStudio05 | null>(null);
  const [schemaOuvert, setSchemaOuvert] = useState(true);
  const [sectionsRetirees, setSectionsRetirees] = useState<SectionDossierStudio05[]>([]);
  const [volet, setVolet] = useState<{ nom: VoletPresenter; cle: number }>({ nom: "modes", cle: 0 });
  const [cible, setCible] = useState<"import" | "etudes" | null>(null);
  // GDE-L12b : diagramme GeoData publié choisi dans Présenter › Vues, gardé avec l'étude ; absent sans choix.
  const [diagramme, setDiagramme] = useState<ReferenceDiagrammeEtude>();
  // GDE-L12b-r2 : vue de l'auteur avant que le diagramme ne la porte sur Plan 2D, rendue au retrait.
  const vueAvantDiagramme = useRef<string | null>(null);
  // Le lecteur du Récit montre le mode et la vue de chaque carte, puis rétablit ceux de l'étude à la fermeture.
  const vueAvantRecit = useRef<{ mode: string; vue: string } | null>(null);
  const [couleurs, setCouleurs] = useState<CouleursPresentation>(couleursInitialesPresentation);
  const [palette, setPalette] = useState(() => nouvelleSessionPalette(couleursInitialesPresentation, 0));
  const [importation, setImportation] = useState<ImportEtude | null>(null),
    [erreur, setErreur] = useState("");
  const [clePersistance, setClePersistance] = useState(0);
  const lectureImport = useRef(0);
  const [versionLiee, setVersionLiee] = useState<VersionLiee | null>(null);
  const etudePalette = useRef<string | undefined>(undefined);
  const idEtude = versionLiee?.id;
  // ASP-L15d : la dernière mesure enregistrée dans Analyser devient la vue courante du Récit ;
  // une mesure n'est relue que dans l'étude enregistrée qui la porte.
  const [derniereMesure, setDerniereMesure] = useState<MesureRecit | null>(null);
  const relireRecitEtude = useMemo(() => relireRecit(undefined, { etude: idEtude }), [idEtude]);
  useEffect(() => { if (famille !== 5) setDerniereMesure(null); }, [famille]);
  useEffect(() => { setDerniereMesure(null); }, [idEtude]);
  const lectureComparaison = useComparaisonRevision(versionLiee, onglet === "comparer");
  const apercuVariantes = useApercuVariantes(versionLiee,
    lectureComparaison.etat === "scellee" && lectureComparaison.sceau.intention.variantes.length > 0);
  const [saisieCriteres, setSaisieCriteres] = useState<SaisieCriteres | null>(null);
  const { lecture: lectureSources, relire: relireSources } = useSourcesVariantes(onglet === "comparer" && idEtude !== undefined);
  const sourcesVariantes = lectureSources.etat === "prete" ? lectureSources.sources : null;
  const zoneEtude = useMemo(() => contexte.indisponible ? null : zoneEtudeDe(contexte.selection), [contexte]);
  const [mesuresRefusees, setMesuresRefusees] = useState<MesureRefusee[]>([]);
  useEffect(() => { setMesuresRefusees([]); }, [idEtude]);
  const criteresAEnregistrer = useMemo(() => {
    if (!saisieCriteres || !saisieModifiee(saisieCriteres)) return null;
    const valide = saisieValide(saisieCriteres)
      && controlerVariantes(saisieCriteres.variantes, sourcesVariantes?.zones ?? null, mesuresRefusees, zoneEtude).every(e => e === null);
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
  const [enregistrement, setEnregistrement] = useState<EnregistrementEtude>({ message: null, occupe: false, bloque: false });
  const commandeEnregistrer = useRef<(() => void) | null>(null);
  // La commande lit la saisie affichée : elle part une fois celle-ci en place.
  const [saisieAEnregistrer, setSaisieAEnregistrer] = useState<SaisieCriteres | null>(null);
  useEffect(() => {
    if (!saisieAEnregistrer) return;
    setSaisieAEnregistrer(null);
    if (saisieAEnregistrer === saisieCriteres) commandeEnregistrer.current?.();
  }, [saisieAEnregistrer, saisieCriteres]);
  const [exportEnCours, definirExportEnCours] = useState(false);
  const [erreurExport, setErreurExport] = useState("");
  const [impression, setImpression] = useState<Awaited<ReturnType<typeof lireRevisionExportable>> | null>(null);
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
  }, jeuxRetenus);
  const dossier = impression?.configuration ?? brouillon;
  const sourcesDossier = impression?.sources ?? liaisons.sources;
  const contexteImpression = impression?.configuration.schema === "studio05-brouillon/2"
    ? impression.configuration.contexteSite : undefined;
  const contexteDossier = impression ? contexteImpression : contexte.lu;
  // Le choix à l'écran vaut pour l'aperçu et l'impression : la révision enregistrée garde ses sections.
  const retirees = new Set(sectionsRetirees);
  const declarationsLiees = new Map(dossier.references
    .filter(declaration => declarationQualifiee(declaration, sourcesDossier))
    .map(declaration => [declaration.id, declaration]));

  useEffect(() => {
    if (idEtude === etudePalette.current) return;
    etudePalette.current = idEtude;
    setPalette(nouvelleSessionPalette(couleurs, revision));
  }, [idEtude, couleurs, revision]);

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
      const revision = await lireRevisionExportable(versionLiee, controleur.signal);
      if (controleur.signal.aborted) return;
      if (action === "imprimer") {
        setImpression(revision);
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

  function modifierContexte(selection: SelectionContexteStudio05 | null) {
    setContexte({ selection, lu: null, modifie: true, indisponible: false });
  }

  function confirmerContexte(selection: SelectionContexteStudio05 | null) {
    setContexte(actuel => actuel.selection === selection && actuel.modifie ? { ...actuel, modifie: false } : actuel);
  }

  function appliquerImport(c: BrouillonEtude, sources?: RevisionEtude[], contexteIndisponible = false) {
    lectureImport.current++;
    setSaisieCriteres(null);
    const references = sources ? c.references : c.references.map(({ qualification: _qualification, ...ref }) => ref);
    const contexteLu = sources && c.schema === "studio05-brouillon/2" ? c.contexteSite ?? null : null;
    setContexte({
      selection: contexteLu ? selectionDuContexteStudio05(contexteLu) : null,
      lu: contexteLu, modifie: false, indisponible: contexteIndisponible,
    });
    // Le diagramme et les sections retirées vivent dans leur propre état : rendus, ils ne reviennent pas par la reprise.
    const {
      comparaison: _comparaison, schemaBrouillon: _schemaBrouillon, diagramme: diagrammeLu, sectionsRetirees: sectionsLues, ...travail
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
    setRevision(c.revision);
    setLiaisons({ references, sources: sources ?? [] });
    setMode(c.mode);
    setVue(c.vue);
    setCouleurs(c.couleurs);
    setPalette(nouvelleSessionPalette(c.couleurs, c.revision));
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
      const etudes = page?.querySelector<HTMLDetailsElement>("[data-etudes-enregistrees]");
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
        <Link to="/studio/console">Console</Link>
      </header>
      <nav aria-label="Onglets de l’étude" onKeyDown={event => {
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
            {label}
          </Link>
        ))}
      </nav>
      <div className="as-context">
        {cadre.territoire || "Territoire à définir"} · {cadre.phase}
        <BarreOutilsEtude ouvrir={setFenetre} etat={!versionLiee ? "Brouillon de session" : enregistrement.historique ? "Révision ancienne" : enregistrement.aJour === true ? "Étude enregistrée" : "Étude modifiée"} />
      </div>
      {fenetre === "aide" && <AideEtude avancement={avancement} fermer={() => setFenetre(null)} />}
      {fenetre === "cahier" && <CahierUi fermer={() => setFenetre(null)} ouvrir={ouvrirPlanche} />}
      {fenetre === "illustrations" && <IllustrationsEtude fermer={() => setFenetre(null)} ouvrirFamille={ouvrirFamille} />}
      {fenetre === "raccourcis" && <RaccourcisGuides avancement={avancement} fermer={() => setFenetre(null)} ouvrirFamille={ouvrirFamille} />}
      {fenetre === "echanges" && (
        <EchangesEtude comptes={comptes} sites={contexte.selection !== null || referenceSite !== undefined} enregistree={versionLiee !== null} fermer={() => setFenetre(null)} />
      )}
      {fenetre === "etat" && (
        <EtatEtude revision={versionLiee?.revision ?? null} enregistree={enregistrement.aJour === true} historique={enregistrement.historique === true}
          fermer={() => setFenetre(null)} exporter={exporterBrouillon} importer={() => allerCadrer("import")}
          ouvrirEtudes={() => allerCadrer("etudes")} reinitialiser={reinitialiser} />
      )}
      <div className="as-page" data-onglet={onglet}>
        {onglet === "globe-map" && (
          globe?.catalogue
            ? <p role="status">{M.globeIndisponible}</p>
            : <Globe choisir={(territoire) => setForm(f => ({ ...f, territoire }))} />
        )}
        {onglet === "cadrer" && (
          <>
            <h1>Une étude, un contexte clair.</h1>
            <div className="as-grid">
              <section>
                <h2>Contexte et usages du site</h2>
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
              </section>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!form.nom.trim()) return;
                  setCadre({ ...form, nom: form.nom.trim() });
                  setRevision((r) => r + 1);
                }}
              >
                <h2>Cadrage de l’étude</h2>
                <label>
                  Importer une configuration
                  <input
                    type="file"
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
                </label>
                {erreur && <p role="alert">{erreur}</p>}
                {importation && (
                  <article>
                    {importation.type === "brouillon" ? (
                      <>
                        <p>Remplacer le brouillon par cette configuration ?</p>
                        <strong>{importation.configuration.cadre.nom}</strong>
                        <button type="button" onClick={() => {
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
                    <button type="button" onClick={() => setImportation(null)}>Annuler</button>
                  </article>
                )}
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
                <Link to={adresseAnalyse("donnees")}>Données →</Link>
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
              {famille === 0 && (
                <SituationEtude selection={contexte.selection} contexteIndisponible={contexte.indisponible} vue={vue} />
              )}
              {famille >= 1 && famille <= 4 && (
                <TerrainEtContexte
                  famille={famille}
                  selectionContexte={contexte.selection}
                  contexteIndisponible={contexte.indisponible}
                  modifierContexte={modifierContexte}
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
                <SoleilSite key={famille} selectionContexte={contexte.selection} exposition={famille === 9} />
              )}
              {famille > 12 && (
                <article>
                  <h3>Résultat indisponible</h3>
                  <p>Aucun calcul qualifié pour cette étude.</p>
                </article>
              )}
            </section>
            <aside className="as-parametres">
              <button type="button" aria-haspopup="dialog" onClick={() => setFenetre("raccourcis")} data-raccourcis-guides=""><IconeAnalyse nom="bolt" />Raccourcis guidés</button>
              <h2>Paramètres</h2>
              <p>{liaisons.sources.length > 1 ? `${liaisons.sources.length} références retenues` : liaisons.sources.length === 1 ? "1 référence retenue" : "Aucune référence retenue"}</p>
              <Link to={adresseAnalyse("donnees")}>Examiner les sources</Link>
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
              {!retirees.has("contexte") && contexteDossier && <ContexteRepris contexte={contexteDossier} />}
              {!retirees.has("sources") && <>
              <h3>{M.sourcesRetenues}</h3>
              <ul aria-label={M.sourcesRetenues}>
                {sourcesDossier.map(source => {
                  const declaration = declarationsLiees.get(source.id);
                  return (
                    <li key={source.id}>
                      {declaration && <span translate="no">{declaration.titre} / </span>}
                      <code>{source.id} / {source.revision}</code>{" "}
                      {declaration?.qualification?.etat === "provisoire" && <span>{M.sourceProvisoire}</span>}
                    </li>
                  );
                })}
              </ul>
              </>}
              {!retirees.has("recit") && <RecitDossier recit={dossier.recit} />}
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
          lier={setVersionLiee}
          restaurer={appliquerImport}
          confirmerContexte={confirmerContexte}
          criteres={criteresAEnregistrer}
          mesures={mesures}
          signalerRefus={setMesuresRefusees}
          confirmerCriteres={enregistree => setSaisieCriteres(actuelle => actuelle === enregistree ? null : actuelle)}
          signaler={setEnregistrement}
          commande={commandeEnregistrer}
        />
      </div>
    </section>
  );
}

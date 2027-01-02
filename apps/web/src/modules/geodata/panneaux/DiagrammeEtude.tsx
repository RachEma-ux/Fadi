import { libelleVersion, nomCouche, resumeSource } from "../etat/libelles-couche";
import { echecAxonometrie, type EchecAxonometrie } from "../etat/echec-axonometrie";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { canonique, resoudreDessinPlan, CADRES_DIAGRAMME, lireModeCadreDiagramme, type Composition, type VueDiagramme } from "@parcours/geodata-model";
import { calculs } from "../calculs";
import type { LectureAxonometrieRecue, ZoneRecue } from "../client";
import { basculerVisibilite, definirOpacite, deplacerCouche, retirerCouche } from "../composition-ops";
import type { LectureAxonometrie } from "../etat/adaptateur-axonometrie";
import { lireDiagramme, type LectureDiagramme } from "../etat/diagramme";
import { AvisPerteRecit } from "./diagramme/AvisPerteRecit";
import { adapterRecit, avecRecit, avecVue, recitDe, vueDe, type Recit } from "../etat/recit-diagramme";
import { legendesEffectives, totalEntrees } from "../etat/legende-effective";
import { PanneauLegende, texteEntrees } from "./consultation";
import { IconeTabler } from "./IconeTabler";
import { useAnnotations, PanneauAnnotations, LegendeAnnotations } from "./AnnotationsPlan";
import { CatalogueThematique } from "./CatalogueThematique";
import { AvisActualisationDiagramme, LegendeRelief, CreditsPlan, MiseEnPage, usePlan } from "./MiseEnPage";
import { EpoqueDiagramme } from "./EpoqueDiagramme";
import { DessinDiagramme } from "./DessinDiagramme";
import { LIBELLES as cadres } from "./PlanZone";
import { MESSAGES_AXONOMETRIE as axono, MESSAGES_EPOQUE, MESSAGES_EXPORT_GLB as texteGlb } from "./diagramme/messages";
import { MenuCommandesDiagramme } from "./diagramme/MenuCommandesDiagramme";
import { actionMenuDiagramme, MENU_DIAGRAMME, type EtapeMenuDiagramme } from "../raccourcis";
import type { PresentationCalquesEclates } from "./diagramme/PresentationEclatee";
import { PreparerVue3D } from "./diagramme/PreparerVue3D";
import { calquesADecouper, nomCarteVue3D } from "../etat/preparer-vue-3d";
import { cercleDeZone, libelleCercle } from "../etat/zone-cercle";
import { SectionPliable, useSections } from "./diagramme/SectionPliable";
import type { BrouillonSynthese } from "./diagramme/Multicritere";
import "./diagramme-etude.css";

type Reference = { id: string; revision: number };
type Props = { zone: ZoneRecue; composition: Composition; lectureAxonometrie?: LectureAxonometrie | undefined;
  /** GDE-L12d : révision publiée ouverte dès le montage (adresse directe), relue avec les droits du lecteur. */
  revisionInitiale?: { id: string; revision: number } | undefined;
  /** R1-064 : la fermeture consomme la révision de l'adresse ; la page le retient (le composant peut être démonté). */
  onConsommer?: (() => void) | undefined;
  /** PLA-517 : révision de l'adresse refusée parce que la zone a changé, ouverte avec sa zone d'époque. */
  epoqueInitiale?: Reference | undefined; surFermeture?(): void;
  /** GDE-L12d r1 : retour à la page d'origine, sous le titre du dialogue (diagramme ouvert depuis son adresse). */
  chargerAxonometrie?: ((id: string, revision: number, signal: AbortSignal) => Promise<LectureAxonometrieRecue>) | undefined;
  retour?: { libelle: string; cle: string; revenir(): void } | undefined;
  /** Le bouton a été pressé pendant le chargement de l'éditeur : il s'ouvre dès qu'il est là. */
  ouvrirAuMontage?: boolean | undefined };
import { editerDiagramme, sourcesDiagramme, useRevisions, type Etat, type Trace } from "../etat/revisions-diagramme";
import { ActionsDiagramme, exportable, RevisionsDiagramme } from "./RevisionsDiagramme";
import { ExportDiagramme } from "./ExportDiagramme";
import { ProprietesCalque } from "./ProprietesCalque";
const noms = { sommets: "Sommets de la zone", contour: "Contour de la zone" };

export function DiagrammeEtude({ zone, composition, lectureAxonometrie, chargerAxonometrie, revisionInitiale, retour, epoqueInitiale, surFermeture, ouvrirAuMontage, onConsommer }: Props) {
  const [ouvert, ouvrir] = useState(!!revisionInitiale);
  // Le bouton reçoit la main avant l'ouverture : la fermeture du dialogue la lui rendra.
  const bouton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => { if (ouvrirAuMontage) { bouton.current?.focus(); ouvrir(true); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // GDE-L12d : une révision d'adresse reçue après le montage ouvre aussi le dialogue (une fois par révision).
  useEffect(() => { if (revisionInitiale) ouvrir(true); }, [revisionInitiale?.id, revisionInitiale?.revision]); // eslint-disable-line react-hooks/exhaustive-deps
  // R1-064 : la révision de l'adresse ne s'ouvre qu'une fois ; refermé puis rouvert, le dialogue part à neuf.
  const cleInitiale = revisionInitiale ? `${revisionInitiale.id}~${revisionInitiale.revision}` : null;
  const [consommeeIci, consommer] = useState<string | null>(null);
  const initiale = revisionInitiale && consommeeIci !== cleInitiale ? revisionInitiale : undefined;
  useEffect(() => { if (epoqueInitiale) ouvrir(true); }, [epoqueInitiale]);
  const [zoneAnalytique,memoriser]=useState<string>();
  const cleZone=JSON.stringify([zone.id,zone.revision]);
  // L'éditeur est recréé quand la zone ou les sources changent : le récit passe de l'un à l'autre.
  const recitGarde=useRef<Recit>(undefined);
  // La synthèse de la zone non enregistrée survit aussi à ce changement et au passage d'un écran à l'autre.
  const brouillonSynthese=useRef<BrouillonSynthese>(undefined);
  const motif=!zoneAnalytique?undefined:zoneAnalytique===cleZone?"sources":"zone";
  return <>
    <button ref={bouton} type="button" aria-haspopup="dialog" onClick={() => ouvrir(true)} data-gd-diagramme>
      <IconeTabler nom="stack-2" /> Diagramme multicouche
    </button>
    {ouvert && createPortal(<Editeur key={JSON.stringify([cleZone, sourcesDiagramme(composition)])} motif={motif} memoriser={memoriser} recitGarde={recitGarde} brouillonSynthese={brouillonSynthese}
      zone={zone} composition={composition} lectureAxonometrie={lectureAxonometrie} chargerAxonometrie={chargerAxonometrie} revisionInitiale={initiale ?? epoqueInitiale} epoqueInitiale={epoqueInitiale} retour={retour}
      fermer={() => {if (initiale) { consommer(cleInitiale); onConsommer?.(); }memoriser(undefined);recitGarde.current=undefined;brouillonSynthese.current=undefined;ouvrir(false);surFermeture?.();}} />, document.body)}
  </>;
}

function Editeur({ zone, composition, lectureAxonometrie, chargerAxonometrie, revisionInitiale, retour: retourAdresse, epoqueInitiale, fermer, motif, memoriser, recitGarde, brouillonSynthese }: Props & {
  fermer(): void; motif: Etat["preuveInvalidee"]; memoriser(zone: string | undefined): void; recitGarde: RefObject<Recit | undefined>;
  brouillonSynthese: RefObject<BrouillonSynthese | undefined>;
}) {
  const dialogue = useRef<HTMLDialogElement>(null);
  const titre = useId();
  const alerte = useRef<HTMLDivElement>(null);
  const r=useRevisions(zone,composition,motif,recitGarde.current);
  // GDE-L12d : la révision de l'adresse est relue une fois, comme « Rouvrir » ; refusée, le dialogue le dit.
  const premiere=useRef(revisionInitiale);
  useEffect(()=>{ if(premiere.current) void r.relire(premiere.current); premiere.current=undefined; },[]); // eslint-disable-line react-hooks/exhaustive-deps
  const [vue,afficher]=useState<"calques"|"revisions"|"annotations"|"feuille"|"apercu"|"export"|"export-glb"|"catalogue">("calques");
  const [menuDiagramme, modifierMenuDiagramme] = useState<EtapeMenuDiagramme>("ferme");
  const boutonGlb = useRef<HTMLButtonElement>(null);
  const etat=r.h.present;
  const analytique=!!(etat.definition || etat.preuveInvalidee);
  useLayoutEffect(()=>{ recitGarde.current=recitDe(etat); },[etat,recitGarde]);
  useLayoutEffect(()=>{
    memoriser(analytique?JSON.stringify([zone.id,zone.revision]):undefined);
  },[analytique,zone.id,zone.revision,memoriser]);
  const [retour,cibler]=useState<string>();
  // « Retour à la couche » ramène au dernier calque réglé, sinon au premier visible.
  const derniereCouche=useRef<string>(undefined);
  useLayoutEffect(()=>{
    if(!retour || vue!=="calques")return;
    const cible=document.getElementById(titre+retour);
    if(cible?.matches(":disabled"))cible.closest("fieldset")?.focus();
    else cible?.focus();
    cibler(undefined);
  },[retour,vue,titre]);
  const courant=useRef(etat);
  courant.current=etat;
  const {carte,traces,mode}=etat;
  // L02 désigne la composition archivée, même après édition de son apparence.
  const selectionCatalogue = useMemo(() => ({
    zoneId: zone.id, revision: zone.revision,
    carte: etat.preuveInvalidee && sourcesDiagramme(carte)===sourcesDiagramme(composition) ? composition : carte,
  }),[zone.id, zone.revision, carte, composition, etat.preuveInvalidee]);
  const ajouter=(suivant:Pick<Etat,"carte"|"traces">)=>r.modifier(editerDiagramme(etat,suivant));
  // PLA-517 : la composition d’époque prend la place de l’éditeur, dont l’état est gardé.
  const [epoque,ouvrirEpoque]=useState(epoqueInitiale);
  const vueEpoque=useRef(false);
  useLayoutEffect(()=>{
    if(!epoque && vueEpoque.current)dialogue.current?.querySelector<HTMLElement>("[data-gd-voir-epoque]")?.focus();
    vueEpoque.current=!!epoque;
  },[epoque]);
  const [sortie,confirmerSortie]=useState(false);
  const quitter=()=>{if(!r.occupe){if(r.modifie||brouillonSynthese.current)confirmerSortie(true);else fermer();}};
  const [tentative, relire] = useState(0);
  const [lecture, recevoir] = useState<{ cle: string; resultat: LectureDiagramme }>();
  const [incident, refuser] = useState("");
  // Un changement de visibilité, y compris par Annuler, invalide le verdict.
  // Aucun ancien dessin n'est affiché entre la demande et sa résolution.
  const cle = JSON.stringify([tentative, r.lecture?.id, r.lecture?.revision, r.refus, r.motifFeuille, r.occupe, carte.couches.filter(k => k.visible)
    .map(k => JSON.stringify([k.coucheId,k.versionId,k.style,k.filtre])).sort()]);
  useEffect(() => {
    const fenetre = dialogue.current!;
    fenetre.showModal();
    return () => fenetre.close();
  }, []);
  useEffect(() => {
    let actif = true;
    recevoir(undefined);
    refuser("");
    if(r.refus||r.motifFeuille||r.occupe)return;
    void lireDiagramme(zone, carte).then(resultat => { if (actif) recevoir({ cle, resultat }); });
    return () => { actif = false; };
  }, [cle]);
  const resultat = lecture?.cle === cle ? lecture.resultat : undefined;
  const erreur = r.refus ? "Diagramme indisponible." : r.motifFeuille || incident || resultat?.erreur;
  useLayoutEffect(() => {
    if (erreur) alerte.current?.focus();
  }, [erreur]);
  const lu = resultat?.plan && !erreur ? resultat : undefined;
  const notes=useAnnotations(lu,etat,vue==="annotations",r.publie||r.occupe||r.refus,r.modifier,r.actualiserHistorique,r.h);
  const plan = usePlan(lu,etat.feuille,vue==="feuille",carte);
  const dessin = plan.primitives
    ? resoudreDessinPlan(plan.primitives,carte.couches,traces)
    : undefined;
  const valide = !etat.feuille || (!!plan.actif && !!dessin);
  const legendes = lu && legendesEffectives(carte, lu.colorations, lu.categories, lu.couches);
  const resumeLegende = `${legendes?.length ?? 0} ${(legendes?.length ?? 0) > 1 ? "calques" : "calque"} · ${texteEntrees(totalEntrees(legendes || []))}`;
  // La légende pliée ne cache jamais qui a produit les données.
  const attributions = [...new Set((legendes ?? []).flatMap(k => lu?.couches.get(k.coucheId)?.version.attribution?.trim() || []))];
  const lignes = [...carte.couches].reverse();
  // Retrait d'un calque : les chapitres du récit qu'il porte sont nommés avant le geste.
  const [retrait, confirmerRetrait] = useState<string>();
  const perteDe = (id: string) => adapterRecit(recitDe(etat), retirerCouche(carte, id)).perte;
  const retirer = (id: string) => { confirmerRetrait(undefined); ajouter({ traces, carte: retirerCouche(carte, id) }); };
  // Noms déjà lus, par couche et version : une couche masquée n'est pas relue (seules les visibles le sont) et garde le
  // nom lu quand elle était visible ; jamais lue, elle est dite « Couche masquée ».
  const nomsLus = useRef(new Map<string, string>());
  for (const [id, c] of lu?.couches ?? []) if (c.version?.id && c.titre) nomsLus.current.set(id + "@" + c.version.id, c.titre);
  const nomLu = (k: (typeof lignes)[number]) => lu?.couches.get(k.coucheId)?.titre ?? nomsLus.current.get(k.coucheId + "@" + k.versionId);
  // Pendant la relecture qui suit un réglage, les réglages lus juste avant restent en place, inactifs : une section
  // ouverte ne se referme pas et la fenêtre garde sa hauteur, donc sa position. En cas d'erreur, rien n'est gardé.
  const enRelecture = !lu && !erreur;
  const luAvant = useRef<typeof lu>(undefined);
  if (lu || erreur) luAvant.current = lu;
  const luAffiche = lu ?? (enRelecture ? luAvant.current : undefined);
  const grille = useRef<HTMLDivElement>(null);
  const hauteurGrille = useRef(0);
  useLayoutEffect(() => { if (lu && grille.current) hauteurGrille.current = grille.current.offsetHeight; });
  const nomDe = (k: (typeof lignes)[number]) => {
    const lue = lu?.couches.get(k.coucheId)?.titre;
    if (lue !== undefined || k.visible) return nomCouche(lue, k.coucheId, !!lu);
    return nomCouche(nomsLus.current.get(k.coucheId + "@" + k.versionId), k.coucheId, !!lu, true);
  };
  // GDE-L05 : le panneau d'export prend la place de la colonne Couches, tant que la révision reste exportable.
  const enExport = vue === "export" && exportable(r, !!lu);
  const boutonPlan = useRef<HTMLButtonElement>(null);
  const etaitEn3D = useRef(false);
  const [modeApercu, choisirApercu] = useState<"plan" | "axonometrie">("plan");
  const [tentative3D, retenter3D] = useState(0);
  const [lectureServeur, recevoirServeur] = useState<{ cle: string; resultat: LectureAxonometrieRecue | EchecAxonometrie }>();
  const [preparer3D, installerAdaptateur] = useState<typeof import("../etat/adaptateur-axonometrie")["preparerAxonometrie"]>();
  const [Vue3D, installerVue3D] = useState<typeof import("./DiagrammeAxonometrie")["DiagrammeAxonometrie"]>();
  const [echec3D, signalerEchec] = useState<keyof typeof axono.rendu>();
  const [selection3D, selectionner3D] = useState<string | null>(null);
  const [eclatement, reglerEclatement] = useState<{
    diagrammeId: string; revision: number; presentation: PresentationCalquesEclates;
  }>();
  // Gardées ici : masquer un calque ou passer en Plan recrée la vue 3D sans replier ses sections.
  const sections = useSections();
  const demander3D = modeApercu === "axonometrie";
  const diagrammeId = r.lecture?.id;
  const revision3D = r.lecture?.revision;
  // Relecture de L13b-r1 (L06) : la lecture 3D reçue reste valable en Plan (même révision, même tentative), pour que
  // l'objet sélectionné en 3D reste montré en Plan ; seule la demande au serveur dépend du mode d'aperçu.
  const cleLecture = lu && chargerAxonometrie && !lectureAxonometrie && diagrammeId && revision3D
    ? JSON.stringify([diagrammeId, revision3D, cle, tentative3D]) : undefined;
  const cle3D = demander3D ? cleLecture : undefined;
  useEffect(() => {
    if (!cle3D || !chargerAxonometrie || !diagrammeId || !revision3D) return;
    // Même révision, même tentative, déjà lue : le retour en 3D reprend cette lecture, sans nouvel appel (GDE-L13).
    if (lectureServeur?.cle === cle3D && lectureServeur.resultat.etat === "disponible") return;
    const calcul = calculs.lancer("diagramme.axonometrie", signal => chargerAxonometrie(diagrammeId, revision3D, signal));
    void calcul.issue.then(i => {
      if (i.etat !== "ecartee") recevoirServeur({ cle: cle3D, resultat: i.etat === "ok" ? i.valeur : echecAxonometrie(i.erreur) });
    });
    return calcul.annuler;
  }, [cle3D, chargerAxonometrie, diagrammeId, revision3D]);
  const resultat3D = cleLecture && lectureServeur?.cle === cleLecture ? lectureServeur.resultat : undefined;
  const refus3D = resultat3D?.etat === "indisponible" ? resultat3D.refus[0] : undefined;
  // Une panne ou une actualisation requise dit son vrai motif (relecture P2-2), jamais « géométrie indisponible ».
  const echecLecture3D = resultat3D?.etat === "echec" ? resultat3D : undefined;
  const motif3D = echecLecture3D?.motif ?? refus3D?.motif;
  const lecture3D = lectureAxonometrie ?? (resultat3D?.etat === "disponible" ? resultat3D.lecture : undefined);
  const axonometrie = useMemo(() => {
    if (!lu || !lecture3D || !preparer3D) return undefined;
    const { definition, contexte, geometries } = lecture3D;
    const divergente = contexte.couches.some(couche => {
      const courante = lu.couches.get(couche.coucheId)?.version;
      return courante && (courante.id !== couche.versionId || courante.empreinte !== couche.source.empreinte);
    });
    if (contexte.demande.zone.zoneId !== lu.zone.id || contexte.demande.zone.revision !== lu.zone.revision || divergente)
      return { etat: "indisponible", motif: "preuve-incoherente", actualisationVolontaire: false } as const;
    return preparer3D(definition, contexte, geometries, carte);
  }, [lu, lecture3D, preparer3D, carte]);
  const scene3D = axonometrie?.etat === "disponible" ? axonometrie : undefined;
  const centre3D = lecture3D?.geometries?.centre;
  const reperes3D = { centre: centre3D, annotations: notes.visibles, choisi: notes.note?.id, choisir: notes.choisir };
  const presentation = scene3D && (eclatement?.diagrammeId === scene3D.diagrammeId && eclatement.revision === scene3D.revision
    ? eclatement.presentation : { espacementM: scene3D.espacementM, actif: scene3D.espacementM > 0 });
  const vueGardee = vueDe(etat), definitionCourante = etat.definition;
  const vue3D = {
    vue: vueGardee,
    enregistree: !!vueGardee && !!r.lecture && canonique(vueDe(r.lecture) ?? null) === canonique(vueGardee),
    figee: r.publie || !definitionCourante,
    ...(definitionCourante && !r.publie && !r.occupe
      ? { enregistrer: (v: VueDiagramme) => r.modifier({ ...etat, definition: avecVue(definitionCourante, v) }) } : {}),
  };
  const afficher3D = demander3D && !echec3D && Vue3D && scene3D;
  const motifGlb = !r.lecture || r.modifie ? texteGlb.enregistrer : !demander3D ? texteGlb.ouvrirAxonometrie
    : !exportable(r, !!lu) || !afficher3D || !scene3D || scene3D.diagrammeId !== diagrammeId || scene3D.revision !== revision3D
      ? motif3D ?? texteGlb.indisponible : undefined;
  const enExportGlb = vue === "export-glb" && !motifGlb;
  function ouvrirGlb() {
    if (motifGlb) return;
    modifierMenuDiagramme("ferme");
    afficher("export-glb");
  }
  function fermerGlb() {
    afficher("apercu");
    if (boutonGlb.current && !boutonGlb.current.disabled) boutonGlb.current.focus();
    else boutonPlan.current?.focus();
  }
  function echapper() {
    if (epoque) { ouvrirEpoque(undefined); return; }
    if (menuDiagramme !== "ferme") modifierMenuDiagramme("ferme");
    else if (vue === "export-glb") fermerGlb();
    else quitter();
  }
  function surClavier(e: KeyboardEvent<HTMLDialogElement>) {
    const saisie = e.target instanceof HTMLElement && (e.target.isContentEditable || !!e.target.closest("input, textarea, select"));
    const action = actionMenuDiagramme(e.nativeEvent, menuDiagramme, saisie);
    if (action === null) return;
    e.preventDefault();
    e.stopPropagation();
    if (action === "exporter-glb") ouvrirGlb();
    else modifierMenuDiagramme(action);
  }
  const selection = useMemo(() => {
    if (!scene3D || selection3D === null) return undefined;
    for (const calque of scene3D.calques) {
      const objet = calque.objets.find(o => o.objetId === selection3D);
      if (objet) return objet;
    }
    return undefined;
  }, [scene3D, selection3D]);
  useLayoutEffect(() => {
    // Une lecture en cours (retour en 3D, nouvelle tentative) ne retire pas la sélection ; un refus, une panne ou une
    // scène sans l'objet la retirent.
    const lectureRefusee = (!lectureAxonometrie && !cleLecture) || erreur || axonometrie?.etat === "indisponible"
      || resultat3D?.etat === "indisponible" || resultat3D?.etat === "echec";
    if (selection3D !== null && (lectureRefusee || (scene3D && !selection))) selectionner3D(null);
  }, [axonometrie, erreur, lectureAxonometrie, cleLecture, resultat3D, scene3D, selection, selection3D]);
  useLayoutEffect(() => {
    if (echec3D || (etaitEn3D.current && !afficher3D && demander3D)) boutonPlan.current?.focus();
    etaitEn3D.current = !!afficher3D;
  }, [afficher3D, demander3D, echec3D]);
  useEffect(() => {
    if (!demander3D || !lu || !lecture3D || preparer3D) return;
    let courant = true;
    void import("../etat/adaptateur-axonometrie").then(({ preparerAxonometrie }) => {
      if (courant) installerAdaptateur(() => preparerAxonometrie);
    }).catch(() => {
      if (courant) {
        signalerEchec("rendu");
        choisirApercu("plan");
      }
    });
    return () => { courant = false; };
  }, [demander3D, lu, lecture3D, preparer3D]);
  useEffect(() => {
    if (!demander3D || !scene3D || Vue3D) return;
    let courant = true;
    void import("./DiagrammeAxonometrie").then(({ DiagrammeAxonometrie }) => {
      if (courant) installerVue3D(() => DiagrammeAxonometrie);
    }).catch(() => {
      if (courant) {
        signalerEchec("rendu");
        choisirApercu("plan");
      }
    });
    return () => { courant = false; };
  }, [demander3D, scene3D, Vue3D]);
  // GDE-L06 : sans découpage enregistré, l'écran propose de le préparer au lieu d'annoncer une géométrie absente. Une
  // actualisation de la zone ou d'une source passe d'abord par « Actualiser les sources ».
  const aPreparer = demander3D && !!lu && !!chargerAxonometrie && !lectureAxonometrie && !etat.definition && !r.conflit && !r.refus
    && (!r.actualisation || r.actualisation.cause === "composition");
  let etat3D: string | undefined;
  if (echec3D) etat3D = axono.rendu[echec3D];
  else if (demander3D && !afficher3D && !aPreparer) {
    if (axonometrie?.etat === "indisponible") etat3D = axono.refus[axonometrie.motif];
    else if (scene3D || (lecture3D && !preparer3D) || (cle3D && lectureServeur?.cle !== cle3D)) etat3D = axono.chargement;
    else etat3D = motif3D ?? axono.refus["geometrie-indisponible"];
  }
  const changerApercu = (mode: typeof modeApercu) => {
    signalerEchec(undefined);
    if (mode === "axonometrie" && !scene3D) retenter3D(n => n + 1);
    choisirApercu(mode);
  };
  return <dialog className="gd-diagramme" ref={dialogue} aria-labelledby={titre} onKeyDown={surClavier}
    onCancel={e=>{e.preventDefault();echapper();}}>
    <div className="geodata-page">
      <header><h2 id={titre}><IconeTabler nom="stack-2" /> Diagramme multicouche</h2>
        <button type="button" aria-label="Fermer" onClick={quitter}><IconeTabler nom="x" /></button></header>
      {retourAdresse && <p className="gd-diagramme-retour"><button type="button" onClick={retourAdresse.revenir} data-gd-retour={retourAdresse.cle}>
        <IconeTabler nom="arrow-left" /> {retourAdresse.libelle}</button></p>}
      {!epoque&&<p><span>{r.publie?"Publication figée":r.modifie?"Modifications non enregistrées":"Brouillon"}</span> {r.lecture?.revision}</p>}
      {!epoque&&r.message&&<p role="status">{r.message}</p>}
      {epoque ? <EpoqueDiagramme reference={epoque} revenir={()=>ouvrirEpoque(undefined)}/> : <>
      <AvisActualisationDiagramme actualisation={r.actualisation} dansEditeur />
      {r.epoque&&<div className="gd-diagramme-actions"><button type="button" onClick={()=>ouvrirEpoque(r.epoque)} data-gd-voir-epoque>
        <IconeTabler nom="history"/> {MESSAGES_EPOQUE.voir}</button></div>}
      {etat.preuveInvalidee&&<p role="alert" className="gd-diagramme-avis" data-gd-preuve={etat.preuveInvalidee}>
        <strong>Preuve non évaluée.</strong>{" "}
        <span>{etat.preuveInvalidee==="zone"?"La zone a changé.":etat.preuveInvalidee==="sources"?"Les sources ont changé.":"Le gabarit a changé."}</span>{" "}
        <span>Rouvrez le catalogue thématique pour relire les sources.</span>
        {!!etat.recit?.length&&<> <span data-gd-recit-garde>Le récit est gardé et reviendra avec la preuve.</span></>}
      </p>}
      {sortie&&<div className="gd-diagramme-avis" role="alert">
        <p>Abandonner les modifications locales ?</p>
        <button type="button" onClick={()=>confirmerSortie(false)}><IconeTabler nom="arrow-left"/> Continuer à modifier</button>
        <button type="button" onClick={fermer}><IconeTabler nom="x"/> Abandonner</button>
      </div>}
      <nav className="gd-diagramme-actions">
        <button type="button" aria-pressed={vue==="apercu"} onClick={()=>afficher("apercu")}><IconeTabler nom="map-2"/> Aperçu</button>
        <button type="button" aria-pressed={vue==="calques"} onClick={()=>afficher("calques")}><IconeTabler nom="stack-2"/> Calques</button>
        <button type="button" aria-pressed={vue==="feuille"} onClick={()=>{changerApercu("plan");afficher("feuille");}}>
          <IconeTabler nom="file-description"/> Mise en page</button>
        <button type="button" aria-pressed={vue==="annotations"} onClick={()=>{changerApercu("plan");afficher("annotations");}}>
          <IconeTabler nom="pencil"/> Annotations</button>
        <button type="button" aria-pressed={vue==="catalogue"} onClick={()=>{changerApercu("plan");afficher("catalogue");}}>
          <IconeTabler nom="stack-2"/> Catalogue thématique</button>
        <button type="button" aria-pressed={vue==="revisions"} onClick={()=>afficher("revisions")}><IconeTabler nom="bookmarks"/> Révisions</button>
        <button ref={boutonGlb} type="button" aria-pressed={vue==="export-glb"} disabled={!!motifGlb}
          title={motifGlb} onClick={ouvrirGlb} data-gd-commande-glb>
          <img src={MENU_DIAGRAMME.glb.pictogramme} alt="" width="18" height="18" /> {texteGlb.commande}
        </button>
        {vue==="annotations"&&<button type="button" aria-pressed={!!notes.visible}
          disabled={notes.lectureSeule||notes.visible===undefined} onClick={notes.basculer}>
          <IconeTabler nom={notes.visible?"eye":"eye-off"}/><span>{notes.visible?"Calque visible":"Calque masqué"}</span></button>}
      </nav>
      <MenuCommandesDiagramme etape={menuDiagramme} modifier={modifierMenuDiagramme} exporterGlb={ouvrirGlb} motifGlb={motifGlb}/>
      {vue==="catalogue" && erreur && <p role="alert">{erreur}</p>}
      {vue==="catalogue" && !r.conflit && <fieldset className="gd-edition">
        <CatalogueThematique definition={etat.definition ?? null} selection={selectionCatalogue} brouillonSynthese={brouillonSynthese}
          reserver={r.reserverCatalogue} lectureSeule={r.publie || r.occupe || r.refus || !lu}
          utiliser={async (_, definition) => {
            if (courant.current !== etat || definition.gabarit.id !== "superposition" ||
                definition.gabarit.version !== "1" || !plan.resoudre("superposition", false, "1").ok) return;
            const { preuveInvalidee: _motif, recit: _deCote, vue: _vueDeCote, ...base } = etat;
            const suivant: Etat = { ...base, definition: avecVue(avecRecit(definition, recitDe(etat), carte), vueDe(etat)), feuille: { gabarit: "superposition", version: "1", terrain: null,
              orientation: etat.feuille?.orientation ?? "paysage", legende: etat.feuille?.legende ?? "droite" } };
            r.modifier(suivant);
            relire(t => t + 1);
            afficher("feuille");
          }} />
      </fieldset>}
      <div className="gd-diagramme-grille" data-vue={vue} ref={grille}
        style={vue==="catalogue" && !r.conflit ? {display:"none"} : enRelecture && hauteurGrille.current ? {minHeight:hauteurGrille.current} : undefined}>
        <section>
          {erreur ? <div role="alert" tabIndex={-1} ref={alerte}><IconeTabler nom="lock" /> <span>{erreur}</span>
            {!r.refus&&<button type="button" onClick={() => { r.requalifier(); relire(t => t + 1); }}><IconeTabler nom="loader-2"/> Réessayer</button>}</div>
          : !lu ? <p role="status">Vérification des sources</p> : <>
            <h3><IconeTabler nom="map-2" /> <span translate="no">{lu.zone.nom}</span></h3>
            <h3>{axono.apercu}</h3>
            <div className="gd-diagramme-actions" role="group" aria-label={axono.mode} data-gd-modes-apercu>
              <button ref={boutonPlan} type="button" aria-pressed={!afficher3D}
                onClick={() => changerApercu("plan")}><IconeTabler nom="map" /> {axono.plan}</button>
              <button type="button" aria-pressed={!!afficher3D}
                onClick={() => changerApercu("axonometrie")}><IconeTabler nom="stack-2" /> {axono.axonometrie}</button>
            </div>
            {etat3D && <p role="status" className="gd-diagramme-avis" data-gd-echec-3d={echecLecture3D ? "" : undefined}>
              {refus3D?.coucheId && motif3D === etat3D && <span translate="no">{refus3D.titre}</span>}
              {etat3D}
              {echecLecture3D?.reessayer && motif3D === etat3D && <button type="button" onClick={() => retenter3D(n => n + 1)}>
                <IconeTabler nom="loader-2" /> Réessayer</button>}
            </p>}
            {aPreparer && <PreparerVue3D sections={sections} occupe={r.occupe} fige={r.publie} preparation={r.preparation}
              calques={calquesADecouper(carte, lu.couches, r.preparation?.etat === "hors-zone" ? r.preparation.calques : undefined)}
              nomDe={id => { const k = carte.couches.find(c => c.coucheId === id); return k ? nomDe(k) : id; }}
              nomCarte={nomCarteVue3D(r.nom, new Set())} superposition={etat.feuille?.gabarit !== "superposition"}
              preparer={() => { void r.preparerVue3D(lu.couches); }} ouvrirCalques={() => afficher("calques")} />}
            {plan.actif && !afficher3D && <h3><IconeTabler nom={plan.actif.icone}/>{plan.actif.titre}</h3>}
            <div className="gd-feuille" data-orientation={!afficher3D && valide ? etat.feuille?.orientation:undefined}
              data-position={!afficher3D && valide ? etat.feuille?.legende:undefined}>
            <div hidden={!!afficher3D}>
              <label><IconeTabler nom="focus-2"/><span>Cadre du diagramme</span> <select disabled={r.publie||r.occupe} value={mode} onChange={e => {
                const valeur = lireModeCadreDiagramme(e.target.value);
                if (valeur) r.modifier({...etat,mode:valeur});
              }}>{CADRES_DIAGRAMME.map(m => <option key={m} value={m}>{cadres.modes[m]}</option>)}</select></label>
              {!valide ? <p role="status">{plan.attente?"Vérification des sources":plan.motif??"Indisponible"}</p>
                : (dessin?.traces ?? traces).some(t => t.visible) || (dessin?.couches.length ?? lu.couches.size) > 0 || dessin?.relief
                ? <DessinDiagramme notes={notes} terrain={dessin?.relief ? plan.terrain : undefined} lu={lu}
                    etat={dessin ? {...etat, carte:{...carte,couches:dessin.couches}, traces:[...dessin.traces]} : etat} mode={mode} refuser={refuser} />
                : <p role="status">Aucune couche visible.</p>}
              {mode !== "rectangle" && <p>{cadres.avis}</p>}
            </div>
            {afficher3D && presentation && <Vue3D vue={scene3D} sections={sections} selection={selection?.objetId ?? null}
              nomDe={id => nomCouche(lu.couches.get(id)?.titre, id, true)}
              reperes={reperes3D} presentation={presentation} modifierPresentation={reglage => reglerEclatement({
                diagrammeId: scene3D.diagrammeId, revision: scene3D.revision, presentation: reglage,
              })}
              pointDeVue={vue3D}
              selectionner={selectionner3D} replier={motif => {
                signalerEchec(motif);
                choisirApercu("plan");
              }} />}
            {selection && <p role="status" data-gd-objet-selectionne>
              <span>{axono.objet}</span> <span translate="no">{selection.sourceObjetId}</span>
            </p>}
            <div hidden={!valide && !afficher3D}>
            {!!notes.visibles.length&&<LegendeAnnotations outils={notes}/>}
            {vue !== "calques" && !!legendes?.length && <button type="button" onClick={() => {
              const cible = legendes.some(k => k.coucheId === derniereCouche.current) ? derniereCouche.current : legendes[0]!.coucheId;
              afficher("calques");
              cibler(cible);
            }}><IconeTabler nom="arrow-left" /> Retour à la couche</button>}
            <SectionPliable nom="legende" sections={sections} avant={<IconeTabler nom="list-details"/>} titre="Légende" resume={resumeLegende}>
            <div className="gd-diagramme-legende">
              {traces.filter(t => t.visible).map(t => <span key={t.type}><i className={t.type} />{noms[t.type]}</span>)}
            </div>
            {!!legendes?.length && <PanneauLegende plierAuDela={6} couches={lu.couches} legendes={legendes} />}
            {!!plan.primitives?.terrain.length && plan.terrain && !afficher3D && <LegendeRelief terrain={plan.terrain}/>}
            </SectionPliable>
            {!!attributions.length && !(plan.actif && !afficher3D) && <p className="gd-discret" data-gd-attributions>
              <span>Attributions</span>{" : "}<span translate="no">{attributions.join(" ; ")}</span></p>}
            {plan.actif && !afficher3D && <CreditsPlan couches={plan.primitives?.couches??[]} lu={lu} terrain={plan.terrain}/>}
            </div></div>
          </>}
        </section>
        <aside>
          {(vue==="revisions"||r.conflit)&&<RevisionsDiagramme r={r} composition={composition} nomLu={nomLu}/>}
          {vue==="feuille"&&!r.conflit&&<fieldset className="gd-edition" disabled={r.publie||r.occupe}>
            <legend>Gabarits</legend>
            <MiseEnPage key={JSON.stringify([r.lecture?.id,r.lecture?.revision,etat.feuille])} plan={plan} feuille={etat.feuille} requis={etat.definition?.gabarit}
              appliquer={feuille=>{r.modifier(editerDiagramme(etat,{feuille}));relire(t=>t+1);}}/>
          </fieldset>}
          {enExport&&r.lecture&&lu&&<ExportDiagramme key={r.lecture.id+":"+r.lecture.revision}
            reference={{id:r.lecture.id,revision:r.lecture.revision}}
            calques={lignes.filter(k=>k.visible).map(k=>({coucheId:k.coucheId,titre:lu.couches.get(k.coucheId)?.titre??k.coucheId}))}
            fermer={()=>afficher("calques")} actualiser={()=>afficher("revisions")}/>}
          {enExportGlb&&r.lecture&&presentation&&<ExportDiagramme key={r.lecture.id+":"+r.lecture.revision+":glb"}
            reference={{id:r.lecture.id,revision:r.lecture.revision}} calques={[]}
            espacementGlb={presentation.actif?presentation.espacementM:0} vueGlb={vueDe(r.lecture)}
            fermer={fermerGlb} actualiser={()=>afficher("revisions")}/>}
          {vue==="annotations"&&!r.conflit&&<fieldset className="gd-edition" disabled={notes.lectureSeule||!lu}>
            <PanneauAnnotations outils={notes}/>
            <div className="gd-diagramme-actions">
              <button type="button" disabled={!r.h.passe.length} onClick={()=>r.modifier("annuler")}><IconeTabler nom="arrow-back-up"/> Annuler</button>
              <button type="button" disabled={!r.h.futur.length} onClick={()=>r.modifier("retablir")}><IconeTabler nom="arrow-forward-up"/> Rétablir</button>
            </div>
          </fieldset>}
          {vue!=="annotations"&&vue!=="feuille"&&vue!=="revisions"&&vue!=="export-glb"&&!r.conflit&&!enExport&&<fieldset className="gd-edition" disabled={r.publie||r.occupe}>
          <header><h3>Couches</h3><button type="button" disabled={!r.h.passe.length}
            onClick={() => r.modifier("annuler")}><IconeTabler nom="arrow-back-up" /> Annuler</button>
            <button type="button" disabled={!r.h.futur.length} onClick={()=>r.modifier("retablir")}>
              <span className="gd-retablir"><IconeTabler nom="arrow-back-up"/></span> Rétablir</button></header>
          {luAffiche && traces.map((trace, i) => {
            const editer = (t: Trace) => ajouter({ carte, traces: traces.map(v => v === trace ? t : v) });
            return <Reglage key={trace.type} bloque={!lu} nom={noms[trace.type]} {...trace} indice={i} total={traces.length}
              basculer={() => editer({ ...trace, visible: !trace.visible })}
              deplacer={() => ajouter({ carte, traces: [...traces].reverse() })}
              opacifier={opacite => editer({ ...trace, opacite })}>
              <details className="gd-source-version" data-gd-source-version={trace.type}>
                <summary><IconeTabler nom="file-description" /> <span>Révision de la zone</span> {luAffiche.zone.revision} <IconeTabler nom="chevron-down" /></summary>
                {cercleDeZone(luAffiche.zone) ? <span>{libelleCercle(cercleDeZone(luAffiche.zone)!)}</span> : <span translate="no">{luAffiche.zone.provenanceDetail?.replaceAll("\u2192", "/") || luAffiche.zone.provenance}</span>}
              </details>
            </Reglage>;
          })}
          {lignes.map((k, i) => {
            const source = lu?.couches.get(k.coucheId);
            const sourceAvant = luAffiche?.couches.get(k.coucheId);
            const proprietes = source ?? (sourceAvant?.version.id === k.versionId ? sourceAvant : undefined);
            return <Reglage key={k.coucheId} bloque={!lu} id={titre + k.coucheId} nom={nomDe(k)} {...k}
              indice={i} total={lignes.length} atteindre={() => { derniereCouche.current = k.coucheId; }} basculer={() => ajouter({ traces, carte: basculerVisibilite(carte, k.coucheId) })}
              deplacer={sens => ajouter({ traces, carte: deplacerCouche(carte, k.coucheId, sens) })}
              opacifier={valeur => ajouter({ traces, carte: definirOpacite(carte, k.coucheId, valeur) })}
              retirer={lignes.length > 1 && !etat.annotations?.some(a => a.coucheId === k.coucheId)
                ? () => { if (perteDe(k.coucheId)) confirmerRetrait(k.coucheId); else retirer(k.coucheId); } : undefined}>
              {lignes.length > 1 && etat.annotations?.some(a => a.coucheId === k.coucheId)
                && <p className="gd-discret">Retrait fermé : ce calque porte un repère.</p>}
              {retrait === k.coucheId && perteDe(k.coucheId) && <>
                <AvisPerteRecit perte={perteDe(k.coucheId)!} />
                <div className="gd-diagramme-actions">
                  <button type="button" onClick={() => confirmerRetrait(undefined)}><IconeTabler nom="arrow-left" /> Garder la couche</button>
                  <button type="button" onClick={() => retirer(k.coucheId)}><IconeTabler nom="trash" /> Retirer quand même</button>
                </div>
              </>}
              {proprietes&&<ProprietesCalque source={proprietes} k={k} carte={carte} changer={suivante=>{
                if(etat===courant.current)ajouter({traces,carte:suivante});
              }}/>}
              {source&&lu?.filtres.get(k.coucheId)?.length===0&&<p>Aucun objet pour ce filtre</p>}
              {!lu ? <span>{erreur || "Vérification des sources"}</span> :
                // Source, licence et version pliées par défaut (règle des cartes) : résumé d'une ligne, nom court et année.
                <details className="gd-source-version" data-gd-source-version={k.coucheId}>
                  <summary><IconeTabler nom="file-description" /> Source et version{" "}
                    <span className="gd-resume" translate="no">{source
                      ? resumeSource(source.version.source.producteur, source.version.source.titre, source.version.libelle)
                      : ""}</span> <IconeTabler nom="chevron-down" /></summary>
                  {source && <div translate="no">{source.version.source.titre} / {source.version.attribution} / {source.version.licence}</div>}
                  <span>{source ? "Version figée" : "Version demandée"}</span> {source?.version.libelle?.trim() && source.version.libelle.trim() !== k.versionId
                    ? <span translate="no">{source.version.libelle}</span> : <span>{libelleVersion(source?.version.libelle, k.versionId)}</span>}
                </details>}
            </Reglage>;
          })}
          <div className="gd-diagramme-avis"><IconeTabler nom="alert-circle" />
            <div><strong>Irradiation non évaluée</strong><br /><span>Aucune source radiométrique qualifiée pour ce diagramme.</span></div>
          </div>
          </fieldset>}
        </aside>
      </div>
      <ActionsDiagramme r={r} pret={!!lu&&valide&&!r.relecture&&!etat.preuveInvalidee} exporter={()=>afficher("export")} nomLu={nomLu}/>
      </>}
    </div>
  </dialog>;
}

function Reglage(p: {
  nom: string; id?: string; bloque?: boolean; visible: boolean; opacite: number; indice: number; total: number;
  basculer(): void; deplacer(sens: 1 | -1): void; opacifier(valeur: number): void; children: React.ReactNode;
  /** Le calque reçoit le focus : « Retour à la couche » y ramène. */
  atteindre?: () => void;
  /** Absent : dernier calque, ou calque qui porte un repère. */
  retirer?: (() => void) | undefined;
}) {
  const interrupteur = useRef<HTMLButtonElement>(null);
  const recentrer = useRef(false);
  function deplacer(sens: 1 | -1) {
    recentrer.current = true;
    p.deplacer(sens);
  }
  useLayoutEffect(() => {
    if (!recentrer.current) return;
    recentrer.current = false;
    interrupteur.current?.focus();
    interrupteur.current?.scrollIntoView({ block: "nearest" });
  }, [p.indice]);
  return <fieldset tabIndex={-1} disabled={p.bloque} onFocus={p.atteindre} data-gd-reglage={p.id ? "carte" : "zone"}>
    <legend translate={p.id ? "no" : undefined}>{p.nom}</legend>
    <div className="gd-details-calque">{p.children}</div>
    <div className="gd-diagramme-actions">
      <button ref={interrupteur} id={p.id} type="button" onClick={p.basculer} aria-pressed={p.bloque ? undefined : p.visible} aria-label="Afficher la couche">
        <IconeTabler nom={p.visible ? "eye" : "eye-off"} /></button>
      <button type="button" aria-label="Monter la couche" disabled={p.indice === 0} onClick={() => deplacer(1)}><IconeTabler nom="arrow-up" /></button>
      <button type="button" aria-label="Descendre la couche" disabled={p.indice === p.total - 1} onClick={() => deplacer(-1)}><IconeTabler nom="arrow-down" /></button>
      {p.id && <button type="button" aria-label="Retirer la couche" disabled={!p.retirer} onClick={p.retirer}><IconeTabler nom="trash" /></button>}
      <span>{p.bloque ? "Indisponible" : p.visible ? "Visible" : "Masquée"}</span>
    </div>
    <label><span>Opacité</span><input type="range" min="0" max="100" value={Math.round(p.opacite * 100)}
      disabled={!p.visible} onChange={e => p.opacifier(e.currentTarget.valueAsNumber / 100)} />
      <output>{Math.round(p.opacite * 100) + (document.documentElement.lang.startsWith("en") ? "%" : "\u00a0%")}</output></label>
  </fieldset>;
}

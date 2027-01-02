import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  RevisionEtudeSchema,
  type IntentionComparaison,
  selectionDuContexteStudio05,
  type SaisieLimiteEmprise,
  type RevisionEtude,
  type SelectionContexteStudio05,
} from "@parcours/domain-model";
import { Icon } from "../../../components/Icon";
import { ApiError, apiRequest } from "../../../lib/api";
import type { EnregistrementEtude } from "./CriteresEtPoids";
import { lireComparaisonRevision, lireComparaisonServeur, type ComparaisonServeur } from "./comparaison-client";
import { cadrageRetrouve } from "../../../lib/cadrage-studio05";
import { adresseAnalyse, PARAMETRE_ETUDE } from "./navigation";
import { MComparaison, MESSAGES_PERSISTANCE as M } from "./messages";
import { ouvrirEtudes, statutEtudes } from "./etats-sections";
import { configurationAEnregistrer, configurationTravailEtude, lireBrouillonEtude, siteCouvert, type BrouillonEtude } from "./references-etude";
import type { SaisieCriteres } from "./saisie-criteres";
import type { SaisieLimite } from "./limite-emprise";
import type { SaisieOmbres } from "./ombres";
import { fondDe, FOND_VIERGE, sansReprise, signature } from "./travail-garde";
import { ScenariosSite } from "./ScenariosSite";
import type { RefusSignales } from "./demande-courante";
import { lancerMesures, type MesureDemandee } from "./variantes-client";

const API_ETUDES = "/studio05/api/studies";

interface Version {
  id: string;
  revision: number;
}

export interface VersionLiee extends Version {
  sources: RevisionEtude[];
  historique?: true;
}

interface EntreeListe extends Version {
  nom: string;
}

interface EtudeReprise extends Omit<VersionLiee, "historique"> {
  configuration: BrouillonEtude;
  contexteIndisponible?: boolean;
  /** Noms du site et des zones du contexte, servis au seul propriétaire pour l'aperçu ; jamais enregistrés. */
  nomsContexte?: Readonly<Record<string, string>>;
}

/** Noms lus tels quels, bornés ; une valeur illisible est ignorée (l'aperçu garde alors le seul libellé du rôle). */
function lireNomsContexte(valeur: unknown): Record<string, string> | undefined {
  if (!objet(valeur)) return undefined;
  const noms: Record<string, string> = {};
  for (const [id, nom] of Object.entries(valeur).slice(0, 10)) {
    if (typeof nom === "string" && nom.trim() && nom.length <= 500 && id.length <= 200) noms[id] = nom;
  }
  return noms;
}

interface RevisionExportable extends EtudeReprise {
  comparaison?: ComparaisonServeur;
}

interface EtudeOuverte extends EtudeReprise {
  historique: boolean;
}

interface ActionEnCours {
  type: "lecture" | "ecriture";
  controleur: AbortController;
}

interface DemandeEcriture {
  signature: string;
  id: string;
}

/** Ce que le panneau doit retrouver quand Studio 05 est quitté puis rouvert avec un travail non enregistré. */
export interface EtatPersistance {
  etude: EtudeOuverte | null;
  instantane: string | null;
  fondEnregistre: string;
  conflit: boolean;
  /** Dernière demande sans réponse : la renvoyer telle quelle ne crée rien en double. */
  demande: RefObject<DemandeEcriture | null>;
}

type Liste = { etat: "chargement" | "erreur" } | { etat: "prete"; etudes: EntreeListe[] };

function objet(valeur: unknown): valeur is Record<string, unknown> {
  return valeur !== null && typeof valeur === "object" && !Array.isArray(valeur);
}

function lireVersion(valeur: unknown): Version {
  if (!objet(valeur) || typeof valeur.id !== "string" || !/^[1-9]\d{0,17}$/.test(valeur.id) ||
      typeof valeur.revision !== "number" || !Number.isSafeInteger(valeur.revision) || valeur.revision < 1) {
    throw new Error(M.etudeIndisponible);
  }
  return { id: valeur.id, revision: valeur.revision };
}

function lireEtude(valeur: unknown): EtudeReprise {
  if (!objet(valeur)) throw new Error(M.etudeIndisponible);
  const configuration = lireBrouillonEtude(valeur.configuration);
  const sources = RevisionEtudeSchema.array().parse(valeur.sources);
  const contexteIndisponible = valeur.contexteIndisponible === true;
  if (!siteCouvert(configuration.referenceSite, sources) ||
      (contexteIndisponible && configuration.schema === "studio05-brouillon/2")) {
    throw new Error(M.etudeIndisponible);
  }
  return {
    ...lireVersion(valeur), configuration, sources,
    ...(contexteIndisponible ? { contexteIndisponible: true } : {}),
    ...(lireNomsContexte(valeur.nomsContexte) ? { nomsContexte: lireNomsContexte(valeur.nomsContexte) } : {}),
  };
}

function cheminEtude(id: string): string {
  return API_ETUDES + "/" + encodeURIComponent(id);
}

export async function lireRevisionExportable(cible: Version, signal: AbortSignal): Promise<RevisionExportable> {
  const chemin = cheminEtude(cible.id) + "/versions/" + cible.revision + "/export";
  const valeur = await apiRequest<unknown>(chemin, { cache: "no-store", signal });
  if (!objet(valeur)) throw new Error(M.etudeIndisponible);
  const revision = lireEtude(valeur);
  if (revision.id !== cible.id || revision.revision !== cible.revision || revision.contexteIndisponible) {
    throw new Error(M.etudeIndisponible);
  }
  const comparaison = lireComparaisonServeur(valeur.comparaison);
  return comparaison === undefined ? revision : { ...revision, comparaison };
}

function lireListe(valeur: unknown): EntreeListe[] {
  if (!objet(valeur) || !Array.isArray(valeur.studies)) throw new Error(M.erreurListe);
  return valeur.studies.map(etude => {
    if (!objet(etude) || typeof etude.nom !== "string") throw new Error(M.erreurListe);
    return { ...lireVersion(etude), nom: etude.nom };
  });
}

function resumeCadrage(cadre: BrouillonEtude["cadre"]): string {
  return [cadre.nom, cadre.question, cadre.territoire, cadre.phase, cadre.scenario].filter(Boolean).join(" / ");
}

/** Critères modifiés dans Comparer, à enregistrer avec l'étude. */
export interface CriteresAEnregistrer {
  saisie: SaisieCriteres;
  /** `undefined` : un critère est à corriger, rien ne s'enregistre. */
  intention: IntentionComparaison | null | undefined;
}

/** Limite d'emprise modifiée dans Analyser ; `limite` : `null` la retire, `undefined` dit qu'un champ est à corriger. */
export interface LimiteAEnregistrer { saisie: SaisieLimite; limite: SaisieLimiteEmprise | null | undefined }

export function PersistanceEtude({
  configuration, sources, selectionContexte, contexteModifie, contexteIndisponible, criteres, limite, ombresACompleter, mesures, signalerRefus,
  lier, restaurer, confirmerContexte, confirmerCriteres, confirmerLimite, signaler, commande, visible, repris, etat,
}: {
  configuration: BrouillonEtude;
  sources: RevisionEtude[];
  selectionContexte: SelectionContexteStudio05 | null;
  contexteModifie: boolean;
  contexteIndisponible: boolean;
  /** `null` : critères inchangés, le serveur reprend ceux de la révision précédente. */
  criteres: CriteresAEnregistrer | null;
  /** `null` : limite inchangée, le serveur garde celle de la révision précédente. */
  limite: LimiteAEnregistrer | null;
  /** Récepteur ou obstacle à compléter dans Analyser : rien ne s'enregistre sans lui. `null` : rien à compléter. */
  ombresACompleter: SaisieOmbres | null;
  /** Mesures à lancer sur la révision courante avant de créer celle qui les scelle. */
  mesures: readonly MesureDemandee[];
  /** Refus des mesures, rattachés à l'étude qui les a rendus (une étude quittée n'y passe jamais). */
  signalerRefus: (signales: RefusSignales) => void;
  /** `formulaire` : celui que l'étude enregistrée porte. Rend ce qu'il faut dire d'un cadrage retrouvé, sinon `null`. */
  lier: (version: VersionLiee, formulaire: BrouillonEtude["cadre"], ouverture: boolean) => string | null;
  restaurer: (configuration: BrouillonEtude, sources: RevisionEtude[], contexteIndisponible: boolean, nomsContexte?: Readonly<Record<string, string>>) => void;
  confirmerContexte: (selection: SelectionContexteStudio05 | null) => void;
  confirmerCriteres: (enregistree: SaisieCriteres) => void;
  confirmerLimite: (enregistree: SaisieLimite) => void;
  signaler: (etat: EnregistrementEtude) => void;
  /** « Enregistrer » de l'onglet Comparer : la même action que celle du panneau. */
  commande: RefObject<(() => void) | null>;
  visible: boolean;
  /** Travail non enregistré retrouvé à la réouverture de l'écran. */
  repris: EtatPersistance | null;
  etat: RefObject<EtatPersistance | null>;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [liste, setListe] = useState<Liste>({ etat: "chargement" });
  const [generationListe, setGenerationListe] = useState(0);
  const [selection, setSelection] = useState(repris?.etude?.id ?? "");
  const [tetes, setTetes] = useState<Record<string, number>>({});
  const [revisionHistorique, setRevisionHistorique] = useState("");
  const [etude, setEtude] = useState<EtudeOuverte | null>(repris?.etude ?? null);
  const [apercu, setApercu] = useState<EtudeOuverte | null>(null);
  const [instantane, setInstantane] = useState<string | null>(repris?.instantane ?? null);
  const [fondEnregistre, setFondEnregistre] = useState(repris?.fondEnregistre ?? FOND_VIERGE);
  const [occupe, setOccupe] = useState(false);
  const [conflit, setConflit] = useState(repris?.conflit ?? false);
  const [message, setMessage] = useState<string | null>(null);
  const panneau = useRef<HTMLDetailsElement>(null);
  const actionEnCours = useRef<ActionEnCours | null>(null);
  const demande = useRef<DemandeEcriture | null>(repris?.demande.current ?? null);
  const empreinteEtude = signature({ configuration, sources, selectionContexte, contexteIndisponible });
  const fond = fondDe({ configuration, sources, selectionContexte, contexteIndisponible });
  const empreinteBrouillon = empreinteEtude + (criteres ? signature([criteres.saisie.lignes, criteres.saisie.variantes]) : "") + (limite ? signature(limite.saisie) : "")
    + (ombresACompleter ? signature(ombresACompleter) : "");
  const courant = useRef({ empreinteBrouillon, visible });

  const annulerLecture = useCallback(() => {
    const action = actionEnCours.current;
    if (action?.type !== "lecture") return;
    actionEnCours.current = null;
    action.controleur.abort();
    setOccupe(false);
  }, []);

  useLayoutEffect(() => {
    courant.current = { empreinteBrouillon, visible };
    if (!visible) annulerLecture();
  }, [empreinteBrouillon, visible, annulerLecture]);

  useLayoutEffect(() => () => actionEnCours.current?.controleur.abort(), []);

  useEffect(() => {
    if (!visible || !ouvert) return;
    const controleur = new AbortController();
    setListe({ etat: "chargement" });
    void apiRequest<unknown>(API_ETUDES, { cache: "no-store", signal: controleur.signal })
      .then(lireListe)
      .then(etudes => {
        if (!controleur.signal.aborted) setListe({ etat: "prete", etudes });
      })
      .catch(() => {
        if (!controleur.signal.aborted) setListe({ etat: "erreur" });
      });
    return () => controleur.abort();
  }, [visible, ouvert, generationListe]);

  async function executer(
    type: ActionEnCours["type"],
    action: (signal: AbortSignal) => Promise<void>,
    signaler: (erreur: unknown) => void,
  ) {
    if (actionEnCours.current) return;
    const controleur = new AbortController();
    const enCours = { type, controleur };
    actionEnCours.current = enCours;
    setOccupe(true);
    setMessage(null);
    try {
      await action(controleur.signal);
    } catch (erreur) {
      if (!controleur.signal.aborted) signaler(erreur);
    } finally {
      if (actionEnCours.current === enCours) {
        actionEnCours.current = null;
        if (!controleur.signal.aborted) setOccupe(false);
      }
    }
  }

  function retenirTete({ id, revision }: Version) {
    setTetes(tetes => (tetes[id] ?? 0) >= revision ? tetes : { ...tetes, [id]: revision });
  }

  function reprendre(lecture: EtudeOuverte) {
    const reprise = {
      ...lecture.configuration,
      formulaire: lecture.configuration.formulaire ?? lecture.configuration.cadre,
    };
    const contexteIndisponible = lecture.contexteIndisponible === true;
    const selectionContexte = reprise.schema === "studio05-brouillon/2" && reprise.contexteSite
      ? selectionDuContexteStudio05(reprise.contexteSite)
      : null;
    restaurer(reprise, lecture.sources, contexteIndisponible, lecture.nomsContexte);
    setEtude(lecture);
    const retrouve = lier({
      id: lecture.id, revision: lecture.revision, sources: lecture.sources,
      ...(lecture.historique ? { historique: true } : {}),
    }, reprise.formulaire, true);
    setApercu(null);
    const contenu = { configuration: configurationTravailEtude(reprise), sources: lecture.sources, selectionContexte, contexteIndisponible };
    setInstantane(signature(contenu));
    setFondEnregistre(fondDe(contenu));
    setSelection(lecture.id);
    setConflit(false);
    setMessage(retrouve);
    demande.current = null;
  }

  function ouvrir(id: string, revision?: number) {
    if (!id) return;
    const avant = courant.current.empreinteBrouillon;
    const chemin = cheminEtude(id);
    const historique = revision !== undefined;
    void executer("lecture", async signal => {
      const valeur = await apiRequest<unknown>(
        historique ? chemin + "/versions/" + revision : chemin,
        { cache: "no-store", signal },
      );
      if (signal.aborted || !panneau.current?.open) return;
      if (!courant.current.visible || avant !== courant.current.empreinteBrouillon) {
        setMessage(M.erreurLecture);
        return;
      }
      const lecture = { ...lireEtude(valeur), historique };
      if (lecture.id !== id || (historique && lecture.revision !== revision)) {
        throw new Error(M.etudeIndisponible);
      }
      if (!historique) retenirTete(lecture);
      if (conflit) {
        setApercu(lecture);
        return;
      }
      reprendre(lecture);
    }, erreur => {
      setMessage(erreur instanceof ApiError && (erreur.status === 404 || erreur.status === 422)
        ? (cadrageRetrouve(id) ? M.etudeIndisponibleTexteGarde : M.etudeIndisponible) : M.erreurLecture);
    });
  }

  // Adresse qui nomme une étude : elle s'ouvre comme par « Ouvrir », une seule fois.
  const { search } = useLocation();
  const naviguer = useNavigate();
  const aOuvrir = new URLSearchParams(search).get(PARAMETRE_ETUDE);
  useEffect(() => {
    if (!visible || !aOuvrir || !panneau.current) return;
    naviguer(adresseAnalyse("cadrer"), { replace: true });
    panneau.current.open = true;
    setSelection(aOuvrir);
    ouvrir(aOuvrir);
  }, [visible, aOuvrir]);

  function enregistrer(copie: boolean, depuisComparer = false) {
    if (!copie && (conflit || etude?.historique)) return;
    if (!siteCouvert(configuration.referenceSite, sources)) {
      setMessage(M.referenceSiteAQualifier);
      return;
    }
    if (copie && contexteIndisponible) {
      setMessage(M.referenceIndisponible);
      return;
    }
    if (criteres && criteres.intention === undefined) {
      setMessage(MComparaison.criteres.corrigerDansComparer);
      return;
    }
    if (!copie && limite && limite.limite === undefined) {
      setMessage(M.corrigerLimite);
      return;
    }
    if (ombresACompleter) {
      setMessage(M.completerObstacles);
      return;
    }
    const cible = copie ? null : etude;
    const origine = copie && !criteres ? etude : null;
    const precedente = etude ? configurationTravailEtude(etude.configuration) : null;
    const contenu = {
      configuration: configurationAEnregistrer(precedente, configuration),
      sources,
      selectionContexte: copie ? selectionContexte ?? undefined : contexteModifie ? selectionContexte : undefined,
      ...(criteres ? { comparaison: criteres.intention } : {}),
      ...(cible && limite ? { limiteEmprise: limite.limite } : {}),
    };
    const cibleId = cible?.id;
    const chemin = cibleId === undefined ? API_ETUDES : cheminEtude(cibleId);
    const cle = signature({ chemin, revision: cible?.revision, contenu });
    // Ce que l'étude porte une fois enregistrée : la reprise de l'estimation est faite, elle n'est plus demandée.
    const avant = signature({ configuration, sources, selectionContexte: sansReprise(selectionContexte), contexteIndisponible });
    // Une mesure porte sur la zone d'étude enregistrée : une zone modifiée attend d'abord sa révision.
    const aLancer = cible && !contexteModifie && (criteres || depuisComparer) ? mesures : [];
    void executer("ecriture", async signal => {
      // Une copie garde les critères de l'étude dupliquée. Le serveur ne les reprend de lui-même que pour une révision.
      const lue = origine ? await lireComparaisonRevision(origine, signal) : null;
      if (signal.aborted) return;
      if (lue?.etat === "occultee") {
        setMessage(MComparaison.criteres.copieSansDroit);
        return;
      }
      if (cible && aLancer.length) {
        const refus = await lancerMesures(cible, aLancer, signal);
        if (signal.aborted) return;
        signalerRefus({ etude: cible.id, refus });
      }
      const comparaisonCopiee = lue?.etat === "scellee" ? { comparaison: lue.sceau.intention } : {};
      const precedente = demande.current;
      const id = precedente?.signature === cle ? precedente.id : crypto.randomUUID();
      demande.current = { id, signature: cle };
      const reponse = await apiRequest<unknown>(chemin, {
        method: cible ? "PUT" : "POST",
        cache: "no-store",
        signal,
        body: JSON.stringify(cible
          ? { ...contenu, requestId: id, expectedRevision: cible.revision }
          : { ...contenu, ...comparaisonCopiee, creationId: id }),
      });
      if (signal.aborted) return;
      const version = lireVersion(reponse);
      if (cible && (version.id !== cible.id || version.revision !== cible.revision + 1)) {
        throw new Error(M.erreurEnregistrement);
      }
      demande.current = null;
      setEtude({ ...version, configuration: contenu.configuration, sources: contenu.sources, historique: false });
      lier({ ...version, sources: contenu.sources }, contenu.configuration.formulaire ?? contenu.configuration.cadre, false);
      confirmerContexte(selectionContexte);
      if (criteres) confirmerCriteres(criteres.saisie);
      if (cible && limite) confirmerLimite(limite.saisie);
      setApercu(null);
      retenirTete(version);
      setInstantane(avant);
      setFondEnregistre(fond);
      setConflit(false);
      setSelection(version.id);
      setRevisionHistorique("");
      setGenerationListe(generation => generation + 1);
      // Les mesures appartiennent à l'étude qui les a faites : une copie garde ses critères et se mesure de nouveau.
      if (copie && (criteres?.intention ?? (lue?.etat === "scellee" ? lue.sceau.intention : null))?.criteres.length) setMessage(M.copieAMesurer);
    }, erreur => {
      if (erreur instanceof ApiError && erreur.status === 409) {
        demande.current = null;
        setConflit(true);
        setMessage(M.conflit);
        if (cible && objet(erreur.body) && typeof erreur.body.revision === "number"
            && Number.isSafeInteger(erreur.body.revision) && erreur.body.revision > 0) {
          retenirTete({ id: cible.id, revision: erreur.body.revision });
        }
        setGenerationListe(generation => generation + 1);
      } else if (erreur instanceof ApiError && erreur.status >= 400 && erreur.status < 500) {
        demande.current = null;
        setMessage(erreur.code === "limit_document_unavailable" ? M.limiteDocumentIndisponible : M.refusEnregistrement);
      } else {
        setMessage(M.erreurEnregistrement);
      }
    });
  }

  const historique = etude?.historique === true;
  useLayoutEffect(() => {
    commande.current = () => enregistrer(false, true);
    return () => { commande.current = null; };
  });
  const revisionEnregistree = etude?.revision ?? null;
  const modifiee = revisionEnregistree !== null && (conflit || instantane !== empreinteBrouillon);
  const fondModifie = fond !== fondEnregistre;
  useEffect(() => {
    signaler({ message, occupe, bloque: conflit || historique, ancienne: historique, revision: revisionEnregistree, modifiee, fondModifie });
  }, [signaler, message, occupe, conflit, historique, revisionEnregistree, modifiee, fondModifie]);
  // Avant l'effet de la page, qui garde le travail entier.
  useLayoutEffect(() => { etat.current = { etude, instantane, fondEnregistre, conflit, demande }; });

  const etudes = liste.etat === "prete" ? liste.etudes : [];
  const selectionnee = etudes.find(item => item.id === selection);
  const numeroLu = Number(revisionHistorique);
  const revisionMax = Math.max(selectionnee?.revision ?? 0, tetes[selection] ?? 0);
  const historiqueValide = revisionMax > 0 && /^[1-9]\d*$/.test(revisionHistorique)
    && Number.isSafeInteger(numeroLu) && numeroLu <= revisionMax;
  const statutBrouillon = conflit ? M.conflit : instantane === empreinteBrouillon ? M.enregistre : M.brouillon;
  const statut = statutEtudes(message, occupe, statutBrouillon);
  // Relecture du 22.12.2026 : un échec arrivé pendant que la section est repliée l'ouvre ; le résumé le dit aussi.
  useEffect(() => {
    if (ouvrirEtudes(message) && panneau.current) panneau.current.open = true;
  }, [message]);

  return (
    <section hidden={!visible}>
      {/* Même style que les autres sections pliées (22.12.2026) ; le résumé dit l'état du brouillon. */}
      <details ref={panneau} className="as-section-pliee" data-etudes-section="" onToggle={event => {
        const ouvert = event.currentTarget.open;
        setOuvert(ouvert);
        if (!ouvert) {
          annulerLecture();
          setApercu(null);
        }
      }}>
        <summary>
          <Icon name="chevron-right" size={16} />
          <span className="as-section-titre">{M.etudes}</span>
          {/* La suite d'une duplication se lit près d'« Enregistrer » ; le résumé garde l'état du brouillon. */}
          <span className="as-section-ligne as-section-ligne-entiere">{message === M.copieAMesurer ? statutBrouillon : statut}</span>
        </summary>
        <fieldset disabled={occupe}>
          <label>
            {M.choisir}
            <select
              aria-label={M.choisir}
              value={selection}
              onChange={event => {
                setSelection(event.target.value);
                setRevisionHistorique("");
              }}
            >
              <option value="">{M.choisir}</option>
              {etudes.map(item => (
                <option key={item.id} value={item.id} translate={item.nom ? "no" : undefined}>
                  {item.nom || M.sansTitre}
                </option>
              ))}
            </select>
          </label>
          {liste.etat === "chargement" && <p>{M.chargement}</p>}
          {liste.etat === "erreur" && (
            <p>
              <span>{M.erreurListe}</span>{" "}
              <button type="button" onClick={() => setGenerationListe(generation => generation + 1)}>{M.reessayer}</button>
            </p>
          )}
          <button type="button" disabled={!revisionMax} onClick={() => ouvrir(selection)}>{M.ouvrir}</button>
          {revisionMax > 0 && (
            <fieldset>
              <legend>{M.historique}</legend>
              <label>
                {M.revision}
                <input
                  type="number"
                  min={1}
                  max={revisionMax}
                  value={revisionHistorique}
                  onChange={event => setRevisionHistorique(event.target.value)}
                />
              </label>
              <button type="button" disabled={!historiqueValide} onClick={() => ouvrir(selection, numeroLu)}>{M.ouvrir}</button>
            </fieldset>
          )}
          {apercu && (
            <article aria-label={M.lectureSeule}>
              <h3>{M.lectureSeule} / {M.revision} {apercu.revision}</h3>
              <dl>
                <dt>{M.cadrage}</dt>
                <dd translate="no">{resumeCadrage(apercu.configuration.cadre)}</dd>
                {apercu.configuration.formulaire && (
                  <>
                    <dt>{M.brouillon}</dt>
                    <dd translate="no">{resumeCadrage(apercu.configuration.formulaire)}</dd>
                  </>
                )}
              </dl>
              <button type="button" onClick={() => enregistrer(true)}>{M.dupliquer}</button>
              <button type="button" onClick={() => reprendre(apercu)}>{M.abandonnerSaisie}</button>
              <button type="button" data-contexte="formulaire" onClick={() => setApercu(null)}>{M.annuler}</button>
            </article>
          )}
          <div>
            {etude && (
              <p>
                {etude.configuration.cadre.nom
                  ? <strong translate="no">{etude.configuration.cadre.nom}</strong>
                  : <strong>{M.sansTitre}</strong>}
                {" / "}{M.revision} {etude.revision}
              </p>
            )}
            <button type="button" className="as-primary" disabled={conflit || etude?.historique} onClick={() => enregistrer(false)}>
              {M.enregistrer}
            </button>
            {!apercu && (conflit || etude?.historique) && <button type="button" onClick={() => enregistrer(true)}>{M.dupliquer}</button>}
            <p role="status">{statut}</p>
          </div>
          {etude && !etude.historique && (
            <ScenariosSite key={etude.id + "/" + etude.revision} etude={{ id: etude.id, revision: etude.revision }}
              enregistree={!conflit && instantane === empreinteBrouillon} />
          )}
        </fieldset>
      </details>
    </section>
  );
}

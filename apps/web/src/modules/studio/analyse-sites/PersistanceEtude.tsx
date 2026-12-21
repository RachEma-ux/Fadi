import { ProjetEtude } from "./ProjetEtude";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  RevisionEtudeSchema,
  selectionDuContexteStudio05,
  type RevisionEtude,
  type SelectionContexteStudio05,
} from "@parcours/domain-model";
import { ApiError, apiRequest } from "../../../lib/api";
import { MESSAGES_PERSISTANCE as M } from "./messages";
import { configurationTravailEtude, lireBrouillonEtude, siteCouvert, type BrouillonEtude } from "./references-etude";

const API_ETUDES = "/studio05/api/studies";

interface Version {
  id: string;
  revision: number;
}

export interface VersionLiee extends Version {
  sources: RevisionEtude[];
}

interface EntreeListe extends Version {
  nom: string;
}

interface EtudeReprise extends VersionLiee {
  configuration: BrouillonEtude;
  contexteIndisponible?: boolean;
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
  };
}

function cheminEtude(id: string): string {
  return API_ETUDES + "/" + encodeURIComponent(id);
}

export async function lireRevisionExportable(cible: Version, signal: AbortSignal): Promise<EtudeReprise> {
  const chemin = cheminEtude(cible.id) + "/versions/" + cible.revision + "/export";
  const revision = lireEtude(await apiRequest<unknown>(chemin, { cache: "no-store", signal }));
  if (revision.id !== cible.id || revision.revision !== cible.revision || revision.contexteIndisponible) {
    throw new Error(M.etudeIndisponible);
  }
  return revision;
}

function lireListe(valeur: unknown): EntreeListe[] {
  if (!objet(valeur) || !Array.isArray(valeur.studies)) throw new Error(M.erreurListe);
  return valeur.studies.map(etude => {
    if (!objet(etude) || typeof etude.nom !== "string") throw new Error(M.erreurListe);
    return { ...lireVersion(etude), nom: etude.nom };
  });
}

// JSONB peut changer l'ordre des clés sans modifier le brouillon.
function signature(valeur: unknown): string {
  return JSON.stringify(valeur, (_cle, champ: unknown) => {
    if (!objet(champ)) return champ;
    return Object.fromEntries(Object.keys(champ).sort().map(cle => [cle, champ[cle]]));
  });
}

function resumeCadrage(cadre: BrouillonEtude["cadre"]): string {
  return [cadre.nom, cadre.question, cadre.territoire, cadre.phase, cadre.scenario].filter(Boolean).join(" / ");
}

export function PersistanceEtude({
  configuration, sources, selectionContexte, contexteModifie, contexteIndisponible,
  lier, restaurer, confirmerContexte, visible,
}: {
  configuration: BrouillonEtude;
  sources: RevisionEtude[];
  selectionContexte: SelectionContexteStudio05 | null;
  contexteModifie: boolean;
  contexteIndisponible: boolean;
  lier: (version: VersionLiee) => void;
  restaurer: (configuration: BrouillonEtude, sources: RevisionEtude[], contexteIndisponible: boolean) => void;
  confirmerContexte: (selection: SelectionContexteStudio05 | null) => void;
  visible: boolean;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [liste, setListe] = useState<Liste>({ etat: "chargement" });
  const [generationListe, setGenerationListe] = useState(0);
  const [selection, setSelection] = useState("");
  const [tetes, setTetes] = useState<Record<string, number>>({});
  const [revisionHistorique, setRevisionHistorique] = useState("");
  const [etude, setEtude] = useState<EtudeOuverte | null>(null);
  const [apercu, setApercu] = useState<EtudeOuverte | null>(null);
  const [instantane, setInstantane] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [conflit, setConflit] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const panneau = useRef<HTMLDetailsElement>(null);
  const actionEnCours = useRef<ActionEnCours | null>(null);
  const demande = useRef<DemandeEcriture | null>(null);
  const empreinteBrouillon = signature({ configuration, sources, selectionContexte, contexteIndisponible });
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
    restaurer(reprise, lecture.sources, contexteIndisponible);
    setEtude(lecture);
    lier({ id: lecture.id, revision: lecture.revision, sources: lecture.sources });
    setApercu(null);
    setInstantane(signature({
      configuration: configurationTravailEtude(reprise), sources: lecture.sources,
      selectionContexte, contexteIndisponible,
    }));
    setSelection(lecture.id);
    setConflit(false);
    setMessage(null);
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
      setMessage(erreur instanceof ApiError && (erreur.status === 404 || erreur.status === 422) ? M.etudeIndisponible : M.erreurLecture);
    });
  }

  function enregistrer(copie: boolean) {
    if (!copie && (conflit || etude?.historique)) return;
    if (!siteCouvert(configuration.referenceSite, sources)) {
      setMessage(M.referenceSiteAQualifier);
      return;
    }
    if (copie && contexteIndisponible) {
      setMessage(M.referenceIndisponible);
      return;
    }
    const cible = copie ? null : etude;
    const precedente = etude ? configurationTravailEtude(etude.configuration) : null;
    const contenu = {
      configuration: { ...precedente, ...configuration },
      sources,
      selectionContexte: copie ? selectionContexte ?? undefined : contexteModifie ? selectionContexte : undefined,
    };
    const cibleId = cible?.id;
    const chemin = cibleId === undefined ? API_ETUDES : cheminEtude(cibleId);
    const cle = signature({ chemin, revision: cible?.revision, contenu });
    const avant = empreinteBrouillon;
    void executer("ecriture", async signal => {
      const precedente = demande.current;
      const id = precedente?.signature === cle ? precedente.id : crypto.randomUUID();
      demande.current = { id, signature: cle };
      const reponse = await apiRequest<unknown>(chemin, {
        method: cible ? "PUT" : "POST",
        cache: "no-store",
        signal,
        body: JSON.stringify(cible
          ? { ...contenu, requestId: id, expectedRevision: cible.revision }
          : { ...contenu, creationId: id }),
      });
      if (signal.aborted) return;
      const version = lireVersion(reponse);
      if (cible && (version.id !== cible.id || version.revision !== cible.revision + 1)) {
        throw new Error(M.erreurEnregistrement);
      }
      demande.current = null;
      setEtude({ ...version, configuration: contenu.configuration, sources: contenu.sources, historique: false });
      lier({ ...version, sources: contenu.sources });
      confirmerContexte(selectionContexte);
      setApercu(null);
      retenirTete(version);
      setInstantane(avant);
      setConflit(false);
      setSelection(version.id);
      setRevisionHistorique("");
      setGenerationListe(generation => generation + 1);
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
        setMessage(M.refusEnregistrement);
      } else {
        setMessage(M.erreurEnregistrement);
      }
    });
  }

  const etudes = liste.etat === "prete" ? liste.etudes : [];
  const selectionnee = etudes.find(item => item.id === selection);
  const numeroLu = Number(revisionHistorique);
  const revisionMax = Math.max(selectionnee?.revision ?? 0, tetes[selection] ?? 0);
  const historiqueValide = revisionMax > 0 && /^[1-9]\d*$/.test(revisionHistorique)
    && Number.isSafeInteger(numeroLu) && numeroLu <= revisionMax;
  const statutBrouillon = conflit ? M.conflit : instantane === empreinteBrouillon ? M.enregistre : M.brouillon;
  const statut = message ?? (occupe ? M.operation : statutBrouillon);

  return (
    <section hidden={!visible}>
      <details ref={panneau} onToggle={event => {
        const ouvert = event.currentTarget.open;
        setOuvert(ouvert);
        if (!ouvert) {
          annulerLecture();
          setApercu(null);
        }
      }}>
        <summary>{M.etudes}</summary>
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
              <button type="button" onClick={() => setApercu(null)}>{M.annuler}</button>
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
        </fieldset>
        {visible && ouvert && etude && !occupe && !apercu && !conflit && !etude.historique
          && instantane === empreinteBrouillon && selection === etude.id && revisionMax === etude.revision && (
          <ProjetEtude key={etude.id + "/" + etude.revision} chemin={cheminEtude(etude.id)}
            avancer={revision => {
              const version = { id: etude.id, revision };
              retenirTete(version);
              setEtude({ ...etude, revision });
              lier({ ...version, sources: etude.sources });
              setGenerationListe(generation => generation + 1);
            }}
            revision={etude.revision} nom={etude.configuration.cadre.nom || M.sansTitre}
            fermer={() => {
              if (panneau.current) {
                panneau.current.open = false;
                panneau.current.querySelector("summary")?.focus();
              }
            }} />
        )}
      </details>
    </section>
  );
}

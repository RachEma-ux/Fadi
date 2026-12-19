import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  lireConfigurationStudio05,
  RevisionEtudeSchema,
  type ConfigurationStudio05,
  type RevisionEtude,
} from "@parcours/domain-model";
import { ApiError, apiRequest } from "../../../lib/api";
import { MESSAGES_PERSISTANCE as M } from "./messages";

const API_ETUDES = "/studio05/api/studies";

interface Version {
  id: string;
  revision: number;
}

interface EntreeListe extends Version {
  nom: string;
}

interface EtudeOuverte extends Version {
  configuration: ConfigurationStudio05;
  sources: RevisionEtude[];
  historique: boolean;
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
  if (!objet(valeur) || typeof valeur.id !== "string" || valeur.id.length === 0 ||
      typeof valeur.revision !== "number" || !Number.isSafeInteger(valeur.revision) || valeur.revision < 1) {
    throw new Error(M.etudeIndisponible);
  }
  return { id: valeur.id, revision: valeur.revision };
}

function lireEtude(valeur: unknown, historique: boolean): EtudeOuverte {
  if (!objet(valeur)) throw new Error(M.etudeIndisponible);
  return {
    ...lireVersion(valeur),
    configuration: lireConfigurationStudio05(valeur.configuration),
    sources: RevisionEtudeSchema.array().parse(valeur.sources),
    historique,
  };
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

export function PersistanceEtude({ configuration, restaurer, visible }: {
  configuration: ConfigurationStudio05;
  restaurer: (configuration: ConfigurationStudio05) => void;
  visible: boolean;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [liste, setListe] = useState<Liste>({ etat: "chargement" });
  const [generationListe, setGenerationListe] = useState(0);
  const [selection, setSelection] = useState("");
  const [revisionHistorique, setRevisionHistorique] = useState("");
  const [etude, setEtude] = useState<EtudeOuverte | null>(null);
  const [instantane, setInstantane] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [conflit, setConflit] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const actionEnCours = useRef<AbortController | null>(null);
  const demande = useRef<DemandeEcriture | null>(null);
  const empreinteBrouillon = signature(configuration);
  const courant = useRef({ empreinteBrouillon, visible });

  useLayoutEffect(() => {
    courant.current = { empreinteBrouillon, visible };
  }, [empreinteBrouillon, visible]);

  useLayoutEffect(() => () => actionEnCours.current?.abort(), []);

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

  async function executer(action: (signal: AbortSignal) => Promise<void>, signaler: (erreur: unknown) => void) {
    if (actionEnCours.current) return;
    const controleur = new AbortController();
    actionEnCours.current = controleur;
    setOccupe(true);
    setMessage(null);
    try {
      await action(controleur.signal);
    } catch (erreur) {
      if (!controleur.signal.aborted) signaler(erreur);
    } finally {
      if (actionEnCours.current === controleur) {
        actionEnCours.current = null;
        if (!controleur.signal.aborted) setOccupe(false);
      }
    }
  }

  function ouvrir(id: string, revision?: number) {
    if (!id) return;
    const avant = courant.current.empreinteBrouillon;
    const chemin = API_ETUDES + "/" + encodeURIComponent(id);
    const historique = revision !== undefined;
    void executer(async signal => {
      const valeur = await apiRequest<unknown>(
        historique ? chemin + "/versions/" + revision : chemin,
        { cache: "no-store", signal },
      );
      if (signal.aborted) return;
      if (!courant.current.visible || avant !== courant.current.empreinteBrouillon) {
        setMessage(M.erreurLecture);
        return;
      }
      const lecture = lireEtude(valeur, historique);
      if (lecture.id !== id || (historique && lecture.revision !== revision)) {
        throw new Error(M.etudeIndisponible);
      }
      const famille = lecture.configuration.famille ?? configuration.famille;
      const reprise = {
        ...lecture.configuration,
        formulaire: lecture.configuration.formulaire ?? lecture.configuration.cadre,
        ...(famille === undefined ? {} : { famille }),
      };
      restaurer(reprise);
      setEtude(lecture);
      // Les extensions conservées au prochain enregistrement n'affectent pas le brouillon affiché.
      const champsAffiches = Object.fromEntries(
        Object.entries(reprise).filter(([cle]) => Object.hasOwn(configuration, cle)),
      );
      setInstantane(signature(champsAffiches));
      setSelection(id);
      setConflit(false);
      demande.current = null;
    }, erreur => {
      setMessage(erreur instanceof ApiError && (erreur.status === 404 || erreur.status === 422) ? M.etudeIndisponible : M.erreurLecture);
    });
  }

  function enregistrer(copie: boolean) {
    if (!copie && (conflit || etude?.historique)) return;
    const cible = copie ? null : etude;
    const contenu = { configuration: { ...etude?.configuration, ...configuration }, sources: etude?.sources ?? [] };
    const cibleId = cible?.id;
    const chemin = cibleId === undefined ? API_ETUDES : API_ETUDES + "/" + encodeURIComponent(cibleId);
    const cle = signature({ chemin, revision: cible?.revision, contenu });
    const avant = empreinteBrouillon;
    void executer(async signal => {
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
      setEtude({ ...version, ...contenu, historique: false });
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
  const historiqueValide = selectionnee !== undefined && /^[1-9]\d*$/.test(revisionHistorique)
    && Number.isSafeInteger(numeroLu) && numeroLu <= selectionnee.revision;
  const statut = message ?? (occupe ? M.operation : instantane === empreinteBrouillon ? M.enregistre : M.brouillon);

  return (
    <section hidden={!visible}>
      <details onToggle={event => setOuvert(event.currentTarget.open)}>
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
          <button type="button" disabled={!selectionnee} onClick={() => ouvrir(selection)}>{M.ouvrir}</button>
          {selectionnee && (
            <fieldset>
              <legend>{M.historique}</legend>
              <label>
                {M.revision}
                <input
                  type="number"
                  min={1}
                  max={selectionnee.revision}
                  value={revisionHistorique}
                  onChange={event => setRevisionHistorique(event.target.value)}
                />
              </label>
              <button type="button" disabled={!historiqueValide} onClick={() => ouvrir(selection, numeroLu)}>{M.ouvrir}</button>
            </fieldset>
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
            {(conflit || etude?.historique) && <button type="button" onClick={() => enregistrer(true)}>{M.dupliquer}</button>}
            <p role="status">{statut}</p>
          </div>
        </fieldset>
      </details>
    </section>
  );
}

import { useEffect, useRef, useState } from "react";
import { ApiError, apiRequest } from "../../../lib/api";
import { MESSAGES_PERSISTANCE as M } from "./messages";
import "./projet-etude.css";

// Tabler Icons outline, MIT. Voir sandbox/pictogrammes/LICENCE-TABLER-ICONS.txt.
const chemins = {
  "link-off": "M9 15l3 -3m2 -2l1 -1 M11 6l.463 -.536a5 5 0 0 1 7.071 7.072l-.534 .464 M3 3l18 18 M13 18l-.397 .534a5.068 5.068 0 0 1 -7.127 0a4.972 4.972 0 0 1 0 -7.071l.524 -.463",
  "link": "M9 15l6 -6 M11 6l.463 -.536a5 5 0 0 1 7.071 7.072l-.534 .464 M13 18l-.397 .534a5.068 5.068 0 0 1 -7.127 0a4.972 4.972 0 0 1 0 -7.071l.524 -.463",
  "file-description": "M14 3v4a1 1 0 0 0 1 1h4 M17 21h-10a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2 M9 17h6 M9 13h6",
  "lock": "M5 13a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-6 M11 16a1 1 0 1 0 2 0a1 1 0 0 0 -2 0 M8 11v-4a4 4 0 1 1 8 0v4",
  "check": "M5 12l5 5l10 -10",
  "folder": "M5 4h4l3 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2",
  "x": "M18 6l-12 12 M6 6l12 12",
};
function Icone({ nom }: { nom: keyof typeof chemins }) {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={chemins[nom]} /></svg>;
}

type Projet = { id: string; code: string; name: string };
type Lecture = { revision: number; project: Projet | { indisponible: true } | null; choices: Projet[] };
type Props = { chemin: string; revision: number; nom: string; fermer: () => void };
const designation = (p: Projet) => [p.code, p.name].filter(Boolean).join(" / ");
const sansDroit = "Autorisation non évaluée. Droit d’écriture absent ou non vérifiable. Aucun rattachement effectué.";
const indisponible = "Autorisation non évaluée. Accès à l’étude ou au projet indisponible.";
const conflit = "Le rattachement ou la révision a changé. Rouvrez l’étude.";

export function ProjetEtude({ chemin, revision, nom, fermer }: Props) {
  const [lecture, recevoir] = useState<Lecture>();
  const [choix, choisir] = useState("");
  const [avis, signaler] = useState("");
  const [envoi, attendre] = useState(false);
  const [retrait, demanderRetrait] = useState(false);
  const controle = useRef<AbortController | null>(null);
  const url = chemin + "/project";
  const projet = lecture?.project;
  const masque = projet && "indisponible" in projet;
  const destination = lecture?.choices.find(p => p.id === choix);

  useEffect(() => {
    const c = new AbortController();
    controle.current = c;
    void apiRequest<Lecture>(url, { cache: "no-store", signal: c.signal }).then(v => {
      if (c.signal.aborted) return;
      if (v.revision !== revision) return signaler(conflit);
      recevoir(v);
      if (!v.project && !v.choices.length) signaler(sansDroit);
    }).catch(() => { if (!c.signal.aborted) signaler(indisponible); });
    return () => c.abort();
  }, [url, revision]);

  async function confirmer() {
    const signal = controle.current?.signal;
    if (envoi || !signal || signal.aborted) return;
    if (projet ? !retrait : !destination) return;
    attendre(true);
    try {
      await apiRequest(url, { method: retrait ? "DELETE" : "PUT", cache: "no-store", signal,
        body: JSON.stringify({ projectId: retrait ? undefined : destination?.id, expectedRevision: revision }) });
      const v = await apiRequest<Lecture>(url, { cache: "no-store", signal });
      if (signal.aborted) return;
      if (v.revision !== revision || (retrait ? v.project !== null :
        !v.project || !("id" in v.project) || v.project.id !== destination?.id)) throw new Error();
      choisir("");
      demanderRetrait(false);
      signaler(!v.project && !v.choices.length ? sansDroit : "");
      recevoir(v);
    } catch (e) {
      if (signal.aborted) return;
      recevoir(undefined);
      demanderRetrait(false);
      choisir("");
      const statut = e instanceof ApiError ? e.status : 0;
      signaler(statut === 409 ? conflit : statut === 423
        ? retrait ? "Étude ou projet verrouillé. Détachement impossible." : "Le projet est verrouillé. Rattachement impossible."
        : statut === 403 ? indisponible : retrait ? "Détachement non vérifié. Rouvrez l’étude." : "Rattachement non vérifié. Rouvrez l’étude.");
    } finally {
      if (!signal.aborted) attendre(false);
    }
  }

  return <div className="as-projet" data-etude-projet="">
    <div className="as-projet-info">
      <h3><Icone nom="file-description" /> Étude ouverte</h3>
      <strong translate="no">{nom}</strong><p><span>{M.revision}</span> {revision}</p>
      <small>Projet</small>
      {masque ? <div>Projet indisponible</div> : projet ? <div translate="no">{designation(projet)}</div>
        : <div>{lecture ? "Aucun projet lié" : avis ? "Non évalué" : M.operation}</div>}
    </div>
    <div>
      <h3><Icone nom="link" />{projet ? "Projet lié" : "Rattacher cette étude"}</h3>
      <p>Le rattachement ne partage pas votre étude et ne modifie pas les droits du projet.</p>
      {!projet && <label><span>Projet de destination</span>
        <select value={choix} disabled={!lecture?.choices.length || envoi} onChange={e => choisir(e.target.value)}>
          <option value="">Choisir un projet</option>
          {lecture?.choices.map(p => <option key={p.id} value={p.id} translate="no">{designation(p)}</option>)}
        </select>
      </label>}
      <div aria-live="polite">
        {avis ? <div className="as-projet-avis"><Icone nom="lock" /><span>{avis}</span></div>
          : retrait ? <div className="as-projet-avis"><Icone nom="link-off" />
            <span>Détacher cette étude du projet ? L’étude et ses révisions seront conservées.</span></div>
          : masque ? <div className="as-projet-avis"><Icone nom="lock" />
            <span>Accès au projet indisponible. Vous pouvez détacher votre étude.</span></div>
          : projet || destination ? <div className="as-projet-avis" data-lie={!!projet}>
            <Icone nom={projet ? "check" : "folder"} />
            <span><span>{projet ? "Étude rattachée à" : "Vous allez rattacher cette étude au projet"}</span>{" "}
              <strong translate="no">{designation((projet ?? destination)!)}</strong></span>
          </div> : null}
      </div>
      <div className="as-projet-actions">
        <button type="button" onClick={retrait ? () => demanderRetrait(false) : fermer} disabled={envoi}>
          <Icone nom="x" />{retrait ? "Annuler le détachement" : projet ? "Fermer" : "Annuler le rattachement"}
        </button>
        {projet && <button type="button" className="as-primary" disabled={envoi}
          onClick={retrait ? confirmer : () => demanderRetrait(true)}>
          <Icone nom="link-off" />{retrait ? "Confirmer le détachement" : "Détacher du projet"}
        </button>}
        {!projet && <button type="button" className="as-primary" disabled={!destination || envoi} onClick={confirmer}>
          <Icone nom="link" />Confirmer le rattachement
        </button>}
      </div>
    </div>
  </div>;
}

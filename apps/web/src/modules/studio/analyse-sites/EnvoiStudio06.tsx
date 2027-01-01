/**
 * QA-29 (Studio 05, Livrer, Destinataires) : envoyer les mesures de la dernière publication à une étude économique du
 * même projet. L'écran montre ce qui part avant le geste ; le serveur relit les droits et les valeurs à l'envoi.
 */
import { useState } from "react";
import { Link } from "react-router";
import { Icon } from "../../../components/Icon";
import { translateNomSaisi } from "../../../lib/i18n/nom-saisi";
import { destinationProposee, revisionsDifferentes, situationEnvoi, valeurMesure, type EnvoiLu, type EnvoisLus } from "./envoi-mesures";
import { instantEnvoi } from "./instant-envoi";
import { MESSAGES_ENVOI as E, MESSAGES_LIVRER as M } from "./messages";
import { remplir } from "./messages-recit";

const ECONOMIE = "/studio/analyse-economique";

const adresseEtude = (etude: string) => `${ECONOMIE}?etude=${encodeURIComponent(etude)}`;

/** Nom d'une étude économique ; il l'ouvre dès que plusieurs études sont nommées, pour qu'aucune ouverture ne soit ambiguë. */
function NomEtude({ etude, question, lien }: { etude: string; question: string; lien: boolean }) {
  const nom = <strong translate={translateNomSaisi(question)}>{question}</strong>;
  return lien ? <Link to={adresseEtude(etude)} data-livrer-envoi-ouvrir={etude}>{nom}</Link> : nom;
}

function Recu({ envoi, destinations, lien = false }: { envoi: EnvoiLu; destinations: EnvoisLus["destinations"]; lien?: boolean }) {
  const question = destinations.find((d) => d.id === envoi.etude)?.question;
  return (
    <p className="as-recu" data-livrer-envoi-recu={envoi.etude}>
      {question === undefined ? <span>{remplir(E.recueAutre, String(envoi.revision), instantEnvoi(envoi.envoyeLe))}</span>
        : <><span>{remplir(E.recuePar, String(envoi.revision), instantEnvoi(envoi.envoyeLe))}</span> <NomEtude etude={envoi.etude} question={question} lien={lien} /></>}.
    </p>
  );
}

export function EnvoiStudio06({ envois, revision, enCours, envoyer, recharger }: {
  /** `null` : la réponse du serveur n'a pas pu être lue. */
  envois: EnvoisLus | null; revision: number; enCours: boolean;
  envoyer: (etude: string) => void; recharger: () => void;
}) {
  const [choisie, setChoisie] = useState("");
  if (!envois) return (
    <div className="as-destinataire" data-livrer-envoi="illisible">
      <p><strong>{E.titre}</strong></p>
      <p role="alert">{E.illisible}</p>
      <button type="button" onClick={recharger}><Icon name="studio-redo" size={16} />{M.reessayer}</button>
    </div>
  );
  const { etat, restantes, refus } = situationEnvoi(envois);
  const cible = restantes.some((d) => d.id === choisie) ? choisie : destinationProposee(envois, restantes);
  const [classe, badge] = {
    "non-envoyee": ["neutre", E.nonEnvoyee], "sans-etude": ["neutre", E.nonEnvoyee], "sans-mesure": ["neutre", E.aucuneMesure],
    recue: ["ok", E.recue], "nouvelle-revision": ["alerte", remplir(E.revisionNonEnvoyee, String(revision))], refuse: ["refus", E.refuse],
  }[etat] as [string, string];
  const differentes = revisionsDifferentes(envois);
  const plusieurs = differentes.length > 0 || envois.envois.length > 1;
  const nouvelle = etat === "nouvelle-revision";
  const formulaire = etat !== "sans-mesure" && etat !== "sans-etude" && restantes.length > 0;
  return (
    <div className="as-destinataire" data-livrer-envoi={etat}>
      <p><strong>{E.titre}</strong> <span className={"as-badge " + classe}>{badge}</span></p>
      {envois.envois.map((x) => <Recu key={x.id} envoi={x} destinations={envois.destinations} lien={plusieurs} />)}
      {envois.envois.length === 0 && envois.anterieur && <Recu envoi={envois.anterieur} destinations={envois.destinations} lien={plusieurs} />}
      {differentes.length > 0 && (
        <p className="as-alerte" role="status" data-livrer-envoi-differentes="">
          <span>{E.differentes}</span>
          {differentes.map((d, i) => <span key={i}><span>{remplir(E.recueUne, String(d.revision))}</span>, <NomEtude etude={d.etude} question={d.question} lien /></span>)}
        </p>
      )}
      {etat === "recue" && (
        <>
          <p className="as-aide">{E.gestePoste}</p>
          {!plusieurs && envois.destinations.some((d) => d.id === envois.envois[0]!.etude) && (
            <Link className="as-lien-bouton" to={adresseEtude(envois.envois[0]!.etude)}><Icon name="arrow-right" size={16} />{E.ouvrir}</Link>
          )}
        </>
      )}
      {refus && <div className="as-refus" id="as-envoi-refus"><p>{refus.pourquoi}</p><p>{refus.quoiFaire}</p></div>}
      {etat === "sans-mesure" && <p className="as-aide">{E.sansMesure}</p>}
      {etat === "sans-etude" && (
        <>
          <p>{E.sansEtude}</p>
          <Link className="as-lien-bouton" to={ECONOMIE}><Icon name="arrow-right" size={16} />{E.ouvrirStudio}</Link>
        </>
      )}
      {formulaire && !refus && (
        <>
          <p className="as-aide">{remplir(E.mesures, String(revision))}</p>
          <dl className="as-mesure-publiee" data-livrer-envoi-mesures="">
            {envois.mesures.map((m) => <div key={m.rang}><dt>{remplir(E.mesure, String(m.rang))}</dt><dd>{valeurMesure(m)}</dd></div>)}
          </dl>
          <label>
            {E.etude}
            <select value={cible} disabled={enCours} onChange={(e) => setChoisie(e.target.value)} data-livrer-envoi-etude="">
              {restantes.map((d) => <option key={d.id} value={d.id} translate={translateNomSaisi(d.question)}>{d.question}</option>)}
            </select>
          </label>
          {envois.couchePersonnelle && <p data-livrer-envoi-personnelle="">{E.personnelle}</p>}
          <p className="as-aide">{E.partent}</p>
        </>
      )}
      {formulaire && (
        <button type="button" className="as-primary" disabled={enCours || refus !== null} aria-describedby={refus ? "as-envoi-refus" : undefined}
          onClick={() => envoyer(cible)} data-livrer-envoi-geste="">
          <Icon name="arrow-right" size={16} />{nouvelle ? remplir(E.envoyerRevision, String(revision)) : E.envoyer}
        </button>
      )}
      {nouvelle && <p className="as-aide">{E.garde}</p>}
    </div>
  );
}

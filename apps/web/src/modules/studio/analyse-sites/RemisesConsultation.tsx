/**
 * Studio 05, Livrer, Destinataires : remettre la dernière publication à une Planche du compte (00), à un dessin (01) ou à un
 * dossier de conception (04) du projet, pour consultation. L'écran dit avant le geste ce qui part et qui le lira ; le serveur relit tous les droits.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import { ConfirmDialog } from "../../../components/comptes/ComptesUI";
import { Icon } from "../../../components/Icon";
import { ApiError, apiRequest } from "../../../lib/api";
import { cheminEtudeStudio, cheminVarianteStudio } from "../routes-studio";
import { instantEnvoi } from "./envoi-mesures";
import { MESSAGES_ENVOI as E, MESSAGES_LIVRER as M, MESSAGES_REMISES as R } from "./messages";
import { remplir } from "./messages-recit";
import { lireRemises, PRODUCTEURS_REMISE, nomDestinataire, situationRemise, type EtatRemise, type ProducteurRemise, type Remise, type RemisesLues } from "./remises";

type Lecture = { etat: "chargement" | "illisible" } | { etat: "lues"; remises: RemisesLues };
interface Retour { readonly producteur: ProducteurRemise; readonly refus: boolean; readonly texte: string }

const pastille = (etat: EtatRemise, revision: number): [string, string] => ({
  "non-envoyee": ["neutre", E.nonEnvoyee], "sans-destinataire": ["neutre", E.nonEnvoyee], recue: ["ok", E.recue],
  "nouvelle-revision": ["alerte", remplir(E.revisionNonEnvoyee, String(revision))], retiree: ["refus", M.retiree],
  suspendue: ["refus", R.suspendue], refuse: ["refus", E.refuse],
} as Record<EtatRemise, [string, string]>)[etat];

const refusDit = (code: string) => (R.refus as Record<string, string>)[code] ?? R.refus.autre;

/** `etude` : chemin de l'API de l'étude ; `projet` : projet de rattachement, pour ouvrir le dessin. */
export function RemisesConsultation({ etude, publication, projet, refusee }: {
  etude: string; publication: { readonly id: string; readonly revision: number }; projet: string;
  /** Un geste a été refusé, ou la relecture dit la publication suspendue : l'aperçu ouvert est à redemander au serveur. */
  refusee: () => Promise<void>;
}) {
  const [lecture, setLecture] = useState<Lecture>({ etat: "chargement" });
  const [enCours, setEnCours] = useState(false);
  const [retour, setRetour] = useState<Retour | null>(null);
  const [aRetirer, setARetirer] = useState<Remise | null>(null);
  const demande = useRef<{ cle: string; requestId: string } | null>(null);
  const vivant = useRef(true);
  const redemander = useRef(refusee);
  redemander.current = refusee;
  const chemin = `${etude}/publications/${publication.id}/remises`;

  const lire = (signal?: AbortSignal) => apiRequest<unknown>(chemin, { cache: "no-store", ...(signal ? { signal } : {}) }).then(lireRemises, () => null)
    .then((lues) => {
      if (signal?.aborted || !vivant.current) return;
      if (lues && lues.motif !== null) void redemander.current();
      setLecture(lues ? { etat: "lues", remises: lues } : { etat: "illisible" });
    });
  useEffect(() => {
    vivant.current = true;
    const c = new AbortController();
    setLecture({ etat: "chargement" });
    setRetour(null);
    void lire(c.signal);
    return () => { vivant.current = false; c.abort(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `lire` ne dépend que de l'adresse
  }, [chemin]);

  async function geste(producteur: ProducteurRemise, reussi: string, action: () => Promise<unknown>) {
    if (enCours) return;
    setEnCours(true);
    setRetour(null);
    let dit: Retour = { producteur, refus: false, texte: reussi };
    try {
      await action();
    } catch (e) {
      if (e instanceof ApiError) await redemander.current();
      dit = { producteur, refus: true, texte: refusDit(e instanceof ApiError ? e.code : "") };
    }
    await lire();
    if (!vivant.current) return;
    setRetour(dit);
    setEnCours(false);
  }
  const envoyer = (producteur: ProducteurRemise, destination: string) => geste(producteur, R.envoyee, async () => {
    const cle = `${publication.id}/${producteur}/${destination}`;
    // Même demande tant que l'envoi n'a pas abouti : un second essai rend le même reçu.
    if (demande.current?.cle !== cle) demande.current = { cle, requestId: crypto.randomUUID() };
    try {
      await apiRequest(chemin, { method: "POST", body: JSON.stringify({ requestId: demande.current.requestId, producteur, destination }) });
      demande.current = null;
    } catch (e) {
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) demande.current = null;
      throw e;
    }
  });
  const retirer = (remise: Remise) => {
    setARetirer(null);
    void geste(remise.producteur, R.retiree, () => apiRequest(`${etude}/remises/${remise.id}/retrait`, { method: "POST" }));
  };

  return <>
    {PRODUCTEURS_REMISE.map((producteur) => <Bloc key={producteur} producteur={producteur} lecture={lecture} revision={publication.revision}
      projet={projet} enCours={enCours} retour={retour?.producteur === producteur ? retour : null}
      envoyer={(id) => void envoyer(producteur, id)} retirer={setARetirer} relire={() => void lire()} />)}
    {aRetirer && aRetirer.producteur !== "00" && createPortal(
      <ConfirmDialog title={R[`retirerTitre${aRetirer.producteur}`]} confirmLabel={R.retirer} annulerDabord onClose={() => setARetirer(null)} onConfirm={() => retirer(aRetirer)}>
        <p><strong translate="no">{nomDestinataire(aRetirer.destination)}</strong></p>
        {aRetirer.revisionsRemises > 1 && <p>{remplir(R[`retirerPlusieurs${aRetirer.producteur}`], String(aRetirer.revisionsRemises))}</p>}
        <p>{R[`retirerTexte${aRetirer.producteur}`]}</p>
      </ConfirmDialog>, document.body)}
  </>;
}

function Bloc({ producteur, lecture, revision, projet, enCours, retour, envoyer, retirer, relire }: {
  producteur: ProducteurRemise; lecture: Lecture; revision: number; projet: string; enCours: boolean; retour: Retour | null;
  envoyer: (destination: string) => void; retirer: (remise: Remise) => void; relire: () => void;
}) {
  const [choisie, setChoisie] = useState("");
  const [autre, setAutre] = useState(false);
  const planche = producteur === "00";
  const titre = <strong>{R[`titre${producteur}`]}</strong>;
  if (lecture.etat !== "lues") return (
    <div className="as-destinataire" data-livrer-remise={producteur} data-etat={lecture.etat}>
      <p>{titre}</p>
      {lecture.etat === "chargement" ? <p role="status">{M.chargement}</p> : <>
        <p role="alert">{E.illisible}</p>
        <button type="button" onClick={relire}><Icon name="studio-redo" size={16} />{M.reessayer}</button>
      </>}
    </div>
  );
  const { etat, recus, restantes } = situationRemise(lecture.remises, producteur);
  const [classe, badge] = pastille(etat, revision);
  const nouvelle = etat === "nouvelle-revision";
  const permis = lecture.remises.motif === null && lecture.remises.export;
  const formulaire = permis && restantes.length > 0 && (etat !== "recue" || autre);
  const cible = restantes.some((d) => d.id === choisie) ? choisie : restantes[0]?.id ?? "";
  const vivante = recus.find((x) => x.retireeLe === null);
  return (
    <div className="as-destinataire" data-livrer-remise={producteur} data-etat={etat}>
      <p>{titre} <span className={"as-badge " + classe}>{badge}</span></p>
      {recus.map((x) => (
        <div key={x.id} className={"as-recu" + (x.retireeLe !== null || etat === "suspendue" ? " refus" : "")} data-livrer-remise-recu={x.retireeLe === null ? "vivant" : "retire"}>
          <p>
            <span>{remplir(E.recuePar, String(x.revision), instantEnvoi(x.envoyeeLe))}</span> <strong translate="no">{nomDestinataire(x.destination)}</strong>.
            {x.retireeLe !== null && <> <span>{R.retireeLe}</span> <span translate="no">{instantEnvoi(x.retireeLe)}.</span></>}
          </p>
          {!planche && x.retireeLe === null && (
            <button type="button" disabled={enCours} onClick={() => retirer(x)} data-livrer-remise-retirer=""><Icon name="studio-cancel" size={16} />{R.retirer}</button>
          )}
        </div>
      ))}
      {etat === "suspendue" && <p className="as-aide">{R.suspendueTexte}</p>}
      {etat === "refuse" && <p className="as-refus">{lecture.remises.motif === null ? R.refus.export_not_allowed : refusDit(lecture.remises.motif)}</p>}
      {etat === "recue" && vivante && (
        <div className="as-livrer-actions">
          <Link className="as-lien-bouton" to={planche ? `/sandbox?planche=${encodeURIComponent(vivante.destination.id)}`
            : producteur === "04" ? cheminEtudeStudio(projet, vivante.destination.etude ?? "")
            : cheminVarianteStudio(projet, vivante.destination.etude ?? "", vivante.destination.id)}>
            <Icon name="arrow-right" size={16} />{R[`ouvrir${producteur}`]}
          </Link>
          {permis && restantes.length > 0 && !autre && (
            <button type="button" onClick={() => setAutre(true)} data-livrer-remise-autre=""><Icon name="plus" size={16} />{R[`autre${producteur}`]}</button>
          )}
        </div>
      )}
      {etat === "sans-destinataire" && <p>{R[`vide${producteur}`]}</p>}
      {formulaire && <>
        <label>
          {R[`choix${producteur}`]}
          <select value={cible} disabled={enCours} onChange={(e) => setChoisie(e.target.value)}>
            {restantes.map((d) => <option key={d.id} value={d.id} translate="no">{nomDestinataire(d)}</option>)}
          </select>
        </label>
        <p>{R[`dit${producteur}`]}</p>
        <p className="as-aide">{R.partent}</p>
        <button type="button" className="as-primary" disabled={enCours} onClick={() => { setAutre(false); envoyer(cible); }} data-livrer-remise-envoyer="">
          <Icon name="arrow-right" size={16} />{nouvelle ? remplir(E.envoyerRevision, String(revision)) : R[`envoyer${producteur}`]}
        </button>
        {nouvelle && <p className="as-aide">{R.garde}</p>}
      </>}
      {retour && <p role={retour.refus ? "alert" : "status"} className={retour.refus ? "as-refus" : undefined}>{retour.texte}</p>}
    </div>
  );
}

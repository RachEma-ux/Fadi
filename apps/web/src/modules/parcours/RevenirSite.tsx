/**
 * « Revenir à l'état d'avant » quand le geste se confirme : des saisies ont été faites depuis l'ouverture du site, ou un
 * autre compte l'a ouvert. La fenêtre dit qui, quand, et ce qui serait remplacé ; le serveur refuse si l'étape 01 n'est
 * plus celle qu'elle montre, et la fenêtre se remet alors à jour.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api, ApiError, type RetourSite, type RetourSiteFait } from "../../lib/api";
import { LOCALE } from "../../lib/i18n";
import { Icon } from "../../components/Icon";
import { Dialog } from "../accueil/Dialog";
import { RENONCER, texteErreur } from "./OuvrirSite";
import { LIBELLES_DONNEES } from "./ouverture-site";
import "./ouvrir-site.css";

export const RETOUR_REFUSE = "L'étape 01 a changé depuis l'ouverture de ce site par un autre compte : seul ce compte peut revenir à l'état d'avant.";

/** Le compte qui a ouvert le site et n'a rien saisi depuis revient d'un seul geste. */
export const retourSeConfirme = (r: RetourSite): boolean => !r.parMoi || r.modifiees.length > 0;

export const libelleModifie = (cle: string): string =>
  cle === "parcelle" ? "Parcelle : contour, recul ou emprise" : (LIBELLES_DONNEES as Record<string, string>)[cle] ?? cle;

const quand = (iso: string) => new Date(iso).toLocaleString(LOCALE, { dateStyle: "long", timeStyle: "short" });

export function RevenirSite({ projectId, retour, onFait, onClose }: {
  projectId: string;
  retour: RetourSite;
  onFait: (r: RetourSiteFait, lu: RetourSite) => void;
  onClose: () => void;
}) {
  const [lu, setLu] = useState(retour);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  // La fenêtre s'ouvre sur « Annuler » : une touche Entrée de trop ne remplace rien.
  const annuler = useRef<HTMLButtonElement>(null);
  useEffect(() => annuler.current?.focus(), []);
  const revenir = async () => {
    setOccupe(true);
    setErreur(null);
    try {
      onFait(await api.revenirAvantSite(projectId, { etat: lu.etat, confirme: true }), lu);
    } catch (e) {
      setErreur(texteErreur(e));
      // Refusé parce que l'étape 01 a changé : la fenêtre montre ce que le retour remplacerait maintenant.
      const frais = e instanceof ApiError && e.status === 409 ? await api.getSiteProjet(projectId).then((r) => r.retour, () => null) : null;
      if (frais) setLu(frais);
      setOccupe(false);
    }
  };
  return createPortal(
    <Dialog title="Revenir à l'état d'avant" onClose={onClose} className="confirm-dialog ouvrir-site">
      <section className="ouvrir-site-bilan" aria-label="Ce que le retour change dans le projet" data-revenir-site-bilan>
        <ul>
          <li>
            <Icon name="people" size={18} />
            {lu.parMoi
              ? <span>{`Vous avez ouvert ce site le ${quand(lu.ouvertLe)}.`}</span>
              : (
                <div>
                  {lu.ouvertPar ? <><span>Site ouvert par</span> <strong translate="no">{lu.ouvertPar}</strong></> : <span>Site ouvert par un autre compte</span>}
                  <br /><span>{`Ce site a été ouvert le ${quand(lu.ouvertLe)}.`}</span>
                </div>
              )}
          </li>
          {lu.modifiees.length > 0 && (
            <li className="ouvrir-site-videes" data-revenir-site-modifiees>
              <Icon name="flag" size={18} />
              <div>
                <span>Changé depuis l'ouverture ; le retour le remplacera par l'état d'avant :</span>
                <ul>{lu.modifiees.map((k) => <li key={k}>{libelleModifie(k)}</li>)}</ul>
              </div>
            </li>
          )}
          {lu.modifiees.length === 0 && (
            <li>
              <Icon name="map" size={18} />
              <span>Rien n'a changé depuis : la parcelle, les données du site et l'altimétrie d'avant reviennent.</span>
            </li>
          )}
          {!lu.parMoi && (
            <li>
              <Icon name="folder" size={18} />
              <span>Le compte qui a ouvert ce site suivra de nouveau celui d'avant.</span>
            </li>
          )}
        </ul>
      </section>
      {!lu.permis && <p className="h7-muted" id="revenir-site-refuse" role="status" data-revenir-site-refuse>{RETOUR_REFUSE}</p>}
      {erreur && <p className="h7-error" role="alert">{erreur}</p>}
      <div className="h7-actions">
        <button ref={annuler} type="button" className="button-secondary" onClick={onClose} translate="no" data-annuler>{RENONCER}</button>
        <button type="button" className="button-primary" disabled={occupe || !lu.permis} aria-describedby={lu.permis ? undefined : "revenir-site-refuse"} onClick={() => void revenir()} data-revenir-site-valider>
          <Icon name="studio-undo" size={18} /> <span>{occupe ? "Retour en cours…" : "Revenir à l'état d'avant"}</span>
        </button>
      </div>
    </Dialog>,
    document.body,
  );
}

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ConfirmDialog } from "../../../../components/comptes/ComptesUI";
import type { IssueEnregistrement } from "./CadrerEtude";
import { MESSAGES_CADRE as MC, MESSAGES_QUITTER as M } from "./messages";

/** Où en est la saisie que la personne s'apprête à quitter, relu à chaque rendu : un envoi peut finir fenêtre ouverte. */
export type EtatSaisieQuittee = "jamais-enregistree" | "envoi" | "echec" | "non-enregistree" | "enregistree";

/** `jamais-enregistree` : aucune étude ouverte et rien dans l'étude ; seul le formulaire commencé est à dire. */
const TEXTES: Record<EtatSaisieQuittee, string | null> = { "jamais-enregistree": null, envoi: M.envoi, echec: M.echec, "non-enregistree": M.nonEnregistree, enregistree: M.enregistree };

/**
 * « Nouvelle étude » ou « Ouvrir » pendant qu'une saisie n'est pas enregistrée : rien ne s'efface sans un choix.
 * « Enregistrer d'abord » attend l'envoi en cours, enregistre ce qui reste, puis continue ; sans réponse du serveur, la
 * fenêtre reste et le dit. Un formulaire commencé n'est pas dans l'étude : le bouton y ramène. Un refus à corriger sur la page (champ, conflit) la referme et la page le montre.
 */
export function QuitterSaisie({ vers, etat, brouillons, enregistrer, continuer, corriger, annuler }: {
  vers: "nouvelle" | "ouvrir"; etat: EtatSaisieQuittee;
  /** Un formulaire commencé, ou un texte de publication, n'est pas dans l'étude : il ne serait pas enregistré. */
  brouillons: { formulaire: boolean; publication: boolean };
  enregistrer: () => Promise<IssueEnregistrement>; continuer: () => void;
  /** Rien n'est quitté : la page montre ce qui reste à faire. */
  corriger: (raison: "brouillon" | "page") => void; annuler: () => void;
}) {
  const brouillon = brouillons.formulaire || brouillons.publication;
  const [occupe, setOccupe] = useState(false);
  const [echec, setEchec] = useState(false);
  // Fenêtre refermée pendant l'attente : l'enregistrement finit, mais rien n'est quitté.
  const ouverte = useRef(true);
  useEffect(() => { ouverte.current = true; return () => { ouverte.current = false; }; }, []);
  const dabord = async () => {
    if (brouillon) { corriger("brouillon"); return; }
    setOccupe(true);
    setEchec(false);
    const issue = await enregistrer();
    if (!ouverte.current) return;
    setOccupe(false);
    if (issue === "enregistree") continuer();
    else if (issue === "page") corriger("page");
    else setEchec(true);
  };
  const libre = (etat === "enregistree" || etat === "jamais-enregistree") && !brouillon;
  // Hors de la page de l'étude : ses règles de boutons ne s'appliquent pas à la fenêtre commune de Fadi.
  return createPortal(
    <ConfirmDialog title={vers === "nouvelle" ? M.titreNouvelle : M.titreOuvrir} busy={occupe} sansAnnuler={brouillon}
      confirmLabel={brouillon ? M.formulaire : libre ? M.continuer : etat === "envoi" ? M.attendre : M.enregistrer}
      onConfirm={() => void dabord()} onClose={annuler} alternative={libre ? undefined : { label: M.abandonner, onClick: continuer }}>
      <div data-studio-quitter-saisie={etat}>
        {echec ? <p className="studio-economie-message" data-ton="erreur" role="alert" data-studio-quitter-echec>{MC.echecGarde}</p>
          : TEXTES[etat] && <p>{TEXTES[etat]}</p>}
        {brouillons.formulaire && <p data-studio-quitter-brouillon>{M.brouillon}</p>}
        {brouillons.publication && <p data-studio-quitter-publication>{M.publication}</p>}
      </div>
    </ConfirmDialog>, document.body,
  );
}

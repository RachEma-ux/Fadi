/**
 * Panneau « Télémètre laser » et pastille « Télémètre connecté » (cas 4, lot C1, étape 3 : D1-F19-028 ; maquettes
 * `c1-etape-3a-telemetre-appairage.png` et `c1-etape-3b-telemetre-mesure.png`, validées le 28.11.2026).
 */
import { t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { COMMANDES_TELEMETRE } from "./commandes-objets";

export interface EtatTelemetre {
  readonly connecte: boolean;
  /** Nom de l'appareil connecté. */
  readonly appareil: string | null;
  /** Dernier tir reçu, déjà mis en forme (« 3,482 m »), sinon `null` (« non évalué »). */
  readonly dernierTir: string | null;
}

export function PanneauTelemetre({ etat, message }: { etat: EtatTelemetre; message: string | null }) {
  return (
    <div className="planche-controle planche-nuage" data-planche-telemetre>
      <dl className="planche-nuage-fiche" data-planche-telemetre-fiche>
        <dt>{t("planche.telemetre.etat")}</dt>
        <dd data-planche-telemetre-etat={etat.connecte ? "connecte" : "deconnecte"}>
          <b>{t(etat.connecte ? "planche.telemetre.connecte" : "planche.telemetre.deconnecte")}</b>
        </dd>
        <dt>{t("planche.telemetre.appareil")}</dt>
        <dd data-planche-telemetre-appareil>{etat.appareil ?? t("planche.telemetre.aucun")}</dd>
        <dt>{t("planche.telemetre.dernier-tir")}</dt>
        <dd data-planche-telemetre-tir>{etat.dernierTir ?? t("planche.telemetre.non-evalue")}</dd>
      </dl>
      {message && <p className="planche-message" role="alert" data-planche-telemetre-message>{message}</p>}
      <p className="inspecteur-aide">{t("planche.telemetre.note.profils")}</p>
      <p className="inspecteur-aide">{t("planche.telemetre.note.navigateur")}</p>
      <p className="inspecteur-aide">{t("planche.telemetre.note.deconnecter")}</p>
    </div>
  );
}

/** Pastille posée près de Mesures tant que l'appareil est connecté ; un toucher ouvre le panneau Télémètre. */
export function PastilleTelemetre({ onOuvrir }: { onOuvrir: () => void }) {
  const c = COMMANDES_TELEMETRE[0]!;
  return (
    <button type="button" className="planche-telemetre-pastille" onClick={onOuvrir} data-planche-telemetre-pastille>
      <Pictogramme picto={c.picto} /> {t("planche.telemetre.pastille")}
    </button>
  );
}

/**
 * Ce que la personne voit de l'enregistrement sur le serveur (lot 7, écart 7 de l'audit des extensions ; maquettes
 * validées par le maître d'ouvrage le 29.11.2026) : le dialogue de conflit (trois choix, rien n'est perdu) et le
 * bandeau de refus (motif nommé, « Détails »). Composants purs : la Planche exécute les choix.
 */
import { useEffect, useRef, useState } from "react";
import { t } from "../messages";
import { dateHeureServeur } from "./informations-planche";
import type { EtatServeur } from "./synchro-serveur";

type Conflit = Extract<EtatServeur, { genre: "conflit" }>;
type Refus = Extract<EtatServeur, { genre: "refus" }>;

/** Nom de la copie gardée par « Garder les deux ». */
export const nomCopieNavigateur = (nom: string): string => t("planche.serveur.conflit.copie", { nom });

export function DialogueConflitServeur({ nom, conflit, occupe, echec, onDeux, onMienne, onServeur }: {
  nom: string;
  conflit: Conflit & { readonly serveur: NonNullable<Conflit["serveur"]> };
  occupe: boolean;
  echec: boolean;
  onDeux(): void;
  onMienne(): void;
  onServeur(): void;
}) {
  const premier = useRef<HTMLButtonElement | null>(null);
  useEffect(() => premier.current?.focus(), []);
  const q = dateHeureServeur(conflit.serveur.modifieLe) ?? { date: "—", heure: "—" };
  return (
    <div className="planche-serveur-fond" data-planche-serveur-conflit>
      <div className="planche-serveur-dialogue" role="alertdialog" aria-modal="true" aria-labelledby="planche-serveur-conflit-titre" aria-describedby="planche-serveur-conflit-texte">
        <h2 id="planche-serveur-conflit-titre">{t("planche.serveur.conflit.titre")}</h2>
        <div id="planche-serveur-conflit-texte">
          <p>{t("planche.serveur.conflit.ailleurs", { nom, version: String(conflit.serveur.version), ...q })}</p>
          <p className="planche-serveur-doux">{conflit.versionBase > 0 ? t("planche.serveur.conflit.base", { version: String(conflit.versionBase) }) : t("planche.serveur.conflit.jamais")}</p>
        </div>
        {echec && <p role="alert" data-planche-serveur-echec>{t("planche.serveur.conflit.echec")}</p>}
        <div className="planche-serveur-choix">
          <button ref={premier} type="button" className="button-primary" disabled={occupe} onClick={onDeux} data-planche-serveur-choix="deux">{t("planche.serveur.conflit.deux", { copie: nomCopieNavigateur(nom) })}</button>
          <button type="button" className="button-secondary" disabled={occupe} onClick={onMienne} data-planche-serveur-choix="mienne">{t("planche.serveur.conflit.mienne", { version: String(conflit.serveur.version + 1) })}</button>
          <button type="button" className="button-secondary" disabled={occupe} onClick={onServeur} data-planche-serveur-choix="serveur">{t("planche.serveur.conflit.serveur")}</button>
        </div>
      </div>
    </div>
  );
}

export function BandeauRefusServeur({ refus }: { refus: Refus }) {
  const [details, setDetails] = useState(false);
  const op = refus.operation;
  const texte = op ? t(`planche.serveur.refus.${op.motif}`, { operation: op.nom }) : t("planche.serveur.refus.champ", { champ: refus.champ ?? "modele" });
  return (
    <div className="planche-sauvegarde-erreur planche-serveur-refus" role="alert" data-planche-serveur-refus={op?.motif ?? "champ"}>
      <p>
        <span>{texte}</span>
        <button type="button" aria-expanded={details} onClick={() => setDetails((d) => !d)} data-planche-serveur-details>{t("planche.serveur.refus.details")}</button>
      </p>
      {details && (
        <p className="planche-serveur-doux" data-planche-serveur-detail>
          {op ? t("planche.serveur.refus.detail.operation", { extension: op.extension, operation: op.nom }) : t("planche.serveur.refus.detail.champ", { champ: refus.champ ?? "modele" })} {t("planche.serveur.refus.detail.regle")}
        </p>
      )}
    </div>
  );
}

/**
 * Ce que la personne voit de l'enregistrement sur le serveur (lot 7, écart 7 de l'audit des extensions ; maquettes
 * validées par le maître d'ouvrage le 29.11.2026) : le dialogue de conflit (trois choix, ce que contient chaque version ;
 * celle qui n'est pas gardée est d'abord rangée dans « Versions et jalons ») et le
 * bandeau de refus (motif nommé, « Détails »). Composants purs : la Planche exécute les choix.
 */
import { useEffect, useRef, useState } from "react";
import type { ContenuDessin } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { dateHeureServeur } from "./informations-planche";
import type { EtatServeur } from "./synchro-serveur";

type Conflit = Extract<EtatServeur, { genre: "conflit" }>;
type Refus = Extract<EtatServeur, { genre: "refus" }>;

/** Nom de la copie gardée par « Garder les deux ». */
export const nomCopieNavigateur = (nom: string): string => t("planche.serveur.conflit.copie", { nom });

/** Nombre écrit en français : la traduction de l'interface le convertit. */
const compte = (n: number, un: "objet" | "face" | "arete"): string => t(n > 1 ? `planche.serveur.contenu.${un}s` : `planche.serveur.contenu.${un}`, { nombre: n.toLocaleString("fr-FR") });

/** « 3 objets, 2 faces hors objet », « vide » ; les arêtes seules sont comptées quand elles ne portent aucune face. */
export function texteContenu(c: ContenuDessin): string {
  if (c.vide) return t("planche.serveur.contenu.vide");
  const parts = [...(c.objets > 0 ? [compte(c.objets, "objet")] : []), ...(c.faces > 0 ? [compte(c.faces, "face")] : c.aretes > 0 ? [compte(c.aretes, "arete")] : [])];
  return parts.length > 0 ? parts.join(", ") : t("planche.serveur.contenu.reglages");
}

/** Une version du conflit : contenu et date ; `contenu` null = pas encore lu, « illisible » = lecture échouée. */
export interface VersionConflit { readonly contenu: ContenuDessin | "illisible" | null; readonly date: string }

function LigneVersion({ cle, titre, version }: { cle: string; titre: string; version: VersionConflit }) {
  const q = dateHeureServeur(version.date);
  const contenu = version.contenu === null ? t("planche.serveur.contenu.lecture") : version.contenu === "illisible" ? t("planche.serveur.contenu.illisible") : texteContenu(version.contenu);
  return (
    <div data-planche-serveur-version={cle} data-vide={typeof version.contenu === "object" && version.contenu?.vide ? "" : undefined}>
      <dt>{titre}</dt>
      <dd><b>{contenu}</b>{q && <>{", "}<span>{t("planche.serveur.contenu.date", q)}</span></>}</dd>
    </div>
  );
}

export function DialogueConflitServeur({ nom, conflit, ici, serveur, occupe, echec, onDeux, onMienne, onServeur }: {
  nom: string;
  conflit: Conflit & { readonly serveur: NonNullable<Conflit["serveur"]> };
  ici: VersionConflit;
  serveur: VersionConflit;
  occupe: boolean;
  /** Motif d'un choix qui n'a rien changé : version du serveur non lue, ou mise de côté impossible. */
  echec: "lecture" | "cote" | null;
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
          <dl className="planche-serveur-versions" aria-live="polite">
            <LigneVersion cle="ici" titre={t("planche.serveur.conflit.ici")} version={ici} />
            <LigneVersion cle="serveur" titre={t("planche.serveur.conflit.la-bas")} version={serveur} />
          </dl>
          <p className="planche-serveur-doux" data-planche-serveur-assurance>{t("planche.serveur.conflit.assurance")}</p>
        </div>
        {echec && <p role="alert" data-planche-serveur-echec={echec}>{t(echec === "cote" ? "planche.serveur.conflit.echec-cote" : "planche.serveur.conflit.echec")}</p>}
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

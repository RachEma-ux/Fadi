/**
 * F19, lot 2 : section « Historique de cet objet » en bas d'Info entité (maquette `f19-lot2a-historique.png`). Une ligne
 * par changement, le plus récent d'abord : qui, quelle opération, quand, ce qui a changé ; « Rétablir cet état » remet
 * cet objet seul (une opération, Annuler la défait). Lecture seule : pas de bouton. Au-delà du plus ancien jalon où
 * l'objet figure déjà : « non disponible ».
 */
import type { AspectDifference } from "@parcours/sandbox-planche-model";
import { t, tn, type CleMessage } from "../messages";
import { PliableInfo } from "./section-info";
import { phraseOperation } from "./phrases-operations";
import type { HistoriqueObjet, LigneHistorique } from "./historique-objet";

const p2 = (n: number) => String(n).padStart(2, "0");
/** « 30.11 à 17:12 » (heure de ce navigateur). */
export const dateHistorique = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return t("planche.historique.date", { date: `${p2(d.getDate())}.${p2(d.getMonth() + 1)}`, heure: `${p2(d.getHours())}:${p2(d.getMinutes())}` });
};

const changement = (l: LigneHistorique): string =>
  l.changement === "ajoute" ? t("planche.historique.ajoute") : l.changement === "present" ? t("planche.historique.present") : l.changement.map((a: AspectDifference) => t(`planche.historique.aspect.${a}` as CleMessage)).join(", ");

export function SectionHistoriqueObjet({ nom, historique, chargement, session, couleurs, lecture, onRetablir }: {
  nom: string;
  historique: HistoriqueObjet;
  /** Jalons encore en lecture. */
  chargement: boolean;
  /** Nom de la session de dessin en cours, sinon `null`. */
  session: string | null;
  couleurs: ReadonlyMap<string, string>;
  lecture: boolean;
  onRetablir: (l: LigneHistorique) => void;
}) {
  const { lignes, nonDisponibleAvant } = historique;
  return (
    <section className="planche-historique-objet" aria-label={t("planche.historique.titre")} data-planche-historique-objet={lignes.length}>
      <PliableInfo nom="historique" titre={t("planche.historique.titre")} resume={<span className="est-abregeable">{chargement ? t("planche.historique.chargement") : tn("planche.historique.resume", lignes.length)}</span>}>
      <p className="planche-historique-aide">{t("planche.historique.aide", { nom })}</p>
      <ul>
        {lignes.map((l) => {
          const qui = l.source === "jalon" ? t("planche.historique.jalon", { nom: l.operation }) : `${l.source === "seance" || l.moi ? t("planche.historique.vous") : l.auteur} · ${phraseOperation(l.operation)}`;
          const ou = l.source === "seance" ? t("planche.historique.seance") : l.source === "session" ? [session ? t("planche.historique.session", { nom: session }) : null, l.quand ? dateHistorique(l.quand) : null].filter(Boolean).join(" · ") : l.quand ? dateHistorique(l.quand) : "";
          const couleur = l.source === "session" && l.auteurId ? couleurs.get(l.auteurId) : undefined;
          return (
            <li key={l.cle} className="planche-historique-ligne" data-planche-historique-ligne={l.source} data-planche-historique-actuel={l.actuel || undefined}>
              <span className="planche-historique-qui">
                {couleur && <span className="planche-historique-pastille" style={{ background: couleur }} aria-hidden="true" />}
                <b>{qui}</b>
                {l.actuel && <span className="planche-historique-actuel"> · {t("planche.historique.actuel")}</span>}
              </span>
              <span className="planche-historique-quoi">{[ou, changement(l)].filter(Boolean).join(" · ")}</span>
              {!l.actuel && !lecture && (
                <button type="button" onClick={() => onRetablir(l)} data-planche-historique-retablir={l.cle}>{t("planche.historique.retablir")}</button>
              )}
            </li>
          );
        })}
        {chargement && <li className="planche-historique-ligne est-attente">{t("planche.historique.chargement")}</li>}
        {!chargement && nonDisponibleAvant !== null && (
          <li className="planche-historique-ligne est-indisponible" data-planche-historique-indisponible>
            <span className="planche-historique-qui"><b>{t("planche.historique.plus-ancien")}</b></span>
            <span className="planche-historique-quoi">{nonDisponibleAvant ? t("planche.historique.non-disponible", { date: dateHistorique(nonDisponibleAvant) }) : t("planche.historique.non-disponible.aucun")}</span>
          </li>
        )}
      </ul>
      </PliableInfo>
    </section>
  );
}

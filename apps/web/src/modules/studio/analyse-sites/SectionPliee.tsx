import type { ReactNode } from "react";
import { Icon } from "../../../components/Icon";
import "./section-pliee.css";

/**
 * Section de carte pliable, pliée par défaut, avec un résumé d'une ligne toujours visible (maquette validée le
 * 22.12.2026 : trajectoire solaire, puis trajets et offre de services ; Studio 06 le même jour).
 *
 * Sans `surBascule`, la section garde son ouverture d'elle-même (`ouverte` : état initial). Avec `surBascule`,
 * l'ouverture est tenue par l'appelant : elle survit à un changement d'onglet ou à un rechargement du contenu.
 * `ton="erreur"` : la section bloque l'enregistrement ; le résumé le dit en mots (« Bloquant : … »), la couleur
 * ne fait que le souligner.
 */
export function SectionPliee({ titre, resume, ouverte = false, ton, surBascule, resumeHorsTraduction = false, cle, children }: {
  titre: ReactNode;
  resume: string;
  /** Seulement pour une section que la personne vient d'ajouter ou d'enregistrer, ou à remplir en premier. */
  ouverte?: boolean;
  ton?: "erreur";
  surBascule?: (ouverte: boolean) => void;
  /** Résumé déjà dans la langue de l'interface (nombres, dates, données de la personne) : hors traduction. */
  resumeHorsTraduction?: boolean;
  /** Clé de la section dans sa page (`data-section`), pour l'ouvrir et la pointer après un refus. */
  cle?: string;
  children: ReactNode;
}) {
  return (
    <details className="as-section-pliee" open={ouverte} data-ton={ton} data-section={cle}
      onToggle={surBascule && ((e) => { if (e.currentTarget.open !== ouverte) surBascule(e.currentTarget.open); })}>
      <summary>
        <Icon name="chevron-right" size={16} />
        <span className="as-section-titre">{titre}</span>
        <span className="as-section-ligne" translate={resumeHorsTraduction ? "no" : undefined}>{resume}</span>
      </summary>
      <div className="as-section-corps">{children}</div>
    </details>
  );
}

import type { ReactNode } from "react";
import { Icon } from "../../../components/Icon";
import "./section-pliee.css";

/**
 * Section de carte pliable, pliée par défaut, avec un résumé d'une ligne toujours visible (maquette validée le
 * 22.12.2026 : trajectoire solaire, puis trajets et offre de services).
 */
export function SectionPliee({ titre, resume, ouverte = false, children }: {
  titre: ReactNode;
  resume: string;
  /** Seulement pour une section que la personne vient d'ajouter ou d'enregistrer. */
  ouverte?: boolean;
  children: ReactNode;
}) {
  return (
    <details className="as-section-pliee" open={ouverte}>
      <summary><Icon name="chevron-right" size={16} /><span className="as-section-titre">{titre}</span><span className="as-section-ligne">{resume}</span></summary>
      <div className="as-section-corps">{children}</div>
    </details>
  );
}

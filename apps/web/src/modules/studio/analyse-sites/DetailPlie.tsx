import type { ReactNode } from "react";
import { Icon } from "../../../components/Icon";
import "./detail-plie.css";

/** Section secondaire d'une carte, pliée par défaut : son résumé tient sur la ligne du titre. */
export function DetailPlie({ titre, resume, children }: { titre: string; resume: string; children: ReactNode }) {
  return (
    <details className="as-detail">
      <summary>
        <Icon name="chevron-down" size={16} className="as-detail-chevron" />
        <span>{titre}</span>
        <span className="as-detail-resume" translate="no">{resume}</span>
      </summary>
      {children}
    </details>
  );
}

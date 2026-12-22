import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "../../../components/Icon";
import "./section-pliee.css";

/**
 * Section de carte pliable, pliée par défaut, avec un résumé d'une ligne toujours visible (maquette validée le
 * 22.12.2026 : trajectoire solaire, puis trajets et offre de services).
 *
 * Règle du 22.12.2026 (étape Livrer) : un résumé qui dit un état n'est jamais coupé (`entier`) ; seul un texte saisi peut
 * l'être. Une section qui contient une erreur l'annonce dans son résumé et s'ouvre (`ouvrirSi`) : elle ne se referme pas
 * d'elle-même quand l'erreur disparaît.
 */
export function SectionPliee({ titre, resume, ouverte = false, ouvrirSi = false, entier = false, children, ...attributs }: {
  titre: ReactNode;
  resume: ReactNode;
  /** Seulement pour une section que la personne vient d'ajouter ou d'enregistrer. */
  ouverte?: boolean;
  /** Ouvre la section quand la condition devient vraie (erreur à lire, saut vers un champ). */
  ouvrirSi?: boolean;
  /** Résumé d'état : écrit en entier, sur plusieurs lignes au besoin. */
  entier?: boolean;
  children: ReactNode;
} & { [donnee: `data-${string}`]: string }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (ouvrirSi && ref.current) ref.current.open = true;
  }, [ouvrirSi]);
  return (
    <details ref={ref} className="as-section-pliee" open={ouverte} {...attributs}>
      <summary><Icon name="chevron-right" size={16} /><span className="as-section-titre">{titre}</span><span className={entier ? "as-section-ligne as-section-ligne-entiere" : "as-section-ligne"}>{resume}</span></summary>
      <div className="as-section-corps">{children}</div>
    </details>
  );
}

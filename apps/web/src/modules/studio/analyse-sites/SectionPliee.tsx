import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "../../../components/Icon";
import "./section-pliee.css";

/**
 * Section de carte pliable, pliée par défaut, avec un résumé d'une ligne toujours visible (maquette validée le
 * 22.12.2026 : trajectoire solaire, puis trajets et offre de services ; Studio 06 le même jour).
 *
 * Règle du 22.12.2026 (étape Livrer) : un résumé qui dit un état n'est jamais coupé (`entier`) ; seul un texte saisi peut
 * l'être. Une section qui contient une erreur l'annonce dans son résumé et s'ouvre (`ouvrirSi`) : elle ne se referme pas
 * d'elle-même quand l'erreur disparaît.
 *
 * Sans `surBascule`, la section garde son ouverture d'elle-même (`ouverte` : état initial). Avec `surBascule`,
 * l'ouverture est tenue par l'appelant : elle survit à un changement d'onglet ou à un rechargement du contenu.
 * `ton="erreur"` : la section bloque l'enregistrement ; le résumé le dit en mots (« Bloquant : … »), la couleur
 * ne fait que le souligner.
 */
export function SectionPliee({ titre, resume, ouverte = false, ouvrirSi = false, entier = false, ton, surBascule, resumeHorsTraduction = false, cle, niveau, children, ...attributs }: {
  titre: ReactNode;
  resume: ReactNode;
  /** Seulement pour une section que la personne vient d'ajouter ou d'enregistrer, ou à remplir en premier. */
  ouverte?: boolean;
  /**
   * Ouvre la section quand la condition devient vraie (erreur à lire, saut vers un champ). Un objet compte par son
   * identité : le même refus rendu une seconde fois rouvre la section repliée entre-temps.
   */
  ouvrirSi?: boolean | object | null;
  /** Résumé d'état : écrit en entier, sur plusieurs lignes au besoin. */
  entier?: boolean;
  ton?: "erreur";
  surBascule?: (ouverte: boolean) => void;
  /** Résumé déjà dans la langue de l'interface (nombres, dates, données de la personne) : hors traduction. */
  resumeHorsTraduction?: boolean;
  /** Clé de la section dans sa page (`data-section`), pour l'ouvrir et la pointer après un refus. */
  cle?: string;
  /** Rang du titre dans la page, pour qui la parcourt par ses titres ; l’aspect ne change pas. */
  niveau?: 2 | 3;
  children: ReactNode;
} & { [donnee: `data-${string}`]: string }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const Titre = niveau ? `h${niveau}` as const : "span";
  useEffect(() => {
    if (ouvrirSi && ref.current) ref.current.open = true;
  }, [ouvrirSi]);
  return (
    <details ref={ref} className="as-section-pliee" open={ouverte} data-ton={ton} data-section={cle}
      onToggle={surBascule && ((e) => { if (e.currentTarget.open !== ouverte) surBascule(e.currentTarget.open); })} {...attributs}>
      <summary>
        <Icon name="chevron-right" size={16} />
        <Titre className="as-section-titre">{titre}</Titre>
        <span className={entier ? "as-section-ligne as-section-ligne-entiere" : "as-section-ligne"} translate={resumeHorsTraduction ? "no" : undefined}>{resume}</span>
      </summary>
      <div className="as-section-corps">{children}</div>
    </details>
  );
}

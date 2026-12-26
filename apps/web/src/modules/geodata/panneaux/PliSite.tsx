/**
 * Section pliable propre à GeoData (indépendance du module : aucun composant partagé). Un bouton de 44 px au moins
 * porte le chevron, le titre et une ligne de résumé ; `aria-expanded` dit l'état, `aria-controls` le corps. Le corps
 * reste monté quand la section est pliée (`hidden`) : la saisie n'est jamais perdue au repli, et l'impression l'ouvre.
 */
import { useId, type ReactNode } from "react";
import { IconeTabler } from "./IconeTabler";
import type { PartieResume, ResumeSite } from "./resumes-site";

export function TexteResume({ parties }: { parties: readonly PartieResume[] }) {
  return <>{parties.map((p, i) => p.alerte ? <span key={i} className="gd-badge gd-badge-alerte" data-gd-pli-alerte>{p.texte}</span>
    : p.traduire ? <span key={i}>{p.texte}</span> : <span key={i} translate="no">{p.texte}</span>)}</>;
}

export function PliSite({ id, titre, resume, ouvert, basculer, classe, attributs, resumeSiPlie, children }: {
  id: string; classe?: string; titre: string; resume: ResumeSite; ouvert: boolean; basculer(): void;
  /** Attributs de la section hôte (repères de recette existants). */
  attributs?: Record<`data-${string}`, string>;
  /** Le corps ouvert redit le résumé : il ne se montre alors que section pliée. */
  resumeSiPlie?: boolean;
  children: ReactNode;
}) {
  const corps = useId();
  return (
    <section className={classe ? `gd-pli ${classe}` : "gd-pli"} data-gd-pli={id} data-gd-pli-ouvert={ouvert ? "oui" : "non"} {...attributs}>
      <h3 className="gd-pli-tete">
        <button type="button" className="gd-pli-bouton" aria-expanded={ouvert} aria-controls={corps} onClick={basculer} data-gd-pli-bouton={id}>
          <span className="gd-pli-chevron"><IconeTabler nom="chevron-right" /></span>
          <span className="gd-pli-texte">
            <span className="gd-pli-titre">{titre}</span>
            <span className="gd-pli-resume" data-ton={resume.ton} data-gd-pli-resume={id} hidden={!!resumeSiPlie && ouvert}><TexteResume parties={resume.parties} /></span>
          </span>
        </button>
      </h3>
      <div id={corps} className="gd-pli-corps" hidden={!ouvert}>{children}</div>
    </section>
  );
}

import { type ReactNode, useState } from "react";
import type { Superposition } from "../../lib/moteur-3d/superpositions";
import "./superpositions.css";

/** Textes de l'écran hôte, déjà dans sa langue. */
export interface TextesLegende {
  /** Étendue « de à » sans unité, pour la plage et pour chaque classe. */
  readonly etendue: (de: number, a: number) => string;
  readonly classes: string;
  readonly sansValeur: (points: number) => string;
  readonly source: string;
  readonly horsCalcul: string;
}

const Pastille = ({ couleur }: { readonly couleur?: string }) => (
  <span className={`superposition-pastille${couleur ? "" : " est-sans-valeur"}`} style={couleur ? { background: couleur } : undefined} aria-hidden="true" />
);

/**
 * Légende commune des superpositions d'analyse : titre, plage et unité toujours lisibles ; classes, points sans valeur,
 * source et limites du calcul dans la partie ouverte. Pliée au départ sur téléphone, où elle montre la bande de couleurs.
 */
export function LegendeSuperposition({ superposition: s, textes }: { readonly superposition: Superposition; readonly textes: TextesLegende }) {
  const [ouverte, setOuverte] = useState(() => !window.matchMedia("(max-width: 760px)").matches);
  return (
    <details className="superposition-legende" data-superposition open={ouverte} onToggle={(e) => setOuverte(e.currentTarget.open)}>
      <summary>
        <span className="superposition-titre">
          <b>{s.titre}</b>
          <span data-superposition-plage>{s.classes.length > 0 ? `${textes.etendue(s.min, s.max)} ${s.unite}` : s.aPart?.texte}</span>
        </span>
        <svg viewBox="0 0 24 24" width={20} height={20} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
          aria-hidden="true" focusable="false" data-picto="tabler:chevron-up"><path d="M6 15l6 -6l6 6" /></svg>
        {!ouverte && <span className="superposition-bande" aria-hidden="true">{s.classes.map((c) => <Pastille key={c.de} couleur={c.couleur} />)}</span>}
      </summary>
      <div className="superposition-corps">
        <ul>
          {[...s.classes].reverse().map((c) => <li key={c.de} data-superposition-classe><Pastille couleur={c.couleur} />{textes.etendue(c.de, c.a)}</li>)}
          {s.aPart && <li data-superposition-a-part><Pastille couleur={s.aPart.couleur} />{s.aPart.texte}</li>}
          {s.pointsSansValeur > 0 && <li data-superposition-sans-valeur><Pastille />{textes.sansValeur(s.pointsSansValeur)}</li>}
        </ul>
        {s.classes.length > 0 && <p>{textes.classes}</p>}
        <dl>
          <div><dt>{textes.source}</dt> <dd translate="no" data-superposition-source>{s.source}</dd></div>
          {s.horsCalcul.length > 0 && <div><dt>{textes.horsCalcul}</dt> <dd data-superposition-hors-calcul>{s.horsCalcul.join(", ")}</dd></div>}
        </dl>
      </div>
    </details>
  );
}

/** Superposition retirée de la vue : ce qui n'est plus montré, pourquoi, et de quoi la refaire. */
export function SuperpositionRetiree({ titre, motif, actions }: { readonly titre: string; readonly motif: string; readonly actions: ReactNode }) {
  return (
    <section className="superposition-legende superposition-retiree" data-superposition-retiree>
      <b>{titre}</b>
      <p role="status">{motif}</p>
      <div>{actions}</div>
    </section>
  );
}

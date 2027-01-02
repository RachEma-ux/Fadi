import { useMemo, useState, type ReactNode } from "react";
import { NOMBRES } from "../../../lib/i18n";
import "./scene-soleil.css";
import { LEGENDE, MESSAGES_OMBRES as O, MOTIFS_VUE } from "./messages-ombres";
import { dessinerScene, motifVueScene, type SceneSolaire, type Trait, type VueEtude } from "./vues-resultat";

const POINTS: readonly Trait[] = ["recepteur", "soleil"];
const OUVERTS: readonly Trait[] = ["course", "cachee", "rayon", "guide", "horizon"];
const SANS_ORIENTATION: readonly VueEtude[] = ["Plan 2D", "Coupe"];

/** Barre d'échelle : la plus grande longueur 1, 2 ou 5 × 10ⁿ qui tient dans le quart du dessin. */
export function longueurBarre(metre: number, largeur: number): number {
  const maximum = largeur / 4 / metre, base = 10 ** Math.floor(Math.log10(maximum));
  return [5, 2, 1].map(f => f * base).find(l => l <= maximum)!;
}

/** Vue d'une scène solaire déjà calculée. Changer de vue ou d'orientation ne fait que la projeter autrement. */
export function SceneSoleil({ scene, vue, legende }: { scene: SceneSolaire; vue: VueEtude; legende: ReactNode }) {
  const [orientation, definirOrientation] = useState(150);
  const motif = motifVueScene(vue, scene);
  const dessin = useMemo(() => motif ? null : dessinerScene(scene, vue, orientation), [scene, vue, orientation, motif]);
  if (!dessin) return <p role="status" className="as-scene-motif">{motif && MOTIFS_VUE[motif]}</p>;

  const [x, y, l, h] = dessin.cadre;
  const barre = dessin.metre === null ? null : longueurBarre(dessin.metre, l);
  const traits = [...new Set(dessin.traces.map(t => t.trait))].filter(t => LEGENDE[t]);
  return (
    <figure className="as-vue-soleil">
      <svg viewBox={`${x} ${y} ${l} ${h}`} role="img" aria-label={O.representation.replace("{0}", vue)}>
        {dessin.traces.map(({ trait, points }, i) => POINTS.includes(trait)
          ? <circle key={i} className={`as-trait-${trait}`} cx={points[0]![0]} cy={points[0]![1]} r={trait === "soleil" ? 5 : 3} />
          : OUVERTS.includes(trait)
            ? <polyline key={i} className={`as-trait-${trait}`} points={points.join(" ")} />
            : <polygon key={i} className={`as-trait-${trait}`} points={points.join(" ")} />)}
      </svg>
      <figcaption>
        <p>{legende} · {vue}</p>
        {(dessin.nord || barre !== null) && <p className="as-scene-echelle">
          {barre !== null && <><span aria-hidden="true" className="as-scene-barre" style={{ width: `${100 * barre * dessin.metre! / l}%` }} />{barre.toLocaleString(NOMBRES)} m</>}
          {dessin.nord && <span>{O.nordEnHaut}</span>}
        </p>}
        <ul className="as-scene-legende" aria-label={O.legende}>
          {traits.map(t => <li key={t}><span aria-hidden="true" className={`as-cle as-cle-${t}`} />{LEGENDE[t]}</li>)}
        </ul>
        {!SANS_ORIENTATION.includes(vue) && (
          <label className="as-scene-orientation">{O.orientation} <output translate="no">{orientation}°</output>
            <input type="range" min={0} max={355} step={5} value={orientation} onChange={e => definirOrientation(Number(e.target.value))} />
          </label>
        )}
      </figcaption>
    </figure>
  );
}

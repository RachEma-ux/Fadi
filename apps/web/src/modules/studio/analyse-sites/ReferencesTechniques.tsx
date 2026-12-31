import { useEffect, useRef } from "react";
import { Icon } from "../../../components/Icon";

/**
 * Section pliée « Références techniques » (visa du coordinateur, 22.12.2026) : identifiants, révisions et empreintes
 * entières n'apparaissent à l'écran que là, repliés par défaut ; le reste de l'aperçu parle par noms et titres.
 * À l'impression la section est ouverte (contre-revue du 22.12.2026, P2) : un `<details>` plié ne s'imprime pas, et le
 * papier doit dire de quel site et de quelles sources il parle.
 */
export function ReferencesTechniques({ titre, libelle, lignes, impression = false, ...attributs }: {
  titre: string; libelle: string; lignes: readonly { cle: string; texte: string }[]; impression?: boolean;
} & { [donnee: `data-${string}`]: string }) {
  const ref = useOuvertALImpression<HTMLDetailsElement>();
  if (lignes.length === 0) return null;
  return (
    <details ref={ref} className="as-references-techniques" open={impression || undefined} {...attributs}>
      <summary><Icon name="chevron-right" size={16} />{titre}</summary>
      <ul aria-label={libelle}>{lignes.map((l) => <li key={l.cle}><code translate="no">{l.texte}</code></li>)}</ul>
    </details>
  );
}

/**
 * Ouvre un `<details>` pour toute impression du navigateur (`beforeprint`, Ctrl+P compris) ; l'état choisi par
 * l'utilisateur revient après (`afterprint`). La feuille préparée par l'écran (`impression`) l'ouvre par `open`.
 */
export function useOuvertALImpression<T extends HTMLDetailsElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    let avant: boolean | null = null;
    const ouvrir = () => { const el = ref.current; if (el) { avant = el.open; el.open = true; } };
    const rendre = () => { const el = ref.current; if (el && avant !== null) el.open = avant; avant = null; };
    window.addEventListener("beforeprint", ouvrir);
    window.addEventListener("afterprint", rendre);
    return () => { window.removeEventListener("beforeprint", ouvrir); window.removeEventListener("afterprint", rendre); };
  }, []);
  return ref;
}

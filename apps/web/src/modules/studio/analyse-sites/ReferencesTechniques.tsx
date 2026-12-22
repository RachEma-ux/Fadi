/**
 * Section pliée « Références techniques » (visa du coordinateur, 22.12.2026) : identifiants, révisions et empreintes
 * entières n'apparaissent à l'écran que là, repliés par défaut ; le reste de l'aperçu parle par noms et titres.
 */
export function ReferencesTechniques({ titre, libelle, lignes, ...attributs }: {
  titre: string; libelle: string; lignes: readonly { cle: string; texte: string }[];
} & { [donnee: `data-${string}`]: string }) {
  if (lignes.length === 0) return null;
  return (
    <details {...attributs}>
      <summary>{titre}</summary>
      <ul aria-label={libelle}>{lignes.map((l) => <li key={l.cle}><code translate="no">{l.texte}</code></li>)}</ul>
    </details>
  );
}

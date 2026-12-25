/**
 * Libération des effets du lecteur de présentation (A6, revue #810) : `EffectComposer.dispose()` ne libère que ses deux
 * cibles et sa passe de copie, pas les passes ajoutées par l'hôte (halo `UnrealBloomPass`, étalonnage, sortie), qui
 * tiennent leurs propres cibles et matériaux. Chaque passe est libérée une seule fois, puis le composeur.
 * Sans React ni DOM.
 */
export interface PasseLiberable {
  dispose?: () => void;
}

export interface ComposeurLiberable {
  readonly passes: readonly PasseLiberable[];
  dispose(): void;
}

export function libererComposeur(composeur: ComposeurLiberable): void {
  const liberees = new Set<PasseLiberable>();
  for (const passe of composeur.passes) {
    if (liberees.has(passe)) continue;
    liberees.add(passe);
    passe.dispose?.();
  }
  composeur.dispose();
}

/**
 * Étage d'un objet IFC : contenance spatiale, puis agrégation (une volée hérite de l'étage de son escalier, un meuble de
 * celui de sa pièce). Tous les liens comptent, dans n'importe quel ordre du fichier ; quand ils mènent à des étages
 * différents, aucun n'est choisi.
 */
export interface EtageAmbiguIfc {
  readonly globalId: string;
  readonly classe: string;
  readonly nom: string;
  /** Noms des étages auxquels le fichier rattache l'objet, dans l'ordre de leurs numéros. */
  readonly etages: readonly string[];
}

export interface LiensSpatiauxIfc {
  readonly estEtage: (id: number) => boolean;
  /** Parents de chaque entité : structures qui la contiennent et ensembles dont elle fait partie. */
  readonly parents: ReadonlyMap<number, ReadonlySet<number>>;
}

export function ajouterParentIfc(parents: Map<number, Set<number>>, enfant: number, parent: number): void {
  const p = parents.get(enfant);
  if (p) p.add(parent);
  else parents.set(enfant, new Set([parent]));
}

/** Étages atteints depuis une entité, sans remonter au-delà d'un étage : aucun, un seul ou plusieurs (ambigu). */
export function etagesAtteintsIfc(id: number, l: LiensSpatiauxIfc): readonly number[] {
  const vus = new Set([id]);
  const pile = [id];
  const etages: number[] = [];
  while (pile.length) for (const p of l.parents.get(pile.pop()!) ?? []) {
    if (vus.has(p)) continue;
    vus.add(p);
    if (l.estEtage(p)) etages.push(p);
    else pile.push(p);
  }
  return etages.sort((a, b) => a - b);
}

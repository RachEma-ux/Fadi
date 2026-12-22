/**
 * Clés d'un objet reçu qui ont un sens pour le langage. `__proto__` n'est jamais une donnée : un dessin ou une opération
 * qui la porte est refusé. Les autres noms (« constructor »…) restent des noms admis pour une propriété ; ils s'écrivent
 * et se lisent comme des clés propres, jamais comme celles dont tout objet hérite.
 */
export const portePrototype = (o: object): boolean => Object.hasOwn(o, "__proto__");

/** Vrai si aucune valeur, à aucun niveau, ne porte la clé réservée. */
export function sansCleReservee(valeur: unknown): boolean {
  const pile: unknown[] = [valeur];
  while (pile.length) {
    const v = pile.pop();
    if (typeof v !== "object" || v === null) continue;
    if (portePrototype(v)) return false;
    for (const x of Object.values(v)) if (typeof x === "object" && x !== null) pile.push(x);
  }
  return true;
}

const definir = (o: object, cle: string, value: unknown): void => { Object.defineProperty(o, cle, { value, enumerable: true, configurable: true, writable: true }); };

/** Range `valeur` sous `groupe` puis `cle`, en clés propres. */
export function ranger(table: Record<string, Record<string, unknown>>, groupe: string, cle: string, valeur: unknown): void {
  if (!Object.hasOwn(table, groupe)) definir(table, groupe, {});
  definir(table[groupe]!, cle, valeur);
}

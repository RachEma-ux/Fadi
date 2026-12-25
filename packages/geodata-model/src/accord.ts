/** Accord d'un nom compté dans un texte d'interface : 0 et 1 au singulier, comme le veut le français (« 1 commande », « 2 commandes »). */
export const accord = (n: number, singulier: string, pluriel = `${singulier}s`): string => `${n} ${n < 2 ? singulier : pluriel}`;

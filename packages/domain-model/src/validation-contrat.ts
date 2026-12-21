export const empreinteContratValide = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);

/** La clé choisie doit inclure tout le contenu, pas seulement l'identifiant ou le hash annoncé. */
export function memeJeuApprouve<T>(a: readonly T[], b: readonly T[], cle: (v: T) => string): boolean {
  const ka = new Set(a.map(cle)), kb = new Set(b.map(cle));
  return ka.size === a.length && kb.size === b.length && ka.size === kb.size && [...ka].every((k) => kb.has(k));
}

/** X-229 · limite d'emprise au sol retenue par le projet : lue telle que servie, jamais complétée. */
export interface LimiteRetenue {
  readonly etat: "attestee";
  readonly maximum: number;
  readonly document: string;
  readonly reference: string;
  readonly etude: string;
  readonly publication: string;
}
const MOTIFS = ["aucune", "declaree", "retiree", "archivee", "modifiee"] as const;
export type MotifLimite = (typeof MOTIFS)[number];
/** Limite d'avant : nommée, jamais reprise d'elle-même. */
export interface LimitePrecedente { readonly etude: string; readonly publication: string; readonly reprenable: boolean }
export type LimiteProjet = { readonly etat: MotifLimite; readonly precedente: LimitePrecedente | null } | LimiteRetenue;

const objet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const texte = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";

/** Lève si la réponse est mal formée : l'écran dit alors que la limite n'a pas pu être lue. */
export function lireLimiteProjet(v: unknown): LimiteProjet {
  if (!objet(v)) throw new Error("limite illisible");
  const motif = MOTIFS.find(m => m === v.etat), p = v.precedente;
  if (motif) return { etat: motif, precedente: objet(p) && typeof p.etudeNom === "string" && texte(p.publication)
    ? { etude: p.etudeNom, publication: p.publication, reprenable: p.reprenable === true } : null };
  const l = v.limite;
  if (v.etat !== "attestee" || !objet(l) || typeof l.valeurM2 !== "number" || !Number.isFinite(l.valeurM2) || l.valeurM2 <= 0
    || !texte(l.documentNom) || !texte(l.reference) || typeof l.etudeNom !== "string" || !texte(l.publication)) throw new Error("limite illisible");
  return { etat: "attestee", maximum: l.valeurM2, document: l.documentNom, reference: l.reference, etude: l.etudeNom, publication: l.publication };
}

/** Référence de transport uniquement : aucun module métier, accès ou téléchargement implicite. */
export type ReferenceModele = {
  readonly origine: "atelier" | "planche";
  readonly id: string;
  readonly revision: string | number;
};

export function objetContrat(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
}

export function champsContrat(v: Record<string, unknown>, attendus: readonly string[]): boolean {
  return Object.keys(v).length === attendus.length && attendus.every((champ) => Object.hasOwn(v, champ));
}

export const texteContrat = (v: unknown, longueur = 240): v is string =>
  typeof v === "string" && v.length > 0 && v.length <= longueur && v === v.trim() && !/[\x00-\x1f\x7f]/.test(v);

export const entierContrat = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;

export const mesureContrat = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

export const revisionContrat = (v: unknown): v is string | number => texteContrat(v) || entierContrat(v);

export function listeContrat<T>(v: unknown, max: number, est: (v: unknown) => v is T): v is T[] {
  if (!Array.isArray(v) || v.length > max) return false;
  for (let i = 0; i < v.length; i++) if (!Object.hasOwn(v, i) || !est(v[i])) return false;
  return true;
}

export function referenceModeleValide(v: unknown): v is ReferenceModele {
  return objetContrat(v) && champsContrat(v, ["origine", "id", "revision"])
    && (v["origine"] === "atelier" || v["origine"] === "planche")
    && texteContrat(v["id"]) && revisionContrat(v["revision"]);
}

export const cleReferenceModele = (v: ReferenceModele): string => JSON.stringify([v.origine, v.id, v.revision]);

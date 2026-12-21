type Brut = Record<string, unknown>;
export const lireObjetNatif = (v: unknown): Brut | null =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? v as Brut : null;
export const lireIdentifiantNatif = (v: unknown): string | null =>
  typeof v === "string" && v.length > 0 && v.trim() === v && !Object.hasOwn(Object.prototype, v) && v !== "prototype" ? v : null;
export const lireNombreNatif = (v: unknown): number | null => typeof v === "number" && Number.isFinite(v) ? v : null;

type FamilleObjet = "walls" | "doors" | "windows";
export interface LigneObjetNatif { famille: FamilleObjet; niveauId: string; brut: Brut | null; occurrences: number }

/** Un identifiant d’objet est global dans l’Atelier ; deux usages, même sur deux niveaux, restent ambigus. */
export function lignesObjetNatif(plans: Brut | null): LigneObjetNatif[] {
  const comptes = new Map<string, number>();
  const lignes: Omit<LigneObjetNatif, "occurrences">[] = [];
  for (const [niveauId, valeur] of Object.entries(plans ?? {})) {
    const niveau = lireObjetNatif(valeur);
    for (const f of ["walls", "doors", "windows", "stairs", "columns", "paths", "dims", "texts"] as const) {
      const objets = niveau?.[f];
      if (!Array.isArray(objets)) continue;
      for (const v of objets) {
        const brut = lireObjetNatif(v);
        const id = lireIdentifiantNatif(brut?.["id"]);
        if (id !== null) comptes.set(id, (comptes.get(id) ?? 0) + 1);
        if (f === "walls" || f === "doors" || f === "windows") lignes.push({ famille: f, niveauId, brut });
      }
    }
  }
  return lignes.map((l) => ({ ...l, occurrences: comptes.get(lireIdentifiantNatif(l.brut?.["id"]) ?? "") ?? 0 }));
}

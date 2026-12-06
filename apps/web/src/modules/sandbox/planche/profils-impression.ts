export interface ProfilImpression {
  readonly nom: string;
  readonly plateauMm: readonly [number, number, number];
  readonly echelle: number;
  readonly seuilMm: number;
}
export const MAX_PROFILS_IMPRESSION = 20;
type Stockage = Pick<Storage, "getItem" | "setItem">;
function cle(compte: string): string {
  if (!compte) throw new Error("Compte non confirmé");
  return "fadi.planche.impression.1:" + encodeURIComponent(compte);
}
function valider(p: unknown): ProfilImpression[] | null {
  if (!Array.isArray(p) || p.length > MAX_PROFILS_IMPRESSION) return null;
  const v = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x >= 0.000001 && x <= 1_000_000;
  const resultat: ProfilImpression[] = [];
  const uniques = new Set<string>();
  for (const b of p) {
    if (!b || typeof b !== "object") return null;
    const nom = typeof b.nom === "string" ? b.nom.trim() : "";
    const a = b.plateauMm;
    const k = nom.toLocaleLowerCase("fr");
    if (!nom || nom.length > 60 || /[\x00-\x1f\x7f]/.test(nom) || uniques.has(k) || !Array.isArray(a) || a.length !== 3 || !v(a[0]) || !v(a[1]) || !v(a[2]) || !v(b.echelle) || !v(b.seuilMm)) return null;
    uniques.add(k);
    resultat.push({ nom, plateauMm: [a[0], a[1], a[2]], echelle: b.echelle, seuilMm: b.seuilMm });
  }
  return resultat;
}

export function lireProfilsImpression(s: Stockage, compte: string): readonly ProfilImpression[] {
  const brut = s.getItem(cle(compte));
  if (!brut) return [];
  try { return valider(JSON.parse(brut)) ?? []; }
  catch { return []; }
}
export function enregistrerProfilsImpression(s: Stockage, compte: string, profils: unknown): void {
  const p = valider(profils);
  if (!p) throw new Error("Profil d’impression invalide");
  s.setItem(cle(compte), JSON.stringify(p));
}

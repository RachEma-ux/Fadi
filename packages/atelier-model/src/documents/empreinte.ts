/**
 * Empreinte reproductible d'un ensemble d'entrées (FNV-1a 64 bits sur une sérialisation à clés triées) : mêmes
 * entrées, même empreinte, dans le navigateur comme sur le serveur. Sert à la fraîcheur des documents dérivés
 * (cahier §5.9 : chaque vue porte ses objets référencés, sa révision et son empreinte).
 */

/** Sérialisation JSON à clés triées (les objets du modèle n'ont pas d'ordre de clés garanti). */
export function serialisationStable(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return `[${v.map(serialisationStable).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${serialisationStable(o[k])}`)
    .join(",")}}`;
}

/** FNV-1a 64 bits (deux moitiés de 32 bits), en hexadécimal sur 16 caractères ; le texte peut arriver par morceaux. */
function calculEmpreinte(): { readonly ajouter: (texte: string) => void; readonly valeur: () => string } {
  let h1 = 0x811c9dc5;
  let h2 = 0xcbf29ce4;
  return {
    ajouter(texte) {
      for (let i = 0; i < texte.length; i++) {
        const c = texte.charCodeAt(i);
        h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
        h2 = Math.imul(h2 ^ ((c * 31 + (h1 & 0xff)) & 0xffff), 0x01000193) >>> 0;
      }
    },
    valeur: () => h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0"),
  };
}
export function empreinte(texte: string): string {
  const calcul = calculEmpreinte();
  calcul.ajouter(texte);
  return calcul.valeur();
}

export const empreinteDe = (v: unknown): string => empreinte(serialisationStable(v));

const MORCEAU = 32_768;
const simple = (v: unknown): boolean => v === null || typeof v !== "object";
/** Point, triplet, valeur seule : sérialisé d'un trait. */
const court = (v: unknown): boolean => {
  if (simple(v)) return true;
  const valeurs = Array.isArray(v) ? v : Object.values(v as object);
  return valeurs.length <= 16 && valeurs.every(simple);
};

/** Même valeur que `empreinteDe`, calculée par étapes : pour un modèle entier, que le serveur ne traite pas d'un trait. */
export function* etapesEmpreinteDe(v: unknown): Generator<void, string, void> {
  const calcul = calculEmpreinte();
  let attente = "";
  function* ecrire(x: unknown): Generator<void, void, void> {
    if (court(x)) attente += serialisationStable(x);
    else {
      const tableau = Array.isArray(x);
      const o = x as Record<string, unknown>;
      const cles = tableau ? null : Object.keys(o).filter((k) => o[k] !== undefined).sort();
      const n = cles ? cles.length : (x as unknown[]).length;
      attente += tableau ? "[" : "{";
      for (let i = 0; i < n; i++) {
        if (i) attente += ",";
        if (cles) attente += `${JSON.stringify(cles[i])}:`;
        const e = cles ? o[cles[i]!] : (x as unknown[])[i];
        if (court(e)) attente += serialisationStable(e);
        else yield* ecrire(e);
        if (attente.length > MORCEAU) {
          calcul.ajouter(attente);
          attente = "";
          yield;
        }
      }
      attente += tableau ? "]" : "}";
    }
  }
  yield* ecrire(v);
  calcul.ajouter(attente);
  return calcul.valeur();
}

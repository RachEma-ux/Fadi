/**
 * Textes qui alimentent un champ de `phrases` (`position-formes.ts`) sans y être écrits : la valeur proposée d'un
 * paramètre de script ou de graphe, et la ligne d'une proposition qui la rappelle. Ils suivent la règle de ce champ.
 */
import { PROPRIETE_MASQUEE } from "./position-proprietes.js";

type Json = Record<string, unknown>;
const estObjet = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

/** Textes rangés sous un champ de `phrases`, à toute profondeur. */
function textes(v: unknown, phrases: ReadonlySet<string>): string[] {
  if (Array.isArray(v)) return v.flatMap((x) => textes(x, phrases));
  return estObjet(v) ? Object.entries(v).flatMap(([k, x]) => (typeof x === "string" ? (phrases.has(k) ? [x] : []) : textes(x, phrases))) : [];
}

/** Un paramètre est cité par `$nom`, seul, ou par `{nom}` dans un texte (`scripts.ts`). */
const cites = (t: string): string[] => (t.startsWith("$") ? [t.slice(1)] : [...t.matchAll(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g)].map((m) => m[1]!));

/** « Libellé = » d'une ligne dont la valeur se retrouve dans une phrase, sinon `null`. Un paramètre n'y porte que 200 caractères. */
function libelleDe(texte: string, phrases: readonly string[]): string | null {
  for (let i = texte.indexOf(" = "); i >= 0; i = texte.indexOf(" = ", i + 1)) {
    const valeur = texte.slice(i + 3);
    if (valeur && !Number.isFinite(Number(valeur)) && phrases.some((p) => p.includes(valeur.slice(0, 200)))) return texte.slice(0, i + 3);
  }
  return null;
}

/** Remplace dans `copie`, déjà relue, les textes de `v` qui alimentent une phrase. */
export function masquerSources(v: Json, copie: Json, phrases: ReadonlySet<string>): void {
  if (!phrases.size) return;
  /** Liste relue, chaque élément avec celui d'origine ; une liste non servie reste ce qu'elle est. */
  const relire = (cle: string, rendre: (origine: Json, lu: Json) => Json) => {
    const origine = v[cle], lue = copie[cle];
    if (Array.isArray(origine) && Array.isArray(lue)) copie[cle] = lue.map((x, i) => (estObjet(x) && estObjet(origine[i]) ? rendre(origine[i], x) : x));
  };
  if (Array.isArray(v["parametres"]) || Array.isArray(v["noeuds"])) {
    const noms = new Set(textes(v, phrases).flatMap(cites));
    for (const cle of ["parametres", "noeuds"]) relire(cle, (p, lu) => (noms.has(String(p["nom"])) && typeof lu["defaut"] === "string" ? { ...lu, defaut: PROPRIETE_MASQUEE } : lu));
  }
  if (Array.isArray(v["hypotheses"]) && Array.isArray(v["commandes"])) {
    const ecrites = textes(v["commandes"], phrases);
    relire("hypotheses", (h, lu) => {
      const libelle = typeof h["texte"] === "string" ? libelleDe(h["texte"], ecrites) : null;
      // Un libellé que la relecture a déjà changé part avec sa valeur.
      return libelle === null ? lu : { ...lu, texte: String(lu["texte"]).startsWith(libelle) ? libelle + PROPRIETE_MASQUEE : PROPRIETE_MASQUEE };
    });
  }
}

/** Réglages F11.4 du document, absents par défaut. Aucune catégorie livrée par Fadi. */
export const UNITES_METRE_CLASSE = ["u", "m", "m²", "m³"] as const;
export type UniteMetreClasse = (typeof UNITES_METRE_CLASSE)[number];
export const GENRES_METRE_CLASSE = ["objet", "mur", "dalle", "toiture", "baie", "escalier", "local"] as const;
export type GenreMetreClasse = (typeof GENRES_METRE_CLASSE)[number];
export const CHAMPS_METRE_CLASSE = ["nom", "balise", "matiere", "genre"] as const;
export type ChampMetreClasse = (typeof CHAMPS_METRE_CLASSE)[number];
export interface CategorieMetreClasse {
  readonly id: string;
  readonly lot: string;
  readonly code: string;
  readonly libelle: string;
  readonly unite: UniteMetreClasse;
  readonly couleur: string;
}
export interface RegleMetreClasse {
  readonly id: string;
  readonly champ: ChampMetreClasse;
  /** Genre codifié, identifiant de balise/matière, ou fragment du nom. */
  readonly valeur: string;
  readonly categorie: string;
}
export interface AffectationMetreClasse {
  readonly objet: string;
  readonly categorie: string;
}
export interface ConfigurationMetreClasse {
  readonly categories: readonly CategorieMetreClasse[];
  readonly regles: readonly RegleMetreClasse[];
  readonly affectations: readonly AffectationMetreClasse[];
}
export const METRE_CLASSE_VIDE: ConfigurationMetreClasse = Object.freeze({
  categories: Object.freeze([]), regles: Object.freeze([]), affectations: Object.freeze([]),
});
export const LIMITES_METRE_CLASSE = Object.freeze({ categories: 200, regles: 300, affectations: 10000 });
export const identifiantMetreClasse = (v: unknown): v is string =>
  typeof v === "string" && /^[a-z\d][\w:-]{0,79}$/i.test(v);
const enregistrement = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const texte = (v: unknown, max: number): v is string =>
  typeof v === "string" && v.length <= max && !!v.trim() && !/[\u0000-\u001f\u007f]/u.test(v);
const unique = (s: Set<string>, v: string) => !s.has(v) && !!s.add(v);
const membre = <T extends string>(l: readonly T[], v: unknown): v is T => l.some(x => x === v);
export function estConfigurationMetreClasse(x: unknown): x is ConfigurationMetreClasse {
  if (!enregistrement(x)) return false;
  const { categories: c, regles: r, affectations: a } = x;
  if (!Array.isArray(c) || !Array.isArray(r) || !Array.isArray(a) ||
    c.length > LIMITES_METRE_CLASSE.categories || r.length > LIMITES_METRE_CLASSE.regles ||
    a.length > LIMITES_METRE_CLASSE.affectations) return false;
  const categories = new Set<string>(), codes = new Set<string>(), regles = new Set<string>(), objets = new Set<string>();
  return c.every(x => enregistrement(x) && identifiantMetreClasse(x.id) && unique(categories, x.id)
    && texte(x.lot, 80) && texte(x.code, 80) && unique(codes, JSON.stringify([x.lot.trim().toLowerCase(), x.code.trim().toLowerCase()]))
    && texte(x.libelle, 160) && membre(UNITES_METRE_CLASSE, x.unite) && typeof x.couleur === "string" && /^#[0-9a-f]{6}$/i.test(x.couleur))
    && r.every(x => enregistrement(x) && identifiantMetreClasse(x.id) && unique(regles, x.id) && membre(CHAMPS_METRE_CLASSE, x.champ)
      && (x.champ === "genre" ? membre(GENRES_METRE_CLASSE, x.valeur) : x.champ === "nom" ? texte(x.valeur, 160) : identifiantMetreClasse(x.valeur))
      && typeof x.categorie === "string" && categories.has(x.categorie))
    && a.every(x => enregistrement(x) && texte(x.objet, 4096) && unique(objets, x.objet)
      && typeof x.categorie === "string" && categories.has(x.categorie));
}

/**
 * Une extension applique une opération pendant un geste : le geste continue si tout ce qu'il a désigné est encore dans le
 * dessin, inchangé. Sinon l'outil repart de zéro, et la Planche le dit : poursuivre viserait un objet qui n'est plus le même.
 */
import type { Contexte, Modele } from "@parcours/sandbox-planche-model";

const TABLES = ["sommets", "aretes", "faces", "courbes", "occurrences"] as const;
const ANNOTATIONS = ["cotes", "textes", "guides", "plansDeCoupe"] as const;
const estModele = (v: object): boolean => "racine" in v && "definitions" in v;

/** Textes portés par l'état d'un outil, sauf les dessins gardés pour corriger la dernière opération. */
function textes(v: unknown, vus: Set<string>, passes: Set<object>): void {
  if (typeof v === "string") { vus.add(v); return; }
  if (!v || typeof v !== "object" || passes.has(v)) return;
  passes.add(v);
  if (estModele(v)) return;
  if (v instanceof Map) for (const [k, x] of v) { textes(k, vus, passes); textes(x, vus, passes); }
  else for (const [k, x] of v instanceof Set || Array.isArray(v) ? [...v].map((y) => ["", y] as const) : Object.entries(v)) if (k !== "derniere") textes(x, vus, passes);
}
/** Entité désignée par un identifiant : elle-même et les points qui la portent. */
function entite(m: Modele, id: string): readonly unknown[] {
  const c = [m.racine, ...Object.values(m.definitions).map((d) => d.contenu)].find((x: Contexte) => TABLES.some((t) => x[t][id]));
  if (!c) { const t = ANNOTATIONS.find((x) => m.annotations?.[x]?.[id]); return t ? [m.annotations![t]![id]] : []; }
  const a = c.aretes[id], f = c.faces[id], k = c.courbes[id], o = c.occurrences[id];
  const sommets = a ? [a.a, a.b] : f ? [...f.exterieur, ...f.trous.flat()] : k ? k.aretes.flatMap((e) => { const x = c.aretes[e]; return x ? [x.a, x.b] : []; }) : [];
  return [c.sommets[id], a, f, k, o, o && m.definitions[o.definition], ...sommets.map((s) => c.sommets[s]?.position)];
}

/** L'état du geste vaut-il encore dans `apres` ? */
export function gesteTient(etat: unknown, avant: Modele, apres: Modele): boolean {
  const vus = new Set<string>();
  textes(etat, vus, new Set());
  for (const id of vus) {
    const a = entite(avant, id);
    if (a.length && JSON.stringify(a) !== JSON.stringify(entite(apres, id))) return false;
  }
  return true;
}

/**
 * L'état gardé, sans de quoi corriger l'opération d'avant (longueur retapée, Ctrl +) : elle n'est plus la dernière du
 * dessin, la refaire depuis son dessin de départ effacerait ce que l'extension vient d'ajouter.
 */
export function sansCorrection<T>(etat: T): T {
  if (!etat || typeof etat !== "object") return etat;
  const perdues = Object.entries(etat).filter(([, v]) => v !== null && typeof v === "object" && Object.values(v).some((x) => x !== null && typeof x === "object" && estModele(x))).map(([k]) => k);
  // La saisie retapée d'une ligne à pente reprend la direction de la première : sans elle, le curseur en redonne une.
  return perdues.length ? { ...etat, ...Object.fromEntries(perdues.map((k) => [k, null])), ...(perdues.includes("pentePosee") ? { inference: null } : {}) } : etat;
}

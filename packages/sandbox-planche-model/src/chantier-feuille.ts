import type { Id } from "./geometrie-libre.js";

export interface EpingleChantier { readonly reserve: Id; readonly fenetre: string }
export interface RemarqueChantier { readonly id: string; readonly fenetre: string; readonly sommet: Id; readonly texte: string; readonly indice: string }
export interface ChantierFeuille {
  readonly version: 1;
  readonly epingles: readonly EpingleChantier[];
  readonly remarques: readonly RemarqueChantier[];
  /** Sélection explicite des réserves pour l’annexe privée D6, jamais toutes par défaut. */
  readonly pv: readonly Id[];
}
export const CHANTIER_VIDE: ChantierFeuille = { version: 1, epingles: [], remarques: [], pv: [] };
export const CHANTIER_MAX = 64;
const objet = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const id = (v: unknown): v is string => typeof v === "string" && /^[a-z][a-z0-9]{0,29}$/.test(v);
const vue = (v: unknown): v is string => typeof v === "string" && /^v[1-9][0-9]{0,11}$/.test(v);
const reserve = (v: unknown): v is string => id(v) && v.startsWith("q");
const unique = (xs: readonly string[]) => new Set(xs).size === xs.length;
const exact = (v: Record<string,unknown>, keys: readonly string[]) => Object.keys(v).length === keys.length && keys.every(k=>Object.hasOwn(v,k));
export function estChantierFeuille(v: unknown): v is ChantierFeuille {
  if (!objet(v) || !exact(v,["version","epingles","remarques","pv"]) || v.version !== 1 ||
      !Array.isArray(v.epingles) || v.epingles.length > CHANTIER_MAX || !Array.isArray(v.remarques) || v.remarques.length > CHANTIER_MAX ||
      !Array.isArray(v.pv) || v.pv.length > CHANTIER_MAX) return false;
  const epingles: string[] = [], remarques: string[] = [];
  for (const x of v.epingles) {
    if (!objet(x) || !exact(x,["reserve","fenetre"]) || !reserve(x.reserve) || !vue(x.fenetre)) return false;
    epingles.push(x.reserve);
  }
  for (const x of v.remarques) {
    if (!objet(x) || !exact(x,["id","fenetre","sommet","texte","indice"]) || !id(x.id) || !/^r[1-9][0-9]{0,11}$/.test(x.id) ||
        !vue(x.fenetre) || !id(x.sommet) || typeof x.texte !== "string" || !x.texte.trim() || x.texte.length > 240 ||
        typeof x.indice !== "string" || x.indice.length > 10) return false;
    remarques.push(x.id);
  }
  return unique(epingles) && unique(remarques) && unique(v.pv) && [...v.pv].every(x=>reserve(x) && epingles.includes(x));
}

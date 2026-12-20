import type { Modele } from "./geometrie-libre.js";
import { recopierDansVariante, varianteActive, varianteDe } from "./variantes.js";

export function peutVarierDansVariante(m: Modele, ids: readonly string[], mode: "disperser" | "varier", dans?: string): boolean {
  const v = varianteActive(m);
  if (!v) return true;
  // L'écriture dans une définition partagée pourrait toucher une variante inactive.
  if (dans !== undefined) return false;
  if (mode === "disperser") return true; // Les nouvelles occurrences seront propres à la variante.
  const propres = new Set(v.propres);
  if (ids.some((x) => !propres.has(x))) return false;
  const sommets = new Set(ids.flatMap((id) => {
    const f = m.racine.faces[id];
    return f ? [...f.exterieur, ...f.trous.flat()] : [];
  }));
  // Le pousser-tirer ne doit pas déplacer une arête ou une face de base qui partage ces sommets.
  return !Object.values(m.racine.aretes).some((a) => (sommets.has(a.a) || sommets.has(a.b)) && !propres.has(a.id))
    && !Object.values(m.racine.faces).some((f) => !propres.has(f.id) && [...f.exterieur, ...f.trous.flat()].some((s) => sommets.has(s)));
}

/** Prépare sur une copie du modèle les occurrences propres à la variante avant toute transformation. */
export function preparerOccurrencesPourVariation(m: Modele, ids: readonly string[], dans?: string): { modele: Modele; associer(id: string): string } | null {
  const v = varianteActive(m);
  if (!v) return { modele: m, associer: (id) => id };
  if (dans !== undefined) return null;
  const propres = new Set(v.propres);
  const recopie: string[] = [];
  for (const id of ids) {
    const o = m.racine.occurrences[id];
    if (!o || o.masquee || o.verrouille || o.copieDe) return null;
    if (propres.has(id)) continue;
    if (varianteDe(m, id) !== null || v.masques.includes(id)) return null;
    recopie.push(id);
  }
  if (!recopie.length) return { modele: m, associer: (id) => id };
  const r = recopierDansVariante(m, recopie);
  if (!r.ok || !r.copies || r.copies.length !== recopie.length) return null;
  const associes = new Map(recopie.map((id, i) => [id, r.copies![i]!]));
  return { modele: r.modele, associer: (id) => associes.get(id) ?? id };
}

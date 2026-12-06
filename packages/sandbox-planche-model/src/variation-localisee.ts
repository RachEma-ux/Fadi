import type { Modele } from "./geometrie-libre.js";
import { varianteActive } from "./variantes.js";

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

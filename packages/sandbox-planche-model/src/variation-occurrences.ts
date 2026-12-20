import { creerTirage, graineDerivee, type Graine } from "./variation.js";

type Intervalle = readonly [number, number];
export interface ReglagesVariationOccurrences {
  readonly graine: Graine;
  readonly translation: readonly [Intervalle, Intervalle, Intervalle];
  readonly rotation: Intervalle;
  readonly echelle: Intervalle;
  readonly materiaux: readonly string[];
  readonly retirerPourcent: number;
  readonly remplacement?: { readonly definition: string; readonly pourcent: number };
}

const MAX_OCCURRENCES = 2000;
export function proposerVariationOccurrences(ids: readonly string[], r: ReglagesVariationOccurrences) {
  const tous = [...new Set(ids)].sort();
  if (!tous.length) return { ok: false, raison: "selection" } as const;
  if (tous.length > MAX_OCCURRENCES) return { ok: false, raison: "plafond", limite: MAX_OCCURRENCES } as const;
  const v = (x: Intervalle) => x.every(Number.isFinite) && x[0] <= x[1];
  const pourcent = (x: number) => Number.isFinite(x) && x >= 0 && x <= 100;
  if (![...r.translation, r.rotation, r.echelle].every(v) || r.echelle[0] <= 0 || !pourcent(r.retirerPourcent)
    || (r.remplacement && (!r.remplacement.definition || !pourcent(r.remplacement.pourcent)))
    || (typeof r.graine === "number" ? !Number.isFinite(r.graine) : !r.graine.trim())) return { ok: false, raison: "reglages" } as const;
  const tirage = creerTirage(r.graine), permutation = tirage.melanger(tous);
  const retrait = Math.round(tous.length * r.retirerPourcent / 100);
  // Le pourcentage de remplacement s'applique à la sélection initiale, avec une part disjointe.
  const remplacement = Math.round(tous.length * (r.remplacement?.pourcent ?? 0) / 100);
  if (retrait + remplacement > tous.length) return { ok: false, raison: "quotas", retrait, remplacement } as const;
  const retirees = new Set(permutation.slice(0, retrait));
  const remplacees = new Set(permutation.slice(retrait, retrait + remplacement));
  const matieres = [...new Set(r.materiaux)].sort();
  const modifications = tous.flatMap((id, i) => {
    if (retirees.has(id)) return [];
    const hasard = creerTirage(graineDerivee(r.graine, i));
    const [x, y, z] = r.translation.map((bornes) => hasard.entre(...bornes)) as [number, number, number];
    const angle = hasard.entre(...r.rotation), echelle = hasard.entre(...r.echelle);
    return [{
      id, translation: { x, y, z }, angle, echelle,
      ...(r.remplacement && remplacees.has(id) ? { definition: r.remplacement.definition } : {}),
      ...(matieres.length ? { materiau: hasard.choisir(matieres) } : {}),
    }];
  });
  return { ok: true, modifications, retires: tous.filter((id) => retirees.has(id)), remplacement } as const;
}

import { simulerPropositionAgent, type DemandePropositionAgent } from "./agents-propositions.js";
import { MAX_DUREE_SIMULATION_PROPOSITION_MS } from "./agents-planche.js";
import type { Modele } from "./geometrie-libre.js";
import { empreintePlanche } from "./delta.js";

/** Preuve conservatrice. Un déplacement explicite ne lit que ses cibles. Le bilan inclut
 * les effets indirects sur les arêtes et faces. Toute référence calculée reste indivisible. */
export function ensemblesIndependantsC5(m: Modele, d: DemandePropositionAgent, restants: readonly number[]) {
  if (d.script !== undefined || d.proposition.actions.length < 2 || !restants.length) return null;
  const debut = performance.now();
  const touches = new Set<string>();
  const ensembles: { indice: number; elements: string[] }[] = [];
  for (const indice of restants) {
    const a = d.proposition.actions[indice];
    if (!a || a.action !== "deplacer") return null;
    const brut = a.params["elements"];
    const elements = Array.isArray(brut) ? brut : [brut];
    if (!elements.length || !elements.every(x => typeof x === "string" && /^[a-z][a-z0-9-]*$/i.test(x))) return null;
    const r = simulerPropositionAgent(m, d.versionBase, extraire(d, [indice]));
    if (performance.now() - debut > MAX_DUREE_SIMULATION_PROPOSITION_MS || !r.ok || r.bilan.crees.length || r.bilan.effaces.length) return null;
    for (const id of new Set([...elements, ...r.bilan.modifies])) {
      if (touches.has(id)) return null;
      touches.add(id);
    }
    ensembles.push({ indice, elements });
  }
  return ensembles;
}

function extraire(d: DemandePropositionAgent, indices: readonly number[]) {
  return { ...d, proposition: { ...d.proposition, actions: d.proposition.actions.filter((_, i) => indices.includes(i)) } };
}

export function simulerSelectionC5(m: Modele, d: DemandePropositionAgent, restants: readonly number[], indices: readonly number[]) {
  if (!indices.length || indices.length === d.proposition.actions.length || new Set(indices).size !== indices.length ||
      indices.some(i => !Number.isInteger(i) || !restants.includes(i)) || !ensemblesIndependantsC5(m, d, restants)) return null;
  const retenus = restants.filter(i => indices.includes(i));
  const suite = restants.filter(i => !indices.includes(i));
  const lire = (modele: Modele, ids: readonly number[]) => simulerPropositionAgent(modele, d.versionBase, extraire(d, ids));
  const choix = lire(m, retenus);
  if (!choix.ok) return null;
  if (suite.length) {
    // Vérifier que les deux ordres donnent exactement la même sortie que l'ordre d'origine.
    const reste = lire(m, suite), tout = lire(m, restants);
    if (!reste.ok || !tout.ok) return null;
    const apres = lire(choix.modele, suite), avant = lire(reste.modele, retenus);
    if (!apres.ok || !avant.ok || empreintePlanche(apres.modele) !== empreintePlanche(tout.modele) ||
        empreintePlanche(avant.modele) !== empreintePlanche(tout.modele)) return null;
  }
  return { modele: choix.modele, retenus, suite };
}

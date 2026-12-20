import { simulerPropositionAgent, type DemandePropositionAgent } from "./agents-propositions.js";
import { MAX_DUREE_SIMULATION_PROPOSITION_MS, MAX_TRAVAIL_PROPOSITION } from "./agents-planche.js";
import type { Modele } from "./geometrie-libre.js";
import { empreintePlanche } from "./delta.js";

/** Preuve conservatrice. Un déplacement explicite ne lit que ses cibles. Le bilan inclut
 * les effets indirects sur les arêtes et faces. Toute référence calculée reste indivisible. */
export function ensemblesIndependantsC5(m: Modele, d: DemandePropositionAgent, restants: readonly number[]) {
  if (d.script !== undefined || d.proposition.actions.length < 2 || !restants.length) return null;
  // Vérifier tous les sous-ensembles, y compris ceux obtenus après plusieurs refus.
  // Un lot dont la preuve dépasserait le budget de travail F23 reste entier.
  const nombre = 2 ** restants.length;
  if (nombre * restants.length > MAX_TRAVAIL_PROPOSITION) return null;
  const debut = performance.now();
  // Le bilan F23 ne recense pas les courbes. Deux arêtes éloignées peuvent
  // chacune effacer le même contrôle F03. Garder ces propositions entières.
  const courbes = JSON.stringify(m.racine.courbes);
  const changeCourbes = (modele:Modele) => JSON.stringify(modele.racine.courbes) !== courbes;
  const touches = new Set<string>();
  const ensembles: { indice: number; elements: string[] }[] = [];
  for (const indice of restants) {
    const a = d.proposition.actions[indice];
    if (!a || a.action !== "deplacer") return null;
    const brut = a.params["elements"];
    const elements = Array.isArray(brut) ? brut : [brut];
    if (!elements.length || !elements.every(x => typeof x === "string" && /^[a-z][a-z0-9-]*$/i.test(x))) return null;
    const r = simulerPropositionAgent(m, d.versionBase, extraire(d, [indice]));
    if (performance.now() - debut > MAX_DUREE_SIMULATION_PROPOSITION_MS || !r.ok || changeCourbes(r.modele) || r.bilan.crees.length || r.bilan.effaces.length) return null;
    for (const id of new Set([...elements, ...r.bilan.modifies])) {
      if (touches.has(id)) return null;
      touches.add(id);
    }
    ensembles.push({ indice, elements });
  }
  // Chaque sommet du graphe est l’état obtenu pour un sous-ensemble en ordre
  // d’origine. Chaque arête vérifie qu’une décision unitaire y reste possible
  // et mène au même dessin. Refuser revient à ne plus emprunter cette arête.
  const empreintes = new Map<number,string>();
  for (let masque = nombre - 1; masque > 0; masque--) {
    const pris = restants.filter((_,i) => masque & (1 << i));
    const groupe = simulerPropositionAgent(m,d.versionBase,extraire(d,pris));
    if (!groupe.ok || changeCourbes(groupe.modele) || groupe.bilan.crees.length || groupe.bilan.effaces.length ||
        performance.now() - debut > MAX_DUREE_SIMULATION_PROPOSITION_MS) return null;
    empreintes.set(masque,empreintePlanche(groupe.modele));
    for (const [i,indice] of restants.entries()) {
      const suivant = masque | (1 << i);
      if (suivant === masque) continue;
      const r = simulerPropositionAgent(groupe.modele,d.versionBase,extraire(d,[indice]));
      if (!r.ok || changeCourbes(r.modele) || r.bilan.crees.length || r.bilan.effaces.length ||
          empreintePlanche(r.modele) !== empreintes.get(suivant) ||
          performance.now() - debut > MAX_DUREE_SIMULATION_PROPOSITION_MS) return null;
    }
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
  if (!choix.ok || choix.bilan.crees.length || choix.bilan.effaces.length) return null;
  if (suite.length) {
    // Vérifier que les deux ordres donnent exactement la même sortie que l'ordre d'origine.
    const reste = lire(m, suite), tout = lire(m, restants);
    if (!reste.ok || !tout.ok || reste.bilan.crees.length || reste.bilan.effaces.length || tout.bilan.crees.length || tout.bilan.effaces.length) return null;
    const apres = lire(choix.modele, suite), avant = lire(reste.modele, retenus);
    if (!apres.ok || !avant.ok || apres.bilan.crees.length || apres.bilan.effaces.length || avant.bilan.crees.length || avant.bilan.effaces.length ||
        empreintePlanche(apres.modele) !== empreintePlanche(tout.modele) ||
        empreintePlanche(avant.modele) !== empreintePlanche(tout.modele)) return null;
  }
  return { modele: choix.modele, retenus, suite };
}

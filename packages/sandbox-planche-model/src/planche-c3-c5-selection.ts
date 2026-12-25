import { simulerPropositionAgent, type DemandePropositionAgent } from "./agents-propositions.js";
import { MAX_TRAVAIL_PROPOSITION } from "./agents-planche.js";
import type { Modele } from "./geometrie-libre.js";
import { empreintePlanche } from "./delta.js";

/** Un ensemble séparable : l'action d'origine, ses cibles et tout ce qu'elle modifie. */
export interface EnsembleC5 { readonly indice: number; readonly elements: readonly string[]; readonly modifies: readonly string[] }
/**
 * Verdict sur les parties d'une proposition. `trop-longue` : la preuve n'a pas abouti dans le temps ou le travail prévus,
 * ce n'est pas une preuve de dépendance. Dans les deux derniers cas la proposition se décide en bloc.
 */
export type PreuveC5 =
  | { readonly etat: "separable"; readonly ensembles: readonly EnsembleC5[] }
  | { readonly etat: "indivisible" }
  | { readonly etat: "trop-longue" };

const INDIVISIBLE: PreuveC5 = { etat: "indivisible" };
const TROP_LONGUE: PreuveC5 = { etat: "trop-longue" };

function cibles(d: DemandePropositionAgent, indice: number): string[] | null {
  const a = d.proposition.actions[indice];
  if (!a || a.action !== "deplacer") return null;
  const brut = a.params["elements"];
  const elements = Array.isArray(brut) ? brut : [brut];
  return elements.length && elements.every((x) => typeof x === "string" && /^[a-z][a-z0-9-]*$/i.test(x)) ? elements : null;
}

/**
 * Ce qui se juge sans aucune simulation : seuls plusieurs déplacements aux cibles explicites peuvent être séparés.
 * `null` : la preuve reste à faire.
 */
export function preuveImmediateC5(d: DemandePropositionAgent): PreuveC5 | null {
  const n = d.proposition.actions.length;
  if (d.script !== undefined || n < 2) return INDIVISIBLE;
  for (let i = 0; i < n; i++) if (!cibles(d, i)) return INDIVISIBLE;
  return 2 ** n * n > MAX_TRAVAIL_PROPOSITION ? TROP_LONGUE : null;
}

/**
 * Preuve conservatrice, jouée une seule fois par proposition. Un déplacement explicite ne lit que ses cibles. Le bilan
 * inclut les effets indirects sur les arêtes et faces. Toute référence calculée reste indivisible.
 *
 * Elle vaut pour toute la vie de la proposition : chaque sous-ensemble est essayé, donc aussi chaque état obtenu après des
 * accords et des refus successifs, tant que le dessin est celui que ces décisions ont laissé (empreinte contrôlée ailleurs).
 */
export function prouverC5(m: Modele, d: DemandePropositionAgent, delaiMs: number): PreuveC5 {
  const immediate = preuveImmediateC5(d);
  if (immediate) return immediate;
  const fin = performance.now() + delaiMs;
  // Une simulation arrêtée par son propre budget ne prouve pas une dépendance.
  const refus = (r: { readonly ok: false; readonly refus?: { readonly genre: string } }): PreuveC5 =>
    r.refus?.genre === "budget" || performance.now() > fin ? TROP_LONGUE : INDIVISIBLE;
  // Le bilan F23 ne recense pas les courbes. Deux arêtes éloignées peuvent
  // chacune effacer le même contrôle F03. Garder ces propositions entières.
  const courbes = JSON.stringify(m.racine.courbes);
  const depasse = (r: { readonly modele: Modele; readonly bilan: { readonly crees: readonly string[]; readonly effaces: readonly string[] } }) =>
    JSON.stringify(r.modele.racine.courbes) !== courbes || r.bilan.crees.length > 0 || r.bilan.effaces.length > 0;
  const indices = d.proposition.actions.map((_, i) => i);
  const touches = new Set<string>();
  const ensembles: EnsembleC5[] = [];
  for (const indice of indices) {
    const elements = cibles(d, indice)!;
    const r = simulerPropositionAgent(m, d.versionBase, extraire(d, [indice]));
    if (!r.ok) return refus(r);
    if (performance.now() > fin) return TROP_LONGUE;
    if (depasse(r)) return INDIVISIBLE;
    for (const id of new Set([...elements, ...r.bilan.modifies])) {
      if (touches.has(id)) return INDIVISIBLE;
      touches.add(id);
    }
    ensembles.push({ indice, elements, modifies: r.bilan.modifies });
  }
  // Chaque sommet du graphe est l’état obtenu pour un sous-ensemble en ordre
  // d’origine. Chaque arête vérifie qu’une décision unitaire y reste possible
  // et mène au même dessin. Refuser revient à ne plus emprunter cette arête.
  const empreintes = new Map<number, string>();
  for (let masque = 2 ** indices.length - 1; masque > 0; masque--) {
    const pris = indices.filter((i) => masque & (1 << i));
    const groupe = simulerPropositionAgent(m, d.versionBase, extraire(d, pris));
    if (!groupe.ok) return refus(groupe);
    if (performance.now() > fin) return TROP_LONGUE;
    // Le bilan du reste se lit ensuite dans la preuve : il doit être exactement la réunion de ses parties.
    if (depasse(groupe) || !memes(groupe.bilan.modifies, bilanEnsemblesC5(ensembles, pris).modifies)) return INDIVISIBLE;
    empreintes.set(masque, empreintePlanche(groupe.modele));
    for (const i of indices) {
      const suivant = masque | (1 << i);
      if (suivant === masque) continue;
      const r = simulerPropositionAgent(groupe.modele, d.versionBase, extraire(d, [i]));
      if (!r.ok) return refus(r);
      if (performance.now() > fin) return TROP_LONGUE;
      if (depasse(r) || empreintePlanche(r.modele) !== empreintes.get(suivant)) return INDIVISIBLE;
    }
  }
  return { etat: "separable", ensembles };
}

function memes(a: readonly string[], b: readonly string[]) {
  const x = new Set(a);
  return x.size === new Set(b).size && b.every((id) => x.has(id));
}

/** Bilan de quelques ensembles prouvés, sans rejouer le dessin. */
export function bilanEnsemblesC5(ensembles: readonly EnsembleC5[], indices: readonly number[]) {
  return { crees: [] as string[], modifies: ensembles.filter((e) => indices.includes(e.indice)).flatMap((e) => [...e.modifies]), effaces: [] as string[] };
}

function extraire(d: DemandePropositionAgent, indices: readonly number[]) {
  return { ...d, proposition: { ...d.proposition, actions: d.proposition.actions.filter((_, i) => indices.includes(i)) } };
}

/**
 * Joue la part retenue d'une proposition **déjà prouvée** séparable, sans refaire la preuve : une seule simulation, comme
 * un accord entier. `m` est le dessin laissé par les décisions précédentes, l'appelant en a contrôlé l'empreinte.
 */
export function appliquerSelectionC5(m: Modele, d: DemandePropositionAgent, restants: readonly number[], indices: readonly number[]) {
  if (d.script !== undefined || !indices.length || indices.length === d.proposition.actions.length || new Set(indices).size !== indices.length ||
      indices.some((i) => !Number.isInteger(i) || !restants.includes(i))) return null;
  const retenus = restants.filter((i) => indices.includes(i));
  const choix = simulerPropositionAgent(m, d.versionBase, extraire(d, retenus));
  if (!choix.ok || choix.bilan.crees.length || choix.bilan.effaces.length) return null;
  return { modele: choix.modele, retenus, suite: restants.filter((i) => !indices.includes(i)) };
}

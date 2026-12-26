/**
 * Designer de présentation (voie A, lot A16a, « Extension 13a » ; plan et maquette visés par le coordinateur le
 * 20.12.2026). Pur : ni React, ni DOM, ni Three.js.
 *
 * Le parcours de la présentation se compose sans code dans le panneau Plan de vol : aux plans calculés (C2) s'ajoutent
 * les scènes de « Mes scènes » (F14), puis la personne monte, descend ou retire un plan. Un plan de scène (nature
 * « scene ») copie la station et la visée de la scène à l'insertion ; il vit ensuite comme les autres plans (durée,
 * station, visée, texte). Rien n'est inventé :
 * - une scène en projection parallèle ne se vole pas : refusée avec son motif ;
 * - une même scène n'entre qu'une fois (la clé du plan porte les sons, elle reste unique) ;
 * - la durée d'un plan ajouté est la moyenne des durées présentes (1 si le parcours est vide) ;
 * - le champ de vision reste celui du vol : une scène dont le champ diffère est signalée, jamais corrigée.
 * Ces opérations portent sur le brouillon du panneau ; « Accepter » l'écrit dans la Planche en un pas, comme avant.
 */
import type { Scene } from "./annotations.js";
import type { Id, Modele } from "./geometrie-libre.js";
import type { PlanDeVol, PlanVol } from "./plan-de-vol.js";
import { listeScenes } from "./scenes-liste.js";

export type MotifRefusDesigner = "scene-absente" | "projection-parallele" | "deja-present";

/** État d'une scène de « Mes scènes » face au parcours : ajoutable, déjà présente (au plan `plan`, base 0) ou refusée. */
export type EtatSceneDesigner =
  | { readonly etat: "ajoutable" }
  | { readonly etat: "deja-present"; readonly plan: number }
  | { readonly etat: "projection-parallele" };

/** Ligne de la liste d'ajout : en-tête de dossier ou scène, dans l'ordre de « Mes scènes ». */
export type LigneAjoutScene =
  | { readonly genre: "dossier"; readonly id: Id; readonly nom: string }
  | { readonly genre: "scene"; readonly scene: Scene; readonly dans: EtatSceneDesigner };

export type ResultatDesigner = { readonly ok: true; readonly plan: PlanDeVol; readonly index: number } | { readonly ok: false; readonly motif: MotifRefusDesigner };

function etatScene(p: PlanDeVol | null, s: Scene): EtatSceneDesigner {
  if (s.projection === "parallele") return { etat: "projection-parallele" };
  const i = p ? p.plans.findIndex((x) => x.nature === "scene" && x.ref === s.id) : -1;
  return i >= 0 ? { etat: "deja-present", plan: i } : { etat: "ajoutable" };
}

/** Liste d'ajout : les scènes de « Mes scènes » dans leur ordre, avec l'en-tête de chaque dossier non vide. */
export function lignesAjoutScenes(m: Modele, p: PlanDeVol | null): LigneAjoutScene[] {
  return listeScenes(m).flatMap((e): LigneAjoutScene[] => {
    if (e.genre === "scene") return [{ genre: "scene", scene: e.scene, dans: etatScene(p, e.scene) }];
    if (e.scenes.length === 0) return [];
    return [{ genre: "dossier", id: e.dossier.id, nom: e.dossier.nom }, ...e.scenes.map((s): LigneAjoutScene => ({ genre: "scene", scene: s, dans: etatScene(p, s) }))];
  });
}

/**
 * Ajoute la scène `idScene` après le plan `apres` (base 0 ; `null` = en tête). Le plan reçoit la station et la visée
 * de la scène et la durée moyenne du parcours.
 */
export function ajouterScenePlan(m: Modele, p: PlanDeVol, idScene: Id, apres: number | null): ResultatDesigner {
  const s = m.annotations?.scenes?.[idScene];
  if (!s) return { ok: false, motif: "scene-absente" };
  const e = etatScene(p, s);
  if (e.etat !== "ajoutable") return { ok: false, motif: e.etat };
  const duree = p.plans.length ? p.plans.reduce((t, x) => t + x.duree, 0) / p.plans.length : 1;
  const plan: PlanVol = { nature: "scene", ref: s.id, position: s.position, cible: s.cible, duree, ...(s.verticales ? { verticales: true as const } : {}) };
  const index = apres === null ? 0 : Math.min(Math.max(apres + 1, 0), p.plans.length);
  return { ok: true, plan: { ...p, plans: [...p.plans.slice(0, index), plan, ...p.plans.slice(index)] }, index };
}

/** Retire le plan `i` ; retirer le dernier rend un parcours vide (l'accepter retire le plan de vol, comme avant). */
export function retirerPlan(p: PlanDeVol, i: number): PlanDeVol {
  if (i < 0 || i >= p.plans.length) return p;
  return { ...p, plans: p.plans.filter((_, k) => k !== i) };
}

/** Monte (`sens` = −1) ou descend (1) le plan `i` ; il garde sa durée. Aux extrémités, rien ne bouge. */
export function deplacerPlan(p: PlanDeVol, i: number, sens: -1 | 1): { readonly plan: PlanDeVol; readonly index: number } {
  const j = i + sens;
  if (i < 0 || i >= p.plans.length || j < 0 || j >= p.plans.length) return { plan: p, index: i };
  const plans = p.plans.slice();
  [plans[i], plans[j]] = [plans[j]!, plans[i]!];
  return { plan: { ...p, plans }, index: j };
}

/** Plans conçus à la main dans le designer (scènes ajoutées) : « Recalculer » les retire, après confirmation. */
export function plansConcus(p: PlanDeVol | null): number {
  return p ? p.plans.filter((x) => x.nature === "scene").length : 0;
}

/** Champ de vision de la scène d'un plan quand il diffère de celui du vol (degrés) ; `null` sinon. */
export function champSceneDifferent(m: Modele, p: PlanDeVol, i: number): number | null {
  const x = p.plans[i];
  if (!x || x.nature !== "scene" || !x.ref) return null;
  const s = m.annotations?.scenes?.[x.ref];
  return s && Math.abs(s.champDeVision - p.champDeVision) > 1e-9 ? s.champDeVision : null;
}
